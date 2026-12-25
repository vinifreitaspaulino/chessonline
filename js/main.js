/**
 * Chess FPS P2P (Arena Branca) — Main Application Bootstrap
 * Orchestrates FSM, P2P NetworkManager, Solo Bot Mode, ChessController,
 * Live Move History & Replay, Saved History Replay, Per-Piece Skin Shop & Sync,
 * 4 3D Minigames (FPS, Drag Race, Archery, Kart Race), Pre-Match Rules & Voting/Choice.
 */

import { CONFIG, PHASES } from './config.js';
import { debugConsole } from './core/debugConsole.js';
import {
  ArcheryBotController,
  BOT_DIFFICULTIES,
  chooseBotChessMove,
  DragBotController,
  FpsBotController,
  KartBotController,
} from './core/botAI.js';
import {
  createPieceSvg,
  DEFAULT_EQUIPPED_SKINS,
  PIECE_NAMES,
  sanitizeEquippedSkins,
} from './core/skins.js';
import { StateManager } from './core/stateManager.js';
import { storage } from './core/storage.js';
import { AudioManager } from './core/audio.js';
import { InputController } from './core/inputController.js';
import { gamepad, GP_BTN } from './core/gamepad.js';
import { NetworkManager } from './network/networkManager.js';
import { ChessController } from './chess/chessController.js?v=20261225c';
import { BoardView } from './chess/boardView.js?v=20261225c';
import { analyzeMatchMoves } from './chess/matchAnalyzer.js?v=20261225c';
import { ArenaEngine } from './arena/arenaEngine.js';
import { FpsHitscanMinigame } from './arena/minigames/fpsHitscan.js';
import { DragRaceMinigame } from './arena/minigames/dragRace.js';
import { ArcheryMinigame } from './arena/minigames/archery.js';
import { KartRaceMinigame } from './arena/minigames/kartRace.js';
import { TicTacToeMinigame } from './arena/minigames/ticTacToe.js';
import { RpsDuelMinigame } from './arena/minigames/rpsDuel.js';
import { LobbyView } from './ui/lobbyView.js?v=20261225c';
import { ShopView } from './ui/shopView.js';
import { RouletteView } from './ui/rouletteView.js';
import { HudView } from './ui/hudView.js?v=20261225c';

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
    // Some mobile browsers restrict fullscreen API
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

// Hide floating LOG button & block Settings Modal during minigames (ROULETTE & DUEL)
fsm.onChange((nextPhase) => {
  const inMinigame = nextPhase === PHASES.DUEL || nextPhase === PHASES.ROULETTE;
  consoleFabEl?.classList.toggle('hidden', inMinigame);
  if (inMinigame) {
    debugConsole.close();
  }
  shop.setLocked(nextPhase !== PHASES.LOBBY);
  lobby.setSettingsLocked(inMinigame);
  if (typeof refreshKeyBadges === 'function') refreshKeyBadges();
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
  coinsEarnedThisMatch: 0,
  matchRules: {
    gameMode: prefs.gameMode || 'party', // 'classic' | 'party'
    enabledMinigames: [...prefs.enabledMinigames],
    selectionMode: prefs.selectionMode || 'random',
  },
  skins: {
    w: { ...DEFAULT_EQUIPPED_SKINS },
    b: { ...DEFAULT_EQUIPPED_SKINS },
  },
  moveLog: [], // [{ ply, notation, fen, lastMove, duel }]
  replayIndex: 0, // === moveLog.length - 1 when live
  stats: { whiteDuelWins: 0, blackDuelWins: 0, totalDuels: 0 },
  rematchRequestedByLocal: false,
  rematchRequestedByPeer: false,
  awaitingMoveConfirmation: false,
  pendingVote: null, // { pendingCapture, votes: { w, b }, timerId }
  pendingResume: null, // interrupted match snapshot to resume on peer_connected
  activeDuel: null,
};

// ---- Board DOM Refs ----
const boardEl = document.getElementById('chess-board');
const boardRoomCodeEl = document.getElementById('board-room-code');
const boardModeBadgeEl = document.getElementById('board-mode-badge');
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
const boardHintEl = document.getElementById('board-hint');
const boardLegendEl = document.getElementById('board-controls-legend');
const disconnectModal = document.getElementById('disconnect-modal');
const disconnectMsgEl = document.getElementById('disconnect-message');
const disconnectRecoverNoteEl = document.getElementById('disconnect-recover-note');
const btnDisconnectRecover = document.getElementById('btn-disconnect-recover');

// Live Move History & Replay DOM Refs
const moveListEl = document.getElementById('move-list');
const replayBannerEl = document.getElementById('replay-banner');
const replayBannerTextEl = document.getElementById('replay-banner-text');
const btnReplayFirst = document.getElementById('btn-replay-first');
const btnReplayPrev = document.getElementById('btn-replay-prev');
const btnReplayNext = document.getElementById('btn-replay-next');
const btnReplayLive = document.getElementById('btn-replay-live');
const btnReturnLive = document.getElementById('btn-return-live');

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

// ---- Skin Shop View ----
const shop = new ShopView({
  storage,
  audio,
  onSkinsChanged: () => {
    shop.refreshCoins();
  },
});

// ---- Post-Game Analysis & Saved History Replay Modal ----
const historyReplayModal = document.getElementById('history-replay-modal');
const historyReplayTitle = document.getElementById('history-replay-title');
const historyReplayMeta = document.getElementById('history-replay-meta');
const historyReplayMovesEl = document.getElementById('history-replay-moves');
const analysisAccWEl = document.getElementById('analysis-acc-w');
const analysisAccBEl = document.getElementById('analysis-acc-b');
const analysisCountsWEl = document.getElementById('analysis-counts-w');
const analysisCountsBEl = document.getElementById('analysis-counts-b');
const analysisGraphSvg = document.getElementById('analysis-graph-svg');
const analysisEvalFillEl = document.getElementById('analysis-eval-fill');
const analysisEvalScoreEl = document.getElementById('analysis-eval-score');
const analysisVerdictEl = document.getElementById('analysis-move-verdict');
const historyBoardView = new BoardView(document.getElementById('history-replay-board'));
let historyReplayState = { moves: [], analysis: null, index: 0 };

function formatCountsLine(c) {
  if (!c) return '';
  return `★${c.best || 0}  ✓${c.good || 0}  ?!${c.inaccuracy || 0}  ?${c.mistake || 0}  ??${c.blunder || 0}`;
}

function renderAnalysisGraph() {
  if (!analysisGraphSvg || !historyReplayState.analysis) return;
  const plies = historyReplayState.analysis.plies;
  const n = plies.length;
  if (n < 2) {
    analysisGraphSvg.innerHTML = '';
    return;
  }

  const w = 320;
  const h = 62;
  const pts = plies.map((p, i) => {
    const x = (i / Math.max(1, n - 1)) * w;
    const y = h - (p.whitePct / 100) * h;
    return [x, y];
  });

  const linePath = pts.map(([x, y], i) => `${i === 0 ? 'M' : 'L'} ${x.toFixed(1)} ${y.toFixed(1)}`).join(' ');
  const areaPath = `${linePath} L ${w} ${h} L 0 ${h} Z`;
  const curIdx = Math.max(0, Math.min(n - 1, historyReplayState.index));
  const [cx, cy] = pts[curIdx];

  analysisGraphSvg.innerHTML = `
    <line x1="0" y1="${(h / 2).toFixed(1)}" x2="${w}" y2="${(h / 2).toFixed(1)}" stroke="rgba(255,255,255,0.2)" stroke-dasharray="3 3" stroke-width="1"/>
    <path d="${areaPath}" fill="rgba(255,255,255,0.88)"/>
    <path d="${linePath}" fill="none" stroke="#e63946" stroke-width="1.8"/>
    <line x1="${cx.toFixed(1)}" y1="0" x2="${cx.toFixed(1)}" y2="${h}" stroke="#e63946" stroke-width="1.6"/>
    <circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="3.4" fill="#e63946" stroke="#ffffff" stroke-width="1.2"/>
  `;
}

analysisGraphSvg?.addEventListener('click', (e) => {
  const plies = historyReplayState.analysis?.plies;
  if (!plies || plies.length < 2) return;
  const rect = analysisGraphSvg.getBoundingClientRect();
  const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / Math.max(1, rect.width)));
  historyReplayState.index = Math.round(ratio * (plies.length - 1));
  audio.playUiClick();
  renderHistoryReplayFrame();
});

