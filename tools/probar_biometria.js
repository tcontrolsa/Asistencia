// Prueba de backend/apps_script/biometria.gs con un autenticador simulado (firmas ES256 reales de Node).
// Uso: node tools/probar_biometria.js
const fs = require('fs'), vm = require('vm'), crypto = require('crypto'), assert = require('assert');
const b64u = b => Buffer.from(b).toString('base64url');
const sha = d => crypto.createHash('sha256').update(d).digest();

function entorno() {
  const cache = new Map(), filas = [['ID', 'CRED_ID', 'LLAVE_PUBLICA', 'CONTADOR', 'CREADA', 'ULTIMO_USO', 'DISPOSITIVO', 'ACTIVA', 'CONSENTIMIENTO', 'REVOCADA']];
  const props = { BIO_PILOTO: '1058,7' };  // la lista de Firestore se prueba aparte
  const hoja = {
    appendRow: f => filas.push(f), getDataRange: () => ({ getValues: () => filas.map(f => f.slice()) }),
    getRange: (r, c, nf, nc) => ({ setValue: v => { filas[r - 1][c - 1] = v; }, setValues: m => { m[0].forEach((v, k) => { filas[r - 1][c - 1 + k] = v; }); } }), getLastColumn: () => 10, setFrozenRows() { }, hideSheet() { }
  };
  const signed = buf => Array.from(buf).map(b => b > 127 ? b - 256 : b);
  const ctx = {
    console, BigInt, JSON, Date, Math, Array, String, Number, parseInt, decodeURIComponent, Error,
    Utilities: {
      DigestAlgorithm: { SHA_256: 'sha256' },
      computeDigest: (alg, x) => signed(sha(typeof x === 'string' ? Buffer.from(x) : Buffer.from(x.map(b => b & 255)))),
      getUuid: () => crypto.randomUUID(),
      newBlob: s => ({ getBytes: () => signed(Buffer.from(s)) })
    },
    CacheService: { getScriptCache: () => ({ get: k => cache.has(k) ? cache.get(k) : null, put: (k, v) => cache.set(k, v), remove: k => cache.delete(k) }) },
    PropertiesService: { getScriptProperties: () => ({ getProperty: k => props[k] || null }) },
    SpreadsheetApp: { getActive: () => ({ getSheetByName: () => hoja, insertSheet: () => hoja }) },
    credQuienLlama_: t => t && t.startsWith('sesion-') ? { uid: t.slice(7), rol: t.slice(7) === '1058' ? 'master' : 'colaborador' } : null,
    emitirTokenEvaluacionPara_: (id, emp) => ({ ok: true, token: 'tok-eval-' + id, exp: 123, rrhh: false, master: false, equipo: [] }),
    leerEmpleadoFirestore_: id => ({ id, nombre: 'Prueba ' + id, activo: id === '9999' ? 'NO' : 'SI' }),
    rolSesionFirebase_: () => 'colaborador',
    firmarTokenFirebase_: (id, c) => 'TOKEN.' + id + '.' + c.rol,
    registrarAcceso_: () => { },
    notifBaseFirestore_: () => 'https://fs', EVAL_API_KEY_FIREBASE: 'k',
    fetchFirestore_: () => ({ getResponseCode: () => ctx.__fsCodigo || 200, getContentText: () => JSON.stringify({ fields: { piloto: { arrayValue: { values: ctx.__fsPiloto || [] } } } }) })
  };
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(__dirname + '/../backend/apps_script/biometria.gs', 'utf8'), ctx);
  return { ctx, cache, filas, props };
}

// Autenticador simulado
function autenticador() {
  const { publicKey, privateKey } = crypto.generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
  const credId = crypto.randomBytes(32), spki = publicKey.export({ type: 'spki', format: 'der' });
  let contador = 0;
  const cd = (tipo, challenge, origin = 'https://asistencia.tcontrolsa.com') => Buffer.from(JSON.stringify({ type: tipo, challenge, origin, crossOrigin: false }));
  const flags = { reg: 0x45, log: 0x05, sinUV: 0x41 };
  return {
    credId, spki,
    registro(challenge, opc = {}) {
      const rp = sha(opc.rp || 'asistencia.tcontrolsa.com');
      const l = Buffer.alloc(2); l.writeUInt16BE(credId.length);
      const ad = Buffer.concat([rp, Buffer.from([opc.flags ?? flags.reg]), Buffer.alloc(4), Buffer.alloc(16), l, credId, Buffer.from([0xa5, 1, 2])]);
      return { credentialId: b64u(credId), clientDataJSON: b64u(cd('webauthn.create', challenge, opc.origin)), authenticatorData: b64u(ad), publicKey: b64u(spki), dispositivo: 'SM-S928B' };
    },
    login(challenge, opc = {}) {
      contador = opc.contador ?? contador + 1;
      const c = opc.cd ?? cd('webauthn.get', challenge, opc.origin);
      const cnt = Buffer.alloc(4); cnt.writeUInt32BE(contador);
      const ad = Buffer.concat([sha(opc.rp || 'asistencia.tcontrolsa.com'), Buffer.from([opc.flags ?? flags.log]), cnt]);
      let firma = crypto.sign('sha256', Buffer.concat([ad, sha(c)]), privateKey);
      if (opc.alterar) { firma = Buffer.from(firma); firma[firma.length - 3] ^= 1; }
      return { credentialId: b64u(credId), clientDataJSON: b64u(c), authenticatorData: b64u(ad), signature: b64u(firma) };
    }
  };
}

