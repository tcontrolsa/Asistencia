// Línea de producción del Inicio → Hoy («tablero que se arma sobre la banda») y sus escenas de fiesta.
// Se separó de index_core.js para poder usarla también en la vista previa del panel (escena_vista_previa.html).
// Las escenas (Navidad aquí; Años viejos y Reyes en escena_*.js) se eligen con el calendario de escenas_inicio.js.
// Línea de producción del Inicio: un tablero eléctrico que se arma sobre la banda conforme avanza la jornada
const LINEA_PIEZAS = ['Gabinete', 'Placa de montaje', 'Protecciones', 'Cableado', 'Puerta y pilotos'];
const LINEA_UMBRAL = [0, 15, 35, 60, 82];   // % de la jornada en que entra cada pieza
// En Navidad el tablero lleva una sexta pieza: la estrella que luego se coloca en el árbol
const piezasLinea = () => { const e = escenaHoy(); return e === 'navidad' ? [...LINEA_PIEZAS, 'Estrella de Navidad'] : esFiestaAnio() ? [...LINEA_PIEZAS, 'Palanca de año nuevo'] : esFiestaReyes() ? [...LINEA_PIEZAS, 'Estrella de Oriente'] : LINEA_PIEZAS; };
const umbralesLinea = () => (esFiestaNavidad() || esFiestaAnio() || esFiestaReyes()) ? [...LINEA_UMBRAL, 92] : LINEA_UMBRAL;

// Avance: desde la entrada hasta la hora de salida del horario propio. Con la salida marcada, el tablero queda listo.
function estadoLinea(d) {
    const min = v => { const m = /^(\d{1,2}):(\d{2})/.exec(v || ''); return m ? Number(m[1]) * 60 + Number(m[2]) : null; };
    const ent = min(d.desde);
    if (d.modo === 'espera' || ent === null) return { pct: 0, piezas: 0, texto: d.modo === 'pausa' ? 'Línea en pausa' : 'Marca tu entrada para encender la línea' };
    if (d.modo === 'listo') return { pct: 100, piezas: umbralesLinea().length, texto: '¡Tablero terminado y entregado!' };
    const ahora = new Date();
    const hasta = min(d.hasta) ?? (ahora.getHours() * 60 + ahora.getMinutes());
    const pct = Math.max(0, Math.min(100, Math.round((hasta - ent) * 100 / Math.max(60, d.meta - ent))));
    const piezas = umbralesLinea().filter(u => pct >= u).length;
    const texto = d.modo === 'pausa' ? 'Línea en pausa' : pct >= 100 ? 'Tablero completo: registra tu salida' : 'Armando: ' + piezasLinea()[piezas - 1].toLowerCase();
    return { pct, piezas, texto };
}

// Tres técnicos que se turnan: cada etapa del armado la hace uno, con su herramienta; los demás esperan atrás
const LINEA_TECNICOS = [{ casco: '#facc15', base: 112, piel: '#e8b48c' }, { casco: '#f8fafc', base: 160, piel: '#b9794d' }, { casco: '#38bdf8', base: 208, piel: '#e8b48c', coleta: true }];
const LINEA_TURNO = [null, [0, 'guiar'], [0, 'placa'], [1, 'destornillador'], [2, 'cable'], [0, 'taladro'], [1, 'guiar']];   // según piezas puestas

function tecnicoSvg(tec, i, arbol, extra) {
    const pierna = c => `<g class="tc-pierna ${c}"><path class="tc-pantalon" d="M-4.5 72h9l-1 23h-7z"/><path class="tc-bota" d="M-5 93h9q4 0 4 4h-13z"/></g>`;
    const raiz = arbol ? `<g class="tec-arbol tec-${arbol}" style="--o:${i}">` : `<g class="ln-tec" data-i="${i}" data-x="${tec.base}" style="transform: translate(${tec.base}px, 94px) scale(.96) translate(0px, -94px)">`;
    return `${raiz}<g class="tc-lado"><g class="tc-cuerpo" style="--o:${i}">
        <ellipse class="tc-sombra" cx="1" cy="95" rx="15" ry="3"/>
        <g class="tc-brazo-atras"><path class="tc-manga-atras" d="M-5 54l-4 11 5 8"/></g>
        ${pierna('atras')}${pierna('delante')}
        <path class="tc-camisa" d="M-10 74l-1-20q1-8 11-8t11 8l-1 20z"/>
        <path class="tc-chaleco" d="M-10 72v-18q1-6 6-7l3 8 5-8q6 2 6 8v17z"/>
        <path class="tc-reflejo" d="M-10 62h20M-10 67h20"/>
        <rect class="tc-cinturon" x="-10" y="71" width="20" height="4" rx="1"/><rect class="tc-bolsa" x="-9" y="73" width="6" height="7" rx="1"/>
        <rect class="tc-piel" x="-2" y="42" width="6" height="6" style="fill:${tec.piel}"/>
        <g class="tc-cabeza">
            ${tec.coleta ? `<path class="tc-pelo" d="M-6 34q-9 1-9 11q1 6 5 7q-2-6 1-9q3-3 4-5z"/>` : `<path class="tc-pelo" d="M-6 36q-2 6 0 10l3-2z"/>`}
            <path class="tc-piel" style="fill:${tec.piel}" d="M-6 37q0-9 8-9t8 9l2 3-2 1q-1 6-7 6-9 0-9-10z"/>
            <circle class="tc-oreja" cx="-1" cy="38" r="2" style="fill:${tec.piel}"/><circle class="tc-ojo" cx="6" cy="36.5" r="1.1"/>
            <path class="tc-trazo" d="M4 33.5h4M5 43q2 1 3 0"/>
            <path class="tc-casco" style="fill:${tec.casco}" d="M-9 33q0-11 11-11t10 11z"/><rect class="tc-casco" style="fill:${tec.casco}" x="-10" y="32" width="25" height="2.6" rx="1.3"/>
            <path class="tc-brillo" d="M-5 28q3-4 8-4"/>
        </g>
        <g class="tc-brazo">
            <path class="tc-manga" d="M2 53l7 12"/>
            <g class="tc-ante">
                <path class="tc-manga" d="M9 65l11-3"/><circle class="tc-mano" cx="21" cy="62" r="3" style="fill:${tec.piel}"/>
                <g class="h h-placa"><rect x="20" y="52" width="13" height="18" rx="1.5"/><path d="M23 56h7M23 61h7M23 66h7"/></g>
                <g class="h h-destornillador"><rect x="21" y="60" width="8" height="4.5" rx="2"/><path d="M29 62.2h10"/></g>
                <g class="h h-cable"><circle cx="23" cy="68" r="6"/><circle cx="23" cy="68" r="3.5"/><path d="M25 61q8-6 14 1"/></g>
                <g class="h h-taladro"><path class="tl-cuerpo" d="M19 56h13v7h-6l-2 8h-5l2-9z"/><path class="tl-broca" d="M32 59.5h8"/></g>
                <g class="h h-estrella"><path d="${estrellaD(27, 49, 10, 4.2)}"/></g>
                <g class="h h-enchufe"><rect x="20" y="58" width="8" height="9" rx="1.6"/><path d="M28 60.5h4M28 64.5h4"/></g>
                <g class="h h-palanca"><rect x="17" y="61" width="11" height="4.5" rx="1.6"/><path d="M22.5 61V48"/><circle cx="22.5" cy="46" r="3.4"/></g>
                <g class="h h-lampara"><g transform="translate(21 62)"><rect x="-5" y="-1" width="10" height="3" rx="1"/><path d="M0 -1V-9"/><path d="M-5 -9H5L2.500 -17h-5z"/></g></g>
                <g class="h h-bateria"><g transform="translate(21 62)"><rect x="-6" y="-13" width="12" height="12" rx="2"/><rect x="-2" y="-15.500" width="4" height="2.600" rx=".6"/><path d="M.8 -11l-3.400 4.400h2.700l-1.100 4.400 4.400-5.200H1.800z"/></g></g>
                <g class="h h-panel"><g transform="translate(21 62)"><path d="M-7 -3L7 -6L9 -15L-5 -12Z"/><path d="M-3 -4.500L-1 -13M2 -5.300L4 -14M-6 -7.500L8 -10.500"/></g></g>
                <g class="h h-bengala"><path class="bg-palo" d="M21 63L33 47"/><g class="bg-chispas"><path d="M33 47v-6M33 47l5-4M33 47l6 1M33 47l-5-4M33 47l4 5"/></g></g>
                <g class="tc-chispa"><path d="M42 58l4-4M43 61h6M42 64l4 4M39 55l1-5"/></g>
            </g>
        </g>
    </g></g>${extra || ''}</g>`;
}

