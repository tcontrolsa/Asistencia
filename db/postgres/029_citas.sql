-- =====================================================================
-- TCONTROL · Citas médicas
--
-- La médica (externa) abre sus turnos; el personal de la empresa reserva uno desde la app.
-- Solo agenda: quién, cuándo, un motivo corto opcional y si asistió. Sin diagnósticos ni historia clínica.
--
-- Acceso (cada uno solo a lo suyo):
--   * Colaborador: token de PIN (claim eval) → turnos libres y sus citas (api.citas).
--   * TTHH / administradores (claims tthh o rrhh) → agenda y asistencia, NUNCA el motivo.
--   * Médica: token propio (claim medico, Apps Script citas.gs) → sus turnos y citas con motivo (api.citas_medico).
-- El motivo se borra 30 días después de la cita.
--
-- Avisos: se encolan en historico.cambios_pendientes (accion notificarCita, firmada por la base) y Apps Script
-- crea la campana y envía WhatsApp. Nunca llevan el motivo.
--
-- Requiere 003_evaluaciones.sql (eval_claims, cambios_pendientes) y 006 (eval_hoy). Re-ejecutable.
-- =====================================================================
SET search_path = historico, public;

CREATE TABLE IF NOT EXISTS historico.citas_config (
    id              int PRIMARY KEY DEFAULT 1 CHECK (id = 1),
    medico_nombre   text NOT NULL DEFAULT '',
    medico_whatsapp text NOT NULL DEFAULT '',
    lugar           text NOT NULL DEFAULT '',
    actualizado_en  timestamptz NOT NULL DEFAULT clock_timestamp(),
    actualizado_por text
);
-- Apagado hasta que el administrador principal lo habilita; «probadores» (IDs) lo usan antes que el resto
ALTER TABLE historico.citas_config ADD COLUMN IF NOT EXISTS habilitado boolean NOT NULL DEFAULT false;
ALTER TABLE historico.citas_config ADD COLUMN IF NOT EXISTS probadores text[] NOT NULL DEFAULT '{}';
INSERT INTO historico.citas_config (id) VALUES (1) ON CONFLICT (id) DO NOTHING;

