/**
 * Chess FPS P2P (Arena Branca) — Main Application Bootstrap
 * Orchestrates FSM, P2P NetworkManager, ChessController, 3D ArenaEngine,
 * InputController, AudioManager, Storage, and UI Views.
 */

import { CONFIG, PHASES } from './config.js';
import { debugConsole } from './core/debugConsole.js';
import {
  BOT_DIFFICULTIES,
  chooseBotChessMove,
  DragBotController,
  FpsBotController,
} from './core/botAI.js';
import { StateManager } from './core/stateManager.js';
import { storage } from './core/storage.js';
import { AudioManager } from './core/audio.js';
import { InputController } from './core/inputController.js';
import { NetworkManager } from './network/networkManager.js';
import { ChessController } from './chess/chessController.js';
import { BoardView } from './chess/boardView.js';
import { ArenaEngine } from './arena/arenaEngine.js';
import { FpsHitscanMinigame } from './arena/minigames/fpsHitscan.js';
import { DragRaceMinigame } from './arena/minigames/dragRace.js';
import { LobbyView } from './ui/lobbyView.js';
import { RouletteView } from './ui/rouletteView.js';
import { HudView } from './ui/hudView.js';

// Initialize explicit on-screen mobile console as early as possible
debugConsole.init();

// ---- Capability check ----
function checkCapabilities() {
  const missing = [];
  if (!window.RTCPeerConnection) missing.push('WebRTC');
  const testCanvas = document.createElement('canvas');
  const gl = testCanvas.getContext('webgl2') || testCanvas.getContext('webgl');
  if (!gl) missing.push('WebGL');
  return missing;
}

// ---- System Banner helper ----
const bannerEl = document.getElementById('system-banner');
const bannerTextEl = document.getElementById('system-banner-text');
document.getElementById('system-banner-close')?.addEventListener('click', () => {
  bannerEl?.classList.add('hidden');
});

function showBanner(message) {
  if (!bannerEl || !bannerTextEl) return;
  bannerTextEl.textContent = message;
  bannerEl.classList.remove('hidden');
}

// ---- Core instances ----
const fsm = new StateManager();
const prefs = storage.getPreferences();
const audio = new AudioManager(prefs);
const network = new NetworkManager();
const chess = new ChessController();
const arena = new ArenaEngine(document.getElementById('arena-container'), {
  onContextLost: () => {
    showBanner('Contexto WebGL perdido. Retornando ao tabuleiro...');
    if (fsm.getPhase() === PHASES.DUEL) {
      cleanupDuel();
      fsm.transition(PHASES.BOARD);
    }
  },
});

const input = new InputController({
  canvasProvider: () => arena.getCanvas(),
  getPreferences: () => storage.getPreferences(),
});

const hud = new HudView();
const roulette = new RouletteView(audio);

// Unlock Web Audio on first user gesture
const unlockAudioOnce = () => audio.unlock();
window.addEventListener('pointerdown', unlockAudioOnce, { once: true });
window.addEventListener('keydown', unlockAudioOnce, { once: true });

// ---- Fullscreen & Landscape Mobile Support ----
let landscapeDismissed = false;
const landscapePromptEl = document.getElementById('landscape-prompt');
const consoleFabEl = document.getElementById('btn-console-fab');

async function toggleFullscreen(forceEnter = false) {
  try {
    if (!document.fullscreenElement) {
      await document.documentElement.requestFullscreen?.();
      if (input.isTouchDevice && screen.orientation?.lock) {
        screen.orientation.lock('landscape').catch(() => {});
      }
    } else if (!forceEnter) {
      await document.exitFullscreen?.();
    }
  } catch {
    // Some mobile browsers (e.g. iOS Safari) restrict fullscreen API
  }
}

function updateLandscapePrompt() {
  if (!landscapePromptEl) return;
  const isPortrait = window.innerHeight > window.innerWidth;
  const shouldShow = input.isTouchDevice && isPortrait && !landscapeDismissed;
  landscapePromptEl.classList.toggle('hidden', !shouldShow);
}

window.addEventListener('resize', updateLandscapePrompt);
window.addEventListener('orientationchange', updateLandscapePrompt);
updateLandscapePrompt();