function openHistoryReplay(matchEntry) {
  if (!matchEntry || !Array.isArray(matchEntry.moves) || matchEntry.moves.length === 0) return;
  const analysis = analyzeMatchMoves(matchEntry.moves);
  historyReplayState = {
    moves: matchEntry.moves,
    analysis,
    index: matchEntry.moves.length - 1,
  };
  historyBoardView.setPerspective(matchEntry.localPlayerColor || 'w');
  historyBoardView.setSkins('w', matchEntry.skins?.w || storage.getEconomy().equippedSkins);
  historyBoardView.setSkins('b', matchEntry.skins?.b || DEFAULT_EQUIPPED_SKINS);
  if (historyReplayTitle) {
    historyReplayTitle.textContent = `📊 Análise vs ${matchEntry.opponentName || 'Oponente'}`;
  }
  if (historyReplayMeta) {
    historyReplayMeta.textContent = `${matchEntry.score?.totalMoves ?? Math.max(0, matchEntry.moves.length - 1)} lances • Duelos ${matchEntry.score?.whiteDuelWins ?? 0}×${matchEntry.score?.blackDuelWins ?? 0}`;
  }
  if (analysisAccWEl) analysisAccWEl.textContent = `${analysis.accuracy.w.toFixed(1)}%`;
  if (analysisAccBEl) analysisAccBEl.textContent = `${analysis.accuracy.b.toFixed(1)}%`;
  if (analysisCountsWEl) analysisCountsWEl.textContent = formatCountsLine(analysis.counts.w);
  if (analysisCountsBEl) analysisCountsBEl.textContent = formatCountsLine(analysis.counts.b);

  renderHistoryReplayFrame();
  historyReplayModal?.classList.remove('hidden');
}

function renderHistoryReplayFrame() {
  const { moves, analysis, index } = historyReplayState;
  const entry = moves[index];
  const plyInfo = analysis?.plies?.[index];

  if (entry?.fen) {
    historyBoardView.renderFromFen(entry.fen, entry.lastMove || null);
  }
  if (plyInfo) {
    if (analysisEvalFillEl) analysisEvalFillEl.style.height = `${plyInfo.whitePct.toFixed(1)}%`;
    if (analysisEvalScoreEl) analysisEvalScoreEl.textContent = plyInfo.evalText;
    if (analysisVerdictEl) {
      const cls = plyInfo.classification;
      analysisVerdictEl.className = `analysis-verdict ${cls ? cls.cls : ''}`;
      if (index === 0 || !cls) {
        analysisVerdictEl.textContent = `Posição inicial • Pontuação: ${plyInfo.evalText}`;
      } else {
        const sideLabel = plyInfo.mover === 'w' ? 'Brancas' : 'Pretas';
        analysisVerdictEl.textContent = `${index}. ${plyInfo.notation} (${sideLabel}) • ${cls.symbol} ${cls.label} • Nota: ${plyInfo.evalText}`;
      }
    }
  }

  renderAnalysisGraph();

  if (historyReplayMovesEl) {
    historyReplayMovesEl.innerHTML = '';
    moves.forEach((m, idx) => {
      if (idx === 0) return;
      const pInfo = analysis?.plies?.[idx];
      const cls = pInfo?.classification;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `move-pill ${idx === index ? 'active' : ''} ${m.duel ? 'duel-move' : ''} ${cls ? cls.cls : ''}`;
      const sym = cls ? ` ${cls.symbol}` : '';
      btn.textContent = `${idx}. ${m.notation}${sym}`;
      btn.addEventListener('click', () => {
        audio.playUiClick();
        historyReplayState.index = idx;
        renderHistoryReplayFrame();
      });
      historyReplayMovesEl.appendChild(btn);
    });
  }
}

document.getElementById('btn-analyze-match')?.addEventListener('click', () => {
  audio.playUiClick();
  openHistoryReplay({
    opponentName: session.opponentName,
    localPlayerColor: session.localColor,
    skins: session.skins,
    score: {
      whiteDuelWins: session.stats.whiteDuelWins,
      blackDuelWins: session.stats.blackDuelWins,
      totalMoves: chess.movesCount,
    },
    moves: session.moveLog,
  });
});

document.getElementById('btn-close-history-replay')?.addEventListener('click', () => {
  audio.playUiClick();
  historyReplayModal?.classList.add('hidden');
});
historyReplayModal?.addEventListener('click', (e) => {
  if (e.target === historyReplayModal) historyReplayModal.classList.add('hidden');
});
document.getElementById('btn-hreplay-first')?.addEventListener('click', () => {
  historyReplayState.index = 0;
  renderHistoryReplayFrame();
});
document.getElementById('btn-hreplay-prev')?.addEventListener('click', () => {
  historyReplayState.index = Math.max(0, historyReplayState.index - 1);
  renderHistoryReplayFrame();
});
document.getElementById('btn-hreplay-next')?.addEventListener('click', () => {
  historyReplayState.index = Math.min(historyReplayState.moves.length - 1, historyReplayState.index + 1);
  renderHistoryReplayFrame();
});
document.getElementById('btn-hreplay-last')?.addEventListener('click', () => {
  historyReplayState.index = historyReplayState.moves.length - 1;
  renderHistoryReplayFrame();
});

