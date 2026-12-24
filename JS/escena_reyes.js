// Escena «Reyes Magos» (1–6 de enero) del Inicio → Hoy: la sexta pieza del tablero es la estrella guía (con cola de cometa).
// Sale hacia el desierto, donde llegan los tres Reyes con regalos de energía (un panel solar, una batería y una lámpara).
// Los técnicos los reciben, conectan la batería a la caja de TCONTROL, cuelgan la lámpara y ponen el panel en el
// establo: se enciende todo, la estrella manda su luz al niño y los Reyes hacen reverencia.
// Usa tecnicoSvg(), cajaTcontrolSvg(), estrellaD() y LINEA_TECNICOS de index_core.js; estilos en CSS/escena_reyes.css.
const ESCENA_REYES = {
    primera: 2500, pausa: 14000,   // ms antes de la primera escena y entre una y otra
    fases: [['rm-pieza', 1700], ['rm-pan', 1300], ['rm-llega', 2800], ['rm-regalos', 2600], ['rm-instala', 3200], ['rm-enciende', 7500], ['rm-vuelve', 2600]]
};

// Sexta pieza del tablero: la estrella guía con su cola
function piezaReyesSvg() {
    return `<g class="ln-pieza ln-pieza-estrella ln-pieza-cometa" style="--n:5"><path class="pr-cola" d="M40 24Q24 30 6 31Q24 24 38 15z"/><path class="ln-estrella-p" d="${estrellaD(49, 21, 12, 5)}"/></g>`;
}

// Adornos de la fábrica: banderines morados y dorados y estrellitas que caen
function reyesFabricaSvg() {
    const cols = ['#a78bfa', '#fde047', '#f87171', '#34d399', '#e2e8f0'];
    const cuerda = Array.from({ length: 6 }, (_, i) => `M${i * 53.4} -27q26.7 14 53.4 0`).join('');
    const banderines = Array.from({ length: 24 }, (_, i) => {
        const f = (i % 4 + .5) / 4, x = Math.round(Math.floor(i / 4) * 53.4 + 53.4 * f), y = Math.round(-26 + 28 * f * (1 - f));
        return `<path d="M${x - 3} ${y}h6l-3 7z" fill="${cols[i % 5]}"/>`;
    }).join('');
    const estrellitas = Array.from({ length: 16 }, (_, i) => `<path class="na-copo" transform="translate(${(i * 79) % 310 + 5} -30)" d="${estrellaD(0, 0, 3, 1.3)}" style="fill:${i % 3 ? '#fde047' : '#e2e8f0'}; --t:${5 + (i % 4)}s; --d:${-(i % 9) * .7}s"/>`).join('');
    return `<g class="ln-navidad"><path class="na-cuerda" d="${cuerda}"/>${banderines}${estrellitas}</g>`;
}

// Un Rey Mago (mira a la derecha) con su regalo en la mano; el regalo se dibuja alrededor del origen de la mano (17, 64)
function reySvg(i, manto, forro, piel, barba, regalo) {
    const regalos = {
        panel: '<path d="M-7 -3L7 -6L9 -15L-5 -12Z" fill="#1d4ed8" stroke="#bfdbfe" stroke-width=".8"/><path d="M-3 -4.5L-1 -13M2 -5.3L4 -14M-6 -7.5L8 -10.5" stroke="#bfdbfe" stroke-width=".6"/>',
        bateria: '<rect x="-6" y="-13" width="12" height="12" rx="2" fill="#1f2937" stroke="#22c55e" stroke-width="1"/><rect x="-2" y="-15.5" width="4" height="2.6" rx=".6" fill="#94a3b8"/><path d="M.8 -11l-3.4 4.4h2.7l-1.1 4.4 4.4-5.2H1.8z" fill="#fde047"/>',
        lampara: '<rect x="-5" y="-1" width="10" height="3" rx="1" fill="#475569"/><path d="M0 -1V-9" stroke="#94a3b8" stroke-width="1.5"/><path d="M-5 -9H5L2.5 -17h-5z" fill="#fde047" stroke="#a16207" stroke-width=".8"/>'
    };
    return `<g class="rm-rey rm-r${i}" style="--o:${i}"><g class="rm-camina">
        <ellipse cx="1" cy="96" rx="13" ry="2.8" fill="rgba(0,0,0,.35)"/>
        <path d="M-8 54Q-19 72 -15 97L-9 97Z" fill="${forro}"/>
        <path d="M-10 97L-7 54Q1 48 9 54L12 97Z" fill="${manto}" stroke="rgba(0,0,0,.25)" stroke-width=".8"/>
        <rect x="-9.6" y="91" width="21" height="4" fill="#fbbf24"/><rect x="-8" y="68" width="17" height="3" fill="#fbbf24"/>
        <path d="M-5 54Q1 58 7 54" stroke="#fbbf24" stroke-width="2" fill="none"/>
        <circle cx="1" cy="42" r="7" fill="${piel}"/><path d="M-5 44Q1 57 8 44Q2 48 -5 44z" fill="${barba}"/>
        <circle cx="4.4" cy="41" r="1" fill="#1f2937"/>
        <path d="M-6 36L-7.500 27L-3 31L1 24L5 31L9.500 27L8 36Z" fill="#fbbf24" stroke="#a16207" stroke-width=".8" stroke-linejoin="round"/><circle cx="1" cy="30" r="1.1" fill="#dc2626"/>
        <path d="M6 56L16 64" stroke="${manto}" stroke-width="5" stroke-linecap="round"/><circle cx="17" cy="64" r="2.6" fill="${piel}"/>
        <g class="rm-regalo"><g transform="translate(17 64)">${regalos[regalo]}</g></g>
    </g></g>`;
}

