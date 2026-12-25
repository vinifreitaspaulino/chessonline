/**
 * Piece Skin Catalog & Artistic Layered SVG Renderer.
 * Includes 3 FREE creative Christmas Special skins (Papai Noel, Pinheiro de Natal, Floco Real)
 * plus enhanced artistic overlays for every shop skin.
 */

export const PIECE_TYPES = ['p', 'n', 'b', 'r', 'q', 'k'];

export const PIECE_NAMES = Object.freeze({
  p: 'Peão',
  n: 'Cavalo',
  b: 'Bispo',
  r: 'Torre',
  q: 'Rainha',
  k: 'Rei',
});

export const SKIN_CATALOG = Object.freeze([
  {
    id: 'classic',
    name: 'Clássico',
    price: 0,
    tag: 'Padrão',
    whiteFill: '#ffffff',
    whiteStroke: '#14171d',
    blackFill: '#14171d',
    blackStroke: '#ffffff',
    accentHex: 0xe63946,
    accentCss: '#e63946',
  },
  // ---- 3 FREE ARTISTIC CHRISTMAS SPECIAL SKINS ----
  {
    id: 'xmas_santa',
    name: 'Papai Noel',
    price: 0,
    isChristmas: true,
    tag: '🎄 Grátis de Natal',
    whiteFill: '#dc2626',
    whiteStroke: '#7f1d1d',
    blackFill: '#991b1b',
    blackStroke: '#fef2f2',
    accentHex: 0xdc2626,
    accentCss: '#dc2626',
  },
  {
    id: 'xmas_tree',
    name: 'Pinheiro Natalino',
    price: 0,
    isChristmas: true,
    tag: '🎄 Grátis de Natal',
    whiteFill: '#15803d',
    whiteStroke: '#14532d',
    blackFill: '#064e3b',
    blackStroke: '#bbf7d0',
    accentHex: 0x16a34a,
    accentCss: '#16a34a',
  },
  {
    id: 'xmas_frost',
    name: 'Estrela de Gelo',
    price: 0,
    isChristmas: true,
    tag: '❄️ Grátis de Natal',
    whiteFill: '#e0f2fe',
    whiteStroke: '#0284c7',
    blackFill: '#0c4a6e',
    blackStroke: '#7dd3fc',
    accentHex: 0x0ea5e9,
    accentCss: '#0ea5e9',
  },
  // ---- PREMIUM SHOP SKINS ----
  {
    id: 'crimson',
    name: 'Rubi Tático',
    price: 80,
    whiteFill: '#fff1f2',
    whiteStroke: '#be123c',
    blackFill: '#4c0519',
    blackStroke: '#fda4af',
    accentHex: 0xf43f5e,
    accentCss: '#f43f5e',
  },
  {
    id: 'cobalt',
    name: 'Cobalto Cyber',
    price: 120,
    whiteFill: '#eff6ff',
    whiteStroke: '#1d4ed8',
    blackFill: '#172554',
    blackStroke: '#93c5fd',
    accentHex: 0x2563eb,
    accentCss: '#2563eb',
  },
  {
    id: 'emerald',
    name: 'Esmeralda',
    price: 120,
    whiteFill: '#ecfdf5',
    whiteStroke: '#047857',
    blackFill: '#064e3b',
    blackStroke: '#6ee7b7',
    accentHex: 0x10b981,
    accentCss: '#10b981',
  },
  {
    id: 'gold',
    name: 'Ouro Real',
    price: 150,
    whiteFill: '#fef08a',
    whiteStroke: '#a16207',
    blackFill: '#422006',
    blackStroke: '#fde047',
    accentHex: 0xd97706,
    accentCss: '#d97706',
  },
  {
    id: 'obsidian',
    name: 'Obsidiana Neon',
    price: 200,
    whiteFill: '#f3e8ff',
    whiteStroke: '#7e22ce',
    blackFill: '#1f102e',
    blackStroke: '#d8b4fe',
    accentHex: 0xa855f7,
    accentCss: '#a855f7',
  },
]);

export const FREE_SKIN_IDS = SKIN_CATALOG.filter((s) => s.price === 0).map((s) => s.id);

export const DEFAULT_EQUIPPED_SKINS = Object.freeze({
  p: 'classic',
  n: 'classic',
  b: 'classic',
  r: 'classic',
  q: 'classic',
  k: 'classic',
});

export function getSkinById(skinId) {
  return SKIN_CATALOG.find((s) => s.id === skinId) || SKIN_CATALOG[0];
}

export function sanitizeEquippedSkins(raw) {
  const out = { ...DEFAULT_EQUIPPED_SKINS };
  if (!raw || typeof raw !== 'object') return out;
  for (const pt of PIECE_TYPES) {
    if (typeof raw[pt] === 'string' && SKIN_CATALOG.some((s) => s.id === raw[pt])) {
      out[pt] = raw[pt];
    }
  }
  return out;
}

