/**
 * Global configuration and constants for Chess FPS P2P (Arena Branca)
 */

export const CONFIG = Object.freeze({
  APP_ID: 'chess-fps-arena-branca-v1',
  PROTOCOL_VERSION: 1,
  STORAGE_KEY: 'chess_fps_storage_v1',
  STORAGE_SCHEMA_VERSION: 1,
  MAX_HISTORY_ITEMS: 30,

  // Timing
  ROULETTE_DURATION_MS: 2000,
  DUEL_DURATION_SEC: 30,
  DUEL_SYNC_HZ: 25,
  HEARTBEAT_INTERVAL_MS: 2000,
  PEER_TIMEOUT_MS: 5500,
  JOIN_TIMEOUT_MS: 20000,

  // Enabled MVP Minigames
  ACTIVE_MINIGAMES: ['fps_hitscan', 'drag_race'],

  MINIGAME_META: {
    fps_hitscan: {
      id: 'fps_hitscan',
      title: 'TIRO NORMAL',
      subtitle: 'Arena FPS Hitscan • 100 HP',
      controlsPC: 'WASD: Mover • Mouse: Mirar • Clique: Atirar',
      controlsMobile: 'Joystick Esq.: Mover • Arrastar Dir.: Mirar • Botão Vermelho: Atirar',
    },
    drag_race: {
      id: 'drag_race',
      title: 'ARRANCADA',
      subtitle: 'Drag Race 250m • Câmbio + Nitro',
      controlsPC: 'Espaço: Trocar Marcha (Zona Verde) • Shift: Nitro • A/D: Desviar',
      controlsMobile: 'Botão Vermelho: Marcha • Botão Preto: Nitro • ◀ ▶: Desviar',
    },
  },

  // Palette (Arena Branca)
  COLORS: {
    BG_HEX: 0xf8f9fa,
    FOG_HEX: 0xf8f9fa,
    WHITE_PIECE: 0xffffff,
    BLACK_PIECE: 0x15181e,
    ACCENT_RED: 0xe63946,
    GRID_PRIMARY: 0x222630,
    GRID_SECONDARY: 0xd4d8e0,
  },
});

export const PHASES = Object.freeze({
  LOBBY: 'LOBBY',
  BOARD: 'BOARD',
  ROULETTE: 'ROULETTE',
  DUEL: 'DUEL',
  GAME_OVER: 'GAME_OVER',
});
