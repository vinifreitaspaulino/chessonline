/**
 * In-Duel HUD & Game Over Modal View.
 * Includes unified Racing Speedometer + Nitro Bar + Kart Power Slot,
 * icon-only SVG touch buttons, and adaptive button-symbol hints for Gamepad / PC / Mobile.
 */

import { CONFIG } from '../config.js';
import { gamepad } from '../core/gamepad.js';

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

export const TOUCH_ICONS = {
  // Single bullet (Fire)
  bullet: `<svg viewBox="0 0 24 24" aria-hidden="true">
    <path d="M12 2.2c2.1 2.1 3.1 4.8 3.1 7.6v7.4H8.9V9.8c0-2.8 1-5.5 3.1-7.6z" fill="currentColor"/>
    <rect x="8.3" y="18.6" width="7.4" height="2.6" rx="0.8" fill="currentColor"/>
    <line x1="8.9" y1="12.2" x2="15.1" y2="12.2" stroke="rgba(0,0,0,0.28)" stroke-width="1.2"/>
  </svg>`,
  // Multiple bullets + reload arc (Reload)
  reload: `<svg viewBox="0 0 24 24" aria-hidden="true">
    <path d="M6.2 7.5c1-1 1.5 0.5 1.5 2.5v6.2H4.7V10c0-2 0.5-3.5 1.5-2.5z" fill="currentColor"/>
    <path d="M12 5.2c1.2 1.2 1.7 2.8 1.7 4.8v6.2h-3.4V10c0-2 0.5-3.6 1.7-4.8z" fill="currentColor"/>
    <path d="M17.8 7.5c1 1 1.5 2.5 1.5 4.5v4.2h-3V12c0-2 0.5-3.5 1.5-4.5z" fill="currentColor"/>
    <path d="M5.5 19.2h13" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>
    <path d="M18.6 5.2a7.2 7.2 0 0 0-12.5-1" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>
    <path d="M18.8 2.4v3.1h-3.1" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>
  </svg>`,
  // Reticle / Scope (ADS)
  ads: `<svg viewBox="0 0 24 24" aria-hidden="true">
    <circle cx="12" cy="12" r="7" fill="none" stroke="currentColor" stroke-width="2"/>
    <line x1="12" y1="2.2" x2="12" y2="7" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>
    <line x1="12" y1="17" x2="12" y2="21.8" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>
    <line x1="2.2" y1="12" x2="7" y2="12" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>
    <line x1="17" y1="12" x2="21.8" y2="12" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>
    <circle cx="12" cy="12" r="1.6" fill="currentColor"/>
  </svg>`,
  // Sword (King melee)
  sword: `<svg viewBox="0 0 24 24" aria-hidden="true">
    <path d="M19.5 4.5l-2.2 6.2-6.8 6.8-2-2 6.8-6.8z" fill="currentColor"/>
    <path d="M7.2 12.8l4 4" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/>
    <path d="M5 19l3.2-3.2" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/>
  </svg>`,
  // Bow & Arrow (Archery)
  bow: `<svg viewBox="0 0 24 24" aria-hidden="true">
    <path d="M7.5 4.5C13.5 6.5 16.5 10.5 16.5 16.5" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round"/>
    <line x1="7.5" y1="4.5" x2="16.5" y2="16.5" stroke="currentColor" stroke-width="1.3" stroke-dasharray="2 1.5"/>
    <line x1="5" y1="19" x2="19.2" y2="4.8" stroke="currentColor" stroke-width="2.1" stroke-linecap="round"/>
    <path d="M15.2 4.5h4.3v4.3" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"/>
  </svg>`,
  // Accelerator Pedal (Kart & Drag Race)
  pedal: `<svg viewBox="0 0 24 24" aria-hidden="true">
    <rect x="7" y="3.2" width="10" height="17.6" rx="2.6" fill="none" stroke="currentColor" stroke-width="2.2"/>
    <line x1="9.5" y1="7.5" x2="14.5" y2="7.5" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>
    <line x1="9.5" y1="11.5" x2="14.5" y2="11.5" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>
    <line x1="9.5" y1="15.5" x2="14.5" y2="15.5" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>
  </svg>`,
  // Shift Up (Drag Race)
  shiftUp: `<svg viewBox="0 0 24 24" aria-hidden="true">
    <path d="M6.5 15.5L12 10l5.5 5.5" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>
    <path d="M6.5 10.2L12 4.7l5.5 5.5" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>
    <line x1="6.5" y1="19.5" x2="17.5" y2="19.5" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/>
  </svg>`,
  // Flame (Nitro)
  nitro: `<svg viewBox="0 0 24 24" aria-hidden="true">
    <path d="M12.6 2.6c.4 3.4-2.2 4.9-2.2 7.5 0 1.3.9 2.2 2 2.2 1.5 0 2.5-1.5 2.4-3.4 2.5 1.8 3.9 4.5 3.9 7.2A6.7 6.7 0 0 1 12 22a6.7 6.7 0 0 1-6.7-6.7c0-4.4 3.5-7.8 7.3-12.7z" fill="currentColor"/>
  </svg>`,
  // Empty power box (?)
  powerEmpty: `<svg viewBox="0 0 24 24" aria-hidden="true">
    <rect x="4" y="4" width="16" height="16" rx="3.5" fill="none" stroke="currentColor" stroke-width="2" stroke-dasharray="3 2"/>
    <path d="M9.6 9.4a2.5 2.5 0 0 1 4.8.9c0 1.6-2.4 2-2.4 3.4" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>
    <circle cx="12" cy="17.2" r="1.2" fill="currentColor"/>
  </svg>`,
  // Mario Kart items
  mushroom: `<svg viewBox="0 0 24 24" aria-hidden="true">
    <path d="M4 13.2C4 7.6 7.6 4 12 4s8 3.6 8 9.2H4z" fill="#ffffff"/>
    <circle cx="9.2" cy="9.2" r="1.7" fill="#e63946"/>
    <circle cx="14.8" cy="8.8" r="1.5" fill="#e63946"/>
    <rect x="8.8" y="13.2" width="6.4" height="6.2" rx="1.8" fill="#fde68a"/>
  </svg>`,
  banana: `<svg viewBox="0 0 24 24" aria-hidden="true">
    <path d="M16.5 4.2c1.2 4.8-1.4 10.6-6.2 13.4-2.2 1.3-4.6 1.6-6.1 1.1 2.8 1.9 7.6 1.6 11.4-1.2 3.8-2.8 5.2-7.8 2.9-12.4l-2-.9z" fill="#facc15" stroke="#111318" stroke-width="1"/>
  </svg>`,
  shell: `<svg viewBox="0 0 24 24" aria-hidden="true">
    <ellipse cx="12" cy="13.5" rx="7.8" ry="6.2" fill="#ffffff"/>
    <path d="M5.4 13.5a6.6 5.2 0 0 1 13.2 0z" fill="#111318"/>
    <polygon points="12,8.5 14.5,11 13.6,13.5 10.4,13.5 9.5,11" fill="#ffffff"/>
    <rect x="4.6" y="13.2" width="14.8" height="2.4" rx="1.2" fill="#fde68a"/>
  </svg>`,
  star: `<svg viewBox="0 0 24 24" aria-hidden="true">
    <path d="M12 2.8l2.7 5.7 6.3.9-4.6 4.4 1.1 6.2L12 17l-5.5 3 1.1-6.2L3 9.4l6.3-.9z" fill="#facc15" stroke="#ffffff" stroke-width="1.2" stroke-linejoin="round"/>
  </svg>`,
};

