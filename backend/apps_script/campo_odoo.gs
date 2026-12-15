/**
 * TCONTROL · Campo: sincronización automática con Odoo (proyectos de campo y su personal)
 *
 * Cada hora lee de Odoo (SOLO LECTURA, JSON-RPC) las órdenes de servicio / movilizaciones que están en curso o empiezan
 * en los próximos 30 días y mantiene en Firestore (colección campo_proyectos, la de la pestaña «Campo» del Supervisor)
 * una tarjeta por servicio con su cuadrilla:
 *   · Servicio nuevo con personal que tenga ficha → crea el proyecto, SIN encargado («por designar») y avisa a TTHH
 *     (campana + WhatsApp, datos mínimos). TTHH lo designa desde el panel y a esa persona se le avisa.
 *   · Servicio ya cargado → actualiza nombre, lugar, fechas y cuadrilla SOLO si cambiaron en Odoo (tres vías: se
 *     compara con lo último que dio Odoo, así lo que TTHH edita a mano se conserva mientras Odoo no lo cambie).
 *     Quien TTHH añadió a mano a la cuadrilla se conserva; quien Odoo quitó, se quita.
 *   · Servicio cerrado/cancelado en Odoo o con la fecha «hasta» vencida → el proyecto pasa a CERRADO (nunca se reabre).
 *   · Cambios en la cuadrilla de un proyecto con encargado → aviso por campana al encargado.
 *
 * Personal de un servicio = requerimientos de tipo «personal» (recursos asignados). Además, si la NOTA del servicio
 * nombra a alguien (p. ej. «Personal de Ingeniería asignado, Jhonny Pumalema y Bladimir Aimara») y esa persona tiene
 * ficha (al menos un apellido y un nombre que coincidan), se añade y queda marcada «por nota» (por_nota_ids).
 * También cuentan los nombres escritos en la DESCRIPCIÓN del requerimiento de personal (x_studio_descripcion_solicitada,
 * x_studio_nota_solicitud y x_studio_notas_asignacion) cuando el requerimiento está «asignado»: p. ej. «1 Ingeniero (Mick
 * Valencia) / 1 Técnico (Pedro Andrade)» aunque en «Recursos asignados» solo esté uno. Cada línea aporta su cargo: la que
 * dice «Ingeniero» marca a quien nombra como ingeniero. Quedan como «por nota».
 * SOLO HOSPEDAJE: quien se nombra únicamente en el requerimiento de HOSPEDAJE asignado (p. ej. la lista de la reserva del hotel)
 * y tiene ficha, también entra a la cuadrilla y queda en solo_hospedaje_ids («solo hospedaje» en el panel). Es un respaldo para
 * cuando Odoo no refleja a esa persona en el requerimiento de personal: se avisa UNA vez por persona y servicio a TTHH
 * (campana + WhatsApp, solo_hospedaje_avisados) para que la incluyan en el requerimiento de personal de la OS en Odoo. Cuando
 * lo hagan, deja de ser «solo hospedaje» sola.
 * Quien no tiene ficha se anota en sin_ficha (no entra a la cuadrilla: va por ID de empleado).
 *
 * Tipo de cada persona (casco en el panel): el rol «Ingeniero» del requerimiento de Odoo, o estar nombrado en una nota
 * que habla de ingeniería, la marca como ingeniero en tipos[id] (el resto son operadores). tipos_odoo guarda lo último que
 * dijo Odoo: solo se añade a tipos lo que Odoo marca NUEVO y solo se quita lo que Odoo dejó de marcar, así lo que TTHH
 * cambia a mano en el editor se respeta.
 *
 * Datos que escribe en cada proyecto: odoo_mov_id, ov, os, cliente, estado_odoo, notas_odoo, cuadrilla_odoo_ids,
 * por_nota_ids, sin_ficha, odoo_nombre/odoo_lugar/odoo_desde/odoo_hasta (último valor de Odoo, para la comparación),
 * origen = 'odoo', odoo_sync_en. Y configuracion/campo_odoo { ultima_ejecucion, resumen, errores } con el estado.
 *
 * Propiedades del script (Configuración del proyecto → Propiedades del script): ODOO_URL (https://…odoo.com),
 * ODOO_DB, ODOO_USER, ODOO_API_KEY. Conviene un usuario de Odoo de solo lectura. La clave NUNCA se escribe en el
 * código ni en el registro de ejecución.
 *
 * Usa: fetchFirestore_ (firestore_servidor.gs), notifBaseFirestore_, valorFirestore_, crearNotificacion_, whatsappA_,
 *      nombreCorto_ (notificaciones.gs), valorAvisoAlm_ (aviso_almuerzos.gs), listarEmpleadosFirestore_,
 *      destinatariosTthhPermisos_ (permisos_escalado.gs), EVAL_PROYECTO_FIRESTORE / EVAL_API_KEY_FIREBASE.
 *
 * Desde el editor (▶):
 *   probarOdooCampo()         comprueba la conexión con Odoo (sin mostrar credenciales)
 *   simularCampoOdoo()        NO cambia nada: muestra qué crearía/actualizaría/cerraría ahora
 *   sincronizarCampoOdoo()    aplica los cambios (lo que ejecuta el activador)
 *   instalarCampoOdoo()       activador cada hora
 */

var CO_COL = 'campo_proyectos';
var CO_CFG = 'configuracion/campo_odoo';
var CO_ZONA = 'America/Guayaquil';
var CO_DIAS_ADELANTE = 30;           // los servicios que empiezan en los próximos 30 días ya tienen su tarjeta
var CO_CTX = { lang: 'es_EC', active_test: false };
var CO_MODELO_MOV = 'x_os_movilizacion';
var CO_MODELO_REQ = 'x_os_mov_requerimiento';
var CO_MODELO_OS = 'x_orden_servicio';
var CO_CERRADOS_ODOO = ['cerrada', 'cancelada'];
var CO_ESPERA_AVISO_MIN = 45;         // una asignación nueva debe verse igual en dos pasadas (≈1 h) antes de dar el permiso y avisar: Odoo se corrige a menudo
var CO_DIAS_ANTES_PERMISO = 1;        // el permiso de campo empieza 1 día antes del proyecto (viaje de la víspera)

// ================================================================ Odoo (JSON-RPC, solo lectura)
function odooCfgCampo_() {
  var p = PropertiesService.getScriptProperties();
  var c = { url: String(p.getProperty('ODOO_URL') || '').replace(/\/+$/, ''), db: p.getProperty('ODOO_DB'), user: p.getProperty('ODOO_USER'), key: p.getProperty('ODOO_API_KEY') };
  if (!c.url || !c.db || !c.user || !c.key) throw new Error('Faltan propiedades del script: ODOO_URL, ODOO_DB, ODOO_USER y/o ODOO_API_KEY');
  return c;
}

