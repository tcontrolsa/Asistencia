-- =====================================================================
-- TCONTROL · EPP · devoluciones por desvinculación (REQ-121 punto 5, 2026-12-21)
--
--   * Solo se devuelven zapatos (categoría Pies) y ropa de trabajo (categoría Ropa), y el motivo es siempre «Desvinculación».
--   * La registra el personal de bodega (api.epp, acción 'devolver'): persona (activa o ya dada de baja), fecha de salida,
--     prendas con talla, cantidad y estado (Reutilizable / Desechar) y una nota opcional.
--   * Solo deja registro; NO mueve existencias (la entrada en Odoo se hace aparte mientras Odoo no esté encendido y contado).
--   * Aviso a Talento Humano (campana + WhatsApp) desde Apps Script (epp_avisos.gs) con api.epp_servicio, tipo 'devolucion'.
-- Re-ejecutable. Requiere 016_epp.sql.
-- =====================================================================
CREATE TABLE IF NOT EXISTS historico.epp_devoluciones (
    id              bigserial PRIMARY KEY,
    empleado_id     text NOT NULL,
    nombre          text NOT NULL,
    area            text,
    cargo           text,
    motivo          text NOT NULL DEFAULT 'Desvinculación',
    fecha_salida    date NOT NULL,
    nota            text NOT NULL DEFAULT '',
    registrada_en   timestamptz NOT NULL DEFAULT now(),
    registrada_por  text NOT NULL,
    aviso_en        timestamptz
);
CREATE INDEX IF NOT EXISTS epp_devoluciones_empleado ON historico.epp_devoluciones (empleado_id, registrada_en DESC);
CREATE TABLE IF NOT EXISTS historico.epp_devolucion_items (
    devolucion_id bigint NOT NULL REFERENCES historico.epp_devoluciones(id) ON DELETE CASCADE,
    linea         integer NOT NULL,
    epp_id        text NOT NULL,
    talla         text NOT NULL,
    cant          integer NOT NULL CHECK (cant BETWEEN 1 AND 50),
    estado        text NOT NULL CHECK (estado IN ('Reutilizable', 'Desechar')),
    PRIMARY KEY (devolucion_id, linea)
);
REVOKE ALL ON historico.epp_devoluciones, historico.epp_devolucion_items FROM PUBLIC, tcontrol_lector, tcontrol_anon;

CREATE OR REPLACE FUNCTION historico.epp_codigo_dev(p_id bigint) RETURNS text LANGUAGE sql IMMUTABLE AS
$$ SELECT 'DEV-' || lpad(p_id::text, 4, '0') $$;

CREATE OR REPLACE FUNCTION historico.epp_dev_json(d historico.epp_devoluciones) RETURNS jsonb LANGUAGE sql STABLE AS $$
    SELECT jsonb_strip_nulls(jsonb_build_object(
        'id', historico.epp_codigo_dev(d.id), 'empleadoId', d.empleado_id, 'nombre', d.nombre, 'area', d.area, 'cargo', d.cargo,
        'motivo', d.motivo, 'fechaSalida', d.fecha_salida, 'nota', nullif(d.nota, ''), 'registradaEn', d.registrada_en,
        'registradaPor', d.registrada_por, 'avisadaEn', d.aviso_en,
        'items', (SELECT coalesce(jsonb_agg(jsonb_build_object('eppId', i.epp_id, 'talla', i.talla, 'cant', i.cant, 'estado', i.estado) ORDER BY i.linea), '[]')
                    FROM historico.epp_devolucion_items i WHERE i.devolucion_id = d.id)))
$$;
