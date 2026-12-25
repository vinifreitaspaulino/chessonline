/**
 * Procedural Web Audio API sound effects synthesizer.
 * Zero external MP3 dependencies; fails silently if AudioContext is unavailable.
 */

export class AudioManager {
  constructor(initialPrefs = {}) {
    this.ctx = null;
    this.enabled = initialPrefs.soundEnabled ?? true;
    this.volume = initialPrefs.volume ?? 0.7;
  }

  unlock() {
    if (!this.enabled) return;
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      if (!this.ctx) {
        this.ctx = new AudioCtx();
      }
      if (this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
    } catch {
      // Ignore audio unlock errors
    }
  }

  setConfig({ soundEnabled, volume }) {
    if (typeof soundEnabled === 'boolean') this.enabled = soundEnabled;
    if (typeof volume === 'number') this.volume = Math.min(1, Math.max(0, volume));
  }

  _canPlay() {
    if (!this.enabled || this.volume <= 0.001) return false;
    if (!this.ctx) this.unlock();
    return Boolean(this.ctx && this.ctx.state === 'running');
  }

  _tone({ type = 'sine', freqStart = 440, freqEnd = 440, duration = 0.1, gainPeak = 0.25, delay = 0 }) {
    if (!this._canPlay()) return;
    try {
      const now = this.ctx.currentTime + delay;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freqStart, now);
      if (freqEnd !== freqStart) {
        osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), now + duration);
      }
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(gainPeak * this.volume, now + 0.008);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + duration + 0.02);
    } catch {
      // Silent fail
    }
  }

  _noise({ duration = 0.08, gainPeak = 0.2, filterFreq = 1400 }) {
    if (!this._canPlay()) return;
    try {
      const sampleRate = this.ctx.sampleRate;
      const length = Math.max(1, Math.floor(sampleRate * duration));
      const buffer = this.ctx.createBuffer(1, length, sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < length; i++) {
        data[i] = (Math.random() * 2 - 1) * (1 - i / length);
      }
      const src = this.ctx.createBufferSource();
      src.buffer = buffer;

      const filter = this.ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.value = filterFreq;

      const gain = this.ctx.createGain();
      const now = this.ctx.currentTime;
      gain.gain.setValueAtTime(gainPeak * this.volume, now);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

      src.connect(filter);
      filter.connect(gain);
      gain.connect(this.ctx.destination);
      src.start(now);
    } catch {
      // Silent fail
    }
  }

  playUiClick() {
    this._tone({ type: 'sine', freqStart: 640, freqEnd: 460, duration: 0.032, gainPeak: 0.1 });
  }

  playPiecePickup() {
    this._tone({ type: 'triangle', freqStart: 420, freqEnd: 560, duration: 0.04, gainPeak: 0.12 });
  }

  playMove() {
    // Crisp woody chess piece thock
    this._noise({ duration: 0.032, gainPeak: 0.18, filterFreq: 950 });
    this._tone({ type: 'triangle', freqStart: 270, freqEnd: 135, duration: 0.065, gainPeak: 0.22 });
    this._tone({ type: 'sine', freqStart: 540, freqEnd: 320, duration: 0.025, gainPeak: 0.08, delay: 0.008 });
  }

  playCapture() {
    // Punchy capture snap
    this._noise({ duration: 0.055, gainPeak: 0.26, filterFreq: 1350 });
    this._tone({ type: 'triangle', freqStart: 360, freqEnd: 110, duration: 0.09, gainPeak: 0.26 });
    this._tone({ type: 'sine', freqStart: 680, freqEnd: 440, duration: 0.05, gainPeak: 0.14, delay: 0.02 });
  }

  playCheck() {
    this._tone({ type: 'triangle', freqStart: 660, freqEnd: 660, duration: 0.08, gainPeak: 0.2, delay: 0 });
    this._tone({ type: 'triangle', freqStart: 880, freqEnd: 880, duration: 0.12, gainPeak: 0.22, delay: 0.085 });
  }

  playRouletteTick() {
    this._tone({ type: 'square', freqStart: 780, freqEnd: 520, duration: 0.035, gainPeak: 0.12 });
  }

  playRouletteWin() {
    this._tone({ type: 'triangle', freqStart: 523, freqEnd: 523, duration: 0.1, gainPeak: 0.22, delay: 0 });
    this._tone({ type: 'triangle', freqStart: 659, freqEnd: 659, duration: 0.1, gainPeak: 0.22, delay: 0.09 });
    this._tone({ type: 'triangle', freqStart: 784, freqEnd: 880, duration: 0.18, gainPeak: 0.24, delay: 0.18 });
  }

  playCountdown(isGo = false) {
    this._tone({
      type: 'sine',
      freqStart: isGo ? 880 : 440,
      freqEnd: isGo ? 1046 : 440,
      duration: isGo ? 0.22 : 0.11,
      gainPeak: 0.22,
    });
  }

  playShot(weaponSound = 'pistol') {
    this.playWeaponSound(weaponSound);
  }

  playWeaponSound(kind = 'pistol') {
    if (kind === 'sniper') {
      this._noise({ duration: 0.18, gainPeak: 0.42, filterFreq: 900 });
      this._tone({ type: 'sawtooth', freqStart: 150, freqEnd: 34, duration: 0.22, gainPeak: 0.34 });
      return;
    }
    if (kind === 'shotgun') {
      this._noise({ duration: 0.16, gainPeak: 0.44, filterFreq: 680 });
      this._tone({ type: 'square', freqStart: 130, freqEnd: 38, duration: 0.15, gainPeak: 0.28 });
      return;
    }
    if (kind === 'smg') {
      this._noise({ duration: 0.055, gainPeak: 0.24, filterFreq: 2200 });
      this._tone({ type: 'sawtooth', freqStart: 310, freqEnd: 110, duration: 0.05, gainPeak: 0.16 });
      return;
    }
    if (kind === 'rifle') {
      this._noise({ duration: 0.08, gainPeak: 0.3, filterFreq: 1800 });
      this._tone({ type: 'sawtooth', freqStart: 250, freqEnd: 70, duration: 0.08, gainPeak: 0.2 });
      return;
    }
    if (kind === 'sword') {
      this._noise({ duration: 0.14, gainPeak: 0.22, filterFreq: 2600 });
      this._tone({ type: 'triangle', freqStart: 640, freqEnd: 210, duration: 0.13, gainPeak: 0.22 });
      return;
    }
    // Default: pistol
    this._noise({ duration: 0.09, gainPeak: 0.34, filterFreq: 1600 });
    this._tone({ type: 'sawtooth', freqStart: 220, freqEnd: 55, duration: 0.09, gainPeak: 0.22 });
  }

  playHit(headshot = false) {
    this._tone({
      type: 'triangle',
      freqStart: headshot ? 1400 : 950,
      freqEnd: headshot ? 1800 : 650,
      duration: headshot ? 0.12 : 0.07,
      gainPeak: 0.25,
    });
  }

  playDamage() {
    this._tone({ type: 'sawtooth', freqStart: 160, freqEnd: 70, duration: 0.14, gainPeak: 0.24 });
  }

  playReload(done = false) {
    if (done) {
      this._tone({ type: 'triangle', freqStart: 520, freqEnd: 780, duration: 0.08, gainPeak: 0.18 });
    } else {
      this._tone({ type: 'square', freqStart: 320, freqEnd: 200, duration: 0.07, gainPeak: 0.14 });
    }
  }

  playPowerup() {
    this._tone({ type: 'triangle', freqStart: 587, freqEnd: 880, duration: 0.1, gainPeak: 0.22, delay: 0 });
    this._tone({ type: 'triangle', freqStart: 880, freqEnd: 1175, duration: 0.14, gainPeak: 0.22, delay: 0.08 });
  }

  playShift(perfect = true) {
    if (perfect) {
      this._tone({ type: 'triangle', freqStart: 480, freqEnd: 920, duration: 0.11, gainPeak: 0.22 });
    } else {
      this._tone({ type: 'sawtooth', freqStart: 220, freqEnd: 130, duration: 0.14, gainPeak: 0.2 });
    }
  }

  playNitro() {
    this._noise({ duration: 0.35, gainPeak: 0.25, filterFreq: 900 });
    this._tone({ type: 'sawtooth', freqStart: 180, freqEnd: 620, duration: 0.32, gainPeak: 0.18 });
  }

  playObstacleHit() {
    this._noise({ duration: 0.14, gainPeak: 0.3, filterFreq: 500 });
    this._tone({ type: 'square', freqStart: 130, freqEnd: 50, duration: 0.14, gainPeak: 0.24 });
  }

  playVictory() {
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((f, i) => {
      this._tone({ type: 'triangle', freqStart: f, freqEnd: f, duration: 0.18, gainPeak: 0.22, delay: i * 0.1 });
    });
  }

  playDefeat() {
    const notes = [392.0, 349.23, 311.13, 261.63];
    notes.forEach((f, i) => {
      this._tone({ type: 'sawtooth', freqStart: f, freqEnd: f * 0.96, duration: 0.2, gainPeak: 0.16, delay: i * 0.12 });
    });
  }
}
