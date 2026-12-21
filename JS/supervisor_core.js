// ============================================================
// CONFIGURACIÓN
// ============================================================
const API_URL = 'https://script.google.com/macros/s/AKfycbxgmtQXWi-qDYyjT8kG6jsIEWZPbXXcHtLMaYqTlx2Allv7qkb9oe6ZGYt6lP6lCPZb/exec';
const HORA_ENTRADA_REF = 450; // 7:30
const HORA_SALIDA_REF = 975;  // 16:15
// Horario propio de cada persona (excepciones guardadas en la ficha: ReglasJornada.horarioDe, JS/reglas_jornada.js).
// e: ficha o ID; fecha AAAA-MM-DD. Sin excepción devuelven el horario general (07:30 / 16:15).
function refEntradaDe(e, fecha) { return (window.ReglasJornada && window.ReglasJornada.horarioDe) ? window.ReglasJornada.horarioDe(e, fecha).entrada : HORA_ENTRADA_REF; }
function refSalidaDe(e, fecha) { return (window.ReglasJornada && window.ReglasJornada.horarioDe) ? window.ReglasJornada.horarioDe(e, fecha).salida : HORA_SALIDA_REF; }

let empCache = [];

// Personal de servicios externos (tipo_personal EXTERNO, serie 9000): grupo aparte. Control Diario, Dashboard,
// Reportes, Directorio y Mapa muestran un grupo a la vez; los demás usos de empCache (búsquedas, sesión) ven a todos.
// Fichas de prueba (área PRUEBAS, p. ej. 8001/8002): no cuentan en resultados, estadísticas ni totales de almuerzo
window.esPersonalPrueba = e => String((e && e.area) || '').trim().toUpperCase() === 'PRUEBAS';
window.esPersonalExterno = e => String((e && e.tipo_personal) || '').toUpperCase() === 'EXTERNO';
function grupoPersonal() {
  try { return localStorage.getItem('tcontrol_grupo_personal') === 'EXTERNOS' ? 'EXTERNOS' : 'EMPRESA'; } catch (e) { return 'EMPRESA'; }
}
function personalDelGrupo() {
  const externos = grupoPersonal() === 'EXTERNOS';
  return (empCache || []).filter(e => !window.esPersonalPrueba(e) && window.esPersonalExterno(e) === externos);
}
window.personalDelGrupo = personalDelGrupo;
// Almuerzos: el pedido de comida es uno solo para Empresa y Servicios externos, así que se cuentan siempre juntos
function todoElPersonal() { return (empCache || []).filter(e => !window.esPersonalPrueba(e)); }
window.todoElPersonal = todoElPersonal;
// Marca en la tarjeta que la cifra suma a los dos grupos (solo si hay personal externo)
window.marcarCifraConjunta = function (idValor) {
  const lab = document.getElementById(idValor)?.closest('.kpi-card, .stat-card')?.querySelector('.kpi-label, .stat-label');
  if (!lab) return;
  if (!lab.dataset.base) lab.dataset.base = lab.textContent;
  const conj = (empCache || []).some(window.esPersonalExterno);
  lab.textContent = lab.dataset.base + (conj ? ' · todos' : '');
  lab.title = conj ? 'Suma Empresa y Servicios externos: el pedido de almuerzo es uno solo' : '';
};
function actualizarSelectorGrupo() {
  const caja = document.getElementById('selectorGrupoPersonal');
  if (!caja) return;
  const n = (empCache || []).filter(window.esPersonalExterno).length;
  // Sin personal externo no hay nada que elegir: se vuelve a Empresa
  if (!n) { caja.hidden = true; if (grupoPersonal() !== 'EMPRESA') { try { localStorage.removeItem('tcontrol_grupo_personal'); } catch (e) { } } return; }
  const g = grupoPersonal();
  const b = (val, txt) => `<button type="button" onclick="cambiarGrupoPersonal('${val}')" aria-pressed="${g === val}" style="border:0; padding:5px 11px; border-radius:999px; font-size:12px; font-weight:700; cursor:pointer; white-space:nowrap; ${g === val ? 'background:#0f172a; color:#fff;' : 'background:transparent; color:#475569;'}">${txt}</button>`;
  caja.hidden = false;
  caja.innerHTML = b('EMPRESA', 'Empresa') + b('EXTERNOS', `Servicios externos (${n})`);
}
window.cambiarGrupoPersonal = function (g) {
  try { localStorage.setItem('tcontrol_grupo_personal', g === 'EXTERNOS' ? 'EXTERNOS' : 'EMPRESA'); } catch (e) { }
  actualizarSelectorGrupo();
  if (typeof cargarPanelActual === 'function') cargarPanelActual();
  if (typeof window.cargarDirectorio === 'function') window.cargarDirectorio();
  if (typeof window.renderMapaAsistencia === 'function' && document.querySelector('#panel-asistencia.active')) window.renderMapaAsistencia();
};
let periodos = (typeof generarPeriodos === 'function') ? generarPeriodos() : [];
let _reportesCustomData = [];
let panelActual = 'asistencia';
let filtroAsistenciaActual = 'todos';

// ============================================================
// CARGADORES DINÁMICOS DE LIBRERÍAS EXTERNAS PESADAS (LAZY LOAD)
// Ahorra más de 1.1 MB en la carga inicial de la página.
// ============================================================
window.asegurarXLSX = function () {
  if (typeof XLSX !== 'undefined') return Promise.resolve(window.XLSX);
  if (window._promesaCargaXLSX) return window._promesaCargaXLSX;

  window._promesaCargaXLSX = new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = 'https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js';
    script.async = true;
    script.onload = () => {
      console.log('✅ Librería XLSX (Excel) cargada bajo demanda');
      resolve(window.XLSX);
    };
    script.onerror = () => {
      window._promesaCargaXLSX = null;
      reject(new Error('No se pudo cargar la librería XLSX'));
    };
    document.head.appendChild(script);
  });
  return window._promesaCargaXLSX;
};

window.asegurarHtml2Pdf = function () {
  if (typeof html2pdf !== 'undefined') return Promise.resolve(window.html2pdf);
  if (window._promesaCargaHtml2Pdf) return window._promesaCargaHtml2Pdf;

  window._promesaCargaHtml2Pdf = new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = 'https://cdnjs.cloudflare.com/ajax/libs/html2pdf.js/0.10.1/html2pdf.bundle.min.js';
    script.async = true;
    script.onload = () => {
      console.log('✅ Librería html2pdf (PDF) cargada bajo demanda');
      resolve(window.html2pdf);
    };
    script.onerror = () => {
      window._promesaCargaHtml2Pdf = null;
      reject(new Error('No se pudo cargar la librería html2pdf'));
    };
    document.head.appendChild(script);
  });
  return window._promesaCargaHtml2Pdf;
};

// Precarga no bloqueante en tiempo ocioso (después de 4 segundos)
if (typeof window !== 'undefined') {
  const iniciarPrecargaOciosa = () => {
    if ('requestIdleCallback' in window) {
      window.requestIdleCallback(() => {
        window.asegurarXLSX().catch(() => {});
      }, { timeout: 6000 });
    }
  };
  if (document.readyState === 'complete') {
    setTimeout(iniciarPrecargaOciosa, 3000);
  } else {
    window.addEventListener('load', () => setTimeout(iniciarPrecargaOciosa, 3000));
  }
}

// ============================================================
// GESTIÓN DE SESIÓN SUPERVISOR Y ROLES (GLOBAL HELPERS)
// ============================================================
function getSupervisorRole(idOrSession, supObj) {
  let id = "";
  let supData = supObj;
  if (idOrSession && typeof idOrSession === 'object') {
    id = String(idOrSession.id || '').trim();
    if (!supData) supData = idOrSession;
  } else {
    id = String(idOrSession || '').trim();
  }

  if (id === "1058") return 'ADMIN_MASTER';

  const emp = supData || (typeof empCache !== 'undefined' ? empCache.find(x => String(x.id).trim() === id) : null);
  const supVal = String(emp?.supervisor || emp?.rol || '').trim().toUpperCase();

  if (supVal === 'SUPERVISOR ADMIN' || supVal === 'SUPERVISOR_ADMIN' || supVal === 'ADMIN_SUPERVISOR' || supVal === 'ADMIN') {
    return 'SUPERVISOR_ADMIN';
  }
  if (supVal === 'SI' || supVal === 'SUPERVISOR') {
    return 'SUPERVISOR';
  }
  return 'EMPLEADO';
}
window.getSupervisorRole = getSupervisorRole;

function esAdminMaster(idOrSession) {
  let sessionData = idOrSession;
  if (!sessionData) {
    try { sessionData = JSON.parse(localStorage.getItem('SUPERVISOR_SESSION') || '{}'); } catch (e) { }
  }
  return getSupervisorRole(sessionData) === 'ADMIN_MASTER';
}
window.esAdminMaster = esAdminMaster;

function tienePermisoAdmin(idOrSession) {
  let sessionData = idOrSession;
  if (!sessionData) {
    try { sessionData = JSON.parse(localStorage.getItem('SUPERVISOR_SESSION') || '{}'); } catch (e) { }
  }
  const rol = getSupervisorRole(sessionData);
  return rol === 'ADMIN_MASTER' || rol === 'SUPERVISOR_ADMIN';
}
window.tienePermisoAdmin = tienePermisoAdmin;

// Literal JS seguro para argumentos dentro de atributos onclick="...": soporta nombres con comillas o apóstrofos (D'ALESSANDRO)
function jsAttr(valor) {
  return escapeHtml(JSON.stringify(String(valor ?? '')));
}

function getLocalHoyStr(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function calcularAlmuerzosPeriodo(e, R_INI, R_FIN) {
  let todosRegs = (e.registros || []).map(r => {
    const fNorm = normalizarFechaStr(r.fecha);
    return fNorm ? { ...r, fecha: fNorm } : r;
  });
  let regsPeriodo = todosRegs.filter(r => r.fecha >= R_INI && r.fecha <= R_FIN);
  let fechasAsistidas = new Set(regsPeriodo.filter(r => r.tipo === 'ENTRADA').map(r => normalizarFechaStr(r.fecha)).filter(Boolean));
  const esSinAsis = (e.cargo || '').toUpperCase() === 'SIN ASISTENCIA';

  let almPlanta = 0;
  let almFuera = 0;

  let regsPorFecha = {};
  regsPeriodo.forEach(r => {
    const fNorm = normalizarFechaStr(r.fecha);
    if (!fNorm) return;
    if (!regsPorFecha[fNorm]) regsPorFecha[fNorm] = [];
    regsPorFecha[fNorm].push(r);
  });

  Object.keys(regsPorFecha).forEach(fNorm => {
    if (!fechasAsistidas.has(fNorm) && !esSinAsis) {
      return;
    }
    let regsDia = regsPorFecha[fNorm];

    // Automatización silenciosa: si ya registró su salida antes de las 09:30, quite el almuerzo
    let salidaTemprana = regsDia.some(r => {
      if (r.tipo === 'SALIDA' && r.hora) {
        const parts = r.hora.split(':');
        const mins = parseInt(parts[0]) * 60 + parseInt(parts[1]);
        return mins < 570; // 09:30
      }
      return false;
    });

    if (salidaTemprana) {
      almFuera++;
      return;
    }

    let regsAlm = regsDia.filter(r => r.tipo === 'ENTRADA' || r.tipo === 'SOLO_ALMUERZO');
    let regPrincipal = regsAlm.find(r => r.tipo === 'ENTRADA') || regsAlm[0];
    if (regPrincipal) {
      const valAlm = regPrincipal.almuerzo;
      if (valAlm === 'SI' || valAlm === 'PLANTA') {
        almPlanta++;
      } else if (valAlm === 'NO' || valAlm === 'FUERA') {
        almFuera++;
      }
    }
  });

  return { almPlanta, almFuera };
}

let hoy = getLocalHoyStr();
let estaActualizando = false;
let _sortReportes = { col: null, dir: 'asc' };

// ============================================================
// UTILIDADES
// ============================================================
function $(id) { return document.getElementById(id); }

function camelCaseToTitle(key) {
  const result = String(key || '').replace(/([A-Z])/g, " $1");
  return result.charAt(0).toUpperCase() + result.slice(1);
}

function debounce(fn, delay) {
  let timeoutId;
  return function (...args) {
    if (timeoutId) clearTimeout(timeoutId);
    timeoutId = setTimeout(() => {
      fn.apply(this, args);
    }, delay);
  };
}

function clasificarGap(salidaReg, gap) {
  if (!salidaReg) return { tipo: 'justificar', mins: gap };
  const razon = String(salidaReg.razon_salida || '').toLowerCase();
  const tipo = String(salidaReg.tipo_salida || '').toLowerCase();
  const razonPermiso = String(salidaReg.razon_permiso || '').toLowerCase();

  if (razon === 'permiso_medico' || tipo.includes('medico') || razonPermiso.includes('medico')) {
    return { tipo: 'medico', mins: gap };
  }
  if (razon === 'permiso_personal' || razon === 'cumpleanos' || tipo.includes('personal') || razonPermiso.includes('personal')) {
    return { tipo: 'personal', mins: gap };
  }
  return { tipo: 'justificar', mins: gap };
}

function limpiarCachesLocales() {
  localStorage.removeItem('tcontrol_registros_cache_v1');
  localStorage.removeItem('tcontrol_archivados_cache_v1');
  localStorage.removeItem('tcontrol_archivados_cache_v2');
  localStorage.removeItem('tcontrol_almuerzos_extra_cache_v1');
  localStorage.removeItem('tcontrol_almuerzos_extra_cache_v2');
  const keysToRemove = [];
  for (let i = 0; i < localStorage.length; i++) {
    const key = localStorage.key(i);
    if (key && (key.startsWith('tcontrol_archivados_cache_') || key.startsWith('tcontrol_almuerzos_extra_cache_'))) {
      keysToRemove.push(key);
    }
  }
  keysToRemove.forEach(k => localStorage.removeItem(k));
}

function escapeHtml(str) {
  if (!str) return '';
  return String(str).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function mostrarToast(msg, tipo) {
  const container = document.getElementById('toast-container');
  const el = document.createElement('div');
  el.className = 'toast-msg' + (tipo ? ' ' + tipo : '');
  el.innerHTML = msg;
  container.appendChild(el);
  setTimeout(() => el.remove(), 5000);
}

let _loaderWatchdogTimer = null;
function mostrarLoader(show, msg = 'Cargando datos...', subtext = 'Sincronizando información en tiempo real') {
  const loader = document.getElementById('loader');
  const txt = document.getElementById('loaderText') || (loader ? loader.querySelector('.loader-text, .loading-text') : null);
  const sub = document.getElementById('loaderSubtext');
  if (_loaderWatchdogTimer) {
    clearTimeout(_loaderWatchdogTimer);
    _loaderWatchdogTimer = null;
  }
  if (loader) {
    if (show) {
      if (txt && msg) txt.textContent = msg;
      if (sub) {
        sub.textContent = subtext;
        sub.style.display = subtext ? 'block' : 'none';
      }
      loader.classList.remove('hidden');
      // Watchdog: a los 12 s avisa que la conexión está lenta; a los 45 s libera la pantalla (la carga
      // sigue y la barra superior lo indica) para nunca dejar al usuario bloqueado
      _loaderWatchdogTimer = setTimeout(() => {
        if (!loader || loader.classList.contains('hidden')) return;
        if (sub) {
          sub.textContent = 'La conexión está lenta, seguimos cargando…';
          sub.style.display = 'block';
        }
        _loaderWatchdogTimer = setTimeout(() => {
          if (loader && !loader.classList.contains('hidden')) {
            console.warn("⚠️ Loader ocultado automáticamente por temporizador de seguridad.");
            loader.classList.add('hidden');
            window._loaderDeDatos = false;
          }
        }, 33000);
      }, 12000);
    } else {
      loader.classList.add('hidden');
      window._loaderDeDatos = false;
    }
  }
}
window.mostrarLoader = mostrarLoader;

// ========== SPLASH SCREEN ==========
function hideSplash() {
  const splash = document.getElementById('initialSplash');
  if (splash) {
    splash.classList.add('fade-out');
    const appLayout = document.querySelector('.app-layout');
    if (appLayout) {
      appLayout.classList.remove('page-content-enter');
      void appLayout.offsetWidth;
      appLayout.classList.add('page-content-enter');
    }
    setTimeout(() => {
      if (splash && splash.parentNode) splash.remove();
    }, 650);
  }
}
window.hideSplash = hideSplash;

function formatearTimestampCompleto(ts) {
  if (!ts) return '';

  if (typeof ts === 'string') {
    const parsed = parsearTimestamp(ts);
    if (parsed) {
      return parsed.timestampFormatted.replace(/\//g, '-');
    }
  }

  let dateObj;
  if (typeof ts.toDate === 'function') dateObj = ts.toDate();
  else if (ts && typeof ts === 'object' && ts.seconds) dateObj = new Date(ts.seconds * 1000);
  else dateObj = new Date(ts);

  if (dateObj && !isNaN(dateObj.getTime())) {
    const d = String(dateObj.getDate()).padStart(2, '0');
    const m = String(dateObj.getMonth() + 1).padStart(2, '0');
    const y = dateObj.getFullYear();
    const hh = String(dateObj.getHours()).padStart(2, '0');
    const mm = String(dateObj.getMinutes()).padStart(2, '0');
    const ss = String(dateObj.getSeconds()).padStart(2, '0');
    return `${d}-${m}-${y} ${hh}:${mm}:${ss}`;
  }
  return String(ts);
}

function parsearTimestamp(tsString) {
  if (!tsString) return null;
  tsString = String(tsString).trim();

  // Si contiene Z, GMT o formato ISO completo (con T), usar new Date para convertir a la zona local (Ecuador UTC-5)
  if (tsString.includes('Z') || tsString.includes('GMT') || /^\d{4}-\d{2}-\d{2}T/i.test(tsString)) {
    const d = new Date(tsString);
    if (!isNaN(d.getTime())) {
      const year = d.getFullYear();
      const month = String(d.getMonth() + 1).padStart(2, '0');
      const day = String(d.getDate()).padStart(2, '0');
      const hour = String(d.getHours()).padStart(2, '0');
      const minute = String(d.getMinutes()).padStart(2, '0');
      const second = String(d.getSeconds()).padStart(2, '0');
      return {
        fecha: `${year}-${month}-${day}`,
        hora: `${hour}:${minute}:${second}`,
        timestampFormatted: `${day}/${month}/${year} ${hour}:${minute}:${second}`
      };
    }
  }

  const regexDMY = /^(\d{1,2})[/-](\d{1,2})[/-](\d{4})[,\s]+(\d{1,2}):(\d{1,2})(?::(\d{1,2}))?/;
  const regexYMD = /^(\d{4})[/-](\d{1,2})[/-](\d{1,2})[,\s]+(\d{1,2}):(\d{1,2})(?::(\d{1,2}))?/;

  let year, month, day, hour, minute, second;
  let match = tsString.match(regexDMY);
  if (match) {
    day = match[1].padStart(2, '0');
    month = match[2].padStart(2, '0');
    year = match[3];
    hour = match[4].padStart(2, '0');
    minute = match[5].padStart(2, '0');
    second = (match[6] || '00').padStart(2, '0');
  } else {
    match = tsString.match(regexYMD);
    if (match) {
      year = match[1];
      month = match[2].padStart(2, '0');
      day = match[3].padStart(2, '0');
      hour = match[4].padStart(2, '0');
      minute = match[5].padStart(2, '0');
      second = (match[6] || '00').padStart(2, '0');
    } else {
      const d = new Date(tsString);
      if (isNaN(d.getTime())) return null;
      year = d.getFullYear();
      month = String(d.getMonth() + 1).padStart(2, '0');
      day = String(d.getDate()).padStart(2, '0');
      hour = String(d.getHours()).padStart(2, '0');
      minute = String(d.getMinutes()).padStart(2, '0');
      second = String(d.getSeconds()).padStart(2, '0');
    }
  }
  return {
    fecha: `${year}-${month}-${day}`,
    hora: `${hour}:${minute}:${second}`,
    timestampFormatted: `${day}/${month}/${year} ${hour}:${minute}:${second}`
  };
}

function formatearFechaA_DMY(fecha) {
  if (!fecha) return '';
  if (typeof fecha.toDate === 'function') {
    const d = fecha.toDate();
    const dd = String(d.getDate()).padStart(2, '0');
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const yyyy = d.getFullYear();
    return `${dd}-${mm}-${yyyy}`;
  }
  if (fecha instanceof Date) {
    const dd = String(fecha.getDate()).padStart(2, '0');
    const mm = String(fecha.getMonth() + 1).padStart(2, '0');
    const yyyy = fecha.getFullYear();
    return `${dd}-${mm}-${yyyy}`;
  }
  const str = String(fecha).trim();
  const matchDMY = str.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})/);
  if (matchDMY) {
    const dd = matchDMY[1].padStart(2, '0');
    const mm = matchDMY[2].padStart(2, '0');
    const yyyy = matchDMY[3];
    return `${dd}-${mm}-${yyyy}`;
  }
  const matchYMD = str.match(/^(\d{4})[/-](\d{1,2})[/-](\d{1,2})/);
  if (matchYMD) {
    const yyyy = matchYMD[1];
    const mm = matchYMD[2].padStart(2, '0');
    const dd = matchYMD[3].padStart(2, '0');
    return `${dd}-${mm}-${yyyy}`;
  }
  const d = new Date(str);
  if (d && !isNaN(d.getTime())) {
    const dd = String(d.getDate()).padStart(2, '0');
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const yyyy = d.getFullYear();
    return `${dd}-${mm}-${yyyy}`;
  }
  return str;
}

window.normalizarRegistroDesdeTimestamp = function (r) {
  if (!r || !r.timestamp) return r;
  const ts = r.timestamp;
  let d = null;
  let fechaStr = null;
  let horaStr = null;

  if (typeof ts === 'object' && typeof ts.toDate === 'function') {
    d = ts.toDate();
  } else if (typeof ts === 'object' && ts.seconds !== undefined) {
    d = new Date(ts.seconds * 1000);
  } else if (typeof ts === 'object' && ts._seconds !== undefined) {
    d = new Date(ts._seconds * 1000);
  } else if (ts instanceof Date) {
    d = ts;
  } else if (typeof ts === 'string') {
    const s = ts.trim();
    // Si contiene Z, GMT o es ISO con T, parsear con new Date para respetar hora local del navegador (Ecuador UTC-5)
    if (/^\d{4}-\d{2}-\d{2}T/i.test(s) || s.includes('Z') || s.includes('GMT')) {
      const parsed = new Date(s);
      if (!isNaN(parsed.getTime())) {
        d = parsed;
      }
    } else {
      const mDMY = s.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})[,\s]+(\d{1,2}):(\d{1,2})(?::(\d{1,2}))?/);
      const mYMD = s.match(/^(\d{4})[\/\-](\d{1,2})[\/\-](\d{1,2})[,\s]+(\d{1,2}):(\d{1,2})(?::(\d{1,2}))?/);
      if (mDMY) {
        const day = String(mDMY[1]).padStart(2, '0');
        const month = String(mDMY[2]).padStart(2, '0');
        const year = mDMY[3];
        const hour = String(mDMY[4]).padStart(2, '0');
        const min = String(mDMY[5]).padStart(2, '0');
        const sec = String(mDMY[6] || '00').padStart(2, '0');
        fechaStr = `${year}-${month}-${day}`;
        horaStr = `${hour}:${min}:${sec}`;
      } else if (mYMD) {
        const year = mYMD[1];
        const month = String(mYMD[2]).padStart(2, '0');
        const day = String(mYMD[3]).padStart(2, '0');
        const hour = String(mYMD[4]).padStart(2, '0');
        const min = String(mYMD[5]).padStart(2, '0');
        const sec = String(mYMD[6] || '00').padStart(2, '0');
        fechaStr = `${year}-${month}-${day}`;
        horaStr = `${hour}:${min}:${sec}`;
      } else {
        const parsed = new Date(s);
        if (!isNaN(parsed.getTime())) {
          d = parsed;
        }
      }
    }
  }

  if (d && !isNaN(d.getTime())) {
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    fechaStr = `${y}-${m}-${day}`;
    const hh = String(d.getHours()).padStart(2, '0');
    const mm = String(d.getMinutes()).padStart(2, '0');
    const ss = String(d.getSeconds()).padStart(2, '0');
    horaStr = `${hh}:${mm}:${ss}`;
  }

  // NUNCA sobreescribir fecha ni hora si ya son válidas y legítimas
  const esHoraInvalida = (h) => !h || h === '--:--' || h === '00:00:00' || h === 'Invalid Date';
  if (!r.fecha && fechaStr) r.fecha = fechaStr;
  if (esHoraInvalida(r.hora) && horaStr) r.hora = horaStr;
  return r;
};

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
    if (!s) return null;
    // Si contiene T, Z o GMT, parsear como fecha para respetar la zona horaria local (Ecuador UTC-5)
    if (/^\d{4}-\d{2}-\d{2}T/i.test(s) || s.includes('GMT') || s.includes('Z')) {
      let d = new Date(s);
      if (!isNaN(d.getTime())) return d.getHours() * 60 + d.getMinutes();
    }
    const ampmMatch = s.match(/(a\.?\s*m\.?|p\.?\s*m\.?|am|pm)/i);
    const m12 = s.match(/(\d{1,2}):(\d{2})(?::(\d{2}))?/);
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
  }
  return null;
}

function minsToHHMM(mins) {
  if (mins === null || mins === undefined || isNaN(mins)) return '--:--';
  let h = Math.floor(Math.abs(Math.round(mins)) / 60);
  let m = Math.abs(Math.round(mins)) % 60;
  return String(h).padStart(2, '0') + ':' + String(m).padStart(2, '0');
}

function formatearHora(valor, force24h = true) {
  let m = obtenerMinutos(valor);
  if (m === null || isNaN(m)) return '--:--';
  if (force24h) {
    return minsToHHMM(m);
  }
  let h = Math.floor(Math.abs(Math.round(m)) / 60);
  let min = Math.abs(Math.round(m)) % 60;
  const ampm = h >= 12 ? 'p. m.' : 'a. m.';
  let hours12 = h % 12;
  hours12 = hours12 ? hours12 : 12;
  return `${hours12}:${String(min).padStart(2, '0')} ${ampm}`;
}

function formatearHora24(valor) {
  return formatearHora(valor, true);
}
window.obtenerMinutos = obtenerMinutos;
window.formatearHora = formatearHora;
window.formatearHora24 = formatearHora24;
window.minsToHHMM = minsToHHMM;
window.parsearTimestamp = parsearTimestamp;

function calcularPct(v, t) {
  return t ? Math.round((v / t) * 100) : 0;
}

function formatearMinutos(min) {
  if (!min) return '0m';
  let h = Math.floor(Math.abs(min) / 60);
  let m = Math.abs(min) % 60;
  return h ? h + 'h ' + m + 'm' : m + 'm';
}

// Minutos → "h:mm" (mismo formato que Reportes)
function formatearHorasHM(minutos) {
  const t = Math.round(Number(minutos) || 0);
  return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`;
}

function formatearHorasDecimal(minutos) {
  if (!minutos) return '0.00';
  return (minutos / 60).toFixed(2);
}

function minutosAHHMMSS(minutos) {
  if (!minutos || minutos < 0) return '00:00:00';
  const horas = Math.floor(minutos / 60);
  const mins = Math.floor(minutos % 60);
  const segs = Math.floor((minutos % 1) * 60);
  return String(horas).padStart(2, '0') + ':' + String(mins).padStart(2, '0') + ':' + String(segs).padStart(2, '0');
}

function calcularNetWorkedOrdinario(periodosDia, esFestivo, fecha, empId) {
  if (esFestivo) return 0;
  const refEnt = refEntradaDe(empId, fecha), refSal = refSalidaDe(empId, fecha);
  periodosDia = window.ReglasJornada.ingresoSinAtraso(periodosDia, fecha, refEnt);   // atrasos anulados por fecha
  let ordBruto = 0;
  let hasLunchGap = false;
  let ultimoSalidaMins = null;

  if (Array.isArray(periodosDia)) {
    let primerTramo = true;
    periodosDia.forEach(p => {
      if (!p || !p.entrada || !p.salida) return;
      let mE = obtenerMinutos(p.entrada.hora || p.entrada.timestamp);
      let mS = obtenerMinutos(p.salida.hora || p.salida.timestamp);
      if (mE === null || mS === null || mS <= mE) return;
      // Tolerancia de entrada (pedido 2026-10-27): llegar dentro de la tolerancia configurada no es atraso ni faltante
      if (primerTramo && mE > refEnt && mE <= refEnt + window.ReglasJornada.toleranciaDe(fecha)) mE = refEnt;
      primerTramo = false;

      if (ultimoSalidaMins !== null && mE > ultimoSalidaMins) {
        if (!hasLunchGap && ultimoSalidaMins >= 690 && ultimoSalidaMins <= 870) {
          let gap = mE - ultimoSalidaMins;
          if (gap >= 30) {
            hasLunchGap = true;
          }
        }
      }
      ultimoSalidaMins = mS;

      let ordE = Math.max(refEnt, mE);
      let ordS = Math.min(refSal, mS);
      if (ordS > ordE) {
        ordBruto += (ordS - ordE);
      }
    });
  }

  let ordNeto = ordBruto;
  const dsc = descansoDia(fecha, periodosDia, empId, esFestivo, undefined, (!hasLunchGap && ordNeto > 240) ? 45 : 0);
  if (dsc !== null) {
    ordNeto -= dsc;
  } else if (!hasLunchGap && ordNeto > 240) {
    ordNeto -= 45;
  }
  return Math.max(0, ordNeto);
}
window.calcularNetWorkedOrdinario = calcularNetWorkedOrdinario;

// Sábado, domingo o feriado: nadie queda "sin marcar" ni se le avisa por no registrar entrada
function esDiaNoLaborable(fechaStr) {
  return esFeriadoODomingo(fechaStr) || new Date(fechaStr + 'T12:00:00').getDay() === 6;
}

function esFeriadoODomingo(fechaStr) {
  if (!fechaStr) return false;
  if (fechaStr === '2026-06-26' || fechaStr === '2026-11-20' || fechaStr === '2026-12-07' || fechaStr === '2026-12-18') return true; // Feriados imprevistos: 26/06, 20/11, 07/12 y 18/12/2026
  // Usar mediodía para evitar problemas de zona horaria
  let fecha = new Date(fechaStr + 'T12:00:00');
  let dia = fecha.getDay();
  // Domingo = 0
  if (dia === 0) return true;

  const m = fecha.getMonth() + 1;
  const d = fecha.getDate();
  const md = `${m}/${d}`;

  // Feriados nacionales y locales (Quito / Ecuador)
  const feriados = [
    '1/1',   // Año Nuevo
    '2/16',  // Carnaval 2026
    '2/17',  // Carnaval 2026
    '4/3',   // Viernes Santo 2026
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

function esEmpleadoSoloAlmuerzo(e) {
  if (!e) return false;
  if (e.isSinAsistencia || e.isVisitante) return true;
  const cargo = String(e.cargo || '').toUpperCase().trim();
  const area = String(e.area || e.departamento || '').toUpperCase().trim();
  const tipo = String(e.tipo || e.tipoRegistro || '').toUpperCase().trim();

  if (cargo === 'SIN ASISTENCIA' || cargo.includes('SIN ASISTENCIA') || cargo.includes('SOLO ALMUERZO') || cargo.includes('COMENSAL')) return true;
  if (area.includes('SOLO ALMUERZO') || area.includes('COMENSAL')) return true;
  if (tipo.includes('SOLO ALMUERZO') || tipo.includes('COMENSAL')) return true;
  if (e.soloAlmuerzo === true || String(e.soloAlmuerzo).toUpperCase() === 'SI') return true;
  return false;
}
window.esEmpleadoSoloAlmuerzo = esEmpleadoSoloAlmuerzo;

function esEmpleadoExcluidoAsistencia(e) {
  if (!e) return true;
  if (esEmpleadoSoloAlmuerzo(e)) return true;
  const tipo = String(e.tipoRegistro || e.tipo || '').toUpperCase();
  if (tipo === 'MASTER' || tipo === 'VISITANTE') return true;
  return false;
}
window.esEmpleadoExcluidoAsistencia = esEmpleadoExcluidoAsistencia;

function esEmpleadoPasante(e) {
  if (!e) return false;
  const cargo = String(e.cargo || e.tipo_cargo || e.rol || '').toUpperCase().trim();
  const area = String(e.area || e.departamento || '').toUpperCase().trim();
  const tipo = String(e.tipo || e.tipoRegistro || e.tipo_empleado || '').toUpperCase().trim();
  if (cargo.includes('PASANTE') || cargo.includes('PASANTIA') || cargo.includes('PASANTÍA')) return true;
  if (area.includes('PASANTE') || area.includes('PASANTIA') || area.includes('PASANTÍA')) return true;
  if (tipo.includes('PASANTE') || tipo.includes('PASANTIA') || tipo.includes('PASANTÍA')) return true;
  return false;
}
window.esEmpleadoPasante = esEmpleadoPasante;

// ============================================================
// REGLAS DE JORNADA Y HORAS EXTRA (oct 2026)
// - Lunes a viernes: 07:30–16:15 con 45 min de almuerzo (480 min netos).
// - Sábado, domingo y feriados: 07:00–15:15; todo lo trabajado es extra al 100 %
//   (desde el 26/10/2026 se descuentan siempre 30 min de almuerzo, almuerce o no).
// - Lunes a viernes de 00:00 a 06:00: extra al 100 % (desde el 26/10/2026, pedido 2026-11-25).
// - Extra al 50 %: solo si supera 45 min en el día; se cuenta completa con tope de 120 min
//   para lo de oficina. Lo trabajado en campo no tiene tope.
// - Autorización automática de extras solo para las áreas TALLER y BODEGA; el resto, solo si un
//   supervisor la autoriza (no cuenta "SISTEMA (>45 MIN)"). Campo se mantiene automático.
// - Registro sin salida (salida autocompletada o sin marcar): 15 min de tiempo por justificar.
// - Sábado, domingo y feriado: sin atraso ni descuento (ni la penalización por no marcar salida).
// - Salida que no registró (la completó el sistema): no genera horas extra hasta que un supervisor
//   las autorice desde el panel ("SUPERVISOR: nombre"); si hace falta, antes corrige la hora en Gestionar.
// ============================================================
const JORNADA_FIN_SEMANA = { entrada: 420, salida: 915 }; // 07:00 – 15:15
const ALMUERZO_MIN = 45;
const EXTRA50_UMBRAL_MIN = 45;
const EXTRA50_TOPE_MIN = 120;

// Texto del desglose de «T. Descontar» de un día (columna del historial del período)
function desgloseDescontarTexto(b, aDescontar) {
  if (!b || b.rawDescuento === undefined) return 'Tiempo a descontar después de permisos y de la bolsa de 4 h del período';
  const t = m => minutosAHHMMSS(m || 0).slice(0, 5);
  const sinJustificar = Math.max(0, (b.rawTJ || 0) - (b.penalSinSalida || 0));
  const lineas = [];
  if (b.faltante) lineas.push(`Faltó ${t(b.faltante)} de la jornada de 8 h`);
  if (b.tiempoMedico) lineas.push(`Permiso médico ${t(b.tiempoMedico)} (no se descuenta)`);
  if (b.tiempoJustificado) lineas.push(`Tiempo justificado ${t(b.tiempoJustificado)} (no se descuenta)`);
  if (b.tiempoPersonal) lineas.push(`Permiso personal ${t(b.tiempoPersonal)} (sí se descuenta)`);
  if (sinJustificar) lineas.push(`Sin justificar ${t(sinJustificar)}`);
  const atrasoSinPermiso = (b.atrasoMinsDia || 0) - (b.atrasoConPermiso || 0);
  if (atrasoSinPermiso > 0 && b.atrasoMinsDia > (b.rawTJ || 0)) lineas.push(`Atraso ${t(atrasoSinPermiso)}`);
  if (b.penalSinSalida) lineas.push(`No registró salida +${t(b.penalSinSalida)}`);
  lineas.push(`Descuento del día ${t(b.rawDescuento)}`);
  if (b.consumo4h) lineas.push(`Bolsa de 4 h usada hoy −${t(b.consumo4h)} (quedan ${t(b.saldoBolsa)} para el resto del período)`);
  else if (b.rawDescuento) lineas.push('Bolsa de 4 h ya agotada en días anteriores');
  lineas.push(`A descontar ${t(aDescontar)}`);
  return lineas.join(' · ');
}
window.desgloseDescontarTexto = desgloseDescontarTexto;

// ---- Detalle de «T. Descontar» en el historial del período (pedido 2026-11-25) ----
// Motivos del descuento de un día; siempre suman b.rawDescuento (el cálculo es de ReglasJornada.calcularBolsa).
// sinMarcas: no tiene ninguna marcación ese día (conRegistros: pero sí un registro de ausencia, p. ej. descontada por TTHH)
function motivosDescuento(b, { sinMarcas = false, conRegistros = false, pasante = false } = {}) {
  if (!b || !b.rawDescuento) return [];
  const out = [];
  let resto = b.rawDescuento;
  const agregar = (tipo, texto, min) => {
    const m = Math.min(resto, Math.max(0, min || 0));
    if (m > 0) { out.push({ tipo, texto, min: m }); resto -= m; }
  };
  agregar('personal', 'Permiso personal', b.tiempoPersonal);
  if (sinMarcas) {
    agregar('inasistencia', conRegistros ? 'Ausencia sin justificar' : 'Sin marcaciones (inasistencia)', resto);
    return out;
  }
  agregar('sinsalida', 'No registró salida', b.penalSinSalida);
  agregar('personal', 'Permiso personal', b.atrasoConPermiso);
  agregar('atraso', 'Atraso', (b.atrasoMinsDia || 0) - (b.atrasoConPermiso || 0));
  agregar('anticipada', 'Salida anticipada', b.salidaTempMinsDia);
  agregar('faltante', pasante ? 'Entrada sin salida (pasante)' : 'Tiempo faltante sin justificar', resto);
  return out;
}

// Celda «T. Descontar» de un día: valor y, si intervino la bolsa de 4 h, la cuenta a la vista
// vac (desde 2026-11-26): { min: minutos cargados a vacaciones ese día, pendiente: aún no lo calculó Apps Script }
function celdaDescontarHtml(b, aDescontar, enCurso, vac) {
  const t = m => minutosAHHMMSS(m || 0).slice(0, 5);
  const titulo = escapeHtml(desgloseDescontarTexto(b, aDescontar) + (vac && vac.min ? ` · A vacaciones ${t(vac.min)} (no va al rol)` : '') +
    (vac && vac.pendiente ? ' · Se calcula esta noche: va a vacaciones si hay saldo' : ''));
  const usado = (b && b.consumo4h) || 0;
  const curso = (enCurso ? '<div class="td-nota">En curso</div>' : '') +
    (vac && vac.min ? `<div class="td-nota" style="color:#0f766e;"><i class="fas fa-umbrella-beach" style="font-size:9px;"></i> ${t(vac.min)} a vacaciones</div>` : '') +
    (vac && vac.pendiente ? '<div class="td-nota" style="color:#b45309;">a vacaciones si hay saldo</div>' : '');
  if (aDescontar <= 0 && vac && vac.min) return `<span class="td-bolsa" title="${titulo}">Sin rol</span>${curso}`;
  if (aDescontar > 0) {
    const cuenta = usado > 0 ? `<div class="td-nota">${t(b.rawDescuento)} − bolsa ${t(usado)}</div>` : '';
    return `<span class="td-valor" title="${titulo}">${minutosAHHMMSS(aDescontar)}</span>${cuenta}${curso}`;
  }
  if (usado > 0) {
    return `<span class="td-bolsa" title="${titulo}"><i class="fas fa-piggy-bank" style="font-size:9px;"></i> Bolsa −${minutosAHHMMSS(usado)}</span><div class="td-nota">quedan ${t(b.saldoBolsa)}</div>${curso}`;
  }
  return '<span style="color:#5b6b82;">—</span>';
}

// Cuadro «¿De dónde sale T. Descontar?»: la cuenta del período, el total por motivo, los días sin marcaciones
// (con lo que quedaría si se justifican) y la tabla día por día con el saldo de la bolsa.
// dias: [{ fecha, b, sinMarcas, conRegistros, enCurso, campo: {desde, hasta, motivo} | null, sinDatos }]
function cuadroDescontarHtml({ dias, bolsa, verificando, abierto }) {
  if (verificando) return '';
  const t = m => minutosAHHMMSS(m || 0).slice(0, 5);
  const fCorta = f => `${String(f).slice(8, 10)}/${String(f).slice(5, 7)}`;
  const diaSem = f => ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'][new Date(f + 'T12:00:00').getDay()];
  const lista = (dias || []).filter(d => d.b && d.b.rawDescuento > 0).sort((a, b) => a.fecha.localeCompare(b.fecha))
    .map(d => ({ ...d, motivos: motivosDescuento(d.b, { ...d, pasante: !bolsa }) }));
  if (lista.length === 0) return '';

  const bruto = lista.reduce((s, d) => s + d.b.rawDescuento, 0);
  const usado = lista.reduce((s, d) => s + d.b.consumo4h, 0);
  const neto = lista.reduce((s, d) => s + d.b.descuentoNeto, 0);
  const libre = Math.max(0, bolsa - usado);
  const aVac = lista.reduce((s, d) => s + (d.aVac || 0), 0);
  const porCalc = lista.reduce((s, d) => s + (d.vacPendiente ? d.b.descuentoNeto : 0), 0);
  const notaVac = aVac || porCalc
    ? `<div class="td-cuenta" style="margin-top:4px;">Desde el 26/11/2026 lo que supera la bolsa va primero a vacaciones (8 h = 1 día): ${aVac ? `<b>${t(aVac)} cargado a vacaciones</b>` : ''}${aVac && porCalc ? ' y ' : ''}${porCalc ? `<b>${t(porCalc)} por calcular esta noche</b>` : ''} · al rol <b class="${neto - aVac - porCalc > 0 ? 'td-rojo' : 'td-verde'}">${t(Math.max(0, neto - aVac - porCalc))}</b>${porCalc ? ' (más lo que no alcance a cubrir el saldo de vacaciones)' : ''}.</div>`
    : '';

  const porMotivo = {};
  lista.forEach(d => d.motivos.forEach(m => {
    const g = porMotivo[m.texto] = porMotivo[m.texto] || { tipo: m.tipo, min: 0, dias: 0 };
    g.min += m.min; g.dias++;
  }));
  const chips = Object.entries(porMotivo).sort((a, b) => b[1].min - a[1].min).map(([texto, g]) =>
    `<span class="td-chip td-chip-${g.tipo}">${texto}: <b>${t(g.min)}</b> · ${g.dias} día${g.dias === 1 ? '' : 's'}</span>`).join('');

  const cuenta = bolsa > 0
    ? `Descuentos del período <b>${t(bruto)}</b> − bolsa de 4 h <b>${t(usado)}</b> = <b class="${neto > 0 ? 'td-rojo' : 'td-verde'}">${t(neto)} a descontar</b>${libre > 0 ? ` <span class="td-gris">(quedan ${t(libre)} de la bolsa)</span>` : ''}`
    : `Descuentos del período = <b class="td-rojo">${t(neto)} a descontar</b>`;

  // Días sin marcaciones: lo que más pesa y lo que se confunde (el permiso de campo autoriza a marcar fuera, no justifica)
  const ausencias = lista.filter(d => d.sinMarcas && !d.conRegistros);
  const quedaria = quitar => t(Math.max(0, bruto - quitar - bolsa));
  let avisos = ausencias.map(d => `
      <div class="td-aviso">
        <i class="fas fa-exclamation-triangle"></i>
        <div>
          <b>${diaSem(d.fecha)} ${fCorta(d.fecha)} no tiene marcaciones:</b> cuenta como inasistencia de ${t(d.b.rawDescuento)}${d.b.consumo4h ? ` (gastó ${t(d.b.consumo4h)} de la bolsa y dejó ${t(d.b.descuentoNeto)} a descontar)` : ''}.
          ${d.campo ? `<div>Tenía <b>permiso de campo aprobado</b> del ${fCorta(d.campo.desde)} al ${fCorta(d.campo.hasta)}${d.campo.motivo ? ` (${escapeHtml(d.campo.motivo)})` : ''}, pero no marcó ese día. El permiso autoriza a marcar fuera de la empresa; no justifica el día por sí solo.</div>` : ''}
          ${d.sinDatos ? '<div>Ese día no hay registros de ningún colaborador: puede faltar el histórico.</div>' : ''}
          <div>Si se justifica, T. Descontar del período quedaría en <b>${quedaria(d.b.rawDescuento)}</b>.</div>
        </div>
        <button type="button" class="td-btn" onclick="window.enfocarFechaEnDetalle('${d.fecha}')"><i class="fas fa-sliders-h"></i> Gestionar</button>
      </div>`).join('');
  if (ausencias.length > 1) {
    avisos += `<div class="td-gris" style="margin-top:6px;">Si se justifican los ${ausencias.length} días sin marcaciones, quedaría en <b>${quedaria(ausencias.reduce((s, d) => s + d.b.rawDescuento, 0))}</b>.</div>`;
  }

  const filasTabla = lista.map(d => `
          <tr onclick="window.enfocarFechaEnDetalle('${d.fecha}')" title="Clic para gestionar este día"${d.sinMarcas ? ' class="td-fila-falta"' : ''}>
            <td>${diaSem(d.fecha)} ${fCorta(d.fecha)}${d.enCurso ? ' <span class="td-gris">(hoy, en curso)</span>' : ''}</td>
            <td style="text-align:left;">${d.motivos.map(m => d.motivos.length > 1 ? `${m.texto} ${t(m.min)}` : m.texto).join(' + ')}${d.sinMarcas && d.campo ? ' <span class="td-gris">· permiso de campo sin marcar</span>' : ''}</td>
            <td>${t(d.b.rawDescuento)}</td>
            <td>${d.b.consumo4h ? '−' + t(d.b.consumo4h) : '—'}</td>
            <td>${t(d.b.saldoBolsa)}</td>
            <td class="${d.b.descuentoNeto > 0 ? 'td-rojo' : 'td-verde'}"><b>${t(d.b.descuentoNeto)}</b>${d.aVac ? `<div class="td-nota" style="color:#0f766e;">${t(d.aVac)} a vacaciones</div>` : ''}${d.vacPendiente ? '<div class="td-nota" style="color:#b45309;">por calcular</div>' : ''}</td>
          </tr>`).join('');

  return `
      <div class="td-cuadro">
        <div class="td-titulo"><i class="fas fa-calculator"></i> ¿De dónde sale T. Descontar?</div>
        <div class="td-cuenta">${cuenta}</div>
        ${notaVac}
        <div class="td-chips">${chips}</div>
        ${avisos}
        <details id="detDescontarDias"${abierto ? ' open' : ''}>
          <summary>Ver día por día (${lista.length})</summary>
          <div class="td-scroll">
            <table>
              <thead><tr><th>Fecha</th><th style="text-align:left;">Motivo</th><th>Descuento</th><th>Bolsa usada</th><th>Saldo bolsa</th><th>A descontar</th></tr></thead>
              <tbody>${filasTabla}</tbody>
              <tfoot><tr><td>Total</td><td></td><td>${t(bruto)}</td><td>${usado ? '−' + t(usado) : '—'}</td><td>${t(libre)}</td><td class="${neto > 0 ? 'td-rojo' : 'td-verde'}">${t(neto)}</td></tr></tfoot>
            </table>
          </div>
        </details>
      </div>`;
}

const ESTILOS_DESCONTAR = `<style>
  .td-valor { color:#dc2626; font-weight:800; background:#fee2e2; padding:2px 7px; border-radius:6px; border:1px solid #fca5a5; cursor:help; white-space:nowrap; }
  .td-bolsa { color:#64748b; font-size:11px; font-weight:700; cursor:help; white-space:nowrap; }
  .td-nota { font-size:11px; color:#64748b; font-weight:600; margin-top:3px; white-space:nowrap; }
  .td-cuadro { margin:0 0 10px; padding:10px 14px; background:#fff; border:1px solid #e2e8f0; border-radius:10px; font-size:12px; color:#334155; line-height:1.5; }
  .td-titulo { font-weight:800; color:#0f172a; display:flex; align-items:center; gap:6px; }
  .td-titulo i { color:#2563eb; }
  .td-cuenta { margin-top:4px; font-size:13px; }
  .td-chips { display:flex; flex-wrap:wrap; gap:5px; margin-top:7px; }
  .td-chip { background:#f1f5f9; border:1px solid #e2e8f0; color:#334155; border-radius:6px; padding:2px 8px; font-size:11px; }
  .td-chip-inasistencia { background:#ffe4e6; border-color:#fecdd3; color:#9f1239; }
  .td-aviso { display:flex; flex-wrap:wrap; gap:9px; align-items:flex-start; margin-top:8px; padding:8px 10px; background:#fffbeb; border:1px solid #fde68a; border-radius:8px; color:#713f12; }
  .td-aviso > i { color:#d97706; margin-top:3px; }
  .td-aviso > div { flex:1; min-width:200px; }
  .td-btn { flex-shrink:0; border:1px solid #fcd34d; background:#fff; color:#92400e; font-size:11px; font-weight:700; border-radius:7px; padding:4px 9px; cursor:pointer; }
  .td-cuadro details { margin-top:8px; }
  .td-cuadro summary { cursor:pointer; font-weight:700; color:#2563eb; }
  .td-scroll { overflow-x:auto; margin-top:6px; }
  .td-cuadro table { width:100%; border-collapse:collapse; font-size:11.5px; font-variant-numeric:tabular-nums; }
  .td-cuadro th, .td-cuadro td { padding:4px 8px; border-bottom:1px solid #f1f5f9; text-align:center; white-space:nowrap; }
  .td-cuadro th { color:#64748b; font-weight:700; font-size:11px; }
  .td-cuadro th:first-child, .td-cuadro td:first-child { text-align:left; }
  .td-cuadro tbody tr { cursor:pointer; }
  .td-cuadro tbody tr:hover { background:#f8fafc; }
  .td-cuadro tbody tr.td-fila-falta { background:#fff1f2; }
  .td-cuadro tfoot td { font-weight:800; border-top:2px solid #cbd5e1; border-bottom:none; }
  .td-rojo { color:#dc2626; } .td-verde { color:#047857; } .td-gris { color:#64748b; }
</style>`;

// Descansos de lunes a viernes desde el 26/09/2026 (pedido 2026-10-26): receso 10:00–10:15 (15 min) y almuerzo
// 30 min (turnos 12:30–13:00 y 13:00–13:30; para el cálculo cuenta 12:30). Juntos son los 45 min de siempre,
// pero cada uno se descuenta solo si la persona estaba en la empresa cuando empezaba: quien sale antes del
// almuerzo ya no pierde esos 30 min (antes: 45 min fijos si trabajó más de 4 h). Si salió a almorzar (pausa
// marcada), el almuerzo ya no cuenta como trabajado. Ajuste por día en Gestionar jornada
// (configuracion/ajustes_descanso): 'NO' no descuenta ninguno, 'SI' descuenta los 45 min.
// Sábado, domingo, feriado y días anteriores: regla anterior (descansoDia devuelve null).
const DESCANSOS_DESDE = '2026-09-26';
const DESCANSOS_LV = [{ id: 'receso', inicio: 600, min: 15 }, { id: 'almuerzo', inicio: 750, min: 30 }];
function ajusteDescansoDia(empId, fecha) {
  const a = (window._ajustesDescanso || {})[`${String(empId || '').trim()}_${fecha}`];
  return a ? String(a.d || '').toUpperCase() : '';
}
window.ajusteDescansoDia = ajusteDescansoDia;
// Sábado, domingo y feriado desde el 26/09/2026 (pedido 2026-10-27): se descuentan 30 min de almuerzo solo a
// quien almorzó EN PLANTA (eligió «En planta»: almuerzo SI, PLANTA o EXTRA), sin importar cuántas
// horas trabajó. «Fuera» (NO / FUERA) no descuenta. Antes del 26/09/2026: 45 min si trabajó más de 4 h.
// Desde el 26/10/2026 (pedido 2026-11-25): 30 min siempre, almuerce o no.
const ALMUERZO_FIN_SEMANA_MIN = 30;
const REGLAS_NOV_DESDE = '2026-10-26';
const FIN_MADRUGADA_MIN = 360; // 06:00
// Minutos de un tramo de lunes a viernes entre las 00:00 y las 06:00: extra al 100 %
function minutosMadrugada(fecha, mE, mS) {
  if (!fecha || fecha < REGLAS_NOV_DESDE) return 0;
  return Math.max(0, Math.min(mS, FIN_MADRUGADA_MIN) - Math.max(mE, 0));
}
window.minutosMadrugada = minutosMadrugada;
function almorzoEnPlanta(items) {
  const si = r => !!r && ['SI', 'PLANTA', 'EXTRA'].includes(String(r.almuerzo || '').trim().toUpperCase());
  return (items || []).some(x => si(x) || (!!x && (si(x.entrada) || si(x.salida))));
}
window.almorzoEnPlanta = almorzoEnPlanta;
// Minutos de almuerzo de un sábado, domingo o feriado. items: registros o períodos {entrada, salida} del día.
function almuerzoFinSemana(fecha, items, trabajado) {
  if (!fecha || fecha < DESCANSOS_DESDE) return trabajado > 240 ? ALMUERZO_MIN : 0;
  if (fecha >= REGLAS_NOV_DESDE) return ALMUERZO_FIN_SEMANA_MIN;
  return almorzoEnPlanta(items) ? ALMUERZO_FIN_SEMANA_MIN : 0;
}
window.almuerzoFinSemana = almuerzoFinSemana;
// Horas al 100 % de un sábado, domingo o feriado sin el almuerzo: primero de lo trabajado en empresa
function descontarAlmuerzo100(fecha, items, h100, hC100) {
  const min = almuerzoFinSemana(fecha, items, h100 + hC100);
  if (!min) return { h100, hC100 };
  if (!fecha || fecha < DESCANSOS_DESDE) {   // regla anterior, sin cambios
    return h100 >= min ? { h100: h100 - min, hC100 } : { h100, hC100: Math.max(0, hC100 - min) };
  }
  const deEmpresa = Math.min(h100, min);
  return { h100: h100 - deEmpresa, hC100: Math.max(0, hC100 - (min - deEmpresa)) };
}
window.descontarAlmuerzo100 = descontarAlmuerzo100;

// tope: lo que descontaba la regla anterior en ese cálculo; sin ajuste manual, la regla nueva nunca descuenta
// más que eso (decisión 2026-10-26: si alguien salió entre las 10:00 y las 11:45 no se le resta el receso).
function descansoDia(fecha, periodosDia, empId, esFestivo, ajuste, tope) {
  if (!fecha || fecha < DESCANSOS_DESDE) return null;
  if (esFestivo) {   // sábado, domingo y feriado: 30 min (nunca más que lo trabajado: sin salida no hay qué descontar)
    const alm = almuerzoFinSemana(fecha, periodosDia, 0);
    if (fecha < REGLAS_NOV_DESDE) return alm;
    const trabajado = (periodosDia || []).reduce((t, p) => {
      const a = p && p.entrada ? obtenerMinutos(p.entrada.hora || p.entrada.timestamp) : null;
      const b = p && p.salida ? obtenerMinutos(p.salida.hora || p.salida.timestamp) : null;
      return a !== null && b !== null && b > a ? t + (b - a) : t;
    }, 0);
    return Math.min(alm, trabajado);
  }
  const aj = ajuste !== undefined && ajuste !== null ? String(ajuste).toUpperCase() : ajusteDescansoDia(empId, fecha);
  if (aj === 'NO') return 0;
  if (aj === 'SI') return ALMUERZO_MIN;
  const tramos = [];
  let ultS = null, pausaAlmuerzo = false;
  (periodosDia || []).forEach(p => {
    if (!p || !p.entrada || !p.salida) return;
    const mE = obtenerMinutos(p.entrada.hora || p.entrada.timestamp);
    const mS = obtenerMinutos(p.salida.hora || p.salida.timestamp);
    if (mE === null || mS === null || mS <= mE) return;
    if (ultS !== null && ultS >= 690 && ultS <= 870 && mE - ultS >= 30) pausaAlmuerzo = true;
    ultS = mS;
    tramos.push([mE, mS]);
  });
  const nuevo = DESCANSOS_LV.reduce((t, d) => {
    if (d.id === 'almuerzo' && pausaAlmuerzo) return t;
    return tramos.some(([a, b]) => a <= d.inicio && d.inicio < b) ? t + d.min : t;
  }, 0);
  return typeof tope === 'number' ? Math.min(nuevo, tope) : nuevo;
}
window.descansoDia = descansoDia;

function esAreaTaller(e) {
  return String((e && (e.area || e.departamento)) || '').trim().toUpperCase() === 'TALLER';
}
window.esAreaTaller = esAreaTaller;

// Áreas con horas extra autorizadas automáticamente (más de 45 min después de la salida)
const AREAS_EXTRAS_AUTOMATICAS = ['TALLER', 'BODEGA'];
function tieneExtrasAutomaticas(e) {
  return window.extrasAutoFicha ? window.extrasAutoFicha(e) : AREAS_EXTRAS_AUTOMATICAS.includes(String((e && (e.area || e.departamento)) || '').trim().toUpperCase());
}
window.tieneExtrasAutomaticas = tieneExtrasAutomaticas;

// Extra al 50 % del día: 0 si no supera el umbral; si lo supera, completa hasta el tope
function aplicarReglaExtra50(minutos) {
  return minutos > EXTRA50_UMBRAL_MIN ? Math.min(minutos, EXTRA50_TOPE_MIN) : 0;
}
window.aplicarReglaExtra50 = aplicarReglaExtra50;

// Reparto del 50 % del día: el umbral de 45 min se mide con todo (oficina + campo);
// oficina con tope de 120 min y campo completo, sin tope. Lo de 00:00 a 06:00 (que va al 100 %) también
// cuenta para superar el umbral.
function repartirExtra50(oficina, campo, madrugada) {
  if (oficina + campo + (madrugada || 0) <= EXTRA50_UMBRAL_MIN) return { oficina: 0, campo: 0 };
  return { oficina: Math.min(oficina, EXTRA50_TOPE_MIN), campo };
}
window.repartirExtra50 = repartirExtra50;

// ¿Tiene autorización de horas extra ese día? Devuelve el origen o null.
// - campo: "SISTEMA (CAMPO)".
// - supervisor (vale para cualquier área): autorizado desde el panel, "SUPERVISOR: nombre"
//   o, en registros antiguos, "Horas extra: SÍ" sin nombre.
// - taller: automáticas para las áreas TALLER y BODEGA (incluye lo que autorizan los coordinadores).
// Lo que autoriza un coordinador desde la pestaña Extras (su nombre en "autoriza") y
// "SISTEMA (>45 MIN)" no valen fuera de TALLER.
function autorizacionExtrasDia(e, regsDia) {
  const regs = regsDia || [];
  const autDe = r => String(r.autoriza || '').trim().toUpperCase();
  if (regs.some(r => autDe(r).includes('(CAMPO)'))) return 'campo';
  if (regs.some(r => r.horasExtra === 'SI' && (autDe(r) === '' || autDe(r).startsWith('SUPERVISOR:')))) return 'supervisor';
  if (tieneExtrasAutomaticas(e)) return 'taller';
  return null;
}
window.autorizacionExtrasDia = autorizacionExtrasDia;

// Salida que el colaborador no registró (la completó el sistema)
function esSalidaSinRegistrar(r) {
  if (!r) return false;
  const disp = String(r.dispositivo || '').trim().toUpperCase();
  const razon = String(r.razon_salida || r.razon_salida_temprana || r.razon_justificac || r.razon_ausencia || '').toLowerCase();
  return disp === 'AUTO_COMPLETAR' || razon.includes('no registr');
}

// Salida completada por el sistema sin que un supervisor haya confirmado las extras del día
function salidaExtrasPorConfirmar(salida, regsDia) {
  if (!esSalidaSinRegistrar(salida)) return false;
  return !(regsDia || []).some(r => String(r.autoriza || '').trim().toUpperCase().startsWith('SUPERVISOR:'));
}
window.salidaExtrasPorConfirmar = salidaExtrasPorConfirmar;

// Salidas del día cuyas extras esperan confirmación (POR CONFIRMAR). periodos: [{entrada, salida}]
function salidasPorConfirmarDia(e, periodos, regsDia, festivo) {
  if (!autorizacionExtrasDia(e, regsDia)) return [];
  return (periodos || []).filter(p => {
    if (!p.entrada || !p.salida || !salidaExtrasPorConfirmar(p.salida, regsDia)) return false;
    const mE = obtenerMinutos(p.entrada.hora || p.entrada.timestamp);
    const mS = obtenerMinutos(p.salida.hora || p.salida.timestamp);
    return mE !== null && mS !== null && mS > mE && (festivo || mS > refSalidaDe(e, regsDia && regsDia[0] && regsDia[0].fecha));
  }).map(p => p.salida);
}
window.salidasPorConfirmarDia = salidasPorConfirmarDia;

// Minutos de salida que valen para horas extra: sin confirmar, ninguno (fin de semana) o hasta la
// salida normal (día laborable). null = el tramo no suma extras.
function salidaParaExtras(mS, salida, regsDia, festivo) {
  if (!salidaExtrasPorConfirmar(salida, regsDia)) return mS;
  const r0 = regsDia && regsDia[0];
  return festivo ? null : Math.min(mS, refSalidaDe(r0 && (r0.empleadoId || r0.empleado_id), r0 && r0.fecha));
}
window.salidaParaExtras = salidaParaExtras;

// Registros inconclusos del día: tramos con entrada sin salida + salidas autocompletadas
function contarRegistrosInconclusos(periodosDia) {
  return (periodosDia || []).filter(p => p.entrada && (!p.salida || esSalidaSinRegistrar(p.salida))).length;
}
window.contarRegistrosInconclusos = contarRegistrosInconclusos;

function esFinDeSemanaOFeriado(fecha) {
  const dow = new Date(fecha + 'T12:00:00').getDay();
  return dow === 0 || dow === 6 || esFeriadoODomingo(fecha);
}
window.esFinDeSemanaOFeriado = esFinDeSemanaOFeriado;

// Registros del día en orden y sus tramos completos [{entrada, salida}]
function periodosDeRegistros(registrosDia) {
  const regs = [...(registrosDia || [])].sort((a, b) => {
    if (a.timestamp && b.timestamp) return (window.compararRegistros ? window.compararRegistros(a, b) : String(a.timestamp).localeCompare(String(b.timestamp)));
    return String(a.hora || '').localeCompare(String(b.hora || ''));
  });
  const periodos = [];
  let pendiente = null;
  regs.forEach(r => {
    const t = String(r.tipo || '').toUpperCase();
    if (t === 'ENTRADA' || t === 'RETORNO_CAMPO' || t === 'ENTRADA_CAMPO') pendiente = r;
    else if ((t === 'SALIDA' || t === 'SALIDA_CAMPO') && pendiente) { periodos.push({ entrada: pendiente, salida: r }); pendiente = null; }
  });
  return { regs, periodos };
}
window.periodosDeRegistros = periodosDeRegistros;

// Horas extra de un día con las reglas vigentes (misma lógica que el detalle y los reportes).
// Devuelve minutos { h50, hC50, h100, hC100 } (oficina / campo).
function calcularExtrasDia(e, fecha, registrosDia) {
  const { regs, periodos } = periodosDeRegistros(registrosDia);
  const res = { h50: 0, hC50: 0, h100: 0, hC100: 0 };
  if (window.ReglasJornada && window.ReglasJornada.diaAnulado && window.ReglasJornada.diaAnulado(fecha)) return res;   // día anulado (18/12)
  if (!autorizacionExtrasDia(e, regs)) return res;
  const festivo = esFinDeSemanaOFeriado(fecha);
  const rEnt = refEntradaDe(e, fecha), rSal = refSalidaDe(e, fecha);
  let oficina50 = 0, campo50 = 0, madrugada = 0;
  periodos.forEach(p => {
    const mE = obtenerMinutos(p.entrada.hora || p.entrada.timestamp);
    const mSReg = obtenerMinutos(p.salida.hora || p.salida.timestamp);
    const mS = mSReg === null ? null : salidaParaExtras(mSReg, p.salida, regs, festivo);
    if (mE === null || mS === null || mS <= mE) return;
    const enCampo = p.entrada.modo === 'CAMPO' || p.salida.modo === 'CAMPO';
    if (festivo) {
      if (enCampo) res.hC100 += mS - mE; else res.h100 += mS - mE;
      return;
    }
    const noche = minutosMadrugada(fecha, mE, mS); // 00:00–06:00: al 100 %
    madrugada += noche;
    if (enCampo) {
      const normal = Math.max(0, Math.min(mS, rSal) - Math.max(mE, rEnt));
      campo50 += (mS - mE) - normal - noche;
      res.hC100 += noche;
    } else {
      if (mS > rSal) oficina50 += mS - Math.max(mE, rSal);
      res.h100 += noche;
    }
  });
  if (festivo) {
    Object.assign(res, descontarAlmuerzo100(fecha, regs, res.h100, res.hC100));
  } else {
    const rep50 = repartirExtra50(oficina50, campo50, madrugada);
    res.h50 = rep50.oficina;
    res.hC50 = rep50.campo;
  }
  return res;
}
window.calcularExtrasDia = calcularExtrasDia;
window.esColaboradorPasante = esEmpleadoPasante;


function fixFotoUrl(url, size = 200) {
  if (!url) return null;
  url = url.trim();
  if (url.startsWith('data:image') || url.startsWith('blob:')) return url;

  // Si ya es googleusercontent, asegurar parámetro de tamaño para usar CDN de Google y evitar 429
  if (url.includes('googleusercontent.com/d/')) {
    if (!url.includes('=')) {
      return `${url}=w${size}`;
    }
    return url;
  }
  // Convertir URLs de Google Drive a formato CDN optimizado con thumbnail
  if (url.includes('drive.google.com/file/d/')) {
    const m = url.match(/\/file\/d\/([a-zA-Z0-9_-]+)/);
    if (m) return `https://lh3.googleusercontent.com/d/${m[1]}=w${size}`;
  }
  if (url.includes('drive.google.com/open?id=') || url.includes('/uc?export=view&id=') || url.includes('/uc?id=') || url.includes('id=')) {
    const m = url.match(/[?&]id=([a-zA-Z0-9_-]+)/);
    if (m) return `https://lh3.googleusercontent.com/d/${m[1]}=w${size}`;
  }
  if (url.includes('/d/')) {
    const m = url.match(/\/d\/([a-zA-Z0-9_-]+)/);
    if (m) return `https://lh3.googleusercontent.com/d/${m[1]}=w${size}`;
  }
  return url;
}

function obtenerBadgeEstadoEmpleado(e) {
  if (!e) return '';
  if (e.isVisitante) {
    return `<span class="status-indicator-badge status-visitante" title="Visitante / Extra"><i class="fas fa-id-badge"></i></span>`;
  }
  if (e.isSinAsistencia || (e.cargo || '').toUpperCase() === 'SIN ASISTENCIA') {
    return `<span class="status-indicator-badge status-comedor" title="Sin Asistencia / Solo Comedor"><i class="fas fa-utensils"></i></span>`;
  }

  // Si ya salió al final del día
  if (e._salidaHoy || e.salidaHoy) {
    return `<span class="status-indicator-badge status-salio" title="Ya Salió (Jornada Concluida)"><i class="fas fa-door-open"></i></span>`;
  }

  // Detectar razones de ausencia / permiso
  let razon = e.razon_ausencia || e.razon_permiso || e._razonAusenciaHoy || '';
  if (!razon && Array.isArray(e.registros)) {
    const hoy = getLocalHoyStr();
    const fReg = e.registros.find(r => {
      const t = String(r.tipo).toUpperCase();
      return t !== 'ENTRADA' && t !== 'SALIDA' && t !== 'ESTADO' && t !== 'SOLO_ALMUERZO' && r.fecha === hoy;
    });
    if (fReg) razon = fReg.razon_ausencia || fReg.razon_permiso || '';
  }

  const razonUpper = (razon || '').toUpperCase();

  // Vacaciones
  if (razonUpper.includes('VACACI') || (e.estado || '').toUpperCase() === 'VACACIONES') {
    return `<span class="status-indicator-badge status-vacaciones" title="De Vacaciones"><i class="fas fa-umbrella-beach"></i></span>`;
  }

  // Permiso Médico
  if (razonUpper.includes('MÉDICO') || razonUpper.includes('MEDICO') || razonUpper.includes('SALUD')) {
    return `<span class="status-indicator-badge status-medico" title="Permiso Médico"><i class="fas fa-file-medical"></i></span>`;
  }

  // Permiso Personal o Calamidad o Cumpleaños
  if (razonUpper.includes('PERSONAL') || razonUpper.includes('CALAMIDAD') || razonUpper.includes('CUMPLEAÑ') || razonUpper.includes('JUSTIFICAD') || razonUpper.includes('PERMISO')) {
    return `<span class="status-indicator-badge status-personal" title="Con Permiso / Justificado"><i class="fas fa-user-clock"></i></span>`;
  }

  // Modo Campo / Salida a Campo
  let modoStr = String(e._modo || e.modo || '').toUpperCase();
  if (modoStr.includes('CAMPO') || razonUpper.includes('CAMPO')) {
    return `<span class="status-indicator-badge status-campo" title="En Campo / Proyecto"><i class="fas fa-route"></i></span>`;
  }

  // En Empresa (Marcó entrada hoy y no ha salido)
  if (e._entradaHoy || e.entradaHoy) {
    return `<span class="status-indicator-badge status-empresa" title="En Empresa / Planta"><i class="fas fa-building"></i></span>`;
  }

  // Ausente (Sin registro de entrada ni justificación)
  return `<span class="status-indicator-badge status-ausente" title="Ausente (Sin Registro)"><i class="fas fa-user-slash"></i></span>`;
}

function photoCell(e, size) {
  let ini = (e.nombre?.charAt(0) || '?').toUpperCase();
  const src = fixFotoUrl(e.foto_url);
  if (size === 'large') {
    return src ? `<img class="detail-photo" src="${escapeHtml(src)}" crossorigin="anonymous" referrerpolicy="no-referrer" onerror="this.style.display='none';this.nextElementSibling.style.display='flex'"><div class="detail-photo-placeholder" style="display:none">${ini}</div>` : `<div class="detail-photo-placeholder">${ini}</div>`;
  }
  if (size === 'card') {
    return src ? `<img class="employee-card-photo" src="${escapeHtml(src)}" crossorigin="anonymous" referrerpolicy="no-referrer" onerror="this.style.display='none';this.nextElementSibling.style.display='flex'"><div class="employee-card-photo-placeholder" style="display:none">${ini}</div>` : `<div class="employee-card-photo-placeholder">${ini}</div>`;
  }

  const imgHtml = src ? `<img class="employee-photo" src="${escapeHtml(src)}" crossorigin="anonymous" referrerpolicy="no-referrer" onerror="this.style.display='none';this.nextElementSibling.style.display='flex'"><div class="employee-photo-placeholder" style="display:none">${ini}</div>` : `<div class="employee-photo-placeholder">${ini}</div>`;
  const badgeHtml = obtenerBadgeEstadoEmpleado(e);
  return `<div class="avatar-status-wrapper">${imgHtml}${badgeHtml}</div>`;
}

function generarPeriodos() {
  let lista = [];
  let ahora = new Date();
  // El período en curso va del 26 del mes anterior al 25 del mes actual
  // Si la fecha actual ya es 26 o superior, entramos al período del mes siguiente
  let baseMonth = ahora.getMonth();
  if (ahora.getDate() >= 26) {
    baseMonth += 1;
  }

  function formatearFechaLocal(d) {
    let y = d.getFullYear();
    let m = String(d.getMonth() + 1).padStart(2, '0');
    let day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }

  for (let i = 0; i < 12; i++) {
    let iniDate = new Date(ahora.getFullYear(), baseMonth - i - 1, 26);
    let finDate = new Date(ahora.getFullYear(), baseMonth - i, 25);
    let label = iniDate.getDate() + ' ' + iniDate.toLocaleDateString('es', { month: 'short' }) + ' — ' + finDate.getDate() + ' ' + finDate.toLocaleDateString('es', { month: 'short', year: 'numeric' });
    lista.push({
      inicio: formatearFechaLocal(iniDate),
      fin: formatearFechaLocal(finDate),
      label: i === 0 ? '⭐ ' + label + ' (Actual)' : label
    });
  }
  return lista;
}

// Días de la semana en español
const DIAS_SEMANA = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];
function obtenerDiaSemanaStr(fechaStr) {
  if (!fechaStr) return '';
  const d = new Date(fechaStr + 'T12:00:00');
  if (isNaN(d.getTime())) return '';
  return DIAS_SEMANA[d.getDay()];
}

// Normaliza cualquier formato de fecha a YYYY-MM-DD
function normalizarFechaStr(val) {
  if (!val || val === 'undefined') return '';
  if (val instanceof Date && !isNaN(val.getTime())) {
    const y = val.getFullYear();
    const m = String(val.getMonth() + 1).padStart(2, '0');
    const day = String(val.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }
  const s = String(val).trim();
  // Ya está en formato YYYY-MM-DD
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
  // YYYY/MM/DD
  const mYMD = s.match(/^(\d{4})[\/-](\d{1,2})[\/-](\d{1,2})/);
  if (mYMD) {
    return `${mYMD[1]}-${mYMD[2].padStart(2, '0')}-${mYMD[3].padStart(2, '0')}`;
  }
  // DD/MM/YYYY o DD-MM-YYYY (evita que el motor JS parsee en formato US MM/DD/YYYY)
  const m1 = s.match(/^(\d{1,2})[\/-](\d{1,2})[\/-](\d{4})/);
  if (m1) {
    return `${m1[3]}-${m1[2].padStart(2, '0')}-${m1[1].padStart(2, '0')}`;
  }
  // Intentar parsear como Date
  const d = new Date(s);
  if (!isNaN(d.getTime())) {
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }
  return s;
}
window.normalizarFechaStr = normalizarFechaStr;

// ============================================================
// HELPERS DE CONSOLIDACIÓN DE INVITADOS Y ALMUERZOS EXTRA
// ============================================================
function desglosarObservacionesInvitado(rawObs) {
  let obs = String(rawObs || '').trim();
  let horaReq = '';
  let area = '';
  let sol = '';

  const matchHora = obs.match(/\[Hora\s*req:\s*([^\]]+)\]/i);
  if (matchHora) {
    horaReq = matchHora[1].trim();
    obs = obs.replace(matchHora[0], '').trim();
  }

  const matchArea = obs.match(/\[Área:\s*([^\]]+)\]/i) || obs.match(/\[Area:\s*([^\]]+)\]/i);
  if (matchArea) {
    area = matchArea[1].trim();
    obs = obs.replace(matchArea[0], '').trim();
  }

  const matchSol = obs.match(/\(Sol:\s*([^\)]+)\)/i);
  if (matchSol) {
    sol = matchSol[1].trim();
    obs = obs.replace(matchSol[0], '').trim();
  }

  obs = obs.replace(/\s{2,}/g, ' ').trim();
  return { obsLimpia: obs, horaReq, area, sol };
}
window.desglosarObservacionesInvitado = desglosarObservacionesInvitado;

function esAlmuerzoExtraItem(ae) {
  if (!ae) return false;
  if (ae.estado === 'CANCELADO') return false;
  const t = String(ae.subtipo || ae.tipoSolicitud || ae.tipo || '').toUpperCase();
  return !t.includes('REFRIGERIO') && !t.includes('SANDUCHE') && !t.includes('GALLETA');
}
window.esAlmuerzoExtraItem = esAlmuerzoExtraItem;

window.obtenerListaConsolidadaInvitados = function () {
  const lista = [];
  const usedSheetRowKeys = new Set();

  // 1. Prioridad: Documentos en Firestore (solicitudesInvitados)
  (window.solicitudesInvitados || []).forEach(s => {
    if (s.estado === 'CANCELADO') return;
    const id = s.id || `inv_${s.fecha}_${s.hora}_${s.empleadoId}`;
    const fNorm = normalizarFechaStr(s.fecha) || s.fecha;

    let invitadoLimpio = (s.invitado || '').trim() || 'Invitado';
    let solicitanteDetectado = s.empleadoNombre || 'Colaborador';
    const matchInvS = invitadoLimpio.match(/^(.*?)\s*\(Inv\.\s*de\s*(.*?)\)$/i);
    if (matchInvS) {
      invitadoLimpio = matchInvS[1].trim();
      if (!s.empleadoNombre || s.empleadoNombre === 'Colaborador') solicitanteDetectado = matchInvS[2].trim();
    }

    const desg = desglosarObservacionesInvitado(s.observaciones || s.observacionesCompletas || '');
    const invNorm = invitadoLimpio.toLowerCase();

    let matchFilaIndex = null;
    const aeList = window.almuerzosExtra || [];
    for (let idx = 0; idx < aeList.length; idx++) {
      const ae = aeList[idx];
      const sheetRowKey = ae.filaIndex || (idx + 1);
      if (usedSheetRowKeys.has(sheetRowKey)) continue;

      const aeFecha = normalizarFechaStr(ae.fecha);
      if (aeFecha !== fNorm) continue;

      let aeInvLimpio = (ae.nombre || '').trim();
      const mInv = aeInvLimpio.match(/^(.*?)\s*\(Inv\.\s*de\s*(.*?)\)$/i);
      if (mInv) aeInvLimpio = mInv[1].trim();
      const aeInvNorm = aeInvLimpio.toLowerCase();

      if (invNorm && aeInvNorm && (invNorm === aeInvNorm || (invNorm.length >= 3 && aeInvNorm.length >= 3 && (invNorm.includes(aeInvNorm) || aeInvNorm.includes(invNorm))))) {
        matchFilaIndex = sheetRowKey;
        usedSheetRowKeys.add(sheetRowKey);
        break;
      }
    }

    lista.push({
      id: id,
      fecha: fNorm,
      hora: s.hora || '',
      solicitante: solicitanteDetectado || desg.sol || 'Colaborador',
      empleadoId: s.empleadoId || '',
      area: s.empleadoArea || desg.area || '',
      tipoSolicitud: s.tipoSolicitud || 'ALMUERZO_EXTRA',
      subtipo: s.subtipo || s.tipoSolicitud || 'ALMUERZO_EXTRA',
      cantidad: parseInt(s.cantidad) || 1,
      invitado: invitadoLimpio,
      empresa: s.empresa || 'TCONTROL',
      horaServicio: s.horaServicio || desg.horaReq || '',
      observaciones: desg.obsLimpia || '',
      estado: s.estado || 'SOLICITADO',
      origen: 'FIRESTORE',
      filaIndex: matchFilaIndex
    });
  });

  // 2. Registros de Google Sheets (almuerzosExtra) que no fueron emparejados con un documento de Firestore
  (window.almuerzosExtra || []).forEach((ae, idx) => {
    const sheetRowKey = ae.filaIndex || (idx + 1);
    if (usedSheetRowKeys.has(sheetRowKey)) return;

    const fNorm = normalizarFechaStr(ae.fecha);
    const tUpper = String(ae.tipo || '').toUpperCase();
    let subtipo = 'ALMUERZO_EXTRA';
    if (tUpper.includes('SANDUCHE')) subtipo = 'REFRIGERIO_SANDUCHE';
    else if (tUpper.includes('GALLETA')) subtipo = 'REFRIGERIO_GALLETAS';
    else if (tUpper.includes('REFRIGERIO')) subtipo = 'REFRIGERIO_SANDUCHE';

    let invitadoLimpio = (ae.nombre || '').trim() || 'Almuerzo Extra';
    let solicitanteDetectado = '';
    const matchInv = invitadoLimpio.match(/^(.*?)\s*\(Inv\.\s*de\s*(.*?)\)$/i);
    if (matchInv) {
      invitadoLimpio = matchInv[1].trim();
      solicitanteDetectado = matchInv[2].trim();
    }

    const desg = desglosarObservacionesInvitado(ae.observaciones || '');

    lista.push({
      id: `sheet_extra_${fNorm}_${sheetRowKey}`,
      fecha: fNorm,
      hora: ae.horaRegistro || '--:--',
      solicitante: solicitanteDetectado || desg.sol || (ae.supervisorId ? (empCache.find(e => String(e.id) === String(ae.supervisorId))?.nombre || `ID: ${ae.supervisorId}`) : 'Supervisor'),
      empleadoId: ae.supervisorId || '',
      area: ae.supervisorId ? (empCache.find(e => String(e.id) === String(ae.supervisorId))?.area || '') : desg.area,
      tipoSolicitud: subtipo.includes('REFRIGERIO') ? 'REFRIGERIO' : 'ALMUERZO_EXTRA',
      subtipo: subtipo,
      cantidad: parseInt(ae.cantidad) || 1,
      invitado: invitadoLimpio,
      empresa: ae.empresa || 'TCONTROL',
      horaServicio: desg.horaReq || '',
      observaciones: desg.obsLimpia || '',
      estado: 'CONFIRMADO',
      origen: 'SHEETS',
      filaIndex: sheetRowKey
    });
  });

  lista.sort((a, b) => (b.fecha || '').localeCompare(a.fecha || '') || (b.hora || '').localeCompare(a.hora || ''));
  return lista;
};

window.obtenerAlmuerzosExtraConsolidados = function (fechaInicio = null, fechaFin = null) {
  const lista = (typeof window.obtenerListaConsolidadaInvitados === 'function')
    ? window.obtenerListaConsolidadaInvitados()
    : [
        ...(window.solicitudesInvitados || []),
        ...(window.almuerzosExtra || [])
      ];

  const fIniNorm = fechaInicio ? normalizarFechaStr(fechaInicio) : null;
  const fFinNorm = fechaFin ? normalizarFechaStr(fechaFin) : null;

  return (lista || []).filter(item => {
    if (item.estado === 'CANCELADO') return false;
    if (!esAlmuerzoExtraItem(item)) return false;

    const fNorm = normalizarFechaStr(item.fecha);
    if (!fNorm) return false;
    if (fIniNorm && fNorm < fIniNorm) return false;
    if (fFinNorm && fNorm > fFinNorm) return false;
    return true;
  });
};

function obtenerDiasHabiles(inicio, fin) {
  let dias = [];
  let fecha = new Date(inicio + 'T12:00:00');
  let fFin = new Date(fin + 'T12:00:00');
  while (fecha <= fFin) {
    let fStr = fecha.toISOString().split('T')[0];
    let dia = fecha.getDay();
    // Lunes a Viernes (1-5) que no sean feriados
    if (dia >= 1 && dia <= 5 && !esFeriadoODomingo(fStr)) {
      dias.push(fStr);
    }
    fecha.setDate(fecha.getDate() + 1);
  }
  return dias;
}

/**
 * Determina la fecha real de inicio / vinculación o registro de un colaborador.
 * Evita que usuarios nuevos o de reciente registro sean marcados erróneamente
 * con inasistencias injustificadas en períodos o días previos a su ingreso.
 */
// Primer día con una marcación real. Una marcación es prueba de que la persona ya trabajaba: nunca se descarta
// por ser anterior a la fecha de ingreso de la ficha (2026-12-02: el reporte de 2011 ignoraba 11 días con marcaciones).
function primerRegistroRealEmpleado(e) {
  const regs = Array.isArray(e && e.registros) ? e.registros : [];
  let min = '';
  regs.forEach(r => {
    const f = (typeof normalizarFechaStr === 'function') ? normalizarFechaStr(r.fecha) : (r.fecha ? String(r.fecha).slice(0, 10) : '');
    if (f && /^\d{4}-\d{2}-\d{2}$/.test(f) && f >= '2020-01-01' && (!min || f < min)) min = f;
  });
  return min;
}

function obtenerFechaInicioEfectivaEmpleado(e, rangoIniFallback) {
  if (!e) return rangoIniFallback;

  // 1. Fecha de ingreso explícita (fecha_ingreso, fechaIngreso, fecha_inicio, fechaInicio)
  const fIngRaw = e.fecha_ingreso || e.fechaIngreso || e.fecha_inicio || e.fechaInicio;
  if (fIngRaw && String(fIngRaw).trim().length >= 10) {
    const fi = (typeof normalizarFechaStr === 'function') ? normalizarFechaStr(fIngRaw) : String(fIngRaw).slice(0, 10);
    if (fi && /^\d{4}-\d{2}-\d{2}$/.test(fi) && fi >= '2020-01-01') {
      const pr = primerRegistroRealEmpleado(e);
      return (pr && pr < fi) ? pr : fi;
    }
  }

  // 2. Fecha de creación / registro explícita en Firestore o sistema
  const rawCreado = e.creado || e.createTime || e.fechaRegistro || e.fecha_creacion || e.fecha_registro || e.fechaCreacion || e.createdAt;
  if (rawCreado && String(rawCreado).trim().length >= 10) {
    const fc = (typeof normalizarFechaStr === 'function') ? normalizarFechaStr(rawCreado) : String(rawCreado).slice(0, 10);
    if (fc && /^\d{4}-\d{2}-\d{2}$/.test(fc) && fc >= '2020-01-01') {
      const pr = primerRegistroRealEmpleado(e);
      return (pr && pr < fc) ? pr : fc;
    }
  }

  // 3. Primer registro histórico de marcación (si tiene marcaciones en la base)
  const regs = Array.isArray(e.registros) ? e.registros : [];
  if (regs.length > 0) {
    const fechasReg = regs
      .map(r => (typeof normalizarFechaStr === 'function') ? normalizarFechaStr(r.fecha) : (r.fecha ? String(r.fecha).slice(0, 10) : ''))
      .filter(f => f && /^\d{4}-\d{2}-\d{2}$/.test(f) && f >= '2020-01-01')
      .sort();
    if (fechasReg.length > 0) {
      return fechasReg[0];
    }
  }

  // 4. Si es un usuario recién creado/registrado sin marcaciones ni fecha previa:
  // Su fecha efectiva de inicio es hoy, evitando falsas inasistencias del período anterior
  const hoyStr = (typeof getLocalHoyStr === 'function') ? getLocalHoyStr() : new Date().toISOString().slice(0, 10);
  return hoyStr;
}
window.obtenerFechaInicioEfectivaEmpleado = obtenerFechaInicioEfectivaEmpleado;

// ============================================================
// JSONP REQUEST (INTERCEPTOR FIREBASE)
// ============================================================
function jsonpRequest(params) {
  if (window.USE_FIREBASE && window.FirebaseBackend) {
    return window.FirebaseBackend.procesarAccion(params);
  }
  return new Promise((resolve, reject) => {
    const cbName = 'cb_' + Date.now() + '_' + Math.random().toString(36).slice(2, 9);
    let settled = false;
    const script = document.createElement('script');

    const cleanup = () => {
      window[cbName] = function () { };
      setTimeout(() => { delete window[cbName]; }, 60000);
      if (script.parentNode) script.parentNode.removeChild(script);
    };

    const timeout = setTimeout(() => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(new Error('Timeout'));
    }, 20000);

    window[cbName] = function (data) {
      if (settled) return;
      settled = true;
      clearTimeout(timeout);
      cleanup();
      resolve(data);
    };

    const url = new URL(API_URL);
    url.searchParams.set('callback', cbName);
    url.searchParams.append('apiKey', 'TCONTROL_SECURE_2026_XYZ');

    // Inyectar credenciales de supervisor si existen
    const session = localStorage.getItem('SUPERVISOR_SESSION');
    if (session) {
      const data = JSON.parse(session);
      url.searchParams.set('empleadoId', data.id);
      url.searchParams.set('deviceToken', data.token);
    }

    params.apiKey = 'TCONTROL_SECURE_2026_XYZ';
    Object.entries(params).forEach(([k, v]) => {
      if (k === 'empleadoId' || k === 'deviceToken') return; // Evitar duplicar
      if (v !== undefined && v !== null) url.searchParams.set(k, String(v));
    });

    script.src = url.toString();
    script.onerror = () => {
      if (settled) return;
      settled = true;
      clearTimeout(timeout);
      cleanup();
      reject(new Error('Error de red'));
    };
    document.body.appendChild(script);
  });
}

// ============================================================
// ACTUALIZAR ALMUERZO
// ============================================================
async function actualizarAlmuerzo(empleadoId, nuevoValor, fecha) {
  mostrarLoader(true);
  try {
    const res = await jsonpRequest({ accion: 'actualizarAlmuerzoSupervisor', empleadoId: empleadoId, almuerzo: nuevoValor, fecha: fecha || hoy });
    mostrarLoader(false);
    if (res?.error) {
      mostrarToast(res.error, 'error');
      return false;
    }
    mostrarToast('Almuerzo actualizado', 'success');
    return true;
  } catch (e) {
    mostrarLoader(false);
    mostrarToast('Error al actualizar almuerzo', 'error');
    return false;
  }
}

async function cambiarEstadoAlmuerzo(id, estado, fecha) {
  let idx = empCache.findIndex(e => e.id === id);
  let estadoAnterior = null;
  let regAnterior = null;
  let targetFecha = fecha || hoy;

  if (idx !== -1) {
    if (!fecha || fecha === hoy) {
      estadoAnterior = empCache[idx].almuerzoHoy;
      empCache[idx].almuerzoHoy = estado;
    }
    let reg = empCache[idx].registros?.find(r => r.tipo === 'ENTRADA' && r.fecha === targetFecha);
    if (reg) {
      regAnterior = reg.almuerzo;
      reg.almuerzo = estado;
    }
  }

  // Redibujar la UI inmediatamente
  if (panelActual === 'detalle') mostrarDetalle(id);
  else {
    cargarAsistencia();
    cargarDashboard();
  }
  if (typeof cargarDirectorio === 'function') cargarDirectorio();
  if (typeof filtrarTablaReportes === 'function') filtrarTablaReportes();
  if (typeof filtrarReporteInteractivo === 'function') filtrarReporteInteractivo();

  // Enviar la petición en segundo plano
  try {
    const res = await seguirGuardado(jsonpRequest({
      accion: 'actualizarAlmuerzoSupervisor',
      empleadoId: id,
      almuerzo: estado,
      fecha: targetFecha
    }));
    if (res && !res.error) {
      mostrarToast('Almuerzo actualizado', 'success');
      // Limpiar caches de la app
      limpiarCachesLocales();
      // Silenciosamente recargar en background
      await cargarDatosCompletos(true, true);
    } else {
      mostrarToast(res?.error || 'Error al actualizar almuerzo', 'error');
      // Revertir
      if (idx !== -1) {
        if (!fecha || fecha === hoy) empCache[idx].almuerzoHoy = estadoAnterior;
        let reg = empCache[idx].registros?.find(r => r.tipo === 'ENTRADA' && r.fecha === targetFecha);
        if (reg) reg.almuerzo = regAnterior;
      }
      if (panelActual === 'detalle') mostrarDetalle(id);
      else {
        cargarAsistencia();
        cargarDashboard();
      }
      if (typeof cargarDirectorio === 'function') cargarDirectorio();
    }
  } catch (e) {
    mostrarToast('Error al actualizar almuerzo (sin conexión)', 'error');
    // Revertir
    if (idx !== -1) {
      if (!fecha || fecha === hoy) empCache[idx].almuerzoHoy = estadoAnterior;
      let reg = empCache[idx].registros?.find(r => r.tipo === 'ENTRADA' && r.fecha === targetFecha);
      if (reg) reg.almuerzo = regAnterior;
    }
    if (panelActual === 'detalle') mostrarDetalle(id);
    else {
      cargarAsistencia();
      cargarDashboard();
    }
    if (typeof cargarDirectorio === 'function') cargarDirectorio();
  }
}

// ============================================================
// DASHBOARD
// ============================================================
function cargarDashboard() {
  const empCache = personalDelGrupo();   // solo el grupo elegido (Empresa o Servicios externos)
  let hoy = getLocalHoyStr();
  let circ = 2 * Math.PI * 54;
  let dc = document.getElementById('donutCircle');
  if (dc) { dc.style.strokeDasharray = circ; dc.style.strokeDashoffset = circ; }

  const esFestivoHoy = esFeriadoODomingo(hoy) || (new Date(hoy + 'T12:00:00').getDay() === 6);
  const refEntradaHoy = esFestivoHoy ? 420 : HORA_ENTRADA_REF;

  let hoyP = 0, hoyA = 0, hoyT = 0, hoySalieron = 0;
  empCache.forEach(e => {
    let entr = (e.registros || []).find(r => r.fecha === hoy && r.tipo === 'ENTRADA');
    let sal = (e.registros || []).find(r => r.fecha === hoy && (r.tipo === 'SALIDA' || r.tipo === 'SALIDA_PASANTE' || r.tipo_salida === 'SALIDA_PASANTE' || r.razon_salida === 'salida_pasante'));
    const esPas = (typeof esEmpleadoPasante === 'function') && esEmpleadoPasante(e);
    if (entr) {
      hoyP++;
      let m = obtenerMinutos(entr.hora);
      if (!esFestivoHoy && window.ReglasJornada.atrasoNeto(e.id, hoy, m, refEntradaDe(e, hoy)) > 0 && !esPas) hoyT++;   // sábado, domingo y feriado: sin atraso
      if (sal) hoySalieron++;
    } else {
      hoyA++;
    }
  });
  let pctH = calcularPct(hoyP, empCache.length);
  if (dc) dc.style.strokeDashoffset = circ * (1 - pctH / 100);
  if ($('donutPorcentaje')) $('donutPorcentaje').textContent = pctH + '%';
  if ($('legendPresentes')) $('legendPresentes').textContent = hoyP;
  if ($('legendTardanzas')) $('legendTardanzas').textContent = hoyT;
  if ($('legendAusentes')) $('legendAusentes').textContent = hoyA;
  if ($('legendSalieron')) $('legendSalieron').textContent = hoySalieron;

  const hoy_ = getLocalHoyStr();
  let periodo = periodos[0];
  if (periodo && empCache.length) {
    // Solo días hábiles transcurridos (no futuros) para cálculos correctos
    let diasHabTodos = obtenerDiasHabiles(periodo.inicio, periodo.fin);
    let diasHab = diasHabTodos.filter(d => d <= hoy_);
    let totalPos = empCache.length * diasHab.length || 1;
    let asist = 0, tard = 0, almP = 0;
    empCache.forEach(e => {
      let entradas = (e.registros || []).filter(r => r.tipo === 'ENTRADA' && r.fecha >= periodo.inicio && r.fecha <= hoy_);
      let dias = new Set(entradas.map(r => r.fecha)).size;
      asist += dias;
      entradas.forEach(r => {
        let m = obtenerMinutos(r.hora);
        const esFestivoR = esFeriadoODomingo(r.fecha) || (new Date(r.fecha + 'T12:00:00').getDay() === 6);
        const refEntradaR = esFestivoR ? 420 : refEntradaDe(e, r.fecha);
        if (!esFestivoR && window.ReglasJornada.atrasoNeto(e.id, r.fecha, m, refEntradaR) > 0) tard++;
      });

      const resAlm = calcularAlmuerzosPeriodo(e, periodo.inicio, hoy_);
      almP += resAlm.almPlanta;
    });
    let aPct = calcularPct(asist, totalPos);
    let pPct = asist ? Math.round((1 - tard / asist) * 100) : 0;
    // Almuerzo: un solo pedido para los dos grupos → tasa y totales con todo el personal
    almP = 0;
    let asistAlm = 0;
    todoElPersonal().forEach(e => {
      asistAlm += new Set((e.registros || []).filter(r => r.tipo === 'ENTRADA' && r.fecha >= periodo.inicio && r.fecha <= hoy_).map(r => r.fecha)).size;
      almP += calcularAlmuerzosPeriodo(e, periodo.inicio, hoy_).almPlanta;
    });
    let almPct = asistAlm ? calcularPct(almP, asistAlm) : 0;
    window.marcarCifraConjunta('dashAlmPlanta');
    if ($('dashAsistencia')) $('dashAsistencia').textContent = aPct + '%';
    if ($('dashPuntualidad')) $('dashPuntualidad').textContent = pPct + '%';
    if ($('dashAlmPlanta')) $('dashAlmPlanta').textContent = almPct + '%';
    if ($('dashTotalEmpleados')) $('dashTotalEmpleados').textContent = empCache.length;
    if ($('tasaAlmuerzoPlanta')) $('tasaAlmuerzoPlanta').textContent = almPct + '%';

    // ==========================================
    // CÁLCULO DE KPIS ANALÍTICOS (DASHBOARD)
    // ==========================================
    const empAsistencia = empCache.filter(e => {
      const act = (e.estado === 'ACTIVO' || e.activo === 'SI' || e.activo === true || String(e.activo || '').toUpperCase() === 'SI');
      const soloAlm = (typeof esEmpleadoSoloAlmuerzo === 'function') ? esEmpleadoSoloAlmuerzo(e) : false;
      const excluido = (typeof esEmpleadoExcluidoAsistencia === 'function') ? esEmpleadoExcluidoAsistencia(e) : false;
      return act && !soloAlm && !excluido && e.tipoRegistro !== 'MASTER';
    });

    let asistEfectivas = 0;
    let vacEfectivas = 0;
    let diasExtras = 0;
    let totalEsperadas = 0;

    empAsistencia.forEach(e => {
      let primerRegFecha = '';
      (e.registros || []).forEach(r => {
        const f = (typeof normalizarFechaStr === 'function') ? normalizarFechaStr(r.fecha) : (r.fecha || '').split('T')[0];
        if (!f || f > hoy_) return;
        const t = (r.tipo || '').toUpperCase();
        const just = (r.justificado || '').toUpperCase();
        const razon = (r.razon_ausencia || r.razon_justificac || '').toUpperCase();
        // Solo registros de asistencia reales de la base (nunca vacaciones históricas de RRHH)
        const esVal = (t === 'ENTRADA' || t === 'CAMPO' || t === 'ENTRADA_CAMPO' || t === 'RETORNO_CAMPO' || t === 'SALIDA' || (just === 'SI' && t !== 'VACACIONES' && t !== 'VACACION' && !razon.includes('VACACI')));
        if (esVal) {
          if (!primerRegFecha || f < primerRegFecha) primerRegFecha = f;
        }
      });

      let evalIniEmp = periodo.inicio;
      const fInicioEmp = (typeof obtenerFechaInicioEfectivaEmpleado === 'function')
        ? obtenerFechaInicioEfectivaEmpleado(e, periodo.inicio)
        : (primerRegFecha || e.fecha_ingreso || periodo.inicio);
      if (fInicioEmp && fInicioEmp > periodo.inicio) {
        evalIniEmp = fInicioEmp;
      }
      let evalFinEmp = (periodo.fin < hoy_) ? periodo.fin : hoy_;

      let diasHabEmp = (evalIniEmp <= evalFinEmp) ? obtenerDiasHabiles(evalIniEmp, evalFinEmp) : [];
      totalEsperadas += diasHabEmp.length;

      let regsEnMes = (e.registros || []).filter(r => {
        const f = (typeof normalizarFechaStr === 'function') ? normalizarFechaStr(r.fecha) : (r.fecha || '').split('T')[0];
        return f && f >= evalIniEmp && f <= evalFinEmp;
      });
      let diasEfectivos = new Set();
      let diasVac = new Set();
      let diasExt = new Set();

      regsEnMes.forEach(r => {
        const f = (typeof normalizarFechaStr === 'function') ? normalizarFechaStr(r.fecha) : (r.fecha || '').split('T')[0];
        const t = (r.tipo || '').toUpperCase();
        const just = (r.justificado || '').toUpperCase();
        const razon = (r.razon_ausencia || r.razon_justificac || '').toUpperCase();
        const esHab = diasHabEmp.includes(f);
        if (t === 'VACACIONES' || t === 'VACACION' || razon.includes('VACACI')) {
          if (esHab) diasVac.add(f);
        } else if (t === 'ENTRADA' || t === 'CAMPO' || t === 'ENTRADA_CAMPO' || just === 'SI') {
          if (esHab) diasEfectivos.add(f);
          else diasExt.add(f);
        }
      });
      asistEfectivas += diasEfectivos.size;
      vacEfectivas += diasVac.size;
      diasExtras += diasExt.size;
    });

    if (totalEsperadas <= 0) totalEsperadas = 1;

    let kpiAsistenciaPct = totalEsperadas > 0 ? (((asistEfectivas + vacEfectivas) / totalEsperadas) * 100).toFixed(1) : '100.0';
    if (parseFloat(kpiAsistenciaPct) > 100) kpiAsistenciaPct = '100.0';

    if ($('kpiAsistenciaVal')) $('kpiAsistenciaVal').textContent = kpiAsistenciaPct + '%';
    if ($('kpiAsistenciaDetalle1')) $('kpiAsistenciaDetalle1').textContent = `${asistEfectivas}`;
    if ($('kpiAsistenciaDetalle2')) $('kpiAsistenciaDetalle2').textContent = `${totalEsperadas}`;
    if ($('kpiAsistenciaDetalleVacaciones')) $('kpiAsistenciaDetalleVacaciones').textContent = `${vacEfectivas}`;
    if ($('kpiAsistenciaDetalleExtras')) $('kpiAsistenciaDetalleExtras').textContent = `${diasExtras}`;
    if ($('kpiAsistenciaDetalleColabs')) $('kpiAsistenciaDetalleColabs').textContent = `${empAsistencia.length}`;

    let difTotal = totalEsperadas - (asistEfectivas + vacEfectivas);
    if ($('lblBtnDiferenciaTotal')) $('lblBtnDiferenciaTotal').textContent = difTotal > 0 ? difTotal : 0;

    const kpiAsistStatus = $('kpiAsistenciaStatus');
    const kpiAsistBorder = $('kpiAsistenciaBorder');
    if (kpiAsistStatus && kpiAsistBorder) {
      const pctVal = parseFloat(kpiAsistenciaPct);
      if (pctVal >= 95) {
        kpiAsistStatus.textContent = 'Excelente';
        kpiAsistStatus.style.color = 'var(--green)';
        kpiAsistStatus.style.background = 'rgba(16, 185, 129, 0.1)';
        kpiAsistBorder.style.background = 'var(--green)';
      } else if (pctVal >= 85) {
        kpiAsistStatus.textContent = 'Aceptable';
        kpiAsistStatus.style.color = 'var(--amber)';
        kpiAsistStatus.style.background = 'rgba(245, 158, 11, 0.1)';
        kpiAsistBorder.style.background = 'var(--amber)';
      } else {
        kpiAsistStatus.textContent = 'Crítico';
        kpiAsistStatus.style.color = 'var(--red)';
        kpiAsistStatus.style.background = 'rgba(239, 68, 68, 0.1)';
        kpiAsistBorder.style.background = 'var(--red)';
      }
    }

    // Vacaciones KPI Card - Cumplimiento de Goce Anual (Tomadas / Adjudicadas)
    const renderizarCardKpiVacaciones = () => {
      // Mismos totales que el desglose: activos, sin pasantes ni personas con menos de 1 año de servicio
      const resumen = resumenVacaciones();
      const adjudicadas = resumen.adjudicadas;
      const tomadas = resumen.tomadas;
      const restantes = resumen.restantes;
      window.kpiVacaciones = { adjudicadas, tomadas, restantes };
      window._kpiVacacionesCache = window.kpiVacaciones;
      const kpiVacPct = resumen.tasaGlobal;
      const promedioVacIndivPct = resumen.promedioIndiv;

      const formatDias = (n) => (n % 1 === 0 ? n : n.toFixed(1));

      if ($('kpiVacacionesVal')) $('kpiVacacionesVal').textContent = kpiVacPct + '%';
      if ($('kpiVacacionesDetalleTomadas')) $('kpiVacacionesDetalleTomadas').textContent = `${formatDias(tomadas)} d`;
      if ($('kpiVacacionesDetalle1')) $('kpiVacacionesDetalle1').textContent = `${formatDias(restantes)} d`;
      if ($('kpiVacacionesDetalle2')) $('kpiVacacionesDetalle2').textContent = `${formatDias(adjudicadas)} d`;
      if ($('kpiVacacionesDetallePromedio')) $('kpiVacacionesDetallePromedio').textContent = `${promedioVacIndivPct}%`;

      const kpiVacStatus = $('kpiVacacionesStatus');
      const kpiVacBorder = $('kpiVacacionesBorder');
      if (kpiVacStatus && kpiVacBorder) {
        const pct = parseFloat(kpiVacPct);
        if (pct >= 85) {
          kpiVacStatus.innerHTML = '<i class="fas fa-check-circle"></i> Meta Cumplida';
          kpiVacStatus.style.color = 'var(--green)';
          kpiVacStatus.style.background = 'rgba(16, 185, 129, 0.1)';
          kpiVacBorder.style.background = 'var(--green)';
        } else if (pct >= 50) {
          kpiVacStatus.innerHTML = '<i class="fas fa-hourglass-half"></i> En Progreso';
          kpiVacStatus.style.color = 'var(--amber)';
          kpiVacStatus.style.background = 'rgba(245, 158, 11, 0.1)';
          kpiVacBorder.style.background = 'var(--amber)';
        } else {
          kpiVacStatus.innerHTML = '<i class="fas fa-exclamation-triangle"></i> Bajo Goce';
          kpiVacStatus.style.color = '#0284c7';
          kpiVacStatus.style.background = 'rgba(2, 132, 199, 0.1)';
          kpiVacBorder.style.background = '#0284c7';
        }
      }
    };

    if (window.kpiVacacionesIndividual && Object.keys(window.kpiVacacionesIndividual).length > 0) {
      renderizarCardKpiVacaciones();
    } else {
      // Intentar cargar de localStorage de inmediato
      try {
        const storedVac = localStorage.getItem('tcontrol_vacaciones_cache_v3');
        if (storedVac) {
          const parsedVac = JSON.parse(storedVac);
          if (parsedVac && parsedVac.kpiVacacionesIndividual && Object.keys(parsedVac.kpiVacacionesIndividual).length > 0) {
            window.kpiVacacionesIndividual = parsedVac.kpiVacacionesIndividual;
            if (parsedVac.kpiVacaciones) {
              window.kpiVacaciones = parsedVac.kpiVacaciones;
              window._kpiVacacionesCache = parsedVac.kpiVacaciones;
            }
            renderizarCardKpiVacaciones();
          }
        }
      } catch (eC) {}

      const reqVac = (window.FirebaseBackend && typeof window.FirebaseBackend.ejecutar === 'function')
        ? window.FirebaseBackend.ejecutar('obtenerVacacionesEmpleado')
        : jsonpRequest({ accion: 'obtenerVacacionesEmpleado' });

      reqVac.then(vacRes => {
        if (vacRes && vacRes.ok) {
          const rawIndiv = vacRes.kpiVacacionesIndividual || {};
          const limpio = {};
          let sumA = 0, sumT = 0, sumR = 0;
          for (const [k, v] of Object.entries(rawIndiv)) {
            const kl = String(k).toLowerCase().trim();
            if (!k || kl.includes('sumatoria') || kl.includes('total') || kl.includes('promedio') || kl.includes('resumen')) continue;
            const a = parseFloat(v.adjudicadas) || 0;
            const t = parseFloat(v.tomadas) || 0;
            const r = parseFloat(v.restantes) || 0;
            limpio[k] = { ...v, adjudicadas: a, tomadas: t, restantes: r };
            sumA += a;
            sumT += t;
            sumR += r;
          }
          window.kpiVacacionesIndividual = limpio;
          const globalVac = vacRes.kpiVacaciones || {};
          window.kpiVacaciones = {
            adjudicadas: sumA > 0 ? sumA : (parseFloat(globalVac.adjudicadas) || 0),
            tomadas: sumT > 0 ? sumT : (parseFloat(globalVac.tomadas) || 0),
            restantes: sumR !== 0 ? sumR : (parseFloat(globalVac.restantes) || 0)
          };
          window._kpiVacacionesCache = window.kpiVacaciones;
          // Si la respuesta salió de la caché, no se reescribe: renovaría lastSync y la caché nunca vencería
          if (!vacRes.desdeCache) {
            try {
              localStorage.setItem('tcontrol_vacaciones_cache_v3', JSON.stringify({
                vacaciones: vacRes.vacaciones || [],
                kpiVacaciones: window.kpiVacaciones,
                kpiVacacionesIndividual: limpio,
                formato: Object.values(rawIndiv).some(v => v && v.fechaIngreso !== undefined) ? 4 : (Object.values(rawIndiv).some(v => v && v.anioAnterior !== undefined) ? 3 : 1),
                lastSync: new Date().toISOString()
              }));
            } catch(e) {}
          }
          renderizarCardKpiVacaciones();
          if (typeof window.renderDetailedKPIs === 'function') {
            window.renderDetailedKPIs();
          }
        }
      }).catch(e => console.warn('Precarga vacaciones:', e));
    }

    let puntMap = {}, tardMap = {}, sinSalidaMap = {}, puntMapBackup = {};
    empCache.forEach(e => {
      const esPasanteEmp = (typeof esEmpleadoPasante === 'function') && esEmpleadoPasante(e);
      let entradas = (e.registros || []).filter(r => r.tipo === 'ENTRADA' && r.fecha >= periodo.inicio && r.fecha <= hoy_);
      let salidas = (e.registros || []).filter(r => (r.tipo === 'SALIDA' || r.tipo === 'SALIDA_PASANTE' || r.tipo_salida === 'SALIDA_PASANTE' || r.razon_salida === 'salida_pasante') && r.fecha >= periodo.inicio && r.fecha <= hoy_);

      let entradasPorDia = {};
      entradas.forEach(r => {
        if (!entradasPorDia[r.fecha]) entradasPorDia[r.fecha] = [];
        entradasPorDia[r.fecha].push(r);
      });

      let tardE = 0, nE = 0, faltasS = 0, minutosTardE = 0;
      let detallesTardanzas = [];
      let detallesFaltasSalida = [];

      Object.keys(entradasPorDia).forEach(fecha => {
        let regs = entradasPorDia[fecha];
        regs.sort((a, b) => obtenerMinutos(a.hora) - obtenerMinutos(b.hora));
        let firstE = regs[0];

        let m = obtenerMinutos(firstE.hora);
        if (m !== null) {
          nE++;
          const esFestivoF = esFeriadoODomingo(fecha) || new Date(fecha + 'T12:00:00').getDay() === 6;
          const refEntF = refEntradaDe(e, fecha);
          const netoF = window.ReglasJornada.atrasoNeto(e.id, fecha, m, refEntF);
          if (netoF > 0 && !esPasanteEmp && !esFestivoF) {
            tardE++;
            let diffMin = netoF;
            minutosTardE += diffMin;
            let fechaLegible = `${fecha.slice(8, 10)}/${fecha.slice(5, 7)}`;
            detallesTardanzas.push(`${fechaLegible} (${firstE.hora.slice(0, 5)})`);
          }
        }

        if (fecha !== hoy_) {
          let tieneSalida = salidas.some(s => s.fecha === fecha);
          let regsFecha = (e.registros || []).filter(r => (typeof normalizarFechaStr === 'function' ? normalizarFechaStr(r.fecha) : r.fecha) === fecha);
          let esCampoOJornadaJustificada = regsFecha.some(r => {
            const t = String(r.tipo || r.tipo_salida || '').toUpperCase();
            const m = String(r.modo || r.modo_trabajo || '').toUpperCase();
            const raz = String(r.razon_ausencia || r.razon_permiso || r.razon_justificac || r.razon_salida || r.observacion || '').toUpperCase();
            const est = String(r.estado || '').toUpperCase();
            return t.includes('CAMPO') || m.includes('CAMPO') || raz.includes('CAMPO') || est.includes('CAMPO') || r.justificado === 'SI' || r.justificada === 'SI' || t.includes('JUSTIFIC');
          });
          if (!tieneSalida && !esCampoOJornadaJustificada) {
            faltasS++;
            let fechaLegible = `${fecha.slice(8, 10)}/${fecha.slice(5, 7)}`;
            detallesFaltasSalida.push(fechaLegible);
          }
        }
      });

      if (!esPasanteEmp) {
        if (nE >= 3) {
          puntMap[e.id] = { nombre: e.nombre, area: e.area, p: Math.round((1 - tardE / nE) * 100), id: e.id, asist: nE, tardanzas: tardE, minutosTard: minutosTardE, fechas: detallesTardanzas };
        } else if (nE > 0) {
          puntMapBackup[e.id] = { nombre: e.nombre, area: e.area, p: Math.round((1 - tardE / nE) * 100), id: e.id, asist: nE, tardanzas: tardE, minutosTard: minutosTardE, fechas: detallesTardanzas };
        }
        if (tardE > 0) tardMap[e.id] = { nombre: e.nombre, area: e.area, tardanzas: tardE, id: e.id, asist: nE, minutosTard: minutosTardE, fechas: detallesTardanzas };
      }
      if (faltasS > 0) sinSalidaMap[e.id] = { nombre: e.nombre, area: e.area, faltasSalida: faltasS, id: e.id, totalEntradas: nE, fechas: detallesFaltasSalida };
    });

    let sourcePunt = Object.keys(puntMap).length > 0 ? puntMap : puntMapBackup;
    let topP = Object.values(sourcePunt).sort((a, b) => {
      if (b.p !== a.p) return b.p - a.p;
      if (b.minutosTard !== a.minutosTard) return a.minutosTard - b.minutosTard; // Tie-breaker 1: menos minutos de atraso primero
      return b.asist - a.asist; // Tie-breaker 2: más días de asistencia
    }).slice(0, 10);
    if ($('topPuntuales')) $('topPuntuales').innerHTML = topP.length ? topP.map((e, i) => {
      let datesTooltip = e.fechas && e.fechas.length ? `title="Tardanzas: ${e.fechas.join(', ')} (Total: ${e.minutosTard} min)"` : `title="100% Puntual"`;
      return `<div class="ranking-item" onclick="mostrarDetalle('${e.id}')" ${datesTooltip} style="cursor:pointer;"><div class="ranking-position ${i === 0 ? 'top' : ''}">${i + 1}</div><div class="ranking-info"><div class="ranking-name">${escapeHtml(e.nombre)}</div><div class="ranking-area">${escapeHtml(e.area || 'Sin área')}</div></div><div class="ranking-value" style="display:flex; flex-direction:column; align-items:flex-end"><span style="font-size:11px;color:var(--g400);font-weight:600;margin-bottom:-2px">${e.asist - e.tardanzas} de ${e.asist} punt.</span><span>${e.p}%</span></div></div>`;
    }).join('') : '<div class="empty-state">Sin datos</div>';

    let topTard = Object.values(tardMap).sort((a, b) => {
      if (b.tardanzas !== a.tardanzas) return b.tardanzas - a.tardanzas;
      return b.minutosTard - a.minutosTard; // Tie-breaker: más minutos de retraso acumulados primero
    }).slice(0, 10);
    if ($('topTardanzasRanking')) $('topTardanzasRanking').innerHTML = topTard.length ? topTard.map((e, i) => {
      let datesTooltip = e.fechas && e.fechas.length ? `title="Tardanzas: ${e.fechas.join(', ')}"` : '';
      return `<div class="ranking-item" onclick="mostrarDetalle('${e.id}')" ${datesTooltip} style="cursor:pointer;"><div class="ranking-position ${i === 0 ? 'top' : ''}">${i + 1}</div><div class="ranking-info"><div class="ranking-name">${escapeHtml(e.nombre)}</div><div class="ranking-area">${escapeHtml(e.area || 'Sin área')}</div></div><div class="ranking-value" style="display:flex; flex-direction:column; align-items:flex-end"><span style="font-size:11px;color:var(--g400);font-weight:600;margin-bottom:-2px">${e.tardanzas} de ${e.asist} asis.</span><span style="color:var(--red); font-weight:bold;">${e.tardanzas} tard. (${e.minutosTard}m)</span></div></div>`;
    }).join('') : '<div class="empty-state">Sin tardanzas</div>';

    let sinSList = Object.values(sinSalidaMap).sort((a, b) => {
      if (b.faltasSalida !== a.faltasSalida) return b.faltasSalida - a.faltasSalida;
      return b.totalEntradas - a.totalEntradas; // Tie-breaker: más entradas
    }).slice(0, 10);
    if ($('sinSalidaRanking')) {
      $('sinSalidaRanking').innerHTML = sinSList.length ? sinSList.map((e, i) => {
        let datesTooltip = e.fechas && e.fechas.length ? `title="Fechas sin salida: ${e.fechas.join(', ')}"` : '';
        return `<div class="ranking-item" onclick="mostrarDetalle('${e.id}')" ${datesTooltip} style="cursor:pointer;"><div class="ranking-position ${i === 0 ? 'top' : ''}">${i + 1}</div><div class="ranking-info"><div class="ranking-name">${escapeHtml(e.nombre)}</div><div class="ranking-area">${escapeHtml(e.area || 'Sin área')}</div></div><div class="ranking-value" style="color:var(--purple);font-weight:700;display:flex; flex-direction:column; align-items:flex-end"><span style="font-size:11px;color:var(--purple-lt);font-weight:600;margin-bottom:-2px">${e.faltasSalida} de ${e.totalEntradas || '?'} entr.</span><span>${e.faltasSalida} sin salida</span></div></div>`;
      }).join('') : '<div class="empty-state">Todos han registrado su salida</div>';
    }

    // Calcular e imprimir Faltas y Ausencias del Período
    let listadoFaltas = [];
    empCache.forEach(e => {
      let entradas = (e.registros || []).filter(r => r.tipo === 'ENTRADA' && r.fecha >= periodo.inicio && r.fecha <= hoy_);
      let fechasAsistidas = new Set(entradas.map(r => normalizarFechaStr(r.fecha)).filter(f => f));

      let fechasFaltas = [];
      diasHab.forEach(fecha => {
        if (!fechasAsistidas.has(fecha)) {
          fechasFaltas.push(fecha);
        }
      });

      if (fechasFaltas.length > 0) {
        listadoFaltas.push({
          id: e.id,
          nombre: e.nombre,
          area: e.area,
          fechas: fechasFaltas.sort((a, b) => b.localeCompare(a))
        });
      }
    });

    let htmlFaltas = listadoFaltas.sort((a, b) => b.fechas.length - a.fechas.length).map((e, i) => {
      let datesChips = e.fechas.slice(0, 4).map(f => `<span class="absence-chip">${f.slice(8, 10)}/${f.slice(5, 7)}</span>`).join(' ');
      if (e.fechas.length > 4) {
        datesChips += ` <span class="absence-chip-more">+${e.fechas.length - 4} más</span>`;
      }
      let datesTextAll = e.fechas.map(f => `${f.slice(8, 10)}/${f.slice(5, 7)}`).join(', ');
      return `<div class="ranking-item" onclick="mostrarDetalle('${e.id}')" style="cursor:pointer; display:flex; align-items:center; gap:12px; padding:6px 0; border-bottom:1px solid var(--g100);">
            <div class="ranking-position ${i === 0 ? 'top' : ''}">${i + 1}</div>
            <div class="ranking-info" style="flex:1;">
              <div class="ranking-name" style="font-weight:600; font-size:12px;">${escapeHtml(e.nombre)}</div>
              <div style="display:flex; align-items:center; gap:8px; margin-top:2px;">
                <span class="ranking-area" style="font-size:11px; color:var(--g500);">${escapeHtml(e.area || 'Sin área')}</span>
              </div>
              <div style="display:flex; gap:4px; flex-wrap:wrap; margin-top:4px;" title="Fechas: ${datesTextAll}">
                ${datesChips}
              </div>
            </div>
            <div class="ranking-value" style="display:flex; flex-direction:column; align-items:flex-end; justify-content:center;">
              <span style="font-size:12px; font-weight:700; color:var(--red); background:var(--red-lt); padding:3px 8px; border-radius:6px; display:flex; align-items:center; gap:4px;">
                <i class="fas fa-exclamation-circle"></i> ${e.fechas.length}
              </span>
            </div>
          </div>`;
    }).join('');

    if ($('ausenciasRanking')) {
      $('ausenciasRanking').innerHTML = htmlFaltas || '<div class="empty-state">Sin faltas en el período</div>';
    }

    let sumDiaria = 0, diasExc = 0;
    let cntDia = {};
    empCache.forEach(e => {
      (e.registros || []).filter(r => r.tipo === 'ENTRADA' && r.fecha >= periodo.inicio && r.fecha <= hoy_)
        .forEach(r => { cntDia[r.fecha] = (cntDia[r.fecha] || 0) + 1; });
    });
    diasHab.forEach(d => {
      let c = cntDia[d] || 0;
      sumDiaria += c;
      if (calcularPct(c, empCache.length) >= 90) diasExc++;
    });
    let promDia = diasHab.length ? Math.round(sumDiaria / diasHab.length) : 0;
    if ($('promedioDiario')) $('promedioDiario').textContent = promDia;
    if ($('diasExcelente')) $('diasExcelente').textContent = diasExc;

    // Horas extra del período con las reglas vigentes (45/120 min al 50 %, fin de semana al 100 %,
    // automáticas solo para TALLER y BODEGA): misma lógica que el detalle y los reportes
    let extraTotal = 0;
    empCache.forEach(e => {
      const porFecha = {};
      (e.registros || []).filter(r => r.fecha >= periodo.inicio && r.fecha <= hoy_).forEach(r => {
        (porFecha[r.fecha] = porFecha[r.fecha] || []).push(r);
      });
      Object.keys(porFecha).forEach(f => {
        const x = calcularExtrasDia(e, f, porFecha[f]);
        extraTotal += x.h50 + x.hC50 + x.h100 + x.hC100;
      });
    });
    if ($('horasExtraTotal')) $('horasExtraTotal').textContent = formatearMinutos(extraTotal);

    // ------------------------------------------------------------
    // CÁLCULO DE JUSTIFICACIONES PENDIENTES EN EL PERÍODO
    // ------------------------------------------------------------
    let justificacionesPendientes = [];
    let totalMinutosJustificarPeriodo = 0;

    // Generar la lista de fechas del período actual excluyendo el día de hoy
    let todasLasFechas = [];
    let currDate = new Date(periodo.inicio + 'T00:00:00');
    let endDate = new Date(hoy_ + 'T00:00:00');
    while (currDate < endDate) {
      todasLasFechas.push(currDate.toISOString().split('T')[0]);
      currDate.setDate(currDate.getDate() + 1);
    }

    empCache.forEach(e => {
      todasLasFechas.forEach(fecha => {
        const regsDia = (e.registros || []).filter(r => r.fecha === fecha);
        const esFestivo = esFeriadoODomingo(fecha) || (new Date(fecha + 'T12:00:00').getDay() === 6);

        // Si ya está justificado o es un día festivo sin asistencia, ignorar
        if (regsDia.some(r => r.justificado === 'SI')) return;

        let minsFaltantes = 0;
        let razon = "";

        if (regsDia.length === 0) {
          if (!esFestivo && diasHab.includes(fecha)) {
            minsFaltantes = 480;
            razon = "Inasistencia";
          }
        } else {
          let sortedRegs = [...regsDia].sort((a, b) => {
            if (a.timestamp && b.timestamp) return (window.compararRegistros ? window.compararRegistros(a, b) : String(a.timestamp).localeCompare(String(b.timestamp)));
            return String(a.hora || '').localeCompare(String(b.hora || ''));
          });

          let periodosDia = [];
          let entradaPendiente = null;
          let ultimoSalidaMins = null;
          let ultimoSalidaReg = null;

          // Calcular gaps intermedios
          let dayMedico = 0;
          let dayPersonal = 0;
          let dayJustificar = 0;

          let processedLunchGap = false;
          sortedRegs.forEach(r => {
            const tipo = String(r.tipo || '').toUpperCase();
            if (tipo === 'ENTRADA' || tipo === 'RETORNO_CAMPO') {
              let mE = obtenerMinutos(r.hora);
              if (ultimoSalidaMins !== null && mE > ultimoSalidaMins) {
                let gap = mE - ultimoSalidaMins;
                if (!processedLunchGap && ultimoSalidaMins >= 690 && ultimoSalidaMins <= 870) {
                  let lunchMins = Math.min(45, gap);
                  gap -= lunchMins;
                  processedLunchGap = true;
                }
                if (gap > 0) {
                  let clasif = clasificarGap(ultimoSalidaReg, gap);
                  if (clasif.tipo === 'medico') dayMedico += gap;
                  else if (clasif.tipo === 'personal') dayPersonal += gap;
                  else dayJustificar += gap;
                }
              }
              entradaPendiente = r;
            } else if (tipo === 'SALIDA' || tipo === 'SALIDA_CAMPO') {
              if (entradaPendiente) {
                periodosDia.push({ entrada: entradaPendiente, salida: r });
                ultimoSalidaMins = obtenerMinutos(r.hora);
                ultimoSalidaReg = r;
                entradaPendiente = null;
              } else {
                periodosDia.push({ entrada: null, salida: r });
              }
            }
          });
          if (entradaPendiente) periodosDia.push({ entrada: entradaPendiente, salida: null });

          let minutosTrabajadosHoy = 0;
          ultimoSalidaMins = null;
          ultimoSalidaReg = null;

          periodosDia.forEach(p => {
            if (!p.entrada || !p.salida) return;
            let mE = obtenerMinutos(p.entrada.hora || p.entrada.timestamp);
            let mS = obtenerMinutos(p.salida.hora || p.salida.timestamp);
            if (mE === null || mS === null || mS <= mE) return;
            minutosTrabajadosHoy += (mS - mE);
          });

          let netWorked = minutosTrabajadosHoy;
          { const dsc = descansoDia(fecha, periodosDia, e.id, esFestivo, undefined, netWorked > 240 ? ALMUERZO_MIN : 0); if (dsc !== null) netWorked -= dsc; else if (netWorked > 240) netWorked -= ALMUERZO_MIN; }

          let expectedNet = esFestivo ? 0 : 480;
          let missingMinutes = Math.max(0, expectedNet - netWorked);
          let totalPermisosHoy = dayPersonal + dayMedico + dayJustificar;
          let unaccountedMissing = Math.max(0, missingMinutes - totalPermisosHoy);
          const penalSinSalida = esFestivo ? 0 : window.ReglasJornada.penalSinSalidaDe(fecha) * contarRegistrosInconclusos(periodosDia);

          minsFaltantes = dayJustificar + unaccountedMissing + penalSinSalida;

          // Determinar la razón
          if (minsFaltantes > 0) {
            let tieneEntradaSinSalida = periodosDia.some(p => p.entrada && !p.salida);
            if (tieneEntradaSinSalida) {
              razon = "Salida Faltante";
            } else if (penalSinSalida > 0 && unaccountedMissing === 0 && dayJustificar === 0) {
              razon = "Salida no registrada";
            } else if (dayJustificar > 0 && unaccountedMissing === 0) {
              razon = "Salida Intermedia";
            } else if (unaccountedMissing > 0 && dayJustificar === 0) {
              razon = "Jornada Incompleta";
            } else {
              razon = "Jornada Incompleta / Gaps";
            }
          }
        }

        if (minsFaltantes > 0 || razon) {
          totalMinutosJustificarPeriodo += minsFaltantes;
          justificacionesPendientes.push({
            empId: e.id,
            nombre: e.nombre,
            area: e.area,
            fecha: fecha,
            tiempoMins: minsFaltantes,
            razon: razon
          });
        }
      });
    });

    if ($('justificacionesRanking')) {
      $('justificacionesRanking').innerHTML = justificacionesPendientes.length ? justificacionesPendientes.map((item, i) => {
        let labelTiempo = minutosAHHMMSS(item.tiempoMins);
        let fechaLegible = `${item.fecha.slice(8, 10)}/` + `${item.fecha.slice(5, 7)}`;
        return `<div class="ranking-item">
              <div class="ranking-position">${i + 1}</div>
              <div class="ranking-info" style="flex:1;">
                <div class="ranking-name" onclick="mostrarDetalle('${item.empId}')" style="cursor:pointer; text-decoration:underline;">${escapeHtml(item.nombre)}</div>
                <div class="ranking-area" style="font-size:11px;">${escapeHtml(item.area || 'Sin área')} • <span class="pill" style="font-size: 11px; padding: 1px 6px; background:#fee2e2; color:#991b1b; font-weight:700;">${item.razon}</span></div>
              </div>
              <div style="display:flex; flex-direction:column; align-items:flex-end; gap:4px;">
                <div style="font-size:11px; color:var(--g400); font-weight:600;">${fechaLegible}</div>
                <div style="font-weight:700; color:var(--red); font-size:13px; display:flex; align-items:center; gap:6px;">
                  <span>${labelTiempo}</span>
                  <button class="btn-primary" style="padding:4px 8px; font-size:11px; border-radius:4px; font-weight:600;" onclick="window.mostrarModalJustificar(${jsAttr(item.empId)}, ${jsAttr(item.nombre)}, ${jsAttr(item.fecha)}, ${jsAttr(labelTiempo)}, ${jsAttr(item.razon)})">Justificar</button>
                </div>
              </div>
            </div>`;
      }).join('') : '<div class="empty-state">No hay justificaciones pendientes</div>';
    }
    if ($('justificacionesTotalTime')) {
      $('justificacionesTotalTime').textContent = minutosAHHMMSS(totalMinutosJustificarPeriodo);
    }

    // Subtítulo de almuerzo de planta con extras (excluyendo refrigerios)
    let extrasPeriodo = window.obtenerAlmuerzosExtraConsolidados(periodo.inicio, hoy_);
    let totalExtrasPeriodo = extrasPeriodo.reduce((acc, ae) => acc + (parseInt(ae.cantidad, 10) || 1), 0);
    let totalLunchesPeriodo = almP + totalExtrasPeriodo;
    if ($('dashAlmPlantaSub')) {
      $('dashAlmPlantaSub').innerHTML = `<span style="font-weight:600; color:var(--blue)">${almP}</span> emp. + <span style="font-weight:600; color:var(--indigo)">${totalExtrasPeriodo}</span> ext. = <strong>${totalLunchesPeriodo}</strong> total`;
    }

    cargarResumenMensual();
    cargarAnalisisTardanzas();
    if (typeof window.renderDetailedKPIs === 'function') {
      window.renderDetailedKPIs();
    }
  }
}

function cargarResumenMensual() {
  cargarReportes();
  if (typeof actualizarReporteInteractivo === 'function') {
    actualizarReporteInteractivo();
  }
}

function filtrarResumenMensual() {
  let q = ($('searchResumenMensual')?.value || '').toLowerCase();
  let data = (window._resumenMensualData || []).filter(e => !q || e.nombre.toLowerCase().includes(q) || (e.area || '').toLowerCase().includes(q));
  if (!data.length) {
    $('tablaResumenMensual').innerHTML = (typeof tcEsq === 'function' ? tcEsq('tabla', 6) : '<div class="empty-state"><i class="fas fa-spinner fa-spin"></i><p>Cargando datos...</p></div>');
    return;
  }
  let html = `<table class="employee-table table-compact"><thead><tr><th>Empleado</th><th>Área</th><th>Asistencias</th><th>Faltas</th><th>Tardanzas</th><th>Alm. Planta</th><th>Alm. Fuera</th><th>Puntualidad</th></tr></thead><tbody>`;
  html += data.sort((a, b) => b.asist - a.asist).map(e => {
    let pc = e.punt >= 90 ? 'ok' : e.punt >= 70 ? 'late' : 'miss';
    return `<tr onclick="mostrarDetalle('${e.id}')"><td><div class="employee-cell">${photoCell(e)}<strong>${escapeHtml(e.nombre)}</strong></div></div></td><td>${escapeHtml(e.area || '—')}</div></td><td><span class="pill ok">${e.asist}</span></td><td><span class="pill ${e.faltas ? 'miss' : 'ok'}">${e.faltas}</span></td><td><span class="pill ${e.tards ? 'late' : 'ok'}">${e.tards}</span></div></td><td><span class="pill late">${e.almP}</span></div></td><td><span class="pill" style="background:#dbeafe">${e.almF}</span></div></td><td><span class="pill ${pc}">${e.punt}%</span></div></tr>`;
  }).join('');

  // Calcular almuerzos extra del período para agregar fila final si es > 0
  const rangoInfo = (typeof window.obtenerRangoFechasReportes === 'function')
    ? window.obtenerRangoFechasReportes()
    : null;
  let idx = parseInt($('periodoMensual')?.value || 0);
  let periodoSel = rangoInfo?.periodo || periodos[idx];
  if (periodoSel) {
    const R_INI = rangoInfo ? rangoInfo.R_INI : periodoSel.inicio;
    const R_FIN = rangoInfo ? rangoInfo.R_FIN : periodoSel.fin;

    let extrasPeriodo = window.obtenerAlmuerzosExtraConsolidados(R_INI, R_FIN);
    let totalAlmExt = extrasPeriodo.reduce((acc, ae) => acc + (parseInt(ae.cantidad, 10) || 1), 0);

    if (totalAlmExt > 0) {
      let rowHtml = `<tr style="background-color:rgba(99,102,241,0.05); font-style:italic;">
            <td>
              <div class="employee-cell">
                <div class="employee-photo-placeholder" style="background:var(--indigo-lt); color:var(--indigo); display:flex; align-items:center; justify-content:center;"><i class="fas fa-utensils"></i></div>
                <strong>Almuerzos Extras (Formulario)</strong>
              </div>
            </td>
            <td>Varios</td>
            <td style="text-align:center">—</td>
            <td style="text-align:center">—</td>
            <td style="text-align:center">—</td>
            <td style="text-align:center"><span class="pill late" style="font-size:11px;padding:2px 7px;font-weight:bold;">${totalAlmExt}</span></td>
            <td style="text-align:center">—</td>
            <td style="text-align:center">—</td>
          </tr>`;
      html += rowHtml;
    }
  }

  let sumAsist = data.reduce((acc, e) => acc + (parseInt(e.asist) || 0), 0);
  let sumFaltas = data.reduce((acc, e) => acc + (parseInt(e.faltas) || 0), 0);
  let sumTards = data.reduce((acc, e) => acc + (parseInt(e.tards) || 0), 0);
  let sumAlmP = data.reduce((acc, e) => acc + (parseInt(e.almP) || 0), 0);
  let sumAlmF = data.reduce((acc, e) => acc + (parseInt(e.almF) || 0), 0);
  let avgPunt = data.length ? Math.round(data.reduce((acc, e) => acc + (parseFloat(e.punt) || 0), 0) / data.length) : 0;
  let totalAlmPFinal = sumAlmP + (typeof totalAlmExt !== 'undefined' ? totalAlmExt : 0);

  html += `<tr style="background:#f1f5f9; font-weight:bold; border-top:2px solid var(--g300); position:sticky; bottom:0; z-index:10;">
        <td><strong>TOTALES (${data.length})</strong></td>
        <td>—</td>
        <td>${sumAsist}</td>
        <td>${sumFaltas}</td>
        <td>${sumTards}</td>
        <td>${totalAlmPFinal}</td>
        <td>${sumAlmF}</td>
        <td>${avgPunt}% (Prom.)</td>
      </tr>`;

  html += `</tbody></table>`;
  $('tablaResumenMensual').innerHTML = html;
}

function cargarAnalisisTardanzas() {
  const empCache = personalDelGrupo();   // solo el grupo elegido (Empresa o Servicios externos)
  if (!$('tarTotal')) return;
  let periodo = periodos[parseInt($('periodoTardanzas')?.value || 0)];
  if (!periodo || !empCache.length) return;
  let stats = empCache.map(e => {
    let entradas = (e.registros || []).filter(r => r.tipo === 'ENTRADA' && r.fecha >= periodo.inicio && r.fecha <= periodo.fin);
    let salidas = (e.registros || []).filter(r => r.tipo === 'SALIDA' && r.fecha >= periodo.inicio && r.fecha <= periodo.fin);
    let t = 0, m = 0, x = 0, sE = 0, nE = 0;
    entradas.forEach(r => {
      let mins = obtenerMinutos(r.hora);
      if (mins === null) return;
      sE += mins; nE++;
      const esFestivoR = esFeriadoODomingo(r.fecha) || (new Date(r.fecha + 'T12:00:00').getDay() === 6);
      const refEnt = esFestivoR ? 420 : refEntradaDe(e, r.fecha);
      const neto = esFestivoR ? 0 : window.ReglasJornada.atrasoNeto(e.id, r.fecha, mins, refEnt);
      if (neto > 0) { t++; m += neto; }
    });
    salidas.forEach(r => {
      let mins = obtenerMinutos(r.hora);
      if (mins === null) return;
      const esFestivoR = esFeriadoODomingo(r.fecha) || (new Date(r.fecha + 'T12:00:00').getDay() === 6);
      const refSal = esFestivoR ? JORNADA_FIN_SEMANA.salida : refSalidaDe(e, r.fecha);
      if (mins - refSal > 1) x++;
    });
    return { ...e, tardanzas: t, minP: m, extra: x, promE: nE ? Math.round(sE / nE) : null, nE, id: e.id };
  });
  let totT = stats.reduce((s, r) => s + r.tardanzas, 0);
  let totM = stats.reduce((s, r) => s + r.minP, 0);
  let totX = stats.reduce((s, r) => s + r.extra, 0);
  if ($('tarTotal')) $('tarTotal').textContent = totT;
  if ($('tarMinutos')) $('tarMinutos').textContent = formatearMinutos(totM);
  if ($('tarExtra')) $('tarExtra').textContent = totX;
  if ($('tarPuntuales')) $('tarPuntuales').textContent = punt;
  let rank = stats.filter(r => r.tardanzas > 0).sort((a, b) => b.tardanzas - a.tardanzas);
  let maxT = rank[0]?.tardanzas || 1;
  $('rankingTardanzas').innerHTML = rank.length ? rank.slice(0, 10).map(r => `<div class="hbar-row" onclick="mostrarDetalle('${r.id}')"><div class="hbar-label" title="${escapeHtml(r.nombre)}">${escapeHtml(r.nombre.split(' ')[0])}</div><div class="hbar-track"><div class="hbar-fill" style="width:${calcularPct(r.tardanzas, maxT)}%;background:var(--amber);"></div></div><div class="hbar-number">${r.tardanzas} tard.</div></div>`).join('') : '<div class="empty-state">Sin tardanzas</div>';
}

// ============================================================
// HELPER: OBTENER FECHAS PENDIENTES DE REGULARIZAR POR EMPLEADO
// Evalúa días laborables ordinarios anteriores a hoy (excluyendo jornada en curso)
window.obtenerFechasPendientesRegularizarEmpleado = function (emp, customInicio = null, customFin = null) {
  if (!emp || emp.isVisitante || (emp.cargo || '').toUpperCase() === 'SIN ASISTENCIA') return [];

  const hoyStrLocal = getLocalHoyStr();
  let inicio = customInicio;
  let fin = customFin;
  if (!inicio || !fin) {
    if (!periodos || !periodos.length) {
      periodos = (typeof generarPeriodos === 'function') ? generarPeriodos() : [];
    }
    const pActual = (periodos && periodos[0]) ? periodos[0] : (typeof generarPeriodos === 'function' ? generarPeriodos()[0] : null);
    if (pActual) {
      // Evaluar estrictamente el período actual
      inicio = pActual.inicio;
      fin = pActual.fin;
    } else {
      let d = new Date();
      fin = fin || d.toISOString().split('T')[0];
      d.setDate(d.getDate() - 30);
      inicio = inicio || d.toISOString().split('T')[0];
    }
  }

  // CRÍTICO: Si el colaborador es de recién ingreso/registro, no evaluar días previos a su inicio
  const fInicioEmp = (typeof window.obtenerFechaInicioEfectivaEmpleado === 'function')
    ? window.obtenerFechaInicioEfectivaEmpleado(emp, inicio)
    : (emp.fecha_ingreso || inicio);
  if (fInicioEmp && fInicioEmp > inicio) {
    inicio = fInicioEmp;
  }

  // Agrupar registros por fecha normalizada
  const porDia = {};
  (emp.registros || []).forEach(r => {
    let f = (typeof normalizarFechaStr === 'function') ? normalizarFechaStr(r.fecha) : (r.fecha || '').split('T')[0];
    if (!f || f < inicio || f > fin) return;
    if (!porDia[f]) porDia[f] = [];
    porDia[f].push(r);
  });

  // Generar rango de fechas ordinarias hasta ayer (excluyendo estrictamente hoy)
  const fechasRango = [];
  let curr = new Date(inicio + 'T12:00:00');
  const dFin = new Date(fin + 'T12:00:00');
  while (curr <= dFin) {
    const fStr = curr.toISOString().split('T')[0];
    if (fStr < hoyStrLocal) {
      fechasRango.push(fStr);
    }
    curr.setDate(curr.getDate() + 1);
  }

  const fechasPendientes = [];
  let saldoBeneficio4h = ((typeof esEmpleadoPasante === 'function') && esEmpleadoPasante(emp)) ? 0 : 240;

  fechasRango.forEach(f => {
    const dObj = new Date(f + 'T12:00:00');
    const dayOfWeek = dObj.getDay();
    const esFestivo = (typeof esFeriadoODomingo === 'function') ? esFeriadoODomingo(f) : false;
    const esDiaLaboralOrdinario = (dayOfWeek !== 0 && dayOfWeek !== 6 && !esFestivo);
    if (!esDiaLaboralOrdinario) return;

    const regsDia = porDia[f] || [];

    // 1. Detección completa de Trabajo/Salida a Campo
    const esCampoHoy = regsDia.some(r => {
      const t = String(r.tipo || r.tipo_salida || '').toUpperCase();
      const modo = String(r.modo || r.modo_trabajo || '').toUpperCase();
      const razAus = String(r.razon_ausencia || '').toUpperCase();
      const razPerm = String(r.razon_permiso || '').toUpperCase();
      const razJust = String(r.razon_justificac || '').toUpperCase();
      const razSal = String(r.razon_salida || r.razon_salida_temprana || '').toUpperCase();
      const obs = String(r.observacion || r.comentario || '').toUpperCase();
      const est = String(r.estado || '').toUpperCase();
      const allText = `${t} ${modo} ${razAus} ${razPerm} ${razJust} ${razSal} ${obs} ${est}`;
      return allText.includes('CAMPO');
    });

    // 2. Detección completa de Faltas/Permisos Justificados y Vacaciones
    const vacsRRHH = (window.vacacionesData && Array.isArray(window.vacacionesData.vacaciones)) ? window.vacacionesData.vacaciones : (Array.isArray(window._vacacionesCache) ? window._vacacionesCache : []);
    const esVacacionesRRHH = vacsRRHH.some(v => v && (String(v.empleadoId) === String(emp.id) || String(v.id_empleado) === String(emp.id)) && ((typeof normalizarFechaStr === 'function' ? normalizarFechaStr(v.fecha) : v.fecha) === f));
    const esEmpEnVacaciones = (emp.estado || '').toUpperCase() === 'VACACIONES';

    const esJustificadoHoy = esVacacionesRRHH || esEmpEnVacaciones || regsDia.some(r => {
      const t = String(r.tipo || r.tipo_salida || '').toUpperCase();
      const just = String(r.justificado || r.justificada || '').toUpperCase();
      const razAus = String(r.razon_ausencia || '').toUpperCase();
      const razPerm = String(r.razon_permiso || '').toUpperCase();
      const razJust = String(r.razon_justificac || '').toUpperCase();
      const razSal = String(r.razon_salida || r.razon_salida_temprana || '').toUpperCase();
      const obs = String(r.observacion || r.comentario || '').toUpperCase();
      const allText = `${t} ${just} ${razAus} ${razPerm} ${razJust} ${razSal} ${obs}`;

      if (just === 'SI' || r.justificado === true || r.justificada === true) return true;
      if (t === 'FALTA_JUSTIFICADA' || t === 'SALIDA_JUSTIFICADA' || t.includes('JUSTIFIC')) return true;
      if (t.includes('VACAC') || t.includes('MEDIC') || t.includes('CALAMIDAD') || t.includes('CUMPLE') || t.includes('PERSONAL')) return true;
      if (allText.includes('JUSTIFIC') || allText.includes('VACAC') || allText.includes('MEDIC') || allText.includes('CALAMIDAD') || allText.includes('CUMPLE') || allText.includes('PERSONAL')) return true;

      // Si tiene alguna razón de ausencia válida asignada (distinta de injustificada/vacía/guión)
      if (razAus && !['—', '-', '', 'INASISTENCIA', 'FALTA INJUSTIFICADA', 'INJUSTIFICADA'].includes(razAus)) return true;
      if (razPerm && !['—', '-', '', 'INASISTENCIA', 'FALTA INJUSTIFICADA', 'INJUSTIFICADA'].includes(razPerm)) return true;

      return false;
    });

    // CRÍTICO: Si el día tiene estado "Salida a Campo" (solo 1 registro) o es Falta Justificada / Permiso, NO requiere regularización
    if (esCampoHoy || esJustificadoHoy) {
      return;
    }

    let periodosDia = [];
    let curEntrada = null;
    let tieneMarcacionReal = false;
    let isJustificado = false;

    // Ordenar registros del día
    regsDia.sort((a, b) => {
      let ha = a.hora || (a.timestamp ? String(a.timestamp).substring(11, 19) : '');
      let hb = b.hora || (b.timestamp ? String(b.timestamp).substring(11, 19) : '');
      return ha.localeCompare(hb);
    });

    regsDia.forEach(r => {
      const t = String(r.tipo || '').toUpperCase();
      const tSal = String(r.tipo_salida || '').toUpperCase();
      const rSal = String(r.razon_salida || '').toLowerCase();
      if (t === 'ENTRADA' || t === 'CAMPO' || t === 'ENTRADA_CAMPO' || t === 'TRABAJO_DE_CAMPO') {
        tieneMarcacionReal = true;
        if (curEntrada) {
          periodosDia.push({ entrada: curEntrada, salida: null });
        }
        curEntrada = r;
      } else if (t === 'SALIDA' || t === 'RETORNO_CAMPO' || t === 'SALIDA_PASANTE' || tSal === 'SALIDA_PASANTE' || rSal === 'salida_pasante') {
        tieneMarcacionReal = true;
        if (curEntrada) {
          periodosDia.push({ entrada: curEntrada, salida: r });
          curEntrada = null;
        } else {
          periodosDia.push({ entrada: null, salida: r });
        }
      }
    });
    if (curEntrada) {
      periodosDia.push({ entrada: curEntrada, salida: null });
    }

    const esPasante = (typeof esEmpleadoPasante === 'function') && esEmpleadoPasante(emp);
    const esFalta = !tieneMarcacionReal && !isJustificado;
    const faltaMarcacionEntrada = periodosDia.some(p => !p.entrada && p.salida);
    const faltaMarcacionSalida = periodosDia.some(p => p.entrada && !p.salida);

    const fParts = f.split('-');
    const fFmt = (fParts.length === 3) ? `${fParts[2]}/${fParts[1]}` : f;

    if (esFalta) {
      // Día sin ningún registro de nadie: faltan datos (histórico desactualizado), no es inasistencia
      if (window._diasSinDatosAsistencia && window._diasSinDatosAsistencia.has(f)) return;
      fechasPendientes.push({ fecha: f, label: fFmt, motivo: 'Inasistencia', tipo: 'ausencia' });
      return;
    }

    if (esPasante) {
      // Los pasantes tienen horario flexible: no se les exige 8 horas estándar ni hora fija de entrada/salida.
      // Únicamente se regularizan si les falta marcar la salida o la entrada en un día laboral.
      if (faltaMarcacionSalida) {
        fechasPendientes.push({ fecha: f, label: fFmt, motivo: 'Sin Salida', tipo: 'incompleto', minutos: 0 });
      } else if (faltaMarcacionEntrada) {
        fechasPendientes.push({ fecha: f, label: fFmt, motivo: 'Sin Entrada', tipo: 'incompleto', minutos: 0 });
      }
      return;
    }

    // Calcular tiempo trabajado y tiempo por justificar
    let minutosTrabajadosHoy = 0;
    let ultimoSalidaMins = null;
    let tiempoMedico = 0;
    let tiempoPersonal = 0;
    let processedLunchGap = false;

    periodosDia.forEach(p => {
      if (!p.entrada || !p.salida) return;
      let mE = obtenerMinutos(p.entrada.hora || p.entrada.timestamp);
      let mS = obtenerMinutos(p.salida.hora || p.salida.timestamp);
      if (mE === null || mS === null || mS <= mE) return;
      let duracion = mS - mE;
      minutosTrabajadosHoy += duracion;

      if (ultimoSalidaMins !== null && mE > ultimoSalidaMins) {
        let gap = mE - ultimoSalidaMins;
        if (!processedLunchGap && ultimoSalidaMins >= 690 && ultimoSalidaMins <= 870) {
          gap -= Math.min(45, gap);
          processedLunchGap = true;
        }
        if (gap > 0) {
          let clasif = (typeof clasificarGap === 'function') ? clasificarGap(p.salida, gap) : { tipo: 'desconocido' };
          if (clasif.tipo === 'medico') tiempoMedico += gap;
          else if (clasif.tipo === 'personal') tiempoPersonal += gap;
        }
      }
      ultimoSalidaMins = mS;
    });

    let netWorked = minutosTrabajadosHoy;
    if (netWorked > 240) netWorked -= 45;

    let tiempoJustificado = 0;
    const regPermiso = regsDia.find(r => r.tipo === 'ENTRADA') || regsDia.find(r => r.tiempo_justificado_mins || r.permiso_personal_mins || r.permiso_medico_mins) || regsDia[0];
    if (regPermiso) {
      tiempoPersonal += Number(regPermiso.permiso_personal_mins || 0);
      tiempoMedico += Number(regPermiso.permiso_medico_mins || 0);
      tiempoJustificado += Number(regPermiso.tiempo_justificado_mins || 0);
    }

    if (!isJustificado) {
      let netWorkedOrdinario = (typeof calcularNetWorkedOrdinario === 'function') ? calcularNetWorkedOrdinario(periodosDia, false, f, emp && emp.id) : netWorked;
      let missingMinutes = Math.max(0, 480 - netWorkedOrdinario);
      let totalPermisosHoy = tiempoPersonal + tiempoMedico;
      let unaccountedMissing = Math.max(0, missingMinutes - totalPermisosHoy);
      let tj = Math.max(0, unaccountedMissing - tiempoJustificado);
      if (saldoBeneficio4h > 0 && tj > 0) {
        let consumo4h = Math.min(saldoBeneficio4h, tj);
        saldoBeneficio4h -= consumo4h;
        tj = Math.max(0, tj - consumo4h);
      }
      // Condición estricta: únicamente tiempo faltante fuera de las 4h superior a 1 hora (> 60 minutos)
      if (tj > 60) {
        let motivoTexto = 'Tiempo por justificar';
        let tipoTexto = 'tiempo';
        if (faltaMarcacionSalida && netWorkedOrdinario < 240) {
          motivoTexto = 'Sin Salida';
          tipoTexto = 'incompleto';
        } else if (faltaMarcacionEntrada && netWorkedOrdinario < 240) {
          motivoTexto = 'Sin Entrada';
          tipoTexto = 'incompleto';
        }
        fechasPendientes.push({ fecha: f, label: fFmt, motivo: motivoTexto, tipo: tipoTexto, minutos: tj });
      }
    }
  });

  // Asegurar estrictamente que todas las fechas pendientes estén dentro del rango inicio - fin
  const fechasFiltradas = fechasPendientes.filter(f => f && f.fecha >= inicio && f.fecha <= fin);
  fechasFiltradas.sort((a, b) => b.fecha.localeCompare(a.fecha));
  return fechasFiltradas;
};

// ============================================================
// ASISTENCIA - CARDS Y TABLA

/**
 * Función centralizada para determinar si un empleado tiene Vacaciones, Campo o Permiso/Justificación hoy.
 * Resuelve registros directos de permiso, salidas con permiso, justificaciones, estados y minutos asignados.
 */
window.obtenerInfoAusenciaPermisoHoy = function (e, fechaEvaluada) {
  const fTarget = fechaEvaluada || (typeof hoy !== 'undefined' ? hoy : (typeof getLocalHoyStr === 'function' ? getLocalHoyStr() : ''));
  const isSinAsis = (e.cargo || '').toUpperCase() === 'SIN ASISTENCIA';
  const isVisitante = !!e.isVisitante;

  if (isSinAsis || isVisitante) {
    return {
      esVacaciones: false,
      esCampo: false,
      esPermiso: false,
      razon: '',
      tipo: '',
      minutos: 0,
      icono: '',
      textoBadge: ''
    };
  }

  const regs = (e.registros || []).filter(r => r.fecha === fTarget);
  const eReg = regs.find(r => r.tipo === 'ENTRADA');
  const sReg = regs.find(r => (r.tipo === 'SALIDA' || r.tipo === 'SALIDA_PASANTE' || r.tipo_salida === 'SALIDA_PASANTE' || r.razon_salida === 'salida_pasante'));

  // 1. Vacaciones
  const estUpper = String(e.estado || '').toUpperCase();
  const razonEmpUpper = String(e.razon_ausencia || e.razon_permiso || e._razonAusenciaHoy || '').toUpperCase();
  const regVac = regs.find(r => {
    const t = String(r.tipo || '').toUpperCase();
    const te = String(r.tipo_estado || '').toUpperCase();
    const ra = String(r.razon_ausencia || '').toUpperCase();
    const rp = String(r.razon_permiso || '').toUpperCase();
    return t.includes('VACAC') || te.includes('VACAC') || ra.includes('VACAC') || rp.includes('VACAC');
  });
  const esVacaciones = (estUpper.includes('VACAC') || razonEmpUpper.includes('VACAC') || !!regVac);
  if (esVacaciones) {
    return {
      esVacaciones: true,
      esCampo: false,
      esPermiso: false,
      razon: 'Vacación',
      tipo: 'VACACIONES',
      minutos: 0,
      icono: '🏖️',
      textoBadge: 'Vacación'
    };
  }

  // 2. Permisos y Justificaciones (Evaluados con prioridad sobre modalidad por defecto)
  let razonDetectada = '';
  let tipoDetectado = '';
  let minutos = 0;
  let esSalidaConPermiso = false;
  let tieneRegistroPermisoDirecto = false;

  for (const r of regs) {
    const t = String(r.tipo || '').toUpperCase();
    const te = String(r.tipo_estado || '').toUpperCase();
    const ts = String(r.tipo_salida || '').toUpperCase();
    const tent = String(r.tipo_entrada || '').toUpperCase();
    const ra = String(r.razon_ausencia || '').trim();
    const rp = String(r.razon_permiso || '').trim();
    const rsal = String(r.razon_salida || r.razon_salida_temprana || '').trim();
    const rent = String(r.razon_entrada_tardia || '').trim();
    const persMins = Number(r.permiso_personal_mins || 0);
    const medMins = Number(r.permiso_medico_mins || 0);
    const justMins = Number(r.tiempo_justificado_mins || 0);

    if (persMins > 0) minutos += persMins;
    if (medMins > 0) minutos += medMins;
    if (justMins > 0) minutos += justMins;

    const esTipoPermiso = [
      'PERMISO', 'PERMISO_MEDICO', 'PERMISO_PERSONAL', 'FALTA_JUSTIFICADA',
      'CALAMIDAD_DOMESTICA', 'SALIDA_JUSTIFICADA', 'CUMPLEAÑOS', 'CUMPLEANOS'
    ].includes(t) || [
      'PERMISO', 'PERMISO_MEDICO', 'PERMISO_PERSONAL', 'FALTA_JUSTIFICADA',
      'CALAMIDAD_DOMESTICA', 'SALIDA_JUSTIFICADA', 'CUMPLEAÑOS', 'CUMPLEANOS'
    ].includes(te);

    if (esTipoPermiso) {
      tieneRegistroPermisoDirecto = true;
      tipoDetectado = tipoDetectado || te || t;
      razonDetectada = razonDetectada || ra || rp || te || t;
    }

    if (t === 'ESTADO' && (ra || rp || te)) {
      const combEstado = `${te} ${ra} ${rp}`.toUpperCase();
      if (!combEstado.includes('CAMPO') && !combEstado.includes('VACAC')) {
        tieneRegistroPermisoDirecto = true;
        tipoDetectado = tipoDetectado || te || 'ESTADO';
        razonDetectada = razonDetectada || ra || rp || te;
      }
    }

    // Registro de ausencia no-marcapaso (y que no sea Campo/Vacación)
    if (t !== 'ENTRADA' && t !== 'SALIDA' && t !== 'SOLO_ALMUERZO') {
      const combRa = `${t} ${ra} ${rp}`.toUpperCase();
      if (!combRa.includes('CAMPO') && !combRa.includes('VACAC')) {
        if (ra) {
          tieneRegistroPermisoDirecto = true;
          razonDetectada = razonDetectada || ra;
          tipoDetectado = tipoDetectado || t;
        }
        if (rp) {
          tieneRegistroPermisoDirecto = true;
          razonDetectada = razonDetectada || rp;
        }
      }
    }

    // Salida anticipada / con permiso
    if (t === 'SALIDA' || ts) {
      if (ts.includes('PERMIS') || ['permiso_medico', 'cumpleanos', 'permiso_personal', 'salida_justificada'].includes(rsal.toLowerCase()) || rsal.toLowerCase().includes('permiso')) {
        esSalidaConPermiso = true;
        tipoDetectado = tipoDetectado || 'SALIDA_CON_PERMISO';
        razonDetectada = razonDetectada || rsal || rp || 'Salida con Permiso';
      }
      if (rp && !rp.toUpperCase().includes('CAMPO') && !rp.toUpperCase().includes('VACAC')) {
        razonDetectada = razonDetectada || rp;
      }
    }

    // Entrada con permiso / justificada
    if (t === 'ENTRADA' || tent) {
      if (tent.includes('PERMIS') || rent.toLowerCase().includes('permiso')) {
        tipoDetectado = tipoDetectado || 'ENTRADA_CON_PERMISO';
        razonDetectada = razonDetectada || rent || rp || 'Entrada con Permiso';
      }
      if (rp && !rp.toUpperCase().includes('CAMPO') && !rp.toUpperCase().includes('VACAC')) {
        razonDetectada = razonDetectada || rp;
      }
    }
  }

  // Minutos a nivel de empleado si existen
  const ePersMins = Number(e.permiso_personal_mins || 0);
  const eMedMins = Number(e.permiso_medico_mins || 0);
  if (ePersMins > 0) minutos += ePersMins;
  if (eMedMins > 0) minutos += eMedMins;

  // Estado a nivel de empleado
  const esEstadoPermiso = [
    'PERMISO', 'PERMISO_MEDICO', 'PERMISO_PERSONAL', 'FALTA_JUSTIFICADA',
    'CALAMIDAD_DOMESTICA', 'SALIDA_JUSTIFICADA', 'CUMPLEAÑOS', 'CUMPLEANOS'
  ].includes(estUpper) || (estUpper.includes('PERMIS') && !estUpper.includes('CAMPO'));

  if (esEstadoPermiso) {
    tipoDetectado = tipoDetectado || estUpper;
    razonDetectada = razonDetectada || e.estado;
  }

  if (e.razon_permiso && String(e.razon_permiso).trim() && !String(e.razon_permiso).toUpperCase().includes('CAMPO') && !String(e.razon_permiso).toUpperCase().includes('VACAC')) {
    razonDetectada = razonDetectada || String(e.razon_permiso).trim();
  }
  if (e.razon_ausencia && String(e.razon_ausencia).trim() && !String(e.razon_ausencia).toUpperCase().includes('CAMPO') && !String(e.razon_ausencia).toUpperCase().includes('VACAC')) {
    razonDetectada = razonDetectada || String(e.razon_ausencia).trim();
  }
  if (e._razonAusenciaHoy && String(e._razonAusenciaHoy).trim() && !String(e._razonAusenciaHoy).toUpperCase().includes('CAMPO') && !String(e._razonAusenciaHoy).toUpperCase().includes('VACAC')) {
    razonDetectada = razonDetectada || String(e._razonAusenciaHoy).trim();
  }

  const esPermiso = (minutos > 0) || esSalidaConPermiso || esEstadoPermiso || tieneRegistroPermisoDirecto || Boolean(razonDetectada);

  if (esPermiso) {
    const combinada = `${tipoDetectado} ${razonDetectada}`.toUpperCase();
    let icono = '📋';
    let textoBadge = razonDetectada || 'Permiso';

    if (combinada.includes('MEDIC') || combinada.includes('SALUD') || combinada.includes('DOCTOR')) {
      icono = '🩺';
      if (!razonDetectada || razonDetectada.toUpperCase() === 'PERMISO_MEDICO' || razonDetectada === 'permiso_medico') textoBadge = 'Permiso Médico';
    } else if (combinada.includes('PERSONAL')) {
      icono = '👤';
      if (!razonDetectada || razonDetectada.toUpperCase() === 'PERMISO_PERSONAL' || razonDetectada === 'permiso_personal') textoBadge = 'Permiso Personal';
    } else if (combinada.includes('JUSTIFIC')) {
      icono = '✅';
      if (!razonDetectada || razonDetectada.toUpperCase() === 'FALTA_JUSTIFICADA' || razonDetectada === 'salida_justificada') textoBadge = 'Falta Justificada';
    } else if (combinada.includes('CALAMIDAD') || combinada.includes('DOMESTICA')) {
      icono = '🏠';
      if (!razonDetectada || razonDetectada.toUpperCase() === 'CALAMIDAD_DOMESTICA') textoBadge = 'Calamidad Doméstica';
    } else if (combinada.includes('CUMPLEA')) {
      icono = '🎂';
      if (!razonDetectada || razonDetectada.toUpperCase().includes('CUMPLEA') || razonDetectada === 'cumpleanos') textoBadge = 'Cumpleaños';
    }

    if (minutos > 0 && !textoBadge.includes(`${minutos}m`) && !textoBadge.includes(`${minutos} min`)) {
      textoBadge = `${textoBadge} (${minutos}m)`;
    }

    return {
      esVacaciones: false,
      esCampo: false,
      esPermiso: true,
      razon: razonDetectada || textoBadge,
      tipo: tipoDetectado || 'PERMISO',
      minutos: minutos,
      esSalidaConPermiso: esSalidaConPermiso,
      icono: icono,
      textoBadge: textoBadge
    };
  }

  // 3. Campo (Si no tiene vacación ni permiso)
  const modoEmpUpper = String(e.modo || '').toUpperCase();
  const modoRegUpper = String(eReg?.modo || sReg?.modo || '').toUpperCase();
  const regCampo = regs.find(r => {
    const m = String(r.modo || '').toUpperCase();
    const t = String(r.tipo || '').toUpperCase();
    const ts = String(r.tipo_salida || '').toUpperCase();
    const ra = String(r.razon_ausencia || '').toUpperCase();
    return m.includes('CAMPO') || t.includes('CAMPO') || ts.includes('CAMPO') || ra.includes('CAMPO');
  });
  const esCampo = (modoEmpUpper.includes('CAMPO') || modoRegUpper.includes('CAMPO') || razonEmpUpper.includes('CAMPO') || !!regCampo);
  if (esCampo) {
    return {
      esVacaciones: false,
      esCampo: true,
      esPermiso: false,
      razon: 'Campo',
      tipo: 'CAMPO',
      minutos: 0,
      icono: '🚗',
      textoBadge: 'Campo'
    };
  }

  return {
    esVacaciones: false,
    esCampo: false,
    esPermiso: false,
    razon: '',
    tipo: '',
    minutos: 0,
    icono: '',
    textoBadge: ''
  };
};

function cargarAsistencia() {
  const empCache = personalDelGrupo();   // solo el grupo elegido (Empresa o Servicios externos)
  hoy = getLocalHoyStr();
  const canEditAttendance = tienePermisoAdmin();
  // Ordenar empleados alfabéticamente
  empCache.sort((a, b) => (a.nombre || '').localeCompare(b.nombre || '', 'es', { sensitivity: 'base' }));

  let total = empCache.length;
  let pres = empCache.filter(e => e.entradaHoy).length;
  let ausentes = total - pres;
  const esFestivoHoy = esFeriadoODomingo(hoy) || (new Date(hoy + 'T12:00:00').getDay() === 6);
  const refEntradaHoy = esFestivoHoy ? 420 : HORA_ENTRADA_REF;
  const refSalidaHoy = esFestivoHoy ? JORNADA_FIN_SEMANA.salida : HORA_SALIDA_REF;

  let tards = empCache.filter(e => {
    if (!e.entradaHoy) return false;
    if (typeof esEmpleadoPasante === 'function' && esEmpleadoPasante(e)) return false;
    let m = obtenerMinutos(e.horaEntradaMs);
    return !esFestivoHoy && window.ReglasJornada.atrasoNeto(e.id, hoy, m, refEntradaDe(e, hoy)) > 0;   // sábado, domingo y feriado: sin atraso
  }).length;
  let salieron = empCache.filter(e => {
    if (e.salidaHoy) return true;
    let sReg = (e.registros || []).find(r => (r.tipo === 'SALIDA' || r.tipo === 'SALIDA_PASANTE' || r.tipo_salida === 'SALIDA_PASANTE' || r.razon_salida === 'salida_pasante') && r.fecha === hoy);
    return !!sReg;
  }).length;
  let sinSalida = pres - salieron;

  let extrasHoy = window.obtenerAlmuerzosExtraConsolidados(hoy, hoy);
  let totalExtrasHoy = extrasHoy.reduce((acc, ae) => acc + (parseInt(ae.cantidad, 10) || 1), 0);

  // Almuerzo: un solo pedido para Empresa y Servicios externos → se cuenta a todo el personal
  let almPlanta = todoElPersonal().filter(e => {
    const esPresenteOAlm = e.entradaHoy || (typeof esEmpleadoSoloAlmuerzo === 'function' && esEmpleadoSoloAlmuerzo(e)) || (e.cargo || '').toUpperCase() === 'SIN ASISTENCIA';
    return esPresenteOAlm && (e.almuerzoHoy === 'SI' || e.almuerzoHoy === 'PLANTA');
  }).length + totalExtrasHoy;
  let almFuera = todoElPersonal().filter(e => {
    const esPresenteOAlm = e.entradaHoy || (typeof esEmpleadoSoloAlmuerzo === 'function' && esEmpleadoSoloAlmuerzo(e)) || (e.cargo || '').toUpperCase() === 'SIN ASISTENCIA';
    return esPresenteOAlm && (e.almuerzoHoy === 'NO' || e.almuerzoHoy === 'FUERA');
  }).length;

  // Conteos para filtros específicos
  let countSinMarcar = 0;
  let countCampo = 0;
  let countVacaciones = 0;
  let countPermisos = 0;
  let countPorRegularizar = 0;

  const pActual = (typeof periodos !== 'undefined' && Array.isArray(periodos) && periodos[0]) ? periodos[0] : null;
  const evalInicio = pActual ? pActual.inicio : null;
  const evalFin = pActual ? pActual.fin : null;

  empCache.forEach(e => {
    let isSinAsis = (e.cargo || '').toUpperCase() === 'SIN ASISTENCIA';

    if (!isSinAsis) {
      let fechasReg = window.obtenerFechasPendientesRegularizarEmpleado(e, evalInicio, evalFin);
      // Garantizar que solo contenga fechas estrictamente dentro del período actual
      e._fechasRegularizar = (fechasReg || []).filter(f => {
        if (!evalInicio || !evalFin) return true;
        return f.fecha >= evalInicio && f.fecha <= evalFin;
      });
      if (e._fechasRegularizar.length > 0) {
        countPorRegularizar++;
      }

      const infoAus = window.obtenerInfoAusenciaPermisoHoy(e, hoy);
      e._infoAusenciaHoy = infoAus;

      if (infoAus.esVacaciones) {
        countVacaciones++;
      } else if (infoAus.esPermiso) {
        countPermisos++;
      } else if (infoAus.esCampo) {
        countCampo++;
      } else if (!e.entradaHoy && !esFestivoHoy) {
        countSinMarcar++;
      }
    } else {
      e._fechasRegularizar = [];
      e._infoAusenciaHoy = { esVacaciones: false, esCampo: false, esPermiso: false };
    }
  });

  if ($('asisTotal')) $('asisTotal').textContent = total;
  if ($('asisPresentes')) $('asisPresentes').textContent = pres - salieron;
  if ($('asisAusentes')) $('asisAusentes').textContent = ausentes;
  if ($('asisSinMarcar')) $('asisSinMarcar').textContent = countSinMarcar;

  const cardSinMarcar = document.querySelector('.kpi-card[data-filter="sin_marcar"]');
  if (cardSinMarcar) {
    if (countSinMarcar > 0) {
      cardSinMarcar.classList.add('has-alerts');
      if ($('asisSinMarcarDot')) $('asisSinMarcarDot').style.display = 'block';
    } else {
      cardSinMarcar.classList.remove('has-alerts');
      if ($('asisSinMarcarDot')) $('asisSinMarcarDot').style.display = 'none';
    }
  }

  if ($('asisPorRegularizar')) $('asisPorRegularizar').textContent = countPorRegularizar;
  const cardPorRegularizar = document.querySelector('.kpi-card[data-filter="por_regularizar"]');
  if (cardPorRegularizar) {
    if (countPorRegularizar > 0) {
      cardPorRegularizar.classList.add('has-alerts');
      if ($('asisPorRegularizarDot')) $('asisPorRegularizarDot').style.display = 'block';
    } else {
      cardPorRegularizar.classList.remove('has-alerts');
      if ($('asisPorRegularizarDot')) $('asisPorRegularizarDot').style.display = 'none';
    }
  }

  if ($('asisCampo')) $('asisCampo').textContent = countCampo;
  if ($('asisVacaciones')) $('asisVacaciones').textContent = countVacaciones;
  if ($('asisPermisos')) $('asisPermisos').textContent = countPermisos;
  if ($('searchTotalCount')) $('searchTotalCount').textContent = total;

  if ($('asisTardanzas')) $('asisTardanzas').textContent = tards;
  if ($('asisSalieron')) $('asisSalieron').textContent = salieron;
  if ($('asisSinSalida')) $('asisSinSalida').textContent = sinSalida;
  if ($('asisVisitantes')) $('asisVisitantes').textContent = totalExtrasHoy;
  if ($('asisAlmuerzoPlanta')) $('asisAlmuerzoPlanta').textContent = almPlanta;
  if ($('asisAlmuerzoFuera')) $('asisAlmuerzoFuera').textContent = almFuera;
  window.marcarCifraConjunta('asisAlmuerzoPlanta');
  window.marcarCifraConjunta('asisAlmuerzoFuera');
  if ($('asisAlmuerzoPlantaSub')) {
    $('asisAlmuerzoPlantaSub').textContent = totalExtrasHoy > 0 ? `Incluye ${totalExtrasHoy} extras` : '';
  }

  // Actualizar botón unificado de notificación WhatsApp en barra de Asistencia
  const totalAlertasWhatsApp = countSinMarcar;
  if ($('lblCountTotalPendientesWhatsApp')) $('lblCountTotalPendientesWhatsApp').textContent = totalAlertasWhatsApp;
  // Fin de semana o feriado: no se ofrece el aviso masivo de "no registró entrada"
  if ($('btnNotificarWhatsAppUnificado')) $('btnNotificarWhatsAppUnificado').style.display = esFestivoHoy ? 'none' : 'inline-flex';

  if ($('lblCountSinMarcarWhatsApp')) $('lblCountSinMarcarWhatsApp').textContent = countSinMarcar;
  if ($('lblCountAusentesWhatsApp')) $('lblCountAusentesWhatsApp').textContent = ausentes;
  if ($('lblCountSalidaWhatsApp')) $('lblCountSalidaWhatsApp').textContent = sinSalida;

  window._asisData = empCache.map(e => {
    const esPasante = (typeof esEmpleadoPasante === 'function') && esEmpleadoPasante(e);
    let eReg = (e.registros || []).find(r => r.tipo === 'ENTRADA' && r.fecha === hoy);
    let sReg = (e.registros || []).find(r => (r.tipo === 'SALIDA' || r.tipo === 'SALIDA_PASANTE' || r.tipo_salida === 'SALIDA_PASANTE' || r.razon_salida === 'salida_pasante') && r.fecha === hoy);

    // Preparar edición para Admin y Sup Admin
    let horaEntradaRaw = e.horaEntrada || eReg?.hora || '-';
    let horaSalidaRaw = e.horaSalida || sReg?.hora || (e.entradaHoy ? 'Pendiente' : '-');

    let clickEntrada = canEditAttendance ? `onclick="event.stopPropagation();editarValorRegistro('${e.id}', 'ENTRADA', '${eReg?.id || ''}', 'hora', '${horaEntradaRaw}')"` : "";
    let clickSalida = canEditAttendance ? `onclick="event.stopPropagation();editarValorRegistro('${e.id}', 'SALIDA', '${sReg?.id || ''}', 'hora', '${horaSalidaRaw}')"` : "";

    let horaV = e.horaEntradaMs || eReg?.hora || eReg?.timestamp;
    let mEnt = e.entradaHoy ? obtenerMinutos(horaV) : null;
    const refEntradaE = esFestivoHoy ? 420 : refEntradaDe(e, hoy), refSalidaE = esFestivoHoy ? JORNADA_FIN_SEMANA.salida : refSalidaDe(e, hoy);
    let tard = !esPasante && !esFestivoHoy && window.ReglasJornada.atrasoNeto(e.id, hoy, mEnt, refEntradaE) > 0;

    let eHtml = '';
    if (e.entradaHoy) {
      if (tard) {
        eHtml = `<span class="editable-cell rep-badge-pill rep-badge-atraso-alert" ${clickEntrada} title="${canEditAttendance ? 'Clic para editar entrada' : 'Entrada con atraso'}"><i class="fas fa-clock" style="font-size:9.5px;"></i> ${mEnt !== null ? minsToHHMM(mEnt) : 'Registrada'} <span class="delta-badge">+${formatearMinutos(mEnt - refEntradaE)}</span></span>`;
      } else {
        let badgeTitle = esPasante ? 'Entrada (Horario Flexible - Pasante)' : (canEditAttendance ? 'Clic para editar entrada' : 'Entrada puntual');
        let badgeIco = esPasante ? '<i class="fas fa-user-graduate" style="font-size:9.5px; color:#7c3aed;"></i>' : '<i class="fas fa-check" style="font-size:9.5px;"></i>';
        eHtml = `<span class="editable-cell rep-badge-pill rep-badge-asis" ${clickEntrada} title="${badgeTitle}">${badgeIco} ${mEnt !== null ? minsToHHMM(mEnt) : 'Registrada'}</span>`;
      }
    } else {
      eHtml = `<span class="editable-cell rep-asis-empty" ${clickEntrada} title="${canEditAttendance ? 'Clic para ingresar entrada manual' : ''}">—</span>`;
    }

    let sHoraV = e.horaSalidaMs || sReg?.hora || sReg?.timestamp;
    let tieneSalida = !!(e.salidaHoy || sReg);
    let mSal = tieneSalida ? obtenerMinutos(sHoraV) : null;
    let sHtml = '';
    if (tieneSalida) {
      if (!esPasante && mSal !== null && (mSal - refSalidaE > 1)) {
        sHtml = `<span class="editable-cell rep-badge-pill rep-badge-ex50" ${clickSalida} title="${canEditAttendance ? 'Clic para editar salida' : 'Salida con tiempo adicional'}"><i class="fas fa-sign-out-alt" style="font-size:9.5px;"></i> ${mSal !== null ? minsToHHMM(mSal) : 'Registrada'} <span class="delta-badge" style="background:#dbeafe; color:#1d4ed8;">+${formatearMinutos(mSal - refSalidaE)}</span></span>`;
      } else {
        let badgeStyle = esPasante ? 'background:#f5f3ff; color:#6d28d9; border:1px solid #ddd6fe;' : '';
        let badgeIco = esPasante ? '<i class="fas fa-user-graduate" style="font-size:9.5px;"></i>' : '<i class="fas fa-sign-out-alt" style="font-size:9.5px;"></i>';
        let badgeTitle = canEditAttendance ? 'Clic para editar salida' : (esPasante ? 'Salida Pasante (Horario Flexible)' : 'Salida registrada');
        sHtml = `<span class="editable-cell rep-badge-pill rep-badge-alm" style="${badgeStyle}" ${clickSalida} title="${badgeTitle}">${badgeIco} ${mSal !== null ? minsToHHMM(mSal) : 'Registrada'}</span>`;
      }
    } else if (e.entradaHoy) {
      sHtml = `<span class="editable-cell rep-badge-pill rep-badge-atraso-alert" ${clickSalida} style="background:#fffbeb; color:#b45309; border:1px dashed #fde68a;" title="${canEditAttendance ? 'Clic para registrar salida' : 'Pendiente de salida'}"><i class="fas fa-hourglass-half" style="font-size:9px;"></i> Pendiente</span>`;
    } else {
      sHtml = `<span class="editable-cell rep-asis-empty" ${clickSalida} title="${canEditAttendance ? 'Clic para registrar salida manual' : ''}">—</span>`;
    }

    const infoAus = e._infoAusenciaHoy || window.obtenerInfoAusenciaPermisoHoy(e, hoy);
    let razonAusenciaHoy = infoAus.razon || '';
    let isSinAsistencia = (e.cargo || '').toUpperCase() === 'SIN ASISTENCIA';

    // Modo y Campo
    let modo = eReg?.modo || sReg?.modo || (infoAus.esCampo ? 'CAMPO' : (e.entradaHoy ? 'EMPRESA' : '-'));

    let estHtml = '';
    let ausenciaHtml = '<span class="rep-asis-empty">—</span>';

    if (isSinAsistencia) {
      estHtml = '<span class="rep-badge-pill" style="background:#f1f5f9; color:#64748b; border:1px dashed #cbd5e1;"><i class="fas fa-utensils"></i> Solo Alm.</span>';
    } else if (infoAus.esVacaciones) {
      estHtml = '<span class="rep-badge-pill" style="background:#fffbeb; color:#b45309; border:1px solid #fde68a; font-weight:700;"><i class="fas fa-umbrella-beach"></i> Vacación</span>';
    } else if (infoAus.esPermiso) {
      const clickPerm = canEditAttendance ? `onclick="event.stopPropagation();"` : '';
      estHtml = `<span class="rep-badge-pill" style="background:#f5f3ff; color:#6d28d9; border:1px solid #ddd6fe; font-weight:700;" ${clickPerm} title="${escapeHtml(infoAus.razon || 'Permiso')}"><i class="fas fa-file-signature"></i> ${infoAus.icono} ${escapeHtml(infoAus.textoBadge)}</span>`;
    } else if (infoAus.esCampo) {
      let clickModo = canEditAttendance ? `onclick="event.stopPropagation();editarValorRegistro('${e.id}', 'ENTRADA', '${eReg?.id || ''}', 'modo', '${modo || 'CAMPO'}', '${hoy}')"` : '';
      estHtml = `<span class="rep-badge-pill rep-badge-campo" ${clickModo} title="${canEditAttendance ? 'Clic para editar modo' : 'En Campo'}"><i class="fas fa-truck-pickup" style="font-size:9.5px;"></i> Campo</span>`;
    } else if (!e.entradaHoy && esDiaNoLaborable(hoy)) {
      estHtml = '<span class="rep-badge-pill" style="background:#f1f5f9; color:#64748b; border:1px solid #e2e8f0;" title="Sábado, domingo o feriado"><i class="fas fa-mug-hot"></i> Descanso</span>';
    } else if (!e.entradaHoy) {
      let badgeAusente = '<span class="rep-badge-pill rep-badge-falta-alert"><i class="fas fa-times-circle"></i> Ausente</span>';

      // WhatsApp Button
      let waBtn = '';
      let tel = (e.telefono || '').replace(/\D/g, '');
      if (tel && tel.length >= 9) {
        if (tel.startsWith('0')) tel = '593' + tel.substring(1);
        let msg = encodeURIComponent("Hola, te recordamos que no has registrado tu asistencia el día de hoy.");
        waBtn = ` <a href="https://wa.me/${tel}?text=${msg}" target="_blank" onclick="event.stopPropagation();" style="display:inline-flex; align-items:center; justify-content:center; width:22px; height:22px; border-radius:50%; background:#25d366; color:#ffffff; font-size:12px; margin-left:6px; vertical-align:middle; text-decoration:none; box-shadow:0 1px 3px rgba(37,211,102,0.3); transition:transform 0.2s;" title="Notificar por WhatsApp"><i class="fab fa-whatsapp"></i></a>`;
      }

      // Dropdown de asignación de razón
      let selectHtml = `
        <div style="position:relative; width:100%; min-width:125px; margin-top:4px;">
            <select onchange="window.guardarRazonAusenciaGlobal('${e.id}', this.value)" onclick="event.stopPropagation();" class="select-ausencia-modern" style="border:1px solid #cbd5e1; background:#ffffff; color:#475569; font-size:11px; padding:3px 6px;">
                <option value="">+ Razón...</option>
                <option value="Vacación">🏖️ Vacación</option>
                <optgroup label="📋 Permiso Justificado">
                    <option value="Permiso Médico">🩺 Permiso Médico</option>
                    <option value="Falta Justificada">✅ Falta Justificada</option>
                </optgroup>
                <option value="Campo">🚗 Campo</option>
                <option value="Otro">✏️ Otro...</option>
            </select>
        </div>
      `;

      estHtml = `<div style="display:flex; flex-direction:column; align-items:center; gap:2px;"><div style="display:flex; align-items:center;">${badgeAusente}${waBtn}</div>${selectHtml}</div>`;
      ausenciaHtml = selectHtml;
    } else {
      // Sin novedad: en blanco según indicación del usuario
      estHtml = '<span class="rep-asis-empty">—</span>';
    }

    const tipoAutExtras = autorizacionExtrasDia(e, (e.registros || []).filter(r => r.fecha === hoy));
    let extrasVal = tipoAutExtras ? 'SI' : 'NO';

    let modoBadge = '';
    if (modo === 'CAMPO') {
      modoBadge = '<span class="rep-badge-pill rep-badge-campo"><i class="fas fa-truck-pickup" style="font-size:9.5px;"></i> CAMPO</span>';
    } else if (modo === 'TELETRABAJO') {
      modoBadge = '<span class="rep-badge-pill" style="background:#f5f3ff; color:#6d28d9; border:1px solid #ddd6fe;" title="Registró en teletrabajo, desde fuera de la empresa"><i class="fas fa-laptop" style="font-size:9.5px;"></i> TELETRAB.</span>';
    } else if (modo === 'EMPRESA' || modo === 'PLANTA') {
      modoBadge = '<span class="rep-badge-pill" style="background:#f1f5f9; color:#334155; border:1px solid #cbd5e1;"><i class="fas fa-building" style="font-size:9.5px;"></i> PLANTA</span>';
    } else {
      modoBadge = '<span class="rep-asis-empty">—</span>';
    }

    let extrasBadge = '';
    // Campo: la entrada o el registro de jornada en campo del día (aunque no haya entrada)
    if (tipoAutExtras === 'campo') {
      extrasBadge = '<span class="rep-badge-pill rep-badge-campo" title="Auto-autorizado por Campo"><i class="fas fa-check-double" style="font-size:9.5px;"></i> CAMPO</span>';
    } else if (extrasVal === 'SI') {
      extrasBadge = '<span class="rep-badge-pill rep-badge-ex50" title="Horas Extras Autorizadas"><i class="fas fa-bolt" style="font-size:9.5px;"></i> AUTORIZADO</span>';
    } else {
      extrasBadge = '<span class="rep-badge-pill" style="color:#5b6b82; background:#f8fafc; border:1px solid #e2e8f0; font-weight:600;">NO</span>';
    }

    // Hacer modo y extras editables para Admin y Sup Admin
    let modoHtml = modoBadge;
    let extrasHtml = extrasBadge;
    if (canEditAttendance) {
      const clickModo = `onclick="event.stopPropagation();editarValorRegistro('${e.id}', 'ENTRADA', '${eReg?.id || ''}', 'modo', '${modo}', '${hoy}')"`;
      const clickExtras = `onclick="event.stopPropagation();editarValorRegistro('${e.id}', 'ENTRADA', '${eReg?.id || ''}', 'horasExtra', '${extrasVal}', '${hoy}')"`;
      modoHtml = `<span class="editable-pill" ${clickModo} title="Clic para cambiar modo">${modoBadge}</span>`;
      extrasHtml = `<span class="editable-pill" ${clickExtras} title="Clic para editar extras">${extrasBadge}</span>`;
    }

    let toggle = '';
    let puedeEditar = e.entradaHoy || canEditAttendance || isSinAsistencia;

    if (!e.entradaHoy && !isSinAsistencia) {
      toggle = `<span class="rep-asis-empty" style="font-size:11px; opacity:0.6;">${esDiaNoLaborable(hoy) ? '—' : 'Ausente'}</span>`;
    } else {
      const isSi = (e.almuerzoHoy === 'SI' || e.almuerzoHoy === 'PLANTA');
      const isNo = (e.almuerzoHoy === 'NO' || e.almuerzoHoy === 'FUERA');
      toggle = `
        <div class="almuerzo-toggle-modern">
          <button type="button" class="almuerzo-btn-toggle ${isSi ? 'active-si' : ''} ${!puedeEditar ? 'disabled' : ''}" 
                  onclick="event.stopPropagation();cambiarEstadoAlmuerzo('${e.id}','SI')" 
                  ${!puedeEditar ? 'disabled' : ''} 
                  title="Almuerzo en Planta">
            <i class="fas fa-utensils"></i> Sí
          </button>
          <button type="button" class="almuerzo-btn-toggle ${isNo ? 'active-no' : ''} ${!puedeEditar ? 'disabled' : ''}" 
                  onclick="event.stopPropagation();cambiarEstadoAlmuerzo('${e.id}','NO')" 
                  ${!puedeEditar ? 'disabled' : ''} 
                  title="Sin Almuerzo">
            <i class="fas fa-times"></i> No
          </button>
        </div>
      `;
    }

    return { ...e, _eH: eHtml, _sH: sHtml, _est: estHtml, _ausencia: ausenciaHtml, _toggle: toggle, _tard: tard, _entradaHoy: e.entradaHoy, _almuerzoHoy: e.almuerzoHoy, _salidaHoy: e.salidaHoy, _modo: modoHtml, _extras: extrasHtml, _razonAusenciaHoy: razonAusenciaHoy, _infoAus: infoAus, _tienePermisoHoy: infoAus.esPermiso, _esVacacionesHoy: infoAus.esVacaciones, _esCampoHoy: infoAus.esCampo, id: e.id, isSinAsistencia, _fechasRegularizar: e._fechasRegularizar || [] };
  });

  let extrasHoyTb = window.obtenerAlmuerzosExtraConsolidados(hoy, hoy);
  extrasHoyTb.forEach((extra, idx) => {
    window._asisData.push({
      id: extra.id || `extra_${idx}`,
      nombre: `Visitante/Extra (${extra.invitado || extra.nombre || extra.observaciones || 'Sin detalle'})`,
      area: extra.area || 'Visita/Extra',
      foto_url: '',
      _eH: `<span class="rep-badge-pill" style="background:#f1f5f9; color:#64748b; border:1px solid #e2e8f0; font-size:11px;"><i class="fas fa-clock" style="font-size:9px;"></i> ${extra.hora || '--:--'}</span>`,
      _sH: `<span class="rep-asis-empty">—</span>`,
      _modo: `<span class="rep-asis-empty">N/A</span>`,
      _extras: `<span class="rep-asis-empty">N/A</span>`,
      _est: `<span class="rep-badge-pill" style="background:#f0fdf4; color:#15803d; border:1px solid #bbf7d0; font-size:11px;"><i class="fas fa-id-badge"></i> Invitado</span>`,
      _ausencia: `<span class="rep-asis-empty">—</span>`,
      _toggle: `<span class="rep-badge-pill" style="background:#eff6ff; color:#1e40af; border:1px solid #bfdbfe; font-size:11px; font-weight:700;"><i class="fas fa-utensils" style="margin-right:4px;"></i> +${extra.cantidad || 1} Extra(s)</span>`,
      _entradaHoy: false,
      _salidaHoy: false,
      _tard: false,
      _almuerzoHoy: 'SI',
      isVisitante: true,
      _fechasRegularizar: []
    });
  });

  filtrarAsistenciaTabla();
}



function setFiltroAsistencia(filtro) {
  filtroAsistenciaActual = filtro;
  filtrarAsistenciaTabla();
}

window.limpiarBusquedaAsistencia = function () {
  const input = $('searchAsistencia');
  if (input) {
    input.value = '';
    filtrarAsistenciaTabla();
    input.focus();
  }
};

function filtrarAsistenciaTabla() {
  document.querySelectorAll('.kpi-card[data-filter]').forEach(btn => {
    if (btn.getAttribute('data-filter') === filtroAsistenciaActual) {
      btn.classList.add('active');
    } else {
      btn.classList.remove('active');
    }
  });
  let searchInput = $('searchAsistencia');
  let q = (searchInput?.value || '').toLowerCase().trim();
  let clearBtn = $('btnClearSearchAsistencia');
  if (clearBtn) {
    clearBtn.style.display = q.length > 0 ? 'flex' : 'none';
  }

  let data = (window._asisData || []).filter(e => {
    if (q && !e.nombre.toLowerCase().includes(q) && !(e.area || '').toLowerCase().includes(q) && !(e.id || '').includes(q) && !(e.cargo || '').toLowerCase().includes(q)) return false;

    const infoAus = e._infoAus || e._infoAusenciaHoy || window.obtenerInfoAusenciaPermisoHoy(e, hoy);

    if (filtroAsistenciaActual === 'presente' && (!e._entradaHoy || e._salidaHoy)) return false;
    if (filtroAsistenciaActual === 'sin_marcar') {
      if (esDiaNoLaborable(hoy)) return false;
      if (e._entradaHoy || e.isVisitante || e.isSinAsistencia) return false;
      if (infoAus.esVacaciones || infoAus.esCampo || infoAus.esPermiso) return false;
      return true;
    }
    if (filtroAsistenciaActual === 'en_campo') {
      if (e.isVisitante || e.isSinAsistencia) return false;
      return infoAus.esCampo;
    }
    if (filtroAsistenciaActual === 'vacaciones') {
      if (e.isVisitante || e.isSinAsistencia) return false;
      return infoAus.esVacaciones;
    }
    if (filtroAsistenciaActual === 'permisos') {
      if (e.isVisitante || e.isSinAsistencia) return false;
      return infoAus.esPermiso;
    }
    if (filtroAsistenciaActual === 'por_regularizar') {
      if (e.isVisitante || e.isSinAsistencia) return false;
      const pActual = (typeof periodos !== 'undefined' && Array.isArray(periodos) && periodos[0]) ? periodos[0] : null;
      const fechasPeriodo = (e._fechasRegularizar || []).filter(f => {
        if (!pActual) return true;
        return f.fecha >= pActual.inicio && f.fecha <= pActual.fin;
      });
      return fechasPeriodo.length > 0;
    }
    if (filtroAsistenciaActual === 'ausente' && (e._entradaHoy || e.isVisitante || e.isSinAsistencia)) return false;
    if (filtroAsistenciaActual === 'tardanza' && !e._tard) return false;
    if (filtroAsistenciaActual === 'almuerzo_si') {
      if (e.isVisitante) {
        // Permitir visitante/extra
      } else {
        const esPresenteOAlm = e._entradaHoy || e.isSinAsistencia;
        if (!esPresenteOAlm || (e._almuerzoHoy !== 'SI' && e._almuerzoHoy !== 'PLANTA')) return false;
      }
    }
    if (filtroAsistenciaActual === 'almuerzo_no') {
      const esPresenteOAlm = e._entradaHoy || e.isSinAsistencia;
      if (!esPresenteOAlm || (e._almuerzoHoy !== 'NO' && e._almuerzoHoy !== 'FUERA')) return false;
    }
    if (filtroAsistenciaActual === 'salieron' && !e._salidaHoy) return false;
    if (filtroAsistenciaActual === 'sin_salida' && (!e._entradaHoy || e._salidaHoy)) return false;
    return true;
  });

  if ($('searchResultCount')) {
    $('searchResultCount').textContent = data.length;
  }
  if ($('searchTotalCount')) {
    $('searchTotalCount').textContent = (window._asisData || []).length;
  }
  // El contador solo aporta cuando la búsqueda o el filtro dejan menos que el total ("Todos" ya muestra el total)
  if ($('searchCounterBadge')) {
    $('searchCounterBadge').style.display = data.length < (window._asisData || []).length ? '' : 'none';
  }

  // Mantener orden alfabético respetando dirección de ordenamiento
  const mult = (typeof _sortAsisDir !== 'undefined' && _sortAsisDir === 'desc') ? -1 : 1;
  data.sort((a, b) => mult * (a.nombre || '').localeCompare(b.nombre || '', 'es', { sensitivity: 'base' }));
  if (!data.length) {
    $('asistenciaTablaContainer').innerHTML = '<div class="empty-state" style="padding:45px 20px; text-align:center;"><i class="fas fa-users-slash" style="font-size:32px; color:#cbd5e1; margin-bottom:12px;"></i><p style="color:#64748b; font-weight:600; font-size:13px;">No hay colaboradores que coincidan con el filtro seleccionado</p></div>';
    return;
  }

  let totalVisible = data.length;
  let countEntradas = data.filter(e => e._entradaHoy).length;
  let countSalidas = data.filter(e => e._salidaHoy).length;
  let countAlmPlanta = data.reduce((acc, e) => {
    if (e.isVisitante) return acc + (parseInt(e.cantidad, 10) || 1);
    const esPresenteOAlm = e._entradaHoy || (typeof esEmpleadoSoloAlmuerzo === 'function' && esEmpleadoSoloAlmuerzo(e)) || e.isSinAsistencia;
    if (esPresenteOAlm && (e._almuerzoHoy === 'SI' || e._almuerzoHoy === 'PLANTA')) {
      return acc + 1;
    }
    return acc;
  }, 0);
  let countCampoVis = data.filter(e => {
    let modoStr = (e._modo || '').toUpperCase();
    return modoStr.includes('CAMPO') || (e.registros || []).some(r => r.modo === 'CAMPO' && r.fecha === hoy);
  }).length;
  let countExtrasAut = data.filter(e => {
    let extStr = (e._extras || '').toUpperCase();
    return extStr.includes('AUTORIZADO') || extStr.includes('CAMPO');
  }).length;

  const sortIcon = (typeof _sortAsisDir !== 'undefined' && _sortAsisDir === 'desc') ? 'fa-sort-alpha-up-alt' : 'fa-sort-alpha-down';
  const colDefs = {
    'Empleado': {
      header: `<th onclick="sortAsistencia('nombre')" style="cursor:pointer; background:#f8fafc; color:#1e293b; border-bottom:2px solid #2563eb; position:sticky; left:0; z-index:30;" title="Clic para alternar orden alfabético"><i class="fas fa-user-tie" style="color:#2563eb; margin-right:6px;"></i> Colaborador <i class="fas ${sortIcon}" style="color:#2563eb; font-size:10px; margin-left:4px;"></i></th>`,
      body: e => {
        const pAct = (typeof periodos !== 'undefined' && Array.isArray(periodos) && periodos[0]) ? periodos[0] : null;
        const listAct = (e._fechasRegularizar || []).filter(f => !pAct || (f.fecha >= pAct.inicio && f.fecha <= pAct.fin));
        const cantReg = listAct.length;
        const targetF = cantReg > 0 ? listAct[0].fecha : '';
        const badgeReg = cantReg > 0
          ? `<button type="button" onclick="event.stopPropagation(); window.irADetalleFecha('${e.id}', '${targetF}')" title="${cantReg} fecha(s) por regularizar en período actual. Clic para ir directamente al registro del ${targetF}" style="background:#fff7ed; color:#c2410c; border:1px solid #fed7aa; border-radius:5px; padding:1.5px 6px; font-size:11px; font-weight:800; margin-left:6px; display:inline-flex; align-items:center; gap:3px; cursor:pointer;"><i class="fas fa-calendar-times" style="font-size:9px;"></i> ${cantReg} pend.</button>`
          : '';
        return `<td><div class="employee-cell">${photoCell(e)}<div><strong style="color:#0f172a; font-size:12.5px;">${escapeHtml(e.nombre)}</strong>${badgeReg}${e.id && !e.isVisitante ? `<div style="font-size:11px; color:#64748b; font-weight:600; margin-top:1px;"><i class="fas fa-id-badge" style="font-size:9.5px; color:#6366f1;"></i> ID: ${escapeHtml(e.id)}</div>` : ''}</div></div></td>`;
      },
      footer: `<td><strong style="color:#38bdf8; font-size:12px; display:inline-flex; align-items:center; gap:5px;"><i class="fas fa-users" style="color:#38bdf8;"></i> TOTALES (${totalVisible})</strong></td>`
    },
    'Área': {
      header: `<th style="background:#f8fafc; color:#475569; border-bottom:2px solid #64748b;"><i class="fas fa-building" style="color:#64748b; margin-right:5px;"></i> Área</th>`,
      body: e => `<td><span class="rep-asis-chip"><i class="fas fa-briefcase" style="font-size:9px; color:#94a3b8;"></i> ${escapeHtml(e.area || '—')}</span></td>`,
      footer: `<td style="color:#5b6b82;">—</td>`
    },
    'Regularización': {
      header: `<th style="background:#fff7ed; color:#c2410c; border-bottom:2px solid #ea580c;"><i class="fas fa-calendar-times" style="color:#ea580c; margin-right:5px;"></i> Fechas por Regularizar</th>`,
      body: e => {
        const pAct = (typeof periodos !== 'undefined' && Array.isArray(periodos) && periodos[0]) ? periodos[0] : null;
        const list = (e._fechasRegularizar || []).filter(f => !pAct || (f.fecha >= pAct.inicio && f.fecha <= pAct.fin));
        if (!list.length) return `<td style="text-align:center;"><span style="color:#10b981; font-weight:600; font-size:11px; display:inline-flex; align-items:center; gap:4px;"><i class="fas fa-check-circle" style="font-size:10px;"></i> Al día</span></td>`;
        const chips = list.slice(0, 3).map(f => `
          <button type="button" 
                  onclick="event.stopPropagation(); window.irADetalleFecha('${e.id}', '${f.fecha}')" 
                  class="btn-chip-regularizar-tabla" 
                  title="Clic para ir directamente a la fecha ${f.fecha} (${f.motivo}) en el período actual">
            <i class="fas fa-calendar-day" style="color: #ea580c; font-size: 9.5px;"></i>
            <span>${f.label}</span>
            <span style="background: #ffedd5; color: #c2410c; padding: 1px 4px; border-radius: 3px; font-size: 11px; font-weight: 700;">${f.motivo}</span>
          </button>
        `).join(' ');
        const mas = list.length > 3 
          ? `<button type="button" onclick="event.stopPropagation(); window.irADetalleFecha('${e.id}', '${list[3].fecha}')" class="btn-chip-regularizar-tabla" style="background:#fff7ed; color:#ea580c;" title="Ver ${list.length - 3} fechas más">+${list.length - 3} más</button>` 
          : '';
        return `<td><div style="display:flex; align-items:center; gap:5px; flex-wrap:wrap;"><button type="button" onclick="event.stopPropagation(); window.irADetalleFecha('${e.id}', '${list[0].fecha}')" class="pill warn" style="background:#ffedd5; color:#c2410c; font-weight:800; font-size:11px; border:1px solid #fed7aa; cursor:pointer;" title="Clic para ir a la primera fecha pendiente (${list[0].fecha})"><i class="fas fa-calendar-times"></i> ${list.length}</button> ${chips} ${mas}</div></td>`;
      },
      footer: `<td><span class="rep-badge-pill" style="background:#334155; color:#fdba74; border:1px solid #475569;"><i class="fas fa-calendar-times" style="font-size:9px;"></i> ${data.filter(e => {
        const pAct = (typeof periodos !== 'undefined' && Array.isArray(periodos) && periodos[0]) ? periodos[0] : null;
        return (e._fechasRegularizar || []).filter(f => !pAct || (f.fecha >= pAct.inicio && f.fecha <= pAct.fin)).length > 0;
      }).length} Pend.</span></td>`
    },
    'Entrada': {
      header: `<th style="background:#ecfdf5; color:#047857; border-bottom:2px solid #047857; text-align:center;"><i class="fas fa-sign-in-alt" style="color:#047857; margin-right:5px;"></i> Entrada</th>`,
      body: e => `<td style="text-align:center;">${e._eH}</td>`,
      footer: `<td style="text-align:center;"><span class="rep-badge-pill" style="background:#064e3b; color:#4ade80; border:1px solid #047857;"><i class="fas fa-sign-in-alt" style="font-size:9.5px;"></i> ${countEntradas} Entradas</span></td>`
    },
    'Salida': {
      header: `<th style="background:#f0f9ff; color:#0284c7; border-bottom:2px solid #0284c7; text-align:center;"><i class="fas fa-sign-out-alt" style="color:#0284c7; margin-right:5px;"></i> Salida</th>`,
      body: e => `<td style="text-align:center;">${e._sH}</td>`,
      footer: `<td style="text-align:center;"><span class="rep-badge-pill" style="background:#0c4a6e; color:#38bdf8; border:1px solid #0284c7;"><i class="fas fa-sign-out-alt" style="font-size:9.5px;"></i> ${countSalidas} Salidas</span></td>`
    },
    'Modo': {
      header: `<th style="background:#ecfeff; color:#0891b2; border-bottom:2px solid #0891b2; text-align:center;"><i class="fas fa-laptop-house" style="color:#0891b2; margin-right:5px;"></i> Modo</th>`,
      body: e => `<td style="text-align:center;">${e._modo}</td>`,
      footer: `<td style="text-align:center;"><span class="rep-badge-pill" style="background:#164e63; color:#67e8f9; border:1px solid #0891b2;"><i class="fas fa-truck-pickup" style="font-size:9.5px;"></i> ${countCampoVis} Campo</span></td>`
    },
    'Extras': {
      header: `<th style="background:#eff6ff; color:#1d4ed8; border-bottom:2px solid #1d4ed8; text-align:center;"><i class="fas fa-bolt" style="color:#1d4ed8; margin-right:5px;"></i> Extras</th>`,
      body: e => `<td style="text-align:center;">${e._extras}</td>`,
      footer: `<td style="text-align:center;"><span class="rep-badge-pill" style="background:#1e3a8a; color:#93c5fd; border:1px solid #1d4ed8;"><i class="fas fa-bolt" style="font-size:9.5px;"></i> ${countExtrasAut} Aut.</span></td>`
    },
    'Estado': {
      header: `<th style="background:#f0fdf4; color:#15803d; border-bottom:2px solid #15803d; text-align:center;"><i class="fas fa-shield-alt" style="color:#15803d; margin-right:5px;"></i> Estado</th>`,
      body: e => `<td style="text-align:center;">${e._est}</td>`,
      footer: `<td style="text-align:center; color:#5b6b82;">—</td>`
    },
    'Razón Ausencia': {
      header: `<th style="background:#faf5ff; color:#7c3aed; border-bottom:2px solid #7c3aed; text-align:center;"><i class="fas fa-file-signature" style="color:#7c3aed; margin-right:5px;"></i> Razón Ausencia</th>`,
      body: e => `<td style="text-align:center;">${e._ausencia}</td>`,
      footer: `<td style="text-align:center; color:#5b6b82;">—</td>`
    },
    'Almuerzo': {
      header: `<th style="background:#f0f9ff; color:#0284c7; border-bottom:2px solid #0284c7; text-align:center;"><i class="fas fa-utensils" style="color:#0284c7; margin-right:5px;"></i> Almuerzo</th>`,
      body: e => `<td style="text-align:center;">${e._toggle}</td>`,
      footer: `<td style="text-align:center;"><span class="rep-badge-pill" style="background:#713f12; color:#fde047; border:1px solid #a16207;"><i class="fas fa-utensils" style="font-size:9.5px;"></i> ${countAlmPlanta} Planta</span></td>`
    }
  };

  const activeColsMap = {
    'todos': ['Empleado', 'Área', 'Entrada', 'Salida', 'Extras', 'Estado', 'Almuerzo'],
    'presente': ['Empleado', 'Área', 'Entrada', 'Extras', 'Estado', 'Almuerzo'],
    'sin_marcar': ['Empleado', 'Área', 'Estado', 'Almuerzo'],
    'en_campo': ['Empleado', 'Área', 'Entrada', 'Salida', 'Extras', 'Estado', 'Almuerzo'],
    'vacaciones': ['Empleado', 'Área', 'Estado'],
    'permisos': ['Empleado', 'Área', 'Entrada', 'Salida', 'Estado', 'Almuerzo'],
    'por_regularizar': ['Empleado', 'Área', 'Regularización', 'Entrada', 'Salida', 'Estado', 'Almuerzo'],
    'ausente': ['Empleado', 'Área', 'Estado', 'Almuerzo'],
    'tardanza': ['Empleado', 'Área', 'Entrada', 'Extras', 'Estado', 'Almuerzo'],
    'almuerzo_si': ['Empleado', 'Área', 'Estado', 'Almuerzo'],
    'almuerzo_no': ['Empleado', 'Área', 'Estado', 'Almuerzo'],
    'salieron': ['Empleado', 'Área', 'Salida', 'Extras', 'Estado', 'Almuerzo'],
    'sin_salida': ['Empleado', 'Área', 'Entrada', 'Salida', 'Extras', 'Estado', 'Almuerzo']
  };

  const activeCols = activeColsMap[filtroAsistenciaActual] || activeColsMap['todos'];

  let headersHtml = activeCols.map(c => colDefs[c].header).join('');
  let html = `<table class="employee-table table-compact"><thead><tr>${headersHtml}</tr></thead><tbody>`;

  html += data.map(e => {
    // data-label: en móvil cada fila se muestra como tarjeta y la celda lleva su propio título
    let cellsHtml = activeCols.map(c => colDefs[c].body(e).replace('<td', `<td data-label="${c}"`)).join('');
    const pAct = (typeof periodos !== 'undefined' && Array.isArray(periodos) && periodos[0]) ? periodos[0] : null;
    const fechasPeriodoAct = (e._fechasRegularizar || []).filter(f => !pAct || (f.fecha >= pAct.inicio && f.fecha <= pAct.fin));
    const targetFecha = fechasPeriodoAct.length > 0 ? fechasPeriodoAct[0].fecha : '';
    const clickHandler = (filtroAsistenciaActual === 'por_regularizar' && targetFecha)
      ? `window.irADetalleFecha('${e.id}', '${targetFecha}')`
      : `mostrarDetalle('${e.id}')`;
    return `<tr onclick="${clickHandler}" style="cursor:pointer;">${cellsHtml}</tr>`;
  }).join('');

  let footerCellsHtml = activeCols.map(c => colDefs[c].footer).join('');
  let footerHtml = `<tr class="rep-totals-row">${footerCellsHtml}</tr>`;

  html += `</tbody><tfoot>${footerHtml}</tfoot></table>`;
  $('asistenciaTablaContainer').innerHTML = html;
}

// Permiso personal: solo por horas y con aprobación del jefe (módulo Permisos, 2026-11-25). El panel ya no lo
// registra por día completo; los días que ya lo tienen se siguen viendo y editando.
function bloquearPersonalPorDia(tipo, registrosDia) {
  if (tipo !== 'PERMISO_PERSONAL') return false;
  if ((registrosDia || []).some(r => String(r.tipo || '').toUpperCase() === 'PERMISO_PERSONAL')) return false;
  mostrarToast('El permiso personal es solo por horas: el colaborador lo pide en la app (Permisos) y lo aprueba su jefe.', 'error');
  return true;
}

window.guardarRazonAusenciaGlobal = async function (empleadoId, valorSeleccionado) {
  if (!valorSeleccionado) return;
  let razonFinal = valorSeleccionado;
  if (valorSeleccionado === 'Otro') {
    let otra = prompt("Ingrese la razón de la ausencia:");
    if (!otra) {
      cargarAsistencia(); // Refresh UI if cancelled
      return;
    }
    razonFinal = otra;
  }

  const mappedTipo = mapRazonAusenciaATipo(razonFinal);
  if (bloquearPersonalPorDia(mappedTipo, (empCache.find(x => x.id === empleadoId)?.registros || []).filter(r => r.fecha === hoy))) {
    cargarAsistencia();
    return;
  }

  // OPTIMISTIC UPDATE
  const emp = empCache.find(x => x.id === empleadoId);
  let originalRegs = null;
  if (emp) {
    originalRegs = JSON.parse(JSON.stringify(emp.registros || []));
    if (!emp.registros) emp.registros = [];
    let fReg = emp.registros.find(r => {
      const t = String(r.tipo).toUpperCase();
      return t !== 'ENTRADA' && t !== 'SALIDA' && t !== 'SOLO_ALMUERZO' && r.fecha === hoy;
    });
    if (!fReg) {
      fReg = {
        id: `${empleadoId}_${mappedTipo}_${hoy}`,
        empleadoId: empleadoId,
        tipo: mappedTipo,
        fecha: hoy,
        razon_ausencia: razonFinal
      };
      emp.registros.push(fReg);
    } else {
      fReg.tipo = mappedTipo;
      fReg.razon_ausencia = razonFinal;
    }
    cargarAsistencia(); // Update UI instantly
  }

  const bgSync = $('bgSyncIndicator');
  if (bgSync) bgSync.classList.remove('hidden');
  try {
    const res = await jsonpRequest({
      accion: 'guardarRegistro',
      id: empleadoId,
      tipo: mappedTipo,
      fecha_falta: hoy,
      razon_ausencia: razonFinal
    });
    if (res.ok) {
      mostrarToast('Razón de ausencia guardada', 'success');
      // Silent background reload to keep in sync
      limpiarCachesLocales();
      cargarDatosCompletos(true, true).then(() => {
        cargarAsistencia();
      }).catch(err => console.error("Error al recargar datos en segundo plano:", err));
    } else {
      mostrarToast(res.error || 'Error al guardar', 'error');
      // Revert optimistic update
      if (emp && originalRegs) {
        emp.registros = originalRegs;
        cargarAsistencia();
      }
    }
  } catch (e) {
    mostrarToast('Error de conexión', 'error');
    // Revert optimistic update
    if (emp && originalRegs) {
      emp.registros = originalRegs;
      cargarAsistencia();
    }
  } finally {
    if (bgSync) bgSync.classList.add('hidden');
  }
};

window.guardarRazonAusenciaFecha = async function (empleadoId, fecha, valorSeleccionado) {
  let sessionData = {};
  try { sessionData = JSON.parse(localStorage.getItem('SUPERVISOR_SESSION') || '{}'); } catch (e) { }
  const supervisorId = String(sessionData.id || '');
  if (typeof tienePermisoAdmin === 'function' && !tienePermisoAdmin()) {
    if (typeof mostrarToast === 'function') mostrarToast('No autorizado para modificar razones de ausencia.', 'error');
    return;
  }

  let razonFinal = valorSeleccionado;
  if (valorSeleccionado === 'Otro') {
    let otra = prompt("Ingrese la razón de la ausencia:");
    if (!otra) {
      const idxSel = parseInt(document.getElementById('filtroPeriodoDetalle')?.value || '0');
      mostrarDetalle(empleadoId, idxSel);
      return;
    }
    razonFinal = otra;
  }

  const mappedTipo = mapRazonAusenciaATipo(razonFinal);
  if (bloquearPersonalPorDia(mappedTipo, (empCache.find(x => x.id === empleadoId)?.registros || []).filter(r => r.fecha === fecha))) {
    mostrarDetalle(empleadoId, parseInt(document.getElementById('filtroPeriodoDetalle')?.value || '0'));
    return;
  }
  const esFechaPasada = (fecha < hoy);
  const emp = empCache.find(x => x.id === empleadoId);
  const yaArchivado = Boolean((emp?.registros || []).some(r => r.fecha === fecha && (String(r.id || '').startsWith('arch_') || r.archivado)));

  // Optimistic update of local cache
  let originalRegs = null;
  if (emp) {
    originalRegs = JSON.parse(JSON.stringify(emp.registros || []));
    if (!emp.registros) emp.registros = [];
    let fReg = emp.registros.find(r => {
      const t = String(r.tipo).toUpperCase();
      return t !== 'ENTRADA' && t !== 'SALIDA' && t !== 'ESTADO' && t !== 'SOLO_ALMUERZO' && r.fecha === fecha;
    });
    if (!fReg) {
      fReg = {
        id: `${empleadoId}_${mappedTipo}_${fecha}_000000`,
        empleadoId: empleadoId,
        tipo: mappedTipo,
        fecha: fecha,
        razon_ausencia: razonFinal
      };
      emp.registros.push(fReg);
    } else {
      fReg.tipo = mappedTipo;
      fReg.razon_ausencia = razonFinal;
    }
    // Force refresh the detail view with current period selection
    const idxSel = parseInt(document.getElementById('filtroPeriodoDetalle')?.value || '0');
    mostrarDetalle(empleadoId, idxSel);
    if (typeof filtrarTablaReportes === 'function') filtrarTablaReportes();
  }

  const bgSync = $('bgSyncIndicator');
  if (bgSync) bgSync.classList.remove('hidden');
  try {
    let res;
    if (esFechaPasada || yaArchivado) {
      // ACTUALIZAR DIRECTAMENTE EN REGISTROS (SHEETS) SIN CREAR DUPLICADO EN FIRESTORE
      if (window.FirebaseBackend && window.FirebaseBackend.actualizarRegistroGeneral) {
        res = await window.FirebaseBackend.actualizarRegistroGeneral({
          empleadoId: empleadoId,
          tipo: mappedTipo,
          fecha: fecha,
          campo: 'justificado',
          valor: 'SI',
          razon_justificac: razonFinal,
          razon_ausencia: razonFinal,
          quien_justifica: 'Supervisor'
        });
      } else {
        res = await jsonpRequest({
          accion: 'actualizarRegistroArchivado',
          empleadoId: empleadoId,
          tipo: mappedTipo,
          fecha: fecha,
          campo: 'justificado',
          valor: 'SI',
          razon_justificac: razonFinal,
          razon_ausencia: razonFinal,
          quien_justifica: 'Supervisor'
        });
      }
      if (window.FirebaseBackend && window.FirebaseBackend.eliminarRegistroFirestorePorFecha) {
        window.FirebaseBackend.eliminarRegistroFirestorePorFecha(empleadoId, fecha).catch(() => {});
      }
    } else {
      if (window.FirebaseBackend && window.FirebaseBackend.guardarRegistro) {
        res = await window.FirebaseBackend.guardarRegistro({
          id: empleadoId,
          tipo: mappedTipo,
          fecha_falta: fecha,
          razon_ausencia: razonFinal
        });
      } else {
        res = await jsonpRequest({
          accion: 'guardarRegistro',
          id: empleadoId,
          tipo: mappedTipo,
          fecha_falta: fecha,
          razon_ausencia: razonFinal
        });
      }
    }

    if (res && (res.ok || !res.error)) {
      if (typeof mostrarToast === 'function') mostrarToast('✅ Razón de ausencia guardada con éxito', 'success');
    } else {
      if (typeof mostrarToast === 'function') mostrarToast(res?.error || 'Error al guardar razón', 'error');
      // Revert optimistic update
      if (emp && originalRegs) {
        emp.registros = originalRegs;
        const idxSel = parseInt(document.getElementById('filtroPeriodoDetalle')?.value || '0');
        mostrarDetalle(empleadoId, idxSel);
      }
    }
  } catch (e) {
    if (typeof mostrarToast === 'function') mostrarToast('Error de conexión al guardar razón', 'error');
    if (emp && originalRegs) {
      emp.registros = originalRegs;
      const idxSel = parseInt(document.getElementById('filtroPeriodoDetalle')?.value || '0');
      mostrarDetalle(empleadoId, idxSel);
    }
  } finally {
    if (bgSync) bgSync.classList.add('hidden');
  }
};

let _sortAsisDir = 'asc';
function sortAsistencia(campo) {
  _sortAsisDir = _sortAsisDir === 'asc' ? 'desc' : 'asc';
  empCache.sort((a, b) => {
    let cmp = (a[campo] || '').localeCompare(b[campo] || '', 'es', { sensitivity: 'base' });
    return _sortAsisDir === 'asc' ? cmp : -cmp;
  });
  cargarAsistencia();
}
window.sortAsistencia = sortAsistencia;

// ============================================================
// GESTOR DE COLUMNAS VISIBLES
// ============================================================
const COLUMNAS_DISPONIBLES = [
  { id: 'area', label: 'Área', tipo: 'texto', cat: 'general', catLabel: 'Datos Generales', icono: 'fa-building', color: '#475569', colorBg: '#f8fafc', colorHeader: '#334155' },
  { id: 'asistencias', label: 'Asist. L-V', tipo: 'numero', cat: 'asistencia', catLabel: 'Asistencia y Puntualidad', icono: 'fa-user-check', color: '#047857', colorBg: '#ecfdf5', colorHeader: '#047857', desc: 'Días de lunes a viernes con asistencia en planta (sin sábados, domingos, feriados ni días solo en campo)' },
  { id: 'diasTrabajados', label: 'Días Trab.', tipo: 'numero', cat: 'asistencia', catLabel: 'Asistencia y Puntualidad', icono: 'fa-calendar-check', color: '#0f766e', colorBg: '#f0fdfa', colorHeader: '#0f766e', desc: 'Total de días trabajados: lunes a viernes, sábados/domingos/feriados y días en campo (sin repetir)' },
  { id: 'entradas', label: 'Entradas Reg.', tipo: 'numero', cat: 'asistencia', catLabel: 'Asistencia y Puntualidad', icono: 'fa-sign-in-alt', color: '#059669', colorBg: '#ecfdf5', colorHeader: '#059669' },
  { id: 'entradasAuto', label: 'Entradas Auto.', tipo: 'numero', cat: 'asistencia', catLabel: 'Asistencia y Puntualidad', icono: 'fa-robot', color: '#d97706', colorBg: '#fffbeb', colorHeader: '#d97706' },
  { id: 'salidas', label: 'Salidas Reg.', tipo: 'numero', cat: 'asistencia', catLabel: 'Asistencia y Puntualidad', icono: 'fa-sign-out-alt', color: '#0284c7', colorBg: '#f0f9ff', colorHeader: '#0284c7' },
  { id: 'salidasAuto', label: 'Salidas Auto.', tipo: 'numero', cat: 'asistencia', catLabel: 'Asistencia y Puntualidad', icono: 'fa-magic', color: '#7c3aed', colorBg: '#faf5ff', colorHeader: '#7c3aed' },
  { id: 'diasCampo', label: 'Días Campo', tipo: 'numero', cat: 'campo', catLabel: 'Trabajo en Campo', icono: 'fa-hard-hat', color: '#0891b2', colorBg: '#ecfeff', colorHeader: '#0891b2' },
  { id: 'faltas', label: 'Faltas', tipo: 'numero', cat: 'asistencia', catLabel: 'Asistencia y Puntualidad', icono: 'fa-calendar-times', color: '#b91c1c', colorBg: '#fef2f2', colorHeader: '#b91c1c' },
  { id: 'diasVacaciones', label: 'Vacaciones', tipo: 'numero', cat: 'permisos', catLabel: 'Permisos y Descuentos', icono: 'fa-umbrella-beach', color: '#059669', colorBg: '#ecfdf5', colorHeader: '#059669' },
  { id: 'diasJustificados', label: 'Días Justificados', tipo: 'numero', cat: 'permisos', catLabel: 'Permisos y Descuentos', icono: 'fa-shield-alt', color: '#7c3aed', colorBg: '#f5f3ff', colorHeader: '#7c3aed' },
  { id: 'diasExtras', label: 'Sáb/Dom/Fer', tipo: 'numero', cat: 'extras', catLabel: 'Horas Extraordinarias', icono: 'fa-calendar-plus', color: '#4338ca', colorBg: '#eef2ff', colorHeader: '#4338ca', desc: 'Días trabajados en sábado, domingo o feriado (no se cuentan en Asist. L-V)' },
  { id: 'atrasos', label: 'Nº Atrasos', tipo: 'numero', cat: 'asistencia', catLabel: 'Asistencia y Puntualidad', icono: 'fa-clock', color: '#d97706', colorBg: '#fffbeb', colorHeader: '#d97706' },
  { id: 'minutosAtrasos', label: 'Tiempo Atrasos', tipo: 'tiempo', cat: 'asistencia', catLabel: 'Asistencia y Puntualidad', icono: 'fa-hourglass-half', color: '#b45309', colorBg: '#fffbeb', colorHeader: '#b45309' },
  { id: 'almPlanta', label: 'Alm. Planta', tipo: 'numero', cat: 'almuerzos', catLabel: 'Almuerzos', icono: 'fa-utensils', color: '#0284c7', colorBg: '#f0f9ff', colorHeader: '#0284c7', desc: 'Días que almorzó en planta, todos los días trabajados (incluye sábados, domingos y feriados)' },
  { id: 'almFuera', label: 'Alm. Fuera', tipo: 'numero', cat: 'almuerzos', catLabel: 'Almuerzos', icono: 'fa-box', color: '#0369a1', colorBg: '#f0f9ff', colorHeader: '#0369a1', desc: 'Días que almorzó fuera (o salió antes de las 09:30)' },
  { id: 'almSinRegistro', label: 'Alm. sin reg.', tipo: 'numero', cat: 'almuerzos', catLabel: 'Almuerzos', icono: 'fa-question-circle', color: '#64748b', colorBg: '#f8fafc', colorHeader: '#64748b', desc: 'Días trabajados sin registro de almuerzo (no eligió planta ni fuera, o solo trabajo en campo sin marcar entrada). Planta + Fuera + Sin reg. = Días Trab.' },
  { id: 'puntualidad', label: 'Puntualidad', tipo: 'pct', cat: 'asistencia', catLabel: 'Asistencia y Puntualidad', icono: 'fa-chart-pie', color: '#15803d', colorBg: '#f0fdf4', colorHeader: '#15803d' },
  { id: 'permisoMedico', label: 'Permiso Médico', tipo: 'tiempo', cat: 'permisos', catLabel: 'Permisos y Descuentos', icono: 'fa-notes-medical', color: '#0d9488', colorBg: '#f0fdfa', colorHeader: '#0d9488' },
  { id: 'permisoPersonal', label: 'Permiso Personal', tipo: 'tiempo', cat: 'permisos', catLabel: 'Permisos y Descuentos', icono: 'fa-user-clock', color: '#7c3aed', colorBg: '#f5f3ff', colorHeader: '#7c3aed' },
  { id: 'tiempoPorJustificar', label: 'Por Justificar', tipo: 'tiempo', cat: 'permisos', catLabel: 'Permisos y Descuentos', icono: 'fa-question-circle', color: '#c026d3', colorBg: '#fdf4ff', colorHeader: '#c026d3' },
  { id: 'tiempoADescontar', label: 'A Descontar', tipo: 'tiempo', cat: 'permisos', catLabel: 'Permisos y Descuentos', icono: 'fa-file-invoice-dollar', color: '#be123c', colorBg: '#fff1f2', colorHeader: '#be123c' },
  { id: 'horasExtra50', label: 'H. Extra 50% (A)', tipo: 'tiempo', cat: 'extras', catLabel: 'Horas Extraordinarias', icono: 'fa-bolt', color: '#1d4ed8', colorBg: '#eff6ff', colorHeader: '#1d4ed8' },
  { id: 'horasExtra100', label: 'H. Extra 100% (B)', tipo: 'tiempo', cat: 'extras', catLabel: 'Horas Extraordinarias', icono: 'fa-fire', color: '#4338ca', colorBg: '#eef2ff', colorHeader: '#4338ca' },
  { id: 'horasCampoNormales', label: 'Campo Normal', tipo: 'tiempo', cat: 'campo', catLabel: 'Trabajo en Campo', icono: 'fa-hard-hat', color: '#0891b2', colorBg: '#ecfeff', colorHeader: '#0891b2' },
  { id: 'horasCampo50', label: 'Campo 50% (C)', tipo: 'tiempo', cat: 'campo', catLabel: 'Trabajo en Campo', icono: 'fa-tools', color: '#0e7490', colorBg: '#ecfeff', colorHeader: '#0e7490' },
  { id: 'horasCampo100', label: 'Campo 100% (D)', tipo: 'tiempo', cat: 'campo', catLabel: 'Trabajo en Campo', icono: 'fa-wrench', color: '#155e75', colorBg: '#ecfeff', colorHeader: '#155e75' },
  { id: 'totalExtras50', label: 'Total 50% (A+C)', tipo: 'tiempo', cat: 'totalesExtras', catLabel: 'Totales Extras', icono: 'fa-calculator', color: '#1e3a8a', colorBg: '#dbeafe', colorHeader: '#1e3a8a' },
  { id: 'totalExtras100', label: 'Total 100% (B+D)', tipo: 'tiempo', cat: 'totalesExtras', catLabel: 'Totales Extras', icono: 'fa-coins', color: '#312e81', colorBg: '#e0e7ff', colorHeader: '#312e81' }
];

function obtenerColumnasVisibles() {
  const saved = localStorage.getItem('columnasVisiblesReporte_v2');
  if (saved) {
    try {
      const parsed = JSON.parse(saved);
      if (Array.isArray(parsed) && parsed.length > 0) {
        ['diasCampo', 'diasVacaciones', 'diasJustificados', 'diasExtras', 'entradas', 'entradasAuto', 'salidas', 'salidasAuto'].forEach(colId => {
          if (!parsed.includes(colId)) {
            const idxAsis = parsed.indexOf('asistencias');
            if (['entradas', 'entradasAuto', 'salidas', 'salidasAuto'].includes(colId) && idxAsis > -1) {
              parsed.splice(idxAsis + 1, 0, colId);
            } else {
              const idxFaltas = parsed.indexOf('faltas');
              if (idxFaltas > -1) {
                parsed.splice(idxFaltas + 1, 0, colId);
              } else {
                parsed.push(colId);
              }
            }
          }
        });
        return parsed;
      }
    } catch (e) { }
  }
  return COLUMNAS_DISPONIBLES.map(c => c.id);
}

function guardarColumnasVisibles(columnas) {
  localStorage.setItem('columnasVisiblesReporte_v2', JSON.stringify(columnas));
}

function renderizadorSelectorColumnas() {
  const columnasVisibles = obtenerColumnasVisibles();
  const allChecked = COLUMNAS_DISPONIBLES.every(col => columnasVisibles.includes(col.id));

  let html = '';
  html += '<div style="font-weight:700;margin-bottom:6px;display:flex;align-items:center;justify-content:space-between;width:100%;font-size:11.5px;color:var(--g700);border-bottom:1px solid var(--g100);padding-bottom:6px;">';
  html += '<span>Configurar Columnas</span>';
  html += `<label style="display:flex;align-items:center;gap:4px;cursor:pointer;user-select:none;color:var(--red);"><input type="checkbox" ${allChecked ? 'checked' : ''} onchange="toggleTodasLasColumnas(this.checked)" style="cursor:pointer"> Todo</label>`;
  html += '</div>';
  html += '<div style="display:flex;flex-direction:column;gap:4px">';

  COLUMNAS_DISPONIBLES.forEach(col => {
    const isChecked = columnasVisibles.includes(col.id);
    html += `<label style="display:flex;align-items:center;gap:6px;cursor:pointer;padding:4px 6px;border-radius:6px;transition:all .2s;background:${isChecked ? 'var(--red-lt)' : 'transparent'};border:1px solid ${isChecked ? 'var(--red)' : 'transparent'}">`;
    html += `<input type="checkbox" ${isChecked ? 'checked' : ''} onchange="cambiarVisibilidadColumna('${col.id}')" style="cursor:pointer">`;
    html += `<span style="font-size:11px;font-weight:500;color:${isChecked ? 'var(--red)' : 'var(--g600)'}">${col.label}</span>`;
    html += `</label>`;
  });

  html += '</div>';
  return html;
}

window.toggleTodasLasColumnas = function (checked) {
  let columnas = [];
  if (checked) {
    columnas = COLUMNAS_DISPONIBLES.map(c => c.id);
  }
  guardarColumnasVisibles(columnas);
  filtrarTablaReportes();
};

function cambiarVisibilidadColumna(colId) {
  let columnasVisibles = obtenerColumnasVisibles();
  const idx = columnasVisibles.indexOf(colId);
  if (idx > -1) {
    columnasVisibles.splice(idx, 1);
  } else {
    columnasVisibles.push(colId);
  }
  guardarColumnasVisibles(columnasVisibles);
  filtrarTablaReportes();
}

function sortarTablaReportes(colId) {
  if (_sortReportes.col === colId) {
    _sortReportes.dir = _sortReportes.dir === 'asc' ? 'desc' : 'asc';
  } else {
    _sortReportes.col = colId;
    _sortReportes.dir = 'asc';
  }
  filtrarTablaReportes();
}

// ============================================================
// REPORTES - CÁLCULOS COMPLETOS
// ============================================================
// ==========================================
// HELPERS REPORTES: DESVINCULADOS Y EMPLEADOS
// ==========================================
window.obtenerListaEmpleadosReportes = function () {
  const incluirDesv = $('chkIncluirDesvinculadosRep')?.checked || false;
  const incluirElim = $('chkIncluirEliminadosRep')?.checked || false;
  const fCargo = ($('filtroCargoReporte')?.value || '').toLowerCase();
  const verBajas = incluirDesv || incluirElim || fCargo === 'desvinculados' || fCargo === 'eliminados';

  const baseEmps = personalDelGrupo();   // solo el grupo elegido (Empresa o Servicios externos)
  let lista = [...baseEmps];
  if (verBajas) {
    const mapaBajas = new Map();
    (window.empEliminadosCache || []).forEach(emp => {
      if (emp.migrado_a) return;   // ficha vieja pasada a otro ID (p. ej. personal externo a la serie 9000): no es una baja
      const k = String(emp.id || emp.nombre || '').trim();
      if (k) mapaBajas.set(k, { ...emp });
    });
    (window._cacheDesvinculados || []).forEach(d => {
      const k = String(d.id || d.nombre || '').trim();
      if (!k) return;
      let dNom = (d.nombre && d.nombre !== 'Sin nombre' && !d.nombre.startsWith('Colaborador (')) ? d.nombre.trim() : '';
      if (!dNom && d.id) {
        const ef = (empCache || []).find(e => String(e.id).trim() === String(d.id).trim()) || (window.empEliminadosCache || []).find(e => String(e.id).trim() === String(d.id).trim());
        if (ef && ef.nombre) dNom = ef.nombre.trim();
      }
      if (!dNom) dNom = d.nombre || (d.id ? `Colaborador (${d.id})` : 'Sin nombre');

      if (!mapaBajas.has(k)) {
        mapaBajas.set(k, {
          id: d.id,
          nombre: dNom,
          area: d.area || 'Desvinculado',
          cargo: d.cargo || 'Desvinculado',
          esEliminado: true,
          esDesvinculado: true,
          fecha_salida: d.fechaDesvinculacion || '',
          motivo_salida: d.motivo || '',
          desvinculadoPor: d.supervisor || '',
          activo: false,
          registros: d.registros || []
        });
      } else {
        const item = mapaBajas.get(k);
        item.esDesvinculado = true;
        if (dNom && (!item.nombre || item.nombre.startsWith('Colaborador'))) item.nombre = dNom;
        if (d.fechaDesvinculacion && !item.fecha_salida) item.fecha_salida = d.fechaDesvinculacion;
        if (d.motivo && !item.motivo_salida) item.motivo_salida = d.motivo;
        if (d.area && (!item.area || item.area === 'Eliminado')) item.area = d.area;
        if (d.cargo && (!item.cargo || item.cargo === 'Eliminado')) item.cargo = d.cargo;
      }
    });

    // Si aún no se cargó el historial de desvinculados de Sheets, dispararlo en background
    if ((!window._cacheDesvinculados || !window._cacheDesvinculados.length) && typeof window.cargarHistorialDesvinculados === 'function' && !window._cargandoHistorialDesvinculadosBg) {
      window._cargandoHistorialDesvinculadosBg = true;
      window.cargarHistorialDesvinculados().then(() => {
        window._cargandoHistorialDesvinculadosBg = false;
        if (typeof window.actualizarReporteInteractivo === 'function') {
          window.actualizarReporteInteractivo();
        }
      }).catch(() => { window._cargandoHistorialDesvinculadosBg = false; });
    }

    // Las bajas también van con su grupo (las de Sheets no traen tipo_personal: son de la empresa)
    const externos = grupoPersonal() === 'EXTERNOS';
    lista = lista.concat(Array.from(mapaBajas.values()).filter(b => window.esPersonalExterno(b) === externos));
  }
  return lista;
};

window.cambiarFiltroDesvinculadosReporte = function () {
  if (typeof window.actualizarReporteInteractivo === 'function') {
    window.actualizarReporteInteractivo();
  }
  if (typeof cargarReportes === 'function') {
    cargarReportes();
  }
  if (typeof window.filtrarReporteInteractivo === 'function') {
    window.filtrarReporteInteractivo();
  }
};

window.obtenerRangoFechasReportes = function () {
  const selectPeriodo = $('periodoMensual') || $('periodoMensualDash') || $('kpiDetallePeriodo');
  const idx = parseInt(selectPeriodo?.value || 0, 10);
  const listaPeriodos = (periodos && periodos.length) ? periodos : ((typeof generarPeriodos === 'function') ? generarPeriodos() : []);
  const periodo = (listaPeriodos && listaPeriodos[idx]) ? listaPeriodos[idx] : (listaPeriodos ? listaPeriodos[0] : null);

  let inpIni = $('filtroFechaReportesInicio')?.value?.trim();
  let inpFin = $('filtroFechaReportesFinalizacion')?.value?.trim();

  // Fallback a filtro individual de dashboard si aplica
  const inpDash = $('filtroFechaDashboard')?.value?.trim();
  if (!inpIni && !inpFin && inpDash) {
    inpIni = inpDash;
    inpFin = inpDash;
  }

  // Si solo se ingresó una de las dos fechas, unificar para rango de 1 solo día
  if (inpIni && !inpFin) inpFin = inpIni;
  if (!inpIni && inpFin) inpIni = inpFin;

  let R_INI = inpIni || (periodo ? periodo.inicio : '');
  let R_FIN = inpFin || (periodo ? periodo.fin : '');

  // Validar y corregir si el usuario invirtió fechas (inicio > fin)
  if (inpIni && inpFin && inpIni > inpFin) {
    const tmp = R_INI;
    R_INI = R_FIN;
    R_FIN = tmp;
    if ($('filtroFechaReportesInicio')) $('filtroFechaReportesInicio').value = R_INI;
    if ($('filtroFechaReportesFinalizacion')) $('filtroFechaReportesFinalizacion').value = R_FIN;
    if (typeof mostrarToast === 'function') {
      mostrarToast(`Rango invertido corregido: ${formatearFechaA_DMY(R_INI)} al ${formatearFechaA_DMY(R_FIN)}`, 'info');
    }
  }

  const esFiltroPersonalizado = Boolean(inpIni || inpFin);
  let labelRango = '';
  let labelCorto = '';
  if (esFiltroPersonalizado) {
    labelRango = `${formatearFechaA_DMY(R_INI)} al ${formatearFechaA_DMY(R_FIN)}`;
    labelCorto = `${R_INI} a ${R_FIN}`;
  } else if (periodo) {
    labelRango = (periodo.label || '').replace('⭐ ', '').replace(' (Actual)', '');
    labelCorto = labelRango;
  } else {
    labelRango = `${R_INI} al ${R_FIN}`;
    labelCorto = labelRango;
  }

  return {
    periodo,
    indexPeriodo: idx,
    R_INI,
    R_FIN,
    esFiltroPersonalizado,
    labelRango,
    labelCorto
  };
};

// Minutos que cargo_jornada.gs cargó a vacaciones (excedente de la bolsa, desde el 26/11/2026) entre dos fechas
function minutosAVacacionesJornada(e, desde, hasta) {
  const RJ = window.ReglasJornada;
  if (!RJ || !RJ.cargosJornadaDe) return 0;
  const c = RJ.cargosJornadaDe(e);
  return Object.keys(c.por_dia).reduce((t, f) => (f >= desde && f <= hasta ? t + (Number(c.por_dia[f].vac) || 0) : t), 0);
}

function cargarReportes() {
  const empCache = personalDelGrupo();   // solo el grupo elegido (Empresa o Servicios externos)
  const rango = window.obtenerRangoFechasReportes();
  const R_INI = rango.R_INI;
  const R_FIN = rango.R_FIN;
  const emps = (empCache && empCache.length) ? empCache : (window.empCache || []);
  if (!R_INI || !R_FIN || (!emps.length && !window.empEliminadosCache?.length && !window._cacheDesvinculados?.length)) return;

  const hoyRep = getLocalHoyStr();

  const esRegistroAutocompletado = function (r) {
    if (!r) return false;
    const disp = String(r.dispositivo || '').trim().toUpperCase();
    const razonSal = String(r.razon_salida || r.razon_salida_temprana || '').toLowerCase();
    const razonJust = String(r.razon_justificac || r.razon_ausencia || '').toLowerCase();
    const razonEnt = String(r.razon_entrada_tardia || '').toLowerCase();
    const quien = String(r.quien_justifica || r.quienJustifica || r.quien_justifica_entrada || r.quienJustificaEntrada || '').trim().toUpperCase();
    const tipo = String(r.tipo || r.tipo_salida || '').trim().toUpperCase();

    return (
      disp === 'AUTO_COMPLETAR' ||
      quien === 'SISTEMA' ||
      razonSal.includes('no registr') ||
      razonJust.includes('no registr') ||
      razonEnt.includes('no registr') ||
      tipo.includes('AUTO')
    );
  };

  let listaEmpleados = window.obtenerListaEmpleadosReportes();

  let stats = listaEmpleados.map(e => {
    let regsRango = (e.registros || []).filter(r => r.fecha >= R_INI && r.fecha <= R_FIN);
    let entradas = regsRango.filter(r => String(r.tipo || '').toUpperCase() === 'ENTRADA');
    let salidas = regsRango.filter(r => String(r.tipo || '').toUpperCase() === 'SALIDA');

    let numEntradasReg = 0;
    let numEntradasAuto = 0;
    let numSalidasReg = 0;
    let numSalidasAuto = 0;

    regsRango.forEach(r => {
      const tipo = String(r.tipo || '').toUpperCase();
      if (tipo === 'ENTRADA') {
        if (esRegistroAutocompletado(r)) {
          numEntradasAuto++;
        } else {
          numEntradasReg++;
        }
      } else if (tipo === 'SALIDA') {
        if (esRegistroAutocompletado(r)) {
          numSalidasAuto++;
        } else {
          numSalidasReg++;
        }
      }
    });

    // Delimitar evaluación de días hábiles si el colaborador tiene fecha de ingreso o salida
    const fSalida = (e.fecha_salida || e.fechaDesvinculacion) ? (normalizarFechaStr(e.fecha_salida || e.fechaDesvinculacion) || e.fecha_salida) : null;
    let finEvalEmp = (R_FIN < hoyRep) ? R_FIN : hoyRep;
    if (fSalida && fSalida < finEvalEmp) {
      finEvalEmp = fSalida;
    }
    let iniEvalEmp = R_INI;
    const fInicioEfectivo = (typeof obtenerFechaInicioEfectivaEmpleado === 'function')
      ? obtenerFechaInicioEfectivaEmpleado(e, R_INI)
      : (e.fecha_ingreso || R_INI);
    if (fInicioEfectivo && fInicioEfectivo > R_INI) {
      iniEvalEmp = fInicioEfectivo;
    }
    let diasLaborables = (iniEvalEmp <= finEvalEmp) ? obtenerDiasHabiles(iniEvalEmp, finEvalEmp) : [];
    let diasLaborablesTotal = diasLaborables;

    // Sets para contabilizar con precisión cada jornada sin falsos positivos de falta
    let diasAsistidosPlantaSet = new Set();
    let diasCampoSet = new Set();
    let diasVacacionesSet = new Set();
    let diasJustificadosSet = new Set();
    let diasExtrasSet = new Set();
    let diasFaltasSet = new Set();

    // ATRASOS + ALMUERZO + PUNTUALIDAD (atrasos se calculan y descuentan dentro del loop diario abajo)
    let atrasos = 0;
    let minutosAtrasos = 0;
    let almPlanta = 0, almFuera = 0;

    const resAlm = calcularAlmuerzosPeriodo(e, R_INI, R_FIN);
    almPlanta = resAlm.almPlanta;
    almFuera = resAlm.almFuera;
    let puntualidad = 0;

    // HORAS EXTRAS Y CAMPO LOGIC
    let horasExtra50 = 0;
    let horasExtra100 = 0;
    let horasCampoNormales = 0;
    let horasCampo50 = 0;
    let horasCampo100 = 0;

    let totalTiempoPersonal = 0;
    let totalTiempoMedico = 0;
    let totalTiempoPorJustificar = 0;
    let totalDescuentoBruto = 0;
    const esPasanteEmp = (typeof esEmpleadoPasante === 'function') && esEmpleadoPasante(e);

    // Generar lista de todas las fechas en el rango R_INI a R_FIN
    let todasLasFechas = [];
    let currDate = new Date(R_INI + 'T00:00:00');
    let endDate = new Date(R_FIN + 'T00:00:00');
    while (currDate <= endDate) {
      todasLasFechas.push(currDate.toISOString().split('T')[0]);
      currDate.setDate(currDate.getDate() + 1);
    }

    todasLasFechas.forEach(fecha => {
      if (fSalida && fecha > fSalida) return;
      if (iniEvalEmp && fecha < iniEvalEmp) return;
      const regsDia = (e.registros || []).filter(r => r.fecha === fecha);
      const dayOfWeek = new Date(fecha + 'T12:00:00').getDay();
      const esFestivo = (typeof esFeriadoODomingo === 'function' ? esFeriadoODomingo(fecha) : false) || (dayOfWeek === 6 || dayOfWeek === 0);
      const esLaborable = !esFestivo;
      const esHoyOFuturo = fecha >= hoyRep;

      // 1. Detectar trabajo en Campo
      const esCampoHoy = regsDia.some(r => {
        const tipo = String(r.tipo || r.tipo_salida || '').toUpperCase();
        const modo = String(r.modo || '').toUpperCase();
        const razAus = String(r.razon_ausencia || '').toLowerCase();
        const razJust = String(r.razon_justificac || '').toLowerCase();
        const razSal = String(r.razon_salida || r.razon_salida_temprana || '').toLowerCase();
        const aut = String(r.autoriza || '').toUpperCase();
        const estado = String(r.estado || '').toUpperCase();
        return tipo.includes('CAMPO') || modo === 'CAMPO' || estado.includes('CAMPO') ||
               razAus.includes('campo') || razJust.includes('campo') || razSal.includes('campo') ||
               aut.includes('CAMPO');
      });

      // 2. Detectar Vacaciones
      const esVacacionHoy = regsDia.some(r => {
        const tipo = String(r.tipo || r.tipo_salida || '').toUpperCase();
        const razAus = String(r.razon_ausencia || '').toLowerCase();
        const razJust = String(r.razon_justificac || '').toLowerCase();
        return tipo.includes('VACAC') || razAus.includes('vacac') || razJust.includes('vacac');
      });

      // 3. Detectar Asistencia presencial en Planta y general
      const tieneEntradaPlanta = regsDia.some(r => {
        const tipo = String(r.tipo || '').toUpperCase();
        return ['ENTRADA', 'RETORNO_CAMPO'].includes(tipo) && String(r.modo || '').toUpperCase() !== 'CAMPO';
      });
      const tieneAsistenciaHoy = regsDia.some(r => ['ENTRADA', 'SALIDA', 'RETORNO_CAMPO', 'SALIDA_CAMPO', 'ENTRADA_CAMPO'].includes(String(r.tipo || '').toUpperCase()));

      // 4. Detectar Justificación
      const isJustificado = regsDia.some(r => {
        const tipo = String(r.tipo || r.tipo_salida || '').toUpperCase();
        const razAus = String(r.razon_ausencia || '').trim();
        const razJust = String(r.razon_justificac || '').trim();
        if (tieneAsistenciaHoy && (tipo.includes('VACAC') || razAus.toUpperCase().includes('VACAC'))) return false;
        if (r.justificado === 'SI' || r.justificado === true || r.justificada === 'SI' || r.justificada === true) return true;
        if (razAus !== '' && razAus !== '—' && razAus !== '-') return true;
        if (razJust !== '' && razJust !== '—' && razJust !== '-') return true;
        if (['PERMISO_MEDICO', 'PERMISO_PERSONAL', 'CALAMIDAD_DOMESTICA', 'SALIDA_JUSTIFICADA', 'CUMPLEAÑOS', 'CUMPLEANOS'].includes(tipo)) return true;
        if (r.razon_salida_temprana && ['permiso_medico', 'cumpleanos', 'permiso_personal', 'salida_justificada'].includes(r.razon_salida_temprana)) return true;
        if (tipo && !['ENTRADA', 'SALIDA', 'ESTADO', 'SOLO_ALMUERZO', 'RETORNO_CAMPO', 'SALIDA_CAMPO'].includes(tipo)) return true;
        return false;
      });

      // Clasificación de la jornada en Sets
      if (esCampoHoy) {
        diasCampoSet.add(fecha);
      }
      if (tieneAsistenciaHoy || esCampoHoy) {
        if (esFestivo) {
          diasExtrasSet.add(fecha);
        } else {
          if (tieneEntradaPlanta || (!esCampoHoy && tieneAsistenciaHoy)) {
            diasAsistidosPlantaSet.add(fecha);
          }
        }
      } else if (esVacacionHoy) {
        if (esLaborable) diasVacacionesSet.add(fecha);
      } else if (isJustificado) {
        if (esLaborable) diasJustificadosSet.add(fecha);
      } else {
        if (esLaborable && !esHoyOFuturo) {
          diasFaltasSet.add(fecha);
        }
      }

      if (regsDia.length === 0) {
        return;
      }

      let primerReg = regsDia.find(r => r.tipo === 'ENTRADA' || r.tipo === 'RETORNO_CAMPO' || r.tipo === 'ENTRADA_CAMPO' || String(r.tipo || '').toUpperCase() === 'ENTRADA_CAMPO');
      let atrasoMinsHoy = 0;
      if (primerReg && !esPasanteEmp && !esFestivo) {
        let mE = obtenerMinutos(primerReg.hora || primerReg.timestamp);
        let refEntrada = esFestivo ? 420 : refEntradaDe(e, fecha);
        atrasoMinsHoy = window.ReglasJornada.atrasoNeto(e.id, fecha, mE, refEntrada);
      }

      let periodosDia = [];
      let entradaPendiente = null;

      let sortedRegs = [...regsDia].sort((a, b) => {
        if (a.timestamp && b.timestamp) return (window.compararRegistros ? window.compararRegistros(a, b) : String(a.timestamp).localeCompare(String(b.timestamp)));
        return String(a.hora || '').localeCompare(String(b.hora || ''));
      });

      sortedRegs.forEach(r => {
        const tipo = String(r.tipo || '').toUpperCase();
        if (tipo === 'ENTRADA' || tipo === 'RETORNO_CAMPO' || tipo === 'ENTRADA_CAMPO') {
          entradaPendiente = r;
        } else if (tipo === 'SALIDA' || tipo === 'SALIDA_CAMPO' || tipo === 'SALIDA_PASANTE' || r.tipo_salida === 'SALIDA_PASANTE' || r.razon_salida === 'salida_pasante') {
          if (entradaPendiente) {
            periodosDia.push({ entrada: entradaPendiente, salida: r });
            entradaPendiente = null;
          } else {
            periodosDia.push({ entrada: null, salida: r });
          }
        }
      });
      if (entradaPendiente) periodosDia.push({ entrada: entradaPendiente, salida: null });

      let minutosTrabajadosHoy = 0;
      let tiempoPersonalHoy = 0;
      let tiempoMedicoHoy = 0;
      let tiempoJustificarHoy = 0;

      const hasCumpleanos = regsDia.some(r => {
        const raz = String(r.razon_ausencia || '').toLowerCase();
        const tip = String(r.tipo || r.tipo_salida || '').toUpperCase();
        return raz.includes('cumplea') || raz.includes('cumplean') || tip.includes('CUMPLE');
      });

      let ultimoSalidaMins = null;
      let ultimoSalidaReg = null;
      let processedLunchGap = false;

      periodosDia.forEach(p => {
        if (!p.entrada || !p.salida) return;
        let mE = obtenerMinutos(p.entrada.hora || p.entrada.timestamp);
        let mS = obtenerMinutos(p.salida.hora || p.salida.timestamp);
        if (mE === null || mS === null || mS <= mE) return;

        let duracion = mS - mE;
        minutosTrabajadosHoy += duracion;

        if (ultimoSalidaMins !== null && mE > ultimoSalidaMins) {
          let gap = mE - ultimoSalidaMins;
          if (!processedLunchGap && ultimoSalidaMins >= 690 && ultimoSalidaMins <= 870) {
            let lunchMins = Math.min(45, gap);
            gap -= lunchMins;
            processedLunchGap = true;
          }
          if (gap > 0) {
            let clasif = clasificarGap(ultimoSalidaReg, gap);
            if (clasif.tipo === 'medico') {
              tiempoMedicoHoy += gap;
            } else if (clasif.tipo === 'personal') {
              tiempoPersonalHoy += gap;
            } else {
              tiempoJustificarHoy += gap;
            }
          }
        }
        ultimoSalidaMins = mS;
        ultimoSalidaReg = p.salida;
      });

      let netWorked = minutosTrabajadosHoy;
      { const dsc = descansoDia(fecha, periodosDia, e.id, esFestivo, undefined, netWorked > 240 ? ALMUERZO_MIN : 0); if (dsc !== null) netWorked -= dsc; else if (netWorked > 240) netWorked -= ALMUERZO_MIN; } // regla anterior: sábado, domingo, feriado

      // Horas extras independientes (no compensan faltantes): reglas compartidas con el detalle
      let autorizado = Boolean(autorizacionExtrasDia(e, regsDia));

      let extraMins50Acum = 0;
      let campo50Dia = 0, extra100Dia = 0, campo100Dia = 0, madrugadaDia = 0;

      periodosDia.forEach(p => {
        if (!p.entrada || !p.salida) return;
        let mE = obtenerMinutos(p.entrada.hora || p.entrada.timestamp);
        let mS = obtenerMinutos(p.salida.hora || p.salida.timestamp);
        if (mS !== null) mS = salidaParaExtras(mS, p.salida, regsDia, esFestivo); // salida sin registrar: extras por confirmar
        if (mE === null || mS === null || mS <= mE) return;
        let duracion = mS - mE;
        let enCampo = p.entrada.modo === 'CAMPO' || p.salida.modo === 'CAMPO';

        if (esFestivo) {
          if (enCampo) {
            if (autorizado) campo100Dia += duracion;
          } else {
            if (autorizado) extra100Dia += duracion;
          }
        } else {
          let H_INI = refEntradaDe(e, fecha), H_FIN = refSalidaDe(e, fecha);
          const noche = minutosMadrugada(fecha, mE, mS); // 00:00–06:00: al 100 %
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
        // Sábado, domingo y feriado: todo al 100 %, menos el almuerzo (30 min; ver almuerzoFinSemana)
        ({ h100: extra100Dia, hC100: campo100Dia } = descontarAlmuerzo100(fecha, periodosDia, extra100Dia, campo100Dia));
      } else {
        // 50 %: solo si el día supera 45 min; oficina con tope de 120, campo sin tope
        const rep50 = repartirExtra50(extraMins50Acum, campo50Dia, madrugadaDia);
        horasExtra50 += rep50.oficina;
        horasCampo50 += rep50.campo;
      }
      horasExtra100 += extra100Dia;
      horasCampo100 += campo100Dia;

      // Sumar permisos asignados manualmente
      const regPermiso = regsDia.find(r => r.tipo === 'ENTRADA') || regsDia.find(r => r.tiempo_justificado_mins || r.permiso_personal_mins || r.permiso_medico_mins) || regsDia[0];
      const persMins = regPermiso ? Number(regPermiso.permiso_personal_mins || 0) : 0;
      const medMins = regPermiso ? Number(regPermiso.permiso_medico_mins || 0) : 0;
      const justMins = regPermiso ? Number(regPermiso.tiempo_justificado_mins || 0) : 0;
      tiempoPersonalHoy += persMins;
      tiempoMedicoHoy += medMins;
      let tiempoJustificadoHoy = justMins + (hasCumpleanos ? 240 : 0);

      if ((isJustificado && !tieneAsistenciaHoy) || esCampoHoy || esHoyOFuturo || esPasanteEmp) {
        tiempoJustificarHoy = 0;
      } else {
        let netWorkedOrdinario = (typeof calcularNetWorkedOrdinario === 'function') ? calcularNetWorkedOrdinario(periodosDia, esFestivo, fecha, e.id) : netWorked;
        let missingMinutes = esFestivo ? 0 : Math.max(0, 480 - netWorkedOrdinario);
        let totalPermisosHoy = tiempoPersonalHoy + tiempoMedicoHoy + tiempoJustificadoHoy;
        let unaccountedMissing = Math.max(0, missingMinutes - totalPermisosHoy);
        tiempoJustificarHoy += unaccountedMissing;
        tiempoJustificarHoy = Math.max(0, tiempoJustificarHoy - tiempoJustificadoHoy);
        // Penalización por registro sin salida (no en sábado, domingo ni feriado)
        if (!esFestivo) tiempoJustificarHoy += window.ReglasJornada.penalSinSalidaDe(fecha) * contarRegistrosInconclusos(periodosDia);
      }

      // Los 45 min de almuerzo son derecho del usuario y neutros: no computan como falta ni atraso
      let minsSalidaTempranaHoy = (!esFestivo && !esPasanteEmp && ultimoSalidaMins !== null && ultimoSalidaMins < refSalidaDe(e, fecha)) ? (refSalidaDe(e, fecha) - ultimoSalidaMins) : 0;
      let missingMinutesDia = esFestivo ? 0 : Math.max(0, 480 - ((typeof calcularNetWorkedOrdinario === 'function') ? calcularNetWorkedOrdinario(periodosDia, esFestivo, fecha, e.id) : netWorked));
      if (!esFestivo && fecha >= DESCANSOS_DESDE) minsSalidaTempranaHoy = Math.min(minsSalidaTempranaHoy, missingMinutesDia);
      if (!esFestivo && (atrasoMinsHoy + minsSalidaTempranaHoy) > missingMinutesDia) {
        atrasoMinsHoy = Math.max(0, missingMinutesDia - minsSalidaTempranaHoy);
      }

      // Ajustar atrasos del día descontando permisos del día
      if (esPasanteEmp) {
        atrasoMinsHoy = 0;
      } else {
        atrasoMinsHoy = Math.max(0, atrasoMinsHoy - tiempoPersonalHoy - tiempoMedicoHoy - tiempoJustificadoHoy);
      }
      if (atrasoMinsHoy > 0) {
        atrasos++;
        minutosAtrasos += atrasoMinsHoy;
      }

      let descuentoBrutoHoy = tiempoPersonalHoy + (tiempoJustificarHoy > 0 ? Math.max(tiempoJustificarHoy, atrasoMinsHoy) : atrasoMinsHoy);
      totalDescuentoBruto += descuentoBrutoHoy;

      totalTiempoPersonal += tiempoPersonalHoy;
      totalTiempoMedico += tiempoMedicoHoy;
      totalTiempoPorJustificar += tiempoJustificarHoy;
    });

    // Detectar salidas pendientes o autocompletadas en días pasados con entrada pero sin salida registrada
    todasLasFechas.forEach(fecha => {
      if (fecha < hoyRep) {
        if (fSalida && fecha > fSalida) return;
        if (iniEvalEmp && fecha < iniEvalEmp) return;
        const regsDia = regsRango.filter(r => (typeof normalizarFechaStr === 'function' ? normalizarFechaStr(r.fecha) : r.fecha) === fecha);
        const tieneEntrada = regsDia.some(r => {
          const t = String(r.tipo || '').toUpperCase();
          return t === 'ENTRADA' || t === 'RETORNO_CAMPO' || t === 'ENTRADA_CAMPO';
        });
        const tieneSalida = regsDia.some(r => {
          const t = String(r.tipo || '').toUpperCase();
          return t === 'SALIDA' || t === 'SALIDA_CAMPO';
        });
        if (tieneEntrada && !tieneSalida) {
          const esCampoOJornadaJustificada = regsDia.some(r => {
            const t = String(r.tipo || r.tipo_salida || '').toUpperCase();
            const m = String(r.modo || r.modo_trabajo || '').toUpperCase();
            const raz = String(r.razon_ausencia || r.razon_permiso || r.razon_justificac || r.razon_salida || r.observacion || '').toUpperCase();
            const est = String(r.estado || '').toUpperCase();
            return t.includes('CAMPO') || m.includes('CAMPO') || raz.includes('CAMPO') || est.includes('CAMPO') || r.justificado === 'SI' || r.justificada === 'SI' || t.includes('JUSTIFIC');
          });
          if (!esCampoOJornadaJustificada) {
            numSalidasAuto++;
          }
        }
      }
    });

    // Días trabajados sin repetir (L-V en planta, fin de semana/feriado y campo) y almuerzos sin registrar
    const diasTrabajadosSet = new Set([...diasAsistidosPlantaSet, ...diasExtrasSet, ...diasCampoSet]);
    // Cargo «Sin asistencia»: no marca, así que no tiene faltas ni tiempo por justificar o descontar
    const noAplicaAsistencia = String(e.cargo || '').trim().toUpperCase() === 'SIN ASISTENCIA';
    let diasTotalesTrabajados = diasAsistidosPlantaSet.size + diasCampoSet.size;
    puntualidad = diasTotalesTrabajados ? (esPasanteEmp ? 100 : Math.round((1 - atrasos / diasTotalesTrabajados) * 100)) : 0;

    return {
      id: e.id,
      nombre: e.nombre,
      area: e.area,
      cargo: e.cargo || '',
      esEliminado: !!e.esEliminado,
      foto_url: e.foto_url,
      asistencias: diasAsistidosPlantaSet.size,
      diasTrabajados: diasTrabajadosSet.size,
      noAplicaAsistencia,
      diasCampo: diasCampoSet.size,
      faltas: noAplicaAsistencia ? 0 : diasFaltasSet.size,
      diasVacaciones: diasVacacionesSet.size,
      diasJustificados: diasJustificadosSet.size,
      diasExtras: diasExtrasSet.size,
      permisoMedico: totalTiempoMedico,
      permisoPersonal: totalTiempoPersonal,
      tiempoPorJustificar: noAplicaAsistencia ? 0 : esPasanteEmp ? totalTiempoPorJustificar : Math.max(0, totalTiempoPorJustificar - 240),
      tiempoADescontar: noAplicaAsistencia ? 0 : Math.max(0, (esPasanteEmp ? totalDescuentoBruto : Math.max(0, totalDescuentoBruto - 240)) - minutosAVacacionesJornada(e, R_INI, R_FIN)),
      atrasos: atrasos,
      minutosAtrasos: minutosAtrasos,
      almPlanta: almPlanta,
      almFuera: almFuera,
      almSinRegistro: noAplicaAsistencia ? 0 : Math.max(0, diasTrabajadosSet.size - almPlanta - almFuera),
      puntualidad: puntualidad,
      horasExtra50: horasExtra50,
      horasExtra100: horasExtra100,
      horasCampoNormales: horasCampoNormales,
      horasCampo50: horasCampo50,
      horasCampo100: horasCampo100,
      totalExtras50: horasExtra50 + horasCampo50,
      totalExtras100: horasExtra100 + horasCampo100,
      totalHorasExtra: (horasExtra50 + horasExtra100 + horasCampo50 + horasCampo100),
      entradas: numEntradasReg,
      entradasReg: numEntradasReg,
      entradasAuto: numEntradasAuto,
      salidas: numSalidasReg,
      salidasReg: numSalidasReg,
      salidasAuto: numSalidasAuto
    };
  });

  // Totales generales
  let totalEntradasReg = stats.reduce((s, r) => s + (r.entradas || 0), 0);
  let totalEntradasAuto = stats.reduce((s, r) => s + (r.entradasAuto || 0), 0);
  let totalSalidasReg = stats.reduce((s, r) => s + (r.salidas || 0), 0);
  let totalSalidasAuto = stats.reduce((s, r) => s + (r.salidasAuto || 0), 0);

  if ($('repEntradasReg')) $('repEntradasReg').textContent = totalEntradasReg;
  if ($('repEntradasAuto')) $('repEntradasAuto').textContent = totalEntradasAuto;
  if ($('repSalidasReg')) $('repSalidasReg').textContent = totalSalidasReg;
  if ($('repSalidasAuto')) $('repSalidasAuto').textContent = totalSalidasAuto;

  let totalFaltas = stats.reduce((s, r) => s + r.faltas, 0);
  let totalDiasCampo = stats.reduce((s, r) => s + (r.diasCampo || 0), 0);
  let totalDiasVacaciones = stats.reduce((s, r) => s + (r.diasVacaciones || 0), 0);
  let totalDiasJustificados = stats.reduce((s, r) => s + (r.diasJustificados || 0), 0);
  let totalDiasExtras = stats.reduce((s, r) => s + (r.diasExtras || 0), 0);
  let totalPermisoMedico = stats.reduce((s, r) => s + r.permisoMedico, 0);
  let totalPermisoPersonal = stats.reduce((s, r) => s + r.permisoPersonal, 0);
  let totalAtrasos = stats.reduce((s, r) => s + r.atrasos, 0);
  let totalTiempoPorJustificar = stats.reduce((s, r) => s + r.tiempoPorJustificar, 0);
  let totalTiempoADescontar = stats.reduce((s, r) => s + r.tiempoADescontar, 0);
  let totalHorasExtra50 = stats.reduce((s, r) => s + r.horasExtra50, 0);
  let totalHorasExtra100 = stats.reduce((s, r) => s + r.horasExtra100, 0);
  let totalHorasCampoNormales = stats.reduce((s, r) => s + r.horasCampoNormales, 0);
  let totalHorasCampo50 = stats.reduce((s, r) => s + r.horasCampo50, 0);
  let totalHorasCampo100 = stats.reduce((s, r) => s + r.horasCampo100, 0);
  let totalExtras50 = stats.reduce((s, r) => s + r.totalExtras50, 0);
  let totalExtras100 = stats.reduce((s, r) => s + r.totalExtras100, 0);
  let totalHorasExtra = stats.reduce((s, r) => s + r.totalHorasExtra, 0);

  if ($('repFaltas')) $('repFaltas').textContent = totalFaltas;
  if ($('repPermisoMedico')) $('repPermisoMedico').textContent = formatearMinutos(totalPermisoMedico);
  if ($('repPermisoPersonal')) $('repPermisoPersonal').textContent = formatearMinutos(totalPermisoPersonal);
  if ($('repAtrasos')) $('repAtrasos').textContent = totalAtrasos;
  if ($('repTiempoPorJustificar')) {
    $('repTiempoPorJustificar').textContent = formatearHorasHM(totalTiempoPorJustificar);
  }
  if ($('repTiempoADescontar')) {
    $('repTiempoADescontar').textContent = formatearMinutos(totalTiempoADescontar);
  }
  if ($('repHorasExtra50')) $('repHorasExtra50').textContent = formatearHorasDecimal(totalHorasExtra50);
  if ($('repHorasExtra100')) $('repHorasExtra100').textContent = formatearHorasDecimal(totalHorasExtra100);
  if ($('repHorasCampoNormales')) $('repHorasCampoNormales').textContent = formatearHorasDecimal(totalHorasCampoNormales);
  if ($('repHorasCampo50')) $('repHorasCampo50').textContent = formatearHorasDecimal(totalHorasCampo50);
  if ($('repHorasCampo100')) $('repHorasCampo100').textContent = formatearHorasDecimal(totalHorasCampo100);
  if ($('repTotalExtras50')) $('repTotalExtras50').textContent = formatearHorasHM(totalExtras50);
  if ($('repTotalExtras100')) $('repTotalExtras100').textContent = formatearHorasHM(totalExtras100);
  if ($('repTotalHorasExtra')) $('repTotalHorasExtra').textContent = formatearHorasHM(totalHorasExtra);

  // Almuerzos reporte
  let totalAlmPlanta = stats.reduce((s, r) => s + r.almPlanta, 0);
  let totalAlmFuera = stats.reduce((s, r) => s + r.almFuera, 0);
  let extrasPeriodo = window.obtenerAlmuerzosExtraConsolidados(R_INI, R_FIN);
  let totalAlmExt = extrasPeriodo.reduce((acc, ae) => acc + (parseInt(ae.cantidad, 10) || 1), 0);
  let totalAlmLunch = totalAlmPlanta + totalAlmExt;

  if ($('repAlmuerzosEmp')) $('repAlmuerzosEmp').textContent = totalAlmPlanta;
  if ($('repAlmuerzosExt')) $('repAlmuerzosExt').textContent = totalAlmExt;
  if ($('repAlmuerzosTotal')) $('repAlmuerzosTotal').textContent = totalAlmLunch;
  if ($('repAlmuerzosFuera')) $('repAlmuerzosFuera').textContent = totalAlmFuera;

  _reportesCustomData = stats;
  window._reportesCustomData = stats;
  window._reportesData = stats;
  // Cargar preferencias de columnas al cargar datos
  if (!localStorage.getItem('columnasVisiblesReporte_v2')) {
    guardarColumnasVisibles(COLUMNAS_DISPONIBLES.map(c => c.id));
  }
  filtrarTablaReportes();
}

window.aplicarPresetFechasReporte = function (preset) {
  const selectPeriodo = $('periodoMensual') || $('periodoMensualDash');
  const idx = parseInt(selectPeriodo?.value || 0, 10);
  const periodo = (periodos && periodos[idx]) ? periodos[idx] : (periodos ? periodos[0] : null);
  const inpIni = $('filtroFechaReportesInicio');
  const inpFin = $('filtroFechaReportesFinalizacion');
  const btnLimpiar = $('btnLimpiarFechaRep');

  if (!periodo) return;

  if (preset === 'periodo' || preset === 'todo') {
    if (inpIni) inpIni.value = '';
    if (inpFin) inpFin.value = '';
    if (btnLimpiar) btnLimpiar.style.display = 'none';
  } else if (preset === 'quincena1') {
    if (inpIni) inpIni.value = periodo.inicio;
    const finParts = periodo.fin.split('-');
    if (inpFin) inpFin.value = `${finParts[0]}-${finParts[1]}-10`;
    if (btnLimpiar) btnLimpiar.style.display = 'inline-block';
  } else if (preset === 'quincena2') {
    const finParts = periodo.fin.split('-');
    if (inpIni) inpIni.value = `${finParts[0]}-${finParts[1]}-11`;
    if (inpFin) inpFin.value = periodo.fin;
    if (btnLimpiar) btnLimpiar.style.display = 'inline-block';
  } else if (preset === 'hoy') {
    const hoy = getLocalHoyStr();
    if (inpIni) inpIni.value = hoy;
    if (inpFin) inpFin.value = hoy;
    if (btnLimpiar) btnLimpiar.style.display = 'inline-block';
  }

  document.querySelectorAll('.btn-date-preset').forEach(b => {
    b.classList.toggle('active', b.dataset.preset === preset);
  });
  if ($('rep2RangoFechas')) $('rep2RangoFechas').style.display = 'none';

  cargarReportes();
  if (typeof actualizarReporteInteractivo === 'function') {
    actualizarReporteInteractivo();
  }
};

window.cargarReportesConFiltroFecha = function () {
  const inputFechaDash = $('filtroFechaDashboard');
  const btnLimpiarRep = $('btnLimpiarFechaRep');
  const btnLimpiarDash = $('btnLimpiarFechaDash');
  const inpIni = $('filtroFechaReportesInicio');
  const inpFin = $('filtroFechaReportesFinalizacion');

  const hasValue = (inpIni && inpIni.value) || (inpFin && inpFin.value) || (inputFechaDash && inputFechaDash.value);
  if (hasValue) {
    if (btnLimpiarRep) btnLimpiarRep.style.display = 'inline-block';
    if (btnLimpiarDash) btnLimpiarDash.style.display = 'inline-block';
  } else {
    if (btnLimpiarRep) btnLimpiarRep.style.display = 'none';
    if (btnLimpiarDash) btnLimpiarDash.style.display = 'none';
  }
  cargarReportes();
  if (typeof actualizarReporteInteractivo === 'function') {
    actualizarReporteInteractivo();
  }
};

window.limpiarFiltroRangoFechasReportes = function () {
  const inputFechaInicio = $('filtroFechaReportesInicio');
  const inputFechaFin = $('filtroFechaReportesFinalizacion');
  const inputFechaDash = $('filtroFechaDashboard');
  const btnLimpiar = $('btnLimpiarFechaRep');
  const btnLimpiarDash = $('btnLimpiarFechaDash');

  if (inputFechaInicio) inputFechaInicio.value = '';
  if (inputFechaFin) inputFechaFin.value = '';
  if (inputFechaDash) inputFechaDash.value = '';
  if (btnLimpiar) btnLimpiar.style.display = 'none';
  if (btnLimpiarDash) btnLimpiarDash.style.display = 'none';
  if ($('rep2RangoFechas')) $('rep2RangoFechas').style.display = 'none';

  document.querySelectorAll('.btn-date-preset').forEach(b => {
    b.classList.toggle('active', b.dataset.preset === 'periodo');
  });

  cargarReportes();
  if (typeof actualizarReporteInteractivo === 'function') {
    actualizarReporteInteractivo();
  }
};

window.filtrarReportePorRangoFechas = function () {
  const fechaInicio = $('filtroFechaReportesInicio')?.value;
  const fechaFin = $('filtroFechaReportesFinalizacion')?.value;
  const btnLimpiar = $('btnLimpiarFechaRep');

  if (fechaInicio || fechaFin) {
    if (btnLimpiar) btnLimpiar.style.display = 'inline-block';
    document.querySelectorAll('.btn-date-preset').forEach(b => {
      b.classList.toggle('active', b.dataset.preset === 'rango');
    });
  } else {
    if (btnLimpiar) btnLimpiar.style.display = 'none';
    document.querySelectorAll('.btn-date-preset').forEach(b => {
      b.classList.toggle('active', b.dataset.preset === 'periodo');
    });
  }

  cargarReportes();
  if (typeof actualizarReporteInteractivo === 'function') {
    actualizarReporteInteractivo();
  }
};

window.syncPeriodo = function (source) {
  let val;
  if (source === 'dash') {
    val = $('periodoMensualDash')?.value;
  } else if (source === 'kpi') {
    val = $('kpiDetallePeriodo')?.value;
  } else {
    val = $('periodoMensual')?.value;
  }
  if (val !== undefined) {
    if ($('periodoMensual')) $('periodoMensual').value = val;
    if ($('periodoMensualDash')) $('periodoMensualDash').value = val;
    if ($('kpiDetallePeriodo')) $('kpiDetallePeriodo').value = val;
  }

  // Restablecer filtros de fechas personalizadas para enfocar el nuevo período seleccionado
  if ($('filtroFechaReportesInicio')) $('filtroFechaReportesInicio').value = '';
  if ($('filtroFechaReportesFinalizacion')) $('filtroFechaReportesFinalizacion').value = '';
  if ($('filtroFechaDashboard')) $('filtroFechaDashboard').value = '';
  if ($('btnLimpiarFechaRep')) $('btnLimpiarFechaRep').style.display = 'none';
  if ($('btnLimpiarFechaDash')) $('btnLimpiarFechaDash').style.display = 'none';
  if ($('rep2RangoFechas')) $('rep2RangoFechas').style.display = 'none';

  document.querySelectorAll('.btn-date-preset').forEach(b => {
    b.classList.toggle('active', b.dataset.preset === 'periodo');
  });

  cargarResumenMensual();
  if (typeof window.renderDetailedKPIs === 'function') {
    window.renderDetailedKPIs();
  }
  if (typeof window.actualizarReporteInteractivo === 'function') {
    window.actualizarReporteInteractivo();
  }
};

window.syncFecha = function (source) {
  if (source === 'dash') {
    const val = $('filtroFechaDashboard')?.value;
    const inpIni = $('filtroFechaReportesInicio');
    const inpFin = $('filtroFechaReportesFinalizacion');
    if (val) {
      if (inpIni) inpIni.value = val;
      if (inpFin) inpFin.value = val;
    }
    const btnLimpiarRep = $('btnLimpiarFechaRep');
    const btnLimpiarDash = $('btnLimpiarFechaDash');
    if (val) {
      if (btnLimpiarRep) btnLimpiarRep.style.display = 'inline-block';
      if (btnLimpiarDash) btnLimpiarDash.style.display = 'inline-block';
    } else {
      if (btnLimpiarRep) btnLimpiarRep.style.display = 'none';
      if (btnLimpiarDash) btnLimpiarDash.style.display = 'none';
    }
  }
  cargarReportesConFiltroFecha();
};

window.limpiarFiltroFechaDashboard = function () {
  const inpDash = $('filtroFechaDashboard');
  const inpIni = $('filtroFechaReportesInicio');
  const inpFin = $('filtroFechaReportesFinalizacion');
  if (inpDash) inpDash.value = '';
  if (inpIni) inpIni.value = '';
  if (inpFin) inpFin.value = '';

  const btnLimpiarRep = $('btnLimpiarFechaRep');
  const btnLimpiarDash = $('btnLimpiarFechaDash');
  if (btnLimpiarRep) btnLimpiarRep.style.display = 'none';
  if (btnLimpiarDash) btnLimpiarDash.style.display = 'none';

  document.querySelectorAll('.btn-date-preset').forEach(b => {
    b.classList.toggle('active', b.dataset.preset === 'periodo');
  });

  cargarReportesConFiltroFecha();
};

function filtrarTablaReportes() {
  if (!$('tablaReportes')) return;
  let q = ($('searchReportes')?.value || '').toLowerCase();
  let data = (window._reportesData || []).filter(e => !q || e.nombre.toLowerCase().includes(q) || (e.area || '').toLowerCase().includes(q));
  const columnasVisibles = obtenerColumnasVisibles();

  if (!data.length) {
    $('tablaReportes').innerHTML = (typeof tcEsq === 'function' ? tcEsq('tabla', 8) : '<div class="empty-state"><i class="fas fa-spinner fa-spin"></i><p>Cargando datos...</p></div>');
    return;
  }

  // Aplicar orden
  if (_sortReportes.col) {
    data = [...data].sort((a, b) => {
      let va = a[_sortReportes.col] ?? 0;
      let vb = b[_sortReportes.col] ?? 0;
      if (typeof va === 'string') return _sortReportes.dir === 'asc' ? va.localeCompare(vb) : vb.localeCompare(va);
      return _sortReportes.dir === 'asc' ? va - vb : vb - va;
    });
  }

  function sortIcon(colId) {
    if (_sortReportes.col !== colId) return '<i class="fas fa-sort" style="opacity:.2;margin-left:4px;font-size:9px"></i>';
    return _sortReportes.dir === 'asc'
      ? '<i class="fas fa-sort-up" style="color:var(--red);margin-left:4px;font-size:9px"></i>'
      : '<i class="fas fa-sort-down" style="color:var(--red);margin-left:4px;font-size:9px"></i>';
  }

  // Construir headers según columnas visibles con acentos y categorías
  let headerHtml = `<th onclick="sortarTablaReportes('nombre')" style="cursor:pointer; min-width:220px; background:#f8fafc; border-bottom:2.5px solid #2563eb;">
    <div style="display:flex; align-items:center; gap:6px;">
      <i class="fas fa-user-tie" style="color:#2563eb; font-size:12px;"></i>
      <span style="font-weight:700; color:#1e293b;">COLABORADOR</span>
      ${sortIcon('nombre')}
    </div>
  </th>`;
  COLUMNAS_DISPONIBLES.forEach(col => {
    if (columnasVisibles.includes(col.id)) {
      const iconHtml = col.icono ? `<i class="fas ${col.icono}" style="color:${col.color || '#2563eb'}; font-size:11px; margin-right:4px;"></i>` : '';
      if (col.id === 'area') {
        headerHtml += `<th onclick="sortarTablaReportes('area')" style="cursor:pointer; min-width:140px; background:#f8fafc; border-bottom:2.5px solid #64748b;">
          <div style="display:flex; align-items:center; gap:5px;">
            ${iconHtml}<span style="font-weight:700; color:#334155;">ÁREA</span> ${sortIcon('area')}
          </div>
        </th>`;
      } else {
        headerHtml += `<th onclick="sortarTablaReportes('${col.id}')" style="text-align:center; cursor:pointer; min-width:115px; background:${col.colorBg || '#f8fafc'}; border-bottom:2.5px solid ${col.color || '#2563eb'};">
          <div style="display:flex; align-items:center; justify-content:center; gap:4px;" title="${col.desc || col.catLabel || col.label}">
            ${iconHtml}<span style="color:${col.color || '#1e293b'}; font-weight:700;">${col.label}</span> ${sortIcon(col.id)}
          </div>
        </th>`;
      }
    }
  });

  let html = `<table class="employee-table table-compact"><thead><tr>${headerHtml}</tr></thead><tbody>`;

  html += data.map(e => {
    let rowHtml = `<tr onclick="mostrarDetalle('${e.id}')"><td><div class="employee-cell">${photoCell(e)}<span>${escapeHtml(e.nombre)}</span></div></td>`;

    COLUMNAS_DISPONIBLES.forEach(col => {
      if (columnasVisibles.includes(col.id)) {
        const valor = e[col.id];
        let contenido = '';
        if (col.id === 'area') {
          contenido = escapeHtml(valor || '—');
          rowHtml += `<td>${contenido}</td>`;
        } else {
          if (col.id === 'asistencias') {
            contenido = `<span class="rep-badge-pill rep-badge-asis"><i class="fas fa-check" style="font-size:8.5px;"></i> ${valor}</span>`;
          } else if (col.id === 'entradas') {
            contenido = `<span class="rep-badge-pill" style="background:#ecfdf5; color:#059669; border:1px solid #a7f3d0; font-weight:700;"><i class="fas fa-sign-in-alt" style="font-size:8.5px;"></i> ${valor}</span>`;
          } else if (col.id === 'entradasAuto') {
            contenido = (valor > 0)
              ? `<span class="rep-badge-pill" style="background:#fffbeb; color:#d97706; border:1px solid #fde68a; font-weight:700;"><i class="fas fa-robot" style="font-size:8.5px;"></i> ${valor}</span>`
              : `<span style="color:#5b6b82; font-family:'Fira Code',monospace; font-size:11px;">0</span>`;
          } else if (col.id === 'salidas') {
            contenido = `<span class="rep-badge-pill" style="background:#f0f9ff; color:#0284c7; border:1px solid #bae6fd; font-weight:700;"><i class="fas fa-sign-out-alt" style="font-size:8.5px;"></i> ${valor}</span>`;
          } else if (col.id === 'salidasAuto') {
            contenido = (valor > 0)
              ? `<span class="rep-badge-pill" style="background:#faf5ff; color:#7c3aed; border:1px solid #ddd6fe; font-weight:700;"><i class="fas fa-magic" style="font-size:8.5px;"></i> ${valor}</span>`
              : `<span style="color:#5b6b82; font-family:'Fira Code',monospace; font-size:11px;">0</span>`;
          } else if (col.id === 'diasCampo') {
            contenido = (valor > 0)
              ? `<span class="rep-badge-pill" style="background:#ecfeff; color:#0891b2; border:1px solid #a5f3fc; font-weight:700;"><i class="fas fa-hard-hat" style="font-size:8.5px;"></i> ${valor}</span>`
              : `<span style="color:#5b6b82; font-family:'Fira Code',monospace; font-size:11px;">0</span>`;
          } else if (col.id === 'faltas') {
            contenido = (valor > 0)
              ? `<span class="rep-badge-pill rep-badge-falta-alert"><i class="fas fa-times-circle" style="font-size:8.5px;"></i> ${valor}</span>`
              : `<span class="rep-badge-falta-zero">0</span>`;
          } else if (col.id === 'diasVacaciones') {
            contenido = (valor > 0)
              ? `<span class="rep-badge-pill" style="background:#ecfdf5; color:#059669; border:1px solid #a7f3d0; font-weight:700;"><i class="fas fa-umbrella-beach" style="font-size:8.5px;"></i> ${valor}</span>`
              : `<span style="color:#5b6b82; font-family:'Fira Code',monospace; font-size:11px;">0</span>`;
          } else if (col.id === 'diasJustificados') {
            contenido = (valor > 0)
              ? `<span class="rep-badge-pill" style="background:#f5f3ff; color:#7c3aed; border:1px solid #ddd6fe; font-weight:700;"><i class="fas fa-shield-alt" style="font-size:8.5px;"></i> ${valor}</span>`
              : `<span style="color:#5b6b82; font-family:'Fira Code',monospace; font-size:11px;">0</span>`;
          } else if (col.id === 'diasExtras') {
            contenido = (valor > 0)
              ? `<span class="rep-badge-pill" style="background:#eef2ff; color:#4338ca; border:1px solid #c7d2fe; font-weight:700;"><i class="fas fa-calendar-plus" style="font-size:8.5px;"></i> ${valor}</span>`
              : `<span style="color:#5b6b82; font-family:'Fira Code',monospace; font-size:11px;">0</span>`;
          } else if (col.id === 'atrasos') {
            contenido = (valor > 0)
              ? `<span class="rep-badge-pill rep-badge-atraso-alert"><i class="fas fa-clock" style="font-size:8.5px;"></i> ${valor}</span>`
              : `<span class="rep-badge-atraso-zero">0</span>`;
          } else if (col.id === 'minutosAtrasos') {
            contenido = (valor > 0)
              ? `<span class="rep-badge-pill rep-badge-atraso-alert">${minutosAHHMMSS(valor)}</span>`
              : `<span style="font-family:'Fira Code',monospace; font-size:11px; color:#5b6b82;">00:00:00</span>`;
          } else if (col.id === 'almPlanta' || col.id === 'almFuera') {
            contenido = `<span class="rep-badge-pill rep-badge-alm"><i class="fas fa-utensils" style="font-size:8.5px;"></i> ${valor}</span>`;
          } else if (col.id === 'puntualidad') {
            if (valor >= 90) {
              contenido = `<span class="rep-badge-pill rep-badge-pct-hi"><i class="fas fa-star" style="font-size:8.5px;"></i> ${valor}%</span>`;
            } else if (valor >= 75) {
              contenido = `<span class="rep-badge-pill rep-badge-pct-mid">${valor}%</span>`;
            } else {
              contenido = `<span class="rep-badge-pill rep-badge-pct-low"><i class="fas fa-exclamation-circle" style="font-size:8.5px;"></i> ${valor}%</span>`;
            }
          } else if (col.id === 'horasExtra50') {
            contenido = (valor > 0)
              ? `<span class="rep-badge-pill rep-badge-ex50">${minutosAHHMMSS(valor)}</span>`
              : `<span style="color:#cbd5e1; font-family:'Fira Code',monospace; font-size:11px;">—</span>`;
          } else if (col.id === 'horasExtra100') {
            contenido = (valor > 0)
              ? `<span class="rep-badge-pill rep-badge-ex100">${minutosAHHMMSS(valor)}</span>`
              : `<span style="color:#cbd5e1; font-family:'Fira Code',monospace; font-size:11px;">—</span>`;
          } else if (col.id === 'totalExtras50') {
            contenido = (valor > 0)
              ? `<span class="rep-badge-pill rep-badge-totextra">${minutosAHHMMSS(valor)}</span>`
              : `<span style="color:#5b6b82; font-family:'Fira Code',monospace; font-size:11px;">00:00:00</span>`;
          } else if (col.id === 'totalExtras100') {
            contenido = (valor > 0)
              ? `<span class="rep-badge-pill rep-badge-totextra" style="background:#ede9fe; color:#4338ca; border-color:#c7d2fe;">${minutosAHHMMSS(valor)}</span>`
              : `<span style="color:#5b6b82; font-family:'Fira Code',monospace; font-size:11px;">00:00:00</span>`;
          } else if (col.cat === 'campo') {
            contenido = (valor > 0)
              ? `<span class="rep-badge-pill rep-badge-campo">${minutosAHHMMSS(valor)}</span>`
              : `<span style="color:#cbd5e1; font-family:'Fira Code',monospace; font-size:11px;">—</span>`;
          } else if (col.cat === 'permisos') {
            contenido = (valor > 0)
              ? `<span class="rep-badge-pill rep-badge-perm" style="background:${col.colorBg}; color:${col.color}; border-color:${col.color}40;">${minutosAHHMMSS(valor)}</span>`
              : `<span style="color:#cbd5e1; font-family:'Fira Code',monospace; font-size:11px;">—</span>`;
          } else {
            if (col.tipo === 'tiempo') {
              contenido = `<span style="font-family:'Fira Code',monospace; font-size:11px; font-weight:600; color:#334155;">${minutosAHHMMSS(valor)}</span>`;
            } else {
              contenido = `<span style="font-weight:700; color:#1e293b;">${valor}</span>`;
            }
          }
          rowHtml += `<td style="text-align:center">${contenido}</td>`;
        }
      }
    });

    rowHtml += '</tr>';
    return rowHtml;
  }).join('');

  // Fila de totales sticky para tabla mensual
  let footerHtml = `<tr class="rep-totals-row">
        <td style="padding:10px 14px;">
          <div style="display:flex; align-items:center; gap:6px;">
            <i class="fas fa-calculator" style="color:#38bdf8;"></i>
            <span>TOTALES / PROMEDIOS</span>
          </div>
        </td>`;

  COLUMNAS_DISPONIBLES.forEach(col => {
    if (columnasVisibles.includes(col.id)) {
      if (col.id === 'area') {
        footerHtml += `<td style="text-align:center; color:#64748b;">—</td>`;
      } else {
        let total = 0;
        let count = 0;
        data.forEach(e => {
          let val = parseFloat(e[col.id]) || 0;
          total += val;
          count++;
        });

        let displayVal = '';
        if (col.tipo === 'tiempo') {
          displayVal = minutosAHHMMSS(total);
        } else if (col.tipo === 'pct') {
          let avg = count ? Math.round(total / count) : 0;
          displayVal = `${avg}%`;
        } else {
          displayVal = total;
        }
        footerHtml += `<td style="text-align:center;">
          <span style="font-family:'Fira Code',monospace; font-size:11.5px; font-weight:800; color:#ffffff;">${displayVal}</span>
        </td>`;
      }
    }
  });
  footerHtml += '</tr>';

  html += footerHtml + '</tbody></table>';

  // Update dropdown columns list dynamically
  if ($('monthlyColsDropdown')) {
    $('monthlyColsDropdown').innerHTML = renderizadorSelectorColumnas();
  }

  let scrollHint = '<div class="scroll-hint"><i class="fas fa-arrows-alt-h"></i> Arrastra para desplazarte — clic en columna para ordenar</div>';
  $('tablaReportes').innerHTML = scrollHint + `<div class="table-scroll-wrap" id="reportesScrollWrap">${html}</div>`;

  // Sync double scrollbars
  const tableScroll = $('reportesScrollWrap');
  const topScroll = $('monthlyTopScroll');
  if (tableScroll && topScroll) {
    const dummy = topScroll.querySelector('.top-scroll-dummy');
    if (dummy) {
      setTimeout(() => {
        dummy.style.width = tableScroll.scrollWidth + 'px';
        topScroll.scrollLeft = tableScroll.scrollLeft;
      }, 50);
    }
  }

  // Drag-to-scroll con mouse
  const wrap = document.getElementById('reportesScrollWrap');
  if (wrap) {
    let isDown = false, startX, scrollLeft;
    wrap.addEventListener('mousedown', e => { isDown = true; startX = e.pageX - wrap.offsetLeft; scrollLeft = wrap.scrollLeft; });
    wrap.addEventListener('mouseleave', () => { isDown = false; });
    wrap.addEventListener('mouseup', () => { isDown = false; });
    wrap.addEventListener('mousemove', e => { if (!isDown) return; e.preventDefault(); const x = e.pageX - wrap.offsetLeft; wrap.scrollLeft = scrollLeft - (x - startX); });
  }
  if (typeof initScrollSync === 'function') {
    initScrollSync('monthlyTopScroll', 'reportesScrollWrap');
  }
}
let panelOrigenDetalle = 'asistencia';
function volverAAsistencia() {
  if (panelOrigenDetalle === 'directorio') {
    volverADirectorio();
  } else {
    cambiarPanel('asistencia');
    cargarAsistencia();
  }
}
window.volverAAsistencia = volverAAsistencia;

// ============================================================
// DETALLE
// ============================================================
// ---- Secciones del Detalle de empleado (Asistencia · Permisos · Vacaciones · Gestión)
const DET_TABS = ['asistencia', 'permisos', 'vacaciones', 'gestion'];
window.detSeleccionarTab = function (tab, sinDesplazar) {
  const raiz = document.querySelector('.detail-view-modern');
  if (!raiz) return;
  const t = DET_TABS.includes(tab) ? tab : 'asistencia';
  window.detTabActual = t;
  raiz.querySelectorAll('[data-dsec]').forEach(sec => { sec.hidden = sec.dataset.dsec !== t; });
  raiz.querySelectorAll('[data-dtab]').forEach(b => {
    const on = b.dataset.dtab === t;
    b.classList.toggle('activo', on);
    b.setAttribute('aria-selected', on ? 'true' : 'false');
  });
  // En pantallas angostas la barra se desliza: la sección activa queda a la vista
  const activa = raiz.querySelector('.det-tab.activo');
  if (activa && activa.parentElement) activa.parentElement.scrollTo({ left: activa.offsetLeft - 24, behavior: sinDesplazar ? 'auto' : 'smooth' });
  if (!sinDesplazar) { const barra = raiz.querySelector('.det-tabs'); if (barra) barra.scrollIntoView({ block: 'start', behavior: 'smooth' }); }
};
// Pestaña «Vacaciones»: saldo, cómo se compone, días tomados por mes y lo cargado por el excedente de la bolsa de 4 h
function vacacionesDetalleHtml({ e, infoVac, lista, tomadas, restantes }) {
  const num = v => { const n = parseFloat(v); return Number.isFinite(n) ? n : null; };
  const fmt = n => (n === null || n === undefined) ? '—' : String(Math.round(n * 10) / 10);
  const fecha = f => { const m = String(f || '').match(/^(\d{4})-(\d{2})-(\d{2})/); return m ? `${m[3]}/${m[2]}/${m[1]}` : ''; };
  const hoy = (typeof getLocalHoyStr === 'function') ? getLocalHoyStr() : new Date().toISOString().slice(0, 10);
  const anioActual = hoy.slice(0, 4);
  const MESES = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];
  const DIAS = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];
  const t = num(tomadas) ?? 0;
  const r = num(restantes);
  const delAnio = infoVac ? num(infoVac.delAnio) : null;
  const antAnio = infoVac ? num(infoVac.anioAnterior) : null;
  const adj = infoVac ? num(infoVac.adjudicadas) : null;
  const anios = infoVac ? num(infoVac.aniosServicio) : null;
  const ingreso = fecha((infoVac && infoVac.fechaIngreso) || e.fecha_ingreso || e.fechaIngreso);
  const total = adj !== null ? adj : (r !== null ? t + r : null);
  const pct = total && total > 0 ? Math.max(0, Math.min(100, Math.round(t / total * 100))) : 0;
  const negativo = r !== null && r < 0;

  // Días tomados, agrupados por mes (más reciente primero)
  const ordenadas = (lista || []).filter(v => v && v.fecha).sort((a, b) => String(b.fecha).localeCompare(String(a.fecha)));
  const porMes = {};
  ordenadas.forEach(v => { const k = String(v.fecha).slice(0, 7); (porMes[k] = porMes[k] || []).push(v); });
  const chip = v => {
    const f = String(v.fecha).slice(0, 10), futuro = f > hoy, ant = f.slice(0, 4) < anioActual;
    const d = new Date(f + 'T12:00:00');
    return `<span class="vac-dia ${futuro ? 'prog' : ant ? 'ant' : 'tom'}" title="${futuro ? 'Programada' : ant ? 'Año anterior' : 'Tomada'} · ${fecha(f)}"><b>${f.slice(8, 10)}</b> ${DIAS[d.getDay()]}</span>`;
  };
  const meses = Object.keys(porMes).sort().reverse().map(k => `<div class="vac-mes">
      <div class="vac-mes-h"><b>${MESES[Number(k.slice(5, 7)) - 1]} ${k.slice(0, 4)}</b><span>${porMes[k].length} ${porMes[k].length === 1 ? 'día' : 'días'}</span></div>
      <div class="vac-mes-dias">${porMes[k].slice().sort((a, b) => String(a.fecha).localeCompare(String(b.fecha))).map(chip).join('')}</div></div>`).join('');

  // Excedente de la bolsa de 4 h cargado a vacaciones (desde el 26/11/2026; 8 h = 1 día)
  const cargos = (window.ReglasJornada && window.ReglasJornada.cargosJornadaDe) ? window.ReglasJornada.cargosJornadaDe(e) : { por_dia: {} };
  const diasCargo = Object.keys(cargos.por_dia || {}).filter(f => Number((cargos.por_dia[f] || {}).vac) > 0).sort().reverse();
  const minVac = diasCargo.reduce((sum, f) => sum + (Number(cargos.por_dia[f].vac) || 0), 0);
  const hm = m => `${Math.floor(m / 60)} h ${String(Math.round(m % 60)).padStart(2, '0')} min`;
  const cargoHtml = diasCargo.length ? `
      <div class="vac-cargo">
        ${diasCargo.slice(0, 12).map(f => `<div class="vac-cargo-fila"><span>${fecha(f)}</span><b>${hm(Number(cargos.por_dia[f].vac))}</b></div>`).join('')}
        ${diasCargo.length > 12 ? `<div class="vac-cargo-mas">y ${diasCargo.length - 12} días más</div>` : ''}
        <div class="vac-cargo-total"><span>Total cargado a vacaciones</span><b>${hm(minVac)} <small>≈ ${fmt(minVac / 480)} día(s)</small></b></div>
      </div>`
    : '<div class="vac-vacio">Nada cargado todavía: el excedente de la bolsa de 4 h solo pasa a vacaciones cuando la persona la agota.</div>';

  return `
    <div class="vac-resumen">
      <div class="vac-saldo ${negativo ? 'neg' : ''}">
        <span class="vac-etq">Disponibles</span>
        <strong>${fmt(r)}</strong>
        <small>${negativo ? 'Saldo negativo: tomó más de lo que le corresponde' : 'días de vacaciones'}</small>
      </div>
      <div class="vac-mini"><span>Tomadas</span><b>${fmt(t)}</b></div>
      <div class="vac-mini"><span>Adjudicadas</span><b>${fmt(total)}</b></div>
      <div class="vac-mini"><span>Antigüedad</span><b>${anios === null ? '—' : fmt(anios) + (anios === 1 ? ' año' : ' años')}</b></div>
    </div>
    <div class="vac-barra" role="img" aria-label="${pct}% de las vacaciones adjudicadas ya tomadas"><span style="width:${pct}%"></span></div>
    <div class="vac-barra-txt"><span>${pct}% tomado</span><span>${ingreso ? 'Ingreso: ' + ingreso : ''}</span></div>

    <div class="det-grid vac-grid">
      <article class="det-card">
        <header class="det-card-h"><span class="det-card-ico det-ico-ambar"><i class="fas fa-scale-balanced"></i></span><div><h4>Cómo se compone el saldo</h4><p>Período de vacaciones: diciembre a noviembre.</p></div></header>
        <div class="vac-calc">
          <div class="vac-calc-fila"><span>Derecho del período</span><b>${fmt(delAnio)}</b></div>
          <div class="vac-calc-fila"><span>Saldo del año anterior</span><b class="${antAnio !== null && antAnio < 0 ? 'neg' : ''}">${antAnio === null ? '—' : (antAnio > 0 ? '+' : '') + fmt(antAnio)}</b></div>
          <div class="vac-calc-fila vac-calc-sub"><span>= Adjudicadas</span><b>${fmt(total)}</b></div>
          <div class="vac-calc-fila"><span>− Tomadas</span><b>${fmt(t)}</b></div>
          <div class="vac-calc-fila vac-calc-total"><span>= Disponibles</span><b class="${negativo ? 'neg' : ''}">${fmt(r)}</b></div>
        </div>
        <details class="vac-ayuda"><summary><i class="fas fa-circle-question"></i> ¿Cómo se calcula?</summary>
          <p>Cada período (diciembre a noviembre) corresponden <b>11 días</b>, más <b>1 día</b> por cada año de servicio desde el sexto. A eso se suma el <b>saldo del año anterior</b>, que puede ser negativo si se tomaron más días. <b>Disponibles = adjudicadas − tomadas.</b></p>
        </details>
      </article>

      <article class="det-card">
        <header class="det-card-h"><span class="det-card-ico det-ico-azul"><i class="fas fa-hourglass-half"></i></span><div><h4>Cargado por el excedente de la bolsa</h4><p>Desde el 26/11/2026 lo que supera la bolsa de 4 h se descuenta de vacaciones (8 h = 1 día) y solo sin saldo va al rol.</p></div></header>
        ${cargoHtml}
      </article>
    </div>

    <article class="det-card vac-dias-card">
      <header class="det-card-h"><span class="det-card-ico"><i class="fas fa-calendar-check"></i></span><div><h4>Días de vacaciones</h4><p>${(lista || []).length ? (lista || []).length + ' registrados · más recientes primero' : 'Sin vacaciones registradas'}</p></div></header>
      ${meses || '<div class="vac-vacio">Todavía no tiene días de vacaciones registrados.</div>'}
      <div class="vac-leyenda"><span><i class="vac-dia tom"></i> Tomada</span><span><i class="vac-dia prog"></i> Programada</span><span><i class="vac-dia ant"></i> Año anterior</span></div>
    </article>`;
}

// Datos de la ficha (solo lectura) para la sección «Gestión»
function detFichaHtml(e, telefono) {
  const fecha = f => { const n = (typeof normalizarFechaStr === 'function' ? normalizarFechaStr(f) : String(f || '').slice(0, 10)) || ''; const m = n.match(/^(\d{4})-(\d{2})-(\d{2})$/); return m ? `${m[3]}/${m[2]}/${m[1]}` : ''; };
  const filas = [
    ['ID', e.id], ['Área', e.area], ['Cargo', e.cargo], ['Unidad', e.unidad], ['Fecha de ingreso', fecha(e.fecha_ingreso || e.fechaIngreso)],
    ['Jefe inmediato', e.jefe_inmediato], ['Rol de evaluación', e.evaluacion_rol], ['Teléfono', telefono],
    ['Fecha de salida', fecha(e.fecha_salida || e.fechaDesvinculacion)]
  ].filter(x => x[1]);
  return `<div class="det-ficha">${filas.map(([k, v]) => `<div class="det-ficha-fila"><span>${escapeHtml(k)}</span><b>${escapeHtml(String(v))}</b></div>`).join('')}</div>`;
}

async function mostrarDetalle(id, indexPeriodo = 0, customInicio = null, customFin = null, fechaEnfocar = null) {
  if (panelActual !== 'detalle') {
    panelOrigenDetalle = panelActual;
  }
  window.mostrarDetalle = mostrarDetalle;
  window.idDetalleActual = id;
  window.indexPeriodoDetalleActual = indexPeriodo;
  window.customInicioDetalleActual = customInicio;
  window.customFinDetalleActual = customFin;
  window.fechaEnfocarDetalleActual = fechaEnfocar || window.fechaEnfocarDetalleActual || null;
  const ADMIN_ID = "1058";
  let sessionData = {};
  try { sessionData = JSON.parse(localStorage.getItem('SUPERVISOR_SESSION') || '{}'); } catch (e) { }

  // Definir si es Administrador General usando la función esAdminMaster y la sesión actual
  const esMaster = (typeof window.esAdminMaster === 'function')
    ? window.esAdminMaster(sessionData)
    : (String(sessionData.id) === ADMIN_ID);
  window.isMaster = esMaster;

  let e = empCache.find(x => String(x.id).trim() === String(id).trim())
    || (window.empEliminadosCache || []).find(x => String(x.id).trim() === String(id).trim())
    || (window._cacheDesvinculados || []).find(x => String(x.id).trim() === String(id).trim());
  if (!e) return;

  // Helper global para cruce resiliente de vacaciones individuales
  if (typeof window.buscarVacacionesEnKpiIndiv !== 'function') {
    window.buscarVacacionesEnKpiIndiv = function (emp, kpiIndiv) {
      if (!emp || !kpiIndiv || typeof kpiIndiv !== 'object') return null;

      const empId = String(emp.id || '').trim();
      const empCed = String(emp.cedula || '').trim();
      const empNom = String(emp.nombre || '').trim().toUpperCase();

      // 1. Coincidencia directa por ID
      if (empId && kpiIndiv[empId]) return kpiIndiv[empId];

      // 2. Coincidencia directa por Cédula
      if (empCed && kpiIndiv[empCed]) return kpiIndiv[empCed];

      // 3. Coincidencia por Cédula con o sin ceros a la izquierda
      if (empCed) {
        const cedPadded = empCed.padStart(10, '0');
        const cedUnpadded = empCed.replace(/^0+/, '');
        if (kpiIndiv[cedPadded]) return kpiIndiv[cedPadded];
        if (kpiIndiv[cedUnpadded]) return kpiIndiv[cedUnpadded];
      }

      // 4. Coincidencia directa por Nombre exacto
      if (empNom && kpiIndiv[empNom]) return kpiIndiv[empNom];

      // 5. Búsqueda exhaustiva en las claves del objeto
      const keys = Object.keys(kpiIndiv);
      for (let i = 0; i < keys.length; i++) {
        const k = keys[i];
        const kTrim = String(k).trim();
        const kUpper = kTrim.toUpperCase();

        // Por ID
        if (empId && kTrim === empId) return kpiIndiv[k];

        // Por Cédula
        if (empCed && (kTrim === empCed || kTrim.padStart(10, '0') === empCed.padStart(10, '0') || kTrim.replace(/^0+/, '') === empCed.replace(/^0+/, ''))) {
          return kpiIndiv[k];
        }

        // Por Nombre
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
    };
  }

  // Permisos personales aprobados del colaborador (fase 2 de permisos): la parte cargada a vacaciones de un
  // permiso por horas no se descuenta ese día. Se usa la copia en memoria y se refresca en segundo plano.
  window._solicitudesPermisoCache = window._solicitudesPermisoCache || {};
  let solicitudesPermisoEmp = window._solicitudesPermisoCache[id] || [];
  if (window.firebase && firebase.firestore) {
    firebase.firestore().collection('solicitudes_permiso').where('empleadoId', '==', String(id)).get().then(snap => {
      const lista = snap.docs.map(d => Object.assign({ id: d.id }, d.data())).filter(s => (s.estado === 'APROBADA' && s.tipo === 'PERMISO_PERSONAL') || (s.estado === 'REGISTRADA' && (s.tipo === 'PERMISO_MEDICO' || s.tipo === 'CALAMIDAD')) || (s.estado === 'RECHAZADA' && s.origen) || (s.modalidad === 'HORAS' && (s.estado !== 'CANCELADA' || s.origen)));
      const cambio = JSON.stringify(lista.map(s => [s.id, s.estado, s.minutos, s.hora_desde, s.hora_hasta, s.vacaciones_por_dia, s.docs_estado])) !== JSON.stringify(solicitudesPermisoEmp.map(s => [s.id, s.estado, s.minutos, s.hora_desde, s.hora_hasta, s.vacaciones_por_dia, s.docs_estado]));
      window._solicitudesPermisoCache[id] = lista;
      solicitudesPermisoEmp = lista;
      if (cambio && window.idDetalleActual === id && typeof rebuildTable === 'function') rebuildTable();
    }).catch(err => console.warn('Permisos aprobados no leídos:', err));
  }

  // Minutos del ingreso cubiertos por un permiso por horas aprobado o registrado: ese tiempo no es atraso
  // (el descuento no cambia: lo sigue calculando la bolsa; aquí solo evita contar la misma hora como dos cosas)
  const minPermisoAlIngreso = (fecha, desdeMin, hastaMin) => solicitudesPermisoEmp
    .filter(s => s.modalidad === 'HORAS' && s.desde === fecha && !s.eliminada && (s.estado === 'APROBADA' || s.estado === 'REGISTRADA'))
    .reduce((total, s) => {
      const a = obtenerMinutos(s.hora_desde), b = obtenerMinutos(s.hora_hasta);
      return a === null || b === null ? total : total + Math.max(0, Math.min(b, hastaMin) - Math.max(a, desdeMin));
    }, 0);

  // Precargar saldo y lista de vacaciones inmediatamente desde memoria/caché local
  let vacacionesList = [];
  let vacEmpInicial = null;
  try {
    const vCache = window._vacacionesCache || (JSON.parse(localStorage.getItem('tcontrol_vacaciones_cache_v3') || '{}').vacaciones || []);
    if (Array.isArray(vCache)) {
      vacacionesList = vCache.filter(v => String(v.empleadoId || v.id || '').trim() === String(id).trim());
    }
    const kpiIndiv = window.kpiVacacionesIndividual || (JSON.parse(localStorage.getItem('tcontrol_vacaciones_cache_v3') || '{}').kpiVacacionesIndividual || {});
    vacEmpInicial = window.buscarVacacionesEnKpiIndiv(e, kpiIndiv);
  } catch (ePreVac) { }

  // Actualizar vacaciones en segundo plano sin bloquear, enviando id, cédula y nombre para cruce exacto en Sheets
  const paramsVac = {
    accion: 'obtenerVacacionesEmpleado',
    empleadoId: id,
    cedula: e.cedula || '',
    nombre: e.nombre || '',
    force: true // ya se pintó con la copia local: aquí se trae lo vigente de la hoja
  };
  const promVac = (window.FirebaseBackend && typeof window.FirebaseBackend.ejecutar === 'function')
    ? window.FirebaseBackend.ejecutar('obtenerVacacionesEmpleado', paramsVac)
    : jsonpRequest(paramsVac);

  promVac.then(function (vacRes) {
    if (vacRes && !vacRes.error) {
      const nuevasVacs = (vacRes.vacaciones || []).filter(v => String(v.empleadoId || v.id || '').trim() === String(id).trim());
      const cambioVacs = JSON.stringify(nuevasVacs) !== JSON.stringify(vacacionesList);
      vacacionesList = nuevasVacs;
      if (cambioVacs) {
        rebuildTable();
      }

      if (vacRes.kpiVacacionesIndividual && typeof vacRes.kpiVacacionesIndividual === 'object') {
        window.kpiVacacionesIndividual = Object.assign(window.kpiVacacionesIndividual || {}, vacRes.kpiVacacionesIndividual);
      }

      actualizarCardVacaciones(vacRes.vacacionesTomadasHoy, vacRes.vacacionesRestantesHoy);
    }
  }).catch(err => {
    console.warn("Aviso al consultar vacaciones en segundo plano:", err);
  });

  // Obtener el período seleccionado o el actual por defecto
  let periodoSeleccionado = periodos[indexPeriodo] || periodos[0];

  let R_INI = customInicio || (periodoSeleccionado ? periodoSeleccionado.inicio : '');
  let R_FIN = customFin || (periodoSeleccionado ? periodoSeleccionado.fin : '');

  // Filtrar registros al rango seleccionado normalizando fechas
  let todosRegs = (e.registros || []).map(r => {
    const fNorm = normalizarFechaStr(r.fecha);
    return fNorm ? { ...r, fecha: fNorm } : r;
  });
  let regs = todosRegs.filter(r => r.fecha >= R_INI && r.fecha <= R_FIN)
    .sort((a, b) => b.fecha.localeCompare(a.fecha));

  // Si no hay registros en el período actual (ej: colaborador desvinculado en meses previos) y tiene marcaciones anteriores
  // IMPORTANTE: NO redirigir si se está regularizando una fecha del período actual o si tiene fechas por regularizar
  if (regs.length === 0 && indexPeriodo === 0 && todosRegs.length > 0 && !customInicio && !fechaEnfocar && (!e._fechasRegularizar || e._fechasRegularizar.length === 0)) {
    const ultReg = [...todosRegs].sort((a, b) => (b.fecha || '').localeCompare(a.fecha || ''))[0];
    if (ultReg && ultReg.fecha && ultReg.fecha < R_INI) {
      const idxPeriodoConRegs = periodos.findIndex(p => ultReg.fecha >= p.inicio && ultReg.fecha <= p.fin);
      if (idxPeriodoConRegs > 0) {
        console.log(`ℹ️ Redirigiendo automáticamente a período ${periodos[idxPeriodoConRegs].label} para ${e.nombre}`);
        return mostrarDetalle(id, idxPeriodoConRegs, customInicio, customFin, fechaEnfocar);
      }
    }
  }

  // Cargar historial completo de registros archivados si es necesario (ej: periodos anteriores o rango personalizado)
  const esPeriodoActual = (indexPeriodo === 0 && !customInicio);
  // Copia local del historial archivado (Sheets) con más de 10 min: puede no tener los días que se
  // archivaron después (salían como inasistencia hasta recargar la página). Se vuelve a consultar y,
  // mientras llega, esos días se muestran como "verificando".
  let verificandoHistorial = false;
  let historialNoVerificado = false;
  if (!e._historialCompletoCargado && window.FirebaseBackend && window.USE_FIREBASE) {
    let lastSyncArch = null;
    try { lastSyncArch = (JSON.parse(localStorage.getItem(`tcontrol_archivados_cache_${id}_v2`) || '{}') || {}).lastSync || null; } catch (eLs) { }
    verificandoHistorial = !lastSyncArch || (Date.now() - new Date(lastSyncArch).getTime()) > 10 * 60 * 1000;
  }
  if (!e._historialCompletoCargado && (window.FirebaseBackend || typeof jsonpRequest === 'function')) {
    e._historialCompletoCargado = true;
    (async () => {
      // 1.ª pasada: copia local (rápida); 2.ª, solo si hay que verificar: historial archivado actualizado
      const pasadas = verificandoHistorial ? [false, true] : [false];
      for (const forzar of pasadas) {
      try {
        let fullRegs = null;
        if (window.FirebaseBackend && window.USE_FIREBASE) {
          fullRegs = await window.FirebaseBackend.obtenerRegistros({
            empleadoId: id,
            force: forzar,
            incluirArchivados: true,
            asyncSync: !forzar
          });
          if (forzar) historialNoVerificado = Boolean(window._historialArchivadoIncompleto);
        } else if (typeof jsonpRequest === 'function') {
          fullRegs = await jsonpRequest({
            accion: 'obtenerRegistros',
            empleadoId: id,
            force: false,
            incluirArchivados: true
          });
        }
        // Historial recién traído de la base: quitar de la ficha los archivados que ya no existen
        // (corregidos o borrados en la hoja). La carga general del panel solo agrega, nunca quita.
        let quitados = 0;
        if (forzar && !historialNoVerificado && Array.isArray(fullRegs) && fullRegs.length > 0) {
          // Por fecha y tipo: la hora de un mismo registro puede venir distinta según la fuente
          const claveReg = r => `${normalizarFechaStr(r.fecha) || r.fecha}_${String(r.tipo || '').toUpperCase()}`;
          const vigentes = new Set(fullRegs.map(claveReg));
          const antes = (e.registros || []).length;
          e.registros = (e.registros || []).filter(r => !String(r.id || '').startsWith('arch_') || vigentes.has(claveReg(r)));
          quitados = antes - e.registros.length;
          if (quitados > 0) {
            console.log(`🧹 ${quitados} registro(s) archivado(s) que ya no existen, quitados de la ficha de ${id}`);
            if (typeof window.FirebaseBackend.refrescarArchivadosEmpleado === 'function') {
              window.FirebaseBackend.refrescarArchivadosEmpleado(id);
            }
          }
        }
        if (Array.isArray(fullRegs) && fullRegs.length > 0) {
          const existingMap = new Map();
          (e.registros || []).forEach(r => {
            const fNorm = normalizarFechaStr(r.fecha) || r.fecha;
            const hNorm = (r.hora || '').slice(0, 5);
            const tipoUpper = (r.tipo || '').toUpperCase();
            existingMap.set(`${fNorm}_${tipoUpper}_${hNorm}`, r);
            existingMap.set(`${fNorm}_${tipoUpper}`, r);
            if (r.id) existingMap.set(String(r.id), r);
          });
          let hasChanges = false;
          fullRegs.forEach(r => {
            const fNorm = normalizarFechaStr(r.fecha) || r.fecha;
            const hNorm = (r.hora || '').slice(0, 5);
            const tipoUpper = (r.tipo || '').toUpperCase();
            const kExact = `${fNorm}_${tipoUpper}_${hNorm}`;
            const kTipo = `${fNorm}_${tipoUpper}`;
            const existing = (r.id && existingMap.get(String(r.id))) || existingMap.get(kExact) || existingMap.get(kTipo);
            if (!existing) {
              if (!e.registros) e.registros = [];
              e.registros.push({ ...r, fecha: fNorm });
              existingMap.set(kExact, r);
              existingMap.set(kTipo, r);
              if (r.id) existingMap.set(String(r.id), r);
              hasChanges = true;
            } else {
              if (r.permiso_personal_mins !== undefined && existing.permiso_personal_mins !== r.permiso_personal_mins) {
                existing.permiso_personal_mins = r.permiso_personal_mins;
                hasChanges = true;
              }
              if (r.permiso_medico_mins !== undefined && existing.permiso_medico_mins !== r.permiso_medico_mins) {
                existing.permiso_medico_mins = r.permiso_medico_mins;
                hasChanges = true;
              }
              if (r.tiempo_justificado_mins !== undefined && existing.tiempo_justificado_mins !== r.tiempo_justificado_mins) {
                existing.tiempo_justificado_mins = r.tiempo_justificado_mins;
                hasChanges = true;
              }
              if (r.razon_permiso && existing.razon_permiso !== r.razon_permiso) {
                existing.razon_permiso = r.razon_permiso;
                hasChanges = true;
              }
              if (r.razon_ausencia && !existing.razon_ausencia) {
                existing.razon_ausencia = r.razon_ausencia;
                hasChanges = true;
              }
              if (r.razon_justificac && !existing.razon_justificac) {
                existing.razon_justificac = r.razon_justificac;
                hasChanges = true;
              }
              if (r.timestamp && !existing.timestamp) {
                existing.timestamp = r.timestamp;
                hasChanges = true;
              }
            }
          });
          if ((hasChanges || quitados > 0) && window.idDetalleActual === id) {
            todosRegs = (e.registros || []).map(r => {
              const fNorm = normalizarFechaStr(r.fecha);
              return fNorm ? { ...r, fecha: fNorm } : r;
            });
            regs = todosRegs.filter(r => r.fecha >= R_INI && r.fecha <= R_FIN)
              .sort((a, b) => b.fecha.localeCompare(a.fecha));
            rebuildTable();
          }
        }
      } catch (err) {
        console.warn("Aviso cargando registros históricos en segundo plano:", err);
        if (forzar) historialNoVerificado = true;
      }
      }
      if (verificandoHistorial) {
        verificandoHistorial = false;
        if (window.idDetalleActual === id) rebuildTable();
      }
    })();
  }

  // Se recalculan en cada rebuildTable: el histórico llega después y las tarjetas quedaban con lo que había al abrir
  let entT, salT, almP, almF, dias, tardT, pE, pS, puntualidadVal, puntualidadColor;
  function calcularTarjetas() {
    entT = regs.filter(r => r.tipo === 'ENTRADA').length;
    salT = regs.filter(r => r.tipo === 'SALIDA').length;
    const resAlm = calcularAlmuerzosPeriodo(e, R_INI, R_FIN);
    almP = resAlm.almPlanta;
    almF = resAlm.almFuera;
    dias = new Set(regs.filter(r => r.tipo === 'ENTRADA').map(r => r.fecha)).size;

    let sE = 0, cE = 0, sS = 0, cS = 0;
    tardT = 0;
    regs.forEach(r => {
      let m = obtenerMinutos(r.hora);
      if (m === null) return;
      if (r.tipo === 'ENTRADA') {
        sE += m;
        cE++;
        const esFestivo = esFeriadoODomingo(r.fecha) || (new Date(r.fecha + 'T12:00:00').getDay() === 6);
        if (!esFestivo && !window.ReglasJornada.atrasoAnulado(r.fecha, m - refEntradaDe(e, r.fecha)) && m > refEntradaDe(e, r.fecha) + window.ReglasJornada.toleranciaDe(r.fecha)
        && m - refEntradaDe(e, r.fecha) > minPermisoAlIngreso(r.fecha, refEntradaDe(e, r.fecha), m)) tardT++;
      } else if (r.tipo === 'SALIDA' || r.tipo === 'SALIDA_CAMPO') { // las ausencias (hora 00:00) no cuentan en el promedio
        sS += m;
        cS++;
      }
    });
    pE = cE ? Math.round(sE / cE) : null;
    pS = cS ? Math.round(sS / cS) : null;
    puntualidadVal = dias ? Math.max(0, Math.round((1 - tardT / dias) * 100)) : 100;
    puntualidadColor = puntualidadVal >= 90 ? 'var(--green)' : puntualidadVal >= 70 ? 'var(--amber)' : 'var(--red)';
  }
  const textoToleranciaDet = () => (typeof esEmpleadoPasante === 'function' && esEmpleadoPasante(e))
    ? 'Horario flexible'
    : window.ReglasJornada.textoTolerancia(refEntradaDe(e, getLocalHoyStr()), R_FIN);
  const diasTrabHtml = () => `${dias} <span style="font-size:11px; color:#5b6b82; font-weight:500;">(${entT}e/${salT}s)</span>`;
  const chipPuntualHtml = () => tardT > 0
    ? `<span id="detChipPuntual" class="emp-chip chip-warning" title="${tardT} tardanzas"><i class="fas fa-clock"></i> ${tardT} tardanzas</span>`
    : `<span id="detChipPuntual" class="emp-chip chip-success" title="Sin atrasos"><i class="fas fa-check-circle"></i> Puntual</span>`;
  calcularTarjetas();

  let totTP = 0, totTM = 0, totTJ = 0, totHoras = 0, totAtrasos = 0, totDescanso = 0;
  let totDescontarTarjeta = 0; // la tarjeta muestra lo mismo que el total de la columna T. Descontar
  let thH = 0, thM = 0;

  // Banner del detalle: aviso del historial archivado (verificando / no verificado) + fechas por regularizar
  function bannerDetalleHTML(listaFechas) {
    if (verificandoHistorial) {
      return '<div style="font-size:11px; color:#475569; background:#f1f5f9; border:1px solid #e2e8f0; border-radius:8px; padding:6px 10px; margin-bottom:6px;"><i class="fas fa-spinner fa-spin"></i> Verificando el historial archivado: las inasistencias se muestran cuando termine.</div>';
    }
    const aviso = historialNoVerificado
      ? '<div style="font-size:11px; color:#92400e; background:#fffbeb; border:1px solid #fde68a; border-radius:8px; padding:6px 10px; margin-bottom:6px;"><i class="fas fa-exclamation-triangle"></i> No se pudo consultar el historial archivado: confirma las inasistencias antes de gestionarlas.</div>'
      : '';
    return aviso + generarBannerRegularizarHTML(listaFechas);
  }

  function generarBannerRegularizarHTML(listaFechas) {
    if (!listaFechas || listaFechas.length === 0) {
      return `
        <div id="bannerFechasRegularizar" style="background: #f0fdf4; border: 1px solid #bbf7d0; border-left: 5px solid #16a34a; border-radius: 10px; padding: 7px 14px; margin-bottom: 12px; display: flex; align-items: center; gap: 8px; font-size: 11.5px; color: #166534; font-weight: 600;">
          <i class="fas fa-check-circle" style="color: #16a34a; font-size: 14px;"></i>
          <span>Asistencia al día: No hay fechas pendientes de regularizar en este período.</span>
        </div>`;
    }

    const chipsHtml = listaFechas.map(it => `
      <div style="display:inline-flex; align-items:center; background:#ffffff; border:1.5px solid #f97316; border-radius:7px; overflow:hidden; box-shadow:0 1px 3px rgba(0,0,0,0.06); transition:all 0.15s ease;">
        <button type="button" onclick="window.enfocarFechaEnDetalle('${it.fecha}')" class="btn-chip-regularizar-detalle" style="background:#ffffff; border:none; color:#9a3412; padding:4px 8px; font-size:11px; font-weight:700; cursor:pointer; display:inline-flex; align-items:center; gap:5px;" title="Clic para ir directamente al registro del ${it.fecha}${it.minutos ? ' (' + it.minutos + ' min)' : ''}">
          <i class="fas fa-calendar-day" style="color:#ea580c; font-size:10px;"></i>
          <span>${it.label}</span>
          <span style="background:#ffedd5; color:#c2410c; padding:1px 5px; border-radius:4px; font-size:11px; font-weight:700; border:1px solid #fed7aa;">${it.motivo}</span>
        </button>
        <button type="button" onclick="event.stopPropagation(); window.solicitarRegularizacionWhatsApp('${e.id}', '${it.fecha}', '${it.motivo}')" style="background:#f0fdf4; border:none; border-left:1px solid #fed7aa; color:#16a34a; padding:4px 7px; cursor:pointer; font-size:11px; display:inline-flex; align-items:center;" title="Solicitar justificativo al colaborador por WhatsApp">
          <i class="fab fa-whatsapp"></i>
        </button>
      </div>
    `).join('');

    return `
      <div id="bannerFechasRegularizar" style="background: linear-gradient(135deg, #fff7ed 0%, #ffedd5 100%); border: 1.5px solid #fb923c; border-left: 5px solid #ea580c; border-radius: 10px; padding: 10px 14px; margin-bottom: 12px; display: flex; flex-direction: column; gap: 8px; box-shadow: 0 2px 6px rgba(234,88,12,0.08);">
        <div style="display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 8px;">
          <div style="display: flex; align-items: center; gap: 8px;">
            <i class="fas fa-calendar-times" style="color: #ea580c; font-size: 15px;"></i>
            <span style="font-weight: 800; font-size: 12.5px; color: #9a3412;">
              Fechas que deben regularizarse (${listaFechas.length}):
            </span>
          </div>
          <span style="font-size: 11px; color: #c2410c; font-weight: 600;">
            <i class="fas fa-hand-pointer"></i> Haz clic en una fecha para ir directamente a su fila en la tabla
          </span>
        </div>
        <div style="display: flex; gap: 6px; flex-wrap: wrap; max-height: 120px; overflow-y: auto; padding: 2px;">
          ${chipsHtml}
        </div>
      </div>`;
  }

  function rebuildTable() {
    let porDia = {};
    // Asegurar que los registros estén ordenados cronológicamente para el emparejamiento
    [...regs].sort((a, b) => {
      if (a.timestamp && b.timestamp) return (window.compararRegistros ? window.compararRegistros(a, b) : String(a.timestamp).localeCompare(String(b.timestamp)));
      return String(a.hora || '').localeCompare(String(b.hora || ''));
    }).forEach(r => {
      // Normalizar la fecha a YYYY-MM-DD para evitar fechas mal formateadas de Sheets
      const fechaNorm = normalizarFechaStr(r.fecha);
      if (!fechaNorm || (window.ReglasJornada && window.ReglasJornada.diaAnulado && window.ReglasJornada.diaAnulado(fechaNorm))) return;
      if (!porDia[fechaNorm]) porDia[fechaNorm] = { registros: [], almuerzo: null };
      
      const rTipo = String(r.tipo || '').toUpperCase();
      const rH = (r.hora || '').slice(0, 5); // HH:mm
      
      // Evitar registros duplicados para el mismo día, tipo y hora (mismo minuto)
      const yaExiste = porDia[fechaNorm].registros.some(ex => {
        const exTipo = String(ex.tipo || '').toUpperCase();
        const exH = (ex.hora || '').slice(0, 5);
        if (ex.id && r.id && ex.id === r.id) return true;
        if (exTipo === rTipo && exH && rH && exH === rH) return true;
        const esSalidaEx = exTipo.includes('SALIDA');
        const esSalidaR = rTipo.includes('SALIDA');
        if (esSalidaEx && esSalidaR && exH && rH && exH === rH) return true;
        const esEntradaEx = exTipo.includes('ENTRADA') || exTipo.includes('RETORNO');
        const esEntradaR = rTipo.includes('ENTRADA') || rTipo.includes('RETORNO');
        if (esEntradaEx && esEntradaR && exH && rH && exH === rH) return true;
        return false;
      });

      if (!yaExiste) {
        porDia[fechaNorm].registros.push(r);
      } else {
        const ex = porDia[fechaNorm].registros.find(x => {
          const exTipo = String(x.tipo || '').toUpperCase();
          const exH = (x.hora || '').slice(0, 5);
          return (x.id && r.id && x.id === r.id) || (exTipo === rTipo && exH === rH);
        });
        if (ex) {
          if (!ex.timestamp && r.timestamp) ex.timestamp = r.timestamp;
          if (r.permiso_personal_mins) ex.permiso_personal_mins = r.permiso_personal_mins;
          if (r.permiso_medico_mins) ex.permiso_medico_mins = r.permiso_medico_mins;
          if (r.tiempo_justificado_mins) ex.tiempo_justificado_mins = r.tiempo_justificado_mins;
          if (r.razon_permiso) ex.razon_permiso = r.razon_permiso;
          if (r.razon_ausencia && !ex.razon_ausencia) ex.razon_ausencia = r.razon_ausencia;
          if (r.razon_justificac && !ex.razon_justificac) ex.razon_justificac = r.razon_justificac;
        }
      }
      if (r.tipo === 'ENTRADA' && r.almuerzo) porDia[fechaNorm].almuerzo = r.almuerzo;
    });

    // Agregar las vacaciones al objeto porDia como registros virtuales de tipo VACACIONES
    vacacionesList.forEach(v => {
      const fNorm = normalizarFechaStr(v.fecha);
      if (!fNorm) return;
      if (fNorm >= R_INI && fNorm <= R_FIN) {
        if (!porDia[fNorm]) {
          porDia[fNorm] = { registros: [], almuerzo: null };
        }
        // Si el colaborador ya tiene marcaciones de asistencia reales (ENTRADA / SALIDA) en este día, NO inyectar vacación virtual
        const tieneMarcacionesReales = porDia[fNorm].registros.some(r => {
          const t = String(r.tipo || '').toUpperCase();
          return ['ENTRADA', 'SALIDA', 'RETORNO_CAMPO', 'SALIDA_CAMPO', 'ENTRADA_CAMPO'].includes(t);
        });
        if (tieneMarcacionesReales) {
          return;
        }
        // Evitar duplicar si por alguna razón ya existe un registro de tipo VACACIONES o VACACION en ese día
        const yaExiste = porDia[fNorm].registros.some(r => r.tipo === 'VACACIONES' || r.tipo === 'VACACION');
        if (!yaExiste) {
          porDia[fNorm].registros.push({
            id: `${id}_VACACIONES_${fNorm}_000000`,
            empleadoId: id,
            tipo: 'VACACIONES',
            fecha: fNorm,
            razon_ausencia: 'Vacación',
            justificado: 'SI'
          });
        }
      }
    });

    // Asegurar que todos los días laborables del rango (desde fecha de ingreso hasta ayer) existan en porDia
    // CRÍTICO: Excluir hoy (fecha actual) de la inyección de inasistencias porque está en curso
    const hoyStrLocal = (typeof getLocalHoyStr === 'function') ? getLocalHoyStr() : new Date().toISOString().split('T')[0];
    const dHoy = new Date(hoyStrLocal + 'T12:00:00');
    dHoy.setDate(dHoy.getDate() - 1);
    const ayerStrLocal = dHoy.toISOString().split('T')[0];
    let limiteFinLocal = (R_FIN && R_FIN < ayerStrLocal) ? R_FIN : ayerStrLocal;
    const fSalidaEmp = (e.fecha_salida || e.fechaDesvinculacion) ? (normalizarFechaStr(e.fecha_salida || e.fechaDesvinculacion) || e.fecha_salida) : null;
    if (fSalidaEmp && fSalidaEmp < limiteFinLocal) {
      limiteFinLocal = fSalidaEmp;
    }

    const fechaInicioEfectiva = (typeof window.obtenerFechaInicioEfectivaEmpleado === 'function')
      ? window.obtenerFechaInicioEfectivaEmpleado(e, R_INI)
      : (e.fecha_ingreso || R_INI);
    let inicioEvalEmp = (fechaInicioEfectiva && fechaInicioEfectiva > R_INI) ? fechaInicioEfectiva : R_INI;

    // 1. Días laborables del período previos al ingreso/registro del usuario (usuario recién registrado)
    // Se registran con marca neutral 'previoAlRegistro' para NO acusar inasistencias injustificadas
    if (fechaInicioEfectiva && fechaInicioEfectiva > R_INI) {
      const dPrev = new Date(fechaInicioEfectiva + 'T12:00:00');
      dPrev.setDate(dPrev.getDate() - 1);
      const finPrevio = dPrev.toISOString().split('T')[0];
      if (R_INI <= finPrevio) {
        const diasPrevios = (typeof obtenerDiasHabiles === 'function') ? obtenerDiasHabiles(R_INI, finPrevio) : [];
        diasPrevios.forEach(fPrev => {
          if (!porDia[fPrev]) {
            porDia[fPrev] = { registros: [], almuerzo: null, previoAlRegistro: true };
          }
        });
      }
    }

    // 2. Días laborables ordinarios desde su inicio efectivo hasta ayer (evaluación de inasistencia)
    if (inicioEvalEmp && limiteFinLocal && inicioEvalEmp <= limiteFinLocal) {
      const diasHabilesRango = (typeof obtenerDiasHabiles === 'function') ? obtenerDiasHabiles(inicioEvalEmp, limiteFinLocal) : [];
      diasHabilesRango.forEach(fHab => {
        if (!porDia[fHab]) {
          porDia[fHab] = verificandoHistorial
            ? { registros: [], almuerzo: null, verificandoHistorial: true }
            : { registros: [], almuerzo: null, faltaInasistencia: true };
        }
      });
    }

    // Ordenar de más reciente a más antiguo (YYYY-MM-DD → comparación de string correcta)
    let fechasOrdenadas = Object.keys(porDia).filter(f => f && /^\d{4}-\d{2}-\d{2}$/.test(f)).sort((a, b) => b.localeCompare(a));

    // Mostrar todos los días del período
    // Acumuladores para la fila de totales
    totTP = 0; totTM = 0; totTJustificado = 0; totTJ = 0; totHoras = 0; totAtrasos = 0; totDescanso = 0;
    let totH50 = 0, totH100 = 0, totHCN = 0, totHC50 = 0, totHC100 = 0;
    let totExtra50 = 0, totExtra100 = 0;
    let totEmpresa = 0, totCampo = 0, totSalidaTemprana = 0;
    let totDescuentoBruto = 0;
    let totDescuentoBrutoTotalRaw = 0;
    let totDescuentoNeto = 0;
    const diasDescontar = []; // cuadro «¿De dónde sale T. Descontar?»
    const esSuperPermiso = ['7', '1058'].includes(String(sessionData.id || ''));
    let fechasARegularizar = [];
    const esPasanteDet = (typeof esEmpleadoPasante === 'function') && esEmpleadoPasante(e);

    // Bolsa de 4 h del período: cálculo compartido con la app (JS/reglas_jornada.js, comparado día por día con el
    // cálculo anterior el 2026-11-11 sin diferencias). Los permisos personales por horas aprobados con parte cargada
    // a vacaciones no se vuelven a descontar ese día (fase 2 de permisos).
    const mapBeneficioPorDia = window.ReglasJornada.calcularBolsa({ empleado: e, porDia, hoy: hoyStrLocal, solicitudes: solicitudesPermisoEmp }).porDia;
    // Desde el 26/11/2026 lo que supera la bolsa va primero a vacaciones (cargo_jornada.gs, cada noche): aquí se resta
    // de T. Descontar lo que ya se cargó a vacaciones; lo que aún no calcula el servidor se marca «a vacaciones si hay saldo».
    const RJd = window.ReglasJornada;
    const cargoJ = RJd.cargosJornadaDe ? RJd.cargosJornadaDe(e) : { por_dia: {}, hasta: '' };
    const repartoVacDia = (f, n) => {
      if (!RJd.CARGO_VACACIONES_DESDE || f < RJd.CARGO_VACACIONES_DESDE || !(n > 0)) return { min: 0, pendiente: false };
      const c = cargoJ.por_dia[f];
      if (c && f <= cargoJ.hasta) return { min: Math.min(n, Number(c.vac) || 0), pendiente: false };
      return { min: 0, pendiente: !(f <= cargoJ.hasta) || !c };
    };

    let filas = fechasOrdenadas.map(f => {
      let d = porDia[f];
      if (d.verificandoHistorial) {
        const fP = f.split('-');
        const diaSem = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'][new Date(f + 'T12:00:00').getDay()];
        return `<tr id="fila-fecha-${f}" class="fila-verificando">
        <td style="white-space:nowrap; font-weight:600; font-size:11px; padding:6px 8px;">${diaSem} ${fP[2]}/${fP[1]}</td>
        <td colspan="9" style="font-size:11px; padding:6px 12px; color:#64748b; background:#f8fafc; border-left:3px solid #cbd5e1;">
          <i class="fas fa-spinner fa-spin" style="font-size:10px;"></i> Verificando historial archivado… <span style="color:#5b6b82;">(sin marcaciones en la copia local)</span>
        </td>
      </tr>`;
      }
      let regsDia = [...d.registros].sort((a, b) => {
        if (a.timestamp && b.timestamp) return (window.compararRegistros ? window.compararRegistros(a, b) : String(a.timestamp).localeCompare(String(b.timestamp)));
        return String(a.hora || '').localeCompare(String(b.hora || ''));
      });
      const dayOfWeek = new Date(f + 'T12:00:00').getDay();
      const esFestivo = esFeriadoODomingo(f) || (dayOfWeek === 6);
      const esMarcacionOrdinaria = (tipo) => ['ENTRADA', 'SALIDA', 'ESTADO', 'SOLO_ALMUERZO'].includes(String(tipo).toUpperCase());
      const esAusenciaTipo = (tipo) => !esMarcacionOrdinaria(tipo);

      const tieneAsistencia = regsDia.some(r => ['ENTRADA', 'SALIDA', 'RETORNO_CAMPO', 'SALIDA_CAMPO', 'ENTRADA_CAMPO'].includes(String(r.tipo || '').toUpperCase()));
      const esFalta = regsDia.some(r => esAusenciaTipo(r.tipo)) || !tieneAsistencia;

      const esCampoHoy = regsDia.some(r => {
        const t = String(r.tipo || r.tipo_salida || '').toUpperCase();
        const modo = String(r.modo || r.modo_trabajo || '').toUpperCase();
        const raz = String(r.razon_ausencia || r.razon_permiso || r.razon_justificac || r.razon_salida || r.observacion || '').toUpperCase();
        const est = String(r.estado || '').toUpperCase();
        return t.includes('CAMPO') || modo.includes('CAMPO') || raz.includes('CAMPO') || est.includes('CAMPO');
      });

      const isJustificado = esCampoHoy || regsDia.some(r => {
        const tipo = String(r.tipo || r.tipo_salida || '').toUpperCase();
        const razAus = String(r.razon_ausencia || '').trim();
        // Si el colaborador asistió a trabajar, un residuo de vacación no debe anular atrasos ni justificar falta
        if (tieneAsistencia && (tipo.includes('VACAC') || razAus.toUpperCase().includes('VACAC'))) {
          return false;
        }
        if (r.justificado === 'SI' || r.justificado === true || r.justificada === 'SI' || r.justificada === true) {
          if (tieneAsistencia && (tipo.includes('VACAC') || razAus.toUpperCase().includes('VACAC'))) return false;
          return true;
        }
        const razPerm = String(r.razon_permiso || '').trim();
        const razJust = String(r.razon_justificac || '').trim();
        if (razAus && !['—', '-', '', 'INASISTENCIA', 'FALTA INJUSTIFICADA', 'INJUSTIFICADA'].includes(razAus.toUpperCase())) return true;
        if (razPerm && !['—', '-', '', 'INASISTENCIA', 'FALTA INJUSTIFICADA', 'INJUSTIFICADA'].includes(razPerm.toUpperCase())) return true;
        if (razJust && !['—', '-', ''].includes(razJust.toUpperCase())) return true;
        if (tipo && !['ENTRADA', 'SALIDA', 'ESTADO', 'SOLO_ALMUERZO'].includes(tipo)) {
          if (tipo.includes('JUSTIFIC') || tipo.includes('CAMPO') || tipo.includes('VACAC') || tipo.includes('MEDIC') || tipo.includes('CALAMIDAD') || tipo.includes('CUMPLE') || tipo.includes('PERSONAL')) return true;
        }
        return false;
      });

      let periodosDia = [];
      let entradaPendiente = null;
      let minutosPermisoHoy = 0;
      let ultimoSalidaMins = null, ultimoSalidaReg = null;

      regsDia.forEach(r => {
        const tipo = String(r.tipo || '').toUpperCase();
        if (tipo === 'ENTRADA' || tipo === 'RETORNO_CAMPO' || tipo === 'ENTRADA_CAMPO') {
          let mE = obtenerMinutos(r.timestamp || r.hora);
          if (entradaPendiente) {
            let mPend = obtenerMinutos(entradaPendiente.timestamp || entradaPendiente.hora);
            if (mPend !== null && mE !== null && Math.abs(mE - mPend) <= 2) {
              return; // Entrada duplicada consecutiva, ignorar
            }
          }
          if (ultimoSalidaMins !== null && mE !== null && mE > ultimoSalidaMins) {
            minutosPermisoHoy += (mE - ultimoSalidaMins);
          }
          entradaPendiente = r;
        } else if (tipo === 'SALIDA' || tipo === 'SALIDA_CAMPO' || tipo === 'SALIDA_PASANTE' || r.tipo_salida === 'SALIDA_PASANTE' || r.razon_salida === 'salida_pasante') {
          if (entradaPendiente) {
            periodosDia.push({ entrada: entradaPendiente, salida: r });
            ultimoSalidaMins = obtenerMinutos(r.timestamp || r.hora);
            entradaPendiente = null;
          } else {
            // Protección contra salidas duplicadas consecutivas: si el último período ya tiene salida con hora idéntica (dentro de 2 minutos)
            const ultP = periodosDia[periodosDia.length - 1];
            if (ultP && ultP.salida) {
              let mUlt = obtenerMinutos(ultP.salida.timestamp || ultP.salida.hora);
              let mCur = obtenerMinutos(r.timestamp || r.hora);
              if (mUlt !== null && mCur !== null && Math.abs(mCur - mUlt) <= 2) {
                // Es un duplicado evidente de la salida anterior, ignorar y no crear fila fantasma
                return;
              }
            }
            periodosDia.push({ entrada: null, salida: r });
          }
        }
      });
      if (entradaPendiente) periodosDia.push({ entrada: entradaPendiente, salida: null });
      if (periodosDia.length === 0) periodosDia.push({ entrada: null, salida: null });

      // Mostrar todos los tramos de horas de forma limpia y legible
      let horaE = periodosDia.map(p => {
        return p.entrada ? formatearHora(p.entrada.timestamp || p.entrada.hora) : '--:--';
      }).join('<br>');

      let horaS = periodosDia.map(p => {
        return p.salida ? formatearHora(p.salida.timestamp || p.salida.hora) : '--:--';
      }).join('<br>');

      let aBadge;
      if (d.almuerzo === 'SI' || d.almuerzo === 'PLANTA') {
        aBadge = '<span class="pill ok">🏢 Sí</span>';
      } else if (d.almuerzo === 'NO' || d.almuerzo === 'FUERA') {
        aBadge = '<span class="pill" style="background:#dbeafe; color:#1e40af;">🏠 No</span>';
      } else if (f > hoyStrLocal || !tieneAsistencia) {
        aBadge = '<span style="color:#5b6b82;">—</span>';
      } else {
        aBadge = '<span class="pill dim">❓ —</span>';
      }
      if (esMaster && !esFalta && (tieneAsistencia || d.almuerzo)) {
        aBadge = `<span class="editable-pill" onclick="event.stopPropagation();cambiarEstadoAlmuerzo('${e.id}', '${(d.almuerzo === 'SI' || d.almuerzo === 'PLANTA') ? 'NO' : 'SI'}', '${f}')">${aBadge}</span>`;
      }

      let primerReg = regsDia.find(r => r.tipo === 'ENTRADA' || r.tipo === 'RETORNO_CAMPO' || r.tipo === 'ENTRADA_CAMPO');
      let atrasoMins = 0, toleradoMins = 0;
      const esPasanteDet = (typeof esEmpleadoPasante === 'function') && esEmpleadoPasante(e);
      if (primerReg && !esPasanteDet && !esFestivo) { // sábado, domingo y feriado: sin atraso
        let mE = obtenerMinutos(primerReg.timestamp || primerReg.hora);
        let refEntrada = esFestivo ? 420 : refEntradaDe(e, f);
        if (mE !== null && mE > refEntrada + window.ReglasJornada.toleranciaDe(f) && !window.ReglasJornada.atrasoAnulado(f, mE - refEntrada)) atrasoMins = mE - refEntrada;
        toleradoMins = window.ReglasJornada.minutosEnTolerancia(mE, refEntrada, f);
      }

      let razonesBadges = [];
      regsDia.forEach(r => {
        if (r.razon_entrada_tardia) {
          let txt = r.razon_entrada_tardia;
          let ico = '📌';
          if (txt === 'permiso_medico') { txt = 'Permiso médico'; ico = '🏥'; }
          else if (txt === 'cumpleanos') { txt = 'Cumpleaños'; ico = '🎂'; }
          else if (txt === 'permiso_personal') { txt = 'Permiso personal'; ico = '📋'; }
          else if (txt === 'salida_campo') { txt = 'Salida a Campo'; ico = '🚗'; }
          else if (txt === 'salida_justificada') { txt = 'Entrada Justif.'; ico = '✅'; }
          let q = r.quien_justifica_entrada ? ` (${r.quien_justifica_entrada})` : '';
          razonesBadges.push(`<span class="pill" style="background:#e0e7ff; color:#3730a3; font-size:11px;">${ico} ${txt}${q}</span>`);
        }
        if (r.razon_salida_temprana) {
          let txt = r.razon_salida_temprana;
          let ico = '📌';
          if (txt === 'permiso_medico') { txt = 'Permiso médico'; ico = '🏥'; }
          else if (txt === 'cumpleanos') { txt = 'Cumpleaños'; ico = '🎂'; }
          else if (txt === 'permiso_personal') { txt = 'Permiso personal'; ico = '📋'; }
          else if (txt === 'salida_campo') { txt = 'Salida a Campo'; ico = '🚗'; }
          else if (txt === 'salida_justificada') { txt = 'Justificada'; ico = '✅'; }
          let q = r.quien_justifica ? ` (${r.quien_justifica})` : '';
          razonesBadges.push(`<span class="pill" style="background:#fce7f3; color:#831843; font-size:11px;">${ico} ${txt}${q}</span>`);
        }
        if (r.tipo_salida && r.tipo_salida.includes('PERMISO')) {
          let txt = r.razon_permiso || 'Permiso';
          let ico = '👤';
          if (txt.toLowerCase().includes('medico')) ico = '🏥';
          razonesBadges.push(`<span class="pill" style="background:#c7d2fe; color:#3730a3; font-size:11px;">${ico} ${txt}</span>`);
        } else if (r.tipo_salida === 'SALIDA_PASANTE' || r.razon_salida === 'salida_pasante') {
          razonesBadges.push(`<span class="pill" style="background:#ede9fe; color:#6d28d9; font-size:11px;">🎓 Salida Pasante</span>`);
        } else if (r.razon_salida) {
          let txt = r.razon_salida;
          let ico = '📌';
          if (txt === 'permiso_medico') { txt = 'Permiso médico'; ico = '🏥'; }
          else if (txt === 'cumpleanos') { txt = 'Cumpleaños'; ico = '🎂'; }
          else if (txt === 'permiso_personal') { txt = 'Permiso personal'; ico = '📋'; }
          else if (txt === 'salida_campo') { txt = 'Salida a Campo'; ico = '🚗'; }
          else if (txt === 'salida_justificada') { txt = 'Justificada'; ico = '✅'; }
          let q = r.quien_justifica ? ` (${r.quien_justifica})` : '';
          razonesBadges.push(`<span class="pill" style="background:#fce7f3; color:#831843; font-size:11px;">${ico} ${txt}${q}</span>`);
        }
        if (r.razon_ausencia || r.razon_justificac) {
          let txt = r.razon_ausencia || r.razon_justificac;
          let ico = '✏️';
          if (txt === 'Vacación' || txt === 'Vacacion') ico = '🏖️';
          else if (txt === 'Permiso Médico') ico = '🩺';
          else if (txt === 'Permiso Personal') ico = '👤';
          else if (txt === 'Calamidad Doméstica') ico = '🏠';
          else if (txt === 'Trabajo de Campo' || txt === 'Salida a Campo') { txt = 'Salida a Campo'; ico = '🚗'; }
          else if (r.razon_justificac) ico = '✅';
          razonesBadges.push(`<span class="pill" style="background:#fff7ed; color:#c2410c; border:1px solid #fed7aa; font-size:11px;">${ico} ${escapeHtml(txt)}</span>`);
        }
      });

      // RAZÓN: solo mostrar razón de ausencia del día (vacación, feriado, fin de semana, permiso)
      // ponytail: badges de salida/campo se omiten aquí — ya visibles en otras columnas
      let razonDia = '';
      if (dayOfWeek === 0) razonDia = '🅢 Domingo';
      else if (dayOfWeek === 6) razonDia = '🅢 Sábado';
      else if (esFeriadoODomingo(f)) razonDia = '🏛️ Feriado';

      let razonAusenciaVal = '';
      let razonJustificadaVal = '';
      regsDia.forEach(r => {
        const t = String(r.tipo || r.tipo_salida || '').toUpperCase();
        let tipoLegible = '';
        if (t === 'VACACIONES' || t === 'VACACION') tipoLegible = 'Vacación';
        else if (t === 'PERMISO_MEDICO') tipoLegible = 'Permiso Médico';
        else if (t === 'PERMISO_PERSONAL') tipoLegible = 'Permiso Personal';
        else if (t === 'CALAMIDAD_DOMESTICA') tipoLegible = 'Calamidad Doméstica';
        else if (t === 'TRABAJO_DE_CAMPO' || t === 'SALIDA_A_CAMPO' || t === 'SALIDA_CAMPO' || t === 'ENTRADA_CAMPO') tipoLegible = 'Salida a Campo';
        else if (t === 'CUMPLEAÑOS' || t === 'CUMPLEANOS') tipoLegible = 'Cumpleaños';
        else if (t === 'SALIDA_JUSTIFICADA' || t === 'FALTA_JUSTIFICADA') tipoLegible = 'Salida Justificada';

        const obsTexto = String(r.razon_ausencia || r.razon_justificac || '').trim();
        if (tipoLegible) {
          razonAusenciaVal = tipoLegible;
          if (obsTexto && obsTexto !== tipoLegible && obsTexto !== '—' && obsTexto !== '-') {
            razonJustificadaVal = obsTexto;
          }
        } else if (obsTexto && obsTexto !== '—' && obsTexto !== '-') {
          razonAusenciaVal = obsTexto;
        } else if (r.justificado === 'SI' && r.razon_justificac) {
          razonJustificadaVal = r.razon_justificac;
        }
      });

      // RAZÓN: Mostrar badge estilizado de razón o '—' si es marcación normal
      let razonDisplayHtml = '<span style="color:#5b6b82; font-size:11px;">—</span>';
      const razonTextoFinal = razonAusenciaVal || razonJustificadaVal;
      if (razonTextoFinal) {
        let rIco = '📌';
        const rLower = (razonAusenciaVal || razonTextoFinal).toLowerCase();
        if (rLower.includes('vacac')) rIco = '🏖️';
        else if (rLower.includes('medico')) rIco = '🩺';
        else if (rLower.includes('personal')) rIco = '👤';
        else if (rLower.includes('calamidad')) rIco = '🏠';
        else if (rLower.includes('cumplea')) rIco = '🎂';
        else if (rLower.includes('justif')) rIco = '✅';
        else if (rLower.includes('campo')) rIco = '🚗';
        else if (rLower.includes('feriado')) rIco = '🏛️';

        let badgeLabel = razonAusenciaVal || razonTextoFinal;
        if (razonJustificadaVal && razonAusenciaVal && razonJustificadaVal !== razonAusenciaVal) {
          badgeLabel = `${razonAusenciaVal}: ${razonJustificadaVal}`;
        }
        razonDisplayHtml = `<span class="pill" style="background:#f5f3ff; color:#6d28d9; font-size:11px; font-weight:700; border:1px solid #ddd6fe;" title="${escapeHtml(razonTextoFinal)}">${rIco} ${escapeHtml(badgeLabel)}</span>`;
      }

      let rowStyle = "";
      let badgeDia = "";
      if (dayOfWeek === 0) {
        rowStyle = "background-color: rgba(239, 68, 68, 0.04);";
        badgeDia = `<span class="pill danger" style="font-size: 11px; padding: 1px 6px; margin-top: 4px; display: inline-block; font-weight: 700;">DOMINGO</span>`;
      } else if (dayOfWeek === 6) {
        rowStyle = "background-color: rgba(245, 158, 11, 0.04);";
        badgeDia = `<span class="pill warn" style="font-size: 11px; padding: 1px 6px; margin-top: 4px; display: inline-block; font-weight: 700;">SÁBADO</span>`;
      } else if (esFeriadoODomingo(f)) {
        rowStyle = "background-color: rgba(99, 102, 241, 0.04);";
        badgeDia = `<span class="pill indigo" style="font-size: 11px; padding: 1px 6px; margin-top: 4px; display: inline-block; font-weight: 700;">FERIADO</span>`;
      } else {
        badgeDia = `<span class="pill ok" style="font-size: 11px; padding: 1px 6px; margin-top: 4px; display: inline-block; font-weight: 700;">LABORAL</span>`;
      }

      const targetEmpId = String(e.id || id || window.idDetalleActual || '').trim();
      const diaSemana = obtenerDiaSemanaStr(f);
      let fechaFormateada = `<span style="font-size:11px;color:var(--g400);display:block;margin-bottom:2px;">${diaSemana}</span>
        <button type="button" class="btn-fecha-gestionar" onclick="event.stopPropagation(); window.abrirModalGestionJornada('${targetEmpId}', '${f}')" style="background:#eef2ff; border:1.5px solid #c7d2fe; color:#4338ca; padding:3px 8px; border-radius:7px; font-weight:800; font-size:11.5px; cursor:pointer; display:inline-flex; align-items:center; gap:5px; box-shadow:0 1px 2px rgba(67, 56, 202, 0.08); transition:all 0.15s ease;" title="Clic para gestionar jornada y permisos de esta fecha">
          <span>${f.slice(8, 10)}/${f.slice(5, 7)}</span>
          <i class="fas fa-edit" style="font-size:10px; color:#4f46e5;"></i>
        </button>
        ${badgeDia}`;

      let h50 = 0, h100 = 0, hCN = 0, hC50 = 0, hC100 = 0;
      let minutosTrabajadosHoy = 0;
      let tiempoPersonal = 0;
      let tiempoMedico = 0;
      let tiempoPorJustificar = 0;
      let minsEmpresa = 0;
      let minsCampo = 0;

      ultimoSalidaMins = null;
      ultimoSalidaReg = null;

      let processedLunchGap = false;
      periodosDia.forEach(p => {
        if (!p.entrada || !p.salida) return;
        let mE = obtenerMinutos(p.entrada.hora || p.entrada.timestamp);
        let mS = obtenerMinutos(p.salida.hora || p.salida.timestamp);
        if (mE === null || mS === null || mS <= mE) return;

        let duracion = mS - mE;
        minutosTrabajadosHoy += duracion;

        let enCampo = p.entrada.modo === 'CAMPO' || p.salida.modo === 'CAMPO';
        if (enCampo) {
          minsCampo += duracion;
        } else {
          minsEmpresa += duracion;
        }

        if (ultimoSalidaMins !== null && mE > ultimoSalidaMins) {
          let gap = mE - ultimoSalidaMins;
          if (!processedLunchGap && ultimoSalidaMins >= 690 && ultimoSalidaMins <= 870) {
            let lunchMins = Math.min(45, gap);
            gap -= lunchMins;
            processedLunchGap = true;
          }
          if (gap > 0) {
            let clasif = clasificarGap(ultimoSalidaReg, gap);
            if (clasif.tipo === 'medico') {
              tiempoMedico += gap;
            } else if (clasif.tipo === 'personal') {
              tiempoPersonal += gap;
            } else {
              tiempoPorJustificar += gap;
            }
          }
        }
        ultimoSalidaMins = mS;
        ultimoSalidaReg = p.salida;
      });

      let netWorked = minutosTrabajadosHoy;
      const dscDia = descansoDia(f, periodosDia, e.id, esFestivo, undefined, netWorked > 240 ? ALMUERZO_MIN : 0);
      if (dscDia !== null) {
        // Receso y almuerzo según estuvo presente (desde el 26/09/2026): primero de lo trabajado en empresa
        netWorked -= dscDia;
        const deEmpresa = Math.min(minsEmpresa, dscDia);
        minsEmpresa -= deEmpresa;
        minsCampo -= (dscDia - deEmpresa);
      } else if (netWorked > 240) {
        // 45 min de almuerzo si trabajó más de 4 h (sábado, domingo, feriado y días anteriores al 26/09/2026)
        netWorked -= ALMUERZO_MIN;
        if (minsEmpresa > 240) minsEmpresa -= 45;
        else if (minsCampo > 240) minsCampo -= 45;
      }
      // Columna «Almuerzo / Receso»: lo descontado de las horas trabajadas y por qué
      const descansoAplicado = dscDia !== null ? dscDia : (minutosTrabajadosHoy > 240 ? ALMUERZO_MIN : 0);
      const ajusteDsc = dscDia !== null && !esFestivo ? ajusteDescansoDia(e.id, f) : '';
      totDescanso += minutosTrabajadosHoy > 0 ? descansoAplicado : 0;
      const motivoDsc = ajusteDsc === 'NO' ? 'Ajuste: sin descuento' : ajusteDsc === 'SI' ? 'Ajuste: 45 min'
        : dscDia === null ? (descansoAplicado ? (esFestivo ? 'Más de 4 h' : 'Regla anterior') : 'Menos de 4 h')
        : esFestivo ? (f >= REGLAS_NOV_DESDE ? 'Fin de semana o feriado' : descansoAplicado ? 'Almorzó en planta' : 'Almorzó fuera')
        : descansoAplicado === 45 ? 'Receso + almuerzo' : descansoAplicado === 15 ? 'Solo receso'
        : descansoAplicado === 30 ? 'Solo almuerzo' : 'Sin descanso';
      const colorDsc = ajusteDsc ? '#7c3aed' : (dscDia !== null && !esFestivo && descansoAplicado < 45) ? '#15803d' : '#475569';
      const celdaDescansoHtml = minutosTrabajadosHoy <= 0 ? '<span style="color:#5b6b82;">—</span>'
        : `<span style="font-weight:800; color:${colorDsc};">${descansoAplicado} min</span><div style="font-size:11px; color:#5b6b82; font-weight:600; margin-top:1px;">${motivoDsc}</div>`;
      minsEmpresa = Math.max(0, minsEmpresa);
      minsCampo = Math.max(0, minsCampo);

      let ultSalReg = [...regsDia].reverse().find(r => {
        const t = String(r.tipo || r.tipo_salida || '').toUpperCase();
        return t.includes('SALIDA');
      });
      if (ultSalReg) {
        let mS = obtenerMinutos(ultSalReg.hora || ultSalReg.timestamp);
        if (mS !== null) ultimoSalidaMins = mS;
      }

      let minsSalidaTemprana = 0;
      let refSalida = esFestivo ? 975 : refSalidaDe(e, f);
      if (!esFestivo && !esPasanteDet && ultimoSalidaMins !== null && ultimoSalidaMins < refSalida) {
        minsSalidaTemprana = refSalida - ultimoSalidaMins;
      }

      // Horas extras independientes (no compensan faltantes).
      // Automáticas solo para TALLER y BODEGA (y campo); el resto requiere autorización del supervisor.
      const origenAutorizacion = autorizacionExtrasDia(e, regsDia);
      let autorizadoGlobal = Boolean(origenAutorizacion);

      let extBadgeVal = autorizadoGlobal ? 'SI' : 'NO';
      let extBadge = autorizadoGlobal ? '<span class="pill ok" title="Autorizadas por supervisor">SI</span>' : '<span class="pill dim" title="Sin autorización: las horas extra no se cuentan">NO</span>';
      if (origenAutorizacion === 'campo') {
        extBadge = '<span class="pill ok" title="Auto-autorizado por Campo">CAMPO</span>';
      } else if (origenAutorizacion === 'taller') {
        extBadge = '<span class="pill ok" title="Automático para las áreas TALLER y BODEGA (más de 45 min; tope 120 min en oficina, sin tope en campo)">AUTO</span>';
      }
      let extBadgeHtml = extBadge;
      const extrasPorConfirmar = salidasPorConfirmarDia(e, periodosDia, regsDia, esFestivo).length > 0;
      // Ya confirmadas por un supervisor (salida que completó el sistema): se puede quitar la confirmación
      const extrasConfirmadas = !extrasPorConfirmar && origenAutorizacion
        && regsDia.some(r => esSalidaSinRegistrar(r) && String(r.autoriza || '').toUpperCase().startsWith('SUPERVISOR:'));
      const puedeConfirmarExtras = typeof window.confirmarExtrasDia === 'function' && tienePermisoAdmin();
      if (extrasPorConfirmar) {
        // Salida completada por el sistema: las extras quedan en espera hasta que el supervisor las autorice
        extBadge = '<span class="pill" style="background:#fef3c7; color:#92400e;" title="No registró la salida (la completó el sistema): las horas extra no se cuentan hasta que un supervisor las autorice. Si la hora no es correcta, corrígela antes en Gestionar.">POR CONFIRMAR</span>';
        extBadgeHtml = puedeConfirmarExtras
          ? `${extBadge}<button type="button" class="btn-confirmar-extras" onclick="event.stopPropagation();confirmarExtrasDia('${e.id}', '${f}')" title="Contar las horas extra de este día con la hora de salida que se muestra"><i class="fas fa-check"></i> Confirmar</button>`
          : extBadge;
      } else if (extrasConfirmadas && puedeConfirmarExtras) {
        extBadge = '<span class="pill ok" title="Confirmadas por un supervisor (la salida la completó el sistema). Clic para quitar la confirmación">CONFIRMADO</span>';
        extBadgeHtml = `<span class="editable-pill" onclick="event.stopPropagation();quitarConfirmacionExtras('${e.id}', '${f}')">${extBadge}</span>`;
      } else if (esMaster && regsDia.length > 0 && !esFalta && origenAutorizacion !== 'taller' && origenAutorizacion !== 'campo') {
        extBadgeHtml = `<span class="editable-pill" onclick="event.stopPropagation();editarValorRegistro('${e.id}', '${regsDia[0].tipo}', '${regsDia[0].id}', 'horasExtra', '${extBadgeVal}', '${f}')">${extBadge}</span>`;
      }

      let extraMins50Acum = 0;
      let madrugadaDia = 0;

      periodosDia.forEach(p => {
        if (!p.entrada || !p.salida) return;
        let mE = obtenerMinutos(p.entrada.hora || p.entrada.timestamp);
        let mS = obtenerMinutos(p.salida.hora || p.salida.timestamp);
        if (mS !== null) mS = salidaParaExtras(mS, p.salida, regsDia, esFestivo); // salida sin registrar: extras por confirmar
        if (mE === null || mS === null || mS <= mE) return;
        let duracion = mS - mE;
        let enCampo = p.entrada.modo === 'CAMPO' || p.salida.modo === 'CAMPO';

        if (esFestivo) {
          if (enCampo) {
            if (autorizadoGlobal) hC100 += duracion;
          } else {
            if (autorizadoGlobal) h100 += duracion;
          }
        } else {
          let H_INI = refEntradaDe(e, f), H_FIN = refSalidaDe(e, f);
          const noche = minutosMadrugada(f, mE, mS); // 00:00–06:00: al 100 %
          if (enCampo) {
            hC100 += noche;
            madrugadaDia += noche;
            if (mS <= H_INI || mE >= H_FIN) {
              hC50 += duracion - noche;
            } else {
              let mNormal = Math.min(mS, H_FIN) - Math.max(mE, H_INI);
              let mExtra = duracion - mNormal - noche;
              hCN += mNormal;
              hC50 += mExtra;
            }
          } else {
            if (autorizadoGlobal) { h100 += noche; madrugadaDia += noche; }
            if (autorizadoGlobal && mS > H_FIN) {
              extraMins50Acum += (mS - Math.max(mE, H_FIN));
            }
          }
        }
      });

      if (esFestivo) {
        // Sábado, domingo y feriado: todo al 100 %, menos el almuerzo (30 min; ver almuerzoFinSemana)
        ({ h100, hC100 } = descontarAlmuerzo100(f, periodosDia, h100, hC100));
      } else {
        // 50 %: solo si el día supera 45 min de extra; oficina con tope de 120 min, campo sin tope
        const rep50 = repartirExtra50(extraMins50Acum, hC50, madrugadaDia);
        h50 = rep50.oficina;
        hC50 = rep50.campo;
      }

      let tiempoJustificado = 0;
      const regPermiso = regsDia.find(r => r.tipo === 'ENTRADA') || regsDia.find(r => r.tiempo_justificado_mins || r.permiso_personal_mins || r.permiso_medico_mins) || regsDia[0];
      const persMins = regPermiso ? Number(regPermiso.permiso_personal_mins || 0) : 0;
      const medMins = regPermiso ? Number(regPermiso.permiso_medico_mins || 0) : 0;
      const justMins = regPermiso ? Number(regPermiso.tiempo_justificado_mins || 0) : 0;
      tiempoPersonal += persMins;
      tiempoMedico += medMins;
      tiempoJustificado += justMins;
      const esCumpleDia = beneficioCumpleanosDia(e, f, regsDia, tieneAsistencia);
      if (esCumpleDia) tiempoJustificado = Math.max(tiempoJustificado, 240);

      const esPrevioAlRegistro = Boolean(d.previoAlRegistro);
      const esHoyOFuturo = f >= getLocalHoyStr();
      let netWorkedOrdinario = (typeof calcularNetWorkedOrdinario === 'function') ? calcularNetWorkedOrdinario(periodosDia, esFestivo, f, e.id) : netWorked;
      if ((isJustificado && !tieneAsistencia) || esHoyOFuturo || esPrevioAlRegistro || esPasanteDet) {
        if (esPasanteDet) {
          const tieneEntradaSinSalida = periodosDia.some(p => p.entrada && !p.salida);
          tiempoPorJustificar = tieneEntradaSinSalida ? 60 : 0;
        } else {
          tiempoPorJustificar = 0;
        }
      } else {
        let missingMinutes = esFestivo ? 0 : Math.max(0, 480 - netWorkedOrdinario);
        let totalPermisosHoy = tiempoPersonal + tiempoMedico + tiempoPorJustificar;
        let unaccountedMissing = Math.max(0, missingMinutes - totalPermisosHoy);
        tiempoPorJustificar += unaccountedMissing;
        tiempoPorJustificar = Math.max(0, tiempoPorJustificar - tiempoJustificado);
        if (!esFestivo) tiempoPorJustificar += window.ReglasJornada.penalSinSalidaDe(f) * contarRegistrosInconclusos(periodosDia);
      }

      // Los 45 min de almuerzo son derecho del usuario y neutros: no computan como falta ni atraso
      let missingMinutesDia = esFestivo ? 0 : Math.max(0, 480 - netWorkedOrdinario);
      if (!esFestivo && f >= DESCANSOS_DESDE) minsSalidaTemprana = Math.min(minsSalidaTemprana, missingMinutesDia);
      if (!esFestivo && (atrasoMins + minsSalidaTemprana) > missingMinutesDia) {
        atrasoMins = Math.max(0, missingMinutesDia - minsSalidaTemprana);
      }

      const originalAtrasoMins = atrasoMins;
      const originalSalidaTemprana = minsSalidaTemprana;
      if (esPasanteDet) {
        atrasoMins = 0;
        minsSalidaTemprana = 0;
      } else {
        const tieneJustifEntradaTardia = regsDia.some(r => r.razon_entrada_tardia && !['—', '-', ''].includes(String(r.razon_entrada_tardia).trim()));
        const permisosTotales = tiempoPersonal + tiempoMedico + tiempoJustificado;
        if (tieneJustifEntradaTardia) {
          atrasoMins = 0;
        } else {
          atrasoMins = Math.max(0, originalAtrasoMins - permisosTotales);
        }
        const tieneJustifSalidaTemprana = regsDia.some(r => r.razon_salida_temprana && !['—', '-', ''].includes(String(r.razon_salida_temprana).trim()));
        if (tieneJustifSalidaTemprana) {
          minsSalidaTemprana = 0;
        } else {
          const permisosRestantes = Math.max(0, permisosTotales - (tieneJustifEntradaTardia ? 0 : originalAtrasoMins));
          minsSalidaTemprana = Math.max(0, originalSalidaTemprana - permisosRestantes);
        }
      }

      // Beneficio de 4 horas por período: aplicar valores netos precalculados
      const infoBeneficio = mapBeneficioPorDia[f] || {};
      const consumo4h = infoBeneficio.consumo4h || 0;
      if (infoBeneficio.tjNeto !== undefined) {
        tiempoPorJustificar = infoBeneficio.tjNeto;
      }
      const descuentoDia = (infoBeneficio.descuentoNeto !== undefined)
        ? infoBeneficio.descuentoNeto
        : (tiempoPersonal + (tiempoPorJustificar > 0 ? Math.max(tiempoPorJustificar, atrasoMins) : atrasoMins));
      const vacDia = repartoVacDia(f, descuentoDia);
      const descuentoDiaVis = Math.max(0, descuentoDia - vacDia.min);
      if (atrasoMins > 0 && primerReg) {
        const mIng = obtenerMinutos(primerReg.timestamp || primerReg.hora);
        atrasoMins = Math.max(0, atrasoMins - minPermisoAlIngreso(f, refEntradaDe(e, f), mIng));
      }
      const sinMarcas = !tieneAsistencia;
      const campoDia = (sinMarcas && e.campo_autorizado === true && e.campo_desde && f >= e.campo_desde && f <= (e.campo_hasta || e.campo_desde))
        ? { desde: e.campo_desde, hasta: e.campo_hasta || e.campo_desde, motivo: (e.campo_solicitud && e.campo_solicitud.motivo) || e.campo_motivo || '' }
        : null;
      diasDescontar.push({
        fecha: f, b: infoBeneficio, sinMarcas, conRegistros: regsDia.length > 0, enCurso: f === hoyStrLocal, campo: campoDia,
        aVac: vacDia.min, vacPendiente: vacDia.pendiente,
        sinDatos: Boolean(sinMarcas && window._diasSinDatosAsistencia && window._diasSinDatosAsistencia.has(f))
      });

      const todosRegsConModo = regsDia.filter(r => r.modo);
      const tieneCampo = todosRegsConModo.some(r => r.modo === 'CAMPO');
      const tieneEmpresa = todosRegsConModo.some(r => r.modo === 'EMPRESA' || r.modo === 'OFICINA');
      const modActual = tieneCampo && tieneEmpresa ? 'MIXTO' : tieneCampo ? 'CAMPO' : 'EMPRESA';

      // Columna MODO: mostrar exclusivamente "EMPRESA" o "CAMPO" (o MIXTO) tomado de la base
      let modalidadCell;
      if (modActual === 'CAMPO') {
        modalidadCell = `<span class="pill" style="background:#eff6ff; color:#1d4ed8; font-weight:700; font-size:11px; border:1px solid #bfdbfe;">🏗️ CAMPO</span>`;
      } else if (modActual === 'MIXTO') {
        modalidadCell = `<span class="pill" style="background:#f5f3ff; color:#6d28d9; font-weight:700; font-size:11px; border:1px solid #ddd6fe;">🔀 MIXTO</span>`;
      } else {
        modalidadCell = `<span class="pill" style="background:#f8fafc; color:#334155; font-weight:700; font-size:11px; border:1px solid #cbd5e1;">🏢 EMPRESA</span>`;
      }

      const eRegPermiso = regsDia.find(r => r.tipo === 'ENTRADA') || regsDia[0];
      const comentarioPermiso = eRegPermiso ? (eRegPermiso.razon_permiso || '') : '';
      const comentarioEscapadoPermiso = comentarioPermiso.replace(/\\/g, '\\\\').replace(/'/g, "\\'").replace(/"/g, '&quot;').replace(/\n/g, '\\n').replace(/\r/g, '\\r');

      let badgesTiemposHtml = [];
      if (tiempoJustificado > 0) {
        badgesTiemposHtml.push(`<span class="badge-tiempo badge-just" title="Tiempo Justificado: ${minutosAHHMMSS(tiempoJustificado)}">TJ: ${minutosAHHMMSS(tiempoJustificado)}</span>`);
      }
      if (tiempoPersonal > 0) {
        badgesTiemposHtml.push(`<span class="badge-tiempo badge-pers" title="Tiempo Personal: ${minutosAHHMMSS(tiempoPersonal)}">TP: ${minutosAHHMMSS(tiempoPersonal)}</span>`);
      }
      if (tiempoMedico > 0) {
        badgesTiemposHtml.push(`<span class="badge-tiempo badge-med" title="Tiempo Médico: ${minutosAHHMMSS(tiempoMedico)}">TM: ${minutosAHHMMSS(tiempoMedico)}</span>`);
      }
      if (tiempoPorJustificar > 0) {
        badgesTiemposHtml.push(`<span class="badge-tiempo badge-falt" title="Tiempo Por Justificar: ${minutosAHHMMSS(tiempoPorJustificar)}">Falt: ${minutosAHHMMSS(tiempoPorJustificar)}</span>`);
      }
      const registrosInconclusos = (!esFestivo && !esHoyOFuturo && !esPrevioAlRegistro && !esPasanteDet && !(isJustificado && !tieneAsistencia))
        ? contarRegistrosInconclusos(periodosDia) : 0;
      let badgePenalizacionHtml = '';
      if (registrosInconclusos > 0 && window.ReglasJornada.penalSinSalidaDe(f) > 0) {
        const penal = registrosInconclusos * window.ReglasJornada.penalSinSalidaDe(f);
        badgePenalizacionHtml = (`<span class="badge-tiempo badge-falt" title="No registró su salida: ${penal} min de penalización sumados al tiempo por justificar (la bolsa de 4 h del período puede absorberlos)"><i class="fas fa-sign-out-alt" style="font-size:9px;"></i> Sin salida: −${penal}m</span>`);
      }

      const badgesStr = badgesTiemposHtml.length > 0 ? badgesTiemposHtml.join(' ') : '<span style="color:#5b6b82; font-size:11px;">—</span>';
      const celdaGestionTiempos = `<div style="display:flex; align-items:center; justify-content:center; gap:5px; flex-wrap:wrap;">${badgesStr}</div>`;

      totTP += tiempoPersonal;
      totTM += tiempoMedico;
      totTJustificado += tiempoJustificado;
      totTJ += tiempoPorJustificar;
      totDescuentoBruto += (infoBeneficio.rawDescuento !== undefined ? infoBeneficio.rawDescuento : descuentoDia);
      totDescuentoNeto += descuentoDiaVis;   // al rol: sin lo cargado a vacaciones
      totHoras += netWorked;
      totAtrasos += atrasoMins;
      totEmpresa += minsEmpresa;
      totCampo += minsCampo;
      totSalidaTemprana += minsSalidaTemprana;
      totH50 += h50; totH100 += h100;
      totHCN += hCN; totHC50 += hC50; totHC100 += hC100;
      totExtra50 += (h50 + hC50);
      totExtra100 += (h100 + hC100);

      // Detección de necesidad de regularización en días laborables ordinarios
      const esDiaLaboralOrdinario = (dayOfWeek !== 0 && dayOfWeek !== 6 && !esFestivo);
      const faltaMarcacionEntrada = periodosDia.some(p => !p.entrada && p.salida);
      const faltaMarcacionSalida = periodosDia.some(p => p.entrada && !p.salida);
      const esFaltaSinJustificar = esFalta && !isJustificado && !esCampoHoy && !esPrevioAlRegistro;

      // CRÍTICO: Excluir estrictamente la fecha actual (hoy), días justificados, días de campo y días previos al registro
      if (esDiaLaboralOrdinario && f < hoyStrLocal && !esPrevioAlRegistro && !isJustificado && !esCampoHoy) {
        const fParts = f.split('-');
        const fFmt = (fParts.length === 3) ? `${fParts[2]}/${fParts[1]}` : f;
        if (esFaltaSinJustificar) {
          // Día sin ningún registro de nadie: faltan datos del histórico, no es inasistencia
          if (!(window._diasSinDatosAsistencia && window._diasSinDatosAsistencia.has(f)))
            fechasARegularizar.push({ fecha: f, label: fFmt, motivo: 'Inasistencia', tipo: 'ausencia' });
        } else if (esPasanteDet) {
          // Pasantes: horario flexible. Solo si falta salida o entrada se solicita regularizar
          if (faltaMarcacionSalida) {
            fechasARegularizar.push({ fecha: f, label: fFmt, motivo: 'Sin Salida', tipo: 'incompleto', minutos: 0 });
          } else if (faltaMarcacionEntrada) {
            fechasARegularizar.push({ fecha: f, label: fFmt, motivo: 'Sin Entrada', tipo: 'incompleto', minutos: 0 });
          }
        } else if (tiempoPorJustificar > 60) {
          let motivoTexto = 'Tiempo por justificar';
          let tipoTexto = 'tiempo';
          if (faltaMarcacionSalida && netWorkedOrdinario < 240) {
            motivoTexto = 'Sin Salida';
            tipoTexto = 'incompleto';
          } else if (faltaMarcacionEntrada && netWorkedOrdinario < 240) {
            motivoTexto = 'Sin Entrada';
            tipoTexto = 'incompleto';
          }
          fechasARegularizar.push({ fecha: f, label: fFmt, motivo: motivoTexto, tipo: tipoTexto, minutos: tiempoPorJustificar });
        }
      }

      // Caso especial: Días laborables previos al registro del usuario nuevo
      if (esPrevioAlRegistro) {
        const cardBg = 'rgba(100, 116, 139, 0.04)';
        const cardBorder = '#cbd5e1';
        const badgeBg = '#f1f5f9';
        const badgeColor = '#475569';
        const icon = '👤';
        const razonMostrar = 'Usuario recién registrado';
        const descMostrar = 'Previo al inicio/registro de labores del colaborador';

        return `<tr id="fila-fecha-${f}" style="${rowStyle} cursor:pointer;" onclick="window.abrirModalGestionJornada('${targetEmpId}', '${f}')" title="Clic para gestionar este día">
        <td style="white-space:nowrap; font-weight:600; font-size:11px; padding:6px 8px; cursor:pointer;" onclick="event.stopPropagation(); window.abrirModalGestionJornada('${targetEmpId}', '${f}')">${fechaFormateada}</td>
        <td colspan="9" style="font-size:11px; padding:6px 12px; background:${cardBg}; border-left:3px solid ${cardBorder}; cursor:pointer;" onclick="window.abrirModalGestionJornada('${targetEmpId}', '${f}')">
          <div style="display:flex; align-items:center; justify-content:space-between; gap:12px; flex-wrap:wrap;">
            <div style="display:flex; align-items:center; gap:8px;">
              <span style="display:inline-flex; align-items:center; gap:5px; font-weight:800; color:${badgeColor}; background:${badgeBg}; padding:3px 8px; border-radius:6px; border:1px solid ${cardBorder}; font-size:11px;">
                ${icon} ${razonMostrar.toUpperCase()}
              </span>
              <span style="font-size:11px; color:#64748b; font-weight:600;">
                ${descMostrar}
              </span>
            </div>
            <button type="button" onclick="event.stopPropagation(); window.abrirModalGestionJornada('${targetEmpId}', '${f}')" style="font-size:11px; color:#475569; font-weight:700; display:inline-flex; align-items:center; gap:4px; background:#ffffff; padding:3px 10px; border-radius:12px; border:1px solid #cbd5e1; cursor:pointer; box-shadow:0 1px 2px rgba(0,0,0,0.05);">
              <i class="fas fa-info-circle"></i> Info
            </button>
          </div>
        </td>
      </tr>`;
      }

      // CRÍTICO: Ausencia o evento especial de día completo (si el usuario NO tuvo marcaciones de asistencia)
      const esAusenciaEspecial = !tieneAsistencia && (
        esFalta ||
        ['Vacación', 'Vacacion', 'Vacaciones', 'Permiso Médico', 'Permiso Personal', 'Salida Justificada', 'Calamidad Doméstica', 'Feriado', 'Inasistencia', 'Salida a Campo'].some(k => (razonAusenciaVal || '').toLowerCase().includes(k.toLowerCase()) || (razonJustificadaVal || '').toLowerCase().includes(k.toLowerCase())) ||
        Boolean(d.faltaInasistencia) ||
        regsDia.some(r => r.justificado === 'SI' || (r.tipo && esAusenciaTipo(r.tipo)))
      );

      if (esAusenciaEspecial) {
        const razonMostrar = razonAusenciaVal || razonJustificadaVal || (d.faltaInasistencia ? 'Inasistencia Injustificada' : 'Ausencia');
        const descMostrar = (razonJustificadaVal && razonJustificadaVal !== razonMostrar)
          ? razonJustificadaVal
          : (d.faltaInasistencia ? 'Sin registro de asistencia en día laborable' : 'Día completo sin marcaciones registradas');
        let cardBg = 'rgba(79, 70, 229, 0.04)';
        let cardBorder = '#c7d2fe';
        let badgeBg = '#e0e7ff';
        let badgeColor = '#312e81';
        let icon = '📋';
        // Sin tildes: "PERMISO MÉDICO" también debe reconocerse como médico
        const rLower = razonMostrar.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
        
        if (rLower.includes('vacac')) {
          icon = '🏖️';
          cardBg = 'rgba(13, 148, 136, 0.04)';
          cardBorder = '#99f6e4';
          badgeBg = '#ccfbf1';
          badgeColor = '#0f766e';
        } else if (rLower.includes('medico')) {
          icon = '🩺';
          cardBg = 'rgba(2, 132, 199, 0.04)';
          cardBorder = '#bae6fd';
          badgeBg = '#e0f2fe';
          badgeColor = '#0369a1';
        } else if (rLower.includes('personal')) {
          icon = '👤';
          cardBg = 'rgba(147, 51, 234, 0.04)';
          cardBorder = '#e9d5ff';
          badgeBg = '#f3e8ff';
          badgeColor = '#6b21a8';
        } else if (rLower.includes('campo')) {
          icon = '🚗';
          cardBg = 'rgba(8, 145, 178, 0.04)';
          cardBorder = '#a5f3fc';
          badgeBg = '#ecfeff';
          badgeColor = '#0891b2';
        } else if (rLower.includes('feriado')) {
          icon = '🏛️';
          cardBg = 'rgba(99, 102, 241, 0.04)';
          cardBorder = '#c7d2fe';
          badgeBg = '#e0e7ff';
          badgeColor = '#4338ca';
        } else if (rLower.includes('calamidad')) {
          icon = '🏠';
          cardBg = 'rgba(217, 119, 6, 0.04)';
          cardBorder = '#fde68a';
          badgeBg = '#fef3c7';
          badgeColor = '#92400e';
        } else if (rLower.includes('inasistencia') || rLower.includes('falta')) {
          icon = '❌';
          cardBg = 'rgba(225, 29, 72, 0.04)';
          cardBorder = '#fecdd3';
          badgeBg = '#ffe4e6';
          badgeColor = '#be123c';
        }

        return `<tr id="fila-fecha-${f}" style="${rowStyle} cursor:pointer;" onclick="window.abrirModalGestionJornada('${targetEmpId}', '${f}')" title="Clic para gestionar este día">
        <td style="white-space:nowrap; font-weight:600; font-size:11px; padding:6px 8px; cursor:pointer;" onclick="event.stopPropagation(); window.abrirModalGestionJornada('${targetEmpId}', '${f}')">${fechaFormateada}</td>
        <td colspan="6" style="font-size:11px; padding:6px 12px; background:${cardBg}; border-left:3px solid ${cardBorder}; cursor:pointer;" onclick="window.abrirModalGestionJornada('${targetEmpId}', '${f}')">
          <div style="display:flex; align-items:center; justify-content:space-between; gap:12px; flex-wrap:wrap;">
            <div style="display:flex; align-items:center; gap:8px;">
              <span style="display:inline-flex; align-items:center; gap:5px; font-weight:800; color:${badgeColor}; background:${badgeBg}; padding:3px 8px; border-radius:6px; border:1px solid ${cardBorder}; font-size:11px;">
                ${icon} ${razonMostrar.toUpperCase()}
              </span>
              <span style="font-size:11px; color:#64748b; font-weight:600;">
                ${escapeHtml(descMostrar)}${campoDia && descuentoDia + consumo4h > 0 ? ' · <span style="color:#92400e;"><i class="fas fa-hammer"></i> Permiso de campo aprobado, sin marcar</span>' : ''}
              </span>
            </div>
            <button type="button" onclick="event.stopPropagation(); window.abrirModalGestionJornada('${targetEmpId}', '${f}')" style="font-size:11px; color:#4f46e5; font-weight:700; display:inline-flex; align-items:center; gap:4px; background:#ffffff; padding:3px 10px; border-radius:12px; border:1px solid #c7d2fe; cursor:pointer; box-shadow:0 1px 2px rgba(0,0,0,0.05);">
              <i class="fas fa-sliders-h"></i> Gestionar
            </button>
          </div>
        </td>
        <td style="text-align:center; font-size:11px; padding:6px 8px;">${celdaDescontarHtml(infoBeneficio, descuentoDiaVis, f === hoyStrLocal, vacDia)}</td>
        <td colspan="2" style="text-align:center; color:#5b6b82;">—</td>
      </tr>`;
      }

      // Badges consolidados de Novedades y Permisos (sin redundancia)
      let badgesNovedades = [];
      if (atrasoMins > 0) {
        badgesNovedades.push(`<span class="badge-tiempo badge-atraso" title="Atraso al ingreso: ${minutosAHHMMSS(atrasoMins)}"><i class="fas fa-clock" style="font-size:9px;"></i> Atraso: ${minutosAHHMMSS(atrasoMins)}</span>`);
      }
      if (toleradoMins > 0) {
        badgesNovedades.push(`<span class="badge-tiempo" style="background:#f0fdf4; color:#166534; border:1px solid #bbf7d0;" title="Entró ${toleradoMins} min después de su hora, dentro de la tolerancia: no cuenta como atraso ni faltante"><i class="fas fa-stopwatch" style="font-size:9px;"></i> En tolerancia: +${toleradoMins} min</span>`);
      }
      if (minsSalidaTemprana > 0) {
        badgesNovedades.push(`<span class="badge-tiempo badge-salida-temp" title="Salida anticipada: ${minutosAHHMMSS(minsSalidaTemprana)}"><i class="fas fa-door-open" style="font-size:9px;"></i> Ant: ${minutosAHHMMSS(minsSalidaTemprana)}</span>`);
      }
      if (esCumpleDia) {
        badgesNovedades.push(`<span class="badge-tiempo badge-just" title="Beneficio institucional por cumpleaños: media jornada (4 h) justificada">🎂 Cumpleaños 4h</span>`);
      } else if (tiempoJustificado > 0) {
        badgesNovedades.push(`<span class="badge-tiempo badge-just" title="Tiempo Justificado: ${minutosAHHMMSS(tiempoJustificado)}"><i class="fas fa-check-circle" style="font-size:9px;"></i> TJ: ${minutosAHHMMSS(tiempoJustificado)}</span>`);
      }
      if (tiempoPersonal > 0) {
        badgesNovedades.push(`<span class="badge-tiempo badge-pers" title="Permiso Personal: ${minutosAHHMMSS(tiempoPersonal)}"><i class="fas fa-user" style="font-size:9px;"></i> TP: ${minutosAHHMMSS(tiempoPersonal)}</span>`);
      }
      if (tiempoMedico > 0) {
        badgesNovedades.push(`<span class="badge-tiempo badge-med" title="Permiso Médico: ${minutosAHHMMSS(tiempoMedico)}"><i class="fas fa-briefcase-medical" style="font-size:9px;"></i> TM: ${minutosAHHMMSS(tiempoMedico)}</span>`);
      }
      // El faltante no se repite aquí: es lo que muestra la columna T. Descontar
      if (badgePenalizacionHtml) badgesNovedades.push(badgePenalizacionHtml);
      if (razonTextoFinal && !['vacación', 'vacacion', 'vacaciones', 'laboral'].includes(razonTextoFinal.toLowerCase())) {
        badgesNovedades.push(razonDisplayHtml);
      }
      // Permisos por horas: no crean registro de asistencia, se leen de la solicitud (con su estado si no está aprobado)
      solicitudesPermisoEmp.filter(s => s.modalidad === 'HORAS' && s.desde === f && !s.eliminada && s.estado !== 'CANCELADA').forEach(s => {
        const [clase, icono, nombre] = s.tipo === 'PERMISO_MEDICO' ? ['badge-med', 'fa-briefcase-medical', 'Médico']
          : s.tipo === 'CALAMIDAD' ? ['badge-just', 'fa-house', 'Calamidad'] : ['badge-pers', 'fa-user', 'Personal'];
        const estado = /^PENDIENTE/.test(s.estado) ? 'pendiente' : /^(RECHAZADA|CADUCADA)$/.test(s.estado) ? 'no aprobado' : '';
        const horario = `${s.hora_desde || ''}–${s.regreso_pendiente ? '?' : (s.hora_hasta || '')}`;
        const detalle = `Permiso ${nombre.toLowerCase()} de ${horario}` + (estado ? ` · ${estado}` : s.resuelta_por ? ` · ${s.estado === 'REGISTRADA' ? 'registrado' : 'aprobado'} por ${s.resuelta_por}` : '');
        badgesNovedades.push(`<span class="badge-tiempo ${clase}"${estado ? ' style="background:#f1f5f9; color:#64748b; border:1px dashed #94a3b8;"' : ''} title="${escapeHtml(detalle)}"><i class="fas ${icono}" style="font-size:9px;"></i> ${nombre} ${escapeHtml(horario)}${estado ? ` (${estado})` : ''}</span>`);
      });
      const celdaNovedadesHtml = badgesNovedades.length > 0
        ? `<div style="display:flex; align-items:center; justify-content:center; gap:4px; flex-wrap:wrap;">${badgesNovedades.join(' ')}</div>`
        : '<span style="color:#5b6b82; font-size:11px;">Normal</span>';

      const totalH50Dia = h50 + hC50;
      const totalH100Dia = h100 + hC100;

      const celdaH50Html = totalH50Dia > 0 ? `
        <div style="display:flex; flex-direction:column; align-items:center; gap:2px;">
          <strong style="color:#1d4ed8; font-size:11.5px;">${minutosAHHMMSS(totalH50Dia)}</strong>
          ${extBadgeHtml}
        </div>
      ` : (extrasPorConfirmar && !esFestivo ? extBadgeHtml : '<span style="color:#5b6b82;">—</span>');

      const celdaH100Html = totalH100Dia > 0 ? `
        <div style="display:flex; flex-direction:column; align-items:center; gap:2px;">
          <strong style="color:#4338ca; font-size:11.5px;">${minutosAHHMMSS(totalH100Dia)}</strong>
          ${extBadgeHtml}
        </div>
      ` : (extrasPorConfirmar && esFestivo ? extBadgeHtml : '<span style="color:#5b6b82;">—</span>');

      return `<tr id="fila-fecha-${f}" style="${rowStyle} cursor:pointer;" onclick="window.abrirModalGestionJornada('${targetEmpId}', '${f}')" title="Clic para gestionar jornada y permisos de esta fecha">
      <td style="white-space:nowrap; font-weight:600; font-size:11px; padding:6px 8px; cursor:pointer;" onclick="event.stopPropagation(); window.abrirModalGestionJornada('${targetEmpId}', '${f}')">${fechaFormateada}</td>
      <td class="hora-cell" style="font-size:11.5px; font-weight:600; padding:6px 8px; text-align:center;">${horaE}</td>
      <td style="font-size:11px; padding:6px 8px; text-align:center; line-height:1.2;" title="${esFestivo ? (f >= REGLAS_NOV_DESDE ? 'Sábado, domingo y feriado: 30 min siempre, almuerce o no' : 'Sábado, domingo y feriado: 30 min solo si almorzó en planta') : 'Receso 10:00–10:15 (15 min) y almuerzo 30 min desde las 12:30 descontados de las horas trabajadas'}">${celdaDescansoHtml}</td>
      <td class="hora-cell" style="font-size:11.5px; font-weight:600; padding:6px 8px; text-align:center;">
        ${horaS}
        ${modActual !== 'EMPRESA' ? `<div style="margin-top:2px;">${modalidadCell}</div>` : ''}
      </td>
      <td style="text-align:center; color:${netWorked > 0 ? '#15803d' : '#94a3b8'}; font-weight:700; font-size:11.5px; padding:6px 8px;">${netWorked > 0 ? minutosAHHMMSS(netWorked) : '—'}</td>
      <td style="font-size:11px; padding:6px 8px; text-align:center;">${aBadge}</td>
      <td style="text-align:center; font-size:11px; padding:6px 8px;">${celdaNovedadesHtml}</td>
      <td style="text-align:center; font-size:11px; padding:6px 8px;">
        ${celdaDescontarHtml(infoBeneficio, descuentoDiaVis, f === hoyStrLocal, vacDia)}
      </td>
      <td style="text-align:center; font-size:11px; padding:6px 8px;" title="Oficina: ${minutosAHHMMSS(h50)} | Campo: ${minutosAHHMMSS(hC50)}">${celdaH50Html}</td>
      <td style="text-align:center; font-size:11px; padding:6px 8px;" title="Oficina: ${minutosAHHMMSS(h100)} | Campo: ${minutosAHHMMSS(hC100)}">${celdaH100Html}</td>
    </tr>`;
    }).join('');

    thH = Math.floor(totHoras / 60) || 0;
    thM = totHoras % 60 || 0;

    const totDescontarFinal = totDescuentoNeto;
    totDescontarTarjeta = totDescontarFinal;

    let celdaTotalDescuentoHtml = '—';
    if (totDescontarFinal > 0) {
      const bolsaUsada = Math.max(0, totDescuentoBruto - totDescontarFinal);
      celdaTotalDescuentoHtml = `<span style="color:var(--red); font-weight:700;">${minutosAHHMMSS(totDescontarFinal)}</span>`
        + (bolsaUsada > 0 ? `<div class="td-nota">${minutosAHHMMSS(totDescuentoBruto).slice(0, 5)} − bolsa ${minutosAHHMMSS(bolsaUsada).slice(0, 5)}</div>` : '');
    }

    if (totDescontarFinal <= 0 && totDescuentoBruto > 0) {
      celdaTotalDescuentoHtml = `<span style="color:#047857; font-weight:700;">00:00:00</span><div class="td-nota">${minutosAHHMMSS(totDescuentoBruto).slice(0, 5)} − bolsa ${minutosAHHMMSS(totDescuentoBruto).slice(0, 5)}</div>`;
    }

    // Fila de totales para el tfoot
    const mA = v => v > 0 ? `<strong>${minutosAHHMMSS(v)}</strong>` : '—';
    const totAlmuerzos = calcularAlmuerzosPeriodo(e, R_INI, R_FIN);   // días con almuerzo en planta (Sí) y fuera (No)
    const tfootRow = `<tr style="background:var(--g50); border-top:2px solid var(--g300); font-weight:700; font-size:11px;">
        <td style="padding:6px 8px; font-weight:800; color:#1e293b;">TOTALES</td>
        <td style="text-align:center; color:#5b6b82;">—</td>
        <td style="text-align:center; color:#475569; font-weight:800; padding:6px 8px;" title="Total de receso y almuerzo descontado en el período">${mA(totDescanso)}</td>
        <td style="text-align:center; color:#5b6b82;">—</td>
        <td style="text-align:center; color:#15803d; font-weight:800; padding:6px 8px;">${mA(totHoras)}</td>
        <td style="text-align:center; padding:6px 8px;" title="Días que almorzó en planta (Sí) y fuera (No) en el período">
          <div style="display:flex; flex-wrap:wrap; justify-content:center; gap:5px; font-size:11px;">
            <span style="background:#dcfce7; color:#166534; padding:2px 7px; border-radius:5px; border:1px solid #bbf7d0;">Sí: <strong>${totAlmuerzos.almPlanta}</strong></span>
            <span style="background:#f1f5f9; color:#475569; padding:2px 7px; border-radius:5px; border:1px solid #e2e8f0;">No: <strong>${totAlmuerzos.almFuera}</strong></span>
          </div>
        </td>
        <td style="text-align:center; padding:6px 8px;">
          <div style="display:flex; flex-wrap:wrap; justify-content:center; gap:5px; font-size:11px;">
            ${totAtrasos > 0 ? `<span style="background:#fee2e2; color:#b91c1c; padding:2px 6px; border-radius:5px; border:1px solid #fca5a5;" title="Total Atrasos">Atrasos: <strong>${minutosAHHMMSS(totAtrasos)}</strong></span>` : ''}
            ${totTJustificado > 0 ? `<span style="background:#fef9c3; color:#854d0e; padding:2px 6px; border-radius:5px; border:1px solid #fde047;" title="Total Tiempo Justificado">TJ: <strong>${minutosAHHMMSS(totTJustificado)}</strong></span>` : ''}
            ${totTP > 0 ? `<span style="background:#e0e7ff; color:#3730a3; padding:2px 6px; border-radius:5px; border:1px solid #c7d2fe;" title="Total Tiempo Personal">TP: <strong>${minutosAHHMMSS(totTP)}</strong></span>` : ''}
            ${totTM > 0 ? `<span style="background:#ccfbf1; color:#0f766e; padding:2px 6px; border-radius:5px; border:1px solid #99f6e4;" title="Total Tiempo Médico">TM: <strong>${minutosAHHMMSS(totTM)}</strong></span>` : ''}
            ${'' /* El total por justificar no se repite: lo muestra la columna T. Descontar */}
            ${(totAtrasos === 0 && totTJustificado === 0 && totTP === 0 && totTM === 0 && totTJ === 0) ? '<span style="color:#5b6b82;">Normal</span>' : ''}
          </div>
        </td>
        <td style="text-align:center; padding:6px 8px;">${celdaTotalDescuentoHtml}</td>
        <td style="text-align:center; padding:6px 8px; color:#1d4ed8; font-weight:800;">${mA(totExtra50)}</td>
        <td style="text-align:center; padding:6px 8px; color:#4338ca; font-weight:800;">${mA(totExtra100)}</td>
      </tr>`;

    const tbody = document.getElementById('tbody-historial-periodo');
    if (tbody) {
      tbody.innerHTML = filas || '<tr><td colspan="10" class="empty-state">Sin registros</td></tr>';
    }
    const tfoot = document.getElementById('tfoot-historial-periodo');
    if (tfoot) {
      tfoot.innerHTML = tfootRow;
    }

    const wrapBanner = document.getElementById('contenedorBannerRegularizarDetalle');
    if (wrapBanner) {
      wrapBanner.innerHTML = bannerDetalleHTML(fechasARegularizar);
    }

    const detAbierto = document.getElementById('detDescontarDias');
    const cuadroDescontar = cuadroDescontarHtml({
      dias: diasDescontar, bolsa: esPasanteDet ? 0 : window.ReglasJornada.BOLSA_MIN, verificando: verificandoHistorial,
      abierto: Boolean(detAbierto && detAbierto.open)
    });
    const wrapDescontar = document.getElementById('contenedorDescontarDetalle');
    if (wrapDescontar) wrapDescontar.innerHTML = cuadroDescontar;

    // La tarjeta "Jornada y Tiempos" se dibuja una vez: actualizarla con los totales recalculados
    const kpiHoras = document.getElementById('kpiDetTotalHoras');
    if (kpiHoras) kpiHoras.textContent = `${String(thH).padStart(2, '0')}:${String(thM).padStart(2, '0')}`;
    const kpiAtr = document.getElementById('kpiDetAtrasos');
    if (kpiAtr) { kpiAtr.textContent = minutosAHHMMSS(totAtrasos); kpiAtr.style.color = totAtrasos > 0 ? '#dc2626' : '#0f172a'; }
    const kpiPJ = document.getElementById('kpiDetPorJustificar');
    if (kpiPJ) { kpiPJ.textContent = minutosAHHMMSS(totDescontarTarjeta); kpiPJ.style.color = totDescontarTarjeta > 0 ? '#dc2626' : '#10b981'; }

    // Tarjetas Asistencia y Permisos y Almuerzos: mismos registros que la tabla
    calcularTarjetas();
    const ponerTarjeta = (idEl, html) => { const el = document.getElementById(idEl); if (el) el.innerHTML = html; return el; };
    ponerTarjeta('kpiDetDias', diasTrabHtml());
    ponerTarjeta('kpiDetTolerancia', textoToleranciaDet());
    const elPunt = ponerTarjeta('kpiDetPuntualidad', `${puntualidadVal}%`);
    if (elPunt) elPunt.style.color = puntualidadColor;
    ponerTarjeta('kpiDetPromEnt', minsToHHMM(pE));
    ponerTarjeta('kpiDetPromSal', minsToHHMM(pS));
    // Las fichas del panel de permisos usan estos totales: se repintan al recalcular
    try { if (window._detPermisosCont && window._detPermisosCont._pm && window._detPermisosCont._pm.repintar) window._detPermisosCont._pm.repintar(); } catch (eRp) { }
    ponerTarjeta('kpiDetAlmP', `${almP}d`);
    ponerTarjeta('kpiDetAlmF', `${almF}d`);
    const chipPunt = document.getElementById('detChipPuntual');
    if (chipPunt) chipPunt.outerHTML = chipPuntualHtml();

    return { filas, tfootRow, fechasARegularizar, cuadroDescontar };
  }

  // Renderizado inicial con la tabla vacía de vacaciones
  const initialTable = rebuildTable();
  let filas = initialTable.filas;
  let tfootRow = initialTable.tfootRow;
  let fechasARegularizar = initialTable.fechasARegularizar || [];

  function actualizarCardVacaciones(vacacionesTomadasHoy, vacacionesRestantesHoy) {
    const container = document.getElementById('card-vacaciones-detalle');
    if (!container) return;
    const kpiIndiv = window.kpiVacacionesIndividual || (JSON.parse(localStorage.getItem('tcontrol_vacaciones_cache_v3') || '{}').kpiVacacionesIndividual || {});
    const infoVac = (typeof window.buscarVacacionesEnKpiIndiv === 'function' ? window.buscarVacacionesEnKpiIndiv(e, kpiIndiv) : null) || vacEmpInicial;
    // CALCULAR_vacaciones cuenta como tomadas solo los días del año en curso; los de años
    // anteriores ya están descontados en "restantes del año anterior" y se muestran aparte
    const anioVac = String(new Date().getFullYear());
    const vacsDelAnio = vacacionesList.filter(v => String(v.fecha || '').slice(0, 4) >= anioVac);

    let totalVacsTomadas = (vacacionesTomadasHoy !== null && vacacionesTomadasHoy !== undefined && vacacionesTomadasHoy !== '')
      ? vacacionesTomadasHoy
      : (infoVac && infoVac.tomadas !== undefined && infoVac.tomadas !== null ? infoVac.tomadas : vacsDelAnio.length);

    let totalVacsRestantes = (vacacionesRestantesHoy !== null && vacacionesRestantesHoy !== undefined && vacacionesRestantesHoy !== '' && vacacionesRestantesHoy !== '--')
      ? vacacionesRestantesHoy
      : (infoVac && infoVac.restantes !== undefined && infoVac.restantes !== null ? infoVac.restantes : null);

    // Si aún no se obtuvieron restantes directamente de la hoja, deducir de los días legales (15 días anuales en Ecuador)
    if (totalVacsRestantes === null || totalVacsRestantes === undefined || totalVacsRestantes === '--') {
      const limiteVac = parseFloat(e.vacaciones_totales || e.vacaciones_disponibles || (infoVac && infoVac.adjudicadas)) || 15;
      const tomadasNum = parseFloat(totalVacsTomadas) || 0;
      totalVacsRestantes = Math.max(0, limiteVac - tomadasNum);
    }
    container.innerHTML = vacacionesDetalleHtml({ e, infoVac, lista: vacacionesList, tomadas: totalVacsTomadas, restantes: totalVacsRestantes });
  }

  let optionsPeriodos = periodos.map((p, i) => `<option value="${i}" ${i === indexPeriodo ? 'selected' : ''}>${p.label}</option>`).join('');

  const rawTel = (e.telefono || e.celular || e.whatsapp || '').toString().trim();
  const numWaPuro = (typeof window.normalizarNumeroParaWhatsApp === 'function')
    ? window.normalizarNumeroParaWhatsApp(rawTel)
    : rawTel.replace(/[^\d]/g, '');
  const tieneWa = !!(numWaPuro && numWaPuro.length >= 9);

  let badgeWhatsAppHtml = '';
  if (tieneWa) {
    badgeWhatsAppHtml = `
      <button type="button" class="btn-action-detail btn-action-wa" onclick="window.abrirModalMensajeIndividualWhatsApp('${e.id}')" title="Enviar WhatsApp a ${escapeHtml(e.nombre)} (${escapeHtml(rawTel)})">
        <i class="fab fa-whatsapp" style="font-size:13px;"></i> <span>WhatsApp: ${escapeHtml(rawTel)}</span>
      </button>
    `;
  } else {
    badgeWhatsAppHtml = `
      <button type="button" class="btn-action-detail btn-action-wa-add" onclick="window.abrirModalMensajeIndividualWhatsApp('${e.id}')" title="Registrar número para enviar WhatsApp">
        <i class="fab fa-whatsapp" style="font-size:13px;"></i> <span>+ WhatsApp</span>
      </button>
    `;
  }

  const culturaActivaEmp = !(e.cultura_habilitada === false || e.cultura_activa === false || e.cultura_habilitada === 'false' || e.cultura_activa === 'false');
  const badgeCulturaHtml = `
    <button type="button" class="btn-action-detail ${culturaActivaEmp ? 'btn-action-cultura-on' : 'btn-action-cultura-off'}" onclick="window.toggleCulturaEmpleado('${e.id}')" title="${culturaActivaEmp ? 'Cultura Tcontrol Habilitada para este colaborador. Clic para deshabilitar / exonerar' : 'Cultura Tcontrol Deshabilitada para este colaborador. Clic para habilitar'}">
      <i class="fas fa-lightbulb"></i>
      <span>Cultura: <strong>${culturaActivaEmp ? 'Habilitado' : 'Exonerado'}</strong></span>
      <i class="fas fa-rotate" style="font-size:9px; opacity:0.6;"></i>
    </button>
  `;

  $('detalleContent').innerHTML = `
    <div class="detail-view-modern">
      <!-- CABECERA REDISEÑADA: HERO PROFILE CARD -->
      <div class="detail-hero-card">
        <!-- TOP: IDENTITY & ACTION BUTTONS -->
        <div class="detail-hero-main">
          <div class="detail-identity-group">
            <div class="detail-avatar-wrapper" ${esMaster ? `onclick="triggerPhotoUpload('${e.id}')" title="Subir o cambiar fotografía"` : ''}>
              ${photoCell(e, 'large')}
              ${esMaster ? `<div class="detail-avatar-hover"><i class="fas fa-camera"></i></div>` : ''}
              <span class="detail-status-dot ${(e.esEliminado || e.esDesvinculado) ? 'dot-inactive' : 'dot-active'}" title="${(e.esEliminado || e.esDesvinculado) ? 'Inactivo' : 'Activo'}"></span>
            </div>
            <div class="detail-identity-info">
              <div class="detail-name-heading" ${esMaster ? `style="cursor:pointer" onclick="editarMetaEmpleado(${jsAttr(e.id)}, 'nombre', ${jsAttr(e.nombre)})" title="Clic para editar nombre"` : ''}>
                ${escapeHtml(e.nombre)}
              </div>
              <div class="detail-chips-row">
                <span class="emp-chip chip-id" ${esMaster ? `class="editable-cell" onclick="editarMetaEmpleado('${e.id}', 'id', '${e.id}')" title="ID Firebase"` : ''}>
                  <i class="fas fa-id-card"></i> ${escapeHtml(e.id)}
                </span>
                <span class="emp-chip chip-area" ${esMaster ? `class="editable-cell" onclick="editarMetaEmpleado(${jsAttr(e.id)}, 'area', ${jsAttr(e.area)})" title="Área / Departamento"` : ''}>
                  <i class="fas fa-building"></i> ${escapeHtml(e.area || 'Sin área')}
                </span>
                <span class="emp-chip chip-cargo" ${esMaster ? `class="editable-cell" onclick="editarMetaEmpleado(${jsAttr(e.id)}, 'cargo', ${jsAttr(e.cargo)})" title="Cargo"` : ''}>
                  <i class="fas fa-briefcase"></i> ${escapeHtml(e.cargo || 'General')}
                </span>
                <span class="emp-chip ${e.id_dispositivo ? 'chip-rol-si' : 'chip-rol-no'}" ${esMaster ? `class="editable-cell" onclick="editarMetaEmpleado('${e.id}', 'id_dispositivo', '${e.id_dispositivo || ''}')" title="Rol de Pagos"` : ''}>
                  <i class="fas fa-file-invoice-dollar"></i> ${e.id_dispositivo ? 'Con Rol' : 'Sin Rol'}
                </span>
                ${(e.esDesvinculado || (e.cargo || '').toLowerCase() === 'desvinculado' || (e.area || '').toLowerCase() === 'desvinculado') ?
                  `<span class="emp-chip chip-desvinculado" title="Colaborador Desvinculado"><i class="fas fa-user-slash"></i> Desvinculado ${(e.fecha_salida || e.fechaDesvinculacion) ? ' (' + (normalizarFechaStr(e.fecha_salida || e.fechaDesvinculacion) || e.fecha_salida) + ')' : ''}</span>` :
                  (e.esEliminado ? `<span class="emp-chip chip-eliminado" title="Colaborador Inactivo / Eliminado en base"><i class="fas fa-user-minus"></i> Inactivo en Base</span>` : '')
                }
                ${chipPuntualHtml()}
              </div>
            </div>
          </div>

        </div>

        <!-- BARRA INTEGRADA DE PERÍODO Y FILTRO DE FECHAS -->
        <div class="detail-period-toolbar">
          <div class="detail-period-selector-group">
            <span class="period-label"><i class="fas fa-calendar-alt" style="color:#4f46e5;"></i> Período:</span>
            <select id="filtroPeriodoDetalle" class="period-select" onchange="mostrarDetalle('${e.id}', parseInt(this.value))">
              ${optionsPeriodos}
            </select>
          </div>
          <div class="detail-date-range-group">
            <div class="date-field">
              <span class="date-label">Desde:</span>
              <input type="date" id="detFechaInicio" value="${R_INI}" onchange="mostrarDetalle('${e.id}', parseInt($('filtroPeriodoDetalle').value), this.value, $('detFechaFin').value)" class="date-input">
            </div>
            <div class="date-field">
              <span class="date-label">Hasta:</span>
              <input type="date" id="detFechaFin" value="${R_FIN}" onchange="mostrarDetalle('${e.id}', parseInt($('filtroPeriodoDetalle').value), $('detFechaInicio').value, this.value)" class="date-input">
            </div>
            <button type="button" class="btn-reset-period" onclick="mostrarDetalle('${e.id}', parseInt($('filtroPeriodoDetalle').value))" title="Restablecer al rango por defecto del período">
              <i class="fas fa-rotate-left"></i> Restablecer
            </button>
          </div>
        </div>
      </div>


      <!-- SECCIONES DEL DETALLE: se ve una a la vez; la elegida se conserva al cambiar de período o al actualizarse -->
      <nav class="det-tabs" role="tablist" aria-label="Secciones del detalle">
        <button type="button" role="tab" class="det-tab" data-dtab="asistencia" onclick="detSeleccionarTab('asistencia')"><i class="fas fa-calendar-days"></i><span>Asistencia</span></button>
        <button type="button" role="tab" class="det-tab" data-dtab="permisos" onclick="detSeleccionarTab('permisos')"><i class="fas fa-clock"></i><span>Permisos</span></button>
        <button type="button" role="tab" class="det-tab" data-dtab="vacaciones" onclick="detSeleccionarTab('vacaciones')"><i class="fas fa-umbrella-beach"></i><span>Vacaciones</span></button>
        <button type="button" role="tab" class="det-tab" data-dtab="gestion" onclick="detSeleccionarTab('gestion')"><i class="fas fa-user-gear"></i><span>Gestión</span></button>
      </nav>

      <section class="det-sec" data-dsec="asistencia">
      <div class="det-body">
        <div class="kpi-grid-detail det-kpi2">
        <div class="kpi-metric-card kpi-card-blue">
          <div class="kpi-header-row">
            <span class="kpi-header-title">
              <i class="fas fa-calendar-check" style="color:#2563eb; font-size:12px;"></i> Asistencia
            </span>
            <span class="emp-chip" style="background:#eff6ff; color:#1d4ed8; font-size:11px; padding:1px 6px;">Registro</span>
          </div>
          <div class="kpi-card-stats-grid">
            <div class="kpi-stat-item">
              <span class="kpi-stat-label">Días Trab.</span>
              <div class="kpi-stat-val-hero" id="kpiDetDias">${diasTrabHtml()}</div>
            </div>
            <div class="kpi-stat-item">
              <span class="kpi-stat-label">Puntualidad</span>
              <div class="kpi-stat-val-hero" id="kpiDetPuntualidad" style="color:${puntualidadColor};">${puntualidadVal}%</div>
            </div>
            <div class="kpi-stat-item">
              <span class="kpi-stat-label">Prom. Ent.</span>
              <div class="kpi-stat-val-sub" id="kpiDetPromEnt" style="color:#334155;">${minsToHHMM(pE)}</div>
            </div>
            <div class="kpi-stat-item">
              <span class="kpi-stat-label">Prom. Sal.</span>
              <div class="kpi-stat-val-sub" id="kpiDetPromSal" style="color:#334155;">${minsToHHMM(pS)}</div>
            </div>
          </div>
        </div>

        <div class="kpi-metric-card kpi-card-green">
          <div class="kpi-header-row">
            <span class="kpi-header-title">
              <i class="fas fa-clock" style="color:#10b981; font-size:12px;"></i> Jornada y Tiempos
            </span>
            <span class="emp-chip" style="background:#ecfdf5; color:#047857; font-size:11px; padding:1px 6px;">Laboral</span>
          </div>
          <div class="kpi-card-stats-grid">
            <div class="kpi-stat-item">
              <span class="kpi-stat-label">Total Horas</span>
              <div class="kpi-stat-val-hero" id="kpiDetTotalHoras" style="color:#10b981;">${String(thH).padStart(2, '0')}:${String(thM).padStart(2, '0')}</div>
            </div>
            <div class="kpi-stat-item">
              <span class="kpi-stat-label">Atrasos Acum.</span>
              <div class="kpi-stat-val-hero" id="kpiDetAtrasos" style="color:${totAtrasos > 0 ? '#dc2626' : '#0f172a'};">${minutosAHHMMSS(totAtrasos)}</div>
            </div>
            <div class="kpi-subrow-split">
              <span class="kpi-stat-label" style="margin:0;" title="Margen de entrada que no cuenta como atraso ni faltante (Opciones adicionales)">Tolerancia:</span>
              <span id="kpiDetTolerancia" style="font-size:12px; font-weight:800; color:#334155;">${textoToleranciaDet()}</span>
            </div>
            <div class="kpi-subrow-split">
              <span class="kpi-stat-label" style="margin:0;" title="Igual al total de la columna T. Descontar (atrasos y faltantes después de permisos y de la bolsa de 4 h)">T. a Descontar:</span>
              <span id="kpiDetPorJustificar" style="font-size:12px; font-weight:800; color:${totDescontarTarjeta > 0 ? '#dc2626' : '#10b981'};">${minutosAHHMMSS(totDescontarTarjeta)}</span>
            </div>
          </div>
        </div>

        </div>
        <!-- BANNER FECHAS POR REGULARIZAR -->
        <div id="contenedorBannerRegularizarDetalle">
          ${bannerDetalleHTML(fechasARegularizar)}
        </div>

              <div class="metric-title" style="margin-bottom:12px; display:flex; justify-content:space-between; align-items:center;">
          <div style="display:flex; align-items:center; gap:8px;">
            <span><i class="fas fa-history"></i> Historial del período</span>
            <button class="btn btn-primary" onclick="window.mostrarModalManual('${e.id}')" style="font-size:11px; padding:4px 10px; height:auto; display:inline-flex; align-items:center; gap:6px; background:#2563eb; border-color:#2563eb; color:white; cursor:pointer;" title="Crear Registro Manual de Asistencia para ${escapeHtml(e.nombre)}">
              <i class="fas fa-plus-circle"></i> Registro Manual
            </button>
            <button class="btn btn-success" onclick="exportarExcelDetalleEmpleado('${e.id}', ${indexPeriodo}, '${R_INI}', '${R_FIN}')" style="font-size:11px; padding:4px 10px; height:auto; display:inline-flex; align-items:center; gap:6px;">
              <i class="fas fa-file-excel"></i> Exportar Excel
            </button>
            <button class="btn btn-primary" onclick="window.mostrarModalFuturos('${e.id}')" style="font-size:11px; padding:4px 10px; height:auto; display:inline-flex; align-items:center; gap:6px; background:var(--purple); border-color:var(--purple); color:white; cursor:pointer;">
              <i class="fas fa-calendar-plus"></i> Registrar Evento (jornada completa)
            </button>
            <button class="btn btn-primary" onclick="window.mostrarModalCampoSupervisor('${e.id}')" style="font-size:11px; padding:4px 10px; height:auto; display:inline-flex; align-items:center; gap:6px; background:#059669; border-color:#059669; color:white; cursor:pointer;">
              <i class="fas fa-hammer"></i> Trabajo en Campo
            </button>
            ${typeof window.botonExtrasPorConfirmarHtml === 'function' ? window.botonExtrasPorConfirmarHtml(e, R_INI, R_FIN) : ''}
          </div>
        </div>
        <div class="table-wrapper">
          <div class="table-scroll-wrap">
            <table class="employee-table table-compact">
              <thead>
                <tr>
                  <th style="font-size:11px; padding:6px 8px; text-align:left;">Fecha</th>
                  <th style="font-size:11px; padding:6px 8px; text-align:center;">Entrada</th>
                  <th style="font-size:11px; padding:6px 8px; text-align:center;" title="Receso (10:00, 15 min) y almuerzo (12:30, 30 min) descontados de las horas trabajadas; se ajusta por día en Gestionar jornada">Almuerzo / Receso</th>
                  <th style="font-size:11px; padding:6px 8px; text-align:center;">Salida</th>
                  <th style="font-size:11px; padding:6px 8px; text-align:center;" title="Total Horas Trabajadas">Horas Trab.</th>
                  <th style="font-size:11px; padding:6px 8px; text-align:center;" title="Dónde almorzó: en planta o fuera">Lugar de almuerzo</th>
                  <th style="font-size:11px; padding:6px 8px; text-align:center;" title="Atrasos, Salidas Anticipadas, Justificaciones, Permisos y Observaciones">Novedades & Permisos</th>
                  <th style="font-size:11px; padding:6px 8px; text-align:center; color:var(--red);" title="Al rol: lo que no cubren la bolsa de 4 h ni (desde el 26/11/2026) las vacaciones">T. Descontar</th>
                  <th style="font-size:11px; padding:6px 8px; text-align:center; color:#1d4ed8;" title="Horas Extra 50% con estado de autorización">H.E. 50%</th>
                  <th style="font-size:11px; padding:6px 8px; text-align:center; color:#4338ca;" title="Horas Extra 100% con estado de autorización">H.E. 100%</th>
                </tr>
              </thead>
              <tbody id="tbody-historial-periodo">${filas || '<tr><td colspan="10" class="empty-state">Sin registros</td></tr>'}</tbody>
              <tfoot id="tfoot-historial-periodo">${tfootRow}</tfoot>
            </table>
          </div>
        </div>
            </div>
      </section>

      <section class="det-sec" data-dsec="permisos" hidden>
      <div class="det-body">
        <div id="detPermisosSolicitudes" class="det-permisos-sol"><div class="vac-cargando"><div class="spinner-border text-primary" role="status" style="width:16px; height:16px; border-width:2px;"></div><span>Cargando solicitudes…</span></div></div>

        <h4 class="det-sub"><i class="fas fa-clock"></i> Tiempo y bolsa</h4>
        <!-- TIEMPO DE PERMISOS (bolsa de 4 h, horas a vacaciones, descuento al rol · JS/permisos.js) -->
        <section id="pmTiempoDetalle" class="pm-panel pm-tiempo" aria-live="polite" style="margin:0 0 12px;"></section>

        <h4 class="det-sub"><i class="fas fa-scale-balanced"></i> Descuentos</h4>
              ${ESTILOS_DESCONTAR}
        <div id="contenedorDescontarDetalle">${initialTable.cuadroDescontar}</div>

        <details class="ayuda-descontar" style="margin:0 0 10px; font-size:12px; color:#475569;">
          <summary style="cursor:pointer; font-weight:700; color:#2563eb; display:inline-flex; align-items:center; gap:6px;"><i class="fas fa-question-circle"></i> ¿Cómo se calcula «T. Descontar»?</summary>
          <div style="margin-top:8px; padding:10px 14px; background:#fff; border:1px solid #e2e8f0; border-radius:10px; line-height:1.55;">
            <div>1. <b>Faltante del día</b> = 8 horas de jornada − horas trabajadas de 07:30 a 16:15 (sin receso ni almuerzo). Entrar hasta las <b>${window.ReglasJornada.minAHM(window.ReglasJornada.HORA_ENTRADA_REF + window.ReglasJornada.toleranciaDe())}</b> no cuenta (tolerancia).</div>
            <div>2. Al faltante se le restan los <b>permisos</b>: médico, personal y tiempo justificado. Lo que queda es <b>tiempo sin justificar</b>.</div>
            <div>3. Se suman <b>15 min</b> por cada día sin registrar la salida.</div>
            <div>4. <b>El permiso personal sí se descuenta</b> (el médico y el tiempo justificado no). Descuento del día = permiso personal + tiempo sin justificar (o el atraso, si es mayor).</div>
            <div>5. Cada período hay una <b>bolsa de 4 horas</b>: se usa en orden de fecha y cubre los primeros descuentos (atrasos, faltantes, permiso personal y penalizaciones). Cuando se acaba, lo demás se descuenta. Los días cubiertos por la bolsa muestran <i class="fas fa-piggy-bank"></i> «Bolsa −tiempo».</div>
            <div>6. Un <b>día laborable sin marcaciones</b> cuenta como inasistencia de 8 h hasta que se justifique en Gestionar. El <b>permiso de campo</b> autoriza a marcar fuera de la empresa, pero no justifica el día si no se marca.</div>
            <div style="margin-top:6px; color:#64748b;">Pasa el cursor sobre un valor de la columna T. Descontar para ver su desglose.</div>
          </div>
        </details>

            </div>
      </section>

      <section class="det-sec" data-dsec="vacaciones" hidden>
      <div class="det-body">
        <div id="card-vacaciones-detalle" class="vac-detalle">
          <div class="vac-cargando"><div class="spinner-border text-primary" role="status" style="width:16px; height:16px; border-width:2px;"></div><span>Consultando saldo de vacaciones...</span></div>
        </div>
      </div>
      </section>

      <section class="det-sec" data-dsec="gestion" hidden>
      <div class="det-body">

        <div class="det-grid">
          <article class="det-card">
            <header class="det-card-h"><span class="det-card-ico"><i class="fas fa-id-card"></i></span><div><h4>Datos del colaborador</h4><p>Lo que dice su ficha. Para cambiarlo usa «Editar datos».</p></div></header>
            ${detFichaHtml(e, rawTel)}
            <div class="det-card-pie">
              <button type="button" class="btn-action-detail btn-action-edit" onclick="window.abrirModalEditarEmpleado('${e.id}')" title="Abrir la ficha completa para editar nombre, área, cargo, contraseña, rol, WhatsApp, etc.">
                <i class="fas fa-user-pen"></i> <span>Editar datos</span>
              </button>
            </div>
          </article>

          <article class="det-card">
            <header class="det-card-h"><span class="det-card-ico det-ico-verde"><i class="fas fa-comments"></i></span><div><h4>Comunicación</h4><p>Cómo y qué se le envía al colaborador.</p></div></header>
            <div class="det-accion"><div class="det-accion-txt"><b>WhatsApp</b><span>Enviar un mensaje directo a su número.</span></div>${badgeWhatsAppHtml}</div>
            <div class="det-accion"><div class="det-accion-txt"><b>Cultura Tcontrol</b><span>Cuestionario diario de la app. «Exonerado» deja de pedírselo.</span></div>${badgeCulturaHtml}</div>
          </article>

          <article class="det-card">
            <header class="det-card-h"><span class="det-card-ico det-ico-azul"><i class="fas fa-shield-halved"></i></span><div><h4>Autorizaciones</h4><p>Dónde puede registrar su asistencia.</p></div></header>
            <div class="det-accion"><div class="det-accion-txt"><b>Trabajo en campo</b><span>Permite marcar entrada y salida en CAMPO desde la app.</span></div>${botonCampoAutorizadoHtml(e)}</div>
            ${botonTeletrabajoHtml(e) ? `<div class="det-accion"><div class="det-accion-txt"><b>Teletrabajo</b><span>Permite registrar desde casa. Solo áreas administrativas.</span></div>${botonTeletrabajoHtml(e)}</div>` : ''}
          </article>

          <article class="det-card">
            <header class="det-card-h"><span class="det-card-ico det-ico-gris"><i class="fas fa-lock"></i></span><div><h4>Cuenta y seguridad</h4><p>Revisión de marcaciones y acceso a la app.</p></div></header>
            <div class="det-accion"><div class="det-accion-txt"><b>Bitácora de marcaciones</b><span>Intentos de marcar desde la app y sus resultados.</span></div>
              <button class="btn" onclick="window.verBitacoraMarcaciones('${e.id}')" style="font-size:12px; padding:6px 12px; height:auto; display:inline-flex; align-items:center; gap:6px;"><i class="fas fa-clipboard-list"></i> Abrir bitácora</button></div>
            <div class="det-accion"><div class="det-accion-txt"><b>Resetear contraseña</b><span>Permite que vuelva a vincular su dispositivo. Pide confirmación.</span></div>
              <button type="button" class="btn-action-detail btn-action-reset" onclick="window.resetearPasswordEmpleado(${jsAttr(e.id)}, ${jsAttr(e.nombre)})" title="Resetear contraseña para permitir que el colaborador vuelva a vincular su dispositivo"><i class="fas fa-key"></i> <span>Resetear</span></button></div>
            ${tienePermisoAdmin() ? `<div class="det-accion"><div class="det-accion-txt"><b>Huella o rostro</b><span>Quita la huella activada en sus celulares (piloto). Podrá activarla otra vez desde su perfil. Pide confirmación.</span></div>
              <button type="button" class="btn-action-detail btn-action-reset" onclick="window.quitarHuellaEmpleado(${jsAttr(e.id)}, ${jsAttr(e.nombre)})" title="Quitar la huella o el rostro activados en los celulares de este colaborador"><i class="fas fa-fingerprint"></i> <span>Quitar</span></button></div>` : ''}
          </article>
        </div>
      </div>
      </section>
    </div>`;
  cambiarPanel('detalle');
  // Sección activa: la que se estaba viendo (se conserva al cambiar de período y al actualizarse en segundo plano);
  // otra persona abre en «Resumen»; si viene a regularizar una fecha, en «Asistencia»
  if (window._detTabEmpId !== String(id)) { window._detTabEmpId = String(id); window.detTabActual = 'asistencia'; }
  detSeleccionarTab(window.fechaEnfocarDetalleActual ? 'asistencia' : (window.detTabActual || 'asistencia'), true);

  // Solicitudes de permiso de esta persona (mismo listado y acciones del módulo Permisos, solo de ella)
  try { if (window._detPermisosCont && window._detPermisosCont._pm) window._detPermisosCont._pm.destruir(); } catch (ePm) { }
  const contSolPm = $('detPermisosSolicitudes');
  window._detPermisosCont = contSolPm;
  if (contSolPm && window.Permisos && typeof window.Permisos.montarPanel === 'function') {
    contSolPm.innerHTML = '';
    const yoPm = (empCache || []).find(x => String(x.id) === String(sessionData.id)) || {};
    window.Permisos.montarPanel(contSolPm, {
      usuario: { id: String(sessionData.id || ''), nombre: sessionData.nombre || yoPm.nombre || (String(sessionData.id) === '1058' ? 'Admin Master' : '') },
      admin: tienePermisoAdmin(),
      soloEmpleado: e,
      tiempos: () => ({ personal: minutosAHHMMSS(totTP), medico: minutosAHHMMSS(totTM) })
    });
  }

  // Tiempo de permisos del período actual (mismo resumen que ve el colaborador en la app; se reusa 2 min)
  if (window.Permisos && typeof window.Permisos.montarResumenTiempo === 'function') {
    window.Permisos.montarResumenTiempo($('pmTiempoDetalle'), e.id, { panel: true, cacheMs: 2 * 60 * 1000 });
  }

  if (vacEmpInicial) {
    actualizarCardVacaciones(vacEmpInicial.tomadas, vacEmpInicial.restantes);
  } else {
    actualizarCardVacaciones(null, null);
  }

  if (window.fechaEnfocarDetalleActual) {
    const fEnf = window.fechaEnfocarDetalleActual;
    window.fechaEnfocarDetalleActual = null;
    setTimeout(() => {
      window.enfocarFechaEnDetalle(fEnf);
    }, 350);
  }
}

function volverADirectorio() { cambiarPanel('directorio'); cargarDirectorio(); }
window.volverADirectorio = volverADirectorio;

// ============================================================
// MÓDULO DIRECTORIO DE COLABORADORES
// Extraido a: JS/supervisor/supervisor_directorio.js
// ============================================================
// ============================================================
// MODAL PERMISO SUPERVISOR
// ============================================================
window.abrirModalPermiso = function (empleadoId, fecha, ppActual, pmActual) {
  // Eliminar modal anterior si existe
  const prev = document.getElementById('modalPermisoSupervisor');
  if (prev) prev.remove();

  const modal = document.createElement('div');
  modal.id = 'modalPermisoSupervisor';
  modal.style.cssText = `
        position:fixed;top:0;left:0;right:0;bottom:0;
        background:rgba(0,0,0,0.45);z-index:9999;
        display:flex;align-items:center;justify-content:center;
      `;
  modal.innerHTML = `
        <div style="background:#fff;border-radius:14px;padding:24px 28px;min-width:320px;max-width:420px;width:100%;box-shadow:0 8px 32px rgba(0,0,0,0.18);">
          <div style="font-weight:700;font-size:15px;margin-bottom:4px;color:#1e293b;">
            <i class="fas fa-clock" style="color:#6366f1;margin-right:6px;"></i>Asignar Permiso
          </div>
          <div style="font-size:11px;color:#64748b;margin-bottom:16px;">${empleadoId} — ${fecha}</div>
          <div style="display:flex;flex-direction:column;gap:12px;">
            <div>
              <label style="font-size:11px;font-weight:600;color:#4b5563;display:block;margin-bottom:3px;">
                <i class="fas fa-user" style="color:#6366f1;"></i> Tiempo Personal (minutos)
              </label>
              <input id="mpPersMins" type="number" min="0" max="480" value="${ppActual || 0}"
                style="width:100%;border:1px solid #d1d5db;border-radius:8px;padding:6px 10px;font-size:13px;box-sizing:border-box;">
            </div>
            <div>
              <label style="font-size:11px;font-weight:600;color:#4b5563;display:block;margin-bottom:3px;">
                <i class="fas fa-stethoscope" style="color:#0d9488;"></i> Tiempo Médico (minutos)
              </label>
              <input id="mpMedMins" type="number" min="0" max="480" value="${pmActual || 0}"
                style="width:100%;border:1px solid #d1d5db;border-radius:8px;padding:6px 10px;font-size:13px;box-sizing:border-box;">
            </div>
          </div>
          <div style="font-size:11px;color:#5b6b82;margin-top:8px;">
            ⓘ Ej: 60 = 1 hora. Los minutos se suman a T.Personal / T.Médico y reducen el Tiempo por Justificar.
          </div>
          <div style="display:flex;gap:8px;margin-top:18px;justify-content:flex-end;">
            <button onclick="document.getElementById('modalPermisoSupervisor').remove()"
              style="padding:7px 16px;border-radius:8px;border:1px solid #d1d5db;background:#f8fafc;cursor:pointer;font-size:13px;">
              Cancelar
            </button>
            <button onclick="guardarPermiso('${empleadoId}','${fecha}','personal', document.getElementById('mpPersMins').value); guardarPermiso('${empleadoId}','${fecha}','medico', document.getElementById('mpMedMins').value);"
              style="padding:7px 18px;border-radius:8px;border:none;background:#6366f1;color:#fff;font-weight:600;cursor:pointer;font-size:13px;">
              <i class="fas fa-save"></i> Guardar
            </button>
          </div>
        </div>
      `;
  document.body.appendChild(modal);
  modal.addEventListener('click', e => { if (e.target === modal) modal.remove(); });
};

// parsearInputTiempo: acepta "60", "1h", "1:30", "1h30m" → minutos enteros
function parsearInputTiempo(str) {
  str = String(str || '').trim().toLowerCase();
  // formato 1h30m o 1h
  const mh = str.match(/^(\d+)h(?:(\d+)m?)?$/);
  if (mh) return parseInt(mh[1]) * 60 + parseInt(mh[2] || 0);
  // formato 1:30
  const mc = str.match(/^(\d+):(\d{1,2})$/);
  if (mc) return parseInt(mc[1]) * 60 + parseInt(mc[2]);
  // formato puro minutos
  const n = parseInt(str);
  return isNaN(n) ? null : n;
}

function mapRazonAusenciaATipo(razon) {
  if (!razon) return 'FALTA';
  const r = razon.toString().trim().toLowerCase();
  if (r.includes('vacación') || r.includes('vacacion') || r.includes('vacaciones')) return 'VACACIONES';
  if (r.includes('médico') || r.includes('medico')) return 'PERMISO_MEDICO';
  if (r.includes('personal')) return 'PERMISO_PERSONAL';
  if (r.includes('falta justificada') || r.includes('salida justificada')) return 'FALTA_JUSTIFICADA';
  if (r.includes('doméstica') || r.includes('domestica') || r.includes('calamidad')) return 'CALAMIDAD_DOMESTICA';
  if (r.includes('campo')) return 'TRABAJO_DE_CAMPO';
  return r.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase().replace(/\s+/g, '_');
}

window.guardarPermiso = async function (empleadoId, fecha, tipo, valor, comentario = null) {
  let sessionData = {};
  try { sessionData = JSON.parse(localStorage.getItem('SUPERVISOR_SESSION') || '{}'); } catch (e) { }
  const supervisorId = String(sessionData.id || '');

  // Modalidad: valor es 'EMPRESA' | 'CAMPO' | 'MIXTO'
  if (tipo === 'modalidad') {
    const emp = empCache.find(x => x.id === empleadoId);
    let originalModo = null;
    if (emp) {
      const regs = (emp.registros || []).filter(r => r.fecha === fecha);
      if (regs.length > 0) {
        originalModo = regs[0].modo;
        regs.forEach(r => r.modo = valor);
      }
    }

    // Redibujar UI de forma inmediata
    mostrarDetalle(empleadoId, parseInt(document.getElementById('filtroPeriodoDetalle')?.value || '0'));
    if (typeof filtrarTablaReportes === 'function') filtrarTablaReportes();

    const bgSync = $('bgSyncIndicator');
    if (bgSync) bgSync.classList.remove('hidden');

    try {
      let res;
      if (window.FirebaseBackend && window.FirebaseBackend.guardarModalidadSupervisor) {
        res = await seguirGuardado(window.FirebaseBackend.guardarModalidadSupervisor({ empleadoId, fecha, modalidad: valor, supervisorId }));
      } else {
        res = await jsonpRequest({
          accion: 'guardarModalidadSupervisor',
          empleadoId: empleadoId,
          fecha: fecha,
          modalidad: valor,
          supervisorId: supervisorId
        });
      }
      if (res && res.ok) {
        if (typeof mostrarToast === 'function') mostrarToast(`✅ Modalidad guardada: ${valor}`, 'ok');
        limpiarCachesLocales();
        await cargarDatosCompletos(true, true);
      } else {
        if (typeof mostrarToast === 'function') mostrarToast('Error: ' + (res?.error || 'desconocido'), 'error');
        // Revertir
        if (emp && originalModo !== null) {
          (emp.registros || []).filter(r => r.fecha === fecha).forEach(r => r.modo = originalModo);
          mostrarDetalle(empleadoId, parseInt(document.getElementById('filtroPeriodoDetalle')?.value || '0'));
        }
      }
    } catch (err) {
      if (typeof mostrarToast === 'function') mostrarToast('Error de conexión: ' + err.message, 'error');
      // Revertir
      if (emp && originalModo !== null) {
        (emp.registros || []).filter(r => r.fecha === fecha).forEach(r => r.modo = originalModo);
        mostrarDetalle(empleadoId, parseInt(document.getElementById('filtroPeriodoDetalle')?.value || '0'));
      }
    } finally {
      if (bgSync) bgSync.classList.add('hidden');
    }
    return;
  }

  // Tiempo personal / médico
  const mins = parsearInputTiempo(valor);
  if (mins === null || mins < 0) {
    if (typeof mostrarToast === 'function') mostrarToast('⚠️ Valor inválido. Usa: 60, 1h, 1:30', 'warn');
    return;
  }

  // Optimistic cache update
  const emp = empCache.find(x => x.id === empleadoId);
  let originalPermiso = null;
  let reg = null;
  if (emp) {
    if (!emp.registros) emp.registros = [];
    reg = (emp.registros || []).find(r => r.fecha === fecha && r.tipo === 'ENTRADA')
      || (emp.registros || []).find(r => r.fecha === fecha && (r.permiso_personal_mins || r.permiso_medico_mins || r.tiempo_justificado_mins))
      || (emp.registros || []).find(r => r.fecha === fecha);
    if (reg) {
      originalPermiso = {
        personal: reg.permiso_personal_mins || 0,
        medico: reg.permiso_medico_mins || 0,
        justificado: reg.tiempo_justificado_mins || 0,
        comentario: reg.razon_permiso || '',
        esNuevo: false
      };
      if (tipo === 'personal') reg.permiso_personal_mins = mins;
      else if (tipo === 'medico') reg.permiso_medico_mins = mins;
      else if (tipo === 'justificado') reg.tiempo_justificado_mins = mins;
      if (comentario !== null) reg.razon_permiso = comentario;
    } else {
      originalPermiso = { personal: 0, medico: 0, justificado: 0, comentario: '', esNuevo: true };
      reg = {
        fecha: fecha,
        tipo: 'PERMISO',
        hora: '08:00:00',
        modo: 'OFICINA',
        justificado: 'SI',
        permiso_personal_mins: (tipo === 'personal' ? mins : 0),
        permiso_medico_mins: (tipo === 'medico' ? mins : 0),
        tiempo_justificado_mins: (tipo === 'justificado' ? mins : 0),
        razon_permiso: comentario || ''
      };
      emp.registros.push(reg);
    }
  }

  // Redraw immediately
  mostrarDetalle(empleadoId, parseInt(document.getElementById('filtroPeriodoDetalle')?.value || '0'));
  if (typeof filtrarTablaReportes === 'function') filtrarTablaReportes();

  const bgSync = $('bgSyncIndicator');
  if (bgSync) bgSync.classList.remove('hidden');

  const params = { empleadoId, fecha, tipo, mins, supervisorId };
  if (comentario !== null) {
    params.comentario = comentario;
  }

  try {
    let resultado;
    if (window.FirebaseBackend && window.FirebaseBackend.guardarPermisoSupervisor) {
      resultado = await seguirGuardado(window.FirebaseBackend.guardarPermisoSupervisor(params));
    } else {
      resultado = await new Promise((resolve, reject) => {
        const cb = 'cb_guardarPermiso_' + Date.now();
        const script = document.createElement('script');
        const qs = Object.entries({ ...params, accion: 'guardarPermisoSupervisor', callback: cb })
          .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`).join('&');
        script.src = window.API_URL + '?' + qs;
        script.onerror = () => reject(new Error('Error de red'));
        window[cb] = r => { window[cb] = function () { }; setTimeout(() => { delete window[cb]; }, 60000); script.remove(); resolve(r); };
        document.body.appendChild(script);
      });
    }
    if (resultado && (resultado.ok || !resultado.error)) {
      if (typeof mostrarToast === 'function') mostrarToast(`✅ ${tipo === 'personal' ? 'T.Personal' : 'T.Médico'}: ${mins} min`, 'ok');
      limpiarCachesLocales();
      await cargarDatosCompletos(true, true);
    } else {
      if (typeof mostrarToast === 'function') mostrarToast(resultado?.error || 'Error al guardar', 'error');
      // Revertir
      if (reg && originalPermiso && emp) {
        if (originalPermiso.esNuevo) {
          const idx = emp.registros.indexOf(reg);
          if (idx >= 0) emp.registros.splice(idx, 1);
        } else {
          reg.permiso_personal_mins = originalPermiso.personal;
          reg.permiso_medico_mins = originalPermiso.medico;
          reg.tiempo_justificado_mins = originalPermiso.justificado;
          reg.razon_permiso = originalPermiso.comentario;
        }
        mostrarDetalle(empleadoId, parseInt(document.getElementById('filtroPeriodoDetalle')?.value || '0'));
      }
    }
  } catch (err) {
    if (typeof mostrarToast === 'function') mostrarToast('Error de comunicación: ' + err.message, 'error');
    // Revertir
    if (reg && originalPermiso && emp) {
      if (originalPermiso.esNuevo) {
        const idx = emp.registros.indexOf(reg);
        if (idx >= 0) emp.registros.splice(idx, 1);
      } else {
        reg.permiso_personal_mins = originalPermiso.personal;
        reg.permiso_medico_mins = originalPermiso.medico;
        reg.tiempo_justificado_mins = originalPermiso.justificado;
        reg.razon_permiso = originalPermiso.comentario;
      }
      mostrarDetalle(empleadoId, parseInt(document.getElementById('filtroPeriodoDetalle')?.value || '0'));
    }
  } finally {
    if (bgSync) bgSync.classList.add('hidden');
  }
};

// editarCeldaTiempo: modal interactivo profesional para ingresar T.JUSTIFICADO, T.PERSONAL, T.MEDICO con confirmación
window.editarCeldaTiempo = function (uid, empId, fecha, tipoInicial = 'justificado', minsJustificado = 0, comentarioActual = '', minsPersonal = 0, minsMedico = 0, minsPorJustificar = 0, atrasoMins = 0) {
  // Eliminar modal anterior si existe
  const prev = document.getElementById('modalConversorTiempo');
  if (prev) prev.remove();

  const emp = empCache.find(x => x.id === empId);
  const nombreEmp = emp ? emp.nombre : empId;

  const modal = document.createElement('div');
  modal.id = 'modalConversorTiempo';
  modal.style.cssText = `
        position: fixed; top: 0; left: 0; right: 0; bottom: 0;
        background: rgba(15, 23, 42, 0.65); backdrop-filter: blur(4px);
        z-index: 10000; display: flex; align-items: center; justify-content: center;
        font-family: system-ui, -apple-system, sans-serif;
      `;

  const mapTipos = {
    justificado: { label: 'Tiempo Justificado', color: '#d97706', bgIcon: '#fef3c7', icon: 'fa-scale-balanced', defaultMins: minsJustificado },
    personal: { label: 'Tiempo Personal', color: '#6366f1', bgIcon: '#e0e7ff', icon: 'fa-user', defaultMins: minsPersonal },
    medico: { label: 'Tiempo Médico', color: '#0d9488', bgIcon: '#ccfbf1', icon: 'fa-stethoscope', defaultMins: minsMedico },
    cumpleanos: { label: 'Cumpleaños', color: '#e11d48', bgIcon: '#ffe4e6', icon: 'fa-birthday-cake', defaultMins: 480 }
  };

  let currentTipo = tipoInicial in mapTipos ? tipoInicial : 'justificado';
  let currentMins = mapTipos[currentTipo].defaultMins || 0;
  if (currentMins === 0) {
    if (minsPorJustificar > 0) currentMins = minsPorJustificar;
    else if (atrasoMins > 0) currentMins = atrasoMins;
  }
  let currentHrs = Math.floor(currentMins / 60);
  let currentRemMins = currentMins % 60;

  const conf = mapTipos[currentTipo];

  modal.innerHTML = `
        <div id="modalCardBody" style="background: #ffffff; border-radius: 16px; padding: 24px; max-width: 420px; width: 90%; box-shadow: 0 20px 25px -5px rgba(0,0,0,0.1), 0 10px 10px -5px rgba(0,0,0,0.04); border: 1px solid #e2e8f0; animation: modalFadeIn 0.2s ease-out;">
          <!-- HEADER -->
          <div style="display: flex; align-items: center; justify-content: space-between; margin-bottom: 14px;">
            <div style="display: flex; align-items: center; gap: 10px;">
              <div id="modalIconContainer" style="background: ${conf.bgIcon}; color: ${conf.color}; width: 38px; height: 38px; border-radius: 50%; display: flex; align-items: center; justify-content: center; font-size: 17px; transition: all 0.2s;">
                <i id="modalHeaderIcon" class="fas ${conf.icon}"></i>
              </div>
              <div>
                <h3 id="modalTitleText" style="margin: 0; font-size: 16px; font-weight: 700; color: #0f172a;">${conf.label}</h3>
                <span style="font-size: 11px; color: #64748b; font-weight: 500;">📅 ${fecha} &bull; ${nombreEmp}</span>
              </div>
            </div>
            <button onclick="document.getElementById('modalConversorTiempo').remove()" style="background: none; border: none; color: #94a3b8; cursor: pointer; font-size: 18px; padding: 4px; display: flex; align-items: center; justify-content: center; border-radius: 50%; transition: background 0.2s;" onmouseover="this.style.background='#f1f5f9'; this.style.color='#475569'" onmouseout="this.style.background='none'; this.style.color='#94a3b8'">
              <i class="fas fa-times"></i>
            </button>
          </div>

          <!-- BANNER JORNADA MÍNIMA 8 HORAS -->
          <div style="background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 10px; padding: 8px 12px; margin-bottom: 14px; display: flex; align-items: center; justify-content: space-between; font-size: 12px;">
            <div style="display: flex; align-items: center; gap: 6px; color: #475569; font-weight:500;">
              <i class="fas fa-briefcase" style="color: #6366f1;"></i>
              <span>Jornada Base: <strong>8h (480 min)</strong></span>
            </div>
            ${minsPorJustificar > 0 ? `<div style="color: #b45309; background: #fef3c7; padding: 2px 8px; border-radius: 6px; font-weight: 700; font-size: 11px; border:1px solid #fde68a; display:flex; align-items:center; gap:4px;">
              <i class="fas fa-exclamation-triangle"></i> Faltante: ${minutosAHHMMSS(minsPorJustificar)}
            </div>` : `<div style="color: #15803d; background: #dcfce7; padding: 2px 8px; border-radius: 6px; font-weight: 700; font-size: 11px; border:1px solid #bbf7d0; display:flex; align-items:center; gap:4px;">
              <i class="fas fa-check-circle"></i> Jornada Completa
            </div>`}
          </div>

          <!-- FORMULARIO INTERACTIVO -->
          <div id="modalFormContainer">
            <!-- SELECTOR DE TIPO DE TIEMPO -->
            <div style="margin-bottom: 16px;">
              <label style="display: block; font-size: 11px; font-weight: 700; color: #475569; margin-bottom: 6px; text-transform: uppercase; letter-spacing: 0.02em;">Tipo de Tiempo / Permiso</label>
              <select id="convTipoTiempo" style="width: 100%; border: 1px solid #cbd5e1; border-radius: 8px; padding: 8px 12px; font-size: 13.5px; font-weight: 600; color: #0f172a; outline: none; background: #f8fafc; cursor: pointer; box-sizing: border-box;">
                <option value="justificado" ${currentTipo === 'justificado' ? 'selected' : ''}>⚖️ Tiempo Justificado</option>
                <option value="personal" ${currentTipo === 'personal' ? 'selected' : ''}>👤 Tiempo Personal</option>
                <option value="medico" ${currentTipo === 'medico' ? 'selected' : ''}>🩺 Tiempo Médico</option>
                <option value="cumpleanos" ${currentTipo === 'cumpleanos' ? 'selected' : ''}>🥳 Cumpleaños</option>
              </select>
            </div>

            <div style="margin-bottom: 20px;">
              <!-- HORAS / MINUTOS -->
              <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 14px; margin-bottom: 16px;">
                <div>
                  <label style="display: block; font-size: 11px; font-weight: 600; color: #475569; margin-bottom: 6px;">Horas</label>
                  <input id="convHrs" type="number" min="0" step="any" value="${currentHrs}" placeholder="0" 
                    style="width: 100%; border: 1px solid #cbd5e1; border-radius: 8px; padding: 8px 12px; font-size: 14px; color: #0f172a; outline: none; box-sizing: border-box;">
                </div>
                <div>
                  <label style="display: block; font-size: 11px; font-weight: 600; color: #475569; margin-bottom: 6px;">Minutos</label>
                  <input id="convMins" type="number" min="0" value="${currentRemMins}" placeholder="0" 
                    style="width: 100%; border: 1px solid #cbd5e1; border-radius: 8px; padding: 8px 12px; font-size: 14px; color: #0f172a; outline: none; box-sizing: border-box;">
                </div>
              </div>

              <!-- ACCESOS RÁPIDOS -->
              <div style="margin-bottom: 16px;">
                <span style="display: block; font-size: 11px; font-weight: 600; color: #475569; margin-bottom: 8px;">Accesos Rápidos</span>
                <div style="display: flex; flex-wrap: wrap; gap: 8px;">
                  ${atrasoMins > 0 ? `<button type="button" onclick="setConvVals(${Math.floor(atrasoMins / 60)}, ${atrasoMins % 60})" style="background: #fee2e2; border: 1px solid #fecdd3; border-radius: 6px; padding: 4px 8px; font-size: 11px; font-weight: 700; color: #991b1b; cursor: pointer; transition: all 0.2s;" title="Cargar tiempo de atraso">⏰ Atraso (${minutosAHHMMSS(atrasoMins)})</button>` : ''}
                  ${minsPorJustificar > 0 ? `<button type="button" onclick="setConvVals(${Math.floor(minsPorJustificar / 60)}, ${minsPorJustificar % 60})" style="background: #fef3c7; border: 1px solid #fde68a; border-radius: 6px; padding: 4px 8px; font-size: 11px; font-weight: 700; color: #b45309; cursor: pointer; transition: all 0.2s;" title="Cargar el tiempo faltante de la jornada">⚡ Faltante (${minutosAHHMMSS(minsPorJustificar)})</button>` : ''}
                  <button type="button" onclick="setConvVals(0, 15)" style="background: #f1f5f9; border: 1px solid #e2e8f0; border-radius: 6px; padding: 4px 8px; font-size: 11px; color: #475569; cursor: pointer; transition: all 0.2s;">15m</button>
                  <button type="button" onclick="setConvVals(0, 30)" style="background: #f1f5f9; border: 1px solid #e2e8f0; border-radius: 6px; padding: 4px 8px; font-size: 11px; color: #475569; cursor: pointer; transition: all 0.2s;">30m</button>
                  <button type="button" onclick="setConvVals(1, 0)" style="background: #f1f5f9; border: 1px solid #e2e8f0; border-radius: 6px; padding: 4px 8px; font-size: 11px; color: #475569; cursor: pointer; transition: all 0.2s;">1h</button>
                  <button type="button" onclick="setConvVals(2, 0)" style="background: #f1f5f9; border: 1px solid #e2e8f0; border-radius: 6px; padding: 4px 8px; font-size: 11px; color: #475569; cursor: pointer; transition: all 0.2s;">2h</button>
                  <button type="button" onclick="setConvVals(4, 0)" style="background: #f1f5f9; border: 1px solid #e2e8f0; border-radius: 6px; padding: 4px 8px; font-size: 11px; color: #475569; cursor: pointer; transition: all 0.2s;">4h</button>
                  <button type="button" onclick="setConvVals(8, 0)" style="background: #f1f5f9; border: 1px solid #e2e8f0; border-radius: 6px; padding: 4px 8px; font-size: 11px; color: #475569; cursor: pointer; transition: all 0.2s;">8h</button>
                  <button type="button" onclick="setConvVals(0, 0)" style="background: #fef2f2; border: 1px solid #fee2e2; border-radius: 6px; padding: 4px 8px; font-size: 11px; color: #ef4444; cursor: pointer; transition: all 0.2s;">Limpiar</button>
                </div>
              </div>

              <!-- COMENTARIO / RAZÓN -->
              <div style="margin-bottom: 16px;">
                <label style="display: block; font-size: 11px; font-weight: 600; color: #475569; margin-bottom: 6px;">Comentario / Razón</label>
                <textarea id="convComentario" placeholder="Escribe el motivo del permiso..." rows="2"
                  style="width: 100%; border: 1px solid #cbd5e1; border-radius: 8px; padding: 8px 12px; font-size: 13px; color: #0f172a; outline: none; box-sizing: border-box; resize: none; font-family: inherit;">${comentarioActual}</textarea>
              </div>

              <!-- PREVIEW -->
              <div style="background: #f8fafc; border: 1px dashed #e2e8f0; border-radius: 12px; padding: 12px 16px;">
                <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 4px;">
                  <span style="font-size: 12px; font-weight: 500; color: #64748b;">Total en minutos:</span>
                  <span id="previewTotalMins" style="font-size: 15px; font-weight: 700; color: ${conf.color};">0 min</span>
                </div>
                <div style="display: flex; justify-content: space-between; align-items: center;">
                  <span style="font-size: 11px; color: #5b6b82;">Formato a registrar:</span>
                  <span id="previewFormatted" style="font-size: 12px; font-weight: 600; color: #475569; font-family: monospace;">00:00:00</span>
                </div>
              </div>
            </div>

            <!-- ACCIONES -->
            <div style="display: flex; gap: 10px; justify-content: flex-end;">
              <button type="button" onclick="document.getElementById('modalConversorTiempo').remove()" 
                style="padding: 8px 16px; border-radius: 8px; border: 1px solid #cbd5e1; background: #ffffff; color: #334155; font-size: 13px; font-weight: 600; cursor: pointer; transition: background 0.2s;" onmouseover="this.style.background='#f8fafc'" onmouseout="this.style.background='#ffffff'">
                Cancelar
              </button>
              <button type="button" id="btnSaveConv"
                style="padding: 8px 20px; border-radius: 8px; border: none; background: ${conf.color}; color: #ffffff; font-size: 13px; font-weight: 600; cursor: pointer; display: flex; align-items: center; gap: 6px; transition: opacity 0.2s;" onmouseover="this.style.opacity='0.9'" onmouseout="this.style.opacity='1'">
                <i class="fas fa-arrow-right"></i> Continuar
              </button>
            </div>
          </div>
        </div>
      `;

  document.body.appendChild(modal);

  window.setConvVals = function (h, m) {
    document.getElementById('convHrs').value = h;
    document.getElementById('convMins').value = m;
    updatePreview();
  };

  const updateThemeUI = (tipoKey) => {
    currentTipo = tipoKey;
    const c = mapTipos[currentTipo];
    const iconElem = document.getElementById('modalHeaderIcon');
    const iconCont = document.getElementById('modalIconContainer');
    const titleText = document.getElementById('modalTitleText');
    const saveBtn = document.getElementById('btnSaveConv');
    const prevMins = document.getElementById('previewTotalMins');

    if (iconElem) iconElem.className = `fas ${c.icon}`;
    if (iconCont) { iconCont.style.background = c.bgIcon; iconCont.style.color = c.color; }
    if (titleText) titleText.textContent = c.label;
    if (saveBtn) saveBtn.style.background = c.color;
    if (prevMins) prevMins.style.color = c.color;

    // Cargar minutos por defecto del tipo seleccionado
    const defaultVal = c.defaultMins || 0;
    document.getElementById('convHrs').value = Math.floor(defaultVal / 60);
    document.getElementById('convMins').value = defaultVal % 60;
    updatePreview();
  };

  const updatePreview = () => {
    let hrs = parseFloat(document.getElementById('convHrs').value) || 0;
    let mins = parseInt(document.getElementById('convMins').value) || 0;
    if (hrs < 0) hrs = 0;
    if (mins < 0) mins = 0;
    const total = Math.round(hrs * 60) + mins;
    const computedHrs = Math.floor(total / 60);
    const computedMins = total % 60;
    const formatted = `${String(computedHrs).padStart(2, '0')}:${String(computedMins).padStart(2, '0')}:00`;

    const prevMins = document.getElementById('previewTotalMins');
    const prevFmt = document.getElementById('previewFormatted');
    if (prevMins) prevMins.textContent = `${total} min`;
    if (prevFmt) prevFmt.textContent = formatted;
  };

  document.getElementById('convTipoTiempo').addEventListener('change', (e) => updateThemeUI(e.target.value));
  document.getElementById('convHrs').addEventListener('input', updatePreview);
  document.getElementById('convMins').addEventListener('input', updatePreview);

  updatePreview();

  modal.addEventListener('click', e => {
    if (e.target === modal) modal.remove();
  });

  // PASO DE CONFIRMACIÓN
  document.getElementById('btnSaveConv').onclick = () => {
    let hrs = parseFloat(document.getElementById('convHrs').value) || 0;
    let mins = parseInt(document.getElementById('convMins').value) || 0;
    if (hrs < 0) hrs = 0;
    if (mins < 0) mins = 0;
    const totalMins = Math.round(hrs * 60) + mins;
    const comentario = document.getElementById('convComentario').value;
    const c = mapTipos[currentTipo];
    const formattedFmt = minutosAHHMMSS(totalMins);

    const cardBody = document.getElementById('modalCardBody');
    if (!cardBody) return;

    // Renderizar pantalla de confirmación
    cardBody.innerHTML = `
          <div style="display: flex; align-items: center; justify-content: space-between; margin-bottom: 16px; border-bottom:1px solid #f1f5f9; padding-bottom:12px;">
            <div style="display: flex; align-items: center; gap: 10px;">
              <div style="background: ${c.bgIcon}; color: ${c.color}; width: 38px; height: 38px; border-radius: 50%; display: flex; align-items: center; justify-content: center; font-size: 17px;">
                <i class="fas fa-clipboard-check"></i>
              </div>
              <div>
                <h3 style="margin: 0; font-size: 16px; font-weight: 700; color: #0f172a;">Confirmar Información</h3>
                <span style="font-size: 11px; color: #64748b;">Verifica el tiempo a guardar</span>
              </div>
            </div>
            <button onclick="document.getElementById('modalConversorTiempo').remove()" style="background: none; border: none; color: #94a3b8; cursor: pointer; font-size: 18px; padding: 4px; display: flex; align-items: center; justify-content: center; border-radius: 50%;">
              <i class="fas fa-times"></i>
            </button>
          </div>

          <div style="background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 12px; padding: 14px; margin-bottom: 20px; display:flex; flex-direction:column; gap:10px; font-size:13px;">
            <div style="display:flex; justify-content:space-between; border-bottom:1px dashed #e2e8f0; padding-bottom:6px;">
              <span style="color:#64748b; font-weight:500;">Empleado:</span>
              <strong style="color:#0f172a;">${nombreEmp}</strong>
            </div>
            <div style="display:flex; justify-content:space-between; border-bottom:1px dashed #e2e8f0; padding-bottom:6px;">
              <span style="color:#64748b; font-weight:500;">Fecha:</span>
              <strong style="color:#0f172a;">${fecha}</strong>
            </div>
            <div style="display:flex; justify-content:space-between; border-bottom:1px dashed #e2e8f0; padding-bottom:6px;">
              <span style="color:#64748b; font-weight:500;">Tipo de Tiempo:</span>
              <span style="font-weight:700; color:${c.color}; background:${c.bgIcon}; padding:2px 8px; border-radius:6px; font-size:12px;">
                <i class="fas ${c.icon}"></i> ${c.label}
              </span>
            </div>
            <div style="display:flex; justify-content:space-between; border-bottom:1px dashed #e2e8f0; padding-bottom:6px;">
              <span style="color:#64748b; font-weight:500;">Tiempo Afectado:</span>
              <strong style="color:#0f172a;">${formattedFmt} <span style="font-size:11px; color:#64748b;">(${totalMins} min)</span></strong>
            </div>
            <div style="display:flex; flex-direction:column; gap:4px;">
              <span style="color:#64748b; font-weight:500;">Comentario / Razón:</span>
              <div style="background:#ffffff; border:1px solid #cbd5e1; border-radius:6px; padding:6px 10px; font-size:12px; color:#334155; font-style:${comentario ? 'normal' : 'italic'};">
                ${comentario || 'Sin comentario especificado'}
              </div>
            </div>
          </div>

          <div style="display: flex; gap: 10px; justify-content: flex-end;">
            <button type="button" id="btnVolverEditModal"
              style="padding: 8px 16px; border-radius: 8px; border: 1px solid #cbd5e1; background: #ffffff; color: #334155; font-size: 13px; font-weight: 600; cursor: pointer; transition: background 0.2s;" onmouseover="this.style.background='#f8fafc'" onmouseout="this.style.background='#ffffff'">
              <i class="fas fa-arrow-left"></i> Modificar
            </button>
            <button type="button" id="btnConfirmarFinalSave"
              style="padding: 8px 20px; border-radius: 8px; border: none; background: #16a34a; color: #ffffff; font-size: 13px; font-weight: 600; cursor: pointer; display: flex; align-items: center; gap: 6px; transition: opacity 0.2s;" onmouseover="this.style.opacity='0.9'" onmouseout="this.style.opacity='1'">
              <i class="fas fa-check-circle"></i> Confirmar y Guardar
            </button>
          </div>
        `;

    document.getElementById('btnVolverEditModal').onclick = () => {
      window.editarCeldaTiempo(uid, empId, fecha, currentTipo, minsJustificado, comentario, minsPersonal, minsMedico, minsPorJustificar);
    };

    document.getElementById('btnConfirmarFinalSave').onclick = () => {
      guardarPermiso(empId, fecha, currentTipo, totalMins, comentario);
      modal.remove();
    };
  };
};



// ============================================================
// CONTROLADORES DE SUBPESTAÑAS (ASISTENCIA & GESTIÓN/SERVICIOS)
// ============================================================
window.subtabAsistenciaActual = 'control';
window.subtabServiciosActual = 'emergencias';

window.cambiarSubtabAsistencia = function (subtab) {
  window.subtabAsistenciaActual = subtab || 'control';

  // 1. Actualizar botones de subpestañas
  const subtabsBar = $('subtabsBarAsistencia');
  if (subtabsBar) {
    subtabsBar.querySelectorAll('.btn-subtab').forEach(b => b.classList.remove('active'));
    if (subtab === 'directorio') $('subtab-btn-asis-directorio')?.classList.add('active');
    else if (subtab === 'mapa') $('subtab-btn-asis-mapa')?.classList.add('active');
    else $('subtab-btn-asis-control')?.classList.add('active');
  }

  // 2. Actualizar paneles visibles
  const subControl = $('subpanel-asistencia-control');
  const subDir = $('subpanel-asistencia-directorio');
  const subMapa = $('subpanel-asistencia-mapa');

  if (subControl) subControl.style.display = (subtab === 'control' || !subtab) ? 'block' : 'none';
  if (subDir) subDir.style.display = (subtab === 'directorio') ? 'block' : 'none';
  if (subMapa) subMapa.style.display = (subtab === 'mapa') ? 'block' : 'none';

  // 3. Títulos y Breadcrumbs
  let title = 'Control de Asistencia';


  if ($('pageTitle')) $('pageTitle').textContent = title;
  if ($('breadcrumbCurrentItem')) $('breadcrumbCurrentItem').textContent = title;

  // 4. Cargar datos según corresponda
  if (subtab === 'directorio') {
    cargarDirectorio();
  } else if (subtab === 'mapa') {
    if (typeof window.inicializarMapaAsistencia === 'function') window.inicializarMapaAsistencia();
  } else {
    cargarAsistencia();
  }
};

window.cambiarSubtabServicios = function (subtab) {
  window.subtabServiciosActual = subtab || 'emergencias';

  // 1. Actualizar botones de subpestañas
  const subtabsBar = $('subtabsBarServicios');
  if (subtabsBar) {
    subtabsBar.querySelectorAll('.btn-subtab').forEach(b => b.classList.remove('active'));
    if (subtab === 'menu') $('subtab-btn-serv-menu')?.classList.add('active');
    else if (subtab === 'cultura') $('subtab-btn-serv-cultura')?.classList.add('active');
    else if (subtab === 'invitados') $('subtab-btn-serv-invitados')?.classList.add('active');
    else $('subtab-btn-serv-emergencias')?.classList.add('active');
  }

  // 2. Actualizar subpaneles visibles
  const subEm = $('subpanel-servicios-emergencias');
  const subMenu = $('subpanel-servicios-menu');
  const subCultura = $('subpanel-servicios-cultura');
  const subInv = $('subpanel-servicios-invitados');

  if (subEm) subEm.style.display = (subtab === 'emergencias' || !subtab) ? 'block' : 'none';
  if (subMenu) subMenu.style.display = (subtab === 'menu') ? 'block' : 'none';
  if (subCultura) subCultura.style.display = (subtab === 'cultura') ? 'block' : 'none';
  if (subInv) subInv.style.display = (subtab === 'invitados') ? 'block' : 'none';

  // 3. Títulos y Breadcrumbs
  let title = 'Gestión & Servicios';


  if ($('pageTitle')) $('pageTitle').textContent = title;
  if ($('breadcrumbCurrentItem')) $('breadcrumbCurrentItem').textContent = title;

  // 4. Cargar datos según corresponda
  if (subtab === 'emergencias') {
    cargarEmergenciasSupervisor();
  } else if (subtab === 'menu') {
    cargarMenuSemanal();
  } else if (subtab === 'cultura') {
    if (typeof window.cargarBancoPreguntasCultura === 'function') window.cargarBancoPreguntasCultura();
  } else if (subtab === 'invitados') {
    if (typeof window.cargarPanelInvitados === 'function') window.cargarPanelInvitados();
  }
};

// ============================================================
// NAVEGACIÓN PRINCIPAL
// ============================================================
function cambiarPanel(panel) {
  // Enrutamiento inteligente de alias / subpestañas históricas
  if (panel === 'directorio') {
    cambiarPanel('asistencia');
    window.cambiarSubtabAsistencia('directorio');
    return;
  }
  if (panel === 'mapa') {
    cambiarPanel('asistencia');
    window.cambiarSubtabAsistencia('mapa');
    return;
  }
  if (panel === 'emergencias') {
    cambiarPanel('servicios');
    window.cambiarSubtabServicios('emergencias');
    return;
  }
  if (panel === 'menu') {
    cambiarPanel('servicios');
    window.cambiarSubtabServicios('menu');
    return;
  }
  if (panel === 'cultura') {
    cambiarPanel('servicios');
    window.cambiarSubtabServicios('cultura');
    return;
  }
  if (panel === 'invitados') {
    cambiarPanel('servicios');
    window.cambiarSubtabServicios('invitados');
    return;
  }

  panelActual = panel;
  document.querySelectorAll('.nav-item').forEach(x => x.classList.toggle('active', x.dataset.panel === panel));
  document.querySelectorAll('.panel').forEach(x => x.classList.toggle('active', x.id === 'panel-' + panel));
  let titles = {
    dashboard: 'Dashboard',
    reportes: 'Reporte Interactivo',
    asistencia: 'Control de Asistencia',
    servicios: 'Gestión & Servicios',
    detalle: 'Detalle de Empleado',
    opciones: 'Opciones adicionales',
    whatsapp: 'Notificaciones WhatsApp',
    desempeno: 'Evaluación de desempeño',
    permisos: 'Permisos y vacaciones',
    sugerencias: 'Comentarios, sugerencias e ideas',
    campo: 'Trabajo en campo por proyectos'
  };
  const titleText = titles[panel] || 'Supervisor';
  if ($('pageTitle')) $('pageTitle').textContent = titleText;
  if ($('breadcrumbCurrentItem')) $('breadcrumbCurrentItem').textContent = titleText;
  if ($('btnBreadcrumbBack')) {
    $('btnBreadcrumbBack').style.display = (panel === 'detalle') ? 'inline-flex' : 'none';
  }
  window.volverPanelAnterior = function () { volverAAsistencia(); };

  if (panel !== 'detalle') {
    if (panel === 'dashboard') {
      cargarDashboard();
    }
    else if (panel === 'reportes') {
      inicializarReporteInteractivo();
    }
    else if (panel === 'asistencia') {
      window.cambiarSubtabAsistencia(window.subtabAsistenciaActual || 'control');
    }
    else if (panel === 'servicios') {
      window.cambiarSubtabServicios(window.subtabServiciosActual || 'emergencias');
    }
    else if (panel === 'whatsapp') {
      if (typeof window.inicializarPanelWhatsApp === 'function') window.inicializarPanelWhatsApp();
    }
    else if (panel === 'desempeno') {
      cargarPanelDesempeno();
    }
    else if (panel === 'visitas') {
      cargarPanelVisitas();
    }
    else if (panel === 'citas') {
      cargarPanelCitas();
    }
    else if (panel === 'permisos') {
      cargarPanelPermisos();
    }
    else if (panel === 'sugerencias') {
      cargarPanelSugerencias();
    }
    else if (panel === 'campo') {
      cargarPanelCampo();
    }
    else if (panel === 'opciones') {
      if (window.actualizarKPIsOpciones) window.actualizarKPIsOpciones();
      if (window.poblarTablaRolesActuales) window.poblarTablaRolesActuales();
    }
  }
  if (typeof window.actualizarNotificacionesSupAdminInvitados === 'function') {
    window.actualizarNotificacionesSupAdminInvitados();
  }
}
window.cambiarPanel = cambiarPanel;

// Portal de soporte (soporte.html): solo el Admin Master ve el acceso (el puente además exige su token)
function mostrarSoporteSegunRol(rol) {
  if ($('navItemSoporte')) $('navItemSoporte').style.display = rol === 'ADMIN_MASTER' ? 'flex' : 'none';
  // Acceso a pestañas configurable (supervisor_accesos.js): se aplica después de los valores fijos de arriba
  if (typeof window.aplicarAccesosPestanas === 'function') window.aplicarAccesosPestanas(rol);
  if (typeof window.aplicarVisibilidadCampo === 'function') window.aplicarVisibilidadCampo();
}

// ============================================================
// SECCIÓN PLANIFICADOR DE MENÚ SEMANAL
// ============================================================
async function cargarMenuSemanal() {
  mostrarLoader(true);
  try {
    const res = await jsonpRequest({ accion: 'obtenerMenuSemanal' });
    mostrarLoader(false);
    if (res && !res.error) {
      renderFormMenuSemanal(res);
      cargarSugerenciasMenu();
    } else {
      mostrarToast(res.error || 'Error al cargar el menú', 'error');
    }
  } catch (e) {
    mostrarLoader(false);
    console.error(e);
    mostrarToast('Error de conexión', 'error');
  }
}

function renderFormMenuSemanal(menu) {
  const container = $('formMenuSemanalContainer');
  if (!container) return;

  const dias = [
    { key: 'lunes', label: 'Lunes' },
    { key: 'martes', label: 'Martes' },
    { key: 'miercoles', label: 'Miércoles' },
    { key: 'jueves', label: 'Jueves' },
    { key: 'viernes', label: 'Viernes' },
    { key: 'sabado', label: 'Sábado' },
    { key: 'domingo', label: 'Domingo' }
  ];

  container.innerHTML = dias.map(d => {
    const dMenu = menu[d.key] || { sopa: '', plato: '', jugo: '' };
    return `
          <div class="menu-dia-card" style="background:#f8fafc; border:1px solid var(--g200); border-radius:12px; padding:16px; display:flex; flex-direction:column; gap:12px; box-shadow: 0 1px 3px rgba(0,0,0,0.02);">
            <div style="font-size:14px; font-weight:800; color:var(--indigo); border-bottom:1.5px solid var(--indigo); padding-bottom:4px; display:flex; align-items:center; gap:6px;">
              <i class="fas fa-calendar-day"></i> ${d.label}
            </div>
            <div style="display:flex; flex-direction:column; gap:8px;">
              <div>
                <label style="font-size:11px; font-weight:700; color:#475569; display:block; margin-bottom:3px; text-transform:uppercase;">🍜 Sopa</label>
                <input type="text" class="form-control menu-input" list="datalist-sopas" data-dia="${d.key}" data-campo="sopa" value="${escapeHtml(dMenu.sopa || '')}" placeholder="Ej: Crema de verduras" style="font-size:12.5px; padding:6px 10px; border-radius:8px; border: 1.5px solid var(--g200); font-family: inherit;">
              </div>
              <div>
                <label style="font-size:11px; font-weight:700; color:#475569; display:block; margin-bottom:3px; text-transform:uppercase;">🥩 Plato Fuerte</label>
                <input type="text" class="form-control menu-input" list="datalist-platos" data-dia="${d.key}" data-campo="plato" value="${escapeHtml(dMenu.plato || '')}" placeholder="Ej: Lomo saltado" style="font-size:12.5px; padding:6px 10px; border-radius:8px; border: 1.5px solid var(--g200); font-family: inherit;">
              </div>
              <div>
                <label style="font-size:11px; font-weight:700; color:#475569; display:block; margin-bottom:3px; text-transform:uppercase;">🥤 Bebida</label>
                <input type="text" class="form-control menu-input" list="datalist-jugos" data-dia="${d.key}" data-campo="jugo" value="${escapeHtml(dMenu.jugo || '')}" placeholder="Ej: Jugo de naranja" style="font-size:12.5px; padding:6px 10px; border-radius:8px; border: 1.5px solid var(--g200); font-family: inherit;">
              </div>
            </div>
          </div>
        `;
  }).join('') + `
        <datalist id="datalist-sopas"></datalist>
        <datalist id="datalist-platos"></datalist>
        <datalist id="datalist-jugos"></datalist>
      `;
}

function calcularFechaDiaSemana(diaKey) {
  const ahora = new Date();
  const diasSemanaKeys = ['domingo', 'lunes', 'martes', 'miercoles', 'jueves', 'viernes', 'sabado'];
  const targetIdx = diasSemanaKeys.indexOf(diaKey);
  const hoyIdx = ahora.getDay();

  const diff = targetIdx - hoyIdx;
  const targetDate = new Date(ahora);
  targetDate.setDate(ahora.getDate() + diff);

  const y = targetDate.getFullYear();
  const m = String(targetDate.getMonth() + 1).padStart(2, '0');
  const d = String(targetDate.getDate()).padStart(2, '0');
  return `${d}/${m}/${y}`; // DD/MM/YYYY
}

async function cargarSugerenciasMenu() {
  try {
    const sugRes = await jsonpRequest({ accion: 'obtenerHistorialMenuSugerencias' });
    if (sugRes && !sugRes.error) {
      const dSopas = $('datalist-sopas');
      const dPlatos = $('datalist-platos');
      const dJugos = $('datalist-jugos');
      if (dSopas) dSopas.innerHTML = (sugRes.sopas || []).map(s => `<option value="${escapeHtml(s)}">`).join('');
      if (dPlatos) dPlatos.innerHTML = (sugRes.platos || []).map(p => `<option value="${escapeHtml(p)}">`).join('');
      if (dJugos) dJugos.innerHTML = (sugRes.jugos || []).map(j => `<option value="${escapeHtml(j)}">`).join('');
    }
  } catch (e) {
    console.warn("Error cargando sugerencias de menú:", e);
  }
}

window.guardarMenuSemanal = async function () {
  const inputs = document.querySelectorAll('.menu-input');
  if (!inputs || inputs.length === 0) {
    mostrarToast('El formulario de menú aún no se ha cargado. Por favor espera un momento.', 'warning');
    return;
  }

  const menu = {
    lunes: {}, martes: {}, miercoles: {}, jueves: {}, viernes: {}, sabado: {}, domingo: {}
  };

  let camposLlenos = 0;
  inputs.forEach(input => {
    const dia = input.dataset.dia;
    const campo = input.dataset.campo;
    const val = (input.value || '').trim();
    if (menu[dia]) {
      menu[dia][campo] = val;
    }
    if (val) camposLlenos++;
  });

  if (camposLlenos === 0) {
    const confirmarVacio = confirm('Todos los campos del menú están vacíos. ¿Deseas limpiar y guardar el menú en blanco?');
    if (!confirmarVacio) return;
  }

  mostrarLoader(true);
  try {
    // 1. Descargar el menú anterior antes de guardar para archivar
    try {
      const menuAnteriorRes = await jsonpRequest({ accion: 'obtenerMenuSemanal' });
      if (menuAnteriorRes && !menuAnteriorRes.error) {
        const registrosMenu = [];
        const diasKeys = ['lunes', 'martes', 'miercoles', 'jueves', 'viernes', 'sabado', 'domingo'];
        diasKeys.forEach(key => {
          const dMenu = menuAnteriorRes[key];
          if (dMenu && (dMenu.sopa || dMenu.plato || dMenu.jugo)) {
            registrosMenu.push({
              fecha: calcularFechaDiaSemana(key),
              dia: key.charAt(0).toUpperCase() + key.slice(1),
              sopa: dMenu.sopa || '',
              plato: dMenu.plato || '',
              jugo: dMenu.jugo || ''
            });
          }
        });

        // 2. Archivar en histórico
        if (registrosMenu.length > 0) {
          await jsonpRequest({
            accion: 'archivarMenuConsumido',
            registros: JSON.stringify(registrosMenu)
          });
        }
      }
    } catch (eArch) {
      console.warn("Aviso al archivar histórico de menú:", eArch);
    }

    // 3. Guardar el nuevo menú en Firestore
    const res = await jsonpRequest({
      accion: 'guardarMenuSemanal',
      menu: menu
    });

    mostrarLoader(false);
    if (res && res.ok) {
      mostrarToast('¡Menú semanal guardado y publicado correctamente!', 'success');
      cargarSugerenciasMenu(); // Recargar datalists
    } else {
      mostrarToast(res?.error || 'Error al guardar el menú', 'error');
    }
  } catch (e) {
    mostrarLoader(false);
    console.error(e);
    mostrarToast('Error de conexión al guardar el menú: ' + (e.message || e), 'error');
  }
};

// ============================================================
// MODAL ALMUERZO EXTRA
// ============================================================
function mostrarModalExtraLunch() {
  let modal = document.getElementById('extraLunchModal');
  modal.classList.remove('hidden');
  $('visitanteFecha').value = hoy;
  if ($('visitanteNombre')) $('visitanteNombre').value = '';
  if ($('visitanteEmpresa')) $('visitanteEmpresa').value = '';
  if ($('visitanteHoraServicio')) $('visitanteHoraServicio').value = '';
  if ($('visitanteObservaciones')) $('visitanteObservaciones').value = '';
  if ($('visitanteTipoServicio')) $('visitanteTipoServicio').value = 'ALMUERZO_EXTRA';
  if ($('visitanteCantidad')) $('visitanteCantidad').value = 1;
  $('visitanteCantidad').focus();
}

function cerrarModal() {
  document.getElementById('extraLunchModal').classList.add('hidden');
  ['visitanteObservaciones', 'visitanteNombre', 'visitanteEmpresa', 'visitanteHoraServicio'].forEach(id => {
    let el = $(id);
    if (el) el.value = '';
  });
  let cant = $('visitanteCantidad');
  if (cant) cant.value = 1;
}

async function guardarAlmuerzoExtra() {
  let fecha = $('visitanteFecha').value;
  let cantidad = $('visitanteCantidad').value;
  let tipo = $('visitanteTipoServicio')?.value || 'ALMUERZO_EXTRA';
  let nombre = $('visitanteNombre')?.value.trim() || 'Almuerzo Extra';
  let empresa = $('visitanteEmpresa')?.value.trim() || 'TCONTROL';
  let horaServicio = $('visitanteHoraServicio')?.value || '';
  let observaciones = $('visitanteObservaciones').value.trim();

  if (!fecha) { mostrarToast('Ingrese una fecha válida', 'error'); return; }
  if (!cantidad || cantidad < 1) { mostrarToast('Ingrese una cantidad válida', 'error'); return; }
  if (!nombre) { mostrarToast('Ingrese el nombre del invitado o motivo', 'warning'); return; }

  let supervisorName = "Supervisor";
  let supervisorId = "";
  try {
    let sessionData = JSON.parse(localStorage.getItem('SUPERVISOR_SESSION') || '{}');
    supervisorId = String(sessionData.id || "").trim();
    if (supervisorId === "1058") {
      supervisorName = "Admin Master";
    } else if (supervisorId) {
      let sup = empCache.find(x => String(x.id).trim() === supervisorId);
      if (sup) supervisorName = sup.nombre;
      else supervisorName = "Supervisor ID " + supervisorId;
    }
  } catch (e) { }

  let observacionesFinal = observaciones;
  if (supervisorId || supervisorName) {
    const supInfoStr = supervisorId ? `ID: ${supervisorId} - ${supervisorName}` : supervisorName;
    observacionesFinal = observacionesFinal ? `${observacionesFinal} (Creado por: ${supInfoStr})` : `(Creado por: ${supInfoStr})`;
  }

  mostrarLoader(true);
  try {
    let res = await jsonpRequest({
      accion: 'crearSolicitudInvitado',
      nombre: nombre,
      invitado: nombre,
      empresa: empresa,
      fecha: fecha,
      tipoSolicitud: tipo.includes('REFRIGERIO') ? 'REFRIGERIO' : 'ALMUERZO_EXTRA',
      subtipo: tipo,
      observaciones: observacionesFinal,
      cantidad: cantidad,
      horaServicio: horaServicio,
      supervisorId: supervisorId,
      supervisorName: supervisorName,
      creadoPor: 'SUPERVISOR'
    });
    mostrarLoader(false);
    if (res?.error) { mostrarToast(res.error, 'error'); return; }
    mostrarToast("Pedido registrado con éxito", "success");
    cerrarModal();
    cargarDatosCompletos(true, true, true).then(() => {
      if (panelActual === 'dashboard' && $('filtroCargoReporte')?.value === 'almuerzos extra') {
        filtrarReporteInteractivo();
      }
      if (panelActual === 'invitados' && typeof window.cargarPanelInvitados === 'function') {
        window.cargarPanelInvitados(true);
      }
    });
  } catch (e) {
    mostrarLoader(false);
    mostrarToast('Error: ' + e.message, 'error');
  }
}

async function completarRegistro(empleadoId, tipo, hora, fecha) {
  mostrarLoader(true);
  try {
    let fParts = (fecha || '').includes('-') ? fecha.split('-') : fecha.split('/').reverse();
    let y = fParts[0], mo = fParts[1], d = fParts[2];
    let hVal = hora && hora.length === 5 ? hora + ':00' : hora;
    let fullTs = `${String(d).padStart(2,'0')}/${String(mo).padStart(2,'0')}/${y} ${hVal}`;
    const res = await jsonpRequest({
      accion: 'actualizarRegistroGeneral',
      docId: `${empleadoId}_${tipo}_${fecha}_${hVal.replace(/:/g, '')}`,
      empleadoId: empleadoId,
      tipo: tipo,
      fecha: fecha,
      campo: 'timestamp',
      valor: fullTs
    });
    if (res.ok) {
      mostrarToast('Registro completado', 'success');
      limpiarCachesLocales();
      cargarDatosCompletos(true, true).then(() => {
        if (panelActual === 'detalle') mostrarDetalle(empleadoId);
        else if (panelActual === 'asistencia') cargarAsistencia();
      });
    } else {
      mostrarToast(res.error || 'Error', 'error');
    }
  } catch (e) {
    mostrarToast('Error de conexión', 'error');
  } finally {
    mostrarLoader(false);
  }
}

async function eliminarRegistroSupervisor(docId, empleadoId, fecha, tipo) {
  if (!tienePermisoAdmin()) { mostrarToast('Solo Administradores y Supervisores Admin pueden realizar esta acción.', 'error'); return; }
  if (!confirm('¿Estás seguro de eliminar este registro permanentemente?')) return;

  mostrarLoader(true);
  try {
    const res = await jsonpRequest({
      accion: 'eliminarRegistro',
      docId: docId,
      empleadoId: empleadoId,
      fecha: fecha,
      tipo: tipo
    }); if (res.ok) {
      mostrarToast('Registro eliminado', 'success');
      limpiarCachesLocales();
      cargarDatosCompletos(true, true).then(() => {
        if (panelActual === 'detalle') mostrarDetalle(empleadoId);
        else if (panelActual === 'asistencia') cargarAsistencia();
      });
    } else {
      mostrarToast(res.error || 'Error al eliminar', 'error');
    }
  } catch (e) {
    mostrarToast('Error de conexión', 'error');
  } finally {
    mostrarLoader(false);
  }
}



// ============================================================
// ARCHIVADO A GOOGLE SHEETS
// ============================================================
async function iniciarArchivadoFirebase() {
  if (window._archivandoEnProgreso) {
    console.warn("⚠️ Archivado ya en ejecución. Ignorando llamada duplicada.");
    return;
  }

  const isAdmin = (typeof esAdminMaster === 'function') ? esAdminMaster() : !!window.isMaster;
  if (!isAdmin) { mostrarToast('Solo el Administrador General (1058) puede realizar esta acción.', 'error'); return; }

  const btn = $('btnArchivar');
  window._archivandoEnProgreso = true;
  if (btn) {
    btn.disabled = true;
    btn.style.opacity = '0.6';
    btn.style.pointerEvents = 'none';
  }

  try {
    mostrarLoader(true);
    let infoDias = "No se pudo determinar el registro más antiguo.";
    let diasSugeridos = 60;

    try {
      // Buscar el registro más antiguo para informar al usuario
      const oldSnap = await db.collection('registros').orderBy('fecha', 'asc').limit(1).get();

      if (!oldSnap.empty) {
        const oldestDateStr = oldSnap.docs[0].data().fecha;
        let oldestDate;
        if (oldestDateStr.includes('/')) {
          const parts = oldestDateStr.split('/');
          oldestDate = new Date(parts[2], parts[1] - 1, parts[0]);
        } else {
          oldestDate = new Date(oldestDateStr);
        }

        if (!isNaN(oldestDate)) {
          const diffTime = Math.abs(new Date() - oldestDate);
          const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
          infoDias = `Tu registro más antiguo es del ${oldestDateStr} (hace ${diffDays} días).`;
          if (diffDays > 60) diasSugeridos = 60;
          else diasSugeridos = Math.max(1, diffDays - 10); // Sugerir dejar al menos 10 días
        }
      }
    } catch (e) {
      console.warn("No se pudo pre-cargar el análisis de BD:", e);
    }

    mostrarLoader(false);

    const diasArchivar = prompt(`📊 Análisis de Base de Datos:\n${infoDias}\n\n¿Registros más antiguos a cuántos días deseas archivar y borrar de Firebase?\n\n(Recomendado: ${diasSugeridos})`, diasSugeridos.toString());

    if (!diasArchivar || isNaN(diasArchivar)) return;

    const diasNum = parseInt(diasArchivar);
    if (!confirm(`¿Estás seguro de mover permanentemente los registros y solicitudes de invitados de hace más de ${diasNum} días a las hojas de cálculo REGISTROS y ALMUERZOS_EXTRA?\n\nEsto limpiará tu Firebase y mantendrá la base liviana y de alta velocidad. Esta acción es irreversible en Firebase.`)) return;

    mostrarLoader(true);

    // Fechas y horas siempre en hora de Ecuador (UTC−5, sin horario de verano), sin importar la zona
    // horaria del equipo donde está abierto el panel: el 8 y 9/10/2026 se archivó desde un equipo con
    // otra zona y las marcas de tiempo quedaron 7 h adelantadas (y "hoy" puede ser otro día).
    const enEcuador = dt => new Date(dt.getTime() - 5 * 3600 * 1000); // leer con getUTC*
    const limite = enEcuador(new Date());
    limite.setUTCDate(limite.getUTCDate() - diasNum);
    const y = limite.getUTCFullYear();
    const m = String(limite.getUTCMonth() + 1).padStart(2, '0');
    const d = String(limite.getUTCDate()).padStart(2, '0');
    const limiteStr = `${y}-${m}-${d}`;

    mostrarToast('Buscando registros y solicitudes en Firebase...', 'info');

    // 1. Obtener registros de asistencia de Firebase
    const snap = await db.collection('registros').get();

    // 2. Obtener solicitudes de catering/invitados de Firebase
    let snapInvitados = null;
    try {
      snapInvitados = await db.collection('solicitudes_invitados').get();
    } catch (eInv) {
      console.warn("Aviso consultando solicitudes_invitados para archivar:", eInv);
    }

    const registrosToArchive = [];
    const limitDateNormalized = new Date(y, Number(m) - 1, Number(d)).getTime();

    console.log("=== DIAGNÓSTICO DE ARCHIVADO ===");
    console.log("Fecha límite original (limite):", limite);
    console.log("Límite normalizado (limitDateNormalized):", limitDateNormalized, new Date(limitDateNormalized).toISOString());
    console.log("Total registros en Firebase:", snap.size);

    let countSinFecha = 0;
    let countParseFail = 0;
    let countMayorOIgual = 0;
    let countMenores = 0;

    snap.forEach(doc => {
      let data = doc.data();
      let docFecha = data.fecha;
      let parsedDate = null;

      if (!docFecha && data.timestamp) {
        let ts = data.timestamp;
        if (ts && typeof ts.toDate === 'function') parsedDate = ts.toDate();
        else if (ts && ts.seconds) parsedDate = new Date(ts.seconds * 1000);
        else parsedDate = new Date(ts);

        if (parsedDate && !isNaN(parsedDate.getTime())) {
          const y = parsedDate.getFullYear();
          const m = String(parsedDate.getMonth() + 1).padStart(2, '0');
          const d = String(parsedDate.getDate()).padStart(2, '0');
          docFecha = `${y}-${m}-${d}`;
        }
      }

      if (!docFecha) {
        countSinFecha++;
        return;
      }

      // Parsear y normalizar la fecha de forma robusta
      if (!parsedDate) {
        if (typeof docFecha.toDate === 'function') {
          // Es un Timestamp de Firebase
          parsedDate = docFecha.toDate();
        } else if (docFecha instanceof Date) {
          // Es un objeto Date
          parsedDate = docFecha;
        } else {
          // Es un string
          let docFechaStr = String(docFecha).trim();
          const matchDMY = docFechaStr.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})/);
          if (matchDMY) {
            const d = parseInt(matchDMY[1], 10);
            const m = parseInt(matchDMY[2], 10);
            const y = parseInt(matchDMY[3], 10);
            parsedDate = new Date(y, m - 1, d);
          } else {
            const matchYMD = docFechaStr.match(/^(\d{4})[/-](\d{1,2})[/-](\d{1,2})/);
            if (matchYMD) {
              const y = parseInt(matchYMD[1], 10);
              const m = parseInt(matchYMD[2], 10);
              const d = parseInt(matchYMD[3], 10);
              parsedDate = new Date(y, m - 1, d);
            } else {
              parsedDate = new Date(docFechaStr);
            }
          }
        }
      }

      if (!parsedDate || isNaN(parsedDate.getTime())) {
        countParseFail++;
        if (countParseFail <= 5) {
          console.warn(`[DIAGNOSTICO] Error al parsear fecha para doc ID ${doc.id}. Valor recibido:`, docFecha);
        }
        return;
      }

      const docDateNormalized = new Date(parsedDate.getFullYear(), parsedDate.getMonth(), parsedDate.getDate()).getTime();

      // Si el registro es anterior a la fecha límite (excluyendo hoy si diasNum = 0)
      if (docDateNormalized < limitDateNormalized) {
        countMenores++;
        // Formatear el timestamp de Firebase (seconds/nanoseconds) a fecha legible estándar (24h)
        let ts = data.timestamp;
        if (ts) {
          let dateObj;
          if (ts && typeof ts.toDate === 'function') dateObj = ts.toDate();
          else if (ts && ts.seconds) dateObj = new Date(ts.seconds * 1000);
          else dateObj = new Date(ts);

          if (dateObj && !isNaN(dateObj.getTime())) {
            const ec = enEcuador(dateObj); // la hoja interpreta este texto en hora de Ecuador
            const d = ec.getUTCDate();
            const m = ec.getUTCMonth() + 1;
            const y = ec.getUTCFullYear();
            const hh = String(ec.getUTCHours()).padStart(2, '0');
            const mm = String(ec.getUTCMinutes()).padStart(2, '0');
            const ss = String(ec.getUTCSeconds()).padStart(2, '0');
            ts = `${d}-${m}-${y} ${hh}:${mm}:${ss}`;
          } else {
            ts = String(ts);
          }
        }
        data.timestamp = ts || '';
        data.fecha = formatearFechaA_DMY(docFecha);

        registrosToArchive.push({ ...data, id: doc.id });
      } else {
        countMayorOIgual++;
        if (countMayorOIgual <= 5) {
          console.log(`[DIAGNOSTICO] Registro omitido (hoy o futuro). ID: ${doc.id}, Fecha original:`, docFecha, `-> parsedDate:`, parsedDate.toISOString(), `-> docDateNormalized:`, docDateNormalized);
        }
      }
    });

    // Procesar solicitudes de invitados para archivar en ALMUERZOS_EXTRA
    const almuerzosToArchive = [];
    if (snapInvitados && !snapInvitados.empty) {
      snapInvitados.forEach(doc => {
        const data = doc.data() || {};
        const docFecha = data.fecha;
        let parsedDate = null;
        if (docFecha) {
          const matchYMD = String(docFecha).trim().match(/^(\d{4})[/-](\d{1,2})[/-](\d{1,2})/);
          if (matchYMD) {
            parsedDate = new Date(parseInt(matchYMD[1], 10), parseInt(matchYMD[2], 10) - 1, parseInt(matchYMD[3], 10));
          } else {
            parsedDate = new Date(docFecha);
          }
        } else if (data.timestamp) {
          let ts = data.timestamp;
          if (ts && typeof ts.toDate === 'function') parsedDate = ts.toDate();
          else if (ts && ts.seconds) parsedDate = new Date(ts.seconds * 1000);
          else parsedDate = new Date(ts);
        }

        if (parsedDate && !isNaN(parsedDate.getTime())) {
          const docDateNormalized = new Date(parsedDate.getFullYear(), parsedDate.getMonth(), parsedDate.getDate()).getTime();
          if (docDateNormalized < limitDateNormalized) {
            const nomCompleto = (data.invitado || 'Invitado') + (data.empleadoNombre ? ` (Inv. de ${data.empleadoNombre})` : '');
            almuerzosToArchive.push({
              id: doc.id,
              fecha: formatearFechaA_DMY(docFecha || parsedDate),
              nombre: nomCompleto,
              empresa: data.empresa || '',
              tipo: data.subtipo || data.tipoSolicitud || 'ALMUERZO_EXTRA',
              cantidad: data.cantidad || 1,
              hora: data.hora || '',
              timestamp: data.horaServicio ? `[Hora req: ${data.horaServicio}]` : '',
              observaciones: data.observacionesCompletas || data.observaciones || '',
              supervisorId: data.empleadoId || ''
            });
          }
        }
      });
    }

    console.log("=== FIN DIAGNÓSTICO ===");
    console.log("- Sin campo 'fecha':", countSinFecha);
    console.log("- Fallas de parseo:", countParseFail);
    console.log("- Omitidos (hoy/futuro):", countMayorOIgual);
    console.log("- Asistencias para archivar:", countMenores);
    console.log("- Pedidos de catering para archivar:", almuerzosToArchive.length);

    if (registrosToArchive.length === 0 && almuerzosToArchive.length === 0) {
      mostrarLoader(false);
      mostrarToast('No hay registros ni solicitudes antiguas para archivar.', 'info');
      return;
    }

    const chunkSiz = 200;
    const totalRegistros = registrosToArchive.length;
    const totalLotes = Math.max(1, Math.ceil(totalRegistros / chunkSiz));

    for (let i = 0; i < Math.max(totalRegistros, 1); i += chunkSiz) {
      const chunk = registrosToArchive.slice(i, i + chunkSiz);
      const loteActual = Math.floor(i / chunkSiz) + 1;
      const esPrimerLote = (i === 0);
      const chunkAlmuerzos = esPrimerLote ? almuerzosToArchive : [];

      if (chunk.length === 0 && chunkAlmuerzos.length === 0) break;

      mostrarToast(`Archivando lote ${loteActual} de ${totalLotes} (${chunk.length} asistencias, ${chunkAlmuerzos.length} pedidos de catering)...`, 'info');

      // Enviar lote a Google Apps Script usando POST
      const idToken = await window.FirebaseBackend._idToken();   // el servidor solo archiva con sesión de supervisor
      if (!idToken) throw new Error('Tu sesión de seguridad no está activa. Recarga la página y confirma tu contraseña.');
      const respuesta = await fetch(API_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain' }, // Evitar preflight CORS estricto
        body: JSON.stringify({
          apiKey: 'TCONTROL_SECURE_2026_XYZ',
          idToken,
          accion: 'archivarRegistros',
          registros: chunk,
          almuerzosExtra: chunkAlmuerzos
        })
      });

      if (!respuesta.ok) {
        throw new Error(`Error de red HTTP ${respuesta.status} en lote ${loteActual}`);
      }

      const result = await respuesta.json();
      if (!result.ok) {
        throw new Error(result.error || `Error del servidor en lote ${loteActual}`);
      }

      // Si se guardaron bien, borrarlos de Firebase inmediatamente
      if (chunk.length > 0) {
        mostrarToast(`✅ Lote ${loteActual} guardado. Borrando asistencias de Firebase...`, 'info');
        let batch = db.batch();
        for (const reg of chunk) {
          batch.delete(db.collection('registros').doc(reg.id));
        }
        await batch.commit();
      }

      // Si se transfirieron almuerzos extra en este lote, borrarlos de Firebase
      if (chunkAlmuerzos.length > 0) {
        mostrarToast(`✅ Pedidos de catering guardados en ALMUERZOS_EXTRA. Borrando de Firebase...`, 'info');
        let batchInv = db.batch();
        let countBatch = 0;
        for (const alm of chunkAlmuerzos) {
          batchInv.delete(db.collection('solicitudes_invitados').doc(alm.id));
          countBatch++;
          if (countBatch >= 400) {
            await batchInv.commit();
            batchInv = db.batch();
            countBatch = 0;
          }
        }
        if (countBatch > 0) {
          await batchInv.commit();
        }
      }
    }

    mostrarLoader(false);
    mostrarToast(`Archivado exitoso: ${registrosToArchive.length} asistencias en REGISTROS y ${almuerzosToArchive.length} pedidos en ALMUERZOS_EXTRA.`, 'success');

    // La base histórica se pone al día enseguida (sync-historico atiende el pedido en segundos)
    if (window.FirebaseBackend && typeof window.FirebaseBackend.pedirSincronizacionHistorico === 'function') {
      window.FirebaseBackend.pedirSincronizacionHistorico('archivado').then(r => {
        if (!r || !r.ok) console.warn('No se pudo pedir la sincronización inmediata:', r && r.error);
      });
    }

    // Limpiar todas las cachés locales (incluyendo tcontrol_archivados_cache)
    // Esto evita que aparezca la ventana de "Justificar Asistencias"
    const keysToRemove = [];
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (key && key.startsWith('tcontrol_')) {
        keysToRemove.push(key);
      }
    }
    keysToRemove.forEach(k => localStorage.removeItem(k));

    await cargarDatosCompletos(true);
  } catch (err) {
    console.error("Error archivando:", err);
    mostrarToast(`Error en el proceso de archivado: ${err.message || err}`, 'error');
  } finally {
    window._archivandoEnProgreso = false;
    if (btn) {
      btn.disabled = false;
      btn.style.opacity = '1';
      btn.style.pointerEvents = 'auto';
    }
    mostrarLoader(false);
  }
}
window.iniciarArchivadoFirebase = iniciarArchivadoFirebase;

function mostrarModalManual(empleadoIdDefault = null, fechaDefault = null) {
  const modal = $('manualRegistroModal');
  if (!modal) return;
  const sel = $('manEmpleadoId');
  if (sel) {
    const lista = (typeof empCache !== 'undefined' && empCache && empCache.length) ? empCache : (window.empCache || []);
    sel.innerHTML = lista.map(e => `<option value="${e.id}">${escapeHtml(e.nombre)} (ID: ${e.id})</option>`).join('');
    if (empleadoIdDefault && typeof empleadoIdDefault !== 'object') {
      sel.value = String(empleadoIdDefault).trim();
    }
  }
  const hoyLocal = (typeof getLocalHoyStr === 'function') ? getLocalHoyStr(new Date()) : new Date().toISOString().slice(0, 10);
  if ($('manFecha')) $('manFecha').value = (typeof fechaDefault === 'string') ? fechaDefault : hoyLocal;
  
  const ahora = new Date();
  const hh = String(ahora.getHours()).padStart(2, '0');
  const mm = String(ahora.getMinutes()).padStart(2, '0');
  const ss = String(ahora.getSeconds()).padStart(2, '0');
  if ($('manHora')) $('manHora').value = `${hh}:${mm}:${ss}`;

  if ($('manTipo')) $('manTipo').value = 'ENTRADA';
  if ($('manModo')) $('manModo').value = 'EMPRESA';
  if ($('manAlmuerzo')) $('manAlmuerzo').value = '';
  if ($('manHorasExtra')) $('manHorasExtra').value = '';
  if ($('manObservacion')) $('manObservacion').value = '';

  modal.classList.remove('hidden');
}

function cerrarModalManual() {
  const modal = $('manualRegistroModal');
  if (modal) modal.classList.add('hidden');
}

window.mostrarModalManual = mostrarModalManual;
window.cerrarModalManual = cerrarModalManual;
window.guardarRegistroManual = guardarRegistroManual;

async function guardarRegistroManual() {
  let sessionData = {};
  try { sessionData = JSON.parse(localStorage.getItem('SUPERVISOR_SESSION') || '{}'); } catch (e) { }
  const rol = getSupervisorRole(sessionData);
  if (rol !== 'ADMIN_MASTER' && rol !== 'SUPERVISOR_ADMIN' && rol !== 'SUPERVISOR') {
    mostrarToast('Debe iniciar sesión como supervisor o administrador para crear registros.', 'error');
    return;
  }
  const supervisorName = sessionData.nombre || (rol === 'ADMIN_MASTER' ? 'Admin Master' : 'Supervisor');

  const eid = $('manEmpleadoId') ? $('manEmpleadoId').value : '';
  const fecha = $('manFecha') ? $('manFecha').value : '';
  const tipo = $('manTipo') ? $('manTipo').value : 'ENTRADA';
  const hora = $('manHora') ? $('manHora').value : '';
  const modo = $('manModo') ? $('manModo').value : 'EMPRESA';
  const almuerzo = $('manAlmuerzo') ? $('manAlmuerzo').value : '';
  const horasExtra = $('manHorasExtra') ? $('manHorasExtra').value : '';
  const observacion = $('manObservacion') ? $('manObservacion').value.trim() : '';

  if (!eid) { mostrarToast('Seleccione un colaborador', 'warning'); return; }
  if (!fecha || !hora) { mostrarToast('Complete fecha y hora de la marcación', 'warning'); return; }

  mostrarLoader(true);
  try {
    let fParts = (fecha || '').includes('-') ? fecha.split('-') : fecha.split('/').reverse();
    let y = fParts[0], mo = fParts[1], d = fParts[2];
    let hVal = hora && hora.length === 5 ? hora + ':00' : hora;
    let fullTs = `${String(d).padStart(2,'0')}/${String(mo).padStart(2,'0')}/${y} ${hVal}`;

    // Actualización optimista inmediata en memoria local
    const pool = (typeof empCache !== 'undefined' && empCache && empCache.length) ? empCache : (window.empCache || []);
    const emp = pool.find(x => String(x.id).trim() === String(eid).trim());
    if (emp) {
      if (!emp.registros) emp.registros = [];
      const nuevoRegLocal = {
        id: `${eid}_${tipo}_${fecha}_${hVal.replace(/:/g, '')}`,
        empleadoId: eid,
        nombre: emp.nombre,
        fecha: fecha,
        hora: hVal,
        tipo: tipo,
        modo: modo,
        almuerzo: almuerzo || 'NO',
        horasExtra: horasExtra || 'NO',
        observacion: observacion,
        dispositivo: 'MANUAL',
        autoriza: supervisorName,
        quien_justifica: supervisorName,
        timestamp: fullTs
      };
      emp.registros.push(nuevoRegLocal);
      const hoyLocal = (typeof getLocalHoyStr === 'function') ? getLocalHoyStr(new Date()) : new Date().toISOString().slice(0, 10);
      if (fecha === hoyLocal) {
        if (tipo === 'ENTRADA') emp.entradaHoy = true;
        if (tipo === 'SALIDA') emp.salidaHoy = true;
      }
    }

    let res = null;
    if (window.FirebaseBackend && typeof window.FirebaseBackend.guardarRegistro === 'function') {
      res = await window.FirebaseBackend.guardarRegistro({
        id: eid,
        empleadoId: eid,
        fecha: fecha,
        hora: hVal,
        tipo: tipo,
        modo: modo,
        almuerzo: almuerzo,
        horasExtra: horasExtra,
        observacion: observacion,
        dispositivo: 'MANUAL',
        autoriza: supervisorName,
        quien_justifica: supervisorName,
        esManual: true
      });
    } else if (typeof jsonpRequest === 'function') {
      res = await jsonpRequest({
        accion: 'guardarRegistro',
        id: eid,
        empleadoId: eid,
        fecha: fecha,
        hora: hVal,
        tipo: tipo,
        modo: modo,
        almuerzo: almuerzo,
        horasExtra: horasExtra,
        observacion: observacion,
        dispositivo: 'MANUAL',
        autoriza: supervisorName,
        quien_justifica: supervisorName
      });
    }

    if (res && (res.ok || !res.error)) {
      mostrarToast('✅ Registro manual guardado correctamente', 'success');
      cerrarModalManual();
      limpiarCachesLocales();

      // Refrescar vista actual inmediatamente
      if (panelActual === 'detalle') {
        mostrarDetalle(eid);
      } else if (panelActual === 'reportes') {
        if (typeof cargarReportes === 'function') cargarReportes();
        if (typeof filtrarTablaReportes === 'function') filtrarTablaReportes();
      } else {
        cargarAsistencia();
      }

      // Sincronizar en segundo plano datos frescos
      cargarDatosCompletos(true, true, true).then(() => {
        if (panelActual === 'detalle') mostrarDetalle(eid);
        else if (panelActual === 'reportes') {
          if (typeof cargarReportes === 'function') cargarReportes();
          if (typeof filtrarTablaReportes === 'function') filtrarTablaReportes();
        } else {
          cargarAsistencia();
        }
      }).catch(() => {});
    } else {
      mostrarToast(res?.error || 'Error al guardar el registro manual', 'error');
    }
  } catch (e) {
    console.error("Error al guardar registro manual:", e);
    mostrarToast('Error de conexión al guardar el registro', 'error');
  } finally {
    mostrarLoader(false);
  }
}

// Quita la huella o el rostro de otra persona (solo master y admin; lo valida el servidor). La persona entra con su contraseña y puede volver a activarla.
window.quitarHuellaEmpleado = async function (empleadoId, nombreEmpleado) {
  if (!empleadoId) return;
  if (!confirm(`👆 QUITAR HUELLA O ROSTRO\n\nColaborador: ${nombreEmpleado}\nID: ${empleadoId}\n\nSe quitará en todos sus celulares. Seguirá entrando con su contraseña y podrá activarla otra vez desde su perfil.\n\n¿Quitarla?`)) return;
  mostrarLoader(true);
  try {
    if (!window.Biometria) throw new Error('La biometría no está cargada. Recarga el panel.');
    const r = await window.Biometria.quitar(String(empleadoId));
    if (!r || !r.ok) mostrarToast((r && r.error) || 'No se pudo quitar la huella.', 'error');
    else if (!r.quitadas) mostrarToast('Esa persona no tenía huella activada.', 'info');
    else mostrarToast(`Se quitó la huella de ${r.quitadas} celular${r.quitadas === 1 ? '' : 'es'} de ${nombreEmpleado}.`, 'success');
  } catch (e) {
    mostrarToast('No se pudo quitar: ' + (e.message || e), 'error');
  } finally {
    mostrarLoader(false);
  }
};

window.resetearPasswordEmpleado = async function (empleadoId, nombreEmpleado) {
  if (!empleadoId) return;

  const mensaje = `🔑 RESETEAR CONTRASEÑA DE ACCESO\n\n` +
    `Empleado: ${nombreEmpleado}\n` +
    `ID / Cédula: ${empleadoId}\n\n` +
    `¿Deseas resetear la contraseña para que el colaborador pueda crear una nueva o vincular su teléfono de nuevo?`;

  if (!confirm(mensaje)) return;

  let nuevaClave = prompt(`(Opcional) Si deseas asignarle una contraseña manual a ${nombreEmpleado}, escríbela aquí:\n(Déjala vacía para que el empleado cree su propia clave al vincular)`);
  if (nuevaClave === null) return; // Cancelado por el usuario

  mostrarLoader(true);
  try {
    let passHash = '';
    if (nuevaClave.trim() !== '') {
      if (nuevaClave.trim().length < 4) {
        mostrarToast('La contraseña debe tener al menos 4 caracteres', 'warning');
        mostrarLoader(false);
        return;
      }
      if (typeof hashPassword === 'function') {
        passHash = await hashPassword(nuevaClave.trim());
      } else {
        passHash = nuevaClave.trim();
      }
    }

    let res = null;
    if (window.FirebaseBackend && window.USE_FIREBASE) {
      res = await window.FirebaseBackend.actualizarPerfilEmpleado({
        empleadoId: empleadoId,
        passwordHash: passHash,
        deviceToken: ''
      });
    } else {
      res = await jsonpRequest({
        accion: 'actualizarPerfilEmpleado',
        empleadoId: empleadoId,
        passwordHash: passHash,
        deviceToken: ''
      });
    }

    mostrarLoader(false);
    if (res && (res.ok || res.mensaje)) {
      const detalleMsg = passHash === ''
        ? `Se eliminó la contraseña de ${nombreEmpleado}. Ahora puede vincular su teléfono y crear una contraseña nueva.`
        : `Contraseña manual asignada correctamente a ${nombreEmpleado}.`;
      mostrarToast(`✅ ${detalleMsg}`, 'success');
      if (typeof mostrarDetalle === 'function') mostrarDetalle(empleadoId);
    } else {
      mostrarToast(res?.error || 'Error al resetear la contraseña', 'error');
    }
  } catch (e) {
    mostrarLoader(false);
    mostrarToast('Error de comunicación: ' + e.message, 'error');
  }
};

window.mostrarModalFuturos = function (preselectedEmpId = null, preselectedFecha = null) {
  const modal = $('eventoFuturoModal');
  const sel = $('futEmpleadoId');
  // Eventos futuros (vacaciones, etc.): el personal externo no entra; solo si se preselecciona uno concreto
  sel.innerHTML = empCache.filter(e => !window.esPersonalExterno(e) || String(e.id) === String(preselectedEmpId)).map(e => `<option value="${e.id}">${escapeHtml(e.nombre)} (${e.id})</option>`).join('');
  if (preselectedEmpId) {
    sel.value = preselectedEmpId;
  }
  // Reset tipo cards to VACACIONES
  $('futTipo').value = 'VACACIONES';
  document.querySelectorAll('.fut-tipo-card').forEach(c => {
    if (c.dataset.tipo === 'VACACIONES') {
      c.style.border = '2px solid #6366f1';
      c.style.background = '#ede9fe';
      c.classList.add('selected');
      c.querySelector('div:nth-child(2)').style.color = '#4f46e5';
    } else {
      c.style.border = '2px solid #e5e7eb';
      c.style.background = 'white';
      c.classList.remove('selected');
      c.querySelector('div:nth-child(2)').style.color = '#374151';
    }
  });
  const fechaDefecto = preselectedFecha || hoy;
  $('futFechaInicio').value = fechaDefecto;
  $('futFechaFin').value = fechaDefecto;
  $('futObservacion').value = '';
  actualizarResumenFuturo();
  modal.classList.remove('hidden');
}

window.seleccionarTipoEvento = function (card) {
  document.querySelectorAll('.fut-tipo-card').forEach(c => {
    c.style.border = '2px solid #e5e7eb';
    c.style.background = 'white';
    c.classList.remove('selected');
    const label = c.querySelector('div:nth-child(2)');
    if (label) label.style.color = '#374151';
    const sub = c.querySelector('div:nth-child(3)');
    if (sub) sub.style.color = '#9ca3af';
  });
  card.style.border = '2px solid #6366f1';
  card.style.background = '#ede9fe';
  card.classList.add('selected');
  const label = card.querySelector('div:nth-child(2)');
  if (label) label.style.color = '#4f46e5';
  const sub = card.querySelector('div:nth-child(3)');
  if (sub) sub.style.color = '#7c6fe5';
  $('futTipo').value = card.dataset.tipo;
  actualizarResumenFuturo();
}

window.actualizarResumenFuturo = function () {
  const fInicio = $('futFechaInicio').value;
  const fFin = $('futFechaFin').value;
  const resumen = $('futResumen');
  const resumenText = $('futResumenText');
  if (!fInicio || !fFin || fFin < fInicio) {
    resumen.style.display = 'none';
    return;
  }
  // Contar solo días laborales
  let labCount = 0, festCount = 0;
  let cur = new Date(fInicio + 'T12:00:00');
  const fin = new Date(fFin + 'T12:00:00');
  while (cur <= fin) {
    const yyyy = cur.getFullYear();
    const mm = String(cur.getMonth() + 1).padStart(2, '0');
    const dd = String(cur.getDate()).padStart(2, '0');
    const fStr = `${yyyy}-${mm}-${dd}`;
    const dow = cur.getDay();
    if (dow === 0 || dow === 6 || esFeriadoODomingo(fStr)) {
      festCount++;
    } else {
      labCount++;
    }
    cur.setDate(cur.getDate() + 1);
  }
  let msg = `<strong>${labCount}</strong> día(s) laborable(s) se registrarán`;
  if (festCount > 0) msg += ` · <span style="color:#7c3aed;">${festCount} fin(es) de semana/feriado(s) omitido(s)</span>`;
  if (labCount === 0) msg = `<span style="color:#dc2626;">⚠️ No hay días laborales en el rango seleccionado</span>`;
  resumenText.innerHTML = msg;
  resumen.style.display = 'flex';
}

window.cerrarModalFuturos = function () {
  $('eventoFuturoModal').classList.add('hidden');
}

window.guardarEventoFuturo = async function () {
  if (!tienePermisoAdmin()) {
    mostrarToast('Solo Administradores y Supervisores Admin pueden realizar esta acción.', 'error');
    return;
  }
  const eid = $('futEmpleadoId').value;
  const fInicio = $('futFechaInicio').value;
  const fFin = $('futFechaFin').value;
  const tipo = $('futTipo').value;
  if (bloquearPersonalPorDia(tipo)) return;
  const observacion = $('futObservacion').value.trim() || 'Registrado por supervisor';

  if (!eid) {
    mostrarToast('Seleccione un empleado', 'error');
    return;
  }
  if (!fInicio || !fFin) {
    mostrarToast('Seleccione fecha de inicio y fin', 'error');
    return;
  }
  if (fFin < fInicio) {
    mostrarToast('La fecha fin no puede ser menor a la fecha inicio', 'error');
    return;
  }

  // Generar SOLO fechas laborales en el rango (excluir sábados, domingos y feriados)
  const fechas = [];
  let current = new Date(fInicio + 'T12:00:00');
  const end = new Date(fFin + 'T12:00:00');
  while (current <= end) {
    const yyyy = current.getFullYear();
    const mm = String(current.getMonth() + 1).padStart(2, '0');
    const dd = String(current.getDate()).padStart(2, '0');
    const fStr = `${yyyy}-${mm}-${dd}`;
    const dow = current.getDay();
    // Solo días laborales (lunes-viernes, no feriados)
    if (dow !== 0 && dow !== 6 && !esFeriadoODomingo(fStr)) {
      fechas.push(fStr);
    }
    current.setDate(current.getDate() + 1);
  }

  if (fechas.length === 0) {
    mostrarToast('No hay días laborales en el rango seleccionado', 'error');
    return;
  }

  mostrarLoader(true);
  mostrarToast(`Registrando ${fechas.length} día(s) laborable(s)...`, 'info');

  try {
    let successCount = 0;
    let errorMsg = null;
    const emp = (empCache || []).find(x => String(x.id) === String(eid));

    for (const f of fechas) {
      const esFechaPasada = (f < hoy);
      const yaArchivado = Boolean((emp?.registros || []).some(r => r.fecha === f && (String(r.id || '').startsWith('arch_') || r.archivado)));

      let res = null;
      if (esFechaPasada || yaArchivado) {
        // ACTUALIZAR DIRECTAMENTE EN REGISTROS (SHEETS)
        if (window.FirebaseBackend && window.FirebaseBackend.actualizarRegistroGeneral) {
          res = await window.FirebaseBackend.actualizarRegistroGeneral({
            empleadoId: eid,
            tipo: tipo,
            fecha: f,
            campo: 'justificado',
            valor: 'SI',
            razon_justificac: observacion,
            razon_ausencia: observacion,
            quien_justifica: 'Supervisor',
            modo: 'EMPRESA'
          });
        } else {
          res = await jsonpRequest({
            accion: 'actualizarRegistroArchivado',
            empleadoId: eid,
            tipo: tipo,
            fecha: f,
            campo: 'justificado',
            valor: 'SI',
            razon_justificac: observacion,
            razon_ausencia: observacion,
            quien_justifica: 'Supervisor',
            modo: 'EMPRESA'
          });
        }
        if (window.FirebaseBackend && window.FirebaseBackend.eliminarRegistroFirestorePorFecha) {
          window.FirebaseBackend.eliminarRegistroFirestorePorFecha(eid, f).catch(() => {});
        }
      } else {
        const regParams = {
          accion: 'guardarRegistro',
          id: eid,
          empleadoId: eid,
          tipo: tipo,
          fecha: f,
          fecha_falta: f,
          hora: '00:00:00',
          modo: 'EMPRESA',
          almuerzo: '',
          horasExtra: 'NO',
          observacion: observacion,
          observaciones: observacion,
          razon_ausencia: observacion,
          razon_justificac: observacion,
          justificado: 'SI',
          quien_justifica: 'Supervisor'
        };

        if (window.FirebaseBackend && typeof window.FirebaseBackend.guardarRegistro === 'function') {
          res = await window.FirebaseBackend.guardarRegistro(regParams);
        } else {
          res = await jsonpRequest(regParams);
        }
      }

      if (res && res.ok) {
        successCount++;
        // Actualizar caché en memoria del empleado inmediatamente
        if (emp) {
          if (!emp.registros) emp.registros = [];
          emp.registros = emp.registros.filter(r => !(r.fecha === f && ['VACACIONES', 'PERMISO_PERSONAL', 'PERMISO_MEDICO', 'SALIDA_JUSTIFICADA', 'FALTA_JUSTIFICADA'].includes((r.tipo || '').toUpperCase())));
          emp.registros.push({
            id: `${eid}_${tipo}_${f}_000000`,
            empleadoId: eid,
            nombre: emp.nombre || '',
            fecha: f,
            hora: '00:00:00',
            tipo: tipo,
            almuerzo: '',
            modo: 'EMPRESA',
            horasExtra: 'NO',
            justificado: 'SI',
            razon_ausencia: observacion,
            razon_justificac: observacion,
            observaciones: observacion,
            timestamp: `${f} 00:00:00`
          });
        }
      } else {
        errorMsg = res?.error || 'Error al guardar';
      }
    }

    if (successCount === fechas.length) {
      mostrarToast(`✅ ${successCount} día(s) registrado(s) correctamente`, 'success');
      cerrarModalFuturos();
      limpiarCachesLocales();
      await cargarDatosCompletos(true, true);
      if (panelActual === 'detalle') {
        mostrarDetalle(eid, 0, null, null, fInicio);
      } else {
        cargarAsistencia();
        if (typeof renderizarMapaCalorAsistencia === 'function') renderizarMapaCalorAsistencia();
      }
    } else {
      mostrarToast(`Se registraron ${successCount}/${fechas.length} días. Error: ${errorMsg || 'desconocido'}`, 'error');
      if (successCount > 0) {
        cerrarModalFuturos();
        limpiarCachesLocales();
        await cargarDatosCompletos(true, true);
        if (panelActual === 'detalle') {
          mostrarDetalle(eid, 0, null, null, fInicio);
        } else {
          cargarAsistencia();
          if (typeof renderizarMapaCalorAsistencia === 'function') renderizarMapaCalorAsistencia();
        }
      }
    }
  } catch (e) {
    mostrarToast('Error de conexión al registrar eventos futuros: ' + e.message, 'error');
  } finally {
    mostrarLoader(false);
  }
}

// --- FUNCIONES DE EDICIÓN ADMIN ---
window.editarValorRegistro = async function (empleadoId, tipo, docId, campo, valorActual, fecha) {
  if (!tienePermisoAdmin()) { mostrarToast('Solo Administradores y Supervisores Admin pueden realizar esta acción.', 'error'); return; }

  let nuevoValor = null;
  let targetFecha = fecha || hoy;

  if (campo === 'hora') {
    nuevoValor = prompt(`Editar HORA (${tipo}) para el empleado ${empleadoId} [${targetFecha}]:`, valorActual);
    if (nuevoValor === null) return;
    const timeRegex = /^([0-1]?[0-9]|2[0-3]):[0-5][0-9](:[0-5][0-9])?$/;
    if (nuevoValor !== "" && !timeRegex.test(nuevoValor)) {
      mostrarToast('Formato de hora inválido. Use HH:MM o HH:MM:SS', 'error');
      return;
    }
    if (nuevoValor !== "" && nuevoValor.split(':').length === 2) {
      nuevoValor += ':00';
    }
  } else if (campo === 'modo') {
    if (valorActual === 'CAMPO') {
      nuevoValor = confirm(`¿Cambiar MODO a OFICINA? (Aceptar para OFICINA, Cancelar para mantener CAMPO)`) ? 'OFICINA' : 'CAMPO';
    } else {
      nuevoValor = confirm(`¿Cambiar MODO a CAMPO? (Aceptar para CAMPO, Cancelar para mantener OFICINA)`) ? 'CAMPO' : 'OFICINA';
    }
    if (nuevoValor === valorActual) return;
  } else if (campo === 'horasExtra') {
    if (valorActual === 'SI') {
      nuevoValor = confirm(`¿Quitar la autorización de HORAS EXTRAS?`) ? 'NO' : 'SI';
    } else {
      nuevoValor = confirm(`¿Autorizar HORAS EXTRAS?`) ? 'SI' : 'NO';
    }
    if (nuevoValor === valorActual) return;
  } else if (campo === 'timestamp') {
    let tsLegible = formatearTimestampCompleto(valorActual);
    nuevoValor = prompt(`Editar TIMESTAMP para ${tipo} (${targetFecha}):\nUse el formato: DD/MM/YYYY HH:MM:SS`, tsLegible);
    if (nuevoValor === null) return;
    const parsed = parsearTimestamp(nuevoValor);
    if (!parsed) {
      mostrarToast('Formato de timestamp inválido. Use el formato: DD/MM/YYYY HH:MM:SS', 'error');
      return;
    }
    nuevoValor = parsed.timestampFormatted;
  } else {
    nuevoValor = prompt(`Editar ${campo} para ${tipo} (${targetFecha}):`, valorActual);
    if (nuevoValor === null || nuevoValor === valorActual) return;
  }

  if (nuevoValor === null) return;

  let campoRequest = campo;
  let valorRequest = nuevoValor;
  let extraRequest = {};

  // Autorizar horas extra desde el panel deja constancia de quién: "SUPERVISOR: nombre".
  // Así vale para cualquier área (lo de los coordinadores en la pestaña Extras solo vale para TALLER).
  if (campo === 'horasExtra' && nuevoValor === 'SI') {
    let nombreSup = '';
    try { nombreSup = JSON.parse(localStorage.getItem('SUPERVISOR_SESSION') || '{}').nombre || ''; } catch (e) { }
    campoRequest = 'autoriza';
    valorRequest = 'SUPERVISOR: ' + (nombreSup || 'Panel');
    extraRequest = { horasExtra: 'SI' };
  }

  if (campo === 'hora') {
    let fParts = (targetFecha || '').includes('-') ? targetFecha.split('-') : targetFecha.split('/').reverse();
    let y = fParts[0], mo = fParts[1], d = fParts[2];
    let hVal = nuevoValor && nuevoValor.length === 5 ? nuevoValor + ':00' : nuevoValor;
    if (y && mo && d && hVal) {
      campoRequest = 'timestamp';
      valorRequest = `${String(d).padStart(2, '0')}/${String(mo).padStart(2, '0')}/${y} ${hVal}`;
    }
  }

  // Realizar actualización optimista en el cache local
  let emp = empCache.find(e => e.id === empleadoId);
  let originalRegistros = emp ? JSON.parse(JSON.stringify(emp.registros || [])) : null;
  let originalAlmuerzoHoy = emp ? emp.almuerzoHoy : null;
  let reg = null;

  if (emp) {
    if (!emp.registros) emp.registros = [];
    if (docId) {
      reg = emp.registros.find(r => r.id === docId);
    }
    if (!reg) {
      reg = emp.registros.find(r => r.fecha === targetFecha && r.tipo === tipo);
    }

    if (reg) {
      if (campo === 'timestamp') {
        const parsed = parsearTimestamp(nuevoValor);
        if (parsed) {
          reg.timestamp = parsed.timestampFormatted;
          reg.fecha = parsed.fecha;
          reg.hora = parsed.hora;
        }
      } else if (campo === 'hora') {
        reg.timestamp = valorRequest;
        reg.hora = nuevoValor && nuevoValor.length === 5 ? nuevoValor + ':00' : nuevoValor;
        if (typeof window.normalizarRegistroDesdeTimestamp === 'function') window.normalizarRegistroDesdeTimestamp(reg);
      } else {
        reg[campo] = nuevoValor;
        if (campoRequest === 'autoriza') reg.autoriza = valorRequest;
      }
    } else {
      let newReg = {
        id: docId || 'temp_' + Date.now(),
        empleadoId: empleadoId,
        nombre: emp.nombre,
        fecha: targetFecha,
        tipo: tipo,
        hora: campo === 'hora' ? (nuevoValor.length === 5 ? nuevoValor + ':00' : nuevoValor) : '00:00:00',
        almuerzo: campo === 'almuerzo' ? nuevoValor : 'NO',
        modo: campo === 'modo' ? nuevoValor : 'OFICINA',
        horasExtra: campo === 'horasExtra' ? nuevoValor : 'NO',
        observacion: campo === 'observacion' ? nuevoValor : '',
        timestamp: valorRequest || new Date().toISOString()
      };
      if (campo === 'timestamp') {
        const parsed = parsearTimestamp(nuevoValor);
        if (parsed) {
          newReg.timestamp = parsed.timestampFormatted;
          newReg.fecha = parsed.fecha;
          newReg.hora = parsed.hora;
        }
      } else if (campo === 'hora') {
        newReg.timestamp = valorRequest;
        if (typeof window.normalizarRegistroDesdeTimestamp === 'function') window.normalizarRegistroDesdeTimestamp(newReg);
      }
      emp.registros.push(newReg);
    }

    if (targetFecha === hoy && tipo === 'ENTRADA' && campo === 'almuerzo') {
      emp.almuerzoHoy = nuevoValor;
    }
  }

  // Redibujar la UI inmediatamente
  mostrarToast('Procesando edición...', 'info');
  if (panelActual === 'detalle') mostrarDetalle(empleadoId);
  else {
    cargarAsistencia();
    cargarDashboard();
  }
  if (typeof filtrarTablaReportes === 'function') filtrarTablaReportes();
  if (typeof filtrarReporteInteractivo === 'function') filtrarReporteInteractivo();

  // Enviar la petición en segundo plano
  const bgSync = $('bgSyncIndicator');
  if (bgSync) bgSync.classList.remove('hidden');
  try {
    const res = await jsonpRequest({
      accion: 'actualizarRegistroGeneral',
      docId: docId || '',
      empleadoId: empleadoId,
      tipo: tipo,
      fecha: targetFecha,
      campo: campoRequest,
      valor: valorRequest,
      ...extraRequest
    });
    if (res && res.ok) {
      mostrarToast('Registro actualizado', 'success');
      limpiarCachesLocales();
      await cargarDatosCompletos(true, true); // silent sync
    } else {
      mostrarToast(res?.error || 'Error al actualizar', 'error');
      // Revertir
      if (emp && originalRegistros) {
        emp.registros = originalRegistros;
        if (targetFecha === hoy) emp.almuerzoHoy = originalAlmuerzoHoy;
      }
      if (panelActual === 'detalle') mostrarDetalle(empleadoId);
      else {
        cargarAsistencia();
        cargarDashboard();
      }
    }
  } catch (e) {
    mostrarToast('Error de conexión al actualizar', 'error');
    // Revertir
    if (emp && originalRegistros) {
      emp.registros = originalRegistros;
      if (targetFecha === hoy) emp.almuerzoHoy = originalAlmuerzoHoy;
    }
    if (panelActual === 'detalle') mostrarDetalle(empleadoId);
    else {
      cargarAsistencia();
      cargarDashboard();
    }
  } finally {
    if (bgSync) bgSync.classList.add('hidden');
  }
}

async function editarMetaEmpleado(empleadoId, campo, valorActual) {
  const isAdmin = (typeof esAdminMaster === 'function') ? esAdminMaster() : !!window.isMaster;
  if (!isAdmin) { mostrarToast('Solo el Administrador General (1058) puede realizar esta acción.', 'error'); return; }
  let nuevo = prompt(`Editar ${campo} del empleado:`, valorActual);
  if (nuevo === null || nuevo === valorActual) return;

  mostrarLoader(true);
  try {
    const res = await jsonpRequest({
      accion: 'actualizarEmpleado',
      empleadoId: empleadoId,
      campo: campo,
      valor: nuevo
    });
    if (res.ok) {
      mostrarToast('Empleado actualizado', 'success');
      const finalId = (campo === 'id') ? nuevo : empleadoId;
      cargarDatosCompletos(false, true).then(() => {
        if (panelActual === 'detalle') mostrarDetalle(finalId);
      });
    } else {
      mostrarToast(res.error || 'Error', 'error');
    }
  } catch (e) {
    mostrarToast('Error de conexión', 'error');
  } finally {
    mostrarLoader(false);
  }
}



// ============================================================
// ============================================================
// MODAL DE JUSTIFICACIÓN
// ============================================================
window.mostrarModalJustificar = function (empId, nombre, fecha, tiempoStr, razon) {
  window.currentJustifyEmpId = empId;
  window.currentJustifyFecha = fecha;
  $('justNombre').textContent = nombre;
  $('justFecha').textContent = fecha;
  $('justTiempo').textContent = tiempoStr;
  $('justObservaciones').value = '';
  $('justTipoPermiso').selectedIndex = 0;
  $('justificarModal').classList.remove('hidden');
};

window.cerrarModalJustificar = function () {
  $('justificarModal').classList.add('hidden');
  window.currentJustifyEmpId = null;
  window.currentJustifyFecha = null;
};

window.guardarJustificacion = async function () {
  if (!window.currentJustifyEmpId || !window.currentJustifyFecha) return;

  const tipoPermisoSelect = $('justTipoPermiso');
  const tipoPermisoText = tipoPermisoSelect.options[tipoPermisoSelect.selectedIndex].text;
  const observaciones = $('justObservaciones').value.trim();
  const razonCompleta = tipoPermisoText + (observaciones ? " - " + observaciones : "");

  let supervisorName = "Supervisor";
  let sessionData = {};
  try { sessionData = JSON.parse(localStorage.getItem('SUPERVISOR_SESSION') || '{}'); } catch (e) { }
  if (sessionData.id) {
    if (String(sessionData.id) === "1058") {
      supervisorName = "Admin Master";
    } else {
      let sup = empCache.find(x => x.id === sessionData.id);
      if (sup) supervisorName = sup.nombre;
      else supervisorName = "Supervisor ID " + sessionData.id;
    }
  }

  // Optimistic update of local cache
  let empId = window.currentJustifyEmpId;
  let fecha = window.currentJustifyFecha;
  let emp = empCache.find(e => e.id === empId);

  // Save current state for backup
  let originalRegistros = emp ? JSON.parse(JSON.stringify(emp.registros || [])) : null;

  if (emp) {
    if (!emp.registros) emp.registros = [];
    let regs = emp.registros.filter(r => r.fecha === fecha);
    if (regs.length > 0) {
      regs.forEach(r => {
        r.justificado = 'SI';
        r.quien_justifica = supervisorName;
        r.razon_justificac = razonCompleta;
      });
    } else {
      emp.registros.push({
        id: 'temp_' + Date.now(),
        empleadoId: empId,
        nombre: emp.nombre,
        fecha: fecha,
        tipo: 'JUSTIFICACION',
        hora: '00:00:00',
        almuerzo: 'NO',
        modo: 'OFICINA',
        horasExtra: 'NO',
        justificado: 'SI',
        quien_justifica: supervisorName,
        razon_justificac: razonCompleta,
        timestamp: new Date().toISOString()
      });
    }
  }

  // Close modal immediately and show initial toast
  window.cerrarModalJustificar();
  mostrarToast('Día justificado (procesando...)', 'success');

  // Redraw UI immediately
  if (panelActual === 'detalle') mostrarDetalle(empId);
  else {
    cargarAsistencia();
    cargarDashboard();
  }
  if (typeof filtrarTablaReportes === 'function') filtrarTablaReportes();
  if (typeof filtrarReporteInteractivo === 'function') filtrarReporteInteractivo();

  // Perform network request in background
  try {
    const res = await seguirGuardado(jsonpRequest({
      accion: 'justificarDia',
      empleadoId: empId,
      fecha: fecha,
      razon: razonCompleta,
      supervisor: supervisorName
    }));

    if (res && res.ok) {
      mostrarToast('Día justificado correctamente', 'success');
      limpiarCachesLocales();
      // Silently sync cache in background
      await cargarDatosCompletos(true, true);
    } else {
      mostrarToast(res?.error || 'Error al guardar justificación', 'error');
      // Revert on error
      if (emp && originalRegistros) {
        emp.registros = originalRegistros;
      }
      if (panelActual === 'detalle') mostrarDetalle(empId);
      else {
        cargarAsistencia();
        cargarDashboard();
      }
    }
  } catch (e) {
    mostrarToast('Error de conexión al guardar justificación', 'error');
    // Revert on error
    if (emp && originalRegistros) {
      emp.registros = originalRegistros;
    }
    if (panelActual === 'detalle') mostrarDetalle(empId);
    else {
      cargarAsistencia();
      cargarDashboard();
    }
  }
};

// ============================================================
// CARGA DE DATOS
// ============================================================
// ========== GUARDADOS CON CONFIRMACIÓN ==========
// Cada guardado del panel se cuenta hasta que el servidor responde: el chip muestra "Guardando…",
// la sincronización automática espera (antes el cambio desaparecía y reaparecía) y el navegador avisa
// si se intenta cerrar la página. Un fallo ya no queda solo en la consola: aviso rojo con Reintentar.
let _guardadosEnCurso = 0;
let _recargaTrasGuardados = false;

// Fallos de conexión (túnel del histórico reiniciándose, Sheets sin responder): el texto técnico
// ("Timeout en la conexión con Sheets") confundía; se explica qué pasó y qué hacer.
const _esFallaConexion = f => /timeout|tiempo de espera|failed to fetch|networkerror|load failed|abort|postgrest http 5\d\d|conexi[oó]n/i.test(String(f || ''));
const MSG_SIN_SERVIDOR = 'El servidor no respondió (puede estar reiniciándose). Espera un minuto y pulsa Reintentar.';

function _fallaRespuesta(res) {
  return res && (res.error || res.ok === false) ? String(res.error || res.mensaje || 'el servidor no lo aceptó') : null;
}

async function seguirGuardado(promesa) {
  _guardadosEnCurso++;
  indicadorSincronizacion(estaActualizando);
  try {
    return await promesa;
  } finally {
    _guardadosEnCurso--;
    indicadorSincronizacion(estaActualizando);
    if (!_guardadosEnCurso && _recargaTrasGuardados) {
      _recargaTrasGuardados = false;
      cargarDatosCompletos(true, true);
    }
  }
}

function avisoGuardadoFallido(titulo, detalle, reintentar) {
  const cont = $('toast-container');
  if (!cont) return;
  const el = document.createElement('div');
  el.className = 'toast-msg error toast-accion';
  el.innerHTML = `<div><i class="fas fa-triangle-exclamation"></i> ${escapeHtml(titulo)}</div>
    ${detalle ? `<div class="toast-detalle">${escapeHtml(detalle)}</div>` : ''}
    <div class="toast-botones">${reintentar ? '<button type="button" data-a="r"><i class="fas fa-rotate-right"></i> Reintentar</button>' : ''}<button type="button" data-a="c">Cerrar</button></div>`;
  el.addEventListener('click', ev => {
    const b = ev.target.closest('button');
    if (!b) return;
    el.remove();
    if (b.dataset.a === 'r') reintentar();
  });
  cont.appendChild(el);
}

// Ejecuta en paralelo las partes de un guardado ([nombre, () => promesa]) y confirma solo si todas
// respondieron bien. Si alguna falla: aviso con las partes que no se guardaron y Reintentar (solo esas).
async function ejecutarGuardado(titulo, tareas, alFallar, textoExito) {
  const resultados = await Promise.all(tareas.map(([nombre, run]) =>
    seguirGuardado(Promise.resolve().then(run))
      .then(res => ({ nombre, falla: _fallaRespuesta(res) }), err => ({ nombre, falla: (err && err.message) || String(err) }))));
  const fallidas = tareas.filter((t, i) => resultados[i].falla);
  if (!fallidas.length) {
    mostrarToast(textoExito || `✅ ${titulo}: guardado`, 'success');
    return true;
  }
  const malas = resultados.filter(r => r.falla);
  const detalle = malas.every(r => _esFallaConexion(r.falla))
    ? `${malas.map(r => r.nombre).join(', ')}. ${MSG_SIN_SERVIDOR}`
    : malas.map(r => `${r.nombre}: ${_esFallaConexion(r.falla) ? 'el servidor no respondió' : r.falla}`).join(' · ');
  avisoGuardadoFallido(`${titulo}: NO se guardó`, detalle,
    () => { mostrarToast(`Reintentando: ${titulo}…`, 'info'); ejecutarGuardado(titulo, fallidas, alFallar, textoExito); });
  if (alFallar) alFallar();
  return false;
}

window.addEventListener('beforeunload', ev => {
  if (_guardadosEnCurso > 0) {
    ev.preventDefault();
    ev.returnValue = '';
  }
});

// Barra superior y chip "En vivo" mientras el panel trae datos: así nunca parece congelado
function indicadorSincronizacion(activo, texto) {
  const historico = !!window._sincronizandoHistorico;
  const guardando = _guardadosEnCurso > 0;
  document.body.classList.toggle('sincronizando-panel', !!activo || historico || guardando);
  const chip = $('btnRefresh');
  const txt = chip ? chip.querySelector('.live-txt') : null;
  const icono = $('bgSyncIndicator');
  if (txt) txt.textContent = guardando ? `Guardando${_guardadosEnCurso > 1 ? ' ' + _guardadosEnCurso : ''}…`
    : activo ? (texto || 'Actualizando…') : (historico ? 'Histórico…' : 'En vivo');
  if (icono) icono.classList.toggle('hidden', !activo && !historico && !guardando);
  if (chip) chip.title = guardando ? 'Hay cambios guardándose: no cierres la página hasta que termine'
    : activo ? (texto || 'Actualizando datos…')
    : historico ? 'Actualizando el histórico en segundo plano (puede tardar 1-2 min); el panel se redibuja al terminar'
      : 'Datos en vivo · última sincronización. Clic para actualizar todo ahora';
}

window.addEventListener('progresoCargaPanel', ev => {
  const { fase, texto } = (ev && ev.detail) || {};
  if (fase === 'historico_inicio' || fase === 'historico_fin') {
    indicadorSincronizacion(estaActualizando);
    return;
  }
  if (fase === 'historico_progreso' && !estaActualizando) {
    if (_guardadosEnCurso > 0) return;
    // Descarga en segundo plano: el chip muestra cuánto lleva
    const txt = document.querySelector('#btnRefresh .live-txt');
    const n = (texto.match(/[\d.]+(?= registros)/) || [''])[0];
    if (txt && n) txt.textContent = `Histórico ${n}…`;
    return;
  }
  if (!estaActualizando || !texto) return;
  indicadorSincronizacion(true, texto);
  const sub = $('loaderSubtext');
  if (window._loaderDeDatos && sub) {
    sub.textContent = texto;
    sub.style.display = 'block';
  }
});

// Una recarga pedida mientras otra está en curso no se descarta (antes se perdía y el panel mostraba
// datos viejos hasta el siguiente refresco): se repite una vez al terminar, con las opciones más fuertes.
let _recargaPendiente = null;
async function cargarDatosCompletos(force = false, silencioso = false, forceSheets = false) {
  // Con guardados en curso, una recarga silenciosa traería datos sin el cambio: se hace al terminar
  if (silencioso && _guardadosEnCurso > 0) {
    _recargaTrasGuardados = true;
    return;
  }
  if (estaActualizando) {
    const p = _recargaPendiente || (_recargaPendiente = { force: false, forceSheets: false, esperas: [] });
    p.force = p.force || force;
    p.forceSheets = p.forceSheets || forceSheets;
    return new Promise(resolve => p.esperas.push(resolve));
  }
  indicadorSincronizacion(true, 'Actualizando…');
  try {
    await _cargarDatosCompletos(force, silencioso, forceSheets);
  } finally {
    estaActualizando = false;
    if (Array.isArray(empCache) && empCache.length) document.body.classList.remove('cargando-datos');
    indicadorSincronizacion(false);
    const p = _recargaPendiente;
    _recargaPendiente = null;
    if (p) cargarDatosCompletos(p.force, true, p.forceSheets).finally(() => p.esperas.forEach(r => r()));
  }
}

async function _cargarDatosCompletos(force = false, silencioso = false, forceSheets = false) {
  estaActualizando = true;

  // Si ya disponemos de datos en memoria, sincronizar siempre de forma no bloqueante (en segundo plano)
  const tieneDatosPrevios = Array.isArray(empCache) && empCache.length > 0;
  const usarLoaderPantallaCompleta = !silencioso && !tieneDatosPrevios;

  if (usarLoaderPantallaCompleta) {
    mostrarLoader(true, 'Cargando el panel…', 'Conectando…');
    window._loaderDeDatos = true;
  } else {
    const bgSync = $('bgSyncIndicator');
    if (bgSync) bgSync.classList.remove('hidden');
  }
  try {
    const res = await jsonpRequest({
      accion: 'obtenerDatosSupervisor',
      force: force,
      forceSheets: forceSheets
    });
    if (usarLoaderPantallaCompleta) mostrarLoader(false);
    estaActualizando = false;

    const bgSync = $('bgSyncIndicator');
    if (bgSync) bgSync.classList.add('hidden');

    if (!res || res.error) {
      if (!silencioso && !tieneDatosPrevios) mostrarToast(res?.error || 'Error al cargar datos', 'error');
      return;
    }
    // Sin conexión, Firestore responde vacío desde su caché: no dejar el panel en 0, avisar y reintentar
    if (!(res.empleados || []).length) {
      if (!tieneDatosPrevios) mostrarToast('No se pudo conectar con la base de datos. Reintentando en 15 s…', 'error');
      clearTimeout(window._reintentoCargaPanel);
      window._reintentoCargaPanel = setTimeout(() => cargarDatosCompletos(false, true), 15000);
      return;
    }
    empCache = (res.empleados || []).sort((a, b) => (a.nombre || '').localeCompare(b.nombre || '', 'es', { sensitivity: 'base' }));
    if (window.ReglasJornada) window.ReglasJornada.registrarHorarios(empCache);   // horarios especiales por persona
    actualizarSelectorGrupo();
    empCache.forEach(emp => {
      if (emp.registros && emp.registros.length) {
        emp.registros.forEach(r => {
          if (typeof window.normalizarRegistroDesdeTimestamp === 'function') window.normalizarRegistroDesdeTimestamp(r);
          if (r.fecha) r.fecha = normalizarFechaStr(r.fecha) || r.fecha;
        });
      }
    });

    let eliminadosList = res.empleadosEliminados || [];
    eliminadosList.forEach(emp => {
      if (emp.registros && emp.registros.length) {
        emp.registros.forEach(r => {
          if (typeof window.normalizarRegistroDesdeTimestamp === 'function') window.normalizarRegistroDesdeTimestamp(r);
          if (r.fecha) r.fecha = normalizarFechaStr(r.fecha) || r.fecha;
        });
      }
    });
    const activeIds = new Set(empCache.map(e => String(e.id).trim()));
    const elimIds = new Set(eliminadosList.map(e => String(e.id).trim()));

    if (res.registros && res.registros.length) {
      const elimMap = {};
      res.registros.forEach(r => {
        if (typeof window.normalizarRegistroDesdeTimestamp === 'function') window.normalizarRegistroDesdeTimestamp(r);
        const rId = String(r.empleadoId || r.id_empleado || (r.id && !String(r.id).includes('_') ? r.id : '')).trim();
        if (rId && !activeIds.has(rId) && !elimIds.has(rId)) {
          if (!elimMap[rId]) {
            elimMap[rId] = {
              id: rId,
              nombre: r.nombre || `Colaborador (${rId})`,
              area: 'Eliminado',
              cargo: 'Eliminado',
              esEliminado: true,
              activo: false,
              registros: []
            };
          }
          elimMap[rId].registros.push(r);
        }
      });
      eliminadosList = eliminadosList.concat(Object.values(elimMap));
    }
    window.empEliminadosCache = eliminadosList.sort((a, b) => (a.nombre || '').localeCompare(b.nombre || '', 'es', { sensitivity: 'base' }));
    window.almuerzosExtra = res.almuerzosExtra || [];
    window.solicitudesInvitados = res.solicitudesInvitados || [];
    if (typeof window.filtrarTablaInvitados === 'function' && panelActual === 'invitados') {
      window.filtrarTablaInvitados();
    }
    window.emergencia = res.emergencia || { activa: false, nombre: '' };
    periodos = generarPeriodos();

    const sessionStr = localStorage.getItem('SUPERVISOR_SESSION');
    if (sessionStr) {
      try {
        const session = JSON.parse(sessionStr);
        const id = session.id;
        const sup = empCache.find(x => String(x.id).trim() === String(id).trim());
        const rol = getSupervisorRole(session, sup);

        if (rol === 'EMPLEADO') {
          console.warn("⚠️ Intento de acceso no autorizado detectado. Cerrando sesión...");
          localStorage.removeItem('SUPERVISOR_SESSION');
          location.reload();
          return;
        }

        // Set global permissions
        window.isMaster = (rol === 'ADMIN_MASTER');
        window.isSupervisorAdmin = (rol === 'SUPERVISOR_ADMIN');

        if ($('navItemReportes')) $('navItemReportes').style.display = (rol === 'ADMIN_MASTER' || rol === 'SUPERVISOR_ADMIN') ? 'flex' : 'none';
        if ($('navItemOpciones')) $('navItemOpciones').style.display = (rol === 'ADMIN_MASTER') ? 'flex' : 'none';
        mostrarNavCitas();
        if ($('navItemSimulador')) $('navItemSimulador').style.display = (rol === 'ADMIN_MASTER') ? 'flex' : 'none';
        if ($('waAvanzado')) $('waAvanzado').style.display = (rol === 'ADMIN_MASTER') ? 'block' : 'none';
        if ($('navItemWhatsApp')) $('navItemWhatsApp').style.display = (rol === 'ADMIN_MASTER' || rol === 'SUPERVISOR_ADMIN') ? 'flex' : 'none';
        mostrarSoporteSegunRol(rol);

        mostrarInformacionSupervisor(session);
      } catch (e) { }
    }

    let periodoSelect = $('periodoMensual');
    let periodoSelectDash = $('periodoMensualDash');
    let tardanzaSelect = $('periodoTardanzas');
    let kpiDetallePeriodo = $('kpiDetallePeriodo');
    // Cada actualización de fondo vuelve a armar las listas de períodos: si no se conserva lo elegido, el selector salta
    // solo al período actual (2026-12-02). Se restaura por el texto del período, que no cambia si aparece uno nuevo.
    const repoblarPeriodos = sel => {
      if (!sel) return;
      const previo = sel.selectedIndex >= 0 ? sel.options[sel.selectedIndex].text : '';
      sel.innerHTML = periodos.map((p, i) => `<option value="${i}">${p.label}</option>`).join('');
      const i = previo ? [...sel.options].findIndex(o => o.text === previo) : -1;
      if (i > 0) sel.selectedIndex = i;
    };
    [periodoSelect, periodoSelectDash, tardanzaSelect, kpiDetallePeriodo].forEach(repoblarPeriodos);

    $('lastUpdate').textContent = new Date().toLocaleTimeString('es', { hour: '2-digit', minute: '2-digit' });
    cargarPanelActual();
    if (typeof window.actualizarNotificacionesSupAdminInvitados === 'function') {
      window.actualizarNotificacionesSupAdminInvitados();
    }
  } catch (e) {
    if (!silencioso) {
      mostrarLoader(false);
      mostrarToast('Error de conexión: ' + e.message, 'error');
    }
    const bgSync = $('bgSyncIndicator');
    if (bgSync) bgSync.classList.add('hidden');
    const detContent = $('detalleContent');
    if (detContent) {
      detContent.style.opacity = '1';
      detContent.style.pointerEvents = 'auto';
    }
    estaActualizando = false;
  }
}

function cargarPanelActual() {
  if (panelActual === 'dashboard') {
    cargarDashboard();
  }
  else if (panelActual === 'reportes') {
    inicializarReporteInteractivo();
  }
  else if (panelActual === 'asistencia') {
    if (window.subtabAsistenciaActual === 'directorio') {
      cargarDirectorio();
    } else if (window.subtabAsistenciaActual === 'mapa') {
      if (typeof window.inicializarMapaAsistencia === 'function') window.inicializarMapaAsistencia();
    } else {
      cargarAsistencia();
    }
  }
  else if (panelActual === 'servicios') {
    if (window.subtabServiciosActual === 'menu') {
      cargarMenuSemanal();
    } else if (window.subtabServiciosActual === 'cultura') {
      if (typeof window.cargarBancoPreguntasCultura === 'function') window.cargarBancoPreguntasCultura();
    } else if (window.subtabServiciosActual === 'invitados') {
      if (typeof window.cargarPanelInvitados === 'function') window.cargarPanelInvitados();
    } else {
      cargarEmergenciasSupervisor(true);
    }
  }
  else if (panelActual === 'whatsapp') {
    if (typeof window.inicializarPanelWhatsApp === 'function') window.inicializarPanelWhatsApp();
  }
  else if (panelActual === 'desempeno') {
    cargarPanelDesempeno();   // al cambiar Empresa / Servicios externos se vuelve a leer la lista del grupo
  }
  else if (panelActual === 'detalle' && window.idDetalleActual) {
    mostrarDetalle(window.idDetalleActual, window.indexPeriodoDetalleActual || 0, window.customInicioDetalleActual, window.customFinDetalleActual);
  }
  else if (panelActual === 'opciones') {
    if (window.actualizarKPIsOpciones) window.actualizarKPIsOpciones();
    if (window.poblarTablaRolesActuales) window.poblarTablaRolesActuales();
    if (window.renderGestionDesvinculacion && $('contModoDesvincular') && $('contModoDesvincular').style.display !== 'none') {
      window.renderGestionDesvinculacion();
    }
  }
}

// ============================================================
// GESTIÓN DE SESIÓN SUPERVISOR
// (getSupervisorRole, esAdminMaster y tienePermisoAdmin están definidos al inicio del archivo)
// ============================================================
async function intentarLoginSupervisor() {
  const user = $('supUser').value.trim();
  const pin = $('supPin').value.trim();

  if (!user) {
    mostrarError('Ingrese su usuario');
    return;
  }
  if (!pin) {
    mostrarError('Ingrese su contraseña');
    return;
  }

  mostrarLoader(true);
  $('login-error').classList.add('hidden');

  try {
    const deviceToken = generarDeviceToken();
    const passHash = typeof hashPassword === 'function' ? await hashPassword(pin) : pin;

    // 1. Probar validación con Hash Criptográfico
    let res = await jsonpRequest({ accion: 'verificarPIN', empleadoId: user, pin: passHash, deviceToken: deviceToken });

    // 2. Fallback de compatibilidad si el usuario aún tiene contraseña en texto plano en la BD
    if ((!res || !res.valido) && (!res?.error || res?.error === "Contraseña incorrecta")) {
      const resPlain = await jsonpRequest({ accion: 'verificarPIN', empleadoId: user, pin: pin, deviceToken: deviceToken });
      if (resPlain && resPlain.valido) {
        res = resPlain;
      }
    }

    if (res && res.error) {
      mostrarError(res.error);
    } else if (res && res.valido) {
      const rol = getSupervisorRole(res.empleado);
      if (res.empleado.esSupervisor || rol !== 'EMPLEADO') {
        // Seguridad etapa 1: sesión de Firebase Auth en segundo plano (si falla, el panel funciona igual)
        if (window.SesionFirebase) window.SesionFirebase.abrir(res.empleado.id, passHash);
        const sessionData = {
          id: res.empleado.id,
          nombre: res.empleado.nombre || '',
          foto_url: res.empleado.foto_url || '',
          cargo: res.empleado.cargo || '',
          supervisor: res.empleado.supervisor || '',
          rol: rol,
          token: deviceToken,
          timestamp: new Date().getTime()
        };
        localStorage.setItem('SUPERVISOR_SESSION', JSON.stringify(sessionData));

        // Estado global de permisos
        window.isMaster = (rol === 'ADMIN_MASTER');
        window.isSupervisorAdmin = (rol === 'SUPERVISOR_ADMIN');

        if ($('navItemReportes')) $('navItemReportes').style.display = (rol === 'ADMIN_MASTER' || rol === 'SUPERVISOR_ADMIN') ? 'flex' : 'none';
        if ($('navItemOpciones')) $('navItemOpciones').style.display = (rol === 'ADMIN_MASTER') ? 'flex' : 'none';
        mostrarNavCitas();
        if ($('navItemSimulador')) $('navItemSimulador').style.display = (rol === 'ADMIN_MASTER') ? 'flex' : 'none';
        if ($('waAvanzado')) $('waAvanzado').style.display = (rol === 'ADMIN_MASTER') ? 'block' : 'none';
        if ($('navItemWhatsApp')) $('navItemWhatsApp').style.display = (rol === 'ADMIN_MASTER' || rol === 'SUPERVISOR_ADMIN') ? 'flex' : 'none';
        mostrarSoporteSegunRol(rol);

        mostrarInformacionSupervisor(sessionData);
        $('login-supervisor').classList.add('hidden');
        document.body.classList.add('cargando-datos');
        cargarDatosCompletos();
      } else {
        mostrarError('El usuario no tiene rango de Supervisor.');
      }
    } else {
      mostrarError('Contraseña incorrecta.');
    }
  } catch (e) {
    mostrarError('Error de conexión');
  } finally {
    window.mostrarLoader(false);
  }
}

function mostrarError(msg) {
  const el = $('login-error');
  el.textContent = msg;
  el.classList.remove('hidden');
}

function generarDeviceToken() {
  let token = localStorage.getItem('DEVICE_TOKEN_SUPERVISOR');
  if (!token) {
    token = 'SUP_' + Math.random().toString(36).substr(2, 9).toUpperCase();
    localStorage.setItem('DEVICE_TOKEN_SUPERVISOR', token);
  }
  return token;
}

function cerrarSesionSupervisor() {
  if (confirm("¿Estás seguro de que deseas cerrar sesión del panel de supervisión?")) {
    localStorage.removeItem('SUPERVISOR_SESSION');
    if (window.EvaluacionDesempeno) window.EvaluacionDesempeno.cerrarSesion();
    if (window.SesionFirebase) window.SesionFirebase.cerrar().finally(() => location.reload());
    else location.reload();
  }
}
window.cerrarSesionSupervisor = cerrarSesionSupervisor;

// Evaluación de desempeño (JS/evaluacion_desempeno.js): resultados (RR.HH.), mi equipo y asignaciones
function cargarPanelDesempeno() {
  const cont = $('evPanelDesempeno');
  if (!cont) return;
  if (cont.dataset.montado === '1') {
    if (cont._evPanel) cont._evPanel.refrescar();
    return;
  }
  if (!window.EvaluacionDesempeno) {
    cont.innerHTML = '<div style="padding:30px; text-align:center; color:var(--g500);">No se pudo cargar el módulo de evaluación. Recarga la página.</div>';
    return;
  }
  let ses = {};
  try { ses = JSON.parse(localStorage.getItem('SUPERVISOR_SESSION') || '{}'); } catch (e) { }
  const yo = (empCache || []).find(e => String(e.id) === String(ses.id)) || {};
  cont.dataset.montado = '1';
  window.EvaluacionDesempeno.montarPanel(cont, {
    empleado: { id: String(ses.id || ''), nombre: ses.nombre || yo.nombre || '', area: yo.area, cargo: ses.cargo || yo.cargo, supervisor: ses.supervisor || yo.supervisor, evaluacion_rol: yo.evaluacion_rol },
    empleados: () => personalDelGrupo(),
    esDeOtroGrupo: id => { const e = (empCache || []).find(x => String(x.id) === String(id)); return !!e && window.esPersonalExterno(e) !== (grupoPersonal() === 'EXTERNOS'); },   // Empresa o Servicios externos, según el selector del panel
    puedeAsignar: tienePermisoAdmin(),
    esMaster: esAdminMaster(),   // pestaña Configuración del cuestionario
    guardarEmpleado: (id, datos) => (window.FirebaseBackend && window.USE_FIREBASE)
      ? window.FirebaseBackend.actualizarEmpleado({ empleadoId: id, datos })
      : Promise.resolve({ error: 'Firestore no disponible' })
  });
}
window.cargarPanelDesempeno = cargarPanelDesempeno;

// Registro de visitas (JS/visitas_anfitrion.js): cada supervisor ve las suyas; supervisor admin, todas
// Permisos y vacaciones (JS/permisos.js): bandeja de TTHH y lista de personas de TTHH
function cargarPanelPermisos(enlace) {
  const cont = $('pmPanelPermisos');
  if (!cont || !window.Permisos) return;
  let ses = {};
  try { ses = JSON.parse(localStorage.getItem('SUPERVISOR_SESSION') || '{}'); } catch (e) { }
  const yo = (empCache || []).find(e => String(e.id) === String(ses.id)) || {};
  window.Permisos.montarPanel(cont, {
    usuario: { id: String(ses.id || ''), nombre: ses.nombre || yo.nombre || (String(ses.id) === '1058' ? 'Admin Master' : '') },
    admin: tienePermisoAdmin(),
    enlace,
    onPendientes: pintarInsigniaPermisosPanel
  });
}

// Trabajo en campo por proyectos (JS/campo.js): solo Admin Master, supervisores admin y TTHH
function sesionSupervisorCampo() {
  let ses = {};
  try { ses = JSON.parse(localStorage.getItem('SUPERVISOR_SESSION') || '{}'); } catch (e) { }
  const yo = (typeof empCache !== 'undefined' ? empCache : []).find(e => String(e.id) === String(ses.id)) || {};
  return { id: String(ses.id || ''), nombre: ses.nombre || yo.nombre || (String(ses.id) === '1058' ? 'Admin Master' : '') };
}
function cargarPanelCampo() {
  const cont = $('cpPanelCampo');
  if (!cont || !window.Campo) return;
  const usuario = sesionSupervisorCampo();
  window.Campo.montarPanel(cont, { usuario, admin: tienePermisoAdmin() });
}
// Muestra la pestaña Campo solo a quien puede verla; si ya está en ella sin permiso, vuelve a Asistencia
async function aplicarVisibilidadCampo() {
  const nav = $('navItemCampo');
  if (!nav || !window.Campo) return;
  const u = sesionSupervisorCampo();
  let ver = false;
  try { ver = !!u.id && await window.Campo.puedeGestionar(u.id, tienePermisoAdmin()); } catch (e) { ver = false; }
  nav.style.display = ver ? 'flex' : 'none';
  nav.classList.toggle('acceso-oculto', !ver);
  if (!ver && typeof panelActual !== 'undefined' && panelActual === 'campo') cambiarPanel('asistencia');
}
window.aplicarVisibilidadCampo = aplicarVisibilidadCampo;

// Comentarios, sugerencias e ideas (JS/sugerencias.js): bandeja para responder
function cargarPanelSugerencias() {
  const cont = $('sgPanelSugerencias');
  if (!cont || !window.Sugerencias) return;
  let ses = {};
  try { ses = JSON.parse(localStorage.getItem('SUPERVISOR_SESSION') || '{}'); } catch (e) { }
  const yo = (empCache || []).find(e => String(e.id) === String(ses.id)) || {};
  window.Sugerencias.montarPanel(cont, {
    usuario: { id: String(ses.id || ''), nombre: ses.nombre || yo.nombre || (String(ses.id) === '1058' ? 'Admin Master' : '') },
    onNuevas: pintarInsigniaSugerenciasPanel
  });
}

function pintarInsigniaSugerenciasPanel(n) {
  const b = $('badgeSugerenciasPanel');
  if (!b) return;
  b.style.display = n ? 'inline-block' : 'none';
  b.textContent = n > 99 ? '99+' : String(n || 0);
}

function pintarInsigniaPermisosPanel(n) {
  const b = $('badgePermisosPanel');
  if (!b) return;
  b.style.display = n ? 'inline-block' : 'none';
  b.textContent = n > 99 ? '99+' : String(n || 0);
}

// Citas médicas (JS/citas.js): agenda sin motivos para TTHH y administradores
function mostrarNavCitas() {
  setTimeout(async () => {
    const nav = $('navItemCitas');
    if (!nav || !window.Citas) return;
    let ses = {};
    try { ses = JSON.parse(localStorage.getItem('SUPERVISOR_SESSION') || '{}'); } catch (e) { }
    nav.style.display = ses.id && await window.Citas.esGestor(ses.id, tienePermisoAdmin()) ? 'flex' : 'none';
  }, 0);
}

function cargarPanelCitas() {
  const cont = $('ctPanelCitas');
  if (!cont || !window.Citas || cont.dataset.montado === '1') return;
  let ses = {};
  try { ses = JSON.parse(localStorage.getItem('SUPERVISOR_SESSION') || '{}'); } catch (e) { }
  cont.dataset.montado = '1';
  window.Citas.montar(cont, { panel: true, empleado: { id: String(ses.id || ''), nombre: ses.nombre || '' } });
}

function cargarPanelVisitas(enlace) {
  const cont = $('vsPanelVisitas');
  if (!cont || !window.VisitasAnfitrion) return;
  if (cont.dataset.montado === '1') return;
  let ses = {};
  try { ses = JSON.parse(localStorage.getItem('SUPERVISOR_SESSION') || '{}'); } catch (e) { }
  const yo = (empCache || []).find(e => String(e.id) === String(ses.id)) || {};
  cont.dataset.montado = '1';
  window.VisitasAnfitrion.montar(cont, {
    empleado: { id: String(ses.id || ''), nombre: ses.nombre || yo.nombre || '', area: yo.area || '' },
    admin: tienePermisoAdmin(),
    config: true,   // la pestaña Configuración solo aparece si el PIN es del admin master
    enlace
  });
}
window.cargarPanelVisitas = cargarPanelVisitas;

// Permiso para registrar entrada/salida en modo CAMPO desde la app. El colaborador lo solicita con un
// período (empleados.campo_solicitud); un supervisor admin lo aprueba, ajusta, rechaza o revoca.
// Vigente solo entre campo_desde y campo_hasta: después debe volver a solicitarlo.
function campoVigenteEmp(emp) {
  return Boolean(emp && window.FirebaseBackend && window.FirebaseBackend._campoVigente(emp));
}

function fechaCampoCorta(f) {
  const p = String(f || '').split('-');
  return p.length === 3 ? `${p[2]}/${p[1]}` : String(f || '');
}

function botonCampoAutorizadoHtml(emp) {
  const sol = emp.campo_solicitud || null;
  let estilo = ['#cbd5e1', 'white', '#64748b'], icono = 'fa-toggle-off', texto = 'Campo: no autorizado';
  if (campoVigenteEmp(emp)) {
    estilo = ['#059669', '#ecfdf5', '#047857']; icono = 'fa-toggle-on'; texto = `Campo: hasta ${fechaCampoCorta(emp.campo_hasta)}`;
  } else if (sol && sol.estado === 'PENDIENTE') {
    estilo = ['#2563eb', '#eff6ff', '#1d4ed8']; icono = 'fa-hourglass-half'; texto = 'Campo: solicitud pendiente';
  } else if (sol && sol.estado === 'APROBADA' && emp.campo_desde > window.FirebaseBackend._hoyStr()) {
    estilo = ['#059669', '#ecfdf5', '#047857']; icono = 'fa-calendar-check'; texto = `Campo: desde ${fechaCampoCorta(emp.campo_desde)}`;
  }
  return `<button class="btn" id="btnCampoAut_${emp.id}" onclick="window.abrirPermisoCampo('${emp.id}')"
    title="Permiso para registrar entrada y salida en CAMPO desde la app"
    style="font-size:11px; padding:4px 10px; height:auto; display:inline-flex; align-items:center; gap:6px; cursor:pointer; border:1.5px solid ${estilo[0]}; background:${estilo[1]}; color:${estilo[2]};">
    <i class="fas ${icono}"></i> ${texto}
  </button>`;
}

function refrescarBotonCampo(emp) {
  const btn = document.getElementById('btnCampoAut_' + emp.id);
  if (btn) btn.outerHTML = botonCampoAutorizadoHtml(emp);
}

window.abrirPermisoCampo = function (empId) {
  if (!tienePermisoAdmin()) {
    mostrarToast('Solo un supervisor administrador puede aprobar el registro en campo', 'warning');
    return;
  }
  const emp = (empCache || []).find(x => String(x.id) === String(empId));
  if (!emp) return;
  document.getElementById('modalPermisoCampo')?.remove();
  const hoy = window.FirebaseBackend._hoyStr();
  const sol = emp.campo_solicitud || null;
  const pendiente = sol && sol.estado === 'PENDIENTE';
  const vigente = campoVigenteEmp(emp);
  const desde = pendiente ? sol.desde : (vigente ? emp.campo_desde : hoy);
  const hasta = pendiente ? sol.hasta : (vigente ? emp.campo_hasta : hoy);
  const motivo = pendiente ? (sol.motivo || '') : (emp.campo_motivo || '');
  const estado = vigente
    ? `<span style="color:#047857; font-weight:700;">Autorizado del ${fechaCampoCorta(emp.campo_desde)} al ${fechaCampoCorta(emp.campo_hasta)}</span>`
    : (pendiente ? `<span style="color:#1d4ed8; font-weight:700;">Solicitud pendiente (enviada ${String(sol.creada || '').slice(0, 10)})</span>`
      : '<span style="color:#64748b;">Sin permiso vigente</span>');
  const campo = 'width:100%; padding:8px 10px; border-radius:8px; border:1.5px solid #cbd5e1; font-size:13px; box-sizing:border-box;';
  const etiqueta = 'display:block; font-size:11px; font-weight:700; color:#334155; margin-bottom:4px; text-transform:uppercase;';

  const modal = document.createElement('div');
  modal.id = 'modalPermisoCampo';
  modal.style.cssText = 'position:fixed; inset:0; z-index:100001; background:rgba(15,23,42,0.6); display:flex; align-items:center; justify-content:center; padding:16px;';
  modal.innerHTML = `
    <div style="background:white; border-radius:14px; width:100%; max-width:440px; overflow:hidden; box-shadow:0 20px 25px -5px rgba(0,0,0,0.3);">
      <div style="background:linear-gradient(135deg,#b45309,#f59e0b); color:white; padding:14px 18px; display:flex; justify-content:space-between; align-items:center;">
        <div>
          <div style="font-weight:800; font-size:15px;">🚗 Registro en campo</div>
          <div style="font-size:11.5px; opacity:.9;">${escapeHtml(emp.nombre || '')} (${emp.id}) · ${escapeHtml(emp.area || '')}</div>
        </div>
        <button onclick="document.getElementById('modalPermisoCampo').remove()" style="background:none; border:none; color:white; font-size:22px; cursor:pointer;">&times;</button>
      </div>
      <div style="padding:16px 18px; font-size:12.5px; color:#334155;">
        <div style="margin-bottom:12px;">${estado}${sol && (sol.automatica || sol.aviso_colaborador) ? `<div style="font-size:11px; color:#64748b; margin-top:4px;">${sol.automatica ? 'Aprobado automáticamente (hasta 15 días). ' : ''}${sol.aviso_colaborador ? 'Aviso al colaborador: ' + escapeHtml(sol.aviso_colaborador) : ''}</div>` : ''}</div>
        <div style="display:grid; grid-template-columns:1fr 1fr; gap:10px; margin-bottom:10px;">
          <div><label style="${etiqueta}">Desde</label><input type="date" id="permCampoDesde" value="${desde}" style="${campo}"></div>
          <div><label style="${etiqueta}">Hasta</label><input type="date" id="permCampoHasta" value="${hasta}" min="${hoy}" style="${campo}"></div>
        </div>
        <div style="margin-bottom:10px;"><label style="${etiqueta}">Proyecto / motivo</label>
          <input type="text" id="permCampoMotivo" value="${escapeHtml(motivo)}" maxlength="300" style="${campo}"></div>
        ${pendiente ? `<div style="margin-bottom:10px;"><label style="${etiqueta}">Comentario si se rechaza</label>
          <input type="text" id="permCampoComentario" maxlength="300" placeholder="Opcional" style="${campo}"></div>` : ''}
        ${pendiente && desde < hoy ? `<div style="font-size:11px; color:#92400e; background:#fffbeb; border:1px solid #fcd34d; border-radius:8px; padding:7px 9px; margin-bottom:10px;">La aprobación cubre desde la fecha pedida: los días laborables ya pasados sin registro quedarán como trabajo en campo.</div>` : ''}
        <div style="font-size:11px; color:#64748b; margin-bottom:12px;">Al vencer la fecha final, el colaborador deberá volver a solicitarlo. Se le avisa por WhatsApp.</div>
        <div id="permCampoMensaje" role="alert" style="display:none; margin-bottom:10px; padding:8px 10px; border-radius:8px; background:#fef2f2; border:1px solid #fecaca; color:#b91c1c; font-size:12px; font-weight:600;"></div>
        <div id="permCampoBotones" style="display:flex; gap:8px; justify-content:flex-end; flex-wrap:wrap;">
          ${vigente ? `<button onclick="window.resolverPermisoCampoUI('${emp.id}','REVOCAR')" style="padding:8px 12px; border-radius:8px; border:1.5px solid #fecaca; background:#fef2f2; color:#b91c1c; font-weight:700; font-size:12px;">Revocar</button>` : ''}
          ${pendiente ? `<button onclick="window.resolverPermisoCampoUI('${emp.id}','RECHAZAR')" style="padding:8px 12px; border-radius:8px; border:1.5px solid #fecaca; background:#fef2f2; color:#b91c1c; font-weight:700; font-size:12px;">Rechazar</button>` : ''}
          <button onclick="window.resolverPermisoCampoUI('${emp.id}','APROBAR')" style="padding:8px 14px; border-radius:8px; border:none; background:#059669; color:white; font-weight:800; font-size:12px;">
            <i class="fas fa-check"></i> ${vigente ? 'Guardar período' : 'Aprobar'}
          </button>
        </div>
      </div>
    </div>`;
  document.body.appendChild(modal);
};

// La aprobación cubre desde la fecha pedida (decisión 2026-11-04): los días laborables entre el inicio pedido y ayer
// que no tienen ningún registro quedan como trabajo en campo. Solo al aprobar una solicitud pendiente: ajustar un
// permiso vigente no debe justificar días que el colaborador no marcó. Mismo camino que el registro por rango.
async function cubrirDiasCampoPasados(emp, desde, hasta, motivo, quien) {
  const FB = window.FirebaseBackend;
  const hoy = FB._hoyStr();
  const salida = { cubiertos: [], fallidos: [] };
  try {
    const conRegistro = new Set((emp.registros || []).map(r => r.fecha));
    const snap = await db.collection('registros').where('empleadoId', '==', String(emp.id)).get();
    snap.docs.forEach(d => { const r = FB._processDoc(d.id, d.data()); if (r && r.fecha) conRegistro.add(r.fecha); });
    const razon = `Salida a Campo${motivo ? ': ' + motivo : ''}`;
    for (let d = new Date(desde + 'T12:00:00'); ; d.setDate(d.getDate() + 1)) {
      const f = FB._hoyStr(d);
      if (f >= hoy || f > hasta) break;
      if (esDiaNoLaborable(f) || conRegistro.has(f)) continue;
      const res = await FB.actualizarRegistroGeneral({
        empleadoId: String(emp.id), tipo: 'TRABAJO_DE_CAMPO', fecha: f, campo: 'justificado', valor: 'SI',
        razon_justificac: razon, razon_ausencia: razon, quien_justifica: quien, modo: 'CAMPO'
      }).catch(e => ({ error: e.message }));
      if (!res || res.error || res.ok === false) { salida.fallidos.push(f); continue; }
      salida.cubiertos.push(f);
      (emp.registros = emp.registros || []).push({
        id: `${emp.id}_TRABAJO_DE_CAMPO_${f}_000000`, empleadoId: String(emp.id), nombre: emp.nombre || '', fecha: f, hora: '00:00:00',
        tipo: 'TRABAJO_DE_CAMPO', modo: 'CAMPO', justificado: 'SI', razon_ausencia: razon, razon_justificac: razon, quien_justifica: quien
      });
    }
    if (salida.cubiertos.length && typeof limpiarCachesLocales === 'function') limpiarCachesLocales();
  } catch (e) {
    console.warn('Permiso de campo: días anteriores sin cubrir', e);
    salida.error = e.message || String(e);
  }
  return salida;
}

window.resolverPermisoCampoUI = async function (empId, accion) {
  const emp = (empCache || []).find(x => String(x.id) === String(empId));
  if (!emp) return;
  const val = id => (document.getElementById(id)?.value || '').trim();
  const params = {
    empleadoId: String(empId), accion,
    desde: val('permCampoDesde'), hasta: val('permCampoHasta'), motivo: val('permCampoMotivo'), comentario: val('permCampoComentario')
  };
  let quien = 'Supervisor';
  try { quien = JSON.parse(localStorage.getItem('SUPERVISOR_SESSION') || '{}').nombre || quien; } catch (e) { }
  params.supervisor = quien;
  if (accion === 'REVOCAR' && !confirm(`¿Quitar a ${emp.nombre} el permiso de registrar en campo desde hoy?`)) return;
  // Mensajes y estado dentro de la ventana: está por encima de los toasts y del loader del panel
  const caja = document.getElementById('permCampoMensaje');
  const botones = [...document.querySelectorAll('#permCampoBotones button')];
  if (caja) caja.style.display = 'none';
  botones.forEach(b => { b.disabled = true; b.style.opacity = '0.6'; });
  try {
    const eraPendiente = (emp.campo_solicitud || {}).estado === 'PENDIENTE';
    const res = await window.FirebaseBackend.resolverPermisoCampo(params);
    if (!res || res.error) throw new Error((res && res.error) || 'No se pudo guardar');
    const ahora = new Date().toISOString();
    if (accion === 'APROBAR') {
      Object.assign(emp, { campo_autorizado: true, campo_desde: params.desde, campo_hasta: params.hasta, campo_motivo: params.motivo });
      emp.campo_solicitud = { ...(emp.campo_solicitud || {}), desde: params.desde, hasta: params.hasta, motivo: params.motivo, estado: 'APROBADA', automatica: false, resuelta_por: quien, resuelta_en: ahora };
    } else if (accion === 'RECHAZAR') {
      emp.campo_solicitud = { ...(emp.campo_solicitud || {}), estado: 'RECHAZADA', resuelta_por: quien, resuelta_en: ahora, comentario: params.comentario };
    } else {
      emp.campo_autorizado = false;
    }
    document.getElementById('modalPermisoCampo')?.remove();
    refrescarBotonCampo(emp);
    const msj = { APROBAR: 'Permiso de campo aprobado', RECHAZAR: 'Solicitud rechazada', REVOCAR: 'Permiso de campo revocado' }[accion];
    mostrarToast(msj, 'success');

    // Respuesta al colaborador: campana de su app y WhatsApp; el resultado queda en la ficha
    if (accion === 'APROBAR' || accion === 'RECHAZAR') {
      const aprobada = accion === 'APROBAR';
      const periodo = `del ${fechaCampoCorta(params.desde)} al ${fechaCampoCorta(params.hasta)}`;
      window.FirebaseBackend.crearAvisoCampana({
        para: emp.id, tipo: aprobada ? 'campo_aprobado' : 'campo_rechazado',
        titulo: aprobada ? 'Permiso de campo aprobado' : 'Solicitud de campo no aprobada',
        texto: aprobada ? `Puedes registrar en campo ${periodo}. Al terminar el período deberás solicitarlo de nuevo.`
          : 'Tu solicitud para registrar en campo no fue aprobada.' + (params.comentario ? ` Motivo: ${params.comentario}` : ''),
        clave: `campo_${emp.id}_${params.desde || ahora.slice(0, 10)}_col`
      }).catch(e => console.warn('Permiso de campo: aviso en la campana no creado', e));
      const r = !emp.telefono ? { ok: false, error: 'Sin teléfono registrado' }
        : !window.OpenWAService ? { ok: false, error: 'WhatsApp no disponible' }
        : await window.OpenWAService.notificarColaboradorCampo({
          telefono: emp.telefono, nombre: emp.nombre, estado: aprobada ? 'APROBADA' : 'RECHAZADA',
          desde: params.desde, hasta: params.hasta, comentario: params.comentario
        }).catch(e => ({ ok: false, error: e.message }));
      const enviado = r && r.ok !== false;
      const aviso = { aviso_colaborador: enviado ? 'WhatsApp enviado' : `WhatsApp no enviado: ${(r && r.error) || 'sin respuesta'}`, aviso_en: new Date().toISOString() };
      emp.campo_solicitud = { ...(emp.campo_solicitud || {}), ...aviso };
      window.FirebaseBackend.registrarAvisoCampo(emp.id, aviso).catch(() => { });
      mostrarToast(enviado ? `${msj}: se le avisó por WhatsApp y en la app`
        : `${msj}. Se le avisó en la app, pero el WhatsApp no salió (${(r && r.error) || 'sin respuesta'})`, enviado ? 'success' : 'warning');
    }
    if (accion === 'APROBAR' && eraPendiente && params.desde < window.FirebaseBackend._hoyStr()) {
      const c = await cubrirDiasCampoPasados(emp, params.desde, params.hasta, params.motivo, quien);
      if (c.fallidos.length || c.error) mostrarToast(`Permiso aprobado, pero faltó cubrir ${c.error ? 'los días anteriores' : c.fallidos.join(', ')}. Regístralo desde Control Diario.`, 'warning');
      else if (c.cubiertos.length) mostrarToast(`Días anteriores cubiertos como campo: ${c.cubiertos.map(fechaCampoCorta).join(', ')}`, 'success');
    }
  } catch (err) {
    if (caja) { caja.textContent = 'No se pudo guardar: ' + (err.message || err); caja.style.display = 'block'; }
    else mostrarToast('No se pudo guardar: ' + (err.message || err), 'error');
    botones.forEach(b => { b.disabled = false; b.style.opacity = ''; });
  }
};

// Teletrabajo: el personal administrativo (no TALLER, BODEGA ni PRODUCCION) lo elige en la app sin
// solicitud. Un supervisor administrador puede deshabilitarlo por persona (teletrabajo_habilitado).
// La ficha muestra si aceptó el aviso de protección de datos (LOPDP).
function botonTeletrabajoHtml(emp) {
  const FB = window.FirebaseBackend;
  if (!FB || !FB._areaTeletrabajo(emp.area)) return '';
  const hab = emp.teletrabajo_habilitado !== false;
  const aviso = emp.teletrabajo_aviso && FB._teletrabajoAvisoAceptado(emp) ? emp.teletrabajo_aviso : null;
  const estilo = hab ? ['#a78bfa', '#faf5ff', '#6d28d9'] : ['#cbd5e1', 'white', '#64748b'];
  const titulo = hab
    ? `Puede registrar en teletrabajo desde la app. ${aviso ? 'Aceptó el aviso de datos el ' + String(aviso.aceptado_en || '').slice(0, 10) : 'Aún no acepta el aviso de datos (se le pide al primer uso).'} Clic para deshabilitar.`
    : 'Deshabilitado por un administrador. Clic para habilitar.';
  return `<button class="btn" id="btnTeletrabajo_${emp.id}" onclick="window.cambiarTeletrabajo('${emp.id}')" title="${escapeHtml(titulo)}"
    style="font-size:11px; padding:4px 10px; height:auto; display:inline-flex; align-items:center; gap:6px; cursor:pointer; border:1.5px solid ${estilo[0]}; background:${estilo[1]}; color:${estilo[2]};">
    <i class="fas ${hab ? 'fa-laptop' : 'fa-ban'}"></i> Teletrabajo: ${hab ? 'habilitado' : 'deshabilitado'}${hab && aviso ? ' <i class="fas fa-shield-alt" title="Aceptó el aviso de datos"></i>' : ''}
  </button>`;
}

window.cambiarTeletrabajo = async function (empId) {
  if (!tienePermisoAdmin()) {
    mostrarToast('Solo un supervisor administrador puede cambiar el teletrabajo', 'warning');
    return;
  }
  const emp = (empCache || []).find(x => String(x.id) === String(empId));
  if (!emp) return;
  const hab = emp.teletrabajo_habilitado !== false;
  if (!confirm(hab
    ? `¿Deshabilitar el teletrabajo de ${emp.nombre}? Ya no podrá registrar su entrada y salida desde fuera de la empresa.`
    : `¿Habilitar el teletrabajo de ${emp.nombre}? Podrá registrar desde fuera de la empresa cuando lo elija en la app.`)) return;
  let quien = 'Supervisor';
  try { quien = JSON.parse(localStorage.getItem('SUPERVISOR_SESSION') || '{}').nombre || quien; } catch (e) { }
  try {
    const res = await window.FirebaseBackend.habilitarTeletrabajo({ empleadoId: emp.id, habilitado: !hab, supervisor: quien });
    if (!res || res.error) throw new Error((res && res.error) || 'No se pudo guardar');
    emp.teletrabajo_habilitado = !hab;
    const btn = document.getElementById('btnTeletrabajo_' + emp.id);
    if (btn) btn.outerHTML = botonTeletrabajoHtml(emp);
    mostrarToast(hab ? 'Teletrabajo deshabilitado' : 'Teletrabajo habilitado', 'success');
  } catch (err) {
    mostrarToast('No se pudo guardar: ' + (err.message || err), 'error');
  }
};

// Bitácora de marcaciones: cada toque de "Registrar" en la app deja eventos inmutables en 'logs'
// (inicio → guardado | error | sin_conexion). Permite responder un reclamo "marqué y no se guardó":
// si no hay intento, no hubo marcación; si hubo error, se ve el motivo. Junto a cada marcación guardada
// va su comprobante (el mismo código que vio el colaborador en la app).
window.verBitacoraMarcaciones = async function (empId) {
  const emp = (empCache || []).find(x => String(x.id) === String(empId));
  if (!emp || !window.FirebaseBackend) return;
  document.getElementById('modalBitacoraMarcaciones')?.remove();
  const m = document.createElement('div');
  m.id = 'modalBitacoraMarcaciones';
  m.style.cssText = 'position:fixed; inset:0; z-index:100001; background:rgba(15,23,42,0.6); display:flex; align-items:center; justify-content:center; padding:16px;';
  m.innerHTML = `<div style="background:white; border-radius:14px; width:100%; max-width:640px; max-height:calc(100vh - 32px); display:flex; flex-direction:column; overflow:hidden; box-shadow:0 20px 25px -5px rgba(0,0,0,0.3);">
      <div style="background:linear-gradient(135deg,#0f172a,#334155); color:white; padding:14px 18px; display:flex; justify-content:space-between; align-items:center;">
        <div><div style="font-weight:800; font-size:15px;"><i class="fas fa-clipboard-list"></i> Bitácora de marcaciones</div>
        <div style="font-size:11.5px; opacity:.85;">${escapeHtml(emp.nombre || '')} (${emp.id}) · últimos 15 días</div></div>
        <button onclick="document.getElementById('modalBitacoraMarcaciones').remove()" style="background:none; border:none; color:white; font-size:22px; cursor:pointer;">&times;</button>
      </div>
      <div id="bitacoraCuerpo" style="padding:14px 18px; overflow:auto; font-size:12.5px; color:#334155;">${typeof tcEsq === 'function' ? tcEsq('lista', 4) : '<i class="fas fa-spinner fa-spin"></i> Cargando intentos…'}</div>
    </div>`;
  m.addEventListener('click', e => { if (e.target === m) m.remove(); });
  document.body.appendChild(m);

  const desde = window.FirebaseBackend._hoyStr(new Date(Date.now() - 15 * 86400000));
  let intentos = [];
  try { intentos = await window.FirebaseBackend.obtenerIntentosMarcacion({ empleadoId: emp.id, desde }); }
  catch (e) { document.getElementById('bitacoraCuerpo').innerHTML = `<div style="color:#b91c1c;">No se pudo leer la bitácora: ${escapeHtml(e.message || String(e))}</div>`; return; }

  // Agrupa los eventos por intento y por día
  const porIntento = {};
  intentos.forEach(ev => { (porIntento[ev.intento] = porIntento[ev.intento] || []).push(ev); });
  const filas = Object.values(porIntento).map(evs => {
    const ini = evs.find(e => e.fase === 'inicio') || evs[0];
    const fin = evs.find(e => e.fase !== 'inicio');
    return { fecha: ini.fecha || '', ts: ini.dispositivo_ts || '', tipo: ini.tipo, modo: ini.modo, fin, ini };
  });
  const regs = (emp.registros || []).filter(r => normalizarFechaStr(r.fecha) >= desde && ['ENTRADA', 'SALIDA'].includes(String(r.tipo).toUpperCase()));
  const dias = [...new Set([...filas.map(f => f.fecha), ...regs.map(r => normalizarFechaStr(r.fecha))])].filter(Boolean).sort().reverse();
  const hora = iso => iso ? new Date(iso).toLocaleTimeString('es-EC', { hour: '2-digit', minute: '2-digit', second: '2-digit' }) : '';
  const estadoHtml = f => {
    if (!f.fin) return '<span style="color:#b45309; font-weight:800;">⏳ Sin resultado</span> <span style="color:#5b6b82;">(cerró la app o perdió señal antes de terminar)</span>';
    if (f.fin.fase === 'guardado') return `<span style="color:#15803d; font-weight:800;">✅ Guardado</span>${f.fin.registro ? ` · comprobante <code>${escapeHtml(window.FirebaseBackend.comprobanteMarcacion(f.fin.registro))}</code>` : ''}`;
    if (f.fin.fase === 'sin_conexion') return '<span style="color:#b91c1c; font-weight:800;">📵 Sin conexión</span> <span style="color:#5b6b82;">(no se registró; se le indicó reintentar)</span>';
    return `<span style="color:#b91c1c; font-weight:800;">❌ Error</span> <span style="color:#64748b;">${escapeHtml(f.fin.error || '')}</span>`;
  };
  const html = dias.map(d => {
    const fs = filas.filter(f => f.fecha === d).sort((a, b) => a.ts.localeCompare(b.ts));
    const rs = regs.filter(r => normalizarFechaStr(r.fecha) === d);
    return `<div style="border:1px solid #e2e8f0; border-radius:10px; padding:10px 12px; margin-bottom:10px;">
      <div style="font-weight:800; margin-bottom:6px;">${typeof obtenerNombreDiaMapa === 'function' ? obtenerNombreDiaMapa(d) : ''} ${d.slice(8, 10)}/${d.slice(5, 7)}</div>
      <div style="font-size:11.5px; color:#475569; margin-bottom:6px;"><strong>Marcaciones guardadas:</strong> ${rs.length ? rs.map(r => `${escapeHtml(r.tipo)} ${escapeHtml(String(r.hora || '').slice(0, 5))}${r.id && !String(r.id).startsWith('arch_') ? ` <code>${escapeHtml(window.FirebaseBackend.comprobanteMarcacion(r.id))}</code>` : ''}${String(r.dispositivo || '').startsWith('DEV_') ? '' : ` <span style="color:#5b6b82;">(${escapeHtml(r.dispositivo || 'manual')})</span>`}`).join(' · ') : '<span style="color:#b91c1c;">ninguna</span>'}</div>
      ${fs.length ? fs.map(f => `<div style="display:flex; gap:8px; align-items:baseline; padding:3px 0; border-top:1px dashed #f1f5f9;">
          <span style="min-width:70px; color:#64748b; font-variant-numeric:tabular-nums;">${hora(f.ts)}</span>
          <span style="min-width:62px; font-weight:700;">${escapeHtml(f.tipo || '')}</span><span>${estadoHtml(f)}</span></div>`).join('')
        : '<div style="color:#5b6b82;">Sin intentos desde la app este día.</div>'}
    </div>`;
  }).join('');
  document.getElementById('bitacoraCuerpo').innerHTML = (html || '<div style="color:#64748b;">Sin intentos ni marcaciones en los últimos 15 días.</div>') +
    '<div style="font-size:11px; color:#5b6b82; margin-top:6px;">La bitácora registra desde la versión de la app del 21/10/2026. Cada intento queda con la hora del teléfono y no se puede borrar desde la app.</div>';
};

// Aviso en Control Diario con las solicitudes de campo pendientes (solo supervisor admin), en tiempo real
let _desuscribirSolicitudesCampo = null;
function iniciarAvisoSolicitudesCampo() {
  if (_desuscribirSolicitudesCampo || !tienePermisoAdmin() || typeof firebase === 'undefined') return;
  const host = $('bannerSolicitudesCampo');
  if (!host) return;
  try {
    _desuscribirSolicitudesCampo = firebase.firestore().collection('empleados')
      .where('campo_solicitud.estado', '==', 'PENDIENTE')
      .onSnapshot(snap => {
        const lista = [];
        snap.forEach(doc => {
          const d = doc.data() || {};
          if (String(d.activo || 'SI').toUpperCase() === 'NO') return;
          const emp = (empCache || []).find(x => String(x.id) === doc.id);
          if (emp) emp.campo_solicitud = d.campo_solicitud;
          lista.push({ id: doc.id, nombre: d.nombre || doc.id, sol: d.campo_solicitud || {} });
        });
        if (!lista.length) { host.style.display = 'none'; host.innerHTML = ''; return; }
        host.style.display = 'block';
        host.innerHTML = `
          <div style="background:#fffbeb; border:1.5px solid #fcd34d; border-radius:10px; padding:8px 12px; margin-bottom:10px; font-size:12px; color:#92400e; display:flex; flex-wrap:wrap; align-items:center; gap:8px;">
            <strong><i class="fas fa-car"></i> Solicitudes de campo pendientes (${lista.length}):</strong>
            ${lista.map(x => `<button onclick="window.abrirPermisoCampo('${x.id}')" style="border:1px solid #fcd34d; background:white; border-radius:999px; padding:3px 10px; font-size:11.5px; color:#92400e; cursor:pointer;">
              ${escapeHtml(String(x.nombre).split(' ').slice(0, 3).join(' '))} · ${fechaCampoCorta(x.sol.desde)}–${fechaCampoCorta(x.sol.hasta)} <b>Revisar</b></button>`).join('')}
          </div>`;
      }, err => console.warn('Solicitudes de campo:', err));
  } catch (e) { console.warn('Solicitudes de campo:', e); }
}

// Campana de notificaciones (JS/notificaciones.js); RR.HH. también ve los avisos 'rol:rrhh'
function montarCampanaPanel(session) {
  const host = $('notifHostPanel');
  if (!host || !window.Notificaciones || !session || !session.id) return;
  window.Notificaciones.montar(host, {
    empleadoId: String(session.id),
    rrhh: tienePermisoAdmin(session),
    onAbrir: enlace => {
      if (enlace.modulo === 'visitas') { cambiarPanel('visitas'); return; }
      if (enlace.modulo === 'campo_proyecto') { window.__cpEnlacePendiente = enlace; cambiarPanel('campo'); return; }   // aviso de un proyecto de campo (JS/campo.js)
      if (enlace.modulo === 'campo') { window.abrirPermisoCampo(enlace.empleadoId); return; }
      if (enlace.modulo === 'permisos') { cambiarPanel('permisos'); cargarPanelPermisos(enlace); return; }
      if (enlace.modulo !== 'desempeno') return;
      cambiarPanel('desempeno');
      const cont = $('evPanelDesempeno');
      if (cont && cont._evPanel) cont._evPanel.abrirEnlace(enlace);
    }
  });
}

function mostrarInformacionSupervisor(session) {
  try { montarCampanaPanel(session); } catch (e) { console.warn('Campana de notificaciones:', e); }
  try { iniciarAvisoSolicitudesCampo(); } catch (e) { console.warn('Solicitudes de campo:', e); }
  try {
    if (window.Permisos && session && session.id) window.Permisos.contarPorAprobar(session.id).then(pintarInsigniaPermisosPanel).catch(() => { });
  } catch (e) { console.warn('Permisos:', e); }
  try {
    if (window.Sugerencias) window.Sugerencias.contarNuevas().then(pintarInsigniaSugerenciasPanel).catch(() => { });
  } catch (e) { console.warn('Sugerencias:', e); }
  if (!session) return;

  const id = session.id || "";
  const sup = empCache.find(x => String(x.id).trim() === String(id).trim());
  const rol = getSupervisorRole(session, sup);

  let nombre = session.nombre || "";
  let foto_url = session.foto_url || "";
  let cargo = session.cargo || (rol === 'ADMIN_MASTER' ? "Administrador General" : (rol === 'SUPERVISOR_ADMIN' ? "Supervisor Administrador" : "Supervisor"));

  if (sup) {
    if (sup.nombre) nombre = sup.nombre;
    if (sup.foto_url || sup.fotoUrl || sup.foto) foto_url = sup.foto_url || sup.fotoUrl || sup.foto;
    if (sup.cargo) cargo = sup.cargo;
  }

  if (!nombre) {
    nombre = (rol === 'ADMIN_MASTER') ? "Fernando Sanmartin" : (rol === 'SUPERVISOR_ADMIN' ? `Supervisor Admin #${id}` : `Supervisor #${id}`);
  }

  if (foto_url && typeof fixFotoUrl === 'function') {
    foto_url = fixFotoUrl(foto_url, 200);
  }

  // Si la sesión almacenada tenía la URL directa sin optimizar, actualizarla
  if (session && session.foto_url && session.foto_url !== foto_url) {
    try {
      session.foto_url = foto_url;
      localStorage.setItem('SUPERVISOR_SESSION', JSON.stringify(session));
    } catch (e) { }
  }

  // Obtener inicial para fallback
  const primerLetra = nombre.trim().charAt(0).toUpperCase() || 'S';
  let rolBadge = '<span class="sup-badge-sup"><i class="fas fa-user-shield"></i> Supervisor</span>';
  let rolLabelTopBar = 'Supervisor';

  if (rol === 'ADMIN_MASTER') {
    rolBadge = '<span class="sup-badge-admin"><i class="fas fa-crown"></i> Admin Master</span>';
    rolLabelTopBar = 'Admin';
  } else if (rol === 'SUPERVISOR_ADMIN') {
    rolBadge = '<span class="sup-badge-sup-admin"><i class="fas fa-user-tie"></i> Sup. Admin</span>';
    rolLabelTopBar = 'Sup. Admin';
  }

  const renderKey = `${id}|${nombre}|${rol}|${foto_url}`;

  // 1. Renderizar en Sidebar (#sidebarSupervisorInfo) - Solo si cambió para no reiniciar peticiones de imagen
  const elSidebar = $('sidebarSupervisorInfo');
  if (elSidebar && elSidebar.dataset.renderedSup !== renderKey) {
    elSidebar.dataset.renderedSup = renderKey;
    const avatarImgHtml = foto_url
      ? `<img src="${foto_url}" alt="${escapeHtml(nombre)}" class="sup-avatar-img" referrerpolicy="no-referrer" onerror="if(!this.dataset.retried && this.src.includes('googleusercontent.com')){ this.dataset.retried='1'; const m=this.src.match(/\\/d\\/([a-zA-Z0-9_-]+)/); if(m){ this.src='https://drive.google.com/thumbnail?id='+m[1]+'&sz=w200'; return; } } this.style.display='none'; if(this.nextElementSibling) this.nextElementSibling.style.display='flex';">
             <div class="sup-avatar-fallback" style="display:none;">${primerLetra}</div>`
      : `<div class="sup-avatar-fallback">${primerLetra}</div>`;

    elSidebar.innerHTML = `
          <div class="sup-card-container">
            <div class="sup-avatar-wrapper">
              ${avatarImgHtml}
            </div>
            <div class="sup-info-text">
              <div class="sup-name" title="${escapeHtml(nombre)}">${escapeHtml(nombre)}</div>
              <div class="sup-role-row">
                ${rolBadge}
                <span class="sup-id-badge">#${escapeHtml(id)}</span>
              </div>
            </div>
            <button type="button" class="btn-logout-card" onclick="cerrarSesionSupervisor()" title="Cerrar Sesión">
              <i class="fas fa-sign-out-alt"></i>
            </button>
          </div>
        `;
  }

  // 2. Renderizar en TopBar (#topbarSupervisorProfile) - Solo si cambió
  const elTopBar = $('topbarSupervisorProfile');
  if (elTopBar && elTopBar.dataset.renderedSup !== renderKey) {
    elTopBar.dataset.renderedSup = renderKey;
    const topbarAvatarHtml = foto_url
      ? `<img src="${foto_url}" alt="${escapeHtml(nombre)}" referrerpolicy="no-referrer" onerror="if(!this.dataset.retried && this.src.includes('googleusercontent.com')){ this.dataset.retried='1'; const m=this.src.match(/\\/d\\/([a-zA-Z0-9_-]+)/); if(m){ this.src='https://drive.google.com/thumbnail?id='+m[1]+'&sz=w200'; return; } } this.style.display='none'; if(this.nextElementSibling) this.nextElementSibling.style.display='flex';">
             <div class="topbar-fallback" style="display:none;">${primerLetra}</div>`
      : `<div class="topbar-fallback">${primerLetra}</div>`;

    const partesNombre = nombre.trim().split(/\s+/);
    const nombreCorto = partesNombre.length > 2 ? partesNombre[2] : partesNombre[0];

    elTopBar.innerHTML = `
          <div class="topbar-user-chip">
            <div class="topbar-avatar">
              ${topbarAvatarHtml}
            </div>
            <div class="topbar-user-meta">
              <span class="topbar-user-name" title="${escapeHtml(nombre)}">${escapeHtml(nombreCorto)}</span>
              <span class="topbar-user-role">${rolLabelTopBar}</span>
            </div>
            <button type="button" class="btn-logout-header" onclick="cerrarSesionSupervisor()" title="Cerrar Sesión">
              <i class="fas fa-power-off"></i>
              <span>Salir</span>
            </button>
          </div>
        `;
  }
}

function verificarEstadoSupervisor() {
  const sessionStr = localStorage.getItem('SUPERVISOR_SESSION');
  if (sessionStr) {
    try {
      const session = JSON.parse(sessionStr);
      const rol = getSupervisorRole(session);
      window.isMaster = (rol === 'ADMIN_MASTER');
      window.isSupervisorAdmin = (rol === 'SUPERVISOR_ADMIN');

      mostrarInformacionSupervisor(session);
      // Seguridad etapa 1: sesión guardada sin sesión de Firebase → se pide la contraseña una sola vez
      if (window.SesionFirebase) setTimeout(() => window.SesionFirebase.asegurar(session.id), 3000);

      if ($('navItemReportes')) $('navItemReportes').style.display = (rol === 'ADMIN_MASTER' || rol === 'SUPERVISOR_ADMIN') ? 'flex' : 'none';
      if ($('navItemOpciones')) $('navItemOpciones').style.display = (rol === 'ADMIN_MASTER') ? 'flex' : 'none';
        mostrarNavCitas();
      if ($('navItemSimulador')) $('navItemSimulador').style.display = (rol === 'ADMIN_MASTER') ? 'flex' : 'none';
      if ($('waAvanzado')) $('waAvanzado').style.display = (rol === 'ADMIN_MASTER') ? 'block' : 'none';
      if ($('navItemWhatsApp')) $('navItemWhatsApp').style.display = (rol === 'ADMIN_MASTER' || rol === 'SUPERVISOR_ADMIN') ? 'flex' : 'none';
      mostrarSoporteSegunRol(rol);
    } catch (e) { }
    $('login-supervisor').classList.add('hidden');
    document.body.classList.add('cargando-datos');
    cargarDatosCompletos();
  } else {
    window.isMaster = false;
    window.isSupervisorAdmin = false;
    $('login-supervisor').classList.remove('hidden');
  }
}

// Sync double scrollbars helper
const initScrollSync = (topId, bottomId) => {
  const top = $(topId);
  const bottom = $(bottomId);
  if (!top || !bottom) return;

  let isSyncingTop = false;
  let isSyncingBottom = false;

  top.onscroll = function () {
    if (!isSyncingBottom) {
      isSyncingTop = true;
      bottom.scrollLeft = top.scrollLeft;
      isSyncingTop = false;
    }
  };

  bottom.onscroll = function () {
    if (!isSyncingTop) {
      isSyncingBottom = true;
      top.scrollLeft = bottom.scrollLeft;
      isSyncingBottom = false;
    }
  };
};

document.querySelectorAll('.nav-item').forEach(item => {
  item.addEventListener('click', () => {
    if (item.dataset.panel) cambiarPanel(item.dataset.panel);
  });
});

// Dismiss visible columns dropdown when clicking outside
document.addEventListener('click', e => {
  const dropdown = $('monthlyColsDropdown');
  if (dropdown && !dropdown.classList.contains('hidden')) {
    const btn = dropdown.previousElementSibling;
    if (!dropdown.contains(e.target) && e.target !== btn && !btn.contains(e.target)) {
      dropdown.classList.add('hidden');
    }
  }
});

// Initialize Scroll Syncs
initScrollSync('monthlyTopScroll', 'reportesScrollWrap');
initScrollSync('customRepTopScroll', 'reporteCustomScroll');

// Sincronización en tiempo real en segundo plano (cada 2 minutos)
setInterval(() => {
  const sessionStr = localStorage.getItem('SUPERVISOR_SESSION');
  if (!sessionStr) return; // No hacer nada si no hay sesión activa

  // Pausar sincronización si el navegador está en segundo plano (ahorro de batería y datos)
  if (document.hidden) return;

  // Pausar sincronización si el supervisor tiene algún modal de edición/justificación abierto
  const modalesVisibles = ['extraLunchModal', 'justificarModal', 'manualRegistroModal', 'eventoFuturoModal']
    .some(id => {
      const el = $(id);
      return el && !el.classList.contains('hidden');
    });

  if (modalesVisibles) return;

  console.log("🤖 [Real-Time Sync] Sincronizando datos de asistencia desde Firebase...");

  // Realizar actualización silenciosa de los datos desde Firebase (usando caché, force = false)
  cargarDatosCompletos(false, true).catch(err => {
    console.error("🤖 [Real-Time Sync] Error al sincronizar datos:", err);
  });
}, 120000);

if ($('btnRefresh')) $('btnRefresh').addEventListener('click', async () => {
  const btn = $('btnRefresh');
  if (btn && btn.disabled) return;
  if (btn) btn.disabled = true;
  const icon = $('bgSyncIndicator');
  if (icon) icon.classList.remove('hidden');
  limpiarCachesLocales();
  mostrarToast('Sincronizando datos frescos en segundo plano...', 'info');
  try {
    await cargarDatosCompletos(true, true, true);
    mostrarToast(window._sincronizandoHistorico
      ? '✅ Datos del día actualizados. El histórico sigue descargándose en segundo plano.'
      : '✅ Datos actualizados correctamente', 'success');
  } catch (err) {
    mostrarToast('Error al sincronizar: ' + err.message, 'error');
  } finally {
    indicadorSincronizacion(estaActualizando);
    if (btn) btn.disabled = false;
  }
});
$('btnExtraLunch').addEventListener('click', mostrarModalExtraLunch);
if ($('btnNuevoRegistroManual')) $('btnNuevoRegistroManual').addEventListener('click', () => mostrarModalManual());
if ($('btnArchivar')) $('btnArchivar').addEventListener('click', iniciarArchivadoFirebase);

document.getElementById('extraLunchModal').addEventListener('click', e => {
  if (e.target === document.getElementById('extraLunchModal')) cerrarModal();
});
document.getElementById('justificarModal').addEventListener('click', e => {
  if (e.target === document.getElementById('justificarModal')) cerrarModalJustificar();
});
document.getElementById('manualRegistroModal').addEventListener('click', e => {
  if (e.target === document.getElementById('manualRegistroModal')) cerrarModalManual();
});
document.getElementById('eventoFuturoModal').addEventListener('click', e => {
  if (e.target === document.getElementById('eventoFuturoModal')) cerrarModalFuturos();
});

// Buscadores Debounced para optimización de rendimiento
const inputSearchAsistencia = $('searchAsistencia');
if (inputSearchAsistencia) {
  inputSearchAsistencia.addEventListener('input', debounce(() => {
    filtrarAsistenciaTabla();
  }, 250));
}
const inputSearchReportes = $('searchReportes');
if (inputSearchReportes) {
  inputSearchReportes.addEventListener('input', debounce(() => {
    const customSearch = $('searchReportesCustom');
    if (customSearch) customSearch.value = inputSearchReportes.value;
    filtrarReporteInteractivo();
  }, 250));
}
const inputSearchReportesCustom = $('searchReportesCustom');
if (inputSearchReportesCustom) {
  inputSearchReportesCustom.addEventListener('input', debounce(() => {
    const topSearch = $('searchReportes');
    if (topSearch) topSearch.value = inputSearchReportesCustom.value;
    filtrarReporteInteractivo();
  }, 250));
}

// Inicio
console.log("🛠️ Iniciando Panel Supervisor...");
setTimeout(hideSplash, 2800);
if (!window.FirebaseBackend) {
  console.error("❌ FirebaseBackend no cargado. Reintentando...");
}
verificarEstadoSupervisor();

// Eventos Login
if ($('supUser')) {
  $('supUser').addEventListener('keypress', e => { if (e.key === 'Enter') intentarLoginSupervisor(); });
  setTimeout(() => $('supUser').focus(), 500);
}
if ($('supPin')) {
  $('supPin').addEventListener('keypress', e => { if (e.key === 'Enter') intentarLoginSupervisor(); });
}

// Escuchar actualización de datos en segundo plano
let _actualizandoArchivadosSup = false;
window.addEventListener('archivadosActualizados', async () => {
  const sessionStr = localStorage.getItem('SUPERVISOR_SESSION');
  // Si hay una carga en curso, se encola una más para que tome el histórico recién descargado
  if (sessionStr && estaActualizando) { cargarDatosCompletos(false, true); return; }
  if (sessionStr && !_actualizandoArchivadosSup && !estaActualizando) {
    _actualizandoArchivadosSup = true;
    try {
      console.log("🔄 Actualizando dashboard con nuevos datos históricos...");
      // Cargar sin mostrar loader para que sea transparente al usuario
      const res = await jsonpRequest({ accion: 'obtenerDatosSupervisor', force: false });
      if (res && res.empleados) {
        // Preservar historial previamente cargado de colaboradores ya abiertos
        const mapHistCargado = new Map();
        const mapRegsCargados = new Map();
        (empCache || []).forEach(emp => {
          if (emp._historialCompletoCargado) {
            mapHistCargado.set(String(emp.id).trim(), true);
            mapRegsCargados.set(String(emp.id).trim(), emp.registros);
          }
        });

        empCache = (res.empleados || []).sort((a, b) => (a.nombre || '').localeCompare(b.nombre || '', 'es', { sensitivity: 'base' }));
        if (window.ReglasJornada) window.ReglasJornada.registrarHorarios(empCache);   // horarios especiales por persona
    actualizarSelectorGrupo();
        empCache.forEach(emp => {
          const empIdKey = String(emp.id).trim();
          if (mapHistCargado.has(empIdKey)) {
            emp._historialCompletoCargado = true;
            emp.registros = mapRegsCargados.get(empIdKey) || emp.registros;
          }
          if (emp.registros && emp.registros.length) {
            emp.registros.forEach(r => {
              if (r.fecha) r.fecha = normalizarFechaStr(r.fecha) || r.fecha;
            });
          }
        });
        if (res.empleadosEliminados) {
          window.empEliminadosCache = res.empleadosEliminados.sort((a, b) => (a.nombre || '').localeCompare(b.nombre || '', 'es', { sensitivity: 'base' }));
        }
        if (res.almuerzosExtra) window.almuerzosExtra = res.almuerzosExtra;
        if (res.solicitudesInvitados) window.solicitudesInvitados = res.solicitudesInvitados;

        if (panelActual === 'detalle' && window.idDetalleActual) {
          mostrarDetalle(window.idDetalleActual, window.indexPeriodoDetalleActual || 0, window.customInicioDetalleActual, window.customFinDetalleActual);
        } else {
          cargarPanelActual();
        }
      }
    } catch (e) {
      console.warn("Aviso actualizando datos de supervisor tras archivados:", e);
    } finally {
      setTimeout(() => { _actualizandoArchivadosSup = false; }, 5000);
    }
  }
});

// Asegurar que al hacer clic en cualquier parte del card se enfoque el input adecuado
if (document.querySelector('.login-card')) {
  document.querySelector('.login-card').addEventListener('click', () => {
    if ($('supUser') && !$('supUser').value) {
      $('supUser').focus();
    } else if ($('supPin')) {
      $('supPin').focus();
    }
  });
}
if ($('btnIngresarSup')) $('btnIngresarSup').addEventListener('click', intentarLoginSupervisor);
if ($('togglePin')) {
  $('togglePin').addEventListener('click', (e) => {
    e.stopPropagation(); // Evitar que el clic en el ojo desenfoque/enfoque raro
    const inp = $('supPin');
    const type = inp.getAttribute('type') === 'password' ? 'text' : 'password';
    inp.setAttribute('type', type);
    $('togglePin').classList.toggle('fa-eye');
    $('togglePin').classList.toggle('fa-eye-slash');
    inp.focus();
  });
}

// ============================================================
// CREADOR INTERACTIVO DE REPORTES CUSTOM
// Extraido a: JS/supervisor/supervisor_reportes_custom.js
// ============================================================
// ============================================================
// ACTUALIZACIÓN MASIVA DE EMPLEADOS (EXCEL, SHEETS, FORMULARIO)
// ============================================================
let _vistaPreviaMasivaCache = [];

window.actualizarKPIsOpciones = function () {
  const kpiEmp = $('kpiOpcTotalEmp');
  const kpiSup = $('kpiOpcTotalSupervisores');
  if (!kpiEmp && !kpiSup) return;

  const total = (empCache || []).filter(e => !window.esPersonalExterno(e) && !window.esPersonalPrueba(e)).length;
  const conRoles = (empCache || []).filter(e => !window.esPersonalExterno(e) && !window.esPersonalPrueba(e)).filter(e => {
    const id = String(e.id).trim();
    const rol = getSupervisorRole(e);
    return id === "1058" || rol !== 'EMPLEADO';
  }).length;

  if (kpiEmp) kpiEmp.textContent = total;
  if (kpiSup) kpiSup.textContent = conRoles;
};

window.cambiarSeccionOpciones = function (seccion) {
  const secPersonal = $('secOpcPersonal');
  const secRoles = $('secOpcRoles');
  const secSistema = $('secOpcSistema');
  const secAccesos = $('secOpcAccesos');
  const secConfig = $('secOpcConfig');
  if (secConfig) secConfig.style.display = seccion === 'config' ? 'block' : 'none';
  if (seccion === 'config' && typeof window.cargarConfigSistema === 'function') window.cargarConfigSistema();
  if (secAccesos) secAccesos.style.display = seccion === 'accesos' ? 'block' : 'none';
  if (seccion === 'accesos' && typeof window.cargarAccesosPestanas === 'function') window.cargarAccesosPestanas();

  if (seccion === 'desvincular') {
    if (secPersonal) secPersonal.style.display = 'block';
    if (secRoles) secRoles.style.display = 'none';
    if (secSistema) secSistema.style.display = 'none';
    window.cambiarModoGestion('desvincular');
  } else if (seccion === 'personal') {
    if (secPersonal) secPersonal.style.display = 'block';
    if (secRoles) secRoles.style.display = 'none';
    if (secSistema) secSistema.style.display = 'none';
    const contDesvincular = $('contModoDesvincular');
    if (contDesvincular && contDesvincular.style.display === 'block') {
      window.cambiarModoGestion('sheets');
    }
  } else {
    if (secPersonal) secPersonal.style.display = 'none';
    if (secRoles) {
      secRoles.style.display = (seccion === 'roles') ? 'block' : 'none';
      if (seccion === 'roles') {
        window.renderGestionRolesEmpleados();
      }
    }
    if (secSistema) {
      secSistema.style.display = (seccion === 'sistema') ? 'block' : 'none';
      if (seccion === 'sistema' && typeof window.cargarEstadoActualizacionForzada === 'function') {
        window.cargarEstadoActualizacionForzada();
      }
    }
  }

  document.querySelectorAll('.btn-sec-opc').forEach(btn => btn.classList.remove('active'));
  const btnActive = $('btnSec' + seccion.charAt(0).toUpperCase() + seccion.slice(1));
  if (btnActive) btnActive.classList.add('active');

  window.actualizarKPIsOpciones();
};

window.cambiarModoGestion = function (modo) {
  const contSheets = $('contModoSheets');
  const contManual = $('contModoManual');
  const contPasted = $('contModoPasted');
  const contEliminar = $('contModoEliminar');
  const contDesvincular = $('contModoDesvincular');

  if (contSheets) contSheets.style.display = modo === 'sheets' ? 'block' : 'none';
  if (contManual) contManual.style.display = modo === 'manual' ? 'block' : 'none';
  if (contPasted) contPasted.style.display = modo === 'pasted' ? 'block' : 'none';
  if (contEliminar) {
    contEliminar.style.display = modo === 'eliminar' ? 'block' : 'none';
    if (modo === 'eliminar') {
      window.renderGestionEliminacionEmpleados();
    }
  }
  if (contDesvincular) {
    contDesvincular.style.display = modo === 'desvincular' ? 'block' : 'none';
    if (modo === 'desvincular') {
      window.renderGestionDesvinculacion();
    }
  }

  // Actualizar estilos activos de los botones de pestaña dentro de la sección de personal
  document.querySelectorAll('#secOpcPersonal .tab-gestion').forEach(btn => {
    btn.style.background = 'transparent';
    btn.style.color = 'var(--g500)';
    btn.style.boxShadow = 'none';
  });

  let modoCapitalized = modo.charAt(0).toUpperCase() + modo.slice(1);
  const activeBtn = $('btnModo' + modoCapitalized);
  if (activeBtn) {
    activeBtn.style.background = 'white';
    if (modo === 'eliminar') activeBtn.style.color = '#e11d48';
    else if (modo === 'desvincular') activeBtn.style.color = '#7c3aed';
    else activeBtn.style.color = 'var(--g800)';
    activeBtn.style.boxShadow = 'var(--sh)';
  }

  // Sincronizar botón de la barra superior si se activa desvincular
  if (modo === 'desvincular') {
    document.querySelectorAll('.btn-sec-opc').forEach(btn => btn.classList.remove('active'));
    const btnSecDesv = $('btnSecDesvincular');
    if (btnSecDesv) btnSecDesv.classList.add('active');
  } else {
    const btnSecDesv = $('btnSecDesvincular');
    if (btnSecDesv && btnSecDesv.classList.contains('active')) {
      btnSecDesv.classList.remove('active');
      const btnSecPers = $('btnSecPersonal');
      if (btnSecPers) btnSecPers.classList.add('active');
    }
  }
};

// ============================================================
// GESTIÓN Y ASIGNACIÓN DE ROLES DE SEGURIDAD (ADMIN 1058)
// ============================================================
window.renderGestionRolesEmpleados = function () {
  const sel = document.getElementById('selRolEmpleado');
  if (!sel) return;

  const ordenados = (empCache || []).slice().sort((a, b) => (a.nombre || '').localeCompare(b.nombre || '', 'es', { sensitivity: 'base' }));

  let html = '<option value="">-- Selecciona un colaborador --</option>';
  ordenados.forEach(emp => {
    const id = String(emp.id).trim();
    const rol = getSupervisorRole(emp);
    let rolLabel = 'Empleado';
    if (rol === 'ADMIN_MASTER') rolLabel = '👑 Admin Master';
    else if (rol === 'SUPERVISOR_ADMIN') rolLabel = '👔 Sup. Admin';
    else if (rol === 'SUPERVISOR') rolLabel = '🛡️ Supervisor';

    html += `<option value="${escapeHtml(id)}">${escapeHtml(emp.nombre || id)} (ID: ${escapeHtml(id)}) - [${rolLabel}]</option>`;
  });

  sel.innerHTML = html;
  window.actualizarInfoRolSeleccionado();
  window.poblarTablaRolesActuales();
};

window.actualizarInfoRolSeleccionado = function () {
  const sel = document.getElementById('selRolEmpleado');
  if (!sel || !sel.value) return;

  const empId = String(sel.value).trim();
  const emp = empCache.find(e => String(e.id).trim() === empId);
  if (!emp) return;

  const rol = getSupervisorRole(emp);
  const radios = document.getElementsByName('rbNuevoRol');

  if (rol === 'ADMIN_MASTER') {
    radios.forEach(r => r.checked = false);
  } else if (rol === 'SUPERVISOR_ADMIN') {
    radios.forEach(r => { if (r.value === 'SUPERVISOR ADMIN') r.checked = true; });
  } else if (rol === 'SUPERVISOR') {
    radios.forEach(r => { if (r.value === 'SI') r.checked = true; });
  } else {
    radios.forEach(r => { if (r.value === 'NO') r.checked = true; });
  }
};

window.guardarAsignacionRol = async function (targetId = null, targetRol = null) {
  const isAdmin = (typeof esAdminMaster === 'function') ? esAdminMaster() : !!window.isMaster;
  if (!isAdmin) {
    mostrarToast('Solo el Administrador General (1058) puede asignar roles.', 'error');
    return;
  }

  const sel = document.getElementById('selRolEmpleado');
  const empId = targetId || (sel ? sel.value : null);

  if (!empId) {
    mostrarToast('Por favor, selecciona un colaborador para asignar rol.', 'warning');
    return;
  }

  if (String(empId).trim() === "1058") {
    mostrarToast('El Administrador General (1058) es permanente y su rol no se puede modificar.', 'warning');
    return;
  }

  let nuevoRol = targetRol;
  if (!nuevoRol) {
    const checkedRadio = document.querySelector('input[name="rbNuevoRol"]:checked');
    nuevoRol = checkedRadio ? checkedRadio.value : 'NO';
  }

  const emp = empCache.find(e => String(e.id).trim() === String(empId).trim());
  const nombreEmp = emp ? emp.nombre : `ID ${empId}`;

  let rolTexto = 'Empleado regular (sin permisos especiales)';
  if (nuevoRol === 'SUPERVISOR ADMIN') rolTexto = 'SUPERVISOR ADMIN (Acceso a Reportes, edición y registros manuales)';
  else if (nuevoRol === 'SI') rolTexto = 'SUPERVISOR (Turno y Operación)';

  if (!confirm(`¿Confirmas asignar el rol "${nuevoRol}" a "${nombreEmp}" (ID: ${empId})?\n\nNuevo Rol: ${rolTexto}`)) {
    return;
  }

  mostrarLoader(true);
  try {
    const res = await jsonpRequest({
      accion: 'actualizarEmpleado',
      empleadoId: empId,
      campo: 'supervisor',
      valor: nuevoRol
    });

    mostrarLoader(false);

    if (res && res.ok) {
      mostrarToast(`✅ Rol asignado exitosamente a "${nombreEmp}"`, 'success');
      if (emp) {
        emp.supervisor = nuevoRol;
      }
      window.renderGestionRolesEmpleados();
      if (typeof cargarDatosCompletos === 'function') {
        await cargarDatosCompletos(true, true);
      }
    } else {
      mostrarToast(res?.error || 'Error al guardar el rol en el servidor.', 'error');
    }
  } catch (err) {
    mostrarLoader(false);
    console.error("Error al guardar rol de empleado:", err);
    mostrarToast('Error de conexión al asignar el rol.', 'error');
  }
};

window.poblarTablaRolesActuales = function () {
  const tbody = document.getElementById('tbodyUsuariosConRoles');
  const cntEl = document.getElementById('cntUsuariosConRoles');
  if (!tbody) return;

  const conPrivilegios = (empCache || []).filter(e => {
    const id = String(e.id).trim();
    const rol = getSupervisorRole(e);
    return id === "1058" || rol !== 'EMPLEADO';
  });

  if (cntEl) cntEl.textContent = conPrivilegios.length;

  if (!conPrivilegios.length) {
    tbody.innerHTML = '<tr><td colspan="5" style="text-align:center; color:#5b6b82; padding:8px;">No hay usuarios con privilegios registrados.</td></tr>';
    return;
  }

  let html = '';
  conPrivilegios.forEach(emp => {
    const id = String(emp.id).trim();
    const rol = getSupervisorRole(emp);
    const is1058 = (id === "1058");

    let badge = '<span class="sup-badge-sup"><i class="fas fa-user-shield"></i> Supervisor</span>';
    if (rol === 'ADMIN_MASTER') {
      badge = '<span class="sup-badge-admin"><i class="fas fa-crown"></i> Admin Master</span>';
    } else if (rol === 'SUPERVISOR_ADMIN') {
      badge = '<span class="sup-badge-sup-admin"><i class="fas fa-user-tie"></i> Sup. Admin</span>';
    }

    let accionesHtml = '';
    if (is1058) {
      accionesHtml = '<span style="font-size:11px; color:#5b6b82; font-weight:600;">Permanente</span>';
    } else {
      accionesHtml = `
            <div style="display:flex; gap:4px; justify-content:center;">
              ${rol !== 'SUPERVISOR_ADMIN' ? `<button onclick="window.guardarAsignacionRol('${escapeHtml(id)}', 'SUPERVISOR ADMIN')" class="btn-delete-tiny" style="padding:2px 5px; font-size:11px; background:#eff6ff; color:#2563eb; border:1px solid #bfdbfe; border-radius:4px; cursor:pointer;" title="Hacer Supervisor Admin">Hacer Sup. Admin</button>` : ''}
              ${rol !== 'SUPERVISOR' ? `<button onclick="window.guardarAsignacionRol('${escapeHtml(id)}', 'SI')" class="btn-delete-tiny" style="padding:2px 5px; font-size:11px; background:#f0fdf4; color:#16a34a; border:1px solid #bbf7d0; border-radius:4px; cursor:pointer;" title="Cambiar a Supervisor Regular">Hacer Supervisor</button>` : ''}
              <button onclick="window.guardarAsignacionRol('${escapeHtml(id)}', 'NO')" class="btn-delete-tiny" style="padding:2px 5px; font-size:11px; background:#fef2f2; color:#dc2626; border:1px solid #fecaca; border-radius:4px; cursor:pointer;" title="Quitar todos los permisos">Quitar Rol</button>
            </div>
          `;
    }

    html += `
          <tr style="border-bottom:1px solid #f1f5f9;">
            <td style="font-weight:700; color:#334155;">#${escapeHtml(id)}</td>
            <td style="font-weight:600; color:#1e293b;">${escapeHtml(emp.nombre || '-')}</td>
            <td style="color:#64748b; font-size:11px;">${escapeHtml(emp.area || '-')}</td>
            <td>${badge}</td>
            <td style="text-align:center;">${accionesHtml}</td>
          </tr>
        `;
  });

  tbody.innerHTML = html;
};

function normalizarHeaderAKeyJS(header) {
  var clean = String(header).trim().toUpperCase();

  if (clean === "ID/CÉDULA" || clean === "ID/CEDULA" || clean === "ID" || clean === "CEDULA" || clean === "CÉDULA") return "id";
  if (clean === "NOMBRE COMPLETO" || clean === "NOMBRE") return "nombre";
  if (clean === "ÁREA" || clean === "AREA") return "area";
  if (clean === "CARGO") return "cargo";
  if (clean === "PIN") return "pin";
  if (clean === "SUPERVISOR (SI/NO)" || clean === "SUPERVISOR") return "supervisor";
  if (clean === "ACTIVO (SI/NO)" || clean === "ACTIVO") return "activo";
  if (clean === "URL FOTO" || clean === "FOTO" || clean === "FOTO URL" || clean === "FOTO_URL") return "foto_url";
  if (clean === "LATITUD BASE" || clean === "LATITUD" || clean === "BASELAT" || clean === "LATITUD_BASE") return "baseLat";
  if (clean === "LONGITUD BASE" || clean === "LONGITUD" || clean === "BASELNG" || clean === "LONGITUD_BASE") return "baseLng";
  if (clean === "FECHA NACIMIENTO" || clean === "FECHA_NACIMIENTO" || clean === "F. NACIMIENTO" || clean === "FECHANACIMIENTO") return "fechaNacimiento";

  // Normalizar encabezados personalizados a camelCase
  var conAcentos = "ÁÉÍÓÚÜÑáéíóúüñ";
  var sinAcentos = "AEIOUUNaeiouun";
  var h = "";
  for (var i = 0; i < clean.length; i++) {
    var char = clean.charAt(i);
    var idx = conAcentos.indexOf(char);
    h += idx !== -1 ? sinAcentos.charAt(idx) : char;
  }

  h = h.toLowerCase().replace(/[^a-z0-9_ ]/g, "");
  var parts = h.split(/[\s_]+/);
  var key = parts[0];
  for (var j = 1; j < parts.length; j++) {
    if (parts[j]) {
      key += parts[j].charAt(0).toUpperCase() + parts[j].slice(1);
    }
  }
  return key;
}

function renderVistaPreviaMasiva(empleados) {
  const tbody = $('tbodyVistaPreviaEmpleados');
  if (!tbody) return;

  if (!empleados || !empleados.length) {
    tbody.innerHTML = '';
    return;
  }

  // 1. Obtener todas las propiedades únicas (keys) presentes en todos los empleados
  const ignoreKeys = new Set([
    'registros', 'entradaHoy', 'salidaHoy', 'almuerzoHoy',
    'horaEntrada', 'horaSalida', 'horaEntradaMs', 'horaSalidaMs',
    'deviceToken', 'id_dispositivo'
  ]);
  const keysEncontradas = new Set();

  empleados.forEach(emp => {
    Object.keys(emp).forEach(key => {
      if (!key.startsWith('_') && !ignoreKeys.has(key)) {
        keysEncontradas.add(key);
      }
    });
  });

  // 2. Ordenar las columnas para que las estándar vayan primero y luego las custom
  const COLUMNAS_ORDENADAS = ['id', 'nombre', 'area', 'cargo', 'pin', 'id_dispositivo', 'supervisor', 'activo', 'foto_url', 'baseLat', 'baseLng', 'fechaNacimiento'];
  const finalKeys = [];

  COLUMNAS_ORDENADAS.forEach(k => {
    if (keysEncontradas.has(k)) {
      finalKeys.push(k);
      keysEncontradas.delete(k);
    }
  });

  keysEncontradas.forEach(k => {
    finalKeys.push(k);
  });

  // 3. Traducir keys a cabeceras en español
  const MAPA_COLUMNAS_ESTANDAR = {
    id: "ID / Cédula",
    nombre: "Nombre completo",
    area: "Área",
    cargo: "Cargo",
    pin: "PIN",
    id_dispositivo: "Dispositivo / Enlace Pagos",
    supervisor: "Supervisor",
    activo: "Activo",
    foto_url: "URL Foto",
    baseLat: "Latitud",
    baseLng: "Longitud",
    fechaNacimiento: "F. Nacimiento"
  };


  function keyToHeaderLabel(key) {
    if (MAPA_COLUMNAS_ESTANDAR[key]) return MAPA_COLUMNAS_ESTANDAR[key];
    return camelCaseToTitle(key);
  }

  // 4. Renderizar el thead dinámicamente
  const thead = tbody.closest('table').querySelector('thead');
  if (thead) {
    let headersHtml = '<tr>';
    finalKeys.forEach(key => {
      let styleAlign = '';
      if (key === 'supervisor' || key === 'activo') {
        styleAlign = ' style="text-align:center"';
      }
      headersHtml += `<th${styleAlign}>${escapeHtml(keyToHeaderLabel(key))}</th>`;
    });
    headersHtml += '</tr>';
    thead.innerHTML = headersHtml;
  }

  // 5. Renderizar el tbody dinámicamente
  tbody.innerHTML = empleados.map(emp => {
    let rowHtml = '<tr>';
    finalKeys.forEach(key => {
      let val = emp[key] !== undefined && emp[key] !== null ? emp[key] : '';

      let tdHtml = '';
      if (key === 'id') {
        tdHtml = `<td style="font-family:'Plus Jakarta Sans',sans-serif;font-weight:600;">${escapeHtml(val)}</td>`;
      } else if (key === 'nombre') {
        tdHtml = `<td><strong>${escapeHtml(val)}</strong></td>`;
      } else if (key === 'supervisor') {
        tdHtml = `<td style="text-align:center">${val === 'SI' ? '<span class="pill ok">SI</span>' : '<span class="pill dim">NO</span>'}</td>`;
      } else if (key === 'activo') {
        tdHtml = `<td style="text-align:center">${val === 'SI' ? '<span class="pill ok">Activo</span>' : '<span class="pill miss">Inactivo</span>'}</td>`;
      } else if (key === 'pin') {
        tdHtml = `<td style="font-family:'Fira Code',monospace;color:var(--g500);">${escapeHtml(val)}</td>`;
      } else if (key === 'baseLat' || key === 'baseLng') {
        tdHtml = `<td style="font-family:'Fira Code',monospace;font-size:11px;color:var(--g500);">${escapeHtml(val)}</td>`;
      } else if (key === 'foto_url') {
        tdHtml = `<td style="font-size:11px;color:var(--g500);max-width:120px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;" title="${escapeHtml(val)}">${escapeHtml(val)}</td>`;
      } else {
        // Personalizado
        tdHtml = `<td>${escapeHtml(val)}</td>`;
      }
      rowHtml += tdHtml;
    });
    rowHtml += '</tr>';
    return rowHtml;
  }).join('');
}

window.descargarBaseAGoogleSheetsActualizar = async function () {
  if (!empCache.length) {
    mostrarToast('No hay datos de empleados cargados.', 'warning');
    return;
  }

  mostrarLoader(true);
  try {
    // 1. Encontrar todas las propiedades únicas (keys) presentes en empCache
    const ignoreKeys = new Set([
      'registros', 'entradaHoy', 'salidaHoy', 'almuerzoHoy',
      'horaEntrada', 'horaSalida', 'horaEntradaMs', 'horaSalidaMs',
      'deviceToken', 'esSupervisor', 'creado'
    ]);

    const keysEncontradas = new Set();
    empCache.forEach(emp => {
      Object.keys(emp).forEach(key => {
        if (!key.startsWith('_') && !ignoreKeys.has(key)) {
          keysEncontradas.add(key);
        }
      });
    });

    // 2. Ordenar las columnas para que las estándar vayan primero y luego las custom
    const COLUMNAS_ORDENADAS = ['id', 'nombre', 'area', 'cargo', 'pin', 'id_dispositivo', 'supervisor', 'activo', 'foto_url', 'baseLat', 'baseLng', 'fechaNacimiento', 'authExtras'];
    const finalKeys = [];

    COLUMNAS_ORDENADAS.forEach(k => {
      if (keysEncontradas.has(k)) {
        finalKeys.push(k);
        keysEncontradas.delete(k);
      }
    });

    keysEncontradas.forEach(k => {
      finalKeys.push(k);
    });

    // 3. Traducir keys a cabeceras en español
    const MAPA_HEADER_LABEL = {
      id: "ID / Cédula",
      nombre: "Nombre completo",
      area: "Área",
      cargo: "Cargo",
      pin: "PIN",
      id_dispositivo: "Dispositivo / Enlace Pagos",
      supervisor: "Supervisor (SI/NO)",
      activo: "Activo (SI/NO)",
      foto_url: "URL Foto",
      baseLat: "Latitud Base",
      baseLng: "Longitud Base",
      fechaNacimiento: "Fecha Nacimiento",
      authExtras: "Autorizar Extras (SI/NO)"
    };


    function keyToHeaderLabel(key) {
      if (MAPA_HEADER_LABEL[key]) return MAPA_HEADER_LABEL[key];
      return camelCaseToTitle(key);
    }

    const encabezados = finalKeys.map(k => keyToHeaderLabel(k));

    // 4. Mapear los empleados con solo estas propiedades
    const empleadosSheets = empCache.map(emp => {
      const empObj = {};
      finalKeys.forEach(k => {
        empObj[k] = emp[k] !== undefined && emp[k] !== null ? emp[k] : '';
      });
      return empObj;
    });

    const res = await jsonpRequest({
      accion: 'escribirHojaActualizar',
      empleados: JSON.stringify(empleadosSheets),
      columnas: JSON.stringify(finalKeys),
      encabezados: JSON.stringify(encabezados)
    });

    mostrarLoader(false);
    if (res && res.ok) {
      if (res.url) {
        mostrarToast('¡Base de datos descargada con éxito! <a href="' + res.url + '" target="_blank" style="text-decoration:underline;color:white;font-weight:bold;margin-left:6px;">Abrir Hoja ACTUALIZAR <i class="fas fa-external-link-alt"></i></a>', 'success');
      } else {
        mostrarToast('¡Base de datos descargada con éxito a la hoja "ACTUALIZAR"!', 'success');
      }
    } else {
      mostrarToast(res?.error || 'Error al descargar a Google Sheets.', 'error');
    }
  } catch (err) {
    mostrarLoader(false);
    mostrarToast('Error de red al conectar con Google Sheets: ' + err.message, 'error');
  }
};

window.leerEImportarDesdeGoogleSheetsActualizar = async function () {
  mostrarLoader(true);
  try {
    const res = await jsonpRequest({
      accion: 'leerHojaActualizar'
    });

    mostrarLoader(false);
    if (res && res.ok && res.empleados) {
      const empleados = res.empleados;
      _vistaPreviaMasivaCache = empleados;

      const tbody = $('tbodyVistaPreviaEmpleados');
      const container = $('vistaPreviaEmpleadosContainer');
      const countEl = $('countVistaPrevia');

      if (!empleados.length) {
        mostrarToast('La hoja "ACTUALIZAR" no contiene registros válidos.', 'warning');
        if (container) container.style.display = 'none';
        return;
      }

      renderVistaPreviaMasiva(empleados);

      if (countEl) countEl.textContent = empleados.length;
      if (container) container.style.display = 'block';

      mostrarToast(`Importado desde Sheets: ${empleados.length} registros cargados en vista previa. ¡Verifícalos y presiona "Guardar Personal"!`, 'success');
    } else {
      mostrarToast(res?.error || 'Error al leer la hoja "ACTUALIZAR" de Google Sheets.', 'error');
    }
  } catch (err) {
    mostrarLoader(false);
    mostrarToast('Error de red al conectar con Google Sheets: ' + err.message, 'error');
  }
};

window.agregarEmpleadoDesdeFormulario = function () {
  const id = $('frmEmpId').value.trim();
  const nombre = $('frmEmpNombre').value.trim();
  const area = $('frmEmpArea').value.trim();
  const cargo = $('frmEmpCargo').value.trim();
  const pin = $('frmEmpPin').value.trim();
  const supervisor = $('frmEmpSup').value;
  const activo = $('frmEmpActivo').value;

  if (!id || !nombre || !area || !cargo || !pin) {
    mostrarToast('Por favor, complete todos los campos obligatorios (*).', 'warning');
    return;
  }

  if (pin.length !== 4 || isNaN(pin)) {
    mostrarToast('La contraseña debe tener exactamente 4 dígitos numéricos.', 'warning');
    return;
  }

  const empObj = {
    id: id,
    nombre: nombre,
    area: area,
    cargo: cargo,
    pin: pin,
    supervisor: supervisor,
    activo: activo
  };

  // Evitar duplicados locales en el caché de vista previa
  const idxExistente = _vistaPreviaMasivaCache.findIndex(e => e.id === id);
  if (idxExistente > -1) {
    _vistaPreviaMasivaCache[idxExistente] = empObj;
    mostrarToast('Empleado actualizado en la lista de vista previa.', 'info');
  } else {
    _vistaPreviaMasivaCache.push(empObj);
    mostrarToast('Empleado agregado a la lista de vista previa.', 'success');
  }

  // Renderizar vista previa
  const tbody = $('tbodyVistaPreviaEmpleados');
  const container = $('vistaPreviaEmpleadosContainer');
  const countEl = $('countVistaPrevia');

  renderVistaPreviaMasiva(_vistaPreviaMasivaCache);

  if (countEl) countEl.textContent = _vistaPreviaMasivaCache.length;
  if (container) container.style.display = 'block';

  // Limpiar formulario para permitir ingresar otro
  $('frmEmpId').value = '';
  $('frmEmpNombre').value = '';
  $('frmEmpArea').value = '';
  $('frmEmpCargo').value = '';
  $('frmEmpPin').value = '';
  $('frmEmpSup').value = 'NO';
  $('frmEmpActivo').value = 'SI';
};

window.parsearPegadoMasivo = function (texto) {
  if (!texto || !texto.trim()) return [];
  const lineas = texto.split(/\r?\n/).map(l => l.trim()).filter(l => l.length > 0);
  if (lineas.length === 0) return [];

  let primerLinea = lineas[0].toLowerCase();
  let esEncabezado = primerLinea.includes('cedula') || primerLinea.includes('id') || primerLinea.includes('nombre') || primerLinea.includes('pin') || primerLinea.includes('cargo') || primerLinea.includes('area');

  let inicio = esEncabezado ? 1 : 0;
  let empleados = [];

  // Detección de separador
  let sep = '\t';
  if (lineas[0].includes('\t')) sep = '\t';
  else if (lineas[0].includes(';')) sep = ';';
  else if (lineas[0].includes(',')) sep = ',';

  let keys = ['id', 'nombre', 'area', 'cargo', 'pin', 'supervisor', 'activo', 'foto_url', 'baseLat', 'baseLng', 'fechaNacimiento'];

  if (esEncabezado) {
    const headers = lineas[0].split(sep).map(h => h.trim());
    const parsedKeys = headers.map(h => normalizarHeaderAKeyJS(h));
    // Validar que al menos existan id y nombre
    if (parsedKeys.includes('id') && parsedKeys.includes('nombre')) {
      keys = parsedKeys;
    } else {
      // No es un encabezado de columnas válido, tratar la primera línea como datos
      esEncabezado = false;
      inicio = 0;
    }
  }

  const idxId = keys.indexOf('id');
  const idxNombre = keys.indexOf('nombre');

  for (let i = inicio; i < lineas.length; i++) {
    const linea = lineas[i];
    let celdas = linea.split(sep).map(c => c.trim());
    if (celdas.length < 2) continue; // Mínimo ID y Nombre

    const empIdVal = celdas[idxId !== -1 ? idxId : 0];
    const empNombreVal = celdas[idxNombre !== -1 ? idxNombre : 1];
    if (!empIdVal || !empNombreVal) continue;

    const emp = {};
    for (let colIdx = 0; colIdx < keys.length; colIdx++) {
      const key = keys[colIdx];
      if (!key) continue;

      let val = celdas[colIdx] !== undefined ? celdas[colIdx] : '';

      if (key === 'supervisor') {
        val = String(val).toUpperCase() === 'SI' ? 'SI' : 'NO';
      } else if (key === 'activo') {
        val = String(val).toUpperCase() === 'NO' ? 'NO' : 'SI';
      }
      emp[key] = val;
    }
    empleados.push(emp);
  }
  return empleados;
};

window.procesarVistaPreviaMasiva = function () {
  const txt = $('txtMasivoEmpleados').value;
  if (!txt || !txt.trim()) {
    mostrarToast('Por favor, pega algunos datos antes de previsualizar.', 'warning');
    return;
  }

  const empleados = window.parsearPegadoMasivo(txt);
  _vistaPreviaMasivaCache = empleados;

  const tbody = $('tbodyVistaPreviaEmpleados');
  const container = $('vistaPreviaEmpleadosContainer');
  const countEl = $('countVistaPrevia');

  if (!empleados.length) {
    mostrarToast('No se pudieron parsear los datos. Verifique el formato.', 'error');
    if (container) container.style.display = 'none';
    return;
  }

  renderVistaPreviaMasiva(empleados);

  if (countEl) countEl.textContent = empleados.length;
  if (container) container.style.display = 'block';

  mostrarToast(`Vista previa cargada con ${empleados.length} registros.`, 'success');
};

window.limpiarVistaPreviaMasiva = function () {
  const txtArea = $('txtMasivoEmpleados');
  if (txtArea) txtArea.value = '';

  const tbody = $('tbodyVistaPreviaEmpleados');
  if (tbody) tbody.innerHTML = '';
  const container = $('vistaPreviaEmpleadosContainer');
  if (container) container.style.display = 'none';
  _vistaPreviaMasivaCache = [];
  mostrarToast('Área de trabajo y vista previa limpiadas.', 'info');
};

window.guardarMasivoEmpleados = async function () {
  if (!_vistaPreviaMasivaCache.length) {
    const txt = $('txtMasivoEmpleados')?.value;
    if (txt && txt.trim()) {
      _vistaPreviaMasivaCache = window.parsearPegadoMasivo(txt);
    }
  }

  if (!_vistaPreviaMasivaCache.length) {
    mostrarToast('No hay datos válidos para guardar.', 'warning');
    return;
  }

  if (!confirm(`¿Estás seguro de guardar/actualizar MASIVAMENTE ${_vistaPreviaMasivaCache.length} empleados en Firebase?\n\nEsta acción modificará la base de datos de personal.`)) {
    return;
  }

  mostrarLoader(true);
  try {
    const res = await jsonpRequest({
      accion: 'actualizarMasivoEmpleados',
      empleados: JSON.stringify(_vistaPreviaMasivaCache)
    });

    mostrarLoader(false);
    if (res && res.ok) {
      mostrarToast(`¡Personal actualizado con éxito! ${res.procesados} registros guardados.`, 'success');

      const txtArea = $('txtMasivoEmpleados');
      if (txtArea) txtArea.value = '';

      const tbody = $('tbodyVistaPreviaEmpleados');
      if (tbody) tbody.innerHTML = '';
      const container = $('vistaPreviaEmpleadosContainer');
      if (container) container.style.display = 'none';
      _vistaPreviaMasivaCache = [];

      limpiarCachesLocales();
      cargarDatosCompletos(true, true);
    } else {
      mostrarToast(res?.error || 'Error al guardar los datos de empleados.', 'error');
    }
  } catch (err) {
    mostrarLoader(false);
    mostrarToast('Error de red al enviar la actualización masiva: ' + err.message, 'error');
  }
};

window.triggerPhotoUpload = function (empleadoId) {
  const isAdmin = (typeof esAdminMaster === 'function') ? esAdminMaster() : !!window.isMaster;
  if (!isAdmin) {
    mostrarToast('Solo el administrador puede cambiar las fotos de los empleados.', 'error');
    return;
  }

  let fileInput = document.getElementById('hiddenPhotoInput');
  if (!fileInput) {
    fileInput = document.createElement('input');
    fileInput.type = 'file';
    fileInput.id = 'hiddenPhotoInput';
    fileInput.accept = 'image/*';
    fileInput.style.display = 'none';
    document.body.appendChild(fileInput);

    fileInput.addEventListener('change', async (event) => {
      const file = event.target.files[0];
      if (!file) return;

      mostrarLoader(true);

      try {
        const reader = new FileReader();
        reader.onload = function (e) {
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
                empleadoId: fileInput.dataset.empleadoId,
                campo: 'foto_url',
                valor: base64Str
              });

              if (res.ok) {
                mostrarToast('Foto actualizada correctamente', 'success');
                mostrarLoader(false);
                cargarDatosCompletos(false, true).then(() => {
                  if (panelActual === 'detalle') mostrarDetalle(fileInput.dataset.empleadoId);
                });
              } else {
                mostrarToast(res.error || 'Error al guardar la foto', 'error');
              }
            } catch (err) {
              mostrarToast('Error de red al guardar la foto', 'error');
            } finally {
              mostrarLoader(false);
            }
          };
          img.src = e.target.result;
        };
        reader.readAsDataURL(file);
      } catch (err) {
        mostrarToast('Error procesando imagen', 'error');
        mostrarLoader(false);
      }
    });
  }

  fileInput.dataset.empleadoId = empleadoId;
  fileInput.click();
};

// ============================================================
// CONTROL DE EMERGENCIAS Y SIMULACROS EN SUPERVISOR
// Extraido a: JS/supervisor/supervisor_emergencias.js
// ============================================================
// ============================================================
// GESTIÓN Y ELIMINACIÓN DE EMPLEADOS (INDIVIDUAL Y MASIVA)
// ============================================================

// Renderizar la lista de colaboradores en el panel de eliminación
window.renderGestionEliminacionEmpleados = function () {
  const selInd = document.getElementById('selEliminarIndividual');
  const listContainer = document.getElementById('listaEliminarCheckboxesContainer');
  if (!selInd || !listContainer) return;

  const mapTodos = new Map();
  (empCache || []).forEach(e => {
    const id = String(e.id || '').trim();
    if (id) {
      const inactivo = (e.estado === 'INACTIVO' || e.activo === 'NO' || e.activo === false || String(e.activo || '').toUpperCase() === 'NO');
      mapTodos.set(id, { ...e, esInactivo: inactivo });
    }
  });
  (window.empEliminadosCache || []).forEach(e => {
    const id = String(e.id || '').trim();
    if (id && !mapTodos.has(id)) {
      mapTodos.set(id, { ...e, esInactivo: true, nombre: e.nombre || `Colaborador (${id})`, area: e.area || 'Inactivo / Eliminado' });
    }
  });

  const todos = Array.from(mapTodos.values());
  const activos = todos.filter(x => !x.esInactivo).sort((a, b) => (a.nombre || '').localeCompare(b.nombre || '', 'es', { sensitivity: 'base' }));
  const inactivos = todos.filter(x => x.esInactivo).sort((a, b) => (a.nombre || '').localeCompare(b.nombre || '', 'es', { sensitivity: 'base' }));

  // 1. Dropdown Individual
  let optsHtml = '<option value="">-- Seleccionar colaborador a eliminar --</option>';
  if (inactivos.length > 0) {
    optsHtml += `<optgroup label="⚠️ Inactivos / Borrados en Base (${inactivos.length})">`;
    optsHtml += inactivos.map(e => `<option value="${e.id}">⚠️ [INACTIVO] ${escapeHtml(e.nombre)} (ID: ${escapeHtml(e.id)} - Área: ${escapeHtml(e.area || '—')})</option>`).join('');
    optsHtml += `</optgroup>`;
  }
  if (activos.length > 0) {
    optsHtml += `<optgroup label="Colaboradores Activos (${activos.length})">`;
    optsHtml += activos.map(e => `<option value="${e.id}">${escapeHtml(e.nombre)} (ID: ${escapeHtml(e.id)} - Área: ${escapeHtml(e.area || '—')})</option>`).join('');
    optsHtml += `</optgroup>`;
  }
  selInd.innerHTML = optsHtml;

  // 2. Lista con Checkboxes para Selección Múltiple
  const listaOrdenada = [...inactivos, ...activos];
  let chkHtml = listaOrdenada.map(e => `
        <label class="item-eliminar-emp" data-text="${escapeHtml((e.nombre + ' ' + e.id + ' ' + (e.area || '')).toLowerCase())}" style="display:flex; align-items:center; justify-content:space-between; padding:6px 8px; border-bottom:1px solid #f1f5f9; cursor:pointer; font-size:11.5px; transition:background 0.15s;">
          <div style="display:flex; align-items:center; gap:8px;">
            <input type="checkbox" class="chk-eliminar-item" value="${e.id}" onchange="actualizarConteoEliminarSeleccionados()" style="cursor:pointer;">
            <strong style="color:#1e293b;">${e.esInactivo ? '<span style="color:#e11d48; margin-right:4px;">⚠️</span>' : ''}${escapeHtml(e.nombre)}</strong>
          </div>
          <div style="display:flex; align-items:center; gap:6px;">
            <span style="background:#f1f5f9; color:#64748b; padding:1px 6px; border-radius:4px; font-size:11px; font-weight:600;">ID: ${escapeHtml(e.id)}</span>
            <span style="background:${e.esInactivo ? '#fee2e2' : '#e0f2fe'}; color:${e.esInactivo ? '#b91c1c' : '#0369a1'}; padding:1px 6px; border-radius:4px; font-size:11px; font-weight:600;">${escapeHtml(e.esInactivo ? 'Inactivo en Base' : (e.area || '—'))}</span>
          </div>
        </label>
      `).join('');

  listContainer.innerHTML = chkHtml || '<div style="padding:10px; font-size:11px; color:#5b6b82; text-align:center;">No hay colaboradores registrados</div>';
  window.actualizarConteoEliminarSeleccionados();
};

// Actualizar el contador de checkboxes seleccionados
window.actualizarConteoEliminarSeleccionados = function () {
  const checkedCount = document.querySelectorAll('.chk-eliminar-item:checked').length;
  const cntSpan = document.getElementById('cntEliminarEmpSel');
  if (cntSpan) cntSpan.innerText = checkedCount;
};

// Toggle para Seleccionar Todos los visibles
window.toggleSeleccionarTodosEliminar = function (checked) {
  const items = document.querySelectorAll('.item-eliminar-emp');
  items.forEach(item => {
    if (item.style.display !== 'none') {
      const chk = item.querySelector('.chk-eliminar-item');
      if (chk) chk.checked = checked;
    }
  });
  window.actualizarConteoEliminarSeleccionados();
};

// Filtrar lista de checkboxes
window.filtrarListaEliminarEmp = function () {
  const input = document.getElementById('srchEliminarEmp');
  if (!input) return;
  const query = input.value.toLowerCase().trim();
  const items = document.querySelectorAll('.item-eliminar-emp');
  items.forEach(item => {
    const text = item.getAttribute('data-text') || '';
    item.style.display = text.includes(query) ? 'flex' : 'none';
  });
};

// Eliminar Empleado Individual desde Selector Combo u otro lugar
window.eliminarEmpleadoSeleccionadoCombo = function () {
  const sel = document.getElementById('selEliminarIndividual');
  if (!sel || !sel.value) {
    mostrarToast('Por favor, selecciona un colaborador para eliminar', 'warning');
    return;
  }
  window.eliminarEmpleadoIndividual(sel.value);
};

async function ejecutarEliminarEmpleadoBackend(params) {
  if (window.FirebaseBackend && window.FirebaseBackend.eliminarEmpleadoDefinitivo) {
    return await window.FirebaseBackend.eliminarEmpleadoDefinitivo(params);
  }
  return await jsonpRequest({ accion: 'eliminarEmpleadoDefinitivo', ...params });
}

window.eliminarEmpleadoIndividual = async function (empleadoId) {
  if (!empleadoId) return;
  const emp = (empCache || []).find(e => String(e.id) === String(empleadoId))
    || (window.empEliminadosCache || []).find(e => String(e.id) === String(empleadoId));
  const nombreEmp = emp ? emp.nombre : `ID ${empleadoId}`;

  if (!confirm(`⚠️ ALERTA DE ELIMINACIÓN:\n\n¿Estás seguro de eliminar definitivamente a "${nombreEmp}" (ID: ${empleadoId})?\n\nEsta acción removerá el registro de Firebase y Google Sheets.`)) {
    return;
  }

  mostrarLoader(true);
  try {
    const res = await ejecutarEliminarEmpleadoBackend({ empleadoId: empleadoId });
    mostrarLoader(false);

    if (res && res.ok) {
      window.mostrarModalResultadoEliminacion(res);
      if (typeof cargarDatosCompletos === 'function') {
        await cargarDatosCompletos(true, true);
      }
      if (typeof cargarDirectorio === 'function') {
        cargarDirectorio();
      }
      window.renderGestionEliminacionEmpleados();
    } else {
      mostrarToast(res.error || 'Error al eliminar el colaborador', 'error');
    }
  } catch (err) {
    mostrarLoader(false);
    console.error("Error al eliminar empleado:", err);
    mostrarToast('Error al procesar la eliminación', 'error');
  }
};

// Eliminar Empleados Masivamente desde Checkboxes
window.eliminarEmpleadosSeleccionadosCheckboxes = function () {
  window.eliminarEmpleadosMasivo();
};

window.eliminarEmpleadosMasivo = async function () {
  const checkedBoxes = Array.from(document.querySelectorAll('.chk-eliminar-item:checked'));
  if (checkedBoxes.length === 0) {
    mostrarToast('Por favor, selecciona al menos un colaborador para eliminar', 'warning');
    return;
  }

  const ids = checkedBoxes.map(chk => chk.value);
  if (!confirm(`⚠️ ALERTA DE ELIMINACIÓN MASIVA:\n\n¿Estás seguro de eliminar definitivamente a ${ids.length} colaborador(es)?\n\nEsta acción no se puede deshacer.`)) {
    return;
  }

  mostrarLoader(true);
  try {
    const res = await ejecutarEliminarEmpleadoBackend({ empleadoIds: ids.join(',') });
    mostrarLoader(false);

    if (res && res.ok) {
      window.mostrarModalResultadoEliminacion(res);
      if (typeof cargarDatosCompletos === 'function') {
        await cargarDatosCompletos(true, true);
      }
      if (typeof cargarDirectorio === 'function') {
        cargarDirectorio();
      }
      window.renderGestionEliminacionEmpleados();
    } else {
      mostrarToast(res.error || 'Error al eliminar los colaboradores', 'error');
    }
  } catch (err) {
    mostrarLoader(false);
    console.error("Error al eliminar colaboradores masivo:", err);
    mostrarToast('Error al procesar la eliminación masiva', 'error');
  }
};

// Modal de Respuesta con Resultado de Eliminación
window.mostrarModalResultadoEliminacion = function (res) {
  let oldModal = document.getElementById('modalResultadoEliminacion');
  if (oldModal) oldModal.remove();

  let count = res.totalEliminados || 0;
  let detalles = res.detalles || [];
  let detallesHtml = detalles.map(d => `<li style="padding:4px 0; border-bottom:1px solid #f1f5f9;"><strong>${escapeHtml(d.nombre || d.id)}</strong> (ID: ${escapeHtml(d.id)})</li>`).join('');

  let html = `
        <div id="modalResultadoEliminacion" class="modal-overlay">
          <div class="modal-container" style="max-width:440px; border-top:4px solid #e11d48;">
            <div class="modal-header" style="background:#fff1f2;">
              <h3 class="modal-title" style="color:#be123c;"><i class="fas fa-trash-alt" style="color:#e11d48;"></i> Resultado de Eliminación</h3>
              <button class="modal-close" onclick="document.getElementById('modalResultadoEliminacion').remove()">&times;</button>
            </div>
            <div class="modal-body" style="padding:16px;">
              <div style="display:flex; align-items:center; gap:10px; background:#f0fdf4; border:1px solid #bbf7d0; padding:10px 12px; border-radius:8px; margin-bottom:12px;">
                <i class="fas fa-check-circle" style="color:#16a34a; font-size:20px;"></i>
                <div style="font-size:12.5px; color:#166534; font-weight:600;">${escapeHtml(res.mensaje || `Se procesó la eliminación de ${count} colaborador(es).`)}</div>
              </div>
              <div style="font-size:11.5px; font-weight:700; color:#334155; margin-bottom:6px;">Colaboradores eliminados (${count}):</div>
              <ul style="max-height:160px; overflow-y:auto; font-size:11.5px; color:#475569; padding-left:16px; margin:0 0 12px 0; background:#f8fafc; border:1px solid #e2e8f0; border-radius:6px; padding:8px 12px;">
                ${detallesHtml || '<li>Operación completada exitosamente.</li>'}
              </ul>
            </div>
            <div class="modal-footer">
              <button class="btn-primary-modal" onclick="document.getElementById('modalResultadoEliminacion').remove()" style="background:#e11d48;">Entendido</button>
            </div>
          </div>
        </div>
      `;

  document.body.insertAdjacentHTML('beforeend', html);
};

// ============================================================
// MÓDULO DE DESVINCULACIÓN DE PERSONAL (HOJA "DESVINCULADOS")
// ============================================================

window.renderGestionDesvinculacion = function () {
  const txtFecha = document.getElementById('txtFechaDesvinculacion');
  if (txtFecha && !txtFecha.value) {
    txtFecha.value = new Date().toISOString().split('T')[0];
  }

  window.actualizarDropdownDesvincular();
  window.cargarHistorialDesvinculados();
};

window.actualizarDropdownDesvincular = function () {
  const sel = document.getElementById('selDesvincularColaborador');
  if (!sel) return;

  const valActual = sel.value;

  // Map para unificar colaboradores de empCache, window.empEliminadosCache y window._cacheDesvinculados
  const mapColabs = new Map();

  (empCache || []).forEach(e => {
    const id = String(e.id || '').trim();
    if (!id) return;
    const inactivo = (e.estado === 'INACTIVO' || e.activo === 'NO' || e.activo === false || String(e.activo || '').toUpperCase() === 'NO' || !!e.esEliminado);
    mapColabs.set(id, {
      ...e,
      esInactivo: inactivo,
      nombre: e.nombre || 'Sin nombre',
      area: e.area || 'Sin área'
    });
  });

  (window.empEliminadosCache || []).forEach(e => {
    const id = String(e.id || '').trim();
    if (!id) return;
    if (!mapColabs.has(id)) {
      mapColabs.set(id, {
        ...e,
        esInactivo: true,
        nombre: e.nombre || `Colaborador (${id})`,
        area: e.area || 'Inactivo / Eliminado'
      });
    } else {
      const exist = mapColabs.get(id);
      mapColabs.set(id, {
        ...exist,
        ...e,
        esInactivo: true
      });
    }
  });

  (window._cacheDesvinculados || []).forEach(e => {
    const id = String(e.id || '').trim();
    if (!id) return;
    if (!mapColabs.has(id)) {
      mapColabs.set(id, {
        ...e,
        esInactivo: true,
        nombre: e.nombre || `Colaborador (${id})`,
        area: e.area || (e.origen === 'ARCHIVADO' ? 'Archivado en DESVINCULADOS' : 'Inactivo / Eliminado')
      });
    }
  });

  const todos = Array.from(mapColabs.values());
  const activos = todos.filter(x => !x.esInactivo).sort((a, b) => (a.nombre || '').localeCompare(b.nombre || '', 'es', { sensitivity: 'base' }));
  const inactivos = todos.filter(x => x.esInactivo).sort((a, b) => (a.nombre || '').localeCompare(b.nombre || '', 'es', { sensitivity: 'base' }));

  let html = '<option value="">-- Selecciona un colaborador --</option>';

  if (inactivos.length > 0) {
    html += `<optgroup label="⚠️ Colaboradores Inactivos / Borrados en Base (${inactivos.length})">`;
    inactivos.forEach(e => {
      const id = String(e.id || '').trim();
      html += `<option value="${id}">⚠️ [INACTIVO/BORRADO] ${escapeHtml(e.nombre)} (ID: ${escapeHtml(id)} - ${escapeHtml(e.area || 'Inactivo')})</option>`;
    });
    html += `</optgroup>`;
  }

  if (activos.length > 0) {
    html += `<optgroup label="Colaboradores Activos (${activos.length})">`;
    activos.forEach(e => {
      const id = String(e.id || '').trim();
      html += `<option value="${id}">${escapeHtml(e.nombre)} (ID: ${escapeHtml(id)} - ${escapeHtml(e.area || 'Sin área')})</option>`;
    });
    html += `</optgroup>`;
  }

  sel.innerHTML = html;
  if (valActual) sel.value = valActual;
};

window.actualizarResumenDesvinculacion = function (empleadoId) {
  const resumenBox = document.getElementById('resumenDesvinculacionBox');
  if (!resumenBox) return;

  const id = String(empleadoId || '').trim();
  if (!id) {
    resumenBox.innerHTML = `
          <div style="text-align:center; padding:15px; color:#5b6b82;">
            <i class="fas fa-user" style="font-size:24px; margin-bottom:6px; display:block;"></i>
            Selecciona un colaborador para previsualizar sus datos.
          </div>
        `;
    return;
  }

  let e = (empCache || []).find(x => String(x.id).trim() === id);
  let esInactivo = false;
  if (!e && window.empEliminadosCache) {
    e = window.empEliminadosCache.find(x => String(x.id).trim() === id);
    esInactivo = true;
  } else if (e) {
    esInactivo = (e.estado === 'INACTIVO' || e.activo === 'NO' || e.activo === false || String(e.activo || '').toUpperCase() === 'NO' || !!e.esEliminado);
  }
  if (!e && window._cacheDesvinculados) {
    e = window._cacheDesvinculados.find(x => String(x.id).trim() === id);
    esInactivo = true;
  }

  if (!e) {
    resumenBox.innerHTML = `
          <div style="text-align:center; padding:15px; color:#ef4444;">
            <i class="fas fa-exclamation-circle" style="font-size:24px; margin-bottom:6px; display:block;"></i>
            Colaborador no encontrado en la base local.
          </div>
        `;
    return;
  }

  const fotoHtml = e.foto_url
    ? `<img src="${escapeHtml(e.foto_url)}" style="width:48px; height:48px; border-radius:50%; object-fit:cover; border:2px solid ${esInactivo ? '#e11d48' : '#7c3aed'};">`
    : `<div style="width:48px; height:48px; border-radius:50%; background:${esInactivo ? '#fee2e2' : '#ede9fe'}; color:${esInactivo ? '#b91c1c' : '#7c3aed'}; display:flex; align-items:center; justify-content:center; font-size:18px; font-weight:800;">${(e.nombre || 'U').charAt(0)}</div>`;

  const cantRegs = (e.registros || []).length || (e.totalRegs || 0);

  resumenBox.innerHTML = `
        <div style="display:flex; align-items:center; gap:12px; margin-bottom:10px;">
          ${fotoHtml}
          <div>
            <div style="font-size:14px; font-weight:800; color:#1e293b;">${escapeHtml(e.nombre)}</div>
            <div style="font-size:11.5px; color:#64748b; display:flex; gap:6px; flex-wrap:wrap; margin-top:2px;">
              <span style="background:#f1f5f9; padding:1px 6px; border-radius:4px; font-weight:600;">ID: ${escapeHtml(e.id)}</span>
              ${e.cedula ? `<span style="background:#f1f5f9; padding:1px 6px; border-radius:4px; font-weight:600;">C.I.: ${escapeHtml(e.cedula)}</span>` : ''}
              <span style="background:#e0f2fe; color:#0369a1; padding:1px 6px; border-radius:4px; font-weight:600;">${escapeHtml(e.area || 'Sin área')}</span>
            </div>
          </div>
        </div>
        <div style="display:grid; grid-template-columns: 1fr 1fr; gap:6px; font-size:11px; background:#f8fafc; padding:8px 10px; border-radius:8px; border:1px solid #f1f5f9;">
          <div><strong>Cargo:</strong> ${escapeHtml(e.cargo || '—')}</div>
          <div><strong>Rol App:</strong> ${escapeHtml(e.supervisor || e.rol || 'EMPLEADO')}</div>
          <div><strong>Registros en Base:</strong> <span style="color:#4338ca; font-weight:700;">${cantRegs} registros</span></div>
          <div><strong>Estado:</strong> 
            ${esInactivo
      ? `<span style="color:#b91c1c; font-weight:800; background:#fee2e2; padding:1px 6px; border-radius:4px;"><i class="fas fa-user-slash"></i> Inactivo / Borrado en base</span>`
      : `<span style="color:#16a34a; font-weight:800; background:#dcfce7; padding:1px 6px; border-radius:4px;"><i class="fas fa-check-circle"></i> Activo en base</span>`}
          </div>
        </div>
        <div style="margin-top:10px; font-size:11px; color:#7c3aed; background:#f5f3ff; border:1px solid #ddd6fe; padding:8px 10px; border-radius:6px; display:flex; align-items:flex-start; gap:8px;">
          <i class="fas fa-archive" style="margin-top:2px;"></i>
          <span>Al confirmar, el sistema respaldará todos los datos de este colaborador en la hoja <strong>"DESVINCULADOS"</strong> y lo retirará de las bases activas.</span>
        </div>
      `;
};

window.seleccionarParaDesvincular = function (id) {
  const sel = document.getElementById('selDesvincularColaborador');
  if (sel) {
    let opt = sel.querySelector(`option[value="${id}"]`);
    if (!opt) {
      const item = (window._cacheDesvinculados || []).find(x => String(x.id).trim() === String(id).trim())
        || (window.empEliminadosCache || []).find(x => String(x.id).trim() === String(id).trim());
      const nom = item ? item.nombre : `Colaborador (${id})`;
      const optElem = document.createElement('option');
      optElem.value = id;
      optElem.textContent = `⚠️ [INACTIVO/BORRADO] ${nom} (ID: ${id})`;
      sel.appendChild(optElem);
    }
    sel.value = id;
    window.actualizarResumenDesvinculacion(id);
    sel.scrollIntoView({ behavior: 'smooth', block: 'center' });
    sel.style.boxShadow = '0 0 0 3px rgba(124, 58, 237, 0.35)';
    setTimeout(() => { sel.style.boxShadow = ''; }, 1500);
  }
};

window.confirmarDesvinculacionColaborador = async function () {
  const isAdmin = (typeof esAdminMaster === 'function') ? esAdminMaster() : !!window.isMaster;
  if (!isAdmin) {
    mostrarToast('Solo el Administrador General (1058) puede desvincular personal.', 'error');
    return;
  }

  const selColab = document.getElementById('selDesvincularColaborador');
  const empId = selColab ? selColab.value.trim() : '';
  if (!empId) {
    mostrarToast('Por favor, selecciona el colaborador que deseas desvincular.', 'warning');
    return;
  }

  const e = (empCache || []).find(x => String(x.id).trim() === empId)
    || (window.empEliminadosCache || []).find(x => String(x.id).trim() === empId)
    || (window._cacheDesvinculados || []).find(x => String(x.id).trim() === empId);
  const empNombre = e ? e.nombre : `ID ${empId}`;
  const fechaInput = document.getElementById('txtFechaDesvinculacion');
  const fechaDesv = (fechaInput && fechaInput.value) ? fechaInput.value.trim() : new Date().toISOString().split('T')[0];
  const motivoSel = document.getElementById('selMotivoDesvinculacion');
  const motivo = motivoSel ? motivoSel.value : 'Desvinculación laboral';
  const obsInput = document.getElementById('txtObservacionesDesvinculacion');
  const observaciones = obsInput ? obsInput.value.trim() : '';

  const confirmacion = confirm(
    `¿Estás seguro de que deseas DESVINCULAR a:\n\n` +
    `👤 ${empNombre} (ID: ${empId})\n` +
    `📅 Fecha de salida: ${fechaDesv}\n` +
    `📋 Motivo: ${motivo}\n\n` +
    `Esta acción trasladará automáticamente todos sus registros asociados a la base de "DESVINCULADOS" como respaldo permanente y lo retirará del sistema activo.\n\n` +
    `⚖️ Base Legal: Conforme al Art. 21 de la LOPDP (Ecuador) y normativa laboral, los datos se mantendrán en archivo confidencial para fines de solvencia patronal durante los plazos de prescripción legal.`
  );

  if (!confirmacion) return;

  mostrarLoader(true);
  try {
    let sessionData = {};
    try { sessionData = JSON.parse(localStorage.getItem('SUPERVISOR_SESSION') || '{}'); } catch (err) { }
    const supervisorNombre = sessionData.nombre ? `${sessionData.nombre} (${sessionData.id || ''})` : (sessionData.id || 'Admin 1058');

    const res = await jsonpRequest({
      accion: 'desvincularColaborador',
      empleadoId: empId,
      cedula: e?.cedula || '',
      nombre: empNombre,
      motivo: motivo,
      fechaDesvinculacion: fechaDesv,
      supervisor: supervisorNombre,
      observaciones: observaciones
    });

    if (res && (res.ok || res.filasArchivadas !== undefined)) {
      mostrarToast(res.mensaje || `Colaborador ${empNombre} desvinculado y archivado correctamente.`, 'success');

      // Limpiar campos del formulario
      if (selColab) selColab.value = '';
      if (obsInput) obsInput.value = '';
      window.actualizarResumenDesvinculacion('');

      // Limpiar caches locales y recargar datos de la aplicación
      limpiarCachesLocales();
      await cargarDatosCompletos(true);

      // Actualizar listados
      window.renderGestionDesvinculacion();
    } else {
      mostrarToast(res?.error || 'Error al procesar la desvinculación.', 'error');
    }
  } catch (err) {
    console.error("Error al desvincular colaborador:", err);
    mostrarToast('Error al desvincular colaborador: ' + (err.message || err), 'error');
  } finally {
    mostrarLoader(false);
  }
};

window.cargarHistorialDesvinculados = async function () {
  const tbody = document.getElementById('tbodyHistorialDesvinculados');
  if (!tbody) return;

  tbody.innerHTML = `
        <tr>
          <td colspan="6" style="padding: 24px; text-align: center; color: #64748b;">
            <i class="fas fa-spinner fa-spin" style="font-size:16px; margin-right:6px; color:#7c3aed;"></i>
            Consultando historial de desvinculados e inactivos...
          </td>
        </tr>
      `;

  try {
    const res = await jsonpRequest({ accion: 'listarDesvinculados' });
    let desvinculadosSheets = (res && res.ok && Array.isArray(res.desvinculados)) ? res.desvinculados : [];

    const mapaUnificado = new Map();
    const idsArchivados = new Set();

    desvinculadosSheets.forEach(item => {
      const id = String(item.id || '').trim();
      const key = id || (item.nombre || '').trim();
      if (!key) return;
      idsArchivados.add(id);

      // Resolver nombre de la persona si viene genérico o vacío
      let resNom = (item.nombre && item.nombre !== 'Sin nombre' && !item.nombre.startsWith('Colaborador (')) ? item.nombre.trim() : '';
      if (!resNom && id) {
        const f1 = (empCache || []).find(e => String(e.id).trim() === id);
        const f2 = (window.empEliminadosCache || []).find(e => String(e.id).trim() === id);
        if (f1 && f1.nombre) resNom = f1.nombre.trim();
        else if (f2 && f2.nombre) resNom = f2.nombre.trim();
      }
      if (!resNom) resNom = item.nombre || (id ? `Colaborador (${id})` : 'Sin nombre');

      mapaUnificado.set(key, {
        id: item.id || '',
        nombre: resNom,
        area: item.area || '',
        cargo: item.cargo || '',
        fechaDesvinculacion: item.fechaDesvinculacion || '—',
        motivo: item.motivo || 'Desvinculación laboral',
        supervisor: item.supervisor || 'Admin',
        observaciones: item.observaciones || '',
        totalRegs: item.conteo ? (item.conteo.total || 0) : (item.registrosRespaldados || 0),
        detalleHojas: item.conteo ? `Emp: ${item.conteo.empleados || 0} | Regs: ${item.conteo.registros || 0} | Vac: ${(item.conteo.vacaciones || 0) + (item.conteo.calcular_vacaciones || 0)}` : '',
        origen: 'ARCHIVADO',
        estadoBadge: 'Archivado en DESVINCULADOS'
      });
    });

    (window.empEliminadosCache || []).forEach(emp => {
      const id = String(emp.id || '').trim();
      const key = id || (emp.nombre || '').trim();
      if (!key) return;
      if (!idsArchivados.has(id) && !mapaUnificado.has(key)) {
        const cantRegs = (emp.registros || []).length;
        let resNom = (emp.nombre && !emp.nombre.startsWith('Colaborador (')) ? emp.nombre.trim() : '';
        if (!resNom && id) {
          const f1 = (empCache || []).find(e => String(e.id).trim() === id);
          if (f1 && f1.nombre) resNom = f1.nombre.trim();
        }
        if (!resNom) resNom = emp.nombre || `Colaborador (${id})`;

        mapaUnificado.set(key, {
          id: emp.id || id,
          nombre: resNom,
          area: emp.area || '',
          cargo: emp.cargo || '',
          fechaDesvinculacion: emp.fecha_salida || emp.fechaDesvinculacion || 'Baja en base',
          motivo: emp.motivo || emp.motivo_salida || 'Inactivo / Eliminado en base',
          supervisor: emp.desvinculadoPor || 'Pendiente de archivar',
          observaciones: emp.observaciones || (emp.area ? `Área: ${emp.area}` : ''),
          totalRegs: cantRegs,
          detalleHojas: `${cantRegs} registros en base`,
          origen: 'INACTIVO_BASE',
          estadoBadge: 'Inactivo / Borrado en Base'
        });
      }
    });

    (empCache || []).forEach(emp => {
      const inactivo = (emp.estado === 'INACTIVO' || emp.activo === 'NO' || emp.activo === false || String(emp.activo || '').toUpperCase() === 'NO');
      if (inactivo) {
        const id = String(emp.id || '').trim();
        const key = id || (emp.nombre || '').trim();
        if (key && !idsArchivados.has(id) && !mapaUnificado.has(key)) {
          const cantRegs = (emp.registros || []).length;
          mapaUnificado.set(key, {
            id: emp.id || id,
            nombre: emp.nombre || `Colaborador (${id})`,
            area: emp.area || '',
            cargo: emp.cargo || '',
            fechaDesvinculacion: 'Inactivo en base',
            motivo: emp.motivo || 'Marcado Inactivo',
            supervisor: 'Pendiente de archivar',
            observaciones: emp.observaciones || (emp.area ? `Área: ${emp.area}` : ''),
            totalRegs: cantRegs,
            detalleHojas: `${cantRegs} registros en base`,
            origen: 'INACTIVO_BASE',
            estadoBadge: 'Inactivo en Base'
          });
        }
      }
    });

    const listaFinal = Array.from(mapaUnificado.values()).sort((a, b) => {
      if (a.origen !== b.origen) {
        return a.origen === 'INACTIVO_BASE' ? -1 : 1;
      }
      return (b.fechaDesvinculacion || '').localeCompare(a.fechaDesvinculacion || '') || (a.nombre || '').localeCompare(b.nombre || '');
    });

    window._cacheDesvinculados = listaFinal;
    window._filtroEstadoDesvinculados = 'todos';

    // Sincronizar también el selector dropdown con los datos recién cargados
    if (typeof window.actualizarDropdownDesvincular === 'function') {
      window.actualizarDropdownDesvincular();
    }

    // Actualizar contadores de los botones
    const cntArch = listaFinal.filter(x => x.origen === 'ARCHIVADO').length;
    const cntInact = listaFinal.filter(x => x.origen === 'INACTIVO_BASE').length;
    const bTodos = document.getElementById('btnFiltroDesvTodos');
    const bArch = document.getElementById('btnFiltroDesvArch');
    const bInact = document.getElementById('btnFiltroDesvInact');
    if (bTodos) bTodos.textContent = `Todos (${listaFinal.length})`;
    if (bArch) bArch.textContent = `Archivados (${cntArch})`;
    if (bInact) bInact.textContent = `Inactivos en Base (${cntInact})`;

    window.renderTablaHistorialDesvinculados(listaFinal);
  } catch (err) {
    console.error("Error al cargar historial de desvinculados:", err);
    let fallback = [];
    (window.empEliminadosCache || []).forEach(emp => {
      const cantRegs = (emp.registros || []).length;
      fallback.push({
        id: emp.id || '',
        nombre: emp.nombre || 'Colaborador',
        fechaDesvinculacion: emp.fecha_salida || 'Baja en base',
        motivo: emp.motivo || 'Inactivo / Eliminado en base',
        supervisor: 'Sistema',
        observaciones: emp.observaciones || '',
        totalRegs: cantRegs,
        detalleHojas: `${cantRegs} registros`,
        origen: 'INACTIVO_BASE',
        estadoBadge: 'Inactivo / Borrado en Base'
      });
    });
    window._cacheDesvinculados = fallback;
    window.renderTablaHistorialDesvinculados(fallback);
  }
};

window.filtrarEstadoDesvinculados = function (estado) {
  window._filtroEstadoDesvinculados = estado;
  ['Todos', 'Arch', 'Inact'].forEach(suffix => {
    const btn = document.getElementById('btnFiltroDesv' + suffix);
    if (btn) {
      const match = (estado === 'todos' && suffix === 'Todos') || (estado === 'archivados' && suffix === 'Arch') || (estado === 'inactivos' && suffix === 'Inact');
      btn.style.background = match ? 'white' : 'transparent';
      btn.style.color = match ? '#1e293b' : '#64748b';
      btn.style.fontWeight = match ? '700' : '600';
      btn.style.boxShadow = match ? '0 1px 2px rgba(0,0,0,0.05)' : 'none';
    }
  });
  window.filtrarTablaDesvinculados(document.getElementById('txtBuscarDesvinculados')?.value || '');
};

window.renderTablaHistorialDesvinculados = function (lista) {
  const tbody = document.getElementById('tbodyHistorialDesvinculados');
  if (!tbody) return;

  if (!lista || lista.length === 0) {
    tbody.innerHTML = `
          <tr>
            <td colspan="6" style="padding: 24px; text-align: center; color: var(--g500);">
              <i class="fas fa-info-circle" style="margin-right:6px; color:#94a3b8;"></i>
              No se encontraron colaboradores en esta sección.
            </td>
          </tr>
        `;
    return;
  }

  let html = '';
  lista.forEach((item, idx) => {
    const esArchivado = item.origen === 'ARCHIVADO';
    const badgeOrigen = esArchivado
      ? `<span style="background: #f0fdf4; color: #16a34a; border: 1px solid #bbf7d0; padding: 2px 7px; border-radius: 6px; font-size: 11px; font-weight: 700; display: inline-flex; align-items: center; gap: 4px;"><i class="fas fa-check-circle"></i> Archivado</span>`
      : `<span style="background: #fff1f2; color: #e11d48; border: 1px solid #fecdd3; padding: 2px 7px; border-radius: 6px; font-size: 11px; font-weight: 700; display: inline-flex; align-items: center; gap: 4px;"><i class="fas fa-user-slash"></i> Inactivo en Base</span>`;

    const accionBtn = !esArchivado
      ? `<button type="button" onclick="window.seleccionarParaDesvincular('${item.id}')" style="background: #7c3aed; color: white; border: none; padding: 4px 10px; border-radius: 6px; font-size: 11px; font-weight: 700; cursor: pointer; display: inline-flex; align-items: center; gap: 4px; box-shadow: 0 1px 3px rgba(124,58,237,0.2);" title="Cargar en formulario para respaldar en DESVINCULADOS"><i class="fas fa-archive"></i> Desvincular</button>`
      : `<span style="color: #64748b; font-size: 11px;">${escapeHtml(item.supervisor || 'Admin')}</span>`;

    const inicial = (item.nombre || 'U').trim().charAt(0).toUpperCase();

    html += `
          <tr style="border-bottom: 1px solid #f1f5f9; transition: background 0.15s;" onmouseover="this.style.backgroundColor='#f8fafc'" onmouseout="this.style.backgroundColor='#ffffff'">
            <td style="padding: 9px 10px; font-weight: 700; color: #64748b; text-align: center;">${idx + 1}</td>
            <td style="padding: 9px 10px;">
              <div style="display: flex; align-items: center; gap: 9px;">
                <div style="width: 32px; height: 32px; border-radius: 50%; background: #ede9fe; color: #7c3aed; display: flex; align-items: center; justify-content: center; font-weight: 800; font-size: 12.5px; flex-shrink: 0; border: 1px solid #ddd6fe;">
                  ${inicial}
                </div>
                <div>
                  <div style="font-weight: 800; color: #1e293b; font-size: 12.5px; line-height: 1.2;">${escapeHtml(item.nombre || '—')}</div>
                  <div style="font-size: 11px; color: #64748b; margin-top: 2px;">
                    ID: <strong style="color:#475569;">${escapeHtml(item.id || '—')}</strong>${(item.cargo || item.area) ? ` &bull; <span>${escapeHtml(item.cargo || item.area)}</span>` : ''}
                  </div>
                </div>
              </div>
            </td>
            <td style="padding: 9px 10px; text-align: center;">
              <div style="font-weight: 600; color: #334155; font-size: 11px;">${escapeHtml(item.fechaDesvinculacion || '—')}</div>
              <div style="margin-top: 2px;">${badgeOrigen}</div>
            </td>
            <td style="padding: 9px 10px;">
              <span style="background: #ede9fe; color: #6d28d9; padding: 2px 8px; border-radius: 6px; font-size: 11px; font-weight: 700;">
                ${escapeHtml(item.motivo || 'Desvinculación laboral')}
              </span>
              ${item.observaciones ? `<div style="font-size: 11px; color: #64748b; margin-top: 3px;" title="${escapeHtml(item.observaciones)}"><i class="fas fa-comment-dots"></i> ${escapeHtml(item.observaciones.length > 40 ? item.observaciones.slice(0, 40) + '...' : item.observaciones)}</div>` : ''}
            </td>
            <td style="padding: 9px 10px; text-align: center;">
              <span style="background: #f8fafc; color: #475569; border: 1px solid #e2e8f0; padding: 2px 8px; border-radius: 6px; font-size: 11px; font-weight: 700;" title="${escapeHtml(item.detalleHojas || '')}">
                ${item.totalRegs} registros
              </span>
            </td>
            <td style="padding: 9px 10px; text-align: center;">
              ${accionBtn}
            </td>
          </tr>
        `;
  });

  tbody.innerHTML = html;
};

window.filtrarTablaDesvinculados = function (query) {
  if (!window._cacheDesvinculados) return;
  const q = (query || '').toLowerCase().trim();
  const filtroEst = window._filtroEstadoDesvinculados || 'todos';

  let filtrados = window._cacheDesvinculados;
  if (filtroEst === 'archivados') {
    filtrados = filtrados.filter(x => x.origen === 'ARCHIVADO');
  } else if (filtroEst === 'inactivos') {
    filtrados = filtrados.filter(x => x.origen === 'INACTIVO_BASE');
  }

  if (q) {
    filtrados = filtrados.filter(item => {
      const texto = `${item.nombre || ''} ${item.id || ''} ${item.motivo || ''} ${item.supervisor || ''} ${item.fechaDesvinculacion || ''} ${item.observaciones || ''}`.toLowerCase();
      return texto.includes(q);
    });
  }

  window.renderTablaHistorialDesvinculados(filtrados);
};

window.exportarExcelDesvinculados = async function () {
  const lista = window._cacheDesvinculados || [];
  if (!lista.length) {
    mostrarToast('No hay colaboradores desvinculados para exportar', 'warning');
    return;
  }

  const filtroEst = window._filtroEstadoDesvinculados || 'todos';
  const q = (document.getElementById('txtBuscarDesvinculados')?.value || '').toLowerCase().trim();

  let filtrados = lista;
  if (filtroEst === 'archivados') {
    filtrados = filtrados.filter(x => x.origen === 'ARCHIVADO');
  } else if (filtroEst === 'inactivos') {
    filtrados = filtrados.filter(x => x.origen === 'INACTIVO_BASE');
  }
  if (q) {
    filtrados = filtrados.filter(item => {
      const texto = `${item.nombre || ''} ${item.id || ''} ${item.motivo || ''} ${item.supervisor || ''} ${item.fechaDesvinculacion || ''} ${item.observaciones || ''}`.toLowerCase();
      return texto.includes(q);
    });
  }

  if (!filtrados.length) {
    mostrarToast('No hay colaboradores que coincidan con la búsqueda o filtro', 'warning');
    return;
  }

  mostrarToast('Exportando historial de desvinculados a Excel...', 'info');
  const hoyStr = getLocalHoyStr();

  const rows = filtrados.map((item, idx) => ({
    '#': idx + 1,
    'ID': item.id || '',
    'Colaborador / Nombre': item.nombre || '—',
    'Área': item.area || '—',
    'Cargo': item.cargo || '—',
    'Fecha Desvinculación': item.fechaDesvinculacion || '—',
    'Estado': item.origen === 'ARCHIVADO' ? 'Archivado en DESVINCULADOS' : 'Inactivo en Base',
    'Motivo de Salida': item.motivo || '—',
    'Total Registros': item.totalRegs || 0,
    'Detalle Registros': item.detalleHojas || '',
    'Responsable': item.supervisor || 'Admin',
    'Observaciones': item.observaciones || ''
  }));

  try {
    if (typeof window.asegurarXLSX === 'function') {
      await window.asegurarXLSX();
    }
    if (typeof XLSX !== 'undefined') {
      const ws = XLSX.utils.json_to_sheet(rows);
      ws['!cols'] = [
        { wch: 5 },  // #
        { wch: 12 }, // ID
        { wch: 32 }, // Nombre
        { wch: 18 }, // Area
        { wch: 18 }, // Cargo
        { wch: 16 }, // Fecha
        { wch: 25 }, // Estado
        { wch: 25 }, // Motivo
        { wch: 14 }, // Total
        { wch: 28 }, // Detalle
        { wch: 20 }, // Responsable
        { wch: 35 }  // Observaciones
      ];
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, "Desvinculados");
      XLSX.writeFile(wb, `Personal_Desvinculado_TCONTROL_${hoyStr}.xlsx`);
      mostrarToast('Archivo Excel descargado con éxito', 'success');
      return;
    }
  } catch (eXlsx) {
    console.warn("Fallo exportador XLSX, usando fallback:", eXlsx);
  }

  // Fallback a HTML .xls
  const tableRows = rows.map(r => `
    <tr>
      <td>${r['#']}</td>
      <td>${escapeHtml(r['ID'])}</td>
      <td><strong>${escapeHtml(r['Colaborador / Nombre'])}</strong></td>
      <td>${escapeHtml(r['Área'])}</td>
      <td>${escapeHtml(r['Cargo'])}</td>
      <td>${escapeHtml(r['Fecha Desvinculación'])}</td>
      <td>${escapeHtml(r['Estado'])}</td>
      <td>${escapeHtml(r['Motivo de Salida'])}</td>
      <td style="text-align:center;">${r['Total Registros']}</td>
      <td>${escapeHtml(r['Detalle Registros'])}</td>
      <td>${escapeHtml(r['Responsable'])}</td>
      <td>${escapeHtml(r['Observaciones'])}</td>
    </tr>
  `).join('');

  const excelHtml = `
    <html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:x="urn:schemas-microsoft-com:office:excel" xmlns="http://www.w3.org/TR/REC-html40">
    <head>
      <meta charset="utf-8">
      <style>
        table { border-collapse:collapse; font-family:Arial, sans-serif; font-size:11px; }
        th { background-color:#7c3aed; color:#ffffff; font-weight:bold; height:30px; text-align:left; border:0.5pt solid #cbd5e1; }
        td { border:0.5pt solid #cbd5e1; height:24px; }
        .title { font-size:15px; font-weight:bold; color:#7c3aed; height:35px; }
      </style>
    </head>
    <body>
      <table>
        <tr><td colspan="12" class="title">TCONTROL S.A. - HISTORIAL DE PERSONAL DESVINCULADO E INACTIVOS</td></tr>
        <tr><td colspan="12" style="font-size:11px; color:#64748b;">Generado: ${new Date().toLocaleString('es-EC')} | Registros: ${rows.length}</td></tr>
        <tr><td colspan="12"></td></tr>
        <thead>
          <tr>
            <th>#</th>
            <th>ID</th>
            <th>Colaborador</th>
            <th>Área</th>
            <th>Cargo</th>
            <th>Fecha Desvinculación</th>
            <th>Estado</th>
            <th>Motivo</th>
            <th>Total Registros</th>
            <th>Detalle</th>
            <th>Responsable</th>
            <th>Observaciones</th>
          </tr>
        </thead>
        <tbody>
          ${tableRows}
        </tbody>
      </table>
    </body>
    </html>
  `;
  const blob = new Blob([excelHtml], { type: 'application/vnd.ms-excel;charset=utf-8;' });
  const link = document.createElement("a");
  const url = URL.createObjectURL(blob);
  link.setAttribute("href", url);
  link.setAttribute("download", `Personal_Desvinculado_TCONTROL_${hoyStr}.xls`);
  link.style.visibility = 'hidden';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  mostrarToast('Archivo Excel descargado con éxito', 'success');
};

// ==========================================
// MODAL DESGLOSE HISTÓRICO DE ASISTENCIA Y DIFERENCIAS
// ==========================================
window.abrirModalDesgloseHistoricoBase = function (periodoPreseleccionado) {
  const empCache = personalDelGrupo();   // solo el grupo elegido (Empresa o Servicios externos)
  try {
    const modal = document.getElementById('modalDesgloseHistoricoBase');
    const tbody = document.getElementById('tbodyModalHistoricoBase');
    if (!modal) {
      console.error('Modal #modalDesgloseHistoricoBase no encontrado en el DOM');
      return;
    }

    modal.classList.remove('hidden');
    modal.style.display = 'flex';

    if (!empCache || !empCache.length) {
      if (tbody) tbody.innerHTML = (typeof tcFilas === 'function') ? tcFilas(10, 6) : `<tr><td colspan="10" style="padding: 25px; text-align: center; color: var(--g600);"><i class="fas fa-spinner fa-spin"></i> Cargando datos de colaboradores...</td></tr>`;
      return;
    }

    // Poblar selector de período en el modal
    const selModal = document.getElementById('selPeriodoModalHistorico');
    const selDash = document.getElementById('periodoMensualDash') || document.getElementById('periodoMensual');
    const idxDash = parseInt(selDash?.value || 0);
    const pDash = (periodos && periodos[idxDash]) ? periodos[idxDash] : (periodos ? periodos[0] : null);

    const ahora = new Date();
    const anioActual = ahora.getFullYear();

    // Detectar años disponibles en los registros de colaboradores
    const aniosSet = new Set();
    aniosSet.add(anioActual);
    aniosSet.add(anioActual - 1);
    if (Array.isArray(empCache)) {
      empCache.forEach(e => {
        (e.registros || []).forEach(r => {
          const y = parseInt((r.fecha || '').slice(0, 4));
          if (y >= 2020 && y <= anioActual + 1) aniosSet.add(y);
        });
        if (e.fecha_ingreso) {
          const y = parseInt(String(e.fecha_ingreso).slice(0, 4));
          if (y >= 2020 && y <= anioActual + 1) aniosSet.add(y);
        }
      });
    }
    const aniosList = Array.from(aniosSet).sort((a, b) => b - a);

    if (selModal) {
      let optsHtml = '';

      // 1. Grupo Opciones Anuales
      optsHtml += `<optgroup label="📅 Vistas Anuales y Consolidadas">`;
      optsHtml += `<option value="ANUAL">📅 Consolidado Anual (${anioActual})</option>`;
      aniosList.forEach(y => {
        optsHtml += `<option value="ANIO_${y}">🗓️ Año ${y} Completo</option>`;
      });
      optsHtml += `<option value="ULTIMOS_365">📅 Últimos 12 Meses (Año Móvil)</option>`;
      optsHtml += `<option value="HISTORICO_BASE">🏛️ Todo el Histórico en Base</option>`;
      optsHtml += `</optgroup>`;

      // 2. Grupo Períodos Mensuales
      optsHtml += `<optgroup label="🗓️ Períodos Mensuales (Corte al 25)">`;
      if (pDash) {
        optsHtml += `<option value="DASHBOARD">⭐ Período Dashboard (${pDash.label})</option>`;
      }
      if (periodos && periodos.length) {
        periodos.forEach((p, idx) => {
          optsHtml += `<option value="PER_${idx}">${p.label}</option>`;
        });
      }
      optsHtml += `<option value="ULTIMOS_60">Últimos 60 Días (En Memoria)</option>`;
      optsHtml += `</optgroup>`;

      selModal.innerHTML = optsHtml;

      if (periodoPreseleccionado) {
        selModal.value = periodoPreseleccionado;
      } else {
        selModal.value = 'DASHBOARD';
      }
    }

    const valorSel = selModal ? selModal.value : 'DASHBOARD';
    const esAnual = (valorSel === 'ANUAL' || valorSel.startsWith('ANIO_') || valorSel === 'ULTIMOS_365' || valorSel === 'HISTORICO_BASE');
    window._actualizarBotonesModoHistorico(esAnual);
    window.procesarYRenderizarHistoricoBase(valorSel);
  } catch (err) {
    console.error('Error al abrir modal desglose histórico:', err);
    if (typeof mostrarToast === 'function') {
      mostrarToast('Error al procesar el desglose histórico: ' + err.message, 'error');
    }
  }
};

window._actualizarBotonesModoHistorico = function (esAnual) {
  const btnMensual = document.getElementById('btnModoHistoricoMensual');
  const btnAnual = document.getElementById('btnModoHistoricoAnual');
  if (!btnMensual || !btnAnual) return;

  if (esAnual) {
    btnAnual.style.background = '#ffffff';
    btnAnual.style.color = '#0f172a';
    btnAnual.style.boxShadow = '0 1px 2px rgba(0,0,0,0.08)';
    btnMensual.style.background = 'transparent';
    btnMensual.style.color = '#64748b';
    btnMensual.style.boxShadow = 'none';
  } else {
    btnMensual.style.background = '#ffffff';
    btnMensual.style.color = '#0f172a';
    btnMensual.style.boxShadow = '0 1px 2px rgba(0,0,0,0.08)';
    btnAnual.style.background = 'transparent';
    btnAnual.style.color = '#64748b';
    btnAnual.style.boxShadow = 'none';
  }
};

window.seleccionarModoHistorico = function (modo) {
  const selModal = document.getElementById('selPeriodoModalHistorico');
  if (!selModal) return;

  if (modo === 'anual') {
    window._actualizarBotonesModoHistorico(true);
    if (!selModal.value.startsWith('ANIO_') && selModal.value !== 'ANUAL' && selModal.value !== 'ULTIMOS_365' && selModal.value !== 'HISTORICO_BASE') {
      selModal.value = 'ANUAL';
    }
    window.procesarYRenderizarHistoricoBase(selModal.value);
  } else {
    window._actualizarBotonesModoHistorico(false);
    if (selModal.value.startsWith('ANIO_') || selModal.value === 'ANUAL' || selModal.value === 'ULTIMOS_365' || selModal.value === 'HISTORICO_BASE') {
      selModal.value = 'DASHBOARD';
    }
    window.procesarYRenderizarHistoricoBase(selModal.value);
  }
};

window.cambiarPeriodoModalHistorico = function (val) {
  const esAnual = (val === 'ANUAL' || val.startsWith('ANIO_') || val === 'ULTIMOS_365' || val === 'HISTORICO_BASE');
  window._actualizarBotonesModoHistorico(esAnual);
  window.procesarYRenderizarHistoricoBase(val);
};

window.procesarYRenderizarHistoricoBase = function (opcionPeriodo) {
  const empCache = personalDelGrupo();   // solo el grupo elegido (Empresa o Servicios externos)
  try {
    const tbody = document.getElementById('tbodyModalHistoricoBase');
    if (!tbody) return;

    if (!empCache || !empCache.length) {
      tbody.innerHTML = (typeof tcFilas === 'function') ? tcFilas(10, 6) : `<tr><td colspan="10" style="padding: 25px; text-align: center; color: var(--g600);"><i class="fas fa-spinner fa-spin"></i> Cargando datos de colaboradores...</td></tr>`;
      return;
    }

    const hoy_ = (typeof getLocalHoyStr === 'function') ? getLocalHoyStr() : new Date().toISOString().split('T')[0];
    const dHoy_ = new Date(hoy_ + 'T12:00:00');
    dHoy_.setDate(dHoy_.getDate() - 1);
    const ayer_ = dHoy_.toISOString().split('T')[0];
    // CRÍTICO: Excluir estrictamente la fecha actual (hoy_) de la auditoría histórica ya que la jornada está en curso
    const finAuditoriaMax = ayer_;

    const empAsistencia = empCache.filter(e => {
      const act = (e.estado === 'ACTIVO' || e.activo === 'SI' || e.activo === true || String(e.activo || '').toUpperCase() === 'SI');
      const soloAlm = (typeof esEmpleadoSoloAlmuerzo === 'function') ? esEmpleadoSoloAlmuerzo(e) : false;
      const excluido = (typeof esEmpleadoExcluidoAsistencia === 'function') ? esEmpleadoExcluidoAsistencia(e) : false;
      return act && !soloAlm && !excluido && e.tipoRegistro !== 'MASTER';
    });

    // 1. Escanear registros válidos de la base para encontrar la primera fecha real de asistencia (global y por año)
    // Regla esencial: Solo registros de asistencia física/real (ENTRADA, CAMPO, SALIDA, etc.), NUNCA vacaciones históricas sincronizadas de RRHH
    let minFechaGlobalBase = '';
    const minFechaAnioBase = {};

    function esRegistroAsistenciaBase(r) {
      if (!r) return false;
      const t = (r.tipo || '').toUpperCase();
      if (t === 'VACACIONES' || t === 'VACACION') return false;
      const razon = (r.razon_ausencia || r.razon_justificac || '').toUpperCase();
      if (razon.includes('VACACI')) return false;
      if (t === 'ENTRADA' || t === 'CAMPO' || t === 'ENTRADA_CAMPO' || t === 'RETORNO_CAMPO' || t === 'SALIDA') return true;
      if ((r.justificado || '').toUpperCase() === 'SI') return true;
      if (r.hora && String(r.hora).trim().length >= 4) return true;
      return false;
    }

    empAsistencia.forEach(e => {
      (e.registros || []).forEach(r => {
        const f = (typeof normalizarFechaStr === 'function') ? normalizarFechaStr(r.fecha) : (r.fecha || '').split('T')[0];
        if (!f || f > finAuditoriaMax) return;

        if (esRegistroAsistenciaBase(r)) {
          if (!minFechaGlobalBase || f < minFechaGlobalBase) minFechaGlobalBase = f;
          const y = f.substring(0, 4);
          if (!minFechaAnioBase[y] || f < minFechaAnioBase[y]) {
            minFechaAnioBase[y] = f;
          }
        }
      });
    });

    // 2. Determinar rango y etiqueta según período seleccionado
    let rangoIni = null;
    let rangoFin = finAuditoriaMax;
    let periodoLabel = 'Período';

    if (opcionPeriodo === 'DASHBOARD' || !opcionPeriodo) {
      const selDash = document.getElementById('periodoMensualDash') || document.getElementById('periodoMensual');
      const idx = parseInt(selDash?.value || 0);
      const p = (periodos && periodos[idx]) ? periodos[idx] : (periodos ? periodos[0] : null);
      if (p) {
        rangoIni = p.inicio;
        rangoFin = (p.fin < finAuditoriaMax) ? p.fin : finAuditoriaMax;
        periodoLabel = p.label;
      }
    } else if (opcionPeriodo.startsWith('PER_')) {
      const idx = parseInt(opcionPeriodo.replace('PER_', ''));
      const p = (periodos && periodos[idx]) ? periodos[idx] : null;
      if (p) {
        rangoIni = p.inicio;
        rangoFin = (p.fin < finAuditoriaMax) ? p.fin : finAuditoriaMax;
        periodoLabel = p.label;
      }
    } else if (opcionPeriodo === 'ANUAL') {
      const ahora = new Date();
      const anioActual = ahora.getFullYear();
      const primerRegAnio = minFechaAnioBase[String(anioActual)] || minFechaGlobalBase;
      // Regla clave: el rango de evaluación debe ser desde el primer registro que exista en la base
      rangoIni = (primerRegAnio && primerRegAnio > `${anioActual}-01-01`) ? primerRegAnio : (primerRegAnio || `${anioActual}-01-01`);
      const finAnio = `${anioActual}-12-31`;
      rangoFin = (finAnio < finAuditoriaMax) ? finAnio : finAuditoriaMax;
      periodoLabel = `Consolidado Anual ${anioActual}`;
    } else if (opcionPeriodo.startsWith('ANIO_')) {
      const y = parseInt(opcionPeriodo.replace('ANIO_', ''));
      if (!isNaN(y)) {
        const primerRegAnio = minFechaAnioBase[String(y)];
        rangoIni = (primerRegAnio && primerRegAnio > `${y}-01-01`) ? primerRegAnio : (primerRegAnio || `${y}-01-01`);
        const finY = `${y}-12-31`;
        rangoFin = (finY < finAuditoriaMax) ? finY : finAuditoriaMax;
        periodoLabel = `Año ${y} Completo`;
      }
    } else if (opcionPeriodo === 'ULTIMOS_365' || opcionPeriodo === 'ANIO_MOVIL') {
      const d365 = new Date();
      d365.setDate(d365.getDate() - 365);
      const y365 = d365.getFullYear();
      const m365 = String(d365.getMonth() + 1).padStart(2, '0');
      const day365 = String(d365.getDate()).padStart(2, '0');
      const f365 = `${y365}-${m365}-${day365}`;
      rangoIni = (minFechaGlobalBase && minFechaGlobalBase > f365) ? minFechaGlobalBase : f365;
      rangoFin = finAuditoriaMax;
      periodoLabel = 'Últimos 12 Meses (Año Móvil)';
    } else if (opcionPeriodo === 'ULTIMOS_60') {
      const d60 = new Date();
      d60.setDate(d60.getDate() - 60);
      const y60 = d60.getFullYear();
      const m60 = String(d60.getMonth() + 1).padStart(2, '0');
      const day60 = String(d60.getDate()).padStart(2, '0');
      rangoIni = `${y60}-${m60}-${day60}`;
      rangoFin = finAuditoriaMax;
      periodoLabel = 'Últimos 60 Días';
    } else if (opcionPeriodo === 'HISTORICO_BASE') {
      rangoIni = minFechaGlobalBase || finAuditoriaMax;
      rangoFin = finAuditoriaMax;
      periodoLabel = 'Histórico Completo';
    }

    // Subtítulo dinámico
    const sub = document.getElementById('subtituloModalHistorico');
    if (sub) {
      const fmtI = rangoIni ? (rangoIni.length >= 10 ? `${rangoIni.substring(8, 10)}/${rangoIni.substring(5, 7)}/${rangoIni.substring(0, 4)}` : rangoIni) : 'Inicio';
      const fmtF = rangoFin.length >= 10 ? `${rangoFin.substring(8, 10)}/${rangoFin.substring(5, 7)}/${rangoFin.substring(0, 4)}` : rangoFin;
      sub.textContent = `Auditoría: ${periodoLabel} (${fmtI} al ${fmtF}) — Asistencias Ordinarias + Vacaciones vs. Esperadas (Excluye jornada en curso)`;
    }

    // Días hábiles generales para rango fijo
    const diasHabilesFijo = rangoIni ? ((typeof obtenerDiasHabiles === 'function') ? obtenerDiasHabiles(rangoIni, rangoFin) : []) : [];

    let totalOrdinarias = 0;
    let totalEsperadas = 0;
    let totalVacaciones = 0;
    let totalExtras = 0;
    let totalDiferencias = 0;
    let sumaKpis = 0;
    let datosTabla = [];

    const esVistaConsolidada = (opcionPeriodo === 'ANUAL' || (typeof opcionPeriodo === 'string' && opcionPeriodo.startsWith('ANIO_')) || opcionPeriodo === 'ULTIMOS_365' || opcionPeriodo === 'HISTORICO_BASE');
    const kpiVacIndiv = window.kpiVacacionesIndividual || {};

    empAsistencia.forEach(e => {
      const regsEmp = e.registros || [];
      let primerRegistroEmpValido = '';
      let primerRegistroEmpPeriodo = '';

      regsEmp.forEach(r => {
        const f = (typeof normalizarFechaStr === 'function') ? normalizarFechaStr(r.fecha) : (r.fecha || '').split('T')[0];
        if (!f || f > hoy_) return;

        if (esRegistroAsistenciaBase(r)) {
          if (!primerRegistroEmpValido || f < primerRegistroEmpValido) {
            primerRegistroEmpValido = f;
          }
          if (rangoIni && f >= rangoIni && (!primerRegistroEmpPeriodo || f < primerRegistroEmpPeriodo)) {
            primerRegistroEmpPeriodo = f;
          }
        }
      });

      // Regla de inicio de evaluación por colaborador:
      // 1. Si el colaborador tiene fecha_ingreso válida y es posterior a rangoIni, se evalúa desde su ingreso (nuevo ingreso).
      // 2. Si no tiene fecha_ingreso, verificamos su primer registro histórico en la base (primerRegistroEmpValido).
      //    Si ese primer registro es posterior a rangoIni, se toma como inicio aproximado.
      // 3. De lo contrario, se evalúa desde el inicio del período (rangoIni).
      let inicioColaborador = (typeof obtenerFechaInicioEfectivaEmpleado === 'function')
        ? obtenerFechaInicioEfectivaEmpleado(e, rangoIni)
        : (e.fecha_ingreso || primerRegistroEmpValido || null);

      let evalIni = (inicioColaborador && inicioColaborador > rangoIni) ? inicioColaborador : (rangoIni || finAuditoriaMax);
      let evalFin = rangoFin <= finAuditoriaMax ? rangoFin : finAuditoriaMax;

      let diasHabEmp = [];
      if (evalIni <= evalFin) {
        if (rangoIni && evalIni === rangoIni) {
          diasHabEmp = diasHabilesFijo;
        } else {
          diasHabEmp = (typeof obtenerDiasHabiles === 'function') ? obtenerDiasHabiles(evalIni, evalFin) : [];
        }
      }

      const esperadas = diasHabEmp.length;
      let diasOrdinariosEfectivos = new Set();
      let diasVacaciones = new Set();
      let diasJustificados = new Set();
      let diasExtrasEfectivos = new Set();

      regsEmp.forEach(r => {
        const f = (typeof normalizarFechaStr === 'function') ? normalizarFechaStr(r.fecha) : (r.fecha || '').split('T')[0];
        if (!f || f < evalIni || f > evalFin) return;

        const t = (r.tipo || '').toUpperCase();
        const just = (r.justificado || '').toUpperCase();
        const razon = (r.razon_ausencia || r.razon_justificac || '').toUpperCase();
        const esHab = diasHabEmp.includes(f);

        // Permisos médicos, calamidad doméstica, permisos personales, faltas justificadas
        const esPermisoOJustificado = (
          t === 'PERMISO_MEDICO' || t.includes('MEDIC') ||
          t === 'CALAMIDAD_DOMESTICA' || t.includes('CALAMIDAD') ||
          t === 'PERMISO_PERSONAL' || t === 'PERMISO' ||
          t === 'FALTA_JUSTIFICADA' || t.includes('JUSTIFICAD') ||
          t === 'CUMPLEANOS' || t.includes('LICENCIA') ||
          just === 'SI' ||
          razon.includes('MEDIC') || razon.includes('CALAMIDAD') || razon.includes('PERMISO') || razon.includes('JUSTIFIC')
        );

        // Vacaciones
        const esVacacion = (t === 'VACACIONES' || t === 'VACACION' || razon.includes('VACACI'));

        if (esVacacion) {
          if (esHab) diasVacaciones.add(f);
        } else if (esPermisoOJustificado) {
          if (esHab) diasJustificados.add(f);
        } else if (t === 'ENTRADA' || t === 'CAMPO' || t === 'ENTRADA_CAMPO' || t === 'TRABAJO_DE_CAMPO' || t === 'RETORNO_CAMPO' || t === 'SALIDA' || (r.hora && String(r.hora).trim().length >= 4)) {
          if (esHab) {
            diasOrdinariosEfectivos.add(f);
          } else {
            diasExtrasEfectivos.add(f);
          }
        }
      });

      // Incorporar vacaciones registradas en el módulo de vacaciones de RRHH
      const vacsRRHH = (window.vacacionesData && Array.isArray(window.vacacionesData.vacaciones)) ? window.vacacionesData.vacaciones : (Array.isArray(window._vacacionesCache) ? window._vacacionesCache : []);
      if (vacsRRHH.length > 0) {
        vacsRRHH.forEach(v => {
          if (v && (String(v.empleadoId) === String(e.id) || String(v.id_empleado) === String(e.id))) {
            const fv = (typeof normalizarFechaStr === 'function') ? normalizarFechaStr(v.fecha) : (v.fecha || '').split('T')[0];
            if (fv && fv >= evalIni && fv <= evalFin && diasHabEmp.includes(fv)) {
              diasVacaciones.add(fv);
            }
          }
        });
      }

      // Identificar fechas exactas de inasistencias injustificadas (Diferencia)
      // CRÍTICO: Excluir estrictamente la fecha actual (hoy) ya que la jornada está en curso
      const fechasDiferencia = [];
      diasHabEmp.forEach(d => {
        if (d <= evalFin && !diasOrdinariosEfectivos.has(d) && !diasVacaciones.has(d) && !diasJustificados.has(d)) {
          fechasDiferencia.push(d);
        }
      });

      const ordinarias = diasOrdinariosEfectivos.size;
      const extras = diasExtrasEfectivos.size;

      // Vacaciones tomadas según requerimiento oficial
      const vInfo = kpiVacIndiv[e.id] || (e.cedula && kpiVacIndiv[e.cedula]) || null;
      const tomadasOficial = (vInfo && vInfo.tomadas != null && !isNaN(parseFloat(vInfo.tomadas))) ? parseFloat(vInfo.tomadas) : null;
      const vacaciones = (esVistaConsolidada && tomadasOficial !== null) ? tomadasOficial : diasVacaciones.size;

      // Proteger vacaciones oficiales: si en RRHH tiene registradas más vacaciones que las detectadas en marcas de asistencia,
      // la diferencia no debe imputarse como falta injustificada
      const vacsSinFechaMarcada = Math.max(0, vacaciones - diasVacaciones.size);
      const diferencia = Math.max(0, fechasDiferencia.length - vacsSinFechaMarcada);

      // Cumplimiento (%): Los permisos médicos, vacaciones y faltas justificadas están protegidos y no descuentan cumplimiento
      let pct = esperadas > 0 ? (((esperadas - diferencia) / esperadas) * 100) : 100;
      if (pct > 100) pct = 100;
      if (pct < 0) pct = 0;
      pct = Math.round(pct * 10) / 10;

      totalOrdinarias += ordinarias;
      totalEsperadas += esperadas;
      totalVacaciones += vacaciones;
      totalExtras += extras;
      totalDiferencias += diferencia;
      sumaKpis += pct;

      let rangoTexto = '';
      if (evalIni === evalFin) {
        rangoTexto = evalIni && evalIni.length >= 10 ? `${evalIni.substring(8, 10)}/${evalIni.substring(5, 7)}` : evalIni;
      } else {
        const pIni = evalIni && evalIni.length >= 10 ? `${evalIni.substring(8, 10)}/${evalIni.substring(5, 7)}` : (evalIni || '--');
        const pFin = evalFin && evalFin.length >= 10 ? `${evalFin.substring(8, 10)}/${evalFin.substring(5, 7)}` : (evalFin || '--');
        rangoTexto = `${pIni} — ${pFin}`;
      }

      datosTabla.push({
        id: e.id,
        nombre: e.nombre || 'Desconocido',
        cargo: e.cargo || e.area || 'Sin cargo',
        area: e.area || e.departamento || '',
        evalIni: evalIni,
        evalFin: evalFin,
        rangoTexto: rangoTexto,
        inicioEmp: primerRegistroEmpValido || evalIni,
        esperadas: esperadas,
        ordinarias: ordinarias,
        vacaciones: vacaciones,
        diferencia: diferencia,
        fechasDiferencia: fechasDiferencia,
        diasJustificados: diasJustificados.size,
        extras: extras,
        pct: pct
      });
    });

    datosTabla.sort((a, b) => b.diferencia - a.diferencia || a.pct - b.pct);

    // Cumplimiento Global Ponderado: (Total Esperadas - Total Diferencias) / Total Esperadas
    const promedioGral = totalEsperadas > 0
      ? (Math.max(0, ((totalEsperadas - totalDiferencias) / totalEsperadas) * 100)).toFixed(1)
      : '100.0';

    if (document.getElementById('lblModalHistOrdinarias')) document.getElementById('lblModalHistOrdinarias').textContent = totalOrdinarias.toLocaleString();
    if (document.getElementById('lblModalHistEsperadas')) document.getElementById('lblModalHistEsperadas').textContent = totalEsperadas.toLocaleString();
    if (document.getElementById('lblModalHistVacaciones')) document.getElementById('lblModalHistVacaciones').textContent = Math.round(totalVacaciones).toLocaleString();
    if (document.getElementById('lblModalHistDiferencia')) document.getElementById('lblModalHistDiferencia').textContent = totalDiferencias.toLocaleString();
    if (document.getElementById('lblModalHistExtras')) document.getElementById('lblModalHistExtras').textContent = totalExtras.toLocaleString();
    if (document.getElementById('lblModalHistPromedio')) document.getElementById('lblModalHistPromedio').textContent = `${promedioGral}%`;

    window._datosHistoricoBaseModal = datosTabla;

    const txtSearch = document.getElementById('txtBuscarHistoricoBase');
    if (txtSearch && txtSearch.value.trim()) {
      window.filtrarTablaHistoricoBase(txtSearch.value);
    } else {
      window.renderFilasHistoricoBase(datosTabla);
    }
  } catch (err) {
    console.error('Error al procesar datos histórico:', err);
    if (typeof mostrarToast === 'function') {
      mostrarToast('Error al procesar: ' + err.message, 'error');
    }
  }
};

window.cerrarModalDesgloseHistoricoBase = function () {
  const modal = document.getElementById('modalDesgloseHistoricoBase');
  if (modal) {
    modal.classList.add('hidden');
    modal.style.display = 'none';
  }
};

window.renderFilasHistoricoBase = function (lista) {
  const tbody = document.getElementById('tbodyModalHistoricoBase');
  if (!tbody) return;

  if (!lista || lista.length === 0) {
    tbody.innerHTML = `<tr><td colspan="10" style="padding: 25px; text-align: center; color: var(--g500);">No se encontraron colaboradores en este período.</td></tr>`;
    return;
  }

  let html = '';
  lista.forEach((item, idx) => {
    let colorPct = '#ef4444';
    let badgeEstado = '';

    if (item.pct >= 95) {
      colorPct = '#15803d';
      badgeEstado = `<span style="background: #dcfce7; color: #15803d; padding: 2px 6px; border-radius: 6px; font-weight: 800; font-size: 11px; border: 1px solid #bbf7d0; display: inline-flex; align-items: center; gap: 3px;"><i class="fas fa-check-circle"></i> 95%+</span>`;
    } else if (item.pct >= 85) {
      colorPct = '#b45309';
      badgeEstado = `<span style="background: #fef3c7; color: #b45309; padding: 2px 6px; border-radius: 6px; font-weight: 800; font-size: 11px; border: 1px solid #fde68a; display: inline-flex; align-items: center; gap: 3px;"><i class="fas fa-exclamation-circle"></i> 85%+</span>`;
    } else {
      colorPct = '#b91c1c';
      badgeEstado = `<span style="background: #fee2e2; color: #b91c1c; padding: 2px 6px; border-radius: 6px; font-weight: 800; font-size: 11px; border: 1px solid #fca5a5; display: inline-flex; align-items: center; gap: 3px;"><i class="fas fa-times-circle"></i> &lt;85%</span>`;
    }

    const inicial = escapeHtml((item.nombre || '?').charAt(0));
    const nombreEsc = escapeHtml(item.nombre || '');
    const cargoEsc = escapeHtml(item.cargo || '');

    // Formateo de fechas de inasistencia en la columna Diferencia
    let fechasDifHtml = '';
    if (item.diferencia === 0) {
      fechasDifHtml = `<span style="font-weight: 800; padding: 2px 8px; border-radius: 6px; font-size: 11px; background: #dcfce7; color: #15803d; border: 1px solid #bbf7d0;">0</span>`;
    } else {
      const fArr = item.fechasDiferencia || [];
      const fmtFechas = fArr.map(f => {
        const parts = f.split('-');
        return {
          iso: f,
          label: parts.length === 3 ? `${parts[2]}/${parts[1]}` : f
        };
      });
      const fullList = fmtFechas.map(x => `${x.label} (${x.iso})`).join(', ');
      let displayFechas = '';
      if (fmtFechas.length <= 3) {
        displayFechas = fmtFechas.map(x => `<button type="button" onclick="window.irADetalleFecha('${item.id}', '${x.iso}')" class="btn-chip-dif" title="Clic para ir a regularizar el ${x.iso} en Detalle de Empleado">${x.label}</button>`).join(' ');
      } else {
        const primeros = fmtFechas.slice(0, 2).map(x => `<button type="button" onclick="window.irADetalleFecha('${item.id}', '${x.iso}')" class="btn-chip-dif" title="Clic para ir a regularizar el ${x.iso} en Detalle de Empleado">${x.label}</button>`).join(' ');
        const restantes = fmtFechas.length - 2;
        displayFechas = `${primeros} <button type="button" onclick="window.irADetalleFecha('${item.id}', '${fmtFechas[2].iso}')" class="btn-chip-dif" title="Ver ${restantes} fechas más en Detalle de Empleado">+${restantes}</button>`;
      }

      fechasDifHtml = `
            <div style="display: flex; flex-direction: column; align-items: center; gap: 3px;">
              <span style="font-weight: 800; padding: 1px 7px; border-radius: 6px; font-size: 11px; background: #fee2e2; color: #b91c1c; border: 1px solid #fca5a5;" title="Total inasistencias sin justificar: ${item.diferencia}">
                -${item.diferencia}
              </span>
              <div style="display: flex; align-items: center; gap: 3px; flex-wrap: wrap; justify-content: center; max-width: 155px;">
                ${displayFechas}
              </div>
            </div>
          `;
    }

    html += `
          <tr style="border-bottom: 1px solid #f1f5f9; background: #ffffff; transition: background 0.15s ease;" onmouseover="this.style.backgroundColor='#f8fafc'" onmouseout="this.style.backgroundColor='#ffffff'">
            <td style="padding: 6px 4px; text-align: center; color: var(--g500); font-weight: 700; font-size: 11px;">${idx + 1}</td>
            <td style="padding: 6px 6px; overflow: hidden;">
              <div style="display: flex; align-items: center; gap: 6px; min-width: 0;">
                <div style="width: 24px; height: 24px; border-radius: 50%; background: #eff6ff; color: #2563eb; display: flex; align-items: center; justify-content: center; font-weight: 700; font-size: 10px; flex-shrink: 0; border: 1px solid #bfdbfe;">
                  ${inicial}
                </div>
                <div style="min-width: 0; flex: 1;">
                  <strong style="color: #1e293b; font-size: 11.5px; display: block; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;" title="${nombreEsc}">${nombreEsc}</strong>
                  <div style="font-size: 11px; color: #64748b; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;" title="${cargoEsc}">${cargoEsc}</div>
                </div>
              </div>
            </td>
            <td style="padding: 6px 4px; text-align: center; font-size: 11px; color: #475569; font-weight: 600; white-space: nowrap;" title="Rango evaluado">${item.rangoTexto}</td>
            <td style="padding: 6px 4px; text-align: center; font-weight: 700; color: #1e293b; font-size: 11.5px;">${item.esperadas}</td>
            <td style="padding: 6px 4px; text-align: center; font-weight: 800; color: #2563eb; font-size: 11.5px;">${item.ordinarias}</td>
            <td style="padding: 6px 4px; text-align: center; font-weight: 700; color: #0284c7; font-size: 11.5px;">
              <span style="${item.vacaciones > 0 ? 'background: #e0f2fe; padding: 2px 6px; border-radius: 6px; border: 1px solid #bae6fd;' : ''}" title="${item.vacaciones} días de vacaciones tomadas">${item.vacaciones}</span>
            </td>
            <td style="padding: 6px 4px; text-align: center;">
              ${fechasDifHtml}
            </td>
            <td style="padding: 6px 4px; text-align: center; font-weight: 700; color: #6366f1; font-size: 11.5px;">+${item.extras}</td>
            <td style="padding: 6px 4px; text-align: center;">
              <strong style="color: ${colorPct}; font-size: 12px;">${item.pct.toFixed(1)}%</strong>
            </td>
            <td style="padding: 6px 4px; text-align: center;">
              <div style="display: flex; align-items: center; justify-content: center; gap: 4px;">
                ${badgeEstado}
                <button type="button" onclick="mostrarDetalle('${item.id}'); window.cerrarModalDesgloseHistoricoBase();" style="border: 1px solid #cbd5e1; background: #f8fafc; border-radius: 5px; padding: 2px 6px; font-size: 11px; font-weight: 700; color: #334155; cursor: pointer; display: inline-flex; align-items: center; gap: 2px; transition: all 0.15s ease;" onmouseover="this.style.background='#e2e8f0'" onmouseout="this.style.background='#f8fafc'" title="Ver expediente">
                  <i class="fas fa-eye" style="color: #2563eb; font-size: 10px;"></i>
                </button>
              </div>
            </td>
          </tr>
        `;
  });

  tbody.innerHTML = html;
};

window.filtrarTablaHistoricoBase = function (term) {
  if (!window._datosHistoricoBaseModal) return;
  const q = (term || '').toLowerCase().trim();
  if (!q) {
    window.renderFilasHistoricoBase(window._datosHistoricoBaseModal);
    return;
  }
  const filtrados = window._datosHistoricoBaseModal.filter(i =>
    (i.nombre && i.nombre.toLowerCase().includes(q)) ||
    (i.cargo && i.cargo.toLowerCase().includes(q)) ||
    (i.area && i.area.toLowerCase().includes(q))
  );
  window.renderFilasHistoricoBase(filtrados);
};

window.exportarTablaHistoricoBaseExcel = window.exportarDiferenciasExcel = async function () {
  const lista = window._datosHistoricoBaseModal;
  if (!lista || !lista.length) {
    if (typeof mostrarToast === 'function') mostrarToast('No hay datos para exportar', 'warning');
    return;
  }
  try {
    await window.asegurarXLSX();
    const rows = lista.map((it, idx) => {
      const fArr = it.fechasDiferencia || [];
      const fechasStr = fArr.map(f => {
        const p = f.split('-');
        return p.length === 3 ? `${p[2]}/${p[1]}/${p[0]}` : f;
      }).join(', ');

      return {
        '#': idx + 1,
        'Colaborador': it.nombre,
        'Cargo': it.cargo,
        'Área': it.area,
        'Rango Evaluado': it.rangoTexto,
        'Asistencias Esperadas': it.esperadas,
        'Asistencias Ordinarias': it.ordinarias,
        'Vacaciones Tomadas': it.vacaciones,
        'Permisos y Justificaciones': it.diasJustificados || 0,
        'Diferencia (Ausencias Injustificadas)': it.diferencia > 0 ? -it.diferencia : 0,
        'Fechas Inasistencias': fechasStr || 'Ninguna',
        'Días Extras': it.extras,
        '% Cumplimiento': `${it.pct.toFixed(1)}%`,
        'Estado': it.pct >= 95 ? 'Excelente' : (it.pct >= 85 ? 'Aceptable' : 'Crítico')
      };
    });
    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Desglose Asistencia");
    const fHoy = (typeof getLocalHoyStr === 'function') ? getLocalHoyStr() : new Date().toISOString().split('T')[0];
    const selModal = document.getElementById('selPeriodoModalHistorico');
    const perLabel = selModal ? (selModal.options[selModal.selectedIndex]?.text || '').replace(/[^a-zA-Z0-9]/g, '_').replace(/_+/g, '_').slice(0, 30) : '';
    const sufijoPer = perLabel ? `_${perLabel}` : '';
    XLSX.writeFile(wb, `Reporte_Diferencias_Asistencia${sufijoPer}_${fHoy}.xlsx`);
    if (typeof mostrarToast === 'function') mostrarToast('Desglose de diferencias exportado a Excel', 'success');
  } catch (e) {
    console.error('Error exportando excel diferencias:', e);
    if (typeof mostrarToast === 'function') mostrarToast('Error al exportar Excel: ' + e.message, 'error');
  }
};

// ============================================================
// NAVEGACIÓN DIRECTA: A FECHA ESPECÍFICA EN DETALLE DE EMPLEADO
// Detecta automáticamente el período (actual o anterior) de la fecha
// ============================================================
window.irADetalleFecha = function (empleadoId, fechaIso) {
  if (typeof window.cerrarModalDesgloseHistoricoBase === 'function') {
    window.cerrarModalDesgloseHistoricoBase();
  }
  let idxPer = 0;
  if (Array.isArray(periodos) && fechaIso) {
    const found = periodos.findIndex(p => p && fechaIso >= p.inicio && fechaIso <= p.fin);
    if (found >= 0) {
      idxPer = found;
    } else {
      const foundClosest = periodos.findIndex(p => p && fechaIso >= p.inicio);
      if (foundClosest >= 0) idxPer = foundClosest;
    }
  }
  if (typeof window.mostrarDetalle === 'function') {
    window.mostrarDetalle(empleadoId, idxPer, null, null, fechaIso);
  }
};

window.enfocarFechaEnDetalle = function (fecha, reintentos = 6) {
  if (!fecha) return;
  if (typeof window.detSeleccionarTab === 'function') window.detSeleccionarTab('asistencia', true);
  const rowId = 'fila-fecha-' + fecha;
  const row = document.getElementById(rowId);
  if (!row) {
    if (reintentos > 0) {
      setTimeout(() => window.enfocarFechaEnDetalle(fecha, reintentos - 1), 180);
      return;
    }
    if (typeof mostrarToast === 'function') {
      mostrarToast('Fecha ' + fecha + ' no encontrada en el período visualizado.', 'info');
    }
    return;
  }
  row.scrollIntoView({ behavior: 'smooth', block: 'center' });
  row.classList.remove('fila-resaltada-regularizar');
  void row.offsetWidth; // Forzar reflow para reiniciar animación
  row.classList.add('fila-resaltada-regularizar');

  setTimeout(() => {
    row.classList.remove('fila-resaltada-regularizar');
  }, 5000);

  // Abrir automáticamente el modal de edición para agilizar la gestión
  if (window.idDetalleActual && typeof window.abrirModalGestionJornada === 'function') {
    setTimeout(() => {
      window.abrirModalGestionJornada(window.idDetalleActual, fecha);
    }, 250);
  }
};

// ============================================================
// SOLICITUD DE REGULARIZACIÓN AL COLABORADOR VÍA WHATSAPP
// Estrictamente enfocado en fechas pendientes dentro del período actual
// ============================================================
window.solicitarRegularizacionWhatsApp = function (empleadoId, fechaIso, motivo = 'Inasistencia') {
  const pool = (typeof empCache !== 'undefined' && empCache.length) ? empCache : (window.empCache || []);
  const emp = pool.find(x => String(x.id).trim() === String(empleadoId).trim())
    || (window.empEliminadosCache || []).find(x => String(x.id).trim() === String(empleadoId).trim());

  if (!emp) {
    if (typeof mostrarToast === 'function') mostrarToast('Colaborador no encontrado', 'error');
    return;
  }

  // Verificar si la fecha corresponde al período actual
  const pActual = (typeof periodos !== 'undefined' && Array.isArray(periodos) && periodos[0]) ? periodos[0] : null;
  if (pActual && fechaIso) {
    if (fechaIso < pActual.inicio || fechaIso > pActual.fin) {
      if (typeof mostrarToast === 'function') {
        mostrarToast(`⚠️ La fecha ${fechaIso} no pertenece al período actual (${pActual.inicio} a ${pActual.fin}).`, 'warn');
      }
    }
  }

  const nombreDest = (typeof obtenerPrimerNombreYPrimerApellido === 'function')
    ? obtenerPrimerNombreYPrimerApellido(emp.nombre)
    : ((emp.nombre || 'Colaborador').trim().split(' ')[0]);

  const fParts = (fechaIso || '').split('-');
  const fFmt = (fParts.length === 3) ? `${fParts[2]}/${fParts[1]}/${fParts[0]}` : fechaIso;

  const mensaje = `Estimado(a) *${nombreDest}*, le saludamos de Supervisión T-Control.\n\nLe recordamos que dentro del *período actual* mantiene pendiente la regularización de su asistencia de la fecha *${fFmt}* (Novedad: *${motivo}*).\n\nPor favor remita su justificativo médico o laboral correspondiente para asentar su jornada en nómina.\n\n¡Muchas gracias! 📋`;

  // Si existe el modal de WhatsApp individual, abrirlo con este mensaje preconfigurado
  if (typeof window.abrirModalMensajeIndividualWhatsApp === 'function') {
    window.abrirModalMensajeIndividualWhatsApp(emp.id);
    setTimeout(() => {
      const txt = document.getElementById('txtMensajeWaIndividual');
      if (txt) {
        txt.value = mensaje;
        if (typeof window.actualizarContadorCaracteresWa === 'function') window.actualizarContadorCaracteresWa();
      }
    }, 180);
  } else {
    // Fallback: abrir wa.me directamente
    const rawTel = (emp.telefono || emp.celular || emp.whatsapp || '').toString().trim();
    const numWa = (typeof window.normalizarNumeroParaWhatsApp === 'function')
      ? window.normalizarNumeroParaWhatsApp(rawTel)
      : rawTel.replace(/[^\d]/g, '');
    if (numWa) {
      window.open(`https://wa.me/${numWa}?text=${encodeURIComponent(mensaje)}`, '_blank');
    } else {
      if (typeof mostrarToast === 'function') mostrarToast('El colaborador no tiene teléfono registrado para WhatsApp', 'error');
    }
  }
};

window.solicitarRegularizacionWhatsAppModal = function () {
  const ctx = window._modalJornadaContexto;
  if (!ctx) return;
  const motivo = ctx.razonActual || (ctx.faltanteJornada > 0 ? 'Jornada Incompleta' : (!ctx.tieneAsistencia ? 'Inasistencia' : 'Sin Salida/Entrada'));
  window.solicitarRegularizacionWhatsApp(ctx.empleadoId, ctx.fecha, motivo);
};

// ==========================================
// EVENTO: ACTUALIZACIÓN REACTIVA DE REGISTROS ARCHIVADOS (SHEETS / INDEXEDDB)
// ==========================================
window.addEventListener('archivadosActualizados', function (ev) {
  console.log('🔄 Registros archivados sincronizados, refrescando datos de supervisión...');
  const archivados = (ev && ev.detail && ev.detail.registros) ? ev.detail.registros : [];
  if (archivados && archivados.length && Array.isArray(empCache)) {
    const empMap = {};
    empCache.forEach(e => {
      empMap[String(e.id).trim()] = e;
      if (e.cedula) empMap[String(e.cedula).trim()] = e;
    });

    archivados.forEach(r => {
      const eid = String(r.empleadoId || r.id_empleado || (r.id ? String(r.id).split('_')[0] : '')).trim();
      if (eid && empMap[eid]) {
        const emp = empMap[eid];
        if (!emp.registros) emp.registros = [];
        const f = (typeof normalizarFechaStr === 'function') ? normalizarFechaStr(r.fecha) : r.fecha;
        const tipo = String(r.tipo || r.tipo_registro || '').trim().toUpperCase();
        const regExistente = emp.registros.find(er => er.fecha === f && er.tipo === tipo);
        if (!regExistente) {
          emp.registros.push({
            id: r.id || `arch_${eid}_${f}_${tipo}`,
            fecha: f,
            tipo: tipo,
            hora: r.hora || '00:00:00',
            almuerzo: r.almuerzo || '',
            modo: r.modo || 'OFICINA',
            horasExtra: r.horasExtra || 'NO',
            justificado: r.justificado || '',
            razon_justificac: r.razon_justificac || '',
            razon_ausencia: r.razon_ausencia || '',
            razon_permiso: r.razon_permiso || '',
            permiso_personal_mins: Number(r.permiso_personal_mins || 0),
            permiso_medico_mins: Number(r.permiso_medico_mins || 0),
            tiempo_justificado_mins: Number(r.tiempo_justificado_mins || 0)
          });
        } else {
          if (r.tiempo_justificado_mins) regExistente.tiempo_justificado_mins = Number(r.tiempo_justificado_mins);
          if (r.permiso_personal_mins) regExistente.permiso_personal_mins = Number(r.permiso_personal_mins);
          if (r.permiso_medico_mins) regExistente.permiso_medico_mins = Number(r.permiso_medico_mins);
          if (r.razon_permiso && !regExistente.razon_permiso) regExistente.razon_permiso = r.razon_permiso;
        }
      }
    });
  }

  // Ocultar banner de sincronización
  const banner = document.getElementById('bannerSincronizandoHistorico');
  if (banner) banner.style.display = 'none';

  // Si el modal de desglose histórico está visible, recalcularlo inmediatamente
  const modal = document.getElementById('modalDesgloseHistoricoBase');
  if (modal && modal.style.display !== 'none' && !modal.classList.contains('hidden')) {
    const selModal = document.getElementById('selPeriodoModalHistorico');
    const valorSel = selModal ? selModal.value : 'ANUAL';
    if (typeof window.procesarYRenderizarHistoricoBase === 'function') {
      window.procesarYRenderizarHistoricoBase(valorSel);
    }
  }
});

window.forzarSincronizacionHistorica = async function () {
  try {
    const banner = document.getElementById('bannerSincronizandoHistorico');
    if (banner) banner.style.display = 'flex';
    const btnIcon = document.getElementById('iconoSyncHistorico');
    if (btnIcon) btnIcon.classList.add('fa-spin');

    if (typeof mostrarToast === 'function') {
      mostrarToast('Sincronizando histórico completo desde Sheets (esto puede tomar ~40s)...', 'info');
    }

    if (window.USE_FIREBASE && window.FirebaseBackend && typeof window.FirebaseBackend.obtenerDatosSupervisor === 'function') {
      const res = await window.FirebaseBackend.obtenerDatosSupervisor({ force: true, forceSheets: true });
      if (res && res.empleados) {
        empCache = res.empleados;
        if (window.ReglasJornada) window.ReglasJornada.registrarHorarios(empCache);
      }
    } else if (typeof jsonpRequest === 'function') {
      const res = await jsonpRequest({ accion: 'obtenerDatosSupervisor', force: true, forceSheets: true });
      if (res && res.empleados) {
        empCache = res.empleados;
        if (window.ReglasJornada) window.ReglasJornada.registrarHorarios(empCache);
      }
    }

    if (btnIcon) btnIcon.classList.remove('fa-spin');
    if (banner) banner.style.display = 'none';
    if (typeof mostrarToast === 'function') {
      mostrarToast('¡Sincronización histórica completada exitosamente!', 'success');
    }

    const selModal = document.getElementById('selPeriodoModalHistorico');
    const valorSel = selModal ? selModal.value : 'ANUAL';
    window.procesarYRenderizarHistoricoBase(valorSel);
  } catch (err) {
    console.error('Error al forzar sincronización histórica:', err);
    const btnIcon = document.getElementById('iconoSyncHistorico');
    if (btnIcon) btnIcon.classList.remove('fa-spin');
    const banner = document.getElementById('bannerSincronizandoHistorico');
    if (banner) banner.style.display = 'none';
    if (typeof mostrarToast === 'function') {
      mostrarToast('Error en la sincronización: ' + err.message, 'error');
    }
  }
};

// ==========================================
// MODAL DESGLOSE DE VACACIONES (GOCE ANUAL)
// ==========================================
// Pasantes y quien tiene menos de 1 año de servicio (fecha de ingreso de CALCULAR_vacaciones)
// no intervienen en la auditoría: se listan como "No aplica" y no suman en los totales.
function motivoExclusionVacaciones(emp, vInfo) {
  if (emp && typeof esEmpleadoPasante === 'function' && esEmpleadoPasante(emp)) return 'Pasante';
  const ingreso = vInfo && vInfo.fechaIngreso ? String(vInfo.fechaIngreso) : '';
  if (/^\d{4}-\d{2}-\d{2}$/.test(ingreso)) {
    const aniversario = new Date(ingreso + 'T12:00:00');
    aniversario.setFullYear(aniversario.getFullYear() + 1);
    if (aniversario > new Date()) return 'Menos de 1 año';
  } else if (vInfo && vInfo.aniosServicio !== null && vInfo.aniosServicio !== undefined && parseFloat(vInfo.aniosServicio) < 1) {
    return 'Menos de 1 año';
  }
  return '';
}

// Totales de vacaciones de los colaboradores activos que sí aplican (tarjeta del dashboard y desglose)
function resumenVacaciones() {
  const kpiVacIndiv = window.kpiVacacionesIndividual || {};
  const activos = (empCache || []).filter(e => {
    const act = (e.estado === 'ACTIVO' || e.activo === 'SI' || e.activo === true || String(e.activo || '').toUpperCase() === 'SI');
    const excluido = (typeof esEmpleadoExcluidoAsistencia === 'function') ? esEmpleadoExcluidoAsistencia(e) : false;
    return act && !excluido && !window.esPersonalExterno(e) && !window.esPersonalPrueba(e);   // servicios externos quedan fuera de vacaciones
  });
  const r = { filas: [], adjudicadas: 0, tomadas: 0, restantes: 0, sumaKpis: 0, colabsConVac: 0, excluidos: 0 };
  activos.forEach(e => {
    const empKey = String(e.id).trim();
    const vInfo = kpiVacIndiv[empKey] || (e.cedula && kpiVacIndiv[String(e.cedula).trim()]) || kpiVacIndiv[e.id] || { adjudicadas: 0, tomadas: 0, restantes: 0 };
    const adj = parseFloat(vInfo.adjudicadas) || 0;
    const tom = parseFloat(vInfo.tomadas) || 0;
    const res = parseFloat(vInfo.restantes) || 0;
    const motivo = motivoExclusionVacaciones(e, vInfo);
    const tieneDatosVac = (adj > 0 || tom > 0 || res !== 0);
    let pct = 0;
    if (adj > 0) pct = Math.min(100, (tom / adj) * 100);
    else if (tom > 0) pct = 100;
    if (motivo) {
      r.excluidos++;
    } else {
      if (adj > 0 || tom > 0) { r.sumaKpis += pct; r.colabsConVac++; }
      r.adjudicadas += adj;
      r.tomadas += tom;
      r.restantes += res;
    }
    r.filas.push({
      id: e.id,
      nombre: e.nombre || 'Desconocido',
      cargo: e.cargo || e.area || 'Sin cargo',
      area: e.area || e.departamento || '',
      adjudicadas: adj,
      tomadas: tom,
      restantes: res,
      pct: pct,
      tieneDatosVac: tieneDatosVac,
      excluido: motivo
    });
  });
  r.tasaGlobal = r.adjudicadas > 0 ? Math.min(100, (r.tomadas / r.adjudicadas) * 100).toFixed(1) : '100.0';
  r.promedioIndiv = r.colabsConVac > 0 ? (r.sumaKpis / r.colabsConVac).toFixed(1) : r.tasaGlobal;
  return r;
}

window.renderizarTablaDesgloseVacaciones = function () {
  try {
    const resumen = resumenVacaciones();
    const datosTabla = resumen.filas;
    const totalAdjudicadas = resumen.adjudicadas;
    const totalTomadas = resumen.tomadas;
    const totalRestantes = resumen.restantes;

    // Ordenar: los que aplican con vacaciones (de menor % de goce a mayor), luego sin asignar, al final "No aplica"
    datosTabla.sort((a, b) => {
      if (!!a.excluido !== !!b.excluido) return a.excluido ? 1 : -1;
      if (a.tieneDatosVac !== b.tieneDatosVac) return a.tieneDatosVac ? -1 : 1;
      if (a.pct !== b.pct) return a.pct - b.pct;
      return b.restantes - a.restantes;
    });

    const tasaGlobal = resumen.tasaGlobal;
    const promedioIndiv = resumen.promedioIndiv;
    const formatDias = (n) => (n % 1 === 0 ? n : n.toFixed(1));

    if (document.getElementById('lblModalVacAdjudicadas')) document.getElementById('lblModalVacAdjudicadas').textContent = `${formatDias(totalAdjudicadas)} d`;
    if (document.getElementById('lblModalVacTomadas')) document.getElementById('lblModalVacTomadas').textContent = `${formatDias(totalTomadas)} d`;
    if (document.getElementById('lblModalVacRestantes')) document.getElementById('lblModalVacRestantes').textContent = `${formatDias(totalRestantes)} d`;
    if (document.getElementById('lblModalVacTasaGlobal')) document.getElementById('lblModalVacTasaGlobal').textContent = `${tasaGlobal}%`;
    if (document.getElementById('lblModalVacPromedioIndiv')) document.getElementById('lblModalVacPromedioIndiv').textContent = `${promedioIndiv}%`;

    window._datosVacacionesModal = datosTabla;
    window.renderFilasVacaciones(datosTabla);
  } catch (e) {
    console.error('Error en renderizarTablaDesgloseVacaciones:', e);
  }
};

window.abrirModalDesgloseVacaciones = function (forzarRecarga = false) {
  try {
    const modal = document.getElementById('modalDesgloseVacaciones');
    const tbody = document.getElementById('tbodyModalVacaciones');
    if (!modal) {
      console.error('Modal #modalDesgloseVacaciones no encontrado en el DOM');
      return;
    }

    modal.classList.remove('hidden');
    modal.style.display = 'flex';

    if (!empCache || !empCache.length) {
      if (tbody) tbody.innerHTML = (typeof tcFilas === 'function') ? tcFilas(8, 6) : `<tr><td colspan="8" style="padding: 25px; text-align: center; color: var(--g600);"><i class="fas fa-spinner fa-spin"></i> Cargando datos de colaboradores...</td></tr>`;
      return;
    }

    // 1. Intentar leer de localStorage si la memoria está vacía
    if (!window.kpiVacacionesIndividual || Object.keys(window.kpiVacacionesIndividual).length === 0) {
      try {
        const storedVac = localStorage.getItem('tcontrol_vacaciones_cache_v3') || localStorage.getItem('tcontrol_vacaciones_cache_v2');
        if (storedVac) {
          const parsedVac = JSON.parse(storedVac);
          if (parsedVac && parsedVac.kpiVacacionesIndividual && Object.keys(parsedVac.kpiVacacionesIndividual).length > 0) {
            window.kpiVacacionesIndividual = parsedVac.kpiVacacionesIndividual;
            if (parsedVac.kpiVacaciones) {
              window.kpiVacaciones = parsedVac.kpiVacaciones;
              window._kpiVacacionesCache = parsedVac.kpiVacaciones;
            }
          }
        }
      } catch (eCache) {}
    }

    const tieneDatos = window.kpiVacacionesIndividual && Object.keys(window.kpiVacacionesIndividual).length > 0;

    // Si ya tenemos datos y no se forzó recarga, renderizar de inmediato sin mostrar spinner
    if (tieneDatos && !forzarRecarga) {
      window.renderizarTablaDesgloseVacaciones();
      return;
    }

    // Si no tenemos datos, mostrar spinner de carga
    if (!tieneDatos) {
      if (tbody) {
        tbody.innerHTML = `<tr><td colspan="8" style="padding: 35px; text-align: center; color: #475569; font-weight: 600;">
          <i class="fas fa-spinner fa-spin" style="font-size: 24px; color: #0d9488; margin-bottom: 10px; display: block;"></i>
          Sincronizando desglose de vacaciones desde el servidor...
        </td></tr>`;
      }
    } else {
      // Si forzó recarga pero ya tenemos datos, renderizar los actuales mientras se refresca
      window.renderizarTablaDesgloseVacaciones();
    }

    window.sincronizarDatosVacaciones(false);
  } catch (err) {
    console.error('Error al abrir modal desglose de vacaciones:', err);
    if (typeof mostrarToast === 'function') {
      mostrarToast('Error al procesar el desglose de vacaciones: ' + err.message, 'error');
    }
  }
};

window.sincronizarDatosVacaciones = function (abrirModalDespues = false, btn = null) {
  let icon = null;
  if (btn) {
    icon = btn.querySelector('i');
    if (icon) icon.className = 'fas fa-spinner fa-spin';
    btn.disabled = true;
  }

  // Si ya hay una sincronización en curso, reusar la misma promesa para evitar duplicados
  if (window._sincronizandoVacacionesPromise) {
    return window._sincronizandoVacacionesPromise;
  }

  const tbody = document.getElementById('tbodyModalVacaciones');

  // Con el botón Actualizar (btn) se consulta la hoja aunque haya copia local
  const reqVac = (window.USE_FIREBASE && window.FirebaseBackend && typeof window.FirebaseBackend.procesarAccion === 'function')
    ? window.FirebaseBackend.procesarAccion({ accion: 'obtenerVacacionesEmpleado', force: !!btn })
    : jsonpRequest({ accion: 'obtenerVacacionesEmpleado', force: !!btn });

  window._sincronizandoVacacionesPromise = reqVac.then(vacRes => {
    if (vacRes && vacRes.ok && vacRes.kpiVacacionesIndividual && Object.keys(vacRes.kpiVacacionesIndividual).length > 0) {
      const rawIndiv = vacRes.kpiVacacionesIndividual || {};
      const limpio = {};
      let sumA = 0, sumT = 0, sumR = 0;
      for (const [k, v] of Object.entries(rawIndiv)) {
        const kl = String(k).toLowerCase().trim();
        if (!k || kl.includes('sumatoria') || kl.includes('total') || kl.includes('promedio') || kl.includes('resumen')) continue;
        const a = parseFloat(v.adjudicadas) || 0;
        const t = parseFloat(v.tomadas) || 0;
        const r = parseFloat(v.restantes) || 0;
        limpio[k] = { ...v, adjudicadas: a, tomadas: t, restantes: r };
        sumA += a;
        sumT += t;
        sumR += r;
      }
      window.kpiVacacionesIndividual = limpio;
      const globalVac = vacRes.kpiVacaciones || {};
      window.kpiVacaciones = {
        adjudicadas: sumA > 0 ? sumA : (parseFloat(globalVac.adjudicadas) || 0),
        tomadas: sumT > 0 ? sumT : (parseFloat(globalVac.tomadas) || 0),
        restantes: sumR !== 0 ? sumR : (parseFloat(globalVac.restantes) || 0)
      };
      window._kpiVacacionesCache = window.kpiVacaciones;
      try {
        // Si la respuesta salió de la caché, no se reescribe: renovaría lastSync y la caché nunca vencería
        if (vacRes.desdeCache) throw 'desdeCache';
        const cacheData = JSON.stringify({
          vacaciones: vacRes.vacaciones || [],
          kpiVacaciones: window.kpiVacaciones,
          kpiVacacionesIndividual: limpio,
          formato: Object.values(rawIndiv).some(v => v && v.fechaIngreso !== undefined) ? 4 : (Object.values(rawIndiv).some(v => v && v.anioAnterior !== undefined) ? 3 : 1),
          lastSync: new Date().toISOString()
        });
        localStorage.setItem('tcontrol_vacaciones_cache_v3', cacheData);
        localStorage.setItem('tcontrol_vacaciones_cache_v2', cacheData);
      } catch(e) {}

      // Actualizar tarjeta KPI en el dashboard principal
      if (typeof window.renderDetailedKPIs === 'function') {
        window.renderDetailedKPIs();
      }

      // Renderizar modal sin volver a disparar sincronización (evita bucles infinitos)
      window.renderizarTablaDesgloseVacaciones();

      if (btn && typeof mostrarToast === 'function') {
        mostrarToast('Desglose de vacaciones actualizado con éxito', 'success');
      }
      return true;
    } else {
      // Si la respuesta falló o no trajo datos individuales, revisar si hay caché previa
      const hayCache = window.kpiVacacionesIndividual && Object.keys(window.kpiVacacionesIndividual).length > 0;
      if (hayCache) {
        window.renderizarTablaDesgloseVacaciones();
        if (btn && typeof mostrarToast === 'function') {
          mostrarToast('Datos cargados desde caché local.', 'info');
        }
        return true;
      }
      throw new Error((vacRes && vacRes.error) || 'El servidor de Google Sheets tardó demasiado en responder.');
    }
  }).catch(err => {
    console.error('Error al sincronizar vacaciones:', err);
    if (tbody) {
      tbody.innerHTML = `<tr><td colspan="8" style="padding: 25px; text-align: center; color: #ef4444;">
        <i class="fas fa-exclamation-triangle" style="font-size: 22px; margin-bottom: 8px; display: block;"></i>
        <div style="font-weight: 600; margin-bottom: 6px;">No se pudieron sincronizar las vacaciones desde Google Sheets.</div>
        <div style="font-size: 11px; color: #64748b; margin-bottom: 12px;">${(typeof escapeHtml === 'function') ? escapeHtml(err.message || 'Tiempo de espera agotado') : (err.message || 'Tiempo de espera agotado')}</div>
        <button type="button" onclick="window.sincronizarDatosVacaciones(true)" class="btn" style="padding: 5px 14px; font-size: 11.5px; background: #fee2e2; border: 1px solid #fca5a5; color: #b91c1c; border-radius: 6px; cursor: pointer; font-weight: 700;">
          <i class="fas fa-sync-alt" style="margin-right: 4px;"></i> Reintentar sincronización
        </button>
      </td></tr>`;
    }
    if (btn && typeof mostrarToast === 'function') {
      mostrarToast('Error al actualizar vacaciones: ' + err.message, 'error');
    }
    return false;
  }).finally(() => {
    window._sincronizandoVacacionesPromise = null;
    if (btn) {
      if (icon) icon.className = 'fas fa-sync-alt';
      btn.disabled = false;
    }
  });

  return window._sincronizandoVacacionesPromise;
};

// La copia local de vacaciones se renovó en segundo plano: repintar tarjeta del dashboard y desglose abierto
window.addEventListener('vacacionesActualizadas', () => {
  try {
    if (typeof window.renderDetailedKPIs === 'function') window.renderDetailedKPIs();
    const modal = document.getElementById('modalDesgloseVacaciones');
    if (modal && modal.style.display !== 'none' && !modal.classList.contains('hidden')) window.renderizarTablaDesgloseVacaciones();
  } catch (e) { console.warn('Vacaciones actualizadas:', e); }
});

window.recargarDesgloseVacaciones = function (btn) {
  window.sincronizarDatosVacaciones(true, btn);
};

window.cerrarModalDesgloseVacaciones = function () {
  const modal = document.getElementById('modalDesgloseVacaciones');
  if (modal) {
    modal.classList.add('hidden');
    modal.style.display = 'none';
  }
};

window.renderFilasVacaciones = function (lista) {
  const tbody = document.getElementById('tbodyModalVacaciones');
  if (!tbody) return;

  if (!lista || lista.length === 0) {
    tbody.innerHTML = `<tr><td colspan="8" style="padding: 20px; text-align: center; color: var(--g500);">No se encontraron colaboradores.</td></tr>`;
    return;
  }

  const formatDias = (n) => (n % 1 === 0 ? n : n.toFixed(1));
  let html = '';
  lista.forEach((item, idx) => {
    let colorPct = '#0284c7';
    let badgeEstado = '';

    if (item.excluido) {
      colorPct = '#94a3b8';
      badgeEstado = `<span style="background: #f8fafc; color: #64748b; padding: 2px 8px; border-radius: 10px; font-weight: 700; font-size: 11px; border: 1px dashed #cbd5e1; white-space: nowrap; cursor: help;" title="No interviene en los cálculos de la auditoría: ${escapeHtml(item.excluido)}"><i class="fas fa-ban"></i> No aplica</span>`;
    } else if (!item.tieneDatosVac) {
      colorPct = '#94a3b8';
      badgeEstado = `<span style="background: #f1f5f9; color: #64748b; padding: 2px 8px; border-radius: 10px; font-weight: 700; font-size: 11px; border: 1px solid #e2e8f0;"><i class="fas fa-minus"></i> Sin Asignar</span>`;
    } else if (item.pct >= 100) {
      colorPct = '#10b981';
      badgeEstado = `<span style="background: #dcfce7; color: #15803d; padding: 2px 8px; border-radius: 10px; font-weight: 800; font-size: 11px; border: 1px solid #bbf7d0;"><i class="fas fa-check-circle"></i> Completo</span>`;
    } else if (item.pct >= 50) {
      colorPct = '#f59e0b';
      badgeEstado = `<span style="background: #fef3c7; color: #b45309; padding: 2px 8px; border-radius: 10px; font-weight: 800; font-size: 11px; border: 1px solid #fde68a;"><i class="fas fa-hourglass-half"></i> En Goce</span>`;
    } else if (item.pct > 0) {
      colorPct = '#0284c7';
      badgeEstado = `<span style="background: #e0f2fe; color: #0369a1; padding: 2px 8px; border-radius: 10px; font-weight: 800; font-size: 11px; border: 1px solid #bae6fd;"><i class="fas fa-clock"></i> Parcial</span>`;
    } else {
      colorPct = '#ef4444';
      badgeEstado = `<span style="background: #fee2e2; color: #b91c1c; padding: 2px 8px; border-radius: 10px; font-weight: 800; font-size: 11px; border: 1px solid #fca5a5;"><i class="fas fa-exclamation-circle"></i> Sin Gozar</span>`;
    }

    const inicial = escapeHtml((item.nombre || '?').charAt(0));
    const nombreEsc = escapeHtml(item.nombre || '');
    const cargoEsc = escapeHtml(item.cargo || '');

    html += `
          <tr style="border-bottom: 1px solid #f1f5f9; background: #ffffff; transition: background 0.15s ease;${item.excluido ? ' opacity: 0.6;' : ''}" onmouseover="this.style.backgroundColor='#f8fafc'" onmouseout="this.style.backgroundColor='#ffffff'">
            <td style="padding: 10px 12px; text-align: center; color: var(--g500); font-weight: 700;">${idx + 1}</td>
            <td style="padding: 10px 12px;">
              <div style="display: flex; align-items: center; gap: 8px;">
                <div style="width: 26px; height: 26px; border-radius: 50%; background: #eff6ff; color: #2563eb; display: flex; align-items: center; justify-content: center; font-weight: 700; font-size: 11px; flex-shrink: 0;">
                  ${inicial}
                </div>
                <div style="min-width: 0;">
                  <strong style="color: var(--g800);">${nombreEsc}</strong>
                  <div style="font-size: 11px; color: var(--g500);">${cargoEsc}</div>
                </div>
              </div>
            </td>
            <td style="padding: 10px 12px; text-align: center; font-weight: 600;">${formatDias(item.adjudicadas)}</td>
            <td style="padding: 10px 12px; text-align: center; font-weight: 700; color: #0d9488;">${formatDias(item.tomadas)}</td>
            <td style="padding: 10px 12px; text-align: center; font-weight: 700; color: ${item.restantes > 0 ? '#b91c1c' : '#10b981'};">${formatDias(item.restantes)}</td>
            <td style="padding: 10px 12px; text-align: center;">
              <div style="display: inline-flex; align-items: center; gap: 8px;">
                <div style="background: #e2e8f0; border-radius: 6px; height: 8px; width: 70px; overflow: hidden;">
                  <div style="background: ${colorPct}; width: ${item.pct}%; height: 100%;"></div>
                </div>
                <strong style="color: ${colorPct}; font-size: 12px;">${item.excluido ? '—' : item.pct.toFixed(1) + '%'}</strong>
              </div>
            </td>
            <td style="padding: 10px 12px; text-align: center;">${badgeEstado}</td>
            <td style="padding: 10px 12px; text-align: center;">
              <button type="button" class="btn btn-outline" onclick="window.cerrarModalDesgloseVacaciones(); mostrarDetalle('${item.id}', 0);" style="padding: 4px 8px; font-size: 11px; display: inline-flex; align-items: center; gap: 4px; border-radius: 6px; background: #ffffff;" title="Ver perfil del colaborador">
                <i class="fas fa-user" style="color: var(--blue);"></i> Detalle
              </button>
            </td>
          </tr>
        `;
  });

  tbody.innerHTML = html;
};

window.filtrarTablaVacaciones = function (term) {
  if (!window._datosVacacionesModal) return;
  const q = (term || '').toLowerCase().trim();
  if (!q) {
    window.renderFilasVacaciones(window._datosVacacionesModal);
    return;
  }
  const filtrados = window._datosVacacionesModal.filter(i =>
    (i.nombre && i.nombre.toLowerCase().includes(q)) ||
    (i.cargo && i.cargo.toLowerCase().includes(q)) ||
    (i.area && i.area.toLowerCase().includes(q))
  );
  window.renderFilasVacaciones(filtrados);
};

window.exportarTablaVacacionesExcel = async function () {
  const tabla = document.getElementById('tablaVacacionesModal');
  if (!tabla) return;
  try {
    await window.asegurarXLSX();
    const ws = XLSX.utils.table_to_sheet(tabla);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Auditoría Vacaciones");
    XLSX.writeFile(wb, `Reporte_Auditoria_Vacaciones_${new Date().toISOString().split('T')[0]}.xlsx`);
    mostrarToast('Auditoría de vacaciones exportada a Excel', 'success');
  } catch (err) {
    console.error("Error al exportar vacaciones a Excel:", err);
    mostrarToast('Error al exportar: ' + err.message, 'error');
  }
};

// Descarga la hoja CALCULAR_vacaciones con los datos más recientes y el mismo formato (encabezado y columnas) de la hoja.
window.descargarCalcularVacaciones = async function (btn) {
  const textoOriginal = btn ? btn.innerHTML : '';
  if (btn) { btn.disabled = true; btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Descargando...'; }
  try {
    const res = await jsonpRequest({ accion: 'exportarCalcularVacaciones' });
    if (!res || res.ok === false || res.error) throw new Error((res && res.error) || 'Sin respuesta del servidor');
    const filas = res.filas || [];
    if (!filas.length) throw new Error('La hoja CALCULAR_vacaciones no tiene datos');
    await window.asegurarXLSX();
    const ws = XLSX.utils.aoa_to_sheet(filas);
    const anchos = filas[0].map((_, j) => {
      const max = filas.slice(1, 60).reduce((m, f) => Math.max(m, String(f[j] == null ? '' : f[j]).length), 6);
      return { wch: Math.min(max + 2, 40) };
    });
    ws['!cols'] = anchos;
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'CALCULAR_vacaciones');
    XLSX.writeFile(wb, `CALCULAR_vacaciones_${getLocalHoyStr()}.xlsx`);
    mostrarToast('Hoja CALCULAR_vacaciones descargada con los datos actuales', 'success');
  } catch (err) {
    console.error('Error al descargar CALCULAR_vacaciones:', err);
    mostrarToast('No se pudo descargar: ' + err.message, 'error');
  } finally {
    if (btn) { btn.disabled = false; btn.innerHTML = textoOriginal; }
  }
};

// ==========================================
// DETALLE DE KPIS POR COLABORADOR
// ==========================================
window.renderDetailedKPIs = function () {
  const empCache = personalDelGrupo();   // solo el grupo elegido (Empresa o Servicios externos)
  const tbody = document.getElementById('tbodyKpiDetalle');
  if (!tbody) return;

  const selPeriodo = document.getElementById('kpiDetallePeriodo') || document.getElementById('periodoMensualDash') || document.getElementById('periodoMensual');
  const idx = parseInt(selPeriodo?.value || 0);
  let periodo = (periodos && periodos[idx]) ? periodos[idx] : (periodos ? periodos[0] : null);
  if (!periodo || !empCache.length) {
    tbody.innerHTML = '<tr><td colspan="10" style="padding: 20px; text-align: center; color: var(--g500);">Sin datos para el período seleccionado.</td></tr>';
    return;
  }

  const hoy_ = getLocalHoyStr();
  const diasHabTodos = obtenerDiasHabiles(periodo.inicio, periodo.fin);
  const diasHab = diasHabTodos.filter(d => d <= hoy_);
  const diasLaborables = diasHab.length;

  const empActivos = empCache.filter(e => {
    const act = (e.estado === 'ACTIVO' || e.activo === 'SI' || e.activo === true || String(e.activo || '').toUpperCase() === 'SI');
    const excluido = (typeof esEmpleadoExcluidoAsistencia === 'function') ? esEmpleadoExcluidoAsistencia(e) : false;
    return act && !excluido;
  });

  const kpiVacData = window.kpiVacacionesIndividual || {};
  const formatDias = (n) => (n % 1 === 0 ? n : n.toFixed(1));

  let totOrdinarias = 0;
  let totEsperadas = 0;
  let totVacaciones = 0;
  let totInasistencias = 0;
  let totExtras = 0;
  let sumaKpiAsist = 0;

  let html = '';
  empActivos.forEach(emp => {
    const fInicioEmp = (typeof obtenerFechaInicioEfectivaEmpleado === 'function')
      ? obtenerFechaInicioEfectivaEmpleado(emp, periodo.inicio)
      : (emp.fecha_ingreso || periodo.inicio);
    const iniEvalEmp = (fInicioEmp && fInicioEmp > periodo.inicio) ? fInicioEmp : periodo.inicio;
    const diasHabEmp = diasHab.filter(d => d >= iniEvalEmp);
    const diasLabEmp = diasHabEmp.length;

    const regsEmp = (emp.registros || []).filter(r => r.fecha >= iniEvalEmp && r.fecha <= hoy_);
    let diasEfectivos = new Set();
    let diasVac = new Set();
    let diasExt = new Set();

    regsEmp.forEach(r => {
      const t = (r.tipo || '').toUpperCase();
      const just = (r.justificado || '').toUpperCase();
      const esHab = diasHabEmp.includes(r.fecha);
      if (t === 'VACACIONES' || t === 'VACACION') {
        if (esHab) diasVac.add(r.fecha);
      } else if (t === 'ENTRADA' || t === 'CAMPO' || just === 'SI') {
        if (esHab) diasEfectivos.add(r.fecha);
        else diasExt.add(r.fecha);
      }
    });

    const ord = diasEfectivos.size;
    const vac = diasVac.size;
    const ext = diasExt.size;
    const inasist = Math.max(0, diasLabEmp - (ord + vac));

    totOrdinarias += ord;
    totVacaciones += vac;
    totExtras += ext;
    totInasistencias += inasist;
    totEsperadas += diasLabEmp;

    let kpiAsistPct = diasLabEmp > 0 ? (((ord + vac) / diasLabEmp) * 100) : 100;
    if (kpiAsistPct > 100) kpiAsistPct = 100;
    sumaKpiAsist += kpiAsistPct;

    const empKey = String(emp.id).trim();
    const vInfo = kpiVacData[empKey] || (emp.cedula && kpiVacData[String(emp.cedula).trim()]) || kpiVacData[emp.id] || { adjudicadas: 0, tomadas: 0, restantes: 0 };
    const vacAdj = parseFloat(vInfo.adjudicadas) || 0;
    const vacTom = parseFloat(vInfo.tomadas) || 0;
    const vacRes = parseFloat(vInfo.restantes) || 0;

    let kpiVacPct = 0;
    let txtVacPct = '-';
    let colVac = '#94a3b8';

    if (vacAdj > 0) {
      kpiVacPct = Math.min(100, (vacTom / vacAdj) * 100);
      txtVacPct = `${kpiVacPct.toFixed(1)}%`;
      if (kpiVacPct >= 85) colVac = '#10b981';
      else if (kpiVacPct >= 50) colVac = '#f59e0b';
      else colVac = '#0284c7';
    } else if (vacTom > 0) {
      kpiVacPct = 100;
      txtVacPct = '100.0%';
      colVac = '#10b981';
    }

    let colAsist = '#ef4444';
    if (kpiAsistPct >= 95) colAsist = '#10b981';
    else if (kpiAsistPct >= 85) colAsist = '#f59e0b';

    html += `
          <tr style="border-bottom: 1px solid #f1f5f9; cursor: pointer;" onclick="mostrarDetalle('${emp.id}')" onmouseover="this.style.backgroundColor='#f8fafc'" onmouseout="this.style.backgroundColor='#ffffff'">
            <td style="padding: 10px 12px; font-weight: 600;">${escapeHtml(emp.nombre)}</td>
            <td style="padding: 10px 12px; text-align: center;" title="Días laborables esperados para este colaborador: ${diasLabEmp}">${diasLabEmp}</td>
            <td style="padding: 10px 12px; text-align: center; color: #2563eb; font-weight: 700;">${ord}</td>
            <td style="padding: 10px 12px; text-align: center; color: ${inasist > 0 ? '#ef4444' : '#10b981'}; font-weight: 700;">${inasist}</td>
            <td style="padding: 10px 12px; text-align: center; color: #7c3aed; font-weight: 600;">+${ext}</td>
            <td style="padding: 10px 12px; text-align: center; font-weight: 800; color: ${colAsist};">${kpiAsistPct.toFixed(1)}%</td>
            <td style="padding: 10px 12px; text-align: center;">${formatDias(vacAdj)}</td>
            <td style="padding: 10px 12px; text-align: center; color: #0d9488; font-weight: 700;">${formatDias(vacTom)}</td>
            <td style="padding: 10px 12px; text-align: center; color: ${vacRes > 0 ? '#ef4444' : '#10b981'}; font-weight: 700;">${formatDias(vacRes)}</td>
            <td style="padding: 10px 12px; text-align: center; font-weight: 800; color: ${colVac};">${txtVacPct}</td>
          </tr>
        `;
  });

  tbody.innerHTML = html || '<tr><td colspan="10" style="padding: 20px; text-align: center; color: var(--g500);">No se encontraron colaboradores activos.</td></tr>';

  // Actualizar barra de resumen global
  const promGlobalAsist = empActivos.length > 0 ? (sumaKpiAsist / empActivos.length).toFixed(1) : '0.0';
  if ($('lblKpiPeriodoNombre')) $('lblKpiPeriodoNombre').textContent = periodo.label || '';
  if ($('lblKpiPeriodoPct')) $('lblKpiPeriodoPct').textContent = `${promGlobalAsist}%`;
  if ($('lblKpiPeriodoEfectivas')) $('lblKpiPeriodoEfectivas').textContent = totOrdinarias;
  if ($('lblKpiPeriodoEsperadas')) $('lblKpiPeriodoEsperadas').textContent = totEsperadas;
  if ($('lblKpiPeriodoVacaciones')) $('lblKpiPeriodoVacaciones').textContent = totVacaciones;
  if ($('lblKpiPeriodoInasistencias')) $('lblKpiPeriodoInasistencias').textContent = totInasistencias;
  if ($('lblKpiPeriodoExtras')) $('lblKpiPeriodoExtras').textContent = totExtras;
  if ($('lblKpiPeriodoColabs')) $('lblKpiPeriodoColabs').textContent = empActivos.length;
  if ($('lblKpiPeriodoDiasLab')) $('lblKpiPeriodoDiasLab').textContent = diasLaborables;

  const badgeStatus = $('lblKpiPeriodoStatus');
  if (badgeStatus) {
    const val = parseFloat(promGlobalAsist);
    if (val >= 95) {
      badgeStatus.textContent = 'Excelente';
      badgeStatus.style.background = '#dcfce7';
      badgeStatus.style.color = '#15803d';
    } else if (val >= 85) {
      badgeStatus.textContent = 'Aceptable';
      badgeStatus.style.background = '#fef3c7';
      badgeStatus.style.color = '#b45309';
    } else {
      badgeStatus.textContent = 'Crítico';
      badgeStatus.style.background = '#fee2e2';
      badgeStatus.style.color = '#b91c1c';
    }
  }
};

window.exportarKPIsExcel = async function () {
  try {
    await window.asegurarXLSX();
    const wb = XLSX.utils.book_new();
    const asistVal = $('kpiAsistenciaVal')?.innerText || '0%';
    const vacVal = $('kpiVacacionesVal')?.innerText || '0%';
    const data = [
      ['Indicador', 'Valor %', 'Detalle 1', 'Detalle 2'],
      ['Cumplimiento de Asistencia', asistVal, 'Efectivas: ' + ($('kpiAsistenciaDetalle1')?.innerText || '0'), 'Esperadas: ' + ($('kpiAsistenciaDetalle2')?.innerText || '0')],
      ['Cumplimiento de Vacaciones', vacVal, 'Tomadas: ' + ($('kpiVacacionesDetalleTomadas')?.innerText || '0'), 'Adjudicadas: ' + ($('kpiVacacionesDetalle2')?.innerText || '0')]
    ];
    const ws = XLSX.utils.aoa_to_sheet(data);
    XLSX.utils.book_append_sheet(wb, ws, "KPIs Globales");
    XLSX.writeFile(wb, `Reporte_KPIs_Globales_${new Date().toISOString().split('T')[0]}.xlsx`);
    mostrarToast('KPIs exportados a Excel', 'success');
  } catch (err) {
    console.error("Error exportando KPIs a Excel:", err);
    mostrarToast('Error al exportar KPIs: ' + err.message, 'error');
  }
};

window.exportarKPIsPDF = async function () {
  const section = document.getElementById('kpisDashboardSection');
  if (!section) return;
  try {
    await window.asegurarHtml2Pdf();
    const clone = section.cloneNode(true);
    clone.style.padding = '20px';
    clone.style.background = 'white';
    const opt = {
      margin: 10,
      filename: `Reporte_KPIs_${new Date().toISOString().split('T')[0]}.pdf`,
      image: { type: 'jpeg', quality: 0.98 },
      html2canvas: { scale: 2 },
      jsPDF: { unit: 'mm', format: 'a4', orientation: 'landscape' }
    };
    mostrarToast('Generando PDF de KPIs...', 'info');
    html2pdf().set(opt).from(clone).save().then(() => {
      mostrarToast('PDF generado exitosamente', 'success');
    });
  } catch (err) {
    console.error("Error generando PDF de KPIs:", err);
    mostrarToast('Error al generar PDF: ' + err.message, 'error');
  }
};

window.exportarKPIsDetalladosExcel = async function () {
  const tabla = document.getElementById('tablaKpiDetalle');
  if (!tabla) return;
  try {
    await window.asegurarXLSX();
    const selPeriodo = document.getElementById('kpiDetallePeriodo');
    const label = selPeriodo ? selPeriodo.options[selPeriodo.selectedIndex]?.text || 'Periodo' : 'Periodo';
    const ws = XLSX.utils.table_to_sheet(tabla);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "KPIs Detallados");
    XLSX.writeFile(wb, `KPIs_Detallados_${label.replace(/[^a-zA-Z0-9]/g, '_')}.xlsx`);
    mostrarToast('KPIs detallados exportados a Excel', 'success');
  } catch (err) {
    console.error("Error exportando KPIs detallados a Excel:", err);
    mostrarToast('Error al exportar: ' + err.message, 'error');
  }
};

window.exportarKPIsDetalladosPDF = async function () {
  const container = document.getElementById('tablaKpiDetalle')?.parentElement;
  if (!container) return;
  try {
    await window.asegurarHtml2Pdf();
    const clone = container.cloneNode(true);
    clone.style.padding = '20px';
    clone.style.background = 'white';
    const opt = {
      margin: 10,
      filename: `KPIs_Detallados_${new Date().toISOString().split('T')[0]}.pdf`,
      image: { type: 'jpeg', quality: 0.98 },
      html2canvas: { scale: 2 },
      jsPDF: { unit: 'mm', format: 'a4', orientation: 'landscape' }
    };
    mostrarToast('Generando PDF de KPIs detallados...', 'info');
    html2pdf().set(opt).from(clone).save().then(() => {
      mostrarToast('PDF generado exitosamente', 'success');
    });
  } catch (err) {
    console.error("Error generando PDF detallado:", err);
    mostrarToast('Error al generar PDF: ' + err.message, 'error');
  }
};



// ============================================================
// MODAL GESTIÓN DE JORNADA, PERMISOS PARCIALES Y AUSENCIAS
// ============================================================

window._modalJornadaContexto = null;

// Beneficio institucional de cumpleaños (media jornada, 240 min): registro marcado como cumpleaños o,
// si trabajó ese día, la fecha de nacimiento. Antes solo la ventana de gestión lo detectaba por fecha.
function beneficioCumpleanosDia(emp, fecha, regsDia, tieneAsistencia) {
  const marcado = (regsDia || []).some(r => {
    const raz = String(r.razon_ausencia || r.razon_permiso || '').toLowerCase();
    const tip = String(r.tipo || r.tipo_salida || '').toUpperCase();
    return raz.includes('cumplea') || tip.includes('CUMPLE');
  });
  if (marcado) return true;
  return Boolean(tieneAsistencia && typeof window.esCumpleanosEmpleadoEnFecha === 'function' && window.esCumpleanosEmpleadoEnFecha(emp, fecha));
}

window.esCumpleanosEmpleadoEnFecha = function (emp, fechaStr) {
  if (!emp || !fechaStr) return false;
  const rawN = (typeof window.obtenerFechaNacimientoEmpleado === 'function') 
    ? window.obtenerFechaNacimientoEmpleado(emp) 
    : (emp.fechaNacimiento || emp.fecha_nacimiento || emp.fNacimiento || emp.fechanacimiento || '');
  if (!rawN) return false;
  const normNac = (typeof window.normalizarFechaParaInput === 'function') 
    ? window.normalizarFechaParaInput(rawN) 
    : String(rawN).split('T')[0];
  const normFecha = (typeof window.normalizarFechaParaInput === 'function') 
    ? window.normalizarFechaParaInput(fechaStr) 
    : String(fechaStr).split('T')[0];
  if (!normNac || !normFecha) return false;
  const pNac = normNac.split('-');
  const pFecha = normFecha.split('-');
  if (pNac.length < 3 || pFecha.length < 3) return false;
  return (parseInt(pNac[1], 10) === parseInt(pFecha[1], 10) && parseInt(pNac[2], 10) === parseInt(pFecha[2], 10));
};

window.actualizarEstadoSeccionRazon = function () {
  const hE = document.getElementById('modalJornadaHoraEntrada')?.value.trim() || '';
  const hS = document.getElementById('modalJornadaHoraSalida')?.value.trim() || '';
  const tieneHoras = Boolean(hE || hS);

  const seccion2 = document.getElementById('seccionModalJornadaRazon');
  const razonSel = document.getElementById('modalJornadaRazonSelect');
  const inputOtro = document.getElementById('modalJornadaRazonOtroInput');
  const avisoInactivo = document.getElementById('modalJornadaAvisoSeccion2Inactiva');

  if (tieneHoras) {
    if (seccion2) {
      seccion2.style.opacity = '0.8';
      seccion2.style.background = '#f8fafc';
    }
    if (razonSel) {
      razonSel.disabled = false;
      razonSel.style.cursor = 'pointer';
      razonSel.style.background = '#f1f5f9';
      razonSel.style.borderColor = '#cbd5e1';
      razonSel.style.color = '#64748b';
    }
    if (inputOtro) inputOtro.disabled = false;
    if (avisoInactivo) avisoInactivo.style.display = 'flex';
  } else {
    if (seccion2) {
      seccion2.style.opacity = '1';
      seccion2.style.background = '#ffffff';
    }
    if (razonSel) {
      razonSel.disabled = false;
      razonSel.style.cursor = 'pointer';
      razonSel.style.background = '#f5f3ff';
      razonSel.style.borderColor = '#8b5cf6';
      razonSel.style.color = '#5b21b6';
    }
    if (inputOtro) inputOtro.disabled = false;
    if (avisoInactivo) avisoInactivo.style.display = 'none';
  }
};

window.abrirModalGestionJornada = function (empleadoId, fecha) {
  let modal = document.getElementById('modalGestionJornadaFecha');
  if (!modal) {
    console.error('Modal modalGestionJornadaFecha no encontrado en DOM');
    return;
  }
  if (modal.parentElement !== document.body) {
    document.body.appendChild(modal);
  }

  const idBuscado = String(empleadoId || window.idDetalleActual || '').trim();
  const poolEmps = (typeof empCache !== 'undefined' && empCache && empCache.length) ? empCache : (window.empCache || []);
  let emp = null;
  if (idBuscado) {
    emp = poolEmps.find(x => String(x.id).trim() === idBuscado || String(x.cedula || '').trim() === idBuscado)
      || (window.empEliminadosCache || []).find(x => String(x.id).trim() === idBuscado || String(x.cedula || '').trim() === idBuscado)
      || (window._cacheDesvinculados || []).find(x => String(x.id).trim() === idBuscado || String(x.cedula || '').trim() === idBuscado);
  }
  if (!emp && window.idDetalleActual) {
    const idDet = String(window.idDetalleActual).trim();
    emp = poolEmps.find(x => String(x.id).trim() === idDet || String(x.cedula || '').trim() === idDet);
  }

  if (!emp) {
    if (typeof mostrarToast === 'function') mostrarToast('Colaborador no encontrado (' + idBuscado + ')', 'error');
    return;
  }

  const fNormObj = (typeof normalizarFechaStr === 'function') ? normalizarFechaStr(fecha) : fecha;
  const fechaEfectiva = fNormObj || fecha;

  // Filtrar registros del día
  const regsDia = (emp.registros || []).filter(r => {
    const fNorm = (typeof normalizarFechaStr === 'function') ? normalizarFechaStr(r.fecha) : r.fecha;
    return fNorm === fechaEfectiva;
  }).sort((a, b) => {
    if (a.timestamp && b.timestamp) return (window.compararRegistros ? window.compararRegistros(a, b) : String(a.timestamp).localeCompare(String(b.timestamp)));
    return String(a.hora || '').localeCompare(String(b.hora || ''));
  });

  const dayOfWeek = new Date(fechaEfectiva + 'T12:00:00').getDay();
  const esFestivo = (typeof esFeriadoODomingo === 'function') ? (esFeriadoODomingo(fechaEfectiva) || dayOfWeek === 6 || dayOfWeek === 0) : false;

  // Emparejar períodos del día
  let periodosDia = [];
  let entradaPendiente = null;
  regsDia.forEach(r => {
    const tipo = String(r.tipo || '').toUpperCase();
    if (tipo === 'ENTRADA' || tipo === 'RETORNO_CAMPO' || tipo === 'ENTRADA_CAMPO') {
      entradaPendiente = r;
    } else if (tipo === 'SALIDA' || tipo === 'SALIDA_CAMPO') {
      if (entradaPendiente) {
        periodosDia.push({ entrada: entradaPendiente, salida: r });
        entradaPendiente = null;
      } else {
        periodosDia.push({ entrada: null, salida: r });
      }
    }
  });
  if (entradaPendiente) periodosDia.push({ entrada: entradaPendiente, salida: null });

  // Calcular minutos trabajados reales
  let minutosTrabajadosHoy = 0;
  periodosDia.forEach(p => {
    if (!p.entrada || !p.salida) return;
    let mE = obtenerMinutos(p.entrada.hora || p.entrada.timestamp);
    let mS = obtenerMinutos(p.salida.hora || p.salida.timestamp);
    if (mE !== null && mS !== null && mS > mE) {
      minutosTrabajadosHoy += (mS - mE);
    }
  });

  let netWorked = minutosTrabajadosHoy;
  { const dsc = descansoDia(fechaEfectiva, periodosDia, emp && emp.id, esFestivo, undefined, netWorked > 240 ? ALMUERZO_MIN : 0); if (dsc !== null) netWorked -= dsc; else if (netWorked > 240) netWorked -= ALMUERZO_MIN; } // regla anterior: sábado, domingo, feriado
  netWorked = Math.max(0, netWorked);

  // Atraso detectado
  let atrasoMins = 0;
  const primerReg = regsDia.find(r => r.tipo === 'ENTRADA' || r.tipo === 'RETORNO_CAMPO' || r.tipo === 'ENTRADA_CAMPO');
  if (primerReg && !esFestivo) { // sábado, domingo y feriado: sin atraso
    let mE = obtenerMinutos(primerReg.hora || primerReg.timestamp);
    let refEntrada = esFestivo ? 420 : refEntradaDe(emp, fechaEfectiva); // 07:00 o 07:30 (o el horario propio)
    if (mE !== null && mE > refEntrada + window.ReglasJornada.toleranciaDe(fechaEfectiva) && !window.ReglasJornada.atrasoAnulado(fechaEfectiva, mE - refEntrada)) atrasoMins = mE - refEntrada;
  }

  // Faltante de jornada ordinaria (8h = 480 min)
  let netWorkedOrdinario = (typeof calcularNetWorkedOrdinario === 'function') ? calcularNetWorkedOrdinario(periodosDia, esFestivo, fechaEfectiva, emp && emp.id) : netWorked;
  let faltanteJornada = esFestivo ? 0 : Math.max(0, 480 - netWorkedOrdinario);

  // Los 45 min de almuerzo son derecho del usuario y neutros: no computan como falta ni atraso
  if (!esFestivo && atrasoMins > faltanteJornada) {
    atrasoMins = faltanteJornada;
  }

  // Modo actual
  const todosRegsConModo = regsDia.filter(r => r.modo);
  const tieneCampo = todosRegsConModo.some(r => r.modo === 'CAMPO');
  const tieneEmpresa = todosRegsConModo.some(r => r.modo === 'EMPRESA' || r.modo === 'OFICINA');
  const modActual = tieneCampo && tieneEmpresa ? 'MIXTO' : tieneCampo ? 'CAMPO' : 'EMPRESA';

  // Razón de ausencia o justificativo existente
  let razonActual = '';
  regsDia.forEach(r => {
    if (r.razon_ausencia) razonActual = r.razon_ausencia;
    else if (r.razon_justificac) razonActual = r.razon_justificac;
    else if (r.tipo && !['ENTRADA', 'SALIDA', 'ESTADO', 'SOLO_ALMUERZO'].includes(r.tipo.toUpperCase())) {
      const t = r.tipo.toUpperCase();
      if (t.includes('VACAC')) razonActual = 'Vacación';
      else if (t.includes('MEDIC')) razonActual = 'Permiso Médico';
      else if (t.includes('PERS')) razonActual = 'Permiso Personal';
      else if (t.includes('CUMPLE')) razonActual = 'Cumpleaños';
      else if (t.includes('JUSTIF')) razonActual = 'Falta Justificada';
      else if (t.includes('CALAM')) razonActual = 'Calamidad Doméstica';
      else if (t.includes('CAMPO')) razonActual = 'Campo';
      else if (t.includes('FERIADO')) razonActual = 'Feriado';
      else if (t.includes('INASISTENCIA') || t === 'FALTA') razonActual = 'Inasistencia';
    }
  });

  // Tiempos existentes
  const regPermiso = regsDia.find(r => r.tipo === 'ENTRADA')
    || regsDia.find(r => r.permiso_personal_mins || r.permiso_medico_mins || r.tiempo_justificado_mins)
    || regsDia[0];
  const persMins = regPermiso ? Number(regPermiso.permiso_personal_mins || 0) : 0;
  const medMins = regPermiso ? Number(regPermiso.permiso_medico_mins || 0) : 0;
  const justMins = regPermiso ? Number(regPermiso.tiempo_justificado_mins || 0) : 0;
  let comentario = regPermiso ? (regPermiso.razon_permiso || '') : '';

  // Almuerzo
  const regEntrada = regsDia.find(r => r.tipo === 'ENTRADA');
  const almuerzoVal = regEntrada ? (regEntrada.almuerzo || 'SI') : (emp.almuerzoHoy || 'SI');

  // Horas extras
  const heVal = regsDia.some(r => r.horasExtra === 'SI') ? 'SI' : 'NO';

  // Identificar marcaciones y asistencia
  const primerEntrada = regsDia.find(r => r.tipo === 'ENTRADA' || r.tipo === 'RETORNO_CAMPO' || r.tipo === 'ENTRADA_CAMPO');
  const ultimoSalida = [...regsDia].reverse().find(r => r.tipo === 'SALIDA' || r.tipo === 'SALIDA_CAMPO');

  const tieneAsistencia = regsDia.some(r => ['ENTRADA', 'SALIDA', 'RETORNO_CAMPO', 'SALIDA_CAMPO', 'ENTRADA_CAMPO'].includes(String(r.tipo || '').toUpperCase()))
    || Boolean(primerEntrada || ultimoSalida)
    || (netWorked > 0);

  // Detección automática de cumpleaños según fecha
  const esCumpleHoy = window.esCumpleanosEmpleadoEnFecha(emp, fechaEfectiva);

  window._modalJornadaContexto = {
    empleadoId,
    fecha: fechaEfectiva,
    emp,
    regsDia,
    periodosDia,
    netWorked,
    netWorkedOrdinario,
    atrasoMins,
    faltanteJornada,
    modActual,
    esFestivo,
    tieneAsistencia,
    esCumpleHoy,
    minsJustificado: justMins,
    minsPersonal: persMins,
    minsMedico: medMins,
    almuerzoActual: almuerzoVal,
    horasExtrasActual: heVal,
    observacionActual: comentario,
    razonActual: razonActual
  };

  // Asignar al DOM
  document.getElementById('modalJornadaColaboradorNombre').textContent = emp.nombre || `ID: ${empleadoId}`;
  const fParts = fechaEfectiva.split('-');
  const diaNom = (typeof obtenerDiaSemanaStr === 'function') ? obtenerDiaSemanaStr(fechaEfectiva) : '';
  document.getElementById('modalJornadaFechaTexto').textContent = `${diaNom} ${fParts[2]}/${fParts[1]}/${fParts[0]}`;

  const badgeDia = document.getElementById('modalJornadaBadgeDia');
  if (badgeDia) {
    if (dayOfWeek === 0) { badgeDia.textContent = 'DOMINGO'; badgeDia.style.background = '#dc2626'; }
    else if (dayOfWeek === 6) { badgeDia.textContent = 'SÁBADO'; badgeDia.style.background = '#d97706'; }
    else if (esFestivo) { badgeDia.textContent = 'FERIADO'; badgeDia.style.background = '#4f46e5'; }
    else { badgeDia.textContent = 'LABORAL'; badgeDia.style.background = '#16a34a'; }
  }

  document.getElementById('modalJornadaInfoModo').textContent = modActual === 'CAMPO' ? '🏗️ CAMPO' : modActual === 'MIXTO' ? '🔀 MIXTO' : '🏢 EMPRESA';
  document.getElementById('modalJornadaInfoNeto').textContent = (typeof minutosAHHMMSS === 'function') ? minutosAHHMMSS(netWorked) : `${netWorked} min`;
  document.getElementById('modalJornadaInfoAtraso').textContent = (typeof minutosAHHMMSS === 'function') ? (atrasoMins > 0 ? minutosAHHMMSS(atrasoMins) : '00:00:00') : `${atrasoMins} min`;
  document.getElementById('modalJornadaInfoFaltante').textContent = (typeof minutosAHHMMSS === 'function') ? (faltanteJornada > 0 ? minutosAHHMMSS(faltanteJornada) : '00:00:00') : `${faltanteJornada} min`;

  // Banner automático de Cumpleaños
  const bannerCumple = document.getElementById('modalJornadaBannerCumpleanos');
  if (bannerCumple) {
    bannerCumple.style.display = esCumpleHoy ? 'flex' : 'none';
  }

  // Inputs de horas: extraídos directamente desde TIMESTAMP como fuente de verdad
  document.getElementById('modalJornadaHoraEntrada').value = primerEntrada ? (formatearHora(primerEntrada.timestamp || primerEntrada.hora) || '') : '';
  document.getElementById('modalJornadaHoraSalida').value = ultimoSalida ? (formatearHora(ultimoSalida.timestamp || ultimoSalida.hora) || '') : '';

  // Modo
  const modoSel = document.getElementById('modalJornadaModoSelect');
  if (modoSel) modoSel.value = (modActual === 'CAMPO' || modActual === 'MIXTO') ? modActual : 'EMPRESA';

  // Habilitar opciones de día completo
  const optVac = document.getElementById('modalOptVacacion');
  const optFer = document.getElementById('modalOptFeriado');
  const optInas = document.getElementById('modalOptInasistencia');
  if (optVac) optVac.disabled = false;
  if (optFer) optFer.disabled = false;
  if (optInas) optInas.disabled = false;
  // Permiso personal por día: solo se muestra si el día ya lo tenía
  const optPers = document.getElementById('modalOptPersonal');
  if (optPers) optPers.hidden = optPers.disabled = razonActual !== 'Permiso Personal';

  // Razón de ausencia
  const razonSel = document.getElementById('modalJornadaRazonSelect');
  const divOtro = document.getElementById('modalJornadaDivRazonPersonalizada');
  const inputOtro = document.getElementById('modalJornadaRazonOtroInput');
  const opcionesValidas = ['Vacación', 'Feriado', 'Permiso Médico', 'Permiso Personal', 'Falta Justificada', 'Campo', 'Inasistencia'];

  if (razonSel) {
    if (primerEntrada || ultimoSalida) {
      razonSel.value = '';
      if (divOtro) divOtro.style.display = 'none';
      if (inputOtro) inputOtro.value = '';
    } else if (opcionesValidas.includes(razonActual)) {
      razonSel.value = razonActual;
      if (divOtro) divOtro.style.display = 'none';
    } else if (razonActual && razonActual !== 'Cumpleaños') {
      razonSel.value = 'Otro';
      if (divOtro) divOtro.style.display = 'block';
      if (inputOtro) inputOtro.value = razonActual;
    } else {
      razonSel.value = '';
      if (divOtro) divOtro.style.display = 'none';
      if (inputOtro) inputOtro.value = '';
    }
  }

  // Asignar tiempos existentes directamente sin restricciones artificiales
  let cleanJust = justMins;
  let cleanPers = persMins;
  let cleanMed = medMins;

  // Si es cumpleaños del colaborador y tiene horas trabajadas con faltante/atraso, aplicar beneficio institucional automático
  if (esCumpleHoy) {
    if (tieneAsistencia && cleanJust === 0 && cleanPers === 0 && cleanMed === 0 && faltanteJornada > 0) {
      cleanJust = 240;
      if (!comentario) comentario = 'Beneficio institucional por cumpleaños (4 horas)';
    } else if (!tieneAsistencia && !razonActual) {
      if (!comentario) comentario = 'Día de cumpleaños del colaborador';
    }
  }

  const elJust = document.getElementById('modalJornadaMinsJustificado');
  const elPers = document.getElementById('modalJornadaMinsPersonal');
  const elMed = document.getElementById('modalJornadaMinsMedico');
  if (elJust) { elJust.max = 720; elJust.value = cleanJust; }
  if (elPers) { elPers.max = 720; elPers.value = cleanPers; }
  if (elMed) { elMed.max = 720; elMed.value = cleanMed; }

  window.actualizarEtiquetasMinutosModal();

  // Almuerzo y HE
  const almSel = document.getElementById('modalJornadaAlmuerzoSelect');
  if (almSel) almSel.value = (almuerzoVal === 'NO' || almuerzoVal === 'FUERA') ? 'NO' : (almuerzoVal === 'EXTRA') ? 'EXTRA' : 'SI';

  const heSel = document.getElementById('modalJornadaHorasExtrasSelect');
  if (heSel) heSel.value = heVal;

  // Descuento de receso y almuerzo: solo lunes a viernes desde el 26/09/2026
  const ctxDsc = window._modalJornadaContexto || {};
  const boxDsc = document.getElementById('modalJornadaDescansoBox');
  const selDsc = document.getElementById('modalJornadaDescansoSelect');
  const aplicaDsc = !ctxDsc.esFestivo && ctxDsc.fecha >= DESCANSOS_DESDE;
  const finDeSemanaDsc = ctxDsc.esFestivo && ctxDsc.fecha >= DESCANSOS_DESDE;
  ctxDsc.ajusteDescanso = aplicaDsc ? (ajusteDescansoDia(ctxDsc.empleadoId, ctxDsc.fecha) || 'AUTO') : 'AUTO';
  if (boxDsc) boxDsc.style.display = aplicaDsc || finDeSemanaDsc ? 'block' : 'none';
  if (boxDsc) boxDsc.dataset.finde = finDeSemanaDsc ? '1' : '';
  if (selDsc) { selDsc.value = ctxDsc.ajusteDescanso; selDsc.style.display = finDeSemanaDsc ? 'none' : ''; }
  const lblDsc = boxDsc && boxDsc.querySelector('label');
  if (lblDsc) lblDsc.textContent = finDeSemanaDsc ? 'Almuerzo de fin de semana o feriado' : 'Descuento de receso y almuerzo';
  const infoDscIni = document.getElementById('modalJornadaDescansoInfo');
  if (infoDscIni) infoDscIni.innerHTML = finDeSemanaDsc
    ? (ctxDsc.fecha >= REGLAS_NOV_DESDE ? 'Sábado, domingo o feriado: se descuentan <b>30 min</b> de almuerzo, almuerce o no.'
      : almorzoEnPlanta([{ almuerzo: ctxDsc.almuerzoActual }])
      ? 'Sábado, domingo o feriado: almorzó en planta, se descuentan <b>30 min</b>.'
      : 'Sábado, domingo o feriado: almorzó fuera, <b>no se descuenta</b> almuerzo.')
    : 'Receso 10:00–10:15 (15 min) y almuerzo 30 min desde las 12:30: se descuentan solo si estaba en la empresa a esa hora.';

  document.getElementById('modalJornadaObservacionInput').value = comentario;

  // Actualizar estado activo/inactivo de la Sección 2
  window.actualizarEstadoSeccionRazon();

  // Banner de ayuda dinámica según razón inicial
  window.alCambiarRazonModalJornada(razonSel?.value || '', true);

  // Banner informativo para fechas previas al registro/ingreso del colaborador
  const fInicioModalEmp = (typeof window.obtenerFechaInicioEfectivaEmpleado === 'function')
    ? window.obtenerFechaInicioEfectivaEmpleado(emp, fechaEfectiva)
    : (emp.fecha_ingreso || fechaEfectiva);
  if (fechaEfectiva < fInicioModalEmp && (!razonActual || razonActual === '')) {
    const bannerAyuda = document.getElementById('modalJornadaBannerAyuda');
    if (bannerAyuda) {
      bannerAyuda.style.display = 'flex';
      bannerAyuda.style.background = '#f8fafc';
      bannerAyuda.style.border = '1.5px solid #cbd5e1';
      bannerAyuda.style.color = '#475569';
      bannerAyuda.innerHTML = `<i class="fas fa-info-circle" style="font-size:20px; color:#64748b;"></i> <div><strong>Usuario recién registrado:</strong> Esta jornada es anterior a la fecha de ingreso/registro del colaborador (${fInicioModalEmp}). No corresponde a una inasistencia injustificada.</div>`;
    }
  }

  // Mostrar modal con propiedades prioritarias
  modal.classList.remove('hidden');
  modal.style.setProperty('display', 'flex', 'important');
  modal.style.setProperty('opacity', '1', 'important');
  modal.style.setProperty('visibility', 'visible', 'important');
  modal.style.setProperty('z-index', '100005', 'important');
};

window.cerrarModalGestionJornada = function () {
  const modal = document.getElementById('modalGestionJornadaFecha');
  if (modal) {
    modal.classList.add('hidden');
    modal.style.setProperty('display', 'none', 'important');
    modal.style.setProperty('visibility', 'hidden', 'important');
  }
};

// Sección 3: cada tiempo se escribe en horas y minutos (campos …H… y …M…); el total en minutos vive en el
// campo oculto modalJornadaMins… que usan el guardado y las acciones rápidas.
const CAMPOS_TIEMPO_MODAL = { justificado: 'Justificado', personal: 'Personal', medico: 'Medico' };

function textoHorasMinutos(min) {
  const t = Math.max(0, Math.round(Number(min) || 0));
  const h = Math.floor(t / 60), m = t % 60;
  if (!h) return `${m} min`;
  return m ? `${h} h ${m} min` : `${h} h`;
}

window.alEditarHorasMinutosModal = function (cat, alSalir) {
  const id = CAMPOS_TIEMPO_MODAL[cat];
  if (!id) return;
  const elH = document.getElementById('modalJornadaH' + id);
  const elM = document.getElementById('modalJornadaM' + id);
  const elTot = document.getElementById('modalJornadaMins' + id);
  const num = el => Math.max(0, parseFloat(String(el?.value || '0').replace(',', '.')) || 0);
  let total = Math.round(num(elH) * 60 + num(elM)); // admite 1,5 h o 90 min
  if (total > 720) total = 720; // límite técnico: 12 horas por categoría
  if (elTot) elTot.value = total;
  // Mientras escribe no se tocan sus campos; al salir se ordenan (90 min → 1 h 30 min)
  window.actualizarEtiquetasMinutosModal(cat, !alSalir);
};

window.actualizarEtiquetasMinutosModal = function (origen, sinTocarCampos) {
  const vals = {};
  Object.entries(CAMPOS_TIEMPO_MODAL).forEach(([cat, id]) => {
    const elTot = document.getElementById('modalJornadaMins' + id);
    let v = Math.max(0, parseInt(elTot?.value || '0', 10) || 0);
    if (v > 720) v = 720; // Límite técnico máximo de 720 min (12 horas) por categoría
    if (elTot) elTot.value = v;
    vals[cat] = v;
    if (!sinTocarCampos) {
      const elH = document.getElementById('modalJornadaH' + id);
      const elM = document.getElementById('modalJornadaM' + id);
      if (elH) elH.value = Math.floor(v / 60);
      if (elM) elM.value = v % 60;
    }
    const lbl = document.getElementById('modalJornadaLbl' + id);
    if (lbl) lbl.textContent = v ? `= ${v} min` : '0 min';
  });

  const totalTxt = document.getElementById('modalJornadaTotalPermisosTxt');
  const total = vals.justificado + vals.personal + vals.medico;
  if (totalTxt) {
    totalTxt.textContent = `Total permisos: ${textoHorasMinutos(total)}${total >= 60 ? ` (${total} min)` : ''}`;
    totalTxt.style.color = '#15803d';
  }
};

// Hora escrita en la ventana: acepta 7:30, 07:30, 7.30, 7h30 o 07:30:15 → "07:30:00". Vacía → '', inválida → null.
function normalizarHoraModal(v) {
  const s = String(v || '').trim();
  if (!s) return '';
  const m = s.match(/^(\d{1,2})[:.hH](\d{2})(?:[:.](\d{2}))?$/);
  if (!m || +m[1] > 23 || +m[2] > 59 || +(m[3] || 0) > 59) return null;
  return `${m[1].padStart(2, '0')}:${m[2]}:${m[3] || '00'}`;
}

window.recalcularTiemposModalJornada = function () {
  const hEtxt = document.getElementById('modalJornadaHoraEntrada')?.value.trim() || '';
  const hStxt = document.getElementById('modalJornadaHoraSalida')?.value.trim() || '';
  const hE = normalizarHoraModal(hEtxt) || hEtxt;
  const hS = normalizarHoraModal(hStxt) || hStxt;

  if (hE || hS) {
    const razonSel = document.getElementById('modalJornadaRazonSelect');
    if (razonSel && razonSel.value) {
      razonSel.value = '';
      const divOtro = document.getElementById('modalJornadaDivRazonPersonalizada');
      if (divOtro) divOtro.style.display = 'none';
      const banner = document.getElementById('modalJornadaBannerAyuda');
      if (banner) banner.style.display = 'none';
    }
  }

  if (hE && hS && typeof obtenerMinutos === 'function') {
    const mE = obtenerMinutos(hE);
    const mS = obtenerMinutos(hS);
    if (mE !== null && mS !== null && mS > mE) {
      let dur = mS - mE;
      const ctx = window._modalJornadaContexto;
      const esFestivo = ctx?.esFestivo || false;
      const periodoModal = [{ entrada: { hora: hE, almuerzo: document.getElementById('modalJornadaAlmuerzoSelect')?.value || '' }, salida: { hora: hS } }];
      const ajusteModal = document.getElementById('modalJornadaDescansoSelect')?.value || '';
      const dscModal = descansoDia(ctx && ctx.fecha, periodoModal, ctx && ctx.empleadoId, esFestivo, ajusteModal, dur > 240 ? ALMUERZO_MIN : 0);
      if (dscModal !== null) dur -= dscModal;
      const infoDsc = document.getElementById('modalJornadaDescansoInfo');
      if (infoDsc && dscModal !== null && esFestivo) {
        infoDsc.innerHTML = ctx.fecha >= REGLAS_NOV_DESDE ? 'Sábado, domingo o feriado: se descuentan <b>30 min</b> de almuerzo, almuerce o no.'
          : dscModal ? 'Sábado, domingo o feriado: almorzó en planta, se descuentan <b>30 min</b>.'
          : 'Sábado, domingo o feriado: almorzó fuera, <b>no se descuenta</b> almuerzo.';
      } else if (infoDsc && dscModal !== null) {
        infoDsc.innerHTML = ajusteModal === 'NO' ? 'No se descuenta receso ni almuerzo este día.'
          : ajusteModal === 'SI' ? 'Se descuentan los 45 min completos este día.'
          : `Según el horario se descuentan <b>${dscModal} min</b>${dscModal === 45 ? ' (receso y almuerzo)' : dscModal === 15 ? ' (solo receso: salió antes del almuerzo)' : dscModal === 30 ? ' (solo almuerzo)' : ' (no estaba en la empresa en esos horarios)'}.`;
      }
      else if (dur > 240) dur -= ALMUERZO_MIN; // sábado, domingo, feriado y días anteriores al 26/09/2026
      dur = Math.max(0, dur);

      let refEntrada = esFestivo ? JORNADA_FIN_SEMANA.entrada : refEntradaDe(ctx?.emp || ctx?.empleadoId, ctx?.fecha);
      let refSalida = esFestivo ? JORNADA_FIN_SEMANA.salida : refSalidaDe(ctx?.emp || ctx?.empleadoId, ctx?.fecha);
      let ordE = Math.max(refEntrada, mE);
      let ordS = Math.min(refSalida, mS);
      let ordDur = (ordS > ordE) ? (ordS - ordE) : 0;
      const dscOrd = descansoDia(ctx && ctx.fecha, periodoModal, ctx && ctx.empleadoId, esFestivo, ajusteModal, ordDur > 240 ? 45 : 0);
      if (dscOrd !== null) ordDur -= dscOrd;
      else if (!esFestivo && ordDur > 240) ordDur -= 45;
      ordDur = Math.max(0, ordDur);
      const falt = esFestivo ? 0 : Math.max(0, 480 - ordDur);

      let atraso = (!esFestivo && !window.ReglasJornada.atrasoAnulado(ctx?.fecha, mE - refEntrada) && mE > refEntrada + window.ReglasJornada.toleranciaDe(ctx?.fecha)) ? (mE - refEntrada) : 0;   // sábado, domingo y feriado: sin atraso
      if (!esFestivo && atraso > falt) {
        atraso = falt;
      }

      if (ctx) {
        ctx.netWorked = dur;
        ctx.netWorkedOrdinario = ordDur;
        ctx.faltanteJornada = falt;
        ctx.atrasoMins = atraso;
        ctx.tieneAsistencia = true;
      }
      document.getElementById('modalJornadaInfoNeto').textContent = (typeof minutosAHHMMSS === 'function') ? minutosAHHMMSS(dur) : `${dur} min`;
      document.getElementById('modalJornadaInfoAtraso').textContent = (typeof minutosAHHMMSS === 'function') ? (atraso > 0 ? minutosAHHMMSS(atraso) : '00:00:00') : `${atraso} min`;
      document.getElementById('modalJornadaInfoFaltante').textContent = (typeof minutosAHHMMSS === 'function') ? (falt > 0 ? minutosAHHMMSS(falt) : '00:00:00') : `${falt} min`;

      window.actualizarEstadoSeccionRazon();
      window.actualizarEtiquetasMinutosModal();
      return;
    }
  }

  const ctx = window._modalJornadaContexto;
  if (!hE && !hS && ctx) {
    ctx.netWorked = 0;
    ctx.netWorkedOrdinario = 0;
    ctx.atrasoMins = 0;
    ctx.faltanteJornada = 0;
    ctx.tieneAsistencia = false;
    document.getElementById('modalJornadaInfoNeto').textContent = '00:00:00';
    document.getElementById('modalJornadaInfoAtraso').textContent = '00:00:00';
    document.getElementById('modalJornadaInfoFaltante').textContent = '00:00:00';
  }
  window.actualizarEstadoSeccionRazon();
};

window.alCambiarRazonModalJornada = function (valor, esCargaInicial = false) {
  const banner = document.getElementById('modalJornadaBannerAyuda');
  const divOtro = document.getElementById('modalJornadaDivRazonPersonalizada');
  if (divOtro) divOtro.style.display = (valor === 'Otro') ? 'block' : 'none';

  if (valor && !esCargaInicial) {
    // Si el usuario selecciona un motivo de ausencia de día completo, limpiar horas
    const inputE = document.getElementById('modalJornadaHoraEntrada');
    const inputS = document.getElementById('modalJornadaHoraSalida');
    if (inputE && inputE.value) inputE.value = '';
    if (inputS && inputS.value) inputS.value = '';

    const ctx = window._modalJornadaContexto;
    if (ctx) {
      ctx.netWorked = 0;
      ctx.netWorkedOrdinario = 0;
      ctx.atrasoMins = 0;
      ctx.faltanteJornada = 0;
      ctx.tieneAsistencia = false;
    }
    const infoNeto = document.getElementById('modalJornadaInfoNeto');
    if (infoNeto) infoNeto.textContent = '00:00:00';
    const infoAtraso = document.getElementById('modalJornadaInfoAtraso');
    if (infoAtraso) infoAtraso.textContent = '00:00:00';
    const infoFaltante = document.getElementById('modalJornadaInfoFaltante');
    if (infoFaltante) infoFaltante.textContent = '00:00:00';
  }

  window.actualizarEstadoSeccionRazon();

  if (!banner) return;
  if (!valor) {
    banner.style.display = 'none';
    return;
  }
  banner.style.display = 'flex';

  if (valor === 'Vacación') {
    banner.style.background = '#f0fdfa';
    banner.style.border = '1.5px solid #99f6e4';
    banner.style.color = '#0f766e';
    banner.innerHTML = `<i class="fas fa-umbrella-beach" style="font-size:20px; color:#0d9488;"></i> <div><strong>Vacación:</strong> Goce de vacación de jornada completa autorizada.</div>`;
  } else if (valor === 'Feriado') {
    banner.style.background = '#eef2ff';
    banner.style.border = '1.5px solid #c7d2fe';
    banner.style.color = '#3730a3';
    banner.innerHTML = `<i class="fas fa-landmark" style="font-size:20px; color:#6366f1;"></i> <div><strong>Feriado:</strong> Descanso obligatorio oficial según calendario nacional.</div>`;
  } else if (valor === 'Permiso Médico') {
    banner.style.background = '#e0f2fe';
    banner.style.border = '1.5px solid #bae6fd';
    banner.style.color = '#0369a1';
    banner.innerHTML = `<i class="fas fa-stethoscope" style="font-size:20px; color:#0284c7;"></i> <div><strong>Permiso Médico Completo:</strong> Jornada completa no laborada justificada por cita médica o reposo.</div>`;
  } else if (valor === 'Permiso Personal') {
    banner.style.background = '#f3e8ff';
    banner.style.border = '1.5px solid #e9d5ff';
    banner.style.color = '#6b21a8';
    banner.innerHTML = `<i class="fas fa-user-times" style="font-size:20px; color:#7c3aed;"></i> <div><strong>Permiso Personal Completo:</strong> Jornada completa no laborada autorizada por asuntos personales.</div>`;
  } else if (valor === 'Falta Justificada') {
    banner.style.background = '#ecfdf5';
    banner.style.border = '1.5px solid #a7f3d0';
    banner.style.color = '#065f46';
    banner.innerHTML = `<i class="fas fa-check-circle" style="font-size:20px; color:#059669;"></i> <div><strong>Falta Justificada:</strong> Ausencia de jornada completa aprobada por el supervisor.</div>`;
  } else if (valor === 'Campo') {
    banner.style.background = '#fffbeb';
    banner.style.border = '1.5px solid #fde68a';
    banner.style.color = '#92400e';
    banner.innerHTML = `<i class="fas fa-truck" style="font-size:20px; color:#d97706;"></i> <div><strong>Trabajo de Campo:</strong> Jornada completa en labores externas o de campo.</div>`;
  } else if (valor === 'Inasistencia') {
    banner.style.background = '#fff1f2';
    banner.style.border = '1.5px solid #fecdd3';
    banner.style.color = '#be123c';
    banner.innerHTML = `<i class="fas fa-calendar-times" style="font-size:20px; color:#e11d48;"></i> <div><strong>Inasistencia Injustificada:</strong> Falta de día completo sin justificación sujeta a descuento de nómina.</div>`;
  } else {
    banner.style.display = 'none';
  }
};

window.aplicarAccionRapidaModal = function (accion) {
  const ctx = window._modalJornadaContexto;
  if (!ctx) return;
  const faltante = ctx.faltanteJornada || 0;
  const atraso = ctx.atrasoMins || 0;

  const elJust = document.getElementById('modalJornadaMinsJustificado');
  const elPers = document.getElementById('modalJornadaMinsPersonal');
  const elMed = document.getElementById('modalJornadaMinsMedico');

  if (accion === 'completar_8h') {
    if (elJust) elJust.value = faltante;
    if (elPers) elPers.value = 0;
    if (elMed) elMed.value = 0;
  } else if (accion === 'cubrir_atraso_medico') {
    const minCubrir = atraso > 0 ? (faltante > 0 ? Math.min(atraso, faltante) : atraso) : (faltante > 0 ? faltante : 60);
    if (elMed) elMed.value = minCubrir;
    if (elJust) elJust.value = 0;
    if (elPers) elPers.value = 0;
  } else if (accion === 'cubrir_atraso_personal') {
    const minCubrir = atraso > 0 ? (faltante > 0 ? Math.min(atraso, faltante) : atraso) : (faltante > 0 ? faltante : 60);
    if (elPers) elPers.value = minCubrir;
    if (elJust) elJust.value = 0;
    if (elMed) elMed.value = 0;
  } else if (accion === 'limpiar_tiempos') {
    if (elJust) elJust.value = 0;
    if (elPers) elPers.value = 0;
    if (elMed) elMed.value = 0;
  }
  window.actualizarEtiquetasMinutosModal();
};

window.guardarModalGestionJornada = async function () {
  const ctx = window._modalJornadaContexto;
  if (!ctx) return;
  const { empleadoId, fecha, emp, esCumpleHoy } = ctx;

  // Horas: se guardan siempre como HH:MM:SS (antes "7:30" se enviaba sin segundos ni cero inicial y una
  // salida anterior a la entrada se guardaba igual)
  const normHoraModal = normalizarHoraModal;
  const hEntrada = normHoraModal(document.getElementById('modalJornadaHoraEntrada')?.value);
  const hSalida = normHoraModal(document.getElementById('modalJornadaHoraSalida')?.value);
  if (hEntrada === null || hSalida === null) {
    mostrarToast(`⚠️ La hora de ${hEntrada === null ? 'entrada' : 'salida'} no es válida. Escríbala como HH:MM (por ejemplo 07:30).`, 'warn');
    return;
  }
  if (hEntrada && hSalida && hSalida <= hEntrada) {
    mostrarToast('⚠️ La hora de salida debe ser posterior a la de entrada.', 'warn');
    return;
  }
  const modalidad = document.getElementById('modalJornadaModoSelect')?.value || 'EMPRESA';

  // Si dejó el cursor en un campo de horas o minutos, tomar lo último que escribió
  Object.keys(CAMPOS_TIEMPO_MODAL).forEach(cat => window.alEditarHorasMinutosModal(cat, true));
  const minsJust = parseInt(document.getElementById('modalJornadaMinsJustificado')?.value || '0') || 0;
  const minsPers = parseInt(document.getElementById('modalJornadaMinsPersonal')?.value || '0') || 0;
  const minsMed = parseInt(document.getElementById('modalJornadaMinsMedico')?.value || '0') || 0;

  const almuerzoVal = document.getElementById('modalJornadaAlmuerzoSelect')?.value || 'SI';
  const horasExtrasVal = document.getElementById('modalJornadaHorasExtrasSelect')?.value || 'NO';
  const observacion = document.getElementById('modalJornadaObservacionInput')?.value.trim() || '';

  const razonSel = document.getElementById('modalJornadaRazonSelect')?.value || '';
  const inputOtro = document.getElementById('modalJornadaRazonOtroInput')?.value.trim() || '';
  let razonFinal = (razonSel === 'Otro') ? (inputOtro || 'Otro') : razonSel;
  if (!razonFinal && esCumpleHoy && !hEntrada && !hSalida) {
    razonFinal = 'Cumpleaños';
  }

  const tieneHoras = Boolean(hEntrada || hSalida);
  const esAusenciaCompleta = !tieneHoras && Boolean(razonFinal);
  if (esAusenciaCompleta && bloquearPersonalPorDia(mapRazonAusenciaATipo(razonFinal), ctx.regsDia)) return;
  const totalPermisos = minsJust + minsPers + minsMed;

  // 1. VALIDACIÓN: Límite técnico de 720 min por categoría
  if (minsJust > 720 || minsPers > 720 || minsMed > 720) {
    if (typeof mostrarToast === 'function') {
      mostrarToast('❌ El tiempo asignado a un permiso no puede superar las 12 horas (720 min).', 'error');
    }
    return;
  }

  // 2. VALIDACIÓN: Si no tiene horas ni permisos, debe tener una razón de ausencia
  if (!tieneHoras && !razonFinal && totalPermisos === 0) {
    if (typeof mostrarToast === 'function') {
      mostrarToast('⚠️ Ingrese horas de asistencia o seleccione una razón de ausencia en la Sección 2.', 'warn');
    }
    return;
  }

  let sessionData = {};
  try { sessionData = JSON.parse(localStorage.getItem('SUPERVISOR_SESSION') || '{}'); } catch (e) { }
  const supervisorId = String(sessionData.id || '');

  const bgSync = $('bgSyncIndicator');
  if (bgSync) bgSync.classList.remove('hidden');

  try {
    const [yG, moG, dG] = fecha.includes('-') ? fecha.split('-') : fecha.split('/').reverse();
    let fullTsEntrada = null;
    let fullTsSalida = null;
    let regE = null;
    let regS = null;
    let mappedTipo = null;

    if (esAusenciaCompleta) {
      mappedTipo = mapRazonAusenciaATipo(razonFinal);
      if (emp) {
        if (!emp.registros) emp.registros = [];
        // Limpiar marcaciones previas del día al convertir a ausencia de día completo
        emp.registros = emp.registros.filter(r => r.fecha !== fecha);

        const fReg = {
          id: `${empleadoId}_${mappedTipo}_${fecha}_000000`,
          empleadoId: empleadoId,
          tipo: mappedTipo,
          fecha: fecha,
          hora: '00:00:00',
          razon_ausencia: razonFinal,
          razon_justificac: razonFinal,
          justificado: 'SI',
          modo: modalidad
        };
        emp.registros.push(fReg);
      }
    } else {
      // Limpiar registros virtuales de ausencia previa del día
      if (emp && emp.registros) {
        emp.registros = emp.registros.filter(r => {
          if (r.fecha !== fecha) return true;
          const t = String(r.tipo || '').toUpperCase();
          return t === 'ENTRADA' || t === 'SALIDA' || t === 'RETORNO_CAMPO' || t === 'SALIDA_CAMPO' || t === 'ENTRADA_CAMPO';
        });
      }

      // Marcación Entrada
      if (hEntrada) {
        let hValE = hEntrada.length === 5 ? hEntrada + ':00' : hEntrada;
        fullTsEntrada = `${String(dG).padStart(2,'0')}/${String(moG).padStart(2,'0')}/${yG} ${hValE}`;
        regE = (emp?.registros || []).find(r => r.fecha === fecha && (r.tipo === 'ENTRADA' || r.tipo === 'RETORNO_CAMPO'));
        if (!regE) {
          regE = {
            id: 'temp_E_' + Date.now(),
            empleadoId: empleadoId,
            tipo: 'ENTRADA',
            fecha: `${yG}-${String(moG).padStart(2,'0')}-${String(dG).padStart(2,'0')}`,
            hora: hValE,
            timestamp: fullTsEntrada,
            modo: modalidad,
            almuerzo: almuerzoVal,
            horasExtra: horasExtrasVal
          };
          emp.registros.push(regE);
        } else {
          regE.timestamp = fullTsEntrada;
          regE.hora = hValE;
          regE.fecha = `${yG}-${String(moG).padStart(2,'0')}-${String(dG).padStart(2,'0')}`;
          regE.modo = modalidad;
          regE.horasExtra = horasExtrasVal;
          regE.almuerzo = almuerzoVal;
        }
        if (typeof window.normalizarRegistroDesdeTimestamp === 'function') window.normalizarRegistroDesdeTimestamp(regE);
      }

      // Marcación Salida
      if (hSalida) {
        let hValS = hSalida.length === 5 ? hSalida + ':00' : hSalida;
        fullTsSalida = `${String(dG).padStart(2,'0')}/${String(moG).padStart(2,'0')}/${yG} ${hValS}`;
        regS = (emp?.registros || []).find(r => r.fecha === fecha && (r.tipo === 'SALIDA' || r.tipo === 'SALIDA_CAMPO'));
        if (!regS) {
          regS = {
            id: 'temp_S_' + Date.now(),
            empleadoId: empleadoId,
            tipo: 'SALIDA',
            fecha: `${yG}-${String(moG).padStart(2,'0')}-${String(dG).padStart(2,'0')}`,
            hora: hValS,
            timestamp: fullTsSalida,
            modo: modalidad
          };
          emp.registros.push(regS);
        } else {
          regS.timestamp = fullTsSalida;
          regS.hora = hValS;
          regS.fecha = `${yG}-${String(moG).padStart(2,'0')}-${String(dG).padStart(2,'0')}`;
          regS.modo = modalidad;
        }
        if (typeof window.normalizarRegistroDesdeTimestamp === 'function') window.normalizarRegistroDesdeTimestamp(regS);
      }

      // Modalidad en registros del día
      if (emp && emp.registros) {
        emp.registros.filter(r => r.fecha === fecha).forEach(r => { r.modo = modalidad; });
      }

      // Permisos / Justificaciones
      const regPermiso = regE || (emp?.registros || []).find(r => r.fecha === fecha);
      if (regPermiso) {
        regPermiso.permiso_personal_mins = minsPers;
        regPermiso.permiso_medico_mins = minsMed;
        regPermiso.tiempo_justificado_mins = minsJust;
        if (observacion) regPermiso.razon_permiso = observacion;
      }
    }

    // Ajuste del descuento de receso y almuerzo (se guarda aparte de las marcaciones)
    const ajusteDsc = document.getElementById('modalJornadaDescansoBox')?.style.display === 'block' && !document.getElementById('modalJornadaDescansoBox')?.dataset.finde
      ? (document.getElementById('modalJornadaDescansoSelect')?.value || 'AUTO') : (ctx.ajusteDescanso || 'AUTO');
    const cambiaDsc = ajusteDsc !== (ctx.ajusteDescanso || 'AUTO');
    if (cambiaDsc) {
      window._ajustesDescanso = window._ajustesDescanso || {};
      const claveDsc = `${String(empleadoId).trim()}_${fecha}`;
      if (ajusteDsc === 'AUTO') delete window._ajustesDescanso[claveDsc]; else window._ajustesDescanso[claveDsc] = { d: ajusteDsc };
    }

    // CIERRE INMEDIATO Y ACTUALIZACIÓN VISUAL INSTANTÁNEA (OPTIMISTIC UI)
    window.cerrarModalGestionJornada();
    const idxSel = parseInt(document.getElementById('filtroPeriodoDetalle')?.value || '0');
    mostrarDetalle(empleadoId, idxSel);
    if (typeof filtrarTablaReportes === 'function') filtrarTablaReportes();
    mostrarToast('Guardando jornada…', 'info');

    // TAREAS DE SINCRONIZACIÓN EN SEGUNDO PLANO
    const backgroundTasks = [];
    const localHoy = (typeof getLocalHoyStr === 'function') ? getLocalHoyStr() : new Date().toISOString().split('T')[0];
    const esFechaPasada = (fecha < localHoy);
    const yaArchivado = Boolean((ctx.regsDia || []).some(r => String(r.id || '').startsWith('arch_') || r.archivado));

    if (esAusenciaCompleta) {
      // Purgar marcaciones huérfanas en Firestore para esa fecha siempre
      if (window.FirebaseBackend && window.FirebaseBackend.eliminarRegistroFirestorePorFecha) {
        backgroundTasks.push(['Limpieza de marcaciones', () => window.FirebaseBackend.eliminarRegistroFirestorePorFecha(empleadoId, fecha)]);
      }

      if (esFechaPasada || yaArchivado) {
        // ACTUALIZAR DIRECTAMENTE EN REGISTROS (SHEETS)
        if (window.FirebaseBackend && window.FirebaseBackend.actualizarRegistroGeneral) {
          backgroundTasks.push(['Ausencia', () => window.FirebaseBackend.actualizarRegistroGeneral({
            empleadoId: empleadoId,
            tipo: mappedTipo,
            fecha: fecha,
            campo: 'justificado',
            valor: 'SI',
            razon_justificac: razonFinal,
            razon_ausencia: razonFinal,
            quien_justifica: 'Supervisor',
            modo: modalidad
          })]);
        } else if (typeof jsonpRequest === 'function') {
          backgroundTasks.push(['Ausencia', () => jsonpRequest({
            accion: 'actualizarRegistroArchivado',
            empleadoId: empleadoId,
            tipo: mappedTipo,
            fecha: fecha,
            campo: 'justificado',
            valor: 'SI',
            razon_justificac: razonFinal,
            razon_ausencia: razonFinal,
            quien_justifica: 'Supervisor',
            modo: modalidad
          })]);
        }
      } else {
        // Fecha actual / futura: guardar en Firestore
        if (window.FirebaseBackend && window.FirebaseBackend.guardarRegistro) {
          backgroundTasks.push(['Ausencia', () => window.FirebaseBackend.guardarRegistro({
            id: empleadoId,
            tipo: mappedTipo,
            fecha_falta: fecha,
            razon_ausencia: razonFinal,
            modo: modalidad
          })]);
        } else if (typeof jsonpRequest === 'function') {
          backgroundTasks.push(['Ausencia', () => jsonpRequest({
            accion: 'guardarRegistro',
            id: empleadoId,
            tipo: mappedTipo,
            fecha_falta: fecha,
            razon_ausencia: razonFinal,
            modo: modalidad
          })]);
        }
      }
    } else {
      // Marcaciones primero y permisos después: el permiso se escribe en la fila/documento de la entrada, y si
      // iban en paralelo con una entrada nueva no encontraba dónde guardarse
      let cadena = Promise.resolve();
      const enOrden = run => () => { const p = cadena.then(run, run); cadena = p.catch(() => null); return p; };
      const marcaFB = window.FirebaseBackend && window.FirebaseBackend.guardarMarcacionSupervisor;
      const docIdReal = r => (r && r.id && !String(r.id).startsWith('temp_')) ? r.id : null;
      if (marcaFB) {
        if (hEntrada) backgroundTasks.push(['Entrada', enOrden(() => window.FirebaseBackend.guardarMarcacionSupervisor({
          docId: docIdReal(regE), empleadoId, fecha, tipo: 'ENTRADA', hora: hEntrada,
          modo: modalidad, almuerzo: almuerzoVal, horasExtra: horasExtrasVal
        }))]);
        if (hSalida) backgroundTasks.push(['Salida', enOrden(() => window.FirebaseBackend.guardarMarcacionSupervisor({
          docId: docIdReal(regS), empleadoId, fecha, tipo: 'SALIDA', hora: hSalida, modo: modalidad
        }))]);
      }

      // Guardar Entrada
      if (!marcaFB && hEntrada && fullTsEntrada) {
        const firestoreDocIdE = (regE && regE.id && !String(regE.id).startsWith('arch_') && !String(regE.id).startsWith('temp_')) ? regE.id : null;
        if (window.FirebaseBackend && window.FirebaseBackend.actualizarRegistroGeneral) {
          backgroundTasks.push(['Entrada', () => window.FirebaseBackend.actualizarRegistroGeneral({
            docId: firestoreDocIdE,
            empleadoId,
            tipo: 'ENTRADA',
            fecha,
            campo: 'timestamp',
            valor: fullTsEntrada,
            almuerzo: almuerzoVal,
            modo: modalidad,
            horasExtra: horasExtrasVal
          })]);
        } else if (typeof jsonpRequest === 'function') {
          backgroundTasks.push(['Entrada', () => jsonpRequest({
            accion: 'actualizarRegistroArchivado',
            empleadoId: empleadoId,
            fecha: fecha,
            tipo: 'ENTRADA',
            campo: 'timestamp',
            valor: fullTsEntrada,
            modo: modalidad,
            almuerzo: almuerzoVal,
            horasExtra: horasExtrasVal
          })]);
        }
      }

      // Guardar Salida
      if (!marcaFB && hSalida && fullTsSalida) {
        const firestoreDocIdS = (regS && regS.id && !String(regS.id).startsWith('arch_') && !String(regS.id).startsWith('temp_')) ? regS.id : null;
        if (window.FirebaseBackend && window.FirebaseBackend.actualizarRegistroGeneral) {
          backgroundTasks.push(['Salida', () => window.FirebaseBackend.actualizarRegistroGeneral({
            docId: firestoreDocIdS,
            empleadoId,
            tipo: 'SALIDA',
            fecha,
            campo: 'timestamp',
            valor: fullTsSalida,
            modo: modalidad
          })]);
        } else if (typeof jsonpRequest === 'function') {
          backgroundTasks.push(['Salida', () => jsonpRequest({
            accion: 'actualizarRegistroArchivado',
            empleadoId: empleadoId,
            fecha: fecha,
            tipo: 'SALIDA',
            campo: 'timestamp',
            valor: fullTsSalida,
            modo: modalidad
          })]);
        }
      }

      // Sincronizar Permisos Parciales de manera independiente (Sección 3)
      const tiposPermisos = [
        { tipo: 'justificado', valor: minsJust, previo: ctx.minsJustificado || 0 },
        { tipo: 'personal', valor: minsPers, previo: ctx.minsPersonal || 0 },
        { tipo: 'medico', valor: minsMed, previo: ctx.minsMedico || 0 }
      ];

      // Un cambio solo en la observación también se guarda (va con el tiempo justificado, como el comentario)
      const cambiaObs = observacion !== String(ctx.observacionActual || '').trim() && (tieneHoras || tiposPermisos.some(p => p.previo > 0));
      for (const p of tiposPermisos) {
        if (p.valor > 0 || p.previo > 0 || (cambiaObs && p.tipo === 'justificado' && !tiposPermisos.some(q => q.valor > 0 || q.previo > 0))) {
          const permParams = {
            empleadoId,
            fecha,
            tipo: p.tipo,
            mins: p.valor,
            comentario: observacion,
            supervisorId
          };
          if (window.FirebaseBackend && window.FirebaseBackend.guardarPermisoSupervisor) {
            backgroundTasks.push([`Permiso ${p.tipo}`, enOrden(() => window.FirebaseBackend.guardarPermisoSupervisor(permParams))]);
          } else if (typeof jsonpRequest === 'function') {
            backgroundTasks.push([`Permiso ${p.tipo}`, () => jsonpRequest({ accion: 'guardarPermisoSupervisor', ...permParams })]);
          }
        }
      }

      // Modalidad si no se enviaron horas
      if (modalidad !== ctx.modActual && !hEntrada && !hSalida) {
        if (window.FirebaseBackend && window.FirebaseBackend.guardarModalidadSupervisor) {
          backgroundTasks.push(['Modalidad', () => window.FirebaseBackend.guardarModalidadSupervisor({ empleadoId, fecha, modalidad, supervisorId })]);
        } else if (typeof jsonpRequest === 'function') {
          backgroundTasks.push(['Modalidad', () => jsonpRequest({ accion: 'guardarModalidadSupervisor', empleadoId, fecha, modalidad, supervisorId })]);
        }
      }

      // Almuerzo u Horas Extras si no se enviaron horas en la entrada
      if (!hEntrada) {
        if (almuerzoVal && almuerzoVal !== (ctx.almuerzoActual || 'NO')) {
          if (window.FirebaseBackend && window.FirebaseBackend.actualizarAlmuerzoSupervisor) {
            backgroundTasks.push(['Almuerzo', () => window.FirebaseBackend.actualizarAlmuerzoSupervisor({ empleadoId, almuerzo: almuerzoVal, fecha })]);
          }
        }
        if (horasExtrasVal && horasExtrasVal !== (ctx.horasExtrasActual || 'NO')) {
          if (window.FirebaseBackend && window.FirebaseBackend.actualizarRegistroGeneral) {
            backgroundTasks.push(['Horas extra', () => window.FirebaseBackend.actualizarRegistroGeneral({
              empleadoId,
              fecha,
              tipo: 'ENTRADA',
              campo: 'horasExtra',
              valor: horasExtrasVal
            })]);
          }
        }
      }
    }

    if (cambiaDsc && window.FirebaseBackend && window.FirebaseBackend.guardarAjusteDescanso) {
      backgroundTasks.push(['Descuento de receso y almuerzo', () => window.FirebaseBackend.guardarAjusteDescanso({ empleadoId, fecha, valor: ajusteDsc, supervisor: supervisorId })]);
    }
    // Confirmación real: si algo no se guardó, aviso con Reintentar y la pantalla vuelve a los datos reales
    const titulo = `Jornada de ${(emp && emp.nombre ? emp.nombre.split(' ').slice(0, 2).join(' ') : empleadoId)} (${fecha})`;
    ejecutarGuardado(titulo, backgroundTasks, () => cargarDatosCompletos(true, true));

  } catch (err) {
    console.error("Error guardando modal jornada:", err);
    if (typeof mostrarToast === 'function') mostrarToast('Error al procesar jornada: ' + err.message, 'error');
    if (bgSync) bgSync.classList.add('hidden');
  }
};

window.eliminarMarcacionesDiaModal = async function () {
  const ctx = window._modalJornadaContexto;
  if (!ctx) return;
  const { empleadoId, fecha, emp } = ctx;

  if (!confirm(`¿Estás seguro de eliminar todas las marcaciones y registros del día ${fecha} para este colaborador?`)) {
    return;
  }

  // 1. Actualización optimista inmediata en memoria
  if (emp && emp.registros) {
    emp.registros = emp.registros.filter(r => r.fecha !== fecha);
  }

  // Limpiar caché local
  try {
    const CACHE_ARCHIVADOS_KEY = `tcontrol_archivados_cache_${empleadoId}_v2`;
    const storedArch = localStorage.getItem(CACHE_ARCHIVADOS_KEY);
    if (storedArch) {
      const archData = JSON.parse(storedArch);
      if (archData && Array.isArray(archData.registros)) {
        archData.registros = archData.registros.filter(r => r.fecha !== fecha);
        localStorage.setItem(CACHE_ARCHIVADOS_KEY, JSON.stringify(archData));
      }
    }
  } catch (e) {}

  // 2. Cerrar modal y refrescar pantalla de inmediato
  window.cerrarModalGestionJornada();
  const idxSel = parseInt(document.getElementById('filtroPeriodoDetalle')?.value || '0');
  mostrarDetalle(empleadoId, idxSel);
  if (typeof filtrarTablaReportes === 'function') filtrarTablaReportes();
  mostrarToast('Eliminando marcaciones del día…', 'info');

  const bgSync = $('bgSyncIndicator');
  if (bgSync) bgSync.classList.remove('hidden');

  // 3. Tareas en segundo plano paralelas (Firestore + Sheets)
  const delTasks = [];

  // Purgar en Firestore
  if (window.FirebaseBackend && window.FirebaseBackend.eliminarRegistroFirestorePorFecha) {
    delTasks.push(['Firebase', () => window.FirebaseBackend.eliminarRegistroFirestorePorFecha(empleadoId, fecha)]);
  }

  // Eliminar en Google Sheets
  if (typeof jsonpRequest === 'function') {
    delTasks.push(['Histórico', () => jsonpRequest({
      accion: 'eliminarRegistroArchivado',
      empleadoId: empleadoId,
      fecha: fecha,
      tipo: 'TODOS'
    })]);
  }

  ejecutarGuardado(`Eliminar marcaciones del ${fecha}`, delTasks, () => cargarDatosCompletos(true, true), `✅ Marcaciones del ${fecha} eliminadas`);
};

// ============================================================
// MODULOS SATELITES EXTRAIDOS EN FASE 2:
// - JS/supervisor/supervisor_cultura.js
// - JS/supervisor/supervisor_whatsapp.js
// - JS/supervisor/supervisor_mapa.js
// - JS/supervisor/supervisor_invitados.js
// Se cargan independientemente en supervisor.html
// ============================================================

// ============================================================
// FORZAR ACTUALIZACIÓN REMOTA DE TERMINALES
// ============================================================
window.cargarEstadoActualizacionForzada = async function () {
  try {
    const lbl = $('lblFechaUltimaActRemota');
    if (!lbl) return;
    if (window.FirebaseBackend && typeof window.FirebaseBackend.obtenerConfiguraciones === 'function') {
      const cfg = await window.FirebaseBackend.obtenerConfiguraciones();
      if (cfg && cfg.forzar_actualizacion_ts) {
        const d = new Date(Number(cfg.forzar_actualizacion_ts));
        lbl.textContent = d.toLocaleString('es-EC') + (cfg.forzar_actualizacion_version ? ` (${cfg.forzar_actualizacion_version})` : '');
      } else {
        lbl.textContent = 'Ninguna registrada';
      }
    }
  } catch (e) {
    console.warn('Error cargando estado de actualización forzada:', e);
  }
};

window.forzarActualizacionRemotaTerminales = async function () {
  const confirmacion = confirm(
    "⚠️ ¿ESTÁS SEGURO DE FORZAR LA ACTUALIZACIÓN EN TODOS LOS DISPOSITIVOS?\n\n" +
    "Esta acción enviará una señal a través de Firebase a todos los terminales:\n" +
    "• Teléfonos de empleados (PWA)\n" +
    "• Terminales de guardia\n" +
    "• Terminales de catering\n\n" +
    "Al recibirla, cada dispositivo vaciará su caché local de forma automática y descargará la versión más reciente del sistema."
  );
  if (!confirmacion) return;

  const btn = $('btnForzarActualizacionRemota');
  const originalHtml = btn ? btn.innerHTML : '';
  if (btn) {
    btn.disabled = true;
    btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Emitiendo señal remota...';
  }

  try {
    const versionTag = 'v2.00_' + new Date().toISOString().slice(0, 10).replace(/-/g, '');
    let res = null;
    if (window.FirebaseBackend && typeof window.FirebaseBackend.forzarActualizacionRemota === 'function') {
      res = await window.FirebaseBackend.forzarActualizacionRemota({
        version: versionTag,
        motivo: 'Actualización forzada desde Panel de Supervisión'
      });
    } else if (typeof jsonpRequest === 'function') {
      res = await jsonpRequest({
        accion: 'forzarActualizacionRemota',
        version: versionTag,
        motivo: 'Actualización forzada desde Panel de Supervisión'
      });
    }

    if (res && (res.ok || res.success)) {
      alert("✅ ¡Señal de actualización forzada emitida con éxito!\n\nLos dispositivos conectados purgarán su caché y cargarán la versión más reciente.");
      const lbl = $('lblFechaUltimaActRemota');
      if (lbl) {
        lbl.textContent = new Date().toLocaleString('es-EC') + ` (${versionTag})`;
      }
    } else {
      alert("❌ No se pudo emitir la señal: " + ((res && res.error) || 'Error desconocido'));
    }
  } catch (err) {
    console.error("Error al forzar actualización remota:", err);
    alert("❌ Error de comunicación: " + err.message);
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.innerHTML = originalHtml;
    }
  }
};


