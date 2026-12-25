/**
 * Chess rules controller backed by chess.js.
 * Validates moves, intercepts captures for 3D duels, and resolves post-duel FEN safely.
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

  /**
   * Inspects a proposed move without mutating state.
   * Returns { valid, isCapture, move }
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
   * Applies a non-capture move immediately.
   */
  applySimpleMove(from, to, promotion = 'q') {
    const check = this.inspectMove(from, to, promotion);
    if (!check.valid || check.isCapture) {
      return { ok: false, reason: check.isCapture ? 'IS_CAPTURE' : 'INVALID_MOVE' };
    }
    const executed = this.chess.move({ from, to, promotion });
    if (!executed) return { ok: false, reason: 'INVALID_MOVE' };

    this.lastMove = { from: executed.from, to: executed.to };
    this.movesCount += 1;
    return {
      ok: true,
      fen: this.chess.fen(),
      lastMove: this.lastMove,
      gameOver: this.getGameOverState(),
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
   * Resolves the pending capture based on the duel winner.
   * - Attacker wins: executes original capture move.
   * - Defender wins: removes attacking piece and passes the turn.
   */
  resolveDuelOutcome(winnerColor, explicitPending = null) {
    const pending = explicitPending || this.pendingCapture;
    if (!pending) {
      return { ok: false, reason: 'NO_PENDING_CAPTURE' };
    }
    this.pendingCapture = null;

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
      return {
        ok: true,
        outcome: 'attacker_won',
        fen: this.chess.fen(),
        lastMove: this.lastMove,
        gameOver: this.getGameOverState(),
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

    // Remove attacking piece and construct valid next-turn FEN
    this.chess.remove(pending.from);
    const parts = this.chess.fen().split(' ');
    const placement = parts[0];
    const nextTurn = pending.attackerColor === 'w' ? 'b' : 'w';

    // Update castling rights if a corner rook was removed
    let castling = parts[2];
    const removedRight = ROOK_CASTLING_MAP[pending.from];
    if (removedRight && castling.includes(removedRight)) {
      castling = castling.replace(removedRight, '') || '-';
    }

    const enPassant = '-';
    const halfmove = '0';
    const fullmove = pending.attackerColor === 'b' ? String(Number(parts[5]) + 1) : parts[5];
    const nextFen = `${placement} ${nextTurn} ${castling} ${enPassant} ${halfmove} ${fullmove}`;

    try {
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
    } catch {
      // Edge case: removing a pinned attacker exposed attacker's King to check on defender's turn
      this.movesCount += 1;
      return {
        ok: true,
        outcome: 'defender_won',
        fen: nextFen,
        lastMove: { from: pending.from, to: pending.from },
        gameOver: {
          over: true,
          winner: winnerColor,
          reason: 'king_exposed',
        },
      };
    }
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
