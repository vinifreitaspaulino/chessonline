/**
 * Minigame MVP #2: Arrancada (Drag Race 250m)
 * Two-lane white drag strip with distance markers, 5-gear manual RPM shifting,
 * 1 Nitro boost, seeded lane obstacles, and synchronized finish line validation.
 */

import * as THREE from 'three';
import { BaseMinigame, clamp, lerp } from './baseMinigame.js';
import { createArenaMaterials, createDragCar, createSeededRng } from '../whiteTheme.js';

const TRACK_LENGTH = 250;
const LANE_OFFSET_X = 3.4; // White = -3.4, Black = +3.4
const LANE_HALF_WIDTH = 2.3;
const GEAR_MAX_SPEED = [0, 14, 23, 33, 44, 56]; // m/s (~200 km/h)
const GEAR_ACCEL = [0, 11.5, 9.8, 8.4, 7.2, 6.2];

export class DragRaceMinigame extends BaseMinigame {
  constructor(context) {
    super(context);
    this.localColor = context.localColor;
    this.remoteColor = context.localColor === 'w' ? 'b' : 'w';

    this.localLaneCenter = this.localColor === 'w' ? -LANE_OFFSET_X : LANE_OFFSET_X;
    this.remoteLaneCenter = this.remoteColor === 'w' ? -LANE_OFFSET_X : LANE_OFFSET_X;

    this.distance = 0; // 0 .. 250m (car moves along -Z)
    this.lateralOffset = 0; // -1.8 .. +1.8 inside lane
    this.speed = 0;
    this.gear = 1;
    this.rpm = 0.15;

    this.nitroAvailable = true;
    this.nitroTimer = 0;
    this.wheelspinPenalty = 0;
    this.falseStartTriggered = false;
    this.raceStartedAt = 0;
    this.localFinished = false;

    this.remote = {
      distance: 0,
      lateral: 0,
      speed: 0,
      nitro: false,
    };

    this.finishRecords = {}; // color -> elapsedMs
    this.obstacles = []; // { zDist, xWorld, hit }
  }

