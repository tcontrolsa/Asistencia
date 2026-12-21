-- =====================================================================
-- TCONTROL · EPP · 2 horas laborales de anticipación y avisos (REQ-121 punto 3, 2026-12-18)
--
--   * Un pedido del colaborador se puede retirar 2 horas laborales después de hacerlo. Las horas laborales son las
--     ventanas de entrega de bodega (pestaña Horario): se suman 2 h dentro de ellas, saltando lo que queda fuera y los
--     días sin entrega. Sin ventanas configuradas se asume lunes a viernes 08:00-17:00 (solo para calcular la hora).
--   * Solo INFORMA: bodega puede entregar antes (la regla de horario de entrega sigue siendo la de 027).
--   * La entrega directa de bodega no espera (no se calcula la hora).
--   * Avisos (campana + WhatsApp) desde Apps Script con api.epp_servicio (token firmado con claim servicio = 'epp'):
--       'hora'  al pedir: «podrás retirar desde ...»
--       'listo' cuando bodega ya la preparó y llegó la hora: «ya puedes retirarla»
-- Requiere 016_epp.sql (columnas entrega_desde, aviso_hora_en, aviso_listo_en) y 027_epp_horario.sql. Re-ejecutable.
-- =====================================================================

CREATE OR REPLACE FUNCTION historico.epp_sumar_laborales(p_desde timestamptz DEFAULT now(), p_min integer DEFAULT 120) RETURNS timestamptz
LANGUAGE plpgsql STABLE SET search_path = historico, public AS $$
DECLARE
    h      jsonb;
    loc    timestamp := p_desde AT TIME ZONE 'America/Guayaquil';
    f      date := loc::date;
    faltan integer := p_min;
    i      integer;
    d      date;
    dow    integer;
    vent   jsonb;
    w      jsonb;
    a      time;
    b      time;
    ini    time;
    disp   integer;
    tiene  boolean;
BEGIN
    SELECT horario INTO h FROM epp_horario WHERE id = 1;
    tiene := EXISTS (SELECT 1 FROM jsonb_each(coalesce(h->'dias', '{}')) e, jsonb_array_elements(e.value) v);
    FOR i IN 0..60 LOOP
        d := f + i;
        dow := extract(dow FROM d)::int;
        IF EXISTS (SELECT 1 FROM jsonb_array_elements(coalesce(h->'sinEntrega', '[]')) x WHERE x->>'fecha' = d::text) THEN CONTINUE; END IF;
        vent := CASE WHEN tiene THEN coalesce(h->'dias'->dow::text, '[]')
                     WHEN dow BETWEEN 1 AND 5 THEN '[["08:00","17:00"]]'::jsonb ELSE '[]'::jsonb END;
        FOR w IN SELECT value FROM jsonb_array_elements(vent) ORDER BY value->>0 LOOP
            a := (w->>0)::time; b := (w->>1)::time;
            ini := CASE WHEN i = 0 THEN greatest(a, date_trunc('minute', loc)::time) ELSE a END;
            IF ini >= b THEN CONTINUE; END IF;
            disp := (extract(epoch FROM (b - ini)) / 60)::int;
            IF disp >= faltan THEN
                RETURN (d + ini + make_interval(mins => faltan)) AT TIME ZONE 'America/Guayaquil';
            END IF;
            faltan := faltan - disp;
        END LOOP;
    END LOOP;
    RETURN p_desde + make_interval(mins => p_min);   -- sin ventanas utilizables en 60 días: se cuentan horas corridas
END $$;

