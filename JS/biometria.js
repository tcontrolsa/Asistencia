// =====================================================================
// Piloto de biometría (WebAuthn / passkeys): huella, rostro o bloqueo de pantalla del celular para confirmar la
// contraseña. La huella nunca sale del teléfono; el servidor (backend/apps_script/biometria.gs) solo guarda la
// llave pública y emite la misma sesión de Firebase de siempre. La contraseña sigue funcionando.
//   Biometria.disponible()          → ¿este celular puede usarla?
//   Biometria.tieneLocal(id)        → ¿este celular ya está activado para ese ID?
//   Biometria.registrar()           → crea la llave (exige haber confirmado la contraseña)
//   Biometria.entrar(id)            → abre la sesión con la huella { ok, error }
//   Biometria.quitar()              → quita la de esta persona
//   Biometria.pintarPerfil(el, id)  → tarjeta «Huella o rostro» del perfil (solo si el piloto la habilita)
// =====================================================================
(function () {
  const KEY = id => 'tcontrol_bio_' + id;
  const b64u = buf => btoa(String.fromCharCode.apply(null, new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const deb64u = s => { s = String(s).replace(/-/g, '+').replace(/_/g, '/'); while (s.length % 4) s += '='; return Uint8Array.from(atob(s), c => c.charCodeAt(0)); };
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const post = p => window.FirebaseBackend && window.FirebaseBackend._post ? window.FirebaseBackend._post(p) : Promise.resolve({ ok: false, error: 'Servicio no disponible.' });

  function soportado() {
    return !!(window.PublicKeyCredential && navigator.credentials && window.isSecureContext && typeof AuthenticatorAttestationResponse !== 'undefined' &&
      AuthenticatorAttestationResponse.prototype.getPublicKey && AuthenticatorAttestationResponse.prototype.getAuthenticatorData);
  }
  async function disponible() {
    try { return soportado() && await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable(); } catch (e) { return false; }
  }
  const tieneLocal = id => { try { return !!localStorage.getItem(KEY(id)); } catch (e) { return false; } };

  const usuario = () => (window.firebase && firebase.auth && firebase.auth().currentUser) || null;
  async function idToken() { const u = usuario(); return u ? u.getIdToken() : ''; }

  const mensajeDe = e => {
    const n = e && e.name;
    if (n === 'NotAllowedError' || n === 'AbortError') return 'Se canceló o se agotó el tiempo.';
    if (n === 'InvalidStateError') return 'Este celular ya está registrado.';
    if (n === 'SecurityError') return 'Este sitio no puede usar la biometría aquí.';
    return (e && e.message) || 'No se pudo usar la biometría.';
  };

  async function estado() {
    const t = await idToken();
    if (!t) return { ok: false, error: 'Sin sesión' };
    return post({ accion: 'bioEstado', idToken: t });
  }

  async function registrar() {
    const u = usuario();
    if (!u) return { ok: false, error: 'Primero confirma tu contraseña.' };
    try {
      const t = await u.getIdToken();
      const ini = await post({ accion: 'bioRegistroInicio', idToken: t });
      if (!ini || !ini.ok) return { ok: false, error: (ini && ini.error) || 'No se pudo iniciar.' };
      const cred = await navigator.credentials.create({
        publicKey: {
          challenge: deb64u(ini.challenge),
          rp: { id: ini.rpId, name: 'TCONTROL' },
          user: { id: deb64u(ini.userId), name: u.uid, displayName: ini.nombre || u.uid },
          pubKeyCredParams: [{ type: 'public-key', alg: -7 }],
          authenticatorSelection: { authenticatorAttachment: 'platform', userVerification: 'required', residentKey: 'discouraged', requireResidentKey: false },
          attestation: 'none', timeout: 60000,
          excludeCredentials: (ini.excluir || []).map(x => ({ type: 'public-key', id: deb64u(x) }))
        }
      });
      const r = cred.response;
      const fin = await post({
        accion: 'bioRegistroFin', idToken: t, credentialId: b64u(cred.rawId), clientDataJSON: b64u(r.clientDataJSON),
        authenticatorData: b64u(r.getAuthenticatorData()), publicKey: b64u(r.getPublicKey()), dispositivo: String(navigator.userAgent || '').slice(0, 120)
      });
      if (!fin || !fin.ok) return { ok: false, error: (fin && fin.error) || 'No se pudo guardar.' };
      try { localStorage.setItem(KEY(u.uid), b64u(cred.rawId)); } catch (e) { }
      return { ok: true };
    } catch (e) { return { ok: false, error: mensajeDe(e), cancelado: e && e.name === 'NotAllowedError' }; }
  }

  async function entrar(id) {
    id = String(id || '').trim();
    if (!id || !(await disponible())) return { ok: false, error: 'Este celular no admite biometría.' };
    try {
      const ini = await post({ accion: 'bioLoginInicio', empleadoId: id });
      if (!ini || !ini.ok) return { ok: false, error: (ini && ini.error) || 'No disponible.' };
      let ids = ini.credenciales || [];
      let local = ''; try { local = localStorage.getItem(KEY(id)) || ''; } catch (e) { }
      if (local && ids.indexOf(local) !== -1) ids = [local];
      const a = await navigator.credentials.get({
        publicKey: {
          challenge: deb64u(ini.challenge), rpId: ini.rpId, userVerification: 'required', timeout: 60000,
          allowCredentials: ids.map(x => ({ type: 'public-key', id: deb64u(x), transports: ['internal'] }))
        }
      });
      const r = a.response;
      const fin = await post({
        accion: 'bioLoginFin', empleadoId: id, credentialId: b64u(a.rawId), clientDataJSON: b64u(r.clientDataJSON),
        authenticatorData: b64u(r.authenticatorData), signature: b64u(r.signature)
      });
      if (!fin || !fin.ok || !fin.customToken) return { ok: false, error: (fin && fin.error) || 'No se pudo verificar.' };
      const abierto = window.SesionFirebase && await window.SesionFirebase.usarPermiso(fin.customToken, id);
      return abierto ? { ok: true } : { ok: false, error: 'No se pudo abrir la sesión.' };
    } catch (e) { return { ok: false, error: mensajeDe(e), cancelado: e && e.name === 'NotAllowedError' }; }
  }

  async function quitar() {
    const t = await idToken(), u = usuario();
    if (!t) return { ok: false, error: 'Primero confirma tu contraseña.' };
    const r = await post({ accion: 'bioQuitar', idToken: t });
    if (r && r.ok && u) { try { localStorage.removeItem(KEY(u.uid)); } catch (e) { } }
    return r || { ok: false, error: 'Sin respuesta.' };
  }

  // Tarjeta del perfil. Solo aparece si el celular la admite, hay sesión y el piloto está habilitado para esa persona.
  async function pintarPerfil(el, id) {
    if (!el) return;
    el.innerHTML = '';
    if (!(await disponible())) return;
    const est = await estado();
    if (!est || !est.ok || !est.habilitado) return;
    const dibujar = () => {
      const activo = tieneLocal(id);
      el.innerHTML = `<div style="border:1px solid #e2e8f0; border-radius:12px; padding:12px; background:#f8fafc;">
        <div style="font-size:12px; font-weight:700; color:#3b82f6; display:flex; align-items:center; gap:6px;"><i class="fas fa-fingerprint"></i> Huella o rostro <span style="font-weight:600; color:#b45309; background:#fffbeb; border-radius:6px; padding:1px 6px;">Piloto</span></div>
        <p style="margin:6px 0 8px; font-size:12px; color:#475569; line-height:1.4;">${activo ? 'Este celular está activado: puedes confirmar con tu huella, rostro o bloqueo de pantalla en vez de escribir la contraseña.' : 'Confirma con la huella, el rostro o el bloqueo de pantalla de este celular en vez de escribir la contraseña. Tu huella no sale del celular.'}</p>
        <button type="button" class="btn btn-sm ${activo ? 'btn-outline-danger' : 'btn-primary'}" data-bio-accion>${activo ? 'Quitar de este celular' : 'Activar en este celular'}</button>
        <div data-bio-msg style="min-height:16px; margin-top:6px; font-size:12px;"></div></div>`;
      const b = el.querySelector('[data-bio-accion]'), msg = el.querySelector('[data-bio-msg]');
      b.addEventListener('click', async () => {
        b.disabled = true; msg.style.color = '#475569'; msg.textContent = activo ? 'Quitando…' : 'Confirma con tu huella o rostro…';
        const r = activo ? await quitar() : await registrar();
        if (r.ok) { if (typeof window.mostrarToast === 'function') window.mostrarToast(activo ? 'Biometría quitada de este celular' : 'Listo: ya puedes confirmar con tu huella o rostro', 'success'); dibujar(); }
        else { b.disabled = false; msg.style.color = '#b91c1c'; msg.textContent = r.cancelado ? 'No se activó: se canceló la verificación.' : esc(r.error); }
      });
    };
    dibujar();
  }

  window.Biometria = { soportado, disponible, tieneLocal, registrar, entrar, quitar, estado, pintarPerfil };
})();
