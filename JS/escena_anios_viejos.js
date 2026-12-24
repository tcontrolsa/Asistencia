// Escena «Años viejos» (26–31 de diciembre) del Inicio → Hoy: la sexta pieza del tablero es la palanca de año nuevo.
// Sale hacia la planta de noche, donde los técnicos la instalan en el tablero de TCONTROL, enchufan el marcador y la
// accionan: el marcador pasa de 2026 a 2027, estallan los fuegos artificiales y el año viejo se despide.
// Usa tecnicoSvg() y LINEA_TECNICOS de index_core.js; los estilos están en CSS/escena_anios_viejos.css.
const ESCENA_ANIOS = {
    primera: 2500, pausa: 14000,   // ms antes de la primera escena y entre una y otra
    fases: [['av-pieza', 1700], ['av-pan', 1300], ['av-entra', 2800], ['av-instala', 2400], ['av-cuenta', 2200], ['av-nuevo', 7500], ['av-vuelve', 2600]]
};

// Sexta pieza del tablero (en el lugar de la estrella de Navidad)
function piezaAnioSvg() {
    return `<g class="ln-pieza ln-pieza-estrella ln-pieza-palanca" style="--n:5"><rect class="pa-base" x="38" y="24" width="22" height="7" rx="2.5"/><path class="pa-brazo" d="M49 25V9"/><circle class="pa-pomo" cx="49" cy="6" r="4.4"/></g>`;
}

// Adornos de la fábrica: banderines y confeti
function anioFabricaSvg() {
    const cols = ['#fde047', '#e2e8f0', '#f87171', '#60a5fa', '#4ade80'];
    const cuerda = Array.from({ length: 6 }, (_, i) => `M${i * 53.4} -27q26.7 14 53.4 0`).join('');
    const banderines = Array.from({ length: 24 }, (_, i) => {
        const f = (i % 4 + .5) / 4, x = Math.round(Math.floor(i / 4) * 53.4 + 53.4 * f), y = Math.round(-26 + 28 * f * (1 - f));
        return `<path d="M${x - 3} ${y}h6l-3 7z" fill="${cols[i % 5]}"/>`;
    }).join('');
    const confeti = Array.from({ length: 22 }, (_, i) => `<rect class="na-copo" x="${(i * 67) % 312 + 3}" y="-30" width="2.4" height="4" rx=".6" style="fill:${cols[i % 5]}; --t:${5 + (i % 4)}s; --d:${-(i % 11) * .6}s"/>`).join('');
    return `<g class="ln-navidad"><path class="na-cuerda" d="${cuerda}"/>${banderines}${confeti}</g>`;
}