function createOnlineRoom({ recover = false } = {}) {
  audio.unlock();
  const curPrefs = storage.getPreferences();
  const mySkins = storage.getEconomy().equippedSkins;
  const saved = recover ? storage.getInterruptedMatch() : null;

  session.isBotMode = false;
  session.role = 'host';
  session.localColor = 'w';
  session.pendingResume = saved && saved.fen ? saved : null;
  session.matchRules =
    saved?.matchRules && typeof saved.matchRules === 'object'
      ? {
          gameMode: saved.matchRules.gameMode === 'classic' ? 'classic' : 'party',
          enabledMinigames: Array.isArray(saved.matchRules.enabledMinigames)
            ? [...saved.matchRules.enabledMinigames]
            : [...curPrefs.enabledMinigames],
          selectionMode: saved.matchRules.selectionMode || curPrefs.selectionMode || 'random',
        }
      : {
          gameMode: curPrefs.gameMode || 'party',
          enabledMinigames: [...curPrefs.enabledMinigames],
          selectionMode: curPrefs.selectionMode || 'random',
        };
  session.skins.w = sanitizeEquippedSkins(mySkins);
  session.skins.b = { ...DEFAULT_EQUIPPED_SKINS };

  const handshakeExtra = {
    equippedSkins: session.skins.w,
    matchRules: session.matchRules,
  };
  if (session.pendingResume) {
    handshakeExtra.resumeState = {
      fen: session.pendingResume.fen,
      lastMove: session.pendingResume.lastMove || null,
      movesCount: session.pendingResume.movesCount || 0,
      stats: session.pendingResume.stats || { whiteDuelWins: 0, blackDuelWins: 0, totalDuels: 0 },
      moveLog: Array.isArray(session.pendingResume.moveLog) ? session.pendingResume.moveLog : [],
    };
  }

  const code = network.createRoom(curPrefs.nickname, handshakeExtra, {
    forceRelay: Boolean(curPrefs.forceRelay),
  });
  session.roomCode = code;
  shop.setLocked(true); // Skins locked once room is created!
  lobby.showWaiting(
    code,
    session.pendingResume
      ? '♻ Sala de recuperação criada! Compartilhe o código para retomar a última partida de onde parou.'
      : curPrefs.forceRelay
        ? 'Sala criada (Modo Relay Wi-Fi). Compartilhe o código ou link...'
        : 'Compartilhe o código ou link. Aguardando oponente...'
  );
}

// ---- Lobby View ----
const lobby = new LobbyView({
  audio,
  onCreateRoom: ({ recover = false } = {}) => {
    createOnlineRoom({ recover });
  },
  onJoinRoom: (code) => {
    audio.unlock();
    const curPrefs = storage.getPreferences();
    const mySkins = storage.getEconomy().equippedSkins;
    session.isBotMode = false;
    session.role = 'guest';
    session.localColor = 'b';
    session.pendingResume = null;
    session.skins.b = sanitizeEquippedSkins(mySkins);
    session.skins.w = { ...DEFAULT_EQUIPPED_SKINS };

    try {
      const clean = network.joinRoom(
        code,
        curPrefs.nickname,
        {
          equippedSkins: session.skins.b,
        },
        { forceRelay: Boolean(curPrefs.forceRelay) }
      );
      session.roomCode = clean;
      shop.setLocked(true); // Skins locked once joining a room!
      lobby.showWaiting(
        clean,
        curPrefs.forceRelay ? 'Conectando via servidor Relay (TURN)...' : 'Conectando à sala via WebRTC...'
      );
    } catch (err) {
      showBanner(err.message || 'Erro ao entrar na sala.');
    }
  },
  onPlayBot: (difficulty) => {
    audio.unlock();
    network.leaveRoom();
    const curPrefs = storage.getPreferences();
    const diff = BOT_DIFFICULTIES[difficulty] ? difficulty : 'medium';
    session.isBotMode = true;
    session.botDifficulty = diff;
    session.role = 'host';
    session.localColor = 'w';
    session.pendingResume = null;
    session.roomCode = 'SOLO';
    session.opponentName = `Bot (${BOT_DIFFICULTIES[diff].label})`;
    session.matchRules = {
      gameMode: curPrefs.gameMode || 'party',
      enabledMinigames: [...curPrefs.enabledMinigames],
      selectionMode: curPrefs.selectionMode || 'random',
    };
    session.skins.w = sanitizeEquippedSkins(storage.getEconomy().equippedSkins);
    session.skins.b = { ...DEFAULT_EQUIPPED_SKINS };
    startNewMatch();
  },
  onCancelRoom: () => {
    network.leaveRoom();
    session.pendingResume = null;
    shop.setLocked(false);
    lobby.showInitial();
    lobby.renderInterruptedMatch(storage.getInterruptedMatch());
  },
  onUpdatePreferences: (partial) => {
    const updated = storage.updatePreferences(partial);
    audio.setConfig(updated);
    lobby.applyPreferences(updated);
    updateBoardSoundButton(updated.soundEnabled);
  },
  onResetPreferences: () => {
    const defaults = storage.resetPreferences();
    audio.setConfig(defaults);
    lobby.applyPreferences(defaults);
    updateBoardSoundButton(defaults.soundEnabled);
    showBanner('Configurações restauradas para os valores padrão!');
  },
  onDiscardInterruptedMatch: () => {
    storage.clearInterruptedMatch();
    session.pendingResume = null;
    lobby.renderInterruptedMatch(null);
  },
  onClearHistory: () => {
    storage.clearMatchHistory();
    lobby.renderHistory([]);
  },
  onReplayHistoryMatch: (entry) => {
    openHistoryReplay(entry);
  },
});

lobby.applyPreferences(prefs);
lobby.renderHistory(storage.getMatchHistory());
lobby.renderInterruptedMatch(storage.getInterruptedMatch());

const urlSala = new URLSearchParams(window.location.search).get('sala');
if (urlSala) {
  lobby.prefillRoomCode(urlSala);
}

// ---- Board View (with Drag & Drop + Glide Animations!) ----
const boardView = new BoardView(boardEl, {
  onSquareClick: handleBoardSquareClick,
  onDragStart: handleBoardDragStart,
  onDropMove: handleBoardDropMove,
});

function updateBoardSoundButton(enabled) {
  const btn = document.getElementById('btn-board-sound');
  if (btn) btn.textContent = enabled ? '🔊' : '🔇';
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
  clearPendingVote();
  session.isBotMode = false;
  session.pendingResume = null;
  cleanupDuel();
  roulette.cancel();
  network.leaveRoom();
  disconnectModal?.classList.add('hidden');
  shop.setLocked(false);
  shop.refreshCoins();
  lobby.showInitial();
  lobby.renderHistory(storage.getMatchHistory());
  lobby.renderInterruptedMatch(storage.getInterruptedMatch());
  fsm.forceLobby();
};

document.getElementById('btn-back-lobby')?.addEventListener('click', returnToLobby);
document.getElementById('btn-disconnect-lobby')?.addEventListener('click', returnToLobby);
btnDisconnectRecover?.addEventListener('click', () => {
  returnToLobby();
  createOnlineRoom({ recover: true });
});