function odooRpcCampo_(servicio, metodo, args) {
  var cfg = odooCfgCampo_();
  var res = UrlFetchApp.fetch(cfg.url + '/jsonrpc', {
    method: 'post', contentType: 'application/json', muteHttpExceptions: true,
    payload: JSON.stringify({ jsonrpc: '2.0', method: 'call', params: { service: servicio, method: metodo, args: args }, id: 1 })
  });
  if (res.getResponseCode() !== 200) throw new Error('Odoo respondió HTTP ' + res.getResponseCode());
  var d = JSON.parse(res.getContentText());
  if (d.error) throw new Error('Odoo: ' + String((d.error.data && d.error.data.message) || d.error.message || 'error').slice(0, 200));
  return d.result;
}

function odooUidCampo_() {
  var cache = CacheService.getScriptCache();
  var g = cache.get('odoo_uid_campo');
  if (g) return Number(g);
  var cfg = odooCfgCampo_();
  var uid = odooRpcCampo_('common', 'authenticate', [cfg.db, cfg.user, cfg.key, {}]);
  if (!uid) throw new Error('Odoo rechazó la autenticación (revisa ODOO_DB, ODOO_USER y ODOO_API_KEY)');
  cache.put('odoo_uid_campo', String(uid), 6 * 3600);
  return Number(uid);
}

function odooEjecutarCampo_(modelo, metodo, args, kw) {
  var cfg = odooCfgCampo_();
  return odooRpcCampo_('object', 'execute_kw', [cfg.db, odooUidCampo_(), cfg.key, modelo, metodo, args, kw || {}]);
}
function odooBuscarCampo_(modelo, dominio, campos) {
  return odooEjecutarCampo_(modelo, 'search_read', [dominio], { fields: campos, context: CO_CTX, order: 'id' });
}
function odooLeerCampo_(modelo, ids, campos) {
  var out = [];
  for (var i = 0; i < ids.length; i += 150) {
    out = out.concat(odooEjecutarCampo_(modelo, 'read', [ids.slice(i, i + 150)], { fields: campos, context: CO_CTX }));
  }
  return out;
}

// Servicios (movilizaciones) en curso o próximos, más los ya seguidos que siguen abiertos, con su personal, OS, OV y cliente
function leerServiciosOdooCampo_(hoy, idsSeguimiento) {
  var hasta = sumarDiasCampo_(hoy, CO_DIAS_ADELANTE);
  var campos = ['x_name', 'x_studio_os_id', 'x_studio_ubicacion', 'x_studio_estado', 'x_studio_fecha_inicio', 'x_studio_fecha_fin', 'x_studio_notas'];
  var movs = odooBuscarCampo_(CO_MODELO_MOV, [['x_studio_fecha_fin', '>=', hoy], ['x_studio_fecha_inicio', '<=', hasta]], campos);
  var vistos = {};
  movs.forEach(function (m) { vistos[m.id] = true; });
  var faltan = (idsSeguimiento || []).filter(function (id) { return !vistos[id]; });
  if (faltan.length) movs = movs.concat(odooLeerCampo_(CO_MODELO_MOV, faltan, campos));
  if (!movs.length) return [];

  var movIds = movs.map(function (m) { return m.id; });
  var reqs = odooBuscarCampo_(CO_MODELO_REQ, [['x_studio_movilizacion_id', 'in', movIds], ['x_studio_tipo', 'in', ['personal', 'hospedaje']]],
    ['x_studio_movilizacion_id', 'x_studio_tipo', 'x_studio_resource_ids', 'x_studio_role_id', 'x_studio_estado_req',
     'x_studio_descripcion_solicitada', 'x_studio_nota_solicitud', 'x_studio_notas_asignacion']);
  var resIds = {}, osIds = {};
  reqs.forEach(function (r) { (r.x_studio_resource_ids || []).forEach(function (i) { resIds[i] = true; }); });
  movs.forEach(function (m) { if (m.x_studio_os_id) osIds[m.x_studio_os_id[0]] = true; });
  var recursos = {}, ordenes = {};
  var rid = Object.keys(resIds).map(Number);
  if (rid.length) odooLeerCampo_('resource.resource', rid, ['name']).forEach(function (r) { recursos[r.id] = String(r.name || '').replace(/\s+/g, ' ').trim(); });
  var oid = Object.keys(osIds).map(Number);
  if (oid.length) odooLeerCampo_(CO_MODELO_OS, oid, ['display_name', 'x_orden_de_venta_relacionada', 'x_partner_id']).forEach(function (o) { ordenes[o.id] = o; });

  return movs.map(function (m) {
    var os = m.x_studio_os_id ? ordenes[m.x_studio_os_id[0]] : null;
    var personas = [], lineasReq = [], lineasHosp = [];
    reqs.forEach(function (r) {
      if (!r.x_studio_movilizacion_id || r.x_studio_movilizacion_id[0] !== m.id) return;
      var esHosp = r.x_studio_tipo === 'hospedaje';
      if (r.x_studio_estado_req === 'asignado') {
        [r.x_studio_descripcion_solicitada, r.x_studio_nota_solicitud, r.x_studio_notas_asignacion].forEach(function (t) {
          String(t || '').split(/[\n;]+/).forEach(function (l) { l = l.trim(); if (l) (esHosp ? lineasHosp : lineasReq).push(l); });
        });
      }
      if (esHosp) return;   // el hospedaje solo aporta nombres de sus textos, no recursos
      (r.x_studio_resource_ids || []).forEach(function (i) { if (recursos[i]) personas.push({ nombre: recursos[i], rol: r.x_studio_role_id ? r.x_studio_role_id[1] : '' }); });
    });
    return {
      movId: m.id, os: os ? os.display_name : (m.x_studio_os_id ? m.x_studio_os_id[1] : ''), nombreServicio: String(m.x_name || '').replace(/\s+/g, ' ').trim(),
      ubicacion: String(m.x_studio_ubicacion || '').trim(), estadoOdoo: m.x_studio_estado || '', desde: m.x_studio_fecha_inicio || '', hasta: m.x_studio_fecha_fin || '',
      notas: String(m.x_studio_notas || '').trim(),
      ov: os && os.x_orden_de_venta_relacionada ? os.x_orden_de_venta_relacionada[1] : '', cliente: os && os.x_partner_id ? os.x_partner_id[1] : '',
      personas: personas, lineasReq: lineasReq, lineasHosp: lineasHosp
    };
  });
}

// ================================================================ cruce de nombres con las fichas (funciones puras)
function tokensCampo_(s) {
  return String(s || '').toUpperCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^A-Z ]/g, ' ').split(/\s+/).filter(function (t) { return t.length > 0; });
}
// distancia ≤ 1 (una letra de más, de menos, distinta o dos juntas cambiadas de lugar: JHONNY ≈ JOHNNY)
function casiIgualCampo_(a, b) {
  if (a === b) return true;
  var la = a.length, lb = b.length;
  if (Math.abs(la - lb) > 1) return false;
  var i = 0;
  while (i < la && i < lb && a.charAt(i) === b.charAt(i)) i++;
  if (la === lb) {
    if (a.substr(i + 1) === b.substr(i + 1)) return true;
    return a.charAt(i) === b.charAt(i + 1) && a.charAt(i + 1) === b.charAt(i) && a.substr(i + 2) === b.substr(i + 2);
  }
  return la > lb ? a.substr(i + 1) === b.substr(i) : b.substr(i + 1) === a.substr(i);
}
function mismoTokenCampo_(a, b) { return a === b || (a.length >= 5 && b.length >= 5 && casiIgualCampo_(a, b)); }

