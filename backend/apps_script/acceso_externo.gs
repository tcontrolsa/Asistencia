/**
 * TCONTROL · Acceso de externos por celular (p. ej. el encargado del catering)
 *
 * No es empleado: no tiene ID ni contraseña. Entra con su celular. El servidor le manda un código de 6 dígitos
 * por WhatsApp (acceso_seguro.gs, vence a los 10 min, 5 intentos) y, si es correcto, emite un permiso de
 * Firebase con rol 'catering' y claim externo=true. Las reglas solo le dejan escribir el menú de la semana.
 *
 * Solo entra quien esté en la colección Firestore 'accesos_externos' (id = celular 593XXXXXXXXX, activo true,
 * rol 'catering'). Así el número es la llave y nadie más puede pedir códigos. Las reglas bloquean esa colección
 * a los navegadores: solo la cuenta de servicio de este script la lee.
 *
 * Acciones (solo POST, por doPost en api_completa.gs):
 *   pedirCodigoExterno    { telefono }          → { ok, mensaje } (el mismo mensaje exista o no el número)
 *   canjearCodigoExterno  { telefono, codigo }  → { ok, customToken, rol, nombre } o { ok:false, error }
 *
 * Límites: 3 pedidos de código por número cada 15 min; el código se borra al usarse o al fallar 5 veces.
 * Cada pedido queda en la hoja ACCESOS con el número enmascarado.
 *
 * Alta (▶ en el editor): altaAccesoExternoCatering()  (editar las variables de la función antes de ejecutar)
 */

var EXT_MAX_PEDIDOS = 3;
var EXT_VENTANA_SEG = 15 * 60;
var EXT_ROL = 'catering';
var EXT_MENSAJE_PEDIDO = 'Si tu número está autorizado, te llegará un código por WhatsApp. Vence en 10 minutos.';

function pedirCodigoExterno(p) {
  var tel = normalizarTelefonoEc_(p && p.telefono);
  if (!tel) return { ok: false, error: 'Escribe un celular de Ecuador válido (09XXXXXXXX).' };

  var cache = CacheService.getScriptCache();
  var claveCuenta = 'ext_n_' + tel;
  var pedidos = parseInt(cache.get(claveCuenta) || '0', 10);
  if (pedidos >= EXT_MAX_PEDIDOS) return { ok: false, error: 'Ya pediste varios códigos. Espera 15 minutos.' };
  cache.put(claveCuenta, String(pedidos + 1), EXT_VENTANA_SEG);

  var acceso = leerAccesoExterno_(tel);
  if (!acceso) {
    // Mismo mensaje que si existiera, para no revelar qué números están autorizados
    registrarAcceso_(mascaraTelefono_(tel), 'pedirCodigoExterno', 'rechazado', 'número no autorizado');
    return { ok: true, mensaje: EXT_MENSAJE_PEDIDO };
  }

  var codigo = generarCodigo6_();
  guardarCodigo_('ext_' + tel, codigo, CODIGO_VALIDEZ_SEG, false);
  var envio = enviarWhatsAppAcceso_(tel, 'Tu código para entrar a Catering (TCONTROL) es ' + codigo +
    '. Vence en 10 minutos. No lo compartas con nadie.');
  if (!envio || !envio.ok) {
    cache.remove('otp_ext_' + tel);
    registrarAcceso_(mascaraTelefono_(tel), 'pedirCodigoExterno', 'error', envio && envio.error || 'sin envío');
    return { ok: false, error: 'No se pudo enviar el código por WhatsApp. Intenta de nuevo en unos minutos.' };
  }
  registrarAcceso_(mascaraTelefono_(tel), 'pedirCodigoExterno', 'ok', 'código enviado');
  return { ok: true, mensaje: EXT_MENSAJE_PEDIDO };
}

function canjearCodigoExterno(p) {
  var tel = normalizarTelefonoEc_(p && p.telefono);
  if (!tel) return { ok: false, error: 'Escribe un celular de Ecuador válido (09XXXXXXXX).' };
  var check = verificarCodigo_('ext_' + tel, String(p && p.codigo || '').trim());
  if (!check.ok) {
    registrarAcceso_(mascaraTelefono_(tel), 'canjearCodigoExterno', 'rechazado', check.error);
    return check;
  }
  var acceso = leerAccesoExterno_(tel);
  if (!acceso) return { ok: false, error: 'Código incorrecto.' };

  var uid = 'ext_' + sha256Hex_(tel).slice(0, 28);
  var token = firmarTokenFirebase_(uid, { empleadoId: '', rol: EXT_ROL, externo: true });
  registrarAcceso_(mascaraTelefono_(tel), 'canjearCodigoExterno', 'ok', EXT_ROL);
  return { ok: true, customToken: token, rol: EXT_ROL, nombre: acceso.nombre };
}

// Ficha de acceso externo en Firestore (cuenta de servicio). Devuelve null si no existe, está inactiva o no es de catering.
function leerAccesoExterno_(tel) {
  var url = 'https://firestore.googleapis.com/v1/projects/' + EVAL_PROYECTO_FIRESTORE +
    '/databases/(default)/documents/accesos_externos/' + encodeURIComponent(tel) + '?key=' + EVAL_API_KEY_FIREBASE;
  var res = fetchFirestore_(url, { muteHttpExceptions: true });
  if (res.getResponseCode() !== 200) return null;
  var d = camposFirestore_(JSON.parse(res.getContentText()).fields || {});
  var activo = d.activo === true || String(d.activo).toUpperCase() === 'SI';
  if (!activo || d.rol !== EXT_ROL) return null;
  return { nombre: String(d.nombre || '') };
}

// ▶ Dar de alta a la persona de catering. Editar las dos variables y ejecutar una vez.
function altaAccesoExternoCatering() {
  var telefono = ''; // ← celular de la persona, ej. 0991234567
  var nombre = '';   // ← nombre para el registro, ej. Juan Pérez (Catering)
  var tel = normalizarTelefonoEc_(telefono);
  if (!tel) throw new Error('Celular no válido.');
  var url = 'https://firestore.googleapis.com/v1/projects/' + EVAL_PROYECTO_FIRESTORE +
    '/databases/(default)/documents/accesos_externos/' + encodeURIComponent(tel) +
    '?updateMask.fieldPaths=activo&updateMask.fieldPaths=rol&updateMask.fieldPaths=nombre&key=' + EVAL_API_KEY_FIREBASE;
  var campos = { activo: { booleanValue: true }, rol: { stringValue: EXT_ROL }, nombre: { stringValue: nombre } };
  var res = fetchFirestore_(url, { method: 'patch', contentType: 'application/json', payload: JSON.stringify({ fields: campos }) });
  Logger.log('Alta de acceso externo: ' + (res.getResponseCode() === 200 ? 'OK' : 'ERROR ' + res.getResponseCode()));
}
