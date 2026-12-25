/**
 * Global configuration and constants for Chess FPS P2P (Arena Branca)
 */

export const CONFIG = Object.freeze({
  APP_ID: 'chess-fps-arena-branca-v1',
  PROTOCOL_VERSION: 2,
  STORAGE_KEY: 'chess_fps_storage_v1',
  STORAGE_SCHEMA_VERSION: 1,
  MAX_HISTORY_ITEMS: 30,

  // Timing
  ROULETTE_DURATION_MS: 2000,
  VOTE_DURATION_MS: 5500,
  DUEL_DURATION_SEC: 30,
  DUEL_SYNC_HZ: 25,
  HEARTBEAT_INTERVAL_MS: 2000,
  PEER_TIMEOUT_MS: 5500,
  JOIN_TIMEOUT_MS: 20000,

  // Economy rewards
  COINS_PER_DUEL_WIN: 15,
  COINS_MATCH_WIN: 50,
  COINS_MATCH_DRAW: 20,
  COINS_MATCH_COMPLETE: 15,

  // Enabled Minigames (6 total: 4 3D + 2 Tabletop!)
  ACTIVE_MINIGAMES: ['fps_hitscan', 'drag_race', 'archery', 'kart_race', 'tic_tac_toe', 'rps_duel'],

  MINIGAME_META: {
    fps_hitscan: {
      id: 'fps_hitscan',
      title: 'TIRO NORMAL',
      subtitle: 'Arena FPS 72m • Arma por Peça',
      controlsPC: 'WASD: Mover • Mouse: Mirar • Esq.: Atirar • Dir.: Mirar (ADS)',
      controlsMobile: 'Joystick: Mover • Arrastar: Mirar • MIRAR (ADS) • ATIRAR',
    },
    drag_race: {
      id: 'drag_race',
      title: 'ARRANCADA',
      subtitle: 'Drag Race 250m • Câmbio + Nitro',
      controlsPC: 'Espaço: Trocar Marcha (Zona Verde) • Shift: Nitro • A/D: Desviar',
      controlsMobile: 'Botão Vermelho: Marcha • Botão Preto: Nitro • ◀ ▶: Desviar',
    },
    archery: {
      id: 'archery',
      title: 'TIRO COM ARCO',
      subtitle: 'Flecha Parabólica • 2 Acertos',
      controlsPC: 'WASD: Mover • Segurar Clique: Tensionar Arco • Soltar: Disparar',
      controlsMobile: 'Joystick: Mover • Segurar ATIRAR: Tensionar • Soltar: Disparar',
    },
    kart_race: {
      id: 'kart_race',
      title: 'CORRIDA KART',
      subtitle: 'Circuito Oval • 2 Voltas + Turbo',
      controlsPC: 'A/D: Virar • W: Acelerar • Espaço/Shift: Turbo',
      controlsMobile: '◀ ▶: Virar • Botão Vermelho: Turbo',
    },
    tic_tac_toe: {
      id: 'tic_tac_toe',
      title: 'JOGO DA VELHA',
      subtitle: 'Tabuleiro 3×3 • Morte Súbita',
      controlsPC: 'Clique nas casas para fechar 3 em linha!',
      controlsMobile: 'Toque nas casas para fechar 3 em linha!',
    },
    rps_duel: {
      id: 'rps_duel',
      title: 'PEDRA, PAPEL, TESOURA',
      subtitle: 'Duelo Rápido • Melhor de 3',
      controlsPC: 'Escolha Pedra, Papel ou Tesoura — quem fizer 2 pontos vence!',
      controlsMobile: 'Toque em Pedra, Papel ou Tesoura — quem fizer 2 pontos vence!',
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
