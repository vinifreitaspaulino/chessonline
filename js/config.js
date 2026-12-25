/**
 * Global configuration and constants for Chess Online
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
  JOIN_TIMEOUT_MS: 24000,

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
      controlsPC: 'WASD: Mover • Mouse: Mirar • Esq.: Atirar/ADS • R: Recarregar',
      controlsMobile: 'Joystick: Mover • Arrastar: Mirar • Bala: Atirar/ADS • Balas: Recarregar',
      controlsGamepad: 'LS: Mover • RS: Mirar • RT/A: Atirar/ADS • LT: Mirar • X: Recarregar',
    },
    drag_race: {
      id: 'drag_race',
      title: 'ARRANCADA',
      subtitle: 'Drag Race 500m • Acelerador + Câmbio + Nitro',
      controlsPC: 'W: Acelerar • Espaço: Marcha • Shift: Nitro • A/D: Desviar',
      controlsMobile: 'Pedal: Acelerar • Setas ↑: Marcha • Chama: Nitro • ◀ ▶: Desviar',
      controlsGamepad: 'RT: Acelerar • A: Marcha • RB/X: Nitro • LS/D-Pad: Desviar',
    },
    archery: {
      id: 'archery',
      title: 'TIRO COM ARCO',
      subtitle: 'Flecha Parabólica • 2 Acertos',
      controlsPC: 'WASD: Mover • Segurar Clique: Tensionar • Soltar: Disparar',
      controlsMobile: 'Joystick: Mover • Segurar Arco: Tensionar • Soltar: Disparar',
      controlsGamepad: 'LS: Mover • RS: Mirar • Segurar RT/A: Tensionar • Soltar: Disparar',
    },
    kart_race: {
      id: 'kart_race',
      title: 'CORRIDA KART',
      subtitle: '3 Pistas Grandes • Acelerador + Nitro + Poderes',
      controlsPC: 'W: Acelerar • A/D: Virar • Shift: Nitro • E/Espaço: Poder',
      controlsMobile: 'Pedal: Acelerar • ◀ ▶: Virar • Chama: Nitro • Ícone: Poder',
      controlsGamepad: 'RT/A: Acelerar • LS: Virar • RB/X: Nitro • LT/LB: Usar Poder',
    },
    tic_tac_toe: {
      id: 'tic_tac_toe',
      title: 'JOGO DA VELHA',
      subtitle: 'Tabuleiro 3×3 • Morte Súbita',
      controlsPC: 'Clique nas casas para fechar 3 em linha!',
      controlsMobile: 'Toque nas casas para fechar 3 em linha!',
      controlsGamepad: 'D-Pad/LS: Mover • A/RT: Marcar casa',
    },
    rps_duel: {
      id: 'rps_duel',
      title: 'PEDRA, PAPEL, TESOURA',
      subtitle: 'Duelo Rápido • Melhor de 3',
      controlsPC: 'Escolha Pedra, Papel ou Tesoura — quem fizer 2 pontos vence!',
      controlsMobile: 'Toque em Pedra, Papel ou Tesoura — quem fizer 2 pontos vence!',
      controlsGamepad: 'X: Pedra • Y: Papel • B: Tesoura (ou D-Pad + A)',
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
