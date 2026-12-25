/**
 * Minigame MVP #1: Tiro Normal (FPS Hitscan)
 * White minimalist 30x30m arena with chess-inspired cover pillars,
 * hitscan pistol (25 body / 50 headshot), 100 HP, 25 Hz P2P lerp sync.
 */

import * as THREE from 'three';
import { BaseMinigame, clamp, lerp, lerpAngle, resolveCircleAABB } from './baseMinigame.js';
import {
  createArenaMaterials,
  createChessPillar,
  createFpsAvatar,
  createSeededRng,
} from '../whiteTheme.js';

const ARENA_HALF = 14.5;
const EYE_HEIGHT = 1.65;
const MOVE_SPEED = 8.4;
const PLAYER_RADIUS = 0.55;
const SHOT_COOLDOWN_MS = 350;

export class FpsHitscanMinigame extends BaseMinigame {
  constructor(context) {
    super(context);
    this.localColor = context.localColor;
    this.remoteColor = context.localColor === 'w' ? 'b' : 'w';

    this.hp = { w: 100, b: 100 };
    this.pos = new THREE.Vector3(0, EYE_HEIGHT, this.localColor === 'w' ? 11.2 : -11.2);
    this.yaw = this.localColor === 'w' ? 0 : Math.PI;
    this.pitch = 0;

    this.remoteTarget = {
      x: 0,
      y: EYE_HEIGHT,
      z: this.remoteColor === 'w' ? 11.2 : -11.2,
      ry: this.remoteColor === 'w' ? 0 : Math.PI,
      rx: 0,
    };

    this.lastShotAt = 0;
    this.recoilOffset = 0;
    this.coverBoxes = [];
    this.coverMeshes = [];
    this.tracers = [];
    this.raycaster = new THREE.Raycaster();
  }

  init() {
    const { scene, camera, seed, hud } = this.ctx;
    this.mats = createArenaMaterials();

    // White floor + architectural grid
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(32, 32), this.mats.floor);
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    scene.add(floor);

    const grid = new THREE.GridHelper(30, 30, 0x222630, 0xd4d8e0);
    grid.position.y = 0.01;
    scene.add(grid);

