/**
 * Solo Bot AI for Chess, FPS Arena (with per-piece weapons), and Drag Race.
 * Supports 3 difficulty levels: 'easy' | 'medium' | 'hard'.
 */

import * as THREE from 'three';
import { clamp, resolveCircleAABB } from '../arena/minigames/baseMinigame.js';
import { getWeaponForPiece } from '../arena/weapons.js';

const PIECE_VALUES = { p: 1, n: 3, b: 3.2, r: 5, q: 9, k: 100 };
const CENTER_SQUARES = new Set(['d4', 'd5', 'e4', 'e5', 'c4', 'c5', 'f4', 'f5']);

export const BOT_DIFFICULTIES = Object.freeze({
  easy: {
    label: 'Fácil',
    chessNoise: 4.5,
    fpsAccuracy: 0.34,
    fpsReactionMult: 1.55,
    fpsSpeedMult: 0.78,
    dragSpeedMult: 0.84,
  },
  medium: {
    label: 'Médio',
    chessNoise: 1.6,
    fpsAccuracy: 0.54,
    fpsReactionMult: 1.2,
    fpsSpeedMult: 0.92,
    dragSpeedMult: 0.96,
  },
  hard: {
    label: 'Difícil',
    chessNoise: 0.4,
    fpsAccuracy: 0.74,
    fpsReactionMult: 0.95,
    fpsSpeedMult: 1.04,
    dragSpeedMult: 1.06,
  },
});

/**
 * Picks a legal Black move using tactical heuristics (checkmate, MVV-LVA captures,
 * center control, checks, and controlled difficulty randomness).
 */
export function chooseBotChessMove(chessController, difficulty = 'medium') {
  const cfg = BOT_DIFFICULTIES[difficulty] || BOT_DIFFICULTIES.medium;
  const moves = chessController.chess.moves({ verbose: true });
  if (!moves || moves.length === 0) return null;

  let bestMove = moves[0];
  let bestScore = -Infinity;

  for (const m of moves) {
    let score = 0;

    // Captures (MVV-LVA: reward taking high-value pieces with lower-value ones)
    if (m.captured) {
      const victimVal = PIECE_VALUES[m.captured] || 1;
      const attackerVal = PIECE_VALUES[m.piece] || 1;
      score += victimVal * 4.5 - attackerVal * 0.4 + 2.5;
    }

    // Promotions
    if (m.promotion) {
      score += 8.0;
    }

    // Checks / Checkmate notation in SAN
    if (m.san && m.san.includes('#')) {
      score += 100;
    } else if (m.san && m.san.includes('+')) {
      score += 2.2;
    }

    // Center control & forward development
    if (CENTER_SQUARES.has(m.to)) {
      score += 0.9;
    }
    if (m.piece === 'n' || m.piece === 'b') {
      const rank = Number(m.to[1]);
      if (rank <= 6 && rank >= 4) score += 0.5;
    }

    // Small noise according to difficulty
    score += (Math.random() - 0.5) * cfg.chessNoise;

    if (score > bestScore) {
      bestScore = score;
      bestMove = m;
    }
  }

  return {
    from: bestMove.from,
    to: bestMove.to,
    promotion: bestMove.promotion ? 'q' : undefined,
  };
}

/**
 * AI opponent controller for the 3D FPS Hitscan Arena.
 * Controls the Black avatar directly, respecting walls, pillars, weapon range & cooldown.
 */
export class FpsBotController {
  constructor(fpsGame, difficulty = 'medium') {
    this.game = fpsGame;
    this.cfg = BOT_DIFFICULTIES[difficulty] || BOT_DIFFICULTIES.medium;
    this.weapon = fpsGame.weapons.b || getWeaponForPiece('p');

    this.pos = new THREE.Vector3(0, 1.65, -18.5);
    this.yaw = Math.PI;
    this.strafeDir = Math.random() < 0.5 ? -1 : 1;
    this.strafeTimer = 1.4;
    this.fireTimer = 0.7;
    this.raycaster = new THREE.Raycaster();
  }