// Ficha que corresponde a un nombre de Odoo (APELLIDOS NOMBRES). null si no hay una clara y única
function buscarFichaCampo_(nombre, fichas) {
  var t = tokensCampo_(nombre);
  if (!t.length) return null;
  var mejor = null, segundo = 0;
  fichas.forEach(function (f) {
    var u = f._tokens || (f._tokens = tokensCampo_(f.nombre));
    var ok = 0;
    t.forEach(function (a) { if (u.some(function (b) { return mismoTokenCampo_(a, b); })) ok++; });
    var score = ok / Math.max(t.length, u.length);
    if (ok >= 2 && score >= 0.75) {
      if (!mejor || score > mejor.score) { segundo = mejor ? mejor.score : segundo; mejor = { ficha: f, score: score }; }
      else if (score > segundo) segundo = score;
    }
  });
  return mejor && mejor.score > segundo ? mejor.ficha : null;
}

// Personas nombradas en un texto libre (nota del servicio): al menos un apellido (1.º o 2.º término) y un nombre
function fichasEnTextoCampo_(texto, fichas) {
  var n = tokensCampo_(texto);
  if (!n.length) return [];
  return fichas.filter(function (f) {
    var u = f._tokens || (f._tokens = tokensCampo_(f.nombre));
    if (u.length < 2) return false;
    // ficha de solo dos términos (p. ej. «GUAMAN KEVIN», personal externo con el nombre como consta en una lista): deben estar los dos
    if (u.length === 2) return u.every(function (t) { return t.length >= 3 && n.some(function (x) { return mismoTokenCampo_(t, x); }); });
    var apellido = false, nombre = false, total = 0;
    u.forEach(function (t, i) {
      if (t.length < 3) return;
      if (n.some(function (x) { return mismoTokenCampo_(t, x); })) { total++; if (i < 2) apellido = true; else nombre = true; }
    });
    return total >= 2 && apellido && nombre;
  });
}

// ================================================================ planificación (funciones puras)
function sumarDiasCampo_(fecha, dias) {
  var d = new Date(fecha + 'T12:00:00Z');
  d.setUTCDate(d.getUTCDate() + dias);
  return d.toISOString().slice(0, 10);
}
function unicosCampo_(lista) {
  var v = {}, out = [];
  lista.forEach(function (x) { if (!v[x]) { v[x] = true; out.push(x); } });
  return out;
}
function igualCampo_(a, b) { return JSON.stringify(a === undefined ? null : a) === JSON.stringify(b === undefined ? null : b); }

/**
 * Qué hacer con un servicio de Odoo.
 *   doc = el proyecto que ya existe en Firestore (o null).  contexto = { hoy, fichas: [{id, nombre}] }
 * Devuelve { accion: 'crear'|'actualizar'|'nada'|'omitir', motivo, campos, resumen:{agregados, quitados}, sinFicha, porNota }
 * `campos` solo trae lo que hay que escribir (todo, si se crea).
 */