// ---- Live Move Log & Replay Controls ----
function isViewingHistory() {
  return session.replayIndex < session.moveLog.length - 1;
}

function recordMoveSnapshot(notation, fen, lastMove = null, duel = false) {
  const wasLive = !isViewingHistory();
  session.moveLog.push({
    ply: session.moveLog.length,
    notation: notation || (lastMove ? `${lastMove.from}→${lastMove.to}` : 'Lance'),
    fen,
    lastMove,
    duel,
  });
  if (wasLive) {
    session.replayIndex = session.moveLog.length - 1;
  }
  saveActiveMatchSnapshot();
}

function setReplayIndex(idx) {
  if (session.moveLog.length === 0) return;
  session.replayIndex = Math.max(0, Math.min(session.moveLog.length - 1, idx));
  renderBoardChrome();
}

btnReplayFirst?.addEventListener('click', () => setReplayIndex(0));
btnReplayPrev?.addEventListener('click', () => setReplayIndex(session.replayIndex - 1));
btnReplayNext?.addEventListener('click', () => setReplayIndex(session.replayIndex + 1));
btnReplayLive?.addEventListener('click', () => setReplayIndex(session.moveLog.length - 1));
btnReturnLive?.addEventListener('click', () => setReplayIndex(session.moveLog.length - 1));

function renderMoveHistoryPanel() {
  const total = session.moveLog.length;
  const idx = session.replayIndex;
  const viewingOld = isViewingHistory();

  if (btnReplayFirst) btnReplayFirst.disabled = idx <= 0;
  if (btnReplayPrev) btnReplayPrev.disabled = idx <= 0;
  if (btnReplayNext) btnReplayNext.disabled = idx >= total - 1;
  if (btnReplayLive) btnReplayLive.disabled = idx >= total - 1;

  if (replayBannerEl) {
    replayBannerEl.classList.toggle('hidden', !viewingOld);
    if (viewingOld && replayBannerTextEl) {
      replayBannerTextEl.textContent = `Revendo lance ${idx}/${total - 1}`;
    }
  }

  if (!moveListEl) return;
  moveListEl.innerHTML = '';
  for (let i = 1; i < total; i++) {
    const m = session.moveLog[i];
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `move-pill ${i === idx ? 'active' : ''} ${m.duel ? 'duel-move' : ''}`;
    btn.textContent = `${i}. ${m.notation}${m.duel ? '⚔' : ''}`;
    btn.addEventListener('click', () => setReplayIndex(i));
    moveListEl.appendChild(btn);
  }
  if (!viewingOld) {
    moveListEl.scrollTop = moveListEl.scrollHeight;
  }
}

// ---- Match Lifecycle ----
function saveActiveMatchSnapshot() {
  if (session.isBotMode) return;
  if (chess.movesCount <= 0 && session.moveLog.length <= 1) return;
  storage.saveInterruptedMatch({
    fen: chess.getFen(),
    lastMove: chess.lastMove,
    movesCount: chess.movesCount,
    opponentName: session.opponentName,
    matchRules: session.matchRules,
    stats: session.stats,
    moveLog: session.moveLog,
  });
}

function applyResumeState(resumeState) {
  if (!resumeState || typeof resumeState.fen !== 'string') return false;
  try {
    chess.loadFen(resumeState.fen, resumeState.lastMove || null);
    chess.movesCount = Number(resumeState.movesCount) || 0;
    session.stats = {
      whiteDuelWins: Number(resumeState.stats?.whiteDuelWins) || 0,
      blackDuelWins: Number(resumeState.stats?.blackDuelWins) || 0,
      totalDuels: Number(resumeState.stats?.totalDuels) || 0,
    };
    if (Array.isArray(resumeState.moveLog) && resumeState.moveLog.length > 0) {
      session.moveLog = resumeState.moveLog;
      session.replayIndex = session.moveLog.length - 1;
    } else {
      session.moveLog = [
        { ply: 0, notation: 'Recuperada', fen: chess.getFen(), lastMove: resumeState.lastMove || null, duel: false },
      ];
      session.replayIndex = 0;
    }
    return true;
  } catch (err) {
    console.warn('[Recovery] Failed to restore FEN:', err);
    return false;
  }
}

