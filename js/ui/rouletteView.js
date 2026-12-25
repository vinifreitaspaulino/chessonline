/**
 * Synchronized 2-second Minigame Roulette overlay.
 */

import { CONFIG } from '../config.js';
import { getWeaponForPiece } from '../arena/weapons.js';

const PIECE_NAMES = {
  p: 'Peão',
  r: 'Torre',
  n: 'Cavalo',
  b: 'Bispo',
  q: 'Rainha',
  k: 'Rei',
};

export class RouletteView {
  constructor(audio) {
    this.audio = audio;
    this.kickerEl = document.getElementById('roulette-kicker');
    this.matchupEl = document.getElementById('roulette-matchup');
    this.slotsEl = document.getElementById('roulette-slots');
    this.tipEl = document.getElementById('roulette-controls-tip');
    this._timers = [];
  }

  cancel() {
    for (const id of this._timers) clearTimeout(id);
    this._timers = [];
  }

  spin({ minigameId, pendingCapture, isTouch, onComplete }) {
    this.cancel();

    const slots = Array.from(this.slotsEl?.querySelectorAll('.roulette-slot') || []);
    slots.forEach((el) => el.classList.remove('active-highlight', 'winner-highlight'));

    const kind = pendingCapture?.kind || 'capture';
    if (this.kickerEl) {
      if (kind === 'checkmate_duel') {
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

    if (this.tipEl) {
      this.tipEl.textContent = 'Sorteando arena de duelo...';
    }

    // Rapid alternating ticks for ~1.4s then lock onto the winner
    const totalTicks = 12;
    let delay = 0;
    for (let i = 0; i < totalTicks; i++) {
      const stepMs = 70 + i * 10;
      delay += stepMs;
      const timerId = setTimeout(() => {
        slots.forEach((s) => s.classList.remove('active-highlight'));
        const activeSlot = slots[i % slots.length];
        activeSlot?.classList.add('active-highlight');
        this.audio?.playRouletteTick();
      }, delay);
      this._timers.push(timerId);
    }

    // Lock onto chosen minigame
    const lockTimer = setTimeout(() => {
      slots.forEach((s) => {
        s.classList.remove('active-highlight');
        if (s.dataset.minigame === minigameId) {
          s.classList.add('winner-highlight');
        }
      });
      this.audio?.playRouletteWin();

      const meta = CONFIG.MINIGAME_META[minigameId];
      if (this.tipEl && meta) {
        this.tipEl.textContent = isTouch ? meta.controlsMobile : meta.controlsPC;
      }
    }, delay + 80);
    this._timers.push(lockTimer);

    // Complete transition at ~2s
    const doneTimer = setTimeout(() => {
      onComplete?.();
    }, Math.max(CONFIG.ROULETTE_DURATION_MS, delay + 620));
    this._timers.push(doneTimer);
  }
}
