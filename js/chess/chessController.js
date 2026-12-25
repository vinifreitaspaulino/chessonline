/**
 * Chess rules controller backed by chess.js.
 * Validates moves, intercepts captures for 3D duels, prevents illegal exposed-king states,
 * and implements "Xeque-Mate Possível" (King survival duel before checkmate ends the match).
 */

import { Chess } from 'chess.js';

const ROOK_CASTLING_MAP = {
  a1: 'Q',
  h1: 'K',
  a8: 'q',
  h8: 'k',
};

export class ChessController {
  constructor() {
    this.chess = new Chess();
    this.lastMove = null;
    this.pendingCapture = null;
    this.movesCount = 0;
  }

  reset() {
    this.chess = new Chess();
    this.lastMove = null;
    this.pendingCapture = null;
    this.movesCount = 0;
  }

  getFen() {
    return this.chess.fen();
  }

  loadFen(fen, lastMove = null) {
    this.chess.load(fen);
    this.lastMove = lastMove;
    this.pendingCapture = null;
  }

  getTurn() {
    return this.chess.turn(); // 'w' | 'b'
  }

  getBoard() {
    return this.chess.board();
  }

  getPiece(square) {
    return this.chess.get(square);
  }

  inCheck() {
    return this.chess.inCheck();
  }

  getLegalMovesFrom(square) {
    return this.chess.moves({ square, verbose: true });
  }

  findKingSquare(color) {
    const board = this.chess.board();
    for (let r = 0; r < 8; r++) {
      for (let f = 0; f < 8; f++) {
        const cell = board[r][f];
        if (cell && cell.type === 'k' && cell.color === color) {
          return cell.square;
        }
      }
    }
    return null;
  }

  /**
   * Checks if `kingColor`'s king is currently attacked by the opponent,
   * and returns the first enemy piece square giving check (or null if safe).
   */
  findThreatToKing(kingColor) {
    const oppColor = kingColor === 'w' ? 'b' : 'w';
    const placement = this.chess.fen().split(' ')[0];
    const probeFen = `${placement} ${kingColor} - - 0 1`;

    let probe;
    try {
      probe = new Chess(probeFen);
    } catch {
      return null;
    }

    if (!probe.inCheck()) return null;

    // Identify an enemy piece whose removal clears the check
    const board = probe.board();
    let fallbackSq = null;
    let fallbackType = 'q';

    for (let r = 0; r < 8; r++) {
      for (let f = 0; f < 8; f++) {
        const cell = board[r][f];
        if (!cell || cell.color !== oppColor || cell.type === 'k') continue;
        if (!fallbackSq) {
          fallbackSq = cell.square;
          fallbackType = cell.type;
        }
        const testProbe = new Chess(probeFen);
        testProbe.remove(cell.square);
        if (!testProbe.inCheck()) {
          return { square: cell.square, piece: cell.type };
        }
      }
    }

    // Double check: pick the highest-value checking piece (fallback)
    return fallbackSq ? { square: fallbackSq, piece: fallbackType } : null;
  }

  /**
   * Inspects a proposed move without mutating state.
   */
  inspectMove(from, to, promotion = 'q') {
    const legal = this.chess.moves({ square: from, verbose: true });
    const match = legal.find((m) => m.to === to && (!m.promotion || m.promotion === promotion));
    if (!match) {
      return { valid: false, isCapture: false, move: null };
    }
    return {
      valid: true,
      isCapture: Boolean(match.captured),
      move: match,
    };
  }

