-- =====================================================================
-- TCONTROL · EPP · aprobación de un EPP que no corresponde al puesto (REQ-121 punto 4, 2026-12-21)
--
--   * Un pedido con artículos fuera de la matriz del puesto se DIVIDE al enviarlo: lo del puesto sigue su camino normal y
--     lo demás nace como solicitud aparte en estado POR_APROBAR (con el motivo del colaborador en «comentario»).
--   * Aprueba UNO de: el jefe inmediato de la ficha, o los aprobadores de epp_config.aprobadores (Javier Jaya = 2 y Bladimir
--     Aimara = 1000); nadie aprueba lo suyo. Los administradores (master) también pueden, salvo lo propio.
--   * Al aprobar pasa a PENDIENTE (bodega la atiende normal; las 2 h laborales cuentan desde la aprobación). Al no aprobar
--     pasa a RECHAZADA con el motivo.
--   * Avisos (campana + WhatsApp) desde epp_avisos.gs con api.epp_servicio: 'aprobacion' a los aprobadores y 'resultado'
--     al colaborador cuando no se aprueba (si se aprueba le llega el aviso de la hora de retiro).
-- Las columnas, el estado y la acción están en 016_epp.sql (aplicar 016, luego 034, luego 032); aquí van las funciones auxiliares. Re-ejecutable.
-- =====================================================================
CREATE OR REPLACE FUNCTION historico.epp_aprobadores_de(s historico.epp_solicitudes) RETURNS text[]
LANGUAGE sql STABLE SET search_path = historico, public AS $$
    SELECT coalesce(array_agg(DISTINCT x.id), '{}') FROM (
        SELECT unnest(c.aprobadores) AS id FROM epp_config c WHERE c.id = 1
        UNION
        SELECT nullif(btrim(e.jefe_inmediato_id), '') FROM empleados e WHERE e.id = s.empleado_id
    ) x
    WHERE x.id IS NOT NULL AND x.id <> s.empleado_id AND EXISTS (SELECT 1 FROM empleados a WHERE a.id = x.id AND coalesce(a.activo, true))
$$;

CREATE OR REPLACE FUNCTION historico.epp_aprueba(p_quien text, s historico.epp_solicitudes) RETURNS boolean
LANGUAGE sql STABLE SET search_path = historico, public AS $$
    SELECT s.estado = 'POR_APROBAR' AND p_quien <> s.empleado_id AND p_quien = ANY (historico.epp_aprobadores_de(s))
$$;