function startNewMatch(resumeState = null) {
  clearTimeout(session.botMoveTimer);
  session.botMoveTimer = null;
  clearPendingVote();
  cleanupDuel();
  roulette.cancel();
  chess.reset();
  boardView.clearSelection();
  boardView.setPerspective(session.localColor);
  boardView.setSkins('w', session.skins.w);
  boardView.setSkins('b', session.skins.b);

  session.matchId = `match_${Date.now()}_${Math.floor(Math.random() * 1000)}`;
  session.matchStartedAt = Date.now();
  session.coinsEarnedThisMatch = 0;
  session.stats = { whiteDuelWins: 0, blackDuelWins: 0, totalDuels: 0 };
  session.rematchRequestedByLocal = false;
  session.rematchRequestedByPeer = false;
  session.awaitingMoveConfirmation = false;
  session.moveLog = [
    { ply: 0, notation: 'Início', fen: chess.getFen(), lastMove: null, duel: false },
  ];
  session.replayIndex = 0;

  const didResume = resumeState ? applyResumeState(resumeState) : false;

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
  if (didResume) {
    showBanner('♻ Última partida recuperada com sucesso! Continuando de onde parou.');
  }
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

function isClassicMode() {
  return session.matchRules?.gameMode === 'classic';
}

function renderBoardChrome() {
  const localPrefs = storage.getPreferences();
  const isWhite = session.localColor === 'w';
  const classic = isClassicMode();
  if (localNameEl) localNameEl.textContent = `${localPrefs.nickname} (${isWhite ? 'Brancas' : 'Pretas'})`;
  if (opponentNameEl) opponentNameEl.textContent = `${session.opponentName} (${isWhite ? 'Pretas' : 'Brancas'})`;

  boardEl?.classList.toggle('classic-mode', classic);
  if (boardModeBadgeEl) {
    boardModeBadgeEl.textContent = classic ? 'CLÁSSICO' : 'FESTA';
    boardModeBadgeEl.classList.toggle('classic', classic);
  }
  if (boardHintEl) {
    boardHintEl.textContent = classic
      ? 'Modo Clássico • Clique ou arraste peças para jogar'
      : 'Modo Festa • Clique ou arraste • Casas vermelhas disparam duelo';
  }

  if (localDotEl) localDotEl.className = `piece-dot ${isWhite ? 'white' : 'black'}`;
  if (opponentDotEl) opponentDotEl.className = `piece-dot ${isWhite ? 'black' : 'white'}`;

  const localWins = isWhite ? session.stats.whiteDuelWins : session.stats.blackDuelWins;
  const oppWins = isWhite ? session.stats.blackDuelWins : session.stats.whiteDuelWins;
  if (localDuelsEl) {
    localDuelsEl.textContent = classic ? 'Clássico' : `${localWins} ${localWins === 1 ? 'duelo' : 'duelos'}`;
  }
  if (opponentDuelsEl) {
    opponentDuelsEl.textContent = classic ? 'Clássico' : `${oppWins} ${oppWins === 1 ? 'duelo' : 'duelos'}`;
  }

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

  boardView.setSkins('w', session.skins.w);
  boardView.setSkins('b', session.skins.b);

  if (isViewingHistory()) {
    const snap = session.moveLog[session.replayIndex];
    boardView.renderFromFen(snap.fen, snap.lastMove);
  } else {
    boardView.render(chess);
  }
  renderMoveHistoryPanel();
}

// ---- Chess Board Interaction (Click + Drag & Drop) ----
function executeLocalBoardMove(fromSq, toSq, { skipGlide = false } = {}) {
  const moveCheck = chess.inspectMove(fromSq, toSq, 'q');
  boardView.clearSelection();
  if (!moveCheck.valid) {
    renderBoardChrome();
    return;
  }

  if (session.role === 'host') {
    handleHostAuthoritativeMove(fromSq, toSq, 'q', { skipGlide });
  } else {
    session.awaitingMoveConfirmation = true;
    network.send('chess_move', { from: fromSq, to: toSq, promotion: 'q' });
    renderBoardChrome();
  }
}

function handleBoardDragStart(sq) {
  if (fsm.getPhase() !== PHASES.BOARD) return false;
  if (isViewingHistory() || session.awaitingMoveConfirmation) return false;
  if (chess.getTurn() !== session.localColor) return false;

  const piece = chess.getPiece(sq);
  if (!piece || piece.color !== session.localColor) return false;

  const legalMoves = chess.getLegalMovesFrom(sq);
  boardView.setSelection(sq, legalMoves);
  audio.playPiecePickup();
  renderBoardChrome();
  return true;
}

function handleBoardDropMove(fromSq, toSq) {
  if (fsm.getPhase() !== PHASES.BOARD) return;
  executeLocalBoardMove(fromSq, toSq, { skipGlide: true });
}

function handleBoardSquareClick(sq) {
  if (fsm.getPhase() !== PHASES.BOARD) return;
  if (isViewingHistory()) {
    // Jump back to live board on click
    setReplayIndex(session.moveLog.length - 1);
    audio.playUiClick();
    return;
  }
  if (session.awaitingMoveConfirmation) return;
  if (chess.getTurn() !== session.localColor) return;

  const selected = boardView.selectedSquare;

  if (selected && boardView.legalTargets.has(sq)) {
    executeLocalBoardMove(selected, sq, { skipGlide: false });
    return;
  }

  const piece = chess.getPiece(sq);
  if (piece && piece.color === session.localColor) {
    if (selected === sq) {
      boardView.clearSelection();
      audio.playUiClick();
    } else {
      const legalMoves = chess.getLegalMovesFrom(sq);
      boardView.setSelection(sq, legalMoves);
      audio.playPiecePickup();
    }
  } else {
    boardView.clearSelection();
  }
  renderBoardChrome();
}

function getEnabledMinigamePool() {
  const pool = session.matchRules?.enabledMinigames;
  if (Array.isArray(pool) && pool.length > 0) return pool;
  return CONFIG.ACTIVE_MINIGAMES;
}

function clearPendingVote() {
  if (session.pendingVote?.timerId) {
    clearTimeout(session.pendingVote.timerId);
  }
  session.pendingVote = null;
}

function hostInitiateDuelSelection(pending, forcedMinigameId = null) {
  const pool = getEnabledMinigamePool();
  const mode = session.matchRules?.selectionMode || 'random';

  // Forced minigame (e.g. Checkmate Duel -> FPS Arena) or only 1 minigame enabled
  if (forcedMinigameId || pool.length === 1) {
    hostLaunchDuel(pending, forcedMinigameId || pool[0]);
    return;
  }

  // Unified 'manual' mode: Direct Choice when Solo vs Bot, or 5s Voting when P2P!
  if (session.isBotMode && mode === 'manual') {
    chess.pendingCapture = pending;
    fsm.transition(PHASES.ROULETTE);
    roulette.openChoice({
      enabledMinigames: pool,
      pendingCapture: pending,
      onPick: (pickedId) => {
        if (fsm.getPhase() !== PHASES.ROULETTE) return;
        startDuelArena({
          minigameId: pickedId,
          seed: Math.floor(Math.random() * 1_000_000_000),
          pendingCapture: pending,
          durationSec: CONFIG.DUEL_DURATION_SEC,
        });
      },
    });
    return;
  }

  if (!session.isBotMode && mode === 'manual') {
    clearPendingVote();
    const votePayload = {
      type: 'DUEL_VOTE_START',
      enabledMinigames: pool,
      pendingCapture: pending,
    };
    network.send('duel_lifecycle', votePayload);

    session.pendingVote = {
      pendingCapture: pending,
      pool,
      votes: { w: null, b: null },
      timerId: setTimeout(() => hostFinalizeVote(), CONFIG.VOTE_DURATION_MS),
    };

    fsm.transition(PHASES.ROULETTE);
    roulette.openVote({
      enabledMinigames: pool,
      pendingCapture: pending,
      onVote: (pickedId) => {
        if (!session.pendingVote) return;
        session.pendingVote.votes.w = pickedId;
        if (session.pendingVote.votes.b) {
          hostFinalizeVote();
        }
      },
    });
    return;
  }

  // Default: Random Roulette
  hostLaunchDuel(pending);
}

function hostFinalizeVote() {
  const pv = session.pendingVote;
  if (!pv) return;
  clearPendingVote();

  const candidates = [pv.votes.w, pv.votes.b].filter((id) => id && pv.pool.includes(id));
  let chosen;
  if (candidates.length === 2) {
    chosen = candidates[Math.random() < 0.5 ? 0 : 1];
  } else if (candidates.length === 1) {
    chosen = candidates[0];
  } else {
    chosen = pv.pool[Math.floor(Math.random() * pv.pool.length)];
  }

  const seed = Math.floor(Math.random() * 1_000_000_000);
  const payload = {
    type: 'DUEL_START',
    minigameId: chosen,
    seed,
    pendingCapture: pv.pendingCapture,
    durationSec: CONFIG.DUEL_DURATION_SEC,
    skipRouletteSpin: true,
  };
  network.send('duel_lifecycle', payload);
  startDuelArena(payload);
}

function hostLaunchDuel(pending, forcedMinigameId = null) {
  const pool = getEnabledMinigamePool();
  const minigameId = forcedMinigameId || pool[Math.floor(Math.random() * pool.length)];
  const seed = Math.floor(Math.random() * 1_000_000_000);

  const payload = {
    type: 'DUEL_START',
    minigameId,
    seed,
    pendingCapture: pending,
    durationSec: CONFIG.DUEL_DURATION_SEC,
    enabledMinigames: pool,
  };
  if (!session.isBotMode) {
    network.send('duel_lifecycle', payload);
  }
  beginRouletteAndDuel(payload);
}

function handleHostAuthoritativeMove(from, to, promotion = 'q', { skipGlide = false } = {}) {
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

  const classic = isClassicMode();
  const movedPieceType = check.move?.promotion || check.move?.piece || 'p';
  const movedPieceColor = check.move?.color || chess.getTurn();

  // In PARTY mode, captures trigger a minigame duel! In CLASSIC mode, captures apply directly!
  if (check.isCapture && !classic) {
    const pending = chess.setPendingCapture(from, to, promotion);
    hostInitiateDuelSelection(pending);
    return;
  }

  const sanNotation = check.move?.san || `${from}→${to}`;
  const res = chess.applySimpleMove(from, to, promotion, {
    allowCapture: classic,
    skipCheckmateDuel: classic,
  });
  if (!res.ok) {
    debugConsole.log('CHESS', `Lance recusado (${from}->${to}): ${res.reason} | classic=${classic}`, 'warn');
    renderBoardChrome();
    return;
  }

  const holdForCheckmateDuel = !classic && Boolean(res.possibleCheckmate);

  recordMoveSnapshot(sanNotation, res.fen, res.lastMove, false);
  if (chess.inCheck()) audio.playCheck();
  else if (check.isCapture) audio.playCapture();
  else audio.playMove();

  if (!session.isBotMode) {
    network.send('chess_move', {
      accepted: true,
      fen: res.fen,
      lastMove: res.lastMove,
      notation: sanNotation,
      wasCapture: Boolean(check.isCapture),
      movedPiece: { type: movedPieceType, color: movedPieceColor },
      holdGameOver: holdForCheckmateDuel,
    });
  }

  renderBoardChrome();
  if (!skipGlide && !isViewingHistory()) {
    boardView.animateMove(from, to, movedPieceType, movedPieceColor);
  } else if (skipGlide) {
    boardView.triggerLandingPop(to);
  }

  if (holdForCheckmateDuel) {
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
    enabledMinigames: duelConfig.enabledMinigames || getEnabledMinigamePool(),
    pendingCapture: duelConfig.pendingCapture,
    isTouch: input.isTouchDevice,
    onComplete: () => {
      if (fsm.getPhase() !== PHASES.ROULETTE) return;
      startDuelArena(duelConfig);
    },
  });
}