let n = 0;
const ok = (nombre, f) => { try { f(); n++; console.log('  ✓', nombre); } catch (e) { console.log('  ✗', nombre, '\n    ', e.message); process.exitCode = 1; } };

const E = entorno(), B = E.ctx, a = autenticador();
const reg = (id, auth, opc) => { const ini = B.bioAccion({ accion: 'bioRegistroInicio', idToken: 'sesion-' + id }); return { ini, fin: ini.ok ? B.bioAccion(Object.assign({ accion: 'bioRegistroFin', consentimiento: B.BIO_AVISO_VERSION, idToken: 'sesion-' + id }, auth.registro(ini.challenge, opc))) : null }; };
const entrar = (id, auth, opc, cred) => { const ini = B.bioAccion({ accion: 'bioLoginInicio', empleadoId: id }); return { ini, fin: ini.ok ? B.bioAccion(Object.assign({ accion: 'bioLoginFin', empleadoId: id }, auth.login(ini.challenge, opc), cred || {})) : null }; };

console.log('Registro');
ok('sin sesión no registra', () => assert.strictEqual(B.bioAccion({ accion: 'bioRegistroInicio', idToken: 'x' }).ok, false));
ok('usuario fuera del piloto no registra', () => assert.strictEqual(B.bioAccion({ accion: 'bioRegistroInicio', idToken: 'sesion-1234' }).ok, false));
ok('registro correcto', () => { const r = reg('1058', a); assert.ok(r.fin.ok, JSON.stringify(r.fin)); assert.strictEqual(E.filas.length, 2); });
ok('sin aceptar el aviso (LOPDP) no se registra', () => { const ini = B.bioAccion({ accion: 'bioRegistroInicio', idToken: 'sesion-7' }); const dat = autenticador().registro(ini.challenge); const r = B.bioAccion(Object.assign({ accion: 'bioRegistroFin', idToken: 'sesion-7' }, dat)); assert.strictEqual(r.ok, false); assert.ok(/aviso/i.test(r.error)); assert.strictEqual(E.filas.filter(f => f[0] === '7').length, 0); });
ok('con un aviso de otra versión tampoco', () => { const ini = B.bioAccion({ accion: 'bioRegistroInicio', idToken: 'sesion-7' }); const dat = autenticador().registro(ini.challenge); assert.strictEqual(B.bioAccion(Object.assign({ accion: 'bioRegistroFin', idToken: 'sesion-7', consentimiento: '2000-01-01' }, dat)).ok, false); });
ok('el registro deja constancia del aviso aceptado', () => { const f = E.filas.find(x => x[0] === '1058'); assert.ok(/aviso 2026-12-15 · aceptado /.test(f[8]), String(f[8])); });
ok('para=evaluacion devuelve el token de lectura además del permiso de Firebase', () => { const e = entrar('1058', a, {}, { para: 'evaluacion' }); assert.ok(e.fin.ok, JSON.stringify(e.fin)); assert.strictEqual(e.fin.token, 'tok-eval-1058'); assert.ok(e.fin.customToken); });
ok('sin para=evaluacion no entrega el token de lectura', () => { const e = entrar('1058', a); assert.ok(e.fin.ok); assert.strictEqual(e.fin.token, undefined); });
ok('para=evaluacion con firma mala no entrega nada', () => { const e = entrar('1058', a, { alterar: true }, { para: 'evaluacion' }); assert.strictEqual(e.fin.ok, false); assert.strictEqual(e.fin.token, undefined); });
ok('desafío de registro no se reutiliza', () => { const ini = B.bioAccion({ accion: 'bioRegistroInicio', idToken: 'sesion-1058' }); const dat = autenticador().registro(ini.challenge); B.bioAccion(Object.assign({ accion: 'bioRegistroFin', consentimiento: B.BIO_AVISO_VERSION, idToken: 'sesion-1058' }, dat)); const otra = B.bioAccion(Object.assign({ accion: 'bioRegistroFin', consentimiento: B.BIO_AVISO_VERSION, idToken: 'sesion-1058' }, dat)); assert.strictEqual(otra.ok, false); });
ok('registro con origen falso se rechaza', () => assert.strictEqual(reg('7', autenticador(), { origin: 'https://falso.com' }).fin.ok, false));
ok('registro con otro dominio (rpId) se rechaza', () => assert.strictEqual(reg('7', autenticador(), { rp: 'otro.com' }).fin.ok, false));
ok('registro sin verificación biométrica se rechaza', () => assert.strictEqual(reg('7', autenticador(), { flags: 0x41 }).fin.ok, false));
ok('llave que no es P-256 válida se rechaza', () => { const ini = B.bioAccion({ accion: 'bioRegistroInicio', idToken: 'sesion-7' }); const dat = autenticador().registro(ini.challenge); const x = Buffer.from(dat.publicKey, 'base64url'); x[60] ^= 1; dat.publicKey = b64u(x); assert.strictEqual(B.bioAccion(Object.assign({ accion: 'bioRegistroFin', consentimiento: B.BIO_AVISO_VERSION, idToken: 'sesion-7' }, dat)).ok, false); });
ok('el mismo celular no se registra dos veces', () => { const ini = B.bioAccion({ accion: 'bioRegistroInicio', idToken: 'sesion-1058' }); assert.strictEqual(B.bioAccion(Object.assign({ accion: 'bioRegistroFin', consentimiento: B.BIO_AVISO_VERSION, idToken: 'sesion-1058' }, a.registro(ini.challenge))).ok, false); });
ok('límite de 3 dispositivos', () => { while (E.filas.filter(f => f[0] === '1058' && f[7] !== 'NO').length < 3) assert.ok(reg('1058', autenticador()).fin.ok); const r = reg('1058', autenticador()); assert.strictEqual(r.ini.ok, false); });

