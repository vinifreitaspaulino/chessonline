/**
 * Arena Branca visual factory: deterministic PRNG, matte white/black/red materials,
 * chess-themed cover pillars, FPS avatars, and low-poly drag race vehicles.
 */

import * as THREE from 'three';
import { CONFIG } from '../config.js';
import { getSkinById } from '../core/skins.js';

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

  const trim = new THREE.Mesh(
    new THREE.BoxGeometry(width + 0.08, 0.18, depth + 0.08),
    mats.pillarEdge
  );
  trim.position.y = height - 0.12;
  group.add(trim);

  return group;
}

/**
 * Builds skin-specific 3D materials for a player's chess piece.
 */
export function createSkinMaterials3D(color, skinId = 'classic') {
  const skin = getSkinById(skinId);
  const bodyColor = new THREE.Color(color === 'w' ? skin.whiteFill : skin.blackFill);
  const strokeColor = new THREE.Color(color === 'w' ? skin.whiteStroke : skin.blackStroke);
  const accentColor = new THREE.Color(skin.accentHex || CONFIG.COLORS.ACCENT_RED);

  const isGold = skin.id === 'gold';
  const isFrost = skin.id === 'xmas_frost';
  const isObsidian = skin.id === 'obsidian';

  const bodyMat = new THREE.MeshStandardMaterial({
    color: bodyColor,
    roughness: isGold ? 0.26 : isFrost ? 0.2 : 0.42,
    metalness: isGold ? 0.65 : isFrost ? 0.22 : 0.12,
    emissive: isObsidian ? new THREE.Color(0x2e1065) : new THREE.Color(0x000000),
  });

  const trimMat = new THREE.MeshStandardMaterial({
    color: strokeColor,
    roughness: 0.45,
    metalness: isGold ? 0.55 : 0.15,
  });

  const accentMat = new THREE.MeshStandardMaterial({
    color: accentColor,
    roughness: 0.3,
    metalness: 0.18,
    emissive: accentColor.clone().multiplyScalar(0.28),
  });

  return { skin, bodyMat, trimMat, accentMat };
}

/**
 * Creates a distinct 3D Chess Piece avatar (Pawn, Rook, Knight, Bishop, Queen, King)
 * styled with the player's equipped skin (including 3D Christmas accessories!)
 * and invisible generous head/body hitboxes for FPS & Archery.
 */
