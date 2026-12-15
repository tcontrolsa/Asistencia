/**
 * TCONTROL 2026 - Core & Configuration
 * Centraliza el objeto de configuración maestro, fallbacks y utilidades globales.
 */

// ========== CONFIGURACIÓN GLOBAL MAESTRA (FUENTE ÚNICA DE VERDAD) ==========
window.TCONTROL_CONFIG = {
    API_URL: 'https://script.google.com/macros/s/AKfycbxgmtQXWi-qDYyjT8kG6jsIEWZPbXXcHtLMaYqTlx2Allv7qkb9oe6ZGYt6lP6lCPZb/exec',
    ADMIN_ID: "1058",
    LAT_EMPRESA: -0.1288771313385675,
    LNG_EMPRESA: -78.47896772889067,
    RADIO_METROS: 250,
    HORA_LIMITE_ALMUERZO: "09:30",
    HORA_INICIO_ESPERADA: "07:30", // Homologado
    HORA_ENTRADA_LIMITE: "07:45",  // Homologado
    HORA_SALIDA: "16:15",          // Homologado
    ALMUERZO_ACTIVO: true,
    WHATSAPP_NUMBER: "593963561149",
    WHATSAPP_MESSAGE: "Hola, necesito soporte técnico para el sistema CONTROL 2026"
};

window.fixFotoUrl = window.formatearUrlFoto = function(url, size = 200) {
    if (!url || typeof url !== 'string') return '';
    url = url.trim();
    if (url.startsWith('data:image') || url.startsWith('blob:')) return url;

    // Si ya es googleusercontent, asegurar parámetro de tamaño
    if (url.includes('googleusercontent.com/d/')) {
        if (!url.includes('=')) {
            return `${url}=w${size}`;
        }
        return url;
    }

    // Si es un link de Google Drive (formato /file/d/ID/view o ?id=ID o /d/ID)
    if (url.includes('drive.google.com') || url.includes('docs.google.com') || url.includes('googleusercontent.com')) {
        let fileId = '';
        if (url.includes('/file/d/')) {
            const m = url.match(/\/file\/d\/([a-zA-Z0-9_-]+)/);
            if (m) fileId = m[1];
        } else if (url.includes('id=')) {
            const m = url.match(/[?&]id=([a-zA-Z0-9_-]+)/);
            if (m) fileId = m[1];
        } else if (url.includes('/d/')) {
            const m = url.match(/\/d\/([a-zA-Z0-9_-]+)/);
            if (m) fileId = m[1];
        }
        if (fileId) {
            return `https://lh3.googleusercontent.com/d/${fileId}=w${size}`;
        }
    }
    return url;
};

// ========== CRIPTOGRAFÍA Y SEGURIDAD ==========
function sha256PureJs(ascii) {
    function rightRotate(value, amount) { return (value >>> amount) | (value << (32 - amount)); }
    var i, j, result = '', words = [];
    var asciiBitLength = ascii.length * 8;
    var hash = [
        0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a,
        0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19
    ];
    var k = [
        0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
        0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
        0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
        0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
        0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
        0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
        0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
        0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2
    ];

    for (i = 0; i < ascii.length; i++) {
        j = i >> 2;
        words[j] = (words[j] || 0) | ((ascii.charCodeAt(i) & 0xff) << (8 * (3 - (i % 4))));
    }
    words[asciiBitLength >> 5] = (words[asciiBitLength >> 5] || 0) | (0x80 << (24 - (asciiBitLength % 32)));
    var totalWords = (((asciiBitLength + 64) >> 9) << 4) + 16;
    for (i = (asciiBitLength >> 5) + 1; i < totalWords; i++) words[i] = 0;
    words[totalWords - 1] = asciiBitLength;

    for (i = 0; i < words.length; i += 16) {
        var w = words.slice(i, i + 16);
        var oldHash = hash.slice();
        for (j = 0; j < 64; j++) {
            if (j >= 16) {
                var s0 = rightRotate(w[j - 15], 7) ^ rightRotate(w[j - 15], 18) ^ (w[j - 15] >>> 3);
                var s1 = rightRotate(w[j - 2], 17) ^ rightRotate(w[j - 2], 19) ^ (w[j - 2] >>> 10);
                w[j] = (w[j - 16] + s0 + w[j - 7] + s1) | 0;
            }
            var s1 = rightRotate(hash[4], 6) ^ rightRotate(hash[4], 11) ^ rightRotate(hash[4], 25);
            var ch = (hash[4] & hash[5]) ^ ((~hash[4]) & hash[6]);
            var temp1 = (hash[7] + s1 + ch + k[j] + (w[j] || 0)) | 0;
            var s0 = rightRotate(hash[0], 2) ^ rightRotate(hash[0], 13) ^ rightRotate(hash[0], 22);
            var maj = (hash[0] & hash[1]) ^ (hash[0] & hash[2]) ^ (hash[1] & hash[2]);
            var temp2 = (s0 + maj) | 0;

            hash[7] = hash[6];
            hash[6] = hash[5];
            hash[5] = hash[4];
            hash[4] = (hash[3] + temp1) | 0;
            hash[3] = hash[2];
            hash[2] = hash[1];
            hash[1] = hash[0];
            hash[0] = (temp1 + temp2) | 0;
        }
        for (j = 0; j < 8; j++) hash[j] = (hash[j] + oldHash[j]) | 0;
    }

    for (i = 0; i < 8; i++) {
        var h = (hash[i] >>> 0).toString(16).padStart(8, '0');
        result += h;
    }
    return result;
}

