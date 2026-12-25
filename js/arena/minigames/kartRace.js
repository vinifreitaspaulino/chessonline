/**
 * Minigame #4: Corrida Kart — Mario Kart Edition
 * 3 procedural circuits selected by seed (Oval, Trevo S-Curves, Circuito Feijão),
 * 2 laps, soft elastic track containment, and collectible '?' Item Boxes with 4 power-ups:
 * Mushroom (Turbo), Banana (Hazard), Red Shell (Homing Attack), Star (Invincible Super Boost).
 */

import * as THREE from 'three';
import { BaseMinigame, clamp, lerp, lerpAngle } from './baseMinigame.js';
import { createArenaMaterials, createDragCar, createSeededRng } from '../whiteTheme.js';

const TRACK_HALF_W = 6.6;
const TOTAL_LAPS = 2;
const SAMPLE_COUNT = 96;

export const KART_TRACKS = [
  { id: 'oval', name: 'CIRCUITO OVAL' },
  { id: 'clover', name: 'CIRCUITO TREVO' },
  { id: 'kidney', name: 'CIRCUITO FEIJÃO' },
];

const POWERUPS = ['mushroom', 'banana', 'shell', 'star'];

/**
 * Evaluates (x, z) on the centerline of any of the 3 closed tracks for angle in [0, 2*PI).
 */
export function evaluateKartTrack(trackId, angle) {
  if (trackId === 'clover') {
    const r = 34 + 9 * Math.cos(2 * angle) + 4 * Math.sin(3 * angle);
    return { x: Math.cos(angle) * r, z: -Math.sin(angle) * (r * 0.82) };
  }
  if (trackId === 'kidney') {
    const rx = 38 + 8 * Math.cos(angle);
    const rz = 26 + 7 * Math.sin(2 * angle);
    return { x: Math.cos(angle) * rx, z: -Math.sin(angle) * rz };
  }
  // Default: classic stadium oval
  return { x: Math.cos(angle) * 37, z: -Math.sin(angle) * 24 };
}

export function pickKartTrackId(seed) {
  const idx = Math.abs(Number(seed) || 0) % KART_TRACKS.length;
  return KART_TRACKS[idx].id;
}

export class KartRaceMinigame extends BaseMinigame {
  constructor(context) {
    super(context);
    this.localColor = context.localColor;
    this.remoteColor = context.localColor === 'w' ? 'b' : 'w';
    this.trackId = pickKartTrackId(context.seed);
    this.trackMeta = KART_TRACKS.find((t) => t.id === this.trackId) || KART_TRACKS[0];

    // Pre-sample centerline points & tangents
    this.samples = [];
    for (let i = 0; i < SAMPLE_COUNT; i++) {
      const a = (i / SAMPLE_COUNT) * Math.PI * 2;
      const p = evaluateKartTrack(this.trackId, a);
      const pNext = evaluateKartTrack(this.trackId, ((i + 1) / SAMPLE_COUNT) * Math.PI * 2);
      const dx = pNext.x - p.x;
      const dz = pNext.z - p.z;
      const len = Math.hypot(dx, dz) || 1;
      const tx = dx / len;
      const tz = dz / len;
      // Normal pointing outward
      const nx = -tz;
      const nz = tx;
      this.samples.push({ a, x: p.x, z: p.z, tx, tz, nx, nz, len });
    }

    const s0 = this.samples[0];
    const startOffset = this.localColor === 'w' ? -2.2 : 2.2;
    this.x = s0.x + s0.nx * startOffset;
    this.z = s0.z + s0.nz * startOffset;
    this.heading = Math.atan2(-s0.tx, -s0.tz);
    this.speed = 0;

    // Power-ups & status effects
    this.heldItem = null; // null | 'mushroom' | 'banana' | 'shell' | 'star'
    this.boostTimer = 0;
    this.boostCooldown = 0;
    this.starTimer = 0;
    this.spinTimer = 0;

    this.lap = 0;
    this.nextCheckpoint = 1;
    this.progress = 0;
    this.raceStartedAt = 0;
    this.localFinished = false;

    const oppOffset = this.remoteColor === 'w' ? -2.2 : 2.2;
    this.remote = {
      x: s0.x + s0.nx * oppOffset,
      z: s0.z + s0.nz * oppOffset,
      ry: this.heading,
      progress: 0,
      boost: false,
      star: false,
    };

    this.itemBoxes = []; // { x, z, mesh, respawnTimer }
    this.bananas = []; // { x, z, mesh, ownerColor, age }
    this.shells = []; // { x, z, vx, vz, mesh, ownerColor, age }
    this.finishRecords = {};
    this.rng = createSeededRng((context.seed || 1) + 77);
  }

