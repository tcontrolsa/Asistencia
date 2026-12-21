// =================== CONFIGURACIÓN ===================
var HOJA_EMPLEADOS = "EMPLEADOS";
var HOJA_REGISTROS = "REGISTROS";
var HOJA_VACACIONES = "VACACIONES";
var HOJA_CALCULAR_VACACIONES = "CALCULAR_vacaciones";
var HOJA_DESVINCULADOS = "DESVINCULADOS";
var HOJA_DISPOSITIVOS = "DISPOSITIVOS";
var HOJA_ALMUERZOS_EXTRA = "ALMUERZOS_EXTRA";
var HOJA_CONFIGURACION = "CONFIGURACION";
var HOJA_LOGS_WHATSAPP = "LOGS_WHATSAPP";
var LAT_EMPRESA = -0.1288771313385675;
var LNG_EMPRESA = -78.47896772889067;
var RADIO_METROS = 250;
var CLAVE_GUARDIA = "TCONTROL2026";

// Nombres de columnas para registros (A-R)
var COLUMNAS = {
  FECHA: 0,                   // A
  ID: 1,                      // B
  NOMBRE: 2,                  // C
  TIPO: 3,                    // D
  ALMUERZO: 4,                // E
  HORA: 5,                    // F
  LAT: 6,                     // G
  LNG: 7,                     // H
  DISPOSITIVO: 8,             // I
  TIMESTAMP: 9,               // J
  DIA: 10,                    // K
  MODO: 11,                   // L
  UBICACION: 11,              // L (Alias)
  HORAS_EXTRA: 12,            // M
  AUTORIZA: 13,               // N
  RAZON_SALIDA_TEMPRANA: 14,  // O
  QUIEN_JUSTIFICA: 15,        // P
  RAZON_ENTRADA_TARDIA: 16,   // Q
  QUIEN_JUSTIFICA_ENTRADA: 17,// R
  TIPO_SALIDA: 18,            // S
  RAZON_PERMISO: 19,          // T
  JUSTIFICADO: 20,            // U
  RAZON_AUSENCIA: 21,         // V (Alias)
  RAZON_JUSTIFICAC: 21,       // V
  PERMISO_PERSONAL_MINS: 22,  // W
  PERMISO_MEDICO_MINS: 23,    // X
  TIEMPO_JUSTIFICADO_MINS: 24, // Y
  CLIENTE_VISITA: 25           // Z (visita comercial: cliente de la entrada)
};

// Columnas de la hoja EMPLEADOS
var COLUMNAS_EMPLEADOS = {
  ID: 0,        // A
  NOMBRE: 1,    // B
  AREA: 2,      // C
  ACTIVO: 3,    // D
  FOTO_URL: 4,  // E
  ID_DISPOSITIVO: 5, // F
  PIN: 6,       // G
  DEVICE_TOKEN: 7, // H
  SUPERVISOR: 8, // I
  TELEFONO: 12,  // M
  CARGO: 13,    // N
  FECHA_NACIMIENTO: 17, // R
  BASE_LAT: 18,   // S
  BASE_LNG: 19    // T
};

// Columnas de la hoja DISPOSITIVOS
var COLUMNAS_DISPOSITIVOS = {
  ID_DISPOSITIVO: 0,
  ID_EMPLEADO: 1,
  FECHA_REGISTRO: 2,
  ULTIMO_USO: 3,
  ACTIVO: 4
};

// ========== LÓGICA DE CALENDARIO ECUADOR ==========
function obtenerDiaEcuador(fecha) {
  if (!fecha) fecha = new Date();
  const dias = ['DOMINGO', 'LUNES', 'MARTES', 'MIÉRCOLES', 'JUEVES', 'VIERNES', 'SÁBADO'];
  const diaSemana = dias[fecha.getDay()];
  
  if (esFeriadoEcuador(fecha)) {
    return `FERIADO (${diaSemana})`;
  }
  return diaSemana;
}

function esFeriadoEcuador(fecha) {
  const d = fecha.getDate();
  const m = fecha.getMonth() + 1; // 1-indexed
  const y = fecha.getFullYear();
  const fechaStr = `${d.toString().padStart(2,'0')}/${m.toString().padStart(2,'0')}`;
  
  // Feriados fijos Nacionales y Quito
  const feriadosFijos = [
    '01/01', // Año Nuevo
    '01/05', // Día del Trabajo
    '24/05', // Batalla de Pichincha
    '10/08', // Primer Grito de Independencia
    '09/10', // Independencia de Guayaquil
    '02/11', // Día de los Difuntos
    '03/11', // Independencia de Cuenca
    '06/12', // Fundación de Quito
    '25/12'  // Navidad
  ];
  
  if (feriadosFijos.includes(fechaStr)) return true;
  
  // Feriados móviles 2024 (Carnaval, Viernes Santo)
  if (y === 2024) {
    const moviles2024 = ['12/02', '13/02', '29/03'];
    if (moviles2024.includes(fechaStr)) return true;
  }
  // Feriados móviles 2025
  if (y === 2025) {
    const moviles2025 = ['03/03', '04/03', '18/04'];
    if (moviles2025.includes(fechaStr)) return true;
  }
  // Feriados móviles 2026
  if (y === 2026) {
    const moviles2026 = ['16/02', '17/02', '03/04', '26/06', '20/11', '07/12', '18/12'];
    if (moviles2026.includes(fechaStr)) return true;
  }
  
  return false;
}
// =====================================================

// =================== API BRIDGE ===================
function doGet(e) {
  // Si es para la interfaz original (para compatibilidad)
  if (e && e.parameter && e.parameter.pagina) {
    return servirHtmlOriginal(e);
  }
  
  // Siempre responder como JSONP para evitar CORS
  const callback = (e && e.parameter && e.parameter.callback) || 'callback';
  
  // Validación de API Key
  if (!e || !e.parameter || e.parameter.apiKey !== 'TCONTROL_SECURE_2026_XYZ') {
    const jsonString = JSON.stringify({ error: "No autorizado: API Key inválida o ausente" });
    return ContentService
      .createTextOutput(`${callback}(${jsonString})`)
      .setMimeType(ContentService.MimeType.JAVASCRIPT);
  }

  const params = {};
  
  // Copiar todos los parámetros excepto callback
  for (let key in e.parameter) {
    if (key !== 'callback') {
      params[key] = e.parameter[key];
    }
  }
  
  try {
    const resultado = procesarAccion(params);
    const jsonString = JSON.stringify(resultado);
    const jsonpResponse = `${callback}(${jsonString})`;
    
    return ContentService
      .createTextOutput(jsonpResponse)
      .setMimeType(ContentService.MimeType.JAVASCRIPT);
  } catch (error) {
    const jsonString = JSON.stringify({ error: error.toString() });
    const jsonpResponse = `${callback}(${jsonString})`;
    
    return ContentService
      .createTextOutput(jsonpResponse)
      .setMimeType(ContentService.MimeType.JAVASCRIPT);
  }
}

function doPost(e) {
  // Cuerpo JSON: si no lo es (formulario), se atiende como GET. Un error DENTRO de una acción se devuelve como
  // error; antes caía en doGet(e), que sin apiKey en la URL respondía "API Key inválida o ausente" y confundía.
  var data = null;
  try { if (e && e.postData && e.postData.contents) data = JSON.parse(e.postData.contents); } catch (eJson) { data = null; }
  try {
    // Webhook de OpenWA (soporte_autorespuesta.gs): no trae apiKey; se valida con el secreto de la URL
    if (e && e.parameter && e.parameter.webhook === 'soporte' && typeof procesarWebhookSoporte_ === 'function') {
      return ContentService.createTextOutput(JSON.stringify(procesarWebhookSoporte_(e.parameter, data)))
        .setMimeType(ContentService.MimeType.JSON);
    }
    if (data) {
      
      // Validación de API Key
      if (!data || data.apiKey !== 'TCONTROL_SECURE_2026_XYZ') {
        return ContentService
          .createTextOutput(JSON.stringify({ error: "No autorizado: API Key inválida o ausente" }))
          .setMimeType(ContentService.MimeType.JSON);
      }
      
      const rechazoPost = rechazoSeguridad_(data, true);
      if (rechazoPost) return ContentService.createTextOutput(JSON.stringify(rechazoPost)).setMimeType(ContentService.MimeType.JSON);

      if (data.accion === 'archivarRegistros') {
        return ContentService.createTextOutput(JSON.stringify(archivarRegistrosEnHojas_(data))).setMimeType(ContentService.MimeType.JSON);
      }

      if (data.accion === 'obtenerRegistrosArchivados') {
        var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('REGISTROS');
        if (!sheet) return ContentService.createTextOutput(JSON.stringify({ok: true, registros: []})).setMimeType(ContentService.MimeType.JSON);
        var dataRange = sheet.getDataRange().getValues();
        if (dataRange.length <= 1) return ContentService.createTextOutput(JSON.stringify({ok: true, registros: []})).setMimeType(ContentService.MimeType.JSON);
        
        var filterId = data.empleadoId ? String(data.empleadoId).trim() : null;
        var tz = Session.getScriptTimeZone();
        var registros = [];

        var headers = dataRange[0] || [];
        var colTJ = COLUMNAS.TIEMPO_JUSTIFICADO_MINS;
        var colPP = COLUMNAS.PERMISO_PERSONAL_MINS;
        var colPM = COLUMNAS.PERMISO_MEDICO_MINS;
        for (var c = 0; c < headers.length; c++) {
          var hNorm = String(headers[c] || '').toUpperCase().trim();
          if (hNorm === 'TIEMPO_JUSTIFICADO_MINS' || hNorm === 'TIEMPO_JUSTIFICADO' || hNorm === 'JUSTIFICADO_MINS') colTJ = c;
          if (hNorm === 'PERMISO_PERSONAL_MINS' || hNorm === 'PERMISO_PERSONAL') colPP = c;
          if (hNorm === 'PERMISO_MEDICO_MINS' || hNorm === 'PERMISO_MEDICO') colPM = c;
        }
        
        for (var i = 1; i < dataRange.length; i++) {
          var r = dataRange[i];
          // Filtrar por ID si se proporciona
          if (filterId && String(r[1]).trim() !== filterId) continue;

          // Formatear fecha correctamente
          var fechaVal = r[0];
          var fechaStr = '';
          if (fechaVal instanceof Date) {
            fechaStr = Utilities.formatDate(fechaVal, tz, 'yyyy-MM-dd');
          } else if (fechaVal) {
            var s = String(fechaVal).trim();
            if (/^\d{4}-\d{2}-\d{2}/.test(s)) {
              fechaStr = s.slice(0, 10);
            } else {
              var mYMD = s.match(/^(\d{4})[\/\-](\d{1,2})[\/\-](\d{1,2})/);
              if (mYMD) {
                fechaStr = mYMD[1] + '-' + mYMD[2].padStart(2,'0') + '-' + mYMD[3].padStart(2,'0');
              } else {
                var m1 = s.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})/);
                if (m1) {
                  fechaStr = m1[3] + '-' + m1[2].padStart(2,'0') + '-' + m1[1].padStart(2,'0');
                } else {
                  var d = new Date(s);
                  fechaStr = isNaN(d.getTime()) ? s : Utilities.formatDate(d, tz, 'yyyy-MM-dd');
                }
              }
            }
          }
          
          var horaVal = r[COLUMNAS.HORA];
          var horaStr = '';
          if (horaVal instanceof Date) {
            horaStr = Utilities.formatDate(horaVal, tz, 'HH:mm:ss');
          } else {
            horaStr = horaVal ? String(horaVal) : '';
          }
          
          var timestampVal = r[COLUMNAS.TIMESTAMP];
          var timestampStr = '';
          if (timestampVal instanceof Date) {
            timestampStr = Utilities.formatDate(timestampVal, tz, "yyyy-MM-dd'T'HH:mm:ss");
          } else if (timestampVal) {
            timestampStr = String(timestampVal).trim();
          }

          // FECHA (A) y HORA (F) mandan, igual que la lectura por GET (la que usan el panel y Postgres).
          // El TIMESTAMP solo completa lo que falte: en registros cargados días después marca cuándo se
          // cargaron, no el día de la jornada (antes tomaba siempre el TIMESTAMP y los movía de día).
          if (timestampVal && (!fechaStr || !horaStr)) {
            var rawTs = (timestampVal instanceof Date) ? Utilities.formatDate(timestampVal, tz, 'yyyy-MM-dd HH:mm:ss') : String(timestampVal).trim();
            var parsedTs = parsearTimestampGAS(rawTs);
            if (parsedTs) {
              if (!fechaStr) fechaStr = parsedTs.fecha;
              if (!horaStr) horaStr = parsedTs.hora;
              if (!timestampStr) timestampStr = parsedTs.timestampFormatted;
            }
          }
          
          var r_razonSalidaTemprana = r[COLUMNAS.RAZON_SALIDA_TEMPRANA]?String(r[COLUMNAS.RAZON_SALIDA_TEMPRANA]):'';
          var r_razonEntradaTardia = r[COLUMNAS.RAZON_ENTRADA_TARDIA]?String(r[COLUMNAS.RAZON_ENTRADA_TARDIA]):'';
          var valPP = (colPP < r.length) ? r[colPP] : undefined;
          var valPM = (colPM < r.length) ? r[colPM] : undefined;
          var valTJ = (colTJ < r.length) ? r[colTJ] : undefined;
          var r_permisoPersonalMins = (valPP !== undefined && valPP !== '' && !isNaN(Number(valPP))) ? Number(valPP) : 0;
          var r_permisoMedicoMins = (valPM !== undefined && valPM !== '' && !isNaN(Number(valPM))) ? Number(valPM) : 0;
          var r_tiempoJustificadoMins = (valTJ !== undefined && valTJ !== '' && !isNaN(Number(valTJ))) ? Number(valTJ) : 0;
          
          registros.push({
            fecha: fechaStr, 
            empleadoId: r[COLUMNAS.ID]?String(r[COLUMNAS.ID]):'', 
            nombre: r[COLUMNAS.NOMBRE]?String(r[COLUMNAS.NOMBRE]):'', 
            tipo: r[COLUMNAS.TIPO]?String(r[COLUMNAS.TIPO]):'', 
            almuerzo: r[COLUMNAS.ALMUERZO]?String(r[COLUMNAS.ALMUERZO]):'', 
            hora: horaStr, 
            lat: r[COLUMNAS.LAT]?String(r[COLUMNAS.LAT]):'', 
            lng: r[COLUMNAS.LNG]?String(r[COLUMNAS.LNG]):'', 
            dispositivo: r[COLUMNAS.DISPOSITIVO]?String(r[COLUMNAS.DISPOSITIVO]):'', 
            timestamp: r[COLUMNAS.TIMESTAMP]?String(r[COLUMNAS.TIMESTAMP]):'', 
            dia: r[COLUMNAS.DIA]?String(r[COLUMNAS.DIA]):'', 
            modo: r[COLUMNAS.MODO]?String(r[COLUMNAS.MODO]):'', 
            horasExtra: r[COLUMNAS.HORAS_EXTRA]?String(r[COLUMNAS.HORAS_EXTRA]):'', 
            autoriza: r[COLUMNAS.AUTORIZA]?String(r[COLUMNAS.AUTORIZA]):'', 
            razonSalidaTemprana: r_razonSalidaTemprana,
            razon_salida_temprana: r_razonSalidaTemprana,
            razon_salida: r_razonSalidaTemprana,
            razonEntradaTardia: r_razonEntradaTardia,
            razon_entrada_tardia: r_razonEntradaTardia,
            permiso_personal_mins: r_permisoPersonalMins,
            permiso_medico_mins: r_permisoMedicoMins,
            tiempo_justificado_mins: r_tiempoJustificadoMins
          });
        }
        return ContentService.createTextOutput(JSON.stringify({ok: true, registros: registros})).setMimeType(ContentService.MimeType.JSON);
      }
      
      if (data.accion === 'escribirHojaActualizar') {
        var res = escribirHojaActualizar(data);
        return ContentService.createTextOutput(JSON.stringify(res)).setMimeType(ContentService.MimeType.JSON);
      }

      // Piloto de biometría (biometria.gs): huella/rostro del celular para confirmar la contraseña, solo por POST
      if (String(data.accion || '').indexOf('bio') === 0 && typeof bioAccion === 'function') {
        return ContentService.createTextOutput(JSON.stringify(bioAccion(data))).setMimeType(ContentService.MimeType.JSON);
      }
      // Seguridad etapa 1 (sesion_firebase.gs): permiso de Firebase Auth tras verificar la contraseña, solo por POST
      if (data.accion === 'sesionFirebase' && typeof emitirSesionFirebase === 'function') {
        return ContentService.createTextOutput(JSON.stringify(emitirSesionFirebase(data)))
          .setMimeType(ContentService.MimeType.JSON);
      }
      // Firma para el puente de WhatsApp (firma_whatsapp.gs): solo con sesión
      if (data.accion === 'tokenWhatsapp' && typeof tokenWhatsapp === 'function') {
        return ContentService.createTextOutput(JSON.stringify(tokenWhatsapp(data))).setMimeType(ContentService.MimeType.JSON);
      }
      // Campo (campo_odoo.gs): botón «Sincronizar con Odoo» del panel; la sesión ya la comprobó rechazoSeguridad_
      if (data.accion === 'campoSincronizarOdoo' && typeof campoSincronizarManual === 'function') {
        return ContentService.createTextOutput(JSON.stringify(campoSincronizarManual(data))).setMimeType(ContentService.MimeType.JSON);
      }
      // Avisos emergentes (push_fcm.gs): la app lo llama tras crear un aviso en la campana para enviarlo al instante
      if (data.accion === 'empujarPush' && typeof empujarPush === 'function') {
        return ContentService.createTextOutput(JSON.stringify(empujarPush())).setMimeType(ContentService.MimeType.JSON);
      }
      // Contraseñas en la hoja privada (credenciales.gs)
      if (['credEstado', 'credCrear', 'credCambiar', 'credAdmin'].indexOf(data.accion) !== -1 && typeof credEstado === 'function') {
        var fnCred = { credEstado: credEstado, credCrear: credCrear, credCambiar: credCambiar, credAdmin: credAdmin }[data.accion];
        return ContentService.createTextOutput(JSON.stringify(fnCred(data))).setMimeType(ContentService.MimeType.JSON);
      }
      // Copia del perfil a la hoja EMPLEADOS: exige la sesión de Firebase de quien llama
      if (data.accion === 'actualizarPerfilEmpleado') {
        return ContentService.createTextOutput(JSON.stringify(actualizarPerfilEmpleado(data))).setMimeType(ContentService.MimeType.JSON);
      }
      // Servidor de la oficina (sincronización con Postgres): lectura de 'empleados' con la cuenta de servicio
      if (data.accion === 'leerColeccionServidor' && typeof leerColeccionServidor === 'function') {
        return ContentService.createTextOutput(JSON.stringify(leerColeccionServidor(data)))
          .setMimeType(ContentService.MimeType.JSON);
      }
      // Seguridad etapa 3: copia de campos sensibles a empleados_privado (solo con el secreto del servidor)
      if (data.accion === 'copiarEmpleadosPrivado' && typeof copiarEmpleadosPrivado === 'function') {
        return ContentService.createTextOutput(JSON.stringify(copiarEmpleadosPrivado(data)))
          .setMimeType(ContentService.MimeType.JSON);
      }
      // Ticket de almuerzo del visitante (página pública): solo devuelve el ticket pedido
      if (data.accion === 'consultarTicketAlmuerzo' && typeof consultarTicketAlmuerzo === 'function') {
        return ContentService.createTextOutput(JSON.stringify(consultarTicketAlmuerzo(data)))
          .setMimeType(ContentService.MimeType.JSON);
      }
      if (data.accion === 'limpiarEmpleadosPublico' && typeof limpiarEmpleadosPublico === 'function') {
        return ContentService.createTextOutput(JSON.stringify(limpiarEmpleadosPublico(data)))
          .setMimeType(ContentService.MimeType.JSON);
      }
      // Documentos de permisos médicos y calamidad (permisos_documentos.gs): carpeta privada de Drive, con la
      // sesión de Firebase de quien llama
      if (data.accion === 'subirDocumentoPermiso' && typeof subirDocumentoPermiso === 'function') {
        return ContentService.createTextOutput(JSON.stringify(subirDocumentoPermiso(data))).setMimeType(ContentService.MimeType.JSON);
      }
      if (data.accion === 'verDocumentoPermiso' && typeof verDocumentoPermiso === 'function') {
        return ContentService.createTextOutput(JSON.stringify(verDocumentoPermiso(data))).setMimeType(ContentService.MimeType.JSON);
      }
      // Acceso de externos por celular (acceso_externo.gs): código por WhatsApp
      if (data.accion === 'pedirCodigoExterno' && typeof pedirCodigoExterno === 'function') {
        return ContentService.createTextOutput(JSON.stringify(pedirCodigoExterno(data))).setMimeType(ContentService.MimeType.JSON);
      }
      if (data.accion === 'canjearCodigoExterno' && typeof canjearCodigoExterno === 'function') {
        return ContentService.createTextOutput(JSON.stringify(canjearCodigoExterno(data))).setMimeType(ContentService.MimeType.JSON);
      }
      // Catering (catering_reporte.gs): invitados y detalle de almuerzos, con la sesión de Firebase de quien llama
      if (data.accion === 'reporteAlmuerzos' && typeof reporteAlmuerzos === 'function') {
        return ContentService.createTextOutput(JSON.stringify(reporteAlmuerzos(data))).setMimeType(ContentService.MimeType.JSON);
      }
      if (data.accion === 'sesionFirebaseGuardia' && typeof emitirSesionFirebaseGuardia === 'function') {
        return ContentService.createTextOutput(JSON.stringify(emitirSesionFirebaseGuardia(data)))
          .setMimeType(ContentService.MimeType.JSON);
      }

      // Citas médicas (citas.gs): ingreso y activación de la médica, solo por POST
      if (data.accion === 'tokenMedico' && typeof emitirTokenMedico === 'function') {
        return ContentService.createTextOutput(JSON.stringify(emitirTokenMedico(data))).setMimeType(ContentService.MimeType.JSON);
      }
      if (data.accion === 'citasEnlaceMedico' && typeof citasEnlaceMedico === 'function') {
        return ContentService.createTextOutput(JSON.stringify(citasEnlaceMedico(data))).setMimeType(ContentService.MimeType.JSON);
      }
      if (data.accion === 'cambiarClaveTerminalGuardia' && typeof cambiarClaveTerminalGuardia === 'function') {
        return ContentService.createTextOutput(JSON.stringify(cambiarClaveTerminalGuardia(data))).setMimeType(ContentService.MimeType.JSON);
      }
      if (data.accion === 'estadoClaveTerminalGuardia' && typeof estadoClaveTerminalGuardia === 'function') {
        return ContentService.createTextOutput(JSON.stringify(estadoClaveTerminalGuardia(data))).setMimeType(ContentService.MimeType.JSON);
      }
      if (data.accion === 'citasEnviarEnlaceMedico' && typeof citasEnviarEnlaceMedico === 'function') {
        return ContentService.createTextOutput(JSON.stringify(citasEnviarEnlaceMedico(data))).setMimeType(ContentService.MimeType.JSON);
      }
      if (data.accion === 'elegirAlmuerzo' && typeof elegirAlmuerzo === 'function') {
        return ContentService.createTextOutput(JSON.stringify(elegirAlmuerzo(data))).setMimeType(ContentService.MimeType.JSON);
      }
      if (data.accion === 'citasActivarMedico' && typeof citasActivarMedico === 'function') {
        return ContentService.createTextOutput(JSON.stringify(citasActivarMedico(data))).setMimeType(ContentService.MimeType.JSON);
      }

      // Evaluación de desempeño (evaluacion_desempeno.gs): token tras verificar el PIN, solo por POST
      if (data.accion === 'tokenEvaluacion' && typeof emitirTokenEvaluacion === 'function') {
        return ContentService.createTextOutput(JSON.stringify(emitirTokenEvaluacion(data)))
          .setMimeType(ContentService.MimeType.JSON);
      }
      // EPP conectado al Inventario de Odoo (epp_odoo.gs): el token se verifica en api.epp
      if (data.accion === 'eppOdoo' && typeof eppOdoo === 'function') {
        return ContentService.createTextOutput(JSON.stringify(eppOdoo(data)))
          .setMimeType(ContentService.MimeType.JSON);
      }
      if (data.accion === 'evalRpc' && typeof proxyEvaluacion === 'function') {
        return ContentService.createTextOutput(JSON.stringify(proxyEvaluacion(data)))
          .setMimeType(ContentService.MimeType.JSON);
      }

      // Plataforma de evaluación técnica (examenes.gs): envío de correos con el enlace del examen
      if (data.accion === 'examenEnviar' && typeof enviarCorreosExamen === 'function') {
        return ContentService.createTextOutput(JSON.stringify(enviarCorreosExamen(data)))
          .setMimeType(ContentService.MimeType.JSON);
      }

      // Registro de visitas (visitas.gs): token de portería y respaldo de la página pública, solo por POST
      if (data.accion === 'tokenGuardia' && typeof emitirTokenGuardia === 'function') {
        return ContentService.createTextOutput(JSON.stringify(emitirTokenGuardia(data)))
          .setMimeType(ContentService.MimeType.JSON);
      }
      // Respaldo de la portería de visitas si PostgREST no responde (visitas_respaldo.gs)
      if (data.accion === 'visitasRespaldo' && typeof procesarRespaldoVisitas === 'function') {
        return ContentService.createTextOutput(JSON.stringify(procesarRespaldoVisitas(data)))
          .setMimeType(ContentService.MimeType.JSON);
      }
      if (data.accion === 'visitaRpc' && typeof proxyVisitaPublica === 'function') {
        return ContentService.createTextOutput(JSON.stringify(proxyVisitaPublica(data)))
          .setMimeType(ContentService.MimeType.JSON);
      }
      // Calificación con IA de las respuestas de un examen (examenes.gs), por tandas
      if (data.accion === 'examenCalificarIA' && typeof calificarConIA === 'function') {
        return ContentService.createTextOutput(JSON.stringify(calificarConIA(data)))
          .setMimeType(ContentService.MimeType.JSON);
      }

      // Resultados de un examen por correo (examenes.gs), lo pide el evaluador
      if (data.accion === 'examenResultados' && typeof enviarResultadosExamen === 'function') {
        return ContentService.createTextOutput(JSON.stringify(enviarResultadosExamen(data)))
          .setMimeType(ContentService.MimeType.JSON);
      }

      // Página del examen (examenes.gs): respaldo de la red, se identifica con el token del enlace
      if (data.accion === 'examenRpc' && typeof proxyExamenPublico === 'function') {
        return ContentService.createTextOutput(JSON.stringify(proxyExamenPublico(data)))
          .setMimeType(ContentService.MimeType.JSON);
      }
      // Registro propio de colaboradores (registro.gs): respaldo de la página pública
      if (data.accion === 'registroRpc' && typeof proxyRegistroPublico === 'function') {
        return ContentService.createTextOutput(JSON.stringify(proxyRegistroPublico(data)))
          .setMimeType(ContentService.MimeType.JSON);
      }

      // Acciones con sesión (seguridad_acciones.gs): ya validadas arriba
      if (Object.prototype.hasOwnProperty.call(NIVEL_ACCION, String(data.accion))) {
        delete data.idToken;
        return ContentService.createTextOutput(JSON.stringify(procesarAccion(data, true))).setMimeType(ContentService.MimeType.JSON);
      }

      // Acceso seguro (acceso_seguro.gs): solo por POST, el PIN nunca viaja en la URL
      if (typeof ACCIONES_ACCESO !== 'undefined' && ACCIONES_ACCESO.indexOf(data.accion) !== -1) {
        return ContentService.createTextOutput(JSON.stringify(procesarAccesoSeguro(data)))
          .setMimeType(ContentService.MimeType.JSON);
      }

      // Credencial de campo (credencial_campo.gs): activación con PIN y verificación pública del QR
      if (typeof ACCIONES_CREDENCIAL_CAMPO !== 'undefined' && ACCIONES_CREDENCIAL_CAMPO.indexOf(data.accion) !== -1) {
        return ContentService.createTextOutput(JSON.stringify(procesarCredencialCampo(data)))
          .setMimeType(ContentService.MimeType.JSON);
      }
    }
  } catch (err) {
    var msg = String((err && err.message) || err);
    var sinServidor = /DNS|Address unavailable|timed? ?out|Tiempo de espera|no se pudo conectar|Exception: Request failed/i.test(msg);
    return ContentService.createTextOutput(JSON.stringify({
      ok: false, status: 503,
      error: sinServidor && typeof MSG_SIN_SERVIDOR !== 'undefined' ? MSG_SIN_SERVIDOR : 'El servidor no pudo completar la acción: ' + msg.slice(0, 200)
    })).setMimeType(ContentService.MimeType.JSON);
  }

  return doGet(e);
}

function doOptions(e) {
  var headers = {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "POST, GET, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
    "Access-Control-Max-Age": "86400"
  };
  return ContentService.createTextOutput("").setHeaders(headers);
}

// Cerradas por seguridad: solo pedían la API Key pública y leían o cambiaban datos con los que se entra a una cuenta
// (hoja EMPLEADOS: teléfono que recibe el código de recuperación, rol, contraseña antigua y dispositivo). La app y el
// panel ya no las usan (trabajan sobre Firestore). actualizarPerfilEmpleado sigue solo por POST y con sesión.
const ACCIONES_CERRADAS = [
  'actualizarPerfilEmpleado', 'obtenerInfoEmpleado', 'obtenerEstado', 'obtenerDatosSupervisor', 'exportarBaseDatosParaFirebase',
  'agregarSupervisor', 'eliminarSupervisor', 'registrarDispositivo', 'verificarPIN', 'verificarDispositivo', 'verificarToken',
  'desvincularDispositivo',
  // Fase 2: la app y el panel hacen esto en Firestore; aquí solo quedaba la vía sin sesión
  'guardarRegistro', 'obtenerRegistros', 'verificarCambios', 'actualizarBaseCampo', 'marcarAlmuerzoConsumido', 'obtenerListaCatering',
  'obtenerEstadisticasConsumo', 'obtenerEmpleadosTaller', 'actualizarAutorizacionExtras', 'listarSupervisores', 'obtenerConfiguraciones',
  'guardarConfiguraciones', 'toggleEmergencia', 'toggleCulturaTcontrol', 'obtenerConfiguracionWhatsApp', 'guardarModalidadSupervisor',
  'verificarClaveGuardia'
];

/**
 * Archivado a las hojas REGISTROS, VACACIONES y ALMUERZOS_EXTRA (con deduplicación y candado).
 * data = { registros: [...], almuerzosExtra: [...] }. Lo usan doPost (panel de supervisor) y el archivado
 * automático nocturno (archivado_automatico.gs). Devuelve { ok, guardados, ... } o { ok:false, error }.
 */
