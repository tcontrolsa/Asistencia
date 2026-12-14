"""
Prueba api.epp (016_epp.sql) contra la base real DENTRO DE UNA TRANSACCIÓN QUE SE REVIERTE: no deja nada.

    python db/etl/probar_epp.py            # prueba (revierte todo)
    python db/etl/probar_epp.py --aplicar  # aplica 016_epp.sql de verdad
"""
import json
import os
import sys
from pathlib import Path

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from migrar_sheets_a_postgres import conectar, leer_env_local  # noqa: E402

SQL = Path(__file__).resolve().parent.parent / "postgres" / "016_epp.sql"
SQL_MATRIZ = Path(__file__).resolve().parent.parent / "postgres" / "017_epp_matriz.sql"
SQL_HORARIO = Path(__file__).resolve().parent.parent / "postgres" / "027_epp_horario.sql"
SQL_ODOO = Path(__file__).resolve().parent.parent / "postgres" / "030_epp_odoo.sql"
FIRMA = "data:image/png;base64,iVBORw0KGgo="
fallos = 0


def check(nombre, condicion, detalle=""):
    global fallos
    fallos += not condicion
    print(f"  {'OK   ' if condicion else 'FALLA'} {nombre}" + (f"  → {detalle}" if detalle and not condicion else ""))


