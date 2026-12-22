/**
 * TCONTROL · Terminal del guardia → pestaña Permisos.
 * Muestra, en vivo, los permisos aprobados que cada persona compartió con guardianía (colección 'permisos_guardia',
 * la escribe JS/permisos.js). Solo quién y cuándo: nunca el tipo ni el motivo.
 */
(function () {
    'use strict';

    let cancelar = null;      // suscripción activa
    let dia = '';             // fecha de la suscripción
    let docs = null;          // null = cargando
    let fallo = false;
    let empleados = {};

    const hhmm = () => { const d = new Date(); return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };
    const activa = () => document.body.classList.contains('terminal-activa');

    function detener() {
        if (cancelar) { cancelar(); cancelar = null; }
        dia = ''; docs = null; fallo = false;
    }

    function suscribir() {
        if (!window.firebase || !firebase.auth().currentUser) return;
        const hoy = hoyStrLocal();
        if (cancelar && dia === hoy && !fallo) return;
        detener();
        dia = hoy;
        cancelar = firebase.firestore().collection('permisos_guardia').where('fechas', 'array-contains', hoy).onSnapshot(async snap => {
            const lista = snap.docs.map(d => d.data());
            try { empleados = await empleadosActivosGuardia(); } catch (e) { }
            docs = lista; fallo = false;
            pintar();
        }, err => { console.warn('[GUARDIA] Permisos no disponibles:', err); fallo = true; pintar(); });
    }

    function fila(p) {
        const emp = empleados[p.empleadoId] || { nombre: 'ID ' + p.empleadoId, foto_url: '' };
        const foto = convertirUrlDrive(emp.foto_url);
        const inicial = escapeHtml((emp.nombre || '?').charAt(0).toUpperCase());
        const cuando = p.modalidad !== 'HORAS' ? 'Todo el día'
            : p.regreso_pendiente ? `Desde las ${p.hora_desde}` : `De ${p.hora_desde} a ${p.hora_hasta}`;
        return `<div class="present-item">
            ${foto ? `<img class="present-photo" src="${escapeHtml(foto)}" alt="" data-foto="${escapeHtml(foto)}" style="cursor:pointer;" onerror="this.outerHTML='<div class=&quot;present-photo-placeholder&quot;>${inicial}</div>'">`
                : `<div class="present-photo-placeholder">${inicial}</div>`}
            <div class="present-info">
                <div class="present-name">${escapeHtml(emp.nombre)}</div>
                <div class="present-time">ID ${escapeHtml(p.empleadoId)} <span class="badge-permiso"><i class="fas fa-clock"></i> ${escapeHtml(cuando)}</span></div>
            </div>
        </div>`;
    }

    function pintar() {
        const cont = document.getElementById('permisosList');
        const num = document.getElementById('permisosNum');
        if (!cont) return;
        const ahora = hhmm();
        const porHoras = p => p.modalidad === 'HORAS';
        const enCurso = (docs || []).filter(p => !porHoras(p) || (p.hora_desde <= ahora && ahora < p.hora_hasta));
        const luego = (docs || []).filter(p => porHoras(p) && ahora < p.hora_desde).sort((a, b) => a.hora_desde.localeCompare(b.hora_desde));
        if (num) { num.textContent = enCurso.length; num.classList.toggle('hidden', !enCurso.length); }
        if (fallo) { cont.innerHTML = '<div class="empty-state"><i class="fas fa-wifi"></i><p>No se pudieron cargar los permisos.<br><small>Revise la conexión y vuelva a abrir la pestaña.</small></p></div>'; return; }
        if (!docs) { cont.innerHTML = '<div class="empty-state"><i class="fas fa-spinner fa-spin"></i><p>Cargando permisos…</p></div>'; return; }
        cont.innerHTML = `<h3 class="permisos-grupo">En curso ahora (${enCurso.length})</h3>`
            + (enCurso.length ? enCurso.map(fila).join('') : '<div class="empty-state"><i class="fas fa-check-circle"></i><p>No hay permisos en curso</p></div>')
            + (luego.length ? `<h3 class="permisos-grupo">Más tarde hoy (${luego.length})</h3>` + luego.map(fila).join('') : '');
    }

    function revisar() {
        if (!activa()) { if (cancelar) { detener(); pintar(); } return; }
        if (!cancelar || dia !== hoyStrLocal()) suscribir();
        pintar();
    }

    window.GuardiaPermisos = { abrir() { suscribir(); pintar(); }, _pintar: pintar };
    document.getElementById('permisosList')?.addEventListener('click', e => { const f = e.target.closest('[data-foto]'); if (f) showPhotoModal(f.dataset.foto); });
    if (window.firebase) firebase.auth().onAuthStateChanged(() => { detener(); revisar(); });
    // Pasa los permisos a «en curso» según la hora, cambia de día y apaga la escucha al salir
    setInterval(revisar, 30000);
})();
