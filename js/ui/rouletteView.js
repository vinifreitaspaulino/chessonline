/**
 * Minigame Selection Overlay:
 * - Random 2-second Roulette spin
 * - Solo Direct Choice (vs Bot)
 * - P2P Voting (5.5s timer)
 */

import { CONFIG } from '../config.js';
import { getWeaponForPiece } from '../arena/weapons.js';
import { PIECE_NAMES } from '../core/skins.js';
import { gamepad } from '../core/gamepad.js';

export class RouletteView {
  constructor(audio) {
    this.audio = audio;
    this.kickerEl = document.getElementById('roulette-kicker');
    this.matchupEl = document.getElementById('roulette-matchup');
    this.slotsEl = document.getElementById('roulette-slots');
    this.tipEl = document.getElementById('roulette-controls-tip');
    this._timers = [];
    this._clickHandler = null;
  }

  cancel() {
    for (const id of this._timers) clearTimeout(id);
    this._timers = [];
    this._clearClickHandlers();
  }

  _clearClickHandlers() {
    const slots = Array.from(this.slotsEl?.querySelectorAll('.roulette-slot') || []);
    slots.forEach((s) => {
      s.classList.remove('selectable', 'voted-highlight');
      s.onclick = null;
    });
  }

  _prepareHeader(pendingCapture, customKicker = null) {
    const kind = pendingCapture?.kind || 'capture';
    if (this.kickerEl) {
      if (customKicker) {
        this.kickerEl.textContent = customKicker;
      } else if (kind === 'checkmate_duel') {
        this.kickerEl.textContent = 'XEQUE-MATE POSSÍVEL — O REI PODE VENCER!';
      } else if (kind === 'king_survival') {
        this.kickerEl.textContent = 'REI EXPOSTO — DUELO DE SOBREVIVÊNCIA!';
      } else {
        this.kickerEl.textContent = 'CAPTURA INTERCEPTADA';
      }
    }

    if (this.matchupEl && pendingCapture) {
      const atk = PIECE_NAMES[pendingCapture.attackerPiece] || 'Peça';
      const def = PIECE_NAMES[pendingCapture.defenderPiece] || 'Peça';
      const atkW = getWeaponForPiece(pendingCapture.attackerPiece).name;
      const defW = getWeaponForPiece(pendingCapture.defenderPiece).name;
      this.matchupEl.textContent = `${atk} (${atkW}) × ${def} (${defW})`;
    }
  }

  _filterVisibleSlots(enabledMinigames) {
    const allowed = new Set(
      Array.isArray(enabledMinigames) && enabledMinigames.length > 0
        ? enabledMinigames
        : CONFIG.ACTIVE_MINIGAMES
    );
    const allSlots = Array.from(this.slotsEl?.querySelectorAll('.roulette-slot') || []);
    const visible = [];
    for (const el of allSlots) {
      el.classList.remove('active-highlight', 'winner-highlight', 'selectable', 'voted-highlight');
      el.onclick = null;
      const show = allowed.has(el.dataset.minigame);
      el.classList.toggle('hidden', !show);
      if (show) visible.push(el);
    }
    return visible;
  }

  /**
   * Classic 2-second synced roulette draw.
   */
  spin({ minigameId, enabledMinigames, pendingCapture, isTouch, onComplete }) {
    this.cancel();
    this._prepareHeader(pendingCapture);

    const visibleSlots = this._filterVisibleSlots(
      enabledMinigames && enabledMinigames.includes(minigameId)
        ? enabledMinigames
        : [...(enabledMinigames || CONFIG.ACTIVE_MINIGAMES), minigameId]
    );

    if (this.tipEl) {
      this.tipEl.textContent = 'Sorteando arena de duelo...';
    }

    const totalTicks = visibleSlots.length > 1 ? 12 : 1;
    let delay = 0;
    for (let i = 0; i < totalTicks; i++) {
      const stepMs = 70 + i * 10;
      delay += stepMs;
      const timerId = setTimeout(() => {
        visibleSlots.forEach((s) => s.classList.remove('active-highlight'));
        const activeSlot = visibleSlots[i % visibleSlots.length];
        activeSlot?.classList.add('active-highlight');
        this.audio?.playRouletteTick();
      }, delay);
      this._timers.push(timerId);
    }

    const lockTimer = setTimeout(() => {
      visibleSlots.forEach((s) => {
        s.classList.remove('active-highlight');
        if (s.dataset.minigame === minigameId) {
          s.classList.add('winner-highlight');
        }
      });
      this.audio?.playRouletteWin();

      const meta = CONFIG.MINIGAME_META[minigameId];
      if (this.tipEl && meta) {
        this.tipEl.textContent = gamepad.connected
          ? meta.controlsGamepad
          : isTouch
            ? meta.controlsMobile
            : meta.controlsPC;
      }
    }, delay + 80);
    this._timers.push(lockTimer);

    const doneTimer = setTimeout(() => {
      onComplete?.();
    }, Math.max(visibleSlots.length > 1 ? CONFIG.ROULETTE_DURATION_MS : 900, delay + 620));
    this._timers.push(doneTimer);
  }

  /**
   * Direct choice mode (Solo vs Bot): click any enabled minigame to start immediately.
   */
  openChoice({ enabledMinigames, pendingCapture, onPick }) {
    this.cancel();
    this._prepareHeader(pendingCapture, 'ESCOLHA O MINIGAME DO DUELO');

    const visibleSlots = this._filterVisibleSlots(enabledMinigames);
    if (this.tipEl) {
      this.tipEl.textContent = 'Toque em um minigame acima para iniciar o duelo!';
    }

    for (const slot of visibleSlots) {
      slot.classList.add('selectable');
      slot.onclick = () => {
        const picked = slot.dataset.minigame;
        this._clearClickHandlers();
        slot.classList.add('winner-highlight');
        this.audio?.playRouletteWin();
        const t = setTimeout(() => onPick?.(picked), 320);
        this._timers.push(t);
      };
    }
  }

  /**
   * P2P Voting mode: both players vote within 5.5s.
   */
  openVote({ enabledMinigames, pendingCapture, onVote }) {
    this.cancel();
    this._prepareHeader(pendingCapture, 'VOTAÇÃO DE MINIGAME (5s)');

    const visibleSlots = this._filterVisibleSlots(enabledMinigames);
    if (this.tipEl) {
      this.tipEl.textContent = 'Clique em um minigame para votar! Empate é sorteado.';
    }

    let voted = false;
    for (const slot of visibleSlots) {
      slot.classList.add('selectable');
      slot.onclick = () => {
        if (voted) return;
        voted = true;
        const picked = slot.dataset.minigame;
        visibleSlots.forEach((s) => s.classList.remove('selectable'));
        slot.classList.add('voted-highlight');
        this.audio?.playMove();
        if (this.tipEl) {
          this.tipEl.textContent = `Voto registrado: ${CONFIG.MINIGAME_META[picked]?.title || picked}. Aguardando oponente...`;
        }
        onVote?.(picked);
      };
    }
  }
}
