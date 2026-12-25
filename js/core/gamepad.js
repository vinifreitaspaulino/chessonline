/**
 * Standard Web Gamepad API wrapper (Xbox, PlayStation, Nintendo Switch Pro, Generic Bluetooth).
 * Provides normalized analog sticks (with deadzone & response curve), edge-triggered buttons,
 * and auto-repeating directional navigation (D-Pad + Left Stick) for menus & chessboard.
 */

const STICK_DEADZONE = 0.18;
const LOOK_DEADZONE = 0.15;
const TRIGGER_THRESHOLD = 0.25;
const NAV_AXIS_THRESHOLD = 0.52;
const NAV_INITIAL_DELAY_MS = 280;
const NAV_REPEAT_MS = 125;

// Standard Gamepad button indices (W3C Standard Mapping)
export const GP_BTN = {
  A: 0, // Cross / B (Nintendo)
  B: 1, // Circle / A (Nintendo)
  X: 2, // Square / Y (Nintendo)
  Y: 3, // Triangle / X (Nintendo)
  LB: 4, // L1
  RB: 5, // R1
  LT: 6, // L2
  RT: 7, // R2
  SELECT: 8,
  START: 9,
  L3: 10,
  R3: 11,
  DPAD_UP: 12,
  DPAD_DOWN: 13,
  DPAD_LEFT: 14,
  DPAD_RIGHT: 15,
};

function applyDeadzone(val, minDz, maxDz = 0.98) {
  const abs = Math.abs(val);
  if (abs <= minDz) return 0;
  const span = Math.max(0.08, maxDz - minDz);
  const norm = Math.min(1, (abs - minDz) / span);
  return Math.sign(val) * norm;
}

/**
 * Evaluates normalized aim curve magnitude in [0, 1] -> [0, 1].
 * - curveType === 'linear': y = x
 * - curveType === 'exponential':
 *     a >= 0 (slider right): convex curve y = x^(1 + 2.2*a) -> precise near center
 *     a < 0  (slider left):  concave curve y = x^(1 / (1 + 2.2*|a|)) -> snappy/fast near center
 */
export function evalAimResponseCurve(x, curveType = 'exponential', curveA = 0.45) {
  const t = Math.max(0, Math.min(1, x));
  if (curveType === 'linear' || Math.abs(curveA) < 0.005) return t;
  const a = Math.max(-1, Math.min(1, curveA));
  const exp = a >= 0 ? 1 + 2.2 * a : 1 / (1 + 2.2 * Math.abs(a));
  return Math.pow(t, exp);
}

function isBtnPressed(gp, idx) {
  const b = gp.buttons?.[idx];
  if (!b) return false;
  if (idx === GP_BTN.LT || idx === GP_BTN.RT) {
    return b.pressed || b.value > TRIGGER_THRESHOLD;
  }
  return Boolean(b.pressed || b.value > 0.5);
}

export class GamepadManager {
  constructor() {
    this.connected = false;
    this.gamepadId = '';
    this._prevButtons = new Array(18).fill(false);
    this._navHoldDir = { x: 0, y: 0 };
    this._navNextTime = 0;
    this._listeners = new Set();

    window.addEventListener('gamepadconnected', (e) => {
      this.connected = true;
      this.gamepadId = e.gamepad?.id || 'Gamepad';
      this._emitConnectionChange();
    });

    window.addEventListener('gamepaddisconnected', () => {
      const active = this._getActiveGamepad();
      this.connected = Boolean(active);
      this.gamepadId = active?.id || '';
      if (!this.connected) {
        this._prevButtons.fill(false);
      }
      this._emitConnectionChange();
    });
  }

  onConnectionChange(cb) {
    this._listeners.add(cb);
    return () => this._listeners.delete(cb);
  }

  _emitConnectionChange() {
    for (const cb of this._listeners) {
      try {
        cb(this.connected, this.gamepadId);
      } catch {
        // ignore
      }
    }
  }

  _getActiveGamepad() {
    if (typeof navigator.getGamepads !== 'function') return null;
    const pads = navigator.getGamepads();
    if (!pads) return null;
    for (let i = 0; i < pads.length; i++) {
      if (pads[i] && pads[i].connected) return pads[i];
    }
    return null;
  }

