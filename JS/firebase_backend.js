// =========================================================
// MOTOR FIREBASE PARA TCONTROL ASISTENCIA
// =========================================================

// Horas extra automáticas (>45 min después de la salida): propiedad de la ficha extras_auto = 'SI' | 'NO'.
// Si la ficha no la trae, vale lo de siempre: áreas TALLER y BODEGA. Sirve para la ficha (extras_auto)
// y para el objeto de la app (extrasAuto).
window.extrasAutoFicha = function (e) {
    if (!e) return false;
    const v = e.extras_auto !== undefined && e.extras_auto !== null && e.extras_auto !== '' ? e.extras_auto : e.extrasAuto;
    if (v === true || String(v).trim().toUpperCase() === 'SI') return true;
    if (v === false || String(v).trim().toUpperCase() === 'NO') return false;
    return ['TALLER', 'BODEGA'].includes(String(e.area || e.departamento || '').trim().toUpperCase());
};

// Configuración de Firebase provista por el usuario
const firebaseConfig = {
    apiKey: "AIzaSyDHAOvwmq4nt4IdalNdowYcak0clwEvFc4",
    authDomain: "tcontrol-asistencia.firebaseapp.com",
    projectId: "tcontrol-asistencia",
    storageBucket: "tcontrol-asistencia.firebasestorage.app",
    messagingSenderId: "400445408344",
    appId: "1:400445408344:web:1ef803575febd8d311362d",
    measurementId: "G-X0NRST4Y8L"
};

// Datos privados de la ficha (rol de pagos, base de campo): viven en empleados_privado (JS/empleados_privado.js).
// Si ese archivo no está cargado, todo sigue como antes con la ficha pública.
const _EP = {
    propio: async (id) => (window.EmpPrivado ? window.EmpPrivado.propio(id) : {}),
    todos: async () => (window.EmpPrivado ? window.EmpPrivado.todos() : {}),
    guardar: async (id, c) => (window.EmpPrivado ? window.EmpPrivado.guardar(id, c) : false),
    mezclar: (o, p) => (window.EmpPrivado ? window.EmpPrivado.mezclar(o, p) : o),
    separar: (d) => (window.EmpPrivado ? window.EmpPrivado.separar(d) : { publico: d, privado: {} }),
    paraFicha: (d) => (window.EmpPrivado ? window.EmpPrivado.paraFicha(d) : d)
};

// Base fría (PostgREST sobre tcontrol_historico) para los registros archivados.
// Vacío = se usa la URL que publica el túnel del servidor en Firestore
// (configuracion/historico.url); si tampoco hay, se sigue leyendo de Google Sheets.
const HISTORICO_API_URL = '';
// Campos que devuelve obtenerRegistrosArchivados de Apps Script (mismo formato desde PostgREST)
const CAMPOS_ARCHIVADOS = 'fecha,empleadoId,nombre,tipo,almuerzo,hora,lat,lng,dispositivo,timestamp,dia,modo,' +
    'horasExtra,autoriza,razonSalidaTemprana,quienJustifica,razonEntradaTardia,quienJustificaEntrada,' +
    'tipoSalida,razonPermiso,justificado,razon_justificac,permiso_personal_mins,permiso_medico_mins,' +
    'tiempo_justificado_mins';

// Inicializar Firebase
firebase.initializeApp(firebaseConfig);
const db = firebase.firestore();
try {
    db.settings({
        experimentalForceLongPolling: true
    });
} catch (e) {
    console.warn("Aviso configurando settings de Firestore:", e);
}
window.db = db;

// Versión de los datos del histórico archivado: cuando se corrigen datos ya archivados (p. ej. las horas
// del 8 y 9/10/2026, archivadas desde un equipo con otra zona horaria) se cambia este valor y cada
// navegador descarta una vez sus copias en caché del histórico para volver a descargarlo corregido.
const VERSION_DATOS_HISTORICO = '2026-11-25'; // 42 días de extras confirmados directo en la base
try {
    if (localStorage.getItem('tcontrol_version_historico') !== VERSION_DATOS_HISTORICO) {
        Object.keys(localStorage).filter(k => k.startsWith('tcontrol_archivados_cache')).forEach(k => localStorage.removeItem(k));
        const rq = indexedDB.open('TControlLocalDB', 1);
        rq.onupgradeneeded = e => { if (!e.target.result.objectStoreNames.contains('heavy_cache')) e.target.result.createObjectStore('heavy_cache'); };
        rq.onsuccess = e => { try { e.target.result.transaction('heavy_cache', 'readwrite').objectStore('heavy_cache').delete('tcontrol_archivados_cache_idb'); } catch (x) { } };
        localStorage.setItem('tcontrol_version_historico', VERSION_DATOS_HISTORICO);
    }
} catch (e) { console.warn('No se pudo renovar la caché del histórico:', e); }

// Variable global para usar desde INDEX_PRUEBAS.html
// Ficha guardada con otro ID de documento (campo 'id'). Antes de ingresar las reglas solo dejan consultar la
// ficha por su ID de documento: ese rechazo equivale a "no encontrado".
async function empleadoPorCampoId(valor) {
    try { return await db.collection('empleados').where('id', '==', valor).limit(1).get(); }
    catch (e) {
        if (e && e.code === 'permission-denied') return { empty: true, docs: [] };
        throw e;
    }
}