CREATE TABLE IF NOT EXISTS historico.citas_turnos (
    id         bigserial PRIMARY KEY,
    fecha      date NOT NULL,
    hora       time NOT NULL,
    minutos    int NOT NULL CHECK (minutos BETWEEN 10 AND 120),
    anulado    boolean NOT NULL DEFAULT false,
    creado_en  timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE UNIQUE INDEX IF NOT EXISTS citas_turnos_unico ON historico.citas_turnos (fecha, hora) WHERE NOT anulado;

CREATE TABLE IF NOT EXISTS historico.citas (
    id              bigserial PRIMARY KEY,
    turno_id        bigint NOT NULL REFERENCES historico.citas_turnos (id),
    empleado_id     text NOT NULL,
    empleado_nombre text NOT NULL DEFAULT '',
    motivo          text,
    estado          text NOT NULL DEFAULT 'reservada'
                    CHECK (estado IN ('reservada', 'atendida', 'no_asistio', 'cancelada')),
    cancelada_por   text,                       -- 'colaborador' | 'medico'
    creada_en       timestamptz NOT NULL DEFAULT clock_timestamp(),
    actualizada_en  timestamptz NOT NULL DEFAULT clock_timestamp()
);
-- Un turno solo puede tener una cita vigente
CREATE UNIQUE INDEX IF NOT EXISTS citas_turno_unico ON historico.citas (turno_id) WHERE estado <> 'cancelada';
CREATE INDEX IF NOT EXISTS citas_empleado_idx ON historico.citas (empleado_id);

-- Momento (hora de Ecuador) en que empieza un turno
CREATE OR REPLACE FUNCTION historico.cita_inicio(t historico.citas_turnos) RETURNS timestamptz
LANGUAGE sql STABLE AS $$ SELECT (t.fecha + t.hora) AT TIME ZONE 'America/Guayaquil' $$;

-- Mantenimiento: el motivo no se conserva más de 30 días después de la cita
CREATE OR REPLACE FUNCTION historico.citas_mantenimiento() RETURNS void
LANGUAGE sql AS $$
    UPDATE historico.citas c SET motivo = NULL
    FROM historico.citas_turnos t
    WHERE t.id = c.turno_id AND c.motivo IS NOT NULL AND t.fecha < historico.eval_hoy() - 30
$$;

CREATE OR REPLACE FUNCTION historico.cita_avisar(p_cita bigint, p_evento text) RETURNS void
LANGUAGE sql AS $$
    INSERT INTO historico.cambios_pendientes (accion, params)
    SELECT 'notificarCita', jsonb_build_object(
        'evento', p_evento, 'citaId', c.id::text, 'empleadoId', c.empleado_id, 'empleadoNombre', c.empleado_nombre,
        'fecha', to_char(t.fecha, 'YYYY-MM-DD'), 'hora', to_char(t.hora, 'HH24:MI'),
        'lugar', g.lugar, 'medicoNombre', g.medico_nombre, 'medicoWhatsapp', g.medico_whatsapp)
    FROM historico.citas c
    JOIN historico.citas_turnos t ON t.id = c.turno_id
    CROSS JOIN historico.citas_config g
    WHERE c.id = p_cita
$$;

-- p_con_motivo solo para la médica y para el propio colaborador
CREATE OR REPLACE FUNCTION historico.cita_json(c historico.citas, t historico.citas_turnos, p_con_motivo boolean) RETURNS jsonb
LANGUAGE sql STABLE AS $$
    SELECT jsonb_build_object('id', c.id, 'turnoId', t.id, 'fecha', to_char(t.fecha, 'YYYY-MM-DD'),
        'hora', to_char(t.hora, 'HH24:MI'), 'minutos', t.minutos, 'estado', c.estado, 'canceladaPor', c.cancelada_por,
        'empleadoId', c.empleado_id, 'empleadoNombre', c.empleado_nombre)
        || CASE WHEN p_con_motivo THEN jsonb_build_object('motivo', c.motivo) ELSE '{}'::jsonb END
$$;

CREATE OR REPLACE FUNCTION historico.cita_config_json() RETURNS jsonb
LANGUAGE sql STABLE AS $$
    SELECT jsonb_build_object('medico', medico_nombre, 'lugar', lugar) FROM historico.citas_config WHERE id = 1
$$;

-- ---------------------------------------------------------------- colaborador, TTHH y master
CREATE OR REPLACE FUNCTION api.citas(p jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = historico, public AS $$
DECLARE
    c        jsonb := historico.eval_claims();
    v_yo     text := btrim(coalesce(c->>'empleado_id', ''));
    v_acc    text := coalesce(p->>'accion', 'inicio');
    v_gestor boolean := coalesce(c->>'rrhh', '') = 'true' OR coalesce(c->>'tthh', '') = 'true';
    v_t      historico.citas_turnos;
    v_c      historico.citas;
    v_ant    historico.citas;
    v_nombre text;
    v_motivo text;
    v_desde  date;
    v_hasta  date;
    v_cambio boolean := false;
    v_abierto boolean;
BEGIN
    IF coalesce(c->>'eval', '') <> 'true' OR v_yo = '' THEN
        RETURN jsonb_build_object('ok', false, 'error', 'Sesión no válida. Vuelve a ingresar tu contraseña.');
    END IF;
    PERFORM historico.citas_mantenimiento();
    -- ¿Puede esta persona usar las citas? Todos si está habilitado; si no, solo el master y los probadores
    SELECT habilitado OR v_yo = ANY (probadores) OR historico.eval_es_master(c) INTO v_abierto FROM historico.citas_config WHERE id = 1;

    IF v_acc IN ('reservar', 'cancelar') AND NOT v_abierto THEN
        RETURN jsonb_build_object('ok', false, 'error', 'Las citas médicas todavía no están disponibles.');
    END IF;

    IF v_acc = 'inicio' AND NOT v_abierto THEN
        RETURN jsonb_build_object('ok', true, 'habilitado', false, 'puedeReservar', false, 'config', historico.cita_config_json(),
            'gestor', v_gestor, 'master', historico.eval_es_master(c), 'libres', '[]'::jsonb, 'mias', '[]'::jsonb);
    END IF;

    IF v_acc = 'inicio' THEN
        RETURN jsonb_build_object('ok', true, 'habilitado', true, 'config', historico.cita_config_json(),
            'puedeReservar', coalesce(c->>'externo', '') <> 'true',
            'gestor', v_gestor, 'master', historico.eval_es_master(c),
            'libres', coalesce((SELECT jsonb_agg(jsonb_build_object('turnoId', t.id, 'fecha', to_char(t.fecha, 'YYYY-MM-DD'),
                            'hora', to_char(t.hora, 'HH24:MI'), 'minutos', t.minutos) ORDER BY t.fecha, t.hora)
                        FROM historico.citas_turnos t
                        WHERE NOT t.anulado AND historico.cita_inicio(t) > now()
                          AND NOT EXISTS (SELECT 1 FROM historico.citas x WHERE x.turno_id = t.id AND x.estado <> 'cancelada')), '[]'::jsonb),
            'mias', coalesce((SELECT jsonb_agg(historico.cita_json(x, t, true)
                            || jsonb_build_object('puedeCancelar', x.estado = 'reservada' AND historico.cita_inicio(t) - interval '2 hours' >= now(),
                                                  'proxima', x.estado = 'reservada' AND historico.cita_inicio(t) + make_interval(mins => t.minutos) > now())
                            ORDER BY t.fecha DESC, t.hora DESC)
                        FROM historico.citas x JOIN historico.citas_turnos t ON t.id = x.turno_id
                        WHERE x.empleado_id = v_yo AND t.fecha >= historico.eval_hoy() - 180), '[]'::jsonb));
    END IF;

    IF v_acc = 'reservar' THEN
        IF coalesce(c->>'externo', '') = 'true' THEN
            RETURN jsonb_build_object('ok', false, 'error', 'Las citas son solo para el personal de la empresa.');
        END IF;
        SELECT nombre INTO v_nombre FROM historico.empleados WHERE id = v_yo;
        v_nombre := coalesce(v_nombre, nullif(btrim(left(coalesce(p->>'nombre', ''), 80)), ''), 'Colaborador ' || v_yo);
        v_motivo := nullif(btrim(left(coalesce(p->>'motivo', ''), 140)), '');
        -- Dos reservas a la vez de la misma persona se atienden una tras otra
        PERFORM pg_advisory_xact_lock(hashtext('cita:' || v_yo));
        SELECT * INTO v_t FROM historico.citas_turnos WHERE id = nullif(p->>'turnoId', '')::bigint AND NOT anulado FOR UPDATE;
        IF v_t.id IS NULL OR historico.cita_inicio(v_t) <= now() THEN
            RETURN jsonb_build_object('ok', false, 'error', 'Ese turno ya no está disponible.');
        END IF;
        IF EXISTS (SELECT 1 FROM historico.citas WHERE turno_id = v_t.id AND estado <> 'cancelada') THEN
            RETURN jsonb_build_object('ok', false, 'error', 'Alguien acaba de tomar ese turno. Elige otro.');
        END IF;
        SELECT x.* INTO v_ant FROM historico.citas x JOIN historico.citas_turnos t ON t.id = x.turno_id
            WHERE x.empleado_id = v_yo AND x.estado = 'reservada' AND historico.cita_inicio(t) + make_interval(mins => t.minutos) > now()
            LIMIT 1;
        IF v_ant.id IS NOT NULL THEN
            IF coalesce(p->>'cambiar', '') <> 'true' THEN
                RETURN jsonb_build_object('ok', false, 'error', 'Ya tienes una cita pendiente. Cámbiala o cancélala antes de reservar otra.');
            END IF;
            IF EXISTS (SELECT 1 FROM historico.citas_turnos t WHERE t.id = v_ant.turno_id AND historico.cita_inicio(t) - interval '2 hours' < now()) THEN
                RETURN jsonb_build_object('ok', false, 'error', 'Faltan menos de 2 horas para tu cita: ya no se puede cambiar.');
            END IF;
            UPDATE historico.citas SET estado = 'cancelada', cancelada_por = 'colaborador', actualizada_en = clock_timestamp() WHERE id = v_ant.id;
            v_cambio := true;
        END IF;
        INSERT INTO historico.citas (turno_id, empleado_id, empleado_nombre, motivo)
        VALUES (v_t.id, v_yo, v_nombre, v_motivo) RETURNING * INTO v_c;
        IF v_cambio THEN PERFORM historico.cita_avisar(v_ant.id, 'cambiada'); END IF;
        PERFORM historico.cita_avisar(v_c.id, 'reservada');
        RETURN jsonb_build_object('ok', true, 'cita', historico.cita_json(v_c, v_t, true));
    END IF;

    IF v_acc = 'cancelar' THEN
        SELECT * INTO v_c FROM historico.citas WHERE id = nullif(p->>'citaId', '')::bigint AND empleado_id = v_yo FOR UPDATE;
        IF v_c.id IS NULL OR v_c.estado <> 'reservada' THEN
            RETURN jsonb_build_object('ok', false, 'error', 'Esa cita ya no se puede cancelar.');
        END IF;
        SELECT * INTO v_t FROM historico.citas_turnos WHERE id = v_c.turno_id;
        IF historico.cita_inicio(v_t) - interval '2 hours' < now() THEN
            RETURN jsonb_build_object('ok', false, 'error', 'Faltan menos de 2 horas para tu cita: ya no se puede cancelar.');
        END IF;
        UPDATE historico.citas SET estado = 'cancelada', cancelada_por = 'colaborador', actualizada_en = clock_timestamp() WHERE id = v_c.id;
        PERFORM historico.cita_avisar(v_c.id, 'cancelada_colaborador');
        RETURN jsonb_build_object('ok', true);
    END IF;

    -- Agenda para TTHH y administradores: sin el motivo
    IF v_acc = 'agenda' THEN
        IF NOT v_gestor THEN RETURN jsonb_build_object('ok', false, 'error', 'Solo TTHH y los administradores ven la agenda.'); END IF;
        v_desde := coalesce(nullif(p->>'desde', '')::date, date_trunc('month', historico.eval_hoy())::date);
        v_hasta := least(coalesce(nullif(p->>'hasta', '')::date, v_desde + 62), v_desde + 400);
        RETURN jsonb_build_object('ok', true, 'config', historico.cita_config_json(),
            'citas', coalesce((SELECT jsonb_agg(historico.cita_json(x, t, false) ORDER BY t.fecha, t.hora)
                        FROM historico.citas x JOIN historico.citas_turnos t ON t.id = x.turno_id
                        WHERE t.fecha BETWEEN v_desde AND v_hasta), '[]'::jsonb),
            'turnos', (SELECT count(*) FROM historico.citas_turnos t WHERE NOT t.anulado AND t.fecha BETWEEN v_desde AND v_hasta));
    END IF;

    IF v_acc IN ('config', 'config_guardar') THEN
        IF NOT historico.eval_es_master(c) THEN
            RETURN jsonb_build_object('ok', false, 'error', 'Solo el administrador principal configura las citas.');
        END IF;
        IF v_acc = 'config_guardar' THEN
            UPDATE historico.citas_config SET
                medico_nombre = CASE WHEN p ? 'medico' THEN btrim(left(coalesce(p->>'medico', ''), 80)) ELSE medico_nombre END,
                medico_whatsapp = CASE WHEN p ? 'whatsapp' THEN left(regexp_replace(coalesce(p->>'whatsapp', ''), '[^0-9+]', '', 'g'), 15) ELSE medico_whatsapp END,
                lugar = CASE WHEN p ? 'lugar' THEN btrim(left(coalesce(p->>'lugar', ''), 80)) ELSE lugar END,
                habilitado = coalesce((p->>'habilitado')::boolean, habilitado),
                probadores = CASE WHEN p ? 'probadores'
                    THEN ARRAY(SELECT DISTINCT btrim(x) FROM jsonb_array_elements_text(p->'probadores') x WHERE btrim(x) ~ '^[A-Za-z0-9]{1,12}$')
                    ELSE probadores END,
                actualizado_en = clock_timestamp(), actualizado_por = v_yo
            WHERE id = 1;
        END IF;
        RETURN (SELECT jsonb_build_object('ok', true, 'medico', medico_nombre, 'whatsapp', medico_whatsapp, 'lugar', lugar,
                    'habilitado', habilitado, 'probadores', to_jsonb(probadores))
                FROM historico.citas_config WHERE id = 1);
    END IF;

    RETURN jsonb_build_object('ok', false, 'error', 'Acción no reconocida.');
END $$;

-- ---------------------------------------------------------------- médica
CREATE OR REPLACE FUNCTION api.citas_medico(p jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = historico, public AS $$
DECLARE
    c       jsonb := historico.eval_claims();
    v_acc   text := coalesce(p->>'accion', 'agenda');
    v_hoy   date := historico.eval_hoy();
    v_desde date;
    v_hasta date;
    v_ini   time;
    v_fin   time;
    v_min   int;
    v_h     time;
    v_f     date;
    v_n     int := 0;
    v_c     historico.citas;
    v_t     historico.citas_turnos;
    v_x     record;
    v_est   text;
BEGIN
    IF coalesce(c->>'medico', '') <> 'true' THEN
        RETURN jsonb_build_object('ok', false, 'error', 'Sesión no válida. Vuelve a ingresar.');
    END IF;
    PERFORM historico.citas_mantenimiento();

    IF v_acc = 'agenda' THEN
        v_desde := coalesce(nullif(p->>'desde', '')::date, v_hoy);
        v_hasta := least(coalesce(nullif(p->>'hasta', '')::date, v_desde + 60), v_desde + 400);
        RETURN jsonb_build_object('ok', true, 'config', historico.cita_config_json(), 'hoy', to_char(v_hoy, 'YYYY-MM-DD'),
            'turnos', coalesce((SELECT jsonb_agg(jsonb_build_object('turnoId', t.id, 'fecha', to_char(t.fecha, 'YYYY-MM-DD'),
                            'hora', to_char(t.hora, 'HH24:MI'), 'minutos', t.minutos,
                            'cita', (SELECT historico.cita_json(x, t, true) FROM historico.citas x WHERE x.turno_id = t.id AND x.estado <> 'cancelada'))
                            ORDER BY t.fecha, t.hora)
                        FROM historico.citas_turnos t WHERE NOT t.anulado AND t.fecha BETWEEN v_desde AND v_hasta), '[]'::jsonb));
    END IF;

    -- Abrir turnos de un día: de «desde» a «hasta», cada «minutos»; opcionalmente repetido cada semana
    IF v_acc = 'abrir' THEN
        v_f := nullif(p->>'fecha', '')::date;
        v_ini := nullif(p->>'desde', '')::time;
        v_fin := nullif(p->>'hasta', '')::time;
        v_min := coalesce(nullif(p->>'minutos', '')::int, 20);
        IF v_f IS NULL OR v_ini IS NULL OR v_fin IS NULL OR v_fin <= v_ini THEN
            RETURN jsonb_build_object('ok', false, 'error', 'Revisa la fecha y las horas.');
        END IF;
        IF v_f < v_hoy OR v_f > v_hoy + 180 THEN
            RETURN jsonb_build_object('ok', false, 'error', 'La fecha debe estar entre hoy y los próximos 6 meses.');
        END IF;
        IF v_min NOT BETWEEN 10 AND 120 THEN
            RETURN jsonb_build_object('ok', false, 'error', 'Cada cita puede durar de 10 a 120 minutos.');
        END IF;
        FOR i IN 0 .. least(greatest(coalesce(nullif(p->>'semanas', '')::int, 1), 1), 12) - 1 LOOP
            v_h := v_ini;
            -- La resta evita que «hora + minutos» dé la vuelta a medianoche
            WHILE v_fin - v_h >= make_interval(mins => v_min) LOOP
                IF historico.eval_hoy() <= v_f + i * 7
                   AND ((v_f + i * 7) + v_h) AT TIME ZONE 'America/Guayaquil' > now()
                   AND NOT EXISTS (SELECT 1 FROM historico.citas_turnos t WHERE NOT t.anulado AND t.fecha = v_f + i * 7
                                    AND t.hora < v_h + make_interval(mins => v_min) AND t.hora + make_interval(mins => t.minutos) > v_h) THEN
                    INSERT INTO historico.citas_turnos (fecha, hora, minutos) VALUES (v_f + i * 7, v_h, v_min);
                    v_n := v_n + 1;
                END IF;
                v_h := v_h + make_interval(mins => v_min);
            END LOOP;
        END LOOP;
        IF v_n = 0 THEN
            RETURN jsonb_build_object('ok', false, 'error', 'No se creó ningún turno: esas horas ya pasaron o ya estaban abiertas.');
        END IF;
        RETURN jsonb_build_object('ok', true, 'creados', v_n);
    END IF;

    -- Quitar un turno o todo un día: las citas reservadas se cancelan y se avisa
    IF v_acc IN ('anular_turno', 'anular_dia') THEN
        FOR v_x IN
            SELECT t.id AS turno_id FROM historico.citas_turnos t
            WHERE NOT t.anulado AND historico.cita_inicio(t) > now()
              AND (CASE WHEN v_acc = 'anular_turno' THEN t.id = nullif(p->>'turnoId', '')::bigint
                        ELSE t.fecha = nullif(p->>'fecha', '')::date END)
            ORDER BY t.fecha, t.hora FOR UPDATE
        LOOP
            FOR v_c IN UPDATE historico.citas SET estado = 'cancelada', cancelada_por = 'medico', actualizada_en = clock_timestamp()
                       WHERE turno_id = v_x.turno_id AND estado = 'reservada' RETURNING * LOOP
                PERFORM historico.cita_avisar(v_c.id, 'cancelada_medico');
            END LOOP;
            UPDATE historico.citas_turnos SET anulado = true WHERE id = v_x.turno_id;
            v_n := v_n + 1;
        END LOOP;
        IF v_n = 0 THEN RETURN jsonb_build_object('ok', false, 'error', 'No hay turnos futuros que quitar.'); END IF;
        RETURN jsonb_build_object('ok', true, 'anulados', v_n);
    END IF;

    -- Asistencia: atendida, no asistió o volver a pendiente (solo desde el día de la cita)
    IF v_acc = 'marcar' THEN
        v_est := coalesce(p->>'estado', '');
        IF v_est NOT IN ('atendida', 'no_asistio', 'reservada') THEN
            RETURN jsonb_build_object('ok', false, 'error', 'Estado no válido.');
        END IF;
        SELECT * INTO v_c FROM historico.citas WHERE id = nullif(p->>'citaId', '')::bigint AND estado <> 'cancelada' FOR UPDATE;
        IF v_c.id IS NULL THEN RETURN jsonb_build_object('ok', false, 'error', 'La cita ya no está vigente.'); END IF;
        SELECT * INTO v_t FROM historico.citas_turnos WHERE id = v_c.turno_id;
        IF v_t.fecha > v_hoy THEN RETURN jsonb_build_object('ok', false, 'error', 'La asistencia se marca el día de la cita.'); END IF;
        UPDATE historico.citas SET estado = v_est, actualizada_en = clock_timestamp() WHERE id = v_c.id;
        RETURN jsonb_build_object('ok', true);
    END IF;

    RETURN jsonb_build_object('ok', false, 'error', 'Acción no reconocida.');
END $$;

-- ---------------------------------------------------------------- activador diario de Apps Script (recordatorios)
CREATE OR REPLACE FUNCTION api.citas_servicio(p jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = historico, public AS $$
DECLARE c jsonb := historico.eval_claims();
BEGIN
    IF coalesce(c->>'servicio', '') <> 'citas' THEN
        RETURN jsonb_build_object('ok', false, 'error', 'No autorizado.');
    END IF;
    PERFORM historico.citas_mantenimiento();
    RETURN jsonb_build_object('ok', true, 'hoy', coalesce((
        SELECT jsonb_agg(jsonb_build_object('citaId', x.id::text, 'empleadoId', x.empleado_id,
                   'fecha', to_char(t.fecha, 'YYYY-MM-DD'), 'hora', to_char(t.hora, 'HH24:MI'), 'lugar', g.lugar,
                   'medicoNombre', g.medico_nombre, 'medicoWhatsapp', g.medico_whatsapp) ORDER BY t.hora)
        FROM historico.citas x JOIN historico.citas_turnos t ON t.id = x.turno_id CROSS JOIN historico.citas_config g
        WHERE x.estado = 'reservada' AND t.fecha = historico.eval_hoy()), '[]'::jsonb));
END $$;

REVOKE ALL ON historico.citas, historico.citas_turnos, historico.citas_config FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION api.citas(jsonb), api.citas_medico(jsonb), api.citas_servicio(jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION api.citas(jsonb), api.citas_medico(jsonb), api.citas_servicio(jsonb) TO tcontrol_lector;
