/**
 * Unified PC (WASD + Mouse Pointer Lock), Mobile (Multi-touch Joystick + Look + Action Buttons),
 * and Gamepad (Xbox / PlayStation / Bluetooth) input controller.
 * Exposes a single normalized state object for all minigames.
 */

import { gamepad, GP_BTN } from './gamepad.js';

export class InputController {
  constructor({ canvasProvider, getPreferences }) {
    this.canvasProvider = canvasProvider;
    this.getPreferences = getPreferences;

    this.isTouchDevice =
      window.matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window;
    this.active = false;
    this.mode = 'fps_hitscan'; // 'fps_hitscan' | 'drag_race' | 'archery' | 'kart_race' | 'tic_tac_toe' | 'rps_duel'
    this.pointerLocked = false;
    this._lastPollMs = performance.now();

    this.keys = new Set();
    this.mouseDown = false;
    this.rightMouseDown = false;
    this.touchAdsActive = false;
    this.lookDeltaX = 0;
    this.lookDeltaY = 0;

    // Edge-triggered actions
    this._primaryQueued = false;
    this._primaryReleased = false;
    this._reloadQueued = false;
    this._secondaryQueued = false;
    this._powerQueued = false;
    this._touchPrimaryHeld = false;
    this._touchLeftFireHeld = false;
    this._touchSecondaryHeld = false;
    this._touchPowerHeld = false;
    this._touchSteerLeft = false;
    this._touchSteerRight = false;

    // Multi-touch tracking
    this._joyTouchId = null;
    this._joyOriginX = 0;
    this._joyOriginY = 0;
    this._joyMoveX = 0;
    this._joyMoveZ = 0;

    this._lookTouchId = null;
    this._lookLastX = 0;
    this._lookLastY = 0;

    // DOM elements
    this.touchRoot = document.getElementById('touch-controls');
    this.touchLeftZone = document.getElementById('touch-left-zone');
    this.touchRightZone = document.getElementById('touch-right-zone');
    this.joyBase = document.getElementById('touch-joystick-base');
    this.joyKnob = document.getElementById('touch-joystick-knob');
    this.steerPad = document.getElementById('touch-steer-pad');
    this.btnTouchLeft = document.getElementById('btn-touch-left');
    this.btnTouchRight = document.getElementById('btn-touch-right');
    this.btnTouchPrimary = document.getElementById('btn-touch-primary');
    this.btnTouchLeftFire = document.getElementById('btn-touch-left-fire');
    this.btnTouchAds = document.getElementById('btn-touch-ads');
    this.btnTouchReload = document.getElementById('btn-touch-reload');
    this.btnTouchPower = document.getElementById('btn-touch-power');
    this.btnTouchSecondary = document.getElementById('btn-touch-secondary');
    this.pointerOverlay = document.getElementById('pointer-lock-overlay');

    this._bindGlobalEvents();
    this._bindTouchEvents();
  }

  _bindGlobalEvents() {
    window.addEventListener('keydown', (e) => {
      if (!this.active) return;
      const code = e.code;
      if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(code)) {
        e.preventDefault();
      }
      if (!this.keys.has(code)) {
        if (code === 'Space') {
          this._primaryQueued = true;
          this._powerQueued = true;
        }
        if (code === 'KeyE' || code === 'KeyQ') this._powerQueued = true;
        if (code === 'ShiftLeft' || code === 'ShiftRight') this._secondaryQueued = true;
        if (code === 'KeyR') this._reloadQueued = true;
      }
      this.keys.add(code);
    });

    window.addEventListener('keyup', (e) => {
      if (e.code === 'Space' && this.keys.has('Space')) {
        this._primaryReleased = true;
      }
      this.keys.delete(e.code);
    });

    window.addEventListener('blur', () => {
      this.resetInputs();
    });

    window.addEventListener('contextmenu', (e) => {
      if (this.active && this._isShooterMode()) e.preventDefault();
    });

    window.addEventListener('mousemove', (e) => {
      if (!this.active || !this.pointerLocked || !this._isShooterMode()) return;
      const isZoomed = this.rightMouseDown || this.mouseDown;
      const sens = (this.getPreferences().mouseSensitivity ?? 1.0) * (isZoomed ? 0.58 : 1.0);
      const mx = Math.max(-180, Math.min(180, e.movementX || 0));
      const my = Math.max(-180, Math.min(180, e.movementY || 0));
      this.lookDeltaX += mx * 0.0022 * sens;
      this.lookDeltaY += my * 0.0022 * sens;
    });

