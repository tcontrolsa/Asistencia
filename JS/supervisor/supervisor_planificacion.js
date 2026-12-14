/**
 * Vista «Tarjetas» del Mapa de Asistencia: planificación de proyectos (quién está libre entre dos fechas).
 * Cruza, por día laborable: proyectos de campo (campo_proyectos, sincronizados con Odoo), vacaciones y permisos
 * (registros y solicitudes) y campo registrado. No conoce las órdenes de taller: «libre» = sin proyecto de campo
 * ni ausencia registrada. Solo lectura. Reemplaza window.renderTarjetasMapa de supervisor_mapa.js.
 */
(function () {
  'use strict';

  const MAX_DIAS = 30;
  const TIPOS = {
    libre: { txt: 'Libre', color: '#16a34a' },
    pend: { txt: 'Libre (permiso por aprobar)', color: '#a3e635' },
    proy: { txt: 'Proyecto', color: '#ea580c' },
    campo: { txt: 'En campo', color: '#fb923c' },
    vac: { txt: 'Vacaciones', color: '#06b6d4' },
    perm: { txt: 'Permiso', color: '#8b5cf6' }
  };
  const P = { desde: '', hasta: '', disp: 'todos', cargo: '', proyectos: null, solicitudes: null, cargando: false, error: '' };
  let ultimos = [];   // personas del último pintado (filtros del mapa)

  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const pad = n => String(n).padStart(2, '0');
  const str = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const dm = f => `${f.slice(8, 10)}/${f.slice(5, 7)}`;
  const DIAS = ['D', 'L', 'M', 'X', 'J', 'V', 'S'];
  const laborable = f => { const d = new Date(f + 'T12:00:00').getDay(); return d !== 0 && d !== 6 && !(typeof esFeriadoODomingo === 'function' && esFeriadoODomingo(f)); };
  const cargoDe = e => String(e.cargo || 'Sin cargo').trim();
  const clave = s => String(s || '').trim().toUpperCase().normalize('NFD').replace(/[̀-ͯ]/g, '');

  function diasEntre(desde, hasta) {
    const out = [], d = new Date(desde + 'T12:00:00');
    for (let i = 0; i < 120 && str(d) <= hasta && out.length < MAX_DIAS; i++, d.setDate(d.getDate() + 1)) if (laborable(str(d))) out.push(str(d));
    return out;
  }
  // n días laborables contando desde «desde»
  function finDe(desde, n) {
    const d = new Date(desde + 'T12:00:00');
    let c = laborable(desde) ? 1 : 0;
    while (c < n) { d.setDate(d.getDate() + 1); if (laborable(str(d))) c++; }
    return str(d);
  }

  async function cargar() {
    if (P.cargando) return;
    P.cargando = true; P.error = '';
    try {
      const db = firebase.firestore();
      const [pr, so] = await Promise.all([db.collection('campo_proyectos').get(), db.collection('solicitudes_permiso').where('modalidad', '==', 'DIAS').get()]);
      P.proyectos = pr.docs.map(d => Object.assign({ id: d.id }, d.data())).filter(p => p.estado !== 'CERRADO' && p.desde && p.hasta);
      P.solicitudes = {};
      so.docs.map(d => d.data()).filter(s => !s.eliminada && ['APROBADA', 'REGISTRADA', 'PENDIENTE_JEFE', 'PENDIENTE_TTHH'].includes(s.estado))
        .forEach(s => (P.solicitudes[String(s.empleadoId)] = P.solicitudes[String(s.empleadoId)] || []).push(s));
    } catch (e) {
      P.error = 'No se pudieron leer los proyectos o permisos: ' + (e.message || e);
      P.proyectos = P.proyectos || []; P.solicitudes = P.solicitudes || {};
    }
    P.cargando = false;
    window.renderMapaAsistencia();
  }

  const proyectosDe = id => (P.proyectos || []).filter(p => (p.cuadrilla_ids || []).map(String).includes(id) || String(p.encargado_id || '') === id);
  const nombreProy = p => [p.os, p.cliente || p.lugar].filter(Boolean).join(' · ') || p.nombre || 'Proyecto';

  function estadoDia(e, f, proys) {
    const id = String(e.id);
    const p = proys.find(x => x.desde <= f && f <= x.hasta);
    if (p) return { t: 'proy', detalle: nombreProy(p) };
    const st = window.obtenerEstadoEmpleadoEnFecha(e, f);
    if (st.codigo === 'VACACIONES') return { t: 'vac', detalle: 'Vacaciones' };
    if (['PERMISO', 'PERMISO_MEDICO', 'JUSTIFICADA'].includes(st.codigo)) return { t: 'perm', detalle: 'Permiso' };
    const s = ((P.solicitudes || {})[id] || []).find(x => (x.fechas || []).includes(f));
    if (s && (s.estado === 'APROBADA' || s.estado === 'REGISTRADA')) return { t: 'perm', detalle: 'Permiso' };
    if (st.codigo === 'CAMPO') return { t: 'campo', detalle: st.label };
    return s ? { t: 'pend', detalle: 'Permiso por aprobar' } : { t: 'libre', detalle: 'Libre' };
  }

  function analizar(e, dias) {
    const proys = proyectosDe(String(e.id));
    const celdas = dias.map(f => Object.assign({ f }, estadoDia(e, f, proys)));
    const libres = celdas.filter(c => c.t === 'libre' || c.t === 'pend');
    // Ocupaciones como tramos: «OS00105 · Cliente · 14/12–18/12»
    const tramos = [];
    celdas.forEach(c => {
      if (c.t === 'libre') return;
      const u = tramos[tramos.length - 1];
      if (u && u.t === c.t && u.detalle === c.detalle && u.i === dias.indexOf(c.f) - 1) { u.hasta = c.f; u.i++; }
      else tramos.push({ t: c.t, detalle: c.detalle, desde: c.f, hasta: c.f, i: dias.indexOf(c.f) });
    });
    return { e, celdas, libres: libres.length, desdeLibre: libres.length ? libres[0].f : '', tramos };
  }

  const pasaDisp = (a, total) => P.disp === 'todos' || (P.disp === 'libres' && a.libres === total) || (P.disp === 'parcial' && a.libres > 0 && a.libres < total) ||
    (P.disp === 'proyecto' && a.celdas.some(c => c.t === 'proy' || c.t === 'campo')) || (P.disp === 'ausentes' && a.celdas.some(c => c.t === 'vac' || c.t === 'perm'));

  const tramoTxt = t => `${t.detalle} · ${t.desde === t.hasta ? dm(t.desde) : dm(t.desde) + '–' + dm(t.hasta)}`;

  function tarjeta(a, total) {
    const e = a.e;
    const [cls, txt] = a.libres === total ? ['ok', 'Libre todo el período'] : a.libres ? ['medio', `Libre ${a.libres} de ${total} días · desde ${dm(a.desdeLibre)}`] : ['no', 'No disponible'];
    const foto = typeof photoCell === 'function' ? photoCell(e) : '';
    return `<div class="pl-card">
      <div class="pl-cab">${foto}<div class="pl-quien" onclick="mostrarDetalle('${esc(e.id)}')" title="Ver detalle de asistencia">
        <div class="pl-nom">${esc(e.nombre || e.id)}</div><div class="pl-sub">${esc(cargoDe(e))} · ${esc(e.area || 'Sin área')} · ID ${esc(e.id)}</div></div></div>
      <div class="pl-estado pl-${cls}">${txt}</div>
      <div class="pl-dias">${a.celdas.map(c => `<span style="background:${TIPOS[c.t].color}" title="${DIAS[new Date(c.f + 'T12:00:00').getDay()]} ${dm(c.f)}: ${esc(c.detalle)}"></span>`).join('')}</div>
      ${a.tramos.slice(0, 3).map(t => `<div class="pl-tramo"><i style="background:${TIPOS[t.t].color}"></i>${esc(tramoTxt(t))}</div>`).join('')}
      ${a.tramos.length > 3 ? `<div class="pl-sub">y ${a.tramos.length - 3} más</div>` : ''}
    </div>`;
  }

  function preparar() {
    const hoy = getLocalHoyStr();
    if (!P.desde) P.desde = hoy;
    if (!P.hasta || P.hasta < P.desde) P.hasta = finDe(P.desde, 10);
  }

  window.renderTarjetasMapa = function (empleados) {
    const cont = document.getElementById('mapaTarjetasContainer');
    if (!cont) return;
    ultimos = empleados || [];
    if (!P.proyectos) {
      cont.innerHTML = '<div class="pl-aviso"><i class="fas fa-spinner fa-spin"></i> Cargando proyectos y permisos…</div>';
      cargar(); return;
    }
    preparar();
    const dias = diasEntre(P.desde, P.hasta), total = dias.length;
    const todos = ultimos.map(e => analizar(e, dias));
    // Resumen por cargo: cuántos están libres todo el período
    const cargos = {};
    todos.forEach(a => { const k = clave(cargoDe(a.e)); const c = cargos[k] = cargos[k] || { k, nombre: cargoDe(a.e), total: 0, libres: 0, parcial: 0 }; c.total++; if (total && a.libres === total) c.libres++; else if (a.libres) c.parcial++; });
    const listaCargos = Object.values(cargos).sort((a, b) => b.total - a.total || a.nombre.localeCompare(b.nombre, 'es'));
    if (P.cargo && !cargos[P.cargo]) P.cargo = '';
    const vistos = todos.filter(a => (!P.cargo || clave(cargoDe(a.e)) === P.cargo) && pasaDisp(a, total))
      .sort((a, b) => b.libres - a.libres || String(a.e.nombre || '').localeCompare(String(b.e.nombre || ''), 'es'));
    const proys = (P.proyectos || []).filter(p => dias.length && p.desde <= dias[total - 1] && p.hasta >= dias[0]).sort((a, b) => a.desde.localeCompare(b.desde));
    const opt = (v, t, sel) => `<option value="${esc(v)}" ${v === sel ? 'selected' : ''}>${esc(t)}</option>`;

    cont.innerHTML = `
      <div class="pl-barra">
        <label>Proyecto del <input type="date" value="${P.desde}" onchange="planificarMapa('desde', this.value)"></label>
        <label>al <input type="date" value="${P.hasta}" onchange="planificarMapa('hasta', this.value)"></label>
        <button type="button" onclick="planificarMapa('dias', 5)">1 semana</button>
        <button type="button" onclick="planificarMapa('dias', 10)">2 semanas</button>
        <button type="button" onclick="planificarMapa('dias', 20)">4 semanas</button>
        <select onchange="planificarMapa('disp', this.value)">${[['todos', 'Todos'], ['libres', 'Libres todo el período'], ['parcial', 'Libres algunos días'], ['proyecto', 'En proyecto o campo'], ['ausentes', 'Con vacaciones o permiso']].map(o => opt(o[0], o[1], P.disp)).join('')}</select>
        <select onchange="planificarMapa('cargo', this.value)">${opt('', 'Todos los cargos', P.cargo)}${listaCargos.map(c => opt(c.k, c.nombre, P.cargo)).join('')}</select>
        <button type="button" onclick="exportarPlanificacion()"><i class="fas fa-file-excel"></i> Excel</button>
      </div>
      ${P.error ? `<div class="pl-aviso pl-error">${esc(P.error)}</div>` : ''}
      <div class="pl-nota"><b>${todos.filter(a => total && a.libres === total).length}</b> de ${todos.length} libres en los ${total} días laborables${dias.length === MAX_DIAS ? ' (máximo)' : ''}. «Libre» = sin proyecto de campo, vacaciones ni permiso registrados; no considera trabajos de taller.
        <span class="pl-ley">${Object.values(TIPOS).map(t => `<span><i style="background:${t.color}"></i>${t.txt}</span>`).join('')}</span></div>
      <div class="pl-cargos">${listaCargos.slice(0, 8).map(c => `<button type="button" class="pl-cargo ${P.cargo === c.k ? 'on' : ''}" onclick="planificarMapa('cargo', '${P.cargo === c.k ? '' : esc(c.k)}')">
        <span>${esc(c.nombre)}</span><b>${c.libres}<small>/${c.total}</small></b><em>${c.parcial ? '+' + c.parcial + ' algunos días' : 'libres'}</em></button>`).join('')}</div>
      ${proys.length ? `<div class="pl-proys">${proys.map(p => `<div><b>${esc(nombreProy(p))}</b><span>${dm(p.desde)}–${dm(p.hasta)} · ${(p.cuadrilla_ids || []).length} personas${p.encargado_nombre ? ' · ' + esc(String(p.encargado_nombre).split(' ').slice(0, 2).join(' ')) : ' · sin encargado'}</span></div>`).join('')}</div>`
        : '<div class="pl-nota">No hay proyectos de campo en estas fechas (de Odoo llegan los que empiezan en los próximos 30 días).</div>'}
      ${vistos.length ? vistos.map(a => tarjeta(a, total)).join('') : '<div class="pl-aviso">Nadie cumple estos filtros en esas fechas.</div>'}`;
  };

  window.planificarMapa = function (campo, valor) {
    preparar();
    if (campo === 'dias') P.hasta = finDe(P.desde, Number(valor));
    else if (campo === 'desde') { if (!valor) return; const n = diasEntre(P.desde, P.hasta).length || 10; P.desde = valor; P.hasta = finDe(valor, n); }
    else if (campo === 'hasta') { if (!valor) return; P.hasta = valor < P.desde ? P.desde : valor; }
    else P[campo] = valor;
    window.renderMapaAsistencia();
  };

  // «Actualizar» del mapa vuelve a leer proyectos y permisos
  const recargar = window.recargarDatosMapa;
  window.recargarDatosMapa = async function () { P.proyectos = null; return recargar.apply(this, arguments); };

  window.exportarPlanificacion = function () {
    preparar();
    const dias = diasEntre(P.desde, P.hasta), total = dias.length;
    const filas = ultimos.map(e => analizar(e, dias)).filter(a => (!P.cargo || clave(cargoDe(a.e)) === P.cargo) && pasaDisp(a, total))
      .sort((a, b) => b.libres - a.libres || String(a.e.nombre || '').localeCompare(String(b.e.nombre || ''), 'es'));
    if (!filas.length) { mostrarToast('No hay personas para exportar con estos filtros', 'error'); return; }
    const cab = ['ID', 'Colaborador', 'Cargo', 'Área', 'Días libres', 'Días laborables', 'Libre desde', 'Ocupaciones'].concat(dias.map(dm));
    const td = v => `<td>${esc(v)}</td>`;
    const cuerpo = filas.map(a => `<tr>${[a.e.id, a.e.nombre, cargoDe(a.e), a.e.area || '', a.libres, total, a.desdeLibre ? dm(a.desdeLibre) : '', a.tramos.map(tramoTxt).join('; ')].map(td).join('')}${a.celdas.map(c => `<td style="background:${TIPOS[c.t].color}">${esc(TIPOS[c.t].txt)}</td>`).join('')}</tr>`).join('');
    const html = `<html><head><meta charset="utf-8"></head><body><h3>Disponibilidad del ${dm(P.desde)} al ${dm(P.hasta)}</h3><table border="1"><thead><tr>${cab.map(c => `<th>${esc(c)}</th>`).join('')}</tr></thead><tbody>${cuerpo}</tbody></table></body></html>`;
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob(['﻿' + html], { type: 'application/vnd.ms-excel' }));
    a.download = `Disponibilidad_${P.desde}_a_${P.hasta}.xls`;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  };
})();
