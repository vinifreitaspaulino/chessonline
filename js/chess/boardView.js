/**
 * Minimalist 2D Chess Board View (HTML Grid + per-piece skinned SVG pieces).
 * Supports click-to-move, smooth Drag & Drop (mouse & touch), glide animations
 * between squares, Gamepad cursor navigation, and Chess.com-style FEN replay viewing.
 */

import { Chess } from 'chess.js';
import { createPieceSvg, DEFAULT_EQUIPPED_SKINS } from '../core/skins.js';

const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];
const RANKS = ['8', '7', '6', '5', '4', '3', '2', '1'];

export class BoardView {
  constructor(boardEl, { onSquareClick, onDragStart, onDropMove } = {}) {
    this.boardEl = boardEl;
    this.onSquareClick = onSquareClick;
    this.onDragStart = onDragStart; // (sq) => boolean (true if piece can be dragged)
    this.onDropMove = onDropMove; // (fromSq, toSq) => void
    this.perspective = 'w';
    this.selectedSquare = null;
    this.gpCursor = null; // { row, col } in visual 0..7 coords
    this.legalTargets = new Map(); // sq -> { isCapture: boolean }
    this.squareButtons = new Map();
    this.skins = {
      w: { ...DEFAULT_EQUIPPED_SKINS },
      b: { ...DEFAULT_EQUIPPED_SKINS },
    };

    // Drag & Drop state
    this._drag = null; // { pointerId, fromSq, startX, startY, active, ghostEl, hoverSq, isTouch }
    this._suppressNextClick = false;
    this._lastAnimatedMoveKey = null;

    this._buildGrid();
    this._bindDragHandlers();
  }

  _bindDragHandlers() {
    if (!this.onDragStart || !this.onDropMove) return;

    this.boardEl.addEventListener('pointerdown', (e) => {
      if (e.button !== undefined && e.button !== 0 && e.pointerType === 'mouse') return;
      const btn = e.target.closest?.('.sq');
      if (!btn) return;
      const sq = btn.dataset.square;
      if (!sq) return;

      this._drag = {
        pointerId: e.pointerId,
        fromSq: sq,
        startX: e.clientX,
        startY: e.clientY,
        active: false,
        cancelled: false,
        ghostEl: null,
        hoverSq: null,
        isTouch: e.pointerType === 'touch',
      };
    });

    this.boardEl.addEventListener('pointermove', (e) => {
      const d = this._drag;
      if (!d || d.cancelled || e.pointerId !== d.pointerId) return;

      const dragThreshold = d.isTouch ? 14 : 7;
      const dist = Math.hypot(e.clientX - d.startX, e.clientY - d.startY);
      if (!d.active && dist >= dragThreshold) {
        const canDrag = this.onDragStart(d.fromSq);
        if (!canDrag) {
          d.cancelled = true;
          return;
        }
        d.active = true;
        try {
          this.boardEl.setPointerCapture?.(e.pointerId);
        } catch {
          // ignore
        }
        const srcEntry = this.squareButtons.get(d.fromSq);
        const svgMarkup = srcEntry?.pieceHost?.innerHTML || '';
        if (srcEntry && svgMarkup) {
          srcEntry.btn.classList.add('dragging-source');
          const rect = srcEntry.btn.getBoundingClientRect();
          const ghost = document.createElement('div');
          ghost.className = 'piece-drag-ghost';
          ghost.style.width = `${rect.width * 0.92}px`;
          ghost.style.height = `${rect.height * 0.92}px`;
          ghost.innerHTML = svgMarkup;
          document.body.appendChild(ghost);
          d.ghostEl = ghost;
        }
      }

      if (d.active && d.ghostEl) {
        const yOffset = d.isTouch ? -24 : 0;
        d.ghostEl.style.left = `${e.clientX}px`;
        d.ghostEl.style.top = `${e.clientY + yOffset}px`;

        const targetSq = this._squareFromClientPoint(e.clientX, e.clientY + yOffset * 0.35);
        if (targetSq !== d.hoverSq) {
          if (d.hoverSq) this.squareButtons.get(d.hoverSq)?.btn.classList.remove('drag-hover');
          d.hoverSq = targetSq;
          if (targetSq && this.legalTargets.has(targetSq)) {
            this.squareButtons.get(targetSq)?.btn.classList.add('drag-hover');
          }
        }
      }
    });

    const finishDrag = (e, cancelled = false) => {
      const d = this._drag;
      if (!d || e.pointerId !== d.pointerId) return;
      this._drag = null;

      try {
        this.boardEl.releasePointerCapture?.(e.pointerId);
      } catch {
        // ignore
      }

      if (d.fromSq) this.squareButtons.get(d.fromSq)?.btn.classList.remove('dragging-source');
      if (d.hoverSq) this.squareButtons.get(d.hoverSq)?.btn.classList.remove('drag-hover');
      if (d.ghostEl && d.ghostEl.parentNode) {
        d.ghostEl.parentNode.removeChild(d.ghostEl);
      }

      if (cancelled) return;

      // Suppress trailing browser click so pointerup handles both tap AND drag cleanly with 0ms lag
      this._suppressNextClick = true;
      clearTimeout(this._suppressTimer);
      this._suppressTimer = setTimeout(() => {
        this._suppressNextClick = false;
      }, 360);

      if (d.active) {
        const yOffset = d.isTouch ? -8 : 0;
        const dropSq = this._squareFromClientPoint(e.clientX, e.clientY + yOffset);
        if (dropSq && dropSq !== d.fromSq && this.legalTargets.has(dropSq)) {
          this.onDropMove(d.fromSq, dropSq);
        }
      } else {
        // Simple tap / click -> immediately select or move!
        this.onSquareClick?.(d.fromSq);
      }
    };

    this.boardEl.addEventListener('pointerup', (e) => finishDrag(e, false));
    this.boardEl.addEventListener('pointercancel', (e) => finishDrag(e, true));
  }

