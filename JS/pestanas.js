/* Pestañas de la app (TcPestanas): reparte una pantalla larga en secciones.
 * Uso: pon data-pest="id" a cada bloque, escribe TcPestanas.barra('clave', [{id, texto, icono, n}]) antes
 * de los bloques y llama TcPestanas.montar(raiz, 'clave'). Los bloques ocultos siguen en el DOM, así que
 * el código que los busca por id sigue funcionando. La pestaña elegida se recuerda mientras dure la sesión. */
(function () {
  'use strict';
  const guardada = clave => { try { return sessionStorage.getItem('tcp_' + clave) || ''; } catch (e) { return ''; } };
  const guardar = (clave, id) => { try { sessionStorage.setItem('tcp_' + clave, id); } catch (e) { } };
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  function barra(clave, pestanas) {
    return `<nav class="tcp-barra" role="tablist" data-tcp="${esc(clave)}">${pestanas.map(p =>
      `<button type="button" role="tab" class="tcp-tab" data-id="${esc(p.id)}" aria-selected="false">${p.icono ? `<i class="fas ${esc(p.icono)}"></i>` : ''}<span>${esc(p.texto)}</span>${p.n ? `<b class="tcp-n">${esc(p.n)}</b>` : ''}</button>`).join('')}</nav>`;
  }

  // animar: solo al tocar una pestaña (no al montar la pantalla). El contenido nuevo entra desde el lado de la
  // pestaña elegida: derecha si está después de la anterior, izquierda si está antes.
  function activar(raiz, clave, id, animar) {
    const nav = raiz.querySelector(`.tcp-barra[data-tcp="${clave}"]`);
    if (!nav) return;
    const tabs = [...nav.querySelectorAll('.tcp-tab')];
    const antes = tabs.findIndex(b => b.getAttribute('aria-selected') === 'true');
    const ahora = tabs.findIndex(b => b.dataset.id === id);
    nav.querySelectorAll('.tcp-tab').forEach(b => {
      const on = b.dataset.id === id;
      b.setAttribute('aria-selected', on ? 'true' : 'false');
      b.tabIndex = on ? 0 : -1;
      if (on && nav.scrollWidth > nav.clientWidth) b.scrollIntoView({ block: 'nearest', inline: 'center' });
    });
    raiz.querySelectorAll(`[data-pest-de="${clave}"]`).forEach(p => {
      const visible = p.dataset.pest === id;
      p.classList.toggle('tcp-oculto', !visible);
      p.classList.remove('tcp-entra-d', 'tcp-entra-i');
      if (visible && animar && antes !== -1 && antes !== ahora) {
        void p.offsetWidth;   // reinicia la animación si se toca rápido
        p.classList.add(ahora > antes ? 'tcp-entra-d' : 'tcp-entra-i');
        p.addEventListener('animationend', () => p.classList.remove('tcp-entra-d', 'tcp-entra-i'), { once: true });
      }
    });
  }

  function montar(raiz, clave, opciones) {
    const nav = raiz && raiz.querySelector(`.tcp-barra[data-tcp="${clave}"]`);
    if (!nav) return;
    const ids = [...nav.querySelectorAll('.tcp-tab')].map(b => b.dataset.id);
    const inicial = [guardada(clave), (opciones || {}).inicial, ids[0]].find(x => x && ids.includes(x));
    // los bloques se asocian a la barra por su data-pest dentro de la misma raíz
    raiz.querySelectorAll('[data-pest]').forEach(p => { if (!p.dataset.pestDe) p.dataset.pestDe = clave; });
    activar(raiz, clave, inicial);
    nav.addEventListener('click', ev => {
      const b = ev.target.closest('.tcp-tab');
      if (!b) return;
      guardar(clave, b.dataset.id);
      activar(raiz, clave, b.dataset.id, true);
      const alto = nav.getBoundingClientRect().top;
      const sc = raiz.closest('.main-content') || document.scrollingElement;
      if (sc && alto < 0) sc.scrollTop += alto - 8;
      if (opciones && opciones.alCambiar) opciones.alCambiar(b.dataset.id);
    });
    nav.addEventListener('keydown', ev => {
      if (ev.key !== 'ArrowRight' && ev.key !== 'ArrowLeft') return;
      const tabs = [...nav.querySelectorAll('.tcp-tab')], i = tabs.indexOf(document.activeElement);
      if (i < 0) return;
      const s = tabs[(i + (ev.key === 'ArrowRight' ? 1 : tabs.length - 1)) % tabs.length];
      s.focus(); s.click(); ev.preventDefault();
    });
  }

  // Para pantallas que repintan todo al cambiar de sección: hace entrar `el` desde el lado indicado
  function entrar(el, lado) {
    if (!el || (lado !== 'd' && lado !== 'i')) return;
    el.classList.remove('tcp-entra-d', 'tcp-entra-i');
    void el.offsetWidth;
    el.classList.add(lado === 'd' ? 'tcp-entra-d' : 'tcp-entra-i');
    el.addEventListener('animationend', () => el.classList.remove('tcp-entra-d', 'tcp-entra-i'), { once: true });
  }

  window.TcPestanas = { barra, montar, activar, entrar };
})();
