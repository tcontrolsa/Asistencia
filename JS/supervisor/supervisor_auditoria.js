// Panel → controles de consistencia de datos (2026-12-02, tras el caso 2011: el reporte descartaba marcaciones anteriores
// a la fecha de ingreso de la ficha y no coincidía con el Historial del período).
//
//  1. confirmarFechaIngreso(id, fecha)  → advierte al guardar un ingreso posterior a la primera marcación real
//                                         (lo usan el Directorio y la matriz de evaluación).
//  2. revisarFechasIngreso()            → Directorio → «Revisar ingresos»: fichas con marcaciones anteriores a su ingreso.
//  3. verificarReportes()               → Reportes → «Verificar»: revisa, persona por persona, que ningún día con marcación
//                                         (lo que muestra el Historial) falte en los días trabajados del reporte. Úsalo después
//                                         de cualquier cambio en las reglas de jornada o en el reporte. Que el reporte cuente MÁS
//                                         días que marcaciones es normal (trabajo en campo sin marcar), por eso no se marca.
(() => {
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const toast = (m, t) => (typeof mostrarToast === 'function' ? mostrarToast(m, t) : alert(m));
  const cache = () => (typeof empCache !== 'undefined' && Array.isArray(empCache) ? empCache : []);
  const norm = f => ((typeof normalizarFechaStr === 'function') ? normalizarFechaStr(f) : String(f || '').slice(0, 10)) || '';
  const valida = f => /^\d{4}-\d{2}-\d{2}$/.test(f);
  const corta = f => { const m = String(f || '').match(/^(\d{4})-(\d{2})-(\d{2})/); return m ? `${m[3]}/${m[2]}/${m[1]}` : '—'; };
  const esAdmin = () => typeof tienePermisoAdmin === 'function' && tienePermisoAdmin();
  const ASISTENCIA = ['ENTRADA', 'SALIDA', 'RETORNO_CAMPO', 'SALIDA_CAMPO', 'ENTRADA_CAMPO'];   // misma lista que el reporte

  // Primer día con una marcación real (cualquier tipo de entrada/salida)
  function primeraMarcacion(e) {
    let min = '';
    (Array.isArray(e && e.registros) ? e.registros : []).forEach(r => {
      if (!ASISTENCIA.includes(String(r.tipo || '').toUpperCase())) return;
      const f = norm(r.fecha);
      if (valida(f) && f >= '2020-01-01' && (!min || f < min)) min = f;
    });
    return min;
  }
  const ingresoDe = e => norm(e && (e.fecha_ingreso || e.fechaIngreso));

  // ------------------------------------------------------------------ 1. advertencia al guardar
  window.confirmarFechaIngreso = function (id, nueva) {
    nueva = norm(nueva);
    const e = cache().find(x => String(x.id).trim() === String(id).trim());
    if (!e || !valida(nueva) || nueva === ingresoDe(e)) return true;
    const primera = primeraMarcacion(e);
    if (!primera || nueva <= primera) return true;
    return confirm(`${e.nombre || e.id} tiene marcaciones desde el ${corta(primera)}, pero la fecha de ingreso que vas a guardar es ${corta(nueva)}.\n\n`
      + 'El seguimiento de evaluación (Día 75) se calculará desde esa fecha. Las marcaciones anteriores se siguen contando en los reportes.\n\n¿Guardar de todos modos?');
  };

  // ------------------------------------------------------------------ ventana
  function caja(id) {
    let m = document.getElementById(id);
    if (!m) {
      m = document.createElement('div');
      m.id = id;
      m.style.cssText = 'position:fixed; inset:0; z-index:100001; background:rgba(15,23,42,.6); display:flex; align-items:flex-start; justify-content:center; padding:24px 12px; overflow-y:auto;';
      m.addEventListener('click', ev => { if (ev.target === m || ev.target.closest('[data-cerrar]')) m.remove(); });
      document.body.appendChild(m);
    }
    return m;
  }
  const panel = (titulo, icono, cuerpo) => `<div style="background:#fff; border-radius:16px; width:100%; max-width:860px; padding:18px 20px; box-shadow:0 24px 60px rgba(15,23,42,.35);">
    <div style="display:flex; justify-content:space-between; align-items:center; gap:10px; margin-bottom:10px;">
      <h3 style="margin:0; font-size:16px; font-weight:800; color:#0f172a;"><i class="fas ${icono}"></i> ${titulo}</h3>
      <button type="button" data-cerrar style="border:0; background:#f1f5f9; border-radius:8px; padding:6px 12px; font-weight:700; cursor:pointer;">Cerrar</button></div>${cuerpo}</div>`;
  const th = 'text-align:left; padding:7px 8px; font-size:11px; text-transform:uppercase; color:#64748b; border-bottom:1.5px solid #e2e8f0; white-space:nowrap;';
  const td = 'padding:7px 8px; font-size:12.5px; border-bottom:1px solid #f1f5f9;';

  // ------------------------------------------------------------------ 2. fichas con marcaciones antes del ingreso
  function fichasDesfasadas() {
    const out = [];
    cache().forEach(e => {
      const ing = ingresoDe(e), pri = primeraMarcacion(e);
      if (!valida(ing) || !pri || pri >= ing) return;
      const antes = new Set((e.registros || []).filter(r => ASISTENCIA.includes(String(r.tipo || '').toUpperCase())).map(r => norm(r.fecha)).filter(f => f && f < ing)).size;
      out.push({ id: String(e.id), nombre: e.nombre || '', ing, pri, antes, dif: Math.round((new Date(ing + 'T12:00:00') - new Date(pri + 'T12:00:00')) / 864e5) });
    });
    return out.sort((a, b) => b.dif - a.dif);
  }
  function pintarIngresos() {
    const lista = fichasDesfasadas();
    const admin = esAdmin();
    const filas = lista.map(x => `<tr>
      <td style="${td}"><b>${esc(x.nombre)}</b><br><small style="color:#64748b;">ID ${esc(x.id)}</small></td>
      <td style="${td}">${corta(x.ing)}</td><td style="${td}">${corta(x.pri)}</td>
      <td style="${td}" title="Días con marcación antes del ingreso">${x.antes} días<br><small style="color:#64748b;">${x.dif} de diferencia</small></td>
      <td style="${td} text-align:right;">${admin ? `<button type="button" data-usar="${esc(x.id)}" data-fecha="${esc(x.pri)}" style="border:1.5px solid #2563eb; background:#eff6ff; color:#1d4ed8; border-radius:8px; padding:5px 10px; font-weight:700; font-size:12px; cursor:pointer;">Usar ${corta(x.pri)}</button>` : ''}</td></tr>`).join('');
    caja('modalRevisarIngresos').innerHTML = panel('Fichas con marcaciones antes de su fecha de ingreso', 'fa-calendar-xmark', `
      <p style="font-size:12.5px; color:#475569; margin:0 0 10px;">Estas personas marcaron asistencia antes de la fecha de ingreso que tiene su ficha. Los reportes ya cuentan esas marcaciones;
        la fecha de ingreso sigue decidiendo el seguimiento Día 75 de evaluación. Confirma con TTHH cuál es la correcta.</p>
      ${lista.length ? `<div style="overflow-x:auto;"><table style="width:100%; border-collapse:collapse;"><thead><tr><th style="${th}">Colaborador</th><th style="${th}">Ingreso en ficha</th><th style="${th}">Primera marcación</th><th style="${th}">Antes del ingreso</th><th style="${th}"></th></tr></thead><tbody>${filas}</tbody></table></div>`
        : '<div style="padding:22px; text-align:center; color:#15803d; font-weight:700;"><i class="fas fa-circle-check"></i> Ninguna ficha tiene marcaciones anteriores a su ingreso.</div>'}
      <p id="msgRevIngresos" style="font-size:12px; min-height:16px; margin:8px 0 0;"></p>`);
  }
  window.revisarFechasIngreso = function () {
    if (!cache().length) return toast('Aún no se cargan los colaboradores. Espera un momento.', 'warning');
    pintarIngresos();
    const m = document.getElementById('modalRevisarIngresos');
    m.onclick = async ev => {
      if (ev.target === m || ev.target.closest('[data-cerrar]')) return m.remove();
      const b = ev.target.closest('[data-usar]');
      if (!b || !esAdmin()) return;
      const id = b.dataset.usar, fecha = b.dataset.fecha, e = cache().find(x => String(x.id) === id);
      if (!confirm(`¿Cambiar la fecha de ingreso de ${e ? e.nombre : id} a ${corta(fecha)}?\n\nEs la fecha de su primera marcación. Cambia también cuándo le corresponde el seguimiento Día 75.`)) return;
      b.disabled = true;
      const msg = document.getElementById('msgRevIngresos');
      try {
        const r = await window.FirebaseBackend.actualizarMasivoEmpleados({ empleados: [{ id, fecha_ingreso: fecha }] });
        if (r && r.error) throw new Error(r.error);
        if (e) e.fecha_ingreso = fecha;
        pintarIngresos();
        toast('Fecha de ingreso actualizada', 'success');
      } catch (x) { b.disabled = false; if (msg) { msg.textContent = 'No se pudo guardar: ' + (x.message || x); msg.style.color = '#b91c1c'; } }
    };
  };

  // ------------------------------------------------------------------ 3. reporte vs marcaciones
  window.verificarReportes = function () {
    const filas = window._reportesData || [];
    const rango = typeof window.obtenerRangoFechasReportes === 'function' ? window.obtenerRangoFechasReportes() : null;
    if (!rango || !filas.length) return toast('Primero abre el reporte del período que quieres verificar.', 'warning');
    const lista = typeof window.obtenerListaEmpleadosReportes === 'function' ? window.obtenerListaEmpleadosReportes() : cache();
    const porId = new Map(lista.map(e => [String(e.id).trim(), e]));
    const dif = [];
    let revisados = 0, conCampo = 0;
    filas.forEach(f => {
      const e = porId.get(String(f.id).trim());
      if (!e) return;
      revisados++;
      const salida = norm(e.fecha_salida || e.fechaDesvinculacion);
      const dias = new Set();
      (e.registros || []).forEach(r => {
        const fecha = norm(r.fecha);
        if (!valida(fecha) || fecha < rango.R_INI || fecha > rango.R_FIN || (salida && fecha > salida)) return;
        if (ASISTENCIA.includes(String(r.tipo || '').toUpperCase())) dias.add(fecha);
      });
      if (dias.size > (f.diasTrabajados || 0)) dif.push({ id: f.id, nombre: f.nombre, reporte: f.diasTrabajados || 0, marcaciones: dias.size });
      else if (dias.size < (f.diasTrabajados || 0)) conCampo++;
    });
    dif.sort((a, b) => Math.abs(b.marcaciones - b.reporte) - Math.abs(a.marcaciones - a.reporte));
    const cuerpo = dif.length ? `<p style="font-size:12.5px; color:#b91c1c; font-weight:700; margin:0 0 10px;"><i class="fas fa-triangle-exclamation"></i> ${dif.length} de ${revisados} personas tienen días con marcación que el reporte NO cuenta. Revisa antes de confiar en este reporte.</p>
        <div style="overflow-x:auto;"><table style="width:100%; border-collapse:collapse;"><thead><tr><th style="${th}">Colaborador</th><th style="${th}">Días trab. en el reporte</th><th style="${th}">Días con marcación</th></tr></thead><tbody>
        ${dif.map(x => `<tr><td style="${td}"><b>${esc(x.nombre)}</b> <small style="color:#64748b;">ID ${esc(x.id)}</small></td><td style="${td}">${x.reporte}</td><td style="${td}">${x.marcaciones}</td></tr>`).join('')}</tbody></table></div>`
      : `<div style="padding:22px; text-align:center; color:#15803d; font-weight:700;"><i class="fas fa-circle-check"></i> Todo bien: en ${revisados} personas, ningún día con marcación falta en el reporte.${conCampo ? `<br><small style="color:#64748b; font-weight:500;">${conCampo} personas tienen más días en el reporte que marcaciones (trabajo en campo u otros registros sin marcar): es normal.</small>` : ''}</div>`;
    caja('modalVerificarReportes').innerHTML = panel(`Verificación del reporte · ${corta(rango.R_INI)} al ${corta(rango.R_FIN)}`, 'fa-scale-balanced', cuerpo);
    return { revisados, diferencias: dif };
  };

  // Los botones solo se ven para administradores
  let intentos = 0;
  const mostrar = setInterval(() => {
    const b1 = document.getElementById('btnRevisarIngresos'), b2 = document.getElementById('btnVerificarReportes');
    if ((b1 || b2) && esAdmin()) {
      if (b1) b1.style.display = 'inline-flex';
      if (b2) b2.style.display = 'inline-flex';
      clearInterval(mostrar);
    }
    if (++intentos > 60) clearInterval(mostrar);
  }, 1000);
})();