document.getElementById('btn-fullscreen-lobby')?.addEventListener('click', () => toggleFullscreen(false));
document.getElementById('btn-fullscreen-board')?.addEventListener('click', () => toggleFullscreen(false));
document.getElementById('btn-fullscreen-duel')?.addEventListener('click', () => toggleFullscreen(false));
document.getElementById('btn-landscape-fullscreen')?.addEventListener('click', () => {
  toggleFullscreen(true);
  landscapeDismissed = true;
  updateLandscapePrompt();
});
document.getElementById('btn-landscape-dismiss')?.addEventListener('click', () => {
  landscapeDismissed = true;
  updateLandscapePrompt();
});

// Hide floating LOG button during minigames (ROULETTE & DUEL)
fsm.onChange((nextPhase) => {
  const inMinigame = nextPhase === PHASES.DUEL || nextPhase === PHASES.ROULETTE;
  consoleFabEl?.classList.toggle('hidden', inMinigame);
  if (inMinigame) {
    debugConsole.close();
  }
});

// ---- Session State ----
const session = {
  matchId: null,
  roomCode: null,
  role: null, // 'host' | 'guest'
  localColor: 'w',
  opponentName: 'Oponente',
  isBotMode: false,
  botDifficulty: 'medium',
  botMoveTimer: null,
  matchStartedAt: 0,
  stats: { whiteDuelWins: 0, blackDuelWins: 0, totalDuels: 0 },
  rematchRequestedByLocal: false,
  rematchRequestedByPeer: false,
  awaitingMoveConfirmation: false,
  activeDuel: null, // { minigameId, seed, pendingCapture, durationSec, instance, botController, countdownLeft, timeLeft, lastSyncAt, lastRemoteTimestamp, remoteState, ending }
};

// ---- Board DOM Refs ----
const boardEl = document.getElementById('chess-board');
const boardRoomCodeEl = document.getElementById('board-room-code');
const boardConnStatusEl = document.getElementById('board-conn-status');
const boardPingEl = document.getElementById('board-ping');
const localNameEl = document.getElementById('local-name');
const opponentNameEl = document.getElementById('opponent-name');
const localDotEl = document.getElementById('local-color-dot');
const opponentDotEl = document.getElementById('opponent-color-dot');
const localDuelsEl = document.getElementById('local-duels');
const opponentDuelsEl = document.getElementById('opponent-duels');
const localBarEl = document.getElementById('local-bar');
const opponentBarEl = document.getElementById('opponent-bar');
const turnIndicatorEl = document.getElementById('turn-indicator');
const disconnectModal = document.getElementById('disconnect-modal');
const disconnectMsgEl = document.getElementById('disconnect-message');

// ---- Debug Panel (F3 or ?debug=1) ----
const debugPanel = document.getElementById('debug-panel');
const dbgPhase = document.getElementById('dbg-phase');
const dbgFps = document.getElementById('dbg-fps');
const dbgPing = document.getElementById('dbg-ping');
const dbgIce = document.getElementById('dbg-ice');
const dbgGeo = document.getElementById('dbg-geo');
let debugVisible = new URLSearchParams(window.location.search).get('debug') === '1';
if (debugVisible) debugPanel?.classList.remove('hidden');

window.addEventListener('keydown', (e) => {
  if (e.code === 'F3') {
    e.preventDefault();
    debugVisible = !debugVisible;
    debugPanel?.classList.toggle('hidden', !debugVisible);
  }
});

setInterval(() => {
  if (!debugVisible) return;
  const stats = arena.getDebugStats();
  if (dbgPhase) dbgPhase.textContent = fsm.getPhase();
  if (dbgFps) dbgFps.textContent = String(stats.fps);
  if (dbgPing) dbgPing.textContent = network.pingMs != null ? String(network.pingMs) : '--';
  if (dbgIce) dbgIce.textContent = network.iceType || '--';
  if (dbgGeo) dbgGeo.textContent = String(stats.geometries);
}, 400);