// Estrella de cinco puntas centrada en (cx, cy): R punta, r hueco
function estrellaD(cx, cy, R, r) {
    let d = '';
    for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, k = i % 2 ? r : R; d += (i ? 'L' : 'M') + (cx + k * Math.cos(a)).toFixed(1) + ' ' + (cy + k * Math.sin(a)).toFixed(1); }
    return d + 'z';
}

// Fondo del taller: techo, engranajes, tablero de mando, operarios y brazo robótico (quedan detrás de la banda)
function lineaTallerSvg() {
    const engrane = (x, y, r, clase) => `<g class="ln-engrane ${clase || ''}" style="transform-origin:${x}px ${y}px"><circle class="ln-diente" cx="${x}" cy="${y}" r="${r}"/><circle cx="${x}" cy="${y}" r="${r - 3}"/><circle class="ln-eje" cx="${x}" cy="${y}" r="${Math.max(2, r / 4)}"/></g>`;
    const agrandar = (x, k, contenido) => `<g transform="translate(${x} 94) scale(${k}) translate(${-x} -94)">${contenido}</g>`;
    const lampara = (x, n) => `<g class="ln-lampara" style="--o:${n}"><path class="ln-luz" d="M${x - 5} -5L${x - 26} 60h52L${x + 5} -5z"/><path class="ln-cordon" d="M${x} -20v11"/><path class="ln-pantalla-l" d="M${x - 8} -4q0-7 8-7t8 7z"/></g>`;
    const ahora = new Date(), giroH = (ahora.getHours() % 12) * 30 + ahora.getMinutes() / 2, giroM = ahora.getMinutes() * 6;
    return `
        <path class="ln-techo" d="M0 30l26-13v13l26-13v13l26-13v13l26-13v13h112v-13l26 13v-13l26 13v-13l26 13v-13l26 13"/>
        ${lampara(108, 0)}${lampara(204, 1)}
        ${engrane(22, 30, 15)}${engrane(45, 48, 10, 'inv')}${engrane(303, 22, 12, 'inv')}
        <g class="ln-reloj"><circle cx="158" cy="8" r="11"/><path id="lnHora" d="M158 8v-6" style="transform-origin:158px 8px; transform: rotate(${giroH}deg)"/><path id="lnMinuto" d="M158 8v-9" style="transform-origin:158px 8px; transform: rotate(${giroM}deg)"/></g>
        <g class="ln-peaton"><g class="ln-paso">
            <path class="ln-pierna a" style="transform-origin:0px 80px" d="M0 80v14"/><path class="ln-pierna b" style="transform-origin:0px 80px" d="M0 80v14"/>
            <path class="ln-overol" d="M-7 82V66q0-6 7-6t7 6v16z"/><circle class="ln-piel" cx="0" cy="53" r="6"/><path class="ln-casco amarillo" d="M-8 52q0-9 8-9t8 9z"/>
            <rect class="ln-paquete" x="2" y="64" width="15" height="12" rx="1.5"/><path class="ln-cinta-p" d="M9.5 64v12"/><path class="ln-manga" d="M-2 66l7 9h6"/>
        </g></g>
        <g class="ln-vapor"><circle cx="63" cy="40" r="3"/><circle cx="68" cy="40" r="4"/><circle cx="72" cy="40" r="3"/></g>
        <g transform="translate(66 94) scale(1.22) translate(-66 -94)"><g class="ln-mando">
            <rect x="52" y="50" width="28" height="44" rx="3"/><rect class="ln-pantalla" x="56" y="54" width="20" height="13" rx="2"/>
            <path class="ln-onda" d="M57 61h4l2-4 3 7 2-5 2 2h5"/>
            <circle class="ln-led a" cx="59" cy="74" r="2.2"/><circle class="ln-led b" cx="66" cy="74" r="2.2"/><circle class="ln-led c" cx="73" cy="74" r="2.2"/>
            <path class="ln-rejilla" d="M57 81h18M57 85h18M57 89h18"/>
        </g></g>
        <g transform="translate(266 94) scale(1.35) translate(-266 -94)"><g class="ln-robot">
            <rect x="254" y="82" width="24" height="12" rx="2"/>
            <g class="ln-robot-brazo" style="transform-origin:266px 82px"><path d="M266 82l6-32-28-6"/><circle cx="272" cy="50" r="4"/><circle cx="266" cy="82" r="5"/><path class="ln-pinza" d="M244 44l-7 3M244 44l-3 8"/></g>
            <g class="ln-chispas"><path d="M236 52l-6 3M238 56l-2 7M242 55l3 6M234 49l-7-2"/></g>
        </g></g>`;
}