function archivarRegistrosEnHojas_(data) {
    // Un archivado a la vez: con dos paneles abiertos o con los reintentos del panel, dos ejecuciones
    // simultáneas leían las claves antes de que la otra escribiera y duplicaban filas (VACACIONES ×4).
    var lockArchivo = LockService.getDocumentLock();
    if (!lockArchivo.tryLock(30000)) {
      return { ok: false, error: 'Otro archivado en curso (lock): reintenta en unos segundos' };
    }
    try {
    var tz = SpreadsheetApp.getActiveSpreadsheet().getSpreadsheetTimeZone() || "GMT-5";
    var normDate = function(v) {
      if (!v) return '';
      if (v instanceof Date) return Utilities.formatDate(v, tz, "yyyy-MM-dd");
      var s = String(v).trim();
      var mDMY = s.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})/);
      if (mDMY) return mDMY[3] + '-' + ('0' + mDMY[2]).slice(-2) + '-' + ('0' + mDMY[1]).slice(-2);
      var mYMD = s.match(/^(\d{4})[/-](\d{1,2})[/-](\d{1,2})/);
      if (mYMD) return mYMD[1] + '-' + ('0' + mYMD[2]).slice(-2) + '-' + ('0' + mYMD[3]).slice(-2);
      return s;
    };
    var normTime = function(v) {
      if (!v) return '';
      if (v instanceof Date) return Utilities.formatDate(v, tz, "HH:mm");
      var s = String(v).trim();
      var m = s.match(/^(\d{1,2}):(\d{2})/);
      if (m) return ('0' + m[1]).slice(-2) + ':' + m[2];
      return s;
    };

    var sheetRegs = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('REGISTROS');
    if (!sheetRegs) {
      sheetRegs = SpreadsheetApp.getActiveSpreadsheet().insertSheet('REGISTROS');
      sheetRegs.appendRow(['FECHA', 'ID', 'NOMBRE', 'TIPO', 'ALMUERZO', 'HORA', 'LAT', 'LNG', 'DISPOSITIVO', 'TIMESTAMP', 'DIA', 'MODO', 'HORAS_EXTRA', 'AUTORIZA', 'RAZON_SALIDA_TEMPRANA', 'QUIEN_JUSTIFICA', 'RAZON_ENTRADA_TARDIA', 'QUIEN_JUSTIFICA_ENTRADA', 'TIPO_SALIDA', 'RAZON_PERMISO', 'JUSTIFICADO', 'RAZON_JUSTIFICAC', 'PERMISO_PERSONAL_MINS', 'PERMISO_MEDICO_MINS', 'TIEMPO_JUSTIFICADO_MINS', 'CLIENTE_VISITA']);
    }
    // Hoja ya existente: se agrega la columna Z (CLIENTE_VISITA) una sola vez
    if (sheetRegs.getLastColumn() < 26) {
      if (sheetRegs.getMaxColumns() < 26) sheetRegs.insertColumnsAfter(sheetRegs.getMaxColumns(), 26 - sheetRegs.getMaxColumns());
      sheetRegs.getRange(1, 26).setValue('CLIENTE_VISITA');
    }
    var sheetVacs = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('VACACIONES');
    if (!sheetVacs) {
      sheetVacs = SpreadsheetApp.getActiveSpreadsheet().insertSheet('VACACIONES');
      sheetVacs.appendRow(['FECHA', 'ID', 'NOMBRE', 'TIPO', 'ALMUERZO', 'HORA', 'LAT', 'LNG', 'DISPOSITIVO', 'TIMESTAMP', 'DIA', 'MODO', 'HORAS_EXTRA', 'AUTORIZA', 'RAZON_SALIDA_TEMPRANA', 'QUIEN_JUSTIFICA', 'RAZON_ENTRADA_TARDIA', 'QUIEN_JUSTIFICA_ENTRADA', 'TIPO_SALIDA', 'RAZON_PERMISO', 'JUSTIFICADO', 'RAZON_JUSTIFICAC', 'PERMISO_PERSONAL_MINS', 'PERMISO_MEDICO_MINS', 'TIEMPO_JUSTIFICADO_MINS']);
    }
    
    var registros = data.registros || [];
    var almuerzosExtra = data.almuerzosExtra || [];
    if ((!registros || registros.length === 0) && (!almuerzosExtra || almuerzosExtra.length === 0)) {
      return {ok: true, mensaje: "Sin registros para archivar" };
    }

    // Cachear claves existentes de REGISTROS para evitar duplicados
    var existingRegKeys = {};
    var existingAbsenceRow = {}; // kFecha + '|' + kId -> rowIndex (1-indexed)
    var existingAbsenceTipo = {}; // kFecha + '|' + kId -> tipo de esa fila
    var filasVacacionEnRegistros = []; // vacaciones que quedaron en REGISTROS: se quitan al pasar a VACACIONES
    var lastRowRegs = sheetRegs.getLastRow();
    if (lastRowRegs > 1) {
      var dataExistenteRegs = sheetRegs.getRange(2, 1, lastRowRegs - 1, 6).getValues();
      for (var k = 0; k < dataExistenteRegs.length; k++) {
        var fRow = dataExistenteRegs[k];
        var kFecha = normDate(fRow[0]);
        var kId = String(fRow[1]).trim();
        var kTipo = String(fRow[3]).trim().toUpperCase();
        var kHora = normTime(fRow[5]);
        if (kFecha && kId) {
          existingRegKeys[kFecha + '|' + kId + '|' + kTipo + '|' + kHora] = true;
          if (esAusenciaTipo(kTipo) || kTipo === 'FALTA') {
            existingAbsenceRow[kFecha + '|' + kId] = k + 2;
            existingAbsenceTipo[kFecha + '|' + kId] = kTipo;
          }
        }
      }
    }

    // Cachear claves existentes de VACACIONES para evitar duplicados
    var existingVacKeys = {};
    var lastRowVacs = sheetVacs.getLastRow();
    if (lastRowVacs > 1) {
      var dataExistenteVacs = sheetVacs.getRange(2, 1, lastRowVacs - 1, 4).getValues();
      for (var kv = 0; kv < dataExistenteVacs.length; kv++) {
        var vRow = dataExistenteVacs[kv];
        var vFecha = normDate(vRow[0]);
        var vId = String(vRow[1]).trim();
        var vTipo = String(vRow[3]).trim().toUpperCase();
        if (vFecha && vId) {
          existingVacKeys[vFecha + '|' + vId + '|' + vTipo] = true;
        }
      }
    }

    var filasRegs = [];
    var filasVacs = [];
    var omitidosRegs = 0;

    for (var i = 0; i < registros.length; i++) {
      var r = registros[i];
      var tsStr = r.timestamp ? String(r.timestamp) : new Date().toISOString();
      
      var r_fecha = r.fecha || '';
      var r_id = r.empleadoId || '';
      var r_nombre = r.nombre || '';
      var r_tipo = r.tipo || '';
      var r_almuerzo = r.almuerzo || '';
      var r_hora = r.hora || '';
      var r_lat = r.lat || '';
      var r_lng = r.lng || '';
      var r_dispositivo = r.dispositivo || '';
      var r_dia = r.dia || '';
      var r_modo = r.modo || '';
      var r_horasExtra = r.horasExtra || '';
      var r_autoriza = r.autoriza || '';
      var r_razonSalidaTemprana = r.razon_salida_temprana || r.razonSalidaTemprana || r.razon_salida || '';
      var r_quienJustifica = r.quien_justifica || r.quienJustifica || '';
      var r_razonEntradaTardia = r.razon_entrada_tardia || r.razonEntradaTardia || '';
      var r_quienJustificaEntrada = r.quien_justifica_entrada || r.quienJustificaEntrada || '';
      var r_tipoSalida = r.tipo_salida || r.tipoSalida || '';
      var r_razonPermiso = r.razon_permiso || r.razonPermiso || '';
      var r_justificado = r.justificado || '';
      var r_razonJustificac = r.razon_justificac || r.razon_ausencia || '';
      var r_permisoPersonalMins = r.permiso_personal_mins || 0;
      var r_permisoMedicoMins = r.permiso_medico_mins || 0;
      var r_tiempoJustificadoMins = r.tiempo_justificado_mins || 0;
      var r_clienteVisita = r.cliente_visita ? String(r.cliente_visita).slice(0, 80) : '';

      var esVacaciones = (String(r_tipo).toUpperCase() === 'VACACIONES' || String(r_tipo).toUpperCase() === 'VACACION');

      if (esVacaciones) {
        // Si esta vacación quedó también en REGISTROS (escritura inmediata antigua), se quita de ahí
        var keyAbsVac = normDate(r_fecha) + '|' + String(r_id).trim();
        var tipoEnRegs = existingAbsenceTipo[keyAbsVac];
        if (existingAbsenceRow[keyAbsVac] && (tipoEnRegs === 'VACACIONES' || tipoEnRegs === 'VACACION')) {
          filasVacacionEnRegistros.push(existingAbsenceRow[keyAbsVac]);
          delete existingAbsenceRow[keyAbsVac];
          delete existingAbsenceTipo[keyAbsVac];
        }
        var keyVac = normDate(r_fecha) + '|' + String(r_id).trim() + '|' + String(r_tipo).trim().toUpperCase();
        if (existingVacKeys[keyVac]) {
          omitidosRegs++;
          continue;
        }
        existingVacKeys[keyVac] = true;
        // Rellenar únicamente FECHA, ID, TIPO, TIMESTAMP
        var rowVac = [
          r_fecha, r_id, '', r_tipo, '', '', '', '', '', tsStr,
          '', '', '', '', '', '', '', '', '', '', '', '', '', '', ''
        ];
        filasVacs.push(rowVac);
      } else {
        var normF = normDate(r_fecha);
        var normId = String(r_id).trim();
        var normT = String(r_tipo).trim().toUpperCase();
        var keyReg = normF + '|' + normId + '|' + normT + '|' + normTime(r_hora);
        if (existingRegKeys[keyReg]) {
          omitidosRegs++;
          continue;
        }

        var keyAbs = normF + '|' + normId;
        if ((esAusenciaTipo(normT) || normT === 'FALTA') && existingAbsenceRow[keyAbs]) {
          var targetRow = existingAbsenceRow[keyAbs];
          sheetRegs.getRange(targetRow, COLUMNAS.TIPO + 1).setValue(r_tipo);
          sheetRegs.getRange(targetRow, COLUMNAS.HORA + 1).setValue(r_hora || '00:00:00');
          sheetRegs.getRange(targetRow, COLUMNAS.JUSTIFICADO + 1).setValue(r_justificado || 'SI');
          sheetRegs.getRange(targetRow, COLUMNAS.RAZON_AUSENCIA + 1).setValue(r_razonJustificac || r_tipo);
          if (r_modo) sheetRegs.getRange(targetRow, COLUMNAS.MODO + 1).setValue(r_modo);
          if (r_quienJustifica) sheetRegs.getRange(targetRow, COLUMNAS.QUIEN_JUSTIFICA + 1).setValue(r_quienJustifica);
          omitidosRegs++;
          continue;
        }

        existingRegKeys[keyReg] = true;
        if (esAusenciaTipo(normT) || normT === 'FALTA') {
          existingAbsenceRow[keyAbs] = sheetRegs.getLastRow() + filasRegs.length + 1;
        }
        filasRegs.push([
          r_fecha, r_id, r_nombre, r_tipo, r_almuerzo, r_hora, r_lat, r_lng, r_dispositivo, tsStr,
          r_dia, r_modo, r_horasExtra, r_autoriza, r_razonSalidaTemprana, r_quienJustifica,
          r_razonEntradaTardia, r_quienJustificaEntrada, r_tipoSalida, r_razonPermiso,
          r_justificado, r_razonJustificac, r_permisoPersonalMins, r_permisoMedicoMins, r_tiempoJustificadoMins, r_clienteVisita
        ]);
      }
    }
    if (filasRegs.length > 0) {
      sheetRegs.getRange(sheetRegs.getLastRow() + 1, 1, filasRegs.length, filasRegs[0].length).setValues(filasRegs);
    }
    if (filasVacs.length > 0) {
      sheetVacs.getRange(sheetVacs.getLastRow() + 1, 1, filasVacs.length, filasVacs[0].length).setValues(filasVacs);
    }
    // Quitar de REGISTROS las vacaciones que ya quedaron en VACACIONES (de abajo hacia arriba)
    filasVacacionEnRegistros.sort(function (a, b) { return b - a; }).forEach(function (fila) {
      sheetRegs.deleteRow(fila);
    });

    // Archivado en bloque de Almuerzos Extra / Invitados
    var filasAlm = [];
    var omitidosAlm = 0;
    if (almuerzosExtra && almuerzosExtra.length > 0) {
      var sheetAlm = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('ALMUERZOS_EXTRA');
      if (!sheetAlm) {
        sheetAlm = SpreadsheetApp.getActiveSpreadsheet().insertSheet('ALMUERZOS_EXTRA');
        sheetAlm.appendRow(["FECHA", "NOMBRE", "EMPRESA", "TIPO", "CANTIDAD", "HORA_REGISTRO", "TIMESTAMP", "OBSERVACIONES", "SUPERVISOR_ID"]);
      }

      var existingAlmKeys = {};
      var lastRowAlm = sheetAlm.getLastRow();
      if (lastRowAlm > 1) {
        var dataExistenteAlm = sheetAlm.getRange(2, 1, lastRowAlm - 1, 6).getValues();
        for (var ka = 0; ka < dataExistenteAlm.length; ka++) {
          var aRow = dataExistenteAlm[ka];
          var aFecha = normDate(aRow[0]);
          var aNombre = String(aRow[1]).trim().toUpperCase();
          var aTipo = String(aRow[3]).trim().toUpperCase();
          var aHora = normTime(aRow[5]);
          if (aFecha && aNombre) {
            existingAlmKeys[aFecha + '|' + aNombre + '|' + aTipo + '|' + aHora] = true;
          }
        }
      }

      for (var j = 0; j < almuerzosExtra.length; j++) {
        var a = almuerzosExtra[j];
        var a_fecha = a.fecha || '';
        var a_nombre = a.nombre || (a.invitado ? (a.invitado + (a.empleadoNombre ? ' (Inv. de ' + a.empleadoNombre + ')' : '')) : 'Almuerzo Extra');
        var a_empresa = a.empresa || '';
        var a_tipo = a.subtipo || a.tipo || a.tipoSolicitud || 'ALMUERZO_EXTRA';
        var a_cantidad = parseInt(a.cantidad) || 1;
        var a_hora = a.hora || a.horaRegistro || '';
        var a_ts = a.timestamp ? String(a.timestamp) : new Date().toISOString();
        var a_obs = a.observacionesCompletas || a.observaciones || '';
        var a_supId = a.empleadoId || a.supervisorId || '';

        var keyAlm = normDate(a_fecha) + '|' + String(a_nombre).trim().toUpperCase() + '|' + String(a_tipo).trim().toUpperCase() + '|' + normTime(a_hora);
        if (existingAlmKeys[keyAlm]) {
          omitidosAlm++;
          continue;
        }
        existingAlmKeys[keyAlm] = true;
        filasAlm.push([a_fecha, a_nombre, a_empresa, a_tipo, a_cantidad, a_hora, a_ts, a_obs, a_supId]);
      }
      if (filasAlm.length > 0) {
        sheetAlm.getRange(sheetAlm.getLastRow() + 1, 1, filasAlm.length, filasAlm[0].length).setValues(filasAlm);
      }
    }

    return {
      ok: true, 
      guardados: filasRegs.length, 
      vacacionesGuardadas: filasVacs.length,
      almuerzosExtraGuardados: filasAlm.length,
      omitidosDuplicadosRegs: omitidosRegs,
      omitidosDuplicadosAlm: omitidosAlm
    };
    } finally {
      lockArchivo.releaseLock();
    }
}

// validada: la llamada ya pasó por rechazoSeguridad_ en doPost (seguridad_acciones.gs)
function procesarAccion(params, validada) {
  const accion = params.accion;
  
  if (!accion) {
    return { error: "No se especificó acción" };
  }
  if (ACCIONES_CERRADAS.indexOf(String(accion)) !== -1) {
    return { ok: false, cerrada: true, error: "Esta acción ya no está disponible sin iniciar sesión. Actualiza la aplicación." };
  }
  if (validada !== true) {
    const rechazo = rechazoSeguridad_(params, false);
    if (rechazo) return rechazo;
  }
  
  console.log("Procesando acción:", accion);   // sin parámetros: llevan datos personales
  
  // Enrutamiento
  switch(accion) {
    // Sistema principal
    case 'verificarDispositivo':
      return verificarDispositivoTienePIN(params.deviceToken);
      
    case 'registrarDispositivo':
      return registrarDispositivoConPIN(params.empleadoId, params.pin, params.deviceToken);
      
    case 'verificarPIN':
      return verificarPIN(params.pin, params.deviceToken, params.empleadoId);
      
    case 'actualizarPerfilEmpleado':
      return actualizarPerfilEmpleado(params);
      
    case 'obtenerEstado':
      return obtenerEstadoPorIdODevice(params.id, params.deviceToken);
      
    case 'guardarRegistro':
      let datosRegistro = params;
      if (params.datos && typeof params.datos === 'string') {
        try {
          datosRegistro = JSON.parse(params.datos);
        } catch(e) {}
      }
      return guardarRegistro(datosRegistro);
      
    case 'obtenerRegistros':
      return obtenerRegistrosEmpleado(params.empleadoId);
      
    case 'obtenerDatosSupervisor':
      return obtenerDatosSupervisorConTimestamp();
      
    case 'actualizarBaseCampo':
      return actualizarBaseCampo(params.empleadoId, params.lat, params.lng);

    case 'verificarCambios':
      return verificarCambiosRegistros(params.ultimoTimestamp, params.totalRegistros);
      
    case 'desvincularDispositivo':
      return desvincularDispositivo(params.empleadoId, params.deviceToken);
      
    case 'verificarToken':
      return verificarTokenValido(params.token, params.empleadoId);
      
    case 'obtenerInfoEmpleado':
      return obtenerInfoEmpleado(params.id);
      
    case 'obtenerAlmuerzosExtra':
      return obtenerAlmuerzosExtra();

    case 'exportarHojaHistorico':
      return exportarHojaHistorico_(params);
      
    case 'eliminarAlmuerzoExtra':
      return eliminarAlmuerzoExtra(params);
    
    // Terminal Guardia
    case 'verificarClaveGuardia':
      return verificarClaveGuardia(params);
    
    // Catering
    case 'obtenerListaCatering':
      return obtenerListaCatering(params);
    
    case 'marcarAlmuerzoConsumido':
      return marcarAlmuerzoConsumido(params);
    
    case 'obtenerEstadisticasConsumo':
      return obtenerEstadisticasConsumo(params);

    case 'actualizarAlmuerzoSupervisor':
      return actualizarAlmuerzoSupervisor(params);

    case 'obtenerDescargoLegal':
      return obtenerDescargoLegalDatosPersonales();

    // MIGRACIÓN FIREBASE
    case 'exportarBaseDatosParaFirebase':
      return exportarBaseDatosParaFirebase();
    // Administración
    case 'resetearPinesEmpleados':
      return resetearPinesEmpleados(params);
      
    case 'obtenerConfiguraciones':
      return obtenerConfiguraciones();
      
    case 'guardarConfiguraciones':
      let configData = params.configuraciones;
      if (typeof configData === 'string') {
        try {
          configData = JSON.parse(configData);
        } catch(e) { return { error: "Formato de configuración inválido" }; }
      }
      return guardarConfiguraciones(configData);

    case 'toggleEmergencia':
      return toggleEmergencia(params.activa, params.nombre, params.empleadoId);

    case 'obtenerPreguntasCultura':
      return obtenerPreguntasCultura();

    case 'guardarPreguntasCultura':
      return guardarPreguntasCultura(params);

    case 'toggleCulturaTcontrol':
      return { ok: true, habilitado: params.habilitado };

    case 'obtenerConfiguracionWhatsApp':
      return obtenerConfiguracionWhatsApp();

    case 'guardarConfiguracionWhatsApp':
      return guardarConfiguracionWhatsApp(params);
      
    case 'obtenerRegistrosArchivados':
      // hoja=VACACIONES la usa la sincronización con la base histórica (mismas 25 columnas que REGISTROS)
      var nombreHojaArch = String(params.hoja || '').toUpperCase() === 'VACACIONES' ? 'VACACIONES' : 'REGISTROS';
      var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(nombreHojaArch);
      if (!sheet) return { ok: true, registros: [], hoja: nombreHojaArch };
      var empIdReq = params.empleadoId ? String(params.empleadoId).trim() : null;
      // `ultimas`: solo las últimas N filas (lo recién archivado queda al final). Lo usa la pasada
      // rápida de la base histórica tras archivar; sin el parámetro lee toda la hoja como siempre.
      var ultimasN = parseInt(params.ultimas, 10) || 0;
      var filaInicialArch = 2;
      var dataRange;
      if (ultimasN > 0 && !empIdReq) {
        var ultFila = sheet.getLastRow();
        if (ultFila < 2) return { ok: true, registros: [], hoja: nombreHojaArch, filaInicial: 2 };
        var nCols = Math.max(sheet.getLastColumn(), 25);
        filaInicialArch = Math.max(2, ultFila - ultimasN + 1);
        dataRange = [sheet.getRange(1, 1, 1, nCols).getValues()[0]]
          .concat(sheet.getRange(filaInicialArch, 1, ultFila - filaInicialArch + 1, nCols).getValues());
      } else {
        dataRange = sheet.getDataRange().getValues();
      }
      if (dataRange.length <= 1) return { ok: true, registros: [] };
      var registros = [];
      var tz = Session.getScriptTimeZone() || 'America/Guayaquil';

      var headers = dataRange[0] || [];
      var colTJ = COLUMNAS.TIEMPO_JUSTIFICADO_MINS;
      var colPP = COLUMNAS.PERMISO_PERSONAL_MINS;
      var colPM = COLUMNAS.PERMISO_MEDICO_MINS;
      var colCV = -1;
      for (var c = 0; c < headers.length; c++) {
        var hNorm = String(headers[c] || '').toUpperCase().trim();
        if (hNorm === 'CLIENTE_VISITA') colCV = c;
        if (hNorm === 'TIEMPO_JUSTIFICADO_MINS' || hNorm === 'TIEMPO_JUSTIFICADO' || hNorm === 'JUSTIFICADO_MINS') colTJ = c;
        if (hNorm === 'PERMISO_PERSONAL_MINS' || hNorm === 'PERMISO_PERSONAL') colPP = c;
        if (hNorm === 'PERMISO_MEDICO_MINS' || hNorm === 'PERMISO_MEDICO') colPM = c;
      }

      for (var i = 1; i < dataRange.length; i++) {
        var r = dataRange[i];
        var rEmpId = r[1]?String(r[1]).trim():'';
        // Si se pide un empleado especifico, saltar los demas
        if (empIdReq && rEmpId !== empIdReq) continue;
        
        var tsVal = r[9];
        var fechaVal = r[0];
        var horaVal = r[5];
        var fechaStr = '';
        var horaStr = '';

        // 1. Extraer prioritariamente desde columna FECHA (A) usando normFechaStr
        if (fechaVal) {
          fechaStr = normFechaStr(fechaVal);
        }

        // 2. Si no hay FECHA, extraer desde TIMESTAMP (J)
        if (!fechaStr && tsVal) {
          var parsedTs = parsearTimestampGAS(tsVal);
          if (parsedTs) {
            fechaStr = parsedTs.fecha;
            if (!horaVal) horaStr = parsedTs.hora;
          }
        }

        // Extraer HORA
        if (!horaStr && horaVal) {
          if (horaVal instanceof Date) {
            horaStr = Utilities.formatDate(horaVal, tz, 'HH:mm:ss');
          } else {
            var h = String(horaVal).trim();
            if (/^\d{4}-\d{2}-\d{2}T/.test(h)) {
              horaStr = h.split('T')[1].split('.')[0].substring(0, 8);
            } else {
              var mTime = h.match(/\b(\d{1,2}:\d{2}(?::\d{2})?)\b/);
              horaStr = mTime ? mTime[1] : h;
            }
          }
        }

        var valPP = (colPP < r.length) ? r[colPP] : undefined;
        var valPM = (colPM < r.length) ? r[colPM] : undefined;
        var valTJ = (colTJ < r.length) ? r[colTJ] : undefined;

        registros.push({
          fecha: fechaStr, empleadoId: rEmpId, nombre: r[2]?String(r[2]):'', tipo: r[3]?String(r[3]):'', almuerzo: r[4]?String(r[4]):'', hora: horaStr, lat: r[6]?String(r[6]):'', lng: r[7]?String(r[7]):'', dispositivo: r[8]?String(r[8]):'', timestamp: r[9]?String(r[9]):'', dia: r[10]?String(r[10]):'', modo: r[11]?String(r[11]):'', horasExtra: r[12]?String(r[12]):'', autoriza: r[13]?String(r[13]):'', razonSalidaTemprana: r[14]?String(r[14]):'', quienJustifica: r[15]?String(r[15]):'', razonEntradaTardia: r[16]?String(r[16]):'', quienJustificaEntrada: r[17]?String(r[17]):'', tipoSalida: r[18]?String(r[18]):'', razonPermiso: r[19]?String(r[19]):'', justificado: r[20]?String(r[20]):'', razon_justificac: r[21]?String(r[21]):'',
          permiso_personal_mins: (valPP !== undefined && valPP !== '' && !isNaN(Number(valPP))) ? Number(valPP) : 0,
          permiso_medico_mins:   (valPM !== undefined && valPM !== '' && !isNaN(Number(valPM))) ? Number(valPM) : 0,
          tiempo_justificado_mins: (valTJ !== undefined && valTJ !== '' && !isNaN(Number(valTJ))) ? Number(valTJ) : 0,
          cliente_visita: (colCV >= 0 && colCV < r.length && r[colCV]) ? String(r[colCV]) : ''
        });
      }
      return { ok: true, registros: registros, hoja: nombreHojaArch, filaInicial: filaInicialArch };

    case 'justificarDia':
    case 'actualizarRegistroArchivado':
    case 'actualizarRegistroGeneral':
      return actualizarRegistroArchivado(params);
      
    case 'eliminarRegistro':
    case 'eliminarRegistroArchivado':
      return eliminarRegistroArchivado(params);

    case 'agregarSupervisor':
      return agregarSupervisor(params.empleadoId);
      
    case 'eliminarSupervisor':
      return eliminarSupervisor(params.empleadoId);
      
    case 'eliminarEmpleadoDefinitivo':
      return eliminarEmpleadoDefinitivo(params);
      
    case 'desvincularColaborador':
      return desvincularColaborador(params);

    case 'listarDesvinculados':
      return listarDesvinculados();

    case 'exportarCalcularVacaciones':
      return exportarCalcularVacaciones();

    case 'registrarLogWhatsApp':
      return registrarLogWhatsApp(params);

    case 'obtenerLogsWhatsApp':
      return obtenerLogsWhatsApp(params);
      
    case 'listarSupervisores':
      return listarSupervisores();
      
    case 'registrarAlmuerzoExtra':
      return registrarAlmuerzoExtra(params);

    case 'obtenerEmpleadosTaller':
      return obtenerEmpleadosTaller();
      
    case 'actualizarAutorizacionExtras':
      return actualizarAutorizacionExtras(params.empleadoId, params.autorizado);
      
    case 'crearReporteGoogleSheets':
      return crearReporteGoogleSheets(params);
      
    case 'escribirHojaActualizar':
      return escribirHojaActualizar(params);
      
    case 'leerHojaActualizar':
      return leerHojaActualizar();

    case 'guardarPermisoSupervisor':
      return guardarPermisoSupervisor(params);

    case 'guardarModalidadSupervisor':
      return guardarModalidadSupervisor(params);

    case 'archivarMenuConsumido':
      return archivarMenuConsumido(params);

    case 'obtenerHistorialMenuSugerencias':
      return obtenerHistorialMenuSugerencias();

    case 'obtenerVacacionesEmpleado':
      return obtenerVacacionesEmpleado(params);

    case 'tokenHistorico':
      return emitirTokenHistorico(params);

    // Réplica desde la cola de Postgres (sync-historico) → hoja EVALUACIONES
    case 'guardarEvaluacion':
      return guardarEvaluacionEnHoja(params);

    case 'eliminarEvaluacion':
      return eliminarEvaluacionEnHoja(params);

    // Registro de visitas (visitas.gs): avisos desde la cola de Postgres
    case 'notificarCita':
      return typeof notificarCita === 'function' ? notificarCita(params) : { ok: false, error: 'citas.gs no publicado' };

    case 'notificarVisita':
      return typeof notificarVisita === 'function' ? notificarVisita(params) : { ok: false, error: 'visitas.gs no publicado' };

    // Registro propio de colaboradores (registro.gs): avisos desde la cola de Postgres
    case 'enviarRegistro':
      return typeof enviarRegistro === 'function' ? enviarRegistro(params) : { ok: false, error: 'registro.gs no publicado' };
    case 'avisoRegistro':
      return typeof avisoRegistro === 'function' ? avisoRegistro(params) : { ok: false, error: 'registro.gs no publicado' };

    default:
      return { error: `Acción no reconocida: ${accion}` };
  }
}

/**
 * JWT (HS256) de solo lectura para el PostgREST de la base fría (tcontrol_historico).
 * El secreto vive en Propiedades del script → PGRST_JWT_SECRET (mismo valor que db/.env);
 * nunca en el código ni en el frontend. Vigencia: 12 horas.
 */
// Solo con sesión de Firebase (seguridad_acciones.gs deja en params._quien a la persona verificada).
// api.encolar_cambio_archivado (025_sesion_ediciones.sql) decide con estos datos quién puede editar.
function emitirTokenHistorico(params) {
  var quien = params && params._quien;
  if (!quien) return { ok: false, sinSesion: true, error: MSG_SIN_SESION };
  var secreto = PropertiesService.getScriptProperties().getProperty('PGRST_JWT_SECRET');
  if (!secreto) return { ok: false, error: 'PGRST_JWT_SECRET no configurado en Propiedades del script' };

  var b64url = function (bytesOrString) {
    return Utilities.base64EncodeWebSafe(bytesOrString).replace(/=+$/, '');
  };
  var gestor = ROLES_GESTOR.indexOf(quien.rol) !== -1;
  var exp = Math.floor(Date.now() / 1000) + 8 * 3600;
  var header = b64url(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  var payload = b64url(JSON.stringify({
    role: 'tcontrol_lector', sesion: true, uid: quien.uid, empleado_id: quien.uid, rol: quien.rol,
    gestor: gestor, tthh: gestor ? false : esTthhSeguridad_(quien.uid), exp: exp
  }));
  var firma = b64url(Utilities.computeHmacSha256Signature(header + '.' + payload, secreto));
  return { ok: true, token: header + '.' + payload + '.' + firma, exp: exp, uid: quien.uid };
}

/** Ejecutar desde el editor (▶) para comprobar la configuración antes de publicar. */
function probarTokenHistorico() {
  var res = emitirTokenHistorico({ _quien: { uid: 'PRUEBA', rol: 'colaborador' } });
  if (!res.ok) throw new Error(res.error);
  Logger.log('Token emitido correctamente (vence ' + new Date(res.exp * 1000) + ')');
}

function normalizarHeaderAKey(header) {
  if (header === null || header === undefined) return "";
  var clean = String(header).trim().toLowerCase();
  
  // Quitar acentos para comparación robusta
  var conAcentos = "áéíóúüñ";
  var sinAcentos = "aeiouun";
  var s = "";
  for (var i = 0; i < clean.length; i++) {
    var char = clean.charAt(i);
    var idx = conAcentos.indexOf(char);
    s += idx !== -1 ? sinAcentos.charAt(idx) : char;
  }
  
  if (s === "id/cedula" || s === "id / cedula" || s === "id" || s === "cedula") return "id";
  if (s === "nombre completo" || s === "nombre") return "nombre";
  if (s === "area") return "area";
  if (s === "cargo") return "cargo";
  if (s === "pin") return "pin";
  if (s === "dispositivo / enlace pagos" || s === "dispositivo" || s === "enlace pagos" || s === "dispositivo/enlace pagos" || s === "id_dispositivo") return "id_dispositivo";
  if (s === "supervisor (si/no)" || s === "supervisor") return "supervisor";
  if (s === "activo (si/no)" || s === "activo") return "activo";
  if (s === "url foto" || s === "foto" || s === "foto url" || s === "foto_url") return "foto_url";
  if (s === "latitud base" || s === "latitud" || s === "baselat" || s === "latitud_base") return "baseLat";
  if (s === "longitud base" || s === "longitud" || s === "baselng" || s === "longitud_base") return "baseLng";
  if (s === "fecha nacimiento" || s === "fecha_nacimiento" || s === "f. nacimiento" || s === "fechanacimiento") return "fechaNacimiento";
  if (s === "autorizar extras (si/no)" || s === "autorizar extras" || s === "authextras" || s === "auth extras") return "authExtras";
  
  // Normalizar encabezados personalizados a camelCase
  s = s.replace(/[^a-z0-9_ ]/g, "");
  var parts = s.split(/[\s_]+/);
  var key = parts[0];
  for (var j = 1; j < parts.length; j++) {
    key += parts[j].charAt(0).toUpperCase() + parts[j].slice(1);
  }
  return key;
}

function escribirHojaActualizar(params) {
  try {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    let sheet = ss.getSheetByName("ACTUALIZAR");
    if (sheet) {
      sheet.clear();
    } else {
      sheet = ss.insertSheet("ACTUALIZAR");
    }
    
    let empleados = [];
    if (params.empleados) {
      try {
        empleados = typeof params.empleados === 'string' ? JSON.parse(params.empleados) : params.empleados;
      } catch(e) {
        return { error: "Formato de empleados inválido: " + e.toString() };
      }
    }
    
    let columnas = [];
    if (params.columnas) {
      try {
        columnas = typeof params.columnas === 'string' ? JSON.parse(params.columnas) : params.columnas;
      } catch(e) {}
    }
    
    let encabezados = [];
    if (params.encabezados) {
      try {
        encabezados = typeof params.encabezados === 'string' ? JSON.parse(params.encabezados) : params.encabezados;
      } catch(e) {}
    }
    
    // Fallback en caso de que no se envíen columnas o encabezados
    if (columnas.length === 0) {
      columnas = ['id', 'nombre', 'area', 'cargo', 'pin', 'supervisor', 'activo', 'foto_url', 'baseLat', 'baseLng', 'fechaNacimiento', 'telefono'];
      encabezados = ['ID/Cédula', 'Nombre completo', 'Área', 'Cargo', 'PIN', 'Supervisor (SI/NO)', 'Activo (SI/NO)', 'URL Foto', 'Latitud Base', 'Longitud Base', 'Fecha Nacimiento', 'Teléfono'];
    }
    
    // Escribir cabecera
    sheet.getRange(1, 1, 1, encabezados.length).setValues([encabezados]);
    sheet.getRange(1, 1, 1, encabezados.length).setFontWeight("bold")
               .setBackground("#1e3a8a")
               .setFontColor("#ffffff")
               .setHorizontalAlignment("center");
    
    if (empleados.length > 0) {
      const filas = empleados.map(function(e) {
        return columnas.map(function(col) {
          var val = e[col];
          return val !== null && val !== undefined ? String(val) : '';
        });
      });
      
      sheet.getRange(2, 1, filas.length, encabezados.length).setValues(filas);
      sheet.getRange(2, 1, filas.length, encabezados.length).setHorizontalAlignment("left");
    }
    
    // Auto ajustar
    for (let col = 1; col <= encabezados.length; col++) {
      sheet.autoResizeColumn(col);
    }
    
    return { ok: true, url: ss.getUrl() + "#gid=" + sheet.getSheetId() };
  } catch(e) {
    return { error: e.toString() };
  }
}

function leerHojaActualizar() {
  try {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const sheet = ss.getSheetByName("ACTUALIZAR");
    if (!sheet) {
      return { error: "La hoja 'ACTUALIZAR' no existe. Primero debe descargar la información." };
    }
    
    const dataRange = sheet.getDataRange().getValues();
    if (dataRange.length <= 1) {
      return { error: "La hoja 'ACTUALIZAR' está vacía o solo contiene cabeceras." };
    }
    
    // Buscar la fila de cabeceras de forma dinámica
    let headerRowIdx = -1;
    let keys = [];
    let idxId = -1;
    let idxNombre = -1;
    
    // Buscamos en las primeras 10 filas
    const maxHeaderRowsSearch = Math.min(dataRange.length, 10);
    for (let rIdx = 0; rIdx < maxHeaderRowsSearch; rIdx++) {
      const row = dataRange[rIdx];
      const tempKeys = row.map(function(h) {
        return normalizarHeaderAKey(h);
      });
      const tempIdxId = tempKeys.indexOf("id");
      const tempIdxNombre = tempKeys.indexOf("nombre");
      if (tempIdxId !== -1 && tempIdxNombre !== -1) {
        headerRowIdx = rIdx;
        keys = tempKeys;
        idxId = tempIdxId;
        idxNombre = tempIdxNombre;
        break;
      }
    }
    
    if (headerRowIdx === -1) {
      const headersFallback = dataRange[0] || [];
      return { 
        error: "La hoja 'ACTUALIZAR' debe contener al menos las columnas 'ID/Cédula' y 'Nombre completo'. Primera fila encontrada: " + headersFallback.join(", ") 
      };
    }
    
    const headers = dataRange[headerRowIdx];
    const empleados = [];
    // Omitir cabecera y filas anteriores
    for (let i = headerRowIdx + 1; i < dataRange.length; i++) {
      const r = dataRange[i];
      const id = r[idxId] ? String(r[idxId]).trim() : '';
      const nombre = r[idxNombre] ? String(r[idxNombre]).trim() : '';
      
      if (!id || !nombre) continue; // Saltar filas vacías o sin ID/Nombre
      
      const emp = {};
      for (let colIdx = 0; colIdx < keys.length; colIdx++) {
        const key = keys[colIdx];
        if (!key) continue;
        
        let val = r[colIdx];
        
        // Formatear/Limpiar campos específicos
        if (key === "id") {
          val = id;
        } else if (key === "nombre") {
          val = nombre;
        } else if (key === "supervisor") {
          val = String(val || 'NO').trim().toUpperCase() === 'SI' ? 'SI' : 'NO';
        } else if (key === "activo") {
          val = String(val || 'SI').trim().toUpperCase() === 'NO' ? 'NO' : 'SI';
        } else if (key === "baseLat" || key === "baseLng") {
          val = val !== null && val !== undefined ? String(val).trim() : '';
        } else if (val instanceof Date) {
          // Formato fecha legible para fechas normales
          val = Utilities.formatDate(val, Session.getScriptTimeZone(), 'yyyy-MM-dd');
        } else {
          val = val !== null && val !== undefined ? String(val).trim() : '';
        }
        
        emp[key] = val;
      }
      empleados.push(emp);
    }
    
    return { ok: true, empleados: empleados };
  } catch(e) {
    return { error: e.toString() };
  }
}

function crearReporteGoogleSheets(params) {
  try {
    const ss = SpreadsheetApp.getActive();
    let nombreReporte = params.nombreReporte || "Reporte_Personalizado";
    // Limitar longitud del nombre de la hoja (max 30 caracteres) y caracteres ilegales
    nombreReporte = nombreReporte.replace(/[\/\\\?\*\[\]:]/g, '_').substring(0, 30);

    // Nunca sobrescribir (borrar) hojas del sistema: más abajo se elimina la hoja existente con el mismo nombre
    const HOJAS_PROTEGIDAS = [HOJA_EMPLEADOS, HOJA_REGISTROS, HOJA_VACACIONES, HOJA_CALCULAR_VACACIONES, HOJA_DESVINCULADOS,
      HOJA_DISPOSITIVOS, HOJA_ALMUERZOS_EXTRA, HOJA_CONFIGURACION, HOJA_LOGS_WHATSAPP, "ACTUALIZAR", "AUDITORIA_ALMUERZOS",
      "BASE", "CONSUMO_ALMUERZOS", "CULTURA_PREGUNTAS", "HISTORIAL_MENU", "REPORTE_MANTENIMIENTO"];
    const nombreUpper = nombreReporte.trim().toUpperCase();
    if (HOJAS_PROTEGIDAS.some(function(h) { return String(h).toUpperCase() === nombreUpper; })) {
      return { error: "Nombre de reporte no permitido: coincide con una hoja del sistema (" + nombreReporte + ")" };
    }

    let headers = [];
    let filas = [];
    
    if (params.headers) {
      try {
        headers = JSON.parse(params.headers);
      } catch(e) {
        headers = String(params.headers).split(',');
      }
    }
    
    if (params.filas) {
      try {
        filas = JSON.parse(params.filas);
      } catch(e) {
        return { error: "Formato de filas inválido" };
      }
    }

    if (!headers.length || !filas.length) {
      return { error: "No se proporcionaron datos suficientes para el reporte" };
    }

    // Si ya existe una hoja con el mismo nombre, eliminarla para sobrescribir
    let sheetExistente = ss.getSheetByName(nombreReporte);
    if (sheetExistente) {
      ss.deleteSheet(sheetExistente);
    }

    const sheet = ss.insertSheet(nombreReporte);
    
    // Escribir cabeceras
    sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
    
    // Estilizar cabeceras (Fondo Azul, Letras Blancas, Negrita, Centrado)
    const headerRange = sheet.getRange(1, 1, 1, headers.length);
    headerRange.setFontWeight("bold")
               .setBackground("#1e40af")
               .setFontColor("#ffffff")
               .setHorizontalAlignment("center");
               
    // Escribir datos
    sheet.getRange(2, 1, filas.length, headers.length).setValues(filas);
    
    // Estilizar alineación de datos
    const dataRange = sheet.getRange(2, 1, filas.length, headers.length);
    dataRange.setFontFamily("Arial");
    
    // Auto-ajustar columnas
    for (let col = 1; col <= headers.length; col++) {
      sheet.autoResizeColumn(col);
    }

    return { 
      ok: true, 
      mensaje: "Reporte creado exitosamente en Google Sheets", 
      url: ss.getUrl() + "#gid=" + sheet.getSheetId() 
    };
  } catch (error) {
    console.error("Error en crearReporteGoogleSheets:", error);
    return { error: error.toString() };
  }
}

function resetearPinesEmpleados(params) {
  try {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const sheet = ss.getSheetByName(HOJA_EMPLEADOS);
    if (!sheet) return { error: "Hoja de empleados no encontrada" };

    const lastRow = sheet.getLastRow();
    if (lastRow <= 1) return { ok: true, mensaje: "No hay empleados registrados" };

    // Limpiar columna de PIN (columna G / índice 7)
    const pinCol = COLUMNAS_EMPLEADOS.PIN + 1;
    const range = sheet.getRange(2, pinCol, lastRow - 1, 1);
    range.clearContent();

    return { ok: true, mensaje: `PINs reseteados para ${lastRow - 1} empleados en Google Sheets` };
  } catch (e) {
    return { error: e.toString() };
  }
}

function servirHtmlOriginal(e) {
  let pagina = e.parameter.pagina;
  
  if (pagina === "guardia") {
    return HtmlService.createHtmlOutputFromFile("guardia")
      .setTitle("Terminal Guardia")
      .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
  } else if (pagina === "dashboard") {
    return HtmlService.createHtmlOutputFromFile("dashboard")
      .setTitle("Dashboard Empleado")
      .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
  } else if (pagina === "admin") {
    return HtmlService.createHtmlOutputFromFile("admin")
      .setTitle("Panel de Administración")
      .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
  } else if (pagina === "supervisor") {
    return HtmlService.createHtmlOutputFromFile("supervisor")
      .setTitle("Supervisor - Control 2026")
      .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
  } else {
    return HtmlService.createHtmlOutputFromFile("index")
      .setTitle("Control de Asistencia")
      .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
  }
}

// =================== UTILIDADES ===================
// Global para doPost (archivarRegistros) y actualizarRegistroArchivado, que la usan fuera de guardarRegistro.
// Debe mantenerse igual a la versión local de guardarRegistro.
function esAusenciaTipo(tipo) {
  const t = String(tipo || '').toUpperCase().trim();
  if (t === 'TRABAJO_DE_CAMPO' || t === 'SALIDA_A_CAMPO') return true;
  return !['ENTRADA', 'SALIDA', 'ESTADO', 'SOLO_ALMUERZO', 'ENTRADA_CAMPO', 'SALIDA_CAMPO', 'RETORNO_CAMPO'].includes(t);
}

function calcularDistancia(lat1, lon1, lat2, lon2) {
  // Convertir a números por si acaso
  lat1 = parseFloat(lat1);
  lon1 = parseFloat(lon1);
  lat2 = parseFloat(lat2);
  lon2 = parseFloat(lon2);
  
  const R = 6371000;
  const dLat = (lat2 - lat1) * Math.PI / 180;
  const dLon = (lon2 - lon1) * Math.PI / 180;
  const a = Math.sin(dLat/2) ** 2 +
    Math.cos(lat1 * Math.PI / 180) *
    Math.cos(lat2 * Math.PI / 180) *
    Math.sin(dLon/2) ** 2;
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

function formatearFecha(fecha, formato = "yyyy-MM-dd") {
  if (!fecha) return "";
  return Utilities.formatDate(fecha, Session.getScriptTimeZone(), formato);
}

function normFechaStr(val) {
  if (!val) return '';
  var tz = Session.getScriptTimeZone() || "GMT-5";
  if (val instanceof Date) return Utilities.formatDate(val, tz, 'yyyy-MM-dd');
  var s = String(val).trim();
  var mYMD = s.match(/^(\d{4})[/-](\d{1,2})[/-](\d{1,2})/);
  if (mYMD) return mYMD[1] + '-' + String(mYMD[2]).padStart(2, '0') + '-' + String(mYMD[3]).padStart(2, '0');
  var mDMY = s.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})/);
  if (mDMY) return mDMY[3] + '-' + String(mDMY[2]).padStart(2, '0') + '-' + String(mDMY[1]).padStart(2, '0');
  return s;
}