    // 4 Perimeter walls
    const wallHeight = 5.5;
    const wallSpecs = [
      [0, -15, 30, wallHeight, 0.6],
      [0, 15, 30, wallHeight, 0.6],
      [-15, 0, 0.6, wallHeight, 30],
      [15, 0, 0.6, wallHeight, 30],
    ];
    for (const [wx, wz, w, h, d] of wallSpecs) {
      const wall = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), this.mats.wall);
      wall.position.set(wx, h / 2, wz);
      wall.receiveShadow = true;
      wall.userData.isCover = true;
      scene.add(wall);
      this.coverMeshes.push(wall);
    }

    // Deterministic chess cover pillars from seed (symmetric pairs for fairness)
    const rng = createSeededRng(seed);
    const pillarPairs = [
      { x: 0, z: 0, w: 2.6, h: 3.4, d: 2.6 }, // Center monolith
    ];

    const pairCount = 3; // +6 pillars -> 7 total cover structures
    for (let i = 0; i < pairCount; i++) {
      const px = (i === 0 ? 5.2 : 3.2 + rng() * 6.8) * (i % 2 === 0 ? 1 : -1);
      const pz = 2.6 + rng() * 5.2;
      const pw = 1.6 + rng() * 1.4;
      const pd = 1.6 + rng() * 1.4;
      const ph = 2.6 + rng() * 2.0;
      pillarPairs.push({ x: px, z: pz, w: pw, h: ph, d: pd });
      pillarPairs.push({ x: -px, z: -pz, w: pw, h: ph, d: pd });
    }

    for (const p of pillarPairs) {
      const pillar = createChessPillar(p.x, p.z, p.w, p.h, p.d, this.mats);
      scene.add(pillar);
      pillar.traverse((child) => {
        if (child.userData?.isCover) this.coverMeshes.push(child);
      });
      this.coverBoxes.push({
        minX: p.x - p.w / 2,
        maxX: p.x + p.w / 2,
        minZ: p.z - p.d / 2,
        maxZ: p.z + p.d / 2,
      });
    }

    // Remote player avatar
    this.remoteAvatar = createFpsAvatar(this.remoteColor, this.mats);
    this.remoteAvatar.root.position.set(this.remoteTarget.x, 0, this.remoteTarget.z);
    this.remoteAvatar.root.rotation.y = this.remoteTarget.ry;
    scene.add(this.remoteAvatar.root);

    // Local minimalist first-person weapon attached to camera
    this.weaponGroup = new THREE.Group();
    const gunMat = this.localColor === 'w' ? this.mats.whitePlayer : this.mats.blackPlayer;
    const gunBody = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.12, 0.42), gunMat);
    const gunBarrel = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.05, 0.24), this.mats.accentRed);
    gunBarrel.position.set(0, 0.03, -0.24);
    this.weaponGroup.add(gunBody, gunBarrel);
    this.weaponGroup.position.set(0.28, -0.24, -0.48);
    camera.add(this.weaponGroup);
    scene.add(camera);

    // Sync initial camera & HUD
    camera.position.copy(this.pos);
    camera.rotation.order = 'YXZ';
    camera.rotation.set(this.pitch, this.yaw, 0);

    hud.setMode('fps_hitscan');
    this._syncHudBars();
  }

  update(dt, input, remoteState, { locked }) {
    const { camera } = this.ctx;

    // Update tracer lifetimes
    for (let i = this.tracers.length - 1; i >= 0; i--) {
      const tr = this.tracers[i];
      tr.ttl -= dt;
      if (tr.ttl <= 0) {
        this.ctx.scene.remove(tr.line);
        tr.line.geometry.dispose();
        tr.line.material.dispose();
        this.tracers.splice(i, 1);
      }
    }

    // Smooth weapon recoil recovery
    this.recoilOffset = lerp(this.recoilOffset, 0, Math.min(1, dt * 16));
    if (this.weaponGroup) {
      this.weaponGroup.position.z = -0.48 + this.recoilOffset;
    }

    // Apply remote state interpolation
    if (remoteState && typeof remoteState.x === 'number') {
      this.remoteTarget.x = clamp(remoteState.x, -ARENA_HALF, ARENA_HALF);
      this.remoteTarget.z = clamp(remoteState.z, -ARENA_HALF, ARENA_HALF);
      if (typeof remoteState.ry === 'number') this.remoteTarget.ry = remoteState.ry;
      if (typeof remoteState.rx === 'number') this.remoteTarget.rx = remoteState.rx;
    }

    if (this.remoteAvatar) {
      const alpha = Math.min(1, dt * 16);
      this.remoteAvatar.root.position.x = lerp(this.remoteAvatar.root.position.x, this.remoteTarget.x, alpha);
      this.remoteAvatar.root.position.z = lerp(this.remoteAvatar.root.position.z, this.remoteTarget.z, alpha);
      this.remoteAvatar.root.rotation.y = lerpAngle(this.remoteAvatar.root.rotation.y, this.remoteTarget.ry, alpha);
    }

    // Always allow looking around during countdown, lock movement/shooting until GO
    this.yaw -= input.lookDeltaX;
    this.pitch = clamp(this.pitch - input.lookDeltaY, -1.25, 1.25);

    if (!locked && !this.finished) {
      // Forward & Right vectors on XZ plane
      const forwardX = -Math.sin(this.yaw);
      const forwardZ = -Math.cos(this.yaw);
      const rightX = Math.cos(this.yaw);
      const rightZ = -Math.sin(this.yaw);

      // input.moveZ is -1 for W/Up (forward)
      const wishX = rightX * input.moveX + forwardX * -input.moveZ;
      const wishZ = rightZ * input.moveX + forwardZ * -input.moveZ;

      this.pos.x += wishX * MOVE_SPEED * dt;
      this.pos.z += wishZ * MOVE_SPEED * dt;

      // Arena bounds & pillar collisions
      this.pos.x = clamp(this.pos.x, -ARENA_HALF + PLAYER_RADIUS, ARENA_HALF - PLAYER_RADIUS);
      this.pos.z = clamp(this.pos.z, -ARENA_HALF + PLAYER_RADIUS, ARENA_HALF - PLAYER_RADIUS);
      for (const box of this.coverBoxes) {
        resolveCircleAABB(this.pos, PLAYER_RADIUS, box);
      }

      if (input.primaryPressed || input.primaryJustPressed) {
        this._tryShoot();
      }
    }

    camera.position.copy(this.pos);
    camera.rotation.set(this.pitch, this.yaw, 0);
  }

  _tryShoot() {
    const now = performance.now();
    if (now - this.lastShotAt < SHOT_COOLDOWN_MS) return;
    this.lastShotAt = now;
    this.recoilOffset = 0.08;

    const { camera, audio, hud, sendEvent, role } = this.ctx;
    audio.playShot();

    this.raycaster.setFromCamera(new THREE.Vector2(0, 0), camera);
    const targets = [...this.coverMeshes, this.remoteAvatar.bodyMesh, this.remoteAvatar.headMesh];
    const hits = this.raycaster.intersectObjects(targets, false);

    const origin = this.raycaster.ray.origin.clone();
    const dir = this.raycaster.ray.direction.clone();
    let endPoint = origin.clone().addScaledVector(dir, 40);
    let hitTarget = false;
    let headshot = false;

    if (hits.length > 0) {
      const first = hits[0];
      endPoint = first.point.clone();
      const hb = first.object.userData?.hitbox;
      if (hb === 'head' || hb === 'body') {
        hitTarget = true;
        headshot = hb === 'head';
      }
    }

    // Offset visual start slightly toward weapon muzzle
    const muzzle = origin.clone().add(new THREE.Vector3(0, -0.1, 0)).addScaledVector(dir, 0.5);
    this._spawnTracer(muzzle, endPoint);

    if (hitTarget) {
      hud.flashHitmarker();
      audio.playHit(headshot);
    }

    const shotPayload = {
      type: 'SHOT',
      shooterColor: this.localColor,
      ox: Number(muzzle.x.toFixed(2)),
      oy: Number(muzzle.y.toFixed(2)),
      oz: Number(muzzle.z.toFixed(2)),
      dx: Number(endPoint.x.toFixed(2)),
      dy: Number(endPoint.y.toFixed(2)),
      dz: Number(endPoint.z.toFixed(2)),
      hitTarget,
      headshot,
    };

    sendEvent(shotPayload);

    // Host is authoritative for damage confirmation
    if (role === 'host' && hitTarget) {
      this._hostApplyDamage(this.remoteColor, headshot ? 50 : 25);
    }
  }

  _hostApplyDamage(targetColor, amount) {
    if (this.finished) return;
    const nextHp = Math.max(0, (this.hp[targetColor] ?? 100) - amount);
    this.hp[targetColor] = nextHp;
    this._syncHudBars();

    this.ctx.sendEvent({
      type: 'DAMAGE',
      targetColor,
      amount,
      remainingHp: nextHp,
    });

    if (targetColor === this.localColor) {
      this.ctx.hud.flashDamage();
      this.ctx.audio.playDamage();
    }

    if (nextHp <= 0) {
      this.finished = true;
      const winnerColor = targetColor === 'w' ? 'b' : 'w';
      this.ctx.onFinish(winnerColor, 'eliminated');
    }
  }

  onNetworkEvent(event) {
    if (!event || typeof event !== 'object') return;

    if (event.type === 'SHOT') {
      const start = new THREE.Vector3(event.ox || 0, event.oy || 1.5, event.oz || 0);
      const end = new THREE.Vector3(event.dx || 0, event.dy || 1.5, event.dz || 0);
      this._spawnTracer(start, end);
      this.ctx.audio.playShot();

      // Host validates incoming guest hit
      if (this.ctx.role === 'host' && event.hitTarget && !this.finished) {
        const dmg = event.headshot ? 50 : 25;
        this._hostApplyDamage(this.localColor, dmg);
      }
    } else if (event.type === 'DAMAGE') {
      if (event.targetColor === 'w' || event.targetColor === 'b') {
        this.hp[event.targetColor] = clamp(Number(event.remainingHp) || 0, 0, 100);
        this._syncHudBars();
        if (event.targetColor === this.localColor) {
          this.ctx.hud.flashDamage();
          this.ctx.audio.playDamage();
        }
      }
    }
  }

  _spawnTracer(start, end) {
    const geo = new THREE.BufferGeometry().setFromPoints([start, end]);
    const mat = new THREE.LineBasicMaterial({ color: 0xe63946 });
    const line = new THREE.Line(geo, mat);
    this.ctx.scene.add(line);
    this.tracers.push({ line, ttl: 0.12 });
  }

  _syncHudBars() {
    const localHp = this.hp[this.localColor];
    const remoteHp = this.hp[this.remoteColor];
    this.ctx.hud.updateMeters({
      localPct: localHp,
      localText: `${localHp} HP`,
      remotePct: remoteHp,
      remoteText: `${remoteHp} HP`,
    });
  }

  getLocalState() {
    return {
      t: performance.now(),
      x: Number(this.pos.x.toFixed(3)),
      y: Number(this.pos.y.toFixed(3)),
      z: Number(this.pos.z.toFixed(3)),
      ry: Number(this.yaw.toFixed(3)),
      rx: Number(this.pitch.toFixed(3)),
      hp: this.hp[this.localColor],
    };
  }

  getTimeoutWinner(attackerColor) {
    const defenderColor = attackerColor === 'w' ? 'b' : 'w';
    if (this.hp.w > this.hp.b) return 'w';
    if (this.hp.b > this.hp.w) return 'b';
    return defenderColor;
  }

  dispose() {
    this.tracers = [];
    this.coverMeshes = [];
    this.coverBoxes = [];
    this.remoteAvatar = null;
    this.weaponGroup = null;
  }
}
