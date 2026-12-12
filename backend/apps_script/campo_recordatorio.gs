/**
 * TCONTROL · Campo: recordatorio diario de fotografías al ENCARGADO del proyecto
 *
 * Todos los días a las 16:30 (hora de Ecuador, incluidos sábados y domingos) revisa los proyectos de campo que están
 * activos hoy (estado distinto de CERRADO y hoy entre «desde» y «hasta») y que tienen encargado. Si ese día el proyecto
 * todavía no tiene fotografías ni día confirmado (campo_fotos / campo_dias), avisa SOLO al encargado:
 *   · campana en la app (una por proyecto y día: la clave evita repetirla), y
 *   · WhatsApp, solo cuando la campana se creó en esta pasada (así una segunda ejecución el mismo día no repite el mensaje).
 * Proyectos sin encargado se omiten. Datos mínimos: nombre del proyecto y primer nombre, sin teléfonos.
 *
 * Modo (Propiedades del script → CAMPO_RECORDATORIO_MODO): SIMULAR (por defecto, solo escribe en el registro de ejecución
 * a quién avisaría) o REAL (envía). Cambiar con activarCampoRecordatorio() / simularCampoRecordatorio().
 *
 * Usa: listarProyectosCampo_ y CO_ZONA (campo_odoo.gs), crearNotificacion_, primerNombre_, whatsappActivo_ (notificaciones.gs),
 *      normalizarTelefonoEc_, enviarWhatsAppAcceso_ (acceso_seguro.gs), leerEmpleadoFirestore_ (evaluacion_desempeno.gs).
 *
 * Desde el editor (▶):
 *   simularCampoRecordatorio()   NO envía nada: muestra a quién avisaría ahora
 *   enviarCampoRecordatorio()    lo que ejecuta el activador (respeta el modo)
 *   activarCampoRecordatorio()   pasa a modo REAL
 *   instalarCampoRecordatorio()  activador diario ~16:30
 */

var CR_MODO_PROP = 'CAMPO_RECORDATORIO_MODO';

function simularCampoRecordatorio() { return ejecutarCampoRecordatorio_(false); }
function enviarCampoRecordatorio() {
  var modo = String(PropertiesService.getScriptProperties().getProperty(CR_MODO_PROP) || 'SIMULAR').toUpperCase();
  return ejecutarCampoRecordatorio_(modo === 'REAL');
}
function activarCampoRecordatorio() {
  PropertiesService.getScriptProperties().setProperty(CR_MODO_PROP, 'REAL');
  Logger.log('Recordatorio de fotos de Campo: modo REAL.');
}
function instalarCampoRecordatorio() {
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (t.getHandlerFunction() === 'enviarCampoRecordatorio') ScriptApp.deleteTrigger(t);
  });
  ScriptApp.newTrigger('enviarCampoRecordatorio').timeBased().everyDays(1).atHour(16).nearMinute(30).inTimezone(CO_ZONA).create();
  Logger.log('Activador instalado: enviarCampoRecordatorio todos los días ~16:30 (' + CO_ZONA + ').');
}