function planificarServicioCampo_(svc, doc, contexto) {
  var fichas = contexto.fichas, hoy = contexto.hoy;
  var porId = {};
  fichas.forEach(function (f) { porId[f.id] = f; });

  var odooIds = [], sinFicha = [];
  svc.personas.forEach(function (p) {
    var f = buscarFichaCampo_(p.nombre, fichas);
    if (f) odooIds.push(f.id); else sinFicha.push(p.nombre);
  });
  odooIds = unicosCampo_(odooIds);
  var porNota = fichasEnTextoCampo_(svc.notas, fichas).map(function (f) { return f.id; }).filter(function (id) { return odooIds.indexOf(id) < 0; });
  var deNota = porNota.slice();   // los de la nota del servicio (los de las líneas de requerimiento llevan su propio cargo)
  // nombres en la descripción de los requerimientos asignados: cuentan aunque el recurso no esté enlazado en Odoo
  var ingLinea = [];
  (svc.lineasReq || []).forEach(function (l) {
    fichasEnTextoCampo_(l, fichas).forEach(function (f) {
      if (odooIds.indexOf(f.id) < 0 && porNota.indexOf(f.id) < 0) porNota.push(f.id);
      if (/ingenier/i.test(l)) ingLinea.push(f.id);
    });
  });
  // nombres que constan SOLO en el hospedaje asignado (reserva de hotel): entran a la cuadrilla y se avisa a TTHH para que los incluyan en Odoo
  var soloHosp = [];
  (svc.lineasHosp || []).forEach(function (l) {
    fichasEnTextoCampo_(l, fichas).forEach(function (f) {
      if (odooIds.indexOf(f.id) < 0 && porNota.indexOf(f.id) < 0 && soloHosp.indexOf(f.id) < 0) soloHosp.push(f.id);
    });
  });
  soloHosp.sort();
  var odooTodos = odooIds.concat(porNota).concat(soloHosp);
  // listas guardadas siempre ordenadas: si Odoo cambia el orden de las personas no se escribe nada
  var odooOrden = odooTodos.slice().sort(), porNotaOrden = porNota.slice().sort();
  // ingenieros según Odoo: rol «Ingeniero» en el requerimiento, o nombrados en una nota que habla de ingeniería
  var ingOdoo = [];
  svc.personas.forEach(function (p) { if (/ingenier/i.test(p.rol || '')) { var f = buscarFichaCampo_(p.nombre, fichas); if (f) ingOdoo.push(f.id); } });
  if (/ingenier/i.test(svc.notas || '')) deNota.forEach(function (id) { ingOdoo.push(id); });
  ingLinea.forEach(function (id) { ingOdoo.push(id); });
  ingOdoo = unicosCampo_(ingOdoo).sort();
  sinFicha = unicosCampo_(sinFicha).sort();

  // El fin efectivo es el mayor entre el de Odoo y el del proyecto (el encargado o TTHH pueden ampliarlo): si no, se cerraría de nuevo cada hora
  var finEfectivo = svc.hasta; if (doc && doc.hasta && String(doc.hasta) > String(finEfectivo || '')) finEfectivo = String(doc.hasta);
  var cerrado = CO_CERRADOS_ODOO.indexOf(svc.estadoOdoo) >= 0 || (finEfectivo && finEfectivo < hoy);
  var nombre = (svc.os ? svc.os + ' · ' : '') + svc.nombreServicio;
  var lugar = [svc.ubicacion, svc.cliente, svc.ov].filter(function (x) { return x; }).join(' · ');
  var plan = { accion: 'nada', motivo: '', campos: {}, resumen: { agregados: [], quitados: [] }, sinFicha: sinFicha, porNota: porNota, soloHospedaje: soloHosp };

  if (!doc) {
    if (svc.estadoOdoo === 'borrador' || svc.estadoOdoo === 'cancelada') { plan.accion = 'omitir'; plan.motivo = 'estado ' + svc.estadoOdoo; return plan; }
    if (cerrado) { plan.accion = 'omitir'; plan.motivo = 'ya terminó'; return plan; }
    if (!svc.desde || !svc.hasta) { plan.accion = 'omitir'; plan.motivo = 'sin fechas'; return plan; }
    if (!odooTodos.length) { plan.accion = 'omitir'; plan.motivo = sinFicha.length ? 'su personal no tiene ficha (' + sinFicha.join(', ') + ')' : 'sin personal asignado'; return plan; }
    plan.accion = 'crear';
    plan.campos = {
      nombre: nombre, lugar: lugar, desde: svc.desde, hasta: svc.hasta, estado: 'ACTIVO',
      encargado_id: '', encargado_nombre: '',
      cuadrilla: odooTodos.map(function (id) { return { id: id, nombre: porId[id].nombre }; }), cuadrilla_ids: odooTodos,
      cuadrilla_odoo_ids: odooOrden, por_nota_ids: porNotaOrden, solo_hospedaje_ids: soloHosp, sin_ficha: sinFicha,
      tipos: ingOdoo.reduce(function (o, id) { o[id] = 'ingeniero'; return o; }, {}), tipos_odoo: ingOdoo,
      odoo_mov_id: svc.movId, ov: svc.ov, os: svc.os, cliente: svc.cliente, estado_odoo: svc.estadoOdoo, notas_odoo: svc.notas, origen: 'odoo',
      odoo_nombre: nombre, odoo_lugar: lugar, odoo_desde: svc.desde, odoo_hasta: svc.hasta,
      creado_por: 'odoo_sync', creado_en: new Date().toISOString()
    };
    plan.resumen.agregados = odooTodos.slice();
    return plan;
  }

  // ---- proyecto existente: tres vías
  var c = {};
  var cambiar = function (clave, valor) { if (!igualCampo_(doc[clave], valor)) c[clave] = valor; };
  [['nombre', nombre, 'odoo_nombre'], ['lugar', lugar, 'odoo_lugar'], ['desde', svc.desde, 'odoo_desde'], ['hasta', svc.hasta, 'odoo_hasta']].forEach(function (x) {
    var campo = x[0], valorOdoo = x[1], sombra = x[2];
    if (!valorOdoo) return;
    if (doc[sombra] === undefined) { c[sombra] = valorOdoo; return; }            // primera vez: se adopta sin pisar lo que hay
    if (doc[sombra] !== valorOdoo) { c[campo] = valorOdoo; c[sombra] = valorOdoo; }  // Odoo cambió: manda Odoo
  });

  var previoOdoo = doc.cuadrilla_odoo_ids || [];
  var actuales = doc.cuadrilla_ids || [];
  var manuales = actuales.filter(function (id) { return previoOdoo.indexOf(id) < 0; });
  var nuevos = unicosCampo_(odooTodos.concat(manuales));
  // se conserva el orden de la cuadrilla actual y se agregan al final los nuevos
  var ordenados = actuales.filter(function (id) { return nuevos.indexOf(id) >= 0; }).concat(nuevos.filter(function (id) { return actuales.indexOf(id) < 0; }));
  plan.resumen.agregados = ordenados.filter(function (id) { return actuales.indexOf(id) < 0; });
  plan.resumen.quitados = actuales.filter(function (id) { return ordenados.indexOf(id) < 0; });
  var nombres = {};
  (doc.cuadrilla || []).forEach(function (x) { nombres[x.id] = x.nombre; });
  if (!igualCampo_(actuales, ordenados)) {
    c.cuadrilla = ordenados.map(function (id) { return { id: id, nombre: (porId[id] && porId[id].nombre) || nombres[id] || id }; });
    c.cuadrilla_ids = ordenados;
  }
  cambiar('cuadrilla_odoo_ids', odooOrden);
  cambiar('por_nota_ids', porNotaOrden);
  cambiar('solo_hospedaje_ids', soloHosp);
  var prevIng = doc.tipos_odoo;                  // undefined: aún no se guardaba lo que dice Odoo (primera vez)
  if (prevIng === undefined) {
    c.tipos_odoo = ingOdoo;                       // se adopta sin tocar los tipos que ya hay
  } else {
    var tipos = {}, hay = false;
    Object.keys(doc.tipos || {}).forEach(function (k) { tipos[k] = doc.tipos[k]; });
    ingOdoo.forEach(function (id) { if (prevIng.indexOf(id) < 0 && tipos[id] !== 'ingeniero') { tipos[id] = 'ingeniero'; hay = true; } });
    prevIng.forEach(function (id) { if (ingOdoo.indexOf(id) < 0 && tipos[id] === 'ingeniero') { delete tipos[id]; hay = true; } });
    if (hay) c.tipos = tipos;
    if (!igualCampo_(prevIng, ingOdoo)) c.tipos_odoo = ingOdoo;
  }
  cambiar('sin_ficha', sinFicha);
  cambiar('estado_odoo', svc.estadoOdoo);
  cambiar('notas_odoo', svc.notas);
  cambiar('ov', svc.ov); cambiar('os', svc.os); cambiar('cliente', svc.cliente);
  if (doc.odoo_mov_id !== svc.movId) c.odoo_mov_id = svc.movId;
  if (doc.origen !== 'odoo') c.origen = 'odoo';
  // cierra, nunca reabre
  if (cerrado && doc.estado !== 'CERRADO') c.estado = 'CERRADO';

  if (Object.keys(c).length) {
    // si lo único que cambió es la «sombra» o datos informativos no hace falta avisar; igual se guarda
    plan.accion = 'actualizar';
    c.odoo_sync_en = new Date().toISOString();
    plan.campos = c;
  }
  return plan;
}

// ================================================================ Firestore
function listarProyectosCampo_() {
  var lista = [], token = '';
  do {
    var url = notifBaseFirestore_() + '/' + CO_COL + '?pageSize=300&key=' + EVAL_API_KEY_FIREBASE + (token ? '&pageToken=' + encodeURIComponent(token) : '');
    var res = fetchFirestore_(url, { muteHttpExceptions: true });
    if (res.getResponseCode() !== 200) throw new Error('No se pudo leer ' + CO_COL + ': ' + res.getContentText().slice(0, 200));
    var d = JSON.parse(res.getContentText());
    (d.documents || []).forEach(function (doc) {
      var p = valorAvisoAlm_({ mapValue: { fields: doc.fields || {} } }) || {};
      p.id = doc.name.split('/').pop();
      p._nombreDoc = doc.name;
      p._updateTime = doc.updateTime;
      lista.push(p);
    });
    token = d.nextPageToken || '';
  } while (token);
  return lista;
}

function nombreDocCampo_(id) {
  return 'projects/' + EVAL_PROYECTO_FIRESTORE + '/databases/(default)/documents/' + CO_COL + '/' + id;
}