// Festejo al completar la jornada: cohetes, globos y confeti
function fiestaSvg() {
    const colores = ['#fde047', '#38bdf8', '#4ade80', '#fb7185', '#c084fc', '#fb923c'];
    const confeti = Array.from({ length: 60 }, (_, i) => `<rect class="fi-confeti" x="${(i * 47) % 312 + 4}" y="-30" width="4" height="7" rx="1" fill="${colores[i % 6]}" style="--t:${2 + (i % 5) * .35}s; --d:${-(i % 9) * .37}s"/>`).join('');
    const cohete = (x, y, c, d) => `<g transform="translate(${x} ${y})"><g class="fi-cohete" style="--d:${d}s" stroke="${c}"><path d="M0-6v-9M0 6v9M-6 0h-9M6 0h9M-4-4l-7-7M4-4l7-7M-4 4l-7 7M4 4l7 7"/></g></g>`;
    const globo = (x, c, d) => `<g class="fi-globo" style="--d:${d}s"><path class="fi-hilo" d="M${x} 90q-4 8 0 16"/><ellipse cx="${x}" cy="78" rx="9" ry="12" fill="${c}"/><path d="M${x - 3} 92l3-3 3 3z" fill="${c}"/></g>`;
    return `<g class="ln-fiesta">${cohete(62, 2, '#fde047', 0)}${cohete(248, -4, '#4ade80', .5)}${cohete(160, -12, '#38bdf8', 1)}${cohete(112, 14, '#fb7185', .25)}${cohete(206, 12, '#c084fc', .75)}${cohete(24, -8, '#fb923c', 1.25)}${cohete(296, 16, '#fde047', .4)}
        ${globo(30, '#38bdf8', 0)}${globo(292, '#4ade80', 1.3)}${globo(84, '#fde047', 2.4)}${globo(236, '#fb7185', 3.1)}${globo(180, '#c084fc', 4.2)}${confeti}
        <g class="fi-letrero"><path class="fi-cinta" d="M96-12h128l-8 11 8 11H96l8-11z"/><text x="160" y="4" text-anchor="middle">¡Lo logramos!</text></g></g>`;
}

// Adornos de temporada: árboles a los lados, guirnalda de luces, regalos y nieve
function navidadSvg() {
    const colores = ['#fde047', '#38bdf8', '#4ade80', '#fb7185', '#c084fc'];
    const bola = (x, y, i) => `<circle class="na-luz" cx="${x}" cy="${y}" r="2.4" fill="${colores[i % 5]}" style="--d:${(i % 5) * .28}s"/>`;
    const arbol = x => `<g transform="translate(${x} 0)">
        <rect class="na-tronco" x="-4" y="84" width="8" height="10"/>
        <path class="na-pino" d="M0 30L14 52H7L19 68H11L23 86H-23L-11 68H-19L-7 52H-14Z"/>
        <path class="na-nieve" d="M-10 46q5 4 10 0t10 0M-14 63q7 5 14 0t14 0M-17 80q8 5 17 0t17 0"/>
        ${[[-5, 48], [6, 55], [-8, 66], [8, 70], [0, 62], [-13, 81], [2, 77], [15, 82]].map(([bx, by], i) => bola(bx, by, i)).join('')}
        <path class="na-estrella" d="M0 20l2.8 6 6.4.7-4.8 4.3 1.4 6.4L0 34l-5.8 3.4 1.4-6.4-4.8-4.3 6.4-.7z"/></g>`;
    const regalo = (x, y, l, c) => `<g transform="translate(${x} ${y})"><rect width="${l}" height="${l}" rx="1" fill="${c}"/><path class="na-lazo" d="M${l / 2} 0v${l}M0 ${l / 2}h${l}M${l / 2} 0l-3-3M${l / 2} 0l3-3"/></g>`;
    const guirnalda = Array.from({ length: 6 }, (_, i) => `M${i * 53.4} -27q26.7 14 53.4 0`).join('');
    const focos = Array.from({ length: 24 }, (_, i) => { const f = (i % 4 + .5) / 4; return bola(Math.round(Math.floor(i / 4) * 53.4 + 53.4 * f), Math.round(-26 + 28 * f * (1 - f)), i); }).join('');
    const nieve = Array.from({ length: 22 }, (_, i) => `<circle class="na-copo" cx="${(i * 67) % 316 + 2}" cy="-30" r="${1 + (i % 3) * .5}" style="--t:${5 + (i % 4)}s; --d:${-(i % 11) * .6}s"/>`).join('');
    return `<g class="ln-navidad"><path class="na-cuerda" d="${guirnalda}"/>${focos}${arbol(24)}${arbol(298)}
        ${regalo(2, 81, 12, '#fbbf24')}${regalo(36, 84, 10, '#38bdf8')}${regalo(272, 83, 11, '#4ade80')}${regalo(309, 82, 11, '#c084fc')}${nieve}</g>`;
}

