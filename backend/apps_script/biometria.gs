/**
 * TCONTROL · Piloto de biometría (WebAuthn / passkeys) para confirmar la contraseña
 *
 * El celular desbloquea una llave guardada en él con la huella, el rostro o el bloqueo de pantalla. La huella NO sale
 * del teléfono: aquí solo se guarda la llave pública (hoja oculta BIOMETRIA). Quien se activa primero entra con su
 * contraseña y luego registra el celular; después puede confirmar con la huella en vez de escribirla.
 * La sesión que se emite es la misma de siempre (custom token de Firebase, igual que sesion_firebase.gs).
 *
 * Piloto: solo funciona para los IDs de configuracion/biometria { piloto: [...] } (Firestore) o de la propiedad de
 * script BIO_PILOTO ("1058,7"); "*" = todos.
 *
 * Acciones (POST, enrutadas por doPost con bioAccion):
 *   bioEstado         { idToken }                                  → { habilitado, llaves }
 *   bioRegistroInicio { idToken }                                  → desafío para crear la llave (exige sesión)
 *   bioRegistroFin    { idToken, credentialId, clientDataJSON, authenticatorData, publicKey, dispositivo }
 *   bioLoginInicio    { empleadoId }                               → desafío + llaves de esa persona
 *   bioLoginFin       { empleadoId, credentialId, clientDataJSON, authenticatorData, signature } → { customToken }
 *   bioQuitar         { idToken, empleadoId? }                     → la persona quita la suya; master/admin, la de otra
 * Todo en base64url. Algoritmo ES256 (ECDSA P-256 con SHA-256), verificado aquí con BigInt (Apps Script no trae ECDSA).
 */

var BIO_RP_ID = 'asistencia.tcontrolsa.com';
var BIO_ORIGEN = 'https://asistencia.tcontrolsa.com';
var HOJA_BIOMETRIA = 'BIOMETRIA';
var COLS_BIO = ['ID', 'CRED_ID', 'LLAVE_PUBLICA', 'CONTADOR', 'CREADA', 'ULTIMO_USO', 'DISPOSITIVO', 'ACTIVA', 'CONSENTIMIENTO', 'REVOCADA'];
// LOPDP: versión del aviso que la persona acepta antes de activar la huella o el rostro (se guarda como constancia).
// Si cambia el texto del aviso (JS/biometria.js, AVISO_VERSION), cambia también esta fecha.
var BIO_AVISO_VERSION = '2026-12-15';
var BIO_MAX_LLAVES = 3;
var BIO_MAX_FALLOS = 8;
var BIO_VENTANA_SEG = 900;
var BIO_DESAFIO_SEG = 180;

// ---------------------------------------------------------------- bytes y base64url (sin depender de atob)
var BIO_ABC = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';

function bioDecB64u_(s) {
  s = String(s || '').replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_');
  var out = [], buf = 0, bits = 0;
  for (var i = 0; i < s.length; i++) {
    var v = BIO_ABC.indexOf(s.charAt(i));
    if (v < 0) throw new Error('base64url no válido');
    buf = (buf << 6) | v; bits += 6;
    if (bits >= 8) { bits -= 8; out.push((buf >> bits) & 255); buf &= (1 << bits) - 1; }
  }
  return out;
}

function bioEncB64u_(bytes) {
  var s = '', buf = 0, bits = 0;
  for (var i = 0; i < bytes.length; i++) {
    buf = (buf << 8) | (bytes[i] & 255); bits += 8;
    while (bits >= 6) { bits -= 6; s += BIO_ABC.charAt((buf >> bits) & 63); buf &= (1 << bits) - 1; }
  }
  if (bits > 0) s += BIO_ABC.charAt((buf << (6 - bits)) & 63);
  return s;
}

function bioSha256_(bytes) {
  return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, bytes.map(function (b) { return b > 127 ? b - 256 : b; }))
    .map(function (b) { return b & 255; });
}

function bioIgual_(a, b) {
  if (a.length !== b.length) return false;
  var d = 0;
  for (var i = 0; i < a.length; i++) d |= a[i] ^ b[i];
  return d === 0;
}

function bioUtf8_(bytes) {
  return decodeURIComponent(bytes.map(function (b) { return '%' + ('0' + b.toString(16)).slice(-2); }).join(''));
}

