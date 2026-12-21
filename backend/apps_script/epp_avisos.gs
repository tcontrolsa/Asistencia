/**
 * TCONTROL · EPP: avisos de la hora de retiro (REQ-121 punto 3)
 *
 * Un pedido de EPP se puede retirar 2 horas laborales después de hacerlo (db/postgres/032_epp_entrega_desde.sql).
 * Cada 5 minutos este activador pide a Postgres (api.epp_servicio, token con claim servicio = 'epp') los avisos pendientes
 * y avisa al colaborador por la campana de la app y por WhatsApp:
 *   · «hora»  al pedir:  recibimos tu solicitud; podrás retirarla desde <día y hora>.
 *   · «listo» cuando bodega ya la preparó y llegó la hora: ya puedes retirarla.
 * La campana lleva clave (una por solicitud y tipo) y el WhatsApp se envía solo cuando la campana se creó en esta pasada.
 * Solo corre entre las 07:00 y las 20:00 (hora de Ecuador); fuera de ese horario los avisos esperan a la mañana.
 * Datos mínimos: primer nombre y número de solicitud; sin teléfonos ni motivos.
 *
 * Modo (Propiedades del script → EPP_AVISOS_MODO): SIMULAR (por defecto: solo escribe en el registro a quién avisaría
 * y NO marca nada) o REAL (envía y marca). Requiere la propiedad PGRST_JWT_SECRET (la misma de los exámenes).
 *
 * Usa: rpcTunel_ (evaluacion_desempeno.gs), crearNotificacion_, primerNombre_, whatsappActivo_ (notificaciones.gs),
 *      normalizarTelefonoEc_, enviarWhatsAppAcceso_ (acceso_seguro.gs), leerEmpleadoFirestore_ (evaluacion_desempeno.gs).
 *
 * Desde el editor (▶):
 *   simularAvisosEpp()    NO envía ni marca nada: muestra a quién avisaría ahora
 *   enviarAvisosEpp()     lo que ejecuta el activador (respeta el modo)
 *   activarAvisosEpp()    pasa a modo REAL
 *   instalarAvisosEpp()   activador cada 5 minutos
 */

var EA_MODO_PROP = 'EPP_AVISOS_MODO';
var EA_ZONA = 'America/Guayaquil';

function simularAvisosEpp() { return ejecutarAvisosEpp_(false); }
function enviarAvisosEpp() {
  var modo = String(PropertiesService.getScriptProperties().getProperty(EA_MODO_PROP) || 'SIMULAR').toUpperCase();
  return ejecutarAvisosEpp_(modo === 'REAL');
}
function activarAvisosEpp() {
  PropertiesService.getScriptProperties().setProperty(EA_MODO_PROP, 'REAL');
  Logger.log('Avisos de EPP: modo REAL.');
}
function instalarAvisosEpp() {
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (t.getHandlerFunction() === 'enviarAvisosEpp') ScriptApp.deleteTrigger(t);
  });
  ScriptApp.newTrigger('enviarAvisosEpp').timeBased().everyMinutes(5).create();
  Logger.log('Activador instalado: enviarAvisosEpp cada 5 minutos.');
}

