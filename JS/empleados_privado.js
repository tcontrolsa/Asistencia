/**
 * TCONTROL · Datos privados de la ficha del empleado (seguridad etapa 3)
 *
 * La colección `empleados` se puede leer sin sesión (la app necesita nombre, área y foto antes de ingresar).
 * Lo que no debe estar a la vista de cualquiera vive en `empleados_privado/{id}`, que solo lee la propia
 * persona y los gestores (master, administrador y supervisor):
 *   - id_dispositivo : enlace al rol de pagos (SharePoint)
 *   - baseLat/baseLng: base de la persona para el modo campo
 *
 * Mientras `SOLO_PRIVADO` sea false, esos campos se siguen escribiendo también en la ficha pública (así se
 * puede volver atrás); al borrarlos de `empleados` se pasa a true y dejan de escribirse allí.
 * Todas las lecturas hacen respaldo: si no hay sesión o la lectura falla, devuelven {} y se usa la ficha.
 */
(function () {
  'use strict';
  const COL = 'empleados_privado';
  const CAMPOS = ['id_dispositivo', 'baseLat', 'baseLng'];
  const SOLO_PRIVADO = false;
  const VIGENCIA_MS = 5 * 60 * 1000;
  let cacheTodos = null, cacheTodosEn = 0;

  const fs = () => (window.firebase && window.firebase.firestore) ? window.firebase.firestore() : null;
  const uid = () => { try { return window.firebase.auth().currentUser ? window.firebase.auth().currentUser.uid : ''; } catch (e) { return ''; } };
  const lleno = v => v !== undefined && v !== null && v !== '';
  const espera = ms => new Promise(r => setTimeout(r, ms));

  // Datos privados de la propia persona (solo con su sesión de Firebase abierta)
  async function propio(id) {
    id = String(id || '').trim();
    const f = fs();
    if (!f || !id || uid() !== id) return {};
    try { const d = await f.collection(COL).doc(id).get(); return d.exists ? (d.data() || {}) : {}; }
    catch (e) { return {}; }
  }

  // Todos (solo gestores). Espera unos segundos a que abra la sesión, porque el panel pide la lista al entrar.
  async function todos(forzar) {
    const f = fs();
    if (!f) return {};
    if (!forzar && cacheTodos && Date.now() - cacheTodosEn < VIGENCIA_MS) return cacheTodos;
    for (let i = 0; i < 16 && !uid(); i++) await espera(500);
    if (!uid()) return {};
    try {
      const snap = await f.collection(COL).get();
      const mapa = {};
      snap.forEach(d => { mapa[d.id] = d.data() || {}; });
      cacheTodos = mapa; cacheTodosEn = Date.now();
      return mapa;
    } catch (e) { return {}; }
  }

  // Copia a `obj` los campos privados que tengan valor (la ficha pública queda como respaldo)
  function mezclar(obj, priv) {
    if (!obj || !priv) return obj;
    CAMPOS.forEach(k => { if (lleno(priv[k])) obj[k] = priv[k]; });
    return obj;
  }

  function separar(datos) {
    const publico = {}, privado = {};
    Object.keys(datos || {}).forEach(k => { (CAMPOS.indexOf(k) !== -1 ? privado : publico)[k] = datos[k]; });
    return { publico, privado };
  }

  // Lo que va a la ficha pública: todo, salvo los campos privados cuando ya viven solo en empleados_privado
  function paraFicha(datos) {
    if (!SOLO_PRIVADO) return datos;
    return separar(datos).publico;
  }

  // Guarda en empleados_privado (fusiona). Devuelve false si las reglas o la sesión no lo permiten.
  async function guardar(id, campos) {
    id = String(id || '').trim();
    const f = fs();
    const limpio = {};
    CAMPOS.forEach(k => { if (campos && campos[k] !== undefined) limpio[k] = campos[k]; });
    if (!f || !id || !Object.keys(limpio).length) return false;
    try { await f.collection(COL).doc(id).set(limpio, { merge: true }); cacheTodos = null; return true; }
    catch (e) { console.warn('[empleados_privado] No se pudo guardar:', e && (e.code || e.message) || e); return false; }
  }

  // Avisa cuando hay una sesión de Firebase abierta (ya sea guardada o recién confirmada)
  function alAbrirSesion(cb) {
    let intentos = 0;
    const listo = () => {
      try {
        if (window.firebase && window.firebase.apps && window.firebase.apps.length) {
          window.firebase.auth().onAuthStateChanged(u => { if (u) { try { cb(u); } catch (e) { } } });
          return;
        }
      } catch (e) { }
      if (++intentos < 80) setTimeout(listo, 500);
    };
    listo();
  }

  window.EmpPrivado = { CAMPOS, propio, todos, mezclar, separar, paraFicha, guardar, alAbrirSesion };
})();
