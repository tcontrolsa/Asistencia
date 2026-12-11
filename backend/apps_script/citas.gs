/**
 * TCONTROL · Citas médicas (db/postgres/029_citas.sql · consultorio.html · JS/citas.js)
 *
 * La médica es externa: no tiene ficha de empleado. Entra a consultorio.html con un usuario y una contraseña que
 * ella misma crea desde un enlace de activación de un solo uso (lo genera el administrador principal en el panel;
 * generar otro enlace sirve para restablecer la contraseña).
 * Propiedades del script que usa (las escribe este archivo): CITAS_MEDICO_ACCESO y CITAS_MEDICO_ENLACE.
 *
 * Avisos (campana y WhatsApp): nunca llevan el motivo de la cita.
 * Recordatorio del día: ejecutar una vez instalarRecordatorioCitas().
 */
var CITAS_URL_CONSULTORIO = 'https://asistencia.tcontrolsa.com/consultorio.html';

function citasPropiedad_(nombre) {
  try { return JSON.parse(PropertiesService.getScriptProperties().getProperty(nombre) || 'null'); } catch (e) { return null; }
}

function citasJwt_(claims, segundos) {
  var secreto = PropertiesService.getScriptProperties().getProperty('PGRST_JWT_SECRET');
  if (!secreto) throw new Error('PGRST_JWT_SECRET no configurado en Propiedades del script');
  var b64url = function (x) { return Utilities.base64EncodeWebSafe(x).replace(/=+$/, ''); };
  var exp = Math.floor(Date.now() / 1000) + segundos;
  claims.role = 'tcontrol_lector';
  claims.exp = exp;
  var header = b64url(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  var payload = b64url(Utilities.newBlob(JSON.stringify(claims)).getBytes());
  return { token: header + '.' + payload + '.' + b64url(Utilities.computeHmacSha256Signature(header + '.' + payload, secreto)), exp: exp };
}

// ---------------------------------------------------------------- ingreso de la médica
function emitirTokenMedico(p) {
  var usuario = String(p.usuario || '').trim().toLowerCase();
  var clave = String(p.clave || '').trim();
  if (!usuario || !clave) return { ok: false, error: 'Escribe tu usuario y tu contraseña.' };
  var cache = CacheService.getScriptCache();
  var intentos = Number(cache.get('citas_intentos') || 0);
  if (intentos >= 5) return { ok: false, error: 'Demasiados intentos. Espera 15 minutos.' };
  var a = citasPropiedad_('CITAS_MEDICO_ACCESO');
  if (!a || !a.hash) return { ok: false, error: 'La cuenta todavía no está activada. Pide tu enlace de activación.' };
  if (usuario !== a.usuario || credCalcular_(credCanonico_(clave), a.sal, a.iter) !== a.hash) {
    cache.put('citas_intentos', String(intentos + 1), 900);
    return { ok: false, error: 'Usuario o contraseña incorrectos.' };
  }
  cache.remove('citas_intentos');
  var t = citasJwt_({ medico: true }, 10 * 3600);
  return { ok: true, token: t.token, exp: t.exp, usuario: a.usuario };
}

// Solo el administrador principal (sesión de Firebase). El enlace vale 48 horas y una sola vez.
function citasEnlaceMedico(p) {
  var quien = quienLlama_(p.idToken);
  if (!quien) return { ok: false, sinSesion: true, error: MSG_SIN_SESION };
  if (quien.rol !== 'master') return { ok: false, error: 'Solo el administrador principal puede generar el enlace.' };
  var usuario = String(p.usuario || '').trim().toLowerCase();
  if (!/^[a-z0-9._-]{4,30}$/.test(usuario)) return { ok: false, error: 'El usuario lleva de 4 a 30 letras o números, sin espacios.' };
  var codigo = (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, '');
  PropertiesService.getScriptProperties().setProperty('CITAS_MEDICO_ENLACE',
    JSON.stringify({ usuario: usuario, hash: sha256Hex_(codigo), vence: Date.now() + 48 * 3600 * 1000 }));
  if (typeof registrarAcceso_ === 'function') registrarAcceso_(quien.uid, 'citasEnlaceMedico', 'ok', 'enlace de activación');
  return { ok: true, enlace: CITAS_URL_CONSULTORIO + '#activar=' + codigo, usuario: usuario };
}

// El administrador principal pide enviar el enlace de activación a la médica por WhatsApp (a su número guardado en
// la configuración, nunca a uno que llegue en la petición). Genera un enlace nuevo, así que el anterior deja de valer,
// y el enlace viaja solo en el mensaje: no se devuelve a quien lo pidió.
function citasEnviarEnlaceMedico(p) {
  var quien = quienLlama_(p.idToken);
  if (!quien) return { ok: false, sinSesion: true, error: MSG_SIN_SESION };
  if (quien.rol !== 'master') return { ok: false, error: 'Solo el administrador principal puede enviar el enlace.' };
  var cfg = rpcTunel_('citas', JSON.stringify({ accion: 'config' }), citasJwt_({ eval: true, empleado_id: String(quien.uid), master: true }, 120).token);
  var numero = cfg && cfg.status === 200 && cfg.body && cfg.body.ok ? cfg.body.whatsapp : '';
  var n = typeof normalizarTelefonoEc_ === 'function' ? normalizarTelefonoEc_(numero || '') : null;
  if (!n) return { ok: false, error: 'Falta el WhatsApp de la médica en la configuración de citas.' };
  var g = citasEnlaceMedico(p);
  if (!g.ok) return g;
  var texto = String(p.mensaje || '').split('{enlace}').join(g.enlace).split('{usuario}').join(g.usuario);
  if (texto.indexOf(g.enlace) < 0) return { ok: false, error: 'El mensaje debe incluir {enlace}.' };
  var r = enviarWhatsAppAcceso_(n, texto);
  if (typeof registrarAcceso_ === 'function') registrarAcceso_(quien.uid, 'citasEnviarEnlaceMedico', r && r.ok ? 'ok' : 'error', 'enlace enviado por WhatsApp a la médica');
  return { ok: !!(r && r.ok), error: r && !r.ok ? (r.error || 'No se pudo enviar el WhatsApp.') : undefined, destino: mascaraTelefono_(n), usuario: g.usuario };
}

// La médica crea su contraseña con el enlace
function citasActivarMedico(p) {
  var e = citasPropiedad_('CITAS_MEDICO_ENLACE');
  if (!e || Date.now() > e.vence || sha256Hex_(String(p.codigo || '')) !== e.hash) {
    return { ok: false, error: 'El enlace ya se usó o venció. Pide uno nuevo.' };
  }
  if (p.soloRevisar) return { ok: true, usuario: e.usuario };
  var clave = String(p.clave || '').trim();
  if (clave.length < 8) return { ok: false, error: 'La contraseña debe tener al menos 8 caracteres.' };
  var sal = Utilities.base64Encode(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, Utilities.getUuid() + Utilities.getUuid() + Date.now()));
  var props = PropertiesService.getScriptProperties();
  props.setProperty('CITAS_MEDICO_ACCESO', JSON.stringify({
    usuario: e.usuario, sal: sal, iter: CRED_ITER, hash: credCalcular_(credCanonico_(clave), sal, CRED_ITER)
  }));
  props.deleteProperty('CITAS_MEDICO_ENLACE');
  CacheService.getScriptCache().remove('citas_intentos');
  return { ok: true, usuario: e.usuario };
}