function tokenServicioEpp_() {
  var secreto = PropertiesService.getScriptProperties().getProperty('PGRST_JWT_SECRET');
  if (!secreto) throw new Error('PGRST_JWT_SECRET no configurado en Propiedades del script');
  var b64url = function (x) { return Utilities.base64EncodeWebSafe(x).replace(/=+$/, ''); };
  var header = b64url(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  var payload = b64url(Utilities.newBlob(JSON.stringify({ role: 'tcontrol_lector', servicio: 'epp', exp: Math.floor(Date.now() / 1000) + 600 })).getBytes());
  return header + '.' + payload + '.' + b64url(Utilities.computeHmacSha256Signature(header + '.' + payload, secreto));
}

// «hoy a las 12:00», «mañana a las 09:30» o «el lun 21/12 a las 09:30» (hora de Ecuador)
function textoHoraEpp_(iso) {
  var d = new Date(iso);
  var dia = Utilities.formatDate(d, EA_ZONA, 'yyyy-MM-dd');
  var hoy = Utilities.formatDate(new Date(), EA_ZONA, 'yyyy-MM-dd');
  var manana = Utilities.formatDate(new Date(Date.now() + 24 * 3600 * 1000), EA_ZONA, 'yyyy-MM-dd');
  var hora = Utilities.formatDate(d, EA_ZONA, 'HH:mm');
  if (dia === hoy) return 'hoy a las ' + hora;
  if (dia === manana) return 'mañana a las ' + hora;
  var nombres = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'];
  var dow = Number(Utilities.formatDate(d, EA_ZONA, 'u')) % 7;   // 1 = lunes … 7 = domingo
  return 'el ' + nombres[dow] + ' ' + Utilities.formatDate(d, EA_ZONA, 'dd/MM') + ' a las ' + hora;
}

function ejecutarAvisosEpp_(aplicar) {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(10000)) { Logger.log('Otra ejecución en curso; se omite.'); return { omitido: true }; }
  try {
    var hora = Number(Utilities.formatDate(new Date(), EA_ZONA, 'H'));
    if (aplicar && (hora < 7 || hora >= 20)) { return { fueraDeHorario: true }; }
    var tok = tokenServicioEpp_();
    var r = rpcTunel_('epp_servicio', JSON.stringify({ accion: 'avisos' }), tok);
    if (!r.body || r.body.ok !== true) { Logger.log('Avisos EPP: ' + JSON.stringify(r.body)); return { error: true }; }
    var res = { pendientes: r.body.avisos.length, enviados: [], errores: [] };
    r.body.avisos.forEach(function (a) {
      try {
        if (a.tipo === 'devolucion') { avisarDevolucionEpp_(a, aplicar, res); return; }
        if (a.tipo === 'aprobacion') { avisarAprobacionEpp_(a, aplicar, res); return; }
        var nombre = primerNombre_(a.nombre);
        var texto = a.tipo === 'resultado'
          ? 'Tu solicitud ' + a.codigo + ' de EPP no fue aprobada. Entra a Mis EPP > Solicitudes para ver el motivo.'
          : a.tipo === 'hora'
          ? (a.aprobada ? 'Aprobaron tu solicitud ' + a.codigo + ' de EPP. ' : 'Recibimos tu solicitud ' + a.codigo + ' de EPP. ') + 'Podrás retirarla en bodega ' + textoHoraEpp_(a.desde) + '. Te avisaremos cuando esté lista.'
          : 'Tu solicitud ' + a.codigo + ' de EPP ya está lista para retirar en bodega.';
        if (!aplicar) { Logger.log('~ AVISARÍA (' + a.tipo + ') a ' + a.empleadoId + ' · ' + a.codigo + ' · ' + texto); res.enviados.push(a.codigo + ':' + a.tipo); return; }
        var nueva = crearNotificacion_({ para: String(a.empleadoId), tipo: 'epp', titulo: a.tipo === 'resultado' ? 'Solicitud de EPP no aprobada' : a.tipo === 'hora' ? (a.aprobada ? 'Solicitud de EPP aprobada' : 'Solicitud de EPP recibida') : 'Tu EPP está listo para retirar',
          texto: texto, enlace: { modulo: 'epp' }, clave: 'epp_' + a.tipo + '_' + a.id });
        if (nueva) {
          var wa = whatsappEpp_(a.empleadoId, 'Hola ' + nombre + ', ' + texto.charAt(0).toLowerCase() + texto.slice(1));
          Logger.log('✓ ' + a.tipo + ' · ' + a.codigo + ' · ' + (wa.ok ? 'WhatsApp enviado' : 'WhatsApp no enviado: ' + wa.error));
        } else {
          Logger.log('= ya existía la campana de ' + a.codigo + ' (' + a.tipo + ')');
        }
        rpcTunel_('epp_servicio', JSON.stringify({ accion: 'marcar', id: a.id, tipo: a.tipo }), tok);
        res.enviados.push(a.codigo + ':' + a.tipo);
      } catch (e) { res.errores.push(a.codigo + ': ' + e); Logger.log('✗ ' + a.codigo + ': ' + e); }
    });
    Logger.log((aplicar ? 'REAL' : 'SIMULACIÓN') + ' ' + JSON.stringify({ pendientes: res.pendientes, avisados: res.enviados.length, errores: res.errores.length }));
    return res;
  } finally { lock.releaseLock(); }
}

