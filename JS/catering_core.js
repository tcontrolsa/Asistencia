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

function actualizarStats() {
    const total = empleados.length;
    const consumidos = empleados.filter(e => e.consumido === true).length;
    const pendientes = total - consumidos;
    
    if ($('totalCount')) $('totalCount').textContent = total;
    if ($('pendingCount')) $('pendingCount').textContent = pendientes;
    if ($('consumedCount')) $('consumedCount').textContent = consumidos;
    if ($('tabPendientes')) $('tabPendientes').textContent = pendientes;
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
}

function renderizarLista(lista) {
    const container = $('employeeList');
    if (!container) return;
    
    if (!lista || lista.length === 0) {
        let mensaje = '';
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
                        <span><i class="bi bi-person-badge"></i> ${id}</span>
                        <span><i class="bi bi-building"></i> ${area}</span>
                        <span><i class="bi bi-clock"></i> ${hora}</span>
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
    
    const empleadoIndex = empleados.findIndex(e => safeString(e.id) === id);
    if (empleadoIndex === -1) return;
    
    if (empleados[empleadoIndex].consumido === true) return;
    
    procesandoIds.add(id);
    const estadoAnterior = empleados[empleadoIndex].consumido;
    
    // Actualizar UI optimistamente
    empleados[empleadoIndex].consumido = true;
    actualizarStats();
    filtrarLista();
    mostrarToast(`✓ ${nombre} - Almuerzo entregado`);
    
    try {
        const res = await marcarConsumido(id, nombre);
        
        if (res && res.error) {
            empleados[empleadoIndex].consumido = estadoAnterior;
            actualizarStats();
            filtrarLista();
            mostrarToast('Error: ' + safeString(res.error), true);
        } else {
            console.log(`✅ Consumo registrado: ${nombre}`);
            // Recargar datos después de 1 segundo
            if (!tiempoRealActivo) setTimeout(() => cargarDatos(), 1000);
        }
    } catch (err) {
        empleados[empleadoIndex].consumido = estadoAnterior;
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

function iniciarRecargaAutomatica() {
    if (timeoutAutoRefresh) clearInterval(timeoutAutoRefresh);
    // Respaldo cada 45 segundos: reconecta el tiempo real si se cayó o cambió el día
    timeoutAutoRefresh = setInterval(() => {
        if (document.visibilityState === 'visible') asegurarTiempoReal();
    }, 45000);
}

// Cambia entre las pestañas Menú y Almuerzos y recuerda la última usada
function verPestana(nombre) {
    const almuerzos = nombre === 'almuerzos';
    $('panelMenu').classList.toggle('hidden', almuerzos);
    $('panelAlmuerzos').classList.toggle('hidden', !almuerzos);
    [['tabMenu', !almuerzos], ['tabAlmuerzos', almuerzos]].forEach(([id, activa]) => {
        $(id).classList.toggle('activa', activa);
        $(id).setAttribute('aria-selected', String(activa));
    });
    localStorage.setItem('catering_pestana', almuerzos ? 'almuerzos' : 'menu');
}

function restaurarPreferencias() {
    if (localStorage.getItem('catering_pestana') === 'almuerzos') verPestana('almuerzos');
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
    } else {
        $('login-catering').classList.remove('hidden');
    }
}

document.addEventListener('DOMContentLoaded', () => {
    console.log('🚀 App de Catering v2.0 iniciada');
    restaurarPreferencias();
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