/**
 * In-Duel HUD & Game Over Modal View.
 */

import { CONFIG } from '../config.js';

const REASON_LABELS = {
  checkmate: 'Xeque-mate',
  stalemate: 'Empate por afogamento',
  insufficient_material: 'Empate por material insuficiente',
  repetition: 'Empate por repetição',
  draw: 'Empate técnico',
  resign: 'Desistência',
  king_eliminated: 'Rei eliminado em duelo',
  king_exposed: 'Rei exposto após derrota em duelo',
};

function formatDuration(sec) {
  const s = Math.max(0, Math.floor(sec || 0));
  const mm = String(Math.floor(s / 60)).padStart(2, '0');
  const ss = String(s % 60).padStart(2, '0');
  return `${mm}:${ss}`;
}

export class HudView {
  constructor() {
    // Top duel HUD
    this.localLabel = document.getElementById('hud-local-label');
    this.remoteLabel = document.getElementById('hud-remote-label');
    this.localPieceIcon = document.getElementById('hud-local-piece-icon');
    this.remotePieceIcon = document.getElementById('hud-remote-piece-icon');
    this.localBar = document.getElementById('hud-local-bar');
    this.remoteBar = document.getElementById('hud-remote-bar');
    this.localVal = document.getElementById('hud-local-val');
    this.remoteVal = document.getElementById('hud-remote-val');
    this.modeName = document.getElementById('hud-minigame-name');
    this.timerEl = document.getElementById('hud-timer');

    // Countdown & banners
    this.countdownEl = document.getElementById('hud-countdown');
    this.bannerEl = document.getElementById('hud-banner');

    // FPS / Archery elements
    this.fpsRoot = document.getElementById('hud-fps');
    this.weaponBadge = document.getElementById('hud-weapon-badge');
    this.crosshair = document.getElementById('crosshair');
    this.sniperScope = document.getElementById('sniper-scope');
    this.hitmarker = document.getElementById('hitmarker');
    this.damageFlash = document.getElementById('damage-flash');
    this.btnTouchPrimary = document.getElementById('btn-touch-primary');
    this.btnTouchLeftFire = document.getElementById('btn-touch-left-fire');
    this.btnTouchAds = document.getElementById('btn-touch-ads');

    // Drag elements
    this.dragRoot = document.getElementById('hud-drag');
    this.dragGear = document.getElementById('drag-gear');
    this.dragSpeed = document.getElementById('drag-speed');
    this.dragRpmFill = document.getElementById('drag-rpm-fill');
    this.dragFeedback = document.getElementById('drag-shift-feedback');
    this.dragNitroBadge = document.getElementById('drag-nitro-badge');

    // Game Over elements
    this.goTitle = document.getElementById('gameover-title');
    this.goReason = document.getElementById('gameover-reason');
    this.goCoins = document.getElementById('gameover-coins-earned');
    this.statDuration = document.getElementById('stat-duration');
    this.statMoves = document.getElementById('stat-moves');
    this.statDuels = document.getElementById('stat-duels');
    this.rematchStatus = document.getElementById('rematch-status');
    this.btnRematch = document.getElementById('btn-rematch');

    this._hitTimer = null;
    this._dmgTimer = null;
    this._bannerTimer = null;
  }

  setMode(minigameId) {
    const meta = CONFIG.MINIGAME_META[minigameId];
    if (this.modeName) this.modeName.textContent = meta ? meta.title : 'DUELO';
    const isShooter = minigameId === 'fps_hitscan' || minigameId === 'archery';
    this.fpsRoot?.classList.toggle('hidden', !isShooter);
    this.dragRoot?.classList.toggle('hidden', minigameId !== 'drag_race');
    this.setAdsState(false, false);
  }

  setDuelFighters({
    localPieceSvg,
    localPieceName,
    localName,
    remotePieceSvg,
    remotePieceName,
    remoteName,
  }) {
    if (this.localPieceIcon) this.localPieceIcon.innerHTML = localPieceSvg || '';
    if (this.remotePieceIcon) this.remotePieceIcon.innerHTML = remotePieceSvg || '';
    if (this.localLabel) {
      this.localLabel.textContent = `${(localPieceName || '').toUpperCase()} • ${(localName || 'VOCÊ').toUpperCase()}`;
    }
    if (this.remoteLabel) {
      this.remoteLabel.textContent = `${(remoteName || 'OPONENTE').toUpperCase()} • ${(remotePieceName || '').toUpperCase()}`;
    }
  }

  setWeaponBadge(text, isWideHipfire = false) {
    if (this.weaponBadge) this.weaponBadge.textContent = text;
    const isSword = Boolean(text && text.includes('ESPADA'));
    if (this.btnTouchPrimary) {
      this.btnTouchPrimary.textContent = isSword ? 'ATACAR' : 'ATIRAR';
    }
    if (this.btnTouchLeftFire) {
      this.btnTouchLeftFire.textContent = isSword ? 'ATACAR' : 'ATIRAR';
    }
    if (this.btnTouchAds && isSword) {
      this.btnTouchAds.classList.add('hidden');
    }
    this.crosshair?.classList.toggle('wide-spread', isWideHipfire);
  }

  setAdsState(active, showScope = false) {
    this.crosshair?.classList.toggle('ads-active', Boolean(active && !showScope));
    this.crosshair?.classList.toggle('hidden', Boolean(active && showScope));
    this.sniperScope?.classList.toggle('hidden', !(active && showScope));
  }

