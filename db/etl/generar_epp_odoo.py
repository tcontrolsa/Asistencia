"""
Genera db/postgres/030_epp_odoo.sql: qué producto de Odoo (un código por talla) corresponde a cada artículo de la matriz.

    python db/etl/generar_epp_odoo.py "C:/ruta/Plantilla EPP.xlsx"

El Excel no se sube al repositorio; el SQL solo lleva códigos y nombres de productos (sin datos personales).
La «talla» que ve la app es una etiqueta única dentro del artículo: la talla sola, o con la variante cuando el
artículo agrupa varios productos (p. ej. «Napa larga M», «Soldador M»).
"""
import re
import sys
from pathlib import Path

import openpyxl

PREFIJOS = {
    "OVE-PIN": "overol_pintura", "OVE-GAB": "ropa_gabardina", "OVE-JEA": "ropa_jean", "OVE-IGN": "ropa_ignifugo",
    "ARN-SEG": "arnes", "PED-ANT": "arnes", "ESL-DOB": "eslinga", "ESL-SIM": "eslinga",
    "BOT-SEG": "botas_puntera", "BOT-ACE": "botas_puntera", "BOT-CAU": "botas_caucho", "BOT-DIE": "botas_dielectricas",
    "CAP-SUE": "capucha_suelda", "CAR-LAS": "careta_suelda_laser", "CAR-MIG": "careta_suelda_mig",
    "CAR-SUE": "careta_suelda", "CAR-TUB": "careta_suelda_tubular", "MDL-CUE": "mandil_cuero",
    "FIL-100": "cartuchos_p100", "FIL-601": "filtro_organico", "FIL-603": "filtro_inorganico",
    "FIL-5N1": "prefiltro_n95", "FIL-RET": "retenedor_filtro_501", "RES-MED": "mascarilla_media",
    "RES-FUL": "respirador_full", "RES-ARN": "arnes_media_cara", "MAS-N95": "mascarilla_n95",
    "CAS-BLA": "casco", "CAS-AZU": "casco", "CAS-SAN": "casco_sandblasting",
    "GAF-SEG": "gafas", "GAF-LAS": "gafas_laser", "GAF-UVP": "gafas_uv",
    "PAN-FAC": "pantalla_facial", "FAC-PLA": "protector_facial_plano",
    "GUA-DIE": "guantes_dielectricos", "GUA-IMP": "guantes_antiimpacto", "GUA-CUE": "guantes_cuero",
    "GUA-NAP": "guantes_cuero", "GUA-NAC": "guantes_cuero", "GUA-COR": "guantes_anticorte",
    "GUA-EST": "guantes_estibaje", "GUA-NIT": "guantes_nitrilo", "GUA-NRS": "guantes_nitrilo",
    "MNG-CUE": "mangas_cuero", "ROD-SEG": "rodillera", "TAP-AUD": "auditiva",
    "TRA-SAN": "traje_sandblasting", "AUD-JUM": "auditivo_jumbo",
}
# Nombre corto de la variante, para los artículos que agrupan más de un producto
VARIANTES = {
    "ARN-SEG": "Arnés", "PED-ANT": "Pedal antitrauma", "ESL-DOB": "Doble", "ESL-SIM": "Simple",
    "BOT-SEG": "Puntera", "BOT-ACE": "Puntera de acero", "CAS-BLA": "Blanco", "CAS-AZU": "Azul",
    "GUA-CUE": "Soldador", "GUA-NAP": "Napa larga", "GUA-NAC": "Napa corta",
    "GUA-NIT": "Fluidos", "GUA-NRS": "Sandblasting",
}
ORDEN_TALLA = {t: i for i, t in enumerate(["S", "M", "L", "XL", "XXL", "3XL"])}


def q(s):
    return "'" + str(s).replace("'", "''") + "'"


def main():
    libro = openpyxl.load_workbook(sys.argv[1], data_only=True).worksheets[0]
    filas = list(libro.iter_rows(values_only=True))
    i_nom, i_cod = filas[0].index("Nombre"), filas[0].index("Referencia interna")
    productos = []
    for f in filas[1:]:
        if not f[i_cod]:
            continue
        cod, nombre = str(f[i_cod]).strip(), " ".join(str(f[i_nom]).split())
        pref = cod.rsplit("-", 1)[0]
        if pref not in PREFIJOS:
            sys.exit(f"Código sin correspondencia: {cod}")
        m = re.match(r"^.*?·\s*TALLA\s+(\S+)$", nombre)
        productos.append((cod, PREFIJOS[pref], pref, m.group(1) if m else "Única", nombre))

    grupos = {}
    for p in productos:
        grupos.setdefault(p[1], set()).add(p[2])
    valores, vistos = [], set()
    for cod, art, pref, talla, nombre in sorted(productos, key=lambda p: (p[1], p[2], ORDEN_TALLA.get(p[3], 9), p[0])):
        etiqueta = talla
        if len(grupos[art]) > 1:
            etiqueta = VARIANTES[pref] + ("" if talla == "Única" else " " + talla)
        if (art, etiqueta) in vistos:
            sys.exit(f"Etiqueta repetida en {art}: {etiqueta} ({cod})")
        vistos.add((art, etiqueta))
        valores.append(f"({q(cod)}, {q(art)}, {q(etiqueta)}, {q(nombre)}, {len(valores) + 1})")

    sql = f"""-- =====================================================================
-- TCONTROL · EPP conectado al Inventario de Odoo (2026-12-14)
--
-- Generado por db/etl/generar_epp_odoo.py. Re-ejecutable. Requiere 016 (crea las tablas) y 017.
-- Con epp_config.odoo = false (por defecto) el módulo sigue igual que antes: existencias propias en epp_stock.
-- Con odoo = true: las existencias y las salidas las lleva Odoo (Apps Script epp_odoo.gs) y la talla que se
-- elige es la etiqueta de epp_productos.
--
--   Activar:     UPDATE historico.epp_config SET odoo = true  WHERE id = 1;
--   Desactivar:  UPDATE historico.epp_config SET odoo = false WHERE id = 1;
-- =====================================================================
DELETE FROM historico.epp_productos;
INSERT INTO historico.epp_productos (codigo, epp_id, talla, nombre, orden) VALUES
""" + ",\n".join(valores) + ";\n"
    destino = Path(__file__).resolve().parent.parent / "postgres" / "030_epp_odoo.sql"
    destino.write_text(sql, encoding="utf-8", newline="\n")
    print(f"{destino.name}: {len(valores)} productos")


if __name__ == "__main__":
    main()