  /**
   * Applies a move immediately (non-capture in Party mode; any legal move in Classic mode).
   * In Party mode, checkmate returns `possibleCheckmate` so the King gets a survival duel.
   */
  applySimpleMove(from, to, promotion = 'q', { allowCapture = false, skipCheckmateDuel = false } = {}) {
    const check = this.inspectMove(from, to, promotion);
    if (!check.valid || (check.isCapture && !allowCapture)) {
      return { ok: false, reason: check.isCapture ? 'IS_CAPTURE' : 'INVALID_MOVE' };
    }
    const executed = this.chess.move({ from, to, promotion });
    if (!executed) return { ok: false, reason: 'INVALID_MOVE' };

    this.lastMove = { from: executed.from, to: executed.to };
    this.movesCount += 1;

    const possibleCheckmate = skipCheckmateDuel
      ? null
      : this._buildPossibleCheckmateIfMated(executed.to, executed.color, executed.piece);
    return {
      ok: true,
      fen: this.chess.fen(),
      lastMove: this.lastMove,
      possibleCheckmate,
      gameOver: possibleCheckmate ? { over: false } : this.getGameOverState(),
    };
  }

  _buildPossibleCheckmateIfMated(matingSquare, matingColor, matingPiece) {
    if (!this.chess.isCheckmate()) return null;
    const defenderColor = matingColor === 'w' ? 'b' : 'w';
    const kingSq = this.findKingSquare(defenderColor);
    const pieceAtSq = this.chess.get(matingSquare);
    return {
      kind: 'checkmate_duel',
      from: matingSquare,
      to: kingSq || matingSquare,
      attackerColor: matingColor,
      attackerPiece: pieceAtSq?.type || matingPiece || 'q',
      defenderPiece: 'k',
    };
  }

  /**
   * Marks a capture as pending until the 3D duel finishes.
   */
  setPendingCapture(from, to, promotion = 'q') {
    const check = this.inspectMove(from, to, promotion);
    if (!check.valid || !check.isCapture) return null;

    const m = check.move;
    this.pendingCapture = {
      kind: 'capture',
      from: m.from,
      to: m.to,
      promotion: m.promotion ? promotion : undefined,
      attackerColor: m.color,
      attackerPiece: m.piece,
      defenderPiece: m.captured,
    };
    return { ...this.pendingCapture };
  }

