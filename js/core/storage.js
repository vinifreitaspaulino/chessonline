/**
 * Safe localStorage persistence for player preferences, coins, per-piece skins, and match history (with move logs).
 */

import { CONFIG } from '../config.js';
import { DEFAULT_EQUIPPED_SKINS, FREE_SKIN_IDS, getSkinById, sanitizeEquippedSkins } from './skins.js';

const DEFAULT_STATE = {
  schemaVersion: CONFIG.STORAGE_SCHEMA_VERSION,
  preferences: {
    nickname: 'Jogador',
    mouseSensitivity: 1.0,
    touchSensitivity: 1.2,
    gamepadSensitivity: 1.2,
    gamepadCurveType: 'exponential', // 'linear' | 'exponential'
    gamepadCurveA: 0.45, // -1.0 (left, concave) .. +1.0 (right, convex)
    gamepadDeadzoneMin: 0.14, // 0.02 .. 0.45
    gamepadDeadzoneMax: 0.95, // 0.55 .. 1.00
    aimAssistEnabled: true,
    soundEnabled: true,
    volume: 0.7,
    gameMode: 'party', // 'classic' | 'party'
    botDifficulty: 'medium', // 'easy' | 'medium' | 'hard'
    forceRelay: false,
    enabledMinigames: [...CONFIG.ACTIVE_MINIGAMES],
    selectionMode: 'random', // 'random' | 'manual' (Choose vs Bot, Vote in P2P)
  },
  economy: {
    coins: 150,
    ownedSkins: [...FREE_SKIN_IDS],
    equippedSkins: { ...DEFAULT_EQUIPPED_SKINS },
  },
  interruptedMatch: null,
  matchHistory: [],
};