  update(dt, locked) {
    if (this.game.finished) return this.getState();

    const playerPos = this.game.pos;
    const toPlayer = new THREE.Vector3(
      playerPos.x - this.pos.x,
      playerPos.y - this.pos.y,
      playerPos.z - this.pos.z
    );
    const horizDist = Math.hypot(toPlayer.x, toPlayer.z);

    // Smoothly turn toward player
    const desiredYaw = Math.atan2(-toPlayer.x, -toPlayer.z);
    let diff = ((desiredYaw - this.yaw + Math.PI) % (Math.PI * 2)) - Math.PI;
    if (diff < -Math.PI) diff += Math.PI * 2;
    this.yaw += diff * Math.min(1, dt * 7);

    if (locked) return this.getState();

    // Strafe direction switching
    this.strafeTimer -= dt;
    if (this.strafeTimer <= 0) {
      this.strafeDir *= -1;
      this.strafeTimer = 1.0 + Math.random() * 1.4;
    }

    // Desired engagement distance depends on weapon archetype
    const idealDist = this.weapon.melee
      ? 2.2
      : this.weapon.sound === 'shotgun'
        ? 8.5
        : this.weapon.sound === 'sniper'
          ? 20.0
          : 13.5;

    let forwardMove = 0;
    if (horizDist > idealDist + 2.5) forwardMove = 1;
    else if (horizDist < idealDist - 2.5 && !this.weapon.melee) forwardMove = -0.7;

    const speed = 8.4 * (this.weapon.moveMult || 1.0) * this.cfg.fpsSpeedMult;
    const fwdX = -Math.sin(this.yaw);
    const fwdZ = -Math.cos(this.yaw);
    const rightX = Math.cos(this.yaw);
    const rightZ = -Math.sin(this.yaw);

    const prevX = this.pos.x;
    const prevZ = this.pos.z;
    const prevGround = this.game._getGroundHeight(prevX, prevZ);

    this.pos.x += (fwdX * forwardMove + rightX * this.strafeDir * 0.75) * speed * dt;
    this.pos.z += (fwdZ * forwardMove + rightZ * this.strafeDir * 0.75) * speed * dt;

    // Respect steep platform faces
    const nextGround = this.game._getGroundHeight(this.pos.x, this.pos.z);
    if (nextGround - prevGround > 0.55) {
      this.pos.x = prevX;
      this.pos.z = prevZ;
      this.strafeDir *= -1;
    }

    // Bounds & cover collision
    this.pos.x = clamp(this.pos.x, -22.6, 22.6);
    this.pos.z = clamp(this.pos.z, -22.6, 22.6);
    for (const box of this.game.coverBoxes) {
      resolveCircleAABB(this.pos, 0.55, box);
    }

    const groundY = this.game._getGroundHeight(this.pos.x, this.pos.z);
    this.pos.y = groundY + 1.65;

    // Attack logic
    this.fireTimer -= dt;
    if (this.fireTimer <= 0 && horizDist <= (this.weapon.range || 55)) {
      const baseCdSec = (this.weapon.cooldownMs / 1000) * this.cfg.fpsReactionMult;
      this.fireTimer = baseCdSec * (0.85 + Math.random() * 0.45);
      this._tryBotFire(playerPos, horizDist);
    }

    return this.getState();
  }