  /**
   * Resolves a capture duel, a checkmate_duel, or a king_survival duel.
   */
  resolveDuelOutcome(winnerColor, explicitPending = null) {
    const pending = explicitPending || this.pendingCapture;
    if (!pending) {
      return { ok: false, reason: 'NO_PENDING_CAPTURE' };
    }
    this.pendingCapture = null;

    const kind = pending.kind || 'capture';

    // ---- Special King Duels: "Xeque-Mate Possível" or "Rei Exposto" ----
    if (kind === 'checkmate_duel' || kind === 'king_survival') {
      if (winnerColor === pending.attackerColor) {
        // Attacker defeated the King -> match ends!
        return {
          ok: true,
          outcome: 'attacker_won',
          fen: this.chess.fen(),
          lastMove: this.lastMove,
          gameOver: {
            over: true,
            winner: pending.attackerColor,
            reason: kind === 'checkmate_duel' ? 'checkmate' : 'king_eliminated',
          },
        };
      }

      // The King WON the survival duel -> eliminate the threatening/mating piece!
      const removed = this.chess.remove(pending.from);
      if (removed) {
        const parts = this.chess.fen().split(' ');
        const kingColor = pending.attackerColor === 'w' ? 'b' : 'w';
        let castling = parts[2];
        const removedRight = ROOK_CASTLING_MAP[pending.from];
        if (removedRight && castling.includes(removedRight)) {
          castling = castling.replace(removedRight, '') || '-';
        }
        // Keep turn on the surviving King's side so board is 100% legal
        const nextFen = `${parts[0]} ${kingColor} ${castling} - 0 ${parts[5]}`;
        try {
          this.chess.load(nextFen);
        } catch {
          // Fallback: keep current chess state
        }
      }

      this.lastMove = { from: pending.from, to: pending.from };
      return {
        ok: true,
        outcome: 'king_survived',
        fen: this.chess.fen(),
        lastMove: this.lastMove,
        gameOver: this.getGameOverState(),
      };
    }

    // ---- Standard Capture Duel ----
    if (winnerColor === pending.attackerColor) {
      // Attacker wins -> execute the capture
      const executed = this.chess.move({
        from: pending.from,
        to: pending.to,
        promotion: pending.promotion || 'q',
      });
      if (!executed) {
        return { ok: false, reason: 'CAPTURE_EXEC_FAILED', fen: this.chess.fen() };
      }
      this.lastMove = { from: executed.from, to: executed.to };
      this.movesCount += 1;

      const possibleCheckmate = this._buildPossibleCheckmateIfMated(
        executed.to,
        executed.color,
        executed.piece
      );
      return {
        ok: true,
        outcome: 'attacker_won',
        fen: this.chess.fen(),
        lastMove: this.lastMove,
        possibleCheckmate,
        gameOver: possibleCheckmate ? { over: false } : this.getGameOverState(),
      };
    }

    // Defender wins -> eliminate the attacking piece
    if (pending.attackerPiece === 'k') {
      // King attempted capture and lost the duel -> immediate defeat
      this.chess.remove(pending.from);
      this.movesCount += 1;
      return {
        ok: true,
        outcome: 'defender_won',
        fen: this.chess.fen(),
        lastMove: { from: pending.from, to: pending.from },
        gameOver: {
          over: true,
          winner: winnerColor,
          reason: 'king_eliminated',
        },
      };
    }

    // Remove attacking piece
    this.chess.remove(pending.from);
    const parts = this.chess.fen().split(' ');
    const placement = parts[0];
    const nextTurn = pending.attackerColor === 'w' ? 'b' : 'w';

    let castling = parts[2];
    const removedRight = ROOK_CASTLING_MAP[pending.from];
    if (removedRight && castling.includes(removedRight)) {
      castling = castling.replace(removedRight, '') || '-';
    }

    // CRITICAL FIX: Check if removing the attacking piece exposed the attacker's own King to check!
    const threat = this.findThreatToKing(pending.attackerColor);
    if (threat) {
      // Keep valid FEN with turn = attackerColor (in check) and trigger King survival duel!
      const safeFen = `${placement} ${pending.attackerColor} ${castling} - 0 ${parts[5]}`;
      try {
        this.chess.load(safeFen);
      } catch {
        // ignore
      }
      this.lastMove = { from: pending.from, to: pending.from };
      this.movesCount += 1;

      const kingSq = this.findKingSquare(pending.attackerColor);
      return {
        ok: true,
        outcome: 'defender_won_king_exposed',
        fen: this.chess.fen(),
        lastMove: this.lastMove,
        followUpDuel: {
          kind: 'king_survival',
          from: threat.square,
          to: kingSq || threat.square,
          attackerColor: nextTurn,
          attackerPiece: threat.piece,
          defenderPiece: 'k',
        },
        gameOver: { over: false },
      };
    }

    const fullmove = pending.attackerColor === 'b' ? String(Number(parts[5]) + 1) : parts[5];
    const nextFen = `${placement} ${nextTurn} ${castling} - 0 ${fullmove}`;

    this.chess.load(nextFen);
    this.lastMove = { from: pending.from, to: pending.from };
    this.movesCount += 1;
    return {
      ok: true,
      outcome: 'defender_won',
      fen: this.chess.fen(),
      lastMove: this.lastMove,
      gameOver: this.getGameOverState(),
    };
  }

  getGameOverState() {
    if (this.chess.isCheckmate()) {
      const winner = this.chess.turn() === 'w' ? 'b' : 'w';
      return { over: true, winner, reason: 'checkmate' };
    }
    if (this.chess.isStalemate()) {
      return { over: true, winner: 'draw', reason: 'stalemate' };
    }
    if (this.chess.isInsufficientMaterial()) {
      return { over: true, winner: 'draw', reason: 'insufficient_material' };
    }
    if (this.chess.isThreefoldRepetition()) {
      return { over: true, winner: 'draw', reason: 'repetition' };
    }
    if (this.chess.isDraw()) {
      return { over: true, winner: 'draw', reason: 'draw' };
    }
    return { over: false, winner: null, reason: null };
  }
}
