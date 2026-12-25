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
    fpsAccuracy: 0.16,
    fpsReactionMult: 2.4,
    fpsSpeedMult: 0.72,
    dragSpeedMult: 0.84,
  },
  medium: {
    label: 'Médio',
    chessNoise: 1.6,
    fpsAccuracy: 0.27,
    fpsReactionMult: 1.85,
    fpsSpeedMult: 0.84,
    dragSpeedMult: 0.95,
  },
  hard: {
    label: 'Difícil',
    chessNoise: 0.4,
    fpsAccuracy: 0.42,
    fpsReactionMult: 1.35,
    fpsSpeedMult: 0.96,
    dragSpeedMult: 1.05,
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

    this.pos = new THREE.Vector3(0, 1.65, -27.5);
    this.yaw = Math.PI;
    this.strafeDir = Math.random() < 0.5 ? -1 : 1;
    this.strafeTimer = 1.6;
    this.fireTimer = 1.25; // Initial hesitation so player can react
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

    // Smoothly turn toward player (slightly slower turn speed for natural feel)
    const desiredYaw = Math.atan2(-toPlayer.x, -toPlayer.z);
    let diff = ((desiredYaw - this.yaw + Math.PI) % (Math.PI * 2)) - Math.PI;
    if (diff < -Math.PI) diff += Math.PI * 2;
    this.yaw += diff * Math.min(1, dt * 4.5);

    if (locked) return this.getState();

    // Strafe direction switching
    this.strafeTimer -= dt;
    if (this.strafeTimer <= 0) {
      this.strafeDir *= -1;
      this.strafeTimer = 1.2 + Math.random() * 1.6;
    }

    // Desired engagement distance depends on weapon archetype
    const idealDist = this.weapon.melee
      ? 2.4
      : this.weapon.sound === 'shotgun'
        ? 9.5
        : this.weapon.sound === 'sniper'
          ? 24.0
          : 15.5;

    let forwardMove = 0;
    if (horizDist > idealDist + 3.0) forwardMove = 1;
    else if (horizDist < idealDist - 3.0 && !this.weapon.melee) forwardMove = -0.6;

    const speed = 8.4 * (this.weapon.moveMult || 1.0) * this.cfg.fpsSpeedMult;
    const fwdX = -Math.sin(this.yaw);
    const fwdZ = -Math.cos(this.yaw);
    const rightX = Math.cos(this.yaw);
    const rightZ = -Math.sin(this.yaw);

    const prevX = this.pos.x;
    const prevZ = this.pos.z;
    const prevGround = this.game._getGroundHeight(prevX, prevZ);

    this.pos.x += (fwdX * forwardMove + rightX * this.strafeDir * 0.7) * speed * dt;
    this.pos.z += (fwdZ * forwardMove + rightZ * this.strafeDir * 0.7) * speed * dt;

    // Respect steep platform faces
    const nextGround = this.game._getGroundHeight(this.pos.x, this.pos.z);
    if (nextGround - prevGround > 0.55) {
      this.pos.x = prevX;
      this.pos.z = prevZ;
      this.strafeDir *= -1;
    }

    // Bounds & cover collision (72x72m arena)
    this.pos.x = clamp(this.pos.x, -34.2, 34.2);
    this.pos.z = clamp(this.pos.z, -34.2, 34.2);
    for (const box of this.game.coverBoxes) {
      resolveCircleAABB(this.pos, 0.55, box);
    }

    const groundY = this.game._getGroundHeight(this.pos.x, this.pos.z);
    this.pos.y = groundY + 1.65;

    // Attack logic (forgiving cooldown & reaction delay)
    this.fireTimer -= dt;
    if (this.fireTimer <= 0 && horizDist <= (this.weapon.range || 65)) {
      const baseCdSec = (this.weapon.cooldownMs / 1000) * this.cfg.fpsReactionMult;
      this.fireTimer = baseCdSec * (0.95 + Math.random() * 0.65);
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

    // Strong distance falloff + extra inaccuracy for SMG at long range
    const smgPenalty = this.weapon.sound === 'smg' && horizDist > 16 ? 0.55 : 1.0;
    const distFactor = this.weapon.melee ? 0.85 : clamp(0.95 - horizDist / 38, 0.2, 0.88);
    const hitRoll = Math.random();
    const hitTarget = hitRoll < this.cfg.fpsAccuracy * distFactor * smgPenalty;
    const headshot = hitTarget && !this.weapon.melee && Math.random() < 0.06;

    const muzzle = this.pos.clone().add(new THREE.Vector3(0, -0.1, 0)).addScaledVector(dir, 0.6);
    const endPoint = hitTarget
      ? playerPos.clone().add(new THREE.Vector3(0, -0.15, 0))
      : playerPos.clone().add(new THREE.Vector3((Math.random() - 0.5) * 4.8, (Math.random() - 0.5) * 1.8, (Math.random() - 0.5) * 4.8));

    let dmg = 0;
    if (hitTarget) {
      if (this.weapon.pellets > 1) {
        const landedPellets = Math.max(1, Math.round(this.weapon.pellets * clamp(0.95 - horizDist / 28, 0.2, 0.65)));
        dmg = landedPellets * this.weapon.damage;
      } else {
        const raw = headshot ? this.weapon.headshotDamage : this.weapon.damage;
        const fStart = this.weapon.falloffStart || 30;
        const fMin = this.weapon.falloffMinMult || 0.75;
        const falloff = horizDist > fStart ? clamp(1 - ((horizDist - fStart) / 32) * (1 - fMin), fMin, 1.0) : 1.0;
        dmg = Math.max(1, Math.round(raw * falloff));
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
      if (!this.nitroUsed && this.distance >= this.nitroTriggerDist * 1.9) {
        this.nitroUsed = true;
        this.nitroTimer = 2.5;
      }

      const nitroActive = this.nitroTimer > 0;
      if (nitroActive) this.nitroTimer = Math.max(0, this.nitroTimer - dt);

      // Smooth simulated 5-gear acceleration curve scaled by difficulty for 500m strip
      const maxSpd = (nitroActive ? 74 : 58) * this.cfg.dragSpeedMult;
      const accel = (nitroActive ? 19.5 : 11.8) * this.cfg.dragSpeedMult;
      this.speed = Math.min(maxSpd, this.speed + accel * dt);
      this.gear = Math.min(5, 1 + Math.floor(this.speed / 13));
      this.distance += this.speed * dt;

      if (this.distance >= 500) {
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

/**
 * AI opponent controller for the 3D Archery minigame.
 */
export class ArcheryBotController {
  constructor(archeryGame, difficulty = 'medium') {
    this.game = archeryGame;
    this.cfg = BOT_DIFFICULTIES[difficulty] || BOT_DIFFICULTIES.medium;
    this.pos = new THREE.Vector3(0, 1.65, -21.0);
    this.yaw = Math.PI;
    this.strafeDir = 1;
    this.strafeTimer = 1.6;
    this.fireTimer = 1.6;
  }

  update(dt, locked) {
    if (this.game.finished) return this.getState();
    const p = this.game.pos;
    const dx = p.x - this.pos.x;
    const dz = p.z - this.pos.z;
    const dist = Math.hypot(dx, dz);

    const desiredYaw = Math.atan2(-dx, -dz);
    let diff = ((desiredYaw - this.yaw + Math.PI) % (Math.PI * 2)) - Math.PI;
    if (diff < -Math.PI) diff += Math.PI * 2;
    this.yaw += diff * Math.min(1, dt * 4.5);

    if (locked) return this.getState();

    this.strafeTimer -= dt;
    if (this.strafeTimer <= 0) {
      this.strafeDir *= -1;
      this.strafeTimer = 1.4 + Math.random() * 1.4;
    }

    const speed = 6.5 * this.cfg.fpsSpeedMult;
    const rightX = Math.cos(this.yaw);
    const rightZ = -Math.sin(this.yaw);
    this.pos.x = clamp(this.pos.x + rightX * this.strafeDir * speed * dt, -26, 26);
    this.pos.z = clamp(this.pos.z + rightZ * this.strafeDir * speed * dt, -26, 26);
    for (const box of this.game.coverBoxes) {
      resolveCircleAABB(this.pos, 0.55, box);
    }

    this.fireTimer -= dt;
    if (this.fireTimer <= 0) {
      this.fireTimer = 1.6 * this.cfg.fpsReactionMult + Math.random() * 0.8;
      // Fire a parabolic arrow with intentional inaccuracy
      const speedArrow = 42;
      const flightT = clamp(dist / speedArrow, 0.15, 1.5);
      const missSpread = (1.1 - this.cfg.fpsAccuracy) * 4.5;
      const tx = p.x + (Math.random() - 0.5) * missSpread;
      const tz = p.z + (Math.random() - 0.5) * missSpread;
      const vx = (tx - this.pos.x) / flightT;
      const vz = (tz - this.pos.z) / flightT;
      const vy = (p.y - this.pos.y + 0.5 * 14.0 * flightT * flightT) / flightT;

      this.game.onNetworkEvent({
        type: 'ARROW_FIRED',
        shooterColor: 'b',
        ox: this.pos.x,
        oy: this.pos.y,
        oz: this.pos.z,
        vx,
        vy,
        vz,
        tension: 0.72,
      });
    }

    return this.getState();
  }

  getState() {
    return {
      t: performance.now(),
      x: this.pos.x,
      z: this.pos.z,
      ry: this.yaw,
      hp: this.game.hp.b,
    };
  }
}

/**
 * AI opponent controller for the 3D Kart Race (supports all 3 procedural circuits).
 */
export class KartBotController {
  constructor(kartGame, difficulty = 'medium') {
    this.game = kartGame;
    this.cfg = BOT_DIFFICULTIES[difficulty] || BOT_DIFFICULTIES.medium;
    this.angle = 0;
    this.startedAt = 0;
    this.finished = false;
    this.boostTimer = 0;
    this.boostCd = 2.5;
    this.spinTimer = 0;
  }

  update(dt, locked) {
    if (locked || this.game.finished) return this.getState();
    if (this.startedAt === 0) this.startedAt = performance.now();

    if (!this.finished) {
      if (this.spinTimer > 0) this.spinTimer = Math.max(0, this.spinTimer - dt);

      // Check if bot gets hit by a player's banana or red shell
      const curPos = this._evalPos(this.angle);
      for (let i = this.game.bananas.length - 1; i >= 0; i--) {
        const b = this.game.bananas[i];
        if (Math.hypot(curPos.x - b.x, curPos.z - b.z) < 2.2) {
          this.game._removeHazardMesh(b.mesh);
          this.game.bananas.splice(i, 1);
          this.spinTimer = 1.2;
        }
      }
      for (let i = this.game.shells.length - 1; i >= 0; i--) {
        const s = this.game.shells[i];
        if (s.ownerColor === 'w' && Math.hypot(curPos.x - s.x, curPos.z - s.z) < 2.4) {
          this.game._removeHazardMesh(s.mesh);
          this.game.shells.splice(i, 1);
          this.spinTimer = 1.3;
        }
      }

      this.boostCd -= dt;
      if (this.boostCd <= 0 && this.spinTimer <= 0) {
        this.boostTimer = 1.4;
        this.boostCd = 5.0;
      }
      const boosting = this.boostTimer > 0;
      if (boosting) this.boostTimer = Math.max(0, this.boostTimer - dt);

      const angularSpeed = (this.spinTimer > 0 ? 0.16 : boosting ? 0.72 : 0.52) * this.cfg.dragSpeedMult;
      this.angle += angularSpeed * dt;
      if (this.angle >= Math.PI * 2 * 2) {
        this.finished = true;
        this.game.onNetworkEvent({
          type: 'FINISH_CROSSED',
          color: 'b',
          elapsedMs: Math.round(performance.now() - this.startedAt),
        });
      }
    }

    return this.getState();
  }

  _evalPos(a) {
    const samples = this.game.samples;
    if (!samples || samples.length === 0) return { x: 37, z: 0, tx: 0, tz: -1 };
    const norm = (((a / (Math.PI * 2)) % 1) + 1) % 1;
    const f = norm * samples.length;
    const i0 = Math.floor(f) % samples.length;
    const i1 = (i0 + 1) % samples.length;
    const t = f - Math.floor(f);
    const s0 = samples[i0];
    const s1 = samples[i1];
    return {
      x: s0.x + (s1.x - s0.x) * t + s0.nx * 1.8,
      z: s0.z + (s1.z - s0.z) * t + s0.nz * 1.8,
      tx: s0.tx,
      tz: s0.tz,
    };
  }

  getState() {
    const p = this._evalPos(this.angle);
    const ry = Math.atan2(-p.tx, -p.tz);
    const progress = clamp((this.angle / (Math.PI * 2 * 2)) * 100, 0, 100);
    return {
      t: performance.now(),
      x: p.x,
      z: p.z,
      ry,
      progress,
      boost: this.boostTimer > 0,
    };
  }
}
