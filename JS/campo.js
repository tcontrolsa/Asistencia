/**
 * Trabajo en campo por proyectos (JS/campo.js)
 *
 * - TTHH (o un supervisor admin) crea el proyecto, arma la cuadrilla y designa al ENCARGADO.
 * - La marcación de asistencia de cada colaborador NO cambia (modo CAMPO de la app). Aquí solo se agrupa
 *   por proyecto: la pestaña «Campo» del Supervisor cruza la cuadrilla con los registros del día.
 * - El encargado confirma el día con fotografías tomadas con la cámara de la app (sin galería): cada foto guarda
 *   la hora del servidor, la hora del teléfono y el GPS con su precisión, y se estampan sobre la imagen.
 *
 * Datos (Firestore):
 *   campo_proyectos/{auto}     { nombre, lugar, desde, hasta, estado ACTIVO|CERRADO, encargado_id, encargado_nombre,
 *                                cuadrilla:[{id,nombre}], cuadrilla_ids:[id], creado_por, creado_en }
 *   campo_fotos/{idLocal}      { proyectoId, fecha, encargadoId, foto (JPEG base64 limpio, hasta 1600 px, reutilizable),
 *                                lat, lng, precision, descripcion, ts_servidor, ts_cliente, diferida }
 *                              diferida = se tomó sin señal y se envió después; ts_cliente = hora de captura (teléfono)
 *   Sin señal: todo se guarda en IndexedDB del teléfono y se envía solo (sincronizarPendientes) al abrir la app,
 *   al volver la conexión, al volver a la pestaña y cada minuto; los proyectos del encargado quedan en localStorage.
 *   campo_dias/{proyectoId_fecha} { proyectoId, fecha, encargadoId, fotos, confirmado_en }  (confirma el lugar de trabajo del día)
 * Avisos: campana (colección notificaciones, enlace {modulo:'campo'}) y WhatsApp con datos mínimos (OpenWAService).
 *
 * Uso: Campo.montarPanel(contenedor, { usuario:{id,nombre}, admin })   Campo.montarApp(contenedor, { empleado })
 *      Campo.puedeGestionar(id, esAdmin) → Promise<bool>   Campo.esEncargado(id) → Promise<bool>
 */
