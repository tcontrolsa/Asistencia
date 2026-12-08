// Panel → Opciones adicionales → Operaciones: tolerancia de atraso, igual para todos.
// Se guarda en configuracion/tolerancia_atraso con la fecha desde la que rige; las reglas la leen con
// ReglasJornada.toleranciaDe(fecha). No admite fechas de períodos ya cerrados.
(() => {
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const toast = (m, t) => (typeof mostrarToast === 'function' ? mostrarToast(m, t) : alert(m));
  const RJ = () => window.ReglasJornada;
  const fechaCorta = f => String(f || '').slice(0, 10).split('-').reverse().join('/');
  const hoy = () => (typeof getLocalHoyStr === 'function' ? getLocalHoyStr() : new Date().toISOString().slice(0, 10));
  const quien = () => { try { return JSON.parse(localStorage.getItem('SUPERVISOR_SESSION') || '{}').nombre || ''; } catch (e) { return ''; } };
  let guardando = false;

  function pintar() {
    const caja = document.getElementById('cajaToleranciaAtraso');
    if (!caja || !RJ() || !RJ().toleranciaDe) return;
    const actual = RJ().toleranciaDe(hoy());
    const inicio = RJ().periodoDe().inicio;
    const limite = RJ().minAHM(RJ().HORA_ENTRADA_REF + actual);
    const ultimo = (window._cambiosTolerancia || []).slice(-1)[0];
    caja.innerHTML = `<h4 style="font-size:14.5px; font-weight:800; color:var(--g800); margin:0 0 4px 0;"><i class="fas fa-stopwatch" style="color:#d97706; margin-right:6px;"></i> Tolerancia de atraso</h4>
      <p style="font-size:11.5px; color:var(--g500); margin:0 0 10px;">Vigente para todos: <strong>${actual} minutos</strong> (con entrada a las 07:30, hasta las ${limite} no es atraso ni faltante). Pasado ese margen el atraso se cuenta desde la hora de entrada.</p>
      <form data-tol style="display:flex; gap:12px; flex-wrap:wrap; align-items:flex-end;">
        <label style="font-size:11px; font-weight:700; color:#334155;">MINUTOS<br><input name="min" type="number" min="0" max="60" step="1" required value="${actual}" style="width:90px; padding:8px 10px; border-radius:8px; border:1.5px solid #cbd5e1; font-size:13px;"></label>
        <label style="font-size:11px; font-weight:700; color:#334155;">RIGE DESDE<br><input name="desde" type="date" required min="${inicio}" value="${hoy()}" style="padding:7px 10px; border-radius:8px; border:1.5px solid #cbd5e1; font-size:13px;"></label>
        <button type="submit" class="btn btn-primary" ${guardando ? 'disabled' : ''} style="padding:10px 18px; font-size:12px; font-weight:700; border-radius:8px;">${guardando ? '<i class="fas fa-spinner fa-spin"></i> Guardando…' : '<i class="fas fa-check"></i> Guardar'}</button>
      </form>
      <p style="font-size:11px; color:var(--g500); margin:8px 0 0;">Se puede fechar desde el ${fechaCorta(inicio)} (período abierto). Los descuentos a vacaciones y rol se recalculan en la madrugada.${ultimo && ultimo.por ? ` Último cambio: ${esc(ultimo.por)}, ${fechaCorta(ultimo.en)}.` : ''}</p>`;
  }

  document.addEventListener('submit', async ev => {
    if (!ev.target.matches('[data-tol]')) return;
    ev.preventDefault();
    if (guardando) return;
    if (!(typeof tienePermisoAdmin === 'function' && tienePermisoAdmin())) return toast('Solo los administradores cambian la tolerancia', 'warning');
    const min = Number(ev.target.min.value), desde = ev.target.desde.value;
    if (!Number.isInteger(min) || min < 0 || min > 60) return toast('Escribe un número de 0 a 60 minutos', 'error');
    if (!desde || desde < RJ().periodoDe().inicio) return toast('La fecha no puede ser de un período cerrado', 'error');
    guardando = true; pintar();
    try {
      await window.FirebaseBackend.guardarToleranciaAtraso({ min, desde, supervisor: quien() });
      toast(`Tolerancia de ${min} minutos desde el ${fechaCorta(desde)}`, 'success');
      if (typeof limpiarCachesLocales === 'function') limpiarCachesLocales();
      if (typeof cargarDatosCompletos === 'function') cargarDatosCompletos(true, true);
    } catch (e) { toast('No se pudo guardar: ' + (e.message || e), 'error'); }
    guardando = false; pintar();
  });

  // Se pinta al abrir la sección (los datos ya cargaron para entonces)
  document.addEventListener('click', ev => {
    if (ev.target.closest('#btnSecSistema, #navItemOpciones')) setTimeout(pintar, 0);
  });
  window.pintarToleranciaAtraso = pintar;
})();