function cloneDefaults() {
  return {
    schemaVersion: CONFIG.STORAGE_SCHEMA_VERSION,
    preferences: {
      ...DEFAULT_STATE.preferences,
      enabledMinigames: [...CONFIG.ACTIVE_MINIGAMES],
    },
    economy: {
      coins: DEFAULT_STATE.economy.coins,
      ownedSkins: [...FREE_SKIN_IDS],
      equippedSkins: { ...DEFAULT_EQUIPPED_SKINS },
    },
    interruptedMatch: null,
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
      const prefs = {
        ...DEFAULT_STATE.preferences,
        ...(parsed.preferences && typeof parsed.preferences === 'object' ? parsed.preferences : {}),
      };
      if (!Array.isArray(prefs.enabledMinigames) || prefs.enabledMinigames.length === 0) {
        prefs.enabledMinigames = [...CONFIG.ACTIVE_MINIGAMES];
      }
      if (prefs.selectionMode === 'vote' || prefs.selectionMode === 'choose') {
        prefs.selectionMode = 'manual';
      }
      if (!['classic', 'party'].includes(prefs.gameMode)) {
        prefs.gameMode = 'party';
      }
      if (!['easy', 'medium', 'hard'].includes(prefs.botDifficulty)) {
        prefs.botDifficulty = 'medium';
      }
      if (!['linear', 'exponential'].includes(prefs.gamepadCurveType)) {
        prefs.gamepadCurveType = 'exponential';
      }
      if (typeof prefs.aimAssistEnabled !== 'boolean') {
        prefs.aimAssistEnabled = true;
      }
      const ecoRaw = parsed.economy && typeof parsed.economy === 'object' ? parsed.economy : {};
      const owned = Array.isArray(ecoRaw.ownedSkins)
        ? Array.from(new Set([...FREE_SKIN_IDS, ...ecoRaw.ownedSkins.filter((s) => typeof s === 'string')]))
        : [...FREE_SKIN_IDS];

      const interrupted =
        parsed.interruptedMatch &&
        typeof parsed.interruptedMatch === 'object' &&
        typeof parsed.interruptedMatch.fen === 'string'
          ? parsed.interruptedMatch
          : null;

      return {
        schemaVersion: CONFIG.STORAGE_SCHEMA_VERSION,
        preferences: prefs,
        economy: {
          coins: typeof ecoRaw.coins === 'number' && Number.isFinite(ecoRaw.coins) ? Math.max(0, Math.floor(ecoRaw.coins)) : 150,
          ownedSkins: owned,
          equippedSkins: sanitizeEquippedSkins(ecoRaw.equippedSkins),
        },
        interruptedMatch: interrupted,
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
    return {
      ...this.cache.preferences,
      enabledMinigames: [...(this.cache.preferences.enabledMinigames || DEFAULT_STATE.preferences.enabledMinigames)],
    };
  }

  resetPreferences() {
    const keepNickname = this.cache.preferences?.nickname || DEFAULT_STATE.preferences.nickname;
    this.cache.preferences = {
      ...DEFAULT_STATE.preferences,
      nickname: keepNickname,
      enabledMinigames: [...CONFIG.ACTIVE_MINIGAMES],
    };
    this._save();
    return this.getPreferences();
  }

  updatePreferences(partial) {
    const next = this.getPreferences();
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
    if (typeof partial.gamepadSensitivity === 'number' && Number.isFinite(partial.gamepadSensitivity)) {
      next.gamepadSensitivity = Math.min(3.0, Math.max(0.3, partial.gamepadSensitivity));
    }
    if (['linear', 'exponential'].includes(partial.gamepadCurveType)) {
      next.gamepadCurveType = partial.gamepadCurveType;
    }
    if (typeof partial.gamepadCurveA === 'number' && Number.isFinite(partial.gamepadCurveA)) {
      next.gamepadCurveA = Math.min(1.0, Math.max(-1.0, partial.gamepadCurveA));
    }
    if (typeof partial.gamepadDeadzoneMin === 'number' && Number.isFinite(partial.gamepadDeadzoneMin)) {
      next.gamepadDeadzoneMin = Math.min(0.45, Math.max(0.02, partial.gamepadDeadzoneMin));
    }
    if (typeof partial.gamepadDeadzoneMax === 'number' && Number.isFinite(partial.gamepadDeadzoneMax)) {
      next.gamepadDeadzoneMax = Math.min(1.0, Math.max(0.55, partial.gamepadDeadzoneMax));
    }
    if (next.gamepadDeadzoneMin >= next.gamepadDeadzoneMax - 0.1) {
      next.gamepadDeadzoneMin = Math.max(0.02, next.gamepadDeadzoneMax - 0.12);
    }
    if (typeof partial.aimAssistEnabled === 'boolean') {
      next.aimAssistEnabled = partial.aimAssistEnabled;
    }
    if (typeof partial.soundEnabled === 'boolean') {
      next.soundEnabled = partial.soundEnabled;
    }
    if (typeof partial.volume === 'number' && Number.isFinite(partial.volume)) {
      next.volume = Math.min(1, Math.max(0, partial.volume));
    }
    if (['classic', 'party'].includes(partial.gameMode)) {
      next.gameMode = partial.gameMode;
    }
    if (['easy', 'medium', 'hard'].includes(partial.botDifficulty)) {
      next.botDifficulty = partial.botDifficulty;
    }
    if (typeof partial.forceRelay === 'boolean') {
      next.forceRelay = partial.forceRelay;
    }
    if (Array.isArray(partial.enabledMinigames) && partial.enabledMinigames.length > 0) {
      next.enabledMinigames = partial.enabledMinigames.filter((id) => CONFIG.ACTIVE_MINIGAMES.includes(id));
      if (next.enabledMinigames.length === 0) next.enabledMinigames = ['fps_hitscan'];
    }
    if (['random', 'manual'].includes(partial.selectionMode)) {
      next.selectionMode = partial.selectionMode;
    }
    this.cache.preferences = next;
    this._save();
    return this.getPreferences();
  }

  // ---- Interrupted Match Recovery (after P2P disconnect) ----
  saveInterruptedMatch(snapshot) {
    if (!snapshot || typeof snapshot.fen !== 'string') return;
    const cleanMoves = Array.isArray(snapshot.moveLog)
      ? snapshot.moveLog.slice(-160).map((m) => ({
          ply: Number(m.ply) || 0,
          notation: String(m.notation || ''),
          fen: String(m.fen || ''),
          lastMove: m.lastMove ? { from: m.lastMove.from, to: m.lastMove.to } : null,
          duel: Boolean(m.duel),
        }))
      : [];
    this.cache.interruptedMatch = {
      fen: snapshot.fen,
      lastMove: snapshot.lastMove ? { from: snapshot.lastMove.from, to: snapshot.lastMove.to } : null,
      movesCount: Number(snapshot.movesCount) || 0,
      opponentName: String(snapshot.opponentName || 'Oponente').slice(0, 18),
      matchRules: snapshot.matchRules || null,
      stats: {
        whiteDuelWins: Number(snapshot.stats?.whiteDuelWins) || 0,
        blackDuelWins: Number(snapshot.stats?.blackDuelWins) || 0,
        totalDuels: Number(snapshot.stats?.totalDuels) || 0,
      },
      moveLog: cleanMoves,
      savedAt: new Date().toISOString(),
    };
    this._save();
  }

  getInterruptedMatch() {
    return this.cache.interruptedMatch ? { ...this.cache.interruptedMatch } : null;
  }

  clearInterruptedMatch() {
    this.cache.interruptedMatch = null;
    this._save();
  }

  // ---- Economy & Per-Piece Skins ----
  getEconomy() {
    return {
      coins: this.cache.economy.coins,
      ownedSkins: [...this.cache.economy.ownedSkins],
      equippedSkins: { ...this.cache.economy.equippedSkins },
    };
  }

  addCoins(amount) {
    const delta = Math.max(0, Math.floor(Number(amount) || 0));
    if (delta <= 0) return this.cache.economy.coins;
    this.cache.economy.coins += delta;
    this._save();
    return this.cache.economy.coins;
  }

  buySkin(skinId) {
    const skin = getSkinById(skinId);
    if (!skin) return { ok: false, reason: 'INVALID_SKIN' };
    if (this.cache.economy.ownedSkins.includes(skin.id)) {
      return { ok: true, alreadyOwned: true, economy: this.getEconomy() };
    }
    if (this.cache.economy.coins < skin.price) {
      return { ok: false, reason: 'INSUFFICIENT_COINS' };
    }
    this.cache.economy.coins -= skin.price;
    this.cache.economy.ownedSkins.push(skin.id);
    this._save();
    return { ok: true, economy: this.getEconomy() };
  }

  equipSkin(pieceType, skinId) {
    if (!['p', 'n', 'b', 'r', 'q', 'k'].includes(pieceType)) return { ok: false };
    if (!this.cache.economy.ownedSkins.includes(skinId)) return { ok: false, reason: 'NOT_OWNED' };
    this.cache.economy.equippedSkins[pieceType] = skinId;
    this._save();
    return { ok: true, economy: this.getEconomy() };
  }

  equipSkinAll(skinId) {
    if (!this.cache.economy.ownedSkins.includes(skinId)) return { ok: false, reason: 'NOT_OWNED' };
    for (const pt of ['p', 'n', 'b', 'r', 'q', 'k']) {
      this.cache.economy.equippedSkins[pt] = skinId;
    }
    this._save();
    return { ok: true, economy: this.getEconomy() };
  }

  // ---- Match History (including full moveLog for replay!) ----
  getMatchHistory() {
    return this.cache.matchHistory.slice();
  }

  saveMatchResult(summary) {
    if (!summary || !summary.id) return;
    if (this.cache.matchHistory.some((m) => m.id === summary.id)) return;

    const cleanMoves = Array.isArray(summary.moves)
      ? summary.moves.slice(0, 220).map((m) => ({
          ply: Number(m.ply) || 0,
          notation: String(m.notation || ''),
          fen: String(m.fen || ''),
          lastMove: m.lastMove ? { from: m.lastMove.from, to: m.lastMove.to } : null,
          duel: Boolean(m.duel),
        }))
      : [];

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
      moves: cleanMoves,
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