// ---- Lobby View ----
const lobby = new LobbyView({
  onCreateRoom: () => {
    audio.unlock();
    session.isBotMode = false;
    const nick = storage.getPreferences().nickname;
    const code = network.createRoom(nick);
    session.roomCode = code;
    session.role = 'host';
    session.localColor = 'w';
    lobby.showWaiting(code, 'Compartilhe o código ou link. Aguardando oponente...');
  },
  onJoinRoom: (code) => {
    audio.unlock();
    session.isBotMode = false;
    try {
      const nick = storage.getPreferences().nickname;
      const clean = network.joinRoom(code, nick);
      session.roomCode = clean;
      session.role = 'guest';
      session.localColor = 'b';
      lobby.showWaiting(clean, 'Conectando à sala via WebRTC...');
    } catch (err) {
      showBanner(err.message || 'Erro ao entrar na sala.');
    }
  },
  onPlayBot: (difficulty) => {
    audio.unlock();
    network.leaveRoom();
    const diff = BOT_DIFFICULTIES[difficulty] ? difficulty : 'medium';
    session.isBotMode = true;
    session.botDifficulty = diff;
    session.role = 'host';
    session.localColor = 'w';
    session.roomCode = 'SOLO';
    session.opponentName = `Bot (${BOT_DIFFICULTIES[diff].label})`;
    startNewMatch();
  },
  onCancelRoom: () => {
    network.leaveRoom();
    lobby.showInitial();
  },
  onUpdatePreferences: (partial) => {
    const updated = storage.updatePreferences(partial);
    audio.setConfig(updated);
    lobby.applyPreferences(updated);
    updateBoardSoundButton(updated.soundEnabled);
  },
  onClearHistory: () => {
    storage.clearMatchHistory();
    lobby.renderHistory([]);
  },
});

lobby.applyPreferences(prefs);
lobby.renderHistory(storage.getMatchHistory());

// Prefill ?sala=XXXX if present in URL
const urlSala = new URLSearchParams(window.location.search).get('sala');
if (urlSala) {
  lobby.prefillRoomCode(urlSala);
}

// ---- Board View ----
const boardView = new BoardView(boardEl, {
  onSquareClick: handleBoardSquareClick,
});

function updateBoardSoundButton(enabled) {
  const btn = document.getElementById('btn-board-sound');
  if (btn) btn.textContent = enabled ? 'Som: ON' : 'Som: OFF';
}
updateBoardSoundButton(prefs.soundEnabled);

document.getElementById('btn-board-sound')?.addEventListener('click', () => {
  const cur = storage.getPreferences().soundEnabled;
  const updated = storage.updatePreferences({ soundEnabled: !cur });
  audio.setConfig(updated);
  lobby.applyPreferences(updated);
  updateBoardSoundButton(updated.soundEnabled);
});

document.getElementById('btn-resign')?.addEventListener('click', () => {
  if (fsm.getPhase() !== PHASES.BOARD) return;
  if (!window.confirm('Tem certeza que deseja desistir desta partida?')) return;
  if (!session.isBotMode) {
    network.send('match_control', { type: 'RESIGN', color: session.localColor });
  }
  const winner = session.localColor === 'w' ? 'b' : 'w';
  endMatch(winner, 'resign');
});

document.getElementById('btn-rematch')?.addEventListener('click', () => {
  if (session.isBotMode) {
    startNewMatch();
    return;
  }
  if (!network.connected) return;
  if (session.rematchRequestedByPeer) {
    network.send('match_control', { type: 'REMATCH_ACCEPT' });
    startNewMatch();
  } else if (!session.rematchRequestedByLocal) {
    session.rematchRequestedByLocal = true;
    network.send('match_control', { type: 'REMATCH_REQUEST' });
    hud.setRematchStatus('Convite de revanche enviado. Aguardando oponente...', true);
  }
});

const returnToLobby = () => {
  clearTimeout(session.botMoveTimer);
  session.botMoveTimer = null;
  session.isBotMode = false;
  cleanupDuel();
  roulette.cancel();
  network.leaveRoom();
  disconnectModal?.classList.add('hidden');
  lobby.showInitial();
  lobby.renderHistory(storage.getMatchHistory());
  fsm.forceLobby();
};

