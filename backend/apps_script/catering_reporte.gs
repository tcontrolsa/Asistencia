/**
 * TCONTROL · Catering: invitados de hoy y detalle de almuerzos por fechas
 *
 * La página de Catering no puede leer las solicitudes de invitados (llevan teléfonos) ni el historial archivado
 * en las hojas. Este script le entrega solo lo necesario: fecha, tipo, nombre, área o empresa, quién invita,
 * cantidad y hora de entrega. Sin teléfonos, observaciones ni códigos de ticket.
 *
 * Acción (solo POST, por doPost en api_completa.gs):
 *   reporteAlmuerzos { idToken, desde: 'aaaa-mm-dd', hasta: 'aaaa-mm-dd' }  → { ok, filas: [...] }
 *   Exige sesión de Firebase con rol catering, supervisor, admin o master. Máximo 31 días.
 *
 * Fuentes: registros y solicitudes_invitados (Firestore, días recientes), hojas REGISTROS y ALMUERZOS_EXTRA
 * (días archivados) y consumo_almuerzos (entregas). Cuenta igual que el aviso diario: sin cancelados,
 * sin refrigerios y sin fichas del área PRUEBAS.
 */

var CAT_ROLES = ['catering', 'supervisor', 'admin', 'master'];

function reporteAlmuerzos(p) {
  try {
    if (CAT_ROLES.indexOf(rolDeTokenCatering_(p && p.idToken)) === -1) {
      return { ok: false, sinSesion: true, error: 'Tu sesión venció. Sal y vuelve a entrar.' };
    }
    var desde = String(p.desde || ''), hasta = String(p.hasta || '');
    var fecha = /^\d{4}-\d{2}-\d{2}$/;
    if (!fecha.test(desde) || !fecha.test(hasta) || desde > hasta) return { ok: false, error: 'Fechas no válidas.' };
    if ((new Date(hasta) - new Date(desde)) / 86400000 > 31) return { ok: false, error: 'Máximo un mes por consulta.' };
    return { ok: true, filas: filasAlmuerzos_(desde, hasta) };
  } catch (e) {
    Logger.log('reporteAlmuerzos: ' + (e && e.message || e));
    return { ok: false, error: 'No se pudo armar el detalle. Intenta de nuevo.' };
  }
}

// accounts:lookup comprueba que el token es auténtico y vigente; recién entonces se lee su rol
function rolDeTokenCatering_(idToken) {
  if (!uidDeTokenFirebase_(idToken)) return '';
  var cuerpo = String(idToken).split('.')[1] || '';
  while (cuerpo.length % 4) cuerpo += '=';
  var claims = JSON.parse(Utilities.newBlob(Utilities.base64DecodeWebSafe(cuerpo)).getDataAsString('UTF-8'));
  return String(claims.rol || '');
}

