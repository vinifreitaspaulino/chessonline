/**
 * Lobby & Global Settings Modal View:
 * - Guided setup flow: 1. Online/Offline -> 2. Bot Difficulty -> 3. Classic/Party -> 4. Minigames
 * - Global Settings Modal (accessible in Lobby and during Chess Board, blocked during Minigames)
 *   with separate Gamepad sensitivity, Linear/Exponential curve (a in [-1, +1]) + live SVG curve,
 *   and Min/Max aim deadzones.
 * - Match history with Replay button.
 */

import { normalizeRoomCode } from '../network/networkManager.js';
import { evalAimResponseCurve } from '../core/gamepad.js';

function formatDuration(sec) {
  const s = Math.max(0, Math.floor(sec || 0));
  const mm = String(Math.floor(s / 60)).padStart(2, '0');
  const ss = String(s % 60).padStart(2, '0');
  return `${mm}:${ss}`;
}

function formatDate(iso) {
  try {
    const d = new Date(iso);
    return d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
  } catch {
    return '';
  }
}

export class LobbyView {
  constructor({
    audio,
    onCreateRoom,
    onJoinRoom,
    onPlayBot,
    onCancelRoom,
    onUpdatePreferences,
    onResetPreferences,
    onDiscardInterruptedMatch,
    onClearHistory,
    onReplayHistoryMatch,
  }) {
    this.audio = audio;
    this.onCreateRoom = onCreateRoom;
    this.onJoinRoom = onJoinRoom;
    this.onPlayBot = onPlayBot;
    this.onCancelRoom = onCancelRoom;
    this.onUpdatePreferences = onUpdatePreferences;
    this.onResetPreferences = onResetPreferences;
    this.onDiscardInterruptedMatch = onDiscardInterruptedMatch;
    this.onClearHistory = onClearHistory;
    this.onReplayHistoryMatch = onReplayHistoryMatch;

    this.currentRoomCode = null;
    this.playType = 'online'; // 'online' | 'offline'
    this.botDifficulty = 'medium';
    this.gameMode = 'party'; // 'classic' | 'party'
    this.settingsLocked = false;
    this._latestPrefs = null;

    // Lobby elements
    this.connBadge = document.getElementById('lobby-conn-badge');
    this.actionsInitial = document.getElementById('lobby-actions-initial');
    this.waitingBox = document.getElementById('lobby-waiting');
    this.displayRoomCode = document.getElementById('display-room-code');
    this.waitingStatus = document.getElementById('waiting-status-text');

    // Guided setup steps
    this.playTypeGroup = document.getElementById('play-type-group');
    this.stepBot = document.getElementById('setup-step-bot');
    this.botDiffGroup = document.getElementById('bot-diff-group');
    this.stepNumMode = document.getElementById('step-num-mode');
    this.stepNumParty = document.getElementById('step-num-party');
    this.gameModeGroup = document.getElementById('game-mode-group');
    this.stepParty = document.getElementById('setup-step-party');
    this.onlineActions = document.getElementById('lobby-online-actions');
    this.offlineActions = document.getElementById('lobby-offline-actions');
    this.chkForceRelay = document.getElementById('chk-force-relay');

    // Recovery elements
    this.recoverBox = document.getElementById('lobby-recover-box');
    this.recoverMeta = document.getElementById('lobby-recover-meta');
    this.btnCreateRecover = document.getElementById('btn-create-room-recover');
    this.btnDiscardRecover = document.getElementById('btn-discard-recover');

    this.btnCreate = document.getElementById('btn-create-room');
    this.formJoin = document.getElementById('form-join-room');
    this.inputCode = document.getElementById('input-room-code');
    this.btnPlayBot = document.getElementById('btn-play-bot');
    this.selectMinigameMode = document.getElementById('select-minigame-mode');
    this.minigameChipsEl = document.getElementById('minigame-pool-chips');
    this.btnCopyLink = document.getElementById('btn-copy-link');
    this.btnCancel = document.getElementById('btn-cancel-room');

    // Sound & Global Settings Modal
    this.btnSettings = document.getElementById('btn-settings-toggle');
    this.btnBoardSettings = document.getElementById('btn-board-settings');
    this.settingsModal = document.getElementById('settings-modal');
    this.btnCloseSettings = document.getElementById('btn-close-settings');
    this.btnCloseSettingsDone = document.getElementById('btn-close-settings-done');
    this.btnResetSettings = document.getElementById('btn-reset-settings');
    this.btnSoundToggle = document.getElementById('btn-sound-toggle');
    this.soundToggleLabel = document.getElementById('sound-toggle-label');

    // General inputs
    this.inputNickname = document.getElementById('input-nickname');
    this.inputMouseSens = document.getElementById('input-mouse-sens');
    this.inputTouchSens = document.getElementById('input-touch-sens');
    this.inputVolume = document.getElementById('input-volume');
    this.chkAimAssist = document.getElementById('chk-aim-assist');
    this.valMouseSens = document.getElementById('val-mouse-sens');
    this.valTouchSens = document.getElementById('val-touch-sens');
    this.valVolume = document.getElementById('val-volume');

    // Gamepad inputs & live curve SVG
    this.inputGpSens = document.getElementById('input-gp-sens');
    this.valGpSens = document.getElementById('val-gp-sens');
    this.curveBtns = Array.from(document.querySelectorAll('.curve-btn'));
    this.fieldGpCurveA = document.getElementById('field-gp-curve-a');
    this.inputGpCurveA = document.getElementById('input-gp-curve-a');
    this.valGpCurveA = document.getElementById('val-gp-curve-a');
    this.inputGpDzMin = document.getElementById('input-gp-dz-min');
    this.valGpDzMin = document.getElementById('val-gp-dz-min');
    this.inputGpDzMax = document.getElementById('input-gp-dz-max');
    this.valGpDzMax = document.getElementById('val-gp-dz-max');
    this.curvePathEl = document.getElementById('gp-curve-path');
    this.dzMinRectEl = document.getElementById('gp-dz-min-rect');
    this.dzMaxRectEl = document.getElementById('gp-dz-max-rect');

    this.historyList = document.getElementById('history-list');
    this.btnClearHistory = document.getElementById('btn-clear-history');

    this._bind();
    this._syncGuidedFlow();
  }