const PIECE_SVGS = {
  p: '<path d="M22.5 11c-2.2 0-4 1.8-4 4 0 1.4.7 2.7 1.8 3.4-2.1 1.1-3.5 3.2-3.5 5.6 0 1.8.8 3.4 2.1 4.5-3.1 1.4-5.4 4.5-5.4 8.5h18c0-4-2.3-7.1-5.4-8.5 1.3-1.1 2.1-2.7 2.1-4.5 0-2.4-1.4-4.5-3.5-5.6 1.1-.7 1.8-2 1.8-3.4 0-2.2-1.8-4-4-4z"/>',
  r: '<path d="M11 37h23v-4H11v4zm3-4h17v-3H14v3zm1-3h15V18H15v12zm-3-12h21v-4h-4v2h-3v-2h-4v2h-3v-2h-4v4z"/>',
  n: '<path d="M13 37h20v-4H13v4zm2-4c0-5 2-8 5-10-1.5.5-3.5 1.5-5 1.5-1.5 0-2.5-1-2.5-2.5 0-1.2.8-2.2 2-3.2L19 15l-1-4 4.5 2c1.5-.6 3.5-1 5.5-1 4.5 0 7.5 3.5 7.5 9.5 0 4.5-1.8 8.5-3.5 11.5H15z"/>',
  b: '<path d="M12 37h21v-3H12v3zm3-3h15c0-3.5-2-6.5-5-8 2-1.5 3.5-4 3.5-7 0-4.2-2.7-7.8-6-9.5-3.3 1.7-6 5.3-6 9.5 0 3 1.5 5.5 3.5 7-3 1.5-5 4.5-5 8zm7.5-26.5a2 2 0 1 0 0 4 2 2 0 0 0 0-4z"/>',
  q: '<path d="M11 37h23v-3.5H11V37zm2-3.5h19l2.5-15.5-6.5 6-5.5-10.5-5.5 10.5-6.5-6L13 33.5z"/><circle cx="9.5" cy="15" r="1.9"/><circle cx="22.5" cy="11" r="1.9"/><circle cx="35.5" cy="15" r="1.9"/>',
  k: '<path d="M21 8.5h3v2.8h2.8v2.8H24v2.8h-3v-2.8h-2.8v-2.8H21V8.5zm-9 28.5h21v-3.5H12V37zm1.5-3.5h18c1.5-3 3-6.5 3-10 0-3.5-2.2-6-5.2-6-2.3 0-4.3 1.3-5.3 3.2h-3c-1-1.9-3-3.2-5.3-3.2-3 0-5.2 2.5-5.2 6 0 3.5 1.5 7 3 10z"/>',
};

/**
 * Artistic decorative SVG overlays rendered on top of the chess piece per skin!
 */