// Devolución por desvinculación (zapatos y ropa de trabajo): avisa a Talento Humano con datos mínimos (nombre corto, ID y prendas)
function avisarDevolucionEpp_(a, aplicar, res) {
  var tthh = destinatariosTthhPermisos_();
  if (!tthh.length) { Logger.log('Devolución ' + a.codigo + ': sin destinatarios de Talento Humano; se reintenta.'); return; }
  var f = String(a.fechaSalida || '').split('-');
  var prendas = (a.items || []).map(function (i) { return i.cant + ' × ' + i.nombre + ' (' + String(i.estado).toLowerCase() + ')'; }).join(', ');
  var texto = 'Devolución de EPP ' + a.codigo + ': ' + nombreCorto_(a.nombre) + ' (ID ' + a.empleadoId + '), salida el ' + (f.length === 3 ? f[2] + '/' + f[1] + '/' + f[0] : a.fechaSalida) + '. ' + prendas + '.';
  if (!aplicar) { Logger.log('~ AVISARÍA (devolucion) a TTHH ' + tthh.length + ' persona(s) · ' + texto); res.enviados.push(a.codigo + ':devolucion'); return; }
  var okWa = 0;
  tthh.forEach(function (t) {
    var nueva = crearNotificacion_({ para: String(t.id), tipo: 'epp', titulo: 'Devolución de EPP por desvinculación', texto: texto,
      enlace: {}, clave: 'epp_dev_' + a.id + '_' + t.id });
    if (nueva) { var wa = whatsappEpp_(t.id, '📦 ' + texto); if (wa.ok) okWa++; }
  });
  Logger.log('✓ devolución ' + a.codigo + ' · TTHH ' + tthh.length + ' (campana) · WhatsApp ' + okWa + '/' + tthh.length);
  rpcTunel_('epp_servicio', JSON.stringify({ accion: 'marcar', id: a.id, tipo: 'devolucion' }), tokenServicioEpp_());
  res.enviados.push(a.codigo + ':devolucion');
}

// Un EPP que no es del puesto necesita aprobación: avisa al jefe inmediato, a Javier y a Bladimir (datos mínimos: nombre corto, ID y artículos)
function avisarAprobacionEpp_(a, aplicar, res) {
  var aprobadores = a.aprobadores || [];
  if (!aprobadores.length) { Logger.log('Aprobación ' + a.codigo + ': sin aprobadores; se reintenta.'); return; }
  var arts = (a.items || []).map(function (i) { return i.cant + ' × ' + i.nombre; }).join(', ');
  var texto = 'Aprobación de EPP ' + a.codigo + ': ' + nombreCorto_(a.nombre) + ' (ID ' + a.empleadoId + ') pide un EPP que no es de su puesto: ' + arts + '. Revísalo en Mis EPP > Por aprobar.';
  if (!aplicar) { Logger.log('~ AVISARÍA (aprobacion) a ' + aprobadores.join(', ') + ' · ' + texto); res.enviados.push(a.codigo + ':aprobacion'); return; }
  var okWa = 0;
  aprobadores.forEach(function (id) {
    var nueva = crearNotificacion_({ para: String(id), tipo: 'epp', titulo: 'EPP por aprobar', texto: texto, enlace: { modulo: 'epp' }, clave: 'epp_aprob_' + a.id + '_' + id });
    if (nueva) { var wa = whatsappEpp_(id, '🦺 ' + texto); if (wa.ok) okWa++; }
  });
  Logger.log('✓ aprobación ' + a.codigo + ' · ' + aprobadores.length + ' aprobador(es) (campana) · WhatsApp ' + okWa + '/' + aprobadores.length);
  rpcTunel_('epp_servicio', JSON.stringify({ accion: 'marcar', id: a.id, tipo: 'aprobacion' }), tokenServicioEpp_());
  res.enviados.push(a.codigo + ':aprobacion');
}

// WhatsApp al colaborador (sin la regla de fin de semana: un pedido hecho el sábado igual recibe su aviso en horario diurno)
function whatsappEpp_(empleadoId, texto) {
  if (!whatsappActivo_() || typeof enviarWhatsAppAcceso_ !== 'function') return { ok: false, error: 'WhatsApp desactivado' };
  var emp = leerEmpleadoFirestore_(empleadoId);
  var numero = emp && typeof normalizarTelefonoEc_ === 'function' ? normalizarTelefonoEc_(emp.telefono || emp.celular || '') : null;
  if (!numero) return { ok: false, error: 'Sin teléfono válido' };
  var r = enviarWhatsAppAcceso_(numero, texto);
  return { ok: !!(r && r.ok), error: (r && r.error) || '' };
}
