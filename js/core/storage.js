/**
 * Safe localStorage persistence for player preferences and match history.
 */

import { CONFIG } from '../config.js';

const DEFAULT_STATE = {
  schemaVersion: CONFIG.STORAGE_SCHEMA_VERSION,
  preferences: {
    nickname: 'Jogador',
    mouseSensitivity: 1.0,
    touchSensitivity: 1.2,
    soundEnabled: true,
    volume: 0.7,
  },
  matchHistory: [],
};

function cloneDefaults() {
  return {
    schemaVersion: CONFIG.STORAGE_SCHEMA_VERSION,
    preferences: { ...DEFAULT_STATE.preferences },
    matchHistory: [],
  };
}

class StorageService {
  constructor() {
    this.cache = this._load();
  }

  _load() {
    try {
      const raw = window.localStorage.getItem(CONFIG.STORAGE_KEY);
      if (!raw) return cloneDefaults();
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object' || parsed.schemaVersion !== CONFIG.STORAGE_SCHEMA_VERSION) {
        return cloneDefaults();
      }
      return {
        schemaVersion: CONFIG.STORAGE_SCHEMA_VERSION,
        preferences: {
          ...DEFAULT_STATE.preferences,
          ...(parsed.preferences && typeof parsed.preferences === 'object' ? parsed.preferences : {}),
        },
        matchHistory: Array.isArray(parsed.matchHistory)
          ? parsed.matchHistory.slice(0, CONFIG.MAX_HISTORY_ITEMS)
          : [],
      };
    } catch (err) {
      console.warn('[Storage] Resetting corrupted or unavailable storage:', err);
      return cloneDefaults();
    }
  }

  _save() {
    try {
      window.localStorage.setItem(CONFIG.STORAGE_KEY, JSON.stringify(this.cache));
    } catch (err) {
      console.warn('[Storage] Could not persist to localStorage:', err);
    }
  }

  getPreferences() {
    return { ...this.cache.preferences };
  }

  updatePreferences(partial) {
    const next = { ...this.cache.preferences };
    if (typeof partial.nickname === 'string') {
      const trimmed = partial.nickname.trim().slice(0, 18);
      next.nickname = trimmed || 'Jogador';
    }
    if (typeof partial.mouseSensitivity === 'number' && Number.isFinite(partial.mouseSensitivity)) {
      next.mouseSensitivity = Math.min(2.5, Math.max(0.3, partial.mouseSensitivity));
    }
    if (typeof partial.touchSensitivity === 'number' && Number.isFinite(partial.touchSensitivity)) {
      next.touchSensitivity = Math.min(2.8, Math.max(0.4, partial.touchSensitivity));
    }
    if (typeof partial.soundEnabled === 'boolean') {
      next.soundEnabled = partial.soundEnabled;
    }
    if (typeof partial.volume === 'number' && Number.isFinite(partial.volume)) {
      next.volume = Math.min(1, Math.max(0, partial.volume));
    }
    this.cache.preferences = next;
    this._save();
    return this.getPreferences();
  }

  getMatchHistory() {
    return this.cache.matchHistory.slice();
  }

  saveMatchResult(summary) {
    if (!summary || !summary.id) return;
    // Prevent duplicate recording for the same match session ID
    if (this.cache.matchHistory.some((m) => m.id === summary.id)) return;

    this.cache.matchHistory.unshift({
      id: String(summary.id),
      finishedAt: summary.finishedAt || new Date().toISOString(),
      opponentName: String(summary.opponentName || 'Oponente').slice(0, 18),
      winner: summary.winner || 'draw',
      localPlayerColor: summary.localPlayerColor || 'w',
      reason: String(summary.reason || 'checkmate'),
      durationSeconds: Math.max(0, Math.round(Number(summary.durationSeconds) || 0)),
      score: {
        whiteDuelWins: Number(summary.score?.whiteDuelWins) || 0,
        blackDuelWins: Number(summary.score?.blackDuelWins) || 0,
        totalMoves: Number(summary.score?.totalMoves) || 0,
      },
    });

    if (this.cache.matchHistory.length > CONFIG.MAX_HISTORY_ITEMS) {
      this.cache.matchHistory.length = CONFIG.MAX_HISTORY_ITEMS;
    }
    this._save();
  }

  clearMatchHistory() {
    this.cache.matchHistory = [];
    this._save();
  }
}

export const storage = new StorageService();