function getFighterPieces(pendingCapture) {
  const p = pendingCapture || {};
  const atkColor = p.attackerColor || 'w';
  const wPiece = atkColor === 'w' ? (p.attackerPiece || 'p') : (p.defenderPiece || 'p');
  const bPiece = atkColor === 'b' ? (p.attackerPiece || 'p') : (p.defenderPiece || 'p');
  return { w: wPiece, b: bPiece };
}

function startDuelArena(duelConfig) {
  fsm.transition(PHASES.DUEL);

  const isTabletop = duelConfig.minigameId === 'tic_tac_toe' || duelConfig.minigameId === 'rps_duel';
  const fogCfg =
    duelConfig.minigameId === 'drag_race' || duelConfig.minigameId === 'kart_race'
      ? { fogNear: 55, fogFar: 200 }
      : { fogNear: 36, fogFar: 135 };

  const { scene, camera } = isTabletop ? { scene: null, camera: null } : arena.createFreshScene(fogCfg);

  const localPrefs = storage.getPreferences();
  const fighters = getFighterPieces(duelConfig.pendingCapture);
  const localPiece = fighters[session.localColor];
  const remoteColor = session.localColor === 'w' ? 'b' : 'w';
  const remotePiece = fighters[remoteColor];
  const localSkin = session.skins[session.localColor]?.[localPiece] || 'classic';
  const remoteSkin = session.skins[remoteColor]?.[remotePiece] || 'classic';

  hud.setDuelFighters({
    localPieceSvg: createPieceSvg(localPiece, session.localColor, localSkin, ''),
    localPieceName: PIECE_NAMES[localPiece] || 'Peça',
    localName: localPrefs.nickname,
    remotePieceSvg: createPieceSvg(remotePiece, remoteColor, remoteSkin, ''),
    remotePieceName: PIECE_NAMES[remotePiece] || 'Peça',
    remoteName: session.opponentName,
  });
  hud.updateTimer(duelConfig.durationSec || CONFIG.DUEL_DURATION_SEC);

  const duelCtx = {
    scene,
    camera,
    containerEl: document.getElementById('arena-container'),
    isBotMode: session.isBotMode,
    role: session.role,
    localColor: session.localColor,
    skins: session.skins,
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

  let instance;
  if (duelConfig.minigameId === 'drag_race') {
    instance = new DragRaceMinigame(duelCtx);
  } else if (duelConfig.minigameId === 'archery') {
    instance = new ArcheryMinigame(duelCtx);
  } else if (duelConfig.minigameId === 'kart_race') {
    instance = new KartRaceMinigame(duelCtx);
  } else if (duelConfig.minigameId === 'tic_tac_toe') {
    instance = new TicTacToeMinigame(duelCtx);
  } else if (duelConfig.minigameId === 'rps_duel') {
    instance = new RpsDuelMinigame(duelCtx);
  } else {
    instance = new FpsHitscanMinigame(duelCtx);
  }

  instance.init();

  let botController = null;
  if (session.isBotMode && !isTabletop) {
    if (duelConfig.minigameId === 'drag_race') {
      botController = new DragBotController(instance, session.botDifficulty);
    } else if (duelConfig.minigameId === 'archery') {
      botController = new ArcheryBotController(instance, session.botDifficulty);
    } else if (duelConfig.minigameId === 'kart_race') {
      botController = new KartBotController(instance, session.botDifficulty);
    } else {
      botController = new FpsBotController(instance, session.botDifficulty);
    }
  }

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

  const p = d.pendingCapture || {};
  const resolved = chess.resolveDuelOutcome(winnerColor, p);
  const nextKingDuel = resolved.possibleCheckmate || resolved.followUpDuel || null;

  const notation =
    winnerColor === p.attackerColor
      ? `${p.from}×${p.to}`
      : `${p.from}✗`;

  const endPayload = {
    type: 'DUEL_END',
    winnerColor,
    reason,
    notation,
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
  if (didWinDuel) {
    audio.playVictory();
    storage.addCoins(CONFIG.COINS_PER_DUEL_WIN);
    session.coinsEarnedThisMatch += CONFIG.COINS_PER_DUEL_WIN;
    shop.refreshCoins();
  } else {
    audio.playDefeat();
  }

  hud.showBanner(
    didWinDuel ? `VOCÊ VENCEU O DUELO! (+${CONFIG.COINS_PER_DUEL_WIN} 🪙)` : 'OPONENTE VENCEU O DUELO!',
    1400
  );

  if (payload.stats) {
    session.stats = { ...session.stats, ...payload.stats };
  }

  if (session.role === 'guest' && payload.resultingFen) {
    try {
      chess.loadFen(payload.resultingFen, payload.lastMove || null);
      chess.movesCount += 1;
    } catch {
      // King eliminated terminal FEN
    }
  }

  if (payload.resultingFen) {
    recordMoveSnapshot(payload.notation || 'Duelo', payload.resultingFen, payload.lastMove, true);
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

// ---- Game Over, Coins & Local History ----
function endMatch(winner, reason) {
  clearTimeout(session.botMoveTimer);
  clearPendingVote();
  cleanupDuel();
  roulette.cancel();

  const durationSeconds = session.matchStartedAt
    ? Math.max(1, Math.round((Date.now() - session.matchStartedAt) / 1000))
    : 0;

  const bonus =
    winner === 'draw'
      ? CONFIG.COINS_MATCH_DRAW
      : winner === session.localColor
        ? CONFIG.COINS_MATCH_WIN
        : CONFIG.COINS_MATCH_COMPLETE;
  storage.addCoins(bonus);
  session.coinsEarnedThisMatch += bonus;
  shop.refreshCoins();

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
    moves: session.moveLog,
  });

  storage.clearInterruptedMatch();
  lobby.renderInterruptedMatch(null);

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
    coinsEarned: session.coinsEarnedThisMatch,
  });

  fsm.transition(PHASES.GAME_OVER);
}

