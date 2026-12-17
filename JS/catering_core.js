// ============================================================
//  CONFIGURACIÓN
// ============================================================
const API_URL = 'https://script.google.com/macros/s/AKfycbxgmtQXWi-qDYyjT8kG6jsIEWZPbXXcHtLMaYqTlx2Allv7qkb9oe6ZGYt6lP6lCPZb/exec';

// Estado global
let empleados = [];
let filtroActual = 'todos';
let timeoutAutoRefresh = null;
let isRefreshing = false;
let procesandoIds = new Set();
let currentScripts = new Set(); // Para limpiar scripts antiguos
// Tiempo real: listeners de Firestore sobre los registros y consumos de hoy
let tiempoRealActivo = false;
let desuscribirTiempoReal = [];
let fechaTiempoReal = null;
let timerReintentoTiempoReal = null;
let registrosHoy = [];
let consumidosHoy = new Set();
let secuenciaRecalculo = 0;
const cacheEmpleados = new Map();
const fichasEnCamino = new Map();   // id → lectura en curso, para no pedir la misma ficha dos veces
let registrosListos = false;

// ============================================================
//  UTILIDADES
// ============================================================
function $(id) { 
    return document.getElementById(id); 
}

function mostrarToast(msg, esError = false) {
    const toast = document.createElement('div');
    toast.className = 'toast-fast' + (esError ? ' error' : '');
    toast.textContent = msg;
    document.body.appendChild(toast);
    setTimeout(() => toast.remove(), 2500);
}

function escapeHtml(str) {
    if (!str) return '';
    return String(str)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
}

function safeString(val) {
    if (val === null || val === undefined) return '';
    return String(val).trim();
}

function convertirUrlDrive(url) {
    const urlStr = safeString(url);
    if (!urlStr) return null;
    
    if (urlStr.startsWith('data:image/') || urlStr.includes('lh3.googleusercontent.com')) return urlStr;
    
    let fileId = null;
    let match = urlStr.match(/\/file\/d\/([a-zA-Z0-9_-]+)/);
    if (match) { fileId = match[1]; }
    
    if (!fileId) {
        match = urlStr.match(/[?&]id=([a-zA-Z0-9_-]+)/);
        if (match) { fileId = match[1]; }
    }
    
    if (!fileId) {
        match = urlStr.match(/\/d\/([a-zA-Z0-9_-]+)/);
        if (match) { fileId = match[1]; }
    }
    
    if (!fileId) {
        match = urlStr.match(/open\?id=([a-zA-Z0-9_-]+)/);
        if (match) { fileId = match[1]; }
    }
    
    if (fileId) {
        return `https://lh3.googleusercontent.com/d/${fileId}`;
    }
    
    return urlStr.startsWith('http') ? urlStr : null;
}

function actualizarHoraActualizacion() {
    const ahora = new Date();
    const horaStr = ahora.toLocaleTimeString('es-EC', { 
        hour: '2-digit', 
        minute: '2-digit', 
        second: '2-digit' 
    });
    const lastUpdate = $('lastUpdate');
    if (lastUpdate) {
        lastUpdate.innerHTML = `<i class="bi bi-clock"></i> ${tiempoRealActivo ? 'En vivo · ' : ''}Última actualización: ${horaStr}`;
    }
}

// ============================================================
//  JSONP REQUEST (INTERCEPTOR FIREBASE)
// ============================================================
function jsonpRequest(params) {
    if (window.USE_FIREBASE && window.FirebaseBackend) {
        return window.FirebaseBackend.procesarAccion(params);
    }
    return new Promise((resolve, reject) => {
        // Generar callback único
        const callbackName = `jsonp_${Date.now()}_${Math.random().toString(36).substr(2, 8)}`;
        let settled = false;

        const cleanup = () => {
            window[callbackName] = function() {};
            setTimeout(() => { delete window[callbackName]; }, 60000);
            const scripts = document.querySelectorAll(`script[src*="${callbackName}"]`);
            scripts.forEach(script => {
                if (script.parentNode) script.parentNode.removeChild(script);
            });
        };

        const timeoutId = setTimeout(() => {
            if (settled) return;
            settled = true;
            cleanup();
            reject(new Error('Timeout de conexión'));
        }, 20000);
        
        window[callbackName] = function(response) {
            if (settled) return;
            settled = true;
            clearTimeout(timeoutId);
            cleanup();
            resolve(response);
        };
        
        const url = new URL(API_URL);
        url.searchParams.append('callback', callbackName);
    url.searchParams.append('apiKey', 'TCONTROL_SECURE_2026_XYZ');

        // Inyectar credenciales de sesión si existen
        const session = localStorage.getItem('CATERING_SESSION') || localStorage.getItem('SUPERVISOR_SESSION');
        if (session) {
            const data = JSON.parse(session);
            url.searchParams.append('empleadoId', data.id);
            url.searchParams.append('deviceToken', data.token);
        }
        
        Object.keys(params).forEach(key => {
            const value = params[key];
            if (value !== undefined && value !== null) {
                if (key === 'empleadoId' || key === 'deviceToken') return;
                url.searchParams.append(key, safeString(value));
            }
        });
        
        // Crear y agregar script
        const script = document.createElement('script');
        script.src = url.toString();
        script.onerror = () => {
            if (settled) return;
            settled = true;
            clearTimeout(timeoutId);
            cleanup();
            reject(new Error('Error de red'));
        };
        
        document.head.appendChild(script);
        
        // Auto-limpiar después de 5 segundos (por si acaso)
        setTimeout(() => {
            if (window[callbackName]) {
                cleanup();
                reject(new Error('Timeout en respuesta'));
            }
        }, 21000);
    });
}

// ============================================================
//  API CALLS CON REINTENTOS
// ============================================================
async function callWithRetry(action, params = {}, maxRetries = 2) {
    for (let i = 0; i <= maxRetries; i++) {
        try {
            const fullParams = { accion: action, ...params };
            const result = await jsonpRequest(fullParams);
            return result;
        } catch (error) {
            console.warn(`Intento ${i + 1}/${maxRetries + 1} falló para ${action}:`, error.message);
            if (i === maxRetries) throw error;
            // Esperar antes de reintentar (backoff)
            await new Promise(resolve => setTimeout(resolve, 1000 * (i + 1)));
        }
    }
}

async function cargarListaCatering() {
    console.log('📡 Cargando lista de catering...');
    return await callWithRetry('obtenerListaCatering');
}

