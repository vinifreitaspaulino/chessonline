/**
 * Lobby UI View: room creation/joining, pre-match minigame pool & mode selector,
 * Solo vs Bot launch, settings drawer, and match history with Replay button.
 */

import { normalizeRoomCode } from '../network/networkManager.js';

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
    onCreateRoom,
    onJoinRoom,
    onPlayBot,
    onCancelRoom,
    onUpdatePreferences,
    onClearHistory,
    onReplayHistoryMatch,
  }) {
    this.onCreateRoom = onCreateRoom;
    this.onJoinRoom = onJoinRoom;
    this.onPlayBot = onPlayBot;
    this.onCancelRoom = onCancelRoom;
    this.onUpdatePreferences = onUpdatePreferences;
    this.onClearHistory = onClearHistory;
    this.onReplayHistoryMatch = onReplayHistoryMatch;

    this.currentRoomCode = null;

    // Elements
    this.connBadge = document.getElementById('lobby-conn-badge');
    this.actionsInitial = document.getElementById('lobby-actions-initial');
    this.waitingBox = document.getElementById('lobby-waiting');
    this.displayRoomCode = document.getElementById('display-room-code');
    this.waitingStatus = document.getElementById('waiting-status-text');

    this.btnCreate = document.getElementById('btn-create-room');
    this.formJoin = document.getElementById('form-join-room');
    this.inputCode = document.getElementById('input-room-code');
    this.btnPlayBot = document.getElementById('btn-play-bot');
    this.selectBotDifficulty = document.getElementById('select-bot-difficulty');
    this.selectMinigameMode = document.getElementById('select-minigame-mode');
    this.minigameChipsEl = document.getElementById('minigame-pool-chips');
    this.btnCopyLink = document.getElementById('btn-copy-link');
    this.btnCancel = document.getElementById('btn-cancel-room');

    this.btnSettings = document.getElementById('btn-settings-toggle');
    this.settingsPanel = document.getElementById('settings-panel');
    this.btnSoundToggle = document.getElementById('btn-sound-toggle');
    this.soundToggleLabel = document.getElementById('sound-toggle-label');

    this.inputNickname = document.getElementById('input-nickname');
    this.inputMouseSens = document.getElementById('input-mouse-sens');
    this.inputTouchSens = document.getElementById('input-touch-sens');
    this.inputVolume = document.getElementById('input-volume');
    this.valMouseSens = document.getElementById('val-mouse-sens');
    this.valTouchSens = document.getElementById('val-touch-sens');
    this.valVolume = document.getElementById('val-volume');

    this.historyList = document.getElementById('history-list');
    this.btnClearHistory = document.getElementById('btn-clear-history');

    this._bind();
  }

  _bind() {
    this.btnCreate?.addEventListener('click', () => {
      this.onCreateRoom?.();
    });

    this.btnPlayBot?.addEventListener('click', () => {
      const diff = this.selectBotDifficulty?.value || 'medium';
      this.onPlayBot?.(diff);
    });

    this.selectMinigameMode?.addEventListener('change', () => {
      this.onUpdatePreferences?.({ selectionMode: this.selectMinigameMode.value });
    });

    this.minigameChipsEl?.addEventListener('change', (e) => {
      const checkboxes = Array.from(this.minigameChipsEl.querySelectorAll('input[type="checkbox"]'));
      const checked = checkboxes.filter((cb) => cb.checked).map((cb) => cb.value);
      // Keep at least 1 minigame enabled
      if (checked.length === 0 && e.target?.type === 'checkbox') {
        e.target.checked = true;
        return;
      }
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
      this.onJoinRoom?.(code);
    });

    this.btnCancel?.addEventListener('click', () => {
      this.onCancelRoom?.();
    });

    this.btnCopyLink?.addEventListener('click', async () => {
      if (!this.currentRoomCode) return;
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

    this.btnSettings?.addEventListener('click', () => {
      this.settingsPanel?.classList.toggle('hidden');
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

    this.btnClearHistory?.addEventListener('click', () => {
      this.onClearHistory?.();
    });
  }

  prefillRoomCode(code) {
    const clean = normalizeRoomCode(code);
    if (clean && this.inputCode) {
      this.inputCode.value = clean;
    }
  }

  applyPreferences(prefs) {
    if (this.inputNickname) this.inputNickname.value = prefs.nickname || 'Jogador';
    if (this.inputMouseSens) this.inputMouseSens.value = String(prefs.mouseSensitivity ?? 1.0);
    if (this.valMouseSens) this.valMouseSens.textContent = Number(prefs.mouseSensitivity ?? 1.0).toFixed(1);
    if (this.inputTouchSens) this.inputTouchSens.value = String(prefs.touchSensitivity ?? 1.2);
    if (this.valTouchSens) this.valTouchSens.textContent = Number(prefs.touchSensitivity ?? 1.2).toFixed(1);
    if (this.inputVolume) this.inputVolume.value = String(prefs.volume ?? 0.7);
    if (this.valVolume) this.valVolume.textContent = `${Math.round((prefs.volume ?? 0.7) * 100)}%`;
    if (this.soundToggleLabel) {
      this.soundToggleLabel.textContent = prefs.soundEnabled ? 'Som: ON' : 'Som: OFF';
    }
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

      const scoreEl = document.createElement('div');
      scoreEl.className = 'history-score';
      scoreEl.textContent = `Duelos ${item.score?.whiteDuelWins ?? 0}×${item.score?.blackDuelWins ?? 0}`;
      right.appendChild(scoreEl);

      if (Array.isArray(item.moves) && item.moves.length > 1) {
        const replayBtn = document.createElement('button');
        replayBtn.type = 'button';
        replayBtn.className = 'btn btn-ghost btn-xs';
        replayBtn.textContent = 'Rever';
        replayBtn.addEventListener('click', () => {
          this.onReplayHistoryMatch?.(item);
        });
        right.appendChild(replayBtn);
      }

      row.append(main, right);
      this.historyList.appendChild(row);
    }
  }
}