function formatearHoraCell(val) {
  if (val instanceof Date) {
    return Utilities.formatDate(val, Session.getScriptTimeZone(), 'HH:mm:ss');
  }
  if (!val) return '';
  let rawStr = String(val).trim();
  if (rawStr.includes(' ') && rawStr.includes(':')) {
    try {
      let parsed = new Date(rawStr);
      if (!isNaN(parsed.getTime())) {
        return Utilities.formatDate(parsed, Session.getScriptTimeZone(), 'HH:mm:ss');
      }
    } catch(e) {}
  }
  // Si tiene el formato HH:MM o HH:MM:SS, asegurar formato correcto
  return rawStr;
}

function convertirUrlDrive(url) {
  if (!url) return null;
  if (url.includes('lh3.googleusercontent.com')) return url;
  
  let fileId = null;
  const matchFileD = url.match(/\/file\/d\/([a-zA-Z0-9_-]+)/);
  if (matchFileD) fileId = matchFileD[1];
  const matchId = url.match(/[?&]id=([a-zA-Z0-9_-]+)/);
  if (matchId) fileId = matchId[1];
  const matchD = url.match(/\/d\/([a-zA-Z0-9_-]+)/);
  if (matchD) fileId = matchD[1];
  const matchOpen = url.match(/open\?id=([a-zA-Z0-9_-]+)/);
  if (matchOpen) fileId = matchOpen[1];
  
  if (fileId) return `https://lh3.googleusercontent.com/d/${fileId}`;
  return url;
}

function esEmpleadoActivo(valorActivo) {
  if (valorActivo === null || valorActivo === undefined) return false;
  if (typeof valorActivo === 'boolean') return valorActivo === true;
  if (typeof valorActivo === 'number') return valorActivo === 1;
  if (typeof valorActivo === 'string') {
    const valor = valorActivo.toString().trim().toUpperCase();
    return ['SI', 'S', 'TRUE', 'T', 'ACTIVO', '1'].includes(valor);
  }
  return false;
}

// =================== SISTEMA DE PIN ===================
function verificarDispositivoTienePIN(deviceToken) {
  try {
    const sheet = SpreadsheetApp.getActive().getSheetByName(HOJA_EMPLEADOS);
    const data = sheet.getDataRange().getValues();
    for (let i = 1; i < data.length; i++) {
      const tokenGuardado = data[i][COLUMNAS_EMPLEADOS.DEVICE_TOKEN]?.toString().trim();
      const pinGuardado = data[i][COLUMNAS_EMPLEADOS.PIN]?.toString().trim();
      const activo = esEmpleadoActivo(data[i][COLUMNAS_EMPLEADOS.ACTIVO]);
      if (tokenGuardado === deviceToken && activo) {
        const tienePin = (pinGuardado !== "");
        return { 
          registrado: true,
          tienePin: tienePin,
          empleado: {
            id: data[i][COLUMNAS_EMPLEADOS.ID]?.toString().trim(),
            nombre: data[i][COLUMNAS_EMPLEADOS.NOMBRE]
          }
        };
      }
    }
    return { registrado: false, tienePin: false };
  } catch (error) {
    console.error("Error en verificarDispositivoTienePIN:", error);
    return { error: error.toString(), registrado: false, tienePin: false };
  }
}

function registrarDispositivoConPIN(empleadoId, pin, deviceToken, rawPin) {
  // getDocumentLock: varios usuarios pueden registrar dispositivos al mismo tiempo
  // pero necesitamos evitar que el mismo empleado se registre dos veces en paralelo
  const lock = LockService.getDocumentLock();
  try {
    lock.waitLock(15000);
    const empleadoLimpio = empleadoId ? empleadoId.toString().trim() : "";
    const pinLimpio = pin ? pin.toString().trim() : "";
    const rawPinLimpio = rawPin ? rawPin.toString().trim() : "";
    
    if (!empleadoLimpio) return { error: "ID de empleado no válido" };
    if (!pinLimpio) return { error: "Contraseña no válida" };
    
    const infoEmpleado = obtenerInfoEmpleado(empleadoLimpio);
    if (!infoEmpleado.encontrado) return { error: "Empleado no encontrado" };
    if (!infoEmpleado.activo) return { error: "Empleado inactivo" };
    
    const sheetEmpleados = SpreadsheetApp.getActive().getSheetByName(HOJA_EMPLEADOS);
    const data = sheetEmpleados.getDataRange().getValues();
    let filaEmpleado = -1;
    for (let i = 1; i < data.length; i++) {
      const idActual = data[i][COLUMNAS_EMPLEADOS.ID].toString().trim();
      if (idActual === empleadoLimpio) { filaEmpleado = i + 1; break; }
    }
    if (filaEmpleado === -1) return { error: "No se encontró al empleado en la hoja" };
    
    const pinExistente = data[filaEmpleado - 1][COLUMNAS_EMPLEADOS.PIN]?.toString().trim() || "";
    
    if (pinExistente === "") {
      if ((rawPinLimpio && rawPinLimpio.length < 4) || (!rawPinLimpio && pinLimpio.length < 4)) {
        return { error: "Por seguridad, la contraseña debe contener al menos 4 caracteres." };
      }
    } else {
      const coincide = (pinExistente === pinLimpio) || (rawPinLimpio && pinExistente === rawPinLimpio);
      if (!coincide) {
        return { error: "Contraseña incorrecta. Si la olvidaste, solicita a Recursos Humanos / Administrador el restablecimiento." };
      }
    }
    
    if (pinExistente === "" || pinExistente.length < 20) {
      sheetEmpleados.getRange(filaEmpleado, COLUMNAS_EMPLEADOS.PIN + 1).setValue(pinLimpio);
    }
    sheetEmpleados.getRange(filaEmpleado, COLUMNAS_EMPLEADOS.DEVICE_TOKEN + 1).setValue(deviceToken);
    
    const sheetDispositivos = SpreadsheetApp.getActive().getSheetByName(HOJA_DISPOSITIVOS);
    if (sheetDispositivos) {
      const ahora = new Date();
      sheetDispositivos.appendRow([deviceToken, empleadoLimpio, ahora, ahora, "SI"]);
    }
    return { ok: true, esVinculacionExistente: pinExistente !== "" };
  } catch (error) {
    console.error("Error en registrarDispositivoConPIN:", error);
    return { error: error.toString() };
  } finally { lock.releaseLock(); }
}

function verificarPIN(pin, deviceToken, empleadoId) {
  try {
    const sheet = SpreadsheetApp.getActive().getSheetByName(HOJA_EMPLEADOS);
    const data = sheet.getDataRange().getValues();
    
    // Verificación estricta por ID y contraseña de cada empleado
    for (let i = 1; i < data.length; i++) {
      const idGuardado = data[i][COLUMNAS_EMPLEADOS.ID]?.toString().trim();
      const pinGuardado = data[i][COLUMNAS_EMPLEADOS.PIN]?.toString().trim();
      const activo = esEmpleadoActivo(data[i][COLUMNAS_EMPLEADOS.ACTIVO]);
      
      const idCoincide = !empleadoId || (idGuardado === empleadoId.toString().trim());
      
      if (idCoincide) {
        if (!pinGuardado || pinGuardado === "") {
          return {
            error: "Tu cuenta aún no tiene contraseña configurada. Por favor, haz clic en 'Vincular Dispositivo' para establecerla.",
            valido: false,
            debeRegistrarPin: true
          };
        }
        if (pinGuardado === pin && activo) {
          const tokenGuardado = data[i][COLUMNAS_EMPLEADOS.DEVICE_TOKEN]?.toString().trim();
          if (tokenGuardado !== deviceToken) {
            sheet.getRange(i + 1, COLUMNAS_EMPLEADOS.DEVICE_TOKEN + 1).setValue(deviceToken);
            const sheetDispositivos = SpreadsheetApp.getActive().getSheetByName(HOJA_DISPOSITIVOS);
            if (sheetDispositivos) {
              const ahora = new Date();
              sheetDispositivos.appendRow([deviceToken, data[i][COLUMNAS_EMPLEADOS.ID].toString().trim(), ahora, ahora, "SI"]);
            }
          }
          const idEmpleado = data[i][COLUMNAS_EMPLEADOS.ID].toString().trim();
          const info = obtenerEstadoPorIdODevice(idEmpleado, null);
          const rawSup = (data[i][COLUMNAS_EMPLEADOS.SUPERVISOR] || '').toString().trim().toUpperCase();
          const esSupervisor = (rawSup === 'SI' || rawSup === 'SUPERVISOR' || rawSup === 'SUPERVISOR ADMIN' || rawSup === 'SUPERVISOR_ADMIN' || rawSup === 'ADMIN');
          // Si el PIN tiene menos de 20 caracteres, es un PIN antiguo (no es SHA-256)
          const debeActualizarPassword = pinGuardado.length < 20;
          return {
            valido: true,
            debeActualizarPassword: debeActualizarPassword,
            empleado: {
              id: idEmpleado,
              nombre: data[i][COLUMNAS_EMPLEADOS.NOMBRE],
              area: data[i][COLUMNAS_EMPLEADOS.AREA],
              cargo: data[i][COLUMNAS_EMPLEADOS.CARGO] || "",
              fechaNacimiento: data[i][COLUMNAS_EMPLEADOS.FECHA_NACIMIENTO] || "",
              telefono: data[i][COLUMNAS_EMPLEADOS.TELEFONO] ? String(data[i][COLUMNAS_EMPLEADOS.TELEFONO]) : "",
              foto_url: convertirUrlDrive(data[i][COLUMNAS_EMPLEADOS.FOTO_URL] || ''),
              tieneEntrada: info.tieneEntrada || false,
              tieneSalida: info.tieneSalida || false,
              horaEntrada: info.horaEntrada || null,
              horaSalida: info.horaSalida || null,
              almuerzo: info.almuerzo || null,
              supervisor: data[i][COLUMNAS_EMPLEADOS.SUPERVISOR] || (esSupervisor ? 'SI' : 'NO'),
              esSupervisor: esSupervisor
            }
          };
        } else if (empleadoId) {
          return { error: "Contraseña incorrecta", valido: false };
        }
      }
    }
    return { error: "Acceso denegado: ID o Contraseña incorrecta.", valido: false };
  } catch (error) {
    console.error("Error en verificarPIN:", error);
    return { error: error.toString() };
  }
}

// p: { idToken, empleadoId, nombre?, foto_url?, telefono?, fechaNacimiento? }
// La propia persona cambia lo suyo; admin y master, lo de otros; un supervisor, solo lo de colaboradores.
// Los datos del Admin Master solo los cambia él. Contraseña, rol y dispositivo no se tocan aquí (credenciales.gs).
function actualizarPerfilEmpleado(p) {
  const id = String((p && (p.empleadoId || p.id)) || '').trim();
  if (!id) return { ok: false, error: "ID de empleado no especificado" };
  let quien = null;
  try { quien = credQuienLlama_(p.idToken); } catch (e) { console.error('actualizarPerfilEmpleado sesión:', e); }
  if (!quien) return { ok: false, sinSesion: true, error: "Tu sesión de seguridad no está activa. Confirma tu contraseña y vuelve a intentarlo." };
  if (!puedeCambiarPerfil_(quien, id)) {
    registrarAcceso_(id, 'perfilHoja', 'rechazado', 'por ' + quien.uid + ' (' + quien.rol + ')');
    return { ok: false, error: "No tienes permiso para cambiar los datos de esta persona." };
  }

  // Un texto que empieza con = + - @ se guardaría como fórmula
  const limpio = function (v, max) { return String(v).replace(/[\r\n\t]+/g, ' ').trim().replace(/^[=+\-@]+/, '').trim().slice(0, max); };
  const C = COLUMNAS_EMPLEADOS;
  const cambios = [];
  if (p.nombre !== undefined && p.nombre !== null && limpio(p.nombre, 90)) cambios.push([C.NOMBRE, limpio(p.nombre, 90)]);
  if (p.foto_url !== undefined && p.foto_url !== null && /^(https:\/\/\S+)?$/.test(String(p.foto_url).trim()) && String(p.foto_url).length <= 1500) {
    cambios.push([C.FOTO_URL, String(p.foto_url).trim()]);
  }
  if (p.fechaNacimiento !== undefined && /^(\d{4}-\d{2}-\d{2}|\d{1,2}\/\d{1,2}\/\d{4})$/.test(String(p.fechaNacimiento).trim())) {
    cambios.push([C.FECHA_NACIMIENTO, String(p.fechaNacimiento).trim()]);
  }
  // Vacío o inválido no borra el de la hoja: ahí llega el código de «¿Olvidaste tu contraseña?»
  const telefono = p.telefono !== undefined && p.telefono !== null ? normalizarTelefonoEc_(p.telefono) : null;
  if (telefono) cambios.push([C.TELEFONO, '0' + telefono.slice(3)]);
  if (!cambios.length) return { ok: true, mensaje: "Sin cambios para la hoja" };

  const lock = LockService.getDocumentLock();
  try {
    lock.waitLock(15000);
    const sheet = SpreadsheetApp.getActive().getSheetByName(HOJA_EMPLEADOS);
    if (!sheet) return { ok: false, error: "Hoja EMPLEADOS no encontrada" };
    const data = sheet.getDataRange().getValues();
    let fila = -1;
    for (let i = 1; i < data.length; i++) {
      if (String(data[i][C.ID]).trim() === id) { fila = i; break; }
    }
    if (fila === -1) return { ok: false, error: "Empleado no encontrado" };
    cambios.forEach(function (c) { sheet.getRange(fila + 1, c[0] + 1).setValue(c[1]); });
    if (telefono && normalizarTelefonoEc_(data[fila][C.TELEFONO]) !== telefono) {
      const anterior = normalizarTelefonoEc_(data[fila][C.TELEFONO]);
      registrarAcceso_(id, 'perfilHoja', 'ok', 'teléfono ' + (anterior ? mascaraTelefono_(anterior) : '(vacío)') + ' → ' + mascaraTelefono_(telefono) + ' por ' + quien.uid);
      CacheService.getScriptCache().remove('emp_acc_' + id);
    }
    return { ok: true, mensaje: "Perfil actualizado exitosamente" };
  } catch (e) {
    return { ok: false, error: e.toString() };
  } finally {
    try { lock.releaseLock(); } catch (e2) { }
  }
}

function puedeCambiarPerfil_(quien, id) {
  if (quien.uid === id) return true;
  if (id === SESION_FB_MASTER) return false;
  if (quien.rol === 'master' || quien.rol === 'admin') return true;
  if (quien.rol !== 'supervisor') return false;
  const emp = leerEmpleadoFirestore_(id);
  return !!emp && rolSesionFirebase_(id, emp) === 'colaborador';
}

// =================== EMPLEADOS ===================
function obtenerInfoEmpleado(id) {
  try {
    const sheet = SpreadsheetApp.getActive().getSheetByName(HOJA_EMPLEADOS);
    if (!sheet) throw new Error(`Hoja "${HOJA_EMPLEADOS}" no encontrada`);
    const data = sheet.getDataRange().getValues();
    const idBuscar = id.toString().trim();
    for (let i = 1; i < data.length; i++) {
      const idEmpleado = data[i][COLUMNAS_EMPLEADOS.ID]?.toString().trim() || '';
      if (idEmpleado === idBuscar) {
        const activo = esEmpleadoActivo(data[i][COLUMNAS_EMPLEADOS.ACTIVO]);
        if (!activo) return { error: "Empleado inactivo", encontrado: true, activo: false };
        let fotoUrl = data[i][COLUMNAS_EMPLEADOS.FOTO_URL] || null;
        if (fotoUrl) fotoUrl = convertirUrlDrive(fotoUrl.toString().trim());
        const idDispositivo = data[i][COLUMNAS_EMPLEADOS.ID_DISPOSITIVO] || '';
        const pin = data[i][COLUMNAS_EMPLEADOS.PIN] || '';
        const deviceToken = data[i][COLUMNAS_EMPLEADOS.DEVICE_TOKEN] || '';
        const esSupervisor = data[i][COLUMNAS_EMPLEADOS.SUPERVISOR]?.toString().trim().toLowerCase() === 'si';
        return {
          id: data[i][COLUMNAS_EMPLEADOS.ID],
          nombre: data[i][COLUMNAS_EMPLEADOS.NOMBRE],
          area: data[i][COLUMNAS_EMPLEADOS.AREA],
          cargo: data[i][COLUMNAS_EMPLEADOS.CARGO] || "",
          fechaNacimiento: data[i][COLUMNAS_EMPLEADOS.FECHA_NACIMIENTO] || "",
          telefono: data[i][COLUMNAS_EMPLEADOS.TELEFONO] || "",
          activo: true,
          foto_url: fotoUrl,
          id_dispositivo: idDispositivo.toString().trim(),
          pin: pin.toString().trim(),
          device_token: deviceToken.toString().trim(),
          baseLat: data[i][COLUMNAS_EMPLEADOS.BASE_LAT] || null,
          baseLng: data[i][COLUMNAS_EMPLEADOS.BASE_LNG] || null,
          esSupervisor: esSupervisor,
          encontrado: true
        };
      }
    }
    return { error: "Empleado no encontrado", encontrado: false };
  } catch (error) {
    console.error("Error en obtenerInfoEmpleado:", error);
    return { error: error.toString() };
  }
}

function actualizarBaseCampo(empleadoId, lat, lng) {
  try {
    const sheet = SpreadsheetApp.getActive().getSheetByName(HOJA_EMPLEADOS);
    const data = sheet.getDataRange().getValues();
    const idBuscar = empleadoId.toString().trim();
    
    for (let i = 1; i < data.length; i++) {
      if (data[i][COLUMNAS_EMPLEADOS.ID].toString().trim() === idBuscar) {
        sheet.getRange(i + 1, COLUMNAS_EMPLEADOS.BASE_LAT + 1).setValue(lat);
        sheet.getRange(i + 1, COLUMNAS_EMPLEADOS.BASE_LNG + 1).setValue(lng);
        return { ok: true, mensaje: "Ubicación base actualizada correctamente" };
      }
    }
    return { error: "Empleado no encontrado" };
  } catch (e) {
    return { error: e.toString() };
  }
}

function obtenerEstadoPorIdODevice(id, deviceId) {
  try {
    let idReal = id;
    let infoEmpleado = null;
    if ((!id || id.toString().trim() === "") && deviceId && deviceId !== "GUARDIA") {
      const empleadoPorToken = obtenerEmpleadoPorDeviceToken(deviceId);
      if (empleadoPorToken && empleadoPorToken.encontrado) {
        idReal = empleadoPorToken.id;
        infoEmpleado = empleadoPorToken;
      } else if (empleadoPorToken && empleadoPorToken.error) {
        return { error: empleadoPorToken.error, necesitaRegistro: true };
      } else {
        const empleadoPorDevice = obtenerEmpleadoPorDispositivo(deviceId);
        if (empleadoPorDevice && empleadoPorDevice.encontrado) {
          idReal = empleadoPorDevice.id;
          infoEmpleado = empleadoPorDevice;
        } else {
          return { error: "Dispositivo no registrado", necesitaRegistro: true };
        }
      }
    }
    if (idReal && idReal.toString().trim() !== "") {
      if (!infoEmpleado) infoEmpleado = obtenerInfoEmpleado(idReal);
      if (!infoEmpleado.encontrado) return { error: "Empleado no encontrado" };
      if (!infoEmpleado.activo) return { error: "Empleado inactivo - Contacte a RRHH" };
      
      const sheet = SpreadsheetApp.getActive().getSheetByName(HOJA_REGISTROS);
      if (!sheet) throw new Error(`Hoja "${HOJA_REGISTROS}" no encontrada`);
      const data = sheet.getDataRange().getValues();
      const hoyStr = formatearFecha(new Date());
      let tieneEntrada = false, tieneSalida = false, almuerzoRegistrado = "";
      let horaEntradaMs = null, horaSalidaMs = null;
      for (let i = 1; i < data.length; i++) {
        const fila = data[i];
        if (!fila[COLUMNAS.FECHA]) continue;
        const fechaFila = formatearFecha(new Date(fila[COLUMNAS.FECHA]));
        if (fila[COLUMNAS.ID].toString() === idReal.toString() && fechaFila === hoyStr) {
          if (fila[COLUMNAS.TIPO] === "ENTRADA") { 
            tieneEntrada = true; 
            almuerzoRegistrado = fila[COLUMNAS.ALMUERZO] || "";
            if (fila[COLUMNAS.TIMESTAMP] instanceof Date) horaEntradaMs = fila[COLUMNAS.TIMESTAMP].getTime();
            else if (fila[COLUMNAS.HORA]) {
              const [h, m, s] = fila[COLUMNAS.HORA].split(':');
              const d = new Date(); d.setHours(parseInt(h), parseInt(m), parseInt(s)||0);
              horaEntradaMs = d.getTime();
            }
          }
          if (fila[COLUMNAS.TIPO] === "SALIDA") {
            tieneSalida = true;
            if (fila[COLUMNAS.TIMESTAMP] instanceof Date) horaSalidaMs = fila[COLUMNAS.TIMESTAMP].getTime();
            else if (fila[COLUMNAS.HORA]) {
              const [h, m, s] = fila[COLUMNAS.HORA].split(':');
              const d = new Date(); d.setHours(parseInt(h), parseInt(m), parseInt(s)||0);
              horaSalidaMs = d.getTime();
            }
          }
        }
      }
      const opciones = [];
      if (!tieneEntrada) opciones.push("ENTRADA");
      if (tieneEntrada && !tieneSalida) opciones.push("SALIDA");
      return {
        id: idReal,
        nombre: infoEmpleado.nombre,
        area: infoEmpleado.area,
        cargo: infoEmpleado.cargo,
        fechaNacimiento: infoEmpleado.fechaNacimiento,
        telefono: infoEmpleado.telefono ? String(infoEmpleado.telefono) : "",
        foto_url: infoEmpleado.foto_url,
        tieneEntrada: tieneEntrada,
        tieneSalida: tieneSalida,
        horaEntrada: horaEntradaMs ? formatearFecha(new Date(horaEntradaMs), "HH:mm:ss") : null,
        horaSalida: horaSalidaMs ? formatearFecha(new Date(horaSalidaMs), "HH:mm:ss") : null,
        almuerzo: almuerzoRegistrado,
        opciones: opciones,
        tienePin: !!(infoEmpleado.pin),
        baseLat: infoEmpleado.baseLat,
        baseLng: infoEmpleado.baseLng,
        esSupervisor: infoEmpleado.esSupervisor || false
      };
    }
    return { error: "No se pudo identificar al empleado", necesitaRegistro: true };
  } catch (error) {
    console.error("Error en obtenerEstadoPorIdODevice:", error);
    return { error: "Error al consultar estado: " + error.message };
  }
}

function obtenerEmpleadoPorDeviceToken(deviceToken) {
  try {
    if (!deviceToken || deviceToken === "GUARDIA") return null;
    const sheet = SpreadsheetApp.getActive().getSheetByName(HOJA_EMPLEADOS);
    if (!sheet) throw new Error(`Hoja "${HOJA_EMPLEADOS}" no encontrada`);
    const data = sheet.getDataRange().getValues();
    for (let i = 1; i < data.length; i++) {
      const tokenGuardado = data[i][COLUMNAS_EMPLEADOS.DEVICE_TOKEN]?.toString().trim();
      if (tokenGuardado === deviceToken) {
        const idEmpleado = data[i][COLUMNAS_EMPLEADOS.ID].toString().trim();
        const valorActivo = data[i][COLUMNAS_EMPLEADOS.ACTIVO];
        const activo = esEmpleadoActivo(valorActivo);
        if (!activo) return { error: "Empleado inactivo", encontrado: false };
        const esSupervisor = data[i][COLUMNAS_EMPLEADOS.SUPERVISOR]?.toString().trim().toLowerCase() === 'si';
        return {
          id: idEmpleado,
          nombre: data[i][COLUMNAS_EMPLEADOS.NOMBRE],
          area: data[i][COLUMNAS_EMPLEADOS.AREA],
          foto_url: convertirUrlDrive(data[i][COLUMNAS_EMPLEADOS.FOTO_URL] || ''),
          encontrado: true,
          activo: true,
          pin: data[i][COLUMNAS_EMPLEADOS.PIN],
          cargo: data[i][COLUMNAS_EMPLEADOS.CARGO] || "",
          authExtras: data[i][COLUMNAS_EMPLEADOS.AUTH_EXTRAS] || "NO",
          esSupervisor: esSupervisor
        };
      }
    }
    return null;
  } catch (error) {
    console.error("Error en obtenerEmpleadoPorDeviceToken:", error);
    return { error: error.toString() };
  }
}

function obtenerEmpleadoPorDispositivo(deviceId) {
  try {
    if (!deviceId || deviceId === "GUARDIA") return null;
    const deviceLimpio = deviceId.toString().trim();
    const sheet = SpreadsheetApp.getActive().getSheetByName(HOJA_EMPLEADOS);
    if (!sheet) throw new Error(`Hoja "${HOJA_EMPLEADOS}" no encontrada`);
    const data = sheet.getDataRange().getValues();
    for (let i = 1; i < data.length; i++) {
      const dispositivoGuardado = data[i][COLUMNAS_EMPLEADOS.ID_DISPOSITIVO];
      const dispositivoStr = dispositivoGuardado ? dispositivoGuardado.toString().trim() : '';
      if (dispositivoStr === deviceLimpio) {
        const idEmpleado = data[i][COLUMNAS_EMPLEADOS.ID].toString().trim();
        const valorActivo = data[i][COLUMNAS_EMPLEADOS.ACTIVO];
        const activo = esEmpleadoActivo(valorActivo);
        if (!activo) return { error: "Empleado inactivo", encontrado: false };
        const esSupervisor = data[i][COLUMNAS_EMPLEADOS.SUPERVISOR]?.toString().trim().toLowerCase() === 'si';
        return {
          id: idEmpleado,
          nombre: data[i][COLUMNAS_EMPLEADOS.NOMBRE],
          area: data[i][COLUMNAS_EMPLEADOS.AREA],
          foto_url: convertirUrlDrive(data[i][COLUMNAS_EMPLEADOS.FOTO_URL] || ''),
          encontrado: true,
          activo: true,
          cargo: data[i][COLUMNAS_EMPLEADOS.CARGO] || "",
          authExtras: data[i][COLUMNAS_EMPLEADOS.AUTH_EXTRAS] || "NO",
          esSupervisor: esSupervisor
        };
      }
    }
    return null;
  } catch (error) {
    console.error("Error en obtenerEmpleadoPorDispositivo:", error);
    return { error: error.toString() };
  }
}