window.FirebaseBackend = {

    // ==========================================
    // ENRUTADOR PRINCIPAL (Imita procesarAccion)
    // ==========================================
    async procesarAccion(params) {
        const accion = (params.accion || "").trim();
        console.log("🔥 Firebase ejecutando acción:", accion);
        try {
            switch (accion) {
                case 'verificarDispositivo':
                    return await this.verificarDispositivo(params);
                case 'verificarEmpleadoTienePin':
                    return await this.verificarEmpleadoTienePin(params);
                case 'registrarDispositivo':
                    return await this.registrarDispositivoConPIN(params);
                case 'verificarPIN':
                    return await this.verificarPIN(params);
                case 'actualizarPerfilEmpleado':
                    return await this.actualizarPerfilEmpleado(params);
                case 'obtenerEstado':
                    return await this.obtenerEstado(params);
                case 'guardarRegistro':
                    return await this.guardarRegistro(params);
                case 'obtenerRegistros':
                    return await this.obtenerRegistros(params);
                case 'actualizarBaseCampo':
                    return await this.actualizarBaseCampo(params);
                case 'obtenerPersonalArea':
                    return await this.obtenerPersonalArea(params);
                case 'obtenerEmpleadosTaller':
                    return await this.obtenerEmpleadosTaller(params);
                case 'actualizarAutorizacionExtras':
                    return await this.actualizarAutorizacionExtras(params);
                case 'obtenerConfiguraciones':
                    return await this.obtenerConfiguraciones(params);
                case 'guardarConfiguraciones':
                    return await this.guardarConfiguraciones(params);
                case 'forzarActualizacionRemota':
                    return await this.forzarActualizacionRemota(params);
                case 'obtenerMenuSemanal':
                    return await this.obtenerMenuSemanal(params);
                case 'guardarMenuSemanal':
                    return await this.guardarMenuSemanal(params);
                case 'archivarMenuConsumido':
                    return await this.archivarMenuConsumido(params);
                case 'obtenerHistorialMenuSugerencias':
                    return await this.obtenerHistorialMenuSugerencias(params);
                case 'obtenerPreguntasCultura':
                    return await this.obtenerPreguntasCultura(params);
                case 'guardarPreguntasCultura':
                    return await this.guardarPreguntasCultura(params);
                case 'toggleCulturaTcontrol':
                    return await this.toggleCulturaTcontrol(params);
                case 'toggleCulturaEmpleado':
                    return await this.toggleCulturaEmpleado(params);
                case 'toggleEmergencia':
                    return await this.toggleEmergencia(params);
                case 'verificarClaveGuardia':
                    return await this.verificarClaveGuardia(params);
                case 'obtenerListaCatering':
                    return await this.obtenerListaCatering(params);
                case 'marcarAlmuerzoConsumido':
                    return await this.marcarAlmuerzoConsumido(params);
                case 'obtenerSupervisores':
                    return await this.obtenerSupervisores(params);
                case 'agregarSupervisor':
                    return await this.agregarSupervisor(params);
                case 'eliminarSupervisor':
                    return await this.eliminarSupervisor(params);
                case 'obtenerDatosSupervisor':
                    return await this.obtenerDatosSupervisor(params);
                case 'verificarCambios':
                    return await this.verificarCambios(params);
                case 'actualizarAlmuerzoSupervisor':
                    return await this.actualizarAlmuerzoSupervisor(params);
                case 'obtenerAsistenciaEmpleado':
                    return await this.obtenerAsistenciaEmpleado(params);
                case 'obtenerReporteMensual':
                    return await this.obtenerReporteMensual(params);
                case 'actualizarRegistroGeneral':
                case 'actualizarRegistroArchivado':
                    return await this.actualizarRegistroGeneral(params);
                case 'guardarModalidadSupervisor':
                    return await this.guardarModalidadSupervisor(params);
                case 'justificarDia':
                    return await this.justificarDia(params);
                case 'actualizarEmpleado':
                    return await this.actualizarEmpleado(params);
                case 'actualizarMasivoEmpleados':
                    return await this.actualizarMasivoEmpleados(params);
                case 'eliminarRegistro':
                    return await this.eliminarRegistro(params);
                case 'eliminarEmpleadoDefinitivo':
                    return await this.eliminarEmpleadoDefinitivo(params);
                case 'desvincularColaborador':
                    return await this.desvincularColaborador(params);
                case 'listarDesvinculados':
                    return await this.listarDesvinculados(params);

                case 'exportarCalcularVacaciones':
                    return await this._servidor({ accion: 'exportarCalcularVacaciones' }, 120000);
                case 'resetearPinesTodosLosEmpleados':
                case 'resetearPinesEmpleados':
                    return await this.resetearPinesTodosLosEmpleados(params);

                case 'desvincularDispositivo':
                    return await this.desvincularDispositivo(params);
                case 'escribirHojaActualizar':
                    return await this._servidor({ ...params, empleados: typeof params.empleados === 'string' ? JSON.parse(params.empleados) : params.empleados }, 120000, 1, true);
                case 'leerHojaActualizar':
                    return await this._servidor(params, 60000);
                case 'registrarLog':
                    return await this.registrarLog(params);
                case 'registrarLogWhatsApp':
                    return await this.registrarLogWhatsApp(params);
                case 'obtenerLogsWhatsApp':
                    return await this.obtenerLogsWhatsApp(params);
                case 'guardarPermisoSupervisor':
                    return await this.guardarPermisoSupervisor(params);
                case 'crearSolicitudInvitado':
                    return await this.crearSolicitudInvitado(params);
                case 'obtenerSolicitudesInvitados':
                    return await this.obtenerSolicitudesInvitados(params);
                case 'actualizarEstadoSolicitudInvitado':
                    return await this.actualizarEstadoSolicitudInvitado(params);
                case 'eliminarSolicitudInvitado':
                case 'eliminarAlmuerzoExtra':
                    return await this.eliminarSolicitudInvitado(params);
                case 'registrarAlmuerzoExtra':
                case 'archivarRegistros':
                case 'crearReporteGoogleSheets':
                case 'archivarMenuConsumido':
                case 'obtenerHistorialMenuSugerencias':
                    return await this._servidor(params, 60000);
                case 'obtenerAlmuerzosExtra':
                    try {
                        const resJson = await this._jsonp(params, 0, 1, 6000);
                        if (resJson && resJson.ok && Array.isArray(resJson.almuerzos)) {
                            try {
                                localStorage.setItem('tcontrol_almuerzos_extra_cache_v2', JSON.stringify({
                                    almuerzos: resJson.almuerzos,
                                    lastSync: new Date().toISOString()
                                }));
                            } catch (e) { }
                            return resJson;
                        }
                        throw new Error((resJson && resJson.error) || 'Respuesta inválida de Sheets');
                    } catch (eAlm) {
                        try {
                            const cached = localStorage.getItem('tcontrol_almuerzos_extra_cache_v2');
                            if (cached) {
                                const parsed = JSON.parse(cached);
                                if (parsed && parsed.almuerzos) {
                                    return { ok: true, almuerzos: parsed.almuerzos, desdeCache: true };
                                }
                            }
                        } catch (eC) { }
                        return { ok: true, almuerzos: [], error: eAlm.message || eAlm.toString(), desdeCache: false };
                    }
                case 'obtenerVacacionesEmpleado':
                    // Retorno instantáneo desde caché local si está disponible (< 6 horas) y no es forzado
                    if (!params.force) {
                        try {
                            const storedVac = localStorage.getItem('tcontrol_vacaciones_cache_v3') || localStorage.getItem('tcontrol_vacaciones_cache_v2');
                            if (storedVac) {
                                const parsedVac = JSON.parse(storedVac);
                                const ageMs = parsedVac.lastSync ? (Date.now() - new Date(parsedVac.lastSync).getTime()) : Infinity;
                                // formato 4: "adjudicadas" es el total (año anterior + año actual), la lista es la de todos
                                // y cada colaborador trae su fecha de ingreso (exclusión de la auditoría)
                                if (parsedVac.formato === 4 && ageMs < 6 * 3600 * 1000 && parsedVac.kpiVacacionesIndividual && Object.keys(parsedVac.kpiVacacionesIndividual).length > 0) {
                                    window.kpiVacaciones = parsedVac.kpiVacaciones;
                                    window._kpiVacacionesCache = parsedVac.kpiVacaciones;
                                    window.kpiVacacionesIndividual = parsedVac.kpiVacacionesIndividual;
                                    const rawVacList = parsedVac.vacaciones || [];
                                    const empIdReq = params.empleadoId ? String(params.empleadoId).trim() : null;
                                    const empCedReq = params.cedula ? String(params.cedula).trim() : null;
                                    let filteredVacs = rawVacList;
                                    let tHoy = null;
                                    let rHoy = null;
                                    if (!empIdReq && !empCedReq) window._vacacionesCache = rawVacList;

                                    if (empIdReq || empCedReq) {
                                        filteredVacs = rawVacList.filter(v => {
                                            const vId = String(v.empleadoId || v.id || (Array.isArray(v) ? v[1] : '')).trim();
                                            const vCed = String(v.cedula || (Array.isArray(v) ? v[0] : '')).trim();
                                            return (empIdReq && vId === empIdReq) || (empCedReq && (vCed === empCedReq || vId === empCedReq));
                                        });
                                        const kpiInd = parsedVac.kpiVacacionesIndividual || {};
                                        const info = kpiInd[empIdReq] || (empCedReq ? kpiInd[empCedReq] : null);
                                        if (info) {
                                            tHoy = info.tomadas;
                                            rHoy = info.restantes;
                                        }
                                    }

                                    // Copia con más de 10 min: se renueva en segundo plano y se avisa a quien la muestra
                                    // (antes la copia se usaba hasta 6 h sin volver a consultar la hoja)
                                    if (ageMs > 10 * 60 * 1000 && !this._pendingVacacionesPromise) {
                                        this.procesarAccion({ accion: 'obtenerVacacionesEmpleado', force: true })
                                            .then(r => { if (r && r.ok && !r.desdeCache) window.dispatchEvent(new CustomEvent('vacacionesActualizadas')); })
                                            .catch(() => { });
                                    }
                                    return {
                                        ok: true,
                                        vacaciones: filteredVacs,
                                        vacacionesTomadasHoy: tHoy,
                                        vacacionesRestantesHoy: rHoy,
                                        kpiVacaciones: parsedVac.kpiVacaciones || { adjudicadas: 0, tomadas: 0, restantes: 0 },
                                        kpiVacacionesIndividual: parsedVac.kpiVacacionesIndividual,
                                        desdeCache: true
                                    };
                                }
                            }
                        } catch (eC) { }
                    }
                    // Siempre se pide la lista COMPLETA a Sheets (una consulta compartida) y se filtra aquí por
                    // colaborador: antes, si la primera consulta era de un solo colaborador, la respuesta parcial
                    // se reutilizaba y se guardaba en caché como si fuera la de todos.
                    if (this._pendingVacacionesPromise) {
                        return this._filtrarVacaciones(await this._pendingVacacionesPromise, params);
                    }
                    this._pendingVacacionesPromise = (async () => {
                        try {
                            const raw = await this._jsonp({ accion: 'obtenerVacacionesEmpleado' }, 0, 1, 20000);
                            if (raw && raw.ok) {
                                const rawIndiv = raw.kpiVacacionesIndividual || {};
                                const kpiIndivLimpio = {};
                                let sA = 0, sT = 0, sR = 0;
                                for (const [k, v] of Object.entries(rawIndiv)) {
                                    const kl = String(k).toLowerCase().trim();
                                    if (!k || kl.includes('sumatoria') || kl.includes('total') || kl.includes('promedio') || kl.includes('resumen')) continue;
                                    const a = parseFloat(v.adjudicadas) || 0;
                                    const t = parseFloat(v.tomadas) || 0;
                                    const r = parseFloat(v.restantes) || 0;
                                    kpiIndivLimpio[k] = { adjudicadas: a, tomadas: t, restantes: r };
                                    if (v.anioAnterior !== undefined) {
                                        kpiIndivLimpio[k].anioAnterior = parseFloat(v.anioAnterior) || 0;
                                        kpiIndivLimpio[k].delAnio = parseFloat(v.delAnio) || 0;
                                    }
                                    // Para excluir de la auditoría a quien tiene menos de 1 año de servicio
                                    if (v.fechaIngreso !== undefined) {
                                        kpiIndivLimpio[k].fechaIngreso = v.fechaIngreso || '';
                                        kpiIndivLimpio[k].aniosServicio = v.aniosServicio;
                                    }
                                    sA += a;
                                    sT += t;
                                    sR += r;
                                }
                                raw.kpiVacacionesIndividual = kpiIndivLimpio;
                                const globalSheets = raw.kpiVacaciones || {};
                                raw.kpiVacaciones = {
                                    adjudicadas: sA > 0 ? sA : (parseFloat(globalSheets.adjudicadas) || 0),
                                    tomadas: sT > 0 ? sT : (parseFloat(globalSheets.tomadas) || 0),
                                    restantes: sR !== 0 ? sR : (parseFloat(globalSheets.restantes) || 0)
                                };
                                window.kpiVacaciones = raw.kpiVacaciones;
                                window._kpiVacacionesCache = raw.kpiVacaciones;
                                window.kpiVacacionesIndividual = kpiIndivLimpio;
                                window._lastSheetsVacOk = Date.now();
                                // Lista completa (sin filtro por empleado): es la que se fusiona con las marcaciones
                                if (Array.isArray(raw.vacaciones)) window._vacacionesCache = raw.vacaciones;
                                try {
                                    const cacheData = JSON.stringify({
                                        vacaciones: raw.vacaciones || [],
                                        kpiVacaciones: raw.kpiVacaciones,
                                        kpiVacacionesIndividual: kpiIndivLimpio,
                                        formato: Object.values(rawIndiv).some(v => v && v.fechaIngreso !== undefined) ? 4 : (Object.values(rawIndiv).some(v => v && v.anioAnterior !== undefined) ? 3 : 1),
                                        lastSync: new Date().toISOString()
                                    });
                                    localStorage.setItem('tcontrol_vacaciones_cache_v3', cacheData);
                                    localStorage.setItem('tcontrol_vacaciones_cache_v2', cacheData);
                                } catch (e) { }
                                return raw;
                            }
                            throw new Error((raw && raw.error) || 'Respuesta no exitosa de Sheets');
                        } catch (errVac) {
                            console.warn("⚠️ Sheets timeout o error al obtener vacaciones:", errVac);
                            window._lastSheetsVacError = Date.now();
                            try {
                                const storedVac = localStorage.getItem('tcontrol_vacaciones_cache_v3') || localStorage.getItem('tcontrol_vacaciones_cache_v2');
                                if (storedVac) {
                                    const parsedVac = JSON.parse(storedVac);
                                    if (parsedVac && parsedVac.kpiVacacionesIndividual && Object.keys(parsedVac.kpiVacacionesIndividual).length > 0) {
                                        const rawVacList = parsedVac.vacaciones || [];
                                        const empIdReq = null, empCedReq = null; // completa: se filtra afuera
                                        let filteredVacs = rawVacList;
                                        let tHoy = null;
                                        let rHoy = null;

                                        if (empIdReq || empCedReq) {
                                            filteredVacs = rawVacList.filter(v => {
                                                const vId = String(v.empleadoId || v.id || (Array.isArray(v) ? v[1] : '')).trim();
                                                const vCed = String(v.cedula || (Array.isArray(v) ? v[0] : '')).trim();
                                                return (empIdReq && vId === empIdReq) || (empCedReq && (vCed === empCedReq || vId === empCedReq));
                                            });
                                            const kpiInd = parsedVac.kpiVacacionesIndividual || {};
                                            const info = kpiInd[empIdReq] || (empCedReq ? kpiInd[empCedReq] : null);
                                            if (info) {
                                                tHoy = info.tomadas;
                                                rHoy = info.restantes;
                                            }
                                        }

                                        return {
                                            ok: true,
                                            vacaciones: filteredVacs,
                                            vacacionesTomadasHoy: tHoy,
                                            vacacionesRestantesHoy: rHoy,
                                            kpiVacaciones: parsedVac.kpiVacaciones || { adjudicadas: 0, tomadas: 0, restantes: 0 },
                                            kpiVacacionesIndividual: parsedVac.kpiVacacionesIndividual || {},
                                            desdeCache: true
                                        };
                                    }
                                }
                            } catch (eC) { }
                            return {
                                ok: false,
                                error: errVac.message || 'Timeout en la conexión con Sheets',
                                vacaciones: window._vacacionesCache || [],
                                kpiVacaciones: window.kpiVacaciones || { adjudicadas: 0, tomadas: 0, restantes: 0 },
                                kpiVacacionesIndividual: window.kpiVacacionesIndividual || {}
                            };
                        } finally {
                            this._pendingVacacionesPromise = null;
                        }
                    })();
                    return this._filtrarVacaciones(await this._pendingVacacionesPromise, params);
                default:
                    console.warn("⚠️ Acción no reconocida:", accion);
                    return { error: "Acción no soportada en Firebase: " + accion };
            }
        } catch (error) {
            console.error("🔥 Error en FirebaseBackend:", error);
            return { error: window.FirebaseBackend._mensajeError(error) };
        }
    },

    // ==========================================
    // 1. AUTENTICACIÓN Y DISPOSITIVOS
    // ==========================================
    async verificarDispositivo(params) {
        const token = params.deviceToken;
        if (!token) return { error: "Token no proporcionado" };

        const dispRef = db.collection('dispositivos').doc(token);
        const dispDoc = await dispRef.get();

        if (!dispDoc.exists || !dispDoc.data().activo) {
            return { registrado: false };
        }

        const empleadoId = dispDoc.data().id_empleado;
        let empDoc = await db.collection('empleados').doc(empleadoId.toString()).get();
        if (!empDoc.exists) {
            const snapStr = await empleadoPorCampoId(empleadoId.toString());
            if (!snapStr.empty) empDoc = snapStr.docs[0];
        }

        if (!empDoc || !empDoc.exists || (empDoc.data().activo !== 'SI' && empDoc.data().activo !== 'si' && empDoc.data().activo !== true)) {
            return { registrado: false };
        }

        const empData = empDoc.data();
        const tienePin = this._tieneClave(empData);

        // Actualizar último uso sin esperar (no bloquea)
        dispRef.update({ ultimo_uso: firebase.firestore.FieldValue.serverTimestamp() }).catch(() => { });

        return {
            registrado: true,
            tienePin: tienePin,
            empleado: {
                id: empleadoId,
                nombre: empData.nombre,
                area: empData.area,
                foto_url: empData.foto_url,
                cargo: empData.cargo,
                fechaNacimiento: empData.fechaNacimiento,
                telefono: empData.telefono || empData.celular || "",
                baseLat: empData.baseLat,
                baseLng: empData.baseLng,
                campoAutorizado: window.FirebaseBackend._campoVigente(empData),
                visitaComercial: window.FirebaseBackend._visitaComercial(empData),
                campoDesde: empData.campo_desde || '',
                campoHasta: empData.campo_hasta || '',
                tipoPersonal: empData.tipo_personal || '',
                extrasAuto: window.extrasAutoFicha(empData) ? 'SI' : 'NO',
                horario_especial: empData.horario_especial || '',   // excepción de horario (ReglasJornada.horarioDe)
                campoSolicitud: empData.campo_solicitud || null,
                teletrabajoHabilitado: window.FirebaseBackend._teletrabajoHabilitado(empData),
                teletrabajoAviso: window.FirebaseBackend._teletrabajoAvisoAceptado(empData),
                cultura_habilitada: empData.cultura_habilitada !== false && empData.cultura_activa !== false,
                cultura_activa: empData.cultura_habilitada !== false && empData.cultura_activa !== false
            }
        };
    },
    // Contraseñas por el servidor (credenciales.gs). Devuelve la respuesta, o null si el servidor no está disponible
    // (en ese caso, en la fase A, se sigue con la comprobación de siempre)
    async _credServidor(params) {
        try {
            const r = await this._post(params);
            if (!r || (r.error && /API Key|no reconocida|Error del servidor|no pudo completar/i.test(r.error))) return null;
            return r;
        } catch (e) { return null; }
    },
    // ¿Tiene contraseña? En la fase B Firestore ya no guarda la contraseña: solo tiene_clave (lo escribe el servidor)
    _tieneClave(d) {
        return !!d && (d.tiene_clave === true || String(d.pin || '').trim() !== '');
    },
    // Restablecer ('') o asignar la contraseña de otra persona desde el panel: lo hace el servidor con la sesión de
    // Firebase de quien lo pide (credAdmin). Devuelve { ok } o { error }.
    async _credAdmin(params) {
        let idToken = '';
        try { if (firebase.auth && firebase.auth().currentUser) idToken = await firebase.auth().currentUser.getIdToken(); } catch (e) { }
        if (!idToken) return { error: 'Tu sesión de seguridad no está activa. Recarga la página y confirma tu contraseña.' };
        const r = await this._credServidor({ accion: 'credAdmin', idToken, ...params });
        if (!r) return { error: 'No se pudo conectar con el servidor. Inténtalo de nuevo en un momento.' };
        return r.ok ? r : { error: r.error || 'No se pudo guardar la contraseña.' };
    },
    async _usarPermiso(r, uid) {
        if (r && r.customToken && window.SesionFirebase && window.SesionFirebase.usarPermiso) await window.SesionFirebase.usarPermiso(r.customToken, uid);
    },

    async verificarPIN(params) {
        const pin = params.pin ? params.pin.toString().trim() : '';
        const token = params.deviceToken;
        const idRequerido = params.empleadoId ? params.empleadoId.toString().trim() : '';

        console.log("🔐 Verificando PIN...", { pin: pin ? '***' : '', token: token, idRequerido: idRequerido });

        if (!pin || !token) return { error: "PIN o Token ausente", valido: false };

        let empDoc = null;
        let empData = null;

        // 1. CASO PRINCIPAL: Si se pasó un ID (Login con ID + Contraseña)
        if (idRequerido) {
            console.log("🔍 Buscando empleado por ID específico:", idRequerido);
            let doc = await db.collection('empleados').doc(idRequerido).get();
            if (!doc.exists) {
                const snapStr = await empleadoPorCampoId(idRequerido);
                if (!snapStr.empty) {
                    doc = snapStr.docs[0];
                } else {
                    const num = parseInt(idRequerido, 10);
                    if (!isNaN(num)) {
                        const snapNum = await empleadoPorCampoId(num);
                        if (!snapNum.empty) doc = snapNum.docs[0];
                    }
                }
            }
            if (doc && doc.exists) {
                const data = doc.data();
                // Huella o rostro (piloto): la firma del celular reemplaza a la contraseña y abre la misma sesión de Firebase
                let srv = null;
                if (pin === '__huella__') {
                    const bio = window.Biometria ? await window.Biometria.entrar(doc.id) : { ok: false, error: 'La huella no está disponible.' };
                    if (!bio || !bio.ok) return { error: (bio && bio.error) || 'No se pudo verificar la huella.', valido: false, huella: true };
                    empDoc = doc;
                    empData = data;
                } else {
                    // Seguridad: la contraseña la comprueba el servidor (y abre la sesión de Firebase)
                    srv = await this._credServidor({ accion: 'sesionFirebase', empleadoId: doc.id, pin });
                }
                if (srv && srv.ok) {
                    await this._usarPermiso(srv, doc.id);
                    empDoc = doc;
                    empData = data;
                } else if (srv && srv.sinPin) {
                    return { error: "Tu cuenta aún no tiene contraseña configurada. Por favor, haz clic en 'Vincular Dispositivo' para establecerla.", valido: false, debeRegistrarPin: true };
                } else if (srv && srv.error) {
                    return { error: /incorrecta/i.test(srv.error) ? "Contraseña incorrecta." : srv.error, valido: false };
                }
                const pinEnBd = data.pin ? data.pin.toString().trim() : '';
                if (!empDoc) {

                // Sin respuesta del servidor y la ficha ya no guarda la contraseña (fase B): no se puede comprobar aquí
                if (!pinEnBd && this._tieneClave(data)) {
                    return { error: "No se pudo verificar tu contraseña en este momento. Revisa tu conexión e inténtalo de nuevo.", valido: false };
                }

                // Si no tiene contraseña establecida, se deniega y se redirige a vincular
                if (!pinEnBd) {
                    return {
                        error: "Tu cuenta aún no tiene contraseña configurada. Por favor, haz clic en 'Vincular Dispositivo' para establecerla.",
                        valido: false,
                        debeRegistrarPin: true
                    };
                }

                if (pinEnBd === pin) {
                    empDoc = doc;
                    empData = data;
                } else {
                    return { error: "Contraseña incorrecta", valido: false };
                }
                }
            } else {
                return { error: "Usuario no encontrado", valido: false };
            }
        } else {
            // 2. CASO FALLBACK: Búsqueda por PIN único sólo si no se proporcionó ID
            console.log("🔎 Búsqueda por PIN único en colección.");
            const pinNum = parseInt(pin, 10);
            const queries = [db.collection('empleados').where('pin', '==', pin).get()];
            if (!isNaN(pinNum) && pinNum.toString() === pin) {
                queries.push(db.collection('empleados').where('pin', '==', pinNum).get());
            }
            const snaps = await Promise.all(queries);
            const activeSnap = snaps.find(s => s && !s.empty);
            if (activeSnap) {
                empDoc = activeSnap.docs[0];
                empData = empDoc.data();
            }
        }

        if (!empDoc) {
            console.warn("❌ Contraseña no encontrada.");
            return { error: "Acceso denegado: ID o Contraseña incorrecta.", valido: false };
        }

        console.log("✅ Empleado encontrado:", empData.nombre);
        if (empData.activo !== 'SI' && empData.activo !== 'si' && empData.activo !== true) {
            return { error: "El empleado no se encuentra activo", valido: false };
        }

        // El token del teléfono vive solo en la colección 'dispositivos' (ya no se copia a la ficha pública)

        // Registrar o actualizar dispositivo
        const dispRef = db.collection('dispositivos').doc(token);
        await dispRef.set({
            id_dispositivo: token,
            id_empleado: empDoc.id,
            fecha_registro: firebase.firestore.FieldValue.serverTimestamp(),
            ultimo_uso: firebase.firestore.FieldValue.serverTimestamp(),
            activo: true
        });

        // Si el PIN tiene menos de 20 caracteres, es un PIN antiguo (no es SHA-256)
        const pinViejo = String(empData.pin || '').trim();
        const debeActualizarPassword = pinViejo !== '' && pinViejo.length < 20;

        const priv = await _EP.propio(empDoc.id);   // vacío si aún no hay sesión de Firebase
        const supRaw = (empData.supervisor || empData.rol || '').toString().trim().toUpperCase();
        const esSupervisor = (empData.supervisor === 'SI' || supRaw === 'SUPERVISOR ADMIN' || supRaw === 'SUPERVISOR_ADMIN' || supRaw === 'ADMIN' || supRaw === 'SUPERVISOR');

        return {
            ok: true,
            valido: true,
            debeActualizarPassword: debeActualizarPassword,
            empleado: {
                id: empDoc.id,
                nombre: empData.nombre,
                area: empData.area,
                foto_url: empData.foto_url,
                cargo: empData.cargo,
                telefono: empData.telefono || empData.celular || "",
                fechaNacimiento: empData.fechaNacimiento,
                baseLat: priv.baseLat !== undefined ? priv.baseLat : empData.baseLat,
                baseLng: priv.baseLng !== undefined ? priv.baseLng : empData.baseLng,
                campoAutorizado: window.FirebaseBackend._campoVigente(empData),
                visitaComercial: window.FirebaseBackend._visitaComercial(empData),
                campoDesde: empData.campo_desde || '',
                campoHasta: empData.campo_hasta || '',
                tipoPersonal: empData.tipo_personal || '',
                extrasAuto: window.extrasAutoFicha(empData) ? 'SI' : 'NO',
                horario_especial: empData.horario_especial || '',   // excepción de horario (ReglasJornada.horarioDe)
                campoSolicitud: empData.campo_solicitud || null,
                teletrabajoHabilitado: window.FirebaseBackend._teletrabajoHabilitado(empData),
                teletrabajoAviso: window.FirebaseBackend._teletrabajoAvisoAceptado(empData),
                supervisor: empData.supervisor || (esSupervisor ? 'SI' : 'NO'),
                esSupervisor: esSupervisor,
                pagos_url: priv.id_dispositivo || empData.id_dispositivo || "",
                cultura_habilitada: empData.cultura_habilitada !== false && empData.cultura_activa !== false,
                cultura_activa: empData.cultura_habilitada !== false && empData.cultura_activa !== false
            }
        };
    },

    // Ficha pasada a otro ID (p. ej. personal externo a la serie 9000): la app que aún guarda el ID viejo sigue a la nueva
    async _idVigente(empleadoId) {
        const id = String(empleadoId || '').trim();
        if (!id) return id;
        try {
            const doc = await db.collection('empleados').doc(id).get();
            const d = doc.exists ? (doc.data() || {}) : {};
            if (d.migrado_a && String(d.activo || '').toUpperCase() === 'NO') return String(d.migrado_a).trim();
        } catch (e) { console.warn('No se pudo revisar si la ficha cambió de ID:', e); }
        return id;
    },

    // Igual que _idVigente, pero devuelve también la ficha ya leída: evita leer dos veces el mismo documento (una lectura menos al abrir la app)
    async _fichaVigente(empleadoId) {
        const id = String(empleadoId || '').trim();
        if (!id) return { id, doc: null };
        const col = db.collection('empleados');
        let doc;
        try {
            doc = await col.doc(id).get();
            const d = doc.exists ? (doc.data() || {}) : {};
            if (d.migrado_a && String(d.activo || '').toUpperCase() === 'NO') {
                const nuevo = String(d.migrado_a).trim();
                return { id: nuevo, doc: await col.doc(nuevo).get() };
            }
        } catch (e) { console.warn('No se pudo revisar si la ficha cambió de ID:', e); }
        return { id, doc: doc || await col.doc(id).get() };
    },

    async verificarEmpleadoTienePin(params) {
        const empleadoId = await this._idVigente((params.empleadoId || params.id || "").toString().trim());
        if (!empleadoId) return { error: "ID de empleado no proporcionado" };

        let empDoc = await db.collection('empleados').doc(empleadoId).get();
        if (!empDoc.exists) {
            const snapStr = await empleadoPorCampoId(empleadoId);
            if (!snapStr.empty) {
                empDoc = snapStr.docs[0];
            } else {
                const num = parseInt(empleadoId, 10);
                if (!isNaN(num)) {
                    const snapNum = await empleadoPorCampoId(num);
                    if (!snapNum.empty) {
                        empDoc = snapNum.docs[0];
                    }
                }
            }
        }

        if (!empDoc || !empDoc.exists) return { error: "Empleado no encontrado en el sistema" };

        const empData = empDoc.data();
        if (empData.activo !== 'SI' && empData.activo !== 'si' && empData.activo !== true) return { error: "El empleado no se encuentra activo" };

        const tienePin = this._tieneClave(empData);

        const fotoRaw = empData.foto_url || empData.fotoUrl || empData.foto || empData.url_foto || empData.URL_FOTO || '';
        const fotoFinal = this._normalizarUrlFoto(fotoRaw);

        return {
            ok: true,
            tienePin: tienePin,
            nombre: empData.nombre || 'Empleado',
            foto_url: fotoFinal,
            area: empData.area || '',
            cargo: empData.cargo || ''
        };
    },

    async registrarDispositivoConPIN(params) {
        const empleadoId = params.empleadoId?.toString().trim();
        const pin = params.pin?.toString().trim();
        const token = params.deviceToken;
        const rawPin = params.rawPin?.toString().trim();

        if (!empleadoId) return { error: "Ingresa tu ID / Cédula de empleado" };
        if (!pin) return { error: "Ingresa tu contraseña" };
        if (!token) return { error: "Token de dispositivo ausente" };

        let empRef = db.collection('empleados').doc(empleadoId);
        let empDoc = await empRef.get();
        if (!empDoc.exists) {
            const snapStr = await empleadoPorCampoId(empleadoId);
            if (!snapStr.empty) {
                empDoc = snapStr.docs[0];
                empRef = empDoc.ref;
            } else {
                const num = parseInt(empleadoId, 10);
                if (!isNaN(num)) {
                    const snapNum = await empleadoPorCampoId(num);
                    if (!snapNum.empty) {
                        empDoc = snapNum.docs[0];
                        empRef = empDoc.ref;
                    }
                }
            }
        }
        if (!empDoc || !empDoc.exists) return { error: "Empleado no encontrado en el sistema" };

        const empData = empDoc.data();
        if (empData.activo !== 'SI' && empData.activo !== 'si' && empData.activo !== true) return { error: "El empleado no se encuentra activo" };

        const pinExistente = empData.pin ? empData.pin.toString().trim() : '';
        const tieneClave = this._tieneClave(empData);
        const sinServidor = { error: "No se pudo conectar con el servidor. Revisa tu conexión e inténtalo de nuevo." };

        // Seguridad: crear o comprobar la contraseña lo hace el servidor (hoja privada CREDENCIALES). La app ya no
        // escribe contraseñas en Firestore; sin servidor solo se compara si la ficha aún la guarda (fase A).
        // 🛡️ CASO 1: Si es la primera vez (no tiene PIN), es OBLIGATORIO establecer una contraseña de al menos 4 caracteres
        if (!tieneClave) {
            if ((rawPin && rawPin.length < 4) || (!rawPin && pin.length < 4)) {
                return { error: "Por seguridad, la contraseña debe contener al menos 4 caracteres." };
            }
            const srv = await this._credServidor({ accion: 'credCrear', empleadoId: empDoc.id, pin });
            if (srv && srv.ok) await this._usarPermiso(srv, empDoc.id);
            else return (srv && srv.error) ? { error: srv.error } : sinServidor;
        } else {
            // 🛡️ CASO 2: Si el empleado YA TIENE contraseña registrada, DEBE coincidir obligatoriamente
            const srv = await this._credServidor({ accion: 'sesionFirebase', empleadoId: empDoc.id, pin });
            if (srv && srv.ok) {
                await this._usarPermiso(srv, empDoc.id);
            } else if (srv && srv.error) {
                return { error: /incorrecta/i.test(srv.error) ? "Contraseña incorrecta. Si la olvidaste, solicita a Recursos Humanos / Administrador el restablecimiento." : srv.error };
            } else {
                if (!pinExistente) return sinServidor;
                const coincide = (pinExistente === pin) || (rawPin && pinExistente === rawPin);
                if (!coincide) {
                    return { error: "Contraseña incorrecta. Si la olvidaste, solicita a Recursos Humanos / Administrador el restablecimiento." };
                }
            }
        }

        // 1. (El token del teléfono se guarda solo en 'dispositivos'; la contraseña ya la guardó el servidor)

        // 📱 OPCIÓN 2: Desactivar/reemplazar cualquier dispositivo anterior registrado para este empleado
        try {
            const dispPrevios = await db.collection('dispositivos')
                .where('id_empleado', '==', empleadoId)
                .get();

            if (!dispPrevios.empty) {
                const batch = db.batch();
                dispPrevios.forEach(doc => {
                    if (doc.id !== token) {
                        batch.delete(doc.ref);
                    }
                });
                await batch.commit();
            }
        } catch (e) {
            console.warn("Aviso al desvincular equipos anteriores:", e);
        }

        // 3. Registrar el dispositivo actual como el único activo
        await db.collection('dispositivos').doc(token).set({
            id_dispositivo: token,
            id_empleado: empleadoId,
            fecha_registro: firebase.firestore.FieldValue.serverTimestamp(),
            ultimo_uso: firebase.firestore.FieldValue.serverTimestamp(),
            activo: true
        });

        return { ok: true, esVinculacionExistente: tieneClave };
    },

    // En segundo plano: Firestore ya guardó. Sin sesión o si el servidor rechaza, solo queda el aviso en la consola.
    async _perfilAHoja(empleadoId, datos) {
        try {
            const u = firebase.auth && firebase.auth().currentUser;
            const idToken = u ? await u.getIdToken() : '';
            if (!idToken) return { ok: false, sinSesion: true };
            const r = await this._post({ accion: 'actualizarPerfilEmpleado', idToken, empleadoId, ...datos });
            if (!r || !r.ok) console.warn('Perfil no copiado a la hoja:', (r && r.error) || 'sin respuesta');
            return r;
        } catch (e) { console.warn('Perfil no copiado a la hoja:', e); return { ok: false }; }
    },

    async actualizarPerfilEmpleado(params) {
        const empleadoId = params.empleadoId?.toString() || params.id?.toString();
        if (!empleadoId) return { error: "ID no proporcionado" };

        let empRef = db.collection('empleados').doc(empleadoId);
        let empDoc = await empRef.get();
        if (!empDoc.exists) {
            const snapStr = await empleadoPorCampoId(empleadoId);
            if (!snapStr.empty) {
                empDoc = snapStr.docs[0];
                empRef = empDoc.ref;
            } else {
                const num = parseInt(empleadoId, 10);
                if (!isNaN(num)) {
                    const snapNum = await empleadoPorCampoId(num);
                    if (!snapNum.empty) {
                        empDoc = snapNum.docs[0];
                        empRef = empDoc.ref;
                    }
                }
            }
        }
        if (!empDoc || !empDoc.exists) return { error: "Empleado no encontrado" };

        const empData = empDoc.data();

        const updateData = {};
        if (params.nombre !== undefined && params.nombre !== null) {
            updateData.nombre = params.nombre.toString().trim();
        }
        if (params.foto_url !== undefined && params.foto_url !== null) {
            updateData.foto_url = params.foto_url.toString().trim();
        }
        if (params.telefono !== undefined && params.telefono !== null) {
            updateData.telefono = params.telefono.toString().trim();
        }
        if (params.fechaNacimiento !== undefined && params.fechaNacimiento !== null) {
            updateData.fechaNacimiento = params.fechaNacimiento.toString().trim();
        }
        if (params.cultura_habilitada !== undefined) {
            const hab = (params.cultura_habilitada === true || params.cultura_habilitada === 'true');
            updateData.cultura_habilitada = hab;
            updateData.cultura_activa = hab;
        }

        // Contraseña (asignar, cambiar o restablecer con ''): solo la guarda el servidor (hoja privada CREDENCIALES)
        if (params.passwordHash !== undefined || params.pin !== undefined) {
            const nuevoPin = params.passwordHash !== undefined ? params.passwordHash : params.pin;
            const valor = nuevoPin !== null ? nuevoPin.toString().trim() : '';
            if (params.oldPasswordHash || params.oldPin) {
                const srv = await this._credServidor({ accion: 'credCambiar', empleadoId: empDoc.id, pinActual: params.oldPasswordHash || params.oldPin, pinNuevo: valor });
                if (!srv) return { error: "No se pudo conectar con el servidor. Inténtalo de nuevo en un momento." };
                if (!srv.ok) return { error: srv.error || "No se pudo cambiar la contraseña." };
            } else {
                const srv = await this._credAdmin({ empleadoId: empDoc.id, pinNuevo: valor });
                if (srv.error) return { error: srv.error };
            }
        }

        // Manejo de Device Token / Dispositivo (permite desvincular o limpiar)
        // (el token del teléfono ya no se copia a la ficha; el enlace del rol de pagos va a empleados_privado)
        if (params.id_dispositivo !== undefined) {
            updateData.id_dispositivo = params.id_dispositivo !== null ? params.id_dispositivo.toString().trim() : '';
        }

        const sepPerfil = _EP.separar(updateData);
        if (Object.keys(sepPerfil.privado).length) await _EP.guardar(empDoc.id, sepPerfil.privado);
        const fichaPerfil = _EP.paraFicha(updateData);
        if (Object.keys(fichaPerfil).length > 0) {
            await empRef.update(fichaPerfil);
        }

        // Si se resetea la contraseña o el token de dispositivo, limpiar también la colección 'dispositivos' para este empleado
        if ((params.passwordHash !== undefined && params.passwordHash === '') ||
            (params.pin !== undefined && params.pin === '') ||
            (params.deviceToken !== undefined && params.deviceToken === '')) {
            try {
                const idEmpBuscado = empData.id ? empData.id.toString() : empleadoId;
                const snapDispositivos = await db.collection('dispositivos')
                    .where('id_empleado', '==', idEmpBuscado)
                    .get();
                if (!snapDispositivos.empty) {
                    const batch = db.batch();
                    snapDispositivos.forEach(d => batch.delete(d.ref));
                    await batch.commit();
                }
            } catch (errDisp) {
                console.warn("Aviso al limpiar colección dispositivos:", errDisp);
            }
        }

        // Copia en la hoja EMPLEADOS (ahí llega el código de «¿Olvidaste tu contraseña?»): por POST y con la sesión de
        // Firebase de quien guarda. Contraseña y dispositivo no van: los maneja el servidor.
        try {
            const paraHoja = {};
            ['nombre', 'foto_url', 'telefono', 'fechaNacimiento'].forEach(k => { if (params[k] !== undefined && params[k] !== null) paraHoja[k] = params[k]; });
            if (Object.keys(paraHoja).length) this._perfilAHoja(empDoc.id, paraHoja);
        } catch (e) { console.warn('Perfil en la hoja:', e); }

        return { ok: true, mensaje: "Perfil actualizado exitosamente en Firebase" };
    },

    // ==========================================
    // 2. ESTADO Y REGISTROS
    // ==========================================
    async obtenerEstado(params) {
        const { id: empleadoId, doc: empDoc } = await this._fichaVigente(params.id?.toString());
        if (!empleadoId) return { error: "ID no proporcionado" };

        if (!empDoc.exists) return { error: "Empleado no encontrado" };
        const empData = empDoc.data();

        // Registros y datos privados se piden a la vez (antes eran dos esperas seguidas).
        // Filtramos "hoy" en JS para evitar problemas de formato (YYYY-MM-DD vs DD/MM/YYYY)
        const [regQuery, priv] = await Promise.all([
            db.collection('registros').where('empleadoId', '==', empleadoId).get(),
            _EP.propio(empDoc.id)   // vacío si aún no hay sesión de Firebase
        ]);

        const hoy = new Date();
        const mes = (hoy.getMonth() + 1).toString().padStart(2, '0');
        const dia = hoy.getDate().toString().padStart(2, '0');
        const hoyStr = `${hoy.getFullYear()}-${mes}-${dia}`;

        // Formato alternativo que a veces viene de Excel
        const hoyStrAlt = `${dia}/${mes}/${hoy.getFullYear()}`;

        let tieneEntrada = false;
        let tieneSalida = false;
        let horaEntrada = null;
        let horaSalida = null;
        let ultimoAlmuerzo = null;

        regQuery.docs.forEach(doc => {
            const data = this._processDoc(doc.id, doc.data());
            if (!data) return;

            // Detección robusta de "hoy"
            let esHoy = false;

            // Normalizar fecha si viene como string ISO (ej: 2026-05-04T05:00:00.000Z)
            let fechaLimpia = data.fecha || "";
            if (/^\d{4}-\d{2}-\d{2}T/.test(fechaLimpia)) {
                fechaLimpia = fechaLimpia.split('T')[0];
            }

            if (fechaLimpia === hoyStr || fechaLimpia === hoyStrAlt) {
                esHoy = true;
            } else if (data.timestamp) {
                const fTimestamp = data.timestamp.toDate ? data.timestamp.toDate() : new Date(data.timestamp);
                if (fTimestamp.toDateString() === hoy.toDateString()) {
                    esHoy = true;
                }
            }

            if (esHoy) {
                if (data.tipo === 'ENTRADA') {
                    tieneEntrada = true;
                    horaEntrada = this._limpiarHora(data.hora);
                    ultimoAlmuerzo = data.almuerzo;
                }
                if (data.tipo === 'SALIDA') {
                    tieneSalida = true;
                    horaSalida = this._limpiarHora(data.hora);
                }
            }
            console.log(`- Registro ${data.tipo} (${fechaLimpia}): ${esHoy ? 'ES HOY ✅' : 'No es hoy ❌'}`);
        });

        const fotoFinal = this._normalizarUrlFoto(empData.foto_url || empData.fotoUrl || empData.foto || "");

        return {
            id: empDoc.id,
            nombre: empData.nombre,
            area: empData.area,
            foto_url: fotoFinal,
            cargo: empData.cargo,
            telefono: empData.telefono || empData.celular || "",
            fechaNacimiento: empData.fechaNacimiento,
            baseLat: priv.baseLat !== undefined ? priv.baseLat : empData.baseLat,
            baseLng: priv.baseLng !== undefined ? priv.baseLng : empData.baseLng,
            campoAutorizado: window.FirebaseBackend._campoVigente(empData),
            visitaComercial: window.FirebaseBackend._visitaComercial(empData),
            campoDesde: empData.campo_desde || '',
            campoHasta: empData.campo_hasta || '',
            tipoPersonal: empData.tipo_personal || '',
                extrasAuto: window.extrasAutoFicha(empData) ? 'SI' : 'NO',
            horario_especial: empData.horario_especial || '',   // excepción de horario (ReglasJornada.horarioDe)
            campoSolicitud: empData.campo_solicitud || null,
            teletrabajoHabilitado: window.FirebaseBackend._teletrabajoHabilitado(empData),
            teletrabajoAviso: window.FirebaseBackend._teletrabajoAvisoAceptado(empData),
            authExtras: empData.authExtras || 'NO',
            // Mismo criterio que el inicio de sesión: SI, SUPERVISOR y SUPERVISOR ADMIN ven el acceso al panel
            esSupervisor: ['SI', 'SUPERVISOR', 'SUPERVISOR ADMIN', 'SUPERVISOR_ADMIN', 'ADMIN_SUPERVISOR', 'ADMIN'].includes(String(empData.supervisor || empData.rol || '').trim().toUpperCase())
                || empData.esSupervisor === true || empData.cargo?.toUpperCase().includes("SUPERVISOR"),
            tieneEntrada: tieneEntrada,
            tieneSalida: tieneSalida,
            horaEntrada: horaEntrada,
            horaSalida: horaSalida,
            almuerzo: ultimoAlmuerzo,
            pagos_url: priv.id_dispositivo || empData.id_dispositivo || "",
            cultura_habilitada: empData.cultura_habilitada !== false && empData.cultura_activa !== false,
            cultura_activa: empData.cultura_habilitada !== false && empData.cultura_activa !== false,
            error: null
        };
    },

    async obtenerRegistros(params) {
        const empleadoId = params.empleadoId?.toString();

        // Limitar a últimos 30 días para rendimiento
        const hace30dias = new Date();
        hace30dias.setDate(hace30dias.getDate() - 30);

        const querySnap = await db.collection('registros')
            .where('empleadoId', '==', empleadoId)
            // Sin orderBy para evitar exigir Índices Compuestos en Firebase
            .get();

        let registros = [];
        querySnap.forEach(doc => {
            const data = this._processDoc(doc.id, doc.data());
            if (!data) return;
            let tsVal = null;
            if (data.timestamp) {
                if (typeof data.timestamp.toDate === 'function') {
                    tsVal = data.timestamp.toDate().toISOString();
                } else if (data.timestamp instanceof Date) {
                    tsVal = data.timestamp.toISOString();
                } else {
                    const parsedD = new Date(data.timestamp);
                    tsVal = !isNaN(parsedD.getTime()) ? parsedD.toISOString() : String(data.timestamp);
                }
            }
            const rObj = {
                fecha: this._normFecha(data.fecha),
                tipo: (data.tipo || '').toUpperCase(),
                hora: this._limpiarHora(data.hora),
                almuerzo: data.almuerzo || '',
                dispositivo: data.dispositivo || '',
                timestamp: tsVal,
                dia: data.dia || '',
                modo: data.modo || 'OFICINA',
                horasExtra: data.horasExtra || 'NO',
                autoriza: data.autoriza || '',
                razon_salida_temprana: data.razon_salida_temprana || '',
                quien_justifica: data.quien_justifica || '',
                razon_entrada_tardia: data.razon_entrada_tardia || '',
                quien_justifica_entrada: data.quien_justifica_entrada || '',
                tipo_salida: data.tipo_salida || '',
                razon_permiso: data.razon_permiso || '', cliente_visita: data.cliente_visita || '',
                estado: data.estado || '',
                estado_timestamp: data.estado_timestamp ? (data.estado_timestamp.toDate ? data.estado_timestamp.toDate().getTime() : new Date(data.estado_timestamp).getTime()) : null,
                permiso_personal_mins: data.permiso_personal_mins || 0,
                permiso_medico_mins: data.permiso_medico_mins || 0,
                tiempo_justificado_mins: data.tiempo_justificado_mins || 0
            };
            if (rObj.timestamp) {
                this._extraerFechaHoraDesdeTimestamp(rObj);
            }
            registros.push(rObj);
        });

        // --- INICIO: Integración de Registros Archivados ---
        if (params.incluirArchivados !== false) {
            const CACHE_ARCHIVADOS_KEY = `tcontrol_archivados_cache_${empleadoId}_v2`;
            let archivadosData = { registros: [], lastSync: null };
            try {
                const storedArch = localStorage.getItem(CACHE_ARCHIVADOS_KEY);
                if (storedArch) archivadosData = JSON.parse(storedArch);
            } catch (e) { console.warn("Error leyendo caché archivados:", e); }

            // Cache por 30 minutos (antes era 12 horas) para evitar falsas faltas tras archivar
            const horasArchivados = archivadosData.lastSync ? (new Date() - new Date(archivadosData.lastSync)) / (1000 * 60 * 60) : 999;
            let _huboCambio = false;
            const _fetchArchivados = async () => {
                try {
                    const resJson = await this._obtenerRegistrosArchivados({ empleadoId }, 2, 20000);
                    if (resJson.ok && resJson.registros) {
                        _huboCambio = resJson.registros.length !== (archivadosData.registros || []).length;
                        archivadosData.registros = resJson.registros;
                        archivadosData.lastSync = new Date().toISOString();
                        try {
                            localStorage.setItem(CACHE_ARCHIVADOS_KEY, JSON.stringify(archivadosData));
                            console.log("✅ Registros archivados de Sheets actualizados para el empleado.");
                        } catch (e) { }
                        return true;
                    }
                } catch (e) { console.warn("Error consultando archivados:", e); }
                return false;
            };

            const tieneSincronizacionPrevia = Boolean(archivadosData.lastSync);
            const avisarCambio = ok => { if (ok && _huboCambio) { try { window.dispatchEvent(new CustomEvent('tcontrol:archivados', { detail: { empleadoId } })); } catch (e) { } } };
            // La caché no sirve si es anterior al último archivado automático (04:00 de Ecuador): ese día pasó de
            // Firestore al histórico y la caché vieja no lo tiene, así que todos aparecían con falta hasta recargar.
            // También se descarta la que se guardó antes de corregir el desfase entre el archivado y Postgres.
            const cacheAnteriorAlArchivado = (() => {
                if (!tieneSincronizacionPrevia) return false;
                const ahora = Date.now();
                const ec = new Date(ahora - 5 * 3600 * 1000);
                let corte = Date.UTC(ec.getUTCFullYear(), ec.getUTCMonth(), ec.getUTCDate(), 9, 30); // 04:30 Ecuador
                if (corte > ahora) corte -= 86400000;
                const t = new Date(archivadosData.lastSync).getTime();
                return !(t >= corte) || t < Date.parse('2026-12-10T15:00:00Z');
            })();
            if (params.force || !tieneSincronizacionPrevia || cacheAnteriorAlArchivado) {
                if (params.asyncSync && tieneSincronizacionPrevia && !cacheAnteriorAlArchivado) {
                    _fetchArchivados().then(avisarCambio);
                } else {
                    console.log(`📥 Sincronizando registros archivados de Sheets para empleado ${empleadoId}...`);
                    // Si no se pudo leer el historial, las faltas calculadas con la caché no son fiables
                    window._historialArchivadoIncompleto = !(await _fetchArchivados());
                }
            } else if (horasArchivados > 4) {
                // Sincronización en segundo plano sin congelar la interfaz
                _fetchArchivados().then(avisarCambio);
            }

            // Filtrar archivados del empleado actual y mapearlos al formato esperado
            const empIdStr = String(empleadoId).trim();
            const archivadosDelEmpleado = archivadosData.registros.filter(r => {
                const rId = String(r.empleadoId || r.id_empleado || r.id || '').trim();
                return rId === empIdStr || (Number(rId) && Number(empIdStr) && Number(rId) === Number(empIdStr));
            }).map(data => {
                const aObj = {
                    fecha: this._normFecha(data.fecha),
                    tipo: (data.tipo || '').toUpperCase(),
                    hora: this._limpiarHora(data.hora),
                    almuerzo: data.almuerzo || '',
                    dispositivo: data.dispositivo || '',
                    timestamp: data.timestamp || null,
                    dia: data.dia || '',
                    modo: data.modo || 'OFICINA',
                    horasExtra: data.horasExtra || 'NO',
                    autoriza: data.autoriza || '',
                    razon_salida_temprana: data.razonSalidaTemprana || data.razon_salida_temprana || '',
                    quien_justifica: data.quienJustifica || data.quien_justifica || '',
                    razon_entrada_tardia: data.razonEntradaTardia || data.razon_entrada_tardia || '',
                    quien_justifica_entrada: data.quienJustificaEntrada || data.quien_justifica_entrada || '',
                    tipo_salida: data.tipoSalida || data.tipo_salida || '',
                    razon_permiso: data.razonPermiso || data.razon_permiso || '', cliente_visita: data.cliente_visita || '',
                    permiso_personal_mins: data.permiso_personal_mins || 0,
                    permiso_medico_mins: data.permiso_medico_mins || 0,
                    tiempo_justificado_mins: data.tiempo_justificado_mins || 0
                };
                if (aObj.timestamp) {
                    this._extraerFechaHoraDesdeTimestamp(aObj);
                }
                return aObj;
            });

            // Evitar duplicar registros entre Firebase y Google Sheets
            const existingKeys = new Set();
            registros.forEach(r => {
                const hNorm = (r.hora || '').slice(0, 5);
                existingKeys.add(`${r.fecha}|${(r.tipo || '').toUpperCase()}|${hNorm}`);
                existingKeys.add(`${r.fecha}|${(r.tipo || '').toUpperCase()}`);
            });

            const archivadosUnicos = [];
            archivadosDelEmpleado.forEach(arch => {
                const hNorm = (arch.hora || '').slice(0, 5);
                const kExact = `${arch.fecha}|${(arch.tipo || '').toUpperCase()}|${hNorm}`;
                const kTipo = `${arch.fecha}|${(arch.tipo || '').toUpperCase()}`;

                if (existingKeys.has(kExact) || existingKeys.has(kTipo)) {
                    // Enriquecer el registro de Firebase si venían datos de Sheets
                    const fbReg = registros.find(r => r.fecha === arch.fecha && (r.tipo || '').toUpperCase() === (arch.tipo || '').toUpperCase());
                    if (fbReg) {
                        if (arch.permiso_personal_mins) fbReg.permiso_personal_mins = arch.permiso_personal_mins;
                        if (arch.permiso_medico_mins) fbReg.permiso_medico_mins = arch.permiso_medico_mins;
                        if (arch.tiempo_justificado_mins) fbReg.tiempo_justificado_mins = arch.tiempo_justificado_mins;
                        if (arch.razon_permiso) fbReg.razon_permiso = arch.razon_permiso;
                        if (arch.razon_salida_temprana && !fbReg.razon_salida_temprana) fbReg.razon_salida_temprana = arch.razon_salida_temprana;
                        if (arch.razon_entrada_tardia && !fbReg.razon_entrada_tardia) fbReg.razon_entrada_tardia = arch.razon_entrada_tardia;
                    }
                    return; // No duplicar
                }
                archivadosUnicos.push(arch);
            });

            registros = registros.concat(archivadosUnicos);
        }
        // --- FIN: Integración de Registros Archivados ---

        // Ordenar en cliente (de más reciente a más antiguo)
        // Usar timestamp si existe, sino fecha y hora combinados
        registros.sort((a, b) => {
            const timeA = a.timestamp ? new Date(a.timestamp).getTime() : new Date(a.fecha + 'T' + (a.hora || '00:00:00')).getTime();
            const timeB = b.timestamp ? new Date(b.timestamp).getTime() : new Date(b.fecha + 'T' + (b.hora || '00:00:00')).getTime();
            return timeB - timeA;
        });

        // Retornar hasta 1000 para asegurar que cubrimos el rango de faltas
        return registros.slice(0, 1000);
    },

    async guardarRegistro(params) {
        let data = params;
        if (params.datos && typeof params.datos === 'string') {
            try { data = JSON.parse(params.datos); } catch (e) { }
        }

        const empleadoId = (data.id || data.empleadoId)?.toString();
        if (!empleadoId) return { error: "ID de empleado faltante" };
        let empDoc = await db.collection('empleados').doc(empleadoId).get();
        if (!empDoc.exists) {
            const snap = await empleadoPorCampoId(empleadoId);
            if (!snap.empty) empDoc = snap.docs[0];
            else {
                const num = Number(empleadoId);
                if (!isNaN(num)) {
                    const snapNum = await empleadoPorCampoId(num);
                    if (!snapNum.empty) empDoc = snapNum.docs[0];
                }
            }
        }
        if (!empDoc || !empDoc.exists) return { error: "Empleado no encontrado" };
        const infoEmpleado = empDoc.data();
        if (infoEmpleado.migrado_a && infoEmpleado.activo !== 'SI') {
            return { error: `Tu ID cambió al ${infoEmpleado.migrado_a}. Cierra y vuelve a abrir la app para marcar.`, migradoA: String(infoEmpleado.migrado_a) };
        }
        if (infoEmpleado.activo && infoEmpleado.activo !== 'SI') return { error: "Empleado inactivo" };

        // Desde la app del colaborador, el modo CAMPO solo lo usan los autorizados por el supervisor
        const campoAutorizado = window.FirebaseBackend._campoVigente(infoEmpleado);
        const pideCampo = String(data.modo || '').toUpperCase() === 'CAMPO' || String(data.tipo || '').toUpperCase() === 'TRABAJO_DE_CAMPO';
        if (data.origen_app === 'COLABORADOR' && pideCampo && !campoAutorizado) {
            return { error: "No tienes un permiso de campo vigente. Se activa al asignarte a un proyecto de campo; consulta con Talento Humano." };
        }
        // Visita comercial: la ENTRADA en campo debe indicar el cliente que visita
        if (data.origen_app === 'COLABORADOR' && campoAutorizado && this._visitaComercial(infoEmpleado) && String(data.modo || '').toUpperCase() === 'CAMPO'
            && String(data.tipo || '').toUpperCase() === 'ENTRADA' && String(data.cliente_visita || '').trim().length < 3) {
            return { error: 'Indica el cliente que visitas para registrar tu entrada.' };
        }
        // TELETRABAJO: personal administrativo habilitado que aceptó el aviso de datos (LOPDP).
        // La ubicación se guarda redondeada (~100 m): basta para saber que no estaba en la empresa.
        if (String(data.modo || '').toUpperCase() === 'TELETRABAJO') {
            if (data.origen_app === 'COLABORADOR') {
                if (!window.FirebaseBackend._teletrabajoHabilitado(infoEmpleado)) return { error: "No estás habilitado para registrar en teletrabajo. Consulta con tu supervisor." };
                if (!window.FirebaseBackend._teletrabajoAvisoAceptado(infoEmpleado)) return { error: "Antes de registrar en teletrabajo debes aceptar el aviso de protección de datos." };
            }
            data.lat = window.FirebaseBackend._coordTeletrabajo(data.lat);
            data.lng = window.FirebaseBackend._coordTeletrabajo(data.lng);
        }

        // Fechas
        let ahora = new Date();
        let fechaRegistro = ahora;

        const esMarcacionOrdinaria = (tipo) => {
            const t = String(tipo || '').toUpperCase().trim();
            if (t === 'TRABAJO_DE_CAMPO' || t === 'SALIDA_A_CAMPO') return false;
            return ['ENTRADA', 'SALIDA', 'ESTADO', 'SOLO_ALMUERZO', 'ENTRADA_CAMPO', 'SALIDA_CAMPO', 'RETORNO_CAMPO'].includes(t);
        };
        const esAusenciaTipo = (tipo) => !esMarcacionOrdinaria(tipo);

        const reqFecha = data.fecha_falta || data.fecha || null;
        if (reqFecha) {
            const partes = reqFecha.toString().trim().split('-');
            if (partes.length === 3) {
                const anio = parseInt(partes[0]);
                const mes = parseInt(partes[1]) - 1;
                const dia = parseInt(partes[2]);
                if (!isNaN(anio) && !isNaN(mes) && !isNaN(dia)) {
                    fechaRegistro = new Date(anio, mes, dia, 12, 0, 0);
                }
            }
        }

        const mes = (fechaRegistro.getMonth() + 1).toString().padStart(2, '0');
        const dia = fechaRegistro.getDate().toString().padStart(2, '0');
        const fechaStr = `${fechaRegistro.getFullYear()}-${mes}-${dia}`;

        const h = ahora.getHours().toString().padStart(2, '0');
        const m = ahora.getMinutes().toString().padStart(2, '0');
        const s = ahora.getSeconds().toString().padStart(2, '0');

        const hoyStrLocal = this._hoyStr();
        const esFechaPasada = (fechaStr < hoyStrLocal);

        // =========================================================================
        // VERIFICAR EN REGISTROS ANTES DE GUARDAR EN FIREBASE:
        // Si es una ausencia (VACACIONES, CAMPO, PERMISO, etc.) en fecha pasada o archivada,
        // NUNCA guardar como documento nuevo en Firestore, porque al archivar duplicaría
        // la fila en la hoja REGISTROS. Se debe actualizar directamente en Google Sheets.
        // =========================================================================
        if (esAusenciaTipo(data.tipo) && (esFechaPasada || String(data.docId || '').startsWith('arch_'))) {
            console.log(`ℹ️ [guardarRegistro] Ausencia en fecha pasada o archivada (${fechaStr}). Actualizando directamente en REGISTROS sin crear duplicado en Firestore.`);
            
            // 1. Un día con marcaciones reales no se convierte en ausencia: antes se borraban sus marcaciones
            //    (noviembre de 2026: la app no las vio y la persona «justificó» días que sí trabajó).
            const ver = await this._marcacionesDelDia(empleadoId, fechaStr);
            if (ver.noVerificado) return { error: `No se pudo comprobar si hay marcaciones el ${fechaStr}. Intenta más tarde con mejor conexión.`, noVerificado: true };
            if (ver.marcaciones.length > 0) {
                return { error: `El ${fechaStr} tiene marcaciones registradas (${ver.marcaciones.join(', ')}): no se registra como ausencia.`, tieneMarcaciones: true, fecha: fechaStr };
            }

            // 2. Actualizar directamente en Google Sheets REGISTROS
            const modoAus = data.modo || "OFICINA";
            const razonAus = data.razon_ausencia || data.observacion || data.razon_justificac || data.razon_permiso || data.tipo;
            const sheetsRes = await this.actualizarRegistroGeneral({
                empleadoId: empleadoId,
                tipo: data.tipo,
                fecha: fechaStr,
                campo: 'justificado',
                valor: 'SI',
                razon_justificac: razonAus,
                razon_ausencia: razonAus,
                quien_justifica: data.quien_justifica || 'Supervisor',
                modo: modoAus,
                protegerMarcaciones: 'SI'
            });

            // 3. Guardada la ausencia, quitar de Firestore solo los documentos de ausencia huérfanos de ese día
            //    (se archivarían otra vez). Las marcaciones nunca se borran aquí.
            if (sheetsRes && sheetsRes.ok) {
                for (const idDoc of ver.docsAusencia) {
                    try { await db.collection('registros').doc(idDoc).delete(); }
                    catch (eClean) { console.warn('Ausencia huérfana no quitada:', idDoc, eClean.message || eClean); }
                }
            }

            return sheetsRes || { ok: true, msg: `${data.tipo} actualizado con éxito en REGISTROS` };
        }

        let horaStr = "00:00:00";
        if (data.hora && String(data.hora).trim() !== "") {
            horaStr = String(data.hora).trim();
        } else if (!esAusenciaTipo(data.tipo)) {
            horaStr = `${h}:${m}:${s}`;
        }

        // La jornada en campo (p. ej. "Campo" desde Control Diario) es modo CAMPO aunque no se indique
        const modo = data.modo || (String(data.tipo || '').toUpperCase() === 'TRABAJO_DE_CAMPO' ? "CAMPO" : "OFICINA");
        let horasExtra = modo === "CAMPO" ? "SI" : "NO";
        let autoriza = data.autoriza || (modo === "CAMPO" ? "SISTEMA (CAMPO)" : "");

        // Autorización automática de extras (>45 min después de la salida): solo si la ficha tiene extras_auto = SI
        // (por defecto TALLER y BODEGA). El resto necesita que un supervisor las autorice.
        const esTaller = window.extrasAutoFicha(infoEmpleado);
        if (data.tipo === 'SALIDA' && esTaller) {
            const hPartes = String(horaStr).trim().split(':');
            if (hPartes.length >= 2) {
                const minsSalida = parseInt(hPartes[0], 10) * 60 + parseInt(hPartes[1], 10);
                const dayOfWeek = fechaRegistro.getDay(); // 0: Dom, 6: Sab
                let refSalida = (dayOfWeek === 0 || dayOfWeek === 6) ? 915 : 975; // L-V 16:15; sábado y domingo 15:15
                if (refSalida === 975 && window.ReglasJornada && window.ReglasJornada.horarioDe) {   // horario especial de la ficha
                    const iso = `${fechaRegistro.getFullYear()}-${String(fechaRegistro.getMonth() + 1).padStart(2, '0')}-${String(fechaRegistro.getDate()).padStart(2, '0')}`;
                    refSalida = window.ReglasJornada.horarioDe(infoEmpleado, iso).salida;
                }
                if (minsSalida - refSalida > 45) {
                    horasExtra = "SI";
                    if (!autoriza) autoriza = "SISTEMA (>45 MIN)";
                }
            }
        }

        // Lógica de Estado de Emergencia dentro de ENTRADA
        if (data.tipo === 'ESTADO') {
            const hoyActualStr = `${ahora.getFullYear()}-${(ahora.getMonth() + 1).toString().padStart(2, '0')}-${ahora.getDate().toString().padStart(2, '0')}`;
            const entradaSnap = await db.collection('registros')
                .where('empleadoId', '==', empleadoId)
                .where('tipo', '==', 'ENTRADA')
                .get();

            let entradaDocId = null;
            entradaSnap.forEach(doc => {
                const docData = this._processDoc(doc.id, doc.data());
                if (docData && docData.fecha === hoyActualStr) {
                    entradaDocId = doc.id;
                }
            });

            if (entradaDocId) {
                await db.collection('registros').doc(entradaDocId).update({
                    estado: data.razon_ausencia || "A salvo",
                    estado_timestamp: firebase.firestore.FieldValue.serverTimestamp()
                });
                return { ok: true, msg: "Estado de emergencia guardado en la Entrada de hoy" };
            } else {
                return { error: "Debes haber registrado tu ENTRADA de hoy para poder reportar tu estado de emergencia" };
            }
        }

        // Evitar duplicados (excepto ausencias/ESTADO/MANUAL)
        if (esMarcacionOrdinaria(data.tipo) && data.tipo !== 'ESTADO' && data.dispositivo !== 'MANUAL' && data.dispositivo !== 'MANUAL_SUPERVISOR' && !data.esManual) {
            const hoyActualStr = `${ahora.getFullYear()}-${(ahora.getMonth() + 1).toString().padStart(2, '0')}-${ahora.getDate().toString().padStart(2, '0')}`;
            const dupQuery = await db.collection('registros')
                .where('empleadoId', '==', empleadoId)
                // Sin orderBy ni fecha en query para evitar requerir índice compuesto en Firebase
                .get();

            if (!dupQuery.empty) {
                // Procesar y ordenar localmente
                let docs = dupQuery.docs.map(d => this._processDoc(d.id, d.data())).filter(Boolean);
                docs = docs.filter(d => d.fecha === hoyActualStr);

                docs.sort((a, b) => {
                    let ta = a.timestamp ? (a.timestamp.toDate ? a.timestamp.toDate().getTime() : new Date(a.timestamp).getTime()) : 0;
                    let tb = b.timestamp ? (b.timestamp.toDate ? b.timestamp.toDate().getTime() : new Date(b.timestamp).getTime()) : 0;
                    return tb - ta; // Descendente
                });

                if (docs.length > 0 && docs[0].tipo === data.tipo) {
                    return { error: `Ya registraste tu ${data.tipo} recientemente hoy` };
                }
            }
        }

        let almuerzo = data.almuerzo || "";
        if (data.tipo === 'SALIDA') {
            const hPartes = horaStr.split(':');
            const minDelDia = parseInt(hPartes[0]) * 60 + parseInt(hPartes[1]);
            if (minDelDia < 570) { // Antes de las 09:30 a.m.
                almuerzo = "NO";
            }
        }

        const idLimpio = horaStr.replace(/:/g, '');
        const idDocumento = `${empleadoId}_${data.tipo}_${fechaStr}_${idLimpio}`;

        let tsObj = firebase.firestore.FieldValue.serverTimestamp();
        if (data.hora && String(data.hora).trim() !== "") {
            try {
                const parsedDate = new Date(`${fechaStr}T${horaStr}`);
                if (!isNaN(parsedDate.getTime())) {
                    tsObj = firebase.firestore.Timestamp.fromDate(parsedDate);
                }
            } catch (e) { }
        } else if (esAusenciaTipo(data.tipo)) {
            tsObj = firebase.firestore.Timestamp.fromDate(fechaRegistro);
        }

        // Guardar en Firestore
        const nuevoRegistro = {
            empleadoId: empleadoId,
            nombre: infoEmpleado.nombre,
            fecha: fechaStr,
            hora: horaStr,
            tipo: data.tipo,
            almuerzo: almuerzo,
            lat: parseFloat(data.lat) || null,
            lng: parseFloat(data.lng) || null,
            dispositivo: data.dispositivo || "",
            timestamp: tsObj,
            modo: modo,
            horasExtra: horasExtra,
            autoriza: autoriza
        };

        if (esAusenciaTipo(data.tipo)) {
            nuevoRegistro.razon_ausencia = data.razon_ausencia || data.observacion || "";
            nuevoRegistro.razon_justificac = data.razon_justificac || data.razon_ausencia || data.observacion || "";
            nuevoRegistro.justificado = data.justificado || 'SI';
        } else if (data.razon_ausencia) {
            nuevoRegistro.observaciones = data.razon_ausencia;
            nuevoRegistro.razon_ausencia = data.razon_ausencia;
        }

        // Precisión del GPS y distancia a la empresa al registrar desde la app (auditoría de "fuera de área")
        if (data.precision_gps !== undefined && data.precision_gps !== null && data.precision_gps !== '' && !isNaN(Number(data.precision_gps))) nuevoRegistro.precision_gps = Math.round(Number(data.precision_gps));
        if (data.distancia_m !== undefined && data.distancia_m !== null && data.distancia_m !== '' && !isNaN(Number(data.distancia_m))) nuevoRegistro.distancia_m = Math.round(Number(data.distancia_m));
        // Visita comercial: cliente que visita al registrar la entrada
        if (data.cliente_visita) nuevoRegistro.cliente_visita = String(data.cliente_visita).replace(/\s+/g, ' ').trim().slice(0, 80);
        if (data.justificado) nuevoRegistro.justificado = data.justificado;
        if (data.quien_justifica) nuevoRegistro.quien_justifica = data.quien_justifica;
        if (data.observacion) nuevoRegistro.observacion = data.observacion;
        if (data.observaciones) nuevoRegistro.observaciones = data.observaciones;

        // Guardar en Firestore siempre (disponibilidad inmediata en cliente)
        await db.collection('registros').doc(idDocumento).set(nuevoRegistro, { merge: true });

        // SI YA EXISTE UN REGISTRO DE AUSENCIA PREVIO PARA ESTA FECHA Y EMPLEADO, BORRAR EL ANTERIOR DOCUMENTO PARA EVITAR DUPLICIDAD
        if (esAusenciaTipo(data.tipo)) {
            try {
                const snapAusencias = await db.collection('registros')
                    .where('empleadoId', '==', empleadoId)
                    .get();

                let docsABorrar = [];
                snapAusencias.forEach(doc => {
                    const docData = doc.data();
                    const processedData = this._processDoc(doc.id, docData);
                    if (processedData && processedData.fecha === fechaStr && esAusenciaTipo(processedData.tipo || '')) {
                        if (doc.id !== idDocumento) {
                            docsABorrar.push(doc.id);
                        }
                    }
                });

                for (const dId of docsABorrar) {
                    await db.collection('registros').doc(dId).delete();
                }
            } catch (err) {
                console.warn("⚠️ Error al limpiar ausencia previa en Firestore:", err);
            }
        }

        // (Antes aquí se volvía a escribir el mismo documento sin merge: era una segunda escritura redundante que además
        // reescribía 'timestamp'; se quitó para que las reglas de Firestore puedan limitar qué campos cambia la propia persona.)

        // Un solo camino a Google Sheets: este documento llega a REGISTROS (o VACACIONES) cuando el
        // supervisor archiva desde el panel (archivarRegistros, que evita duplicados). Antes se escribía
        // además una fila inmediata en REGISTROS: las vacaciones quedaban en dos hojas y, si la ausencia
        // se borraba el mismo día, la fila de la hoja quedaba huérfana.

        // id del documento: base del comprobante que ve el colaborador (comprobanteMarcacion)
        return { ok: true, msg: `${data.tipo} registrado con éxito (${modo})`, id: idDocumento, fecha: fechaStr, hora: horaStr };
    },

    // ---------------------------------------------------------------- permiso de campo
    // empleados/{id}: campo_autorizado + campo_desde/campo_hasta (período aprobado) y
    // campo_solicitud {desde, hasta, motivo, estado PENDIENTE|APROBADA|RECHAZADA, ...}.
    // Fuera del período el colaborador debe volver a solicitar.
    _campoVigente(e) {
        if (!e) return false;
        if (this._visitaComercial(e)) return true;   // visita comercial: vale siempre, sin fechas
        const aut = e.campo_autorizado === true || String(e.campo_autorizado || '').toUpperCase() === 'SI';
        const desde = String(e.campo_desde || ''), hasta = String(e.campo_hasta || '');
        if (!aut || !desde || !hasta) return false;
        const hoy = this._hoyStr();
        return desde <= hoy && hoy <= hasta;
    },

    // Visita comercial: perfiles de ingeniería comercial que visitan clientes fuera de la empresa. Un
    // supervisor admin o TTHH los agrega a la lista (empleados.visita_comercial = true); registran en
    // modo CAMPO sin permiso ni fechas. Se muestra como «Visita comercial». El personal externo no aplica.
    _visitaComercial(e) {
        return Boolean(e) && e.visita_comercial === true && String(e.tipo_personal || '').toUpperCase() !== 'EXTERNO';
    },

    async asignarVisitaComercial(params) {
        const id = String(params.empleadoId || '').trim();
        if (!id) return { error: 'ID faltante' };
        const ref = db.collection('empleados').doc(id);
        const snap = await ref.get();
        if (!snap.exists) return { error: 'Empleado no encontrado' };
        const emp = snap.data();
        if (String(emp.tipo_personal || '').toUpperCase() === 'EXTERNO') return { error: 'El personal externo no usa visita comercial' };
        await ref.set({
            id: String(emp.id != null ? emp.id : id),
            visita_comercial: params.habilitado !== false,
            visita_comercial_actualizado: { por: String(params.supervisor || 'Supervisor'), en: new Date().toISOString() }
        }, { merge: true });
        return { ok: true };
    },

    _diasCampo(desde, hasta) {
        return Math.round((new Date(hasta + 'T12:00:00') - new Date(desde + 'T12:00:00')) / 86400000) + 1;
    },

    _validarPeriodoCampo(desde, hasta, permitirPasado = false) {
        const re = /^\d{4}-\d{2}-\d{2}$/;
        if (!re.test(desde || '') || !re.test(hasta || '')) return 'Selecciona la fecha de inicio y la de fin';
        if (hasta < desde) return 'La fecha final no puede ser anterior a la inicial';
        if (!permitirPasado && hasta < this._hoyStr()) return 'El período ya terminó';
        if (this._diasCampo(desde, hasta) > 62) return 'El período no puede superar 2 meses';
        return '';
    },

    // Resultado de los avisos de una solicitud (queda en la ficha para saber si el colaborador fue avisado)
    async registrarAvisoCampo(empleadoId, avisos) {
        await db.collection('empleados').doc(String(empleadoId)).set({ campo_solicitud: avisos }, { merge: true });
    },

    // Supervisores administradores que reciben las solicitudes de campo (ID 1058 y rol con ADMIN)
    async supAdminsCampo() {
        const lista = [];
        const snap = await db.collection('empleados').get();
        snap.forEach(doc => {
            const d = doc.data() || {};
            const id = String(d.id || doc.id).trim();
            const rol = String(d.supervisor || d.rol || '').trim().toUpperCase();
            if (String(d.activo || 'SI').toUpperCase() === 'NO') return;
            if (id === '1058' || rol.includes('ADMIN')) lista.push({ id, nombre: d.nombre || 'Sup. Admin', telefono: d.telefono || '' });
        });
        return lista;
    },

    // Aviso en la campana (colección notificaciones, la lee JS/notificaciones.js); con clave no se repite
    async crearAvisoCampana({ para, tipo, titulo, texto, enlace, clave }) {
        const col = db.collection('notificaciones');
        const ref = clave ? col.doc(String(clave).replace(/[^A-Za-z0-9_-]/g, '_').slice(0, 140)) : col.doc();
        await ref.set({
            para: String(para), tipo: tipo || 'general', titulo: titulo || '', texto: texto || '', enlace: enlace || {},
            creada: firebase.firestore.Timestamp.now(), leidaPor: [], clave: clave || ''
        });
        // Notificación emergente al instante (push_fcm.gs); si falla, el disparador de cada minuto la envía
        try { this._post({ accion: 'empujarPush' }).catch(() => { }); } catch (e) { }
        return { ok: true };
    },

    // Aprobar (con el período que fije el supervisor), rechazar o revocar el permiso de campo
    async resolverPermisoCampo(params) {
        const id = String(params.empleadoId || '').trim();
        const accion = String(params.accion || '').toUpperCase();
        const quien = String(params.supervisor || 'Supervisor');
        const ahora = new Date().toISOString();
        if (!id) return { error: 'ID faltante' };
        const ref = db.collection('empleados').doc(id);
        if (accion === 'APROBAR') {
            const desde = String(params.desde || ''), hasta = String(params.hasta || '');
            const err = this._validarPeriodoCampo(desde, hasta);
            if (err) return { error: err };
            const motivo = String(params.motivo || '').trim().slice(0, 300);
            await ref.set({
                campo_autorizado: true, campo_desde: desde, campo_hasta: hasta, campo_motivo: motivo,
                campo_solicitud: { desde, hasta, motivo, estado: 'APROBADA', automatica: false, resuelta_por: quien, resuelta_en: ahora }
            }, { merge: true });
        } else if (accion === 'RECHAZAR') {
            await ref.set({
                campo_solicitud: { estado: 'RECHAZADA', resuelta_por: quien, resuelta_en: ahora, comentario: String(params.comentario || '').slice(0, 300) }
            }, { merge: true });
        } else if (accion === 'REVOCAR') {
            await ref.set({ campo_autorizado: false, campo_hasta: this._hoyStr(new Date(Date.now() - 86400000)) }, { merge: true });
        } else {
            return { error: 'Acción no válida' };
        }
        return { ok: true };
    },

    // ---------------------------------------------------------------- teletrabajo
    // Personal administrativo (áreas distintas de TALLER, BODEGA y PRODUCCION) puede registrar en
    // modo TELETRABAJO desde fuera de la empresa, sin solicitud. Un supervisor administrador puede
    // deshabilitar a una persona (empleados.teletrabajo_habilitado = false).
    // LOPDP: antes del primer uso el colaborador acepta el aviso de tratamiento de su ubicación
    // (empleados.teletrabajo_aviso {version, aceptado_en, dispositivo}). Por minimización, en
    // TELETRABAJO la ubicación se guarda redondeada a 3 decimales (~100 m) y solo al marcar.
    AREAS_SIN_TELETRABAJO: ['TALLER', 'BODEGA', 'PRODUCCION'],
    TELETRABAJO_AVISO_VERSION: '2026-10-13',
    _areaTeletrabajo(area) {
        const a = String(area || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().trim();
        return Boolean(a) && !this.AREAS_SIN_TELETRABAJO.includes(a);
    },
    _teletrabajoHabilitado(e) {
        return Boolean(e) && this._areaTeletrabajo(e.area) && e.teletrabajo_habilitado !== false;
    },
    _teletrabajoAvisoAceptado(e) {
        const a = e && e.teletrabajo_aviso;
        return Boolean(a && a.version === this.TELETRABAJO_AVISO_VERSION);
    },
    _coordTeletrabajo(v) {
        const n = parseFloat(v);
        return isNaN(n) ? null : Math.round(n * 1000) / 1000;
    },

    async aceptarAvisoTeletrabajo(params) {
        const id = String(params.empleadoId || '').trim();
        if (!id) return { error: 'ID faltante' };
        const ref = db.collection('empleados').doc(id);
        const snap = await ref.get();
        if (!snap.exists) return { error: 'Empleado no encontrado' };
        const emp = snap.data();
        if (!this._teletrabajoHabilitado(emp)) return { error: 'No estás habilitado para teletrabajo. Consulta con tu supervisor.' };
        const aviso = { version: this.TELETRABAJO_AVISO_VERSION, aceptado_en: new Date().toISOString(), dispositivo: String(params.dispositivo || '').slice(0, 80) };
        await ref.set({ id: String(emp.id != null ? emp.id : id), teletrabajo_aviso: aviso }, { merge: true });
        return { ok: true, aviso };
    },

    async habilitarTeletrabajo(params) {
        const id = String(params.empleadoId || '').trim();
        if (!id) return { error: 'ID faltante' };
        const ref = db.collection('empleados').doc(id);
        const snap = await ref.get();
        if (!snap.exists) return { error: 'Empleado no encontrado' };
        const emp = snap.data();
        if (!this._areaTeletrabajo(emp.area)) return { error: `El área ${emp.area || '(sin área)'} no puede tener teletrabajo` };
        await ref.set({
            id: String(emp.id != null ? emp.id : id),
            teletrabajo_habilitado: params.habilitado !== false,
            teletrabajo_actualizado: { por: String(params.supervisor || 'Supervisor'), en: new Date().toISOString() }
        }, { merge: true });
        return { ok: true };
    },

    async actualizarBaseCampo(params) {
        const id = params.empleadoId?.toString();
        if (!id) return { error: "ID faltante" };

        const guardadoBase = await _EP.guardar(id, { baseLat: params.lat, baseLng: params.lng });
        if (!guardadoBase && window.EmpPrivado && window.EmpPrivado.SOLO_PRIVADO) {
            return { error: "No se pudo guardar tu ubicación base. Confirma tu contraseña (al marcar o en el aviso) e inténtalo de nuevo." };
        }
        const fichaBase = _EP.paraFicha({ baseLat: params.lat, baseLng: params.lng });
        if (Object.keys(fichaBase).length) await db.collection('empleados').doc(id).update(fichaBase);
        return { ok: true };
    },

    async obtenerPersonalArea(params) {
        const area = params.area;
        const querySnap = await db.collection('empleados')
            .where('area', '==', area)
            .where('activo', '==', 'SI')
            .get();

        const empleados = [];
        querySnap.forEach(doc => {
            const data = doc.data();
            empleados.push({
                id: doc.id,
                nombre: data.nombre,
                foto_url: this._normalizarUrlFoto(data.foto_url || data.fotoUrl || "")
            });
        });
        return { empleados };
    },

    async obtenerEmpleadosTaller() {
        try {
            const hoy = new Date();
            const mes = (hoy.getMonth() + 1).toString().padStart(2, '0');
            const dia = hoy.getDate().toString().padStart(2, '0');
            const hoyStr = `${hoy.getFullYear()}-${mes}-${dia}`;
            const hoyStrAlt = `${dia}/${mes}/${hoy.getFullYear()}`;

            // 1. Obtener todos los empleados de Taller o Producción
            const empSnap = await db.collection('empleados')
                .where('activo', '==', 'SI')
                .get();

            // 2. Obtener registros recientes (filtramos por ID de empleado si es posible o traemos los últimos)
            // Para simplificar y evitar índices, traemos registros y filtramos en JS
            const regSnap = await db.collection('registros').limit(500).get();

            const authMapa = new Map();
            regSnap.forEach(doc => {
                const data = doc.data();

                let esHoy = false;
                if (data.fecha === hoyStr || data.fecha === hoyStrAlt) esHoy = true;
                else if (data.timestamp) {
                    const fTs = data.timestamp.toDate ? data.timestamp.toDate() : new Date(data.timestamp);
                    if (fTs.toDateString() === hoy.toDateString()) esHoy = true;
                }

                if (esHoy && data.tipo === 'ENTRADA') {
                    authMapa.set(data.empleadoId, {
                        autorizado: data.horasExtra || "NO",
                        ubicacion: data.modo || "OFICINA"
                    });
                }
            });

            const taller = [];
            empSnap.forEach(doc => {
                const data = doc.data();
                const area = (data.area || "").toUpperCase();
                if (area === "TALLER" || area === "PRODUCCION") {
                    const infoAuth = authMapa.get(doc.id) || { autorizado: "NO", ubicacion: "OFICINA" };
                    taller.push({
                        id: doc.id,
                        nombre: data.nombre,
                        cargo: data.cargo || "OPERARIO",
                        foto_url: this._normalizarUrlFoto(data.foto_url || data.fotoUrl || ""),
                        authExtras: infoAuth.autorizado,
                        ubicacion: infoAuth.ubicacion === "CAMPO" ? "CAMPO" : "EMPRESA"
                    });
                }
            });

            return { empleados: taller };
        } catch (error) {
            console.error("Error en obtenerEmpleadosTaller:", error);
            return { error: error.message };
        }
    },

    async actualizarAutorizacionExtras(params) {
        const id = params.empleadoId?.toString();
        const autorizado = params.autorizado; // "SI" o "NO"

        if (!id) return { error: "ID faltante" };

        // Buscamos el registro de ENTRADA de hoy para este empleado para actualizarlo
        const hoy = new Date();
        const mes = (hoy.getMonth() + 1).toString().padStart(2, '0');
        const dia = hoy.getDate().toString().padStart(2, '0');
        const hoyStr = `${hoy.getFullYear()}-${mes}-${dia}`;
        const hoyStrAlt = `${dia}/${mes}/${hoy.getFullYear()}`;

        const regSnap = await db.collection('registros')
            .where('empleadoId', '==', id)
            .where('tipo', '==', 'ENTRADA')
            .get();

        let registroDocId = null;
        regSnap.forEach(doc => {
            const data = this._processDoc(doc.id, doc.data());
            if (!data) return;
            let esHoy = false;
            if (data.fecha === hoyStr || data.fecha === hoyStrAlt) esHoy = true;
            else if (data.timestamp) {
                const fTs = data.timestamp.toDate ? data.timestamp.toDate() : new Date(data.timestamp);
                if (fTs.toDateString() === hoy.toDateString()) esHoy = true;
            }

            if (esHoy) {
                registroDocId = doc.id;
            }
        });

        if (registroDocId) {
            await db.collection('registros').doc(registroDocId).update({
                horasExtra: autorizado,
                autoriza: params.autorizaNombre || "SUPERVISOR"
            });
            return { ok: true, mensaje: `Registro de hoy actualizado a ${autorizado}` };
        } else {
            return { error: "No se encontró registro de entrada para hoy" };
        }
    },

    async obtenerConfiguraciones() {
        try {
            const configSnap = await db.collection('configuracion').doc('sistema').get();

            // Valores por defecto base
            const configDefault = {
                ubicacion: { lat: -0.128877, lng: -78.478967, radio: 250 },
                horarios: { hora_almuerzo: "09:30", hora_entrada_limite: "07:45", hora_salida: "16:15", almuerzo_activo: true, hora_inicio: "07:30", hora_fin: "16:15", marcacion_automatica: false, tiempo_automatico: 10 },
                registro: { tolerancia_gps: 50, requiere_foto: false, permite_registro_manual: true },
                otras: { whatsapp_number: "593963561149", mensaje_soporte: "Hola, necesito soporte técnico", modo_mantenimiento: false }
            };

            if (configSnap.exists) {
                const rawData = configSnap.data();
                let configFinal = {};

                // 1. Intentar cargar desde el campo 'valor' (formato JSON de GAS)
                if (rawData.valor && typeof rawData.valor === 'string') {
                    try {
                        configFinal = JSON.parse(rawData.valor);
                    } catch (e) {
                        console.warn("⚠️ El campo 'valor' no es un JSON válido, usando campos directos");
                    }
                }

                // 2. Si no hay 'valor' o está vacío, usar los campos directos del documento
                // Esto permite editar la configuración directamente en la consola de Firebase
                if (Object.keys(configFinal).length === 0) {
                    configFinal = { ...rawData };
                }

                // 3. Mezclar con valores por defecto para asegurar que no falte nada
                const resultado = {
                    ubicacion: { ...configDefault.ubicacion, ...(configFinal.ubicacion || {}) },
                    horarios: { ...configDefault.horarios, ...(configFinal.horarios || {}) },
                    registro: { ...configDefault.registro, ...(configFinal.registro || {}) },
                    otras: { ...configDefault.otras, ...(configFinal.otras || {}) },
                    forzar_actualizacion_ts: rawData.forzar_actualizacion_ts || configFinal.forzar_actualizacion_ts || 0,
                    forzar_actualizacion_version: rawData.forzar_actualizacion_version || configFinal.forzar_actualizacion_version || '',
                    forzar_actualizacion_motivo: rawData.forzar_actualizacion_motivo || configFinal.forzar_actualizacion_motivo || ''
                };

                const emSnap = await db.collection('configuracion').doc('emergencia').get();
                resultado.emergencia = emSnap.exists ? emSnap.data() : { activa: false, nombre: '', habilitadoPor: '', fecha: '' };
                await this.cargarAjustesDescanso();

                console.log("🚀 Configuración cargada desde Firebase:", resultado);
                return resultado;
            }

            console.warn("⚠️ No se encontró el documento 'configuracion/sistema', usando valores por defecto.");
            const emSnap2 = await db.collection('configuracion').doc('emergencia').get();
            configDefault.emergencia = emSnap2.exists ? emSnap2.data() : { activa: false, nombre: '', habilitadoPor: '', fecha: '' };
            configDefault.forzar_actualizacion_ts = 0;
            return configDefault;
        } catch (error) {
            console.error("🔥 Error en obtenerConfiguraciones:", error);
            return { error: error.message };
        }
    },

    // Cada activación es un evento nuevo (eventoId): los reportes de estado se ligan a él, así una prueba anterior
    // del mismo día no cuenta como reporte. Al finalizar se conservan eventoId e inicio para el resumen.
    async toggleEmergencia(params) {
        try {
            const activa = params.activa === 'true' || params.activa === true;
            const nombre = params.nombre || '';
            const empleadoId = params.empleadoId || '';
            const ref = db.collection('configuracion').doc('emergencia');
            if (activa) {
                await ref.set({
                    activa: true,
                    nombre: nombre,
                    habilitadoPor: empleadoId,
                    fecha: this._hoyStr(),
                    eventoId: String(Date.now()),
                    inicio: new Date().toISOString(),
                    fin: ''
                });
            } else {
                await ref.set({ activa: false, finalizadoPor: empleadoId, fin: new Date().toISOString() }, { merge: true });
            }
            return { ok: true };
        } catch (error) {
            console.error("🔥 Error en toggleEmergencia:", error);
            return { error: error.message };
        }
    },

    // Evento vigente (o el último): eventoId de configuracion/emergencia; las activaciones antiguas sin eventoId
    // se identifican por fecha y nombre
    _eventoEmergenciaId(em) {
        if (!em) return '';
        return String(em.eventoId || ('ev_' + (em.fecha || '') + '_' + (em.nombre || ''))).replace(/[^A-Za-z0-9_-]/g, '_');
    },

    // Reporte de estado en una emergencia o simulacro: evento inmutable en 'logs' (no exige haber marcado entrada).
    // Además, si hay ENTRADA hoy, se copia el estado ahí (paneles y Sheets de versiones anteriores lo leen de ahí).
    async reportarEmergencia(params) {
        const empleadoId = String(params.empleadoId || '').trim();
        if (!empleadoId) return { error: 'ID faltante' };
        const emSnap = await db.collection('configuracion').doc('emergencia').get();
        const em = emSnap.exists ? emSnap.data() : null;
        if (!em || !em.activa) return { error: 'No hay una emergencia o simulacro activo' };
        const eventoId = this._eventoEmergenciaId(em);
        const estado = String(params.estado || '').startsWith('Requiere') ? 'Requiere ayuda' : 'A salvo';
        const comentario = String(params.comentario || '').trim().slice(0, 300);
        const doc = {
            tipo_log: 'emergencia',
            eventoId,
            evento: em.nombre || '',
            empleadoId,
            nombre: String(params.nombre || ''),
            estado,
            comentario,
            origen: params.origen || 'APP',
            registradoPor: String(params.registradoPor || ''),
            fecha: this._hoyStr(),
            dispositivo_ts: new Date().toISOString(),
            lat: params.lat || '',
            lng: params.lng || '',
            servidor: firebase.firestore.FieldValue.serverTimestamp()
        };
        await db.collection('logs').doc(`em_${eventoId}_${empleadoId}_${Date.now()}`).set(doc);

        // Compatibilidad: estado en la ENTRADA de hoy (si existe); un fallo aquí no invalida el reporte
        try {
            const hoy = this._hoyStr();
            const snap = await db.collection('registros').where('empleadoId', '==', empleadoId).where('fecha', '==', hoy).get();
            const entrada = snap.docs.find(d => String((d.data() || {}).tipo || '').toUpperCase() === 'ENTRADA');
            if (entrada) {
                await entrada.ref.update({
                    estado: comentario ? `${estado} - ${comentario}` : estado,
                    estado_timestamp: firebase.firestore.FieldValue.serverTimestamp()
                });
            }
        } catch (e) { console.warn('Emergencia: estado no copiado a la ENTRADA', e); }
        return { ok: true, eventoId, estado };
    },

    // Último reporte de un colaborador en el evento vigente (para no pedírselo otra vez)
    async miReporteEmergencia(empleadoId, eventoId) {
        const snap = await db.collection('logs').where('empleadoId', '==', String(empleadoId)).where('eventoId', '==', String(eventoId)).get();
        const lista = snap.docs.map(d => d.data()).filter(x => x.tipo_log === 'emergencia')
            .sort((a, b) => String(b.dispositivo_ts || '').localeCompare(String(a.dispositivo_ts || '')));
        return lista[0] || null;
    },

    async desvincularDispositivo(params) {
        const id = params.empleadoId?.toString();
        if (!id) return { error: "ID faltante" };

        // Antes también se borraba id_dispositivo, que es el enlace al rol de pagos (no el teléfono): ya no.
        // El teléfono vive en 'dispositivos' y no se toca aquí.
        return { ok: true, mensaje: "Dispositivo desvinculado correctamente" };
    },

    // El colaborador elige su propio almuerzo: el servidor valida (en la empresa, trabajando, sin vacaciones) y guarda
    async elegirAlmuerzo(opcion, pos) {
        const p = pos || {};
        try {
            return await this._servidor({ accion: 'elegirAlmuerzo', almuerzo: opcion, lat: p.lat, lng: p.lng, precision: p.precision }, 30000, 1);
        } catch (e) { return { ok: false, error: e.message || 'No se pudo guardar. Intenta de nuevo.' }; }
    },

    async actualizarAlmuerzoSupervisor(params) {
        const id = String(params.empleadoId || '').trim();
        const nuevoAlmuerzo = String(params.almuerzo || '').trim().toUpperCase(); // "SI" o "NO"
        const hoy = new Date();
        const hoyStrLocal = this._hoyStr();
        const targetFecha = params.fecha || hoyStrLocal;

        // 1. Sincronizar con Google Sheets (hoja REGISTROS). El día de hoy vive en Firestore y llega a la
        //    hoja al archivar: no se envía (antes Apps Script creaba una fila SOLO_ALMUERZO duplicada).
        let sheetsPromise = (async () => {
            if (targetFecha >= hoyStrLocal) return { ok: true, omitido: 'día actual: solo Firestore' };
            try {
                return await this._servidor({
                    accion: 'actualizarAlmuerzoSupervisor',
                    empleadoId: id,
                    almuerzo: nuevoAlmuerzo,
                    fecha: targetFecha
                }, 35000);
            } catch (e) {
                console.warn("⚠️ Aviso al sincronizar almuerzo en Sheets:", e.message);
                return { error: e.message };
            }
        })();

        // 2. Si el registro existe en Firestore (día actual o no archivado), actualizarlo
        try {
            const allSnap = await db.collection('registros')
                .where('empleadoId', '==', id)
                .get();

            const docs = allSnap.docs.map(doc => this._processDoc(doc.id, doc.data())).filter(Boolean);
            let matchedReg = docs.find(r => r.fecha === targetFecha && ['ENTRADA', 'ENTRADA_CAMPO', 'RETORNO_CAMPO', 'SOLO_ALMUERZO'].includes(r.tipo));
            if (!matchedReg) {
                matchedReg = docs.find(r => r.fecha === targetFecha);
            }

            if (matchedReg) {
                await db.collection('registros').doc(matchedReg.id).update({
                    almuerzo: nuevoAlmuerzo
                });
            } else {
                // Verificar si es usuario solo almuerzo para hoy
                const empDoc = await db.collection('empleados').doc(id).get();
                const empData = empDoc.exists ? empDoc.data() : {};
                const cargo = String(empData.cargo || '').trim().toUpperCase();
                const esSoloAlmuerzo = cargo === 'SOLO ALMUERZO' || cargo === 'SOLO_ALMUERZO' || cargo === 'SIN ASISTENCIA';
                if (esSoloAlmuerzo && targetFecha === hoyStrLocal) {
                    const h = hoy.getHours().toString().padStart(2, '0');
                    const m = hoy.getMinutes().toString().padStart(2, '0');
                    const s = hoy.getSeconds().toString().padStart(2, '0');
                    const horaStr = `${h}:${m}:${s}`;
                    const idLimpio = horaStr.replace(/:/g, '');
                    const idDocumento = `${id}_SOLO_ALMUERZO_${targetFecha}_${idLimpio}`;
                    await db.collection('registros').doc(idDocumento).set({
                        empleadoId: id,
                        nombre: empData.nombre || 'Desconocido',
                        fecha: targetFecha,
                        tipo: 'SOLO_ALMUERZO',
                        almuerzo: nuevoAlmuerzo,
                        timestamp: firebase.firestore.FieldValue.serverTimestamp(),
                        modo: 'OFICINA',
                        horasExtra: 'NO'
                    });
                }
            }
        } catch (errFs) {
            console.warn("⚠️ Aviso al actualizar almuerzo en Firestore:", errFs.message);
        }

        // 3. Actualizar la caché local de archivados para que el cambio persista en la UI inmediatamente
        try {
            const CACHE_ARCHIVADOS_KEY = `tcontrol_archivados_cache_${id}_v2`;
            const storedArch = localStorage.getItem(CACHE_ARCHIVADOS_KEY);
            if (storedArch) {
                const archData = JSON.parse(storedArch);
                if (archData && Array.isArray(archData.registros)) {
                    archData.registros.forEach(r => {
                        if (r.fecha === targetFecha) {
                            r.almuerzo = nuevoAlmuerzo;
                        }
                    });
                    localStorage.setItem(CACHE_ARCHIVADOS_KEY, JSON.stringify(archData));
                }
            }
        } catch (e) { }

        // Si es fecha pasada, esperar la confirmación de Google Sheets
        if (targetFecha < hoyStrLocal) {
            const resSheets = await sheetsPromise;
            return resSheets || { ok: true, mensaje: "Almuerzo actualizado" };
        }

        // Registrar auditoría en Firebase
        try {
            await db.collection('auditoria_almuerzos').add({
                empleadoId: id,
                fecha: targetFecha,
                nuevoValor: nuevoAlmuerzo,
                autor: "SUPERVISOR",
                timestamp: firebase.firestore.FieldValue.serverTimestamp()
            });
        } catch (e) { }

        return { ok: true, mensaje: "Almuerzo actualizado" };
    },

    async actualizarRegistroGeneral(params) {
        let docId = params.docId;
        const campo = params.campo;
        let valor = params.valor;
        const empleadoId = params.empleadoId;
        const tipo = params.tipo;
        const fecha = params.fecha || this._hoyStr();
        const hoyStrLocal = this._hoyStr();
        const esFechaPasada = fecha < hoyStrLocal;

        if (!campo) return { error: "Falta el campo a actualizar" };

        // 1. Sincronización con Google Sheets (timeout de 35s con reintentos)
        let sheetsRes = null;
        // El día de hoy vive en Firestore y llega a la hoja al archivar; enviarlo creaba filas
        // duplicadas en REGISTROS cuando la fila aún no existía.
        const esDelArchivo = (docId && String(docId).startsWith('arch_')) || esFechaPasada;
        const sheetsPromise = (async () => {
            if (!esDelArchivo) return { ok: true, omitido: 'día actual: solo Firestore' };
            try {
                let sheetsCampo = campo;
                let sheetsValor = valor;
                if (campo === 'hora' || campo === 'timestamp') {
                    let fParts = (fecha || '').includes('/') ? fecha.split('/') : (fecha || '').split('-');
                    let y, mo, d;
                    if (fParts[0] && fParts[0].length === 4) {
                        y = fParts[0]; mo = fParts[1]; d = fParts[2];
                    } else if (fParts[2] && fParts[2].length === 4) {
                        d = fParts[0]; mo = fParts[1]; y = fParts[2];
                    }
                    let hVal = (campo === 'hora') ? valor : (String(valor).includes(' ') ? String(valor).split(' ')[1] : valor);
                    if (hVal && String(hVal).length === 5) hVal = hVal + ':00';
                    if (y && mo && d && hVal) {
                        sheetsCampo = 'timestamp';
                        sheetsValor = `${String(d).padStart(2,'0')}/${String(mo).padStart(2,'0')}/${y} ${hVal}`;
                    }
                }

                return await this._enviarCambioArchivado({
                    accion: 'actualizarRegistroArchivado',
                    empleadoId: empleadoId,
                    fecha: fecha,
                    tipo: tipo,
                    campo: sheetsCampo,
                    valor: sheetsValor,
                    modo: params.modo,
                    almuerzo: params.almuerzo,
                    horasExtra: params.horasExtra,
                    justificado: params.justificado,
                    razon_justificac: params.razon_justificac,
                    quien_justifica: params.quien_justifica,
                    protegerMarcaciones: params.protegerMarcaciones
                }, 0, 2, 35000);
            } catch (e) {
                console.info("ℹ️ Aviso de sincronización Sheets:", e.message);
                return { error: e.message };
            }
        })();

        // 2. Actualizar caché local de archivados para que se refleje inmediatamente en el cliente
        try {
            const CACHE_ARCHIVADOS_KEY = `tcontrol_archivados_cache_${empleadoId}_v2`;
            const storedArch = localStorage.getItem(CACHE_ARCHIVADOS_KEY);
            if (storedArch) {
                const archData = JSON.parse(storedArch);
                if (archData && Array.isArray(archData.registros)) {
                    archData.registros.forEach(r => {
                        if (r.fecha === fecha && (!tipo || r.tipo === tipo)) {
                            if (campo === 'horasExtra') r.horasExtra = valor;
                            else if (campo === 'almuerzo') r.almuerzo = valor;
                            else if (campo === 'modo' || campo === 'modalidad') r.modo = valor;
                            else if (campo === 'hora') r.hora = valor;
                            else if (campo === 'timestamp') r.timestamp = valor;
                            if (params.horasExtra !== undefined) r.horasExtra = params.horasExtra;
                            if (params.almuerzo !== undefined) r.almuerzo = params.almuerzo;
                            if (params.modo !== undefined) r.modo = params.modo;
                        }
                    });
                    localStorage.setItem(CACHE_ARCHIVADOS_KEY, JSON.stringify(archData));
                }
            }
        } catch (e) { }

        // Si era un ID explícito de Sheets o es una fecha pasada, esperar y retornar resultado de Sheets
        if ((docId && String(docId).startsWith('arch_')) || esFechaPasada) {
            sheetsRes = await sheetsPromise;
            if (sheetsRes && sheetsRes.ok) {
                return sheetsRes;
            }
            if (sheetsRes && sheetsRes.error && !esFechaPasada) {
                // Si Sheets falló pero era fecha actual, continúa intentando Firestore
            } else if (sheetsRes && sheetsRes.error && esFechaPasada) {
                return sheetsRes;
            }
            return sheetsRes || { ok: true };
        }

        // 2. EN FIRESTORE: Solo buscar y actualizar SI YA EXISTE. NUNCA crear nuevo documento.
        if (!docId && empleadoId) {
            try {
                const query = await db.collection('registros')
                    .where('empleadoId', '==', empleadoId)
                    .where('tipo', '==', tipo)
                    .get();
                let matchedDoc = null;
                query.forEach(doc => {
                    const docData = this._processDoc(doc.id, doc.data());
                    if (docData && docData.fecha === fecha) {
                        matchedDoc = doc;
                    }
                });
                if (matchedDoc) {
                    docId = matchedDoc.id;
                }
            } catch (errQuery) {
                console.warn("⚠️ Error consultando doc en Firestore:", errQuery.message);
            }
        }

        if (docId) {
            try {
                const docRef = db.collection('registros').doc(docId);
                const docSnap = await docRef.get();

                if (docSnap.exists) {
                    const updateData = {};
                    let baseDate = null;
                    let cleanHora = null;
                    let cleanFecha = null;

                    if (campo === 'timestamp' || campo === 'hora') {
                        const hVal = (campo === 'hora') ? valor : (String(valor).includes(' ') ? String(valor).split(' ')[1] : valor);
                        const [h, m, s] = String(hVal).split(':').map(Number);
                        let fParts = (fecha || '').includes('/') ? fecha.split('/') : (fecha || '').split('-');
                        let year, month, day;
                        if (fParts[0] && fParts[0].length === 4) {
                            year = Number(fParts[0]); month = Number(fParts[1]); day = Number(fParts[2]);
                        } else if (fParts[2] && fParts[2].length === 4) {
                            day = Number(fParts[0]); month = Number(fParts[1]); year = Number(fParts[2]);
                        } else if (docSnap.data().timestamp) {
                            const oldDate = docSnap.data().timestamp.toDate ? docSnap.data().timestamp.toDate() : new Date(docSnap.data().timestamp);
                            if (!isNaN(oldDate.getTime())) {
                                year = oldDate.getFullYear(); month = oldDate.getMonth() + 1; day = oldDate.getDate();
                            }
                        }
                        if (year && month && day) {
                            baseDate = new Date(year, month - 1, day, h || 0, m || 0, s || 0);
                            cleanFecha = `${year}-${String(month).padStart(2,'0')}-${String(day).padStart(2,'0')}`;
                            cleanHora = `${String(h||0).padStart(2,'0')}:${String(m||0).padStart(2,'0')}:${String(s||0).padStart(2,'0')}`;
                        }
                    }

                    if (baseDate && !isNaN(baseDate.getTime())) {
                        updateData.timestamp = firebase.firestore.Timestamp.fromDate(baseDate);
                        updateData.fecha = cleanFecha || fecha;
                        updateData.hora = cleanHora || valor;
                    } else {
                        updateData[campo] = valor;
                    }
                    if (params.modo) updateData.modo = params.modo;
                    if (params.almuerzo) updateData.almuerzo = params.almuerzo;
                    if (params.horasExtra) updateData.horasExtra = params.horasExtra;
                    if (params.justificado) updateData.justificado = params.justificado;
                    if (params.razon_justificac) updateData.razon_justificac = params.razon_justificac;
                    if (params.razon_ausencia) updateData.razon_ausencia = params.razon_ausencia;
                    await docRef.update(updateData);
                    return { ok: true, sheetsRes };
                } else {
                    // El documento no existe en Firestore: NO CREARLO para evitar duplicados con Google Sheets
                    console.log(`ℹ️ [actualizarRegistroGeneral] Doc ${docId} no existe en Firestore. Actualizado en Google Sheets sin crear duplicado en Firestore.`);
                    return { ok: true, sheetsRes, noFirestoreDoc: true };
                }
            } catch (errUpd) {
                console.warn("⚠️ Error actualizando doc en Firestore:", errUpd.message);
            }
        }

        return { ok: true, sheetsRes };
    },

    async actualizarRegistroArchivado(params) {
        return await this.actualizarRegistroGeneral(params);
    },

    // Gestión de jornada (panel): fija la hora de ENTRADA o SALIDA de un día. Días pasados o archivados van a
    // REGISTROS (la hoja crea la fila si falta). Hoy vive en Firestore: actualizarRegistroGeneral nunca crea
    // documentos, así que una marcación que no existía no se guardaba aunque el panel dijera «guardado».
    // Aquí se crea como marcación manual del supervisor y se quitan las ausencias de ese día.
    async guardarMarcacionSupervisor(params) {
        const empleadoId = String(params.empleadoId || '').trim();
        const fecha = params.fecha;
        const tipo = params.tipo === 'SALIDA' ? 'SALIDA' : 'ENTRADA';
        const hora = String(params.hora || '').trim();
        if (!empleadoId || !fecha || !/^\d{2}:\d{2}:\d{2}$/.test(hora)) return { error: 'Hora o datos incompletos' };
        const [y, mo, d] = fecha.split('-');
        const valorTs = `${d}/${mo}/${y} ${hora}`;
        const docId = params.docId || null;
        const base = { docId, empleadoId, tipo, fecha, campo: 'timestamp', valor: valorTs, modo: params.modo };
        if (tipo === 'ENTRADA') { base.almuerzo = params.almuerzo; base.horasExtra = params.horasExtra; }
        if (fecha < this._hoyStr() || (docId && String(docId).startsWith('arch_'))) {
            return await this.actualizarRegistroGeneral(base);
        }

        const TIPOS = tipo === 'ENTRADA' ? ['ENTRADA', 'RETORNO_CAMPO', 'ENTRADA_CAMPO'] : ['SALIDA', 'SALIDA_CAMPO'];
        const MARCAS = ['ENTRADA', 'SALIDA', 'RETORNO_CAMPO', 'ENTRADA_CAMPO', 'SALIDA_CAMPO', 'SALIDA_PASANTE', 'ESTADO', 'SOLO_ALMUERZO'];
        const snap = await db.collection('registros').where('empleadoId', '==', empleadoId).get({ source: 'server' });
        const delDia = [];
        snap.forEach(doc => {
            const r = this._processDoc(doc.id, doc.data());
            if (r && this._normFecha(r.fecha) === fecha) delDia.push(r);
        });
        const existente = (docId && delDia.find(r => r.id === docId)) || delDia.find(r => TIPOS.includes(String(r.tipo || '').toUpperCase()));
        let res;
        if (existente) {
            res = await this.actualizarRegistroGeneral({ ...base, docId: existente.id });
        } else {
            res = await this.guardarRegistro({
                id: empleadoId, tipo, fecha, hora, modo: params.modo || 'EMPRESA',
                almuerzo: tipo === 'ENTRADA' ? (params.almuerzo || '') : '',
                dispositivo: 'MANUAL_SUPERVISOR', esManual: true
            });
            if (res && res.ok && res.id && tipo === 'ENTRADA' && params.horasExtra === 'SI') {
                await db.collection('registros').doc(res.id).update({ horasExtra: 'SI' });
            }
        }
        // El día deja de ser ausencia: quitar los documentos de ausencia (vacación, falta, permiso del día…)
        if (res && res.ok) {
            for (const r of delDia) {
                if (MARCAS.includes(String(r.tipo || '').toUpperCase())) continue;
                try { await db.collection('registros').doc(r.id).delete(); }
                catch (e) { console.warn('Ausencia del día no quitada:', r.id, e.message || e); }
            }
        }
        return res;
    },

    // Ajuste por día del descuento de receso y almuerzo (Gestionar jornada): un solo documento
    // configuracion/ajustes_descanso con dias["ID_YYYY-MM-DD"] = { d: 'SI' | 'NO', por, en }. 'AUTO' lo quita.
    // Vive aparte de las marcaciones para que no dependa del archivado (Firestore → Sheets → Postgres).
    // Tolerancia de atraso para todos: configuracion/tolerancia_atraso { cambios: [{desde, min, por, en}] }
    async cargarToleranciaAtraso() {
        try {
            const snap = await db.collection('configuracion').doc('tolerancia_atraso').get();
            window._cambiosTolerancia = (snap.exists && snap.data().cambios) || [];
            if (window.ReglasJornada) window.ReglasJornada.registrarTolerancia(window._cambiosTolerancia);
        } catch (e) {
            console.warn('No se pudo leer la tolerancia de atraso:', e.message || e);
        }
        return window._cambiosTolerancia || [];
    },

    // Rige desde `desde`: reemplaza lo configurado a partir de esa fecha y conserva lo anterior
    async guardarToleranciaAtraso({ min, desde, supervisor }) {
        const ref = db.collection('configuracion').doc('tolerancia_atraso');
        let cambios = [];
        await db.runTransaction(async tx => {
            const snap = await tx.get(ref);
            cambios = ((snap.exists && snap.data().cambios) || []).filter(c => c && c.desde < desde);
            cambios.push({ desde, min: Number(min), por: String(supervisor || ''), en: new Date().toISOString() });
            tx.set(ref, { cambios });
        });
        window._cambiosTolerancia = cambios;
        if (window.ReglasJornada) window.ReglasJornada.registrarTolerancia(cambios);
        return { ok: true, cambios };
    },

    // Calendario de escenas del Inicio → Hoy: configuracion/escenas_inicio { escenas: [{ id, desde, hasta, activa }], por, en }
    // con desde/hasta en 'MM-DD' (se repite cada año). La app deja una copia local; sin documento rigen las fechas de fábrica.
    async cargarEscenasInicio() {
        try {
            const snap = await db.collection('configuracion').doc('escenas_inicio').get();
            if (snap.exists && window.EscenasInicio) { const d = snap.data(); window.EscenasInicio.aplicar(d.escenas || [], { activa: d.activa, pausa: d.pausa }); }
        } catch (e) {
            console.warn('No se pudo leer el calendario de escenas:', e.message || e);
        }
    },

    async guardarEscenasInicio({ escenas, activa, pausa, supervisor }) {
        const E = window.EscenasInicio;
        const limpio = (escenas || []).filter(e => e && E.CATALOGO.some(c => c.id === e.id)).map(e => {
            if (!E.valido(e.desde) || !E.valido(e.hasta)) throw new Error('Fecha no válida en ' + e.id);
            return { id: e.id, desde: e.desde, hasta: e.hasta, activa: e.activa !== false };
        });
        const opc = E.limpiarOpc({ activa, pausa });
        await db.collection('configuracion').doc('escenas_inicio').set({ escenas: limpio, activa: opc.activa, pausa: opc.pausa, por: String(supervisor || ''), en: new Date().toISOString() });
        E.aplicar(limpio, opc);
        return { ok: true, escenas: limpio, ...opc };
    },

    // Permisos por horas aprobados o registrados, para no contar como atraso la hora del permiso.
    // Gestores: los de todos; el resto: solo los suyos (lo que permiten las reglas).
    async cargarPermisosHoras() {
        try {
            if (!firebase.auth) return;
            const auth = firebase.auth();
            const u = auth.currentUser || await new Promise(res => {
                const fin = x => { clearTimeout(t); baja(); res(x); };
                const t = setTimeout(() => fin(null), 2500);
                const baja = auth.onAuthStateChanged(x => setTimeout(() => fin(x), 0));
            });
            if (!u || !window.ReglasJornada) return;
            const rol = ((await u.getIdTokenResult()).claims || {}).rol;
            const col = db.collection('solicitudes_permiso');
            const snap = await (['master', 'admin', 'supervisor'].includes(rol)
                ? col.where('modalidad', '==', 'HORAS') : col.where('empleadoId', '==', u.uid)).get();
            window.ReglasJornada.registrarPermisosHoras(snap.docs.map(d => d.data()));
        } catch (e) {
            console.warn('No se pudieron leer los permisos por horas:', e.message || e);
        }
    },

    async cargarAjustesDescanso() {
        await Promise.all([this.cargarToleranciaAtraso(), this.cargarPermisosHoras(), this.cargarEscenasInicio()]);
        try {
            const snap = await db.collection('configuracion').doc('ajustes_descanso').get();
            window._ajustesDescanso = (snap.exists && snap.data().dias) || {};
        } catch (e) {
            console.warn('No se pudieron leer los ajustes de descanso:', e.message || e);
            window._ajustesDescanso = window._ajustesDescanso || {};
        }
        return window._ajustesDescanso;
    },

    async guardarAjusteDescanso({ empleadoId, fecha, valor, supervisor }) {
        const clave = `${String(empleadoId).trim()}_${fecha}`;
        const v = String(valor || 'AUTO').toUpperCase();
        const ref = db.collection('configuracion').doc('ajustes_descanso');
        const dato = v === 'AUTO' ? firebase.firestore.FieldValue.delete()
            : { d: v, por: String(supervisor || ''), en: new Date().toISOString() };
        await ref.set({ dias: { [clave]: dato } }, { merge: true });
        window._ajustesDescanso = window._ajustesDescanso || {};
        if (v === 'AUTO') delete window._ajustesDescanso[clave]; else window._ajustesDescanso[clave] = dato;
        return { ok: true };
    },

    async guardarModalidadSupervisor(params) {
        const empleadoId = String(params.empleadoId || '').trim();
        const fecha = String(params.fecha || '').trim();
        const modalidad = String(params.modalidad || params.modo || '').trim().toUpperCase();
        const supervisorId = String(params.supervisorId || '').trim();

        // 1. Google Sheets primero (solo días archivados: hoy vive en Firestore y llega a la hoja al archivar)
        let sheetsRes = null;
        try {
            if (fecha && fecha < this._hoyStr()) sheetsRes = await this._enviarCambioArchivado({
                accion: 'actualizarRegistroArchivado',
                empleadoId: empleadoId,
                fecha: fecha,
                tipo: 'ENTRADA',
                campo: 'modo',
                valor: modalidad,
                supervisorId: supervisorId
            });
        } catch (e) {
            console.warn("⚠️ Sheets modalidad aviso:", e);
        }

        // 2. En Firestore: actualizar SOLO si el documento ya existe (no crear nuevos)
        try {
            const query = await db.collection('registros')
                .where('empleadoId', '==', empleadoId)
                .get();
            const batch = db.batch();
            let hasUpdates = false;
            query.forEach(doc => {
                const d = this._processDoc(doc.id, doc.data());
                if (d && d.fecha === fecha) {
                    batch.update(doc.ref, { modo: modalidad });
                    hasUpdates = true;
                }
            });
            if (hasUpdates) await batch.commit();
        } catch (e) {
            console.warn("⚠️ Firestore modalidad aviso:", e);
        }

        return { ok: true, sheetsRes, modalidad };
    },

    async justificarDia(params) {
        const empleadoId = params.empleadoId;
        const fecha = params.fecha;
        const supervisor = params.supervisor || 'Supervisor';
        const razon = params.razon || 'Justificado';

        try {
            // 1. Buscar registros del empleado sin fecha en query en Firebase
            const allSnap = await db.collection('registros')
                .where('empleadoId', '==', empleadoId)
                .get();

            const docs = allSnap.docs.map(doc => this._processDoc(doc.id, doc.data())).filter(Boolean);
            const matchedDocs = docs.filter(data => data.fecha === fecha);

            if (matchedDocs.length > 0) {
                // Actualizar todos los registros existentes para ese día
                const batch = db.batch();
                matchedDocs.forEach(d => {
                    batch.update(db.collection('registros').doc(d.id), {
                        justificado: 'SI',
                        quien_justifica: supervisor,
                        razon_justificac: razon,
                        timestamp: firebase.firestore.Timestamp.fromDate(new Date())
                    });
                });
                await batch.commit();
            } else {
                // Si no hay marcaciones ese día, creamos una marcación de tipo 'JUSTIFICACION'
                const empDoc = await db.collection('empleados').doc(empleadoId).get();
                const nombre = empDoc.exists ? empDoc.data().nombre : empleadoId;

                const fechaPartes = fecha.split('-').map(Number);
                const fechaObj = new Date(fechaPartes[0], fechaPartes[1] - 1, fechaPartes[2], 0, 0, 0);

                await db.collection('registros').add({
                    empleadoId: empleadoId,
                    nombre: nombre,
                    tipo: 'JUSTIFICACION',
                    almuerzo: 'NO',
                    modo: 'OFICINA',
                    horasExtra: 'NO',
                    justificado: 'SI',
                    quien_justifica: supervisor,
                    razon_justificac: razon,
                    timestamp: firebase.firestore.Timestamp.fromDate(fechaObj)
                });
            }

            // 2. Sincronizar la justificación con Google Sheets SOLO si es una fecha pasada
            const hoyStrLocal = this._hoyStr();
            if (fecha < hoyStrLocal) {
                try {
                    await this._enviarCambioArchivado({
                        accion: 'actualizarRegistroArchivado',
                        empleadoId: empleadoId,
                        fecha: fecha,
                        tipo: 'JUSTIFICACION',
                        campo: 'justificado',
                        valor: 'SI',
                        quien_justifica: supervisor,
                        razon_justificac: razon
                    });
                } catch (e) {
                    console.warn("⚠️ Error al enviar justificación a Sheets:", e);
                }
            }

            return { ok: true };
        } catch (error) {
            console.error("🔥 Error en justificarDia:", error);
            return { error: error.message };
        }
    },

    async obtenerAsistenciaEmpleado(params) {
        const id = params.empleadoId;
        const query = await db.collection('registros')
            .where('empleadoId', '==', id)
            .get();

        return query.docs.map(doc => this._processDoc(doc.id, doc.data())).filter(Boolean);
    },

    async obtenerReporteMensual(params) {
        // En Firebase, si no hay índices complejos, esto puede ser lento si bajamos todo.
        // Pero para el sistema TCONTROL solemos bajar los últimos 30-60 días.
        const query = await db.collection('registros').get();
        return query.docs.map(doc => this._processDoc(doc.id, doc.data())).filter(Boolean);
    },

    // La clave del terminal se valida en el servidor (sesion_firebase.gs); ya no está escrita en la página
    async verificarClaveGuardia(params) {
        const clave = String(params.clave || params.pin || '');
        if (!clave) return { error: "Ingresa la clave del terminal." };
        if (!window.SesionFirebase) return { error: "Servicio no disponible" };
        const r = await window.SesionFirebase.abrirTerminal(clave);
        return r.ok ? { ok: true } : { error: r.motivo || "Clave incorrecta" };
    },

    async eliminarRegistro(params) {
        const docId = params.docId;
        const empleadoId = params.empleadoId;
        const fecha = params.fecha;
        const tipo = params.tipo;

        if (docId && String(docId).startsWith('arch_')) {
            try {
                return await this._enviarCambioArchivado({
                    accion: 'eliminarRegistroArchivado',
                    empleadoId: empleadoId,
                    fecha: fecha,
                    tipo: tipo
                });
            } catch (e) { return { error: "Error de conexión con Sheets: " + e.message }; }
        }

        if (docId) {
            await db.collection('registros').doc(docId).delete();
            return { ok: true };
        }
        return { error: "ID de documento faltante" };
    },

    // Marcaciones reales (no ausencias ni salidas autocompletadas) de una persona en un día, leídas del servidor:
    // Firestore sin caché + histórico archivado. noVerificado = alguna de las dos fuentes no respondió.
    async _marcacionesDelDia(empleadoId, fecha) {
        const TIPOS = ['ENTRADA', 'SALIDA', 'ENTRADA_CAMPO', 'SALIDA_CAMPO', 'RETORNO_CAMPO', 'SALIDA_PASANTE'];
        const eid = String(empleadoId).trim();
        const marcaciones = [], docsAusencia = [];
        const anotar = (tipo, hora) => {
            const t = `${tipo} ${String(hora || '').slice(0, 5)}`.trim();
            if (!marcaciones.includes(t)) marcaciones.push(t);
        };
        const esAuto = r => String(r.dispositivo || '').toUpperCase() === 'AUTO_COMPLETAR';
        try {
            const snap = await db.collection('registros').where('empleadoId', '==', eid).get({ source: 'server' });
            snap.forEach(doc => {
                const d = this._processDoc(doc.id, doc.data());
                if (!d || this._normFecha(d.fecha) !== fecha) return;
                const t = String(d.tipo || '').toUpperCase();
                if (TIPOS.includes(t)) { if (!esAuto(d)) anotar(t, d.hora); }
                else if (!['ESTADO', 'SOLO_ALMUERZO'].includes(t)) docsAusencia.push(doc.id);
            });
            const res = await this._obtenerRegistrosArchivados({ empleadoId: eid }, 1, 20000);
            if (!res || !res.ok || !Array.isArray(res.registros)) throw new Error((res && res.error) || 'histórico sin respuesta');
            res.registros.forEach(r => {
                if (String(r.empleadoId || r.id_empleado || '').trim() !== eid || this._normFecha(r.fecha) !== fecha) return;
                const t = String(r.tipo || '').toUpperCase();
                if (TIPOS.includes(t) && !esAuto(r)) anotar(t, this._limpiarHora(r.hora));
            });
        } catch (e) {
            console.warn('Marcaciones del día no verificadas:', e.message || e);
            return { noVerificado: true, marcaciones, docsAusencia };
        }
        return { noVerificado: false, marcaciones, docsAusencia };
    },

    async eliminarRegistroFirestorePorFecha(empleadoId, fecha) {
        if (!empleadoId || !fecha) return;
        try {
            const eidStr = String(empleadoId).trim();
            const snap = await db.collection('registros')
                .where('empleadoId', '==', eidStr)
                .get();
            const docsToDelete = [];
            snap.forEach(doc => {
                const docData = this._processDoc(doc.id, doc.data());
                if (docData && docData.fecha === fecha) {
                    docsToDelete.push(doc.id);
                }
            });
            for (const dId of docsToDelete) {
                await db.collection('registros').doc(dId).delete();
                console.log(`🗑️ [Firestore] Eliminado doc huérfano ${dId} de fecha ${fecha}`);
            }
        } catch (err) {
            console.warn("⚠️ Aviso al limpiar Firestore por fecha:", err.message);
        }
    },

    async guardarConfiguraciones(params) {
        try {
            const config = typeof params.configuraciones === 'string' ?
                JSON.parse(params.configuraciones) : params.configuraciones;

            await db.collection('configuracion').doc('sistema').set({
                valor: config,
                fecha_actualizacion: firebase.firestore.FieldValue.serverTimestamp()
            }, { merge: true });
            return { ok: true };
        } catch (e) {
            return { error: e.message };
        }
    },

    async forzarActualizacionRemota(params = {}) {
        try {
            const now = Date.now();
            const version = params.version || 'v2.00_' + new Date().toISOString().slice(0, 10).replace(/-/g, '');
            const motivo = params.motivo || 'Actualización requerida por el administrador';

            await db.collection('configuracion').doc('sistema').set({
                forzar_actualizacion_ts: now,
                forzar_actualizacion_version: version,
                forzar_actualizacion_motivo: motivo,
                fecha_actualizacion: firebase.firestore.FieldValue.serverTimestamp()
            }, { merge: true });

            console.log(`🚀 Señal de actualización forzada emitida a Firestore: ts=${now}, version=${version}`);
            return {
                ok: true,
                ts: now,
                version: version,
                mensaje: 'Señal de actualización emitida exitosamente.'
            };
        } catch (error) {
            console.error("🔥 Error emitiendo forzarActualizacionRemota:", error);
            return { error: error.message };
        }
    },

    async obtenerMenuSemanal() {
        try {
            const doc = await db.collection('configuracion').doc('menu_semanal').get();
            const data = (doc.exists && doc.data()) ? doc.data() : {};

            const diasDefault = {
                lunes: { sopa: '', plato: '', jugo: '' },
                martes: { sopa: '', plato: '', jugo: '' },
                miercoles: { sopa: '', plato: '', jugo: '' },
                jueves: { sopa: '', plato: '', jugo: '' },
                viernes: { sopa: '', plato: '', jugo: '' },
                sabado: { sopa: '', plato: '', jugo: '' },
                domingo: { sopa: '', plato: '', jugo: '' }
            };

            let tieneContenido = false;
            const res = {};
            for (const dia of Object.keys(diasDefault)) {
                res[dia] = Object.assign({}, diasDefault[dia], data[dia] || {});
                if (res[dia].plato || res[dia].sopa || res[dia].jugo) {
                    tieneContenido = true;
                }
            }

            if (tieneContenido) {
                try { localStorage.setItem('tcontrol_menu_semanal_cache', JSON.stringify(res)); } catch (e) { }
                return res;
            }

            // Fallback a cache local si Firestore devolviera objeto vacío
            try {
                const cached = localStorage.getItem('tcontrol_menu_semanal_cache');
                if (cached) {
                    const parsed = JSON.parse(cached);
                    if (parsed && typeof parsed === 'object') return parsed;
                }
            } catch (e) { }

            return res;
        } catch (e) {
            console.error("Error al obtener menú semanal:", e);
            try {
                const cached = localStorage.getItem('tcontrol_menu_semanal_cache');
                if (cached) return JSON.parse(cached);
            } catch (e2) { }
            return {
                lunes: { sopa: '', plato: '', jugo: '' },
                martes: { sopa: '', plato: '', jugo: '' },
                miercoles: { sopa: '', plato: '', jugo: '' },
                jueves: { sopa: '', plato: '', jugo: '' },
                viernes: { sopa: '', plato: '', jugo: '' },
                sabado: { sopa: '', plato: '', jugo: '' },
                domingo: { sopa: '', plato: '', jugo: '' }
            };
        }
    },

    async guardarMenuSemanal(params) {
        try {
            let menu = params.menu;
            if (typeof menu === 'string') {
                try { menu = JSON.parse(menu); } catch (e) { }
            }
            if (!menu || typeof menu !== 'object') {
                return { error: 'Formato de menú inválido' };
            }
            await db.collection('configuracion').doc('menu_semanal').set(menu);
            try { localStorage.setItem('tcontrol_menu_semanal_cache', JSON.stringify(menu)); } catch (e) { }
            return { ok: true };
        } catch (e) {
            console.error("Error al guardar menú semanal:", e);
            return { error: e.message };
        }
    },

    async archivarMenuConsumido(params) {
        try {
            let regs = params.registros;
            if (typeof regs === 'string') {
                try { regs = JSON.parse(regs); } catch (e) { }
            }
            if (Array.isArray(regs) && regs.length > 0) {
                const batch = db.batch();
                regs.forEach(r => {
                    const idDoc = ((r.fecha || '').replace(/\//g, '-') + '_' + (r.dia || '').toLowerCase()).trim();
                    if (idDoc) {
                        const docRef = db.collection('auditoria_almuerzos').doc(idDoc);
                        batch.set(docRef, {
                            ...r,
                            archivadoEn: firebase.firestore.FieldValue.serverTimestamp()
                        }, { merge: true });
                    }
                });
                await batch.commit();
            }
            return { ok: true };
        } catch (e) {
            console.warn("Aviso: No se pudo archivar menú en auditoría:", e);
            return { ok: true };
        }
    },

    async obtenerHistorialMenuSugerencias() {
        try {
            const sopas = new Set(['Crema de verduras', 'Locro de papa', 'Sopa de pollo con fideos', 'Caldo de bolas de verde', 'Menestrón de carne', 'Sopa de lenteja', 'Crema de zapallo']);
            const platos = new Set(['Seco de pollo con arroz y ensalada', 'Carne apanada con menestra', 'Lomo saltado tradicional', 'Pollo al jugo con papas doradas', 'Filete de pescado con patacones', 'Guiso de carne con arroz blanco', 'Asado con ensalada fresca']);
            const jugos = new Set(['Jugo de mora', 'Jugo de naranjilla', 'Jugo de maracuyá', 'Limonada imperial', 'Jugo de piña', 'Jugo de guanábana', 'Jugo de mandarina']);

            try {
                const snap = await db.collection('auditoria_almuerzos').limit(20).get();
                snap.forEach(d => {
                    const m = d.data();
                    if (m.sopa) sopas.add(m.sopa);
                    if (m.plato) platos.add(m.plato);
                    if (m.jugo) jugos.add(m.jugo);
                });
            } catch (eSnap) { }

            return {
                ok: true,
                sopas: Array.from(sopas),
                platos: Array.from(platos),
                jugos: Array.from(jugos)
            };
        } catch (e) {
            return {
                ok: true,
                sopas: ['Crema de verduras', 'Locro de papa', 'Sopa de pollo', 'Menestrón'],
                platos: ['Seco de pollo', 'Carne apanada', 'Lomo saltado', 'Pescado frito'],
                jugos: ['Jugo de mora', 'Jugo de naranjilla', 'Jugo de maracuyá', 'Limonada']
            };
        }
    },

    async obtenerPreguntasCultura() {
        try {
            const doc = await db.collection('configuracion').doc('cultura_preguntas').get();
            let habilitado = true;
            if (doc.exists && doc.data()) {
                const data = doc.data();
                if (data.habilitado !== undefined) habilitado = (data.habilitado === true || data.habilitado === 'true');
                if (Array.isArray(data.preguntas) && data.preguntas.length > 0) {
                    try {
                        localStorage.setItem('cultura_preguntas_cache', JSON.stringify(data.preguntas));
                        localStorage.setItem('cultura_habilitada_global', habilitado ? 'true' : 'false');
                    } catch (e) { }
                    return { ok: true, preguntas: data.preguntas, habilitado: habilitado };
                }
            }

            // Intentar leer desde Google Sheets si no está en Firebase
            try {
                const sheetsRes = await this._jsonp({ accion: 'obtenerPreguntasCultura' });
                if (sheetsRes && Array.isArray(sheetsRes.preguntas) && sheetsRes.preguntas.length > 0) {
                    return { ok: true, preguntas: sheetsRes.preguntas, habilitado: habilitado };
                }
            } catch (errSheets) {
                console.warn("⚠️ No se pudo consultar preguntas desde Google Sheets:", errSheets);
            }

            // Intentar leer de cache local
            try {
                const cached = localStorage.getItem('cultura_preguntas_cache');
                if (cached) {
                    const parsed = JSON.parse(cached);
                    if (Array.isArray(parsed) && parsed.length > 0) return { ok: true, preguntas: parsed, habilitado: habilitado };
                }
            } catch (e) { }

            return {
                ok: true,
                habilitado: habilitado,
                preguntas: [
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
                ]
            };
        } catch (e) {
            console.error("Error al obtener preguntas de cultura:", e);
            return { error: e.message };
        }
    },

    async guardarPreguntasCultura(params) {
        try {
            const raw = params.preguntas;
            const preguntas = typeof raw === 'string' ? JSON.parse(raw) : raw;
            const dataToSet = {
                preguntas: preguntas,
                actualizadoEn: firebase.firestore.FieldValue.serverTimestamp()
            };
            if (params.habilitado !== undefined) {
                dataToSet.habilitado = (params.habilitado === true || params.habilitado === 'true');
            }

            // 1. Guardar en Firestore
            await db.collection('configuracion').doc('cultura_preguntas').set(dataToSet, { merge: true });

            // 2. Guardar en Google Sheets (Hoja CULTURA_PREGUNTAS)
            try {
                await this._servidor({
                    accion: 'guardarPreguntasCultura',
                    preguntas: typeof params.preguntas === 'string' ? params.preguntas : JSON.stringify(params.preguntas)
                });
            } catch (errSheets) {
                console.warn("⚠️ No se pudo sincronizar preguntas con Google Sheets:", errSheets);
            }

            // 3. Guardar en cache local
            try {
                localStorage.setItem('cultura_preguntas_cache', JSON.stringify(preguntas));
                if (dataToSet.habilitado !== undefined) {
                    localStorage.setItem('cultura_habilitada_global', dataToSet.habilitado ? 'true' : 'false');
                }
            } catch (e) { }

            return { ok: true, mensaje: "Banco de preguntas guardado en Google Sheets y Firebase" };
        } catch (e) {
            console.error("Error al guardar preguntas de cultura:", e);
            return { error: e.message };
        }
    },

    async toggleCulturaTcontrol(params) {
        try {
            const habilitado = (params.habilitado === true || params.habilitado === 'true');
            await db.collection('configuracion').doc('cultura_preguntas').set({
                habilitado: habilitado,
                actualizadoEn: firebase.firestore.FieldValue.serverTimestamp()
            }, { merge: true });

            try {
                localStorage.setItem('cultura_habilitada_global', habilitado ? 'true' : 'false');
            } catch (e) { }

            return { ok: true, habilitado: habilitado };
        } catch (e) {
            console.error("Error en toggleCulturaTcontrol:", e);
            return { ok: false, error: e.message };
        }
    },

    async toggleCulturaEmpleado(params) {
        try {
            const empleadoId = (params.empleadoId || params.id || "").toString().trim();
            if (!empleadoId) return { error: "ID de empleado no especificado" };
            const habilitado = (params.habilitado === true || params.habilitado === 'true');
            await db.collection('empleados').doc(empleadoId).set({
                cultura_habilitada: habilitado,
                cultura_activa: habilitado
            }, { merge: true });
            return { ok: true, empleadoId: empleadoId, habilitado: habilitado };
        } catch (e) {
            console.error("Error en toggleCulturaEmpleado:", e);
            return { ok: false, error: e.message };
        }
    },

    async obtenerConfiguracionWhatsApp() {
        try {
            const doc = await db.collection('configuracion').doc('whatsapp').get();
            if (doc.exists && doc.data()) {
                return { ok: true, config: doc.data() };
            }
            return { ok: true, config: null };
        } catch (e) {
            console.error("Error al obtener configuración de WhatsApp:", e);
            return { error: e.message };
        }
    },

    async guardarConfiguracionWhatsApp(params) {
        try {
            const config = typeof params.config === 'string' ? JSON.parse(params.config) : (params.config || params);
            await db.collection('configuracion').doc('whatsapp').set({
                ...config,
                actualizadoEn: firebase.firestore.FieldValue.serverTimestamp()
            }, { merge: true });

            try {
                const configParaSheets = { ...config };
                if (configParaSheets.imagenesPlantillas) {
                    delete configParaSheets.imagenesPlantillas;
                }
                await this._servidor({
                    accion: 'guardarConfiguracionWhatsApp',
                    config: JSON.stringify(configParaSheets)
                });
            } catch (errSheets) {
                console.warn("Aviso al sincronizar config WhatsApp con Sheets:", errSheets);
            }

            return { ok: true, mensaje: "Configuración de WhatsApp guardada con éxito" };
        } catch (e) {
            console.error("Error al guardar configuración de WhatsApp:", e);
            // Las reglas de Firestore exigen sesión de seguridad: sin ella se pide la contraseña y se avisa (antes se ocultaba el fallo)
            if (e && e.code === 'permission-denied') {
                try { if (window.SesionFirebase && window.SesionFirebase.pedirPorPermiso) window.SesionFirebase.pedirPorPermiso(); } catch (x) { }
                return { error: 'Tu sesión de seguridad no está activa. Confirma tu contraseña y vuelve a guardar.' };
            }
            return { error: e.message };
        }
    },

    async obtenerSupervisores() {
        const query = await db.collection('empleados').where('supervisor', '==', 'SI').get();
        return query.docs.map(doc => ({
            id: doc.id,
            nombre: doc.data().nombre
        }));
    },

    async agregarSupervisor(params) {
        const id = params.empleadoId;
        await db.collection('empleados').doc(id).update({ supervisor: 'SI' });
        return { ok: true };
    },

    async eliminarSupervisor(params) {
        const id = params.empleadoId;
        await db.collection('empleados').doc(id).update({ supervisor: 'NO' });
        return { ok: true };
    },

    async actualizarEmpleado(params) {
        const id = (params.empleadoId || params.id || '').toString().trim();
        if (!id) return { error: "Falta ID de empleado" };

        let updateData = {};
        if (params.datos && typeof params.datos === 'object') {
            updateData = { ...params.datos };
        } else if (params.campo) {
            updateData[params.campo] = params.valor;
        } else {
            const camposPermitidos = ['nombre', 'area', 'cargo', 'telefono', 'pin', 'supervisor', 'rol', 'activo', 'cultura_habilitada', 'cultura_activa', 'id_dispositivo', 'foto_url', 'fechaNacimiento'];
            camposPermitidos.forEach(k => {
                if (params[k] !== undefined) updateData[k] = params[k];
            });
        }

        if (Object.keys(updateData).length === 0) {
            return { error: "No se proporcionaron campos para actualizar" };
        }

        if (updateData.cultura_habilitada !== undefined) {
            updateData.cultura_activa = updateData.cultura_habilitada;
        }
        // La contraseña no se guarda en la ficha: si se escribió una nueva, la guarda el servidor (credAdmin).
        // Un valor cifrado (64 caracteres) es la contraseña que ya tenía: se ignora.
        if (updateData.pin !== undefined) {
            const pinNuevo = String(updateData.pin || '').trim();
            delete updateData.pin;
            if (pinNuevo && !/^[a-f0-9]{64}$/.test(pinNuevo)) {
                const srv = await this._credAdmin({ empleadoId: id, pinNuevo });
                if (srv.error) return { error: srv.error };
            }
            if (Object.keys(updateData).length === 0) return { ok: true, empleadoId: id, actualizados: ['contraseña'] };
        }
        // La regla de Firestore exige el campo id en el documento: se incluye siempre (es el mismo doc id)
        updateData.id = id;

        const sepEmp = _EP.separar(updateData);
        if (Object.keys(sepEmp.privado).length) await _EP.guardar(id, sepEmp.privado);
        await db.collection('empleados').doc(id).set(_EP.paraFicha(updateData), { merge: true });
        return { ok: true, empleadoId: id, actualizados: Object.keys(updateData) };
    },

    async eliminarEmpleadoDefinitivo(params) {
        let ids = [];
        if (params.empleadoIds) {
            ids = String(params.empleadoIds).split(',').map(s => s.trim()).filter(Boolean);
        } else if (params.empleadoId) {
            ids = [String(params.empleadoId).trim()];
        }

        if (ids.length === 0) return { error: "No se proporcionaron IDs para eliminar." };

        let count = 0;
        let detalles = [];

        for (const id of ids) {
            try {
                const docRef = db.collection('empleados').doc(id);
                const docSnap = await docRef.get();
                let nombre = docSnap.exists ? (docSnap.data().nombre || id) : id;
                await docRef.delete();
                count++;
                detalles.push({ id, nombre });
            } catch (e) {
                console.warn(`Error eliminando empleado ${id} en Firestore:`, e);
            }
        }

        let resSheets = null;
        try {
            resSheets = await this._servidor(params, 60000);
        } catch (e) {
            console.warn("Error en eliminación Sheets:", e);
        }

        const totalFinal = resSheets && resSheets.totalEliminados ? resSheets.totalEliminados : count;
        const detallesFinal = resSheets && resSheets.detalles ? resSheets.detalles : detalles;
        const msg = resSheets && resSheets.mensaje ? resSheets.mensaje : `Se eliminaron ${totalFinal} colaborador(es) de la base de datos.`;

        return {
            ok: true,
            totalEliminados: totalFinal,
            detalles: detallesFinal,
            mensaje: msg
        };
    },

    async desvincularColaborador(params) {
        const empId = params.empleadoId ? String(params.empleadoId).trim() : '';
        const empCedula = params.cedula ? String(params.cedula).trim() : '';
        const motivo = params.motivo || 'Desvinculación laboral';
        const fechaDesv = params.fechaDesvinculacion || new Date().toISOString().split('T')[0];
        const supervisor = params.supervisor || 'Supervisor';

        if (!empId && !empCedula) return { error: "No se proporcionó el ID o Cédula del colaborador." };

        // 1. Archivar y retirar de Firestore
        let empNombre = params.nombre || '';
        try {
            const docRef = db.collection('empleados').doc(empId);
            const docSnap = await docRef.get();
            if (docSnap.exists) {
                const data = docSnap.data();
                empNombre = empNombre || data.nombre || empId;
                await db.collection('empleados_desvinculados').doc(empId).set({
                    ...data,
                    desvinculado: true,
                    fechaDesvinculacion: fechaDesv,
                    motivoDesvinculacion: motivo,
                    desvinculadoPor: supervisor,
                    observaciones: params.observaciones || '',
                    timestampDesvinculacion: firebase.firestore.FieldValue.serverTimestamp()
                });
                await docRef.delete();
            } else {
                await db.collection('empleados_desvinculados').doc(empId).set({
                    id: empId,
                    cedula: empCedula,
                    nombre: empNombre || `Colaborador (${empId})`,
                    desvinculado: true,
                    fechaDesvinculacion: fechaDesv,
                    motivoDesvinculacion: motivo,
                    desvinculadoPor: supervisor,
                    observaciones: params.observaciones || '',
                    timestampDesvinculacion: firebase.firestore.FieldValue.serverTimestamp()
                }, { merge: true });
            }
        } catch (e) {
            console.warn("Aviso al archivar en Firestore:", e);
        }

        // 2. Ejecutar traslado atómico a la hoja DESVINCULADOS en Google Sheets
        let resSheets = null;
        try {
            resSheets = await this._servidor({
                accion: 'desvincularColaborador',
                empleadoId: empId,
                cedula: empCedula,
                nombre: empNombre,
                motivo: motivo,
                fechaDesvinculacion: fechaDesv,
                supervisor: supervisor,
                observaciones: params.observaciones || ''
            }, 90000);
        } catch (e) {
            console.warn("Aviso al ejecutar traslado a DESVINCULADOS en Google Sheets:", e);
            // Si la conexión con Sheets tarda o tiene timeout, Firestore ya archivó correctamente al colaborador
            return {
                ok: true,
                mensaje: `Colaborador ${empNombre || empId} desvinculado con éxito en el sistema. (La sincronización de respaldo en Google Sheets continúa en segundo plano).`,
                desvinculadoFirestore: true
            };
        }

        return resSheets || { ok: true, mensaje: "Colaborador desvinculado correctamente." };
    },

    async listarDesvinculados(params) {
        try {
            let resSheets = { ok: true, desvinculados: [] };
            try {
                resSheets = await this._servidor({ accion: 'listarDesvinculados' }, 30000);
            } catch (e) {
                console.warn("Sheets listarDesvinculados fallo, continuando con Firestore:", e);
            }

            let listaSheets = (resSheets && Array.isArray(resSheets.desvinculados)) ? resSheets.desvinculados : [];
            const idsMap = new Set(listaSheets.map(d => String(d.id || '').trim()));

            // También consultar Firestore: empleados_desvinculados
            try {
                const desvSnap = await db.collection('empleados_desvinculados').get();
                desvSnap.forEach(doc => {
                    const data = doc.data();
                    const docId = String(doc.id).trim();
                    if (!idsMap.has(docId)) {
                        listaSheets.push({
                            id: docId,
                            nombre: data.nombre || `Colaborador (${docId})`,
                            fechaDesvinculacion: data.fechaDesvinculacion || '',
                            motivo: data.motivoDesvinculacion || 'Desvinculación laboral',
                            supervisor: data.desvinculadoPor || 'Admin',
                            observaciones: data.observaciones || '',
                            registrosRespaldados: 'En Firestore'
                        });
                        idsMap.add(docId);
                    }
                });
            } catch (fsErr) {
                console.warn("Error leyendo empleados_desvinculados en Firestore:", fsErr);
            }

            return { ok: true, desvinculados: listaSheets };
        } catch (e) {
            console.error("Error al listar desvinculados:", e);
            return { ok: false, error: e.toString(), desvinculados: [] };
        }
    },

    async actualizarMasivoEmpleados(params) {
        try {
            if (!params.empleados) return { error: "No se proporcionaron datos de empleados" };
            const lista = typeof params.empleados === 'string' ? JSON.parse(params.empleados) : params.empleados;

            console.log(`⚡ Iniciando importación masiva y dinámica de ${lista.length} empleados...`);

            let batch = db.batch();
            let count = 0;
            let guardados = 0;
            const claves = [];   // contraseñas escritas en la carga: las guarda el servidor, no la ficha
            const privados = []; // [id, campos] del rol de pagos y la base de campo: van a empleados_privado

            for (const emp of lista) {
                if (!emp.id) continue;
                const docRef = db.collection('empleados').doc(emp.id.toString());

                // La regla de Firestore de "empleados" exige el campo id en el documento: sin él, ninguna
                // edición posterior se puede guardar (pasó con las fichas 2000–2017)
                const dataObj = { id: emp.id.toString() };

                // Mapear dinámicamente todas las propiedades recibidas
                for (const key in emp) {
                    if (emp.hasOwnProperty(key)) {
                        if (key === 'id') continue; // ya se puso arriba, como texto

                        let val = emp[key];

                        // Conversión de tipos segura
                        if (key === 'baseLat' || key === 'baseLng') {
                            if (val !== undefined && val !== null && val !== '') {
                                const num = Number(val);
                                if (!isNaN(num)) {
                                    dataObj[key] = num;
                                }
                            }
                        } else if (key === 'pin') {
                            const v = val !== undefined && val !== null ? val.toString().trim() : '';
                            if (v && !/^[a-f0-9]{64}$/.test(v)) claves.push({ empleadoId: dataObj.id, pinNuevo: v });
                        } else if (key === 'supervisor') {
                            dataObj[key] = val || 'NO';
                        } else if (key === 'activo') {
                            dataObj[key] = val || 'SI';
                        } else {
                            dataObj[key] = val !== undefined && val !== null ? val.toString() : '';
                        }
                    }
                }

                // Asegurar campos mínimos obligatorios por si no estuvieran presentes
                if (dataObj.activo === undefined) dataObj.activo = 'SI';
                if (dataObj.supervisor === undefined) dataObj.supervisor = 'NO';

                const sepMas = _EP.separar(dataObj);
                if (Object.keys(sepMas.privado).length) privados.push([dataObj.id, sepMas.privado]);
                batch.set(docRef, _EP.paraFicha(dataObj), { merge: true });
                count++;
                guardados++;

                if (count === 400) {
                    await batch.commit();
                    batch = db.batch();
                    count = 0;
                }
            }

            if (count > 0) {
                await batch.commit();
            }

            for (const par of privados) await _EP.guardar(par[0], par[1]);

            console.log(`✅ Importación masiva completada: ${guardados} empleados procesados.`);
            const res = { ok: true, procesados: guardados };
            if (claves.length > 20) {
                res.avisoClaves = `No se cargaron las ${claves.length} contraseñas del archivo: cada colaborador creará la suya al ingresar.`;
            } else if (claves.length) {
                const fallidas = [];
                for (const c of claves) {
                    const r = await this._credAdmin(c);
                    if (r.error) fallidas.push(c.empleadoId);
                }
                if (fallidas.length) res.avisoClaves = `No se guardó la contraseña de: ${fallidas.join(', ')}. Pueden crearla al ingresar o restablecerla desde el Directorio.`;
            }
            if (res.avisoClaves && typeof window.mostrarToast === 'function') window.mostrarToast(res.avisoClaves, 'warning');
            return res;
        } catch (error) {
            console.error("🔥 Error en actualizarMasivoEmpleados:", error);
            return { error: error.message || error.toString() };
        }
    },

    async resetearPinesTodosLosEmpleados(params = {}) {
        try {
            console.log("🔄 Iniciando restablecimiento de contraseñas de todos los empleados...");
            // Las contraseñas las borra el servidor (hoja privada + fichas); solo el Admin Master, y la suya se conserva
            const srv = await this._credAdmin({ todos: true });
            if (srv.error) return { ok: false, error: srv.error };
            const totalActualizados = srv.empleadosAfectados || 0;

            // Si se solicitó desvincular dispositivos, limpiar colección de dispositivos
            if (params.desvincularDispositivos) {
                try {
                    const querySnap = await db.collection('empleados').get();
                    let batch = db.batch();
                    let count = 0;
                    for (const doc of querySnap.docs) {
                        batch.update(doc.ref, { deviceToken: "" });
                        if (++count === 400) { await batch.commit(); batch = db.batch(); count = 0; }
                    }
                    if (count > 0) await batch.commit();
                } catch (e) {
                    console.warn("Aviso al desvincular teléfonos:", e);
                }
                try {
                    const dispSnap = await db.collection('dispositivos').get();
                    let dispBatch = db.batch();
                    let dispCount = 0;
                    for (const doc of dispSnap.docs) {
                        dispBatch.delete(doc.ref);
                        dispCount++;
                        if (dispCount === 400) {
                            await dispBatch.commit();
                            dispBatch = db.batch();
                            dispCount = 0;
                        }
                    }
                    if (dispCount > 0) {
                        await dispBatch.commit();
                    }
                } catch (e) {
                    console.warn("Aviso al limpiar dispositivos:", e);
                }
            }

            // Sincronizar con Google Sheets (dual write)
            try {
                this._servidor({ accion: 'resetearPinesEmpleados' }).catch(e => console.warn('Reseteo en la hoja:', e.message || e));
            } catch (e) {
                console.warn("Aviso al sincronizar reseteo con Sheets:", e);
            }

            console.log(`✅ Contraseñas restablecidas para ${totalActualizados} empleados.`);
            return {
                ok: true,
                mensaje: srv.mensaje || `Se restablecieron las contraseñas de ${totalActualizados} empleados.`,
                empleadosAfectados: totalActualizados
            };
        } catch (error) {
            console.error("🔥 Error en resetearPinesTodosLosEmpleados:", error);
            return { error: error.message || error.toString() };
        }
    },

    async obtenerListaCatering() {
        try {
            const hoy = new Date();
            const hoyStr = this._hoyStr(hoy);

            // 1. Obtener todos los registros de ENTRADA y SOLO_ALMUERZO de hoy
            const regSnap = await db.collection('registros')
                .where('fecha', '==', hoyStr)
                .where('tipo', 'in', ['ENTRADA', 'SOLO_ALMUERZO'])
                .get();

            // 2. Obtener consumos de hoy
            const conSnap = await db.collection('consumo_almuerzos')
                .where('fecha', '==', hoyStr)
                .get();

            const consumidosIds = new Set(conSnap.docs.map(doc => doc.data().empleadoId));

            const empleadosList = [];
            for (const doc of regSnap.docs) {
                const data = doc.data();

                // Normalización de valor de almuerzo
                const valorAlmuerzo = (data.almuerzo || "").toString().toUpperCase().trim();
                const quiereAlmuerzo = valorAlmuerzo === "SI" || valorAlmuerzo === "SÍ";

                if (quiereAlmuerzo) {
                    const empDoc = await db.collection('empleados').doc(data.empleadoId).get();
                    if (empDoc.exists) {
                        const empData = empDoc.data();
                        empleadosList.push({
                            id: data.empleadoId,
                            nombre: empData.nombre,
                            area: empData.area,
                            foto_url: empData.foto_url,
                            hora_entrada: data.hora,
                            consumido: consumidosIds.has(data.empleadoId)
                        });
                    }
                }
            }
            return { empleados: empleadosList };
        } catch (e) {
            return { error: e.message };
        }
    },

    async marcarAlmuerzoConsumido(params) {
        const id = params.empleadoId;
        const nombre = params.nombre;
        const hoy = new Date();
        const hoyStr = this._hoyStr(hoy);

        const uniqueId = `${id}_${hoyStr}`;
        await db.collection('consumo_almuerzos').doc(uniqueId).set({
            empleadoId: id,
            nombre: nombre,
            fecha: hoyStr,
            timestamp: firebase.firestore.FieldValue.serverTimestamp(),
            hora: hoy.toLocaleTimeString('es-EC', { hour: '2-digit', minute: '2-digit', second: '2-digit' })
        });
        return { ok: true };
    },

    async crearSolicitudInvitado(params) {
        try {
            const ahora = new Date();
            const hoyStr = this._hoyStr(ahora);
            const fechaTarget = params.fecha || hoyStr;
            const esParaHoy = (fechaTarget === hoyStr);
            const minActual = ahora.getHours() * 60 + ahora.getMinutes();

            const tipoSolicitud = (params.tipoSolicitud || 'ALMUERZO_EXTRA').toUpperCase();
            const subtipo = (params.subtipo || tipoSolicitud).toUpperCase();

            // 0. Validar que no sea fecha en el pasado
            if (fechaTarget < hoyStr) {
                return { ok: false, error: "No es posible registrar solicitudes para fechas pasadas." };
            }

            // Ficha del solicitante (Taller y Sup. Admin se deciden con lo guardado en Firestore, no con lo que manda la app)
            let dataEmp = null;
            if (params.empleadoId && typeof db !== 'undefined' && db) {
                try {
                    const empDoc = await db.collection('empleados').doc(params.empleadoId.toString()).get();
                    if (empDoc.exists) dataEmp = empDoc.data() || {};
                } catch (eDoc) {
                    console.warn("Aviso leyendo la ficha del solicitante:", eDoc);
                }
            }
            const esSupAdmin = String(params.empleadoId || '') === '1058'
                || (dataEmp && (String(dataEmp.supervisor || '') + ' ' + String(dataEmp.rol || '')).toUpperCase().includes('ADMIN'));

            // 1. Validaciones de horario límite (RIGEN ÚNICAMENTE SI LA SOLICITUD ES PARA EL MISMO DÍA)
            if (esParaHoy) {
                if (tipoSolicitud === 'ALMUERZO_EXTRA' || subtipo === 'ALMUERZO_EXTRA') {
                    // Hasta las 09:30 (570); los Sup. Admin hasta las 11:00 (660)
                    const limite = esSupAdmin ? 660 : 570;
                    if (minActual > limite) {
                        return { ok: false, error: `Las solicitudes de Almuerzo Extra para hoy cerraron a las ${esSupAdmin ? '11:00' : '09:30'}. Puede programar su solicitud anticipada seleccionando una fecha futura.` };
                    }
                } else if (subtipo === 'REFRIGERIO_SANDUCHE' || (tipoSolicitud === 'REFRIGERIO' && !subtipo.includes('GALLETA'))) {
                    // Sánduches máximo hasta las 08:40 (8 * 60 + 40 = 520)
                    if (minActual > 520) {
                        return { ok: false, error: "Las solicitudes de sánduches para el mismo día cerraron a las 08:40. Para hoy puede solicitar Break con galletas de TCONTROL, o seleccionar una fecha futura para sánduches." };
                    }
                }
            }

            // 1.1 Validación de exclusión de usuarios de Taller
            const infoAreaCargo = ((params.empleadoArea || '') + ' ' + (params.cargo || '')).toUpperCase()
                .normalize("NFD").replace(/[\u0300-\u036f]/g, "");
            if (infoAreaCargo.includes('TALLER')) {
                return { ok: false, error: "Esta opción no está disponible para personal del área de Taller." };
            }

            if (dataEmp) {
                const docAreaCargo = ((dataEmp.area || '') + ' ' + (dataEmp.cargo || '')).toUpperCase()
                    .normalize("NFD").replace(/[\u0300-\u036f]/g, "");
                if (docAreaCargo.includes('TALLER')) {
                    return { ok: false, error: "Esta opción no está disponible para personal del área de Taller." };
                }
            }

            const cantidad = parseInt(params.cantidad) || 1;
            const invitado = (params.invitado || 'Invitado').trim();
            const empresa = (params.empresa || 'TCONTROL').trim();
            const empleadoId = String(params.empleadoId || '').trim();
            const empleadoNombre = (params.empleadoNombre || 'Colaborador').trim();
            const empleadoArea = (params.empleadoArea || '').trim();
            const horaServicio = (params.horaServicio || '').trim();
            const observaciones = (params.observaciones || '').trim();

            // Refrigerios: solo para el anfitrión y sus invitados (al menos un invitado; máximo invitados + 1)
            const esAlmuerzoExtra = (tipoSolicitud === 'ALMUERZO_EXTRA' || subtipo === 'ALMUERZO_EXTRA');
            let cantidadInvitados = parseInt(params.cantidadInvitados, 10);
            const incluyeAnfitrion = params.incluyeAnfitrion === true || params.incluyeAnfitrion === 'true';
            if (!esAlmuerzoExtra) {
                if (!(cantidadInvitados >= 1)) {
                    return { ok: false, error: "Los refrigerios son solo para el anfitrión y sus invitados: indique cuántos invitados atiende." };
                }
                if (cantidad !== cantidadInvitados + (incluyeAnfitrion ? 1 : 0)) {
                    return { ok: false, error: "La cantidad de refrigerios debe ser igual a sus invitados" + (incluyeAnfitrion ? " más usted." : ".") };
                }
            }

            // Almuerzo extra: ticket para el invitado, válido solo el día de la visita (ticket_almuerzo.html?t=...)
            const telInvitado = String(params.invitadoTelefono || '').replace(/\D/g, '');
            let ticket = '', codigoTicket = '';
            if (esAlmuerzoExtra) {
                const az = 'abcdefghijkmnpqrstuvwxyz23456789';
                const rnd = n => { const b = new Uint8Array(n); crypto.getRandomValues(b); return Array.from(b, x => az[x % az.length]).join(''); };
                ticket = rnd(20);
                codigoTicket = 'A-' + rnd(4).toUpperCase();
            }

            const horaActualStr = `${String(ahora.getHours()).padStart(2, '0')}:${String(ahora.getMinutes()).padStart(2, '0')}:${String(ahora.getSeconds()).padStart(2, '0')}`;

            // Construir observaciones con trazabilidad de área y hora estimada
            let obsCompleta = observaciones;
            if (horaServicio) obsCompleta = obsCompleta ? `${obsCompleta} [Hora req: ${horaServicio}]` : `[Hora req: ${horaServicio}]`;
            if (empleadoArea) obsCompleta = obsCompleta ? `${obsCompleta} [Área: ${empleadoArea}]` : `[Área: ${empleadoArea}]`;
            if (empleadoNombre && !invitado.toLowerCase().includes(empleadoNombre.toLowerCase())) {
                obsCompleta = obsCompleta ? `${obsCompleta} (Sol: ${empleadoNombre})` : `(Sol: ${empleadoNombre})`;
            }

            // 2. Registro exclusivo en Firestore (disponibilidad instantánea, sin latencia ni cuotas de Sheets)
            const idDoc = `inv_${fechaTarget.replace(/-/g, '')}_${horaActualStr.replace(/:/g, '')}_${empleadoId || 'ext'}_${Math.random().toString(36).slice(2, 6)}`;
            const dataFirestore = {
                id: idDoc,
                fecha: fechaTarget,
                hora: horaActualStr,
                tipoSolicitud: tipoSolicitud,
                subtipo: subtipo,
                cantidad: cantidad,
                invitado: invitado,
                empresa: empresa,
                empleadoId: empleadoId,
                empleadoNombre: empleadoNombre,
                empleadoArea: empleadoArea,
                horaServicio: horaServicio,
                observaciones: observaciones,
                observacionesCompletas: obsCompleta,
                estado: 'SOLICITADO',
                creadoPor: params.creadoPor || 'USUARIO',
                ...(esAlmuerzoExtra ? { ticket, codigoTicket, invitadoTelefono: telInvitado } : { cantidadInvitados, incluyeAnfitrion }),
                timestamp: firebase.firestore.FieldValue.serverTimestamp()
            };

            await db.collection('solicitudes_invitados').doc(idDoc).set(dataFirestore);

            return { ok: true, mensaje: "Solicitud registrada con éxito", data: dataFirestore };
        } catch (error) {
            console.error("🔥 Error en crearSolicitudInvitado:", error);
            return { ok: false, error: error.message };
        }
    },

    async obtenerSolicitudesInvitados(params = {}) {
        try {
            let query = db.collection('solicitudes_invitados');
            if (params.empleadoId) {
                query = query.where('empleadoId', '==', String(params.empleadoId).trim());
            } else if (params.fecha) {
                query = query.where('fecha', '==', params.fecha);
            }
            const snap = await query.get();
            let docs = [];
            snap.forEach(d => {
                docs.push({ id: d.id, ...d.data() });
            });
            if (params.fecha && params.empleadoId) {
                docs = docs.filter(d => d.fecha === params.fecha);
            } else if (params.fechaDesde) {
                docs = docs.filter(d => (d.fecha || '') >= params.fechaDesde);
            }
            // Ordenar por fecha asc, hora asc
            docs.sort((a, b) => (a.fecha || '').localeCompare(b.fecha || '') || (b.hora || '').localeCompare(a.hora || ''));
            return { ok: true, solicitudes: docs };
        } catch (error) {
            console.error("Error en obtenerSolicitudesInvitados:", error);
            return { ok: false, error: this._mensajeError(error), solicitudes: [] };   // sin sesión: pide la contraseña
        }
    },

    async actualizarEstadoSolicitudInvitado(params) {
        try {
            const id = params.id;
            if (!id) return { ok: false, error: "ID de solicitud no provisto" };
            const nuevoEstado = params.estado || 'CONFIRMADO';
            await db.collection('solicitudes_invitados').doc(id).update({
                estado: nuevoEstado,
                actualizadoPor: params.actualizadoPor || 'Supervisor',
                fechaActualizacion: new Date().toISOString()
            });
            return { ok: true, mensaje: "Estado actualizado correctamente" };
        } catch (error) {
            console.error("Error en actualizarEstadoSolicitudInvitado:", error);
            return { ok: false, error: error.message };
        }
    },

    async eliminarSolicitudInvitado(params) {
        try {
            const id = params.id;
            if (!id) return { ok: false, error: "ID no provisto" };

            let fecha = params.fecha || '';
            let invitado = params.invitado || params.nombre || '';
            let empleadoId = params.empleadoId || params.supervisorId || '';

            // 1. Si es ID de Firestore, obtener datos para sincronizar borrado con Sheets y luego eliminar
            if (db && !id.startsWith('sheet_extra_')) {
                try {
                    const docRef = db.collection('solicitudes_invitados').doc(id);
                    const docSnap = await docRef.get();
                    if (docSnap.exists) {
                        const data = docSnap.data() || {};
                        fecha = fecha || data.fecha || '';
                        invitado = invitado || data.invitado || '';
                        empleadoId = empleadoId || data.empleadoId || '';
                    }
                    await docRef.delete();
                } catch (eDoc) {
                    console.warn("Aviso eliminando en Firestore:", eDoc);
                }
            }

            // 2. Eliminar de la hoja ALMUERZOS_EXTRA en Google Sheets
            let sheetsResult = null;
            try {
                sheetsResult = await this._servidor({
                    accion: 'eliminarAlmuerzoExtra',
                    fecha: fecha,
                    nombre: invitado,
                    invitado: invitado,
                    supervisorId: empleadoId,
                    filaIndex: params.filaIndex || ''
                });
                if (sheetsResult && !sheetsResult.ok) {
                    console.warn("⚠️ Respuesta de Google Sheets al eliminar:", sheetsResult);
                }
            } catch (eSheet) {
                console.warn("Aviso eliminando en Sheets:", eSheet);
                sheetsResult = { ok: false, error: eSheet.message || eSheet.toString() };
            }

            // 3. Limpiar de la caché local de Almuerzos Extras para evitar que reaparezca tras recarga
            try {
                const CACHE_KEY = 'tcontrol_almuerzos_extra_cache_v2';
                const storedAlm = localStorage.getItem(CACHE_KEY);
                if (storedAlm) {
                    const parsed = JSON.parse(storedAlm);
                    if (parsed && Array.isArray(parsed.almuerzos)) {
                        parsed.almuerzos = parsed.almuerzos.filter(ae => {
                            if (params.filaIndex && ae.filaIndex === params.filaIndex) return false;
                            const fStr = String(ae.fecha || '').slice(0, 10);
                            const nStr = String(ae.nombre || '').toLowerCase();
                            const invStr = String(invitado || '').toLowerCase();
                            if (fStr === fecha && (nStr.includes(invStr) || invStr.includes(nStr))) return false;
                            return true;
                        });
                        localStorage.setItem(CACHE_KEY, JSON.stringify(parsed));
                    }
                }
            } catch (eCache) { }

            if (sheetsResult && sheetsResult.error) {
                return {
                    ok: true,
                    alertaSheets: true,
                    errorSheets: sheetsResult.error,
                    mensaje: "Eliminado de Firestore, pero en Sheets: " + sheetsResult.error
                };
            }

            return { ok: true, mensaje: "Solicitud eliminada de Firestore y ALMUERZOS_EXTRA", sheetsResult: sheetsResult };
        } catch (error) {
            console.error("Error en eliminarSolicitudInvitado:", error);
            return { ok: false, error: error.message };
        }
    },

    // Fase de la carga del panel para la interfaz (barra de progreso y textos del loader)
    _faseCarga(fase, texto) {
        try { window.dispatchEvent(new CustomEvent('progresoCargaPanel', { detail: { fase, texto } })); } catch (e) { }
    },

    async obtenerDatosSupervisor(params = {}) {
        try {
            const hoy = new Date();
            const hoyStr = this._hoyStr(hoy);

            await this.cargarAjustesDescanso();

            // 1. Empleados (activos e inactivos)
            this._faseCarga('empleados', 'Cargando colaboradores…');
            const empSnap = await db.collection('empleados').get();
            const privadosMap = await _EP.todos();   // rol de pagos y base de campo (solo gestores con sesión)
            const empleadosMap = {};
            const empleadosEliminadosMap = {};
            empSnap.forEach(doc => {
                const data = _EP.mezclar(doc.data(), privadosMap[doc.id]);
                const valAct = String(data.activo || '').trim().toUpperCase();
                const valEst = String(data.estado || '').trim().toUpperCase();
                const esInactivo = (valAct === 'NO' || valAct === 'FALSE' || data.activo === false || valEst === 'INACTIVO');
                const esActivo = !esInactivo;
                const item = {
                    ...data,
                    id: doc.id,
                    activo: esActivo ? 'SI' : 'NO',
                    estado: esActivo ? 'ACTIVO' : 'INACTIVO',
                    registros: [],
                    entradaHoy: false,
                    salidaHoy: false
                };
                if (esActivo) {
                    empleadosMap[doc.id] = item;
                } else {
                    empleadosEliminadosMap[doc.id] = {
                        ...item,
                        nombre: data.nombre || `Colaborador (${doc.id})`,
                        area: data.area || 'Inactivo',
                        cargo: data.cargo || 'Inactivo',
                        esEliminado: true
                    };
                }
            });

            // 1.2 Empleados Desvinculados en Firestore
            try {
                const desvSnap = await db.collection('empleados_desvinculados').get();
                desvSnap.forEach(doc => {
                    const d = doc.data();
                    const dId = String(doc.id).trim();
                    if (!empleadosMap[dId] && !empleadosEliminadosMap[dId]) {
                        empleadosEliminadosMap[dId] = {
                            ...d,
                            id: dId,
                            nombre: d.nombre || `Colaborador (${dId})`,
                            area: d.area || 'Desvinculado',
                            cargo: d.cargo || 'Desvinculado',
                            esEliminado: true,
                            esDesvinculado: true,
                            fecha_salida: d.fechaDesvinculacion || '',
                            motivo_salida: d.motivoDesvinculacion || 'Desvinculado',
                            desvinculadoPor: d.desvinculadoPor || '',
                            activo: 'NO',
                            estado: 'INACTIVO',
                            registros: [],
                            entradaHoy: false,
                            salidaHoy: false
                        };
                    }
                });
            } catch (errDesv) {
                console.warn("Aviso: No se pudo leer empleados_desvinculados en obtenerDatosSupervisor:", errDesv);
            }

            // 2. Caching de Registros para reducir lecturas (Ahorro crítico de Firebase)
            const limite = new Date();
            limite.setDate(limite.getDate() - 60);
            const limiteStr = this._hoyStr(limite);

            const CACHE_KEY = 'tcontrol_registros_cache_v1';
            let cacheData = { registros: {}, lastSync: null };
            try {
                const stored = localStorage.getItem(CACHE_KEY);
                if (stored) cacheData = JSON.parse(stored);
            } catch (e) { console.warn("Error leyendo caché:", e); }

            let query = db.collection('registros');

            // Si hay caché reciente (de hoy), solo traemos datos desde ayer para atrapar cambios recientes
            // Si el administrador necesita forzar recarga total, puede limpiar caché local o hacer refresh duro
            const ayer = new Date();
            ayer.setDate(ayer.getDate() - 1);
            const ayerStr = this._hoyStr(ayer);

            // Siempre todo lo que hay en Firestore (60 días): solo guarda lo aún no archivado (uno o dos días,
            // pocos cientos de documentos). Antes, con caché, solo se pedía "desde ayer" por TIMESTAMP: una
            // marcación agregada o corregida hoy para un día anterior (p. ej. la salida de "Sin salida" desde
            // Gestionar) no se volvía a leer y, al recargar, el día volvía a "Por regularizar" hasta archivar.
            console.log("📥 Obteniendo registros de Firestore (no archivados, últimos 60 días):", limiteStr, cacheData.lastSync ? '' : '(sin caché)');
            query = query.where('timestamp', '>=', firebase.firestore.Timestamp.fromDate(new Date(limiteStr + 'T00:00:00')));
            cacheData.registros = {};   // lo leído reemplaza la caché: no quedan copias de registros ya archivados o borrados

            this._faseCarga('registros', 'Cargando marcaciones recientes…');
            const regSnap = await query.get();

            // Combinar registros obtenidos con el caché
            regSnap.forEach(doc => {
                const docData = this._processDoc(doc.id, doc.data());
                if (docData) {
                    cacheData.registros[doc.id] = docData;
                }
            });

            // Limpiar caché de registros más antiguos que 60 días para liberar memoria
            const allRegistros = Object.values(cacheData.registros).filter(r => r.fecha >= limiteStr);

            // Guardar caché actualizado
            try {
                let cacheToSave = { registros: {}, lastSync: new Date().toISOString() };
                allRegistros.forEach(r => cacheToSave.registros[r.id] = r);
                localStorage.setItem(CACHE_KEY, JSON.stringify(cacheToSave));
            } catch (e) { console.warn("Error guardando caché (posible límite de localStorage):", e); }

            // 2.5 Caching y obtención de Registros Archivados en Sheets (Con soporte IndexedDB para > 5MB)
            this._faseCarga('historico', 'Leyendo el histórico guardado…');
            const CACHE_ARCHIVADOS_KEY = 'tcontrol_archivados_cache_v2';
            let archivadosData = { registros: [], lastSync: null };

            // 1. Intentar leer de IndexedDB primero (soporta los 12MB completos sin límite de cuota)
            try {
                const idbArch = await this._leerIDB('tcontrol_archivados_cache_idb');
                if (idbArch && Array.isArray(idbArch.registros) && idbArch.registros.length > 0) {
                    archivadosData = idbArch;
                    this._cacheArchivadosMemoria = idbArch.registros;
                    console.log(`⚡ ${idbArch.registros.length} registros archivados cargados desde IndexedDB`);
                }
            } catch (e) { console.warn("Error leyendo IndexedDB archivados:", e); }

            // 2. Si no estaba en IndexedDB, fallback a memoria o localStorage
            if (!archivadosData.registros || archivadosData.registros.length === 0) {
                if (this._cacheArchivadosMemoria && this._cacheArchivadosMemoria.length > 0) {
                    archivadosData.registros = this._cacheArchivadosMemoria;
                } else {
                    try {
                        const storedArch = localStorage.getItem(CACHE_ARCHIVADOS_KEY);
                        if (storedArch) archivadosData = JSON.parse(storedArch);
                    } catch (e) { console.warn("Error leyendo caché archivados localStorage:", e); }
                }
            }

            const horasArchivados = archivadosData.lastSync ? (new Date() - new Date(archivadosData.lastSync)) / (1000 * 60 * 60) : 999;
            // Una sola descarga completa a la vez (tarda 1-2 min fuera de la oficina): las llamadas
            // simultáneas (refresco automático, guardados seguidos) esperan la misma
            const _fetchArchivados = () => {
                if (!this._promesaArchivados) {
                    window._sincronizandoHistorico = true;
                    this._faseCarga('historico_inicio', 'Actualizando histórico…');
                    this._promesaArchivados = _descargarArchivados().finally(() => {
                        this._promesaArchivados = null;
                        window._sincronizandoHistorico = false;
                        this._faseCarga('historico_fin', '');
                    });
                }
                return this._promesaArchivados;
            };
            const _descargarArchivados = async () => {
                try {
                    // Timeout de 75 segundos con reintentos para soportar respuestas pesadas de Sheets (~12MB)
                    const resJson = await this._obtenerRegistrosArchivados({}, 2, 75000);
                    if (resJson && resJson.ok && resJson.registros) {
                        this._cacheArchivadosMemoria = resJson.registros;
                        archivadosData.registros = resJson.registros;
                        archivadosData.lastSync = new Date().toISOString();
                        
                        // Guardar en IndexedDB (sin límite de 5MB)
                        try {
                            await this._guardarIDB('tcontrol_archivados_cache_idb', { registros: resJson.registros, lastSync: archivadosData.lastSync });
                            console.log(`✅ Registros archivados de Sheets (${resJson.registros.length}) guardados en IndexedDB.`);
                        } catch (e) {
                            console.warn("Aviso guardando en IndexedDB:", e);
                        }

                        // Guardar un subconjunto reciente en localStorage como respaldo
                        try {
                            const regsRecientes = [...resJson.registros].sort((a, b) => (b.fecha || '').localeCompare(a.fecha || '')).slice(0, 2500);
                            localStorage.setItem(CACHE_ARCHIVADOS_KEY, JSON.stringify({ registros: regsRecientes, lastSync: archivadosData.lastSync }));
                        } catch (e) { }

                        // Notificar a la interfaz que los datos históricos completos están listos
                        window.dispatchEvent(new CustomEvent('archivadosActualizados', { detail: { registros: resJson.registros } }));
                    }
                } catch (e) {
                    console.warn("Aviso en _fetchArchivados:", e);
                }
            };

            // NUNCA congelar la pantalla del supervisor esperando el histórico completo (26 mil registros, hasta
            // 2 min fuera de la oficina). Tras guardar algo (force) no hace falta: Firestore se lee completo y las
            // ediciones de archivados ya refrescan la caché de ese colaborador (_refrescarCacheArchivados).
            // "Actualizar todo" (forceSheets) lo renueva en segundo plano y el panel se redibuja al terminar.
            if (params.forceSheets || params.forceAll) {
                console.log("🔄 Actualizando registros archivados en segundo plano...");
                _fetchArchivados();
            } else if (!archivadosData.registros || archivadosData.registros.length === 0 || horasArchivados > 24) {
                console.log("🔄 Sincronizando registros archivados de Sheets en segundo plano...");
                _fetchArchivados(); // En segundo plano, la interfaz abre de inmediato
            }

            // 2.6 Caching y obtención de Almuerzos Extras
            const CACHE_ALMUERZOS_EXTRA_KEY = 'tcontrol_almuerzos_extra_cache_v2';
            let almuerzosExtraData = { almuerzos: [], lastSync: null };
            try {
                const storedAlm = localStorage.getItem(CACHE_ALMUERZOS_EXTRA_KEY);
                if (storedAlm) almuerzosExtraData = JSON.parse(storedAlm);
            } catch (e) { console.warn("Error leyendo caché almuerzos extras:", e); }

            const horasAlmuerzos = almuerzosExtraData.lastSync ? (new Date() - new Date(almuerzosExtraData.lastSync)) / (1000 * 60 * 60) : 999;
            const _fetchAlmuerzosExtra = async () => {
                try {
                    const resJson = await this._jsonp({ accion: 'obtenerAlmuerzosExtra' }, 0, 1, 6000);
                    if (resJson && resJson.ok && resJson.almuerzos) {
                        almuerzosExtraData.almuerzos = resJson.almuerzos;
                        almuerzosExtraData.lastSync = new Date().toISOString();
                        try {
                            localStorage.setItem(CACHE_ALMUERZOS_EXTRA_KEY, JSON.stringify(almuerzosExtraData));
                            console.log("✅ Almuerzos extras de Sheets actualizados en caché.");
                        } catch (e) { }
                    }
                } catch (e) { /* Fallback transparente a datos de caché */ }
            };

            if (params.force || params.forceSheets || params.forceAll) {
                console.log("📥 Forzando actualización de almuerzos extras de Sheets...");
                await _fetchAlmuerzosExtra();
            } else if (!almuerzosExtraData.almuerzos || almuerzosExtraData.almuerzos.length === 0 || horasAlmuerzos > 1) {
                console.log("🔄 Sincronizando almuerzos extras de Sheets en segundo plano...");
                _fetchAlmuerzosExtra(); // En segundo plano, la interfaz abre de inmediato
            }

            // 2.7 Días hábiles sin ningún registro en ninguna fuente. Pasa cuando el panel ya archivó días
            // (se borran de Firebase) y la caché del histórico es anterior a ese archivado (se renueva cada
            // 24 h) o su actualización falló: el período quedaba con días vacíos y casi todo el personal
            // aparecía "Por regularizar" por inasistencia. Si hay huecos, se actualiza el histórico ahora.
            // Se mide por personas con ENTRADA en el día (los registros sueltos de justificaciones o vacaciones
            // con fecha pasada no cuentan): un día hábil con menos de la cuarta parte de un día normal es un hueco.
            const diasSinDatos = () => {
                const entradas = {};
                const sumar = (f, eid, tipo) => {
                    if (!f || !eid || String(tipo || '').toUpperCase() !== 'ENTRADA') return;
                    (entradas[f] = entradas[f] || new Set()).add(String(eid));
                };
                (archivadosData.registros || []).forEach(r => sumar(this._normFecha(r.fecha), r.empleadoId || r.id_empleado, r.tipo));
                allRegistros.forEach(r => sumar(r.fecha, r.empleadoId || r.id_empleado || String(r.id || '').split('_')[0], r.tipo));
                const dias = [];
                const d = new Date(limiteStr + 'T12:00:00');
                const hoyStr = this._hoyStr(new Date());
                while (this._hoyStr(d) < hoyStr) {
                    const dow = d.getDay();
                    if (dow !== 0 && dow !== 6) { const f = this._hoyStr(d); dias.push([f, entradas[f] ? entradas[f].size : 0]); }
                    d.setDate(d.getDate() + 1);
                }
                const llenos = dias.map(x => x[1]).filter(n => n > 0).sort((a, b) => a - b);
                const mediana = llenos.length ? llenos[Math.floor(llenos.length / 2)] : 0;
                return dias.filter(([, n]) => n < Math.max(1, mediana * 0.25)).map(([f]) => f);
            };
            let huecos = diasSinDatos();
            // Solo los huecos posteriores al último día archivado indican una caché vieja (un feriado
            // dentro del histórico también queda vacío y no debe forzar nada)
            const calcUltimoArchivado = () => (archivadosData.registros || []).reduce((m, r) => { const f = this._normFecha(r.fecha); return f && f > m ? f : m; }, '');
            let ultimoArchivado = calcUltimoArchivado();
            // Para detectar la caché vieja no sirve la fecha máxima: el histórico trae vacaciones y permisos con
            // fecha futura, y un día archivado a medias tiene algunas filas. Cuenta el último día pasado con
            // entradas normales (no es hueco): un hueco posterior es un archivado que la caché aún no tiene.
            const hoyHuecos = this._hoyStr(new Date());
            const setHuecos = new Set(huecos);
            const ultimoDiaCompleto = (archivadosData.registros || []).reduce((m, r) => {
                const f = this._normFecha(r.fecha);
                return f && f > m && f < hoyHuecos && !setHuecos.has(f) && String(r.tipo || '').toUpperCase() === 'ENTRADA' ? f : m;
            }, '');
            // No se espera la descarga (1-2 min, o varios si cae al respaldo de Sheets): el panel abre con lo
            // que hay, esos días no cuentan como inasistencia y al terminar 'archivadosActualizados' lo redibuja.
            if (huecos.some(f => f > ultimoDiaCompleto) && horasArchivados > 0.25) {
                console.warn(`⚠️ Faltan datos de ${huecos.filter(f => f > ultimoDiaCompleto).join(', ')} en la caché del histórico. Actualizando en segundo plano...`);
                _fetchArchivados();
            }
            // Los días que siguen vacíos no se cuentan como inasistencia de todo el personal (ver supervisor_core)
            window._diasSinDatosAsistencia = new Set(huecos);
            if (huecos.length) console.warn('Días hábiles sin ningún registro (no se cuentan como inasistencia):', huecos.join(', '));

            const archivadosNorm = archivadosData.registros.map(reg => {
                const normR = {
                    id: reg.id || `arch_${reg.empleadoId}_${reg.fecha}_${reg.tipo}`,
                    empleadoId: String(reg.empleadoId || reg.id_empleado || '').trim(),
                    fecha: this._normFecha(reg.fecha),
                    tipo: (reg.tipo || '').toUpperCase(),
                    hora: this._limpiarHora(reg.hora),
                    almuerzo: reg.almuerzo || '',
                    modo: reg.modo || 'OFICINA',
                    lat: reg.lat || '',
                    lng: reg.lng || '',
                    dispositivo: reg.dispositivo || '',
                    timestamp: reg.timestamp || '',
                    // Mapear campos de Sheets → campos estándar
                    razon_salida: reg.razon_salida || reg.razonSalidaTemprana || '',
                    quien_justifica: reg.quien_justifica || reg.quienJustifica || '',
                    razon_entrada_tardia: reg.razon_entrada_tardia || reg.razonEntradaTardia || '',
                    quien_justifica_entrada: reg.quien_justifica_entrada || reg.quienJustificaEntrada || '',
                    tipo_salida: reg.tipo_salida || reg.tipoSalida || '',
                    razon_permiso: reg.razon_permiso || reg.razonPermiso || '', cliente_visita: reg.cliente_visita || '',
                    horasExtra: reg.horasExtra || '',
                    autoriza: reg.autoriza || '',
                    justificado: reg.justificado || '',
                    razon_justificac: reg.razon_justificac || '',
                    permiso_personal_mins: Number(reg.permiso_personal_mins || 0),
                    permiso_medico_mins: Number(reg.permiso_medico_mins || 0),
                    tiempo_justificado_mins: Number(reg.tiempo_justificado_mins || 0)
                };
                if (normR.timestamp) {
                    this._extraerFechaHoraDesdeTimestamp(normR);
                }
                return normR;
            }).filter(r => r.fecha && r.empleadoId); // descartar filas vacías

            // La caché local guarda copias de registros que el panel ya archivó y borró de Firebase (la consulta
            // incremental solo trae desde ayer, así que nunca se revalidan). Para los días ya archivados manda el
            // histórico: si no, una copia vieja (p. ej. la entrada sin la salida completada al archivar) lo tapa.
            const idsFrescos = new Set(regSnap.docs.map(doc => doc.id));
            const archEmpFecha = new Set(archivadosNorm.map(r => `${r.empleadoId}|${r.fecha}`));
            const vigentes = allRegistros.filter(r => {
                if (idsFrescos.has(r.id) || !ultimoArchivado || r.fecha > ultimoArchivado) return true;
                const eid = String(r.empleadoId || r.id_empleado || '').trim();
                return !archEmpFecha.has(`${eid}|${r.fecha}`);
            });
            if (vigentes.length < allRegistros.length) console.log(`🧹 ${allRegistros.length - vigentes.length} copias en caché de registros ya archivados: se usa el histórico.`);

            // Registros de Firebase: también normalizar fecha y hora desde timestamp si existe
            const registrosFirebase = vigentes.map(r => {
                const rf = {
                    ...r,
                    empleadoId: String(r.empleadoId || r.id_empleado || '').trim(),
                    fecha: this._normFecha(r.fecha),
                    hora: this._limpiarHora(r.hora),
                    tiempo_justificado_mins: Number(r.tiempo_justificado_mins || 0),
                    permiso_personal_mins: Number(r.permiso_personal_mins || 0),
                    permiso_medico_mins: Number(r.permiso_medico_mins || 0)
                };
                if (rf.timestamp) {
                    this._extraerFechaHoraDesdeTimestamp(rf);
                }
                return rf;
            });

            // Indexar archivados por empleado|fecha|tipo y empleado|fecha para enriquecer registros de Firebase
            const archMapTipo = new Map();
            const archMapFecha = new Map();
            archivadosNorm.forEach(arch => {
                const kTipo = `${arch.empleadoId}|${arch.fecha}|${arch.tipo}`;
                const kFecha = `${arch.empleadoId}|${arch.fecha}`;
                if (!archMapTipo.has(kTipo)) archMapTipo.set(kTipo, arch);
                if (!archMapFecha.has(kFecha)) archMapFecha.set(kFecha, arch);
            });

            // Enriquecer registros de Firebase con datos de Sheets (permisos, tiempo_justificado_mins, etc.)
            registrosFirebase.forEach(rf => {
                const kTipo = `${rf.empleadoId}|${rf.fecha}|${(rf.tipo || '').toUpperCase()}`;
                const kFecha = `${rf.empleadoId}|${rf.fecha}`;
                const arch = archMapTipo.get(kTipo) || (rf.tipo === 'ENTRADA' ? archMapFecha.get(kFecha) : null);
                if (arch) {
                    if (arch.tiempo_justificado_mins) rf.tiempo_justificado_mins = Number(arch.tiempo_justificado_mins);
                    if (arch.permiso_personal_mins) rf.permiso_personal_mins = Number(arch.permiso_personal_mins);
                    if (arch.permiso_medico_mins) rf.permiso_medico_mins = Number(arch.permiso_medico_mins);
                    if (arch.razon_permiso && !rf.razon_permiso) rf.razon_permiso = arch.razon_permiso;
                    if (arch.razon_salida && !rf.razon_salida) rf.razon_salida = arch.razon_salida;
                    if (arch.razon_entrada_tardia && !rf.razon_entrada_tardia) rf.razon_entrada_tardia = arch.razon_entrada_tardia;
                    if (arch.justificado && !rf.justificado) rf.justificado = arch.justificado;
                    if (arch.razon_justificac && !rf.razon_justificac) rf.razon_justificac = arch.razon_justificac;
                }
            });

            // Fechas cubiertas por Firebase por empleado (para evitar duplicados con archivados de forma individual)
            const empFechasEnFirebase = new Set(registrosFirebase.map(r => `${r.empleadoId}|${r.fecha}`).filter(Boolean));
            // Solo incluir archivados de fechas que NO están en Firebase para ese empleado específico
            const archivadosFiltrados = archivadosNorm.filter(r => r.fecha && !empFechasEnFirebase.has(`${r.empleadoId}|${r.fecha}`));
            const registrosCompletos = registrosFirebase.concat(archivadosFiltrados);

            // 3. Procesar todos los registros combinados
            registrosCompletos.forEach(reg => {
                const eid = String(reg.empleadoId || reg.id_empleado || (reg.id && !String(reg.id).includes('_') ? reg.id : (reg.id ? String(reg.id).split('_')[0] : ''))).trim();
                if (!eid) return;

                // Normalizar almuerzo: solo SI/NO si tiene valor, vacío si no
                const vAlm = (reg.almuerzo || '').toString().trim().toUpperCase();
                reg.almuerzo = (vAlm === 'SI' || vAlm === 'SÍ' || vAlm === 'PLANTA') ? 'SI' : ((vAlm === 'NO' || vAlm === 'FUERA') ? 'NO' : '');

                if (empleadosMap[eid]) {
                    empleadosMap[eid].registros.push(reg);

                    if (reg.fecha === hoyStr) {
                        if (reg.tipo === 'ENTRADA') {
                            empleadosMap[eid].entradaHoy = true;
                            empleadosMap[eid].horaEntrada = reg.hora;
                            if (!empleadosMap[eid].almuerzoHoy) empleadosMap[eid].almuerzoHoy = reg.almuerzo;

                            if (reg.hora) {
                                const [h, m, s] = reg.hora.split(':');
                                const d = new Date();
                                d.setHours(parseInt(h), parseInt(m), parseInt(s || 0));
                                empleadosMap[eid].horaEntradaMs = d.getTime();
                            }
                        }
                        if (reg.tipo === 'SOLO_ALMUERZO') {
                            if (!empleadosMap[eid].almuerzoHoy) empleadosMap[eid].almuerzoHoy = reg.almuerzo;
                        }
                        if (reg.tipo === 'SALIDA') {
                            empleadosMap[eid].salidaHoy = true;
                            empleadosMap[eid].horaSalida = reg.hora;

                            if (reg.hora) {
                                const [h, m, s] = reg.hora.split(':');
                                const d = new Date();
                                d.setHours(parseInt(h), parseInt(m), parseInt(s || 0));
                                empleadosMap[eid].horaSalidaMs = d.getTime();
                            }
                        }
                    }
                } else {
                    if (!empleadosEliminadosMap[eid]) {
                        const nombreElim = reg.nombre || reg.empleadoNombre || `Colaborador (${eid})`;
                        empleadosEliminadosMap[eid] = {
                            id: String(eid),
                            nombre: nombreElim,
                            area: 'Eliminado',
                            cargo: 'Eliminado',
                            esEliminado: true,
                            activo: false,
                            registros: [],
                            entradaHoy: false,
                            salidaHoy: false
                        };
                    }
                    empleadosEliminadosMap[eid].registros.push(reg);
                }
            });

            // Eliminar duplicados por (empleadoId + fecha + tipo + hora)
            Object.keys(empleadosMap).forEach(eid => {
                const emp = empleadosMap[eid];
                const seen = new Set();
                emp.registros = emp.registros.filter(r => {
                    const key = `${r.fecha}|${r.tipo}|${(r.hora || '').slice(0, 5)}`;
                    if (seen.has(key)) return false;
                    seen.add(key);
                    return true;
                });

                // Automatización silenciosa: si ya registró su salida antes de las 09:30, quite el almuerzo
                if (emp.salidaHoy && emp.horaSalida) {
                    const parts = emp.horaSalida.split(':');
                    const mins = parseInt(parts[0]) * 60 + parseInt(parts[1]);
                    if (mins < 570) {
                        emp.almuerzoHoy = "NO";
                    }
                }
            });

            // Deduplicar registros de eliminados
            Object.keys(empleadosEliminadosMap).forEach(eid => {
                const emp = empleadosEliminadosMap[eid];
                const seen = new Set();
                emp.registros = emp.registros.filter(r => {
                    const key = `${r.fecha}|${r.tipo}|${(r.hora || '').slice(0, 5)}`;
                    if (seen.has(key)) return false;
                    seen.add(key);
                    return true;
                });
            });

            // Cargar y fusionar vacaciones desde caché local (inmediato) y sincronizar con Sheets en segundo plano
            const CACHE_VAC_KEY = 'tcontrol_vacaciones_cache_v3';
            if (!window._vacacionesCache || window._vacacionesCache.length === 0) {
                try {
                    const storedVac = localStorage.getItem(CACHE_VAC_KEY) || localStorage.getItem('tcontrol_vacaciones_cache_v2');
                    if (storedVac) {
                        const parsedVac = JSON.parse(storedVac);
                        if (parsedVac.vacaciones) window._vacacionesCache = parsedVac.vacaciones;
                        if (parsedVac.kpiVacaciones) {
                            window.kpiVacaciones = parsedVac.kpiVacaciones;
                            window._kpiVacacionesCache = parsedVac.kpiVacaciones;
                        }
                        if (parsedVac.kpiVacacionesIndividual) window.kpiVacacionesIndividual = parsedVac.kpiVacacionesIndividual;
                    }
                } catch (e) { }
            }

            const firmaVac = l => (l || []).length + '|' + (l || []).map(v => `${v.empleadoId}:${v.fecha}`).sort().slice(-50).join(',');
            const firmaUsada = firmaVac(window._vacacionesCache);
            const _fetchVacacionesSheets = async (recargarSiCambia = true) => {
                try {
                    const vacRes = await this.procesarAccion({ accion: 'obtenerVacacionesEmpleado' });
                    if (vacRes && vacRes.ok) {
                        // Las vacaciones viven solo en la hoja VACACIONES: si cambiaron respecto de las que se
                        // fusionaron en este armado, se recargan los datos del panel (una vez, sin loader)
                        if (recargarSiCambia && !vacRes.desdeCache && firmaVac(window._vacacionesCache) !== firmaUsada && typeof window.cargarDatosCompletos === 'function') {
                            setTimeout(() => { try { window.cargarDatosCompletos(false, true); } catch (e) { } }, 1500);
                        }
                        if (typeof renderizarCardKpiVacaciones === 'function') {
                            try { renderizarCardKpiVacaciones(); } catch (e) { }
                        }
                    }
                } catch (e) {
                    window._lastSheetsVacError = Date.now();
                }
            };

            const ahoraTs = Date.now();
            if (params.force || params.forceSheets || params.forceAll) {
                this._faseCarga('vacaciones', 'Actualizando vacaciones…');
                await _fetchVacacionesSheets(false);
            } else if (ahoraTs - (window._lastSheetsVacOk || 0) > 600000 && ahoraTs - (window._lastSheetsVacError || 0) > 300000) {
                _fetchVacacionesSheets(); // En segundo plano, ¡nunca bloquea el arranque ni dispara el watchdog del loader!
            }

            let vacacionesList = window._vacacionesCache || [];

            if (vacacionesList.length > 0) {
                Object.keys(empleadosMap).forEach(eid => {
                    const emp = empleadosMap[eid];
                    const cedulaEmp = emp.cedula ? String(emp.cedula).trim() : '';
                    const vacsEmp = vacacionesList.filter(v => {
                        const vId = String(v.empleadoId || '').trim();
                        return vId === eid || (cedulaEmp && vId === cedulaEmp);
                    });
                    vacsEmp.forEach(v => {
                        const yaExiste = emp.registros.some(r => {
                            const rFecha = r.fecha;
                            const rTipo = String(r.tipo || '').toUpperCase();
                            return rFecha === v.fecha && (rTipo === 'VACACIONES' || rTipo === 'VACACION');
                        });
                        if (!yaExiste) {
                            emp.registros.push({
                                id: eid,
                                fecha: v.fecha,
                                tipo: 'VACACIONES',
                                razon_ausencia: 'Vacación',
                                justificado: 'SI'
                            });
                        }
                    });
                });
            }

            // Leer alerta de emergencia
            let emergencia = { activa: false, nombre: '', habilitadoPor: '', fecha: '' };
            try {
                const emSnap = await db.collection('configuracion').doc('emergencia').get();
                if (emSnap.exists) {
                    emergencia = emSnap.data();
                }
            } catch (e) {
                console.error("Error al leer emergencia en obtenerDatosSupervisor:", e);
            }

            // Leer solicitudes de invitados desde Firestore (para vista en tiempo real)
            let solicitudesInvitadosList = [];
            try {
                const solSnap = await db.collection('solicitudes_invitados').limit(300).get();
                solSnap.forEach(doc => {
                    solicitudesInvitadosList.push({ id: doc.id, ...doc.data() });
                });
                solicitudesInvitadosList.sort((a, b) => (b.fecha || '').localeCompare(a.fecha || '') || (b.hora || '').localeCompare(a.hora || ''));
            } catch (errSol) {
                console.warn("Aviso: No se pudo leer solicitudes_invitados en obtenerDatosSupervisor:", errSol);
            }

            return {
                empleados: Object.values(empleadosMap),
                empleadosEliminados: Object.values(empleadosEliminadosMap),
                almuerzosExtra: almuerzosExtraData.almuerzos || [],
                solicitudesInvitados: solicitudesInvitadosList,
                emergencia: emergencia,
                kpiVacaciones: window._kpiVacacionesCache || null,
                timestamp: new Date().toISOString()
            };
        } catch (error) {
            console.error("🔥 Error en obtenerDatosSupervisor:", error);
            return { error: error.message };
        }
    },

    async verificarCambios(params) {
        return await this.obtenerDatosSupervisor();
    },



    // ==========================================
    // AUXILIARES
    // ==========================================
    async _post(params, _retryCount = 0) {
        // Huella o rostro en lugar de la contraseña (JS/biometria.js): la pantalla manda una marca y aquí se pide la huella
        if (params && params.accion === 'tokenEvaluacion' && params.pin === '__huella__') {
            return window.Biometria ? window.Biometria.tokenConHuella(params.empleadoId) : { ok: false, error: 'La huella no está disponible aquí.' };
        }
        const MAX_RETRIES = 3;
        const RETRY_DELAY_MS = [1000, 2000, 4000];

        try {
            const api_url = (window.TCONTROL_CONFIG && window.TCONTROL_CONFIG.API_URL) || window.API_URL || 'https://script.google.com/macros/s/AKfycbxgmtQXWi-qDYyjT8kG6jsIEWZPbXXcHtLMaYqTlx2Allv7qkb9oe6ZGYt6lP6lCPZb/exec';
            let payload = { ...params };
            payload.apiKey = 'TCONTROL_SECURE_2026_XYZ';
            if (payload.empleados && typeof payload.empleados === 'string') {
                try {
                    payload.empleados = JSON.parse(payload.empleados);
                } catch (e) { }
            }
            const res = await fetch(api_url, {
                method: 'POST',
                headers: { 'Content-Type': 'text/plain' },
                body: JSON.stringify(payload)
            });
            let rawText = await res.text();
            rawText = (rawText || '').trim();
            // Desencapsular de formato JSONP si Apps Script lo envolvió en callback(...) o cb_...(...)
            const cbMatch = rawText.match(/^[a-zA-Z0-9_$]+\(([\s\S]*)\);?$/);
            if (cbMatch) {
                rawText = cbMatch[1].trim();
            }
            let data = {};
            try {
                data = JSON.parse(rawText);
            } catch (jsonErr) {
                console.warn("[Sheets POST] Respuesta no es JSON válido:", rawText);
                data = { status: 'ok', raw: rawText };
            }

            const isLockError = data && data.error && (
                data.error.toString().toLowerCase().includes('lock') ||
                data.error.toString().toLowerCase().includes('candado') ||
                data.error.toString().toLowerCase().includes('tiempo de espera') ||
                data.error.toString().toLowerCase().includes('service invoked too many times')
            );

            if (isLockError && _retryCount < MAX_RETRIES) {
                const delay = RETRY_DELAY_MS[_retryCount] || 4000;
                console.warn(`⏳ Sheets POST is busy. Retrying in ${delay}ms...`);
                return new Promise(resolve => {
                    setTimeout(() => {
                        resolve(this._post(params, _retryCount + 1));
                    }, delay);
                });
            }

            return data;
        } catch (error) {
            console.error("❌ Error en _post a Sheets:", error);
            if (_retryCount < MAX_RETRIES) {
                const delay = RETRY_DELAY_MS[_retryCount] || 4000;
                console.warn(`🔌 Sheets POST network error. Retrying in ${delay}ms...`);
                return new Promise(resolve => {
                    setTimeout(() => {
                        resolve(this._post(params, _retryCount + 1));
                    }, delay);
                });
            }
            return { error: "Error de red al conectar con Sheets: " + error.message };
        }
    },

    // Respuesta de obtenerVacacionesEmpleado (lista completa) → la de un colaborador si se pidió uno
    _filtrarVacaciones(res, params = {}) {
        const empIdReq = params.empleadoId ? String(params.empleadoId).trim() : null;
        const empCedReq = params.cedula ? String(params.cedula).trim() : null;
        if (!res || !(empIdReq || empCedReq)) return res;
        const vacaciones = (res.vacaciones || []).filter(v => {
            const vId = String(v.empleadoId || v.id || '').trim();
            const vCed = String(v.cedula || '').trim();
            return (empIdReq && vId === empIdReq) || (empCedReq && (vCed === empCedReq || vId === empCedReq));
        });
        const kpiInd = res.kpiVacacionesIndividual || {};
        const info = (empIdReq && kpiInd[empIdReq]) || (empCedReq && kpiInd[empCedReq]) || null;
        return {
            ...res,
            vacaciones,
            vacacionesTomadasHoy: info ? info.tomadas : null,
            vacacionesRestantesHoy: info ? info.restantes : null
        };
    },

    // Token de la sesión de Firebase. Al abrir la página Firebase tarda un momento en restaurarla: se espera (máx. 5 s).
    async _idToken() {
        try {
            const a = firebase.auth && firebase.auth();
            if (!a) return '';
            if (!a.currentUser) {
                await Promise.race([
                    new Promise(res => { const fin = a.onAuthStateChanged(() => { setTimeout(() => fin(), 0); res(); }); }),
                    new Promise(res => setTimeout(res, 5000))
                ]);
            }
            return a.currentUser ? await a.currentUser.getIdToken() : '';
        } catch (e) { return ''; }
    },

    // Acción de Apps Script que exige sesión (seguridad_acciones.gs): POST con el idToken, nunca en la URL.
    // Como _jsonp, los valores viajan como texto (salvo crudo = true) y los fallos de red lanzan error.
    async _servidor(params, timeoutMs = 25000, reintentos = 1, crudo = false) {
        const idToken = await this._idToken();
        if (!idToken) {
            try { if (window.SesionFirebase && window.SesionFirebase.pedirPorPermiso) window.SesionFirebase.pedirPorPermiso(); } catch (e) { }
            return { ok: false, sinSesion: true, error: 'Tu sesión de seguridad no está activa. Confirma tu contraseña y vuelve a intentarlo.' };
        }
        const datos = {};
        for (const k in params) {
            const v = params[k];
            if (v === undefined || v === null) continue;
            datos[k] = crudo ? v : (typeof v === 'object' ? JSON.stringify(v) : String(v));
        }
        const url = (window.TCONTROL_CONFIG && window.TCONTROL_CONFIG.API_URL) || window.API_URL || 'https://script.google.com/macros/s/AKfycbxgmtQXWi-qDYyjT8kG6jsIEWZPbXXcHtLMaYqTlx2Allv7qkb9oe6ZGYt6lP6lCPZb/exec';
        for (let intento = 0; ; intento++) {
            const ctrl = new AbortController();
            const t = setTimeout(() => ctrl.abort(), timeoutMs);
            try {
                const res = await fetch(url, {
                    method: 'POST', headers: { 'Content-Type': 'text/plain' }, signal: ctrl.signal,
                    body: JSON.stringify({ ...datos, apiKey: 'TCONTROL_SECURE_2026_XYZ', idToken })
                });
                const texto = await res.text();
                let r;
                try { r = JSON.parse(texto); } catch (e) { throw new Error('Respuesta no válida del servidor'); }
                if (r && r.error && /lock|candado|tiempo de espera|invoked too many times/i.test(String(r.error)) && intento < reintentos) {
                    await new Promise(x => setTimeout(x, 1500)); continue;
                }
                return r;
            } catch (e) {
                if (intento >= reintentos) throw new Error(e.name === 'AbortError' ? 'Timeout en la conexión con Sheets' : 'Error de red al conectar con Sheets');
                await new Promise(x => setTimeout(x, 1500));
            } finally { clearTimeout(t); }
        }
    },

    // Token de la base histórica: lo emite Apps Script a quien tiene sesión; vale para esa persona
    async _tokenHistorico() {
        const KEY = 'tcontrol_token_historico';
        const a = firebase.auth && firebase.auth();
        const vigente = () => {
            try {
                const c = JSON.parse(sessionStorage.getItem(KEY) || 'null');
                const u = a && a.currentUser;
                return c && c.token && c.uid && (!u || u.uid === c.uid) && c.exp * 1000 - Date.now() > 5 * 60 * 1000 ? c.token : '';
            } catch (e) { return ''; }
        };
        if (vigente()) return vigente();
        if (!(await this._idToken())) throw new Error('sin sesión');   // sin pedir contraseña: es solo lectura en segundo plano
        if (!this._tokenHistoricoEnCurso) {
            this._tokenHistoricoEnCurso = this._servidor({ accion: 'tokenHistorico' }, 20000).then(res => {
                if (!res || !res.ok || !res.token) throw new Error((res && res.error) || 'sin token');
                try { sessionStorage.setItem(KEY, JSON.stringify({ token: res.token, exp: res.exp, uid: res.uid })); } catch (e) { }
                return res.token;
            }).finally(() => { this._tokenHistoricoEnCurso = null; });
        }
        return this._tokenHistoricoEnCurso;
    },

    // Pide a sync-historico que copie Sheets a la base histórica ya (lo atiende en ~10 s, sin esperar
    // su ciclo de 30 min). Se usa al archivar: si no, la ficha muestra esos días como inasistencia.
    async pedirSincronizacionHistorico(motivo = '') {
        try {
            const base = await this._urlHistorico();
            if (!base) return { ok: false, error: 'sin dirección de la base' };
            const token = await this._tokenHistorico();
            const resp = await fetch(`${base}/rpc/pedir_sincronizacion`, {
                method: 'POST',
                headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
                body: JSON.stringify({ p: { motivo: String(motivo).slice(0, 60) } })
            });
            return resp.ok ? await resp.json() : { ok: false, error: 'HTTP ' + resp.status };
        } catch (e) {
            return { ok: false, error: e.message || String(e) };
        }
    },

    // URL de PostgREST: constante fija o la publicada en Firestore por el túnel (cambia al reiniciarlo).
    async _urlHistorico(refrescar = false) {
        const fija = window.TCONTROL_HISTORICO_URL || HISTORICO_API_URL;
        if (fija) return fija.replace(/\/+$/, '');
        const KEY = 'tcontrol_url_historico';
        if (!refrescar) {
            try {
                const c = JSON.parse(sessionStorage.getItem(KEY) || 'null');
                if (c && Date.now() - c.t < 10 * 60 * 1000) return c.url;
            } catch (e) { }
        }
        let url = '';
        try {
            const doc = await db.collection('configuracion').doc('historico').get();
            url = ((doc.exists && doc.data().url) || '').replace(/\/+$/, '');
        } catch (e) { console.warn('No se pudo leer configuracion/historico:', e); }
        try { sessionStorage.setItem(KEY, JSON.stringify({ url, t: Date.now() })); } catch (e) { }
        return url;
    },

    // Registros archivados: PostgREST si hay URL de la base fría; si falla, Sheets.
    // Devuelve el mismo formato que la acción obtenerRegistrosArchivados de Apps Script.
    // Una página de registros_archivados desde PostgREST (lanza error con .status si la respuesta no es válida)
    async _paginaArchivados(base, token, q, timeoutMs) {
        const ctrl = new AbortController();
        const t = setTimeout(() => ctrl.abort(), timeoutMs);
        try {
            const resp = await fetch(`${base}/registros_archivados?${q}`, {
                headers: { Authorization: 'Bearer ' + token },
                signal: ctrl.signal
            });
            if (resp.status === 401) sessionStorage.removeItem('tcontrol_token_historico');
            if (!resp.ok) throw Object.assign(new Error('PostgREST HTTP ' + resp.status), { status: resp.status });
            return await resp.json();
        } finally { clearTimeout(t); }
    },

    async _obtenerRegistrosArchivados(params = {}, maxRetries = 2, timeoutMs = 20000) {
        let anterior = null, fueToken = false;
        for (let intento = 0; intento < 2; intento++) {
            // Segundo intento solo si cambió la URL (el túnel se reinició) o si falló el token
            const base = await this._urlHistorico(intento > 0);
            if (!base || (base === anterior && !fueToken)) break;
            anterior = base;
            fueToken = false;
            try {
                const token = await this._tokenHistorico();
                // Páginas de 5000 (~2,5 MB): con 20000 (~10 MB) el túnel llegó a cortar la respuesta a la mitad
                // y todo caía al respaldo de Sheets (minutos). Cada página se reintenta una vez.
                const PAGINA = 5000;
                const registros = [];
                for (let offset = 0; ; offset += PAGINA) {
                    // Solo la hoja REGISTROS (las vacaciones se cargan aparte) y los campos de Apps Script
                    const q = new URLSearchParams({
                        select: CAMPOS_ARCHIVADOS,
                        hoja_origen: 'eq.REGISTROS',
                        order: 'id', limit: String(PAGINA), offset: String(offset)
                    });
                    if (params.empleadoId) q.set('empleadoId', 'eq.' + String(params.empleadoId).trim());
                    let pagina;
                    try {
                        pagina = await this._paginaArchivados(base, token, q, timeoutMs);
                    } catch (e) {
                        if (e.status === 401) { fueToken = true; throw e; }
                        console.warn(`Reintentando página ${offset} del histórico:`, e.message || e);
                        pagina = await this._paginaArchivados(base, token, q, timeoutMs);
                    }
                    for (const r of pagina) {
                        r.lat = r.lat == null ? '' : String(r.lat);
                        r.lng = r.lng == null ? '' : String(r.lng);
                        registros.push(r);
                    }
                    if (!params.empleadoId) this._faseCarga('historico_progreso', `Descargando histórico: ${registros.length.toLocaleString('es-EC')} registros…`);
                    if (pagina.length < PAGINA) break;
                }
                console.log(`⚡ ${registros.length} registros archivados desde PostgreSQL`);
                return { ok: true, registros };
            } catch (e) {
                console.warn('Base fría no disponible:', e.message || e);
            }
        }
        const p = { accion: 'obtenerRegistrosArchivados' };
        if (params.empleadoId) p.empleadoId = params.empleadoId;
        console.log('📄 Registros archivados desde Sheets');
        return this._jsonp(p, 0, maxRetries, timeoutMs);
    },

    // Reemplaza en todas las cachés locales de archivados (memoria, IndexedDB, localStorage)
    // los registros de un colaborador por los actuales de PostgreSQL.
    async _refrescarCacheArchivados(base, token, empleadoId) {
        const eid = String(empleadoId).trim();
        try {
            const q = new URLSearchParams({ select: CAMPOS_ARCHIVADOS, hoja_origen: 'eq.REGISTROS', empleadoId: 'eq.' + eid, order: 'id' });
            const resp = await fetch(`${base}/registros_archivados?${q}`, { headers: { Authorization: 'Bearer ' + token } });
            if (!resp.ok) return;
            const nuevos = (await resp.json()).map(r => ({
                ...r, lat: r.lat == null ? '' : String(r.lat), lng: r.lng == null ? '' : String(r.lng)
            }));
            const esDelEmpleado = r => String(r.empleadoId || r.id_empleado || '').trim() === eid;
            const reemplazar = lista => lista.filter(r => !esDelEmpleado(r)).concat(nuevos);

            if (Array.isArray(this._cacheArchivadosMemoria)) {
                this._cacheArchivadosMemoria = reemplazar(this._cacheArchivadosMemoria);
            }
            const idb = await this._leerIDB('tcontrol_archivados_cache_idb');
            if (idb && Array.isArray(idb.registros)) {
                idb.registros = reemplazar(idb.registros);
                await this._guardarIDB('tcontrol_archivados_cache_idb', idb);
            }
            for (const clave of ['tcontrol_archivados_cache_v2', `tcontrol_archivados_cache_${eid}_v2`]) {
                try {
                    const guardado = JSON.parse(localStorage.getItem(clave) || 'null');
                    if (guardado && Array.isArray(guardado.registros)) {
                        guardado.registros = reemplazar(guardado.registros);
                        localStorage.setItem(clave, JSON.stringify(guardado));
                    }
                } catch (e) { }
            }
        } catch (e) {
            console.warn('No se pudo refrescar la caché de archivados:', e.message || e);
        }
    },

    // Vuelve a traer de PostgreSQL los archivados de un colaborador y reemplaza los suyos en todas
    // las cachés locales (también la general del panel, que solo se renueva cada 24 h): así un
    // registro corregido o borrado en la hoja no reaparece al recargar.
    async refrescarArchivadosEmpleado(empleadoId) {
        try {
            const base = await this._urlHistorico(false);
            if (!base) return false;
            const token = await this._tokenHistorico();
            await this._refrescarCacheArchivados(base, token, empleadoId);
            return true;
        } catch (e) {
            console.warn('No se pudo refrescar los archivados del colaborador:', e.message || e);
            return false;
        }
    },

    // Ediciones de registros archivados (actualizarRegistroArchivado, guardarPermisoSupervisor,
    // eliminarRegistroArchivado): se guardan en PostgreSQL al instante y el servidor las reenvía
    // a Google Sheets con los mismos parámetros. Sin base fría disponible, van directo a Apps Script.
    async _enviarCambioArchivado(params, maxRetries = 2, timeoutMs = 35000) {
        const p = {};
        for (const k in params) if (params[k] !== undefined && params[k] !== null) p[k] = params[k];
        let anterior = null, fueToken = false;
        for (let intento = 0; intento < 2; intento++) {
            const base = await this._urlHistorico(intento > 0);
            if (!base || (base === anterior && !fueToken)) break;
            anterior = base;
            fueToken = false;
            try {
                const token = await this._tokenHistorico();
                const ctrl = new AbortController();
                const t = setTimeout(() => ctrl.abort(), 15000);
                let resp;
                try {
                    resp = await fetch(`${base}/rpc/encolar_cambio_archivado`, {
                        method: 'POST',
                        headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
                        body: JSON.stringify({ p }),
                        signal: ctrl.signal
                    });
                } finally { clearTimeout(t); }
                if (resp.status === 401) {
                    sessionStorage.removeItem('tcontrol_token_historico');
                    fueToken = true;
                }
                if (!resp.ok) throw new Error('PostgREST HTTP ' + resp.status);
                const res = await resp.json();
                if (res && res.sesion && intento === 0) {          // token de antes de la sesión: se pide uno nuevo
                    sessionStorage.removeItem('tcontrol_token_historico');
                    fueToken = true;
                    throw new Error(res.error);
                }
                if (res && res.ok === false) return res;
                console.log(`⚡ ${p.accion} guardado en PostgreSQL${res && res.encolado ? ` (cambio #${res.encolado}, se replica a Sheets)` : ''}`);
                // Que el refresco automático del panel (cada 2 min, usa caché) ya vea el cambio
                if (res && res.ok && p.empleadoId) await this._refrescarCacheArchivados(base, token, p.empleadoId);
                return res;
            } catch (e) {
                console.warn('Base fría no disponible para editar:', e.message || e);
            }
        }
        console.log(`📄 ${params.accion} directo a Sheets`);
        return this._servidor(params, timeoutMs, Math.max(0, maxRetries - 1));
    },

    _jsonp(params, _retryCount = 0, maxRetries = 2, timeoutMs = 15000) {
        // Lecturas masivas (histórico, vacaciones, almuerzos extra): ya no se piden sin sesión; van por POST con el idToken
        if (['obtenerRegistrosArchivados', 'obtenerVacacionesEmpleado', 'obtenerAlmuerzosExtra'].includes(params && params.accion)) {
            return this._servidor(params, Math.max(timeoutMs, 30000), 1);
        }
        const MAX_RETRIES = maxRetries;
        const RETRY_DELAY_MS = [1000, 2000];

        return new Promise((resolve, reject) => {
            const callbackName = 'cb_' + Math.floor(Math.random() * 1000000);
            const api_url = (window.TCONTROL_CONFIG && window.TCONTROL_CONFIG.API_URL) || window.API_URL || 'https://script.google.com/macros/s/AKfycbxgmtQXWi-qDYyjT8kG6jsIEWZPbXXcHtLMaYqTlx2Allv7qkb9oe6ZGYt6lP6lCPZb/exec';

            let settled = false;
            const script = document.createElement('script');

            // Replace callback with a no-op instead of deleting it.
            // Removing a <script> from the DOM does NOT cancel the in-flight
            // HTTP request — the browser will still execute the response.
            // A no-op absorbs the late call and avoids ReferenceError.
            const cleanup = () => {
                window[callbackName] = function () { };
                setTimeout(() => { delete window[callbackName]; }, 60000);
                if (script.parentNode) script.parentNode.removeChild(script);
            };

            const timeout = setTimeout(() => {
                if (settled) return;
                settled = true;
                cleanup();
                if (_retryCount < MAX_RETRIES - 1) {
                    const delay = RETRY_DELAY_MS[_retryCount] || 2000;
                    if (maxRetries > 1) console.warn(`⏳ Sheets connection timeout. Retrying in ${delay}ms...`);
                    setTimeout(() => {
                        this._jsonp(params, _retryCount + 1, maxRetries, timeoutMs).then(resolve).catch(reject);
                    }, delay);
                } else {
                    reject(new Error("Timeout en la conexión con Sheets"));
                }
            }, timeoutMs);

            window[callbackName] = (data) => {
                if (settled) return;
                settled = true;
                clearTimeout(timeout);
                cleanup();

                // If it is a lock error or service busy, retry too!
                const isLockError = data && data.error && (
                    data.error.toString().toLowerCase().includes('lock') ||
                    data.error.toString().toLowerCase().includes('candado') ||
                    data.error.toString().toLowerCase().includes('tiempo de espera') ||
                    data.error.toString().toLowerCase().includes('service invoked too many times')
                );

                if (isLockError && _retryCount < MAX_RETRIES - 1) {
                    const delay = RETRY_DELAY_MS[_retryCount] || 2000;
                    if (maxRetries > 1) console.warn(`⏳ Sheets is busy. Retrying in ${delay}ms (attempt ${_retryCount + 1}/${MAX_RETRIES})...`);
                    setTimeout(() => {
                        this._jsonp(params, _retryCount + 1, maxRetries, timeoutMs).then(resolve).catch(reject);
                    }, delay);
                    return;
                }

                resolve(data);
            };

            const url = new URL(api_url);
            url.searchParams.set('callback', callbackName);
            url.searchParams.append('apiKey', 'TCONTROL_SECURE_2026_XYZ');
            for (let key in params) {
                url.searchParams.set(key, params[key]);
            }

            script.src = url.toString();
            script.onerror = () => {
                if (settled) return;
                settled = true;
                clearTimeout(timeout);
                cleanup();
                if (_retryCount < MAX_RETRIES - 1) {
                    const delay = RETRY_DELAY_MS[_retryCount] || 2000;
                    if (maxRetries > 1) console.warn(`🔌 Sheets network error. Retrying in ${delay}ms...`);
                    setTimeout(() => {
                        this._jsonp(params, _retryCount + 1, maxRetries, timeoutMs).then(resolve).catch(reject);
                    }, delay);
                } else {
                    reject(new Error("Error de red al conectar con Sheets"));
                }
            };
            script.onload = () => {
                if (script.parentNode) script.parentNode.removeChild(script);
            };
            document.body.appendChild(script);
        });
    },

    // ==========================================
    // INDEXEDDB HELPER (Para datasets pesados > 5MB sin límite de localStorage)
    // ==========================================
    _abrirIDB() {
        return new Promise((resolve) => {
            if (typeof indexedDB === 'undefined') return resolve(null);
            try {
                const req = indexedDB.open('TControlLocalDB', 1);
                req.onupgradeneeded = (e) => {
                    const idb = e.target.result;
                    if (!idb.objectStoreNames.contains('heavy_cache')) {
                        idb.createObjectStore('heavy_cache');
                    }
                };
                req.onsuccess = (e) => resolve(e.target.result);
                req.onerror = () => resolve(null);
            } catch (e) {
                resolve(null);
            }
        });
    },

    async _guardarIDB(clave, valor) {
        try {
            const db = await this._abrirIDB();
            if (!db) return false;
            return new Promise((resolve) => {
                const tx = db.transaction('heavy_cache', 'readwrite');
                tx.objectStore('heavy_cache').put(valor, clave);
                tx.oncomplete = () => resolve(true);
                tx.onerror = () => resolve(false);
            });
        } catch (e) {
            return false;
        }
    },

    async _leerIDB(clave) {
        try {
            const db = await this._abrirIDB();
            if (!db) return null;
            return new Promise((resolve) => {
                const tx = db.transaction('heavy_cache', 'readonly');
                const req = tx.objectStore('heavy_cache').get(clave);
                req.onsuccess = () => resolve(req.result || null);
                req.onerror = () => resolve(null);
            });
        } catch (e) {
            return null;
        }
    },

    _hoyStr(dateObj = new Date()) {
        const y = dateObj.getFullYear();
        const m = String(dateObj.getMonth() + 1).padStart(2, '0');
        const d = String(dateObj.getDate()).padStart(2, '0');
        return `${y}-${m}-${d}`;
    },

    _obtenerDiaSemana(fecha) {
        const dias = ['DOMINGO', 'LUNES', 'MARTES', 'MIÉRCOLES', 'JUEVES', 'VIERNES', 'SÁBADO'];
        return dias[fecha.getDay()];
    },

    _normalizarUrlFoto(url, size = 200) {
        if (!url || typeof url !== 'string') return "";
        url = url.trim();
        if (!url) return "";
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
            let id = "";
            if (url.includes('/file/d/')) {
                const m = url.match(/\/file\/d\/([a-zA-Z0-9_-]+)/);
                if (m) id = m[1];
            } else if (url.includes('id=')) {
                const m = url.match(/[?&]id=([a-zA-Z0-9_-]+)/);
                if (m) id = m[1];
            } else if (url.includes('/d/')) {
                const m = url.match(/\/d\/([a-zA-Z0-9_-]+)/);
                if (m) id = m[1];
            }
            if (id) {
                return `https://lh3.googleusercontent.com/d/${id}=w${size}`;
            }
        }
        return url;
    },

    _extraerFechaHoraDesdeTimestamp(item) {
        if (!item || !item.timestamp) return item;
        const ts = item.timestamp;
        let d = null;
        let fechaStr = null;
        let horaStr = null;

        if (typeof ts === 'object' && typeof ts.toDate === 'function') {
            d = ts.toDate();
        } else if (typeof ts === 'object' && ts.seconds !== undefined) {
            d = new Date(ts.seconds * 1000);
        } else if (ts instanceof Date) {
            d = ts;
        } else if (typeof ts === 'string') {
            const s = ts.trim();
            // Si tiene 'Z', 'GMT' o formato ISO con T, evaluar con new Date para aplicar la zona horaria local
            if (/^\d{4}-\d{2}-\d{2}T/.test(s) || s.includes('Z') || s.includes('GMT')) {
                const parsed = new Date(s);
                if (!isNaN(parsed.getTime())) {
                    d = parsed;
                }
            } else {
                const mDMY = s.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})[,\sT]+(\d{1,2}):(\d{1,2})(?::(\d{1,2}))?/);
                const mYMD = s.match(/^(\d{4})[\/\-](\d{1,2})[\/\-](\d{1,2})[,\sT]+(\d{1,2}):(\d{1,2})(?::(\d{1,2}))?/);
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
            item.dia = this._obtenerDiaSemana(d);
        }

        // NUNCA sobreescribir fecha u hora si el registro ya las tiene limpias y válidas
        if (!item.fecha && fechaStr) item.fecha = fechaStr;
        if (!item.hora && horaStr) item.hora = horaStr;
        return item;
    },

    _processDoc(id, data) {
        if (!data) return null;
        const res = { id, ...data };
        if (data.timestamp) {
            this._extraerFechaHoraDesdeTimestamp(res);
        }

        // Si el tipo es de ausencia, calcular dinámicamente hora y razon_ausencia si no están
        const esMarcacionOrdinaria = (tipo) => {
            const t = String(tipo || '').toUpperCase().trim();
            if (t === 'TRABAJO_DE_CAMPO' || t === 'SALIDA_A_CAMPO') return false;
            return ['ENTRADA', 'SALIDA', 'ESTADO', 'SOLO_ALMUERZO', 'ENTRADA_CAMPO', 'SALIDA_CAMPO', 'RETORNO_CAMPO'].includes(t);
        };
        const esAusenciaTipo = (tipo) => !esMarcacionOrdinaria(tipo);

        if (esAusenciaTipo(res.tipo)) {
            if (!res.hora || res.hora === '') res.hora = '00:00:00';
            if (!res.razon_ausencia) {
                const t = String(res.tipo).toUpperCase();
                if (t === 'VACACIONES' || t === 'VACACION') res.razon_ausencia = 'Vacación';
                else if (t === 'PERMISO_MEDICO') res.razon_ausencia = 'Permiso Médico';
                else if (t === 'PERMISO_PERSONAL') res.razon_ausencia = 'Permiso Personal';
                else if (t === 'CALAMIDAD_DOMESTICA') res.razon_ausencia = 'Calamidad Doméstica';
                else if (t === 'TRABAJO_DE_CAMPO' || t === 'SALIDA_A_CAMPO') res.razon_ausencia = 'Salida a Campo';
                else if (t === 'FALTA_JUSTIFICADA') res.razon_ausencia = 'Falta Justificada';
                else if (t === 'SALIDA_JUSTIFICADA') res.razon_ausencia = 'Salida Justificada';
                else res.razon_ausencia = res.tipo;
            }
            if (!res.justificado) res.justificado = 'SI';
        }

        return res;
    },

    _limpiarHora(hora) {
        if (!hora) return "";
        if (hora instanceof Date && !isNaN(hora.getTime())) {
            const hh = String(hora.getHours()).padStart(2, '0');
            const mm = String(hora.getMinutes()).padStart(2, '0');
            const ss = String(hora.getSeconds()).padStart(2, '0');
            return `${hh}:${mm}:${ss}`;
        }
        let hStr = hora.toString().trim();
        // Si viene como ISO (ej: 1899-12-30T12:44:00.000Z o con Z)
        if (/^\d{4}-\d{2}-\d{2}T/.test(hStr) || hStr.includes('Z')) {
            const d = new Date(hStr);
            if (!isNaN(d.getTime())) {
                const hh = String(d.getHours()).padStart(2, '0');
                const mm = String(d.getMinutes()).padStart(2, '0');
                const ss = String(d.getSeconds()).padStart(2, '0');
                return `${hh}:${mm}:${ss}`;
            }
        }
        // Si viene con fecha larga (ej: Sat Dec 30 1899 07:30:00 GMT...)
        const mTime = hStr.match(/\b(\d{1,2}:\d{2}(?::\d{2})?)\b/);
        if (mTime) {
            const parts = mTime[1].split(':');
            return `${parts[0].padStart(2, '0')}:${parts[1].padStart(2, '0')}:${(parts[2] || '00').padStart(2, '0')}`;
        }
        if (/^\d{1,2}:\d{2}$/.test(hStr)) {
            const p = hStr.split(':');
            return `${p[0].padStart(2, '0')}:${p[1].padStart(2, '0')}:00`;
        }
        return hStr;
    },

    _normFecha(val) {
        if (!val) return '';
        if (val instanceof Date && !isNaN(val.getTime())) {
            const y = val.getFullYear();
            const m = String(val.getMonth() + 1).padStart(2, '0');
            const d = String(val.getDate()).padStart(2, '0');
            return `${y}-${m}-${d}`;
        }
        const s = String(val).trim();
        if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
        // YYYY/MM/DD
        const mYMD = s.match(/^(\d{4})[\/\-](\d{1,2})[\/\-](\d{1,2})/);
        if (mYMD) return `${mYMD[1]}-${mYMD[2].padStart(2, '0')}-${mYMD[3].padStart(2, '0')}`;
        // DD/MM/YYYY o DD-MM-YYYY
        const mDMY = s.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})/);
        if (mDMY) return `${mDMY[3]}-${mDMY[2].padStart(2, '0')}-${mDMY[1].padStart(2, '0')}`;
        // Cualquier otro formato parseable como Date
        const d = new Date(s);
        if (!isNaN(d.getTime())) {
            return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
        }
        return s;
    },

    async registrarLog(params) {
        try {
            const data = params.datos ? (typeof params.datos === 'string' ? JSON.parse(params.datos) : params.datos) : params;
            await db.collection('logs').add({
                ...data,
                timestamp: firebase.firestore.FieldValue.serverTimestamp()
            });
            return { ok: true };
        } catch (e) {
            console.error("Error in registrarLog:", e);
            return { error: e.message };
        }
    },

    // Comprobante de una marcación: se deriva del id del documento (empleado_TIPO_fecha_hhmmss), así la app,
    // el panel y cualquier revisión llegan al mismo código. Ej.: E-0731-K7QZ (Entrada a las 07:31).
    comprobanteMarcacion(id) {
        const s = String(id || '');
        const m = s.match(/_([A-Z_]+)_\d{4}-\d{2}-\d{2}_(\d{2})(\d{2})/);
        let h = 5381;
        for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) >>> 0;
        const letra = m ? (/SALIDA/.test(m[1]) ? 'S' : /ENTRADA/.test(m[1]) ? 'E' : m[1].slice(-1)) : 'M';
        return `${letra}-${m ? m[2] + m[3] : '0000'}-${h.toString(36).toUpperCase().slice(-4).padStart(4, '0')}`;
    },

    // ---------------------------------------------------------------- bitácora de intentos de marcación
    // Cada toque de "Registrar" deja eventos en 'logs' (colección de solo creación: no se editan ni
    // borran desde la app). Fases: inicio → guardado | error | sin_conexion. Sirve de prueba ante un
    // reclamo: si no hay intento, no hubo marcación; si hay error, se ve el motivo y la hora.
    async registrarIntentoMarcacion(ev) {
        const id = `im_${String(ev.intento || '').replace(/[^A-Za-z0-9_-]/g, '')}_${String(ev.fase || 'evento').replace(/[^a-z_]/g, '')}`;
        await db.collection('logs').doc(id).set({
            ...ev,
            tipo_log: 'intento_marcacion',
            empleadoId: String(ev.empleadoId || ''),
            servidor: firebase.firestore.FieldValue.serverTimestamp()
        });
        return { ok: true };
    },

    async obtenerIntentosMarcacion(params) {
        const snap = await db.collection('logs').where('empleadoId', '==', String(params.empleadoId || '')).get();
        const desde = String(params.desde || '');
        return snap.docs.map(d => d.data())
            .filter(x => x.tipo_log === 'intento_marcacion' && (!desde || String(x.fecha || '') >= desde))
            .map(x => ({ ...x, servidor: x.servidor && x.servidor.toDate ? x.servidor.toDate().toISOString() : '' }))
            .sort((a, b) => String(a.dispositivo_ts || '').localeCompare(String(b.dispositivo_ts || '')));
    },

    async registrarLogWhatsApp(params) {
        let guardadoFirestore = false;
        try {
            if (typeof db !== 'undefined' && db) {
                if (params.logs && Array.isArray(params.logs)) {
                    const batch = db.batch();
                    params.logs.slice(0, 200).forEach(l => {
                        const ref = db.collection('logs_whatsapp').doc();
                        const docData = {};
                        for (const [k, v] of Object.entries(l || {})) {
                            if (k !== 'accion' && v !== undefined && typeof v !== 'function') {
                                docData[k] = v;
                            }
                        }
                        batch.set(ref, {
                            ...docData,
                            createdAt: firebase.firestore.FieldValue.serverTimestamp()
                        });
                    });
                    await batch.commit();
                    guardadoFirestore = true;
                } else {
                    const docData = {};
                    for (const [k, v] of Object.entries(params || {})) {
                        if (k !== 'accion' && v !== undefined && typeof v !== 'function') {
                            docData[k] = v;
                        }
                    }
                    await db.collection('logs_whatsapp').add({
                        ...docData,
                        createdAt: firebase.firestore.FieldValue.serverTimestamp()
                    });
                    guardadoFirestore = true;
                }
            }
        } catch (fe) {
            console.warn("Aviso guardando logs_whatsapp en Firestore:", fe);
        }

        // Respaldo asíncrono en segundo plano a Google Sheets vía POST (sin bloquear ni arrojar error de timeout)
        try {
            this._servidor({
                accion: 'registrarLogWhatsApp',
                ...params
            }, 30000, 0).catch(() => { });
        } catch (e) { }

        return { ok: true, guardado: guardadoFirestore };
    },

    async obtenerLogsWhatsApp(params) {
        const limite = params && params.limite ? parseInt(params.limite, 10) : 100;

        // 1. Intentar consultar desde Firestore (rápido y en tiempo real)
        if (typeof db !== 'undefined' && db) {
            try {
                let snap;
                try {
                    snap = await db.collection('logs_whatsapp')
                        .orderBy('createdAt', 'desc')
                        .limit(limite)
                        .get();
                } catch (orderErr) {
                    // Si no hay índice de createdAt aún, consultar con límite simple y ordenar en memoria
                    snap = await db.collection('logs_whatsapp')
                        .limit(limite * 2)
                        .get();
                }

                if (snap && !snap.empty) {
                    const logs = snap.docs.map(doc => {
                        const d = doc.data();
                        let f = d.fecha || '';
                        let h = d.hora || '';
                        if ((!f || !h) && d.createdAt && d.createdAt.toDate) {
                            const dateObj = d.createdAt.toDate();
                            if (!f) f = this._hoyStr(dateObj);
                            if (!h) h = dateObj.toTimeString().slice(0, 8);
                        }
                        return {
                            id: doc.id,
                            ...d,
                            fecha: f,
                            hora: h,
                            nombreEmpleado: d.nombreEmpleado || d.destinatario || d.nombre || '',
                            idEmpleado: d.idEmpleado || d.empleadoId || d.id || '',
                            tipoNotificacion: d.tipoNotificacion || d.tipo || 'General',
                            detalleRespuesta: d.detalleRespuesta || d.detalle || d.error || ''
                        };
                    });

                    // Ordenar por fecha y hora descendente
                    logs.sort((a, b) => {
                        const tA = (a.timestamp || `${a.fecha}T${a.hora}`) || '';
                        const tB = (b.timestamp || `${b.fecha}T${b.hora}`) || '';
                        return tB.localeCompare(tA);
                    });

                    return { ok: true, logs: logs.slice(0, limite) };
                }
            } catch (fe) {
                console.warn("Aviso leyendo logs_whatsapp en Firestore:", fe);
            }
        }

        // 2. Fallback a Google Sheets si Firestore no tiene registros o no está disponible
        try {
            const sheetsRes = await this._servidor({
                accion: 'obtenerLogsWhatsApp',
                ...params
            }, 15000, 0);
            return sheetsRes || { ok: true, logs: [] };
        } catch (e) {
            return { ok: true, logs: [], error: e.toString() };
        }
    },

    async guardarPermisoSupervisor(params) {
        try {
            const empleadoId = params.empleadoId?.toString();
            const fecha = params.fecha; // YYYY-MM-DD
            const tipo = params.tipo; // "personal" o "medico" o "justificado"
            const minutos = parseInt(params.mins !== undefined ? params.mins : params.minutos) || 0;
            const supervisorId = params.supervisorId || 'Supervisor';

            if (!empleadoId || !fecha) return { error: "Parámetros incompletos" };

            const updateField = tipo === 'personal'
                ? 'permiso_personal_mins'
                : (tipo === 'medico' ? 'permiso_medico_mins' : 'tiempo_justificado_mins');

            // 1. PRIMERO: Buscar y actualizar en la hoja REGISTROS de Google Sheets
            //    (solo días archivados: hoy vive en Firestore y llega a la hoja al archivar)
            const sheetsParams = { ...params, accion: 'guardarPermisoSupervisor' };
            const esPasado = fecha < this._hoyStr();
            let errorHoja = null;
            try {
                const resSheets = esPasado
                    ? await this._enviarCambioArchivado(sheetsParams, 1, 35000)
                    : { ok: true, msg: 'día actual: solo Firestore' };
                if (resSheets && resSheets.ok) {
                    console.log("✅ Permiso actualizado en Google Sheets (Hoja REGISTROS):", resSheets.msg || 'OK');
                } else if (resSheets && resSheets.error) {
                    console.warn("⚠️ Sheets reportó al guardar permiso:", resSheets.error);
                    errorHoja = resSheets.error;
                } else if (esPasado) {
                    errorHoja = 'el histórico no confirmó el cambio';
                }
            } catch (errSheets) {
                console.warn("⚠️ Advertencia al actualizar permiso en Google Sheets:", errSheets.message);
                errorHoja = errSheets.message || 'el histórico no respondió';
            }
            // Antes estos fallos se ignoraban y el panel decía «guardado» aunque el permiso no quedara registrado
            if (esPasado && errorHoja) return { error: errorHoja };

            // 2. EN FIRESTORE: Solo buscar y actualizar SI YA EXISTE. NUNCA crear nuevo documento.
            const regSnap = await db.collection('registros')
                .where('empleadoId', '==', empleadoId)
                .get();

            let entryDocId = null;
            let fallbackDocId = null;
            regSnap.forEach(doc => {
                const docData = this._processDoc(doc.id, doc.data());
                if (docData && docData.fecha === fecha) {
                    if (docData.tipo === 'ENTRADA') {
                        entryDocId = doc.id;
                    } else if (!fallbackDocId) {
                        fallbackDocId = doc.id;
                    }
                }
            });
            const targetDocId = entryDocId || fallbackDocId;

            const updateObj = { [updateField]: minutos };
            if (params.comentario !== undefined) {
                updateObj.razon_permiso = String(params.comentario || '').trim();
            }

            if (targetDocId) {
                await db.collection('registros').doc(targetDocId).update(updateObj);
            } else if (!esPasado) {
                // Hoy solo existe en Firestore: sin marcación del día no hay dónde guardar el permiso
                return { error: 'no hay marcaciones de ese día donde guardar el permiso (registre primero la entrada)' };
            } else {
                // Si no existía registro previo en Firestore, NO CREAR NUEVO DOCUMENTO para evitar duplicados con Google Sheets
                console.log(`ℹ️ [guardarPermisoSupervisor] No hay doc previo en Firestore para ${empleadoId} en ${fecha}. Actualizado en Sheets sin crear duplicado en Firestore.`);
            }

            // 3. Invalidar y refrescar cachés locales
            try {
                localStorage.removeItem('tcontrol_registros_cache_v1');
                localStorage.removeItem('tcontrol_registros_cache_v2');
                localStorage.removeItem(`tcontrol_archivados_cache_${empleadoId}_v1`);
                localStorage.removeItem(`tcontrol_archivados_cache_${empleadoId}_v2`);
                localStorage.removeItem('tcontrol_archivados_cache_v2');

                const CACHE_ARCHIVADOS_KEY = `tcontrol_archivados_cache_${empleadoId}_v2`;
                const storedArch = localStorage.getItem(CACHE_ARCHIVADOS_KEY);
                if (storedArch) {
                    const archData = JSON.parse(storedArch);
                    if (archData && Array.isArray(archData.registros)) {
                        const targetArch = archData.registros.find(r => r.fecha === fecha);
                        if (targetArch) {
                            targetArch[updateField] = minutos;
                            if (params.comentario !== undefined) targetArch.razon_permiso = String(params.comentario || '').trim();
                            localStorage.setItem(CACHE_ARCHIVADOS_KEY, JSON.stringify(archData));
                        }
                    }
                }
            } catch (e) { }

            return { ok: true };
        } catch (e) {
            console.error("Error in guardarPermisoSupervisor:", e);
            return { error: e.message };
        }
    },

    // Seguridad etapa 2: Firestore rechaza por las reglas (permission-denied) → se pide la contraseña si falta la
    // sesión de Firebase y se muestra un mensaje entendible en vez de "Missing or insufficient permissions"
    _esRechazoPermiso(e) {
        return !!e && (e.code === 'permission-denied' || /insufficient permissions/i.test(String(e.message || e)));
    },
    _mensajeError(e) {
        if (!this._esRechazoPermiso(e)) return (e && (e.message || e.toString())) || 'Error';
        const sinSesion = !(window.firebase && firebase.auth && firebase.auth().currentUser);
        if (sinSesion && window.SesionFirebase && window.SesionFirebase.pedirPorPermiso) window.SesionFirebase.pedirPorPermiso();
        return sinSesion
            ? 'Por seguridad, confirma tu contraseña y vuelve a intentarlo.'
            : 'No tienes permiso para hacer este cambio.';
    }
};

