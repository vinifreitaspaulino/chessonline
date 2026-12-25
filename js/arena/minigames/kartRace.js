/**
 * Minigame #4: Corrida Kart (Arcade Oval Circuit — 2 Laps)
 * Closed white architectural stadium oval with red curbs, soft elastic walls,
 * 4 ordered checkpoints, rechargeable turbo boost, and 25 Hz P2P sync.
 */

import * as THREE from 'three';
import { BaseMinigame, clamp, lerp, lerpAngle } from './baseMinigame.js';
import { createArenaMaterials, createDragCar } from '../whiteTheme.js';

const RX = 36; // Oval semi-major axis
const RZ = 22; // Oval semi-minor axis
const TRACK_HALF_W = 6.2;
const TOTAL_LAPS = 2;

export class KartRaceMinigame extends BaseMinigame {
  constructor(context) {
    super(context);
    this.localColor = context.localColor;
    this.remoteColor = context.localColor === 'w' ? 'b' : 'w';

    // Start side-by-side at angle 0 (x = RX, z = 0), driving counter-clockwise (-Z)
    const startOffset = this.localColor === 'w' ? -2.2 : 2.2;
    this.x = RX + startOffset;
    this.z = 0;
    this.heading = 0; // 0 faces -Z
    this.speed = 0;
    this.boostTimer = 0;
    this.boostCooldown = 0;

    this.lap = 0;
    this.nextCheckpoint = 1; // 1 (North), 2 (West), 3 (South), 0 (Start/Finish)
    this.progress = 0; // 0 .. 100
    this.raceStartedAt = 0;
    this.localFinished = false;

    const oppOffset = this.remoteColor === 'w' ? -2.2 : 2.2;
    this.remote = {
      x: RX + oppOffset,
      z: 0,
      ry: 0,
      progress: 0,
      boost: false,
    };

    this.finishRecords = {};
  }

  init() {
    const { scene, camera, hud } = this.ctx;
    this.mats = createArenaMaterials();

    // Ground plane
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(160, 140), this.mats.wall);
    ground.rotation.x = -Math.PI / 2;
    ground.position.y = -0.02;
    ground.receiveShadow = true;
    scene.add(ground);