const MODE_CONTROL_CHIPS = {
  fps_hitscan: {
    gp: [['LS', 'Mover'], ['RS', 'Mirar'], ['RT / A', 'Atirar + ADS'], ['LT', 'Mirar'], ['X', 'Recarregar']],
    pc: [['WASD', 'Mover'], ['Mouse', 'Mirar'], ['Esq.', 'Atirar + ADS'], ['R', 'Recarregar']],
  },
  archery: {
    gp: [['LS', 'Mover'], ['RS', 'Mirar'], ['Segurar RT/A', 'Tensionar'], ['Soltar', 'Disparar']],
    pc: [['WASD', 'Mover'], ['Segurar Esq.', 'Tensionar'], ['Soltar', 'Disparar']],
  },
  kart_race: {
    gp: [['RT / A', 'Acelerar'], ['LS', 'Virar'], ['RB / X', 'Nitro'], ['LT / LB', 'Poder']],
    pc: [['W / ↑', 'Acelerar'], ['A / D', 'Virar'], ['SHIFT', 'Nitro'], ['E / Espaço', 'Poder']],
  },
  drag_race: {
    gp: [['RT', 'Acelerar'], ['A / Y', 'Marcha'], ['RB / X', 'Nitro'], ['LS', 'Desviar']],
    pc: [['W / ↑', 'Acelerar'], ['Espaço', 'Marcha'], ['SHIFT', 'Nitro'], ['A / D', 'Desviar']],
  },
  tic_tac_toe: {
    gp: [['D-Pad / LS', 'Mover'], ['A / RT', 'Marcar']],
    pc: [['Clique', 'Marcar casa']],
  },
  rps_duel: {
    gp: [['X', 'Pedra'], ['Y', 'Papel'], ['B', 'Tesoura'], ['A', 'Confirmar']],
    pc: [['Clique', 'Escolher jogada']],
  },
};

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
    this.duelControlsBar = document.getElementById('duel-controls-bar');

    // FPS / Archery elements
    this.fpsRoot = document.getElementById('hud-fps');
    this.weaponBadge = document.getElementById('hud-weapon-badge');
    this.crosshair = document.getElementById('crosshair');
    this.sniperScope = document.getElementById('sniper-scope');
    this.hitmarker = document.getElementById('hitmarker');
    this.damageFlash = document.getElementById('damage-flash');
    this.btnTouchPrimary = document.getElementById('btn-touch-primary');
    this.btnTouchSecondary = document.getElementById('btn-touch-secondary');
    this.btnTouchPower = document.getElementById('btn-touch-power');
    this.btnTouchLeftFire = document.getElementById('btn-touch-left-fire');
    this.btnTouchAds = document.getElementById('btn-touch-ads');
    this.btnTouchReload = document.getElementById('btn-touch-reload');

    // Unified Racing HUD elements (Drag + Kart)
    this.dragRoot = document.getElementById('hud-drag');
    this.speedoArc = document.getElementById('race-speedo-arc');
    this.dragRpmSection = document.getElementById('drag-rpm-section');
    this.dragGear = document.getElementById('drag-gear');
    this.dragSpeed = document.getElementById('drag-speed');
    this.dragRpmFill = document.getElementById('drag-rpm-fill');
    this.raceNitroFill = document.getElementById('race-nitro-fill');
    this.dragFeedback = document.getElementById('drag-shift-feedback');
    this.dragNitroBadge = document.getElementById('drag-nitro-badge');
    this.kartPowerBox = document.getElementById('kart-power-box');
    this.kartPowerSlot = document.getElementById('kart-power-slot');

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
    this._currentMode = null;
    this._isTouch = window.matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window;
  }

  setMode(minigameId) {
    this._currentMode = minigameId;
    const meta = CONFIG.MINIGAME_META[minigameId];
    if (this.modeName) this.modeName.textContent = meta ? meta.title : 'DUELO';
    const isShooter = minigameId === 'fps_hitscan' || minigameId === 'archery';
    const isRace = minigameId === 'drag_race' || minigameId === 'kart_race';
    this.fpsRoot?.classList.toggle('hidden', !isShooter);
    this.dragRoot?.classList.toggle('hidden', !isRace);
    this.dragRpmSection?.classList.toggle('hidden', minigameId !== 'drag_race');
    this.kartPowerBox?.classList.toggle('hidden', minigameId !== 'kart_race');
    this.setAdsState(false, false);

    // Apply crisp icon-only SVG symbols to all touch buttons for this mode
    if (this.btnTouchAds) this.btnTouchAds.innerHTML = TOUCH_ICONS.ads;
    if (this.btnTouchReload) this.btnTouchReload.innerHTML = TOUCH_ICONS.reload;
    if (this.btnTouchSecondary) this.btnTouchSecondary.innerHTML = TOUCH_ICONS.nitro;

    if (minigameId === 'archery') {
      if (this.btnTouchPrimary) this.btnTouchPrimary.innerHTML = TOUCH_ICONS.bow;
      if (this.btnTouchLeftFire) this.btnTouchLeftFire.innerHTML = TOUCH_ICONS.bow;
    } else if (minigameId === 'drag_race') {
      if (this.btnTouchPrimary) this.btnTouchPrimary.innerHTML = TOUCH_ICONS.pedal;
      if (this.btnTouchPower) this.btnTouchPower.innerHTML = TOUCH_ICONS.shiftUp;
    } else if (minigameId === 'kart_race') {
      if (this.btnTouchPrimary) this.btnTouchPrimary.innerHTML = TOUCH_ICONS.pedal;
      this.setKartItemIcon(null);
    } else {
      if (this.btnTouchPrimary) this.btnTouchPrimary.innerHTML = TOUCH_ICONS.bullet;
      if (this.btnTouchLeftFire) this.btnTouchLeftFire.innerHTML = TOUCH_ICONS.bullet;
    }

    this.refreshControlsBar();
  }

  refreshControlsBar() {
    if (!this.duelControlsBar || !this._currentMode) return;
    const spec = MODE_CONTROL_CHIPS[this._currentMode];
    // Hide keyboard prompt bar on pure touch devices when no gamepad is connected
    if (!spec || (this._isTouch && !gamepad.connected)) {
      this.duelControlsBar.classList.add('hidden');
      return;
    }
    const items = gamepad.connected ? spec.gp : spec.pc;
    this.duelControlsBar.innerHTML = items
      .map(([btn, label]) => `<span class="ctrl-chip"><kbd>${btn}</kbd>${label}</span>`)
      .join('');
    this.duelControlsBar.classList.remove('hidden');
  }

  setKartItemIcon(itemId) {
    const icon = itemId && TOUCH_ICONS[itemId] ? TOUCH_ICONS[itemId] : TOUCH_ICONS.powerEmpty;
    if (this.btnTouchPower && this._currentMode === 'kart_race') {
      this.btnTouchPower.innerHTML = icon;
      this.btnTouchPower.classList.toggle('has-item', Boolean(itemId));
    }
    if (this.kartPowerSlot) {
      this.kartPowerSlot.innerHTML = itemId && TOUCH_ICONS[itemId] ? TOUCH_ICONS[itemId] : '—';
      this.kartPowerSlot.classList.toggle('has-item', Boolean(itemId));
    }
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

  setWeaponBadge(text, isWideHipfire = false, isMelee = false) {
    if (this.weaponBadge) this.weaponBadge.textContent = text;
    const isSword = Boolean(isMelee || (text && text.includes('ESPADA')));
    if (this._currentMode !== 'archery') {
      const icon = isSword ? TOUCH_ICONS.sword : TOUCH_ICONS.bullet;
      if (this.btnTouchPrimary) this.btnTouchPrimary.innerHTML = icon;
      if (this.btnTouchLeftFire) this.btnTouchLeftFire.innerHTML = icon;
    }
    if (isSword) {
      this.btnTouchAds?.classList.add('hidden');
      this.btnTouchReload?.classList.add('hidden');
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

  /**
   * Unified Racing HUD update for BOTH Kart Race and Drag Race:
   * updates Speedometer SVG arc, Nitro Bar (0-100%), Gear/RPM (Drag), and Power Slot (Kart).
   */
  updateRaceGauge({
    mode,
    gear,
    rpm,
    speedKmh,
    maxKmh = 300,
    nitroPct,
    nitroState,
    heldItem,
    feedback,
  }) {
    if (speedKmh !== undefined && this.dragSpeed) {
      this.dragSpeed.textContent = String(Math.max(0, Math.round(speedKmh)));
    }
    if (speedKmh !== undefined && this.speedoArc) {
      const ratio = Math.max(0, Math.min(1, speedKmh / Math.max(1, maxKmh)));
      // Arc path length is ~120
      const dashOffset = 120 * (1 - ratio);
      this.speedoArc.setAttribute('stroke-dashoffset', dashOffset.toFixed(1));
      this.speedoArc.classList.toggle('high-speed', ratio > 0.78);
    }

    if (gear !== undefined && this.dragGear) this.dragGear.textContent = String(gear);
    if (rpm !== undefined && this.dragRpmFill) {
      const pct = Math.max(0, Math.min(100, Math.round(rpm * 100)));
      this.dragRpmFill.style.width = `${pct}%`;
      this.dragRpmFill.classList.toggle('in-sweetspot', rpm >= 0.74 && rpm <= 0.92);
      this.dragRpmFill.classList.toggle('overrev', rpm > 0.95);
    }

    if (typeof nitroPct === 'number' && this.raceNitroFill) {
      const clamped = Math.max(0, Math.min(100, Math.round(nitroPct)));
      this.raceNitroFill.style.width = `${clamped}%`;
      this.raceNitroFill.classList.toggle('active', nitroState === 'active');
      this.raceNitroFill.classList.toggle('ready', nitroState === 'ready');
    }

    if (nitroState && this.dragNitroBadge) {
      this.dragNitroBadge.className = 'nitro-status-text';
      if (nitroState === 'active') {
        this.dragNitroBadge.textContent = 'ATIVO!';
        this.dragNitroBadge.classList.add('active');
      } else if (nitroState === 'ready') {
        this.dragNitroBadge.textContent = 'PRONTO';
        this.dragNitroBadge.classList.add('ready');
      } else if (nitroState === 'charging') {
        this.dragNitroBadge.textContent = 'CARREGANDO';
      } else {
        this.dragNitroBadge.textContent = 'VAZIO';
      }
    }

    if (mode === 'kart_race' && heldItem !== undefined) {
      this.setKartItemIcon(heldItem);
    }

    if (feedback !== undefined && this.dragFeedback) {
      this.dragFeedback.textContent = feedback;
    }
  }

  // Legacy alias
  updateDrag(data) {
    this.updateRaceGauge({ mode: 'drag_race', ...data });
  }

  renderGameOver({
    winner,
    localColor,
    reason,
    durationSeconds,
    movesCount,
    whiteDuelWins,
    blackDuelWins,
    peerConnected,
    coinsEarned = 0,
  }) {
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
      const badge = '<kbd class="key-badge" data-key-gp="A" data-key-pc="ENTER"></kbd>';
      this.btnRematch.innerHTML = peerConnected ? `Revanche ${badge}` : 'Oponente desconectou';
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