console.log('Ingreso');
ok('ingreso correcto entrega sesión', () => { const r = entrar('1058', a); assert.ok(r.fin.ok, JSON.stringify(r.fin)); assert.strictEqual(r.fin.customToken, 'TOKEN.1058.colaborador'); });
ok('ingresos seguidos (contador sube)', () => { assert.ok(entrar('1058', a).fin.ok); assert.ok(entrar('1058', a).fin.ok); });
ok('desafío no se reutiliza (repetición)', () => { const ini = B.bioAccion({ accion: 'bioLoginInicio', empleadoId: '1058' }); const dat = a.login(ini.challenge); assert.ok(B.bioAccion(Object.assign({ accion: 'bioLoginFin', empleadoId: '1058' }, dat)).ok); assert.strictEqual(B.bioAccion(Object.assign({ accion: 'bioLoginFin', empleadoId: '1058' }, dat)).ok, false); });
ok('firma alterada se rechaza', () => assert.strictEqual(entrar('1058', a, { alterar: true }).fin.ok, false));
ok('desafío ajeno (otra persona) se rechaza', () => { const ini = B.bioAccion({ accion: 'bioLoginInicio', empleadoId: '1058' }); const dat = a.login(ini.challenge); assert.strictEqual(B.bioAccion(Object.assign({ accion: 'bioLoginFin', empleadoId: '7' }, dat)).ok, false); });
ok('llave de otra persona no sirve', () => { const otra = autenticador(); assert.ok(reg('7', otra).fin.ok); const ini = B.bioAccion({ accion: 'bioLoginInicio', empleadoId: '1058' }); const dat = otra.login(ini.challenge); assert.strictEqual(B.bioAccion(Object.assign({ accion: 'bioLoginFin', empleadoId: '1058' }, dat)).ok, false); });
ok('origen falso se rechaza', () => assert.strictEqual(entrar('1058', a, { origin: 'https://falso.com' }).fin.ok, false));
ok('sin verificación biométrica se rechaza', () => assert.strictEqual(entrar('1058', a, { flags: 0x01 }).fin.ok, false));
ok('contador que retrocede se rechaza', () => { assert.ok(entrar('1058', a, { contador: 500 }).fin.ok); assert.strictEqual(entrar('1058', a, { contador: 100 }).fin.ok, false); });
ok('quien no tiene llave no recibe desafío', () => assert.strictEqual(B.bioAccion({ accion: 'bioLoginInicio', empleadoId: '1234' }).ok, false));