// Segunda escena de Navidad: un técnico sube la estrella al gran árbol; otros traen la caja de TCONTROL que da la electricidad.
// Conectan el árbol, se encienden las luces (que titilan) y la estrella, y su luz guía al pesebre.
function cajaTcontrolSvg() {
    return `<g class="ar-carro">
        <rect x="-72" y="80" width="50" height="4" rx="1" fill="#475569"/>
        <g class="ca-rueda"><circle cx="-64" cy="89" r="6" fill="#1f2937" stroke="#94a3b8" stroke-width="1.5"/><path d="M-64 84v10M-69 89h10" stroke="#94a3b8" stroke-width="1.2"/></g><g class="ca-rueda"><circle cx="-30" cy="89" r="6" fill="#1f2937" stroke="#94a3b8" stroke-width="1.5"/><path d="M-30 84v10M-35 89h10" stroke="#94a3b8" stroke-width="1.2"/></g>
        <path d="M-24 82L-19 60" stroke="#94a3b8" stroke-width="2.6" stroke-linecap="round" fill="none"/>
        <rect x="-70" y="46" width="46" height="34" rx="3" fill="#1f2937" stroke="#e2e8f0" stroke-width="1.5"/>
        <rect x="-70" y="46" width="46" height="5" rx="2" fill="#dc2626"/>
        <rect class="ca-luz" x="-72" y="44" width="50" height="38" rx="5" fill="none" stroke="#fde047" stroke-width="3"/>
        <image href="./assets/images/logo-blanco.png" x="-66" y="54" width="38" height="13"/>
        <path class="ca-rayo" d="M-40 68l-5 6h4l-2 5 7-7h-4z"/>
        <circle class="ca-led" cx="-58" cy="75" r="2.2"/><circle class="ca-led b" cx="-51" cy="75" r="2.2"/>
        <path d="M-71 52h4M-27 52h4M-71 78h4M-27 78h4" stroke="#94a3b8" stroke-width="1.4"/>
        <circle cx="-72" cy="73" r="2.6" fill="#0f172a" stroke="#94a3b8" stroke-width="1"/>
    </g>`;
}

