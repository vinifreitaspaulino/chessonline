/**
 * Minigame #3: Tiro com Arco (Archery)
 * 56x56m white obelisk arena, hold-to-draw bow tension, deterministic parabolic arrows,
 * 100 HP (50 body / 100 full-draw headshot), synchronized over P2P.
 */

import * as THREE from 'three';
import { BaseMinigame, clamp, lerp, lerpAngle, resolveCircleAABB } from './baseMinigame.js';
import {
  createArenaMaterials,
  createChessPillar,
  createFpsAvatar,
  createSeededRng,
  createSkinMaterials3D,
} from '../whiteTheme.js';

const ARENA_HALF = 27.0;
const EYE_HEIGHT = 1.65;
const MOVE_SPEED = 8.4;
const GRAVITY = -14.0;
const MAX_ARROWS = 12;

export class ArcheryMinigame extends BaseMinigame {
  constructor(context) {
    super(context);
    this.localColor = context.localColor;
    this.remoteColor = context.localColor === 'w' ? 'b' : 'w';

    this.hp = { w: 100, b: 100 };
    this.pos = new THREE.Vector3(0, EYE_HEIGHT, this.localColor === 'w' ? 21.0 : -21.0);
    this.yaw = this.localColor === 'w' ? 0 : Math.PI;
    this.pitch = 0;

    this.remoteTarget = {
      x: 0,
      y: EYE_HEIGHT,
      z: this.remoteColor === 'w' ? 21.0 : -21.0,
      ry: this.remoteColor === 'w' ? 0 : Math.PI,
    };

    this.drawing = false;
    this.tension = 0; // 0..1
    this.lastFireAt = 0;
    this.isAiming = false;

    this.arrows = []; // { mesh, p0, v0, age, shooterColor, tension, active }
    this.coverBoxes = [];
    this.coverMeshes = [];
  }

  init() {
    const { scene, camera, seed, hud } = this.ctx;
    this.mats = createArenaMaterials();

    camera.fov = 82;
    camera.updateProjectionMatrix();

    // 56x56m White Floor & Grid
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(58, 58), this.mats.floor);
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    scene.add(floor);

    const grid = new THREE.GridHelper(56, 56, 0x222630, 0xd8dce4);
    grid.position.y = 0.01;
    scene.add(grid);

