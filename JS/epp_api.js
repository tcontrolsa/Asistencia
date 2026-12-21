// Módulo EPP: conexión real (PostgREST api.epp; respaldo de red: Apps Script evalRpc).
// Sesión: el token de contraseña de Desempeño y Visitas. Reemplaza a EppDatos con la misma interfaz que usan las pantallas.
// En localhost con ?demo sigue la demostración de epp_datos.js.
(() => {
  const base = window.EppDatos;
  if (/^(localhost|127\.0\.0\.1)$/.test(location.hostname) && new URLSearchParams(location.search).has('demo')) {
    base.demo = true;
    base.iniciar = async () => null;
    return;
  }

  const KEY_SESION = 'tcontrol_sesion_eval';
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const st = { ses: null, modo: 'colaborador', yo: null, bodega: false, configura: false, mi: [], catalogo: [], solicitudes: [], stock: {}, horario: null,
    // Modo Odoo: las existencias y las salidas las lleva Odoo (Apps Script epp_odoo.gs)
    odoo: false, productos: [], stockOdooEn: 0, errorOdoo: '', enOdoo: [], enOdooEn: 0 };

  function sesionGuardada() {
    try {
      const s = JSON.parse(sessionStorage.getItem(KEY_SESION) || 'null');
      if (s && s.token && s.exp * 1000 - Date.now() > 5 * 60000) return s;
    } catch (e) { }
    return null;
  }
  function cerrarSesion() {
    try { sessionStorage.removeItem(KEY_SESION); } catch (e) { }
    st.ses = null;
  }
  const vencida = () => Object.assign(new Error('Tu sesión venció. Ingresa tu contraseña de nuevo.'), { sesion: true });

  async function pedir(p) {
    const fb = window.FirebaseBackend;
    let causa = '';
    for (let i = 0; i < 2; i++) {
      const url = fb && fb._urlHistorico ? await fb._urlHistorico(i > 0) : '';
      if (!url) { causa = 'sin dirección'; continue; }
      const ctrl = new AbortController();
      const t = setTimeout(() => ctrl.abort(), 12000);
      try {
        const r = await fetch(`${url}/rpc/epp`, {
          method: 'POST', signal: ctrl.signal,
          headers: { Authorization: 'Bearer ' + st.ses.token, 'Content-Type': 'application/json' },
          body: JSON.stringify({ p })
        });
        if (r.status === 401) throw vencida();
        if (r.ok) return await r.json();
        causa = 'HTTP ' + r.status;
      } catch (e) {
        if (e.sesion) throw e;
        causa = e.message;
      } finally { clearTimeout(t); }
    }
    const r = await fb._post({ accion: 'evalRpc', token: st.ses.token, fn: 'epp', p: JSON.stringify(p) });
    if (!r || typeof r.status !== 'number') throw new Error(`Sin conexión con la base de EPP (${causa})`);
    if (r.status === 401) throw vencida();
    return r.body;
  }

  async function rpc(p) {
    let r;
    try { r = await pedir(p); } catch (e) {
      if (e.sesion) { cerrarSesion(); setTimeout(() => (window.EppDatos.alVencer ? window.EppDatos.alVencer() : location.reload()), 1500); }
      throw e;
    }
    if (!r || r.ok === false) throw Object.assign(new Error((r && r.error) || 'No se pudo completar'), r && r.fueraHorario ? { fueraHorario: true } : {});
    return r;
  }

  // Llamada a Apps Script para lo que vive en Odoo
  async function odooPedir(op, datos = {}) {
    const r = await window.FirebaseBackend._post({ accion: 'eppOdoo', op, token: st.ses.token, ...datos });
    if (r && r.sesion) { cerrarSesion(); setTimeout(() => (window.EppDatos.alVencer ? window.EppDatos.alVencer() : location.reload()), 1500); throw vencida(); }
    if (!r || r.ok !== true) throw Object.assign(new Error((r && r.error) || 'No pudimos conectar con Odoo'), r && r.fueraHorario ? { fueraHorario: true } : {});
    return r;
  }

  async function cargarStockOdoo() {
    if (Date.now() - st.stockOdooEn < 90000) return;
    try {
      const r = await odooPedir('stock');
      st.stock = Object.fromEntries(st.productos.map(p => [`${p.eppId}|${p.talla}`, { cant: r.stock[p.codigo] || 0, min: 2 }]));
      st.stockOdooEn = Date.now();
      st.errorOdoo = '';
    } catch (e) {
      if (e.sesion) throw e;
      st.errorOdoo = e.message;
    }
  }

  // Entregas hechas directamente en Odoo: se muestran junto a las de la app (solo lectura)
  function comoSolicitudes(salidas) {
    const porCodigo = Object.fromEntries(st.productos.map(p => [p.codigo, p]));
    return salidas.map(s => ({
      id: s.picking, odoo: true, empleadoId: st.modo === 'despacho' ? `odoo:${s.nombre}` : st.yo.id, nombre: s.nombre, area: '', cargo: '',
      estado: 'CONFIRMADA', comentario: '', creada: s.fecha, entregadaEn: s.fecha, confirmadaEn: s.fecha, recordatorios: [],
      items: s.items.map(i => {
        const p = porCodigo[i.codigo];
        return { eppId: p ? p.eppId : i.nombre, talla: p ? p.talla : 'Única', cant: i.cant, motivo: 'Entregado en bodega' };
      })
    }));
  }
  async function cargarHistorialOdoo() {
    if (Date.now() - st.enOdooEn < 300000) return;
    st.enOdooEn = Date.now();
    try {
      const r = await odooPedir('historial', st.modo === 'despacho' ? { todos: '1' } : {});
      st.enOdoo = comoSolicitudes(r.salidas || []);
      if (window.EppDatos._alActualizar && st.enOdoo.length && !document.getElementById('eppDlg')) window.EppDatos._alActualizar();
    } catch (e) { st.enOdooEn = 0; console.warn('EPP: sin historial de Odoo', e); }
  }

  async function recargar() {
    const i = await rpc({ accion: 'inicio' });
    Object.assign(st, { aprueba: !!i.aprueba, porAprobar: i.porAprobar || [], yo: i.yo, bodega: i.bodega, configura: !!i.configura, mi: i.mi || [], catalogo: i.catalogo, solicitudes: i.solicitudes, horario: i.horario || null,
      odoo: !!i.odoo, productos: i.productos || [] });
    if (st.modo === 'despacho' && st.bodega) {
      const d = await rpc({ accion: 'despacho' });
      st.solicitudes = d.solicitudes;
      st.devoluciones = d.devoluciones || [];
      if (!st.odoo) st.stock = Object.fromEntries(d.stock.map(k => [`${k.eppId}|${k.talla}`, { cant: k.cant, min: k.min }]));
      else await cargarStockOdoo();
    }
    if (st.odoo) cargarHistorialOdoo();   // sin esperar: la pantalla no depende de esto
  }
  const accion = async p => { const r = await rpc(p); await recargar(); return r; };

  // Firma tomada después de entregar: se copia a Odoo sin detener la pantalla
  const firmaAOdoo = ids => { if (st.odoo) odooPedir('firma', { ids: JSON.stringify(ids) }).catch(e => console.warn('EPP: firma sin copiar a Odoo', e)); };

  async function entregarOdoo(id, firma, pendientes, urgente) {
    try {
      await odooPedir('entregar', { id, firma: firma || '', pendientes: JSON.stringify(pendientes), urgente });
    } finally { st.stockOdooEn = 0; }
    await recargar();
    if (firma && pendientes.length) firmaAOdoo(pendientes);
  }

  function pedirPin(app) {
    let id = '';
    try { const d = JSON.parse(localStorage.getItem('SESSION_DATA') || '{}'); id = d.id || d.empleadoId || ''; } catch (e) { }
    return new Promise(resolve => {
      app.innerHTML = `<div class="epp-login"><form class="epp-login-card">
        <span class="epp-ico"><i class="fas fa-hard-hat"></i></span>
        <h1>${st.modo === 'despacho' ? 'Despacho de EPP' : 'Mis EPP'}</h1>
        <p>Ingresa con el ID y la contraseña de la app.</p>
        <label>ID<input name="id" inputmode="numeric" autocomplete="off" required value="${esc(id)}" ${id && window.EppDatos.integrado ? 'readonly' : ''}></label>
        <label>Contraseña<input name="pin" type="password" autocomplete="off" required></label>
        <p class="epp-error" hidden></p>
        <button class="epp-btn primario ancho">Entrar</button>
        ${window.EppDatos.integrado ? '<button type="button" class="epp-btn ancho epp-volver" data-a="inicio"><i class="fas fa-chevron-left"></i> Volver al inicio</button>' : ''}
      </form></div>`;
      const f = app.querySelector('form'), msg = app.querySelector('.epp-error'), b = app.querySelector('button');
      f.addEventListener('submit', async ev => {
        ev.preventDefault();
        b.disabled = true;
        b.classList.add('cargando');
        msg.hidden = true;
        try {
          const r = await window.FirebaseBackend._post({ accion: 'tokenEvaluacion', empleadoId: f.id.value.trim(), pin: f.pin.value });
          if (!r || !r.ok || !r.token) throw new Error((r && r.error) || 'No se pudo verificar tu contraseña.');
          const s = { token: r.token, exp: r.exp, empleadoId: f.id.value.trim(), equipo: r.equipo || [], rrhh: !!r.rrhh, master: !!r.master };
          try { sessionStorage.setItem(KEY_SESION, JSON.stringify(s)); } catch (e) { }
          resolve(s);
        } catch (e) {
          msg.textContent = e.message;
          msg.hidden = false;
          b.disabled = false;
          b.classList.remove('cargando');
        }
      });
    });
  }

  window.EppDatos = {
    demo: false,
    integrado: false,
    MOTIVOS: base.MOTIVOS,
    DIAS_LIMITE_FIRMA: base.DIAS_LIMITE_FIRMA,
    COLABORADORES: [],
    vigencia: base.vigencia,
    firmaPendiente: base.firmaPendiente,
    get CATALOGO() { return st.catalogo; },
    eppDe: id => st.catalogo.find(e => e.id === id) || { nombre: id, icono: 'fa-box', tallas: [], maxCant: 5 },
    esBodega: () => st.bodega,
    // Qué recibe cada quien (SSOMA y administradores)
    puedeConfigurar: () => st.configura,
    configDatos: () => rpc({ accion: 'config' }),
    configurar: p => accion(p),
    // Horario de entrega definido por bodega (config {dias, sinEntrega, nota}); la hora la evalúa cada pantalla con estadoHorario
    horario: () => (st.horario && st.horario.config) || null,
    horarioInfo: () => st.horario,
    estadoHorario: (cfg, ahora) => base.estadoHorario(cfg, ahora),
    textoHorario: base.textoHorario,
    textoDesde: base.textoDesde,
    libreDe: id => !!(st.catalogo.find(e => e.id === id) || {}).libre,
    cadencia: base.cadencia,
    puestosDe: () => st.mi,
    colaborador(id) {
      if (st.yo && st.yo.id === id) return st.yo;
      const s = st.solicitudes.concat(st.enOdoo).find(x => x.empleadoId === id);
      return s ? { id, nombre: s.nombre, area: s.area || '', cargo: s.cargo || '' } : { id, nombre: id, area: '', cargo: '' };
    },

    // Muestra el acceso si hace falta y carga los datos. Devuelve el colaborador
    async iniciar(app, modo) {
      st.modo = modo;
      st.ses = sesionGuardada();
      for (;;) {
        if (!st.ses) st.ses = await pedirPin(app);
        app.innerHTML = window.EppDatos.ESQUELETO || '';
        try { await recargar(); return st.yo; } catch (e) {
          if (e.sesion) { st.ses = null; continue; }
          app.innerHTML = `<div class="epp-vacio"><i class="fas fa-plug-circle-xmark"></i><b>No pudimos cargar tus EPP</b><span>${esc(e.message)}</span><button class="epp-btn primario" data-reintentar>Reintentar</button></div>`;
          app.querySelector('[data-reintentar]')?.addEventListener('click', () => (window.EppDatos.alVencer ? window.EppDatos.alVencer() : location.reload()));
          throw e;
        }
      }
    },
    ESQUELETO: '<div class="epp-esq" role="status" aria-label="Cargando"><span></span><span></span><span></span></div><p class="epp-cargando-txt">Cargando…</p>',
    salir() { cerrarSesion(); location.reload(); },

    async datos() { return { solicitudes: st.odoo ? st.solicitudes.concat(st.enOdoo) : st.solicitudes, stock: st.stock, devoluciones: st.devoluciones || [] }; },
    async misEpp(id) { return base.calcularMisEpp((await this.datos()).solicitudes, id, st.mi); },
    usaOdoo: () => st.odoo,
    errorOdoo: () => st.errorOdoo,
    // Entrega directa: bodega elige persona y artículos; nace «por retirar» y se entrega con el mismo paso
    personas: async () => (await rpc({ accion: 'personas' })).personas,
    // Devoluciones por desvinculación (zapatos y ropa de trabajo): cualquier ficha, también las dadas de baja
    personasTodas: async () => (await rpc({ accion: 'personas', todas: 'si' })).personas,
    registrarDevolucion: (empleadoId, fechaSalida, items, nota) => accion({ accion: 'devolver', empleadoId, fechaSalida, items, nota }),
    miDe: async empleadoId => (await rpc({ accion: 'mi_de', empleadoId })).mi,
    entregaDirecta: (empleadoId, items) => accion({ accion: 'directa', empleadoId, items }),
    async verFirma(id) { return (await rpc({ accion: 'ver_firma', id })).firma; },

    crearSolicitud: (_, items, comentario) => accion({ accion: 'solicitar', items, comentario }),
    cancelar: id => accion({ accion: 'cancelar', id }),
    // Aprobación de un EPP que no es del puesto (jefe inmediato, bodega, SSOMA)
    aprueba: () => st.aprueba,
    porAprobar: async () => st.porAprobar,
    aprobar: id => accion({ accion: 'aprobar', id }),
    noAprobar: (id, _, motivo) => accion({ accion: 'no_aprobar', id, motivo }),
    confirmar: async (id, _, firma) => { await accion({ accion: 'firmar', id, firma }); firmaAOdoo([id]); },
    preparar: id => accion({ accion: 'preparar', id }),
    rechazar: (id, _, motivo) => accion({ accion: 'rechazar', id, motivo }),
    entregar: (id, _, firma, pendientes = [], urgente = '') =>
      st.odoo ? entregarOdoo(id, firma, pendientes, urgente) : accion({ accion: 'entregar', id, firma, pendientes, urgente }),
    guardarHorario: h => accion({ accion: 'horario_guardar', dias: h.dias, sinEntrega: h.sinEntrega, nota: h.nota }),
    marcarLibre: (eppId, libre) => accion({ accion: 'libre', eppId, libre }),
    firmarEnBodega: async (ids, firma) => { await accion({ accion: 'firmar_bodega', ids, firma }); firmaAOdoo(ids); },
    recordar: id => accion({ accion: 'recordar', id }),
    ingresarStock(clave, cant) {
      const [eppId, talla] = clave.split('|');
      return accion({ accion: 'ingreso', eppId, talla, cant: String(cant) });
    },
    reiniciar() { },

    // Actualiza cada minuto con la pantalla visible y sin una ventana abierta
    // Un solo temporizador aunque se abra el módulo varias veces; se detiene si la pantalla ya no está en la app
    alCambiar(fn, cont) {
      window.EppDatos._alActualizar = fn;
      window.EppDatos._contActual = cont || null;
      if (window.EppDatos._timer) return;
      window.EppDatos._timer = setInterval(async () => {
        const c = window.EppDatos._contActual;
        if (document.hidden || document.getElementById('eppDlg') || (c && !c.isConnected)) return;
        if (c && c.classList.contains('epp-ocupado')) return;
        try { await recargar(); window.EppDatos._alActualizar(); } catch (e) { console.warn('EPP: sin actualizar', e); }
      }, 60000);
    }
  };
})();