function escenaArbolSvg() {
    const colores = ['#fde68a', '#f87171', '#60a5fa', '#4ade80', '#fb923c', '#e879f9'];
    const piso = [[196, 4], [186, 14], [207, 14], [178, 28], [196, 26], [214, 28], [168, 44], [186, 42], [206, 42], [224, 44], [158, 62], [178, 60], [196, 58], [214, 60], [234, 62], [146, 80], [166, 78], [186, 76], [206, 76], [226, 78], [246, 80], [138, 90], [162, 92], [196, 90], [232, 92], [254, 90]];
    const focos = piso.map(([x, y], i) => {
        const c = colores[(i * 5 + (i >> 2)) % 6], p = (1.5 + (i * 37 % 29) / 10).toFixed(1), d = -((i * 53 % 31) / 10).toFixed(1), e = ((100 - y) / 104 * 2).toFixed(2);
        return `<g class="ar-foco v${i % 3}" style="--e:${e}s; --p:${p}s; --d:${d}s"><circle class="ar-bruma" cx="${x}" cy="${y}" r="7" fill="${c}"/><circle class="ar-bombilla" cx="${x}" cy="${y}" r="2.4" fill="${c}"/><circle cx="${x - .8}" cy="${y - .8}" r=".8" fill="#fff" opacity=".85"/></g>`;
    }).join('');
    const bolas = [[188, 36, '#dc2626'], [208, 52, '#f59e0b'], [172, 70, '#dc2626'], [220, 72, '#38bdf8'], [196, 70, '#f59e0b'], [152, 86, '#a855f7'], [240, 86, '#dc2626']].map(([x, y, c]) => `<circle cx="${x}" cy="${y}" r="3.2" fill="${c}" stroke="rgba(0,0,0,.25)" stroke-width=".6"/>`).join('');
    const cielo = Array.from({ length: 16 }, (_, i) => `<circle class="na-luz" cx="${(i * 53 + 11) % 316 + 2}" cy="${-24 + (i * 29) % 70}" r="${i % 3 ? .9 : 1.4}" fill="#fff" style="--d:${(i % 7) * .35}s"/>`).join('');
    const copos = Array.from({ length: 18 }, (_, i) => `<circle class="na-copo" cx="${(i * 71) % 316 + 2}" cy="-30" r="${1 + (i % 3) * .5}" style="--t:${5 + (i % 4)}s; --d:${-(i % 9) * .7}s"/>`).join('');
    const peldanos = Array.from({ length: 9 }, (_, i) => { const u = .06 + i * .105; return `M${(258 - 48 * u - 4).toFixed(1)} ${(98 - 86 * u).toFixed(1)}h8`; }).join('');
    const camino = 'M265 85C262 99 240 106 226 102S216 100 211 97';
    return `<g class="esc-arbol">
        <defs>
            <linearGradient id="arCielo" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#0b1736"/><stop offset="1" stop-color="#1e3a8a"/></linearGradient>
            <radialGradient id="arHalo"><stop offset="0" stop-color="#fef08a" stop-opacity=".95"/><stop offset="1" stop-color="#fde047" stop-opacity="0"/></radialGradient>
            <linearGradient id="arHaz" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#fef08a" stop-opacity=".05"/><stop offset="1" stop-color="#fef08a" stop-opacity=".7"/></linearGradient>
        </defs>
        <rect x="-4" y="-30" width="328" height="144" fill="url(#arCielo)"/>
        ${cielo}
        <path class="ar-nieve" d="M-4 97q40-5 80 0t80 0 80 0 80 0 40 0V114H-4z"/>
        <ellipse class="ar-suelo-luz" cx="196" cy="98" rx="90" ry="9" fill="url(#arHalo)"/>
        <path class="ar-haz" d="M193 -6L199 -6L74 46L34 46z" fill="url(#arHaz)"/>
        <g class="ar-pesebre" transform="translate(1 97) scale(1.1) translate(-32 -97)">
            <rect class="ar-fondo" x="46" y="56" width="78" height="41"/>
            <ellipse class="ar-ox" cx="61" cy="86" rx="10" ry="7"/><circle class="ar-ox" cx="51" cy="80" r="4.4"/><path class="ar-ox" d="M47 77l-3-5 5 2zM55 76l2-5 2 5z"/>
            <ellipse class="ar-burro" cx="109" cy="86" rx="9" ry="6.5"/><circle class="ar-burro" cx="118" cy="80" r="4"/><path class="ar-burro" d="M115 77l-1-8 4 6zM121 77l3-7 1 8z"/>
            <rect class="ar-poste" x="42" y="50" width="6" height="47"/><rect class="ar-poste" x="122" y="50" width="6" height="47"/>
            <path class="ar-techo" d="M32 56L85 28l53 28z"/><path class="ar-paja" d="M44 53l41-22M58 55l27-15M126 53L85 31M112 55L85 40"/><path class="ar-techo-nieve" d="M34 55q12-5 22-9t18-13q4-3 11-5 7 2 11 5 8 9 18 13t24 9"/>
            <ellipse class="ar-heno" cx="85" cy="96" rx="36" ry="4"/>
            <path class="ar-cuna" d="M71 89h28l-4 8H75z"/><ellipse class="ar-paja-cuna" cx="85" cy="89" rx="12" ry="2.5"/>
            <circle class="ar-aureola" cx="85" cy="86" r="15" fill="url(#arHalo)"/>
            <ellipse class="ar-pañal" cx="85" cy="88" rx="6" ry="3"/><circle class="ar-piel" cx="85" cy="85" r="3.6"/>
            <path class="ar-maria" d="M54 97q0-17 9-20 9 3 9 20z"/><circle class="ar-piel" cx="63" cy="74" r="4.4"/><path class="ar-velo" d="M57 76q6-12 12 0q-2 2-6 2t-6-2z"/>
            <path class="ar-jose" d="M98 97q0-20 9-24 9 4 9 24z"/><circle class="ar-piel" cx="107" cy="70" r="4.4"/><path class="ar-barba" d="M103 71q4 7 8 0z"/><path class="ar-baston" d="M118 97V64"/>
            <g transform="translate(16 0)"><ellipse class="ar-oveja" cx="26" cy="92" rx="7" ry="5"/><circle class="ar-cabeza-oveja" cx="19" cy="91" r="2.8"/><path class="ar-pata-oveja" d="M22 96v3M30 96v3"/></g>
            <g transform="translate(55 97) scale(.62) translate(-26 -97)"><g style="animation-delay:-.6s"><ellipse class="ar-oveja" cx="26" cy="92" rx="7" ry="5"/><circle class="ar-cabeza-oveja" cx="19" cy="91" r="2.8"/><path class="ar-pata-oveja" d="M22 96v3M30 96v3"/></g></g>
            <g class="ar-llama" transform="translate(139 0)"><path class="ar-pata-llama" d="M-5 93v6M-1.5 93v6M3 93v6M6.5 93v6"/><ellipse class="ar-lana-llama" cx="1" cy="90" rx="8.6" ry="5.2"/><path class="ar-cola-llama" d="M9 88q3-1 3 2z"/><g class="ar-cuello-llama"><path class="ar-lana-llama" d="M-5 88L-9.4 73.5 -5.8 72.5 -1.6 87z"/><ellipse class="ar-cara-llama" cx="-9.2" cy="71.6" rx="3.3" ry="2.3"/><ellipse class="ar-cara-llama" cx="-11.4" cy="72.4" rx="1.7" ry="1.3"/><path class="ar-cara-llama" d="M-8.2 69.6l.3-3.2 1.7 2.6zM-6 70.4l1-3 1.2 2.9z"/><circle class="ar-perro-ojo" cx="-9.6" cy="71" r=".6"/><path class="ar-bufanda" d="M-5.6 79.5l5-2.4"/></g></g>
            <g class="ar-perro"><g transform="translate(-58 1)"><ellipse cx="176" cy="92.2" rx="6.5" ry="3.7"/><circle cx="170" cy="88.6" r="3"/><ellipse cx="167.2" cy="89.9" rx="2.2" ry="1.4"/><circle class="ar-perro-ojo" cx="165.7" cy="89.5" r=".75"/><path class="ar-perro-oreja" d="M168 86.4l-1.4 4.2 3-1.8z"/><path class="ar-perro-cola" d="M181.5 90.8q2.2-.4 3.2-3.6"/><path class="ar-pata-perro" d="M172 95.5v2.8M180 95.5v2.8"/><circle class="ar-perro-ojo" cx="168.6" cy="88" r=".6"/></g></g>
            <g transform="translate(46 47) rotate(-27)"><g class="ar-gallo"><path class="ar-gallo-cola" d="M3.4 -1.4q5-6 6.6-1.6-3 .2-4.4 3z"/><ellipse class="ar-gallo-cuerpo" cx="0" cy="0" rx="4.2" ry="2.9"/><circle class="ar-gallo-cuerpo" cx="-4" cy="-3.4" r="2"/><path class="ar-gallo-cresta" d="M-5.4 -5.4q.8-1.6 1.6-.3q.8-1.4 1.4.2z"/><path class="ar-paloma-pico" d="M-6 -3.2l-1.8.6 1.8.6z"/><path class="ar-gallo-pata" d="M-.8 2.6v1.6M1 2.6v1.6"/></g></g>
            <g class="ar-paloma"><ellipse cx="85" cy="23.4" rx="4.2" ry="2.7"/><circle cx="88.6" cy="21" r="1.9"/><path class="ar-paloma-pico" d="M90.4 21.2l2 .5-2 .6z"/><path class="ar-paloma-ala" d="M83.4 23q2.6-2.8 5-.4q-2.6 2.2-5 .4z"/><path d="M80.6 24l-3.6 1.4 3.6.6z"/></g>
        </g>
        <rect class="ar-tronco" x="190" y="92" width="12" height="8"/>
        <path class="ar-pino" d="M196 -2L226 30H166z"/><path class="ar-pino" d="M196 14L240 56H152z"/><path class="ar-pino" d="M196 36L252 78H140z"/><path class="ar-pino" d="M196 58L262 96H130z"/>
        <path class="ar-hielo" d="M178 24q9 5 18 0t18 0M166 50q15 6 30 0t30 0M152 72q22 7 44 0t44 0M142 90q27 7 54 0t54 0"/>
        ${bolas}${focos}
        <rect class="ar-pedestal" x="206" y="77" width="9" height="21" rx="1.6"/><rect class="ar-toma-cara" x="211.5" y="79.5" width="3" height="7" rx=".8"/>
        <g class="ar-conexion"><path class="ar-cordon" d="M221 83Q227 90 220 97"/><rect class="ar-enchufe-fijo" x="214" y="80" width="7" height="6" rx="1.3"/></g>
        <path class="ar-chispa" d="M216 83l-5-6M216 83l6-5M216 83l1-8M216 83l7 1M216 83l5 4"/>
        <path class="ar-escalera" d="M258 98L210 12M266 98L218 12"/><path class="ar-peldanos" d="${peldanos}"/>
        <path class="ar-cable" d="${camino}" pathLength="100"/><path class="ar-flujo" d="${camino}" pathLength="100"/>
        ${tecnicoSvg(LINEA_TECNICOS[0], 0, 'a')}
        ${tecnicoSvg(LINEA_TECNICOS[1], 1, 'b', cajaTcontrolSvg())}
        ${tecnicoSvg(LINEA_TECNICOS[2], 2, 'c')}
        <g class="ar-estrella">
            <circle class="ar-halo" cx="196" cy="-8" r="26" fill="url(#arHalo)"/>
            <circle class="ar-onda" cx="196" cy="-8" r="6"/>
            <path class="ar-destello" d="M196 -26v-5M196 10v5M178 -8h-5M214 -8h5M183 -21l-4-4M209 -21l4-4M183 5l-4 4M209 5l4 4"/>
            <path class="ar-rayos" d="M196 -32v-6M196 16v6M172 -8h-6M220 -8h6M179 -25l-4-4M213 -25l4-4M179 9l-4 4M213 9l4 4"/>
            <path class="ar-estrella-apagada" d="${estrellaD(196, -8, 12, 5)}"/>
            <path class="ar-estrella-p" d="${estrellaD(196, -8, 12, 5)}"/>
        </g>
        ${copos}
    </g>`;
}