async function hashPassword(str) {
    if (!str) return '';
    const cleanStr = str.toString().trim();
    if (window.crypto && window.crypto.subtle && typeof window.crypto.subtle.digest === 'function') {
        try {
            const encoder = new TextEncoder();
            const data = encoder.encode(cleanStr);
            const hashBuffer = await window.crypto.subtle.digest('SHA-256', data);
            const hashArray = Array.from(new Uint8Array(hashBuffer));
            return hashArray.map(b => b.toString(16).padStart(2, '0')).join('');
        } catch (e) {
            console.warn("Fallo crypto.subtle, usando sha256PureJs:", e);
        }
    }
    // sha256PureJs trabaja por bytes: se le pasa el texto en UTF-8 para que dé el mismo resultado que crypto.subtle (ñ, acentos)
    return sha256PureJs(unescape(encodeURIComponent(cleanStr)));
}
window.hashPassword = hashPassword;

// ========== COMUNICACIÓN API (SIMPLIFICADA / FALLBACK GLOBAL) ==========
async function jsonpRequest(params) {
    if (window.USE_FIREBASE && window.FirebaseBackend) {
        return await window.FirebaseBackend.procesarAccion(params);
    }

    return new Promise((resolve) => {
        const callback = `cb_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`;
        let settled = false;
        const script = document.createElement('script');

        const cleanup = () => {
            window[callback] = function() {};
            setTimeout(() => { delete window[callback]; }, 60000);
            if (script.parentNode) script.remove();
        };

        const timeout = setTimeout(() => {
            if (settled) return;
            settled = true;
            cleanup();
            resolve({ error: 'Timeout de conexión' });
        }, 15000);

        window[callback] = (data) => {
            if (settled) return;
            settled = true;
            clearTimeout(timeout);
            cleanup();
            resolve(data);
        };

        const query = Object.keys(params).map(k => `${k}=${encodeURIComponent(params[k])}`).join('&');
        script.src = `${window.TCONTROL_CONFIG.API_URL}?${query}&callback=${callback}`;
        script.onerror = () => {
            if (settled) return;
            settled = true;
            clearTimeout(timeout);
            cleanup();
            resolve({ error: 'Error de red' });
        };
        document.head.appendChild(script);
    });
}

