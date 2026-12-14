/**
 * TCONTROL · EPP ↔ Inventario de Odoo
 *
 * Odoo lleva las existencias: la app consulta lo que hay en WH/EPP y, al entregar, crea y valida una
 * «81 Entrega EPP» (WH/EPP → Consumo EPP) con «Empleado que recibe» y la firma. Los ingresos y devoluciones
 * se siguen haciendo en Odoo.
 *
 * Quién puede: se verifica con el mismo token de contraseña del módulo (api.epp en Postgres decide qué puede
 * hacer esa persona: bodega o el propio colaborador).
 *
 * Propiedades del script (aparte de las de Campo, para poder probar contra el Odoo de pruebas):
 *   EPP_ODOO_URL, EPP_ODOO_DB, EPP_ODOO_USER, EPP_ODOO_API_KEY
 * El usuario de Odoo debe tener Inventario y estar en el grupo «TC Validar operaciones Inventarios».
 *
 * Desde el editor (▶): probarOdooEpp() comprueba conexión, permisos y productos sin cambiar nada.
 *
 * Usa: rpcTunel_ (evaluacion_desempeno.gs), buscarFichaCampo_ (campo_odoo.gs).
 */

var EO_TIPO = 'EPP-OUT';          // código de secuencia del tipo de operación «81 Entrega EPP»
var EO_PREFIJO = 'APP ';          // «Documento origen» de las salidas creadas por la app (evita descontar dos veces)
var EO_GRUPO_VALIDAR = 133;       // «TC Validar operaciones Inventarios»
var EO_CTX = { lang: 'es_EC' };

// ================================================================ Odoo (JSON-RPC)
function eoCfg_() {
  var p = PropertiesService.getScriptProperties();
  var c = { url: String(p.getProperty('EPP_ODOO_URL') || '').replace(/\/+$/, ''), db: p.getProperty('EPP_ODOO_DB'), user: p.getProperty('EPP_ODOO_USER'), key: p.getProperty('EPP_ODOO_API_KEY') };
  if (!c.url || !c.db || !c.user || !c.key) throw new Error('Falta configurar la conexión de EPP con Odoo (propiedades EPP_ODOO_*)');
  return c;
}
function eoRpc_(cfg, servicio, metodo, args) {
  var res = UrlFetchApp.fetch(cfg.url + '/jsonrpc', {
    method: 'post', contentType: 'application/json', muteHttpExceptions: true,
    payload: JSON.stringify({ jsonrpc: '2.0', method: 'call', params: { service: servicio, method: metodo, args: args }, id: 1 })
  });
  if (res.getResponseCode() !== 200) throw new Error('Odoo respondió HTTP ' + res.getResponseCode());
  var d = JSON.parse(res.getContentText());
  if (d.error) throw new Error('Odoo: ' + String((d.error.data && d.error.data.message) || d.error.message || 'error').slice(0, 200));
  return d.result;
}
// Devuelve ejecutar(modelo, metodo, args, kw) con la sesión ya abierta
function eoConectar_() {
  var cfg = eoCfg_();
  var cache = CacheService.getScriptCache();
  var clave = 'odoo_uid_epp_' + cfg.db + '_' + cfg.user;
  var uid = Number(cache.get(clave) || 0);
  if (!uid) {
    uid = eoRpc_(cfg, 'common', 'authenticate', [cfg.db, cfg.user, cfg.key, {}]);
    if (!uid) throw new Error('Odoo rechazó el usuario o la clave de EPP');
    cache.put(clave, String(uid), 6 * 3600);
  }
  var ejecutar = function (modelo, metodo, args, kw) {
    return eoRpc_(cfg, 'object', 'execute_kw', [cfg.db, uid, cfg.key, modelo, metodo, args, kw || {}]);
  };
  ejecutar.uid = uid;
  return ejecutar;
}
function eoBuscar_(odoo, modelo, dominio, campos, extra) {
  var kw = { fields: campos, context: EO_CTX };
  if (extra) Object.keys(extra).forEach(function (k) { kw[k] = extra[k]; });
  return odoo(modelo, 'search_read', [dominio], kw);
}