// El camión de TCONTROL: lleva el letrero con el logo de una escena a la otra mientras la cámara se desplaza
function camionSvg() {
    const focos = Array.from({ length: 11 }, (_, i) => {
        const x = 8 + i * 4.6;
        return `<circle class="cm-foco" cx="${x.toFixed(1)}" cy="43" r="1.3" style="--d:${(i % 4) * -.25}s" fill="${['#fde68a', '#f87171', '#60a5fa', '#4ade80'][i % 4]}"/>`;
    }).join('');
    const rueda = cx => `<g class="cm-rueda"><circle cx="${cx}" cy="96" r="7" fill="#1f2937" stroke="#94a3b8" stroke-width="1.5"/><circle cx="${cx}" cy="96" r="2.2" fill="#94a3b8"/><path d="M${cx} 90v12M${cx - 6} 96h12" stroke="#94a3b8" stroke-width="1"/></g>`;
    return `<g class="esc-camion">
        <ellipse cx="48" cy="103" rx="54" ry="3" fill="rgba(0,0,0,.3)"/>
        <g class="cm-polvo"><circle cx="-4" cy="99" r="3"/><circle cx="-12" cy="96" r="2.2" style="--d:.2s"/><circle cx="-20" cy="100" r="2.6" style="--d:.4s"/></g>
        <g class="cm-bota">
            <rect x="0" y="82" width="63" height="7" rx="1.5" fill="#334155"/>
            <rect x="0" y="89" width="63" height="3" fill="#1e293b"/>
            <g class="cm-letrero">
                <rect x="5" y="38" width="53" height="44" rx="3" fill="#1f2937" stroke="#e2e8f0" stroke-width="1.5"/>
                <rect x="5" y="38" width="53" height="6" rx="2" fill="#dc2626"/>
                <image href="./assets/images/logo-blanco.png" x="9" y="52" width="45" height="15"/>
                <path d="M31 72l-4 5h3l-1.5 4 5.5-6h-3.2z" fill="#fde047"/>
                ${focos}
                <path d="${estrellaD(31, 32, 6, 2.6)}" fill="#facc15" stroke="#a16207" stroke-width=".6"/>
            </g>
            <path d="M63 92V60H80L90 74L96 76V92Z" fill="#dc2626" stroke="#7f1d1d" stroke-width="1"/>
            <path d="M67 63H78L86 74H67Z" fill="#bae6fd" stroke="#0f172a" stroke-width=".8"/>
            <rect x="92" y="84" width="6" height="6" rx="1.5" fill="#94a3b8"/>
            <circle cx="93.5" cy="80" r="2.4" fill="#fef08a"/>
            <path class="cm-faro" d="M95 80l34-9v18z" fill="url(#arHaz)"/>
        </g>
        ${rueda(12)}${rueda(28)}${rueda(78)}
    </g>`;
}

// Escena intermedia: la carretera. El camión de TCONTROL cruza este escenario con el letrero del logo y sale por el borde;
// al repetirse el ciclo vuelve a entrar por la izquierda
function rutaSvg() {
    const estrellas = Array.from({ length: 14 }, (_, i) => `<circle class="na-luz" cx="${(i * 47 + 13) % 312 + 4}" cy="${-22 + (i * 31) % 52}" r="${i % 3 ? .9 : 1.4}" fill="#fff" style="--d:${(i % 7) * .35}s"/>`).join('');
    const copos = Array.from({ length: 12 }, (_, i) => `<circle class="na-copo" cx="${(i * 83) % 316 + 2}" cy="-30" r="${1 + (i % 3) * .5}" style="--t:${5 + (i % 4)}s; --d:${-(i % 9) * .7}s"/>`).join('');
    const torre = x => `<g class="rt-torre"><path d="M${x - 8} 84L${x - 2} 38h4l6 46M${x - 5} 62h10M${x - 7} 73h14M${x - 11} 42h22M${x - 8} 50h16"/></g>`;
    const poste = x => `<g class="rt-poste"><path d="M${x} 94V50q0-6 6-6h7"/><circle class="rt-halo" cx="${x + 13}" cy="47" r="10" fill="url(#arHalo)"/><circle cx="${x + 13}" cy="47" r="2.6" fill="#fef08a"/><path d="${estrellaD(x, 44, 4.2, 1.8)}" fill="#facc15"/></g>`;
    return `<g class="esc-ruta">
        <defs>
            <linearGradient id="rtCielo" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#0b1736"/><stop offset="1" stop-color="#4338ca"/></linearGradient>
            <clipPath id="rtRecorte"><rect x="-6" y="-28" width="332" height="140"/></clipPath>
        </defs>
        <rect x="-6" y="-28" width="332" height="140" fill="url(#rtCielo)"/>
        ${estrellas}
        <circle cx="268" cy="-8" r="16" fill="#fef9c3" opacity=".18"/><circle cx="268" cy="-8" r="8.5" fill="#fef9c3"/><circle cx="272" cy="-10" r="7" fill="#c7d2fe" opacity=".35"/>
        <path d="M-6 66Q40 46 82 62T170 58T250 64T326 52V96H-6Z" fill="#1b2a63"/>
        <path d="M-6 80Q60 66 120 77T240 74T326 80V96H-6Z" fill="#141f4d"/>
        <g class="rt-cables"><path d="M50 42Q105 54 158 42T262 42"/><path class="rt-pulso" d="M50 42Q105 54 158 42T262 42"/></g>
        ${torre(56)}${torre(164)}${torre(268)}
        <path d="M-6 91Q40 85 80 90T160 89T240 90T326 87V98H-6Z" fill="#dbe5f1"/>
        ${poste(30)}${poste(138)}${poste(246)}
        <rect x="-6" y="95" width="332" height="17" fill="#1f2937"/>
        <path d="M-6 95.5H326" stroke="#475569" stroke-width="1.2"/>
        <path class="rt-lineas" d="M-22 108H340"/>
        ${copos}
        <g clip-path="url(#rtRecorte)">${camionSvg()}</g>
    </g>`;
}