function bioABigInt_(bytes) {
  var h = '';
  for (var i = 0; i < bytes.length; i++) h += ('0' + (bytes[i] & 255).toString(16)).slice(-2);
  return BigInt('0x' + (h || '0'));
}

// ---------------------------------------------------------------- ECDSA P-256 (solo verificar)
var BIO_0 = BigInt(0), BIO_1 = BigInt(1), BIO_2 = BigInt(2), BIO_3 = BigInt(3);
var BIO_P = BigInt('0xffffffff00000001000000000000000000000000ffffffffffffffffffffffff');
var BIO_N = BigInt('0xffffffff00000000ffffffffffffffffbce6faada7179e84f3b9cac2fc632551');
var BIO_B = BigInt('0x5ac635d8aa3a93e7b3ebbd55769886bc651d06b0cc53b0f63bce3c3e27d2604b');
var BIO_G = { x: BigInt('0x6b17d1f2e12c4247f8bce6e563a440f277037d812deb33a0f4a13945d898c296'), y: BigInt('0x4fe342e2fe1a7f9b8ee7eb4a7c0f9e162bce33576b315ececbb6406837bf51f5') };

function bioMod_(a, m) { var r = a % m; return r >= BIO_0 ? r : r + m; }

function bioInv_(a, m) {
  var r0 = bioMod_(a, m), r1 = m, s0 = BIO_1, s1 = BIO_0;
  while (r1 !== BIO_0) {
    var q = r0 / r1, t = r0 - q * r1; r0 = r1; r1 = t;
    t = s0 - q * s1; s0 = s1; s1 = t;
  }
  return bioMod_(s0, m);
}

function bioDoble_(P) {
  if (!P || P.y === BIO_0) return null;
  var l = bioMod_((BIO_3 * P.x * P.x - BIO_3) * bioInv_(BIO_2 * P.y, BIO_P), BIO_P);
  var x = bioMod_(l * l - BIO_2 * P.x, BIO_P);
  return { x: x, y: bioMod_(l * (P.x - x) - P.y, BIO_P) };
}

function bioSuma_(P, Q) {
  if (!P) return Q;
  if (!Q) return P;
  if (P.x === Q.x) return P.y === Q.y ? bioDoble_(P) : null;
  var l = bioMod_((Q.y - P.y) * bioInv_(Q.x - P.x, BIO_P), BIO_P);
  var x = bioMod_(l * l - P.x - Q.x, BIO_P);
  return { x: x, y: bioMod_(l * (P.x - x) - P.y, BIO_P) };
}

function bioMultiplicar_(k, P) {
  var R = null, bits = k.toString(2);
  for (var i = 0; i < bits.length; i++) {
    R = bioDoble_(R);
    if (bits.charAt(i) === '1') R = bioSuma_(R, P);
  }
  return R;
}

function bioEnCurva_(x, y) {
  if (x <= BIO_0 || x >= BIO_P || y <= BIO_0 || y >= BIO_P) return false;
  return bioMod_(y * y, BIO_P) === bioMod_(x * x * x - BIO_3 * x + BIO_B, BIO_P);
}

// ¿Es válida la firma (r, s) del resumen hash con la llave pública (x, y)?
function bioVerificarEs256_(x, y, hashBytes, r, s) {
  if (!bioEnCurva_(x, y)) return false;
  if (r <= BIO_0 || r >= BIO_N || s <= BIO_0 || s >= BIO_N) return false;
  var e = bioABigInt_(hashBytes);
  var w = bioInv_(s, BIO_N);
  var R = bioSuma_(bioMultiplicar_(bioMod_(e * w, BIO_N), BIO_G), bioMultiplicar_(bioMod_(r * w, BIO_N), { x: x, y: y }));
  return !!R && bioMod_(R.x, BIO_N) === r;
}

// Firma DER (SEQUENCE { INTEGER r, INTEGER s }) → { r, s } o null
function bioLeerFirmaDer_(b) {
  try {
    var i = 0;
    if (b[i++] !== 0x30) return null;
    var len = b[i++];
    if (len & 0x80) { var nb = len & 0x7f; if (nb < 1 || nb > 2) return null; len = 0; for (var k = 0; k < nb; k++) len = (len << 8) | b[i++]; }
    if (len !== b.length - i) return null;
    var out = [];
    for (var n = 0; n < 2; n++) {
      if (b[i++] !== 0x02) return null;
      var l = b[i++];
      if (!l || l > 33 || i + l > b.length) return null;
      out.push(bioABigInt_(b.slice(i, i + l))); i += l;
    }
    return i === b.length ? { r: out[0], s: out[1] } : null;
  } catch (e) { return null; }
}

