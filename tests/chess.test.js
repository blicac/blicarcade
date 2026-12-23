'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const chess = require('../games/chess/game.js');

function createMemoryStorage() {
  const map = new Map();
  return {
    getItem(key) {
      return map.has(key) ? map.get(key) : null;
    },
    setItem(key, value) {
      map.set(key, String(value));
    }
  };
}

describe('Simple Chess legal moves and pin protection', () => {
  it('generates exactly 20 legal opening moves for White', () => {
    const state = chess.createInitialState('pass');
    const moves = chess.getAllLegalMoves(state, 'w');
    assert.equal(moves.length, 20);
  });

  it('prevents moving a pinned piece that would expose the king to check', () => {
    // White king on e1, white rook on e2, black rook on e8 => rook on e2 can only move along e-file
    const state = chess.createStateFromPieces([
      { color: 'w', type: 'k', sq: 'e1' },
      { color: 'w', type: 'r', sq: 'e2' },
      { color: 'b', type: 'r', sq: 'e8' },
      { color: 'b', type: 'k', sq: 'a8' }
    ]);

    const rookMoves = chess.generateLegalMoves(state, chess.algebraicToSq('e2'));
    assert.ok(rookMoves.length > 0);
    for (const m of rookMoves) {
      assert.equal(m.to & 7, 4); // Must stay on e-file (col 4)
    }
  });
});

describe('Simple Chess special rules (castling, en passant, promotion)', () => {
  it('supports kingside and queenside castling and blocks castling through check', () => {
    const state = chess.createStateFromPieces(
      [
        { color: 'w', type: 'k', sq: 'e1' },
        { color: 'w', type: 'r', sq: 'h1' },
        { color: 'w', type: 'r', sq: 'a1' },
        { color: 'b', type: 'k', sq: 'e8' }
      ],
      { castling: { wK: true, wQ: true, bK: false, bQ: false } }
    );

    const kingMoves = chess.generateLegalMoves(state, chess.algebraicToSq('e1'));
    const castleK = kingMoves.find((m) => m.castle === 'K');
    const castleQ = kingMoves.find((m) => m.castle === 'Q');
    assert.ok(castleK);
    assert.ok(castleQ);

    const afterK = chess.applyMove(state, castleK);
    assert.equal(afterK.board[chess.algebraicToSq('g1')].type, 'k');
    assert.equal(afterK.board[chess.algebraicToSq('f1')].type, 'r');
    assert.equal(afterK.castling.wK, false);
    assert.equal(afterK.castling.wQ, false);

    // Put black rook attacking f1 => kingside castling must be illegal
    const blocked = chess.createStateFromPieces(
      [
        { color: 'w', type: 'k', sq: 'e1' },
        { color: 'w', type: 'r', sq: 'h1' },
        { color: 'b', type: 'r', sq: 'f8' },
        { color: 'b', type: 'k', sq: 'a8' }
      ],
      { castling: { wK: true, wQ: false, bK: false, bQ: false } }
    );
    const blockedMoves = chess.generateLegalMoves(blocked, chess.algebraicToSq('e1'));
    assert.equal(blockedMoves.some((m) => m.castle === 'K'), false);
  });

  it('supports en passant capture and removes the jumped pawn', () => {
    let state = chess.createStateFromPieces(
      [
        { color: 'w', type: 'k', sq: 'e1' },
        { color: 'w', type: 'p', sq: 'e5' },
        { color: 'b', type: 'k', sq: 'e8' },
        { color: 'b', type: 'p', sq: 'd7' }
      ],
      { turn: 'b' }
    );

    // Black double-pushes d7 -> d5
    state = chess.applyMove(state, {
      from: chess.algebraicToSq('d7'),
      to: chess.algebraicToSq('d5'),
      doublePush: true
    });
    assert.equal(state.enPassant, chess.algebraicToSq('d6'));

    const whiteMoves = chess.generateLegalMoves(state, chess.algebraicToSq('e5'));
    const epMove = whiteMoves.find((m) => m.enPassant);
    assert.ok(epMove);
    assert.equal(epMove.to, chess.algebraicToSq('d6'));

    const afterEp = chess.applyMove(state, epMove);
    assert.equal(afterEp.board[chess.algebraicToSq('d6')].type, 'p');
    assert.equal(afterEp.board[chess.algebraicToSq('d5')], null);
    assert.deepEqual(afterEp.captured.w, ['p']);
  });

  it('supports pawn promotion to Q, R, B, or N', () => {
    const state = chess.createStateFromPieces([
      { color: 'w', type: 'k', sq: 'e1' },
      { color: 'w', type: 'p', sq: 'a7' },
      { color: 'b', type: 'k', sq: 'h8' }
    ]);

    const moves = chess.generateLegalMoves(state, chess.algebraicToSq('a7'));
    const promoTypes = moves.map((m) => m.promotion).sort();
    assert.deepEqual(promoTypes, ['b', 'n', 'q', 'r']);

    const queenMove = moves.find((m) => m.promotion === 'q');
    const afterPromo = chess.applyMove(state, queenMove);
    assert.equal(afterPromo.board[chess.algebraicToSq('a8')].type, 'q');
    assert.equal(afterPromo.board[chess.algebraicToSq('a8')].color, 'w');
  });
});

