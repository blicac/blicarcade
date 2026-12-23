'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const sudoku = require('../games/sudoku/game.js');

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

describe('Sudoku board validity and generation', () => {
  it('generates valid complete 9x9 and 4x4 solutions', () => {
    for (const size of [9, 4]) {
      const solution = sudoku.generateSolution(size);
      assert.equal(solution.length, size * size);
      assert.equal(sudoku.isValidBoard(solution, size), true);
      assert.equal(solution.every((n) => n >= 1 && n <= size), true);
    }
  });

  it('rejects invalid boards with row, column, or box conflicts', () => {
    const valid4 = [
      1, 2, 3, 4,
      3, 4, 1, 2,
      2, 1, 4, 3,
      4, 3, 2, 1
    ];
    assert.equal(sudoku.isValidBoard(valid4, 4), true);

    // Row conflict
    const rowDup = valid4.slice();
    rowDup[1] = 1;
    assert.equal(sudoku.isValidBoard(rowDup, 4), false);

    // Column conflict
    const colDup = valid4.slice();
    colDup[4] = 1;
    assert.equal(sudoku.isValidBoard(colDup, 4), false);

    // Out-of-range digit
    const outOfRange = valid4.slice();
    outOfRange[0] = 5;
    assert.equal(sudoku.isValidBoard(outOfRange, 4), false);

    // Wrong length
    assert.equal(sudoku.isValidBoard([1, 2, 3], 4), false);
  });

  it('finds obvious duplicate conflicts in rows, columns, and boxes', () => {
    const clean4 = [
      1, 2, 0, 0,
      0, 0, 1, 2,
      0, 0, 0, 0,
      0, 0, 0, 0
    ];
    assert.equal(sudoku.findConflicts(clean4, 4).size, 0);

    // Duplicate in row (indices 0 and 2 both have 1)
    const rowConflict = clean4.slice();
    rowConflict[2] = 1;
    const rowSet = sudoku.findConflicts(rowConflict, 4);
    assert.equal(rowSet.has(0), true);
    assert.equal(rowSet.has(2), true);

    // Duplicate in box (indices 0 and 5 both in top-left 2x2 box)
    const boxConflict = [
      1, 0, 0, 0,
      0, 1, 0, 0,
      0, 0, 0, 0,
      0, 0, 0, 0
    ];
    const boxSet = sudoku.findConflicts(boxConflict, 4);
    assert.equal(boxSet.has(0), true);
    assert.equal(boxSet.has(5), true);
    assert.equal(boxSet.size, 2);
  });

  it('generates unique-solution puzzles for all sizes and difficulties', () => {
    for (const size of [9, 4]) {
      for (const difficulty of ['superEasy', 'easy', 'medium', 'hard']) {
        const { puzzle, solution } = sudoku.generatePuzzle(size, difficulty);
        assert.equal(puzzle.length, size * size);
        assert.equal(solution.length, size * size);
        assert.equal(sudoku.isValidBoard(puzzle, size), true);
        assert.equal(sudoku.isValidBoard(solution, size), true);

        for (let i = 0; i < puzzle.length; i++) {
          assert.ok(puzzle[i] === 0 || puzzle[i] === solution[i]);
        }

        assert.equal(sudoku.countSolutions(puzzle, size, 2), 1);
      }
    }
  });
});

describe('Sudoku win detection', () => {
  it('returns true only when the board completely matches the solution', () => {
    const solution = sudoku.generateSolution(4);
    assert.equal(sudoku.isBoardSolved(solution.slice(), solution), true);

    const withEmpty = solution.slice();
    withEmpty[0] = 0;
    assert.equal(sudoku.isBoardSolved(withEmpty, solution), false);

    const withMistake = solution.slice();
    withMistake[0] = (solution[0] % 4) + 1;
    assert.equal(sudoku.isBoardSolved(withMistake, solution), false);

    assert.equal(sudoku.isBoardSolved([], solution), false);
  });
});

describe('Sudoku save/load helpers', () => {
  it('saves and loads 9x9 and 4x4 game states cleanly', () => {
    const storage = createMemoryStorage();
    const { puzzle, solution } = sudoku.generatePuzzle(4, 'superEasy');
    const state = {
      size: 4,
      difficulty: 'superEasy',
      puzzle,
      solution,
      board: puzzle.slice(),
      notes: new Array(16).fill(0),
      history: [{ index: 0, prevVal: 0, prevNotes: 0, clearedPeers: [] }],
      elapsed: 42,
      status: 'playing'
    };

    assert.equal(sudoku.saveStateToStorage(storage, state), true);
    const loaded = sudoku.loadStateFromStorage(storage);
    assert.deepEqual(loaded, state);
  });

  it('handles corrupted or invalid saved state gracefully', () => {
    const storage = createMemoryStorage();
    assert.equal(sudoku.loadStateFromStorage(storage), null);

    storage.setItem(sudoku.STATE_KEY, '{not valid json');
    assert.equal(sudoku.loadStateFromStorage(storage), null);

    storage.setItem(sudoku.STATE_KEY, JSON.stringify({ size: 9, puzzle: [1, 2] }));
    assert.equal(sudoku.loadStateFromStorage(storage), null);
  });

  it('normalizes legacy 9x9 state without size field and unknown difficulty', () => {
    const storage = createMemoryStorage();
    const { puzzle, solution } = sudoku.generatePuzzle(9, 'easy');
    storage.setItem(
      sudoku.STATE_KEY,
      JSON.stringify({
        difficulty: 'nonexistent',
        puzzle,
        solution,
        board: puzzle.slice(),
        notes: new Array(81).fill(0),
        status: 'playing'
      })
    );

    const loaded = sudoku.loadStateFromStorage(storage);
    assert.equal(loaded.size, 9);
    assert.equal(loaded.difficulty, 'easy');
    assert.deepEqual(loaded.history, []);
    assert.equal(loaded.elapsed, 0);
  });

  it('tracks best times independently per size and difficulty', () => {
    const storage = createMemoryStorage();
    assert.equal(sudoku.getBestTimeFromStorage(storage, 4, 'easy'), null);

    const first = sudoku.saveBestTimeToStorage(storage, 4, 'easy', 30);
    assert.deepEqual(first, { bestTime: 30, isNewBest: true });

    const slower = sudoku.saveBestTimeToStorage(storage, 4, 'easy', 45);
    assert.deepEqual(slower, { bestTime: 30, isNewBest: false });

    const faster = sudoku.saveBestTimeToStorage(storage, 4, 'easy', 20);
    assert.deepEqual(faster, { bestTime: 20, isNewBest: true });

    assert.equal(sudoku.getBestTimeFromStorage(storage, 9, 'easy'), null);
  });
});
