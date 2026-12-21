// Módulo EPP: página del despachador (epp_despacho.html)
(() => {
  const D = window.EppDatos;
  const rotulo = t => (/^([A-Z][a-z]| )/.test(t) || / /.test(t) ? '' : 'Talla ');   // «Napa larga M», «Blanco»: sin «Talla»
  let app = null;   // contenedor donde se monta (montar)
  const KEY_ID = 'EPP_DEMO_DESPACHO';
  let pintando = 0;
  const arriba = () => { if (app && app.classList.contains('epp-integrado')) app.scrollIntoView({ block: 'start' }); else window.scrollTo(0, 0); };
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const fecha = iso => new Date(iso).toLocaleDateString('es-EC', { day: '2-digit', month: 'short', year: 'numeric' });

  const ESTADOS = {
    POR_APROBAR: ['Por aprobar', 'neutro'], PENDIENTE: ['Pendiente', 'info'], PREPARADA: ['Por retirar', 'ok'], ENTREGADA: ['Sin firma', 'alerta'],
    CONFIRMADA: ['Firmada', 'ok'], RECHAZADA: ['Rechazada', 'error'], CANCELADA: ['Cancelada', 'neutro']
  };
  const FILTROS = { PENDIENTE: 'Pendientes', PREPARADA: 'Por retirar', ENTREGADA: 'Sin firma' };
  const KEY_AGRUPAR = 'EPP_DESPACHO_AGRUPAR';
  const st = {
    vista: 'solicitudes', filtro: 'PENDIENTE', busca: '', soloBajo: false, soloSinFirma: false,
    area: '', agrupar: (() => { try { return localStorage.getItem(KEY_AGRUPAR) === '1'; } catch (e) { return false; } })(),
    usuario: (() => { try { return localStorage.getItem(KEY_ID) || 'D02'; } catch (e) { return 'D02'; } })()
  };
  const quien = () => D.colaborador(st.usuario).nombre;

  function aviso(texto, tipo = 'ok') {
    document.querySelectorAll('.epp-toast').forEach(x => x.remove());
    const t = document.createElement('div');
    t.className = `epp-toast ${tipo}`;
    t.setAttribute('role', 'status');
    t.textContent = texto;
    document.body.appendChild(t);
    setTimeout(() => t.remove(), 3600);
  }
  let ocupado = false;   // una acción a la vez: un segundo toque no repite la acción
  async function intentar(fn, exito) {
    if (ocupado) return;
    ocupado = true;
    const btn = st.btn && st.btn.isConnected ? st.btn : null;
    if (btn) btn.classList.add('cargando');
    app.classList.add('epp-ocupado');
    try { await fn(); if (exito) aviso(exito); } catch (e) { aviso(e.message || 'No se pudo completar', 'error'); }
    finally { ocupado = false; app.classList.remove('epp-ocupado'); }
    pintar();
  }
  const conOdoo = () => !!(D.usaOdoo && D.usaOdoo());
  const stockDe = (db, i) => (db.stock[`${i.eppId}|${i.talla}`] || {}).cant || 0;
  const pendientesDe = (db, empleadoId) => db.solicitudes.filter(x => x.empleadoId === empleadoId && x.estado === 'ENTREGADA');

  function tarjeta(db, s) {
    const c = D.colaborador(s.empleadoId), e = ESTADOS[s.estado];
    const sinStock = s.items.some(i => stockDe(db, i) < i.cant);
    const pend = s.estado === 'ENTREGADA' ? D.firmaPendiente(s) : null;
    const otras = s.estado === 'PREPARADA' ? pendientesDe(db, s.empleadoId).length : 0;
    const veces = (s.recordatorios || []).length;
    return `<article class="epp-sol">
      <header><div><b>${esc(c.nombre)}</b><small>${s.odoo ? 'Registrada en Odoo' : `${esc(c.area)} · ${esc(c.cargo)}`}</small></div>
        <span class="epp-chip ${s.odoo ? 'neutro' : pend && pend.vencida ? 'error' : e[1]}">${s.odoo ? 'Entregada en Odoo' : e[0]}${pend ? ` · ${pend.dias} d` : ''}</span></header>
      ${['PENDIENTE', 'PREPARADA'].includes(s.estado) && s.entregaDesde ? `<p class="epp-desde${new Date(s.entregaDesde) > new Date() ? ' espera' : ''}"><i class="fas fa-clock" aria-hidden="true"></i> Retiro desde ${esc(D.textoDesde(s.entregaDesde))}${new Date(s.entregaDesde) > new Date() ? ' · aún no cumple las 2 h' : ''}</p>` : ''}
      <ul>${s.items.map(i => {
        const hay = stockDe(db, i), ok = hay >= i.cant;
        return `<li class="epp-linea"><span>${i.cant} × ${esc(D.eppDe(i.eppId).nombre)}<small>${rotulo(i.talla)}${esc(i.talla)} · ${esc(i.motivo)}</small></span>
          ${['PENDIENTE', 'PREPARADA'].includes(s.estado) ? `<span class="epp-chip ${ok ? 'neutro' : 'error'}">${ok ? `Stock ${hay}` : `Falta · hay ${hay}`}</span>` : ''}</li>`;
      }).join('')}</ul>
      ${s.comentario ? `<p class="epp-nota">“${esc(s.comentario)}”</p>` : ''}
      ${s.motivoRechazo ? `<p class="epp-nota error">Motivo: ${esc(s.motivoRechazo)}</p>` : ''}
      ${otras ? `<p class="epp-nota alerta"><i class="fas fa-signature"></i> Tiene ${otras === 1 ? '1 entrega' : `${otras} entregas`} sin firma: se firma${otras === 1 ? '' : 'n'} junto con esta.</p>` : ''}
      ${pend ? `<p class="epp-nota${pend.vencida ? ' error' : ''}">${pend.vencida ? `Pasó el plazo de ${D.DIAS_LIMITE_FIRMA} días: la entrega sigue válida, pide la firma cuando vuelva a bodega.` : 'Puede firmar en su app o aquí.'}${veces ? ` Recordatorios: ${veces}.` : ''}</p>` : ''}
      ${s.tieneFirma ? `<div class="epp-firma-ver"><small>Firmó ${s.firmaOrigen === 'BODEGA' ? 'en bodega' : 'en su app'} · ${fecha(s.confirmadaEn)}</small><button class="epp-btn mini" data-a="verFirma" data-id="${esc(s.id)}">Ver firma</button></div>` : ''}
      <footer>
        <small>${esc(s.id)} · ${fecha(s.creada)}${s.entregadaEn ? ` · Entregada ${fecha(s.entregadaEn)}` : ''}</small>
        <div class="epp-acciones">
          ${['PENDIENTE', 'PREPARADA'].includes(s.estado) ? `<button class="epp-btn" data-a="rechazar" data-id="${esc(s.id)}">Rechazar</button>` : ''}
          ${s.estado === 'PENDIENTE' ? `<button class="epp-btn primario" data-a="preparar" data-id="${esc(s.id)}"><i class="fas fa-box-open"></i> Despachado</button>` : ''}
          ${s.estado === 'PREPARADA' ? `<button class="epp-btn primario" data-a="entregar" data-id="${esc(s.id)}" ${sinStock ? 'disabled title="Falta stock para entregar"' : ''}><i class="fas fa-hand-holding"></i> Entregar</button>` : ''}
          ${s.estado === 'ENTREGADA' ? `<button class="epp-btn" data-a="recordar" data-id="${esc(s.id)}"><i class="fas fa-bell"></i> Recordar</button><button class="epp-btn primario" data-a="firmarAqui" data-id="${esc(s.id)}"><i class="fas fa-signature"></i> Firmar aquí</button>` : ''}
        </div>
      </footer>
    </article>`;
  }

  // ---------------------------------------------------------------- Área de trabajo (filtro y agrupación)
  const SIN_AREA = 'Sin área';
  const areaDe = s => (D.colaborador(s.empleadoId).area || '').trim() || SIN_AREA;
  const porNombre = (a, b) => a === SIN_AREA ? 1 : b === SIN_AREA ? -1 : a.localeCompare(b, 'es');

  // Selector de área y casilla «Agrupar»; `todas` = solicitudes del conjunto que se está viendo, `ahora` = las que se muestran
  function herramientasArea(todas, ahora) {
    const cuentaAhora = {}, hay = new Set(todas.map(areaDe));
    ahora.forEach(s => { const a = areaDe(s); cuentaAhora[a] = (cuentaAhora[a] || 0) + 1; });
    if (hay.size < 2) return '';
    const sel = hay.has(st.area) ? st.area : '';
    return `<label class="epp-area"><i class="fas fa-building" aria-hidden="true"></i>
        <select id="eppArea" aria-label="Filtrar por área de trabajo"><option value="">Todas las áreas</option>${[...hay].sort(porNombre).map(a =>
          `<option value="${esc(a)}" ${a === sel ? 'selected' : ''}>${esc(a)} · ${cuentaAhora[a] || 0}</option>`).join('')}</select></label>
      <label class="epp-check"><input id="eppAgrupar" type="checkbox" ${st.agrupar ? 'checked' : ''}> Agrupar por área</label>`;
  }
  const filtraArea = (todas, arr) => { const sel = todas.some(s => areaDe(s) === st.area) ? st.area : ''; return sel ? arr.filter(s => areaDe(s) === sel) : arr; };

  // Rejilla de tarjetas; con «Agrupar por área» una sección por área (si hay más de una)
  function rejilla(db, arr) {
    const grupos = {};
    arr.forEach(s => { (grupos[areaDe(s)] = grupos[areaDe(s)] || []).push(s); });
    const nombres = Object.keys(grupos).sort(porNombre);
    if (!st.agrupar || nombres.length < 2) return `<div class="epp-rejilla">${arr.map(s => tarjeta(db, s)).join('')}</div>`;
    return nombres.map(a => `<section class="epp-area-grupo"><h4 class="epp-area-tit"><i class="fas fa-building" aria-hidden="true"></i> ${esc(a)} <em>${grupos[a].length}</em></h4>
      <div class="epp-rejilla">${grupos[a].map(s => tarjeta(db, s)).join('')}</div></section>`).join('');
  }

  function vistaSolicitudes(db, cuenta) {
    const conjunto = db.solicitudes.filter(s => FILTROS[s.estado]);
    const lista = filtraArea(conjunto, db.solicitudes.filter(s => s.estado === st.filtro)).sort((a, b) => a.creada.localeCompare(b.creada));
    const herrArea = herramientasArea(conjunto, db.solicitudes.filter(s => s.estado === st.filtro));
    const areaSel = conjunto.some(s => areaDe(s) === st.area) ? st.area : '';
    const cuentaV = areaSel ? {} : cuenta; // los contadores de las pestañas siguen el área elegida
    if (areaSel) conjunto.forEach(s => { if (areaDe(s) === areaSel) cuentaV[s.estado] = (cuentaV[s.estado] || 0) + 1; });
    const cfgH = D.horario && D.horario(), eH = cfgH && D.estadoHorario(cfgH);
    const banda = eH && eH.restringido ? `<div class="epp-banda ${eH.dentro ? 'ok' : 'alerta'}"><i class="fas fa-clock"></i><span>${eH.dentro
      ? `Dentro del horario de entrega (hasta las ${esc(eH.hasta)})`
      : `Fuera del horario de entrega: solo se entrega EPP de entrega libre o con motivo de urgencia<small>${eH.sinEntregaHoy ? 'Hoy no hay entrega. ' : ''}${esc(eH.proxima)}</small>`}</span></div>` : '';
    const espera = db.solicitudes.filter(s => s.estado === 'POR_APROBAR').length;
    const bandaAprob = espera ? `<div class="epp-banda"><i class="fas fa-user-check"></i><span>${espera === 1 ? '1 solicitud espera' : `${espera} solicitudes esperan`} la aprobación del jefe, de bodega o de SSOMA<small>Pasan a Pendientes cuando las aprueban.</small></span></div>` : '';
    const directa = conOdoo() ? '<div class="epp-acciones"><button class="epp-btn primario" data-a="directa"><i class="fas fa-hand-holding"></i> Entrega directa</button></div>' : '';
    return `${banda}${bandaAprob}${directa}<div class="epp-filtros" role="group" aria-label="Filtrar solicitudes">${Object.entries(FILTROS).map(([k, t]) =>
      `<button class="${st.filtro === k ? 'activo' : ''}" data-a="filtro" data-f="${k}" aria-pressed="${st.filtro === k}">${t} <em>${cuentaV[k] || 0}</em></button>`).join('')}</div>
      ${herrArea ? `<div class="epp-herr epp-herr-area">${herrArea}</div>` : ''}
      ${lista.length ? rejilla(db, lista)
        : `<div class="epp-vacio"><i class="fas fa-circle-check"></i><b>Nada en ${esc(FILTROS[st.filtro].toLowerCase())}</b></div>`}`;
  }

  function vistaInventario(db) {
    const q = st.busca.trim().toLowerCase();
    const filas = [];
    D.CATALOGO.forEach(e => { const antes = filas.length; e.tallas.forEach(t => {
      const clave = `${e.id}|${t}`, s = db.stock[clave] || { cant: 0, min: 0 };
      const bajo = s.cant <= s.min;
      if (st.soloBajo && !bajo) return;
      if (q && !`${e.nombre} ${e.categoria} ${t}`.toLowerCase().includes(q)) return;
      filas.push(`<tr>
        <td data-l="Talla" class="talla"><small>Talla</small> <b>${esc(t)}</b></td>
        <td data-l="Stock" class="num">${s.cant}</td>
        <td data-l="Mínimo" class="num">${s.min}</td>
        <td data-l="Estado"><span class="epp-chip ${s.cant === 0 ? 'error' : bajo ? 'alerta' : 'ok'}">${s.cant === 0 ? 'Agotado' : bajo ? 'Stock bajo' : 'Disponible'}</span></td>
        <td class="fin">${conOdoo() ? '' : `<button class="epp-btn mini" data-a="ingreso" data-c="${esc(clave)}"><i class="fas fa-plus"></i> Ingreso</button>`}</td>
      </tr>`);
    });
    if (filas.length > antes) {
      const ss = e.tallas.map(t => db.stock[`${e.id}|${t}`] || { cant: 0, min: 0 });
      const total = ss.reduce((a, x) => a + x.cant, 0), bajas = ss.filter(x => x.cant <= x.min).length;
      filas.splice(antes, 0, `<tr class="epp-grupo-fila"><td colspan="5"><span class="epp-ico mini"><i class="fas ${e.icono}"></i></span><span><b>${esc(e.nombre)}</b><small>${esc(e.categoria)} · ${e.tallas.length} ${e.tallas.length === 1 ? 'talla' : 'tallas'} · ${total} en total</small></span>${bajas ? `<span class="epp-chip alerta">${bajas} por reponer</span>` : ''}</td></tr>`);
    }
    });
    const avisoOdoo = !conOdoo() ? '' : D.errorOdoo() ? `<div class="epp-banda alerta"><i class="fas fa-plug-circle-xmark"></i><span>No pudimos leer las existencias de Odoo<small>${esc(D.errorOdoo())}</small></span></div>`
      : '<p class="epp-legal">Existencias de Odoo (bodega de EPP). Los ingresos y devoluciones se registran en Odoo.</p>';
    return `${avisoOdoo}<div class="epp-herr">
        <label class="epp-busca"><i class="fas fa-search"></i><input id="eppBusca" type="search" placeholder="Buscar artículo o talla" aria-label="Buscar en inventario" value="${esc(st.busca)}"></label>
        <label class="epp-check"><input id="eppBajo" type="checkbox" ${st.soloBajo ? 'checked' : ''}> Solo stock bajo</label>
      </div>
      ${filas.length ? `<div class="epp-tabla-caja"><table class="epp-tabla"><thead><tr><th>Talla</th><th class="num">Stock</th><th class="num">Mínimo</th><th>Estado</th><th></th></tr></thead><tbody>${filas.join('')}</tbody></table></div>`
        : '<div class="epp-vacio"><i class="fas fa-box"></i><b>Sin resultados</b></div>'}`;
  }

  // ---------------------------------------------------------------- Horario de entrega (lo define el bodeguero)
  const DIAS_ORDEN = [[1, 'Lunes'], [2, 'Martes'], [3, 'Miércoles'], [4, 'Jueves'], [5, 'Viernes'], [6, 'Sábado'], [0, 'Domingo']];
  const hmValido = t => /^([01]\d|2[0-3]):[0-5]\d$/.test(t);
  // Borrador editable: se copia del horario guardado y se envía completo al guardar
  function borradorHorario() {
    if (!st.hor) {
      const cfg = D.horario() || {};
      st.hor = { dias: Object.fromEntries(DIAS_ORDEN.map(([d]) => [String(d), ((cfg.dias || {})[String(d)] || []).map(v => [v[0], v[1]])])),
        sinEntrega: (cfg.sinEntrega || []).map(x => ({ fecha: x.fecha, nota: x.nota || '' })), nota: cfg.nota || '' };
    }
    return st.hor;
  }
  function vistaHorario() {
    const b = borradorHorario(), info = D.horarioInfo && D.horarioInfo();
    const e = D.estadoHorario(D.horario());
    const estado = !e.restringido ? '<span class="epp-chip neutro">Sin horario: se entrega a cualquier hora</span>'
      : e.dentro ? `<span class="epp-chip ok">Ahora: dentro de horario (hasta ${esc(e.hasta)})</span>` : '<span class="epp-chip alerta">Ahora: fuera de horario</span>';
    const dia = ([d, nombre]) => {
      const v = b.dias[String(d)];
      return `<div class="epp-hdia"><b>${nombre}</b>
        <div class="epp-hventanas">${v.length ? v.map((w, i) => `<span class="epp-hventana">
            <input type="time" value="${esc(w[0])}" data-hd="${d}" data-hi="${i}" data-hp="0" aria-label="${nombre} desde"> a
            <input type="time" value="${esc(w[1])}" data-hd="${d}" data-hi="${i}" data-hp="1" aria-label="${nombre} hasta">
            <button type="button" class="epp-quitar" data-a="hQuitar" data-d="${d}" data-i="${i}" aria-label="Quitar horario"><i class="fas fa-xmark"></i></button></span>`).join('')
          : '<small>Sin entrega este día</small>'}</div>
        ${v.length < 3 ? `<button type="button" class="epp-btn mini" data-a="hAgregar" data-d="${d}"><i class="fas fa-plus"></i> Horario</button>` : ''}</div>`;
    };
    const libres = D.CATALOGO.filter(x => D.libreDe(x.id)).length;
    return `<div class="epp-hor">
      <p class="epp-legal">Define cuándo se entrega EPP. Fuera de estos horarios no se puede marcar una entrega, salvo EPP de entrega libre o con el motivo de una urgencia. Sin ningún horario no hay restricción.</p>
      <div class="epp-hestado">${estado}${info && info.por ? `<small>Última actualización: ${esc(info.por)} · ${fecha(info.en)}</small>` : ''}</div>
      <div class="epp-hdias">${DIAS_ORDEN.map(dia).join('')}</div>
      <h3 class="epp-sub">Días sin entrega</h3>
      <div class="epp-hsin">${b.sinEntrega.map((x, i) => `<span class="epp-hventana">
          <input type="date" value="${esc(x.fecha)}" data-hs="${i}" data-hp="fecha" aria-label="Fecha sin entrega">
          <input type="text" value="${esc(x.nota)}" maxlength="120" placeholder="Motivo (feriado, inventario…)" data-hs="${i}" data-hp="nota" aria-label="Motivo">
          <button type="button" class="epp-quitar" data-a="hQuitarSin" data-i="${i}" aria-label="Quitar día"><i class="fas fa-xmark"></i></button></span>`).join('') || '<small>Ninguno</small>'}</div>
      <button type="button" class="epp-btn mini" data-a="hAgregarSin"><i class="fas fa-plus"></i> Día sin entrega</button>
      <label class="epp-campo">Nota para los colaboradores (opcional)<input type="text" id="eppHNota" maxlength="200" value="${esc(b.nota)}" placeholder="Ej.: Retiro en la ventanilla de bodega"></label>
      <div class="epp-acciones"><button type="button" class="epp-btn" data-a="hDescartar">Descartar cambios</button><button type="button" class="epp-btn primario" data-a="hGuardar"><i class="fas fa-floppy-disk"></i> Guardar horario</button></div>
      <h3 class="epp-sub">EPP de entrega libre <small>(${libres} marcados)</small></h3>
      <p class="epp-legal">Se pueden entregar a cualquier hora, aun fuera del horario. Marca solo el equipo crítico.</p>
      <div class="epp-libres">${D.CATALOGO.map(x => `<label class="epp-check"><input type="checkbox" data-libre="${esc(x.id)}" ${D.libreDe(x.id) ? 'checked' : ''}> ${esc(x.nombre)}</label>`).join('')}</div>
    </div>`;
  }
  function guardarHorario() {
    const b = borradorHorario();
    for (const [d, nombre] of DIAS_ORDEN) {
      const v = b.dias[String(d)];
      for (const w of v) {
        if (!hmValido(w[0]) || !hmValido(w[1])) return aviso(`${nombre}: completa las horas`, 'error');
        if (w[0] >= w[1]) return aviso(`${nombre}: la hora de inicio debe ser menor que la de fin`, 'error');
      }
      v.sort((x, y) => x[0].localeCompare(y[0]));
      for (let i = 1; i < v.length; i++) if (v[i][0] < v[i - 1][1]) return aviso(`${nombre}: los horarios no pueden cruzarse`, 'error');
    }
    if (b.sinEntrega.some(x => !x.fecha)) return aviso('Completa la fecha de los días sin entrega', 'error');
    intentar(async () => { await D.guardarHorario(b); st.hor = null; }, 'Horario guardado');
  }

  function vistaEntregas(db) {
    const q = st.busca.trim().toLowerCase();
    const conjunto = db.solicitudes.filter(s => (st.soloSinFirma ? ['ENTREGADA'] : ['ENTREGADA', 'CONFIRMADA']).includes(s.estado))
      .filter(s => !q || `${D.colaborador(s.empleadoId).nombre} ${s.id} ${s.items.map(i => D.eppDe(i.eppId).nombre).join(' ')}`.toLowerCase().includes(q))
      .sort((a, b) => b.entregadaEn.localeCompare(a.entregadaEn));
    const lista = filtraArea(conjunto, conjunto);
    const herrArea = herramientasArea(conjunto, lista);
    const seccion = (titulo, ico, arr, alerta) => arr.length ? `<section class="epp-seccion"><h3 class="epp-sub${alerta ? ' alerta' : ''}"><i class="fas ${ico}"></i> ${titulo} <em>${arr.length}</em></h3>${rejilla(db, arr)}</section>` : '';
    const porFirmar = lista.filter(s => s.estado === 'ENTREGADA'), firmadas = lista.filter(s => s.estado !== 'ENTREGADA');
    return `<div class="epp-herr"><label class="epp-busca"><i class="fas fa-search"></i><input id="eppBusca" type="search" placeholder="Buscar colaborador, EPP o número" aria-label="Buscar entregas" value="${esc(st.busca)}"></label>${herrArea}</div>
      ${lista.length ? `${seccion('Por firmar', 'fa-signature', porFirmar, true)}${seccion('Firmadas', 'fa-circle-check', firmadas, false)}` : '<div class="epp-vacio"><i class="fas fa-clipboard-check"></i><b>Sin entregas</b></div>'}`;
  }

  // ---------------------------------------------------------------- Devoluciones por desvinculación (zapatos y ropa de trabajo)
  const fechaDia = iso => fecha(`${String(iso).slice(0, 10)}T12:00:00`);
  function vistaDevoluciones(db) {
    const q = st.busca.trim().toLowerCase();
    const lista = (db.devoluciones || []).filter(d => !q || `${d.nombre} ${d.empleadoId} ${d.id}`.toLowerCase().includes(q));
    return `<p class="epp-legal">Solo zapatos y ropa de trabajo por desvinculación. Queda el registro y se avisa a Talento Humano; aquí no se mueven existencias (la entrada se registra en Odoo).</p>
      <div class="epp-herr"><label class="epp-busca"><i class="fas fa-search"></i><input id="eppBusca" type="search" placeholder="Buscar persona o número" aria-label="Buscar devoluciones" value="${esc(st.busca)}"></label>
        <button class="epp-btn primario" data-a="devolver"><i class="fas fa-box-archive"></i> Registrar devolución</button></div>
      ${lista.length ? `<div class="epp-rejilla">${lista.map(d => `<article class="epp-sol">
        <header><div><b>${esc(d.nombre)}</b><small>${esc(d.area || '')}${d.area && d.cargo ? ' · ' : ''}${esc(d.cargo || '')}</small></div>
          <span class="epp-chip neutro">Salida ${fechaDia(d.fechaSalida)}</span></header>
        <ul>${d.items.map(i => `<li class="epp-linea"><span>${i.cant} × ${esc(D.eppDe(i.eppId).nombre)}<small>${rotulo(i.talla)}${esc(i.talla)}</small></span>
          <span class="epp-chip ${i.estado === 'Desechar' ? 'alerta' : 'ok'}">${esc(i.estado)}</span></li>`).join('')}</ul>
        ${d.nota ? `<p class="epp-nota">“${esc(d.nota)}”</p>` : ''}
        <footer><small>${esc(d.id)} · Registrada ${fecha(d.registradaEn)} por ${esc(d.registradaPor)}</small>
          <span class="epp-chip ${d.avisadaEn ? 'ok' : 'neutro'}">${d.avisadaEn ? 'RR. HH. avisado' : 'Aviso a RR. HH. pendiente'}</span></footer>
      </article>`).join('')}</div>` : '<div class="epp-vacio"><i class="fas fa-box-archive"></i><b>Sin devoluciones</b><span>Aquí quedan las prendas devueltas al salir una persona.</span></div>'}`;
  }

  async function devolver() {
    let personas;
    try { personas = await D.personasTodas(); } catch (e) { return aviso(e.message, 'error'); }
    const prendas = (D.CATALOGO || []).filter(e => ['Pies', 'Ropa'].includes(e.categoria));
    const lineas = [];   // { eppId, talla, cant, estado }
    const hoy = new Date(Date.now() - 5 * 3600000).toISOString().slice(0, 10);   // Ecuador (UTC-5)
    const d = dialogo(`<form method="dialog">
      <h2><i class="fas fa-box-archive"></i> Devolución por desvinculación</h2>
      <label class="epp-campo">Persona<input name="persona" list="eppPersonasDev" autocomplete="off" placeholder="Escribe el nombre"></label>
      <datalist id="eppPersonasDev">${personas.map(p => `<option value="${esc(p.nombre)}${p.activo === false ? ' (baja)' : ''}">${esc(p.cargo || '')}</option>`).join('')}</datalist>
      <label class="epp-campo">Fecha de salida<input name="fecha" type="date" value="${hoy}" required></label>
      <label class="epp-campo">Prenda<select name="art"><option value="">Elige zapatos o ropa</option>${prendas.map(e => `<option value="${esc(e.id)}">${esc(e.nombre)}</option>`).join('')}</select></label>
      <label class="epp-campo">Talla<select name="talla" disabled></select></label>
      <label class="epp-campo">Cantidad<input name="cant" type="number" min="1" max="10" value="1" inputmode="numeric"></label>
      <label class="epp-campo">Estado<select name="estado"><option>Reutilizable</option><option>Desechar</option></select></label>
      <button type="button" class="epp-btn mini" data-agregar><i class="fas fa-plus"></i> Agregar</button>
      <ul class="epp-resumen" data-lineas></ul>
      <label class="epp-campo">Nota (opcional)<input name="nota" maxlength="200" autocomplete="off"></label>
      <p class="epp-error" hidden></p>
      <div class="epp-acciones"><button class="epp-btn" value="no" formnovalidate>Volver</button><button class="epp-btn primario" value="si">Registrar</button></div>
    </form>`, async (f, v) => {
      if (v !== 'si') return;
      const p = personas.find(x => `${x.nombre}${x.activo === false ? ' (baja)' : ''}` === f.persona.value || x.nombre === f.persona.value);
      st.vista = 'devoluciones';
      await intentar(() => D.registrarDevolucion(p.id, f.fecha.value, lineas, f.nota.value), 'Devolución registrada. Se avisará a Talento Humano.');
    }, (f, v) => {
      if (v !== 'si') return true;
      if (!personas.some(x => `${x.nombre}${x.activo === false ? ' (baja)' : ''}` === f.persona.value || x.nombre === f.persona.value)) { error('Elige la persona de la lista.'); return false; }
      if (!f.fecha.value) { error('Indica la fecha de salida.'); return false; }
      if (!lineas.length) { error('Agrega al menos una prenda.'); return false; }
      return true;
    });
    const f = d.querySelector('form'), msg = d.querySelector('.epp-error');
    const error = t => { msg.textContent = t; msg.hidden = !t; };
    f.art.addEventListener('change', () => {
      const e = D.eppDe(f.art.value);
      f.talla.innerHTML = (e.tallas || []).map(t => `<option>${esc(t)}</option>`).join('');
      f.talla.disabled = !f.art.value;
      f.cant.max = e.maxCant || 10;
    });
    const pintarLineas = () => {
      d.querySelector('[data-lineas]').innerHTML = lineas.map((l, i) => `<li><span>${l.cant} × ${esc(D.eppDe(l.eppId).nombre)}<small>${esc(l.talla)} · ${esc(l.estado)}</small></span><button type="button" class="epp-quitar" data-quitar="${i}" aria-label="Quitar"><i class="fas fa-xmark"></i></button></li>`).join('');
    };
    d.addEventListener('click', ev => {
      const q = ev.target.closest('[data-quitar]');
      if (q) { lineas.splice(Number(q.dataset.quitar), 1); pintarLineas(); }
      if (!ev.target.closest('[data-agregar]')) return;
      const cant = Number(f.cant.value), e = D.eppDe(f.art.value);
      if (!f.art.value || !f.talla.value) return error('Elige la prenda y la talla.');
      if (!(cant >= 1 && cant <= (e.maxCant || 10))) return error(`La cantidad debe ser de 1 a ${e.maxCant || 10}.`);
      if (lineas.some(l => l.eppId === f.art.value && l.talla === f.talla.value && l.estado === f.estado.value)) return error('Esa prenda ya está en la lista.');
      lineas.push({ eppId: f.art.value, talla: f.talla.value, cant, estado: f.estado.value });
      error(''); pintarLineas();
    });
  }

  const barraDemo = () => !D.demo ? '' : `<div class="epp-demo"><i class="fas fa-flask"></i> Demostración
      <select id="eppQuien" aria-label="Entrar como">${D.COLABORADORES.map(c => `<option value="${c.id}" ${c.id === st.usuario ? 'selected' : ''}>${esc(c.nombre)} · ${esc(c.cargo)}</option>`).join('')}</select>
      <button data-a="reiniciar">Reiniciar datos</button>
    </div>`;

  async function pintar() {
    const bodega = D.esBodega(D.colaborador(st.usuario));
    const configura = !!(window.EppConfig && D.puedeConfigurar && D.puedeConfigurar());
    if (!bodega && !configura) {
      app.innerHTML = `${barraDemo()}<div class="epp-vacio"><i class="fas fa-lock"></i><b>Solo para el personal de bodega</b><span>Tu puesto no tiene acceso al despacho de EPP.</span>${D.demo ? '' : '<button class="epp-btn" data-a="salir">Salir</button>'}</div>`;
      return;
    }
    if (!bodega) st.vista = 'configurar';
    const activo = document.activeElement?.id;
    const pos = document.activeElement?.selectionStart;
    const mio = ++pintando;
    const db = await D.datos();
    if (mio !== pintando || !app) return;
    const cuenta = {};
    db.solicitudes.forEach(s => { cuenta[s.estado] = (cuenta[s.estado] || 0) + 1; });
    const bajos = Object.values(db.stock).filter(s => s.cant <= s.min).length;
    const vencidas = db.solicitudes.filter(s => s.estado === 'ENTREGADA' && D.firmaPendiente(s).vencida).length;
    const kpi = (n, t, v, f, alerta) => `<button class="epp-kpi${alerta && n ? ' alerta' : ''}" data-a="vista" data-v="${v}" ${f ? `data-f="${f}"` : ''}><b>${n}</b><span>${t}</span></button>`;
    const tab = (v, ico, t, n, alerta, grupo) => `${grupo ? `<small class="epp-grupo">${grupo}</small>` : ''}<button class="${st.vista === v ? 'activo' : ''}" data-a="vista" data-v="${v}" ${st.vista === v ? 'aria-current="page"' : ''}><i class="fas ${ico}"></i><span>${t}</span>${n ? `<em class="epp-insignia${alerta ? ' alerta' : ''}" aria-label="${n} por atender">${n}</em>` : ''}</button>`;
    const cuerpo = st.vista === 'configurar' ? window.EppConfig.html() : st.vista === 'solicitudes' ? vistaSolicitudes(db, cuenta) : st.vista === 'inventario' ? vistaInventario(db) : st.vista === 'horario' ? vistaHorario() : st.vista === 'devoluciones' ? vistaDevoluciones(db) : vistaEntregas(db);
    const claveVista = st.vista + '|' + st.filtro;
    app.innerHTML = `
      ${barraDemo()}
      <header class="epp-top">
        <div class="epp-marca">${D.integrado ? '<button class="epp-inicio" data-a="inicio" aria-label="Volver al inicio"><i class="fas fa-chevron-left"></i> Inicio</button>' : ''}<span class="epp-ico"><i class="fas fa-hard-hat"></i></span><div><b>${bodega ? 'Despacho de EPP' : 'Configuración de EPP'}</b><small>${esc(quien())}</small></div><a class="epp-guia" href="guias/epp/guia-epp.html#bodega" target="_blank" rel="noopener" aria-label="Guía de uso" title="Guía de uso"><i class="fas fa-circle-question"></i></a>${D.demo ? '' : '<button class="epp-salir" data-a="salir" aria-label="Salir"><i class="fas fa-right-from-bracket"></i></button>'}</div>
      </header>
      <nav class="epp-tabs" aria-label="Secciones">${bodega ? `${tab('solicitudes', 'fa-clipboard-list', 'Solicitudes', (cuenta.PENDIENTE || 0) + (cuenta.PREPARADA || 0), (cuenta.PENDIENTE || 0) > 0, 'Operación')}${tab('entregas', 'fa-clipboard-check', 'Entregas', cuenta.ENTREGADA || 0, vencidas > 0)}${tab('devoluciones', 'fa-box-archive', 'Devoluciones', 0, false)}${tab('inventario', 'fa-boxes-stacked', 'Inventario', bajos, true, 'Stock')}${tab('horario', 'fa-clock', 'Horario', 0, false, 'Ajustes')}` : ''}${configura ? tab('configurar', 'fa-sliders', 'Configurar', 0, false, bodega ? '' : 'Ajustes') : ''}</nav>
      <main class="epp-main ancho">${cuerpo}</main>`;
    if (claveVista !== st.clave) {
      const orden = ['solicitudes', 'entregas', 'devoluciones', 'inventario', 'horario', 'configurar'], a = orden.indexOf(st.vistaAnt), b = orden.indexOf(st.vista);
      st.clave = claveVista; st.vistaAnt = st.vista;
      app.querySelector('.epp-main')?.classList.add(a !== -1 && b !== -1 && a !== b ? (b > a ? 'epp-cambio-d' : 'epp-cambio-i') : 'epp-cambio');
    }
    if (activo === 'eppBusca') {
      const b = document.getElementById('eppBusca');
      if (b) { b.focus(); b.setSelectionRange(pos, pos); }
    }
  }

  // alEnviar(form, valor) corre al pulsar un botón del formulario, sin depender del evento close
  function dialogo(html, alEnviar, validar) {
    document.getElementById('eppDlg')?.remove();
    const d = document.createElement('dialog');
    d.id = 'eppDlg';
    d.className = 'epp-dlg';
    d.innerHTML = html;
    document.body.appendChild(d);
    const f = d.querySelector('form');
    f.addEventListener('submit', ev => {
      ev.preventDefault();
      const valor = ev.submitter ? ev.submitter.value : '';
      if (validar && !validar(f, valor)) return;
      d.close();
      d.remove();
      alEnviar(f, valor);
    });
    d.addEventListener('close', () => d.remove());
    d.showModal();
    return d;
  }

  // Firma en la pantalla del despachador: al retirar, o de entregas que quedaron pendientes.
  // conSinFirma deja entregar igual si la persona no puede firmar en ese momento.
  function ventanaFirma({ titulo, c, lineas, conSinFirma, alFirmar, alSinFirma }) {
    let firma;
    const d = dialogo(`<form method="dialog">
      <h2>${esc(titulo)}</h2>
      <p>${esc(c.nombre)}</p>
      <ul class="epp-resumen">${lineas.map(l => `<li><span>${l}</span></li>`).join('')}</ul>
      <p class="epp-legal">Recibí estos EPP en buen estado.</p>
      <div class="epp-firma"><canvas aria-label="Recuadro de firma del colaborador"></canvas><button type="button" class="epp-btn mini" data-limpiar>Borrar</button></div>
      <p class="epp-error" hidden>Pide al colaborador firmar en el recuadro.</p>
      <div class="epp-acciones">
        <button class="epp-btn" value="no" formnovalidate>Volver</button>
        ${conSinFirma ? '<button class="epp-btn" value="sinfirma" formnovalidate>Entregar sin firma</button>' : ''}
        <button class="epp-btn primario" value="si">${conSinFirma ? 'Entregar con firma' : 'Guardar firma'}</button>
      </div></form>`, (f, valor) => {
      if (valor === 'si') alFirmar(firma.imagen());
      if (valor === 'sinfirma') alSinFirma();
    }, (f, valor) => {
      if (valor !== 'si' || !firma.vacia()) return true;
      f.querySelector('.epp-error').hidden = false;
      return false;
    });
    firma = window.EppFirma.montar(d.querySelector('canvas'));
    d.querySelector('[data-limpiar]').addEventListener('click', () => firma.limpiar());
  }

  // ¿Esta entrega cae fuera del horario? Solo cuenta si algún artículo no es de entrega libre
  const fueraDeHorario = s => {
    const cfg = D.horario && D.horario();
    const e = cfg && D.estadoHorario(cfg);
    return !!(e && e.restringido && !e.dentro && s.items.some(i => !D.libreDe(i.eppId)));
  };

  const lineasDe = (s, extra = '') => s.items.map(i => `${i.cant} × ${esc(D.eppDe(i.eppId).nombre)}<small>${rotulo(i.talla)}${esc(i.talla)}${extra}</small>`);

  async function entregar(id) {
    const db = await D.datos(), s = db.solicitudes.find(x => x.id === id);
    if (!s) return;
    const previas = pendientesDe(db, s.empleadoId);
    const abrir = urgente => ventanaFirma({
      titulo: `Entregar ${id}`, c: D.colaborador(s.empleadoId), conSinFirma: true,
      lineas: [...lineasDe(s), ...previas.flatMap(p => lineasDe(p, ` · Pendiente del ${fecha(p.entregadaEn)}`))],
      alFirmar: firma => intentar(() => D.entregar(id, quien(), firma, previas.map(p => p.id), urgente), 'Entrega firmada'),
      alSinFirma: () => intentar(() => D.entregar(id, quien(), undefined, [], urgente), 'Entregada sin firma: queda en seguimiento')
    });
    if (!fueraDeHorario(s)) return abrir('');
    // Fuera del horario solo se entrega con el motivo de la urgencia (queda registrado)
    const e = D.estadoHorario(D.horario());
    dialogo(`<form method="dialog">
      <h2><i class="fas fa-clock"></i> Fuera del horario de entrega</h2>
      <p class="epp-legal">${esc(e.sinEntregaHoy ? 'Hoy no hay entrega.' : 'Ahora no es horario de entrega.')} ${esc(e.proxima)}</p>
      <p class="epp-legal">Solo entrega ahora si el EPP es urgente. Indica el motivo: queda registrado.</p>
      <label class="epp-campo">Motivo de la urgencia<textarea name="motivo" rows="3" maxlength="160" required placeholder="Ej.: se rompió la careta y está soldando"></textarea></label>
      <p class="epp-error" hidden>Escribe el motivo (mínimo 5 letras).</p>
      <div class="epp-acciones"><button class="epp-btn" value="no" formnovalidate>Esperar al horario</button><button class="epp-btn primario" value="si">Entregar ahora</button></div>
    </form>`, (f, v) => { if (v === 'si') abrir(f.motivo.value.trim()); },
    (f, v) => { if (v !== 'si') return true; const ok = f.motivo.value.trim().length >= 5; f.querySelector('.epp-error').hidden = ok; return ok; });
  }

  async function firmarAqui(id) {
    const db = await D.datos(), s = db.solicitudes.find(x => x.id === id);
    if (!s) return;
    const todas = pendientesDe(db, s.empleadoId);
    ventanaFirma({
      titulo: todas.length > 1 ? 'Firmar entregas pendientes' : `Firmar ${id}`, c: D.colaborador(s.empleadoId),
      lineas: todas.flatMap(p => lineasDe(p, ` · Entregado ${fecha(p.entregadaEn)}`)),
      alFirmar: firma => intentar(() => D.firmarEnBodega(todas.map(p => p.id), firma), 'Firma guardada')
    });
  }

  async function verFirma(id) {
    try {
      const firma = await D.verFirma(id);
      if (!String(firma || '').startsWith('data:image/png')) throw new Error('No se encontró la firma');
      dialogo(`<form method="dialog"><h2>Firma de ${esc(id)}</h2><img class="epp-firma-img" src="${firma}" alt="Firma">
        <div class="epp-acciones"><button class="epp-btn" value="no">Cerrar</button></div></form>`, () => { });
    } catch (e) { aviso(e.message, 'error'); }
  }

  function rechazar(id) {
    dialogo(`<form method="dialog"><h2>Rechazar ${esc(id)}</h2>
      <label>Motivo (lo verá el colaborador)<textarea name="motivo" maxlength="300" rows="3" required></textarea></label>
      <div class="epp-acciones"><button class="epp-btn" value="no" formnovalidate>Volver</button><button class="epp-btn peligro" value="si">Rechazar</button></div></form>`, (f, valor) => {
      if (valor === 'si') intentar(() => D.rechazar(id, quien(), f.motivo.value), 'Solicitud rechazada');
    });
  }

  function ingreso(clave) {
    const [id, talla] = clave.split('|');
    dialogo(`<form method="dialog"><h2>Ingreso de stock</h2><p>${esc(D.eppDe(id).nombre)} · Talla ${esc(talla)}</p>
      <label>Cantidad recibida<input name="cant" type="number" min="1" max="9999" inputmode="numeric" required></label>
      <div class="epp-acciones"><button class="epp-btn" value="no" formnovalidate>Volver</button><button class="epp-btn primario" value="si">Registrar</button></div></form>`, (f, valor) => {
      if (valor === 'si') intentar(() => D.ingresarStock(clave, f.cant.value, quien()), 'Ingreso registrado');
    });
  }

  // Entrega directa: 1) persona y artículos de su puesto → 2) la firma de siempre
  async function directa() {
    let personas;
    try { personas = await D.personas(); } catch (e) { return aviso(e.message, 'error'); }
    const lineas = [];   // { eppId, talla, cant, motivo }
    let opciones = [], persona = null;
    const d = dialogo(`<form method="dialog">
      <h2><i class="fas fa-hand-holding"></i> Entrega directa</h2>
      <label class="epp-campo">Colaborador<input name="persona" list="eppPersonas" autocomplete="off" placeholder="Escribe el nombre"></label>
      <datalist id="eppPersonas">${personas.map(p => `<option value="${esc(p.nombre)}">${esc(p.cargo || '')}</option>`).join('')}</datalist>
      <label class="epp-campo">Artículo<select name="art" disabled><option value="">Primero elige la persona</option></select></label>
      <label class="epp-campo">Talla o tipo<select name="talla" disabled></select></label>
      <label class="epp-campo">Cantidad<input name="cant" type="number" min="1" max="50" value="1" inputmode="numeric"></label>
      <label class="epp-campo">Motivo<select name="motivo">${D.MOTIVOS.map(m => `<option>${esc(m)}</option>`).join('')}</select></label>
      <button type="button" class="epp-btn mini" data-agregar><i class="fas fa-plus"></i> Agregar</button>
      <ul class="epp-resumen" data-lineas></ul>
      <p class="epp-error" hidden></p>
      <div class="epp-acciones"><button class="epp-btn" value="no" formnovalidate>Volver</button><button class="epp-btn primario" value="si">Continuar</button></div>
    </form>`, async (f, v) => {
      if (v !== 'si') return;
      const antes = new Set((await D.datos()).solicitudes.map(x => x.id));
      st.filtro = 'PREPARADA'; st.vista = 'solicitudes';
      await intentar(() => D.entregaDirecta(persona.id, lineas));
      const nueva = (await D.datos()).solicitudes.find(x => !antes.has(x.id) && x.estado === 'PREPARADA' && x.empleadoId === persona.id);
      if (nueva) entregar(nueva.id);
    }, (f, v) => {
      if (v !== 'si') return true;
      if (persona && lineas.length) return true;
      error(persona ? 'Agrega al menos un artículo.' : 'Elige la persona.');
      return false;
    });
    const f = d.querySelector('form'), msg = d.querySelector('.epp-error');
    const error = t => { msg.textContent = t; msg.hidden = !t; };
    const pintarTallas = () => {
      const e = D.eppDe(f.art.value);
      f.talla.innerHTML = (e.tallas || []).map(t => `<option>${esc(t)}</option>`).join('');
      f.talla.disabled = !f.art.value;
      f.cant.max = e.maxCant || 5;
    };
    const pintarLineas = () => {
      d.querySelector('[data-lineas]').innerHTML = lineas.map((l, i) => `<li><span>${l.cant} × ${esc(D.eppDe(l.eppId).nombre)}<small>${esc(l.talla)} · ${esc(l.motivo)}</small></span><button type="button" class="epp-quitar" data-quitar="${i}" aria-label="Quitar"><i class="fas fa-xmark"></i></button></li>`).join('');
    };
    f.persona.addEventListener('change', async () => {
      const p = personas.find(x => x.nombre === f.persona.value) || null;
      if (p === persona) return;
      persona = p; lineas.length = 0; pintarLineas(); error('');
      f.art.disabled = true; f.talla.innerHTML = ''; f.talla.disabled = true;
      if (!p) return;
      try {
        const mi = await D.miDe(p.id);
        if (persona !== p) return;
        opciones = [...new Set(mi.flatMap(a => a.puestos.flatMap(x => x.epp.map(e => e.eppId))))];
        f.art.innerHTML = '<option value="">Elige un artículo</option>' + opciones.map(id => `<option value="${esc(id)}">${esc(D.eppDe(id).nombre)}</option>`).join('');
        f.art.disabled = false;
      } catch (e) { error(e.message); }
    });
    f.art.addEventListener('change', pintarTallas);
    d.addEventListener('click', ev => {
      const q = ev.target.closest('[data-quitar]');
      if (q) { lineas.splice(Number(q.dataset.quitar), 1); pintarLineas(); }
      if (!ev.target.closest('[data-agregar]')) return;
      const cant = Number(f.cant.value), e = D.eppDe(f.art.value);
      if (!persona || !f.art.value || !f.talla.value) return error('Elige persona, artículo y talla.');
      if (!(cant >= 1 && cant <= (e.maxCant || 5))) return error(`La cantidad debe ser de 1 a ${e.maxCant || 5}.`);
      if (lineas.some(l => l.eppId === f.art.value && l.talla === f.talla.value)) return error('Ese artículo ya está en la lista.');
      lineas.push({ eppId: f.art.value, talla: f.talla.value, cant, motivo: f.motivo.value });
      error(''); pintarLineas();
    });
  }

  function montar(cont, opts = {}) {
  app = cont;
  st.vista = 'solicitudes'; st.filtro = 'PENDIENTE'; st.busca = ''; st.clave = ''; st.btn = null;
  app.classList.add('epp-raiz');
  if (opts.integrado) app.classList.add('epp-integrado');
  D.integrado = !!opts.integrado;
  if (window.EppConfig) window.EppConfig.usar({ dialogo, intentar, repintar: () => pintar() });
  D.alVencer = () => montar(cont, opts);
  app.innerHTML = D.ESQUELETO || '';
  app.addEventListener('click', ev => {
    const b = ev.target.closest('[data-a]');
    if (!b) return;
    st.btn = b;
    const { a, v, f, id, c, d } = b.dataset;
    if (a === 'vista') { if (v !== st.vista) st.busca = ''; st.vista = v; if (f) st.filtro = f; pintar(); }
    if (a === 'filtro') { st.filtro = f; pintar(); }
    if (a === 'hAgregar') { const bh = borradorHorario(); (bh.dias[String(d)] = bh.dias[String(d)] || []).push(['08:00', '09:00']); pintar(); }
    if (a === 'hQuitar') { borradorHorario().dias[String(d)].splice(Number(b.dataset.i), 1); pintar(); }
    if (a === 'hAgregarSin') { borradorHorario().sinEntrega.push({ fecha: '', nota: '' }); pintar(); }
    if (a === 'hQuitarSin') { borradorHorario().sinEntrega.splice(Number(b.dataset.i), 1); pintar(); }
    if (a === 'hDescartar') { st.hor = null; pintar(); }
    if (a === 'hGuardar') guardarHorario();
    if (a === 'preparar') intentar(() => D.preparar(id, quien()), 'Despachado: lista para retirar');
    if (a === 'entregar') entregar(id);
    if (a === 'directa') directa();
    if (a === 'devolver') devolver();
    if (a === 'firmarAqui') firmarAqui(id);
    if (a === 'verFirma') verFirma(id);
    if (a === 'inicio' && window.navigateTo) window.navigateTo('home');
    if (a === 'salir') D.salir();
    if (a.startsWith('cfg')) window.EppConfig.clic(a, b.dataset);
    if (a === 'recordar') intentar(() => D.recordar(id), 'Recordatorio anotado');
    if (a === 'rechazar') rechazar(id);
    if (a === 'ingreso') ingreso(c);
    if (a === 'reiniciar' && confirm('¿Volver a los datos iniciales de la demostración?')) { D.reiniciar(); pintar(); }
  });
  app.addEventListener('input', ev => {
    const t = ev.target;
    if (t.id === 'eppBusca') { st.busca = t.value; pintar(); }
    // El borrador del horario se actualiza sin repintar (no pierde el foco al escribir)
    if (t.id === 'eppHNota') borradorHorario().nota = t.value;
    if (t.dataset.hd !== undefined) borradorHorario().dias[t.dataset.hd][Number(t.dataset.hi)][Number(t.dataset.hp)] = t.value;
    if (t.dataset.hs !== undefined) borradorHorario().sinEntrega[Number(t.dataset.hs)][t.dataset.hp] = t.value;
  });
  app.addEventListener('change', ev => {
    const t = ev.target;
    if (t.dataset.cfg) window.EppConfig.cambio(t);
    if (t.id === 'eppBajo') st.soloBajo = t.checked;
    if (t.id === 'eppSinFirma') st.soloSinFirma = t.checked;
    if (t.id === 'eppArea') st.area = t.value;
    if (t.id === 'eppAgrupar') { st.agrupar = t.checked; try { localStorage.setItem(KEY_AGRUPAR, t.checked ? '1' : '0'); } catch (e) { } }
    if (t.id === 'eppQuien') { st.usuario = t.value; try { localStorage.setItem(KEY_ID, t.value); } catch (e) { } }
    if (['eppBajo', 'eppSinFirma', 'eppQuien', 'eppArea', 'eppAgrupar'].includes(t.id)) pintar();
    if (t.dataset.libre) { st.btn = null; intentar(() => D.marcarLibre(t.dataset.libre, t.checked), t.checked ? 'Marcado como entrega libre' : 'Quitado de entrega libre'); }
  });
  D.iniciar(app, 'despacho').then(yo => {
    if (yo) st.usuario = yo.id;
    D.alCambiar(() => { if (st.vista !== 'horario' && st.vista !== 'configurar') pintar(); }, app);
    pintar();
  }).catch(e => console.warn('EPP:', e));
  }

  window.EppDespacho = { montar };
  // Página independiente (epp_despacho.html): se monta sola
  const solo = document.getElementById('eppApp');
  if (solo) { document.body.classList.add('epp-solo'); montar(solo); }
})();
