-- =====================================================================
-- TCONTROL · Módulo de EPP (equipos de protección personal)
--
-- Flujo: el colaborador pide directo al despachador → PENDIENTE → PREPARADA → ENTREGADA → CONFIRMADA.
-- También RECHAZADA (bodega) y CANCELADA (el colaborador, mientras esté pendiente).
--
-- Firma: ENTREGADA significa entregada sin firma y es válida. La firma se toma en la pantalla del
-- despachador o desde la app. Una firma en bodega cubre también las entregas pendientes de esa
-- persona. Nunca se niega un EPP por falta de firma; el plazo de 7 días solo marca seguimiento.
--
-- Acceso: token de PIN (claims eval, empleado_id), el mismo de Desempeño y Visitas.
--   * Colaborador: solo lo suyo, y solo los EPP de la matriz de su(s) área(s) (epp_asignaciones).
--   * Despachador: cargo con BODEGA en historico.empleados, o el admin master.
--
-- Catálogo, áreas y puestos: 017_epp_matriz.sql (generado de la matriz oficial SSOMA 2026). Personas: db/etl/cargar_epp_personas.py.
-- El stock inicia en 0: lo carga bodega. Re-ejecutable.
-- Requiere 003_evaluaciones.sql (eval_claims, eval_es_master).
-- =====================================================================

CREATE TABLE IF NOT EXISTS historico.epp_catalogo (
    id          text PRIMARY KEY,
    nombre      text NOT NULL,
    categoria   text NOT NULL,
    icono       text NOT NULL DEFAULT 'fa-box',
    tallas      text[] NOT NULL,
    stock_min   integer NOT NULL DEFAULT 2 CHECK (stock_min >= 0),
    max_cant    integer NOT NULL DEFAULT 5 CHECK (max_cant BETWEEN 1 AND 50),
    orden       integer NOT NULL DEFAULT 100,
    activo      boolean NOT NULL DEFAULT true
);

-- Matriz oficial de EPP (SSOMA 2026): área → puesto → EPP con su cadencia de reposición.
-- Las personas se asignan a un área (una persona puede estar en varias) con db/etl/cargar_epp_personas.py.
CREATE TABLE IF NOT EXISTS historico.epp_areas (
    id      text PRIMARY KEY,
    nombre  text NOT NULL,
    orden   integer NOT NULL DEFAULT 100
);
CREATE TABLE IF NOT EXISTS historico.epp_puestos (
    id         text PRIMARY KEY,
    area_id    text NOT NULL REFERENCES historico.epp_areas(id) ON DELETE CASCADE,
    nombre     text NOT NULL,
    actividad  text NOT NULL DEFAULT '',
    orden      integer NOT NULL DEFAULT 100
);
CREATE TABLE IF NOT EXISTS historico.epp_puesto_items (
    puesto_id  text NOT NULL REFERENCES historico.epp_puestos(id) ON DELETE CASCADE,
    epp_id     text NOT NULL REFERENCES historico.epp_catalogo(id),
    tipo       text NOT NULL CHECK (tipo IN ('Obligatorio', 'Condicional')),
    dias       integer NOT NULL CHECK (dias > 0),
    texto      text NOT NULL DEFAULT '',
    riesgo     text NOT NULL DEFAULT '',
    obs        text NOT NULL DEFAULT '',
    orden      integer NOT NULL DEFAULT 100,
    PRIMARY KEY (puesto_id, epp_id)
);
CREATE TABLE IF NOT EXISTS historico.epp_asignaciones (
    empleado_id  text NOT NULL,
    area_id      text NOT NULL REFERENCES historico.epp_areas(id) ON DELETE CASCADE,
    PRIMARY KEY (empleado_id, area_id)
);

CREATE TABLE IF NOT EXISTS historico.epp_stock (
    epp_id  text NOT NULL REFERENCES historico.epp_catalogo(id),
    talla   text NOT NULL,
    cant    integer NOT NULL DEFAULT 0 CHECK (cant >= 0),
    minimo  integer NOT NULL DEFAULT 2 CHECK (minimo >= 0),
    PRIMARY KEY (epp_id, talla)
);

CREATE TABLE IF NOT EXISTS historico.epp_solicitudes (
    id              bigserial PRIMARY KEY,
    empleado_id     text NOT NULL,
    nombre          text NOT NULL,
    area            text,
    cargo           text,
    estado          text NOT NULL DEFAULT 'PENDIENTE'
                    CHECK (estado IN ('POR_APROBAR', 'PENDIENTE', 'PREPARADA', 'ENTREGADA', 'CONFIRMADA', 'RECHAZADA', 'CANCELADA')),
    comentario      text NOT NULL DEFAULT '',
    creada          timestamptz NOT NULL DEFAULT now(),
    preparada_en    timestamptz,
    preparada_por   text,
    entregada_en    timestamptz,
    entregada_por   text,
    confirmada_en   timestamptz,
    firma           text,
    firma_origen    text CHECK (firma_origen IN ('BODEGA', 'APP')),
    recordatorios   timestamptz[] NOT NULL DEFAULT '{}',
    rechazada_en    timestamptz,
    rechazada_por   text,
    motivo_rechazo  text,
    cancelada_en    timestamptz
);
-- Aprobación de un EPP fuera del puesto (REQ-121 punto 4): estado POR_APROBAR y marcas de quién aprobó y de los avisos enviados
DO $$
DECLARE r record;
BEGIN
    FOR r IN SELECT c.conname FROM pg_constraint c WHERE c.conrelid = 'historico.epp_solicitudes'::regclass AND c.contype = 'c'
                AND pg_get_constraintdef(c.oid) LIKE '%estado%' AND pg_get_constraintdef(c.oid) NOT LIKE '%POR_APROBAR%' LOOP
        EXECUTE format('ALTER TABLE historico.epp_solicitudes DROP CONSTRAINT %I', r.conname);
        ALTER TABLE historico.epp_solicitudes ADD CONSTRAINT epp_solicitudes_estado_check
            CHECK (estado IN ('POR_APROBAR', 'PENDIENTE', 'PREPARADA', 'ENTREGADA', 'CONFIRMADA', 'RECHAZADA', 'CANCELADA'));
    END LOOP;
END $$;
ALTER TABLE historico.epp_solicitudes ADD COLUMN IF NOT EXISTS requiere_aprobacion boolean NOT NULL DEFAULT false;
ALTER TABLE historico.epp_solicitudes ADD COLUMN IF NOT EXISTS aprobada_por text;
ALTER TABLE historico.epp_solicitudes ADD COLUMN IF NOT EXISTS aprobada_en timestamptz;
ALTER TABLE historico.epp_solicitudes ADD COLUMN IF NOT EXISTS aviso_aprob_en timestamptz;
ALTER TABLE historico.epp_solicitudes ADD COLUMN IF NOT EXISTS aviso_resultado_en timestamptz;
-- 2 horas laborales de anticipación (REQ-121): hora desde la que se puede retirar + marcas de los avisos enviados
ALTER TABLE historico.epp_solicitudes ADD COLUMN IF NOT EXISTS entrega_desde timestamptz;
ALTER TABLE historico.epp_solicitudes ADD COLUMN IF NOT EXISTS aviso_hora_en timestamptz;
ALTER TABLE historico.epp_solicitudes ADD COLUMN IF NOT EXISTS aviso_listo_en timestamptz;
CREATE INDEX IF NOT EXISTS epp_solicitudes_empleado ON historico.epp_solicitudes (empleado_id, creada DESC);
CREATE INDEX IF NOT EXISTS epp_solicitudes_estado ON historico.epp_solicitudes (estado, creada);