  init() {
    const { scene, camera, seed, hud } = this.ctx;
    this.mats = createArenaMaterials();

    // Long white drag strip floor
    const stripGeo = new THREE.PlaneGeometry(18, TRACK_LENGTH + 80);
    const strip = new THREE.Mesh(stripGeo, this.mats.floor);
    strip.rotation.x = -Math.PI / 2;
    strip.position.set(0, 0, -TRACK_LENGTH / 2 - 10);
    strip.receiveShadow = true;
    scene.add(strip);

    // Center red divider line
    const divider = new THREE.Mesh(
      new THREE.BoxGeometry(0.18, 0.03, TRACK_LENGTH + 20),
      this.mats.accentRed
    );
    divider.position.set(0, 0.015, -TRACK_LENGTH / 2);
    scene.add(divider);

    // Outer lane boundary rails
    for (const side of [-1, 1]) {
      const rail = new THREE.Mesh(
        new THREE.BoxGeometry(0.3, 0.6, TRACK_LENGTH + 30),
        this.mats.pillarEdge
      );
      rail.position.set(side * (LANE_OFFSET_X + LANE_HALF_WIDTH + 0.5), 0.3, -TRACK_LENGTH / 2);
      scene.add(rail);
    }

    // Distance marker stripes every 10m for crisp speed sensation
    const stripeGeo = new THREE.BoxGeometry(12.5, 0.02, 0.22);
    for (let d = 0; d <= TRACK_LENGTH; d += 10) {
      const isMajor = d % 50 === 0;
      const stripe = new THREE.Mesh(
        stripeGeo,
        isMajor ? this.mats.pillarEdge : this.mats.wall
      );
      stripe.position.set(0, 0.01, -d);
      scene.add(stripe);
    }

    // Finish Line Gantry at z = -TRACK_LENGTH
    const gantryGroup = new THREE.Group();
    gantryGroup.position.set(0, 0, -TRACK_LENGTH);
    const leftPost = new THREE.Mesh(new THREE.BoxGeometry(0.6, 6, 0.6), this.mats.pillarEdge);
    leftPost.position.set(-6.8, 3, 0);
    const rightPost = new THREE.Mesh(new THREE.BoxGeometry(0.6, 6, 0.6), this.mats.pillarEdge);
    rightPost.position.set(6.8, 3, 0);
    const crossBar = new THREE.Mesh(new THREE.BoxGeometry(14.2, 1.1, 0.8), this.mats.accentRed);
    crossBar.position.set(0, 5.6, 0);
    gantryGroup.add(leftPost, rightPost, crossBar);
    scene.add(gantryGroup);

    // Seeded lane obstacles (mirrored identically across both lanes so race is 100% fair)
    const rng = createSeededRng(seed);
    const obstacleSpots = [45, 85, 125, 165, 205];
    for (const zDist of obstacleSpots) {
      const offsetChoice = [-1.45, 0, 1.45][Math.floor(rng() * 3)];
      for (const laneCenter of [-LANE_OFFSET_X, LANE_OFFSET_X]) {
        const obsX = laneCenter + offsetChoice;
        const obs = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.9, 1.4), this.mats.accentRed);
        obs.position.set(obsX, 0.45, -zDist);
        obs.castShadow = true;
        scene.add(obs);

        if (laneCenter === this.localLaneCenter) {
          this.obstacles.push({ zDist, xWorld: obsX, hit: false });
        }
      }
    }

    // Cars
    this.localCar = createDragCar(this.localColor, this.mats);
    this.localCar.root.position.set(this.localLaneCenter, 0, 0);
    scene.add(this.localCar.root);

    this.remoteCar = createDragCar(this.remoteColor, this.mats);
    this.remoteCar.root.position.set(this.remoteLaneCenter, 0, 0);
    scene.add(this.remoteCar.root);

    // Third-person chase camera
    camera.fov = 68;
    camera.updateProjectionMatrix();
    camera.position.set(this.localLaneCenter, 3.3, 7.2);
    camera.lookAt(this.localLaneCenter, 1.1, -18);

    hud.setMode('drag_race');
    hud.updateDrag({
      gear: 1,
      rpm: 0.15,
      speedKmh: 0,
      nitroState: 'ready',
      feedback: 'AGUARDE O SINAL VERDE! ESPAÇO/MARCHA NA ZONA VERDE',
    });
    this._syncHudBars();
  }

  update(dt, input, remoteState, { locked }) {
    const { camera, audio, hud } = this.ctx;

    // Interpolate remote car
    if (remoteState && typeof remoteState.z === 'number') {
      this.remote.distance = clamp(remoteState.z, 0, TRACK_LENGTH + 20);
      this.remote.lateral = clamp(Number(remoteState.x) || 0, -1.8, 1.8);
      this.remote.nitro = Boolean(remoteState.nitro);
    }

    if (this.remoteCar) {
      const alpha = Math.min(1, dt * 15);
      this.remoteCar.root.position.z = lerp(this.remoteCar.root.position.z, -this.remote.distance, alpha);
      this.remoteCar.root.position.x = lerp(
        this.remoteCar.root.position.x,
        this.remoteLaneCenter + this.remote.lateral,
        alpha
      );
      this.remoteCar.flame.visible = this.remote.nitro;
    }

    if (locked) {
      // Detect false start during countdown
      if (input.primaryJustPressed && !this.falseStartTriggered) {
        this.falseStartTriggered = true;
        this.wheelspinPenalty = 0.5;
        hud.updateDrag({
          gear: 1,
          rpm: 0.5,
          speedKmh: 0,
          nitroState: 'ready',
          feedback: 'QUEIMOU LARGADA! (-0.5s PATINAÇÃO)',
        });
        audio.playShift(false);
      }
      return;
    }

    if (this.raceStartedAt === 0) {
      this.raceStartedAt = performance.now();
    }

    if (!this.localFinished && !this.finished) {
      // Lateral steering within lane
      const steerSpeed = 6.2;
      this.lateralOffset = clamp(this.lateralOffset + input.moveX * steerSpeed * dt, -1.75, 1.75);

      // Nitro trigger
      if (input.secondaryJustPressed && this.nitroAvailable && this.wheelspinPenalty <= 0) {
        this.nitroAvailable = false;
        this.nitroTimer = 2.0;
        audio.playNitro();
        hud.updateDrag({ feedback: 'NITRO ATIVADO!' });
      }

      // Shift gear trigger
      if (input.primaryJustPressed && this.gear < 5) {
        if (this.rpm >= 0.74 && this.rpm <= 0.92) {
          this.gear += 1;
          this.speed += 4.2; // Perfect shift boost!
          this.rpm = 0.42;
          audio.playShift(true);
          hud.updateDrag({ feedback: `TROCA PERFEITA! MARCHA ${this.gear}` });
        } else if (this.rpm < 0.74) {
          this.gear += 1;
          this.speed = Math.max(0, this.speed - 1.2);
          this.rpm = 0.25;
          audio.playShift(false);
          hud.updateDrag({ feedback: `TROCA CEDO — MARCHA ${this.gear}` });
        } else {
          this.gear += 1;
          this.speed = Math.max(0, this.speed - 0.5);
          this.rpm = 0.48;
          audio.playShift(false);
          hud.updateDrag({ feedback: `LIMITE DE GIRO — MARCHA ${this.gear}` });
        }
      }

      // Physics along Z
      if (this.wheelspinPenalty > 0) {
        this.wheelspinPenalty = Math.max(0, this.wheelspinPenalty - dt);
        this.rpm = 0.85;
      } else {
        const gearTop = GEAR_MAX_SPEED[this.gear];
        const nitroActive = this.nitroTimer > 0;
        if (nitroActive) this.nitroTimer = Math.max(0, this.nitroTimer - dt);

        const effectiveTop = nitroActive ? gearTop + 14 : gearTop;
        let accel = GEAR_ACCEL[this.gear] * (nitroActive ? 1.85 : 1.0);

        // Rev limiter slows acceleration if player forgets to shift
        if (this.rpm > 0.96 && this.gear < 5) {
          accel *= 0.12;
        }

        if (this.speed < effectiveTop) {
          this.speed = Math.min(effectiveTop, this.speed + accel * dt);
        } else {
          this.speed = lerp(this.speed, effectiveTop, dt * 3);
        }

        const prevGearTop = GEAR_MAX_SPEED[this.gear - 1] * 0.65;
        const normalizedRpm = (this.speed - prevGearTop) / Math.max(1, gearTop - prevGearTop);
        this.rpm = clamp(normalizedRpm, 0.18, 1.0);
      }

      this.distance += this.speed * dt;

      // Obstacle collisions
      const carWorldX = this.localLaneCenter + this.lateralOffset;
      for (const obs of this.obstacles) {
        if (obs.hit) continue;
        if (Math.abs(this.distance - obs.zDist) < 2.2 && Math.abs(carWorldX - obs.xWorld) < 1.35) {
          obs.hit = true;
          this.speed *= 0.62;
          audio.playObstacleHit();
          hud.updateDrag({ feedback: 'IMPACTO COM OBSTÁCULO!' });
        }
      }

      // Check finish line
      if (this.distance >= TRACK_LENGTH) {
        this.localFinished = true;
        const elapsedMs = Math.round(performance.now() - this.raceStartedAt);
        this.finishRecords[this.localColor] = elapsedMs;
        this.ctx.sendEvent({
          type: 'FINISH_CROSSED',
          color: this.localColor,
          elapsedMs,
        });
        if (this.ctx.role === 'host') {
          this._hostCheckFinish();
        }
      }
    } else {
      // Coast gently after crossing finish line
      this.speed = Math.max(0, this.speed - 18 * dt);
      this.distance += this.speed * dt;
    }

    // Update local car mesh & chase camera
    const carX = this.localLaneCenter + this.lateralOffset;
    this.localCar.root.position.set(carX, 0, -this.distance);
    this.localCar.root.rotation.y = -input.moveX * 0.08;
    this.localCar.flame.visible = this.nitroTimer > 0;

    // Dynamic FOV with speed & nitro
    const targetFov = 68 + (this.speed / 60) * 14 + (this.nitroTimer > 0 ? 6 : 0);
    camera.fov = lerp(camera.fov, targetFov, Math.min(1, dt * 8));
    camera.updateProjectionMatrix();
    camera.position.set(lerp(camera.position.x, carX, Math.min(1, dt * 8)), 3.2, -this.distance + 7.2);
    camera.lookAt(carX, 1.0, -this.distance - 22);

    // Update HUD
    hud.updateDrag({
      gear: this.gear,
      rpm: this.rpm,
      speedKmh: Math.round(this.speed * 3.6),
      nitroState: this.nitroTimer > 0 ? 'active' : this.nitroAvailable ? 'ready' : 'used',
    });
    this._syncHudBars();
  }

  onNetworkEvent(event) {
    if (!event || typeof event !== 'object') return;
    if (event.type === 'FINISH_CROSSED' && (event.color === 'w' || event.color === 'b')) {
      this.finishRecords[event.color] = Number(event.elapsedMs) || 999999;
      if (this.ctx.role === 'host') {
        this._hostCheckFinish();
      }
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
      const winner = wTime <= bTime ? 'w' : 'b';
      this.ctx.onFinish(winner, 'finish_line');
    }
  }

  _syncHudBars() {
    const localPct = clamp((this.distance / TRACK_LENGTH) * 100, 0, 100);
    const remotePct = clamp((this.remote.distance / TRACK_LENGTH) * 100, 0, 100);
    this.ctx.hud.updateMeters({
      localPct,
      localText: `${Math.min(TRACK_LENGTH, Math.round(this.distance))}m`,
      remotePct,
      remoteText: `${Math.min(TRACK_LENGTH, Math.round(this.remote.distance))}m`,
    });
  }

  getLocalState() {
    return {
      t: performance.now(),
      z: Number(this.distance.toFixed(2)),
      x: Number(this.lateralOffset.toFixed(2)),
      v: Number(this.speed.toFixed(2)),
      gear: this.gear,
      nitro: this.nitroTimer > 0,
    };
  }

  getTimeoutWinner(attackerColor) {
    const defenderColor = attackerColor === 'w' ? 'b' : 'w';
    const wDist = this.localColor === 'w' ? this.distance : this.remote.distance;
    const bDist = this.localColor === 'b' ? this.distance : this.remote.distance;
    if (Math.abs(wDist - bDist) < 0.25) return defenderColor;
    return wDist > bDist ? 'w' : 'b';
  }

  dispose() {
    this.obstacles = [];
    this.localCar = null;
    this.remoteCar = null;
  }
}