// Crea (doc nulo: solo si no existe), actualiza campos concretos solo si nadie lo tocó desde que se leyó (doc con
// _updateTime) o, con `siExiste`, actualiza campos sueltos de un documento que ya existe sin más condición
function escribirProyectoCampo_(id, campos, doc, siExiste) {
  var fields = {};
  Object.keys(campos).forEach(function (k) { fields[k] = valorFirestore_(campos[k]); });
  var condicion = siExiste ? { exists: true } : (doc ? { updateTime: doc._updateTime } : { exists: false });
  var write = { update: { name: nombreDocCampo_(id), fields: fields }, updateMask: { fieldPaths: Object.keys(campos) }, currentDocument: condicion };
  var res = fetchFirestore_(notifBaseFirestore_().replace(/\/documents$/, '/documents:commit') + '?key=' + EVAL_API_KEY_FIREBASE, {
    method: 'post', contentType: 'application/json', muteHttpExceptions: true, payload: JSON.stringify({ writes: [write] })
  });
  if (res.getResponseCode() !== 200) { Logger.log('Proyecto ' + id + ' no escrito (' + res.getResponseCode() + '): ' + res.getContentText().slice(0, 200)); return false; }
  return true;
}

function guardarEstadoCampoOdoo_(estado) {
  var fields = {};
  Object.keys(estado).forEach(function (k) { fields[k] = valorFirestore_(estado[k]); });
  fetchFirestore_(notifBaseFirestore_() + '/' + CO_CFG + '?key=' + EVAL_API_KEY_FIREBASE, {
    method: 'patch', contentType: 'application/json', muteHttpExceptions: true, payload: JSON.stringify({ fields: fields })
  });
}

// ================================================================ avisos
function fechaCortaCampo_(f) { var m = String(f || '').match(/^(\d{4})-(\d{2})-(\d{2})/); return m ? m[3] + '/' + m[2] + '/' + m[1] : ''; }

function avisarNuevoProyectoCampo_(id, c) {
  var tthh = [];
  try { tthh = destinatariosTthhPermisos_(); } catch (e) { Logger.log('TTHH no disponible: ' + e); }
  var texto = '«' + c.nombre + '» · ' + fechaCortaCampo_(c.desde) + ' al ' + fechaCortaCampo_(c.hasta) + ' · ' + c.cuadrilla_ids.length + ' persona(s)';
  var wa = '📍 Nuevo proyecto de campo desde Odoo: ' + texto + '.\n\nFalta designar al encargado: panel → *Campo* → *Editar*.';
  var okWa = 0;
  tthh.forEach(function (t) {
    crearNotificacion_({ para: String(t.id), tipo: 'campo_nuevo', titulo: 'Proyecto de campo por designar', texto: texto,
      enlace: { modulo: 'campo_proyecto', id: id }, clave: 'campo_odoo_' + id + '_nuevo_' + t.id });
    var r = whatsappA_(t.id, wa);
    if (r && r.ok) okWa++;
  });
  return 'TTHH ' + tthh.length + ' (campana) · WhatsApp ' + okWa + '/' + tthh.length;
}

// Quien consta solo en el hospedaje: UN aviso a TTHH por persona y servicio (solo_hospedaje_avisados) para que lo corrijan en Odoo
function avisarSoloHospedajeCampo_(id, nombre, ids, fichasPorId, previos) {
  var tthh = [];
  try { tthh = destinatariosTthhPermisos_(); } catch (e) { Logger.log('TTHH no disponible: ' + e); }
  var quienes = ids.map(function (i) { return nombreCorto_((fichasPorId[i] && fichasPorId[i].nombre) || i) + ' (' + i + ')'; }).join(', ');
  var varios = ids.length > 1;
  var texto = '«' + nombre + '»: ' + quienes + (varios ? ' constan' : ' consta') + ' solo en el hospedaje de Odoo; se ' + (varios ? 'añadieron' : 'añadió') + ' a Campo.';
  var wa = '📋 ' + texto + '\n\nPide que ' + (varios ? 'los incluyan' : 'lo incluyan') + ' en el requerimiento de *personal* de la OS en Odoo (recursos asignados o su descripción) para que quede como asignación oficial.';
  var okWa = 0;
  tthh.forEach(function (t) {
    crearNotificacion_({ para: String(t.id), tipo: 'campo_hospedaje', titulo: 'Personal solo en el hospedaje de Odoo', texto: texto,
      enlace: { modulo: 'campo_proyecto', id: id }, clave: 'campo_odoo_' + id + '_hosp_' + ids.join('-') + '_' + t.id });
    var r = whatsappA_(t.id, wa);
    if (r && r.ok) okWa++;
  });
  var resumen = 'TTHH ' + tthh.length + ' (campana) · WhatsApp ' + okWa + '/' + tthh.length;
  escribirProyectoCampo_(id, { solo_hospedaje_avisados: unicosCampo_((previos || []).concat(ids)).sort(), aviso_hospedaje: resumen }, null, true);
  return resumen;
}

function avisarCambioCuadrillaCampo_(doc, plan, fichasPorId) {
  if (!doc.encargado_id || (!plan.resumen.agregados.length && !plan.resumen.quitados.length)) return;
  var n = function (ids) { return ids.map(function (i) { return nombreCorto_((fichasPorId[i] && fichasPorId[i].nombre) || i); }).join(', '); };
  var partes = [];
  if (plan.resumen.agregados.length) partes.push('se suma ' + n(plan.resumen.agregados));
  if (plan.resumen.quitados.length) partes.push('sale ' + n(plan.resumen.quitados));
  crearNotificacion_({ para: String(doc.encargado_id), tipo: 'campo_cuadrilla', titulo: 'Cambió la cuadrilla de tu proyecto',
    texto: (doc.nombre || '') + ' · ' + partes.join(' · '), enlace: { modulo: 'campo_proyecto', id: doc.id },
    clave: 'campo_odoo_' + doc.id + '_cuad_' + Utilities.formatDate(new Date(), CO_ZONA, 'yyyyMMddHH') + '_' + doc.encargado_id });
}

// ================================================================ ejecución
function sincronizarCampoOdoo() { conCandadoCampoOdoo_(true); }
function simularCampoOdoo() { conCandadoCampoOdoo_(false); }
function conCandadoCampoOdoo_(aplicar) {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(20000)) { Logger.log('Otra ejecución en curso'); return null; }
  try { return ejecutarCampoOdoo_(aplicar); } finally { lock.releaseLock(); }
}

/**
 * Botón «Sincronizar con Odoo» del panel Campo (acción 'campoSincronizarOdoo' de api_completa.gs). rechazoSeguridad_ ya verificó
 * la sesión de Firebase y que sea gestor (deja a la persona en p._quien); aquí se exige master, admin o TTHH, igual que la
 * pestaña Campo. Hace lo mismo que el activador horario y devuelve el resumen; un candado de 20 s evita repetirla sin querer.
 */