CREATE TABLE IF NOT EXISTS historico.epp_items (
    solicitud_id  bigint NOT NULL REFERENCES historico.epp_solicitudes(id) ON DELETE CASCADE,
    linea         integer NOT NULL,
    epp_id        text NOT NULL REFERENCES historico.epp_catalogo(id),
    talla         text NOT NULL,
    cant          integer NOT NULL CHECK (cant BETWEEN 1 AND 50),
    motivo        text NOT NULL,
    PRIMARY KEY (solicitud_id, linea)
);

CREATE TABLE IF NOT EXISTS historico.epp_movimientos (
    id      bigserial PRIMARY KEY,
    en      timestamptz NOT NULL DEFAULT now(),
    epp_id  text NOT NULL,
    talla   text NOT NULL,
    delta   integer NOT NULL,
    quien   text NOT NULL,
    nota    text NOT NULL DEFAULT ''
);

-- Conexión con el Inventario de Odoo (productos: 030_epp_odoo.sql; puente: Apps Script epp_odoo.gs)
CREATE TABLE IF NOT EXISTS historico.epp_config (
    id    integer PRIMARY KEY CHECK (id = 1),
    odoo  boolean NOT NULL DEFAULT false
);
INSERT INTO historico.epp_config (id) VALUES (1) ON CONFLICT (id) DO NOTHING;
-- Quiénes aprueban (además del jefe inmediato de cada persona): Javier Jaya (2, bodega) y Bladimir Aimara (1000, SSOMA)
ALTER TABLE historico.epp_config ADD COLUMN IF NOT EXISTS aprobadores text[] NOT NULL DEFAULT ARRAY['2', '1000'];

CREATE TABLE IF NOT EXISTS historico.epp_productos (
    codigo   text PRIMARY KEY,          -- referencia interna en Odoo
    epp_id   text NOT NULL,             -- artículo de la matriz (epp_catalogo)
    talla    text NOT NULL,             -- etiqueta que ve la app
    nombre   text NOT NULL,
    orden    integer NOT NULL DEFAULT 100,
    UNIQUE (epp_id, talla)
);
ALTER TABLE historico.epp_solicitudes ADD COLUMN IF NOT EXISTS odoo_picking text;
REVOKE ALL ON historico.epp_config, historico.epp_productos FROM PUBLIC, tcontrol_lector, tcontrol_anon;

-- El catálogo, las áreas, los puestos y el stock inicial los carga 017_epp_matriz.sql (generado desde la matriz oficial).

CREATE OR REPLACE FUNCTION historico.epp_norm(t text) RETURNS text LANGUAGE sql IMMUTABLE AS
$$ SELECT translate(upper(coalesce(t, '')), 'ÁÉÍÓÚÜ', 'AEIOUU') $$;

-- Modo Odoo (030_epp_odoo.sql)
CREATE OR REPLACE FUNCTION historico.epp_usa_odoo() RETURNS boolean LANGUAGE sql STABLE AS
$$ SELECT coalesce((SELECT odoo FROM historico.epp_config WHERE id = 1), false) $$;

-- Tallas que se pueden elegir de un artículo: las de la matriz, o las etiquetas de los productos de Odoo
CREATE OR REPLACE FUNCTION historico.epp_tallas(x historico.epp_catalogo) RETURNS text[] LANGUAGE sql STABLE AS $$
    SELECT CASE WHEN historico.epp_usa_odoo()
                THEN coalesce((SELECT array_agg(o.talla ORDER BY o.orden) FROM historico.epp_productos o WHERE o.epp_id = x.id), '{}')
                ELSE x.tallas END
$$;

-- Líneas de una solicitud con su código de Odoo (para que Apps Script cree la salida)
CREATE OR REPLACE FUNCTION historico.epp_lineas_odoo(v_id bigint) RETURNS jsonb LANGUAGE sql STABLE AS $$
    SELECT coalesce(jsonb_agg(jsonb_build_object('codigo', o.codigo, 'nombre', coalesce(o.nombre, x.nombre || ' · ' || i.talla), 'cant', i.cant) ORDER BY i.linea), '[]')
      FROM historico.epp_items i JOIN historico.epp_catalogo x ON x.id = i.epp_id
      LEFT JOIN historico.epp_productos o ON o.epp_id = i.epp_id AND o.talla = i.talla
     WHERE i.solicitud_id = v_id
$$;

-- Lo que le corresponde a una persona: sus áreas con los puestos y el EPP de cada uno
-- Cambios de «qué recibe cada quien» hechos desde la app (quién, cuándo y qué había antes)
CREATE TABLE IF NOT EXISTS historico.epp_config_log (
    id      bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    en      timestamptz NOT NULL DEFAULT now(),
    quien   text NOT NULL,
    accion  text NOT NULL,
    detalle jsonb NOT NULL
);
REVOKE ALL ON historico.epp_config_log FROM PUBLIC;

CREATE OR REPLACE FUNCTION historico.epp_mi(v_emp text) RETURNS jsonb LANGUAGE sql STABLE AS $$
    SELECT coalesce(jsonb_agg(jsonb_build_object('id', a.id, 'nombre', a.nombre, 'puestos', (
        SELECT coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'nombre', p.nombre, 'actividad', p.actividad, 'epp', (
            SELECT coalesce(jsonb_agg(jsonb_build_object('eppId', i.epp_id, 'tipo', i.tipo, 'dias', i.dias, 'texto', i.texto,
                                                         'riesgo', i.riesgo, 'obs', i.obs) ORDER BY i.orden), '[]')
              FROM historico.epp_puesto_items i WHERE i.puesto_id = p.id
               AND (NOT historico.epp_usa_odoo() OR EXISTS (SELECT 1 FROM historico.epp_productos o WHERE o.epp_id = i.epp_id)))) ORDER BY p.orden), '[]')
          FROM historico.epp_puestos p WHERE p.area_id = a.id)) ORDER BY a.orden), '[]')
      FROM historico.epp_asignaciones x JOIN historico.epp_areas a ON a.id = x.area_id WHERE x.empleado_id = v_emp
$$;

CREATE OR REPLACE FUNCTION historico.epp_codigo(v_id bigint) RETURNS text LANGUAGE sql IMMUTABLE AS
$$ SELECT 'EPP-' || lpad(v_id::text, 4, '0') $$;

-- La firma no viaja en las listas: se pide aparte (accion ver_firma)
CREATE OR REPLACE FUNCTION historico.epp_json(s historico.epp_solicitudes) RETURNS jsonb LANGUAGE sql STABLE AS $$
    SELECT jsonb_strip_nulls(jsonb_build_object(
        'id', historico.epp_codigo(s.id), 'empleadoId', s.empleado_id, 'nombre', s.nombre, 'area', s.area, 'cargo', s.cargo,
        'estado', s.estado, 'comentario', s.comentario, 'creada', s.creada, 'entregaDesde', s.entrega_desde, 'requiereAprobacion', s.requiere_aprobacion, 'aprobadaPor', s.aprobada_por, 'aprobadaEn', s.aprobada_en,
        'preparadaEn', s.preparada_en, 'preparadaPor', s.preparada_por,
        'entregadaEn', s.entregada_en, 'entregadaPor', s.entregada_por, 'confirmadaEn', s.confirmada_en,
        'firmaOrigen', s.firma_origen, 'tieneFirma', s.firma IS NOT NULL, 'recordatorios', to_jsonb(s.recordatorios),
        'motivoRechazo', s.motivo_rechazo,
        'items', (SELECT coalesce(jsonb_agg(jsonb_build_object('eppId', i.epp_id, 'talla', i.talla, 'cant', i.cant, 'motivo', i.motivo) ORDER BY i.linea), '[]')
                    FROM historico.epp_items i WHERE i.solicitud_id = s.id)))
