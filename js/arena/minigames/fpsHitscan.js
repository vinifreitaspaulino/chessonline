/**
 * Minigame MVP #1: Tiro Normal (FPS Arena Branca — 72x72m Tactical Edition)
 * 72x72m architectural white arena with central elevated citadel + 2 ramps,
 * 2 side elevated sniper decks + ramps, 4 archways, low cover walls, chess pillars,
 * per-piece weapons with ADS zoom / Sniper scope, SMG long-range spread & falloff,
 * FOV 84, and mobile aim-assist.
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

const ARENA_HALF = 35.0;
const EYE_HEIGHT = 1.65;
const BASE_MOVE_SPEED = 9.4;
const PLAYER_RADIUS = 0.55;
const BASE_FOV = 84;

// Central citadel platform & east/west ramps
const PLAT_HALF_X = 5.0;
const PLAT_HALF_Z = 5.0;
const PLAT_HEIGHT = 1.85;
const RAMP_LEN = 5.8;
const RAMP_HALF_Z = 2.4;

// Side elevated flank decks at x = +/- 23, z = 0
const SIDE_DECK_X = 23.0;
const SIDE_DECK_HALF_X = 3.2;
const SIDE_DECK_HALF_Z = 4.2;
const SIDE_DECK_H = 1.55;
const SIDE_RAMP_LEN = 4.8;
const SIDE_RAMP_HALF_X = 2.2;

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

    this.pos = new THREE.Vector3(0, EYE_HEIGHT, this.localColor === 'w' ? 27.5 : -27.5);
    this.yaw = this.localColor === 'w' ? 0 : Math.PI;
    this.pitch = 0;

    this.remoteTarget = {
      x: 0,
      y: EYE_HEIGHT,
      z: this.remoteColor === 'w' ? 27.5 : -27.5,
      ry: this.remoteColor === 'w' ? 0 : Math.PI,
      rx: 0,
    };

    this.lastShotAt = 0;
    this.recoilOffset = 0;
    this.swordSwing = 0;
    this.isAiming = false;
    this.burstHeat = 0;
    this.magSize = this.localWeapon.magSize || 0;
    this.ammo = this.magSize;
    this.reloading = false;
    this.reloadLeft = 0;
    this.sniperHolding = false;
    this.coverBoxes = [];
    this.coverMeshes = [];
    this.tracers = [];
    this.raycaster = new THREE.Raycaster();
  }

  init() {
    const { scene, camera, seed, hud } = this.ctx;
    this.mats = createArenaMaterials();

    camera.fov = BASE_FOV;
    camera.updateProjectionMatrix();

    // 72x72m White floor + architectural grid
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(74, 74), this.mats.floor);
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    scene.add(floor);

    const grid = new THREE.GridHelper(72, 72, 0x222630, 0xd8dce4);
    grid.position.y = 0.01;
    scene.add(grid);

    // Subtle red sector lines on floor for strong speed/scale feedback
    for (const zLine of [-18, 0, 18]) {
      const strip = new THREE.Mesh(new THREE.BoxGeometry(70, 0.02, 0.16), this.mats.accentRed);
      strip.position.set(0, 0.015, zLine);
      scene.add(strip);
    }

    // 4 Perimeter walls
    const wallHeight = 7.5;
    const wallSpecs = [
      [0, -36, 72, wallHeight, 0.9],
      [0, 36, 72, wallHeight, 0.9],
      [-36, 0, 0.9, wallHeight, 72],
      [36, 0, 0.9, wallHeight, 72],
    ];
    for (const [wx, wz, w, h, d] of wallSpecs) {
      const wall = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), this.mats.wall);
      wall.position.set(wx, h / 2, wz);
      wall.receiveShadow = true;
      wall.userData.isCover = true;
      scene.add(wall);
      this.coverMeshes.push(wall);
    }

    // ---- Central Elevated Citadel + 2 Wide Climbable Ramps ----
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
      new THREE.BoxGeometry(PLAT_HALF_X * 2 + 0.12, 0.14, PLAT_HALF_Z * 2 + 0.12),
      this.mats.accentRed
    );
    platTrim.position.set(0, PLAT_HEIGHT - 0.05, 0);
    scene.add(platTrim);

    const rampAngle = Math.atan2(PLAT_HEIGHT, RAMP_LEN);
    const rampHyp = Math.hypot(RAMP_LEN, PLAT_HEIGHT);
    for (const dir of [-1, 1]) {
      const ramp = new THREE.Mesh(
        new THREE.BoxGeometry(rampHyp, 0.26, RAMP_HALF_Z * 2),
        this.mats.wall
      );
      ramp.position.set(dir * (PLAT_HALF_X + RAMP_LEN / 2), PLAT_HEIGHT / 2 - 0.1, 0);
      ramp.rotation.z = -dir * rampAngle;
      ramp.receiveShadow = true;
      ramp.userData.isCover = true;
      scene.add(ramp);
      this.coverMeshes.push(ramp);
    }

    // Tactical chest-high cover on central citadel
    for (const zOff of [-4.2, 4.2]) {
      const topWall = new THREE.Mesh(new THREE.BoxGeometry(3.4, 1.05, 0.5), this.mats.pillar);
      topWall.position.set(0, PLAT_HEIGHT + 0.52, zOff);
      topWall.castShadow = true;
      topWall.userData.isCover = true;
      scene.add(topWall);
      this.coverMeshes.push(topWall);
    }

    // ---- Two Elevated Side Flank Decks (East & West) + North/South Ramps ----
    const sideRampAngle = Math.atan2(SIDE_DECK_H, SIDE_RAMP_LEN);
    const sideRampHyp = Math.hypot(SIDE_RAMP_LEN, SIDE_DECK_H);
    for (const side of [-1, 1]) {
      const sx = side * SIDE_DECK_X;
      const deck = new THREE.Mesh(
        new THREE.BoxGeometry(SIDE_DECK_HALF_X * 2, SIDE_DECK_H, SIDE_DECK_HALF_Z * 2),
        this.mats.pillar
      );
      deck.position.set(sx, SIDE_DECK_H / 2, 0);
      deck.castShadow = true;
      deck.receiveShadow = true;
      deck.userData.isCover = true;
      scene.add(deck);
      this.coverMeshes.push(deck);

      const deckTrim = new THREE.Mesh(
        new THREE.BoxGeometry(SIDE_DECK_HALF_X * 2 + 0.1, 0.12, SIDE_DECK_HALF_Z * 2 + 0.1),
        this.mats.pillarEdge
      );
      deckTrim.position.set(sx, SIDE_DECK_H - 0.04, 0);
      scene.add(deckTrim);

      for (const zDir of [-1, 1]) {
        const sRamp = new THREE.Mesh(
          new THREE.BoxGeometry(SIDE_RAMP_HALF_X * 2, 0.24, sideRampHyp),
          this.mats.wall
        );
        sRamp.position.set(sx, SIDE_DECK_H / 2 - 0.1, zDir * (SIDE_DECK_HALF_Z + SIDE_RAMP_LEN / 2));
        sRamp.rotation.x = zDir * sideRampAngle;
        sRamp.receiveShadow = true;
        sRamp.userData.isCover = true;
        scene.add(sRamp);
        this.coverMeshes.push(sRamp);
      }
    }

    // ---- Architectural Archways framing North/South approaches ----
    for (const zArch of [-16.5, 16.5]) {
      const arch = createArchway(0, zArch, 8.2, 5.2, this.mats);
      scene.add(arch.group);
      arch.group.traverse((c) => {
        if (c.userData?.isCover) this.coverMeshes.push(c);
      });
      this.coverBoxes.push(...arch.boxes);
    }

    // ---- Seeded Symmetric Chess Pillars across the 72x72m Arena ----
    const rng = createSeededRng(seed);
    for (let i = 0; i < 6; i++) {
      const px = (8.5 + rng() * 19.5) * (i % 2 === 0 ? 1 : -1);
      const pz = 6.5 + rng() * 17.5;
      // Keep side decks clear
      if (Math.abs(Math.abs(px) - SIDE_DECK_X) < 5.5 && Math.abs(pz) < 10.5) continue;

      const pw = 2.0 + rng() * 1.6;
      const pd = 2.0 + rng() * 1.6;
      const ph = 3.2 + rng() * 2.8;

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

    // Low tactical cover walls in key lanes
    const lowWallCoords = [
      [14.5, 0, 1.2, 5.6],
      [-14.5, 0, 1.2, 5.6],
      [9.5, 21.5, 4.4, 0.9],
      [-9.5, -21.5, 4.4, 0.9],
      [-9.5, 21.5, 4.4, 0.9],
      [9.5, -21.5, 4.4, 0.9],
      [25.5, 16.5, 4.2, 1.0],
      [-25.5, -16.5, 4.2, 1.0],
    ];
    for (const [lx, lz, lw, ld] of lowWallCoords) {
      const lc = createLowCover(lx, lz, lw, ld, this.mats);
      scene.add(lc.group);
      lc.group.traverse((c) => {
        if (c.userData?.isCover) this.coverMeshes.push(c);
      });
      this.coverBoxes.push(lc.box);
    }

    // Remote player 3D chess piece avatar with their equipped skin!
    const remotePiece = this.remoteWeapon.piece || 'p';
    const remoteSkin = this.ctx.skins?.[this.remoteColor]?.[remotePiece] || 'classic';
    const localSkin = this.ctx.skins?.[this.localColor]?.[this.localWeapon.piece] || 'classic';

    this.remoteAvatar = createFpsAvatar(this.remoteColor, this.mats, remotePiece, remoteSkin);
    this.remoteAvatar.root.position.set(this.remoteTarget.x, 0, this.remoteTarget.z);
    this.remoteAvatar.root.rotation.y = this.remoteTarget.ry;
    scene.add(this.remoteAvatar.root);

    // Local piece-specific 3D viewmodel with local player's equipped skin
    this.weaponGroup = createWeaponViewmodel(this.localWeapon.piece, this.localColor, this.mats, localSkin);
    this.weaponBasePos = this.weaponGroup.position.clone();
    this.weaponBaseRot = this.weaponGroup.rotation.clone();
    camera.add(this.weaponGroup);
    scene.add(camera);

    // Sync initial camera & HUD
    camera.position.copy(this.pos);
    camera.rotation.order = 'YXZ';
    camera.rotation.set(this.pitch, this.yaw, 0);

    hud.setMode('fps_hitscan');
    this._syncWeaponBadge();
    this._syncHudBars();
  }

  _syncWeaponBadge() {
    const w = this.localWeapon;
    let text = `${w.pieceLabel} • ${w.name.toUpperCase()}`;
    if (!w.melee && this.magSize > 0) {
      text += this.reloading ? ' • RECARREGANDO...' : ` • ${this.ammo}/${this.magSize}`;
    }
    this.ctx.hud.setWeaponBadge(text, w.spread >= 0.045, w.melee);
  }

  _startReload() {
    if (this.localWeapon.melee || this.reloading || this.magSize <= 0) return;
    this.reloading = true;
    this.reloadLeft = (this.localWeapon.reloadMs || 1300) / 1000;
    this.sniperHolding = false;
    this.ctx.audio.playReload(false);
    this._syncWeaponBadge();
  }

  _getGroundHeight(x, z) {
    // Central citadel
    if (Math.abs(x) <= PLAT_HALF_X && Math.abs(z) <= PLAT_HALF_Z) {
      return PLAT_HEIGHT;
    }
    // Central east/west ramps
    if (Math.abs(z) <= RAMP_HALF_Z && Math.abs(x) > PLAT_HALF_X && Math.abs(x) <= PLAT_HALF_X + RAMP_LEN) {
      const t = 1 - (Math.abs(x) - PLAT_HALF_X) / RAMP_LEN;
      return clamp(t * PLAT_HEIGHT, 0, PLAT_HEIGHT);
    }
    // Side elevated decks (East & West)
    const distFromSideX = Math.abs(Math.abs(x) - SIDE_DECK_X);
    if (distFromSideX <= SIDE_DECK_HALF_X && Math.abs(z) <= SIDE_DECK_HALF_Z) {
      return SIDE_DECK_H;
    }
    // Side deck north/south ramps
    if (
      distFromSideX <= SIDE_RAMP_HALF_X &&
      Math.abs(z) > SIDE_DECK_HALF_Z &&
      Math.abs(z) <= SIDE_DECK_HALF_Z + SIDE_RAMP_LEN
    ) {
      const t = 1 - (Math.abs(z) - SIDE_DECK_HALF_Z) / SIDE_RAMP_LEN;
      return clamp(t * SIDE_DECK_H, 0, SIDE_DECK_H);
    }
    return 0;
  }

  update(dt, input, remoteState, { locked }) {
    const { camera, hud } = this.ctx;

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

    // Decay burst spread heat
    this.burstHeat = Math.max(0, this.burstHeat - dt * 1.8);

    // ---- Reload Progress & Manual Reload ----
    if (!locked && !this.finished && !this.localWeapon.melee) {
      if (input.reloadJustPressed && !this.reloading && this.ammo < this.magSize) {
        this._startReload();
      }
      if (this.reloading) {
        this.reloadLeft -= dt;
        if (this.reloadLeft <= 0) {
          this.reloading = false;
          this.reloadLeft = 0;
          this.ammo = this.magSize;
          this.ctx.audio.playReload(true);
          this._syncWeaponBadge();
        }
      }
    }

    // ---- COD Mobile Auto-ADS State Machine ----
    // 1. While reloading -> ADS is ALWAYS deactivated (even if fire is still held)
    // 2. While holding fire (and not reloading, with ammo > 0) -> ADS activates automatically
    // 3. On releasing fire -> ADS deactivates automatically (and Sniper fires on release!)
    const canAim = !this.localWeapon.melee && !this.finished && !this.reloading;
    let shouldFireOnRelease = false;

    if (this.localWeapon.fireOnRelease && !locked && canAim) {
      if (input.primaryPressed && this.ammo > 0) {
        this.sniperHolding = true;
      } else if (input.primaryJustReleased && this.sniperHolding) {
        this.sniperHolding = false;
        shouldFireOnRelease = true;
      } else if (!input.primaryPressed) {
        this.sniperHolding = false;
      }
    } else {
      this.sniperHolding = false;
    }

    const autoAdsFromFire = canAim && !locked && input.primaryPressed && this.ammo > 0;
    const aimingNow = canAim && !input.primaryJustReleased && (autoAdsFromFire || Boolean(input.aiming));

    if (aimingNow !== this.isAiming) {
      this.isAiming = aimingNow;
      hud.setAdsState(aimingNow, Boolean(this.localWeapon.hasScope));
      if (this.weaponGroup && this.localWeapon.hasScope) {
        this.weaponGroup.visible = !aimingNow;
      }
    }

    const targetFov = aimingNow ? (this.localWeapon.adsFov || 58) : BASE_FOV;
    if (Math.abs(camera.fov - targetFov) > 0.15) {
      camera.fov = lerp(camera.fov, targetFov, Math.min(1, dt * 15));
      camera.updateProjectionMatrix();
    }

    // Smooth weapon recoil / ADS centering / reload dip / sword swing animation
    this.recoilOffset = lerp(this.recoilOffset, 0, Math.min(1, dt * 15));
    this.swordSwing = lerp(this.swordSwing, 0, Math.min(1, dt * 12));
    if (this.weaponGroup) {
      if (this.localWeapon.melee) {
        this.weaponGroup.rotation.x = this.weaponBaseRot.x - this.swordSwing * 1.15;
        this.weaponGroup.rotation.z = this.weaponBaseRot.z + this.swordSwing * 0.65;
        this.weaponGroup.position.z = this.weaponBasePos.z - this.swordSwing * 0.22;
      } else {
        const targetX = aimingNow ? 0.08 : this.weaponBasePos.x;
        const targetY = this.reloading
          ? this.weaponBasePos.y - 0.16
          : aimingNow
            ? this.weaponBasePos.y + 0.05
            : this.weaponBasePos.y;
        this.weaponGroup.position.x = lerp(this.weaponGroup.position.x, targetX, Math.min(1, dt * 14));
        this.weaponGroup.position.y = lerp(this.weaponGroup.position.y, targetY, Math.min(1, dt * 14));
        this.weaponGroup.position.z = this.weaponBasePos.z + this.recoilOffset;
      }
    }

    // Apply remote state interpolation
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

    // Camera look (extra fine precision when Sniper scope is active)
    const scopeLookScale = aimingNow && this.localWeapon.hasScope ? 0.58 : 1.0;
    this.yaw -= input.lookDeltaX * scopeLookScale;
    this.pitch = clamp(this.pitch - input.lookDeltaY * scopeLookScale, -1.25, 1.25);

    // Optional aim assist (Mobile / Gamepad) — ONLY when enabled AND opponent is in clear Line of Sight!
    if (
      input.aimAssistEnabled &&
      (input.isTouch || input.gpConnected) &&
      !locked &&
      !this.finished &&
      this.remoteAvatar
    ) {
      this._applyMobileAimAssist(dt);
    }

    if (!locked && !this.finished) {
      const adsMoveMult = aimingNow ? 0.74 : 1.0;
      const speed = BASE_MOVE_SPEED * (this.localWeapon.moveMult || 1.0) * adsMoveMult;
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

      const nextGround = this._getGroundHeight(this.pos.x, this.pos.z);
      if (nextGround - prevGround > 0.55) {
        this.pos.x = prevX;
        this.pos.z = prevZ;
      }

      this.pos.x = clamp(this.pos.x, -ARENA_HALF + PLAYER_RADIUS, ARENA_HALF - PLAYER_RADIUS);
      this.pos.z = clamp(this.pos.z, -ARENA_HALF + PLAYER_RADIUS, ARENA_HALF - PLAYER_RADIUS);
      for (const box of this.coverBoxes) {
        resolveCircleAABB(this.pos, PLAYER_RADIUS, box);
      }

      const groundY = this._getGroundHeight(this.pos.x, this.pos.z);
      this.pos.y = lerp(this.pos.y, groundY + EYE_HEIGHT, Math.min(1, dt * 18));

      // Trigger fire according to weapon type
      if (this.localWeapon.melee) {
        if (input.primaryPressed || input.primaryJustPressed) {
          this._tryAttack(false);
        }
      } else if (this.localWeapon.fireOnRelease) {
        if (shouldFireOnRelease) {
          this._tryAttack(true); // Sniper fires with full ADS precision on release!
        }
      } else if (!this.reloading) {
        if (input.primaryPressed || input.primaryJustPressed) {
          this._tryAttack(aimingNow);
        }
      }
    }

    camera.position.copy(this.pos);
    camera.rotation.set(this.pitch, this.yaw, 0);
  }

  _hasLineOfSight(worldPoint) {
    const dir = worldPoint.clone().sub(this.pos);
    const dist = dir.length();
    if (dist <= 0.4) return true;
    dir.divideScalar(dist);
    this.raycaster.set(this.pos, dir);
    this.raycaster.near = 0.25;
    this.raycaster.far = Math.max(0.3, dist - 0.35);
    const hits = this.raycaster.intersectObjects(this.coverMeshes, false);
    return hits.length === 0;
  }

  _applyMobileAimAssist(dt) {
    const chestPos = this.remoteAvatar.root.position.clone().add(new THREE.Vector3(0, 1.2, 0));
    const headPos = this.remoteAvatar.root.position.clone().add(new THREE.Vector3(0, 1.68, 0));

    // Never pull aim when opponent is hidden behind boxes, pillars, or walls!
    let targetPos = null;
    if (this._hasLineOfSight(chestPos)) {
      targetPos = chestPos;
    } else if (this._hasLineOfSight(headPos)) {
      targetPos = headPos;
    }
    if (!targetPos) return;

    const toTarget = targetPos.sub(this.pos);
    const dist = toTarget.length();
    if (dist < 1 || dist > 55) return;

    const desiredYaw = Math.atan2(-toTarget.x, -toTarget.z);
    let yawDiff = ((desiredYaw - this.yaw + Math.PI) % (Math.PI * 2)) - Math.PI;
    if (yawDiff < -Math.PI) yawDiff += Math.PI * 2;

    const horizDist = Math.hypot(toTarget.x, toTarget.z);
    const desiredPitch = Math.atan2(toTarget.y, horizDist);
    const pitchDiff = desiredPitch - this.pitch;

    const coneYaw = this.isAiming ? 0.09 : 0.13;
    if (Math.abs(yawDiff) < coneYaw && Math.abs(pitchDiff) < 0.11) {
      this.yaw += yawDiff * Math.min(1, dt * 5.2);
      this.pitch = clamp(this.pitch + pitchDiff * Math.min(1, dt * 4.2), -1.25, 1.25);
    }
  }

  _tryAttack(useAdsAccuracy = false) {
    const now = performance.now();
    if (now - this.lastShotAt < this.localWeapon.cooldownMs) return;

    if (!this.localWeapon.melee && this.magSize > 0) {
      if (this.reloading) return;
      if (this.ammo <= 0) {
        this._startReload();
        return;
      }
      this.ammo -= 1;
      this._syncWeaponBadge();
    }

    this.lastShotAt = now;

    const { camera, audio, hud, sendEvent, role } = this.ctx;
    audio.playWeaponSound(this.localWeapon.sound);

    if (this.localWeapon.melee) {
      this._performSwordSlash();
      return;
    }

    this.recoilOffset = this.localWeapon.sound === 'sniper' || this.localWeapon.sound === 'shotgun' ? 0.14 : 0.07;
    this.burstHeat = Math.min(1.0, this.burstHeat + (this.localWeapon.auto ? 0.22 : 0.1));

    const targets = [...this.coverMeshes, this.remoteAvatar.bodyMesh, this.remoteAvatar.headMesh];
    const pellets = this.localWeapon.pellets || 1;
    const baseSpread = this.localWeapon.spread || 0;
    const adsMult = useAdsAccuracy ? (this.localWeapon.adsSpreadMult ?? 0.35) : 1.0;
    const effectiveSpread = baseSpread * adsMult * (1 + this.burstHeat * 0.75);

    let totalDamage = 0;
    let anyHit = false;
    let anyHeadshot = false;
    let mainEnd = null;
    let mainMuzzle = null;

    for (let p = 0; p < pellets; p++) {
      const sx = (Math.random() - 0.5) * 2 * effectiveSpread;
      const sy = (Math.random() - 0.5) * 2 * effectiveSpread;
      this.raycaster.setFromCamera(new THREE.Vector2(sx, sy), camera);
      this.raycaster.far = this.localWeapon.range || 75;

      const origin = this.raycaster.ray.origin.clone();
      const dir = this.raycaster.ray.direction.clone();
      let endPoint = origin.clone().addScaledVector(dir, this.raycaster.far);

      const hits = this.raycaster.intersectObjects(targets, false);
      if (hits.length > 0) {
        const first = hits[0];
        endPoint = first.point.clone();
        const hb = first.object.userData?.hitbox;
        if (hb === 'head' || hb === 'body') {
          anyHit = true;
          if (hb === 'head') anyHeadshot = true;

          const hitDist = first.distance || 1;
          const fStart = this.localWeapon.falloffStart || 30;
          const fMin = this.localWeapon.falloffMinMult || 0.75;
          let falloff = 1.0;
          if (hitDist > fStart) {
            falloff = clamp(1 - ((hitDist - fStart) / 32) * (1 - fMin), fMin, 1.0);
          }

          const rawDmg = hb === 'head' ? this.localWeapon.headshotDamage : this.localWeapon.damage;
          totalDamage += Math.max(1, Math.round(rawDmg * falloff));
        }
      }

      const muzzle = origin.clone().add(new THREE.Vector3(0, -0.1, 0)).addScaledVector(dir, 0.55);
      this._spawnTracer(muzzle, endPoint, this.localWeapon.sound === 'sniper' ? 0.24 : 0.11);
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

    // Auto-reload immediately when magazine empties (deactivating ADS until reloaded!)
    if (this.magSize > 0 && this.ammo <= 0) {
      this._startReload();
    }
  }

  _performSwordSlash() {
    const { camera, audio, hud, sendEvent, role } = this.ctx;
    this.swordSwing = 1.0;

    const forward = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion);
    const right = new THREE.Vector3(1, 0, 0).applyQuaternion(camera.quaternion);
    const slashStart = this.pos.clone().addScaledVector(forward, 1.4).addScaledVector(right, -0.9);
    const slashEnd = this.pos.clone().addScaledVector(forward, 2.1).addScaledVector(right, 0.9);
    this._spawnTracer(slashStart, slashEnd, 0.16);

    const enemyCenter = this.remoteAvatar.root.position.clone().add(new THREE.Vector3(0, 1.15, 0));
    const toEnemy = enemyCenter.sub(this.pos);
    const dist = toEnemy.length();
    let hitTarget = false;

    if (dist <= this.localWeapon.range) {
      const dirToEnemy = toEnemy.normalize();
      const dot = forward.dot(dirToEnemy);
      if (dot > 0.45) {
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
      this._spawnTracer(start, end, event.sound === 'sniper' ? 0.24 : 0.12);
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
    this.ctx.hud?.setAdsState(false, false);
    this.tracers = [];
    this.coverMeshes = [];
    this.coverBoxes = [];
    this.remoteAvatar = null;
    this.weaponGroup = null;
  }
}