function eoTipoEntrega_(odoo) {
  var t = eoBuscar_(odoo, 'stock.picking.type', [['sequence_code', '=', EO_TIPO]], ['default_location_src_id', 'default_location_dest_id'])[0];
  if (!t || !t.default_location_src_id || !t.default_location_dest_id) throw new Error('No encuentro en Odoo la operación «81 Entrega EPP»');
  return { id: t.id, origen: t.default_location_src_id[0], destino: t.default_location_dest_id[0] };
}

// { codigo: {id, uom, rastrea, nombre} }
function eoProductos_(odoo, codigos) {
  var out = {};
  eoBuscar_(odoo, 'product.product', [['default_code', 'in', codigos]], ['default_code', 'name', 'uom_id', 'is_storable']).forEach(function (p) {
    out[p.default_code] = { id: p.id, uom: p.uom_id[0], rastrea: p.is_storable, nombre: p.name };
  });
  return out;
}

// { idProducto: cantidad libre (existencia menos reservado) } en la bodega de EPP y sus ubicaciones
function eoLibres_(odoo, ubicacion, ids) {
  var dominio = [['location_id', 'child_of', ubicacion]];
  if (ids) dominio.push(['product_id', 'in', ids]);
  var out = {};
  eoBuscar_(odoo, 'stock.quant', dominio, ['product_id', 'quantity', 'reserved_quantity']).forEach(function (q) {
    out[q.product_id[0]] = (out[q.product_id[0]] || 0) + q.quantity - q.reserved_quantity;
  });
  return out;
}

// Empleado de Odoo que corresponde a la ficha (por nombre; null si no hay uno claro)
function eoEmpleado_(odoo, nombre) {
  var lista = eoBuscar_(odoo, 'hr.employee', [], ['name']).map(function (e) { return { id: e.id, nombre: e.name }; });
  var f = buscarFichaCampo_(nombre, lista);
  return f ? f.id : null;
}

function eoFirma_(firma) {
  var m = String(firma || '').match(/^data:image\/png;base64,([A-Za-z0-9+\/=]+)$/);
  return m ? m[1] : '';
}

/**
 * Crea (o retoma) la salida de Odoo de una solicitud y la valida. Devuelve el nombre de la operación.
 * Repetir la llamada no descuenta dos veces: se busca antes por el documento origen.
 */
function eoEntregar_(odoo, datos, firma) {
  var tipo = eoTipoEntrega_(odoo);
  var origen = EO_PREFIJO + datos.codigo;
  var previa = eoBuscar_(odoo, 'stock.picking', [['picking_type_id', '=', tipo.id], ['origin', '=', origen], ['state', '!=', 'cancel']], ['name', 'state'])[0];
  if (previa && previa.state === 'done') return previa.name;

  var pedido = {};
  datos.lineas.forEach(function (l) { pedido[l.codigo] = (pedido[l.codigo] || 0) + Number(l.cant); });
  var codigos = Object.keys(pedido);
  var prods = eoProductos_(odoo, codigos);
  var faltan = codigos.filter(function (c) { return !prods[c]; });
  if (faltan.length) throw new Error('No existe en Odoo el producto ' + faltan.join(', '));
  var sinRastreo = codigos.filter(function (c) { return !prods[c].rastrea; });
  if (sinRastreo.length) throw new Error('En Odoo falta activar «Rastrear inventario» en ' + sinRastreo.join(', '));

  if (previa) odoo('stock.picking', 'action_cancel', [[previa.id]]);   // quedó a medias: se rehace

  var libres = eoLibres_(odoo, tipo.origen, codigos.map(function (c) { return prods[c].id; }));
  var cortos = codigos.filter(function (c) { return (libres[prods[c].id] || 0) < pedido[c]; })
    .map(function (c) { return prods[c].nombre + ' (hay ' + Math.max(0, libres[prods[c].id] || 0) + ')'; });
  if (cortos.length) throw new Error('Sin existencias en Odoo: ' + cortos.join('; '));

  var empleado = eoEmpleado_(odoo, datos.nombre);
  var cab = {
    picking_type_id: tipo.id, location_id: tipo.origen, location_dest_id: tipo.destino, origin: origen,
    note: 'Entrega registrada desde la app · ' + datos.codigo + ' · ' + datos.nombre,
    move_ids: codigos.map(function (c) {
      return [0, 0, { name: prods[c].nombre, product_id: prods[c].id, product_uom_qty: pedido[c], product_uom: prods[c].uom, location_id: tipo.origen, location_dest_id: tipo.destino }];
    })
  };
  if (empleado) cab.x_studio_empleado_id = empleado;
  if (eoFirma_(firma)) cab.x_studio_firma_del_responsable = eoFirma_(firma);
  var id = odoo('stock.picking', 'create', [cab], { context: EO_CTX });
  try {
    odoo('stock.picking', 'action_confirm', [[id]]);
    eoBuscar_(odoo, 'stock.move', [['picking_id', '=', id]], ['product_uom_qty']).forEach(function (m) {
      odoo('stock.move', 'write', [[m.id], { quantity: m.product_uom_qty, picked: true }]);
    });
    odoo('stock.picking', 'button_validate', [[id]], { context: { skip_backorder: true, skip_sms: true } });
  } catch (e) {
    try { odoo('stock.picking', 'action_cancel', [[id]]); } catch (x) { }
    throw e;
  }
  var p = eoBuscar_(odoo, 'stock.picking', [['id', '=', id]], ['name', 'state'])[0];
  if (p.state !== 'done') {
    try { odoo('stock.picking', 'action_cancel', [[id]]); } catch (x) { }
    throw new Error('Odoo no validó la salida ' + p.name + '. Revísala en Odoo.');
  }
  return p.name;
}