function campoSincronizarManual(p) {
  var quien = p && p._quien;
  if (!quien) return { ok: false, sinSesion: true, error: 'Tu sesión de seguridad no está activa. Recarga la página y confirma tu contraseña.' };
  if (quien.rol !== 'master' && quien.rol !== 'admin' && !esTthhSeguridad_(quien.uid)) return { ok: false, error: 'No tienes permiso para sincronizar Campo con Odoo.' };
  var cache = CacheService.getScriptCache();
  if (cache.get('campo_odoo_manual')) return { ok: false, error: 'Se acaba de sincronizar. Espera unos segundos y vuelve a intentarlo.' };
  cache.put('campo_odoo_manual', '1', 20);
  try {
    var r = conCandadoCampoOdoo_(true);
    if (!r) return { ok: false, error: 'Hay otra sincronización en curso. Vuelve a intentarlo en un momento.' };
    return { ok: true, resumen: r.resumen, errores: r.errores, servicios: r.servicios };
  } catch (e) {
    return { ok: false, error: 'No se pudo sincronizar con Odoo: ' + String((e && e.message) || e).slice(0, 200) };
  }
}

function ejecutarCampoOdoo_(aplicar) {
  var hoy = Utilities.formatDate(new Date(), CO_ZONA, 'yyyy-MM-dd');
  var resumen = { creados: 0, actualizados: 0, sin_cambios: 0, omitidos: 0 }, errores = [];
  var fichas = listarEmpleadosFirestore_().filter(function (e) {
    return String(e.activo == null ? 'SI' : e.activo).toUpperCase() !== 'NO' && String(e.estado || '').toUpperCase() !== 'INACTIVO';
  }).map(function (e) { return { id: String(e.id), nombre: String(e.nombre || '') }; });
  var fichasPorId = {};
  fichas.forEach(function (f) { fichasPorId[f.id] = f; });

  var docs = listarProyectosCampo_();
  var porMov = {}, porNombre = {};
  docs.forEach(function (d) { if (d.odoo_mov_id != null) porMov[d.odoo_mov_id] = d; else if (d.nombre) porNombre[d.nombre] = d; });
  var seguimiento = docs.filter(function (d) { return d.odoo_mov_id != null && d.estado !== 'CERRADO'; }).map(function (d) { return Number(d.odoo_mov_id); });

  var servicios = leerServiciosOdooCampo_(hoy, seguimiento);
  Logger.log((aplicar ? 'SINCRONIZACIÓN' : 'SIMULACIÓN (no cambia nada)') + ' · ' + hoy + ' · ' + servicios.length + ' servicio(s) de Odoo en curso o próximos · ' + docs.length + ' proyecto(s) en Campo');

  servicios.forEach(function (svc) {
    var etiqueta = '[' + svc.movId + '] ' + (svc.os ? svc.os + ' · ' : '') + svc.nombreServicio + ' (' + svc.desde + ' → ' + svc.hasta + ', ' + svc.estadoOdoo + ')';
    try {
      var doc = porMov[svc.movId] || porNombre[(svc.os ? svc.os + ' · ' : '') + svc.nombreServicio] || null;
      var plan = planificarServicioCampo_(svc, doc, { hoy: hoy, fichas: fichas });
      var detalle = plan.resumen.agregados.length || plan.resumen.quitados.length ? ' · personal +' + plan.resumen.agregados.length + ' −' + plan.resumen.quitados.length : '';
      if (plan.sinFicha.length) detalle += ' · SIN FICHA: ' + plan.sinFicha.join(', ');
      if (plan.porNota.length) detalle += ' · por nota: ' + plan.porNota.map(function (i) { return nombreCorto_(fichasPorId[i].nombre); }).join(', ');
      if (plan.soloHospedaje.length) detalle += ' · SOLO HOSPEDAJE: ' + plan.soloHospedaje.map(function (i) { return nombreCorto_(fichasPorId[i].nombre); }).join(', ');
      var avisadosHosp = (doc && doc.solo_hospedaje_avisados) || [];
      var nuevosHosp = plan.soloHospedaje.filter(function (i) { return avisadosHosp.indexOf(i) < 0; });

      if (plan.accion === 'omitir') { resumen.omitidos++; Logger.log('— omitido ' + etiqueta + ': ' + plan.motivo); return; }
      if (plan.accion === 'nada') { resumen.sin_cambios++; Logger.log('= sin cambios ' + etiqueta); return; }
      if (plan.accion === 'crear') {
        var id = 'odoo_mov_' + svc.movId;
        Logger.log('+ CREAR ' + etiqueta + ' · ' + plan.campos.cuadrilla_ids.length + ' persona(s)' + detalle + ' · sin encargado');
        if (aplicar) {
          if (!escribirProyectoCampo_(id, plan.campos, null)) { errores.push('No se pudo crear ' + id); return; }
          var av = avisarNuevoProyectoCampo_(id, plan.campos);
          escribirProyectoCampo_(id, { aviso_tthh: av }, null, true);
          Logger.log('   avisos: ' + av);
          if (nuevosHosp.length) Logger.log('   aviso solo hospedaje: ' + avisarSoloHospedajeCampo_(id, plan.campos.nombre, nuevosHosp, fichasPorId, []));
        }
        resumen.creados++;
      } else {
        Logger.log('~ ACTUALIZAR ' + etiqueta + ' · campos: ' + Object.keys(plan.campos).filter(function (k) { return k !== 'odoo_sync_en'; }).join(', ') + detalle);
        if (aplicar) {
          if (!escribirProyectoCampo_(doc.id, plan.campos, doc)) { errores.push('Cambio rechazado en ' + doc.id + ' (alguien lo editó a la vez; se reintenta en la próxima)'); return; }
          avisarCambioCuadrillaCampo_(doc, plan, fichasPorId);
          if (nuevosHosp.length) Logger.log('   aviso solo hospedaje: ' + avisarSoloHospedajeCampo_(doc.id, doc.nombre || plan.campos.nombre, nuevosHosp, fichasPorId, avisadosHosp));
        }
        resumen.actualizados++;
      }
    } catch (e) {
      errores.push(etiqueta + ': ' + (e.message || e));
      Logger.log('✗ ' + etiqueta + ': ' + (e.message || e));
    }
  });

  // permiso de campo de quienes están en la cuadrilla de un proyecto (ya no se solicita)
  var permisos = { dados: 0, revocados: 0 };
  try { var pr = sincronizarPermisosCampo_(aplicar, hoy); permisos = { dados: pr.dados, revocados: pr.revocados }; pr.errores.forEach(function (x) { errores.push(x); }); }
  catch (e) { errores.push('Permisos de campo: ' + (e.message || e)); Logger.log('✗ permisos de campo: ' + (e.message || e)); }

  Logger.log('Resumen: ' + JSON.stringify(resumen) + ' · permisos de campo: ' + JSON.stringify(permisos) + (errores.length ? ' · errores: ' + errores.join(' | ') : ''));
  if (aplicar) guardarEstadoCampoOdoo_({ ultima_ejecucion: new Date().toISOString(), resumen: resumen, permisos: permisos, errores: errores, servicios_odoo: servicios.length });
  return { resumen: resumen, permisos: permisos, errores: errores, servicios: servicios.length };
}