// =================== REGISTRO ===================
function guardarRegistro(data) {
  // getUserLock: cada empleado escribe su propia fila — no compiten entre ellos
  const lock = LockService.getUserLock();
  try {
    lock.waitLock(15000);
    
    let lat = null;
    let lng = null;
    if (data.lat && data.lng) {
      lat = parseFloat(data.lat);
      lng = parseFloat(data.lng);
      if (!isNaN(lat) && !isNaN(lng)) {
        lat = Math.round(lat * 1000000) / 1000000;
        lng = Math.round(lng * 1000000) / 1000000;
      } else {
        lat = null; lng = null;
      }
    }
    
    // Identificar empleado si viene por token
    if ((!data.id || data.id.toString().trim() === "") && data.dispositivo && data.dispositivo !== "GUARDIA") {
      const empToken = obtenerEmpleadoPorDeviceToken(data.dispositivo);
      if (empToken && empToken.encontrado) {
        data.id = empToken.id;
        data.nombre = empToken.nombre;
      } else {
        const empDev = obtenerEmpleadoPorDispositivo(data.dispositivo);
        if (empDev && empDev.encontrado) {
          data.id = empDev.id;
          data.nombre = empDev.nombre;
        } else {
          return { error: "Dispositivo no reconocido" };
        }
      }
    }
    
    if (!data.id) return { error: "ID de empleado no proporcionado" };
    
    const infoEmpleado = obtenerInfoEmpleado(data.id);
    if (!infoEmpleado.encontrado) return { error: "Empleado no encontrado" };
    if (!infoEmpleado.activo) return { error: "Empleado inactivo" };
    
    const ss = SpreadsheetApp.getActive();
    const hoja = ss.getSheetByName(HOJA_REGISTROS);
    if (!hoja) throw new Error("Hoja REGISTROS no encontrada");
    
    const ahora = new Date();
    
    // =========================================================
    // CORRECCIÓN CRÍTICA: Para tipo FALTA (justificación masiva)
    // usar la fecha enviada por el cliente (fecha_falta),
    // NO la fecha de hoy.
    // =========================================================
    const esMarcacionOrdinaria = (tipo) => {
      const t = String(tipo || '').toUpperCase().trim();
      if (t === 'TRABAJO_DE_CAMPO' || t === 'SALIDA_A_CAMPO') return false;
      return ['ENTRADA', 'SALIDA', 'ESTADO', 'SOLO_ALMUERZO', 'ENTRADA_CAMPO', 'SALIDA_CAMPO', 'RETORNO_CAMPO'].includes(t);
    };
    const esAusenciaTipo = (tipo) => !esMarcacionOrdinaria(tipo);

    const reqFecha = data.fecha_falta || data.fecha || null;
    let fechaRegistro = ahora;
    let fechaStr = formatearFecha(ahora);
    
    if (reqFecha) {
      // Parsear la fecha enviada como string YYYY-MM-DD
      const partes = reqFecha.toString().trim().split('-');
      if (partes.length === 3) {
        const anio = parseInt(partes[0]);
        const mes  = parseInt(partes[1]) - 1; // meses 0-indexed
        const dia  = parseInt(partes[2]);
        if (!isNaN(anio) && !isNaN(mes) && !isNaN(dia)) {
          fechaRegistro = new Date(anio, mes, dia, 12, 0, 0);
          fechaStr = `${anio}-${(mes + 1).toString().padStart(2, '0')}-${dia.toString().padStart(2, '0')}`;
        }
      }
    }
    
    // Determinar Modo (OFICINA o CAMPO)
    const modo = data.modo || "OFICINA";
    
    // Determinar Día y Horas Extra automáticas para CAMPO o salida > 45 min pos-jornada
    const diaDesc = obtenerDiaEcuador(fechaRegistro);
    let horasExtra = "NO";
    let autoriza = data.autoriza || "";
    
    if (modo === "CAMPO") {
      horasExtra = "SI";
      if (!autoriza) autoriza = "SISTEMA (CAMPO)";
    } else if (data.tipo === 'SALIDA' && ['TALLER', 'BODEGA'].indexOf(String(infoEmpleado.area || '').trim().toUpperCase()) >= 0) {
      // Autorización automática de extras (>45 min después de la salida): solo áreas TALLER y BODEGA
      const hVal = data.hora || Utilities.formatDate(ahora, Session.getScriptTimeZone(), "HH:mm:ss");
      const hPartes = String(hVal).trim().split(':');
      if (hPartes.length >= 2) {
        const minsSalida = parseInt(hPartes[0], 10) * 60 + parseInt(hPartes[1], 10);
        const diaU = (diaDesc || '').toUpperCase();
        const esSab = diaU.includes('SÁB') || diaU.includes('SAB');
        const esDom = diaU.includes('DOM');
        if (!(esSab || esDom)) cargarHorariosEspeciales_();
        const refSalida = (esSab || esDom) ? 915 : horarioSalidaMin_(infoEmpleado, Utilities.formatDate(ahora, Session.getScriptTimeZone(), 'yyyy-MM-dd')); // L-V 16:15 (o su horario especial); sábado y domingo 15:15
        if (minsSalida - refSalida > 45) {
          horasExtra = "SI";
          if (!autoriza) autoriza = "SISTEMA (>45 MIN)";
        }
      }
    }
    
    // Validar duplicados básicos (solo para registros que NO sean FALTA ni ESTADO ni CAMPO)
    if (esMarcacionOrdinaria(data.tipo) && data.tipo !== 'ESTADO' && !String(data.tipo).toUpperCase().includes('CAMPO')) {
      const hoyStr = formatearFecha(ahora); // Para duplicados siempre usar hoy
      const lastRow = hoja.getLastRow();
      if (lastRow > 1) {
        const dataHoja = hoja.getRange(2, 1, lastRow - 1, 4).getValues();
        let ultimoTipo = null;
        for (let i = dataHoja.length - 1; i >= 0; i--) {
          const fFila = formatearFecha(new Date(dataHoja[i][0]));
          if (dataHoja[i][1].toString() === data.id.toString() && fFila === hoyStr) {
            ultimoTipo = dataHoja[i][3];
            break;
          }
        }
        if (ultimoTipo === data.tipo) {
          return { error: `Ya registraste tu ${data.tipo} recientemente hoy` };
        }
      }
    }
    
    // Validar GPS (FALTA no requiere GPS)
    const saltarGPS = ["GUARDIA", "MANUAL", "FORM_CAMPO"].includes(data.dispositivo) || (esAusenciaTipo(data.tipo) || data.tipo === 'ESTADO');
    if (!saltarGPS) {
      if (lat === null || lng === null) return { error: "GPS requerido para registro" };
      
      let latTarget = LAT_EMPRESA;
      let lngTarget = LNG_EMPRESA;
      let radioTarget = RADIO_METROS;
      let msgError = "Fuera del rango de la empresa";

      if (modo === "CAMPO") {
        if (!infoEmpleado.baseLat || !infoEmpleado.baseLng) {
          return { error: "Debes registrar primero tu ubicación base para modo campo" };
        }
        latTarget = parseFloat(infoEmpleado.baseLat);
        lngTarget = parseFloat(infoEmpleado.baseLng);
        radioTarget = 300;
        msgError = "Fuera del rango de tu ubicación base de campo";
      }

      const dist = calcularDistancia(latTarget, lngTarget, lat, lng);
      if (dist > radioTarget) return { error: `${msgError} (${Math.round(dist)}m)` };
    }
    
    // =========================================================
    // CASO ESPECIAL: ESTADO de emergencia
    // En lugar de agregar una fila nueva, actualizar la fila de
    // ENTRADA de hoy del empleado con el estado y la hora del
    // reporte (independiente de la hora de entrada).
    // =========================================================
    if (data.tipo === 'ESTADO') {
      const hoyStr = formatearFecha(ahora);
      const lastRow = hoja.getLastRow();
      if (lastRow > 1) {
        const dataHoja = hoja.getRange(2, 1, lastRow - 1, 6).getValues();
        for (let i = dataHoja.length - 1; i >= 0; i--) {
          const fFila = formatearFecha(new Date(dataHoja[i][0]));
          if (dataHoja[i][1].toString() === data.id.toString() && fFila === hoyStr && dataHoja[i][3] === 'ENTRADA') {
            const filaReal = i + 2;
            hoja.getRange(filaReal, COLUMNAS.RAZON_AUSENCIA + 1).setValue(data.razon_ausencia || "A salvo");
            return { ok: true, msg: "Estado de emergencia guardado en la Entrada de hoy" };
          }
        }
      }
      return { error: "No se puede registrar el estado: no tienes ENTRADA registrada hoy." };
    }
    
    // SI YA EXISTE UN REGISTRO DE AUSENCIA PARA ESTE EMPLEADO Y FECHA EN REGISTROS, ACTUALIZARLO EN LUGAR DE DUPLICAR
    if (esAusenciaTipo(data.tipo)) {
      const lastRow = hoja.getLastRow();
      if (lastRow > 1) {
        const rango = hoja.getRange(2, 1, lastRow - 1, 22).getValues(); // Column A to V (A=0, V=21)
        const targetFechaNorm = normFechaStr(fechaStr);
        for (let i = rango.length - 1; i >= 0; i--) {
          const fFecha = normFechaStr(rango[i][COLUMNAS.FECHA]) || (rango[i][COLUMNAS.TIMESTAMP] ? normFechaStr(rango[i][COLUMNAS.TIMESTAMP]) : '');
          const fId    = rango[i][COLUMNAS.ID]?.toString().trim() || '';
          const fTipo  = rango[i][COLUMNAS.TIPO]?.toString().trim().toUpperCase() || '';
          
          if (fId === data.id.toString().trim() && fFecha === targetFechaNorm && (esAusenciaTipo(fTipo) || fTipo === 'FALTA')) {
            const filaReal = i + 2;
            hoja.getRange(filaReal, COLUMNAS.TIPO + 1).setValue(data.tipo);
            hoja.getRange(filaReal, COLUMNAS.HORA + 1).setValue("00:00:00");
            hoja.getRange(filaReal, COLUMNAS.RAZON_AUSENCIA + 1).setValue(data.razon_ausencia || data.razon_justificac || data.tipo);
            
            // Actualizar timestamp para registrar la modificación
            hoja.getRange(filaReal, COLUMNAS.TIMESTAMP + 1).setValue(fechaRegistro);
            
            // Justificación
            hoja.getRange(filaReal, COLUMNAS.JUSTIFICADO + 1).setValue(data.justificado || 'SI');
            if (data.quien_justifica) {
              hoja.getRange(filaReal, COLUMNAS.QUIEN_JUSTIFICA + 1).setValue(data.quien_justifica);
            }
            if (modo) {
              hoja.getRange(filaReal, COLUMNAS.MODO + 1).setValue(modo);
            }
            
            return { ok: true, msg: `${data.tipo} actualizado con éxito en REGISTROS histórico` };
          }
        }
      }
    }

    let horaFinal = "00:00:00";
    if (data.hora && String(data.hora).trim() !== "") {
      horaFinal = String(data.hora).trim();
    } else if (!esAusenciaTipo(data.tipo)) {
      horaFinal = Utilities.formatDate(ahora, Session.getScriptTimeZone(), "HH:mm:ss");
    }

    let tsFinal = ahora;
    if (data.hora && String(data.hora).trim() !== "") {
      try {
        tsFinal = new Date(`${fechaStr}T${horaFinal}`);
        if (isNaN(tsFinal.getTime())) tsFinal = ahora;
      } catch(e) { tsFinal = ahora; }
    } else if (esAusenciaTipo(data.tipo)) {
      tsFinal = fechaRegistro;
    }

    // Armar fila (25 columnas A-Y)
    const nuevaFila = new Array(25).fill("");
    nuevaFila[COLUMNAS.FECHA]                = fechaStr;  // <-- usa la fecha correcta (puede ser pasada)
    nuevaFila[COLUMNAS.ID]                   = data.id.toString().trim();
    nuevaFila[COLUMNAS.NOMBRE]               = infoEmpleado.nombre;
    nuevaFila[COLUMNAS.TIPO]                 = data.tipo;
    nuevaFila[COLUMNAS.ALMUERZO]             = data.almuerzo || "";
    nuevaFila[COLUMNAS.HORA]                 = horaFinal;
    nuevaFila[COLUMNAS.LAT]                  = lat || "";
    nuevaFila[COLUMNAS.LNG]                  = lng || "";
    nuevaFila[COLUMNAS.DISPOSITIVO]          = data.dispositivo || "";
    nuevaFila[COLUMNAS.TIMESTAMP]            = tsFinal;
    nuevaFila[COLUMNAS.DIA]                  = diaDesc;
    nuevaFila[COLUMNAS.MODO]                 = modo;
    nuevaFila[COLUMNAS.HORAS_EXTRA]          = horasExtra;
    nuevaFila[COLUMNAS.AUTORIZA]             = autoriza;
    nuevaFila[COLUMNAS.RAZON_SALIDA_TEMPRANA]= data.razon_salida || "";
    nuevaFila[COLUMNAS.QUIEN_JUSTIFICA]      = data.quien_justifica || "";
    nuevaFila[COLUMNAS.RAZON_ENTRADA_TARDIA] = data.razon_entrada_tardia || "";
    nuevaFila[COLUMNAS.QUIEN_JUSTIFICA_ENTRADA] = data.quien_justifica_entrada || "";
    nuevaFila[COLUMNAS.TIPO_SALIDA]          = data.tipo_salida || "";
    nuevaFila[COLUMNAS.RAZON_PERMISO]        = data.razon_permiso || "";
    nuevaFila[COLUMNAS.JUSTIFICADO]          = data.justificado || "";
    nuevaFila[COLUMNAS.RAZON_AUSENCIA]       = data.razon_ausencia || "";
    nuevaFila[COLUMNAS.PERMISO_PERSONAL_MINS] = data.permiso_personal_mins || "";
    nuevaFila[COLUMNAS.PERMISO_MEDICO_MINS]   = data.permiso_medico_mins || "";
    nuevaFila[COLUMNAS.TIEMPO_JUSTIFICADO_MINS] = data.tiempo_justificado_mins || "";
    
    hoja.appendRow(nuevaFila);
    return { ok: true, msg: `${data.tipo} registrado con éxito (${modo})` };
    
  } catch (error) {
    console.error("Error en guardarRegistro:", error);
    return { error: "Error interno: " + error.message };
  } finally { lock.releaseLock(); }
}

// =================== OBTENER REGISTROS ===================
function obtenerRegistrosEmpleado(empleadoId) {
  try {
    const sheet = SpreadsheetApp.getActive().getSheetByName(HOJA_REGISTROS);
    if (!sheet) throw new Error(`Hoja "${HOJA_REGISTROS}" no encontrada`);
    const data = sheet.getDataRange().getValues();
    const registros = [];
    const timeZone = Session.getScriptTimeZone();
    const idBuscar = empleadoId.toString().trim();
    const headers = data.length > 0 ? data[0].map(h => String(h || '').trim().toUpperCase()) : [];
    let colTJ = headers.indexOf('TIEMPO_JUSTIFICADO_MINS');
    if (colTJ === -1) colTJ = (COLUMNAS && COLUMNAS.TIEMPO_JUSTIFICADO_MINS !== undefined) ? COLUMNAS.TIEMPO_JUSTIFICADO_MINS : 24;
    let colPP = headers.indexOf('PERMISO_PERSONAL_MINS');
    if (colPP === -1) colPP = (COLUMNAS && COLUMNAS.PERMISO_PERSONAL_MINS !== undefined) ? COLUMNAS.PERMISO_PERSONAL_MINS : 22;
    let colPM = headers.indexOf('PERMISO_MEDICO_MINS');
    if (colPM === -1) colPM = (COLUMNAS && COLUMNAS.PERMISO_MEDICO_MINS !== undefined) ? COLUMNAS.PERMISO_MEDICO_MINS : 23;

    for (let i = 1; i < data.length; i++) {
      const fila = data[i];
      const idRegistro = fila[COLUMNAS.ID]?.toString().trim() || '';
      if (idRegistro === idBuscar) {
        let fechaObj = fila[COLUMNAS.FECHA];
        let timestampObj = fila[COLUMNAS.TIMESTAMP];
        let fechaStr = '', timestampStr = '', horaStr = formatearHoraCell(fila[COLUMNAS.HORA]);
        if (fechaObj instanceof Date) fechaStr = Utilities.formatDate(fechaObj, timeZone, 'yyyy-MM-dd');
        else if (typeof fechaObj === 'string') fechaStr = fechaObj;
        if (timestampObj instanceof Date) timestampStr = Utilities.formatDate(timestampObj, timeZone, "yyyy-MM-dd'T'HH:mm:ss");
        else if (typeof timestampObj === 'string') timestampStr = timestampObj;

        // Regla: extraer fecha y hora desde TIMESTAMP
        if (timestampObj) {
          var rawTs = (timestampObj instanceof Date) ? Utilities.formatDate(timestampObj, timeZone, 'yyyy-MM-dd HH:mm:ss') : String(timestampObj).trim();
          var parsedTs = parsearTimestampGAS(rawTs);
          if (parsedTs) {
            fechaStr = parsedTs.fecha;
            horaStr = parsedTs.hora;
          }
        }
        registros.push({
          fecha: fechaStr,
          id: fila[COLUMNAS.ID]?.toString() || '',
          empleadoId: fila[COLUMNAS.ID]?.toString() || '',
          nombre: fila[COLUMNAS.NOMBRE]?.toString() || '',
          tipo: fila[COLUMNAS.TIPO]?.toString() || '',
          almuerzo: fila[COLUMNAS.ALMUERZO]?.toString() || '',
          hora: horaStr,
          lat: fila[COLUMNAS.LAT]?.toString() || '',
          lng: fila[COLUMNAS.LNG]?.toString() || '',
          dispositivo: fila[COLUMNAS.DISPOSITIVO]?.toString() || '',
          timestamp: timestampStr,
          modo: fila[COLUMNAS.MODO]?.toString() || '',
          horasExtra: fila[COLUMNAS.HORAS_EXTRA]?.toString() || '',
          autoriza: fila[COLUMNAS.AUTORIZA]?.toString() || '',
          razon_salida: fila[COLUMNAS.RAZON_SALIDA_TEMPRANA]?.toString() || '',
          quien_justifica: fila[COLUMNAS.QUIEN_JUSTIFICA]?.toString() || '',
          razon_entrada_tardia: fila[COLUMNAS.RAZON_ENTRADA_TARDIA]?.toString() || '',
          quien_justifica_entrada: fila[COLUMNAS.QUIEN_JUSTIFICA_ENTRADA]?.toString() || '',
          tipo_salida: fila[COLUMNAS.TIPO_SALIDA]?.toString() || '',
          razon_permiso: fila[COLUMNAS.RAZON_PERMISO]?.toString() || '',
          razon_ausencia: fila[COLUMNAS.RAZON_AUSENCIA]?.toString() || '',
          permiso_personal_mins: (colPP < fila.length && fila[colPP] !== '' && fila[colPP] !== null && !isNaN(fila[colPP])) ? Number(fila[colPP]) : 0,
          permiso_medico_mins: (colPM < fila.length && fila[colPM] !== '' && fila[colPM] !== null && !isNaN(fila[colPM])) ? Number(fila[colPM]) : 0,
          tiempo_justificado_mins: (colTJ < fila.length && fila[colTJ] !== '' && fila[colTJ] !== null && !isNaN(fila[colTJ])) ? Number(fila[colTJ]) : 0
        });
      }
    }
    // También verificar si existen registros archivados en HOJA_DESVINCULADOS
    const sheetDesv = SpreadsheetApp.getActive().getSheetByName(HOJA_DESVINCULADOS);
    if (sheetDesv) {
      const dataDesv = sheetDesv.getDataRange().getValues();
      for (let d = 1; d < dataDesv.length; d++) {
        const dFila = dataDesv[d];
        const dHojaOrigen = String(dFila[1] || '').trim();
        const dId = String(dFila[2] || '').trim();
        if (dHojaOrigen === 'REGISTROS' && dId === idBuscar) {
          try {
            const rawJson = dFila[dFila.length - 1];
            if (rawJson && typeof rawJson === 'string' && rawJson.startsWith('[')) {
              const rowData = JSON.parse(rawJson);
              if (Array.isArray(rowData)) {
                let fechaObj = rowData[COLUMNAS.FECHA];
                let timestampObj = rowData[COLUMNAS.TIMESTAMP];
                let fechaStr = '', timestampStr = '', horaStr = formatearHoraCell(rowData[COLUMNAS.HORA]);
                if (fechaObj instanceof Date) fechaStr = Utilities.formatDate(fechaObj, timeZone, 'yyyy-MM-dd');
                else if (typeof fechaObj === 'string') fechaStr = fechaObj;
                if (timestampObj instanceof Date) timestampStr = Utilities.formatDate(timestampObj, timeZone, "yyyy-MM-dd'T'HH:mm:ss");
                else if (typeof timestampObj === 'string') timestampStr = timestampObj;

                if (timestampObj) {
                  var rawTs = (timestampObj instanceof Date) ? Utilities.formatDate(timestampObj, timeZone, 'yyyy-MM-dd HH:mm:ss') : String(timestampObj).trim();
                  var parsedTs = parsearTimestampGAS(rawTs);
                  if (parsedTs) {
                    fechaStr = parsedTs.fecha;
                    horaStr = parsedTs.hora;
                  }
                }
                registros.push({
                  fecha: fechaStr,
                  id: rowData[COLUMNAS.ID]?.toString() || '',
                  empleadoId: rowData[COLUMNAS.ID]?.toString() || '',
                  nombre: rowData[COLUMNAS.NOMBRE]?.toString() || '',
                  tipo: rowData[COLUMNAS.TIPO]?.toString() || '',
                  almuerzo: rowData[COLUMNAS.ALMUERZO]?.toString() || '',
                  hora: horaStr,
                  lat: rowData[COLUMNAS.LAT]?.toString() || '',
                  lng: rowData[COLUMNAS.LNG]?.toString() || '',
                  dispositivo: rowData[COLUMNAS.DISPOSITIVO]?.toString() || '',
                  timestamp: timestampStr,
                  modo: rowData[COLUMNAS.MODO]?.toString() || '',
                  horasExtra: rowData[COLUMNAS.HORAS_EXTRA]?.toString() || '',
                  autoriza: rowData[COLUMNAS.AUTORIZA]?.toString() || '',
                  razon_salida: rowData[COLUMNAS.RAZON_SALIDA_TEMPRANA]?.toString() || '',
                  quien_justifica: rowData[COLUMNAS.QUIEN_JUSTIFICA]?.toString() || '',
                  razon_entrada_tardia: rowData[COLUMNAS.RAZON_ENTRADA_TARDIA]?.toString() || '',
                  quien_justifica_entrada: rowData[COLUMNAS.QUIEN_JUSTIFICA_ENTRADA]?.toString() || '',
                  tipo_salida: rowData[COLUMNAS.TIPO_SALIDA]?.toString() || '',
                  razon_permiso: rowData[COLUMNAS.RAZON_PERMISO]?.toString() || '',
                  razon_ausencia: rowData[COLUMNAS.RAZON_AUSENCIA]?.toString() || '',
                  permiso_personal_mins: (colPP < rowData.length && rowData[colPP] !== '' && rowData[colPP] !== null && !isNaN(rowData[colPP])) ? Number(rowData[colPP]) : 0,
                  permiso_medico_mins: (colPM < rowData.length && rowData[colPM] !== '' && rowData[colPM] !== null && !isNaN(rowData[colPM])) ? Number(rowData[colPM]) : 0,
                  tiempo_justificado_mins: (colTJ < rowData.length && rowData[colTJ] !== '' && rowData[colTJ] !== null && !isNaN(rowData[colTJ])) ? Number(rowData[colTJ]) : 0
                });
              }
            }
          } catch (e) {}
        }
      }
    }
    registros.sort((a, b) => {
      if (a.timestamp && b.timestamp) return new Date(b.timestamp) - new Date(a.timestamp);
      return 0;
    });
    return registros;
  } catch (error) {
    console.error("Error en obtenerRegistrosEmpleado:", error);
    return [];
  }
}

// =================== DATOS PARA SUPERVISOR ===================
function obtenerDatosSupervisorConTimestamp() {
  try {
    const sheetEmpleados = SpreadsheetApp.getActive().getSheetByName(HOJA_EMPLEADOS);
    const sheetRegistros = SpreadsheetApp.getActive().getSheetByName(HOJA_REGISTROS);
    if (!sheetEmpleados || !sheetRegistros) throw new Error("Hojas no encontradas");
    
    const empleadosData = sheetEmpleados.getDataRange().getValues();
    const registrosData = sheetRegistros.getDataRange().getValues();
    const timeZone = Session.getScriptTimeZone();
    const hoyStr = formatearFecha(new Date());

    // Cargar vacaciones
    const sheetVacaciones = SpreadsheetApp.getActive().getSheetByName("VACACIONES");
    const vacacionesList = [];
    if (sheetVacaciones) {
      const vacData = sheetVacaciones.getDataRange().getValues();
      for (let i = 1; i < vacData.length; i++) {
        const row = vacData[i];
        const vEmpId = row[1] ? String(row[1]).trim() : '';
        let fStr = '';
        if (row[0] instanceof Date) {
          fStr = Utilities.formatDate(row[0], timeZone, 'yyyy-MM-dd');
        } else if (row[0]) {
          fStr = String(row[0]).trim();
        }
        if (vEmpId && fStr) {
          vacacionesList.push({
            id: vEmpId,
            fecha: fStr,
            tipo: row[3] ? String(row[3]).trim() : 'VACACIONES'
          });
        }
      }
    }
    
    // Procesar registros
    const registros = [];
    const regHeaders = registrosData.length > 0 ? registrosData[0].map(h => String(h || '').trim().toUpperCase()) : [];
    let colTJ = regHeaders.indexOf('TIEMPO_JUSTIFICADO_MINS');
    if (colTJ === -1) colTJ = (COLUMNAS && COLUMNAS.TIEMPO_JUSTIFICADO_MINS !== undefined) ? COLUMNAS.TIEMPO_JUSTIFICADO_MINS : 24;
    let colPP = regHeaders.indexOf('PERMISO_PERSONAL_MINS');
    if (colPP === -1) colPP = (COLUMNAS && COLUMNAS.PERMISO_PERSONAL_MINS !== undefined) ? COLUMNAS.PERMISO_PERSONAL_MINS : 22;
    let colPM = regHeaders.indexOf('PERMISO_MEDICO_MINS');
    if (colPM === -1) colPM = (COLUMNAS && COLUMNAS.PERMISO_MEDICO_MINS !== undefined) ? COLUMNAS.PERMISO_MEDICO_MINS : 23;

    for (let i = 1; i < registrosData.length; i++) {
      const fila = registrosData[i];
      if (!fila[COLUMNAS.FECHA] && !fila[COLUMNAS.TIMESTAMP]) continue;
      
      let fechaStr = '';
      let timestampStr = '';
      let horaStr = formatearHoraCell(fila[COLUMNAS.HORA]);
      
      if (fila[COLUMNAS.FECHA] instanceof Date) {
        fechaStr = formatearFecha(fila[COLUMNAS.FECHA]);
      } else if (typeof fila[COLUMNAS.FECHA] === 'string') {
        fechaStr = fila[COLUMNAS.FECHA];
      }
      
      if (fila[COLUMNAS.TIMESTAMP] instanceof Date) {
        timestampStr = Utilities.formatDate(fila[COLUMNAS.TIMESTAMP], timeZone, "yyyy-MM-dd'T'HH:mm:ss");
      } else if (fila[COLUMNAS.TIMESTAMP]) {
        timestampStr = String(fila[COLUMNAS.TIMESTAMP]).trim();
      }

      // Regla de Oro: La información de FECHA y HORA se extrae prioritariamente desde TIMESTAMP
      if (fila[COLUMNAS.TIMESTAMP]) {
        var rawTs = (fila[COLUMNAS.TIMESTAMP] instanceof Date)
          ? Utilities.formatDate(fila[COLUMNAS.TIMESTAMP], timeZone, 'yyyy-MM-dd HH:mm:ss')
          : String(fila[COLUMNAS.TIMESTAMP]).trim();
        var parsedTs = parsearTimestampGAS(rawTs);
        if (parsedTs) {
          fechaStr = parsedTs.fecha;
          horaStr = parsedTs.hora;
          if (!timestampStr) timestampStr = parsedTs.timestampFormatted;
        }
      }
      
      // Extraer campos adicionales
      const ubicacion = fila[COLUMNAS.UBICACION]?.toString() || 'EMPRESA';
      const horasExtra = fila[COLUMNAS.HORAS_EXTRA]?.toString() || 'NO';
      const autoriza = fila[COLUMNAS.AUTORIZA]?.toString() || '';
      const dia = fila[COLUMNAS.DIA]?.toString() || '';

      registros.push({
        fecha: fechaStr,
        id: fila[COLUMNAS.ID]?.toString() || '',
        empleadoId: fila[COLUMNAS.ID]?.toString() || '',
        nombre: fila[COLUMNAS.NOMBRE]?.toString() || '',
        tipo: fila[COLUMNAS.TIPO]?.toString() || '',
        almuerzo: fila[COLUMNAS.ALMUERZO]?.toString() || '',
        hora: horaStr,
        timestamp: timestampStr,
        dia: dia,
        ubicacion: ubicacion,
        horasExtra: horasExtra,
        autoriza: autoriza,
        razon_salida: fila[COLUMNAS.RAZON_SALIDA_TEMPRANA]?.toString() || '',
        quien_justifica: fila[COLUMNAS.QUIEN_JUSTIFICA]?.toString() || '',
        razon_entrada_tardia: fila[COLUMNAS.RAZON_ENTRADA_TARDIA]?.toString() || '',
        quien_justifica_entrada: fila[COLUMNAS.QUIEN_JUSTIFICA_ENTRADA]?.toString() || '',
        tipo_salida: fila[COLUMNAS.TIPO_SALIDA]?.toString() || '',
        razon_permiso: fila[COLUMNAS.RAZON_PERMISO]?.toString() || '',
        permiso_personal_mins: (colPP < fila.length && fila[colPP] !== '' && fila[colPP] !== null && !isNaN(fila[colPP])) ? Number(fila[colPP]) : 0,
        permiso_medico_mins: (colPM < fila.length && fila[colPM] !== '' && fila[colPM] !== null && !isNaN(fila[colPM])) ? Number(fila[colPM]) : 0,
        tiempo_justificado_mins: (colTJ < fila.length && fila[colTJ] !== '' && fila[colTJ] !== null && !isNaN(fila[colTJ])) ? Number(fila[colTJ]) : 0,
        justificado: fila[COLUMNAS.JUSTIFICADO]?.toString() || 'NO',
        razon_justificac: fila[COLUMNAS.RAZON_JUSTIFICAC]?.toString() || '',
        razon_ausencia: (function() {
          // Si contiene "|" es un estado de emergencia codificado: "valor|HH:MM"
          const raw = fila[COLUMNAS.RAZON_AUSENCIA]?.toString() || '';
          return raw.includes('|') ? raw.split('|')[0] : raw;
        })(),
        estado: (function() {
          // Alias de estado para compatibilidad con el panel de emergencias
          const raw = fila[COLUMNAS.RAZON_AUSENCIA]?.toString() || '';
          return raw.includes('|') ? raw.split('|')[0] : '';
        })(),
        estado_hora: (function() {
          // Hora de reporte de emergencia (independiente de la hora de entrada)
          const raw = fila[COLUMNAS.RAZON_AUSENCIA]?.toString() || '';
          return raw.includes('|') ? raw.split('|')[1] : '';
        })()
      });
    }
    
    // Procesar empleados
    const empleados = [];
    for (let i = 1; i < empleadosData.length; i++) {
      const fila = empleadosData[i];
      const activo = esEmpleadoActivo(fila[COLUMNAS_EMPLEADOS.ACTIVO]);
      if (!activo) continue;
      
      const id = fila[COLUMNAS_EMPLEADOS.ID]?.toString() || '';
      const nombre = fila[COLUMNAS_EMPLEADOS.NOMBRE]?.toString() || '';
      const area = fila[COLUMNAS_EMPLEADOS.AREA]?.toString() || '';
      let fotoUrl = fila[COLUMNAS_EMPLEADOS.FOTO_URL]?.toString() || '';
      if (fotoUrl) fotoUrl = convertirUrlDrive(fotoUrl);
      
      const registrosEmpleado = registros.filter(r => r.id === id);
      const vacsEmp = vacacionesList.filter(v => v.id === id);
      vacsEmp.forEach(v => {
        const yaExiste = registrosEmpleado.some(r => {
          const rFecha = r.fecha;
          const rTipo = String(r.tipo || '').toUpperCase();
          return rFecha === v.fecha && (rTipo === 'VACACIONES' || rTipo === 'VACACION');
        });
        if (!yaExiste) {
          registrosEmpleado.push({
            id: id,
            fecha: v.fecha,
            tipo: 'VACACIONES',
            razon_ausencia: 'Vacación',
            justificado: 'SI'
          });
        }
      });
      const registroHoy = registrosEmpleado.filter(r => r.fecha === hoyStr);
      const entradaHoy = registroHoy.find(r => r.tipo === 'ENTRADA');
      const salidaHoy = registroHoy.find(r => r.tipo === 'SALIDA');
      const soloAlmuerzoHoy = registroHoy.find(r => r.tipo === 'SOLO_ALMUERZO');
      
      let horaEntradaMs = null;
      let horaSalidaMs = null;
      let almuerzoHoy = null;
      let horasExtraAutorizadas = "NO";
      let ubicacionHoy = "EMPRESA";
      
      if (entradaHoy) {
        almuerzoHoy = entradaHoy.almuerzo || null;
        horasExtraAutorizadas = entradaHoy.horasExtra || "NO";
        ubicacionHoy = entradaHoy.ubicacion || "EMPRESA";
        if (entradaHoy.timestamp) {
          horaEntradaMs = new Date(entradaHoy.timestamp).getTime();
        }
      } else if (soloAlmuerzoHoy) {
        almuerzoHoy = soloAlmuerzoHoy.almuerzo || null;
      }
      
      if (salidaHoy) {
        if (salidaHoy.timestamp) {
          horaSalidaMs = new Date(salidaHoy.timestamp).getTime();
        }
      }
      
      empleados.push({
        id: id,
        nombre: nombre,
        area: area,
        foto_url: fotoUrl,
        activo: true,
        entradaHoy: !!entradaHoy,
        salidaHoy: !!salidaHoy,
        almuerzoHoy: almuerzoHoy,
        horaEntradaMs: horaEntradaMs,
        horaSalidaMs: horaSalidaMs,
        authExtras: horasExtraAutorizadas,
        ubicacionHoy: ubicacionHoy,
        cargo: fila[COLUMNAS_EMPLEADOS.CARGO] || "",
        telefono: fila[COLUMNAS_EMPLEADOS.TELEFONO] || "",
        fechaNacimiento: fila[COLUMNAS_EMPLEADOS.FECHA_NACIMIENTO] || "",
        registros: registrosEmpleado
      });
    }

    // Procesar empleados eliminados / inactivos con registros históricos
    const activeEmpIds = new Set(empleados.map(e => String(e.id).trim()));
    const regEmpIdsMap = {};
    registros.forEach(r => {
      const rId = String(r.id || r.empleadoId || '').trim();
      if (!rId) return;
      if (!activeEmpIds.has(rId)) {
        if (!regEmpIdsMap[rId]) {
          let empNombre = r.nombre || `Colaborador (${rId})`;
          for (let i = 1; i < empleadosData.length; i++) {
            const rowId = String(empleadosData[i][COLUMNAS_EMPLEADOS.ID] || '').trim();
            if (rowId === rId) {
              empNombre = String(empleadosData[i][COLUMNAS_EMPLEADOS.NOMBRE] || '').trim() || empNombre;
              break;
            }
          }
          regEmpIdsMap[rId] = {
            id: rId,
            nombre: empNombre,
            area: 'Eliminado',
            cargo: 'Eliminado',
            esEliminado: true,
            activo: false,
            registros: []
          };
        }
        regEmpIdsMap[rId].registros.push(r);
      }
    });
    
    // También incluir cualquier colaborador de la hoja EMPLEADOS que esté marcado como inactivo
    for (let i = 1; i < empleadosData.length; i++) {
      const rowId = String(empleadosData[i][COLUMNAS_EMPLEADOS.ID] || '').trim();
      if (!rowId || activeEmpIds.has(rowId)) continue;
      if (!regEmpIdsMap[rowId]) {
        regEmpIdsMap[rowId] = {
          id: rowId,
          nombre: String(empleadosData[i][COLUMNAS_EMPLEADOS.NOMBRE] || '').trim() || `Colaborador (${rowId})`,
          area: String(empleadosData[i][COLUMNAS_EMPLEADOS.AREA] || '').trim() || 'Inactivo',
          cargo: String(empleadosData[i][COLUMNAS_EMPLEADOS.CARGO] || '').trim() || 'Inactivo',
          esEliminado: true,
          activo: false,
          registros: registros.filter(r => String(r.id || r.empleadoId || '').trim() === rowId)
        };
      }
    }

    // También incluir cualquier colaborador de la hoja DESVINCULADOS y sus registros archivados
    const sheetDesv = ss.getSheetByName(HOJA_DESVINCULADOS);
    if (sheetDesv) {
      const dataDesv = sheetDesv.getDataRange().getValues();
      for (let d = 1; d < dataDesv.length; d++) {
        const dFila = dataDesv[d];
        const dHojaOrigen = String(dFila[1] || '').trim();
        const dId = String(dFila[2] || '').trim();
        let dNombre = String(dFila[3] || '').trim();
        if (dId && !activeEmpIds.has(dId)) {
          if (!regEmpIdsMap[dId]) {
            regEmpIdsMap[dId] = {
              id: dId,
              nombre: dNombre || `Colaborador (${dId})`,
              area: 'Desvinculado',
              cargo: 'Desvinculado',
              esEliminado: true,
              esDesvinculado: true,
              fecha_salida: String(dFila[0] || ''),
              motivo_salida: String(dFila[4] || ''),
              desvinculadoPor: String(dFila[5] || ''),
              activo: false,
              registros: []
            };
          } else {
            // Si ya existía pero con nombre genérico o sin motivo, enriquecerlo
            const actNom = regEmpIdsMap[dId].nombre || '';
            if (dNombre && (!actNom || actNom.startsWith('Colaborador'))) {
              regEmpIdsMap[dId].nombre = dNombre;
            }
            if (!regEmpIdsMap[dId].fecha_salida && dFila[0]) regEmpIdsMap[dId].fecha_salida = String(dFila[0]);
            if (!regEmpIdsMap[dId].motivo_salida && dFila[4]) regEmpIdsMap[dId].motivo_salida = String(dFila[4]);
            if (!regEmpIdsMap[dId].desvinculadoPor && dFila[5]) regEmpIdsMap[dId].desvinculadoPor = String(dFila[5]);
          }
          if (dHojaOrigen === 'EMPLEADOS') {
            if (dFila[9] && (!regEmpIdsMap[dId].nombre || regEmpIdsMap[dId].nombre.startsWith('Colaborador'))) {
              regEmpIdsMap[dId].nombre = String(dFila[9]).trim();
            }
            if (dFila[10]) regEmpIdsMap[dId].area = String(dFila[10]).trim();
            if (dFila[21]) regEmpIdsMap[dId].cargo = String(dFila[21]).trim();
          }
          if (dHojaOrigen === 'REGISTROS') {
            try {
              const rawJson = dFila[dFila.length - 1];
              if (rawJson && typeof rawJson === 'string' && rawJson.startsWith('[')) {
                const rowData = JSON.parse(rawJson);
                if (Array.isArray(rowData)) {
                  let fechaObj = rowData[COLUMNAS.FECHA];
                  let timestampObj = rowData[COLUMNAS.TIMESTAMP];
                  let fechaStr = '', timestampStr = '', horaStr = formatearHoraCell(rowData[COLUMNAS.HORA]);
                  if (fechaObj instanceof Date) fechaStr = Utilities.formatDate(fechaObj, timeZone, 'yyyy-MM-dd');
                  else if (typeof fechaObj === 'string') fechaStr = fechaObj;
                  if (timestampObj instanceof Date) timestampStr = timestampObj.toISOString();
                  else if (typeof timestampObj === 'string') timestampStr = timestampObj;
                  const regObj = {
                    fecha: fechaStr,
                    id: rowData[COLUMNAS.ID]?.toString() || '',
                    nombre: rowData[COLUMNAS.NOMBRE]?.toString() || '',
                    tipo: rowData[COLUMNAS.TIPO]?.toString() || '',
                    almuerzo: rowData[COLUMNAS.ALMUERZO]?.toString() || '',
                    hora: horaStr,
                    lat: rowData[COLUMNAS.LAT]?.toString() || '',
                    lng: rowData[COLUMNAS.LNG]?.toString() || '',
                    dispositivo: rowData[COLUMNAS.DISPOSITIVO]?.toString() || '',
                    timestamp: timestampStr,
                    modo: rowData[COLUMNAS.MODO]?.toString() || '',
                    horasExtra: rowData[COLUMNAS.HORAS_EXTRA]?.toString() || '',
                    autoriza: rowData[COLUMNAS.AUTORIZA]?.toString() || '',
                    razon_salida: rowData[COLUMNAS.RAZON_SALIDA_TEMPRANA]?.toString() || '',
                    quien_justifica: rowData[COLUMNAS.QUIEN_JUSTIFICA]?.toString() || '',
                    razon_entrada_tardia: rowData[COLUMNAS.RAZON_ENTRADA_TARDIA]?.toString() || '',
                    quien_justifica_entrada: rowData[COLUMNAS.QUIEN_JUSTIFICA_ENTRADA]?.toString() || '',
                    tipo_salida: rowData[COLUMNAS.TIPO_SALIDA]?.toString() || '',
                    razon_permiso: rowData[COLUMNAS.RAZON_PERMISO]?.toString() || '',
                    razon_ausencia: rowData[COLUMNAS.RAZON_AUSENCIA]?.toString() || '',
                    permiso_personal_mins: rowData[COLUMNAS.PERMISO_PERSONAL_MINS] ? Number(rowData[COLUMNAS.PERMISO_PERSONAL_MINS]) : 0,
                    permiso_medico_mins: rowData[COLUMNAS.PERMISO_MEDICO_MINS] ? Number(rowData[COLUMNAS.PERMISO_MEDICO_MINS]) : 0,
                    tiempo_justificado_mins: rowData[COLUMNAS.TIEMPO_JUSTIFICADO_MINS] ? Number(rowData[COLUMNAS.TIEMPO_JUSTIFICADO_MINS]) : 0
                  };
                  registros.push(regObj);
                  regEmpIdsMap[dId].registros.push(regObj);
                }
              }
            } catch(eJson) {}
          }
        }
      }
    }
    
    return { empleados: empleados, empleadosEliminados: Object.values(regEmpIdsMap), registros: registros };
    
  } catch (error) {
    console.error("Error en obtenerDatosSupervisor:", error);
    return { error: error.toString() };
  }
}