  _clickSfx() {
    this.audio?.playUiClick?.();
  }

  _syncGuidedFlow() {
    const isOffline = this.playType === 'offline';
    const isParty = this.gameMode === 'party';

    this.playTypeGroup?.querySelectorAll('[data-play-type]').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.playType === this.playType);
    });
    this.botDiffGroup?.querySelectorAll('[data-bot-diff]').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.botDiff === this.botDifficulty);
    });
    this.gameModeGroup?.querySelectorAll('[data-game-mode]').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.gameMode === this.gameMode);
    });

    this.stepBot?.classList.toggle('hidden', !isOffline);
    if (this.stepNumMode) this.stepNumMode.textContent = isOffline ? '3' : '2';
    if (this.stepNumParty) this.stepNumParty.textContent = isOffline ? '4' : '3';
    this.stepParty?.classList.toggle('hidden', !isParty);

    this.onlineActions?.classList.toggle('hidden', isOffline);
    this.offlineActions?.classList.toggle('hidden', !isOffline);
  }

  setSettingsLocked(locked) {
    this.settingsLocked = Boolean(locked);
    if (locked) {
      this.closeSettings();
    }
  }

  openSettings() {
    if (this.settingsLocked) return;
    this._clickSfx();
    this.settingsModal?.classList.remove('hidden');
  }

  closeSettings() {
    this.settingsModal?.classList.add('hidden');
  }

  isSettingsOpen() {
    return Boolean(this.settingsModal && !this.settingsModal.classList.contains('hidden'));
  }

  _renderCurvePreview(prefs) {
    const dzMin = prefs?.gamepadDeadzoneMin ?? 0.14;
    const dzMax = prefs?.gamepadDeadzoneMax ?? 0.95;
    const curveType = prefs?.gamepadCurveType ?? 'exponential';
    const curveA = prefs?.gamepadCurveA ?? 0.45;

    const x0 = 14;
    const y0 = 82;
    const w = 152;
    const h = 74;

    if (this.dzMinRectEl) {
      this.dzMinRectEl.setAttribute('x', String(x0));
      this.dzMinRectEl.setAttribute('width', String((dzMin * w).toFixed(1)));
    }
    if (this.dzMaxRectEl) {
      const maxX = x0 + dzMax * w;
      this.dzMaxRectEl.setAttribute('x', String(maxX.toFixed(1)));
      this.dzMaxRectEl.setAttribute('width', String(Math.max(0, (1 - dzMax) * w).toFixed(1)));
    }

    if (this.curvePathEl) {
      const steps = 40;
      const pts = [];
      for (let i = 0; i <= steps; i++) {
        const rawX = i / steps;
        let outY = 0;
        if (rawX > dzMin) {
          const span = Math.max(0.08, dzMax - dzMin);
          const norm = Math.min(1, (rawX - dzMin) / span);
          outY = evalAimResponseCurve(norm, curveType, curveA);
        }
        const px = x0 + rawX * w;
        const py = y0 - outY * h;
        pts.push(`${i === 0 ? 'M' : 'L'} ${px.toFixed(1)} ${py.toFixed(1)}`);
      }
      this.curvePathEl.setAttribute('d', pts.join(' '));
    }
  }

  _bind() {
    // Step 1: Online vs Offline
    this.playTypeGroup?.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-play-type]');
      if (!btn) return;
      this._clickSfx();
      this.playType = btn.dataset.playType;
      this._syncGuidedFlow();
    });

    // Step 2: Bot Difficulty
    this.botDiffGroup?.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-bot-diff]');
      if (!btn) return;
      this._clickSfx();
      this.botDifficulty = btn.dataset.botDiff;
      this._syncGuidedFlow();
      this.onUpdatePreferences?.({ botDifficulty: this.botDifficulty });
    });

    // Step 3: Classic vs Party
    this.gameModeGroup?.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-game-mode]');
      if (!btn) return;
      this._clickSfx();
      this.gameMode = btn.dataset.gameMode;
      this._syncGuidedFlow();
      this.onUpdatePreferences?.({ gameMode: this.gameMode });
    });

    this.chkForceRelay?.addEventListener('change', () => {
      this._clickSfx();
      this.onUpdatePreferences?.({ forceRelay: Boolean(this.chkForceRelay.checked) });
    });

    this.btnCreate?.addEventListener('click', () => {
      this._clickSfx();
      this.onCreateRoom?.({ recover: false });
    });

    this.btnCreateRecover?.addEventListener('click', () => {
      this._clickSfx();
      this.onCreateRoom?.({ recover: true });
    });

    this.btnDiscardRecover?.addEventListener('click', () => {
      this._clickSfx();
      this.onDiscardInterruptedMatch?.();
    });

    this.btnPlayBot?.addEventListener('click', () => {
      this._clickSfx();
      this.onPlayBot?.(this.botDifficulty || 'medium');
    });

    this.selectMinigameMode?.addEventListener('change', () => {
      this._clickSfx();
      this.onUpdatePreferences?.({ selectionMode: this.selectMinigameMode.value });
    });

    this.minigameChipsEl?.addEventListener('change', (e) => {
      const checkboxes = Array.from(this.minigameChipsEl.querySelectorAll('input[type="checkbox"]'));
      const checked = checkboxes.filter((cb) => cb.checked).map((cb) => cb.value);
      if (checked.length === 0 && e.target?.type === 'checkbox') {
        e.target.checked = true;
        return;
      }
      this._clickSfx();
      this.onUpdatePreferences?.({ enabledMinigames: checked });
    });

    this.inputCode?.addEventListener('input', () => {
      this.inputCode.value = normalizeRoomCode(this.inputCode.value);
    });

    this.formJoin?.addEventListener('submit', (e) => {
      e.preventDefault();
      const code = normalizeRoomCode(this.inputCode?.value);
      if (code.length !== 4) {
        this.setStatus('Digite 4 caracteres', 'error');
        this.inputCode?.focus();
        return;
      }
      this._clickSfx();
      this.onJoinRoom?.(code);
    });

    this.btnCancel?.addEventListener('click', () => {
      this._clickSfx();
      this.onCancelRoom?.();
    });

    this.btnCopyLink?.addEventListener('click', async () => {
      if (!this.currentRoomCode) return;
      this._clickSfx();
      const url = `${window.location.origin}${window.location.pathname}?sala=${this.currentRoomCode}`;
      try {
        await navigator.clipboard.writeText(url);
        this.btnCopyLink.textContent = 'Link Copiado!';
        setTimeout(() => {
          this.btnCopyLink.textContent = 'Copiar Link';
        }, 1800);
      } catch {
        window.prompt('Copie o link da sala:', url);
      }
    });

    // Global Settings Modal open/close/reset (Lobby & In-Game Board)
    this.btnSettings?.addEventListener('click', () => this.openSettings());
    this.btnBoardSettings?.addEventListener('click', () => this.openSettings());
    this.btnCloseSettings?.addEventListener('click', () => {
      this._clickSfx();
      this.closeSettings();
    });
    this.btnCloseSettingsDone?.addEventListener('click', () => {
      this._clickSfx();
      this.closeSettings();
    });
    this.btnResetSettings?.addEventListener('click', () => {
      this._clickSfx();
      this.onResetPreferences?.();
    });
    this.settingsModal?.addEventListener('click', (e) => {
      if (e.target === this.settingsModal) this.closeSettings();
    });

    this.chkAimAssist?.addEventListener('change', () => {
      this._clickSfx();
      this.onUpdatePreferences?.({ aimAssistEnabled: Boolean(this.chkAimAssist.checked) });
    });

    this.btnSoundToggle?.addEventListener('click', () => {
      const currentlyOn = this.soundToggleLabel?.textContent?.includes('ON');
      this.onUpdatePreferences?.({ soundEnabled: !currentlyOn });
    });

    this.inputNickname?.addEventListener('change', () => {
      this.onUpdatePreferences?.({ nickname: this.inputNickname.value });
    });

    this.inputMouseSens?.addEventListener('input', () => {
      const val = Number(this.inputMouseSens.value);
      if (this.valMouseSens) this.valMouseSens.textContent = val.toFixed(1);
      this.onUpdatePreferences?.({ mouseSensitivity: val });
    });

    this.inputTouchSens?.addEventListener('input', () => {
      const val = Number(this.inputTouchSens.value);
      if (this.valTouchSens) this.valTouchSens.textContent = val.toFixed(1);
      this.onUpdatePreferences?.({ touchSensitivity: val });
    });

    this.inputVolume?.addEventListener('input', () => {
      const val = Number(this.inputVolume.value);
      if (this.valVolume) this.valVolume.textContent = `${Math.round(val * 100)}%`;
      this.onUpdatePreferences?.({ volume: val });
    });

    // Gamepad sensitivity & curve controls
    this.inputGpSens?.addEventListener('input', () => {
      const val = Number(this.inputGpSens.value);
      if (this.valGpSens) this.valGpSens.textContent = val.toFixed(1);
      this.onUpdatePreferences?.({ gamepadSensitivity: val });
    });

    for (const btn of this.curveBtns) {
      btn.addEventListener('click', () => {
        this._clickSfx();
        const type = btn.dataset.curve === 'linear' ? 'linear' : 'exponential';
        this.onUpdatePreferences?.({ gamepadCurveType: type });
      });
    }

    this.inputGpCurveA?.addEventListener('input', () => {
      const val = Number(this.inputGpCurveA.value);
      if (this.valGpCurveA) this.valGpCurveA.textContent = `${val >= 0 ? '+' : ''}${val.toFixed(2)}`;
      this.onUpdatePreferences?.({ gamepadCurveA: val });
    });

    this.inputGpDzMin?.addEventListener('input', () => {
      const val = Number(this.inputGpDzMin.value);
      if (this.valGpDzMin) this.valGpDzMin.textContent = `${Math.round(val * 100)}%`;
      this.onUpdatePreferences?.({ gamepadDeadzoneMin: val });
    });

    this.inputGpDzMax?.addEventListener('input', () => {
      const val = Number(this.inputGpDzMax.value);
      if (this.valGpDzMax) this.valGpDzMax.textContent = `${Math.round(val * 100)}%`;
      this.onUpdatePreferences?.({ gamepadDeadzoneMax: val });
    });

    this.btnClearHistory?.addEventListener('click', () => {
      this._clickSfx();
      this.onClearHistory?.();
    });
  }

  renderInterruptedMatch(snapshot) {
    if (!this.recoverBox) return;
    if (!snapshot || !snapshot.fen) {
      this.recoverBox.classList.add('hidden');
      return;
    }
    this.recoverBox.classList.remove('hidden');
    if (this.recoverMeta) {
      const modeTxt = snapshot.matchRules?.gameMode === 'classic' ? 'Clássico' : 'Festa';
      const opp = snapshot.opponentName || 'Oponente';
      const moves = snapshot.movesCount || Math.max(0, (snapshot.moveLog?.length || 1) - 1);
      this.recoverMeta.textContent = `Contra ${opp} • Modo ${modeTxt} • ${moves} lances (${formatDate(snapshot.savedAt)}). Clique abaixo para criar uma nova sala e continuar de onde parou!`;
    }
  }

  prefillRoomCode(code) {
    const clean = normalizeRoomCode(code);
    if (clean && this.inputCode) {
      this.playType = 'online';
      this._syncGuidedFlow();
      this.inputCode.value = clean;
    }
  }

  applyPreferences(prefs) {
    this._latestPrefs = prefs;
    if (this.inputNickname) this.inputNickname.value = prefs.nickname || 'Jogador';
    if (this.inputMouseSens) this.inputMouseSens.value = String(prefs.mouseSensitivity ?? 1.0);
    if (this.valMouseSens) this.valMouseSens.textContent = Number(prefs.mouseSensitivity ?? 1.0).toFixed(1);
    if (this.inputTouchSens) this.inputTouchSens.value = String(prefs.touchSensitivity ?? 1.2);
    if (this.valTouchSens) this.valTouchSens.textContent = Number(prefs.touchSensitivity ?? 1.2).toFixed(1);
    if (this.inputVolume) this.inputVolume.value = String(prefs.volume ?? 0.7);
    if (this.valVolume) this.valVolume.textContent = `${Math.round((prefs.volume ?? 0.7) * 100)}%`;
    if (this.chkAimAssist) this.chkAimAssist.checked = prefs.aimAssistEnabled ?? true;
    if (this.soundToggleLabel) {
      this.soundToggleLabel.textContent = prefs.soundEnabled ? '🔊 ON' : '🔇 OFF';
    }

    // Gamepad settings
    const gpSens = prefs.gamepadSensitivity ?? 1.2;
    const gpType = prefs.gamepadCurveType ?? 'exponential';
    const gpA = prefs.gamepadCurveA ?? 0.45;
    const dzMin = prefs.gamepadDeadzoneMin ?? 0.14;
    const dzMax = prefs.gamepadDeadzoneMax ?? 0.95;

    if (this.inputGpSens) this.inputGpSens.value = String(gpSens);
    if (this.valGpSens) this.valGpSens.textContent = Number(gpSens).toFixed(1);
    for (const btn of this.curveBtns) {
      btn.classList.toggle('active', btn.dataset.curve === gpType);
    }
    this.fieldGpCurveA?.classList.toggle('hidden', gpType === 'linear');
    if (this.inputGpCurveA) this.inputGpCurveA.value = String(gpA);
    if (this.valGpCurveA) this.valGpCurveA.textContent = `${gpA >= 0 ? '+' : ''}${Number(gpA).toFixed(2)}`;
    if (this.inputGpDzMin) this.inputGpDzMin.value = String(dzMin);
    if (this.valGpDzMin) this.valGpDzMin.textContent = `${Math.round(dzMin * 100)}%`;
    if (this.inputGpDzMax) this.inputGpDzMax.value = String(dzMax);
    if (this.valGpDzMax) this.valGpDzMax.textContent = `${Math.round(dzMax * 100)}%`;
    this._renderCurvePreview(prefs);

    // Match setup
    if (prefs.gameMode) this.gameMode = prefs.gameMode;
    if (prefs.botDifficulty) this.botDifficulty = prefs.botDifficulty;
    if (this.chkForceRelay) this.chkForceRelay.checked = Boolean(prefs.forceRelay);
    this._syncGuidedFlow();

    if (this.selectMinigameMode && prefs.selectionMode) {
      this.selectMinigameMode.value = prefs.selectionMode;
    }
    if (this.minigameChipsEl && Array.isArray(prefs.enabledMinigames)) {
      const set = new Set(prefs.enabledMinigames);
      this.minigameChipsEl.querySelectorAll('input[type="checkbox"]').forEach((cb) => {
        cb.checked = set.has(cb.value);
      });
    }
  }

  setStatus(text, tone = 'idle') {
    if (!this.connBadge) return;
    this.connBadge.textContent = text;
    this.connBadge.className = `status-pill status-${tone}`;
  }

  showWaiting(code, message = 'Aguardando oponente conectar via WebRTC...') {
    this.currentRoomCode = code;
    this.actionsInitial?.classList.add('hidden');
    this.waitingBox?.classList.remove('hidden');
    if (this.displayRoomCode) this.displayRoomCode.textContent = code;
    if (this.waitingStatus) this.waitingStatus.textContent = message;
    this.setStatus('Aguardando', 'waiting');
  }

  showInitial() {
    this.currentRoomCode = null;
    this.waitingBox?.classList.add('hidden');
    this.actionsInitial?.classList.remove('hidden');
    this.setStatus('Pronto', 'idle');
  }

  setWaitingMessage(msg) {
    if (this.waitingStatus) this.waitingStatus.textContent = msg;
  }

  renderHistory(entries) {
    if (!this.historyList) return;
    this.historyList.innerHTML = '';

    if (!entries || entries.length === 0) {
      const p = document.createElement('p');
      p.className = 'empty-state';
      p.textContent = 'Nenhuma partida jogada ainda.';
      this.historyList.appendChild(p);
      return;
    }

    for (const item of entries) {
      const row = document.createElement('div');
      row.className = 'history-item';

      const main = document.createElement('div');
      main.className = 'history-main';

      const resultEl = document.createElement('span');
      const isDraw = item.winner === 'draw';
      const didWin = !isDraw && item.winner === item.localPlayerColor;
      resultEl.className = `history-result ${isDraw ? 'draw' : didWin ? 'win' : 'loss'}`;
      const label = isDraw ? 'EMPATE' : didWin ? 'VITÓRIA' : 'DERROTA';
      resultEl.textContent = `${label} vs ${item.opponentName || 'Oponente'}`;

      const metaEl = document.createElement('span');
      metaEl.className = 'history-meta';
      metaEl.textContent = `${formatDuration(item.durationSeconds)} • ${item.score?.totalMoves ?? 0} lances • ${formatDate(item.finishedAt)}`;

      main.append(resultEl, metaEl);

      const right = document.createElement('div');
      right.className = 'history-right';

      const scoreEl = document.createElement('span');
      scoreEl.className = 'history-score';
      scoreEl.textContent = `${item.score?.whiteDuelWins ?? 0}×${item.score?.blackDuelWins ?? 0}`;
      right.appendChild(scoreEl);

      if (Array.isArray(item.moves) && item.moves.length > 1) {
        const replayBtn = document.createElement('button');
        replayBtn.type = 'button';
        replayBtn.className = 'btn btn-ghost btn-xs history-replay-btn';
        replayBtn.textContent = '📊 Analisar';
        replayBtn.addEventListener('click', () => {
          this._clickSfx();
          this.onReplayHistoryMatch?.(item);
        });
        right.appendChild(replayBtn);
      }

      row.append(main, right);
      this.historyList.appendChild(row);
    }
  }
}