// Llave pública SPKI (ES256, 91 bytes) → { x, y } o null
var BIO_SPKI_PREFIJO = [0x30, 0x59, 0x30, 0x13, 0x06, 0x07, 0x2a, 0x86, 0x48, 0xce, 0x3d, 0x02, 0x01, 0x06, 0x08, 0x2a, 0x86, 0x48, 0xce, 0x3d, 0x03, 0x01, 0x07, 0x03, 0x42, 0x00, 0x04];
function bioLeerSpki_(b) {
  if (!b || b.length !== 91 || !bioIgual_(b.slice(0, 27), BIO_SPKI_PREFIJO)) return null;
  var x = bioABigInt_(b.slice(27, 59)), y = bioABigInt_(b.slice(59, 91));
  return bioEnCurva_(x, y) ? { x: x, y: y } : null;
}

// ---------------------------------------------------------------- datos de WebAuthn
// authenticatorData: rpIdHash(32) flags(1) contador(4) [aaguid(16) largoId(2) credId ...]
function bioLeerAuthData_(b) {
  if (!b || b.length < 37) return null;
  var d = { rpIdHash: b.slice(0, 32), flags: b[32], contador: ((b[33] * 16777216) + (b[34] << 16) + (b[35] << 8) + b[36]) };
  d.up = !!(d.flags & 0x01); d.uv = !!(d.flags & 0x04); d.at = !!(d.flags & 0x40);
  if (d.at) {
    if (b.length < 55) return null;
    var l = (b[53] << 8) | b[54];
    if (b.length < 55 + l) return null;
    d.credId = b.slice(55, 55 + l);
  }
  return d;
}

// Comprueba tipo, desafío (ya consumido por quien llama), origen y datos del autenticador. Devuelve un texto de error o ''.
function bioValidarCliente_(clientDataBytes, tipoEsperado, desafioEsperado, auth) {
  var cd;
  try { cd = JSON.parse(bioUtf8_(clientDataBytes)); } catch (e) { return 'Datos no válidos.'; }
  if (cd.type !== tipoEsperado) return 'Tipo de operación no válido.';
  if (!desafioEsperado || cd.challenge !== desafioEsperado) return 'El desafío caducó o ya se usó.';
  if (cd.origin !== BIO_ORIGEN) return 'Origen no permitido.';
  if (!auth) return 'Datos del autenticador no válidos.';
  if (!bioIgual_(auth.rpIdHash, bioSha256_(Array.prototype.slice.call(Utilities.newBlob(BIO_RP_ID).getBytes()).map(function (x) { return x & 255; })))) return 'Dominio no válido.';
  if (!auth.up || !auth.uv) return 'Falta la verificación con huella, rostro o bloqueo de pantalla.';
  return '';
}

// ---------------------------------------------------------------- hoja privada y piloto
function hojaBiometria_() {
  var ss = SpreadsheetApp.getActive();
  var hoja = ss.getSheetByName(HOJA_BIOMETRIA);
  if (!hoja) {
    hoja = ss.insertSheet(HOJA_BIOMETRIA);
    hoja.appendRow(COLS_BIO);
    hoja.setFrozenRows(1);
    hoja.hideSheet();
  } else if (hoja.getLastColumn && hoja.getLastColumn() < COLS_BIO.length) {
    hoja.getRange(1, 9, 1, 2).setValues([[COLS_BIO[8], COLS_BIO[9]]]);   // hoja creada antes del consentimiento
  }
  return hoja;
}

function bioLlavesDe_(id) {
  var datos = hojaBiometria_().getDataRange().getValues(), out = [];
  for (var i = 1; i < datos.length; i++) {
    if (String(datos[i][0]).trim() === id && String(datos[i][7]).toUpperCase() !== 'NO') {
      out.push({ fila: i + 1, credId: String(datos[i][1]), llave: String(datos[i][2]), contador: Number(datos[i][3]) || 0 });
    }
  }
  return out;
}