// ---- Network Event Wiring ----
network.on('peer_connected', () => {
  lobby.setStatus('Conectado', 'connected');
  const resume = session.pendingResume;
  session.pendingResume = null;
  startNewMatch(resume);
});

network.on('status_update', ({ message }) => {
  if (fsm.getPhase() === PHASES.LOBBY && message) {
    lobby.setWaitingMessage(message);
    lobby.setStatus('Reconectando (Relay)', 'waiting');
  }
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
    clearPendingVote();
    cleanupDuel();
    roulette.cancel();

    // Save interrupted match automatically if at least 1 move was played!
    saveActiveMatchSnapshot();
    const canRecover = Boolean(storage.getInterruptedMatch());
    disconnectRecoverNoteEl?.classList.toggle('hidden', !canRecover);
    btnDisconnectRecover?.classList.toggle('hidden', !canRecover);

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
  }
  // Load opponent's per-piece skins!
  const oppColor = session.localColor === 'w' ? 'b' : 'w';
  if (data.equippedSkins && typeof data.equippedSkins === 'object') {
    session.skins[oppColor] = sanitizeEquippedSkins(data.equippedSkins);
  }
  // Guest adopts Host's pre-match rules (Classic vs Party + minigames)
  if (session.role === 'guest' && data.matchRules && typeof data.matchRules === 'object') {
    session.matchRules = {
      gameMode: data.matchRules.gameMode === 'classic' ? 'classic' : 'party',
      enabledMinigames: Array.isArray(data.matchRules.enabledMinigames)
        ? data.matchRules.enabledMinigames
        : [...CONFIG.ACTIVE_MINIGAMES],
      selectionMode: data.matchRules.selectionMode || 'random',
    };
  }
  // Guest restores Host's recovered match state if Host created a recovery room!
  if (session.role === 'guest' && data.resumeState && typeof data.resumeState.fen === 'string') {
    if (applyResumeState(data.resumeState)) {
      showBanner('♻ Última partida recuperada pelo Host! Continuando de onde parou.');
    }
  }
  if (fsm.getPhase() === PHASES.BOARD) {
    renderBoardChrome();
  }
});

