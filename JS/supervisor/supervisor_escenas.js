// Panel → Opciones adicionales → Operaciones: calendario de escenas del Inicio de la app (Navidad, Años viejos, ...).
// Cada escena tiene un periodo del año (mes y día, se repite cada año). Se guarda en configuracion/escenas_inicio
// (FirebaseBackend.guardarEscenasInicio); la app lo lee al cargar su configuración. Solo lo cambian los administradores.
(() => {
  const E = () => window.EscenasInicio;
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const toast = (m, t) => (typeof mostrarToast === 'function' ? mostrarToast(m, t) : alert(m));
  const quien = () => { try { return JSON.parse(localStorage.getItem('SUPERVISOR_SESSION') || '{}').nombre || ''; } catch (e) { return ''; } };
  const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
  const esAdmin = () => typeof tienePermisoAdmin === 'function' && tienePermisoAdmin();
  const sel = (nombre, valor, n, lista, dis) => `<select name="${nombre}" ${dis ? 'disabled' : ''} style="padding:6px 8px; border-radius:8px; border:1px solid #cbd5e1; font-size:12px;">${
    Array.from({ length: n }, (_, i) => `<option value="${i + 1}" ${i + 1 === valor ? 'selected' : ''}>${lista ? lista[i] : i + 1}</option>`).join('')}</select>`;
  let guardando = false, previa = '', maestra = null, pausaSel = null;   // previa: escena en la vista previa; maestra/pausaSel: valores sin guardar

  function pintar() {
    const caja = document.getElementById('cajaEscenasInicio');
    if (!caja || !E()) return;
    const admin = esAdmin(), dis = !admin || guardando, o = E().opciones();
    if (maestra === null) maestra = o.activa;
    if (pausaSel === null) pausaSel = o.pausa;
    const hoy = E().escenaDe();
    if (!previa || !E().lista().some(x => x.id === previa && x.lista)) previa = (E().lista().find(x => x.id === hoy) || E().lista().find(x => x.lista) || {}).id || '';
    const filas = E().lista().map(s => {
      const [dm, dd] = s.desde.split('-').map(Number), [hm, hd] = s.hasta.split('-').map(Number);
      return `<tr data-id="${esc(s.id)}" style="border-top:1px solid #e2e8f0;">
        <td style="padding:8px 6px; min-width:170px;"><b style="font-size:13px; color:#0f172a;">${esc(s.nombre)}</b>${hoy === s.id ? ' <span style="font-size:10px; font-weight:800; color:#166534; background:#dcfce7; border-radius:6px; padding:1px 6px;">HOY</span>' : ''}
          <div style="font-size:11px; color:#64748b;">${esc(s.detalle)}</div></td>
        <td style="padding:8px 6px; text-align:center;"><input type="checkbox" name="activa" ${s.activa ? 'checked' : ''} ${dis || !s.lista ? 'disabled' : ''} title="${s.lista ? 'Escena activa' : 'Todavía no está dibujada'}"></td>
        <td style="padding:8px 6px; white-space:nowrap;">${sel('dd', dd, 31, null, dis)} ${sel('dm', dm, 12, MESES, dis)}</td>
        <td style="padding:8px 6px; white-space:nowrap;">${sel('hd', hd, 31, null, dis)} ${sel('hm', hm, 12, MESES, dis)}</td>
        <td style="padding:8px 6px; font-size:11px; text-align:right;">${s.lista ? `<button type="button" data-previa="${esc(s.id)}" style="border:0; background:none; color:#2563eb; font-weight:700; font-size:11px; cursor:pointer; padding:0;"><i class="fas fa-play"></i> Vista previa</button> · <a href="index.html?escena=${encodeURIComponent(s.id)}" target="_blank" rel="noopener" style="color:#64748b; font-weight:700;">En la app</a>` : '<span style="color:#94a3b8;">En preparación</span>'}</td>
      </tr>`;
    }).join('');
    const sol = E().solapes();
    caja.innerHTML = `<h4 style="font-size:14.5px; font-weight:800; color:var(--g800); margin:0 0 4px 0;"><i class="fas fa-calendar-days" style="color:#7c3aed; margin-right:6px;"></i> Calendario de escenas del Inicio</h4>
      <p style="font-size:11.5px; color:var(--g500); margin:0 0 10px;">Cada escena sale en la «línea de producción» del Inicio de la app durante su periodo, cada año. ${hoy ? `Hoy se muestra: <strong>${esc((E().lista().find(x => x.id === hoy) || {}).nombre || hoy)}</strong>.` : 'Hoy no hay ninguna escena.'} Si dos periodos coinciden, gana la que está primero en la lista.</p>
      <form data-escenas>
        <div style="display:flex; gap:18px; align-items:center; flex-wrap:wrap; margin:0 0 10px; padding:9px 12px; background:#f8fafc; border:1px solid #e2e8f0; border-radius:10px;">
          <label style="display:flex; gap:7px; align-items:center; font-size:12.5px; font-weight:700; color:#0f172a;"><input type="checkbox" name="maestra" ${maestra ? 'checked' : ''} ${dis ? 'disabled' : ''}> Mostrar las escenas en el Inicio de la app</label>
          <label style="display:flex; gap:7px; align-items:center; font-size:12px; color:#334155;">Repetir cada <input type="number" name="pausa" min="${E().PAUSA_MIN}" max="${E().PAUSA_MAX}" value="${pausaSel}" ${dis ? 'disabled' : ''} style="width:62px; padding:5px 7px; border-radius:8px; border:1px solid #cbd5e1; font-size:12px;"> segundos <span style="color:#94a3b8;">(${E().PAUSA_MIN} a ${E().PAUSA_MAX})</span></label>
        </div>
        <div style="overflow-x:auto;"><table style="width:100%; border-collapse:collapse; font-size:12px;">
          <thead><tr style="text-align:left; font-size:10.5px; color:#64748b; font-weight:800;"><th style="padding:4px 6px;">ESCENA</th><th style="padding:4px 6px; text-align:center;">ACTIVA</th><th style="padding:4px 6px;">DESDE</th><th style="padding:4px 6px;">HASTA</th><th></th></tr></thead>
          <tbody>${filas}</tbody></table></div>
        ${sol.length ? `<p style="font-size:11.5px; color:#b45309; margin:8px 0 0;"><i class="fas fa-triangle-exclamation"></i> Se cruzan: ${sol.map(p => esc(p.join(' y '))).join('; ')}.</p>` : ''}
        <div style="display:flex; gap:12px; align-items:center; flex-wrap:wrap; margin-top:10px;">
          <button type="submit" class="btn btn-primary" ${dis ? 'disabled' : ''} style="padding:10px 18px; font-size:12px; font-weight:700; border-radius:8px; opacity:${dis ? .55 : 1};">${guardando ? '<i class="fas fa-spinner fa-spin"></i> Guardando…' : 'Guardar calendario'}</button>
          <span style="font-size:11px; color:var(--g500);">${admin ? 'La animación aparece en Inicio → Hoy al marcar la entrada. «En la app» abre la escena sin esperar su fecha.' : 'Solo los administradores cambian el calendario.'}</span>
        </div>
      </form>
      <div style="margin-top:14px; padding-top:12px; border-top:1px dashed #cbd5e1;">
        <div style="font-size:12px; font-weight:800; color:#0f172a; margin-bottom:8px;"><i class="fas fa-eye" style="color:#7c3aed; margin-right:6px;"></i> Vista previa <span style="font-weight:500; color:#64748b;">· así se ve en el teléfono, con tiempos reales</span></div>
        <div id="escenasPrevia"></div>
      </div>`;
    pintarPrevia();
  }

  // Vista previa: la misma animación de la app (escena_vista_previa.html) dentro de un marco, sin datos reales ni sesión
  function pintarPrevia() {
    const cont = document.getElementById('escenasPrevia');
    if (!cont || !E()) return;
    const listas = E().lista().filter(s => s.lista);
    const tabs = listas.map(s => `<button type="button" data-previa="${esc(s.id)}" style="border:1px solid ${s.id === previa ? '#7c3aed' : '#cbd5e1'}; background:${s.id === previa ? '#7c3aed' : '#fff'}; color:${s.id === previa ? '#fff' : '#334155'}; border-radius:999px; padding:5px 13px; font-size:11.5px; font-weight:700; cursor:pointer;">${esc(s.nombre)}</button>`).join(' ');
    const src = previa ? `escena_vista_previa.html?escena=${encodeURIComponent(previa)}` : '';
    cont.innerHTML = `<div style="display:flex; gap:6px; flex-wrap:wrap; margin-bottom:8px;">${tabs}</div>
      ${src ? `<iframe title="Vista previa de la escena" data-src="${src}" src="${src}" style="width:100%; max-width:480px; height:262px; border:1px solid #e2e8f0; border-radius:12px; background:#f1f5f9; display:block;"></iframe>` : '<div style="font-size:12px; color:#64748b;">No hay escenas disponibles.</div>'}`;
  }

  document.addEventListener('submit', async ev => {
    if (!ev.target.matches('[data-escenas]')) return;
    ev.preventDefault();
    if (guardando) return;
    if (!esAdmin()) return toast('Solo los administradores cambian el calendario', 'warning');
    const dosD = n => String(n).padStart(2, '0');
    const escenas = [];
    for (const tr of ev.target.querySelectorAll('tr[data-id]')) {
      const v = n => Number(tr.querySelector(`[name="${n}"]`).value);
      const ok = (m, d) => new Date(2024, m - 1, d).getMonth() === m - 1;   // 2024 es bisiesto: acepta el 29 de febrero
      if (!ok(v('dm'), v('dd')) || !ok(v('hm'), v('hd'))) return toast('Revisa las fechas: ese día no existe en el mes elegido', 'error');
      escenas.push({ id: tr.dataset.id, desde: `${dosD(v('dm'))}-${dosD(v('dd'))}`, hasta: `${dosD(v('hm'))}-${dosD(v('hd'))}`, activa: tr.querySelector('[name="activa"]').checked });
    }
    guardando = true; pintar();
    try {
      const pausa = Number(ev.target.querySelector('[name="pausa"]').value);
      if (!Number.isFinite(pausa) || pausa < E().PAUSA_MIN || pausa > E().PAUSA_MAX) { guardando = false; pintar(); return toast(`La repetición debe estar entre ${E().PAUSA_MIN} y ${E().PAUSA_MAX} segundos`, 'error'); }
      await window.FirebaseBackend.guardarEscenasInicio({ escenas, activa: ev.target.querySelector('[name="maestra"]').checked, pausa, supervisor: quien() });
      maestra = null; pausaSel = null;
      toast('Calendario de escenas guardado', 'success');
    } catch (e) { toast('No se pudo guardar: ' + (e.message || e), 'error'); }
    guardando = false; pintar();
  });

  document.addEventListener('click', ev => {
    const b = ev.target.closest('[data-previa]');
    if (!b) return;
    previa = b.dataset.previa;
    pintarPrevia();
    const cont = document.getElementById('escenasPrevia');
    if (cont && cont.scrollIntoView) cont.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  });
  document.addEventListener('change', ev => {
    if (!ev.target.closest('[data-escenas]')) return;
    if (ev.target.name === 'maestra') maestra = ev.target.checked;
    if (ev.target.name === 'pausa') pausaSel = ev.target.value;
  });

  // Se pinta al abrir la sección, igual que la tolerancia de atraso
  document.addEventListener('click', ev => {
    if (!ev.target.closest('#btnSecSistema, #navItemOpciones')) return;
    setTimeout(pintar, 0);
    // Trae el calendario guardado en Firestore (la copia local puede ser vieja) y repinta
    Promise.resolve(window.FirebaseBackend && window.FirebaseBackend.cargarEscenasInicio && window.FirebaseBackend.cargarEscenasInicio()).then(pintar).catch(() => {});
  });
  window.pintarEscenasInicio = pintar;
})();