// Salidas de EPP hechas directamente en Odoo (las de la app ya están en la base). nombreFicha vacío = todas
function eoHistorial_(odoo, nombreFicha) {
  var tipo = eoTipoEntrega_(odoo);
  var dominio = [['picking_type_id', '=', tipo.id], ['state', '=', 'done']];
  if (nombreFicha) {
    var emp = eoEmpleado_(odoo, nombreFicha);
    if (!emp) return [];
    dominio.push(['x_studio_empleado_id', '=', emp]);
  }
  var salidas = eoBuscar_(odoo, 'stock.picking', dominio, ['name', 'origin', 'date_done', 'x_studio_empleado_id'], { limit: 150, order: 'date_done desc' })
    .filter(function (p) { return String(p.origin || '').indexOf(EO_PREFIJO) !== 0; });
  if (!salidas.length) return [];
  var lineas = eoBuscar_(odoo, 'stock.move', [['picking_id', 'in', salidas.map(function (p) { return p.id; })], ['state', '=', 'done']], ['picking_id', 'product_id', 'quantity']);
  var idsProd = {};
  lineas.forEach(function (m) { idsProd[m.product_id[0]] = true; });
  var codigos = {};
  if (lineas.length) eoBuscar_(odoo, 'product.product', [['id', 'in', Object.keys(idsProd).map(Number)]], ['default_code', 'name'], { context: { lang: 'es_EC', active_test: false } })
    .forEach(function (p) { codigos[p.id] = p; });
  return salidas.map(function (p) {
    return {
      picking: p.name, fecha: String(p.date_done || '').replace(' ', 'T') + 'Z', nombre: p.x_studio_empleado_id ? p.x_studio_empleado_id[1] : '',
      items: lineas.filter(function (m) { return m.picking_id[0] === p.id; }).map(function (m) {
        var x = codigos[m.product_id[0]] || {};
        return { codigo: x.default_code || '', nombre: x.name || m.product_id[1], cant: m.quantity };
      })
    };
  });
}

