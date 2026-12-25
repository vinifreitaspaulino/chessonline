/**
 * Minimalist 2D Chess Board View (HTML Grid + per-piece skinned SVG pieces).
 * Supports live play and Chess.com-style read-only FEN replay viewing.
 */

import { Chess } from 'chess.js';
import { createPieceSvg, DEFAULT_EQUIPPED_SKINS } from '../core/skins.js';

const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];
const RANKS = ['8', '7', '6', '5', '4', '3', '2', '1'];

export class BoardView {
  constructor(boardEl, { onSquareClick } = {}) {
    this.boardEl = boardEl;
    this.onSquareClick = onSquareClick;
    this.perspective = 'w';
    this.selectedSquare = null;
    this.legalTargets = new Map(); // sq -> { isCapture: boolean }
    this.squareButtons = new Map();
    this.skins = {
      w: { ...DEFAULT_EQUIPPED_SKINS },
      b: { ...DEFAULT_EQUIPPED_SKINS },
    };

    this._buildGrid();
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

    for (const [sq, { btn, pieceHost }] of this.squareButtons.entries()) {
      const piece = pieceMap.get(sq);

      btn.classList.toggle('selected', !readOnly && this.selectedSquare === sq);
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