    // Perimeter Walls
    const wallH = 6.5;
    const walls = [
      [0, -28, 56, wallH, 0.8],
      [0, 28, 56, wallH, 0.8],
      [-28, 0, 0.8, wallH, 56],
      [28, 0, 0.8, wallH, 56],
    ];
    for (const [wx, wz, w, h, d] of walls) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), this.mats.wall);
      m.position.set(wx, h / 2, wz);
      m.userData.isCover = true;
      scene.add(m);
      this.coverMeshes.push(m);
    }

    // Tall symmetric obelisk pillars from seed
    const rng = createSeededRng(seed);
    for (let i = 0; i < 5; i++) {
      const px = (5.5 + rng() * 14.5) * (i % 2 === 0 ? 1 : -1);
      const pz = 4.5 + rng() * 12.5;
      const pw = 1.6 + rng() * 1.0;
      const ph = 5.5 + rng() * 3.5;

      for (const sign of [1, -1]) {
        const p = createChessPillar(px * sign, pz * sign, pw, ph, pw, this.mats);
        scene.add(p);
        p.traverse((c) => {
          if (c.userData?.isCover) this.coverMeshes.push(c);
        });
        this.coverBoxes.push({
          minX: px * sign - pw / 2,
          maxX: px * sign + pw / 2,
          minZ: pz * sign - pw / 2,
          maxZ: pz * sign + pw / 2,
        });
      }
    }

    // Determine fighting chess pieces & their equipped skins
    const pending = this.ctx.pendingCapture || {};
    const atkColor = pending.attackerColor || 'w';
    const wPiece = atkColor === 'w' ? (pending.attackerPiece || 'p') : (pending.defenderPiece || 'p');
    const bPiece = atkColor === 'b' ? (pending.attackerPiece || 'p') : (pending.defenderPiece || 'p');
    const localPiece = this.localColor === 'w' ? wPiece : bPiece;
    const remotePiece = this.remoteColor === 'w' ? wPiece : bPiece;
    const localSkin = this.ctx.skins?.[this.localColor]?.[localPiece] || 'classic';
    const remoteSkin = this.ctx.skins?.[this.remoteColor]?.[remotePiece] || 'classic';

    // Remote 3D Chess Piece Avatar with equipped skin!
    this.remoteAvatar = createFpsAvatar(this.remoteColor, this.mats, remotePiece, remoteSkin);
    this.remoteAvatar.root.position.set(this.remoteTarget.x, 0, this.remoteTarget.z);
    this.remoteAvatar.root.rotation.y = this.remoteTarget.ry;
    scene.add(this.remoteAvatar.root);

    // First-person minimalist Bow styled with local player's equipped skin
    this.bowGroup = new THREE.Group();
    const skinMats = localSkin !== 'classic' ? createSkinMaterials3D(this.localColor, localSkin) : null;
    const bowMat = skinMats ? skinMats.bodyMat : (this.localColor === 'w' ? this.mats.whitePlayer : this.mats.blackPlayer);
    const accentMat = skinMats ? skinMats.accentMat : this.mats.accentRed;
    const bowArc = new THREE.Mesh(new THREE.TorusGeometry(0.32, 0.022, 8, 18, Math.PI), bowMat);
    bowArc.rotation.z = -Math.PI / 2;
    const stringMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.005, 0.005, 0.64, 6), accentMat);
    stringMesh.position.set(0, 0, 0.04);
    this.nockedArrow = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.65, 6), accentMat);
    this.nockedArrow.rotation.x = Math.PI / 2;
    this.nockedArrow.position.set(0, 0, -0.18);
    this.bowGroup.add(bowArc, stringMesh, this.nockedArrow);
    this.bowGroup.position.set(0.34, -0.18, -0.52);
    camera.add(this.bowGroup);
    scene.add(camera);

    camera.position.copy(this.pos);
    camera.rotation.order = 'YXZ';
    camera.rotation.set(this.pitch, this.yaw, 0);

    hud.setMode('archery');
    hud.setWeaponBadge('ARCO • SEGURE PARA TENSIONAR (0%)');
    this._syncHudBars();
  }

  update(dt, input, remoteState, { locked }) {
    const { camera, hud } = this.ctx;

    // Remote avatar interpolation
    if (remoteState && typeof remoteState.x === 'number') {
      this.remoteTarget.x = clamp(remoteState.x, -ARENA_HALF, ARENA_HALF);
      this.remoteTarget.z = clamp(remoteState.z, -ARENA_HALF, ARENA_HALF);
      if (typeof remoteState.ry === 'number') this.remoteTarget.ry = remoteState.ry;
    }
    if (this.remoteAvatar) {
      const alpha = Math.min(1, dt * 16);
      this.remoteAvatar.root.position.x = lerp(this.remoteAvatar.root.position.x, this.remoteTarget.x, alpha);
      this.remoteAvatar.root.position.z = lerp(this.remoteAvatar.root.position.z, this.remoteTarget.z, alpha);
      this.remoteAvatar.root.rotation.y = lerpAngle(this.remoteAvatar.root.rotation.y, this.remoteTarget.ry, alpha);
    }

    // ADS zoom
    const aimingNow = Boolean((input.aiming || this.drawing) && !this.finished);
    if (aimingNow !== this.isAiming) {
      this.isAiming = aimingNow;
      hud.setAdsState(aimingNow, false);
    }
    const targetFov = input.aiming ? 56 : this.drawing ? 70 : 82;
    if (Math.abs(camera.fov - targetFov) > 0.15) {
      camera.fov = lerp(camera.fov, targetFov, Math.min(1, dt * 10));
      camera.updateProjectionMatrix();
    }

    // Look
    this.yaw -= input.lookDeltaX;
    this.pitch = clamp(this.pitch - input.lookDeltaY, -1.15, 1.15);

    if (!locked && !this.finished) {
      const speed = MOVE_SPEED * (this.drawing ? 0.68 : 1.0);
      const fwdX = -Math.sin(this.yaw);
      const fwdZ = -Math.cos(this.yaw);
      const rightX = Math.cos(this.yaw);
      const rightZ = -Math.sin(this.yaw);

      this.pos.x += (rightX * input.moveX + fwdX * -input.moveZ) * speed * dt;
      this.pos.z += (rightZ * input.moveX + fwdZ * -input.moveZ) * speed * dt;
      this.pos.x = clamp(this.pos.x, -ARENA_HALF + 0.6, ARENA_HALF - 0.6);
      this.pos.z = clamp(this.pos.z, -ARENA_HALF + 0.6, ARENA_HALF - 0.6);
      for (const box of this.coverBoxes) {
        resolveCircleAABB(this.pos, 0.55, box);
      }

      // Bow draw & release
      if (input.primaryPressed) {
        this.drawing = true;
        this.tension = clamp(this.tension + dt * 1.0, 0.15, 1.0);
        hud.setWeaponBadge(`ARCO • TENSÃO ${Math.round(this.tension * 100)}%`);
      } else if (this.drawing) {
        this._fireArrow(this.tension);
        this.drawing = false;
        this.tension = 0;
        hud.setWeaponBadge('ARCO • SEGURE PARA TENSIONAR');
      }
    }

    if (this.nockedArrow) {
      this.nockedArrow.position.z = -0.18 + this.tension * 0.24;
    }

    camera.position.copy(this.pos);
    camera.rotation.set(this.pitch, this.yaw, 0);

    // Update flying arrows (deterministic parabola)
    this._updateArrows(dt);
  }

  _fireArrow(tension) {
    const now = performance.now();
    if (now - this.lastFireAt < 380) return;
    this.lastFireAt = now;

    const { camera, audio, sendEvent } = this.ctx;
    audio.playWeaponSound('sword'); // Crisp bowstring whoosh

    const dir = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion).normalize();
    const speed = 22 + tension * 34;
    const origin = this.pos.clone().addScaledVector(dir, 0.7);
    const vel = dir.multiplyScalar(speed);

    const payload = {
      type: 'ARROW_FIRED',
      shooterColor: this.localColor,
      ox: Number(origin.x.toFixed(2)),
      oy: Number(origin.y.toFixed(2)),
      oz: Number(origin.z.toFixed(2)),
      vx: Number(vel.x.toFixed(2)),
      vy: Number(vel.y.toFixed(2)),
      vz: Number(vel.z.toFixed(2)),
      tension: Number(tension.toFixed(2)),
    };

    this._spawnArrow(payload);
    sendEvent(payload);
  }

  _spawnArrow(data) {
    if (this.arrows.length >= MAX_ARROWS) {
      const oldest = this.arrows.shift();
      this._removeArrowMesh(oldest);
    }

    const geo = new THREE.CylinderGeometry(0.035, 0.035, 1.25, 6);
    geo.rotateX(Math.PI / 2);
    const mat = new THREE.MeshBasicMaterial({ color: 0xe63946 });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(data.ox, data.oy, data.oz);
    this.ctx.scene.add(mesh);

    this.arrows.push({
      mesh,
      p0: new THREE.Vector3(data.ox, data.oy, data.oz),
      v0: new THREE.Vector3(data.vx, data.vy, data.vz),
      age: 0,
      shooterColor: data.shooterColor,
      tension: data.tension || 0.6,
      active: true,
    });
  }

  _updateArrows(dt) {
    for (let i = this.arrows.length - 1; i >= 0; i--) {
      const a = this.arrows[i];
      a.age += dt;

      if (a.age > 3.6 || !a.active) {
        this._removeArrowMesh(a);
        this.arrows.splice(i, 1);
        continue;
      }

      const t = a.age;
      const x = a.p0.x + a.v0.x * t;
      const y = a.p0.y + a.v0.y * t + 0.5 * GRAVITY * t * t;
      const z = a.p0.z + a.v0.z * t;
      const vx = a.v0.x;
      const vy = a.v0.y + GRAVITY * t;
      const vz = a.v0.z;

      a.mesh.position.set(x, y, z);
      a.mesh.lookAt(x + vx, y + vy, z + vz);

      // Ground or wall hit
      if (y <= 0.1 || Math.abs(x) >= ARENA_HALF + 0.5 || Math.abs(z) >= ARENA_HALF + 0.5) {
        a.active = false;
        continue;
      }

      // Pillar hit
      let hitPillar = false;
      for (const box of this.coverBoxes) {
        if (x >= box.minX && x <= box.maxX && z >= box.minZ && z <= box.maxZ && y <= 6.5) {
          hitPillar = true;
          break;
        }
      }
      if (hitPillar) {
        a.active = false;
        continue;
      }

      // Host authoritative hit detection against players
      if (this.ctx.role === 'host' && !this.finished) {
        const targetColor = a.shooterColor === 'w' ? 'b' : 'w';
        const targetPos = targetColor === this.localColor ? this.pos : this.remoteAvatar.root.position;
        const tx = targetPos.x;
        const tz = targetPos.z;
        const baseY = targetColor === this.localColor ? targetPos.y - EYE_HEIGHT : targetPos.y;

        const horiz = Math.hypot(x - tx, z - tz);
        if (horiz <= 0.85 && y >= baseY && y <= baseY + 2.25) {
          a.active = false;
          const isHeadshot = y >= baseY + 1.55;
          const dmg = isHeadshot && a.tension >= 0.7 ? 100 : Math.round(35 + a.tension * 25);
          if (a.shooterColor === this.localColor) {
            this.ctx.hud.flashHitmarker();
            this.ctx.audio.playHit(isHeadshot);
          }
          this._hostApplyDamage(targetColor, dmg);
        }
      }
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
    if (event.type === 'ARROW_FIRED') {
      this._spawnArrow(event);
      this.ctx.audio.playWeaponSound('sword');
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

  _removeArrowMesh(a) {
    if (!a?.mesh) return;
    this.ctx.scene.remove(a.mesh);
    a.mesh.geometry.dispose();
    a.mesh.material.dispose();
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
      z: Number(this.pos.z.toFixed(3)),
      ry: Number(this.yaw.toFixed(3)),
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
    this.ctx.hud?.setAdsState(false, false);
    for (const a of this.arrows) this._removeArrowMesh(a);
    this.arrows = [];
    this.coverBoxes = [];
    this.coverMeshes = [];
    this.remoteAvatar = null;
    this.bowGroup = null;
  }
}