document.getElementById('btn-back-lobby')?.addEventListener('click', returnToLobby);
document.getElementById('btn-disconnect-lobby')?.addEventListener('click', returnToLobby);

// ---- Match Lifecycle ----
function startNewMatch() {
  clearTimeout(session.botMoveTimer);
  session.botMoveTimer = null;
  cleanupDuel();
  roulette.cancel();
  chess.reset();
  boardView.clearSelection();
  boardView.setPerspective(session.localColor);

  session.matchId = `match_${Date.now()}_${Math.floor(Math.random() * 1000)}`;
  session.matchStartedAt = Date.now();
  session.stats = { whiteDuelWins: 0, blackDuelWins: 0, totalDuels: 0 };
  session.rematchRequestedByLocal = false;
  session.rematchRequestedByPeer = false;
  session.awaitingMoveConfirmation = false;

  if (boardRoomCodeEl) boardRoomCodeEl.textContent = session.roomCode || '----';
  if (boardConnStatusEl) {
    boardConnStatusEl.textContent = session.isBotMode ? 'Modo Solo' : 'Conectado';
    boardConnStatusEl.className = 'status-pill status-connected';
  }
  if (boardPingEl) {
    boardPingEl.textContent = session.isBotMode ? 'Offline' : '-- ms';
  }

  fsm.transition(PHASES.BOARD);
  renderBoardChrome();
}

function maybeScheduleBotChessMove() {
  clearTimeout(session.botMoveTimer);
  session.botMoveTimer = null;
  if (!session.isBotMode) return;
  if (fsm.getPhase() !== PHASES.BOARD) return;
  if (chess.getTurn() !== 'b') return;

  session.botMoveTimer = setTimeout(() => {
    session.botMoveTimer = null;
    if (!session.isBotMode || fsm.getPhase() !== PHASES.BOARD || chess.getTurn() !== 'b') return;
    const move = chooseBotChessMove(chess, session.botDifficulty);
    if (!move) return;
    handleHostAuthoritativeMove(move.from, move.to, move.promotion || 'q');
  }, 650);
}

function renderBoardChrome() {
  const localPrefs = storage.getPreferences();
  const isWhite = session.localColor === 'w';
  if (localNameEl) localNameEl.textContent = `${localPrefs.nickname} (${isWhite ? 'Brancas' : 'Pretas'})`;
  if (opponentNameEl) opponentNameEl.textContent = `${session.opponentName} (${isWhite ? 'Pretas' : 'Brancas'})`;

  if (localDotEl) localDotEl.className = `piece-dot ${isWhite ? 'white' : 'black'}`;
  if (opponentDotEl) opponentDotEl.className = `piece-dot ${isWhite ? 'black' : 'white'}`;

  const localWins = isWhite ? session.stats.whiteDuelWins : session.stats.blackDuelWins;
  const oppWins = isWhite ? session.stats.blackDuelWins : session.stats.whiteDuelWins;
  if (localDuelsEl) localDuelsEl.textContent = `${localWins} ${localWins === 1 ? 'duelo' : 'duelos'}`;
  if (opponentDuelsEl) opponentDuelsEl.textContent = `${oppWins} ${oppWins === 1 ? 'duelo' : 'duelos'}`;

  const turn = chess.getTurn();
  const myTurn = turn === session.localColor;
  localBarEl?.classList.toggle('active-turn', myTurn);
  opponentBarEl?.classList.toggle('active-turn', !myTurn);

  if (turnIndicatorEl) {
    const checkSuffix = chess.inCheck() ? ' • XEQUE!' : '';
    turnIndicatorEl.textContent = myTurn
      ? `Seu turno (${isWhite ? 'Brancas' : 'Pretas'})${checkSuffix}`
      : `Turno do oponente (${turn === 'w' ? 'Brancas' : 'Pretas'})${checkSuffix}`;
    turnIndicatorEl.classList.toggle('your-turn', myTurn);
  }

  boardView.render(chess);
}