function verificarCambiosRegistros(ultimoTimestampCliente, totalRegistrosCliente) {
  try {
    const sheetRegistros = SpreadsheetApp.getActive().getSheetByName(HOJA_REGISTROS);
    if (!sheetRegistros) return { error: "Hoja REGISTROS no encontrada" };
    const ultimaFila = sheetRegistros.getLastRow();
    if (ultimaFila <= 1) return { hayCambios: false, razon: "sin_registros" };
    const totalRegistrosActual = ultimaFila - 1;
    const ultimoRegistro = sheetRegistros.getRange(ultimaFila, COLUMNAS.TIMESTAMP + 1).getValue();
    let nuevoTimestamp = null;
    if (ultimoRegistro instanceof Date) nuevoTimestamp = ultimoRegistro.toISOString();
    let hayCambios = false, razon = "";
    if (totalRegistrosCliente !== undefined && totalRegistrosActual !== totalRegistrosCliente) {
      hayCambios = true; razon = `cantidad_registros: ${totalRegistrosCliente} -> ${totalRegistrosActual}`;
    } else if (nuevoTimestamp && ultimoTimestampCliente && nuevoTimestamp > ultimoTimestampCliente) {
      hayCambios = true; razon = `timestamp: ${ultimoTimestampCliente} < ${nuevoTimestamp}`;
    } else if (!ultimoTimestampCliente && totalRegistrosActual > 0) {
      hayCambios = true; razon = "primera_verificacion";
    }
    return { hayCambios: hayCambios, razon: razon, nuevoTimestamp: nuevoTimestamp, totalRegistros: totalRegistrosActual };
  } catch (error) {
    console.error("Error en verificarCambiosRegistros:", error);
    return { error: error.toString() };
  }
}

function verificarTokenValido(token, empleadoId) {
  try {
    const sheet = SpreadsheetApp.getActive().getSheetByName(HOJA_EMPLEADOS);
    const data = sheet.getDataRange().getValues();
    for (let i = 1; i < data.length; i++) {
      const idActual = data[i][COLUMNAS_EMPLEADOS.ID].toString().trim();
      if (idActual === empleadoId.toString().trim()) {
        const tokenGuardado = data[i][COLUMNAS_EMPLEADOS.DEVICE_TOKEN]?.toString().trim();
        if (!tokenGuardado || tokenGuardado !== token) return { valida: false };
        return { valida: true };
      }
    }
    return { valida: false };
  } catch (error) { return { valida: false, error: error.toString() }; }
}

function desvincularDispositivo(empleadoId, deviceToken) {
  const lock = LockService.getUserLock();
  try {
    lock.waitLock(15000);
    
    const sheet = SpreadsheetApp.getActive().getSheetByName(HOJA_EMPLEADOS);
    const data = sheet.getDataRange().getValues();
    
    for (let i = 1; i < data.length; i++) {
      const idActual = data[i][COLUMNAS_EMPLEADOS.ID].toString().trim();
      if (idActual === empleadoId.toString().trim()) {
        const tokenGuardado = data[i][COLUMNAS_EMPLEADOS.DEVICE_TOKEN]?.toString().trim();
        
        if (tokenGuardado === deviceToken) {
          sheet.getRange(i + 1, COLUMNAS_EMPLEADOS.DEVICE_TOKEN + 1).setValue("");
          
          const sheetDispositivos = SpreadsheetApp.getActive().getSheetByName(HOJA_DISPOSITIVOS);
          if (sheetDispositivos) {
            const dispositivosData = sheetDispositivos.getDataRange().getValues();
            for (let j = 1; j < dispositivosData.length; j++) {
              if (dispositivosData[j][COLUMNAS_DISPOSITIVOS.ID_DISPOSITIVO]?.toString().trim() === deviceToken) {
                sheetDispositivos.getRange(j + 1, COLUMNAS_DISPOSITIVOS.ACTIVO + 1).setValue("NO");
                break;
              }
            }
          }
          
          return { ok: true, mensaje: "Dispositivo desvinculado correctamente" };
        }
      }
    }
    
    return { error: "No se encontró el dispositivo vinculado" };
  } catch (error) {
    return { error: error.toString() };
  } finally {
    lock.releaseLock();
  }
}

// =================== FUNCIONES PARA ADMINISTRACIÓN ===================
function obtenerConfiguraciones() {
  try {
    let ss = SpreadsheetApp.getActive();
    let sheet = ss.getSheetByName(HOJA_CONFIGURACION);
    
    if (!sheet) {
      sheet = ss.insertSheet(HOJA_CONFIGURACION);
      const configDefault = {
        ubicacion: { lat: LAT_EMPRESA, lng: LNG_EMPRESA, radio: RADIO_METROS },
        horarios: { hora_almuerzo: "09:30", hora_entrada_limite: "07:45", hora_salida: "16:15", almuerzo_activo: true, hora_inicio: "07:30", hora_fin: "16:15", marcacion_automatica: false, tiempo_automatico: 10 },
        registro: { tolerancia_gps: 50, requiere_foto: false, permite_registro_manual: true },
        otras: { whatsapp_number: "593963561149", mensaje_soporte: "Hola, necesito soporte técnico para el sistema CONTROL 2026", modo_mantenimiento: false, mensaje_mantenimiento: "Sistema en mantenimiento. Intente más tarde." }
      };
      sheet.getRange(1, 1).setValue(JSON.stringify(configDefault));
    }
    
    let configJson = sheet.getRange(1, 1).getValue();
    let config = JSON.parse(configJson);
    config.supervisores = listarSupervisores();

    let emJson = sheet.getRange(1, 2).getValue();
    config.emergencia = emJson ? JSON.parse(emJson) : { activa: false, nombre: '', habilitadoPor: '', fecha: '' };

    return config;
  } catch (error) {
    console.error("Error en obtenerConfiguraciones:", error);
    return { error: error.toString() };
  }
}

function guardarConfiguraciones(config) {
  const lock = LockService.getUserLock();
  try {
    lock.waitLock(15000);
    let ss = SpreadsheetApp.getActive();
    let sheet = ss.getSheetByName(HOJA_CONFIGURACION);

    if (!sheet) sheet = ss.insertSheet(HOJA_CONFIGURACION);

    if (!config.ubicacion || !config.horarios || !config.registro || !config.otras) {
      return { error: "Estructura de configuración inválida" };
    }

    sheet.getRange(1, 1).setValue(JSON.stringify(config));
    return { ok: true, mensaje: "Configuración guardada exitosamente" };
  } catch (error) {
    console.error("Error en guardarConfiguraciones:", error);
    return { error: error.toString() };
  } finally { lock.releaseLock(); }
}

function toggleEmergencia(activa, nombre, empleadoId) {
  const lock = LockService.getUserLock();
  try {
    lock.waitLock(15000);
    const ss = SpreadsheetApp.getActive();
    let sheet = ss.getSheetByName(HOJA_CONFIGURACION);
    if (!sheet) sheet = ss.insertSheet(HOJA_CONFIGURACION);

    const emObj = {
      activa: activa === 'true' || activa === true,
      nombre: nombre || '',
      habilitadoPor: empleadoId || '',
      fecha: formatearFecha(new Date())
    };
    sheet.getRange(1, 2).setValue(JSON.stringify(emObj));
    return { ok: true };
  } catch (error) {
    console.error("Error en toggleEmergencia:", error);
    return { error: error.toString() };
  } finally { lock.releaseLock(); }
}

function agregarSupervisor(empleadoId) {
  const lock = LockService.getUserLock();
  try {
    lock.waitLock(15000);
    const idLimpio = empleadoId.toString().trim();
    if (!idLimpio) return { error: "ID de empleado no válido" };
    
    const sheet = SpreadsheetApp.getActive().getSheetByName(HOJA_EMPLEADOS);
    const data = sheet.getDataRange().getValues();
    let fila = -1;
    
    for (let i = 1; i < data.length; i++) {
      if (data[i][COLUMNAS_EMPLEADOS.ID].toString().trim() === idLimpio) {
        fila = i + 1;
        break;
      }
    }
    
    if (fila === -1) return { error: "Empleado no encontrado" };
    
    sheet.getRange(fila, COLUMNAS_EMPLEADOS.SUPERVISOR + 1).setValue("SI");
    return { ok: true, mensaje: "Supervisor agregado correctamente" };
  } catch (error) {
    console.error("Error en agregarSupervisor:", error);
    return { error: error.toString() };
  } finally { lock.releaseLock(); }
}

function eliminarSupervisor(empleadoId) {
  const lock = LockService.getUserLock();
  try {
    lock.waitLock(15000);
    const idLimpio = empleadoId.toString().trim();
    if (!idLimpio) return { error: "ID de empleado no válido" };
    
    const sheet = SpreadsheetApp.getActive().getSheetByName(HOJA_EMPLEADOS);
    const data = sheet.getDataRange().getValues();
    let fila = -1;
    
    for (let i = 1; i < data.length; i++) {
      if (data[i][COLUMNAS_EMPLEADOS.ID].toString().trim() === idLimpio) {
        fila = i + 1;
        break;
      }
    }
    
    if (fila === -1) return { error: "Empleado no encontrado" };
    
    sheet.getRange(fila, COLUMNAS_EMPLEADOS.SUPERVISOR + 1).setValue("");
    return { ok: true, mensaje: "Supervisor eliminado correctamente" };
  } finally { lock.releaseLock(); }
}

function eliminarEmpleadoDefinitivo(params) {
  const lock = LockService.getDocumentLock();
  try {
    lock.waitLock(15000);
    
    let ids = [];
    if (params.empleadoIds) {
      ids = String(params.empleadoIds).split(',').map(s => s.trim()).filter(Boolean);
    } else if (params.empleadoId) {
      ids = [String(params.empleadoId).trim()];
    }
    
    if (ids.length === 0) return { error: "No se especificaron IDs de empleados a eliminar" };

    const sheet = SpreadsheetApp.getActive().getSheetByName(HOJA_EMPLEADOS);
    if (!sheet) return { error: "Hoja EMPLEADOS no encontrada" };

    const data = sheet.getDataRange().getValues();
    let idsSet = new Set(ids);
    let eliminados = [];

    // Recorrer de abajo hacia arriba para eliminar filas en la hoja EMPLEADOS
    for (let i = data.length - 1; i >= 1; i--) {
      const rowId = String(data[i][COLUMNAS_EMPLEADOS.ID] || '').trim();
      if (idsSet.has(rowId)) {
        const nombreEmp = String(data[i][COLUMNAS_EMPLEADOS.NOMBRE] || '').trim();
        eliminados.push({ id: rowId, nombre: nombreEmp || rowId });
        sheet.deleteRow(i + 1);
      }
    }

    // Si params.eliminarRegistros === 'SI', eliminar también marcaciones de REGISTROS
    if (params.eliminarRegistros === 'SI') {
      const sheetRegs = SpreadsheetApp.getActive().getSheetByName(HOJA_REGISTROS);
      if (sheetRegs) {
        const regData = sheetRegs.getDataRange().getValues();
        for (let j = regData.length - 1; j >= 1; j--) {
          const rId = String(regData[j][COLUMNAS.ID] || '').trim();
          if (idsSet.has(rId)) {
            sheetRegs.deleteRow(j + 1);
          }
        }
      }
    }

    return {
      ok: true,
      totalEliminados: eliminados.length,
      detalles: eliminados,
      mensaje: `Se eliminaron exitosamente ${eliminados.length} colaborador(es) de la base de datos de empleados.`
    };
  } catch (error) {
    console.error("Error en eliminarEmpleadoDefinitivo:", error);
    return { error: error.toString() };
  } finally {
    try { lock.releaseLock(); } catch (e) {}
  }
}

/**
 * Módulo de Desvinculación de Personal:
 * Mueve y traslada íntegramente los registros del colaborador desde:
 * - EMPLEADOS
 * - REGISTROS
 * - VACACIONES
 * - CALCULAR_vacaciones
 * hacia la hoja de auditoría y respaldo "DESVINCULADOS".
 */
function desvincularColaborador(params) {
  const lock = LockService.getDocumentLock();
  try {
    lock.waitLock(30000);
    
    const empId = params.empleadoId ? String(params.empleadoId).trim() : '';
    const empCedula = params.cedula ? String(params.cedula).trim() : '';
    let empNombre = params.nombre ? String(params.nombre).trim() : '';
    const motivo = params.motivo ? String(params.motivo).trim() : 'Desvinculación laboral';
    const fechaDesv = params.fechaDesvinculacion ? String(params.fechaDesvinculacion).trim() : Utilities.formatDate(new Date(), "America/Guayaquil", "yyyy-MM-dd");
    const supervisor = params.supervisor ? String(params.supervisor).trim() : 'Sistema';
    const observaciones = params.observaciones ? String(params.observaciones).trim() : '';
    const timestampDesv = new Date().toISOString();

    if (!empId && !empCedula) {
      return { error: "Debe especificar el ID o Cédula del colaborador a desvincular." };
    }

    const ss = SpreadsheetApp.getActive();
    
    // 1. Asegurar la existencia de la hoja DESVINCULADOS
    let sheetDesv = ss.getSheetByName(HOJA_DESVINCULADOS);
    const headersDesv = [
      'FECHA_DESVINCULACION', 'HOJA_ORIGEN', 'ID_EMPLEADO', 'NOMBRE_EMPLEADO', 
      'MOTIVO', 'SUPERVISOR', 'OBSERVACIONES', 'TIMESTAMP_DESV',
      'COL_A', 'COL_B', 'COL_C', 'COL_D', 'COL_E', 'COL_F', 'COL_G', 'COL_H', 
      'COL_I', 'COL_J', 'COL_K', 'COL_L', 'COL_M', 'COL_N', 'COL_O', 'COL_P', 
      'COL_Q', 'COL_R', 'COL_S', 'COL_T', 'COL_U', 'COL_V', 'COL_W', 'COL_X', 
      'COL_Y', 'COL_Z', 'DATOS_JSON'
    ];
    
    if (!sheetDesv) {
      sheetDesv = ss.insertSheet(HOJA_DESVINCULADOS);
      sheetDesv.appendRow(headersDesv);
      const headerRange = sheetDesv.getRange(1, 1, 1, headersDesv.length);
      headerRange.setBackground("#1e293b").setFontColor("#ffffff").setFontWeight("bold");
      sheetDesv.setFrozenRows(1);
    }

    const idsBusqueda = new Set();
    if (empId) idsBusqueda.add(empId);
    if (empCedula) idsBusqueda.add(empCedula);

    let filasParaArchivar = [];
    let contadorPorHoja = {
      empleados: 0,
      registros: 0,
      vacaciones: 0,
      calcular_vacaciones: 0
    };

    // Empaquetador estándar de filas hacia DESVINCULADOS
    function empaquetarFila(hojaOrigen, rowData, idEmp, nomEmp) {
      const filaFormat = [
        fechaDesv,
        hojaOrigen,
        idEmp || empId,
        nomEmp || empNombre,
        motivo,
        supervisor,
        observaciones,
        timestampDesv
      ];
      // Añadir hasta 26 columnas individuales (COL_A a COL_Z)
      for (let c = 0; c < 26; c++) {
        filaFormat.push(c < rowData.length && rowData[c] !== undefined && rowData[c] !== null ? String(rowData[c]) : "");
      }
      // Última columna: JSON completo del registro
      filaFormat.push(JSON.stringify(rowData));
      return filaFormat;
    }

    // 2. Procesar hoja EMPLEADOS por lotes
    const sheetEmp = ss.getSheetByName(HOJA_EMPLEADOS);
    if (sheetEmp) {
      const dataEmp = sheetEmp.getDataRange().getValues();
      if (dataEmp.length > 1) {
        const headersEmp = dataEmp[0];
        const filasConservarEmp = [headersEmp];
        let movidosEmp = 0;

        for (let i = 1; i < dataEmp.length; i++) {
          const row = dataEmp[i];
          const rowId = String(row[COLUMNAS_EMPLEADOS.ID] || '').trim();
          const rowNombre = String(row[COLUMNAS_EMPLEADOS.NOMBRE] || '').trim();
          
          if (idsBusqueda.has(rowId) || (empNombre && rowNombre.toLowerCase() === empNombre.toLowerCase())) {
            if (!empNombre && rowNombre) empNombre = rowNombre;
            filasParaArchivar.push(empaquetarFila("EMPLEADOS", row, rowId, rowNombre));
            movidosEmp++;
          } else {
            filasConservarEmp.push(row);
          }
        }

        if (movidosEmp > 0) {
          contadorPorHoja.empleados = movidosEmp;
          sheetEmp.clearContents();
          sheetEmp.getRange(1, 1, filasConservarEmp.length, headersEmp.length).setValues(filasConservarEmp);
        }
      }
    }

    // 3. Procesar hoja REGISTROS por lotes (evita timeout por deleteRow fila por fila)
    const sheetReg = ss.getSheetByName(HOJA_REGISTROS);
    if (sheetReg) {
      const dataReg = sheetReg.getDataRange().getValues();
      if (dataReg.length > 1) {
        const headersReg = dataReg[0];
        const filasConservarReg = [headersReg];
        let movidosReg = 0;

        for (let j = 1; j < dataReg.length; j++) {
          const row = dataReg[j];
          const rId = String(row[COLUMNAS.ID] || '').trim();
          const rNombre = String(row[COLUMNAS.NOMBRE] || '').trim();
          
          if (idsBusqueda.has(rId) || (empNombre && rNombre.toLowerCase() === empNombre.toLowerCase())) {
            filasParaArchivar.push(empaquetarFila("REGISTROS", row, rId, rNombre || empNombre));
            movidosReg++;
          } else {
            filasConservarReg.push(row);
          }
        }

        if (movidosReg > 0) {
          contadorPorHoja.registros = movidosReg;
          sheetReg.clearContents();
          sheetReg.getRange(1, 1, filasConservarReg.length, headersReg.length).setValues(filasConservarReg);
        }
      }
    }

    // 4. Procesar hoja VACACIONES por lotes
    const sheetVac = ss.getSheetByName(HOJA_VACACIONES) || ss.getSheetByName("VACACIONES");
    if (sheetVac) {
      const dataVac = sheetVac.getDataRange().getValues();
      if (dataVac.length > 1) {
        const headersVac = dataVac[0];
        const filasConservarVac = [headersVac];
        let movidosVac = 0;

        for (let v = 1; v < dataVac.length; v++) {
          const row = dataVac[v];
          const vId = String(row[COLUMNAS.ID] || '').trim();
          const vNombre = String(row[COLUMNAS.NOMBRE] || '').trim();
          
          if (idsBusqueda.has(vId) || (empNombre && vNombre.toLowerCase() === empNombre.toLowerCase())) {
            filasParaArchivar.push(empaquetarFila("VACACIONES", row, vId, vNombre || empNombre));
            movidosVac++;
          } else {
            filasConservarVac.push(row);
          }
        }

        if (movidosVac > 0) {
          contadorPorHoja.vacaciones = movidosVac;
          sheetVac.clearContents();
          sheetVac.getRange(1, 1, filasConservarVac.length, headersVac.length).setValues(filasConservarVac);
        }
      }
    }

    // 5. Procesar hoja CALCULAR_vacaciones por lotes
    const sheetCalc = ss.getSheetByName(HOJA_CALCULAR_VACACIONES) || ss.getSheetByName("CALCULAR_vacaciones");
    if (sheetCalc) {
      const dataCalc = sheetCalc.getDataRange().getValues();
      if (dataCalc.length > 1) {
        const headersCalc = dataCalc[0];
        const filasConservarCalc = [headersCalc];
        let movidosCalc = 0;

        for (let k = 1; k < dataCalc.length; k++) {
          const row = dataCalc[k];
          const cIdA = String(row[0] || '').trim();
          const cIdB = String(row[1] || '').trim();
          
          if (idsBusqueda.has(cIdA) || idsBusqueda.has(cIdB) || (empNombre && (cIdA.toLowerCase() === empNombre.toLowerCase() || cIdB.toLowerCase() === empNombre.toLowerCase()))) {
            filasParaArchivar.push(empaquetarFila("CALCULAR_vacaciones", row, cIdA, empNombre || cIdB));
            movidosCalc++;
          } else {
            filasConservarCalc.push(row);
          }
        }

        if (movidosCalc > 0) {
          contadorPorHoja.calcular_vacaciones = movidosCalc;
          sheetCalc.clearContents();
          sheetCalc.getRange(1, 1, filasConservarCalc.length, headersCalc.length).setValues(filasConservarCalc);
        }
      }
    }

    // 6. Escribir todas las filas archivadas en DESVINCULADOS en una sola operación por lote
    if (filasParaArchivar.length > 0) {
      const lastRow = sheetDesv.getLastRow();
      sheetDesv.getRange(lastRow + 1, 1, filasParaArchivar.length, headersDesv.length).setValues(filasParaArchivar);
    }

    const totalMovidos = filasParaArchivar.length;

    return {
      ok: true,
      empleadoId: empId,
      empleadoNombre: empNombre,
      fechaDesvinculacion: fechaDesv,
      motivo: motivo,
      totalRegistrosMovidos: totalMovidos,
      desglose: contadorPorHoja,
      mensaje: `Colaborador ${empNombre || empId} desvinculado con éxito. Se respaldaron y movieron ${totalMovidos} registro(s) a la hoja DESVINCULADOS.`,
      descargoLegal: "El archivo y custodia de registros en la hoja DESVINCULADOS se efectúa en cumplimiento del Art. 21 de la Ley Orgánica de Protección de Datos Personales (LOPDP Ecuador), Código del Trabajo y Ley de Seguridad Social, manteniéndose bajo estricta confidencialidad para fines exclusivos de auditorías patronales, tributarias y previsionales durante el término de prescripción legal."
    };

  } catch (error) {
    console.error("Error en desvincularColaborador:", error);
    return { error: error.toString() };
  } finally {
    try { lock.releaseLock(); } catch (e) {}
  }
}

/**
 * Retorna la lista de colaboradores que han sido desvinculados y archivados en DESVINCULADOS.
 */
/**
 * Devuelve la hoja CALCULAR_vacaciones tal como está (encabezado y todas las columnas, en el mismo orden)
 * para descargarla como Excel desde el panel. Números como números; fechas y fórmulas de texto como se ven en la hoja.
 */
function exportarCalcularVacaciones() {
  try {
    var hoja = SpreadsheetApp.getActive().getSheetByName(HOJA_CALCULAR_VACACIONES);
    if (!hoja) return { ok: false, error: 'No existe la hoja CALCULAR_vacaciones' };
    var nF = hoja.getLastRow(), nC = hoja.getLastColumn();
    if (nF < 1 || nC < 1) return { ok: true, filas: [], generado: new Date().toISOString() };
    var rango = hoja.getRange(1, 1, nF, nC);
    var v = rango.getValues(), d = rango.getDisplayValues();
    var filas = [];
    for (var i = 0; i < nF; i++) {
      var fila = [], vacia = true;
      for (var j = 0; j < nC; j++) {
        var x = v[i][j];
        var celda = (typeof x === 'number') ? x : d[i][j];
        if (celda !== '' && celda !== null) vacia = false;
        fila.push(celda);
      }
      if (!vacia) filas.push(fila);
    }
    return { ok: true, hoja: HOJA_CALCULAR_VACACIONES, filas: filas, generado: new Date().toISOString() };
  } catch (err) {
    return { ok: false, error: String(err && err.message || err) };
  }
}