// ================================================================ PERMISO DE CAMPO AUTOMÁTICO
// Quien consta en la cuadrilla de un proyecto de Campo (ACTIVO) tiene permiso para registrar en modo CAMPO desde 1 día antes de
// que empiece hasta que termine; ya no lo solicita. Se escriben en la ficha los mismos campos que usa toda la app
// (campo_autorizado, campo_desde, campo_hasta, campo_motivo, campo_solicitud) y campo_origen = 'proyecto', así solo se tocan
// los permisos que vienen de proyectos (los aprobados a mano se respetan y, si cubren menos, se amplían). Sin proyecto
// vigente, un permiso de origen 'proyecto' se termina ayer. El personal externo (serie 9000) no marca, no lleva permiso.
// campo_avisados (IDs de proyecto separados por coma) evita repetir el aviso al colaborador (campana + WhatsApp).
function esExternoCampo_(e) { return String(e.tipo_personal || '').toUpperCase() === 'EXTERNO' || /^9\d{3}$/.test(String(e.id)); }

function etiquetaProyectoCampo_(p) { return String(p.os || '') || String(p.nombre || '').split(' · ')[0] || String(p.id); }

// Función pura: qué permiso le toca a cada persona. proyectos = documentos de campo_proyectos; emps = fichas con sus campos campo_*
function planificarPermisosCampo_(proyectos, emps, hoy, ahoraMs) {
  var ayer = sumarDiasCampo_(hoy, -1), tramos = {};
  proyectos.forEach(function (p) {
    if (String(p.estado || 'ACTIVO').toUpperCase() === 'CERRADO' || !p.desde || !p.hasta || String(p.hasta) < hoy) return;
    (p.cuadrilla_ids || []).forEach(function (id) {
      id = String(id);
      (tramos[id] = tramos[id] || []).push({ ini: sumarDiasCampo_(String(p.desde), -CO_DIAS_ANTES_PERMISO), fin: String(p.hasta), p: p });
    });
  });
  var plan = [];
  emps.forEach(function (e) {
    var id = String(e.id);
    if (esExternoCampo_(e)) return;
    var activo = String(e.activo == null ? 'SI' : e.activo).toUpperCase() !== 'NO' && String(e.estado || '').toUpperCase() !== 'INACTIVO';
    var propio = String(e.campo_origen || '') === 'proyecto';
    var vigente = (e.campo_autorizado === true || String(e.campo_autorizado || '').toUpperCase() === 'SI') && String(e.campo_hasta || '') >= hoy;
    var t = activo ? (tramos[id] || []).slice().sort(function (a, b) { return a.ini < b.ini ? -1 : a.ini > b.ini ? 1 : 0; }) : [];
    if (!t.length) {
      var autoactivado = !!(e.campo_solicitud && e.campo_solicitud.autoactivado === true);   // se activó solo: se respeta hasta su fecha
      if (propio && vigente && !autoactivado) plan.push({ id: id, accion: 'revocar', hasta: ayer < String(e.campo_hasta) ? ayer : String(e.campo_hasta), limpiarVisto: !!e.campo_visto });
      else if (e.campo_visto) plan.push({ id: id, accion: 'limpiar' });
      return;
    }
    // se une lo que se solapa o se toca (sin días entre medio) y se elige el tramo de hoy o, si no hay, el próximo
    var grupos = [];
    t.forEach(function (x) {
      var g = grupos[grupos.length - 1];
      if (g && x.ini <= sumarDiasCampo_(g.fin, 1)) { if (x.fin > g.fin) g.fin = x.fin; g.ps.push(x.p); } else grupos.push({ ini: x.ini, fin: x.fin, ps: [x.p] });
    });
    var g = grupos.filter(function (x) { return x.ini <= hoy && hoy <= x.fin; })[0] || grupos[0];
    var desde = g.ini, hasta = g.fin;
    if (vigente && !propio) {   // permiso aprobado a mano: se respeta y solo se amplía si el proyecto cubre más
      var md = String(e.campo_desde || ''), mh = String(e.campo_hasta || '');
      if (md <= desde && mh >= hasta) return;
      if (md && md < desde) desde = md;
      if (mh > hasta) hasta = mh;
    }
    var ids = unicosCampo_(g.ps.map(function (p) { return p.id; })).sort();
    var motivo = ('Proyecto de campo: ' + unicosCampo_(g.ps.map(etiquetaProyectoCampo_)).join(', ')).slice(0, 120);
    var avisados = String(e.campo_avisados || '').split(',').filter(String);
    var nuevos = g.ps.filter(function (p) { return avisados.indexOf(String(p.id)) < 0; });
    // Espera: lo recién asignado se anota con su hora y solo cuenta cuando sigue igual pasados CO_ESPERA_AVISO_MIN minutos
    if (ahoraMs != null && nuevos.length) {
      var vistos = vistosCampo_(e.campo_visto), esperando = false, cadena = [];
      nuevos.forEach(function (p) {
        var pid = String(p.id), antes = vistos[pid];
        cadena.push(pid + '@' + (antes || new Date(ahoraMs).toISOString()));
        if (!antes || ahoraMs - Date.parse(antes) < CO_ESPERA_AVISO_MIN * 60000) esperando = true;
      });
      if (esperando) {
        var texto = cadena.sort().join(',');
        if (texto !== String(e.campo_visto || '')) plan.push({ id: id, accion: 'esperar', visto: texto, proyectos: nuevos.map(function (p) { return etiquetaProyectoCampo_(p); }) });
        return;
      }
    }
    var igual = propio && vigente && String(e.campo_desde) === desde && String(e.campo_hasta) === hasta && String(e.campo_motivo || '') === motivo;
    if (igual && !nuevos.length) return;
    plan.push({ id: id, accion: 'dar', desde: desde, hasta: hasta, motivo: motivo, proyectos: ids, nuevos: nuevos, avisados: avisados, cambia: !igual, limpiarVisto: !!e.campo_visto });
  });
  return plan;
}

// campo_visto = «proyecto@fecha-hora,proyecto@fecha-hora»: cuándo se vio por primera vez a la persona en un proyecto aún sin avisar
function vistosCampo_(texto) {
  var m = {};
  String(texto || '').split(',').forEach(function (x) { var i = x.indexOf('@'); if (i > 0) m[x.slice(0, i)] = x.slice(i + 1); });
  return m;
}

