/**
 * Minigame MVP #1: Tiro Normal (FPS Arena Branca — Upgraded)
 * 48x48m architectural white arena with elevated central platform + climbable ramps,
 * archways, low cover walls, chess pillars, per-piece weapons (Pawn=Pistol, Knight=SMG,
 * Bishop=Sniper, Rook=Shotgun, Queen=Assault Rifle, King=Royal Sword), FOV 84,
 * and mobile aim-assist.
 */

import * as THREE from 'three';
import { BaseMinigame, clamp, lerp, lerpAngle, resolveCircleAABB } from './baseMinigame.js';
import { getWeaponForPiece } from '../weapons.js';
import {
  createArchway,
  createArenaMaterials,
  createChessPillar,
  createFpsAvatar,
  createLowCover,
  createSeededRng,
  createWeaponViewmodel,
} from '../whiteTheme.js';

const ARENA_HALF = 23.2;
const EYE_HEIGHT = 1.65;
const BASE_MOVE_SPEED = 9.0;
const PLAYER_RADIUS = 0.55;

// Central elevated platform & ramp geometry constants
const PLAT_HALF_X = 4.2;
const PLAT_HALF_Z = 4.2;
const PLAT_HEIGHT = 1.65;
const RAMP_LEN = 5.0; // X from 4.2 to 9.2 (right) and -4.2 to -9.2 (left)
const RAMP_HALF_Z = 2.1;

export class FpsHitscanMinigame extends BaseMinigame {
  constructor(context) {
    super(context);
    this.localColor = context.localColor;
    this.remoteColor = context.localColor === 'w' ? 'b' : 'w';

    // Determine each player's chess piece & weapon from pendingCapture
    const pending = context.pendingCapture || {};
    const attackerColor = pending.attackerColor || 'w';
    const whitePiece = attackerColor === 'w' ? (pending.attackerPiece || 'p') : (pending.defenderPiece || 'p');
    const blackPiece = attackerColor === 'b' ? (pending.attackerPiece || 'p') : (pending.defenderPiece || 'p');

    this.weapons = {
      w: getWeaponForPiece(whitePiece),
      b: getWeaponForPiece(blackPiece),
    };
    this.localWeapon = this.weapons[this.localColor];
    this.remoteWeapon = this.weapons[this.remoteColor];

    this.maxHp = {
      w: this.weapons.w.maxHp,
      b: this.weapons.b.maxHp,
    };
    this.hp = {
      w: this.maxHp.w,
      b: this.maxHp.b,
    };

    this.pos = new THREE.Vector3(0, EYE_HEIGHT, this.localColor === 'w' ? 18.5 : -18.5);
    this.yaw = this.localColor === 'w' ? 0 : Math.PI;
    this.pitch = 0;

    this.remoteTarget = {
      x: 0,
      y: EYE_HEIGHT,
      z: this.remoteColor === 'w' ? 18.5 : -18.5,
      ry: this.remoteColor === 'w' ? 0 : Math.PI,
      rx: 0,
    };

    this.lastShotAt = 0;
    this.recoilOffset = 0;
    this.swordSwing = 0;
    this.coverBoxes = [];
    this.coverMeshes = [];
    this.tracers = [];
    this.raycaster = new THREE.Raycaster();
  }

  init() {
    const { scene, camera, seed, hud } = this.ctx;
    this.mats = createArenaMaterials();

    // Wider FOV for superior spatial awareness on mobile landscape & desktop
    camera.fov = 84;
    camera.updateProjectionMatrix();

    // 48x48m White floor + architectural grid
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(50, 50), this.mats.floor);
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    scene.add(floor);

    const grid = new THREE.GridHelper(48, 48, 0x222630, 0xd8dce4);
    grid.position.y = 0.01;
    scene.add(grid);

    // Subtle red sector lines on floor for strong speed/scale feedback
    for (const zLine of [-12, 0, 12]) {
      const strip = new THREE.Mesh(new THREE.BoxGeometry(46, 0.02, 0.14), this.mats.accentRed);
      strip.position.set(0, 0.015, zLine);
      scene.add(strip);
    }