// ---------------------------------------------------------------- avisos
function citasCuando_(p) { return fechaTexto_(p.fecha) + ' a las ' + p.hora; }

function citasWhatsAppMedico_(numero, texto) {
  if (!whatsappActivo_() || typeof enviarWhatsAppAcceso_ !== 'function') return { ok: false, error: 'WhatsApp desactivado' };
  var n = typeof normalizarTelefonoEc_ === 'function' ? normalizarTelefonoEc_(numero || '') : null;
  return n ? enviarWhatsAppAcceso_(n, texto) : { ok: false, error: 'Sin teléfono válido' };
}

// Cambios de la cola de Postgres (accion notificarCita)
function notificarCita(p) {
  var evento = String(p.evento || '');
  var id = String(p.citaId || '');
  var emp = leerEmpleadoFirestore_(p.empleadoId) || {};
  var quien = nombreCorto_(emp.nombre || p.empleadoNombre) + ' (ID ' + p.empleadoId + ')';
  var jefe = String(emp.jefe_inmediato_id || '').trim();
  if (jefe === String(p.empleadoId)) jefe = '';
  var cuando = citasCuando_(p);
  var lugar = p.lugar ? ' en ' + p.lugar : '';
  var r = { ok: true, evento: evento };
  var campana = function (para, titulo, texto, sufijo) {
    crearNotificacion_({ para: para, tipo: 'cita_medica', clave: 'cita_' + evento + '_' + id + sufijo, reemplazar: true,
      enlace: { modulo: 'citas', id: id }, titulo: titulo, texto: texto });
  };
  var alJefe = function (titulo, texto) {
    if (!jefe) return;
    campana(jefe, titulo, texto, '_j');
    r.jefe = resumenEnvio_(whatsappA_(jefe, 'TCONTROL: ' + texto));
  };

  if (evento === 'reservada') {
    var mio = 'Tu cita médica quedó para el ' + cuando + lugar + '.';
    campana(p.empleadoId, 'Cita médica reservada', mio + ' Puedes cambiarla o cancelarla hasta 2 horas antes.', '');
    r.colaborador = resumenEnvio_(whatsappA_(p.empleadoId, 'TCONTROL: ' + mio + ' Puedes cambiarla o cancelarla hasta 2 horas antes en la app → Más → Citas médicas.'));
    alJefe('Cita médica de tu equipo', quien + ' tiene cita en el consultorio de la empresa el ' + cuando + '. No descuenta de su jornada.');
    r.medico = resumenEnvio_(citasWhatsAppMedico_(p.medicoWhatsapp, 'TCONTROL citas: nueva cita de ' + quien + ' el ' + cuando + '. ' + CITAS_URL_CONSULTORIO));
  } else if (evento === 'cancelada_colaborador' || evento === 'cambiada') {
    var libera = evento === 'cambiada' ? ' cambió de turno: ya no asistirá el ' : ' canceló su cita del ';
    if (typeof borrarNotificaciones_ === 'function') borrarNotificaciones_(['cita_reservada_' + id, 'cita_reservada_' + id + '_j']);
    // Al cambiar de turno, el jefe recibe el aviso de la reserva nueva
    if (evento !== 'cambiada') alJefe('Cita médica cancelada', quien + libera + cuando + '.');
    r.medico = resumenEnvio_(citasWhatsAppMedico_(p.medicoWhatsapp, 'TCONTROL citas: ' + quien + libera + cuando + '. El turno quedó libre.'));
  } else if (evento === 'cancelada_medico') {
    if (typeof borrarNotificaciones_ === 'function') borrarNotificaciones_(['cita_reservada_' + id, 'cita_reservada_' + id + '_j']);
    var texto = 'El consultorio canceló tu cita médica del ' + cuando + '. Reserva otro turno en la app → Más → Citas médicas.';
    campana(p.empleadoId, 'Cita médica cancelada', texto, '');
    r.colaborador = resumenEnvio_(whatsappA_(p.empleadoId, 'TCONTROL: ' + texto));
    alJefe('Cita médica cancelada', 'Se canceló la cita médica de ' + quien + ' del ' + cuando + '.');
  } else {
    return { ok: false, error: 'Evento no reconocido: ' + evento };
  }
  return r;
}