// Lista del piloto: configuracion/biometria { piloto: ['id', ...] } en Firestore (se edita desde el panel) más la
// propiedad de script BIO_PILOTO (respaldo). '*' = todos. Se guarda 60 s en caché.
function bioPiloto_() {
  var cache = CacheService.getScriptCache(), c = cache.get('bio_piloto');
  if (c !== null) return JSON.parse(c);
  var lista = [];
  try {
    var res = fetchFirestore_(notifBaseFirestore_() + '/configuracion/biometria?key=' + EVAL_API_KEY_FIREBASE, { muteHttpExceptions: true });
    if (res.getResponseCode() === 200) {
      var campo = (JSON.parse(res.getContentText()).fields || {}).piloto;
      ((campo && campo.arrayValue && campo.arrayValue.values) || []).forEach(function (v) { lista.push(String(v.stringValue !== undefined ? v.stringValue : (v.integerValue || ''))); });
    }
  } catch (e) { }
  String(PropertiesService.getScriptProperties().getProperty('BIO_PILOTO') || '').split(',').forEach(function (x) { lista.push(x); });
  lista = lista.map(function (x) { return String(x).trim(); }).filter(String);
  cache.put('bio_piloto', JSON.stringify(lista), 60);
  return lista;
}

function bioHabilitado_(id) {
  var lista = bioPiloto_();
  return lista.indexOf('*') !== -1 || lista.indexOf(String(id)) !== -1;
}

function bioDesafio_() {
  var u = Utilities.getUuid() + Utilities.getUuid() + Date.now();
  return bioEncB64u_(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, u));
}

function bioFallos_(id) { return parseInt(CacheService.getScriptCache().get('bio_fal_' + id) || '0', 10); }
function bioSumarFallo_(id) { CacheService.getScriptCache().put('bio_fal_' + id, String(bioFallos_(id) + 1), BIO_VENTANA_SEG); }

// ---------------------------------------------------------------- acciones
function bioAccion(p) {
  try {
    switch (String(p.accion)) {
      case 'bioEstado': return bioEstado_(p);
      case 'bioRegistroInicio': return bioRegistroInicio_(p);
      case 'bioRegistroFin': return bioRegistroFin_(p);
      case 'bioLoginInicio': return bioLoginInicio_(p);
      case 'bioLoginFin': return bioLoginFin_(p);
      case 'bioQuitar': return bioQuitar_(p);
    }
  } catch (e) {
    return { ok: false, error: 'No se pudo completar: ' + (e && e.message || e) };
  }
  return { ok: false, error: 'Acción no válida.' };
}

function bioEstado_(p) {
  var q = credQuienLlama_(p.idToken);
  if (!q) return { ok: false, error: 'Sesión no válida.' };
  return { ok: true, habilitado: bioHabilitado_(q.uid), llaves: bioLlavesDe_(q.uid).length };
}

function bioRegistroInicio_(p) {
  var q = credQuienLlama_(p.idToken);
  if (!q) return { ok: false, error: 'Sesión no válida.' };
  if (!bioHabilitado_(q.uid)) return { ok: false, error: 'La biometría aún no está habilitada para tu usuario.' };
  var llaves = bioLlavesDe_(q.uid);
  if (llaves.length >= BIO_MAX_LLAVES) return { ok: false, error: 'Ya tienes ' + BIO_MAX_LLAVES + ' dispositivos con biometría. Quita uno para agregar otro.' };
  var ch = bioDesafio_();
  CacheService.getScriptCache().put('bio_reg_' + q.uid, ch, BIO_DESAFIO_SEG);
  var emp = leerEmpleadoFirestore_(q.uid) || {};
  return { ok: true, challenge: ch, rpId: BIO_RP_ID, userId: bioEncB64u_(Utilities.newBlob(String(q.uid)).getBytes()), nombre: String(emp.nombre || q.uid),
    excluir: llaves.map(function (l) { return l.credId; }) };
}

