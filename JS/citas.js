/**
 * TCONTROL · Citas médicas (db/postgres/029_citas.sql · backend/apps_script/citas.gs)
 *
 *   Citas.montar(cont, { empleado: {id, nombre} })          app → Más → Citas médicas
 *   Citas.montar(cont, { empleado: {id, nombre}, panel })    panel → Citas médicas (TTHH y administradores)
 *   Citas.consultorio(cont)                                  consultorio.html (la médica)
 *
 * Solo agenda: el motivo es opcional, lo ven la persona y la médica, y se borra a los 30 días.
 * Datos por PostgREST con token (respaldo: Apps Script evalRpc), igual que Visitas.
 */
(function () {
  'use strict';
  const KEY_EVAL = 'tcontrol_sesion_eval';     // mismo token de contraseña que Visitas y Desempeño
  const KEY_MEDICO = 'tcontrol_sesion_medico';
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const iso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const hoy = () => iso(new Date());
  const aFecha = f => new Date(f + 'T12:00:00');
  const diaLargo = f => {
    const t = aFecha(f).toLocaleDateString('es-EC', { weekday: 'long', day: 'numeric', month: 'long' });
    const dif = Math.round((aFecha(f) - aFecha(hoy())) / 86400000);
    return (dif === 0 ? 'Hoy · ' : dif === 1 ? 'Mañana · ' : '') + t.charAt(0).toUpperCase() + t.slice(1);
  };
  const fechaCorta = f => String(f || '').split('-').reverse().join('/');
  const ESTADO = { reservada: 'Reservada', atendida: 'Atendida', no_asistio: 'No asistió', cancelada: 'Cancelada' };
  const chip = e => `<span class="ct-chip ct-${e}">${ESTADO[e] || e}</span>`;
  const porDia = lista => lista.reduce((m, x) => ((m[x.fecha] = m[x.fecha] || []).push(x), m), {});

  function toast(msg, tipo = 'info') {
    if (typeof window.mostrarToast === 'function') return window.mostrarToast(msg, tipo);
    const t = document.createElement('div');
    t.className = 'ct-toast ct-toast-' + tipo;
    t.setAttribute('role', 'status');
    t.textContent = msg;
    document.body.appendChild(t);
    setTimeout(() => t.remove(), 4500);
  }

  function leerSesion(clave, id) {
    try {
      const s = JSON.parse(sessionStorage.getItem(clave) || 'null');
      if (s && s.token && s.exp * 1000 - Date.now() > 5 * 60000 && (!id || String(s.empleadoId) === String(id))) return s;
    } catch (e) { }
    return null;
  }
  const guardarSesion = (clave, s) => { try { sessionStorage.setItem(clave, JSON.stringify(s)); } catch (e) { } };
  function cerrarSesion(st) { try { sessionStorage.removeItem(st.medico ? KEY_MEDICO : KEY_EVAL); } catch (e) { } st.ses = null; st.datos = null; }

  const post = p => window.FirebaseBackend._post(p);

  // Llamada a la base con el token; si el túnel no responde desde este equipo, va por Apps Script
  async function rpc(st, p) {
    const fb = window.FirebaseBackend, fn = st.medico ? 'citas_medico' : 'citas';
    const vencida = () => { cerrarSesion(st); pintar(st); return Object.assign(new Error('Tu sesión venció. Ingresa de nuevo.'), { sesion: true }); };
    let causa = '';
    for (let i = 0; i < 2; i++) {
      const base = fb && fb._urlHistorico ? await fb._urlHistorico(i > 0) : '';
      if (!base) { causa = 'sin dirección'; continue; }
      const ctrl = new AbortController(), t = setTimeout(() => ctrl.abort(), 9000);
      try {
        const r = await fetch(`${base}/rpc/${fn}`, { method: 'POST', headers: { Authorization: 'Bearer ' + st.ses.token, 'Content-Type': 'application/json' }, body: JSON.stringify({ p }), signal: ctrl.signal });
        if (r.status === 401) throw vencida();
        if (r.ok) return await r.json();
        causa = 'HTTP ' + r.status;
      } catch (e) { if (e.sesion) throw e; causa = e.message; } finally { clearTimeout(t); }
    }
    const r = await post({ accion: 'evalRpc', token: st.ses.token, fn, p: JSON.stringify(p) });
    if (!r || typeof r.status !== 'number') throw new Error('Sin conexión con la agenda (' + causa + ')');
    if (r.status === 401) throw vencida();
    return r.body;
  }

  // Ejecuta una acción, muestra el error si lo hay y vuelve a cargar
  // Consulta las solicitudes aprobadas de la persona; si la consulta falla no se bloquea (la base sigue validando el turno)
  async function motivoAusencia(st, fecha) {
    try {
      if (!window.firebase || !firebase.firestore || !st.id) return '';
      const snap = await firebase.firestore().collection('solicitudes_permiso').where('empleadoId', '==', String(st.id)).get();
      const s = snap.docs.map(d => d.data()).find(x => x.modalidad !== 'HORAS' && ['APROBADA', 'REGISTRADA'].includes(x.estado)
        && ['VACACIONES', 'PERMISO_PERSONAL', 'PERMISO_MEDICO', 'CALAMIDAD'].includes(x.tipo) && (x.fechas || []).includes(fecha));
      return s ? `Ese día tienes ${s.tipo === 'VACACIONES' ? 'vacaciones' : 'un permiso'} aprobado. Elige un turno de otro día.` : '';
    } catch (e) { return ''; }
  }
  async function accion(st, p, exito) {
    if (st.ocupado) return false;
    st.ocupado = true;
    st.cont.classList.add('ct-ocupado');
    let ok = false;
    try {
      const r = await rpc(st, p);
      if (!r || !r.ok) toast((r && r.error) || 'No se pudo completar.', 'error');
      else { ok = true; if (exito) toast(typeof exito === 'function' ? exito(r) : exito, 'success'); }
    } catch (e) { toast(e.message, 'error'); }
    st.ocupado = false;
    st.cont.classList.remove('ct-ocupado');
    if (st.ses) await cargar(st);
    return ok;
  }

  async function cargar(st) {
    if (!st.ses) return pintar(st);
    try {
      let r;
      if (st.medico) {
        r = await rpc(st, st.tab === 'anteriores'
          ? { accion: 'agenda', desde: iso(new Date(Date.now() - 60 * 86400000)), hasta: hoy() }
          : { accion: 'agenda' });
      } else if (st.panel) {
        if (st.tab === 'config') r = await rpc(st, { accion: 'config' });
        else {
          const [a, m] = st.mes.split('-').map(Number);
          r = await rpc(st, { accion: 'agenda', desde: st.mes + '-01', hasta: iso(new Date(a, m, 0)) });
        }
      } else r = await rpc(st, { accion: 'inicio' });
      st.error = r && r.ok ? '' : (r && r.error) || 'No se pudo cargar.';
      st.datos = r && r.ok ? r : null;
    } catch (e) { if (e.sesion) return; st.error = e.message; st.datos = null; }
    pintar(st);
  }

  // ---------------------------------------------------------------- ingreso
  function vistaIngreso(st) {
    const err = st.error ? `<div class="ct-error" role="alert">${esc(st.error)}</div>` : '';
    if (st.medico && st.activar) {
      return `<div class="ct-card ct-ingreso"><h3><i class="fas fa-key"></i> Crea tu contraseña</h3>
        <p class="ct-suave">${st.activar.usuario ? `Tu usuario es <strong>${esc(st.activar.usuario)}</strong>. ` : ''}Usa al menos 8 caracteres.</p>${err}
        <form data-ct="activar"><label>Contraseña nueva<input name="clave" type="password" minlength="8" maxlength="40" required autocomplete="new-password"></label>
        <label>Repite la contraseña<input name="otra" type="password" minlength="8" maxlength="40" required autocomplete="new-password"></label>
        <button class="ct-btn ct-prim" type="submit">Guardar contraseña</button></form></div>`;
    }
    if (st.medico) {
      return `<div class="ct-card ct-ingreso"><h3><i class="fas fa-user-doctor"></i> Consultorio</h3><p class="ct-suave">Agenda de citas médicas de TCONTROL.</p>${err}
        <form data-ct="login"><label>Usuario<input name="usuario" maxlength="30" required autocomplete="username"></label>
        <label>Contraseña<input name="clave" type="password" maxlength="40" required autocomplete="current-password"></label>
        <button class="ct-btn ct-prim" type="submit">Ingresar</button></form></div>`;
    }
    return `<div class="ct-card ct-ingreso"><h3><i class="fas fa-lock"></i> Confirma tu contraseña</h3>
      <p class="ct-suave">Las citas médicas son datos privados. Ingresa la contraseña con la que entras a la app.</p>${err}
      <form data-ct="pin"><label>Contraseña<input name="clave" type="password" maxlength="40" required autocomplete="off"></label>
      <button class="ct-btn ct-prim" type="submit">Continuar</button></form></div>`;
  }

  // ---------------------------------------------------------------- colaborador
  // Aviso de protección de datos (LOPDP). Si cambia el texto, subir cita_aviso_version() en 029_citas.sql
  const AVISO_CITAS = `
    <p><strong>Responsable:</strong> TCONTROL S.A.</p>
    <p><strong>Qué datos se guardan:</strong> tu nombre y ID, el día y la hora de tu cita, si asististe y, si quieres, un motivo corto. El motivo es <strong>opcional</strong> y es un dato de salud: escribe solo lo necesario para que la médica te atienda y <strong>no incluyas diagnósticos, resultados ni nombres de medicinas</strong>.</p>
    <p><strong>Para qué:</strong> organizar la atención de la médica y avisar a tu jefe que no estarás en tu puesto. No se usa para evaluarte, sancionar ni decidir sobre tu trabajo.</p>
    <p><strong>Base legal:</strong> tu consentimiento expreso, que puedes retirar cuando quieras, según la Ley Orgánica de Protección de Datos Personales. Reservar es voluntario: puedes atenderte con otro médico sin dar explicaciones.</p>
    <p><strong>Quién lo ve:</strong> la médica ve tu nombre, el día, la hora y el motivo. Talento Humano y los administradores ven tu nombre, el día, la hora y si asististe, <strong>nunca el motivo</strong>. Tu jefe recibe solo el día y la hora. Cada consulta a la agenda queda registrada.</p>
    <p><strong>Conservación:</strong> el motivo se borra a los 30 días de la cita, o al instante si cancelas. El resto de la cita se elimina a los 12 meses.</p>
    <p><strong>Tus derechos:</strong> acceso, rectificación, eliminación y oposición, o retirar tu consentimiento, escribiendo a <strong>informacion@tcontrolsa.com</strong>.</p>`;

  function vistaColaborador(st) {
    const d = st.datos, cfg = d.config || {};
    if (d.habilitado === false) {
      return `<div class="ct-cab"><h3><i class="fas fa-user-doctor"></i> Citas médicas</h3></div>
        <div class="ct-card ct-suave"><i class="fas fa-clock"></i> El servicio de citas médicas todavía no está disponible. Te avisaremos cuando abra.</div>`;
    }
    const proxima = d.mias.find(c => c.proxima);
    const donde = [cfg.medico, cfg.lugar].filter(Boolean).map(esc).join(' · ');
    let html = `<div class="ct-cab"><h3><i class="fas fa-user-doctor"></i> Citas médicas</h3>${donde ? `<p class="ct-suave">${donde}</p>` : ''}</div>`;
    // Antes de reservar, la persona lee y acepta el aviso de protección de datos (la base lo exige)
    if (d.puedeReservar && d.avisoAceptado === false && !proxima) {
      return html + `<div class="ct-card ct-aviso"><h4><i class="fas fa-shield-halved"></i> Protección de tus datos personales</h4>${AVISO_CITAS}
        <button class="ct-btn ct-prim" data-ct="aceptar_aviso"><i class="fas fa-check"></i> He leído y acepto</button></div>`;
    }

    if (proxima) {
      html += `<div class="ct-card ct-mia"><div class="ct-mia-etq">Tu próxima cita</div>
        <div class="ct-mia-dia">${diaLargo(proxima.fecha)}</div><div class="ct-mia-hora">${proxima.hora} <small>${proxima.minutos} min</small></div>
        ${proxima.motivo ? `<p class="ct-suave">Motivo: ${esc(proxima.motivo)}</p>` : ''}
        ${proxima.puedeCancelar
          ? `<div class="ct-fila"><button class="ct-btn" data-ct="cambiar">${st.cambiando ? 'No cambiar' : '<i class="fas fa-rotate"></i> Cambiar turno'}</button>
             <button class="ct-btn ct-peligro" data-ct="cancelar" data-id="${proxima.id}"><i class="fas fa-xmark"></i> Cancelar cita</button></div>`
          : '<p class="ct-suave">Faltan menos de 2 horas: ya no se puede cambiar ni cancelar desde la app.</p>'}</div>`;
    }

    if (!d.puedeReservar) {
      html += '<div class="ct-card ct-suave">Las citas son solo para el personal de la empresa.</div>';
    } else if (!proxima || st.cambiando) {
      const dias = porDia(d.libres);
      html += `<div class="ct-card"><h4>${st.cambiando ? 'Elige el turno nuevo' : 'Turnos disponibles'}</h4>
        ${Object.keys(dias).length ? Object.keys(dias).map(f => `<div class="ct-dia"><div class="ct-dia-tit">${diaLargo(f)}</div><div class="ct-horas">${
            dias[f].map(t => `<button class="ct-hora${st.elegido === t.turnoId ? ' ct-sel' : ''}" data-ct="elegir" data-id="${t.turnoId}" aria-pressed="${st.elegido === t.turnoId}">${t.hora}</button>`).join('')
          }</div></div>`).join('') : '<p class="ct-suave">Por ahora no hay turnos libres. Vuelve a revisar más tarde.</p>'}</div>`;
      const t = d.libres.find(x => x.turnoId === st.elegido);
      if (t) {
        html += `<form class="ct-card ct-confirmar" data-ct="reservar"><h4>${diaLargo(t.fecha)}, ${t.hora}</h4>
          <label>Motivo (opcional)<input name="motivo" maxlength="140" value="${esc(st.motivo)}" placeholder="Ej.: control, dolor de espalda" autocomplete="off"></label>
          <p class="ct-suave">No escribas diagnósticos, resultados ni medicinas.</p>
          <p class="ct-suave"><i class="fas fa-shield-halved"></i> Solo la médica ve el motivo y se borra a los 30 días. Tu jefe recibe únicamente el día y la hora.</p>
          <button class="ct-btn ct-prim" type="submit">${st.cambiando ? 'Cambiar a este turno' : 'Reservar'}</button></form>`;
      }
    }

    const antes = d.mias.filter(c => !c.proxima);
    if (antes.length) {
      html += `<details class="ct-card"><summary>Citas anteriores (${antes.length})</summary>${antes.map(c => `<div class="ct-linea">
        <span>${fechaCorta(c.fecha)} · ${c.hora}</span>${chip(c.estado)}</div>`).join('')}</details>`;
    }
    return html;
  }

  // ---------------------------------------------------------------- panel (TTHH y administradores)
  function vistaPanel(st) {
    const d = st.datos;
    const tabs = `<div class="ct-tabs" role="tablist"><button data-ct="tab" data-tab="agenda" class="${st.tab !== 'config' ? 'ct-activa' : ''}">Agenda</button>
      ${st.ses.master ? `<button data-ct="tab" data-tab="config" class="${st.tab === 'config' ? 'ct-activa' : ''}">Configuración</button>` : ''}</div>`;
    let html = `<div class="ct-cab"><h3><i class="fas fa-user-doctor"></i> Citas médicas</h3><p class="ct-suave">Agenda y asistencia. El motivo de cada cita es privado y no se muestra aquí.</p></div>${tabs}`;
    if (st.tab === 'config') {
      if (d.medico === undefined) return html;
      return html + `<form class="ct-card" data-ct="config"><h4>Médica y consultorio</h4>
        <label>Nombre que ve el personal<input name="medico" maxlength="80" value="${esc(d.medico)}" placeholder="Ej.: Dra. Nombre Apellido"></label>
        <label>WhatsApp de la médica (para sus avisos)<input name="whatsapp" maxlength="15" inputmode="tel" value="${esc(d.whatsapp)}"></label>
        <label>Lugar de atención<input name="lugar" maxlength="80" value="${esc(d.lugar)}" placeholder="Ej.: Consultorio, planta baja"></label>
        <label class="ct-check"><input type="checkbox" name="habilitado"${d.habilitado ? ' checked' : ''}> Abierto para todo el personal</label>
        <p class="ct-suave">${d.habilitado ? 'Todo el personal de la empresa ve «Citas médicas» en la app.' : 'Apagado: nadie ve ni puede usar las citas, salvo las personas de prueba.'}</p>
        <label>Personas de prueba (IDs separados por coma)<input name="probadores" maxlength="120" value="${esc((d.probadores || []).join(', '))}" placeholder="Ej.: 1058"></label>
        <button class="ct-btn ct-prim" type="submit">Guardar</button></form>
        <form class="ct-card" data-ct="enlace"><h4>Acceso de la médica</h4>
        <p class="ct-suave">Genera un enlace para que ella cree su contraseña. Vale 48 horas y una sola vez; uno nuevo sirve para restablecerla.</p>
        <label>Usuario<input name="usuario" maxlength="30" pattern="[A-Za-z0-9._\\-]{4,30}" required value="${esc(st.usuario || 'doctora')}"></label>
        <button class="ct-btn" type="submit"><i class="fas fa-link"></i> Generar enlace</button>
        ${st.enlace ? `<div class="ct-enlace"><input readonly value="${esc(st.enlace)}" aria-label="Enlace de activación"><button type="button" class="ct-btn" data-ct="copiar">Copiar</button></div>
          <p class="ct-suave">Envíaselo solo a ella. La página del consultorio es asistencia.tcontrolsa.com/consultorio.html</p>` : ''}</form>`;
    }
    if (!d.citas) return html;
    const n = e => d.citas.filter(c => c.estado === e).length;
    const ocupados = d.citas.filter(c => c.estado !== 'cancelada').length;
    const dias = porDia(d.citas);
    return html + `<div class="ct-card"><label class="ct-mes">Mes<input type="month" data-ct="mes" value="${st.mes}"></label>
      <div class="ct-cifras">
        <div><b>${d.turnos}</b><span>Turnos abiertos</span></div><div><b>${ocupados}</b><span>Ocupados</span></div>
        <div><b>${n('atendida')}</b><span>Atendidas</span></div><div><b>${n('no_asistio')}</b><span>No asistieron</span></div>
        <div><b>${n('cancelada')}</b><span>Canceladas</span></div></div></div>
      <div class="ct-card">${d.citas.length ? Object.keys(dias).map(f => `<div class="ct-dia"><div class="ct-dia-tit">${diaLargo(f)}</div>${
        dias[f].map(c => `<div class="ct-linea"><span><b>${c.hora}</b> ${esc(c.empleadoNombre)} <small class="ct-suave">ID ${esc(c.empleadoId)}</small></span>${chip(c.estado)}</div>`).join('')
      }</div>`).join('') : '<p class="ct-suave">No hay citas en este mes.</p>'}</div>`;
  }

  // ---------------------------------------------------------------- médica
  function vistaMedico(st) {
    const d = st.datos, hoyIso = d.hoy || hoy();
    const tab = (id, texto) => `<button data-ct="tab" data-tab="${id}" class="${st.tab === id ? 'ct-activa' : ''}">${texto}</button>`;
    let html = `<div class="ct-cab ct-cab-medico"><div><h3><i class="fas fa-user-doctor"></i> ${esc((d.config || {}).medico || 'Consultorio')}</h3>
        <p class="ct-suave">${esc((d.config || {}).lugar || '')}</p></div><button class="ct-btn" data-ct="salir"><i class="fas fa-right-from-bracket"></i> Salir</button></div>
      <p class="ct-suave ct-conf"><i class="fas fa-lock"></i> Información confidencial (datos de salud, Ley de Protección de Datos Personales): úsala solo para atender a quien reservó, no la copies, captures ni compartas. Cada consulta de la agenda queda registrada.</p>
      <div class="ct-tabs" role="tablist">${tab('agenda', 'Agenda')}${tab('abrir', 'Abrir turnos')}${tab('anteriores', 'Anteriores')}</div>`;

    if (st.tab === 'abrir') {
      return html + `<form class="ct-card" data-ct="abrir"><h4>Abrir turnos</h4>
        <label>Fecha<input name="fecha" type="date" required min="${hoyIso}" value="${hoyIso}"></label>
        <div class="ct-dos"><label>Desde<input name="desde" type="time" required value="09:00"></label><label>Hasta<input name="hasta" type="time" required value="12:00"></label></div>
        <div class="ct-dos"><label>Cada cita dura<select name="minutos">${[15, 20, 30, 45, 60].map(m => `<option value="${m}"${m === 20 ? ' selected' : ''}>${m} minutos</option>`).join('')}</select></label>
        <label>Repetir<select name="semanas"><option value="1">Solo ese día</option>${[2, 4, 8, 12].map(s => `<option value="${s}">${s} semanas seguidas</option>`).join('')}</select></label></div>
        <button class="ct-btn ct-prim" type="submit">Abrir turnos</button></form>`;
    }

    const anteriores = st.tab === 'anteriores';
    const turnos = (d.turnos || []).filter(t => anteriores ? t.cita : true);
    const dias = porDia(turnos);
    const claves = Object.keys(dias).sort();
    if (anteriores) claves.reverse();
    if (!claves.length) {
      return html + `<div class="ct-card ct-suave">${anteriores ? 'No hay citas en los últimos 60 días.' : 'No hay turnos abiertos. Créalos en «Abrir turnos».'}</div>`;
    }
    return html + claves.map(f => `<div class="ct-card"><div class="ct-dia-cab"><div class="ct-dia-tit">${diaLargo(f)}</div>
        ${!anteriores ? `<button class="ct-btn ct-chico ct-peligro" data-ct="anular_dia" data-fecha="${f}">Quitar el día</button>` : ''}</div>
      ${dias[f].map(t => {
        const c = t.cita;
        const marcar = c && f <= hoyIso ? `<span class="ct-acciones">
            <button class="ct-btn ct-chico${c.estado === 'atendida' ? ' ct-sel' : ''}" data-ct="marcar" data-id="${c.id}" data-estado="${c.estado === 'atendida' ? 'reservada' : 'atendida'}" aria-pressed="${c.estado === 'atendida'}"><i class="fas fa-check"></i> Atendida</button>
            <button class="ct-btn ct-chico${c.estado === 'no_asistio' ? ' ct-sel' : ''}" data-ct="marcar" data-id="${c.id}" data-estado="${c.estado === 'no_asistio' ? 'reservada' : 'no_asistio'}" aria-pressed="${c.estado === 'no_asistio'}">No asistió</button></span>` : '';
        const quitar = !anteriores && f >= hoyIso && (!c || c.estado === 'reservada')
          ? `<button class="ct-icono" data-ct="anular_turno" data-id="${t.turnoId}" data-ocupado="${c ? 1 : ''}" title="Quitar turno" aria-label="Quitar turno de las ${t.hora}"><i class="fas fa-trash"></i></button>` : '';
        return `<div class="ct-turno${c ? ' ct-ocupada' : ''}"><b>${t.hora}</b>
          <div class="ct-turno-quien">${c ? `<strong>${esc(c.empleadoNombre)}</strong> <small class="ct-suave">ID ${esc(c.empleadoId)}</small>${c.motivo ? `<div class="ct-suave">${esc(c.motivo)}</div>` : ''}` : '<span class="ct-suave">Libre</span>'}</div>
          ${marcar}${quitar}</div>`;
      }).join('')}</div>`).join('');
  }

  function pintar(st) {
    const c = st.cont;
    if (!c.isConnected) return;
    let cuerpo;
    if (!st.ses) cuerpo = vistaIngreso(st);
    else if (st.datos) cuerpo = st.medico ? vistaMedico(st) : st.panel ? vistaPanel(st) : vistaColaborador(st);
    else if (st.error) cuerpo = `<div class="ct-card"><div class="ct-error" role="alert">${esc(st.error)}</div><button class="ct-btn" data-ct="reintentar">Reintentar</button></div>`;
    else cuerpo = '<div class="ct-card ct-suave"><i class="fas fa-spinner fa-spin"></i> Cargando la agenda…</div>';
    c.innerHTML = `<div class="ct-root${st.panel ? ' ct-panel' : ''}">${cuerpo}</div>`;
  }

  // ---------------------------------------------------------------- eventos
  async function alEnviar(st, ev) {
    const f = ev.target.closest('form[data-ct]');
    if (!f) return;
    ev.preventDefault();
    const tipo = f.dataset.ct, v = n => (f.elements[n] ? f.elements[n].value : '');
    const boton = f.querySelector('[type=submit]');
    if (tipo === 'reservar') {
      st.motivo = v('motivo');
      // Validación en la app: no se reserva un día en que la persona tiene vacaciones o un permiso de día completo aprobado
      const turno = ((st.datos && st.datos.libres) || []).find(x => x.turnoId === st.elegido);
      const ausente = turno ? await motivoAusencia(st, turno.fecha) : '';
      if (ausente) { toast(ausente, 'error'); return; }
      const ok = await accion(st, { accion: 'reservar', turnoId: st.elegido, motivo: st.motivo, nombre: st.nombre, cambiar: st.cambiando },
        'Cita reservada');
      if (ok) { st.elegido = null; st.motivo = ''; st.cambiando = false; pintar(st); }
      return;
    }
    if (tipo === 'abrir') {
      const ok = await accion(st, { accion: 'abrir', fecha: v('fecha'), desde: v('desde'), hasta: v('hasta'), minutos: v('minutos'), semanas: v('semanas') },
        r => `${r.creados} turnos abiertos`);
      if (ok) { st.tab = 'agenda'; pintar(st); }
      return;
    }
    if (tipo === 'config') {
      const habilitado = f.elements.habilitado.checked;
      const probadores = v('probadores').split(/[\s,;]+/).filter(Boolean);
      const ok = await accion(st, { accion: 'config_guardar', medico: v('medico'), whatsapp: v('whatsapp'), lugar: v('lugar'), habilitado, probadores }, 'Datos guardados');
      // La app decide si muestra el botón leyendo esta copia (la base es la que de verdad permite o no reservar)
      if (ok) {
        try { await firebase.firestore().collection('configuracion').doc('citas').set({ habilitado, probadores: st.datos && st.datos.probadores || probadores }); }
        catch (e) { toast('Guardado, pero el botón de la app no se actualizó: ' + (e.message || e), 'error'); }
      }
      return;
    }

    if (boton) boton.disabled = true;
    st.error = '';
    try {
      if (tipo === 'pin') {
        const r = await post({ accion: 'tokenEvaluacion', empleadoId: st.id, pin: v('clave') });
        if (!r || !r.ok || !r.token) throw new Error((r && r.error) || 'No se pudo verificar tu contraseña.');
        st.ses = { token: r.token, exp: r.exp, empleadoId: st.id, equipo: r.equipo || [], rrhh: !!r.rrhh, master: !!r.master };
        guardarSesion(KEY_EVAL, st.ses);
      } else if (tipo === 'login') {
        const r = await post({ accion: 'tokenMedico', usuario: v('usuario'), clave: v('clave') });
        if (!r || !r.ok) throw new Error((r && r.error) || 'No se pudo ingresar.');
        st.ses = { token: r.token, exp: r.exp };
        guardarSesion(KEY_MEDICO, st.ses);
      } else if (tipo === 'activar') {
        if (v('clave') !== v('otra')) throw new Error('Las dos contraseñas no coinciden.');
        const r = await post({ accion: 'citasActivarMedico', codigo: st.activar.codigo, clave: v('clave') });
        if (!r || !r.ok) throw new Error((r && r.error) || 'No se pudo guardar la contraseña.');
        st.activar = null;
        history.replaceState(null, '', location.pathname);
        toast('Contraseña guardada. Ingresa con tu usuario ' + r.usuario, 'success');
        return pintar(st);
      } else if (tipo === 'enlace') {
        st.usuario = v('usuario').toLowerCase();
        const u = window.firebase && firebase.auth().currentUser;
        if (!u) throw new Error('Tu sesión de seguridad no está activa. Recarga la página y confirma tu contraseña.');
        const r = await post({ accion: 'citasEnlaceMedico', idToken: await u.getIdToken(), usuario: st.usuario });
        if (!r || !r.ok) throw new Error((r && r.error) || 'No se pudo generar el enlace.');
        st.enlace = r.enlace;
        if (boton) boton.disabled = false;
        return pintar(st);
      }
      st.datos = null; pintar(st);
      await cargar(st);
    } catch (e) {
      if (boton) boton.disabled = false;
      if (tipo === 'enlace') return toast(e.message, 'error');
      st.error = e.message; pintar(st);
    }
  }

  async function alPulsar(st, ev) {
    const b = ev.target.closest('button[data-ct]');
    if (!b) return;
    const a = b.dataset.ct;
    if (a === 'elegir') {
      const m = st.cont.querySelector('input[name=motivo]');
      if (m) st.motivo = m.value;
      st.elegido = Number(b.dataset.id);
      pintar(st);
      const f = st.cont.querySelector('.ct-confirmar');
      if (f) f.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    } else if (a === 'aceptar_aviso') { await accion(st, { accion: 'aceptar_aviso' }, 'Aviso aceptado'); }
    else if (a === 'cambiar') { st.cambiando = !st.cambiando; st.elegido = null; pintar(st); }
    else if (a === 'cancelar') {
      if (confirm('¿Cancelar tu cita? El turno quedará libre para otra persona.')) {
        st.cambiando = false; st.elegido = null;
        await accion(st, { accion: 'cancelar', citaId: b.dataset.id }, 'Cita cancelada');
      }
    } else if (a === 'tab') { st.tab = b.dataset.tab; st.datos = st.medico && st.tab === 'abrir' ? st.datos : null; pintar(st); if (!st.datos) await cargar(st); }
    else if (a === 'salir') { cerrarSesion(st); pintar(st); }
    else if (a === 'reintentar') { st.error = ''; pintar(st); await cargar(st); }
    else if (a === 'marcar') await accion(st, { accion: 'marcar', citaId: b.dataset.id, estado: b.dataset.estado });
    else if (a === 'anular_turno') {
      if (!b.dataset.ocupado || confirm('Este turno tiene una cita. Se cancelará y se avisará a la persona. ¿Continuar?')) {
        await accion(st, { accion: 'anular_turno', turnoId: b.dataset.id }, 'Turno quitado');
      }
    } else if (a === 'anular_dia') {
      if (confirm(`¿Quitar todos los turnos del ${fechaCorta(b.dataset.fecha)}? Las citas reservadas se cancelan y se avisa a cada persona.`)) {
        await accion(st, { accion: 'anular_dia', fecha: b.dataset.fecha }, 'Día quitado');
      }
    } else if (a === 'copiar') {
      try { await navigator.clipboard.writeText(st.enlace); toast('Enlace copiado', 'success'); }
      catch (e) { st.cont.querySelector('.ct-enlace input').select(); }
    }
  }

  function crear(cont, base) {
    const st = Object.assign({ cont, tab: 'agenda', datos: null, error: '', elegido: null, motivo: '', cambiando: false, mes: hoy().slice(0, 7) }, base);
    // El contenedor se reutiliza en el panel: se quitan los escuchas anteriores
    if (cont._ct) { cont.removeEventListener('submit', cont._ct.s); cont.removeEventListener('click', cont._ct.c); cont.removeEventListener('change', cont._ct.m); }
    cont._ct = {
      s: ev => alEnviar(st, ev),
      c: ev => alPulsar(st, ev),
      m: ev => { if (ev.target.matches('[data-ct=mes]') && ev.target.value) { st.mes = ev.target.value; cargar(st); } }
    };
    cont.addEventListener('submit', cont._ct.s);
    cont.addEventListener('click', cont._ct.c);
    cont.addEventListener('change', cont._ct.m);
    return st;
  }

  function montar(cont, { empleado, panel = false } = {}) {
    const id = String(empleado.id);
    const st = crear(cont, { id, nombre: empleado.nombre || '', panel, ses: leerSesion(KEY_EVAL, id) });
    pintar(st);
    if (st.ses) cargar(st);
  }

  async function consultorio(cont) {
    const codigo = (location.hash.match(/activar=([a-f0-9]{32,})/) || [])[1];
    const st = crear(cont, { medico: true, ses: codigo ? null : leerSesion(KEY_MEDICO), activar: codigo ? { codigo } : null });
    pintar(st);
    if (codigo) {
      try {
        const r = await post({ accion: 'citasActivarMedico', codigo, soloRevisar: true });
        if (r && r.ok) st.activar.usuario = r.usuario;
        else { st.activar = null; st.error = (r && r.error) || 'El enlace no es válido.'; }
      } catch (e) { st.error = e.message; }
      pintar(st);
    } else if (st.ses) cargar(st);
  }

  // ¿Se muestra el botón en la app? Solo si está abierto para todos o la persona es de prueba (la base lo vuelve a comprobar)
  async function visibleEnApp(id) {
    try {
      const s = await firebase.firestore().collection('configuracion').doc('citas').get();
      const c = (s.exists && s.data()) || {};
      return !!c.habilitado || (c.probadores || []).map(String).includes(String(id));
    } catch (e) { return false; }
  }

  // ¿Se muestra la pestaña en el panel? Administradores y personas de TTHH (la base vuelve a comprobarlo)
  async function esGestor(id, esAdmin) {
    if (esAdmin) return true;
    try {
      const s = await firebase.firestore().collection('configuracion').doc('permisos').get();
      return ((s.exists && s.data().tthh) || []).some(x => String(x && x.id) === String(id));
    } catch (e) { return false; }
  }

  window.Citas = { montar, consultorio, esGestor, visibleEnApp };
})();