async function marcarConsumido(empleadoId, empleadoNombre) {
    console.log(`📡 Marcando consumo para ${empleadoId}...`);
    return await callWithRetry('marcarAlmuerzoConsumido', {
        empleadoId: safeString(empleadoId),
        nombre: safeString(empleadoNombre)
    });
}

// ============================================================
//  CARGA DE DATOS
// ============================================================
async function cargarDatos() {
    if (isRefreshing) {
        console.log('⏳ Ya hay una carga en progreso');
        return;
    }
    
    isRefreshing = true;
    const btn = document.querySelector('.refresh-btn');
    if (btn) btn.classList.add('loading');
    
    try {
        const res = await cargarListaCatering();
        
        if (btn) btn.classList.remove('loading');
        isRefreshing = false;
        
        if (res && res.error) {
            console.error('Error del servidor:', res.error);
            if (!empleados.length) {
                mostrarToast('Error: ' + safeString(res.error), true);
            }
            return;
        }
        
        if (res && Array.isArray(res.empleados)) {
            empleados = res.empleados;
            console.log(`✅ ${empleados.length} empleados cargados`);
            actualizarStats();
            filtrarLista();
            actualizarHoraActualizacion();
        } else {
            console.warn('Respuesta inválida:', res);
        }
    } catch (err) {
        if (btn) btn.classList.remove('loading');
        isRefreshing = false;
        console.error('Error en cargarDatos:', err);
        
        if (!empleados.length) {
            mostrarToast('Error de conexión', true);
            const container = $('employeeList');
            if (container) {
                container.innerHTML = `
                    <div class="empty-state">
                        <i class="bi bi-wifi-off"></i>
                        <p>Error de conexión</p>
                        <small>Verifica tu conexión a internet</small>
                        <br><br>
                        <button onclick="window.manualRefresh()" class="btn btn-sm btn-danger">Reintentar</button>
                    </div>
                `;
            }
        }
    }
}

// Un invitado puede valer por varios almuerzos
function totalAlmuerzos(lista) {
    return lista.reduce((n, e) => n + (e.cantidad || 1), 0);
}

function actualizarStats() {
    const total = empleados.length;
    const consumidos = empleados.filter(e => e.consumido === true).length;
    const pendientes = total - consumidos;

    if ($('totalCount')) $('totalCount').textContent = total;
    if ($('pendingCount')) $('pendingCount').textContent = pendientes;
    if ($('consumedCount')) $('consumedCount').textContent = consumidos;
    if ($('tabPendientes')) $('tabPendientes').textContent = pendientes;

    const invitados = listaInvitadosHoy();
    const nInv = totalAlmuerzos(invitados);
    const entregadosInv = totalAlmuerzos(invitados.filter(e => e.consumido));
    if ($('tabNumInvitados')) $('tabNumInvitados').textContent = nInv - entregadosInv;
    if ($('totalServir')) $('totalServir').innerHTML = `Total a servir hoy: <b>${total + nInv}</b><small>Personal ${total} · Invitados ${nInv}</small>`;
    if ($('totalInvitados') && ultimaCargaInvitadosOk) $('totalInvitados').innerHTML = `<b>${nInv}</b> almuerzos de invitados<small>Entregados ${entregadosInv} · Pendientes ${nInv - entregadosInv}</small>`;
}

// ============================================================
//  FILTRADO Y RENDERIZADO
// ============================================================
function filtrarPor(tipo) {
    filtroActual = tipo;
    
    document.querySelectorAll('.stat-btn').forEach(btn => {
        btn.classList.remove('active');
    });
    
    if (tipo === 'todos') document.querySelector('.stat-btn.total').classList.add('active');
    if (tipo === 'pendientes') document.querySelector('.stat-btn.pending').classList.add('active');
    if (tipo === 'consumidos') document.querySelector('.stat-btn.consumed').classList.add('active');
    
    localStorage.setItem('catering_filtro', tipo);
    filtrarLista();
}

function filtrarLista() {
    const searchTerm = (safeString($('searchInput')?.value || '')).toLowerCase();
    
    let filtrados = [...empleados];
    
    if (searchTerm) {
        filtrados = filtrados.filter(emp => 
            safeString(emp.nombre).toLowerCase().includes(searchTerm) || 
            safeString(emp.id).toLowerCase().includes(searchTerm)
        );
    }
    
    if (filtroActual === 'pendientes') {
        filtrados = filtrados.filter(emp => emp.consumido === false);
    } else if (filtroActual === 'consumidos') {
        filtrados = filtrados.filter(emp => emp.consumido === true);
    }
    
    renderizarLista(filtrados);
    const invitados = listaInvitadosHoy();
    renderizarLista(invitados, 'listaInvitados', ultimaCargaInvitadosOk ? 'Hoy no hay invitados' : 'Cargando invitados…');
}

