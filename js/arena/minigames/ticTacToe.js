/**
 * Minigame #5: Jogo da Velha (Tic-Tac-Toe 3x3 Tabletop Duel)
 * Fast Arena Branca 3x3 board. Attacker moves first.
 * 3 in a row wins immediately; draws reset into sudden death until someone wins or 30s expires.
 */

import { BaseMinigame } from './baseMinigame.js';

const WIN_LINES = [
  [0, 1, 2],
  [3, 4, 5],
  [6, 7, 8],
  [0, 3, 6],
  [1, 4, 7],
  [2, 5, 8],
  [0, 4, 8],
  [2, 4, 6],
];

export class TicTacToeMinigame extends BaseMinigame {
  constructor(context) {
    super(context);
    this.localColor = context.localColor;
    this.remoteColor = context.localColor === 'w' ? 'b' : 'w';
    this.attackerColor = context.pendingCapture?.attackerColor || 'w';

    this.board = Array(9).fill(null); // 'w' | 'b' | null
    this.turn = this.attackerColor;
    this.round = 1;
    this.botTimer = null;
    this.rootEl = null;
    this.cells = [];
    this.statusEl = null;
    this.cursorIdx = 4;
  }

  init() {
    const { hud, containerEl } = this.ctx;
    hud.setMode('tic_tac_toe');
    hud.updateMeters({ localPct: 100, localText: '✕ / ○', remotePct: 100, remoteText: '3×3' });

    const root = document.createElement('div');
    root.className = 'tabletop-stage';

    const card = document.createElement('div');
    card.className = 'tabletop-card';

    const status = document.createElement('div');
    status.className = 'tabletop-status';
    this.statusEl = status;

    const grid = document.createElement('div');
    grid.className = 'ttt-grid';

    for (let i = 0; i < 9; i++) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'ttt-cell';
      btn.setAttribute('aria-label', `Casa ${i + 1}`);
      btn.addEventListener('click', () => this._handleLocalClick(i));
      grid.appendChild(btn);
      this.cells.push(btn);
    }

    card.append(status, grid);
    root.appendChild(card);
    containerEl.appendChild(root);
    this.rootEl = root;

