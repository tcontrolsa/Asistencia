/**
 * TCONTROL · Seguridad, etapa 1: sesión de Firebase emitida por el servidor
 *
 * La app y el panel siguen entrando como siempre (ID + contraseña). Además, con la misma contraseña ya
 * cifrada (SHA-256 del teléfono), piden aquí un permiso de Firebase (custom token) con el ID y el rol de la
 * persona y abren sesión en Firebase Auth. En esta etapa las reglas de Firestore NO cambian: si este paso
 * falla, la app funciona igual. Sirve para que, cuando todos tengan sesión, se puedan cerrar las reglas.
 *
 * Acciones (solo POST, por doPost en api_completa.gs): sesionFirebase { empleadoId, pin } y
 * sesionFirebaseGuardia { clave } (terminal del guardia, rol 'guardia').
 * sesionFirebase { empleadoId, pin }
 *   pin = SHA-256 de la contraseña (lo que la app ya calcula) o la contraseña en claro (respaldo).
 *   → { ok, customToken, rol } o { ok:false, error }
 * Intentos fallidos: 5 por ID y luego 15 min de espera. Cada emisión queda en la hoja ACCESOS.
 *
 * Usa: leerEmpleadoFirestore_ y sha256Hex_ (evaluacion_desempeno.gs), firmarTokenFirebase_ y
 * registrarAcceso_ (acceso_seguro.gs). Requiere en Propiedades del script FIREBASE_SA_EMAIL y FIREBASE_SA_KEY.
 *
 * Prueba desde el editor (▶): probarSesionFirebase()  (firma un permiso de prueba y lo canjea; no toca datos)
 * Avance (▶): resumenSesionesFirebase()  (cuántas personas ya abrieron sesión, según ACCESOS)
 */

var SESION_FB_MAX_INTENTOS = 5;
var SESION_FB_BLOQUEO_SEG = 15 * 60;
var SESION_FB_MASTER = '1058';

function emitirSesionFirebase(p) {
  var id = String(p.empleadoId || '').trim();
  var clave = String(p.pin || '').trim();
  if (!id || !clave) return { ok: false, error: 'Ingresa tu ID y tu contraseña.' };

  var cache = CacheService.getScriptCache();
  var claveIntentos = 'sfb_int_' + id;
  var intentos = parseInt(cache.get(claveIntentos) || '0', 10);
  if (intentos >= SESION_FB_MAX_INTENTOS) return { ok: false, error: 'Demasiados intentos. Espera 15 minutos.' };

  // credComprobar_ (credenciales.gs): Firestore o la hoja privada según la fase
  var comp = typeof credComprobar_ === 'function' ? credComprobar_(id, clave) : null;
  var emp = comp ? comp.emp : leerEmpleadoFirestore_(id);
  if (!emp) return { ok: false, error: 'Colaborador no encontrado.' };
  if (String(emp.activo || 'SI').toUpperCase() === 'NO' || emp.activo === false) return { ok: false, error: 'Colaborador inactivo.' };
  if (comp && comp.estado === 'sin') return { ok: false, sinPin: true, error: 'Tu cuenta aún no tiene contraseña.' };
  var guardado = String(emp.pin || '').trim();
  var correcta = comp ? comp.estado === 'ok' : !!guardado && (guardado === clave || guardado === sha256Hex_(clave));
  if (!correcta) {
    cache.put(claveIntentos, String(intentos + 1), SESION_FB_BLOQUEO_SEG);
    if (typeof registrarAcceso_ === 'function') registrarAcceso_(id, 'sesionFirebase', 'rechazado', 'contraseña incorrecta (' + (intentos + 1) + ')');
    return { ok: false, error: 'Contraseña incorrecta.' };
  }
  cache.remove(claveIntentos);

  var rol = rolSesionFirebase_(id, emp);
  var claims = { empleadoId: id, rol: rol, externo: String(emp.tipo_personal || '').toUpperCase() === 'EXTERNO' };
  var token = firmarTokenFirebase_(id, claims);
  if (typeof registrarAcceso_ === 'function') registrarAcceso_(id, 'sesionFirebase', 'ok', rol);
  return { ok: true, customToken: token, rol: rol };
}

