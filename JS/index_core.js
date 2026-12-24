// ========== CONFIGURACIÓN GLOBAL ==========
const CONFIG = window.TCONTROL_CONFIG || {
    API_URL: 'https://script.google.com/macros/s/AKfycbxgmtQXWi-qDYyjT8kG6jsIEWZPbXXcHtLMaYqTlx2Allv7qkb9oe6ZGYt6lP6lCPZb/exec',
    ADMIN_ID: "1058",
    LAT_EMPRESA: -0.1288771313385675,
    LNG_EMPRESA: -78.47896772889067,
    RADIO_METROS: 250,
    HORA_LIMITE_ALMUERZO: "09:30",
    HORA_INICIO_ESPERADA: "07:30",
    HORA_ENTRADA_LIMITE: "07:45",
    HORA_SALIDA: "16:15",
    ALMUERZO_ACTIVO: true,
    WHATSAPP_NUMBER: "593963561149",
    WHATSAPP_MESSAGE: "Hola, necesito soporte técnico para el sistema CONTROL 2026"
};

const API_URL = CONFIG.API_URL;
const ADMIN_ID = CONFIG.ADMIN_ID;
let LAT_EMPRESA = CONFIG.LAT_EMPRESA;
let LNG_EMPRESA = CONFIG.LNG_EMPRESA;
let RADIO_METROS = CONFIG.RADIO_METROS;
let HORA_LIMITE_ALMUERZO = CONFIG.HORA_LIMITE_ALMUERZO;
let HORA_INICIO_ESPERADA = CONFIG.HORA_INICIO_ESPERADA;
let HORA_ENTRADA_LIMITE = CONFIG.HORA_ENTRADA_LIMITE;
let HORA_SALIDA = CONFIG.HORA_SALIDA;
let ALMUERZO_ACTIVO = CONFIG.ALMUERZO_ACTIVO;
let WHATSAPP_NUMBER = CONFIG.WHATSAPP_NUMBER;
let WHATSAPP_MESSAGE = CONFIG.WHATSAPP_MESSAGE;


// ========== VARIABLES GLOBALES ==========
let deviceToken = null;
let posicion = { lat: null, lng: null, precision: null, ts: 0 };
let currentMode = 'OFICINA'; // 'OFICINA', 'CAMPO' o 'TELETRABAJO'
let gpsActivo = false;
let registrosCompletos = [];
let vacacionesCompletas = [];
let menuSemanal = null;
let cargandoRegistros = false;
let intervaloGPS = null;
let currentPage = 'home';
let isAuthenticated = false;
let configuracionesSistema = null;
let _lastEmActiva = null;

let estado = {
    tieneEntrada: false,
    tieneSalida: false,
    horaEntrada: null,
    horaSalida: null,
    almuerzo: null,
    esSupervisor: false
};

let empleado = {
    id: '',
    nombre: '',
    area: '',
    foto_url: '',
    tipoRegistro: '',
    almuerzo: '',
    sopa: '',
    almidon: '',
    proteina1: '',
    proteina2: '',
    ensalada: '',
    otro: '',
    jugo: '',
    razon_entrada_tardia: '',
    quien_justifica_entrada: '',
    tipo_salida: '',
    razon_permiso: ''
};

// Variables para selección del menú
let lugarSeleccionado = null;


let razonSalidaTemprana = null;
let detalleRazonSalida = null;

let esPermisoIntermedio = false;
let razonPermiso = null;

function getLocalHoyStr(date = new Date()) {
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, '0');
    const d = String(date.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
}

function esEmpleadoPasante(e) {
    if (!e) return false;
    const cargo = (e.cargo || '').toUpperCase();
    const area = (e.area || '').toUpperCase();
    const tipo = (e.tipo || e.rol || '').toUpperCase();
    if (cargo.includes('PASANTE') || cargo.includes('PASANTIA') || cargo.includes('PASANTÍA')) return true;
    if (area.includes('PASANTE') || area.includes('PASANTIA') || area.includes('PASANTÍA')) return true;
    if (tipo.includes('PASANTE') || tipo.includes('PASANTIA') || tipo.includes('PASANTÍA')) return true;
    return false;
}
window.esEmpleadoPasante = esEmpleadoPasante;
window.esColaboradorPasante = esEmpleadoPasante;

function buscarVacacionesEnKpiIndiv(emp, kpiIndiv) {
    if (!emp || !kpiIndiv || typeof kpiIndiv !== 'object') return null;

    const empId = String(emp.id || '').trim();
    const empCed = String(emp.cedula || '').trim();
    const empNom = String(emp.nombre || '').trim().toUpperCase();

    if (empId && kpiIndiv[empId]) return kpiIndiv[empId];
    if (empCed && kpiIndiv[empCed]) return kpiIndiv[empCed];

    if (empCed) {
        const cedPadded = empCed.padStart(10, '0');
        const cedUnpadded = empCed.replace(/^0+/, '');
        if (kpiIndiv[cedPadded]) return kpiIndiv[cedPadded];
        if (kpiIndiv[cedUnpadded]) return kpiIndiv[cedUnpadded];
    }

    if (empNom && kpiIndiv[empNom]) return kpiIndiv[empNom];

    const keys = Object.keys(kpiIndiv);
    for (let i = 0; i < keys.length; i++) {
        const k = keys[i];
        const kTrim = String(k).trim();
        const kUpper = kTrim.toUpperCase();

        if (empId && kTrim === empId) return kpiIndiv[k];
        if (empCed && (kTrim === empCed || kTrim.padStart(10, '0') === empCed.padStart(10, '0') || kTrim.replace(/^0+/, '') === empCed.replace(/^0+/, ''))) {
            return kpiIndiv[k];
        }
        if (empNom && kUpper.length > 5) {
            if (kUpper === empNom || empNom.includes(kUpper) || kUpper.includes(empNom)) {
                return kpiIndiv[k];
            }
            const palabrasEmp = empNom.split(/\s+/).filter(p => p.length > 2);
            const palabrasKey = kUpper.split(/\s+/).filter(p => p.length > 2);
            const coincidencias = palabrasEmp.filter(p => palabrasKey.includes(p));
            if (coincidencias.length >= 2 && coincidencias.length >= Math.min(palabrasEmp.length, palabrasKey.length) - 1) {
                return kpiIndiv[k];
            }
        }
    }

    return null;
}
window.buscarVacacionesEnKpiIndiv = buscarVacacionesEnKpiIndiv;

async function hashPassword(str) {
    if (!str) return '';
    try {
        const encoder = new TextEncoder();
        const data = encoder.encode(str.toString().trim());
        const hashBuffer = await crypto.subtle.digest('SHA-256', data);
        const hashArray = Array.from(new Uint8Array(hashBuffer));
        return hashArray.map(b => b.toString(16).padStart(2, '0')).join('');
    } catch (e) {
        console.warn("Fallback hash:", e);
        let hash = 0;
        for (let i = 0; i < str.length; i++) {
            hash = ((hash << 5) - hash) + str.charCodeAt(i);
            hash |= 0;
        }
        return 'h_' + Math.abs(hash).toString(16);
    }
}
window.hashPassword = hashPassword;

function togglePassVisibility(inputId, btn) {
    const input = document.getElementById(inputId);
    if (!input) return;
    if (input.type === 'password') {
        input.type = 'text';
        if (btn) btn.innerHTML = '<i class="fas fa-eye-slash"></i>';
    } else {
        input.type = 'password';
        if (btn) btn.innerHTML = '<i class="fas fa-eye"></i>';
    }
}
window.togglePassVisibility = togglePassVisibility;

function normalizarFechaYYYYMMDD(fVal) {
    if (!fVal) return '';
    if (typeof fVal === 'string') {
        let s = fVal.trim();
        if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
        let mIso = s.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/);
        if (mIso) {
            return `${mIso[1]}-${mIso[2].padStart(2, '0')}-${mIso[3].padStart(2, '0')}`;
        }
        let mDmy = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})/);
        if (mDmy) {
            return `${mDmy[3]}-${mDmy[2].padStart(2, '0')}-${mDmy[1].padStart(2, '0')}`;
        }
    }
    let d = (fVal instanceof Date) ? fVal : new Date(fVal);
    if (!isNaN(d.getTime())) {
        return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    }
    return '';
}
window.normalizarFechaYYYYMMDD = normalizarFechaYYYYMMDD;

// ========== FUNCIONES GLOBALES PARA EL MENÚ ==========
window.seleccionarLugar = function (lugar) {
    lugarSeleccionado = lugar;
    const lunchSi = document.getElementById('lunchSi');
    const lunchNo = document.getElementById('lunchNo');
    const btnConfirmar = document.getElementById('btnConfirmarAlmuerzo');

    if (lugar === 'SI') {
        if (lunchSi) lunchSi.classList.add('selected');
        if (lunchNo) lunchNo.classList.remove('selected');
    } else {
        if (lunchNo) lunchNo.classList.add('selected');
        if (lunchSi) lunchSi.classList.remove('selected');
    }

    if (btnConfirmar) btnConfirmar.disabled = false;
};


window.confirmarMenuYOpcion = function () {
    const opcion = lugarSeleccionado;
    if (!opcion) {
        mostrarToast('👈 Selecciona dónde almuerzas primero', 'error');
        return;
    }

    empleado.almuerzo = opcion;
    registrar();
};

// ========== CARGAR CONFIGURACIONES ==========
async function cargarConfiguracionesSistema() {
    try {
        const res = await jsonpRequest({ accion: 'obtenerConfiguraciones' });
        if (res && !res.error) {
            configuracionesSistema = res;
            if (res.ubicacion) {
                LAT_EMPRESA = res.ubicacion.lat || LAT_EMPRESA;
                LNG_EMPRESA = res.ubicacion.lng || LNG_EMPRESA;
                RADIO_METROS = res.ubicacion.radio || RADIO_METROS;
            }
            if (res.horarios) {
                HORA_LIMITE_ALMUERZO = res.horarios.hora_almuerzo || CONFIG.HORA_LIMITE_ALMUERZO;
                HORA_INICIO_ESPERADA = res.horarios.hora_inicio || CONFIG.HORA_INICIO_ESPERADA;
                HORA_ENTRADA_LIMITE = res.horarios.hora_entrada_limite || CONFIG.HORA_ENTRADA_LIMITE;
                HORA_SALIDA = res.horarios.hora_salida || CONFIG.HORA_SALIDA;
                ALMUERZO_ACTIVO = res.horarios.almuerzo_activo !== false;
            }
            if (res.otras) {
                WHATSAPP_NUMBER = res.otras.whatsapp_number || WHATSAPP_NUMBER;
                WHATSAPP_MESSAGE = res.otras.mensaje_soporte || WHATSAPP_MESSAGE;
            }
            // Guardar en localStorage para uso offline
            localStorage.setItem('HORA_SALIDA', HORA_SALIDA);
            localStorage.setItem('HORA_ENTRADA_LIMITE', HORA_ENTRADA_LIMITE);

            // Verificar si hay una señal remota de actualización forzada
            verificarActualizacionForzada(res);

            // Pre-cargar el menú semanal
            jsonpRequest({ accion: 'obtenerMenuSemanal' }).then(m => {
                if (m && !m.error) {
                    menuSemanal = m;
                }
            }).catch(e => console.error("Error pre-cargando menú:", e));

            return true;
        }
    } catch (error) {
        console.error("Error cargando configuraciones:", error);
    }
    return false;
}

// ========== DETECCIÓN Y PURGA DE ACTUALIZACIÓN FORZADA REMOTA ==========
async function verificarActualizacionForzada(config) {
    if (!config || !config.forzar_actualizacion_ts) return;
    const tsRemoto = Number(config.forzar_actualizacion_ts);
    const tsLocal = Number(localStorage.getItem('tcontrol_ultima_act_forzada') || 0);
    if (tsRemoto > tsLocal) {
        console.log(`⚡ [PWA] Actualización forzada detectada (remoto: ${tsRemoto}, local: ${tsLocal}). Procediendo a purgar y actualizar...`);
        await aplicarActualizacionForzadaTerminal(tsRemoto, config.forzar_actualizacion_version, config.forzar_actualizacion_motivo);
    }
}

async function aplicarActualizacionForzadaTerminal(ts, version, motivo) {
    try {
        console.log(`⚡ [ACTUALIZACIÓN FORZADA] Purgando cachés y service workers (versión: ${version || ts})...`);
        localStorage.setItem('tcontrol_ultima_act_forzada', String(ts || Date.now()));
        
        if (typeof mostrarToast === 'function') {
            mostrarToast('🔄 Actualizando el sistema a la versión más reciente...', 'info');
        }

        // 1. Limpiar todos los cachés del navegador (Cache API)
        if ('caches' in window) {
            try {
                const keys = await caches.keys();
                await Promise.all(keys.map(k => caches.delete(k)));
                console.log('⚡ [PWA] Todos los cachés locales fueron borrados.');
            } catch (ce) {
                console.warn('Advertencia borrando caches:', ce);
            }
        }

        // 2. Notificar al Service Worker para purga y forzar skipWaiting
        if ('serviceWorker' in navigator) {
            try {
                const regs = await navigator.serviceWorker.getRegistrations();
                for (const reg of regs) {
                    if (reg.active) {
                        reg.active.postMessage({ type: 'FORCE_PURGE_CACHE' });
                        reg.active.postMessage({ type: 'SKIP_WAITING' });
                    }
                    if (reg.waiting) {
                        reg.waiting.postMessage({ type: 'SKIP_WAITING' });
                    }
                    await reg.update().catch(() => {});
                }
            } catch (swe) {
                console.warn('Advertencia actualizando SW:', swe);
            }
        }

        // 3. Forzar recarga con parámetro cache-buster
        setTimeout(() => {
            const url = new URL(window.location.href);
            url.searchParams.set('v_update', ts || Date.now());
            window.location.replace(url.toString());
        }, 500);
    } catch (e) {
        console.error('Error durante la actualización forzada:', e);
        window.location.reload(true);
    }
}

// ========== ACTUALIZACIÓN AUTOMÁTICA AL VOLVER A LA APP ==========
// Android deja la app instalada días en segundo plano con el código viejo cargado (caso 1046, octubre 2026:
// seguía con la versión anterior a la confirmación de marcaciones). Al volver al frente, y cada 15 min mientras
// está visible, se compara la versión de index_core.js cargada con la que publica index.html; si hay una nueva,
// la app se recarga sola, nunca en medio de una marcación ni con una ventana o un campo abiertos.
const VERSION_APP_CARGADA = ((document.querySelector('script[src*="index_core.js"]') || {}).src || '').match(/[?&]v=([^&]+)/)?.[1] || '';
let _revisionVersionEn = 0;
function appOcupada() {
    const activo = document.activeElement;
    return !!document.querySelector('#overlayGuardandoMarcacion, .modal.show, .modal-razones') ||
        !!(activo && ['INPUT', 'TEXTAREA', 'SELECT'].includes(activo.tagName));
}
async function revisarVersionApp() {
    if (!VERSION_APP_CARGADA || !navigator.onLine || document.visibilityState !== 'visible') return;
    if (Date.now() - _revisionVersionEn < 60000) return;
    _revisionVersionEn = Date.now();
    let remota = '';
    try {
        const ctrl = new AbortController();
        const t = setTimeout(() => ctrl.abort(), 6000);
        const html = await (await fetch('./index.html?nc=' + Date.now(), { cache: 'no-store', signal: ctrl.signal })).text();
        clearTimeout(t);
        remota = (html.match(/index_core\.js\?v=([^"'&\s]+)/) || [])[1] || '';
    } catch (e) { return; }
    if (!remota || remota === VERSION_APP_CARGADA) return;
    if (appOcupada()) {           // se reintenta cuando termine lo que está haciendo
        _revisionVersionEn = 0;
        setTimeout(revisarVersionApp, 30000);
        return;
    }
    console.log(`🔄 [PWA] Versión nueva publicada (${VERSION_APP_CARGADA} → ${remota}): recargando.`);
    if (typeof mostrarToast === 'function') mostrarToast('🔄 Hay una versión nueva de la app. Actualizando…', 'info');
    setTimeout(() => {
        const url = new URL(window.location.href);
        url.searchParams.set('v_update', remota);
        window.location.replace(url.toString());
    }, 900);
}
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') revisarVersionApp(); });
setInterval(revisarVersionApp, 15 * 60 * 1000);
window.revisarVersionApp = revisarVersionApp;

window.forzarActualizacionTerminalManual = async function() {
    if (confirm("¿Deseas descargar la última versión del sistema y limpiar la memoria caché de este dispositivo?\n\nEsta acción descargará todos los archivos actualizados.")) {
        await aplicarActualizacionForzadaTerminal(Date.now(), 'manual', 'Solicitud manual del usuario');
    }
};

// ========== FUNCIÓN PARA AJUSTAR LAYOUT ==========
function ajustarLayout() {
    const appContainer = document.querySelector('.app-container');
    if (appContainer) {
        appContainer.style.display = 'flex';
        void appContainer.offsetHeight;
    }

    const bottomNav = document.querySelector('.bottom-nav');
    if (bottomNav) {
        if (!isAuthenticated) {
            bottomNav.style.display = 'none';
        }
        const isAndroid = /Android/i.test(navigator.userAgent);
        if (isAndroid) {
            const originalHeight = window.innerHeight;
            setTimeout(() => {
                const newHeight = window.innerHeight;
                const bottomBarHeight = Math.max(0, originalHeight - newHeight);
                if (bottomBarHeight > 10) {
                    bottomNav.style.paddingBottom = (bottomBarHeight + 8) + 'px';
                    const fab = document.querySelector('.fab-whatsapp');
                    if (fab) fab.style.bottom = (bottomBarHeight + 80) + 'px';
                }
            }, 100);
        }
    }
}

window.addEventListener('resize', () => setTimeout(ajustarLayout, 50));
window.addEventListener('orientationchange', () => setTimeout(ajustarLayout, 100));

// ========== SPLASH SCREEN ==========
function hideSplash() {
    const splash = document.getElementById('initialSplash');
    if (splash) {
        splash.classList.add('fade-out');
        const mainContent = document.getElementById('mainContent');
        if (mainContent) {
            mainContent.classList.remove('page-content-enter');
            void mainContent.offsetWidth;
            mainContent.classList.add('page-content-enter');
        }
        setTimeout(() => splash.remove(), 650);
    }
    ajustarLayout();
}

// ========== FUNCIONES DE UI ==========
function showLoading(show, message = 'Procesando...', subtext = 'Por favor espera un momento') {
    const loading = document.getElementById('loadingOverlay');
    const txt = document.getElementById('loadingText');
    const sub = document.getElementById('loadingSubtext');
    if (loading) {
        if (show) {
            if (txt) txt.textContent = message;
            if (sub) {
                sub.textContent = subtext;
                sub.style.display = subtext ? 'block' : 'none';
            }
            loading.classList.remove('hidden');
        } else {
            loading.classList.add('hidden');
        }
    }
}

// ========== SPLASH SCREEN DE TRANSICIÓN Y ÉXITO ==========
function mostrarSplashTransicion({
    titulo = "¡Proceso Exitoso!",
    subtitulo = "Por favor espera un momento...",
    nombreEmpleado = "",
    detalles = [],
    icono = "check", // 'check' | 'lock' | 'attendance' | 'sync' | 'badge'
    duracion = 2800,
    onPreExit = null
} = {}) {
    return new Promise(resolve => {
        const existing = document.getElementById('transitionSplashOverlay');
        if (existing) existing.remove();

        const overlay = document.createElement('div');
        overlay.id = 'transitionSplashOverlay';
        overlay.className = 'transition-splash-overlay';

        let iconHtml = '';
        if (icono === 'entrada') {
            iconHtml = `
                <div class="trans-action-stage shift-start-stage" aria-hidden="true">
                    <div class="workday-scene-box start-work-box">
                        <div class="workday-gears-header">
                            <i class="fas fa-gear gear-left"></i>
                            <i class="fas fa-gear gear-right"></i>
                        </div>
                        <div class="workday-hero-zone">
                            <i class="fas fa-hard-hat workday-helmet-icon"></i>
                            <div class="workday-status-pulse"></div>
                            <div class="workday-sparkle-dots">
                                <span></span><span></span><span></span>
                            </div>
                        </div>
                        <div class="workday-active-bar">
                            <div class="active-bar-fill"></div>
                        </div>
                    </div>
                    <div class="trans-pill-badge shift-start-pill">
                        <i class="fas fa-briefcase me-1"></i> ¡INICIO DE JORNADA!
                    </div>
                </div>
            `;
        } else if (icono === 'salida') {
            iconHtml = `
                <div class="trans-action-stage shift-end-stage" aria-hidden="true">
                    <div class="workday-scene-box end-work-box">
                        <div class="workday-stamp-header">
                            <i class="fas fa-clock clock-tick"></i>
                        </div>
                        <div class="workday-hero-zone">
                            <i class="fas fa-clipboard-check workday-clipboard-icon"></i>
                            <div class="workday-complete-seal">
                                <i class="fas fa-check"></i>
                            </div>
                            <div class="workday-stars-row">
                                <i class="fas fa-star s1"></i>
                                <i class="fas fa-star s2"></i>
                                <i class="fas fa-star s3"></i>
                            </div>
                        </div>
                        <div class="workday-active-bar completed-bar">
                            <div class="completed-bar-fill"></div>
                        </div>
                    </div>
                    <div class="trans-pill-badge shift-end-pill">
                        <i class="fas fa-house-user me-1"></i> ¡FIN DE JORNADA!
                    </div>
                </div>
            `;
        } else if (icono === 'campo') {
            iconHtml = `
                <div class="trans-action-stage campo-stage" aria-hidden="true">
                    <div class="trans-radar-circle">
                        <div class="radar-sweep-beam"></div>
                        <i class="fas fa-map-location-dot"></i>
                        <div class="radar-ping-ring"></div>
                    </div>
                    <div class="trans-pill-badge campo-pill">
                        <i class="fas ${esVisitaComercial() ? 'fa-briefcase' : 'fa-truck-pickup'} me-1"></i> ${esVisitaComercial() ? 'VISITA COMERCIAL' : 'MODO CAMPO ACTIVO'}
                    </div>
                </div>
            `;
        } else if (icono === 'permiso') {
            iconHtml = `
                <div class="trans-action-stage permiso-stage" aria-hidden="true">
                    <div class="trans-document-stamp">
                        <i class="fas fa-file-signature"></i>
                        <div class="permiso-approved-badge"><i class="fas fa-check-double"></i></div>
                        <div class="scanner-success-shockwave"></div>
                    </div>
                    <div class="trans-pill-badge permiso-pill">
                        <i class="fas fa-user-clock me-1"></i> PERMISO CONFIRMADO
                    </div>
                </div>
            `;
        } else if (icono === 'check') {
            iconHtml = `<div class="trans-icon-circle success-pulse"><i class="fas fa-check"></i></div>`;
        } else if (icono === 'lock') {
            iconHtml = `<div class="trans-icon-circle primary-pulse"><i class="fas fa-shield-alt"></i></div>`;
        } else if (icono === 'attendance') {
            iconHtml = `<div class="trans-icon-circle success-pulse"><i class="fas fa-fingerprint"></i></div>`;
        } else if (icono === 'badge') {
            iconHtml = `<div class="trans-icon-circle primary-pulse"><i class="fas fa-id-card"></i></div>`;
        } else {
            iconHtml = `<div class="trans-icon-circle sync-pulse"><i class="fas fa-rotate"></i></div>`;
        }

        let stepsHtml = '';
        if (detalles && detalles.length > 0) {
            stepsHtml = `
                <div class="trans-steps-container">
                    ${detalles.map((step, idx) => `
                        <div class="trans-step-item" style="animation-delay: ${idx * 0.15}s;">
                            <i class="fas fa-check-circle me-2" style="color: #dc2626;"></i>
                            <span>${step}</span>
                        </div>
                    `).join('')}
                </div>
            `;
        }

        overlay.innerHTML = `
            <div class="transition-splash-card">
                ${iconHtml}
                <h4 class="trans-title">${escapeHtml(titulo)}</h4>
                ${nombreEmpleado ? `<div class="trans-employee-name">${escapeHtml(nombreEmpleado)}</div>` : ''}
                <p class="trans-subtitle">${escapeHtml(subtitulo)}</p>
                ${stepsHtml}
                <div class="trans-progress-bar">
                    <div class="trans-progress-fill" style="animation-duration: ${duracion / 1000}s;"></div>
                </div>
            </div>
        `;

        document.body.appendChild(overlay);

        if (navigator.vibrate) {
            navigator.vibrate([40, 60, 40]);
        }

        // Ejecutar actualización de datos y renderizado previo de la pantalla de fondo
        const preExitDelay = Math.max(duracion - 650, 200);
        setTimeout(() => {
            if (typeof onPreExit === 'function') {
                try { onPreExit(); } catch (e) { console.error(e); }
            }
        }, preExitDelay);

        setTimeout(() => {
            overlay.classList.add('fade-out');

            // Revelación fluida del contenido principal
            const mainContent = document.getElementById('mainContent');
            if (mainContent) {
                mainContent.classList.remove('page-content-enter');
                void mainContent.offsetWidth; // Forzar reflow
                mainContent.classList.add('page-content-enter');
            }

            setTimeout(() => {
                overlay.remove();
                resolve();
            }, 500);
        }, duracion);
    });
}
window.mostrarSplashTransicion = mostrarSplashTransicion;

function mostrarToast(msg, tipo = 'info') {
    // Vibración háptica en dispositivos compatibles
    if (navigator.vibrate) {
        if (tipo === 'success') navigator.vibrate(50);
        else if (tipo === 'error') navigator.vibrate([80, 40, 80]);
        else navigator.vibrate(30);
    }

    // Eliminar toast anterior si existe
    document.querySelectorAll('.custom-toast').forEach(t => t.remove());

    const icons = { success: '✅', error: '❌', info: 'ℹ️', warning: '⚠️' };
    const classes = { success: 'success-toast', error: 'error-toast', info: 'info-toast' };

    const toast = document.createElement('div');
    toast.className = `custom-toast ${classes[tipo] || ''}`;
    toast.innerHTML = `<span class="toast-icon">${icons[tipo] || 'ℹ️'}</span><span>${msg}</span>`;
    document.body.appendChild(toast);

    // Auto-dismiss con animación de salida
    const duration = tipo === 'error' ? 3500 : 2800;
    setTimeout(() => {
        toast.style.animation = 'toastOut 0.3s ease forwards';
        setTimeout(() => toast.remove(), 300);
    }, duration);
}

function formatearHora(valor, force24h = false) {
    if (!valor) return '--:--';
    try {
        let H = null;
        let M = null;

        if (valor instanceof Date) {
            if (!isNaN(valor.getTime())) {
                H = valor.getHours();
                M = valor.getMinutes();
            }
        } else if (typeof valor === 'object') {
            if (typeof valor.toDate === 'function') {
                const d = valor.toDate();
                if (!isNaN(d.getTime())) { H = d.getHours(); M = d.getMinutes(); }
            } else if (typeof valor.seconds === 'number') {
                const d = new Date(valor.seconds * 1000);
                if (!isNaN(d.getTime())) { H = d.getHours(); M = d.getMinutes(); }
            }
        } else if (typeof valor === 'string') {
            let s = valor.trim();
            const m12 = s.match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?\s*(a\.?\s*m\.?|p\.?\s*m\.?|am|pm)?$/i);
            if (m12 && m12[4]) {
                H = parseInt(m12[1], 10);
                M = parseInt(m12[2], 10);
                const isPm = /p/i.test(m12[4]);
                const isAm = /a/i.test(m12[4]);
                if (isPm && H < 12) H += 12;
                if (isAm && H === 12) H = 0;
            } else if (m12) {
                H = parseInt(m12[1], 10);
                M = parseInt(m12[2], 10);
            } else if (/^\d{4}-\d{2}-\d{2}T/.test(s) || s.includes('GMT') || s.includes('Z')) {
                const d = new Date(s);
                if (!isNaN(d.getTime())) {
                    H = d.getHours();
                    M = d.getMinutes();
                }
            } else {
                const mDmy = s.match(/(\d{1,2}):(\d{2})(?::\d{2})?/);
                if (mDmy) {
                    H = parseInt(mDmy[1], 10);
                    M = parseInt(mDmy[2], 10);
                } else {
                    const d = new Date(s);
                    if (!isNaN(d.getTime())) {
                        H = d.getHours();
                        M = d.getMinutes();
                    }
                }
            }
        } else if (typeof valor === 'number') {
            if (valor > 1e11) {
                const d = new Date(valor);
                if (!isNaN(d.getTime())) { H = d.getHours(); M = d.getMinutes(); }
            }
        }

        if (H === null || M === null || isNaN(H) || isNaN(M)) return '--:--';

        if (force24h) {
            return String(H).padStart(2, '0') + ':' + String(M).padStart(2, '0');
        }

        const ampm = H >= 12 ? 'p. m.' : 'a. m.';
        let hours12 = H % 12;
        hours12 = hours12 ? hours12 : 12;
        const minutesStr = String(M).padStart(2, '0');
        return `${hours12}:${minutesStr} ${ampm}`;
    } catch (e) {
        return '--:--';
    }
}

function formatearHora24(valor) {
    return formatearHora(valor, true);
}

function formatearFechaCorta() {
    const d = new Date();
    return `${String(d.getDate()).padStart(2, '0')}-${String(d.getMonth() + 1).padStart(2, '0')}-${d.getFullYear()}`;
}

function formatearFechaParaGrupo(fecha) {
    if (!fecha) return 'Fecha desconocida';

    let fechaObj;
    if (typeof fecha === 'string') {
        if (fecha.includes('-')) {
            const partes = fecha.split('-');
            fechaObj = new Date(partes[0], partes[1] - 1, partes[2]);
        } else {
            fechaObj = new Date(fecha);
        }
    } else if (fecha instanceof Date) {
        fechaObj = new Date(fecha.getFullYear(), fecha.getMonth(), fecha.getDate());
    } else {
        fechaObj = new Date(fecha);
    }

    if (isNaN(fechaObj.getTime())) return 'Fecha inválida';

    const hoy = new Date();
    const hoyNormalizado = new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate());
    const ayerNormalizado = new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate() - 1);
    const fechaNormalizada = new Date(fechaObj.getFullYear(), fechaObj.getMonth(), fechaObj.getDate());

    if (fechaNormalizada.getTime() === hoyNormalizado.getTime()) {
        return 'Hoy';
    } else if (fechaNormalizada.getTime() === ayerNormalizado.getTime()) {
        return 'Ayer';
    } else {
        return fechaObj.toLocaleDateString('es-EC', { weekday: 'long', day: 'numeric', month: 'long' });
    }
}

function showPhotoModal(url) {
    if (!url || url.trim() === '') {
        mostrarToast('No hay foto disponible', 'info');
        return;
    }
    const modal = document.createElement('div');
    modal.className = 'photo-modal';
    modal.onclick = () => modal.remove();

    const img = document.createElement('img');
    img.src = url;
    img.onerror = () => {
        modal.innerHTML = '<div style="color:white; text-align:center;"><i class="fas fa-image fa-4x mb-3"></i><br>No se pudo cargar la imagen</div>';
    };

    modal.appendChild(img);
    document.body.appendChild(modal);
}

function abrirWhatsAppSoporte() {
    // Eliminar modal anterior si existe por seguridad
    const existingModal = document.getElementById('support-modal');
    if (existingModal) existingModal.remove();

    // Contenedor principal con fondo difuminado
    const modal = document.createElement('div');
    modal.id = 'support-modal';
    modal.style.position = 'fixed';
    modal.style.top = '0';
    modal.style.left = '0';
    modal.style.width = '100vw';
    modal.style.height = '100vh';
    modal.style.backgroundColor = 'rgba(15, 23, 42, 0.55)';
    modal.style.backdropFilter = 'blur(6px)';
    modal.style.display = 'flex';
    modal.style.alignItems = 'center';
    modal.style.justifyContent = 'center';
    modal.style.zIndex = '3000';
    modal.style.padding = '15px';
    modal.style.animation = 'fadeIn 0.25s ease';

    // Tarjeta del modal
    const card = document.createElement('div');
    card.style.backgroundColor = 'white';
    card.style.borderRadius = '20px';
    card.style.width = '100%';
    card.style.maxWidth = '390px';
    card.style.padding = '22px';
    card.style.boxShadow = '0 20px 40px rgba(15,23,42,0.15)';
    card.style.border = '1px solid rgba(226, 232, 240, 0.8)';
    card.style.display = 'flex';
    card.style.flexDirection = 'column';
    card.style.gap = '14px';
    card.style.animation = 'scaleUp 0.3s cubic-bezier(0.16, 1, 0.3, 1)';

    // Cabecera
    const header = document.createElement('div');
    header.style.display = 'flex';
    header.style.alignItems = 'center';
    header.style.gap = '12px';
    header.innerHTML = `
                <div style="width: 42px; height: 42px; background: #e0f2fe; color: #0284c7; border-radius: 50%; display: flex; align-items: center; justify-content: center; font-size: 20px; flex-shrink: 0;">
                    <i class="fas fa-headset"></i>
                </div>
                <div style="text-align: left;">
                    <h6 style="margin: 0; font-weight: 800; color: #0f172a; font-size: 14.5px;">Soporte Técnico</h6>
                    <span style="font-size: 11px; color: #64748b; font-weight: 600; display: block;">Reporte de Incidente / Ayuda</span>
                </div>
            `;
    card.appendChild(header);

    // Información del empleado
    const userInfo = document.createElement('div');
    userInfo.style.background = '#f8fafc';
    userInfo.style.border = '1.5px solid #f1f5f9';
    userInfo.style.borderRadius = '12px';
    userInfo.style.padding = '10px 14px';
    userInfo.style.fontSize = '12px';
    userInfo.style.color = '#334155';
    userInfo.style.textAlign = 'left';
    userInfo.innerHTML = `
                <div style="margin-bottom: 2px;"><strong>Usuario:</strong> ${empleado.nombre || 'No identificado'}</div>
                <div><strong>ID Empleado:</strong> ${empleado.id || '---'}</div>
            `;
    card.appendChild(userInfo);

    // Campo de fecha del incidente
    const dateGroup = document.createElement('div');
    dateGroup.style.textAlign = 'left';
    const hoyFormateado = getLocalHoyStr();
    dateGroup.innerHTML = `
                <label style="font-weight: 700; font-size: 12px; color: #475569; margin-bottom: 6px; display: block;">Fecha del Incidente o Solicitud:</label>
                <input type="date" id="soporte-fecha" class="form-control" value="${hoyFormateado}" style="font-size: 13px; border-radius: 10px; border: 1.5px solid #cbd5e1; padding: 8px 10px; width: 100%; box-sizing: border-box;">
            `;
    card.appendChild(dateGroup);

    // Campo de texto para la solicitud
    const formGroup = document.createElement('div');
    formGroup.style.textAlign = 'left';
    formGroup.innerHTML = `
                <label style="font-weight: 700; font-size: 12px; color: #475569; margin-bottom: 6px; display: block;">¿En qué te podemos ayudar?</label>
                <textarea id="soporte-detalle" class="form-control" placeholder="Describe brevemente el inconveniente o solicitud..." style="font-size: 13px; border-radius: 10px; border: 1.5px solid #cbd5e1; padding: 10px; min-height: 90px; width: 100%; box-sizing: border-box; resize: none;"></textarea>
            `;
    card.appendChild(formGroup);

    // Botones de acción
    const actions = document.createElement('div');
    actions.style.display = 'flex';
    actions.style.gap = '10px';

    const cancelBtn = document.createElement('button');
    cancelBtn.className = 'btn btn-outline-secondary';
    cancelBtn.style.flex = '1';
    cancelBtn.style.fontSize = '13px';
    cancelBtn.style.padding = '10px';
    cancelBtn.style.fontWeight = '700';
    cancelBtn.style.borderRadius = '10px';
    cancelBtn.innerText = 'Cancelar';
    cancelBtn.onclick = () => modal.remove();

    const sendBtn = document.createElement('button');
    sendBtn.className = 'btn btn-success';
    sendBtn.style.flex = '1.3';
    sendBtn.style.fontSize = '13px';
    sendBtn.style.padding = '10px';
    sendBtn.style.fontWeight = '700';
    sendBtn.style.borderRadius = '10px';
    sendBtn.style.background = 'linear-gradient(135deg, #10b981, #059669)';
    sendBtn.style.color = 'white';
    sendBtn.style.border = 'none';
    sendBtn.style.display = 'flex';
    sendBtn.style.alignItems = 'center';
    sendBtn.style.justifyContent = 'center';
    sendBtn.style.gap = '6px';
    sendBtn.innerHTML = '<i class="fab fa-whatsapp"></i> Enviar a WhatsApp';

    sendBtn.onclick = () => {
        const detalle = document.getElementById('soporte-detalle').value.trim();
        const fecha = document.getElementById('soporte-fecha').value;
        if (!detalle) {
            mostrarToast("Por favor describe el incidente", "warning");
            return;
        }
        if (!fecha) {
            mostrarToast("Por favor selecciona una fecha", "warning");
            return;
        }

        // Formatear fecha seleccionada
        const [year, month, day] = fecha.split('-');
        const fechaFormateada = `${day}/${month}/${year}`;

        // Generar mensaje con formato profesional para WhatsApp
        let messageText = `⚠️REPORTE DE INCIDENCIA ⚠️\n`;
        messageText += `DATOS DEL COLABORADOR\n`;
        messageText += `• Nombre: ${empleado.nombre || 'No identificado'}\n`;
        messageText += `• ID Empleado: ${empleado.id || '---'}\n`;
        if (empleado.area) {
            messageText += `• Área: ${empleado.area}\n`;
        }
        messageText += `\nDETALLE DEL CASO\n`;
        messageText += `• Fecha: ${fechaFormateada}\n`;
        messageText += `• Descripción: ${detalle}`;

        const mensajeCodificado = encodeURIComponent(messageText);
        const url = `https://wa.me/${WHATSAPP_NUMBER}?text=${mensajeCodificado}`;
        window.open(url, '_blank');
        modal.remove();
    };

    actions.appendChild(cancelBtn);
    actions.appendChild(sendBtn);
    card.appendChild(actions);

    // Agregar estilos inline de animación
    const style = document.createElement('style');
    style.innerHTML = `
                @keyframes fadeIn {
                    from { opacity: 0; }
                    to { opacity: 1; }
                }
                @keyframes scaleUp {
                    from { transform: scale(0.95); opacity: 0; }
                    to { transform: scale(1); opacity: 1; }
                }
                #soporte-detalle:focus {
                    border-color: #10b981 !important;
                    box-shadow: 0 0 0 3px rgba(16, 185, 129, 0.1) !important;
                    outline: none;
                }
            `;
    document.head.appendChild(style);

    modal.appendChild(card);
    document.body.appendChild(modal);

    // Autofoco en el textarea
    setTimeout(() => {
        document.getElementById('soporte-detalle')?.focus();
    }, 100);
}

function abrirPanelAdmin() {
    window.open('supervisor.html#config-sistema', '_blank');
}

// ========== GUÍA DEL MODO CAMPO ==========
// Solo quien tiene un permiso de campo vigente (período aprobado por un supervisor admin) ve el
// selector OFICINA/CAMPO. En CAMPO registra entrada y salida fuera de la geocerca de la empresa y
// se guarda su ubicación GPS. Al vencer el período debe volver a solicitarlo desde la app.
const distanciaLegible = d => d >= 1000 ? `${Math.round(d / 100) / 10} km` : `${d} m`;

// Perfiles comerciales (lista de Campo > Visita comercial): usan el modo CAMPO, pero se les muestra como «Visita comercial»
function esVisitaComercial() {
    return typeof empleado !== 'undefined' && !!empleado && empleado.visitaComercial === true;
}

// Visita comercial: al marcar ENTRADA se pide el cliente que visita (obligatorio, texto libre). Se sugieren los últimos
// clientes usados en este teléfono para no volver a escribirlos.
function clavesClientesVisita() { return 'tcontrol_clientes_vc_' + (empleado ? empleado.id : ''); }
function ultimosClientesVisita() {
    try { const l = JSON.parse(localStorage.getItem(clavesClientesVisita()) || '[]'); return Array.isArray(l) ? l.filter(x => typeof x === 'string').slice(0, 6) : []; } catch (e) { return []; }
}
function recordarClienteVisita(nombre) {
    try {
        const k = nombre.toLowerCase();
        const l = [nombre].concat(ultimosClientesVisita().filter(x => x.toLowerCase() !== k)).slice(0, 6);
        localStorage.setItem(clavesClientesVisita(), JSON.stringify(l));
    } catch (e) { }
}
function pedirClienteVisita(alAceptar) {
    document.getElementById('modalClienteVisita')?.remove();
    const m = document.createElement('div');
    m.id = 'modalClienteVisita';
    m.style.cssText = 'position: fixed; inset: 0; z-index: 99999; background: rgba(15,23,42,.7); backdrop-filter: blur(6px); display: flex; align-items: center; justify-content: center; padding: 16px;';
    const sug = ultimosClientesVisita();
    m.innerHTML = `<div style="background: #fff; border-radius: 20px; max-width: 420px; width: 100%; box-shadow: 0 20px 40px rgba(0,0,0,.3); overflow: hidden;">
        <div style="background: linear-gradient(135deg,#b45309,#f59e0b); color: #fff; padding: 16px 20px;">
            <div style="font-size: 16px; font-weight: 800;"><i class="fas fa-briefcase"></i> Visita comercial</div>
            <div style="font-size: 12px; opacity: .95;">Antes de registrar tu entrada</div></div>
        <div style="padding: 16px 20px;">
            <label for="cvInput" style="display: block; font-size: 13px; font-weight: 800; color: #0f172a; margin-bottom: 6px;">¿A qué cliente visitas?</label>
            <input id="cvInput" type="text" maxlength="80" autocomplete="off" placeholder="Nombre del cliente o empresa" style="width: 100%; padding: 12px; border-radius: 12px; border: 1.5px solid #cbd5e1; font-size: 15px;">
            ${sug.length ? `<div style="margin-top: 10px; font-size: 11px; font-weight: 800; color: #64748b; text-transform: uppercase;">Usados antes</div>
                <div style="display: flex; flex-wrap: wrap; gap: 6px; margin-top: 6px;">${sug.map((x, i) => `<button type="button" data-cv="${i}" style="border: 1.5px solid #fcd34d; background: #fffbeb; color: #92400e; border-radius: 999px; padding: 6px 12px; font-size: 13px; font-weight: 700;">${escapeHtml(x)}</button>`).join('')}</div>` : ''}
            <div id="cvError" style="display: none; color: #b91c1c; font-size: 12px; font-weight: 700; margin-top: 8px;"></div>
            <button type="button" id="cvOk" style="width: 100%; margin-top: 14px; padding: 13px; border-radius: 12px; border: none; background: #b45309; color: #fff; font-weight: 800; font-size: 14px;">Registrar entrada</button>
            <button type="button" id="cvCancelar" style="width: 100%; margin-top: 8px; padding: 10px; border-radius: 12px; border: 1.5px solid #cbd5e1; background: #fff; color: #334155; font-weight: 700;">Cancelar</button>
        </div></div>`;
    document.body.appendChild(m);
    const inp = m.querySelector('#cvInput');
    const aceptar = (txt) => {
        const v = String(txt == null ? inp.value : txt).replace(/\s+/g, ' ').trim();
        if (v.length < 3) { const e = m.querySelector('#cvError'); e.textContent = 'Escribe el nombre del cliente (mínimo 3 letras).'; e.style.display = 'block'; inp.focus(); return; }
        empleado.clienteVisita = v;
        recordarClienteVisita(v);
        m.remove();
        alAceptar();
    };
    m.querySelectorAll('[data-cv]').forEach(b => b.addEventListener('click', () => aceptar(sug[Number(b.dataset.cv)])));
    m.querySelector('#cvOk').addEventListener('click', () => aceptar());
    inp.addEventListener('keydown', e => { if (e.key === 'Enter') aceptar(); });
    m.querySelector('#cvCancelar').addEventListener('click', () => { m.remove(); empleado.tipoRegistro = ''; });
    setTimeout(() => { try { inp.focus(); } catch (e) { } }, 50);
}

function esCampoAutorizado() {
    if (typeof empleado === 'undefined' || !empleado || empleado.campoAutorizado !== true) return false;
    return !empleado.campoHasta || getLocalHoyStr(new Date()) <= empleado.campoHasta;
}

// Teletrabajo: el personal administrativo habilitado lo elige en la app cuando está fuera de la
// empresa (sin solicitud). La elección vale por el día. Antes del primer uso acepta el aviso de
// protección de datos (LOPDP) sobre su ubicación.
function teletrabajoHabilitado() {
    return typeof empleado !== 'undefined' && !!empleado && empleado.teletrabajoHabilitado === true;
}
function claveTeletrabajo() {
    return `tcontrol_teletrabajo_${empleado.id}_${getLocalHoyStr(new Date())}`;
}
function esTeletrabajoHoy() {
    if (!teletrabajoHabilitado()) return false;
    try { return localStorage.getItem(claveTeletrabajo()) === '1'; } catch (e) { return false; }
}

const AVISO_TELETRABAJO_HTML = `
    <p style="margin: 0 0 10px;"><strong>Responsable:</strong> TCONTROL S.A.</p>
    <p style="margin: 0 0 10px;"><strong>Qué datos se registran:</strong> la ubicación de tu teléfono <strong>aproximada</strong> (latitud y longitud redondeadas a unos 100 m) y su margen de precisión, la distancia a la empresa, la fecha y hora de la marcación y el identificador del dispositivo.</p>
    <p style="margin: 0 0 10px;"><strong>Cuándo:</strong> solo en el momento en que registras tu entrada o salida en teletrabajo. No se guarda tu ubicación durante la jornada ni en otros momentos.</p>
    <p style="margin: 0 0 10px;"><strong>Para qué:</strong> verificar el cumplimiento de la jornada en teletrabajo y calcular tu asistencia y horas trabajadas. No se usa para otros fines.</p>
    <p style="margin: 0 0 10px;"><strong>Base legal:</strong> la relación laboral y tu consentimiento para el uso de la ubicación, según la Ley Orgánica de Protección de Datos Personales.</p>
    <p style="margin: 0 0 10px;"><strong>Quién lo ve:</strong> Talento Humano y los supervisores administradores de TCONTROL. No se comparte con terceros, salvo obligación legal.</p>
    <p style="margin: 0 0 10px;"><strong>Conservación:</strong> el mismo tiempo que los demás registros de asistencia, según la normativa laboral.</p>
    <p style="margin: 0;"><strong>Tus derechos:</strong> puedes pedir acceso, rectificación, eliminación u oposición, o retirar tu consentimiento, escribiendo a <strong>informacion@tcontrolsa.com</strong>. Si no aceptas, puedes seguir registrando tu asistencia en la empresa.</p>`;

function modalTeletrabajoBase(id, cuerpo, pie) {
    document.getElementById(id)?.remove();
    const m = document.createElement('div');
    m.id = id;
    m.style.cssText = 'position: fixed; inset: 0; z-index: 99999; background: rgba(15,23,42,.7); backdrop-filter: blur(6px); display: flex; align-items: center; justify-content: center; padding: 16px;';
    m.innerHTML = `<div style="background: #fff; border-radius: 20px; max-width: 440px; width: 100%; max-height: calc(100vh - 32px); display: flex; flex-direction: column; overflow: hidden; box-shadow: 0 20px 40px rgba(0,0,0,.3);">
        <div style="background: linear-gradient(135deg,#6d28d9,#8b5cf6); color: #fff; padding: 16px 20px; display: flex; justify-content: space-between; align-items: center;">
            <div><div style="font-size: 16px; font-weight: 800;"><i class="fas fa-laptop"></i> Teletrabajo</div>
            <div style="font-size: 12px; opacity: .9;">Aviso de protección de datos personales</div></div>
            <button type="button" data-tt="cerrar" style="background: none; border: none; color: #fff; font-size: 24px; line-height: 1; cursor: pointer;">&times;</button>
        </div>
        <div style="padding: 16px 20px; overflow-y: auto; font-size: 13px; color: #334155; line-height: 1.5;">${cuerpo}</div>
        <div style="padding: 12px 20px 18px; border-top: 1px solid #f1f5f9;">${pie}</div></div>`;
    m.addEventListener('click', e => { if (e.target === m || e.target.closest('[data-tt="cerrar"]')) m.remove(); });
    document.body.appendChild(m);
    return m;
}

window.verAvisoTeletrabajo = function () {
    modalTeletrabajoBase('modalAvisoTeletrabajo', AVISO_TELETRABAJO_HTML,
        '<button type="button" data-tt="cerrar" style="width: 100%; padding: 12px; border-radius: 12px; border: 1.5px solid #cbd5e1; background: #fff; font-weight: 800; color: #334155;">Cerrar</button>');
};

// Elige teletrabajo para hoy; la primera vez pide aceptar el aviso de datos. Con "tipo" continúa el registro.
window.elegirTeletrabajo = function (tipo) {
    if (!teletrabajoHabilitado()) { mostrarToast('No estás habilitado para teletrabajo. Consulta con tu supervisor.', 'warning'); return; }
    // Elegir teletrabajo no registra nada por sí solo: si aún no marcó la entrada, se sigue directo a
    // registrarla (antes solo mostraba un aviso verde y muchos creían que ya habían marcado).
    if (!tipo && typeof estado !== 'undefined' && estado && !estado.tieneSalida) tipo = estado.tieneEntrada ? '' : 'ENTRADA';
    const activar = () => {
        try { localStorage.setItem(claveTeletrabajo(), '1'); } catch (e) { }
        actualizarGuiaCampo();
        if (tipo) iniciarRegistro(tipo);
        else mostrarToast('Modo TELETRABAJO activado. Recuerda registrar tu salida al terminar.', 'info');
    };
    if (empleado.teletrabajoAviso === true) return activar();
    const m = modalTeletrabajoBase('modalAvisoTeletrabajo',
        `<p style="margin: 0 0 12px; font-weight: 700; color: #0f172a;">Para registrar desde fuera de la empresa necesitamos tu ubicación al marcar. Lee cómo la tratamos:</p>${AVISO_TELETRABAJO_HTML}`,
        `<label style="display: flex; gap: 10px; align-items: flex-start; font-size: 13px; color: #0f172a; font-weight: 700; margin-bottom: 12px; cursor: pointer;">
            <input type="checkbox" id="ttAcepto" style="width: 20px; height: 20px; margin-top: 1px; flex: 0 0 20px;"> Leí el aviso y acepto que se registre mi ubicación aproximada al marcar en teletrabajo.</label>
         <div id="ttAvisoError" style="display: none; color: #b91c1c; font-size: 12px; font-weight: 700; margin-bottom: 8px;"></div>
         <button type="button" id="ttAceptarBtn" style="width: 100%; padding: 13px; border-radius: 12px; border: none; background: #6d28d9; color: #fff; font-weight: 800; font-size: 14px;">Aceptar y continuar</button>`);
    m.querySelector('#ttAceptarBtn').addEventListener('click', async () => {
        const err = m.querySelector('#ttAvisoError');
        if (!m.querySelector('#ttAcepto').checked) { err.textContent = 'Marca la casilla para aceptar.'; err.style.display = 'block'; return; }
        const b = m.querySelector('#ttAceptarBtn');
        b.disabled = true; b.innerHTML = '<span class="spinner-border spinner-border-sm"></span> Guardando…';
        try {
            const r = await window.FirebaseBackend.aceptarAvisoTeletrabajo({ empleadoId: empleado.id, dispositivo: (typeof deviceToken !== 'undefined' && deviceToken) || '' });
            if (!r || r.error) throw new Error((r && r.error) || 'No se pudo guardar');
            empleado.teletrabajoAviso = true;
            m.remove();
            activar();
        } catch (e) {
            err.textContent = e.message || String(e); err.style.display = 'block';
            b.disabled = false; b.textContent = 'Aceptar y continuar';
        }
    });
};

window.dejarTeletrabajo = function () {
    try { localStorage.removeItem(claveTeletrabajo()); } catch (e) { }
    actualizarGuiaCampo();
};

function fechaCortaCampo(f) {
    const p = String(f || '').split('-');
    return p.length === 3 ? `${p[2]}/${p[1]}/${p[0]}` : String(f || '');
}

// Estado del permiso bajo el nombre: pendiente (solicitudes antiguas) o aprobado a futuro. El permiso de campo ya no se solicita: llega solo al asignarte a un proyecto de Campo
function campoPermisoHtml() {
    const hoy = getLocalHoyStr(new Date());
    const sol = empleado.campoSolicitud || null;
    const caja = (bg, borde, color, html) => `<div style="margin: 12px auto 0; max-width: 340px; text-align: left; background: ${bg}; border: 1.5px solid ${borde}; border-radius: 12px; padding: 10px 12px; font-size: 12px; color: ${color}; line-height: 1.4;">${html}</div>`;

    if (esCampoAutorizado() || esPersonalExternoApp()) return '';
    if (sol && sol.estado === 'PENDIENTE' && String(sol.hasta || '') >= hoy) {
        return caja('#eff6ff', '#bfdbfe', '#1e3a8a', `
            <strong><i class="fas fa-hourglass-half"></i> Solicitud de campo enviada</strong><br>
            Del ${fechaCortaCampo(sol.desde)} al ${fechaCortaCampo(sol.hasta)} · ${escapeHtml(sol.motivo || '')}<br>
            <span style="color:#475569;">Esperando aprobación de supervisión. Te avisaremos por WhatsApp.</span>`);
    }
    if (sol && sol.estado === 'APROBADA' && String(sol.desde || '') > hoy) {
        return caja('#ecfdf5', '#a7f3d0', '#065f46', `
            <strong><i class="fas fa-calendar-check"></i> ${sol.origen === 'proyecto' ? 'Asignado a un proyecto de campo' : 'Permiso de campo aprobado'}</strong><br>
            Podrás registrar en campo del ${fechaCortaCampo(sol.desde)} al ${fechaCortaCampo(sol.hasta)}.${sol.origen === 'proyecto' && sol.motivo ? '<br><span style="color:#047857;">' + escapeHtml(sol.motivo) + '</span>' : ''}`);
    }
    return '';
}

// El personal de servicios externos no usa permiso de campo (decisión 2026-11-09)
const esPersonalExternoApp = () => String((empleado && empleado.tipoPersonal) || '').toUpperCase() === 'EXTERNO';

// Modo de trabajo automático: con permiso de campo vigente y GPS a más de RADIO_METROS de la
// empresa se registra en CAMPO; en cualquier otro caso, en OFICINA. El colaborador no elige.
function modoAutomatico() {
    const u = evaluarUbicacion();
    // Eligió teletrabajo hoy: fuera de la empresa (o con GPS impreciso) registra en TELETRABAJO
    if (esTeletrabajoHoy() && u.estado !== 'SIN_GPS' && u.estado !== 'DENTRO') return 'TELETRABAJO';
    // Solo CAMPO cuando el GPS confirma que está fuera (con una lectura imprecisa no se decide)
    return esCampoAutorizado() && u.estado === 'FUERA' ? 'CAMPO' : 'OFICINA';
}

// Se llama con cada lectura de GPS: fija el modo y repinta lo que depende de la ubicación
function actualizarGuiaCampo() {
    currentMode = modoAutomatico();
    if (typeof empleado === 'undefined' || !empleado) return;
    const el = document.getElementById('panelUbicacion');
    if (el) {
        const html = panelUbicacionHtml();
        if (el.dataset.html !== html) { el.innerHTML = html; el.dataset.html = html; }
    }
    actualizarBotonPrincipal();
}

// ========== PANEL DE UBICACIÓN (pantalla de inicio) ==========
// Un solo lugar que explica qué pasa con la ubicación y qué puede hacer el colaborador:
//   buscando GPS → afinando → en la empresa (OFICINA) → fuera: teletrabajo, campo o ausencia justificada.
// El botón principal se bloquea con un mensaje mientras no pueda usarse, en lugar de fallar al tocarlo.
const TIPOS_AUSENCIA_DIA = ['VACACIONES', 'VACACION', 'PERMISO_PERSONAL', 'PERMISO_MEDICO', 'FALTA_JUSTIFICADA', 'PERMISO', 'CALAMIDAD'];
let _esperaUbicDesde = 0;      // desde cuándo se está esperando una lectura útil (para mostrar ayuda)
let _midiendoHasta = 0;        // "Volver a medir": muestra que se está midiendo

// Estado del día guardado en el teléfono: vacaciones o permisos de día completo ya aprobados. Así «Inicio» sabe
// desde el primer instante que hoy no toca marcar, sin esperar la carga de registros ni pedir ubicación.
const TIPOS_AUSENCIA_APROBADA = ['VACACIONES', 'PERMISO_PERSONAL', 'PERMISO_MEDICO'];
let _ausenciasAprobadasEn = 0;
let _firmaEstadoHoyPintado = '';   // tipo de ausencia con el que se pintó Inicio por última vez
function ausenciaGuardadaHoy() {
    if (typeof empleado === 'undefined' || !empleado || !empleado.id) return null;
    const hoy = getLocalHoyStr(new Date());
    try {
        const lista = JSON.parse(localStorage.getItem(`tcontrol_ausencias_${empleado.id}`) || '[]');
        const a = lista.find(x => TIPOS_AUSENCIA_APROBADA.includes(x.tipo) && (x.fechas || []).includes(hoy));
        return a ? { tipo: a.tipo, detalle: '' } : null;
    } catch (e) { return null; }
}
// Trae de Firestore las solicitudes de día completo ya aprobadas y las guarda; si cambió lo de hoy, repinta Inicio
async function actualizarAusenciasAprobadas() {
    try {
        if (!empleado || !empleado.id || !window.firebase || !firebase.firestore) return;
        if (Date.now() - _ausenciasAprobadasEn < 5 * 60 * 1000) return;
        _ausenciasAprobadasEn = Date.now();
        const antes = JSON.stringify(ausenciaGuardadaHoy());
        const snap = await firebase.firestore().collection('solicitudes_permiso').where('empleadoId', '==', String(empleado.id)).get();
        const hoy = getLocalHoyStr(new Date());
        const lista = snap.docs.map(d => d.data())
            .filter(x => x.modalidad !== 'HORAS' && ['APROBADA', 'REGISTRADA'].includes(x.estado) && TIPOS_AUSENCIA_APROBADA.includes(x.tipo))
            .map(x => ({ tipo: x.tipo, fechas: (x.fechas || []).filter(f => f >= hoy).slice(0, 62) }))
            .filter(x => x.fechas.length);
        localStorage.setItem(`tcontrol_ausencias_${empleado.id}`, JSON.stringify(lista));
        if (JSON.stringify(ausenciaGuardadaHoy()) !== antes && currentPage === 'home' && !(estado && (estado.tieneEntrada || estado.tieneSalida))
            && !document.querySelector('#mainContent .falta-chk')) renderHomePage();
    } catch (e) { console.warn('Ausencias aprobadas no actualizadas:', e.message || e); }
}

function ausenciaReportadaHoy() {
    if (typeof empleado === 'undefined' || !empleado || !empleado.id) return false;
    if (ausenciaGuardadaHoy()) return true;
    const hoy = getLocalHoyStr(new Date());
    try {
        const p = JSON.parse(localStorage.getItem(`tcontrol_reporte_fuera_${empleado.id}_${hoy}`) || 'null');
        if (p && TIPOS_AUSENCIA_DIA.includes(String(p.tipo || '').toUpperCase())) return true;
    } catch (e) { }
    return Array.isArray(registrosCompletos) && registrosCompletos.some(r => {
        const f = getVal(r, 'fecha', 0) || r.fecha || r[0];
        const t = String(getVal(r, 'tipo', 3) || r.tipo || r[3] || '').toUpperCase();
        return f === hoy && TIPOS_AUSENCIA_DIA.includes(t);
    });
}

function asegurarEstilosPanelUbic() {
    if (document.getElementById('estilosPanelUbic')) return;
    const s = document.createElement('style');
    s.id = 'estilosPanelUbic';
    s.textContent = `
      .pu-card { margin: 12px 0 8px; background: #fff; border: 1.5px solid #e2e8f0; border-radius: 16px; padding: 14px; text-align: left; box-shadow: 0 4px 14px rgba(15,23,42,.05); animation: puAparece .3s ease; }
      .pu-cab { display: flex; gap: 12px; align-items: center; }
      .pu-icono { position: relative; width: 42px; height: 42px; flex: 0 0 42px; border-radius: 12px; display: grid; place-items: center; font-size: 18px; }
      .pu-titulo { font-size: 14px; font-weight: 800; color: #0f172a; line-height: 1.25; }
      .pu-sub { font-size: 12px; color: #64748b; margin-top: 2px; line-height: 1.35; }
      .pu-radar::before, .pu-radar::after { content: ''; position: absolute; inset: 0; border-radius: 12px; border: 2px solid currentColor; opacity: 0; animation: puRadar 1.8s ease-out infinite; }
      .pu-radar::after { animation-delay: .9s; }
      .pu-barra { height: 5px; border-radius: 3px; background: #e2e8f0; overflow: hidden; margin-top: 10px; }
      .pu-barra span { display: block; height: 100%; width: 40%; border-radius: 3px; background: currentColor; animation: puBarra 1.4s ease-in-out infinite; }
      .pu-opciones { display: flex; flex-direction: column; gap: 8px; margin-top: 12px; }
      .pu-op { display: flex; gap: 12px; align-items: center; width: 100%; text-align: left; background: #fff; border: 1.5px solid #e2e8f0; border-radius: 14px; padding: 11px 12px; cursor: pointer; font: inherit; color: #0f172a; transition: border-color .15s, background .15s, transform .1s; animation: puAparece .3s ease both; }
      .pu-op:nth-child(2) { animation-delay: .05s; } .pu-op:nth-child(3) { animation-delay: .1s; } .pu-op:nth-child(4) { animation-delay: .15s; }
      .pu-op:active { transform: scale(.98); }
      .pu-op[disabled] { cursor: default; opacity: .75; }
      .pu-op > i:first-child { width: 38px; height: 38px; flex: 0 0 38px; border-radius: 11px; display: grid; place-items: center; font-size: 16px; }
      .pu-op span { flex: 1; line-height: 1.3; }
      .pu-op strong { display: block; font-size: 13.5px; }
      .pu-op small { display: block; font-size: 11.5px; color: #64748b; }
      .pu-op > i:last-child { color: #94a3b8; font-size: 12px; }
      .pu-chip { margin: 12px 0 8px; display: flex; gap: 10px; align-items: center; text-align: left; border-radius: 14px; padding: 10px 12px; border: 1.5px solid; animation: puAparece .3s ease; }
      .pu-chip i { font-size: 18px; }
      .pu-chip b { display: block; font-size: 13px; }
      .pu-chip small { display: block; font-size: 11.5px; opacity: .85; line-height: 1.35; }
      .pu-link { background: none; border: none; padding: 0; font: inherit; font-size: 11.5px; font-weight: 800; text-decoration: underline; cursor: pointer; color: inherit; }
      .pu-ayuda { margin-top: 10px; font-size: 11.5px; color: #92400e; background: #fffbeb; border-radius: 10px; padding: 8px 10px; line-height: 1.4; animation: puAparece .3s ease; }
      .btn-main-action.pu-bloqueado { filter: grayscale(.55); opacity: .72; cursor: not-allowed; }
      .btn-main-action.pu-elegir { background: linear-gradient(135deg,#ea580c,#f97316) !important; }
      .pu-compacta { display: flex; gap: 12px; align-items: center; width: 100%; font: inherit; cursor: pointer; border-color: #fed7aa; }
      .pu-compacta > span { flex: 1; display: flex; flex-direction: column; }
      .pu-modal { position: fixed; inset: 0; z-index: 99990; background: rgba(15,23,42,.55); backdrop-filter: blur(3px); display: flex; align-items: flex-end; justify-content: center; animation: puFondo .2s ease; }
      .pu-hoja { width: 100%; max-width: 460px; max-height: 88vh; overflow-y: auto; background: #fff; border-radius: 22px 22px 0 0; padding: 10px 16px 22px; text-align: left; box-shadow: 0 -10px 30px rgba(0,0,0,.2); animation: puSube .28s cubic-bezier(.2,.9,.3,1.1); }
      .pu-asa { width: 42px; height: 5px; border-radius: 3px; background: #e2e8f0; margin: 0 auto 12px; }
      .pu-x { width: 36px; height: 36px; flex: 0 0 36px; border: none; border-radius: 10px; background: #f1f5f9; color: #475569; font-size: 22px; line-height: 1; cursor: pointer; }
      .pu-modal.pu-saliendo { animation: puFondoSale .18s ease forwards; }
      .pu-modal.pu-saliendo .pu-hoja { animation: puBaja .18s ease forwards; }
      @media (min-width: 600px) { .pu-modal { align-items: center; } .pu-hoja { border-radius: 22px; } .pu-asa { display: none; } }
      @keyframes puFondo { from { opacity: 0; } to { opacity: 1; } }
      @keyframes puFondoSale { to { opacity: 0; } }
      @keyframes puSube { from { transform: translateY(40px); opacity: 0; } to { transform: none; opacity: 1; } }
      @keyframes puBaja { to { transform: translateY(40px); opacity: 0; } }
      @keyframes puRadar { 0% { transform: scale(.7); opacity: .7; } 100% { transform: scale(1.6); opacity: 0; } }
      @keyframes puBarra { 0% { transform: translateX(-100%); } 100% { transform: translateX(250%); } }
      @keyframes puAparece { from { opacity: 0; transform: translateY(6px); } to { opacity: 1; transform: none; } }
      @media (prefers-reduced-motion: reduce) { .pu-modal, .pu-hoja, .pu-card, .pu-op, .pu-chip, .pu-ayuda, .pu-radar::before, .pu-radar::after, .pu-barra span { animation: none !important; } }`;
    document.head.appendChild(s);
}

function panelUbicacionHtml() {
    if (typeof empleado === 'undefined' || !empleado || !empleado.id) return '';
    if (estado && estado.tieneSalida) return '';                       // jornada terminada
    if (!(estado && estado.tieneEntrada) && ausenciaReportadaHoy()) return '';   // ya reportó su ausencia
    asegurarEstilosPanelUbic();
    const u = evaluarUbicacion();
    const conEntrada = Boolean(estado && estado.tieneEntrada);
    const km = d => d >= 1000 ? `${(d / 1000).toFixed(1)} km` : `${Math.round(d)} m`;
    const espera = ['SIN_GPS', 'INCIERTO'].includes(u.estado) && currentMode !== 'TELETRABAJO';
    if (espera && !_esperaUbicDesde) _esperaUbicDesde = Date.now();
    if (!espera) _esperaUbicDesde = 0;
    const segs = _esperaUbicDesde ? (Date.now() - _esperaUbicDesde) / 1000 : 0;
    const chip = (bg, borde, color, icono, titulo, detalle) => `<div class="pu-chip" style="background:${bg}; border-color:${borde}; color:${color};"><i class="fas ${icono}"></i><div><b>${titulo}</b><small>${detalle}</small></div></div>`;
    const op = (accion, icono, fondo, color, titulo, sub, deshab) => `<button type="button" class="pu-op" ${deshab ? 'disabled' : `onclick="${accion}"`}><i class="fas ${icono}" style="background:${fondo}; color:${color};"></i><span><strong>${titulo}</strong><small>${sub}</small></span>${deshab ? '' : '<i class="fas fa-chevron-right"></i>'}</button>`;
    const guardia = '<i class="fas fa-shield-alt"></i> Si estás en la empresa y no mejora, registra en la <strong>terminal del guardia</strong> en portería.';

    // 1) Sin lectura todavía
    if (u.estado === 'SIN_GPS') {
        if (window._gpsDenegado) {
            return `<div class="pu-card" style="border-color:#fecaca;"><div class="pu-cab"><div class="pu-icono" style="background:#fef2f2; color:#dc2626;"><i class="fas fa-ban"></i></div>
                <div><div class="pu-titulo">La ubicación está desactivada</div><div class="pu-sub">Actívala en tu teléfono y permite que esta app la use. Sin ubicación no se puede registrar.</div></div></div>
                <div class="pu-opciones">${op('window.reintentarUbicacion()', 'fa-sync-alt', '#eff6ff', '#2563eb', 'Ya la activé: volver a intentar', 'Pediremos tu ubicación de nuevo')}</div>
                <div class="pu-ayuda">${guardia}</div></div>`;
        }
        return `<div class="pu-card"><div class="pu-cab"><div class="pu-icono pu-radar" style="background:#eff6ff; color:#2563eb;"><i class="fas fa-location-crosshairs"></i></div>
            <div><div class="pu-titulo">Buscando tu ubicación…</div><div class="pu-sub">Mantén activada la ubicación del teléfono. Suele tardar unos segundos.</div></div></div>
            <div class="pu-barra" style="color:#2563eb;"><span></span></div>${segs > 25 ? `<div class="pu-ayuda">${guardia}</div>` : ''}</div>`;
    }

    // 2) Ya eligió teletrabajo hoy
    if (esTeletrabajoHoy()) {
        if (currentMode === 'TELETRABAJO') {
            const faltaEntrada = !(estado && estado.tieneEntrada);
            return chip('#f5f3ff', '#c4b5fd', '#5b21b6', 'fa-laptop', faltaEntrada ? 'Teletrabajo · falta registrar tu entrada ↓' : 'Hoy trabajas desde casa (TELETRABAJO)',
                `Se guarda tu ubicación aproximada solo al marcar. <button type="button" class="pu-link" onclick="window.verAvisoTeletrabajo()">Aviso de datos</button> · <button type="button" class="pu-link" onclick="window.dejarTeletrabajo()">Cambiar</button>`);
        }
        return chip('#f0fdf4', '#bbf7d0', '#166534', 'fa-building', 'Estás en la empresa: se registra en OFICINA', 'Elegiste teletrabajo, pero como estás aquí se registra como presencial.');
    }

    // 3) Lectura imprecisa: afinando
    if (u.estado === 'INCIERTO') {
        return `<div class="pu-card"><div class="pu-cab"><div class="pu-icono pu-radar" style="background:#fffbeb; color:#d97706;"><i class="fas fa-satellite-dish"></i></div>
            <div><div class="pu-titulo">Afinando tu ubicación…</div><div class="pu-sub">Margen actual ±${u.acc} m. Quédate quieto unos segundos con la ubicación precisa activada.</div></div></div>
            <div class="pu-barra" style="color:#d97706;"><span></span></div>
            ${segs > 20 ? `<div class="pu-ayuda">Acércate a una ventana o activa el Wi-Fi para mejorar la señal.<br>${guardia}</div>` : ''}
            ${segs > 20 && teletrabajoHabilitado() ? `<div class="pu-opciones">${op('window.elegirTeletrabajo()', 'fa-laptop', '#f5f3ff', '#6d28d9', 'Estoy trabajando desde casa', 'Registrar en teletrabajo')}</div>` : ''}</div>`;
    }

    // 4) En la empresa
    if (u.estado === 'DENTRO') {
        return chip('#f0fdf4', '#bbf7d0', '#166534', 'fa-check-circle', 'Estás en la empresa', 'Tu registro será presencial (OFICINA). Ya puedes marcar.') + campoPermisoHtml();
    }

    // 5) Fuera, con permiso de campo vigente
    if (currentMode === 'CAMPO') {
        if (esVisitaComercial()) return chip('#fffbeb', '#fcd34d', '#92400e', 'fa-briefcase', 'Registrarás como VISITA COMERCIAL', `Estás a ${km(u.dist)} de la empresa. Marca tu entrada y tu salida como siempre.`);
        return chip('#fffbeb', '#fcd34d', '#92400e', 'fa-truck-pickup', 'Registrarás en CAMPO', `Estás a ${km(u.dist)} de la empresa · permiso hasta el ${fechaCortaCampo(empleado.campoHasta)}.`);
    }

    // 6) Fuera, sin modo: tarjeta compacta; las opciones van en una ventana emergente
    const midiendo = Date.now() < _midiendoHasta;
    if (midiendo) {
        return `<div class="pu-card"><div class="pu-cab"><div class="pu-icono pu-radar" style="background:#f1f5f9; color:#475569;"><i class="fas fa-location-crosshairs"></i></div>
            <div><div class="pu-titulo">Midiendo tu ubicación…</div><div class="pu-sub">Espera unos segundos.</div></div></div><div class="pu-barra" style="color:#475569;"><span></span></div></div>`;
    }
    if (!_opcionesFueraVistas && !document.getElementById('modalOpcionesFuera')) {
        _opcionesFueraVistas = true;                       // se abre sola una vez; luego, con el botón
        setTimeout(() => {
            if (cargandoRegistros) { _opcionesFueraVistas = false; return; }   // primero saber si hoy ya tiene un estado (vacaciones, permiso)
            if (evaluarUbicacion().estado === 'FUERA' && currentMode === 'OFICINA') window.abrirOpcionesFuera();
        }, 400);
    }
    return `<button type="button" class="pu-card pu-compacta" onclick="window.abrirOpcionesFuera()">
        <div class="pu-icono" style="background:#fff7ed; color:#ea580c;"><i class="fas fa-map-marker-alt"></i></div>
        <span><span class="pu-titulo">Estás fuera de la empresa</span><span class="pu-sub">A ${km(u.dist)} · Toca para elegir qué ocurre hoy</span></span>
        <i class="fas fa-chevron-right" style="color:#ea580c;"></i></button>`;
}

let _opcionesFueraVistas = false;
function puOpcion(accion, icono, fondo, color, titulo, sub, deshab) {
    return `<button type="button" class="pu-op" ${deshab ? 'disabled' : `onclick="window.cerrarOpcionesFuera(); ${accion}"`}><i class="fas ${icono}" style="background:${fondo}; color:${color};"></i><span><strong>${titulo}</strong><small>${sub}</small></span>${deshab ? '' : '<i class="fas fa-chevron-right"></i>'}</button>`;
}

// Ventana con lo que puede hacer quien está fuera de la empresa. Con "tipo" (tocó Entrada/Salida),
// al elegir teletrabajo continúa directamente con el registro.
window.abrirOpcionesFuera = function (tipo) {
    if (typeof empleado === 'undefined' || !empleado || !empleado.id) return;
    asegurarEstilosPanelUbic();
    document.getElementById('modalOpcionesFuera')?.remove();
    const u = evaluarUbicacion();
    const conEntrada = Boolean(estado && estado.tieneEntrada);
    const km = d => d == null ? '' : d >= 1000 ? `${(d / 1000).toFixed(1)} km` : `${Math.round(d)} m`;
    const sol = empleado.campoSolicitud || null;
    const hoy = getLocalHoyStr(new Date());
    const sigue = tipo ? `'${tipo}'` : (conEntrada ? "'SALIDA'" : '');
    const opciones = [];
    if (teletrabajoHabilitado()) {
        opciones.push(puOpcion(`window.elegirTeletrabajo(${sigue})`, 'fa-laptop', '#f5f3ff', '#6d28d9', conEntrada ? 'Trabajé desde casa' : 'Trabajo desde casa',
            conEntrada ? 'Registrar mi salida en teletrabajo' : 'Registrar mi jornada en teletrabajo'));
    }
    if (!conEntrada && !esPersonalExternoApp()) {
        if (sol && sol.estado === 'PENDIENTE' && String(sol.hasta || '') >= hoy) {
            opciones.push(puOpcion('', 'fa-hourglass-half', '#eff6ff', '#2563eb', 'Trabajo en campo: solicitud enviada', `Del ${fechaCortaCampo(sol.desde)} al ${fechaCortaCampo(sol.hasta)} · esperando aprobación. Te avisaremos por WhatsApp.`, true));
        } else if (sol && sol.estado === 'APROBADA' && String(sol.desde || '') > hoy) {
            opciones.push(puOpcion('', 'fa-calendar-check', '#ecfdf5', '#047857', 'Trabajo en campo: aprobado', `Podrás registrar en campo desde el ${fechaCortaCampo(sol.desde)}.`, true));
        }
        opciones.push(puOpcion('window.abrirModalReporteFueraArea()', 'fa-calendar-xmark', '#eff6ff', '#1d4ed8', 'Hoy no vengo', 'Vacación, permiso personal o médico, falta justificada'));
    }
    opciones.push(puOpcion('window.reintentarUbicacion()', 'fa-location-crosshairs', '#f1f5f9', '#475569', 'Estoy en la empresa', 'Volver a medir mi ubicación'));
    const m = document.createElement('div');
    m.id = 'modalOpcionesFuera';
    m.className = 'pu-modal';
    m.innerHTML = `<div class="pu-hoja" role="dialog" aria-modal="true">
        <div class="pu-asa"></div>
        <div class="pu-cab"><div class="pu-icono" style="background:#fff7ed; color:#ea580c;"><i class="fas fa-map-marker-alt"></i></div>
          <div style="flex:1;"><div class="pu-titulo">Estás fuera de la empresa</div><div class="pu-sub">${u.dist != null ? `A ${km(u.dist)} · ` : ''}${conEntrada ? 'Para registrar tu salida aquí, elige una opción.' : '¿Qué ocurre hoy?'}</div></div>
          <button type="button" class="pu-x" onclick="window.cerrarOpcionesFuera()" aria-label="Cerrar">&times;</button></div>
        <div class="pu-opciones">${opciones.join('')}</div>
        ${conEntrada ? '<div class="pu-ayuda"><i class="fas fa-shield-alt"></i> Si estás en la empresa y no mejora, registra en la <strong>terminal del guardia</strong> en portería.</div>' : ''}
      </div>`;
    m.addEventListener('click', e => { if (e.target === m) window.cerrarOpcionesFuera(); });
    document.body.appendChild(m);
};
window.cerrarOpcionesFuera = function () {
    const m = document.getElementById('modalOpcionesFuera');
    if (!m) return;
    m.classList.add('pu-saliendo');
    setTimeout(() => m.remove(), 180);
};

// Bloquea el botón principal mientras no pueda usarse, con un texto que dice por qué. Fuera de la
// empresa sin modo, el botón abre las opciones.
function actualizarBotonPrincipal() {
    const b = document.getElementById('btnMainAction');
    if (!b || !['ENTRADA', 'SALIDA', 'RETORNO_CAMPO'].includes(b.dataset.tipo)) return;
    const tipoEl = b.querySelector('.btn-type');
    if (!tipoEl) return;
    if (!b.dataset.orig) b.dataset.orig = tipoEl.innerHTML;
    const u = evaluarUbicacion();
    const sinGps = u.estado === 'SIN_GPS';
    const fuera = u.estado === 'FUERA' && currentMode === 'OFICINA';
    b.disabled = sinGps;
    b.classList.toggle('pu-bloqueado', sinGps);
    b.classList.toggle('pu-elegir', fuera);
    const html = sinGps ? '<i class="fas fa-spinner fa-spin"></i> BUSCANDO UBICACIÓN…'
        : fuera ? '<i class="fas fa-list-ul"></i> FUERA DE LA EMPRESA · ELEGIR'
        : b.dataset.orig;
    if (tipoEl.innerHTML !== html) tipoEl.innerHTML = html;
}

window.reintentarUbicacion = function () {
    window._gpsDenegado = false;
    _midiendoHasta = Date.now() + 15000;
    solicitarPermisoGPS();
    actualizarGuiaCampo();
    setTimeout(actualizarGuiaCampo, 15200);
};

// La ayuda que aparece con el tiempo necesita repintarse aunque no lleguen lecturas nuevas
setInterval(() => { if (typeof currentPage !== 'undefined' && currentPage === 'home' && document.visibilityState === 'visible') actualizarGuiaCampo(); }, 5000);

// ========== FUNCIONES DE DISTANCIA ==========
// Con poca señal el celular entrega primero una ubicación aproximada (antenas/Wi-Fi) con cientos de
// metros de error: compararla como exacta dejaba "fuera del área" a personas que estaban dentro.
// Se usa la precisión de cada lectura:
//   DENTRO   lectura razonable (≤ GPS_PRECISION_MAX) y a ≤ radio + tolerancia (error, hasta GPS_TOLERANCIA_MAX)
//   FUERA    aun restando el error queda más lejos que el radio
//   INCIERTO lo demás: no se registra ni se ofrece reportar ausencia; se espera una lectura mejor
const GPS_TOLERANCIA_MAX = 100;
const GPS_PRECISION_MAX = 150;
const GPS_LECTURA_VIGENTE_MS = 20000;

function evaluarUbicacion(p = posicion) {
    const lat = parseFloat(p && p.lat), lng = parseFloat(p && p.lng);
    if (!p || isNaN(lat) || isNaN(lng)) return { estado: 'SIN_GPS', dist: null, acc: null };
    const dist = Math.round(calcularDistancia(lat, lng, LAT_EMPRESA, LNG_EMPRESA));
    const acc = Math.round(Number(p.precision) > 0 ? Number(p.precision) : 50);
    if (acc <= GPS_PRECISION_MAX && dist <= RADIO_METROS + Math.min(acc, GPS_TOLERANCIA_MAX)) return { estado: 'DENTRO', dist, acc };
    if (dist - acc > RADIO_METROS) return { estado: 'FUERA', dist, acc };
    return { estado: 'INCIERTO', dist, acc };
}

function verificarDistanciaEmpresa(silencioso = false) {
    actualizarGuiaCampo();
    const u = evaluarUbicacion();
    window._ubicacion = u;
    const tieneMarcacionHoy = Boolean(typeof estado !== 'undefined' && estado && (estado.tieneEntrada || estado.tieneSalida));
    const cardFuera = document.getElementById('contenedorBotonFueraArea');
    const mostrarCard = v => { if (cardFuera) cardFuera.style.display = v ? 'block' : 'none'; };

    if (u.estado === 'SIN_GPS') {
        if (!silencioso) mostrarToast('Obteniendo ubicación...', 'info');
        mostrarCard(false);
        return false;
    }
    window._distanciaFuera = u.dist;

    if (currentMode === 'TELETRABAJO') {
        // Eligió teletrabajo: se registra desde donde esté (se guarda la ubicación aproximada)
        window._estaFueraArea = false;
        mostrarCard(false);
        return true;
    }

    if (currentMode === 'CAMPO') {
        // modoAutomatico solo da CAMPO con permiso vigente y GPS que confirma que está fuera
        if (!esCampoAutorizado()) {
            if (!silencioso) mostrarToast('No tienes un permiso de campo vigente. Se activa solo cuando constas en la cuadrilla de un proyecto; si falta, pide a TTHH que te agregue.', 'error');
            return false;
        }
        window._estaFueraArea = true;
        mostrarCard(false); // En CAMPO se registra con Entrada/Salida: el reporte de "fuera de área" no aplica
        const indCampo = document.getElementById('distanceIndicator');
        if (indCampo) {
            indCampo.textContent = `${esVisitaComercial() ? '💼 Visita comercial' : '🚗 En campo'} · a ${distanciaLegible(u.dist)} de la empresa`;
            indCampo.classList.remove('hidden');
        }
        return true;
    }

    const indicator = document.getElementById('distanceIndicator');
    if (indicator) {
        indicator.textContent = `📍 ${distanciaLegible(u.dist)} ±${u.acc} m / ${RADIO_METROS} m`;
        // Dentro del área no hace falta mostrarlo de continuo: solo se enseña la primera vez
        if (u.estado === 'DENTRO' && window._indDentroVisto) indicator.classList.add('hidden');
        else indicator.classList.remove('hidden');
    }

    if (u.estado === 'DENTRO') {
        if (indicator && !window._indDentroVisto) { window._indDentroVisto = true; setTimeout(() => indicator.classList.add('hidden'), 3000); }
        window._estaFueraArea = false;
        mostrarCard(false);
        return true;
    }
    if (u.estado === 'FUERA') {
        window._estaFueraArea = true;
        // La opción de reporte solo se muestra si el colaborador NO ha registrado asistencia hoy
        mostrarCard(!tieneMarcacionHoy);
        if (!silencioso) mostrarToast(`❌ Fuera del área de la empresa (${u.dist} m)`, 'error');
        return false;
    }
    // INCIERTO: ni dentro ni fuera; no se ofrece reportar ausencia
    window._estaFueraArea = false;
    mostrarCard(false);
    if (!silencioso) mostrarToast(`📡 Ubicación imprecisa (±${u.acc} m). Espera unos segundos…`, 'warning');
    return false;
}

// Espera una lectura que permita decidir (DENTRO o FUERA), hasta maxMs, mostrando el margen actual
function esperarUbicacionDecisiva(maxMs = 20000) {
    const fresca = () => posicion.ts && Date.now() - posicion.ts < GPS_LECTURA_VIGENTE_MS;
    const decisiva = u => fresca() && (u.estado === 'DENTRO' || u.estado === 'FUERA' || (esTeletrabajoHoy() && u.estado === 'INCIERTO'));
    let u = evaluarUbicacion();
    if (decisiva(u)) return Promise.resolve(u);
    return new Promise(resolve => {
        document.getElementById('overlayUbicacion')?.remove();
        const ov = document.createElement('div');
        ov.id = 'overlayUbicacion';
        ov.style.cssText = 'position: fixed; inset: 0; z-index: 99998; background: rgba(15,23,42,.6); backdrop-filter: blur(4px); display: flex; align-items: center; justify-content: center; padding: 16px;';
        ov.innerHTML = `<div style="background: #fff; border-radius: 18px; padding: 22px 24px; max-width: 320px; width: 100%; text-align: center; box-shadow: 0 20px 40px rgba(0,0,0,.25);">
            <div class="spinner-border text-primary" role="status" style="width: 2.4rem; height: 2.4rem;"></div>
            <div style="font-weight: 800; color: #0f172a; margin-top: 12px;">Verificando tu ubicación…</div>
            <div id="overlayUbicacionTxt" style="font-size: 12.5px; color: #64748b; margin-top: 6px;">Mantén el teléfono quieto unos segundos.</div></div>`;
        document.body.appendChild(ov);
        solicitarPermisoGPS();
        const fin = Date.now() + maxMs;
        const iv = setInterval(() => {
            u = evaluarUbicacion();
            const txt = document.getElementById('overlayUbicacionTxt');
            if (txt && u.acc) txt.textContent = `Precisión actual: ±${u.acc} m. Mantén el teléfono quieto unos segundos.`;
            if (decisiva(u) || Date.now() > fin) {
                clearInterval(iv);
                ov.remove();
                resolve(u);
            }
        }, 500);
    });
}

// Antes de registrar: lectura decisiva; si no permite registrar, explica qué hacer (nunca reporta ausencia sola)
async function asegurarUbicacionParaRegistrar(tipo) {
    if (verificarDistanciaEmpresa(true) && posicion.ts && Date.now() - posicion.ts < GPS_LECTURA_VIGENTE_MS) return true;
    const u = await esperarUbicacionDecisiva();
    if (verificarDistanciaEmpresa(true)) return true;
    mostrarAvisoUbicacion(u, tipo);
    return false;
}

function mostrarAvisoUbicacion(u, tipo) {
    document.getElementById('modalAvisoUbicacion')?.remove();
    const sinMarcacion = !(typeof estado !== 'undefined' && estado && (estado.tieneEntrada || estado.tieneSalida));
    const fuera = u && u.estado === 'FUERA';
    const m = d => d >= 1000 ? `${(d / 1000).toFixed(1)} km` : `${d} m`;
    const btn = (accion, texto, estilo) => `<button type="button" data-aviso="${accion}" style="width: 100%; padding: 11px 14px; border-radius: 12px; font-weight: 800; font-size: 13px; border: ${estilo === 'prim' ? 'none' : '1.5px solid #cbd5e1'}; background: ${estilo === 'prim' ? '#2563eb' : '#fff'}; color: ${estilo === 'prim' ? '#fff' : '#334155'}; margin-top: 8px;">${texto}</button>`;
    const modal = document.createElement('div');
    modal.id = 'modalAvisoUbicacion';
    modal.style.cssText = 'position: fixed; inset: 0; z-index: 99999; background: rgba(15,23,42,.7); backdrop-filter: blur(6px); display: flex; align-items: center; justify-content: center; padding: 16px;';
    modal.innerHTML = `<div style="background: #fff; border-radius: 20px; max-width: 400px; width: 100%; overflow: hidden; box-shadow: 0 20px 40px rgba(0,0,0,.3);">
        <div style="background: ${fuera ? 'linear-gradient(135deg,#b91c1c,#ef4444)' : 'linear-gradient(135deg,#b45309,#f59e0b)'}; color: #fff; padding: 16px 20px;">
            <div style="font-size: 16px; font-weight: 800;">${fuera ? '📍 Estás fuera del área de registro' : '📡 No pudimos confirmar tu ubicación'}</div>
            <div style="font-size: 12px; opacity: .9; margin-top: 2px;">${u && u.dist != null ? `A ${m(u.dist)} de la empresa · margen ±${u.acc} m` : 'Sin lectura de GPS'}</div>
        </div>
        <div style="padding: 16px 20px 20px; font-size: 13px; color: #334155; line-height: 1.5;">
            ${fuera
            ? `<p style="margin: 0 0 6px;">Para registrar tu ${tipo === 'SALIDA' ? 'salida' : 'entrada'} debes estar en las instalaciones (radio de ${RADIO_METROS} m).</p>
               <p style="margin: 0; color: #64748b;">Si estás en la empresa, activa la <strong>ubicación precisa</strong> y toca <strong>Reintentar</strong>.</p>
               ${tipo === 'ENTRADA' && !esCampoAutorizado() && !esPersonalExternoApp() ? '<p style="margin: 8px 0 0; color: #64748b;">¿Trabajas en campo? El permiso se activa solo cuando estás asignado a un proyecto de campo; si no lo tienes, consulta con Talento Humano.</p>' : ''}`
            : `<p style="margin: 0 0 6px;">La señal de ubicación de tu teléfono es débil y no permite saber si estás en la empresa.</p>
               <ol style="margin: 0 0 6px; padding-left: 18px;"><li>Activa la ubicación <strong>precisa / alta precisión</strong> y el <strong>Wi-Fi</strong>.</li>
               <li>Acércate a una ventana o a un lugar abierto y toca <strong>Reintentar</strong>.</li></ol>
               <p style="margin: 0; font-weight: 700; color: #92400e;"><i class="fas fa-shield-alt"></i> Si no se corrige, registra tu marcación en la <strong>terminal del guardia</strong> en portería.</p>`}
            ${teletrabajoHabilitado() && !esTeletrabajoHoy() && u && u.estado !== 'SIN_GPS' ? btn('teletrabajo', '<i class="fas fa-laptop"></i> Trabajo desde casa: registrar en TELETRABAJO', 'prim') : ''}
            ${btn('reintentar', '<i class="fas fa-sync-alt"></i> Reintentar', 'prim')}
            ${fuera && tipo === 'ENTRADA' && sinMarcacion ? btn('reportar', 'Hoy no vengo: reportar vacación o permiso') : ''}
            ${btn('cerrar', 'Cerrar')}
        </div></div>`;
    modal.addEventListener('click', e => {
        const b = e.target.closest('[data-aviso]');
        if (!b && e.target !== modal) return;
        const a = b ? b.dataset.aviso : 'cerrar';
        modal.remove();
        if (a === 'reintentar') iniciarRegistro(tipo);
        else if (a === 'reportar') window.abrirModalReporteFueraArea();
        else if (a === 'teletrabajo') window.elegirTeletrabajo(tipo);
    });
    document.body.appendChild(modal);
}

window.abrirModalReporteFueraArea = function () {
    if (currentMode === 'TELETRABAJO') {
        mostrarToast('Estás en teletrabajo: registra tu entrada y salida con los botones de siempre.', 'info');
        return;
    }
    if (currentMode === 'CAMPO') {
        mostrarToast(esVisitaComercial() ? 'Estás registrando como VISITA COMERCIAL: usa el botón de Entrada o Salida.' : 'Estás registrando en CAMPO: usa el botón de Entrada o Salida.', 'info');
        return;
    }
    // Si el colaborador ya tiene registrada su jornada (Entrada o Salida), no aplica reporte de ausencia
    if (typeof estado !== 'undefined' && estado && (estado.tieneEntrada || estado.tieneSalida)) {
        mostrarToast('Ya registraste tu jornada de asistencia el día de hoy.', 'info');
        return;
    }

    // Permisos: «Hoy no vengo» es una solicitud del flujo de permisos y no justifica el día hasta que el jefe la
    // apruebe (al aprobarse se crea el registro de ausencia). El permiso personal no aparece: es solo por horas.
    if (window.Permisos && typeof window.Permisos.abrirFormulario === 'function' && empleado && empleado.id) {
        window.Permisos.abrirFormulario({
            empId: String(empleado.id),
            titulo: 'Hoy no vengo',
            subtitulo: 'Elige el motivo: tu jefe debe aprobarlo',
            tiposPermitidos: ['VACACIONES', 'PERMISO_MEDICO', 'CALAMIDAD'],
            creadoPor: { id: String(empleado.id), nombre: empleado.nombre || '', rol: 'COLABORADOR' },
            onCreada: () => {
                _avisoPermisoHoy = { fecha: '', lista: null, en: 0 };
                if (typeof renderHomePage === 'function') renderHomePage();
            }
        });
        return;
    }
    mostrarToast('No se pudo abrir Permisos. Revisa tu conexión, vuelve a abrir la app e inténtalo de nuevo.', 'error');
};

function solicitarPermisoGPS() {
    if (!navigator.geolocation) {
        mostrarToast('Geolocalización no soportada', 'error');
        return;
    }
    navigator.geolocation.getCurrentPosition(aplicarLecturaGPS, errorGPS, { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 });
}

// Cada lectura trae su precisión (coords.accuracy, en metros). Se conserva la más precisa de los
// últimos segundos: con señal débil llegan primero lecturas aproximadas y luego mejoran.
function aplicarLecturaGPS(position) {
    const lat = Math.round(position.coords.latitude * 1000000) / 1000000;
    const lng = Math.round(position.coords.longitude * 1000000) / 1000000;
    const acc = Math.round(Number(position.coords.accuracy) || 0);
    const ahora = Date.now();
    const anteriorVigente = posicion.ts && ahora - posicion.ts < GPS_LECTURA_VIGENTE_MS;
    if (!anteriorVigente || !posicion.precision || acc <= posicion.precision + 10) {
        posicion = { lat, lng, precision: acc || null, ts: ahora };
    }
    gpsActivo = true;
    window._gpsDenegado = false;
    verificarDistanciaEmpresa(true);
}

let _ultimoAvisoGps = 0;
function errorGPS(error) {
    console.error('GPS error:', error);
    if (error.code === 1) {
        window._gpsDenegado = true;
        actualizarGuiaCampo();
        mostrarToast('Permiso de ubicación denegado. Activa el GPS para registrar asistencia', 'error');
    } else if (Date.now() - _ultimoAvisoGps > 60000) {
        _ultimoAvisoGps = Date.now(); // los timeouts de una señal débil no deben llenar la pantalla de avisos
        mostrarToast('Buscando señal de ubicación…', 'info');
    }
}

let _watchGps = null;
function iniciarGPS() {
    solicitarPermisoGPS();
    if (navigator.geolocation && _watchGps === null) {
        // Seguimiento continuo mientras la app está abierta: la lectura mejora sola y está lista al registrar
        _watchGps = navigator.geolocation.watchPosition(aplicarLecturaGPS, errorGPS, { enableHighAccuracy: true, timeout: 30000, maximumAge: 0 });
    }
    if (intervaloGPS) {
        clearInterval(intervaloGPS);
        intervaloGPS = null;
    }
    intervaloGPS = setInterval(solicitarPermisoGPS, 60000);
}
document.addEventListener('visibilitychange', () => {
    // Al volver a la app el seguimiento pudo detenerse: se pide una lectura nueva
    if (document.visibilityState === 'visible' && _watchGps !== null) solicitarPermisoGPS();
});

// ========== FUNCIÓN JSONP CON RETRY AUTOMÁTICO ==========
// Reintenta automáticamente si el servidor está bloqueado (error de LockService)
// Esto es crítico en horas pico (ej: 8am cuando todos marcan entrada a la vez)
function jsonpRequest(params, _retryCount = 0) {
    // 🔥 INTERCEPTOR FIREBASE
    if (window.USE_FIREBASE && window.FirebaseBackend) {
        return window.FirebaseBackend.procesarAccion(params);
    }

    return new Promise((resolve, reject) => {
        const MAX_RETRIES = 3;
        const RETRY_DELAY_MS = [1000, 2000, 4000]; // backoff exponencial

        const callback = `callback_${Date.now()}_${Math.random().toString(36).substr(2, 8)}`;
        window[callback] = function (data) {
            window[callback] = function () { };
            setTimeout(function () { delete window[callback]; }, 60000);
            if (script.parentNode) script.parentNode.removeChild(script);

            // Detectar errores de lock del servidor y reintentar
            const isLockError = data && data.error && (
                data.error.toString().toLowerCase().includes('lock') ||
                data.error.toString().toLowerCase().includes('candado') ||
                data.error.toString().toLowerCase().includes('tiempo de espera')
            );

            if (isLockError && _retryCount < MAX_RETRIES) {
                const delay = RETRY_DELAY_MS[_retryCount] || 4000;
                console.warn(`⏳ Servidor ocupado. Reintentando en ${delay}ms (intento ${_retryCount + 1}/${MAX_RETRIES})...`);
                setTimeout(() => {
                    jsonpRequest(params, _retryCount + 1).then(resolve).catch(reject);
                }, delay);
                return;
            }

            resolve(data);
        };

        const url = new URL(API_URL);
        url.searchParams.append('callback', callback);
        url.searchParams.append('apiKey', 'TCONTROL_SECURE_2026_XYZ');

        // Inyectar credenciales de sesión para seguridad si existen
        const idParaSeguridad = (params.empleadoId || params.id || (window.empleado && window.empleado.id));
        if (idParaSeguridad) url.searchParams.append('empleadoId', idParaSeguridad);
        if (window.deviceToken) url.searchParams.append('deviceToken', window.deviceToken);

        Object.keys(params).forEach(key => {
            if (params[key] !== undefined && params[key] !== null) {
                // Evitar duplicar si ya los inyectamos arriba
                if (key === 'empleadoId' || key === 'deviceToken') return;
                url.searchParams.append(key, typeof params[key] === 'object' ? JSON.stringify(params[key]) : params[key].toString());
            }
        });

        const script = document.createElement('script');
        script.src = url.toString();
        script.onerror = () => {
            window[callback] = function () { };
            setTimeout(function () { delete window[callback]; }, 60000);
            if (script.parentNode) script.parentNode.removeChild(script);

            if (_retryCount < MAX_RETRIES) {
                const delay = RETRY_DELAY_MS[_retryCount] || 4000;
                console.warn(`🔌 Error de red. Reintentando en ${delay}ms...`);
                setTimeout(() => {
                    jsonpRequest(params, _retryCount + 1).then(resolve).catch(reject);
                }, delay);
            } else {
                reject(new Error('Error de conexión con el servidor'));
            }
        };

        // Timeout de 25s por intento para evitar requests colgados
        const timeoutId = setTimeout(() => {
            if (window[callback]) {
                window[callback] = function () { };
                setTimeout(function () { delete window[callback]; }, 60000);
                if (script.parentNode) script.parentNode.removeChild(script);
                if (_retryCount < MAX_RETRIES) {
                    const delay = RETRY_DELAY_MS[_retryCount] || 4000;
                    console.warn(`⏰ Timeout. Reintentando en ${delay}ms...`);
                    setTimeout(() => {
                        jsonpRequest(params, _retryCount + 1).then(resolve).catch(reject);
                    }, delay);
                } else {
                    reject(new Error('Tiempo de espera agotado. Verifica tu conexión.'));
                }
            }
        }, 25000);

        window[callback]._timeoutId = timeoutId;
        const _originalCallback = window[callback];
        window[callback] = function (data) {
            clearTimeout(timeoutId);
            _originalCallback(data);
        };

        document.body.appendChild(script);
    });
}


// ========== FUNCIONES DE AUTENTICACIÓN ==========
function generarDeviceToken() {
    let token = localStorage.getItem('DEVICE_TOKEN');
    if (!token) {
        token = 'DEV_' + Math.random().toString(36).substr(2, 8).toUpperCase();
        localStorage.setItem('DEVICE_TOKEN', token);
    }
    return token;
}

function generarPIN() {
    return Math.floor(1000 + Math.random() * 9000).toString();
}

// ========== FUNCIONES DE API ==========
async function verificarDispositivoTienePIN(deviceToken) {
    return jsonpRequest({ accion: 'verificarDispositivo', deviceToken });
}

async function registrarDispositivoConPIN(empleadoId, pin, deviceToken, rawPin) {
    const params = { accion: 'registrarDispositivo', empleadoId, pin, deviceToken };
    if (rawPin) params.rawPin = rawPin;
    return jsonpRequest(params);
}

async function verificarPINAPI(pin, deviceToken, empleadoId) {
    const params = { accion: 'verificarPIN', pin, deviceToken };
    if (empleadoId) params.empleadoId = empleadoId;
    return jsonpRequest(params);
}

async function obtenerEstado(id, deviceToken) {
    return jsonpRequest({ accion: 'obtenerEstado', id, deviceToken });
}

async function guardarRegistroAPI(data) {
    return jsonpRequest({ accion: 'guardarRegistro', ...data });
}

async function obtenerRegistrosEmpleadoAPI(empleadoId, force = false) {
    // Siempre incluimos los archivados para poder calcular el periodo fiscal completo (26 al 25)
    // de forma predeterminada
    return jsonpRequest({
        accion: 'obtenerRegistros',
        empleadoId: empleadoId,
        force: force,
        incluirArchivados: true
    });
}

async function desvincularDispositivoAPI(empleadoId, deviceToken) {
    return jsonpRequest({ accion: 'desvincularDispositivo', empleadoId, deviceToken });
}

// ========== FUNCIONES DE REGISTRO ==========
let _ultimaAutoSanacionFaltas = 0;
async function obtenerRegistrosEmpleado(force = false) {
    if (!empleado.id) return;
    cargandoRegistros = true;
    try {
        const registros = await obtenerRegistrosEmpleadoAPI(empleado.id, force);

        // Prevenir crash si el backend devuelve un error (ej: falta de índice en Firebase)
        if (registros && registros.error) {
            console.error('Error del backend al obtener registros:', registros.error);
            if (registros.error.includes('index')) {
                console.warn("Falta crear un índice Compuesto en Firestore. Revisa el link de error arriba y dale clic para crearlo.");
            }
            registrosCompletos = [];
        } else {
            registrosCompletos = Array.isArray(registros) ? registros : [];
        }

        // Cargar también las vacaciones del empleado
        try {
            const vacRes = await jsonpRequest({ accion: 'obtenerVacacionesEmpleado', empleadoId: empleado.id });
            if (vacRes && vacRes.ok) {
                const empId = String(empleado.id || '').trim();
                const empCed = String(empleado.cedula || '').trim();
                const rawVacs = vacRes.vacaciones || [];
                vacacionesCompletas = rawVacs.filter(v => {
                    const vId = String(v.empleadoId || v.id || (Array.isArray(v) ? v[1] : '')).trim();
                    const vCed = String(v.cedula || (Array.isArray(v) ? v[0] : '')).trim();
                    return (empId && vId === empId) || (empCed && (vCed === empCed || vId === empCed));
                });
            } else {
                vacacionesCompletas = [];
            }
        } catch (e) {
            console.error("Error al cargar vacaciones en obtenerRegistrosEmpleado:", e);
            vacacionesCompletas = [];
        }

        cargandoRegistros = false;

        // MECANISMO DE AUTO-SANACIÓN en segundo plano (máximo una vez cada 2 minutos para evitar bucles)
        let faltas = obtenerDiasFaltantes();
        const ahora = Date.now();
        if (faltas.length > 0 && !force && (ahora - _ultimaAutoSanacionFaltas > 120000)) {
            _ultimaAutoSanacionFaltas = ahora;
            console.log("⚠️ Detectadas faltas. Re-verificando en segundo plano con refresco forzado...");
            await obtenerRegistrosEmpleado(true);
            return;
        }

        // Tras el refresco forzado: si el historial no se pudo leer, no pedir justificar días
        // que quizá sí tienen marcación; si ya no hay faltas, cerrar la pantalla de justificar.
        if (force && window._historialArchivadoIncompleto && faltas.length > 0) {
            console.warn('Historial archivado no disponible: se omite la pantalla de justificar', faltas);
            faltas = [];
        }
        const pantallaJustificarAbierta = Boolean(document.querySelector('#mainContent .falta-chk'));
        if (faltas.length > 0 && currentPage === 'home') {
            if (sessionStorage.getItem('justificar_popup_saltado') !== 'true') {
                mostrarModalFaltasPasadas(faltas);
            }
        } else if (pantallaJustificarAbierta && currentPage === 'home') {
            renderHomePage();
        }

        // Si al llegar los registros resulta que hoy hay una ausencia (vacación, permiso) que Inicio aún no mostraba, se repinta
        if (currentPage === 'home' && !pantallaJustificarAbierta && !(estado && (estado.tieneEntrada || estado.tieneSalida))) {
            const hoyAus = getLocalHoyStr(new Date());
            const regAus = registrosCompletos.find(r => (getVal(r, 'fecha', 0) || r.fecha || r[0]) === hoyAus
                && TIPOS_AUSENCIA_DIA.includes(String(getVal(r, 'tipo', 3) || r.tipo || r[3] || '').toUpperCase()));
            const tipoAus = regAus ? String(getVal(regAus, 'tipo', 3) || regAus.tipo || regAus[3] || '').toUpperCase() : '';
            if (tipoAus && tipoAus !== _firmaEstadoHoyPintado) renderHomePage();
        }

        if (currentPage === 'history') actualizarHistorialAgrupado();
        if (currentPage === 'profile') await renderProfilePage();
    } catch (error) {
        console.error('Error:', error);
        registrosCompletos = [];
        cargandoRegistros = false;
    }
}

async function registrar() {
    if (!(await asegurarUbicacionParaRegistrar(empleado.tipoRegistro))) return;

    if (empleado.tipoRegistro === 'SALIDA' && !window._salidaConfirmadaPreviamente) {
        const horaSalidaConfig = (typeof obtenerHoraSalidaConfigrada === 'function') ? (obtenerHoraSalidaConfigrada() || '16:15') : '16:15';
        if (typeof esAntesDeSalida === 'function' && esAntesDeSalida(horaSalidaConfig)) {
            mostrarModalConfirmacionSalidaAnticipada(horaSalidaConfig);
            return;
        }
    }
    window._salidaConfirmadaPreviamente = false;

    // Proceder con el registro normal
    procederConRegistro();
}

window.fijarBaseCampo = async function () {
    if (!posicion.lat || !posicion.lng) {
        mostrarToast('Obteniendo ubicación actual...', 'info');
        solicitarPermisoGPS();
        return;
    }

    showLoading(true);
    try {
        const res = await jsonpRequest({
            accion: 'actualizarBaseCampo',
            empleadoId: empleado.id,
            lat: posicion.lat,
            lng: posicion.lng
        });
        showLoading(false);
        if (res.ok) {
            empleado.baseLat = posicion.lat;
            empleado.baseLng = posicion.lng;
            mostrarToast('✅ Ubicación de proyecto registrada', 'success');
            renderHomePage();
        } else {
            mostrarToast('Error: ' + res.error, 'error');
        }
    } catch (e) {
        showLoading(false);
        mostrarToast('Error de conexión', 'error');
    }
};

function obtenerHoraSalidaConfigrada() {
    // Con horario especial en la ficha, la salida es la suya (p. ej. 16:30)
    const hp = horarioPropioApp();
    if (hp.especial) return `${String(Math.floor(hp.salida / 60)).padStart(2, '0')}:${String(hp.salida % 60).padStart(2, '0')}`;
    // Usar variable global HORA_SALIDA si existe, sino del localStorage, sino default
    return HORA_SALIDA || localStorage.getItem('HORA_SALIDA') || CONFIG.HORA_SALIDA;
}

function esAntesDeSalida(horaSalida) {
    const ahora = new Date();
    const [horaSalidaHora, horaSalidaMin] = (horaSalida || "16:15").split(':').map(Number);
    const ahoraMinutos = ahora.getHours() * 60 + ahora.getMinutes();
    const salidaMinutos = horaSalidaHora * 60 + horaSalidaMin;
    return ahoraMinutos < salidaMinutos;
}

function mostrarModalConfirmacionSalidaAnticipada(horaSalidaConfig) {
    const existingModal = document.getElementById('modalConfirmacionSalida');
    if (existingModal) existingModal.remove();

    const horaLimite = horaSalidaConfig || '16:15';
    const ahora = new Date();
    const horaActual = formatearHora(ahora);
    const esPasante = (typeof esEmpleadoPasante === 'function' && esEmpleadoPasante(empleado)) || 
                      (empleado.cargo || '').toLowerCase() === 'pasante';

    const modal = document.createElement('div');
    modal.id = 'modalConfirmacionSalida';
    modal.className = 'modal-backdrop-custom';
    modal.style.cssText = `
        position: fixed; inset: 0; z-index: 99999;
        background: rgba(15, 23, 42, 0.75); backdrop-filter: blur(8px);
        display: flex; align-items: center; justify-content: center; padding: 16px;
    `;

    modal.innerHTML = `
        <div style="background: #ffffff; border-radius: 24px; width: 100%; max-width: 420px; box-shadow: 0 25px 50px -12px rgba(0, 0, 0, 0.35); overflow: hidden; animation: popSuccess 0.28s cubic-bezier(0.16, 1, 0.3, 1);">
            <!-- Header con gradiente distintivo -->
            <div style="background: linear-gradient(135deg, #dc2626 0%, #b91c1c 100%); padding: 22px 20px; color: white; text-align: center; position: relative;">
                <div style="background: rgba(255,255,255,0.2); width: 54px; height: 54px; border-radius: 50%; display: flex; align-items: center; justify-content: center; font-size: 26px; margin: 0 auto 10px auto;">
                    <i class="fas fa-sign-out-alt"></i>
                </div>
                <h4 style="margin: 0; font-size: 19px; font-weight: 800; letter-spacing: -0.3px;">Confirmar Registro de Salida</h4>
                <div style="margin-top: 6px; display: inline-flex; align-items: center; gap: 6px; background: rgba(0,0,0,0.22); padding: 4px 12px; border-radius: 20px; font-size: 12px; font-weight: 600;">
                    <i class="fas fa-clock"></i> Fin de jornada oficial: ${horaLimite}
                </div>
            </div>

            <!-- Body -->
            <div style="padding: 22px 20px;">
                <p style="color: #475569; font-size: 14.5px; line-height: 1.5; margin: 0 0 16px 0; text-align: center;">
                    Estás registrando tu salida <strong>antes de finalizar la jornada (${horaLimite})</strong>.<br>
                    ¿Deseas confirmar el registro para dar por concluida tu jornada laboral?
                </p>

                <!-- Tarjeta resumen informativa -->
                <div style="background: #f8fafc; border: 1.5px solid #e2e8f0; border-radius: 14px; padding: 14px; margin-bottom: 20px; font-size: 13px;">
                    <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 8px;">
                        <span style="color: #64748b; font-weight: 500;">Colaborador:</span>
                        <span style="font-weight: 700; color: #0f172a; max-width: 65%; text-align: right; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;">${empleado.nombre || ''}</span>
                    </div>
                    ${esPasante ? `
                    <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 8px;">
                        <span style="color: #64748b; font-weight: 500;">Tipo de Horario:</span>
                        <span style="font-weight: 700; color: #7c3aed; background: #f5f3ff; padding: 2px 8px; border-radius: 6px; font-size: 11.5px;">🎓 Flexible (Pasante)</span>
                    </div>
                    ` : ''}
                    <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 8px;">
                        <span style="color: #64748b; font-weight: 500;">Hora de Salida:</span>
                        <span style="font-weight: 800; color: #dc2626; font-size: 14px;">${horaActual}</span>
                    </div>
                    <div style="display: flex; justify-content: space-between; align-items: center;">
                        <span style="color: #64748b; font-weight: 500;">Fin de Jornada:</span>
                        <span style="font-weight: 700; color: #2563eb;">${horaLimite}</span>
                    </div>
                </div>

                <!-- Botones de Acción -->
                <div class="d-grid gap-2">
                    <button type="button" id="btnConfirmarSalidaAnticipada" class="btn btn-danger btn-lg" onclick="window.confirmarSalidaAnticipadaAccion()" style="border-radius: 12px; font-size: 15.5px; font-weight: 700; padding: 13px; box-shadow: 0 4px 14px rgba(220,38,38,0.35);">
                        <i class="fas fa-check-circle"></i> Sí, confirmar salida
                    </button>
                    
                    <button type="button" class="btn btn-outline-secondary" onclick="window.cerrarModalConfirmacionSalida()" style="border-radius: 12px; font-size: 14.5px; font-weight: 600; padding: 10px;">
                        <i class="fas fa-times"></i> Cancelar
                    </button>
                </div>

                <!-- Enlace alternativo si tiene un motivo o justificación específica -->
                <div style="text-align: center; margin-top: 14px; padding-top: 12px; border-top: 1px dashed #e2e8f0;">
                    <button type="button" onclick="window.abrirModalMotivosDesdeConfirmacion()" style="background: none; border: none; color: #2563eb; font-size: 12px; font-weight: 600; cursor: pointer; text-decoration: underline; padding: 0;">
                        <i class="fas fa-clipboard-list"></i> ¿Tienes un motivo especial o justificación? Clic aquí
                    </button>
                </div>
            </div>
        </div>
    `;

    document.body.appendChild(modal);
}

window.confirmarSalidaAnticipadaAccion = function () {
    const modal = document.getElementById('modalConfirmacionSalida');
    if (modal) modal.remove();
    window._salidaConfirmadaPreviamente = true;
    empleado.tipoRegistro = 'SALIDA';
    empleado.almuerzo = estado.almuerzo || '';
    registrar();
};

window.cerrarModalConfirmacionSalida = function () {
    const modal = document.getElementById('modalConfirmacionSalida');
    if (modal) modal.remove();
    window._salidaConfirmadaPreviamente = false;
    empleado.tipoRegistro = '';
};

window.abrirModalMotivosDesdeConfirmacion = function () {
    const modal = document.getElementById('modalConfirmacionSalida');
    if (modal) modal.remove();
    window._salidaConfirmadaPreviamente = false;
    mostrarModalRazonSalida();
};

function mostrarModalRazonSalida() {
    const mainContent = document.getElementById('mainContent');
    mainContent.innerHTML = `
            <div class="page">
                <div class="glass-card">
                    <div style="text-align: center; margin-bottom: 20px;">
                        <i class="fas fa-exclamation-triangle" style="font-size: 48px; color: #dc2626; margin-bottom: 12px;"></i>
                        <h3 style="font-size: clamp(22px, 6vw, 28px); color: #0f172a; margin: 0; font-weight: 700;">Registra tu salida</h3>
                        <p style="color: #64748b; font-size: clamp(15px, 4.2vw, 18px); margin-top: 10px; line-height: 1.4;">Selecciona el motivo de tu salida anticipada</p>
                    </div>
                    
                    <div class="modal-razones">
                        <div class="razon-item" onclick="procesarRazonSalida('cumpleanos', 'Cumpleaños')">
                            <div class="razon-icon">🎂</div>
                            <div class="razon-label">Cumpleaños</div>
                        </div>
                        
                        <div class="razon-item" onclick="procesarRazonSalida('permiso_medico', 'Permiso médico')">
                            <div class="razon-icon">🏥</div>
                            <div class="razon-label">Permiso médico</div>
                        </div>
                        
                        <div class="razon-item" onclick="procesarRazonSalida('permiso_personal', 'Permiso personal')">
                            <div class="razon-icon">📋</div>
                            <div class="razon-label">Permiso personal</div>
                        </div>
                        
                        <div class="razon-item" onclick="procesarRazonSalida('salida_campo', 'Salida a Campo')">
                            <div class="razon-icon">🚗</div>
                            <div class="razon-label">Salida a Campo</div>
                        </div>
                        
                        <div class="razon-item" onclick="mostrarJustificacionSalida('salida_justificada', 'Salida Justificada')">
                            <div class="razon-icon">✅</div>
                            <div class="razon-label">Otro motivo</div>
                        </div>
                        
                        ${((typeof esEmpleadoPasante === 'function' && esEmpleadoPasante(empleado)) || (empleado.cargo || '').toLowerCase() === 'pasante') ? `
                        <div class="razon-item" onclick="procesarRazonSalida('salida_pasante', 'Salida Pasante')" style="border: 2px solid #7c3aed; background: linear-gradient(135deg, #f5f3ff 0%, #ede9fe 100%); box-shadow: 0 4px 16px rgba(124,58,237,0.10);">
                            <div class="razon-icon">🎓</div>
                            <div class="razon-label" style="color:#6d28d9; font-weight:700;">Salida Pasante</div>
                        </div>
                        ` : ''}
                    
                    <div class="d-grid gap-2" style="margin-top: 16px;">
                        <button class="btn btn-outline-secondary" onclick="renderHomePage()">
                            <i class="fas fa-times"></i> Cancelar
                        </button>
                    </div>
                </div>
            </div>
        `;
    ajustarLayout();
}

function mostrarJustificacionSalida(razon, label) {
    const mainContent = document.getElementById('mainContent');
    mainContent.innerHTML = `
            <div class="page">
                <div class="glass-card">
                    <div style="text-align: center; margin-bottom: 20px;">
                        <i class="fas fa-clipboard-check" style="font-size: 40px; color: #0284c7; margin-bottom: 12px;"></i>
                        <h3 style="font-size: clamp(18px, 5vw, 22px); color: #0f172a; margin: 0; font-weight: 700;">Otro motivo de salida</h3>
                        <p style="color: #64748b; font-size: clamp(13px, 3.5vw, 15px); margin-top: 10px; line-height: 1.4;">¿Por qué sales? Se registra como permiso personal y lo aprueba tu jefe inmediato.</p>
                    </div>
                    
                    <div style="background: #eff6ff; border-left: 4px solid #0284c7; padding: 14px 16px; border-radius: 10px; margin-bottom: 18px;">
                        <input type="text" id="quienJustifica" maxlength="300" placeholder="Motivo de la salida" 
                               style="width: 100%; padding: 14px 16px; border: 2px solid #bfdbfe; border-radius: 10px; font-size: clamp(16px, 4.5vw, 18px); color: #1e293b; background: white;"
                               onkeypress="if(event.key==='Enter') procesarRazonSalidaJustificada()">
                    </div>
                    
                    <div class="d-grid gap-2">
                        <button class="btn btn-primary btn-lg" onclick="procesarRazonSalidaJustificada()" style="font-size: clamp(16px, 4.2vw, 18px);">
                            <i class="fas fa-check-circle"></i> Confirmar
                        </button>
                        <button class="btn btn-outline-secondary" onclick="mostrarModalRazonSalida()" style="font-size: clamp(16px, 4.2vw, 18px);">
                            <i class="fas fa-arrow-left"></i> Atrás
                        </button>
                    </div>
                </div>
            </div>
        `;
    document.getElementById('quienJustifica').focus();
    ajustarLayout();
}

window.procesarRazonSalidaJustificada = function () {
    const motivo = document.getElementById('quienJustifica')?.value.trim();
    if (!motivo) {
        mostrarToast('Escribe el motivo de la salida', 'error');
        return;
    }

    // Permisos (fase 5): ya no se escribe quién autoriza; la salida crea un permiso personal que aprueba el jefe
    razonSalidaTemprana = 'salida_justificada';
    detalleRazonSalida = {
        razon: 'salida_justificada',
        quien_justifica: 'Solicitud al jefe inmediato',
        motivo
    };

    empleado.razon_salida_temprana = razonSalidaTemprana;
    empleado.quien_justifica_salida = detalleRazonSalida.quien_justifica;

    mostrarModalTipoSalidaTemprana();
};

// ---------------------------------------------------------------- Permisos al marcar (fase 5)
// Qué solicitud genera esta marcación: salida por permiso personal/médico o salida justificada (regrese o no).
// null si la marcación no es un permiso.
function permisoDeMarcacion(tipoReg) {
    if (tipoReg !== 'SALIDA') return null;
    const ts = String(empleado.tipo_salida || '');
    const rs = (detalleRazonSalida && detalleRazonSalida.razon) || '';
    const motivo = (detalleRazonSalida && detalleRazonSalida.motivo) || '';
    if (ts === 'PERMISO' || ts === 'PERMISO_CON_SALIDA_TEMPRANA') {
        const medico = String(empleado.razon_permiso || '').toLowerCase().includes('medic');
        return { tipo: medico ? 'PERMISO_MEDICO' : 'PERMISO_PERSONAL', origen: 'SALIDA', regresa: true, motivo };
    }
    if (ts !== 'SALIDA_TEMPRANA_JUSTIFICADA') return null;
    if (rs === 'permiso_medico') return { tipo: 'PERMISO_MEDICO', origen: 'SALIDA', regresa: false, motivo };
    if (rs === 'permiso_personal' || rs === 'salida_justificada') return { tipo: 'PERMISO_PERSONAL', origen: 'SALIDA', regresa: false, motivo };
    return null;
}

// Horario propio del colaborador (excepciones de la ficha: ReglasJornada.horarioDe). Sin excepción: 07:30 / 16:15.
function horarioPropioApp(fecha) {
    try {
        if (window.ReglasJornada && window.ReglasJornada.horarioDe) return window.ReglasJornada.horarioDe(empleado, fecha || getLocalHoyStr());
    } catch (e) { }
    return { entrada: 450, salida: 975, especial: false };
}
const _hhmmAhora = () => { const d = new Date(); return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };
function tramoPermisoMarcacion(info, hora) {
    const hp = horarioPropioApp();
    const hm = m => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
    return { desde: hora, hasta: hm(hp.salida) };
}

// Permiso personal que no cabe en la bolsa de 4 h: el colaborador acepta el cargo antes de guardar la marcación.
// Si el cálculo falla o tarda, no se bloquea la marcación (la solicitud se crea igual y el jefe ve el reparto).
async function confirmarCargoPermisoMarcacion(info) {
    if (!info || info.tipo !== 'PERMISO_PERSONAL' || !window.Permisos || typeof window.Permisos.planMarcacion !== 'function') return { seguir: true };
    const t = tramoPermisoMarcacion(info, _hhmmAhora());
    let r = null;
    showLoading(true, 'Revisando tu bolsa de 4 horas…', 'Un momento');
    try { r = await conTiempoLimite(window.Permisos.planMarcacion({ id: String(empleado.id), nombre: empleado.nombre || '' }, t.desde, t.hasta), 10000); }
    catch (e) { console.warn('[Permisos] Bolsa no calculada antes de marcar:', e); }
    finally { showLoading(false); }
    if (!r || !r.plan) return { seguir: true };
    const p = r.plan;
    if (!p.vacaciones_min && !p.rol_min) return { seguir: true, planBolsa: p, aceptaCargo: false };
    const dur = m => { const h = Math.floor(m / 60), mm = m % 60; return h && mm ? `${h} h ${mm} min` : h ? `${h} h` : `${mm} min`; };
    const partes = [];
    if (p.vacaciones_min) partes.push(`• ${dur(p.vacaciones_min)} se cargarán a tus vacaciones (cada 8 h descuentan 1 día)`);
    if (p.rol_min) partes.push(`• ${dur(p.rol_min)} se descontarán del rol (no te alcanzan las vacaciones)`);
    const aviso = `Este permiso supera tu bolsa de 4 horas (te quedan ${dur(p.saldo_bolsa_inicial || 0)}):\n\n${partes.join('\n')}` +
        (info.regresa ? `\n\nSe calculó hasta las ${tramoPermisoMarcacion(info, '').hasta}; si regresas antes, se recalcula.` : '');
    if (confirm(`${aviso}\n\n¿Aceptas este cargo?`)) return { seguir: true, planBolsa: p, aceptaCargo: true };
    if (!p.vacaciones_min) return { seguir: false };
    if (confirm('¿Registrar la salida sin aceptar el cargo a vacaciones?\n\nTodo el tiempo que no cubre la bolsa se descontará del rol.')) return { seguir: true, planBolsa: p, aceptaCargo: false };
    return { seguir: false };
}

// Después de guardar la marcación: crea la solicitud (salida / entrada tardía) o cierra la del permiso al regresar.
// No bloquea la marcación: si falla, se avisa para pedirlo en Permisos.
function solicitudPermisoTrasMarcar(tipoReg, info, hora, registroId) {
    const P = window.Permisos;
    if (!P || !empleado || !empleado.id) return;
    const horaHM = String(hora || '').slice(0, 5) || _hhmmAhora();
    if (tipoReg === 'ENTRADA' && typeof P.ajustarRegreso === 'function') {
        P.ajustarRegreso(String(empleado.id), horaHM).catch(e => console.warn('[Permisos] Regreso no ajustado:', e));
    }
    if (!info || typeof P.registrarDesdeMarcacion !== 'function') return;
    const t = tramoPermisoMarcacion(info, horaHM);
    P.registrarDesdeMarcacion({
        emp: { id: String(empleado.id), nombre: empleado.nombre || '', area: empleado.area || '', cargo: empleado.cargo || '' },
        tipo: info.tipo, origen: info.origen, horaDesde: t.desde, horaHasta: t.hasta, regresa: !!info.regresa,
        motivo: info.motivo || '', registroId, aceptaCargo: !!info.aceptaCargo, planBolsa: info.planBolsa || null
    }).then(r => {
        if (!r || r.error) throw new Error((r && r.error) || 'sin respuesta');
        if (r.omitida || r.existente) return;
        const s = r.solicitud || {};
        setTimeout(() => mostrarToast(`Se envió tu permiso a ${s.estado === 'PENDIENTE_TTHH' ? 'TTHH' : 'tu jefe inmediato'}: no es válido hasta que se apruebe.`, 'success'), 2500);
    }).catch(e => {
        console.warn('[Permisos] Solicitud no creada al marcar:', e);
        setTimeout(() => mostrarToast('Tu marcación se guardó, pero no se pudo crear la solicitud de permiso: pídelo en Permisos.', 'error'), 2500);
    });
}

window.procesarRazonSalida = function (razon, label) {
    razonSalidaTemprana = razon;
    detalleRazonSalida = {
        razon: razon,
        quien_justifica: ''
    };

    empleado.razon_salida_temprana = razon;
    empleado.quien_justifica_salida = '';

    // Asignar tipo_salida según la razón para automatización de estatus
    if (razon === 'salida_campo') {
        empleado.tipo_salida = 'TRABAJO_CAMPO';
    } else if (razon === 'cumpleanos') {
        empleado.tipo_salida = 'CUMPLEAÑOS';
    } else if (razon === 'salida_pasante') {
        empleado.tipo_salida = 'SALIDA_PASANTE';
    } else {
        empleado.tipo_salida = 'SALIDA_TEMPRANA_JUSTIFICADA';
    }

    // Solo preguntar si va a regresar para razones de PERMISO y SALIDA JUSTIFICADA
    // Salida pasante es siempre salida final (no regresa)
    if (razon === 'permiso_medico' || razon === 'permiso_personal' || razon === 'salida_justificada') {
        mostrarModalTipoSalidaTemprana();
    } else {
        procederConRegistro();
    }
};

window.cancelarRazonSalida = function () {
    razonSalidaTemprana = null;
    detalleRazonSalida = null;
    renderHomePage();
};

async function procederConRegistro() {
    if (!(await asegurarUbicacionParaRegistrar(empleado.tipoRegistro))) return;

    // Visita comercial: la entrada lleva el cliente que visita (obligatorio)
    if (esVisitaComercial() && currentMode === 'CAMPO' && empleado.tipoRegistro === 'ENTRADA' && !empleado.clienteVisita) {
        pedirClienteVisita(() => procederConRegistro());
        return;
    }

    // Cancelación silenciosa antes de las 09:30 o confirmación antes de las 10:00 a.m.
    if (empleado.tipoRegistro === 'SALIDA') {
        const ahora = new Date();
        const minDelDia = ahora.getHours() * 60 + ahora.getMinutes();
        if (minDelDia < 570) { // Antes de las 09:30 a.m.
            empleado.almuerzo = 'NO'; // Cancelación silenciosa y automática
        } else if (minDelDia < 600) { // Entre 09:30 a.m. y 10:00 a.m.
            const deseaCancelar = confirm("❓ Vas a registrar tu salida antes de la hora de almuerzo.\n\n¿Deseas cancelar el almuerzo del día de hoy?");
            if (deseaCancelar) {
                empleado.almuerzo = 'NO';
            }
        }
    }

    // Advertencia para marcación sospechosa (Entrada muy reciente y marcando Salida)
    if (empleado.tipoRegistro === 'SALIDA' && Array.isArray(registrosCompletos)) {
        const dHoy = new Date();
        const hoyStr = `${dHoy.getFullYear()}-${String(dHoy.getMonth() + 1).padStart(2, '0')}-${String(dHoy.getDate()).padStart(2, '0')}`;
        const entradaHoy = registrosCompletos.find(r => r.fecha === hoyStr && r.tipo === 'ENTRADA');
        if (entradaHoy) {
            const tsEntrada = entradaHoy.timestamp || entradaHoy.hora;
            const dEntrada = parseDateSafe(tsEntrada);
            if (dEntrada) {
                const diferenciaMinutos = (new Date() - dEntrada) / (1000 * 60);
                if (diferenciaMinutos < 15) {
                    const confirmarSalidaSospechosa = confirm(
                        "🚨 ADVERTENCIA IMPORTANTE:\n\n" +
                        "Has registrado tu ENTRADA hace menos de 15 minutos.\n" +
                        "Si olvidaste marcar tu Entrada por la mañana, marcar la Salida ahora causará que tu jornada sea calculada en SEGUNDOS.\n\n" +
                        "¿Deseas continuar de todas formas? Debes comunicar este olvido al área respectiva de inmediato para su corrección."
                    );
                    if (!confirmarSalidaSospechosa) {
                        return;
                    }
                }
            }
        }
    }

    // Permisos (fase 5): la salida por permiso crea una solicitud. Si es permiso personal y
    // supera la bolsa de 4 h, el colaborador acepta el cargo antes de guardar la marcación.
    const permisoMarc = permisoDeMarcacion(empleado.tipoRegistro);
    if (permisoMarc) {
        const decision = await confirmarCargoPermisoMarcacion(permisoMarc);
        if (!decision.seguir) return;
        Object.assign(permisoMarc, decision);
    }

    // El GPS entrega grados decimales: solo se valida el rango (el personal en campo marca desde otros países)
    let latRegistro = typeof posicion.lat === 'string' ? parseFloat(posicion.lat.replace(',', '.')) : posicion.lat;
    let lngRegistro = typeof posicion.lng === 'string' ? parseFloat(posicion.lng.replace(',', '.')) : posicion.lng;

    if (Number.isFinite(latRegistro) && Number.isFinite(lngRegistro) && Math.abs(latRegistro) <= 90 && Math.abs(lngRegistro) <= 180) {
        latRegistro = Math.round(latRegistro * 1000000) / 1000000;
        lngRegistro = Math.round(lngRegistro * 1000000) / 1000000;
    } else {
        latRegistro = null;
        lngRegistro = null;
    }

    const datos = {
        id: empleado.id,
        nombre: empleado.nombre,
        tipo: empleado.tipoRegistro,
        almuerzo: empleado.almuerzo || '',
        lat: latRegistro,
        lng: lngRegistro,
        dispositivo: deviceToken,
        sopa: empleado.sopa || '',
        almidon: empleado.almidon || '',
        proteina1: empleado.proteina1 || '',
        proteina2: empleado.proteina2 || '',
        ensalada: empleado.ensalada || '',
        otro: empleado.otro || '',
        jugo: empleado.jugo || '',
        razon_salida: detalleRazonSalida?.razon || '',
        quien_justifica: detalleRazonSalida?.quien_justifica || '',
        razon_entrada_tardia: '',   // al marcar no se pide motivo de atraso: se justifica con un permiso
        quien_justifica_entrada: '',
        tipo_salida: empleado.tipo_salida || '',
        modo: currentMode,
        origen_app: 'COLABORADOR',
        razon_permiso: empleado.razon_permiso || '',
        precision_gps: (window._ubicacion && window._ubicacion.acc) || null,
        distancia_m: window._ubicacion ? window._ubicacion.dist : null,
        cliente_visita: (esVisitaComercial() && currentMode === 'CAMPO' && empleado.tipoRegistro === 'ENTRADA') ? (empleado.clienteVisita || '') : ''
    };

    // ---- Confirmación real: el éxito solo se muestra cuando el servidor confirmó el guardado ----
    // Antes la pantalla "¡Inicio de Jornada!" salía al instante y luego se guardaba: con mala señal, o si
    // cerraban la app, la marcación se perdía aunque el colaborador vio "registrado" (quejas de oct/2026).
    const tipoReg = empleado.tipoRegistro;
    const inicioIntento = new Date();
    const evBase = {
        intento: `${empleado.id}_${inicioIntento.getTime().toString(36)}`,
        empleadoId: String(empleado.id), nombre: empleado.nombre || '', tipo: tipoReg, modo: currentMode,
        fecha: getLocalHoyStr(inicioIntento), dispositivo: deviceToken || '', dispositivo_ts: inicioIntento.toISOString(),
        en_linea: navigator.onLine, precision_gps: datos.precision_gps, distancia_m: datos.distancia_m
    };
    bitacoraIntento({ ...evBase, fase: 'inicio' });

    if (!navigator.onLine) {
        bitacoraIntento({ ...evBase, fase: 'sin_conexion', error: 'Teléfono sin conexión a internet' });
        mostrarFalloMarcacion(tipoReg, 'Tu teléfono no tiene conexión a internet.', evBase.intento);
        return;
    }

    // Seguridad etapa 2: las marcaciones se guardarán solo con la sesión de Firebase de la persona. Si este
    // teléfono aún no la tiene, se pide la contraseña aquí (aunque hoy haya elegido "Ahora no").
    if (window.SesionFirebase && typeof window.SesionFirebase.asegurar === 'function') {
        const s = await window.SesionFirebase.asegurar(empleado.id, { siempre: true, obligatoria: true, motivo: 'Para guardar tu marcación, confirma que eres tú.' }).catch(() => null);
        if (s && s.recuperar) {   // tocó «Olvidé mi contraseña»: ya está en la pantalla de recuperación
            bitacoraIntento({ ...evBase, fase: 'sin_sesion_bloqueada', error: 'Fue a recuperar la contraseña' });
            return;
        }
        if (!(s && s.ok)) {
            // Sesión obligatoria: solo se marca sin ella si el servidor de sesiones no respondió (tecnico) o falló la carga
            if (s && s.tecnico || !s) {
                bitacoraIntento({ ...evBase, fase: 'sin_sesion', error: 'Marcó sin sesión de Firebase (servidor no respondió)' });
            } else {
                bitacoraIntento({ ...evBase, fase: 'sin_sesion_bloqueada', error: 'No confirmó la contraseña' });
                mostrarFalloMarcacion(tipoReg, 'No confirmaste tu contraseña.', evBase.intento, { clave: true });
                return;
            }
        }
    }

    mostrarGuardandoMarcacion(tipoReg);
    let res;
    try {
        res = await conTiempoLimite(guardarRegistroAPI(datos), 25000);
    } catch (e) {
        res = { error: e && e.message === 'TIEMPO' ? 'La conexión está muy lenta y no se pudo confirmar el guardado.' : 'Error de conexión: ' + ((e && e.message) || e) };
    }
    // Reintento después de un corte: si la marcación anterior sí llegó, se toma como guardada
    if (res && res.error && /Ya registraste tu/i.test(res.error)) {
        const previa = await marcacionDeHoy(tipoReg);
        if (previa) res = { ok: true, id: previa.id, hora: previa.hora, yaExistia: true };
    }
    ocultarGuardandoMarcacion();
    if (!res || res.error) {
        const motivo = String((res && res.error) || 'El servidor no respondió.');
        bitacoraIntento({ ...evBase, fase: 'error', error: motivo.slice(0, 200) });
        mostrarFalloMarcacion(tipoReg, motivo, evBase.intento);
        return;
    }
    bitacoraIntento({ ...evBase, fase: 'guardado', registro: res.id || '', hora_servidor: res.hora || '' });
    empleado.clienteVisita = '';

    const ahora = new Date();
    const horaActual = res.hora ? String(res.hora).slice(0, 5) : formatearHora(ahora);
    const horaActual24 = res.hora ? String(res.hora).slice(0, 5) : formatearHora24(ahora);
    const comprobante = window.FirebaseBackend && res.id ? window.FirebaseBackend.comprobanteMarcacion(res.id) : '';
    guardarComprobanteLocal({ codigo: comprobante, tipo: tipoReg, fecha: res.fecha || getLocalHoyStr(ahora), hora: horaActual, id: res.id || '' });
    solicitudPermisoTrasMarcar(tipoReg, permisoMarc, horaActual24, res.id || '');

    if (tipoReg === 'ENTRADA') {
        estado.tieneEntrada = true;
        estado.horaEntrada = horaActual24;
        estado.almuerzo = empleado.almuerzo;
        try {
            const hoyStrLocal = getLocalHoyStr(new Date());
            localStorage.removeItem(`tcontrol_reporte_fuera_${empleado.id}_${hoyStrLocal}`);
        } catch (e) { }
        const cardFuera = document.getElementById('contenedorBotonFueraArea');
        if (cardFuera) cardFuera.style.display = 'none';
    } else {
        estado.tieneSalida = true;
        estado.horaSalida = horaActual24;
    }

    let transTitulo = "¡Marcación Registrada!";
    let transSub = `Registrado a las ${horaActual}`;
    let transIcon = "attendance";
    let transDetalles = ["Hora exacta registrada", "Ubicación GPS confirmada"];

    if (tipoReg === 'ENTRADA') {
        transTitulo = "¡Inicio de Jornada!";
        transSub = `¡Bienvenido(a)! Turno iniciado con éxito • ${horaActual}`;
        transIcon = "entrada";
        transDetalles = [
            "Jornada laboral iniciada",
            "Hora de entrada registrada (" + horaActual + ")",
            empleado.almuerzo === 'SI' ? "Almuerzo en planta confirmado" : "Ubicación confirmada"
        ];
    } else if (tipoReg === 'SALIDA') {
        transTitulo = "¡Fin de Jornada!";
        transSub = `¡Excelente trabajo hoy! Que tengas buen descanso • ${horaActual}`;
        transIcon = "salida";
        transDetalles = [
            "Jornada laboral finalizada",
            "Hora de salida registrada (" + horaActual + ")",
            detalleRazonSalida?.razon ? `Motivo: ${detalleRazonSalida.razon}` : "Registro de turno completado"
        ];
    } else if (empleado.tipo_salida === 'TRABAJO_CAMPO') {
        transTitulo = "¡Salida a Campo Registrada!";
        transSub = `Modo campo activo • ${horaActual}`;
        transIcon = "campo";
    } else if (empleado.tipo_salida === 'PERMISO' || empleado.tipo_salida === 'PERMISO_CON_SALIDA_TEMPRANA') {
        transTitulo = "¡Permiso Registrado!";
        transSub = `${empleado.razon_permiso || 'Permiso'} • ${horaActual}`;
        transIcon = "permiso";
    }
    if (comprobante) transDetalles = [...transDetalles.slice(0, 2), `Comprobante: ${comprobante}`];

    // Limpiar variables de razón de salida, entrada y permisos
    razonSalidaTemprana = null;
    detalleRazonSalida = null;
    esPermisoIntermedio = false;
    razonPermiso = null;

    await mostrarSplashTransicion({
        titulo: transTitulo,
        nombreEmpleado: empleado.nombre || "",
        subtitulo: transSub,
        icono: transIcon,
        detalles: transDetalles,
        duracion: 3500,
        onPreExit: async () => {
            await obtenerRegistrosEmpleado();
            if (currentPage === 'home') renderHomePage();
            if (currentPage === 'history') renderHistoryPage();
        }
    });
}

// ---- Apoyo de la confirmación real de marcaciones ----
function conTiempoLimite(promesa, ms) {
    return Promise.race([promesa, new Promise((_, rechazar) => setTimeout(() => rechazar(new Error('TIEMPO')), ms))]);
}

// Bitácora inmutable de intentos (colección 'logs'). Si no hay red, queda en el teléfono y se sube después.
const CLAVE_BITACORA = 'tcontrol_bitacora_pendiente';
// La cola vive también en memoria: con el almacenamiento del teléfono lleno, guardar en localStorage falla y
// antes la línea se perdía sin aviso. Cada línea se quita de la cola por su clave, solo después de enviarla.
let _colaBitacora = [];
const _bitacoraEnviada = new Set();
const claveLineaBitacora = e => `${e.intento}|${e.fase}`;
function leerColaBitacora() {
    let guardada = [];
    try { guardada = JSON.parse(localStorage.getItem(CLAVE_BITACORA) || '[]'); } catch (e) { }
    const vistas = new Set();
    return [...guardada, ..._colaBitacora].filter(e => {
        const k = claveLineaBitacora(e);
        if (vistas.has(k) || _bitacoraEnviada.has(k)) return false;
        vistas.add(k);
        return true;
    }).slice(-200);
}
function guardarColaBitacora(cola) {
    _colaBitacora = cola;
    try { localStorage.setItem(CLAVE_BITACORA, JSON.stringify(cola)); return true; } catch (e) { return false; }
}
function bitacoraIntento(ev) {
    const linea = { ...ev };
    // Si el teléfono no deja guardar, queda anotado en la propia línea (para saber a quién le pasa)
    if (!guardarColaBitacora([...leerColaBitacora(), linea])) linea.almacenamiento_lleno = true;
    enviarBitacoraPendiente();
}
let _enviandoBitacora = false;
async function enviarBitacoraPendiente() {
    if (_enviandoBitacora || !navigator.onLine || !window.FirebaseBackend || !window.FirebaseBackend.registrarIntentoMarcacion) return;
    _enviandoBitacora = true;
    try {
        let cola;
        while ((cola = leerColaBitacora()).length) {
            try { await conTiempoLimite(window.FirebaseBackend.registrarIntentoMarcacion(cola[0]), 15000); }
            catch (e) { if (!/permission|exists|PERMISSION/i.test(String(e && e.message))) break; }  // ya existía: se descarta
            _bitacoraEnviada.add(claveLineaBitacora(cola[0]));
            guardarColaBitacora(leerColaBitacora());   // se relee: pudieron entrar líneas nuevas durante el envío
        }
    } finally { _enviandoBitacora = false; }
}
window.addEventListener('online', enviarBitacoraPendiente);
setTimeout(enviarBitacoraPendiente, 5000);

// Comprobante visible en el inicio, debajo de la hora: del registro guardado (o del último confirmado en este teléfono)
function comprobanteHoyHtml(tipo, reg) {
    let codigo = '';
    const id = reg && (reg.id || getVal(reg, 'id', -1));
    if (id && !String(id).startsWith('arch_') && window.FirebaseBackend) codigo = window.FirebaseBackend.comprobanteMarcacion(id);
    if (!codigo) {
        try {
            const hoy = getLocalHoyStr(new Date());
            const c = JSON.parse(localStorage.getItem(`tcontrol_comprobantes_${empleado.id}`) || '[]').find(x => x.fecha === hoy && x.tipo === tipo);
            if (c) codigo = c.codigo;
        } catch (e) { }
    }
    return codigo ? `<div style="font-size: 11px; font-weight: 700; color: #64748b; margin-top: 2px; letter-spacing: .3px;" title="Comprobante de tu marcación"><i class="fas fa-receipt"></i> ${codigo}</div>` : '';
}

function guardarComprobanteLocal(c) {
    if (!c || !c.codigo) return;
    try {
        const k = `tcontrol_comprobantes_${empleado.id}`;
        const lista = JSON.parse(localStorage.getItem(k) || '[]');
        lista.unshift(c);
        localStorage.setItem(k, JSON.stringify(lista.slice(0, 40)));
    } catch (e) { }
}

// Marcación de hoy del tipo dado (para reconocer un reintento que ya había llegado)
async function marcacionDeHoy(tipo) {
    try {
        await obtenerRegistrosEmpleado(true);
        const hoy = getLocalHoyStr(new Date());
        const lista = (registrosCompletos || []).filter(r => (getVal(r, 'fecha', 0) || r.fecha) === hoy && String(getVal(r, 'tipo', 3) || r.tipo).toUpperCase() === tipo);
        const r = lista[lista.length - 1];
        return r ? { id: r.id || '', hora: getVal(r, 'hora', 5) || r.hora || '' } : null;
    } catch (e) { return null; }
}

function mostrarGuardandoMarcacion(tipo) {
    document.getElementById('overlayGuardandoMarcacion')?.remove();
    const ov = document.createElement('div');
    ov.id = 'overlayGuardandoMarcacion';
    ov.style.cssText = 'position: fixed; inset: 0; z-index: 99998; background: rgba(15,23,42,.65); backdrop-filter: blur(4px); display: flex; align-items: center; justify-content: center; padding: 16px;';
    ov.innerHTML = `<div style="background: #fff; border-radius: 20px; padding: 26px 24px; max-width: 320px; width: 100%; text-align: center; box-shadow: 0 20px 40px rgba(0,0,0,.25);">
        <div class="spinner-border text-danger" role="status" style="width: 2.6rem; height: 2.6rem;"></div>
        <div style="font-weight: 800; color: #0f172a; margin-top: 14px; font-size: 16px;">Guardando tu ${tipo === 'SALIDA' ? 'salida' : 'entrada'}…</div>
        <div style="font-size: 12.5px; color: #64748b; margin-top: 6px; line-height: 1.45;">No cierres la app hasta ver la confirmación con tu comprobante.</div></div>`;
    document.body.appendChild(ov);
}
function ocultarGuardandoMarcacion() { document.getElementById('overlayGuardandoMarcacion')?.remove(); }

function mostrarFalloMarcacion(tipo, motivo, intento, opciones = {}) {
    document.getElementById('modalFalloMarcacion')?.remove();
    const que = tipo === 'SALIDA' ? 'SALIDA' : 'ENTRADA';
    const m = document.createElement('div');
    m.id = 'modalFalloMarcacion';
    m.style.cssText = 'position: fixed; inset: 0; z-index: 99999; background: rgba(15,23,42,.75); backdrop-filter: blur(6px); display: flex; align-items: center; justify-content: center; padding: 16px;';
    m.innerHTML = `<div style="background: #fff; border-radius: 20px; max-width: 400px; width: 100%; overflow: hidden; box-shadow: 0 20px 40px rgba(0,0,0,.3);">
        <div style="background: linear-gradient(135deg,#991b1b,#dc2626); color: #fff; padding: 18px 20px; text-align: center;">
            <div style="font-size: 34px; line-height: 1;"><i class="fas fa-circle-xmark"></i></div>
            <div style="font-size: 18px; font-weight: 900; margin-top: 8px;">TU ${que} NO SE GUARDÓ</div>
        </div>
        <div style="padding: 16px 20px 20px; font-size: 13.5px; color: #334155; line-height: 1.5;">
            <p style="margin: 0 0 8px;"><strong>Motivo:</strong> ${escapeHtml(motivo || 'No se pudo confirmar el guardado.')}</p>
            ${opciones.clave ? '<p style="margin: 0 0 8px;">Toca <strong>Reintentar</strong> y escríbela. Si no la recuerdas, puedes crear una nueva ahora mismo.</p>' : `<p style="margin: 0 0 8px;">Revisa tu conexión (datos móviles o Wi-Fi) y toca <strong>Reintentar</strong>. Solo cuenta como registrada cuando veas la confirmación con tu <strong>comprobante</strong>.</p>`}
            <p style="margin: 0; padding: 10px 12px; border-radius: 10px; background: #fffbeb; border: 1.5px solid #fcd34d; color: #92400e; font-weight: 700;"><i class="fas fa-user-shield"></i> ¿Sigue sin funcionar? Acércate donde el <strong>Guardia</strong> y registra tu asistencia en su terminal.</p>
            <p style="margin: 10px 0 0; font-size: 11px; color: #64748b;">Este intento quedó anotado (${escapeHtml(intento || '')}).</p>
            <button type="button" data-fm="reintentar" style="width: 100%; margin-top: 14px; padding: 13px; border-radius: 12px; border: none; background: #dc2626; color: #fff; font-weight: 800; font-size: 14px;"><i class="fas fa-rotate-right"></i> Reintentar</button>
            ${opciones.clave ? '<button type="button" data-fm="recuperar" style="width: 100%; margin-top: 8px; padding: 11px; border-radius: 12px; border: 1.5px solid #2563eb; background: #eff6ff; color: #1d4ed8; font-weight: 800; font-size: 13.5px;"><i class="fas fa-key"></i> Olvidé mi contraseña</button>' : ''}
            <button type="button" data-fm="cerrar" style="width: 100%; margin-top: 8px; padding: 11px; border-radius: 12px; border: 1.5px solid #cbd5e1; background: #fff; color: #334155; font-weight: 700;">Cerrar</button>
        </div></div>`;
    m.addEventListener('click', e => {
        const b = e.target.closest('[data-fm]');
        if (!b) return;
        m.remove();
        if (b.dataset.fm === 'reintentar') { empleado.tipoRegistro = tipo; procederConRegistro(); }
        else if (b.dataset.fm === 'recuperar') window.recuperarClaveDesdeApp();
        else if (currentPage === 'home') renderHomePage();
    });
    document.body.appendChild(m);
}

// Quién puede elegir o cambiar su almuerzo de hoy: solo quien está en la empresa trabajando. Devuelve el motivo por el
// que NO puede (texto para la persona) o '' si puede. Es una regla de la app: la ubicación no se puede comprobar en el servidor.
function motivoNoPuedeElegirAlmuerzo() {
    if (typeof empleado === 'undefined' || !empleado || !empleado.id) return '';
    const cargo = String(empleado.cargo || '').trim().toUpperCase();
    const soloAlmuerzo = ['SOLO ALMUERZO', 'SOLO_ALMUERZO', 'SIN ASISTENCIA'].includes(cargo);
    if (!soloAlmuerzo) {
        if (estado && estado.tieneSalida) return 'Tu jornada de hoy ya terminó.';
        if (!(estado && estado.tieneEntrada) && ausenciaReportadaHoy()) return 'Hoy tienes un estado reportado (vacaciones, permiso o falta justificada), así que no almuerzas en la empresa.';
        if (currentMode === 'TELETRABAJO' || currentMode === 'CAMPO' || esTeletrabajoHoy()) return 'Hoy trabajas fuera de la empresa (teletrabajo o campo), así que no almuerzas en planta.';
    }
    const u = evaluarUbicacion();
    if (u.estado === 'FUERA') return `Estás fuera de la empresa (a ${u.dist >= 1000 ? (u.dist / 1000).toFixed(1) + ' km' : u.dist + ' m'}). Podrás elegir tu almuerzo cuando estés en la empresa.`;
    if (u.estado !== 'DENTRO') return 'Aún no confirmamos que estés en la empresa. Espera a que se afine tu ubicación y vuelve a intentar.';
    return '';
}

function horaLimiteAlmuerzoPasada() {
    if (!ALMUERZO_ACTIVO) return false;

    const ahora = new Date();
    const [horaLimite, minutoLimite] = HORA_LIMITE_ALMUERZO.split(':').map(Number);
    const ahoraMinutos = ahora.getHours() * 60 + ahora.getMinutes();
    const limiteMinutos = horaLimite * 60 + minutoLimite;
    return ahoraMinutos > limiteMinutos;
}

async function iniciarRegistro(tipo) {
    // Fuera de la empresa sin modo (teletrabajo/campo): se ofrecen las opciones en lugar de un error
    if (evaluarUbicacion().estado === 'FUERA' && currentMode === 'OFICINA' && posicion.ts && Date.now() - posicion.ts < GPS_LECTURA_VIGENTE_MS) {
        window.abrirOpcionesFuera(tipo);
        return;
    }
    // Lectura de GPS que permita decidir; si no se puede registrar se explica qué hacer.
    // Ya no se abre "Reportar estado de hoy" automáticamente: con un GPS impreciso eso terminaba en
    // ausencias reportadas por personas que estaban en la empresa.
    if (!(await asegurarUbicacionParaRegistrar(tipo))) return;

    const status = calcularStatusActual();
    const esReentrada = status.label.includes('PERMISO') || status.label.includes('CAMPO');

    empleado.tipoRegistro = tipo;

    if (tipo === 'ENTRADA') {
        // Si ya tiene entrada hoy pero tiene salida intermedia o permiso, es re-entrada
        if (estado.tieneEntrada && esReentrada) {
            // Es re-entrada de permiso o campo - registrar directamente como ENTRADA
            empleado.almuerzo = estado.almuerzo || '';
            registrar();
            return;
        }

        if (currentMode === 'TELETRABAJO' || currentMode === 'CAMPO') {
            // En teletrabajo y en campo no almuerza en planta: no se pregunta
            empleado.almuerzo = 'NO';
            registrar();
            return;
        }

        if (horaLimiteAlmuerzoPasada()) {
            mostrarToast(`⚠️ Fuera del horario (límite ${HORA_LIMITE_ALMUERZO}). Se registra almuerzo fuera de planta.`, 'warning');
            empleado.almuerzo = 'NO';
            registrar();
        } else {
            mostrarLunchSelector();
        }
    } else if (tipo === 'SALIDA') {
        empleado.almuerzo = estado.almuerzo || '';
        const horaSalidaConfig = (typeof obtenerHoraSalidaConfigrada === 'function') ? (obtenerHoraSalidaConfigrada() || '16:15') : '16:15';
        if (typeof esAntesDeSalida === 'function' && esAntesDeSalida(horaSalidaConfig)) {
            mostrarModalConfirmacionSalidaAnticipada(horaSalidaConfig);
            return;
        }
        registrar();
    } else if (tipo === 'RETORNO_CAMPO') {
        empleado.tipoRegistro = 'RETORNO_CAMPO';
        registrar();
    }
}

function mostrarModalTipoSalida() {
    const mainContent = document.getElementById('mainContent');
    mainContent.innerHTML = `
            <div class="page">
                <div class="glass-card">
                    <div style="text-align: center; margin-bottom: 24px;">
                        <i class="fas fa-door-open" style="font-size: 48px; color: #dc2626; margin-bottom: 12px;"></i>
                        <h3 style="font-size: clamp(22px, 6vw, 28px); color: #0f172a; margin: 0; font-weight: 700;">Tipo de Salida</h3>
                        <p style="color: #64748b; font-size: clamp(15px, 4.2vw, 18px); margin-top: 10px; line-height: 1.4;">¿Es un permiso o tu salida final?</p>
                    </div>
                    
                    <div class="modal-razones">
                        <div class="razon-item" onclick="seleccionarTipoSalida('intermedia')" style="border: 2px solid #10b981; background: #f0fdf4;">
                            <div class="razon-icon">🔄</div>
                            <div class="razon-label">Permiso (Regreso)</div>
                        </div>

                        <div class="razon-item" onclick="seleccionarTipoSalida('campo')" style="border: 2px solid #f59e0b; background: #fffbeb;">
                            <div class="razon-icon">🚗</div>
                            <div class="razon-label">Salida a Campo</div>
                        </div>
                        
                        <div class="razon-item" onclick="seleccionarTipoSalida('final')">
                            <div class="razon-icon">🚪</div>
                            <div class="razon-label">Salida Final</div>
                        </div>
                    </div>

                    <div class="d-grid gap-2" style="margin-top: 20px;">
                        <button class="btn btn-outline-secondary" onclick="renderHomePage()" style="font-size: clamp(16px, 4.2vw, 18px);">
                            <i class="fas fa-times"></i> Cancelar
                        </button>
                    </div>
                </div>
            </div>
        `;
    ajustarLayout();
}

function mostrarModalTipoSalidaTemprana() {
    const mainContent = document.getElementById('mainContent');
    mainContent.innerHTML = `
            <div class="page">
                <div class="glass-card">
                    <div style="text-align: center; margin-bottom: 20px;">
                        <i class="fas fa-question-circle" style="font-size: 48px; color: #0284c7; margin-bottom: 12px;"></i>
                        <h3 style="font-size: clamp(22px, 6vw, 28px); color: #0f172a; margin: 0; font-weight: 700;">¿Cuál es tu situación?</h3>
                        <p style="color: #64748b; font-size: clamp(15px, 4.2vw, 18px); margin-top: 10px; line-height: 1.4;">Indica si regresas o es tu salida definitiva</p>
                    </div>
                    
                    <div class="modal-razones">
                        <div class="razon-item" onclick="seleccionarTipoSalidaTemprana('permiso')" style="border: 3px solid #10b981; background: linear-gradient(135deg, #f0fdf4 0%, #ecfdf5 100%); box-shadow: 0 6px 20px rgba(16, 185, 129, 0.1);">
                            <div class="razon-icon">🔄</div>
                            <div class="razon-label">Voy a regresar</div>
                            <div style="font-size: clamp(11px, 2.8vw, 12px); color: #64748b; margin-top: 4px;">(Permiso)</div>
                        </div>
                        
                        <div class="razon-item" onclick="seleccionarTipoSalidaTemprana('salida_final')" style="border: 3px solid #ef4444; background: linear-gradient(135deg, #fef2f2 0%, #fee2e2 100%); box-shadow: 0 6px 20px rgba(239, 68, 68, 0.1);">
                            <div class="razon-icon">🚪</div>
                            <div class="razon-label">No regreso hoy</div>
                            <div style="font-size: clamp(11px, 2.8vw, 12px); color: #64748b; margin-top: 4px;">(Salida definitiva)</div>
                        </div>
                    </div>
                    
                    <div class="d-grid gap-2" style="margin-top: 18px;">
                        <button class="btn btn-outline-secondary" onclick="mostrarModalRazonSalida()" style="font-size: clamp(16px, 4.2vw, 18px);">
                            <i class="fas fa-arrow-left"></i> Atrás
                        </button>
                    </div>
                </div>
            </div>
        `;
    ajustarLayout();
}

window.seleccionarTipoSalida = function (tipo) {
    if (tipo === 'final') {
        empleado.tipo_salida = 'FINAL';
        empleado.razon_permiso = '';
        procederConRegistro();
    } else if (tipo === 'intermedia') {
        mostrarModalRazonPermiso();
    } else if (tipo === 'campo') {
        empleado.tipoRegistro = 'SALIDA_CAMPO';
        empleado.tipo_salida = 'TRABAJO_CAMPO';
        empleado.razon_permiso = 'En Campo';
        registrar();
    }
};

window.seleccionarTipoSalidaTemprana = function (tipo) {
    if (tipo === 'salida_final') {
        // Salida temprana final - registrar como SALIDA_TEMPRANA_JUSTIFICADA
        empleado.tipo_salida = 'SALIDA_TEMPRANA_JUSTIFICADA';
        procederConRegistro();
    } else if (tipo === 'permiso') {
        // Si ya seleccionó una razón específica de permiso anteriormente, usarla directamente
        if (razonSalidaTemprana === 'permiso_medico' || razonSalidaTemprana === 'permiso_personal') {
            const razonRef = razonSalidaTemprana === 'permiso_medico' ? 'medico' : 'personal';
            const labelRef = razonSalidaTemprana === 'permiso_medico' ? 'Médico' : 'Personal';
            seleccionarRazonPermisoConSalidaTemprana(razonRef, labelRef);
        } else {
            // Si viene de "Salida Justificada" general, preguntar el tipo de permiso
            mostrarModalRazonPermisoConSalidaTemprana();
        }
    }
};

function mostrarModalRazonPermiso() {
    const mainContent = document.getElementById('mainContent');
    mainContent.innerHTML = `
            <div class="page">
                <div class="glass-card">
                    <div style="text-align: center; margin-bottom: 20px;">
                        <i class="fas fa-hourglass-half" style="font-size: 48px; color: #10b981; margin-bottom: 12px;"></i>
                        <h3 style="font-size: clamp(22px, 6vw, 28px); color: #0f172a; margin: 0; font-weight: 700;">Tipo de Permiso</h3>
                        <p style="color: #64748b; font-size: clamp(15px, 4.2vw, 18px); margin-top: 10px; line-height: 1.4;">¿Cuál es el motivo?</p>
                    </div>
                    
                    <div class="modal-razones">
                        <div class="razon-item" onclick="seleccionarRazonPermiso('medico', 'Médico')">
                            <div class="razon-icon">🏥</div>
                            <div class="razon-label">Médico</div>
                        </div>
                        
                        <div class="razon-item" onclick="seleccionarRazonPermiso('personal', 'Personal')">
                            <div class="razon-icon">👤</div>
                            <div class="razon-label">Personal</div>
                        </div>
                    </div>
                    
                    <div class="d-grid gap-2" style="margin-top: 18px;">
                        <button class="btn btn-outline-secondary" onclick="mostrarModalTipoSalida()" style="font-size: clamp(16px, 4.2vw, 18px);">
                            <i class="fas fa-arrow-left"></i> Atrás
                        </button>
                    </div>
                </div>
            </div>
        `;
    ajustarLayout();
}

function mostrarModalRazonPermisoConSalidaTemprana() {
    const mainContent = document.getElementById('mainContent');
    mainContent.innerHTML = `
            <div class="page">
                <div class="glass-card">
                    <div style="text-align: center; margin-bottom: 20px;">
                        <i class="fas fa-hourglass-half" style="font-size: 48px; color: #10b981; margin-bottom: 12px;"></i>
                        <h3 style="font-size: clamp(22px, 6vw, 28px); color: #0f172a; margin: 0; font-weight: 700;">Tipo de Permiso</h3>
                        <p style="color: #64748b; font-size: clamp(15px, 4.2vw, 18px); margin-top: 10px; line-height: 1.4;">¿Cuál es el motivo?</p>
                    </div>
                    
                    <div class="modal-razones">
                        <div class="razon-item" onclick="seleccionarRazonPermisoConSalidaTemprana('medico', 'Médico')">
                            <div class="razon-icon">🏥</div>
                            <div class="razon-label">Médico</div>
                        </div>
                        
                        <div class="razon-item" onclick="seleccionarRazonPermisoConSalidaTemprana('personal', 'Personal')">
                            <div class="razon-icon">👤</div>
                            <div class="razon-label">Personal</div>
                        </div>
                    </div>
                    
                    <div class="d-grid gap-2" style="margin-top: 18px;">
                        <button class="btn btn-outline-secondary" onclick="mostrarModalTipoSalidaTemprana()" style="font-size: clamp(16px, 4.2vw, 18px);">
                            <i class="fas fa-arrow-left"></i> Atrás
                        </button>
                    </div>
                </div>
            </div>
        `;
    ajustarLayout();
}

window.seleccionarRazonPermiso = function (razon, label) {
    razonPermiso = razon;
    empleado.tipo_salida = 'PERMISO';
    // Estandarizar nombres según solicitud
    const labelEstandar = razon === 'medico' ? 'PERMISO MEDICO' : 'PERMISO PERSONAL';
    empleado.razon_permiso = labelEstandar;
    esPermisoIntermedio = true;

    procederConRegistro();
};

window.seleccionarRazonPermisoConSalidaTemprana = function (razon, label) {
    razonPermiso = razon;
    empleado.tipo_salida = 'PERMISO_CON_SALIDA_TEMPRANA';
    empleado.razon_permiso = razon;
    esPermisoIntermedio = true;

    procederConRegistro();
};

window.cancelarPermiso = function () {
    renderHomePage();
}

function mostrarLunchSelector() {
    const mainContent = document.getElementById('mainContent');
    lugarSeleccionado = null;

    mainContent.innerHTML = `
            <div class="page">
                <div class="glass-card">
                    <div style="text-align: center; margin-bottom: 24px;">
                        <i class="fas fa-utensils" style="font-size: 48px; color: #f59e0b; margin-bottom: 12px;"></i>
                        <h3 style="font-size: clamp(22px, 6vw, 28px); color: #0f172a; margin: 0; font-weight: 700;">¿Dónde almuerzas?</h3>
                        <p style="color: #64748b; font-size: clamp(15px, 4.2vw, 18px); margin-top: 10px; line-height: 1.4;">Selecciona tu opción de almuerzo para hoy</p>
                    </div>
                    
                    <div class="modal-razones">
                        <div class="razon-item" onclick="seleccionarLugar('SI')" id="lunchSi">
                            <div class="razon-icon">🏢</div>
                            <div class="razon-label">En planta</div>
                            <div style="font-size: 11px; color: #64748b; margin-top: 4px;">Almuerzo en empresa</div>
                        </div>
                        
                        <div class="razon-item" onclick="seleccionarLugar('NO')" id="lunchNo">
                            <div class="razon-icon">🏠</div>
                            <div class="razon-label">Fuera</div>
                            <div style="font-size: 11px; color: #64748b; margin-top: 4px;">Almuerzo externo</div>
                        </div>
                    </div>
                    
                    <div class="d-grid gap-2" style="margin-top: 24px;">
                        <button class="btn btn-primary btn-lg" onclick="confirmarMenuYOpcion()" id="btnConfirmarAlmuerzo" disabled style="font-size: clamp(16px, 4.2vw, 18px); padding: 14px;">
                            <i class="fas fa-check-circle"></i> Confirmar y registrar
                        </button>
                        <button class="btn btn-outline-secondary" onclick="volverAHome()" style="font-size: clamp(16px, 4.2vw, 18px);">
                            <i class="fas fa-times"></i> Cancelar
                        </button>
                    </div>
                </div>
            </div>
        `;
    ajustarLayout();
}

function volverAHome() {
    lugarSeleccionado = null;
    if (isAuthenticated) {
        renderHomePage();
    } else {
        renderAuthScreen();
    }
    ajustarLayout();
}

// ========== UTILIDADES DE NOMBRES Y FOTOS ==========
function capitalizarTexto(str) {
    if (!str) return '';
    return str.charAt(0).toUpperCase() + str.slice(1).toLowerCase();
}

function extraerPrimerNombre(nombreCompleto) {
    if (!nombreCompleto) return 'Colaborador';
    const partes = nombreCompleto.trim().split(/\s+/);
    if (partes.length >= 3) {
        // En Ecuador formato habitual: [Apellido 1] [Apellido 2] [Primer Nombre] [Segundo Nombre...]
        return capitalizarTexto(partes[2]);
    }
    return capitalizarTexto(partes[0]);
}
window.extraerPrimerNombre = extraerPrimerNombre;

// ========== VERIFICACIÓN DE CONTRASEÑA ENCRIPTADA ==========
async function verificarPIN(porHuella) {
    porHuella = porHuella === true;   // huella o rostro: la firma del celular reemplaza a la contraseña
    const empleadoId = document.getElementById('loginEmployeeId')?.value.trim();
    const rawPass = porHuella ? '__huella__' : document.getElementById('pinInput')?.value.trim();

    if (!empleadoId) {
        mostrarToast('Ingresa tu ID / Cédula de empleado', 'warning');
        document.getElementById('loginEmployeeId')?.focus();
        return;
    }

    if (!rawPass) {
        mostrarToast('Ingresa tu contraseña de acceso', 'error');
        document.getElementById('pinInput')?.focus();
        return;
    }

    try {
        const passHash = porHuella ? '__huella__' : await hashPassword(rawPass);
        // 1. Probar validación con Hash Criptográfico
        let res = await verificarPINAPI(passHash, deviceToken, empleadoId);

        // 2. Fallback de retrocompatibilidad para usuarios antiguos con PIN plano
        if (!porHuella && (!res || !res.valido) && !res?.debeRegistrarPin && (!res?.error || res?.error === "Contraseña incorrecta")) {
            const resPlain = await verificarPINAPI(rawPass, deviceToken, empleadoId);
            if (resPlain && resPlain.valido) {
                res = resPlain;
            }
        }

        if (res.error) {
            const error = (!porHuella && /contraseña incorrecta/i.test(res.error)) ? 'Contraseña incorrecta. Revísala o toca «¿Olvidaste tu contraseña?».' : res.error;
            const pinResult = document.getElementById('pinResult');
            if (pinResult) {
                pinResult.classList.remove('hidden');
                pinResult.textContent = '❌ ' + error;
            }
            mostrarToast(error, 'error');
            authResaltarGuardia();

            if (res.debeRegistrarPin) {
                setTimeout(() => mostrarRegistroInicial(), 1400);
            }
            return;
        }

        if (res.valido) {
            // Seguridad etapa 1: sesión de Firebase Auth en segundo plano (si falla, no cambia nada)
            if (window.SesionFirebase && !porHuella) window.SesionFirebase.abrir(res.empleado.id, passHash);   // con huella la sesión ya quedó abierta
            localStorage.setItem('SESSION_DATA', JSON.stringify({
                empleadoId: res.empleado.id,
                token: deviceToken,
                timestamp: new Date().toISOString()
            }));

            // Cargar estado en paralelo con la animación de transición
            const estadoPromise = obtenerEstado(res.empleado.id, null).catch(e => ({ error: e.message }));
            const splashPromise = mostrarSplashTransicion({
                titulo: "¡Identidad Verificada!",
                nombreEmpleado: res.empleado.nombre || 'Colaborador',
                subtitulo: "Acceso concedido. Ingresando a tu credencial digital...",
                icono: "lock",
                detalles: [
                    "Credenciales autenticadas",
                    "Sincronizando estado de hoy"
                ],
                duracion: 1400
            });

            const [estadoRes] = await Promise.all([estadoPromise, splashPromise]);

            estado = {
                tieneEntrada: estadoRes.tieneEntrada || false,
                tieneSalida: estadoRes.tieneSalida || false,
                horaEntrada: estadoRes.horaEntrada || null,
                horaSalida: estadoRes.horaSalida || null,
                almuerzo: estadoRes.almuerzo || null,
                esSupervisor: estadoRes.esSupervisor || false
            };

            empleado = {
                id: res.empleado.id,
                nombre: res.empleado.nombre || 'Empleado',
                area: res.empleado.area || 'Área',
                foto_url: res.empleado.foto_url || '',
                cargo: res.empleado.cargo || '',
                fechaNacimiento: res.empleado.fechaNacimiento || '',
                telefono: res.empleado.telefono || '',
                baseLat: res.empleado.baseLat || null,
                baseLng: res.empleado.baseLng || null,
                campoAutorizado: res.empleado.campoAutorizado === true,
                visitaComercial: res.empleado.visitaComercial === true,
                campoDesde: res.empleado.campoDesde || '',
                campoHasta: res.empleado.campoHasta || '',
                tipoPersonal: res.empleado.tipoPersonal || '',
                extrasAuto: res.empleado.extrasAuto || '',
                horario_especial: res.empleado.horario_especial || '',
                campoSolicitud: res.empleado.campoSolicitud || null,
                teletrabajoHabilitado: res.empleado.teletrabajoHabilitado === true || (typeof estadoRes !== 'undefined' && estadoRes && estadoRes.teletrabajoHabilitado === true),
                teletrabajoAviso: res.empleado.teletrabajoAviso === true || (typeof estadoRes !== 'undefined' && estadoRes && estadoRes.teletrabajoAviso === true),
                pagos_url: estadoRes.pagos_url || '',
                cultura_habilitada: (res.empleado.cultura_habilitada !== undefined) ? res.empleado.cultura_habilitada : estadoRes.cultura_habilitada,
                cultura_activa: (res.empleado.cultura_activa !== undefined) ? res.empleado.cultura_activa : estadoRes.cultura_activa,
                tipoRegistro: '',
                almuerzo: ''
            };

            actualizarInterfazSegunCargo();
            isAuthenticated = true;
            obtenerRegistrosEmpleado();

            const bottomNav = document.querySelector('.bottom-nav');
            if (bottomNav) bottomNav.style.display = 'flex';

            // Si el PIN es antiguo, se obliga a crear una contraseña antes de entrar
            if (res.debeActualizarPassword) {
                renderMigrarPasswordScreen();
            } else if (!empleado.telefono || empleado.telefono.trim() === '') {
                renderUpdateDataScreen();
            } else {
                if (esCumpleanos(empleado.fechaNacimiento)) {
                    setTimeout(celebrarCumpleanos, 1000);
                }
                renderHomePage();
            }
            if (_authVuelveDeRecuperar) {
                _authVuelveDeRecuperar = false;
                currentPage = 'home';
                mostrarToast('Listo. Ahora vuelve a tocar tu marcación.', 'success');
            }
        } else {
            authResaltarGuardia();
            mostrarToast('Contraseña incorrecta', 'error');
        }
    } catch (error) {
        mostrarToast('Error de conexión: ' + error.message, 'error');
    }
    ajustarLayout();
}

let _esVinculacionDispositivoExistente = false;
let _verificarEstadoTimeout = null;

function mostrarLoaderVerificacionEmpleado(empleadoId) {
    const alertBox = document.getElementById('registroStatusAlert');
    if (!alertBox) return;
    alertBox.classList.remove('hidden');
    alertBox.className = "alert alert-light py-3 px-3 small mb-3 text-center border";
    alertBox.style.borderRadius = "16px";
    alertBox.style.background = "linear-gradient(135deg, #f8fafc 0%, #f1f5f9 100%)";
    alertBox.style.borderColor = "#cbd5e1";
    alertBox.style.boxShadow = "0 4px 14px rgba(0,0,0,0.04)";
    alertBox.innerHTML = `
        <div style="display:flex; flex-direction:column; align-items:center; justify-content:center; gap:8px; padding:6px 0;">
            <div class="spinner-border text-primary" style="width:2.2rem; height:2.2rem; border-width:0.22em;" role="status">
                <span class="visually-hidden">Buscando...</span>
            </div>
            <div>
                <strong style="font-size:13.5px; color:#0f172a; display:block;">Verificando usuario...</strong>
                <span style="font-size:11.5px; color:#64748b;">Buscando cuenta para ID: <strong style="color:#0284c7;">${escapeHtml(empleadoId)}</strong></span>
            </div>
        </div>
    `;
}

function verificarEstadoCuentaEmpleadoDebounced() {
    clearTimeout(_verificarEstadoTimeout);
    const empleadoId = document.getElementById('registroEmployeeId')?.value.trim();
    const alertBox = document.getElementById('registroStatusAlert');

    if (!empleadoId || empleadoId.length < 1) {
        if (alertBox) alertBox.classList.add('hidden');
        return;
    }

    // Mostrar animación y mensaje de carga de forma inmediata al teclear
    mostrarLoaderVerificacionEmpleado(empleadoId);

    _verificarEstadoTimeout = setTimeout(() => {
        verificarEstadoCuentaEmpleado();
    }, 280);
}
window.verificarEstadoCuentaEmpleadoDebounced = verificarEstadoCuentaEmpleadoDebounced;

window.irAIniciarSesionDesdeRegistro = function(empleadoId) {
    empleadoId = empleadoId || document.getElementById('registroEmployeeId')?.value.trim();
    volverAPIN();
    const loginIdInput = document.getElementById('loginEmployeeId');
    if (loginIdInput && empleadoId) {
        loginIdInput.value = empleadoId;
        document.getElementById('pinInput')?.focus();
    }
};

window.mostrarModalCambioPassword = function(empleadoId) {
    empleadoId = empleadoId || document.getElementById('registroEmployeeId')?.value.trim();
    if (!empleadoId) {
        mostrarToast('Ingresa tu ID de empleado primero', 'warning');
        return;
    }

    const modalId = 'modalCambiarPasswordDirecto';
    let modalEl = document.getElementById(modalId);
    if (modalEl) modalEl.remove();

    modalEl = document.createElement('div');
    modalEl.id = modalId;
    document.body.appendChild(modalEl);

    modalEl.innerHTML = `
        <div class="modal fade show" style="display:block; background:rgba(15,23,42,0.75); backdrop-filter:blur(6px); z-index:10500;" tabindex="-1">
            <div class="modal-dialog modal-dialog-centered" style="max-width:390px; margin:16px auto;">
                <div class="modal-content border-0 shadow-lg" style="border-radius:22px; overflow:hidden; background:#ffffff;">
                    <div class="modal-header border-0 pb-0 pt-4 px-4 text-center justify-content-center flex-column">
                        <div style="width:56px; height:56px; border-radius:50%; background:#eff6ff; color:#2563eb; display:flex; align-items:center; justify-content:center; font-size:24px; margin-bottom:12px; box-shadow:0 4px 12px rgba(37,99,235,0.15);">
                            <i class="fas fa-key"></i>
                        </div>
                        <h5 class="modal-title fw-bold" style="color:#0f172a; font-size:19px;">Cambiar Contraseña</h5>
                        <p class="text-muted small mb-0 mt-1">Usuario ID: <strong style="color:#0284c7;">${escapeHtml(empleadoId)}</strong></p>
                    </div>
                    <div class="modal-body p-4">
                        <div class="mb-3 text-start">
                            <label class="form-label small fw-bold text-secondary mb-1">Contraseña Actual</label>
                            <div class="input-group">
                                <input type="password" id="chgPassActual" class="form-control form-control-lg" placeholder="Ingresa tu clave actual" autocomplete="current-password">
                                <button class="btn btn-outline-secondary" type="button" onclick="togglePassVisibility('chgPassActual', this)"><i class="fas fa-eye"></i></button>
                            </div>
                        </div>
                        <div class="mb-3 text-start">
                            <label class="form-label small fw-bold text-secondary mb-1">Nueva Contraseña</label>
                            <div class="input-group">
                                <input type="password" id="chgPassNueva" class="form-control form-control-lg" placeholder="Mínimo 4 caracteres" autocomplete="new-password">
                                <button class="btn btn-outline-secondary" type="button" onclick="togglePassVisibility('chgPassNueva', this)"><i class="fas fa-eye"></i></button>
                            </div>
                        </div>
                        <div class="mb-4 text-start">
                            <label class="form-label small fw-bold text-secondary mb-1">Confirmar Nueva Contraseña</label>
                            <div class="input-group">
                                <input type="password" id="chgPassConfirm" class="form-control form-control-lg" placeholder="Repite la nueva clave" autocomplete="new-password">
                                <button class="btn btn-outline-secondary" type="button" onclick="togglePassVisibility('chgPassConfirm', this)"><i class="fas fa-eye"></i></button>
                            </div>
                        </div>
                        <button class="btn btn-primary btn-lg w-100 py-3 mb-2" onclick="ejecutarCambioPasswordDirecto('${escapeHtml(empleadoId)}')" style="border-radius:14px; font-weight:700; background:linear-gradient(135deg, #2563eb, #1d4ed8); border:none; box-shadow:0 4px 14px rgba(37,99,235,0.3);">
                            <i class="fas fa-save me-1"></i> Actualizar y Vincular
                        </button>
                        <button class="btn btn-light w-100 py-2" onclick="cerrarModalCambioPassword()" style="border-radius:12px; font-weight:600; color:#64748b;">
                            Cancelar
                        </button>
                    </div>
                </div>
            </div>
        </div>
    `;
};

window.cerrarModalCambioPassword = function() {
    const modalEl = document.getElementById('modalCambiarPasswordDirecto');
    if (modalEl) modalEl.remove();
};

window.ejecutarCambioPasswordDirecto = async function(empleadoId) {
    const actual = document.getElementById('chgPassActual')?.value.trim();
    const nueva = document.getElementById('chgPassNueva')?.value.trim();
    const confirm = document.getElementById('chgPassConfirm')?.value.trim();

    if (!actual) {
        mostrarToast('Ingresa tu contraseña actual', 'warning');
        return;
    }
    if (!nueva || nueva.length < 4) {
        mostrarToast('La nueva contraseña debe tener al menos 4 caracteres', 'warning');
        return;
    }
    if (nueva !== confirm) {
        mostrarToast('Las nuevas contraseñas no coinciden', 'warning');
        return;
    }

    try {
        const actualHash = await hashPassword(actual);
        const resCheck = await registrarDispositivoConPIN(empleadoId, actualHash, deviceToken, actual);
        if (resCheck.error) {
            mostrarToast(resCheck.error, 'error');
            return;
        }

        const nuevaHash = await hashPassword(nueva);
        const params = {
            accion: 'actualizarPerfilEmpleado',
            empleadoId: empleadoId,
            passwordHash: nuevaHash,
            oldPasswordHash: actualHash   // el servidor vuelve a comprobar la actual antes de cambiarla
        };

        if (window.FirebaseBackend && window.USE_FIREBASE) {
            await window.FirebaseBackend.actualizarPerfilEmpleado(params);
        } else {
            await jsonpRequest(params);
        }

        cerrarModalCambioPassword();

        localStorage.setItem('SESSION_DATA', JSON.stringify({
            empleadoId,
            token: deviceToken,
            timestamp: new Date().toISOString()
        }));

        const estadoPromise = obtenerEstado(empleadoId, null);
        const splashPromise = mostrarSplashTransicion({
            titulo: "¡Contraseña Actualizada!",
            nombreEmpleado: resCheck.empleado?.nombre || empleadoId,
            subtitulo: "Tu nueva clave ha sido guardada y tu dispositivo vinculado exitosamente.",
            icono: "lock",
            detalles: [
                "Clave encriptada SHA-256",
                "Dispositivo verificado",
                "Acceso concedido"
            ],
            duracion: 1700
        });

        const [estadoRes] = await Promise.all([estadoPromise, splashPromise]);

        if (!estadoRes.error) {
            estado = {
                tieneEntrada: estadoRes.tieneEntrada || false,
                tieneSalida: estadoRes.tieneSalida || false,
                horaEntrada: estadoRes.horaEntrada || null,
                horaSalida: estadoRes.horaSalida || null,
                almuerzo: estadoRes.almuerzo || null,
                esSupervisor: estadoRes.esSupervisor || false
            };
            empleado = {
                id: estadoRes.id,
                nombre: estadoRes.nombre,
                area: estadoRes.area,
                foto_url: estadoRes.foto_url,
                cargo: estadoRes.cargo || '',
                telefono: estadoRes.telefono || '',
                fechaNacimiento: estadoRes.fechaNacimiento || '',
                baseLat: estadoRes.baseLat || null,
                baseLng: estadoRes.baseLng || null,
                campoAutorizado: estadoRes.campoAutorizado === true,
                visitaComercial: estadoRes.visitaComercial === true,
                campoDesde: estadoRes.campoDesde || '',
                campoHasta: estadoRes.campoHasta || '',
                tipoPersonal: estadoRes.tipoPersonal || '',
                extrasAuto: estadoRes.extrasAuto || '',
                horario_especial: estadoRes.horario_especial || '',
                campoSolicitud: estadoRes.campoSolicitud || null,
                teletrabajoHabilitado: estadoRes.teletrabajoHabilitado === true,
                teletrabajoAviso: estadoRes.teletrabajoAviso === true,
                tipoRegistro: '',
                almuerzo: ''
            };
            actualizarInterfazSegunCargo();
            isAuthenticated = true;
            obtenerRegistrosEmpleado();

            const bottomNav = document.querySelector('.bottom-nav');
            if (bottomNav) bottomNav.style.display = 'flex';

            renderHomePage();
        }
    } catch(e) {
        mostrarToast('Error al actualizar contraseña: ' + e.message, 'error');
    }
};

async function verificarEstadoCuentaEmpleado() {
    const empleadoId = document.getElementById('registroEmployeeId')?.value.trim();
    const alertBox = document.getElementById('registroStatusAlert');
    const containerConfirm = document.getElementById('containerPasswordConfirm');
    const lblPassword = document.getElementById('lblRegistroPassword');
    const btnSubmit = document.getElementById('btnConfirmarRegistro');
    const helpText = document.getElementById('registroHelpText');

    if (!empleadoId || empleadoId.length < 1) {
        if (alertBox) alertBox.classList.add('hidden');
        return;
    }

    mostrarLoaderVerificacionEmpleado(empleadoId);

    try {
        const res = await jsonpRequest({ accion: 'verificarEmpleadoTienePin', empleadoId });
        if (res && res.ok) {
            _esVinculacionDispositivoExistente = res.tienePin;

            if (alertBox) {
                alertBox.classList.remove('hidden');
                const primerNombre = extraerPrimerNombre(res.nombre);
                const fotoRaw = res.foto_url || res.foto || res.fotoUrl || res.url_foto || '';
                const fotoFixed = typeof window.fixFotoUrl === 'function' ? window.fixFotoUrl(fotoRaw) : (typeof fixFotoUrl === 'function' ? fixFotoUrl(fotoRaw) : fotoRaw);
                const defaultAvatar = `https://ui-avatars.com/api/?name=${encodeURIComponent(primerNombre || 'U')}&background=${res.tienePin ? 'f59e0b' : '0284c7'}&color=fff&bold=true`;
                const fotoUrl = fotoFixed || defaultAvatar;

                const borderColor = res.tienePin ? '#f59e0b' : '#10b981';
                const badgeBg = res.tienePin ? '#fef3c7' : '#dcfce7';
                const badgeColor = res.tienePin ? '#b45309' : '#15803d';
                const badgeIcon = res.tienePin ? 'fa-key' : 'fa-user-plus';
                const badgeLabel = res.tienePin ? 'Contraseña Registrada' : 'Primera Vinculación';

                if (res.tienePin) {
                    alertBox.className = "alert alert-warning py-3 px-3 small mb-3 text-start";
                    alertBox.innerHTML = `
                        <div style="display:flex; flex-direction:column; align-items:center; text-align:center; gap:8px;">
                            <div style="position:relative; width:96px; height:96px; margin:0 auto;">
                                <img src="${fotoUrl}" alt="${escapeHtml(res.nombre)}" style="width:96px; height:96px; min-width:96px; border-radius:50%; object-fit:cover; border:3.5px solid ${borderColor}; box-shadow:0 4px 14px rgba(0,0,0,0.14); background:#f1f5f9; display:block;" onerror="this.onerror=null; this.src='${defaultAvatar}';">
                                <span style="position:absolute; bottom:2px; right:2px; width:26px; height:26px; border-radius:50%; background:${borderColor}; color:white; display:flex; align-items:center; justify-content:center; font-size:12px; border:2px solid white; box-shadow:0 2px 5px rgba(0,0,0,0.2);">
                                    <i class="fas ${badgeIcon}"></i>
                                </span>
                            </div>
                            <div>
                                <h4 style="font-size:18px; font-weight:800; color:#0f172a; margin:0;">¡Hola, ${escapeHtml(primerNombre)}! 👋</h4>
                                <div style="font-size:11.5px; font-weight:600; color:#64748b; margin-top:2px;">${escapeHtml(res.nombre)}</div>
                                <span style="display:inline-block; font-size:11px; font-weight:700; background:${badgeBg}; color:${badgeColor}; padding:2px 10px; border-radius:12px; margin-top:4px;">
                                    <i class="fas ${badgeIcon} me-1"></i>${badgeLabel}
                                </span>
                            </div>
                            <div style="font-size:12px; color:#475569; line-height:1.4; margin-top:2px;">
                                Tu cuenta ya posee contraseña registrada. Ingrésala abajo para autorizar y vincular este dispositivo.
                            </div>
                        </div>

                        <div class="mt-3 pt-2 border-top" style="display:grid; grid-template-columns:1fr 1fr; gap:8px;">
                            <button type="button" class="btn btn-outline-primary py-2" onclick="irAIniciarSesionDesdeRegistro('${escapeHtml(empleadoId)}')" style="border-radius:10px; font-size:11.5px; font-weight:700;">
                                <i class="fas fa-sign-in-alt me-1"></i> Iniciar Sesión
                            </button>
                            <button type="button" class="btn btn-outline-warning py-2" onclick="mostrarModalCambioPassword('${escapeHtml(empleadoId)}')" style="border-radius:10px; font-size:11.5px; font-weight:700; color:#b45309; border-color:#f59e0b; background:#fffbeb;">
                                <i class="fas fa-key me-1"></i> Cambiar Clave
                            </button>
                        </div>

                        <div class="mt-2 pt-2 border-top" style="font-size:11px; color:#64748b;">
                            <div style="font-weight:700; color:#b45309; margin-bottom:2px;"><i class="fas fa-shield-alt me-1"></i> Restricciones y Seguridad:</div>
                            <ul style="margin:0; padding-left:16px; line-height:1.4;">
                                <li><strong>Dispositivo único:</strong> Al vincular este equipo, cualquier otro teléfono previo quedará desvinculado automáticamente.</li>
                                <li><strong>Identidad y GPS:</strong> Tu marcación es personal y se valida por geolocalización.</li>
                            </ul>
                        </div>
                    `;
                    if (containerConfirm) containerConfirm.style.display = 'none';
                    if (lblPassword) lblPassword.innerText = "Contraseña Registrada";
                    if (btnSubmit) btnSubmit.innerHTML = `<i class="fas fa-link me-1"></i> Autorizar y Vincular Dispositivo`;
                    if (helpText) helpText.innerText = "🔒 Al vincular este equipo, cualquier otro teléfono previo quedará desvinculado automáticamente.";
                } else {
                    alertBox.className = "alert alert-info py-3 px-3 small mb-3 text-start";
                    alertBox.innerHTML = `
                        <div style="display:flex; flex-direction:column; align-items:center; text-align:center; gap:8px;">
                            <div style="position:relative; width:96px; height:96px; margin:0 auto;">
                                <img src="${fotoUrl}" alt="${escapeHtml(res.nombre)}" style="width:96px; height:96px; min-width:96px; border-radius:50%; object-fit:cover; border:3.5px solid ${borderColor}; box-shadow:0 4px 14px rgba(0,0,0,0.14); background:#f1f5f9; display:block;" onerror="this.onerror=null; this.src='${defaultAvatar}';">
                                <span style="position:absolute; bottom:2px; right:2px; width:26px; height:26px; border-radius:50%; background:${borderColor}; color:white; display:flex; align-items:center; justify-content:center; font-size:12px; border:2px solid white; box-shadow:0 2px 5px rgba(0,0,0,0.2);">
                                    <i class="fas ${badgeIcon}"></i>
                                </span>
                            </div>
                            <div>
                                <h4 style="font-size:18px; font-weight:800; color:#0f172a; margin:0;">¡Hola, ${escapeHtml(primerNombre)}! 👋</h4>
                                <div style="font-size:11.5px; font-weight:600; color:#64748b; margin-top:2px;">${escapeHtml(res.nombre)}</div>
                                <span style="display:inline-block; font-size:11px; font-weight:700; background:${badgeBg}; color:${badgeColor}; padding:2px 10px; border-radius:12px; margin-top:4px;">
                                    <i class="fas ${badgeIcon} me-1"></i>${badgeLabel}
                                </span>
                            </div>
                            <div style="font-size:12px; color:#475569; line-height:1.4; margin-top:2px;">
                                Es tu primera vinculación. Crea una contraseña personal para acceder al sistema.
                            </div>
                        </div>

                        <div class="mt-2 pt-2 border-top" style="font-size:11px; color:#64748b;">
                            <div style="font-weight:700; color:#0369a1; margin-bottom:2px;"><i class="fas fa-info-circle me-1"></i> Requisitos y Restricciones:</div>
                            <ul style="margin:0; padding-left:16px; line-height:1.4;">
                                <li>Mínimo <strong>4 caracteres</strong> (letras o números fáciles de recordar).</li>
                                <li><strong>Dispositivo único:</strong> Solo podrás registrar asistencia desde este equipo vinculado.</li>
                                <li>El registro es <strong>personal e intransferible</strong> con verificación GPS.</li>
                            </ul>
                        </div>
                    `;
                    if (containerConfirm) containerConfirm.style.display = 'block';
                    if (lblPassword) lblPassword.innerText = "Nueva Contraseña";
                    if (btnSubmit) btnSubmit.innerHTML = `<i class="fas fa-check-circle me-1"></i> Crear Contraseña y Vincular`;
                    if (helpText) helpText.innerText = "🔑 Recuerda esta contraseña, la usarás cada vez que ingreses al sistema.";
                }
            }
        } else if (res && res.error) {
            if (alertBox) {
                alertBox.classList.remove('hidden');
                alertBox.className = "alert alert-danger py-2 px-3 small mb-3 text-start";
                alertBox.innerHTML = `
                    <div style="display:flex; align-items:center; gap:8px;">
                        <i class="fas fa-exclamation-triangle text-danger" style="font-size:16px; flex-shrink:0;"></i>
                        <div>
                            <strong>No se pudo verificar ID:</strong>
                            <div style="font-size:11px; margin-top:1px;">${escapeHtml(res.error)}</div>
                        </div>
                    </div>
                `;
            }
        }
    } catch (e) {
        console.warn("Aviso al consultar estado del empleado:", e);
    }
}
window.verificarEstadoCuentaEmpleado = verificarEstadoCuentaEmpleado;

async function confirmarRegistroInicial() {
    const empleadoId = document.getElementById('registroEmployeeId')?.value.trim();
    const password = document.getElementById('registroPasswordInput')?.value.trim();
    const passConfirm = document.getElementById('registroPasswordConfirm')?.value.trim();

    if (!empleadoId) {
        mostrarToast('Ingresa tu ID / Cédula de empleado', 'error');
        return;
    }
    if (!password) {
        mostrarToast('Ingresa tu contraseña', 'error');
        return;
    }

    if (!_esVinculacionDispositivoExistente) {
        if (password.length < 4) {
            mostrarToast('La contraseña debe tener al menos 4 caracteres', 'error');
            return;
        }
        if (password !== passConfirm) {
            mostrarToast('Las contraseñas no coinciden', 'error');
            return;
        }
    }

    try {
        const passHash = await hashPassword(password);
        const res = await registrarDispositivoConPIN(empleadoId, passHash, deviceToken, password);

        if (res.error) {
            mostrarToast(res.error, 'error');
            return;
        }

        if (res.ok) {
            if (window.SesionFirebase) window.SesionFirebase.abrir(empleadoId, passHash);   // seguridad etapa 1
            const esVinculacion = res.esVinculacionExistente;
            localStorage.setItem('SESSION_DATA', JSON.stringify({
                empleadoId,
                token: deviceToken,
                timestamp: new Date().toISOString()
            }));

            // Sincronizar estado en paralelo con la animación de transición
            const estadoPromise = obtenerEstado(empleadoId, null);
            const splashPromise = mostrarSplashTransicion({
                titulo: esVinculacion ? "¡Dispositivo Vinculado!" : "¡Contraseña Creada!",
                nombreEmpleado: res.empleado?.nombre || empleadoId,
                subtitulo: "Tu cuenta ha sido autorizada correctamente. Preparando tu credencial digital...",
                icono: "check",
                detalles: [
                    "Contraseña y credenciales validadas",
                    "Dispositivo enlazado con éxito",
                    "Credencial corporativa lista"
                ],
                duracion: 1700
            });

            const [estadoRes] = await Promise.all([estadoPromise, splashPromise]);

            if (!estadoRes.error) {
                estado = {
                    tieneEntrada: estadoRes.tieneEntrada || false,
                    tieneSalida: estadoRes.tieneSalida || false,
                    horaEntrada: estadoRes.horaEntrada || null,
                    horaSalida: estadoRes.horaSalida || null,
                    almuerzo: estadoRes.almuerzo || null,
                    esSupervisor: estadoRes.esSupervisor || false
                };
                empleado = {
                    id: estadoRes.id,
                    nombre: estadoRes.nombre,
                    area: estadoRes.area,
                    foto_url: estadoRes.foto_url,
                    cargo: estadoRes.cargo || '',
                    telefono: estadoRes.telefono || '',
                    fechaNacimiento: estadoRes.fechaNacimiento || '',
                    baseLat: estadoRes.baseLat || null,
                    baseLng: estadoRes.baseLng || null,
                    campoAutorizado: estadoRes.campoAutorizado === true,
                    visitaComercial: estadoRes.visitaComercial === true,
                    campoDesde: estadoRes.campoDesde || '',
                    campoHasta: estadoRes.campoHasta || '',
                    tipoPersonal: estadoRes.tipoPersonal || '',
                    extrasAuto: estadoRes.extrasAuto || '',
                    horario_especial: estadoRes.horario_especial || '',
                    campoSolicitud: estadoRes.campoSolicitud || null,
                    teletrabajoHabilitado: estadoRes.teletrabajoHabilitado === true,
                    teletrabajoAviso: estadoRes.teletrabajoAviso === true,
                    cultura_habilitada: estadoRes.cultura_habilitada,
                    cultura_activa: estadoRes.cultura_activa,
                    tipoRegistro: '',
                    almuerzo: ''
                };

                actualizarInterfazSegunCargo();
                isAuthenticated = true;
                obtenerRegistrosEmpleado();

                const bottomNav = document.querySelector('.bottom-nav');
                if (bottomNav) bottomNav.style.display = 'flex';

                if (esCumpleanos(empleado.fechaNacimiento)) {
                    setTimeout(celebrarCumpleanos, 1000);
                }

                const faltas = obtenerDiasFaltantes();
                if (faltas.length > 0 && sessionStorage.getItem('justificar_popup_saltado') !== 'true') {
                    mostrarModalFaltasPasadas(faltas);
                } else {
                    renderHomePage();
                }
            } else {
                const bottomNav = document.querySelector('.bottom-nav');
                if (bottomNav) bottomNav.style.display = 'flex';
                renderHomePage();
            }
        }
    } catch (e) {
        mostrarToast('Error de registro: ' + e.message, 'error');
    }
}

// ========== ACTUALIZACIÓN DE DATOS OBLIGATORIA (TELÉFONO) ==========
function renderUpdateDataScreen() {
    currentPage = 'updateData';
    const mainContent = document.getElementById('mainContent');
    
    // Ocultar bottom nav si está visible
    const bottomNav = document.querySelector('.bottom-nav');
    if (bottomNav) bottomNav.style.display = 'none';

    // Formatear fecha para el input type="date" si ya existe en formato dd/mm/yyyy o yyyy-mm-dd
    let fechaDateValue = '';
    if (empleado.fechaNacimiento) {
        const parts = empleado.fechaNacimiento.split('/');
        if (parts.length === 3) {
            fechaDateValue = `${parts[2]}-${parts[1]}-${parts[0]}`;
        } else {
            fechaDateValue = empleado.fechaNacimiento;
        }
    }

    mainContent.innerHTML = `
            <div class="page" style="animation: fadeIn 0.4s ease; background-color: #f8fafc; min-height: 100vh; padding-top: 20px;">
                <div class="glass-card" style="border-radius: 24px; padding: 32px 24px; background: linear-gradient(145deg, #ffffff 0%, #f1f5f9 100%); box-shadow: 0 20px 40px rgba(0,0,0,0.08); border: 1px solid rgba(255,255,255,1); text-align: center; max-width: 400px; margin: 0 auto;">
                    
                    <div style="width: 72px; height: 72px; background: linear-gradient(135deg, #e0f2fe 0%, #bae6fd 100%); border-radius: 50%; display: flex; align-items: center; justify-content: center; margin: 0 auto 20px auto; box-shadow: 0 8px 16px rgba(2,132,199,0.15);">
                        <i class="fas fa-user-edit" style="font-size: 32px; color: #0284c7;"></i>
                    </div>

                    <h3 style="color: #0f172a; font-weight: 800; font-size: 1.5rem; margin-bottom: 8px;">Actualización de Datos</h3>
                    <p style="color: #64748b; font-size: 0.95rem; margin-bottom: 24px; line-height: 1.5;">Por favor confirma tus datos de contacto para mantener tu expediente laboral al día y recibir comunicados oficiales y comprobantes de pago.</p>

                    <form id="frmUpdateData" onsubmit="guardarDatosPersonales(event)" style="text-align: left;">
                        <div class="form-group" style="margin-bottom: 20px;">
                            <label style="display: block; font-size: 0.85rem; font-weight: 700; color: #475569; margin-bottom: 8px; text-transform: uppercase; letter-spacing: 0.5px;">Teléfono Móvil / Celular <span style="color: #ef4444;">*</span></label>
                            <div style="position: relative;">
                                <i class="fas fa-phone-alt" style="position: absolute; left: 16px; top: 50%; transform: translateY(-50%); color: #94a3b8; font-size: 1.1rem;"></i>
                                <input type="tel" id="updTelefono" class="form-control" placeholder="Ej. 0991234567" required style="width: 100%; padding: 14px 14px 14px 44px; border: 2px solid #e2e8f0; border-radius: 14px; font-size: 1.05rem; color: #0f172a; transition: all 0.2s ease; background: #ffffff;" onfocus="this.style.borderColor='#3b82f6'; this.style.boxShadow='0 0 0 4px rgba(59,130,246,0.1)';" onblur="this.style.borderColor='#e2e8f0'; this.style.boxShadow='none';">
                            </div>
                        </div>

                        <div class="form-group" style="margin-bottom: 28px;">
                            <label style="display: block; font-size: 0.85rem; font-weight: 700; color: #475569; margin-bottom: 8px; text-transform: uppercase; letter-spacing: 0.5px;">Fecha de Nacimiento (Opcional)</label>
                            <div style="position: relative;">
                                <i class="fas fa-calendar-alt" style="position: absolute; left: 16px; top: 50%; transform: translateY(-50%); color: #94a3b8; font-size: 1.1rem;"></i>
                                <input type="date" id="updFechaNacimiento" value="${fechaDateValue}" class="form-control" style="width: 100%; padding: 14px 14px 14px 44px; border: 2px solid #e2e8f0; border-radius: 14px; font-size: 1.05rem; color: #0f172a; transition: all 0.2s ease; background: #ffffff;" onfocus="this.style.borderColor='#3b82f6'; this.style.boxShadow='0 0 0 4px rgba(59,130,246,0.1)';" onblur="this.style.borderColor='#e2e8f0'; this.style.boxShadow='none';">
                            </div>
                        </div>

                        <button type="submit" id="btnSaveData" class="btn-primary" style="width: 100%; background: linear-gradient(135deg, #0284c7 0%, #0369a1 100%); color: white; border: none; border-radius: 14px; padding: 16px; font-weight: 700; font-size: 1.05rem; display: flex; align-items: center; justify-content: center; gap: 10px; cursor: pointer; transition: all 0.2s ease; box-shadow: 0 4px 14px rgba(2,132,199,0.3);" onmouseover="this.style.transform='translateY(-2px)'; this.style.boxShadow='0 6px 20px rgba(2,132,199,0.4)';" onmouseout="this.style.transform='translateY(0)'; this.style.boxShadow='0 4px 14px rgba(2,132,199,0.3)';">
                            <span>Guardar Datos</span>
                            <i class="fas fa-check-circle" style="font-size: 1.1rem;"></i>
                        </button>
                    </form>
                </div>
            </div>
    `;
}

async function guardarDatosPersonales(e) {
    e.preventDefault();
    const btn = document.getElementById('btnSaveData');
    const tel = document.getElementById('updTelefono').value.trim();
    let fecha = document.getElementById('updFechaNacimiento').value.trim();

    if (!tel) {
        mostrarToast('El teléfono es obligatorio', 'error');
        return;
    }

    const telLimpio = tel.replace(/\D/g, '');
    if (telLimpio.length < 8) {
        mostrarToast('Por favor ingresa un número de teléfono válido', 'warning');
        return;
    }

    if (btn) {
        btn.disabled = true;
        btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Guardando...';
    }

    try {
        let res = null;
        if (window.FirebaseBackend && window.USE_FIREBASE) {
            res = await window.FirebaseBackend.actualizarPerfilEmpleado({
                empleadoId: empleado.id,
                telefono: telLimpio,
                fechaNacimiento: fecha
            });
        } else {
            res = await jsonpRequest({
                accion: 'actualizarPerfilEmpleado',
                id: empleado.id,
                empleadoId: empleado.id,
                telefono: telLimpio,
                fechaNacimiento: fecha
            });
        }

        if (res && res.ok) {
            empleado.telefono = telLimpio;
            // Si la fecha está en yyyy-mm-dd, la formateamos a dd/mm/yyyy para la UI
            if (fecha && fecha.includes('-')) {
                const parts = fecha.split('-');
                if (parts.length === 3) {
                    fecha = `${parts[2]}/${parts[1]}/${parts[0]}`;
                }
            }
            if (fecha) empleado.fechaNacimiento = fecha;
            
            mostrarToast('Datos guardados correctamente', 'success');
            
            // Continuar con el inicio de sesión normal
            if (esCumpleanos(empleado.fechaNacimiento)) {
                setTimeout(celebrarCumpleanos, 1000);
            }
            renderHomePage();
            const bottomNav = document.querySelector('.bottom-nav');
            if (bottomNav) bottomNav.style.display = 'flex';
        } else {
            mostrarToast(res?.error || 'Error al guardar', 'error');
            if (btn) {
                btn.disabled = false;
                btn.innerHTML = '<span>Intentar de nuevo</span><i class="fas fa-redo"></i>';
            }
        }
    } catch (err) {
        mostrarToast('Error de conexión', 'error');
        if (btn) {
            btn.disabled = false;
            btn.innerHTML = '<span>Intentar de nuevo</span><i class="fas fa-redo"></i>';
        }
    }
}

// ========== MIGRACIÓN DE CONTRASEÑA (PIN ANTIGUO → NUEVA CLAVE SEGURA) ==========
function renderMigrarPasswordScreen() {
    currentPage = 'migrarPassword';
    const mainContent = document.getElementById('mainContent');
    mainContent.innerHTML = `
            <div class="page" style="animation: fadeIn 0.35s ease;">
                <div class="glass-card" style="border-radius: 24px; padding: 30px 22px; background: linear-gradient(135deg, rgba(255,255,255,0.98) 0%, rgba(248,250,252,0.92) 100%); box-shadow: 0 16px 48px rgba(0,0,0,0.08); border: 1px solid rgba(255,255,255,0.8); text-align: center;">
                    
                    <div style="width: 70px; height: 70px; background: linear-gradient(135deg, #2563eb 0%, #3b82f6 100%); border-radius: 50%; display: flex; align-items: center; justify-content: center; margin: 0 auto 20px; box-shadow: 0 8px 20px rgba(37,99,235,0.3);">
                        <i class="fas fa-key" style="color: white; font-size: 28px;"></i>
                    </div>

                    <h3 class="fw-bold mb-2" style="font-size: 20px; color: #0f172a;">¡Hola, ${escapeHtml(empleado.nombre || 'Colaborador')}! 👋</h3>
                    <p style="color: #475569; font-size: 14px; line-height: 1.7; margin-bottom: 24px;">
                        Para poder usar la aplicación necesitas registrar una <strong>contraseña personal</strong>.<br>
                        Solo lo haces una vez.
                    </p>

                    <div style="text-align: left; display: flex; flex-direction: column; gap: 14px;">
                        <div>
                            <label class="form-label small fw-bold text-secondary mb-1">Contraseña</label>
                            <div class="input-group">
                                <input type="password" id="migPassNueva" class="form-control form-control-lg" placeholder="Escribe tu contraseña" autocomplete="new-password">
                                <button class="btn btn-outline-secondary" type="button" onclick="togglePassVisibility('migPassNueva', this)"><i class="fas fa-eye"></i></button>
                            </div>
                        </div>
                        <div>
                            <label class="form-label small fw-bold text-secondary mb-1">Repite tu contraseña</label>
                            <div class="input-group">
                                <input type="password" id="migPassConfirm" class="form-control form-control-lg" placeholder="Escribe tu contraseña otra vez" autocomplete="new-password">
                                <button class="btn btn-outline-secondary" type="button" onclick="togglePassVisibility('migPassConfirm', this)"><i class="fas fa-eye"></i></button>
                            </div>
                        </div>

                        <button class="btn btn-primary btn-lg w-100 mt-2" onclick="confirmarMigracionPassword()" style="border-radius: 14px; font-weight: 700; background: linear-gradient(135deg, #2563eb 0%, #1d4ed8 100%); border: none; box-shadow: 0 6px 18px rgba(37,99,235,0.3); padding: 14px;">
                            Guardar y Continuar
                        </button>
                    </div>
                </div>
            </div>
            `;
    ajustarLayout();
    document.getElementById('migPassNueva')?.focus();
}

async function confirmarMigracionPassword() {
    const passNueva = document.getElementById('migPassNueva')?.value.trim();
    const passConfirm = document.getElementById('migPassConfirm')?.value.trim();

    if (!passNueva || passNueva.length < 4) {
        mostrarToast('La contraseña debe tener al menos 4 caracteres', 'warning');
        return;
    }
    if (passNueva !== passConfirm) {
        mostrarToast('Las contraseñas no coinciden', 'warning');
        return;
    }

    showLoading(true);
    try {
        const passHash = await hashPassword(passNueva);
        const params = {
            accion: 'actualizarPerfilEmpleado',
            empleadoId: empleado.id,
            nombre: empleado.nombre,
            foto_url: empleado.foto_url || '',
            passwordHash: passHash
        };

        let res = null;
        if (window.FirebaseBackend && window.USE_FIREBASE) {
            res = await window.FirebaseBackend.actualizarPerfilEmpleado(params);
        } else {
            res = await jsonpRequest(params);
        }

        showLoading(false);
        if (res && (res.ok || res.mensaje)) {
            await mostrarSplashTransicion({
                titulo: "¡Contraseña Actualizada!",
                nombreEmpleado: empleado.nombre,
                subtitulo: "Tu cuenta ha sido asegurada con tu nueva clave encriptada.",
                icono: "lock",
                detalles: [
                    "Encriptación SHA-256 aplicada",
                    "Credenciales actualizadas",
                    "Ingresando al sistema"
                ],
                duracion: 1700
            });

            const faltas = obtenerDiasFaltantes();
            if (faltas.length > 0 && sessionStorage.getItem('justificar_popup_saltado') !== 'true') {
                mostrarModalFaltasPasadas(faltas);
            } else {
                renderHomePage();
            }
        } else {
            mostrarToast(res?.error || 'Error al guardar la contraseña', 'error');
        }
    } catch (e) {
        showLoading(false);
        mostrarToast('Error de conexión: ' + e.message, 'error');
    }
}
window.confirmarMigracionPassword = confirmarMigracionPassword;

// ========== RENDERIZADO DE PÁGINAS ==========
// Acceso en un solo camino:
//   1. ID  →  2a. contraseña (si ya tiene)  |  2b. crear contraseña (primera vez)
//   ¿Olvidaste tu contraseña? → código por WhatsApp (Apps Script, acceso_seguro.gs) → nueva contraseña.
// Al ingresar, este teléfono queda vinculado (verificarPIN / registrarDispositivoConPIN).
let _authEmpleado = null;      // { id, nombre, foto, tienePin }
let _recTimer = null;

function renderAuthScreen() {
    const bottomNav = document.querySelector('.bottom-nav');
    if (bottomNav) bottomNav.style.display = 'none';
    const fabWhatsApp = document.getElementById('fabWhatsApp');
    if (fabWhatsApp) fabWhatsApp.style.display = 'none';
    const emBarra = document.getElementById('emBarraApp');
    if (emBarra) { emBarra.hidden = true; emBarra.innerHTML = ''; emBarra.dataset.k = ''; }

    const ojo = (id) => `<button class="btn btn-outline-secondary" type="button" onclick="togglePassVisibility('${id}', this)" aria-label="Mostrar u ocultar"><i class="fas fa-eye"></i></button>`;
    const mainContent = document.getElementById('mainContent');
    mainContent.innerHTML = `
            <div class="page">
                <div class="glass-card auth-card" style="max-width: 420px; margin: 0 auto;">
                    <div class="text-center mb-3">
                        <img src="./assets/images/Logotipo T Control.png" alt="TCONTROL" style="width: clamp(130px, 42vw, 175px); max-height: 64px; object-fit: contain; margin: 0 auto 10px; display: block;" onerror="this.style.display='none'">
                    </div>

                    <!-- Cargando -->
                    <div id="authPasoCargando" class="text-center py-4">
                        <div class="spinner-border text-primary mb-3" style="width: 2.5rem; height: 2.5rem;" role="status"></div>
                        <div class="fw-bold">Verificando…</div>
                    </div>

                    <!-- Paso 1: ID -->
                    <div id="authPasoId" class="hidden">
                        <h3 class="h5 fw-bold text-center mb-1" style="color:#0f172a;">Ingresa a tu asistencia</h3>
                        <p class="text-muted small text-center mb-3">Escribe tu número de usuario (ID)</p>
                        <label class="form-label small fw-bold text-secondary mb-1" for="authId">Número de usuario (ID)</label>
                        <input type="text" id="authId" class="form-control form-control-lg mb-3" inputmode="numeric" placeholder="Ej: 1058" autocomplete="username"
                            onkeydown="if(event.key==='Enter') authContinuarId()">
                        <button class="btn btn-primary btn-lg w-100" id="btnAuthContinuar" onclick="authContinuarId()" style="border-radius: 12px; font-weight: 700;">
                            Continuar <i class="fas fa-arrow-right ms-1"></i>
                        </button>
                        <p class="text-muted text-center mt-3 mb-0" style="font-size: 11.5px;">¿No sabes tu ID? Pregúntale a tu supervisor o a TTHH.</p>
                        <a href="./registro.html" class="btn btn-outline-secondary w-100 mt-3" style="border-radius: 12px; font-weight: 700; font-size: 13.5px;">
                            <i class="fas fa-user-plus me-1"></i> ¿Eres nuevo? Regístrate
                        </a>
                    </div>

                    <!-- Paso 2: tarjeta del usuario (común a 2a, 2b y recuperar) -->
                    <div id="authUsuario" class="hidden text-center mb-3"></div>

                    <!-- Paso 2a: contraseña -->
                    <div id="authPasoPass" class="hidden">
                        <input type="hidden" id="loginEmployeeId">
                        <label class="form-label small fw-bold text-secondary mb-1" for="pinInput">Contraseña</label>
                        <div class="input-group mb-2">
                            <input type="password" id="pinInput" class="form-control form-control-lg" placeholder="Tu contraseña" autocomplete="current-password" onkeydown="if(event.key==='Enter') authIngresar()">
                            ${ojo('pinInput')}
                        </div>
                        <div class="text-end mb-3">
                            <a href="javascript:void(0)" onclick="authMostrarRecuperar()" style="font-size: 12.5px; font-weight: 700; color: #0284c7;">¿Olvidaste tu contraseña?</a>
                        </div>
                        <div id="pinResult" class="hidden alert alert-danger py-2" style="border-radius: 10px; font-size: 12px;"></div>
                        <button class="btn btn-primary btn-lg w-100" id="btnAuthIngresar" onclick="authIngresar()" style="border-radius: 12px; font-weight: 700;">
                            <i class="fas fa-right-to-bracket me-1"></i> Ingresar
                        </button>
                        <button class="btn btn-outline-success btn-lg w-100 mt-2 hidden" id="btnAuthHuella" type="button" onclick="authIngresarHuella()" style="border-radius: 12px; font-weight: 700;">
                            <i class="fas fa-fingerprint me-1"></i> Usar huella o rostro
                        </button>
                    </div>

                    <!-- Paso 2b: primera vez, crear contraseña -->
                    <div id="authPasoCrear" class="hidden">
                        <input type="hidden" id="registroEmployeeId">
                        <div class="alert alert-info py-2 small" style="border-radius: 10px; font-size: 12px;">
                            <i class="fas fa-circle-info me-1"></i> Es tu primer ingreso: crea una contraseña. La usarás cada vez que entres.
                        </div>
                        <label class="form-label small fw-bold text-secondary mb-1" for="registroPasswordInput">Nueva contraseña</label>
                        <div class="input-group mb-2">
                            <input type="password" id="registroPasswordInput" class="form-control form-control-lg" placeholder="Mínimo 4 caracteres" autocomplete="new-password" onkeydown="if(event.key==='Enter') document.getElementById('registroPasswordConfirm')?.focus()">
                            ${ojo('registroPasswordInput')}
                        </div>
                        <label class="form-label small fw-bold text-secondary mb-1" for="registroPasswordConfirm">Repite la contraseña</label>
                        <div class="input-group mb-3">
                            <input type="password" id="registroPasswordConfirm" class="form-control form-control-lg" placeholder="Repite la contraseña" autocomplete="new-password" onkeydown="if(event.key==='Enter') authCrear()">
                            ${ojo('registroPasswordConfirm')}
                        </div>
                        <button class="btn btn-primary btn-lg w-100" onclick="authCrear()" style="border-radius: 12px; font-weight: 700;">
                            <i class="fas fa-check me-1"></i> Crear contraseña e ingresar
                        </button>
                    </div>

                    <!-- Recuperar: 1) enviar código  2) código + nueva contraseña -->
                    <div id="authPasoRecuperar" class="hidden">
                        <h4 class="h6 fw-bold mb-2 text-center" style="color:#0f172a;"><i class="fas fa-key me-1 text-primary"></i> Recuperar contraseña</h4>
                        <ol class="rec-pasos" aria-label="Pasos para recuperar la contraseña">
                            <li id="recMarca1" class="activo"><b>1</b><span>Pide el código</span></li>
                            <li id="recMarca2"><b>2</b><span>Crea tu contraseña</span></li>
                        </ol>
                        <div id="recPaso1">
                            <p class="small text-muted mb-3 text-center">Te enviamos un código de 6 dígitos al <strong>WhatsApp que tiene registrado Talento Humano</strong>. Ten tu teléfono a la mano.</p>
                            <button class="btn btn-primary btn-lg w-100" id="btnRecEnviar" onclick="authEnviarCodigo()" style="border-radius: 12px; font-weight: 700;">
                                <i class="fab fa-whatsapp me-1"></i> Enviarme el código
                            </button>
                        </div>
                        <div id="recPaso2" class="hidden">
                            <p class="rec-destino" id="recDestino"></p>
                            <label class="form-label small fw-bold text-secondary mb-1" for="recCodigo">Código de 6 dígitos</label>
                            <input type="text" id="recCodigo" class="form-control form-control-lg mb-3 text-center" inputmode="numeric" autocomplete="one-time-code" placeholder="••••••" style="letter-spacing: 6px; font-weight: 800;" oninput="authRecRevisar()">
                            <label class="form-label small fw-bold text-secondary mb-1" for="recNueva">Nueva contraseña</label>
                            <div class="input-group mb-2">
                                <input type="password" id="recNueva" class="form-control form-control-lg" placeholder="Mínimo 4 caracteres" autocomplete="new-password" oninput="authRecRevisar()" onkeydown="if(event.key==='Enter') document.getElementById('recConfirma')?.focus()">
                                ${ojo('recNueva')}
                            </div>
                            <label class="form-label small fw-bold text-secondary mb-1" for="recConfirma">Repite la contraseña</label>
                            <div class="input-group mb-1">
                                <input type="password" id="recConfirma" class="form-control form-control-lg" placeholder="Repite la contraseña" autocomplete="new-password" oninput="authRecRevisar()" onkeydown="if(event.key==='Enter') authRestablecer()">
                                ${ojo('recConfirma')}
                            </div>
                            <p id="recAviso" class="rec-aviso" role="status"></p>
                            <button class="btn btn-primary btn-lg w-100 mb-2" id="btnRecGuardar" onclick="authRestablecer()" style="border-radius: 12px; font-weight: 700;">
                                <i class="fas fa-lock me-1"></i> Guardar e ingresar
                            </button>
                            <details class="rec-ayuda">
                                <summary>¿No te llega el código?</summary>
                                <ul>
                                    <li>Puede tardar un minuto. Abre WhatsApp y revisa también los mensajes de números desconocidos.</li>
                                    <li>Se envía al número que aparece arriba. Si ya no es tuyo, pide a Talento Humano que lo actualice.</li>
                                    <li>Tu supervisor o Talento Humano pueden darte una clave temporal.</li>
                                </ul>
                                <button type="button" class="btn btn-outline-primary btn-sm w-100" id="btnRecReenviar" onclick="authEnviarCodigo()" disabled>Reenviar código</button>
                            </details>
                        </div>
                        <div id="recResultado" class="hidden alert py-2 mt-2" role="alert" style="border-radius: 10px; font-size: 12.5px;"></div>
                        <button class="btn btn-outline-secondary w-100 mt-2" onclick="authMostrarPaso('pass')" style="border-radius: 12px; font-weight: 600;">
                            <i class="fas fa-arrow-left me-1"></i> Ya la recordé
                        </button>
                    </div>

                    <!-- Salida de emergencia para no quedarse sin marcar -->
                    <div id="authGuardia" class="auth-guardia hidden">
                        <i class="fas fa-user-shield" aria-hidden="true"></i>
                        <div><strong>¿Problemas con tu registro?</strong>
                            <span>Acércate donde el <b>Guardia</b> y registra tu asistencia en su terminal.</span></div>
                    </div>

                    <div class="text-center mt-3" style="font-size: 11px; color: #64748b; line-height: 1.4;">
                        <i class="fas fa-shield-alt text-primary me-1"></i> Datos protegidos por la <strong>LOPDP Ecuador</strong> ·
                        <a href="javascript:void(0)" onclick="window.abrirModalAvisoPrivacidad()" style="color: #0284c7; text-decoration: underline; font-weight: 600;">Aviso de privacidad</a>
                    </div>
                </div>
            </div>
        `;

    ofrecerCarneSinConexion();
    if (_authIrARecuperar && _authEmpleado) {   // viene de la app: directo a recuperar, sin buscar el dispositivo
        authPintarUsuario();
        authMostrarPaso('recuperar');
    } else {
        verificarDispositivoConPIN();
    }
    _authIrARecuperar = false;
    ajustarLayout();
}

// «Olvidé mi contraseña» desde la app ya abierta (ventana que pide la contraseña al marcar): lleva a la recuperación
// sin tener que cerrar sesión
let _authIrARecuperar = false;
let _authVuelveDeRecuperar = false;
window.recuperarClaveDesdeApp = function () {
    if (!empleado || !empleado.id) return;
    document.getElementById('modalFalloMarcacion')?.remove();
    _authEmpleado = { id: String(empleado.id), nombre: empleado.nombre || '', foto: empleado.foto_url || '', tienePin: true };
    _authIrARecuperar = true;
    _authVuelveDeRecuperar = true;
    _esVinculacionDispositivoExistente = true;
    isAuthenticated = false;
    currentPage = 'recuperar';
    renderAuthScreen();
};

// Avisos mientras se escribe en «Crea tu contraseña»
window.authRecRevisar = function () {
    const codigo = document.getElementById('recCodigo');
    if (codigo) codigo.value = codigo.value.replace(/\D/g, '').slice(0, 6);   // permite pegar «123 456»
    const nueva = (document.getElementById('recNueva')?.value || '').trim();
    const confirma = (document.getElementById('recConfirma')?.value || '').trim();
    const aviso = document.getElementById('recAviso');
    if (!aviso) return;
    const [texto, bien] = !nueva ? ['', false]
        : nueva.length < 4 ? [`Te faltan ${4 - nueva.length} caracteres`, false]
            : !confirma ? ['Repítela para confirmar', false]
                : nueva === confirma ? ['✓ Las contraseñas coinciden', true] : ['Todavía no coinciden', false];
    aviso.textContent = texto;
    aviso.classList.toggle('bien', bien);
};

// Sin internet en la pantalla de acceso: ofrecer la credencial de campo guardada en este teléfono
function ofrecerCarneSinConexion() {
    if (navigator.onLine || !window.CredencialCampo || typeof window.CredencialCampo.idsGuardados !== 'function') return;
    const mainContent = document.getElementById('mainContent');
    const page = mainContent && mainContent.querySelector('.page');
    if (!page) return;
    const ids = window.CredencialCampo.idsGuardados();
    const aviso = document.createElement('div');
    aviso.className = 'glass-card';
    aviso.style.cssText = 'max-width: 420px; margin: 0 auto 14px; background: #fff7ed; border: 1.5px solid #fdba74; border-radius: 16px; padding: 14px 16px; color: #9a3412; font-size: 13px; line-height: 1.45;';
    aviso.innerHTML = ids.length
        ? `<div style="font-weight: 800; margin-bottom: 4px;"><i class="fas fa-wifi me-1"></i> Sin conexión a internet</div>
           <div style="margin-bottom: 10px;">Tu credencial de campo funciona sin internet.</div>
           <button type="button" class="btn w-100" id="btnCarneSinConexion" style="background: #b02a35; color: #fff; border-radius: 12px; font-weight: 700;"><i class="fas fa-id-badge me-1"></i> Mostrar mi credencial</button>`
        : `<div style="font-weight: 800; margin-bottom: 4px;"><i class="fas fa-wifi me-1"></i> Sin conexión a internet</div>
           <div>Para usar tu credencial de campo sin internet, ábrela una vez en la pestaña <b>Carné</b> con conexión.</div>`;
    page.prepend(aviso);
    const btn = document.getElementById('btnCarneSinConexion');
    if (btn) btn.addEventListener('click', () => abrirCarneSinConexion(ids[0]));
}

function authMostrarPaso(paso) {
    const pasos = { cargando: 'authPasoCargando', id: 'authPasoId', pass: 'authPasoPass', crear: 'authPasoCrear', recuperar: 'authPasoRecuperar' };
    Object.entries(pasos).forEach(([k, id]) => document.getElementById(id)?.classList.toggle('hidden', k !== paso));
    // La tarjeta del usuario acompaña a los pasos posteriores al ID
    document.getElementById('authUsuario')?.classList.toggle('hidden', !['pass', 'crear', 'recuperar'].includes(paso));
    if (paso === 'recuperar') {
        authRecPaso(1);
        document.getElementById('recResultado')?.classList.add('hidden');
    }
    const guardia = document.getElementById('authGuardia');
    guardia?.classList.toggle('hidden', paso === 'cargando');
    guardia?.classList.remove('destacado');
    if (paso === 'pass') authPintarHuella();
    const foco = { id: 'authId', pass: 'pinInput', crear: 'registroPasswordInput' }[paso];
    if (foco) setTimeout(() => document.getElementById(foco)?.focus(), 50);
    ajustarLayout();
}
window.authMostrarPaso = authMostrarPaso;

function authRecPaso(n) {
    document.getElementById('recPaso1')?.classList.toggle('hidden', n !== 1);
    document.getElementById('recPaso2')?.classList.toggle('hidden', n !== 2);
    document.getElementById('recMarca1')?.classList.toggle('activo', n === 1);
    document.getElementById('recMarca1')?.classList.toggle('hecho', n === 2);
    document.getElementById('recMarca2')?.classList.toggle('activo', n === 2);
}

// Cuando algo falla, el aviso del Guardia resalta
function authResaltarGuardia() {
    document.getElementById('authGuardia')?.classList.add('destacado');
}

function authPintarUsuario() {
    const box = document.getElementById('authUsuario');
    if (!box || !_authEmpleado) return;
    const e = _authEmpleado;
    const nombre = extraerPrimerNombre(e.nombre);
    const avatar = `https://ui-avatars.com/api/?name=${encodeURIComponent(nombre || 'U')}&background=0284c7&color=fff&bold=true`;
    const foto = (typeof fixFotoUrl === 'function' ? fixFotoUrl(e.foto || '') : e.foto) || avatar;
    box.innerHTML = `
        <img src="${foto}" alt="" style="width:72px; height:72px; border-radius:50%; object-fit:cover; border:3px solid #e2e8f0; background:#f1f5f9;" onerror="this.onerror=null; this.src='${avatar}';">
        <div style="font-size:18px; font-weight:800; color:#0f172a; margin-top:6px;">¡Hola, ${escapeHtml(nombre)}!</div>
        <div style="font-size:11.5px; color:#64748b;">ID ${escapeHtml(e.id)} · <a href="javascript:void(0)" onclick="authCambiarUsuario()" style="color:#0284c7; font-weight:700;">No soy yo</a></div>`;
    ['loginEmployeeId', 'registroEmployeeId'].forEach(id => { const el = document.getElementById(id); if (el) el.value = e.id; });
}

window.authCambiarUsuario = function () {
    _authEmpleado = null;
    const input = document.getElementById('authId');
    if (input) input.value = '';
    authMostrarPaso('id');
};

window.authContinuarId = async function () {
    const id = (document.getElementById('authId')?.value || '').trim();
    if (!id) { mostrarToast('Escribe tu número de usuario (ID)', 'warning'); return; }
    const btn = document.getElementById('btnAuthContinuar');
    if (btn) { btn.disabled = true; btn.innerHTML = '<span class="spinner-border spinner-border-sm me-1"></span> Buscando…'; }
    try {
        const res = await jsonpRequest({ accion: 'verificarEmpleadoTienePin', empleadoId: id });
        if (!res || !res.ok) {
            mostrarToast((res && res.error) || 'No encontramos ese ID. Revisa el número.', 'error');
            return;
        }
        _authEmpleado = { id: String(res.id || id), nombre: res.nombre || '', foto: res.foto_url || res.foto || '', tienePin: !!res.tienePin };
        _esVinculacionDispositivoExistente = _authEmpleado.tienePin;
        authPintarUsuario();
        authMostrarPaso(_authEmpleado.tienePin ? 'pass' : 'crear');
    } catch (e) {
        mostrarToast('Sin conexión. Intenta de nuevo.', 'error');
    } finally {
        if (btn) { btn.disabled = false; btn.innerHTML = 'Continuar <i class="fas fa-arrow-right ms-1"></i>'; }
    }
};

// Huella o rostro (piloto): el botón solo aparece si este celular la tiene activada para ese ID
async function authPintarHuella() {
    const btn = document.getElementById('btnAuthHuella');
    if (!btn) return;
    btn.classList.add('hidden');
    const id = String(document.getElementById('loginEmployeeId')?.value || (_authEmpleado && _authEmpleado.id) || '').trim();
    try {
        if (id && window.Biometria && window.Biometria.tieneLocal(id) && await window.Biometria.disponible()) {
            btn.classList.remove('hidden');
            if (window.Biometria.preparar) window.Biometria.preparar(id);
        }
    } catch (e) { /* sin huella: queda la contraseña */ }
}

window.authIngresarHuella = async function () {
    const btn = document.getElementById('btnAuthHuella'), normal = document.getElementById('btnAuthIngresar');
    if (btn) btn.disabled = true;
    if (normal) normal.disabled = true;
    try { await verificarPIN(true); } finally { if (btn) btn.disabled = false; if (normal) normal.disabled = false; }
};

window.authIngresar = async function () {
    const btn = document.getElementById('btnAuthIngresar');
    if (btn) btn.disabled = true;
    try { await verificarPIN(); } finally { if (btn) btn.disabled = false; }
};

window.authCrear = function () {
    _esVinculacionDispositivoExistente = false;
    confirmarRegistroInicial();
};

window.authMostrarRecuperar = function () {
    if (!_authEmpleado) { authMostrarPaso('id'); return; }
    authMostrarPaso('recuperar');
};

function authRecMensaje(texto, tipo) {
    const box = document.getElementById('recResultado');
    if (!box) return;
    box.className = `alert alert-${tipo === 'ok' ? 'success' : 'danger'} py-2 mt-2`;
    box.style.borderRadius = '10px';
    box.style.fontSize = '12.5px';
    box.textContent = texto;
    if (tipo !== 'ok') authResaltarGuardia();
}

window.authEnviarCodigo = async function () {
    if (!_authEmpleado) return;
    const btn = document.getElementById('btnRecEnviar');
    const reenviar = document.getElementById('btnRecReenviar');
    [btn, reenviar].forEach(b => { if (b) b.disabled = true; });
    if (btn) btn.innerHTML = '<span class="spinner-border spinner-border-sm me-1"></span> Enviando…';
    try {
        // Sin reintentos automáticos: cada intento enviaría otro código
        const res = await window.FirebaseBackend._post({ accion: 'recuperarCodigo', empleadoId: _authEmpleado.id }, 3);
        if (!res || !res.ok) {
            const err = (res && res.error) || 'No se pudo enviar el código.';
            authRecMensaje(/API Key|no reconocida/i.test(err) ? 'La recuperación aún no está habilitada en el servidor. Pide ayuda a TTHH.' : err, 'error');
            if (btn) btn.disabled = false;
            return;
        }
        authRecPaso(2);
        document.getElementById('recResultado')?.classList.add('hidden');
        const destino = document.getElementById('recDestino');
        if (destino) destino.innerHTML = `<i class="fab fa-whatsapp text-success me-1"></i> Enviamos un código a <strong>${escapeHtml(res.telefono || 'tu WhatsApp')}</strong>. Vence en ${res.vence_min || 10} minutos.`;
        setTimeout(() => document.getElementById('recCodigo')?.focus(), 50);
        // Reenviar habilitado tras 60 s
        let s = 60;
        clearInterval(_recTimer);
        if (reenviar) reenviar.textContent = `Reenviar código (${s} s)`;
        _recTimer = setInterval(() => {
            s--;
            if (!reenviar) return clearInterval(_recTimer);
            if (s <= 0) { clearInterval(_recTimer); reenviar.disabled = false; reenviar.textContent = 'Reenviar código'; }
            else reenviar.textContent = `Reenviar código (${s} s)`;
        }, 1000);
    } catch (e) {
        authRecMensaje('Sin conexión. Intenta de nuevo.', 'error');
        if (btn) btn.disabled = false;
    } finally {
        if (btn) btn.innerHTML = '<i class="fab fa-whatsapp me-1"></i> Enviarme el código';
    }
};

window.authRestablecer = async function () {
    if (!_authEmpleado) return;
    const codigo = (document.getElementById('recCodigo')?.value || '').replace(/\D/g, '');
    const nueva = (document.getElementById('recNueva')?.value || '').trim();
    const confirma = (document.getElementById('recConfirma')?.value || '').trim();
    if (codigo.length !== 6) { authRecMensaje('Escribe el código de 6 dígitos que te llegó por WhatsApp.', 'error'); return; }
    if (nueva.length < 4) { authRecMensaje('La contraseña debe tener al menos 4 caracteres.', 'error'); return; }
    if (nueva !== confirma) { authRecMensaje('Las contraseñas no coinciden.', 'error'); return; }
    const btn = document.getElementById('btnRecGuardar');
    if (btn) btn.disabled = true;
    try {
        const hashNuevo = await hashPassword(nueva);
        const res = await window.FirebaseBackend._post({ accion: 'recuperarPassword', empleadoId: _authEmpleado.id, codigo, hashNuevo }, 3);
        if (!res || !res.ok) { authRecMensaje((res && res.error) || 'No se pudo cambiar la contraseña.', 'error'); return; }
        clearInterval(_recTimer);
        mostrarToast('✅ Contraseña actualizada', 'success');
        // Ingresar con la nueva contraseña (vincula este teléfono)
        _authEmpleado.tienePin = true;
        authMostrarPaso('pass');
        const pin = document.getElementById('pinInput');
        if (pin) pin.value = nueva;
        await authIngresar();
    } catch (e) {
        authRecMensaje('Sin conexión. Intenta de nuevo.', 'error');
    } finally {
        if (btn) btn.disabled = false;
    }
};

async function verificarDispositivoConPIN() {
    try {
        const res = await verificarDispositivoTienePIN(deviceToken);
        // Teléfono ya vinculado: se salta el paso del ID
        if (res && res.registrado && res.empleado && res.empleado.id) {
            _authEmpleado = {
                id: String(res.empleado.id), nombre: res.empleado.nombre || '',
                foto: res.empleado.foto_url || '', tienePin: res.tienePin !== false
            };
            _esVinculacionDispositivoExistente = _authEmpleado.tienePin;
            authPintarUsuario();
            authMostrarPaso(_authEmpleado.tienePin ? 'pass' : 'crear');
        } else {
            authMostrarPaso('id');
        }
    } catch (error) {
        authMostrarPaso('id');
        mostrarToast('Error de conexión con el servidor', 'error');
    }
}

// Compatibilidad con llamadas existentes (verificarPIN redirige aquí si la cuenta no tiene contraseña)
function mostrarRegistroInicial() {
    if (_authEmpleado) { _authEmpleado.tienePin = false; authMostrarPaso('crear'); }
    else authMostrarPaso('id');
}

function volverAPIN() {
    authMostrarPaso(_authEmpleado ? 'pass' : 'id');
}

function esFeriado(fechaStr) {
    if (!fechaStr) return false;
    if (fechaStr === '2026-06-26' || fechaStr === '2026-11-20' || fechaStr === '2026-12-07' || fechaStr === '2026-12-18') return true; // Feriados imprevistos: 26/06, 20/11, 07/12 y 18/12/2026
    let fecha = new Date(fechaStr + 'T12:00:00');
    const m = fecha.getMonth() + 1;
    const d = fecha.getDate();
    const md = `${m}/${d}`;

    const feriados = [
        '1/1',   // Año Nuevo
        '4/30',  // Feriado decretado
        '5/1',   // Día del Trabajo
        '5/25',  // Batalla del Pichincha
        '8/10',  // Primer Grito de Independencia
        '10/9',  // Independencia de Guayaquil
        '11/2',  // Día de los Difuntos
        '11/3',  // Independencia de Cuenca
        '12/6',  // Fundación de Quito
        '12/25'  // Navidad
    ];
    return feriados.includes(md);
}

// ========== JUSTIFICAR FALTAS ANTERIORES ==========
function obtenerDiasFaltantes() {
    const faltas = [];
    if (!registrosCompletos) return faltas;

    function normStrDate(fVal) {
        if (!fVal) return '';
        if (typeof fVal === 'string') {
            let s = fVal.trim();
            if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
            let mIso = s.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/);
            if (mIso) {
                return `${mIso[1]}-${mIso[2].padStart(2, '0')}-${mIso[3].padStart(2, '0')}`;
            }
            let mDmy = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})/);
            if (mDmy) {
                return `${mDmy[3]}-${mDmy[2].padStart(2, '0')}-${mDmy[1].padStart(2, '0')}`;
            }
        }
        let d = (fVal instanceof Date) ? fVal : new Date(fVal);
        if (!isNaN(d.getTime())) {
            return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
        }
        return '';
    }

    const fechasVacaciones = new Set();
    (vacacionesCompletas || []).forEach(v => {
        const fNorm = normStrDate(typeof v === 'string' ? v : (v.fecha || v.fecha_inicio || v[0]));
        if (fNorm) fechasVacaciones.add(fNorm);
    });

    const fechasRegistradas = new Set();
    (registrosCompletos || []).forEach(r => {
        const fVal = getVal(r, 'fecha', 0) || r[0];
        const fNorm = normStrDate(fVal);
        if (!fNorm) return;

        const t = String(getVal(r, 'tipo', 3) || r[3] || '').toUpperCase();
        const j = String(getVal(r, 'justificado', 20) || r[20] || r.justificada || '').toUpperCase();
        const razon = String(getVal(r, 'razon_ausencia', 21) || r[21] || r.razon_justificac || '').trim();

        if (t || j === 'SI' || j === 'TRUE' || (razon && razon !== '—')) {
            fechasRegistradas.add(fNorm);
            if (t === 'VACACIONES' || t === 'VACACION' || t === 'VACACION_DISFRUTADA' || razon.toLowerCase().includes('vacacio')) {
                fechasVacaciones.add(fNorm);
            }
        }
    });

    let earliestDate = null;
    (registrosCompletos || []).forEach(r => {
        const fVal = getVal(r, 'fecha', 0) || r[0];
        const fNorm = normStrDate(fVal);
        if (fNorm) {
            const parts = fNorm.split('-');
            const d = new Date(parseInt(parts[0], 10), parseInt(parts[1], 10) - 1, parseInt(parts[2], 10));
            if (!isNaN(d.getTime())) {
                if (!earliestDate || d < earliestDate) earliestDate = d;
            }
        }
    });

    if (!earliestDate) return faltas;
    earliestDate.setHours(0, 0, 0, 0);

    const hoy = new Date();
    hoy.setHours(0, 0, 0, 0);

    const limite15Dias = new Date(hoy);
    limite15Dias.setDate(limite15Dias.getDate() - 15);

    let startDate = earliestDate > limite15Dias ? earliestDate : limite15Dias;

    for (let d = new Date(startDate); d < hoy; d.setDate(d.getDate() + 1)) {
        const dateStr = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

        if (d.getDay() === 0 || d.getDay() === 6 || esFeriado(dateStr)) continue; // Skip Sat/Sun/Holidays

        const tieneRegistro = fechasRegistradas.has(dateStr);
        const tieneVacacion = fechasVacaciones.has(dateStr);

        if (!tieneRegistro && !tieneVacacion) {
            faltas.push(dateStr);
        }
    }

    return faltas;
}

let faltasPendientes = [];

function mostrarModalFaltasPasadas(faltas) {
    faltasPendientes = faltas.sort((a, b) => new Date(a) - new Date(b));
    renderFaltasMasivas();
    ajustarLayout();
}

function renderFaltasMasivas() {
    currentPage = 'justificar_faltas';
    if (faltasPendientes.length === 0) {
        renderHomePage();
        return;
    }

    const listHtml = faltasPendientes.map((fecha, idx) => {
        const parts = fecha.split('-');
        const d = new Date(parseInt(parts[0], 10), parseInt(parts[1], 10) - 1, parseInt(parts[2], 10));
        const diaStr = d.toLocaleDateString('es-EC', { weekday: 'short', day: 'numeric', month: 'short' });
        return `
                <div class="falta-row" style="display: flex; align-items: center; gap: 12px; padding: 10px; border-bottom: 1px solid #f1f5f9;">
                    <input type="checkbox" id="chk-${idx}" class="falta-chk" value="${fecha}" style="width: 20px; height: 20px; accent-color: #3b82f6;">
                    <label for="chk-${idx}" style="flex: 1; font-weight: 500; font-size: 14px; margin: 0;">${diaStr}</label>
                </div>
            `;
    }).join('');

    document.getElementById('mainContent').innerHTML = `
            <div class="page">
                <div class="glass-card">
                    <div style="text-align: center; margin-bottom: 20px;">
                        <i class="fas fa-calendar-check" style="font-size: 40px; color: #3b82f6; margin-bottom: 10px;"></i>
                        <h3 style="font-size: 20px; color: #0f172a; margin: 0; font-weight: 800;">Justificar Asistencias</h3>
                        <p style="font-size: 13px; color: #64748b; margin-top: 5px;">Marca solo los días en que no trabajaste y elige el motivo. Si ese día registraste entrada o salida, no lo justifiques.</p>
                    </div>

                    <div id="listaFaltas" style="max-height: 200px; overflow-y: auto; background: #f8fafc; border-radius: 12px; border: 1px solid #e2e8f0; margin-bottom: 20px;">
                        ${listHtml}
                    </div>

                    <div style="margin-bottom: 15px;">
                        <label style="display: block; font-size: 12px; font-weight: 700; color: #64748b; text-transform: uppercase; margin-bottom: 8px;">Motivo de la ausencia</label>
                        <select id="motivoMasivo" style="width: 100%; padding: 12px; border-radius: 10px; border: 1px solid #cbd5e1; font-family: 'Inter', sans-serif; font-size: 14px; background: white;">
                            <option value="Vacaciones">🏖️ Vacaciones</option>
                            <option value="Permiso médico">🏥 Permiso Médico</option>
                            <option value="Calamidad doméstica">🏠 Calamidad Doméstica</option>
                            <option value="Permiso personal">👤 Permiso Personal</option>
                            <option value="Salida a Campo">🚗 Salida a Campo</option>
                            <option value="Falta injustificada">❌ Falta Injustificada</option>
                        </select>
                    </div>

                    <button onclick="procesarJustificacionMasiva()" class="btn-primary" style="width:100%; padding: 14px; border-radius: 12px; font-weight: 700;">
                        Justificar seleccionados
                    </button>
                    
                    <button onclick="saltarJustificacionMasiva()" style="width:100%; background: none; border: none; color: #64748b; font-size: 13px; font-weight: 600; margin-top: 15px; cursor: pointer;">
                        Saltar por ahora
                    </button>
                </div>
            </div>
        `;
}

window.saltarJustificacionMasiva = function () {
    sessionStorage.setItem('justificar_popup_saltado', 'true');
    renderHomePage();
};

window.procesarJustificacionMasiva = async function () {
    const checkboxes = document.querySelectorAll('.falta-chk:checked');
    const motivo = document.getElementById('motivoMasivo').value;
    const fechas = Array.from(checkboxes).map(cb => cb.value);

    if (fechas.length === 0) {
        mostrarToast('Selecciona al menos un día', 'error');
        return;
    }

    showLoading(true);
    let exitos = 0;
    let errores = 0;
    let sinVerificar = 0;
    const conMarcaciones = []; // días que sí tienen marcaciones: no se justifican

    try {
        // Procesamos uno por uno SECUENCIALMENTE para evitar errores de bloqueo en Google Sheets
        for (const fecha of fechas) {
            const datos = {
                id: empleado.id,
                nombre: empleado.nombre,
                tipo: 'FALTA',
                fecha_falta: fecha,
                razon_permiso: motivo,
                razon_ausencia: motivo,
                quien_justifica: 'Colaborador (app)',
                dispositivo: deviceToken
            };
            try {
                const res = await guardarRegistroAPI(datos);
                if (res.error) {
                    console.error(`Error en día ${fecha}:`, res.error);
                    if (res.tieneMarcaciones) conMarcaciones.push(fecha);
                    else if (res.noVerificado) sinVerificar++;
                    else errores++;
                } else {
                    exitos++;
                }
            } catch (e) {
                console.error(`Excepción en día ${fecha}:`, e);
                errores++;
            }
        }

        showLoading(false);
        if (exitos > 0) {
            mostrarToast(`${exitos} día(s) justificado(s) correctamente`, 'success');
        }
        if (errores > 0) {
            mostrarToast(`${errores} error(es) al procesar. Revisa tu conexión.`, 'error');
        }
        if (sinVerificar > 0) {
            mostrarToast(`${sinVerificar} día(s) sin guardar: no se pudo comprobar si tienes marcaciones. Intenta más tarde.`, 'error');
        }
        if (conMarcaciones.length > 0) {
            mostrarToast(`${conMarcaciones.length} día(s) ya tienen marcaciones: no se cambiaron.`, 'info');
        }

        // Refrescar datos y volver al home si ya no hay faltas
        await obtenerRegistrosEmpleado();
        const faltasActualizadas = obtenerDiasFaltantes().filter(f => !conMarcaciones.includes(f));
        if (faltasActualizadas.length === 0) {
            renderHomePage();
        } else {
            faltasPendientes = faltasActualizadas;
            renderFaltasMasivas();
        }
    } catch (error) {
        showLoading(false);
        mostrarToast('Error al procesar: ' + error.message, 'error');
    }
};

// ========== LÓGICA DE STATUS LABORAL ==========
function calcularStatusActual() {
    const hoy = new Date();
    const hoyStr = `${hoy.getFullYear()}-${String(hoy.getMonth() + 1).padStart(2, '0')}-${String(hoy.getDate()).padStart(2, '0')}`;

    // Filtrar registros de hoy
    const regsHoy = registrosCompletos.filter(r => {
        const fecha = getVal(r, 'fecha', 0) || r[0];
        let fStr = '';
        if (fecha instanceof Date) fStr = `${fecha.getFullYear()}-${String(fecha.getMonth() + 1).padStart(2, '0')}-${String(fecha.getDate()).padStart(2, '0')}`;
        else fStr = /^\d{4}-\d{2}-\d{2}T/.test(String(fecha)) ? String(fecha).split('T')[0] : String(fecha).substring(0, 10);
        return fStr === hoyStr;
    });

    if (regsHoy.length === 0) return { label: 'Fuera de horario', icon: '🌙', color: '#64748b' };

    // Ordenar por hora/timestamp (el último manda)
    // Orden por la hora real de cada marca: una puede traer la fecha como Date/ISO y otra como texto
    const ultimo = [...regsHoy].sort((a, b) => window.compararRegistros ? window.compararRegistros(a, b) : String(getVal(a, 'hora', 5) || a[5]).localeCompare(String(getVal(b, 'hora', 5) || b[5]))).pop();

    const tipo = (getVal(ultimo, 'tipo', 3) || ultimo[3]).toUpperCase();
    const razon = String(getVal(ultimo, 'razon_salida', 17) || ultimo[17] || '').toLowerCase();

    switch (tipo) {
        case 'ENTRADA': case 'RETORNO_CAMPO':
            return { label: 'OFICINA', icon: '🏢', color: '#10b981' };
        case 'SALIDA_CAMPO':
            return { label: 'CAMPO', icon: '🚗', color: '#f59e0b' };
        case 'SALIDA':
            const tSalida = String(getVal(ultimo, 'tipo_salida', 21) || ultimo[21] || '').toUpperCase();
            const rPermiso = String(getVal(ultimo, 'razon_permiso', 22) || ultimo[22] || '').toUpperCase();

            if (tSalida === 'PERMISO' || tSalida === 'INTERMEDIA' || tSalida.includes('PERMISO')) {
                const label = (rPermiso.includes('MEDICO') || razon.includes('medico') || tSalida.includes('MEDICO')) ? 'PERMISO MEDICO' : 'PERMISO PERSONAL';
                return { label: label, icon: '🕐', color: '#8b5cf6' };
            }
            if (tSalida === 'TRABAJO_CAMPO' || rPermiso === 'EN CAMPO' || razon.includes('campo')) {
                return { label: 'CAMPO', icon: '🚗', color: '#f59e0b' };
            }
            if (tSalida === 'CUMPLEAÑOS' || razon.includes('cumpleanos')) {
                return { label: 'CUMPLEAÑOS', icon: '🎂', color: '#ff69b4' };
            }
            if (tSalida === 'SALIDA_TEMPRANA_JUSTIFICADA' || razon.includes('justificada')) {
                return { label: 'SALIDA JUSTIFICADA', icon: '✅', color: '#64748b' };
            }
            return { label: 'JORNADA FINALIZADA', icon: '🏡', color: '#64748b' };
        case 'ESTADO':
            return { label: (razon || 'ESTADO').toUpperCase(), icon: '👤', color: '#8b5cf6' };
        case 'FALTA':
            const rFalta = String(getVal(ultimo, 'razon_permiso', 22) || ultimo[22] || getVal(ultimo, 'razon_salida', 17) || ultimo[17] || '').toUpperCase();
            if (rFalta.includes('VACACIONES')) return { label: 'VACACIONES', icon: '🏖️', color: '#3b82f6' };
            if (rFalta.includes('MEDICO')) return { label: 'PERMISO MEDICO', icon: '🏥', color: '#ef4444' };
            if (rFalta.includes('PERSONAL')) return { label: 'PERMISO PERSONAL', icon: '👤', color: '#8b5cf6' };
            if (rFalta.includes('CAMPO')) return { label: 'SALIDA A CAMPO', icon: '🚗', color: '#f59e0b' };
            return { label: rFalta || 'AUSENCIA JUSTIFICADA', icon: '🏖️', color: '#3b82f6' };
        default:
            return { label: 'EN ACTIVIDAD', icon: '⚙️', color: '#10b981' };
    }
}

// ========== RENDER HOME (CREDENCIAL) ==========
// Tarjeta «Hoy» del Inicio: saludo, fecha, en qué estado está la jornada y las dos marcas del día
function tarjetaHoyHtml(d) {
    const ahora = new Date(), h = ahora.getHours();
    const saludo = h >= 5 && h < 12 ? 'Buenos días' : (h >= 12 && h < 18 ? 'Buenas tardes' : 'Buenas noches');
    let fecha = ahora.toLocaleDateString('es-EC', { weekday: 'long', day: 'numeric', month: 'long' });
    fecha = fecha.charAt(0).toUpperCase() + fecha.slice(1);
    const nombre = escapeHtml(d.primerNombre.charAt(0) + d.primerNombre.slice(1).toLowerCase());

    const [clase, texto] = d.ausente ? ['aviso', 'Reportado']
        : d.actual.includes('PERMISO') && d.tieneEntrada ? ['aviso', 'En permiso']
        : d.tieneSalida ? ['fin', 'Jornada completa']
        : d.actual.includes('CAMPO') ? ['aviso', 'En campo']
        : d.tieneEntrada ? ['activa', 'En jornada']
        : ['espera', 'Sin marcar'];

    // Tiempo entre las marcas (o desde la entrada hasta ahora); con permisos o campo de por medio no se muestra
    const hhmm = v => /^\d{1,2}:\d{2}/.test(v) ? v.slice(0, 5) : '';
    const desde = hhmm(d.horaEntradaMostrar), hasta = d.tieneSalida ? hhmm(d.horaSalidaMostrar) : '';
    const conTiempo = desde && (clase === 'activa' || (clase === 'fin' && hasta));
    const marca = (rotulo, icono, hecha, valor, comprobante) => `
        <div class="hoy-marca${hecha ? ' hecha' : ''}">
            <span class="hoy-punto"><i class="fas ${hecha ? 'fa-check' : icono}"></i></span>
            <span class="hoy-rotulo">${rotulo}</span>
            <b class="hoy-hora">${hecha ? escapeHtml(valor) : '--:--'}</b>
            ${comprobante}
        </div>`;

    return `<section class="hoy-card">
        <header class="hoy-cab">
            <div class="hoy-saludo"><small>${fecha}</small><strong>${saludo}, ${nombre}</strong></div>
            <span class="hoy-estado ${clase}">${texto}</span>
        </header>
        <div class="hoy-marcas">
            ${marca('Entrada', 'fa-sign-in-alt', d.tieneEntrada, d.horaEntradaMostrar, d.compEntrada)}
            ${marca('Salida', 'fa-sign-out-alt', d.tieneSalida, d.horaSalidaMostrar, d.compSalida)}
        </div>
        ${conTiempo ? `<div class="hoy-tiempo"><i class="fas fa-hourglass-half"></i> ${hasta ? 'Entre entrada y salida' : 'Desde tu entrada'}
            <b id="hoyTranscurrido" data-desde="${desde}" data-hasta="${hasta}">${tiempoTranscurrido(desde, hasta)}</b></div>` : ''}
    </section>`;
}

function tiempoTranscurrido(desde, hasta) {
    const min = v => { const [a, b] = v.split(':'); return Number(a) * 60 + Number(b); };
    const ahora = new Date();
    const n = Math.max(0, (hasta ? min(hasta) : ahora.getHours() * 60 + ahora.getMinutes()) - min(desde));
    return `${Math.floor(n / 60)} h ${String(n % 60).padStart(2, '0')} min`;
}

// Línea de producción del Inicio: un tablero eléctrico que se arma sobre la banda conforme avanza la jornada
const LINEA_PIEZAS = ['Gabinete', 'Placa de montaje', 'Protecciones', 'Cableado', 'Puerta y pilotos'];
const LINEA_UMBRAL = [0, 15, 35, 60, 82];   // % de la jornada en que entra cada pieza
// En Navidad el tablero lleva una sexta pieza: la estrella que luego se coloca en el árbol
const piezasLinea = () => { const e = escenaHoy(); return e === 'navidad' ? [...LINEA_PIEZAS, 'Estrella de Navidad'] : esFiestaAnio() ? [...LINEA_PIEZAS, 'Palanca de año nuevo'] : esFiestaReyes() ? [...LINEA_PIEZAS, 'Estrella de Oriente'] : LINEA_PIEZAS; };
const umbralesLinea = () => (esFiestaNavidad() || esFiestaAnio() || esFiestaReyes()) ? [...LINEA_UMBRAL, 92] : LINEA_UMBRAL;

// Avance: desde la entrada hasta la hora de salida del horario propio. Con la salida marcada, el tablero queda listo.
function estadoLinea(d) {
    const min = v => { const m = /^(\d{1,2}):(\d{2})/.exec(v || ''); return m ? Number(m[1]) * 60 + Number(m[2]) : null; };
    const ent = min(d.desde);
    if (d.modo === 'espera' || ent === null) return { pct: 0, piezas: 0, texto: d.modo === 'pausa' ? 'Línea en pausa' : 'Marca tu entrada para encender la línea' };
    if (d.modo === 'listo') return { pct: 100, piezas: umbralesLinea().length, texto: '¡Tablero terminado y entregado!' };
    const ahora = new Date();
    const hasta = min(d.hasta) ?? (ahora.getHours() * 60 + ahora.getMinutes());
    const pct = Math.max(0, Math.min(100, Math.round((hasta - ent) * 100 / Math.max(60, d.meta - ent))));
    const piezas = umbralesLinea().filter(u => pct >= u).length;
    const texto = d.modo === 'pausa' ? 'Línea en pausa' : pct >= 100 ? 'Tablero completo: registra tu salida' : 'Armando: ' + piezasLinea()[piezas - 1].toLowerCase();
    return { pct, piezas, texto };
}

// Tres técnicos que se turnan: cada etapa del armado la hace uno, con su herramienta; los demás esperan atrás
const LINEA_TECNICOS = [{ casco: '#facc15', base: 112, piel: '#e8b48c' }, { casco: '#f8fafc', base: 160, piel: '#b9794d' }, { casco: '#38bdf8', base: 208, piel: '#e8b48c', coleta: true }];
const LINEA_TURNO = [null, [0, 'guiar'], [0, 'placa'], [1, 'destornillador'], [2, 'cable'], [0, 'taladro'], [1, 'guiar']];   // según piezas puestas

function tecnicoSvg(tec, i, arbol, extra) {
    const pierna = c => `<g class="tc-pierna ${c}"><path class="tc-pantalon" d="M-4.5 72h9l-1 23h-7z"/><path class="tc-bota" d="M-5 93h9q4 0 4 4h-13z"/></g>`;
    const raiz = arbol ? `<g class="tec-arbol tec-${arbol}" style="--o:${i}">` : `<g class="ln-tec" data-i="${i}" data-x="${tec.base}" style="transform: translate(${tec.base}px, 94px) scale(.96) translate(0px, -94px)">`;
    return `${raiz}<g class="tc-lado"><g class="tc-cuerpo" style="--o:${i}">
        <ellipse class="tc-sombra" cx="1" cy="95" rx="15" ry="3"/>
        <g class="tc-brazo-atras"><path class="tc-manga-atras" d="M-5 54l-4 11 5 8"/></g>
        ${pierna('atras')}${pierna('delante')}
        <path class="tc-camisa" d="M-10 74l-1-20q1-8 11-8t11 8l-1 20z"/>
        <path class="tc-chaleco" d="M-10 72v-18q1-6 6-7l3 8 5-8q6 2 6 8v17z"/>
        <path class="tc-reflejo" d="M-10 62h20M-10 67h20"/>
        <rect class="tc-cinturon" x="-10" y="71" width="20" height="4" rx="1"/><rect class="tc-bolsa" x="-9" y="73" width="6" height="7" rx="1"/>
        <rect class="tc-piel" x="-2" y="42" width="6" height="6" style="fill:${tec.piel}"/>
        <g class="tc-cabeza">
            ${tec.coleta ? `<path class="tc-pelo" d="M-6 34q-9 1-9 11q1 6 5 7q-2-6 1-9q3-3 4-5z"/>` : `<path class="tc-pelo" d="M-6 36q-2 6 0 10l3-2z"/>`}
            <path class="tc-piel" style="fill:${tec.piel}" d="M-6 37q0-9 8-9t8 9l2 3-2 1q-1 6-7 6-9 0-9-10z"/>
            <circle class="tc-oreja" cx="-1" cy="38" r="2" style="fill:${tec.piel}"/><circle class="tc-ojo" cx="6" cy="36.5" r="1.1"/>
            <path class="tc-trazo" d="M4 33.5h4M5 43q2 1 3 0"/>
            <path class="tc-casco" style="fill:${tec.casco}" d="M-9 33q0-11 11-11t10 11z"/><rect class="tc-casco" style="fill:${tec.casco}" x="-10" y="32" width="25" height="2.6" rx="1.3"/>
            <path class="tc-brillo" d="M-5 28q3-4 8-4"/>
        </g>
        <g class="tc-brazo">
            <path class="tc-manga" d="M2 53l7 12"/>
            <g class="tc-ante">
                <path class="tc-manga" d="M9 65l11-3"/><circle class="tc-mano" cx="21" cy="62" r="3" style="fill:${tec.piel}"/>
                <g class="h h-placa"><rect x="20" y="52" width="13" height="18" rx="1.5"/><path d="M23 56h7M23 61h7M23 66h7"/></g>
                <g class="h h-destornillador"><rect x="21" y="60" width="8" height="4.5" rx="2"/><path d="M29 62.2h10"/></g>
                <g class="h h-cable"><circle cx="23" cy="68" r="6"/><circle cx="23" cy="68" r="3.5"/><path d="M25 61q8-6 14 1"/></g>
                <g class="h h-taladro"><path class="tl-cuerpo" d="M19 56h13v7h-6l-2 8h-5l2-9z"/><path class="tl-broca" d="M32 59.5h8"/></g>
                <g class="h h-estrella"><path d="${estrellaD(27, 49, 10, 4.2)}"/></g>
                <g class="h h-enchufe"><rect x="20" y="58" width="8" height="9" rx="1.6"/><path d="M28 60.5h4M28 64.5h4"/></g>
                <g class="h h-palanca"><rect x="17" y="61" width="11" height="4.5" rx="1.6"/><path d="M22.5 61V48"/><circle cx="22.5" cy="46" r="3.4"/></g>
                <g class="h h-lampara"><g transform="translate(21 62)"><rect x="-5" y="-1" width="10" height="3" rx="1"/><path d="M0 -1V-9"/><path d="M-5 -9H5L2.500 -17h-5z"/></g></g>
                <g class="h h-bateria"><g transform="translate(21 62)"><rect x="-6" y="-13" width="12" height="12" rx="2"/><rect x="-2" y="-15.500" width="4" height="2.600" rx=".6"/><path d="M.8 -11l-3.400 4.400h2.700l-1.100 4.400 4.400-5.200H1.800z"/></g></g>
                <g class="h h-panel"><g transform="translate(21 62)"><path d="M-7 -3L7 -6L9 -15L-5 -12Z"/><path d="M-3 -4.500L-1 -13M2 -5.300L4 -14M-6 -7.500L8 -10.500"/></g></g>
                <g class="h h-bengala"><path class="bg-palo" d="M21 63L33 47"/><g class="bg-chispas"><path d="M33 47v-6M33 47l5-4M33 47l6 1M33 47l-5-4M33 47l4 5"/></g></g>
                <g class="tc-chispa"><path d="M42 58l4-4M43 61h6M42 64l4 4M39 55l1-5"/></g>
            </g>
        </g>
    </g></g>${extra || ''}</g>`;
}

// Estrella de cinco puntas centrada en (cx, cy): R punta, r hueco
function estrellaD(cx, cy, R, r) {
    let d = '';
    for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, k = i % 2 ? r : R; d += (i ? 'L' : 'M') + (cx + k * Math.cos(a)).toFixed(1) + ' ' + (cy + k * Math.sin(a)).toFixed(1); }
    return d + 'z';
}

// Fondo del taller: techo, engranajes, tablero de mando, operarios y brazo robótico (quedan detrás de la banda)
function lineaTallerSvg() {
    const engrane = (x, y, r, clase) => `<g class="ln-engrane ${clase || ''}" style="transform-origin:${x}px ${y}px"><circle class="ln-diente" cx="${x}" cy="${y}" r="${r}"/><circle cx="${x}" cy="${y}" r="${r - 3}"/><circle class="ln-eje" cx="${x}" cy="${y}" r="${Math.max(2, r / 4)}"/></g>`;
    const agrandar = (x, k, contenido) => `<g transform="translate(${x} 94) scale(${k}) translate(${-x} -94)">${contenido}</g>`;
    const lampara = (x, n) => `<g class="ln-lampara" style="--o:${n}"><path class="ln-luz" d="M${x - 5} -5L${x - 26} 60h52L${x + 5} -5z"/><path class="ln-cordon" d="M${x} -20v11"/><path class="ln-pantalla-l" d="M${x - 8} -4q0-7 8-7t8 7z"/></g>`;
    const ahora = new Date(), giroH = (ahora.getHours() % 12) * 30 + ahora.getMinutes() / 2, giroM = ahora.getMinutes() * 6;
    return `
        <path class="ln-techo" d="M0 30l26-13v13l26-13v13l26-13v13l26-13v13h112v-13l26 13v-13l26 13v-13l26 13v-13l26 13"/>
        ${lampara(108, 0)}${lampara(204, 1)}
        ${engrane(22, 30, 15)}${engrane(45, 48, 10, 'inv')}${engrane(303, 22, 12, 'inv')}
        <g class="ln-reloj"><circle cx="158" cy="8" r="11"/><path id="lnHora" d="M158 8v-6" style="transform-origin:158px 8px; transform: rotate(${giroH}deg)"/><path id="lnMinuto" d="M158 8v-9" style="transform-origin:158px 8px; transform: rotate(${giroM}deg)"/></g>
        <g class="ln-peaton"><g class="ln-paso">
            <path class="ln-pierna a" style="transform-origin:0px 80px" d="M0 80v14"/><path class="ln-pierna b" style="transform-origin:0px 80px" d="M0 80v14"/>
            <path class="ln-overol" d="M-7 82V66q0-6 7-6t7 6v16z"/><circle class="ln-piel" cx="0" cy="53" r="6"/><path class="ln-casco amarillo" d="M-8 52q0-9 8-9t8 9z"/>
            <rect class="ln-paquete" x="2" y="64" width="15" height="12" rx="1.5"/><path class="ln-cinta-p" d="M9.5 64v12"/><path class="ln-manga" d="M-2 66l7 9h6"/>
        </g></g>
        <g class="ln-vapor"><circle cx="63" cy="40" r="3"/><circle cx="68" cy="40" r="4"/><circle cx="72" cy="40" r="3"/></g>
        <g transform="translate(66 94) scale(1.22) translate(-66 -94)"><g class="ln-mando">
            <rect x="52" y="50" width="28" height="44" rx="3"/><rect class="ln-pantalla" x="56" y="54" width="20" height="13" rx="2"/>
            <path class="ln-onda" d="M57 61h4l2-4 3 7 2-5 2 2h5"/>
            <circle class="ln-led a" cx="59" cy="74" r="2.2"/><circle class="ln-led b" cx="66" cy="74" r="2.2"/><circle class="ln-led c" cx="73" cy="74" r="2.2"/>
            <path class="ln-rejilla" d="M57 81h18M57 85h18M57 89h18"/>
        </g></g>
        <g transform="translate(266 94) scale(1.35) translate(-266 -94)"><g class="ln-robot">
            <rect x="254" y="82" width="24" height="12" rx="2"/>
            <g class="ln-robot-brazo" style="transform-origin:266px 82px"><path d="M266 82l6-32-28-6"/><circle cx="272" cy="50" r="4"/><circle cx="266" cy="82" r="5"/><path class="ln-pinza" d="M244 44l-7 3M244 44l-3 8"/></g>
            <g class="ln-chispas"><path d="M236 52l-6 3M238 56l-2 7M242 55l3 6M234 49l-7-2"/></g>
        </g></g>`;
}

// Festejo al completar la jornada: cohetes, globos y confeti
function fiestaSvg() {
    const colores = ['#fde047', '#38bdf8', '#4ade80', '#fb7185', '#c084fc', '#fb923c'];
    const confeti = Array.from({ length: 60 }, (_, i) => `<rect class="fi-confeti" x="${(i * 47) % 312 + 4}" y="-30" width="4" height="7" rx="1" fill="${colores[i % 6]}" style="--t:${2 + (i % 5) * .35}s; --d:${-(i % 9) * .37}s"/>`).join('');
    const cohete = (x, y, c, d) => `<g transform="translate(${x} ${y})"><g class="fi-cohete" style="--d:${d}s" stroke="${c}"><path d="M0-6v-9M0 6v9M-6 0h-9M6 0h9M-4-4l-7-7M4-4l7-7M-4 4l-7 7M4 4l7 7"/></g></g>`;
    const globo = (x, c, d) => `<g class="fi-globo" style="--d:${d}s"><path class="fi-hilo" d="M${x} 90q-4 8 0 16"/><ellipse cx="${x}" cy="78" rx="9" ry="12" fill="${c}"/><path d="M${x - 3} 92l3-3 3 3z" fill="${c}"/></g>`;
    return `<g class="ln-fiesta">${cohete(62, 2, '#fde047', 0)}${cohete(248, -4, '#4ade80', .5)}${cohete(160, -12, '#38bdf8', 1)}${cohete(112, 14, '#fb7185', .25)}${cohete(206, 12, '#c084fc', .75)}${cohete(24, -8, '#fb923c', 1.25)}${cohete(296, 16, '#fde047', .4)}
        ${globo(30, '#38bdf8', 0)}${globo(292, '#4ade80', 1.3)}${globo(84, '#fde047', 2.4)}${globo(236, '#fb7185', 3.1)}${globo(180, '#c084fc', 4.2)}${confeti}
        <g class="fi-letrero"><path class="fi-cinta" d="M96-12h128l-8 11 8 11H96l8-11z"/><text x="160" y="4" text-anchor="middle">¡Lo logramos!</text></g></g>`;
}

// Adornos de temporada: árboles a los lados, guirnalda de luces, regalos y nieve
function navidadSvg() {
    const colores = ['#fde047', '#38bdf8', '#4ade80', '#fb7185', '#c084fc'];
    const bola = (x, y, i) => `<circle class="na-luz" cx="${x}" cy="${y}" r="2.4" fill="${colores[i % 5]}" style="--d:${(i % 5) * .28}s"/>`;
    const arbol = x => `<g transform="translate(${x} 0)">
        <rect class="na-tronco" x="-4" y="84" width="8" height="10"/>
        <path class="na-pino" d="M0 30L14 52H7L19 68H11L23 86H-23L-11 68H-19L-7 52H-14Z"/>
        <path class="na-nieve" d="M-10 46q5 4 10 0t10 0M-14 63q7 5 14 0t14 0M-17 80q8 5 17 0t17 0"/>
        ${[[-5, 48], [6, 55], [-8, 66], [8, 70], [0, 62], [-13, 81], [2, 77], [15, 82]].map(([bx, by], i) => bola(bx, by, i)).join('')}
        <path class="na-estrella" d="M0 20l2.8 6 6.4.7-4.8 4.3 1.4 6.4L0 34l-5.8 3.4 1.4-6.4-4.8-4.3 6.4-.7z"/></g>`;
    const regalo = (x, y, l, c) => `<g transform="translate(${x} ${y})"><rect width="${l}" height="${l}" rx="1" fill="${c}"/><path class="na-lazo" d="M${l / 2} 0v${l}M0 ${l / 2}h${l}M${l / 2} 0l-3-3M${l / 2} 0l3-3"/></g>`;
    const guirnalda = Array.from({ length: 6 }, (_, i) => `M${i * 53.4} -27q26.7 14 53.4 0`).join('');
    const focos = Array.from({ length: 24 }, (_, i) => { const f = (i % 4 + .5) / 4; return bola(Math.round(Math.floor(i / 4) * 53.4 + 53.4 * f), Math.round(-26 + 28 * f * (1 - f)), i); }).join('');
    const nieve = Array.from({ length: 22 }, (_, i) => `<circle class="na-copo" cx="${(i * 67) % 316 + 2}" cy="-30" r="${1 + (i % 3) * .5}" style="--t:${5 + (i % 4)}s; --d:${-(i % 11) * .6}s"/>`).join('');
    return `<g class="ln-navidad"><path class="na-cuerda" d="${guirnalda}"/>${focos}${arbol(24)}${arbol(298)}
        ${regalo(2, 81, 12, '#fbbf24')}${regalo(36, 84, 10, '#38bdf8')}${regalo(272, 83, 11, '#4ade80')}${regalo(309, 82, 11, '#c084fc')}${nieve}</g>`;
}

// Segunda escena de Navidad: un técnico sube la estrella al gran árbol; otros traen la caja de TCONTROL que da la electricidad.
// Conectan el árbol, se encienden las luces (que titilan) y la estrella, y su luz guía al pesebre.
function cajaTcontrolSvg() {
    return `<g class="ar-carro">
        <rect x="-72" y="80" width="50" height="4" rx="1" fill="#475569"/>
        <g class="ca-rueda"><circle cx="-64" cy="89" r="6" fill="#1f2937" stroke="#94a3b8" stroke-width="1.5"/><path d="M-64 84v10M-69 89h10" stroke="#94a3b8" stroke-width="1.2"/></g><g class="ca-rueda"><circle cx="-30" cy="89" r="6" fill="#1f2937" stroke="#94a3b8" stroke-width="1.5"/><path d="M-30 84v10M-35 89h10" stroke="#94a3b8" stroke-width="1.2"/></g>
        <path d="M-24 82L-19 60" stroke="#94a3b8" stroke-width="2.6" stroke-linecap="round" fill="none"/>
        <rect x="-70" y="46" width="46" height="34" rx="3" fill="#1f2937" stroke="#e2e8f0" stroke-width="1.5"/>
        <rect x="-70" y="46" width="46" height="5" rx="2" fill="#dc2626"/>
        <rect class="ca-luz" x="-72" y="44" width="50" height="38" rx="5" fill="none" stroke="#fde047" stroke-width="3"/>
        <image href="./assets/images/logo-blanco.png" x="-66" y="54" width="38" height="13"/>
        <path class="ca-rayo" d="M-40 68l-5 6h4l-2 5 7-7h-4z"/>
        <circle class="ca-led" cx="-58" cy="75" r="2.2"/><circle class="ca-led b" cx="-51" cy="75" r="2.2"/>
        <path d="M-71 52h4M-27 52h4M-71 78h4M-27 78h4" stroke="#94a3b8" stroke-width="1.4"/>
        <circle cx="-72" cy="73" r="2.6" fill="#0f172a" stroke="#94a3b8" stroke-width="1"/>
    </g>`;
}

function escenaArbolSvg() {
    const colores = ['#fde68a', '#f87171', '#60a5fa', '#4ade80', '#fb923c', '#e879f9'];
    const piso = [[196, 4], [186, 14], [207, 14], [178, 28], [196, 26], [214, 28], [168, 44], [186, 42], [206, 42], [224, 44], [158, 62], [178, 60], [196, 58], [214, 60], [234, 62], [146, 80], [166, 78], [186, 76], [206, 76], [226, 78], [246, 80], [138, 90], [162, 92], [196, 90], [232, 92], [254, 90]];
    const focos = piso.map(([x, y], i) => {
        const c = colores[(i * 5 + (i >> 2)) % 6], p = (1.5 + (i * 37 % 29) / 10).toFixed(1), d = -((i * 53 % 31) / 10).toFixed(1), e = ((100 - y) / 104 * 2).toFixed(2);
        return `<g class="ar-foco v${i % 3}" style="--e:${e}s; --p:${p}s; --d:${d}s"><circle class="ar-bruma" cx="${x}" cy="${y}" r="7" fill="${c}"/><circle class="ar-bombilla" cx="${x}" cy="${y}" r="2.4" fill="${c}"/><circle cx="${x - .8}" cy="${y - .8}" r=".8" fill="#fff" opacity=".85"/></g>`;
    }).join('');
    const bolas = [[188, 36, '#dc2626'], [208, 52, '#f59e0b'], [172, 70, '#dc2626'], [220, 72, '#38bdf8'], [196, 70, '#f59e0b'], [152, 86, '#a855f7'], [240, 86, '#dc2626']].map(([x, y, c]) => `<circle cx="${x}" cy="${y}" r="3.2" fill="${c}" stroke="rgba(0,0,0,.25)" stroke-width=".6"/>`).join('');
    const cielo = Array.from({ length: 16 }, (_, i) => `<circle class="na-luz" cx="${(i * 53 + 11) % 316 + 2}" cy="${-24 + (i * 29) % 70}" r="${i % 3 ? .9 : 1.4}" fill="#fff" style="--d:${(i % 7) * .35}s"/>`).join('');
    const copos = Array.from({ length: 18 }, (_, i) => `<circle class="na-copo" cx="${(i * 71) % 316 + 2}" cy="-30" r="${1 + (i % 3) * .5}" style="--t:${5 + (i % 4)}s; --d:${-(i % 9) * .7}s"/>`).join('');
    const peldanos = Array.from({ length: 9 }, (_, i) => { const u = .06 + i * .105; return `M${(258 - 48 * u - 4).toFixed(1)} ${(98 - 86 * u).toFixed(1)}h8`; }).join('');
    const camino = 'M265 85C262 99 240 106 226 102S216 100 211 97';
    return `<g class="esc-arbol">
        <defs>
            <linearGradient id="arCielo" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#0b1736"/><stop offset="1" stop-color="#1e3a8a"/></linearGradient>
            <radialGradient id="arHalo"><stop offset="0" stop-color="#fef08a" stop-opacity=".95"/><stop offset="1" stop-color="#fde047" stop-opacity="0"/></radialGradient>
            <linearGradient id="arHaz" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#fef08a" stop-opacity=".05"/><stop offset="1" stop-color="#fef08a" stop-opacity=".7"/></linearGradient>
        </defs>
        <rect x="-4" y="-30" width="328" height="144" fill="url(#arCielo)"/>
        ${cielo}
        <path class="ar-nieve" d="M-4 97q40-5 80 0t80 0 80 0 80 0 40 0V114H-4z"/>
        <ellipse class="ar-suelo-luz" cx="196" cy="98" rx="90" ry="9" fill="url(#arHalo)"/>
        <path class="ar-haz" d="M193 -6L199 -6L74 46L34 46z" fill="url(#arHaz)"/>
        <g class="ar-pesebre" transform="translate(1 97) scale(1.1) translate(-32 -97)">
            <rect class="ar-fondo" x="46" y="56" width="78" height="41"/>
            <ellipse class="ar-ox" cx="61" cy="86" rx="10" ry="7"/><circle class="ar-ox" cx="51" cy="80" r="4.4"/><path class="ar-ox" d="M47 77l-3-5 5 2zM55 76l2-5 2 5z"/>
            <ellipse class="ar-burro" cx="109" cy="86" rx="9" ry="6.5"/><circle class="ar-burro" cx="118" cy="80" r="4"/><path class="ar-burro" d="M115 77l-1-8 4 6zM121 77l3-7 1 8z"/>
            <rect class="ar-poste" x="42" y="50" width="6" height="47"/><rect class="ar-poste" x="122" y="50" width="6" height="47"/>
            <path class="ar-techo" d="M32 56L85 28l53 28z"/><path class="ar-paja" d="M44 53l41-22M58 55l27-15M126 53L85 31M112 55L85 40"/><path class="ar-techo-nieve" d="M34 55q12-5 22-9t18-13q4-3 11-5 7 2 11 5 8 9 18 13t24 9"/>
            <ellipse class="ar-heno" cx="85" cy="96" rx="36" ry="4"/>
            <path class="ar-cuna" d="M71 89h28l-4 8H75z"/><ellipse class="ar-paja-cuna" cx="85" cy="89" rx="12" ry="2.5"/>
            <circle class="ar-aureola" cx="85" cy="86" r="15" fill="url(#arHalo)"/>
            <ellipse class="ar-pañal" cx="85" cy="88" rx="6" ry="3"/><circle class="ar-piel" cx="85" cy="85" r="3.6"/>
            <path class="ar-maria" d="M54 97q0-17 9-20 9 3 9 20z"/><circle class="ar-piel" cx="63" cy="74" r="4.4"/><path class="ar-velo" d="M57 76q6-12 12 0q-2 2-6 2t-6-2z"/>
            <path class="ar-jose" d="M98 97q0-20 9-24 9 4 9 24z"/><circle class="ar-piel" cx="107" cy="70" r="4.4"/><path class="ar-barba" d="M103 71q4 7 8 0z"/><path class="ar-baston" d="M118 97V64"/>
            <g transform="translate(16 0)"><ellipse class="ar-oveja" cx="26" cy="92" rx="7" ry="5"/><circle class="ar-cabeza-oveja" cx="19" cy="91" r="2.8"/><path class="ar-pata-oveja" d="M22 96v3M30 96v3"/></g>
            <g transform="translate(55 97) scale(.62) translate(-26 -97)"><g style="animation-delay:-.6s"><ellipse class="ar-oveja" cx="26" cy="92" rx="7" ry="5"/><circle class="ar-cabeza-oveja" cx="19" cy="91" r="2.8"/><path class="ar-pata-oveja" d="M22 96v3M30 96v3"/></g></g>
            <g class="ar-llama" transform="translate(139 0)"><path class="ar-pata-llama" d="M-5 93v6M-1.5 93v6M3 93v6M6.5 93v6"/><ellipse class="ar-lana-llama" cx="1" cy="90" rx="8.6" ry="5.2"/><path class="ar-cola-llama" d="M9 88q3-1 3 2z"/><g class="ar-cuello-llama"><path class="ar-lana-llama" d="M-5 88L-9.4 73.5 -5.8 72.5 -1.6 87z"/><ellipse class="ar-cara-llama" cx="-9.2" cy="71.6" rx="3.3" ry="2.3"/><ellipse class="ar-cara-llama" cx="-11.4" cy="72.4" rx="1.7" ry="1.3"/><path class="ar-cara-llama" d="M-8.2 69.6l.3-3.2 1.7 2.6zM-6 70.4l1-3 1.2 2.9z"/><circle class="ar-perro-ojo" cx="-9.6" cy="71" r=".6"/><path class="ar-bufanda" d="M-5.6 79.5l5-2.4"/></g></g>
            <g class="ar-perro"><g transform="translate(-58 1)"><ellipse cx="176" cy="92.2" rx="6.5" ry="3.7"/><circle cx="170" cy="88.6" r="3"/><ellipse cx="167.2" cy="89.9" rx="2.2" ry="1.4"/><circle class="ar-perro-ojo" cx="165.7" cy="89.5" r=".75"/><path class="ar-perro-oreja" d="M168 86.4l-1.4 4.2 3-1.8z"/><path class="ar-perro-cola" d="M181.5 90.8q2.2-.4 3.2-3.6"/><path class="ar-pata-perro" d="M172 95.5v2.8M180 95.5v2.8"/><circle class="ar-perro-ojo" cx="168.6" cy="88" r=".6"/></g></g>
            <g transform="translate(46 47) rotate(-27)"><g class="ar-gallo"><path class="ar-gallo-cola" d="M3.4 -1.4q5-6 6.6-1.6-3 .2-4.4 3z"/><ellipse class="ar-gallo-cuerpo" cx="0" cy="0" rx="4.2" ry="2.9"/><circle class="ar-gallo-cuerpo" cx="-4" cy="-3.4" r="2"/><path class="ar-gallo-cresta" d="M-5.4 -5.4q.8-1.6 1.6-.3q.8-1.4 1.4.2z"/><path class="ar-paloma-pico" d="M-6 -3.2l-1.8.6 1.8.6z"/><path class="ar-gallo-pata" d="M-.8 2.6v1.6M1 2.6v1.6"/></g></g>
            <g class="ar-paloma"><ellipse cx="85" cy="23.4" rx="4.2" ry="2.7"/><circle cx="88.6" cy="21" r="1.9"/><path class="ar-paloma-pico" d="M90.4 21.2l2 .5-2 .6z"/><path class="ar-paloma-ala" d="M83.4 23q2.6-2.8 5-.4q-2.6 2.2-5 .4z"/><path d="M80.6 24l-3.6 1.4 3.6.6z"/></g>
        </g>
        <rect class="ar-tronco" x="190" y="92" width="12" height="8"/>
        <path class="ar-pino" d="M196 -2L226 30H166z"/><path class="ar-pino" d="M196 14L240 56H152z"/><path class="ar-pino" d="M196 36L252 78H140z"/><path class="ar-pino" d="M196 58L262 96H130z"/>
        <path class="ar-hielo" d="M178 24q9 5 18 0t18 0M166 50q15 6 30 0t30 0M152 72q22 7 44 0t44 0M142 90q27 7 54 0t54 0"/>
        ${bolas}${focos}
        <rect class="ar-pedestal" x="206" y="77" width="9" height="21" rx="1.6"/><rect class="ar-toma-cara" x="211.5" y="79.5" width="3" height="7" rx=".8"/>
        <g class="ar-conexion"><path class="ar-cordon" d="M221 83Q227 90 220 97"/><rect class="ar-enchufe-fijo" x="214" y="80" width="7" height="6" rx="1.3"/></g>
        <path class="ar-chispa" d="M216 83l-5-6M216 83l6-5M216 83l1-8M216 83l7 1M216 83l5 4"/>
        <path class="ar-escalera" d="M258 98L210 12M266 98L218 12"/><path class="ar-peldanos" d="${peldanos}"/>
        <path class="ar-cable" d="${camino}" pathLength="100"/><path class="ar-flujo" d="${camino}" pathLength="100"/>
        ${tecnicoSvg(LINEA_TECNICOS[0], 0, 'a')}
        ${tecnicoSvg(LINEA_TECNICOS[1], 1, 'b', cajaTcontrolSvg())}
        ${tecnicoSvg(LINEA_TECNICOS[2], 2, 'c')}
        <g class="ar-estrella">
            <circle class="ar-halo" cx="196" cy="-8" r="26" fill="url(#arHalo)"/>
            <circle class="ar-onda" cx="196" cy="-8" r="6"/>
            <path class="ar-destello" d="M196 -26v-5M196 10v5M178 -8h-5M214 -8h5M183 -21l-4-4M209 -21l4-4M183 5l-4 4M209 5l4 4"/>
            <path class="ar-rayos" d="M196 -32v-6M196 16v6M172 -8h-6M220 -8h6M179 -25l-4-4M213 -25l4-4M179 9l-4 4M213 9l4 4"/>
            <path class="ar-estrella-apagada" d="${estrellaD(196, -8, 12, 5)}"/>
            <path class="ar-estrella-p" d="${estrellaD(196, -8, 12, 5)}"/>
        </g>
        ${copos}
    </g>`;
}

// El camión de TCONTROL: lleva el letrero con el logo de una escena a la otra mientras la cámara se desplaza
function camionSvg() {
    const focos = Array.from({ length: 11 }, (_, i) => {
        const x = 8 + i * 4.6;
        return `<circle class="cm-foco" cx="${x.toFixed(1)}" cy="43" r="1.3" style="--d:${(i % 4) * -.25}s" fill="${['#fde68a', '#f87171', '#60a5fa', '#4ade80'][i % 4]}"/>`;
    }).join('');
    const rueda = cx => `<g class="cm-rueda"><circle cx="${cx}" cy="96" r="7" fill="#1f2937" stroke="#94a3b8" stroke-width="1.5"/><circle cx="${cx}" cy="96" r="2.2" fill="#94a3b8"/><path d="M${cx} 90v12M${cx - 6} 96h12" stroke="#94a3b8" stroke-width="1"/></g>`;
    return `<g class="esc-camion">
        <ellipse cx="48" cy="103" rx="54" ry="3" fill="rgba(0,0,0,.3)"/>
        <g class="cm-polvo"><circle cx="-4" cy="99" r="3"/><circle cx="-12" cy="96" r="2.2" style="--d:.2s"/><circle cx="-20" cy="100" r="2.6" style="--d:.4s"/></g>
        <g class="cm-bota">
            <rect x="0" y="82" width="63" height="7" rx="1.5" fill="#334155"/>
            <rect x="0" y="89" width="63" height="3" fill="#1e293b"/>
            <g class="cm-letrero">
                <rect x="5" y="38" width="53" height="44" rx="3" fill="#1f2937" stroke="#e2e8f0" stroke-width="1.5"/>
                <rect x="5" y="38" width="53" height="6" rx="2" fill="#dc2626"/>
                <image href="./assets/images/logo-blanco.png" x="9" y="52" width="45" height="15"/>
                <path d="M31 72l-4 5h3l-1.5 4 5.5-6h-3.2z" fill="#fde047"/>
                ${focos}
                <path d="${estrellaD(31, 32, 6, 2.6)}" fill="#facc15" stroke="#a16207" stroke-width=".6"/>
            </g>
            <path d="M63 92V60H80L90 74L96 76V92Z" fill="#dc2626" stroke="#7f1d1d" stroke-width="1"/>
            <path d="M67 63H78L86 74H67Z" fill="#bae6fd" stroke="#0f172a" stroke-width=".8"/>
            <rect x="92" y="84" width="6" height="6" rx="1.5" fill="#94a3b8"/>
            <circle cx="93.5" cy="80" r="2.4" fill="#fef08a"/>
            <path class="cm-faro" d="M95 80l34-9v18z" fill="url(#arHaz)"/>
        </g>
        ${rueda(12)}${rueda(28)}${rueda(78)}
    </g>`;
}

// Escena intermedia: la carretera. El camión de TCONTROL cruza este escenario con el letrero del logo y sale por el borde;
// al repetirse el ciclo vuelve a entrar por la izquierda
function rutaSvg() {
    const estrellas = Array.from({ length: 14 }, (_, i) => `<circle class="na-luz" cx="${(i * 47 + 13) % 312 + 4}" cy="${-22 + (i * 31) % 52}" r="${i % 3 ? .9 : 1.4}" fill="#fff" style="--d:${(i % 7) * .35}s"/>`).join('');
    const copos = Array.from({ length: 12 }, (_, i) => `<circle class="na-copo" cx="${(i * 83) % 316 + 2}" cy="-30" r="${1 + (i % 3) * .5}" style="--t:${5 + (i % 4)}s; --d:${-(i % 9) * .7}s"/>`).join('');
    const torre = x => `<g class="rt-torre"><path d="M${x - 8} 84L${x - 2} 38h4l6 46M${x - 5} 62h10M${x - 7} 73h14M${x - 11} 42h22M${x - 8} 50h16"/></g>`;
    const poste = x => `<g class="rt-poste"><path d="M${x} 94V50q0-6 6-6h7"/><circle class="rt-halo" cx="${x + 13}" cy="47" r="10" fill="url(#arHalo)"/><circle cx="${x + 13}" cy="47" r="2.6" fill="#fef08a"/><path d="${estrellaD(x, 44, 4.2, 1.8)}" fill="#facc15"/></g>`;
    return `<g class="esc-ruta">
        <defs>
            <linearGradient id="rtCielo" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#0b1736"/><stop offset="1" stop-color="#4338ca"/></linearGradient>
            <clipPath id="rtRecorte"><rect x="-6" y="-28" width="332" height="140"/></clipPath>
        </defs>
        <rect x="-6" y="-28" width="332" height="140" fill="url(#rtCielo)"/>
        ${estrellas}
        <circle cx="268" cy="-8" r="16" fill="#fef9c3" opacity=".18"/><circle cx="268" cy="-8" r="8.5" fill="#fef9c3"/><circle cx="272" cy="-10" r="7" fill="#c7d2fe" opacity=".35"/>
        <path d="M-6 66Q40 46 82 62T170 58T250 64T326 52V96H-6Z" fill="#1b2a63"/>
        <path d="M-6 80Q60 66 120 77T240 74T326 80V96H-6Z" fill="#141f4d"/>
        <g class="rt-cables"><path d="M50 42Q105 54 158 42T262 42"/><path class="rt-pulso" d="M50 42Q105 54 158 42T262 42"/></g>
        ${torre(56)}${torre(164)}${torre(268)}
        <path d="M-6 91Q40 85 80 90T160 89T240 90T326 87V98H-6Z" fill="#dbe5f1"/>
        ${poste(30)}${poste(138)}${poste(246)}
        <rect x="-6" y="95" width="332" height="17" fill="#1f2937"/>
        <path d="M-6 95.5H326" stroke="#475569" stroke-width="1.2"/>
        <path class="rt-lineas" d="M-22 108H340"/>
        ${copos}
        <g clip-path="url(#rtRecorte)">${camionSvg()}</g>
    </g>`;
}

// En Navidad la escena se repite durante la jornada: tras una pausa, la estrella (si ya está en el tablero) sale hacia el árbol,
// el camión de TCONTROL cruza la carretera con el logo, la cámara llega al árbol, los técnicos llevan la caja de TCONTROL, conectan el árbol y se encienden las luces y la estrella
const ESCENA_NAVIDAD = {
    primera: 2500, pausa: 14000,   // ms antes de la primera escena y entre una y otra
    fases: [['estrella', 1700], ['pan', 1300], ['ruta', 3200], ['llega', 1300], ['entra', 2800], ['sube', 3500], ['coloca', 1600], ['conecta', 2400], ['enciende', 8000], ['vuelve', 2600]]
};
function secuenciaNavidad(el) {
    const E = esFiestaAnio() ? ESCENA_ANIOS : esFiestaReyes() ? ESCENA_REYES : ESCENA_NAVIDAD;
    if (el._sec || (window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches)) return;
    el._sec = true;
    const activo = () => el.isConnected && (el.classList.contains('activa') || el.classList.contains('listo'));
    const parar = () => { el._sec = false; delete el.dataset.fase; };
    const correr = (lista, i) => {
        if (!activo()) return parar();
        if (i >= lista.length) return reposo(E.pausa);
        el.dataset.fase = lista[i][0];
        setTimeout(() => correr(lista, i + 1), lista[i][1]);
    };
    const reposo = ms => {
        if (!activo()) return parar();
        el.dataset.fase = 'reposo';
        setTimeout(() => correr(E.fases.filter(([f], k) => k > 0 || el.querySelector('.ln-pieza-estrella.on')), 0), ms);   // sin la pieza en el tablero se salta su salida
    };
    reposo(E.primera);
}

// Escena del día según el calendario (JS/escenas_inicio.js, configurable en el panel): 'navidad', 'anios_viejos' o '' (ninguna)
const escenaHoy = () => (window.EscenasInicio ? window.EscenasInicio.escenaDe() : '');
const esFiestaNavidad = () => escenaHoy() === 'navidad';
const esFiestaAnio = () => escenaHoy() === 'anios_viejos' && typeof escenaAnioSvg === 'function';
const esFiestaReyes = () => escenaHoy() === 'reyes' && typeof escenaReyesSvg === 'function';

function lineaHoyHtml(d) {
    const s = estadoLinea(d);
    const rodillos = [22, 72, 122, 172, 222, 272, 298].map(x => `<g class="ln-rodillo" style="transform-origin:${x}px 101px"><circle cx="${x}" cy="101" r="6"/><path d="M${x - 4} 101h8M${x} 97v8"/></g>`).join('');
    return `<section class="hoy-linea ${d.modo}${s.pct >= 100 ? ' fiesta' : ''}" data-desde="${d.desde}" data-hasta="${d.hasta}" data-meta="${d.meta}" data-modo="${d.modo}">
        <svg viewBox="0 -28 320 140" role="img" aria-label="Línea de producción: ${s.texto}, ${s.pct} por ciento">
            <defs><clipPath id="lnRecorte"><rect x="0" y="-28" width="320" height="140"/></clipPath></defs>
            <g clip-path="url(#lnRecorte)">
            <g class="esc-linea">
            ${lineaTallerSvg()}
            ${esFiestaNavidad() ? navidadSvg() : esFiestaAnio() ? anioFabricaSvg() : esFiestaReyes() ? reyesFabricaSvg() : ''}
            ${LINEA_TECNICOS.map((tec, i) => tecnicoSvg(tec, i)).join('')}
            <path class="ln-riel" d="M8 -20H312"/>
            <g class="ln-producto" style="transform: translateX(${s.pct * 1.9}px)">
                <g transform="translate(49 92) scale(1.16) translate(-49 -92)">
                <rect class="ln-molde" x="24" y="34" width="50" height="58" rx="4"/>
                <g class="ln-pieza" style="--n:0"><rect class="ln-caja" x="24" y="34" width="50" height="58" rx="4"/></g>
                <g class="ln-pieza" style="--n:1"><rect class="ln-placa" x="29" y="39" width="40" height="48" rx="2"/></g>
                <g class="ln-pieza" style="--n:2"><g class="ln-breaker"><rect x="33" y="43" width="8" height="14"/><rect x="45" y="43" width="8" height="14"/><rect x="57" y="43" width="8" height="14"/></g></g>
                <g class="ln-pieza" style="--n:3"><path class="ln-cable-r" d="M37 57v10q0 5 8 5h8"/><path class="ln-cable-a" d="M49 57v22"/><path class="ln-cable-v" d="M61 57v10q0 8-12 12"/><rect class="ln-bornes" x="34" y="78" width="30" height="6"/></g>
                <g class="ln-pieza" style="--n:4"><rect class="ln-puerta" x="24" y="34" width="50" height="58" rx="4"/><circle class="ln-piloto a" cx="37" cy="47" r="4"/><circle class="ln-piloto b" cx="49" cy="47" r="4"/><circle class="ln-piloto c" cx="61" cy="47" r="4"/><rect class="ln-visor" x="35" y="57" width="28" height="13" rx="2"/><path class="ln-rayo" d="M51 73l-7 9h5l-2 8 8-11h-5z"/></g>
                ${esFiestaNavidad() ? `<g class="ln-pieza ln-pieza-estrella" style="--n:5"><path class="ln-estrella-p" d="${estrellaD(49, 21, 12, 5)}"/></g><g class="ln-brillos">${[[30, 20, 0], [68, 18, .35], [40, 6, .7], [60, 4, 1.05], [49, -4, 1.4]].map(([x, y, d]) => `<path style="--d:${d}s" d="${estrellaD(x, y, 3.6, 1.5)}"/>`).join('')}</g>` : ''}
                ${esFiestaAnio() ? piezaAnioSvg() : ''}${esFiestaReyes() ? piezaReyesSvg() : ''}
                <g class="ln-carga"></g>
                <g class="ln-fogonazo"><path d="M49 34v-9M36 37l-7-7M62 37l7-7M28 48h-9M70 48h9"/></g>
            </g></g>
            <g class="ln-grua" style="transform: translateX(${s.pct * 1.9}px)">
                <rect x="34" y="-24" width="30" height="8" rx="2"/>
                <path class="ln-cable" d="M49 -16v27"/><g class="ln-gancho"><path d="M49 11v5M39 16h20M41 16l-3 7M57 16l3 7"/></g>
            </g>
            <rect class="ln-faja" x="10" y="93" width="300" height="16" rx="8"/>
            <path class="ln-dientes" d="M18 93.5H302"/>
            ${rodillos}
            ${fiestaSvg()}
            </g>
            ${esFiestaNavidad() ? rutaSvg() + escenaArbolSvg() : esFiestaAnio() ? escenaAnioSvg() : esFiestaReyes() ? escenaReyesSvg() : ''}
            </g>
        </svg>
        <div class="ln-pie"><span id="lineaTexto">${s.texto}</span><b id="lineaPct">${s.pct}%</b></div>
        <div class="ln-barra"><i id="lineaBarra" style="width:${s.pct}%"></i></div>
    </section>`;
}

// Mueve el tablero y agrega las piezas que ya tocan (al dibujar y en cada segundo del reloj)
function actualizarLinea() {
    const el = document.querySelector('.hoy-linea');
    if (!el) return;
    const s = estadoLinea({ ...el.dataset, meta: Number(el.dataset.meta) });
    el.querySelectorAll('.ln-pieza').forEach((p, i) => p.classList.toggle('on', i < s.piezas));
    el.querySelectorAll('.ln-grua, .ln-producto').forEach(g => { g.style.transform = `translateX(${s.pct * 1.9}px)`; });
    const modo = el.dataset.modo, turno = modo === 'activa' && s.pct < 100 ? LINEA_TURNO[s.piezas] : null;
    const centro = 49 + s.pct * 1.9;
    const puesto = c => Math.round(c + (s.pct < 35 ? 52 : -52));   // al inicio de la banda no cabe a la izquierda
    // los que esperan ocupan puestos libres: lejos del tablero y del compañero que trabaja
    const libres = [104, 140, 176, 212, 244].filter(c => Math.abs(c - centro) > 46 && (!turno || Math.abs(c - puesto(centro)) > 34));
    el.querySelectorAll('.ln-tec').forEach((g, i) => {
        const tec = LINEA_TECNICOS[i], trabaja = Boolean(turno && turno[0] === i);
        const derecha = trabaja && s.pct < 35;
        let x = trabaja ? puesto(centro) : tec.base;
        if (!trabaja && modo === 'activa' && libres.length) {
            const cerca = libres.reduce((a, b) => Math.abs(b - tec.base) < Math.abs(a - tec.base) ? b : a);
            x = libres.splice(libres.indexOf(cerca), 1)[0];
            g.style.opacity = '';
        } else g.style.opacity = !trabaja && modo === 'activa' ? '0' : '';
        g.classList.toggle('trabaja', trabaja);
        g.classList.toggle('izq', derecha);
        g.dataset.tarea = trabaja ? turno[1] : '';
        g.style.transform = `translate(${x}px, 94px) scale(${trabaja ? 1.14 : .96}) translate(0px, -94px)`;
        if (Number(g.dataset.x) !== x) {                          // camina mientras cambia de puesto
            g.dataset.x = x;
            g.classList.add('camina');
            clearTimeout(g._paso);
            g._paso = setTimeout(() => g.classList.remove('camina'), 1600);
        }
    });
    el.classList.toggle('fiesta', s.pct >= 100);
    if ((esFiestaNavidad() || esFiestaAnio() || esFiestaReyes()) && (modo === 'activa' || modo === 'listo')) secuenciaNavidad(el);
    const actual = el.querySelectorAll('.ln-pieza')[s.piezas - 1], carga = el.querySelector('.ln-carga');
    el.querySelectorAll('.ln-pieza').forEach(p => p.classList.toggle('montando', p === actual));
    if (carga && carga.dataset.pieza !== String(s.piezas)) {       // copia de la pieza en curso, colgada del gancho
        carga.dataset.pieza = String(s.piezas);
        carga.innerHTML = actual ? actual.innerHTML : '';
    }
    el.classList.toggle('soldando', Boolean(turno && s.piezas === 5));
    const hoy = new Date(), mano = (id, g) => { const m = document.getElementById(id); if (m) m.style.transform = `rotate(${g}deg)`; };
    mano('lnHora', (hoy.getHours() % 12) * 30 + hoy.getMinutes() / 2); mano('lnMinuto', hoy.getMinutes() * 6);
    const poner = (id, v) => { const n = document.getElementById(id); if (n && n.textContent !== v) n.textContent = v; };
    poner('lineaTexto', s.texto); poner('lineaPct', s.pct + '%');
    const barra = document.getElementById('lineaBarra'); if (barra) barra.style.width = s.pct + '%';
}

function renderHomePage() {
    currentMode = modoAutomatico();
    currentPage = 'home';
    const bottomNav = document.querySelector('.bottom-nav');
    if (bottomNav) bottomNav.style.display = 'flex';
    const fabWhatsApp = document.getElementById('fabWhatsApp');
    if (fabWhatsApp) fabWhatsApp.style.display = 'flex';

    const mainContent = document.getElementById('mainContent');
    const nombreCompleto = (empleado.nombre || 'EMPLEADO').trim();
    const partes = nombreCompleto.split(/\s+/);
    const primerNombre = partes[0] || 'EMPLEADO';
    const apellido = partes.slice(1).join(' ') || '';

    const fechaVigencia = new Date();
    fechaVigencia.setFullYear(fechaVigencia.getFullYear() + 1);

    const tieneEntrada = estado.tieneEntrada;
    const tieneSalida = estado.tieneSalida;
    const almuerzo = estado.almuerzo;

    // Helper para obtener hora limpia de registro (HH:MM)
    function obtenerHoraFormateadaDeRegistro(reg) {
        if (!reg) return null;
        const horaVal = getVal(reg, 'hora', 5) || getVal(reg, 'timestamp', 2) || reg.hora || reg.timestamp;
        if (!horaVal) return null;
        const h24 = formatearHora24(horaVal);
        return h24 !== '--:--' ? h24 : null;
    }

    const hoyStrLocal = getLocalHoyStr(new Date());
    const entradaHoyReg = Array.isArray(registrosCompletos) ? registrosCompletos.find(r => {
        const rFecha = getVal(r, 'fecha', 0) || r.fecha || r[0];
        const rTipo = String(getVal(r, 'tipo', 3) || r.tipo || r[3] || '').toUpperCase();
        return rFecha === hoyStrLocal && (rTipo === 'ENTRADA' || rTipo === 'SOLO_ALMUERZO');
    }) : null;
    const salidaHoyReg = Array.isArray(registrosCompletos) ? registrosCompletos.find(r => {
        const rFecha = getVal(r, 'fecha', 0) || r.fecha || r[0];
        const rTipo = String(getVal(r, 'tipo', 3) || r.tipo || r[3] || '').toUpperCase();
        return rFecha === hoyStrLocal && rTipo === 'SALIDA';
    }) : null;

    let horaEntradaMostrar = 'Pendiente';
    const horaRegEntrada = obtenerHoraFormateadaDeRegistro(entradaHoyReg);
    if (horaRegEntrada) {
        horaEntradaMostrar = horaRegEntrada;
    } else if (estado.horaEntrada) {
        const h24 = formatearHora24(estado.horaEntrada);
        horaEntradaMostrar = h24 !== '--:--' ? h24 : estado.horaEntrada;
    } else if (tieneEntrada) {
        horaEntradaMostrar = 'Registrada';
    }

    let horaSalidaMostrar = 'Pendiente';
    const horaRegSalida = obtenerHoraFormateadaDeRegistro(salidaHoyReg);
    if (horaRegSalida) {
        horaSalidaMostrar = horaRegSalida;
    } else if (estado.horaSalida) {
        const h24 = formatearHora24(estado.horaSalida);
        horaSalidaMostrar = h24 !== '--:--' ? h24 : estado.horaSalida;
    } else if (tieneSalida) {
        horaSalidaMostrar = 'Registrada';
    }

    const esAdmin = empleado.id === ADMIN_ID;
    const statusActual = calcularStatusActual();

    // Detectar si el colaborador tiene un estado/ausencia reportado hoy (Vacación, Permiso, Campo, etc.)
    const tiposAusenciaMap = {
        'VACACIONES': { label: '🏖️ VACACIÓN', badge: 'Vacación', bg: '#eff6ff', color: '#1d4ed8', border: '#93c5fd' },
        'VACACION': { label: '🏖️ VACACIÓN', badge: 'Vacación', bg: '#eff6ff', color: '#1d4ed8', border: '#93c5fd' },
        'PERMISO_PERSONAL': { label: '👤 PERMISO PERSONAL', badge: 'Permiso Justificado', bg: '#fdf4ff', color: '#86198f', border: '#f0abfc' },
        'PERMISO_MEDICO': { label: '🩺 PERMISO MÉDICO', badge: 'Permiso Justificado', bg: '#f0fdf4', color: '#15803d', border: '#86efac' },
        'FALTA_JUSTIFICADA': { label: '📋 FALTA JUSTIFICADA', badge: 'Permiso Justificado', bg: '#fefce8', color: '#a16207', border: '#fde047' },
        'TRABAJO_DE_CAMPO': { label: '🚗 CAMPO (Trabajo en Campo / Cliente)', badge: 'Trabajo en Campo', bg: '#fffbeb', color: '#b45309', border: '#fcd34d' },
        'CAMPO': { label: '🚗 CAMPO (Trabajo en Campo / Cliente)', badge: 'Trabajo en Campo', bg: '#fffbeb', color: '#b45309', border: '#fcd34d' },
        'PERMISO': { label: '📋 PERMISO JUSTIFICADO', badge: 'Permiso', bg: '#fdf4ff', color: '#86198f', border: '#f0abfc' }
    };

    let reporteFueraHoy = null;
    let tipoEstadoHoy = null;
    let detalleEstadoHoy = '';
    let configEstado = null;
    let estadoAutorreportado = false;   // lo reportó el colaborador (debe regularizarlo); si no, lo registró supervisión

    // Solo evaluar reporte de estado o ausencia si NO tiene marcación presencial de Entrada ni Salida hoy
    if (!tieneEntrada && !tieneSalida) {
        const itemStorage = localStorage.getItem(`tcontrol_reporte_fuera_${empleado.id}_${hoyStrLocal}`);
        if (itemStorage) {
            try { reporteFueraHoy = JSON.parse(itemStorage); } catch (e) { }
        }

        // Buscar también en registrosCompletos de hoy (solo tipos de ausencia explícitos del catálogo, NUNCA FALTA automática)
        const regAusenciaHoy = Array.isArray(registrosCompletos) ? registrosCompletos.find(r => {
            const rf = getVal(r, 'fecha', 0) || r.fecha || r[0];
            const rt = String(getVal(r, 'tipo', 3) || r.tipo || r[3] || '').toUpperCase();
            return rf === hoyStrLocal && Boolean(tiposAusenciaMap[rt]);
        }) : null;

        if (reporteFueraHoy && reporteFueraHoy.tipo) {
            tipoEstadoHoy = reporteFueraHoy.tipo.toUpperCase();
            detalleEstadoHoy = reporteFueraHoy.observacion || reporteFueraHoy.texto || '';
            configEstado = tiposAusenciaMap[tipoEstadoHoy] || { label: reporteFueraHoy.texto || tipoEstadoHoy, badge: 'Reportado', bg: '#f8fafc', color: '#334155', border: '#cbd5e1' };
            estadoAutorreportado = true;
        } else if (regAusenciaHoy) {
            const rt = String(getVal(regAusenciaHoy, 'tipo', 3) || regAusenciaHoy.tipo || regAusenciaHoy[3] || '').toUpperCase();
            tipoEstadoHoy = rt;
            detalleEstadoHoy = getVal(regAusenciaHoy, 'razon_ausencia', 10) || regAusenciaHoy.razon_ausencia || '';
            configEstado = tiposAusenciaMap[tipoEstadoHoy] || { label: tipoEstadoHoy, badge: 'Ausencia', bg: '#f8fafc', color: '#334155', border: '#cbd5e1' };
            estadoAutorreportado = String(regAusenciaHoy.quien_justifica || '').toUpperCase().includes('COLABORADOR');
        } else {
            const guardada = ausenciaGuardadaHoy();
            if (guardada && tiposAusenciaMap[guardada.tipo]) {
                tipoEstadoHoy = guardada.tipo;
                configEstado = tiposAusenciaMap[guardada.tipo];
                estadoAutorreportado = false;
            }
        }
    }
    _firmaEstadoHoyPintado = tipoEstadoHoy || '';
    const esEstadoCampo = tipoEstadoHoy === 'TRABAJO_DE_CAMPO' || tipoEstadoHoy === 'CAMPO';
    const campoConPermiso = esEstadoCampo && esCampoAutorizado();


    // Retorna el emoji del área de trabajo
    function iconoDeArea(area) {
        if (!area) return { emoji: '🏢', label: 'General' };
        const a = area.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
        if (a.includes('taller') || a.includes('mecanica') || a.includes('metal')) return { emoji: '🔧', label: area };
        if (a.includes('sistemas') || a.includes('ti') || a.includes('tecn') || a.includes('software')) return { emoji: '💻', label: area };
        if (a.includes('contab') || a.includes('finan') || a.includes('administr')) return { emoji: '📊', label: area };
        if (a.includes('bodega') || a.includes('logist') || a.includes('almacen')) return { emoji: '📦', label: area };
        if (a.includes('produccion') || a.includes('planta') || a.includes('manufactur')) return { emoji: '⚙️', label: area };
        if (a.includes('diseno') || a.includes('calidad') || a.includes('ing')) return { emoji: '📐', label: area };
        if (a.includes('ventas') || a.includes('comercial')) return { emoji: '📈', label: area };
        if (a.includes('rrhh') || a.includes('recursos') || a.includes('personal')) return { emoji: '👥', label: area };
        if (a.includes('gerenc') || a.includes('direcc') || a.includes('jefatur')) return { emoji: '🏆', label: area };
        if (a.includes('campo') || a.includes('civil') || a.includes('construc')) return { emoji: '🏗️', label: area };
        if (a.includes('electr')) return { emoji: '⚡', label: area };
        return { emoji: '🏢', label: area };
    }

    // Inicializar variables para la credencial
    const esCumpleanosHoy = esCumpleanos(empleado.fechaNacimiento);
    const stats = calcularEstadisticas();
    const areaInfo = iconoDeArea(empleado.area);
    const hoyDate = new Date();
    const minDia = hoyDate.getHours() * 60 + hoyDate.getMinutes();
    const esDespuesDeAlmuerzo = minDia > 840; // Después de las 14:00

    // Crear globos persistentes que permanecen todo el día (via elementos fixed)
    if (esCumpleanosHoy && !document.getElementById('birthdayBalloons')) {
        const balloonContainer = document.createElement('div');
        balloonContainer.id = 'birthdayBalloons';
        const colors = ['#ff69b4', '#ffb6c1', '#ffd700', '#87ceeb', '#98fb98', '#f472b6', '#c084fc'];
        for (let i = 0; i < 12; i++) {
            const b = document.createElement('div');
            b.className = 'balloon';
            b.style.left = (Math.random() * 90 + 5) + 'vw';
            b.style.backgroundColor = colors[Math.floor(Math.random() * colors.length)];
            b.style.animationDuration = (Math.random() * 4 + 5) + 's';
            b.style.animationDelay = (Math.random() * 6) + 's';
            balloonContainer.appendChild(b);
            const c = document.createElement('div');
            c.className = 'confetti';
            c.style.left = (Math.random() * 100) + 'vw';
            c.style.backgroundColor = colors[Math.floor(Math.random() * colors.length)];
            c.style.width = (Math.random() * 8 + 4) + 'px';
            c.style.height = (Math.random() * 8 + 4) + 'px';
            c.style.animationDuration = (Math.random() * 3 + 3) + 's';
            c.style.animationDelay = (Math.random() * 5) + 's';
            balloonContainer.appendChild(c);
        }
        document.body.appendChild(balloonContainer);
    }

    const hoyEntra = !mainContent.querySelector('.hoy-card');   // la animación de entrada solo al llegar, no en cada repintado
    mainContent.innerHTML = `
            <div class="credencial-wrapper">
                ${!empleado.foto_url || empleado.foto_url.trim() === '' ? `
                <div class="glass-card mb-3" style="background: rgba(239, 68, 68, 0.08); border: 1.5px solid rgba(239, 68, 68, 0.25); border-radius: 20px; padding: 14px 16px; animation: pulseGlowRed 2.5s infinite ease-in-out; margin: 0 10px 15px; box-sizing: border-box; text-align: left;">
                    <div style="display: flex; gap: 12px; align-items: flex-start;">
                        <div style="background: #ef4444; color: white; width: 32px; height: 32px; border-radius: 50%; display: flex; align-items: center; justify-content: center; font-size: 14px; flex-shrink: 0; box-shadow: 0 4px 10px rgba(239,68,68,0.2);">
                            <i class="fas fa-camera"></i>
                        </div>
                        <div style="flex: 1;">
                            <h6 class="fw-bold mb-1" style="color: #991b1b; font-size: 14px; margin: 0 0 4px 0; font-family: inherit;">Falta Foto de Perfil</h6>
                            <p style="color: #7f1d1d; font-size: 11.5px; margin: 0 0 10px 0; line-height: 1.4; font-weight: 500;">Para validar tu identidad corporativa es obligatorio subir una foto de perfil clara.</p>
                            <div style="font-size: 11px; color: #7f1d1d; background: rgba(239, 68, 68, 0.04); border-radius: 8px; padding: 8px 10px; border-left: 3px solid #ef4444; font-weight: 600; line-height: 1.4;">
                                💡 <strong>Cómo quitar este aviso:</strong> abre la pestaña <strong>Mi credencial</strong>, toca el botón de cámara azul <i class="fas fa-camera"></i> sobre tu foto y elige la imagen.
                            </div>
                        </div>
                    </div>
                </div>
                ` : ''}
                ${window.TcPestanas.barra('inicio', [
                    { id: 'hoy', texto: 'Hoy', icono: 'fa-clock' },
                    { id: 'credencial', texto: 'Mi credencial', icono: 'fa-id-card' }])}
                <div data-pest="hoy" class="hoy-pagina${hoyEntra ? ' hoy-entra' : ''}">
                ${tarjetaHoyHtml({ primerNombre, tieneEntrada, tieneSalida, horaEntradaMostrar, horaSalidaMostrar,
                    ausente: Boolean(configEstado && !tieneEntrada && !tieneSalida), actual: statusActual.label,
                    compEntrada: tieneEntrada ? comprobanteHoyHtml('ENTRADA', entradaHoyReg) : '', compSalida: tieneSalida ? comprobanteHoyHtml('SALIDA', salidaHoyReg) : '' })}
                ${lineaHoyHtml({
                    modo: (configEstado && !tieneEntrada && !tieneSalida) || (tieneEntrada && statusActual.label.includes('PERMISO')) ? 'pausa'
                        : tieneSalida ? 'listo' : tieneEntrada ? 'activa' : 'espera',
                    desde: /^\d{1,2}:\d{2}/.test(horaEntradaMostrar) ? horaEntradaMostrar.slice(0, 5) : '',
                    hasta: tieneSalida && /^\d{1,2}:\d{2}/.test(horaSalidaMostrar) ? horaSalidaMostrar.slice(0, 5) : '',
                    meta: horarioPropioApp().salida })}
                <!-- SECCIÓN REPORTE FUERA DE ÁREA / ESTADO DE HOY -->
                ${(configEstado && !tieneEntrada && !tieneSalida) ? `
                    <div class="card-reporte-fuera-confirmado" style="margin-top: 14px; margin-bottom: 8px; border-radius: 16px; border: 1.5px solid ${configEstado.border}; background: ${configEstado.bg}; padding: 14px 16px; box-shadow: 0 4px 12px rgba(0,0,0,0.04); text-align: left;">
                        <div style="display: flex; align-items: center; justify-content: space-between; margin-bottom: 6px;">
                            <span style="font-size: 11px; font-weight: 800; color: ${configEstado.color}; text-transform: uppercase; letter-spacing: 0.5px; display: inline-flex; align-items: center; gap: 5px;">
                                <i class="fas fa-check-circle"></i> ESTADO DE HOY REPORTADO
                            </span>
                            <span style="font-size: 11px; font-weight: 700; background: white; color: ${configEstado.color}; padding: 2px 8px; border-radius: 10px; border: 1px solid ${configEstado.border};">
                                ${configEstado.badge}${esEstadoCampo ? '' : ' • Jornada Completa'}
                            </span>
                        </div>
                        
                        <div style="font-size: 16px; font-weight: 800; color: #0f172a; margin: 4px 0;">
                            ${configEstado.label}
                        </div>
                        
                        ${detalleEstadoHoy ? `<div style="font-size: 12px; color: #475569; margin-bottom: 8px; font-style: italic;">“${escapeHtml(detalleEstadoHoy)}”</div>` : ''}

                        ${campoConPermiso ? `
                        <div style="background: #f0fdf4; border-left: 3.5px solid #16a34a; border-radius: 8px; padding: 9px 12px; margin-top: 8px; font-size: 11.5px; color: #166534; line-height: 1.45;">
                            <div style="font-weight: 800; margin-bottom: 2px;"><i class="fas fa-check-circle" style="color: #16a34a;"></i> ${esVisitaComercial() ? 'Visita comercial' : 'Permiso de campo vigente'}${empleado.campoHasta && !esVisitaComercial() ? ` hasta el ${fechaCortaCampo(empleado.campoHasta)}` : ''}</div>
                            <div>No necesitas regularizar nada. Registra tu entrada y tu salida desde aquí, como siempre.</div>
                        </div>` : estadoAutorreportado ? `
                        <!-- ALERTA INSTITUCIONAL OBLIGATORIA -->
                        <div style="background: #fff7ed; border-left: 3.5px solid #ea580c; border-radius: 8px; padding: 9px 12px; margin-top: 8px; font-size: 11.5px; color: #9a3412; line-height: 1.45;">
                            <div style="font-weight: 800; margin-bottom: 2px;"><i class="fas fa-exclamation-triangle" style="color: #ea580c;"></i> Regularización Obligatoria:</div>
                            <div>Debes regularizar este evento con tu supervisor, como está establecido.</div>
                            <div style="font-weight: 700; color: #c2410c; margin-top: 2px;">Recuerda que las faltas injustificadas se toman como vacaciones.</div>
                        </div>` : `
                        <div style="background: #f8fafc; border-left: 3.5px solid #94a3b8; border-radius: 8px; padding: 9px 12px; margin-top: 8px; font-size: 11.5px; color: #475569; line-height: 1.45;">
                            <i class="fas fa-user-check" style="color: #64748b;"></i> Registrado por supervisión. No necesitas hacer nada más.
                        </div>`}

                        ${estadoAutorreportado ? `
                        <div style="margin-top: 10px; text-align: right;">
                            <button type="button" onclick="window.abrirModalReporteFueraArea()" style="background: none; border: none; color: #2563eb; font-size: 11.5px; font-weight: 700; cursor: pointer; text-decoration: underline; padding: 0;">
                                <i class="fas fa-sync-alt"></i> Actualizar o cambiar estado reportado
                            </button>
                        </div>` : ''}
                    </div>
                ` : `<div id="panelUbicacion">${panelUbicacionHtml()}</div>`}

                <!-- Botón de Acción Único y Dinámico -->
                <div class="main-action-wrapper">
                    ${(() => {
            let btn = { type: 'ENTRADA', label: 'REGISTRAR ENTRADA', class: 'bg-entrada', icon: 'fa-sign-in-alt', disabled: '' };
            if (!tieneEntrada && !tieneSalida && configEstado && ['VACACIONES', 'PERMISO_PERSONAL', 'PERMISO_MEDICO', 'FALTA_JUSTIFICADA'].includes(tipoEstadoHoy)) {
                btn = { type: 'NONE', label: 'ESTADO REPORTADO HOY', class: 'bg-campo', icon: 'fa-calendar-check', disabled: 'disabled' };
            } else if (statusActual.label.includes('CAMPO')) {
                btn = { type: 'RETORNO_CAMPO', label: 'RETORNO DE CAMPO', class: 'bg-campo', icon: 'fa-undo', disabled: '' };
            } else if (tieneEntrada && !tieneSalida) {
                if (statusActual.label.includes('PERMISO')) {
                    btn = { type: 'ENTRADA', label: 'REGISTRAR RE-ENTRADA', class: 'bg-reentrada', icon: 'fa-door-open', disabled: '' };
                } else {
                    btn = { type: 'SALIDA', label: 'REGISTRAR SALIDA', class: 'bg-salida', icon: 'fa-sign-out-alt', disabled: '' };
                }
            } else if (tieneSalida) {
                btn = { type: 'NONE', label: 'JORNADA FINALIZADA', class: 'bg-salida', icon: 'fa-check-circle', disabled: 'disabled' };
            }
            return `
                        <button id="btnMainAction" data-tipo="${btn.type}" class="btn-main-action ${btn.class}" onclick="${btn.type !== 'NONE' ? `iniciarRegistro('${btn.type}')` : ''}" ${btn.disabled}>
                            <div class="btn-type"><i class="fas ${btn.icon}"></i> ${btn.label}</div>
                            ${tieneSalida
                    ? `<div id="btnTime" class="btn-time" data-completa="true">COMPLETA</div>`
                    : (!tieneEntrada && configEstado && ['VACACIONES', 'PERMISO_PERSONAL', 'PERMISO_MEDICO', 'FALTA_JUSTIFICADA'].includes(tipoEstadoHoy)
                        ? `<div id="btnTime" class="btn-time" data-completa="true">JORNADA COMPLETA</div>`
                        : `<div id="btnTime" class="btn-time">--:--:--</div>`)
                }
                        </button>
                        `;
        })()}
                </div>
                
                ${esCumpleanosHoy ? `
                    <div class="birthday-banner glass-card" style="margin-top: 16px; margin-bottom: 8px; border: 1px solid #f472b6; background: linear-gradient(135deg, #fdf2f8, #fbcfe8);">
                        <div class="birthday-banner-content">
                            <div style="font-size: 24px; text-align: center; margin-bottom: 6px;">🎁</div>
                            <h3 style="color: #db2777; font-size: clamp(14px, 4vw, 16px); font-weight: 800; text-align: center; margin: 0 0 8px 0;">¡Feliz Cumpleaños!</h3>
                            <div style="background: rgba(255,255,255,0.6); border-radius: 8px; padding: 10px;">
                                <p style="color: #9d174d; font-size: clamp(11px, 3.2vw, 13px); line-height: 1.4; margin: 0; text-align: center; font-weight: 600;">
                                    Disfruta tu medio día libre. Recuerda registrar tu salida como "Cumpleaños".
                                </p>
                            </div>
                        </div>
                    </div>
                ` : ''}
                
                ${estado.esSupervisor ? `
                    <button class="btn-supervisor" onclick="window.open('supervisor.html', '_blank')">
                        <i class="fas fa-chart-line"></i> PANEL SUPERVISOR
                    </button>
                ` : ''}
                
                ${esAdmin ? `
                    <button class="btn-admin" onclick="abrirPanelAdmin()">
                        <i class="fas fa-sliders-h"></i> CONFIGURACIÓN DEL SISTEMA
                    </button>
                ` : ''}
                </div>
            
                <div data-pest="credencial" class="credencial-profesional ${esCumpleanosHoy ? 'birthday-glow' : ''}">
                    <!-- ponytail: Adornos curvados rojos estilo credencial corporativa Liceria & Co -->
                    <div class="credencial-decorative-top"></div>
                    <div class="credencial-decorative-bottom"></div>

                    <!-- Header con Logotipo Oficial T Control -->
                    <div class="credencial-brand-header">
                        <img src="./assets/images/Logotipo T Control.png" alt="TCONTROL - Tecnología en Control Industrial" class="credencial-logo-img">
                    </div>

                    <div class="photo-name-section">
                        <div class="photo-frame rectangular-frame" style="position: relative;">
                            ${esCumpleanosHoy ? `
                            <div class="birthday-hat-overlay">
                                <div class="birthday-hat-badge">🥳</div>
                            </div>` : ''}
                            <div onclick="showPhotoModal('${empleado.foto_url || ''}')">
                                ${empleado.foto_url && empleado.foto_url.trim() ?
            `<img class="employee-photo-profesional rectangular-photo" src="${empleado.foto_url}" alt="Foto" onerror="this.style.display='none'; this.nextElementSibling.style.display='flex'">
             <div class="employee-photo-placeholder-profesional rectangular-photo" style="display:none;">👤</div>` :
            `<div class="employee-photo-placeholder-profesional rectangular-photo">👤</div>`
        }
                            </div>
                            <div class="photo-edit-badge" onclick="triggerProfilePhotoUpload(event)" title="Cambiar foto de perfil">
                                <i class="fas fa-camera"></i>
                            </div>
                            <div class="photo-verified">
                                <i class="fas fa-check"></i>
                            </div>
                            <div class="employee-id-badge">ID: ${empleado.id || '---'}</div>
                        </div>
                        <!-- Insignias debajo del ID del usuario -->
                        <div class="insignias-container-credencial" style="margin-top: 38px; display: flex; justify-content: center; gap: 10px; flex-wrap: wrap; margin-bottom: 0px; position: relative; z-index: 20;">
                            ${generarInsigniasHTMLCompacto(stats)}
                        </div>
                        <div style="margin-top: 15px; margin-bottom: 4px;">
                            <div style="color: #64748b; font-size: clamp(11px, 3.2vw, 13px); font-weight: 700; text-transform: uppercase; letter-spacing: 1px;">
                                ${(() => {
            const h = new Date().getHours();
            if (h >= 5 && h < 12) return 'Buenos días';
            if (h >= 12 && h < 18) return 'Buenas tardes';
            return 'Buenas noches';
        })()}
                            </div>
                            <div class="employee-name-profesional" style="margin-top: 2px; font-weight: 900; font-size: clamp(14px, 4.2vw, 17px); color: #0f172a; letter-spacing: 0.5px; text-transform: uppercase;">${primerNombre} ${apellido}</div>
                        </div>

                        <!-- Badge Rojo de Cargo / Rol (Estilo Liceria & Co) -->
                        <div>
                            <div class="employee-cargo-pill-badge">${empleado.cargo || 'COLABORADOR'}</div>
                        </div>
                        <div style="margin-top: 6px; color: #64748b; font-size: clamp(11px, 3vw, 13px); font-weight: 700; text-transform: uppercase; letter-spacing: 0.5px;">${empleado.area || 'General'}</div>

                    </div>
                    <!-- Footer simplificado -->
                    <div class="credencial-footer-profesional" style="padding: 12px 15px; border-top: 1px solid #f1f5f9; background: #f8fafc; text-align: center;">
                         <div style="width: 100%; color: #64748b; font-size: 11px; font-weight: 700; letter-spacing: 0.5px;">TCONTROL S.A. © 2026</div>
                         <div style="margin-top: 4px;">
                             <a href="javascript:void(0)" onclick="window.abrirModalAvisoPrivacidad()" style="color: #0284c7; text-decoration: none; font-size: 11px; font-weight: 700; display: inline-flex; align-items: center; gap: 4px; padding: 2px 8px; border-radius: 6px; background: #eff6ff; border: 1px solid #dbeafe;">
                                 <i class="fas fa-shield-halved"></i> Aviso Legal y Protección de Datos (LOPDP)
                             </a>
                         </div>
                    </div>
                </div>
            </div>
        `;

    window.TcPestanas.montar(mainContent, 'inicio', { inicial: 'hoy' });
    // Las piezas caen una tras otra al llegar; en los repintados aparecen ya puestas
    if (hoyEntra) setTimeout(actualizarLinea, 350); else actualizarLinea();
    actualizarBotonPrincipal();

    // ====== RELOJ EN VIVO ======
    if (window._clockInterval) clearInterval(window._clockInterval);
    function actualizarReloj() {
        const clockEl = document.getElementById('liveClock');
        const dateEl = document.getElementById('liveDate');
        const btnTime = document.getElementById('btnTime');

        if (!clockEl && !btnTime) return; // No cortamos el intervalo para permitir que se recupere si volvemos a la home

        const ahora = new Date();

        // Si es después de las 14:00 PM (840 minutos) y el modal de almuerzo está abierto, quitarlo
        const minutosDia = ahora.getHours() * 60 + ahora.getMinutes();
        if (minutosDia > 840) {
            const modal = document.getElementById('almuerzoModal');
            if (modal) {
                modal.remove();
                if (typeof currentPage !== 'undefined' && currentPage === 'home') {
                    renderHomePage();
                }
            }
        }
        const hh = String(ahora.getHours()).padStart(2, '0');
        const mm = String(ahora.getMinutes()).padStart(2, '0');
        const ss = String(ahora.getSeconds()).padStart(2, '0');
        const timeStr = `${hh}:${mm}:${ss}`;

        if (clockEl) clockEl.textContent = timeStr;
        const tr = document.getElementById('hoyTranscurrido');
        if (tr) tr.textContent = tiempoTranscurrido(tr.dataset.desde, tr.dataset.hasta);
        if (ahora.getSeconds() === 0) actualizarLinea();
        if (btnTime) {
            if (btnTime.getAttribute('data-completa') === 'true') {
                if (!btnTime.textContent || btnTime.textContent === '--:--:--') {
                    btnTime.textContent = 'COMPLETA';
                }
            } else {
                btnTime.textContent = timeStr;
            }
        }

        if (dateEl) {
            const dias = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];
            const meses = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];
            dateEl.textContent = `${dias[ahora.getDay()]} ${ahora.getDate()} ${meses[ahora.getMonth()]}`;
        }
    }
    actualizarReloj();
    window._clockInterval = setInterval(actualizarReloj, 1000);

    evaluarPopupAlmuerzo();
    ajustarLayout();
    pintarAvisoPermisoHoy();
    actualizarAusenciasAprobadas();
    if (window.Novedades) { window.Novedades.pintarTarjeta(); window.Novedades.actualizarPunto(); }
}

// Permisos por horas (2026-11-12): el horario pedido manda. El día de un permiso aprobado se avisa que no hace falta marcar
// la salida ni el regreso del permiso: solo la entrada y la salida de la jornada (si llega a las 16:15, ni la salida).
let _avisoPermisoHoy = { fecha: '', lista: null, en: 0 };
async function pintarAvisoPermisoHoy() {
    try {
        if (!empleado || !empleado.id || !window.firebase || !firebase.firestore) return;
        const hoy = getLocalHoyStr(new Date());
        if (_avisoPermisoHoy.fecha !== hoy || !_avisoPermisoHoy.lista || Date.now() - _avisoPermisoHoy.en > 5 * 60 * 1000) {
            const snap = await firebase.firestore().collection('solicitudes_permiso').where('empleadoId', '==', String(empleado.id)).get();
            _avisoPermisoHoy = {
                fecha: hoy, en: Date.now(),
                lista: snap.docs.map(d => d.data()).filter(x => !x.origen && (x.modalidad === 'HORAS'
                    ? x.desde === hoy && ['PENDIENTE_JEFE', 'PENDIENTE_TTHH', 'APROBADA', 'REGISTRADA'].includes(x.estado)
                    : (x.fechas || []).includes(hoy) && ['PENDIENTE_JEFE', 'PENDIENTE_TTHH'].includes(x.estado)))
            };
        }
        const page = document.querySelector('#mainContent > .page');
        if (currentPage !== 'home' || !page || document.getElementById('avisoPermisoHoy')) return;
        // Pendiente con el plazo cumplido: ya no es válida (el servidor la marca cada 15 minutos)
        const pendiente = x => String(x.estado).startsWith('PENDIENTE');
        const lista = _avisoPermisoHoy.lista.filter(x => !pendiente(x) || !x.caduca_en || new Date(x.caduca_en) > new Date())
            .sort((a, b) => String(a.hora_desde).localeCompare(String(b.hora_desde)));
        if (!lista.length) return;
        const tipoTxt = t => ({ PERMISO_MEDICO: 'permiso médico', VACACIONES: 'vacaciones', CALAMIDAD: 'calamidad doméstica' })[t] || 'permiso personal';
        const estTxt = x => ({ PENDIENTE_JEFE: 'pendiente de tu jefe', PENDIENTE_TTHH: 'pendiente de TTHH', APROBADA: 'aprobado', REGISTRADA: 'aprobado' })[x.estado] || '';
        const tramo = x => x.modalidad === 'HORAS' ? ` de ${escapeHtml(String(x.hora_desde).slice(0, 5))} a ${escapeHtml(String(x.hora_hasta).slice(0, 5))}` : '';
        const validos = lista.filter(x => !pendiente(x));
        const finJornada = (() => { const s = horarioPropioApp().salida; return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`; })();
        const hastaFin = validos.some(x => String(x.hora_hasta).slice(0, 5) >= finJornada);
        const notas = [];
        if (validos.length) notas.push(hastaFin
            ? 'No necesitas marcar la salida: tu jornada termina cuando empieza el permiso. Marca solo tu entrada.'
            : 'No necesitas marcar la salida ni el regreso del permiso: marca solo tu entrada y tu salida de la jornada.');
        if (validos.length < lista.length) notas.push('<strong>Lo pendiente aún no es válido:</strong> espera la aprobación antes de ausentarte.');
        const div = document.createElement('div');
        div.id = 'avisoPermisoHoy';
        div.setAttribute('role', 'status');
        div.style.cssText = `margin:0 0 12px;border-radius:14px;padding:12px 14px;font-size:13px;line-height:1.45;${validos.length
            ? 'background:#f5f3ff;border:1.5px solid #c4b5fd;color:#3b0764;' : 'background:#fffbeb;border:1.5px solid #fcd34d;color:#78350f;'}`;
        div.innerHTML = `<div style="font-weight:800;margin-bottom:4px;"><i class="fas ${validos.length ? 'fa-user-clock' : 'fa-hourglass-half'}"></i> Hoy ${validos.length ? 'tienes' : 'pediste'} ${lista.map(x =>
            `${tipoTxt(x.tipo)}${tramo(x)} (${estTxt(x)})`).join(' y ')}</div>
            <div>${notas.join(' ')}</div>`;
        page.insertBefore(div, page.firstChild);
    } catch (e) { console.warn('[Permisos] Aviso del día no mostrado:', e); }
}

// ========== DETALLE DE INSIGNIA (CUSTOM MODAL) ==========
window.mostrarDetalleInsignia = function (titulo, descripcion, icono, colorBg, colorBorder) {
    const modalExistente = document.getElementById('insigniaModal');
    if (modalExistente) modalExistente.remove();

    const modalHTML = `
                <div id="insigniaModal" class="almuerzo-modal-overlay" onclick="if(event.target === this) this.remove();">
                    <div class="almuerzo-modal-card" style="border: 2px solid ${colorBorder};">
                        <button class="almuerzo-modal-close" onclick="document.getElementById('insigniaModal').remove();">&times;</button>
                        <div class="almuerzo-modal-header" style="margin-top: 10px;">
                            <div style="background: ${colorBg}; border: 2.5px solid ${colorBorder}; width: 64px; height: 64px; border-radius: 50%; display: flex; align-items: center; justify-content: center; font-size: 36px; margin: 0 auto 16px auto; box-shadow: 0 10px 15px -3px rgba(0,0,0,0.1);">
                                ${icono}
                            </div>
                            <h3 style="font-size: 20px; color: #0f172a; font-weight: 800; margin-bottom: 8px;">${titulo}</h3>
                            <p style="font-size: 13.5px; color: #475569; line-height: 1.6; margin-bottom: 20px; padding: 0 10px;">${descripcion}</p>
                        </div>
                        <button class="btn btn-primary" onclick="document.getElementById('insigniaModal').remove();" style="font-size: 14px; padding: 10px 24px; border-radius: 12px; font-weight: 700; width: 100%;">
                            Aceptar
                        </button>
                    </div>
                </div>
            `;

    document.body.insertAdjacentHTML('beforeend', modalHTML);
};

// Aviso del almuerzo de fin de semana (sábado, domingo o feriado): se muestra donde se elige el almuerzo
function avisoAlmuerzoFindeHtml() {
    const hoy = getLocalHoyStr(new Date());
    const dow = new Date(hoy + 'T12:00:00').getDay();
    if (!(dow === 0 || dow === 6 || esFeriado(hoy))) return '';
    const dia = dow === 6 ? 'sábado' : dow === 0 ? 'domingo' : 'feriado';
    return `<div class="aviso-almuerzo-finde" style="margin: 10px auto 0; max-width: 360px; text-align: left; background: #fffbeb; border: 1.5px solid #fcd34d; border-radius: 12px; padding: 9px 12px; font-size: 12.5px; color: #78350f; line-height: 1.45;">
        <i class="fas fa-info-circle" style="color: #d97706;"></i> Hoy es <b>${dia}</b>: se descuentan <b>30 min de almuerzo</b> de tus horas trabajadas, almuerces o no.</div>`;
}
window.avisoAlmuerzoFindeHtml = avisoAlmuerzoFindeHtml;

// ========== POPUP DE ALMUERZO ==========
window.mostrarPopupAlmuerzo = function (manual = false) {
    if (document.getElementById('almuerzoModal')) return;

    // Solo quien está en la empresa trabajando elige almuerzo (el popup automático ni se abre fuera)
    const _motivoAlm = motivoNoPuedeElegirAlmuerzo();
    if (_motivoAlm) { if (manual) mostrarToast(_motivoAlm, 'warning'); return; }

    const ahora = new Date();
    const minutosDia = ahora.getHours() * 60 + ahora.getMinutes();
    const esHoraEdicionManana = minutosDia < 570; // Hasta las 09:30
    const esHoraAlmuerzo = minutosDia >= 745 && minutosDia <= 840; // De 12:25 a 14:00

    if (manual) {
        if (!esHoraEdicionManana && !esHoraAlmuerzo) {
            if (minutosDia >= 570 && minutosDia < 745) {
                mostrarToast('La modificación de almuerzo finalizó a las 09:30. Se habilitará el registro de 12:25 a 14:00.', 'info');
            } else {
                mostrarToast('El registro de almuerzo ya no está disponible.', 'info');
            }
            return;
        }
    }

    if (!manual) {
        if (!esHoraAlmuerzo) return;

        const alm = empleado.almuerzo || estado.almuerzo;
        if (alm === 'SI' || alm === 'PLANTA' || alm === 'NO' || alm === 'FUERA') return;

        if (sessionStorage.getItem('almuerzo_popup_cerrado') === 'true') return;
    }

    const modalHTML = `
                <div id="almuerzoModal" class="almuerzo-modal-overlay" onclick="if(event.target === this) cerrarAlmuerzoPopup();">
                    <div class="almuerzo-modal-card">
                        <button class="almuerzo-modal-close" onclick="cerrarAlmuerzoPopup()">&times;</button>
                        <div class="almuerzo-modal-header">
                            <div class="almuerzo-modal-icon">🍽️</div>
                            <h3>¿Dónde almuerzas hoy?</h3>
                            <p>Selecciona tu opción de almuerzo para registrarla en el sistema.</p>
                            ${avisoAlmuerzoFindeHtml()}
                        </div>
                        <div class="almuerzo-modal-options">
                            <div class="almuerzo-modal-option-card" onclick="registrarAlmuerzoPopup('SI')">
                                <div class="option-icon">🏢</div>
                                <div class="option-title">En planta</div>
                                <div class="option-desc">Almuerzo en la empresa</div>
                            </div>
                            <div class="almuerzo-modal-option-card" onclick="registrarAlmuerzoPopup('NO')">
                                <div class="option-icon">🏠</div>
                                <div class="option-title">Fuera</div>
                                <div class="option-desc">Almuerzo externo</div>
                            </div>
                        </div>
                    </div>
                </div>
            `;

    document.body.insertAdjacentHTML('beforeend', modalHTML);
};

window.cerrarAlmuerzoPopup = function () {
    sessionStorage.setItem('almuerzo_popup_cerrado', 'true');
    const modal = document.getElementById('almuerzoModal');
    if (modal) modal.remove();
};

window.registrarAlmuerzoPopup = async function (opcion) {
    const motivo = motivoNoPuedeElegirAlmuerzo();
    if (motivo) { mostrarToast(motivo, 'warning'); const m = document.getElementById('almuerzoModal'); if (m) m.remove(); return; }
    showLoading(true);
    try {
        const res = await window.FirebaseBackend.elegirAlmuerzo(opcion, posicion);
        if (res && res.ok !== false) {
            mostrarToast("Almuerzo registrado correctamente", "success");
            empleado.almuerzo = opcion;
            estado.almuerzo = opcion;
            const modal = document.getElementById('almuerzoModal');
            if (modal) modal.remove();
            renderHomePage();
        } else {
            mostrarToast("Error al registrar almuerzo: " + (res?.error || "Desconocido"), "error");
        }
    } catch (error) {
        console.error("Error registrando almuerzo:", error);
        mostrarToast("Error de conexión", "error");
    } finally {
        showLoading(false);
    }
};

window.evaluarPopupAlmuerzo = function () {
    if (!isAuthenticated || !empleado || !empleado.id) return;
    if (esCumpleanos(empleado.fechaNacimiento)) return; // No aplica en cumpleaños
    const ahora = new Date();
    const minutosDia = ahora.getHours() * 60 + ahora.getMinutes();
    const esHoraAlmuerzo = minutosDia >= 745 && minutosDia <= 840;
    if (!esHoraAlmuerzo) return;

    const alm = empleado.almuerzo || estado.almuerzo;
    if (alm === 'SI' || alm === 'PLANTA' || alm === 'NO' || alm === 'FUERA') return;

    if (sessionStorage.getItem('almuerzo_popup_cerrado') === 'true') return;

    mostrarPopupAlmuerzo(false);
};

// ========== RENDER HISTORY (RESUMEN) - VERSIÓN MEJORADA CON ESTADÍSTICAS ==========
function renderHistoryPage() {
    const mainContent = document.getElementById('mainContent');

    // Calcular estadísticas del período elegido (actual o anterior)
    const stats = calcularEstadisticas(periodoResumenOffset);
    const fechaPeriodo = d => `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}`;
    const botonPeriodo = (offset, titulo) => {
        const p = periodoFiscal(offset), on = periodoResumenOffset === offset;
        return `<button type="button" onclick="window.cambiarPeriodoResumen(${offset})" aria-pressed="${on}"
            style="flex: 1; border: none; border-radius: 10px; padding: 8px 6px; font-weight: 750; font-size: 12.5px; line-height: 1.25; cursor: pointer;
            background: ${on ? '#ffffff' : 'transparent'}; color: ${on ? '#1e293b' : '#64748b'}; box-shadow: ${on ? '0 1px 3px rgba(15,23,42,0.15)' : 'none'};">
            ${titulo}<br><span style="font-weight: 600; font-size: 11px; color: #64748b;">${fechaPeriodo(p.inicio)} al ${fechaPeriodo(p.fin)}</span></button>`;
    };
    const selectorPeriodoHTML = `<div role="group" aria-label="Período del resumen" style="display: flex; gap: 4px; padding: 4px; margin: 0 0 14px; background: #f1f5f9; border-radius: 12px;">
            ${botonPeriodo(0, 'Período actual')}${botonPeriodo(-1, 'Período anterior')}</div>`;

    // Mismo formato de horas que el Historial («47 h 48 min»)
    const formatMins = mins => histDur(mins);
    const horasTxt = t => { const [h, m] = String(t).match(/\d+/g) || [0, 0]; return histDur(Number(h) * 60 + Number(m)); };

    // Generar logros del periodo
    let logrosHTML = '';
    const logro = (icono, titulo, desc, tono, avance) => {
        logrosHTML += `<article class="rs-logro rs-${tono}">
            <span class="rs-medalla" aria-hidden="true">${icono}</span>
            <div class="rs-logro-txt"><h6>${titulo}</h6><p>${desc}</p>
                ${avance ? `<div class="rs-barra" role="progressbar" aria-valuenow="${avance.pct}" aria-valuemin="0" aria-valuemax="100"><span style="width:${avance.pct}%"></span></div><small>${avance.texto}</small>` : ''}
            </div></article>`;
    };
    // Niveles por cantidad: Oro desde 8 y Platino desde 15; solo el período en curso puede seguir subiendo
    const nivel = (n, uno, varios) => {
        const meta = n >= 15 ? 15 : n >= 8 ? 15 : 8, falta = meta - n, nombre = meta === 8 ? 'Oro' : 'Platino';
        return { pct: Math.min(100, Math.round(n / meta * 100)), texto: falta <= 0 ? 'Nivel máximo alcanzado'
            : periodoResumenOffset === 0 ? `Te ${falta === 1 ? 'falta 1 ' + uno : 'faltan ' + falta + ' ' + varios} para ${nombre}` : `Quedó a ${falta} de ${nombre}` };
    };

    // Logro 1: Asistencia (basado en días trabajados)
    let asistenciaTitulo = '';
    let asistenciaDesc = '';
    let asistenciaIcono = '';

    if (stats.diasTrabajados >= 15) {
        asistenciaTitulo = 'Asistencia de Platino';
        asistenciaDesc = `¡Extraordinario! Has registrado ${stats.diasTrabajados} días laborados en este período. Excelente compromiso.`;
        asistenciaIcono = '🏆';
    } else if (stats.diasTrabajados >= 8) {
        asistenciaTitulo = 'Asistencia de Oro';
        asistenciaDesc = `Muy buena constancia con ${stats.diasTrabajados} días laborados en este período. ¡Sigue así!`;
        asistenciaIcono = '🥇';
    } else if (stats.diasTrabajados >= 1) {
        asistenciaTitulo = 'Asistencia de Plata';
        asistenciaDesc = `Has registrado ${stats.diasTrabajados} días laborados en este período. Buen inicio.`;
        asistenciaIcono = '🥈';
    } else {
        asistenciaTitulo = 'Iniciando Camino';
        asistenciaDesc = 'Aún no registras asistencias en este período. ¡Registra tu entrada hoy!';
        asistenciaIcono = '🥉';
    }

    logro(asistenciaIcono, asistenciaTitulo, asistenciaDesc, 'verde', nivel(stats.diasTrabajados, 'día', 'días'));

    // Logro 2: Puntualidad (basado en porcentaje)
    const esPasanteEmpLogro = (typeof esEmpleadoPasante === 'function') && esEmpleadoPasante(empleado);
    const puntualidadPct = esPasanteEmpLogro ? 100 : (stats.diasTrabajados > 0 ? Math.max(0, Math.round(((stats.diasTrabajados - stats.atrasos) / stats.diasTrabajados) * 100)) : 100);
    let puntualidadTitulo = '';
    let puntualidadDesc = '';
    let puntualidadIcono = '';

    if (esPasanteEmpLogro) {
        puntualidadTitulo = 'Horario Flexible (Pasante)';
        puntualidadDesc = 'Modalidad de horario flexible. Recuerda registrar siempre tanto tu entrada como tu salida.';
        puntualidadIcono = '🎓';
    } else if (stats.diasTrabajados === 0) {
        puntualidadTitulo = 'Sin Registro';
        puntualidadDesc = 'Se evaluará tu puntualidad una vez que registres asistencias.';
        puntualidadIcono = '⏱️';
    } else if (puntualidadPct === 100) {
        puntualidadTitulo = 'Puntualidad Impecable (100%)';
        puntualidadDesc = '¡Asombroso! No registras ningún atraso en este período. Eres un ejemplo de puntualidad.';
        puntualidadIcono = '🌟';
    } else if (puntualidadPct >= 90) {
        puntualidadTitulo = 'Puntualidad de Élite';
        puntualidadDesc = `Excelente puntualidad del ${puntualidadPct}% (${stats.diasTrabajados - stats.atrasos} de ${stats.diasTrabajados} días a tiempo).`;
        puntualidadIcono = '🎖️';
    } else if (puntualidadPct >= 75) {
        puntualidadTitulo = 'Buen Ritmo de Entrada';
        puntualidadDesc = `Has mantenido un ${puntualidadPct}% de puntualidad en el periodo. ¡Sigue concentrado!`;
        puntualidadIcono = '👍';
    } else {
        puntualidadTitulo = 'Puntualidad por Mejorar';
        puntualidadDesc = `Tienes un ${puntualidadPct}% de puntualidad (${histPlural(stats.atrasos, 'atraso', 'atrasos')} en ${stats.diasTrabajados} días). ¡Llega más temprano!`;
        puntualidadIcono = '⚠️';
    }

    const reglaLogro = reglaAtrasoApp(periodoResumenOffset);
    if (reglaLogro && reglaLogro.min) puntualidadDesc += ` Hasta las ${reglaLogro.limite} no cuenta como atraso (${reglaLogro.min} min de tolerancia).`;

    logro(puntualidadIcono, puntualidadTitulo, puntualidadDesc, puntualidadPct >= 90 ? 'verde' : puntualidadPct >= 75 ? 'azul' : 'rojo',
        esPasanteEmpLogro || !stats.diasTrabajados ? null : { pct: puntualidadPct, texto: `${puntualidadPct} % de días a tiempo` });

    // Logro 3: Campo
    if (stats.minutosCampo > 0) {
        const campoMinsStr = formatMins(stats.minutosCampo);
        logro('🏗️', 'Héroe de Campo', `Has sumado ${campoMinsStr} trabajando activamente en campo durante este período.`, 'naranja');
    }

    // Logro 4: Almuerzo Saludable (basado en almuerzos en planta)
    if (stats.almuerzos > 0) {
        let almTitulo = '';
        let almDesc = '';
        let almIcono = '';

        if (stats.almuerzos >= 15) {
            almTitulo = 'Almuerzo Platinum';
            almDesc = `¡Espectacular! Has almorzado en planta ${stats.almuerzos} veces en este período, priorizando tu permanencia y bienestar.`;
            almIcono = '👑';
        } else if (stats.almuerzos >= 8) {
            almTitulo = 'Almuerzo de Oro';
            almDesc = `Muy buen hábito. Has registrado ${stats.almuerzos} almuerzos en la planta durante este período.`;
            almIcono = '🥗';
        } else {
            almTitulo = 'Almuerzo de Plata';
            almDesc = `Has registrado ${stats.almuerzos} almuerzos en la planta. ¡Sigue manteniendo tu constancia!`;
            almIcono = '🥪';
        }

        logro(almIcono, almTitulo, almDesc, 'violeta', nivel(stats.almuerzos, 'almuerzo', 'almuerzos'));
    }

    const hoy = new Date();
    const hoyStr = `${hoy.getFullYear()}-${String(hoy.getMonth() + 1).padStart(2, '0')}-${String(hoy.getDate()).padStart(2, '0')}`;

    const registrosHoy = registrosCompletos.filter(r => {
        const fecha = getVal(r, 'fecha', 0) || r[0];
        if (!fecha) return false;
        let fechaRegistro;
        if (typeof fecha === 'string' && fecha.includes('-')) {
            fechaRegistro = fecha;
        } else if (fecha instanceof Date) {
            fechaRegistro = `${fecha.getFullYear()}-${String(fecha.getMonth() + 1).padStart(2, '0')}-${String(fecha.getDate()).padStart(2, '0')}`;
        } else {
            const d = new Date(fecha);
            if (isNaN(d.getTime())) return false;
            fechaRegistro = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
        }
        return fechaRegistro === hoyStr;
    });

    const entrada = registrosHoy.find(r => (getVal(r, 'tipo', 3) || r[3]) === 'ENTRADA');
    const salida = registrosHoy.find(r => (getVal(r, 'tipo', 3) || r[3]) === 'SALIDA');

    const entradaHora = entrada ? formatearHora(getVal(entrada, 'hora', 5) || getVal(entrada, 'timestamp', 2) || entrada.hora || entrada.timestamp || entrada[5] || entrada[2]) : '--:--';
    const salidaHora = salida ? formatearHora(getVal(salida, 'hora', 5) || getVal(salida, 'timestamp', 2) || salida.hora || salida.timestamp || salida[5] || salida[2]) : '--:--';
    const almuerzoText = entrada ? (getVal(entrada, 'almuerzo', 4) === 'SI' ? '🍽️ Dentro de planta' : getVal(entrada, 'almuerzo', 4) === 'NO' ? '🏠 Fuera de planta' : '❓ No registrado') : '❓ No registrado';

    mainContent.innerHTML = `
            <div class="page">
                
                <!-- Cabecera: período elegido (siempre visible) y pestañas -->
                <div class="glass-card mt-3" style="padding-bottom: 6px;">
                    <h5 class="fw-bold mb-3" style="font-size: clamp(14px, 4.5vw, 16px);"><i class="fas fa-chart-bar text-primary"></i> Mi resumen</h5>
                    ${selectorPeriodoHTML}
                </div>
                ${window.TcPestanas.barra('resumen', [
        { id: 'periodo', texto: 'Período', icono: 'fa-chart-pie' },
        { id: 'logros', texto: 'Logros', icono: 'fa-trophy' },
        { id: 'historial', texto: 'Historial', icono: 'fa-clock-rotate-left' }])}

                <!-- Pestaña Período: estadísticas y cómo se calculan -->
                <div class="glass-card" data-pest="periodo">
                    <div class="hs-total-periodo"><i class="fas fa-stopwatch" aria-hidden="true"></i>
                        <div><b>${horasTxt(stats.horas_trabajadas)}</b><span>trabajadas en ${stats.diasTrabajados} ${stats.diasTrabajados === 1 ? 'día' : 'días'} · ${stats.almuerzos} ${stats.almuerzos === 1 ? 'almuerzo' : 'almuerzos'} en planta</span></div></div>

                    <div class="rs-tiles">
                        <div class="rs-tile rs-azul"><i class="fas fa-bolt" aria-hidden="true"></i><b>${horasTxt(stats.horas_extras_50)}</b><span>Extras 50 %</span><small>Lunes a viernes, autorizadas</small></div>
                        <div class="rs-tile rs-violeta"><i class="fas fa-fire" aria-hidden="true"></i><b>${horasTxt(stats.horas_extras_100)}</b><span>Extras 100 %</span><small>Fin de semana, feriados y 00:00 a 06:00</small></div>
                        <div class="rs-tile rs-naranja"><i class="fas fa-helmet-safety" aria-hidden="true"></i><b>${horasTxt(stats.horas_campo)}</b><span>En campo</span><small>Tus extras también están en 50 % y 100 %</small></div>
                    </div>

                    <div class="rs-grupos">
                        <section class="rs-grupo ${stats.atrasos ? 'rs-rojo' : 'rs-verde'}">
                            <h6><i class="fas fa-clock" aria-hidden="true"></i> Puntualidad</h6>
                            <dl>
                                <div><dt>Días con atraso</dt><dd>${stats.atrasos}</dd></div>
                                <div><dt>Demoras acumuladas</dt><dd>${stats.minutosAtrasoTotal} min</dd></div>
                                <div><dt>Salidas anticipadas</dt><dd>${stats.salidas_tempranas}</dd></div>
                                ${reglaAtrasoApp(periodoResumenOffset)
            ? `<div><dt>Días salvados por la tolerancia</dt><dd>${diasEnToleranciaApp(periodoResumenOffset)}</dd></div>`
            : `<div><dt>Tolerancia de entrada</dt><dd>${textoToleranciaApp(periodoResumenOffset)}</dd></div>`}
                            </dl>
                        </section>
                        <section class="rs-grupo rs-indigo">
                            <h6><i class="fas fa-file-signature" aria-hidden="true"></i> Permisos y vacaciones</h6>
                            <dl>
                                <div><dt>Permisos personales</dt><dd>${stats.minutosPermisoPersonal > 0 ? formatMins(stats.minutosPermisoPersonal) : '—'}</dd></div>
                                <div><dt>Permisos médicos</dt><dd>${stats.minutosPermisoMedico > 0 ? formatMins(stats.minutosPermisoMedico) : '—'}</dd></div>
                                <div><dt>Tiempo justificado</dt><dd>${stats.minutosTiempoJustificado > 0 ? formatMins(stats.minutosTiempoJustificado) : '—'}</dd></div>
                                <div><dt>Días de vacaciones</dt><dd>${stats.vacacionesEnPeriodo > 0 ? stats.vacacionesEnPeriodo : '—'}</dd></div>
                            </dl>
                        </section>
                    </div>

                    ${reglaAtrasoHtml(periodoResumenOffset)}

                    <!-- Horario, receso y almuerzo (cómo se calculan las horas) -->
                    <details class="info-jornada" style="margin: -4px 0 14px; border: 1px solid #e2e8f0; border-radius: 12px; background: rgba(248, 250, 252, 0.85); padding: 10px 12px;">
                        <summary style="cursor: pointer; font-weight: 750; font-size: 13px; color: #334155; list-style: none; display: flex; align-items: center; gap: 8px;">
                            <i class="fas fa-mug-hot" style="color: #0ea5e9;"></i> Tu jornada, receso y almuerzo
                            <i class="fas fa-chevron-down" style="margin-left: auto; font-size: 11px; color: #94a3b8;"></i>
                        </summary>
                        <div style="font-size: 12.5px; color: #475569; line-height: 1.55; margin-top: 8px;">
                            <div><b>Lunes a viernes:</b> ${(() => { const h = horarioPropioApp(); const f = m => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`; return f(h.entrada) + ' a ' + f(h.salida) + (h.especial ? ' (horario especial)' : ''); })()} (8 horas de trabajo).</div>
                            ${reglaAtrasoApp() ? `<div><b>Tolerancia de entrada:</b> ${textoToleranciaApp()}.</div>` : ''}
                            <div><b>Receso:</b> 10:00 a 10:15 (15 min).</div>
                            <div><b>Almuerzo:</b> 30 min · primer turno 12:30 a 13:00 o segundo turno 13:00 a 13:30.</div>
                            <div style="margin-top: 6px;">Receso y almuerzo (45 min) <b>no se cuentan como horas trabajadas</b>, pero solo se descuentan si estabas en la empresa a esa hora: si sales antes del almuerzo, no se te descuenta el almuerzo; si sales antes de las 10:00, tampoco el receso.</div>
                            <div style="margin-top: 6px;"><b>Sábado, domingo y feriados:</b> 07:00 a 15:15, sin receso. Se descuentan <b>30 min de almuerzo, almuerces o no</b>, trabajes las horas que trabajes.</div>
                            <div style="margin-top: 6px;"><b>De 00:00 a 06:00:</b> las horas extra se cuentan al 100 %.</div>
                        </div>
                    </details>
                </div>

                <!-- Pestaña Logros -->
                <div class="glass-card" data-pest="logros">
                    <h5 class="fw-bold mb-3"><i class="fas fa-trophy text-warning"></i> Mis logros</h5>
                    <div class="rs-logros">
                        ${logrosHTML}
                    </div>
                </div>
                
                <!-- Pestaña Historial -->
                <div class="glass-card" data-pest="historial">
                    <h5 class="fw-bold mb-3" style="font-size: clamp(14px, 4.5vw, 16px);"><i class="fas fa-history"></i> Mis marcaciones</h5>
                    <div id="historialAgrupado"></div>
                </div>
            </div>
            `;

    window.TcPestanas.montar(mainContent, 'resumen');
    actualizarHistorialAgrupado();

    ajustarLayout();
}

// ========== HELPER PARA ACCESO SEGURO A DATOS ==========
function getVal(reg, key, idx) {
    if (!reg) return null;
    return (typeof reg === 'object' && key in reg) ? reg[key] : (Array.isArray(reg) ? reg[idx] : null);
}

// Descansos de lunes a viernes desde el 26/09/2026 (mismas reglas que el panel, supervisor_core.js descansoDia):
// receso 10:00–10:15 (15 min) y almuerzo 30 min desde las 12:30; cada uno se descuenta solo si la persona estaba
// en la empresa a esa hora. Ajuste por día del supervisor en configuracion/ajustes_descanso ('NO' / 'SI').
// Devuelve null en sábado, domingo, feriado o días anteriores: ahí sigue la regla de 45 min si trabajó > 4 h.
const DESCANSOS_DESDE_APP = '2026-09-26';
// Sábado, domingo y feriado desde el 26/09/2026: 30 min de almuerzo solo si almorzó en planta (almorzo = true),
// sin importar las horas; «Fuera» no descuenta. Antes del 26/09/2026: 45 min si trabajó más de 4 h (null).
// Desde el 26/10/2026 (pedido 2026-11-25): 30 min siempre, almuerce o no; y de lunes a viernes, lo trabajado
// de 00:00 a 06:00 es extra al 100 % (mismas reglas que supervisor_core.js).
const REGLAS_NOV_DESDE_APP = '2026-10-26';
function minutosMadrugadaApp(fecha, mE, mS) {
    return fecha && fecha >= REGLAS_NOV_DESDE_APP ? Math.max(0, Math.min(mS, 360) - Math.max(mE, 0)) : 0;
}
function descansoDiaApp(fecha, tramos, empId, esFestivo, tope, almorzo) {
    if (!fecha || fecha < DESCANSOS_DESDE_APP) return null;
    if (esFestivo && fecha >= REGLAS_NOV_DESDE_APP) return Math.min(30, tramos.reduce((t, [a, b]) => t + (b - a), 0));
    if (esFestivo) return almorzo ? 30 : 0;
    const aj = ((window._ajustesDescanso || {})[`${String(empId || '').trim()}_${fecha}`] || {}).d || '';
    if (aj === 'NO') return 0;
    if (aj === 'SI') return 45;
    let pausaAlmuerzo = false;
    for (let i = 1; i < tramos.length; i++) {
        const fin = tramos[i - 1][1];
        if (fin >= 690 && fin <= 870 && tramos[i][0] - fin >= 30) pausaAlmuerzo = true;
    }
    const nuevo = [[600, 15, 'receso'], [750, 30, 'almuerzo']].reduce((t, [inicio, min, id]) => {
        if (id === 'almuerzo' && pausaAlmuerzo) return t;
        return tramos.some(([a, b]) => a <= inicio && inicio < b) ? t + min : t;
    }, 0);
    // Nunca más que la regla anterior (45 min si trabajó más de 4 h), salvo ajuste del supervisor
    return typeof tope === 'number' ? Math.min(nuevo, tope) : nuevo;
}

function obtenerMinutos(valor) {
    if (!valor) return null;
    if (typeof valor === 'object') {
        if (typeof valor.toDate === 'function') {
            let d = valor.toDate();
            return !isNaN(d.getTime()) ? d.getHours() * 60 + d.getMinutes() : null;
        }
        if (typeof valor.seconds === 'number') {
            let d = new Date(valor.seconds * 1000);
            return !isNaN(d.getTime()) ? d.getHours() * 60 + d.getMinutes() : null;
        }
        if (typeof valor._seconds === 'number') {
            let d = new Date(valor._seconds * 1000);
            return !isNaN(d.getTime()) ? d.getHours() * 60 + d.getMinutes() : null;
        }
        if (valor instanceof Date) return !isNaN(valor.getTime()) ? valor.getHours() * 60 + valor.getMinutes() : null;
    }
    if (typeof valor === 'number') {
        if (valor > 0 && valor < 1) {
            let s = Math.round(valor * 86400);
            return Math.floor(s / 3600) * 60 + Math.floor((s % 3600) / 60);
        }
        if (valor > 1e11) {
            let d = new Date(valor);
            if (!isNaN(d)) return d.getHours() * 60 + d.getMinutes();
        }
        return null;
    }
    if (typeof valor === 'string') {
        let s = valor.trim();
        if (/^\d{4}-\d{2}-\d{2}T/.test(s) || s.includes('GMT') || s.includes('Z')) {
            let d = new Date(s);
            if (!isNaN(d.getTime())) return d.getHours() * 60 + d.getMinutes();
        }
        let m12 = s.match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?\s*(a\.?\s*m\.?|p\.?\s*m\.?|am|pm)?$/i);
        if (m12) {
            let h = parseInt(m12[1], 10);
            let m = parseInt(m12[2], 10);
            if (m12[3]) {
                const isPm = /p/i.test(m12[3]);
                const isAm = /a/i.test(m12[3]);
                if (isPm && h < 12) h += 12;
                if (isAm && h === 12) h = 0;
            }
            return h * 60 + m;
        }
        let d = new Date(s);
        if (!isNaN(d.getTime())) return d.getHours() * 60 + d.getMinutes();
        let m = s.match(/(\d{1,2}):(\d{2})/);
        if (m) return parseInt(m[1], 10) * 60 + parseInt(m[2], 10);
    }
    return null;
}

/**
 * Parsea una fecha de forma segura soportando múltiples formatos
 * (ISO, D/M/YYYY HH:mm:ss, strings con AM/PM, horas puras HH:mm:ss, etc.)
 */
function parseDateSafe(ts) {
    if (!ts) return null;
    if (ts instanceof Date) return ts;

    // Si es un objeto de Firebase (seconds/nanoseconds)
    if (ts && typeof ts.toDate === 'function') return ts.toDate();
    if (ts && typeof ts.seconds === 'number') return new Date(ts.seconds * 1000);

    let d = new Date(ts);
    if (!isNaN(d.getTime())) return d;

    // Intentar parsear formatos manuales (ej: 14/5/2026 16:20:25 o con p. m.)
    try {
        let s = String(ts).replace(',', '').trim();
        s = s.replace(/p\.\s*m\./i, 'PM').replace(/a\.\s*m\./i, 'AM');

        // Si es solo una hora ej: "07:30:00" o "16:15"
        const timeOnly = s.match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?\s*(AM|PM)?$/i);
        if (timeOnly) {
            let hour = parseInt(timeOnly[1], 10) || 0;
            const min = parseInt(timeOnly[2], 10) || 0;
            const sec = parseInt(timeOnly[3], 10) || 0;
            const isPm = /PM/i.test(timeOnly[4] || '');
            const isAm = /AM/i.test(timeOnly[4] || '');
            if (isPm && hour < 12) hour += 12;
            if (isAm && hour === 12) hour = 0;
            const now = new Date();
            return new Date(now.getFullYear(), now.getMonth(), now.getDate(), hour, min, sec);
        }

        const parts = s.split(' ');
        if (parts.length >= 1) {
            const dateParts = parts[0].split('/');
            if (dateParts.length === 3) {
                const day = parseInt(dateParts[0], 10);
                const month = parseInt(dateParts[1], 10) - 1;
                const year = parseInt(dateParts[2], 10);

                let hour = 0, min = 0, sec = 0;
                if (parts[1]) {
                    const timeParts = parts[1].split(':');
                    hour = parseInt(timeParts[0], 10) || 0;
                    min = parseInt(timeParts[1], 10) || 0;
                    sec = parseInt(timeParts[2], 10) || 0;

                    if (s.toUpperCase().includes('PM')) {
                        if (hour < 12) hour += 12;
                    } else if (s.toUpperCase().includes('AM')) {
                        if (hour === 12) hour = 0;
                    }
                }

                d = new Date(year, month, day, hour, min, sec);
                if (!isNaN(d.getTime())) return d;
            }
        }
    } catch (e) { console.error("Error parseando fecha manual:", ts, e); }

    return null;
}

// Sábado, domingo y feriado no tienen atraso
function esDiaSinAtraso(fecha) {
    const f = window.ReglasJornada.normalizarFechaStr(fecha);
    return !!f && (window.ReglasJornada.esFeriadoODomingo(f) || new Date(f + 'T12:00:00').getDay() === 6);
}

// Minutos que la tolerancia perdonó ese día (0 si llegó a tiempo, si ya es atraso o si no aplica)
function minutosToleradosApp(horaEntrada, fecha) {
    if (!horaEntrada || esDiaSinAtraso(fecha)) return 0;
    if (typeof esEmpleadoPasante === 'function' && esEmpleadoPasante(empleado)) return 0;
    return window.ReglasJornada.minutosEnTolerancia(obtenerMinutos(horaEntrada), horarioPropioApp(fecha).entrada, fecha);
}

function textoToleranciaApp(offset = 0) {
    if (typeof esEmpleadoPasante === 'function' && esEmpleadoPasante(empleado)) return 'Horario flexible';
    return window.ReglasJornada.textoTolerancia(horarioPropioApp().entrada, periodoFiscal(offset).fin);
}

// Regla de atraso del período que se está viendo: hora de entrada, tolerancia y última hora sin atraso
// (null para pasantes: horario flexible). `limite` usa la tolerancia vigente al cierre del período.
function reglaAtrasoApp(offset = 0) {
    if (typeof esEmpleadoPasante === 'function' && esEmpleadoPasante(empleado)) return null;
    const fin = histIso(periodoFiscal(offset).fin), hoy = histIso(new Date());
    const entrada = horarioPropioApp().entrada;
    const min = window.ReglasJornada.toleranciaDe(fin < hoy ? fin : hoy);
    const hm = m => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
    return { min, hm, entradaMin: entrada, entrada: hm(entrada), limite: hm(entrada + min), aVacaciones: fin >= '2026-11-26' };
}

// Días del período en que se marcó después de la hora de entrada pero dentro de la tolerancia
function diasEnToleranciaApp(offset = 0) {
    const p = periodoFiscal(offset), ini = histIso(p.inicio), fin = histIso(p.fin), vistos = {};
    (registrosCompletos || []).forEach(r => {
        if (String(getVal(r, 'tipo', 3) || r[3] || '').toUpperCase() !== 'ENTRADA') return;
        const cruda = getVal(r, 'fecha', 0) || r[0];
        const fecha = cruda && (normalizarFechaYYYYMMDD(cruda) || String(cruda).slice(0, 10));
        if (!fecha || fecha < ini || fecha > fin || fecha in vistos) return;
        vistos[fecha] = minutosToleradosApp(getVal(r, 'hora', 5) || getVal(r, 'timestamp', 2) || r.hora || r.timestamp || r[5] || r[2], fecha) > 0;
    });
    return Object.values(vistos).filter(Boolean).length;
}

// Tarjeta «Cómo se cuenta un atraso» de la pestaña Período
function reglaAtrasoHtml(offset = 0) {
    const g = reglaAtrasoApp(offset);
    if (!g) return '';
    const ejemplo = g.hm(g.entradaMin + g.min + 5);
    const zona = (clase, icono, hora, texto) => `<li class="rs-zona rs-${clase}"><i class="fas ${icono}" aria-hidden="true"></i><b>${hora}</b><span>${texto}</span></li>`;
    return `<section class="rs-regla">
        <h6><i class="fas fa-circle-info" aria-hidden="true"></i> Cómo se cuenta un atraso</h6>
        <ul>
            ${zona('verde', 'fa-check', `Hasta las ${g.entrada}`, 'A tiempo')}
            ${g.min ? zona('ambar', 'fa-hourglass-half', `${g.hm(g.entradaMin + 1)} a ${g.limite}`, `Tolerancia de ${g.min} min: no es atraso`) : ''}
            ${zona('rojo', 'fa-clock', `Desde las ${g.hm(g.entradaMin + g.min + 1)}`, 'Atraso')}
        </ul>
        ${g.min ? `<p>La tolerancia no se resta: pasadas las ${g.limite}, el atraso se cuenta <b>desde las ${g.entrada}</b>. Si marcas a las ${ejemplo}, son ${g.min + 5} min de atraso.</p>` : ''}
        <p>Un atraso sin justificar se descuenta de tu <b>bolsa de 4 horas</b> del período${g.aVacaciones ? '; lo que la bolsa no cubra va a vacaciones (8 h = 1 día) y, sin saldo, al rol' : ''}.</p>
        <p>Sábados, domingos y feriados no cuentan atrasos.</p>
    </section>`;
}

// Calcular minutos de atraso respecto a HORA_INICIO_ESPERADA (desde configuración)
function calcularMinutosAtraso(horaEntrada, fechaEntrada) {
    try {
        if (!horaEntrada) return 0;
        if (typeof esEmpleadoPasante === 'function' && esEmpleadoPasante(empleado)) return 0;
        const mEntrada = obtenerMinutos(horaEntrada);
        if (mEntrada === null) return 0;

        // Hora esperada desde configuración (ej: "07:30")
        const [horaEsp, minEsp] = (HORA_INICIO_ESPERADA || "07:30").split(':').map(x => parseInt(x, 10));
        let horaEsperada = (horaEsp * 60) + (minEsp || 0);
        const hp = horarioPropioApp(fechaEntrada);
        if (hp.especial) horaEsperada = hp.entrada;   // horario propio de la ficha

        if (fechaEntrada && esDiaSinAtraso(fechaEntrada)) return 0;
        return window.ReglasJornada.atrasoNeto(empleado.id, fechaEntrada, mEntrada, horaEsperada);
    } catch (e) {
        return 0;
    }
}

// ========== CALCULAR ESTADÍSTICAS ==========
// Período del resumen: 0 = actual, -1 = anterior (selector de la pestaña Resumen)
let periodoResumenOffset = 0;

// Período fiscal (26 al 25) desplazado 'offset' meses desde el actual
function periodoFiscal(offset = 0) {
    const hoy = new Date();
    const base = hoy.getMonth() + (hoy.getDate() >= 26 ? 0 : -1) + offset;
    return { inicio: new Date(hoy.getFullYear(), base, 26), fin: new Date(hoy.getFullYear(), base + 1, 25) };
}

window.cambiarPeriodoResumen = function (offset) {
    periodoResumenOffset = offset;
    renderHistoryPage();
};

// Día trabajado: con marcación o trabajo en campo. Vacaciones, permisos y faltas justificadas no cuentan
// (mismo criterio que el panel). Lo usan «Período», «Logros» e «Historial» de Mi resumen.
const TIPOS_DIA_TRABAJADO = ['ENTRADA', 'SALIDA', 'RETORNO_CAMPO', 'SALIDA_CAMPO', 'TRABAJO_DE_CAMPO', 'CAMPO'];
function esDiaTrabajadoApp(regs) {
    return (regs || []).some(r => TIPOS_DIA_TRABAJADO.includes(String(getVal(r, 'tipo', 3) || r.tipo || r[3] || '').toUpperCase()));
}

// Horas netas de un día: tramos entrada–salida (con reingresos y campo) menos receso y almuerzo.
// Único cálculo para «Período» y «Historial», para que las dos pestañas den la misma cifra.
function netoDiaApp(fechaKey, registrosDia) {
    const dow = new Date(fechaKey + 'T12:00:00').getDay();
    const esFestivo = dow === 0 || dow === 6 || esFeriado(fechaKey);
    // Orden por la hora real de cada marca (la entrada del día y la salida archivada guardan la fecha en formatos distintos)
    const orden = [...registrosDia].sort((a, b) => window.compararRegistros ? window.compararRegistros(a, b)
        : String(getVal(a, 'hora', 5) || a.hora || a[5]).localeCompare(String(getVal(b, 'hora', 5) || b.hora || b[5])));
    const periodos = [];
    let pendiente = null;
    orden.forEach(r => {
        const tipo = String(getVal(r, 'tipo', 3) || r.tipo || r[3]).toUpperCase();
        if (tipo === 'ENTRADA' || tipo === 'RETORNO_CAMPO') pendiente = r;
        else if (tipo === 'SALIDA' || tipo === 'SALIDA_CAMPO') {
            periodos.push({ entrada: pendiente, salida: r });
            pendiente = null;
        }
    });
    if (pendiente) periodos.push({ entrada: pendiente, salida: null });

    const minutosDe = r => obtenerMinutos(getVal(r, 'hora', 5) || getVal(r, 'timestamp', 2) || r.hora || r.timestamp || r[5]);
    const tramos = [];
    let neto = 0;
    periodos.forEach(p => {
        if (!p.entrada || !p.salida) return;
        const mE = minutosDe(p.entrada), mS = minutosDe(p.salida);
        if (mE === null || mS === null || mS <= mE) return;
        neto += mS - mE;
        tramos.push([mE, mS]);
    });
    const almorzoPlanta = registrosDia.some(r => ['SI', 'PLANTA', 'EXTRA'].includes(String(getVal(r, 'almuerzo', 4) || r.almuerzo || '').trim().toUpperCase()));
    const descanso = descansoDiaApp(fechaKey, tramos, empleado && empleado.id, esFestivo, neto > 240 ? 45 : 0, almorzoPlanta);
    if (descanso !== null) neto -= descanso;   // receso y almuerzo según estuvo presente (mismas reglas que el panel)
    else if (neto > 240) neto -= 45;           // sábado, domingo, feriado y días anteriores al 26/09/2026
    return { periodos, tramos, neto: Math.max(0, neto), almorzoPlanta };
}

function calcularEstadisticas(offset = 0) {
    // Obtener periodo fiscal (26 al 25): el actual o, con offset -1, el anterior
    const { inicio: inicioPeriodo, fin: finPeriodo } = periodoFiscal(offset);

    function formatearFechaLocal(d) {
        let y = d.getFullYear();
        let m = String(d.getMonth() + 1).padStart(2, '0');
        let day = String(d.getDate()).padStart(2, '0');
        return `${y}-${m}-${day}`;
    }

    function normalizarFechaYYYYMMDD(fVal) {
        if (!fVal) return '';
        if (typeof fVal === 'string') {
            let s = fVal.trim();
            if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
            let mIso = s.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/);
            if (mIso) {
                return `${mIso[1]}-${mIso[2].padStart(2, '0')}-${mIso[3].padStart(2, '0')}`;
            }
            let mDmy = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})/);
            if (mDmy) {
                return `${mDmy[3]}-${mDmy[2].padStart(2, '0')}-${mDmy[1].padStart(2, '0')}`;
            }
        }
        let d = (fVal instanceof Date) ? fVal : new Date(fVal);
        if (!isNaN(d.getTime())) {
            return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
        }
        return '';
    }

    const iniStr = formatearFechaLocal(inicioPeriodo);
    const finStr = formatearFechaLocal(finPeriodo);

    // Filtrar registros por el periodo actual con normalización segura de fechas
    const registrosFiltrados = registrosCompletos.filter(r => {
        const fVal = getVal(r, 'fecha', 0) || r[0];
        const fNorm = normalizarFechaYYYYMMDD(fVal);
        return fNorm && fNorm >= iniStr && fNorm <= finStr;
    });

    if (!registrosFiltrados || registrosFiltrados.length === 0) {
        return {
            diasTrabajados: 0,
            atrasos: 0,
            almuerzos: 0,
            salidas_tempranas: 0,
            horas_extras_50: '0h 0m',
            horas_extras_100: '0h 0m',
            horas_campo: '0h 0m',
            minutosAtrasoTotal: 0,
            minutosExtras50: 0,
            minutosExtras100: 0,
            minutosCampo: 0,
            horas_trabajadas: '0h 0m',
            minutosPermisoPersonal: 0,
            minutosPermisoMedico: 0,
            vacacionesEnPeriodo: 0
        };
    }

    // Agrupar por día para cálculos más precisos
    const grupos = {};
    registrosFiltrados.forEach(reg => {
        const fVal = getVal(reg, 'fecha', 0) || reg[0];
        const fNorm = normalizarFechaYYYYMMDD(fVal);
        if (fNorm) {
            if (!grupos[fNorm]) {
                grupos[fNorm] = [];
            }
            grupos[fNorm].push(reg);
        }
    });

    // Días trabajados (contar días únicos)
    const diasTrabajados = Object.values(grupos).filter(esDiaTrabajadoApp).length;

    let totalExtras50 = 0;
    let totalExtras100 = 0;
    let totalHorasCampo = 0;
    let totalNetWorked = 0;
    let minutosPermisoPersonal = 0;
    let minutosPermisoMedico = 0;
    let minutosTiempoJustificado = 0;

    let horasExtra50 = 0;
    let horasExtra100 = 0;
    let horasCampoNormales = 0;
    let horasCampo50 = 0;
    let horasCampo100 = 0;

    let atrasos = 0;
    let minutosAtrasoTotal = 0;
    let almuerzos = 0;
    let salidas_tempranas = 0;

    // Aligned references from supervisor (strictly 450 = 7:30 and 975 = 16:15)
    const H_INI_REF = 450;
    const H_FIN_REF = 975;

    function esFeriadoODomingo(fechaStr) {
        if (!fechaStr) return false;
        const d = new Date(fechaStr + 'T12:00:00');
        if (d.getDay() === 0) return true;
        return esFeriado(fechaStr);
    }



    Object.entries(grupos).forEach(([fechaKey, registrosDia]) => {
        const entrada = registrosDia.find(r => (getVal(r, 'tipo', 3) || r[3]) === 'ENTRADA');
        const salida = registrosDia.find(r => (getVal(r, 'tipo', 3) || r[3]) === 'SALIDA');
        const esFestivo = esFeriadoODomingo(fechaKey) || (new Date(fechaKey + 'T12:00:00').getDay() === 6);

        // Calcular atraso automáticamente basado en hora local real (nunca usar timestamp por desfase UTC)
        if (entrada) {
            const horaEntrada = getVal(entrada, 'hora', 5) || getVal(entrada, 'timestamp', 2) || entrada.hora || entrada.timestamp || entrada[5];
            const mEntrada = obtenerMinutos(horaEntrada);
            if (mEntrada !== null) {
                const refEntrada = esFestivo ? 420 : horarioPropioApp(fechaKey).entrada;
                const esPasanteLocal = (typeof esEmpleadoPasante === 'function') && esEmpleadoPasante(empleado);
                const netoDia = window.ReglasJornada.atrasoNeto(empleado.id, fechaKey, mEntrada, refEntrada);
                if (netoDia > 0 && !esPasanteLocal && !esFestivo) { // fin de semana y feriado: sin atraso
                    atrasos++;
                    minutosAtrasoTotal += netoDia;
                }
            }
        }

        // Contar almuerzos por día (si hay entrada con almuerzo=SI o PLANTA)
        if (entrada && ((getVal(entrada, 'almuerzo', 4) || entrada[4]) === 'SI' || (getVal(entrada, 'almuerzo', 4) || entrada[4]) === 'PLANTA')) {
            almuerzos++;
        }

        // Contar salidas tempranas por día
        if (registrosDia.some(r => {
            const val = getVal(r, 'tipo_salida', 21) || r[21];
            return val && val.toString().includes('SALIDA_TEMPRANA');
        })) {
            salidas_tempranas++;
        }

        // Procesar periodos del día para horas de trabajo
        const { periodos: periodosDia, neto: netWorked, almorzoPlanta } = netoDiaApp(fechaKey, registrosDia);

        // Autorización de horas extras (mismas reglas que el panel de supervisor):
        // automática solo con la propiedad extras_auto de la ficha (por defecto TALLER y BODEGA) y trabajo de campo; el resto, solo si un supervisor
        // la autorizó ("SISTEMA (>45 MIN)" no cuenta para otras áreas)
        const autorizaDe = r => String(getVal(r, 'autoriza', 13) || r.autoriza || '').trim().toUpperCase();
        const esTallerEmp = window.extrasAutoFicha(empleado);
        // Lo que autoriza un coordinador desde la pestaña Extras (su nombre) solo vale para TALLER;
        // el supervisor autoriza desde el panel ("SUPERVISOR: nombre", o sin nombre en registros antiguos)
        let autorizado = registrosDia.some(r => autorizaDe(r).includes('(CAMPO)'))
            || registrosDia.some(r => (getVal(r, 'horasExtra', 12) === 'SI' || r.horasExtra === 'SI') && (autorizaDe(r) === '' || autorizaDe(r).startsWith('SUPERVISOR:')))
            || esTallerEmp;

        let extraMins50Acum = 0;
        let campo50Dia = 0, extra100Dia = 0, campo100Dia = 0, madrugadaDia = 0;

        periodosDia.forEach(p => {
            if (!p.entrada || !p.salida) return;
            let valE = getVal(p.entrada, 'hora', 5) || getVal(p.entrada, 'timestamp', 2) || p.entrada.hora || p.entrada.timestamp || p.entrada[5];
            let valS = getVal(p.salida, 'hora', 5) || getVal(p.salida, 'timestamp', 2) || p.salida.hora || p.salida.timestamp || p.salida[5];
            let mE = obtenerMinutos(valE);
            let mS = obtenerMinutos(valS);
            // Salida completada por el sistema: las extras esperan la autorización del supervisor (mismas reglas que el panel)
            const dispS = String(getVal(p.salida, 'dispositivo', 8) || p.salida.dispositivo || '').trim().toUpperCase();
            const razS = String(p.salida.razon_salida || p.salida.razon_justificac || '').toLowerCase();
            const supConfirmo = registrosDia.some(r => autorizaDe(r).startsWith('SUPERVISOR:'));
            if (mS !== null && (dispS === 'AUTO_COMPLETAR' || razS.includes('no registr')) && !supConfirmo) {
                if (esFestivo) return;
                mS = Math.min(mS, horarioPropioApp(fechaKey).salida);
            }
            if (mE === null || mS === null || mS <= mE) return;
            let duracion = mS - mE;

            const modoEntrada = getVal(p.entrada, 'modo', 10) || p.entrada[10];
            const modoSalida = getVal(p.salida, 'modo', 10) || p.salida[10];
            let enCampo = modoEntrada === 'CAMPO' || modoSalida === 'CAMPO';

            if (esFestivo) {
                if (enCampo) {
                    if (autorizado) campo100Dia += duracion;
                } else {
                    if (autorizado) extra100Dia += duracion;
                }
            } else {
                const hpDia = horarioPropioApp(fechaKey);
                let H_INI = hpDia.entrada, H_FIN = hpDia.salida;
                const noche = minutosMadrugadaApp(fechaKey, mE, mS); // 00:00–06:00: al 100 %
                if (enCampo) {
                    campo100Dia += noche;
                    madrugadaDia += noche;
                    if (mS <= H_INI || mE >= H_FIN) {
                        campo50Dia += duracion - noche;
                    } else {
                        let mNormal = Math.min(mS, H_FIN) - Math.max(mE, H_INI);
                        let mExtra = duracion - mNormal - noche;
                        horasCampoNormales += mNormal;
                        campo50Dia += mExtra;
                    }
                } else {
                    if (autorizado) { extra100Dia += noche; madrugadaDia += noche; }
                    if (autorizado && mS > H_FIN) {
                        extraMins50Acum += (mS - Math.max(mE, H_FIN));
                    }
                }
            }
        });

        if (esFestivo) {
            // Sábado, domingo y feriado: todo al 100 %, menos el almuerzo (mismas reglas que el panel):
            // desde el 26/10/2026, 30 min siempre; del 26/09 al 25/10, si almorzó en planta; antes, 45 min si trabajó más de 4 h
            if (fechaKey >= DESCANSOS_DESDE_APP) {
                const alm = fechaKey >= REGLAS_NOV_DESDE_APP || almorzoPlanta ? 30 : 0, deEmpresa = Math.min(extra100Dia, alm);
                extra100Dia -= deEmpresa;
                campo100Dia = Math.max(0, campo100Dia - (alm - deEmpresa));
            } else if (extra100Dia + campo100Dia > 240) {
                if (extra100Dia >= 45) extra100Dia -= 45;
                else campo100Dia = Math.max(0, campo100Dia - 45);
            }
        } else {
            // 50 %: solo si el día supera 45 min; oficina con tope de 120, campo sin tope
            if (extraMins50Acum + campo50Dia + madrugadaDia > 45) {
                horasExtra50 += Math.min(extraMins50Acum, 120);
                horasCampo50 += campo50Dia;
            }
        }
        horasExtra100 += extra100Dia;
        horasCampo100 += campo100Dia;

        // Acumular tiempo trabajado
        totalNetWorked += netWorked;

        // Acumular permisos
        registrosDia.forEach(r => {
            const pers = Number(getVal(r, 'permiso_personal_mins', 22) || r[22] || 0);
            const med = Number(getVal(r, 'permiso_medico_mins', 23) || r[23] || 0);
            const just = Number(getVal(r, 'tiempo_justificado_mins', 24) || r[24] || 0);
            minutosPermisoPersonal += pers;
            minutosPermisoMedico += med;
            minutosTiempoJustificado += just;
        });
    });

    const vacacionesEnPeriodo = (vacacionesCompletas || []).filter(v => {
        const fNorm = normalizarFechaYYYYMMDD(v.fecha || v.fecha_inicio || v[0] || v);
        return fNorm && fNorm >= iniStr && fNorm <= finStr;
    }).length;

    totalExtras50 = horasExtra50 + horasCampo50;
    totalExtras100 = horasExtra100 + horasCampo100;
    totalHorasCampo = horasCampoNormales + horasCampo50 + horasCampo100;

    const formatMins = (mins) => {
        const h = Math.floor(mins / 60);
        const m = Math.floor(mins % 60);
        return `${h}h ${m}m`;
    };

    return {
        diasTrabajados: diasTrabajados,
        atrasos: atrasos,
        almuerzos: almuerzos,
        salidas_tempranas: salidas_tempranas,
        horas_extras_50: formatMins(totalExtras50),
        horas_extras_100: formatMins(totalExtras100),
        horas_campo: formatMins(totalHorasCampo),
        minutosAtrasoTotal: minutosAtrasoTotal,
        minutosExtras50: totalExtras50,
        minutosExtras100: totalExtras100,
        minutosCampo: totalHorasCampo,
        horas_trabajadas: formatMins(totalNetWorked),
        minutosPermisoPersonal: minutosPermisoPersonal,
        minutosPermisoMedico: minutosPermisoMedico,
        minutosTiempoJustificado: minutosTiempoJustificado,
        vacacionesEnPeriodo: vacacionesEnPeriodo
    };
}

function generarInsigniasHTMLCompacto(stats) {
    if (!stats) return '';
    const formatMins = (mins) => {
        const h = Math.floor(mins / 60);
        const m = Math.floor(mins % 60);
        return `${h}h ${m}m`;
    };
    let html = '';

    // 1. Asistencia
    let asisIcon = '🥉';
    let asisTitle = 'Sin Asistencia';
    let asisBg = 'linear-gradient(135deg, #f1f5f9, #e2e8f0)';
    let asisBorder = 'rgba(203, 213, 225, 0.4)';
    let asisDesc = 'Aún no registras días de asistencia en este período fiscal.';
    if (stats.diasTrabajados >= 15) {
        asisIcon = '🏆';
        asisTitle = `Asistencia de Platino: ${stats.diasTrabajados} días`;
        asisBg = 'linear-gradient(135deg, #e2e8f0, #cbd5e1)';
        asisBorder = '#94a3b8';
        asisDesc = `Has completado ${stats.diasTrabajados} días de asistencia en la empresa. ¡Rendimiento excepcional de nivel Platino!`;
    } else if (stats.diasTrabajados >= 8) {
        asisIcon = '🥇';
        asisTitle = `Asistencia de Oro: ${stats.diasTrabajados} días`;
        asisBg = 'linear-gradient(135deg, #fef3c7, #fde68a)';
        asisBorder = '#fbbf24';
        asisDesc = `Has completado ${stats.diasTrabajados} días de asistencia. ¡Excelente constancia de nivel Oro!`;
    } else if (stats.diasTrabajados >= 1) {
        asisIcon = '🥈';
        asisTitle = `Asistencia de Plata: ${stats.diasTrabajados} días`;
        asisBg = 'linear-gradient(135deg, #ffedd5, #fed7aa)';
        asisBorder = '#fb923c';
        asisDesc = `Has completado ${stats.diasTrabajados} días de asistencia. Nivel Plata, sigue manteniendo la constancia de tus registros.`;
    }

    html += `
                <div class="compact-badge" title="${asisTitle}" onclick="mostrarDetalleInsignia('${asisTitle.replace(/'/g, "\\'")}', '${asisDesc.replace(/'/g, "\\'")}', '${asisIcon}', '${asisBg}', '${asisBorder}')" style="background: ${asisBg}; border: 2.5px solid ${asisBorder}; width: 38px; height: 38px; border-radius: 50%; display: flex; align-items: center; justify-content: center; font-size: 20px; box-shadow: 0 4px 6px rgba(0,0,0,0.08); transition: transform 0.2s, box-shadow 0.2s; cursor: pointer;" onmouseover="this.style.transform='scale(1.15)'; this.style.boxShadow='0 6px 12px rgba(0,0,0,0.15)';" onmouseout="this.style.transform='scale(1)'; this.style.boxShadow='0 4px 6px rgba(0,0,0,0.08)';">
                    ${asisIcon}
                </div>
            `;

    // 2. Puntualidad
    const esPasanteEmpDet = (typeof esEmpleadoPasante === 'function') && esEmpleadoPasante(empleado);
    const puntualidadPct = esPasanteEmpDet ? 100 : (stats.diasTrabajados > 0 ? Math.max(0, Math.round(((stats.diasTrabajados - stats.atrasos) / stats.diasTrabajados) * 100)) : 100);
    let puntIcon = '⏱️';
    let puntTitle = 'Puntualidad por Evaluar';
    let puntBg = 'linear-gradient(135deg, #f1f5f9, #e2e8f0)';
    let puntBorder = 'rgba(203, 213, 225, 0.4)';
    let puntDesc = 'Aún no hay suficientes días laborados en este período fiscal para evaluar tu puntualidad de entrada.';
    if (esPasanteEmpDet) {
        puntIcon = '🎓';
        puntTitle = 'Horario Flexible (Pasante)';
        puntBg = 'linear-gradient(135deg, #f5f3ff, #ede9fe)';
        puntBorder = '#a78bfa';
        puntDesc = 'Modalidad de pasantía con horario flexible. Recuerda registrar siempre tu entrada y tu salida.';
    } else if (stats.diasTrabajados > 0) {
        if (puntualidadPct === 100) {
            puntIcon = '🌟';
            puntTitle = 'Puntualidad Impecable (100%)';
            puntBg = 'linear-gradient(135deg, #ecfdf5, #a7f3d0)';
            puntBorder = '#34d399';
            puntDesc = '¡Espectacular! Tienes una puntualidad perfecta. No registras ningún atraso en este período de trabajo.';
        } else if (puntualidadPct >= 90) {
            puntIcon = '🎖️';
            puntTitle = `Puntualidad de Élite (${puntualidadPct}%)`;
            puntBg = 'linear-gradient(135deg, #ecfdf5, #d1fae5)';
            puntBorder = '#6ee7b7';
            puntDesc = `Excelente puntualidad del ${puntualidadPct}% en tus registros. Sigue manteniendo esta gran disciplina de entrada.`;
        } else if (puntualidadPct >= 75) {
            puntIcon = '👍';
            puntTitle = `Buen Ritmo de Entrada (${puntualidadPct}%)`;
            puntBg = 'linear-gradient(135deg, #eff6ff, #dbeafe)';
            puntBorder = '#60a5fa';
            puntDesc = `Buen ritmo de entrada. Mantienes una puntualidad del ${puntualidadPct}% en este período. ¡Sigue así!`;
        } else {
            puntIcon = '⚠️';
            puntTitle = `Puntualidad por Mejorar (${puntualidadPct}% - ${stats.atrasos} atrasos)`;
            puntBg = 'linear-gradient(135deg, #fff5f5, #fed7d7)';
            puntBorder = '#f87171';
            puntDesc = `Puntualidad por mejorar del ${puntualidadPct}% con ${stats.atrasos} atraso(s). ¡Llegar a tiempo es clave para tu récord!`;
        }
    }

    html += `
                <div class="compact-badge" title="${puntTitle}" onclick="mostrarDetalleInsignia('${puntTitle.replace(/'/g, "\\'")}', '${puntDesc.replace(/'/g, "\\'")}', '${puntIcon}', '${puntBg}', '${puntBorder}')" style="background: ${puntBg}; border: 2.5px solid ${puntBorder}; width: 38px; height: 38px; border-radius: 50%; display: flex; align-items: center; justify-content: center; font-size: 20px; box-shadow: 0 4px 6px rgba(0,0,0,0.08); transition: transform 0.2s, box-shadow 0.2s; cursor: pointer;" onmouseover="this.style.transform='scale(1.15)'; this.style.boxShadow='0 6px 12px rgba(0,0,0,0.15)';" onmouseout="this.style.transform='scale(1)'; this.style.boxShadow='0 4px 6px rgba(0,0,0,0.08)';">
                    ${puntIcon}
                </div>
            `;

    // 3. Almuerzo
    let almIcon = '🍽️';
    let almTitle = 'Sin almuerzos en planta';
    let almBg = 'linear-gradient(135deg, #f1f5f9, #e2e8f0)';
    let almBorder = 'rgba(203, 213, 225, 0.4)';
    let almDesc = 'Aún no has registrado almuerzos dentro de la empresa en este período de trabajo.';
    if (stats.almuerzos >= 15) {
        almIcon = '👑';
        almTitle = `Almuerzo Platinum: ${stats.almuerzos} en planta`;
        almBg = 'linear-gradient(135deg, #f0fdf4, #bbf7d0)';
        almBorder = '#4ade80';
        almDesc = `Has registrado ${stats.almuerzos} almuerzos en planta. ¡Excelente constancia Platinum de permanencia y bienestar!`;
    } else if (stats.almuerzos >= 8) {
        almIcon = '🥗';
        almTitle = `Almuerzo de Oro: ${stats.almuerzos} en planta`;
        almBg = 'linear-gradient(135deg, #f0fdf4, #dcfce7)';
        almBorder = '#86efac';
        almDesc = `Has registrado ${stats.almuerzos} almuerzos en planta. ¡Buen nivel Oro de alimentación dentro de la empresa!`;
    } else if (stats.almuerzos >= 1) {
        almIcon = '🥪';
        almTitle = `Almuerzo de Plata: ${stats.almuerzos} en planta`;
        almBg = 'linear-gradient(135deg, #fdf8f6, #fee2e2)';
        almBorder = '#fca5a5';
        almDesc = `Has registrado ${stats.almuerzos} almuerzos en planta. Nivel Plata, sigue participando del almuerzo en comedor.`;
    }

    html += `
                <div class="compact-badge" title="${almTitle}" onclick="mostrarDetalleInsignia('${almTitle.replace(/'/g, "\\'")}', '${almDesc.replace(/'/g, "\\'")}', '${almIcon}', '${almBg}', '${almBorder}')" style="background: ${almBg}; border: 2.5px solid ${almBorder}; width: 38px; height: 38px; border-radius: 50%; display: flex; align-items: center; justify-content: center; font-size: 20px; box-shadow: 0 4px 6px rgba(0,0,0,0.08); transition: transform 0.2s, box-shadow 0.2s; cursor: pointer;" onmouseover="this.style.transform='scale(1.15)'; this.style.boxShadow='0 6px 12px rgba(0,0,0,0.15)';" onmouseout="this.style.transform='scale(1)'; this.style.boxShadow='0 4px 6px rgba(0,0,0,0.08)';">
                    ${almIcon}
                </div>
            `;

    // 4. Labores de Campo
    if (stats.minutosCampo > 0) {
        const campoMinsStr = formatMins(stats.minutosCampo);
        const campoTitle = `Héroe de Campo`;
        const campoDesc = `Has acumulado un total de ${campoMinsStr} laborando fuera de la oficina en labores de campo. ¡Felicitaciones por tu gran dedicación en exteriores!`;
        const campoIcon = '🏗️';
        const campoBg = 'linear-gradient(135deg, #f0f9ff, #e0f2fe)';
        const campoBorder = '#38bdf8';
        html += `
                    <div class="compact-badge" title="Héroe de Campo: ${campoMinsStr} laboradas" onclick="mostrarDetalleInsignia('${campoTitle}', '${campoDesc.replace(/'/g, "\\'")}', '${campoIcon}', '${campoBg}', '${campoBorder}')" style="background: linear-gradient(135deg, #f0f9ff, #e0f2fe); border: 2.5px solid #38bdf8; width: 38px; height: 38px; border-radius: 50%; display: flex; align-items: center; justify-content: center; font-size: 20px; box-shadow: 0 4px 6px rgba(0,0,0,0.08); transition: transform 0.2s, box-shadow 0.2s; cursor: pointer;" onmouseover="this.style.transform='scale(1.15)'; this.style.boxShadow='0 6px 12px rgba(0,0,0,0.15)';" onmouseout="this.style.transform='scale(1)'; this.style.boxShadow='0 4px 6px rgba(0,0,0,0.08)';">
                        🏗️
                    </div>
                `;
    }

    return html;
}

// ¿El día tiene una entrada o salida real?
function tieneMarcaApp(regs) {
    return regs.some(r => ['ENTRADA', 'SALIDA'].includes(String(getVal(r, 'tipo', 3) || r[3]).toUpperCase()));
}

// ---------------------------------------------------------------- Historial (Mi resumen)
// Una fila por día que se lee sola: horas con su nombre, total trabajado y etiquetas solo cuando hay algo que contar.
const HIST_TIPOS = {
    VACACIONES: 'Vacaciones', VACACION: 'Vacaciones', PERMISO_PERSONAL: 'Permiso personal', PERMISO_MEDICO: 'Permiso médico',
    CALAMIDAD: 'Calamidad doméstica', PERMISO: 'Permiso', FALTA_JUSTIFICADA: 'Falta justificada', FALTA: 'Falta',
    FALTA_INJUSTIFICADA: 'Falta injustificada', INASISTENCIA: 'Falta', TRABAJO_DE_CAMPO: 'Trabajo en campo', CAMPO: 'Trabajo en campo'
};
const HIST_MOTIVOS = {
    permiso_medico: 'Permiso médico', permiso_personal: 'Permiso personal', salida_justificada: 'Otro motivo',
    entrada_justificada: 'Entrada justificada', salida_campo: 'Salida a campo', regreso_campo: 'Regreso de campo',
    cumpleanos: 'Cumpleaños', salida_pasante: 'Salida de pasante'
};
const histTipo = r => String(getVal(r, 'tipo', 3) || r.tipo || r[3] || '').toUpperCase();
const histFechaLocal = f => new Date(String(f).slice(0, 10) + 'T12:00:00');
const histIso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const histDur = m => { const h = Math.floor(m / 60), r = Math.round(m % 60); return h ? (r ? `${h} h ${r} min` : `${h} h`) : `${r} min`; };
const histPlural = (n, uno, varios) => `${n} ${n === 1 ? uno : varios}`;
function histHora(r) {
    if (!r) return '';
    const m = obtenerMinutos(getVal(r, 'hora', 5) || getVal(r, 'timestamp', 2) || r.hora || r.timestamp || r[5] || r[2]);
    return m === null ? '' : `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(Math.floor(m % 60)).padStart(2, '0')}`;
}
function histMotivo(v) {
    const t = String(v || '').trim();
    if (!t) return '';
    if (HIST_MOTIVOS[t.toLowerCase()]) return HIST_MOTIVOS[t.toLowerCase()];
    if (!/^[A-Za-z]+(_[A-Za-z]+)+$/.test(t)) return t;
    const s = t.replace(/_/g, ' ').toLowerCase();
    return s.charAt(0).toUpperCase() + s.slice(1);
}

// Todo lo que se muestra de un día
function resumenDiaHistorial(fecha, regs) {
    const f = histFechaLocal(fecha);
    const festivo = f.getDay() === 0 || f.getDay() === 6 || esFeriado(String(fecha).slice(0, 10));
    const esHoy = String(fecha).slice(0, 10) === histIso(new Date());
    const neto = netoDiaApp(fecha, regs);
    const marca = tieneMarcaApp(regs) || neto.periodos.length > 0;
    const ausencia = regs.map(histTipo).find(t => HIST_TIPOS[t]);
    const entrada = regs.find(r => histTipo(r) === 'ENTRADA');
    const horaEntrada = entrada ? (getVal(entrada, 'hora', 5) || getVal(entrada, 'timestamp', 2) || entrada.hora || entrada.timestamp || entrada[5] || entrada[2]) : '';
    const atraso = entrada && !festivo ? calcularMinutosAtraso(horaEntrada, fecha) : 0;
    const tolerado = entrada && !festivo && !atraso ? minutosToleradosApp(horaEntrada, fecha) : 0;
    const tramos = neto.periodos.map(p => ({ e: histHora(p.entrada), s: histHora(p.salida) }));
    const sinSalida = tramos.some(t => t.e && !t.s);
    const sinEntrada = tramos.some(t => !t.e && t.s);

    const etiquetas = [], notas = [];
    const poner = (lista, texto, clase, icono) => { if (texto && !lista.some(x => x.texto === texto)) lista.push({ texto, clase, icono }); };
    if (atraso) poner(etiquetas, `Atraso ${histDur(atraso)}`, 'mal', 'fa-clock');
    if (tolerado) poner(etiquetas, `${histDur(tolerado)} dentro de la tolerancia`, 'bien', 'fa-check');
    // Si pasó la tolerancia, el atraso se cuenta completo desde la hora de entrada: se le explica en palabras simples
    if (atraso) {
        const tol = window.ReglasJornada.toleranciaDe(String(fecha).slice(0, 10));
        if (tol > 0) {
            const ent = horarioPropioApp(fecha).entrada, hm = m => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
            poner(notas, `Pasaste los ${tol} min de tolerancia (hasta las ${hm(ent + tol)}). Por eso el atraso se cuenta completo desde las ${hm(ent)}, no solo lo que pasó de las ${hm(ent + tol)}.`);
        }
    }
    if (sinSalida && !esHoy) poner(etiquetas, 'Sin salida marcada', 'ojo', 'fa-triangle-exclamation');
    if (sinEntrada) poner(etiquetas, 'Sin entrada marcada', 'ojo', 'fa-triangle-exclamation');
    if (regs.some(r => String(getVal(r, 'tipo_salida', 18) || r[18] || '').includes('SALIDA_TEMPRANA'))) poner(etiquetas, 'Salida anticipada', 'ojo', 'fa-person-walking-arrow-right');

    const conMinutos = {};
    regs.forEach(r => {
        [['permiso_personal_mins', 22, 'PERMISO_PERSONAL', 'Permiso personal'], ['permiso_medico_mins', 23, 'PERMISO_MEDICO', 'Permiso médico'],
        ['tiempo_justificado_mins', 24, 'JUSTIFICADO', 'Tiempo justificado']].forEach(([campo, col, tipo, nombre]) => {
            const m = Number(getVal(r, campo, col) || r[col] || 0);
            if (m > 0) conMinutos[tipo] = { nombre, m: (conMinutos[tipo] ? conMinutos[tipo].m : 0) + m };
        });
    });
    Object.values(conMinutos).forEach(x => poner(etiquetas, `${x.nombre} ${histDur(x.m)}`, 'info', 'fa-file-signature'));
    // El permiso del día, una sola vez (si ya salió con sus minutos o es el título del día, no se repite)
    if (marca && ausencia && !conMinutos[ausencia]) poner(etiquetas, HIST_TIPOS[ausencia], 'info', 'fa-file-signature');
    if (regs.some(r => ['SALIDA_CAMPO', 'RETORNO_CAMPO'].includes(histTipo(r)) || String(getVal(r, 'modo', 10) || r[10] || '') === 'CAMPO')) poner(etiquetas, 'En campo', 'campo', 'fa-helmet-safety');

    const almuerzo = regs.map(r => String(getVal(r, 'almuerzo', 4) || r.almuerzo || '').toUpperCase()).find(v => v);
    if (marca && ['SI', 'PLANTA', 'EXTRA'].includes(almuerzo)) poner(etiquetas, 'Almorzó en planta', 'gris', 'fa-utensils');
    else if (marca && ['NO', 'FUERA'].includes(almuerzo)) poner(etiquetas, 'Almorzó fuera', 'gris', 'fa-house');

    regs.forEach(r => {
        const tarde = histMotivo(getVal(r, 'razon_entrada_tardia', 16) || r[16]);
        const salida = histMotivo(getVal(r, 'razon_salida', 14) || r[14]);
        const permiso = histMotivo(getVal(r, 'razon_permiso', 19) || r[19]);
        const ausente = histMotivo(getVal(r, 'razon_ausencia', 21) || r[21]);
        const yaDicho = t => !t || etiquetas.some(x => x.texto === t) || t === HIST_TIPOS[ausencia] || t === 'Vacación';
        if (!yaDicho(tarde)) poner(notas, `${atraso ? 'Motivo del atraso' : 'Motivo de la entrada'}: ${tarde}`);
        if (!yaDicho(salida)) poner(notas, `Motivo de la salida: ${salida}`);
        [permiso, ausente].forEach(t => { if (!yaDicho(t) && t !== salida && t !== tarde) poner(notas, `Motivo: ${t}`); });
    });

    let estado = 'bien';
    if (!marca) estado = ausencia === 'VACACIONES' || ausencia === 'VACACION' ? 'vac' : 'ojo';
    else if (atraso) estado = 'mal';
    else if ((sinSalida && !esHoy) || sinEntrada) estado = 'ojo';

    const titulo = marca ? '' : (HIST_TIPOS[ausencia] || (regs.some(r => histTipo(r) === 'SOLO_ALMUERZO') ? 'Solo registro de almuerzo' : 'Sin marcación'));
    const total = neto.tramos.length ? histDur(neto.neto) : (marca && esHoy ? 'En curso' : '');
    const vacacion = ausencia === 'VACACIONES' || ausencia === 'VACACION';
    const icono = vacacion ? 'fa-umbrella-beach' : ausencia === 'PERMISO_MEDICO' ? 'fa-notes-medical'
        : ausencia && ausencia.includes('CAMPO') ? 'fa-helmet-safety' : ausencia ? 'fa-file-signature' : 'fa-circle-question';
    return { f, esHoy, marca, tramos, total, titulo, estado, etiquetas, notas, atraso, icono, trabajado: esDiaTrabajadoApp(regs),
        neto: neto.neto, esAusencia: !marca && !!ausencia,
        sinMarcar: (sinSalida && !esHoy) || sinEntrada, conPermiso: !!ausencia || Object.keys(conMinutos).length > 0 };
}

function histDiaHtml(d) {
    const horas = d.tramos.map(t => `<span class="hs-tramo"><span class="hs-e"><small>Entrada</small>${t.e || '—'}</span><i class="fas fa-arrow-right" aria-hidden="true"></i><span class="hs-s"><small>Salida</small>${t.s || (d.esHoy ? 'pendiente' : '—')}</span></span>`).join('');
    const titulo = t => `<span class="hs-titulo"><i class="fas ${d.marca ? 'fa-helmet-safety' : d.icono}" aria-hidden="true"></i> ${escapeHtml(t)}</span>`;
    return `<li class="hs-dia hs-${d.estado}${d.esHoy ? ' hs-hoy' : ''}">
        <div class="hs-fecha"><span>${d.esHoy ? 'Hoy' : d.f.toLocaleDateString('es-EC', { weekday: 'short' }).replace('.', '')}</span><b>${d.f.getDate()}</b></div>
        <div class="hs-cuerpo">
            <div class="hs-linea">${d.marca ? `<div class="hs-horas">${horas || titulo('Trabajo en campo')}</div>` : titulo(d.titulo)}
                ${d.total ? `<strong class="hs-total">${d.total}</strong>` : ''}</div>
            ${d.etiquetas.length ? `<div class="hs-etiquetas">${d.etiquetas.map(x => `<span class="hs-et hs-et-${x.clase}"><i class="fas ${x.icono}" aria-hidden="true"></i> ${escapeHtml(x.texto)}</span>`).join('')}</div>` : ''}
            ${d.notas.map(n => `<p class="hs-nota">${escapeHtml(n.texto)}</p>`).join('')}
        </div></li>`;
}

// Filtros del Historial: tocar una tarjeta deja solo esos días
const HIST_FILTROS = [
    { id: 'todos', texto: 'Días trabajados', icono: 'fa-calendar-check', cuenta: d => d.trabajado, pasa: () => true },
    { id: 'atrasos', texto: 'Atrasos', icono: 'fa-clock', cuenta: d => !!d.atraso, pasa: d => !!d.atraso },
    { id: 'sinmarcar', texto: 'Sin marcar', icono: 'fa-triangle-exclamation', cuenta: d => d.sinMarcar, pasa: d => d.sinMarcar },
    { id: 'permisos', texto: 'Permisos y ausencias', icono: 'fa-file-signature', cuenta: d => d.conPermiso, pasa: d => d.conPermiso }
];
let histFiltro = 'todos';
window.histFiltrar = function (id) {
    histFiltro = histFiltro === id ? 'todos' : id;
    actualizarHistorialAgrupado();
};

// Semana de lunes a domingo
function histLunes(f) {
    const d = new Date(f);
    d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
    return d;
}
function histNombreSemana(clave) {
    const ini = histFechaLocal(clave), fin = new Date(ini);
    fin.setDate(fin.getDate() + 6);
    const mes = d => d.toLocaleDateString('es-EC', { month: 'long' });
    const rango = ini.getMonth() === fin.getMonth() ? `${ini.getDate()} al ${fin.getDate()} de ${mes(fin)}` : `${ini.getDate()} de ${mes(ini)} al ${fin.getDate()} de ${mes(fin)}`;
    const esta = histLunes(new Date(histIso(new Date()) + 'T12:00:00'));
    const anterior = new Date(esta);
    anterior.setDate(anterior.getDate() - 7);
    if (clave === histIso(esta)) return { titulo: 'Esta semana', rango };
    if (clave === histIso(anterior)) return { titulo: 'Semana pasada', rango };
    return { titulo: rango, rango: '' };
}

// El archivo histórico se actualiza en segundo plano: si trajo marcas nuevas, se vuelven a leer y se repinta el Historial
// (antes la pantalla seguía con la copia vieja, p. ej. «Sin salida» en un día cuya salida llegó después)
let _repintandoArchivados = false;
window.addEventListener('tcontrol:archivados', async ev => {
    try {
        if (_repintandoArchivados || !empleado || !empleado.id || String(ev.detail && ev.detail.empleadoId) !== String(empleado.id)) return;
        _repintandoArchivados = true;
        const lista = await obtenerRegistrosEmpleadoAPI(empleado.id, false);
        if (Array.isArray(lista)) registrosCompletos = lista;
        if (currentPage === 'history') actualizarHistorialAgrupado();
    } catch (e) { console.warn('No se pudo actualizar el historial:', e); }
    finally { _repintandoArchivados = false; }
});

function actualizarHistorialAgrupado() {
    const container = document.getElementById('historialAgrupado');
    if (!container) return;

    if (cargandoRegistros) {
        container.innerHTML = (typeof tcEsq === 'function') ? tcEsq('lista', 5) : '<p class="hs-vacio">Cargando historial de marcaciones…</p>';
        return;
    }

    const todos = [...(registrosCompletos || [])];
    // Inyectar vacaciones cargadas en segundo plano
    (vacacionesCompletas || []).forEach(v => {
        const fecha = normalizarFechaYYYYMMDD(v.fecha || v.fecha_inicio || v[0] || v);
        if (!fecha) return;
        if (todos.some(r => normalizarFechaYYYYMMDD(getVal(r, 'fecha', 0) || r[0]) === fecha && ['VACACIONES', 'VACACION'].includes(histTipo(r)))) return;
        todos.push({ empleadoId: empleado.id, tipo: 'VACACIONES', fecha, razon_ausencia: 'Vacación' });
    });
    if (!todos.length) {
        container.innerHTML = '<p class="hs-vacio">No hay registros disponibles</p>';
        return;
    }

    const porDia = {};
    todos.forEach(r => {
        const cruda = getVal(r, 'fecha', 0) || r[0];
        const fecha = cruda && (normalizarFechaYYYYMMDD(cruda) || String(cruda).slice(0, 10));
        if (fecha) (porDia[fecha] = porDia[fecha] || []).push(r);
    });
    const semanas = {};
    Object.keys(porDia).forEach(fecha => {
        const clave = histIso(histLunes(histFechaLocal(fecha)));
        (semanas[clave] = semanas[clave] || []).push(fecha);
    });

    // Se muestra el período elegido arriba (26 al 25), para que sus totales cuadren con la pestaña «Período».
    // «Ver períodos anteriores» (solo desde el actual) muestra todo lo descargado.
    const periodo = periodoFiscal(periodoResumenOffset);
    const verTodo = periodoResumenOffset === 0 && window.descargarPeriodosAnterioresAccionado;
    if (!verTodo) {
        const ini = histIso(periodo.inicio), fin = histIso(periodo.fin);
        Object.keys(semanas).forEach(c => { semanas[c] = semanas[c].filter(f => f >= ini && f <= fin); });
    }
    const claves = Object.keys(semanas).filter(c => semanas[c].length).sort().reverse();

    const porSemana = claves.map(clave => ({ clave, dias: semanas[clave].sort().reverse().map(f => resumenDiaHistorial(f, porDia[f])) }));
    const todosDias = porSemana.flatMap(w => w.dias);
    const filtro = HIST_FILTROS.find(x => x.id === histFiltro) || HIST_FILTROS[0];
    const filtrando = filtro.id !== 'todos';

    const regla = reglaAtrasoApp(periodoResumenOffset);
    let html = !todosDias.length ? '' : `<div class="hs-resumen">
            <div class="hs-total-periodo"><i class="fas fa-stopwatch" aria-hidden="true"></i>
                <div><b>${histDur(todosDias.reduce((t, d) => t + d.neto, 0))}</b><span>trabajadas ${verTodo ? 'en total' : 'en el período'}</span></div></div>
            <div class="hs-filtros">${HIST_FILTROS.map(x => `<button type="button" class="hs-filtro hs-f-${x.id}" onclick="histFiltrar('${x.id}')" aria-pressed="${x.id === filtro.id}">
                <i class="fas ${x.icono}" aria-hidden="true"></i><b>${todosDias.filter(x.cuenta).length}</b><span>${x.texto}</span></button>`).join('')}</div>
            ${regla ? `<p class="hs-regla"><i class="fas fa-circle-info" aria-hidden="true"></i> Es atraso marcar después de las <b>${regla.limite}</b>${regla.min ? ` (entrada ${regla.entrada} + ${regla.min} min de tolerancia). Se cuenta desde las ${regla.entrada}.` : '.'}</p>` : ''}
        </div>`;

    html += porSemana.map(({ clave, dias }, i) => {
        const visibles = dias.filter(filtro.pasa);
        if (!visibles.length) return '';
        const trabajados = dias.filter(d => d.trabajado).length;
        const minutos = dias.reduce((t, d) => t + d.neto, 0);
        const n = histNombreSemana(clave);
        const abierta = filtrando || i === 0;
        return `<section class="hs-semana${abierta ? ' abierta' : ''}">
            <button type="button" class="hs-cab" onclick="toggleSemana(this)" aria-expanded="${abierta}">
                <span class="hs-cab-txt"><b>${n.titulo}</b>${n.rango ? `<small>${n.rango}</small>` : ''}</span>
                <span class="hs-cab-res"><b>${minutos ? histDur(minutos) : dias.some(d => d.esHoy && d.marca) ? 'En curso' : '0 h'}</b><small>${histPlural(trabajados, 'día', 'días')}</small></span>
                <i class="fas fa-chevron-down" aria-hidden="true"></i>
                <span class="hs-puntos" aria-hidden="true">${[...dias].reverse().map(d => `<span class="hs-p-${d.estado}"></span>`).join('')}</span>
            </button>
            <ul class="hs-dias">${visibles.map(histDiaHtml).join('')}</ul>
        </section>`;
    }).join('') || '<p class="hs-vacio">Todavía no hay registros en este período.</p>';
    if (filtrando && !todosDias.some(filtro.pasa)) html += `<p class="hs-vacio"><i class="fas fa-circle-check"></i> No hay días en «${filtro.texto}». <button type="button" class="hs-quitar" onclick="histFiltrar('todos')">Ver todos</button></p>`;
    else if (filtrando) html += `<p class="hs-vacio">Mostrando solo «${filtro.texto}». <button type="button" class="hs-quitar" onclick="histFiltrar('todos')">Ver todos</button></p>`;

    if (periodoResumenOffset === 0 && !window.descargarPeriodosAnterioresAccionado) {
        html += `<div id="btnDescargarAnterioresContainer"><button type="button" id="btnDescargarAnteriores" class="hs-mas" onclick="descargarPeriodosAnteriores()"><i class="fas fa-download"></i> Ver períodos anteriores</button></div>`;
    }
    container.innerHTML = html;
}

window.descargarPeriodosAnteriores = async function () {
    window.descargarPeriodosAnterioresAccionado = true;
    const btn = document.getElementById('btnDescargarAnteriores');
    if (btn) {
        btn.innerHTML = `<i class="fas fa-spinner fa-spin"></i> Descargando...`;
        btn.disabled = true;
    }
    try {
        await obtenerRegistrosEmpleado(true);
        mostrarToast('✅ Historial completo descargado', 'success');
    } catch (error) {
        mostrarToast('Error al descargar historial: ' + error.message, 'error');
        if (btn) {
            btn.innerHTML = `<i class="fas fa-download"></i> Ver períodos anteriores`;
            btn.disabled = false;
        }
    }
};

function toggleSemana(element) {
    element.setAttribute('aria-expanded', element.parentElement.classList.toggle('abierta'));
}

function calcularDuracion(entrada, salida) {
    try {
        const entradaDate = new Date(entrada);
        const salidaDate = new Date(salida);
        if (isNaN(entradaDate) || isNaN(salidaDate)) return '--';
        const diffMs = salidaDate - entradaDate;
        const diffHoras = Math.floor(diffMs / (1000 * 60 * 60));
        const diffMinutos = Math.floor((diffMs % (1000 * 60 * 60)) / (1000 * 60));
        return `${diffHoras}h ${diffMinutos}min`;
    } catch {
        return '--';
    }
}
async function renderProfilePage() {
    const mainContent = document.getElementById('mainContent');
    const totalDias = cargandoRegistros ? '...' : new Set(registrosCompletos.map(r => r.fecha)).size;
    const totalEntradas = cargandoRegistros ? '...' : registrosCompletos.filter(r => r.tipo === 'ENTRADA').length;
    const totalSalidas = cargandoRegistros ? '...' : registrosCompletos.filter(r => r.tipo === 'SALIDA').length;

    const mesActual = new Date().getMonth();
    const añoActual = new Date().getFullYear();
    const registrosMes = registrosCompletos.filter(r => {
        if (!r.fecha) return false;
        const fecha = new Date(r.fecha);
        return fecha.getMonth() === mesActual && fecha.getFullYear() === añoActual;
    });
    const diasTrabajadosMes = cargandoRegistros ? '...' : new Set(registrosMes.map(r => r.fecha)).size;

    // Formatear fecha de nacimiento para input date (yyyy-mm-dd)
    let fechaNacDateValue = '';
    if (empleado.fechaNacimiento) {
        const parts = String(empleado.fechaNacimiento).trim().split('/');
        if (parts.length === 3) {
            fechaNacDateValue = `${parts[2]}-${parts[1].padStart(2, '0')}-${parts[0].padStart(2, '0')}`;
        } else {
            fechaNacDateValue = empleado.fechaNacimiento;
        }
    }

    mainContent.innerHTML = `
            <div class="page" style="padding-bottom: 30px; animation: fadeIn 0.35s ease;">
                <!-- Tarjeta Principal de Perfil Premium -->
                <div class="glass-card text-center" style="background: linear-gradient(135deg, rgba(255,255,255,0.95) 0%, rgba(248,250,252,0.85) 100%); border-radius: 24px; padding: 30px 20px; box-shadow: 0 12px 40px rgba(0,0,0,0.06); border: 1px solid rgba(255, 255, 255, 0.7); position: relative; overflow: hidden;">
                    <!-- Decoración estética de fondo -->
                    <div style="position: absolute; top: -50px; right: -50px; width: 120px; height: 120px; background: radial-gradient(circle, rgba(220,38,38,0.08) 0%, transparent 70%); pointer-events: none;"></div>
                    
                    <div class="photo-container-premium d-inline-block profile-photo-container" onclick="triggerProfilePhotoUpload(event)" style="position: relative; border-radius: 50%; padding: 4px; background: linear-gradient(135deg, var(--primary) 0%, #3b82f6 100%); box-shadow: 0 10px 28px rgba(37,99,235,0.2); cursor: pointer; transition: transform 0.3s cubic-bezier(0.34, 1.56, 0.64, 1); display: inline-block;">
                        ${empleado.foto_url && empleado.foto_url.trim() ?
            `<img class="employee-photo-profesional" src="${empleado.foto_url}" alt="Foto" style="border-radius: 50%; width: 110px; height: 110px; object-fit: cover; border: 4px solid white;">` :
            `<div class="employee-photo-placeholder-profesional" style="border-radius: 50%; width: 110px; height: 110px; display: inline-flex; align-items: center; justify-content: center; background: linear-gradient(135deg, #e2e8f0 0%, #cbd5e1 100%); font-size: 40px; border: 4px solid white; color: #475569;">👤</div>`
        }
                        <div class="photo-upload-overlay" style="position: absolute; top: 4px; left: 4px; right: 4px; bottom: 4px; background: rgba(15, 23, 42, 0.6); display: flex; align-items: center; justify-content: center; color: white; font-size: 20px; opacity: 0; transition: opacity 0.25s ease; border-radius: 50%;"><i class="fas fa-camera"></i></div>
                    </div>
                    
                    <h3 class="fw-bold mt-3 mb-1" style="font-size: 22px; color: #0f172a; letter-spacing: -0.5px;">${empleado.nombre || 'Empleado'}</h3>
                    <p class="text-primary fw-bold mb-0" style="font-size: 14px; color: var(--primary); letter-spacing: 0.8px; text-transform: uppercase;">${empleado.cargo || 'Sin Cargo'}</p>
                    <p class="text-muted small mb-2" style="font-size: 12px; font-weight: 500; background: rgba(100,116,139,0.06); display: inline-block; padding: 3px 12px; border-radius: 20px; margin-top: 5px;">Área: ${empleado.area || 'Área'}</p>
                    
                    <div class="d-flex justify-content-center gap-2 mt-2 flex-wrap">
                        <span class="badge" style="background: rgba(15, 23, 42, 0.05); color: #1e293b; font-size: 11.5px; padding: 6px 12px; border-radius: 8px; font-weight: 600; border: 1px solid rgba(15,23,42,0.05);"><i class="fas fa-id-card me-1" style="color: #64748b;"></i> ID: ${empleado.id || '-'}</span>
                        ${estado.esSupervisor ? '<span class="badge" style="background: linear-gradient(135deg, rgba(59,130,246,0.1), rgba(37,99,235,0.15)); color: #1d4ed8; font-size: 11.5px; padding: 6px 12px; border-radius: 8px; font-weight: 700; border: 1px solid rgba(37,99,235,0.1);"><i class="fas fa-crown me-1" style="color: #3b82f6;"></i> Supervisor</span>' : ''}
                        ${empleado.telefono ? `<span class="badge" style="background: rgba(2, 132, 199, 0.07); color: #0284c7; font-size: 11.5px; padding: 6px 12px; border-radius: 8px; font-weight: 600; border: 1px solid rgba(2,132,199,0.15);"><i class="fas fa-phone-alt me-1" style="color: #0284c7;"></i> ${escapeHtml(empleado.telefono)}</span>` : ''}
                        ${empleado.fechaNacimiento ? `<span class="badge" style="background: rgba(234, 88, 12, 0.07); color: #ea580c; font-size: 11.5px; padding: 6px 12px; border-radius: 8px; font-weight: 600; border: 1px solid rgba(234,88,12,0.15);"><i class="fas fa-cake-candles me-1" style="color: #ea580c;"></i> ${escapeHtml(empleado.fechaNacimiento)}</span>` : ''}
                    </div>
                </div>

                ${window.TcPestanas.barra('perfil', [
        { id: 'datos', texto: 'Mis datos', icono: 'fa-user-gear' },
        { id: 'ajustes', texto: 'Dispositivo y ayuda', icono: 'fa-sliders' }])}

                <!-- Tarjeta de Vacaciones / Régimen de Modalidad (no aplica a servicios externos) -->
                ${esPersonalExternoApp() ? '' : ((typeof esEmpleadoPasante === 'function' && esEmpleadoPasante(empleado)) ? `
                <div class="glass-card mt-3" data-pest="datos" style="padding: 20px 18px; border-radius: 20px; background: linear-gradient(135deg, rgba(255,255,255,0.95) 0%, rgba(245,243,255,0.9) 100%); box-shadow: 0 8px 30px rgba(0,0,0,0.04); border: 1px solid rgba(221,214,254,0.8); display: flex; align-items: center; justify-content: space-between; position: relative; overflow: hidden;">
                    <div style="text-align: left;">
                        <h5 class="fw-bold mb-1" style="font-size: 14.5px; color: #6d28d9; display: flex; align-items: center; gap: 8px; letter-spacing: -0.2px;"><i class="fas fa-user-graduate" style="color: #7c3aed;"></i> Régimen de Pasantía</h5>
                        <p style="font-size: 11.5px; color: #7c3aed; margin: 0;">Horario flexible • Registro obligatorio de Entrada y Salida</p>
                    </div>
                    <div style="background: linear-gradient(135deg, #7c3aed, #6d28d9); color: white; min-width: 54px; height: 45px; padding: 0 10px; border-radius: 12px; display: flex; align-items: center; justify-content: center; font-size: 13px; font-weight: 800; box-shadow: 0 4px 10px rgba(124,58,237,0.3); text-transform: uppercase;">
                        FLEX
                    </div>
                </div>
                ` : `
                <div class="glass-card mt-3" data-pest="datos" style="padding: 20px 18px; border-radius: 20px; background: linear-gradient(135deg, rgba(255,255,255,0.9) 0%, rgba(240,249,255,0.85) 100%); box-shadow: 0 8px 30px rgba(0,0,0,0.04); border: 1px solid rgba(186,230,253,0.7); display: flex; align-items: center; justify-content: space-between; position: relative; overflow: hidden;">
                    <div style="text-align: left;">
                        <h5 class="fw-bold mb-1" style="font-size: 14.5px; color: #0369a1; display: flex; align-items: center; gap: 8px; letter-spacing: -0.2px;"><i class="fas fa-umbrella-beach"></i> Saldo de vacaciones</h5>
                        <p id="lbl-vacaciones-tomadas" style="font-size: 11.5px; color: #0284c7; margin: 0;">Total tomadas: <span class="spinner-border text-primary" role="status" style="width:10px; height:10px; border-width:1.5px; display:inline-block; vertical-align: middle;"></span></p>
                    </div>
                    <div id="badge-vacaciones-disponibles" style="background: #0284c7; color: white; width: 45px; height: 45px; border-radius: 12px; display: flex; align-items: center; justify-content: center; font-size: 20px; font-weight: 800; box-shadow: 0 4px 10px rgba(2,132,199,0.3);">
                        <div class="spinner-border text-light" role="status" style="width:16px; height:16px; border-width:2px;"></div>
                    </div>
                </div>
                `)}

                <!-- Tarjeta de Edición de Perfil y Contraseña -->
                <div class="glass-card mt-3" data-pest="datos" style="padding: 22px 18px; border-radius: 20px; background: rgba(255,255,255,0.9); box-shadow: 0 8px 30px rgba(0,0,0,0.04); border: 1px solid rgba(255,255,255,0.8); text-align: left;">
                    <h5 class="fw-bold mb-3" style="font-size: 14.5px; color: #1e293b; display: flex; align-items: center; gap: 8px; letter-spacing: -0.2px;"><i class="fas fa-user-gear" style="color: #2563eb;"></i> Actualizar Mis Datos y Contraseña</h5>
                    
                    <div style="display: flex; flex-direction: column; gap: 12px;">
                        <div>
                            <label class="form-label small fw-bold text-secondary mb-1">Nombre Completo</label>
                            <input type="text" id="profNombre" class="form-control" value="${escapeHtml(empleado.nombre || '')}" placeholder="Tu nombre">
                        </div>

                        <div>
                            <label class="form-label small fw-bold text-secondary mb-1">Teléfono Móvil / Celular</label>
                            <div class="input-group">
                                <span class="input-group-text" style="background:#f8fafc; color:#64748b; border:1px solid #ced4da; border-right:none;"><i class="fas fa-phone-alt"></i></span>
                                <input type="tel" id="profTelefono" class="form-control" value="${escapeHtml(empleado.telefono || '')}" placeholder="Ej. 0991234567">
                            </div>
                        </div>

                        <div>
                            <label class="form-label small fw-bold text-secondary mb-1">Fecha de Nacimiento</label>
                            <div class="input-group">
                                <span class="input-group-text" style="background:#f8fafc; color:#64748b; border:1px solid #ced4da; border-right:none;"><i class="fas fa-calendar-alt"></i></span>
                                <input type="date" id="profFechaNacimiento" class="form-control" value="${fechaNacDateValue}">
                            </div>
                        </div>

                        <input type="hidden" id="profFotoUrl" value="${escapeHtml(empleado.foto_url || '')}">

                        <hr style="margin: 8px 0; border-color: #e2e8f0;">

                        <div id="profBiometria"></div>

                        <div style="font-size: 12px; font-weight: 700; color: #3b82f6; display: flex; align-items: center; gap: 6px;">
                            <i class="fas fa-key"></i> Cambiar Contraseña (Opcional)
                        </div>

                        <div>
                            <label class="form-label small text-secondary mb-1" style="font-size:11px;">Contraseña Actual</label>
                            <div class="input-group">
                                <input type="password" id="profPassActual" class="form-control" placeholder="Requerida para cambiar clave">
                                <button class="btn btn-outline-secondary" type="button" onclick="togglePassVisibility('profPassActual', this)"><i class="fas fa-eye"></i></button>
                            </div>
                        </div>

                        <div>
                            <label class="form-label small text-secondary mb-1" style="font-size:11px;">Nueva Contraseña</label>
                            <div class="input-group">
                                <input type="password" id="profPassNueva" class="form-control" placeholder="Mínimo 4 caracteres">
                                <button class="btn btn-outline-secondary" type="button" onclick="togglePassVisibility('profPassNueva', this)"><i class="fas fa-eye"></i></button>
                            </div>
                        </div>

                        <div>
                            <label class="form-label small text-secondary mb-1" style="font-size:11px;">Confirmar Nueva Contraseña</label>
                            <div class="input-group">
                                <input type="password" id="profPassConfirm" class="form-control" placeholder="Repite la nueva clave">
                                <button class="btn btn-outline-secondary" type="button" onclick="togglePassVisibility('profPassConfirm', this)"><i class="fas fa-eye"></i></button>
                            </div>
                        </div>

                        <button class="btn btn-primary w-100 mt-2" onclick="guardarPerfilEmpleado()" style="border-radius: 12px; font-weight: 700; padding: 10px; background: var(--primary); border: none;">
                            <i class="fas fa-floppy-disk me-1"></i> Guardar Cambios en Perfil
                        </button>
                    </div>
                </div>
                
                <!-- Tarjeta de Información del Dispositivo -->
                <div class="glass-card mt-3" data-pest="ajustes" style="padding: 20px 18px; border-radius: 20px; background: rgba(255,255,255,0.85); box-shadow: 0 8px 30px rgba(0,0,0,0.04); border: 1px solid rgba(255,255,255,0.7);">
                    <h5 class="fw-bold mb-3" style="font-size: 14.5px; color: #1e293b; display: flex; align-items: center; gap: 8px; letter-spacing: -0.2px;"><i class="fas fa-shield-alt" style="color: #64748b;"></i> Seguridad y Conectividad</h5>
                    
                    <div style="display: flex; flex-direction: column; gap: 10px;">
                        <div style="display: flex; justify-content: space-between; align-items: center; background: rgba(248,250,252,0.8); padding: 10px 14px; border-radius: 10px; border: 1px solid #f1f5f9; box-shadow: inset 0 1px 2px rgba(0,0,0,0.02);">
                            <span style="font-size: 11px; color: #64748b; font-weight: 700; text-transform: uppercase; letter-spacing: 0.5px;"><i class="fas fa-fingerprint me-1"></i> Código del equipo:</span>
                            <span class="font-monospace" style="font-size: 11px; color: #334155; font-weight: 600; max-width: 180px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; background: #e2e8f0; padding: 2px 8px; border-radius: 4px;">${deviceToken || '--'}</span>
                        </div>
                        <div style="display: flex; justify-content: space-between; align-items: center; background: rgba(248,250,252,0.8); padding: 10px 14px; border-radius: 10px; border: 1px solid #f1f5f9; box-shadow: inset 0 1px 2px rgba(0,0,0,0.02);">
                            <span style="font-size: 11px; color: #64748b; font-weight: 700; text-transform: uppercase; letter-spacing: 0.5px;"><i class="fas fa-location-crosshairs me-1"></i> Mi ubicación:</span>
                            <span style="font-size: 11px; color: #334155; font-weight: 700;">${gpsActivo && posicion.lat ? `<i class="fas fa-circle text-success me-1" style="font-size: 8px;"></i> Activa` : '<span style="color:#ef4444;"><i class="fas fa-triangle-exclamation me-1"></i> No disponible</span>'}</span>
                        </div>
                        ${arranquesHtml()}
                    </div>
                </div>
                
                <!-- Tarjeta de Acciones / Ajustes -->
                <div class="glass-card mt-3" data-pest="ajustes" style="padding: 20px 18px; border-radius: 20px; background: rgba(255,255,255,0.85); box-shadow: 0 8px 30px rgba(0,0,0,0.04); border: 1px solid rgba(255,255,255,0.7);">
                    <h5 class="fw-bold mb-3" style="font-size: 14.5px; color: #1e293b; display: flex; align-items: center; gap: 8px; letter-spacing: -0.2px;"><i class="fas fa-sliders" style="color: #64748b;"></i> Acciones y Soporte</h5>
                    
                    <div style="display: flex; flex-direction: column; gap: 10px;">
                        ${estado.esSupervisor ? `
                        <button class="btn btn-danger w-100" onclick="navigateTo('estado')" style="font-size: 13.5px; padding: 12px 14px; border-radius: 12px; display: flex; align-items: center; justify-content: center; gap: 8px; font-weight: 750; transition: all 0.2s; background: #dc2626; color: white; border: none; cursor: pointer; box-shadow: 0 4px 12px rgba(220,38,38,0.25);">
                            <i class="fas fa-exclamation-triangle"></i> Control de Emergencias (Simulacros)
                        </button>
                        ` : ''}
                        <button class="btn w-100" onclick="window.forzarActualizacionTerminalManual()" style="font-size: 13.5px; padding: 12px 14px; border-radius: 12px; display: flex; align-items: center; justify-content: center; gap: 8px; font-weight: 700; transition: all 0.2s; border: 1px solid #bae6fd; background: #f0f9ff; color: #0284c7; cursor: pointer;">
                            <i class="fas fa-cloud-arrow-down" style="color: #0284c7;"></i> Actualizar la app
                        </button>
                        <button class="btn btn-outline-primary w-100" onclick="verificarDistanciaEmpresa()" style="font-size: 13.5px; padding: 12px 14px; border-radius: 12px; display: flex; align-items: center; justify-content: center; gap: 8px; font-weight: 600; transition: all 0.2s; border-color: rgba(59,130,246,0.5); color: #2563eb; background: rgba(59,130,246,0.02);">
                            <i class="fas fa-location-dot" style="color: #3b82f6;"></i> Probar Rango de Ubicación
                        </button>
                        <button class="btn w-100" onclick="window.abrirModalAvisoPrivacidad()" style="font-size: 13px; padding: 12px 14px; border-radius: 12px; display: flex; align-items: center; justify-content: center; gap: 8px; font-weight: 700; transition: all 0.2s; border: 1px solid #bfdbfe; background: #eff6ff; color: #1d4ed8; cursor: pointer;">
                            <i class="fas fa-balance-scale" style="color: #2563eb;"></i> Descargo Legal y Protección de Datos (LOPDP)
                        </button>
                        <button class="btn btn-outline-danger w-100" onclick="cerrarSesion()" style="font-size: 13.5px; padding: 12px 14px; border-radius: 12px; display: flex; align-items: center; justify-content: center; gap: 8px; font-weight: 700; transition: all 0.2s; border-color: #fca5a5; background: #fff5f5; color: #dc2626;">
                            <i class="fas fa-right-from-bracket"></i> Cerrar Sesión en Dispositivo
                        </button>
                    </div>
                </div>
                
                <div class="text-center text-muted small py-4" style="font-size: 11px; font-weight: 500; opacity: 0.8; line-height: 1.5;">
                    <i class="fas fa-shield-halved text-primary"></i> CONTROL 2026 v2.0 • TCONTROL S.A.<br>
                    <span style="font-size: 11px; color: #64748b;">Cumplimiento LOPDP Registro Oficial Sup. 459 (Ecuador)</span>
                </div>
            </div>
            `;

    window.TcPestanas.montar(mainContent, 'perfil');
    // Piloto de biometría (JS/biometria.js): la tarjeta solo aparece si el celular la admite y el piloto está habilitado
    try { if (window.Biometria) window.Biometria.pintarPerfil(document.getElementById('profBiometria'), String(empleado.id)); } catch (e) { }

    // Ponytail: Cargar saldo de vacaciones en segundo plano para no demorar la visualización del perfil
    jsonpRequest({ accion: 'obtenerVacacionesEmpleado', empleadoId: empleado.id }).then(function (vacRes) {
        if (typeof esEmpleadoPasante === 'function' && esEmpleadoPasante(empleado)) {
            const lblTomadas = document.getElementById('lbl-vacaciones-tomadas');
            const badgeDisponibles = document.getElementById('badge-vacaciones-disponibles');
            if (lblTomadas) lblTomadas.innerHTML = `Régimen: <strong>Pasantía (Horario Flexible)</strong>`;
            if (badgeDisponibles) {
                badgeDisponibles.innerHTML = 'FLEX';
                badgeDisponibles.style.fontSize = '12px';
            }
            return;
        }

        let vacacionesTomadas = 0;
        let totalVacacionesDisponibles = '--';
        if (vacRes && !vacRes.error) {
            const empId = String(empleado.id || '').trim();
            const empCed = String(empleado.cedula || '').trim();
            const kpiIndiv = vacRes.kpiVacacionesIndividual || (window.kpiVacacionesIndividual || (JSON.parse(localStorage.getItem('tcontrol_vacaciones_cache_v3') || '{}').kpiVacacionesIndividual || {}));
            const infoVac = (typeof window.buscarVacacionesEnKpiIndiv === 'function')
                ? window.buscarVacacionesEnKpiIndiv(empleado, kpiIndiv)
                : (kpiIndiv[empId] || (empCed ? kpiIndiv[empCed] : null));

            // Filtrar SOLO las vacaciones individuales de este empleado
            const vacsEmp = (vacRes.vacaciones || []).filter(v => {
                const vId = String(v.empleadoId || v.id || (Array.isArray(v) ? v[1] : '')).trim();
                const vCed = String(v.cedula || (Array.isArray(v) ? v[0] : '')).trim();
                return (empId && vId === empId) || (empCed && (vCed === empCed || vId === empCed));
            });

            if (vacRes.vacacionesTomadasHoy !== null && vacRes.vacacionesTomadasHoy !== undefined && vacRes.vacacionesTomadasHoy !== '') {
                vacacionesTomadas = vacRes.vacacionesTomadasHoy;
            } else if (infoVac && infoVac.tomadas !== undefined && infoVac.tomadas !== null) {
                vacacionesTomadas = infoVac.tomadas;
            } else {
                vacacionesTomadas = vacsEmp.length;
            }

            if (vacRes.vacacionesRestantesHoy !== null && vacRes.vacacionesRestantesHoy !== undefined && vacRes.vacacionesRestantesHoy !== '' && vacRes.vacacionesRestantesHoy !== '--') {
                totalVacacionesDisponibles = vacRes.vacacionesRestantesHoy;
            } else if (infoVac && infoVac.restantes !== undefined && infoVac.restantes !== null) {
                totalVacacionesDisponibles = infoVac.restantes;
            } else {
                // Sin total asignado no se inventa uno: queda «--», igual que en Permisos
                const limiteVacaciones = parseFloat(empleado.vacaciones_totales || empleado.vacaciones_disponibles || (infoVac && infoVac.adjudicadas));
                if (limiteVacaciones) totalVacacionesDisponibles = Math.max(0, limiteVacaciones - (parseFloat(vacacionesTomadas) || 0));
            }
        }

        const lblTomadas = document.getElementById('lbl-vacaciones-tomadas');
        const badgeDisponibles = document.getElementById('badge-vacaciones-disponibles');
        // Días completos (2026-11-12): las fracciones son de vista del panel, salvo que el panel lo desactive
        // (Permisos → Configuración → «Vacaciones solo en días completos»)
        const diaEntero = v => { const n = parseFloat(v); return isNaN(n) ? v : Math.max(0, Math.floor(n + 1e-9)); };
        const pintarVac = soloDias => {
            const f = soloDias ? diaEntero : (v => v);
            if (lblTomadas) lblTomadas.innerHTML = `Total tomadas: <strong>${f(vacacionesTomadas)}</strong> día(s)`;
            if (badgeDisponibles) badgeDisponibles.innerHTML = f(totalVacacionesDisponibles);
        };
        pintarVac(true);
        if (window.Permisos && typeof window.Permisos.leerConfig === 'function') {
            window.Permisos.leerConfig().then(c => { if (c && c.vacacionesSoloDias === false) pintarVac(false); }).catch(() => { });
        }
    }).catch(function (e) {
        console.error("Error al obtener vacaciones del empleado:", e);
        const lblTomadas = document.getElementById('lbl-vacaciones-tomadas');
        const badgeDisponibles = document.getElementById('badge-vacaciones-disponibles');
        if (lblTomadas) lblTomadas.innerHTML = `Total tomadas: <strong class="text-danger">error</strong>`;
        if (badgeDisponibles) badgeDisponibles.innerHTML = '--';
    });

    ajustarLayout();
}

async function guardarPerfilEmpleado() {
    const nombre = document.getElementById('profNombre')?.value.trim();
    const tel = document.getElementById('profTelefono')?.value.trim() || '';
    let fechaNac = document.getElementById('profFechaNacimiento')?.value.trim() || '';
    const fotoUrl = document.getElementById('profFotoUrl')?.value.trim();
    const passActual = document.getElementById('profPassActual')?.value.trim();
    const passNueva = document.getElementById('profPassNueva')?.value.trim();
    const passConfirm = document.getElementById('profPassConfirm')?.value.trim();

    if (!nombre) {
        mostrarToast('El nombre no puede estar vacío', 'warning');
        return;
    }

    const telLimpio = tel ? tel.replace(/\D/g, '') : '';
    if (tel && telLimpio.length < 8) {
        mostrarToast('Por favor ingresa un número de teléfono válido (mínimo 8 dígitos)', 'warning');
        document.getElementById('profTelefono')?.focus();
        return;
    }

    const params = {
        accion: 'actualizarPerfilEmpleado',
        empleadoId: empleado.id,
        id: empleado.id,
        nombre: nombre,
        foto_url: fotoUrl,
        telefono: telLimpio,
        fechaNacimiento: fechaNac
    };

    if (passNueva) {
        if (!passActual) {
            mostrarToast('Ingresa tu contraseña actual para confirmar el cambio', 'warning');
            document.getElementById('profPassActual')?.focus();
            return;
        }
        if (passNueva.length < 4) {
            mostrarToast('La nueva contraseña debe tener al menos 4 caracteres', 'warning');
            document.getElementById('profPassNueva')?.focus();
            return;
        }
        if (passNueva !== passConfirm) {
            mostrarToast('La nueva contraseña y su confirmación no coinciden', 'warning');
            document.getElementById('profPassConfirm')?.focus();
            return;
        }

        const oldHash = await hashPassword(passActual);
        const newHash = await hashPassword(passNueva);
        params.oldPasswordHash = oldHash;
        params.oldPin = passActual;
        params.passwordHash = newHash;
    }

    showLoading(true);
    try {
        let res = null;
        if (window.FirebaseBackend && window.USE_FIREBASE) {
            res = await window.FirebaseBackend.actualizarPerfilEmpleado(params);
        } else {
            res = await jsonpRequest(params);
        }

        showLoading(false);

        if (res && (res.ok || res.mensaje)) {
            empleado.nombre = nombre;
            empleado.foto_url = fotoUrl;
            empleado.telefono = telLimpio;

            // Formatear fecha a dd/mm/yyyy para visualización si viene en yyyy-mm-dd
            let fechaUI = fechaNac;
            if (fechaNac && fechaNac.includes('-')) {
                const parts = fechaNac.split('-');
                if (parts.length === 3) {
                    fechaUI = `${parts[2]}/${parts[1]}/${parts[0]}`;
                }
            }
            empleado.fechaNacimiento = fechaUI;

            const elActual = document.getElementById('profPassActual');
            const elNueva = document.getElementById('profPassNueva');
            const elConfirm = document.getElementById('profPassConfirm');
            if (elActual) elActual.value = '';
            if (elNueva) elNueva.value = '';
            if (elConfirm) elConfirm.value = '';

            await mostrarSplashTransicion({
                titulo: "¡Perfil Actualizado!",
                nombreEmpleado: empleado.nombre,
                subtitulo: passNueva ? "Tu información y tu contraseña fueron actualizadas exitosamente." : "Tu información personal fue guardada exitosamente.",
                icono: "check",
                detalles: [
                    "Datos personales sincronizados",
                    passNueva ? "Nueva contraseña guardada" : "Expediente actualizado"
                ],
                duracion: 1500
            });

            if (currentPage === 'home') {
                renderHomePage();
            } else if (currentPage === 'profile') {
                await renderProfilePage();
            }
        } else {
            mostrarToast(res?.error || 'Error al actualizar perfil', 'error');
        }
    } catch (e) {
        showLoading(false);
        mostrarToast('Error de conexión: ' + e.message, 'error');
    }
}
window.guardarPerfilEmpleado = guardarPerfilEmpleado;

window.reiniciarAnimacionAlmuerzo = function () {
    const el = document.getElementById('lunchAssemblyAd');
    if (!el) return;
    const animElements = el.querySelectorAll('.deep-soup-plate, .soup-liquid-pool, .soup-ladle-motion, .soup-steam-waves, .long-platter-dish, .platter-food, .platter-sparkle, .juice-dispenser-unit, .juice-pour-stream, .dispenser-glass, .glass-liquid-fill, .outside-item, .outside-lunchbox-box, .buen-provecho-banner, .bubble-act');
    animElements.forEach(item => {
        item.style.animation = 'none';
        void item.offsetWidth;
        item.style.animation = '';
    });
};
// ============================================================
// EVALUACIÓN DE CULTURA TCONTROL (PROPÓSITO, MISIÓN, VISIÓN, VALORES)
// ============================================================
const PREGUNTAS_CULTURA_DEFAULT = [
    {
        id: 'proposito',
        tipo: 'PROPOSITO',
        pilar: 'Propósito',
        clasePilar: 'quiz-pillar-proposito',
        iconoPilar: '🎯',
        pregunta: '¿Cuál es el Propósito de Tcontrol?',
        pista: 'Recuerda: El propósito de Tcontrol es <strong>"Diseñar soluciones para el futuro"</strong>.',
        opciones: [
            { letra: 'A', texto: 'Diseñar soluciones para el futuro', correcta: true },
            { letra: 'B', texto: 'Vender equipos eléctricos al menor costo', correcta: false },
            { letra: 'C', texto: 'Importar maquinaria industrial usada', correcta: false }
        ],
        activo: true
    },
    {
        id: 'mision',
        tipo: 'MISION',
        pilar: 'Misión',
        clasePilar: 'quiz-pillar-mision',
        iconoPilar: '⚡',
        pregunta: '¿Cuál es la Misión principal de Tcontrol?',
        pista: 'Recuerda: La misión es <strong>"Brindar soluciones eléctricas confiables mediante diseño y fabricación de tableros, cuartos eléctricos y automatización con calidad, eficiencia y seguridad"</strong>.',
        opciones: [
            { letra: 'A', texto: 'Comercializar herramientas manuales para construcción', correcta: false },
            { letra: 'B', texto: 'Brindar soluciones eléctricas confiables mediante el diseño y fabricación de tableros de control industrial, cuartos eléctricos y sistemas de automatización adaptados a cada cliente con calidad y seguridad', correcta: true },
            { letra: 'C', texto: 'Realizar únicamente instalaciones residenciales básicas', correcta: false }
        ],
        activo: true
    },
    {
        id: 'vision',
        tipo: 'VISION',
        pilar: 'Visión (2030)',
        clasePilar: 'quiz-pillar-vision',
        iconoPilar: '🚀',
        pregunta: 'Para el año 2030, la Visión de Tcontrol es:',
        pista: 'Recuerda: La visión 2030 es <strong>"Ser referentes nacionales en soluciones electromecánicas de calidad (>95% satisfacción), con certificaciones internacionales y expansión a al menos 2 países"</strong>.',
        opciones: [
            { letra: 'A', texto: 'Ser referentes nacionales como proveedores de soluciones electromecánicas de calidad (>95% satisfacción), certificaciones internacionales y expandir operaciones a 2 países de la región', correcta: true },
            { letra: 'B', texto: 'Cambiar el modelo de negocio al comercio minorista', correcta: false },
            { letra: 'C', texto: 'Reducir las operaciones a una sola ciudad local', correcta: false }
        ],
        activo: true
    },
    {
        id: 'valores_calidad',
        tipo: 'VALORES',
        pilar: 'Valores y Calidad',
        clasePilar: 'quiz-pillar-proposito',
        iconoPilar: '🛡️',
        pregunta: '¿Cuáles son los principios fundamentales de calidad y seguridad en Tcontrol?',
        pista: 'Recuerda: En Tcontrol la <strong>calidad superior, precisión técnica y seguridad del personal y cliente</strong> son nuestros pilares de trabajo diario.',
        opciones: [
            { letra: 'A', texto: 'Priorizar la velocidad sobre la seguridad y el control de calidad', correcta: false },
            { letra: 'B', texto: 'Cumplimiento estricto de normas técnicas, precisión en ensamblaje y protección total del personal', correcta: true },
            { letra: 'C', texto: 'Entregar proyectos sin protocolos de prueba ni calibración', correcta: false }
        ],
        activo: true
    }
];

window.PREGUNTAS_CULTURA_TCONTROL = [...PREGUNTAS_CULTURA_DEFAULT];
let culturaPreguntasCargadas = false;
let preguntaCulturaDelDiaActual = null;
let quizBloqueandoClick = false;

async function cargarPreguntasCultura() {
    if (culturaPreguntasCargadas) return;
    try {
        let cached = null;
        try { cached = JSON.parse(localStorage.getItem('cultura_preguntas_cache') || 'null'); } catch(e){}
        if (cached && Array.isArray(cached) && cached.length > 0) {
            window.PREGUNTAS_CULTURA_TCONTROL = cached;
        }

        const localHab = localStorage.getItem('cultura_habilitada_global');
        if (localHab !== null) {
            window._culturaHabilitadaGlobal = (localHab !== 'false');
        }

        const res = await jsonpRequest({ accion: 'obtenerPreguntasCultura' });
        if (res && res.habilitado !== undefined) {
            window._culturaHabilitadaGlobal = (res.habilitado === true || res.habilitado === 'true');
            try { localStorage.setItem('cultura_habilitada_global', window._culturaHabilitadaGlobal ? 'true' : 'false'); } catch(e){}
        }

        if (res && res.preguntas && Array.isArray(res.preguntas) && res.preguntas.length > 0) {
            window.PREGUNTAS_CULTURA_TCONTROL = res.preguntas;
            try { localStorage.setItem('cultura_preguntas_cache', JSON.stringify(res.preguntas)); } catch(e){}
            culturaPreguntasCargadas = true;
        } else if (res && Array.isArray(res) && res.length > 0) {
            window.PREGUNTAS_CULTURA_TCONTROL = res;
            try { localStorage.setItem('cultura_preguntas_cache', JSON.stringify(res)); } catch(e){}
            culturaPreguntasCargadas = true;
        }
    } catch (e) {
        console.warn("Usando preguntas de cultura por defecto o cache:", e);
    }
}

function obtenerPreguntaCulturaDelDia() {
    const lista = (window.PREGUNTAS_CULTURA_TCONTROL && window.PREGUNTAS_CULTURA_TCONTROL.length > 0)
        ? window.PREGUNTAS_CULTURA_TCONTROL
        : PREGUNTAS_CULTURA_DEFAULT;

    const activas = lista.filter(p => p.activo !== false);
    const pool = activas.length > 0 ? activas : lista;

    const hoy = new Date();
    const y = hoy.getFullYear();
    const m = hoy.getMonth() + 1;
    const d = hoy.getDate();
    const hoySeed = (y * 10000) + (m * 100) + d;

    // Cálculo pseudo-aleatorio determinístico para que cada día cambie aleatoriamente
    const seed = ((hoySeed * 9301 + 49297) % 233280);
    const index = Math.floor((seed / 233280) * pool.length);
    return pool[index] || pool[0];
}

async function renderAlmuerzoQuiz() {
    quizBloqueandoClick = false;
    const mainContent = document.getElementById('mainContent');
    if (!mainContent) return;

    if (!culturaPreguntasCargadas) {
        await cargarPreguntasCultura();
    }

    // Si Cultura está deshabilitada globalmente o para este empleado, saltar directamente al almuerzo
    const culturaGlobDeshabilitada = (window._culturaHabilitadaGlobal === false || localStorage.getItem('cultura_habilitada_global') === 'false');
    const emp = (typeof empleado !== 'undefined' && empleado) ? empleado : ((typeof currentEmpleado !== 'undefined') ? currentEmpleado : null);
    const culturaEmpExcluida = !!(emp && (emp.cultura_habilitada === false || emp.cultura_activa === false || emp.cultura_habilitada === 'false' || emp.cultura_activa === 'false'));

    if (culturaGlobDeshabilitada || culturaEmpExcluida) {
        renderAlmuerzoPage();
        return;
    }

    const q = obtenerPreguntaCulturaDelDia();
    preguntaCulturaDelDiaActual = q;
    if (!q) {
        renderAlmuerzoPage();
        return;
    }

    const opcionesHTML = (q.opciones || []).map((op, idx) => `
        <button type="button" class="quiz-option-card" id="quizOptBtn_${idx}" onclick="responderQuizAlmuerzo(${idx})">
            <div class="quiz-option-letter">${op.letra || String.fromCharCode(65 + idx)}</div>
            <div class="quiz-option-text">${escapeHtml(op.texto || '')}</div>
        </button>
    `).join('');

    mainContent.innerHTML = `
        <div class="page" style="padding-bottom: 30px;">
            <div class="tcontrol-quiz-container">
                <div class="tcontrol-quiz-card">
                    <!-- Cabecera Institucional -->
                    <div class="quiz-header-banner">
                        <div class="quiz-header-top">
                            <div class="quiz-brand-chip">
                                <i class="fas fa-shield-alt" style="color:#ef4444;"></i> Cultura Tcontrol
                            </div>
                            <div class="quiz-step-badge">
                                <i class="fas fa-calendar-day me-1"></i> Pregunta del Día
                            </div>
                        </div>
                        <h3 class="quiz-header-title">Conoce nuestra Identidad</h3>
                        <p class="quiz-header-subtitle">Responde la pregunta del día para ingresar al módulo de Almuerzo.</p>
                        
                        <!-- Barra de Progreso -->
                        <div class="quiz-progress-track">
                            <div class="quiz-progress-fill" style="width: 100%;"></div>
                        </div>
                    </div>

                    <!-- Cuerpo de la Pregunta -->
                    <div class="quiz-body" id="quizBodyContainer">
                        <div class="quiz-pillar-pill ${q.clasePilar || 'quiz-pillar-proposito'}">
                            <span>${q.iconoPilar || '🎯'}</span>
                            <span>${escapeHtml(q.pilar || 'Cultura Tcontrol')}</span>
                        </div>

                        <div class="quiz-question-text">${escapeHtml(q.pregunta || '')}</div>

                        <div class="quiz-options-grid" id="quizOptionsGrid">
                            ${opcionesHTML}
                        </div>

                        <div id="quizHintContainer"></div>
                    </div>
                </div>
            </div>
        </div>
    `;
}
window.renderAlmuerzoQuiz = renderAlmuerzoQuiz;

function responderQuizAlmuerzo(opcionIdx) {
    if (quizBloqueandoClick) return;
    const q = preguntaCulturaDelDiaActual || obtenerPreguntaCulturaDelDia();
    if (!q) return;

    const opciones = q.opciones || [];
    const opcion = opciones[opcionIdx];
    const btn = document.getElementById(`quizOptBtn_${opcionIdx}`);
    const hintContainer = document.getElementById('quizHintContainer');

    if (opcion && opcion.correcta) {
        quizBloqueandoClick = true;
        if (btn) btn.classList.add('correct');

        const hoyStr = (typeof getLocalHoyStr === 'function') ? getLocalHoyStr(new Date()) : new Date().toISOString().slice(0, 10);
        try {
            sessionStorage.setItem('cultura_completada_hoy_' + hoyStr, 'true');
        } catch (e) { }

        if (hintContainer) {
            hintContainer.innerHTML = `
                <div class="quiz-hint-box" style="background:#f0fdf4; border-color:#86efac;">
                    <div class="quiz-hint-icon" style="color:#16a34a;"><i class="fas fa-check-circle"></i></div>
                    <div class="quiz-hint-text" style="color:#14532d;">
                        <strong>¡Excelente respuesta!</strong> Has validado la identidad corporativa de hoy.
                    </div>
                </div>
            `;
        }

        setTimeout(() => {
            // Pantalla de Desbloqueo y Éxito
            const mainContent = document.getElementById('mainContent');
            if (mainContent) {
                mainContent.innerHTML = `
                    <div class="page" style="padding-bottom: 30px;">
                        <div class="tcontrol-quiz-container">
                            <div class="tcontrol-quiz-card">
                                <div class="quiz-success-unlocked">
                                    <div class="quiz-trophy-icon">
                                        <i class="fas fa-utensils"></i>
                                    </div>
                                    <h3 style="font-size:18px; font-weight:800; color:#0f172a; margin-bottom:6px;">¡Cultura Tcontrol Reforzada!</h3>
                                    <p style="font-size:12.5px; color:#64748b; margin:0 0 16px 0; max-width:320px; line-height:1.4;">
                                        Identidad validada con éxito. Cargando el menú de hoy...
                                    </p>
                                    <div class="spinner-border text-danger" style="width:24px; height:24px; border-width:2.5px;" role="status"></div>
                                </div>
                            </div>
                        </div>
                    </div>
                `;
            }
            setTimeout(() => {
                renderAlmuerzoPage();
            }, 650);
        }, 450);
    } else {
        // Respuesta Incorrecta: Efecto de error y mostrar pista pedagógica
        if (btn) {
            btn.classList.add('wrong');
            setTimeout(() => {
                btn.classList.remove('wrong');
            }, 600);
        }

        if (hintContainer) {
            hintContainer.innerHTML = `
                <div class="quiz-hint-box">
                    <div class="quiz-hint-icon"><i class="fas fa-lightbulb"></i></div>
                    <div class="quiz-hint-text">
                        ${q.pista || 'Revisa con atención los principios de Tcontrol e inténtalo de nuevo.'}
                    </div>
                </div>
            `;
        }
    }
}
window.responderQuizAlmuerzo = responderQuizAlmuerzo;

// Helper: Determina si el colaborador pertenece al área o cargo de Taller
function esUsuarioTaller(emp) {
    if (!emp) return false;
    const a = (emp.area || '').toString().trim().toUpperCase()
        .normalize("NFD").replace(/[\u0300-\u036f]/g, "");
    const c = (emp.cargo || '').toString().trim().toUpperCase()
        .normalize("NFD").replace(/[\u0300-\u036f]/g, "");
    return a.includes('TALLER') || c.includes('TALLER');
}
window.esUsuarioTaller = esUsuarioTaller;

// Almuerzo extra para el mismo día: hasta las 09:30 para todos; los Sup. Admin (1058 o rol con ADMIN) hasta las 11:00.
// La misma regla la valida firebase_backend.js (crearSolicitudInvitado) con la ficha de Firestore.
const LIMITE_EXTRA_MIN = 570;        // 09:30
const LIMITE_EXTRA_ADMIN_MIN = 660;  // 11:00
function esSupAdminAlmuerzo(emp) {
    if (!emp) return false;
    if (String(emp.id) === '1058') return true;
    if (window._supAdminAlm === true) return true;
    return String(emp.supervisor || '').toUpperCase().includes('ADMIN') || String(emp.rol || '').toUpperCase().includes('ADMIN');
}
function limiteAlmuerzoExtra(emp) {
    const admin = esSupAdminAlmuerzo(emp);
    return { min: admin ? LIMITE_EXTRA_ADMIN_MIN : LIMITE_EXTRA_MIN, texto: admin ? '11:00' : '09:30', admin };
}
// La sesión guardada puede no traer el rol: se consulta la ficha una vez y se repinta si es Sup. Admin
function verificarSupAdminAlmuerzo(emp) {
    if (window._supAdminAlm !== undefined || !emp || !emp.id || typeof db === 'undefined' || !db) return;
    window._supAdminAlm = false;
    db.collection('empleados').doc(String(emp.id)).get().then(d => {
        const x = d.exists ? (d.data() || {}) : {};
        const rol = String(x.supervisor || '') + ' ' + String(x.rol || '');
        if (rol.toUpperCase().includes('ADMIN')) {
            window._supAdminAlm = true;
            if (typeof currentPage !== 'undefined' && currentPage === 'almuerzo') renderAlmuerzoPage();
        }
    }).catch(() => { window._supAdminAlm = undefined; });
}

// ===== Entrega del almuerzo: la marca el colaborador y Catering la ve en vivo (consumo_almuerzos) =====
const ENTREGA_DESDE_MIN = 12 * 60;   // 12:00
const ENTREGA_HASTA_MIN = 15 * 60;   // 15:00
let entregaHoy = { clave: '', estado: 'cargando', hora: '' };
let desuscribirEntrega = null;
let timerEntrega = null;

function escucharEntrega() {
    const clave = `${empleado.id}_${window.FirebaseBackend._hoyStr()}`;
    if (entregaHoy.clave === clave && desuscribirEntrega) return;
    if (desuscribirEntrega) desuscribirEntrega();
    entregaHoy = { clave: clave, estado: 'cargando', hora: '' };
    desuscribirEntrega = window.db.collection('consumo_almuerzos').doc(clave).onSnapshot({ includeMetadataChanges: true }, doc => {
        // "entregado" solo cuando el servidor confirmó; antes queda "guardando"
        entregaHoy.estado = !doc.exists ? 'pendiente' : (doc.metadata.hasPendingWrites ? 'guardando' : 'entregado');
        entregaHoy.hora = doc.exists ? String(doc.data().hora || '').slice(0, 5) : '';
        pintarEntrega();
    }, err => {
        console.warn('No se pudo consultar la entrega del almuerzo:', err);
        desuscribirEntrega = null;
        entregaHoy.estado = 'error';
        pintarEntrega();
    });
}

function entregaInnerHtml() {
    const nota = t => `<div style="font-size:12px; color:#64748b; font-weight:600;">${t}</div>`;
    if (entregaHoy.estado === 'entregado') {
        return `<div style="font-size:15px; font-weight:800; color:#15803d;"><i class="fas fa-check-circle"></i> Almuerzo entregado${entregaHoy.hora ? ' · ' + entregaHoy.hora : ''}</div>`;
    }
    if (entregaHoy.estado === 'guardando') return nota('<i class="fas fa-sync fa-spin"></i> Guardando… se confirmará al haber conexión.');
    if (entregaHoy.estado === 'cargando') return nota('Consultando tu almuerzo…');
    if (entregaHoy.estado === 'error') return nota('No se pudo consultar la entrega.') + '<button class="btn btn-sm btn-outline-secondary mt-2" onclick="renderAlmuerzoPage()">Reintentar</button>';

    const ahora = new Date();
    const min = ahora.getHours() * 60 + ahora.getMinutes();
    if (min >= ENTREGA_HASTA_MIN) return nota('El registro de entrega de hoy cerró a las 15:00.');
    const antes = min < ENTREGA_DESDE_MIN;
    return `<button class="btn btn-success w-100" ${antes ? 'disabled' : 'onclick="window.marcarEntregaAlmuerzo()"'} style="font-size:15px; font-weight:800; padding:12px; border-radius:12px;">
            <i class="fas fa-utensils"></i> Ya recibí mi almuerzo
        </button>` + (antes ? '<div style="margin-top:6px;">' + nota('Se habilita desde las 12:00.') + '</div>' : '');
}

function pintarEntrega() {
    const el = document.getElementById('entregaAlmuerzo');
    if (el) el.innerHTML = entregaInnerHtml();
}

// Solo para quien eligió almorzar en planta (los mismos que ve Catering)
function tarjetaEntregaHtml(almuerzo) {
    if (!['SI', 'PLANTA'].includes(almuerzo) || !window.db || !window.FirebaseBackend || !empleado.id) return '';
    escucharEntrega();
    // Si la pantalla quedó abierta antes de las 12:00, el botón se habilita solo
    clearTimeout(timerEntrega);
    const ahora = new Date();
    const faltan = new Date(ahora.getFullYear(), ahora.getMonth(), ahora.getDate(), 12, 0, 1) - ahora;
    if (faltan > 0) timerEntrega = setTimeout(pintarEntrega, faltan);
    return `<div class="glass-card text-center mb-3" id="entregaAlmuerzo" style="border-radius:16px; padding:14px; background:white; border:1px solid #e2e8f0;">${entregaInnerHtml()}</div>`;
}

window.marcarEntregaAlmuerzo = function () {
    if (!confirm('¿Confirmas que ya recibiste tu almuerzo?')) return;
    window.FirebaseBackend.marcarAlmuerzoConsumido({ empleadoId: String(empleado.id), nombre: empleado.nombre })
        .then(() => mostrarToast('Entrega registrada. ¡Buen provecho!', 'success'))
        .catch(e => {
            console.error('Error al registrar la entrega del almuerzo:', e);
            mostrarToast('No se pudo registrar la entrega. Intenta de nuevo.', 'error');
        });
};

function renderAlmuerzoPage() {
    const mainContent = document.getElementById('mainContent');
    const esCumpleanosHoy = esCumpleanos(empleado.fechaNacimiento);
    const almuerzo = empleado.almuerzo || estado.almuerzo;

    const ahora = new Date();
    const minDia = ahora.getHours() * 60 + ahora.getMinutes();
    const esDespuesDeAlmuerzo = minDia > 840; // Después de las 14:00

    const diasSemanaNombres = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'];
    const diasSemanaKeys = ['domingo', 'lunes', 'martes', 'miercoles', 'jueves', 'viernes', 'sabado'];
    const hoyIdx = ahora.getDay();
    const hoyNombre = diasSemanaNombres[hoyIdx];
    const hoyKey = diasSemanaKeys[hoyIdx];

    // Cargar menú semanal si no existe
    if (!menuSemanal) {
        mainContent.innerHTML = `
                <div class="page" style="padding-bottom: 30px; min-height: 250px;">
                    ${typeof tcEsq === 'function' ? tcEsq('tarjetas', 3) : '<div class="spinner-border text-primary mb-2" role="status" style="width: 28px; height: 28px; border-width: 3px;"></div>'}
                    <p class="text-muted small text-center" style="font-weight: 500; margin-top: 10px;">Cargando planificación de menú...</p>
                </div>
                `;
        jsonpRequest({ accion: 'obtenerMenuSemanal' }).then(res => {
            if (res && !res.error) {
                menuSemanal = res;
                renderAlmuerzoPage();
            } else {
                mainContent.innerHTML = `
                        <div class="page" style="padding-bottom: 30px;">
                            <div class="glass-card text-center p-4">
                                <div style="font-size: 32px; margin-bottom: 10px;">⚠️</div>
                                <h6 class="fw-bold mb-2">Error al Cargar Menú</h6>
                                <p class="text-muted small">${res?.error || 'No se pudo conectar con el servidor'}</p>
                                <button class="btn btn-sm btn-primary" onclick="renderAlmuerzoPage()" style="font-size:11px;">Reintentar</button>
                            </div>
                        </div>
                        `;
            }
        }).catch(e => {
            console.error("Error al cargar menú:", e);
        });
        return;
    }

    const hoyMenu = menuSemanal[hoyKey] || { sopa: '', plato: '', jugo: '', postre: '' };

    let cardEstadoAlmuerzoHTML = '';

    if (almuerzo === 'NO' || almuerzo === 'FUERA') {
        // ESCENARIO ANIMADO: ALMUERZO FUERA DE PLANTA (TEMA ROJO + POPUP TO LANDING ENTRANCE)
        cardEstadoAlmuerzoHTML = `
            <div class="lunch-assembly-ad theme-no lunch-popup-entrance" id="lunchAssemblyAd">
                <div class="lunch-ad-ambient-glow"></div>

                <div class="lunch-ad-header">
                    <div class="lunch-ad-status-pill">
                        <span class="lunch-ad-beacon"></span>
                        <span>🏠 ALMUERZO FUERA DE PLANTA</span>
                    </div>
                </div>

                <!-- Animación de Almuerzo Fuera: Lunchbox / To-Go Packing en bucle -->
                <div class="outside-assembly-scene">
                    <div class="outside-lunchbox-box">
                        <div class="outside-item outside-item-1" title="Almuerzo">
                            <div class="outside-icon-wrapper">🥪</div>
                        </div>
                        <div class="outside-item outside-item-2" title="Bebida">
                            <div class="outside-icon-wrapper">☕</div>
                        </div>
                        <div class="outside-item outside-item-3" title="Fruta">
                            <div class="outside-icon-wrapper">🍎</div>
                        </div>
                    </div>
                </div>

                <!-- Banner de Buen Provecho -->
                <div class="buen-provecho-banner">
                    <span class="bp-sparkle">✨</span>
                    <span class="bp-text">¡Buen Provecho en tu Jornada!</span>
                    <span class="bp-sparkle">✨</span>
                </div>
            </div>
        `;
    } else {
        // ESCENARIO ANIMADO: CHEF SIRVIENDO ALMUERZO EN 4 TIEMPOS (POPUP TO LANDING ENTRANCE)
        const isPlanta = (almuerzo === 'SI' || almuerzo === 'PLANTA');
        const themeClass = esCumpleanosHoy ? 'theme-cumple' : isPlanta ? 'theme-si' : 'theme-pendiente';
        const pillClass = isPlanta ? 'pill-planta-confirmado' : '';
        const pillText = esCumpleanosHoy ? '🎂 ¡Feliz Cumpleaños!' : isPlanta ? '🍽️ ALMUERZO EN PLANTA CONFIRMADO' : '⏳ RESERVA PENDIENTE';
        const bpText = esCumpleanosHoy ? '¡Feliz Cumpleaños y Buen Provecho!' : '¡Buen Provecho!';

        cardEstadoAlmuerzoHTML = `
            <div class="lunch-assembly-ad ${themeClass} lunch-popup-entrance" id="lunchAssemblyAd">
                <div class="lunch-ad-ambient-glow"></div>

                <div class="lunch-ad-header">
                    <div class="lunch-ad-status-pill ${pillClass}">
                        <span class="lunch-ad-beacon"></span>
                        <span>${pillText}</span>
                    </div>
                </div>

                <!-- Escenario Culinario del Chef sirviendo en 4 tiempos -->
                <div class="chef-kitchen-stage">
                    <!-- Chef animado con globo de acción -->
                    <div class="chef-avatar-wrapper">
                        <span class="chef-character">👨‍🍳</span>
                        <div class="chef-action-bubble">
                            <span class="bubble-act act-1">🥣 Sirviendo la sopa...</span>
                            <span class="bubble-act act-2">🍱 Sirviendo el plato fuerte...</span>
                            <span class="bubble-act act-3">🧃 Sirviendo la bebida...</span>
                            <span class="bubble-act act-4">✨ ¡Listo para disfrutar!</span>
                        </div>
                    </div>

                    <!-- Mostrador con los 3 tiempos de servicio -->
                    <div class="kitchen-counter-tray">
                        <!-- 1. Plato hondo de porcelana: Sirve la sopa -->
                        <div class="counter-station station-soup" title="1. Plato hondo: Sopa">
                            <div class="deep-soup-plate">
                                <div class="soup-liquid-pool">
                                    <span class="soup-herb">🌿</span>
                                </div>
                                <div class="soup-ladle-motion">🥄</div>
                                <div class="soup-steam-waves">
                                    <span class="steam-line"></span>
                                    <span class="steam-line"></span>
                                </div>
                            </div>
                        </div>

                        <!-- 2. Plato largo: Sirve el plato fuerte directamente sobre el plato -->
                        <div class="counter-station station-main" title="2. Plato largo: Plato Fuerte">
                            <div class="long-platter-dish">
                                <div class="platter-food food-rice" title="Arroz">🍚</div>
                                <div class="platter-food food-meat" title="Plato Fuerte">🥩</div>
                                <div class="platter-food food-salad" title="Ensalada">🥗</div>
                                <span class="platter-sparkle">✨</span>
                            </div>
                        </div>

                        <!-- 3. Dispensador de jugos: Sirve la bebida -->
                        <div class="counter-station station-juice" title="3. Dispensador y Vaso de Jugo">
                            <div class="juice-dispenser-unit">
                                <div class="dispenser-tank">
                                    <div class="dispenser-fluid"></div>
                                </div>
                                <div class="dispenser-spout">
                                    <div class="juice-pour-stream"></div>
                                </div>
                            </div>
                            <div class="dispenser-glass">
                                <div class="glass-liquid-fill"></div>
                                <span class="glass-ice-straw">🥤</span>
                            </div>
                        </div>
                    </div>
                </div>

                <!-- 4. Finalmente se muestra el mensaje de buen provecho -->
                <div class="buen-provecho-banner">
                    <span class="bp-sparkle">✨</span>
                    <span class="bp-text">${bpText}</span>
                    <span class="bp-sparkle">✨</span>
                </div>
            </div>
        `;
    }

    // Botones de acción / edición
    let accionesAlmuerzoHTML = '';
    const motivoSinAlmuerzo = esCumpleanosHoy ? '' : motivoNoPuedeElegirAlmuerzo();
    if (motivoSinAlmuerzo) {
        accionesAlmuerzoHTML = `${avisoAlmuerzoFindeHtml()}
                <div style="font-size: 12px; text-align: left; color: #92400e; font-weight: 600; margin-bottom: 15px; background: #fffbeb; padding: 10px 12px; border-radius: 12px; border: 1.5px solid #fcd34d; line-height: 1.4;">
                    <i class="fas fa-map-marker-alt"></i> ${motivoSinAlmuerzo}
                </div>`;
    } else if (!esCumpleanosHoy) {
        if (!horaLimiteAlmuerzoPasada()) {
            accionesAlmuerzoHTML = `
                    <div class="glass-card text-center mb-3" style="border-radius: 16px; padding: 15px; background: rgba(255,255,255,0.8); border: 1px solid #e2e8f0; box-shadow: 0 4px 12px rgba(0,0,0,0.02);">
                        <p class="text-muted small mb-2" style="font-weight: 600;">¿Dónde vas a almorzar hoy?</p>
                        <div style="display: flex; gap: 10px; justify-content: center; max-width: 320px; margin: 0 auto;">
                            <button class="btn btn-sm ${almuerzo === 'SI' || almuerzo === 'PLANTA' ? 'btn-success' : 'btn-outline-success'} w-100" onclick="window.registrarAlmuerzoTab('SI')" style="font-size:12.5px; font-weight:700; padding:10px; border-radius:10px;">
                                🏢 En Planta
                            </button>
                            <button class="btn btn-sm ${almuerzo === 'NO' || almuerzo === 'FUERA' ? 'btn-danger' : 'btn-outline-danger'} w-100" onclick="window.registrarAlmuerzoTab('NO')" style="font-size:12.5px; font-weight:700; padding:10px; border-radius:10px;">
                                🏠 Fuera
                            </button>
                        </div>
                        ${avisoAlmuerzoFindeHtml()}
                    </div>
                    `;
        } else if (entregaHoy && entregaHoy.estado === 'entregado') {
            accionesAlmuerzoHTML = avisoAlmuerzoFindeHtml();   // ya lo recibió: no hace falta recordar que los cambios se cerraron
        } else {
            accionesAlmuerzoHTML = `${avisoAlmuerzoFindeHtml()}
                    <div style="font-size: 11px; text-align: center; color: #64748b; font-weight: 600; margin-bottom: 15px; background: #f8fafc; padding: 8px; border-radius: 10px; border: 1px solid #e2e8f0;">
                        <i class="fas fa-lock"></i> ${['SI', 'PLANTA'].includes(almuerzo) ? 'Quedaste en «En planta». Los cambios se cerraron a las 09:30.'
                            : ['NO', 'FUERA'].includes(almuerzo) ? 'Quedaste en «Fuera». Los cambios se cerraron a las 09:30.'
                                : 'No elegiste antes de las 09:30. La app te lo preguntará entre las 12:25 y las 14:00.'}
                    </div>
                    `;
        }
    }

    // ===== SECCIÓN DE ATENCIÓN A INVITADOS (ALMUERZOS EXTRA Y REFRIGERIOS) =====
    // No disponible para colaboradores de Taller
    let seccionInvitadosHTML = '';
    const esTaller = esUsuarioTaller(empleado);

    if (!esTaller) {
        const ahoraMin = ahora.getHours() * 60 + ahora.getMinutes();
        verificarSupAdminAlmuerzo(empleado);
        const limExtra = limiteAlmuerzoExtra(empleado);
        const almuerzoExtraHoyAbierto = ahoraMin <= limExtra.min; // 09:30 (Sup. Admin 11:00)
        const refrigerioSanducheHoyAbierto = ahoraMin <= 520; // 08:40
        const hoyStr = (typeof getLocalHoyStr === 'function') ? getLocalHoyStr() : new Date().toISOString().slice(0, 10);

        if (window._misSolicitudesInvitadosHoy === undefined && empleado && empleado.id) {
            window._misSolicitudesInvitadosHoy = [];
            jsonpRequest({
                accion: 'obtenerSolicitudesInvitados',
                fechaDesde: hoyStr,
                empleadoId: empleado.id
            }).then(res => {
                if (res && res.ok && res.solicitudes) {
                    window._misSolicitudesInvitadosHoy = res.solicitudes;
                    if (typeof currentPage !== 'undefined' && currentPage === 'almuerzo') {
                        renderAlmuerzoPage();
                    }
                }
            }).catch(e => console.warn("Error cargando solicitudes invitados:", e));
        }

        const misSolicitudes = (window._misSolicitudesInvitadosHoy || []).filter(s => s.estado !== 'CANCELADO');
        let listaSolicitudesHTML = '';
        if (misSolicitudes.length > 0) {
            listaSolicitudesHTML = `
                <div style="margin-top: 14px; border-top: 1px dashed #e2e8f0; padding-top: 12px;">
                    <div style="font-size: 11px; font-weight: 750; color: #475569; text-transform: uppercase; margin-bottom: 8px; display: flex; justify-content: space-between; align-items: center;">
                        <span><i class="fas fa-calendar-check text-primary"></i> Mis Solicitudes Programadas (${misSolicitudes.length})</span>
                    </div>
                    <div style="display: flex; flex-direction: column; gap: 8px;">
                        ${misSolicitudes.map(s => {
                            const isAlm = s.tipoSolicitud === 'ALMUERZO_EXTRA' || s.subtipo === 'ALMUERZO_EXTRA';
                            const badgeIcon = isAlm ? '🍱' : (s.subtipo === 'REFRIGERIO_GALLETAS' ? '🍪' : '🥪');
                            const badgeLabel = isAlm ? 'Almuerzo Extra' : (s.subtipo === 'REFRIGERIO_GALLETAS' ? 'Break Galletas' : 'Sánduche');
                            const badgeBg = isAlm ? '#eff6ff' : (s.subtipo === 'REFRIGERIO_GALLETAS' ? '#fefce8' : '#ecfdf5');
                            const badgeColor = isAlm ? '#1d4ed8' : (s.subtipo === 'REFRIGERIO_GALLETAS' ? '#a16207' : '#047857');
                            
                            const esMismoDia = (s.fecha === hoyStr);
                            const esFuturo = (s.fecha > hoyStr);
                            const puedeCancelar = esFuturo || (isAlm ? almuerzoExtraHoyAbierto : (s.subtipo === 'REFRIGERIO_SANDUCHE' ? refrigerioSanducheHoyAbierto : true));
                            const fechaBadge = esMismoDia ? 'Hoy' : (s.fecha || 'Hoy');

                            return `
                                <div style="background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 12px; padding: 10px 12px; display: flex; justify-content: space-between; align-items: center; gap: 10px;">
                                    <div style="flex: 1; min-width: 0;">
                                        <div style="display: flex; align-items: center; gap: 6px; margin-bottom: 3px; flex-wrap: wrap;">
                                            <span style="font-size: 11px; font-weight: 700; background: ${badgeBg}; color: ${badgeColor}; padding: 2px 7px; border-radius: 6px;">${badgeIcon} ${badgeLabel} (x${s.cantidad})</span>
                                            <span style="font-size: 11px; font-weight: 700; background: ${esMismoDia ? '#e0f2fe' : '#fef3c7'}; color: ${esMismoDia ? '#0369a1' : '#b45309'}; padding: 2px 6px; border-radius: 6px;">
                                                <i class="fas fa-calendar-day"></i> ${fechaBadge}
                                            </span>
                                            <span style="font-size: 11px; color: #64748b;"><i class="fas fa-clock"></i> ${s.hora || ''}</span>
                                        </div>
                                        <div style="font-size: 12px; font-weight: 600; color: #1e293b; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">
                                            ${s.invitado || 'Invitado'} ${s.empresa ? '· ' + s.empresa : ''}
                                        </div>
                                        ${s.horaServicio ? `<div style="font-size: 11px; color: #64748b;">Hora req: <strong>${s.horaServicio}</strong></div>` : ''}
                                    </div>
                                    <div style="display: flex; align-items: center; gap: 6px;">
                                        ${isAlm && s.ticket ? `
                                            <button onclick="window.verTicketAlmuerzo('${s.id}')" title="Ticket del invitado" style="border: none; background: #dbeafe; color: #1d4ed8; border-radius: 8px; height: 26px; padding: 0 8px; display: flex; align-items: center; gap: 4px; cursor: pointer; font-size: 11px; font-weight: 700;">
                                                <i class="fas fa-ticket-alt"></i> Ticket
                                            </button>
                                        ` : ''}
                                        <span style="font-size: 11px; font-weight: 700; padding: 3px 8px; border-radius: 20px; background: ${s.estado === 'CONFIRMADO' ? '#dcfce7' : '#fef9c3'}; color: ${s.estado === 'CONFIRMADO' ? '#15803d' : '#854d0e'};">
                                            ${s.estado === 'CONFIRMADO' ? '✓ Confirmado' : '⏳ Solicitado'}
                                        </span>
                                        ${puedeCancelar ? `
                                            <button onclick="window.cancelarSolicitudInvitado('${s.id}', '${s.subtipo || s.tipoSolicitud}')" title="Cancelar Solicitud" style="border: none; background: #fee2e2; color: #dc2626; border-radius: 8px; width: 26px; height: 26px; display: flex; align-items: center; justify-content: center; cursor: pointer; font-size: 11px;">
                                                <i class="fas fa-times"></i>
                                            </button>
                                        ` : ''}
                                    </div>
                                </div>
                            `;
                        }).join('')}
                    </div>
                </div>
            `;
        }

        seccionInvitadosHTML = `
            <div class="glass-card mb-3" style="border-radius: 20px; padding: 16px; background: white; border: 1px solid #e2e8f0; box-shadow: 0 4px 12px rgba(0,0,0,0.02);">
                <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 12px; border-bottom: 1.5px solid #f1f5f9; padding-bottom: 8px;">
                    <h6 class="fw-bold mb-0" style="color: #0f172a; font-size: 13.5px; display: flex; align-items: center; gap: 7px;">
                        <span style="font-size: 16px;">🤝</span> Atención a Invitados y Visitas
                    </h6>
                    <span style="font-size: 11px; color: #64748b; font-weight: 600; background: #f8fafc; border: 1px solid #e2e8f0; padding: 2px 8px; border-radius: 12px;">Catering</span>
                </div>

                <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 10px;">
                    <!-- Tarjeta 1: Almuerzos Extra -->
                    <div style="background: #f8fafc; border: 1px solid ${almuerzoExtraHoyAbierto ? '#bfdbfe' : '#e2e8f0'}; border-radius: 14px; padding: 12px; display: flex; flex-direction: column; justify-content: space-between; position: relative;">
                        <div>
                            <div style="display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 4px;">
                                <span style="font-size: 22px;">🍱</span>
                                <span style="font-size: 11px; font-weight: 750; padding: 2px 6px; border-radius: 6px; background: ${almuerzoExtraHoyAbierto ? '#dbeafe' : '#f1f5f9'}; color: ${almuerzoExtraHoyAbierto ? '#1e40af' : '#64748b'};">
                                    ${almuerzoExtraHoyAbierto ? 'HOY HASTA ' + limExtra.texto : 'HOY CERRADO · ANTICIPADO'}
                                </span>
                            </div>
                            <div style="font-weight: 700; font-size: 12.5px; color: #0f172a; line-height: 1.2; margin-bottom: 3px;">Almuerzo Extra</div>
                            <p style="font-size: 11px; color: #64748b; margin: 0 0 8px 0; line-height: 1.3;">Para visitas o clientes en planta</p>
                        </div>
                        <button class="btn btn-sm btn-primary" 
                            onclick="window.abrirModalSolicitudInvitado('ALMUERZO_EXTRA')" 
                            style="font-size: 11px; font-weight: 700; padding: 7px; border-radius: 8px; width: 100%; display: flex; align-items: center; justify-content: center; gap: 5px;">
                            <i class="fas fa-plus-circle"></i>
                            <span>${almuerzoExtraHoyAbierto ? 'Solicitar' : 'Solicitar Anticipado'}</span>
                        </button>
                    </div>

                    <!-- Tarjeta 2: Refrigerios -->
                    <div style="background: #f8fafc; border: 1px solid #fed7aa; border-radius: 14px; padding: 12px; display: flex; flex-direction: column; justify-content: space-between;">
                        <div>
                            <div style="display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 4px;">
                                <span style="font-size: 22px;">🥪</span>
                                <span style="font-size: 11px; font-weight: 750; padding: 2px 6px; border-radius: 6px; background: ${refrigerioSanducheHoyAbierto ? '#ffedd5' : '#fef3c7'}; color: ${refrigerioSanducheHoyAbierto ? '#9a3412' : '#b45309'};">
                                    ${refrigerioSanducheHoyAbierto ? 'SÁNDUCHE HOY 08:40' : 'ANTICIPADO / GALLETAS'}
                                </span>
                            </div>
                            <div style="font-weight: 700; font-size: 12.5px; color: #0f172a; line-height: 1.2; margin-bottom: 3px;">Refrigerios</div>
                            <p style="font-size: 11px; color: #64748b; margin: 0 0 8px 0; line-height: 1.3;">
                                ${refrigerioSanducheHoyAbierto ? 'Sánduches u otras opciones' : 'Anticipados o Break con Galletas'}
                            </p>
                        </div>
                        <button class="btn btn-sm" 
                            onclick="window.abrirModalSolicitudInvitado('REFRIGERIO')" 
                            style="background: #f97316; color: white; border: none; font-size: 11px; font-weight: 700; padding: 7px; border-radius: 8px; width: 100%; display: flex; align-items: center; justify-content: center; gap: 5px;">
                            <i class="fas fa-plus-circle"></i>
                            <span>Solicitar</span>
                        </button>
                    </div>
                </div>

                <!-- Listado de solicitudes realizadas hoy por el colaborador -->
                ${listaSolicitudesHTML}
            </div>
        `;
    }

    mainContent.innerHTML = `
            <div class="page" style="padding-bottom: 30px; animation: fadeIn 0.35s ease;">
                <!-- Encabezado de Página -->
                <div class="glass-card d-flex justify-content-between align-items-center" style="padding: 12px 16px; border-radius: 16px; background: rgba(255,255,255,0.9); box-shadow: 0 2px 10px rgba(0,0,0,0.02); border: 1px solid rgba(255,255,255,0.7); flex-shrink: 0; margin-bottom: 12px;">
                    <h5 class="fw-bold mb-0" style="font-size: 15px; color: #0f172a; display: flex; align-items: center; gap: 8px;">
                        <i class="fas fa-utensils text-primary" style="font-size: 16px;"></i> Planificación de Almuerzo
                    </h5>
                </div>

                ${window.TcPestanas.barra('almuerzo', [
        { id: 'hoy', texto: 'Hoy', icono: 'fa-utensils' },
        ...(seccionInvitadosHTML ? [{ id: 'invitados', texto: 'Invitados', icono: 'fa-user-group' }] : []),
        { id: 'semana', texto: 'Menú semanal', icono: 'fa-calendar-week' }])}

                <!-- Pestaña Hoy: tu estado, acciones y el menú de hoy -->
                <div data-pest="hoy">
                ${cardEstadoAlmuerzoHTML}
                ${tarjetaEntregaHtml(almuerzo)}
                ${accionesAlmuerzoHTML}
                </div>

                <!-- Pestaña Invitados y visitas -->
                <div data-pest="invitados">
                ${seccionInvitadosHTML}
                </div>

                <!-- Menú del Día -->
                <div class="glass-card mb-3" data-pest="hoy" style="border-radius: 20px; padding: 18px 16px; background: white; border: 1px solid #e2e8f0; box-shadow: 0 4px 12px rgba(0,0,0,0.02);">
                    <h6 class="fw-bold mb-3" style="color:#0f172a; font-size:14px; display:flex; align-items:center; gap:6px; border-bottom:1.5px solid #f1f5f9; padding-bottom:6px; margin:0 0 12px 0;">
                        <i class="fas fa-utensils text-warning"></i> Menú de Hoy (${hoyNombre})
                    </h6>
                    <div style="display:flex; flex-direction:column; gap:10px;">
                        <div style="display:flex; gap:10px; align-items:center;">
                            <span style="font-size:22px; width:28px; text-align:center;">🍜</span>
                            <div>
                                <span style="font-size:11px; font-weight:700; color:#64748b; text-transform:uppercase; display:block; line-height:1;">Sopa</span>
                                <span style="font-size:13px; font-weight:600; color:#334155;">${hoyMenu.sopa || 'No planificado'}</span>
                            </div>
                        </div>
                        <div style="display:flex; gap:10px; align-items:center;">
                            <span style="font-size:22px; width:28px; text-align:center;">🥩</span>
                            <div>
                                <span style="font-size:11px; font-weight:700; color:#64748b; text-transform:uppercase; display:block; line-height:1;">Plato Fuerte</span>
                                <span style="font-size:13px; font-weight:600; color:#334155;">${hoyMenu.plato || 'No planificado'}</span>
                            </div>
                        </div>
                        <div style="display:flex; gap:10px; align-items:center;">
                            <span style="font-size:22px; width:28px; text-align:center;">🥤</span>
                            <div>
                                <span style="font-size:11px; font-weight:700; color:#64748b; text-transform:uppercase; display:block; line-height:1;">Bebida</span>
                                <span style="font-size:13px; font-weight:600; color:#334155;">${hoyMenu.jugo || 'No planificado'}</span>
                            </div>
                        </div>
                    </div>
                </div>

                <!-- Menú de la Semana -->
                <div class="glass-card mb-3" data-pest="semana" style="border-radius: 20px; padding: 18px 16px; background: white; border: 1px solid #e2e8f0; box-shadow: 0 4px 12px rgba(0,0,0,0.02);">
                    <h6 class="fw-bold mb-3" style="color:#0f172a; font-size:14px; display:flex; align-items:center; gap:6px; border-bottom:1.5px solid #f1f5f9; padding-bottom:6px; margin:0 0 12px 0;">
                        <i class="fas fa-calendar-alt text-primary"></i> Menú de la Semana
                    </h6>
                    <div style="display:flex; flex-direction:column; gap:8px;">
                        ${diasSemanaNombres.map((name, idx) => {
        if (idx === 0) return ''; // Omitir domingo
        const key = diasSemanaKeys[idx];
        const dMenu = menuSemanal[key] || {};
        const isToday = idx === hoyIdx;
        return `
                                <div style="padding: 8px 10px; border-radius: 10px; background: ${isToday ? '#f0f9ff' : '#f8fafc'}; border: 1px solid ${isToday ? '#bae6fd' : '#e2e8f0'};">
                                    <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:4px;">
                                        <span style="font-size:12.5px; font-weight:700; color:${isToday ? '#0284c7' : '#334155'};">${name}</span>
                                        ${isToday ? '<span style="font-size:11px; background:#0284c7; color:white; padding:1px 6px; border-radius:6px; font-weight:700;">HOY</span>' : ''}
                                    </div>
                                    <div style="font-size:11.5px; color:#64748b; display:flex; flex-direction:column; gap:2px; line-height:1.3; padding-left:2px;">
                                        <span>🥩 <strong>Plato:</strong> ${dMenu.plato || 'No planificado'}</span>
                                        <span>🍜 <strong>Sopa:</strong> ${dMenu.sopa || 'No planificado'}</span>
                                    </div>
                                </div>
                            `;
    }).join('')}
                    </div>
                </div>
            </div>
            `;
    window.TcPestanas.montar(mainContent, 'almuerzo');
    ajustarLayout();
}

window.registrarAlmuerzoTab = async function (opcion) {
    const motivo = motivoNoPuedeElegirAlmuerzo();
    if (motivo) { mostrarToast(motivo, 'warning'); renderAlmuerzoPage(); return; }
    showLoading(true);
    try {
        const res = await window.FirebaseBackend.elegirAlmuerzo(opcion, posicion);
        if (res && res.ok !== false) {
            mostrarToast("Opción de almuerzo guardada", "success");
            empleado.almuerzo = opcion;
            estado.almuerzo = opcion;
            renderAlmuerzoPage();
        } else {
            mostrarToast("Error al guardar: " + (res?.error || "Desconocido"), "error");
        }
    } catch (error) {
        console.error("Error registrando almuerzo:", error);
        mostrarToast("Error de conexión", "error");
    } finally {
        showLoading(false);
    }
};

// ============================================================
// ============================================================
// FUNCIONES Y MODALES DE SOLICITUD DE INVITADOS (ALMUERZOS Y REFRIGERIOS)
// ============================================================
window.abrirModalSolicitudInvitado = function (tipo) {
    if (typeof esUsuarioTaller === 'function' && esUsuarioTaller(empleado)) {
        mostrarToast("Esta opción no está habilitada para personal de Taller.", "warning");
        return;
    }

    const ahora = new Date();
    const hoyStr = (typeof getLocalHoyStr === 'function') ? getLocalHoyStr() : ahora.toISOString().slice(0, 10);
    const manana = new Date(ahora.getTime() + 86400000);
    const mananaStr = getLocalHoyStr(manana);

    const minDia = ahora.getHours() * 60 + ahora.getMinutes();
    const almuerzoExtraHoyAbierto = minDia <= limiteAlmuerzoExtra(empleado).min; // 09:30 (Sup. Admin 11:00)

    // Si para hoy ya cerró el almuerzo extra, sugerir mañana por defecto
    const fechaInicial = (tipo === 'ALMUERZO_EXTRA' && !almuerzoExtraHoyAbierto) ? mananaStr : hoyStr;

    let existingModal = document.getElementById('modalSolicitudInvitado');
    if (existingModal) existingModal.remove();

    const isAlm = (tipo === 'ALMUERZO_EXTRA');
    const modalHTML = `
        <div id="modalSolicitudInvitado" class="almuerzo-modal-overlay" onclick="if(event.target === this) window.cerrarModalSolicitudInvitado()">
            <div class="almuerzo-modal-card" style="max-width: 390px; text-align: left; padding: 22px 20px;">
                <button class="almuerzo-modal-close" onclick="window.cerrarModalSolicitudInvitado()">&times;</button>
                
                <div style="display: flex; align-items: center; gap: 10px; margin-bottom: 14px; border-bottom: 1.5px solid #f1f5f9; padding-bottom: 10px;">
                    <div style="font-size: 26px; width: 42px; height: 42px; border-radius: 12px; background: ${isAlm ? '#eff6ff' : '#fff7ed'}; display: flex; align-items: center; justify-content: center;">
                        ${isAlm ? '🍱' : '🥪'}
                    </div>
                    <div>
                        <h6 style="font-weight: 800; color: #0f172a; margin: 0; font-size: 15px;">
                            ${isAlm ? 'Solicitar Almuerzo Extra' : 'Solicitar Refrigerio'}
                        </h6>
                        <span style="font-size: 11px; color: #64748b;">Para tus invitados o visitas en planta</span>
                    </div>
                </div>

                <!-- Formulario -->
                <form id="formSolicitudInvitado" onsubmit="window.enviarSolicitudInvitado(event, '${tipo}')" style="display: flex; flex-direction: column; gap: 12px;">
                    <!-- Selector de Fecha del Servicio (Permite anticipados) -->
                    <div>
                        <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 4px;">
                            <label style="font-size: 11.5px; font-weight: 700; color: #334155; margin: 0;">
                                <i class="fas fa-calendar-alt text-primary"></i> Fecha del Servicio *
                            </label>
                            <span id="badgeAvisoFecha" style="font-size: 11px; font-weight: 700;"></span>
                        </div>
                        <input type="date" id="solFecha" min="${hoyStr}" value="${fechaInicial}" required 
                            class="form-control form-control-sm" style="font-size: 12.5px; border-radius: 8px; font-weight: 700;" 
                            onchange="window.actualizarAvisosModalInvitado('${tipo}')">
                        <div id="alertaHorarioFecha" style="margin-top: 6px; font-size: 11px; display: none;"></div>
                    </div>

                    ${!isAlm ? `
                        <div>
                            <label style="font-size: 11.5px; font-weight: 700; color: #334155; display: block; margin-bottom: 6px;">Tipo de Refrigerio</label>
                            <div style="display: flex; flex-direction: column; gap: 6px;">
                                <label id="labelSanduche" style="display: flex; align-items: center; gap: 8px; padding: 8px 10px; border-radius: 8px; border: 1px solid #cbd5e1; background: #ffffff; cursor: pointer; font-size: 12px; font-weight: 600;">
                                    <input type="radio" name="subtipoRefrigerio" id="radioSanduche" value="REFRIGERIO_SANDUCHE" checked>
                                    <span>🥪 Sánduche / Opción de cocina</span>
                                    <span id="tagSanduche" style="margin-left: auto; font-size: 11px; color: #059669; font-weight: 700;">Disponible</span>
                                </label>
                                <label id="labelGalletas" style="display: flex; align-items: center; gap: 8px; padding: 8px 10px; border-radius: 8px; border: 1px solid #cbd5e1; background: #ffffff; cursor: pointer; font-size: 12px; font-weight: 600;">
                                    <input type="radio" name="subtipoRefrigerio" id="radioGalletas" value="REFRIGERIO_GALLETAS">
                                    <span>🍪 Break con Galletas TCONTROL</span>
                                    <span style="margin-left: auto; font-size: 11px; color: #b45309; font-weight: 700;">Disponible</span>
                                </label>
                            </div>
                        </div>
                    ` : ''}

                    <div style="display: grid; grid-template-columns: 1fr 2fr; gap: 10px;">
                        <div>
                            <label style="font-size: 11.5px; font-weight: 700; color: #334155; display: block; margin-bottom: 4px;">${isAlm ? 'Cantidad' : 'Invitados'}</label>
                            <input type="number" id="solCantidad" min="1" max="50" value="1" required class="form-control form-control-sm" style="font-size: 13px; font-weight: 700; border-radius: 8px; text-align: center;" ${!isAlm ? 'oninput="window.actualizarTotalRefrigerio()"' : ''}>
                        </div>
                        <div>
                            <label style="font-size: 11.5px; font-weight: 700; color: #334155; display: block; margin-bottom: 4px;">Empresa / Visita</label>
                            <input type="text" id="solEmpresa" placeholder="Ej: Cliente / Proveedor" class="form-control form-control-sm" style="font-size: 12.5px; border-radius: 8px;">
                        </div>
                    </div>

                    ${!isAlm ? `
                        <label style="display: flex; gap: 8px; align-items: flex-start; font-size: 11.5px; color: #334155; background: #fff7ed; border: 1px solid #fed7aa; border-radius: 8px; padding: 8px 10px; cursor: pointer; margin: 0;">
                            <input type="checkbox" id="solIncluyeAnfitrion" checked onchange="window.actualizarTotalRefrigerio()" style="margin-top: 2px;">
                            <span><strong>Incluirme (anfitrión)</strong><br><span style="color: #9a3412; font-size: 11px;">Los refrigerios son solo para el anfitrión y sus invitados, no para otros colaboradores.</span></span>
                        </label>
                        <div id="solTotalRefrigerio" style="font-size: 11.5px; font-weight: 700; color: #9a3412; text-align: right; margin-top: -4px;"></div>
                    ` : ''}

                    <div>
                        <label style="font-size: 11.5px; font-weight: 700; color: #334155; display: block; margin-bottom: 4px;">${isAlm ? 'Nombre del invitado *' : 'Nombre del invitado o de la visita *'}</label>
                        <input type="text" id="solInvitado" required placeholder="Nombre de la persona que asiste" class="form-control form-control-sm" style="font-size: 12.5px; border-radius: 8px;">
                    </div>

                    ${isAlm ? `
                        <div>
                            <label style="font-size: 11.5px; font-weight: 700; color: #334155; display: block; margin-bottom: 4px;"><i class="fab fa-whatsapp" style="color: #16a34a;"></i> WhatsApp del invitado (opcional)</label>
                            <input type="tel" id="solTelInvitado" inputmode="tel" placeholder="09XXXXXXXX" class="form-control form-control-sm" style="font-size: 12.5px; border-radius: 8px;">
                            <small style="font-size: 11px; color: #64748b; display: block; margin-top: 3px;">Le llega su <strong>ticket de almuerzo</strong>, válido solo ese día. Si no tiene, te llega a ti para que se lo compartas.</small>
                        </div>
                    ` : ''}

                    ${!isAlm ? `
                        <div>
                            <label style="font-size: 11.5px; font-weight: 700; color: #334155; display: block; margin-bottom: 4px;">Hora solicitada para servir</label>
                            <input type="time" id="solHoraServicio" class="form-control form-control-sm" style="font-size: 12.5px; border-radius: 8px;">
                        </div>
                    ` : ''}

                    <div>
                        <label style="font-size: 11.5px; font-weight: 700; color: #334155; display: block; margin-bottom: 4px;">Observaciones / Preferencias</label>
                        <textarea id="solObservaciones" rows="2" placeholder="Restricciones, ubicación en planta, etc." class="form-control form-control-sm" style="font-size: 12px; border-radius: 8px; resize: none;"></textarea>
                    </div>

                    <div style="font-size: 11px; color: #64748b; background: #f8fafc; padding: 6px 8px; border-radius: 6px; border: 1px solid #e2e8f0; display: flex; align-items: center; gap: 5px;">
                        <i class="fas fa-file-invoice text-primary"></i>
                        <span>La solicitud queda registrada a tu nombre.</span>
                    </div>

                    <div style="display: flex; gap: 8px; margin-top: 6px;">
                        <button type="button" onclick="window.cerrarModalSolicitudInvitado()" class="btn btn-sm btn-light w-50" style="font-weight: 600; border-radius: 8px;">Cancelar</button>
                        <button type="submit" id="btnEnviarSolInvitado" class="btn btn-sm ${isAlm ? 'btn-primary' : 'btn-warning'} w-50" style="font-weight: 700; border-radius: 8px; ${!isAlm ? 'color: white; background: #f97316;' : ''}">
                            <i class="fas fa-paper-plane"></i> Enviar
                        </button>
                    </div>
                </form>
            </div>
        </div>
    `;

    document.body.insertAdjacentHTML('beforeend', modalHTML);
    window.actualizarAvisosModalInvitado(tipo);
    if (!isAlm) window.actualizarTotalRefrigerio();
};

// Refrigerios: total = invitados + el anfitrión (si se incluye)
window.actualizarTotalRefrigerio = function () {
    const n = parseInt(document.getElementById('solCantidad')?.value, 10) || 0;
    const yo = !!document.getElementById('solIncluyeAnfitrion')?.checked;
    const el = document.getElementById('solTotalRefrigerio');
    if (el) el.textContent = n > 0 ? `Total: ${n + (yo ? 1 : 0)} refrigerio${n + (yo ? 1 : 0) === 1 ? '' : 's'} (${n} invitado${n === 1 ? '' : 's'}${yo ? ' + tú' : ''})` : '';
};

window.actualizarAvisosModalInvitado = function (tipo) {
    const inputFecha = document.getElementById('solFecha');
    if (!inputFecha) return;
    const fechaSeleccionada = inputFecha.value;
    const ahora = new Date();
    const hoyStr = (typeof getLocalHoyStr === 'function') ? getLocalHoyStr() : ahora.toISOString().slice(0, 10);
    const minDia = ahora.getHours() * 60 + ahora.getMinutes();
    const limExtra = limiteAlmuerzoExtra(empleado);
    const almuerzoExtraAbierto = minDia <= limExtra.min; // 09:30 (Sup. Admin 11:00)
    const refrigerioSanducheAbierto = minDia <= 520; // 08:40

    const esMismoDia = (fechaSeleccionada === hoyStr);
    const esFuturo = (fechaSeleccionada > hoyStr);

    const alertaDiv = document.getElementById('alertaHorarioFecha');
    const badgeFecha = document.getElementById('badgeAvisoFecha');
    const btnEnviar = document.getElementById('btnEnviarSolInvitado');

    const radioSanduche = document.getElementById('radioSanduche');
    const radioGalletas = document.getElementById('radioGalletas');
    const labelSanduche = document.getElementById('labelSanduche');
    const tagSanduche = document.getElementById('tagSanduche');

    if (esFuturo) {
        if (badgeFecha) {
            badgeFecha.innerHTML = '<span style="color: #15803d; background: #dcfce7; padding: 2px 7px; border-radius: 6px;">📅 Anticipado (Sin límite hoy)</span>';
        }
        if (alertaDiv) {
            alertaDiv.style.display = 'block';
            alertaDiv.style.background = '#f0fdf4';
            alertaDiv.style.color = '#166534';
            alertaDiv.style.border = '1px solid #bbf7d0';
            alertaDiv.style.borderRadius = '6px';
            alertaDiv.style.padding = '6px 8px';
            alertaDiv.innerHTML = '<i class="fas fa-calendar-check"></i> <strong>Solicitud anticipada:</strong> Las restricciones de horario rigen únicamente para solicitudes del mismo día.';
        }
        if (btnEnviar) btnEnviar.disabled = false;

        if (radioSanduche) {
            radioSanduche.disabled = false;
            if (labelSanduche) {
                labelSanduche.style.opacity = '1';
                labelSanduche.style.cursor = 'pointer';
            }
            if (tagSanduche) {
                tagSanduche.textContent = 'Disponible anticipado';
                tagSanduche.style.color = '#059669';
            }
        }
    } else if (esMismoDia) {
        if (badgeFecha) {
            badgeFecha.innerHTML = '<span style="color: #0369a1; background: #e0f2fe; padding: 2px 7px; border-radius: 6px;">⚡ Para hoy</span>';
        }

        if (tipo === 'ALMUERZO_EXTRA') {
            if (!almuerzoExtraAbierto) {
                if (alertaDiv) {
                    alertaDiv.style.display = 'block';
                    alertaDiv.style.background = '#fef2f2';
                    alertaDiv.style.color = '#991b1b';
                    alertaDiv.style.border = '1px solid #fecaca';
                    alertaDiv.style.borderRadius = '6px';
                    alertaDiv.style.padding = '6px 8px';
                    alertaDiv.innerHTML = `<i class="fas fa-exclamation-triangle"></i> <strong>Cerrado para hoy (${limExtra.texto}):</strong> Selecciona mañana o una fecha posterior para registrar tu pedido con anticipación.`;
                }
                if (btnEnviar) btnEnviar.disabled = true;
            } else {
                if (alertaDiv) {
                    alertaDiv.style.display = 'block';
                    alertaDiv.style.background = '#eff6ff';
                    alertaDiv.style.color = '#1e40af';
                    alertaDiv.style.border = '1px solid #bfdbfe';
                    alertaDiv.style.borderRadius = '6px';
                    alertaDiv.style.padding = '6px 8px';
                    alertaDiv.innerHTML = `<i class="fas fa-clock"></i> <strong>Mismo día:</strong> Solicitudes de hoy habilitadas hasta las ${limExtra.texto}${limExtra.admin ? ' (Sup. Admin)' : ''}.`;
                }
                if (btnEnviar) btnEnviar.disabled = false;
            }
        } else {
            // REFRIGERIOS
            if (!refrigerioSanducheAbierto) {
                if (radioSanduche) {
                    radioSanduche.disabled = true;
                    if (labelSanduche) {
                        labelSanduche.style.opacity = '0.5';
                        labelSanduche.style.cursor = 'not-allowed';
                    }
                    if (tagSanduche) {
                        tagSanduche.textContent = 'Cerrado 08:40 hoy';
                        tagSanduche.style.color = '#dc2626';
                    }
                }
                if (radioGalletas) radioGalletas.checked = true;

                if (alertaDiv) {
                    alertaDiv.style.display = 'block';
                    alertaDiv.style.background = '#fffbeb';
                    alertaDiv.style.color = '#92400e';
                    alertaDiv.style.border = '1px solid #fde68a';
                    alertaDiv.style.borderRadius = '6px';
                    alertaDiv.style.padding = '6px 8px';
                    alertaDiv.innerHTML = '<i class="fas fa-info-circle"></i> Sánduches para hoy cerraron a las 08:40. Para hoy se puede solicitar <strong>Break con Galletas</strong> (disp. TCONTROL) o seleccionar una fecha futura para sánduches.';
                }
            } else {
                if (radioSanduche) {
                    radioSanduche.disabled = false;
                    if (labelSanduche) {
                        labelSanduche.style.opacity = '1';
                        labelSanduche.style.cursor = 'pointer';
                    }
                    if (tagSanduche) {
                        tagSanduche.textContent = 'Hasta 08:40';
                        tagSanduche.style.color = '#059669';
                    }
                }
                if (alertaDiv) {
                    alertaDiv.style.display = 'block';
                    alertaDiv.style.background = '#eff6ff';
                    alertaDiv.style.color = '#1e40af';
                    alertaDiv.style.border = '1px solid #bfdbfe';
                    alertaDiv.style.borderRadius = '6px';
                    alertaDiv.style.padding = '6px 8px';
                    alertaDiv.innerHTML = '<i class="fas fa-clock"></i> <strong>Mismo día:</strong> Sánduches disponibles hasta las 08:40.';
                }
            }
            if (btnEnviar) btnEnviar.disabled = false;
        }
    } else {
        if (alertaDiv) {
            alertaDiv.style.display = 'block';
            alertaDiv.style.background = '#fef2f2';
            alertaDiv.style.color = '#991b1b';
            alertaDiv.style.border = '1px solid #fecaca';
            alertaDiv.style.borderRadius = '6px';
            alertaDiv.style.padding = '6px 8px';
            alertaDiv.innerHTML = '<i class="fas fa-ban"></i> No se permiten solicitudes para fechas pasadas.';
        }
        if (btnEnviar) btnEnviar.disabled = true;
    }
};

window.cerrarModalSolicitudInvitado = function () {
    const m = document.getElementById('modalSolicitudInvitado');
    if (m) m.remove();
};

window.enviarSolicitudInvitado = async function (e, tipo) {
    e.preventDefault();
    if (typeof esUsuarioTaller === 'function' && esUsuarioTaller(empleado)) {
        mostrarToast("Esta opción no está habilitada para personal de Taller.", "error");
        return;
    }

    const btn = document.getElementById('btnEnviarSolInvitado');
    if (btn) btn.disabled = true;

    const fecha = document.getElementById('solFecha')?.value || ((typeof getLocalHoyStr === 'function') ? getLocalHoyStr() : new Date().toISOString().slice(0, 10));
    const cantidadCampo = parseInt(document.getElementById('solCantidad')?.value) || 1;
    const incluyeAnfitrion = tipo !== 'ALMUERZO_EXTRA' && !!document.getElementById('solIncluyeAnfitrion')?.checked;
    // Refrigerios: el campo es el número de invitados; el anfitrión suma uno si se incluye
    const cantidad = tipo === 'ALMUERZO_EXTRA' ? cantidadCampo : cantidadCampo + (incluyeAnfitrion ? 1 : 0);
    // Para hoy, el anfitrión tiene que estar en la empresa trabajando: con vacaciones, permiso de día completo o fuera de la empresa no recibe invitados
    if (fecha === getLocalHoyStr(new Date()) && !(estado && estado.tieneEntrada) && ausenciaReportadaHoy()) {
        mostrarToast('Hoy tienes un estado reportado (vacaciones o permiso), así que no puedes pedir servicio para invitados hoy. Elige otra fecha.', 'warning');
        if (btn) btn.disabled = false;
        return;
    }
    const invitadoTelefono = (document.getElementById('solTelInvitado')?.value || '').replace(/\D/g, '');
    if (invitadoTelefono && !/^(09\d{8}|5939\d{8})$/.test(invitadoTelefono)) {
        mostrarToast("Revisa el WhatsApp del invitado: celular de Ecuador (09XXXXXXXX), o déjalo vacío.", "warning");
        if (btn) btn.disabled = false;
        return;
    }
    const invitado = document.getElementById('solInvitado')?.value.trim();
    const empresa = document.getElementById('solEmpresa')?.value.trim();
    const horaServicio = document.getElementById('solHoraServicio')?.value || '';
    const observaciones = document.getElementById('solObservaciones')?.value.trim();

    let subtipo = tipo;
    if (tipo === 'REFRIGERIO') {
        const radios = document.getElementsByName('subtipoRefrigerio');
        for (const r of radios) {
            if (r.checked) subtipo = r.value;
        }
    }

    showLoading(true);
    try {
        const res = await jsonpRequest({
            accion: 'crearSolicitudInvitado',
            empleadoId: empleado.id,
            empleadoNombre: empleado.nombre,
            empleadoArea: empleado.area,
            fecha: fecha,
            tipoSolicitud: tipo,
            subtipo: subtipo,
            cantidad: cantidad,
            invitado: invitado,
            empresa: empresa || 'TCONTROL',
            horaServicio: horaServicio,
            observaciones: observaciones,
            invitadoTelefono: invitadoTelefono,
            cantidadInvitados: tipo === 'ALMUERZO_EXTRA' ? '' : cantidadCampo,
            incluyeAnfitrion: incluyeAnfitrion
        });

        if (res && res.ok !== false) {
            mostrarToast("¡Solicitud registrada correctamente!", "success");
            window.cerrarModalSolicitudInvitado();
            window._misSolicitudesInvitadosHoy = undefined; // Forzar recarga
            renderAlmuerzoPage();

            // Ticket de almuerzo: al invitado si dejó su WhatsApp; si no, al anfitrión para que se lo comparta
            if (res.data && res.data.ticket) {
                window.enviarTicketAlmuerzo(res.data).catch(eT => console.warn("Ticket de almuerzo:", eT));
            }

            // Notificar automáticamente a los Sup. Admin vía WhatsApp
            if (window.OpenWAService && typeof window.OpenWAService.notificarSupAdminsSolicitudInvitado === 'function') {
                window.OpenWAService.notificarSupAdminsSolicitudInvitado({
                    tipoSolicitud: tipo,
                    subtipo: subtipo,
                    cantidad: cantidad,
                    invitado: invitado,
                    empresa: empresa || 'TCONTROL',
                    fecha: fecha,
                    horaServicio: horaServicio,
                    observaciones: observaciones,
                    empleadoNombre: empleado?.nombre || '',
                    empleadoArea: empleado?.area || ''
                }).catch(eWa => console.warn("Aviso WhatsApp a Sup. Admin:", eWa));
            }
        } else {
            mostrarToast("No se pudo registrar: " + (res?.error || "Error desconocido"), "error");
        }
    } catch (err) {
        console.error("Error enviando solicitud invitado:", err);
        mostrarToast("Error de conexión al enviar", "error");
    } finally {
        showLoading(false);
        if (btn) btn.disabled = false;
    }
};

// ===== Ticket de almuerzo del invitado (ticket_almuerzo.html?t=...) =====
function urlTicketAlmuerzo(token) {
    const base = location.origin.includes('localhost') || location.origin.includes('127.0.0.1') ? location.origin : 'https://asistencia.tcontrolsa.com';
    return `${base}/ticket_almuerzo.html?t=${encodeURIComponent(token)}`;
}
function fechaTicketTexto(f) {
    const p = String(f || '').split('-');
    if (p.length !== 3) return f || '';
    const d = new Date(Number(p[0]), Number(p[1]) - 1, Number(p[2]));
    return d.toLocaleDateString('es-EC', { weekday: 'long', day: 'numeric', month: 'long' });
}

// Envía el ticket por WhatsApp. Sin WhatsApp del invitado (o si falla el envío) llega al anfitrión;
// si tampoco se puede, se abre la ventana para compartirlo a mano.
window.enviarTicketAlmuerzo = async function (sol) {
    const url = urlTicketAlmuerzo(sol.ticket);
    const cant = parseInt(sol.cantidad, 10) || 1;
    const fechaTxt = fechaTicketTexto(sol.fecha);
    const anfitrion = (typeof extraerPrimerNombre === 'function' ? extraerPrimerNombre(sol.empleadoNombre || empleado.nombre) : (sol.empleadoNombre || ''));
    const textoInvitado =
        `🍱 *TCONTROL · Ticket de almuerzo*\n\n` +
        `Hola ${sol.invitado || ''}, ${anfitrion} te invita a almorzar en TCONTROL.\n` +
        `📅 Válido solo el *${fechaTxt}*${cant > 1 ? ` · ${cant} almuerzos` : ''}\n` +
        `🎫 Código *${sol.codigoTicket}*\n\n` +
        `Muestra este ticket en el comedor:\n${url}`;
    const wa = window.OpenWAService;
    const puede = wa && typeof wa.enviarMensajeTexto === 'function';

    if (puede && sol.invitadoTelefono) {
        try {
            const r = await wa.enviarMensajeTexto(sol.invitadoTelefono, textoInvitado);
            if (r && r.ok !== false) { mostrarToast("Ticket de almuerzo enviado al invitado por WhatsApp", "success"); return; }
        } catch (e) { console.warn("Ticket al invitado:", e); }
    }
    const telAnf = empleado && (empleado.telefono || empleado.celular);
    if (puede && telAnf) {
        const textoAnf =
            `🍱 *TCONTROL · Ticket de almuerzo para tu invitado*\n\n` +
            `${sol.invitadoTelefono ? 'No pudimos enviárselo a' : 'No registraste el WhatsApp de'} *${sol.invitado || 'tu invitado'}*. ` +
            `Reenvíale este mensaje o muéstrale el ticket en tu teléfono.\n\n` +
            `📅 Válido solo el *${fechaTxt}*${cant > 1 ? ` · ${cant} almuerzos` : ''}\n` +
            `🎫 Código *${sol.codigoTicket}*\n${url}`;
        try {
            const r = await wa.enviarMensajeTexto(telAnf, textoAnf);
            if (r && r.ok !== false) { mostrarToast("Te enviamos el ticket por WhatsApp para que se lo compartas a tu invitado", "info"); return; }
        } catch (e) { console.warn("Ticket al anfitrión:", e); }
    }
    window.verTicketAlmuerzo(sol);
};

// Ventana para ver / compartir el ticket a mano (también desde «Mis solicitudes»)
window.verTicketAlmuerzo = function (solOId) {
    const sol = typeof solOId === 'string' ? (window._misSolicitudesInvitadosHoy || []).find(s => s.id === solOId) : solOId;
    if (!sol || !sol.ticket) { mostrarToast("Esta solicitud no tiene ticket.", "warning"); return; }
    const url = urlTicketAlmuerzo(sol.ticket);
    const cant = parseInt(sol.cantidad, 10) || 1;
    const msg = encodeURIComponent(`🍱 TCONTROL · Ticket de almuerzo para ${sol.invitado || 'ti'}. Válido solo el ${fechaTicketTexto(sol.fecha)}${cant > 1 ? ` (${cant} almuerzos)` : ''}. Código ${sol.codigoTicket}. Muéstralo en el comedor: ${url}`);
    document.getElementById('modalTicketAlmuerzo')?.remove();
    document.body.insertAdjacentHTML('beforeend', `
        <div id="modalTicketAlmuerzo" class="almuerzo-modal-overlay" onclick="if(event.target === this) this.remove()">
            <div class="almuerzo-modal-card" style="max-width: 360px; text-align: center; padding: 22px 20px;">
                <button class="almuerzo-modal-close" onclick="document.getElementById('modalTicketAlmuerzo').remove()">&times;</button>
                <div style="font-size: 30px;">🎫</div>
                <h6 style="font-weight: 800; color: #0f172a; margin: 6px 0 2px; font-size: 15px;">Ticket de almuerzo</h6>
                <div style="font-size: 12px; color: #64748b;">${escapeHtml(sol.invitado || 'Invitado')} · válido solo el ${escapeHtml(fechaTicketTexto(sol.fecha))}${cant > 1 ? ` · ${cant} almuerzos` : ''}</div>
                <div style="font-size: 26px; font-weight: 800; letter-spacing: 2px; color: #1d4ed8; margin: 12px 0;">${escapeHtml(sol.codigoTicket || '')}</div>
                <div style="display: flex; flex-direction: column; gap: 8px;">
                    <a class="btn btn-sm" href="https://wa.me/?text=${msg}" target="_blank" rel="noopener" style="background: #16a34a; color: #fff; font-weight: 700; border-radius: 8px;"><i class="fab fa-whatsapp"></i> Enviar por WhatsApp</a>
                    <a class="btn btn-sm btn-light" href="${url}" target="_blank" rel="noopener" style="font-weight: 600; border-radius: 8px;"><i class="fas fa-eye"></i> Ver el ticket</a>
                    <button type="button" class="btn btn-sm btn-light" style="font-weight: 600; border-radius: 8px;" onclick="navigator.clipboard && navigator.clipboard.writeText('${url}').then(() => mostrarToast('Enlace copiado', 'success'))"><i class="fas fa-copy"></i> Copiar enlace</button>
                </div>
            </div>
        </div>`);
};

window.cancelarSolicitudInvitado = async function (id, tipo) {
    const ahora = new Date();
    const minActual = ahora.getHours() * 60 + ahora.getMinutes();
    
    // Buscar la solicitud en caché para conocer su fecha
    const lista = window._misSolicitudesInvitadosHoy || [];
    const sol = lista.find(s => s.id === id);
    const fechaSol = sol?.fecha || '';
    const hoyStrLocal = getLocalHoyStr();
    const esParaHoy = (fechaSol === hoyStrLocal || !fechaSol);

    if (esParaHoy) {
        const limExtra = limiteAlmuerzoExtra(empleado);
        if (tipo === 'ALMUERZO_EXTRA' && minActual > limExtra.min) {
            mostrarToast(`El horario para modificar almuerzos de hoy expiró a las ${limExtra.texto}.`, "warning");
            return;
        }
        if (tipo === 'REFRIGERIO_SANDUCHE' && minActual > 520) {
            mostrarToast("El horario para sánduches de hoy expiró a las 08:40.", "warning");
            return;
        }
    }

    if (!confirm("¿Seguro que deseas cancelar esta solicitud de invitado? Se avisará a los supervisores administrativos.")) return;

    showLoading(true);
    try {
        const res = await jsonpRequest({
            accion: 'eliminarSolicitudInvitado',
            id: id,
            fecha: fechaSol,
            nombre: sol?.invitado || '',
            invitado: sol?.invitado || '',
            empleadoId: empleado.id,
            empleadoNombre: empleado.nombre
        });
        if (res && res.ok) {
            if (res.alertaSheets) {
                console.warn("Cancelación de almuerzo extra sin copiar a la hoja:", res.errorSheets);
                mostrarToast("Solicitud cancelada, pero falta actualizar el listado de almuerzos. Avisa a Sistemas.", "warning");
            } else {
                mostrarToast("Solicitud cancelada", "info");
            }
            window._misSolicitudesInvitadosHoy = undefined;

            // Notificar a los Sup. Admin vía WhatsApp
            if (window.OpenWAService && typeof window.OpenWAService.notificarSupAdminsCancelacionInvitado === 'function') {
                window.OpenWAService.notificarSupAdminsCancelacionInvitado({
                    invitado: sol?.invitado || 'Invitado',
                    solicitante: empleado.nombre || 'Colaborador',
                    subtipo: tipo || sol?.subtipo || 'ALMUERZO_EXTRA',
                    cantidad: sol?.cantidad || 1,
                    fecha: fechaSol || 'Hoy',
                    eliminadoPor: empleado.nombre || 'Colaborador'
                }).catch(eNotif => console.warn("Aviso notificando cancelación:", eNotif));
            }

            renderAlmuerzoPage();
        } else {
            mostrarToast("Error: " + (res?.error || "No se pudo cancelar"), "error");
        }
    } catch (e) {
        mostrarToast("Error de conexión", "error");
    } finally {
        showLoading(false);
    }
};

function renderPagosPage() {
    const mainContent = document.getElementById('mainContent');

    if (!empleado.pagos_url || empleado.pagos_url.trim() === '') {
        mainContent.innerHTML = `
                <div class="page" style="padding-bottom: 30px; animation: fadeIn 0.35s ease;">
                    <div class="glass-card text-center" style="background: white; border-radius: 24px; padding: 40px 20px; box-shadow: 0 12px 40px rgba(0,0,0,0.06); border: 1px solid rgba(255, 255, 255, 0.7);">
                        <div style="font-size: 60px; margin-bottom: 20px;">📄</div>
                        <h4 class="fw-bold mb-2" style="color: #0f172a;">Roles de Pago</h4>
                        <p class="text-muted" style="font-size: 14px; max-width: 320px; margin: 0 auto 24px; line-height: 1.5;">Todavía no está configurado tu enlace de roles de pago.</p>
                        <div class="alert alert-info" style="font-size: 13px; max-width: 360px; margin: 0 auto; border-radius: 12px; background: rgba(59,130,246,0.05); border: 1px solid rgba(59,130,246,0.1); color: #1e3a8a;">
                            <i class="fas fa-info-circle me-1"></i> Pide a Administración que vincule tu cuenta.
                        </div>
                    </div>
                </div>
                `;
        return;
    }

    const urlLower = empleado.pagos_url.toLowerCase();
    const blocksIframe = urlLower.includes('sharepoint.com') ||
        urlLower.includes('onedrive.live.com') ||
        urlLower.includes('microsoft') ||
        urlLower.includes('office.com') ||
        urlLower.includes('login.microsoftonline.com');

    if (blocksIframe) {
        mainContent.innerHTML = `
                <div class="page" style="padding-bottom: 30px; animation: fadeIn 0.35s ease;">
                    <div class="glass-card text-center" style="background: white; border-radius: 24px; padding: 40px 20px; box-shadow: 0 12px 40px rgba(0,0,0,0.06); border: 1px solid rgba(255, 255, 255, 0.7);">
                        <div style="font-size: 60px; margin-bottom: 20px;">🔒</div>
                        <h4 class="fw-bold mb-2" style="color: #0f172a;">Rol de Pagos Protegido</h4>
                        <p class="text-muted" style="font-size: 13.5px; max-width: 340px; margin: 0 auto 20px; line-height: 1.5;">El enlace configurado requiere iniciar sesión en Microsoft (OneDrive/SharePoint) y no permite mostrarse dentro de la aplicación debido a políticas de seguridad corporativas.</p>
                        
                        <a href="${empleado.pagos_url}" target="_blank" class="btn btn-primary w-100 mb-3" style="max-width: 320px; margin: 0 auto; font-size: 14px; padding: 12px; border-radius: 12px; font-weight: 700; display: inline-flex; align-items: center; justify-content: center; gap: 8px; box-shadow: 0 4px 12px rgba(59,130,246,0.2); text-decoration: none; color: white;">
                            <i class="fas fa-external-link-alt"></i> Ver Rol de Pagos
                        </a>
                        
                        <div class="alert alert-warning text-start" style="font-size: 12px; max-width: 360px; margin: 0 auto; border-radius: 12px; line-height: 1.4; background: rgba(245,158,11,0.05); border: 1px solid rgba(245,158,11,0.15); color: #92400e;">
                            <i class="fas fa-exclamation-triangle me-1"></i> <strong>Nota:</strong> Si te lo pide, ingresa tus credenciales corporativas para abrir y descargar el documento de forma segura.
                        </div>
                    </div>
                </div>
                `;
        return;
    }

    mainContent.innerHTML = `
            <div class="page" style="height: calc(100vh - 140px); display: flex; flex-direction: column; animation: fadeIn 0.35s ease; padding-bottom: 10px;">
                <!-- Header interno -->
                <div class="glass-card mb-2 d-flex justify-content-between align-items-center" style="padding: 12px 16px; border-radius: 16px; background: rgba(255,255,255,0.9); box-shadow: 0 2px 10px rgba(0,0,0,0.02); border: 1px solid rgba(255,255,255,0.7); flex-shrink: 0;">
                    <h5 class="fw-bold mb-0" style="font-size: 15px; color: #0f172a; display: flex; align-items: center; gap: 8px;"><i class="fas fa-file-invoice-dollar text-primary" style="font-size: 16px;"></i> Roles de Pago</h5>
                    <a href="${empleado.pagos_url}" target="_blank" class="btn btn-sm" style="font-size: 12px; font-weight: 700; padding: 6px 12px; border-radius: 8px; border: 1.5px solid #cbd5e1; color: #475569; background: white; transition: all 0.2s;">
                        <i class="fas fa-external-link-alt me-1"></i> Abrir Externamente
                    </a>
                </div>
                
                <!-- Notificación de seguridad -->
                <div style="font-size: 11px; color: #854d0e; background: #fef9c3; border: 1px solid #fef08a; padding: 8px 12px; border-radius: 10px; margin-bottom: 8px; display: flex; align-items: center; gap: 6px; flex-shrink: 0; font-weight: 500;">
                    <i class="fas fa-info-circle" style="font-size: 13px; color: #ca8a04;"></i>
                    <span>Si la pantalla se muestra en blanco o requiere iniciar sesión, usa el botón <strong>"Abrir Externamente"</strong>.</span>
                </div>
                
                <!-- Contenedor del documento iframe -->
                <div style="flex: 1; position: relative; border-radius: 20px; overflow: hidden; background: #ffffff; border: 1px solid #e2e8f0; box-shadow: 0 8px 30px rgba(0,0,0,0.04);">
                    <div id="iframeLoader" style="position: absolute; top: 0; left: 0; width: 100%; height: 100%; background: #ffffff; display: flex; flex-direction: column; align-items: center; justify-content: center; z-index: 10;">
                        <div class="spinner-border text-primary" role="status" style="width: 30px; height: 30px; border-width: 3px;"></div>
                        <p class="text-muted mt-2 small" style="font-weight: 500;">Cargando documento...</p>
                    </div>
                    <iframe src="${empleado.pagos_url}" style="width: 100%; height: 100%; border: none;" onload="document.getElementById('iframeLoader').style.display='none'"></iframe>
                </div>
            </div>
            `;
}

// ========== DATOS PRIVADOS DE LA FICHA ==========
// El enlace del rol de pagos y la base de campo viven en empleados_privado: llegan con la sesión de Firebase
// (la guardada en el teléfono o la que se confirma al marcar). Sin sesión se usa lo que trajo la ficha.
async function refrescarDatosPrivados() {
    try {
        if (!window.EmpPrivado || !empleado || !empleado.id) return;
        const p = await window.EmpPrivado.propio(empleado.id);
        if (p.id_dispositivo) empleado.pagos_url = p.id_dispositivo;
        if (p.baseLat !== undefined) empleado.baseLat = p.baseLat;
        if (p.baseLng !== undefined) empleado.baseLng = p.baseLng;
    } catch (e) { }
}
if (window.EmpPrivado) window.EmpPrivado.alAbrirSesion(() => refrescarDatosPrivados());

// ========== CERRAR SESIÓN ==========
async function cerrarSesion() {
    if (confirm('¿Cerrar sesión? Se eliminará el acceso de este dispositivo.')) {
        showLoading(true);
        if (empleado.id && deviceToken) {
            try {
                await desvincularDispositivoAPI(empleado.id, deviceToken);
            } catch (e) { }
        }
        if (window.SesionFirebase) await window.SesionFirebase.cerrar();
        // La marca de «huella activada en este celular» (tcontrol_bio_*) no es un dato de sesión: si se borra, el teléfono sigue
        // teniendo su llave pero la app lo olvida y ya no deja usar ni volver a activar la huella.
        const marcasHuella = [];
        try { for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (k && k.indexOf('tcontrol_bio_') === 0) marcasHuella.push([k, localStorage.getItem(k)]); } } catch (e) { }
        localStorage.clear();
        marcasHuella.forEach(([k, v]) => { try { localStorage.setItem(k, v); } catch (e) { } });
        sessionStorage.removeItem('justificar_popup_saltado');
        sessionStorage.removeItem('tcontrol_sesion_eval');
        isAuthenticated = false;
        showLoading(false);
        location.reload();
    }
}

// ========== NAVEGACIÓN ==========
// Pie con 4 pestañas + «Más» (2026-11-13): las demás pestañas viven en la hoja #navMasHoja. Siguen siendo
// .nav-item con data-page, así que mostrar u ocultar una (Extras, Master…) funciona igual que antes.
function abrirMenuMas() {
    const hoja = document.getElementById('navMasHoja');
    if (!hoja) return;
    hoja.hidden = false;
    document.getElementById('navItemMas')?.setAttribute('aria-expanded', 'true');
    const primera = [...hoja.querySelectorAll('.nav-item')].find(b => b.offsetParent !== null);
    try { primera && primera.focus({ preventScroll: true }); } catch (e) { }
}
function cerrarMenuMas() {
    const hoja = document.getElementById('navMasHoja');
    if (!hoja || hoja.hidden) return;
    hoja.hidden = true;
    document.getElementById('navItemMas')?.setAttribute('aria-expanded', 'false');
}
// Orden de las pantallas para saber hacia dónde «se mueve» la transición: pie primero, luego el menú «Más»
function ordenPagina(p) {
    const lista = [...document.querySelectorAll('.nav-item[data-page]')].map(b => b.dataset.page);
    const i = lista.indexOf(p);
    return i === -1 ? 99 : i;
}

async function navigateTo(page) {
    // un aviso o enlace no abre a un externo una sección que no tiene
    if (esPersonalExternoApp() && PAGINAS_NO_EXTERNOS.includes(page)) page = 'home';
    const anterior = currentPage;
    currentPage = page;
    document.body.dataset.pagina = page;   // los elementos flotantes (p. ej. la distancia) se ocultan fuera de Inicio

    document.querySelectorAll('.nav-item').forEach(item => {
        if (item.dataset.page === page) {
            item.classList.add('active');
        } else {
            item.classList.remove('active');
        }
    });
    // «Más» se marca cuando la página abierta está en la hoja
    const btnMas = document.getElementById('navItemMas');
    if (btnMas) btnMas.classList.toggle('tiene-activa', !!document.querySelector(`#navMasHoja .nav-item[data-page="${page}"]`));
    cerrarMenuMas();

    // EPP ocupa la pantalla completa: trae su propio menú y botón «Inicio»; el pie de la app se oculta
    document.body.classList.toggle('epp-completa', page === 'epp' || page === 'eppdespacho');

    const fabWhatsApp = document.getElementById('fabWhatsApp');
    if (fabWhatsApp) {
        fabWhatsApp.style.display = (page === 'home' && isAuthenticated) ? 'flex' : 'none';
    }

    if (typeof emPintarBarra === 'function') emPintarBarra();

    // ── Transición tipo app ──
    // La pantalla nueva entra deslizándose desde donde está su pestaña (derecha si va hacia adelante, izquierda si
    // vuelve) y aparece al instante: sin esperar a que salga la anterior. Tocar la pestaña en la que ya estás solo
    // la refresca con un fundido corto.
    const mainContent = document.getElementById('mainContent');
    const sentido = page === anterior ? 'same' : (ordenPagina(page) >= ordenPagina(anterior) ? 'fwd' : 'back');
    if (mainContent && page !== anterior) { mainContent.scrollTop = 0; window.scrollTo(0, 0); }

    const doRender = async () => {
        if (page === 'home') {
            renderHomePage();
        } else if (page === 'history') {
            renderHistoryPage();
        } else if (page === 'extras') {
            renderHorasExtrasPage();
        } else if (page === 'almuerzo') {
            const hoyStr = (typeof getLocalHoyStr === 'function') ? getLocalHoyStr(new Date()) : new Date().toISOString().slice(0, 10);
            
            const culturaGlobDeshabilitada = (window._culturaHabilitadaGlobal === false || localStorage.getItem('cultura_habilitada_global') === 'false');
            const emp = (typeof empleado !== 'undefined' && empleado) ? empleado : ((typeof currentEmpleado !== 'undefined') ? currentEmpleado : null);
            const culturaEmpExcluida = !!(emp && (emp.cultura_habilitada === false || emp.cultura_activa === false || emp.cultura_habilitada === 'false' || emp.cultura_activa === 'false'));

            if (culturaGlobDeshabilitada || culturaEmpExcluida || sessionStorage.getItem('cultura_completada_hoy_' + hoyStr) === 'true') {
                renderAlmuerzoPage();
            } else {
                await renderAlmuerzoQuiz();
            }
        } else if (page === 'profile') {
            await renderProfilePage();
        } else if (page === 'pagos') {
            renderPagosPage();
        } else if (page === 'estado') {
            renderEstadoPage();
        } else if (page === 'admin') {
            renderAdminPage();
        } else if (page === 'desarrollo') {
            renderDesarrolloPage();
        } else if (page === 'visitas') {
            renderVisitasPage();
        } else if (page === 'citas') {
            renderCitasPage();
        } else if (page === 'novedades') {
            mainContent.innerHTML = '<div class="page" style="padding-bottom: 30px; animation: fadeIn 0.35s ease;"><div id="tcnPagina"></div></div>';
            if (window.Novedades) window.Novedades.pagina(document.getElementById('tcnPagina'));
        } else if (page === 'permisos') {
            renderPermisosPage();
        } else if (page === 'carne') {
            renderCarnePage();
        } else if (page === 'sugerencias') {
            renderSugerenciasPage();
        } else if (page === 'campo') {
            renderCampoPage();
        } else if (page === 'epp') {
            montarEpp('EppUsuario');
        } else if (page === 'eppdespacho') {
            montarEpp('EppDespacho');
        }
        ajustarLayout();
    };

    if (mainContent) {
        clearTimeout(window._navAnimTimer);
        mainContent.dataset.nav = sentido;
    }
    try {
        await doRender();
    } finally {
        // La marca se quita al terminar de entrar, para que los repintados automáticos (reloj, datos que llegan)
        // no repitan la animación
        window._navAnimTimer = setTimeout(() => { if (mainContent) delete mainContent.dataset.nav; }, 450);
    }
}
window.navigateTo = navigateTo;

// Evaluación de desempeño (JS/evaluacion_desempeno.js): evaluar al equipo y ver las propias
function renderDesarrolloPage() {
    const mainContent = document.getElementById('mainContent');
    mainContent.innerHTML = `<div class="page" style="padding-bottom: 30px; animation: fadeIn 0.35s ease;"><div id="evDesarrollo"></div></div>`;
    const cont = document.getElementById('evDesarrollo');
    if (!window.EvaluacionDesempeno || !empleado) {
        cont.innerHTML = '<div class="glass-card text-center" style="background:white; border-radius:20px; padding:30px;">No se pudo cargar la evaluación de desempeño. Recarga la app.</div>';
        return;
    }
    const enlace = window.__evEnlacePendiente || null;
    window.__evEnlacePendiente = null;
    window.EvaluacionDesempeno.montar(cont, {
        enlace,
        empleado: {
            id: String(empleado.id), nombre: empleado.nombre, area: empleado.area, cargo: empleado.cargo,
            supervisor: (estado && estado.esSupervisor) ? 'SI' : ''
        }
    });
}

// Citas médicas (JS/citas.js): reservar, cambiar o cancelar un turno del consultorio
function renderCitasPage() {
    const mainContent = document.getElementById('mainContent');
    mainContent.innerHTML = `<div class="page" style="padding-bottom: 30px; animation: fadeIn 0.35s ease;"><div id="ctCitasApp"></div></div>`;
    const cont = document.getElementById('ctCitasApp');
    if (!window.Citas || !empleado) {
        cont.innerHTML = '<div class="glass-card text-center" style="background:white; border-radius:20px; padding:30px;">No se pudo cargar el módulo de citas. Recarga la app.</div>';
        return;
    }
    window.Citas.montar(cont, { empleado: { id: String(empleado.id), nombre: empleado.nombre } });
}

// Registro de visitas (JS/visitas_anfitrion.js): solicitudes, invitaciones, almuerzo y calificación
function renderVisitasPage() {
    const mainContent = document.getElementById('mainContent');
    mainContent.innerHTML = `<div class="page" style="padding-bottom: 30px; animation: fadeIn 0.35s ease;"><div id="vsVisitasApp"></div></div>`;
    const cont = document.getElementById('vsVisitasApp');
    if (!window.VisitasAnfitrion || !empleado) {
        cont.innerHTML = '<div class="glass-card text-center" style="background:white; border-radius:20px; padding:30px;">No se pudo cargar el módulo de visitas. Recarga la app.</div>';
        return;
    }
    const enlace = window.__vsEnlacePendiente || null;
    window.__vsEnlacePendiente = null;
    window.VisitasAnfitrion.montar(cont, { enlace, empleado: { id: String(empleado.id), nombre: empleado.nombre, area: empleado.area } });
}

// Permisos y vacaciones (JS/permisos.js): solicitudes del colaborador y aprobación del jefe inmediato o TTHH
function renderPermisosPage() {
    const mainContent = document.getElementById('mainContent');
    mainContent.innerHTML = `<div class="page" style="padding-bottom: 30px; animation: fadeIn 0.35s ease;"><div id="pmPermisosApp"></div></div>`;
    const cont = document.getElementById('pmPermisosApp');
    if (!window.Permisos || !empleado) {
        cont.innerHTML = '<div class="glass-card text-center" style="background:white; border-radius:20px; padding:30px;">No se pudo cargar el módulo de permisos. Recarga la app.</div>';
        return;
    }
    const enlace = window.__pmEnlacePendiente || null;
    window.__pmEnlacePendiente = null;
    window.Permisos.montarApp(cont, {
        enlace,
        empleado: { id: String(empleado.id), nombre: empleado.nombre, area: empleado.area, cargo: empleado.cargo },
        onPendientes: pintarInsigniaPermisos
    });
}

// Comentarios, sugerencias e ideas (JS/sugerencias.js)
function renderSugerenciasPage() {
    const mainContent = document.getElementById('mainContent');
    mainContent.innerHTML = `<div class="page" style="padding-bottom: 30px; animation: fadeIn 0.35s ease;"><div id="sgSugerenciasApp"></div></div>`;
    const cont = document.getElementById('sgSugerenciasApp');
    if (!window.Sugerencias || !empleado) {
        cont.innerHTML = '<div class="glass-card text-center" style="background:white; border-radius:20px; padding:30px;">No se pudo cargar esta sección. Recarga la app.</div>';
        return;
    }
    window.Sugerencias.montarApp(cont, { empleado: { id: String(empleado.id), nombre: empleado.nombre, area: empleado.area } });
}

// Campo (JS/campo.js): el encargado de un proyecto confirma a la cuadrilla con fotografías
// Módulo EPP dentro de la app: «Mis EPP» (EppUsuario) y «Despacho EPP» para bodega (EppDespacho)
function montarEpp(modulo) {
    const mainContent = document.getElementById('mainContent');
    mainContent.innerHTML = `<div class="page" style="padding-bottom: 30px; animation: fadeIn 0.35s ease;"><div id="eppHost"></div></div>`;
    const cont = document.getElementById('eppHost');
    if (!window[modulo] || !window.EppDatos || !empleado) {
        cont.innerHTML = '<div class="glass-card text-center" style="background:white; border-radius:20px; padding:30px;">No se pudo cargar esta sección. Recarga la app.</div>';
        return;
    }
    window[modulo].montar(cont, { integrado: true });
}

function renderCampoPage() {
    const mainContent = document.getElementById('mainContent');
    mainContent.innerHTML = `<div class="page" style="padding-bottom: 30px; animation: fadeIn 0.35s ease;"><div id="cpCampoApp"></div></div>`;
    const cont = document.getElementById('cpCampoApp');
    if (!window.Campo || !empleado) {
        cont.innerHTML = '<div class="glass-card text-center" style="background:white; border-radius:20px; padding:30px;">No se pudo cargar esta sección. Recarga la app.</div>';
        return;
    }
    window.Campo.montarApp(cont, { empleado: { id: String(empleado.id), nombre: empleado.nombre },
        // quien se activa solo en un proyecto puede marcar en modo Campo sin recargar la app
        alActivar: p => { empleado.campoAutorizado = true; empleado.campoHasta = p.hasta; } });
}

// El botón «Campo» existe para el encargado de un proyecto y para quien necesita seguir en uno cuyas fechas vencieron
// Servicios externos (2026-12-17): la app solo les muestra lo que usan (Inicio, Almuerzo, Resumen, Perfil, Novedades;
// Desarrollo si se les evalúa y Consultorio a quien atiende las citas médicas)
const PAGINAS_NO_EXTERNOS = ['permisos', 'pagos', 'carne', 'visitas', 'citas', 'campo', 'extras', 'epp', 'eppdespacho', 'sugerencias'];
function actualizarVistaExterno() {
    const externo = esPersonalExternoApp();
    document.body.classList.toggle('es-externo', externo);
    document.body.classList.remove('externo-evaluado', 'externo-medico');
    if (!externo || !empleado || !empleado.id) return;
    firebase.firestore().collection('empleados').doc(String(empleado.id)).get().then(d => {
        const f = d.data() || {};
        const rol = String(f.evaluacion_rol || '').toUpperCase();
        document.body.classList.toggle('externo-evaluado', !!rol && rol !== 'NO APLICA');
        document.body.classList.toggle('externo-medico', f.medico_citas === true);
        ajustarLayout();
    }).catch(() => { });
}

function actualizarAccesoCampo() {
    actualizarVistaExterno();
    // Citas médicas: solo personal de la empresa
    const navCitas = document.getElementById('navItemCitas');
    if (navCitas && empleado && empleado.id) {
        navCitas.style.display = 'none';
        if (!esPersonalExternoApp() && window.Citas) {
            window.Citas.visibleEnApp(empleado.id).then(si => { navCitas.style.display = si ? '' : 'none'; if (si) ajustarLayout(); });
        }
    }
    const nav = document.getElementById('navItemCampo');
    if (!nav || !window.Campo || !empleado || !empleado.id) return;
    // Sin señal: el botón sale con los proyectos guardados en el teléfono la última vez que hubo conexión
    const guardados = window.Campo.cacheEncargado ? window.Campo.cacheEncargado(empleado.id) : null;
    if (guardados && guardados.length) { nav.style.display = 'flex'; ajustarLayout(); }
    // Las fotos y confirmaciones pendientes se envían solas al abrir la app (JS/campo.js)
    if (window.Campo.sincronizarPendientes) window.Campo.sincronizarPendientes().catch(() => { });
    // Al arrancar la sesión de Firebase puede no estar lista: si la consulta falla se reintenta (3 s, 8 s, 20 s)
    const intentar = (n) => {
        window.Campo.tieneAcceso(empleado.id)
            .then(si => { nav.style.display = si ? 'flex' : 'none'; ajustarLayout(); })
            .catch(() => { if (n < 3) setTimeout(() => intentar(n + 1), [3000, 8000, 20000][n]); });
    };
    intentar(0);
}

function pintarInsigniaPermisos(n) {
    const b = document.getElementById('badgePermisosApp');
    if (!b) return;
    b.hidden = !n;
    b.textContent = n > 9 ? '9+' : String(n || 0);
}

function actualizarInsigniaPermisos() {
    if (!window.Permisos || !empleado || !empleado.id) return;
    window.Permisos.contarPorAprobar(empleado.id).then(pintarInsigniaPermisos).catch(() => { });
}

// Arranque sin internet: solo la credencial de campo (el QR se genera en el teléfono).
// Usa el perfil que credencial_campo.js guardó la última vez que hubo conexión.
function abrirCarneSinConexion(empleadoId) {
    const perfil = window.CredencialCampo && window.CredencialCampo.perfilGuardado(empleadoId);
    if (!perfil) return false;
    window.__tcCarneSinConexion = true;
    showLoading(false);
    empleado = { id: String(empleadoId), nombre: perfil.nombre || '', cargo: perfil.cargo || '', area: perfil.area || '', foto_url: perfil.fotoUrl || '', cedula: perfil.cedula || '' };
    isAuthenticated = true;
    if (typeof hideSplash === 'function') hideSplash();
    navigateTo('carne');
    return true;
}

// Credencial de campo (JS/credencial_campo.js): carné con QR verificable para presentar ante clientes
function renderCarnePage() {
    const mainContent = document.getElementById('mainContent');
    mainContent.innerHTML = `<div class="page" style="padding-bottom: 30px; animation: fadeIn 0.35s ease;"><div id="ccCarneApp" class="cc-app"></div></div>`;
    const cont = document.getElementById('ccCarneApp');
    if (!window.CredencialCampo || !empleado) {
        cont.innerHTML = '<div class="glass-card text-center" style="background:white; border-radius:20px; padding:30px;">No se pudo cargar la credencial de campo. Recarga la app.</div>';
        return;
    }
    window.CredencialCampo.montar(cont, {
        empleado: {
            id: String(empleado.id), nombre: empleado.nombre, cargo: empleado.cargo, area: empleado.area,
            foto_url: empleado.foto_url, cedula: empleado.cedula
        }
    });
}

function renderAdminPage() {
    const mainContent = document.getElementById('mainContent');
    mainContent.innerHTML = `
            <div class="page">
                <div class="glass-card mb-4 text-center">
                    <div class="admin-icon mb-2">
                        <i class="fas fa-user-shield" style="font-size: 40px; color: var(--primary);"></i>
                    </div>
                    <h3 class="fw-bold mb-1">Panel Master</h3>
                    <p class="text-muted small">Acceso centralizado a todos los módulos</p>
                </div>

                <div class="row g-3">
                    <div class="col-6">
                        <div class="glass-card text-center p-3 h-100" onclick="window.open('supervisor.html', '_blank')" style="cursor: pointer;">
                            <div class="mb-2"><i class="fas fa-chart-line text-primary" style="font-size: 24px;"></i></div>
                            <div class="fw-bold small">Supervisor</div>
                        </div>
                    </div>
                    <div class="col-6">
                        <div class="glass-card text-center p-3 h-100" onclick="window.open('catering.html', '_blank')" style="cursor: pointer;">
                            <div class="mb-2"><i class="fas fa-utensils text-success" style="font-size: 24px;"></i></div>
                            <div class="fw-bold small">Catering</div>
                        </div>
                    </div>
                    <div class="col-6">
                        <div class="glass-card text-center p-3 h-100" onclick="window.open('guardia.html', '_blank')" style="cursor: pointer;">
                            <div class="mb-2"><i class="fas fa-shield-alt text-danger" style="font-size: 24px;"></i></div>
                            <div class="fw-bold small">Guardia</div>
                        </div>
                    </div>
                    <div class="col-6">
                        <div class="glass-card text-center p-3 h-100" onclick="window.open('supervisor.html#config-sistema', '_blank')" style="cursor: pointer;">
                            <div class="mb-2"><i class="fas fa-cog text-secondary" style="font-size: 24px;"></i></div>
                            <div class="fw-bold small">Configuración</div>
                        </div>
                    </div>
                    <div class="col-6">
                        <div class="glass-card text-center p-3 h-100" onclick="window.open('diagnostico.html', '_blank')" style="cursor: pointer;">
                            <div class="mb-2"><i class="fas fa-tools text-warning" style="font-size: 24px;"></i></div>
                            <div class="fw-bold small">Diagnóstico</div>
                        </div>
                    </div>
                    <div class="col-6">
                        <div class="glass-card text-center p-3 h-100" onclick="window.open('ubicacion.html', '_blank')" style="cursor: pointer;">
                            <div class="mb-2"><i class="fas fa-map-marked-alt text-info" style="font-size: 24px;"></i></div>
                            <div class="fw-bold small">Ubicación</div>
                        </div>
                    </div>
                </div>

                <div class="mt-4 text-center">
                    <small class="text-muted">Este panel es visible únicamente para el administrador del sistema.</small>
                </div>
            </div>
            `;
}

// ========== VERIFICACIÓN INICIAL (OPTIMIZADA - CARGA EN PARALELO) ==========
// Arranque: en vez de un cuadro «Procesando…» que tapa todo, se ve la silueta de Inicio, una barra de avance y un texto por etapas
function mostrarEsqueletoArranque() {
    const mc = document.getElementById('mainContent');
    if (!mc || !window.TcCarga) return false;
    mc.innerHTML = '<div class="tc-arranque"><div class="tc-arranque-txt" id="tcArranqueTxt" role="status"><span class="tc-giro-osc"></span><span id="tcArranqueMsg">Conectando…</span></div>' +
        window.TcCarga.html('perfil') + window.TcCarga.html('tarjetas', 2) + '</div>';
    [[1200, 'Cargando tu información…'], [4000, 'Casi listo…'], [9000, 'Está tardando más de lo normal. Revisa tu conexión.']].forEach(([ms, txt]) => {
        setTimeout(() => { const m = document.getElementById('tcArranqueMsg'); if (m) m.textContent = txt; }, ms);
    });
    return true;
}

// Tiempos de arranque: solo duraciones y la hora, sin datos de la persona. Se guardan las 5 últimas aperturas en este teléfono
// y se ven en Perfil → Dispositivo y ayuda, para saber qué parte tarda.
const CLAVE_ARRANQUES = 'tc_arranques';
function leerArranques() {
    try { const l = JSON.parse(localStorage.getItem(CLAVE_ARRANQUES) || '[]'); return Array.isArray(l) ? l : []; } catch (e) { return []; }
}
function guardarArranque(t) {
    try { localStorage.setItem(CLAVE_ARRANQUES, JSON.stringify([t, ...leerArranques().filter(x => x.cuando !== t.cuando)].slice(0, 5))); } catch (e) { /* sin espacio: no pasa nada */ }
}
function cronometrarArranque(t, clave, promesa) {
    const t0 = performance.now();
    return promesa.finally(() => { t[clave] = Math.round(performance.now() - t0); guardarArranque(t); });
}
function arranquesHtml() {
    const seg = ms => ms === undefined ? '—' : (ms / 1000).toFixed(1).replace('.', ',') + ' s';
    const lista = leerArranques();
    if (!lista.length) return '';
    return `<div style="background: rgba(248,250,252,0.8); padding: 10px 14px; border-radius: 10px; border: 1px solid #f1f5f9;">
        <span style="font-size: 11px; color: #64748b; font-weight: 700; text-transform: uppercase; letter-spacing: 0.5px;"><i class="fas fa-stopwatch me-1"></i> Tiempos al abrir la app</span>
        ${lista.map(a => `<div style="font-size: 11.5px; color: #334155; margin-top: 6px;"><b>${new Date(a.cuando).toLocaleString('es-EC', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false })} · Inicio en ${seg(a.inicio)}</b><br>
        <span style="color:#64748b;">cargar la app ${seg(a.carga)} · ajustes ${seg(a.ajustes)} · tu estado ${seg(a.estado)} · contraseña ${seg(a.clave)}</span></div>`).join('')}
    </div>`;
}

async function verificarEstadoInicial() {
    // El splash es una marca de ~1,5 s desde que abre la app; se quita antes si los datos ya llegaron (más abajo), y a los 2,8 s como tope
    // performance.now() cuenta desde que el teléfono empezó a abrir la página
    const quitarSplashPronto = () => setTimeout(hideSplash, Math.max(0, 1500 - (typeof performance !== 'undefined' ? performance.now() : 1500)));
    setTimeout(hideSplash, 2800);

    // Inicializar token y GPS inmediatamente (no bloquean)
    deviceToken = generarDeviceToken();
    iniciarGPS();

    const distanceIndicator = document.createElement('div');
    distanceIndicator.id = 'distanceIndicator';
    distanceIndicator.className = 'distance-indicator hidden';
    document.body.appendChild(distanceIndicator);

    const sessionData = localStorage.getItem('SESSION_DATA');
    if (sessionData) {
        try {
            const data = JSON.parse(sessionData);
            if (data.empleadoId && data.token === deviceToken) {
                // Sin internet: abrir directo la credencial de campo guardada en el teléfono
                if (!navigator.onLine && abrirCarneSinConexion(data.empleadoId)) return;
                // La sesión de Firebase va antes de cualquier consulta (las lecturas la exigen)
                if (window.SesionFirebase && !(await window.SesionFirebase.exigir(data.empleadoId))) {
                    quitarSplashPronto();
                    isAuthenticated = false;
                    renderAuthScreen();
                    return;
                }
                if (!mostrarEsqueletoArranque()) showLoading(true);

                // ✨ PARALELO: config + estado + verificación de PIN activo al mismo tiempo.
                // La verificación de contraseña ya no frena la pantalla: corre a la par y, si falla, cierra la sesión al llegar.
                const tiempos = { cuando: Date.now(), carga: Math.round(performance.now()) };
                const pinP = cronometrarArranque(tiempos, 'clave', jsonpRequest({ accion: 'verificarEmpleadoTienePin', empleadoId: data.empleadoId })).catch(() => null);
                const [configRes, estadoRes] = await Promise.all([
                    cronometrarArranque(tiempos, 'ajustes', cargarConfiguracionesSistema()).catch(() => null),
                    cronometrarArranque(tiempos, 'estado', obtenerEstado(data.empleadoId, null)).catch(e => ({ error: e.message }))
                ]);
                // Inicio se dibuja justo después, en este mismo turno: el temporizador corre cuando ya está en pantalla
                if (estadoRes && !estadoRes.error) setTimeout(() => { tiempos.inicio = Math.round(performance.now()); guardarArranque(tiempos); }, 0);

                showLoading(false);
                quitarSplashPronto();

                // Si el usuario no tiene contraseña registrada en la base de datos, invalidar sesión (apenas responda el servidor)
                pinP.then(checkPinRes => {
                    if (checkPinRes && checkPinRes.ok && !checkPinRes.tienePin) {
                        console.warn("⚠️ Usuario sin contraseña registrada. Se invalida la sesión activa.");
                        localStorage.removeItem('SESSION_DATA');
                        isAuthenticated = false;
                        renderAuthScreen();
                    }
                });

                if (estadoRes && !estadoRes.error) {
                    // La ficha cambió de ID (migración): la sesión pasa al ID nuevo con el mismo dispositivo
                    if (estadoRes.id && String(estadoRes.id) !== String(data.empleadoId)) {
                        try { localStorage.setItem('SESSION_DATA', JSON.stringify({ ...data, empleadoId: String(estadoRes.id) })); } catch (e) { }
                    }
                    estado = {
                        tieneEntrada: estadoRes.tieneEntrada || false,
                        tieneSalida: estadoRes.tieneSalida || false,
                        horaEntrada: estadoRes.horaEntrada || null,
                        horaSalida: estadoRes.horaSalida || null,
                        almuerzo: estadoRes.almuerzo || null,
                        esSupervisor: estadoRes.esSupervisor || false
                    };

                    empleado = {
                        id: estadoRes.id,
                        nombre: estadoRes.nombre,
                        area: estadoRes.area,
                        foto_url: estadoRes.foto_url,
                        cargo: estadoRes.cargo || '',
                        fechaNacimiento: estadoRes.fechaNacimiento || '',
                        telefono: estadoRes.telefono || '',
                        baseLat: estadoRes.baseLat || null,
                        baseLng: estadoRes.baseLng || null,
                        campoAutorizado: estadoRes.campoAutorizado === true,
                        visitaComercial: estadoRes.visitaComercial === true,
                        campoDesde: estadoRes.campoDesde || '',
                        campoHasta: estadoRes.campoHasta || '',
                        tipoPersonal: estadoRes.tipoPersonal || '',
                        extrasAuto: estadoRes.extrasAuto || '',
                        horario_especial: estadoRes.horario_especial || '',
                        campoSolicitud: estadoRes.campoSolicitud || null,
                        teletrabajoHabilitado: estadoRes.teletrabajoHabilitado === true,
                        teletrabajoAviso: estadoRes.teletrabajoAviso === true,
                        authExtras: estadoRes.authExtras || 'NO',
                        pagos_url: estadoRes.pagos_url || '',
                        cultura_habilitada: estadoRes.cultura_habilitada,
                        cultura_activa: estadoRes.cultura_activa,
                        tipoRegistro: '',
                        almuerzo: ''
                    };

                    actualizarInterfazSegunCargo();
                    isAuthenticated = true;
                    // Cargar registros históricos en segundo plano
                    obtenerRegistrosEmpleado();

                    if (!empleado.telefono || empleado.telefono.trim() === '') {
                        renderUpdateDataScreen();
                    } else {
                        if (esCumpleanos(empleado.fechaNacimiento)) {
                            setTimeout(celebrarCumpleanos, 1000);
                        }
                        renderHomePage();
                    }

                    // Cargar configuraciones en segundo plano si fallaron
                    if (!configRes) {
                        cargarConfiguracionesSistema().catch(() => { });
                    }
                    return;
                }

                // Hay red pero no responde (wifi sin internet, servidor caído): misma salida
                const errEstado = String((estadoRes && estadoRes.error) || '');
                if ((!navigator.onLine || /offline|network|fetch|conexi|\bred\b|unavailable|timeout/i.test(errEstado)) &&
                    abrirCarneSinConexion(data.empleadoId)) return;
            }
        } catch (e) {
            console.error('Error cargando sesión:', e);
            showLoading(false);
        }
    } else {
        // Sin sesión: cargar configuración en segundo plano
        cargarConfiguracionesSistema().catch(() => { });
    }

    isAuthenticated = false;
    renderAuthScreen();
}

// ========== INICIALIZACIÓN ==========
// ========== CÁLCULOS Y FUNCIONES COODINADOR ==========

// Campana de notificaciones (JS/notificaciones.js): avisos del colaborador
function montarCampanaApp() {
    const host = document.getElementById('notifHostApp');
    if (!host || !window.Notificaciones || !empleado || !empleado.id) return;
    host.hidden = false;
    document.body.classList.add('nt-app-activa');
    window.Notificaciones.montar(host, { empleadoId: String(empleado.id), onAbrir: abrirEnlaceAviso });
    // Pregunta una vez si quiere recibir notificaciones emergentes (JS/push_avisos.js)
    if (window.PushAvisos && !window.__pushInvitada) {
        window.__pushInvitada = true;
        const idInv = String(empleado.id);
        setTimeout(() => { try { window.PushAvisos.invitar(idInv); } catch (e) { /* sin invitación */ } }, 5000);
    }
    // Aviso emergente tocado con la app cerrada: la URL trae ?abrir=<enlace>
    if (!window.__pushAbrirRevisado) {
        window.__pushAbrirRevisado = true;
        try {
            const crudo = new URLSearchParams(location.search).get('abrir');
            if (crudo) {
                abrirEnlaceAviso(JSON.parse(crudo));
                history.replaceState(null, '', location.pathname);
            }
        } catch (e) { /* enlace inválido: se ignora */ }
        // ...o con la app abierta: el service worker avisa
        window.addEventListener('push-abrir', ev => { if (ev.detail) abrirEnlaceAviso(ev.detail); });
    }
}

function abrirEnlaceAviso(enlace) {
    if (!enlace) return;
    if (enlace.modulo === 'desempeno') {
        window.__evEnlacePendiente = enlace;
        navigateTo('desarrollo');
    } else if (enlace.modulo === 'citas') {
        navigateTo('citas');
    } else if (enlace.modulo === 'visitas') {
        window.__vsEnlacePendiente = enlace;
        navigateTo('visitas');
    } else if (enlace.modulo === 'permisos') {
        window.__pmEnlacePendiente = enlace;
        navigateTo('permisos');
    } else if (enlace.modulo === 'campo_proyecto') {
        navigateTo('campo');
    } else if (enlace.modulo === 'epp') {
        navigateTo('epp');
    }
}

function actualizarInterfazSegunCargo() {
    try { montarCampanaApp(); } catch (e) { console.warn('Campana de notificaciones:', e); }
    try { actualizarInsigniaPermisos(); } catch (e) { console.warn('Permisos:', e); }
    try { actualizarAccesoCampo(); } catch (e) { console.warn('Campo:', e); }
    const navItemExtras = document.getElementById('navItemExtras');
    const navItemAdmin = document.getElementById('navItemAdmin');
    if (!navItemExtras) return;

    const cargoActual = empleado.cargo || '';
    console.log('Verificando cargo:', cargoActual);

    // Normalizar: quitar tildes, pasar a minúsculas y quitar espacios extra
    const cargoNormalizado = cargoActual.toLowerCase()
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .trim();

    console.log('Cargo normalizado:', cargoNormalizado);

    // Búsqueda más flexible: Coordinador/Jefe/Supervisor de Producción/Taller o Asistente de Producción
    const esCoordinador = (
        (
            cargoNormalizado.includes('produccion') ||
            cargoNormalizado.includes('taller')
        ) && (
            cargoNormalizado.includes('coordinador') ||
            cargoNormalizado.includes('coodinador') ||
            cargoNormalizado.includes('jefe') ||
            cargoNormalizado.includes('supervisor')
        )
    ) || (
            cargoNormalizado.includes('asistente') && cargoNormalizado.includes('produccion')
        );

    console.log('¿Acceso a pestaña Extras?:', esCoordinador);

    if (esCoordinador) {
        navItemExtras.style.display = 'flex';
    } else {
        navItemExtras.style.display = 'none';
    }

    // Lógica para el botón Admin (Solo para el ADMIN_ID)
    if (navItemAdmin) {
        const esAdmin = empleado.id === ADMIN_ID;
        navItemAdmin.style.display = esAdmin ? 'flex' : 'none';
    }

    // Acceso directo al despacho de EPP: quien tiene cargo de bodega (misma regla que el servidor) o el Master
    const navItemEpp = document.getElementById('navItemEpp');
    if (navItemEpp) {
        const despachaEpp = cargoNormalizado.includes('bodega') || empleado.id === ADMIN_ID;
        const configuraEpp = cargoNormalizado.includes('ssoma');   // SSOMA entra a configurar qué recibe cada quien
        navItemEpp.style.display = despachaEpp || configuraEpp ? 'flex' : 'none';
        const rotuloEpp = navItemEpp.querySelector('span');
        if (rotuloEpp) rotuloEpp.textContent = despachaEpp ? 'Despacho EPP' : 'Config. EPP';
    }

    // Lógica para la pestaña de Estado de Emergencias / Simulacros (OCULTADO SIEMPRE)
    const navItemEstado = document.getElementById('navItemEstado');
    if (navItemEstado) {
        navItemEstado.style.display = 'none';
    }

    // Barra superior de emergencia (visible en todas las páginas mientras la alerta está activa)
    if (typeof emPintarBarra === 'function') emPintarBarra();

    // Forzar ajuste de layout si cambió la visibilidad
    ajustarLayout();
}



let tallerEmpleadosCache = [];

async function renderHorasExtrasPage() {
    const mainContent = document.getElementById('mainContent');
    mainContent.innerHTML = `
            <div class="page" style="padding-top: 0;">
                <div class="glass-card" style="position: relative; margin-bottom: 12px; padding: 16px; border-radius: 0 0 16px 16px; border-top: none; margin-left: -16px; margin-right: -16px; margin-top: -16px; background: rgba(255,255,255,0.92); backdrop-filter: blur(12px); -webkit-backdrop-filter: blur(12px); box-shadow: 0 8px 32px rgba(0,0,0,0.06); border-bottom: 1px solid rgba(226, 232, 240, 0.8);">
                    <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 12px; flex-wrap: wrap; gap: 8px;">
                        <div>
                            <h3 class="fw-bold mb-0" style="font-size: 20px; color: #1e293b;">Autorización Extras</h3>
                            <p class="text-muted small mb-0" style="font-size: 11px; font-weight: 500;">Área TALLER / PRODUCCIÓN</p>
                        </div>
                        <div style="display: flex; gap: 8px;">
                            <button class="btn btn-primary btn-sm" onclick="toggleTodosFiltrados(true)" style="border-radius: 8px; padding: 6px 12px; font-size: 11px; font-weight:600; background-color: var(--primary); border: none; box-shadow: 0 2px 4px rgba(0,0,0,0.05);">
                                <i class="fas fa-check-double me-1"></i> Autorizar Filtrados
                            </button>
                            <button class="btn btn-outline-danger btn-sm" onclick="toggleTodosFiltrados(false)" style="border-radius: 8px; padding: 6px 12px; font-size: 11px; font-weight:600; box-shadow: 0 2px 4px rgba(0,0,0,0.02);">
                                <i class="fas fa-times me-1"></i> Quitar Filtrados
                            </button>
                        </div>
                    </div>
                    <div class="row g-2">
                        <div class="col-6">
                            <input type="text" id="buscarExtras" class="form-input" placeholder="🔍 Buscar por nombre o ID..." oninput="aplicarFiltrosExtras()" style="border-radius: 8px; font-size: 12.5px; padding: 8px 12px; width: 100%; border: 1px solid #cbd5e1; background: #ffffff;">
                        </div>
                        <div class="col-6">
                            <select id="filtroCargoExtras" class="form-select" onchange="aplicarFiltrosExtras()" style="border-radius: 8px; font-size: 12.5px; padding: 8px 12px; width: 100%; border: 1px solid #cbd5e1; background: #ffffff; height: 37px;">
                                <option value="TODOS">-- Todos los Cargos --</option>
                            </select>
                        </div>
                    </div>
                </div>
                
                <div class="tcp-barra" id="extrasEstados" role="tablist" aria-label="Estado de la autorización">
                        <button type="button" role="tab" class="tcp-tab" onclick="elegirEstadoExtras('TODOS')" data-estado="TODOS" aria-selected="true">Todos <b class="tcp-n" style="background:#64748b">0</b></button>
                        <button type="button" role="tab" class="tcp-tab" onclick="elegirEstadoExtras('SI')" data-estado="SI" aria-selected="false">Autorizados <b class="tcp-n" style="background:#16a34a">0</b></button>
                        <button type="button" role="tab" class="tcp-tab" onclick="elegirEstadoExtras('NO')" data-estado="NO" aria-selected="false">Sin autorizar <b class="tcp-n">0</b></button>
                    </div>

                <div id="listaTaller" class="mt-2 tcp-rejilla" style="padding: 0 4px 24px 4px;">
                    ${typeof tcEsq === 'function' ? tcEsq('lista', 5) : '<div class="text-center py-5"><div class="spinner-border text-primary" role="status"></div><p class="mt-2 text-muted">Cargando personal...</p></div>'}
                </div>
            </div>
        `;

    window.estadoExtras = 'TODOS';
    await cargarEmpleadosTaller();
    ajustarLayout();
}

async function cargarEmpleadosTaller() {
    try {
        const res = await jsonpRequest({ accion: 'obtenerEmpleadosTaller' });
        const container = document.getElementById('listaTaller');

        if (res.error) {
            container.innerHTML = `<div class="alert alert-danger">${res.error}</div>`;
            return;
        }

        if (!res.empleados || res.empleados.length === 0) {
            container.innerHTML = `<div class="text-center py-5 text-muted"><i class="fas fa-users-slash fs-1 d-block mb-3"></i>No hay personal activo en Taller</div>`;
            return;
        }

        tallerEmpleadosCache = res.empleados.sort((a, b) => a.nombre.localeCompare(b.nombre));

        // Populate filter select
        const selectCargo = document.getElementById('filtroCargoExtras');
        if (selectCargo) {
            const cargos = [...new Set(tallerEmpleadosCache.map(p => p.cargo || 'OPERARIO'))].sort();
            selectCargo.innerHTML = `<option value="TODOS">-- Todos los Cargos (${tallerEmpleadosCache.length}) --</option>` +
                cargos.map(c => `<option value="${c}">${c} (${tallerEmpleadosCache.filter(p => (p.cargo || 'OPERARIO') === c).length})</option>`).join('');
        }

        dibujarEmpleadosTaller(tallerEmpleadosCache);
    } catch (e) {
        mostrarToast('Error al cargar personal: ' + e.message, 'error');
    }
}

// Estado elegido en las pestañas de Extras: TODOS | SI (autorizados) | NO (sin autorizar). CAMPO cuenta como autorizado.
window.estadoExtras = 'TODOS';
const extrasAutorizado = per => per.ubicacion === 'CAMPO' || per.authExtras === 'SI';
// Personal que cumple cargo y búsqueda; las pestañas aplican además el estado
function extrasFiltrar(lista, conEstado) {
    const selectCargo = document.getElementById('filtroCargoExtras');
    const cargoFiltro = selectCargo ? selectCargo.value : 'TODOS';
    const buscador = document.getElementById('buscarExtras');
    const busqueda = buscador ? buscador.value.toLowerCase().trim() : '';
    return lista.filter(per => {
        const cumpleCargo = (cargoFiltro === 'TODOS') || ((per.cargo || 'OPERARIO') === cargoFiltro);
        const cumpleBusqueda = !busqueda ||
            (per.nombre || '').toLowerCase().includes(busqueda) ||
            (per.id || '').toString().includes(busqueda);
        const cumpleEstado = !conEstado || window.estadoExtras === 'TODOS' || (window.estadoExtras === 'SI') === extrasAutorizado(per);
        return cumpleCargo && cumpleBusqueda && cumpleEstado;
    });
}
function actualizarPestanasExtras() {
    const base = extrasFiltrar(tallerEmpleadosCache || [], false);
    const n = { TODOS: base.length, SI: base.filter(extrasAutorizado).length };
    n.NO = n.TODOS - n.SI;
    document.querySelectorAll('#extrasEstados [data-estado]').forEach(b => {
        b.setAttribute('aria-selected', b.dataset.estado === window.estadoExtras ? 'true' : 'false');
        const c = b.querySelector('.tcp-n'); if (c) c.textContent = n[b.dataset.estado];
    });
}
window.elegirEstadoExtras = function (estado) {
    const orden = [...document.querySelectorAll('#extrasEstados [data-estado]')].map(x => x.dataset.estado);
    const antes = orden.indexOf(window.estadoExtras || 'TODOS'), ahora = orden.indexOf(estado);
    window.estadoExtras = estado;
    dibujarEmpleadosTaller(tallerEmpleadosCache);
    // La lista entra desde el lado de la pestaña elegida, igual que en las demás pantallas con pestañas
    const lista = document.getElementById('listaTaller');
    if (lista && antes !== -1 && ahora !== -1 && antes !== ahora) {
        lista.classList.remove('tcp-entra-d', 'tcp-entra-i');
        void lista.offsetWidth;
        lista.classList.add(ahora > antes ? 'tcp-entra-d' : 'tcp-entra-i');
        lista.addEventListener('animationend', () => lista.classList.remove('tcp-entra-d', 'tcp-entra-i'), { once: true });
    }
};

window.dibujarEmpleadosTaller = function (lista) {
    const container = document.getElementById('listaTaller');
    const filtrados = extrasFiltrar(lista, true);
    actualizarPestanasExtras();
    container.classList.add('tcp-rejilla');

    if (filtrados.length === 0) {
        container.innerHTML = `<div class="text-center py-4 text-muted tcp-ancho"><i class="fas fa-user-slash d-block mb-2"></i>No hay personal que coincida</div>`;
        return;
    }

    let html = '';
    filtrados.forEach(per => {
        const isChecked = per.authExtras === 'SI';
        const isCampo = per.ubicacion === 'CAMPO';

        // Normalizar URL en frontend por seguridad si viniera sin normalizar
        const fotoUrlNormalizada = (per.foto_url && per.foto_url.trim()) ?
            (per.foto_url.includes('drive.google.com') && !per.foto_url.includes('thumbnail') ?
                `https://drive.google.com/thumbnail?id=${per.foto_url.includes('/file/d/') ? per.foto_url.split('/file/d/')[1].split('/')[0] : per.foto_url.split('id=')[1].split('&')[0]}&sz=w200` :
                per.foto_url) :
            '';

        const photoHTML = fotoUrlNormalizada ?
            `<img class="taller-photo" src="${fotoUrlNormalizada}" alt="Foto" style="width: 44px; height: 44px; border-radius: 50%; object-fit: cover; border: 2px solid var(--primary); box-shadow: 0 2px 4px rgba(0,0,0,0.1);">` :
            `<div class="taller-photo-placeholder" style="width: 44px; height: 44px; border-radius: 50%; background: #f1f5f9; display: flex; align-items: center; justify-content: center; font-size: 18px; border: 2px solid #e2e8f0; color: #94a3b8;">👤</div>`;

        // Toda la tarjeta es clickeable para activar/desactivar de manera simplificada
        html += `
                <div class="taller-item glass-card" 
                     onclick="${isCampo ? '' : `toggleCardAutorizacion(this, '${per.id}')`}" 
                     style="display: flex; align-items: center; justify-content: space-between; padding: 12px 16px; border-radius: 12px; border: 1px solid rgba(255,255,255,0.4); box-shadow: 0 4px 6px rgba(0,0,0,0.02); transition: all 0.2s; cursor: ${isCampo ? 'default' : 'pointer'}; ${isCampo ? 'border-left: 4px solid #3b82f6; background: rgba(59, 130, 246, 0.04);' : ''}">
                    <div style="display: flex; align-items: center; gap: 12px; pointer-events: none;">
                        ${photoHTML}
                        <div class="taller-info">
                            <h4 style="margin: 0; font-size: 13.5px; font-weight: 600; color: #1e293b; display: flex; align-items: center; gap: 6px;">
                                ${per.nombre} 
                                ${isCampo ? '<span class="badge bg-primary" style="font-size: 11px; padding: 2px 6px; border-radius: 4px;">CAMPO</span>' : ''}
                            </h4>
                            <p style="margin: 2px 0 0 0; font-size: 11px; color: #64748b; font-weight: 500;">
                                ID: ${per.id} • <span style="color: var(--primary); font-weight: 600;">${per.cargo || 'OPERARIO'}</span>
                            </p>
                        </div>
                    </div>
                    <label class="switch-container" style="margin: 0;" onclick="event.stopPropagation();">
                        <input type="checkbox" id="chk-${per.id}" ${isCampo || isChecked ? 'checked' : ''} ${isCampo ? 'disabled' : ''} onchange="toggleAutorizacionExtraLocal('${per.id}', this.checked)">
                        <span class="slider"></span>
                    </label>
                </div>
            `;
    });
    container.innerHTML = html;
};

window.toggleCardAutorizacion = function (element, empleadoId) {
    const chk = document.getElementById(`chk-${empleadoId}`);
    if (chk && !chk.disabled) {
        chk.checked = !chk.checked;
        toggleAutorizacionExtraLocal(empleadoId, chk.checked);
    }
};

window.aplicarFiltrosExtras = function () {
    dibujarEmpleadosTaller(tallerEmpleadosCache);
};

window.toggleAutorizacionExtraLocal = async function (empleadoId, autorizado) {
    const emp = tallerEmpleadosCache.find(p => p.id === empleadoId);
    if (emp) {
        emp.authExtras = autorizado ? 'SI' : 'NO';
        actualizarPestanasExtras();
    }
    await toggleAutorizacionExtra(empleadoId, autorizado);
};

window.toggleTodosFiltrados = async function (autorizado) {
    const filtrados = extrasFiltrar(tallerEmpleadosCache, true).filter(per => per.ubicacion !== 'CAMPO');

    if (filtrados.length === 0) {
        mostrarToast('No hay empleados modificables en este filtro', 'info');
        return;
    }

    const confirmacion = confirm(`¿Deseas ${autorizado ? 'AUTORIZAR' : 'DESAUTORIZAR'} horas extras a los ${filtrados.length} empleados de la lista actual?`);
    if (!confirmacion) return;

    showLoading(true);
    let exitos = 0;
    let fallidos = 0;

    for (let per of filtrados) {
        try {
            const res = await jsonpRequest({
                accion: 'actualizarAutorizacionExtras',
                empleadoId: per.id,
                autorizado: autorizado ? 'SI' : 'NO',
                autorizaNombre: empleado.nombre
            });
            if (res.ok) {
                per.authExtras = autorizado ? 'SI' : 'NO';
                exitos++;
            } else {
                fallidos++;
            }
        } catch (e) {
            fallidos++;
        }
    }

    showLoading(false);
    mostrarToast(`Proceso completo. Éxito: ${exitos}, Fallidos: ${fallidos}`, exitos > 0 ? 'success' : 'error');
    dibujarEmpleadosTaller(tallerEmpleadosCache);
};

async function toggleAutorizacionExtra(empleadoId, autorizado) {
    const valor = autorizado ? 'SI' : 'NO';
    try {
        const res = await jsonpRequest({
            accion: 'actualizarAutorizacionExtras',
            empleadoId: empleadoId,
            autorizado: valor,
            autorizaNombre: empleado.nombre
        });

        if (res.ok) {
            mostrarToast(`✅ Estado actualizado: ${valor}`, 'success');
        } else {
            mostrarToast('❌ Error: ' + res.error, 'error');
        }
    } catch (e) {
        mostrarToast('Error de red', 'error');
    }
}

function esCumpleanos(fechaNac) {
    if (!fechaNac) return false;
    console.log('🔍 Analizando fecha:', fechaNac);

    let dia, mes;
    const hoy = new Date();

    // 1. Si es un objeto Timestamp de Firestore o un objeto serializado con seconds
    if (fechaNac && typeof fechaNac.toDate === 'function') {
        fechaNac = fechaNac.toDate();
    } else if (fechaNac && typeof fechaNac === 'object' && fechaNac.seconds !== undefined) {
        fechaNac = new Date(fechaNac.seconds * 1000);
    }

    // 2. Si es una cadena de texto (ej: "1990-06-18", "18/06/1990")
    if (typeof fechaNac === 'string') {
        const fechaLimpia = fechaNac.split('T')[0].trim();

        if (fechaLimpia.includes('-')) {
            const partes = fechaLimpia.split('-');
            if (partes.length >= 3) {
                let tempDia, tempMes;
                if (partes[0].length === 4) {
                    // YYYY-MM-DD
                    tempDia = parseInt(partes[2], 10);
                    tempMes = parseInt(partes[1], 10);
                } else {
                    // DD-MM-YYYY
                    tempDia = parseInt(partes[0], 10);
                    tempMes = parseInt(partes[1], 10);
                }
                if (!isNaN(tempDia) && !isNaN(tempMes)) {
                    dia = tempDia;
                    mes = tempMes;
                }
            }
        } else if (fechaLimpia.includes('/')) {
            const partes = fechaLimpia.split('/');
            if (partes.length >= 2) {
                let tempDia, tempMes;
                if (partes.length >= 3 && partes[0].length === 4) {
                    // YYYY/MM/DD
                    tempDia = parseInt(partes[2], 10);
                    tempMes = parseInt(partes[1], 10);
                } else {
                    // DD/MM o DD/MM/YYYY
                    tempDia = parseInt(partes[0], 10);
                    tempMes = parseInt(partes[1], 10);
                }
                if (!isNaN(tempDia) && !isNaN(tempMes)) {
                    dia = tempDia;
                    mes = tempMes;
                }
            }
        }
    }

    // 3. Si es un objeto Date (o se convirtió a Date desde un Timestamp)
    if (fechaNac instanceof Date || Object.prototype.toString.call(fechaNac) === '[object Date]') {
        if (!isNaN(fechaNac.getTime())) {
            // Para evitar desfaces: comparamos tanto el valor UTC como el valor Local.
            // Si cualquiera de los dos coincide con hoy, se considera cumpleaños.
            const diaUTC = fechaNac.getUTCDate();
            const mesUTC = fechaNac.getUTCMonth() + 1;

            const diaLocal = fechaNac.getDate();
            const mesLocal = fechaNac.getMonth() + 1;

            const matchUTC = hoy.getDate() === diaUTC && (hoy.getMonth() + 1) === mesUTC;
            const matchLocal = hoy.getDate() === diaLocal && (hoy.getMonth() + 1) === mesLocal;

            const matched = matchUTC || matchLocal;
            if (matched) console.log('🎯 ¡Coincidencia de cumpleaños detectada (Date)!');
            return matched;
        }
    }

    // Fallback: Si no se pudo procesar pero es parseable por Date
    if (dia === undefined || mes === undefined) {
        const d = new Date(fechaNac);
        if (!isNaN(d.getTime())) {
            const diaUTC = d.getUTCDate();
            const mesUTC = d.getUTCMonth() + 1;

            const diaLocal = d.getDate();
            const mesLocal = d.getMonth() + 1;

            return (hoy.getDate() === diaUTC && (hoy.getMonth() + 1) === mesUTC) ||
                (hoy.getDate() === diaLocal && (hoy.getMonth() + 1) === mesLocal);
        }
    }

    if (dia === undefined || mes === undefined) {
        console.warn('⚠️ No se pudo procesar la fecha:', fechaNac);
        return false;
    }

    const matched = hoy.getDate() === dia && (hoy.getMonth() + 1) === mes;
    if (matched) console.log('🎯 ¡Coincidencia de cumpleaños detectada!');
    return matched;
}

function celebrarCumpleanos() {
    const container = document.body;
    const colors = ['#f472b6', '#fbbf24', '#3b82f6', '#22c55e', '#ef4444'];

    // Globos flotantes
    for (let i = 0; i < 15; i++) {
        const b = document.createElement('div');
        b.className = 'balloon';
        b.style.left = (Math.random() * 90 + 5) + 'vw';
        b.style.backgroundColor = colors[Math.floor(Math.random() * colors.length)];
        b.style.animationDuration = (Math.random() * 3 + 4) + 's';
        b.style.animationDelay = (Math.random() * 2) + 's';
        container.appendChild(b);
        setTimeout(() => b.remove(), 7000);
    }

    // Confeti
    for (let i = 0; i < 50; i++) {
        const c = document.createElement('div');
        c.className = 'confetti';
        c.style.left = (Math.random() * 100) + 'vw';
        c.style.backgroundColor = colors[Math.floor(Math.random() * colors.length)];
        c.style.width = (Math.random() * 8 + 4) + 'px';
        c.style.height = (Math.random() * 8 + 4) + 'px';
        c.style.animationDuration = (Math.random() * 2 + 2) + 's';
        c.style.animationDelay = (Math.random() * 3) + 's';
        container.appendChild(c);
        setTimeout(() => c.remove(), 5000);
    }

    const photo = document.querySelector('.employee-photo-profesional');
    if (photo) photo.classList.add('birthday-glow');
}

// Inicialización final
document.addEventListener('DOMContentLoaded', () => {
    document.querySelectorAll('.nav-item[data-page]').forEach(item => {
        item.addEventListener('click', () => {
            if (isAuthenticated) {
                navigateTo(item.dataset.page);
            }
        });
    });
    // Hoja «Más» del pie
    const btnMas = document.getElementById('navItemMas');
    if (btnMas) btnMas.addEventListener('click', () => { if (isAuthenticated) abrirMenuMas(); });
    document.querySelectorAll('[data-nav-mas-cerrar]').forEach(el => el.addEventListener('click', cerrarMenuMas));
    document.addEventListener('keydown', ev => { if (ev.key === 'Escape') cerrarMenuMas(); });

    const fabWhatsApp = document.getElementById('fabWhatsApp');
    if (fabWhatsApp) {
        fabWhatsApp.addEventListener('click', abrirWhatsAppSoporte);
    }

    verificarEstadoInicial();

    // Actualización en segundo plano cada 60 segundos (no cada 30s para reducir carga)
    // Se difiere 10s para no competir con la carga inicial
    setTimeout(() => {
        setInterval(() => {
            if (isAuthenticated && empleado.id) {
                obtenerRegistrosEmpleado();
                cargarConfiguracionesSistema().then(() => {
                    actualizarInterfazSegunCargo();
                    if (currentPage === 'home') {
                        renderHomePage();
                    }
                }).catch(() => null);
            }
        }, 60000);
    }, 10000);

    // Polling rápido de emergencia cada 10 segundos (respaldo de la escucha en tiempo real)
    setInterval(() => {
        if (isAuthenticated && empleado.id) {
            emIniciarEscucha();
            cargarConfiguracionesSistema().then(() => {
                emRevisarAviso();
                const em = (configuracionesSistema && configuracionesSistema.emergencia) || { activa: false, nombre: '' };
                if (em.activa !== _lastEmActiva) {
                    _lastEmActiva = em.activa;
                    actualizarInterfazSegunCargo();


                    if (currentPage === 'home') {
                        renderHomePage();
                    } else if (currentPage === 'estado') {
                        renderEstadoPage();
                    }
                }
            }).catch(() => null);
        }
    }, 10000);
});

// ========== TOGGLE FIREBASE ==========
function toggleFirebase() {
    const current = localStorage.getItem('tcontrol_use_firebase') !== 'false';
    if (current) {
        localStorage.setItem('tcontrol_use_firebase', 'false');
        window.location.reload();
    } else {
        if (confirm("¿Estás seguro de activar Firebase? Asegúrate de haber migrado la base de datos primero.")) {
            localStorage.setItem('tcontrol_use_firebase', 'true');
            window.location.reload();
        }
    }
}

// ========================================================
// PWA: REGISTRO DEL SERVICE WORKER + BOTÓN DE INSTALACIÓN
// ========================================================
(function initPWA() {
    // 1. Registrar Service Worker y gestionar actualizaciones automáticas
    if ('serviceWorker' in navigator) {
        let refreshing = false;
        navigator.serviceWorker.addEventListener('controllerchange', () => {
            if (!refreshing) {
                refreshing = true;
                console.log('[PWA] Nuevo Service Worker activado. Recargando página...');
                window.location.reload();
            }
        });

        window.addEventListener('load', () => {
            navigator.serviceWorker.register('./sw.js')
                .then(reg => {
                    console.log('[PWA] Service Worker registrado:', reg.scope);

                    // Si ya hay un SW esperando en segundo plano, activarlo de inmediato
                    if (reg.waiting) {
                        reg.waiting.postMessage({ type: 'SKIP_WAITING' });
                    }

                    // Detectar nuevas versiones durante la ejecución
                    reg.addEventListener('updatefound', () => {
                        const newSW = reg.installing;
                        if (!newSW) return;
                        newSW.addEventListener('statechange', () => {
                            if (newSW.state === 'installed' && navigator.serviceWorker.controller) {
                                console.log('[PWA] Nueva versión disponible instalada. Activando...');
                                if (typeof mostrarToast === 'function') {
                                    mostrarToast('🔄 Actualizando a la última versión...', 'info');
                                }
                                newSW.postMessage({ type: 'SKIP_WAITING' });
                            }
                        });
                    });

                    // Comprobar actualizaciones periódicamente cada 15 minutos
                    setInterval(() => {
                        reg.update().catch(() => {});
                    }, 15 * 60 * 1000);

                    // Comprobar actualizaciones cuando la pestaña vuelve a ser visible
                    document.addEventListener('visibilitychange', () => {
                        if (document.visibilityState === 'visible') {
                            reg.update().catch(() => {});
                            if (typeof cargarConfiguracionesSistema === 'function') {
                                cargarConfiguracionesSistema().catch(() => {});
                            }
                        }
                    });
                })
                .catch(err => console.warn('[PWA] Error registrando SW:', err));
        });
    }

    // 2. Botón de instalación (beforeinstallprompt)
    let deferredPrompt = null;
    const banner = document.getElementById('pwaInstallBanner');
    const closeBtn = document.getElementById('pwaInstallClose');

    window.addEventListener('beforeinstallprompt', e => {
        e.preventDefault();
        deferredPrompt = e;
        // Mostrar solo si el usuario no lo descartó antes
        if (!localStorage.getItem('pwa_install_dismissed')) {
            setTimeout(() => {
                if (banner) banner.classList.add('show');
            }, 3000); // Esperar 3s para no interrumpir la carga
        }
    });

    // Clic en el banner → lanzar prompt de instalación
    if (banner) {
        banner.addEventListener('click', async e => {
            if (e.target === closeBtn || closeBtn.contains(e.target)) return;
            if (!deferredPrompt) return;
            banner.classList.remove('show');
            deferredPrompt.prompt();
            const { outcome } = await deferredPrompt.userChoice;
            console.log('[PWA] Resultado instalación:', outcome);
            deferredPrompt = null;
            if (outcome === 'dismissed') {
                localStorage.setItem('pwa_install_dismissed', '1');
            }
        });
    }

    // Cerrar banner
    if (closeBtn) {
        closeBtn.addEventListener('click', e => {
            e.stopPropagation();
            banner.classList.remove('show');
            localStorage.setItem('pwa_install_dismissed', '1');
        });
    }

    // 3. Detectar si ya está instalada como PWA
    window.addEventListener('appinstalled', () => {
        console.log('[PWA] App instalada exitosamente');
        if (banner) banner.classList.remove('show');
        if (typeof mostrarToast === 'function') {
            mostrarToast('✅ TCONTROL instalada en tu dispositivo', 'success');
        }
    });
})();

// Escuchar actualización de archivados en segundo plano (actualización silenciosa)
let _sincronizandoArchivadosIndex = false;
window.addEventListener('archivadosActualizados', async () => {
    if (typeof isAuthenticated !== 'undefined' && isAuthenticated && !_sincronizandoArchivadosIndex && !cargandoRegistros) {
        _sincronizandoArchivadosIndex = true;
        try {
            console.log("🔄 Sincronizando registros históricos en segundo plano...");
            await obtenerRegistrosEmpleado(false);
            if (currentPage === 'home') {
                renderHomePage();
                if (typeof obtenerDiasFaltantes === 'function') {
                    let faltas = obtenerDiasFaltantes();
                    if (faltas.length > 0 && sessionStorage.getItem('justificar_popup_saltado') !== 'true') {
                        mostrarModalFaltasPasadas(faltas);
                    }
                }
            }
        } catch (e) {
            console.warn("Aviso al refrescar registros tras actualización de archivados:", e);
        } finally {
            setTimeout(() => { _sincronizandoArchivadosIndex = false; }, 5000);
        }
    }
});

// ========================================================
// SUBIDA DE FOTO DE PERFIL DEL USUARIO
// ========================================================
window.triggerProfilePhotoUpload = function (event) {
    if (event) event.stopPropagation();

    let fileInput = document.getElementById('hiddenProfilePhotoInput');
    if (!fileInput) {
        fileInput = document.createElement('input');
        fileInput.type = 'file';
        fileInput.id = 'hiddenProfilePhotoInput';
        fileInput.accept = 'image/*';
        fileInput.style.display = 'none';
        document.body.appendChild(fileInput);

        fileInput.addEventListener('change', async (e) => {
            const file = e.target.files[0];
            if (!file) return;

            showLoading(true);

            try {
                const reader = new FileReader();
                reader.onload = function (evt) {
                    const img = new Image();
                    img.onload = async function () {
                        const canvas = document.createElement('canvas');
                        const ctx = canvas.getContext('2d');

                        const maxSize = 160;
                        let w = img.width;
                        let h = img.height;

                        if (w > h) {
                            if (w > maxSize) {
                                h = Math.round((h * maxSize) / w);
                                w = maxSize;
                            }
                        } else {
                            if (h > maxSize) {
                                w = Math.round((w * maxSize) / h);
                                h = maxSize;
                            }
                        }

                        canvas.width = w;
                        canvas.height = h;
                        ctx.drawImage(img, 0, 0, w, h);

                        const base64Str = canvas.toDataURL('image/jpeg', 0.75);

                        try {
                            const res = await jsonpRequest({
                                accion: 'actualizarEmpleado',
                                empleadoId: empleado.id,
                                campo: 'foto_url',
                                valor: base64Str
                            });

                            if (res.ok) {
                                empleado.foto_url = base64Str;
                                await mostrarSplashTransicion({
                                    titulo: "¡Foto Actualizada!",
                                    nombreEmpleado: empleado.nombre,
                                    subtitulo: "Tu nueva fotografía de perfil ya está activa en tu credencial digital.",
                                    icono: "badge",
                                    detalles: [
                                        "Imagen optimizada y procesada",
                                        "Credencial corporativa sincronizada"
                                    ],
                                    duracion: 1400
                                });

                                // Refrescar la página actual
                                if (currentPage === 'home') {
                                    renderHomePage();
                                } else if (currentPage === 'profile') {
                                    await renderProfilePage();
                                }
                            } else {
                                mostrarToast(res.error || 'Error al guardar la foto', 'error');
                            }
                        } catch (err) {
                            mostrarToast('Error de red al guardar la foto', 'error');
                        } finally {
                            showLoading(false);
                        }
                    };
                    img.src = evt.target.result;
                };
                reader.readAsDataURL(file);
            } catch (err) {
                mostrarToast('Error procesando imagen', 'error');
                showLoading(false);
            }
        });
    }

    fileInput.click();
};

// ========================================================
// ponytail: emergencias y simulacros
// ========================================================
let selectedStatusVal = "";
const EM_SUGERENCIAS = {
    'A salvo': ['Estoy en el punto de encuentro', 'Sin novedades en mi área', 'Estoy con visitantes', 'Estoy fuera de la planta'],
    'Requiere ayuda': ['Estoy herido', 'Estoy atrapado', 'Necesito asistencia médica', 'No puedo salir']
};
window.selectEmStatus = function (status) {
    selectedStatusVal = status;
    const ayuda = status === 'Requiere ayuda';
    [['btnEstSalvo', !ayuda], ['btnEstAyuda', ayuda]].forEach(([id, on]) => {
        const b = document.getElementById(id);
        if (b) { b.classList.toggle('on', on); b.setAttribute('aria-checked', on ? 'true' : 'false'); }
    });
    const sug = document.getElementById('emSug');
    if (sug) sug.innerHTML = EM_SUGERENCIAS[status].map(t => `<button type="button" class="em-f-chip" onclick="emSugerir('emComments', this.textContent)">${escapeHtml(t)}</button>`).join('');
    const ta = document.getElementById('emComments');
    if (ta) ta.placeholder = ayuda ? 'Dónde estás y qué pasa (ej.: bodega 2, me torcí el tobillo)' : 'Ej.: Ya estoy en el punto de encuentro';
    const enviar = document.getElementById('emBtnEnviar');
    if (enviar) {
        enviar.disabled = false;
        enviar.className = 'em-f-enviar ' + (ayuda ? 'em-f-enviar-ayuda' : 'em-f-enviar-ok');
        enviar.innerHTML = ayuda ? '<i class="fas fa-hand-paper"></i> Enviar pedido de ayuda' : '<i class="fas fa-paper-plane"></i> Enviar: estoy a salvo';
    }
};
// Agrega una sugerencia al comentario (sin repetirla)
window.emSugerir = function (idCampo, texto) {
    const ta = document.getElementById(idCampo);
    if (!ta) return;
    const actual = ta.value.trim();
    if (actual.toLowerCase().includes(texto.toLowerCase())) return;
    ta.value = (actual ? actual + '. ' : '') + texto;
    ta.dispatchEvent(new Event('input'));
};
window.emContar = function (ta) {
    const c = document.getElementById('emComCont');
    if (c) c.textContent = ta.value.length;
};

window.enviarReporteEmergencia = async function () {
    if (!selectedStatusVal) {
        mostrarToast('Por favor, selecciona tu estado actual', 'warning');
        return;
    }
    const comentarios = document.getElementById('emComments')?.value || '';
    const btn = document.getElementById('emBtnEnviar');
    const htmlBtn = btn ? btn.innerHTML : '';
    if (btn) { btn.disabled = true; btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Enviando…'; }
    try {
        await emEnviarEstado(selectedStatusVal, comentarios);
        mostrarToast('Reporte de estado enviado correctamente', 'success');
        selectedStatusVal = '';
        renderEstadoPage();
    } catch (e) {
        mostrarToast(e.message || 'No se pudo enviar el reporte', 'error');
        if (btn) { btn.disabled = false; btn.innerHTML = htmlBtn; }
    }
};

// ========== Emergencia: aviso a pantalla completa y reporte en un toque ==========
// El aviso aparece apenas se activa la alerta (escucha en tiempo real + sondeo de 10 s) hasta que la persona
// reporta. El reporte se guarda ligado al evento (FirebaseBackend.reportarEmergencia): no exige haber marcado entrada.
let emReporteActual = null;       // { eventoId, estado, consultado } del evento vigente
let emAvisoPospuestoHasta = 0;
let emEscucha = null;
const emEventoActual = () => (configuracionesSistema && configuracionesSistema.emergencia) || { activa: false };
const emIdActual = () => (window.FirebaseBackend && window.FirebaseBackend._eventoEmergenciaId) ? window.FirebaseBackend._eventoEmergenciaId(emEventoActual()) : '';

async function emEnviarEstado(estado, comentario) {
    const r = await window.FirebaseBackend.reportarEmergencia({
        empleadoId: empleado.id, nombre: empleado.nombre, estado, comentario,
        lat: (posicion && posicion.lat) || '', lng: (posicion && posicion.lng) || '', origen: 'APP'
    });
    if (!r || r.error) throw new Error((r && r.error) || 'No se pudo enviar el reporte');
    emReporteActual = { eventoId: r.eventoId, estado: r.estado, consultado: true };
    emPintarBarra();
    return r;
}

// Consulta (una vez por evento) si la persona ya reportó
async function emConsultarReporte() {
    const id = emIdActual();
    if (!id) return null;
    if (emReporteActual && emReporteActual.eventoId === id && emReporteActual.consultado) return emReporteActual;
    emReporteActual = { eventoId: id, estado: null, consultado: false };
    try {
        const r = await window.FirebaseBackend.miReporteEmergencia(empleado.id, id);
        if (emReporteActual.eventoId === id) { emReporteActual.estado = r ? r.estado : null; emReporteActual.consultado = true; }
    } catch (e) { console.warn('Emergencia: no se pudo consultar el reporte', e); }
    // Reporte hecho con una versión anterior de la app: estado en la ENTRADA de hoy, posterior al inicio del evento
    if (emReporteActual.eventoId === id && !emReporteActual.estado) {
        const em = emEventoActual();
        const inicio = em.inicio ? Date.parse(em.inicio) : 0;
        const hoy = getLocalHoyStr(new Date());
        const ent = (registrosCompletos || []).find(x => getVal(x, 'tipo', 3) === 'ENTRADA' && getVal(x, 'fecha', 0) === hoy && x.estado);
        const ms = ent && ent.estado_timestamp ? Number(ent.estado_timestamp) || Date.parse(ent.estado_timestamp) || 0 : 0;
        if (ent && (!inicio || ms >= inicio)) emReporteActual.estado = String(ent.estado).startsWith('Requiere') ? 'Requiere ayuda' : 'A salvo';
    }
    return emReporteActual;
}

async function emRevisarAviso() {
    if (!isAuthenticated || !empleado || !empleado.id) return;
    const em = emEventoActual();
    emPintarBarra();
    if (!em.activa) { emCerrarAviso(); return; }
    const rep = await emConsultarReporte();
    emPintarBarra();
    if (rep && rep.estado) { if (!document.querySelector('#emAviso .em-av-listo')) emCerrarAviso(); return; }
    if (Date.now() < emAvisoPospuestoHasta) return;
    // Ya está en pantalla: no se redibuja (perdería lo que la persona está escribiendo o el paso en curso)
    if (document.getElementById('emAviso')) return;
    emMostrarAviso(em);
}

// Barra superior mientras hay una alerta activa (reemplaza al botón flotante): visible en todas las páginas
// menos en Estado, que ya muestra el evento arriba
function emPintarBarra() {
    const b = document.getElementById('emBarraApp');
    if (!b) return;
    const em = emEventoActual();
    if (!isAuthenticated || !em.activa || currentPage === 'estado') { if (!b.hidden) { b.hidden = true; b.innerHTML = ''; b.dataset.k = ''; } return; }
    const rep = emReporteActual && emReporteActual.eventoId === emIdActual() ? emReporteActual.estado : null;
    const k = `${em.nombre}|${rep}|${estado.esSupervisor}`;
    if (b.dataset.k === k && !b.hidden) return;
    b.dataset.k = k;
    b.className = 'em-barra-app' + (rep === 'A salvo' ? ' ok' : '');
    b.innerHTML = `<span class="em-pulso"></span>
        <button type="button" class="em-barra-app-txt" onclick="navigateTo('estado')">
            <strong>${escapeHtml(em.nombre || 'Emergencia')}</strong>
            <small>${rep === 'A salvo' ? '<i class="fas fa-check"></i> Reportaste: a salvo' : rep ? '<i class="fas fa-hands-helping"></i> Pediste ayuda' : 'Toca para reportar tu estado'}</small>
        </button>
        ${estado.esSupervisor ? '<button type="button" class="em-barra-app-btn sec" onclick="abrirTomaLista()" aria-label="Tomar lista" title="Tomar lista"><i class="fas fa-clipboard-check"></i></button>' : ''}
        ${rep ? '' : `<button type="button" class="em-barra-app-btn" onclick="emMostrarAviso(emEventoActual())">Reportar</button>`}`;
    b.hidden = false;
}
window.emPintarBarra = emPintarBarra;

function emCerrarAviso() {
    const m = document.getElementById('emAviso');
    if (m) m.remove();
}

function emMostrarAviso(em, paso) {
    let m = document.getElementById('emAviso');
    const nuevo = !m;
    if (!m) {
        m = document.createElement('div');
        m.id = 'emAviso';
        m.setAttribute('role', 'alertdialog');
        m.setAttribute('aria-modal', 'true');
        m.style.cssText = 'position:fixed; inset:0; z-index:100000; background:linear-gradient(160deg,#7f1d1d,#dc2626); color:#fff; display:flex; align-items:center; justify-content:center; padding:20px; overflow:auto;';
        document.body.appendChild(m);
    }
    const nombreEv = escapeHtml(em.nombre || 'Emergencia');
    const btn = 'width:100%; border:none; border-radius:18px; padding:22px 16px; font-size:21px; font-weight:900; display:flex; align-items:center; justify-content:center; gap:12px; cursor:pointer; box-shadow:0 8px 24px rgba(0,0,0,.25);';
    let cuerpo;
    if (paso === 'ayuda') {
        cuerpo = `<h2 style="margin:0 0 6px; font-size:24px; font-weight:900;">Pide ayuda</h2>
            <p style="margin:0 0 14px; font-size:15px; opacity:.95;">Escribe dónde estás o qué pasa (opcional) y envía. La brigada lo verá al instante.</p>
            <div style="display:flex; flex-wrap:wrap; gap:8px; justify-content:center; margin-bottom:10px;">${EM_SUGERENCIAS['Requiere ayuda'].map(t => `<button type="button" onclick="emSugerir('emAvComent', this.textContent)" style="border:1.5px solid rgba(255,255,255,.55); background:rgba(255,255,255,.14); color:#fff; border-radius:999px; padding:8px 12px; font-size:14px; font-weight:700; cursor:pointer;">${t}</button>`).join('')}</div>
            <textarea id="emAvComent" rows="3" maxlength="300" placeholder="Ej.: Estoy en bodega, me torcí el tobillo" style="width:100%; box-sizing:border-box; border:none; border-radius:14px; padding:14px; font-size:16px; font-family:inherit; margin-bottom:14px;"></textarea>
            <button type="button" onclick="emEnviarDesdeAviso('Requiere ayuda')" style="${btn} background:#fff; color:#b91c1c;"><i class="fas fa-hand-paper"></i> Enviar pedido de ayuda</button>
            <button type="button" onclick="emMostrarAviso(emEventoActual())" style="margin-top:14px; background:none; border:none; color:#fff; font-size:15px; text-decoration:underline; cursor:pointer;">Volver</button>`;
    } else if (paso === 'enviando') {
        cuerpo = `<div style="font-size:42px; margin-bottom:10px;"><i class="fas fa-spinner fa-spin"></i></div>
            <h2 style="margin:0; font-size:22px; font-weight:900;">Enviando tu reporte…</h2>
            <p style="margin:8px 0 0; opacity:.9;">No cierres la app.</p>`;
    } else if (paso === 'ok' || paso === 'okAyuda') {
        const ok = paso === 'ok';
        m.style.background = ok ? 'linear-gradient(160deg,#065f46,#16a34a)' : 'linear-gradient(160deg,#7f1d1d,#b91c1c)';
        cuerpo = `<div class="em-av-listo" style="font-size:56px; margin-bottom:6px;"><i class="fas ${ok ? 'fa-check-circle' : 'fa-hands-helping'}"></i></div>
            <h2 style="margin:0 0 8px; font-size:24px; font-weight:900;">${ok ? 'Reporte enviado: A SALVO' : 'Pedido de ayuda enviado'}</h2>
            <p style="margin:0 0 18px; font-size:15px; opacity:.95;">${ok ? 'Sigue las indicaciones de la brigada y dirígete al punto de encuentro.' : 'La brigada ya fue avisada. Quédate en un lugar seguro y, si puedes, mantén el teléfono contigo.'}</p>
            ${estado.esSupervisor ? `<button type="button" onclick="abrirTomaLista()" style="${btn} background:#0f172a; color:#fff; font-size:18px; padding:16px; margin-bottom:12px;"><i class="fas fa-clipboard-check"></i> Tomar lista</button>` : ''}
            <button type="button" onclick="emCerrarAviso(); if (typeof renderHomePage === 'function' && currentPage === 'home') renderHomePage();" style="${btn} background:#fff; color:#0f172a; font-size:18px; padding:16px;">Entendido</button>`;
    } else {
        m.style.background = 'linear-gradient(160deg,#7f1d1d,#dc2626)';
        cuerpo = `<div style="font-size:52px; margin-bottom:4px;"><i class="fas fa-exclamation-triangle fa-beat" style="--fa-animation-duration:1.4s;"></i></div>
            <p style="margin:0; font-size:13px; font-weight:800; letter-spacing:.12em; text-transform:uppercase; opacity:.9;">Alerta activa</p>
            <h2 style="margin:4px 0 6px; font-size:26px; font-weight:900; line-height:1.15;">${nombreEv}</h2>
            <p style="margin:0 0 22px; font-size:16px; opacity:.95;">Reporta tu estado <b>ahora</b>. Un toque es suficiente.</p>
            <button type="button" onclick="emEnviarDesdeAviso('A salvo')" style="${btn} background:#fff; color:#15803d; margin-bottom:14px;"><span style="font-size:28px;">🟢</span> ESTOY A SALVO</button>
            <button type="button" onclick="emMostrarAviso(emEventoActual(), 'ayuda')" style="${btn} background:#1f2937; color:#fff;"><span style="font-size:28px;">🔴</span> NECESITO AYUDA</button>
            <div id="emAvError" role="alert" style="display:none; margin-top:14px; background:rgba(0,0,0,.25); border-radius:12px; padding:10px 12px; font-size:14px;"></div>
            <button type="button" onclick="emPosponerAviso()" style="margin-top:18px; background:none; border:none; color:#fff; font-size:14px; opacity:.85; text-decoration:underline; cursor:pointer;">Recordármelo en 2 minutos</button>`;
    }
    m.innerHTML = `<div style="width:100%; max-width:420px; text-align:center;">${cuerpo}</div>`;
    if (nuevo) { try { if (navigator.vibrate) navigator.vibrate([400, 200, 400, 200, 400]); } catch (e) { } }
    if (paso === 'ayuda') { const t = document.getElementById('emAvComent'); if (t) t.focus(); }
}

window.emMostrarAviso = emMostrarAviso;
window.emCerrarAviso = emCerrarAviso;
window.emEventoActual = emEventoActual;
window.emPosponerAviso = function () { emAvisoPospuestoHasta = Date.now() + 2 * 60 * 1000; emCerrarAviso(); };
window.emEnviarDesdeAviso = async function (estado) {
    const comentario = estado === 'Requiere ayuda' ? (document.getElementById('emAvComent')?.value || '') : '';
    emMostrarAviso(emEventoActual(), 'enviando');
    try {
        await emEnviarEstado(estado, comentario);
        emMostrarAviso(emEventoActual(), estado === 'A salvo' ? 'ok' : 'okAyuda');
        if (currentPage === 'estado') renderEstadoPage();
    } catch (e) {
        emMostrarAviso(emEventoActual(), estado === 'Requiere ayuda' ? 'ayuda' : undefined);
        const box = document.getElementById('emAvError');
        if (box) { box.textContent = (e.message || 'No se pudo enviar') + '. Revisa tu conexión e inténtalo otra vez.'; box.style.display = 'block'; }
        else mostrarToast(e.message || 'No se pudo enviar el reporte', 'error');
    }
};

// ========== Toma de lista (supervisores, Sup. Admin y Admin Master) ==========
// Usa el tablero en vivo del panel (JS/supervisor/supervisor_emergencias.js): reportes al instante,
// pendientes en planta, «Marcar a salvo» en el punto de encuentro (queda con el nombre de quien toma la lista).
window.abrirTomaLista = async function () {
    if (!estado.esSupervisor) return;
    if (typeof window.cargarEmergenciasSupervisor !== 'function') { mostrarToast('Actualiza la app para usar la toma de lista', 'warning'); return; }
    emCerrarAviso();
    window.EM_QUIEN = empleado.nombre || empleado.id;
    window.EM_QUIEN_ID = empleado.id;
    let m = document.getElementById('emListaApp');
    if (!m) {
        m = document.createElement('div');
        m.id = 'emListaApp';
        m.className = 'em-lista-app';
        m.innerHTML = `<div class="em-lista-app-cab"><h2><i class="fas fa-clipboard-check"></i> Toma de lista</h2>
            <button type="button" onclick="cerrarTomaLista()" aria-label="Cerrar toma de lista"><i class="fas fa-times"></i> Cerrar</button></div>
            <div class="em-lista-app-cuerpo"><div id="emPanelEnVivo"><div class="em-cargando"><i class="fas fa-spinner fa-spin"></i> Conectando en tiempo real…</div></div></div>`;
        document.body.appendChild(m);
    }
    // Nombres, áreas y teléfonos del personal (una vez por sesión)
    if (!Array.isArray(window.empCache) || !window.empCache.length) {
        try {
            const snap = await window.firebase.firestore().collection('empleados').get();
            window.empCache = snap.docs.map(d => {
                const x = d.data() || {};
                return { id: d.id, nombre: x.nombre || d.id, area: x.area || '', telefono: x.telefono || x.celular || '', foto_url: x.foto_url || x.fotoUrl || x.foto || '', activo: x.activo };
            }).filter(e => String(e.activo || 'SI').toUpperCase() !== 'NO');
        } catch (e) { console.warn('Toma de lista: no se cargó el personal', e); }
    }
    window.cargarEmergenciasSupervisor();
};
window.cerrarTomaLista = function () {
    const m = document.getElementById('emListaApp');
    if (m) m.remove();
};

// Escucha en tiempo real de configuracion/emergencia (además del sondeo de 10 s)
function emIniciarEscucha() {
    if (emEscucha || !window.firebase || !window.firebase.firestore || !isAuthenticated) return;
    try {
        emEscucha = window.firebase.firestore().collection('configuracion').doc('emergencia').onSnapshot(doc => {
            if (!configuracionesSistema) configuracionesSistema = {};
            const antes = !!(configuracionesSistema.emergencia && configuracionesSistema.emergencia.activa);
            configuracionesSistema.emergencia = doc.exists ? doc.data() : { activa: false };
            const ahora = !!configuracionesSistema.emergencia.activa;
            if (antes !== ahora) {
                _lastEmActiva = ahora;
                actualizarInterfazSegunCargo();
                if (currentPage === 'home') renderHomePage();
                else if (currentPage === 'estado') renderEstadoPage();
            }
            emRevisarAviso();
        }, err => { console.warn('Emergencia (escucha):', err); emEscucha = null; });
    } catch (e) { emEscucha = null; }
}

window.toggleAlertaEmergencia = async function (activa) {
    const nombre = document.getElementById('emEventName')?.value || '';
    if (activa && !nombre.trim()) {
        mostrarToast('Por favor, ingresa el nombre de la emergencia o simulacro', 'warning');
        return;
    }
    if (!confirm(activa ? `¿Iniciar la alerta «${nombre.trim()}»? Todo el personal recibirá el aviso en la app.` : '¿Finalizar la alerta en curso?')) return;

    showLoading(true);
    try {
        const res = await jsonpRequest({
            accion: 'toggleEmergencia',
            activa: activa,
            nombre: nombre,
            empleadoId: empleado.id
        });
        if (res.ok) {
            mostrarToast(activa ? 'Alerta de emergencia INICIADA' : 'Alerta de emergencia FINALIZADA', 'success');
            await cargarConfiguracionesSistema();
            actualizarInterfazSegunCargo();
            renderEstadoPage();
        } else {
            mostrarToast(res.error || 'Error al actualizar alerta', 'error');
        }
    } catch (e) {
        mostrarToast('Error de conexión', 'error');
    } finally {
        showLoading(false);
    }
};

async function renderEstadoPage() {
    const mainContent = document.getElementById('mainContent');
    if (!mainContent) return;

    try {
        await cargarConfiguracionesSistema();
    } catch (e) { }

    const em = (configuracionesSistema && configuracionesSistema.emergencia) || { activa: false, nombre: '' };
    const ev = escapeHtml(em.nombre || 'Emergencia');
    const horaIni = em.inicio ? new Date(em.inicio).toLocaleTimeString('es-EC', { hour: '2-digit', minute: '2-digit' }) : '';
    selectedStatusVal = '';

    let html = `<div class="page em-f">`;
    html += em.activa
        ? `<div class="em-f-hero em-f-hero-activa"><span class="em-pulso"></span><div>
                <small>Alerta activa${horaIni ? ' · desde las ' + horaIni : ''}</small><h3>${ev}</h3>
                <p>Reporta tu estado y sigue las indicaciones de la brigada.</p></div></div>`
        : `<div class="em-f-hero"><i class="fas fa-shield-alt"></i><div>
                <h3>Todo en orden</h3><p>No hay simulacros ni emergencias activas en este momento.</p></div></div>`;

    if (estado.esSupervisor) {
        html += `<button type="button" class="em-f-tomar" onclick="abrirTomaLista()">
                <i class="fas fa-clipboard-check"></i> Tomar lista
                ${em.activa ? '<span class="em-f-envivo">EN VIVO</span>' : '<span class="em-f-tenue">(último evento)</span>'}</button>`;
    }

    const htmlAntesRep = html;
    if (em.activa) {
        // Ya reportado = hay reporte para ESTE evento (un estado de una prueba anterior del día no cuenta)
        const rep = await emConsultarReporte();
        if (rep && rep.estado) {
            const ayudaRep = rep.estado === 'Requiere ayuda';
            html += `<div class="em-f-card em-f-hecho ${ayudaRep ? 'ayuda' : 'ok'}">
                    <i class="fas ${ayudaRep ? 'fa-hands-helping' : 'fa-check-circle'}"></i>
                    <h4>${ayudaRep ? 'Pediste ayuda' : 'Reportaste: a salvo'}</h4>
                    <p>${ayudaRep ? 'La brigada ya fue avisada. Quédate en un lugar seguro y mantén el teléfono contigo.' : 'Tu estado quedó registrado para este evento. Dirígete o permanece en el punto de encuentro.'}</p>
                    <button type="button" class="em-f-sec" onclick="emMostrarAviso(emEventoActual())"><i class="fas fa-sync-alt"></i> Cambiar mi estado</button>
                    <button type="button" class="em-f-link" onclick="navigateTo('home')">Ir al inicio</button>
                </div>`;
        } else {
            html += `<div class="em-f-card">
                    <h4 class="em-f-titulo">¿Cómo estás?</h4>
                    <div class="em-f-opciones" role="radiogroup" aria-label="Tu estado">
                        <button type="button" role="radio" aria-checked="false" id="btnEstSalvo" class="em-f-op em-f-op-ok" onclick="selectEmStatus('A salvo')">
                            <i class="fas fa-check-circle"></i><b>Estoy a salvo</b><small>Estoy bien o ya en el punto de encuentro</small></button>
                        <button type="button" role="radio" aria-checked="false" id="btnEstAyuda" class="em-f-op em-f-op-ayuda" onclick="selectEmStatus('Requiere ayuda')">
                            <i class="fas fa-hand-paper"></i><b>Necesito ayuda</b><small>Estoy herido, atrapado o no puedo salir</small></button>
                    </div>
                    <label for="emComments" class="em-f-label">Comentario <span>(opcional)</span></label>
                    <div class="em-f-sugs" id="emSug"></div>
                    <textarea id="emComments" class="em-f-input" rows="2" maxlength="300" placeholder="Primero elige tu estado" oninput="emContar(this)"></textarea>
                    <div class="em-f-cont"><span id="emComCont">0</span>/300</div>
                    <button type="button" id="emBtnEnviar" class="em-f-enviar" disabled onclick="enviarReporteEmergencia()">Elige tu estado para enviar</button>
                </div>`;
        }
    }

    if (estado.esSupervisor) {
        // Supervisor: «Mi estado» y «Control de la alerta» en pestañas (los demás ven solo su reporte)
        const parteRep = html.slice(htmlAntesRep.length);
        html = htmlAntesRep + (window.TcPestanas ? window.TcPestanas.barra('estado', [
            { id: 'reporte', texto: 'Mi estado', icono: 'fa-user-shield' },
            { id: 'control', texto: 'Control de la alerta', icono: 'fa-tools' }]) : '')
            + `<div data-pest="reporte">${parteRep || '<div class="em-f-card"><p class="em-f-nota">No hay una alerta activa para reportar.</p></div>'}</div>`;
    }
    if (estado.esSupervisor) {
        const sugerido = 'Simulacro ' + new Date().toLocaleDateString('es-EC');
        html += `<div class="em-f-card em-f-control">
                <h4 class="em-f-titulo"><i class="fas fa-tools"></i> Control de la alerta</h4>
                ${em.activa ? `
                <p class="em-f-nota">«${ev}» está en curso${horaIni ? ' desde las ' + horaIni : ''}. Al finalizar, el resultado queda en «Tomar lista».</p>
                <button type="button" class="em-f-fin" onclick="toggleAlertaEmergencia(false)"><i class="fas fa-flag-checkered"></i> Finalizar alerta</button>` : `
                <label for="emEventName" class="em-f-label">Nombre del evento</label>
                <input type="text" id="emEventName" class="em-f-input" maxlength="80" value="${escapeHtml(sugerido)}" placeholder="Ej.: Simulacro de sismo">
                <div class="em-f-sugs">${['Simulacro de sismo', 'Simulacro de incendio', 'Evacuación', 'Emergencia real'].map(t =>
                    `<button type="button" class="em-f-chip" onclick="document.getElementById('emEventName').value = this.textContent + ' ${new Date().toLocaleDateString('es-EC')}'">${t}</button>`).join('')}</div>
                <button type="button" class="em-f-iniciar" onclick="toggleAlertaEmergencia(true)"><i class="fas fa-bullhorn"></i> Iniciar alerta</button>
                <p class="em-f-nota"><i class="fas fa-info-circle"></i> Todo el personal recibirá un aviso a pantalla completa para reportar su estado.</p>`}
            </div>`;
        html = html.slice(0, html.lastIndexOf('<div class="em-f-card em-f-control">')) +
            `<div data-pest="control">` + html.slice(html.lastIndexOf('<div class="em-f-card em-f-control">')) + `</div>`;
    }

    html += `</div>`;
    mainContent.innerHTML = html;
    if (estado.esSupervisor && window.TcPestanas) window.TcPestanas.montar(mainContent, 'estado', { inicial: em.activa ? 'reporte' : 'control' });
}
// ========================================================
