-- Artículos del libro de Odoo que la matriz no asignaba a ningún puesto (aprobado el 2026-12-14; confirmar con SSOMA).
-- Cada uno se agrega donde ya se usa el equipo al que acompaña, como «Condicional» y con su mismo plazo de reposición.
-- Requiere 016_epp.sql y 017_epp_matriz.sql. Re-ejecutable: no cambia lo que ya exista.
INSERT INTO historico.epp_puesto_items (puesto_id, epp_id, tipo, dias, texto, riesgo, obs, orden)
SELECT i.puesto_id, n.nuevo, 'Condicional', i.dias, i.texto, i.riesgo, n.obs, i.orden + n.mas
  FROM (VALUES
        ('arnes_media_cara',       'mascarilla_media',  'Repuesto de la máscara media cara',       1),
        ('prefiltro_n95',          'filtro_inorganico', 'Va sobre los filtros 6001 y 6003',        2),
        ('retenedor_filtro_501',   'filtro_inorganico', 'Sujeta el pre filtro 5N11',               3),
        ('protector_facial_plano', 'pantalla_facial',   'Alternativa a la pantalla facial',        4),
        ('auditivo_jumbo',         'auditiva',          'Alternativa a los tapones',               5)
       ) AS n (nuevo, base, obs, mas)
  JOIN historico.epp_puesto_items i ON i.epp_id = n.base
    ON CONFLICT DO NOTHING;