function bioRegistroFin_(p) {
  var q = credQuienLlama_(p.idToken);
  if (!q) return { ok: false, error: 'Sesión no válida.' };
  if (!bioHabilitado_(q.uid)) return { ok: false, error: 'La biometría aún no está habilitada para tu usuario.' };
  // LOPDP: sin aceptar el aviso vigente no se guarda nada
  if (String(p.consentimiento || '') !== BIO_AVISO_VERSION) return { ok: false, error: 'Para activar la huella o el rostro debes leer y aceptar el aviso de privacidad. Actualiza la app e inténtalo de nuevo.' };
  var cache = CacheService.getScriptCache(), ch = cache.get('bio_reg_' + q.uid);
  cache.remove('bio_reg_' + q.uid);
  var auth = bioLeerAuthData_(bioDecB64u_(p.authenticatorData));
  var err = bioValidarCliente_(bioDecB64u_(p.clientDataJSON), 'webauthn.create', ch, auth);
  if (err) return { ok: false, error: err };
  var credId = String(p.credentialId || '');
  if (!auth.at || !auth.credId || bioEncB64u_(auth.credId) !== credId) return { ok: false, error: 'La llave no coincide.' };
  var pub = bioLeerSpki_(bioDecB64u_(p.publicKey));
  if (!pub) return { ok: false, error: 'Este celular no usa el algoritmo requerido (ES256).' };
  var actuales = bioLlavesDe_(q.uid);
  if (actuales.some(function (l) { return l.credId === credId; })) return { ok: false, error: 'Este celular ya está registrado.' };
  if (actuales.length >= BIO_MAX_LLAVES) return { ok: false, error: 'Ya tienes el máximo de dispositivos.' };
  var disp = String(p.dispositivo || '').replace(/[^\w .\-()\/;,]/g, '').slice(0, 80);
  hojaBiometria_().appendRow([q.uid, credId, String(p.publicKey), auth.contador, new Date(), '', disp, 'SI', 'aviso ' + BIO_AVISO_VERSION + ' · aceptado ' + new Date().toISOString(), '']);
  if (typeof registrarAcceso_ === 'function') registrarAcceso_(q.uid, 'bioRegistro', 'ok', disp);
  return { ok: true };
}

function bioLoginInicio_(p) {
  var id = String(p.empleadoId || '').trim();
  if (!id || !bioHabilitado_(id)) return { ok: false, error: 'Biometría no disponible.' };
  if (bioFallos_(id) >= BIO_MAX_FALLOS) return { ok: false, error: 'Demasiados intentos. Espera 15 minutos.' };
  var llaves = bioLlavesDe_(id);
  if (!llaves.length) return { ok: false, error: 'Biometría no disponible.' };
  var ch = bioDesafio_();
  CacheService.getScriptCache().put('bio_log_' + ch, id, BIO_DESAFIO_SEG);
  return { ok: true, challenge: ch, rpId: BIO_RP_ID, credenciales: llaves.map(function (l) { return l.credId; }) };
}

function bioLoginFin_(p) {
  var id = String(p.empleadoId || '').trim();
  if (!id || !bioHabilitado_(id)) return { ok: false, error: 'Biometría no disponible.' };
  if (bioFallos_(id) >= BIO_MAX_FALLOS) return { ok: false, error: 'Demasiados intentos. Espera 15 minutos.' };
  var fallo = function (msg, detalle) {
    bioSumarFallo_(id);
    if (typeof registrarAcceso_ === 'function') registrarAcceso_(id, 'sesionBiometria', 'rechazado', detalle || msg);
    return { ok: false, error: msg };
  };
  var clientBytes = bioDecB64u_(p.clientDataJSON);
  var cd; try { cd = JSON.parse(bioUtf8_(clientBytes)); } catch (e) { return fallo('Datos no válidos.'); }
  var cache = CacheService.getScriptCache(), clave = 'bio_log_' + String(cd.challenge || ''), dueno = cache.get(clave);
  cache.remove(clave);                                        // un desafío sirve una sola vez
  if (!dueno || dueno !== id) return fallo('El desafío caducó. Inténtalo de nuevo.', 'desafío inválido');
  var authBytes = bioDecB64u_(p.authenticatorData), auth = bioLeerAuthData_(authBytes);
  var err = bioValidarCliente_(clientBytes, 'webauthn.get', cd.challenge, auth);
  if (err) return fallo(err);
  var credId = String(p.credentialId || '');
  var llave = bioLlavesDe_(id).filter(function (l) { return l.credId === credId; })[0];
  if (!llave) return fallo('Este celular no está registrado.', 'llave desconocida');
  var pub = bioLeerSpki_(bioDecB64u_(llave.llave)), firma = bioLeerFirmaDer_(bioDecB64u_(p.signature));
  if (!pub || !firma) return fallo('Firma no válida.');
  var hash = bioSha256_(authBytes.concat(bioSha256_(clientBytes)));
  if (!bioVerificarEs256_(pub.x, pub.y, hash, firma.r, firma.s)) return fallo('Firma no válida.', 'firma incorrecta');
  // Contador: si el autenticador lo usa, debe crecer (si retrocede, la llave pudo copiarse)
  if ((auth.contador || llave.contador) && auth.contador <= llave.contador) return fallo('La llave no es válida.', 'contador no avanza');
  var emp = leerEmpleadoFirestore_(id);
  if (!emp) return { ok: false, error: 'Colaborador no encontrado.' };
  if (String(emp.activo || 'SI').toUpperCase() === 'NO' || emp.activo === false) return { ok: false, error: 'Colaborador inactivo.' };
  var hoja = hojaBiometria_();
  hoja.getRange(llave.fila, 4).setValue(auth.contador);
  hoja.getRange(llave.fila, 6).setValue(new Date());
  var rol = rolSesionFirebase_(id, emp);
  var token = firmarTokenFirebase_(id, { empleadoId: id, rol: rol, externo: String(emp.tipo_personal || '').toUpperCase() === 'EXTERNO' });
  if (typeof registrarAcceso_ === 'function') registrarAcceso_(id, 'sesionBiometria', 'ok', rol);
  var res = { ok: true, customToken: token, rol: rol };
  // Pantallas que piden la contraseña para ver datos (Desempeño, EPP, citas, exámenes...): mismo token que tokenEvaluacion
  if (String(p.para || '') === 'evaluacion') {
    var ev = emitirTokenEvaluacionPara_(id, emp);
    if (!ev || !ev.ok) return ev || { ok: false, error: 'No se pudo emitir el acceso.' };
    Object.keys(ev).forEach(function (k) { res[k] = ev[k]; });
    if (typeof registrarAcceso_ === 'function') registrarAcceso_(id, 'tokenBiometria', 'ok', '');
  }
  return res;
}