function getSkinOverlaySvg(skinId, color) {
  const isW = color === 'w';

  if (skinId === 'xmas_santa') {
    // Festive Santa hat with white fur brim & pom-pom + golden belt buckle + subtle snow
    return `
      <g stroke="none">
        <!-- Golden belt & buckle -->
        <rect x="14.5" y="29" width="16" height="3.2" rx="1" fill="#18181b" />
        <rect x="20.2" y="28.6" width="4.6" height="4" rx="0.8" fill="#facc15" />
        <rect x="21.4" y="29.7" width="2.2" height="1.8" fill="#18181b" />
        <!-- Fluffy Santa Hat on top -->
        <path d="M14.5 12.5 C17 4.2, 27.5 3.5, 32.5 9.2 L29 12.5 Z" fill="#ef4444" stroke="#7f1d1d" stroke-width="1.1"/>
        <rect x="13.5" y="10.8" width="18" height="3.4" rx="1.7" fill="#ffffff" stroke="#cbd5e1" stroke-width="0.7"/>
        <circle cx="33.2" cy="9.4" r="2.6" fill="#ffffff" stroke="#cbd5e1" stroke-width="0.7"/>
        <!-- White side trim badge for clarity of White vs Black -->
        <circle cx="22.5" cy="22.5" r="2.1" fill="${isW ? '#ffffff' : '#fef08a'}" opacity="0.92"/>
      </g>
    `;
  }

  if (skinId === 'xmas_tree') {
    // Golden star topper + red & gold baubles + glowing festive garland
    return `
      <g>
        <!-- Star on top -->
        <polygon points="22.5,2.2 24.1,6.2 28.4,6.5 25.1,9.2 26.2,13.4 22.5,11 18.8,13.4 19.9,9.2 16.6,6.5 20.9,6.2"
          fill="#facc15" stroke="#a16207" stroke-width="0.8"/>
        <!-- Garland ribbon -->
        <path d="M15.5 25 Q22.5 28.8 29.5 25" fill="none" stroke="#fde047" stroke-width="1.6" stroke-linecap="round"/>
        <path d="M14 31.5 Q22.5 35 31 31.5" fill="none" stroke="#ffffff" stroke-width="1.4" stroke-linecap="round" opacity="0.85"/>
        <!-- Ornaments (baubles) -->
        <circle cx="19" cy="21" r="1.9" fill="#ef4444" stroke="#ffffff" stroke-width="0.6"/>
        <circle cx="26.2" cy="22.8" r="1.9" fill="#facc15" stroke="#ffffff" stroke-width="0.6"/>
        <circle cx="22.5" cy="29.5" r="2.0" fill="#ef4444" stroke="#ffffff" stroke-width="0.6"/>
        <circle cx="17.5" cy="31.5" r="1.5" fill="${isW ? '#ffffff' : '#38bdf8'}" stroke="none"/>
      </g>
    `;
  }

  if (skinId === 'xmas_frost') {
    // Crystalline snowflake emblem + icy diamond halo
    const crystal = isW ? '#0284c7' : '#e0f2fe';
    return `
      <g stroke="${crystal}" stroke-width="1.3" stroke-linecap="round" fill="none">
        <!-- Snowflake in center -->
        <line x1="22.5" y1="18" x2="22.5" y2="30"/>
        <line x1="16.8" y1="24" x2="28.2" y2="24"/>
        <line x1="18.5" y1="20" x2="26.5" y2="28"/>
        <line x1="26.5" y1="20" x2="18.5" y2="28"/>
        <circle cx="22.5" cy="24" r="2" fill="#ffffff" stroke="${crystal}" stroke-width="1"/>
        <!-- Floating frost sparkles -->
        <path d="M12 9 L12 13 M10 11 L14 11" stroke-width="1.1"/>
        <path d="M33 8 L33 12 M31 10 L35 10" stroke-width="1.1"/>
      </g>
    `;
  }

  if (skinId === 'gold') {
    return `
      <g stroke="none">
        <polygon points="22.5,19 25,24 22.5,29 20,24" fill="${isW ? '#d97706' : '#fef08a'}" opacity="0.9"/>
        <circle cx="22.5" cy="24" r="1.4" fill="#ffffff"/>
      </g>
    `;
  }

  if (skinId === 'cobalt') {
    return `
      <g stroke="${isW ? '#2563eb' : '#60a5fa'}" stroke-width="1.3" fill="none">
        <path d="M17 22 L22.5 26 L28 22" />
        <circle cx="22.5" cy="26" r="1.6" fill="${isW ? '#2563eb' : '#93c5fd'}" stroke="none"/>
      </g>
    `;
  }

  if (skinId === 'obsidian') {
    return `
      <g stroke="#e879f9" stroke-width="1.2" fill="none">
        <circle cx="22.5" cy="24" r="4.2" opacity="0.85"/>
        <circle cx="22.5" cy="24" r="1.5" fill="#f0abfc" stroke="none"/>
      </g>
    `;
  }

  if (skinId === 'crimson') {
    return `
      <g stroke="${isW ? '#e11d48' : '#fda4af'}" stroke-width="1.2" fill="none">
        <circle cx="22.5" cy="24" r="3.6"/>
        <line x1="22.5" y1="18.5" x2="22.5" y2="29.5"/>
        <line x1="17" y1="24" x2="28" y2="24"/>
      </g>
    `;
  }

  if (skinId === 'emerald') {
    return `
      <g stroke="none">
        <polygon points="22.5,19.5 26,24 22.5,28.5 19,24" fill="${isW ? '#059669' : '#6ee7b7'}" opacity="0.85"/>
      </g>
    `;
  }

  return '';
}

export function createPieceSvg(type, color, skinId = 'classic', className = 'piece-svg') {
  const skin = getSkinById(skinId);
  const fill = color === 'w' ? skin.whiteFill : skin.blackFill;
  const stroke = color === 'w' ? skin.whiteStroke : skin.blackStroke;
  const strokeWidth = color === 'w' ? '2.1' : '1.7';
  const baseMarkup = PIECE_SVGS[type] || '';
  const overlay = getSkinOverlaySvg(skin.id, color);
  // Subtle base-color ring on bottom for Christmas skins so White vs Black is always 100% readable
  const sideBadge = skin.isChristmas
    ? `<rect x="12" y="37.2" width="21" height="2.8" rx="1.4" fill="${color === 'w' ? '#ffffff' : '#0f172a'}" stroke="${color === 'w' ? '#0f172a' : '#ffffff'}" stroke-width="0.9"/>`
    : '';
  return `<svg class="${className}" viewBox="0 0 45 45" aria-hidden="true"><g fill="${fill}" stroke="${stroke}" stroke-width="${strokeWidth}" stroke-linejoin="round">${baseMarkup}</g>${overlay}${sideBadge}</svg>`;
}