    // Oval track surface built from smooth ring segments
    const segments = 64;
    for (let i = 0; i < segments; i++) {
      const a1 = (i / segments) * Math.PI * 2;
      const a2 = ((i + 1) / segments) * Math.PI * 2;
      const mid = (a1 + a2) / 2;
      const cx = Math.cos(mid) * RX;
      const cz = -Math.sin(mid) * RZ;
      const dx = Math.cos(a2) * RX - Math.cos(a1) * RX;
      const dz = -Math.sin(a2) * RZ - -Math.sin(a1) * RZ;
      const segLen = Math.hypot(dx, dz) + 0.4;
      const rotY = Math.atan2(dx, dz);

      const tile = new THREE.Mesh(new THREE.BoxGeometry(TRACK_HALF_W * 2, 0.08, segLen), this.mats.floor);
      tile.position.set(cx, 0, cz);
      tile.rotation.y = rotY;
      tile.receiveShadow = true;
      scene.add(tile);

      // Alternating red/dark curbs on outer & inner edges
      const curbMat = i % 2 === 0 ? this.mats.accentRed : this.mats.pillarEdge;
      for (const side of [-1, 1]) {
        const nx = Math.cos(mid) * (RX + side * (TRACK_HALF_W + 0.35));
        const nz = -Math.sin(mid) * (RZ + side * (TRACK_HALF_W + 0.35));
        const curb = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.45, segLen), curbMat);
        curb.position.set(nx, 0.22, nz);
        curb.rotation.y = rotY;
        scene.add(curb);
      }
    }

    // Start/Finish gantry at (RX, 0, 0)
    const gantry = new THREE.Group();
    gantry.position.set(RX, 0, 0);
    const pL = new THREE.Mesh(new THREE.BoxGeometry(0.6, 5.5, 0.6), this.mats.pillarEdge);
    pL.position.set(-TRACK_HALF_W - 0.5, 2.75, 0);
    const pR = new THREE.Mesh(new THREE.BoxGeometry(0.6, 5.5, 0.6), this.mats.pillarEdge);
    pR.position.set(TRACK_HALF_W + 0.5, 2.75, 0);
    const bar = new THREE.Mesh(new THREE.BoxGeometry(TRACK_HALF_W * 2 + 1.6, 1.0, 0.7), this.mats.accentRed);
    bar.position.set(0, 5.1, 0);
    gantry.add(pL, pR, bar);
    scene.add(gantry);

    // Karts (reusing sleek Arena Branca racer chassis)
    this.localKart = createDragCar(this.localColor, this.mats);
    this.localKart.root.scale.set(0.85, 0.85, 0.85);
    this.localKart.root.position.set(this.x, 0, this.z);
    scene.add(this.localKart.root);

    this.remoteKart = createDragCar(this.remoteColor, this.mats);
    this.remoteKart.root.scale.set(0.85, 0.85, 0.85);
    this.remoteKart.root.position.set(this.remote.x, 0, this.remote.z);
    scene.add(this.remoteKart.root);

    camera.fov = 74;
    camera.updateProjectionMatrix();
    camera.position.set(this.x, 4.2, this.z + 8.5);
    camera.lookAt(this.x, 1.0, this.z - 14);

    hud.setMode('kart_race');
    this._syncHudBars();
  }

  update(dt, input, remoteState, { locked }) {
    const { camera, audio } = this.ctx;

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

    if (locked) return;
    if (this.raceStartedAt === 0) this.raceStartedAt = performance.now();

    if (!this.localFinished && !this.finished) {
      // Rechargeable Turbo Boost (Space / Shift / Mobile Red Button)
      this.boostCooldown = Math.max(0, this.boostCooldown - dt);
      if ((input.primaryJustPressed || input.secondaryJustPressed) && this.boostCooldown <= 0) {
        this.boostTimer = 1.6;
        this.boostCooldown = 4.2;
        audio.playNitro();
      }
      const boosting = this.boostTimer > 0;
      if (boosting) this.boostTimer = Math.max(0, this.boostTimer - dt);

      // Steering & auto-throttle arcade physics
      const maxSpeed = boosting ? 44 : 31;
      const accel = boosting ? 28 : 16;
      const throttle = input.moveZ > 0.3 ? -0.4 : 1.0; // S/Down brakes slightly, otherwise auto-go!
      this.speed = clamp(this.speed + throttle * accel * dt, 0, maxSpeed);

      const turnRate = 2.15 * clamp(this.speed / 12, 0.45, 1.0);
      this.heading -= input.moveX * turnRate * dt;

      this.x += -Math.sin(this.heading) * this.speed * dt;
      this.z += -Math.cos(this.heading) * this.speed * dt;

      // Soft elastic oval track containment (never gets stuck!)
      const norm = Math.hypot(this.x / RX, this.z / RZ);
      const maxNorm = 1 + (TRACK_HALF_W - 0.9) / RZ;
      const minNorm = 1 - (TRACK_HALF_W - 0.9) / RZ;
      if (norm > maxNorm) {
        const s = maxNorm / norm;
        this.x *= s;
        this.z *= s;
        this.speed *= 0.88;
      } else if (norm < minNorm && norm > 0.01) {
        const s = minNorm / norm;
        this.x *= s;
        this.z *= s;
        this.speed *= 0.88;
      }

      // Track progress & ordered 4-quadrant checkpoints
      // Angle around oval: 0 at (+RX, 0), PI/2 at (0, -RZ), PI at (-RX, 0), 3PI/2 at (0, +RZ)
      let angle = Math.atan2(-this.z / RZ, this.x / RX);
      if (angle < 0) angle += Math.PI * 2;
      const quadrant = Math.floor((angle / (Math.PI * 2)) * 4); // 0, 1, 2, 3

      if (quadrant === this.nextCheckpoint) {
        if (this.nextCheckpoint === 0) {
          this.lap += 1;
          audio.playShift(true);
          if (this.lap >= TOTAL_LAPS) {
            this.localFinished = true;
            this.progress = 100;
            const elapsedMs = Math.round(performance.now() - this.raceStartedAt);
            this.finishRecords[this.localColor] = elapsedMs;
            this.ctx.sendEvent({
              type: 'FINISH_CROSSED',
              color: this.localColor,
              elapsedMs,
            });
            if (this.ctx.role === 'host') this._hostCheckFinish();
          }
        }
        this.nextCheckpoint = (this.nextCheckpoint + 1) % 4;
      }

      if (!this.localFinished) {
        const lapFrac = angle / (Math.PI * 2);
        this.progress = clamp(((this.lap + lapFrac) / TOTAL_LAPS) * 100, 0, 99.5);
      }
    } else {
      this.speed = Math.max(0, this.speed - 20 * dt);
      this.x += -Math.sin(this.heading) * this.speed * dt;
      this.z += -Math.cos(this.heading) * this.speed * dt;
    }

    // Update local kart & smooth chase camera
    this.localKart.root.position.set(this.x, 0, this.z);
    this.localKart.root.rotation.y = this.heading;
    this.localKart.flame.visible = this.boostTimer > 0;

    const camBackX = Math.sin(this.heading) * 8.5;
    const camBackZ = Math.cos(this.heading) * 8.5;
    camera.position.x = lerp(camera.position.x, this.x + camBackX, Math.min(1, dt * 8));
    camera.position.y = lerp(camera.position.y, 4.1, Math.min(1, dt * 8));
    camera.position.z = lerp(camera.position.z, this.z + camBackZ, Math.min(1, dt * 8));
    camera.lookAt(this.x - Math.sin(this.heading) * 12, 1.0, this.z - Math.cos(this.heading) * 12);

    this._syncHudBars();
  }

  onNetworkEvent(event) {
    if (!event || typeof event !== 'object') return;
    if (event.type === 'FINISH_CROSSED' && (event.color === 'w' || event.color === 'b')) {
      this.finishRecords[event.color] = Number(event.elapsedMs) || 999999;
      if (this.ctx.role === 'host') this._hostCheckFinish();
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
      boost: this.boostTimer > 0,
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
    this.localKart = null;
    this.remoteKart = null;
  }
}