// Terminal del guardia (guardia.html): no es una persona; entra con la clave del terminal. Rol 'guardia', uid fijo.
// La clave sale de la propiedad CLAVE_TERMINAL_GUARDIA; mientras no se configure, se acepta la clave actual
// (CLAVE_GUARDIA de api_completa.gs), que está en el código público: cambiarla antes de cerrar las reglas.
function emitirSesionFirebaseGuardia(p) {
  var clave = String(p.clave || '').trim();
  if (!clave) return { ok: false, error: 'Ingresa la clave del terminal.' };
  var cache = CacheService.getScriptCache();
  var intentos = parseInt(cache.get('sfb_guardia_int') || '0', 10);
  if (intentos >= SESION_FB_MAX_INTENTOS * 4) return { ok: false, error: 'Demasiados intentos. Espera 15 minutos.' };
  var propia = PropertiesService.getScriptProperties().getProperty('CLAVE_TERMINAL_GUARDIA');
  var valida = claveTerminalGuardia_();
  if (!valida || clave !== valida) {
    cache.put('sfb_guardia_int', String(intentos + 1), SESION_FB_BLOQUEO_SEG);
    if (typeof registrarAcceso_ === 'function') registrarAcceso_('TERMINAL', 'sesionFirebaseGuardia', 'rechazado', 'clave incorrecta');
    return { ok: false, error: 'Clave incorrecta.' };
  }
  cache.remove('sfb_guardia_int');
  var token = firmarTokenFirebase_('terminal_guardia', { empleadoId: '', rol: 'guardia', externo: false });
  if (typeof registrarAcceso_ === 'function') registrarAcceso_('TERMINAL', 'sesionFirebaseGuardia', 'ok', propia ? 'clave propia' : 'clave antigua');
  return { ok: true, customToken: token, rol: 'guardia', clavePropia: !!propia };
}

// Clave vigente del terminal: la propiedad CLAVE_TERMINAL_GUARDIA; sin ella, la antigua (pública) de api_completa.gs
function claveTerminalGuardia_() {
  var propia = PropertiesService.getScriptProperties().getProperty('CLAVE_TERMINAL_GUARDIA');
  return String(propia || (typeof CLAVE_GUARDIA !== 'undefined' ? CLAVE_GUARDIA : '')).trim();  // al ingresar se recorta: aquí igual
}

// master (1058) · admin (Supervisor Admin) · supervisor · colaborador
function rolSesionFirebase_(id, emp) {
  if (id === SESION_FB_MASTER) return 'master';
  var sup = String(emp.supervisor || emp.rol || '').trim().toUpperCase();
  if (sup.indexOf('ADMIN') !== -1) return 'admin';
  if (sup === 'SI' || sup === 'SUPERVISOR') return 'supervisor';
  return 'colaborador';
}

// ---------------------------------------------------------------- editor (▶)
function probarSesionFirebase() {
  var token = firmarTokenFirebase_('prueba_sesion', { empleadoId: 'prueba_sesion', rol: 'colaborador', externo: false });
  var res = UrlFetchApp.fetch('https://identitytoolkit.googleapis.com/v1/accounts:signInWithCustomToken?key=' + FIREBASE_WEB_API_KEY, {
    method: 'post', contentType: 'application/json', muteHttpExceptions: true,
    payload: JSON.stringify({ token: token, returnSecureToken: true })
  });
  Logger.log('Firebase acepta el permiso firmado: ' + (res.getResponseCode() === 200 ? 'SÍ' : 'NO → ' + res.getContentText().slice(0, 300)));
}

/** Ejecutar una vez (▶): define la clave NUEVA del terminal del guardia. Escríbela abajo, ejecuta y bórrala de aquí.
 *  Desde ese momento la clave antigua (TCONTROL2026, visible en el código público) deja de servir. El terminal que
 *  ya está activo sigue funcionando; la clave nueva solo se pide al volver a activarlo. */
