// Módulo EPP: configurar qué recibe cada quien (SSOMA y administradores). Se muestra dentro de la pantalla de bodega.
// Por puesto: qué artículos le tocan y cada cuánto. Por persona: a qué área(s) pertenece.
(() => {
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const UNIDADES = { dia: [1, 'día', 'días'], semana: [7, 'semana', 'semanas'], mes: [30, 'mes', 'meses'], anio: [365, 'año', 'años'] };
  const D = () => window.EppDatos;
  let h = null;   // { dialogo, intentar, repintar } de la pantalla que lo aloja
  const st = { modo: 'puesto', puestoId: '', personaId: '', areas: null, datos: null, cargando: false, error: '' };

  async function cargar() {
    if (st.cargando) return;
    st.cargando = true; st.error = '';
    try { st.datos = await D().configDatos(); } catch (e) { st.error = e.message; }
    st.cargando = false;
    h.repintar();
  }

  const puestos = () => st.datos.areas.flatMap(a => a.puestos.map(p => ({ ...p, area: a })));
  const puestoActual = () => puestos().find(p => p.id === st.puestoId) || puestos()[0];
  const personaActual = () => st.datos.personas.find(p => p.id === st.personaId) || null;
  const nombrePuesto = p => (p.nombre === p.area.nombre ? p.nombre : `${p.area.nombre} · ${p.nombre}`);
  const articulo = id => D().eppDe(id);

  function vistaPuesto() {
    const p = puestoActual();
    if (!p) return '<div class="epp-vacio"><i class="fas fa-user-gear"></i><b>No hay puestos en la matriz</b></div>';
    const filas = p.items.map(i => `<tr>
        <td><i class="fas ${esc(articulo(i.eppId).icono)}"></i><span>${esc(articulo(i.eppId).nombre)}${i.obs ? `<small>${esc(i.obs)}</small>` : ''}</span></td>
        <td><span class="epp-chip ${i.tipo === 'Obligatorio' ? 'info' : 'neutro'}">${esc(i.tipo)}</span><small>Cada ${esc(i.texto || `${i.dias} días`)}</small></td>
        <td class="fin"><button class="epp-btn mini" data-a="cfgEditar" data-id="${esc(i.eppId)}" aria-label="Editar"><i class="fas fa-pen"></i></button>
          <button class="epp-btn mini" data-a="cfgQuitar" data-id="${esc(i.eppId)}" aria-label="Quitar"><i class="fas fa-trash"></i></button></td></tr>`).join('');
    return `<div class="epp-cfg-barra"><label class="epp-campo">Puesto<select data-cfg="puesto">${st.datos.areas.map(a => `<optgroup label="${esc(a.nombre)}">${a.puestos.map(q =>
        `<option value="${esc(q.id)}" ${q.id === p.id ? 'selected' : ''}>${esc(q.nombre)}</option>`).join('')}</optgroup>`).join('')}</select></label>
      <div class="epp-acciones"><button class="epp-btn primario" data-a="cfgAgregar"><i class="fas fa-plus"></i> Agregar artículo</button></div></div>
      ${p.items.length ? `<div class="epp-tabla-caja"><table class="epp-tabla"><thead><tr><th>Artículo</th><th>Entrega</th><th></th></tr></thead><tbody>${filas}</tbody></table></div>`
        : '<div class="epp-vacio"><i class="fas fa-box-open"></i><b>Este puesto no tiene artículos</b></div>'}`;
  }

  // Lo que recibirá con las áreas marcadas (un artículo una sola vez)
  function resumen() {
    const ids = [...new Set(puestos().filter(p => st.areas.includes(p.area.id)).flatMap(p => p.items.map(i => i.eppId)))];
    return ids.length ? `<p class="epp-legal">Puede recibir ${ids.length} ${ids.length === 1 ? 'artículo' : 'artículos'}: ${ids.map(id => esc(articulo(id).nombre)).join(', ')}.</p>`
      : '<p class="epp-legal">Sin área: no puede pedir ni recibir EPP.</p>';
  }

  function vistaPersona() {
    const p = personaActual();
    const sin = st.datos.personas.filter(x => !x.areas.length).length;
    return `<label class="epp-campo">Colaborador<input data-cfg="persona" list="eppCfgPersonas" autocomplete="off" placeholder="Escribe el nombre" value="${p ? esc(p.nombre) : ''}"></label>
      <datalist id="eppCfgPersonas">${st.datos.personas.map(x => `<option value="${esc(x.nombre)}">${esc(x.cargo || '')}</option>`).join('')}</datalist>
      ${!p ? `<p class="epp-legal">${sin} personas activas no tienen área asignada.</p>` : `
        <h3 class="epp-sub">${esc(p.nombre)} <small>${esc(p.cargo || '')}</small></h3>
        <div class="epp-libres">${st.datos.areas.map(a => `<label class="epp-check"><input type="checkbox" data-cfg="area" value="${esc(a.id)}" ${st.areas.includes(a.id) ? 'checked' : ''}> ${esc(a.nombre)}</label>`).join('')}</div>
        ${resumen()}
        <div class="epp-acciones"><button class="epp-btn primario" data-a="cfgGuardarPersona"><i class="fas fa-floppy-disk"></i> Guardar</button></div>`}`;
  }

  function html() {
    if (!st.datos) {
      if (st.error) return `<div class="epp-vacio"><i class="fas fa-plug-circle-xmark"></i><b>No pudimos cargar la configuración</b><span>${esc(st.error)}</span><button class="epp-btn" data-a="cfgRecargar">Reintentar</button></div>`;
      cargar();
      return '<p class="epp-cargando-txt">Cargando…</p>';
    }
    const chip = (m, t) => `<button class="epp-chipbtn ${st.modo === m ? 'activo' : ''}" data-a="cfgModo" data-v="${m}">${t}</button>`;
    return `<p class="epp-legal">Define qué puede recibir cada persona. Los cambios valen desde que se guardan.</p>
      <div class="epp-filtros">${chip('puesto', 'Por puesto')}${chip('persona', 'Por persona')}</div>
      ${st.modo === 'puesto' ? vistaPuesto() : vistaPersona()}`;
  }

  // Guarda y vuelve a leer lo que quedó en la base
  const guardar = (datos, exito) => h.intentar(async () => { await D().configurar(datos); st.datos = await D().configDatos(); }, exito);

  function ventanaArticulo(eppId) {
    const p = puestoActual();
    const i = p.items.find(x => x.eppId === eppId);
    const usados = new Set(p.items.map(x => x.eppId));
    const partes = /^(\d+) (d|semana|mes|año)/.exec((i && i.texto) || '');
    const unidad = partes ? { d: 'dia', semana: 'semana', mes: 'mes', 'año': 'anio' }[partes[2]] : 'dia';
    const numero = partes ? Number(partes[1]) : (i ? i.dias : 6);
    h.dialogo(`<form method="dialog">
      <h2><i class="fas fa-pen"></i> ${i ? 'Editar artículo' : 'Agregar artículo'}</h2>
      <p>${esc(nombrePuesto(p))}</p>
      <label class="epp-campo">Artículo<select name="art" required ${i ? 'disabled' : ''}>${i ? `<option value="${esc(i.eppId)}">${esc(articulo(i.eppId).nombre)}</option>`
        : '<option value="">Elige un artículo</option>' + D().CATALOGO.filter(x => !usados.has(x.id)).map(x => `<option value="${esc(x.id)}">${esc(x.nombre)}</option>`).join('')}</select></label>
      <label class="epp-campo">Tipo<select name="tipo">${['Obligatorio', 'Condicional'].map(t => `<option ${i && i.tipo === t ? 'selected' : ''}>${t}</option>`).join('')}</select></label>
      <label class="epp-campo">Reposición cada<input name="numero" type="number" min="1" max="365" value="${numero}" inputmode="numeric" required></label>
      <label class="epp-campo">Unidad<select name="unidad">${Object.entries(UNIDADES).map(([k, u]) => `<option value="${k}" ${k === (i ? unidad : 'mes') ? 'selected' : ''}>${u[2]}</option>`).join('')}</select></label>
      <label class="epp-campo">Indicación (opcional)<input name="obs" maxlength="160" value="${esc(i ? i.obs : '')}"></label>
      <div class="epp-acciones"><button class="epp-btn" value="no" formnovalidate>Volver</button><button class="epp-btn primario" value="si">Guardar</button></div>
    </form>`, (f, v) => {
      if (v !== 'si') return;
      const n = Math.round(Number(f.numero.value)), u = UNIDADES[f.unidad.value];
      guardar({ accion: 'config_item', puestoId: p.id, eppId: f.art.value, tipo: f.tipo.value, dias: String(n * u[0]),
        texto: `${n} ${n === 1 ? u[1] : u[2]}`, obs: f.obs.value }, 'Guardado');
    }, (f, v) => v !== 'si' || f.reportValidity());
  }

  function quitar(eppId) {
    const p = puestoActual();
    h.dialogo(`<form method="dialog">
      <h2><i class="fas fa-trash"></i> Quitar artículo</h2>
      <p>${esc(articulo(eppId).nombre)} dejará de corresponder a ${esc(nombrePuesto(p))}. Las entregas ya hechas se conservan.</p>
      <div class="epp-acciones"><button class="epp-btn" value="no">Volver</button><button class="epp-btn primario" value="si">Quitar</button></div>
    </form>`, (f, v) => { if (v === 'si') guardar({ accion: 'config_quitar', puestoId: p.id, eppId }, 'Artículo quitado'); });
  }

  window.EppConfig = {
    usar(anfitrion) { h = anfitrion; st.datos = null; st.error = ''; st.personaId = ''; st.modo = 'puesto'; },
    html,
    clic(a, dataset) {
      if (a === 'cfgModo') { st.modo = dataset.v; h.repintar(); }
      if (a === 'cfgRecargar') { st.error = ''; h.repintar(); }
      if (a === 'cfgAgregar') ventanaArticulo('');
      if (a === 'cfgEditar') ventanaArticulo(dataset.id);
      if (a === 'cfgQuitar') quitar(dataset.id);
      if (a === 'cfgGuardarPersona') guardar({ accion: 'config_persona', empleadoId: st.personaId, areas: st.areas }, 'Guardado');
    },
    cambio(t) {
      if (t.dataset.cfg === 'puesto') { st.puestoId = t.value; h.repintar(); }
      if (t.dataset.cfg === 'persona') {
        const p = st.datos.personas.find(x => x.nombre === t.value);
        st.personaId = p ? p.id : ''; st.areas = p ? [...p.areas] : null; h.repintar();
      }
      if (t.dataset.cfg === 'area') { st.areas = t.checked ? [...st.areas, t.value] : st.areas.filter(x => x !== t.value); h.repintar(); }
    }
  };
})();