// Camello en silueta (mira a la derecha), 44 × 32
function camelloSvg(x) {
    return `<g transform="translate(${x} 0)" fill="#17113d" stroke="#17113d">
        <path class="rm-pata p1" d="M12 19v12M29 19v12" stroke-width="2.4" stroke-linecap="round"/><path class="rm-pata p2" d="M17 20v11M24 20v11" stroke-width="2.4" stroke-linecap="round"/>
        <ellipse cx="20" cy="15" rx="12" ry="6.5" stroke="none"/><path d="M14 11q4-10 9-1z" stroke="none"/><path d="M29 13q7-3 7-11l5 1.500v3.500l-3 .5q-.5 6-6 9.500z" stroke="none"/>
        <path d="M8 13q-4 2-3 9" fill="none" stroke-width="1.500" stroke-linecap="round"/><path d="M14 12q4-4 9 0v5h-9z" fill="#7c3aed" stroke="none" opacity=".75"/>
    </g>`;
}

// Escena nocturna del desierto: dunas, caravana lejana, los tres Reyes, el establo y los tres técnicos
function escenaReyesSvg() {
    const estrellas = Array.from({ length: 24 }, (_, i) => `<circle class="na-luz" cx="${(i * 43 + 7) % 316 + 2}" cy="${-24 + (i * 29) % 58}" r="${i % 3 ? .9 : 1.4}" fill="#fff" style="--d:${(i % 7) * .35}s"/>`).join('');
    const brillos = [[240, 40, 0], [286, 34, .5], [224, 70, 1], [300, 66, 1.5], [262, 20, 2], [250, 52, .8]].map(([x, y, d]) => `<path class="rm-brillo" transform="translate(${x} ${y})" d="${estrellaD(0, 0, 3.4, 1.4)}" style="--d:${d}s"/>`).join('');
    const camino = 'M183 84Q205 99 228 96';
    const reyes = [
        reySvg(0, '#7c3aed', '#5b21b6', '#e8b48c', '#f8fafc', 'panel'),
        reySvg(1, '#dc2626', '#991b1b', '#c68a5e', '#3f2a14', 'bateria'),
        reySvg(2, '#0f766e', '#115e59', '#7a4a2b', '#0f172a', 'lampara')
    ].join('');
    return `<g class="esc-reyes">
        <defs>
            <linearGradient id="rmCielo" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#050a20"/><stop offset=".62" stop-color="#26286a"/><stop offset="1" stop-color="#6b3b78"/></linearGradient>
            <radialGradient id="rmHalo"><stop offset="0" stop-color="#fef08a" stop-opacity=".95"/><stop offset="1" stop-color="#fde047" stop-opacity="0"/></radialGradient>
            <linearGradient id="rmHaz" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fef08a" stop-opacity=".75"/><stop offset="1" stop-color="#fef08a" stop-opacity=".08"/></linearGradient>
            <linearGradient id="rmCola" x1="1" y1="0" x2="0" y2="0"><stop offset="0" stop-color="#fde047" stop-opacity=".9"/><stop offset="1" stop-color="#fde047" stop-opacity="0"/></linearGradient>
        </defs>
        <rect x="-4" y="-30" width="328" height="144" fill="url(#rmCielo)"/>
        ${estrellas}
        <path d="M-4 80Q40 62 100 76T220 70T324 78V100H-4z" fill="#2a2058"/>
        <g class="rm-caravana" transform="translate(0 0)"><g transform="translate(0 62) scale(.5)">${camelloSvg(0)}${camelloSvg(56)}${camelloSvg(112)}</g></g>
        <path d="M-4 90Q70 80 150 91T324 86V100H-4z" fill="#3c2e66"/>
        <rect x="-4" y="97" width="328" height="17" fill="#54446f"/><path d="M-4 97.5H324" stroke="#7b6a96" stroke-width="1.2"/>
        <g class="rm-pesebre" transform="translate(178 0)">
            <rect class="ar-fondo" x="46" y="56" width="78" height="41"/>
            <ellipse class="ar-ox" cx="61" cy="86" rx="10" ry="7"/><circle class="ar-ox" cx="51" cy="80" r="4.4"/><path class="ar-ox" d="M47 77l-3-5 5 2zM55 76l2-5 2 5z"/>
            <ellipse class="ar-burro" cx="109" cy="86" rx="9" ry="6.5"/><circle class="ar-burro" cx="118" cy="80" r="4"/><path class="ar-burro" d="M115 77l-1-8 4 6zM121 77l3-7 1 8z"/>
            <rect class="ar-poste" x="42" y="50" width="6" height="47"/><rect class="ar-poste" x="122" y="50" width="6" height="47"/>
            <path class="ar-techo" d="M32 56L85 28l53 28z"/><path class="ar-paja" d="M44 53l41-22M58 55l27-15M126 53L85 31M112 55L85 40"/>
            <ellipse class="ar-heno" cx="85" cy="96" rx="36" ry="4"/>
            <path class="ar-cuna" d="M71 89h28l-4 8H75z"/><ellipse class="ar-paja-cuna" cx="85" cy="89" rx="12" ry="2.5"/>
            <circle class="rm-aureola" cx="85" cy="86" r="15" fill="url(#rmHalo)"/>
            <ellipse class="ar-pañal" cx="85" cy="88" rx="6" ry="3"/><circle class="ar-piel" cx="85" cy="85" r="3.6"/>
            <path class="ar-maria" d="M54 97q0-17 9-20 9 3 9 20z"/><circle class="ar-piel" cx="63" cy="74" r="4.4"/><path class="ar-velo" d="M57 76q6-12 12 0q-2 2-6 2t-6-2z"/>
            <path class="ar-jose" d="M98 97q0-20 9-24 9 4 9 24z"/><circle class="ar-piel" cx="107" cy="70" r="4.4"/><path class="ar-barba" d="M103 71q4 7 8 0z"/><path class="ar-baston" d="M118 97V64"/>
            <g transform="translate(16 0)"><ellipse class="ar-oveja" cx="26" cy="92" rx="7" ry="5"/><circle class="ar-cabeza-oveja" cx="19" cy="91" r="2.8"/><path class="ar-pata-oveja" d="M22 96v3M30 96v3"/></g>
        </g>
        <path class="rm-haz" d="M259 2L267 2L277 90L249 90z" fill="url(#rmHaz)"/>
        <g class="rm-lampara"><path d="M212 56V62" stroke="#94a3b8" stroke-width="1.2"/><circle class="rm-lampara-halo" cx="212" cy="67" r="11" fill="url(#rmHalo)"/><path class="rm-bombilla" d="M208 63h8l-2 8h-4z"/></g>
        <g class="rm-panel"><path d="M281 43L305 40L307 50L283 53Z" fill="#1d4ed8" stroke="#bfdbfe" stroke-width=".9"/><path d="M287 42.200L289 52M293 41.500L295 51.500M299 40.800L301 51M282 48L306 45" stroke="#93c5fd" stroke-width=".6"/><path class="rm-destello-panel" d="M283 52L305 41"/></g>
        <path class="ar-cable" d="${camino}" pathLength="100"/><path class="ar-flujo" d="${camino}" pathLength="100"/>
        <g class="rm-bateria"><rect x="160" y="60" width="16" height="9" rx="1.800" fill="#1f2937" stroke="#22c55e" stroke-width="1"/><rect x="164" y="57.500" width="8" height="2.600" rx=".6" fill="#94a3b8"/><path d="M168.500 61l-3.400 4.600h2.800l-1 3 4-5h-2.800z" fill="#fde047"/></g>
        <g class="rm-estrella">
            <path class="rm-cola" d="M255 -2Q215 -14 160 -22Q214 -4 252 -9z" fill="url(#rmCola)"/>
            <circle class="rm-halo" cx="263" cy="-6" r="22" fill="url(#rmHalo)"/>
            <circle class="rm-onda" cx="263" cy="-6" r="6"/>
            <path class="rm-estrella-p" d="${estrellaD(263, -6, 12, 5)}"/>
        </g>
        <g class="rm-brillos">${brillos}</g>
        ${reyes}
        ${tecnicoSvg(LINEA_TECNICOS[0], 0, 'y0')}
        ${tecnicoSvg(LINEA_TECNICOS[1], 1, 'y1', cajaTcontrolSvg())}
        ${tecnicoSvg(LINEA_TECNICOS[2], 2, 'y2')}
    </g>`;
}