function ejecutarCampoRecordatorio_(aplicar) {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(10000)) { Logger.log('Otra ejecución en curso; se omite.'); return { omitido: true }; }
  try {
    var hoy = Utilities.formatDate(new Date(), CO_ZONA, 'yyyy-MM-dd');
    var proyectos = listarProyectosCampo_().filter(function (p) {
      return String(p.estado || '').toUpperCase() !== 'CERRADO' && p.encargado_id &&
        String(p.desde || '') <= hoy && hoy <= String(p.hasta || '9999-12-31');
    });
    var res = { fecha: hoy, revisados: proyectos.length, avisados: [], conFotos: [], errores: [] };
    proyectos.forEach(function (p) {
      try {
        if (diaConFotosCampo_(p.id, hoy)) { res.conFotos.push(p.id); return; }
        var etiqueta = String(p.nombre || p.id);
        if (!aplicar) { Logger.log('~ AVISARÍA a ' + p.encargado_id + ' (' + (p.encargado_nombre || '') + ') · ' + etiqueta); res.avisados.push(p.id); return; }
        var texto = 'Hoy aún no hay fotografías del proyecto «' + etiqueta + '». Confirma el día con fotos en la app TCONTROL → Más → Campo.';
        var nueva = crearNotificacion_({ para: String(p.encargado_id), tipo: 'campo_recordatorio', titulo: 'Sube las fotos de campo de hoy', texto: texto,
          enlace: { modulo: 'campo_proyecto', id: p.id }, clave: 'campo_rec_' + p.id + '_' + hoy });
        if (nueva) {
          var wa = whatsappCampoRec_(p.encargado_id, 'Hola ' + primerNombre_(p.encargado_nombre) + ', ' + texto);
          Logger.log('✓ ' + p.encargado_id + ' · ' + etiqueta + ' · ' + (wa.ok ? 'WhatsApp enviado' : 'WhatsApp no enviado: ' + wa.error));
          res.avisados.push(p.id);
        } else {
          Logger.log('= ya avisado hoy: ' + p.encargado_id + ' · ' + etiqueta);
        }
      } catch (e) { res.errores.push(p.id + ': ' + e); Logger.log('✗ ' + p.id + ': ' + e); }
    });
    Logger.log((aplicar ? 'REAL' : 'SIMULACIÓN') + ' ' + JSON.stringify({ fecha: res.fecha, revisados: res.revisados, avisados: res.avisados.length, conFotos: res.conFotos.length, errores: res.errores.length }));
    return res;
  } finally { lock.releaseLock(); }
}

// WhatsApp al encargado: como whatsappA_ pero SIN la regla de fin de semana (el recordatorio es diario); sí respeta 07:00–20:00
function whatsappCampoRec_(empleadoId, texto) {
  if (!whatsappActivo_() || typeof enviarWhatsAppAcceso_ !== 'function') return { ok: false, error: 'WhatsApp desactivado' };
  var hora = Number(Utilities.formatDate(new Date(), CO_ZONA, 'H'));
  if (hora < 7 || hora >= 20) return { ok: false, error: 'Fuera de horario' };
  var emp = leerEmpleadoFirestore_(empleadoId);
  var numero = emp && typeof normalizarTelefonoEc_ === 'function' ? normalizarTelefonoEc_(emp.telefono || emp.celular || '') : null;
  if (!numero) return { ok: false, error: 'Sin teléfono válido' };
  var r = enviarWhatsAppAcceso_(numero, texto);
  return { ok: !!(r && r.ok), error: (r && r.error) || '' };
}

// ¿El proyecto ya tiene el día confirmado o al menos una foto en esa fecha? (la foto no se descarga: solo se pide un campo)
function diaConFotosCampo_(proyectoId, fecha) {
  var base = notifBaseFirestore_();
  var d = fetchFirestore_(base + '/campo_dias/' + encodeURIComponent(proyectoId + '_' + fecha) + '?key=' + EVAL_API_KEY_FIREBASE, { muteHttpExceptions: true });
  if (d.getResponseCode() === 200) return true;
  if (d.getResponseCode() !== 404) throw new Error('campo_dias ' + d.getResponseCode());
  var q = fetchFirestore_(base + ':runQuery?key=' + EVAL_API_KEY_FIREBASE, {
    method: 'post', contentType: 'application/json', muteHttpExceptions: true,
    payload: JSON.stringify({ structuredQuery: {
      from: [{ collectionId: 'campo_fotos' }],
      select: { fields: [{ fieldPath: 'proyectoId' }] },
      where: { compositeFilter: { op: 'AND', filters: [
        { fieldFilter: { field: { fieldPath: 'proyectoId' }, op: 'EQUAL', value: { stringValue: proyectoId } } },
        { fieldFilter: { field: { fieldPath: 'fecha' }, op: 'EQUAL', value: { stringValue: fecha } } }
      ] } },
      limit: 1
    } })
  });
  if (q.getResponseCode() !== 200) throw new Error('campo_fotos ' + q.getResponseCode() + ' ' + q.getContentText().slice(0, 120));
  return JSON.parse(q.getContentText()).some(function (r) { return r.document; });
}