// ================================================================ acción de la web app (POST: eppOdoo)
function eppOdoo(d) {
  try {
    var token = String(d.token || '');
    if (!token) return { ok: false, sesion: true, error: 'Tu sesión venció. Ingresa tu contraseña de nuevo.' };
    var api = function (p) {
      var r = rpcTunel_('epp', JSON.stringify(p), token);
      if (r.status === 401) { var e = new Error('Tu sesión venció. Ingresa tu contraseña de nuevo.'); e.sesion = true; throw e; }
      return r.body || { ok: false, error: 'Sin respuesta de la base' };
    };
    var op = String(d.op || '');

    if (op === 'stock') {
      var d1 = api({ accion: 'despacho' });                       // exige ser de bodega
      if (!d1.ok) return d1;
      var odoo1 = eoConectar_();
      var codigos = (d1.productos || []).map(function (x) { return x.codigo; });
      var prods = eoProductos_(odoo1, codigos);
      var libres = eoLibres_(odoo1, eoTipoEntrega_(odoo1).origen, null);
      var stock = {};
      codigos.forEach(function (c) { stock[c] = prods[c] ? Math.max(0, libres[prods[c].id] || 0) : 0; });
      return { ok: true, stock: stock };
    }

    if (op === 'historial') {
      var yo = api({ accion: 'inicio' });
      if (!yo.ok) return yo;
      if (d.todos && !yo.bodega) return { ok: false, error: 'Solo para el personal de bodega.' };
      return { ok: true, salidas: eoHistorial_(eoConectar_(), d.todos ? '' : yo.yo.nombre) };
    }

    if (op === 'entregar') {
      var firma = d.firma ? String(d.firma) : '';
      var pendientes = [];
      try { pendientes = JSON.parse(d.pendientes || '[]'); } catch (x) { }
      var lock = LockService.getScriptLock();
      lock.waitLock(25000);                                       // una entrega a la vez
      try {
        var v = api({ accion: 'entregar_verificar', id: d.id, urgente: d.urgente || '' });
        if (!v.ok) return v;
        var picking = eoEntregar_(eoConectar_(), v, firma);
        var p = { accion: 'entregar', id: d.id, pendientes: pendientes, urgente: d.urgente || '', picking: picking };
        if (firma) p.firma = firma;
        var r = api(p);
        if (!r.ok) r.error = 'Odoo ya descontó (' + picking + '), pero la app no lo anotó: ' + r.error + ' Vuelve a tocar Entregar.';
        return r;
      } finally { lock.releaseLock(); }
    }

    // Firma tomada después de entregar: se copia a la salida de Odoo
    if (op === 'firma') {
      var ids = [];
      try { ids = JSON.parse(d.ids || '[]'); } catch (x) { }
      var odoo2 = null, copiadas = 0;
      ids.slice(0, 15).forEach(function (id) {
        var s = api({ accion: 'datos_odoo', id: id });
        if (!s.ok || !s.picking || !eoFirma_(s.firma)) return;
        odoo2 = odoo2 || eoConectar_();
        var pk = eoBuscar_(odoo2, 'stock.picking', [['name', '=', s.picking]], ['name'])[0];
        if (pk) { odoo2('stock.picking', 'write', [[pk.id], { x_studio_firma_del_responsable: eoFirma_(s.firma) }]); copiadas++; }
      });
      return { ok: true, copiadas: copiadas };
    }
    return { ok: false, error: 'Operación no válida' };
  } catch (e) {
    return { ok: false, sesion: !!e.sesion, error: String(e.message || e).slice(0, 300) };
  }
}

// ▶ Comprobación desde el editor: no cambia nada
function probarOdooEpp() {
  var odoo = eoConectar_();
  var tipo = eoTipoEntrega_(odoo);
  var u = eoBuscar_(odoo, 'res.users', [['id', '=', odoo.uid]], ['name', 'groups_id'])[0];
  var n = odoo('product.template', 'search_count', [[['product_tag_ids.name', '=', 'EPP']]]);
  var r = odoo('product.template', 'search_count', [[['product_tag_ids.name', '=', 'EPP'], ['is_storable', '=', true]]]);
  Logger.log('Conectado a ' + eoCfg_().url);
  Logger.log('Puede validar entregas: ' + (u.groups_id.indexOf(EO_GRUPO_VALIDAR) >= 0 ? 'sí' : 'NO (agrega el usuario al grupo «TC Validar operaciones Inventarios»)'));
  Logger.log('Operación de entrega: ' + tipo.id + ' · productos EPP: ' + n + ' · con «Rastrear inventario»: ' + r);
}