// Escena nocturna de la planta: tablero, marcador del año, muñeco del año viejo, fuegos artificiales y los tres técnicos
function escenaAnioSvg() {
    const estrellas = Array.from({ length: 22 }, (_, i) => `<circle class="na-luz" cx="${(i * 47 + 9) % 316 + 2}" cy="${-24 + (i * 31) % 62}" r="${i % 3 ? .9 : 1.4}" fill="#fff" style="--d:${(i % 7) * .35}s"/>`).join('');
    const fuegos = [[28, -2, '#f87171', 0], [84, -14, '#fde047', .7], [250, -14, '#60a5fa', .35], [300, 8, '#4ade80', 1.1], [104, 22, '#e879f9', 1.5], [238, 16, '#fb923c', 1.9]].map(([x, y, c, d]) => {
        const rayos = Array.from({ length: 10 }, (_, i) => `<path d="M0 -5V-13" transform="rotate(${i * 36})"/>`).join('');
        return `<g transform="translate(${x} ${y})" style="--c:${c}; --d:${d}s"><circle class="av-subida" r="1.7"/><g class="av-estalla">${rayos}<circle r="1.6"/></g></g>`;
    }).join('');
    const ventanas = [0, 1, 2].flatMap(c => [0, 1].map(r => `<rect class="av-vent v${(c + r) % 3}" x="${244 + c * 22}" y="${62 + r * 12}" width="14" height="9" rx="1"/>`)).join('');
    const bombillas = Array.from({ length: 16 }, (_, i) => `<circle class="av-bomb b${i % 2}" cx="${130 + (i % 8) * 13.1}" cy="${i < 8 ? -20 : 24}" r="1.8"/>`).join('');
    const camino = 'M80 95H140V24';
    return `<g class="esc-anio">
        <defs><linearGradient id="avCielo" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#060b22"/><stop offset="1" stop-color="#1b2766"/></linearGradient></defs>
        <rect x="-4" y="-30" width="328" height="144" fill="url(#avCielo)"/>
        ${estrellas}
        <g class="av-fuegos">${fuegos}</g>
        <path fill="#0f1a45" d="M-4 99V74h12V62h14v12h10V66h14v33zM96 99V76h12V66h16v10h8v23zM226 99V70h10V60h8v10h2v29z"/>
        <rect x="-4" y="97" width="328" height="17" fill="#273244"/><path d="M-4 97.5H324" stroke="#475569" stroke-width="1.2"/>
        <path class="av-rayas" d="M-4 108H324"/>
        <rect x="232" y="24" width="92" height="7" fill="#0f172a"/><rect x="236" y="30" width="84" height="69" fill="#1e293b" stroke="#334155" stroke-width="1.2"/>
        <rect x="244" y="36" width="68" height="20" rx="3" fill="#b91c1c" stroke="#fecaca" stroke-width=".8"/>
        <image href="./assets/images/logo-blanco.png" x="248" y="39" width="60" height="14"/>
        ${ventanas}
        <rect x="270" y="86" width="14" height="13" fill="#0f172a" stroke="#475569" stroke-width=".8"/>
        <circle class="av-baliza" cx="278" cy="20" r="2.4"/><path d="M278 22v3" stroke="#64748b" stroke-width="1.2"/>
        <g class="av-viejo">
            <rect x="6" y="88" width="22" height="11" rx="1.5" fill="#92400e" stroke="#451a03" stroke-width=".8"/><path d="M6 93.5h22" stroke="#451a03" stroke-width=".7"/>
            <g class="av-viejo-cuerpo">
                <path d="M11 88v7M23 88v7" stroke="#7c2d12" stroke-width="5" stroke-linecap="round"/>
                <rect x="8" y="63" width="18" height="26" rx="5" fill="#7c2d12" stroke="#431407" stroke-width=".8"/>
                <path d="M12 72l3 3M21 82l3-3" stroke="#fbbf24" stroke-width="1.3" stroke-linecap="round"/>
                <text x="17" y="80" text-anchor="middle" font-size="6.4" font-weight="800" fill="#fde68a">2026</text>
                <path d="M9 68l-5 8" stroke="#7c2d12" stroke-width="4" stroke-linecap="round"/>
                <path class="av-viejo-brazo" d="M25 68l7-9" stroke="#7c2d12" stroke-width="4" stroke-linecap="round" fill="none"/>
                <path d="M32 59l1-12" stroke="#94a3b8" stroke-width="1.2" stroke-linecap="round"/>
                <g class="av-bengala"><path d="M33 47l0-6M33 47l5-4M33 47l6 1M33 47l-5-4M33 47l4 5"/></g>
                <circle cx="17" cy="55" r="7.5" fill="#f1d9b5" stroke="#78350f" stroke-width=".7"/>
                <circle cx="14.5" cy="54" r="1" fill="#1f2937"/><circle cx="19.5" cy="54" r="1" fill="#1f2937"/>
                <path d="M10 57q7 11 14 0q-7 3-14 0z" fill="#f8fafc" stroke="#94a3b8" stroke-width=".5"/>
                <path d="M9.5 51q0-9 7.5-9t7.500 9z" fill="#facc15" stroke="#a16207" stroke-width=".7"/><rect x="8" y="50.5" width="18" height="2.4" rx="1.2" fill="#facc15" stroke="#a16207" stroke-width=".5"/>
            </g>
        </g>
        <rect x="36" y="50" width="44" height="49" rx="3" fill="#1f2937" stroke="#e2e8f0" stroke-width="1.5"/><rect x="36" y="50" width="44" height="6" rx="2" fill="#dc2626"/>
        <image href="./assets/images/logo-blanco.png" x="42" y="60" width="32" height="11"/>
        <circle class="av-led" cx="46" cy="80" r="2.4"/><circle class="av-led" cx="54" cy="80" r="2.4"/><circle class="av-led" cx="62" cy="80" r="2.4"/>
        <rect x="82" y="60" width="6" height="28" rx="3" fill="#0f172a" stroke="#94a3b8" stroke-width="1"/>
        <g class="av-pal-pon"><g class="av-palanca"><path d="M85 84V58" stroke="#e2e8f0" stroke-width="2.8" stroke-linecap="round"/><circle cx="85" cy="56" r="4" fill="#dc2626" stroke="#7f1d1d" stroke-width=".9"/></g></g>
        <circle cx="85" cy="84" r="3" fill="#94a3b8" stroke="#0f172a" stroke-width=".8"/>
        <rect x="138" y="24" width="5" height="75" fill="#475569"/><rect x="214" y="24" width="5" height="75" fill="#475569"/>
        <path class="ar-cable" d="${camino}" pathLength="100"/><path class="ar-flujo" d="${camino}" pathLength="100"/>
        <rect x="130" y="82" width="18" height="17" rx="2" fill="#111827" stroke="#94a3b8" stroke-width="1.2"/><circle class="av-led" cx="136" cy="88" r="1.8"/>
        <g class="av-enchufe-fijo"><rect x="148" y="88" width="7" height="6" rx="1.3" fill="#111827" stroke="#e2e8f0" stroke-width=".8"/><path d="M155 90h3M155 92.5h3" stroke="#e2e8f0" stroke-width="1.4" stroke-linecap="round"/><path d="M160 91Q166 95 161 99" stroke="#111827" stroke-width="2" fill="none" stroke-linecap="round"/></g>
        <path class="av-chispa" d="M153 91l-4-5M153 91l5-4M153 91l1-7M153 91l6 2M153 91l3 5"/>
        <rect x="124" y="-20" width="104" height="44" rx="5" fill="#0b1020" stroke="#64748b" stroke-width="2"/>
        <g class="av-bombillas">${bombillas}</g>
        <clipPath id="avVentana"><rect x="130" y="-14" width="92" height="32"/></clipPath>
        <g clip-path="url(#avVentana)" class="av-digitos">
            <text class="av-dig av-dig26" x="176" y="13" text-anchor="middle">2026</text>
            <text class="av-dig av-dig27" x="176" y="13" text-anchor="middle">2027</text>
        </g>
        <text class="av-feliz" x="176" y="46" text-anchor="middle">¡FELIZ 2027!</text>
        ${tecnicoSvg(LINEA_TECNICOS[0], 0, 'x0')}
        ${tecnicoSvg(LINEA_TECNICOS[1], 1, 'x1')}
        ${tecnicoSvg(LINEA_TECNICOS[2], 2, 'x2')}
    </g>`;
}