// ---- Chess Board Interaction ----
function handleBoardSquareClick(sq) {
  if (fsm.getPhase() !== PHASES.BOARD) return;
  if (session.awaitingMoveConfirmation) return;
  if (chess.getTurn() !== session.localColor) return;

  const selected = boardView.selectedSquare;

  // If clicking a legal target of the currently selected piece
  if (selected && boardView.legalTargets.has(sq)) {
    const moveCheck = chess.inspectMove(selected, sq, 'q');
    boardView.clearSelection();
    if (!moveCheck.valid) {
      renderBoardChrome();
      return;
    }

    if (session.role === 'host') {
      handleHostAuthoritativeMove(selected, sq, 'q');
    } else {
      // Guest sends move intention to Host for validation
      session.awaitingMoveConfirmation = true;
      network.send('chess_move', { from: selected, to: sq, promotion: 'q' });
      renderBoardChrome();
    }
    return;
  }

  // Otherwise select own piece
  const piece = chess.getPiece(sq);
  if (piece && piece.color === session.localColor) {
    if (selected === sq) {
      boardView.clearSelection();
    } else {
      const legalMoves = chess.getLegalMovesFrom(sq);
      boardView.setSelection(sq, legalMoves);
    }
  } else {
    boardView.clearSelection();
  }
  renderBoardChrome();
}

function hostLaunchDuel(pending, forcedMinigameId = null) {
  const pool = CONFIG.ACTIVE_MINIGAMES;
  const minigameId = forcedMinigameId || pool[Math.floor(Math.random() * pool.length)];
  const seed = Math.floor(Math.random() * 1_000_000_000);

  const payload = {
    type: 'DUEL_START',
    minigameId,
    seed,
    pendingCapture: pending,
    durationSec: CONFIG.DUEL_DURATION_SEC,
  };
  network.send('duel_lifecycle', payload);
  beginRouletteAndDuel(payload);
}

function handleHostAuthoritativeMove(from, to, promotion = 'q') {
  const check = chess.inspectMove(from, to, promotion);
  if (!check.valid) {
    network.send('chess_move', {
      accepted: false,
      reason: 'INVALID_MOVE',
      fen: chess.getFen(),
    });
    renderBoardChrome();
    return;
  }

  if (check.isCapture) {
    const pending = chess.setPendingCapture(from, to, promotion);
    hostLaunchDuel(pending);
    return;
  }

  // Simple non-capture move
  const res = chess.applySimpleMove(from, to, promotion);
  if (!res.ok) return;

  audio.playMove();
  network.send('chess_move', {
    accepted: true,
    fen: res.fen,
    lastMove: res.lastMove,
    holdGameOver: Boolean(res.possibleCheckmate),
  });

  renderBoardChrome();

  // "Xeque-Mate Possível": give the King a survival duel in FPS Arena!
  if (res.possibleCheckmate) {
    setTimeout(() => {
      if (fsm.getPhase() === PHASES.BOARD) {
        hostLaunchDuel(res.possibleCheckmate, 'fps_hitscan');
      }
    }, 550);
    return;
  }

  if (res.gameOver?.over) {
    endMatch(res.gameOver.winner, res.gameOver.reason);
    return;
  }

  maybeScheduleBotChessMove();
}

// ---- Roulette & 3D Duel Orchestration ----
function beginRouletteAndDuel(duelConfig) {
  session.awaitingMoveConfirmation = false;
  boardView.clearSelection();
  chess.pendingCapture = duelConfig.pendingCapture;

  fsm.transition(PHASES.ROULETTE);
  roulette.spin({
    minigameId: duelConfig.minigameId,
    pendingCapture: duelConfig.pendingCapture,
    isTouch: input.isTouchDevice,
    onComplete: () => {
      if (fsm.getPhase() !== PHASES.ROULETTE) return;
      startDuelArena(duelConfig);
    },
  });
}