  /**
   * Samples the active gamepad once per frame.
   * Accepts optional aimConfig: { deadzoneMin, deadzoneMax, curveType, curveA }.
   */
  poll(nowMs = performance.now(), aimConfig = null) {
    const gp = this._getActiveGamepad();
    const wasConnected = this.connected;
    this.connected = Boolean(gp);
    if (this.connected !== wasConnected) {
      this.gamepadId = gp?.id || '';
      this._emitConnectionChange();
    }

    if (!gp) {
      this._prevButtons.fill(false);
      this._navHoldDir.x = 0;
      this._navHoldDir.y = 0;
      return {
        connected: false,
        moveX: 0,
        moveZ: 0,
        lookX: 0,
        lookY: 0,
        navX: 0,
        navY: 0,
        pressed: () => false,
        justPressed: () => false,
        justReleased: () => false,
      };
    }

    const curr = new Array(18).fill(false);
    for (let i = 0; i < 18; i++) {
      curr[i] = isBtnPressed(gp, i);
    }

    const prev = this._prevButtons;
    const justPressedArr = new Array(18).fill(false);
    const justReleasedArr = new Array(18).fill(false);
    for (let i = 0; i < 18; i++) {
      justPressedArr[i] = curr[i] && !prev[i];
      justReleasedArr[i] = !curr[i] && prev[i];
    }
    this._prevButtons = curr;

    // Analog sticks
    const rawLX = gp.axes?.[0] || 0;
    const rawLY = gp.axes?.[1] || 0;
    const rawRX = gp.axes?.[2] || 0;
    const rawRY = gp.axes?.[3] || 0;

    let moveX = applyDeadzone(rawLX, STICK_DEADZONE, 0.96);
    let moveZ = applyDeadzone(rawLY, STICK_DEADZONE, 0.96);

    // D-Pad also contributes to moveX / moveZ
    if (curr[GP_BTN.DPAD_LEFT]) moveX = -1;
    if (curr[GP_BTN.DPAD_RIGHT]) moveX = 1;
    if (curr[GP_BTN.DPAD_UP]) moveZ = -1;
    if (curr[GP_BTN.DPAD_DOWN]) moveZ = 1;

    // Right stick radial deadzone (min + max) + configurable Linear / Exponential curve
    const dzMin = aimConfig?.deadzoneMin ?? LOOK_DEADZONE;
    const dzMax = aimConfig?.deadzoneMax ?? 0.95;
    const curveType = aimConfig?.curveType ?? 'exponential';
    const curveA = aimConfig?.curveA ?? 0.45;

    const rMag = Math.hypot(rawRX, rawRY);
    let lookX = 0;
    let lookY = 0;
    if (rMag > dzMin) {
      const span = Math.max(0.08, dzMax - dzMin);
      const normMag = Math.min(1, (rMag - dzMin) / span);
      const curvedMag = evalAimResponseCurve(normMag, curveType, curveA);
      lookX = (rawRX / rMag) * curvedMag;
      lookY = (rawRY / rMag) * curvedMag;
    }

    // Discrete navigation direction (D-Pad or Left Stick) with hold-to-repeat
    let dirX = 0;
    let dirY = 0;
    if (curr[GP_BTN.DPAD_LEFT] || rawLX < -NAV_AXIS_THRESHOLD) dirX = -1;
    else if (curr[GP_BTN.DPAD_RIGHT] || rawLX > NAV_AXIS_THRESHOLD) dirX = 1;
    if (curr[GP_BTN.DPAD_UP] || rawLY < -NAV_AXIS_THRESHOLD) dirY = -1;
    else if (curr[GP_BTN.DPAD_DOWN] || rawLY > NAV_AXIS_THRESHOLD) dirY = 1;

    let navX = 0;
    let navY = 0;
    if (dirX === 0 && dirY === 0) {
      this._navHoldDir.x = 0;
      this._navHoldDir.y = 0;
      this._navNextTime = 0;
    } else if (dirX !== this._navHoldDir.x || dirY !== this._navHoldDir.y) {
      this._navHoldDir.x = dirX;
      this._navHoldDir.y = dirY;
      navX = dirX;
      navY = dirY;
      this._navNextTime = nowMs + NAV_INITIAL_DELAY_MS;
    } else if (nowMs >= this._navNextTime) {
      navX = dirX;
      navY = dirY;
      this._navNextTime = nowMs + NAV_REPEAT_MS;
    }

    return {
      connected: true,
      moveX,
      moveZ,
      lookX,
      lookY,
      navX,
      navY,
      pressed: (idx) => Boolean(curr[idx]),
      justPressed: (idx) => Boolean(justPressedArr[idx]),
      justReleased: (idx) => Boolean(justReleasedArr[idx]),
    };
  }
}

export const gamepad = new GamepadManager();