  init() {
    const { scene, camera, hud } = this.ctx;
    this.mats = createArenaMaterials();

    // Ground plane
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(220, 220), this.mats.wall);
    ground.rotation.x = -Math.PI / 2;
    ground.position.y = -0.02;
    ground.receiveShadow = true;
    scene.add(ground);

    // Build track surface + red/dark alternating curbs from pre-sampled centerline
    for (let i = 0; i < SAMPLE_COUNT; i++) {
      const cur = this.samples[i];
      const next = this.samples[(i + 1) % SAMPLE_COUNT];
      const mx = (cur.x + next.x) / 2;
      const mz = (cur.z + next.z) / 2;
      const dx = next.x - cur.x;
      const dz = next.z - cur.z;
      const segLen = Math.hypot(dx, dz) + 0.55;
      const rotY = Math.atan2(dx, dz);

      const tile = new THREE.Mesh(new THREE.BoxGeometry(TRACK_HALF_W * 2, 0.08, segLen), this.mats.floor);
      tile.position.set(mx, 0, mz);
      tile.rotation.y = rotY;
      tile.receiveShadow = true;
      scene.add(tile);

      const curbMat = i % 2 === 0 ? this.mats.accentRed : this.mats.pillarEdge;
      for (const side of [-1, 1]) {
        const cx = mx + cur.nx * side * (TRACK_HALF_W + 0.35);
        const cz = mz + cur.nz * side * (TRACK_HALF_W + 0.35);
        const curb = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.45, segLen), curbMat);
        curb.position.set(cx, 0.22, cz);
        curb.rotation.y = rotY;
        scene.add(curb);
      }
    }

    // Start/Finish Gantry at sample 0
    const s0 = this.samples[0];
    const gantry = new THREE.Group();
    gantry.position.set(s0.x, 0, s0.z);
    gantry.rotation.y = Math.atan2(s0.tx, s0.tz);
    const pL = new THREE.Mesh(new THREE.BoxGeometry(0.6, 5.5, 0.6), this.mats.pillarEdge);
    pL.position.set(-TRACK_HALF_W - 0.5, 2.75, 0);
    const pR = new THREE.Mesh(new THREE.BoxGeometry(0.6, 5.5, 0.6), this.mats.pillarEdge);
    pR.position.set(TRACK_HALF_W + 0.5, 2.75, 0);
    const bar = new THREE.Mesh(new THREE.BoxGeometry(TRACK_HALF_W * 2 + 1.6, 1.0, 0.7), this.mats.accentRed);
    bar.position.set(0, 5.1, 0);
    gantry.add(pL, pR, bar);
    scene.add(gantry);

    // ---- 6 Mario Kart-Style Collectible '?' Item Boxes ----
    const boxMat = new THREE.MeshStandardMaterial({
      color: 0xfacc15,
      emissive: 0xb45309,
      roughness: 0.25,
      metalness: 0.35,
    });
    const boxIndices = [12, 28, 44, 60, 76, 88];
    for (let k = 0; k < boxIndices.length; k++) {
      const smp = this.samples[boxIndices[k] % SAMPLE_COUNT];
      const lateral = (k % 3 - 1) * 2.6;
      const bx = smp.x + smp.nx * lateral;
      const bz = smp.z + smp.nz * lateral;
      const mesh = new THREE.Mesh(new THREE.OctahedronGeometry(0.95, 0), boxMat);
      mesh.position.set(bx, 1.15, bz);
      mesh.castShadow = true;
      scene.add(mesh);
      this.itemBoxes.push({ x: bx, z: bz, mesh, respawnTimer: 0 });
    }

    // Karts
    this.localKart = createDragCar(this.localColor, this.mats);
    this.localKart.root.scale.set(0.85, 0.85, 0.85);
    this.localKart.root.position.set(this.x, 0, this.z);
    this.localKart.root.rotation.y = this.heading;
    scene.add(this.localKart.root);

    this.remoteKart = createDragCar(this.remoteColor, this.mats);
    this.remoteKart.root.scale.set(0.85, 0.85, 0.85);
    this.remoteKart.root.position.set(this.remote.x, 0, this.remote.z);
    this.remoteKart.root.rotation.y = this.remote.ry;
    scene.add(this.remoteKart.root);

    camera.fov = 75;
    camera.updateProjectionMatrix();
    camera.position.set(this.x + Math.sin(this.heading) * 8.5, 4.2, this.z + Math.cos(this.heading) * 8.5);
    camera.lookAt(this.x, 1.0, this.z);

    hud.setMode('kart_race');
    hud.setKartItemIcon(null);
    hud.showBanner(`${this.trackMeta.name} • PEGUE PODERES NA PISTA!`, 2200);
    this._syncHudBars();
  }

  _findNearestSample(x, z) {
    let bestIdx = 0;
    let bestDistSq = Infinity;
    for (let i = 0; i < SAMPLE_COUNT; i++) {
      const s = this.samples[i];
      const dx = x - s.x;
      const dz = z - s.z;
      const d2 = dx * dx + dz * dz;
      if (d2 < bestDistSq) {
        bestDistSq = d2;
        bestIdx = i;
      }
    }
    return { idx: bestIdx, sample: this.samples[bestIdx], dist: Math.sqrt(bestDistSq) };
  }

  update(dt, input, remoteState, { locked }) {
    const { camera, audio, hud } = this.ctx;

    // Animate item boxes & respawn timers
    const nowSec = performance.now() * 0.001;
    for (const ib of this.itemBoxes) {
      if (ib.respawnTimer > 0) {
        ib.respawnTimer = Math.max(0, ib.respawnTimer - dt);
        ib.mesh.visible = ib.respawnTimer <= 0;
      } else {
        ib.mesh.rotation.y += dt * 2.2;
        ib.mesh.position.y = 1.15 + Math.sin(nowSec * 3.5 + ib.x) * 0.18;
      }
    }

    // Remote kart interpolation
    if (remoteState && typeof remoteState.x === 'number') {
      this.remote.x = Number(remoteState.x) || 0;
      this.remote.z = Number(remoteState.z) || 0;
      this.remote.ry = Number(remoteState.ry) || 0;
      this.remote.progress = clamp(Number(remoteState.progress) || 0, 0, 100);
      this.remote.boost = Boolean(remoteState.boost);
    }
    if (this.remoteKart) {
      const a = Math.min(1, dt * 14);
      this.remoteKart.root.position.x = lerp(this.remoteKart.root.position.x, this.remote.x, a);
      this.remoteKart.root.position.z = lerp(this.remoteKart.root.position.z, this.remote.z, a);
      this.remoteKart.root.rotation.y = lerpAngle(this.remoteKart.root.rotation.y, this.remote.ry, a);
      this.remoteKart.flame.visible = this.remote.boost;
    }

    // Update flying red shells & bananas
    this._updateHazards(dt);

    if (locked) return;
    if (this.raceStartedAt === 0) this.raceStartedAt = performance.now();

    if (!this.localFinished && !this.finished) {
      this.boostCooldown = Math.max(0, this.boostCooldown - dt);
      if (this.boostTimer > 0) this.boostTimer = Math.max(0, this.boostTimer - dt);
      if (this.starTimer > 0) this.starTimer = Math.max(0, this.starTimer - dt);
      if (this.spinTimer > 0) this.spinTimer = Math.max(0, this.spinTimer - dt);

      // Primary or Secondary button uses held Mario Kart Power-Up (or mini-turbo if empty!)
      if (input.primaryJustPressed || input.secondaryJustPressed) {
        if (this.heldItem) {
          this._useHeldItem();
        } else if (this.boostCooldown <= 0 && this.spinTimer <= 0) {
          this.boostTimer = 1.3;
          this.boostCooldown = 4.2;
          audio.playNitro();
        }
      }

      const boosting = this.boostTimer > 0 || this.starTimer > 0;
      const maxSpeed = this.spinTimer > 0 ? 10 : this.starTimer > 0 ? 48 : boosting ? 44 : 31;
      const accel = this.spinTimer > 0 ? 8 : boosting ? 28 : 16;
      const throttle = input.moveZ > 0.3 ? -0.4 : 1.0;
      this.speed = clamp(this.speed + throttle * accel * dt, 0, maxSpeed);

      const turnRate = 2.25 * clamp(this.speed / 12, 0.45, 1.0);
      this.heading -= input.moveX * turnRate * dt;

      this.x += -Math.sin(this.heading) * this.speed * dt;
      this.z += -Math.cos(this.heading) * this.speed * dt;

      // Soft elastic track containment along the sampled curve
      const nearest = this._findNearestSample(this.x, this.z);
      const maxOffset = TRACK_HALF_W - 0.9;
      if (nearest.dist > maxOffset && nearest.dist > 0.01) {
        const ratio = maxOffset / nearest.dist;
        this.x = nearest.sample.x + (this.x - nearest.sample.x) * ratio;
        this.z = nearest.sample.z + (this.z - nearest.sample.z) * ratio;
        this.speed *= 0.88;
      }

      // Check Item Box pickup
      if (!this.heldItem) {
        for (const ib of this.itemBoxes) {
          if (ib.respawnTimer > 0) continue;
          if (Math.hypot(this.x - ib.x, this.z - ib.z) < 2.6) {
            ib.respawnTimer = 4.5;
            ib.mesh.visible = false;
            this.heldItem = POWERUPS[Math.floor(this.rng() * POWERUPS.length)];
            audio.playPowerup();
            hud.setKartItemIcon(this.heldItem);
            const names = {
              mushroom: '🍄 COGUMELO TURBO!',
              banana: '🍌 CASCA DE BANANA!',
              shell: '🐢 CASCO VERMELHO!',
              star: '⭐ ESTRELA INVENCÍVEL!',
            };
            hud.showBanner(names[this.heldItem] || 'PODER COLETADO!', 1400);
            break;
          }
        }
      }

      // Checkpoints & lap progress (4 quadrants along sample index)
      const quadrant = Math.floor((nearest.idx / SAMPLE_COUNT) * 4);
      if (quadrant === this.nextCheckpoint) {
        if (this.nextCheckpoint === 0) {
          this.lap += 1;
          audio.playShift(true);
          if (this.lap >= TOTAL_LAPS) {
            this.localFinished = true;
            this.progress = 100;
            const elapsedMs = Math.round(performance.now() - this.raceStartedAt);
            this.finishRecords[this.localColor] = elapsedMs;
            this.ctx.sendEvent({ type: 'FINISH_CROSSED', color: this.localColor, elapsedMs });
            if (this.ctx.role === 'host') this._hostCheckFinish();
          }
        }
        this.nextCheckpoint = (this.nextCheckpoint + 1) % 4;
      }

      if (!this.localFinished) {
        const lapFrac = nearest.idx / SAMPLE_COUNT;
        this.progress = clamp(((this.lap + lapFrac) / TOTAL_LAPS) * 100, 0, 99.5);
      }
    } else {
      this.speed = Math.max(0, this.speed - 20 * dt);
      this.x += -Math.sin(this.heading) * this.speed * dt;
      this.z += -Math.cos(this.heading) * this.speed * dt;
    }

    // Update local kart mesh (spin animation when hit by banana/shell!)
    this.localKart.root.position.set(this.x, 0, this.z);
    this.localKart.root.rotation.y = this.heading + (this.spinTimer > 0 ? this.spinTimer * 12 : 0);
    this.localKart.flame.visible = this.boostTimer > 0 || this.starTimer > 0;

    // Chase camera
    const camBackX = Math.sin(this.heading) * 8.5;
    const camBackZ = Math.cos(this.heading) * 8.5;
    camera.position.x = lerp(camera.position.x, this.x + camBackX, Math.min(1, dt * 8));
    camera.position.y = lerp(camera.position.y, 4.1, Math.min(1, dt * 8));
    camera.position.z = lerp(camera.position.z, this.z + camBackZ, Math.min(1, dt * 8));
    camera.lookAt(this.x - Math.sin(this.heading) * 12, 1.0, this.z - Math.cos(this.heading) * 12);

    this._syncHudBars();
  }

  _useHeldItem() {
    const item = this.heldItem;
    this.heldItem = null;
    this.ctx.hud.setKartItemIcon(null);

    if (item === 'mushroom') {
      this.boostTimer = 2.2;
      this.ctx.audio.playNitro();
    } else if (item === 'star') {
      this.starTimer = 3.5;
      this.spinTimer = 0;
      this.ctx.audio.playPowerup();
    } else if (item === 'banana') {
      // Drop behind kart
      const bx = this.x + Math.sin(this.heading) * 3.0;
      const bz = this.z + Math.cos(this.heading) * 3.0;
      this._spawnBanana(bx, bz, this.localColor);
      this.ctx.sendEvent({ type: 'KART_BANANA', x: Number(bx.toFixed(2)), z: Number(bz.toFixed(2)), color: this.localColor });
      this.ctx.audio.playMove();
    } else if (item === 'shell') {
      // Fire red shell forward
      const fx = -Math.sin(this.heading);
      const fz = -Math.cos(this.heading);
      const sx = this.x + fx * 2.5;
      const sz = this.z + fz * 2.5;
      this._spawnShell(sx, sz, fx * 54, fz * 54, this.localColor);
      this.ctx.sendEvent({
        type: 'KART_SHELL',
        x: Number(sx.toFixed(2)),
        z: Number(sz.toFixed(2)),
        vx: Number((fx * 54).toFixed(2)),
        vz: Number((fz * 54).toFixed(2)),
        color: this.localColor,
      });
      this.ctx.audio.playWeaponSound('pistol');
    }
  }

  _spawnBanana(x, z, ownerColor) {
    const mat = new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.35 });
    const mesh = new THREE.Mesh(new THREE.ConeGeometry(0.65, 1.0, 6), mat);
    mesh.position.set(x, 0.5, z);
    this.ctx.scene.add(mesh);
    this.bananas.push({ x, z, mesh, ownerColor, age: 0 });
  }

  _spawnShell(x, z, vx, vz, ownerColor) {
    const mat = new THREE.MeshStandardMaterial({ color: 0xe63946, emissive: 0x7f1d1d, roughness: 0.3 });
    const mesh = new THREE.Mesh(new THREE.SphereGeometry(0.65, 10, 10), mat);
    mesh.position.set(x, 0.65, z);
    this.ctx.scene.add(mesh);
    this.shells.push({ x, z, vx, vz, mesh, ownerColor, age: 0 });
  }

  _updateHazards(dt) {
    // Bananas
    for (let i = this.bananas.length - 1; i >= 0; i--) {
      const b = this.bananas[i];
      b.age += dt;
      if (b.age > 14) {
        this._removeHazardMesh(b.mesh);
        this.bananas.splice(i, 1);
        continue;
      }
      if (b.age > 0.45 && Math.hypot(this.x - b.x, this.z - b.z) < 1.9) {
        this._removeHazardMesh(b.mesh);
        this.bananas.splice(i, 1);
        if (this.starTimer <= 0) {
          this.spinTimer = 1.2;
          this.speed *= 0.4;
          this.ctx.audio.playObstacleHit();
          this.ctx.hud.showBanner('🍌 ESCORREGOU NA BANANA!', 1100);
        }
      }
    }

    // Homing Red Shells
    for (let i = this.shells.length - 1; i >= 0; i--) {
      const s = this.shells[i];
      s.age += dt;
      if (s.age > 4.0) {
        this._removeHazardMesh(s.mesh);
        this.shells.splice(i, 1);
        continue;
      }
      // Gently steer toward target kart
      const targetX = s.ownerColor === this.localColor ? this.remote.x : this.x;
      const targetZ = s.ownerColor === this.localColor ? this.remote.z : this.z;
      const toX = targetX - s.x;
      const toZ = targetZ - s.z;
      const d = Math.hypot(toX, toZ) || 1;
      s.vx = lerp(s.vx, (toX / d) * 56, Math.min(1, dt * 4));
      s.vz = lerp(s.vz, (toZ / d) * 56, Math.min(1, dt * 4));
      s.x += s.vx * dt;
      s.z += s.vz * dt;
      s.mesh.position.set(s.x, 0.65, s.z);

      // Hit local kart if fired by opponent
      if (s.ownerColor !== this.localColor && Math.hypot(this.x - s.x, this.z - s.z) < 2.2) {
        this._removeHazardMesh(s.mesh);
        this.shells.splice(i, 1);
        if (this.starTimer <= 0) {
          this.spinTimer = 1.3;
          this.speed *= 0.35;
          this.ctx.audio.playObstacleHit();
          this.ctx.hud.showBanner('🐢 ATINGIDO PELO CASCO VERMELHO!', 1200);
        }
      }
    }
  }

  _removeHazardMesh(mesh) {
    if (!mesh) return;
    this.ctx.scene.remove(mesh);
    mesh.geometry?.dispose?.();
    mesh.material?.dispose?.();
  }

  onNetworkEvent(event) {
    if (!event || typeof event !== 'object') return;
    if (event.type === 'FINISH_CROSSED' && (event.color === 'w' || event.color === 'b')) {
      this.finishRecords[event.color] = Number(event.elapsedMs) || 999999;
      if (this.ctx.role === 'host') this._hostCheckFinish();
    } else if (event.type === 'KART_BANANA') {
      this._spawnBanana(Number(event.x) || 0, Number(event.z) || 0, event.color);
    } else if (event.type === 'KART_SHELL') {
      this._spawnShell(
        Number(event.x) || 0,
        Number(event.z) || 0,
        Number(event.vx) || 0,
        Number(event.vz) || 0,
        event.color
      );
    }
  }

  _hostCheckFinish() {
    if (this.finished) return;
    const wTime = this.finishRecords.w;
    const bTime = this.finishRecords.b;
    if (wTime !== undefined && bTime === undefined) {
      this.finished = true;
      this.ctx.onFinish('w', 'finish_line');
    } else if (bTime !== undefined && wTime === undefined) {
      this.finished = true;
      this.ctx.onFinish('b', 'finish_line');
    } else if (wTime !== undefined && bTime !== undefined) {
      this.finished = true;
      this.ctx.onFinish(wTime <= bTime ? 'w' : 'b', 'finish_line');
    }
  }

  _syncHudBars() {
    this.ctx.hud.updateMeters({
      localPct: this.progress,
      localText: `V${Math.min(TOTAL_LAPS, this.lap + 1)}/${TOTAL_LAPS} (${Math.round(this.progress)}%)`,
      remotePct: this.remote.progress,
      remoteText: `${Math.round(this.remote.progress)}%`,
    });
  }

  getLocalState() {
    return {
      t: performance.now(),
      x: Number(this.x.toFixed(2)),
      z: Number(this.z.toFixed(2)),
      ry: Number(this.heading.toFixed(3)),
      progress: Number(this.progress.toFixed(1)),
      boost: this.boostTimer > 0 || this.starTimer > 0,
    };
  }

  getTimeoutWinner(attackerColor) {
    const defenderColor = attackerColor === 'w' ? 'b' : 'w';
    const wProg = this.localColor === 'w' ? this.progress : this.remote.progress;
    const bProg = this.localColor === 'b' ? this.progress : this.remote.progress;
    if (Math.abs(wProg - bProg) < 0.5) return defenderColor;
    return wProg > bProg ? 'w' : 'b';
  }

  dispose() {
    this.ctx.hud?.setKartItemIcon(null);
    for (const b of this.bananas) this._removeHazardMesh(b.mesh);
    for (const s of this.shells) this._removeHazardMesh(s.mesh);
    this.bananas = [];
    this.shells = [];
    this.itemBoxes = [];
    this.localKart = null;
    this.remoteKart = null;
  }
}