export function createFpsAvatar(color, mats, pieceType = 'p', skinId = 'classic') {
  const root = new THREE.Group();
  const { skin, bodyMat, trimMat, accentMat } = createSkinMaterials3D(color, skinId);

  // Side identification base ring (always crisp White vs Black at ground level)
  const baseRingMat = color === 'w' ? mats.whitePlayer : mats.blackPlayer;
  const pedestal = new THREE.Mesh(new THREE.CylinderGeometry(0.52, 0.6, 0.22, 16), baseRingMat);
  pedestal.position.y = 0.11;
  pedestal.castShadow = true;
  root.add(pedestal);

  const trimRing = new THREE.Mesh(new THREE.CylinderGeometry(0.47, 0.5, 0.08, 16), accentMat);
  trimRing.position.y = 0.26;
  root.add(trimRing);

  let topY = 1.95;

  // ---- Distinct 3D Sculptures per Chess Piece Type ----
  if (pieceType === 'r') {
    // ROOK: Cylindrical fortress tower + flared top + 4 battlements
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.46, 1.25, 14), bodyMat);
    shaft.position.y = 0.9;
    shaft.castShadow = true;
    root.add(shaft);

    const crown = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.38, 0.32, 14), bodyMat);
    crown.position.y = 1.68;
    crown.castShadow = true;
    root.add(crown);

    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
      const merlon = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.24, 0.22), trimMat);
      merlon.position.set(Math.cos(a) * 0.32, 1.94, Math.sin(a) * 0.32);
      merlon.castShadow = true;
      root.add(merlon);
    }
    topY = 2.08;
  } else if (pieceType === 'n') {
    // KNIGHT: Sculpted horse neck + angular head/snout + pointed ears + mane
    const baseBody = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.46, 0.85, 12), bodyMat);
    baseBody.position.y = 0.7;
    baseBody.castShadow = true;
    root.add(baseBody);

    const neck = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.72, 0.52), bodyMat);
    neck.position.set(0, 1.32, 0.06);
    neck.rotation.x = 0.22;
    neck.castShadow = true;
    root.add(neck);

    const snout = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.34, 0.68), bodyMat);
    snout.position.set(0, 1.72, -0.2);
    snout.rotation.x = 0.25;
    snout.castShadow = true;
    root.add(snout);

    for (const ex of [-0.14, 0.14]) {
      const ear = new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.28, 6), trimMat);
      ear.position.set(ex, 2.02, 0.04);
      root.add(ear);
    }
    const mane = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.72, 0.18), accentMat);
    mane.position.set(0, 1.48, 0.34);
    root.add(mane);
    topY = 2.12;
  } else if (pieceType === 'b') {
    // BISHOP: Tall slender tapered robe + mitre dome + finial orb
    const robe = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.45, 1.28, 14), bodyMat);
    robe.position.y = 0.92;
    robe.castShadow = true;
    root.add(robe);

    const collar = new THREE.Mesh(new THREE.TorusGeometry(0.28, 0.06, 8, 16), accentMat);
    collar.rotation.x = Math.PI / 2;
    collar.position.y = 1.54;
    root.add(collar);

    const mitre = new THREE.Mesh(new THREE.ConeGeometry(0.32, 0.62, 12), bodyMat);
    mitre.position.y = 1.88;
    mitre.castShadow = true;
    root.add(mitre);

    const orb = new THREE.Mesh(new THREE.SphereGeometry(0.11, 10, 10), accentMat);
    orb.position.y = 2.22;
    root.add(orb);
    topY = 2.28;
  } else if (pieceType === 'q') {
    // QUEEN: Flared royal gown + waist sash + coronet with 5 spiked jewel tips
    const gown = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.48, 1.32, 16), bodyMat);
    gown.position.y = 0.94;
    gown.castShadow = true;
    root.add(gown);

    const sash = new THREE.Mesh(new THREE.TorusGeometry(0.34, 0.055, 8, 16), accentMat);
    sash.rotation.x = Math.PI / 2;
    sash.position.y = 1.15;
    root.add(sash);

    const head = new THREE.Mesh(new THREE.SphereGeometry(0.29, 14, 12), bodyMat);
    head.position.y = 1.76;
    head.castShadow = true;
    root.add(head);

    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      const spike = new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.28, 6), trimMat);
      spike.position.set(Math.cos(a) * 0.24, 2.08, Math.sin(a) * 0.24);
      root.add(spike);
      const jewel = new THREE.Mesh(new THREE.SphereGeometry(0.055, 8, 8), accentMat);
      jewel.position.set(Math.cos(a) * 0.24, 2.24, Math.sin(a) * 0.24);
      root.add(jewel);
    }
    topY = 2.28;
  } else if (pieceType === 'k') {
    // KING: Broad sovereign body + imperial crown + 3D cross on top
    const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.5, 1.35, 16), bodyMat);
    torso.position.y = 0.95;
    torso.castShadow = true;
    root.add(torso);

    const crown = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.3, 0.4, 14), trimMat);
    crown.position.y = 1.82;
    crown.castShadow = true;
    root.add(crown);

    const crossV = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.44, 0.11), accentMat);
    crossV.position.y = 2.22;
    const crossH = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.11, 0.11), accentMat);
    crossH.position.y = 2.28;
    root.add(crossV, crossH);
    topY = 2.44;
  } else {
    // PAWN: Tapered body + collar ring + classic spherical head
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.44, 1.15, 14), bodyMat);
    body.position.y = 0.85;
    body.castShadow = true;
    root.add(body);

    const neckRing = new THREE.Mesh(new THREE.TorusGeometry(0.28, 0.055, 8, 14), trimMat);
    neckRing.rotation.x = Math.PI / 2;
    neckRing.position.y = 1.44;
    root.add(neckRing);

    const head = new THREE.Mesh(new THREE.SphereGeometry(0.33, 14, 12), bodyMat);
    head.position.y = 1.76;
    head.castShadow = true;
    root.add(head);
    topY = 2.08;
  }

  // Visor facing -Z (forward) so you can tell which way the piece is looking
  const visor = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.12, 0.1), accentMat);
  visor.position.set(0, 1.76, -0.34);
  root.add(visor);

  // ---- 3D Skin-Specific Christmas Accessories ----
  if (skin.id === 'xmas_santa') {
    const hatRed = new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.6 });
    const furWhite = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9 });
    const goldMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, metalness: 0.7, roughness: 0.25 });
    const beltMat = new THREE.MeshStandardMaterial({ color: 0x18181b, roughness: 0.5 });

    const belt = new THREE.Mesh(new THREE.CylinderGeometry(0.43, 0.44, 0.16, 16), beltMat);
    belt.position.y = 0.72;
    const buckle = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.2, 0.12), goldMat);
    buckle.position.set(0, 0.72, -0.42);
    root.add(belt, buckle);

    const brim = new THREE.Mesh(new THREE.TorusGeometry(0.32, 0.09, 8, 16), furWhite);
    brim.rotation.x = Math.PI / 2;
    brim.position.y = topY - 0.02;
    const cone = new THREE.Mesh(new THREE.ConeGeometry(0.3, 0.62, 12), hatRed);
    cone.position.set(0.06, topY + 0.26, 0.05);
    cone.rotation.z = -0.28;
    const pom = new THREE.Mesh(new THREE.SphereGeometry(0.11, 10, 10), furWhite);
    pom.position.set(0.22, topY + 0.54, 0.07);
    root.add(brim, cone, pom);
  } else if (skin.id === 'xmas_tree') {
    const goldMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, emissive: 0x713f12, metalness: 0.6, roughness: 0.25 });
    const redBulb = new THREE.MeshStandardMaterial({ color: 0xef4444, emissive: 0x7f1d1d, roughness: 0.25 });

    // Golden star topper (octahedron crystal)
    const star = new THREE.Mesh(new THREE.OctahedronGeometry(0.22, 0), goldMat);
    star.position.y = topY + 0.22;
    root.add(star);

    // 6 Glowing ornaments orbiting the torso
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.085, 8, 8), i % 2 === 0 ? redBulb : goldMat);
      bulb.position.set(Math.cos(a) * 0.42, 0.78 + (i % 2) * 0.42, Math.sin(a) * 0.42);
      root.add(bulb);
    }
  } else if (skin.id === 'xmas_frost') {
    const iceMat = new THREE.MeshStandardMaterial({
      color: 0x7dd3fc,
      emissive: 0x0284c7,
      roughness: 0.15,
      metalness: 0.35,
    });
    const halo = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.04, 6, 16), iceMat);
    halo.rotation.x = Math.PI / 2;
    halo.position.y = topY + 0.14;
    root.add(halo);
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2;
      const shard = new THREE.Mesh(new THREE.OctahedronGeometry(0.11, 0), iceMat);
      shard.position.set(Math.cos(a) * 0.48, 1.35, Math.sin(a) * 0.48);
      root.add(shard);
    }
  }

  // ---- Generous Invisible Hitboxes (Body & Head) for Fair PC + Mobile Shooting ----
  const hitMat = new THREE.MeshBasicMaterial({ visible: false });
  const bodyMesh = new THREE.Mesh(new THREE.BoxGeometry(1.02, 1.42, 0.92), hitMat);
  bodyMesh.position.y = 0.85;
  bodyMesh.userData.hitbox = 'body';
  root.add(bodyMesh);

  const headMesh = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.68, 0.68), hitMat);
  headMesh.position.y = 1.88;
  headMesh.userData.hitbox = 'head';
  root.add(headMesh);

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
export function createWeaponViewmodel(pieceType, color, mats, skinId = 'classic') {
  const g = new THREE.Group();
  const skinMats = skinId && skinId !== 'classic' ? createSkinMaterials3D(color, skinId) : null;
  const mainMat = skinMats ? skinMats.bodyMat : (color === 'w' ? mats.whitePlayer : mats.blackPlayer);
  const darkMat = skinMats ? skinMats.trimMat : mats.pillarEdge;
  const redMat = skinMats ? skinMats.accentMat : mats.accentRed;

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