function filasAlmuerzos_(desde, hasta) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var tz = ss.getSpreadsheetTimeZone() || 'America/Guayaquil';
  var dia = function (v) { return v instanceof Date ? Utilities.formatDate(v, tz, 'yyyy-MM-dd') : archAutoDia_(v, ''); };
  var enRango = function (d) { return d && d >= desde && d <= hasta; };

  var fichas = {};
  listarEmpleadosFirestore_().forEach(function (e) { fichas[String(e.id)] = e; });

  // Personas: primero Firestore (lo reciente) y luego la hoja (lo archivado); una vez por persona y día
  var personas = {};
  var sumarPersona = function (f, id, nombre, tipo, almuerzo) {
    id = String(id || '').trim();
    tipo = String(tipo || '').toUpperCase().trim();
    var a = String(almuerzo || '').toUpperCase().trim();
    if (!id || !enRango(f) || (tipo !== 'ENTRADA' && tipo !== 'SOLO_ALMUERZO') || (a !== 'SI' && a !== 'SÍ')) return;
    var e = fichas[id] || {};
    var area = String(e.area || '').trim();
    if (area.toUpperCase() === 'PRUEBAS' || personas[f + '|' + id]) return;
    personas[f + '|' + id] = {
      f: f, id: id, n: String(e.nombre || nombre || ''), a: area, an: '', c: 1,
      t: String(e.tipo_personal || '').toUpperCase() === 'EXTERNO' ? 'Servicios externos' : 'Personal'
    };
  };

  consultaRangoCatering_('registros', desde, hasta).forEach(function (r) {
    sumarPersona(r.data.fecha, r.data.empleadoId, r.data.nombre, r.data.tipo, r.data.almuerzo);
  });
  // La hoja solo hace falta para días que ya pudieron salir de Firestore (antes de ayer)
  var hoja = ss.getSheetByName('REGISTROS');
  if (hoja && hoja.getLastRow() > 1 && desde < archAutoLimite_(new Date(), 1)) {
    hoja.getRange(2, 1, hoja.getLastRow() - 1, 5).getValues().forEach(function (r) {
      sumarPersona(dia(r[0]), r[1], r[2], r[3], r[4]);
    });
  }

  // Invitados y almuerzos extra
  var sinComida = function (t) { return /REFRIGERIO|SANDUCHE|GALLETA/.test(String(t || '').toUpperCase()); };
  var clave = function (f, nombre, empresa, cant) { return [f, String(nombre).toLowerCase(), String(empresa).toLowerCase(), cant].join('|'); };
  var invitados = [], yaContados = {};
  consultaRangoCatering_('solicitudes_invitados', desde, hasta).forEach(function (s) {
    var d = s.data;
    var cant = parseInt(d.cantidad, 10) || 1;
    var nombre = d.invitado || 'Invitado';
    // La misma solicitud puede estar ya copiada en la hoja: se anota para no repetirla
    var k = clave(d.fecha, nombre + (d.empleadoNombre ? ' (Inv. de ' + d.empleadoNombre + ')' : ''), d.empresa || '', cant);
    yaContados[k] = (yaContados[k] || 0) + 1;
    if (String(d.estado || '').toUpperCase() === 'CANCELADO' || sinComida(d.subtipo || d.tipoSolicitud)) return;
    invitados.push({ f: d.fecha, id: s.id, t: 'Invitado', n: nombre, a: d.empresa || '', an: d.empleadoNombre || '', c: cant });
  });
  var extras = ss.getSheetByName(HOJA_ALMUERZOS_EXTRA);
  if (extras && extras.getLastRow() > 1) {
    extras.getRange(2, 1, extras.getLastRow() - 1, 5).getValues().forEach(function (r, i) {
      var f = dia(r[0]), cant = parseInt(r[4], 10) || 0;
      if (!enRango(f) || cant < 1) return;
      var nombre = String(r[1] || 'Invitado').trim(), empresa = String(r[2] || '').trim();
      var k = clave(f, nombre, empresa, cant);
      if (yaContados[k] > 0) { yaContados[k]--; return; }
      if (sinComida(r[3])) return;
      var m = nombre.match(/^(.*?)\s*\(Inv\. de (.*)\)$/);
      invitados.push({ f: f, id: 'hoja_' + (i + 2), t: 'Invitado', n: m ? m[1] : nombre, a: empresa, an: m ? m[2] : '', c: cant });
    });
  }

  var entregas = {};
  consultaRangoCatering_('consumo_almuerzos', desde, hasta).forEach(function (c) {
    entregas[c.data.fecha + '|' + c.data.empleadoId] = String(c.data.hora || 'SI');
  });

  var filas = Object.keys(personas).map(function (k) { return personas[k]; }).concat(invitados);
  filas.forEach(function (x) { x.e = entregas[x.f + '|' + x.id] || ''; });
  filas.sort(function (x, y) { return x.f.localeCompare(y.f) || x.t.localeCompare(y.t) || x.n.localeCompare(y.n); });
  return filas;
}

function consultaRangoCatering_(coleccion, desde, hasta) {
  var filtro = function (op, v) { return { fieldFilter: { field: { fieldPath: 'fecha' }, op: op, value: { stringValue: v } } }; };
  var res = fetchFirestore_(notifBaseFirestore_() + ':runQuery', {
    method: 'post', contentType: 'application/json', muteHttpExceptions: true,
    payload: JSON.stringify({ structuredQuery: {
      from: [{ collectionId: coleccion }],
      where: { compositeFilter: { op: 'AND', filters: [filtro('GREATER_THAN_OR_EQUAL', desde), filtro('LESS_THAN_OR_EQUAL', hasta)] } }
    } })
  });
  if (res.getResponseCode() !== 200) throw new Error(coleccion + ': ' + res.getContentText().slice(0, 150));
  return JSON.parse(res.getContentText()).filter(function (r) { return r.document; })
    .map(function (r) { return { id: r.document.name.split('/').pop(), data: camposFirestore_(r.document.fields || {}) }; });
}