// En Navidad la escena se repite durante la jornada: tras una pausa, la estrella (si ya está en el tablero) sale hacia el árbol,
// el camión de TCONTROL cruza la carretera con el logo, la cámara llega al árbol, los técnicos llevan la caja de TCONTROL, conectan el árbol y se encienden las luces y la estrella
const ESCENA_NAVIDAD = {
    primera: 2500, pausa: 14000,   // ms antes de la primera escena y entre una y otra
    fases: [['estrella', 1700], ['pan', 1300], ['ruta', 3200], ['llega', 1300], ['entra', 2800], ['sube', 3500], ['coloca', 1600], ['conecta', 2400], ['enciende', 8000], ['vuelve', 2600]]
};
function secuenciaNavidad(el) {
    const E = esFiestaAnio() ? ESCENA_ANIOS : esFiestaReyes() ? ESCENA_REYES : ESCENA_NAVIDAD;
    if (el._sec || (window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches)) return;
    el._sec = true;
    const activo = () => el.isConnected && (el.classList.contains('activa') || el.classList.contains('listo'));
    const parar = () => { el._sec = false; delete el.dataset.fase; };
    const correr = (lista, i) => {
        if (!activo()) return parar();
        if (i >= lista.length) return reposo((window.EscenasInicio && window.EscenasInicio.pausaMs()) || E.pausa);
        el.dataset.fase = lista[i][0];
        setTimeout(() => correr(lista, i + 1), lista[i][1]);
    };
    const reposo = ms => {
        if (!activo()) return parar();
        el.dataset.fase = 'reposo';
        setTimeout(() => correr(E.fases.filter(([f], k) => k > 0 || el.querySelector('.ln-pieza-estrella.on')), 0), ms);   // sin la pieza en el tablero se salta su salida
    };
    reposo(E.primera);
}

// Escena del día según el calendario (JS/escenas_inicio.js, configurable en el panel): 'navidad', 'anios_viejos' o '' (ninguna)
const escenaHoy = () => (window.EscenasInicio ? window.EscenasInicio.escenaDe() : '');
const esFiestaNavidad = () => escenaHoy() === 'navidad';
const esFiestaAnio = () => escenaHoy() === 'anios_viejos' && typeof escenaAnioSvg === 'function';
const esFiestaReyes = () => escenaHoy() === 'reyes' && typeof escenaReyesSvg === 'function';

function lineaHoyHtml(d) {
    const s = estadoLinea(d);
    const rodillos = [22, 72, 122, 172, 222, 272, 298].map(x => `<g class="ln-rodillo" style="transform-origin:${x}px 101px"><circle cx="${x}" cy="101" r="6"/><path d="M${x - 4} 101h8M${x} 97v8"/></g>`).join('');
    return `<section class="hoy-linea ${d.modo}${s.pct >= 100 ? ' fiesta' : ''}" data-desde="${d.desde}" data-hasta="${d.hasta}" data-meta="${d.meta}" data-modo="${d.modo}">
        <svg viewBox="0 -28 320 140" role="img" aria-label="Línea de producción: ${s.texto}, ${s.pct} por ciento">
            <defs><clipPath id="lnRecorte"><rect x="0" y="-28" width="320" height="140"/></clipPath></defs>
            <g clip-path="url(#lnRecorte)">
            <g class="esc-linea">
            ${lineaTallerSvg()}
            ${esFiestaNavidad() ? navidadSvg() : esFiestaAnio() ? anioFabricaSvg() : esFiestaReyes() ? reyesFabricaSvg() : ''}
            ${LINEA_TECNICOS.map((tec, i) => tecnicoSvg(tec, i)).join('')}
            <path class="ln-riel" d="M8 -20H312"/>
            <g class="ln-producto" style="transform: translateX(${s.pct * 1.9}px)">
                <g transform="translate(49 92) scale(1.16) translate(-49 -92)">
                <rect class="ln-molde" x="24" y="34" width="50" height="58" rx="4"/>
                <g class="ln-pieza" style="--n:0"><rect class="ln-caja" x="24" y="34" width="50" height="58" rx="4"/></g>
                <g class="ln-pieza" style="--n:1"><rect class="ln-placa" x="29" y="39" width="40" height="48" rx="2"/></g>
                <g class="ln-pieza" style="--n:2"><g class="ln-breaker"><rect x="33" y="43" width="8" height="14"/><rect x="45" y="43" width="8" height="14"/><rect x="57" y="43" width="8" height="14"/></g></g>
                <g class="ln-pieza" style="--n:3"><path class="ln-cable-r" d="M37 57v10q0 5 8 5h8"/><path class="ln-cable-a" d="M49 57v22"/><path class="ln-cable-v" d="M61 57v10q0 8-12 12"/><rect class="ln-bornes" x="34" y="78" width="30" height="6"/></g>
                <g class="ln-pieza" style="--n:4"><rect class="ln-puerta" x="24" y="34" width="50" height="58" rx="4"/><circle class="ln-piloto a" cx="37" cy="47" r="4"/><circle class="ln-piloto b" cx="49" cy="47" r="4"/><circle class="ln-piloto c" cx="61" cy="47" r="4"/><rect class="ln-visor" x="35" y="57" width="28" height="13" rx="2"/><path class="ln-rayo" d="M51 73l-7 9h5l-2 8 8-11h-5z"/></g>
                ${esFiestaNavidad() ? `<g class="ln-pieza ln-pieza-estrella" style="--n:5"><path class="ln-estrella-p" d="${estrellaD(49, 21, 12, 5)}"/></g><g class="ln-brillos">${[[30, 20, 0], [68, 18, .35], [40, 6, .7], [60, 4, 1.05], [49, -4, 1.4]].map(([x, y, d]) => `<path style="--d:${d}s" d="${estrellaD(x, y, 3.6, 1.5)}"/>`).join('')}</g>` : ''}
                ${esFiestaAnio() ? piezaAnioSvg() : ''}${esFiestaReyes() ? piezaReyesSvg() : ''}
                <g class="ln-carga"></g>
                <g class="ln-fogonazo"><path d="M49 34v-9M36 37l-7-7M62 37l7-7M28 48h-9M70 48h9"/></g>
            </g></g>
            <g class="ln-grua" style="transform: translateX(${s.pct * 1.9}px)">
                <rect x="34" y="-24" width="30" height="8" rx="2"/>
                <path class="ln-cable" d="M49 -16v27"/><g class="ln-gancho"><path d="M49 11v5M39 16h20M41 16l-3 7M57 16l3 7"/></g>
            </g>
            <rect class="ln-faja" x="10" y="93" width="300" height="16" rx="8"/>
            <path class="ln-dientes" d="M18 93.5H302"/>
            ${rodillos}
            ${fiestaSvg()}
            </g>
            ${esFiestaNavidad() ? rutaSvg() + escenaArbolSvg() : esFiestaAnio() ? escenaAnioSvg() : esFiestaReyes() ? escenaReyesSvg() : ''}
            </g>
        </svg>
        <div class="ln-pie"><span id="lineaTexto">${s.texto}</span><b id="lineaPct">${s.pct}%</b></div>
        <div class="ln-barra"><i id="lineaBarra" style="width:${s.pct}%"></i></div>
    </section>`;
}