network.on('chess_move', (data) => {
  if (fsm.getPhase() !== PHASES.BOARD) return;

  if (session.role === 'host') {
    if (typeof data.from === 'string' && typeof data.to === 'string') {
      if (chess.getTurn() !== 'b') {
        network.send('chess_move', { accepted: false, reason: 'NOT_YOUR_TURN', fen: chess.getFen() });
        return;
      }
      handleHostAuthoritativeMove(data.from, data.to, data.promotion || 'q');
    }
  } else {
    session.awaitingMoveConfirmation = false;
    if (data.accepted && typeof data.fen === 'string') {
      try {
        chess.loadFen(data.fen, data.lastMove || null);
        chess.movesCount += 1;
        recordMoveSnapshot(data.notation || '', data.fen, data.lastMove || null, false);
        if (chess.inCheck()) audio.playCheck();
        else if (data.wasCapture) audio.playCapture();
        else audio.playMove();
        renderBoardChrome();
        if (data.lastMove?.from && data.lastMove?.to && !isViewingHistory()) {
          const mp = data.movedPiece || chess.getPiece(data.lastMove.to);
          if (mp) boardView.animateMove(data.lastMove.from, data.lastMove.to, mp.type, mp.color);
        }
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
  if (data.type === 'DUEL_VOTE_START' && session.role === 'guest') {
    if (fsm.getPhase() !== PHASES.BOARD) return;
    session.awaitingMoveConfirmation = false;
    boardView.clearSelection();
    chess.pendingCapture = data.pendingCapture;
    fsm.transition(PHASES.ROULETTE);
    roulette.openVote({
      enabledMinigames: data.enabledMinigames || getEnabledMinigamePool(),
      pendingCapture: data.pendingCapture,
      onVote: (pickedId) => {
        network.send('duel_lifecycle', { type: 'DUEL_VOTE_CAST', minigameId: pickedId });
      },
    });
  } else if (data.type === 'DUEL_VOTE_CAST' && session.role === 'host') {
    if (!session.pendingVote) return;
    session.pendingVote.votes.b = data.minigameId;
    if (session.pendingVote.votes.w) {
      hostFinalizeVote();
    }
  } else if (data.type === 'DUEL_START' && session.role === 'guest') {
    if (fsm.getPhase() !== PHASES.BOARD && fsm.getPhase() !== PHASES.ROULETTE) return;
    if (data.skipRouletteSpin) {
      startDuelArena(data);
    } else {
      beginRouletteAndDuel(data);
    }
  } else if (data.type === 'DUEL_END' && session.role === 'guest') {
    if (fsm.getPhase() !== PHASES.DUEL && fsm.getPhase() !== PHASES.ROULETTE) return;
    applyDuelEndAndReturn(data);
  }
});

network.on('duel_state', (data) => {
  const d = session.activeDuel;
  if (!d || fsm.getPhase() !== PHASES.DUEL) return;
  if (typeof data.t !== 'number' || !Number.isFinite(data.t)) return;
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

// ---- Adaptive Button Badges across Board, Menus & Minigames ----
function refreshKeyBadges() {
  const gpOn = gamepad.connected;
  const isTouchOnly = input.isTouchDevice && !gpOn;
  document.querySelectorAll('.key-badge').forEach((el) => {
    if (isTouchOnly) {
      el.textContent = '';
    } else {
      el.textContent = gpOn ? (el.dataset.keyGp || '') : (el.dataset.keyPc || '');
    }
  });

  if (boardLegendEl) {
    if (gpOn) {
      boardLegendEl.innerHTML = [
        ['D-Pad / LS', 'Mover cursor'],
        ['A / RT', 'Selecionar / Mover'],
        ['B', 'Cancelar'],
        ['LB / RB', 'Rever lances'],
        ['START', 'Ajustes'],
      ]
        .map(([k, lbl]) => `<span class="legend-chip"><kbd class="key-badge">${k}</kbd> ${lbl}</span>`)
        .join('');
    } else if (input.isTouchDevice) {
      boardLegendEl.innerHTML = [
        ['Toque', 'Selecionar'],
        ['Arrastar', 'Mover peça'],
        ['⚙', 'Ajustes'],
      ]
        .map(([k, lbl]) => `<span class="legend-chip"><kbd class="key-badge">${k}</kbd> ${lbl}</span>`)
        .join('');
    } else {
      boardLegendEl.innerHTML = [
        ['Clique / Arrastar', 'Mover'],
        ['← / →', 'Rever lances'],
        ['ESC', 'Ao vivo / Fechar'],
      ]
        .map(([k, lbl]) => `<span class="legend-chip"><kbd class="key-badge">${k}</kbd> ${lbl}</span>`)
        .join('');
    }
  }
  hud.refreshControlsBar();
}

refreshKeyBadges();

function isAnalysisOpen() {
  return Boolean(historyReplayModal && !historyReplayModal.classList.contains('hidden'));
}

// Keyboard shortcuts on Board, Analysis Modal & Game Over
window.addEventListener('keydown', (e) => {
  if (isAnalysisOpen()) {
    if (e.code === 'Escape') {
      historyReplayModal.classList.add('hidden');
    } else if (e.code === 'ArrowLeft') {
      historyReplayState.index = Math.max(0, historyReplayState.index - 1);
      renderHistoryReplayFrame();
    } else if (e.code === 'ArrowRight') {
      historyReplayState.index = Math.min(historyReplayState.moves.length - 1, historyReplayState.index + 1);
      renderHistoryReplayFrame();
    }
    return;
  }

  const phase = fsm.getPhase();
  if (e.code === 'Escape' && lobby.isSettingsOpen()) {
    lobby.closeSettings();
    return;
  }
  if (phase === PHASES.BOARD && !lobby.isSettingsOpen()) {
    if (e.code === 'ArrowLeft') setReplayIndex(session.replayIndex - 1);
    else if (e.code === 'ArrowRight') setReplayIndex(session.replayIndex + 1);
    else if (e.code === 'Escape') {
      if (isViewingHistory()) setReplayIndex(session.moveLog.length - 1);
      else if (boardView.selectedSquare) {
        boardView.clearSelection();
        renderBoardChrome();
      }
    }
  } else if (phase === PHASES.GAME_OVER) {
    if (e.code === 'Enter') document.getElementById('btn-rematch')?.click();
    else if (e.code === 'Escape') document.getElementById('btn-back-lobby')?.click();
  }
});

// ---- Global Gamepad UI Loop (Chessboard, Roulette/Voting, Analysis, Game Over) ----
let rouletteGpIdx = 0;

gamepad.onConnectionChange((connected) => {
  refreshKeyBadges();
  if (connected) {
    showBanner('Controle Gamepad conectado! Símbolos dos botões atualizados para controle.');
    if (fsm.getPhase() === PHASES.BOARD) {
      boardView.getGamepadCursorSquare();
    }
  } else {
    boardView.clearGamepadCursor();
  }
});

function pollGamepadUi(now) {
  requestAnimationFrame(pollGamepadUi);
  const phase = fsm.getPhase();
  // During DUEL, InputController.poll() handles gamepad sampling every frame.
  if (phase === PHASES.DUEL) return;

  const gp = gamepad.poll(now);
  if (!gp.connected) return;

  if (isAnalysisOpen()) {
    if (gp.justPressed(GP_BTN.B)) {
      historyReplayModal.classList.add('hidden');
    } else if (gp.justPressed(GP_BTN.LB) || gp.navX < 0) {
      historyReplayState.index = Math.max(0, historyReplayState.index - 1);
      renderHistoryReplayFrame();
    } else if (gp.justPressed(GP_BTN.RB) || gp.navX > 0) {
      historyReplayState.index = Math.min(historyReplayState.moves.length - 1, historyReplayState.index + 1);
      renderHistoryReplayFrame();
    }
    return;
  }

  if (phase === PHASES.BOARD) {
    if (gp.justPressed(GP_BTN.START)) {
      if (lobby.isSettingsOpen()) lobby.closeSettings();
      else lobby.openSettings();
      return;
    }
    if (lobby.isSettingsOpen()) {
      if (gp.justPressed(GP_BTN.B)) lobby.closeSettings();
      return;
    }
    if (gp.navX !== 0 || gp.navY !== 0) {
      audio.unlock();
      boardView.moveGamepadCursor(gp.navX, gp.navY);
      audio.playRouletteTick();
    }
    if (gp.justPressed(GP_BTN.A) || gp.justPressed(GP_BTN.RT)) {
      audio.unlock();
      const sq = boardView.getGamepadCursorSquare();
      if (sq) boardView.onSquareClick?.(sq);
    }
    if (gp.justPressed(GP_BTN.B)) {
      if (isViewingHistory()) {
        setReplayIndex(session.moveLog.length - 1);
      } else if (boardView.selectedSquare) {
        boardView.clearSelection();
        renderBoardChrome();
      }
    }
    if (gp.justPressed(GP_BTN.LB)) {
      setReplayIndex(session.replayIndex - 1);
    }
    if (gp.justPressed(GP_BTN.RB)) {
      setReplayIndex(session.replayIndex + 1);
    }
    if (gp.justPressed(GP_BTN.Y) && isViewingHistory()) {
      setReplayIndex(session.moveLog.length - 1);
    }
    return;
  }

  if (phase === PHASES.ROULETTE) {
    const slots = Array.from(
      document.querySelectorAll('#roulette-slots .roulette-slot.selectable:not(.hidden)')
    );
    if (slots.length === 0) return;
    if (rouletteGpIdx >= slots.length) rouletteGpIdx = 0;

    if (gp.navX !== 0 || gp.navY !== 0) {
      const step = gp.navY !== 0 ? gp.navY * 2 : gp.navX;
      rouletteGpIdx = (rouletteGpIdx + step + slots.length) % slots.length;
      audio.playRouletteTick();
    }
    slots.forEach((el, i) => el.classList.toggle('gp-focus', i === rouletteGpIdx));

    if (gp.justPressed(GP_BTN.A) || gp.justPressed(GP_BTN.RT)) {
      slots[rouletteGpIdx]?.click();
    }
    return;
  }

  if (phase === PHASES.GAME_OVER) {
    if (gp.justPressed(GP_BTN.Y)) {
      document.getElementById('btn-analyze-match')?.click();
    } else if (gp.justPressed(GP_BTN.A)) {
      document.getElementById('btn-rematch')?.click();
    } else if (gp.justPressed(GP_BTN.B)) {
      document.getElementById('btn-back-lobby')?.click();
    }
  }
}

requestAnimationFrame(pollGamepadUi);
