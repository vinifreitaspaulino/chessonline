/**
 * Explicit on-screen mobile diagnostic console.
 * Captures console.log/warn/error, unhandled errors/rejections, and structured P2P/ICE logs.
 * Renders both a toggleable full-screen/bottom drawer (available anywhere) and an optional
 * inline container inside the Lobby waiting card.
 */

class DebugConsole {
  constructor() {
    this.entries = [];
    this.maxEntries = 180;
    this.drawerEl = null;
    this.drawerListEl = null;
    this.inlineListEl = null;
    this.badgeEl = null;
    this.errorCount = 0;
    this.isOpen = false;
    this._hooked = false;
  }

  init() {
    this.drawerEl = document.getElementById('mobile-console-drawer');
    this.drawerListEl = document.getElementById('mobile-console-lines');
    this.inlineListEl = document.getElementById('lobby-console-lines');
    this.badgeEl = document.getElementById('console-error-badge');

    document.getElementById('btn-console-fab')?.addEventListener('click', () => this.toggle());
    document.getElementById('btn-console-lobby')?.addEventListener('click', () => this.toggle());
    document.getElementById('btn-console-close')?.addEventListener('click', () => this.close());
    document.getElementById('btn-console-clear')?.addEventListener('click', () => this.clear());
    document.getElementById('btn-console-copy')?.addEventListener('click', () => this.copyAll());

    this._hookGlobals();
    this.log('SYS', `UA: ${navigator.userAgent.slice(0, 72)}`, 'info');
    this.log('SYS', `Origin: ${window.location.origin} | Secure: ${window.isSecureContext}`, 'info');
  }

  _hookGlobals() {
    if (this._hooked) return;
    this._hooked = true;

    const origLog = console.log.bind(console);
    const origWarn = console.warn.bind(console);
    const origError = console.error.bind(console);

    const stringify = (args) =>
      args
        .map((a) => {
          if (a instanceof Error) return `${a.name}: ${a.message}`;
          if (typeof a === 'object' && a !== null) {
            try {
              return JSON.stringify(a);
            } catch {
              return String(a);
            }
          }
          return String(a);
        })
        .join(' ');

    console.log = (...args) => {
      origLog(...args);
      this._push('LOG', stringify(args), 'info');
    };
    console.warn = (...args) => {
      origWarn(...args);
      this._push('WARN', stringify(args), 'warn');
    };
    console.error = (...args) => {
      origError(...args);
      this._push('ERR', stringify(args), 'error');
    };

    window.addEventListener('error', (e) => {
      const loc = e.filename ? ` (${e.filename.split('/').pop()}:${e.lineno})` : '';
      this._push('JS_ERR', `${e.message || 'Erro desconhecido'}${loc}`, 'error');
    });

    window.addEventListener('unhandledrejection', (e) => {
      const reason = e.reason instanceof Error ? `${e.reason.name}: ${e.reason.message}` : String(e.reason);
      this._push('PROMISE', reason, 'error');
    });

    // Observe all RTCPeerConnections (including internal Trystero/simple-peer ones)
    if (typeof window.RTCPeerConnection === 'function' && !window.RTCPeerConnection.__monitored) {
      const NativePC = window.RTCPeerConnection;
      const self = this;
      let pcCounter = 0;

      const MonitoredPC = function (...args) {
        const pc = new NativePC(...args);
        const id = ++pcCounter;
        const gatheredTypes = new Set();

        self._push('RTC', `PC#${id} criado`, 'info');

        pc.addEventListener('icecandidate', (ev) => {
          if (ev.candidate && ev.candidate.candidate) {
            const m = ev.candidate.candidate.match(/ typ (\w+)/);
            const typ = m ? m[1] : 'unknown';
            if (!gatheredTypes.has(typ)) {
              gatheredTypes.add(typ);
              self._push('ICE', `PC#${id} candidato obtido: ${typ}`, typ === 'relay' ? 'ok' : 'info');
            }
          } else if (ev.candidate === null) {
            self._push(
              'ICE',
              `PC#${id} coleta concluída [${[...gatheredTypes].join(', ') || 'nenhum'}]`,
              gatheredTypes.size > 0 ? 'info' : 'error'
            );
          }
        });

        pc.addEventListener('iceconnectionstatechange', () => {
          const st = pc.iceConnectionState;
          const lvl = st === 'connected' || st === 'completed'
            ? 'ok'
            : st === 'failed' || st === 'disconnected'
              ? 'error'
              : 'info';
          self._push('ICE', `PC#${id} estado -> ${st}`, lvl);
        });

        pc.addEventListener('connectionstatechange', () => {
          const st = pc.connectionState;
          if (st === 'connected' || st === 'failed') {
            self._push('RTC', `PC#${id} conexão -> ${st}`, st === 'connected' ? 'ok' : 'error');
          }
        });

        return pc;
      };

      MonitoredPC.prototype = NativePC.prototype;
      Object.setPrototypeOf(MonitoredPC, NativePC);
      MonitoredPC.__monitored = true;
      window.RTCPeerConnection = MonitoredPC;
    }
  }

  log(tag, message, level = 'info') {
    this._push(tag, message, level);
  }

  _push(tag, message, level = 'info') {
    const now = new Date();
    const ts = `${String(now.getMinutes()).padStart(2, '0')}:${String(now.getSeconds()).padStart(2, '0')}.${String(now.getMilliseconds()).padStart(3, '0')}`;
    const entry = { ts, tag, message: String(message), level };
    this.entries.push(entry);
    if (this.entries.length > this.maxEntries) {
      this.entries.shift();
    }

    if (level === 'error') {
      this.errorCount += 1;
      if (this.badgeEl) {
        this.badgeEl.textContent = String(this.errorCount);
        this.badgeEl.classList.remove('hidden');
      }
    }

    this._appendLine(this.drawerListEl, entry);
    this._appendLine(this.inlineListEl, entry);
  }

  _appendLine(container, entry) {
    if (!container) return;
    const line = document.createElement('div');
    line.className = `console-line console-${entry.level}`;
    line.textContent = `[${entry.ts}] [${entry.tag}] ${entry.message}`;
    container.appendChild(line);

    while (container.children.length > this.maxEntries) {
      container.removeChild(container.firstChild);
    }
    container.scrollTop = container.scrollHeight;
  }

  open() {
    this.isOpen = true;
    this.drawerEl?.classList.remove('hidden');
    if (this.drawerListEl) {
      this.drawerListEl.scrollTop = this.drawerListEl.scrollHeight;
    }
  }

  close() {
    this.isOpen = false;
    this.drawerEl?.classList.add('hidden');
  }

  toggle() {
    if (this.isOpen) this.close();
    else this.open();
  }

  clear() {
    this.entries = [];
    this.errorCount = 0;
    if (this.badgeEl) this.badgeEl.classList.add('hidden');
    if (this.drawerListEl) this.drawerListEl.innerHTML = '';
    if (this.inlineListEl) this.inlineListEl.innerHTML = '';
  }

  async copyAll() {
    const text = this.entries.map((e) => `[${e.ts}] [${e.tag}] ${e.message}`).join('\n');
    try {
      await navigator.clipboard.writeText(text || '(sem logs)');
      this.log('SYS', 'Logs copiados para a área de transferência.', 'ok');
    } catch {
      window.prompt('Copie os logs:', text);
    }
  }
}

export const debugConsole = new DebugConsole();