function listarDesvinculados() {
  try {
    const ss = SpreadsheetApp.getActive();
    const sheetDesv = ss.getSheetByName(HOJA_DESVINCULADOS);
    if (!sheetDesv) {
      return { ok: true, desvinculados: [] };
    }

    const data = sheetDesv.getDataRange().getValues();
    if (data.length <= 1) {
      return { ok: true, desvinculados: [] };
    }

    // Mapear nombres existentes en EMPLEADOS para complementar si falta en registros
    const empNombreMap = {};
    const sheetEmp = ss.getSheetByName(HOJA_EMPLEADOS);
    if (sheetEmp) {
      const empData = sheetEmp.getDataRange().getValues();
      for (let e = 1; e < empData.length; e++) {
        const eId = String(empData[e][COLUMNAS_EMPLEADOS.ID] || '').trim();
        const eNom = String(empData[e][COLUMNAS_EMPLEADOS.NOMBRE] || '').trim();
        if (eId && eNom) empNombreMap[eId] = eNom;
      }
    }

    const mapa = {};
    for (let i = 1; i < data.length; i++) {
      const fechaDesv = String(data[i][0] || '').trim();
      const hojaOrigen = String(data[i][1] || '').trim();
      const empId = String(data[i][2] || '').trim();
      let empNombre = String(data[i][3] || '').trim();
      const motivo = String(data[i][4] || '').trim();
      const supervisor = String(data[i][5] || '').trim();
      const observaciones = String(data[i][6] || '').trim();
      const key = empId || empNombre;

      if (!key) continue;

      // Si no viene nombre directo o es genérico, intentar resolverlo desde la fila archivada o mapa de empleados
      if (!empNombre || empNombre === 'Sin nombre' || empNombre.startsWith('Colaborador')) {
        if (hojaOrigen === 'EMPLEADOS' && data[i][9]) {
          empNombre = String(data[i][9]).trim();
        } else if (hojaOrigen === 'REGISTROS' && data[i][10]) {
          empNombre = String(data[i][10]).trim();
        } else if (empNombreMap[empId]) {
          empNombre = empNombreMap[empId];
        }
      }

      let area = '';
      let cargo = '';
      if (hojaOrigen === 'EMPLEADOS') {
        area = String(data[i][10] || '').trim(); // COL_C
        cargo = String(data[i][21] || '').trim(); // CARGO (N)
      }

      if (!mapa[key]) {
        mapa[key] = {
          id: empId,
          nombre: empNombre || (empNombreMap[empId] || `Colaborador (${empId})`),
          fechaDesvinculacion: fechaDesv,
          motivo: motivo,
          supervisor: supervisor,
          observaciones: observaciones,
          area: area,
          cargo: cargo,
          conteo: { empleados: 0, registros: 0, vacaciones: 0, calcular_vacaciones: 0, total: 0 }
        };
      } else {
        // Actualizar nombre si el actual es genérico y encontramos un nombre real
        const nomActual = mapa[key].nombre || '';
        if (empNombre && (!nomActual || nomActual === 'Sin nombre' || nomActual.startsWith('Colaborador'))) {
          mapa[key].nombre = empNombre;
        }
        if (!mapa[key].fechaDesvinculacion && fechaDesv) mapa[key].fechaDesvinculacion = fechaDesv;
        if (!mapa[key].motivo && motivo) mapa[key].motivo = motivo;
        if (!mapa[key].supervisor && supervisor) mapa[key].supervisor = supervisor;
        if (!mapa[key].observaciones && observaciones) mapa[key].observaciones = observaciones;
        if (!mapa[key].area && area) mapa[key].area = area;
        if (!mapa[key].cargo && cargo) mapa[key].cargo = cargo;
      }

      mapa[key].conteo.total++;
      if (hojaOrigen === 'EMPLEADOS') mapa[key].conteo.empleados++;
      else if (hojaOrigen === 'REGISTROS') mapa[key].conteo.registros++;
      else if (hojaOrigen === 'VACACIONES') mapa[key].conteo.vacaciones++;
      else if (hojaOrigen === 'CALCULAR_vacaciones') mapa[key].conteo.calcular_vacaciones++;
    }

    const lista = Object.values(mapa).sort((a, b) => b.fechaDesvinculacion.localeCompare(a.fechaDesvinculacion));
    return { ok: true, desvinculados: lista };
  } catch (error) {
    console.error("Error en listarDesvinculados:", error);
    return { error: error.toString() };
  }
}

/**
 * Registra logs de envíos de notificaciones de WhatsApp en la hoja LOGS_WHATSAPP.
 * Soporta registro individual o arreglo masivo de logs.
 */
function registrarLogWhatsApp(params) {
  const lock = LockService.getDocumentLock();
  try {
    lock.waitLock(15000);
    const ss = SpreadsheetApp.getActive();
    let sheet = ss.getSheetByName(HOJA_LOGS_WHATSAPP);
    
    const headers = [
      'TIMESTAMP', 'FECHA', 'HORA', 'ID_EMPLEADO', 'NOMBRE_EMPLEADO',
      'TELEFONO', 'TIPO_NOTIFICACION', 'ESTADO', 'MENSAJE_ENVIADO',
      'DETALLE_RESPUESTA', 'SUPERVISOR', 'ORIGEN'
    ];
    
    if (!sheet) {
      sheet = ss.insertSheet(HOJA_LOGS_WHATSAPP);
      sheet.appendRow(headers);
      const headerRange = sheet.getRange(1, 1, 1, headers.length);
      headerRange.setBackground("#065f46").setFontColor("#ffffff").setFontWeight("bold");
      sheet.setFrozenRows(1);
    }
    
    const timeZone = Session.getScriptTimeZone() || "America/Guayaquil";
    const ahora = new Date();
    const tsStr = Utilities.formatDate(ahora, timeZone, "yyyy-MM-dd'T'HH:mm:ssXXX");
    const fechaDef = Utilities.formatDate(ahora, timeZone, "yyyy-MM-dd");
    const horaDef = Utilities.formatDate(ahora, timeZone, "HH:mm:ss");

    let logsArray = [];
    if (params.logs) {
      logsArray = typeof params.logs === 'string' ? JSON.parse(params.logs) : params.logs;
    } else {
      logsArray = [params];
    }
    
    const filasParaInsertar = [];
    for (let i = 0; i < logsArray.length; i++) {
      const item = logsArray[i];
      if (!item) continue;
      
      const f = item.fecha ? String(item.fecha) : fechaDef;
      const h = item.hora ? String(item.hora) : horaDef;
      const ts = item.timestamp ? String(item.timestamp) : tsStr;
      const idEmp = item.idEmpleado ? String(item.idEmpleado) : (item.id || '');
      const nomEmp = item.nombreEmpleado ? String(item.nombreEmpleado) : (item.nombre || '');
      const tel = item.telefono ? String(item.telefono) : '';
      const tipo = item.tipoNotificacion ? String(item.tipoNotificacion) : (item.tipo || 'GENERAL');
      const estado = item.estado ? String(item.estado).toUpperCase() : 'ENVIADO';
      const msg = item.mensajeEnviado ? String(item.mensajeEnviado) : (item.mensaje || '');
      const detalle = item.detalleRespuesta ? String(item.detalleRespuesta) : (item.detalle || item.error || item.mensajeId || 'OK');
      const sup = item.supervisor ? String(item.supervisor) : 'Sistema';
      const origen = item.origen ? String(item.origen).toUpperCase() : 'MANUAL';
      
      filasParaInsertar.push([
        ts, f, h, idEmp, nomEmp, tel, tipo, estado, msg, detalle, sup, origen
      ]);
    }
    
    if (filasParaInsertar.length > 0) {
      const lastRow = sheet.getLastRow();
      sheet.getRange(lastRow + 1, 1, filasParaInsertar.length, headers.length).setValues(filasParaInsertar);
    }
    
    return {
      ok: true,
      totalRegistrados: filasParaInsertar.length,
      mensaje: `Se registraron ${filasParaInsertar.length} log(s) de WhatsApp exitosamente.`
    };
  } catch (error) {
    console.error("Error en registrarLogWhatsApp:", error);
    return { error: error.toString() };
  } finally {
    try { lock.releaseLock(); } catch (e) {}
  }
}

/**
 * Retorna el historial de logs de WhatsApp desde la hoja LOGS_WHATSAPP.
 */
function obtenerLogsWhatsApp(params) {
  try {
    const ss = SpreadsheetApp.getActive();
    const sheet = ss.getSheetByName(HOJA_LOGS_WHATSAPP);
    if (!sheet) {
      return { ok: true, logs: [] };
    }
    
    const data = sheet.getDataRange().getValues();
    if (data.length <= 1) {
      return { ok: true, logs: [] };
    }
    
    const limite = params && params.limite ? parseInt(params.limite, 10) : 150;
    const startIndex = Math.max(1, data.length - limite);
    const logs = [];
    
    for (let i = data.length - 1; i >= startIndex; i--) {
      const row = data[i];
      logs.push({
        timestamp: row[0],
        fecha: row[1],
        hora: row[2],
        idEmpleado: row[3],
        nombreEmpleado: row[4],
        telefono: row[5],
        tipo: row[6],
        estado: row[7],
        mensaje: row[8],
        detalle: row[9],
        supervisor: row[10],
        origen: row[11]
      });
    }
    
    return { ok: true, logs: logs };
  } catch (error) {
    console.error("Error en obtenerLogsWhatsApp:", error);
    return { error: error.toString(), logs: [] };
  }
}

function listarSupervisores() {
  try {
    const sheet = SpreadsheetApp.getActive().getSheetByName(HOJA_EMPLEADOS);
    const data = sheet.getDataRange().getValues();
    const supervisores = [];
    
    for (let i = 1; i < data.length; i++) {
      const esSupervisor = data[i][COLUMNAS_EMPLEADOS.SUPERVISOR]?.toString().trim().toUpperCase() === "SI";
      if (esSupervisor) {
        supervisores.push({
          id: data[i][COLUMNAS_EMPLEADOS.ID].toString().trim(),
          nombre: data[i][COLUMNAS_EMPLEADOS.NOMBRE]?.toString().trim() || "Sin nombre",
          area: data[i][COLUMNAS_EMPLEADOS.AREA]?.toString().trim() || ""
        });
      }
    }
    return supervisores;
  } catch (error) {
    console.error("Error en listarSupervisores:", error);
    return [];
  }
}

function registrarAlmuerzoExtra(params) {
  const lock = LockService.getUserLock();
  try {
    lock.waitLock(15000);
    
    const nombre = params.nombre?.toString().trim() || "Almuerzo Extra";
    
    let fecha = params.fecha;
    if (!fecha) {
      fecha = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), "yyyy-MM-dd");
    } else {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha)) {
        const fechaObj = new Date(fecha);
        if (isNaN(fechaObj.getTime())) return { error: "Fecha inválida" };
        fecha = Utilities.formatDate(fechaObj, Session.getScriptTimeZone(), "yyyy-MM-dd");
      }
    }
    
    const empresa = params.empresa?.toString().trim() || "";
    const tipo = params.tipo?.toString().trim() || "planta";
    const observaciones = params.observaciones?.toString().trim() || "";
    const cantidad = parseInt(params.cantidad) || 1;
    const supervisorId = params.supervisorId?.toString().trim() || params.supervisor_id?.toString().trim() || "";
    const horaRegistro = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), "HH:mm:ss");
    const timestamp = new Date();
    
    let ss = SpreadsheetApp.getActive();
    let sheet = ss.getSheetByName(HOJA_ALMUERZOS_EXTRA);
    
    if (!sheet) {
      sheet = ss.insertSheet(HOJA_ALMUERZOS_EXTRA);
      sheet.appendRow(["FECHA", "NOMBRE", "EMPRESA", "TIPO", "CANTIDAD", "HORA_REGISTRO", "TIMESTAMP", "OBSERVACIONES", "SUPERVISOR_ID"]);
    }
    
    sheet.appendRow([fecha, nombre, empresa, tipo, cantidad, horaRegistro, timestamp, observaciones, supervisorId]);
    return { ok: true, mensaje: "Registrado correctamente" };
  } catch (err) {
    console.error("Error en registrarAlmuerzoExtra:", err);
    return { ok: false, error: err.toString() };
  } finally { lock.releaseLock(); }
}

function obtenerAlmuerzosExtra() {
  try {
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var sheet = ss.getSheetByName(HOJA_ALMUERZOS_EXTRA);
    if (!sheet) return { ok: true, almuerzos: [] };
    var dataRange = sheet.getDataRange().getValues();
    if (dataRange.length <= 1) return { ok: true, almuerzos: [] };
    
    var tz = Session.getScriptTimeZone();
    var almuerzos = [];
    
    for (var i = 1; i < dataRange.length; i++) {
      var r = dataRange[i];
      var fechaVal = r[0];
      var fechaStr = '';
      if (fechaVal instanceof Date) {
        fechaStr = Utilities.formatDate(fechaVal, tz, 'yyyy-MM-dd');
      } else if (fechaVal) {
        var s = String(fechaVal).trim();
        if (/^\d{4}-\d{2}-\d{2}/.test(s)) {
          fechaStr = s.slice(0, 10);
        } else {
          var m1 = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/);
          if (m1) {
            fechaStr = m1[3] + '-' + m1[2].padStart(2,'0') + '-' + m1[1].padStart(2,'0');
          } else {
            var d = new Date(s);
            fechaStr = isNaN(d.getTime()) ? s : Utilities.formatDate(d, tz, 'yyyy-MM-dd');
          }
        }
      }
      
      var nombre = r[1] ? String(r[1]).trim() : '';
      var empresa = r[2] ? String(r[2]).trim() : '';
      var tipo = r[3] ? String(r[3]).trim() : '';
      var cantidad = parseInt(r[4]) || 0;
      var horaRegistro = '';
      if (r[5]) {
        if (r[5] instanceof Date) {
          horaRegistro = Utilities.formatDate(r[5], tz, 'HH:mm:ss');
        } else {
          horaRegistro = String(r[5]).trim();
        }
      }
      var obs = r[7] ? String(r[7]).trim() : '';
      var supervisorId = r[8] ? String(r[8]).trim() : '';
      
      if (fechaStr && cantidad > 0) {
        almuerzos.push({
          filaIndex: i + 1,
          fecha: fechaStr,
          nombre: nombre,
          empresa: empresa,
          tipo: tipo,
          cantidad: cantidad,
          horaRegistro: horaRegistro,
          observaciones: obs,
          supervisorId: supervisorId
        });
      }
    }
    return { ok: true, almuerzos: almuerzos };
  } catch (error) {
    console.error("Error en obtenerAlmuerzosExtra:", error);
    return { error: error.toString() };
  }
}

/**
 * Normaliza una fecha proveniente de celda de Google Sheets a formato yyyy-MM-dd
 */
function _normalizarFechaSheet(val, tz) {
  if (!val) return '';
  if (val instanceof Date) {
    return Utilities.formatDate(val, tz || Session.getScriptTimeZone(), 'yyyy-MM-dd');
  }
  var s = String(val).trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
  var m = s.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})/);
  if (m) {
    return m[3] + '-' + m[2].padStart(2, '0') + '-' + m[1].padStart(2, '0');
  }
  var d = new Date(s);
  return isNaN(d.getTime()) ? s.slice(0, 10) : Utilities.formatDate(d, tz || Session.getScriptTimeZone(), 'yyyy-MM-dd');
}

/**
 * Normaliza una cadena removiendo acentos, minúsculas y espacios extra
 */
function _normalizarTextoBusqueda(txt) {
  return String(txt || '')
    .toLowerCase()
    .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .trim();
}

/**
 * Elimina una fila de la hoja ALMUERZOS_EXTRA
 */
function eliminarAlmuerzoExtra(params) {
  const lock = LockService.getUserLock();
  try {
    lock.waitLock(20000);
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var sheet = ss.getSheetByName(HOJA_ALMUERZOS_EXTRA);
    if (!sheet) return { ok: false, error: "Hoja ALMUERZOS_EXTRA no encontrada" };
    
    var data = sheet.getDataRange().getValues();
    if (data.length <= 1) return { ok: true, mensaje: "No hay registros en la hoja" };
    
    var tz = Session.getScriptTimeZone();
    var fechaTarget = _normalizarFechaSheet(params.fecha, tz);
    var nombreRaw = (params.nombre || params.invitado || "");
    var nombreTarget = _normalizarTextoBusqueda(nombreRaw);
    
    // Extraer nombre base si viene como "Invitado (Inv. de Solicitante)"
    var baseTarget = nombreTarget;
    var idxPar = baseTarget.indexOf('(');
    if (idxPar !== -1) baseTarget = baseTarget.substring(0, idxPar).trim();
    
    var supIdTarget = String(params.supervisorId || params.empleadoId || "").trim();
    var filaTarget = parseInt(params.filaIndex);
    
    var filaABorrar = -1;
    
    // 1. Probar primero si la fila directa proporcionada coincide con los datos
    if (filaTarget > 1 && filaTarget <= data.length) {
      var rFila = data[filaTarget - 1];
      var fFila = _normalizarFechaSheet(rFila[0], tz);
      var nFila = _normalizarTextoBusqueda(rFila[1]);
      
      var filaCoincide = true;
      if (fechaTarget && fFila && fFila !== fechaTarget) filaCoincide = false;
      if (baseTarget && nFila && !nFila.includes(baseTarget) && !baseTarget.includes(nFila)) filaCoincide = false;
      
      if (filaCoincide) {
        filaABorrar = filaTarget;
      }
    }
    
    // 2. Si no se encontró por fila exacta, buscar de abajo hacia arriba (más recientes primero)
    if (filaABorrar === -1) {
      for (var i = data.length - 1; i >= 1; i--) {
        var r = data[i];
        var fStr = _normalizarFechaSheet(r[0], tz);
        var nStr = _normalizarTextoBusqueda(r[1]);
        var sId = String(r[8] || "").trim();
        
        var baseCell = nStr;
        var idxCellPar = baseCell.indexOf('(');
        if (idxCellPar !== -1) baseCell = baseCell.substring(0, idxCellPar).trim();
        
        var coincide = true;
        if (fechaTarget && fStr && fStr !== fechaTarget) coincide = false;
        
        // Comparación de nombre: directa, contenida, o por nombre base
        if (nombreTarget) {
          var matchNom = false;
          if (nStr.includes(nombreTarget) || nombreTarget.includes(nStr)) matchNom = true;
          if (baseTarget && (baseCell.includes(baseTarget) || baseTarget.includes(baseCell))) matchNom = true;
          if (!matchNom) coincide = false;
        }
        
        if (supIdTarget && sId && sId !== supIdTarget) {
          // Si el ID no es idéntico, verificar si el nombre del solicitante está contenido en la celda
          if (!nStr.includes(supIdTarget)) coincide = false;
        }
        
        if (coincide) {
          filaABorrar = i + 1; // 1-indexed para deleteRow
          break;
        }
      }
    }
    
    if (filaABorrar > 1 && filaABorrar <= sheet.getLastRow()) {
      sheet.deleteRow(filaABorrar);
      return { ok: true, mensaje: "Registro eliminado de ALMUERZOS_EXTRA con éxito", filaEliminada: filaABorrar };
    } else {
      return { ok: false, error: "No se encontró el registro coincidente para eliminar en ALMUERZOS_EXTRA" };
    }
  } catch (err) {
    console.error("Error en eliminarAlmuerzoExtra:", err);
    return { ok: false, error: err.toString() };
  } finally {
    lock.releaseLock();
  }
}

// =================== FUNCIONES PARA TERMINAL GUARDIA ===================
function verificarClaveGuardia(params) {
  try {
    const clave = params.clave?.toString().trim();
    if (!clave) return { ok: false, error: "Clave no proporcionada" };
    // Seguridad etapa 1: la clave vigente es la propiedad CLAVE_TERMINAL_GUARDIA (sesion_firebase.gs); sin ella, la antigua
    var vigente = typeof claveTerminalGuardia_ === 'function' ? claveTerminalGuardia_() : CLAVE_GUARDIA;
    if (clave === vigente) return { ok: true };
    return { ok: false, error: "Clave incorrecta" };
  } catch (error) {
    console.error("Error en verificarClaveGuardia:", error);
    return { ok: false, error: error.toString() };
  }
}

function validarClaveGuardia(clave) {
  return verificarClaveGuardia({ clave: clave });
}



// =================== FUNCIONES PARA CATERING (VERSIÓN CORREGIDA) ===================

/**
 * Obtiene los consumos de hoy con su estado desde CONSUMO_ALMUERZOS
 * Devuelve un Map con ID -> { consumido: true, hora: string }
 */
function obtenerConsumosHoyDetallados() {
  try {
    const ss = SpreadsheetApp.getActive();
    let sheet = ss.getSheetByName("CONSUMO_ALMUERZOS");
    
    if (!sheet) {
      console.log("📝 Creando hoja CONSUMO_ALMUERZOS");
      sheet = ss.insertSheet("CONSUMO_ALMUERZOS");
      const headers = ["ID_EMPLEADO", "NOMBRE_EMPLEADO", "FECHA", "HORA_CONSUMO", "TIMESTAMP", "REGISTRADO_POR", "ESTADO"];
      sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
      sheet.getRange(1, 1, 1, headers.length).setFontWeight("bold").setBackground("#dc2626").setFontColor("#ffffff");
      console.log("✅ Hoja CONSUMO_ALMUERZOS creada");
      return new Map();
    }
    
    const timeZone = Session.getScriptTimeZone();
    const hoyStr = Utilities.formatDate(new Date(), timeZone, 'yyyy-MM-dd');
    const lastRow = sheet.getLastRow();
    
    console.log(`📊 CONSUMO_ALMUERZOS: ${lastRow} filas totales, buscando fecha: ${hoyStr}`);
    
    if (lastRow <= 1) {
      console.log("⚠️ CONSUMO_ALMUERZOS vacía");
      return new Map();
    }
    
    const allData = sheet.getRange(2, 1, lastRow - 1, 7).getValues();
    const consumosMap = new Map();
    
    let contadorHoy = 0;
    allData.forEach((row, index) => {
      try {
        const id = row[0]?.toString().trim() || '';
        let fecha = row[2]?.toString().trim() || '';
        
        // CORREGIDO: Normalizar fecha si es objeto Date
        if (row[2] instanceof Date) {
          fecha = Utilities.formatDate(row[2], timeZone, 'yyyy-MM-dd');
        }
        
        let hora = row[3]?.toString().trim() || '--:--';
        
        // CORREGIDO: Formatear hora si es objeto Date
        if (row[3] instanceof Date) {
          hora = Utilities.formatDate(row[3], timeZone, 'HH:mm');
        }
        
        if (!id) return;
        
        if (fecha === hoyStr) {
          contadorHoy++;
          if (!consumosMap.has(id)) {
            consumosMap.set(id, {
              consumido: true,
              hora: hora
            });
            console.log(`  ✓ ${id} - Consumo registrado a las ${hora}`);
          }
        }
      } catch (e) {
        console.error(`Error procesando fila ${index}:`, e);
      }
    });
    
    console.log(`✅ Consumos de hoy: ${contadorHoy} registros, ${consumosMap.size} empleados únicos`);
    return consumosMap;
  } catch (error) {
    console.error("âŒ Error en obtenerConsumosHoyDetallados:", error);
    return new Map();
  }
}

/**
 * Obtiene la lista de empleados para catering (CORREGIDA Y MEJORADA)
 */
function obtenerListaCatering(params) {
  try {
    const ss = SpreadsheetApp.getActive();
    const sheetEmpleados = ss.getSheetByName(HOJA_EMPLEADOS);
    const sheetRegistros = ss.getSheetByName(HOJA_REGISTROS);
    
    if (!sheetEmpleados || !sheetRegistros) {
      return { error: "Hojas no encontradas" };
    }
    
    const timeZone = Session.getScriptTimeZone();
    const hoy = new Date();
    const hoyStr = Utilities.formatDate(hoy, timeZone, 'yyyy-MM-dd');
    
    console.log(`🍽️ Catering: Buscando para la fecha ${hoyStr}`);
    
    // Obtener consumos de hoy
    const consumosHoyMap = obtenerConsumosHoyDetallados();
    
    // Obtener datos de empleados y registros
    const empleadosData = sheetEmpleados.getDataRange().getValues();
    const registrosData = sheetRegistros.getDataRange().getValues();
    
    // Crear mapa de registros de ENTRADA de hoy donde almuerzo = "SI"
    const registrosHoyMap = new Map();
    
    for (let i = 1; i < registrosData.length; i++) {
      const fila = registrosData[i];
      
      // Verificar que tenga fecha
      if (!fila[COLUMNAS.FECHA]) continue;
      
      // Obtener fecha como string
      let fechaStr = '';
      if (fila[COLUMNAS.FECHA] instanceof Date) {
        fechaStr = Utilities.formatDate(fila[COLUMNAS.FECHA], timeZone, 'yyyy-MM-dd');
      } else if (typeof fila[COLUMNAS.FECHA] === 'string') {
        fechaStr = fila[COLUMNAS.FECHA];
      }
      
      // Verificar si es hoy, es ENTRADA y almuerzo = "SI"
      const tipo = fila[COLUMNAS.TIPO]?.toString() || '';
      const almuerzo = fila[COLUMNAS.ALMUERZO]?.toString() || '';
      const id = fila[COLUMNAS.ID]?.toString().trim() || '';
      
      if (fechaStr === hoyStr && tipo === "ENTRADA" && almuerzo === "SI" && id) {
        // Evitar duplicados (solo primera entrada del día)
        if (!registrosHoyMap.has(id)) {
          // CORREGIDO: Formatear la hora correctamente
          let horaEntrada = '--:--';
          let nombre = fila[COLUMNAS.NOMBRE]?.toString() || '';
          
          // Intentar obtener hora del campo HORA
          if (fila[COLUMNAS.HORA] && fila[COLUMNAS.HORA].toString().trim()) {
            horaEntrada = fila[COLUMNAS.HORA].toString().trim();
          } 
          // Si no, intentar obtener del timestamp
          else if (fila[COLUMNAS.TIMESTAMP]) {
            let fechaObj = fila[COLUMNAS.TIMESTAMP];
            if (!(fechaObj instanceof Date)) {
              fechaObj = new Date(fechaObj);
            }
            if (!isNaN(fechaObj.getTime())) {
              horaEntrada = Utilities.formatDate(fechaObj, timeZone, 'HH:mm');
            }
          }
          
          // CORREGIDO: Asegurar formato HH:MM
          if (horaEntrada && horaEntrada.includes('Dec 30 1899')) {
            // Extraer solo la hora si es una fecha antigua
            const match = horaEntrada.match(/(\d{2}:\d{2}:\d{2})/);
            if (match) {
              horaEntrada = match[1].substring(0, 5);
            } else {
              horaEntrada = '--:--';
            }
          }
          
          // Si la hora tiene segundos, quedarse solo con HH:MM
          if (horaEntrada && horaEntrada.length > 5 && horaEntrada.includes(':')) {
            horaEntrada = horaEntrada.substring(0, 5);
          }
          
          registrosHoyMap.set(id, {
            hora: horaEntrada,
            nombre: nombre
          });
          
          console.log(`  ✓ Registro: ${id} - Almuerza en planta a las ${horaEntrada}`);
        }
      }
    }
    
    console.log(`📋 Registros de entrada hoy con almuerzo: ${registrosHoyMap.size}`);
    
    // Construir lista de catering
    const listaCatering = [];
    
    for (let i = 1; i < empleadosData.length; i++) {
      const fila = empleadosData[i];
      
      // Verificar si está activo
      const activo = esEmpleadoActivo(fila[COLUMNAS_EMPLEADOS.ACTIVO]);
      if (!activo) continue;
      
      const id = fila[COLUMNAS_EMPLEADOS.ID]?.toString().trim() || '';
      if (!id) continue;
      
      // Verificar si este empleado almuerza en planta hoy
      const registro = registrosHoyMap.get(id);
      if (!registro) continue;
      
      // Obtener datos del empleado
      let fotoUrl = fila[COLUMNAS_EMPLEADOS.FOTO_URL]?.toString() || '';
      if (fotoUrl) fotoUrl = convertirUrlDrive(fotoUrl);
      
      const consumo = consumosHoyMap.get(id);
      const consumido = consumo ? true : false;
      
      listaCatering.push({
        id: id,
        nombre: fila[COLUMNAS_EMPLEADOS.NOMBRE]?.toString() || 'Sin nombre',
        area: fila[COLUMNAS_EMPLEADOS.AREA]?.toString() || 'Sin área',
        foto_url: fotoUrl,
        hora_entrada: registro.hora, // Ahora es un string formateado correctamente
        consumido: consumido,
        hora_consumo: consumo ? consumo.hora : null
      });
    }
    
    // Ordenar: pendientes primero, luego por hora de entrada
    listaCatering.sort((a, b) => {
      if (a.consumido !== b.consumido) return a.consumido ? 1 : -1;
      const horaA = a.hora_entrada === '--:--' ? '99:99' : a.hora_entrada;
      const horaB = b.hora_entrada === '--:--' ? '99:99' : b.hora_entrada;
      return horaA.localeCompare(horaB);
    });
    
    console.log(`✅ Catering completo: ${listaCatering.length} empleados`);
    console.log(`   - Consumidos: ${listaCatering.filter(e => e.consumido).length}`);
    console.log(`   - Pendientes: ${listaCatering.filter(e => !e.consumido).length}`);
    
    return { empleados: listaCatering };
    
  } catch (error) {
    console.error("âŒ Error en obtenerListaCatering:", error);
    return { error: error.toString() };
  }
}

/**
 * Marca un almuerzo como consumido (CORREGIDO)
 */
function marcarAlmuerzoConsumido(params) {
  // getDocumentLock: verifica que el mismo empleado no consuma almuerzo dos veces
  const lock = LockService.getDocumentLock();
  try {
    lock.waitLock(15000);
    
    const empleadoId = params.empleadoId?.toString().trim();
    const empleadoNombre = params.nombre?.toString().trim() || '';
    
    if (!empleadoId) return { error: "ID de empleado no válido" };
    
    const timeZone = Session.getScriptTimeZone();
    const hoyStr = Utilities.formatDate(new Date(), timeZone, 'yyyy-MM-dd');
    const ahora = new Date();
    const horaRegistro = Utilities.formatDate(ahora, timeZone, 'HH:mm:ss');
    const timestamp = ahora;
    
    const ss = SpreadsheetApp.getActive();
    let sheet = ss.getSheetByName("CONSUMO_ALMUERZOS");
    
    if (!sheet) {
      sheet = ss.insertSheet("CONSUMO_ALMUERZOS");
      const headers = ["ID_EMPLEADO", "NOMBRE_EMPLEADO", "FECHA", "HORA_CONSUMO", "TIMESTAMP", "REGISTRADO_POR", "ESTADO"];
      sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
      sheet.getRange(1, 1, 1, headers.length).setFontWeight("bold").setBackground("#dc2626").setFontColor("#ffffff");
    }
    
    // Verificar si ya fue consumido hoy
    const lastRow = sheet.getLastRow();
    if (lastRow > 1) {
      const allData = sheet.getRange(2, 1, lastRow - 1, 7).getValues();
      
      for (let i = 0; i < allData.length; i++) {
        const id = allData[i][0]?.toString().trim() || '';
        let fecha = allData[i][2]?.toString().trim() || '';
        
        // Normalizar fecha
        if (allData[i][2] instanceof Date) {
          fecha = Utilities.formatDate(allData[i][2], timeZone, 'yyyy-MM-dd');
        }
        
        if (id === empleadoId && fecha === hoyStr) {
          console.log(`⚠️ ${empleadoId} ya consumió hoy`);
          return { error: "Este almuerzo ya fue marcado como consumido" };
        }
      }
    }
    
    // Registrar consumo
    sheet.appendRow([
      empleadoId, 
      empleadoNombre, 
      hoyStr, 
      horaRegistro, 
      timestamp, 
      "CATERING_APP",
      "CONSUMIDO"
    ]);
    
    console.log(`✅ Consumo registrado: ${empleadoNombre} (${empleadoId}) a las ${horaRegistro}`);
    
    return { ok: true, mensaje: "Almuerzo marcado como consumido" };
  } catch (error) {
    console.error("âŒ Error en marcarAlmuerzoConsumido:", error);
    return { error: error.toString() };
  } finally {
    lock.releaseLock();
  }
}

/**
 * Obtiene estadísticas de consumo
 */
function obtenerEstadisticasConsumo(params) {
  try {
    const ss = SpreadsheetApp.getActive();
    const sheet = ss.getSheetByName("CONSUMO_ALMUERZOS");
    
    if (!sheet) {
      return { 
        total_consumos: 0, 
        consumos_hoy: 0, 
        historial: [],
        mensaje: "Hoja CONSUMO_ALMUERZOS no existe aún"
      };
    }
    
    const timeZone = Session.getScriptTimeZone();
    const hoyStr = Utilities.formatDate(new Date(), timeZone, 'yyyy-MM-dd');
    const data = sheet.getDataRange().getValues();
    
    let totalConsumos = 0;
    let consumosHoy = 0;
    const historial = [];
    
    for (let i = 1; i < data.length; i++) {
      const fila = data[i];
      const fecha = fila[2]?.toString() || '';
      const id = fila[0]?.toString() || '';
      const nombre = fila[1]?.toString() || '';
      const hora = fila[3]?.toString() || '';
      const registradoPor = fila[5]?.toString() || '';
      const estado = fila[6]?.toString() || '';
      
      totalConsumos++;
      
      if (fecha === hoyStr) {
        consumosHoy++;
      }
      
      historial.push({
        fecha: fecha,
        id: id,
        nombre: nombre,
        hora: hora,
        registrado_por: registradoPor,
        estado: estado
      });
    }
    
    return {
      total_consumos: totalConsumos,
      consumos_hoy: consumosHoy,
      historial: historial.sort((a, b) => b.fecha.localeCompare(a.fecha)),
      mensaje: "OK"
    };
  } catch (error) {
    console.error("❌ Error en obtenerEstadisticasConsumo:", error);
    return { error: error.toString() };
  }
}

// =================== FIN FUNCIONES CATERING ===================


// =================== ACTUALIZAR ALMUERZO SUPERVISOR ===================
/**
 * Actualiza o crea un registro directamente en la hoja REGISTROS (archivados)
 */
