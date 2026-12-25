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

/**
 * Minimalist architectural white/red archway for the larger FPS arena.
 */
export function createArchway(x, z, span, height, mats) {
  const group = new THREE.Group();
  group.position.set(x, 0, z);
  const postW = 1.1;

  const left = new THREE.Mesh(new THREE.BoxGeometry(postW, height, postW), mats.pillar);
  left.position.set(-span / 2, height / 2, 0);
  left.castShadow = true;
  left.receiveShadow = true;
  left.userData.isCover = true;

  const right = new THREE.Mesh(new THREE.BoxGeometry(postW, height, postW), mats.pillar);
  right.position.set(span / 2, height / 2, 0);
  right.castShadow = true;
  right.receiveShadow = true;
  right.userData.isCover = true;

  const beam = new THREE.Mesh(new THREE.BoxGeometry(span + postW, 0.85, postW + 0.1), mats.pillar);
  beam.position.set(0, height + 0.42, 0);
  beam.castShadow = true;
  beam.userData.isCover = true;

  const accent = new THREE.Mesh(new THREE.BoxGeometry(span + postW + 0.1, 0.16, postW + 0.18), mats.accentRed);
  accent.position.set(0, height + 0.05, 0);

  group.add(left, right, beam, accent);
  return {
    group,
    boxes: [
      { minX: x - span / 2 - postW / 2, maxX: x - span / 2 + postW / 2, minZ: z - postW / 2, maxZ: z + postW / 2 },
      { minX: x + span / 2 - postW / 2, maxX: x + span / 2 + postW / 2, minZ: z - postW / 2, maxZ: z + postW / 2 },
    ],
  };
}

/**
 * Low waist/chest-height tactical wall with red accent trim.
 */
export function createLowCover(x, z, width, depth, mats) {
  const height = 1.45;
  const group = new THREE.Group();
  group.position.set(x, 0, z);

  const wall = new THREE.Mesh(new THREE.BoxGeometry(width, height, depth), mats.pillar);
  wall.position.y = height / 2;
  wall.castShadow = true;
  wall.receiveShadow = true;
  wall.userData.isCover = true;

  const topTrim = new THREE.Mesh(new THREE.BoxGeometry(width + 0.04, 0.12, depth + 0.04), mats.accentRed);
  topTrim.position.y = height + 0.04;

  group.add(wall, topTrim);
  return {
    group,
    box: { minX: x - width / 2, maxX: x + width / 2, minZ: z - depth / 2, maxZ: z + depth / 2 },
  };
}

/**
 * Builds a distinct first-person 3D weapon viewmodel for each chess piece.
 */
export function createWeaponViewmodel(pieceType, color, mats) {
  const g = new THREE.Group();
  const mainMat = color === 'w' ? mats.whitePlayer : mats.blackPlayer;
  const darkMat = mats.pillarEdge;
  const redMat = mats.accentRed;

  if (pieceType === 'k') {
    // Royal Energy Greatsword
    const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.028, 0.22, 8), darkMat);
    handle.position.set(0, -0.08, 0);
    const guard = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.04, 0.05), redMat);
    guard.position.set(0, 0.04, 0);
    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.72, 0.02), mainMat);
    blade.position.set(0, 0.42, 0);
    const edge = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.7, 0.026), redMat);
    edge.position.set(0, 0.42, -0.01);
    g.add(handle, guard, blade, edge);
    g.position.set(0.36, -0.32, -0.52);
    g.rotation.set(-0.35, 0.18, 0.18);
    return g;
  }

  if (pieceType === 'b') {
    // Sniper Rifle with Scope
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.11, 0.62), mainMat);
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.56, 8), darkMat);
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0, 0.03, -0.52);
    const scope = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, 0.26, 10), redMat);
    scope.rotation.x = Math.PI / 2;
    scope.position.set(0, 0.1, -0.08);
    g.add(body, barrel, scope);
    g.position.set(0.28, -0.24, -0.52);
    return g;
  }

  if (pieceType === 'r') {
    // Heavy Twin-Barrel Shotgun
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.13, 0.48), mainMat);
    const barrelL = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.026, 0.44, 8), darkMat);
    barrelL.rotation.x = Math.PI / 2;
    barrelL.position.set(-0.032, 0.03, -0.38);
    const barrelR = barrelL.clone();
    barrelR.position.x = 0.032;
    const pump = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.07, 0.2), redMat);
    pump.position.set(0, -0.04, -0.34);
    g.add(body, barrelL, barrelR, pump);
    g.position.set(0.3, -0.25, -0.5);
    return g;
  }

  if (pieceType === 'q') {
    // Assault Rifle
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.12, 0.56), mainMat);
    const barrel = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.045, 0.34), darkMat);
    barrel.position.set(0, 0.02, -0.4);
    const mag = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.18, 0.09), redMat);
    mag.position.set(0, -0.13, -0.06);
    mag.rotation.x = 0.2;
    const sight = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.045, 0.09), redMat);
    sight.position.set(0, 0.08, 0.04);
    g.add(body, barrel, mag, sight);
    g.position.set(0.29, -0.24, -0.5);
    return g;
  }

  if (pieceType === 'n') {
    // Compact SMG
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.11, 0.38), mainMat);
    const barrel = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.04, 0.18), redMat);
    barrel.position.set(0, 0.02, -0.25);
    const mag = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.17, 0.06), darkMat);
    mag.position.set(0, -0.12, -0.05);
    g.add(body, barrel, mag);
    g.position.set(0.27, -0.23, -0.46);
    return g;
  }

  // Default: Pawn Pistol
  const body = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.11, 0.36), mainMat);
  const barrel = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.045, 0.2), redMat);
  barrel.position.set(0, 0.03, -0.22);
  g.add(body, barrel);
  g.position.set(0.27, -0.24, -0.46);
  return g;
}