-- Servicio: lo usa el activador de Apps Script
CREATE OR REPLACE FUNCTION api.epp_servicio(p jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = historico, public AS $$
DECLARE
    v_acc  text := coalesce(p->>'accion', '');
    v_id   bigint := nullif(regexp_replace(coalesce(p->>'id', ''), '\D', '', 'g'), '')::bigint;
    v_tipo text := coalesce(p->>'tipo', '');
BEGIN
    IF coalesce(historico.eval_claims()->>'servicio', '') <> 'epp' THEN
        RETURN jsonb_build_object('ok', false, 'error', 'No autorizado.');
    END IF;

    IF v_acc = 'avisos' THEN
        RETURN jsonb_build_object('ok', true, 'avisos', (
            SELECT coalesce(jsonb_agg(u.x ORDER BY (u.x->>'id')::bigint, u.x->>'tipo'), '[]') FROM (
                SELECT jsonb_build_object('tipo', 'hora', 'id', s.id, 'codigo', historico.epp_codigo(s.id), 'empleadoId', s.empleado_id,
                           'nombre', s.nombre, 'desde', s.entrega_desde, 'aprobada', s.aprobada_en IS NOT NULL) AS x
                  FROM epp_solicitudes s
                 WHERE s.entrega_desde IS NOT NULL AND s.aviso_hora_en IS NULL AND s.estado IN ('PENDIENTE', 'PREPARADA') AND s.creada > now() - interval '3 days'
                UNION ALL
                SELECT jsonb_build_object('tipo', 'listo', 'id', s.id, 'codigo', historico.epp_codigo(s.id), 'empleadoId', s.empleado_id,
                           'nombre', s.nombre, 'desde', s.entrega_desde)
                  FROM epp_solicitudes s
                 WHERE s.entrega_desde IS NOT NULL AND s.entrega_desde <= now() AND s.aviso_listo_en IS NULL AND s.estado = 'PREPARADA' AND s.creada > now() - interval '10 days'
                UNION ALL
                SELECT jsonb_build_object('tipo', 'aprobacion', 'id', s.id, 'codigo', historico.epp_codigo(s.id), 'empleadoId', s.empleado_id,
                           'nombre', s.nombre, 'aprobadores', to_jsonb(historico.epp_aprobadores_de(s)),
                           'items', (SELECT coalesce(jsonb_agg(jsonb_build_object('nombre', c.nombre, 'cant', i.cant) ORDER BY i.linea), '[]')
                                       FROM epp_items i JOIN epp_catalogo c ON c.id = i.epp_id WHERE i.solicitud_id = s.id))
                  FROM epp_solicitudes s
                 WHERE s.estado = 'POR_APROBAR' AND s.aviso_aprob_en IS NULL AND s.creada > now() - interval '10 days'
                UNION ALL
                SELECT jsonb_build_object('tipo', 'resultado', 'id', s.id, 'codigo', historico.epp_codigo(s.id), 'empleadoId', s.empleado_id,
                           'nombre', s.nombre, 'quien', s.rechazada_por)
                  FROM epp_solicitudes s
                 WHERE s.requiere_aprobacion AND s.estado = 'RECHAZADA' AND s.aviso_resultado_en IS NULL AND s.rechazada_en > now() - interval '3 days'
                UNION ALL
                SELECT jsonb_build_object('tipo', 'devolucion', 'id', d.id, 'codigo', historico.epp_codigo_dev(d.id), 'empleadoId', d.empleado_id,
                           'nombre', d.nombre, 'fechaSalida', d.fecha_salida,
                           'items', (SELECT coalesce(jsonb_agg(jsonb_build_object('nombre', c.nombre, 'cant', i.cant, 'estado', i.estado) ORDER BY i.linea), '[]')
                                       FROM epp_devolucion_items i JOIN epp_catalogo c ON c.id = i.epp_id WHERE i.devolucion_id = d.id))
                  FROM epp_devoluciones d
                 WHERE d.aviso_en IS NULL AND d.registrada_en > now() - interval '3 days'
                LIMIT 60) u));
    END IF;

    IF v_acc = 'marcar' THEN
        IF v_id IS NULL OR v_tipo NOT IN ('hora', 'listo', 'devolucion', 'aprobacion', 'resultado') THEN RETURN jsonb_build_object('ok', false, 'error', 'Datos no válidos.'); END IF;
        IF v_tipo = 'aprobacion' THEN
            UPDATE epp_solicitudes SET aviso_aprob_en = now() WHERE id = v_id;
            RETURN jsonb_build_object('ok', true);
        END IF;
        IF v_tipo = 'resultado' THEN
            UPDATE epp_solicitudes SET aviso_resultado_en = now() WHERE id = v_id;
            RETURN jsonb_build_object('ok', true);
        END IF;
        IF v_tipo = 'devolucion' THEN
            UPDATE epp_devoluciones SET aviso_en = now() WHERE id = v_id;
            RETURN jsonb_build_object('ok', true);
        END IF;
        UPDATE epp_solicitudes SET aviso_hora_en = CASE WHEN v_tipo = 'hora' THEN now() ELSE aviso_hora_en END,
                                   aviso_listo_en = CASE WHEN v_tipo = 'listo' THEN now() ELSE aviso_listo_en END
         WHERE id = v_id;
        RETURN jsonb_build_object('ok', true);
    END IF;

    RETURN jsonb_build_object('ok', false, 'error', 'Acción no válida.');
END $$;

REVOKE EXECUTE ON FUNCTION api.epp_servicio(jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION api.epp_servicio(jsonb) TO tcontrol_lector;