function actualizarRegistroArchivado(params) {
  try {
    const sheet = SpreadsheetApp.getActive().getSheetByName(HOJA_REGISTROS);
    if (!sheet) return { ok: false, error: "Hoja REGISTROS no encontrada" };
    
    const eid = String(params.empleadoId).trim();
    const fecha = params.fecha;
    const tipo = params.tipo;
    const campo = params.campo;
    const valor = params.valor;
    
    const data = sheet.getDataRange().getValues();
    const tz = Session.getScriptTimeZone();
    let filaIndex = -1;
    let filaFallback = -1;
    
    var normFechaStr = function(val) {
      if (!val) return '';
      if (val instanceof Date) return Utilities.formatDate(val, tz, 'yyyy-MM-dd');
      var s = String(val).trim();
      var mYMD = s.match(/^(\d{4})[/-](\d{1,2})[/-](\d{1,2})/);
      if (mYMD) return mYMD[1] + '-' + String(mYMD[2]).padStart(2, '0') + '-' + String(mYMD[3]).padStart(2, '0');
      var mDMY = s.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})/);
      if (mDMY) return mDMY[3] + '-' + String(mDMY[2]).padStart(2, '0') + '-' + String(mDMY[1]).padStart(2, '0');
      return s;
    };
    var targetFechaNorm = normFechaStr(fecha);
    var targetTipoNorm = String(tipo || '').trim().toUpperCase();
    // Hora de ENTRADA/SALIDA: si no hay fila del mismo tipo, el respaldo solo puede ser una ausencia del día
    // (se convierte al tipo pedido) y si no, se crea la fila. Antes tomaba cualquier fila: la SALIDA pisaba
    // la hora de la ENTRADA y el día quedaba con una sola "ENTRADA 16:15" (mismo cambio en Postgres, 011).
    var cambiaHora = (campo === 'timestamp' || campo === 'hora') && !!targetTipoNorm;
    
    // Búsqueda en reversa (de abajo hacia arriba) para encontrar registros recientes al instante
    let dupIndices = [];
    for (let i = data.length - 1; i >= 1; i--) {
      let rowFecha = normFechaStr(data[i][COLUMNAS.FECHA]);
      if (!rowFecha && data[i][COLUMNAS.TIMESTAMP]) {
        rowFecha = normFechaStr(data[i][COLUMNAS.TIMESTAMP]);
      }
      
      let rowId = String(data[i][COLUMNAS.ID] || '').trim();
      let rowTipo = String(data[i][COLUMNAS.TIPO] || '').trim().toUpperCase();

      if (rowId === eid && rowFecha === targetFechaNorm) {
        if (!targetTipoNorm || rowTipo === targetTipoNorm || (["ENTRADA", "ENTRADA_CAMPO", "RETORNO_CAMPO"].includes(rowTipo) && ["ENTRADA", "ENTRADA_CAMPO"].includes(targetTipoNorm))) {
          if (filaIndex === -1) {
            filaIndex = i + 1;
          } else if (esAusenciaTipo(rowTipo) || rowTipo === 'FALTA') {
            dupIndices.push(i + 1);
          }
        } else if (filaFallback === -1 && (!cambiaHora || esAusenciaTipo(rowTipo) || rowTipo === 'FALTA')) {
          filaFallback = i + 1;
        } else if (esAusenciaTipo(rowTipo) || rowTipo === 'FALTA') {
          dupIndices.push(i + 1);
        }
      }
    }
    if (filaIndex === -1 && filaFallback !== -1) {
      filaIndex = filaFallback;
    }
    // Ausencia declarada desde la app (o guardarRegistro con protegerMarcaciones): un día con marcaciones reales no
    // se convierte en ausencia. Las versiones antiguas de la app envían tipo FALTA con razón 'FALTA'. Igual en Postgres (023).
    if (campo === 'justificado' && (params.protegerMarcaciones === 'SI' ||
        (targetTipoNorm === 'FALTA' && String(params.razon_justificac || '').trim().toUpperCase() === 'FALTA'))) {
      for (let k = 1; k < data.length; k++) {
        if (String(data[k][COLUMNAS.ID] || '').trim() !== eid || normFechaStr(data[k][COLUMNAS.FECHA]) !== targetFechaNorm) continue;
        const tMarca = String(data[k][COLUMNAS.TIPO] || '').trim().toUpperCase();
        if (!['ENTRADA', 'SALIDA', 'ENTRADA_CAMPO', 'SALIDA_CAMPO', 'RETORNO_CAMPO', 'SALIDA_PASANTE'].includes(tMarca)) continue;
        if (String(data[k][COLUMNAS.DISPOSITIVO] || '').trim().toUpperCase() === 'AUTO_COMPLETAR') continue;
        return { ok: false, tieneMarcaciones: true, error: 'El día ' + targetFechaNorm + ' tiene marcaciones registradas: no se convierte en ausencia.' };
      }
    }
    var tipoFilaObj = filaIndex !== -1 ? String(data[filaIndex - 1][COLUMNAS.TIPO] || '').trim().toUpperCase() : '';
    var convertirAusencia = cambiaHora && (esAusenciaTipo(tipoFilaObj) || tipoFilaObj === 'FALTA');
    // Eliminar filas duplicadas de ausencia para este empleado y fecha (ej: FALTA previa que fue reemplazada).
    // dupIndices va de abajo hacia arriba. Al borrar una fila anterior a filaIndex, esta sube un puesto: sin el ajuste
    // el cambio se escribía en la fila siguiente (la de otra persona).
    let filasBorradasAntes = 0;
    for (let d = 0; d < dupIndices.length; d++) {
      if (dupIndices[d] !== filaIndex) {
        try {
          sheet.deleteRow(dupIndices[d]);
          if (filaIndex !== -1 && dupIndices[d] < filaIndex) filasBorradasAntes++;
        } catch(eDup) {}
      }
    }
    if (filasBorradasAntes) filaIndex -= filasBorradasAntes;

    // Si se está actualizando a un tipo distinto de VACACIONES, limpiar cualquier registro huérfano en la hoja VACACIONES
    if (targetTipoNorm && targetTipoNorm !== 'VACACIONES' && targetTipoNorm !== 'VACACION') {
      try {
        const sheetVac = SpreadsheetApp.getActive().getSheetByName(HOJA_VACACIONES);
        if (sheetVac) {
          const vacData = sheetVac.getDataRange().getValues();
          for (let j = vacData.length - 1; j >= 1; j--) {
            let vFecha = normFechaStr(vacData[j][0]) || normFechaStr(vacData[j][9]);
            let vId = String(vacData[j][1] || '').trim();
            if (vId === eid && vFecha === targetFechaNorm) {
              sheetVac.deleteRow(j + 1);
            }
          }
        }
      } catch (eVac) {}
    }
    
    if (filaIndex !== -1) {
      if (campo === 'timestamp') {
        var parsed = parsearTimestampGAS(valor);
        if (!parsed) return { ok: false, error: "Formato de timestamp inválido para Sheets: " + valor };
        sheet.getRange(filaIndex, COLUMNAS.TIMESTAMP + 1).setValue(parsed.timestampFormatted);
        sheet.getRange(filaIndex, COLUMNAS.FECHA + 1).setValue(parsed.fecha);
        sheet.getRange(filaIndex, COLUMNAS.HORA + 1).setValue(parsed.hora);
        sheet.getRange(filaIndex, COLUMNAS.DIA + 1).setValue(obtenerDiaEcuador(new Date(parsed.fecha + 'T12:00:00')));
        if (convertirAusencia) sheet.getRange(filaIndex, COLUMNAS.TIPO + 1).setValue(targetTipoNorm);
        if (params.modo) sheet.getRange(filaIndex, COLUMNAS.MODO + 1).setValue(params.modo);
        if (params.almuerzo) sheet.getRange(filaIndex, COLUMNAS.ALMUERZO + 1).setValue(params.almuerzo);
        if (params.horasExtra) sheet.getRange(filaIndex, COLUMNAS.HORAS_EXTRA + 1).setValue(params.horasExtra);
        return { ok: true, timestamp: parsed.timestampFormatted, fecha: parsed.fecha, hora: parsed.hora };
      }

      // Actualizar existente
      if (campo === 'hora') {
        var hStr = String(valor).trim();
        var fullTs = fecha + ' ' + hStr;
        var parsed = parsearTimestampGAS(fullTs);
        var tsFinal = parsed ? parsed.timestampFormatted : fullTs;
        var fFinal = parsed ? parsed.fecha : fecha;
        var hFinal = parsed ? parsed.hora : hStr;

        sheet.getRange(filaIndex, COLUMNAS.TIMESTAMP + 1).setValue(tsFinal);
        sheet.getRange(filaIndex, COLUMNAS.FECHA + 1).setValue(fFinal);
        sheet.getRange(filaIndex, COLUMNAS.HORA + 1).setValue(hFinal);
        sheet.getRange(filaIndex, COLUMNAS.DIA + 1).setValue(obtenerDiaEcuador(new Date(fFinal + 'T12:00:00')));
        if (convertirAusencia) sheet.getRange(filaIndex, COLUMNAS.TIPO + 1).setValue(targetTipoNorm);
        if (params.modo) sheet.getRange(filaIndex, COLUMNAS.MODO + 1).setValue(params.modo);
        if (params.almuerzo) sheet.getRange(filaIndex, COLUMNAS.ALMUERZO + 1).setValue(params.almuerzo);
        if (params.horasExtra) sheet.getRange(filaIndex, COLUMNAS.HORAS_EXTRA + 1).setValue(params.horasExtra);
        return { ok: true, timestamp: tsFinal, fecha: fFinal, hora: hFinal };
      }
      
      var colIdx = -1;
      if (campo === 'almuerzo') colIdx = COLUMNAS.ALMUERZO;
      else if (campo === 'modo' || campo === 'ubicacion' || campo === 'modalidad') colIdx = COLUMNAS.MODO;
      else if (campo === 'horasExtra') colIdx = COLUMNAS.HORAS_EXTRA;
      else if (campo === 'tipo') colIdx = COLUMNAS.TIPO;
      else if (campo === 'razon_entrada_tardia') colIdx = COLUMNAS.RAZON_ENTRADA_TARDIA;
      else if (campo === 'razon_salida') colIdx = COLUMNAS.RAZON_SALIDA_TEMPRANA;
      else if (campo === 'permiso_personal_mins') colIdx = COLUMNAS.PERMISO_PERSONAL_MINS;
      else if (campo === 'permiso_medico_mins') colIdx = COLUMNAS.PERMISO_MEDICO_MINS;
      else if (campo === 'tiempo_justificado_mins') colIdx = COLUMNAS.TIEMPO_JUSTIFICADO_MINS;
      else if (campo === 'razon_permiso') colIdx = COLUMNAS.RAZON_PERMISO;
      else if (campo === 'razon_ausencia') colIdx = COLUMNAS.RAZON_AUSENCIA;
      else if (campo === 'autoriza') colIdx = COLUMNAS.AUTORIZA; // "SUPERVISOR: nombre" al autorizar extras desde el panel
      else if (campo === 'justificado') {
        if (params.tipo) sheet.getRange(filaIndex, COLUMNAS.TIPO + 1).setValue(params.tipo);
        sheet.getRange(filaIndex, COLUMNAS.HORA + 1).setValue("00:00:00");
        sheet.getRange(filaIndex, COLUMNAS.JUSTIFICADO + 1).setValue('SI');
        if (params.quien_justifica) sheet.getRange(filaIndex, COLUMNAS.QUIEN_JUSTIFICA + 1).setValue(params.quien_justifica);
        if (params.razon_justificac || params.razon_ausencia) sheet.getRange(filaIndex, COLUMNAS.RAZON_JUSTIFICAC + 1).setValue(params.razon_justificac || params.razon_ausencia);
        if (params.modo) sheet.getRange(filaIndex, COLUMNAS.MODO + 1).setValue(params.modo);
        return { ok: true };
      }
      
      if (colIdx !== -1) {
        // Asegurar encabezado si no existe
        if (data.length > 0 && colIdx >= 0) {
          var hTitle = data[0][colIdx];
          if (!hTitle || String(hTitle).trim() === '') {
            var headerMap = {
              [COLUMNAS.TIEMPO_JUSTIFICADO_MINS]: 'TIEMPO_JUSTIFICADO_MINS',
              [COLUMNAS.PERMISO_PERSONAL_MINS]: 'PERMISO_PERSONAL_MINS',
              [COLUMNAS.PERMISO_MEDICO_MINS]: 'PERMISO_MEDICO_MINS'
            };
            if (headerMap[colIdx]) {
              sheet.getRange(1, colIdx + 1).setValue(headerMap[colIdx]);
            }
          }
        }
        sheet.getRange(filaIndex, colIdx + 1).setValue(valor);
        if (params.tipo && colIdx !== COLUMNAS.TIPO) sheet.getRange(filaIndex, COLUMNAS.TIPO + 1).setValue(params.tipo);
        if (colIdx === COLUMNAS.TIPO && esAusenciaTipo(valor)) sheet.getRange(filaIndex, COLUMNAS.HORA + 1).setValue("00:00:00");
        if (params.modo && colIdx !== COLUMNAS.MODO) sheet.getRange(filaIndex, COLUMNAS.MODO + 1).setValue(params.modo);
        if (params.almuerzo && colIdx !== COLUMNAS.ALMUERZO) sheet.getRange(filaIndex, COLUMNAS.ALMUERZO + 1).setValue(params.almuerzo);
        if (params.horasExtra && colIdx !== COLUMNAS.HORAS_EXTRA) sheet.getRange(filaIndex, COLUMNAS.HORAS_EXTRA + 1).setValue(params.horasExtra);
        if (params.razon_justificac || params.razon_ausencia) sheet.getRange(filaIndex, COLUMNAS.RAZON_JUSTIFICAC + 1).setValue(params.razon_justificac || params.razon_ausencia);
        if (params.quien_justifica) sheet.getRange(filaIndex, COLUMNAS.QUIEN_JUSTIFICA + 1).setValue(params.quien_justifica);
        return { ok: true };
      }
      return { ok: false, error: "Campo no mapeado para Sheets" };
    } else {
      // Crear nuevo registro en Sheets si es completar hora o si es justificación
      if (campo === 'hora' || campo === 'timestamp' || tipo === 'JUSTIFICACION' || campo === 'justificado') {
        const sheetEmp = SpreadsheetApp.getActive().getSheetByName(HOJA_EMPLEADOS);
        const emps = sheetEmp.getDataRange().getValues();
        let nombre = eid;
        for (let j = 1; j < emps.length; j++) {
          if (String(emps[j][COLUMNAS_EMPLEADOS.ID]).trim() === eid) {
            nombre = emps[j][COLUMNAS_EMPLEADOS.NOMBRE];
            break;
          }
        }
        
        var rawTsInput = (campo === 'timestamp') ? valor : (fecha + ' ' + (campo === 'hora' ? valor : '00:00:00'));
        var parsed = parsearTimestampGAS(rawTsInput);
        var tsFinal = parsed ? parsed.timestampFormatted : rawTsInput;
        var fFinal = parsed ? parsed.fecha : fecha;
        var hFinal = parsed ? parsed.hora : (campo === 'hora' ? valor : '00:00:00');

        const nuevaFila = new Array(25).fill('');
        nuevaFila[COLUMNAS.TIMESTAMP] = tsFinal;
        nuevaFila[COLUMNAS.FECHA] = fFinal;
        nuevaFila[COLUMNAS.HORA] = hFinal;
        nuevaFila[COLUMNAS.ID] = eid;
        nuevaFila[COLUMNAS.NOMBRE] = nombre;
        nuevaFila[COLUMNAS.TIPO] = tipo || 'JUSTIFICACION';
        nuevaFila[COLUMNAS.ALMUERZO] = params.almuerzo || "NO";
        nuevaFila[COLUMNAS.MODO] = params.modo || "EMPRESA";
        nuevaFila[COLUMNAS.HORAS_EXTRA] = params.horasExtra || "NO";
        nuevaFila[COLUMNAS.DIA] = obtenerDiaEcuador(new Date(fFinal + 'T12:00:00'));
        nuevaFila[COLUMNAS.PERMISO_PERSONAL_MINS] = params.permiso_personal_mins || '';
        nuevaFila[COLUMNAS.PERMISO_MEDICO_MINS] = params.permiso_medico_mins || '';
        nuevaFila[COLUMNAS.TIEMPO_JUSTIFICADO_MINS] = params.tiempo_justificado_mins || '';
        nuevaFila[COLUMNAS.RAZON_PERMISO] = params.razon_permiso || '';
        
        if (campo === 'justificado' || tipo === 'JUSTIFICACION') {
          nuevaFila[20] = 'SI';
          nuevaFila[COLUMNAS.QUIEN_JUSTIFICA] = params.quien_justifica || '';
          nuevaFila[21] = params.razon_justificac || '';
        }
        
        sheet.appendRow(nuevaFila);
        return { ok: true, timestamp: tsFinal, fecha: fFinal, hora: hFinal };
      }
      return { ok: false, error: "Registro no encontrado y no es creación de hora/justificación" };
    }
  } catch (error) {
    console.error("Error en actualizarRegistroArchivado:", error);
    return { ok: false, error: error.toString() };
  }
}

/**
 * Elimina registros de la hoja REGISTROS y VACACIONES para un empleado y fecha
 */
function eliminarRegistroArchivado(params) {
  try {
    const eid = String(params.empleadoId || '').trim();
    const fecha = String(params.fecha || '').trim();
    const tipo = params.tipo ? String(params.tipo).trim().toUpperCase() : '';
    
    if (!eid || !fecha) return { ok: false, error: "Faltan parámetros empleadoId o fecha" };

    const tz = Session.getScriptTimeZone();
    var normFecha = function(val) {
      if (!val) return '';
      if (val instanceof Date) return Utilities.formatDate(val, tz, 'yyyy-MM-dd');
      var s = String(val).trim();
      var mYMD = s.match(/^(\d{4})[/-](\d{1,2})[/-](\d{1,2})/);
      if (mYMD) return mYMD[1] + '-' + String(mYMD[2]).padStart(2, '0') + '-' + String(mYMD[3]).padStart(2, '0');
      var mDMY = s.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})/);
      if (mDMY) return mDMY[3] + '-' + String(mDMY[2]).padStart(2, '0') + '-' + String(mDMY[1]).padStart(2, '0');
      return s.substring(0, 10);
    };
    var targetFechaNorm = normFecha(fecha);

    let eliminados = 0;
    const ss = SpreadsheetApp.getActive();
    const sheet = ss.getSheetByName(HOJA_REGISTROS);
    if (sheet) {
      const data = sheet.getDataRange().getValues();
      for (let i = data.length - 1; i >= 1; i--) {
        let fStr = normFecha(data[i][COLUMNAS.FECHA]) || normFecha(data[i][COLUMNAS.TIMESTAMP]);
        let rId = String(data[i][COLUMNAS.ID] || '').trim();
        let rTipo = String(data[i][COLUMNAS.TIPO] || '').trim().toUpperCase();

        if (rId === eid && fStr === targetFechaNorm) {
          if (!tipo || tipo === 'TODOS' || rTipo === tipo) {
            sheet.deleteRow(i + 1);
            eliminados++;
            if (tipo && tipo !== 'TODOS') break;
          }
        }
      }
    }

    // También limpiar si existía entrada en hoja VACACIONES
    const sheetVac = ss.getSheetByName(HOJA_VACACIONES);
    if (sheetVac) {
      const vacData = sheetVac.getDataRange().getValues();
      for (let j = vacData.length - 1; j >= 1; j--) {
        let vFecha = normFecha(vacData[j][0]) || normFecha(vacData[j][9]);
        let vId = String(vacData[j][1] || '').trim();
        if (vId === eid && vFecha === targetFechaNorm) {
          sheetVac.deleteRow(j + 1);
          eliminados++;
        }
      }
    }

    return { ok: true, eliminados: eliminados };
  } catch (error) {
    return { ok: false, error: error.toString() };
  }
}

function actualizarAlmuerzoSupervisor(params) {
  // getDocumentLock: el supervisor actualiza filas de otros usuarios
  const lock = LockService.getDocumentLock();
  try {
    lock.waitLock(15000);
    
    const empleadoId = params.empleadoId?.toString().trim();
    const nuevoAlmuerzo = params.almuerzo?.toString().trim().toUpperCase();
    
    if (!empleadoId) return { error: "ID de empleado no válido" };
    if (!["SI", "NO"].includes(nuevoAlmuerzo)) return { error: "Valor de almuerzo no válido. Use SI o NO" };
    
    const timeZone = Session.getScriptTimeZone();
    const hoyStr = Utilities.formatDate(new Date(), timeZone, 'yyyy-MM-dd');
    const targetFecha = (params.fecha && params.fecha.toString().trim()) ? params.fecha.toString().trim() : hoyStr;
    
    const ss = SpreadsheetApp.getActive();
    const sheetRegistros = ss.getSheetByName(HOJA_REGISTROS);
    
    if (!sheetRegistros) return { error: "Hoja REGISTROS no encontrada" };
    
    // Buscar el registro de este empleado para la fecha especificada (pasada o actual) en reversa
    const data = sheetRegistros.getDataRange().getValues();
    let filaPreferida = -1;
    let filaCualquiera = -1;
    let valorAnterior = "";
    let empleadoNombre = "";
    
    var normFechaLocal = function(val) {
      if (!val) return '';
      if (val instanceof Date) return Utilities.formatDate(val, timeZone, 'yyyy-MM-dd');
      var s = String(val).trim();
      var mYMD = s.match(/^(\d{4})[/-](\d{1,2})[/-](\d{1,2})/);
      if (mYMD) return mYMD[1] + '-' + String(mYMD[2]).padStart(2, '0') + '-' + String(mYMD[3]).padStart(2, '0');
      var mDMY = s.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})/);
      if (mDMY) return mDMY[3] + '-' + String(mDMY[2]).padStart(2, '0') + '-' + String(mDMY[1]).padStart(2, '0');
      return s.substring(0, 10);
    };
    var targetFechaNorm = normFechaLocal(targetFecha);
    
    for (let i = data.length - 1; i >= 1; i--) {
      const fechaStr = normFechaLocal(data[i][COLUMNAS.FECHA]) || normFechaLocal(data[i][COLUMNAS.TIMESTAMP]);
      const id = data[i][COLUMNAS.ID]?.toString().trim() || '';
      const tipo = data[i][COLUMNAS.TIPO]?.toString().toUpperCase() || '';
      
      if (fechaStr === targetFechaNorm && id === empleadoId) {
        if (["ENTRADA", "ENTRADA_CAMPO", "RETORNO_CAMPO", "SOLO_ALMUERZO"].includes(tipo)) {
          filaPreferida = i + 1;
          valorAnterior = data[i][COLUMNAS.ALMUERZO]?.toString() || '';
          empleadoNombre = data[i][COLUMNAS.NOMBRE]?.toString() || '';
          break;
        } else if (filaCualquiera === -1) {
          filaCualquiera = i + 1;
          valorAnterior = data[i][COLUMNAS.ALMUERZO]?.toString() || '';
          empleadoNombre = data[i][COLUMNAS.NOMBRE]?.toString() || '';
        }
      }
    }
    
    const filaEncontrada = filaPreferida !== -1 ? filaPreferida : filaCualquiera;
    
    if (filaEncontrada === -1) {
      // Si el parámetro soloSiExiste es verdadero o el empleado es de cargo "Solo Almuerzo" / "Sin Asistencia",
      // no creamos fila en Sheets para no duplicar con Firebase
      const infoEmpleado = obtenerInfoEmpleado(empleadoId);
      const cargo = (infoEmpleado.cargo || '').toString().trim().toUpperCase();
      const esSoloAlm = cargo === 'SOLO ALMUERZO' || cargo === 'SOLO_ALMUERZO' || cargo === 'SIN ASISTENCIA';
      
      if (params.soloSiExiste || esSoloAlm) {
        return { ok: true, mensaje: "Omitida inserción en Sheets por ser Solo Almuerzo / Gestionado en Firebase" };
      }

      empleadoNombre = infoEmpleado.encontrado ? infoEmpleado.nombre : 'Desconocido';
      const ahora = new Date();
      const nuevaFila = new Array(21).fill("");
      nuevaFila[COLUMNAS.FECHA] = targetFecha;
      nuevaFila[COLUMNAS.ID] = empleadoId;
      nuevaFila[COLUMNAS.NOMBRE] = empleadoNombre;
      nuevaFila[COLUMNAS.TIPO] = "SOLO_ALMUERZO";
      nuevaFila[COLUMNAS.ALMUERZO] = nuevoAlmuerzo;
      nuevaFila[COLUMNAS.HORA] = Utilities.formatDate(ahora, timeZone, 'HH:mm:ss');
      nuevaFila[COLUMNAS.TIMESTAMP] = ahora;
      nuevaFila[COLUMNAS.DIA] = obtenerDiaEcuador(ahora);
      nuevaFila[COLUMNAS.MODO] = "OFICINA";
      nuevaFila[COLUMNAS.HORAS_EXTRA] = "NO";
      
      sheetRegistros.appendRow(nuevaFila);
      valorAnterior = "NINGUNO";
    } else {
      // Actualizar el campo de almuerzo en la fila existente encontrada
      sheetRegistros.getRange(filaEncontrada, COLUMNAS.ALMUERZO + 1).setValue(nuevoAlmuerzo);
    }
    
    // Registrar en hoja de auditoría
    let sheetAuditoria = ss.getSheetByName("AUDITORIA_ALMUERZOS");
    if (!sheetAuditoria) {
      sheetAuditoria = ss.insertSheet("AUDITORIA_ALMUERZOS");
      sheetAuditoria.getRange(1, 1, 1, 7).setValues([["FECHA", "HORA", "EMPLEADO_ID", "EMPLEADO_NOMBRE", "VALOR_ANTERIOR", "VALOR_NUEVO", "MODIFICADO_POR"]]);
      sheetAuditoria.getRange(1, 1, 1, 7).setFontWeight("bold").setBackground("#6366f1").setFontColor("#ffffff");
    }
    
    const ahora = new Date();
    const horaActual = Utilities.formatDate(ahora, timeZone, 'HH:mm:ss');
    
    sheetAuditoria.appendRow([targetFecha, horaActual, empleadoId, empleadoNombre, valorAnterior, nuevoAlmuerzo, "SUPERVISOR"]);
    
    return { ok: true, mensaje: "Almuerzo actualizado correctamente" };
    
  } catch (error) {
    console.error("Error en actualizarAlmuerzoSupervisor:", error);
    return { error: error.toString() };
  } finally {
    try { lock.releaseLock(); } catch (e) {}
  }
}

// =================== OBTENER DATOS SUPERVISOR ACTUALIZADO ===================
function obtenerDatosSupervisor(params) {
  try {
    const ss = SpreadsheetApp.getActive();
    const sheetEmpleados = ss.getSheetByName(HOJA_EMPLEADOS);
    const sheetRegistros = ss.getSheetByName(HOJA_REGISTROS);
    const sheetAuditoria = ss.getSheetByName("AUDITORIA_ALMUERZOS");
    
    if (!sheetEmpleados || !sheetRegistros) {
      return { error: "Hojas no encontradas" };
    }
    
    const timeZone = Session.getScriptTimeZone();
    const hoy = new Date();
    const hoyStr = Utilities.formatDate(hoy, timeZone, 'yyyy-MM-dd');
    
    // Obtener IDs de empleados con almuerzo editado hoy
    const registrosEditadosHoy = new Set();
    if (sheetAuditoria) {
      const auditoriaData = sheetAuditoria.getDataRange().getValues();
      for (let i = 1; i < auditoriaData.length; i++) {
        const fecha = auditoriaData[i][0]?.toString() || '';
        if (fecha === hoyStr) {
          const empleadoId = auditoriaData[i][2]?.toString().trim();
          if (empleadoId) registrosEditadosHoy.add(empleadoId);
        }
      }
    }
    
    // Obtener datos de empleados
    const empleadosData = sheetEmpleados.getDataRange().getValues();
    const registrosData = sheetRegistros.getDataRange().getValues();
    
    // Procesar registros
    const registros = [];
    for (let i = 1; i < registrosData.length; i++) {
      const fila = registrosData[i];
      if (!fila[COLUMNAS.FECHA]) continue;
      
      let fechaStr = '';
      if (fila[COLUMNAS.FECHA] instanceof Date) {
        fechaStr = Utilities.formatDate(fila[COLUMNAS.FECHA], timeZone, 'yyyy-MM-dd');
      } else if (typeof fila[COLUMNAS.FECHA] === 'string') {
        fechaStr = fila[COLUMNAS.FECHA];
      }
      
      let timestampStr = '';
      if (fila[COLUMNAS.TIMESTAMP] instanceof Date) {
        timestampStr = fila[COLUMNAS.TIMESTAMP].toISOString();
      }
      
      registros.push({
        fecha: fechaStr,
        id: fila[COLUMNAS.ID]?.toString() || '',
        nombre: fila[COLUMNAS.NOMBRE]?.toString() || '',
        tipo: fila[COLUMNAS.TIPO]?.toString() || '',
        almuerzo: fila[COLUMNAS.ALMUERZO]?.toString() || '',
        hora: formatearHoraCell(fila[COLUMNAS.HORA]),
        timestamp: timestampStr,
        dispositivo: fila[COLUMNAS.DISPOSITIVO]?.toString() || ''
      });
    }
    
    // Procesar empleados
    const empleados = [];
    for (let i = 1; i < empleadosData.length; i++) {
      const fila = empleadosData[i];
      const activo = esEmpleadoActivo(fila[COLUMNAS_EMPLEADOS.ACTIVO]);
      if (!activo) continue;
      
      const id = fila[COLUMNAS_EMPLEADOS.ID]?.toString() || '';
      const nombre = fila[COLUMNAS_EMPLEADOS.NOMBRE]?.toString() || '';
      const area = fila[COLUMNAS_EMPLEADOS.AREA]?.toString() || '';
      let fotoUrl = fila[COLUMNAS_EMPLEADOS.FOTO_URL]?.toString() || '';
      if (fotoUrl) fotoUrl = convertirUrlDrive(fotoUrl);
      
      // Filtrar registros del empleado
      const registrosEmpleado = registros.filter(r => r.id === id);
      
      // Buscar registro de hoy
      const registroHoy = registrosEmpleado.filter(r => r.fecha === hoyStr);
      const entradaHoy = registroHoy.find(r => r.tipo === 'ENTRADA');
      const salidaHoy = registroHoy.find(r => r.tipo === 'SALIDA');
      const soloAlmuerzoHoy = registroHoy.find(r => r.tipo === 'SOLO_ALMUERZO');
      
      let horaEntradaMs = null;
      let horaSalidaMs = null;
      let almuerzoHoy = null;
      
      if (entradaHoy) {
        almuerzoHoy = entradaHoy.almuerzo || "NO";
        if (entradaHoy.timestamp) {
          horaEntradaMs = new Date(entradaHoy.timestamp).getTime();
        } else if (entradaHoy.hora) {
          const [h, m, s] = entradaHoy.hora.split(':');
          const fechaBase = new Date();
          fechaBase.setHours(parseInt(h), parseInt(m), parseInt(s) || 0);
          horaEntradaMs = fechaBase.getTime();
        }
      } else if (soloAlmuerzoHoy) {
        almuerzoHoy = soloAlmuerzoHoy.almuerzo || "NO";
      }
      
      if (salidaHoy) {
        if (salidaHoy.timestamp) {
          horaSalidaMs = new Date(salidaHoy.timestamp).getTime();
        } else if (salidaHoy.hora) {
          const [h, m, s] = salidaHoy.hora.split(':');
          const fechaBase = new Date();
          fechaBase.setHours(parseInt(h), parseInt(m), parseInt(s) || 0);
          horaSalidaMs = fechaBase.getTime();
        }
      }
      
      empleados.push({
        id: id,
        nombre: nombre,
        area: area,
        foto_url: fotoUrl,
        activo: true,
        entradaHoy: !!entradaHoy,
        salidaHoy: !!salidaHoy,
        almuerzoHoy: almuerzoHoy,
        horaEntradaMs: horaEntradaMs,
        horaSalidaMs: horaSalidaMs,
        telefono: fila[COLUMNAS_EMPLEADOS.TELEFONO] || "",
        registros: registrosEmpleado
      });
    }
    // Calcular KPIs de Vacaciones Globales e Individuales
    let totalVacacionesAdjudicadas = 0;
    let totalVacacionesTomadas = 0;
    let totalVacacionesRestantes = 0;
    let vacacionesPorEmpleado = {};
    
    try {
      const sheetCalc = ss.getSheetByName("CALCULAR_vacaciones");
      if (sheetCalc) {
        const calcData = sheetCalc.getDataRange().getValues();
        for (let i = 1; i < calcData.length; i++) {
          const idColA = calcData[i][0] ? String(calcData[i][0]).trim() : '';
          const idColB = calcData[i][1] ? String(calcData[i][1]).trim() : '';
          const empId = idColA || idColB;
          
          if (!empId) continue;
          const empIdLower = empId.toLowerCase();
          if (empIdLower.includes('sumatoria') || empIdLower.includes('total') || empIdLower.includes('promedio') || empIdLower.includes('resumen')) {
            continue;
          }

          const adj = parseFloat(calcData[i][6]) || 0; // Columna G
          const tom = parseFloat(calcData[i][8]) || 0; // Columna I
          const res = parseFloat(calcData[i][9]) || 0; // Columna J
          
          totalVacacionesAdjudicadas += adj;
          totalVacacionesTomadas += tom;
          totalVacacionesRestantes += res;
          
          vacacionesPorEmpleado[empId] = {
              adjudicadas: adj,
              tomadas: tom,
              restantes: res
          };
        }
      }
    } catch(e) {
      console.error("Error al procesar vacaciones en supervisor:", e);
    }
    
    return {
      empleados: empleados,
      registros: registros,
      registrosEditados: Array.from(registrosEditadosHoy),
      kpiVacaciones: {
        adjudicadas: totalVacacionesAdjudicadas,
        tomadas: totalVacacionesTomadas,
        restantes: totalVacacionesRestantes
      },
      kpiVacacionesIndividual: vacacionesPorEmpleado
    };
    
  } catch (error) {
    console.error("Error en obtenerDatosSupervisor:", error);
    return { error: error.toString() };
  }
}
// =================== COORDINACIÓN DE PRODUCCIÓN ===================

function obtenerEmpleadosTaller() {
  try {
    const ss = SpreadsheetApp.getActive();
    const sheetEmp = ss.getSheetByName(HOJA_EMPLEADOS);
    const sheetReg = ss.getSheetByName(HOJA_REGISTROS);
    const empleados = sheetEmp.getDataRange().getValues();
    const registros = sheetReg.getDataRange().getValues();
    
    const timeZone = Session.getScriptTimeZone();
    const hoyStr = Utilities.formatDate(new Date(), timeZone, 'yyyy-MM-dd');
    
    // Mapa de autorizaciones de hoy: ID -> { autorizado: SI/NO, ubicacion: CAMPO/EMPRESA }
    const authMapa = new Map();
    for (let i = 1; i < registros.length; i++) {
        let fStr = "";
        if (registros[i][COLUMNAS.FECHA] instanceof Date) fStr = Utilities.formatDate(registros[i][COLUMNAS.FECHA], timeZone, 'yyyy-MM-dd');
        else fStr = registros[i][COLUMNAS.FECHA]?.toString() || "";
        
        if (fStr === hoyStr) {
            const id = registros[i][COLUMNAS.ID].toString().trim();
            authMapa.set(id, {
                autorizado: registros[i][COLUMNAS.HORAS_EXTRA] || "NO",
                ubicacion: registros[i][COLUMNAS.UBICACION] || "EMPRESA"
            });
        }
    }
    
    const taller = [];
    for (let i = 1; i < empleados.length; i++) {
        const area = empleados[i][COLUMNAS_EMPLEADOS.AREA]?.toString().trim().toUpperCase();
        const activo = esEmpleadoActivo(empleados[i][COLUMNAS_EMPLEADOS.ACTIVO]);
        
        if (activo && (area === "TALLER" || area === "PRODUCCION")) {
            const id = empleados[i][COLUMNAS_EMPLEADOS.ID]?.toString().trim();
            const infoAuth = authMapa.get(id) || { autorizado: "NO", ubicacion: "EMPRESA" };
            
            taller.push({
                id: id,
                nombre: empleados[i][COLUMNAS_EMPLEADOS.NOMBRE]?.toString().trim(),
                authExtras: infoAuth.autorizado,
                ubicacion: infoAuth.ubicacion
            });
        }
    }
    return { empleados: taller };
  } catch (error) {
    return { error: error.toString() };
  }
}