$$;

CREATE OR REPLACE FUNCTION historico.epp_firma_valida(f text) RETURNS boolean LANGUAGE sql IMMUTABLE AS
$$ SELECT coalesce(length(f) <= 40000 AND f ~ '^data:image/png;base64,[A-Za-z0-9+/=]+$', false) $$;

CREATE OR REPLACE FUNCTION api.epp(p jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = historico, public AS $$
DECLARE
    c         jsonb := historico.eval_claims();
    v_yo      text := btrim(coalesce(c->>'empleado_id', ''));
    v_acc     text := coalesce(p->>'accion', 'inicio');
    v_emp     historico.empleados;
    v_mi      jsonb;
    v_bodega  boolean;
    v_quien   text;
    v_id      bigint := nullif(left(regexp_replace(coalesce(p->>'id', ''), '\D', '', 'g'), 12), '')::bigint;
    v_s       historico.epp_solicitudes;
    v_firma   text := p->>'firma';
    v_item    jsonb;
    v_cat     historico.epp_catalogo;
    v_ids     bigint[];
    v_cant    integer;
    v_linea   integer := 0;
    v_r       record;
    v_n       integer;
    v_h       jsonb;
    v_dias    jsonb;
    v_sin     jsonb;
    v_x       jsonb;
    v_k       integer;
    v_a       text;
    v_b       text;
    v_ult     text;
    v_urg     text;
    v_odoo    boolean := historico.epp_usa_odoo();
    v_para    historico.empleados;
    v_config  boolean;
    v_antes   jsonb;
    v_desde   timestamptz;
    v_fsal    date;
    v_devid   bigint;
    v_dent    jsonb := '[]';
    v_fuera   jsonb := '[]';
    v_dentro  boolean;
    v_s2      historico.epp_solicitudes;
    v_cod     text;
    v_cod2    text;
BEGIN
    IF coalesce(c->>'eval', '') <> 'true' OR v_yo = '' THEN
        RETURN jsonb_build_object('ok', false, 'error', 'Sesión no válida. Vuelve a ingresar tu PIN.');
    END IF;
    SELECT * INTO v_emp FROM historico.empleados e WHERE e.id = v_yo AND coalesce(e.activo, true);
    IF NOT FOUND THEN
        RETURN jsonb_build_object('ok', false, 'error', 'No encontramos tu ficha de colaborador.');
    END IF;
    v_quien := v_emp.nombre;
    v_bodega := historico.epp_norm(v_emp.cargo) LIKE '%BODEGA%' OR historico.eval_es_master(c);
    -- Configurar qué recibe cada quien: SSOMA y administradores (bodega solo entrega)
    v_config := historico.epp_norm(v_emp.cargo) LIKE '%SSOMA%' OR historico.eval_es_master(c);
    v_mi := historico.epp_mi(v_yo);

    -- ---------------------------------------------------- colaborador
    IF v_acc = 'inicio' THEN
        RETURN jsonb_build_object('ok', true,
            'yo', jsonb_build_object('id', v_emp.id, 'nombre', v_emp.nombre, 'area', v_emp.area, 'cargo', v_emp.cargo),
            'bodega', v_bodega, 'configura', v_config, 'mi', v_mi, 'odoo', v_odoo,
            'aprueba', (v_yo = ANY (SELECT unnest(g.aprobadores) FROM historico.epp_config g WHERE g.id = 1)
                        OR EXISTS (SELECT 1 FROM historico.empleados j WHERE j.jefe_inmediato_id = v_yo AND coalesce(j.activo, true))
                        OR historico.eval_es_master(c)),
            'porAprobar', (SELECT coalesce(jsonb_agg(historico.epp_json(s) ORDER BY s.creada), '[]') FROM historico.epp_solicitudes s
                            WHERE s.estado = 'POR_APROBAR' AND (historico.epp_aprueba(v_yo, s) OR (historico.eval_es_master(c) AND s.empleado_id <> v_yo))),
            'productos', (SELECT coalesce(jsonb_agg(jsonb_build_object('eppId', o.epp_id, 'talla', o.talla, 'codigo', o.codigo)), '[]') FROM historico.epp_productos o WHERE v_odoo),
            'catalogo', (SELECT coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'nombre', x.nombre, 'categoria', x.categoria, 'icono', x.icono,
                            'tallas', to_jsonb(historico.epp_tallas(x)), 'maxCant', x.max_cant, 'libre', x.entrega_libre) ORDER BY x.orden), '[]')
                           FROM historico.epp_catalogo x WHERE x.activo),
            'horario', (SELECT jsonb_build_object('config', e.horario, 'por', e.actualizado_por, 'en', e.actualizado_en) FROM historico.epp_horario e WHERE e.id = 1),
            'estadoHorario', historico.epp_horario_estado(),
            'solicitudes', (SELECT coalesce(jsonb_agg(historico.epp_json(s) ORDER BY s.creada DESC), '[]')
                              FROM historico.epp_solicitudes s WHERE s.empleado_id = v_yo));
    END IF;

    -- ---------------------------------------------------- qué recibe cada quien (SSOMA y administradores)
    IF v_acc IN ('config', 'config_item', 'config_quitar', 'config_persona') THEN
        IF NOT v_config THEN RETURN jsonb_build_object('ok', false, 'error', 'Solo para SSOMA y administradores.'); END IF;

        IF v_acc = 'config_item' OR v_acc = 'config_quitar' THEN
            v_a := btrim(coalesce(p->>'puestoId', ''));
            v_b := btrim(coalesce(p->>'eppId', ''));
            IF NOT EXISTS (SELECT 1 FROM historico.epp_puestos q WHERE q.id = v_a) THEN
                RETURN jsonb_build_object('ok', false, 'error', 'Puesto no encontrado.');
            END IF;
            SELECT to_jsonb(i) INTO v_antes FROM historico.epp_puesto_items i WHERE i.puesto_id = v_a AND i.epp_id = v_b;
            IF v_acc = 'config_quitar' THEN
                IF v_antes IS NULL THEN RETURN jsonb_build_object('ok', false, 'error', 'Ese puesto ya no tiene el artículo.'); END IF;
                DELETE FROM historico.epp_puesto_items WHERE puesto_id = v_a AND epp_id = v_b;
            ELSE
                IF NOT EXISTS (SELECT 1 FROM historico.epp_catalogo x WHERE x.id = v_b AND x.activo) THEN
                    RETURN jsonb_build_object('ok', false, 'error', 'Artículo no encontrado.');
                END IF;
                v_k := nullif(left(regexp_replace(coalesce(p->>'dias', ''), '\D', '', 'g'), 6), '')::integer;
                IF coalesce(p->>'tipo', '') NOT IN ('Obligatorio', 'Condicional') OR v_k IS NULL OR v_k NOT BETWEEN 1 AND 3650 THEN
                    RETURN jsonb_build_object('ok', false, 'error', 'Indica el tipo y un plazo de reposición de 1 día a 10 años.');
                END IF;
                INSERT INTO historico.epp_puesto_items (puesto_id, epp_id, tipo, dias, texto, obs, orden)
                VALUES (v_a, v_b, p->>'tipo', v_k, left(btrim(coalesce(p->>'texto', '')), 30), left(btrim(coalesce(p->>'obs', '')), 160),
                        (SELECT coalesce(max(orden), 0) + 10 FROM historico.epp_puesto_items WHERE puesto_id = v_a))
                ON CONFLICT (puesto_id, epp_id) DO UPDATE SET tipo = EXCLUDED.tipo, dias = EXCLUDED.dias, texto = EXCLUDED.texto, obs = EXCLUDED.obs;
            END IF;
            INSERT INTO historico.epp_config_log (quien, accion, detalle)
            VALUES (v_quien, v_acc, jsonb_build_object('puesto', v_a, 'epp', v_b, 'antes', v_antes,
                    'despues', (SELECT to_jsonb(i) FROM historico.epp_puesto_items i WHERE i.puesto_id = v_a AND i.epp_id = v_b)));
            RETURN jsonb_build_object('ok', true);
        END IF;

        IF v_acc = 'config_persona' THEN
            v_a := btrim(coalesce(p->>'empleadoId', ''));
            IF NOT EXISTS (SELECT 1 FROM historico.empleados e WHERE e.id = v_a AND coalesce(e.activo, true)) THEN
                RETURN jsonb_build_object('ok', false, 'error', 'No encontramos la ficha de esa persona.');
            END IF;
            v_x := coalesce(p->'areas', '[]'::jsonb);
            IF jsonb_typeof(v_x) <> 'array' OR EXISTS (SELECT 1 FROM jsonb_array_elements_text(v_x) t WHERE NOT EXISTS (SELECT 1 FROM historico.epp_areas a WHERE a.id = t)) THEN
                RETURN jsonb_build_object('ok', false, 'error', 'Área no válida.');
            END IF;
            SELECT coalesce(jsonb_agg(area_id ORDER BY area_id), '[]') INTO v_antes FROM historico.epp_asignaciones WHERE empleado_id = v_a;
            DELETE FROM historico.epp_asignaciones WHERE empleado_id = v_a;
            INSERT INTO historico.epp_asignaciones (empleado_id, area_id) SELECT DISTINCT v_a, t FROM jsonb_array_elements_text(v_x) t;
            INSERT INTO historico.epp_config_log (quien, accion, detalle)
            VALUES (v_quien, v_acc, jsonb_build_object('empleado', v_a, 'antes', v_antes, 'despues', v_x));
            RETURN jsonb_build_object('ok', true);
        END IF;

        RETURN jsonb_build_object('ok', true,
            'areas', (SELECT coalesce(jsonb_agg(jsonb_build_object('id', a.id, 'nombre', a.nombre, 'puestos', (
                        SELECT coalesce(jsonb_agg(jsonb_build_object('id', q.id, 'nombre', q.nombre, 'items', (
                            SELECT coalesce(jsonb_agg(jsonb_build_object('eppId', i.epp_id, 'tipo', i.tipo, 'dias', i.dias, 'texto', i.texto, 'obs', i.obs) ORDER BY i.orden), '[]')
                              FROM historico.epp_puesto_items i WHERE i.puesto_id = q.id)) ORDER BY q.orden), '[]')
                          FROM historico.epp_puestos q WHERE q.area_id = a.id)) ORDER BY a.orden), '[]') FROM historico.epp_areas a),
            'personas', (SELECT coalesce(jsonb_agg(jsonb_build_object('id', e.id, 'nombre', e.nombre, 'cargo', e.cargo,
                        'areas', (SELECT coalesce(jsonb_agg(x.area_id), '[]') FROM historico.epp_asignaciones x WHERE x.empleado_id = e.id)) ORDER BY e.nombre), '[]')
                    FROM historico.empleados e WHERE coalesce(e.activo, true)));
    END IF;

    IF v_acc IN ('solicitar', 'directa') THEN
        v_para := v_emp;
        IF v_acc = 'directa' THEN
            IF NOT v_bodega THEN RETURN jsonb_build_object('ok', false, 'error', 'Solo para el personal de bodega.'); END IF;
            SELECT * INTO v_para FROM historico.empleados e WHERE e.id = btrim(coalesce(p->>'empleadoId', '')) AND coalesce(e.activo, true);
            IF NOT FOUND THEN RETURN jsonb_build_object('ok', false, 'error', 'No encontramos la ficha de esa persona.'); END IF;
        END IF;
        IF jsonb_typeof(p->'items') <> 'array' OR jsonb_array_length(p->'items') NOT BETWEEN 1 AND 15 THEN
            RETURN jsonb_build_object('ok', false, 'error', 'Agrega entre 1 y 15 artículos.');
        END IF;
        FOR v_item IN SELECT * FROM jsonb_array_elements(p->'items') LOOP
            SELECT * INTO v_cat FROM historico.epp_catalogo x WHERE x.id = v_item->>'eppId' AND x.activo;
            IF NOT FOUND THEN RETURN jsonb_build_object('ok', false, 'error', 'Hay un artículo que no existe.'); END IF;
            v_dentro := EXISTS (
                    SELECT 1 FROM historico.epp_asignaciones x JOIN historico.epp_puestos q ON q.area_id = x.area_id
                      JOIN historico.epp_puesto_items i ON i.puesto_id = q.id
                     WHERE x.empleado_id = v_para.id AND i.epp_id = v_cat.id);
            IF NOT v_dentro AND v_acc = 'directa' THEN
                RETURN jsonb_build_object('ok', false, 'error', 'Hay un EPP que no corresponde al puesto.');
            END IF;
            -- Lo que no es del puesto no se rechaza: espera la aprobación del jefe, de Javier o de Bladimir
            IF v_dentro THEN v_dent := v_dent || jsonb_build_array(v_item); ELSE v_fuera := v_fuera || jsonb_build_array(v_item); END IF;
            -- Evita pedidos duplicados (doble toque en Enviar): el mismo artículo ya está en trámite
            IF EXISTS (SELECT 1 FROM historico.epp_solicitudes q JOIN historico.epp_items qi ON qi.solicitud_id = q.id
                        WHERE q.empleado_id = v_para.id AND q.estado IN ('POR_APROBAR', 'PENDIENTE', 'PREPARADA') AND qi.epp_id = v_cat.id) THEN
                RETURN jsonb_build_object('ok', false, 'error', 'Ya hay una solicitud en trámite de ' || v_cat.nombre || '.');
            END IF;
            IF NOT (v_item->>'talla' = ANY (historico.epp_tallas(v_cat))) THEN
                RETURN jsonb_build_object('ok', false, 'error', 'Talla no válida para ' || v_cat.nombre || '.');
            END IF;
            IF coalesce(v_item->>'cant', '') !~ '^[0-9]{1,2}$' OR (v_item->>'cant')::int NOT BETWEEN 1 AND v_cat.max_cant THEN
                RETURN jsonb_build_object('ok', false, 'error', format('La cantidad de %s debe ser de 1 a %s.', v_cat.nombre, v_cat.max_cant));
            END IF;
            IF coalesce(v_item->>'motivo', '') NOT IN ('Primera entrega', 'Reposición por desgaste', 'Reposición por daño', 'Pérdida') THEN
                RETURN jsonb_build_object('ok', false, 'error', 'Motivo no válido.');
            END IF;
        END LOOP;
        IF jsonb_array_length(v_fuera) > 0 AND length(btrim(coalesce(p->>'comentario', ''))) < 5 THEN
            RETURN jsonb_build_object('ok', false, 'error', 'Explica para qué necesitas un EPP que no es de tu puesto (mínimo 5 letras).');
        END IF;
        IF jsonb_array_length(v_dent) > 0 THEN
            INSERT INTO historico.epp_solicitudes (empleado_id, nombre, area, cargo, comentario)
            VALUES (v_para.id, v_para.nombre, v_para.area, v_para.cargo, left(coalesce(p->>'comentario', ''), 300)) RETURNING * INTO v_s;
            -- la entrega directa nace «por retirar»: se entrega con el mismo paso que un pedido
            IF v_acc = 'directa' THEN
                UPDATE historico.epp_solicitudes SET estado = 'PREPARADA', preparada_en = now(), preparada_por = v_quien WHERE id = v_s.id;
            END IF;
            v_linea := 0;
            FOR v_item IN SELECT * FROM jsonb_array_elements(v_dent) LOOP
                v_linea := v_linea + 1;
                INSERT INTO historico.epp_items (solicitud_id, linea, epp_id, talla, cant, motivo)
                VALUES (v_s.id, v_linea, v_item->>'eppId', v_item->>'talla', (v_item->>'cant')::int, v_item->>'motivo');
            END LOOP;
            -- Un pedido del colaborador se puede retirar 2 horas laborales después (según el horario de entrega de bodega);
            -- la entrega directa de bodega no espera
            IF v_acc = 'solicitar' THEN
                UPDATE historico.epp_solicitudes SET entrega_desde = historico.epp_sumar_laborales(v_s.creada, 120) WHERE id = v_s.id
                RETURNING entrega_desde INTO v_desde;
            END IF;
            v_cod := historico.epp_codigo(v_s.id);
        END IF;
        -- Lo que no es del puesto: solicitud aparte que espera la aprobación
        IF jsonb_array_length(v_fuera) > 0 THEN
            INSERT INTO historico.epp_solicitudes (empleado_id, nombre, area, cargo, comentario, estado, requiere_aprobacion)
            VALUES (v_para.id, v_para.nombre, v_para.area, v_para.cargo, left(coalesce(p->>'comentario', ''), 300), 'POR_APROBAR', true) RETURNING * INTO v_s2;
            v_linea := 0;
            FOR v_item IN SELECT * FROM jsonb_array_elements(v_fuera) LOOP
                v_linea := v_linea + 1;
                INSERT INTO historico.epp_items (solicitud_id, linea, epp_id, talla, cant, motivo)
                VALUES (v_s2.id, v_linea, v_item->>'eppId', v_item->>'talla', (v_item->>'cant')::int, v_item->>'motivo');
            END LOOP;
            v_cod2 := historico.epp_codigo(v_s2.id);
        END IF;
        RETURN jsonb_strip_nulls(jsonb_build_object('ok', true, 'id', coalesce(v_cod, v_cod2), 'entregaDesde', v_desde, 'porAprobar', v_cod2));
    END IF;

    IF v_acc IN ('cancelar', 'firmar', 'ver_firma', 'preparar', 'rechazar', 'entregar', 'entregar_verificar', 'recordar', 'datos_odoo', 'aprobar', 'no_aprobar') THEN
        SELECT * INTO v_s FROM historico.epp_solicitudes s WHERE s.id = v_id FOR UPDATE;
        IF NOT FOUND THEN RETURN jsonb_build_object('ok', false, 'error', 'La solicitud ya no existe.'); END IF;
    END IF;

    IF v_acc = 'ver_firma' THEN
        IF v_s.empleado_id <> v_yo AND NOT v_bodega THEN
            RETURN jsonb_build_object('ok', false, 'error', 'No tienes acceso a esta firma.');
        END IF;
        RETURN jsonb_build_object('ok', true, 'firma', v_s.firma);
    END IF;

    -- Para Apps Script: a qué salida de Odoo corresponde y la firma (dueño o bodega)
    IF v_acc = 'datos_odoo' THEN
        IF v_s.empleado_id <> v_yo AND NOT v_bodega THEN RETURN jsonb_build_object('ok', false, 'error', 'No tienes acceso.'); END IF;
        RETURN jsonb_build_object('ok', true, 'picking', v_s.odoo_picking, 'firma', v_s.firma);
    END IF;

    IF v_acc = 'cancelar' THEN
        IF v_s.empleado_id <> v_yo THEN RETURN jsonb_build_object('ok', false, 'error', 'Esta solicitud no es tuya.'); END IF;
        IF v_s.estado NOT IN ('PENDIENTE', 'POR_APROBAR') THEN RETURN jsonb_build_object('ok', false, 'error', 'Ya no se puede cancelar: bodega la está atendiendo.'); END IF;
        UPDATE historico.epp_solicitudes SET estado = 'CANCELADA', cancelada_en = now() WHERE id = v_s.id;
        RETURN jsonb_build_object('ok', true);
    END IF;

    -- Aprobar o no aprobar un EPP que no es del puesto: el jefe inmediato, Javier o Bladimir (nunca lo propio)
    IF v_acc IN ('aprobar', 'no_aprobar') THEN
        IF v_s.estado <> 'POR_APROBAR' THEN RETURN jsonb_build_object('ok', false, 'error', 'La solicitud cambió de estado. Actualiza la pantalla.'); END IF;
        IF NOT (historico.epp_aprueba(v_yo, v_s) OR (historico.eval_es_master(c) AND v_s.empleado_id <> v_yo)) THEN
            RETURN jsonb_build_object('ok', false, 'error', 'No puedes aprobar esta solicitud.');
        END IF;
        IF v_acc = 'aprobar' THEN
            UPDATE historico.epp_solicitudes SET estado = 'PENDIENTE', aprobada_por = v_quien, aprobada_en = now(),
                   entrega_desde = historico.epp_sumar_laborales(now(), 120) WHERE id = v_s.id RETURNING entrega_desde INTO v_desde;
            RETURN jsonb_strip_nulls(jsonb_build_object('ok', true, 'entregaDesde', v_desde));
        END IF;
        IF btrim(coalesce(p->>'motivo', '')) = '' THEN RETURN jsonb_build_object('ok', false, 'error', 'Indica el motivo.'); END IF;
        UPDATE historico.epp_solicitudes SET estado = 'RECHAZADA', rechazada_en = now(), rechazada_por = v_quien,
               motivo_rechazo = left(btrim(p->>'motivo'), 300) WHERE id = v_s.id;
        RETURN jsonb_build_object('ok', true);
    END IF;

    IF v_acc = 'firmar' THEN
        IF v_s.empleado_id <> v_yo THEN RETURN jsonb_build_object('ok', false, 'error', 'Esta entrega no es tuya.'); END IF;
        IF v_s.estado <> 'ENTREGADA' THEN RETURN jsonb_build_object('ok', false, 'error', 'Esta entrega ya no está pendiente de firma.'); END IF;
        IF NOT historico.epp_firma_valida(v_firma) THEN RETURN jsonb_build_object('ok', false, 'error', 'Falta la firma.'); END IF;
        UPDATE historico.epp_solicitudes SET estado = 'CONFIRMADA', confirmada_en = now(), firma = v_firma, firma_origen = 'APP' WHERE id = v_s.id;
        RETURN jsonb_build_object('ok', true);
    END IF;

    -- ---------------------------------------------------- despachador
    IF v_acc NOT IN ('despacho', 'preparar', 'rechazar', 'entregar', 'entregar_verificar', 'firmar_bodega', 'recordar', 'ingreso', 'horario_guardar', 'libre', 'personas', 'mi_de', 'devolver') THEN
        RETURN jsonb_build_object('ok', false, 'error', 'Acción no válida.');
    END IF;
    IF NOT v_bodega THEN
        RETURN jsonb_build_object('ok', false, 'error', 'Solo para el personal de bodega.');
    END IF;

    -- Horario de entrega: el bodeguero define ventanas por día, días sin entrega y una nota
    IF v_acc = 'horario_guardar' THEN
        v_dias := '{}'::jsonb;
        FOR v_k IN 0..6 LOOP
            v_x := coalesce(p->'dias'->(v_k::text), '[]'::jsonb);
            IF jsonb_typeof(v_x) <> 'array' OR jsonb_array_length(v_x) > 3 THEN
                RETURN jsonb_build_object('ok', false, 'error', 'Cada día admite hasta 3 horarios.');
            END IF;
            v_ult := '00:00';
            FOR v_h IN SELECT value FROM jsonb_array_elements(v_x) LOOP
                v_a := v_h->>0; v_b := v_h->>1;
                IF jsonb_typeof(v_h) <> 'array' OR v_a IS NULL OR v_b IS NULL
                   OR v_a !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' OR v_b !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' THEN
                    RETURN jsonb_build_object('ok', false, 'error', 'Hora no válida (usa HH:MM).');
                END IF;
                IF v_a >= v_b THEN RETURN jsonb_build_object('ok', false, 'error', 'En cada horario la hora de inicio debe ser menor que la de fin.'); END IF;
                IF v_a < v_ult AND v_ult <> '00:00' THEN RETURN jsonb_build_object('ok', false, 'error', 'Los horarios de un mismo día no pueden cruzarse.'); END IF;
                v_ult := v_b;
            END LOOP;
            v_dias := v_dias || jsonb_build_object(v_k::text, v_x);
        END LOOP;
        v_sin := '[]'::jsonb;
        IF jsonb_typeof(coalesce(p->'sinEntrega', '[]'::jsonb)) <> 'array' OR jsonb_array_length(coalesce(p->'sinEntrega', '[]'::jsonb)) > 60 THEN
            RETURN jsonb_build_object('ok', false, 'error', 'Máximo 60 días sin entrega.');
        END IF;
        FOR v_h IN SELECT value FROM jsonb_array_elements(coalesce(p->'sinEntrega', '[]'::jsonb)) LOOP
            IF coalesce(v_h->>'fecha', '') !~ '^\d{4}-\d{2}-\d{2}$' THEN RETURN jsonb_build_object('ok', false, 'error', 'Fecha no válida en días sin entrega.'); END IF;
            BEGIN PERFORM (v_h->>'fecha')::date; EXCEPTION WHEN others THEN RETURN jsonb_build_object('ok', false, 'error', 'Fecha no válida en días sin entrega.'); END;
            v_sin := v_sin || jsonb_build_array(jsonb_build_object('fecha', v_h->>'fecha', 'nota', left(btrim(coalesce(v_h->>'nota', '')), 120)));
        END LOOP;
        UPDATE historico.epp_horario
           SET horario = jsonb_build_object('dias', v_dias, 'sinEntrega', v_sin, 'nota', left(btrim(coalesce(p->>'nota', '')), 200)),
               actualizado_en = now(), actualizado_por = v_quien
         WHERE id = 1;
        RETURN jsonb_build_object('ok', true);
    END IF;

    -- EPP de entrega libre: se puede entregar fuera del horario (equipo crítico)
    IF v_acc = 'libre' THEN
        UPDATE historico.epp_catalogo SET entrega_libre = coalesce((p->>'libre')::boolean, false) WHERE id = p->>'eppId';
        IF NOT FOUND THEN RETURN jsonb_build_object('ok', false, 'error', 'Artículo no encontrado.'); END IF;
        RETURN jsonb_build_object('ok', true);
    END IF;

    -- Entrega directa: a quién y qué le corresponde
    IF v_acc = 'personas' AND coalesce(p->>'todas', '') = 'si' THEN
        -- Devoluciones: cualquier ficha, también las ya dadas de baja
        RETURN jsonb_build_object('ok', true, 'personas', (SELECT coalesce(jsonb_agg(jsonb_build_object('id', e.id, 'nombre', e.nombre, 'cargo', e.cargo, 'activo', coalesce(e.activo, true)) ORDER BY e.nombre), '[]')
            FROM historico.empleados e));
    END IF;
    IF v_acc = 'personas' THEN
        RETURN jsonb_build_object('ok', true, 'personas', (SELECT coalesce(jsonb_agg(jsonb_build_object('id', e.id, 'nombre', e.nombre, 'cargo', e.cargo) ORDER BY e.nombre), '[]')
            FROM historico.empleados e WHERE coalesce(e.activo, true) AND EXISTS (SELECT 1 FROM historico.epp_asignaciones x WHERE x.empleado_id = e.id)));
    END IF;
    IF v_acc = 'mi_de' THEN
        RETURN jsonb_build_object('ok', true, 'mi', historico.epp_mi(btrim(coalesce(p->>'empleadoId', ''))));
    END IF;

    IF v_acc = 'despacho' THEN
        RETURN jsonb_build_object('ok', true,
            'productos', (SELECT coalesce(jsonb_agg(jsonb_build_object('eppId', o.epp_id, 'talla', o.talla, 'codigo', o.codigo)), '[]')
                            FROM historico.epp_productos o WHERE historico.epp_usa_odoo()),
            'stock', (SELECT coalesce(jsonb_agg(jsonb_build_object('eppId', k.epp_id, 'talla', k.talla, 'cant', k.cant, 'min', k.minimo)), '[]') FROM historico.epp_stock k),
            'solicitudes', (SELECT coalesce(jsonb_agg(historico.epp_json(s) ORDER BY s.creada DESC), '[]') FROM (
                SELECT * FROM historico.epp_solicitudes WHERE estado IN ('POR_APROBAR', 'PENDIENTE', 'PREPARADA', 'ENTREGADA')
                UNION ALL
                (SELECT * FROM historico.epp_solicitudes WHERE estado = 'CONFIRMADA' ORDER BY entregada_en DESC LIMIT 300)) s),
            'devoluciones', (SELECT coalesce(jsonb_agg(historico.epp_dev_json(d) ORDER BY d.registrada_en DESC), '[]')
                               FROM (SELECT * FROM historico.epp_devoluciones ORDER BY registrada_en DESC LIMIT 150) d));
    END IF;

    -- Devolución por desvinculación (solo zapatos y ropa de trabajo): deja registro y avisa a Talento Humano; no mueve existencias
    IF v_acc = 'devolver' THEN
        SELECT * INTO v_para FROM historico.empleados e WHERE e.id = btrim(coalesce(p->>'empleadoId', ''));
        IF NOT FOUND THEN RETURN jsonb_build_object('ok', false, 'error', 'No encontramos la ficha de esa persona.'); END IF;
        IF coalesce(p->>'fechaSalida', '') !~ '^\d{4}-\d{2}-\d{2}$' THEN RETURN jsonb_build_object('ok', false, 'error', 'Indica la fecha de salida.'); END IF;
        v_fsal := (p->>'fechaSalida')::date;
        IF v_fsal < current_date - 120 OR v_fsal > current_date + 30 THEN
            RETURN jsonb_build_object('ok', false, 'error', 'La fecha de salida no es válida (hasta 120 días atrás o 30 adelante).');
        END IF;
        IF jsonb_typeof(p->'items') <> 'array' OR jsonb_array_length(p->'items') NOT BETWEEN 1 AND 15 THEN
            RETURN jsonb_build_object('ok', false, 'error', 'Agrega entre 1 y 15 prendas.');
        END IF;
        FOR v_item IN SELECT * FROM jsonb_array_elements(p->'items') LOOP
            SELECT * INTO v_cat FROM historico.epp_catalogo x WHERE x.id = v_item->>'eppId' AND x.activo;
            IF NOT FOUND OR v_cat.categoria NOT IN ('Pies', 'Ropa') THEN
                RETURN jsonb_build_object('ok', false, 'error', 'Solo se devuelven zapatos y ropa de trabajo.');
            END IF;
            IF NOT (v_item->>'talla' = ANY (historico.epp_tallas(v_cat))) THEN
                RETURN jsonb_build_object('ok', false, 'error', 'Talla no válida para ' || v_cat.nombre || '.');
            END IF;
            IF coalesce(v_item->>'cant', '') !~ '^[0-9]{1,2}$' OR (v_item->>'cant')::int NOT BETWEEN 1 AND v_cat.max_cant THEN
                RETURN jsonb_build_object('ok', false, 'error', format('La cantidad de %s debe ser de 1 a %s.', v_cat.nombre, v_cat.max_cant));
            END IF;
            IF coalesce(v_item->>'estado', '') NOT IN ('Reutilizable', 'Desechar') THEN
                RETURN jsonb_build_object('ok', false, 'error', 'Indica el estado de ' || v_cat.nombre || '.');
            END IF;
        END LOOP;
        -- doble toque en Registrar: la misma persona y fecha en los últimos 5 minutos
        IF EXISTS (SELECT 1 FROM historico.epp_devoluciones d WHERE d.empleado_id = v_para.id AND d.fecha_salida = v_fsal AND d.registrada_en > now() - interval '5 minutes') THEN
            RETURN jsonb_build_object('ok', false, 'error', 'Ya registraste una devolución de esta persona hace un momento.');
        END IF;
        INSERT INTO historico.epp_devoluciones (empleado_id, nombre, area, cargo, fecha_salida, nota, registrada_por)
        VALUES (v_para.id, v_para.nombre, v_para.area, v_para.cargo, v_fsal, left(btrim(coalesce(p->>'nota', '')), 200), v_quien)
        RETURNING id INTO v_devid;
        v_linea := 0;
        FOR v_item IN SELECT * FROM jsonb_array_elements(p->'items') LOOP
            v_linea := v_linea + 1;
            INSERT INTO historico.epp_devolucion_items (devolucion_id, linea, epp_id, talla, cant, estado)
            VALUES (v_devid, v_linea, v_item->>'eppId', v_item->>'talla', (v_item->>'cant')::int, v_item->>'estado');
        END LOOP;
        RETURN jsonb_build_object('ok', true, 'id', historico.epp_codigo_dev(v_devid));
    END IF;

    IF v_acc = 'preparar' THEN
        IF v_s.estado <> 'PENDIENTE' THEN RETURN jsonb_build_object('ok', false, 'error', 'La solicitud cambió de estado. Actualiza la pantalla.'); END IF;
        UPDATE historico.epp_solicitudes SET estado = 'PREPARADA', preparada_en = now(), preparada_por = v_quien WHERE id = v_s.id;
        RETURN jsonb_build_object('ok', true);
    END IF;

    IF v_acc = 'rechazar' THEN
        IF v_s.estado NOT IN ('PENDIENTE', 'PREPARADA') THEN RETURN jsonb_build_object('ok', false, 'error', 'La solicitud cambió de estado. Actualiza la pantalla.'); END IF;
        IF btrim(coalesce(p->>'motivo', '')) = '' THEN RETURN jsonb_build_object('ok', false, 'error', 'Indica el motivo.'); END IF;
        UPDATE historico.epp_solicitudes SET estado = 'RECHAZADA', rechazada_en = now(), rechazada_por = v_quien,
               motivo_rechazo = left(btrim(p->>'motivo'), 300) WHERE id = v_s.id;
        RETURN jsonb_build_object('ok', true);
    END IF;

    IF v_acc = 'recordar' THEN
        IF v_s.estado <> 'ENTREGADA' THEN RETURN jsonb_build_object('ok', false, 'error', 'Esta entrega ya no está pendiente de firma.'); END IF;
        IF EXISTS (SELECT 1 FROM unnest(v_s.recordatorios) r WHERE (r AT TIME ZONE 'America/Guayaquil')::date = historico.eval_hoy()) THEN
            RETURN jsonb_build_object('ok', false, 'error', 'Ya se recordó hoy.');
        END IF;
        UPDATE historico.epp_solicitudes SET recordatorios = recordatorios || now() WHERE id = v_s.id;
        RETURN jsonb_build_object('ok', true);
    END IF;

    IF v_acc = 'ingreso' AND v_odoo THEN
        RETURN jsonb_build_object('ok', false, 'error', 'Los ingresos se registran en Odoo (80 Recepción EPP).');
    END IF;

    IF v_acc = 'ingreso' THEN
        v_n := CASE WHEN coalesce(p->>'cant', '') ~ '^[0-9]{1,4}$' THEN (p->>'cant')::int ELSE 0 END;
        IF v_n <= 0 THEN RETURN jsonb_build_object('ok', false, 'error', 'Indica una cantidad mayor a 0.'); END IF;
        UPDATE historico.epp_stock SET cant = cant + v_n WHERE epp_id = p->>'eppId' AND talla = p->>'talla';
        IF NOT FOUND THEN RETURN jsonb_build_object('ok', false, 'error', 'Artículo no encontrado.'); END IF;
        INSERT INTO historico.epp_movimientos (epp_id, talla, delta, quien, nota) VALUES (p->>'eppId', p->>'talla', v_n, v_quien, 'Ingreso');
        RETURN jsonb_build_object('ok', true);
    END IF;

    IF v_acc = 'firmar_bodega' THEN
        IF NOT historico.epp_firma_valida(v_firma) THEN RETURN jsonb_build_object('ok', false, 'error', 'Falta la firma.'); END IF;
        SELECT array_agg(nullif(left(regexp_replace(x, '\D', '', 'g'), 12), '')::bigint) INTO v_ids FROM jsonb_array_elements_text(coalesce(p->'ids', '[]')) x;
        IF coalesce(cardinality(v_ids), 0) = 0 THEN RETURN jsonb_build_object('ok', false, 'error', 'No hay entregas para firmar.'); END IF;
        PERFORM 1 FROM historico.epp_solicitudes s WHERE s.id = ANY (v_ids) FOR UPDATE;
        IF (SELECT count(DISTINCT s.empleado_id) FROM historico.epp_solicitudes s WHERE s.id = ANY (v_ids)) <> 1
           OR EXISTS (SELECT 1 FROM unnest(v_ids) i LEFT JOIN historico.epp_solicitudes s ON s.id = i WHERE s.id IS NULL OR s.estado <> 'ENTREGADA') THEN
            RETURN jsonb_build_object('ok', false, 'error', 'Una entrega ya no está pendiente de firma. Actualiza la pantalla.');
        END IF;
        UPDATE historico.epp_solicitudes SET estado = 'CONFIRMADA', confirmada_en = now(), firma = v_firma, firma_origen = 'BODEGA' WHERE id = ANY (v_ids);
        RETURN jsonb_build_object('ok', true);
    END IF;

    -- entregar: el stock baja aquí; si falta algo no se entrega nada. Con firma, cubre también las pendientes indicadas
    IF v_s.estado <> 'PREPARADA' THEN RETURN jsonb_build_object('ok', false, 'error', 'La solicitud cambió de estado. Actualiza la pantalla.'); END IF;
    IF v_firma IS NOT NULL AND NOT historico.epp_firma_valida(v_firma) THEN RETURN jsonb_build_object('ok', false, 'error', 'Falta la firma.'); END IF;
    -- Horario de entrega: fuera de él solo se entrega EPP de entrega libre o con el motivo de la urgencia
    v_x := historico.epp_horario_estado();
    IF (v_x->>'restringido')::boolean AND NOT (v_x->>'dentro')::boolean
       AND EXISTS (SELECT 1 FROM historico.epp_items i JOIN historico.epp_catalogo cx ON cx.id = i.epp_id
                    WHERE i.solicitud_id = v_s.id AND NOT cx.entrega_libre) THEN
        v_urg := left(btrim(coalesce(p->>'urgente', '')), 160);
        IF length(v_urg) < 5 THEN
            RETURN jsonb_build_object('ok', false, 'fueraHorario', true,
                'error', 'Fuera del horario de entrega. ' || coalesce(nullif(v_x->>'proxima', ''), '') || ' Para entregar ahora indica el motivo de la urgencia.');
        END IF;
    END IF;
    -- Con Odoo, las existencias las controla y descuenta Odoo (epp_odoo.gs): aquí solo se valida y se anota
    IF v_odoo THEN
        IF EXISTS (SELECT 1 FROM jsonb_array_elements(historico.epp_lineas_odoo(v_s.id)) l WHERE l->>'codigo' IS NULL) THEN
            RETURN jsonb_build_object('ok', false, 'error', 'Un artículo de esta solicitud no tiene producto en Odoo. Recházala y vuelve a registrarla.');
        END IF;
        IF v_acc = 'entregar_verificar' THEN
            RETURN jsonb_build_object('ok', true, 'codigo', historico.epp_codigo(v_s.id), 'empleadoId', v_s.empleado_id,
                                      'nombre', v_s.nombre, 'lineas', historico.epp_lineas_odoo(v_s.id));
        END IF;
        IF btrim(coalesce(p->>'picking', '')) = '' THEN
            RETURN jsonb_build_object('ok', false, 'error', 'Actualiza la app para entregar: el inventario ahora se descuenta en Odoo.');
        END IF;
        UPDATE historico.epp_solicitudes SET odoo_picking = left(btrim(p->>'picking'), 40) WHERE id = v_s.id;
        IF v_urg <> '' THEN
            INSERT INTO historico.epp_movimientos (epp_id, talla, delta, quien, nota)
            SELECT i.epp_id, i.talla, -i.cant, v_quien, historico.epp_codigo(v_s.id) || ' · urgente: ' || v_urg
              FROM historico.epp_items i WHERE i.solicitud_id = v_s.id;
        END IF;
    ELSE
    IF v_acc = 'entregar_verificar' THEN RETURN jsonb_build_object('ok', false, 'error', 'La conexión con Odoo no está activada.'); END IF;
    PERFORM 1 FROM historico.epp_stock k JOIN historico.epp_items i ON i.epp_id = k.epp_id AND i.talla = k.talla
      WHERE i.solicitud_id = v_s.id ORDER BY k.epp_id, k.talla FOR UPDATE OF k;
    FOR v_r IN SELECT i.epp_id, i.talla, sum(i.cant)::int AS cant, coalesce(max(k.cant), 0) AS hay, max(x.nombre) AS nombre
                 FROM historico.epp_items i LEFT JOIN historico.epp_stock k ON k.epp_id = i.epp_id AND k.talla = i.talla
                 JOIN historico.epp_catalogo x ON x.id = i.epp_id
                WHERE i.solicitud_id = v_s.id GROUP BY i.epp_id, i.talla LOOP
        IF v_r.hay < v_r.cant THEN
            RETURN jsonb_build_object('ok', false, 'error', format('Sin stock: %s (%s)', v_r.nombre, v_r.talla));
        END IF;
    END LOOP;
    FOR v_r IN SELECT i.epp_id, i.talla, sum(i.cant)::int AS cant FROM historico.epp_items i WHERE i.solicitud_id = v_s.id GROUP BY i.epp_id, i.talla LOOP
        UPDATE historico.epp_stock SET cant = cant - v_r.cant WHERE epp_id = v_r.epp_id AND talla = v_r.talla;
        INSERT INTO historico.epp_movimientos (epp_id, talla, delta, quien, nota)
        VALUES (v_r.epp_id, v_r.talla, -v_r.cant, v_quien, historico.epp_codigo(v_s.id) || CASE WHEN v_urg IS NOT NULL AND v_urg <> '' THEN ' · urgente: ' || v_urg ELSE '' END);
    END LOOP;
    END IF;
    UPDATE historico.epp_solicitudes SET estado = 'ENTREGADA', entregada_en = now(), entregada_por = v_quien WHERE id = v_s.id;
    IF v_firma IS NOT NULL THEN
        SELECT array_agg(nullif(left(regexp_replace(x, '\D', '', 'g'), 12), '')::bigint) INTO v_ids FROM jsonb_array_elements_text(coalesce(p->'pendientes', '[]')) x;
        UPDATE historico.epp_solicitudes SET estado = 'CONFIRMADA', confirmada_en = now(), firma = v_firma, firma_origen = 'BODEGA'
         WHERE estado = 'ENTREGADA' AND empleado_id = v_s.empleado_id AND (id = v_s.id OR id = ANY (coalesce(v_ids, '{}')));
    END IF;
    RETURN jsonb_build_object('ok', true);
END $$;

REVOKE ALL ON historico.epp_catalogo, historico.epp_areas, historico.epp_puestos, historico.epp_puesto_items, historico.epp_asignaciones, historico.epp_stock, historico.epp_solicitudes,
    historico.epp_items, historico.epp_movimientos FROM PUBLIC, tcontrol_lector, tcontrol_anon;
REVOKE EXECUTE ON FUNCTION api.epp(jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION api.epp(jsonb) TO tcontrol_lector;

NOTIFY pgrst, 'reload schema';
