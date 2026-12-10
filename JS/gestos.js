/* Gestos de la app (celular): deslizar a izquierda o derecha sobre el contenido cambia de sección.
 *  - Si la pantalla tiene pestañas (TcPestanas), pasa a la pestaña vecina; en la primera o la última
 *    sigue con la pantalla vecina del menú inferior (Inicio · Almuerzo · Permisos · Resumen).
 *  - No actúa sobre campos de texto, listas que se desplazan de lado, ventanas emergentes, mapas ni al
 *    seleccionar texto, y solo con un gesto claramente horizontal y rápido. */
(function () {
  'use strict';
  const UMBRAL_X = 70, RELACION = 1.7, MAX_MS = 700;
  let ini = null;

  const contenido = () => document.getElementById('mainContent');
  const reducir = () => window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;

  function desplazaDeLado(el, raiz) {
    for (let n = el; n && n !== raiz && n.nodeType === 1; n = n.parentElement) {
      const cs = getComputedStyle(n);
      if (/(auto|scroll)/.test(cs.overflowX) && n.scrollWidth > n.clientWidth + 4) return true;
    }
    return false;
  }

  function pantallas() {
    return [...document.querySelectorAll('.bottom-nav > .nav-item[data-page]:not(.nav-item-mas)')]
      .filter(b => b.offsetParent !== null && b.style.display !== 'none').map(b => b.dataset.page);
  }

  function irA(pagina, dir) {
    if (typeof navigateTo !== 'function') return;
    const c = contenido();
    if (c && !reducir()) {
      c.style.transition = 'transform .12s ease-out, opacity .12s ease-out';
      c.style.transform = `translateX(${dir * -24}px)`; c.style.opacity = '.4';
      setTimeout(() => { c.style.transition = ''; c.style.transform = ''; c.style.opacity = ''; }, 140);
    }
    navigateTo(pagina);
    if (navigator.vibrate) { try { navigator.vibrate(8); } catch (e) { } }
  }

  // dir = 1: el dedo fue hacia la izquierda (siguiente); -1: hacia la derecha (anterior)
  function mover(dir) {
    const c = contenido();
    const barra = c && [...c.querySelectorAll('.tcp-barra')].find(b => b.offsetParent !== null);
    if (barra) {
      const tabs = [...barra.querySelectorAll('.tcp-tab')].filter(t => t.offsetParent !== null);
      const i = tabs.findIndex(t => t.getAttribute('aria-selected') === 'true');
      const j = i + dir;
      if (i >= 0 && j >= 0 && j < tabs.length) { tabs[j].click(); return; }
    }
    const lista = pantallas(), k = lista.indexOf(typeof currentPage !== 'undefined' ? currentPage : '');
    if (k < 0) return;                       // desde «Más» no se desliza a otra pantalla
    const sig = lista[k + dir];
    if (sig) irA(sig, dir);
  }

  document.addEventListener('touchstart', ev => {
    ini = null;
    if (ev.touches.length !== 1 || !(typeof isAuthenticated !== 'undefined' && isAuthenticated)) return;
    const c = contenido(), t = ev.touches[0], el = ev.target;
    if (!c || !c.contains(el)) return;
    if (el.closest('input, textarea, select, [contenteditable], canvas, iframe, .tcp-barra, [data-sin-gestos]')) return;
    if (desplazaDeLado(el, c)) return;
    const sel = window.getSelection && getSelection();
    if (sel && String(sel).length) return;
    ini = { x: t.clientX, y: t.clientY, t: Date.now() };
  }, { passive: true });

  document.addEventListener('touchend', ev => {
    if (!ini) return;
    const t = ev.changedTouches[0], dx = t.clientX - ini.x, dy = t.clientY - ini.y, ms = Date.now() - ini.t;
    ini = null;
    if (ms > MAX_MS || Math.abs(dx) < UMBRAL_X || Math.abs(dx) < Math.abs(dy) * RELACION) return;
    if (document.querySelector('.pu-modal, .nav-mas:not([hidden])')) return;
    mover(dx < 0 ? 1 : -1);
  }, { passive: true });

  document.addEventListener('touchcancel', () => { ini = null; }, { passive: true });
})();
