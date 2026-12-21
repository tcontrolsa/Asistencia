// Módulo EPP: capa de datos. VERSIÓN DE DEMOSTRACIÓN: guarda en este navegador, con colaboradores ficticios.
// Las pantallas solo usan estas funciones (todas async): para producción se reemplaza el interior, no las pantallas.
window.EppDatos = (() => {
  const CLAVE = 'EPP_DEMO_V2';
  const DIA = 86400000;
  const DIAS_LIMITE_FIRMA = 7;   // pasado este plazo la entrega se marca para seguimiento; sigue siendo válida

  const MATRIZ = window.EppMatriz || { catalogo: [], areas: [] };
  const CATALOGO = MATRIZ.catalogo;

  // Colaboradores ficticios; cada uno pertenece a una o más áreas de la matriz real
  const COLABORADORES = [
    { id: 'D01', nombre: 'Colaborador Demo Uno', area: 'MECANIZADO', cargo: 'OPERARIO', areas: ['mecanizado'] },
    { id: 'D02', nombre: 'Colaboradora Demo Dos', area: 'BODEGA', cargo: 'ESPECIALISTA BODEGA', areas: ['bodega'] },
    { id: 'D03', nombre: 'Colaborador Demo Tres', area: 'ENSAMBLE ELÉCTRICO', cargo: 'TÉCNICO', areas: ['ensamble_electrico'] },
    { id: 'D04', nombre: 'Colaboradora Demo Cuatro', area: 'INGENIERIA', cargo: 'INGENIERA', areas: ['ingenieria_calidad_lider_de_produccion'] },
    { id: 'D05', nombre: 'Colaborador Demo Cinco', area: 'TALLER PESADO', cargo: 'SOLDADOR', areas: ['taller_pesado_pulido', 'pintura'] }
  ];

  const normal = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase();
  // Despacha quien tiene cargo de bodega, aunque figure en otra área; el área BODEGA sola no basta
  const esBodega = c => normal(c.cargo).includes('BODEGA');

  // Áreas y puestos de la persona, con su EPP y la cadencia de reposición de cada uno
  const puestosDe = c => MATRIZ.areas.filter(a => (c.areas || []).includes(a.id)).map(a => ({
    id: a.id, nombre: a.nombre,
    puestos: a.puestos.map((p, i) => ({ id: `${a.id}-${i + 1}`, nombre: p.nombre, actividad: p.actividad,
      epp: p.epp.map(e => ({ eppId: e.eppId, tipo: e.tipo, dias: e.duracionDias, texto: e.duracionTexto, riesgo: e.riesgo, obs: e.obs })) }))
  }));

  const MOTIVOS = ['Primera entrega', 'Reposición por desgaste', 'Reposición por daño', 'Pérdida'];
  const hace = dias => new Date(Date.now() - dias * DIA).toISOString();

  function inicial() {
    const stock = {};
    CATALOGO.forEach((e, i) => e.tallas.forEach((t, j) => { stock[`${e.id}|${t}`] = { cant: (i * 7 + j * 5) % 24, min: 4 }; }));
    Object.assign(stock, { 'guantes_anticorte|L': { cant: 2, min: 6 }, 'botas_dielectricas|42': { cant: 0, min: 2 }, 'casco|Única': { cant: 18, min: 5 } });
    const linea = (eppId, talla, motivo = 'Primera entrega') => ({ eppId, talla, cant: 1, motivo });
    return {
      secuencia: 7, stock,
      movimientos: [],
      solicitudes: [
        { id: 'EPP-0001', empleadoId: 'D01', creada: hace(400), estado: 'CONFIRMADA', items: [linea('ropa_gabardina', 'M'), linea('botas_puntera', '41')], comentario: '', entregadaEn: hace(398), entregadaPor: 'Despachador de prueba', confirmadaEn: hace(398) },
        { id: 'EPP-0002', empleadoId: 'D01', creada: hace(100), estado: 'CONFIRMADA', items: [linea('guantes_anticorte', 'L')], comentario: '', entregadaEn: hace(99), entregadaPor: 'Despachador de prueba', confirmadaEn: hace(99) },
        { id: 'EPP-0003', empleadoId: 'D01', creada: hace(1), estado: 'PENDIENTE', items: [linea('auditiva', 'Única', 'Reposición por daño')], comentario: 'Se rompió el cordón.' },
        { id: 'EPP-0004', empleadoId: 'D02', creada: hace(2), estado: 'PREPARADA', items: [linea('casco', 'Única'), linea('guantes_anticorte', 'M')], comentario: '', preparadaEn: hace(1), preparadaPor: 'Despachador de prueba' },
        { id: 'EPP-0005', empleadoId: 'D03', creada: hace(0.2), estado: 'PENDIENTE', items: [linea('botas_dielectricas', '42', 'Reposición por desgaste'), linea('gafas', 'Única')], comentario: 'Se me despegó la suela.' },
        { id: 'EPP-0006', empleadoId: 'D02', creada: hace(5), estado: 'ENTREGADA', items: [linea('ropa_camisa', 'S')], comentario: '', entregadaEn: hace(3), entregadaPor: 'Despachador de prueba', recordatorios: [] },
        { id: 'EPP-0007', empleadoId: 'D03', creada: hace(12), estado: 'ENTREGADA', items: [linea('guantes_anticorte', 'L')], comentario: '', entregadaEn: hace(10), entregadaPor: 'Despachador de prueba', recordatorios: [hace(6), hace(2)] }
      ]
    };
  }

  function leer() {
    try {
      const d = JSON.parse(localStorage.getItem(CLAVE) || 'null');
      if (d && d.solicitudes) {
        d.solicitudes.forEach(s => { if (!s.entregaDesde && ['PENDIENTE', 'PREPARADA'].includes(s.estado)) s.entregaDesde = sumarLaborales(null, s.creada); });
        return d;
      }
    } catch (e) { }
    return guardar(inicial());
  }
  function guardar(db) { try { localStorage.setItem(CLAVE, JSON.stringify(db)); } catch (e) { } return db; }
  function buscar(db, id) {
    const s = db.solicitudes.find(x => x.id === id);
    if (!s) throw new Error('La solicitud ya no existe');
    return s;
  }
  function exigirEstado(s, ...estados) {
    if (!estados.includes(s.estado)) throw new Error('La solicitud cambió de estado. Actualiza la pantalla.');
  }
  const firmar = (s, firma, origen) => Object.assign(s, { estado: 'CONFIRMADA', confirmadaEn: new Date().toISOString(), firma, tieneFirma: true, firmaOrigen: origen });
  const exigirFirma = firma => { if (!String(firma || '').startsWith('data:image/png')) throw new Error('Falta la firma'); };
  // Horario de entrega: misma regla que api.epp (epp_horario_estado). Hora de Ecuador, sin depender de la zona del equipo.
  const NOMBRES_DIA = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];
  function ahoraEcuador(ahora = new Date()) {
    const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Guayaquil', hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' })
      .formatToParts(ahora).map(x => [x.type, x.value]));
    return { fecha: `${p.year}-${p.month}-${p.day}`, min: Number(p.hour) * 60 + Number(p.minute), dia: new Date(`${p.year}-${p.month}-${p.day}T12:00:00Z`).getUTCDay() };
  }
  const aMin = t => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
  function estadoHorario(cfg, ahora = new Date()) {
    const dias = (cfg && cfg.dias) || {};
    if (!Object.values(dias).some(v => Array.isArray(v) && v.length)) return { restringido: false, dentro: true };
    const sin = new Map(((cfg && cfg.sinEntrega) || []).map(x => [x.fecha, x.nota || '']));
    const h = ahoraEcuador(ahora);
    let dentro = false, hasta = '', proxima = '';
    for (let i = 0; i <= 21; i++) {
      const d = new Date(`${h.fecha}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + i);
      const f = d.toISOString().slice(0, 10), dow = d.getUTCDay();
      if (sin.has(f)) continue;
      for (const [a, b] of (dias[String(dow)] || [])) {
        if (i === 0 && h.min >= aMin(a) && h.min < aMin(b)) { dentro = true; hasta = b; }
        if (!proxima && (i > 0 || aMin(a) > h.min)) {
          proxima = `Próxima entrega: ${i === 0 ? 'hoy' : i === 1 ? 'mañana' : `${NOMBRES_DIA[dow].toLowerCase()} ${f.slice(8, 10)}/${f.slice(5, 7)}`} de ${a} a ${b}`;
        }
      }
    }
    return { restringido: true, dentro, hasta, proxima, sinEntregaHoy: sin.has(h.fecha), notaDia: sin.get(h.fecha) || '' };
  }
  // Resumen legible: agrupa días seguidos con las mismas ventanas ("Lun–Vie 08:00–09:00 y 14:00–15:00")
  function textoHorario(cfg) {
    const dias = (cfg && cfg.dias) || {};
    const orden = [1, 2, 3, 4, 5, 6, 0];
    const clave = d => JSON.stringify(dias[String(d)] || []);
    const grupos = [];
    orden.forEach(d => {
      const v = dias[String(d)] || [];
      if (!v.length) return;
      const ult = grupos[grupos.length - 1];
      if (ult && ult.clave === clave(d) && orden.indexOf(ult.fin) === orden.indexOf(d) - 1) ult.fin = d;
      else grupos.push({ ini: d, fin: d, clave: clave(d), v });
    });
    return grupos.map(g => `${g.ini === g.fin ? NOMBRES_DIA[g.ini] : `${NOMBRES_DIA[g.ini]}–${NOMBRES_DIA[g.fin]}`} ${g.v.map(([a, b]) => `${a}–${b}`).join(' y ')}`);
  }

  // Hora desde la que se puede retirar un pedido: 2 horas laborales (ventanas de entrega de bodega; sin horario, lun–vie 08:00–17:00).
  // Misma regla que historico.epp_sumar_laborales; aquí solo la usa la demostración (con datos reales la calcula el servidor).
  function sumarLaborales(cfg, desde, min = 120) {
    const dias = (cfg && cfg.dias) || {};
    const tiene = Object.values(dias).some(v => Array.isArray(v) && v.length);
    const sin = new Set(((cfg && cfg.sinEntrega) || []).map(x => x.fecha));
    const h = ahoraEcuador(new Date(desde || Date.now()));
    let faltan = min;
    for (let i = 0; i <= 60; i++) {
      const d = new Date(`${h.fecha}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + i);
      const f = d.toISOString().slice(0, 10), dow = d.getUTCDay();
      if (sin.has(f)) continue;
      const vent = tiene ? (dias[String(dow)] || []) : (dow >= 1 && dow <= 5 ? [['08:00', '17:00']] : []);
      for (const [a, b] of vent.slice().sort((x, y) => x[0].localeCompare(y[0]))) {
        const ini = i === 0 ? Math.max(aMin(a), h.min) : aMin(a);
        if (ini >= aMin(b)) continue;
        const disp = aMin(b) - ini;
        if (disp >= faltan) {
          const m = ini + faltan;
          return new Date(`${f}T${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}:00-05:00`).toISOString();
        }
        faltan -= disp;
      }
    }
    return new Date(new Date(desde || Date.now()).getTime() + min * 60000).toISOString();
  }
  // «hoy 12:00», «mañana 09:30» o «lun 21 dic, 09:30» (hora de Ecuador)
  function textoDesde(iso) {
    if (!iso) return '';
    const fmt = (d, o) => new Intl.DateTimeFormat('es-EC', { timeZone: 'America/Guayaquil', ...o }).format(d);
    const d = new Date(iso), dia = x => fmt(x, { year: 'numeric', month: '2-digit', day: '2-digit' });
    const hora = fmt(d, { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
    if (dia(d) === dia(new Date())) return `hoy ${hora}`;
    if (dia(d) === dia(new Date(Date.now() + DIA))) return `mañana ${hora}`;
    return `${fmt(d, { weekday: 'short', day: 'numeric', month: 'short' }).replace('.', '')}, ${hora}`;
  }

  const eppDe = id => CATALOGO.find(e => e.id === id) || { nombre: id, icono: 'fa-box', tallas: [], maxCant: 5 };

  // Cadencia de reposición (días) de un EPP según los puestos de la persona: la más corta de la matriz.
  // Lo que se cambia en una semana o menos es de uso diario: no se hace seguimiento de vigencia.
  const DIAS_USO_DIARIO = 7;
  function cadencia(areas, eppId) {
    const d = [];
    areas.forEach(a => a.puestos.forEach(p => p.epp.forEach(e => { if (e.eppId === eppId) d.push(e.dias); })));
    return d.length ? Math.min(...d) : 365;
  }

  // Fecha de reposición: entrega + cadencia; estado para mostrar en pantalla
  function vigencia(fechaIso, cadenciaDias) {
    if (cadenciaDias <= DIAS_USO_DIARIO) return { vence: null, dias: null, estado: 'USO_DIARIO' };
    const vence = new Date(new Date(fechaIso).getTime() + cadenciaDias * DIA);
    const dias = Math.ceil((vence - Date.now()) / DIA);
    const aviso = Math.min(30, Math.max(3, Math.round(cadenciaDias * 0.25)));
    return { vence: vence.toISOString(), dias, estado: dias < 0 ? 'VENCIDO' : dias <= aviso ? 'POR_VENCER' : 'VIGENTE' };
  }

  // Lo último entregado de cada EPP al colaborador, con su fecha de reposición
  function calcularMisEpp(solicitudes, empleadoId, areas) {
    const ultimos = {};
    solicitudes
      .filter(s => s.empleadoId === empleadoId && ['ENTREGADA', 'CONFIRMADA'].includes(s.estado))
      .sort((a, b) => a.entregadaEn.localeCompare(b.entregadaEn))
      .forEach(s => s.items.forEach(i => { ultimos[i.eppId] = { ...i, entregadaEn: s.entregadaEn, solicitud: s.id, confirmada: s.estado === 'CONFIRMADA' }; }));
    const orden = { VENCIDO: 0, POR_VENCER: 1, VIGENTE: 2, USO_DIARIO: 3 };
    return Object.values(ultimos).map(i => ({ ...i, cadencia: cadencia(areas, i.eppId), ...vigencia(i.entregadaEn, cadencia(areas, i.eppId)) }))
      .sort((a, b) => (orden[a.estado] - orden[b.estado]) || ((a.dias ?? 0) - (b.dias ?? 0)));
  }

  return {
    calcularMisEpp, CATALOGO, COLABORADORES, MOTIVOS, DIAS_LIMITE_FIRMA, eppDe, vigencia, cadencia, esBodega, estadoHorario, textoHorario, textoDesde, sumarLaborales,
    // En la demostración no hay horario de entrega
    horario: () => null, horarioInfo: () => null, libreDe: () => false,
    async guardarHorario() { throw new Error('El horario de entrega no está disponible en la demostración'); },
    async marcarLibre() { throw new Error('No está disponible en la demostración'); },
    puestosDe: id => puestosDe(COLABORADORES.find(c => c.id === id) || {}),

    // Días desde la entrega sin firma. Pasado el límite se marca para seguimiento: la entrega no se anula
    firmaPendiente(s) {
      const dias = Math.floor((Date.now() - new Date(s.entregadaEn)) / DIA);
      return { dias, vencida: dias >= DIAS_LIMITE_FIRMA };
    },
    colaborador: id => COLABORADORES.find(c => c.id === id) || { id, nombre: id, area: '', cargo: '' },

    async datos() { return leer(); },

    async misEpp(empleadoId) { return calcularMisEpp(leer().solicitudes, empleadoId, puestosDe(this.colaborador(empleadoId))); },
    async verFirma(id) { return buscar(leer(), id).firma; },

    async crearSolicitud(empleadoId, items, comentario) {
      if (!items.length) throw new Error('Agrega al menos un EPP');
      const permitidos = new Set(puestosDe(this.colaborador(empleadoId)).flatMap(a => a.puestos.flatMap(p => p.epp.map(e => e.eppId))));
      const dentro = items.filter(i => permitidos.has(i.eppId)), fuera = items.filter(i => !permitidos.has(i.eppId));
      if (fuera.length && String(comentario || '').trim().length < 5) throw new Error('Explica para qué necesitas un EPP que no es de tu puesto (mínimo 5 letras).');
      const db = leer();
      const nueva = (its, estado) => {
        db.secuencia += 1;
        const s = { id: `EPP-${String(db.secuencia).padStart(4, '0')}`, empleadoId, creada: new Date().toISOString(), estado, items: its, comentario: String(comentario || '').slice(0, 300) };
        if (estado === 'PENDIENTE') s.entregaDesde = sumarLaborales(null, s.creada); else s.requiereAprobacion = true;
        db.solicitudes.push(s);
        return s;
      };
      const a = dentro.length ? nueva(dentro, 'PENDIENTE') : null, b = fuera.length ? nueva(fuera, 'POR_APROBAR') : null;
      guardar(db);
      return { id: (a || b).id, entregaDesde: a && a.entregaDesde, porAprobar: b && b.id };
    },

    // Aprobación de lo que no es del puesto. En la demostración aprueban Colaboradora Demo Dos (bodega) y Demo Cuatro (ingeniería)
    aprueba: usuario => ['D02', 'D04'].includes(usuario),
    async porAprobar(usuario) { return leer().solicitudes.filter(s => s.estado === 'POR_APROBAR' && s.empleadoId !== usuario).map(s => ({ ...s, ...this.colaborador(s.empleadoId), id: s.id })); },
    async aprobar(id, quien) {
      const db = leer(), s = buscar(db, id);
      exigirEstado(s, 'POR_APROBAR');
      if (s.empleadoId === quien) throw new Error('No puedes aprobar lo tuyo');
      Object.assign(s, { estado: 'PENDIENTE', aprobadaPor: quien, aprobadaEn: new Date().toISOString(), entregaDesde: sumarLaborales(null, new Date().toISOString()) });
      guardar(db);
    },
    async noAprobar(id, quien, motivo) {
      if (!String(motivo || '').trim()) throw new Error('Indica el motivo');
      const db = leer(), s = buscar(db, id);
      exigirEstado(s, 'POR_APROBAR');
      Object.assign(s, { estado: 'RECHAZADA', rechazadaEn: new Date().toISOString(), rechazadaPor: quien, motivoRechazo: String(motivo).trim().slice(0, 300) });
      guardar(db);
    },

    // Devoluciones por desvinculación (solo zapatos y ropa de trabajo)
    async personasTodas() { return COLABORADORES.map(c => ({ id: c.id, nombre: c.nombre, cargo: c.cargo, activo: true })); },
    async registrarDevolucion(empleadoId, fechaSalida, items, nota) {
      if (!items.length) throw new Error('Agrega al menos una prenda');
      if (items.some(i => !['Pies', 'Ropa'].includes(eppDe(i.eppId).categoria))) throw new Error('Solo se devuelven zapatos y ropa de trabajo');
      const c = COLABORADORES.find(x => x.id === empleadoId);
      if (!c) throw new Error('No encontramos la ficha de esa persona');
      const db = leer();
      db.devoluciones = db.devoluciones || [];
      const d = { id: `DEV-${String(db.devoluciones.length + 1).padStart(4, '0')}`, empleadoId, nombre: c.nombre, area: c.area, cargo: c.cargo, motivo: 'Desvinculación',
        fechaSalida, nota: String(nota || '').slice(0, 200), registradaEn: new Date().toISOString(), registradaPor: 'Despachador de prueba', items };
      db.devoluciones.unshift(d);
      guardar(db);
      return d;
    },

    async cancelar(id, empleadoId) {
      const db = leer(), s = buscar(db, id);
      if (s.empleadoId !== empleadoId) throw new Error('Esta solicitud no es tuya');
      exigirEstado(s, 'PENDIENTE', 'POR_APROBAR');
      s.estado = 'CANCELADA';
      s.canceladaEn = new Date().toISOString();
      guardar(db);
    },

    async preparar(id, quien) {
      const db = leer(), s = buscar(db, id);
      exigirEstado(s, 'PENDIENTE');
      Object.assign(s, { estado: 'PREPARADA', preparadaEn: new Date().toISOString(), preparadaPor: quien });
      guardar(db);
    },

    async rechazar(id, quien, motivo) {
      if (!String(motivo || '').trim()) throw new Error('Indica el motivo');
      const db = leer(), s = buscar(db, id);
      exigirEstado(s, 'PENDIENTE', 'PREPARADA');
      Object.assign(s, { estado: 'RECHAZADA', rechazadaEn: new Date().toISOString(), rechazadaPor: quien, motivoRechazo: String(motivo).trim().slice(0, 300) });
      guardar(db);
    },

    // El stock baja al entregar; si falta algo no se entrega nada.
    // Con firma queda cerrada y esa misma firma cubre las entregas anteriores sin firmar de la persona (pendientes).
    async entregar(id, quien, firma, pendientes = []) {
      const db = leer(), s = buscar(db, id);
      exigirEstado(s, 'PREPARADA');
      const falta = s.items.filter(i => ((db.stock[`${i.eppId}|${i.talla}`] || {}).cant || 0) < i.cant);
      if (falta.length) throw new Error(`Sin stock: ${falta.map(i => `${eppDe(i.eppId).nombre} (${i.talla})`).join(', ')}`);
      const ahora = new Date().toISOString();
      s.items.forEach(i => {
        db.stock[`${i.eppId}|${i.talla}`].cant -= i.cant;
        db.movimientos.push({ en: ahora, clave: `${i.eppId}|${i.talla}`, delta: -i.cant, quien, nota: s.id });
      });
      Object.assign(s, { estado: 'ENTREGADA', entregadaEn: ahora, entregadaPor: quien, recordatorios: [] });
      if (firma) {
        exigirFirma(firma);
        [s, ...pendientes.map(p => buscar(db, p))].forEach(x => firmar(x, firma, 'BODEGA'));
      }
      guardar(db);
    },

    // El colaborador firma desde su app
    async confirmar(id, empleadoId, firma) {
      exigirFirma(firma);
      const db = leer(), s = buscar(db, id);
      if (s.empleadoId !== empleadoId) throw new Error('Esta entrega no es tuya');
      exigirEstado(s, 'ENTREGADA');
      firmar(s, firma, 'APP');
      guardar(db);
    },

    // El colaborador firma en la pantalla del despachador una entrega que quedó pendiente
    async firmarEnBodega(ids, firma) {
      exigirFirma(firma);
      const db = leer();
      ids.forEach(id => { const s = buscar(db, id); exigirEstado(s, 'ENTREGADA'); firmar(s, firma, 'BODEGA'); });
      guardar(db);
    },

    // Una vez al día por entrega. Hoy solo queda anotado: el envío por WhatsApp se conecta después
    async recordar(id) {
      const db = leer(), s = buscar(db, id);
      exigirEstado(s, 'ENTREGADA');
      s.recordatorios = s.recordatorios || [];
      const hoy = new Date().toDateString();
      if (s.recordatorios.some(r => new Date(r).toDateString() === hoy)) throw new Error('Ya se recordó hoy');
      s.recordatorios.push(new Date().toISOString());
      guardar(db);
    },

    async ingresarStock(clave, cantidad, quien) {
      const n = parseInt(cantidad, 10);
      if (!Number.isInteger(n) || n <= 0) throw new Error('Indica una cantidad mayor a 0');
      const db = leer();
      if (!db.stock[clave]) throw new Error('Artículo no encontrado');
      db.stock[clave].cant += n;
      db.movimientos.push({ en: new Date().toISOString(), clave, delta: n, quien, nota: 'Ingreso' });
      guardar(db);
    },

    reiniciar() { try { localStorage.removeItem(CLAVE); } catch (e) { } },

    // Avisa cuando la otra página cambia los datos
    alCambiar(fn) { window.addEventListener('storage', e => { if (e.key === CLAVE || e.key === null) fn(); }); }
  };
})();
