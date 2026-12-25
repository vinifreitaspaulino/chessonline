/**
 * Piece Skin Catalog & SVG Renderer (used on 2D Board, Duel HUD, Shop, and Replay).
 * Supports per-piece skin customization (p, n, b, r, q, k) synced over P2P.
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
    whiteFill: '#ffffff',
    whiteStroke: '#14171d',
    blackFill: '#14171d',
    blackStroke: '#ffffff',
    accentHex: 0xe63946,
    accentCss: '#e63946',
  },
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
    id: 'frost',
    name: 'Gelo Ártico',
    price: 140,
    whiteFill: '#ecfeff',
    whiteStroke: '#0e7490',
    blackFill: '#164e63',
    blackStroke: '#67e8f9',
    accentHex: 0x06b6d4,
    accentCss: '#06b6d4',
  },
  {
    id: 'gold',
    name: 'Ouro Real',
    price: 150,
    whiteFill: '#fef9c3',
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
  p: '<path d="M22.5 9c-2.2 0-4 1.8-4 4 0 1.4.7 2.7 1.8 3.4-2.1 1.1-3.5 3.2-3.5 5.6 0 1.8.8 3.4 2.1 4.5-3.1 1.4-5.4 4.5-5.4 8.5h18c0-4-2.3-7.1-5.4-8.5 1.3-1.1 2.1-2.7 2.1-4.5 0-2.4-1.4-4.5-3.5-5.6 1.1-.7 1.8-2 1.8-3.4 0-2.2-1.8-4-4-4z"/>',
  r: '<path d="M11 36h23v-4H11v4zm3-4h17v-3H14v3zm1-3h15V17H15v12zm-3-12h21v-4h-4v2h-3v-2h-4v2h-3v-2h-4v4z"/>',
  n: '<path d="M13 36h20v-4H13v4zm2-4c0-5 2-8 5-10-1.5.5-3.5 1.5-5 1.5-1.5 0-2.5-1-2.5-2.5 0-1.2.8-2.2 2-3.2L19 14l-1-4 4.5 2c1.5-.6 3.5-1 5.5-1 4.5 0 7.5 3.5 7.5 9.5 0 4.5-1.8 8.5-3.5 11.5H15z"/>',
  b: '<path d="M12 36h21v-3H12v3zm3-3h15c0-3.5-2-6.5-5-8 2-1.5 3.5-4 3.5-7 0-4.2-2.7-7.8-6-9.5-3.3 1.7-6 5.3-6 9.5 0 3 1.5 5.5 3.5 7-3 1.5-5 4.5-5 8zm7.5-27.5a2 2 0 1 0 0 4 2 2 0 0 0 0-4z"/>',
  q: '<path d="M11 36h23v-3.5H11V36zm2-3.5h19l2.5-16.5-6.5 6.5-5.5-11-5.5 11-6.5-6.5L13 32.5z"/><circle cx="9.5" cy="13.5" r="2"/><circle cx="22.5" cy="9" r="2"/><circle cx="35.5" cy="13.5" r="2"/>',
  k: '<path d="M21 7h3v3h3v3h-3v3h-3v-3h-3v-3h3V7zm-9 29h21v-3.5H12V36zm1.5-3.5h18c1.5-3 3-6.5 3-10 0-3.5-2.2-6-5.2-6-2.3 0-4.3 1.3-5.3 3.2h-3c-1-1.9-3-3.2-5.3-3.2-3 0-5.2 2.5-5.2 6 0 3.5 1.5 7 3 10z"/>',
};

export function createPieceSvg(type, color, skinId = 'classic', className = 'piece-svg') {
  const skin = getSkinById(skinId);
  const fill = color === 'w' ? skin.whiteFill : skin.blackFill;
  const stroke = color === 'w' ? skin.whiteStroke : skin.blackStroke;
  const strokeWidth = color === 'w' ? '2.2' : '1.7';
  const markup = PIECE_SVGS[type] || '';
  return `<svg class="${className}" viewBox="0 0 45 45" fill="${fill}" stroke="${stroke}" stroke-width="${strokeWidth}" stroke-linejoin="round" aria-hidden="true">${markup}</svg>`;
}