function escribirEmpleadoCampo_(id, campos) {
  var fields = {};
  Object.keys(campos).forEach(function (k) {
    var ruta = k.split('.');   // «mapa.clave» actualiza solo esa clave dentro del mapa
    if (ruta.length === 1) { fields[k] = valorFirestore_(campos[k]); return; }
    var m = fields[ruta[0]] = fields[ruta[0]] || { mapValue: { fields: {} } };
    m.mapValue.fields[ruta[1]] = valorFirestore_(campos[k]);
  });
  var write = { update: { name: 'projects/' + EVAL_PROYECTO_FIRESTORE + '/databases/(default)/documents/empleados/' + id, fields: fields },
    updateMask: { fieldPaths: Object.keys(campos) }, currentDocument: { exists: true } };
  var res = fetchFirestore_(notifBaseFirestore_().replace(/\/documents$/, '/documents:commit') + '?key=' + EVAL_API_KEY_FIREBASE, {
    method: 'post', contentType: 'application/json', muteHttpExceptions: true, payload: JSON.stringify({ writes: [write] })
  });
  if (res.getResponseCode() !== 200) { Logger.log('Ficha ' + id + ' no escrita (' + res.getResponseCode() + '): ' + res.getContentText().slice(0, 200)); return false; }
  return true;
}

// Aviso al colaborador (campana + WhatsApp) con datos mínimos: sin teléfonos ni datos de terceros
function avisarPermisoCampo_(item, proyectos, emp) {
  var ps = proyectos.filter(function (p) { return item.nuevos.some(function (n) { return n.id === p.id; }); });
  var nombres = ps.map(function (p) { return '«' + String(p.nombre || etiquetaProyectoCampo_(p)) + '»'; }).join(', ');
  var texto = 'Te asignaron al proyecto de campo ' + nombres + '. Puedes registrar tu asistencia en modo Campo del ' + fechaCortaCampo_(item.desde) + ' al ' + fechaCortaCampo_(item.hasta) + '. No necesitas pedir permiso.';
  ps.forEach(function (p) {
    crearNotificacion_({ para: String(item.id), tipo: 'campo_aprobado', titulo: 'Permiso de campo activado', texto: texto, enlace: { modulo: 'campo' }, clave: 'campo_perm_' + item.id + '_' + p.id });
  });
  var r = whatsappA_(item.id, 'Hola ' + primerNombre_(emp.nombre) + ', ' + texto);
  var definitivo = !!(r && (r.ok || /sin tel/i.test(r.error || '')));   // fuera de horario, fin de semana o tope: se reintenta en la próxima pasada
  return { whatsapp: !!(r && r.ok), definitivo: definitivo, detalle: r && r.ok ? 'WhatsApp enviado' : ('WhatsApp no enviado: ' + ((r && r.error) || 'sin respuesta')) };
}

function sincronizarPermisosCampo_(aplicar, hoy) {
  var emps = listarEmpleadosFirestore_(), proyectos = listarProyectosCampo_();
  var porId = {}; emps.forEach(function (e) { porId[String(e.id)] = e; });
  var plan = planificarPermisosCampo_(proyectos, emps, hoy, Date.now()), res = { dados: 0, revocados: 0, esperando: 0, errores: [] };
  plan.forEach(function (it) {
    var e = porId[it.id], ahora = new Date().toISOString();
    try {
      if (it.accion === 'limpiar') {
        if (aplicar) escribirEmpleadoCampo_(it.id, { campo_visto: '' });
        return;
      }
      if (it.accion === 'esperar') {
        Logger.log('  permiso de campo: ESPERAR ' + it.id + ' · ' + it.proyectos.join(', ') + ' (se confirma si sigue igual en la próxima pasada)');
        if (aplicar && !escribirEmpleadoCampo_(it.id, { campo_visto: it.visto })) { res.errores.push('Espera de ' + it.id + ' no anotada'); return; }
        res.esperando++;
        return;
      }
      if (it.accion === 'revocar') {
        Logger.log('  permiso de campo: TERMINAR ' + it.id + ' (ya no está en ningún proyecto vigente)');
        if (aplicar && !escribirEmpleadoCampo_(it.id, Object.assign({ campo_autorizado: false, campo_hasta: it.hasta }, it.limpiarVisto ? { campo_visto: '' } : {}))) { res.errores.push('Permiso de ' + it.id + ' no actualizado'); return; }
        res.revocados++;
        return;
      }
      var avisados = it.avisados.slice();
      Logger.log('  permiso de campo: ' + (it.cambia ? 'DAR ' : 'AVISAR ') + it.id + ' ' + it.desde + ' → ' + it.hasta + ' · ' + it.motivo);
      if (aplicar) {
        // 1.º el permiso (si cambia); solo si se escribió se avisa, para no repetir el WhatsApp cada hora si la escritura falla
        if (it.cambia) {
          var principal = { campo_origen: 'proyecto', campo_autorizado: true, campo_desde: it.desde, campo_hasta: it.hasta, campo_motivo: it.motivo,
            campo_solicitud: { desde: it.desde, hasta: it.hasta, motivo: it.motivo, estado: 'APROBADA', automatica: true, origen: 'proyecto',
              proyectos: it.proyectos, resuelta_por: 'Proyecto de campo (Odoo)', resuelta_en: ahora, aviso_colaborador: it.nuevos.length ? 'Aviso por proyecto: enviando' : 'Aviso por proyecto: ya avisado', aviso_en: ahora } };
          if (!escribirEmpleadoCampo_(it.id, principal)) { res.errores.push('Permiso de ' + it.id + ' no escrito'); return; }
        }
        if (it.limpiarVisto && !it.nuevos.length) escribirEmpleadoCampo_(it.id, { campo_visto: '' });
        if (it.nuevos.length) {
          var av = avisarPermisoCampo_(it, proyectos, e);
          if (av.definitivo) it.nuevos.forEach(function (n) { avisados.push(String(n.id)); });
          var marca = { campo_origen: 'proyecto', campo_visto: '', campo_avisados: unicosCampo_(avisados).sort().join(','), 'campo_solicitud.aviso_colaborador': 'Aviso por proyecto: ' + av.detalle, 'campo_solicitud.aviso_en': new Date().toISOString() };
          if (!escribirEmpleadoCampo_(it.id, marca)) res.errores.push('Aviso de ' + it.id + ' sin registrar (se podría repetir el WhatsApp)');
        }
      }
      res.dados++;
    } catch (err) { res.errores.push('Permiso de ' + it.id + ': ' + (err.message || err)); }
  });
  return res;
}

// ================================================================ editor (▶)
function probarOdooCampo() {
  try {
    var cfg = odooCfgCampo_();
    var v = odooRpcCampo_('common', 'version', []);
    Logger.log('Odoo ' + cfg.url.replace(/^https?:\/\//, '') + ' · versión ' + (v && v.server_version));
    var uid = odooUidCampo_();
    var n = odooEjecutarCampo_(CO_MODELO_MOV, 'search_count', [[]], { context: CO_CTX });
    Logger.log('Autenticación correcta (uid ' + uid + ') · movilizaciones visibles: ' + n);
  } catch (e) {
    Logger.log('No se pudo conectar con Odoo: ' + (e.message || e));
  }
}

function instalarCampoOdoo() {
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (t.getHandlerFunction() === 'sincronizarCampoOdoo') ScriptApp.deleteTrigger(t);
  });
  ScriptApp.newTrigger('sincronizarCampoOdoo').timeBased().everyHours(1).create();
  Logger.log('Activador instalado: sincronizarCampoOdoo cada hora.');
}