  _tryBotFire(playerPos, horizDist) {
    const dir = playerPos.clone().sub(this.pos).normalize();
    this.raycaster.set(this.pos, dir);
    this.raycaster.far = Math.max(1, horizDist - 0.4);

    // Check if cover blocks line of sight
    const wallHits = this.raycaster.intersectObjects(this.game.coverMeshes, false);
    if (wallHits.length > 0) return;

    // Distance-adjusted hit probability
    const distFactor = this.weapon.melee ? 1.0 : clamp(1.15 - horizDist / 48, 0.45, 1.05);
    const hitRoll = Math.random();
    const hitTarget = hitRoll < this.cfg.fpsAccuracy * distFactor;
    const headshot = hitTarget && !this.weapon.melee && Math.random() < 0.16;

    const muzzle = this.pos.clone().add(new THREE.Vector3(0, -0.1, 0)).addScaledVector(dir, 0.6);
    const endPoint = hitTarget
      ? playerPos.clone().add(new THREE.Vector3(0, -0.15, 0))
      : playerPos.clone().add(new THREE.Vector3((Math.random() - 0.5) * 3.2, (Math.random() - 0.5) * 1.4, (Math.random() - 0.5) * 3.2));

    let dmg = 0;
    if (hitTarget) {
      if (this.weapon.pellets > 1) {
        const landedPellets = Math.max(1, Math.round(this.weapon.pellets * clamp(1.1 - horizDist / 26, 0.25, 0.85)));
        dmg = landedPellets * this.weapon.damage;
      } else {
        dmg = headshot ? this.weapon.headshotDamage : this.weapon.damage;
      }
    }

    this.game.onNetworkEvent({
      type: 'SHOT',
      shooterColor: 'b',
      sound: this.weapon.sound,
      ox: muzzle.x,
      oy: muzzle.y,
      oz: muzzle.z,
      dx: endPoint.x,
      dy: endPoint.y,
      dz: endPoint.z,
      hitTarget,
      headshot,
      damage: dmg,
    });
  }

  getState() {
    return {
      t: performance.now(),
      x: this.pos.x,
      y: this.pos.y,
      z: this.pos.z,
      ry: this.yaw,
      rx: 0,
      hp: this.game.hp.b,
    };
  }
}

/**
 * AI opponent controller for the 250m Drag Race.
 */
export class DragBotController {
  constructor(dragGame, difficulty = 'medium') {
    this.game = dragGame;
    this.cfg = BOT_DIFFICULTIES[difficulty] || BOT_DIFFICULTIES.medium;
    this.distance = 0;
    this.lateral = 0;
    this.speed = 0;
    this.gear = 1;
    this.nitroUsed = false;
    this.nitroTimer = 0;
    this.nitroTriggerDist = 85 + Math.random() * 55;
    this.startedAt = 0;
    this.finished = false;
    this.targetLateral = 0;
    this.steerTimer = 0.8;
  }

  update(dt, locked) {
    if (locked || this.game.finished) return this.getState();

    if (this.startedAt === 0) this.startedAt = performance.now();

    if (!this.finished) {
      // Gentle lane weaving
      this.steerTimer -= dt;
      if (this.steerTimer <= 0) {
        this.targetLateral = (Math.random() - 0.5) * 2.6;
        this.steerTimer = 1.0 + Math.random() * 1.2;
      }
      this.lateral += (this.targetLateral - this.lateral) * Math.min(1, dt * 3);

      // Nitro activation
      if (!this.nitroUsed && this.distance >= this.nitroTriggerDist) {
        this.nitroUsed = true;
        this.nitroTimer = 2.0;
      }

      const nitroActive = this.nitroTimer > 0;
      if (nitroActive) this.nitroTimer = Math.max(0, this.nitroTimer - dt);

      // Smooth simulated 5-gear acceleration curve scaled by difficulty
      const maxSpd = (nitroActive ? 54 : 43) * this.cfg.dragSpeedMult;
      const accel = (nitroActive ? 14.5 : 8.6) * this.cfg.dragSpeedMult;
      this.speed = Math.min(maxSpd, this.speed + accel * dt);
      this.gear = Math.min(5, 1 + Math.floor(this.speed / 10));
      this.distance += this.speed * dt;

      if (this.distance >= 250) {
        this.finished = true;
        const elapsedMs = Math.round(performance.now() - this.startedAt);
        this.game.onNetworkEvent({
          type: 'FINISH_CROSSED',
          color: 'b',
          elapsedMs,
        });
      }
    }

    return this.getState();
  }

  getState() {
    return {
      t: performance.now(),
      z: this.distance,
      x: this.lateral,
      v: this.speed,
      gear: this.gear,
      nitro: this.nitroTimer > 0,
    };
  }
}
