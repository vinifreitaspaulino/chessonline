/**
 * Reusable 3D Arena Engine (Three.js).
 * Maintains a single WebGLRenderer instance, Arena Branca lighting,
 * capped deltaTime loop, and strict GPU memory disposal between duels.
 */

import * as THREE from 'three';
import { CONFIG } from '../config.js';

export class ArenaEngine {
  constructor(containerEl, { onContextLost } = {}) {
    this.containerEl = containerEl;
    this.onContextLost = onContextLost;

    this.renderer = null;
    this.scene = null;
    this.camera = null;

    this.running = false;
    this.rafId = null;
    this.lastFrameTime = 0;
    this.fps = 0;
    this._fpsAccum = 0;
    this._fpsFrames = 0;

    this.activeMinigame = null;
    this.tickCallback = null;

    this._onResize = this._handleResize.bind(this);
  }

  ensureRenderer() {
    if (this.renderer) return;

    const isMobile = window.matchMedia('(pointer: coarse)').matches;
    const maxDpr = isMobile ? 1.5 : 2;

    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, maxDpr));
    this.renderer.setSize(this.containerEl.clientWidth || window.innerWidth, this.containerEl.clientHeight || window.innerHeight);
    this.renderer.setClearColor(CONFIG.COLORS.BG_HEX, 1);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    const canvas = this.renderer.domElement;
    canvas.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
      this.stop();
      this.onContextLost?.();
    });

    this.containerEl.innerHTML = '';
    this.containerEl.appendChild(canvas);
    window.addEventListener('resize', this._onResize);
  }

  getCanvas() {
    this.ensureRenderer();
    return this.renderer.domElement;
  }

  createFreshScene({ fogNear = 24, fogFar = 120 } = {}) {
    this.ensureRenderer();
    this.disposeScene();

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(CONFIG.COLORS.BG_HEX);
    this.scene.fog = new THREE.Fog(CONFIG.COLORS.FOG_HEX, fogNear, fogFar);

    const w = this.containerEl.clientWidth || window.innerWidth;
    const h = this.containerEl.clientHeight || window.innerHeight;
    this.camera = new THREE.PerspectiveCamera(72, w / Math.max(1, h), 0.1, 260);

    // Arena Branca studio lighting: bright Hemisphere + clean soft Directional
    const hemi = new THREE.HemisphereLight(0xffffff, 0xdbe0ea, 1.15);
    hemi.position.set(0, 40, 0);
    this.scene.add(hemi);

    const dir = new THREE.DirectionalLight(0xffffff, 0.95);
    dir.position.set(18, 34, 22);
    dir.castShadow = true;
    dir.shadow.mapSize.width = 1024;
    dir.shadow.mapSize.height = 1024;
    dir.shadow.camera.near = 2;
    dir.shadow.camera.far = 110;
    const d = 32;
    dir.shadow.camera.left = -d;
    dir.shadow.camera.right = d;
    dir.shadow.camera.top = d;
    dir.shadow.camera.bottom = -d;
    dir.shadow.bias = -0.0005;
    this.scene.add(dir);

    this._handleResize();
    return { scene: this.scene, camera: this.camera };
  }

  start(minigame, tickCallback) {
    this.activeMinigame = minigame;
    this.tickCallback = tickCallback;
    this.running = true;
    this.lastFrameTime = performance.now();
    this._fpsAccum = 0;
    this._fpsFrames = 0;
    this._loop(this.lastFrameTime);
  }

  stop() {
    this.running = false;
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }

  unloadMinigame() {
    this.stop();
    if (this.activeMinigame) {
      try {
        this.activeMinigame.dispose();
      } catch (err) {
        console.error('[ArenaEngine] minigame.dispose error:', err);
      }
      this.activeMinigame = null;
    }
    this.tickCallback = null;
    this.disposeScene();
  }

  disposeScene() {
    if (!this.scene) return;
    this.scene.traverse((obj) => {
      if (obj.geometry) {
        obj.geometry.dispose();
      }
      if (obj.material) {
        if (Array.isArray(obj.material)) {
          obj.material.forEach((m) => this._disposeMaterial(m));
        } else {
          this._disposeMaterial(obj.material);
        }
      }
    });
    while (this.scene.children.length > 0) {
      this.scene.remove(this.scene.children[0]);
    }
    this.scene = null;
    this.camera = null;
    if (this.renderer) {
      this.renderer.renderLists?.dispose?.();
    }
  }

  _disposeMaterial(mat) {
    if (!mat) return;
    for (const key of Object.keys(mat)) {
      const val = mat[key];
      if (val && typeof val === 'object' && typeof val.dispose === 'function') {
        val.dispose();
      }
    }
    mat.dispose();
  }

  _handleResize() {
    if (!this.renderer) return;
    const w = this.containerEl.clientWidth || window.innerWidth;
    const h = this.containerEl.clientHeight || window.innerHeight;
    this.renderer.setSize(w, h);
    if (this.camera) {
      this.camera.aspect = w / Math.max(1, h);
      this.camera.updateProjectionMatrix();
    }
  }

  _loop(now) {
    if (!this.running) return;
    this.rafId = requestAnimationFrame((t) => this._loop(t));

    const rawDt = (now - this.lastFrameTime) / 1000;
    this.lastFrameTime = now;
    const dt = Math.min(Math.max(rawDt, 0.001), 0.05);

    this._fpsAccum += rawDt;
    this._fpsFrames += 1;
    if (this._fpsAccum >= 0.5) {
      this.fps = Math.round(this._fpsFrames / this._fpsAccum);
      this._fpsAccum = 0;
      this._fpsFrames = 0;
    }

    if (this.tickCallback) {
      this.tickCallback(dt);
    }

    if (this.renderer && this.scene && this.camera) {
      this.renderer.render(this.scene, this.camera);
    }
  }

  getDebugStats() {
    return {
      fps: this.fps,
      geometries: this.renderer ? this.renderer.info.memory.geometries : 0,
      textures: this.renderer ? this.renderer.info.memory.textures : 0,
    };
  }
}