def main():
    leer_env_local()
    if "--aplicar" in sys.argv:
        with conectar() as con:
            con.execute(SQL.read_text(encoding="utf-8"))
            con.commit()
        print("016_epp.sql aplicado")
        return

    with conectar() as con, con.cursor() as cur:
        for _ in range(2):   # re-ejecutable
            cur.execute(SQL.read_text(encoding="utf-8"))
            cur.execute(SQL_MATRIZ.read_text(encoding="utf-8"))
            cur.execute(SQL_HORARIO.read_text(encoding="utf-8"))
            cur.execute(SQL.read_text(encoding="utf-8"))
        # sin el horario real de bodega ni el modo Odoo de producción (todo se revierte)
        cur.execute("UPDATE historico.epp_horario SET horario = '{}' WHERE id = 1")
        cur.execute("UPDATE historico.epp_config SET odoo = false WHERE id = 1")
        cur.execute("""INSERT INTO historico.empleados (id, nombre, area, activo, cargo, raw) VALUES
            ('T900', 'Mecánico Prueba', 'TALLER', true, 'OPERADOR MECÁNICO', '{}'),
            ('T901', 'Bodega Prueba', 'TALLER', true, 'Especialista Bodega', '{}'),
            ('T902', 'Calidad Prueba', 'BODEGA', true, 'Gestión de Calidad', '{}'),
            ('T903', 'Contador Prueba', 'CONTABILIDAD', true, 'CONTADOR', '{}'),
            ('T904', 'Inactivo Prueba', 'TALLER', false, 'SOLDADOR', '{}')""")
        # T900: Mecanizado; T905: Taller pesado y Pintura (dos áreas); T903 (contador) sin asignación
        cur.execute("""INSERT INTO historico.empleados (id, nombre, area, activo, cargo, raw) VALUES ('T905', 'Doble Area Prueba', 'TALLER', true, 'SOLDADOR', '{}')""")
        cur.execute("""INSERT INTO historico.epp_asignaciones (empleado_id, area_id) VALUES
            ('T900', 'mecanizado'), ('T905', 'taller_pesado_pulido'), ('T905', 'pintura')""")

        def como(eid, **extra):
            cur.execute("RESET ROLE")
            claims = {"role": "tcontrol_lector", **({"eval": True, "empleado_id": eid} if eid else {}), **extra}
            cur.execute("SELECT set_config('request.jwt.claims', %s, true)", (json.dumps(claims),))
            cur.execute("SET LOCAL ROLE tcontrol_lector")

        def rpc(accion, **p):
            return cur.execute("SELECT api.epp(%s::jsonb)", (json.dumps({"accion": accion, **p}),)).fetchone()[0]

        def stock(epp, talla):
            cur.execute("RESET ROLE")
            n = cur.execute("SELECT cant FROM historico.epp_stock WHERE epp_id=%s AND talla=%s", (epp, talla)).fetchone()[0]
            return n

        def estado(codigo):
            cur.execute("RESET ROLE")
            return cur.execute("SELECT estado, firma_origen FROM historico.epp_solicitudes WHERE id=%s", (int(codigo[4:]),)).fetchone()

        linea = lambda e="guantes_anticorte", t="M", c=1: {"eppId": e, "talla": t, "cant": c, "motivo": "Primera entrega"}

        print("acceso")
        como(None)
        check("token sin eval → rechazado", not rpc("inicio").get("ok"))
        como("T904")
        check("inactivo → rechazado", not rpc("inicio").get("ok"))
        como("NOEXISTE")
        check("sin ficha → rechazado", not rpc("inicio").get("ok"))
        como("T900")
        r = rpc("inicio")
        check("colaborador entra", r.get("ok") and not r["bodega"] and len(r["mi"]) == 1 and r["mi"][0]["id"] == "mecanizado", r)
        check("matriz: 2 puestos en Mecanizado con EPP", len(r["mi"][0]["puestos"]) == 2 and len(r["mi"][0]["puestos"][0]["epp"]) == 7)
        check("catálogo con 46 artículos (40 de la matriz + 6 del inventario)", len(r["catalogo"]) == 46)
        como("T905")
        check("dos áreas → las dos en inicio", sorted(a["id"] for a in rpc("inicio")["mi"]) == ["pintura", "taller_pesado_pulido"])
        como("T903")
        check("sin asignación → mi vacío", rpc("inicio")["mi"] == [])
        como("T900")
        check("no ve despacho", not rpc("despacho").get("ok"))
        check("no puede ingresar stock", not rpc("ingreso", eppId="guantes_anticorte", talla="M", cant=5).get("ok"))
        como("T902")
        check("área BODEGA sin cargo de bodega → no despacha", not rpc("inicio")["bodega"] and not rpc("despacho").get("ok"))
        como("T901")
        check("cargo de bodega → despacha", rpc("inicio")["bodega"] and rpc("despacho").get("ok"))
        como("T903", master=True)
        check("admin master → despacha", rpc("despacho").get("ok"))
        try:
            como("T900")
            cur.execute("SAVEPOINT s")
            cur.execute("SELECT * FROM historico.epp_solicitudes")
            check("tabla sin acceso directo", False)
        except Exception:
            cur.execute("ROLLBACK TO SAVEPOINT s")
            check("tabla sin acceso directo", True)

        print("solicitar")
        como("T903")
        check("sin asignación → rechazado", "puesto" in rpc("solicitar", items=[linea("arnes", "Única")]).get("error", ""))
        como("T900")
        check("EPP de otra área → rechazado", "puesto" in rpc("solicitar", items=[linea("arnes", "Única")]).get("error", ""))
        como("T905")
        check("EPP de su segunda área → aceptado", rpc("solicitar", items=[linea("overol_pintura", "M")]).get("ok") and rpc("solicitar", items=[linea("arnes", "Única")]).get("ok"))
        como("T900")
        check("talla inválida → rechazada", "Talla" in rpc("solicitar", items=[linea("guantes_anticorte", "XXL")]).get("error", ""))
        check("cantidad 6 → rechazada", not rpc("solicitar", items=[linea(c=6)]).get("ok"))
        check("sin artículos → rechazada", not rpc("solicitar", items=[]).get("ok"))
        a = rpc("solicitar", items=[linea(c=2), linea("botas_puntera", "42")], comentario="x" * 400)
        check("solicitud creada", a.get("ok"), a)
        ida = a["id"]
        dup = rpc("solicitar", items=[linea(c=1)])
        check("mismo artículo en trámite → rechazado (doble toque)", "en trámite" in dup.get("error", ""), dup)
        mia = rpc("inicio")["solicitudes"]
        check("aparece en mis solicitudes con 2 líneas", mia[0]["id"] == ida and len(mia[0]["items"]) == 2 and len(mia[0]["comentario"]) == 300)
        como("T903")
        check("otro no la cancela", not rpc("cancelar", id=ida).get("ok"))
        check("otro no ve la solicitud", all(s["id"] != ida for s in rpc("inicio")["solicitudes"]))

        print("despacho y stock")
        como("T901")
        check("no entrega sin preparar", not rpc("entregar", id=ida).get("ok"))
        check("preparar", rpc("preparar", id=ida).get("ok"))
        como("T900")
        check("ya no se puede cancelar", not rpc("cancelar", id=ida).get("ok"))
        como("T901")
        r = rpc("entregar", id=ida)
        check("sin stock → no entrega", "Sin stock" in r.get("error", ""), r)
        check("sigue PREPARADA", estado(ida)[0] == "PREPARADA")
        como("T901")
        check("ingreso negativo → rechazado", not rpc("ingreso", eppId="guantes_anticorte", talla="M", cant=-3).get("ok"))
        g0, c0 = stock("guantes_anticorte", "M"), stock("botas_puntera", "42")
        como("T901")
        rpc("ingreso", eppId="guantes_anticorte", talla="M", cant=1)
        rpc("ingreso", eppId="botas_puntera", talla="42", cant=4)
        check("stock parcial → no entrega nada", "Sin stock" in rpc("entregar", id=ida).get("error", "") and stock("botas_puntera", "42") == c0 + 4)
        como("T901")
        rpc("ingreso", eppId="guantes_anticorte", talla="M", cant=9)
        check("entrega sin firma", rpc("entregar", id=ida).get("ok"))
        check("queda ENTREGADA y baja stock", estado(ida)[0] == "ENTREGADA" and stock("guantes_anticorte", "M") == g0 + 8 and stock("botas_puntera", "42") == c0 + 3)

        print("firma")
        como("T901")
        check("recordatorio", rpc("recordar", id=ida).get("ok"))
        check("segundo recordatorio del día → rechazado", "hoy" in rpc("recordar", id=ida).get("error", ""))
        como("T903")
        check("otro no firma", not rpc("firmar", id=ida, firma=FIRMA).get("ok"))
        check("otro no ve la firma", not rpc("ver_firma", id=ida).get("ok"))
        como("T900")
        check("firma inválida → rechazada", not rpc("firmar", id=ida, firma="<script>").get("ok"))
        b = rpc("solicitar", items=[linea()])["id"]
        como("T901")
        rpc("preparar", id=b)
        check("con firma cubre la pendiente", rpc("entregar", id=b, firma=FIRMA, pendientes=[ida]).get("ok"))
        check("ambas firmadas en bodega", estado(ida) == ("CONFIRMADA", "BODEGA") and estado(b) == ("CONFIRMADA", "BODEGA"))
        como("T900")
        check("dueño ve su firma", rpc("ver_firma", id=b).get("firma") == FIRMA)
        d = rpc("solicitar", items=[linea()])["id"]
        como("T901")
        rpc("preparar", id=d)
        rpc("entregar", id=d)
        lista = rpc("despacho")["solicitudes"]
        check("la lista no lleva la firma", all("firma" not in s for s in lista))
        como("T900")
        check("firma desde la app", rpc("firmar", id=d, firma=FIRMA).get("ok") and estado(d) == ("CONFIRMADA", "APP"))

        print("horario de entrega")
        VENT = lambda a, b: {str(d): [[a, b]] for d in range(7)}
        como("T900")
        check("colaborador no guarda horario", "bodega" in rpc("horario_guardar", dias=VENT("08:00", "09:00")).get("error", ""))
        como("T901")
        check("inicio trae horario y estado", {"horario", "estadoHorario"} <= set(rpc("inicio")))
        check("hora de inicio >= fin → rechazada", not rpc("horario_guardar", dias=VENT("10:00", "09:00")).get("ok"))
        check("hora mal escrita → rechazada", not rpc("horario_guardar", dias=VENT("8:00", "09:00")).get("ok"))
        check("4 horarios en un día → rechazado", not rpc("horario_guardar", dias={"1": [["01:00", "02:00"], ["03:00", "04:00"], ["05:00", "06:00"], ["07:00", "08:00"]]}).get("ok"))
        check("horarios cruzados → rechazados", not rpc("horario_guardar", dias={"1": [["01:00", "05:00"], ["04:00", "06:00"]]}).get("ok"))
        check("fecha inválida en días sin entrega → rechazada", not rpc("horario_guardar", dias=VENT("08:00", "09:00"), sinEntrega=[{"fecha": "2026-13-45"}]).get("ok"))
        check("horario válido se guarda", rpc("horario_guardar", dias={"1": [["08:00", "09:00"], ["14:00", "15:00"]]}, sinEntrega=[{"fecha": "2026-12-25", "nota": "Navidad"}], nota="Retiro en bodega").get("ok"))
        e = rpc("inicio")["estadoHorario"]
        check("estado restringido con próxima ventana", e["restringido"] is True and (e["dentro"] or e["proxima"].startswith("Próxima entrega")), e)
        # fuera de horario: ventana de un minuto a medianoche todos los días
        check("guardar ventana 00:00-00:01", rpc("horario_guardar", dias=VENT("00:00", "00:01")).get("ok"))
        como("T900")
        h1 = rpc("solicitar", items=[linea("guantes_estibaje", "M")])["id"]
        como("T901")
        rpc("ingreso", eppId="guantes_estibaje", talla="M", cant=5)
        check("preparar fuera de horario sí se puede", rpc("preparar", id=h1).get("ok"))
        r = rpc("entregar", id=h1)
        check("entregar fuera de horario → pide motivo", r.get("fueraHorario") is True and estado(h1)[0] == "PREPARADA", r)
        check("motivo muy corto → rechazado", rpc("entregar", id=h1, urgente="ya").get("fueraHorario") is True)
        check("entrega urgente con motivo", rpc("entregar", id=h1, urgente="Falla de equipo critico").get("ok") and estado(h1)[0] == "ENTREGADA")
        cur.execute("RESET ROLE")
        nota = cur.execute("SELECT nota FROM historico.epp_movimientos WHERE nota LIKE %s ORDER BY id DESC LIMIT 1", (f"{h1}%",)).fetchone()
        check("el motivo queda en el movimiento", nota and "urgente: Falla de equipo critico" in nota[0], nota)
        como("T900")
        h2 = rpc("solicitar", items=[linea("mandil_cuero", "Única")])
        como("T901")
        check("marcar entrega libre", rpc("libre", eppId="mandil_cuero", libre=True).get("ok") and rpc("libre", eppId="nada", libre=True).get("ok") is False)
        rpc("ingreso", eppId="mandil_cuero", talla="Única", cant=3)
        if h2.get("ok"):
            rpc("preparar", id=h2["id"])
            check("EPP de entrega libre sale sin motivo", rpc("entregar", id=h2["id"]).get("ok"), rpc("entregar", id=h2["id"]))
        else:
            check("solicitud de mandil de cuero", False, h2)
        como("T900")
        check("colaborador no marca entrega libre", not rpc("libre", eppId="casco", libre=True).get("ok"))
        como("T901")
        check("ventana todo el día: dentro de horario", rpc("horario_guardar", dias=VENT("00:00", "23:59")).get("ok") and rpc("inicio")["estadoHorario"]["dentro"] is True)
        como("T900")
        h3 = rpc("solicitar", items=[linea("guantes_estibaje", "M")])["id"]
        como("T901")
        rpc("preparar", id=h3)
        check("dentro de horario sale sin motivo", rpc("entregar", id=h3).get("ok"))
        check("sin ventanas → sin restricción", rpc("horario_guardar", dias={}).get("ok") and rpc("inicio")["estadoHorario"]["restringido"] is False)

        print("otros")
        como("T900")
        e = rpc("solicitar", items=[linea()])["id"]
        como("T901")
        check("rechazo exige motivo", not rpc("rechazar", id=e).get("ok"))
        check("rechazar", rpc("rechazar", id=e, motivo="Sin stock").get("ok"))
        como("T900")
        f = rpc("solicitar", items=[linea()])["id"]
        check("cancelar", rpc("cancelar", id=f).get("ok"))
        check("acción desconocida", not rpc("nada").get("ok"))

        print("modo Odoo")
        cur.execute("RESET ROLE")
        cur.execute(SQL_ODOO.read_text(encoding="utf-8"))
        cur.execute(SQL.read_text(encoding="utf-8"))          # re-ejecutable con los productos ya cargados
        como("T900")
        check("apagado: tallas de la matriz", not rpc("inicio")["odoo"])
        cur.execute("RESET ROLE")
        cur.execute("UPDATE historico.epp_config SET odoo = true WHERE id = 1")
        como("T900")
        r = rpc("inicio")
        guantes = next(c for c in r["catalogo"] if c["id"] == "guantes_anticorte")
        check("tallas salen de los productos de Odoo", guantes["tallas"] == ["S", "M", "L", "XL", "XXL"], guantes["tallas"])
        check("inicio trae los códigos", r["odoo"] and any(x["codigo"] == "GUA-COR-002" for x in r["productos"]))
        cuero = next(c for c in r["catalogo"] if c["id"] == "guantes_cuero")
        check("variantes con nombre", "Napa larga M" in cuero["tallas"] and "Soldador M" in cuero["tallas"], cuero["tallas"])
        cur.execute("RESET ROLE")
        cur.execute("UPDATE historico.epp_solicitudes SET estado = 'RECHAZADA' WHERE empleado_id LIKE 'T90%'")
        como("T900")
        item = {"eppId": "guantes_anticorte", "talla": "M", "cant": 2, "motivo": "Primera entrega"}
        n = rpc("solicitar", items=[item])["id"]
        como("T901")
        antes = cur.execute("SELECT api.epp('{\"accion\":\"despacho\"}'::jsonb)").fetchone()[0]
        check("despacho trae productos", len(antes["productos"]) == 144, len(antes["productos"]))
        check("ingreso se hace en Odoo", "Odoo" in rpc("ingreso", eppId="guantes_anticorte", talla="M", cant=1).get("error", ""))
        rpc("preparar", id=n)
        v = rpc("entregar_verificar", id=n)
        check("verificar devuelve el código de Odoo", v.get("ok") and v["lineas"] == [{"codigo": "GUA-COR-002", "nombre": v["lineas"][0]["nombre"], "cant": 2}], v)
        check("sin salida de Odoo no se entrega", "Actualiza la app" in rpc("entregar", id=n).get("error", ""))
        st0 = stock("guantes_anticorte", "M")
        r = rpc("entregar", id=n, picking="WH/EPP-OUT/00099")
        check("entregar anota la salida", r.get("ok"), r)
        check("no toca el stock propio", stock("guantes_anticorte", "M") == st0)
        check("datos_odoo", rpc("datos_odoo", id=n).get("picking") == "WH/EPP-OUT/00099")
        como("T903")
        check("otro no ve los datos", not rpc("datos_odoo", id=n).get("ok"))
        check("no bodega: sin entrega directa", not rpc("directa", empleadoId="T900", items=[item]).get("ok"))
        como("T901")
        pers = rpc("personas")["personas"]
        check("personas con área asignada", any(x["id"] == "T900" for x in pers) and not any(x["id"] == "T903" for x in pers))
        check("mi_de trae sus puestos", len(rpc("mi_de", empleadoId="T900")["mi"]) >= 1)
        check("directa fuera de su puesto", not rpc("directa", empleadoId="T900", items=[{**item, "eppId": "careta_suelda_laser", "talla": "Única"}]).get("ok"))
        d = rpc("directa", empleadoId="T900", items=[{**item, "talla": "S", "cant": 1}])
        check("entrega directa nace por retirar", d.get("ok") and estado(d["id"])[0] == "PREPARADA", d)
        v = rpc("entregar_verificar", id=d["id"])
        check("directa: verificar", v.get("ok") and v["empleadoId"] == "T900" and v["lineas"][0]["codigo"] == "GUA-COR-001", v)

        cur.execute("RESET ROLE")
        print("\nconfiguración de qué recibe cada quien")
        cur.execute("RESET ROLE")
        cur.execute("UPDATE historico.epp_config SET odoo = false WHERE id = 1")
        cur.execute("INSERT INTO historico.empleados (id, nombre, area, activo, cargo, raw) VALUES ('T906', 'Ssoma Prueba', 'SOMA', true, 'SSOMA', '{}')")
        como("T906")
        i, cfg = rpc("inicio"), rpc("config")
        check("SSOMA puede configurar y no es bodega", i["configura"] and not i["bodega"] and cfg["ok"] and cfg["areas"] and cfg["personas"], cfg.get("error"))
        check("SSOMA no despacha", not rpc("despacho")["ok"])
        como("T901")
        check("bodega no configura", not rpc("inicio")["configura"] and not rpc("config")["ok"] and not rpc("config_persona", empleadoId="T900", areas=[])["ok"])
        como("T900")
        check("un colaborador no configura", not rpc("config_item", puestoId="pintura-1", eppId="casco", tipo="Obligatorio", dias="30")["ok"])
        como("T906")
        area = next(a for a in cfg["areas"] if a["id"] == "mecanizado")
        puesto = area["puestos"][0]["id"]
        libre = next(c["id"] for c in rpc("inicio")["catalogo"] if c["id"] not in {x["eppId"] for q in area["puestos"] for x in q["items"]})
        r = rpc("config_item", puestoId=puesto, eppId=libre, tipo="Condicional", dias="60", texto="2 meses", obs="prueba")
        como("T900")
        tiene = lambda: [x for a in rpc("inicio")["mi"] for q in a["puestos"] if q["id"] == puesto for x in q["epp"] if x["eppId"] == libre]
        check("agregar artículo al puesto lo ve su personal", r["ok"] and tiene() and tiene()[0]["dias"] == 60, r.get("error"))
        como("T906")
        check("plazo o tipo inválido se rechaza", not rpc("config_item", puestoId=puesto, eppId=libre, tipo="Otro", dias="60")["ok"]
              and not rpc("config_item", puestoId=puesto, eppId=libre, tipo="Obligatorio", dias="0")["ok"])
        check("cambiar el plazo", rpc("config_item", puestoId=puesto, eppId=libre, tipo="Obligatorio", dias="7", texto="1 semana")["ok"])
        r = rpc("config_quitar", puestoId=puesto, eppId=libre)
        como("T900")
        check("quitar el artículo del puesto", r["ok"] and not tiene())
        como("T906")
        r = rpc("config_persona", empleadoId="T900", areas=["pintura", "mecanizado"])
        como("T900")
        check("cambiar las áreas de una persona", r["ok"] and {a["id"] for a in rpc("inicio")["mi"]} == {"pintura", "mecanizado"})
        como("T906")
        check("área inexistente se rechaza sin borrar", not rpc("config_persona", empleadoId="T900", areas=["nada"])["ok"])
        r = rpc("config_persona", empleadoId="T900", areas=[])
        como("T900")
        check("quitar todas las áreas", r["ok"] and rpc("inicio")["mi"] == [])
        cur.execute("RESET ROLE")
        check("cada cambio queda anotado", cur.execute("SELECT count(*) FROM historico.epp_config_log WHERE quien = 'Ssoma Prueba'").fetchone()[0] == 5)
        con.rollback()
    print(f"\n{'TODO OK' if not fallos else f'{fallos} FALLOS'} (nada quedó guardado)")
    sys.exit(1 if fallos else 0)


if __name__ == "__main__":
    main()
