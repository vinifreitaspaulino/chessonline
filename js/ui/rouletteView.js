/**
 * Synchronized 2-second Minigame Roulette overlay.
 */

import { CONFIG } from '../config.js';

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

    if (this.matchupEl && pendingCapture) {
      const atk = PIECE_NAMES[pendingCapture.attackerPiece] || 'Peça';
      const def = PIECE_NAMES[pendingCapture.defenderPiece] || 'Peça';
      const atkSide = pendingCapture.attackerColor === 'w' ? 'Brancas' : 'Pretas';
      this.matchupEl.textContent = `${atk} (${atkSide}) × ${def}`;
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