describe('Simple Chess check, checkmate, stalemate, and AI', () => {
  it('detects checkmate (Fools Mate)', () => {
    let state = chess.createInitialState('pass');
    const sequence = [
      ['f2', 'f3'],
      ['e7', 'e5'],
      ['g2', 'g4'],
      ['d8', 'h4']
    ];
    for (const [from, to] of sequence) {
      state = chess.applyMove(state, {
        from: chess.algebraicToSq(from),
        to: chess.algebraicToSq(to)
      });
    }

    assert.equal(chess.isInCheck(state.board, 'w'), true);
    assert.equal(state.status, 'checkmate');
    assert.equal(state.winner, 'b');
  });

  it('detects stalemate when no legal moves remain and king is not in check', () => {
    // Black king trapped on h8, White queen on f7, White king on g6 => Black to move is stalemate
    const state = chess.createStateFromPieces(
      [
        { color: 'b', type: 'k', sq: 'h8' },
        { color: 'w', type: 'q', sq: 'f7' },
        { color: 'w', type: 'k', sq: 'f6' }
      ],
      { turn: 'w' }
    );

    const after = chess.applyMove(state, {
      from: chess.algebraicToSq('f6'),
      to: chess.algebraicToSq('g6')
    });
    assert.equal(chess.isInCheck(after.board, 'b'), false);
    assert.equal(after.status, 'stalemate');
    assert.equal(after.winner, null);
  });

  it('selects legal moves across Easy, Medium, and Hard AI and finds mate-in-1', () => {
    // White king on h1, Black king on f3, Black queen on g3 => Qg2# is mate-in-1 for Black
    const matePos = chess.createStateFromPieces(
      [
        { color: 'w', type: 'k', sq: 'h1' },
        { color: 'b', type: 'k', sq: 'f3' },
        { color: 'b', type: 'q', sq: 'g3' }
      ],
      { turn: 'b', mode: 'ai-hard' }
    );

    const easyMove = chess.chooseAIMove(matePos, 'ai-easy', () => 0.1);
    assert.ok(easyMove);

    for (const mode of ['ai-medium', 'ai-hard']) {
      const aiMove = chess.chooseAIMove(matePos, mode, () => 0.5);
      assert.ok(aiMove);
      const after = chess.applyMove(matePos, aiMove);
      assert.equal(after.status, 'checkmate');
      assert.equal(after.winner, 'b');
    }
  });
});

describe('Simple Chess save/load and stats helpers', () => {
  it('saves and loads game state and win/loss stats cleanly', () => {
    const storage = createMemoryStorage();
    let state = chess.createInitialState('ai-medium');
    state = chess.applyMove(state, {
      from: chess.algebraicToSq('e2'),
      to: chess.algebraicToSq('e4'),
      doublePush: true
    });

    assert.equal(chess.saveGameState(storage, state), true);
    const loaded = chess.loadGameState(storage);
    assert.equal(loaded.turn, 'b');
    assert.equal(loaded.mode, 'ai-medium');
    assert.equal(loaded.enPassant, chess.algebraicToSq('e3'));

    const undone = chess.undoMove(loaded, 1);
    assert.equal(undone.turn, 'w');
    assert.equal(undone.board[chess.algebraicToSq('e2')].type, 'p');

    assert.deepEqual(chess.loadStats(storage), { wins: 0, losses: 0, draws: 0 });
    assert.deepEqual(chess.recordGameResult(storage, 'win'), { wins: 1, losses: 0, draws: 0 });
    assert.deepEqual(chess.recordGameResult(storage, 'draw'), { wins: 1, losses: 0, draws: 1 });
    assert.deepEqual(chess.recordGameResult(storage, 'loss'), { wins: 1, losses: 1, draws: 1 });
  });
});