(function () {
  'use strict';

  const COL_P = 'campo_proyectos', COL_F = 'campo_fotos', COL_D = 'campo_dias';
  const MAX_FOTO_ANCHO = 1600;      // fotos reutilizables en presentaciones (la regla de Firestore admite < 800 000 caracteres)
  const FOTO_MAX_CHARS = 700000;
  const DIF_RELOJ_MIN = 5;   // diferencia máxima aceptable entre la hora del teléfono y la del servidor

  // ---------------------------------------------------------------- utilidades
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const db = () => window.firebase.firestore();
  const pad = n => String(n).padStart(2, '0');
  const fechaStr = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const hoyStr = () => fechaStr(new Date());
  const fechaCorta = f => { const m = String(f || '').match(/^(\d{4})-(\d{2})-(\d{2})/); return m ? `${m[3]}/${m[2]}/${m[1]}` : ''; };
  const nombreCorto = n => String(n || '').split(/\s+/).slice(0, 3).join(' ');
  const msDe = t => t && t.toMillis ? t.toMillis() : (t ? new Date(t).getTime() : 0);
  const horaDe = ms => ms ? new Date(ms).toLocaleTimeString('es-EC', { hour: '2-digit', minute: '2-digit', second: '2-digit' }) : '';
  const norm = s => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
  const toast = (m, t = 'info') => { const f = window.mostrarToast || window.showToast; if (typeof f === 'function') f(m, t); };
  // Proyectos que crea la sincronización con Odoo (JS/campo_odoo.gs) llegan sin encargado: TTHH lo designa desde el panel
  // Colaboradores externos (serie 9000): no necesitan marcar asistencia en campo
  const esExterno = id => /^9d{3}$/.test(String(id));
  const sinEncargado = p => !!p && !p.encargado_id;
  const encargadoTxt = p => sinEncargado(p) ? '<span class="cp-chip cp-chip-ambar">Por designar</span>' : `${esc(nombreCorto(p.encargado_nombre))} (${esc(p.encargado_id)})`;
  async function leerSyncOdoo() {
    try { const s = await db().collection('configuracion').doc('campo_odoo').get(); return s.exists ? s.data() : null; } catch (e) { return null; }
  }
  // Proyecto cerrado: marcado a mano o con la fecha «hasta» ya pasada (el servicio terminó)
  const esCerrado = p => !!p && (p.estado === 'CERRADO' || (!!p.hasta && String(p.hasta) < hoyStr()));
  const activo = e => e && String(e.activo == null ? 'SI' : e.activo).toUpperCase() !== 'NO' && e.activo !== false && String(e.estado || '').toUpperCase() !== 'INACTIVO';

  // ---------------------------------------------------------------- presentación: fotos del personal, estado y fechas
  const iniciales = n => { const t = String(n || '').trim().split(/\s+/).filter(Boolean); if (!t.length) return '?'; return (t[0].charAt(0) + ((t[2] || t[1] || '').charAt(0))).toUpperCase(); };
  const COLORES_AV = ['#2563eb', '#7c3aed', '#db2777', '#d97706', '#059669', '#0891b2', '#dc2626', '#4f46e5'];
  const colorAv = id => COLORES_AV[Array.from(String(id)).reduce((a, ch) => a + ch.charCodeAt(0), 0) % COLORES_AV.length];
  // La ficha guarda un enlace (casi siempre de Google Drive): fixFotoUrl lo convierte en miniatura
  const urlFoto = url => { if (!url) return ''; try { return (typeof window.fixFotoUrl === 'function' ? window.fixFotoUrl(url, 160) : url) || ''; } catch (e) { return ''; } };
  // Foto del empleado; si no tiene o no carga, quedan sus iniciales sobre un color propio
  const ROLES_CASCO = { ingeniero: 'Ingeniero', operador: 'Operador', encargado: 'Encargado' };
  // Tipo de cada persona en el proyecto: el encargado manda; luego el tipo guardado (de Odoo o puesto por TTHH); por defecto, operador
  const rolDePersona = (p, id) => String(id) === String(p.encargado_id) ? 'encargado' : ((p.tipos || {})[String(id)] === 'ingeniero' ? 'ingeniero' : 'operador');
  const cascoHtml = rol => '<span class="cp-casco cp-casco-' + rol + '" title="' + esc(ROLES_CASCO[rol]) + '"><i class="fas fa-helmet-safety"></i></span>';
  const leyendaCascos = () => '<div class="cp-leyenda" aria-label="Significado de los cascos">' +
    ['ingeniero', 'operador', 'encargado'].map(k => '<span>' + cascoHtml(k) + ' ' + ROLES_CASCO[k] + '</span>').join('') + '</div>';
  // Foto del empleado (miniatura) con sus iniciales si no hay foto, y el casco de su tipo en la esquina
  function avatarHtml(id, nombre, tam, fotos, rol) {
    const url = urlFoto(fotos && fotos[String(id)]);
    const av = `<span class="cp-av cp-av-${tam || 'm'}" style="--av:${colorAv(id)}" title="${esc(nombreCorto(nombre))}"><b>${esc(iniciales(nombre))}</b>${url
      ? `<img src="${esc(url)}" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.remove()">` : ''}</span>`;
    return rol ? '<span class="cp-avw">' + av + cascoHtml(rol) + '</span>' : av;
  }
  // OV y OS en la esquina de la tarjeta y de la cabecera del detalle
  const esquinaIds = (p, n) => (p.ov || n.os) ? '<div class="cp-esq">' + (p.ov ? '<span title="Orden de venta">' + esc(p.ov) + '</span>' : '') + (n.os ? '<span title="Orden de servicio">' + esc(n.os) + '</span>' : '') + '</div>' : '';
  const diasEntre = (a, b) => Math.round((new Date(b + 'T12:00:00') - new Date(a + 'T12:00:00')) / 86400000);
  const plural = (n, s, p) => `${n} ${n === 1 ? s : p}`;
  // clave: 'curso' | 'proximo' | 'cerrado'; txt: lo que dice la etiqueta de la tarjeta
  function estadoProyecto(p) {
    const hoy = hoyStr();
    if (esCerrado(p)) {
      const hace = p.hasta && String(p.hasta) < hoy ? diasEntre(p.hasta, hoy) : 0;
      return { clave: 'cerrado', txt: hace > 0 ? (hace === 1 ? 'Terminó ayer' : `Terminó hace ${plural(hace, 'día', 'días')}`) : 'Cerrado' };
    }
    if (p.desde && hoy < p.desde) { const en = diasEntre(hoy, p.desde); return { clave: 'proximo', txt: en === 1 ? 'Empieza mañana' : `Empieza en ${en} días` }; }
    const total = p.desde && p.hasta ? diasEntre(p.desde, p.hasta) + 1 : 0, dia = p.desde ? diasEntre(p.desde, hoy) + 1 : 0;
    return { clave: 'curso', txt: total ? `En curso · día ${dia} de ${total}` : 'En curso' };
  }
  // «OS/00069 · Comisiona SCI…» → código de la orden de servicio y nombre del servicio, para mostrarlos por separado
  function partirNombre(p) {
    const m = String(p.nombre || '').match(/^(OS[^·]*?)\s*·\s*(.+)$/i);
    return m ? { os: m[1].trim(), titulo: m[2].trim() } : { os: p.os || '', titulo: p.nombre || '' };
  }

  // ---------------------------------------------------------------- empleados y configuración
  let _emps = null, _empsEn = 0;
  async function empleados() {
    if (_emps && Date.now() - _empsEn < 120000) return _emps;
    const snap = await db().collection('empleados').get();
    _emps = [];
    snap.forEach(d => { const x = d.data() || {}; _emps.push({ id: String(x.id || d.id).trim(), nombre: x.nombre || '', area: x.area || '', cargo: x.cargo || '', telefono: x.telefono || '', foto_url: x.foto_url || '', activo: activo(x), visita_comercial: x.visita_comercial === true, tipo_personal: x.tipo_personal || '' }); });
    _emps.sort((a, b) => a.nombre.localeCompare(b.nombre));
    _empsEn = Date.now();
    return _emps;
  }
  // id → enlace de la foto de cada empleado (para mostrar al personal en las tarjetas)
  async function fotosDeEmpleados() { const m = {}; (await empleados()).forEach(e => { if (e.foto_url) m[e.id] = e.foto_url; }); return m; }
  async function leerEmpleado(id) {
    try { const s = await db().collection('empleados').doc(String(id)).get(); return s.exists ? Object.assign({ id: String(id) }, s.data()) : null; } catch (e) { return null; }
  }
  async function esTTHH(id) {
    try {
      const s = await db().collection('configuracion').doc('permisos').get();
      const l = s.exists && Array.isArray(s.data().tthh) ? s.data().tthh : [];
      return l.some(x => x && String(x.id) === String(id));
    } catch (e) { return false; }
  }
  async function puedeGestionar(id, esAdmin) {
    if (esAdmin || String(id) === '1058') return true;
    return esTTHH(id);
  }
  async function proyectosDeEncargado(id) {
    const snap = await db().collection(COL_P).where('encargado_id', '==', String(id)).get();
    const ps = snap.docs.map(d => Object.assign({ id: d.id }, d.data())).filter(p => !esCerrado(p));
    guardarCache(id, ps);
    return ps;
  }
  async function esEncargado(id) {
    try { return (await proyectosDeEncargado(id)).length > 0; } catch (e) { return false; }
  }

  // ---------------------------------------------------------------- seguir en un proyecto cuyas fechas quedaron cortas
  // Pasa cuando el trabajo se alarga y nadie corrige las fechas: el proyecto se cierra solo y el permiso de campo termina.
  //  · El ENCARGADO puede ampliar la fecha final (hasta 30 días desde hoy) y el proyecto vuelve a estar activo.
  //  · Quien consta en la CUADRILLA puede activarse él mismo por 1 a 3 días (tope de 15 días por proyecto) mientras
  //    el proyecto no lleve más de 14 días terminado. Se avisa al encargado y a TTHH.
  const DIAS_GRACIA = 14, TOPE_AUTO = 15, MAX_POR_VEZ = 3, MAX_AMPLIAR = 30;
  const sumaDias = (f, n) => { const d = new Date(f + 'T12:00:00'); d.setDate(d.getDate() + n); return fechaStr(d); };
  const externoReal = id => /^9\d{3}$/.test(String(id));
  function recienTerminado(p) {
    const hoy = hoyStr();
    return !!p && !!p.hasta && String(p.hasta) < hoy && String(p.hasta) >= sumaDias(hoy, -DIAS_GRACIA);
  }
  // ¿Esta persona puede activarse sola en este proyecto? (la regla de Firestore vuelve a comprobarlo)
  function puedeSeguir(p) {
    const hoy = hoyStr();
    if (!p || !p.desde || !p.hasta || String(p.desde) > hoy) return false;   // aún no empieza: el permiso llega solo desde Odoo
    if (String(p.hasta) >= hoy) return p.estado !== 'CERRADO';
    return recienTerminado(p);
  }
  async function proyectosCuadrilla(id) {
    const snap = await db().collection(COL_P).where('cuadrilla_ids', 'array-contains', String(id)).get();
    return snap.docs.map(d => Object.assign({ id: d.id }, d.data()));
  }
  async function terminadosDeEncargado(id) {
    const snap = await db().collection(COL_P).where('encargado_id', '==', String(id)).get();
    return snap.docs.map(d => Object.assign({ id: d.id }, d.data())).filter(recienTerminado);
  }
  async function extrasCampo(id) {
    const [cua, term, ficha, abiertos, misSol, porAprobar] = await Promise.all([proyectosCuadrilla(id), terminadosDeEncargado(id), leerEmpleado(id),
      proyectosAbiertos(id).catch(() => []), misSolicitudes(id).catch(() => []), solicitudesDeEncargado(id).catch(() => [])]);
    const FB = window.FirebaseBackend;
    const vigente = !!(ficha && FB && FB._campoVigente && FB._campoVigente(ficha));
    const activo = !!ficha && String(ficha.activo == null ? 'SI' : ficha.activo).toUpperCase() !== 'NO' && String(ficha.estado || '').toUpperCase() !== 'INACTIVO';
    const mios = (!vigente && activo && !externoReal(id)) ? cua.filter(puedeSeguir) : [];
    const pendientes = new Set(misSol.filter(s => s.estado === 'PENDIENTE').map(s => s.proyectoId));
    const puede = activo && !externoReal(id);
    return { terminados: term, mios, ficha, vigente, abiertos: puede ? abiertos.filter(p => !pendientes.has(p.id)) : [], misSol: puede ? misSol : [], porAprobar };
  }
  // El botón «Campo» de la app: encargados y quien necesita seguir en un proyecto
  async function tieneAcceso(id) {
    if ((await proyectosDeEncargado(id)).length) return true;
    const x = await extrasCampo(id);
    return x.terminados.length > 0 || x.mios.length > 0 || x.abiertos.length > 0 || x.misSol.length > 0 || x.porAprobar.length > 0;
  }
  // ---------------------------------------------------------------- pedir unirse a un proyecto
  // campo_solicitudes_union/{proyectoId_empleadoId}: la persona pide entrar a la cuadrilla de un proyecto ACTIVO y lo aprueba el
  // encargado o TTHH. Al aprobar queda en cuadrilla/cuadrilla_ids (lo añadido a mano se conserva en la sincronización con Odoo).
  const COL_S = 'campo_solicitudes_union';
  const ts = () => window.firebase.firestore.FieldValue.serverTimestamp();
  const conId = d => Object.assign({ id: d.id }, d.data());
  async function proyectosAbiertos(id) {
    const hoy = hoyStr();
    const snap = await db().collection(COL_P).where('estado', '==', 'ACTIVO').get();
    return snap.docs.map(conId).filter(p => p.encargado_id && String(p.hasta || '') >= hoy && !(p.cuadrilla_ids || []).map(String).includes(String(id)));
  }
  async function misSolicitudes(id) {
    const snap = await db().collection(COL_S).where('empleadoId', '==', String(id)).get();
    const reciente = Date.now() - 3 * 86400000;
    return snap.docs.map(conId).filter(s => s.estado === 'PENDIENTE' || msDe(s.resuelta_en) >= reciente)
      .sort((a, b) => msDe(b.creada) - msDe(a.creada));
  }
  async function solicitudesDeEncargado(id) {
    const snap = await db().collection(COL_S).where('encargado_id', '==', String(id)).get();
    return snap.docs.map(conId).filter(s => s.estado === 'PENDIENTE').sort((a, b) => msDe(a.creada) - msDe(b.creada));
  }
  async function solicitudesPendientes() {
    const snap = await db().collection(COL_S).where('estado', '==', 'PENDIENTE').get();
    return snap.docs.map(conId).sort((a, b) => msDe(a.creada) - msDe(b.creada));
  }
  async function solicitarUnion(p, emp, nota) {
    const hoy = hoyStr();
    if (!p || p.estado !== 'ACTIVO' || String(p.hasta || '') < hoy) throw new Error('Este proyecto ya no está activo');
    if (!p.encargado_id) throw new Error('El proyecto todavía no tiene encargado: pide a TTHH que lo designe');
    if ((p.cuadrilla_ids || []).map(String).includes(String(emp.id))) throw new Error('Ya constas en la cuadrilla de este proyecto');
    const ref = db().collection(COL_S).doc(`${p.id}_${emp.id}`);
    // se busca por consulta (no por get): leer un documento que no existe no lo permite la regla
    const propias = await db().collection(COL_S).where('empleadoId', '==', String(emp.id)).get();
    const pd = propias.docs.find(d => d.id === ref.id);
    const previa = { exists: !!pd, data: () => pd.data() };
    if (previa.exists && previa.data().estado === 'PENDIENTE') throw new Error('Ya enviaste esta solicitud: espera la respuesta');
    const del = window.firebase.firestore.FieldValue.delete;
    const notaTxt = String(nota || '').trim().slice(0, 160);
    if (previa.exists) await ref.update({ estado: 'PENDIENTE', nota: notaTxt, creada: ts(), resuelta_por: del(), resuelta_en: del(), motivo_rechazo: del() });
    else await ref.set({ proyectoId: p.id, proyecto_nombre: String(p.nombre || '').slice(0, 100), empleadoId: String(emp.id), empleado_nombre: String(emp.nombre || '').slice(0, 80),
      encargado_id: String(p.encargado_id), nota: notaTxt, estado: 'PENDIENTE', creada: ts() });
    const dest = [...new Set([String(p.encargado_id), ...(await idsTTHH())])].filter(x => x && x !== String(emp.id));
    const hoyClave = hoy.replace(/-/g, '');
    for (const t of dest) campana(t, 'Quiere unirse a un proyecto de campo', `${nombreCorto(emp.nombre)} (${emp.id}) pide unirse a ${p.nombre}`, p.id, `union_${emp.id}_${hoyClave}`).catch(() => { });
  }
  // Aprobar o rechazar (encargado o TTHH). Al aprobar, la persona entra a la cuadrilla del proyecto.
  async function resolverUnion(s, aprobar, quien, motivo) {
    const pref = db().collection(COL_P).doc(s.proyectoId), sref = db().collection(COL_S).doc(s.id);
    const ps = await pref.get(), p = ps.exists ? ps.data() : null;
    const hoy = hoyStr();
    if (aprobar && (!p || p.estado !== 'ACTIVO' || String(p.hasta || '') < hoy)) throw new Error('El proyecto ya no está activo: no se puede añadir a nadie');
    const yaEsta = !!p && (p.cuadrilla_ids || []).map(String).includes(String(s.empleadoId));
    const b = db().batch();
    const cambios = { estado: aprobar ? 'APROBADA' : 'RECHAZADA', resuelta_por: String(quien.id), resuelta_en: ts() };
    if (!aprobar && motivo) cambios.motivo_rechazo = String(motivo).trim().slice(0, 120);
    b.update(sref, cambios);
    if (aprobar && !yaEsta) {
      const AU = window.firebase.firestore.FieldValue.arrayUnion;
      b.update(pref, { cuadrilla: AU({ id: String(s.empleadoId), nombre: String(s.empleado_nombre || s.empleadoId) }), cuadrilla_ids: AU(String(s.empleadoId)) });
    }
    await b.commit();
    const fin = aprobar ? 'aprobó' : 'rechazó';
    const texto = aprobar ? `Ya constas en el proyecto ${s.proyecto_nombre}. Entra a Más → Campo y pulsa «Sigo en este proyecto» para registrar en modo Campo.`
      : `No se aprobó tu solicitud para unirte a ${s.proyecto_nombre}${motivo ? ': ' + String(motivo).trim().slice(0, 120) : ''}.`;
    campana(s.empleadoId, aprobar ? 'Te unieron a un proyecto de campo' : 'Solicitud de campo rechazada', texto, s.proyectoId, `union_${fin}_${s.empleadoId}_${hoy.replace(/-/g, '')}`).catch(() => { });
  }
  function pedirMotivo(titulo, alAceptar) {
    const ov = document.createElement('div'); ov.className = 'cp-modal';
    ov.innerHTML = `<div class="cp-modal-caja" role="dialog" aria-modal="true"><h3>${esc(titulo)}</h3>
      <label>Motivo (opcional, lo verá la persona)<input class="cp-input" id="cpMotivo" maxlength="120" autocomplete="off"></label>
      <div class="cp-modal-pie"><button type="button" class="cp-btn" data-x>Cancelar</button><button type="button" class="cp-btn cp-btn-peligro" data-ok>Rechazar</button></div></div>`;
    document.body.appendChild(ov);
    ov.querySelector('[data-x]').onclick = () => ov.remove();
    ov.querySelector('[data-ok]').onclick = () => { const m = ov.querySelector('#cpMotivo').value; ov.remove(); alAceptar(m); };
  }
  const estadoSol = s => s.estado === 'PENDIENTE' ? '<span class="cp-chip">Esperando respuesta</span>'
    : s.estado === 'APROBADA' ? '<span class="cp-chip cp-chip-ok">Aprobada</span>' : `<span class="cp-chip cp-chip-mal">Rechazada${s.motivo_rechazo ? ': ' + esc(s.motivo_rechazo) : ''}</span>`;
  // Tarjeta de una solicitud por resolver, con Aprobar / Rechazar
  function solTarjetaHtml(s) {
    return `<div class="cp-tarjeta"><div class="cp-tit">${esc(nombreCorto(s.empleado_nombre))} <span class="cp-peq">${esc(s.empleadoId)}</span></div>
      <div class="cp-sub">Quiere unirse a <b>${esc(s.proyecto_nombre)}</b>${s.nota ? ` · «${esc(s.nota)}»` : ''}</div>
      <div class="cp-acc"><button type="button" class="cp-btn cp-btn-ok" data-aprobar="${esc(s.id)}"><i class="fas fa-check"></i> Aprobar</button>
        <button type="button" class="cp-btn" data-rechazar="${esc(s.id)}"><i class="fas fa-xmark"></i> Rechazar</button></div></div>`;
  }
  // Conecta los botones Aprobar / Rechazar dentro de un contenedor
  function conectarSolicitudes(raiz, lista, quien, alTerminar) {
    const hallar = id => lista.find(s => s.id === id);
    const hacer = async (btn, s, aprobar, motivo) => {
      btn.disabled = true;
      try { await resolverUnion(s, aprobar, quien, motivo); toast(aprobar ? 'Persona añadida a la cuadrilla' : 'Solicitud rechazada', 'success'); if (alTerminar) alTerminar(); }
      catch (e) {
        btn.disabled = false;
        const permiso = e && (e.code === 'permission-denied' || /permission/i.test(e.message || ''));
        toast(permiso ? 'Firestore no lo permite todavía: falta publicar las reglas nuevas de Campo. Avisa a Sistemas.' : (e.message || 'No se pudo guardar'), 'error');
      }
    };
    raiz.querySelectorAll('[data-aprobar]').forEach(b => b.onclick = () => hacer(b, hallar(b.dataset.aprobar), true));
    raiz.querySelectorAll('[data-rechazar]').forEach(b => b.onclick = () => pedirMotivo('Rechazar la solicitud', m => hacer(b, hallar(b.dataset.rechazar), false, m)));
  }

  async function idsTTHH() {
    try {
      const s = await db().collection('configuracion').doc('permisos').get();
      return (s.exists && Array.isArray(s.data().tthh) ? s.data().tthh : []).map(x => String(x && x.id)).filter(Boolean);
    } catch (e) { return []; }
  }

  // ---------------------------------------------------------------- avisos (mínimos: nombre corto + ID, sin teléfonos)
  async function campana(para, titulo, texto, proyectoId, sufijo) {
    const FB = window.FirebaseBackend;
    if (!para || !FB || !FB.crearAvisoCampana) return;
    return FB.crearAvisoCampana({ para: String(para), tipo: 'campo_encargado', titulo, texto, enlace: { modulo: 'campo_proyecto', id: proyectoId }, clave: `campo_${proyectoId}_${sufijo}_${para}` });
  }
  async function whatsapp(emp, texto) {
    const WA = window.OpenWAService;
    if (!WA || !emp || !emp.telefono) return { ok: false, error: 'sin teléfono' };
    try { const r = await WA.enviarMensajeTexto(emp.telefono, texto); return { ok: !(r && r.ok === false) }; } catch (e) { return { ok: false }; }
  }
  async function avisarEncargado(p, quien) {
    const t = `Eres el encargado del proyecto de campo «${p.nombre}» (${p.cuadrilla.length} personas, ${fechaCorta(p.desde)} al ${fechaCorta(p.hasta)}).`;
    await campana(p.encargado_id, 'Proyecto de campo asignado', `${p.nombre} · ${p.cuadrilla.length} personas · designó ${nombreCorto(quien)}`, p.id, 'asigna').catch(() => { });
    const e = await leerEmpleado(p.encargado_id);
    await whatsapp(e, `📍 ${t}\n\nConfirma cada día con fotografías en la app TCONTROL → *Más* → *Campo*.`);
  }

  // ---------------------------------------------------------------- lectura de proyectos, fotos y marcaciones
  async function listarProyectos() {
    const snap = await db().collection(COL_P).get();
    return snap.docs.map(d => Object.assign({ id: d.id }, d.data())).sort((a, b) => String(b.desde).localeCompare(String(a.desde)));
  }
  async function fotosDia(pid, fecha) {
    const snap = await db().collection(COL_F).where('proyectoId', '==', pid).where('fecha', '==', fecha).get();
    return snap.docs.map(d => Object.assign({ id: d.id }, d.data())).sort((a, b) => msDe(a.ts_servidor) - msDe(b.ts_servidor));
  }
  async function diaDoc(pid, fecha) {
    const s = await db().collection(COL_D).doc(`${pid}_${fecha}`).get();
    return s.exists ? s.data() : null;
  }
  // Marcaciones del día de la cuadrilla (la dinámica de marcación no cambia: solo se leen)
  async function marcacionesDia(p, fecha) {
    const snap = await db().collection('registros').where('fecha', '==', fecha).get();
    const ids = new Set(p.cuadrilla_ids || []);
    const por = {};
    snap.forEach(d => {
      const r = d.data() || {};
      const id = String(r.empleadoId || '');
      if (!ids.has(id)) return;
      (por[id] = por[id] || []).push(r);
    });
    return por;
  }
  const entradaDe = regs => (regs || []).filter(r => /ENTRADA/i.test(r.tipo || '')).sort((a, b) => String(a.hora).localeCompare(String(b.hora)))[0] || null;

  // ---------------------------------------------------------------- estilos de la fila de foto
  // Una foto guardada sin señal y enviada después (diferida) no se compara con el reloj del servidor: se marca aparte
  function relojOk(f) {
    if (f.diferida) return true;
    const s = msDe(f.ts_servidor), c = msDe(f.ts_cliente);
    return !s || !c || Math.abs(s - c) <= DIF_RELOJ_MIN * 60000;
  }
  function nombreArchivo(f, proyecto) {
    const d = new Date(msDe(f.ts_cliente) || msDe(f.ts_servidor) || Date.now());
    return `${proyecto || 'campo'}_${f.fecha || fechaStr(d)}_${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`.replace(/[^A-Za-z0-9_-]+/g, '_') + '.jpg';
  }
  function fotoHtml(f, proyecto) {
    const mapa = f.lat != null && f.lng != null ? `https://www.google.com/maps?q=${f.lat},${f.lng}` : '';
    return `<figure class="cp-foto">
      <img src="${esc(f.foto)}" alt="Foto de campo" data-cp-ampliar>
      <figcaption>
        <b>${esc(horaDe(msDe(f.ts_cliente)) || horaDe(msDe(f.ts_servidor)))}</b>
        ${f.diferida ? `<span class="cp-chip" title="Se tomó sin internet y se envió cuando hubo señal">Sin internet al capturar · enviada ${esc(horaDe(msDe(f.ts_servidor)))}</span>` : ''}
        ${f.descripcion ? `<span class="cp-desc-txt">${esc(f.descripcion)}</span>` : ''}
        <a class="cp-desc" href="${esc(f.foto)}" download="${esc(nombreArchivo(f, proyecto))}" title="Descargar la foto original"><i class="fas fa-download"></i> Descargar</a>
        ${mapa ? `<a href="${mapa}" target="_blank" rel="noopener"><i class="fas fa-location-dot"></i> ${(+f.lat).toFixed(5)}, ${(+f.lng).toFixed(5)}</a>` : '<span class="cp-mal">Sin ubicación</span>'}
        ${f.precision != null ? `<span class="cp-peq">±${Math.round(f.precision)} m</span>` : ''}
        ${relojOk(f) ? '' : '<span class="cp-mal" title="La hora del teléfono no coincide con la del servidor">⚠ reloj distinto</span>'}
      </figcaption></figure>`;
  }
  function ampliar(src) {
    const o = document.createElement('div');
    o.className = 'cp-lightbox';
    o.innerHTML = `<img src="${esc(src)}" alt="">`;
    o.addEventListener('click', () => o.remove());
    document.body.appendChild(o);
  }
  function delegarAmpliar(cont) {
    cont.addEventListener('click', e => { const i = e.target.closest('[data-cp-ampliar]'); if (i) ampliar(i.src); });
  }

  // ================================================================ PANEL DEL SUPERVISOR
  function montarPanel(cont, opts) {
    const usuario = opts.usuario || {};
    const leerPref = k => { try { return localStorage.getItem(k); } catch (e) { return null; } };
    const guardarPref = (k, v) => { try { localStorage.setItem(k, v); } catch (e) { } };
    // Borrar proyectos (con sus fotos) es solo del Admin Master y los supervisores admin; TTHH puede cerrarlos
    const st = {
      proyectos: [], puede: false, abierto: null, fecha: hoyStr(), admin: !!opts.admin || String(usuario.id) === '1058',
      tab: ['cerradas', 'comercial'].includes(leerPref('cp_tab')) ? leerPref('cp_tab') : 'activas', q: '', filtro: 'todas', fotos: {}, emps: []
    };
    cont.classList.add('cp-raiz');
    if (!cont._cpDelegado) { delegarAmpliar(cont); cont._cpDelegado = true; }

    async function cargar() {
      cont.innerHTML = (typeof tcEsq === 'function') ? tcEsq('tarjetas', 3) : '<div class="cp-vacio"><i class="fas fa-spinner fa-spin"></i> Cargando proyectos de campo…</div>';
      try {
        st.puede = await puedeGestionar(usuario.id, opts.admin);
        st.proyectos = await listarProyectos();
        st.sync = await leerSyncOdoo();
        st.sols = st.puede ? await solicitudesPendientes().catch(() => []) : [];
      } catch (e) { cont.innerHTML = `<div class="cp-vacio cp-mal">No se pudieron cargar los proyectos: ${esc(e.message || e)}</div>`; return; }
      try { st.fotos = await fotosDeEmpleados(); } catch (e) { st.fotos = {}; }   // sin fotos se muestran las iniciales
      try { st.emps = await empleados(); } catch (e) { st.emps = []; }
      // Abierto desde un aviso de la campana (modulo 'campo_proyecto')
      if (window.__cpEnlacePendiente && window.__cpEnlacePendiente.id) { st.abierto = window.__cpEnlacePendiente.id; window.__cpEnlacePendiente = null; }
      if (st.abierto) { const p = st.proyectos.find(x => x.id === st.abierto); if (p) return detalle(p); st.abierto = null; }
      lista();
    }

    // ---------------------------------------------------------------- listado: pestañas, búsqueda y tarjetas
    function tarjeta(p) {
      const e = estadoProyecto(p), n = partirNombre(p), c = p.cuadrilla || [], sin = sinEncargado(p) && !esCerrado(p);
      // La cuadrilla se muestra sin el encargado (ya tiene su propio bloque) y con las fotos separadas, sin pisarse
      const resto = c.filter(x => String(x.id) !== String(p.encargado_id));
      const MAX = 6;
      const equipo = resto.slice(0, MAX).map(x => avatarHtml(x.id, x.nombre, 'm', st.fotos, rolDePersona(p, x.id))).join('')
        + (resto.length > MAX ? `<span class="cp-av cp-av-m cp-av-mas" title="${resto.length - MAX} más">+${resto.length - MAX}</span>` : '');
      const lugar = String(p.lugar || '').replace(/\s*·\s*OV\d+\s*$/i, '');   // la OV ya está en la esquina
      return `<button type="button" class="cp-card cp-e-${e.clave}${sin ? ' cp-e-sin' : ''}" data-abrir="${esc(p.id)}">
        ${esquinaIds(p, n)}
        <div class="cp-card-top"><span class="cp-estado cp-estado-${e.clave}">${esc(e.txt)}</span>${sin ? '<span class="cp-estado cp-estado-sin"><i class="fas fa-user-tie"></i> Por designar</span>' : ''}${p.origen === 'odoo' ? '<span class="cp-odoo" title="Se sincroniza con Odoo">Odoo</span>' : ''}</div>
        <div class="cp-card-tit">${esc(n.titulo)}</div>
        <div class="cp-card-datos">
          <span class="cp-dato"><i class="fas fa-location-dot"></i>${esc(lugar || 'Sin lugar indicado')}</span>
          <span class="cp-dato"><i class="fas fa-calendar-days"></i>${fechaCorta(p.desde)} – ${fechaCorta(p.hasta)}</span>
        </div>
        <div class="cp-card-pie">
          <div class="cp-pie-col cp-pie-enc"><span class="cp-pie-lbl">Encargado</span>
            ${sinEncargado(p) ? '<span class="cp-enc-vacio"><i class="fas fa-user-tie"></i> Sin encargado</span>'
              : `<div class="cp-enc">${avatarHtml(p.encargado_id, p.encargado_nombre, 'm', st.fotos, 'encargado')}<b class="cp-enc-nombre">${esc(nombreCorto(p.encargado_nombre))}</b></div>`}</div>
          <div class="cp-pie-col cp-pie-eq"><span class="cp-pie-lbl">Cuadrilla · ${resto.length}</span>
            <div class="cp-equipo">${equipo || '<span class="cp-peq">Sin más personal</span>'}</div></div>
        </div></button>`;
    }

    // Proyectos de la pestaña actual, con búsqueda y filtro aplicados y en el orden que conviene verlos
    function visibles() {
      const act = st.tab === 'activas';
      let l = st.proyectos.filter(p => act ? !esCerrado(p) : esCerrado(p));
      const cuentas = { todas: l.length, curso: 0, proximo: 0, sin: 0 };
      l.forEach(p => { const k = estadoProyecto(p).clave; if (k === 'curso') cuentas.curso++; if (k === 'proximo') cuentas.proximo++; if (sinEncargado(p)) cuentas.sin++; });
      if (act && st.filtro !== 'todas') l = l.filter(p => st.filtro === 'sin' ? sinEncargado(p) : estadoProyecto(p).clave === st.filtro);
      const q = norm(st.q).split(/\s+/).filter(Boolean);
      if (q.length) l = l.filter(p => { const t = norm([p.nombre, p.lugar, p.ov, p.os, p.cliente, p.encargado_nombre, (p.cuadrilla || []).map(x => x.nombre).join(' ')].join(' ')); return q.every(w => t.indexOf(w) >= 0); });
      const orden = p => (sinEncargado(p) ? 0 : estadoProyecto(p).clave === 'curso' ? 1 : 2);
      l.sort(act ? (a, b) => orden(a) - orden(b) || String(a.desde).localeCompare(String(b.desde))
                 : (a, b) => String(b.hasta).localeCompare(String(a.hasta)));
      return { lista: l, cuentas };
    }

    function pintar() {
      const { lista: l, cuentas } = visibles();
      const act = st.tab === 'activas';
      const f = cont.querySelector('#cpFiltros');
      if (f) {
        f.hidden = !act;
        f.innerHTML = [['todas', 'Todas', cuentas.todas], ['curso', 'En curso', cuentas.curso], ['proximo', 'Próximas', cuentas.proximo], ['sin', 'Por designar', cuentas.sin]]
          .map(([k, t, n]) => `<button type="button" class="cp-filtro${st.filtro === k ? ' on' : ''}${k === 'sin' && n ? ' cp-filtro-alerta' : ''}" data-filtro="${k}">${t} <span>${n}</span></button>`).join('');
        f.querySelectorAll('[data-filtro]').forEach(b => b.onclick = () => { st.filtro = b.dataset.filtro; pintar(); });
      }
      const g = cont.querySelector('#cpGrid');
      if (!g) return;
      if (st.tab === 'comercial') return pintarComercial(g);
      if (l.length) g.innerHTML = l.map(tarjeta).join('');
      else {
        const hayFiltro = st.q.trim() || (act && st.filtro !== 'todas');
        g.innerHTML = `<div class="cp-vacio cp-vacio-grande"><i class="fas ${hayFiltro ? 'fa-magnifying-glass' : act ? 'fa-helmet-safety' : 'fa-box-archive'}"></i>
          <b>${hayFiltro ? 'Ningún proyecto coincide' : act ? 'No hay proyectos de campo vigentes' : 'Todavía no hay proyectos cerrados'}</b>
          <span>${hayFiltro ? 'Prueba con otra búsqueda o quita el filtro.' : act ? 'Los nuevos servicios de Odoo aparecerán aquí solos.' : 'Cuando un servicio termine, pasará aquí.'}</span></div>`;
      }
      g.querySelectorAll('[data-abrir]').forEach(b => b.onclick = () => { st.abierto = b.dataset.abrir; st.fecha = hoyStr(); detalle(st.proyectos.find(p => p.id === st.abierto)); });
    }

    // ---------------------------------------------------------------- Visita comercial: lista de perfiles que visitan clientes
    // Quien está en la lista registra entrada y salida fuera de la empresa en la app como «Visita comercial» (modo CAMPO, sin permiso ni fechas).
    function pintarComercial(g) {
      const q = norm(st.q).split(/\s+/).filter(Boolean);
      const coincide = e => !q.length || q.every(w => norm([e.nombre, e.id, e.cargo, e.area].join(' ')).indexOf(w) >= 0);
      const lis = st.emps.filter(e => e.visita_comercial && e.activo).filter(coincide);
      const fila = e => `<div class="cp-vc-fila">${avatarHtml(e.id, e.nombre, 's', st.fotos)}
          <div class="cp-vc-dato"><b>${esc(e.nombre)}</b><span>ID ${esc(e.id)}${e.cargo ? ' · ' + esc(e.cargo) : ''}${e.area ? ' · ' + esc(e.area) : ''}</span></div>
          ${st.puede ? `<button type="button" class="cp-btn" data-quitar="${esc(e.id)}" title="Quitar de la lista"><i class="fas fa-user-minus"></i> Quitar</button>` : ''}</div>`;
      g.innerHTML = `<div class="cp-vc">
          <p class="cp-vc-info"><i class="fas fa-briefcase"></i> Perfiles comerciales que visitan clientes fuera de la empresa. Quien está en esta lista registra su <b>entrada y salida</b> desde la app como <b>Visita comercial</b>, en cualquier lugar, sin pedir permiso ni fechas. Se guarda su ubicación GPS.</p>
          ${st.puede ? `<div class="cp-vc-agregar"><label class="cp-buscar"><i class="fas fa-user-plus"></i><input type="search" id="cpVcBuscar" placeholder="Agregar a la lista: buscar por nombre o ID…" autocomplete="off"></label><div id="cpVcSug" class="cp-vc-sug"></div></div>` : '<p class="cp-vc-info">Solo un supervisor administrador o Talento Humano puede cambiar esta lista.</p>'}
          <div class="cp-vc-lista">${lis.length ? lis.map(fila).join('') : `<div class="cp-vacio cp-vacio-grande"><i class="fas fa-briefcase"></i><b>${st.q.trim() ? 'Nadie coincide con la búsqueda' : 'Todavía no hay personas en la lista'}</b><span>${st.puede && !st.q.trim() ? 'Usa el buscador de arriba para agregar a los ingenieros comerciales.' : ''}</span></div>`}</div></div>`;
      g.querySelectorAll('[data-quitar]').forEach(b => b.onclick = () => cambiarComercial(b.dataset.quitar, false));
      const bus = g.querySelector('#cpVcBuscar'), sug = g.querySelector('#cpVcSug');
      if (bus) bus.oninput = () => {
        const w = norm(bus.value).split(/\s+/).filter(Boolean);
        if (!w.length) { sug.innerHTML = ''; return; }
        const c = st.emps.filter(e => e.activo && !e.visita_comercial && String(e.tipo_personal).toUpperCase() !== 'EXTERNO' && !/^9\d{3}$/.test(e.id)
          && w.every(x => norm([e.nombre, e.id, e.cargo].join(' ')).indexOf(x) >= 0)).slice(0, 8);
        sug.innerHTML = c.length ? c.map(e => `<button type="button" class="cp-vc-op" data-add="${esc(e.id)}">${avatarHtml(e.id, e.nombre, 's', st.fotos)}<span class="cp-vc-txt"><b>${esc(e.nombre)}</b><small>ID ${esc(e.id)}${e.cargo ? ' · ' + esc(e.cargo) : ''}</small></span><i class="fas fa-plus"></i></button>`).join('')
          : '<div class="cp-vc-nada">Nadie coincide (el personal externo no aplica).</div>';
        sug.querySelectorAll('[data-add]').forEach(b => b.onclick = () => cambiarComercial(b.dataset.add, true));
      };
    }

    async function cambiarComercial(id, valor) {
      if (!st.puede) return;
      const e = st.emps.find(x => x.id === String(id)); if (!e) return;
      if (!valor && !confirm('¿Quitar a ' + e.nombre + ' de Visita comercial? Ya no podrá registrar fuera de la empresa sin un permiso de campo.')) return;
      try {
        const res = await window.FirebaseBackend.asignarVisitaComercial({ empleadoId: e.id, habilitado: valor, supervisor: usuario.nombre || usuario.id });
        if (!res || res.error) throw new Error((res && res.error) || 'No se pudo guardar');
        e.visita_comercial = valor;
        toast(valor ? e.nombre + ' ya puede registrar como Visita comercial' : e.nombre + ' salió de Visita comercial', 'success');
        lista();
      } catch (err) { toast('No se pudo guardar: ' + (err.message || err), 'error'); }
    }

    function lista() {
      const nAct = st.proyectos.filter(p => !esCerrado(p)).length, nCer = st.proyectos.length - nAct;
      const sinEnc = st.proyectos.filter(p => !esCerrado(p) && sinEncargado(p)).length;
      const sy = st.sync;
      const syTxt = sy && sy.ultima_ejecucion
        ? `<span class="cp-sync"><i class="fas fa-rotate"></i> Odoo sincronizado ${esc(new Date(sy.ultima_ejecucion).toLocaleString('es-EC', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }))}` +
          `${(sy.errores || []).length ? ` · <b class="cp-mal">${sy.errores.length} error(es)</b>` : ''}</span>` : '';
      cont.innerHTML = `<div class="cp-cab"><div><h3><i class="fas fa-helmet-safety"></i> Campo</h3>
          <p>Personal en campo por proyecto, su encargado y las fotos que confirman el lugar de trabajo. Los proyectos se crean y actualizan solos desde Odoo.</p>${syTxt}${leyendaCascos()}</div>
          ${st.puede ? '<div class="cp-acc"><button type="button" class="cp-btn" data-sync title="Trae ahora de Odoo los servicios y su personal (si no, se hace solo cada hora)"><i class="fas fa-rotate"></i> Sincronizar con Odoo</button>' +
          '<button type="button" class="cp-btn cp-btn-pri" data-nuevo><i class="fas fa-plus"></i> Nuevo proyecto</button></div>' : ''}</div>
        ${(st.puede && sinEnc) ? `<div class="cp-aviso cp-aviso-clic" data-ir-sin><i class="fas fa-user-tie"></i> <span><b>${sinEnc} proyecto(s) sin encargado.</b> Ábrelo, pulsa <b>Editar</b> y designa a quien confirmará con fotos.</span> <u>Ver</u></div>` : ''}
        ${(st.puede && (st.sols || []).length) ? `<div class="cp-aviso cp-aviso-clic" data-ir-sol><i class="fas fa-user-plus"></i> <span><b>${st.sols.length} solicitud(es) para unirse a un proyecto.</b> El encargado también puede aprobarlas.</span> <u>Ver</u></div>` : ''}
        <div class="cp-tabs" role="tablist">
          <button type="button" role="tab" class="cp-tab${st.tab === 'activas' ? ' on' : ''}" data-tab="activas"><i class="fas fa-bolt"></i> Activas <span class="cp-cnt">${nAct}</span></button>
          <button type="button" role="tab" class="cp-tab${st.tab === 'cerradas' ? ' on' : ''}" data-tab="cerradas"><i class="fas fa-box-archive"></i> Cerradas <span class="cp-cnt">${nCer}</span></button>
          <button type="button" role="tab" class="cp-tab${st.tab === 'comercial' ? ' on' : ''}" data-tab="comercial"><i class="fas fa-briefcase"></i> Visita comercial <span class="cp-cnt">${st.emps.filter(e => e.visita_comercial && e.activo).length}</span></button>
        </div>
        <div class="cp-barra">
          <label class="cp-buscar"><i class="fas fa-magnifying-glass"></i><input type="search" id="cpBuscarPanel" placeholder="Buscar proyecto, OV, cliente o persona…" value="${esc(st.q)}" autocomplete="off"></label>
          <div class="cp-filtros" id="cpFiltros"></div>
        </div>
        <div class="cp-grid" id="cpGrid"></div>`;
      cont.querySelectorAll('[data-tab]').forEach(b => b.onclick = () => {
        st.tab = b.dataset.tab; guardarPref('cp_tab', st.tab);
        cont.querySelectorAll('[data-tab]').forEach(x => x.classList.toggle('on', x === b));
        pintar();
      });
      const q = cont.querySelector('#cpBuscarPanel'); q.oninput = () => { st.q = q.value; pintar(); };
      const n = cont.querySelector('[data-nuevo]'); if (n) n.onclick = () => editor(null);
      const sy2 = cont.querySelector('[data-sync]'); if (sy2) sy2.onclick = () => sincronizarAhora(sy2);
      const irSol = cont.querySelector('[data-ir-sol]'); if (irSol) irSol.onclick = () => modalSolicitudes();
      const ir = cont.querySelector('[data-ir-sin]'); if (ir) ir.onclick = () => { st.tab = 'activas'; st.filtro = 'sin'; guardarPref('cp_tab', 'activas'); lista(); };
      pintar();
    }

    // Solicitudes de personas que piden unirse a un proyecto (el panel las ve todas)
    function modalSolicitudes() {
      const ov = document.createElement('div'); ov.className = 'cp-modal';
      ov.innerHTML = `<div class="cp-modal-caja" role="dialog" aria-modal="true"><h3>Solicitudes para unirse a un proyecto</h3>
        <div class="cp-grid">${st.sols.map(solTarjetaHtml).join('') || '<div class="cp-vacio">No hay solicitudes pendientes</div>'}</div>
        <div class="cp-modal-pie"><button type="button" class="cp-btn" data-x>Cerrar</button></div></div>`;
      document.body.appendChild(ov);
      ov.querySelector('[data-x]').onclick = () => ov.remove();
      conectarSolicitudes(ov, st.sols, usuario, () => { ov.remove(); cargar(); });
    }

    // Botón «Sincronizar con Odoo»: pide al servidor la misma sincronización que corre cada hora, con tu sesión de seguridad
    async function sincronizarAhora(btn) {
      const html = btn.innerHTML; btn.disabled = true; btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Sincronizando…';
      const fin = () => { btn.disabled = false; btn.innerHTML = html; };
      try {
        let idToken = '';
        try { const u = window.firebase.auth().currentUser; if (u) idToken = await u.getIdToken(); } catch (e) { }
        if (!idToken) { fin(); return toast('Tu sesión de seguridad no está activa. Recarga la página y confirma tu contraseña.', 'warning'); }
        const r = await window.FirebaseBackend._post({ accion: 'campoSincronizarOdoo', idToken });
        if (!r || r.ok !== true) {
          fin();
          const motivo = r && r.error ? String(r.error) : '';
          // un servidor sin esta acción responde «API Key inválida» (la pasa a otra vía): se explica con claridad
          if (/API Key inv/i.test(motivo)) return toast('El servidor todavía no tiene esta función. Avisa a Sistemas.', 'error');
          return toast(motivo || (r && r.sinSesion && 'Tu sesión de seguridad no está activa. Recarga la página.') || 'No se pudo sincronizar con Odoo. Inténtalo de nuevo.', 'error');
        }
        const m = r.resumen || {}, errs = r.errores || [];
        toast(errs.length ? `Sincronizado con ${errs.length} error(es): ${String(errs[0]).slice(0, 120)}`
          : `Sincronizado con Odoo: ${Number(m.creados) || 0} nuevo(s), ${Number(m.actualizados) || 0} actualizado(s)`, errs.length ? 'warning' : 'success');
        await cargar();
      } catch (e) { fin(); toast('No se pudo sincronizar con Odoo: ' + (e.message || e), 'error'); }
    }

    // ---------------------------------------------------------------- detalle del proyecto
    const mueveDia = (f, n) => { const d = new Date(f + 'T12:00:00'); d.setDate(d.getDate() + n); return fechaStr(d); };
    const diaLargo = f => { const t = new Date(f + 'T12:00:00').toLocaleDateString('es-EC', { weekday: 'long', day: 'numeric', month: 'long' }); return t.charAt(0).toUpperCase() + t.slice(1); };

    async function detalle(p) {
      cont.innerHTML = (typeof tcEsq === 'function') ? tcEsq('lista', 4) : '<div class="cp-vacio"><i class="fas fa-spinner fa-spin"></i> Cargando el día…</div>';
      let fotos = [], marcas = {}, dia = null;
      try { [fotos, marcas, dia] = await Promise.all([fotosDia(p.id, st.fecha), marcacionesDia(p, st.fecha), diaDoc(p.id, st.fecha)]); }
      catch (e) { toast('No se pudo leer el día: ' + (e.message || e), 'error'); }
      const e = estadoProyecto(p), n = partirNombre(p), c = p.cuadrilla || [];
      const personas = c.map(x => {
        const regs = marcas[x.id] || [], ent = entradaDe(regs);
        const campo = regs.some(r => String(r.modo || '').toUpperCase() === 'CAMPO');
        const porNota = (p.por_nota_ids || []).indexOf(x.id) >= 0;
        const rol = rolDePersona(p, x.id);
        const soloHosp = (p.solo_hospedaje_ids || []).indexOf(x.id) >= 0;
        return `<div class="cp-persona${ent || esExterno(x.id) ? '' : ' cp-persona-no'}">${avatarHtml(x.id, x.nombre, 'l', st.fotos, rol)}
          <div class="cp-persona-txt"><b>${esc(nombreCorto(x.nombre))}</b>
            <span class="cp-peq">${esc(x.id)} · <b class="cp-rol cp-rol-${rol}">${ROLES_CASCO[rol]}</b>${porNota ? ' · <span class="cp-chip cp-chip-odoo" title="Nombrado en la nota del servicio en Odoo, no en la lista de personal">por nota</span>' : ''}${esExterno(x.id) ? ' · <span class="cp-chip cp-chip-ext" title="Colaborador externo (personal de apoyo, no es de planta)"><i class="fas fa-user-tag"></i> externo</span>' : ''}${soloHosp ? ' · <span class="cp-chip cp-chip-hosp" title="En Odoo consta solo en el hospedaje, no en el requerimiento de personal: ya se avisó a TTHH para que lo corrijan"><i class="fas fa-bed"></i> solo hospedaje</span>' : ''}</span></div>
          ${ent ? `<span class="cp-pill cp-pill-ok"><i class="fas fa-check"></i> ${esc(String(ent.hora).slice(0, 5))}${campo ? ' · Campo' : ''}</span>` : esExterno(x.id) ? '<span class="cp-pill cp-pill-ext" title="El personal externo no necesita marcar asistencia">No requiere marcar</span>' : '<span class="cp-pill cp-pill-no">Sin marcar</span>'}</div>`;
      }).join('');
      const obligados = c.filter(x => !esExterno(x.id));   // los externos no cuentan para «marcaron»
      const marcaron = obligados.filter(x => entradaDe(marcas[x.id])).length;
      const esHoy = st.fecha === hoyStr();
      cont.innerHTML = `<button type="button" class="cp-btn cp-btn-atras" data-volver><i class="fas fa-arrow-left"></i> Proyectos</button>
        <div class="cp-hero cp-e-${e.clave}">
          ${esquinaIds(p, n)}
          <div class="cp-card-top"><span class="cp-estado cp-estado-${e.clave}">${esc(e.txt)}</span>${p.origen === 'odoo' ? '<span class="cp-odoo" title="Se sincroniza con Odoo">Odoo</span>' : ''}</div>
          <h3 class="cp-hero-tit">${esc(n.titulo)}</h3>
        </div>

        <section class="cp-seccion">
          <h4 class="cp-h4"><i class="fas fa-clipboard-check"></i> Seguimiento del día</h4>
          <div class="cp-diaNav"><button type="button" class="cp-btn cp-btn-icono" data-dia="-1" aria-label="Día anterior"><i class="fas fa-chevron-left"></i></button>
            <div class="cp-dia-centro"><b>${esc(diaLargo(st.fecha))}</b><input type="date" class="cp-input cp-input-fecha" value="${esc(st.fecha)}" data-fecha aria-label="Elegir fecha"></div>
            <button type="button" class="cp-btn cp-btn-icono" data-dia="1" aria-label="Día siguiente"><i class="fas fa-chevron-right"></i></button>
            ${esHoy ? '' : '<button type="button" class="cp-btn" data-hoy>Hoy</button>'}</div>
          <div class="cp-kpis">
            <div class="cp-kpi"><i class="fas fa-user-check"></i><div><b>${marcaron}<small>/${obligados.length}</small></b><span>marcaron</span></div></div>
            <div class="cp-kpi"><i class="fas fa-camera"></i><div><b>${fotos.length}</b><span>fotos</span></div></div>
            <div class="cp-kpi ${dia ? 'cp-kpi-ok' : 'cp-kpi-no'}"><i class="fas ${dia ? 'fa-circle-check' : 'fa-circle-xmark'}"></i><div><b>${dia ? 'Confirmado' : 'Sin confirmar'}</b><span>lugar de trabajo${dia ? ' · ' + esc(horaDe(msDe(dia.confirmado_en))) : ''}</span></div></div>
          </div>
        </section>

        ${!window.TcPestanas ? '' : window.TcPestanas.barra('campo', [
          { id: 'cuadrilla', texto: 'Cuadrilla', icono: 'fa-users', n: c.length },
          { id: 'fotos', texto: 'Fotos', icono: 'fa-images', n: fotos.length },
          { id: 'proyecto', texto: 'Proyecto', icono: 'fa-circle-info' }])}
        <section data-pest="cuadrilla" class="cp-seccion">
          <h4 class="cp-h4"><i class="fas fa-users"></i> Cuadrilla <span class="cp-peq">(${c.length})</span></h4>
          ${leyendaCascos()}
          <div class="cp-personas">${personas || '<div class="cp-vacio">Sin personal asignado</div>'}</div>
          ${(p.solo_hospedaje_ids || []).length ? `<p class="cp-nota cp-nota-hosp"><i class="fas fa-bed"></i> ${(p.solo_hospedaje_ids || []).length === 1 ? 'Una persona consta' : (p.solo_hospedaje_ids || []).length + ' personas constan'} solo en el hospedaje de Odoo y se añadió a la cuadrilla. TTHH ya fue avisado para que la incluyan en el requerimiento de personal de la OS; cuando lo hagan, esta marca desaparece sola.</p>` : ''}
          ${(p.sin_ficha || []).length ? `<p class="cp-nota cp-nota-mal"><i class="fas fa-user-slash"></i> En Odoo pero sin ficha de empleado (no entran a la cuadrilla hasta que tengan ficha): ${esc(p.sin_ficha.map(nombreCorto).join(', '))}</p>` : ''}
        </section>

        <section data-pest="fotos" class="cp-seccion">
          <h4 class="cp-h4"><i class="fas fa-images"></i> Fotografías <span class="cp-peq">(${fotos.length})</span></h4>
          ${fotos.length ? `<div class="cp-fotos">${fotos.map(f => fotoHtml(f, p.nombre)).join('')}</div>` : `<div class="cp-vacio"><i class="fas fa-camera"></i> Sin fotografías el ${esc(fechaCorta(st.fecha))}.</div>`}
        </section>

        <section data-pest="proyecto" class="cp-seccion">
          <h4 class="cp-h4"><i class="fas fa-circle-info"></i> Datos del proyecto</h4>
          <dl class="cp-datos">
            <div><dt>Orden de venta</dt><dd>${esc(p.ov || '—')}</dd></div>
            <div><dt>Orden de servicio</dt><dd>${esc(n.os || '—')}</dd></div>
            <div><dt>Cliente</dt><dd>${esc(p.cliente || '—')}</dd></div>
            <div><dt>Lugar</dt><dd>${esc(p.lugar || '—')}</dd></div>
            <div><dt>Fechas</dt><dd>${fechaCorta(p.desde)} – ${fechaCorta(p.hasta)}</dd></div>
            <div><dt>Origen</dt><dd>${p.origen === 'odoo' ? '<i class="fas fa-link"></i> Odoo · se actualiza solo' : 'Creado a mano'}</dd></div>
          </dl>
          ${p.notas_odoo ? `<p class="cp-nota"><b>Nota del servicio en Odoo:</b> ${esc(p.notas_odoo)}</p>` : ''}
          ${p.origen === 'odoo' ? '<p class="cp-nota"><i class="fas fa-link"></i> Las fechas y el personal vienen de Odoo y se actualizan solos; el encargado, el tipo de cada persona y las fotos los manejas aquí.</p>' : ''}
        </section>

        <section data-pest="proyecto" class="cp-seccion cp-seccion-enc">
          <h4 class="cp-h4"><i class="fas fa-user-tie"></i> Encargado del proyecto</h4>
          <div class="cp-hero-pie cp-hero-pie-sin-linea">
            <div class="cp-enc cp-enc-grande">${sinEncargado(p) ? '<span class="cp-enc-vacio"><i class="fas fa-user-tie"></i> Sin encargado: falta designarlo</span>'
              : `${avatarHtml(p.encargado_id, p.encargado_nombre, 'l', st.fotos, 'encargado')}<span class="cp-enc-txt"><small>Confirma el lugar de trabajo con fotos</small><b>${esc(nombreCorto(p.encargado_nombre))}</b></span>`}</div>
            <div class="cp-acc">${st.puede ? `<button type="button" class="cp-btn${sinEncargado(p) ? ' cp-btn-pri' : ''}" data-editar><i class="fas fa-pen"></i> ${sinEncargado(p) ? 'Designar encargado' : 'Editar'}</button>` : ''}
              ${st.admin ? '<button type="button" class="cp-btn cp-btn-peligro-suave" data-eliminar><i class="fas fa-trash"></i> Eliminar</button>' : ''}</div>
          </div>
        </section>`;
      if (window.TcPestanas) window.TcPestanas.montar(cont, 'campo');
      cont.querySelector('[data-volver]').onclick = () => { st.abierto = null; lista(); };
      const irA = f => { if (f) { st.fecha = f; detalle(p); } };
      cont.querySelector('[data-fecha]').onchange = ev => irA(ev.target.value);
      cont.querySelectorAll('[data-dia]').forEach(b => b.onclick = () => irA(mueveDia(st.fecha, Number(b.dataset.dia))));
      const hoy = cont.querySelector('[data-hoy]'); if (hoy) hoy.onclick = () => irA(hoyStr());
      const ed = cont.querySelector('[data-editar]'); if (ed) ed.onclick = () => editor(p);
      const el = cont.querySelector('[data-eliminar]'); if (el) el.onclick = () => eliminar(p);
    }

    // ---- eliminar proyecto (solo admin). Validaciones: se revisa qué se perdería, si hay fotos o días confirmados se exige
    // escribir el nombre del proyecto, se borra por lotes (fotos → días → proyecto, para poder reintentar si se corta) y
    // queda un registro en «logs». Las reglas de Firestore repiten la restricción: solo master y admin borran campo_*.
    async function eliminar(p) {
      if (!st.admin) return toast('Solo el Admin Master o un supervisor admin puede eliminar proyectos', 'warning');
      let nDias = 0, hayFotos = false, fotosDias = 0;
      try {
        const [dsnap, fsnap] = await Promise.all([
          db().collection(COL_D).where('proyectoId', '==', p.id).get(),
          db().collection(COL_F).where('proyectoId', '==', p.id).limit(1).get()]);
        nDias = dsnap.size; dsnap.forEach(d => { fotosDias += Number(d.data().fotos) || 0; }); hayFotos = !fsnap.empty;
      } catch (e) { return toast('No se pudo revisar el proyecto antes de eliminarlo: ' + (e.message || e), 'error'); }
      const hayDatos = hayFotos || nDias > 0;
      const ov = document.createElement('div');
      ov.className = 'cp-modal';
      ov.innerHTML = `<div class="cp-modal-caja" role="dialog" aria-modal="true">
        <h3><i class="fas fa-triangle-exclamation" style="color:#dc2626"></i> Eliminar proyecto</h3>
        <p style="margin:0;font-size:13px">Vas a eliminar <b>${esc(p.nombre)}</b> (encargado: ${esc(nombreCorto(p.encargado_nombre))}, ${fechaCorta(p.desde)} – ${fechaCorta(p.hasta)}).</p>
        <ul class="cp-lista-elim">
          <li>${hayFotos ? `<b>Tiene fotografías${fotosDias ? ` (unas ${fotosDias} según las confirmaciones)` : ''}</b>: se borrarán todas.` : 'No tiene fotografías.'}</li>
          <li>${nDias ? `<b>${nDias} día(s) confirmado(s)</b> por el encargado se borrarán.` : 'No tiene días confirmados.'}</li>
          <li>Las marcaciones de asistencia del personal <b>no se tocan</b>.</li></ul>
        <div class="cp-aviso">No se puede deshacer. Si el proyecto ya terminó, mejor ciérralo (Editar → «Proyecto cerrado») y conserva las fotos.${hayFotos ? ' Si vas a usar alguna foto, descárgala antes.' : ''}</div>
        ${hayDatos ? `<label>Para confirmar, escribe el nombre del proyecto: <b>${esc(p.nombre)}</b><input class="cp-input" id="cpConfirmaNombre" autocomplete="off" placeholder="Nombre del proyecto"></label>` : ''}
        <div class="cp-modal-pie"><button type="button" class="cp-btn" data-x>Cancelar</button><button type="button" class="cp-btn cp-btn-peligro" data-ok${hayDatos ? ' disabled' : ''}><i class="fas fa-trash"></i> Eliminar definitivamente</button></div></div>`;
      document.body.appendChild(ov);
      const ok = ov.querySelector('[data-ok]'), caja = ov.querySelector('#cpConfirmaNombre');
      const igual = () => !caja || norm(caja.value).trim() === norm(p.nombre).trim();
      if (caja) { caja.oninput = () => { ok.disabled = !igual(); }; caja.focus(); }
      ov.querySelector('[data-x]').onclick = () => ov.remove();
      ok.onclick = async () => {
        if (!igual()) return;
        ok.disabled = true; ov.querySelector('[data-x]').disabled = true; ok.textContent = 'Eliminando…';
        const borraLote = async (col) => {
          let n = 0;
          for (let i = 0; i < 500; i++) {   // tope de seguridad
            const s = await db().collection(col).where('proyectoId', '==', p.id).limit(20).get();
            if (s.empty) break;
            const b = db().batch(); s.docs.forEach(d => b.delete(d.ref)); await b.commit(); n += s.size;
          }
          return n;
        };
        try {
          const fotos = await borraLote(COL_F);
          const dias = await borraLote(COL_D);
          await db().collection(COL_P).doc(p.id).delete();
          db().collection('logs').add({ tipo: 'CAMPO_PROYECTO_ELIMINADO', proyectoId: p.id, nombre: p.nombre, encargado_id: p.encargado_id, fotos, dias,
            por: usuario.id, fecha: new Date().toISOString(), timestamp: window.firebase.firestore.FieldValue.serverTimestamp() }).catch(() => { });
          ov.remove(); toast(`Proyecto eliminado (${fotos} foto(s), ${dias} día(s))`, 'success');
          st.abierto = null; cargar();
        } catch (e) {
          ok.disabled = !igual(); ov.querySelector('[data-x]').disabled = false; ok.innerHTML = '<i class="fas fa-trash"></i> Eliminar definitivamente';
          const permiso = e && (e.code === 'permission-denied' || /permission/i.test(e.message || ''));
          toast(permiso ? 'Firestore no permite borrar: faltan publicar las reglas nuevas de Campo (borrado solo para admin).' : 'No se pudo eliminar: ' + (e.message || e), 'error');
        }
      };
    }

    // ---- editor de proyecto (TTHH / supervisor admin)
    async function editor(p) {
      const emps = (await empleados()).filter(e => e.activo);
      const nuevo = !p;
      const d = p ? JSON.parse(JSON.stringify(p)) : { nombre: '', lugar: '', desde: hoyStr(), hasta: hoyStr(), estado: 'ACTIVO', encargado_id: '', encargado_nombre: '', cuadrilla: [] };
      const sel = new Map((d.cuadrilla || []).map(c => [c.id, c.nombre]));
      const tipos = Object.assign({}, d.tipos || {});   // id → 'ingeniero' (el resto son operadores)
      let encId = d.encargado_id || '';   // el encargado se elige con un clic entre las personas de la cuadrilla
      const ov = document.createElement('div');
      ov.className = 'cp-modal';
      ov.innerHTML = `<div class="cp-modal-caja" role="dialog" aria-modal="true">
        <h3>${nuevo ? 'Nuevo proyecto de campo' : 'Editar proyecto'}</h3>
        ${d.origen === 'odoo' ? '<div class="cp-aviso"><i class="fas fa-link"></i> Este proyecto se sincroniza con Odoo: nombre, lugar, fechas y personal se actualizan solos cuando cambian allá. Lo que añadas a mano se conserva; quien venga de Odoo solo se quita quitándolo en Odoo. Aquí designas al encargado.</div>' : ''}
        <label>Nombre del proyecto<input class="cp-input" id="cpNombre" maxlength="80" value="${esc(d.nombre)}"></label>
        <label>Lugar / referencia<input class="cp-input" id="cpLugar" maxlength="120" value="${esc(d.lugar)}"></label>
        <div class="cp-fila2"><label>Desde<input type="date" class="cp-input" id="cpDesde" value="${esc(d.desde)}"></label>
          <label>Hasta<input type="date" class="cp-input" id="cpHasta" value="${esc(d.hasta)}"></label></div>
        <div class="cp-enc-sel"><span class="cp-enc-sel-t">Encargado de confirmar (con fotografías)</span><div id="cpEncLista"></div></div>
        <label>Cuadrilla <span class="cp-peq" id="cpCuenta"></span><input class="cp-input" id="cpBuscar" placeholder="Buscar por nombre, ID o área…"></label>
        <div class="cp-lista" id="cpLista"></div>
        ${nuevo ? '' : `<label class="cp-check"><input type="checkbox" id="cpCerrar"${d.estado === 'CERRADO' ? ' checked' : ''}> Proyecto cerrado</label>`}
        <div class="cp-modal-pie"><button type="button" class="cp-btn" data-x>Cancelar</button><button type="button" class="cp-btn cp-btn-pri" data-ok>Guardar</button></div></div>`;
      document.body.appendChild(ov);
      const $ = s => ov.querySelector(s);
      // Solo se ofrece a las personas asignadas al proyecto (la cuadrilla); un clic elige o quita al encargado
      const pintarEnc = () => {
        const ids = [...sel.keys()]; if (encId && !sel.has(encId)) ids.unshift(encId);
        const nom = id => sel.get(id) || (emps.find(e => e.id === id) || {}).nombre || d.encargado_nombre || id;
        $('#cpEncLista').innerHTML = ids.length ? ids.map(id => `<button type="button" class="cp-chip-enc${id === encId ? ' cp-chip-enc-on' : ''}" data-enc="${esc(id)}" aria-pressed="${id === encId}">${avatarHtml(id, nom(id), 's', st.fotos, id === encId ? 'encargado' : '')}<span>${esc(nombreCorto(nom(id)))}</span> <span class="cp-peq">${esc(id)}</span></button>`).join('')
          : '<span class="cp-peq">Primero elige la cuadrilla abajo; aquí podrás elegir al encargado con un clic.</span>';
      };
      $('#cpEncLista').onclick = e => { const b = e.target.closest('[data-enc]'); if (!b) return; encId = encId === b.dataset.enc ? '' : b.dataset.enc; pintarEnc(); };
      const pintar = () => {
        const q = norm($('#cpBuscar').value);
        const vis = emps.filter(e => sel.has(e.id) || !q || norm(`${e.nombre} ${e.id} ${e.area}`).includes(q)).slice(0, 80);
        $('#cpLista').innerHTML = vis.map(e => `<div class="cp-item-fila"><label class="cp-item"><input type="checkbox" data-id="${esc(e.id)}"${sel.has(e.id) ? ' checked' : ''}> ${avatarHtml(e.id, e.nombre, 's', st.fotos)} <span class="cp-item-nom">${esc(e.nombre)} <span class="cp-peq">${esc(e.id)} · ${esc(e.area)}</span></span></label>` +
          `<select class="cp-tipo" data-tipo="${esc(e.id)}" title="Tipo de persona (casco)"${sel.has(e.id) ? '' : ' hidden'}><option value="operador">Operador</option><option value="ingeniero"${tipos[e.id] === 'ingeniero' ? ' selected' : ''}>Ingeniero</option></select></div>`).join('') || '<div class="cp-vacio">Sin coincidencias</div>';
        $('#cpCuenta').textContent = `(${sel.size} elegidas)`;
      };
      $('#cpBuscar').oninput = pintar;
      $('#cpLista').onchange = e => {
        const t = e.target.closest('[data-tipo]');
        if (t) { if (t.value === 'ingeniero') tipos[t.dataset.tipo] = 'ingeniero'; else delete tipos[t.dataset.tipo]; return; }
        const c = e.target.closest('[data-id]'); if (!c) return; const emp = emps.find(x => x.id === c.dataset.id); c.checked ? sel.set(emp.id, emp.nombre) : (sel.delete(emp.id), delete tipos[emp.id], encId === emp.id && (encId = '')); pintarEnc(); const fila = c.closest('.cp-item-fila'); if (fila) fila.querySelector('.cp-tipo').hidden = !c.checked; $('#cpCuenta').textContent = `(${sel.size} elegidas)`; };
      pintar(); pintarEnc();
      $('[data-x]').onclick = () => ov.remove();
      $('[data-ok]').onclick = async () => {
        const nombre = $('#cpNombre').value.trim(), desde = $('#cpDesde').value, hasta = $('#cpHasta').value;
        if (!nombre) return toast('Escribe el nombre del proyecto', 'warning');
        if (!desde || !hasta || hasta < desde) return toast('Revisa las fechas: «Hasta» no puede ser anterior a «Desde»', 'warning');
        if (!sel.size) return toast('Elige al menos una persona de la cuadrilla', 'warning');
        if (!encId) return toast('Pulsa el nombre de quien será el encargado del proyecto', 'warning');
        if (!sel.has(encId) && encId !== d.encargado_id) return toast('El encargado debe estar en la cuadrilla del proyecto', 'warning');
        const enc = emps.find(e => e.id === encId);
        const reg = {
          nombre, lugar: $('#cpLugar').value.trim(), desde, hasta,
          estado: ov.querySelector('#cpCerrar') && ov.querySelector('#cpCerrar').checked ? 'CERRADO' : 'ACTIVO',
          encargado_id: encId, encargado_nombre: enc ? enc.nombre : '',
          cuadrilla: [...sel].map(([id, n]) => ({ id, nombre: n })), cuadrilla_ids: [...sel.keys()],
          tipos: Object.fromEntries(Object.entries(tipos).filter(([id]) => sel.has(id))),
          actualizado_por: usuario.id, actualizado_en: new Date().toISOString()
        };
        const btn = $('[data-ok]'); btn.disabled = true;
        try {
          let ref;
          if (nuevo) { reg.creado_por = usuario.id; reg.creado_en = new Date().toISOString(); ref = db().collection(COL_P).doc(); await ref.set(reg); }
          else { ref = db().collection(COL_P).doc(p.id); await ref.set(reg, { merge: true }); }
          const fin = Object.assign({ id: ref.id }, reg);
          if (reg.estado === 'ACTIVO' && (nuevo || encId !== p.encargado_id)) avisarEncargado(fin, usuario.nombre).catch(() => { });
          ov.remove(); toast('Proyecto guardado', 'success'); st.abierto = ref.id; cargar();
        } catch (e) { btn.disabled = false; toast('No se pudo guardar: ' + (e.message || e), 'error'); }
      };
    }

    cargar();
  }

  // ================================================================ COLA SIN CONEXIÓN
  // Fotos y confirmaciones se guardan primero en el teléfono (IndexedDB) y se envían SOLAS cuando hay señal:
  // al abrir la app, al volver la conexión, al volver a la pestaña y cada minuto. El usuario no interviene.
  const IDB_NOMBRE = 'tcontrol_campo', IDB_STORE = 'pendientes';
  function idb() {
    return new Promise((res, rej) => {
      if (!window.indexedDB) return rej(new Error('Este navegador no puede guardar fotos sin conexión'));
      const r = indexedDB.open(IDB_NOMBRE, 1);
      r.onupgradeneeded = () => r.result.createObjectStore(IDB_STORE, { keyPath: 'idLocal' });
      r.onsuccess = () => res(r.result);
      r.onerror = () => rej(r.error);
    });
  }
  async function colaOp(modo, fn) {
    const d = await idb();
    return new Promise((res, rej) => {
      const tx = d.transaction(IDB_STORE, modo);
      const q = fn(tx.objectStore(IDB_STORE));
      tx.oncomplete = () => res(q && q.result);
      tx.onerror = tx.onabort = () => rej(tx.error);
    });
  }
  const colaTodos = () => colaOp('readonly', s => s.getAll()).then(x => x || []).catch(() => []);
  const colaPoner = it => colaOp('readwrite', s => s.put(it));
  const colaQuitar = id => colaOp('readwrite', s => s.delete(id));

  // Proyectos del encargado guardados en el teléfono: permiten abrir «Campo» y el botón sin señal
  const cacheKey = id => `campo_enc_${id}`;
  function cacheEncargado(id) {
    try { const x = JSON.parse(localStorage.getItem(cacheKey(id)) || 'null'); return Array.isArray(x) ? x : null; } catch (e) { return null; }
  }
  function guardarCache(id, ps) { try { localStorage.setItem(cacheKey(id), JSON.stringify(ps)); } catch (e) { } }

  let _sync = false, _refrescar = null;
  async function sincronizarPendientes() {
    if (_sync || !navigator.onLine || !window.firebase || !window.firebase.auth) return { n: 0 };
    const u = window.firebase.auth().currentUser;
    if (!u) return { n: 0, sinSesion: true };
    _sync = true;
    let n = 0;
    try {
      const todos = (await colaTodos()).filter(i => String(i.empId) === String(u.uid) && !i.fallida);
      // primero las fotos y luego la confirmación del día, que cuenta las fotos
      todos.sort((a, b) => (a.tipo === 'foto' ? 0 : 1) - (b.tipo === 'foto' ? 0 : 1) || a.creado - b.creado);
      const ts = window.firebase.firestore.FieldValue.serverTimestamp;
      for (const it of todos) {
        const diferida = !!it.sinRed || Date.now() - it.creado > 90000;   // se guardó sin señal y se envió después
        try {
          if (it.tipo === 'foto') {
            await db().collection(COL_F).doc(it.idLocal).set({ proyectoId: it.proyectoId, fecha: it.fecha, encargadoId: it.empId, foto: it.foto, lat: it.lat, lng: it.lng,
              precision: it.precision, descripcion: it.descripcion || '', ts_servidor: ts(), ts_cliente: it.ts_cliente, diferida });
          } else {
            // las fotos ya están subidas (van antes): se cuenta lo que hay en el servidor para ese día
            let nFotos = it.fotos || 0;
            try { nFotos = Math.max(nFotos, (await fotosDia(it.proyectoId, it.fecha)).length); } catch (e) { }
            await db().collection(COL_D).doc(`${it.proyectoId}_${it.fecha}`).set({ proyectoId: it.proyectoId, fecha: it.fecha, encargadoId: it.empId, fotos: nFotos, confirmado_en: ts(), diferida });
          }
          await colaQuitar(it.idLocal);
          n++;
        } catch (e) {
          const perm = e && (e.code === 'permission-denied' || /permission/i.test(e.message || ''));
          it.intentos = (it.intentos || 0) + 1;
          it.error = String((e && e.message) || e).slice(0, 160);
          if (perm && it.intentos >= 3) it.fallida = true;
          await colaPoner(it).catch(() => { });
          if (!perm) break;   // sin red o servidor caído: se reintenta más tarde
        }
      }
    } finally { _sync = false; }
    if (n) {
      toast(`Se enviaron ${n} elemento(s) de campo que estaban guardados en el teléfono`, 'success');
      if (_refrescar) { try { _refrescar(); } catch (e) { } }
    }
    return { n };
  }
  function arrancarSync() {
    const intento = () => { sincronizarPendientes().catch(() => { }); };
    [4000, 12000, 30000, 90000].forEach(t => setTimeout(intento, t));
    setInterval(intento, 60000);
    window.addEventListener('online', () => setTimeout(intento, 1500));
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') intento(); });
  }

  // Mensaje fijo para quien trabaja en campo: no hace falta internet para tomar ni guardar la foto
  function tarjetaSinInternet(nFotos, hayConfirmacion, hayFallo) {
    const conInternet = navigator.onLine;
    const pendiente = nFotos || hayConfirmacion
      ? `<i class="fas fa-cloud-arrow-up"></i> Guardado en tu teléfono, esperando señal: <b>${[nFotos ? nFotos + ' foto(s)' : '', hayConfirmacion ? 'la confirmación del día' : ''].filter(Boolean).join(' y ')}</b>. Se enviará solo.`
      : '<i class="fas fa-circle-check"></i> Todo lo que hiciste ya está enviado.';
    return `<div class="cp-offline${conInternet ? '' : ' cp-offline-sin'}">
      <div class="cp-off-tit"><i class="fas ${conInternet ? 'fa-mobile-screen-button' : 'fa-signal'}"></i> ${conInternet ? 'No necesitas internet para tomar tu foto' : 'Estás sin internet: puedes trabajar igual'}</div>
      <ol class="cp-off-pasos">
        <li><b>Toma la foto y pulsa «Guardar»</b> aunque no haya señal. Queda guardada en tu teléfono con la fecha, la hora y tu ubicación (el GPS no usa internet).</li>
        <li><b>Se envía sola</b> cuando abras la app con señal, con datos o Wi‑Fi. No tienes que hacer nada más.</li>
        <li>Mientras no se envíe, <b>no borres los datos de la app ni la desinstales</b>.</li>
      </ol>
      <p class="cp-off-estado${hayFallo ? ' cp-mal' : ''}">${hayFallo ? '<i class="fas fa-triangle-exclamation"></i> Un envío no se pudo completar: avisa a Sistemas.' : pendiente}</p>
      <p class="cp-peq">Antes de salir a campo, abre esta pantalla una vez con internet: así tu proyecto queda guardado en el teléfono.</p>
    </div>`;
  }

  const etiquetaGuardar = () => navigator.onLine ? 'Guardar' : 'Guardar en el teléfono';

  function fotoPendienteHtml(it) {
    return `<figure class="cp-foto cp-foto-pend">
      <img src="${esc(it.foto)}" alt="Foto pendiente de envío" data-cp-ampliar>
      <figcaption><b>${esc(horaDe(msDe(it.ts_cliente)))}</b>
        ${it.fallida ? '<span class="cp-mal">No se pudo enviar: avisa a Sistemas</span>' : '<span class="cp-chip"><i class="fas fa-cloud-arrow-up"></i> Guardada en tu teléfono · se enviará sola</span>'}
        ${it.descripcion ? `<span class="cp-desc-txt">${esc(it.descripcion)}</span>` : ''}</figcaption></figure>`;
  }

  // ================================================================ APP DEL ENCARGADO
  function montarApp(cont, opts) {
    const emp = opts.empleado || {};
    const cargando = (typeof tcEsq === 'function') ? tcEsq('lista', 3) : '<div class="cp-vacio"><i class="fas fa-spinner fa-spin"></i> Cargando…</div>';
    cont.classList.add('cp-raiz', 'cp-app');
    if (!cont._cpDelegado) { delegarAmpliar(cont); cont._cpDelegado = true; }
    let vista = () => lista();
    _refrescar = () => { if (cont.isConnected && !document.querySelector('.cp-camara')) vista(); };

    async function lista() {
      vista = lista;
      cont.innerHTML = cargando;
      let ps = null;
      if (navigator.onLine) { try { ps = await proyectosDeEncargado(emp.id); } catch (e) { ps = null; } }
      if (!ps) ps = cacheEncargado(emp.id);   // sin señal: los últimos proyectos guardados en el teléfono
      if (!ps) { cont.innerHTML = '<div class="cp-vacio cp-mal">Sin conexión y todavía no hay datos guardados de tus proyectos. Abre esta sección una vez con señal.</div>'; return; }
      let ex = { terminados: [], mios: [], abiertos: [], misSol: [], porAprobar: [] };
      if (navigator.onLine) { try { ex = await extrasCampo(emp.id); } catch (e) { /* sin esto la pantalla funciona como antes */ } }
      const hayExtra = ex.terminados.length || ex.mios.length || ex.abiertos.length || ex.misSol.length || ex.porAprobar.length;
      if (!ps.length && !hayExtra) { cont.innerHTML = '<div class="cp-vacio">No tienes proyectos de campo asignados. Los asigna TTHH.</div>'; return; }
      if (ps.length === 1 && !hayExtra) return proyecto(ps[0], false);
      const meta = p => `<div class="cp-meta"><span><i class="fas fa-calendar"></i> ${fechaCorta(p.desde)} – ${fechaCorta(p.hasta)}</span><span><i class="fas fa-users"></i> ${(p.cuadrilla || []).length}</span></div>`;
      cont.innerHTML = `<div class="cp-cab"><h3><i class="fas fa-helmet-safety"></i> Campo</h3></div>
        ${ps.length ? `<h4 class="cp-h4">Mis proyectos de campo</h4><div class="cp-grid">${ps.map(p => `
          <button type="button" class="cp-tarjeta" data-abrir="${esc(p.id)}"><div class="cp-tit">${esc(p.nombre)}</div><div class="cp-sub">${esc(p.lugar || '')}</div>${meta(p)}</button>`).join('')}</div>` : ''}
        ${ex.porAprobar.length ? `<h4 class="cp-h4">Quieren unirse a tus proyectos</h4><div class="cp-grid">${ex.porAprobar.map(solTarjetaHtml).join('')}</div>` : ''}
        ${ex.terminados.length ? `<h4 class="cp-h4">Terminaron hace poco</h4>
          <div class="cp-aviso">Las fechas de estos proyectos ya vencieron. Si el trabajo sigue, amplía la fecha final: tu cuadrilla vuelve a poder registrar en modo Campo (en la próxima sincronización, hasta 1 hora).</div>
          <div class="cp-grid">${ex.terminados.map(p => `<div class="cp-tarjeta"><div class="cp-tit">${esc(p.nombre)}</div><div class="cp-sub">${esc(p.lugar || '')}</div>${meta(p)}
            <button type="button" class="cp-btn cp-btn-pri" data-ampliar="${esc(p.id)}"><i class="fas fa-calendar-plus"></i> Ampliar fechas</button></div>`).join('')}</div>` : ''}
        ${ex.mios.length ? `<h4 class="cp-h4">Mi asistencia en campo</h4>
          <div class="cp-aviso">Hoy no tienes permiso de campo vigente. Si sigues trabajando en uno de estos proyectos (las fechas no se actualizaron), actívate tú mismo por unos días.</div>
          <div class="cp-grid">${ex.mios.map(p => `<div class="cp-tarjeta"><div class="cp-tit">${esc(p.nombre)}</div><div class="cp-sub">${esc(p.lugar || '')}</div>${meta(p)}
            <button type="button" class="cp-btn cp-btn-ok" data-seguir="${esc(p.id)}"><i class="fas fa-person-digging"></i> Sigo en este proyecto</button></div>`).join('')}</div>` : ''}`;
      const yo = { id: String(emp.id), nombre: emp.nombre };
      if (ex.abiertos.length || ex.misSol.length) {
        const bloque = document.createElement('div');
        bloque.innerHTML = `<h4 class="cp-h4">Unirme a un proyecto</h4>
          ${ex.misSol.map(s => `<div class="cp-tarjeta"><div class="cp-tit">${esc(s.proyecto_nombre)}</div><div class="cp-sub">${estadoSol(s)}</div></div>`).join('')}
          ${ex.abiertos.length ? '<button type="button" class="cp-btn cp-btn-pri" data-pedir><i class="fas fa-user-plus"></i> Solicitar unirme a un proyecto</button><p class="cp-peq">Si trabajas en un proyecto en el que no figuras, pide unirte: tu encargado o TTHH lo aprueba.</p>' : ''}`;
        cont.appendChild(bloque);
        const bp = bloque.querySelector('[data-pedir]'); if (bp) bp.onclick = () => pedirUnion(ex.abiertos, yo, lista);
      }
      conectarSolicitudes(cont, ex.porAprobar, yo, lista);
      cont.querySelectorAll('[data-abrir]').forEach(b => b.onclick = () => proyecto(ps.find(p => p.id === b.dataset.abrir), true));
      cont.querySelectorAll('[data-ampliar]').forEach(b => b.onclick = () => ampliar(ex.terminados.find(p => p.id === b.dataset.ampliar), lista));
      cont.querySelectorAll('[data-seguir]').forEach(b => b.onclick = () => seguir(ex.mios.find(p => p.id === b.dataset.seguir), ex.ficha, lista));
    }

    // ---- la persona pide unirse a un proyecto activo en el que no figura
    function pedirUnion(abiertos, yo, alTerminar) {
      const ov = document.createElement('div'); ov.className = 'cp-modal';
      ov.innerHTML = `<div class="cp-modal-caja" role="dialog" aria-modal="true"><h3>Solicitar unirme a un proyecto</h3>
        <p class="cp-peq">Elige el proyecto en el que trabajas. Tu encargado o TTHH recibe el aviso y lo aprueba.</p>
        <label>Nota (opcional)<input class="cp-input" id="cpUnionNota" maxlength="160" autocomplete="off" placeholder="Ej.: llegué el lunes con la cuadrilla de montaje"></label>
        <div class="cp-lista">${abiertos.map(p => `<div class="cp-item-fila"><div class="cp-item-nom"><b>${esc(p.nombre)}</b><br><span class="cp-peq">${esc(p.lugar || '')} · ${fechaCorta(p.desde)} – ${fechaCorta(p.hasta)} · encargado ${esc(nombreCorto(p.encargado_nombre))}</span></div>
          <button type="button" class="cp-btn cp-btn-pri" data-pedir-id="${esc(p.id)}">Solicitar</button></div>`).join('')}</div>
        <div class="cp-modal-pie"><button type="button" class="cp-btn" data-x>Cerrar</button></div></div>`;
      document.body.appendChild(ov);
      ov.querySelector('[data-x]').onclick = () => ov.remove();
      ov.querySelectorAll('[data-pedir-id]').forEach(b => b.onclick = async () => {
        const p = abiertos.find(x => x.id === b.dataset.pedirId); b.disabled = true;
        try { await solicitarUnion(p, yo, ov.querySelector('#cpUnionNota').value); ov.remove(); toast('Solicitud enviada. Te avisamos cuando respondan.', 'success'); if (alTerminar) alTerminar(); }
        catch (e) {
          b.disabled = false;
          const permiso = e && (e.code === 'permission-denied' || /permission/i.test(e.message || ''));
          toast(permiso ? 'Firestore no lo permite todavía: falta publicar las reglas nuevas de Campo. Avisa a Sistemas.' : (e.message || 'No se pudo enviar'), 'error');
        }
      });
    }

    // ---- el encargado amplía la fecha final (y reabre el proyecto si ya se había cerrado por vencimiento)
    function ampliar(p, alTerminar) {
      if (!p) return;
      const hoy = hoyStr(), min = String(p.hasta) > hoy ? String(p.hasta) : hoy, max = sumaDias(hoy, MAX_AMPLIAR);
      const ov = document.createElement('div'); ov.className = 'cp-modal';
      ov.innerHTML = `<div class="cp-modal-caja" role="dialog" aria-modal="true"><h3>Ampliar las fechas del proyecto</h3>
        <p class="cp-peq"><b>${esc(p.nombre)}</b> · hoy figura del ${fechaCorta(p.desde)} al ${fechaCorta(p.hasta)}.</p>
        <label>Nueva fecha final<input type="date" class="cp-input" id="cpAmpHasta" min="${min}" max="${max}" value="${min}"></label>
        <div class="cp-aviso">Hasta ${MAX_AMPLIAR} días desde hoy. Tu cuadrilla recupera el permiso de campo en la próxima sincronización (hasta 1 hora) o puede pulsar «Sigo en este proyecto». TTHH recibe un aviso.</div>
        <div class="cp-modal-pie"><button type="button" class="cp-btn" data-x>Cancelar</button><button type="button" class="cp-btn cp-btn-pri" data-ok><i class="fas fa-calendar-plus"></i> Ampliar</button></div></div>`;
      document.body.appendChild(ov);
      ov.querySelector('[data-x]').onclick = () => ov.remove();
      const ok = ov.querySelector('[data-ok]');
      ok.onclick = async () => {
        const hasta = ov.querySelector('#cpAmpHasta').value;
        if (!/^\d{4}-\d{2}-\d{2}$/.test(hasta) || hasta < min || hasta > max) return toast(`Elige una fecha entre el ${fechaCorta(min)} y el ${fechaCorta(max)}`, 'warning');
        ok.disabled = true; ok.textContent = 'Guardando…';
        try {
          await db().collection(COL_P).doc(p.id).update({ hasta, estado: 'ACTIVO', ampliado_hasta: hasta, hasta_anterior: p.hasta_anterior || p.hasta,
            ampliado_por: String(emp.id), ampliado_en: window.firebase.firestore.FieldValue.serverTimestamp() });
          for (const t of (await idsTTHH()).filter(x => x !== String(emp.id))) campana(t, 'Proyecto de campo ampliado', `${p.nombre} · ${nombreCorto(emp.nombre)} (${emp.id}) lo amplió hasta el ${fechaCorta(hasta)}`, p.id, 'amplia_' + hasta).catch(() => { });
          ov.remove(); toast('Fechas ampliadas. La cuadrilla recupera su permiso en la próxima sincronización.', 'success');
          if (alTerminar) alTerminar();
        } catch (e) {
          ok.disabled = false; ok.innerHTML = '<i class="fas fa-calendar-plus"></i> Ampliar';
          const permiso = e && (e.code === 'permission-denied' || /permission/i.test(e.message || ''));
          toast(permiso ? 'Firestore no lo permite todavía: falta publicar las reglas nuevas de Campo. Avisa a Sistemas.' : 'No se pudo ampliar: ' + (e.message || e), 'error');
        }
      };
    }

    // ---- la persona de la cuadrilla se activa sola por 1 a 3 días (máximo 15 por proyecto)
    async function seguir(p, ficha, alTerminar) {
      if (!p || !ficha) return;
      const previos = (ficha.campo_solicitud && ficha.campo_solicitud.proyecto === p.id) ? Number(ficha.campo_solicitud.dias_auto_total || 0) : 0;
      const quedan = Math.min(MAX_POR_VEZ, TOPE_AUTO - previos);
      if (quedan <= 0) return toast(`Ya usaste los ${TOPE_AUTO} días que puedes activarte solo en este proyecto. Pide a tu encargado que amplíe las fechas o a TTHH que lo corrija.`, 'warning');
      const ov = document.createElement('div'); ov.className = 'cp-modal';
      ov.innerHTML = `<div class="cp-modal-caja" role="dialog" aria-modal="true"><h3>Sigo en este proyecto</h3>
        <p class="cp-peq"><b>${esc(p.nombre)}</b> · figura del ${fechaCorta(p.desde)} al ${fechaCorta(p.hasta)}.</p>
        <label>¿Por cuántos días? (desde hoy)<select class="cp-input" id="cpSegDias">${Array.from({ length: quedan }, (_, i) => `<option value="${i + 1}">${i + 1} día${i ? 's' : ''} (hasta el ${fechaCorta(sumaDias(hoyStr(), i))})</option>`).join('')}</select></label>
        <label class="cp-check"><input type="checkbox" id="cpSegOk"> Confirmo que sigo trabajando en este proyecto y que las fechas todavía no se actualizaron.</label>
        <div class="cp-aviso">Podrás registrar tu asistencia en modo Campo. Se avisa a tu encargado y a TTHH. Máximo ${TOPE_AUTO} días por proyecto (te quedan ${TOPE_AUTO - previos}).</div>
        <div class="cp-modal-pie"><button type="button" class="cp-btn" data-x>Cancelar</button><button type="button" class="cp-btn cp-btn-ok" data-ok disabled><i class="fas fa-check"></i> Activarme</button></div></div>`;
      document.body.appendChild(ov);
      const ok = ov.querySelector('[data-ok]'), chk = ov.querySelector('#cpSegOk');
      chk.onchange = () => { ok.disabled = !chk.checked; };
      ov.querySelector('[data-x]').onclick = () => ov.remove();
      ok.onclick = async () => {
        const n = Math.max(1, Math.min(quedan, Number(ov.querySelector('#cpSegDias').value) || 1));
        ok.disabled = true; ok.textContent = 'Activando…';
        try {
          // se vuelve a leer el proyecto: pudo cerrarse a mano o cambiar mientras la pantalla estaba abierta
          const fresco = await db().collection(COL_P).doc(p.id).get();
          const pf = fresco.exists ? Object.assign({ id: p.id }, fresco.data()) : null;
          if (!pf || !(pf.cuadrilla_ids || []).map(String).includes(String(emp.id))) throw new Error('Ya no constas en la cuadrilla de este proyecto');
          if (!puedeSeguir(pf)) throw new Error('Este proyecto ya no permite activarte solo (terminó hace más de ' + DIAS_GRACIA + ' días o lo cerró TTHH)');
          const hoy = hoyStr(), hasta = sumaDias(hoy, n - 1);
          const etiqueta = String(pf.os || String(pf.nombre || '').split(' · ')[0] || pf.id);
          const motivo = ('Proyecto de campo: ' + etiqueta + ' (activado por el propio colaborador)').slice(0, 120);
          await db().collection('empleados').doc(String(emp.id)).set({ id: String(emp.id), campo_autorizado: true, campo_desde: hoy, campo_hasta: hasta, campo_motivo: motivo,
            campo_solicitud: { desde: hoy, hasta, motivo, estado: 'APROBADA', automatica: true, autoactivado: true, proyecto: pf.id, proyecto_nombre: String(pf.nombre || '').slice(0, 80),
              dias_auto_total: previos + n, resuelta_por: 'Activado por el propio colaborador', resuelta_en: new Date().toISOString() } }, { merge: true });
          const texto = `${nombreCorto(emp.nombre)} (${emp.id}) se activó en modo Campo ${n} día(s) en ${pf.nombre}: sus fechas ya vencieron o no se actualizaron`;
          const dest = [String(pf.encargado_id || ''), ...(await idsTTHH())].filter(x => x && x !== String(emp.id));
          for (const t of [...new Set(dest)]) campana(t, 'Activación en Campo por el propio colaborador', texto, pf.id, `auto_${emp.id}_${hoy}`).catch(() => { });
          if (typeof opts.alActivar === 'function') { try { opts.alActivar({ desde: hoy, hasta }); } catch (e) { } }
          ov.remove(); toast(`Listo: puedes registrar en modo Campo hasta el ${fechaCorta(hasta)}. Vuelve a Inicio para marcar.`, 'success');
          if (alTerminar) alTerminar();
        } catch (e) {
          ok.disabled = !chk.checked; ok.innerHTML = '<i class="fas fa-check"></i> Activarme';
          const permiso = e && (e.code === 'permission-denied' || /permission/i.test(e.message || ''));
          toast(permiso ? 'No se pudo activar: Firestore no lo permite (revisa que sigas en la cuadrilla y que el proyecto no lleve más de ' + DIAS_GRACIA + ' días terminado).' : (e.message || 'No se pudo activar'), 'error');
        }
      };
    }

    async function proyecto(p, conVolver) {
      vista = () => proyecto(p, conVolver);
      const fecha = hoyStr();
      cont.innerHTML = cargando;
      let fotos = [], dia = null;
      if (navigator.onLine) { try { [fotos, dia] = await Promise.all([fotosDia(p.id, fecha), diaDoc(p.id, fecha)]); } catch (e) { /* se muestra lo guardado en el teléfono */ } }
      const pend = (await colaTodos()).filter(i => i.proyectoId === p.id && i.fecha === fecha && String(i.empId) === String(emp.id));
      const pFotos = pend.filter(i => i.tipo === 'foto'), pDia = pend.find(i => i.tipo === 'dia');
      const total = fotos.length + pFotos.length;
      const fuera = fecha < p.desde || fecha > p.hasta;
      cont.innerHTML = `<div class="cp-cab"><div>${conVolver ? '<button type="button" class="cp-btn" data-volver><i class="fas fa-arrow-left"></i></button>' : ''}
          <h3><i class="fas fa-helmet-safety"></i> ${esc(p.nombre)}</h3><p>${esc(p.lugar || '')} · ${fechaCorta(p.desde)} – ${fechaCorta(p.hasta)}</p></div></div>
        ${tarjetaSinInternet(pFotos.length, !!pDia, pend.some(i => i.fallida))}
        ${fuera ? `<div class="cp-aviso">Hoy está fuera de las fechas del proyecto (${fechaCorta(p.desde)} – ${fechaCorta(p.hasta)}): no se pueden tomar fotografías ni confirmar el día. Si las fechas están mal, pide a TTHH que las corrija.</div>` : ''}
        ${!window.TcPestanas ? '' : window.TcPestanas.barra('campo-hoy', [
          { id: 'fotos', texto: 'Fotografías', icono: 'fa-camera', n: total || '' },
          { id: 'dia', texto: 'Confirmar el día', icono: (dia || pDia) ? 'fa-check-circle' : 'fa-clipboard-check' }])}
        <div data-pest="fotos">
        <h4 class="cp-h4">1. Fotografías del proyecto y del personal trabajando <span class="cp-peq">(${total} hoy)</span></h4>
        <button type="button" class="cp-btn cp-btn-pri cp-btn-grande" data-foto><i class="fas fa-camera"></i> Tomar fotografía</button>
        <p class="cp-peq">Fotos claras y en horizontal: la empresa podrá usarlas en presentaciones y comunicación. La cámara guarda sola la fecha, la hora y tu ubicación, que confirman dónde se trabaja. No se pueden subir fotos de la galería.</p>
        ${(fotos.length || pFotos.length) ? `<div class="cp-fotos">${pFotos.map(fotoPendienteHtml).join('')}${fotos.map(f => fotoHtml(f, p.nombre)).join('')}</div>` : ''}
        </div>
        <div data-pest="dia">
        <h4 class="cp-h4">2. Confirmar el lugar de trabajo de hoy</h4>
        <button type="button" class="cp-btn cp-btn-ok cp-btn-grande" data-confirmar><i class="fas fa-check-circle"></i> ${(dia || pDia) ? 'Actualizar confirmación' : 'Confirmar el día'}</button>
        ${pDia ? '<p class="cp-peq"><i class="fas fa-cloud-arrow-up"></i> Confirmación guardada en el teléfono: se enviará sola al tener señal.</p>'
          : dia ? `<p class="cp-ok">Confirmado a las ${esc(horaDe(msDe(dia.confirmado_en)))} con ${dia.fotos || fotos.length} foto(s).</p>` : ''}
        <p class="cp-peq">Avisa al personal que sale en las fotos: es su imagen (LOPDP).</p>
        </div>`;
      if (window.TcPestanas) window.TcPestanas.montar(cont, 'campo-hoy', { inicial: 'fotos' });
      const v = cont.querySelector('[data-volver]'); if (v) v.onclick = lista;
      const bFoto = cont.querySelector('[data-foto]'), bConf = cont.querySelector('[data-confirmar]');
      if (fuera) { bFoto.disabled = true; bConf.disabled = true; }
      bFoto.onclick = () => { if (!fuera) camara(p, fecha, () => proyecto(p, conVolver)); };
      bConf.onclick = async function () {
        if (fuera) return toast('Hoy está fuera de las fechas del proyecto', 'warning');
        if (!total) return toast('Toma al menos una fotografía del lugar antes de confirmar', 'warning');
        this.disabled = true;
        const idLocal = `d_${p.id}_${fecha}`;
        try { await colaPoner({ idLocal, tipo: 'dia', empId: String(emp.id), proyectoId: p.id, fecha, fotos: total, creado: Date.now(), sinRed: !navigator.onLine }); }
        catch (e) { this.disabled = false; return toast('No se pudo guardar la confirmación: ' + (e.message || e), 'error'); }
        await sincronizarPendientes().catch(() => { });
        const sigue = (await colaTodos()).some(i => i.idLocal === idLocal);
        toast(sigue ? 'Confirmación guardada en tu teléfono. Se enviará sola cuando tengas señal; no tienes que hacer nada más.' : 'Día confirmado', sigue ? 'info' : 'success');
        proyecto(p, conVolver);
      };
    }

    // ---- cámara propia (sin galería): foto limpia en buena calidad + hora y GPS como datos
    function camara(p, fecha, alTerminar) {
      const ov = document.createElement('div');
      ov.className = 'cp-camara';
      ov.innerHTML = `<video playsinline autoplay muted></video><canvas hidden></canvas>
        <div class="cp-cam-info" id="cpGps">Buscando ubicación… el GPS funciona sin internet; al aire libre es más rápido</div>
        <div class="cp-cam-nota"><i class="fas ${navigator.onLine ? 'fa-mobile-screen-button' : 'fa-signal'}"></i> ${navigator.onLine
          ? 'No necesitas internet: la foto se guarda en tu teléfono y se envía sola.'
          : 'Estás sin internet y no pasa nada: la foto se guarda en tu teléfono y se envía sola cuando tengas señal.'}</div>
        <input class="cp-input cp-cam-desc" id="cpDesc" maxlength="140" placeholder="Descripción de la foto (opcional)" hidden>
        <div class="cp-cam-bar"><button type="button" class="cp-btn" data-cerrar>Cancelar</button>
          <button type="button" class="cp-disparo" data-disparar aria-label="Capturar" disabled></button>
          <button type="button" class="cp-btn cp-btn-pri" data-usar hidden>Guardar</button><button type="button" class="cp-btn" data-repetir hidden>Repetir</button></div>`;
      document.body.appendChild(ov);
      const v = ov.querySelector('video'), cv = ov.querySelector('canvas'), info = ov.querySelector('#cpGps'), desc = ov.querySelector('#cpDesc');
      let stream = null, gps = null, watch = null, jpeg = null;
      const cerrar = () => { try { if (watch != null) navigator.geolocation.clearWatch(watch); } catch (e) { } if (stream) stream.getTracks().forEach(t => t.stop()); ov.remove(); };
      ov.querySelector('[data-cerrar]').onclick = cerrar;
      const listo = () => { ov.querySelector('[data-disparar]').disabled = !(stream && gps); };

      if (!navigator.geolocation) { info.textContent = 'Este teléfono no permite ubicación.'; }
      else watch = navigator.geolocation.watchPosition(pos => {
        gps = { lat: pos.coords.latitude, lng: pos.coords.longitude, precision: pos.coords.accuracy };
        info.textContent = `GPS ${gps.lat.toFixed(5)}, ${gps.lng.toFixed(5)} · ±${Math.round(gps.precision)} m`; listo();
      }, err => { info.textContent = 'Activa la ubicación para tomar la foto (' + (err.message || 'sin permiso') + ')'; }, { enableHighAccuracy: true, timeout: 30000, maximumAge: 0 });

      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) { toast('Este navegador no permite usar la cámara aquí', 'error'); return cerrar(); }
      navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment', width: { ideal: 1920 }, height: { ideal: 1440 } }, audio: false })
        .then(s => { stream = s; v.srcObject = s; listo(); })
        .catch(e => { toast('No se pudo abrir la cámara: ' + (e.message || e), 'error'); cerrar(); });

      ov.querySelector('[data-disparar]').onclick = () => {
        if (!gps) return;
        const ahora = new Date();
        const w = v.videoWidth || 1280, h = v.videoHeight || 960;
        // Calidad alta para poder reutilizar la foto: primero baja un poco la compresión y solo después el tamaño
        let k = Math.min(1, MAX_FOTO_ANCHO / w), q = 0.88;
        for (let i = 0; i < 8; i++) {
          cv.width = Math.round(w * k); cv.height = Math.round(h * k);
          cv.getContext('2d').drawImage(v, 0, 0, cv.width, cv.height);
          jpeg = cv.toDataURL('image/jpeg', q);
          if (jpeg.length <= FOTO_MAX_CHARS) break;
          if (q > 0.6) q -= 0.08; else k *= 0.85;
        }
        ov._cap = { gps: Object.assign({}, gps), ts_cliente: ahora.toISOString() };
        v.hidden = true; cv.hidden = false; desc.hidden = false;
        ov.querySelector('[data-disparar]').hidden = true; ov.querySelector('[data-cerrar]').hidden = true;
        const bUsar = ov.querySelector('[data-usar]');
        bUsar.textContent = etiquetaGuardar(); bUsar.hidden = false; ov.querySelector('[data-repetir]').hidden = false;
      };
      ov.querySelector('[data-repetir]').onclick = () => {
        jpeg = null; cv.hidden = true; v.hidden = false; desc.hidden = true; desc.value = '';
        ov.querySelector('[data-disparar]').hidden = false; ov.querySelector('[data-cerrar]').hidden = false;
        ov.querySelector('[data-usar]').hidden = true; ov.querySelector('[data-repetir]').hidden = true;
      };
      ov.querySelector('[data-usar]').onclick = async function () {
        if (!jpeg || !ov._cap) return;
        this.disabled = true; this.textContent = 'Guardando…';
        const c = ov._cap;
        const idLocal = `f_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
        try {
          // Primero en el teléfono (a prueba de falta de señal); luego se intenta enviar de inmediato
          await colaPoner({ idLocal, tipo: 'foto', empId: String(emp.id), proyectoId: p.id, fecha, foto: jpeg, lat: c.gps.lat, lng: c.gps.lng,
            precision: Math.round(c.gps.precision), descripcion: desc.value.trim(), ts_cliente: c.ts_cliente, creado: Date.now(), sinRed: !navigator.onLine });
        } catch (e) { this.disabled = false; this.textContent = etiquetaGuardar(); return toast('No se pudo guardar la foto en el teléfono: ' + (e.message || e), 'error'); }
        cerrar();
        await sincronizarPendientes().catch(() => { });
        const sigue = (await colaTodos()).some(i => i.idLocal === idLocal);
        toast(sigue ? 'Foto guardada en tu teléfono. Se enviará sola cuando tengas señal; no tienes que hacer nada más.' : 'Fotografía enviada', sigue ? 'info' : 'success');
        alTerminar();
      };
    }

    lista();
  }

  arrancarSync();
  window.Campo = { montarPanel, montarApp, puedeGestionar, esEncargado, tieneAcceso, proyectosDeEncargado, cacheEncargado, sincronizarPendientes };
})();
