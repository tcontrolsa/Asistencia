/**
 * TCONTROL · Elección de almuerzo validada en el servidor (seguridad etapa 3, paso 1)
 *
 * Hasta ahora la app del colaborador escribía su almuerzo directo en 'registros', y las reglas de la app (estar en la
 * empresa, trabajando, sin vacaciones) solo se comprobaban en el teléfono. Esta acción repite esas mismas reglas aquí
 * y escribe con la cuenta de servicio. Reglas (iguales a motivoNoPuedeElegirAlmuerzo en JS/index_core.js):
 *   - la persona es la dueña de la sesión (el ID sale del token, no de la petición);
 *   - salvo cargo «Solo almuerzo»: su jornada no puede haber terminado, no puede tener vacaciones o un permiso de día
 *     completo aprobado sin haber marcado entrada, ni estar hoy en teletrabajo o campo;
 *   - su ubicación debe estar DENTRO de la empresa (precisión <= 150 m y distancia <= radio + min(precisión, 100 m)).
 * Límite conocido: la ubicación la informa el teléfono; esto frena llamadas directas y teléfonos sin GPS, no un GPS falso.
 *
 * Petición (doPost, con sesión): { accion: 'elegirAlmuerzo', almuerzo: 'SI'|'NO', lat, lng, precision }
 * Los supervisores siguen cambiando el almuerzo de otras personas con actualizarAlmuerzoSupervisor.
 */
var ALM_GPS_PRECISION_MAX = 150;
var ALM_GPS_TOLERANCIA_MAX = 100;
var ALM_TIPOS_ENTRADA = ['ENTRADA', 'ENTRADA_CAMPO', 'RETORNO_CAMPO', 'SOLO_ALMUERZO'];
var ALM_TIPOS_AUSENCIA = ['VACACIONES', 'VACACION', 'PERMISO_PERSONAL', 'PERMISO_MEDICO', 'FALTA_JUSTIFICADA', 'PERMISO', 'CALAMIDAD'];

function almConsulta_(coleccion, filtros) {
  var url = notifBaseFirestore_() + ':runQuery';
  var where = filtros.length === 1
    ? { fieldFilter: { field: { fieldPath: filtros[0][0] }, op: 'EQUAL', value: { stringValue: filtros[0][1] } } }
    : { compositeFilter: { op: 'AND', filters: filtros.map(function (f) {
        return { fieldFilter: { field: { fieldPath: f[0] }, op: 'EQUAL', value: { stringValue: f[1] } } };
      }) } };
  var res = fetchFirestore_(url, { method: 'post', contentType: 'application/json',
    payload: JSON.stringify({ structuredQuery: { from: [{ collectionId: coleccion }], where: where } }) });
  if (res.getResponseCode() !== 200) throw new Error('Firestore ' + res.getResponseCode());
  var salida = [];
  JSON.parse(res.getContentText()).forEach(function (r) {
    if (r.document) salida.push({ id: String(r.document.name).split('/').pop(), crudo: r.document.fields || {}, f: camposFirestore_(r.document.fields || {}) });
  });
  return salida;
}

// Configuración del sistema (configuracion/sistema): la misma que lee la app. {} si no se puede leer.
function almConfigSistema_() {
  try {
    var res = fetchFirestore_(notifBaseFirestore_() + '/configuracion/sistema');
    if (res.getResponseCode() !== 200) return {};
    var c = camposFirestore_(JSON.parse(res.getContentText()).fields || {});
    var cfg = {};
    if (c.valor && typeof c.valor === 'string') { try { cfg = JSON.parse(c.valor); } catch (e) { cfg = {}; } }
    if (!Object.keys(cfg).length) cfg = c;
    return cfg;
  } catch (e) { return {}; }
}

function almUbicacionEmpresa_(cfg) {
  var base = { lat: -0.128877, lng: -78.478967, radio: 250 };   // mismos valores por defecto que la app
  var u = ((cfg || almConfigSistema_()).ubicacion) || {};
  return { lat: Number(u.lat) || base.lat, lng: Number(u.lng) || base.lng, radio: Number(u.radio) || base.radio };
}

