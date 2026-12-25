/**
 * Minigame MVP #2: Arrancada (Drag Race 250m)
 * Two-lane white drag strip with distance markers, 5-gear manual RPM shifting,
 * 1 Nitro boost, seeded lane obstacles, and synchronized finish line validation.
 */

import * as THREE from 'three';
import { BaseMinigame, clamp, lerp } from './baseMinigame.js';
import { createArenaMaterials, createDragCar, createSeededRng } from '../whiteTheme.js';

const TRACK_LENGTH = 500;
const LANE_OFFSET_X = 3.6; // White = -3.6, Black = +3.6
const LANE_HALF_WIDTH = 2.45;
const GEAR_MAX_SPEED = [0, 18, 30, 44, 59, 76]; // m/s (~274 km/h)
const GEAR_ACCEL = [0, 15.5, 13.4, 11.6, 10.2, 8.8];

export class DragRaceMinigame extends BaseMinigame {
  constructor(context) {
    super(context);
    this.localColor = context.localColor;
    this.remoteColor = context.localColor === 'w' ? 'b' : 'w';

    this.localLaneCenter = this.localColor === 'w' ? -LANE_OFFSET_X : LANE_OFFSET_X;
    this.remoteLaneCenter = this.remoteColor === 'w' ? -LANE_OFFSET_X : LANE_OFFSET_X;

    this.distance = 0; // 0 .. 500m (car moves along -Z)
    this.lateralOffset = 0; // -1.9 .. +1.9 inside lane
    this.speed = 0;
    this.gear = 1;
    this.rpm = 0.15;

    this.nitroCharge = 100; // 0..100% bar
    this.nitroActive = false;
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

    // Long 500m white drag strip floor
    const stripGeo = new THREE.PlaneGeometry(20, TRACK_LENGTH + 110);
    const strip = new THREE.Mesh(stripGeo, this.mats.floor);
    strip.rotation.x = -Math.PI / 2;
    strip.position.set(0, 0, -TRACK_LENGTH / 2 - 15);
    strip.receiveShadow = true;
    scene.add(strip);

    // Center red divider line
    const divider = new THREE.Mesh(
      new THREE.BoxGeometry(0.2, 0.03, TRACK_LENGTH + 30),
      this.mats.accentRed
    );
    divider.position.set(0, 0.015, -TRACK_LENGTH / 2);
    scene.add(divider);

    // Outer lane boundary rails
    for (const side of [-1, 1]) {
      const rail = new THREE.Mesh(
        new THREE.BoxGeometry(0.32, 0.65, TRACK_LENGTH + 40),
        this.mats.pillarEdge
      );
      rail.position.set(side * (LANE_OFFSET_X + LANE_HALF_WIDTH + 0.55), 0.32, -TRACK_LENGTH / 2);
      scene.add(rail);
    }

    // Distance marker stripes every 12.5m for intense speed sensation
    const stripeGeo = new THREE.BoxGeometry(13.5, 0.02, 0.25);
    for (let d = 0; d <= TRACK_LENGTH; d += 12.5) {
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
    const leftPost = new THREE.Mesh(new THREE.BoxGeometry(0.65, 6.4, 0.65), this.mats.pillarEdge);
    leftPost.position.set(-7.2, 3.2, 0);
    const rightPost = new THREE.Mesh(new THREE.BoxGeometry(0.65, 6.4, 0.65), this.mats.pillarEdge);
    rightPost.position.set(7.2, 3.2, 0);
    const crossBar = new THREE.Mesh(new THREE.BoxGeometry(15.2, 1.2, 0.85), this.mats.accentRed);
    crossBar.position.set(0, 6.0, 0);
    gantryGroup.add(leftPost, rightPost, crossBar);
    scene.add(gantryGroup);

    // Seeded lane obstacles across 500m (mirrored identically across both lanes)
    const rng = createSeededRng(seed);
    const obstacleSpots = [75, 130, 185, 240, 295, 350, 405, 455];
    for (const zDist of obstacleSpots) {
      const offsetChoice = [-1.55, 0, 1.55][Math.floor(rng() * 3)];
      for (const laneCenter of [-LANE_OFFSET_X, LANE_OFFSET_X]) {
        const obsX = laneCenter + offsetChoice;
        const obs = new THREE.Mesh(new THREE.BoxGeometry(1.45, 0.95, 1.45), this.mats.accentRed);
        obs.position.set(obsX, 0.48, -zDist);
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
    camera.fov = 70;
    camera.far = 360;
    camera.updateProjectionMatrix();
    camera.position.set(this.localLaneCenter, 3.4, 7.6);
    camera.lookAt(this.localLaneCenter, 1.1, -22);

    hud.setMode('drag_race');
    hud.updateRaceGauge({
      mode: 'drag_race',
      gear: 1,
      rpm: 0.15,
      speedKmh: 0,
      maxKmh: 330,
      nitroPct: 100,
      nitroState: 'ready',
      feedback: 'AGUARDE O SINAL VERDE! DEPOIS SEGURE ACELERAR + TROQUE MARCHA',
    });
    this._syncHudBars();
  }

  update(dt, input, remoteState, { locked }) {
    const { camera, audio, hud } = this.ctx;

    // Interpolate remote car
    if (remoteState && typeof remoteState.z === 'number') {
      this.remote.distance = clamp(remoteState.z, 0, TRACK_LENGTH + 25);
      this.remote.lateral = clamp(Number(remoteState.x) || 0, -1.9, 1.9);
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
      if ((input.acceleratePressed || input.shiftJustPressed) && !this.falseStartTriggered) {
        this.falseStartTriggered = true;
        this.wheelspinPenalty = 0.5;
        hud.updateRaceGauge({
          mode: 'drag_race',
          gear: 1,
          rpm: 0.55,
          speedKmh: 0,
          maxKmh: 330,
          nitroPct: 100,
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
      const steerSpeed = 6.8;
      this.lateralOffset = clamp(this.lateralOffset + input.moveX * steerSpeed * dt, -1.85, 1.85);

      // Nitro trigger (hold or tap while bar > 0)
      const wantsNitro = Boolean(input.nitroPressed) && this.wheelspinPenalty <= 0;
      if (wantsNitro && this.nitroCharge > 0) {
        if (!this.nitroActive) {
          audio.playNitro();
          hud.updateRaceGauge({ mode: 'drag_race', feedback: 'NITRO ATIVADO!' });
        }
        this.nitroActive = true;
        this.nitroCharge = Math.max(0, this.nitroCharge - 38 * dt);
        if (this.nitroCharge <= 0) this.nitroActive = false;
      } else {
        this.nitroActive = false;
      }

      // Shift gear trigger (dedicated Shift button: Space/E, Touch Shift ↑↑, Gamepad A/Y)
      if (input.shiftJustPressed && this.gear < 5) {
        if (this.rpm >= 0.74 && this.rpm <= 0.92) {
          this.gear += 1;
          this.speed += 5.5; // Perfect shift boost!
          this.rpm = 0.42;
          audio.playShift(true);
          hud.updateRaceGauge({ mode: 'drag_race', feedback: `TROCA PERFEITA! MARCHA ${this.gear}` });
        } else if (this.rpm < 0.74) {
          this.gear += 1;
          this.speed = Math.max(0, this.speed - 1.4);
          this.rpm = 0.25;
          audio.playShift(false);
          hud.updateRaceGauge({ mode: 'drag_race', feedback: `TROCA CEDO — MARCHA ${this.gear}` });
        } else {
          this.gear += 1;
          this.speed = Math.max(0, this.speed - 0.6);
          this.rpm = 0.48;
          audio.playShift(false);
          hud.updateRaceGauge({ mode: 'drag_race', feedback: `LIMITE DE GIRO — MARCHA ${this.gear}` });
        }
      }

      // Physics along Z — MANUAL ACCELERATION!
      if (this.wheelspinPenalty > 0) {
        this.wheelspinPenalty = Math.max(0, this.wheelspinPenalty - dt);
        this.rpm = 0.85;
      } else {
        const gearTop = GEAR_MAX_SPEED[this.gear];
        const effectiveTop = this.nitroActive ? gearTop + 18 : gearTop;
        let accel = GEAR_ACCEL[this.gear] * (this.nitroActive ? 1.85 : 1.0);

        if (this.rpm > 0.96 && this.gear < 5) {
          accel *= 0.14;
        }

        if (input.acceleratePressed || this.nitroActive) {
          if (this.speed < effectiveTop) {
            this.speed = Math.min(effectiveTop, this.speed + accel * dt);
          } else {
            this.speed = lerp(this.speed, effectiveTop, dt * 3);
          }
        } else {
          // Coast down when releasing gas pedal
          this.speed = Math.max(0, this.speed - 14 * dt);
        }

        const prevGearTop = GEAR_MAX_SPEED[this.gear - 1] * 0.65;
        const normalizedRpm = (this.speed - prevGearTop) / Math.max(1, gearTop - prevGearTop);
        this.rpm = clamp(normalizedRpm, 0.12, 1.0);
      }

      this.distance += this.speed * dt;

      // Obstacle collisions
      const carWorldX = this.localLaneCenter + this.lateralOffset;
      for (const obs of this.obstacles) {
        if (obs.hit) continue;
        if (Math.abs(this.distance - obs.zDist) < 2.3 && Math.abs(carWorldX - obs.xWorld) < 1.4) {
          obs.hit = true;
          this.speed *= 0.64;
          audio.playObstacleHit();
          hud.updateRaceGauge({ mode: 'drag_race', feedback: 'IMPACTO COM OBSTÁCULO!' });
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
      this.speed = Math.max(0, this.speed - 22 * dt);
      this.distance += this.speed * dt;
    }

    // Update local car mesh & chase camera
    const carX = this.localLaneCenter + this.lateralOffset;
    this.localCar.root.position.set(carX, 0, -this.distance);
    this.localCar.root.rotation.y = -input.moveX * 0.08;
    this.localCar.flame.visible = this.nitroActive;

    // Dynamic FOV with speed & nitro
    const targetFov = 70 + (this.speed / 80) * 16 + (this.nitroActive ? 7 : 0);
    camera.fov = lerp(camera.fov, targetFov, Math.min(1, dt * 8));
    camera.updateProjectionMatrix();
    camera.position.set(lerp(camera.position.x, carX, Math.min(1, dt * 8)), 3.4, -this.distance + 7.6);
    camera.lookAt(carX, 1.0, -this.distance - 26);

    // Update unified Race Gauge HUD
    hud.updateRaceGauge({
      mode: 'drag_race',
      gear: this.gear,
      rpm: this.rpm,
      speedKmh: Math.round(this.speed * 3.6),
      maxKmh: 330,
      nitroPct: this.nitroCharge,
      nitroState: this.nitroActive ? 'active' : this.nitroCharge > 0 ? 'ready' : 'used',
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
      nitro: this.nitroActive,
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