function renderizarLista(lista, contenedor = 'employeeList', vacio = '') {
    const container = $(contenedor);
    if (!container) return;
    
    if (!lista || lista.length === 0) {
        let mensaje = '';
        if (vacio) {
            container.innerHTML = `<div class="empty-state"><i class="bi bi-person-plus"></i><p>${vacio}</p></div>`;
            return;
        }
        if (filtroActual === 'pendientes') mensaje = '✅ No hay almuerzos pendientes';
        else if (filtroActual === 'consumidos') mensaje = '📋 Todavía no hay almuerzos entregados';
        else mensaje = '🍽️ No hay empleados que almuerzan en planta hoy';
        
        container.innerHTML = `
            <div class="empty-state">
                <i class="bi bi-egg-fried"></i>
                <p>${mensaje}</p>
                <small>Actualiza la lista si crees que debería haber empleados</small>
            </div>
        `;
        return;
    }
    
    container.innerHTML = lista.map(emp => {
        const fotoUrl = convertirUrlDrive(emp.foto_url);
        const tieneFoto = fotoUrl && fotoUrl.trim() !== '';
        const inicial = (safeString(emp.nombre).charAt(0) || '?').toUpperCase();
        const consumido = emp.consumido === true;
        const procesando = procesandoIds.has(safeString(emp.id));
        const id = escapeHtml(safeString(emp.id));
        const nombre = escapeHtml(safeString(emp.nombre));
        const area = escapeHtml(safeString(emp.area || 'Sin área'));
        const invitado = emp.invitado === true;
        let hora = safeString(emp.hora_entrada || '--:--');
        
        // Limpiar formato de hora si es necesario
        if (hora.includes('Dec 30 1899')) {
            const match = hora.match(/(\d{2}:\d{2})/);
            if (match) hora = match[1];
            else hora = '--:--';
        }
        
        return `
            <div class="employee-card ${consumido ? 'consumed' : ''} ${procesando ? 'processing' : ''}" 
                 data-id="${id}"
                 data-nombre="${nombre}"
                 onclick="${consumido || procesando ? '' : `registrarConsumo('${id.replace(/'/g, "\\'")}', '${nombre.replace(/'/g, "\\'")}')`}">
                ${tieneFoto ? 
                    `<img class="emp-photo" loading="lazy" decoding="async" src="${escapeHtml(fotoUrl)}" alt="${nombre}" 
                          onerror="this.style.display='none';this.nextElementSibling.style.display='flex'">
                     <div class="emp-photo-placeholder" style="display:none">${inicial}</div>` : 
                    `<div class="emp-photo-placeholder">${inicial}</div>`
                }
                <div class="emp-info">
                    <div class="emp-name">${nombre}</div>
                    <div class="emp-meta">
                        ${invitado ? `
                        <span class="emp-invitado">Invitado${emp.cantidad > 1 ? ' · ' + emp.cantidad + ' almuerzos' : ''}</span>
                        ${emp.area ? `<span><i class="bi bi-building"></i> ${area}</span>` : ''}
                        ${emp.anfitrion ? `<span><i class="bi bi-person"></i> Invita ${escapeHtml(emp.anfitrion)}</span>` : ''}` : `
                        <span><i class="bi bi-person-badge"></i> ${id}</span>
                        <span><i class="bi bi-building"></i> ${area}</span>
                        <span><i class="bi bi-clock"></i> ${hora}</span>`}
                    </div>
                </div>
                <div class="emp-status ${consumido ? 'status-consumed' : 'status-pending'}">
                    ${consumido ? '<i class="bi bi-check-circle-fill"></i> Entregado' : '<i class="bi bi-egg-fried"></i> Entregar'}
                </div>
            </div>
        `;
    }).join('');
}

// ============================================================
//  REGISTRAR CONSUMO
// ============================================================
async function registrarConsumo(id, nombre) {
    if (procesandoIds.has(id)) return;
    
    const persona = listaDelDia().find(e => safeString(e.id) === id);
    if (!persona || persona.consumido === true) return;
    
    procesandoIds.add(id);
    const estadoAnterior = persona.consumido;
    
    // Actualizar UI optimistamente
    persona.consumido = true;
    if (persona.invitado) entregasInvitados.add(id);
    actualizarStats();
    filtrarLista();
    mostrarToast(`✓ ${nombre} - Almuerzo entregado`);
    
    try {
        const res = await marcarConsumido(id, nombre);
        
        if (res && res.error) {
            persona.consumido = estadoAnterior;
            if (persona.invitado) entregasInvitados.delete(id);
            actualizarStats();
            filtrarLista();
            mostrarToast('Error: ' + safeString(res.error), true);
        } else {
            console.log(`✅ Consumo registrado: ${nombre}`);
            // Recargar datos después de 1 segundo
            if (!tiempoRealActivo) setTimeout(() => cargarDatos(), 1000);
        }
    } catch (err) {
        persona.consumido = estadoAnterior;
            if (persona.invitado) entregasInvitados.delete(id);
        actualizarStats();
        filtrarLista();
        mostrarToast('Error: ' + safeString(err.message), true);
    } finally {
        procesandoIds.delete(id);
    }
}

// ============================================================
//  RECARGA AUTOMÁTICA
// ============================================================
// ============================================================
//  TIEMPO REAL (listeners de Firestore)
// ============================================================
// La lista se actualiza sola cuando cambia un registro de hoy o se marca un consumo,
// sin esperar al sondeo. Si el listener falla (sin sesión, sin red), vuelve a la
// recarga por lista y reintenta la conexión cada 5 s.
function hoyCatering() {
    return window.FirebaseBackend ? window.FirebaseBackend._hoyStr() : null;
}

function detenerTiempoReal() {
    clearTimeout(timerReintentoTiempoReal);
    desuscribirTiempoReal.forEach(f => { try { f(); } catch (e) { /* ya cerrado */ } });
    desuscribirTiempoReal = [];
    tiempoRealActivo = false;
}

function iniciarTiempoReal() {
    if (!window.db || !window.FirebaseBackend) return false;
    detenerTiempoReal();
    const hoyStr = hoyCatering();
    fechaTiempoReal = hoyStr;
    tiempoRealActivo = true;
    registrosListos = false;
    cargarFichasGuardadas(hoyStr);

    const fallo = (err) => {
        if (!tiempoRealActivo) return; // el primer error ya cortó ambos listeners
        console.warn('[CATERING] Tiempo real no disponible, reintento en 5 s:', err && err.message ? err.message : err);
        detenerTiempoReal();
        cargarDatos();
        timerReintentoTiempoReal = setTimeout(asegurarTiempoReal, 5000);
    };

    desuscribirTiempoReal.push(window.db.collection('registros')
        .where('fecha', '==', hoyStr)
        .where('tipo', 'in', ['ENTRADA', 'SOLO_ALMUERZO'])
        .onSnapshot(snap => {
            registrosHoy = snap.docs.map(d => d.data());
            registrosListos = true;
            recalcularEnVivo();
        }, fallo));

    desuscribirTiempoReal.push(window.db.collection('consumo_almuerzos')
        .where('fecha', '==', hoyStr)
        .onSnapshot(snap => {
            consumidosHoy = new Set(snap.docs.map(d => d.data().empleadoId));
            horasConsumo.clear();
            snap.docs.forEach(d => horasConsumo.set(d.data().empleadoId, d.data().hora || 'SI'));
            entregasInvitados.clear();
            recalcularEnVivo();
        }, fallo));
    return true;
}

// Conecta el tiempo real si no está activo o si cambió el día
function asegurarTiempoReal() {
    if (tiempoRealActivo && fechaTiempoReal === hoyCatering()) return;
    if (!iniciarTiempoReal()) cargarDatos();
}

// Fichas ya leídas hoy en este equipo: la lista abre completa sin volver a descargar las fotos
function cargarFichasGuardadas(hoyStr) {
    try {
        const g = JSON.parse(localStorage.getItem('catering_fichas') || 'null');
        if (g && g.fecha === hoyStr) {
            Object.entries(g.fichas).forEach(([id, f]) => cacheEmpleados.set(id, f));
        } else {
            cacheEmpleados.clear();
        }
    } catch (e) { /* caché dañada: se vuelve a leer */ }
}

function guardarFichas() {
    try {
        const fichas = {};
        cacheEmpleados.forEach((f, id) => { if (f) fichas[id] = f; });
        localStorage.setItem('catering_fichas', JSON.stringify({ fecha: fechaTiempoReal, fichas }));
    } catch (e) { /* sin espacio: solo queda en memoria */ }
}

// Lee las fichas en grupos de 30 (límite de Firestore) en vez de una por persona
function leerFichas(ids) {
    const nuevas = ids.filter(id => !fichasEnCamino.has(id));
    for (let i = 0; i < nuevas.length; i += 30) {
        const grupo = nuevas.slice(i, i + 30);
        const lectura = window.db.collection('empleados')
            .where(window.firebase.firestore.FieldPath.documentId(), 'in', grupo)
            .get()
            .then(snap => {
                const halladas = new Map(snap.docs.map(d => [d.id, d.data()]));
                grupo.forEach(id => {
                    const f = halladas.get(id);
                    cacheEmpleados.set(id, f ? { nombre: f.nombre, area: f.area, foto_url: f.foto_url } : null);
                });
            })
            .catch(e => console.warn('[CATERING] No se pudieron leer las fichas:', e.message))
            .finally(() => grupo.forEach(id => fichasEnCamino.delete(id)));
        grupo.forEach(id => fichasEnCamino.set(id, lectura));
    }
    return Promise.all(ids.map(id => fichasEnCamino.get(id)));
}

// Arma la lista del día a partir de los listeners (mismo criterio que obtenerListaCatering)
async function recalcularEnVivo() {
    if (!registrosListos) return;
    const seq = ++secuenciaRecalculo;
    const seleccion = registrosHoy.filter(r => {
        const v = String(r.almuerzo || '').toUpperCase().trim();
        return v === 'SI' || v === 'SÍ';
    });

    const pintar = () => {
        const lista = [];
        for (const r of seleccion) {
            const emp = cacheEmpleados.get(String(r.empleadoId));
            if (emp === null) continue;   // sin ficha
            if (safeString(emp && emp.area).toUpperCase() === 'PRUEBAS') continue;   // fichas de prueba
            lista.push({
                id: r.empleadoId,
                nombre: (emp && emp.nombre) || r.nombre,
                area: emp ? emp.area : '…',
                foto_url: emp ? emp.foto_url : '',
                hora_entrada: r.hora,
                consumido: consumidosHoy.has(r.empleadoId)
            });
        }
        empleados = lista;
        actualizarStats();
        filtrarLista();
        actualizarHoraActualizacion();
    };

    // Primero con el nombre de la marcación; áreas y fotos llegan después
    pintar();
    const faltan = [...new Set(seleccion.map(r => String(r.empleadoId)))].filter(id => !cacheEmpleados.has(id));
    if (!faltan.length) return;
    await leerFichas(faltan);
    guardarFichas();
    if (seq === secuenciaRecalculo) pintar();
}

// ============================================================
//  INVITADOS Y EXPORTACIÓN (catering_reporte.gs)
// ============================================================
// Las solicitudes de invitados no se leen desde el navegador (llevan teléfonos): las entrega el servidor
let invitadosHoy = [];
const entregasInvitados = new Set();   // marcadas en este equipo y aún sin volver del servidor
let ultimaCargaInvitadosOk = false;
const horasConsumo = new Map();   // id → hora de entrega de hoy

function listaInvitadosHoy() {
    return invitadosHoy.map(i => ({
        id: i.id, nombre: i.n, area: i.a, anfitrion: i.an, cantidad: i.c, invitado: true,
        consumido: !!i.e || consumidosHoy.has(i.id) || entregasInvitados.has(i.id)
    }));
}

function listaDelDia() {
    return empleados.concat(listaInvitadosHoy());
}

async function pedirReporteAlmuerzos(desde, hasta) {
    const usuario = window.firebase && window.firebase.auth().currentUser;
    if (!usuario) return { ok: false, sinSesion: true, error: 'Sal y vuelve a entrar para ver esta información.' };
    const res = await window.FirebaseBackend._post({ accion: 'reporteAlmuerzos', idToken: await usuario.getIdToken(), desde, hasta });
    return res || { ok: false, error: 'Sin respuesta del servidor.' };
}

async function cargarInvitados() {
    const hoy = hoyCatering();
    if (!hoy) return;
    const aviso = $('avisoInvitados');
    try {
        const res = await pedirReporteAlmuerzos(hoy, hoy);
        if (!res.ok) throw new Error(res.error || 'sin respuesta');
        invitadosHoy = res.filas.filter(f => f.t === 'Invitado');
        ultimaCargaInvitadosOk = true;
        aviso.classList.add('hidden');
        actualizarStats();
        filtrarLista();
    } catch (e) {
        console.warn('[CATERING] No se pudieron cargar los invitados:', e.message);
        aviso.textContent = 'No se pudieron cargar los invitados. ' + e.message;
        aviso.classList.remove('hidden');
    }
}

let libreriaExcel = null;
function cargarExcel() {
    if (window.XLSX) return Promise.resolve();
    if (!libreriaExcel) {
        libreriaExcel = new Promise((ok, mal) => {
            const s = document.createElement('script');
            s.src = 'https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js';
            s.onload = ok;
            s.onerror = () => { libreriaExcel = null; s.remove(); mal(new Error('Sin conexión.')); };
            document.head.appendChild(s);
        });
    }
    return libreriaExcel;
}

// Arma las dos hojas del Excel: resumen por día y detalle
function hojasExcel(filas) {
    const dias = new Map();
    const detalle = filas.map(f => {
        const fecha = f.f.split('-').reverse().join('/');
        const d = dias.get(fecha) || { Fecha: fecha, Personal: 0, 'Servicios externos': 0, Invitados: 0, Total: 0, Entregados: 0 };
        d[f.t === 'Invitado' ? 'Invitados' : f.t] += f.c;
        d.Total += f.c;
        if (f.e) d.Entregados += f.c;
        dias.set(fecha, d);
        return {
            Fecha: fecha, Tipo: f.t, Nombre: f.n, 'Área o empresa': f.a, 'Invita': f.an,
            Almuerzos: f.c, Entregado: f.e ? 'SÍ' : 'NO', 'Hora de entrega': f.e && f.e !== 'SI' ? f.e : ''
        };
    });
    const resumen = [...dias.values()];
    if (resumen.length > 1) {
        const total = { Fecha: 'TOTAL' };
        ['Personal', 'Servicios externos', 'Invitados', 'Total', 'Entregados']
            .forEach(k => { total[k] = resumen.reduce((n, d) => n + d[k], 0); });
        resumen.push(total);
    }
    return { resumen, detalle };
}

// Escribe el Excel (hojas Resumen y Detalle)
async function guardarExcel(filas, nombre) {
    await cargarExcel();
    const hojas = hojasExcel(filas);
    const libro = window.XLSX.utils.book_new();
    [['Resumen', hojas.resumen, [12, 10, 18, 10, 8, 11]], ['Detalle', hojas.detalle, [12, 18, 36, 24, 28, 11, 10, 15]]]
        .forEach(([titulo, datos, anchos]) => {
            const h = window.XLSX.utils.json_to_sheet(datos);
            h['!cols'] = anchos.map(wch => ({ wch }));
            window.XLSX.utils.book_append_sheet(libro, h, titulo);
        });
    window.XLSX.writeFile(libro, nombre + '.xlsx');
    mostrarToast('Excel descargado');
}

// Lo que se ve hoy en Almuerzos o en Invitados (no necesita volver a consultar)
function filasDeHoy(cual) {
    const f = hoyCatering();
    if (cual === 'invitados') {
        return invitadosHoy.map(i => ({ f, t: 'Invitado', n: i.n, a: i.a, an: i.an, c: i.c,
            e: i.e || horasConsumo.get(i.id) || (entregasInvitados.has(i.id) ? 'SI' : '') }));
    }
    return empleados.map(e => ({ f, t: 'Personal', n: e.nombre, a: e.area || '', an: '', c: 1,
        e: e.consumido ? (horasConsumo.get(e.id) || 'SI') : '' }))
        .sort((x, y) => String(x.n).localeCompare(String(y.n)));
}

async function exportarHoy(cual) {
    const filas = filasDeHoy(cual);
    if (!filas.length) return mostrarToast(cual === 'invitados' ? 'Hoy no hay invitados' : 'Hoy no hay almuerzos', true);
    try {
        await guardarExcel(filas, (cual === 'invitados' ? 'Invitados_' : 'Almuerzos_') + hoyCatering());
    } catch (e) {
        mostrarToast('No se pudo exportar. ' + e.message, true);
    }
}

// ---------------------------------------------------------------- módulo Reportes
let periodoReporte = 'dia';
let reporteActual = null;   // { filas, nombre }
let secuenciaReporte = 0;

function verPeriodo(cual) {
    periodoReporte = cual;
    $('verDia').classList.toggle('activa', cual === 'dia');
    $('verMes').classList.toggle('activa', cual === 'mes');
    $('diaReporte').classList.toggle('hidden', cual !== 'dia');
    $('mesExport').classList.toggle('hidden', cual !== 'mes');
    cargarReporte();
}

function rangoReporte() {
    const hoy = hoyCatering();
    if (periodoReporte === 'dia') {
        const d = $('diaReporte').value || hoy;
        return { desde: d, hasta: d, nombre: 'Almuerzos_' + d };
    }
    const mes = $('mesExport').value || hoy.slice(0, 7);
    const [a, m] = mes.split('-').map(Number);
    const fin = mes + '-' + String(new Date(a, m, 0).getDate()).padStart(2, '0');
    return { desde: mes + '-01', hasta: fin > hoy ? hoy : fin, nombre: 'Almuerzos_' + mes };
}

async function cargarReporte() {
    const caja = $('reporteContenido');
    const seq = ++secuenciaReporte;
    const aviso = texto => { caja.innerHTML = `<div class="empty-state"><i class="bi bi-file-earmark-bar-graph"></i><p>${escapeHtml(texto)}</p></div>`; };
    reporteActual = null;
    $('btnExportarReporte').disabled = true;
    const hoy = hoyCatering();
    if (!hoy) return;
    const r = rangoReporte();
    if (r.desde > hoy) return aviso('Esa fecha todavía no llega.');
    aviso('Cargando…');
    try {
        const res = await pedirReporteAlmuerzos(r.desde, r.hasta);
        if (seq !== secuenciaReporte) return;   // ya se pidió otra fecha
        if (!res.ok) throw new Error(res.error || 'Sin respuesta del servidor.');
        if (!res.filas.length) return aviso('No hay almuerzos en esas fechas.');
        reporteActual = { filas: res.filas, nombre: r.nombre };
        caja.innerHTML = htmlReporte(res.filas);
        $('btnExportarReporte').disabled = false;
    } catch (e) {
        if (seq !== secuenciaReporte) return;
        aviso('No se pudo cargar. ' + e.message);
        caja.insertAdjacentHTML('beforeend', '<button type="button" class="btn-exportar reintentar" onclick="cargarReporte()">Reintentar</button>');
    }
}

// Totales arriba y, debajo, un bloque por día que se abre para ver las personas
function htmlReporte(filas) {
    const dias = hojasExcel(filas).resumen.filter(d => d.Fecha !== 'TOTAL');
    const suma = k => dias.reduce((n, d) => n + d[k], 0);
    const caja = (titulo, valor) => `<div><b>${valor}</b><span>${titulo}</span></div>`;
    const totales = `<div class="totales">${caja('Total', suma('Total'))}${caja('Personal', suma('Personal'))}${caja('Externos', suma('Servicios externos'))}${caja('Invitados', suma('Invitados'))}${caja('Entregados', suma('Entregados'))}</div>`;
    const bloques = dias.map(d => {
        const personas = filas.filter(f => f.f.split('-').reverse().join('/') === d.Fecha).map(f => `
            <li><div><b>${escapeHtml(f.n)}</b><small>${escapeHtml([f.t, f.a, f.an ? 'Invita ' + f.an : ''].filter(Boolean).join(' · '))}</small></div>
                <span class="${f.e ? 'si' : ''}">${f.c > 1 ? f.c + ' · ' : ''}${f.e ? 'Entregado' : 'Sin marcar'}</span></li>`).join('');
        return `<details${dias.length === 1 ? ' open' : ''}><summary><b>${d.Fecha}</b><span>${d.Total} almuerzos</span></summary><ul>${personas}</ul></details>`;
    }).reverse().join('');
    return totales + bloques;
}

async function exportarReporte() {
    if (!reporteActual) return;
    try {
        await guardarExcel(reporteActual.filas, reporteActual.nombre);
    } catch (e) {
        mostrarToast('No se pudo exportar. ' + e.message, true);
    }
}

function iniciarRecargaAutomatica() {
    if (timeoutAutoRefresh) clearInterval(timeoutAutoRefresh);
    // Respaldo cada 45 segundos: reconecta el tiempo real si se cayó o cambió el día
    timeoutAutoRefresh = setInterval(() => {
        if (document.visibilityState !== 'visible') return;
        asegurarTiempoReal();
        if ($('login-catering').classList.contains('hidden')) cargarInvitados();
    }, 45000);
}

// Cambia entre las pestañas Menú y Almuerzos y recuerda la última usada
const MODULOS = { menu: ['tabMenu', 'panelMenu'], almuerzos: ['tabAlmuerzos', 'panelAlmuerzos'],
    invitados: ['tabInvitados', 'panelInvitados'], reportes: ['tabReportes', 'panelReportes'] };

function verPestana(nombre) {
    if (!MODULOS[nombre]) nombre = 'menu';
    Object.entries(MODULOS).forEach(([clave, [tab, panel]]) => {
        const activa = clave === nombre;
        $(panel).classList.toggle('hidden', !activa);
        $(tab).classList.toggle('activa', activa);
        $(tab).setAttribute('aria-selected', String(activa));
    });
    localStorage.setItem('catering_pestana', nombre);
    if (nombre === 'reportes' && !reporteActual) cargarReporte();
}

function restaurarPreferencias() {
    const modulo = localStorage.getItem('catering_pestana');
    if (modulo && modulo !== 'reportes') verPestana(modulo);
    const filtroGuardado = localStorage.getItem('catering_filtro');
    if (filtroGuardado && ['todos', 'pendientes', 'consumidos'].includes(filtroGuardado)) {
        filtroActual = filtroGuardado;
        const btns = document.querySelectorAll('.stat-btn');
        btns.forEach(btn => btn.classList.remove('active'));
        if (filtroActual === 'todos' && btns[0]) btns[0].classList.add('active');
        if (filtroActual === 'pendientes' && btns[1]) btns[1].classList.add('active');
        if (filtroActual === 'consumidos' && btns[2]) btns[2].classList.add('active');
    }
}

// Función global para refresh manual
window.manualRefresh = function() {
    console.log('🔄 Refresh manual solicitado');
    cargarDatos();
    cargarInvitados();
};

// ============================================================
//  GESTIÓN DE SESIÓN
// ============================================================
async function intentarLoginCatering() {
    const id = $('supId').value.trim();
    const pin = $('supPin').value.trim();
    
    if (!id || !pin) {
        mostrarError('Ingrese ID y contraseña');
        return;
    }
    
    $('login-error').classList.add('hidden');
    const loading = document.querySelector('.btn-login');
    loading.disabled = true;
    loading.textContent = 'Verificando...';
    
    try {
        const deviceToken = generarDeviceToken();
        const passHash = typeof hashPassword === 'function' ? await hashPassword(pin) : pin;
        let res = await jsonpRequest({ accion: 'verificarPIN', pin: passHash, deviceToken: deviceToken, empleadoId: id });
        
        if ((!res || !res.valido) && (!res?.error || res?.error === "Contraseña incorrecta")) {
            const resPlain = await jsonpRequest({ accion: 'verificarPIN', pin: pin, deviceToken: deviceToken, empleadoId: id });
            if (resPlain && resPlain.valido) {
                res = resPlain;
            }
        }
        
        if (res && res.error) {
            mostrarError(res.error);
        } else if (res && res.valido) {
            if (res.empleado.esSupervisor) {
                if (window.SesionFirebase) window.SesionFirebase.abrir(res.empleado.id, passHash);   // seguridad etapa 1
                const sessionData = { id: res.empleado.id, token: deviceToken, timestamp: new Date().getTime() };
                localStorage.setItem('CATERING_SESSION', JSON.stringify(sessionData));
                $('login-catering').classList.add('hidden');
                asegurarTiempoReal();
                revisarPermisoMenu();
                setTimeout(cargarInvitados, 3000);   // la sesión de Firebase tarda en abrirse
            } else {
                mostrarError('Rango insuficiente.');
            }
        } else {
            mostrarError('Contraseña incorrecta.');
        }
    } catch(e) {
        mostrarError('Error de conexión');
    } finally {
        loading.disabled = false;
        loading.textContent = 'Ingresar';
    }
}

function mostrarError(msg) {
    const el = $('login-error');
    el.textContent = msg;
    el.classList.remove('hidden');
}

function generarDeviceToken() {
    let token = localStorage.getItem('DEVICE_TOKEN_CATERING');
    if (!token) {
        token = 'CAT_' + Math.random().toString(36).substr(2, 9).toUpperCase();
        localStorage.setItem('DEVICE_TOKEN_CATERING', token);
    }
    return token;
}

function verificarEstadoSesion() {
    const session = localStorage.getItem('CATERING_SESSION') || localStorage.getItem('SUPERVISOR_SESSION') || localStorage.getItem('CATERING_EXTERNO');
    if (session) {
        $('login-catering').classList.add('hidden');
        asegurarTiempoReal();
        revisarPermisoMenu();
        // Firebase recupera la sesión un instante después de abrir la página
        if (window.firebase && window.firebase.auth) window.firebase.auth().onAuthStateChanged(u => { if (u) cargarInvitados(); });
    } else {
        $('login-catering').classList.remove('hidden');
    }
}

document.addEventListener('DOMContentLoaded', () => {
    console.log('🚀 App de Catering v2.0 iniciada');
    restaurarPreferencias();
    $('mesExport').value = new Date().toLocaleDateString('en-CA').slice(0, 7);
    $('mesExport').max = $('mesExport').value;
    $('diaReporte').value = $('diaReporte').max = new Date().toLocaleDateString('en-CA');
    iniciarMenuEnVivo();
    verificarEstadoSesion();
    iniciarRecargaAutomatica();
    setTimeout(verificarActualizacionRemotaCatering, 3000);
    setInterval(verificarActualizacionRemotaCatering, 15 * 60 * 1000);
    
    document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') {
            console.log('👁️ App visible - revisando tiempo real');
            asegurarTiempoReal();
        }
    });
});

// ============================================================
//  MENÚ DE LA SEMANA (informativo; el rol catering lo registra)
// ============================================================
// Mismo documento que usa la app y el panel: configuracion/menu_semanal (días lunes…domingo).
const DIAS_MENU = [
    { key: 'lunes', label: 'Lunes' }, { key: 'martes', label: 'Martes' },
    { key: 'miercoles', label: 'Miércoles' }, { key: 'jueves', label: 'Jueves' },
    { key: 'viernes', label: 'Viernes' }, { key: 'sabado', label: 'Sábado' },
    { key: 'domingo', label: 'Domingo' }
];
const CAMPOS_MENU = [
    { key: 'sopa', label: 'Sopa' }, { key: 'plato', label: 'Plato fuerte' }, { key: 'jugo', label: 'Bebida' }
];
const ROLES_EDITAN_MENU = ['catering', 'master', 'admin', 'supervisor'];
let menuActual = null;
let desuscribirMenu = null;
let timerMenu = null;

function menuVacio() {
    const m = {};
    DIAS_MENU.forEach(d => { m[d.key] = { sopa: '', plato: '', jugo: '' }; });
    return m;
}

function normalizarMenu(data) {
    const m = menuVacio();
    if (data && typeof data === 'object') {
        DIAS_MENU.forEach(d => {
            const x = data[d.key] || {};
            m[d.key] = { sopa: safeString(x.sopa), plato: safeString(x.plato), jugo: safeString(x.jugo) };
        });
    }
    return m;
}

function diaKeyHoy() {
    return ['domingo', 'lunes', 'martes', 'miercoles', 'jueves', 'viernes', 'sabado'][new Date().getDay()];
}

// DD/MM/YYYY del día de esta semana (para el histórico, igual que el panel)
function fechaDiaSemana(diaKey) {
    const ahora = new Date();
    const idx = ['domingo', 'lunes', 'martes', 'miercoles', 'jueves', 'viernes', 'sabado'].indexOf(diaKey);
    const f = new Date(ahora);
    f.setDate(ahora.getDate() + (idx - ahora.getDay()));
    return `${String(f.getDate()).padStart(2, '0')}/${String(f.getMonth() + 1).padStart(2, '0')}/${f.getFullYear()}`;
}

function textoMenuDia(m) {
    return CAMPOS_MENU.filter(c => m[c.key]).map(c => `<b>${c.label}:</b> ${escapeHtml(m[c.key])}`).join(' · ');
}

function renderMenu(data) {
    menuActual = normalizarMenu(data);
    const hoy = diaKeyHoy();
    const dHoy = DIAS_MENU.find(d => d.key === hoy);
    const mHoy = menuActual[hoy];
    const tieneHoy = CAMPOS_MENU.some(c => mHoy[c.key]);

    $('menuHoy').innerHTML = `<div class="menu-titulo"><i class="bi bi-egg-fried"></i> Menú de hoy · ${dHoy.label}</div>` +
        (tieneHoy ? `<div class="menu-linea">${textoMenuDia(mHoy)}</div>`
                  : `<div class="menu-vacio">Aún no se registró el menú de hoy</div>`);

    // Una tarjeta por día; sábado y domingo solo si tienen menú
    $('menuSemana').innerHTML = DIAS_MENU
        .filter(d => !['sabado', 'domingo'].includes(d.key) || CAMPOS_MENU.some(c => menuActual[d.key][c.key]))
        .map(d => {
            const m = menuActual[d.key];
            const platos = CAMPOS_MENU.filter(c => m[c.key])
                .map(c => `<div class="dia-linea"><span>${c.label}</span><b>${escapeHtml(m[c.key])}</b></div>`).join('');
            return `<article class="menu-dia${d.key === hoy ? ' hoy' : ''}">
                <h3>${d.label}${d.key === hoy ? ' <em>Hoy</em>' : ''}</h3>
                ${platos || '<div class="menu-vacio">Sin registrar</div>'}
            </article>`;
        }).join('');
}

// Escucha el menú en vivo; si falla, reintenta y muestra el último dato conocido
function iniciarMenuEnVivo() {
    if (desuscribirMenu || !window.db) return;
    desuscribirMenu = window.db.collection('configuracion').doc('menu_semanal').onSnapshot(doc => {
        renderMenu(doc.exists ? doc.data() : null);
    }, err => {
        console.warn('[CATERING] Menú en vivo no disponible, reintento en 10 s:', err && err.message ? err.message : err);
        try { desuscribirMenu(); } catch (e) { /* ya cerrado */ }
        desuscribirMenu = null;
        clearTimeout(timerMenu);
        timerMenu = setTimeout(iniciarMenuEnVivo, 10000);
    });
}

// Muestra el botón de registrar solo a quien puede escribir el menú (rol del token de Firebase)
async function revisarPermisoMenu() {
    try {
        const est = window.SesionFirebase ? await window.SesionFirebase.estado() : null;
        const puede = !!est && ROLES_EDITAN_MENU.includes(est.rol);
        $('btnEditarMenu').classList.toggle('hidden', !puede);
    } catch (e) {
        $('btnEditarMenu').classList.add('hidden');
    }
}

function abrirEditorMenu() {
    const actual = menuActual || menuVacio();
    $('menuEditorDias').innerHTML = DIAS_MENU.map(d => `
        <div class="menu-dia-edit">
            <div class="menu-dia-nombre">${d.label}</div>
            ${CAMPOS_MENU.map(c => `
                <label><span>${c.label}</span>
                <input type="text" maxlength="120" data-dia="${d.key}" data-campo="${c.key}" value="${escapeHtml(actual[d.key][c.key])}"></label>`).join('')}
        </div>`).join('');
    $('menuAviso').textContent = '';
    $('menuEditor').classList.remove('hidden');
    $('btnEditarMenu').classList.add('hidden');
}

function cerrarEditorMenu() {
    $('menuEditor').classList.add('hidden');
    $('btnEditarMenu').classList.remove('hidden');
}

// Guarda el menú de la semana: archiva el anterior (como el panel) y publica el nuevo
async function guardarMenuCatering() {
    const menu = menuVacio();
    let llenos = 0;
    document.querySelectorAll('#menuEditorDias input').forEach(inp => {
        const v = inp.value.trim();
        menu[inp.dataset.dia][inp.dataset.campo] = v;
        if (v) llenos++;
    });
    if (!llenos && !confirm('Todos los campos están vacíos. ¿Guardar el menú en blanco?')) return;

    const btn = document.querySelector('#menuEditor .primary');
    btn.disabled = true;
    btn.textContent = 'Guardando...';
    $('menuAviso').textContent = '';
    try {
        if (menuActual) {
            const archivar = DIAS_MENU.filter(d => CAMPOS_MENU.some(c => menuActual[d.key][c.key]))
                .map(d => ({ fecha: fechaDiaSemana(d.key), dia: d.label, ...menuActual[d.key] }));
            if (archivar.length) {
                try {
                    await window.FirebaseBackend.procesarAccion({ accion: 'archivarMenuConsumido', registros: JSON.stringify(archivar) });
                } catch (e) { console.warn('Aviso al archivar el menú anterior:', e); }
            }
        }
        const res = await window.FirebaseBackend.procesarAccion({ accion: 'guardarMenuSemanal', menu: menu });
        if (!res || res.error) throw new Error(res && res.error ? res.error : 'sin respuesta del servidor');
        cerrarEditorMenu();
        mostrarToast('Menú de la semana publicado');
    } catch (e) {
        $('menuAviso').textContent = 'No se guardó el menú: ' + e.message + '. Intenta de nuevo.';
    } finally {
        btn.disabled = false;
        btn.textContent = 'Guardar y publicar';
    }
}

// ============================================================
//  ACCESO DE EXTERNOS POR CELULAR (código por WhatsApp)
// ============================================================
function mostrarLoginExterno(ver) {
    $('login-body-empleado').classList.toggle('hidden', ver);
    $('login-externo').classList.toggle('hidden', !ver);
    $('ext-error').classList.add('hidden');
}

function mostrarErrorExterno(msg, esError = true) {
    const el = $('ext-error');
    el.textContent = msg;
    el.style.color = esError ? '' : '#15803d';
    el.classList.remove('hidden');
}

let canjeandoCodigo = false;

async function pedirCodigoExterno() {
    const tel = $('extTel').value.replace(/[\s-]/g, '');
    // Se revisa aquí para no esperar al servidor por un número mal escrito
    if (!/^(\+?593|0)9\d{8}$/.test(tel)) return mostrarErrorExterno('Escribe tu celular, por ejemplo 09XXXXXXXX.');
    const btn = $('btnPedirCodigo');
    btn.disabled = true;
    btn.textContent = 'Enviando...';
    // El servidor tarda unos segundos: el campo del código aparece ya
    $('ext-codigo-box').classList.remove('hidden');
    $('extCodigo').value = '';
    $('extCodigo').focus();
    mostrarErrorExterno('Enviando el código a tu WhatsApp…', false);
    let enviado = false;
    try {
        const res = await window.FirebaseBackend._post({ accion: 'pedirCodigoExterno', telefono: tel });
        if (res && res.ok) {
            enviado = true;
            mostrarErrorExterno(res.mensaje || 'Revisa tu WhatsApp.', false);
        } else {
            mostrarErrorExterno((res && res.error) || 'No se pudo enviar el código.');
        }
    } catch (e) {
        mostrarErrorExterno('Error de conexión. Intenta de nuevo.');
    } finally {
        if (!enviado) $('ext-codigo-box').classList.add('hidden');
        btn.disabled = false;
        btn.textContent = enviado ? 'Reenviar código' : 'Enviar código por WhatsApp';
    }
}

async function canjearCodigoExterno() {
    if (canjeandoCodigo) return;   // se llama al sexto dígito y también con el botón
    const tel = $('extTel').value.replace(/[\s-]/g, '');
    const codigo = $('extCodigo').value.trim();
    if (!/^\d{6}$/.test(codigo)) return mostrarErrorExterno('El código tiene 6 dígitos.');
    const btn = $('btnEntrarExterno');
    canjeandoCodigo = true;
    btn.disabled = true;
    btn.textContent = 'Verificando...';
    mostrarErrorExterno('Verificando el código…', false);
    try {
        const r = await window.FirebaseBackend._post({ accion: 'canjearCodigoExterno', telefono: tel, codigo: codigo });
        if (!r || !r.ok || !r.customToken) return mostrarErrorExterno((r && r.error) || 'Código incorrecto.');
        if (!window.SesionFirebase || !(await window.SesionFirebase.usarPermiso(r.customToken))) {
            return mostrarErrorExterno('No se pudo abrir la sesión. Intenta de nuevo.');
        }
        localStorage.setItem('CATERING_EXTERNO', JSON.stringify({ nombre: r.nombre || '', ts: Date.now() }));
        $('login-catering').classList.add('hidden');
        asegurarTiempoReal();
        revisarPermisoMenu();
        cargarInvitados();
    } catch (e) {
        mostrarErrorExterno('Error de conexión. Intenta de nuevo.');
    } finally {
        canjeandoCodigo = false;
        btn.disabled = false;
        btn.textContent = 'Entrar';
    }
}

// Cierra la sesión de este equipo (útil si el celular se comparte)
async function salirCatering() {
    if (!confirm('¿Salir de Catering en este equipo?')) return;
    localStorage.removeItem('CATERING_EXTERNO');
    localStorage.removeItem('catering_fichas');
    localStorage.removeItem('CATERING_SESSION');
    try {
        if (window.firebase && window.firebase.auth) await window.firebase.auth().signOut();
    } catch (e) { /* sin sesión */ }
    location.reload();
}

// Prevenir errores de extensión silenciosamente
// ============================================================
//  ACTUALIZACIÓN FORZADA REMOTA (TERMINAL CATERING)
// ============================================================
async function verificarActualizacionRemotaCatering() {
    try {
        if (!window.FirebaseBackend || typeof window.FirebaseBackend.obtenerConfiguraciones !== 'function') return;
        const config = await window.FirebaseBackend.obtenerConfiguraciones();
        if (!config || !config.forzar_actualizacion_ts) return;

        const tsRemoto = Number(config.forzar_actualizacion_ts);
        const tsLocal = Number(localStorage.getItem('catering_ultima_act_forzada') || 0);

        if (tsRemoto > tsLocal) {
            console.log(`⚡ [CATERING] Actualización forzada detectada (ts: ${tsRemoto}). Purgando caché y recargando...`);
            localStorage.setItem('catering_ultima_act_forzada', String(tsRemoto));
            mostrarToast('🔄 Actualizando terminal a la última versión...', false);

            if ('caches' in window) {
                const keys = await caches.keys();
                await Promise.all(keys.map(k => caches.delete(k)));
            }

            setTimeout(() => {
                const url = new URL(window.location.href);
                url.searchParams.set('v_update', tsRemoto);
                window.location.replace(url.toString());
            }, 600);
        }
    } catch (e) {
        console.warn('[CATERING] Error verificando actualización remota:', e);
    }
}

window.addEventListener('error', (e) => {
    if (e.message && e.message.includes('Could not establish connection')) {
        e.preventDefault();
        return false;
    }
});