// ---------------------------------------------------------------- recordatorio del día
function recordatorioCitas() {
  if (esFinDeSemana_()) return;
  var res = rpcTunel_('citas_servicio', '{}', citasJwt_({ servicio: 'citas' }, 600).token);
  if (res.status !== 200 || !res.body || !res.body.ok) { Logger.log('Citas: sin respuesta de la base (' + res.status + ')'); return; }
  var hoy = res.body.hoy || [];
  hoy.forEach(function (c) {
    var texto = 'Hoy a las ' + c.hora + ' tienes tu cita médica' + (c.lugar ? ' en ' + c.lugar : '') + '.';
    crearNotificacion_({ para: c.empleadoId, tipo: 'cita_medica', clave: 'cita_hoy_' + c.citaId, reemplazar: true,
      enlace: { modulo: 'citas', id: c.citaId }, titulo: 'Tu cita médica es hoy', texto: texto });
    whatsappA_(c.empleadoId, 'TCONTROL: ' + texto);
  });
  if (hoy.length) {
    citasWhatsAppMedico_(hoy[0].medicoWhatsapp, 'TCONTROL citas: hoy tiene ' + hoy.length + (hoy.length === 1 ? ' cita' : ' citas') +
      ', la primera a las ' + hoy[0].hora + '. ' + CITAS_URL_CONSULTORIO);
  }
  Logger.log('Citas de hoy: ' + hoy.length);
}

function instalarRecordatorioCitas() {
  ScriptApp.getProjectTriggers().forEach(function (t) { if (t.getHandlerFunction() === 'recordatorioCitas') ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger('recordatorioCitas').timeBased().everyDays(1).atHour(7).nearMinute(15).inTimezone('America/Guayaquil').create();
  Logger.log('Recordatorio de citas instalado: todos los días hacia las 07:15');
}
