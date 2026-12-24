// Calendario de escenas del Inicio → Hoy («línea de producción»).
// Cada escena (Navidad, Años viejos, ...) tiene un periodo del año en mes-día ('MM-DD'), que se repite cada año.
// El panel (Opciones adicionales → Operaciones) lo guarda en configuracion/escenas_inicio; la app lo lee al cargar
// la configuración y deja una copia local, así la escena correcta sale al instante la próxima vez, incluso sin señal.
// Para sumar una fiesta nueva: dibujar la escena (JS/escena_*.js + CSS), agregarla a CATALOGO y mostrarla en index_core.js.
(() => {
  // El orden es la prioridad: si dos periodos coinciden gana el primero.
  const CATALOGO = [
    { id: 'anios_viejos', nombre: 'Años viejos', detalle: 'Palanca de TCONTROL, marcador 2026 → 2027 y fuegos artificiales', desde: '12-26', hasta: '12-31', lista: true },
    { id: 'navidad', nombre: 'Navidad', detalle: 'Estrella, camión de TCONTROL, árbol con luces y pesebre', desde: '12-01', hasta: '12-25', lista: true },
    { id: 'reyes', nombre: 'Reyes Magos', detalle: 'Estrella guía, los tres Reyes con regalos de energía y el establo', desde: '01-01', hasta: '01-06', lista: true }
  ];
  const CLAVE = 'ESCENAS_INICIO', CLAVE_OPC = 'ESCENAS_INICIO_OPC';
  const PAUSA_DEFECTO = 14, PAUSA_MIN = 5, PAUSA_MAX = 120;   // segundos entre una repetición y otra
  const valido = md => /^(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(String(md || ''));
  const mdDe = f => { const d = f instanceof Date ? f : new Date(f); return String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
  // Dentro del periodo; si «desde» es mayor que «hasta», el periodo cruza el fin de año (p. ej. 12-20 a 01-10)
  const enRango = (md, d, h) => (d <= h ? md >= d && md <= h : md >= d || md <= h);

  let guardado = [], opciones = { activa: true, pausa: PAUSA_DEFECTO };
  try { guardado = JSON.parse(localStorage.getItem(CLAVE) || '[]'); } catch (e) { guardado = []; }
  if (!Array.isArray(guardado)) guardado = [];
  const limpiarOpc = o => ({ activa: !o || o.activa !== false, pausa: Math.min(PAUSA_MAX, Math.max(PAUSA_MIN, Math.round(Number(o && o.pausa) || PAUSA_DEFECTO))) });
  try { opciones = limpiarOpc(JSON.parse(localStorage.getItem(CLAVE_OPC) || 'null')); } catch (e) { opciones = limpiarOpc(null); }

  // Catálogo con lo guardado encima (valores inválidos o ausentes vuelven al de fábrica)
  const lista = () => CATALOGO.map(c => {
    const g = guardado.find(x => x && x.id === c.id) || {};
    return { ...c, desde: valido(g.desde) ? g.desde : c.desde, hasta: valido(g.hasta) ? g.hasta : c.hasta, activa: g.activa !== false };
  });

  function escenaDe(fecha) {
    try {
      const forzada = new URLSearchParams(location.search).get('escena');   // vista previa: index.html?escena=anios_viejos
      if (forzada && CATALOGO.some(c => c.id === forzada && c.lista)) return forzada;
    } catch (e) { /* sin ventana */ }
    if (!opciones.activa) return '';   // interruptor general apagado en el panel
    const md = mdDe(fecha || new Date());
    const e = lista().find(x => x.lista && x.activa && enRango(md, x.desde, x.hasta));
    return e ? e.id : '';
  }

  // Pares de escenas activas cuyos periodos se cruzan sin que uno esté dentro del otro (si uno contiene al otro es una
  // excepción a propósito, como Años viejos dentro de Navidad, y no se avisa). Gana la primera de la lista.
  function solapes() {
    const act = lista().filter(x => x.lista && x.activa), res = [];
    const dias = x => { const s = new Set(); for (let n = 0; n < 366; n++) { const md = mdDe(new Date(2024, 0, 1 + n)); if (enRango(md, x.desde, x.hasta)) s.add(md); } return s; };
    for (let i = 0; i < act.length; i++) for (let j = i + 1; j < act.length; j++) {
      const a = dias(act[i]), b = dias(act[j]), comun = [...a].filter(d => b.has(d)).length;
      if (comun && comun !== a.size && comun !== b.size) res.push([act[i].nombre, act[j].nombre]);
    }
    return res;
  }

  function aplicar(escenas, opc) {
    if (opc !== undefined) {
      opciones = limpiarOpc(opc);
      try { localStorage.setItem(CLAVE_OPC, JSON.stringify(opciones)); } catch (e) { /* sin espacio */ }
    }
    guardado = (Array.isArray(escenas) ? escenas : []).filter(e => e && CATALOGO.some(c => c.id === e.id))
      .map(e => ({ id: e.id, desde: e.desde, hasta: e.hasta, activa: e.activa !== false }));
    try { localStorage.setItem(CLAVE, JSON.stringify(guardado)); } catch (e) { /* sin espacio */ }
  }

  window.EscenasInicio = { CATALOGO, lista, escenaDe, solapes, aplicar, valido, mdDe, enRango, opciones: () => ({ ...opciones }), pausaMs: () => opciones.pausa * 1000, limpiarOpc, PAUSA_MIN, PAUSA_MAX, PAUSA_DEFECTO };
})();
