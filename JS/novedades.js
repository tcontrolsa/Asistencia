/* Novedades de la app (window.Novedades). Lista en /novedades.json (se publica junto con cada cambio):
 *   { id, fecha 'aaaa-mm-dd', titulo, texto, para: 'todos' | 'supervisores' | 'admin', tarjeta: true|false }
 * - «Más → Novedades»: lista completa para quien corresponda; un punto en «Más» marca lo no visto.
 * - Tarjeta en Inicio: solo las marcadas con tarjeta, máximo una a la vez, dura 7 días y no más de una por semana
 *   por persona; se cierra con «Entendido» y no vuelve. Nada de ventanas emergentes. */
(function () {
  'use strict';
  const DIAS_TARJETA = 7, ESPERA_TARJETAS_MS = 7 * 86400000;
  let items = null, cargando = null;

  const yo = () => (typeof empleado !== 'undefined' && empleado && empleado.id) ? String(empleado.id) : '';
  const ls = (k, d) => { try { return JSON.parse(localStorage.getItem(k) || 'null') ?? d; } catch (e) { return d; } };
  const lsSet = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { } };
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  function leCorresponde(n) {
    const p = n.para || 'todos';
    if (p === 'todos') return true;
    if (p === 'supervisores') return !!(typeof empleado !== 'undefined' && empleado && empleado.esSupervisor);
    if (p === 'admin') return typeof ADMIN_ID !== 'undefined' && yo() === String(ADMIN_ID);
    return false;
  }

  async function cargar() {
    if (items) return items;
    if (cargando) return cargando;
    cargando = (async () => {
      const c = ls('tcn_cache', null);
      if (c && Date.now() - c.t < 3600000) return (items = c.items);
      try {
        const r = await fetch('./novedades.json?t=' + Math.floor(Date.now() / 3600000), { cache: 'no-cache' });
        const j = await r.json();
        items = Array.isArray(j.items) ? j.items : [];
        lsSet('tcn_cache', { t: Date.now(), items });
      } catch (e) { items = (c && c.items) || []; }
      return items;
    })().finally(() => { cargando = null; });
    return cargando;
  }

  const visibles = lista => lista.filter(leCorresponde).sort((a, b) => String(b.fecha).localeCompare(String(a.fecha)));
  const vistas = () => ls('tcn_vistas_' + yo(), []);
  const fechaLegible = f => { const [y, m, d] = String(f).split('-'); const M = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic']; return `${+d} ${M[+m - 1] || ''} ${y}`; };

  async function actualizarPunto() {
    if (!yo()) return;
    const lista = visibles(await cargar()), v = new Set(vistas());
    const hayNuevas = lista.some(n => !v.has(n.id));
    const btn = document.getElementById('navItemMas'), item = document.getElementById('navItemNovedades');
    if (btn) btn.classList.toggle('tcn-punto', hayNuevas);
    if (item) item.classList.toggle('tcn-punto', hayNuevas);
  }

  async function pintarTarjeta() {
    try {
      const id = yo();
      if (!id || typeof currentPage === 'undefined' || currentPage !== 'home') return;
      const page = document.querySelector('#mainContent > .page');
      if (!page || document.getElementById('tcnTarjeta')) return;
      const lista = visibles(await cargar());
      const cerradas = new Set(ls('tcn_cerradas_' + id, []));
      const ultimaCierre = ls('tcn_ultima_' + id, 0);
      const hoy = Date.now();
      const n = lista.find(x => x.tarjeta && !cerradas.has(x.id) && hoy - Date.parse(x.fecha + 'T12:00:00') <= DIAS_TARJETA * 86400000);
      if (!n || hoy - ultimaCierre < ESPERA_TARJETAS_MS) return;
      if (currentPage !== 'home' || document.getElementById('tcnTarjeta')) return;
      const div = document.createElement('div');
      div.id = 'tcnTarjeta'; div.className = 'tcn-tarjeta';
      div.innerHTML = `<div class="tcn-ico"><i class="fas fa-bullhorn"></i></div>
        <div class="tcn-txt"><b>${esc(n.titulo)}</b><span>${esc(n.texto)}</span>
        <div class="tcn-acc"><button type="button" data-ok>Entendido</button><button type="button" data-ver>Ver novedades</button></div></div>`;
      div.querySelector('[data-ok]').onclick = () => {
        lsSet('tcn_cerradas_' + id, [...cerradas, n.id]); lsSet('tcn_ultima_' + id, Date.now());
        const v = new Set(vistas()); v.add(n.id); lsSet('tcn_vistas_' + id, [...v]);
        div.remove(); actualizarPunto();
      };
      div.querySelector('[data-ver]').onclick = () => { if (typeof navigateTo === 'function') navigateTo('novedades'); };
      page.insertBefore(div, page.firstChild);
    } catch (e) { console.warn('Novedades:', e.message || e); }
  }

  async function pagina(cont) {
    cont.innerHTML = '<div class="tcn-lista"><h2><i class="fas fa-bullhorn"></i> Novedades</h2><p class="tcn-vacio">Cargando…</p></div>';
    const lista = visibles(await cargar()), v = new Set(vistas());
    cont.innerHTML = `<div class="tcn-lista"><h2><i class="fas fa-bullhorn"></i> Novedades</h2>${lista.length ? lista.map(n => `
      <article class="tcn-item${v.has(n.id) ? '' : ' tcn-nueva'}"><small>${esc(fechaLegible(n.fecha))}${v.has(n.id) ? '' : ' · <em>Nueva</em>'}</small>
      <h3>${esc(n.titulo)}</h3><p>${esc(n.texto)}</p></article>`).join('') : '<p class="tcn-vacio">Aún no hay novedades.</p>'}</div>`;
    lsSet('tcn_vistas_' + yo(), [...new Set([...v, ...lista.map(n => n.id)])]);
    actualizarPunto();
  }

  const css = document.createElement('style');
  css.textContent = `
  .tcn-tarjeta{display:flex;gap:12px;margin:10px 0 6px;padding:12px 14px;background:#eff6ff;border:1.5px solid #bfdbfe;border-radius:16px;animation:puAparece .3s ease}
  .tcn-ico{width:36px;height:36px;flex:0 0 36px;border-radius:11px;background:#dbeafe;color:#1d4ed8;display:grid;place-items:center}
  .tcn-txt{display:flex;flex-direction:column;gap:3px;text-align:left}.tcn-txt b{font-size:13.5px;color:#0f172a}.tcn-txt span{font-size:12px;color:#475569;line-height:1.4}
  .tcn-acc{display:flex;gap:14px;margin-top:6px}.tcn-acc button{background:none;border:none;padding:4px 0;font:inherit;font-size:12px;font-weight:800;color:#1d4ed8;cursor:pointer}
  .tcn-acc button[data-ok]{color:#0f172a}
  .tcn-lista{padding:6px 4px 30px}.tcn-lista h2{font-size:18px;margin:6px 0 14px}.tcn-lista h2 i{color:#2563eb;margin-right:6px}
  .tcn-item{background:#fff;border:1.5px solid #e2e8f0;border-radius:14px;padding:12px 14px;margin-bottom:10px;text-align:left}
  .tcn-item.tcn-nueva{border-color:#93c5fd;background:#f8fbff}.tcn-item small{color:#64748b;font-size:11.5px}.tcn-item em{color:#2563eb;font-style:normal;font-weight:800}
  .tcn-item h3{font-size:14px;margin:3px 0 4px;color:#0f172a}.tcn-item p{font-size:12.5px;color:#475569;line-height:1.45;margin:0}
  .tcn-vacio{color:#64748b;font-size:13px}
  .nav-item.tcn-punto{position:relative}.nav-item.tcn-punto::after{content:'';position:absolute;top:6px;right:calc(50% - 20px);width:9px;height:9px;border-radius:50%;background:#ef4444;border:2px solid #fff}`;
  document.head.appendChild(css);

  window.Novedades = { pintarTarjeta, actualizarPunto, pagina };
})();
