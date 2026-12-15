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
  // LOPDP: versión del aviso que se acepta al activar (debe coincidir con BIO_AVISO_VERSION de backend/apps_script/biometria.gs)
  const AVISO_VERSION = '2026-12-15';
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

  // Aviso de privacidad y consentimiento (LOPDP). Devuelve true solo si la persona lo lee y lo acepta.
  function pedirConsentimiento() {
    return new Promise(resolve => {
      const prev = document.getElementById('tcBioConsent'); if (prev) prev.remove();
      const ov = document.createElement('div');
      ov.id = 'tcBioConsent';
      ov.style.cssText = 'position:fixed; inset:0; background:rgba(15,23,42,0.72); z-index:99990; display:flex; align-items:center; justify-content:center; padding:14px;';
      ov.innerHTML = `<div role="dialog" aria-modal="true" aria-labelledby="tcBioConsentT" style="background:#fff; border-radius:18px; width:100%; max-width:460px; max-height:92vh; display:flex; flex-direction:column; box-shadow:0 25px 50px -12px rgba(0,0,0,.3);">
        <div style="padding:16px 18px; border-bottom:1px solid #e2e8f0; display:flex; gap:10px; align-items:center;">
          <span style="width:36px; height:36px; border-radius:10px; background:#dcfce7; color:#15803d; display:flex; align-items:center; justify-content:center; font-size:17px; flex-shrink:0;"><i class="fas fa-fingerprint"></i></span>
          <div><div id="tcBioConsentT" style="font-weight:800; font-size:15px; color:#0f172a;">Huella o rostro: tus datos</div><div style="font-size:11.5px; color:#64748b;">Aviso de privacidad · LOPDP Ecuador</div></div>
        </div>
        <div style="padding:14px 18px; overflow-y:auto; font-size:12.5px; line-height:1.5; color:#334155; display:flex; flex-direction:column; gap:9px;">
          <div><b>¿Qué es?</b> Una forma <b>opcional</b> de confirmar que eres tú con el desbloqueo de tu celular, en lugar de escribir la contraseña.</div>
          <div><b>Tu huella o tu rostro no salen de tu celular.</b> Los verifica el teléfono; TCONTROL S.A. nunca los recibe ni los guarda.</div>
          <div><b>Lo que sí se guarda:</b> una llave pública (no permite reconstruir tu huella ni tu rostro), el modelo de tu celular, las fechas de activación y último uso, y la constancia de este consentimiento.</div>
          <div><b>Para qué:</b> solo para entrar a la app y confirmar tu contraseña en las pantallas que la piden. No se usa para marcar asistencia, evaluarte ni vigilarte, y no se comparte con terceros.</div>
          <div><b>Es voluntario.</b> Si no la activas, sigues entrando con tu contraseña, sin ninguna consecuencia.</div>
          <div><b>Puedes retirarla cuando quieras:</b> en Perfil → «Quitar de este celular», o pidiéndolo a Talento Humano. Al quitarla se borra la llave. Tus derechos de acceso, rectificación, eliminación y oposición se ejercen ante <b>Talento Humano de TCONTROL S.A.</b>, responsable de atender tus solicitudes.</div>
          <a href="javascript:void(0)" data-bio-aviso style="font-weight:700; color:#0284c7; font-size:12.5px;">Leer el aviso de privacidad completo</a>
          <label style="display:flex; gap:9px; align-items:flex-start; background:#f0fdf4; border:1px solid #bbf7d0; border-radius:10px; padding:10px; font-size:12.5px; color:#14532d; cursor:pointer;">
            <input type="checkbox" data-bio-ok style="margin-top:3px; width:18px; height:18px; flex-shrink:0;">
            <span>He leído esta información y <b>acepto</b> activar la huella o el rostro en este celular (Arts. 7 y 25 LOPDP).</span>
          </label>
        </div>
        <div style="padding:12px 18px; border-top:1px solid #e2e8f0; display:flex; gap:10px; justify-content:flex-end;">
          <button type="button" data-bio-no class="btn btn-outline-secondary">Cancelar</button>
          <button type="button" data-bio-si class="btn btn-primary" disabled>Aceptar y activar</button>
        </div></div>`;
      document.body.appendChild(ov);
      const cerrar = v => { ov.remove(); resolve(v); };
      const chk = ov.querySelector('[data-bio-ok]'), si = ov.querySelector('[data-bio-si]');
      chk.addEventListener('change', () => { si.disabled = !chk.checked; });
      si.addEventListener('click', () => { if (chk.checked) cerrar(true); });
      ov.querySelector('[data-bio-no]').addEventListener('click', () => cerrar(false));
      ov.querySelector('[data-bio-aviso]').addEventListener('click', () => { if (typeof window.abrirModalAvisoPrivacidad === 'function') window.abrirModalAvisoPrivacidad('biometria'); });
    });
  }

  async function registrar() {
    const u = usuario();
    if (!u) return { ok: false, error: 'Primero confirma tu contraseña.' };
    if (!(await pedirConsentimiento())) return { ok: false, error: 'No se activó: no aceptaste el aviso de privacidad.', cancelado: true };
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
        accion: 'bioRegistroFin', idToken: t, consentimiento: AVISO_VERSION, credentialId: b64u(cred.rawId), clientDataJSON: b64u(r.clientDataJSON),
        authenticatorData: b64u(r.getAuthenticatorData()), publicKey: b64u(r.getPublicKey()), dispositivo: String(navigator.userAgent || '').slice(0, 120)
      });
      if (!fin || !fin.ok) return { ok: false, error: (fin && fin.error) || 'No se pudo guardar.' };
      try { localStorage.setItem(KEY(u.uid), b64u(cred.rawId)); } catch (e) { }
      return { ok: true };
    } catch (e) {
      if (e && e.name === 'InvalidStateError') {
        // Este celular ya tiene su llave registrada y la app perdió la marca: se reconecta con una verificación en vez de crear otra
        const r = await entrar(u.uid);
        if (r && r.ok) return { ok: true, reconectado: true };
        return { ok: false, error: r && r.cancelado ? 'Se canceló la verificación.' : 'Este celular ya tenía la huella registrada y no se pudo reconectar. Pide a Talento Humano o a un administrador que la quite y vuelve a activarla.', cancelado: !!(r && r.cancelado) };
      }
      return { ok: false, error: mensajeDe(e), cancelado: e && e.name === 'NotAllowedError' };
    }
  }

  // El desafío del servidor tarda unos 4 s. Se pide en cuanto aparece el botón, para que al tocarlo salga la huella de inmediato.
  // El servidor lo acepta 180 s y una sola vez; aquí se usa como máximo a los 150 s.
  const PREVIO_MS = 150000;
  let previo = null;   // { id, en, promesa }
  function preparar(id) {
    id = String(id || '').trim();
    if (!id || !tieneLocal(id)) return;
    if (previo && previo.id === id && Date.now() - previo.en < PREVIO_MS) return;
    previo = { id, en: Date.now(), promesa: Promise.resolve(post({ accion: 'bioLoginInicio', empleadoId: id })).catch(() => null) };
  }
  async function desafio(id) {
    const p = previo && previo.id === id && Date.now() - previo.en < PREVIO_MS ? previo.promesa : null;
    previo = null;   // un desafío sirve una sola vez
    const ini = p ? await p : null;
    return ini && ini.ok ? ini : post({ accion: 'bioLoginInicio', empleadoId: id });
  }

  // Aviso mientras el servidor comprueba la firma (son varios segundos): sin esto parece que no pasó nada
  function avisar(texto) {
    const d = document.createElement('div');
    d.className = 'tc-aviso visible';
    d.setAttribute('role', 'status');
    d.style.zIndex = '2147483001';
    d.innerHTML = '<span class="tc-giro"></span><span></span>';
    d.lastChild.textContent = texto;
    document.body.appendChild(d);
    return () => d.remove();
  }

  async function entrar(id, para) {
    id = String(id || '').trim();
    if (!id || !(await disponible())) return { ok: false, error: 'Este celular no admite biometría.' };
    let quitarAviso = null;
    try {
      if (!(previo && previo.id === id)) quitarAviso = avisar('Preparando la huella…');
      const ini = await desafio(id);
      if (quitarAviso) { quitarAviso(); quitarAviso = null; }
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
      quitarAviso = avisar('Huella recibida. Verificando tu acceso…');
      const fin = await post({
        accion: 'bioLoginFin', empleadoId: id, para: para || '', credentialId: b64u(a.rawId), clientDataJSON: b64u(r.clientDataJSON),
        authenticatorData: b64u(r.authenticatorData), signature: b64u(r.signature)
      });
      if (!fin || !fin.ok || !fin.customToken) return { ok: false, error: (fin && fin.error) || 'No se pudo verificar.' };
      try { localStorage.setItem(KEY(id), b64u(a.rawId)); } catch (e) { }   // este celular reconoce su llave aunque se haya perdido la marca
      const abierto = window.SesionFirebase && await window.SesionFirebase.usarPermiso(fin.customToken, id);
      if (para === 'evaluacion') return fin.token ? fin : { ok: false, error: 'No se pudo verificar.' };   // la sesión de seguridad es un extra
      return abierto ? { ok: true } : { ok: false, error: 'No se pudo abrir la sesión.' };
    } catch (e) { return { ok: false, error: mensajeDe(e), cancelado: e && e.name === 'NotAllowedError' }; }
    finally { if (quitarAviso) quitarAviso(); setTimeout(() => preparar(id), 1500); }   // deja listo el siguiente intento
  }

  // Sin argumento quita la de la propia persona; con el ID de otra, solo lo permite el servidor a master y admin
  async function quitar(objetivo) {
    const t = await idToken(), u = usuario();
    if (!t) return { ok: false, error: 'Primero confirma tu contraseña.' };
    const otro = !!(objetivo && u && String(objetivo).trim() !== String(u.uid));
    const p = { accion: 'bioQuitar', idToken: t };
    if (otro) p.empleadoId = String(objetivo).trim();
    const r = await post(p);
    if (r && r.ok && u && !otro) { try { localStorage.removeItem(KEY(u.uid)); } catch (e) { } }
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

  // ---- «Usar huella o rostro» en las pantallas que piden la contraseña para ver datos (Desempeño, EPP, citas, exámenes, soporte, visitas)
  // Esas pantallas llaman a tokenEvaluacion con la contraseña. Aquí se les agrega un botón que manda una marca en lugar de la
  // contraseña; firebase_backend._post la detecta y pide la huella (tokenConHuella). El resto del código de cada pantalla no cambia.
  const MARCA = '__huella__';
  const CAMPOS_CLAVE = 'input[name="pin"], input[name="clave"][type="password"], #spPin, [data-ev="pin"] input[type="password"], [data-vs="pin"] input[type="password"], [data-pin] input[type="password"]';
  const idDe = input => {
    const ct = input.closest('form') || input.parentElement && input.parentElement.parentElement || document;
    const campo = ct.querySelector('input[name="id"]') || document.getElementById('spId');
    if (campo) return String(campo.value || '').trim();
    try { const s = JSON.parse(localStorage.getItem('SESSION_DATA') || 'null'); if (s && (s.id || s.empleadoId)) return String(s.id || s.empleadoId); } catch (e) { }
    try { const s = JSON.parse(localStorage.getItem('SUPERVISOR_SESSION') || 'null'); if (s && (s.id || s.empleadoId)) return String(s.id || s.empleadoId); } catch (e) { }
    return '';
  };
  async function tokenConHuella(id) {
    id = String(id || '').trim();
    if (!id) return { ok: false, error: 'Escribe tu ID para usar la huella.' };
    if (!tieneLocal(id)) return { ok: false, error: 'La huella no está activada en este celular. Actívala en tu perfil de la app o usa la contraseña.' };
    const r = await entrar(id, 'evaluacion');
    if (r && r.ok) return r;
    return { ok: false, error: (r && r.cancelado ? 'No se confirmó con la huella. Puedes escribir tu contraseña.' : (r && r.error) || 'No se pudo usar la huella.') };
  }
  function decorarClave(input) {
    if (!input || input.dataset.bio) return;
    input.dataset.bio = '1';
    const poner = async () => {
      const id = idDe(input);
      const hay = !!id && tieneLocal(id) && await disponible();
      let b = input._bioBtn;
      if (!hay) { if (b) b.hidden = true; return; }
      if (!b) {
        b = document.createElement('button');
        b.type = 'button';
        b.className = 'tc-bio-btn';
        b.style.cssText = 'display:block; width:100%; margin:6px 0 10px; padding:10px; border:1.5px solid #16a34a; border-radius:10px; background:#f0fdf4; color:#166534; font-size:14px; font-weight:700; cursor:pointer;';
        b.innerHTML = '<i class="fas fa-fingerprint"></i> Usar huella o rostro';
        b.addEventListener('click', () => {
          input.value = MARCA;
          const f = input.closest('form');
          if (f && f.requestSubmit) f.requestSubmit();
          else input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
          setTimeout(() => { if (input.value === MARCA) input.value = ''; }, 2500);   // si falla, no deja la marca en el campo
        });
        const caja = input.closest('.input-group') || input;
        // Si el campo está en una fila (campo + botón «Continuar»), el botón de huella va debajo de la fila:
        // dentro de ella aplastaba el campo de la contraseña hasta dejarlo inservible
        const fila = caja.parentNode;
        if (fila && fila !== document.body && getComputedStyle(fila).display === 'flex' && getComputedStyle(fila).flexDirection.indexOf('row') === 0 && fila.parentNode) {
          const cs = getComputedStyle(fila);
          if (cs.maxWidth && cs.maxWidth !== 'none') { b.style.maxWidth = cs.maxWidth; b.style.marginLeft = 'auto'; b.style.marginRight = 'auto'; }
          fila.parentNode.insertBefore(b, fila.nextSibling);
        } else caja.parentNode.insertBefore(b, caja.nextSibling);
        input._bioBtn = b;
      }
      b.hidden = false;
      preparar(id);
    };
    poner();
    const campoId = (input.closest('form') || document).querySelector('input[name="id"]') || document.getElementById('spId');
    if (campoId && !campoId.dataset.bioId) { campoId.dataset.bioId = '1'; campoId.addEventListener('input', poner); }
  }
  function revisarFormularios(raiz) {
    try { (raiz || document).querySelectorAll(CAMPOS_CLAVE).forEach(decorarClave); } catch (e) { }
  }
  if (typeof MutationObserver !== 'undefined') {
    const arrancar = () => {
      revisarFormularios();
      new MutationObserver(m => { if (m.some(x => x.addedNodes && x.addedNodes.length)) revisarFormularios(); }).observe(document.body, { childList: true, subtree: true });
    };
    if (document.body) arrancar(); else document.addEventListener('DOMContentLoaded', arrancar);
  }

  window.Biometria = { AVISO_VERSION, MARCA, tokenConHuella, soportado, disponible, tieneLocal, registrar, entrar, preparar, quitar, estado, pintarPerfil };
})();
