-- =====================================================================
-- TCONTROL · EPP · horario de entrega (2026-12-02)
--
-- El bodeguero define en qué días y horas se entrega EPP (varias ventanas por día, días sin entrega y una nota).
-- Fuera del horario api.epp NO deja marcar la entrega (acción «entregar») salvo que:
--   * todos los artículos de la solicitud estén marcados «entrega libre» (EPP crítico), o
--   * el bodeguero indique el motivo de la urgencia (queda en el movimiento de stock).
-- Sin ninguna ventana configurada no hay restricción. Hora de referencia: America/Guayaquil. Re-ejecutable.
--
-- horario = { "dias": { "1": [["08:00","09:00"],["14:00","15:00"]], "6": [] ... }   (0 = domingo … 6 = sábado)
--             "sinEntrega": [ { "fecha": "2026-12-25", "nota": "Navidad" } ],
--             "nota": "texto libre" }
-- La función api.epp (016_epp.sql) usa esto: acciones horario_guardar y libre, y la validación en entregar.
-- =====================================================================
CREATE TABLE IF NOT EXISTS historico.epp_horario (
    id              integer PRIMARY KEY CHECK (id = 1),
    horario         jsonb NOT NULL DEFAULT '{}',
    actualizado_en  timestamptz NOT NULL DEFAULT now(),
    actualizado_por text NOT NULL DEFAULT ''
);
INSERT INTO historico.epp_horario (id) VALUES (1) ON CONFLICT (id) DO NOTHING;
ALTER TABLE historico.epp_catalogo ADD COLUMN IF NOT EXISTS entrega_libre boolean NOT NULL DEFAULT false;
REVOKE ALL ON historico.epp_horario FROM PUBLIC, tcontrol_lector, tcontrol_anon;

-- Estado del horario en un instante: restringido / dentro / próxima ventana
CREATE OR REPLACE FUNCTION historico.epp_horario_estado(p_ahora timestamptz DEFAULT now()) RETURNS jsonb
LANGUAGE plpgsql STABLE SET search_path = historico, public AS $$
DECLARE
    h      jsonb;
    loc    timestamp := p_ahora AT TIME ZONE 'America/Guayaquil';
    f      date := loc::date;
    t      time := loc::time;
    d      date;
    w      jsonb;
    a      time;
    b      time;
    i      integer;
    dentro boolean := false;
    hasta  text := '';
    prox   text := '';
    hoy_sin text := '';
    dias   text[] := ARRAY['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'];
BEGIN
    SELECT horario INTO h FROM epp_horario WHERE id = 1;
    IF NOT EXISTS (SELECT 1 FROM jsonb_each(coalesce(h->'dias', '{}')) e, jsonb_array_elements(e.value) v) THEN
        RETURN jsonb_build_object('restringido', false, 'dentro', true);
    END IF;
    FOR i IN 0..21 LOOP
        d := f + i;
        IF EXISTS (SELECT 1 FROM jsonb_array_elements(coalesce(h->'sinEntrega', '[]')) x WHERE x->>'fecha' = d::text) THEN
            IF i = 0 THEN hoy_sin := coalesce((SELECT x->>'nota' FROM jsonb_array_elements(h->'sinEntrega') x WHERE x->>'fecha' = d::text LIMIT 1), ''); END IF;
            CONTINUE;
        END IF;
        FOR w IN SELECT value FROM jsonb_array_elements(coalesce(h->'dias'->(extract(dow FROM d)::int)::text, '[]')) LOOP
            a := (w->>0)::time; b := (w->>1)::time;
            IF i = 0 AND t >= a AND t < b THEN dentro := true; hasta := to_char(b, 'HH24:MI'); END IF;
            IF prox = '' AND (i > 0 OR a > t) THEN
                prox := 'Próxima entrega: ' || CASE i WHEN 0 THEN 'hoy' WHEN 1 THEN 'mañana' ELSE dias[extract(dow FROM d)::int + 1] || ' ' || to_char(d, 'DD/MM') END
                     || ' de ' || to_char(a, 'HH24:MI') || ' a ' || to_char(b, 'HH24:MI');
            END IF;
        END LOOP;
    END LOOP;
    RETURN jsonb_build_object('restringido', true, 'dentro', dentro, 'hasta', hasta, 'proxima', prox,
                              'sinEntregaHoy', hoy_sin <> '' OR EXISTS (SELECT 1 FROM jsonb_array_elements(coalesce(h->'sinEntrega', '[]')) x WHERE x->>'fecha' = f::text),
                              'notaDia', hoy_sin);
END $$;
