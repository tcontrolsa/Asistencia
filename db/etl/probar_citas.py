"""
Prueba api.citas, api.citas_medico y api.citas_servicio (029_citas.sql) contra la base real DENTRO DE UNA
TRANSACCIÓN QUE SE REVIERTE.

    python db/etl/probar_citas.py            # prueba (revierte todo)
    python db/etl/probar_citas.py --aplicar  # aplica 029_citas.sql de verdad
"""
import json
import os
import sys
from datetime import timedelta
from pathlib import Path

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from migrar_sheets_a_postgres import conectar, leer_env_local  # noqa: E402

SQL = Path(__file__).resolve().parent.parent / "postgres" / "029_citas.sql"
fallos = 0


def check(nombre, condicion, detalle=""):
    global fallos
    fallos += not condicion
    print(f"  {'OK ' if condicion else 'FALLA'} {nombre}" + (f"  → {detalle}" if detalle and not condicion else ""))


def main():
    leer_env_local()
    if "--aplicar" in sys.argv:
        with conectar() as con:
            con.execute(SQL.read_text(encoding="utf-8"))
            con.execute("NOTIFY pgrst, 'reload schema'")
            con.commit()
        print("029_citas.sql aplicado")
        return

    with conectar() as con, con.cursor() as cur:
        cur.execute(SQL.read_text(encoding="utf-8"))
        cur.execute(SQL.read_text(encoding="utf-8"))   # debe poder ejecutarse dos veces

        def como(claims):
            cur.execute("RESET ROLE")
            cur.execute("SELECT set_config('request.jwt.claims', %s, true)", (json.dumps(claims),))
            cur.execute("SET LOCAL ROLE tcontrol_lector")

        def rpc(fn, p):
            return cur.execute(f"SELECT api.{fn}(%s::jsonb)", (json.dumps(p),)).fetchone()[0]

        def admin_sql(q, args=()):
            cur.execute("RESET ROLE")
            return cur.execute(q, args).fetchall()

        uno = {"role": "tcontrol_lector", "eval": True, "empleado_id": "T901"}
        dos = {"role": "tcontrol_lector", "eval": True, "empleado_id": "T902"}
        externo = {"role": "tcontrol_lector", "eval": True, "empleado_id": "T903", "externo": True}
        tthh = {"role": "tcontrol_lector", "eval": True, "empleado_id": "T904", "tthh": True}
        master = {"role": "tcontrol_lector", "eval": True, "empleado_id": "T900", "master": True, "rrhh": True}
        medico = {"role": "tcontrol_lector", "medico": True}

        hoy = admin_sql("SELECT historico.eval_hoy()")[0][0]
        futuro = str(hoy + timedelta(days=10))

        print("Configuración")
        como(uno)
        check("un colaborador no configura", rpc("citas", {"accion": "config_guardar", "medico": "X"})["ok"] is False)
        como(master)
        r = rpc("citas", {"accion": "config_guardar", "medico": "Dra. Prueba", "whatsapp": "099 000-0000", "lugar": "Consultorio"})
        check("el master guarda y el teléfono queda limpio", r["ok"] and r["whatsapp"] == "0990000000", r)

        print("Cerrado por defecto")
        como(uno)
        r = rpc("citas", {"accion": "inicio"})
        check("un colaborador ve que aún no está disponible", r["ok"] and r["habilitado"] is False and r["libres"] == [], r)
        como(master)
        r = rpc("citas", {"accion": "config_guardar", "probadores": ["T901", "mal id", "T901"]})
        check("el master define probadores (sin repetidos ni inválidos)", r["ok"] and r["probadores"] == ["T901"] and r["habilitado"] is False, r)
        como(dos)
        check("quien no es probador sigue sin poder", rpc("citas", {"accion": "inicio"})["habilitado"] is False)

        print("Turnos")
        como(uno)
        check("un colaborador no abre turnos", rpc("citas_medico", {"accion": "abrir"})["ok"] is False)
        como(medico)
        r = rpc("citas_medico", {"accion": "abrir", "fecha": futuro, "desde": "09:00", "hasta": "10:00", "minutos": 20})
        check("abre 3 turnos de 20 min", r["ok"] and r["creados"] == 3, r)
        r = rpc("citas_medico", {"accion": "abrir", "fecha": futuro, "desde": "09:00", "hasta": "10:20", "minutos": 20})
        check("no crea turnos que se cruzan", r["ok"] and r["creados"] == 1, r)
        r = rpc("citas_medico", {"accion": "abrir", "fecha": futuro, "desde": "23:00", "hasta": "23:59", "minutos": 30})
        check("no da la vuelta a medianoche", r["ok"] and r["creados"] == 1, r)
        r = rpc("citas_medico", {"accion": "abrir", "fecha": str(hoy - timedelta(days=1)), "desde": "09:00", "hasta": "10:00"})
        check("no abre días pasados", r["ok"] is False)
        r = rpc("citas_medico", {"accion": "abrir", "fecha": str(hoy + timedelta(days=20)), "desde": "09:00", "hasta": "09:20", "semanas": 3})
        check("repite 3 semanas", r["ok"] and r["creados"] == 3, r)

        print("Reservas")
        como(uno)
        ini = rpc("citas", {"accion": "inicio"})
        check("el probador sí lo usa estando apagado", ini["habilitado"] is True and ini["puedeReservar"], ini.get("habilitado"))
        como(master)
        r = rpc("citas", {"accion": "config_guardar", "habilitado": True})
        check("el master lo habilita para todos", r["ok"] and r["habilitado"] is True, r)
        como(uno)
        ini = rpc("citas", {"accion": "inicio"})
        libres = [t for t in ini["libres"] if t["fecha"] == futuro]
        check("ve los turnos libres y el lugar", len(libres) == 5 and ini["config"]["lugar"] == "Consultorio", ini["config"])
        r = rpc("citas", {"accion": "reservar", "turnoId": libres[0]["turnoId"], "motivo": "dolor de cabeza", "nombre": "Persona Uno"})
        check("reserva", r["ok"], r)
        cita1 = r["cita"]["id"]
        r = rpc("citas", {"accion": "reservar", "turnoId": libres[1]["turnoId"]})
        check("solo una cita pendiente a la vez", r["ok"] is False, r)
        como(dos)
        r = rpc("citas", {"accion": "reservar", "turnoId": libres[0]["turnoId"]})
        check("un turno tomado no se reserva", r["ok"] is False, r)
        d = rpc("citas", {"accion": "inicio"})
        check("otro no ve las citas ajenas ni el turno tomado", d["mias"] == [] and len([t for t in d["libres"] if t["fecha"] == futuro]) == 4)
        check("otro no puede cancelar mi cita", rpc("citas", {"accion": "cancelar", "citaId": cita1})["ok"] is False)
        como(externo)
        check("un externo no reserva", rpc("citas", {"accion": "reservar", "turnoId": libres[1]["turnoId"]})["ok"] is False)
        como(uno)
        r = rpc("citas", {"accion": "reservar", "turnoId": libres[1]["turnoId"], "cambiar": True, "motivo": "control"})
        check("cambia de turno", r["ok"], r)
        cita2 = r["cita"]["id"]
        mias = rpc("citas", {"accion": "inicio"})["mias"]
        check("queda una pendiente y la otra cancelada",
              sorted(m["estado"] for m in mias) == ["cancelada", "reservada"] and any(m["puedeCancelar"] for m in mias), mias)
        r = rpc("citas", {"accion": "cancelar", "citaId": cita2})
        check("cancela con más de 2 h", r["ok"], r)
        r = rpc("citas", {"accion": "reservar", "turnoId": libres[1]["turnoId"], "motivo": "control"})
        check("el turno cancelado vuelve a estar libre", r["ok"], r)
        cita3 = r["cita"]["id"]

        print("Privacidad")
        como(uno)
        check("un colaborador no ve la agenda", rpc("citas", {"accion": "agenda"})["ok"] is False)
        como(tthh)
        a = rpc("citas", {"accion": "agenda", "desde": futuro, "hasta": futuro})
        check("TTHH ve la agenda sin motivo", a["ok"] and a["citas"] and all("motivo" not in x for x in a["citas"]), a)
        como(medico)
        ag = rpc("citas_medico", {"accion": "agenda", "desde": futuro, "hasta": futuro})
        con_cita = [t for t in ag["turnos"] if t["cita"]]
        check("la médica ve el motivo", len(con_cita) == 1 and con_cita[0]["cita"]["motivo"] == "control", con_cita)
        cur.execute("RESET ROLE")
        cur.execute("SET LOCAL ROLE tcontrol_lector")
        cur.execute("SAVEPOINT s")
        try:
            cur.execute("SELECT * FROM historico.citas")
            check("las tablas no se leen directamente", False)
        except Exception:
            check("las tablas no se leen directamente", True)
        cur.execute("ROLLBACK TO SAVEPOINT s")

        print("Médica")
        como(medico)
        check("no marca asistencia antes del día", rpc("citas_medico", {"accion": "marcar", "citaId": cita3, "estado": "atendida"})["ok"] is False)
        r = rpc("citas_medico", {"accion": "anular_dia", "fecha": futuro})
        check("anula el día completo", r["ok"] and r["anulados"] == 5, r)
        como(uno)
        mias = rpc("citas", {"accion": "inicio"})["mias"]
        check("la persona ve que la canceló la médica",
              any(m["id"] == cita3 and m["estado"] == "cancelada" and m["canceladaPor"] == "medico" for m in mias), mias)

        print("Plazo de 2 horas, asistencia y borrado del motivo")
        t_cerca = admin_sql("INSERT INTO historico.citas_turnos (fecha, hora, minutos) "
                            "SELECT (now() AT TIME ZONE 'America/Guayaquil' + interval '1 hour')::date, "
                            "(now() AT TIME ZONE 'America/Guayaquil' + interval '1 hour')::time, 20 RETURNING id")[0][0]
        como(dos)
        r = rpc("citas", {"accion": "reservar", "turnoId": t_cerca, "motivo": "urgente"})
        check("se puede reservar con poca anticipación", r["ok"], r)
        check("pero ya no cancelar", rpc("citas", {"accion": "cancelar", "citaId": r["cita"]["id"]})["ok"] is False)
        viejo = admin_sql("INSERT INTO historico.citas_turnos (fecha, hora, minutos) VALUES (historico.eval_hoy() - 40, '09:00', 20) RETURNING id")[0][0]
        cita_vieja = admin_sql("INSERT INTO historico.citas (turno_id, empleado_id, motivo) VALUES (%s, 'T905', 'antiguo') RETURNING id", (viejo,))[0][0]
        como(medico)
        check("marca atendida una cita pasada", rpc("citas_medico", {"accion": "marcar", "citaId": cita_vieja, "estado": "atendida"})["ok"])
        check("el motivo se borra a los 30 días",
              admin_sql("SELECT motivo FROM historico.citas WHERE id = %s", (cita_vieja,))[0][0] is None)

        print("Avisos y recordatorio")
        avisos = admin_sql("SELECT params FROM historico.cambios_pendientes WHERE accion = 'notificarCita' ORDER BY id")
        eventos = [a[0]["evento"] for a in avisos]
        check("avisos en cola", eventos == ["reservada", "cambiada", "reservada", "cancelada_colaborador", "reservada",
                                            "cancelada_medico", "reservada"], eventos)
        check("van firmados y sin motivo", all(a[0].get("firma") and "motivo" not in a[0] for a in avisos))
        como(uno)
        check("el recordatorio exige token de servicio", rpc("citas_servicio", {})["ok"] is False)
        como({"role": "tcontrol_lector", "servicio": "citas"})
        check("entrega las citas de hoy", rpc("citas_servicio", {})["ok"])

        cur.execute("RESET ROLE")
        con.rollback()
    print(f"\n{'TODO OK' if not fallos else f'{fallos} FALLO(S)'} (nada quedó guardado)")
    sys.exit(1 if fallos else 0)


if __name__ == "__main__":
    main()