// Ventanas de elección, iguales a las de la app: hasta la hora límite de la configuración (09:30 por defecto) y
// de 12:25 a 14:00 (popup de la tarde, fijo en la app). Con el interruptor «hora límite de almuerzo» apagado no hay límite.
// Devuelve '' si puede elegir ahora o el texto de por qué no.
function almMotivoHorario_(cfg, ahoraHHmm) {
  var h = (cfg && cfg.horarios) || {};
  if (h.almuerzo_activo === false) return '';
  var aMin = function (s) { var m = /^(\d{1,2}):(\d{2})/.exec(String(s || '')); return m ? Number(m[1]) * 60 + Number(m[2]) : null; };
  var limite = aMin(h.hora_almuerzo); if (limite === null) limite = 9 * 60 + 30;
  var ahora = aMin(ahoraHHmm);
  if (ahora === null) return '';
  if (ahora <= limite || (ahora >= 745 && ahora <= 840)) return '';
  var lim = ('0' + Math.floor(limite / 60)).slice(-2) + ':' + ('0' + (limite % 60)).slice(-2);
  if (ahora > limite && ahora < 745) return 'La modificación de almuerzo finalizó a las ' + lim + '. Se habilitará el registro de 12:25 a 14:00.';
  return 'El registro de almuerzo ya no está disponible.';
}

function almDistanciaM_(lat1, lon1, lat2, lon2) {
  var R = 6371000, rad = Math.PI / 180;
  var dLat = (lat2 - lat1) * rad, dLon = (lon2 - lon1) * rad;
  var a = Math.sin(dLat / 2) * Math.sin(dLat / 2) + Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
  return Math.round(R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)));
}

// Devuelve '' si puede elegir su almuerzo o el texto de por qué no
function almMotivoNoPuede_(id, emp, regs, hoy, p) {
  var cargo = String((emp && emp.cargo) || '').trim().toUpperCase();
  var soloAlmuerzo = ['SOLO ALMUERZO', 'SOLO_ALMUERZO', 'SIN ASISTENCIA'].indexOf(cargo) !== -1;
  if (!soloAlmuerzo) {
    var jornada = regs.filter(function (r) { return ['ENTRADA', 'SALIDA', 'ENTRADA_CAMPO', 'RETORNO_CAMPO', 'SALIDA_CAMPO'].indexOf(String(r.f.tipo || '').toUpperCase()) !== -1; })
      .sort(function (a, b) { return String((a.crudo.timestamp || {}).timestampValue || '').localeCompare(String((b.crudo.timestamp || {}).timestampValue || '')); });
    var ultima = jornada[jornada.length - 1];
    if (ultima && String(ultima.f.tipo).toUpperCase() === 'SALIDA') {
      return 'Tu jornada de hoy ya terminó.';
    }
    var tieneEntrada = regs.some(function (r) { return ALM_TIPOS_ENTRADA.indexOf(String(r.f.tipo || '').toUpperCase()) !== -1 && String(r.f.tipo).toUpperCase() !== 'SOLO_ALMUERZO'; });
    if (!tieneEntrada) {
      var ausenteReg = regs.some(function (r) { return ALM_TIPOS_AUSENCIA.indexOf(String(r.f.tipo || '').toUpperCase()) !== -1; });
      var ausenteSol = almConsulta_('solicitudes_permiso', [['empleadoId', id]]).some(function (s) {
        var x = s.f;
        return x.modalidad !== 'HORAS' && ['APROBADA', 'REGISTRADA'].indexOf(x.estado) !== -1 && ALM_TIPOS_AUSENCIA.indexOf(String(x.tipo || '').toUpperCase()) !== -1 &&
          (x.fechas || []).indexOf(hoy) !== -1;
      });
      if (ausenteReg || ausenteSol) return 'Hoy tienes un estado reportado (vacaciones, permiso o falta justificada), así que no almuerzas en la empresa.';
    }
    var ultimaEntrada = jornada.filter(function (r) { return String(r.f.tipo).toUpperCase() !== 'SALIDA'; }).pop();
    var modo = String((ultimaEntrada && ultimaEntrada.f.modo) || '').toUpperCase();
    if (modo === 'TELETRABAJO' || modo === 'CAMPO') return 'Hoy trabajas fuera de la empresa (teletrabajo o campo), así que no almuerzas en la planta.';
  }
  var lat = parseFloat(p.lat), lng = parseFloat(p.lng);
  if (isNaN(lat) || isNaN(lng)) return 'Aún no confirmamos que estés en la empresa. Espera a que se afine tu ubicación y vuelve a intentar.';
  var emp0 = almUbicacionEmpresa_();
  var dist = almDistanciaM_(lat, lng, emp0.lat, emp0.lng);
  var acc = Math.round(Number(p.precision) > 0 ? Number(p.precision) : 50);
  var dentro = acc <= ALM_GPS_PRECISION_MAX && dist <= emp0.radio + Math.min(acc, ALM_GPS_TOLERANCIA_MAX);
  if (dentro) return '';
  if (dist - acc > emp0.radio) {
    return 'Estás fuera de la empresa (a ' + (dist >= 1000 ? (dist / 1000).toFixed(1) + ' km' : dist + ' m') + '). Podrás elegir tu almuerzo cuando estés en la empresa.';
  }
  return 'Aún no confirmamos que estés en la empresa. Espera a que se afine tu ubicación y vuelve a intentar.';
}