  _squareFromClientPoint(clientX, clientY) {
    const rect = this.boardEl.getBoundingClientRect();
    if (
      clientX < rect.left ||
      clientX > rect.right ||
      clientY < rect.top ||
      clientY > rect.bottom
    ) {
      return null;
    }
    const col = Math.floor(((clientX - rect.left) / rect.width) * 8);
    const row = Math.floor(((clientY - rect.top) / rect.height) * 8);
    return this.getSquareAtVisual(row, col);
  }

  /**
   * Smoothly animates a piece gliding from `fromSq` to `toSq` + landing bounce.
   */
  animateMove(fromSq, toSq, pieceType, pieceColor) {
    if (!fromSq || !toSq || fromSq === toSq) return;
    const fromEntry = this.squareButtons.get(fromSq);
    const toEntry = this.squareButtons.get(toSq);
    if (!fromEntry || !toEntry) return;

    const fromRect = fromEntry.btn.getBoundingClientRect();
    const toRect = toEntry.btn.getBoundingClientRect();
    if (fromRect.width <= 0 || toRect.width <= 0) return;

    const skinId = this.skins[pieceColor]?.[pieceType] || 'classic';
    const svg = createPieceSvg(pieceType, pieceColor, skinId);

    const ghost = document.createElement('div');
    ghost.className = 'piece-glide-ghost';
    ghost.style.left = `${fromRect.left + fromRect.width * 0.1}px`;
    ghost.style.top = `${fromRect.top + fromRect.height * 0.1}px`;
    ghost.style.width = `${fromRect.width * 0.8}px`;
    ghost.style.height = `${fromRect.height * 0.8}px`;
    ghost.style.transform = 'translate(0px, 0px) scale(1.06)';
    ghost.innerHTML = svg;

    // Temporarily hide destination piece while ghost glides in
    const prevOpacity = toEntry.pieceHost.style.opacity;
    toEntry.pieceHost.style.opacity = '0';
    document.body.appendChild(ghost);

    const dx = toRect.left - fromRect.left;
    const dy = toRect.top - fromRect.top;

    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        ghost.style.transform = `translate(${dx}px, ${dy}px) scale(1)`;
      });
    });

    setTimeout(() => {
      if (ghost.parentNode) ghost.parentNode.removeChild(ghost);
      toEntry.pieceHost.style.opacity = prevOpacity;
      this.triggerLandingPop(toSq);
    }, 200);
  }

  triggerLandingPop(sq) {
    const entry = this.squareButtons.get(sq);
    if (!entry) return;
    entry.btn.classList.remove('piece-landed');
    void entry.btn.offsetWidth;
    entry.btn.classList.add('piece-landed');
    setTimeout(() => entry.btn.classList.remove('piece-landed'), 250);
  }

  getSquareAtVisual(row, col) {
    const ranks = this.perspective === 'w' ? RANKS : [...RANKS].reverse();
    const files = this.perspective === 'w' ? FILES : [...FILES].reverse();
    const r = Math.max(0, Math.min(7, row));
    const c = Math.max(0, Math.min(7, col));
    return `${files[c]}${ranks[r]}`;
  }

  moveGamepadCursor(dx, dy) {
    if (!this.gpCursor) {
      this.gpCursor = { row: 6, col: 4 };
    } else {
      this.gpCursor.col = (this.gpCursor.col + dx + 8) % 8;
      this.gpCursor.row = (this.gpCursor.row + dy + 8) % 8;
    }
    this._syncGamepadCursorClass();
    return this.getSquareAtVisual(this.gpCursor.row, this.gpCursor.col);
  }

  getGamepadCursorSquare() {
    if (!this.gpCursor) {
      this.gpCursor = { row: 6, col: 4 };
      this._syncGamepadCursorClass();
    }
    return this.getSquareAtVisual(this.gpCursor.row, this.gpCursor.col);
  }

  clearGamepadCursor() {
    this.gpCursor = null;
    this._syncGamepadCursorClass();
  }

  _syncGamepadCursorClass() {
    const activeSq = this.gpCursor
      ? this.getSquareAtVisual(this.gpCursor.row, this.gpCursor.col)
      : null;
    for (const [sq, { btn }] of this.squareButtons.entries()) {
      btn.classList.toggle('gp-cursor', sq === activeSq);
    }
  }

  setSkins(color, equippedMap) {
    if (color !== 'w' && color !== 'b') return;
    this.skins[color] = { ...DEFAULT_EQUIPPED_SKINS, ...(equippedMap || {}) };
  }

  setPerspective(color) {
    if (this.perspective === color) return;
    this.perspective = color;
    this._buildGrid();
  }

  _buildGrid() {
    this.boardEl.innerHTML = '';
    this.squareButtons.clear();

    const ranks = this.perspective === 'w' ? RANKS : [...RANKS].reverse();
    const files = this.perspective === 'w' ? FILES : [...FILES].reverse();

    ranks.forEach((rank, rIdx) => {
      files.forEach((file, fIdx) => {
        const sq = `${file}${rank}`;
        const isLight = (FILES.indexOf(file) + RANKS.indexOf(rank)) % 2 === 0;
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = `sq ${isLight ? 'sq-light' : 'sq-dark'}`;
        btn.dataset.square = sq;
        btn.setAttribute('aria-label', `Casa ${sq}`);

        if (fIdx === 0) {
          const rankLabel = document.createElement('span');
          rankLabel.className = 'sq-coord-rank';
          rankLabel.textContent = rank;
          btn.appendChild(rankLabel);
        }
        if (rIdx === 7) {
          const fileLabel = document.createElement('span');
          fileLabel.className = 'sq-coord-file';
          fileLabel.textContent = file;
          btn.appendChild(fileLabel);
        }

        const pieceHost = document.createElement('span');
        pieceHost.className = 'piece-host';
        pieceHost.style.display = 'contents';
        btn.appendChild(pieceHost);

        btn.addEventListener('click', () => {
          if (this._suppressNextClick) return;
          this.onSquareClick?.(sq);
        });

        this.boardEl.appendChild(btn);
        this.squareButtons.set(sq, { btn, pieceHost });
      });
    });
  }

  setSelection(square, legalMoves = []) {
    this.selectedSquare = square;
    this.legalTargets.clear();
    for (const m of legalMoves) {
      this.legalTargets.set(m.to, { isCapture: Boolean(m.captured) });
    }
  }

  clearSelection() {
    this.selectedSquare = null;
    this.legalTargets.clear();
  }

  renderFromFen(fen, lastMove = null) {
    try {
      const temp = new Chess(fen);
      this._renderBoardMatrix(temp.board(), lastMove, temp.inCheck(), temp.turn(), true);
    } catch {
      // Ignore invalid FEN in replay
    }
  }

  render(chessController) {
    this._renderBoardMatrix(
      chessController.getBoard(),
      chessController.lastMove,
      chessController.inCheck(),
      chessController.getTurn(),
      false
    );
  }

  _renderBoardMatrix(board, lastMove, inCheck, turn, readOnly) {
    const pieceMap = new Map();
    for (let r = 0; r < 8; r++) {
      for (let f = 0; f < 8; f++) {
        const cell = board[r][f];
        if (cell) {
          pieceMap.set(cell.square, cell);
        }
      }
    }

    const gpSq = this.gpCursor
      ? this.getSquareAtVisual(this.gpCursor.row, this.gpCursor.col)
      : null;

    for (const [sq, { btn, pieceHost }] of this.squareButtons.entries()) {
      const piece = pieceMap.get(sq);

      btn.classList.toggle('selected', !readOnly && this.selectedSquare === sq);
      btn.classList.toggle('gp-cursor', sq === gpSq);
      btn.classList.toggle(
        'last-move',
        Boolean(lastMove && (lastMove.from === sq || lastMove.to === sq))
      );

      const targetInfo = readOnly ? null : this.legalTargets.get(sq);
      btn.classList.toggle('legal-move', Boolean(targetInfo && !targetInfo.isCapture));
      btn.classList.toggle('legal-capture', Boolean(targetInfo && targetInfo.isCapture));

      const isCheckedKing = Boolean(inCheck && piece && piece.type === 'k' && piece.color === turn);
      btn.classList.toggle('in-check', isCheckedKing);

      const skinId = piece ? (this.skins[piece.color]?.[piece.type] || 'classic') : '';
      const pieceKey = piece ? `${piece.color}${piece.type}_${skinId}` : '';
      if (btn.dataset.piece !== pieceKey) {
        btn.dataset.piece = pieceKey;
        pieceHost.innerHTML = piece ? createPieceSvg(piece.type, piece.color, skinId) : '';
      }
    }
  }
}
