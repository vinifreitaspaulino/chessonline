/**
 * Fast, zero-dependency Post-Game Chess Analyzer backed by chess.js.
 * Evaluates every ply in centipawns (material + piece-square tables + tactical checks/mates),
 * computes Chess.com-style Accuracy % for White and Black, classifies moves
 * (Melhor, Bom, Imprecisão, Erro, Capivara), and generates data for the Advantage Graph & Eval Bar.
 */

import { Chess } from 'chess.js';

const PIECE_CP = { p: 100, n: 320, b: 330, r: 500, q: 900, k: 0 };

// Classic simplified Piece-Square Tables (from White's perspective: rank 8 = row 0 .. rank 1 = row 7)
const PST = {
  p: [
    [0, 0, 0, 0, 0, 0, 0, 0],
    [50, 50, 50, 50, 50, 50, 50, 50],
    [10, 10, 20, 30, 30, 20, 10, 10],
    [5, 5, 10, 26, 26, 10, 5, 5],
    [0, 0, 0, 22, 22, 0, 0, 0],
    [5, -5, -10, 0, 0, -10, -5, 5],
    [5, 10, 10, -20, -20, 10, 10, 5],
    [0, 0, 0, 0, 0, 0, 0, 0],
  ],
  n: [
    [-40, -30, -20, -20, -20, -20, -30, -40],
    [-30, -10, 0, 5, 5, 0, -10, -30],
    [-20, 5, 12, 16, 16, 12, 5, -20],
    [-20, 5, 16, 22, 22, 16, 5, -20],
    [-20, 5, 16, 22, 22, 16, 5, -20],
    [-20, 5, 12, 16, 16, 12, 5, -20],
    [-30, -10, 0, 5, 5, 0, -10, -30],
    [-40, -30, -20, -20, -20, -20, -30, -40],
  ],
  b: [
    [-20, -10, -10, -10, -10, -10, -10, -20],
    [-10, 5, 0, 0, 0, 0, 5, -10],
    [-10, 10, 10, 10, 10, 10, 10, -10],
    [-10, 0, 12, 14, 14, 12, 0, -10],
    [-10, 5, 8, 14, 14, 8, 5, -10],
    [-10, 0, 10, 10, 10, 10, 0, -10],
    [-10, 5, 0, 0, 0, 0, 5, -10],
    [-20, -10, -10, -10, -10, -10, -10, -20],
  ],
  r: [
    [0, 0, 5, 10, 10, 5, 0, 0],
    [5, 12, 12, 12, 12, 12, 12, 5],
    [-5, 0, 0, 0, 0, 0, 0, -5],
    [-5, 0, 0, 0, 0, 0, 0, -5],
    [-5, 0, 0, 0, 0, 0, 0, -5],
    [-5, 0, 0, 0, 0, 0, 0, -5],
    [-5, 0, 0, 0, 0, 0, 0, -5],
    [0, 0, 5, 10, 10, 5, 0, 0],
  ],
  q: [
    [-20, -10, -10, -5, -5, -10, -10, -20],
    [-10, 0, 5, 0, 0, 0, 0, -10],
    [-10, 5, 5, 5, 5, 5, 0, -10],
    [0, 0, 5, 5, 5, 5, 0, -5],
    [-5, 0, 5, 5, 5, 5, 0, -5],
    [-10, 0, 5, 5, 5, 5, 0, -10],
    [-10, 0, 0, 0, 0, 0, 0, -10],
    [-20, -10, -10, -5, -5, -10, -10, -20],
  ],
  k: [
    [-30, -40, -40, -50, -50, -40, -40, -30],
    [-30, -40, -40, -50, -50, -40, -40, -30],
    [-20, -30, -30, -40, -40, -30, -30, -20],
    [-10, -20, -20, -20, -20, -20, -20, -10],
    [0, -10, -10, -10, -10, -10, -10, 0],
    [10, 10, 0, 0, 0, 0, 10, 10],
    [20, 20, 0, 0, 0, 0, 20, 20],
    [20, 30, 10, 0, 0, 10, 30, 20],
  ],
};

/**
 * Evaluates a Chess instance statically in centipawns from White's perspective.
 */
export function evaluateChessInstance(c) {
  if (c.isCheckmate()) {
    return c.turn() === 'w' ? -10000 : 10000;
  }
  if (c.isStalemate() || c.isInsufficientMaterial()) {
    return 0;
  }

  let score = 0;
  let wBishops = 0;
  let bBishops = 0;
  const board = c.board();

  for (let r = 0; r < 8; r++) {
    for (let f = 0; f < 8; f++) {
      const cell = board[r][f];
      if (!cell) continue;
      const base = PIECE_CP[cell.type] || 0;
      const table = PST[cell.type];
      const pstRow = cell.color === 'w' ? r : 7 - r;
      const posBonus = table ? table[pstRow][f] : 0;

      if (cell.color === 'w') {
        score += base + posBonus;
        if (cell.type === 'b') wBishops += 1;
      } else {
        score -= base + posBonus;
        if (cell.type === 'b') bBishops += 1;
      }
    }
  }

  if (wBishops >= 2) score += 30;
  if (bBishops >= 2) score -= 30;
  if (c.inCheck()) {
    score += c.turn() === 'w' ? -35 : 35;
  }
  return score;
}