function bioQuitar_(p) {
  var q = credQuienLlama_(p.idToken);
  if (!q) return { ok: false, error: 'Sesión no válida.' };
  var objetivo = String(p.empleadoId || q.uid).trim();
  if (objetivo !== q.uid && ['master', 'admin'].indexOf(q.rol) === -1) return { ok: false, error: 'No tienes permiso para quitar la biometría de otra persona.' };
  var hoja = hojaBiometria_(), n = 0;
  bioLlavesDe_(objetivo).forEach(function (l) { bioBorrarLlave_(hoja, l.fila); n++; });
  if (typeof registrarAcceso_ === 'function') registrarAcceso_(objetivo, 'bioQuitar', 'ok', 'por ' + q.uid + ' (' + n + ')');
  return { ok: true, quitadas: n };
}

// LOPDP (eliminación): al quitar una llave se borran la llave pública, su identificador, el contador y el modelo del celular.
// Queda solo la constancia: quién, cuándo aceptó el aviso y cuándo se revocó.
function bioBorrarLlave_(hoja, fila) {
  hoja.getRange(fila, 2, 1, 3).setValues([['', '', 0]]);
  hoja.getRange(fila, 7).setValue('');
  hoja.getRange(fila, 8).setValue('NO');
  hoja.getRange(fila, 10).setValue(new Date());
}

/** Borra las llaves de quien ya no es colaborador activo (sin ficha, inactivo o desvinculado). Se llama desde el mantenimiento nocturno. */
function bioPurgarInactivos() {
  var hoja = hojaBiometria_(), datos = hoja.getDataRange().getValues(), vistos = {}, n = 0;
  for (var i = 1; i < datos.length; i++) {
    var id = String(datos[i][0]).trim();
    if (!id || String(datos[i][7]).toUpperCase() === 'NO') continue;
    if (!(id in vistos)) {
      var emp = null; try { emp = leerEmpleadoFirestore_(id); } catch (e) { vistos[id] = true; continue; }   // si no se puede leer, no se borra nada
      vistos[id] = !emp || String(emp.activo || 'SI').toUpperCase() === 'NO' || emp.activo === false;
    }
    if (vistos[id] === true) { bioBorrarLlave_(hoja, i + 1); n++; }
  }
  if (n && typeof registrarAcceso_ === 'function') registrarAcceso_('sistema', 'bioPurgar', 'ok', n + ' llaves de personas inactivas');
  return n;
}

// ---------------------------------------------------------------- editor (▶)
/** Respaldo: habilita el piloto para esos IDs sin pasar por Firestore: bioHabilitarPiloto('1058,7'). '*' = todos. */
function bioHabilitarPiloto(ids) {
  PropertiesService.getScriptProperties().setProperty('BIO_PILOTO', String(ids || ''));
  Logger.log('BIO_PILOTO = ' + ids);
}
