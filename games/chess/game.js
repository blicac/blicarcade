(function () {
  'use strict';

  const STATE_KEY = 'simpleChess_state';
  const STATS_KEY = 'simpleChess_stats';

  const MODE_LABELS = {
    'pass': 'Pass & Play',
    'ai-easy': 'vs Easy',
    'ai-medium': 'vs Medium',
    'ai-hard': 'vs Hard'
  };

  const PIECE_VALUES = {
    p: 100,
    n: 320,
    b: 330,
    r: 500,
    q: 900,
    k: 20000
  };

  // Lightweight piece-square tables (White's perspective, index 0 = a8 .. 63 = h1)
  const PST_PAWN = [
     0,  0,  0,  0,  0,  0,  0,  0,
    50, 50, 50, 50, 50, 50, 50, 50,
    10, 10, 20, 30, 30, 20, 10, 10,
     5,  5, 10, 26, 26, 10,  5,  5,
     0,  0,  0, 22, 22,  0,  0,  0,
     5, -5,-10,  0,  0,-10, -5,  5,
     5, 10, 10,-20,-20, 10, 10,  5,
     0,  0,  0,  0,  0,  0,  0,  0
  ];

  const PST_KNIGHT = [
    -50,-40,-30,-30,-30,-30,-40,-50,
    -40,-20,  0,  0,  0,  0,-20,-40,
    -30,  0, 10, 15, 15, 10,  0,-30,
    -30,  5, 15, 20, 20, 15,  5,-30,
    -30,  0, 15, 20, 20, 15,  0,-30,
    -30,  5, 10, 15, 15, 10,  5,-30,
    -40,-20,  0,  5,  5,  0,-20,-40,
    -50,-40,-30,-30,-30,-30,-40,-50
  ];

  const PST_BISHOP = [
    -20,-10,-10,-10,-10,-10,-10,-20,
    -10,  0,  0,  0,  0,  0,  0,-10,
    -10,  0,  5, 10, 10,  5,  0,-10,
    -10,  5,  5, 10, 10,  5,  5,-10,
    -10,  0, 10, 10, 10, 10,  0,-10,
    -10, 10, 10, 10, 10, 10, 10,-10,
    -10,  5,  0,  0,  0,  0,  5,-10,
    -20,-10,-10,-10,-10,-10,-10,-20
  ];

  const PST_ROOK = [
     0,  0,  0,  0,  0,  0,  0,  0,
     5, 10, 10, 10, 10, 10, 10,  5,
    -5,  0,  0,  0,  0,  0,  0, -5,
    -5,  0,  0,  0,  0,  0,  0, -5,
    -5,  0,  0,  0,  0,  0,  0, -5,
    -5,  0,  0,  0,  0,  0,  0, -5,
    -5,  0,  0,  0,  0,  0,  0, -5,
     0,  0,  0,  5,  5,  0,  0,  0
  ];

  const PST_QUEEN = [
    -20,-10,-10, -5, -5,-10,-10,-20,
    -10,  0,  0,  0,  0,  0,  0,-10,
    -10,  0,  5,  5,  5,  5,  0,-10,
     -5,  0,  5,  5,  5,  5,  0, -5,
      0,  0,  5,  5,  5,  5,  0, -5,
    -10,  5,  5,  5,  5,  5,  0,-10,
    -10,  0,  5,  0,  0,  0,  0,-10,
    -20,-10,-10, -5, -5,-10,-10,-20
  ];

  const PST_KING = [
    -30,-40,-40,-50,-50,-40,-40,-30,
    -30,-40,-40,-50,-50,-40,-40,-30,
    -30,-40,-40,-50,-50,-40,-40,-30,
    -30,-40,-40,-50,-50,-40,-40,-30,
    -20,-30,-30,-40,-40,-30,-30,-20,
    -10,-20,-20,-20,-20,-20,-20,-10,
     20, 20,  0,  0,  0,  0, 20, 20,
     20, 30, 10,  0,  0, 10, 30, 20
  ];

  const PST = {
    p: PST_PAWN,
    n: PST_KNIGHT,
    b: PST_BISHOP,
    r: PST_ROOK,
    q: PST_QUEEN,
    k: PST_KING
  };

  // --- Coordinate & Board Helpers ---

  function rcToSq(r, c) {
    return r * 8 + c;
  }

  function sqToRC(sq) {
    return [sq >> 3, sq & 7];
  }

  function algebraicToSq(str) {
    const c = str.charCodeAt(0) - 97;
    const r = 8 - Number(str[1]);
    return rcToSq(r, c);
  }

  function enemyOf(color) {
    return color === 'w' ? 'b' : 'w';
  }

  function cloneBoard(board) {
    return board.map((p) => (p ? { color: p.color, type: p.type } : null));
  }

  function createInitialBoard() {
    const board = new Array(64).fill(null);
    const backRank = ['r', 'n', 'b', 'q', 'k', 'b', 'n', 'r'];
    for (let c = 0; c < 8; c++) {
      board[rcToSq(0, c)] = { color: 'b', type: backRank[c] };
      board[rcToSq(1, c)] = { color: 'b', type: 'p' };
      board[rcToSq(6, c)] = { color: 'w', type: 'p' };
      board[rcToSq(7, c)] = { color: 'w', type: backRank[c] };
    }
    return board;
  }

  function createInitialState(mode) {
    return {
      board: createInitialBoard(),
      turn: 'w',
      castling: { wK: true, wQ: true, bK: true, bQ: true },
      enPassant: null,
      lastMove: null,
      captured: { w: [], b: [] },
      history: [],
      mode: MODE_LABELS[mode] ? mode : 'ai-easy',
      status: 'playing',
      winner: null
    };
  }

  function createStateFromPieces(pieces, opts) {
    const board = new Array(64).fill(null);
    for (let i = 0; i < pieces.length; i++) {
      const item = pieces[i];
      const sq = typeof item.sq === 'string' ? algebraicToSq(item.sq) : item.sq;
      board[sq] = { color: item.color, type: item.type };
    }
    const o = opts || {};
    return {
      board,
      turn: o.turn || 'w',
      castling: o.castling ? { ...o.castling } : { wK: false, wQ: false, bK: false, bQ: false },
      enPassant: typeof o.enPassant === 'string'
        ? algebraicToSq(o.enPassant)
        : (typeof o.enPassant === 'number' ? o.enPassant : null),
      lastMove: null,
      captured: { w: [], b: [] },
      history: [],
      mode: o.mode || 'pass',
      status: 'playing',
      winner: null
    };
  }

  // --- Attack & Check Detection ---

  function findKing(board, color) {
    for (let i = 0; i < 64; i++) {
      const p = board[i];
      if (p && p.color === color && p.type === 'k') return i;
    }
    return -1;
  }

  function isSquareAttacked(board, sq, byColor) {
    const [r, c] = sqToRC(sq);

    // Pawn attacks
    const pawnRow = byColor === 'w' ? r + 1 : r - 1;
    if (pawnRow >= 0 && pawnRow < 8) {
      if (c > 0) {
        const p = board[rcToSq(pawnRow, c - 1)];
        if (p && p.color === byColor && p.type === 'p') return true;
      }
      if (c < 7) {
        const p = board[rcToSq(pawnRow, c + 1)];
        if (p && p.color === byColor && p.type === 'p') return true;
      }
    }

    // Knight attacks
    const knightOffsets = [
      [-2, -1], [-2, 1], [-1, -2], [-1, 2],
      [1, -2], [1, 2], [2, -1], [2, 1]
    ];
    for (let i = 0; i < knightOffsets.length; i++) {
      const nr = r + knightOffsets[i][0];
      const nc = c + knightOffsets[i][1];
      if (nr >= 0 && nr < 8 && nc >= 0 && nc < 8) {
        const p = board[rcToSq(nr, nc)];
        if (p && p.color === byColor && p.type === 'n') return true;
      }
    }

    // King attacks
    for (let dr = -1; dr <= 1; dr++) {
      for (let dc = -1; dc <= 1; dc++) {
        if (dr === 0 && dc === 0) continue;
        const nr = r + dr;
        const nc = c + dc;
        if (nr >= 0 && nr < 8 && nc >= 0 && nc < 8) {
          const p = board[rcToSq(nr, nc)];
          if (p && p.color === byColor && p.type === 'k') return true;
        }
      }
    }

    // Rook / Queen orthogonal rays
    const orthoDirs = [[-1, 0], [1, 0], [0, -1], [0, 1]];
    for (let i = 0; i < orthoDirs.length; i++) {
      let nr = r + orthoDirs[i][0];
      let nc = c + orthoDirs[i][1];
      while (nr >= 0 && nr < 8 && nc >= 0 && nc < 8) {
        const p = board[rcToSq(nr, nc)];
        if (p) {
          if (p.color === byColor && (p.type === 'r' || p.type === 'q')) return true;
          break;
        }
        nr += orthoDirs[i][0];
        nc += orthoDirs[i][1];
      }
    }

    // Bishop / Queen diagonal rays
    const diagDirs = [[-1, -1], [-1, 1], [1, -1], [1, 1]];
    for (let i = 0; i < diagDirs.length; i++) {
      let nr = r + diagDirs[i][0];
      let nc = c + diagDirs[i][1];
      while (nr >= 0 && nr < 8 && nc >= 0 && nc < 8) {
        const p = board[rcToSq(nr, nc)];
        if (p) {
          if (p.color === byColor && (p.type === 'b' || p.type === 'q')) return true;
          break;
        }
        nr += diagDirs[i][0];
        nc += diagDirs[i][1];
      }
    }

    return false;
  }

  function isInCheck(board, color) {
    const kingSq = findKing(board, color);
    if (kingSq === -1) return false;
    return isSquareAttacked(board, kingSq, enemyOf(color));
  }

  // --- Legal Move Generation ---

  function applyMoveToBoard(board, move) {
    const next = cloneBoard(board);
    const piece = next[move.from];
    if (!piece) return next;

    next[move.from] = null;

    if (move.enPassant) {
      const capRow = piece.color === 'w' ? (move.to >> 3) + 1 : (move.to >> 3) - 1;
      const capSq = rcToSq(capRow, move.to & 7);
      next[capSq] = null;
    }

    if (move.castle === 'K') {
      const row = piece.color === 'w' ? 7 : 0;
      next[rcToSq(row, 5)] = next[rcToSq(row, 7)];
      next[rcToSq(row, 7)] = null;
    } else if (move.castle === 'Q') {
      const row = piece.color === 'w' ? 7 : 0;
      next[rcToSq(row, 3)] = next[rcToSq(row, 0)];
      next[rcToSq(row, 0)] = null;
    }

    next[move.to] = {
      color: piece.color,
      type: move.promotion || piece.type
    };
    return next;
  }

  function generateLegalMoves(state, fromSq) {
    const board = state.board;
    const piece = board[fromSq];
    if (!piece) return [];

    const color = piece.color;
    const enemy = enemyOf(color);
    const [r, c] = sqToRC(fromSq);
    const pseudo = [];

    if (piece.type === 'p') {
      const dir = color === 'w' ? -1 : 1;
      const startRow = color === 'w' ? 6 : 1;
      const promoRow = color === 'w' ? 0 : 7;
      const nr = r + dir;

      if (nr >= 0 && nr < 8) {
        const fwd = rcToSq(nr, c);
        if (!board[fwd]) {
          if (nr === promoRow) {
            ['q', 'r', 'b', 'n'].forEach((promo) => {
              pseudo.push({ from: fromSq, to: fwd, promotion: promo });
            });
          } else {
            pseudo.push({ from: fromSq, to: fwd });
            if (r === startRow) {
              const fwd2 = rcToSq(r + dir * 2, c);
              if (!board[fwd2]) {
                pseudo.push({ from: fromSq, to: fwd2, doublePush: true });
              }
            }
          }
        }

        // Captures & En Passant
        for (const dc of [-1, 1]) {
          const nc = c + dc;
          if (nc < 0 || nc > 7) continue;
          const targetSq = rcToSq(nr, nc);
          const target = board[targetSq];
          if (target && target.color === enemy) {
            if (nr === promoRow) {
              ['q', 'r', 'b', 'n'].forEach((promo) => {
                pseudo.push({ from: fromSq, to: targetSq, capture: true, promotion: promo });
              });
            } else {
              pseudo.push({ from: fromSq, to: targetSq, capture: true });
            }
          } else if (state.enPassant === targetSq) {
            pseudo.push({ from: fromSq, to: targetSq, capture: true, enPassant: true });
          }
        }
      }
    } else if (piece.type === 'n') {
      const offsets = [
        [-2, -1], [-2, 1], [-1, -2], [-1, 2],
        [1, -2], [1, 2], [2, -1], [2, 1]
      ];
      for (let i = 0; i < offsets.length; i++) {
        const nr = r + offsets[i][0];
        const nc = c + offsets[i][1];
        if (nr < 0 || nr > 7 || nc < 0 || nc > 7) continue;
        const to = rcToSq(nr, nc);
        const t = board[to];
        if (!t || t.color === enemy) {
          pseudo.push({ from: fromSq, to, capture: Boolean(t) });
        }
      }
    } else if (piece.type === 'b' || piece.type === 'r' || piece.type === 'q') {
      const dirs = [];
      if (piece.type === 'b' || piece.type === 'q') dirs.push([-1, -1], [-1, 1], [1, -1], [1, 1]);
      if (piece.type === 'r' || piece.type === 'q') dirs.push([-1, 0], [1, 0], [0, -1], [0, 1]);

      for (let i = 0; i < dirs.length; i++) {
        let nr = r + dirs[i][0];
        let nc = c + dirs[i][1];
        while (nr >= 0 && nr < 8 && nc >= 0 && nc < 8) {
          const to = rcToSq(nr, nc);
          const t = board[to];
          if (!t) {
            pseudo.push({ from: fromSq, to });
          } else {
            if (t.color === enemy) {
              pseudo.push({ from: fromSq, to, capture: true });
            }
            break;
          }
          nr += dirs[i][0];
          nc += dirs[i][1];
        }
      }
    } else if (piece.type === 'k') {
      for (let dr = -1; dr <= 1; dr++) {
        for (let dc = -1; dc <= 1; dc++) {
          if (dr === 0 && dc === 0) continue;
          const nr = r + dr;
          const nc = c + dc;
          if (nr < 0 || nr > 7 || nc < 0 || nc > 7) continue;
          const to = rcToSq(nr, nc);
          const t = board[to];
          if (!t || t.color === enemy) {
            pseudo.push({ from: fromSq, to, capture: Boolean(t) });
          }
        }
      }

      // Castling
      const homeRow = color === 'w' ? 7 : 0;
      if (r === homeRow && c === 4 && !isSquareAttacked(board, fromSq, enemy)) {
        const canK = color === 'w' ? state.castling.wK : state.castling.bK;
        const canQ = color === 'w' ? state.castling.wQ : state.castling.bQ;

        if (
          canK &&
          !board[rcToSq(homeRow, 5)] &&
          !board[rcToSq(homeRow, 6)] &&
          board[rcToSq(homeRow, 7)] &&
          board[rcToSq(homeRow, 7)].color === color &&
          board[rcToSq(homeRow, 7)].type === 'r' &&
          !isSquareAttacked(board, rcToSq(homeRow, 5), enemy) &&
          !isSquareAttacked(board, rcToSq(homeRow, 6), enemy)
        ) {
          pseudo.push({ from: fromSq, to: rcToSq(homeRow, 6), castle: 'K' });
        }

        if (
          canQ &&
          !board[rcToSq(homeRow, 3)] &&
          !board[rcToSq(homeRow, 2)] &&
          !board[rcToSq(homeRow, 1)] &&
          board[rcToSq(homeRow, 0)] &&
          board[rcToSq(homeRow, 0)].color === color &&
          board[rcToSq(homeRow, 0)].type === 'r' &&
          !isSquareAttacked(board, rcToSq(homeRow, 3), enemy) &&
          !isSquareAttacked(board, rcToSq(homeRow, 2), enemy)
        ) {
          pseudo.push({ from: fromSq, to: rcToSq(homeRow, 2), castle: 'Q' });
        }
      }
    }

    // Filter out any move that leaves own king in check
    const legal = [];
    for (let i = 0; i < pseudo.length; i++) {
      const m = pseudo[i];
      const nextBoard = applyMoveToBoard(board, m);
      if (!isInCheck(nextBoard, color)) {
        legal.push(m);
      }
    }
    return legal;
  }

  function getAllLegalMoves(state, color) {
    const side = color || state.turn;
    const all = [];
    for (let sq = 0; sq < 64; sq++) {
      const p = state.board[sq];
      if (p && p.color === side) {
        const moves = generateLegalMoves(state, sq);
        for (let i = 0; i < moves.length; i++) {
          all.push(moves[i]);
        }
      }
    }
    return all;
  }

  function applyMove(state, move, opts) {
    const recordHistory = !opts || opts.recordHistory !== false;
    const movingPiece = state.board[move.from];
    if (!movingPiece) return state;

    const color = movingPiece.color;
    const nextTurn = enemyOf(color);
    const nextBoard = applyMoveToBoard(state.board, move);

    // Determine captured piece
    let capturedPiece = state.board[move.to];
    if (move.enPassant) {
      const capRow = color === 'w' ? (move.to >> 3) + 1 : (move.to >> 3) - 1;
      capturedPiece = state.board[rcToSq(capRow, move.to & 7)];
    }

    const nextCaptured = {
      w: state.captured.w.slice(),
      b: state.captured.b.slice()
    };
    if (capturedPiece) {
      nextCaptured[color].push(capturedPiece.type);
    }

    // Update castling rights
    const nextCastling = { ...state.castling };
    if (movingPiece.type === 'k') {
      if (color === 'w') {
        nextCastling.wK = false;
        nextCastling.wQ = false;
      } else {
        nextCastling.bK = false;
        nextCastling.bQ = false;
      }
    }
    if (move.from === 63 || move.to === 63) nextCastling.wK = false;
    if (move.from === 56 || move.to === 56) nextCastling.wQ = false;
    if (move.from === 7 || move.to === 7) nextCastling.bK = false;
    if (move.from === 0 || move.to === 0) nextCastling.bQ = false;

    // En passant square
    let nextEnPassant = null;
    if (movingPiece.type === 'p' && Math.abs((move.to >> 3) - (move.from >> 3)) === 2) {
      const midRow = ((move.from >> 3) + (move.to >> 3)) >> 1;
      nextEnPassant = rcToSq(midRow, move.from & 7);
    }

    const nextHistory = recordHistory ? state.history.slice() : [];
    if (recordHistory) {
      nextHistory.push({
        board: cloneBoard(state.board),
        turn: state.turn,
        castling: { ...state.castling },
        enPassant: state.enPassant,
        lastMove: state.lastMove ? { ...state.lastMove } : null,
        captured: { w: state.captured.w.slice(), b: state.captured.b.slice() }
      });
      if (nextHistory.length > 120) nextHistory.shift();
    }

    const nextState = {
      board: nextBoard,
      turn: nextTurn,
      castling: nextCastling,
      enPassant: nextEnPassant,
      lastMove: { from: move.from, to: move.to },
      captured: nextCaptured,
      history: nextHistory,
      mode: state.mode,
      status: 'playing',
      winner: null
    };

    if (!opts || opts.computeStatus !== false) {
      const replies = getAllLegalMoves(nextState, nextTurn);
      if (replies.length === 0) {
        if (isInCheck(nextBoard, nextTurn)) {
          nextState.status = 'checkmate';
          nextState.winner = color;
        } else {
          nextState.status = 'stalemate';
          nextState.winner = null;
        }
      }
    }

    return nextState;
  }

  function undoMove(state, steps) {
    const count = Math.min(steps || 1, state.history.length);
    if (count <= 0) return state;

    const history = state.history.slice();
    let snap = null;
    for (let i = 0; i < count; i++) {
      snap = history.pop();
    }
    return {
      board: cloneBoard(snap.board),
      turn: snap.turn,
      castling: { ...snap.castling },
      enPassant: snap.enPassant,
      lastMove: snap.lastMove ? { ...snap.lastMove } : null,
      captured: { w: snap.captured.w.slice(), b: snap.captured.b.slice() },
      history,
      mode: state.mode,
      status: 'playing',
      winner: null
    };
  }

  // --- AI Evaluation & Alpha-Beta Minimax ---

  function evaluateBoard(board) {
    let score = 0;
    for (let sq = 0; sq < 64; sq++) {
      const p = board[sq];
      if (!p) continue;
      const base = PIECE_VALUES[p.type] || 0;
      const pstTable = PST[p.type];
      const pstIdx = p.color === 'w' ? sq : ((7 - (sq >> 3)) * 8 + (sq & 7));
      const pos = pstTable ? pstTable[pstIdx] : 0;
      if (p.color === 'w') score += base + pos;
      else score -= base + pos;
    }
    return score;
  }

  function orderMoves(board, moves) {
    return moves.slice().sort((a, b) => {
      const scoreMove = (m) => {
        let s = 0;
        const victim = board[m.to];
        const attacker = board[m.from];
        if (victim) s += 10 * PIECE_VALUES[victim.type] - (attacker ? PIECE_VALUES[attacker.type] : 0);
        if (m.promotion) s += PIECE_VALUES[m.promotion];
        if (m.castle) s += 60;
        return s;
      };
      return scoreMove(b) - scoreMove(a);
    });
  }

  function alphabeta(state, depth, alpha, beta, maximizing) {
    const moves = getAllLegalMoves(state, state.turn);
    if (moves.length === 0) {
      if (isInCheck(state.board, state.turn)) {
        return maximizing ? -100000 - depth : 100000 + depth;
      }
      return 0; // Stalemate
    }
    if (depth === 0) {
      return evaluateBoard(state.board);
    }

    const ordered = orderMoves(state.board, moves);

    if (maximizing) {
      let value = -Infinity;
      for (let i = 0; i < ordered.length; i++) {
        const next = applyMove(state, ordered[i], { recordHistory: false, computeStatus: false });
        value = Math.max(value, alphabeta(next, depth - 1, alpha, beta, false));
        alpha = Math.max(alpha, value);
        if (alpha >= beta) break;
      }
      return value;
    } else {
      let value = Infinity;
      for (let i = 0; i < ordered.length; i++) {
        const next = applyMove(state, ordered[i], { recordHistory: false, computeStatus: false });
        value = Math.min(value, alphabeta(next, depth - 1, alpha, beta, true));
        beta = Math.min(beta, value);
        if (beta <= alpha) break;
      }
      return value;
    }
  }

  function chooseAIMove(state, mode, rng) {
    const rand = typeof rng === 'function' ? rng : Math.random;
    const moves = getAllLegalMoves(state, state.turn);
    if (moves.length === 0) return null;

    if (mode === 'ai-easy') {
      // Easy: 1-move lookahead for obvious captures/mates ~50% of the time, otherwise random
      if (rand() < 0.5) {
        return moves[Math.floor(rand() * moves.length)];
      }
      const maximizing = state.turn === 'w';
      let bestMove = moves[0];
      let bestScore = maximizing ? -Infinity : Infinity;
      for (let i = 0; i < moves.length; i++) {
        const next = applyMove(state, moves[i], { recordHistory: false, computeStatus: false });
        const sc = evaluateBoard(next.board) + (rand() - 0.5) * 35;
        if (maximizing ? sc > bestScore : sc < bestScore) {
          bestScore = sc;
          bestMove = moves[i];
        }
      }
      return bestMove;
    }

    const depth = mode === 'ai-hard' ? 3 : 2;
    const maximizing = state.turn === 'w';
    const ordered = orderMoves(state.board, moves);
    let bestMove = ordered[0];
    let bestScore = maximizing ? -Infinity : Infinity;

    for (let i = 0; i < ordered.length; i++) {
      const m = ordered[i];
      const next = applyMove(state, m, { recordHistory: false, computeStatus: false });
      const rawScore = alphabeta(next, depth - 1, -Infinity, Infinity, !maximizing);
      const jitter = mode === 'ai-medium' ? (rand() - 0.5) * 12 : (rand() - 0.5) * 2;
      const sc = rawScore + jitter;
      if (maximizing ? sc > bestScore : sc < bestScore) {
        bestScore = sc;
        bestMove = m;
      }
    }

    return bestMove;
  }

  // --- Save / Load & Stats Persistence ---

  function saveGameState(storage, stateObj) {
    if (!stateObj) return false;
    try {
      storage.setItem(STATE_KEY, JSON.stringify(stateObj));
      return true;
    } catch (_) {
      return false;
    }
  }

  function loadGameState(storage) {
    try {
      const raw = storage.getItem(STATE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (
        parsed &&
        Array.isArray(parsed.board) &&
        parsed.board.length === 64 &&
        (parsed.turn === 'w' || parsed.turn === 'b') &&
        parsed.castling &&
        parsed.captured &&
        Array.isArray(parsed.captured.w) &&
        Array.isArray(parsed.captured.b)
      ) {
        if (!Array.isArray(parsed.history)) parsed.history = [];
        if (!MODE_LABELS[parsed.mode]) parsed.mode = 'ai-easy';
        if (!parsed.status) parsed.status = 'playing';
        return parsed;
      }
    } catch (_) {}
    return null;
  }

  function loadStats(storage) {
    try {
      const raw = storage.getItem(STATS_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') {
          return {
            wins: Number(parsed.wins) || 0,
            losses: Number(parsed.losses) || 0,
            draws: Number(parsed.draws) || 0
          };
        }
      }
    } catch (_) {}
    return { wins: 0, losses: 0, draws: 0 };
  }

  function recordGameResult(storage, outcome) {
    const stats = loadStats(storage);
    if (outcome === 'win') stats.wins++;
    else if (outcome === 'loss') stats.losses++;
    else if (outcome === 'draw') stats.draws++;
    try {
      storage.setItem(STATS_KEY, JSON.stringify(stats));
    } catch (_) {}
    return stats;
  }

  // --- Crisp Flat Vector Inline SVG Pieces ---

  function pieceSVG(piece) {
    const isLight = piece.color === 'w';
    const fill = isLight ? '#FAF6EE' : '#3B516B';
    const stroke = isLight ? '#5A6E82' : '#24364B';
    const accent = isLight ? '#5A6E82' : '#C7D8F5';

    let body = '';
    switch (piece.type) {
      case 'p':
        body = `
          <circle cx="22.5" cy="14" r="5.5" fill="${fill}" stroke="${stroke}" stroke-width="1.8"/>
          <path d="M16 26c1.5-3.5 3.5-5.5 6.5-5.5s5 2 6.5 5.5l2 8H14l2-8z" fill="${fill}" stroke="${stroke}" stroke-width="1.8" stroke-linejoin="round"/>
          <rect x="12" y="34" width="21" height="4.5" rx="2" fill="${fill}" stroke="${stroke}" stroke-width="1.8"/>
          <line x1="16" y1="31" x2="29" y2="31" stroke="${accent}" stroke-width="1.5" stroke-linecap="round"/>`;
        break;
      case 'r':
        body = `
          <path d="M12 10h5v4h3v-4h5v4h3v-4h5v8l-3 3v12l3 3v3H12v-3l3-3V21l-3-3v-8z" fill="${fill}" stroke="${stroke}" stroke-width="1.8" stroke-linejoin="round"/>
          <line x1="15" y1="21" x2="30" y2="21" stroke="${accent}" stroke-width="1.6"/>
          <line x1="15" y1="33" x2="30" y2="33" stroke="${accent}" stroke-width="1.6"/>`;
        break;
      case 'n':
        body = `
          <path d="M14 38v-3c0-4 3-7 5-10-2 0-5 1-7 1-1.5 0-2.5-1.5-1.5-3.5l5-9.5L15 9l4 2.5c3-1.5 7.5-1.5 10.5 1 3.5 3 4.5 8 4 14.5l-1.5 11H14z" fill="${fill}" stroke="${stroke}" stroke-width="1.8" stroke-linejoin="round"/>
          <circle cx="19" cy="16.5" r="1.5" fill="${accent}"/>
          <path d="M26 14c3 3 3.5 7 3 12" fill="none" stroke="${accent}" stroke-width="1.6" stroke-linecap="round"/>
          <rect x="12" y="35" width="22" height="4" rx="2" fill="${fill}" stroke="${stroke}" stroke-width="1.8"/>`;
        break;
      case 'b':
        body = `
          <circle cx="22.5" cy="8.5" r="2.6" fill="${fill}" stroke="${stroke}" stroke-width="1.7"/>
          <path d="M22.5 11.5c-5.5 3.5-8 8.5-7 14.5l2 7h10l2-7c1-6-1.5-11-7-14.5z" fill="${fill}" stroke="${stroke}" stroke-width="1.8" stroke-linejoin="round"/>
          <path d="M19.5 19.5h6M22.5 16.5v6" stroke="${accent}" stroke-width="1.8" stroke-linecap="round"/>
          <rect x="12" y="33.5" width="21" height="5" rx="2.2" fill="${fill}" stroke="${stroke}" stroke-width="1.8"/>`;
        break;
      case 'q':
        body = `
          <path d="M9 14l6 13 3.5-14 4 13 4-13 3.5 14 6-13-4 20H13L9 14z" fill="${fill}" stroke="${stroke}" stroke-width="1.8" stroke-linejoin="round"/>
          <circle cx="9" cy="12" r="2.2" fill="${fill}" stroke="${stroke}" stroke-width="1.6"/>
          <circle cx="18.5" cy="10.5" r="2.2" fill="${fill}" stroke="${stroke}" stroke-width="1.6"/>
          <circle cx="26.5" cy="10.5" r="2.2" fill="${fill}" stroke="${stroke}" stroke-width="1.6"/>
          <circle cx="36" cy="12" r="2.2" fill="${fill}" stroke="${stroke}" stroke-width="1.6"/>
          <line x1="14" y1="30" x2="31" y2="30" stroke="${accent}" stroke-width="1.6" stroke-linecap="round"/>
          <rect x="12" y="34" width="21" height="4.5" rx="2" fill="${fill}" stroke="${stroke}" stroke-width="1.8"/>`;
        break;
      case 'k':
        body = `
          <path d="M22.5 6v7M19 9.5h7" stroke="${stroke}" stroke-width="2.2" stroke-linecap="round"/>
          <path d="M22.5 15c-6.5 0-11 4.5-10 10.5L15 34h15l2.5-8.5c1-6-3.5-10.5-10-10.5z" fill="${fill}" stroke="${stroke}" stroke-width="1.8" stroke-linejoin="round"/>
          <path d="M22.5 16.5v15" stroke="${accent}" stroke-width="1.6" stroke-linecap="round"/>
          <line x1="15.5" y1="30" x2="29.5" y2="30" stroke="${accent}" stroke-width="1.6" stroke-linecap="round"/>
          <rect x="12" y="34" width="21" height="4.5" rx="2" fill="${fill}" stroke="${stroke}" stroke-width="1.8"/>`;
        break;
    }

    return `<svg viewBox="0 0 45 45" aria-hidden="true">${body}</svg>`;
  }

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = {
      STATE_KEY,
      STATS_KEY,
      rcToSq,
      sqToRC,
      algebraicToSq,
      createInitialState,
      createStateFromPieces,
      findKing,
      isSquareAttacked,
      isInCheck,
      generateLegalMoves,
      getAllLegalMoves,
      applyMove,
      undoMove,
      evaluateBoard,
      chooseAIMove,
      saveGameState,
      loadGameState,
      loadStats,
      recordGameResult
    };
  }

  if (typeof document === 'undefined' || typeof window === 'undefined') {
    return;
  }

  if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('../../sw.js').catch(() => {});
    });
  }

  // --- Web Audio (unlocked only after the user's first tap) ---

  let audioCtx = null;

  function unlockAudio() {
    if (!audioCtx) {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (Ctx) {
        try {
          audioCtx = new Ctx();
        } catch (_) {}
      }
    }
    if (audioCtx && audioCtx.state === 'suspended') {
      audioCtx.resume().catch(() => {});
    }
  }

  function playTone(freqStart, freqEnd, duration, type, volume) {
    if (!audioCtx || audioCtx.state !== 'running') return;
    try {
      const now = audioCtx.currentTime;
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.type = type || 'sine';
      osc.frequency.setValueAtTime(freqStart, now);
      if (freqEnd !== freqStart) {
        osc.frequency.exponentialRampToValueAtTime(Math.max(40, freqEnd), now + duration);
      }
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(volume || 0.07, now + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
      osc.connect(gain);
      gain.connect(audioCtx.destination);
      osc.start(now);
      osc.stop(now + duration + 0.02);
    } catch (_) {}
  }

  function playMoveSound(isCapture, isCheck) {
    if (isCheck) {
      playTone(540, 720, 0.14, 'triangle', 0.08);
    } else if (isCapture) {
      playTone(280, 160, 0.09, 'triangle', 0.08);
    } else {
      playTone(230, 180, 0.06, 'sine', 0.05);
    }
  }

  function playEndSound() {
    playTone(440, 660, 0.16, 'triangle', 0.08);
    window.setTimeout(() => playTone(660, 880, 0.22, 'triangle', 0.08), 120);
  }

  // --- Browser UI State & DOM ---

  const boardEl = document.getElementById('board');
  const turnPillEl = document.getElementById('turn-pill');
  const modePillEl = document.getElementById('mode-pill');
  const capBlackEl = document.getElementById('captured-black');
  const capWhiteEl = document.getElementById('captured-white');
  const undoBtn = document.getElementById('btn-undo');
  const newBtn = document.getElementById('btn-new');

  const modeOverlayEl = document.getElementById('mode-overlay');
  const statsSummaryEl = document.getElementById('stats-summary');
  const resumeBtn = document.getElementById('btn-resume');
  const modeBtns = Array.from(document.querySelectorAll('.mode-btn'));

  const promoOverlayEl = document.getElementById('promo-overlay');
  const promoGridEl = document.getElementById('promo-grid');

  const gameoverOverlayEl = document.getElementById('gameover-overlay');
  const gameoverTitleEl = document.getElementById('gameover-title');
  const gameoverSubtitleEl = document.getElementById('gameover-subtitle');
  const playAgainBtn = document.getElementById('btn-play-again');
  const changeModeBtn = document.getElementById('btn-change-mode');

  const squareEls = [];
  let state = null;
  let selectedSq = -1;
  let selectedMoves = [];
  let pendingPromotion = null;
  let aiThinking = false;
  let aiTimerId = null;

  function isAIMode() {
    return state && state.mode.startsWith('ai-');
  }

  function buildBoardDOM() {
    const frag = document.createDocumentFragment();
    for (let sq = 0; sq < 64; sq++) {
      const [r, c] = sqToRC(sq);
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = (r + c) % 2 === 1 ? 'square dark' : 'square';
      btn.dataset.sq = String(sq);
      btn.setAttribute('role', 'gridcell');
      btn.setAttribute('aria-label', `${String.fromCharCode(97 + c)}${8 - r}`);
      squareEls.push(btn);
      frag.appendChild(btn);
    }
    boardEl.appendChild(frag);
  }

  function cancelPendingAI() {
    if (aiTimerId !== null) {
      window.clearTimeout(aiTimerId);
      aiTimerId = null;
    }
    aiThinking = false;
  }

  function renderCaptured(container, pieceTypes, capturedColor) {
    const order = { q: 1, r: 2, b: 3, n: 4, p: 5 };
    const sorted = pieceTypes.slice().sort((a, b) => (order[a] || 9) - (order[b] || 9));
    container.innerHTML = sorted
      .map((t) => `<span class="captured-piece">${pieceSVG({ color: capturedColor, type: t })}</span>`)
      .join('');
  }

  function render() {
    if (!state) return;

    const checkedSide = isInCheck(state.board, state.turn) ? state.turn : null;
    const checkedKingSq = checkedSide ? findKing(state.board, checkedSide) : -1;
    const legalTargets = new Map();
    for (let i = 0; i < selectedMoves.length; i++) {
      legalTargets.set(selectedMoves[i].to, selectedMoves[i]);
    }

    for (let sq = 0; sq < 64; sq++) {
      const el = squareEls[sq];
      const piece = state.board[sq];
      const isLast = state.lastMove && (state.lastMove.from === sq || state.lastMove.to === sq);
      const isSelected = sq === selectedSq;
      const moveTarget = legalTargets.get(sq);
      const isKingCheck = sq === checkedKingSq;

      el.classList.toggle('last-move', Boolean(isLast));
      el.classList.toggle('selected', isSelected);
      el.classList.toggle('in-check', isKingCheck);
      el.classList.toggle('legal', Boolean(moveTarget && !moveTarget.capture));
      el.classList.toggle('legal-capture', Boolean(moveTarget && moveTarget.capture));

      if (piece) {
        el.innerHTML = `<span class="piece-wrap">${pieceSVG(piece)}</span>`;
      } else {
        el.innerHTML = '';
      }
    }

    // Status pill
    turnPillEl.classList.toggle('in-check', Boolean(checkedSide && state.status === 'playing'));
    if (state.status === 'checkmate') {
      turnPillEl.textContent = state.winner === 'w' ? 'White Wins!' : 'Black Wins!';
    } else if (state.status === 'stalemate') {
      turnPillEl.textContent = 'Stalemate';
    } else if (aiThinking) {
      turnPillEl.textContent = 'Computer thinking…';
    } else {
      const sideName = state.turn === 'w' ? "White's Turn" : "Black's Turn";
      turnPillEl.textContent = checkedSide ? `${sideName} • Check!` : sideName;
    }

    modePillEl.textContent = MODE_LABELS[state.mode] || 'Simple Chess';
    renderCaptured(capWhiteEl, state.captured.w, 'b');
    renderCaptured(capBlackEl, state.captured.b, 'w');

    const minUndoSteps = isAIMode() ? 2 : 1;
    undoBtn.disabled = aiThinking || state.history.length < minUndoSteps || state.status !== 'playing';
  }

  function showModeOverlay(allowResume) {
    cancelPendingAI();
    const stats = loadStats(localStorage);
    const total = stats.wins + stats.losses + stats.draws;
    statsSummaryEl.textContent = total > 0
      ? `Record: ${stats.wins}W • ${stats.losses}L • ${stats.draws}D`
      : 'Choose a mode to play';
    resumeBtn.hidden = !(allowResume && state && state.status === 'playing');
    modeOverlayEl.hidden = false;
  }

  function startMatch(mode) {
    cancelPendingAI();
    selectedSq = -1;
    selectedMoves = [];
    pendingPromotion = null;
    promoOverlayEl.hidden = true;
    gameoverOverlayEl.hidden = true;
    modeOverlayEl.hidden = true;

    state = createInitialState(mode);
    saveGameState(localStorage, state);
    render();
  }

  function commitMove(move) {
    const isCap = Boolean(move.capture || state.board[move.to]);
    state = applyMove(state, move);
    selectedSq = -1;
    selectedMoves = [];
    saveGameState(localStorage, state);

    const nowInCheck = isInCheck(state.board, state.turn);
    playMoveSound(isCap, nowInCheck);
    render();

    if (state.status !== 'playing') {
      handleGameOver();
      return;
    }

    if (isAIMode() && state.turn === 'b') {
      scheduleAIMove();
    }
  }

  function scheduleAIMove() {
    cancelPendingAI();
    aiThinking = true;
    render();

    const delay = state.mode === 'ai-hard' ? 240 : 180;
    aiTimerId = window.setTimeout(() => {
      aiTimerId = null;
      if (!state || state.status !== 'playing' || state.turn !== 'b') {
        aiThinking = false;
        render();
        return;
      }
      const aiMove = chooseAIMove(state, state.mode);
      aiThinking = false;
      if (aiMove) {
        commitMove(aiMove);
      } else {
        render();
      }
    }, delay);
  }

  function handleGameOver() {
    playEndSound();
    if (isAIMode()) {
      if (state.status === 'stalemate') {
        recordGameResult(localStorage, 'draw');
      } else if (state.winner === 'w') {
        recordGameResult(localStorage, 'win');
      } else {
        recordGameResult(localStorage, 'loss');
      }
    }

    if (state.status === 'checkmate') {
      gameoverTitleEl.textContent = 'Checkmate!';
      gameoverSubtitleEl.textContent = state.winner === 'w'
        ? (isAIMode() ? 'You won as White!' : 'White wins the match!')
        : (isAIMode() ? 'Computer wins this round.' : 'Black wins the match!');
    } else {
      gameoverTitleEl.textContent = 'Stalemate';
      gameoverSubtitleEl.textContent = 'The game ended in a draw.';
    }
    gameoverOverlayEl.hidden = false;
  }

  function openPromotionPicker(from, to, color, capture) {
    pendingPromotion = { from, to, capture };
    promoGridEl.innerHTML = '';
    ['q', 'r', 'b', 'n'].forEach((type) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'promo-btn';
      btn.setAttribute('aria-label', `Promote to ${type}`);
      btn.innerHTML = pieceSVG({ color, type });
      btn.addEventListener('click', () => {
        const move = {
          from: pendingPromotion.from,
          to: pendingPromotion.to,
          capture: pendingPromotion.capture,
          promotion: type
        };
        pendingPromotion = null;
        promoOverlayEl.hidden = true;
        commitMove(move);
      });
      promoGridEl.appendChild(btn);
    });
    promoOverlayEl.hidden = false;
  }

  // --- Event Listeners ---

  boardEl.addEventListener('pointerdown', (e) => {
    const sqEl = e.target.closest('.square');
    if (!sqEl) return;
    e.preventDefault();
    unlockAudio();

    if (!state || state.status !== 'playing' || aiThinking || pendingPromotion) return;
    if (isAIMode() && state.turn === 'b') return;

    const sq = Number(sqEl.dataset.sq);

    // Check if tapping a legal destination for the currently selected piece
    const matching = selectedMoves.filter((m) => m.to === sq);
    if (matching.length > 0) {
      if (matching.length > 1 && matching[0].promotion) {
        openPromotionPicker(selectedSq, sq, state.turn, Boolean(matching[0].capture));
      } else {
        commitMove(matching[0]);
      }
      return;
    }

    // Select a friendly piece
    const piece = state.board[sq];
    if (piece && piece.color === state.turn) {
      if (selectedSq === sq) {
        selectedSq = -1;
        selectedMoves = [];
      } else {
        selectedSq = sq;
        selectedMoves = generateLegalMoves(state, sq);
      }
      render();
      return;
    }

    // Otherwise clear selection
    selectedSq = -1;
    selectedMoves = [];
    render();
  });

  undoBtn.addEventListener('click', () => {
    unlockAudio();
    if (!state || aiThinking || state.status !== 'playing') return;
    const steps = isAIMode() ? 2 : 1;
    if (state.history.length < steps) return;
    state = undoMove(state, steps);
    selectedSq = -1;
    selectedMoves = [];
    saveGameState(localStorage, state);
    render();
  });

  newBtn.addEventListener('click', () => {
    unlockAudio();
    showModeOverlay(true);
  });

  modeBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      unlockAudio();
      startMatch(btn.dataset.mode);
    });
  });

  resumeBtn.addEventListener('click', () => {
    unlockAudio();
    modeOverlayEl.hidden = true;
    render();
    if (state && isAIMode() && state.turn === 'b' && state.status === 'playing') {
      scheduleAIMove();
    }
  });

  playAgainBtn.addEventListener('click', () => {
    unlockAudio();
    startMatch(state ? state.mode : 'ai-easy');
  });

  changeModeBtn.addEventListener('click', () => {
    unlockAudio();
    gameoverOverlayEl.hidden = true;
    showModeOverlay(false);
  });

  document.addEventListener('visibilitychange', () => {
    if (document.hidden && state) saveGameState(localStorage, state);
  });
  window.addEventListener('pagehide', () => {
    if (state) saveGameState(localStorage, state);
  });
  document.addEventListener('gesturestart', (e) => e.preventDefault(), { passive: false });

  // --- Boot ---

  buildBoardDOM();
  const saved = loadGameState(localStorage);
  if (saved && saved.status === 'playing') {
    state = saved;
    render();
    if (isAIMode() && state.turn === 'b') {
      scheduleAIMove();
    }
  } else {
    state = createInitialState('ai-easy');
    render();
    showModeOverlay(false);
  }
})();
