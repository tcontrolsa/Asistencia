// Carga global (2026-12-02): que el usuario SIEMPRE vea que algo está pasando.
//
//  · Barra de avance arriba cuando una acción del usuario hace trabajo de red (fetch o FirebaseBackend.procesarAccion).
//  · El botón pulsado muestra un spinner y no admite otro clic hasta que termina (evita duplicados), sin tocar su
//    propiedad `disabled`: el bloqueo es solo de clics mientras dura la acción.
//  · Aviso a los 4 s («sigue procesando») y a los 20 s («tarda más de lo normal») y aviso de falta de conexión.
//  · Solo cuenta lo que inició el usuario (clic, tecla, envío de formulario) o continúa algo que ya estaba en marcha:
//    las sincronizaciones de fondo (cada 2 minutos, avisos, etc.) no muestran nada.
//  · API opcional: TcCarga.iniciar('Guardando…') → devuelve fin();  TcCarga.envolver(fn, { texto }).
//  · No actúa dentro de .epp-raiz (el módulo EPP tiene su propio sistema) ni sobre [data-sin-carga].
//  · Esqueletos: TcCarga.esqueleto(contenedor, 'lista' | 'tarjetas' | 'tabla' | 'perfil' | 'texto').
(() => {
  if (window.TcCarga) return;
  const VENTANA_GESTO_MS = 2000;     // una acción de red cuenta como del usuario si empezó hasta 2 s después de su gesto
  // (la barra aparece con un retardo de 180 ms definido en el CSS: evita parpadeos en lo instantáneo)
  const AVISO_1_MS = 4000, AVISO_2_MS = 20000;
  const GRACIA_BOTON_MS = 350;       // espera por pedidos encadenados antes de liberar el botón

  let ultimoGesto = 0;
  let activas = 0;                   // acciones visibles en curso
  let barra = null, aviso = null, offline = null;
  let tAviso1 = 0, tAviso2 = 0, tLiberar = 0;
  let textoActual = '';
  const botonesOcupados = new Set();
  let botonPendiente = null, botonPendienteEn = 0;

  const ahora = () => Date.now();
  const crear = (tag, cls, attrs = {}) => { const e = document.createElement(tag); e.className = cls; Object.entries(attrs).forEach(([k, v]) => e.setAttribute(k, v)); return e; };
  const raiz = () => document.body || document.documentElement;

  function asegurarUI() {
    if (!barra && raiz()) { barra = crear('div', 'tc-barra', { 'aria-hidden': 'true' }); barra.innerHTML = '<span></span>'; raiz().appendChild(barra); }
    if (!aviso && raiz()) { aviso = crear('div', 'tc-aviso', { role: 'status', 'aria-live': 'polite' }); raiz().appendChild(aviso); }
  }
  function mostrarAviso(html, tono) {
    asegurarUI();
    if (!aviso) return;
    aviso.className = 'tc-aviso visible' + (tono ? ' ' + tono : '');
    aviso.innerHTML = html;
  }
  function ocultarAviso() { if (aviso) aviso.className = 'tc-aviso'; }

  // ---------------------------------------------------------------- actividad visible
  function abrir(texto) {
    activas++;
    if (texto) textoActual = texto;
    if (activas === 1) {
      clearTimeout(tLiberar);
      asegurarUI();
      if (barra) barra.classList.add('activa');   // el retardo lo da la transición CSS, no un temporizador (la página puede estar ocupada)
      tAviso1 = setTimeout(() => mostrarAviso(`<span class="tc-giro"></span><span>${textoActual ? textoActual.replace(/…?$/, '') + '…' : 'Sigue procesando…'} <small>un momento</small></span>`), AVISO_1_MS);
      tAviso2 = setTimeout(() => mostrarAviso('<i class="fas fa-triangle-exclamation"></i><span>Está tardando más de lo normal. <small>Revisa tu conexión; si no avanza, vuelve a intentarlo.</small></span>', 'lento'), AVISO_2_MS);
    }
    // El botón que originó la acción queda ocupado (solo si la acción empezó justo después del clic)
    if (botonPendiente && ahora() - botonPendienteEn < 600 && botonPendiente.isConnected) marcarBoton(botonPendiente);
    let cerrado = false;
    return function fin() {
      if (cerrado) return;
      cerrado = true;
      activas = Math.max(0, activas - 1);
      if (activas === 0) {
        clearTimeout(tAviso1); clearTimeout(tAviso2);
        textoActual = '';
        if (barra) barra.classList.remove('activa');
        ocultarAviso();
        clearTimeout(tLiberar);
        tLiberar = setTimeout(() => { if (activas === 0) liberarBotones(); }, GRACIA_BOTON_MS);
      }
    };
  }
  const silenciosa = () => () => { };   // misma forma que fin(), sin efectos visibles
  const esDelUsuario = () => activas > 0 || (ahora() - ultimoGesto) < VENTANA_GESTO_MS;

  // ---------------------------------------------------------------- botones
  function marcarBoton(b) {
    if (botonesOcupados.has(b)) return;
    botonesOcupados.add(b);
    b.classList.add('tc-cargando');
    b.setAttribute('aria-busy', 'true');
  }
  function liberarBotones() {
    botonesOcupados.forEach(b => { b.classList.remove('tc-cargando'); b.removeAttribute('aria-busy'); });
    botonesOcupados.clear();
    botonPendiente = null;
  }
  const EXCLUIDOS = '.epp-raiz, [data-sin-carga], .nav-item, .det-tab, [role="tab"], .det-tabs, .tc-sin-carga';
  function botonDe(ev) {
    const t = ev.target && ev.target.closest ? ev.target.closest('button, [role="button"], input[type="submit"], input[type="button"], .btn') : null;
    if (!t || t.closest(EXCLUIDOS)) return null;
    if (t.tagName === 'SELECT' || (t.tagName === 'INPUT' && !/^(submit|button)$/i.test(t.type))) return null;
    return t;
  }
  function alGesto(ev) {
    if (!ev.isTrusted) return;   // solo gestos reales: el propio código de la página también dispara eventos 'change' y otros
    ultimoGesto = ahora();
    if (ev.type === 'click') {
      // Menú / pestañas: la pantalla puede tardar en abrir; la barra sale sola si pasa de ~180 ms
      const nav = ev.target && ev.target.closest ? ev.target.closest('.nav-item, .det-tab, [role="tab"]') : null;
      if (nav && !nav.closest('.epp-raiz')) { const fin = abrir(); setTimeout(fin, 900); }
      const b = botonDe(ev);
      // Un botón que ya está ocupado no admite otro clic (anti-duplicado)
      if (b && b.classList.contains('tc-cargando')) { ev.stopImmediatePropagation(); ev.preventDefault(); return; }
      botonPendiente = b; botonPendienteEn = ahora();
    }
  }
  ['pointerdown', 'keydown', 'submit', 'change', 'touchstart'].forEach(t => document.addEventListener(t, alGesto, true));
  document.addEventListener('click', alGesto, true);

  // ---------------------------------------------------------------- red: fetch
  if (typeof window.fetch === 'function') {
    const original = window.fetch.bind(window);
    window.fetch = function (...args) {
      const fin = esDelUsuario() ? abrir() : silenciosa();
      let p;
      try { p = original(...args); } catch (e) { fin(); throw e; }
      return p.then(r => { fin(); return r; }, e => { fin(); throw e; });
    };
  }
  // ---------------------------------------------------------------- red: acciones del backend (Firestore y Apps Script)
  function enganchar() {
    const FB = window.FirebaseBackend;
    if (!FB || FB.__tcCarga || typeof FB.procesarAccion !== 'function') return !!(FB && FB.__tcCarga);
    const o = FB.procesarAccion;
    FB.procesarAccion = function (...a) {
      const fin = esDelUsuario() ? abrir() : silenciosa();
      let p;
      try { p = o.apply(this, a); } catch (e) { fin(); throw e; }
      return Promise.resolve(p).then(r => { fin(); return r; }, e => { fin(); throw e; });
    };
    FB.__tcCarga = true;
    return true;
  }
  if (!enganchar()) { let n = 0; const t = setInterval(() => { if (enganchar() || ++n > 40) clearInterval(t); }, 250); }

  // ---------------------------------------------------------------- sin conexión
  function pintarConexion() {
    if (!raiz()) return;
    if (!offline) { offline = crear('div', 'tc-offline', { role: 'status', 'aria-live': 'polite' }); offline.innerHTML = '<i class="fas fa-wifi"></i> Sin conexión a internet. Lo que hagas ahora puede no guardarse.'; raiz().appendChild(offline); }
    offline.classList.toggle('visible', navigator.onLine === false);
  }
  window.addEventListener('offline', pintarConexion);
  window.addEventListener('online', pintarConexion);
  const iniciarUI = () => { asegurarUI(); pintarConexion(); };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', iniciarUI); else iniciarUI();

  // ---------------------------------------------------------------- API pública
  const ESQ = {
    lista: n => Array.from({ length: n || 5 }, () => '<div class="tc-esq-fila"><span class="tc-esq-circ"></span><div><span class="tc-esq-l w60"></span><span class="tc-esq-l w35"></span></div></div>').join(''),
    tarjetas: n => '<div class="tc-esq-rejilla">' + Array.from({ length: n || 4 }, () => '<div class="tc-esq-tarjeta"><span class="tc-esq-l w40"></span><span class="tc-esq-l w70 alto"></span><span class="tc-esq-l w55"></span></div>').join('') + '</div>',
    tabla: n => '<div class="tc-esq-tabla"><div class="tc-esq-cab"><span></span><span></span><span></span><span></span></div>' + Array.from({ length: n || 6 }, () => '<div class="tc-esq-fila-t"><span></span><span></span><span></span><span></span></div>').join('') + '</div>',
    perfil: () => '<div class="tc-esq-perfil"><span class="tc-esq-circ grande"></span><div><span class="tc-esq-l w60 alto"></span><span class="tc-esq-l w40"></span></div></div>' + '<div class="tc-esq-rejilla">' + Array.from({ length: 3 }, () => '<div class="tc-esq-tarjeta"><span class="tc-esq-l w40"></span><span class="tc-esq-l w70 alto"></span></div>').join('') + '</div>',
    detalle: n => '<div class="tc-esq-perfil"><span class="tc-esq-circ grande"></span><div><span class="tc-esq-l w60 alto"></span><span class="tc-esq-l w40"></span></div></div>' + '<div class="tc-esq-rejilla">' + Array.from({ length: 4 }, () => '<div class="tc-esq-tarjeta"><span class="tc-esq-l w40"></span><span class="tc-esq-l w70 alto"></span><span class="tc-esq-l w55"></span></div>').join('') + '</div>' + ESQ.tabla(n || 6),
    texto: n => '<div class="tc-esq-texto">' + Array.from({ length: n || 4 }, (_, i) => `<span class="tc-esq-l ${i % 3 === 2 ? 'w55' : 'w90'}"></span>`).join('') + '</div>'
  };
  // Atajo seguro para los módulos que se cargan también en páginas sin este archivo
  window.tcEsq = (tipo, n) => window.TcCarga.html(tipo, n);
  window.tcFilas = (cols, n) => window.TcCarga.filas(cols, n);
  window.TcCarga = {
    iniciar(texto) { return abrir(texto); },
    async envolver(fn, opts = {}) {
      const fin = abrir(opts.texto);
      try { return await fn(); } finally { fin(); }
    },
    esqueleto(cont, tipo = 'lista', n) {
      if (!cont) return;
      cont.innerHTML = `<div class="tc-esq" role="status" aria-label="Cargando">${(ESQ[tipo] || ESQ.lista)(n)}</div>`;
    },
    html(tipo = 'lista', n) { return `<div class="tc-esq" role="status" aria-label="Cargando">${(ESQ[tipo] || ESQ.lista)(n)}</div>`; },
    // Filas de esqueleto para un <tbody> (cols = número de columnas)
    filas(cols = 6, n = 5) {
      const celda = i => `<td><span class="tc-esq-l ${['w90', 'w60', 'w70', 'w40'][i % 4]}"></span></td>`;
      return Array.from({ length: n }, () => `<tr class="tc-esq-tr" aria-hidden="true">${Array.from({ length: cols }, (_, i) => celda(i)).join('')}</tr>`).join('');
    },
    get activas() { return activas; },
    get msDesdeGesto() { return ahora() - ultimoGesto; }
  };
})();
