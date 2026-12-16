/**
 * Firma para usar el puente de WhatsApp (db/servidor/tunel_cloudflare.py).
 * El puente es público: solo debe enviar para quien tenga sesión en la app o para este mismo script.
 * Firma = «vence.usuario.HMAC». La clave se deriva de PGRST_JWT_SECRET (el puente la recibe como
 * SOPORTE_JWT_SECRET), así no hay un secreto nuevo que copiar y la firma no sirve como token de la base.
 */
var FIRMA_WA_HORAS = 12;

function claveFirmaWa_() {
  var secreto = PropertiesService.getScriptProperties().getProperty('PGRST_JWT_SECRET');
  if (!secreto) return null;
  return Utilities.computeHmacSha256Signature(Utilities.newBlob('tcontrol-whatsapp').getBytes(), Utilities.newBlob(secreto).getBytes());
}

function firmaWhatsApp_(usuario, horas) {
  var clave = claveFirmaWa_();
  if (!clave) return null;
  var vence = Math.floor(Date.now() / 1000) + Math.round((horas || FIRMA_WA_HORAS) * 3600);
  var cuerpo = vence + '.' + String(usuario || 'servidor').replace(/[^A-Za-z0-9_-]/g, '');
  var firma = Utilities.base64EncodeWebSafe(Utilities.computeHmacSha256Signature(Utilities.newBlob(cuerpo).getBytes(), clave)).replace(/=+$/, '');
  return { valor: cuerpo + '.' + firma, vence: vence };
}

// Acción de la app y el panel: solo con sesión válida
function tokenWhatsapp(data) {
  var u = usuarioDesdeIdToken(data && data.idToken);
  if (!u) return { ok: false, error: 'Sesión no válida' };
  var f = firmaWhatsApp_(u.uid, FIRMA_WA_HORAS);
  return f ? { ok: true, firma: f.valor, vence: f.vence } : { ok: false, error: 'Firma no configurada' };
}

// Todas las llamadas de Apps Script al puente pasan por aquí
function fetchWa_(url, opciones) {
  var o = {};
  Object.keys(opciones || {}).forEach(function (k) { o[k] = opciones[k]; });
  var cab = {};
  Object.keys(o.headers || {}).forEach(function (k) { cab[k] = o.headers[k]; });
  var f = firmaWhatsApp_('servidor', 0.25);
  if (f) cab['X-Tcontrol-Wa'] = f.valor;
  o.headers = cab;
  return UrlFetchApp.fetch(url, o);
}