export function formatEvalScore(cp) {
  if (Math.abs(cp) >= 9000) {
    return cp > 0 ? '+M' : '-M';
  }
  const pawns = cp / 100;
  if (Math.abs(pawns) < 0.05) return '0.0';
  return `${pawns > 0 ? '+' : ''}${pawns.toFixed(1)}`;
}

export function cpToWhitePct(cp) {
  if (cp >= 9000) return 98;
  if (cp <= -9000) return 2;
  const pct = 100 / (1 + Math.exp(-0.0042 * cp));
  return Math.max(4, Math.min(96, pct));
}

function classifyMove(cpLoss, isDuel = false) {
  if (isDuel) {
    return { id: 'duel', symbol: '⚔', label: 'Duelo', cls: 'cls-duel' };
  }
  if (cpLoss <= 18) return { id: 'best', symbol: '★', label: 'Melhor', cls: 'cls-best' };
  if (cpLoss <= 55) return { id: 'good', symbol: '✓', label: 'Bom', cls: 'cls-good' };
  if (cpLoss <= 125) return { id: 'inaccuracy', symbol: '?!', label: 'Imprecisão', cls: 'cls-inacc' };
  if (cpLoss <= 250) return { id: 'mistake', symbol: '?', label: 'Erro', cls: 'cls-mistake' };
  return { id: 'blunder', symbol: '??', label: 'Capivara', cls: 'cls-blunder' };
}

function moveAccuracyFromLoss(cpLoss) {
  const loss = Math.max(0, Math.min(1000, cpLoss));
  const acc = 103.1668 * Math.exp(-0.0041 * loss) - 3.1668;
  return Math.max(0, Math.min(100, acc));
}

/**
 * Analyzes an entire moveLog array (`[{ ply, notation, fen, lastMove, duel }]`).
 * Returns per-ply evaluations, move classifications, and White/Black accuracy & counts.
 */
export function analyzeMatchMoves(moveLog = []) {
  const plies = [];
  const counts = {
    w: { best: 0, good: 0, inaccuracy: 0, mistake: 0, blunder: 0, duel: 0 },
    b: { best: 0, good: 0, inaccuracy: 0, mistake: 0, blunder: 0, duel: 0 },
  };
  const accList = { w: [], b: [] };

  let prevTurn = 'w';
  let prevBestEval = 0;

  for (let i = 0; i < moveLog.length; i++) {
    const entry = moveLog[i];
    let evalCp = 0;
    let curTurn = 'w';

    try {
      const c = new Chess(entry.fen);
      evalCp = evaluateChessInstance(c);
      curTurn = c.turn();

      // Compute best 1-ply reply from this position to judge the NEXT move accurately
      let nextBest = evalCp;
      if (i < moveLog.length - 1) {
        const legal = c.moves();
        if (legal.length > 0) {
          nextBest = curTurn === 'w' ? -Infinity : Infinity;
          // Evaluate up to 42 legal moves (fast ~1ms)
          const limit = Math.min(legal.length, 42);
          for (let m = 0; m < limit; m++) {
            c.move(legal[m]);
            const v = evaluateChessInstance(c);
            c.undo();
            if (curTurn === 'w' ? v > nextBest : v < nextBest) {
              nextBest = v;
            }
          }
        }
      }

      if (i === 0) {
        plies.push({
          index: 0,
          ply: 0,
          notation: entry.notation || 'Início',
          fen: entry.fen,
          lastMove: entry.lastMove || null,
          duel: false,
          mover: null,
          evalCp,
          evalText: formatEvalScore(evalCp),
          whitePct: cpToWhitePct(evalCp),
          cpLoss: 0,
          classification: null,
        });
      } else {
        const mover = prevTurn;
        const rawLoss = mover === 'w' ? prevBestEval - evalCp : evalCp - prevBestEval;
        const cpLoss = Math.max(0, Math.min(1200, Math.round(rawLoss)));
        const cls = classifyMove(cpLoss, Boolean(entry.duel));

        counts[mover][cls.id] = (counts[mover][cls.id] || 0) + 1;
        if (!entry.duel) {
          accList[mover].push(moveAccuracyFromLoss(cpLoss));
        }

        plies.push({
          index: i,
          ply: entry.ply || i,
          notation: entry.notation || `Lance ${i}`,
          fen: entry.fen,
          lastMove: entry.lastMove || null,
          duel: Boolean(entry.duel),
          mover,
          evalCp,
          evalText: formatEvalScore(evalCp),
          whitePct: cpToWhitePct(evalCp),
          cpLoss,
          classification: cls,
        });
      }

      prevTurn = curTurn;
      prevBestEval = nextBest;
    } catch {
      plies.push({
        index: i,
        ply: entry.ply || i,
        notation: entry.notation || `Lance ${i}`,
        fen: entry.fen,
        lastMove: entry.lastMove || null,
        duel: Boolean(entry.duel),
        mover: null,
        evalCp: 0,
        evalText: '0.0',
        whitePct: 50,
        cpLoss: 0,
        classification: null,
      });
    }
  }

  const avg = (arr) =>
    arr.length > 0 ? Math.round((arr.reduce((a, b) => a + b, 0) / arr.length) * 10) / 10 : 100;

  return {
    plies,
    accuracy: {
      w: avg(accList.w),
      b: avg(accList.b),
    },
    counts,
  };
}