function actualizarAutorizacionExtras(empleadoId, autorizado, autorizaNombre) {
  // getDocumentLock: el coordinador actualiza filas de otros empleados
  const lock = LockService.getDocumentLock();
  try {
    lock.waitLock(15000);
    const ss = SpreadsheetApp.getActive();
    const sheet = ss.getSheetByName(HOJA_REGISTROS);
    if (!sheet) return { error: "Hoja REGISTROS no encontrada" };
    
    const timeZone = Session.getScriptTimeZone();
    const hoyStr = Utilities.formatDate(new Date(), timeZone, 'yyyy-MM-dd');
    const data = sheet.getDataRange().getValues();
    
    let filaEncontrada = -1;
    // Buscar de atrás hacia adelante para encontrar el registro más reciente de hoy
    for (let i = data.length - 1; i >= 1; i--) {
      const fechaFila = data[i][COLUMNAS.FECHA];
      let fStr = "";
      if (fechaFila instanceof Date) fStr = Utilities.formatDate(fechaFila, timeZone, 'yyyy-MM-dd');
      else fStr = fechaFila?.toString() || "";
      
      if (data[i][COLUMNAS.ID].toString().trim() === empleadoId.toString().trim() && fStr === hoyStr) {
        filaEncontrada = i + 1;
        break;
      }
    }
    
    if (filaEncontrada === -1) {
      return { error: "No se encontró registro para el empleado hoy. Debe marcar entrada primero." };
    }
    
    // Actualizar columnas M y N
    sheet.getRange(filaEncontrada, COLUMNAS.HORAS_EXTRA + 1).setValue(autorizado);
    sheet.getRange(filaEncontrada, COLUMNAS.AUTORIZA + 1).setValue(autorizaNombre || "SUPERVISOR");
    
    return { ok: true, mensaje: `Registro de hoy actualizado a ${autorizado}` };
  } catch (error) {
    return { error: error.toString() };
  } finally {
    lock.releaseLock();
  }
}

/**
 * Resetea todas las autorizaciones de horas extras a "NO".
 * Se recomienda configurar un activador de tiempo (trigger) para ejecutar esto a medianoche.
 */
function resetearAutorizacionesDiarias() {
  const sheet = SpreadsheetApp.getActive().getSheetByName(HOJA_EMPLEADOS);
  if (!sheet) return { error: "Hoja no encontrada" };
  
  const lastRow = sheet.getLastRow();
  if (lastRow < 2) return { ok: true, mensaje: "No hay empleados para resetear" };
  
  const colIndex = COLUMNAS_EMPLEADOS.AUTH_EXTRAS + 1;
  const values = new Array(lastRow - 1).fill(["NO"]);
  
  sheet.getRange(2, colIndex, lastRow - 1, 1).setValues(values);
  console.log("Autorizaciones de horas extras reseteadas a NO");
  return { ok: true, mensaje: "Reseteo completado" };
}

// =======================================================
// EXPORTADOR PARA MIGRACIÓN A FIREBASE
// =======================================================
function exportarBaseDatosParaFirebase() {
  const lock = LockService.getScriptLock();
  try {
    lock.waitLock(10000);
    const ss = SpreadsheetApp.getActive();
    
    // 1. Exportar Empleados
    const hojaEmpleados = ss.getSheetByName(HOJA_EMPLEADOS);
    const dataEmpleados = hojaEmpleados.getDataRange().getValues();
    const empleados = [];
    for (let i = 1; i < dataEmpleados.length; i++) {
      const fila = dataEmpleados[i];
      if (fila[COLUMNAS_EMPLEADOS.ID]) {
        empleados.push({
          id: fila[COLUMNAS_EMPLEADOS.ID].toString().trim(),
          nombre: fila[COLUMNAS_EMPLEADOS.NOMBRE] || "",
          area: fila[COLUMNAS_EMPLEADOS.AREA] || "",
          activo: fila[COLUMNAS_EMPLEADOS.ACTIVO] || "SI",
          foto_url: fila[COLUMNAS_EMPLEADOS.FOTO_URL] || "",
          id_dispositivo: fila[COLUMNAS_EMPLEADOS.ID_DISPOSITIVO] || "",
          pin: fila[COLUMNAS_EMPLEADOS.PIN] || "",
          deviceToken: fila[COLUMNAS_EMPLEADOS.DEVICE_TOKEN] || "",
          supervisor: fila[COLUMNAS_EMPLEADOS.SUPERVISOR] || "NO",
          cargo: fila[COLUMNAS_EMPLEADOS.CARGO] || "",
          telefono: fila[COLUMNAS_EMPLEADOS.TELEFONO] || "",
          fechaNacimiento: fila[COLUMNAS_EMPLEADOS.FECHA_NACIMIENTO] ? formatearFecha(new Date(fila[COLUMNAS_EMPLEADOS.FECHA_NACIMIENTO])) : "",
          baseLat: fila[COLUMNAS_EMPLEADOS.BASE_LAT] || null,
          baseLng: fila[COLUMNAS_EMPLEADOS.BASE_LNG] || null,
          authExtras: fila[COLUMNAS_EMPLEADOS.AUTH_EXTRAS] || "NO"
        });
      }
    }
    
    // 2. Exportar Registros (últimos 30 días para no saturar memoria)
    const hojaRegistros = ss.getSheetByName(HOJA_REGISTROS);
    const dataRegistros = hojaRegistros.getDataRange().getValues();
    const registros = [];
    
    // Solo leemos de abajo hacia arriba para coger los más recientes
    const timeZone = Session.getScriptTimeZone();
    const limite = Math.max(1, dataRegistros.length - 2000); // Max 2000 registros
    for (let i = dataRegistros.length - 1; i >= limite; i--) {
      const fila = dataRegistros[i];
      if (fila[COLUMNAS.ID]) {
        let fechaParse = new Date(fila[COLUMNAS.TIMESTAMP]);
        if (isNaN(fechaParse.getTime())) fechaParse = new Date();
        
        // Formatear fecha y hora explícitamente en la zona horaria local para evitar desfases UTC
        let fechaFila = fila[COLUMNAS.FECHA];
        let fechaStr = "";
        if (fechaFila instanceof Date) fechaStr = Utilities.formatDate(fechaFila, timeZone, "yyyy-MM-dd");
        else fechaStr = fechaFila ? fechaFila.toString() : "";

        let horaStr = formatearHoraCell(fila[COLUMNAS.HORA]);

        registros.push({
          fecha: fechaStr,
          empleadoId: fila[COLUMNAS.ID].toString().trim(),
          tipo: fila[COLUMNAS.TIPO] || "",
          almuerzo: fila[COLUMNAS.ALMUERZO] || "",
          hora: horaStr,
          lat: parseFloat(fila[COLUMNAS.LAT]) || null,
          lng: parseFloat(fila[COLUMNAS.LNG]) || null,
          dispositivo: fila[COLUMNAS.DISPOSITIVO] || "",
          timestamp: fechaParse.toISOString(),
          modo: fila[COLUMNAS.MODO] || "OFICINA",
          horasExtra: fila[COLUMNAS.HORAS_EXTRA] || "NO",
          autoriza: fila[COLUMNAS.AUTORIZA] || "",
          razon_salida_temprana: fila[COLUMNAS.RAZON_SALIDA_TEMPRANA] || "",
          quien_justifica: fila[COLUMNAS.QUIEN_JUSTIFICA] || "",
          razon_entrada_tardia: fila[COLUMNAS.RAZON_ENTRADA_TARDIA] || "",
          quien_justifica_entrada: fila[COLUMNAS.QUIEN_JUSTIFICA_ENTRADA] || "",
          tipo_salida: fila[COLUMNAS.TIPO_SALIDA] || "",
          razon_permiso: fila[COLUMNAS.RAZON_PERMISO] || "",
          permiso_personal_mins: Number(fila[COLUMNAS.PERMISO_PERSONAL_MINS]) || 0,
          permiso_medico_mins: Number(fila[COLUMNAS.PERMISO_MEDICO_MINS]) || 0,
          tiempo_justificado_mins: Number(fila[COLUMNAS.TIEMPO_JUSTIFICADO_MINS]) || 0
        });
      }
    }
    
    // 3. Dispositivos Activos
    const hojaDispositivos = ss.getSheetByName(HOJA_DISPOSITIVOS);
    const dataDisp = hojaDispositivos ? hojaDispositivos.getDataRange().getValues() : [];
    const dispositivos = [];
    for (let i = 1; i < dataDisp.length; i++) {
      if (dataDisp[i][0]) {
        dispositivos.push({
          id_dispositivo: dataDisp[i][0].toString(),
          id_empleado: dataDisp[i][1] ? dataDisp[i][1].toString() : "",
          activo: true
        });
      }
    }
    
    // 4. Configuración
    const hojaConfig = ss.getSheetByName(HOJA_CONFIGURACION);
    const configData = hojaConfig ? hojaConfig.getRange(1, 1).getValue() : "";

    return { 
      ok: true, 
      empleados: empleados,
      registros: registros,
      dispositivos: dispositivos,
      configuracion: configData
    };
    
  } catch (e) {
    return { error: "Error exportando datos: " + e.toString() };
  } finally {
    lock.releaseLock();
  }
}

function parsearTimestampGAS(tsString) {
  if (!tsString) return null;
  tsString = String(tsString).trim();
  const regexDMY = /^(\d{1,2})[/-](\d{1,2})[/-](\d{4})[,\s]+(\d{1,2}):(\d{1,2})(?::(\d{1,2}))?/;
  const regexYMD = /^(\d{4})[/-](\d{1,2})[/-](\d{1,2})[,\s]+(\d{1,2}):(\d{1,2})(?::(\d{1,2}))?/;

  var year, month, day, hour, minute, second;
  var match = tsString.match(regexDMY);
  if (match) {
    day = String(match[1]).padStart(2, '0');
    month = String(match[2]).padStart(2, '0');
    year = match[3];
    hour = String(match[4]).padStart(2, '0');
    minute = String(match[5]).padStart(2, '0');
    second = String(match[6] || '00').padStart(2, '0');
  } else {
    match = tsString.match(regexYMD);
    if (match) {
      year = match[1];
      month = String(match[2]).padStart(2, '0');
      day = String(match[3]).padStart(2, '0');
      hour = String(match[4]).padStart(2, '0');
      minute = String(match[5]).padStart(2, '0');
      second = String(match[6] || '00').padStart(2, '0');
    } else {
      var d = new Date(tsString);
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
    fecha: year + "-" + month + "-" + day,
    hora: hour + ":" + minute + ":" + second,
    timestampFormatted: day + "/" + month + "/" + year + " " + hour + ":" + minute + ":" + second
  };
}

// ================================================================
// GUARDAR PERMISO SUPERVISOR — actualiza permiso_personal_mins o
// permiso_medico_mins en la fila ENTRADA del empleado en esa fecha
// ================================================================
function guardarPermisoSupervisor(params) {
  try {
    const empleadoId = String(params.empleadoId || '').trim();
    const fecha      = String(params.fecha || '').trim();        // YYYY-MM-DD
    const tipo       = String(params.tipo  || '').trim();        // 'personal' | 'medico'
    const mins       = parseInt(params.mins, 10);

    if (!empleadoId || !fecha || !tipo || isNaN(mins) || mins < 0) {
      return { ok: false, error: 'Parámetros inválidos.' };
    }

    const colDestino = tipo === 'personal'
      ? COLUMNAS.PERMISO_PERSONAL_MINS
      : (tipo === 'medico'
        ? COLUMNAS.PERMISO_MEDICO_MINS
        : COLUMNAS.TIEMPO_JUSTIFICADO_MINS);

    const sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('REGISTROS');
    if (!sheet) return { ok: false, error: 'Hoja REGISTROS no encontrada.' };

    const data = sheet.getDataRange().getValues();
    const tz   = Session.getScriptTimeZone();
    let filaIndex = -1;
    let fallbackIndex = -1;

    var normFechaPerm = function(val) {
      if (!val) return '';
      if (val instanceof Date) return Utilities.formatDate(val, tz, 'yyyy-MM-dd');
      var s = String(val).trim();
      var mYMD = s.match(/^(\d{4})[/-](\d{1,2})[/-](\d{1,2})/);
      if (mYMD) return mYMD[1] + '-' + String(mYMD[2]).padStart(2, '0') + '-' + String(mYMD[3]).padStart(2, '0');
      var mDMY = s.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})/);
      if (mDMY) return mDMY[3] + '-' + String(mDMY[2]).padStart(2, '0') + '-' + String(mDMY[1]).padStart(2, '0');
      return s.substring(0, 10);
    };
    var targetFechaNorm = normFechaPerm(fecha);

    for (let i = data.length - 1; i >= 1; i--) {
      const rEmpId = String(data[i][COLUMNAS.ID] || '').trim();
      const rTipo  = String(data[i][COLUMNAS.TIPO] || '').trim().toUpperCase();
      const fStr = normFechaPerm(data[i][COLUMNAS.FECHA]) || normFechaPerm(data[i][COLUMNAS.TIMESTAMP]);
      
      if (rEmpId === empleadoId && fStr === targetFechaNorm) {
        if (rTipo === 'ENTRADA') {
          filaIndex = i + 1; // 1-indexed
          break;
        } else if (fallbackIndex === -1) {
          fallbackIndex = i + 1;
        }
      }
    }
    if (filaIndex === -1) filaIndex = fallbackIndex;

    if (filaIndex === -1) {
      return { ok: false, error: `No se encontró registro para empleado ${empleadoId} en ${fecha}.` };
    }

    let colFinal = colDestino;
    if (data.length > 0) {
      const headers = data[0].map(h => String(h || '').trim().toUpperCase());
      const targetHeader = (tipo === 'personal') ? 'PERMISO_PERSONAL_MINS' : (tipo === 'medico' ? 'PERMISO_MEDICO_MINS' : 'TIEMPO_JUSTIFICADO_MINS');
      const foundIdx = headers.indexOf(targetHeader);
      if (foundIdx !== -1) {
        colFinal = foundIdx;
      } else {
        sheet.getRange(1, colDestino + 1).setValue(targetHeader);
      }
    }

    // Columnas en Sheets son 1-indexed
    sheet.getRange(filaIndex, colFinal + 1).setValue(mins);

    if (params.comentario !== undefined) {
      const comentario = String(params.comentario || '').trim();
      sheet.getRange(filaIndex, COLUMNAS.RAZON_PERMISO + 1).setValue(comentario);
    }

    return { ok: true, msg: `Permiso ${tipo} de ${mins} min guardado en fila ${filaIndex}.` };
  } catch (e) {
    return { ok: false, error: e.toString() };
  }
}

function archivarMenuConsumido(params) {
  try {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    let sheet = ss.getSheetByName("HISTORIAL_MENU");
    if (!sheet) {
      sheet = ss.insertSheet("HISTORIAL_MENU");
      sheet.appendRow(["FECHA", "DIA", "SOPA", "PLATO_FUERTE", "BEBIDA"]);
      sheet.getRange(1, 1, 1, 5).setFontWeight("bold").setBackground("#10b981").setFontColor("#ffffff");
    }
    
    let registros = [];
    if (params.registros) {
      registros = typeof params.registros === 'string' ? JSON.parse(params.registros) : params.registros;
    }
    
    if (registros && registros.length > 0) {
      const filas = registros.map(function(r) {
        return [
          r.fecha || '',
          r.dia || '',
          r.sopa || '',
          r.plato || '',
          r.jugo || ''
        ];
      });
      sheet.getRange(sheet.getLastRow() + 1, 1, filas.length, 5).setValues(filas);
      
      // Auto ajustar
      for (let col = 1; col <= 5; col++) {
        sheet.autoResizeColumn(col);
      }
    }
    return { ok: true };
  } catch(e) {
    return { error: e.toString() };
  }
}

function obtenerHistorialMenuSugerencias() {
  try {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const sheet = ss.getSheetByName("HISTORIAL_MENU");
    if (!sheet) {
      return { ok: true, sopas: [], platos: [], jugos: [] };
    }
    const data = sheet.getDataRange().getValues();
    if (data.length <= 1) {
      return { ok: true, sopas: [], platos: [], jugos: [] };
    }
    
    const sopas = new Set();
    const platos = new Set();
    const jugos = new Set();
    
    for (let i = 1; i < data.length; i++) {
      const row = data[i];
      if (row[2]) sopas.add(String(row[2]).trim());
      if (row[3]) platos.add(String(row[3]).trim());
      if (row[4]) jugos.add(String(row[4]).trim());
    }
    
    return {
      ok: true,
      sopas: Array.from(sopas),
      platos: Array.from(platos),
      jugos: Array.from(jugos)
    };
  } catch(e) {
    return { error: e.toString() };
  }
}

function obtenerVacacionesEmpleado(params) {
  try {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const empIdReq = params.empleadoId ? String(params.empleadoId).trim() : null;
    const cedulaReq = params.cedula ? String(params.cedula).trim() : null;
    const nombreReq = params.nombre ? String(params.nombre).trim().toUpperCase() : null;

    let tomadoVal = null;
    let restanteVal = null;

    // Cargar de la hoja CALCULAR_vacaciones
    let totalAdjudicadas = 0;
    let totalTomadas = 0;
    let totalRestantes = 0;
    let vacacionesPorEmpleado = {};

    try {
      const calcSheet = ss.getSheetByName("CALCULAR_vacaciones");
      if (calcSheet) {
        const calcData = calcSheet.getDataRange().getValues();
        for (var i = 1; i < calcData.length; i++) {
          var row = calcData[i];
          var idColA = row[0] ? String(row[0]).trim() : '';
          var idColB = row[1] ? String(row[1]).trim() : '';
          var empIdRow = idColA || idColB;

          if (!empIdRow) continue;
          var empIdLower = empIdRow.toLowerCase();
          if (empIdLower.includes('sumatoria') || empIdLower.includes('total') || empIdLower.includes('promedio') || empIdLower.includes('resumen')) {
            continue;
          }

          // Columnas: F restantes del año anterior (A), G días del año (B), H total A+B, I tomadas, J restantes.
          // "Adjudicadas" es el total H (A+B): así adjudicadas − tomadas = restantes.
          var anterior = parseFloat(row[5]) || 0;
          var delAnio = parseFloat(row[6]) || 0;
          var adj = (row[7] !== '' && row[7] !== null && !isNaN(parseFloat(row[7]))) ? parseFloat(row[7]) : anterior + delAnio;
          var tom = parseFloat(row[8]) || 0;
          var res = parseFloat(row[9]) || 0;

          // D fecha de ingreso, E años de servicio: el panel excluye de la auditoría a quien tiene menos de 1 año
          var ingreso = row[3];
          var fechaIngreso = '';
          if (ingreso instanceof Date && !isNaN(ingreso.getTime())) {
            fechaIngreso = Utilities.formatDate(ingreso, Session.getScriptTimeZone(), 'yyyy-MM-dd');
          } else if (ingreso) {
            var mIng = String(ingreso).trim().match(/^(\d{1,2})[\/-](\d{1,2})[\/-](\d{4})$/);
            if (mIng) fechaIngreso = mIng[3] + '-' + ('0' + mIng[2]).slice(-2) + '-' + ('0' + mIng[1]).slice(-2);
          }
          var aniosServicio = (row[4] !== '' && row[4] !== null && !isNaN(parseFloat(row[4]))) ? parseFloat(row[4]) : null;
          var infoVac = { adjudicadas: adj, tomadas: tom, restantes: res, anioAnterior: anterior, delAnio: delAnio, fechaIngreso: fechaIngreso, aniosServicio: aniosServicio };
          if (idColA) vacacionesPorEmpleado[idColA] = infoVac;
          if (idColB) vacacionesPorEmpleado[idColB] = infoVac;

          totalAdjudicadas += adj;
          totalTomadas += tom;
          totalRestantes += res;

          var matchEmp = (empIdReq && (idColA === empIdReq || idColB === empIdReq)) ||
                         (cedulaReq && (idColA === cedulaReq || idColB === cedulaReq || idColA.replace(/^0+/, '') === cedulaReq.replace(/^0+/, ''))) ||
                         (nombreReq && (idColA.toUpperCase() === nombreReq || idColB.toUpperCase() === nombreReq || idColB.toUpperCase().includes(nombreReq)));

          if (matchEmp && tomadoVal === null) {
            tomadoVal = (row[8] !== undefined && row[8] !== '') ? row[8] : tom;
            restanteVal = (row[9] !== undefined && row[9] !== '') ? row[9] : res;
          }
        }
      }
    } catch(err) {
      console.error("Error al leer CALCULAR_vacaciones:", err);
    }

    const sheet = ss.getSheetByName("VACACIONES");
    if (!sheet) {
      return { ok: true, vacaciones: [], vacacionesTomadasHoy: tomadoVal, vacacionesRestantesHoy: restanteVal, kpiVacacionesIndividual: vacacionesPorEmpleado };
    }
    const dataRange = sheet.getDataRange().getValues();
    if (dataRange.length <= 1) {
      return { ok: true, vacaciones: [], vacacionesTomadasHoy: tomadoVal, vacacionesRestantesHoy: restanteVal, kpiVacacionesIndividual: vacacionesPorEmpleado };
    }
    
    const vacaciones = [];
    const tz = Session.getScriptTimeZone();
    
    for (var i = 1; i < dataRange.length; i++) {
      var r = dataRange[i];
      var rEmpId = r[1] ? String(r[1]).trim() : '';
      var rCed = r[0] ? String(r[0]).trim() : '';
      var matchVac = (!empIdReq) || (rEmpId === empIdReq) || (cedulaReq && (rCed === cedulaReq || rEmpId === cedulaReq));
      if (!matchVac) continue;
      
      // Formatear la fecha para evitar objetos Date en el JSON de respuesta
      var fechaVal = r[0];
      var fechaStr = '';
      if (fechaVal instanceof Date) {
        fechaStr = Utilities.formatDate(fechaVal, tz, 'yyyy-MM-dd');
      } else if (fechaVal) {
        fechaStr = String(fechaVal).trim();
      }
      
      vacaciones.push({
        fecha: fechaStr,
        empleadoId: rEmpId,
        tipo: r[3] ? String(r[3]) : '',
        timestamp: r[9] ? String(r[9]) : ''
      });
    }
    
    return { 
      ok: true, 
      vacaciones: vacaciones, 
      vacacionesTomadasHoy: tomadoVal, 
      vacacionesRestantesHoy: restanteVal,
      kpiVacaciones: {
        adjudicadas: totalAdjudicadas,
        tomadas: totalTomadas,
        restantes: totalRestantes
      },
      kpiVacacionesIndividual: vacacionesPorEmpleado
    };
} catch(e) {
    return { error: e.toString() };
  }
}

function guardarModalidadSupervisor(params) {
  try {
    const empleadoId = String(params.empleadoId || '').trim();
    const fecha      = String(params.fecha || '').trim();        // YYYY-MM-DD
    const modalidad  = String(params.modalidad || params.modo || '').trim().toUpperCase(); // 'EMPRESA' | 'CAMPO' | 'MIXTO'

    if (!empleadoId || !fecha || !modalidad) {
      return { ok: false, error: 'Parámetros inválidos.' };
    }

    const sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('REGISTROS');
    if (!sheet) return { ok: false, error: 'Hoja REGISTROS no encontrada.' };

    const data = sheet.getDataRange().getValues();
    const tz   = Session.getScriptTimeZone();
    let count = 0;

    var normFechaMod = function(val) {
      if (!val) return '';
      if (val instanceof Date) return Utilities.formatDate(val, tz, 'yyyy-MM-dd');
      var s = String(val).trim();
      var mYMD = s.match(/^(\d{4})[/-](\d{1,2})[/-](\d{1,2})/);
      if (mYMD) return mYMD[1] + '-' + String(mYMD[2]).padStart(2, '0') + '-' + String(mYMD[3]).padStart(2, '0');
      var mDMY = s.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})/);
      if (mDMY) return mDMY[3] + '-' + String(mDMY[2]).padStart(2, '0') + '-' + String(mDMY[1]).padStart(2, '0');
      return s.substring(0, 10);
    };
    var targetFechaNorm = normFechaMod(fecha);

    for (let i = data.length - 1; i >= 1; i--) {
      const rEmpId = String(data[i][COLUMNAS.ID] || '').trim();
      const fStr = normFechaMod(data[i][COLUMNAS.FECHA]) || normFechaMod(data[i][COLUMNAS.TIMESTAMP]);
      
      if (rEmpId === empleadoId && fStr === targetFechaNorm) {
        // Columna L (MODO: 11) - en Sheets es 1-indexed (col L es col 12)
        sheet.getRange(i + 1, COLUMNAS.MODO + 1).setValue(modalidad);
        count++;
      }
    }

    return { ok: true, msg: `Modalidad ${modalidad} guardada en ${count} registros.` };
  } catch (e) {
    return { ok: false, error: e.toString() };
  }
}

function obtenerPreguntasCultura() {
  try {
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var sheet = ss.getSheetByName("CULTURA_PREGUNTAS");
    if (!sheet) {
      return { ok: true, preguntas: [] };
    }
    var dataRange = sheet.getDataRange().getValues();
    if (dataRange.length <= 1) {
      return { ok: true, preguntas: [] };
    }
    var preguntas = [];
    for (var i = 1; i < dataRange.length; i++) {
      var r = dataRange[i];
      var id = r[0] ? String(r[0]).trim() : '';
      if (!id) continue;
      var opciones = [];
      try {
        opciones = r[6] ? JSON.parse(String(r[6])) : [];
      } catch(e) {}
      preguntas.push({
        id: id,
        tipo: r[1] ? String(r[1]).trim() : 'PROPOSITO',
        pilar: r[2] ? String(r[2]).trim() : 'Propósito',
        iconoPilar: r[3] ? String(r[3]).trim() : '🎯',
        clasePilar: 'quiz-pillar-' + (r[1] ? String(r[1]).toLowerCase() : 'proposito'),
        pregunta: r[4] ? String(r[4]).trim() : '',
        pista: r[5] ? String(r[5]).trim() : '',
        opciones: opciones,
        activo: r[7] !== false && String(r[7]).toUpperCase() !== 'NO'
      });
    }
    return { ok: true, preguntas: preguntas };
  } catch(e) {
    return { error: e.toString() };
  }
}

function guardarPreguntasCultura(params) {
  try {
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var sheet = ss.getSheetByName("CULTURA_PREGUNTAS");
    if (!sheet) {
      sheet = ss.insertSheet("CULTURA_PREGUNTAS");
      sheet.getRange(1, 1, 1, 9).setValues([["ID", "TIPO", "PILAR", "ICONO", "PREGUNTA", "PISTA", "OPCIONES_JSON", "ACTIVO", "FECHA_ACTUALIZACION"]]);
      sheet.getRange(1, 1, 1, 9).setFontWeight("bold").setBackground("#fee2e2");
    }
    
    var raw = params.preguntas;
    var preguntas = typeof raw === 'string' ? JSON.parse(raw) : raw;
    if (!Array.isArray(preguntas)) {
      return { error: "El formato de preguntas debe ser un arreglo" };
    }
    
    // Limpiar contenido previo a partir de la fila 2
    var lastRow = sheet.getLastRow();
    if (lastRow > 1) {
      sheet.getRange(2, 1, lastRow - 1, sheet.getLastColumn()).clearContent();
    }
    
    if (preguntas.length > 0) {
      var rows = [];
      var nowStr = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), "yyyy-MM-dd HH:mm:ss");
      for (var i = 0; i < preguntas.length; i++) {
        var p = preguntas[i];
        rows.push([
          p.id || ('cultura_' + (i + 1)),
          p.tipo || 'PROPOSITO',
          p.pilar || 'Propósito',
          p.iconoPilar || '🎯',
          p.pregunta || '',
          p.pista || '',
          JSON.stringify(p.opciones || []),
          p.activo !== false ? 'SI' : 'NO',
          nowStr
        ]);
      }
      sheet.getRange(2, 1, rows.length, 9).setValues(rows);
    }
    return { ok: true, total: preguntas.length, mensaje: "Preguntas guardadas en Google Sheets exitosamente" };
  } catch(e) {
    return { error: e.toString() };
  }
}

function obtenerConfiguracionWhatsApp() {
  try {
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var sheet = ss.getSheetByName("CONFIGURACION");
    if (!sheet) return { ok: true, config: null };
    var data = sheet.getDataRange().getValues();
    for (var i = 0; i < data.length; i++) {
      if (String(data[i][0]).trim() === "CONFIG_WHATSAPP") {
        var raw = data[i][1];
        var config = typeof raw === 'string' ? JSON.parse(raw) : raw;
        return { ok: true, config: config };
      }
    }
    return { ok: true, config: null };
  } catch(e) {
    return { error: e.toString() };
  }
}

function guardarConfiguracionWhatsApp(params) {
  try {
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var sheet = ss.getSheetByName("CONFIGURACION");
    if (!sheet) {
      sheet = ss.insertSheet("CONFIGURACION");
      sheet.getRange(1, 1, 1, 2).setValues([["CLAVE", "VALOR"]]);
      sheet.getRange(1, 1, 1, 2).setFontWeight("bold");
    }
    var raw = params.config;
    var configStr = typeof raw === 'string' ? raw : JSON.stringify(raw);
    var data = sheet.getDataRange().getValues();
    var filaEncontrada = -1;
    for (var i = 1; i < data.length; i++) {
      if (String(data[i][0]).trim() === "CONFIG_WHATSAPP") {
        filaEncontrada = i + 1;
        break;
      }
    }
    if (filaEncontrada !== -1) {
      sheet.getRange(filaEncontrada, 2).setValue(configStr);
    } else {
      sheet.appendRow(["CONFIG_WHATSAPP", configStr]);
    }
    return { ok: true, mensaje: "Configuración de WhatsApp guardada en Google Sheets" };
  } catch(e) {
    return { error: e.toString() };
  }
}

/**
 * Retorna los descargos de ley oficiales para el tratamiento y custodia de datos personales (LOPDP Ecuador).
 */
function obtenerDescargoLegalDatosPersonales() {
  return {
    ok: true,
    empresa: "TCONTROL S.A.",
    normativa: "Ley Orgánica de Protección de Datos Personales (LOPDP) - Registro Oficial Suplemento 459 (República del Ecuador)",
    version: "2026.1",
    fechaActualizacion: "2026-09-08",
    responsable: {
      razonSocial: "TCONTROL S.A.",
      domicilio: "Quito, República del Ecuador",
      finalidad: "Control biométrico de asistencia, verificación de jornada laboral, gestión de horas suplementarias/extraordinarias y cumplimiento de obligaciones patronales y previsionales."
    },
    descargos: {
      laboral: "Los datos personales recabados son tratados lícitamente bajo los numerales 2 y 8 del Art. 7 de la LOPDP para la ejecución de la relación contractual laboral y normativas del Código del Trabajo.",
      biometriaYGPS: "Conforme al Art. 25 de la LOPDP, la fotografía facial (selfie) y las coordenadas GPS se procesan únicamente en el segundo exacto de la marcación presencial para verificar identidad y asistencia dentro del perímetro permitido. El sistema no efectúa rastreo continuo de ubicación.",
      archivoDesvinculados: "Los registros del personal desvinculado se trasladan al archivo pasivo de DESVINCULADOS amparados en el Art. 21 de la LOPDP para respaldar auditorías patronales (IESS), tributarias (SRI) y laborales por los plazos de prescripción legal.",
      derechosARCO: "El colaborador puede ejercer sus derechos de Acceso, Rectificación, Actualización, Eliminación y Oposición contemplados en la LOPDP ante el área de Talento Humano de TCONTROL S.A."
    }
  };
}

/**
 * Exporta ALMUERZOS_EXTRA o DESVINCULADOS completas para la base histórica (sync-historico).
 * Las fechas van como texto ISO (yyyy-MM-dd o yyyy-MM-dd HH:mm:ss). En DESVINCULADOS, las filas que
 * vinieron de EMPLEADOS nunca incluyen PIN ni token de dispositivo (columnas G y H de esa hoja).
 */
function exportarHojaHistorico_(params) {
  var permitidas = [HOJA_ALMUERZOS_EXTRA, HOJA_DESVINCULADOS];
  var nombre = String(params.hoja || '').toUpperCase();
  if (permitidas.indexOf(nombre) === -1) return { ok: false, error: 'Hoja no permitida' };
  var hoja = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(nombre);
  if (!hoja) return { ok: true, hoja: nombre, encabezados: [], filas: [] };
  var datos = hoja.getDataRange().getValues();
  var tz = Session.getScriptTimeZone() || 'America/Guayaquil';
  var texto = function (v) {
    if (v instanceof Date && !isNaN(v.getTime())) {
      var conHora = v.getHours() || v.getMinutes() || v.getSeconds();
      return Utilities.formatDate(v, tz, conHora ? 'yyyy-MM-dd HH:mm:ss' : 'yyyy-MM-dd');
    }
    return v === null || v === undefined ? '' : v;
  };
  var encabezados = (datos[0] || []).map(function (h) { return String(h || '').trim(); });
  var iOrigen = encabezados.indexOf('HOJA_ORIGEN');
  var iJson = encabezados.indexOf('DATOS_JSON');
  var iColG = encabezados.indexOf('COL_G');
  var iColH = encabezados.indexOf('COL_H');
  var filas = [];
  for (var i = 1; i < datos.length; i++) {
    var fila = datos[i].map(texto);
    if (!fila.some(function (c) { return c !== ''; })) continue;
    if (nombre === HOJA_DESVINCULADOS && iOrigen !== -1 && String(fila[iOrigen]).toUpperCase() === HOJA_EMPLEADOS) {
      if (iColG !== -1) fila[iColG] = '';
      if (iColH !== -1) fila[iColH] = '';
      if (iJson !== -1 && fila[iJson]) {
        try {
          var arr = JSON.parse(fila[iJson]);
          if (Array.isArray(arr)) {
            arr[COLUMNAS_EMPLEADOS.PIN] = '';
            arr[COLUMNAS_EMPLEADOS.DEVICE_TOKEN] = '';
            fila[iJson] = JSON.stringify(arr);
          }
        } catch (e) { fila[iJson] = ''; }
      }
    }
    filas.push({ n: i + 1, v: fila });
  }
  return { ok: true, hoja: nombre, encabezados: encabezados, filas: filas };
}