console.log('Bloqueo y revocación');
ok('tras varios fallos se bloquea', () => { for (let i = 0; i < 9; i++) entrar('1058', a, { alterar: true }); const r = B.bioAccion({ accion: 'bioLoginInicio', empleadoId: '1058' }); assert.strictEqual(r.ok, false); assert.ok(/intentos/i.test(r.error)); E.cache.clear(); });
ok('colaborador no quita la de otro', () => assert.strictEqual(B.bioAccion({ accion: 'bioQuitar', idToken: 'sesion-7', empleadoId: '1058' }).ok, false));
ok('admin quita la de otro y ya no entra', () => { const q = B.bioAccion({ accion: 'bioQuitar', idToken: 'sesion-1058', empleadoId: '7' }); assert.ok(q.ok && q.quitadas >= 1); assert.strictEqual(B.bioAccion({ accion: 'bioLoginInicio', empleadoId: '7' }).ok, false); });
ok('persona quita la suya', () => { const q = B.bioAccion({ accion: 'bioQuitar', idToken: 'sesion-1058' }); assert.ok(q.ok); assert.strictEqual(B.bioAccion({ accion: 'bioLoginInicio', empleadoId: '1058' }).ok, false); });
ok('al quitar se borra la llave y queda solo la constancia (LOPDP)', () => { const o = autenticador(); assert.ok(reg('7', o).fin.ok); const fila = E.filas.filter(f => f[0] === '7').pop(); assert.ok(fila[2]); B.bioAccion({ accion: 'bioQuitar', idToken: 'sesion-1058', empleadoId: '7' }); assert.strictEqual(fila[1], ''); assert.strictEqual(fila[2], ''); assert.strictEqual(fila[6], ''); assert.strictEqual(fila[7], 'NO'); assert.ok(fila[8] && fila[9], 'sin constancia'); });
ok('las llaves de personas inactivas se purgan', () => { const o = autenticador(); E.props.BIO_PILOTO = '9999,1058,7'; E.cache.clear(); const ini = B.bioAccion({ accion: 'bioRegistroInicio', idToken: 'sesion-9999' }); assert.ok(ini.ok); assert.ok(B.bioAccion(Object.assign({ accion: 'bioRegistroFin', idToken: 'sesion-9999', consentimiento: B.BIO_AVISO_VERSION }, o.registro(ini.challenge))).ok); const antes = E.filas.filter(f => f[7] !== 'NO' && f[0] === '9999').length; const n = B.bioPurgarInactivos(); assert.ok(n >= 1 && antes >= 1); assert.strictEqual(E.filas.filter(f => f[7] !== 'NO' && f[0] === '9999').length, 0); E.props.BIO_PILOTO = '1058,7'; E.cache.clear(); });
ok('sin piloto nadie entra', () => { E.props.BIO_PILOTO = ''; E.cache.clear(); assert.strictEqual(B.bioAccion({ accion: 'bioLoginInicio', empleadoId: '1058' }).ok, false); });
ok('el piloto también se lee de Firestore (configuracion/biometria)', () => { B.__fsPiloto = [{ stringValue: '1058' }]; E.cache.clear(); assert.strictEqual(B.bioHabilitado_('1058'), true); assert.strictEqual(B.bioHabilitado_('7'), false); });
ok('si Firestore falla, nadie entra', () => { B.__fsCodigo = 500; E.cache.clear(); assert.strictEqual(B.bioHabilitado_('1058'), false); B.__fsCodigo = 200; });

console.log('Matemática ECDSA');
ok('100 firmas reales válidas y 100 alteradas rechazadas', () => {
  const t0 = Date.now();
  for (let i = 0; i < 100; i++) {
    const { publicKey, privateKey } = crypto.generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
    const msg = crypto.randomBytes(40), h = Array.from(sha(msg)), der = Array.from(crypto.sign('sha256', msg, privateKey));
    const pub = B.bioLeerSpki_(Array.from(publicKey.export({ type: 'spki', format: 'der' }))), f = B.bioLeerFirmaDer_(der);
    assert.ok(B.bioVerificarEs256_(pub.x, pub.y, h, f.r, f.s), 'válida rechazada');
    const h2 = h.slice(); h2[5] ^= 4; assert.ok(!B.bioVerificarEs256_(pub.x, pub.y, h2, f.r, f.s), 'alterada aceptada');
  }
  console.log('    tiempo por verificación ≈', Math.round((Date.now() - t0) / 200), 'ms');
});
console.log(`\n${n} pruebas correctas${process.exitCode ? ' — HAY FALLOS' : ''}`);