    window.addEventListener('mousedown', (e) => {
      if (!this.active || this.isTouchDevice) return;
      if (e.button === 0 && this._isShooterMode()) {
        if (!this.pointerLocked) {
          this.requestPointerLock();
        } else {
          this.mouseDown = true;
          this._primaryQueued = true;
        }
      } else if (e.button === 2 && this._isShooterMode()) {
        this.rightMouseDown = true;
      }
    });

    window.addEventListener('mouseup', (e) => {
      if (e.button === 0) {
        if (this.mouseDown) this._primaryReleased = true;
        this.mouseDown = false;
      }
      if (e.button === 2) this.rightMouseDown = false;
    });

    document.addEventListener('pointerlockchange', () => {
      const canvas = this.canvasProvider?.();
      this.pointerLocked = Boolean(canvas && document.pointerLockElement === canvas);
      this._updatePointerOverlay();
    });

    this.pointerOverlay?.addEventListener('click', () => {
      if (this.active && this._isShooterMode() && !this.isTouchDevice) {
        this.requestPointerLock();
      }
    });
  }

  _bindTouchEvents() {
    // Left zone: floating virtual joystick (FPS mode)
    this.touchLeftZone?.addEventListener(
      'touchstart',
      (e) => {
        if (!this.active || !this._isShooterMode()) return;
        const rect = this.touchLeftZone.getBoundingClientRect();
        for (const t of e.changedTouches) {
          if (this._joyTouchId === null) {
            this._joyTouchId = t.identifier;
            this._joyOriginX = t.clientX;
            this._joyOriginY = t.clientY;
            this._joyMoveX = 0;
            this._joyMoveZ = 0;
            if (this.joyBase) {
              const localX = Math.max(56, Math.min(rect.width - 56, t.clientX - rect.left));
              const localY = Math.max(56, Math.min(rect.height - 56, t.clientY - rect.top));
              this.joyBase.style.left = `${localX - 56}px`;
              this.joyBase.style.top = `${localY - 56}px`;
              this.joyBase.style.bottom = 'auto';
            }
            if (this.joyKnob) this.joyKnob.style.transform = 'translate(0px, 0px)';
          }
        }
      },
      { passive: true }
    );

    this.touchLeftZone?.addEventListener(
      'touchmove',
      (e) => {
        if (!this.active || !this._isShooterMode() || this._joyTouchId === null) return;
        for (const t of e.changedTouches) {
          if (t.identifier === this._joyTouchId) {
            const maxR = 46;
            const dx = t.clientX - this._joyOriginX;
            const dy = t.clientY - this._joyOriginY;
            const dist = Math.hypot(dx, dy);
            const clamped = Math.min(dist, maxR);
            const angle = Math.atan2(dy, dx);
            const kx = Math.cos(angle) * clamped;
            const ky = Math.sin(angle) * clamped;
            this._joyMoveX = kx / maxR;
            this._joyMoveZ = ky / maxR;
            if (this.joyKnob) {
              this.joyKnob.style.transform = `translate(${kx}px, ${ky}px)`;
            }
          }
        }
      },
      { passive: true }
    );

    const endJoy = (e) => {
      for (const t of e.changedTouches) {
        if (t.identifier === this._joyTouchId) {
          this._joyTouchId = null;
          this._joyMoveX = 0;
          this._joyMoveZ = 0;
          if (this.joyKnob) this.joyKnob.style.transform = 'translate(0px, 0px)';
        }
      }
    };
    this.touchLeftZone?.addEventListener('touchend', endJoy, { passive: true });
    this.touchLeftZone?.addEventListener('touchcancel', endJoy, { passive: true });

    // Right zone: touch drag camera look (FPS mode)
    this.touchRightZone?.addEventListener(
      'touchstart',
      (e) => {
        if (!this.active || !this._isShooterMode()) return;
        for (const t of e.changedTouches) {
          if (this._lookTouchId === null) {
            this._lookTouchId = t.identifier;
            this._lookLastX = t.clientX;
            this._lookLastY = t.clientY;
          }
        }
      },
      { passive: true }
    );

    this.touchRightZone?.addEventListener(
      'touchmove',
      (e) => {
        if (!this.active || !this._isShooterMode() || this._lookTouchId === null) return;
        const adsScale = this.touchAdsActive ? 0.52 : 1.0;
        const sens = (this.getPreferences().touchSensitivity ?? 1.2) * adsScale;
        for (const t of e.changedTouches) {
          if (t.identifier === this._lookTouchId) {
            const dx = t.clientX - this._lookLastX;
            const dy = t.clientY - this._lookLastY;
            this._lookLastX = t.clientX;
            this._lookLastY = t.clientY;
            this.lookDeltaX += dx * 0.0052 * sens;
            this.lookDeltaY += dy * 0.0042 * sens;
          }
        }
      },
      { passive: true }
    );

    const endLook = (e) => {
      for (const t of e.changedTouches) {
        if (t.identifier === this._lookTouchId) {
          this._lookTouchId = null;
        }
      }
    };
    this.touchRightZone?.addEventListener('touchend', endLook, { passive: true });
    this.touchRightZone?.addEventListener('touchcancel', endLook, { passive: true });

    // Primary touch button (ATIRAR / MARCHA) — supports aim-while-firing drag in FPS!
    this._fireTouchId = null;
    this._fireLastX = 0;
    this._fireLastY = 0;

    if (this.btnTouchPrimary) {
      this.btnTouchPrimary.addEventListener(
        'touchstart',
        (e) => {
          e.preventDefault();
          this._touchPrimaryHeld = true;
          this._primaryQueued = true;
          const t = e.changedTouches[0];
          if (t && this._isShooterMode()) {
            this._fireTouchId = t.identifier;
            this._fireLastX = t.clientX;
            this._fireLastY = t.clientY;
          }
        },
        { passive: false }
      );
      this.btnTouchPrimary.addEventListener(
        'touchmove',
        (e) => {
          if (!this.active || !this._isShooterMode() || this._fireTouchId === null) return;
          e.preventDefault();
          const adsScale = this.touchAdsActive ? 0.5 : 1.0;
          const sens = (this.getPreferences().touchSensitivity ?? 1.2) * adsScale;
          for (const t of e.changedTouches) {
            if (t.identifier === this._fireTouchId) {
              const dx = t.clientX - this._fireLastX;
              const dy = t.clientY - this._fireLastY;
              this._fireLastX = t.clientX;
              this._fireLastY = t.clientY;
              this.lookDeltaX += dx * 0.0046 * sens;
              this.lookDeltaY += dy * 0.0036 * sens;
            }
          }
        },
        { passive: false }
      );
      const endPrimary = (e) => {
        e.preventDefault?.();
        if (this._touchPrimaryHeld) this._primaryReleased = true;
        this._touchPrimaryHeld = false;
        this._fireTouchId = null;
        // Release fire -> automatically deactivate ADS (COD Mobile style)
        this.touchAdsActive = false;
        this.btnTouchAds?.classList.remove('ads-on');
      };
      this.btnTouchPrimary.addEventListener('touchend', endPrimary, { passive: false });
      this.btnTouchPrimary.addEventListener('touchcancel', endPrimary, { passive: true });
      this.btnTouchPrimary.addEventListener('mousedown', (e) => {
        e.preventDefault();
        this._touchPrimaryHeld = true;
        this._primaryQueued = true;
      });
      this.btnTouchPrimary.addEventListener('mouseup', () => {
        if (this._touchPrimaryHeld) this._primaryReleased = true;
        this._touchPrimaryHeld = false;
        this.touchAdsActive = false;
        this.btnTouchAds?.classList.remove('ads-on');
      });
      this.btnTouchPrimary.addEventListener('mouseleave', () => {
        if (this._touchPrimaryHeld) this._primaryReleased = true;
        this._touchPrimaryHeld = false;
      });
    }

    // ADS (MIRAR) toggle button (COD Mobile / Free Fire style)
    if (this.btnTouchAds) {
      const toggleAds = (e) => {
        e.preventDefault();
        if (!this.active || !this._isShooterMode()) return;
        this.touchAdsActive = !this.touchAdsActive;
        this.btnTouchAds.classList.toggle('ads-on', this.touchAdsActive);
      };
      this.btnTouchAds.addEventListener('touchstart', toggleAds, { passive: false });
      this.btnTouchAds.addEventListener('mousedown', toggleAds);
    }

    // Manual Reload button (multiple bullets icon)
    if (this.btnTouchReload) {
      const triggerReload = (e) => {
        e.preventDefault();
        if (!this.active || this.mode !== 'fps_hitscan') return;
        this._reloadQueued = true;
      };
      this.btnTouchReload.addEventListener('touchstart', triggerReload, { passive: false });
      this.btnTouchReload.addEventListener('mousedown', triggerReload);
    }

    // Secondary / Steer / Left-Fire buttons
    const bindHoldBtn = (el, onDown, onUp) => {
      if (!el) return;
      el.addEventListener(
        'touchstart',
        (e) => {
          e.preventDefault();
          onDown();
        },
        { passive: false }
      );
      el.addEventListener(
        'touchend',
        (e) => {
          e.preventDefault();
          onUp();
        },
        { passive: false }
      );
      el.addEventListener('touchcancel', onUp, { passive: true });
      el.addEventListener('mousedown', (e) => {
        e.preventDefault();
        onDown();
      });
      el.addEventListener('mouseup', onUp);
      el.addEventListener('mouseleave', onUp);
    };

    bindHoldBtn(
      this.btnTouchLeftFire,
      () => {
        this._touchLeftFireHeld = true;
        this._primaryQueued = true;
      },
      () => {
        if (this._touchLeftFireHeld) this._primaryReleased = true;
        this._touchLeftFireHeld = false;
        this.touchAdsActive = false;
        this.btnTouchAds?.classList.remove('ads-on');
      }
    );

    bindHoldBtn(
      this.btnTouchPower,
      () => {
        this._touchPowerHeld = true;
        this._powerQueued = true;
      },
      () => {
        this._touchPowerHeld = false;
      }
    );

    bindHoldBtn(
      this.btnTouchSecondary,
      () => {
        this._touchSecondaryHeld = true;
        this._secondaryQueued = true;
      },
      () => {
        this._touchSecondaryHeld = false;
      }
    );

    bindHoldBtn(
      this.btnTouchLeft,
      () => {
        this._touchSteerLeft = true;
      },
      () => {
        this._touchSteerLeft = false;
      }
    );

    bindHoldBtn(
      this.btnTouchRight,
      () => {
        this._touchSteerRight = true;
      },
      () => {
        this._touchSteerRight = false;
      }
    );
  }

  _isShooterMode() {
    return this.mode === 'fps_hitscan' || this.mode === 'archery';
  }

  activate(mode) {
    this.mode = mode;
    this.active = true;
    this.resetInputs();

    const isTabletop = mode === 'tic_tac_toe' || mode === 'rps_duel';
    if (isTabletop) {
      this.touchRoot?.classList.add('hidden');
      this._updatePointerOverlay();
      return;
    }

    const isShooter = this._isShooterMode();
    const isRace = mode === 'kart_race' || mode === 'drag_race';
    if (this.isTouchDevice) {
      this.touchRoot?.classList.remove('hidden');
      this.joyBase?.classList.toggle('hidden', !isShooter);
      this.steerPad?.classList.toggle('hidden', isShooter);
      this.btnTouchAds?.classList.toggle('hidden', !isShooter);
      this.btnTouchReload?.classList.toggle('hidden', mode !== 'fps_hitscan');
      this.btnTouchLeftFire?.classList.toggle('hidden', !isShooter);
      this.btnTouchPower?.classList.toggle('hidden', !isRace);
      this.btnTouchSecondary?.classList.toggle('hidden', !isRace);
    } else {
      this.touchRoot?.classList.add('hidden');
      if (isShooter && !gamepad.connected) {
        this.requestPointerLock();
      }
    }

    this._updatePointerOverlay();
  }

  deactivate() {
    this.active = false;
    this.resetInputs();
    this.touchRoot?.classList.add('hidden');
    this.pointerOverlay?.classList.add('hidden');
    if (document.pointerLockElement) {
      try {
        document.exitPointerLock();
      } catch {
        // ignore
      }
    }
  }

  requestPointerLock() {
    const canvas = this.canvasProvider?.();
    if (!canvas || typeof canvas.requestPointerLock !== 'function') return;
    try {
      canvas.requestPointerLock();
    } catch {
      // ignore
    }
  }

  _updatePointerOverlay() {
    if (!this.pointerOverlay) return;
    const show =
      this.active &&
      !this.isTouchDevice &&
      !gamepad.connected &&
      this._isShooterMode() &&
      !this.pointerLocked;
    this.pointerOverlay.classList.toggle('hidden', !show);
  }

  resetInputs() {
    this.keys.clear();
    this.mouseDown = false;
    this.rightMouseDown = false;
    this.touchAdsActive = false;
    this.btnTouchAds?.classList.remove('ads-on');
    this.lookDeltaX = 0;
    this.lookDeltaY = 0;
    this._primaryQueued = false;
    this._primaryReleased = false;
    this._reloadQueued = false;
    this._secondaryQueued = false;
    this._powerQueued = false;
    this._touchPrimaryHeld = false;
    this._touchLeftFireHeld = false;
    this._touchSecondaryHeld = false;
    this._touchPowerHeld = false;
    this._touchSteerLeft = false;
    this._touchSteerRight = false;
    this._joyTouchId = null;
    this._lookTouchId = null;
    this._fireTouchId = null;
    this._joyMoveX = 0;
    this._joyMoveZ = 0;
    this._lastPollMs = performance.now();
    if (this.joyKnob) this.joyKnob.style.transform = 'translate(0px, 0px)';
  }

  /**
   * Consumes frame deltas and returns normalized input snapshot (PC + Mobile + Gamepad).
   */
  poll() {
    const now = performance.now();
    const dt = Math.min(0.05, Math.max(0.004, (now - this._lastPollMs) / 1000));
    this._lastPollMs = now;

    const prefs = this.getPreferences();
    const gp = gamepad.poll(now, {
      deadzoneMin: prefs.gamepadDeadzoneMin ?? 0.14,
      deadzoneMax: prefs.gamepadDeadzoneMax ?? 0.95,
      curveType: prefs.gamepadCurveType ?? 'exponential',
      curveA: prefs.gamepadCurveA ?? 0.45,
    });
    if (gp.connected) {
      this._updatePointerOverlay();
    }

    let moveX = 0;
    let moveZ = 0;

    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft') || this._touchSteerLeft) moveX -= 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight') || this._touchSteerRight) moveX += 1;
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) moveZ -= 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) moveZ += 1;

    if (this.isTouchDevice && this._isShooterMode()) {
      moveX += this._joyMoveX;
      moveZ += this._joyMoveZ;
    }

    if (gp.connected) {
      moveX += gp.moveX;
      moveZ += gp.moveZ;
    }

    const mag = Math.hypot(moveX, moveZ);
    if (mag > 1) {
      moveX /= mag;
      moveZ /= mag;
    }

    // Gamepad button mappings
    const gpPrimaryPressed =
      gp.connected && (gp.pressed(GP_BTN.RT) || gp.pressed(GP_BTN.A) || gp.pressed(GP_BTN.RB));
    const gpPrimaryJustPressed =
      gp.connected && (gp.justPressed(GP_BTN.RT) || gp.justPressed(GP_BTN.A) || gp.justPressed(GP_BTN.RB));
    const gpPrimaryJustReleased =
      gp.connected && (gp.justReleased(GP_BTN.RT) || gp.justReleased(GP_BTN.A) || gp.justReleased(GP_BTN.RB));

    const gpAiming = gp.connected && (gp.pressed(GP_BTN.LT) || gp.pressed(GP_BTN.LB));
    const gpReloadJustPressed = gp.connected && (gp.justPressed(GP_BTN.X) || gp.justPressed(GP_BTN.B));

    // Racing specific controls:
    // - Accelerate (manual throttle!): W/Up (PC), Pedal Primary Touch (Mobile), RT/A (Gamepad in Kart; RT in Drag)
    const isDrag = this.mode === 'drag_race';
    const gpAccelerate = gp.connected && (isDrag ? gp.pressed(GP_BTN.RT) : gp.pressed(GP_BTN.RT) || gp.pressed(GP_BTN.A));
    const acceleratePressed =
      this.keys.has('KeyW') ||
      this.keys.has('ArrowUp') ||
      this._touchPrimaryHeld ||
      gpAccelerate;

    const brakePressed =
      this.keys.has('KeyS') ||
      this.keys.has('ArrowDown') ||
      (gp.connected && gp.pressed(GP_BTN.B));

    // - Nitro (separate from Power!): Shift (PC), Flame Secondary Touch (Mobile), RB / X (Gamepad)
    const gpNitroPressed = gp.connected && (gp.pressed(GP_BTN.RB) || gp.pressed(GP_BTN.X));
    const gpNitroJustPressed = gp.connected && (gp.justPressed(GP_BTN.RB) || gp.justPressed(GP_BTN.X));
    const nitroPressed =
      this.keys.has('ShiftLeft') ||
      this.keys.has('ShiftRight') ||
      this._touchSecondaryHeld ||
      gpNitroPressed;
    const nitroJustPressed = this._secondaryQueued || gpNitroJustPressed;

    // - Power (Kart item — LT or LB on Gamepad!, E/Space/Q on PC, Power Touch btn on Mobile)
    const gpPowerJustPressed = gp.connected && (gp.justPressed(GP_BTN.LT) || gp.justPressed(GP_BTN.LB));
    const powerJustPressed = this._powerQueued || gpPowerJustPressed;

    // - Shift Gear (Drag Race — Space/E on PC, Power/Shift Touch btn on Mobile, A/Y on Gamepad)
    const gpShiftJustPressed = gp.connected && (gp.justPressed(GP_BTN.A) || gp.justPressed(GP_BTN.Y));
    const shiftJustPressed = this._powerQueued || gpShiftJustPressed;

    const primaryPressed =
      this.mouseDown ||
      this.keys.has('Space') ||
      this._touchPrimaryHeld ||
      this._touchLeftFireHeld ||
      gpPrimaryPressed;

    const aiming = this.rightMouseDown || this.touchAdsActive || gpAiming;

    // Right-stick camera look (uses separate gamepadSensitivity + configured curve & deadzones)
    let lookDeltaX = this.lookDeltaX;
    let lookDeltaY = this.lookDeltaY;
    if (gp.connected && this._isShooterMode() && (gp.lookX !== 0 || gp.lookY !== 0)) {
      const gpSens = prefs.gamepadSensitivity ?? 1.2;
      const zoomScale = aiming || gpPrimaryPressed ? 0.52 : 1.0;
      const yawSpeed = 2.65 * gpSens * zoomScale;
      const pitchSpeed = 1.95 * gpSens * zoomScale;
      lookDeltaX += gp.lookX * yawSpeed * dt;
      lookDeltaY += gp.lookY * pitchSpeed * dt;
    }

    const state = {
      moveX,
      moveZ,
      lookDeltaX,
      lookDeltaY,
      primaryPressed,
      primaryJustPressed: this._primaryQueued || gpPrimaryJustPressed,
      primaryJustReleased: this._primaryReleased || gpPrimaryJustReleased,
      reloadJustPressed: this._reloadQueued || gpReloadJustPressed,
      secondaryPressed: nitroPressed,
      secondaryJustPressed: nitroJustPressed,
      // Dedicated racing & power controls
      acceleratePressed,
      brakePressed,
      nitroPressed,
      nitroJustPressed,
      powerJustPressed,
      shiftJustPressed,
      aiming,
      aimAssistEnabled: prefs.aimAssistEnabled ?? true,
      isTouch: this.isTouchDevice,
      // Gamepad discrete navigation (used by Tabletop minigames)
      gpConnected: gp.connected,
      navX: gp.navX,
      navY: gp.navY,
      gpConfirmJustPressed: gp.connected && (gp.justPressed(GP_BTN.A) || gp.justPressed(GP_BTN.RT)),
      gpCancelJustPressed: gp.connected && gp.justPressed(GP_BTN.B),
      gpJustPressedX: gp.connected && gp.justPressed(GP_BTN.X),
      gpJustPressedY: gp.connected && gp.justPressed(GP_BTN.Y),
      gpJustPressedB: gp.connected && gp.justPressed(GP_BTN.B),
    };

    this.lookDeltaX = 0;
    this.lookDeltaY = 0;
    this._primaryQueued = false;
    this._primaryReleased = false;
    this._reloadQueued = false;
    this._secondaryQueued = false;
    this._powerQueued = false;

    return state;
  }
}