    // 4 Perimeter walls
    const wallHeight = 6.5;
    const wallSpecs = [
      [0, -24, 48, wallHeight, 0.8],
      [0, 24, 48, wallHeight, 0.8],
      [-24, 0, 0.8, wallHeight, 48],
      [24, 0, 0.8, wallHeight, 48],
    ];
    for (const [wx, wz, w, h, d] of wallSpecs) {
      const wall = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), this.mats.wall);
      wall.position.set(wx, h / 2, wz);
      wall.receiveShadow = true;
      wall.userData.isCover = true;
      scene.add(wall);
      this.coverMeshes.push(wall);
    }

    // ---- Central Elevated Platform + 2 Climbable Ramps ----
    const plat = new THREE.Mesh(
      new THREE.BoxGeometry(PLAT_HALF_X * 2, PLAT_HEIGHT, PLAT_HALF_Z * 2),
      this.mats.pillar
    );
    plat.position.set(0, PLAT_HEIGHT / 2, 0);
    plat.castShadow = true;
    plat.receiveShadow = true;
    plat.userData.isCover = true;
    scene.add(plat);
    this.coverMeshes.push(plat);

    const platTrim = new THREE.Mesh(
      new THREE.BoxGeometry(PLAT_HALF_X * 2 + 0.1, 0.14, PLAT_HALF_Z * 2 + 0.1),
      this.mats.accentRed
    );
    platTrim.position.set(0, PLAT_HEIGHT - 0.05, 0);
    scene.add(platTrim);

    // Two ramps on -X and +X sides
    const rampAngle = Math.atan2(PLAT_HEIGHT, RAMP_LEN);
    const rampHyp = Math.hypot(RAMP_LEN, PLAT_HEIGHT);
    for (const dir of [-1, 1]) {
      const ramp = new THREE.Mesh(
        new THREE.BoxGeometry(rampHyp, 0.25, RAMP_HALF_Z * 2),
        this.mats.wall
      );
      ramp.position.set(dir * (PLAT_HALF_X + RAMP_LEN / 2), PLAT_HEIGHT / 2 - 0.1, 0);
      ramp.rotation.z = -dir * rampAngle;
      ramp.receiveShadow = true;
      ramp.userData.isCover = true;
      scene.add(ramp);
      this.coverMeshes.push(ramp);
    }

    // Low cover on the central platform so players on top have tactical peek spots
    for (const zOff of [-3.4, 3.4]) {
      const topWall = new THREE.Mesh(new THREE.BoxGeometry(2.8, 1.05, 0.45), this.mats.pillar);
      topWall.position.set(0, PLAT_HEIGHT + 0.52, zOff);
      topWall.castShadow = true;
      topWall.userData.isCover = true;
      scene.add(topWall);
      this.coverMeshes.push(topWall);
    }

    // ---- Two Architectural Archways framing North/South approaches ----
    for (const zArch of [-11.5, 11.5]) {
      const arch = createArchway(0, zArch, 7.2, 4.6, this.mats);
      scene.add(arch.group);
      arch.group.traverse((c) => {
        if (c.userData?.isCover) this.coverMeshes.push(c);
      });
      this.coverBoxes.push(...arch.boxes);
    }

    // ---- Seeded Symmetric Chess Pillars & Low Tactical Walls ----
    const rng = createSeededRng(seed);
    for (let i = 0; i < 4; i++) {
      const px = (7.5 + rng() * 11.0) * (i % 2 === 0 ? 1 : -1);
      const pz = 4.5 + rng() * 11.5;
      const pw = 1.8 + rng() * 1.4;
      const pd = 1.8 + rng() * 1.4;
      const ph = 3.0 + rng() * 2.4;

      for (const sign of [1, -1]) {
        const pillar = createChessPillar(px * sign, pz * sign, pw, ph, pd, this.mats);
        scene.add(pillar);
        pillar.traverse((c) => {
          if (c.userData?.isCover) this.coverMeshes.push(c);
        });
        this.coverBoxes.push({
          minX: px * sign - pw / 2,
          maxX: px * sign + pw / 2,
          minZ: pz * sign - pd / 2,
          maxZ: pz * sign + pd / 2,
        });
      }
    }

    // Low cover walls in side lanes
    const lowWallCoords = [
      [13.5, 0, 1.2, 5.0],
      [-13.5, 0, 1.2, 5.0],
      [6.5, 14.5, 3.8, 0.9],
      [-6.5, -14.5, 3.8, 0.9],
      [-6.5, 14.5, 3.8, 0.9],
      [6.5, -14.5, 3.8, 0.9],
    ];
    for (const [lx, lz, lw, ld] of lowWallCoords) {
      const lc = createLowCover(lx, lz, lw, ld, this.mats);
      scene.add(lc.group);
      lc.group.traverse((c) => {
        if (c.userData?.isCover) this.coverMeshes.push(c);
      });
      this.coverBoxes.push(lc.box);
    }

    // Remote player avatar
    this.remoteAvatar = createFpsAvatar(this.remoteColor, this.mats);
    this.remoteAvatar.root.position.set(this.remoteTarget.x, 0, this.remoteTarget.z);
    this.remoteAvatar.root.rotation.y = this.remoteTarget.ry;
    scene.add(this.remoteAvatar.root);

    // Local piece-specific 3D viewmodel attached to camera
    this.weaponGroup = createWeaponViewmodel(this.localWeapon.piece, this.localColor, this.mats);
    this.weaponBasePos = this.weaponGroup.position.clone();
    this.weaponBaseRot = this.weaponGroup.rotation.clone();
    camera.add(this.weaponGroup);
    scene.add(camera);

    // Sync initial camera & HUD
    camera.position.copy(this.pos);
    camera.rotation.order = 'YXZ';
    camera.rotation.set(this.pitch, this.yaw, 0);

    hud.setMode('fps_hitscan');
    hud.setWeaponBadge(`${this.localWeapon.pieceLabel} • ${this.localWeapon.name.toUpperCase()}`);
    this._syncHudBars();
  }

  _getGroundHeight(x, z) {
    // On central platform
    if (Math.abs(x) <= PLAT_HALF_X && Math.abs(z) <= PLAT_HALF_Z) {
      return PLAT_HEIGHT;
    }
    // On east/west ramps
    if (Math.abs(z) <= RAMP_HALF_Z && Math.abs(x) > PLAT_HALF_X && Math.abs(x) <= PLAT_HALF_X + RAMP_LEN) {
      const t = 1 - (Math.abs(x) - PLAT_HALF_X) / RAMP_LEN;
      return clamp(t * PLAT_HEIGHT, 0, PLAT_HEIGHT);
    }
    return 0;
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

    // Smooth weapon recoil / sword swing animation
    this.recoilOffset = lerp(this.recoilOffset, 0, Math.min(1, dt * 15));
    this.swordSwing = lerp(this.swordSwing, 0, Math.min(1, dt * 12));
    if (this.weaponGroup) {
      if (this.localWeapon.melee) {
        this.weaponGroup.rotation.x = this.weaponBaseRot.x - this.swordSwing * 1.15;
        this.weaponGroup.rotation.z = this.weaponBaseRot.z + this.swordSwing * 0.65;
        this.weaponGroup.position.z = this.weaponBasePos.z - this.swordSwing * 0.22;
      } else {
        this.weaponGroup.position.z = this.weaponBasePos.z + this.recoilOffset;
      }
    }

    // Apply remote state interpolation (including Y elevation on platform/ramps!)
    if (remoteState && typeof remoteState.x === 'number') {
      this.remoteTarget.x = clamp(remoteState.x, -ARENA_HALF, ARENA_HALF);
      this.remoteTarget.y = clamp(Number(remoteState.y) || EYE_HEIGHT, EYE_HEIGHT, EYE_HEIGHT + PLAT_HEIGHT + 1);
      this.remoteTarget.z = clamp(remoteState.z, -ARENA_HALF, ARENA_HALF);
      if (typeof remoteState.ry === 'number') this.remoteTarget.ry = remoteState.ry;
      if (typeof remoteState.rx === 'number') this.remoteTarget.rx = remoteState.rx;
    }

    if (this.remoteAvatar) {
      const alpha = Math.min(1, dt * 16);
      this.remoteAvatar.root.position.x = lerp(this.remoteAvatar.root.position.x, this.remoteTarget.x, alpha);
      this.remoteAvatar.root.position.y = lerp(
        this.remoteAvatar.root.position.y,
        Math.max(0, this.remoteTarget.y - EYE_HEIGHT),
        alpha
      );
      this.remoteAvatar.root.position.z = lerp(this.remoteAvatar.root.position.z, this.remoteTarget.z, alpha);
      this.remoteAvatar.root.rotation.y = lerpAngle(this.remoteAvatar.root.rotation.y, this.remoteTarget.ry, alpha);
    }

    // Camera look
    this.yaw -= input.lookDeltaX;
    this.pitch = clamp(this.pitch - input.lookDeltaY, -1.25, 1.25);

    // Subtle mobile aim assist when crosshair is near opponent
    if (input.isTouch && !locked && !this.finished && this.remoteAvatar) {
      this._applyMobileAimAssist(dt);
    }

    if (!locked && !this.finished) {
      const speed = BASE_MOVE_SPEED * (this.localWeapon.moveMult || 1.0);
      const forwardX = -Math.sin(this.yaw);
      const forwardZ = -Math.cos(this.yaw);
      const rightX = Math.cos(this.yaw);
      const rightZ = -Math.sin(this.yaw);

      const wishX = rightX * input.moveX + forwardX * -input.moveZ;
      const wishZ = rightZ * input.moveX + forwardZ * -input.moveZ;

      const prevX = this.pos.x;
      const prevZ = this.pos.z;
      const prevGround = this._getGroundHeight(prevX, prevZ);

      this.pos.x += wishX * speed * dt;
      this.pos.z += wishZ * speed * dt;

      // Prevent stepping up sheer north/south sides of central platform (must use ramps!)
      const nextGround = this._getGroundHeight(this.pos.x, this.pos.z);
      if (nextGround - prevGround > 0.55) {
        // Block step-up on steep face
        this.pos.x = prevX;
        this.pos.z = prevZ;
      }

      // Arena bounds & pillar collisions
      this.pos.x = clamp(this.pos.x, -ARENA_HALF + PLAYER_RADIUS, ARENA_HALF - PLAYER_RADIUS);
      this.pos.z = clamp(this.pos.z, -ARENA_HALF + PLAYER_RADIUS, ARENA_HALF - PLAYER_RADIUS);
      for (const box of this.coverBoxes) {
        resolveCircleAABB(this.pos, PLAYER_RADIUS, box);
      }

      const groundY = this._getGroundHeight(this.pos.x, this.pos.z);
      this.pos.y = lerp(this.pos.y, groundY + EYE_HEIGHT, Math.min(1, dt * 18));

      const wantsFire = this.localWeapon.auto
        ? input.primaryPressed || input.primaryJustPressed
        : input.primaryJustPressed || (input.isTouch && input.primaryPressed);

      if (wantsFire) {
        this._tryAttack();
      }
    }

    camera.position.copy(this.pos);
    camera.rotation.set(this.pitch, this.yaw, 0);
  }

  _applyMobileAimAssist(dt) {
    const targetPos = this.remoteAvatar.root.position.clone().add(new THREE.Vector3(0, 1.2, 0));
    const toTarget = targetPos.sub(this.pos);
    const dist = toTarget.length();
    if (dist < 1 || dist > 38) return;

    const desiredYaw = Math.atan2(-toTarget.x, -toTarget.z);
    let yawDiff = ((desiredYaw - this.yaw + Math.PI) % (Math.PI * 2)) - Math.PI;
    if (yawDiff < -Math.PI) yawDiff += Math.PI * 2;

    const horizDist = Math.hypot(toTarget.x, toTarget.z);
    const desiredPitch = Math.atan2(toTarget.y, horizDist);
    const pitchDiff = desiredPitch - this.pitch;

    // Gentle pull only inside a narrow ~7 degree cone
    if (Math.abs(yawDiff) < 0.13 && Math.abs(pitchDiff) < 0.11) {
      this.yaw += yawDiff * Math.min(1, dt * 5.5);
      this.pitch = clamp(this.pitch + pitchDiff * Math.min(1, dt * 4.5), -1.25, 1.25);
    }
  }

  _tryAttack() {
    const now = performance.now();
    if (now - this.lastShotAt < this.localWeapon.cooldownMs) return;
    this.lastShotAt = now;

    const { camera, audio, hud, sendEvent, role } = this.ctx;
    audio.playWeaponSound(this.localWeapon.sound);

    if (this.localWeapon.melee) {
      this._performSwordSlash();
      return;
    }

    this.recoilOffset = this.localWeapon.sound === 'sniper' || this.localWeapon.sound === 'shotgun' ? 0.14 : 0.07;

    const targets = [...this.coverMeshes, this.remoteAvatar.bodyMesh, this.remoteAvatar.headMesh];
    const pellets = this.localWeapon.pellets || 1;
    const spread = this.localWeapon.spread || 0;
    let totalDamage = 0;
    let anyHit = false;
    let anyHeadshot = false;
    let mainEnd = null;
    let mainMuzzle = null;

    for (let p = 0; p < pellets; p++) {
      const sx = (Math.random() - 0.5) * 2 * spread;
      const sy = (Math.random() - 0.5) * 2 * spread;
      this.raycaster.setFromCamera(new THREE.Vector2(sx, sy), camera);
      this.raycaster.far = this.localWeapon.range || 60;

      const origin = this.raycaster.ray.origin.clone();
      const dir = this.raycaster.ray.direction.clone();
      let endPoint = origin.clone().addScaledVector(dir, this.raycaster.far);

      const hits = this.raycaster.intersectObjects(targets, false);
      if (hits.length > 0) {
        const first = hits[0];
        endPoint = first.point.clone();
        const hb = first.object.userData?.hitbox;
        if (hb === 'head') {
          anyHit = true;
          anyHeadshot = true;
          totalDamage += this.localWeapon.headshotDamage;
        } else if (hb === 'body') {
          anyHit = true;
          totalDamage += this.localWeapon.damage;
        }
      }

      const muzzle = origin.clone().add(new THREE.Vector3(0, -0.1, 0)).addScaledVector(dir, 0.55);
      this._spawnTracer(muzzle, endPoint, this.localWeapon.sound === 'sniper' ? 0.22 : 0.11);
      if (!mainEnd) {
        mainEnd = endPoint;
        mainMuzzle = muzzle;
      }
    }

    if (anyHit) {
      hud.flashHitmarker();
      audio.playHit(anyHeadshot);
    }

    sendEvent({
      type: 'SHOT',
      shooterColor: this.localColor,
      sound: this.localWeapon.sound,
      ox: Number(mainMuzzle.x.toFixed(2)),
      oy: Number(mainMuzzle.y.toFixed(2)),
      oz: Number(mainMuzzle.z.toFixed(2)),
      dx: Number(mainEnd.x.toFixed(2)),
      dy: Number(mainEnd.y.toFixed(2)),
      dz: Number(mainEnd.z.toFixed(2)),
      hitTarget: anyHit,
      headshot: anyHeadshot,
      damage: totalDamage,
    });

    if (role === 'host' && anyHit && totalDamage > 0) {
      this._hostApplyDamage(this.remoteColor, totalDamage);
    }
  }

  _performSwordSlash() {
    const { camera, audio, hud, sendEvent, role } = this.ctx;
    this.swordSwing = 1.0;

    // Visual slash arc in front of player
    const forward = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion);
    const right = new THREE.Vector3(1, 0, 0).applyQuaternion(camera.quaternion);
    const slashStart = this.pos.clone().addScaledVector(forward, 1.4).addScaledVector(right, -0.9);
    const slashEnd = this.pos.clone().addScaledVector(forward, 2.1).addScaledVector(right, 0.9);
    this._spawnTracer(slashStart, slashEnd, 0.16);

    // Cone distance check against remote avatar
    const enemyCenter = this.remoteAvatar.root.position.clone().add(new THREE.Vector3(0, 1.15, 0));
    const toEnemy = enemyCenter.sub(this.pos);
    const dist = toEnemy.length();
    let hitTarget = false;

    if (dist <= this.localWeapon.range) {
      const dirToEnemy = toEnemy.normalize();
      const dot = forward.dot(dirToEnemy);
      if (dot > 0.45) {
        // Ensure no wall blocks the slash
        this.raycaster.set(this.pos, dirToEnemy);
        this.raycaster.far = dist;
        const wallHits = this.raycaster.intersectObjects(this.coverMeshes, false);
        if (wallHits.length === 0) {
          hitTarget = true;
        }
      }
    }

    const dmg = hitTarget ? this.localWeapon.damage : 0;
    if (hitTarget) {
      hud.flashHitmarker();
      audio.playHit(true);
    }

    sendEvent({
      type: 'SHOT',
      shooterColor: this.localColor,
      sound: 'sword',
      ox: Number(slashStart.x.toFixed(2)),
      oy: Number(slashStart.y.toFixed(2)),
      oz: Number(slashStart.z.toFixed(2)),
      dx: Number(slashEnd.x.toFixed(2)),
      dy: Number(slashEnd.y.toFixed(2)),
      dz: Number(slashEnd.z.toFixed(2)),
      hitTarget,
      headshot: false,
      damage: dmg,
    });

    if (role === 'host' && hitTarget) {
      this._hostApplyDamage(this.remoteColor, dmg);
    }
  }

  _hostApplyDamage(targetColor, amount) {
    if (this.finished) return;
    const clampedAmt = clamp(Number(amount) || 25, 1, 120);
    const nextHp = Math.max(0, (this.hp[targetColor] ?? this.maxHp[targetColor]) - clampedAmt);
    this.hp[targetColor] = nextHp;
    this._syncHudBars();

    this.ctx.sendEvent({
      type: 'DAMAGE',
      targetColor,
      amount: clampedAmt,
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
      this._spawnTracer(start, end, event.sound === 'sniper' ? 0.22 : 0.12);
      this.ctx.audio.playWeaponSound(event.sound || 'pistol');

      if (this.ctx.role === 'host' && event.hitTarget && !this.finished) {
        const dmg = typeof event.damage === 'number' && event.damage > 0
          ? event.damage
          : event.headshot
            ? this.remoteWeapon.headshotDamage
            : this.remoteWeapon.damage;
        this._hostApplyDamage(this.localColor, dmg);
      }
    } else if (event.type === 'DAMAGE') {
      if (event.targetColor === 'w' || event.targetColor === 'b') {
        this.hp[event.targetColor] = clamp(Number(event.remainingHp) || 0, 0, this.maxHp[event.targetColor]);
        this._syncHudBars();
        if (event.targetColor === this.localColor) {
          this.ctx.hud.flashDamage();
          this.ctx.audio.playDamage();
        }
      }
    }
  }

  _spawnTracer(start, end, ttl = 0.12) {
    const geo = new THREE.BufferGeometry().setFromPoints([start, end]);
    const mat = new THREE.LineBasicMaterial({ color: 0xe63946 });
    const line = new THREE.Line(geo, mat);
    this.ctx.scene.add(line);
    this.tracers.push({ line, ttl });
  }

  _syncHudBars() {
    const localHp = this.hp[this.localColor];
    const localMax = this.maxHp[this.localColor];
    const remoteHp = this.hp[this.remoteColor];
    const remoteMax = this.maxHp[this.remoteColor];
    this.ctx.hud.updateMeters({
      localPct: (localHp / localMax) * 100,
      localText: `${localHp} HP`,
      remotePct: (remoteHp / remoteMax) * 100,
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
    const wPct = this.hp.w / this.maxHp.w;
    const bPct = this.hp.b / this.maxHp.b;
    if (wPct > bPct) return 'w';
    if (bPct > wPct) return 'b';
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