function startDuelArena(duelConfig) {
  fsm.transition(PHASES.DUEL);

  const { scene, camera } = arena.createFreshScene(
    duelConfig.minigameId === 'drag_race'
      ? { fogNear: 45, fogFar: 180 }
      : { fogNear: 36, fogFar: 135 }
  );

  const localPrefs = storage.getPreferences();
  hud.setPlayerNames(localPrefs.nickname, session.opponentName);
  hud.updateTimer(duelConfig.durationSec || CONFIG.DUEL_DURATION_SEC);

  const duelCtx = {
    scene,
    camera,
    role: session.role,
    localColor: session.localColor,
    seed: duelConfig.seed,
    pendingCapture: duelConfig.pendingCapture,
    audio,
    hud,
    sendEvent: (ev) => {
      if (!session.isBotMode) network.send('duel_event', ev);
    },
    onFinish: (winnerColor, reason) => {
      if (session.role === 'host') {
        hostConcludeDuel(winnerColor, reason);
      }
    },
  };

  const instance =
    duelConfig.minigameId === 'drag_race'
      ? new DragRaceMinigame(duelCtx)
      : new FpsHitscanMinigame(duelCtx);

  instance.init();

  const botController = session.isBotMode
    ? duelConfig.minigameId === 'drag_race'
      ? new DragBotController(instance, session.botDifficulty)
      : new FpsBotController(instance, session.botDifficulty)
    : null;

  const duelState = {
    minigameId: duelConfig.minigameId,
    seed: duelConfig.seed,
    pendingCapture: duelConfig.pendingCapture,
    durationSec: duelConfig.durationSec || CONFIG.DUEL_DURATION_SEC,
    instance,
    botController,
    countdownLeft: 3.0,
    lastCountdownDigit: 4,
    timeLeft: duelConfig.durationSec || CONFIG.DUEL_DURATION_SEC,
    lastSyncAt: 0,
    lastRemoteTimestamp: 0,
    remoteState: null,
    ending: false,
  };
  session.activeDuel = duelState;

  input.activate(duelConfig.minigameId);

  const syncIntervalMs = 1000 / CONFIG.DUEL_SYNC_HZ;

  arena.start(instance, (dt) => {
    const d = session.activeDuel;
    if (!d || d.ending) return;

    const frameInput = input.poll();

    // 3-2-1 countdown phase
    let locked = false;
    if (d.countdownLeft > 0) {
      locked = true;
      d.countdownLeft = Math.max(0, d.countdownLeft - dt);
      const digit = Math.ceil(d.countdownLeft);
      if (digit !== d.lastCountdownDigit) {
        d.lastCountdownDigit = digit;
        if (digit > 0) {
          hud.showCountdown(String(digit));
          audio.playCountdown(false);
        } else {
          hud.showCountdown('JÁ!');
          audio.playCountdown(true);
          setTimeout(() => hud.showCountdown(''), 550);
        }
      }
    } else {
      d.timeLeft = Math.max(0, d.timeLeft - dt);
      hud.updateTimer(d.timeLeft);

      if (d.timeLeft <= 0 && session.role === 'host' && !d.ending) {
        const timeoutWinner = d.instance.getTimeoutWinner(d.pendingCapture.attackerColor);
        hostConcludeDuel(timeoutWinner, 'timeout');
        return;
      }
    }

    if (d.botController) {
      d.remoteState = d.botController.update(dt, locked);
    }

    d.instance.update(dt, frameInput, d.remoteState, { locked });

    // 25 Hz state broadcast (P2P only)
    if (!session.isBotMode) {
      const now = performance.now();
      if (now - d.lastSyncAt >= syncIntervalMs) {
        d.lastSyncAt = now;
        network.send('duel_state', d.instance.getLocalState());
      }
    }
  });
}

function hostConcludeDuel(winnerColor, reason) {
  const d = session.activeDuel;
  if (!d || d.ending) return;
  d.ending = true;

  if (winnerColor === 'w') session.stats.whiteDuelWins += 1;
  else session.stats.blackDuelWins += 1;
  session.stats.totalDuels += 1;

  const resolved = chess.resolveDuelOutcome(winnerColor, d.pendingCapture);
  const nextKingDuel = resolved.possibleCheckmate || resolved.followUpDuel || null;

  const endPayload = {
    type: 'DUEL_END',
    winnerColor,
    reason,
    resultingFen: resolved.fen || chess.getFen(),
    lastMove: resolved.lastMove || null,
    gameOver: nextKingDuel ? { over: false } : (resolved.gameOver || { over: false }),
    hasFollowUpDuel: Boolean(nextKingDuel),
    stats: { ...session.stats },
  };

  if (!session.isBotMode) {
    network.send('duel_lifecycle', endPayload);
  }
  applyDuelEndAndReturn(endPayload, nextKingDuel);
}