function elegirAlmuerzo(p) {
  var quien = quienLlama_(p.idToken);
  if (!quien) return { ok: false, sinSesion: true, error: MSG_SIN_SESION };
  var id = String(quien.uid || '').trim();
  var opcion = String(p.almuerzo || '').trim().toUpperCase();
  if (!id || (opcion !== 'SI' && opcion !== 'NO')) return { ok: false, error: 'Elige SI o NO.' };
  var hoy = Utilities.formatDate(new Date(), 'America/Guayaquil', 'yyyy-MM-dd');
  var emp = leerEmpleadoFirestore_(id) || {};
  var regs;
  try { regs = almConsulta_('registros', [['empleadoId', id], ['fecha', hoy]]); }
  catch (e) { return { ok: false, error: 'No se pudo comprobar tu jornada de hoy. Intenta de nuevo.' }; }
  var motivo;
  try { motivo = almMotivoNoPuede_(id, emp, regs, hoy, p); }
  catch (e) { return { ok: false, error: 'No se pudo validar tu almuerzo. Intenta de nuevo.' }; }
  if (motivo) return { ok: false, bloqueado: true, error: motivo };
  var motivoHora = almMotivoHorario_(almConfigSistema_(), Utilities.formatDate(new Date(), 'America/Guayaquil', 'HH:mm'));
  if (motivoHora) return { ok: false, bloqueado: true, error: motivoHora };

  var entradas = regs.filter(function (r) { return ALM_TIPOS_ENTRADA.indexOf(String(r.f.tipo || '').toUpperCase()) !== -1; })
    .sort(function (a, b) { return String((a.crudo.timestamp || {}).timestampValue || '').localeCompare(String((b.crudo.timestamp || {}).timestampValue || '')); });
  var destino = entradas[0] || regs[0];
  var base = notifBaseFirestore_() + '/registros/';
  if (destino) {
    var r = fetchFirestore_(base + encodeURIComponent(destino.id) + '?updateMask.fieldPaths=almuerzo',
      { method: 'patch', contentType: 'application/json', payload: JSON.stringify({ fields: { almuerzo: { stringValue: opcion } } }) });
    if (r.getResponseCode() !== 200) return { ok: false, error: 'No se pudo guardar tu almuerzo. Intenta de nuevo.' };
    return { ok: true, almuerzo: opcion };
  }
  var cargo = String(emp.cargo || '').trim().toUpperCase();
  if (['SOLO ALMUERZO', 'SOLO_ALMUERZO', 'SIN ASISTENCIA'].indexOf(cargo) !== -1) {
    var ahora = new Date();
    var idDoc = id + '_SOLO_ALMUERZO_' + hoy + '_' + Utilities.formatDate(ahora, 'America/Guayaquil', 'HHmmss');
    var c = fetchFirestore_(base + encodeURIComponent(idDoc), { method: 'patch', contentType: 'application/json', payload: JSON.stringify({ fields: {
      empleadoId: { stringValue: id }, nombre: { stringValue: String(emp.nombre || 'Desconocido') }, fecha: { stringValue: hoy },
      tipo: { stringValue: 'SOLO_ALMUERZO' }, almuerzo: { stringValue: opcion }, modo: { stringValue: 'OFICINA' }, horasExtra: { stringValue: 'NO' },
      timestamp: { timestampValue: ahora.toISOString() } } }) });
    if (c.getResponseCode() !== 200) return { ok: false, error: 'No se pudo guardar tu almuerzo. Intenta de nuevo.' };
    return { ok: true, almuerzo: opcion };
  }
  // Todavía no marcó entrada: la elección viaja con la ENTRADA (la app la envía al registrar)
  return { ok: true, almuerzo: opcion, sinRegistro: true };
}
