/**
 * Arena Branca visual factory: deterministic PRNG, matte white/black/red materials,
 * chess-themed cover pillars, FPS avatars, and low-poly drag race vehicles.
 */

import * as THREE from 'three';
import { CONFIG } from '../config.js';

/**
 * Deterministic PRNG (Mulberry32) so Host and Guest generate identical arenas from seed.
 */
export function createSeededRng(seed) {
  let a = (Number(seed) >>> 0) || 1337;
  return function next() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function createArenaMaterials() {
  return {
    floor: new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.9,
      metalness: 0.02,
    }),
    wall: new THREE.MeshStandardMaterial({
      color: 0xf1f3f6,
      roughness: 0.85,
      metalness: 0.05,
    }),
    pillar: new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.72,
      metalness: 0.08,
    }),
    pillarEdge: new THREE.MeshStandardMaterial({
      color: 0x1b1f27,
      roughness: 0.6,
      metalness: 0.1,
    }),
    whitePlayer: new THREE.MeshStandardMaterial({
      color: CONFIG.COLORS.WHITE_PIECE,
      roughness: 0.45,
      metalness: 0.1,
    }),
    blackPlayer: new THREE.MeshStandardMaterial({
      color: CONFIG.COLORS.BLACK_PIECE,
      roughness: 0.4,
      metalness: 0.15,
    }),
    accentRed: new THREE.MeshStandardMaterial({
      color: CONFIG.COLORS.ACCENT_RED,
      roughness: 0.35,
      metalness: 0.1,
      emissive: 0x44080d,
    }),
  };
}

/**
 * Creates a chess-rook inspired cover pillar for the FPS arena.
 */
export function createChessPillar(x, z, width, height, depth, mats) {
  const group = new THREE.Group();
  group.position.set(x, 0, z);

  const body = new THREE.Mesh(new THREE.BoxGeometry(width, height, depth), mats.pillar);
  body.position.y = height / 2;
  body.castShadow = true;
  body.receiveShadow = true;
  body.userData.isCover = true;
  group.add(body);

  // Subtle dark trim band near top for high-contrast architectural silhouette
  const trim = new THREE.Mesh(
    new THREE.BoxGeometry(width + 0.08, 0.18, depth + 0.08),
    mats.pillarEdge
  );
  trim.position.y = height - 0.12;
  group.add(trim);

  return group;
}

/**
 * Creates the remote player avatar for FPS Hitscan with distinct head and body hitboxes.
 * White player = white armor + dark trim; Black player = matte black armor + red visor.
 */
export function createFpsAvatar(color, mats) {
  const root = new THREE.Group();
  const primaryMat = color === 'w' ? mats.whitePlayer : mats.blackPlayer;
  const trimMat = color === 'w' ? mats.pillarEdge : mats.accentRed;

  // Torso (generous hitbox for smooth PC + Mobile play)
  const bodyGeo = new THREE.BoxGeometry(0.95, 1.35, 0.65);
  const bodyMesh = new THREE.Mesh(bodyGeo, primaryMat);
  bodyMesh.position.y = 0.85;
  bodyMesh.castShadow = true;
  bodyMesh.userData.hitbox = 'body';
  root.add(bodyMesh);

  // Chest accent stripe
  const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.98, 0.14, 0.68), trimMat);
  stripe.position.y = 1.1;
  root.add(stripe);

  // Head (headshot hitbox)
  const headGeo = new THREE.BoxGeometry(0.56, 0.56, 0.56);
  const headMesh = new THREE.Mesh(headGeo, primaryMat);
  headMesh.position.y = 1.84;
  headMesh.castShadow = true;
  headMesh.userData.hitbox = 'head';
  root.add(headMesh);

  // Red visor facing -Z (forward)
  const visor = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.14, 0.08), mats.accentRed);
  visor.position.set(0, 1.86, -0.28);
  root.add(visor);

  // Minimalist pistol in right hand
  const gun = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.14, 0.45), mats.pillarEdge);
  gun.position.set(0.52, 1.25, -0.35);
  root.add(gun);

  return { root, bodyMesh, headMesh };
}

/**
 * Creates a sleek low-poly drag racer in Arena Branca high-contrast style.
 */
export function createDragCar(color, mats) {
  const car = new THREE.Group();
  const bodyMat = color === 'w' ? mats.whitePlayer : mats.blackPlayer;

  // Main chassis
  const chassis = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.52, 4.1), bodyMat);
  chassis.position.y = 0.5;
  chassis.castShadow = true;
  chassis.receiveShadow = true;
  car.add(chassis);

  // Cockpit canopy
  const canopy = new THREE.Mesh(new THREE.BoxGeometry(1.22, 0.42, 1.65), mats.pillarEdge);
  canopy.position.set(0, 0.92, -0.15);
  canopy.castShadow = true;
  car.add(canopy);

  // Red racing stripe & rear wing
  const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.04, 4.12), mats.accentRed);
  stripe.position.set(0, 0.77, 0);
  car.add(stripe);

  const wing = new THREE.Mesh(new THREE.BoxGeometry(1.85, 0.1, 0.42), mats.accentRed);
  wing.position.set(0, 1.06, 1.75);
  car.add(wing);

  // 4 wheels
  const wheelGeo = new THREE.CylinderGeometry(0.36, 0.36, 0.28, 14);
  wheelGeo.rotateZ(Math.PI / 2);
  const wheelCoords = [
    [-0.92, 0.36, -1.25],
    [0.92, 0.36, -1.25],
    [-0.92, 0.36, 1.25],
    [0.92, 0.36, 1.25],
  ];
  for (const [wx, wy, wz] of wheelCoords) {
    const w = new THREE.Mesh(wheelGeo, mats.pillarEdge);
    w.position.set(wx, wy, wz);
    car.add(w);
  }

  // Nitro flame cone (hidden until nitro active)
  const flameGeo = new THREE.ConeGeometry(0.26, 1.3, 8);
  flameGeo.rotateX(Math.PI / 2);
  const flame = new THREE.Mesh(flameGeo, mats.accentRed);
  flame.position.set(0, 0.45, 2.65);
  flame.visible = false;
  car.add(flame);

  return { root: car, flame };
}