    this._render();
  }

  update(_dt, input, _remoteState, { locked }) {
    this._locked = Boolean(locked);

    if (input?.gpConnected && this.cells.length === 9 && !this.finished) {
      if (input.navX !== 0 || input.navY !== 0) {
        const row = (Math.floor(this.cursorIdx / 3) + input.navY + 3) % 3;
        const col = ((this.cursorIdx % 3) + input.navX + 3) % 3;
        this.cursorIdx = row * 3 + col;
        this.ctx.audio.playRouletteTick();
      }
      for (let i = 0; i < 9; i++) {
        this.cells[i].classList.toggle('gp-focus', i === this.cursorIdx);
      }
      if (!locked && input.gpConfirmJustPressed) {
        this._handleLocalClick(this.cursorIdx);
      }
    }

    if (!locked && !this.finished && this.ctx.isBotMode && this.turn === 'b' && !this.botTimer) {
      this.botTimer = setTimeout(() => {
        this.botTimer = null;
        if (this.finished || this.turn !== 'b') return;
        const pick = this._chooseBotCell();
        if (pick !== -1) this._applyMove(pick, 'b');
      }, 480);
    }
  }

  _handleLocalClick(idx) {
    if (this._locked || this.finished) return;
    if (this.turn !== this.localColor) return;
    if (this.board[idx] !== null) return;

    this._applyMove(idx, this.localColor);
    this.ctx.sendEvent({ type: 'TTT_MOVE', cell: idx, color: this.localColor });
  }

  onNetworkEvent(event) {
    if (!event || typeof event !== 'object' || this.finished) return;
    if (event.type === 'TTT_MOVE' && typeof event.cell === 'number') {
      const idx = event.cell;
      if (idx >= 0 && idx < 9 && this.board[idx] === null && event.color === this.turn) {
        this._applyMove(idx, event.color);
      }
    }
  }

  _applyMove(idx, color) {
    this.board[idx] = color;
    this.ctx.audio.playMove();

    const winLine = this._checkWinner(color);
    if (winLine) {
      this._render(winLine);
      this.finished = true;
      if (this.ctx.role === 'host') {
        this.ctx.onFinish(color, 'eliminated');
      }
      return;
    }

    // Check draw (velha) -> sudden death reset!
    if (this.board.every((c) => c !== null)) {
      this._render();
      if (this.statusEl) this.statusEl.textContent = 'VELHA! NOVA RODADA...';
      setTimeout(() => {
        if (this.finished) return;
        this.board.fill(null);
        this.round += 1;
        // Alternate who starts on sudden death
        this.turn = this.round % 2 === 1 ? this.attackerColor : (this.attackerColor === 'w' ? 'b' : 'w');
        this._render();
      }, 700);
      return;
    }

    this.turn = color === 'w' ? 'b' : 'w';
    this._render();
  }

  _checkWinner(color) {
    for (const line of WIN_LINES) {
      if (line.every((i) => this.board[i] === color)) return line;
    }
    return null;
  }

  _chooseBotCell() {
    const empty = [];
    for (let i = 0; i < 9; i++) if (this.board[i] === null) empty.push(i);
    if (empty.length === 0) return -1;

    // 1. Win if possible
    for (const i of empty) {
      this.board[i] = 'b';
      const wins = Boolean(this._checkWinner('b'));
      this.board[i] = null;
      if (wins) return i;
    }
    // 2. Block player win (80% of the time so it feels human)
    if (Math.random() < 0.8) {
      for (const i of empty) {
        this.board[i] = 'w';
        const blocks = Boolean(this._checkWinner('w'));
        this.board[i] = null;
        if (blocks) return i;
      }
    }
    // 3. Center or random corner/cell
    if (this.board[4] === null && Math.random() < 0.7) return 4;
    return empty[Math.floor(Math.random() * empty.length)];
  }

  _render(winLine = null) {
    const myTurn = this.turn === this.localColor;
    if (this.statusEl) {
      this.statusEl.textContent = winLine
        ? (this.turn === this.localColor ? 'VOCÊ FECHOU A LINHA!' : 'OPONENTE FECHOU A LINHA!')
        : myTurn
          ? `SUA VEZ (${this.localColor === 'w' ? 'X' : 'O'})`
          : 'VEZ DO OPONENTE...';
      this.statusEl.classList.toggle('my-turn', myTurn && !winLine);
    }

    const svgX =
      '<svg class="ttt-mark-svg" viewBox="0 0 64 64" fill="none" stroke="currentColor" stroke-width="9" stroke-linecap="round"><line x1="15" y1="15" x2="49" y2="49"/><line x1="49" y1="15" x2="15" y2="49"/></svg>';
    const svgO =
      '<svg class="ttt-mark-svg" viewBox="0 0 64 64" fill="none" stroke="currentColor" stroke-width="9"><circle cx="32" cy="32" r="19"/></svg>';

    for (let i = 0; i < 9; i++) {
      const cell = this.cells[i];
      const val = this.board[i];
      const key = val || '';
      if (cell.dataset.mark !== key) {
        cell.dataset.mark = key;
        cell.innerHTML = val === 'w' ? svgX : val === 'b' ? svgO : '';
      }
      cell.classList.toggle('mark-w', val === 'w');
      cell.classList.toggle('mark-b', val === 'b');
      cell.classList.toggle('win-cell', Boolean(winLine && winLine.includes(i)));
      cell.disabled = Boolean(val !== null || !myTurn || this.finished);
    }
  }

  getTimeoutWinner(attackerColor) {
    return attackerColor === 'w' ? 'b' : 'w';
  }

  dispose() {
    clearTimeout(this.botTimer);
    this.botTimer = null;
    if (this.rootEl && this.rootEl.parentNode) {
      this.rootEl.parentNode.removeChild(this.rootEl);
    }
    this.rootEl = null;
    this.cells = [];
  }
}