  setPlayerNames(localName, remoteName) {
    if (this.localLabel) this.localLabel.textContent = (localName || 'VOCÊ').toUpperCase();
    if (this.remoteLabel) this.remoteLabel.textContent = (remoteName || 'OPONENTE').toUpperCase();
  }

  updateTimer(secondsLeft) {
    if (!this.timerEl) return;
    this.timerEl.textContent = Math.max(0, secondsLeft).toFixed(1);
  }

  updateMeters({ localPct, localText, remotePct, remoteText }) {
    if (this.localBar && typeof localPct === 'number') {
      this.localBar.style.width = `${Math.max(0, Math.min(100, localPct))}%`;
    }
    if (this.remoteBar && typeof remotePct === 'number') {
      this.remoteBar.style.width = `${Math.max(0, Math.min(100, remotePct))}%`;
    }
    if (this.localVal && localText !== undefined) this.localVal.textContent = localText;
    if (this.remoteVal && remoteText !== undefined) this.remoteVal.textContent = remoteText;
  }

  showCountdown(text) {
    if (!this.countdownEl) return;
    if (!text) {
      this.countdownEl.classList.add('hidden');
      return;
    }
    this.countdownEl.textContent = text;
    this.countdownEl.classList.remove('hidden');
  }

  showBanner(text, durationMs = 2000) {
    if (!this.bannerEl) return;
    clearTimeout(this._bannerTimer);
    this.bannerEl.textContent = text;
    this.bannerEl.classList.remove('hidden');
    if (durationMs > 0) {
      this._bannerTimer = setTimeout(() => {
        this.bannerEl.classList.add('hidden');
      }, durationMs);
    }
  }

  flashHitmarker() {
    if (!this.hitmarker) return;
    clearTimeout(this._hitTimer);
    this.hitmarker.classList.add('show');
    this._hitTimer = setTimeout(() => this.hitmarker.classList.remove('show'), 140);
  }

  flashDamage() {
    if (!this.damageFlash) return;
    clearTimeout(this._dmgTimer);
    this.damageFlash.classList.add('show');
    this._dmgTimer = setTimeout(() => this.damageFlash.classList.remove('show'), 200);
  }

  updateDrag({ gear, rpm, speedKmh, nitroState, feedback }) {
    if (gear !== undefined && this.dragGear) this.dragGear.textContent = String(gear);
    if (speedKmh !== undefined && this.dragSpeed) this.dragSpeed.textContent = `${speedKmh} km/h`;
    if (rpm !== undefined && this.dragRpmFill) {
      const pct = Math.max(0, Math.min(100, Math.round(rpm * 100)));
      this.dragRpmFill.style.width = `${pct}%`;
      this.dragRpmFill.classList.toggle('in-sweetspot', rpm >= 0.74 && rpm <= 0.92);
      this.dragRpmFill.classList.toggle('overrev', rpm > 0.95);
    }
    if (feedback !== undefined && this.dragFeedback) {
      this.dragFeedback.textContent = feedback;
    }
    if (nitroState && this.dragNitroBadge) {
      this.dragNitroBadge.className = 'drag-nitro-badge';
      if (nitroState === 'ready') {
        this.dragNitroBadge.textContent = 'NITRO PRONTO';
      } else if (nitroState === 'active') {
        this.dragNitroBadge.textContent = 'NITRO ATIVO!';
        this.dragNitroBadge.classList.add('active');
      } else {
        this.dragNitroBadge.textContent = 'NITRO USADO';
        this.dragNitroBadge.classList.add('used');
      }
    }
  }

  renderGameOver({ winner, localColor, reason, durationSeconds, movesCount, whiteDuelWins, blackDuelWins, peerConnected, coinsEarned = 0 }) {
    const isDraw = winner === 'draw';
    const didWin = !isDraw && winner === localColor;

    if (this.goTitle) {
      this.goTitle.textContent = isDraw ? 'EMPATE' : didWin ? 'VITÓRIA' : 'DERROTA';
    }
    if (this.goReason) {
      this.goReason.textContent = REASON_LABELS[reason] || reason || 'Partida encerrada';
    }
    if (this.goCoins) {
      if (coinsEarned > 0) {
        this.goCoins.textContent = `+${coinsEarned} 🪙 moedas ganhas nesta partida!`;
        this.goCoins.classList.remove('hidden');
      } else {
        this.goCoins.classList.add('hidden');
      }
    }
    if (this.statDuration) this.statDuration.textContent = formatDuration(durationSeconds);
    if (this.statMoves) this.statMoves.textContent = String(movesCount ?? 0);
    if (this.statDuels) this.statDuels.textContent = `${whiteDuelWins ?? 0} × ${blackDuelWins ?? 0}`;

    if (this.rematchStatus) {
      this.rematchStatus.classList.add('hidden');
      this.rematchStatus.textContent = '';
    }
    if (this.btnRematch) {
      this.btnRematch.disabled = !peerConnected;
      this.btnRematch.textContent = peerConnected ? 'Revanche' : 'Oponente desconectou';
    }
  }

  setRematchStatus(text, disableBtn = false) {
    if (this.rematchStatus) {
      this.rematchStatus.textContent = text;
      this.rematchStatus.classList.toggle('hidden', !text);
    }
    if (this.btnRematch && disableBtn) {
      this.btnRematch.disabled = true;
    }
  }
}
