/**
 * Finite State Machine (FSM) for application screens & phases.
 * Ensures only one screen is visible/active at any time.
 */

import { PHASES } from '../config.js';

const ALLOWED_TRANSITIONS = Object.freeze({
  [PHASES.LOBBY]: [PHASES.BOARD],
  [PHASES.BOARD]: [PHASES.ROULETTE, PHASES.GAME_OVER, PHASES.LOBBY],
  [PHASES.ROULETTE]: [PHASES.DUEL, PHASES.BOARD, PHASES.LOBBY],
  [PHASES.DUEL]: [PHASES.BOARD, PHASES.GAME_OVER, PHASES.LOBBY],
  [PHASES.GAME_OVER]: [PHASES.BOARD, PHASES.LOBBY],
});

export class StateManager {
  constructor() {
    this.phase = PHASES.LOBBY;
    this.enterHandlers = new Map();
    this.exitHandlers = new Map();
    this.changeHandlers = new Set();

    this.screenMap = {
      [PHASES.LOBBY]: document.getElementById('screen-lobby'),
      [PHASES.BOARD]: document.getElementById('screen-board'),
      [PHASES.ROULETTE]: document.getElementById('screen-roulette'),
      [PHASES.DUEL]: document.getElementById('screen-duel'),
      [PHASES.GAME_OVER]: document.getElementById('screen-gameover'),
    };
  }

  getPhase() {
    return this.phase;
  }

  onEnter(phase, fn) {
    if (!this.enterHandlers.has(phase)) this.enterHandlers.set(phase, new Set());
    this.enterHandlers.get(phase).add(fn);
    return () => this.enterHandlers.get(phase)?.delete(fn);
  }

  onExit(phase, fn) {
    if (!this.exitHandlers.has(phase)) this.exitHandlers.set(phase, new Set());
    this.exitHandlers.get(phase).add(fn);
    return () => this.exitHandlers.get(phase)?.delete(fn);
  }

  onChange(fn) {
    this.changeHandlers.add(fn);
    return () => this.changeHandlers.delete(fn);
  }

  transition(nextPhase, payload = {}) {
    if (nextPhase === this.phase) return true;

    const allowed = ALLOWED_TRANSITIONS[this.phase] || [];
    if (!allowed.includes(nextPhase)) {
      console.warn(`[FSM] Blocked invalid transition: ${this.phase} -> ${nextPhase}`);
      return false;
    }

    const prevPhase = this.phase;

    // Exit handlers
    const exits = this.exitHandlers.get(prevPhase);
    if (exits) {
      for (const fn of exits) {
        try {
          fn(nextPhase, payload);
        } catch (err) {
          console.error(`[FSM] onExit(${prevPhase}) error:`, err);
        }
      }
    }

    this.phase = nextPhase;

    // Toggle visible screen containers
    for (const [phaseKey, el] of Object.entries(this.screenMap)) {
      if (!el) continue;
      if (phaseKey === nextPhase) {
        el.classList.add('active');
      } else {
        el.classList.remove('active');
      }
    }

    // Enter handlers
    const enters = this.enterHandlers.get(nextPhase);
    if (enters) {
      for (const fn of enters) {
        try {
          fn(payload, prevPhase);
        } catch (err) {
          console.error(`[FSM] onEnter(${nextPhase}) error:`, err);
        }
      }
    }

    for (const fn of this.changeHandlers) {
      try {
        fn(nextPhase, prevPhase, payload);
      } catch (err) {
        console.error('[FSM] onChange error:', err);
      }
    }

    return true;
  }

  forceLobby(payload = {}) {
    if (this.phase === PHASES.LOBBY) return;
    this.transition(PHASES.LOBBY, payload);
  }
}