function configurarClaveTerminalGuardia() {
  var nueva = ''; // ← escribe aquí la clave nueva (mínimo 8 caracteres, no la uses en otro lado) y ejecuta
  if (String(nueva).length < 8) throw new Error('Escribe una clave de al menos 8 caracteres en la variable "nueva".');
  if (nueva === 'TCONTROL2026') throw new Error('Esa es la clave antigua, que es pública. Elige otra.');
  PropertiesService.getScriptProperties().setProperty('CLAVE_TERMINAL_GUARDIA', nueva);
  if (typeof registrarAcceso_ === 'function') registrarAcceso_('TERMINAL', 'configurarClaveTerminalGuardia', 'ok', Session.getActiveUser().getEmail());
  Logger.log('Clave del terminal del guardia guardada. Bórrala de este archivo.');
}

/** Desde el panel (solo el administrador principal): define la clave del terminal del guardia. Guarda en la propiedad
 *  CLAVE_TERMINAL_GUARDIA; nunca devuelve ni registra la clave. Los terminales ya activos siguen funcionando. */
function cambiarClaveTerminalGuardia(p) {
  var quien = quienLlama_(p.idToken);
  if (!quien) return { ok: false, sinSesion: true, error: MSG_SIN_SESION };
  if (quien.rol !== 'master') return { ok: false, error: 'Solo el administrador principal puede cambiar la clave del terminal.' };
  var nueva = String(p.clave || '').trim();
  if (nueva.length < 8) return { ok: false, error: 'La clave debe tener al menos 8 caracteres.' };
  if (nueva.length > 64) return { ok: false, error: 'La clave es demasiado larga (máximo 64 caracteres).' };
  if (nueva === 'TCONTROL2026' || (typeof CLAVE_GUARDIA !== 'undefined' && nueva === CLAVE_GUARDIA)) return { ok: false, error: 'Esa es la clave antigua, que es pública. Elige otra.' };
  var props = PropertiesService.getScriptProperties();
  props.setProperty('CLAVE_TERMINAL_GUARDIA', nueva);
  CacheService.getScriptCache().remove('sfb_guardia_int');
  if (typeof registrarAcceso_ === 'function') registrarAcceso_(quien.uid, 'cambiarClaveTerminalGuardia', 'ok', 'clave del terminal cambiada desde el panel');
  return { ok: true };
}

/** Indica si ya hay una clave propia del terminal (sin revelarla). */
function estadoClaveTerminalGuardia(p) {
  var quien = quienLlama_(p.idToken);
  if (!quien) return { ok: false, sinSesion: true, error: MSG_SIN_SESION };
  if (quien.rol !== 'master') return { ok: false, error: 'Solo el administrador principal puede ver este estado.' };
  return { ok: true, clavePropia: !!PropertiesService.getScriptProperties().getProperty('CLAVE_TERMINAL_GUARDIA') };
}

function resumenSesionesFirebase() {
  var hoja = SpreadsheetApp.getActive().getSheetByName('ACCESOS');
  if (!hoja || hoja.getLastRow() < 2) { Logger.log('Todavía no hay sesiones registradas.'); return; }
  var filas = hoja.getRange(2, 1, hoja.getLastRow() - 1, 5).getValues();
  var personas = {}, rechazos = 0;
  filas.forEach(function (f) {
    if (f[2] !== 'sesionFirebase' && f[2] !== 'sesionFirebaseGuardia') return;
    if (f[3] === 'ok') personas[String(f[1])] = f[2] === 'sesionFirebaseGuardia' ? 'terminal guardia' : f[4]; else rechazos++;
  });
  var porRol = {};
  Object.keys(personas).forEach(function (id) { porRol[personas[id]] = (porRol[personas[id]] || 0) + 1; });
  Logger.log(Object.keys(personas).length + ' personas con sesión de Firebase · por rol: ' + JSON.stringify(porRol) + ' · rechazos: ' + rechazos);
}