// ========== UTILIDADES DE FORMATO ==========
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
            if (!isNaN(d.getTime())) return d.getHours() * 60 + d.getMinutes();
        }
        return null;
    }
    if (typeof valor === 'string') {
        let s = valor.trim();
        if (/^\d{4}-\d{2}-\d{2}T/.test(s) || s.includes('GMT') || s.includes('Z')) {
            let d = new Date(s);
            if (!isNaN(d.getTime())) return d.getHours() * 60 + d.getMinutes();
        }
        const ampmMatch = s.match(/(a\.?\s*m\.?|p\.?\s*m\.?|am|pm)/i);
        let m12 = s.match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?/);
        if (m12) {
            let h = parseInt(m12[1], 10);
            let m = parseInt(m12[2], 10);
            if (ampmMatch) {
                const isPm = /p/i.test(ampmMatch[1]);
                const isAm = /a/i.test(ampmMatch[1]);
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

// Formato de fecha estricto dd/mm/yyyy hh:mm:ss
function obtenerFechaHoraEstricta(dateObj = new Date()) {
    const d = String(dateObj.getDate()).padStart(2, '0');
    const m = String(dateObj.getMonth() + 1).padStart(2, '0');
    const y = dateObj.getFullYear();
    const hh = String(dateObj.getHours()).padStart(2, '0');
    const mm = String(dateObj.getMinutes()).padStart(2, '0');
    const ss = String(dateObj.getSeconds()).padStart(2, '0');
    return `${d}-${m}-${y} ${hh}:${mm}:${ss}`;
}

// ========== PULL TO REFRESH ==========
document.addEventListener('DOMContentLoaded', () => {
    // Desactivar en la vista del supervisor
    if (window.location.pathname.includes('supervisor') || document.getElementById('btnMobileMenu')) {
        return;
    }

    let startY = 0;
    let currentY = 0;
    let isPulling = false;
    
    const scrollContainer = document.querySelector('.main-content');
    if (!scrollContainer) {
        return;
    }

    let pptrIndicator = document.createElement('div');
    pptrIndicator.id = 'ptr-indicator';
    pptrIndicator.innerHTML = '<i class="fas fa-sync-alt" style="color:var(--red); font-size: 20px;"></i>';
    Object.assign(pptrIndicator.style, {
        position: 'fixed',
        top: '-60px',
        left: '50%',
        transform: 'translateX(-50%)',
        width: '40px',
        height: '40px',
        backgroundColor: 'white',
        borderRadius: '50%',
        boxShadow: '0 4px 12px rgba(0,0,0,0.15)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        zIndex: '10000',
        transition: 'top 0.2s ease, transform 0.2s ease'
    });
    document.body.appendChild(pptrIndicator);

    scrollContainer.addEventListener('touchstart', (e) => {
        if (scrollContainer.scrollTop <= 2) {
            startY = e.touches[0].clientY;
            currentY = startY;
            isPulling = true;
            pptrIndicator.style.transition = 'none';
        }
    }, { passive: true });

    scrollContainer.addEventListener('touchmove', (e) => {
        if (!isPulling) return;
        
        currentY = e.touches[0].clientY;
        let diff = currentY - startY;

        if (diff > 0 && scrollContainer.scrollTop <= 2) {
            if (e.cancelable) e.preventDefault();
            let pullDistance = Math.min(diff * 0.4, 90);
            pptrIndicator.style.top = `${-60 + pullDistance}px`;
            pptrIndicator.style.transform = `translateX(-50%) rotate(${pullDistance * 4}deg)`;
        } else if (diff < 0) {
            isPulling = false;
            pptrIndicator.style.transition = 'top 0.3s ease, transform 0.3s ease';
            pptrIndicator.style.top = '-60px';
        }
    }, { passive: false });

    scrollContainer.addEventListener('touchend', (e) => {
        if (!isPulling) return;
        isPulling = false;
        let diff = currentY - startY;
        if (diff > 100 && scrollContainer.scrollTop <= 2) {
            pptrIndicator.style.transition = 'top 0.3s ease, transform 0.3s ease';
            pptrIndicator.style.top = '20px';
            pptrIndicator.innerHTML = '<i class="fas fa-spinner fa-spin" style="color:var(--red); font-size: 20px;"></i>';
            setTimeout(() => {
                location.reload();
            }, 600);
        } else {
            pptrIndicator.style.transition = 'top 0.3s ease, transform 0.3s ease';
            pptrIndicator.style.top = '-60px';
        }
    });
});

// ========== FUNCIONES DE DISTANCIA GLOBAL Y UTILIDADES DE FECHA / SEGURIDAD ==========
function calcularDistancia(lat1, lon1, lat2, lon2) {
    const R = 6371e3;
    const φ1 = lat1 * Math.PI / 180;
    const φ2 = lat2 * Math.PI / 180;
    const Δφ = (lat2 - lat1) * Math.PI / 180;
    const Δλ = (lon2 - lon1) * Math.PI / 180;
    const a = Math.sin(Δφ / 2) ** 2 + Math.cos(φ1) * Math.cos(φ2) * Math.sin(Δλ / 2) ** 2;
    return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function parseFechaLocalStr(fStr) {
    if (!fStr) return null;
    const parts = String(fStr).trim().split('-');
    if (parts.length < 3) return null;
    const d = new Date(parseInt(parts[0], 10), parseInt(parts[1], 10) - 1, parseInt(parts[2], 10), 12, 0, 0);
    return isNaN(d.getTime()) ? null : d;
}

function escapeHtml(str) {
    if (str === null || str === undefined) return '';
    return String(str)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#039;');
}
window.escapeHtml = escapeHtml;

function normalizarFechaStr(fecha) {
    if (!fecha) return '';
    if (fecha instanceof Date && !isNaN(fecha.getTime())) {
        const y = fecha.getFullYear();
        const m = String(fecha.getMonth() + 1).padStart(2, '0');
        const d = String(fecha.getDate()).padStart(2, '0');
        return `${y}-${m}-${d}`;
    }
    const s = String(fecha).trim();
    if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
    if (/^\d{2}[-/]\d{2}[-/]\d{4}$/.test(s)) {
        const parts = s.split(/[-/]/);
        return `${parts[2]}-${parts[1].padStart(2, '0')}-${parts[0].padStart(2, '0')}`;
    }
    return s;
}
window.normalizarFechaStr = normalizarFechaStr;

// Orden cronológico de dos registros. La marca de tiempo puede ser un Timestamp de Firestore (marcaciones del día), una fecha ISO
// o un texto ("Mon Dec 14 2026 16:25:00 GMT-0500", lo archivado). Compararlas como texto mezclaba las fuentes y ponía una salida
// antes de su entrada (caso 1058 del 14/12: «Sin salida» y 5 h de descuento con la salida registrada).
window.registroMs = function (r) {
    const t = r && r.timestamp;
    if (t && typeof t === 'object') {
        try {
            if (typeof t.toMillis === 'function') return t.toMillis();
            if (typeof t.toDate === 'function') return t.toDate().getTime();
            if (t instanceof Date) return t.getTime();
            if (typeof t.seconds === 'number') return t.seconds * 1000;
            if (typeof t._seconds === 'number') return t._seconds * 1000;
        } catch (e) { }
    } else if (t) {
        const ms = Date.parse(t);
        if (!isNaN(ms)) return ms;
    }
    const f = String((r && r.fecha) || '').slice(0, 10), h = String((r && r.hora) || '').trim();
    if (/^\d{4}-\d{2}-\d{2}$/.test(f) && /^\d{1,2}:\d{2}(:\d{2})?$/.test(h)) {
        const ms = Date.parse(f + 'T' + (h.length <= 5 ? h + ':00' : h).padStart(8, '0'));
        if (!isNaN(ms)) return ms;
    }
    return null;
};
window.compararRegistros = function (a, b) {
    const x = window.registroMs(a), y = window.registroMs(b);
    if (x !== null && y !== null && x !== y) return x - y;
    return String((a && a.hora) || '').localeCompare(String((b && b.hora) || ''));
};

function generarDeviceToken(prefix = 'DEV') {
    return prefix + '_' + Math.random().toString(36).substr(2, 9).toUpperCase();
}
window.generarDeviceToken = generarDeviceToken;

// ========== MÓDULO LEGAL Y PROTECCIÓN DE DATOS PERSONALES (LOPDP ECUADOR) ==========
window.TCONTROL_LEGAL = {
    EMPRESA: "TCONTROL S.A.",
    NORMATIVA: "Ley Orgánica de Protección de Datos Personales (LOPDP) - Registro Oficial Suplemento 459 (República del Ecuador)",
    FECHA_VIGENCIA: "2026",
    RESPONSABLE_SOLICITUDES: "Talento Humano de TCONTROL S.A.",   // atiende las solicitudes de acceso, rectificación, eliminación y oposición
    FINALIDAD: "Control biométrico de asistencia, cumplimiento de jornada laboral, gestión de descansos y horas extraordinarias conforme al Código del Trabajo y la LOPDP.",
    
    // Descargo corto para pies de página, login y credenciales
    AVISO_CORTO: "TCONTROL S.A. trata sus datos personales, biométricos y de ubicación en estricto cumplimiento de la Ley Orgánica de Protección de Datos Personales (LOPDP Ecuador), exclusivamente para la gestión y control de la jornada laboral.",
    
    // Descargo específico para marcación con foto y GPS
    AVISO_MARCACION: "La fotografía y las coordenadas GPS se procesan única y exclusivamente al momento de la marcación para verificar identidad y presencia laboral dentro del perímetro autorizado (Arts. 7 y 25 LOPDP). No se realiza rastreo continuo.",
    
    // Descargo para archivo de desvinculaciones
    AVISO_DESVINCULACION: "El traslado de registros a la base de DESVINCULADOS se ampara en el Art. 21 de la LOPDP, Código del Trabajo y Ley de Seguridad Social, manteniéndose en custodia confidencial para fines exclusivos de auditorías patronales, tributarias y laborales durante el término de prescripción legal.",
    
    // Descargo para notificaciones de WhatsApp
    AVISO_WHATSAPP: "Aviso Legal: Mensaje automático institucional de TCONTROL S.A. emitido conforme a la LOPDP exclusivamente con fines de control y registro laboral."
};

/**
 * Abre el modal institucional con el aviso legal completo y descargos sobre protección de datos personales.
 */
window.abrirModalAvisoPrivacidad = function(seccion = 'general') {
    let modal = document.getElementById('modalAvisoPrivacidadTcontrol');
    if (!modal) {
        modal = document.createElement('div');
        modal.id = 'modalAvisoPrivacidadTcontrol';
        modal.className = 'tcontrol-legal-modal-overlay';
        modal.style.cssText = 'position:fixed; top:0; left:0; width:100%; height:100%; background:rgba(15,23,42,0.72); backdrop-filter:blur(4px); z-index:99999; display:flex; align-items:center; justify-content:center; padding:16px; box-sizing:border-box; animation:fadeIn 0.2s ease-out;';
        
        modal.innerHTML = `
            <div style="background:#ffffff; border-radius:20px; width:100%; max-width:680px; max-height:90vh; display:flex; flex-direction:column; box-shadow:0 25px 50px -12px rgba(0,0,0,0.25); border:1px solid #e2e8f0; overflow:hidden; font-family:'Outfit',system-ui,-apple-system,sans-serif;">
                
                <!-- Encabezado del Modal -->
                <div style="padding:18px 24px; background:linear-gradient(135deg, #0f172a 0%, #1e293b 100%); color:#ffffff; display:flex; justify-content:space-between; align-items:center; border-bottom:1px solid rgba(255,255,255,0.1); flex-shrink:0;">
                    <div style="display:flex; align-items:center; gap:12px;">
                        <div style="width:40px; height:40px; border-radius:10px; background:linear-gradient(135deg, #dc2626 0%, #ef4444 100%); display:flex; align-items:center; justify-content:center; font-size:18px; color:#ffffff; box-shadow:0 4px 12px rgba(220,38,38,0.35);">
                            <i class="fas fa-shield-halved"></i>
                        </div>
                        <div>
                            <h3 style="margin:0; font-size:16px; font-weight:800; letter-spacing:-0.2px; color:#ffffff;">Aviso Legal y Protección de Datos</h3>
                            <div style="font-size:11px; color:#94a3b8; margin-top:2px;">TCONTROL S.A. • Ley Orgánica de Protección de Datos Personales (Ecuador)</div>
                        </div>
                    </div>
                    <button type="button" onclick="window.cerrarModalAvisoPrivacidad()" aria-label="Cerrar" style="background:rgba(255,255,255,0.1); border:none; color:#cbd5e1; width:34px; height:34px; border-radius:8px; display:flex; align-items:center; justify-content:center; cursor:pointer; font-size:15px; transition:background 0.2s;">
                        <i class="fas fa-times"></i>
                    </button>
                </div>

                <!-- Barra de Certificación Normativa -->
                <div style="padding:8px 24px; background:#f8fafc; border-bottom:1px solid #e2e8f0; display:flex; gap:12px; flex-wrap:wrap; font-size:11px; font-weight:700; color:#475569; flex-shrink:0;">
                    <span style="display:inline-flex; align-items:center; gap:5px; color:#0369a1;"><i class="fas fa-gavel"></i> LOPDP Registro Oficial Sup. 459</span>
                    <span style="color:#cbd5e1;">•</span>
                    <span style="display:inline-flex; align-items:center; gap:5px; color:#15803d;"><i class="fas fa-briefcase"></i> Código del Trabajo</span>
                    <span style="color:#cbd5e1;">•</span>
                    <span style="display:inline-flex; align-items:center; gap:5px; color:#7c3aed;"><i class="fas fa-lock"></i> Uso Exclusivamente Laboral</span>
                </div>

                <!-- Cuerpo con scroll -->
                <div style="padding:20px 24px; overflow-y:auto; font-size:12.5px; line-height:1.6; color:#334155; display:flex; flex-direction:column; gap:16px;">
                    
                    <div style="background:#eff6ff; border-left:4px solid #3b82f6; padding:12px 16px; border-radius:8px; font-size:12px; color:#1e40af;">
                        <strong>Declaración Institucional:</strong> TCONTROL S.A. garantiza la confidencialidad, integridad y uso estrictamente laboral de los datos personales de sus colaboradores, contratistas y usuarios, en estricto acatamiento a los principios de <em>Juridicidad, Finalidad, Proporcionalidad y Seguridad</em> establecidos en la legislación ecuatoriana.
                    </div>

                    <!-- Cláusula 1 -->
                    <div style="border:1px solid #e2e8f0; border-radius:12px; padding:14px 16px; background:#ffffff;">
                        <h4 style="margin:0 0 8px; font-size:13px; font-weight:800; color:#0f172a; display:flex; align-items:center; gap:8px;">
                            <span style="width:22px; height:22px; border-radius:6px; background:#dbeafe; color:#1d4ed8; display:inline-flex; align-items:center; justify-content:center; font-size:11px;">1</span>
                            Responsable del Tratamiento y Finalidad
                        </h4>
                        <p style="margin:0; font-size:12px; color:#475569;">
                            El responsable del tratamiento de los datos es <strong>TCONTROL S.A.</strong>, domiciliada en la ciudad de Quito, Ecuador. Los datos personales recabados (nombres, cédula/ID, área, cargo, teléfono institucional, correos y registros de tiempo) son tratados de forma legítima bajo el Art. 7 (numerales 2 y 8) de la LOPDP para el cumplimiento del contrato individual de trabajo, verificación de jornada laboral ordinaria y suplementaria, cálculo de haberes y presentación de informes ante el Ministerio del Trabajo y el IESS.
                        </p>
                    </div>

                    <!-- Cláusula 2 -->
                    <div style="border:1px solid #e2e8f0; border-radius:12px; padding:14px 16px; background:#ffffff;">
                        <h4 style="margin:0 0 8px; font-size:13px; font-weight:800; color:#0f172a; display:flex; align-items:center; gap:8px;">
                            <span style="width:22px; height:22px; border-radius:6px; background:#fef3c7; color:#b45309; display:inline-flex; align-items:center; justify-content:center; font-size:11px;">2</span>
                            Tratamiento de Datos Biométricos (Fotografía / Selfie)
                        </h4>
                        <p style="margin:0; font-size:12px; color:#475569;">
                            De conformidad con el Artículo 25 de la LOPDP relativo al tratamiento de categorías especiales de datos (datos biométricos sensibles), la captura o verificación de fotografía se efectúa con la exclusiva finalidad de autenticar la identidad del titular en el momento exacto del registro presencial y evitar la suplantación de identidad. <strong>TCONTROL S.A. no comercializa, no cede ni somete estos datos a algoritmos de perfilamiento con fines ajenos a la relación de trabajo.</strong>
                        </p>
                    </div>

                    <!-- Cláusula 3 -->
                    <div style="border:1px solid #e2e8f0; border-radius:12px; padding:14px 16px; background:#ffffff;">
                        <h4 style="margin:0 0 8px; font-size:13px; font-weight:800; color:#0f172a; display:flex; align-items:center; gap:8px;">
                            <span style="width:22px; height:22px; border-radius:6px; background:#dcfce7; color:#15803d; display:inline-flex; align-items:center; justify-content:center; font-size:11px;">3</span>
                            Geolocalización GPS Puntual (Sin Rastreo Continuo)
                        </h4>
                        <p style="margin:0; font-size:12px; color:#475569;">
                            Las coordenadas de latitud y longitud son leídas <em>únicamente en el segundo preciso en que el colaborador presiona el botón de marcación</em> (entrada, salida o retorno de campo) para validar que se encuentre dentro del radio de la empresa o en el perímetro del proyecto asignado. <strong>El sistema NO efectúa rastreo continuo, ni monitorea los desplazamientos del colaborador en tiempo real, ni recopila ubicaciones fuera del acto voluntario de registro.</strong>
                        </p>
                    </div>

                    <!-- Cláusula 4 -->
                    <div style="border:1px solid #e2e8f0; border-radius:12px; padding:14px 16px; background:#ffffff;">
                        <h4 style="margin:0 0 8px; font-size:13px; font-weight:800; color:#0f172a; display:flex; align-items:center; gap:8px;">
                            <span style="width:22px; height:22px; border-radius:6px; background:#f3e8ff; color:#7e22ce; display:inline-flex; align-items:center; justify-content:center; font-size:11px;">4</span>
                            Conservación de Datos y Módulo de Desvinculaciones
                        </h4>
                        <p style="margin:0; font-size:12px; color:#475569;">
                            Al concluir la relación laboral por cualquier causa, los datos personales e históricos de marcaciones, saldos de vacaciones y liquidaciones del colaborador son trasladados de las bases operativas activas al archivo pasivo de <strong>"DESVINCULADOS"</strong>. Esta custodia se realiza amparada en el Artículo 21 de la LOPDP para satisfacer exigencias de auditoría patronal, fiscal (SRI), previsional (IESS) y defensa jurídica por el plazo de prescripción legal contemplado en las leyes de la República del Ecuador.
                        </p>
                    </div>

                    <!-- Cláusula 5 -->
                    <div style="border:1px solid #e2e8f0; border-radius:12px; padding:14px 16px; background:#ffffff;">
                        <h4 style="margin:0 0 8px; font-size:13px; font-weight:800; color:#0f172a; display:flex; align-items:center; gap:8px;">
                            <span style="width:22px; height:22px; border-radius:6px; background:#fee2e2; color:#b91c1c; display:inline-flex; align-items:center; justify-content:center; font-size:11px;">5</span>
                            Derechos del Titular (Derechos ARCO)
                        </h4>
                        <p style="margin:0; font-size:12px; color:#475569;">
                            El titular de los datos personales podrá ejercer en cualquier momento sus derechos de <strong>Acceso, Rectificación, Actualización, Eliminación y Oposición</strong> contemplados en la LOPDP mediante comunicación dirigida al departamento de Talento Humano o a través de los canales institucionales de TCONTROL S.A., salvaguardando los límites temporales que la ley laboral y tributaria obligue a conservar.
                        </p>
                        <div style="margin-top:10px; padding:9px 12px; border-radius:8px; background:#fef2f2; border:1px solid #fecaca; color:#7f1d1d; font-size:12px;">
                            <i class="fas fa-user-shield"></i> <strong>Responsable de atender tus solicitudes de datos personales:</strong> <strong>Talento Humano de TCONTROL S.A.</strong> Escríbele o acércate a su oficina para ejercer cualquiera de estos derechos y para retirar tu consentimiento.
                        </div>
                    </div>

                    <!-- Cláusula 6 -->
                    <div style="border:1px solid #e2e8f0; border-radius:12px; padding:14px 16px; background:#ffffff;">
                        <h4 style="margin:0 0 8px; font-size:13px; font-weight:800; color:#0f172a; display:flex; align-items:center; gap:8px;">
                            <span style="width:22px; height:22px; border-radius:6px; background:#dcfce7; color:#15803d; display:inline-flex; align-items:center; justify-content:center; font-size:11px;">6</span>
                            Huella o Rostro del Celular (Acceso Opcional con Biometría)
                        </h4>
                        <p style="margin:0 0 6px; font-size:12px; color:#475569;">
                            La app permite, <strong>de forma voluntaria</strong>, confirmar tu identidad con la huella, el rostro o el bloqueo de pantalla de tu celular en lugar de escribir la contraseña. La base es tu <strong>consentimiento libre, específico, informado e inequívoco</strong> (Arts. 7 y 25 LOPDP), que das al activarla y puedes retirar cuando quieras.
                        </p>
                        <ul style="margin:0; padding-left:18px; font-size:12px; color:#475569; display:flex; flex-direction:column; gap:3px;">
                            <li><strong>Tu huella o tu rostro no salen de tu celular.</strong> Los verifica el propio teléfono; TCONTROL S.A. no los recibe, no los copia ni guarda imagen ni plantilla biométrica.</li>
                            <li><strong>Lo único que se guarda en el servidor:</strong> una llave pública (un código que no permite reconstruir tu huella ni tu rostro), su identificador, el modelo del celular, las fechas de activación y de último uso, y la constancia del aviso que aceptaste.</li>
                            <li><strong>Finalidad:</strong> solo entrar a la app y confirmar tu contraseña en las pantallas que la piden. No se usa para registrar asistencia, evaluarte, vigilarte ni se comparte con terceros.</li>
                            <li><strong>Es opcional:</strong> la contraseña siempre sigue disponible y no activarla no tiene ninguna consecuencia laboral.</li>
                            <li><strong>Retiro y eliminación:</strong> en <em>Perfil → Quitar de este celular</em>, o pidiéndolo a Talento Humano o a un administrador. Al quitarla se borran la llave y los datos del celular; solo queda la constancia de la aceptación y de la revocación. Las llaves de quien deja de ser colaborador activo se eliminan de forma automática.</li>
                            <li><strong>Tus derechos</strong> de acceso, rectificación, eliminación y oposición (cláusula 5) se ejercen igual ante Talento Humano.</li>
                        </ul>
                    </div>

                </div>

                <!-- Footer del Modal -->
                <div style="padding:14px 24px; background:#f8fafc; border-top:1px solid #e2e8f0; display:flex; justify-content:space-between; align-items:center; flex-shrink:0;">
                    <span style="font-size:11px; color:#64748b;">
                        <i class="fas fa-lock" style="color:#0284c7;"></i> Tratamiento confidencial • TCONTROL 2026
                    </span>
                    <button type="button" onclick="window.cerrarModalAvisoPrivacidad()" style="padding:8px 20px; border-radius:10px; font-size:12px; font-weight:800; background:#0f172a; color:#ffffff; border:none; cursor:pointer; box-shadow:0 2px 4px rgba(0,0,0,0.1);">
                        Entendido y Aceptar
                    </button>
                </div>

            </div>
        `;
        document.body.appendChild(modal);

        // Cerrar al hacer clic en el fondo
        modal.addEventListener('click', function(e) {
            if (e.target === modal) {
                window.cerrarModalAvisoPrivacidad();
            }
        });
    }

    modal.style.display = 'flex';
    document.body.style.overflow = 'hidden';
};

/**
 * Cierra el modal institucional de aviso legal.
 */
window.cerrarModalAvisoPrivacidad = function() {
    const modal = document.getElementById('modalAvisoPrivacidadTcontrol');
    if (modal) {
        modal.style.display = 'none';
        document.body.style.overflow = '';
    }
};