// Mueve el tablero y agrega las piezas que ya tocan (al dibujar y en cada segundo del reloj)
function actualizarLinea() {
    const el = document.querySelector('.hoy-linea');
    if (!el) return;
    const s = estadoLinea({ ...el.dataset, meta: Number(el.dataset.meta) });
    el.querySelectorAll('.ln-pieza').forEach((p, i) => p.classList.toggle('on', i < s.piezas));
    el.querySelectorAll('.ln-grua, .ln-producto').forEach(g => { g.style.transform = `translateX(${s.pct * 1.9}px)`; });
    const modo = el.dataset.modo, turno = modo === 'activa' && s.pct < 100 ? LINEA_TURNO[s.piezas] : null;
    const centro = 49 + s.pct * 1.9;
    const puesto = c => Math.round(c + (s.pct < 35 ? 52 : -52));   // al inicio de la banda no cabe a la izquierda
    // los que esperan ocupan puestos libres: lejos del tablero y del compañero que trabaja
    const libres = [104, 140, 176, 212, 244].filter(c => Math.abs(c - centro) > 46 && (!turno || Math.abs(c - puesto(centro)) > 34));
    el.querySelectorAll('.ln-tec').forEach((g, i) => {
        const tec = LINEA_TECNICOS[i], trabaja = Boolean(turno && turno[0] === i);
        const derecha = trabaja && s.pct < 35;
        let x = trabaja ? puesto(centro) : tec.base;
        if (!trabaja && modo === 'activa' && libres.length) {
            const cerca = libres.reduce((a, b) => Math.abs(b - tec.base) < Math.abs(a - tec.base) ? b : a);
            x = libres.splice(libres.indexOf(cerca), 1)[0];
            g.style.opacity = '';
        } else g.style.opacity = !trabaja && modo === 'activa' ? '0' : '';
        g.classList.toggle('trabaja', trabaja);
        g.classList.toggle('izq', derecha);
        g.dataset.tarea = trabaja ? turno[1] : '';
        g.style.transform = `translate(${x}px, 94px) scale(${trabaja ? 1.14 : .96}) translate(0px, -94px)`;
        if (Number(g.dataset.x) !== x) {                          // camina mientras cambia de puesto
            g.dataset.x = x;
            g.classList.add('camina');
            clearTimeout(g._paso);
            g._paso = setTimeout(() => g.classList.remove('camina'), 1600);
        }
    });
    el.classList.toggle('fiesta', s.pct >= 100);
    if ((esFiestaNavidad() || esFiestaAnio() || esFiestaReyes()) && (modo === 'activa' || modo === 'listo')) secuenciaNavidad(el);
    const actual = el.querySelectorAll('.ln-pieza')[s.piezas - 1], carga = el.querySelector('.ln-carga');
    el.querySelectorAll('.ln-pieza').forEach(p => p.classList.toggle('montando', p === actual));
    if (carga && carga.dataset.pieza !== String(s.piezas)) {       // copia de la pieza en curso, colgada del gancho
        carga.dataset.pieza = String(s.piezas);
        carga.innerHTML = actual ? actual.innerHTML : '';
    }
    el.classList.toggle('soldando', Boolean(turno && s.piezas === 5));
    const hoy = new Date(), mano = (id, g) => { const m = document.getElementById(id); if (m) m.style.transform = `rotate(${g}deg)`; };
    mano('lnHora', (hoy.getHours() % 12) * 30 + hoy.getMinutes() / 2); mano('lnMinuto', hoy.getMinutes() * 6);
    const poner = (id, v) => { const n = document.getElementById(id); if (n && n.textContent !== v) n.textContent = v; };
    poner('lineaTexto', s.texto); poner('lineaPct', s.pct + '%');
    const barra = document.getElementById('lineaBarra'); if (barra) barra.style.width = s.pct + '%';
}
