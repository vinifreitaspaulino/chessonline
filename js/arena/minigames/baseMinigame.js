/**
 * Base contract and math/collision helpers for all 3D minigame modules.
 */

export function lerp(a, b, t) {
  return a + (b - a) * t;
}

export function clamp(val, min, max) {
  return Math.max(min, Math.min(max, val));
}

export function lerpAngle(a, b, t) {
  let diff = ((b - a + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return a + diff * t;
}

/**
 * Pushes a 2D circle (x, z, radius) out of an AABB { minX, maxX, minZ, maxZ }.
 */
export function resolveCircleAABB(pos, radius, box) {
  const closestX = clamp(pos.x, box.minX, box.maxX);
  const closestZ = clamp(pos.z, box.minZ, box.maxZ);
  const dx = pos.x - closestX;
  const dz = pos.z - closestZ;
  const distSq = dx * dx + dz * dz;

  if (distSq < radius * radius) {
    const dist = Math.sqrt(distSq);
    if (dist > 0.0001) {
      const push = radius - dist;
      pos.x += (dx / dist) * push;
      pos.z += (dz / dist) * push;
    } else {
      // Fallback push along shallowest axis
      const overlapX = Math.min(Math.abs(pos.x - box.minX), Math.abs(box.maxX - pos.x));
      const overlapZ = Math.min(Math.abs(pos.z - box.minZ), Math.abs(box.maxZ - pos.z));
      if (overlapX < overlapZ) {
        pos.x = Math.abs(pos.x - box.minX) < Math.abs(box.maxX - pos.x)
          ? box.minX - radius
          : box.maxX + radius;
      } else {
        pos.z = Math.abs(pos.z - box.minZ) < Math.abs(box.maxZ - pos.z)
          ? box.minZ - radius
          : box.maxZ + radius;
      }
    }
  }
}

export class BaseMinigame {
  constructor(context) {
    this.ctx = context; // { scene, camera, role, localColor, seed, audio, hud, sendEvent, onFinish }
    this.finished = false;
  }

  init() {}
  update(_dt, _input, _remoteState) {}
  onNetworkEvent(_event) {}
  getLocalState() {
    return {};
  }
  getTimeoutWinner(_attackerColor) {
    // Default tie-breaker favors defender
    return _attackerColor === 'w' ? 'b' : 'w';
  }
  dispose() {}
}