// Todas las funciones asíncronas del motor: un rechazo de las reglas se convierte en el mensaje de arriba
(function () {
    const FB = window.FirebaseBackend;
    Object.keys(FB).forEach(k => {
        const fn = FB[k];
        if (k.startsWith('_') || typeof fn !== 'function' || fn.constructor.name !== 'AsyncFunction') return;
        FB[k] = async function (...args) {
            try { return await fn.apply(this, args); }
            catch (e) {
                if (!FB._esRechazoPermiso(e)) throw e;
                const err = new Error(FB._mensajeError(e));
                err.code = 'permission-denied';
                throw err;
            }
        };
    });
})();

function parsearTimestamp(tsString) {
    if (!tsString) return null;
    tsString = String(tsString).trim();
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

console.log("🚀 Motor de Firebase inicializado y listo para usar.");

window.resetearPinesTodosLosEmpleados = async function (desvincularDispositivos = false) {
    if (!confirm("⚠️ ADVERTENCIA:\n\n¿Estás seguro de que deseas BORRAR las contraseñas de TODOS los empleados?\n\nAl hacerlo, ningún empleado tendrá contraseña guardada y cada usuario deberá ingresar a la app para registrar y confirmar su nueva contraseña personal.")) {
        return;
    }
    const confirmacion = prompt("Para confirmar la eliminación masiva de contraseñas, escribe exactamente la palabra: BORRAR");
    if (confirmacion !== 'BORRAR') {
        alert("Operación cancelada. El texto ingresado no coincide.");
        return;
    }

    console.log("Iniciando reseteo masivo de PINs...");
    try {
        let res = null;
        if (window.FirebaseBackend && window.USE_FIREBASE) {
            res = await window.FirebaseBackend.resetearPinesTodosLosEmpleados({ desvincularDispositivos });
        } else if (typeof jsonpRequest === 'function') {
            res = await jsonpRequest({ accion: 'resetearPinesEmpleados', desvincularDispositivos });
        } else if (window.FirebaseBackend) {
            res = await window.FirebaseBackend.resetearPinesTodosLosEmpleados({ desvincularDispositivos });
        }

        if (res && res.ok) {
            alert("✅ " + (res.mensaje || "Contraseñas restablecidas correctamente."));
        } else {
            alert("❌ Error: " + (res?.error || "No se pudo completar la operación."));
        }
        return res;
    } catch (e) {
        alert("❌ Error: " + e.message);
    }
};