function applyDuelEndAndReturn(payload, hostNextKingDuel = null) {
  const d = session.activeDuel;
  if (d) d.ending = true;

  const didWinDuel = payload.winnerColor === session.localColor;
  if (didWinDuel) audio.playVictory();
  else audio.playDefeat();

  hud.showBanner(didWinDuel ? 'VOCÊ VENCEU O DUELO!' : 'OPONENTE VENCEU O DUELO!', 1400);

  if (payload.stats) {
    session.stats = { ...session.stats, ...payload.stats };
  }

  // Sync authoritative board FEN
  if (session.role === 'guest' && payload.resultingFen) {
    try {
      chess.loadFen(payload.resultingFen, payload.lastMove || null);
      chess.movesCount += 1;
    } catch {
      // King eliminated terminal FEN -> handled by gameOver below
    }
  }

  setTimeout(() => {
    cleanupDuel();
    if (payload.gameOver?.over) {
      endMatch(payload.gameOver.winner, payload.gameOver.reason);
    } else if (fsm.getPhase() === PHASES.DUEL) {
      fsm.transition(PHASES.BOARD);
      renderBoardChrome();

      if (session.role === 'host' && hostNextKingDuel) {
        setTimeout(() => {
          if (fsm.getPhase() === PHASES.BOARD) {
            hostLaunchDuel(hostNextKingDuel, 'fps_hitscan');
          }
        }, 650);
      } else {
        maybeScheduleBotChessMove();
      }
    }
  }, 1100);
}

function cleanupDuel() {
  input.deactivate();
  hud.showCountdown('');
  arena.unloadMinigame();
  session.activeDuel = null;
}

// ---- Game Over & Local History ----
function endMatch(winner, reason) {
  cleanupDuel();
  roulette.cancel();

  const durationSeconds = session.matchStartedAt
    ? Math.max(1, Math.round((Date.now() - session.matchStartedAt) / 1000))
    : 0;

  storage.saveMatchResult({
    id: session.matchId || `match_${Date.now()}`,
    finishedAt: new Date().toISOString(),
    opponentName: session.opponentName,
    winner,
    localPlayerColor: session.localColor,
    reason,
    durationSeconds,
    score: {
      whiteDuelWins: session.stats.whiteDuelWins,
      blackDuelWins: session.stats.blackDuelWins,
      totalMoves: chess.movesCount,
    },
  });

  if (winner === session.localColor) audio.playVictory();
  else if (winner !== 'draw') audio.playDefeat();

  hud.renderGameOver({
    winner,
    localColor: session.localColor,
    reason,
    durationSeconds,
    movesCount: chess.movesCount,
    whiteDuelWins: session.stats.whiteDuelWins,
    blackDuelWins: session.stats.blackDuelWins,
    peerConnected: session.isBotMode || network.connected,
  });

  fsm.transition(PHASES.GAME_OVER);
}

// ---- Network Event Wiring ----
network.on('peer_connected', () => {
  lobby.setStatus('Conectado', 'connected');
  startNewMatch();
});

network.on('join_timeout', ({ message }) => {
  if (fsm.getPhase() === PHASES.LOBBY) {
    lobby.setWaitingMessage(message);
    lobby.setStatus('Sem resposta', 'error');
  }
});

network.on('ping_update', ({ pingMs }) => {
  if (boardPingEl) boardPingEl.textContent = `${pingMs} ms`;
});

network.on('peer_disconnected', ({ reason }) => {
  if (fsm.getPhase() === PHASES.GAME_OVER) {
    hud.setRematchStatus('Oponente desconectou.', true);
    return;
  }
  if (fsm.getPhase() !== PHASES.LOBBY) {
    cleanupDuel();
    roulette.cancel();
    if (disconnectMsgEl) disconnectMsgEl.textContent = reason || 'A conexão P2P foi encerrada.';
    disconnectModal?.classList.remove('hidden');
  }
});

