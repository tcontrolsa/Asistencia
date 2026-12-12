// Panel → Opciones adicionales → 6. Configuración del sistema (solo Administrador Master).
// Reemplaza a admin_config.html: ubicación y radio, horarios que usa la app, WhatsApp de soporte, contraseña del
// terminal del guardia y restablecimiento de contraseñas. Se guarda en configuracion/sistema (igual que antes) y la
// clave del guardia en las propiedades de Apps Script (nunca vuelve al navegador).
// Quedaron fuera los ajustes que la app no aplica: tolerancia de GPS (fija en el código), foto obligatoria, registro
// manual, marcación automática, hora de fin de jornada, modo mantenimiento, la entrada límite (nadie la lee) y el
// mensaje predeterminado de soporte (la app arma el suyo). El inicio de jornada (07:30) y la salida final (16:15) son
// fijos en todo el sistema (ReglasJornada, panel y servidor): aquí solo se muestran, no se editan.
(() => {
  const $ = id => document.getElementById(id);
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const toast = (m, t) => (typeof mostrarToast === 'function' ? mostrarToast(m, t) : alert(m));
  const FB = () => window.FirebaseBackend;
  const soyMaster = () => typeof window.esAdminMaster === 'function' && window.esAdminMaster();
  let cfg = null, cargado = false, guardando = false;

  const ESTILO_INPUT = 'width:100%; padding:9px 11px; border:1px solid #cbd5e1; border-radius:8px; font-size:13px;';
  const ESTILO_LABEL = 'font-size:11px; font-weight:700; color:#334155; display:block;';
  const tarjeta = (titulo, icono, color, cuerpo) => `<div class="opc-action-tile" style="display:block; margin-bottom:16px;">
    <h4 style="font-size:14.5px; font-weight:800; color:var(--g800); margin:0 0 12px 0;"><i class="fas ${icono}" style="color:${color}; margin-right:6px;"></i> ${titulo}</h4>${cuerpo}</div>`;

  function limpiarCoordenada(v) {
    const n = parseFloat(String(v ?? '').trim().replace(/[^\d.-]/g, ''));
    return Number.isFinite(n) ? Math.round(n * 1e6) / 1e6 : null;
  }

  function pintar() {
    const caja = $('cajaConfigSistema');
    if (!caja) return;
    if (!soyMaster()) { caja.innerHTML = '<p style="font-size:13px; color:#991b1b;">Esta sección es solo del Administrador Master.</p>'; return; }
    const u = (cfg && cfg.ubicacion) || {}, h = (cfg && cfg.horarios) || {}, o = (cfg && cfg.otras) || {};
    const campo = (id, rotulo, valor, tipo, extra) => `<div><label style="${ESTILO_LABEL}" for="${id}">${rotulo}</label><input id="${id}" type="${tipo || 'text'}" value="${esc(valor)}" ${extra || ''} style="${ESTILO_INPUT}"></div>`;
    caja.innerHTML =
      tarjeta('Ubicación de la empresa', 'fa-map-marker-alt', '#dc2626', `
        <div style="display:grid; grid-template-columns:1fr 1fr 1fr; gap:12px;">
          ${campo('sysLat', 'LATITUD', u.lat, 'text', 'placeholder="-0.128877"')}
          ${campo('sysLng', 'LONGITUD', u.lng, 'text', 'placeholder="-78.478967"')}
          ${campo('sysRadio', 'RADIO (METROS)', u.radio, 'number', 'min="10" max="1000"')}
        </div>
        <p style="font-size:11px; color:var(--g500); margin:8px 0 0;">Punto central de la empresa y distancia máxima para marcar «dentro». También la usa la validación del almuerzo.</p>
        <button type="button" class="btn" onclick="window.sysUsarMiUbicacion()" style="margin-top:10px; padding:8px 14px; font-size:12px; font-weight:700; border-radius:8px; border:1px solid #cbd5e1; background:#fff;"><i class="fas fa-location-dot"></i> Usar mi ubicación actual</button>`) +
      tarjeta('Horarios', 'fa-clock', '#2563eb', `
        <div style="display:grid; grid-template-columns:1fr 1fr 1fr; gap:12px;">
          <div><span style="${ESTILO_LABEL}">INICIO DE JORNADA</span><div style="padding:9px 11px; background:#f1f5f9; border-radius:8px; font-size:13px; font-weight:700; color:#475569;">07:30 <span style="font-weight:500; font-size:11px;">(fijo)</span></div></div>
          <div><span style="${ESTILO_LABEL}">SALIDA FINAL</span><div style="padding:9px 11px; background:#f1f5f9; border-radius:8px; font-size:13px; font-weight:700; color:#475569;">16:15 <span style="font-weight:500; font-size:11px;">(fijo)</span></div></div>
          ${campo('sysHoraAlmuerzo', 'LÍMITE DE ALMUERZO', h.hora_almuerzo, 'time')}
        </div>
        <p style="font-size:11px; color:var(--g500); margin:8px 0 0;">El inicio y la salida son iguales en todo el sistema (app, panel, rol y servidor) y no se cambian aquí. Con horario especial en la ficha de una persona rige el suyo.</p>
        <label style="display:flex; gap:8px; align-items:center; font-size:12.5px; margin-top:12px;"><input id="sysAlmuerzoActivo" type="checkbox" ${h.almuerzo_activo !== false ? 'checked' : ''}> Activar la hora límite de almuerzo (si está apagada, se elige a cualquier hora)</label>
        <p style="font-size:11px; color:var(--g500); margin:8px 0 0;">La tolerancia de atraso se cambia en «4. Operaciones &amp; Mantenimiento».</p>`) +
      tarjeta('Soporte técnico', 'fa-headset', '#0d9488', `
        <div style="max-width:380px;">
          ${campo('sysWhatsapp', 'WHATSAPP (CON CÓDIGO DE PAÍS, SIN +)', o.whatsapp_number, 'tel', 'placeholder="593..."')}
        </div>
        <p style="font-size:11px; color:var(--g500); margin:8px 0 0;">Es el número al que abre el botón de soporte del inicio de la app. El mensaje lo arma la app con el nombre, el área y el detalle del caso.</p>`) +
      `<div style="display:flex; justify-content:flex-end; margin-bottom:16px;">
        <button type="button" id="btnGuardarConfigSistema" class="btn btn-primary" onclick="window.sysGuardarConfig()" style="padding:10px 22px; font-size:12.5px; font-weight:700; border-radius:8px;" ${guardando ? 'disabled' : ''}><i class="fas fa-save"></i> ${guardando ? 'Guardando…' : 'Guardar cambios'}</button>
      </div>` +
      tarjeta('Contraseña del terminal del guardia', 'fa-shield-halved', '#dc2626', `
        <p id="sysEstadoClaveGuardia" style="font-size:12px; color:var(--g500); margin:0 0 10px;">Comprobando…</p>
        <div style="display:grid; grid-template-columns:1fr 1fr auto; gap:12px; align-items:end;">
          <div><label style="${ESTILO_LABEL}" for="sysClaveNueva">CLAVE NUEVA (MÍNIMO 8)</label><input id="sysClaveNueva" type="password" autocomplete="new-password" maxlength="64" style="${ESTILO_INPUT}"></div>
          <div><label style="${ESTILO_LABEL}" for="sysClaveRepetir">REPÍTELA</label><input id="sysClaveRepetir" type="password" autocomplete="new-password" maxlength="64" style="${ESTILO_INPUT}"></div>
          <button type="button" class="btn" onclick="window.sysCambiarClaveGuardia()" style="padding:10px 16px; font-size:12px; font-weight:700; border-radius:8px; border:none; background:#dc2626; color:#fff;"><i class="fas fa-key"></i> Cambiar</button>
        </div>
        <p style="font-size:11px; color:var(--g500); margin:8px 0 0;">Los terminales ya activos siguen funcionando; la clave nueva se pide al volver a activar uno. La clave no se muestra ni se guarda en el código.</p>`) +
      tarjeta('Restablecer contraseñas de todo el personal', 'fa-key', '#b91c1c', `
        <p style="font-size:12px; color:var(--g500); margin:0 0 10px;">Borra las contraseñas de todos los empleados para que cada uno cree la suya al entrar. La tuya se conserva.</p>
        <button type="button" class="btn" onclick="window.sysResetearContrasenas()" style="padding:10px 18px; font-size:12px; font-weight:700; border-radius:8px; border:none; background:#b91c1c; color:#fff;"><i class="fas fa-key"></i> Restablecer contraseñas de todos</button>`);
    estadoClave();
  }

  async function estadoClave() {
    const el = $('sysEstadoClaveGuardia');
    if (!el) return;
    try {
      const r = await FB()._servidor({ accion: 'estadoClaveTerminalGuardia' }, 30000, 1);
      el.textContent = r && r.ok
        ? (r.clavePropia ? 'Hay una clave propia definida. La clave antigua pública ya no sirve.' : 'Todavía se acepta la clave antigua, que es pública. Define una nueva.')
        : ((r && r.error) || 'No se pudo comprobar el estado.');
    } catch (e) { el.textContent = 'No se pudo comprobar el estado.'; }
  }

  window.cargarConfigSistema = async function () {
    if (!soyMaster()) { pintar(); return; }
    if (!cargado) { const c = $('cajaConfigSistema'); if (c) c.innerHTML = '<p style="font-size:12px; color:var(--g500);">Cargando…</p>'; }
    try {
      cfg = await FB().obtenerConfiguraciones();
      cargado = true;
    } catch (e) { toast('No se pudo leer la configuración: ' + e.message, 'error'); }
    pintar();
  };

  window.sysUsarMiUbicacion = function () {
    if (!navigator.geolocation) return toast('Este equipo no entrega ubicación', 'warning');
    navigator.geolocation.getCurrentPosition(
      p => { $('sysLat').value = p.coords.latitude.toFixed(6); $('sysLng').value = p.coords.longitude.toFixed(6); toast('Ubicación puesta en los campos. Revísala y guarda.', 'success'); },
      () => toast('No se pudo obtener la ubicación', 'error'), { enableHighAccuracy: true, timeout: 15000 });
  };

  window.sysGuardarConfig = async function () {
    if (guardando || !soyMaster() || !cfg) return;
    const lat = limpiarCoordenada($('sysLat').value), lng = limpiarCoordenada($('sysLng').value);
    const radio = parseInt($('sysRadio').value, 10);
    if (lat === null || lng === null || lat < -90 || lat > 90 || lng < -180 || lng > 180) return toast('Coordenadas inválidas', 'error');
    if (!Number.isInteger(radio) || radio < 10 || radio > 1000) return toast('El radio debe estar entre 10 y 1000 metros', 'error');
    const hs = { hora_almuerzo: $('sysHoraAlmuerzo').value };
    if (!/^\d{2}:\d{2}/.test(hs.hora_almuerzo || '')) return toast('Completa la hora límite de almuerzo', 'error');
    const wa = $('sysWhatsapp').value.replace(/\D/g, '');
    if (wa && (wa.length < 10 || wa.length > 15)) return toast('El WhatsApp debe tener entre 10 y 15 dígitos, con código de país', 'error');
    const nuevo = JSON.parse(JSON.stringify(cfg));   // se conserva todo lo demás tal cual
    nuevo.ubicacion = { ...(nuevo.ubicacion || {}), lat, lng, radio };
    nuevo.horarios = { ...(nuevo.horarios || {}), ...hs, almuerzo_activo: $('sysAlmuerzoActivo').checked };
    nuevo.otras = { ...(nuevo.otras || {}), whatsapp_number: wa };
    guardando = true; pintar();
    try {
      const r = await FB().guardarConfiguraciones({ configuraciones: JSON.stringify(nuevo) });
      if (r && r.error) throw new Error(r.error);
      cfg = nuevo; toast('Configuración guardada. Las personas la reciben al abrir la app.', 'success');
    } catch (e) { toast('No se pudo guardar: ' + e.message, 'error'); }
    guardando = false; pintar();
  };

  window.sysCambiarClaveGuardia = async function () {
    if (!soyMaster()) return;
    const a = $('sysClaveNueva'), b = $('sysClaveRepetir');
    if (a.value.length < 8) return toast('La clave debe tener al menos 8 caracteres', 'error');
    if (a.value !== b.value) return toast('Las dos claves no coinciden', 'error');
    if (!confirm('¿Cambiar la contraseña del terminal del guardia?\n\nLos terminales ya activos siguen funcionando. Quien vuelva a activar un terminal necesitará la clave nueva.')) return;
    try {
      const r = await FB()._servidor({ accion: 'cambiarClaveTerminalGuardia', clave: a.value }, 30000, 1);
      if (r && r.ok) { a.value = ''; b.value = ''; toast('Contraseña del terminal cambiada. Entrégala al guardia por un medio seguro.', 'success'); estadoClave(); }
      else toast((r && r.error) || 'No se pudo cambiar la clave', 'error');
    } catch (e) { toast('Error de comunicación: ' + e.message, 'error'); }
  };

  // Enlace directo (lo usa el botón «Configuración del sistema» de la app y la página antigua admin_config.html):
  // supervisor.html#config-sistema abre Opciones adicionales → 6. Configuración del sistema.
  (function enlaceDirecto() {
    if (location.hash !== '#config-sistema') return;
    let intentos = 0;
    const t = setInterval(() => {
      intentos++;
      const nav = $('navItemOpciones');
      if (typeof window.cambiarPanel === 'function' && typeof window.cambiarSeccionOpciones === 'function' && soyMaster() && nav && nav.style.display !== 'none') {
        clearInterval(t);
        window.cambiarPanel('opciones');
        window.cambiarSeccionOpciones('config');
        try { history.replaceState(null, '', location.pathname + location.search); } catch (e) { }
      } else if (intentos > 60) clearInterval(t);   // ~30 s: si no es Master o no hay sesión, no hace nada
    }, 500);
  })();

  window.sysResetearContrasenas = async function () {
    if (!soyMaster()) return;
    if (!confirm('ADVERTENCIA DE SEGURIDAD\n\n¿Seguro que quieres BORRAR las contraseñas de TODOS los empleados?\n\nCada uno tendrá que crear la suya la próxima vez que entre. Esta acción no se puede deshacer.')) return;
    if (prompt('Para confirmar escribe exactamente: BORRAR') !== 'BORRAR') return toast('Operación cancelada: el texto no es correcto', 'warning');
    try {
      const r = await FB().resetearPinesTodosLosEmpleados();
      if (r && r.ok) toast(r.mensaje || 'Contraseñas restablecidas', 'success');
      else toast((r && r.error) || 'No se pudieron restablecer las contraseñas', 'error');
    } catch (e) { toast('Error de comunicación: ' + e.message, 'error'); }
  };
})();
