/**
 * Minimalist 2D Chess Board View (HTML Grid + crisp monochrome SVG pieces).
 */

const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];
const RANKS = ['8', '7', '6', '5', '4', '3', '2', '1'];

/**
 * Clean architectural SVG paths for chess pieces (45x45 viewBox)
 */
const PIECE_SVGS = {
  p: '<path d="M22.5 9c-2.2 0-4 1.8-4 4 0 1.4.7 2.7 1.8 3.4-2.1 1.1-3.5 3.2-3.5 5.6 0 1.8.8 3.4 2.1 4.5-3.1 1.4-5.4 4.5-5.4 8.5h18c0-4-2.3-7.1-5.4-8.5 1.3-1.1 2.1-2.7 2.1-4.5 0-2.4-1.4-4.5-3.5-5.6 1.1-.7 1.8-2 1.8-3.4 0-2.2-1.8-4-4-4z"/>',
  r: '<path d="M11 36h23v-4H11v4zm3-4h17v-3H14v3zm1-3h15V17H15v12zm-3-12h21v-4h-4v2h-3v-2h-4v2h-3v-2h-4v4z"/>',
  n: '<path d="M13 36h20v-4H13v4zm2-4c0-5 2-8 5-10-1.5.5-3.5 1.5-5 1.5-1.5 0-2.5-1-2.5-2.5 0-1.2.8-2.2 2-3.2L19 14l-1-4 4.5 2c1.5-.6 3.5-1 5.5-1 4.5 0 7.5 3.5 7.5 9.5 0 4.5-1.8 8.5-3.5 11.5H15z"/>',
  b: '<path d="M12 36h21v-3H12v3zm3-3h15c0-3.5-2-6.5-5-8 2-1.5 3.5-4 3.5-7 0-4.2-2.7-7.8-6-9.5-3.3 1.7-6 5.3-6 9.5 0 3 1.5 5.5 3.5 7-3 1.5-5 4.5-5 8zm7.5-27.5a2 2 0 1 0 0 4 2 2 0 0 0 0-4z"/>',
  q: '<path d="M11 36h23v-3.5H11V36zm2-3.5h19l2.5-16.5-6.5 6.5-5.5-11-5.5 11-6.5-6.5L13 32.5z"/><circle cx="9.5" cy="13.5" r="2"/><circle cx="22.5" cy="9" r="2"/><circle cx="35.5" cy="13.5" r="2"/>',
  k: '<path d="M21 7h3v3h3v3h-3v3h-3v-3h-3v-3h3V7zm-9 29h21v-3.5H12V36zm1.5-3.5h18c1.5-3 3-6.5 3-10 0-3.5-2.2-6-5.2-6-2.3 0-4.3 1.3-5.3 3.2h-3c-1-1.9-3-3.2-5.3-3.2-3 0-5.2 2.5-5.2 6 0 3.5 1.5 7 3 10z"/>',
};

function createPieceSvg(type, color) {
  const fill = color === 'w' ? '#ffffff' : '#14171d';
  const stroke = color === 'w' ? '#14171d' : '#ffffff';
  const strokeWidth = color === 'w' ? '2.1' : '1.4';
  const markup = PIECE_SVGS[type] || '';
  return `<svg class="piece-svg" viewBox="0 0 45 45" fill="${fill}" stroke="${stroke}" stroke-width="${strokeWidth}" stroke-linejoin="round" aria-hidden="true">${markup}</svg>`;
}

export class BoardView {
  constructor(boardEl, { onSquareClick }) {
    this.boardEl = boardEl;
    this.onSquareClick = onSquareClick;
    this.perspective = 'w';
    this.selectedSquare = null;
    this.legalTargets = new Map(); // sq -> { isCapture: boolean }
    this.squareButtons = new Map();

    this._buildGrid();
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

  render(chessController) {
    const board = chessController.getBoard();
    const lastMove = chessController.lastMove;
    const inCheck = chessController.inCheck();
    const turn = chessController.getTurn();

    // Map board pieces by square name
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

      // Update classes
      btn.classList.toggle('selected', this.selectedSquare === sq);
      btn.classList.toggle(
        'last-move',
        Boolean(lastMove && (lastMove.from === sq || lastMove.to === sq))
      );

      const targetInfo = this.legalTargets.get(sq);
      btn.classList.toggle('legal-move', Boolean(targetInfo && !targetInfo.isCapture));
      btn.classList.toggle('legal-capture', Boolean(targetInfo && targetInfo.isCapture));

      const isCheckedKing = Boolean(inCheck && piece && piece.type === 'k' && piece.color === turn);
      btn.classList.toggle('in-check', isCheckedKing);

      // Update piece SVG only if changed
      const pieceKey = piece ? `${piece.color}${piece.type}` : '';
      if (btn.dataset.piece !== pieceKey) {
        btn.dataset.piece = pieceKey;
        pieceHost.innerHTML = piece ? createPieceSvg(piece.type, piece.color) : '';
      }
    }
  }
}