network.on('handshake', (data) => {
  if (data.protocolVersion !== CONFIG.PROTOCOL_VERSION) {
    showBanner('Versão incompatível detectada. Atualize a página para sincronizar.');
  }
  if (typeof data.nickname === 'string' && data.nickname.trim()) {
    session.opponentName = data.nickname.trim().slice(0, 18);
    if (fsm.getPhase() === PHASES.BOARD) {
      renderBoardChrome();
    }
  }
});

network.on('chess_move', (data) => {
  if (fsm.getPhase() !== PHASES.BOARD) return;

  if (session.role === 'host') {
    // Guest requested a move -> validate authoritatively
    if (typeof data.from === 'string' && typeof data.to === 'string') {
      if (chess.getTurn() !== 'b') {
        network.send('chess_move', { accepted: false, reason: 'NOT_YOUR_TURN', fen: chess.getFen() });
        return;
      }
      handleHostAuthoritativeMove(data.from, data.to, data.promotion || 'q');
    }
  } else {
    // Guest receives confirmation or rejection from Host
    session.awaitingMoveConfirmation = false;
    if (data.accepted && typeof data.fen === 'string') {
      try {
        chess.loadFen(data.fen, data.lastMove || null);
        chess.movesCount += 1;
        audio.playMove();
        renderBoardChrome();
        if (!data.holdGameOver) {
          const over = chess.getGameOverState();
          if (over.over) endMatch(over.winner, over.reason);
        }
      } catch (err) {
        console.warn('[Chess] Failed to load confirmed FEN:', err);
      }
    } else if (data.accepted === false && typeof data.fen === 'string') {
      try {
        chess.loadFen(data.fen);
        renderBoardChrome();
      } catch {
        // ignore
      }
      showBanner('Lance rejeitado pelo Host. Tabuleiro ressincronizado.');
    }
  }
});

network.on('duel_lifecycle', (data) => {
  if (data.type === 'DUEL_START' && session.role === 'guest') {
    if (fsm.getPhase() !== PHASES.BOARD) return;
    beginRouletteAndDuel(data);
  } else if (data.type === 'DUEL_END' && session.role === 'guest') {
    if (fsm.getPhase() !== PHASES.DUEL && fsm.getPhase() !== PHASES.ROULETTE) return;
    applyDuelEndAndReturn(data);
  }
});

network.on('duel_state', (data) => {
  const d = session.activeDuel;
  if (!d || fsm.getPhase() !== PHASES.DUEL) return;
  if (typeof data.t !== 'number' || !Number.isFinite(data.t)) return;
  // Discard out-of-order packets
  if (data.t <= d.lastRemoteTimestamp) return;
  d.lastRemoteTimestamp = data.t;
  d.remoteState = data;
});

network.on('duel_event', (data) => {
  const d = session.activeDuel;
  if (!d || fsm.getPhase() !== PHASES.DUEL) return;
  d.instance.onNetworkEvent(data);
});

network.on('match_control', (data) => {
  if (data.type === 'RESIGN') {
    if (fsm.getPhase() === PHASES.BOARD || fsm.getPhase() === PHASES.DUEL || fsm.getPhase() === PHASES.ROULETTE) {
      const winner = data.color === 'w' ? 'b' : 'w';
      endMatch(winner, 'resign');
    }
  } else if (data.type === 'REMATCH_REQUEST') {
    session.rematchRequestedByPeer = true;
    if (session.rematchRequestedByLocal) {
      network.send('match_control', { type: 'REMATCH_ACCEPT' });
      startNewMatch();
    } else {
      hud.setRematchStatus('Oponente quer revanche! Clique em "Revanche" para aceitar.');
    }
  } else if (data.type === 'REMATCH_ACCEPT') {
    startNewMatch();
  }
});

// ---- Startup Capability Validation ----
const missingCaps = checkCapabilities();
if (missingCaps.length > 0) {
  showBanner(`Seu navegador não suporta recursos obrigatórios: ${missingCaps.join(', ')}.`);
}
