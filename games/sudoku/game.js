(function () {
  'use strict';

  const STATE_KEY = 'blicarcade_sudoku_state';
  const BEST_KEY = 'blicarcade_sudoku_best';
  const PREFS_KEY = 'blicarcade_sudoku_prefs';
  const HOLD_DURATION_MS = 3000;

  const TARGET_CLUES = {
    9: {
      superEasy: 54,
      easy: 42,
      medium: 33,
      hard: 26
    },
    4: {
      superEasy: 11,
      easy: 9,
      medium: 7,
      hard: 5
    }
  };

  const DIFFICULTY_LABELS = {
    superEasy: 'Super Easy',
    easy: 'Easy',
    medium: 'Medium',
    hard: 'Hard'
  };

  function buildPeers(size) {
    const boxSize = Math.sqrt(size);
    const total = size * size;
    return Array.from({ length: total }, (_, idx) => {
      const r = Math.floor(idx / size);
      const c = idx % size;
      const br = Math.floor(r / boxSize) * boxSize;
      const bc = Math.floor(c / boxSize) * boxSize;
      const set = new Set();
      for (let i = 0; i < size; i++) {
        set.add(r * size + i);
        set.add(i * size + c);
        set.add((br + Math.floor(i / boxSize)) * size + (bc + (i % boxSize)));
      }
      set.delete(idx);
      return Array.from(set);
    });
  }

  const PEERS_BY_SIZE = {
    9: buildPeers(9),
    4: buildPeers(4)
  };

  // --- Pure Sudoku Logic & Storage Helpers ---

  function shuffle(arr) {
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      const tmp = arr[i];
      arr[i] = arr[j];
      arr[j] = tmp;
    }
    return arr;
  }

  function boxIndex(r, c, boxSize) {
    return Math.floor(r / boxSize) * boxSize + Math.floor(c / boxSize);
  }

  function isValidBoard(grid, size) {
    const validSize = size === 4 ? 4 : size === 9 ? 9 : 0;
    if (!validSize || !Array.isArray(grid) || grid.length !== validSize * validSize) {
      return false;
    }
    const boxSize = Math.sqrt(validSize);
    const rows = new Int32Array(validSize);
    const cols = new Int32Array(validSize);
    const boxes = new Int32Array(validSize);

    for (let i = 0; i < grid.length; i++) {
      const v = grid[i];
      if (!Number.isInteger(v) || v < 0 || v > validSize) return false;
      if (v === 0) continue;
      const r = Math.floor(i / validSize);
      const c = i % validSize;
      const b = boxIndex(r, c, boxSize);
      const bit = 1 << v;
      if ((rows[r] | cols[c] | boxes[b]) & bit) return false;
      rows[r] |= bit;
      cols[c] |= bit;
      boxes[b] |= bit;
    }
    return true;
  }

  function isBoardSolved(board, solution) {
    if (!Array.isArray(board) || !Array.isArray(solution)) return false;
    if (board.length === 0 || board.length !== solution.length) return false;
    for (let i = 0; i < board.length; i++) {
      if (board[i] === 0 || board[i] !== solution[i]) return false;
    }
    return true;
  }

  function findConflicts(board, size) {
    const validSize = size === 4 ? 4 : size === 9 ? 9 : 0;
    const conflicts = new Set();
    if (!validSize || !Array.isArray(board) || board.length !== validSize * validSize) {
      return conflicts;
    }
    const peersByCell = PEERS_BY_SIZE[validSize];
    for (let i = 0; i < board.length; i++) {
      const val = board[i];
      if (val === 0) continue;
      const peers = peersByCell[i];
      for (let j = 0; j < peers.length; j++) {
        if (board[peers[j]] === val) {
          conflicts.add(i);
          break;
        }
      }
    }
    return conflicts;
  }

  function generateSolution(size) {
    const total = size * size;
    const boxSize = Math.sqrt(size);
    const grid = new Array(total).fill(0);
    const rows = new Int32Array(size);
    const cols = new Int32Array(size);
    const boxes = new Int32Array(size);
    const digits = Array.from({ length: size }, (_, i) => i + 1);

    function fill(pos) {
      if (pos === total) return true;
      const r = Math.floor(pos / size);
      const c = pos % size;
      const b = boxIndex(r, c, boxSize);
      const used = rows[r] | cols[c] | boxes[b];
      const order = shuffle(digits.slice());

      for (let i = 0; i < size; i++) {
        const d = order[i];
        const bit = 1 << d;
        if (used & bit) continue;
        grid[pos] = d;
        rows[r] |= bit;
        cols[c] |= bit;
        boxes[b] |= bit;
        if (fill(pos + 1)) return true;
        grid[pos] = 0;
        rows[r] ^= bit;
        cols[c] ^= bit;
        boxes[b] ^= bit;
      }
      return false;
    }

    fill(0);
    return grid;
  }

  function countSolutions(grid, size, limit) {
    const total = size * size;
    const boxSize = Math.sqrt(size);
    const rows = new Int32Array(size);
    const cols = new Int32Array(size);
    const boxes = new Int32Array(size);
    const empties = [];

    for (let i = 0; i < total; i++) {
      const v = grid[i];
      if (v === 0) {
        empties.push(i);
      } else {
        const r = Math.floor(i / size);
        const c = i % size;
        const b = boxIndex(r, c, boxSize);
        const bit = 1 << v;
        if ((rows[r] | cols[c] | boxes[b]) & bit) return 0;
        rows[r] |= bit;
        cols[c] |= bit;
        boxes[b] |= bit;
      }
    }

    let count = 0;
    const ALL_MASK = ((1 << (size + 1)) - 2);

    function popcount(mask) {
      let n = 0;
      while (mask) {
        mask &= mask - 1;
        n++;
      }
      return n;
    }

    function solve(startIdx) {
      if (count >= limit) return;
      if (startIdx === empties.length) {
        count++;
        return;
      }

      let bestIdx = startIdx;
      let bestMask = 0;
      let bestCount = size + 1;

      for (let i = startIdx; i < empties.length; i++) {
        const pos = empties[i];
        const r = Math.floor(pos / size);
        const c = pos % size;
        const b = boxIndex(r, c, boxSize);
        const avail = ALL_MASK & ~(rows[r] | cols[c] | boxes[b]);
        if (avail === 0) return;
        const cands = popcount(avail);
        if (cands < bestCount) {
          bestCount = cands;
          bestMask = avail;
          bestIdx = i;
          if (cands === 1) break;
        }
      }

      const pos = empties[bestIdx];
      empties[bestIdx] = empties[startIdx];
      empties[startIdx] = pos;

      const r = Math.floor(pos / size);
      const c = pos % size;
      const b = boxIndex(r, c, boxSize);

      let mask = bestMask;
      while (mask && count < limit) {
        const bit = mask & -mask;
        mask ^= bit;
        rows[r] |= bit;
        cols[c] |= bit;
        boxes[b] |= bit;
        solve(startIdx + 1);
        rows[r] ^= bit;
        cols[c] ^= bit;
        boxes[b] ^= bit;
      }

      empties[startIdx] = empties[bestIdx];
      empties[bestIdx] = pos;
    }

    solve(0);
    return count;
  }

  function generatePuzzle(size, difficulty) {
    const validSize = size === 4 ? 4 : 9;
    const total = validSize * validSize;
    const solution = generateSolution(validSize);
    const puzzle = solution.slice();
    const targetClues = (TARGET_CLUES[validSize] && TARGET_CLUES[validSize][difficulty]) || TARGET_CLUES[validSize].easy;
    const indices = shuffle(Array.from({ length: total }, (_, i) => i));
    let clues = total;

    for (let i = 0; i < indices.length && clues > targetClues; i++) {
      const idx = indices[i];
      const backup = puzzle[idx];
      puzzle[idx] = 0;
      if (countSolutions(puzzle, validSize, 2) === 1) {
        clues--;
      } else {
        puzzle[idx] = backup;
      }
    }

    return { puzzle, solution };
  }

  function bestKeyFor(size, difficulty) {
    return `${size}_${difficulty}`;
  }

  function loadBestTimesFromStorage(storage) {
    try {
      const raw = storage.getItem(BEST_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') return parsed;
      }
    } catch (_) {}
    return {};
  }

  function getBestTimeFromStorage(storage, size, difficulty) {
    const best = loadBestTimesFromStorage(storage);
    const key = bestKeyFor(size, difficulty);
    if (typeof best[key] === 'number') return best[key];
    if (size === 9 && typeof best[difficulty] === 'number') return best[difficulty];
    return null;
  }

  function saveBestTimeToStorage(storage, size, difficulty, seconds) {
    const best = loadBestTimesFromStorage(storage);
    const key = bestKeyFor(size, difficulty);
    const prev = getBestTimeFromStorage(storage, size, difficulty);
    const isNewBest = typeof prev !== 'number' || seconds < prev;
    if (isNewBest) {
      best[key] = seconds;
      try {
        storage.setItem(BEST_KEY, JSON.stringify(best));
      } catch (_) {}
    }
    return { bestTime: isNewBest ? seconds : prev, isNewBest };
  }

  function saveStateToStorage(storage, stateObj) {
    if (!stateObj) return false;
    try {
      storage.setItem(STATE_KEY, JSON.stringify(stateObj));
      return true;
    } catch (_) {
      return false;
    }
  }

  function loadStateFromStorage(storage) {
    try {
      const raw = storage.getItem(STATE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object') return null;
      const size = parsed.size === 4 ? 4 : 9;
      const total = size * size;
      if (
        Array.isArray(parsed.puzzle) && parsed.puzzle.length === total &&
        Array.isArray(parsed.solution) && parsed.solution.length === total &&
        Array.isArray(parsed.board) && parsed.board.length === total &&
        Array.isArray(parsed.notes) && parsed.notes.length === total
      ) {
        parsed.size = size;
        if (!Array.isArray(parsed.history)) parsed.history = [];
        if (typeof parsed.elapsed !== 'number') parsed.elapsed = 0;
        if (!TARGET_CLUES[size][parsed.difficulty]) parsed.difficulty = 'easy';
        return parsed;
      }
    } catch (_) {}
    return null;
  }

  // Export pure helpers for Node unit tests
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = {
      STATE_KEY,
      BEST_KEY,
      TARGET_CLUES,
      buildPeers,
      isValidBoard,
      isBoardSolved,
      findConflicts,
      generateSolution,
      countSolutions,
      generatePuzzle,
      saveStateToStorage,
      loadStateFromStorage,
      getBestTimeFromStorage,
      saveBestTimeToStorage
    };
  }

  // Stop here when imported in a non-browser environment (e.g. Node unit tests)
  if (typeof document === 'undefined' || typeof window === 'undefined') {
    return;
  }

  // Register Service Worker silently if opened directly on /games/sudoku/
  if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('../../sw.js').catch(() => {});
    });
  }

  // --- Browser UI State & DOM ---

  let state = null;
  let selectedIndex = -1;
  let notesMode = false;
  let tipsEnabled = false; // Off by default
  let settingsOpen = false;
  let timerId = null;
  let renderedBoardSize = 0;
  let checkedConflicts = new Set();
  let checkFeedbackTimerId = null;

  // Hold-to-New state
  let holdTimeoutId = null;
  let holdTickId = null;
  let holdStartTime = 0;

  const boardEl = document.getElementById('board');
  const numpadEl = document.getElementById('numpad');
  const timerEl = document.getElementById('timer');
  const bestTimeEl = document.getElementById('best-time');
  const undoBtn = document.getElementById('btn-undo');
  const checkBtn = document.getElementById('btn-check');
  const checkLabelEl = document.getElementById('check-label');
  const newBtn = document.getElementById('btn-new');
  const newLabelEl = document.getElementById('new-label');
  const eraseBtn = document.getElementById('btn-erase');

  const settingsBtn = document.getElementById('btn-settings');
  const settingsDotEl = document.getElementById('settings-dot');
  const settingsMenuEl = document.getElementById('settings-menu');
  const settingsBackdropEl = document.getElementById('settings-backdrop');
  const notesBtn = document.getElementById('btn-notes');
  const tipsBtn = document.getElementById('btn-tips');
  const sizeBtns = Array.from(document.querySelectorAll('.size-btn'));
  const diffBtns = Array.from(document.querySelectorAll('.diff-btn'));
  const numBtns = Array.from(document.querySelectorAll('.num-btn[data-num]'));

  const tipBarEl = document.getElementById('tip-bar');
  const tipTextEl = document.getElementById('tip-text');
  const nextTipBtn = document.getElementById('btn-next-tip');

  const winModalEl = document.getElementById('win-modal');
  const winSubtitleEl = document.getElementById('win-subtitle');
  const winTimeEl = document.getElementById('win-time');
  const winBestEl = document.getElementById('win-best');
  const playAgainBtn = document.getElementById('btn-play-again');

  let cellEls = [];

  function formatTime(totalSeconds) {
    const mins = Math.floor(totalSeconds / 60);
    const secs = totalSeconds % 60;
    return `${mins}:${secs < 10 ? '0' : ''}${secs}`;
  }

  function loadPrefs() {
    try {
      const raw = localStorage.getItem(PREFS_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') {
          tipsEnabled = parsed.tips === true;
        }
      }
    } catch (_) {}
  }

  function savePrefs() {
    try {
      localStorage.setItem(PREFS_KEY, JSON.stringify({ tips: tipsEnabled }));
    } catch (_) {}
  }

  function saveState() {
    saveStateToStorage(localStorage, state);
  }

  function loadState() {
    return loadStateFromStorage(localStorage);
  }

  // --- Board DOM Initialization ---

  function buildBoardDOM(size) {
    if (renderedBoardSize === size && cellEls.length === size * size) return;
    renderedBoardSize = size;
    boardEl.innerHTML = '';
    boardEl.classList.toggle('board--4', size === 4);
    cellEls = [];

    const total = size * size;
    const frag = document.createDocumentFragment();
    for (let i = 0; i < total; i++) {
      const r = Math.floor(i / size);
      const c = i % size;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'cell';
      btn.dataset.index = String(i);
      btn.dataset.row = String(r);
      btn.dataset.col = String(c);
      btn.setAttribute('role', 'gridcell');
      btn.setAttribute('aria-label', `Row ${r + 1}, Column ${c + 1}`);
      cellEls.push(btn);
      frag.appendChild(btn);
    }
    boardEl.appendChild(frag);

    numpadEl.classList.toggle('numpad--4', size === 4);
    for (let i = 0; i < numBtns.length; i++) {
      const d = Number(numBtns[i].dataset.num);
      numBtns[i].hidden = d > size;
    }
  }

  // --- Settings Menu ---

  function setSettingsOpen(open) {
    settingsOpen = open;
    settingsMenuEl.hidden = !open;
    settingsBackdropEl.hidden = !open;
    settingsBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
  }

  function updateSettingsIndicators() {
    notesBtn.setAttribute('aria-checked', notesMode ? 'true' : 'false');
    tipsBtn.setAttribute('aria-checked', tipsEnabled ? 'true' : 'false');
    numpadEl.classList.toggle('notes-active', notesMode);
    settingsDotEl.hidden = !(notesMode || tipsEnabled);
  }

  // --- Hold-to-New (3 seconds with visible progress) ---

  function cancelHoldNew() {
    if (holdTimeoutId !== null) {
      window.clearTimeout(holdTimeoutId);
      holdTimeoutId = null;
    }
    if (holdTickId !== null) {
      window.clearInterval(holdTickId);
      holdTickId = null;
    }
    newBtn.classList.remove('holding');
    newLabelEl.textContent = 'New';
  }

  function startHoldNew(e) {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    e.preventDefault();
    cancelHoldNew();

    void newBtn.offsetWidth;
    newBtn.classList.add('holding');
    holdStartTime = Date.now();
    newLabelEl.textContent = '3s';

    holdTickId = window.setInterval(() => {
      const remaining = Math.ceil((HOLD_DURATION_MS - (Date.now() - holdStartTime)) / 1000);
      if (remaining > 0) {
        newLabelEl.textContent = `${remaining}s`;
      }
    }, 100);

    holdTimeoutId = window.setTimeout(() => {
      cancelHoldNew();
      setSettingsOpen(false);
      startNewGame(state ? state.size : 9, state ? state.difficulty : 'easy');
    }, HOLD_DURATION_MS);
  }

  // --- Tips / Candidates Helper ---

  function getCandidatesForCell(idx) {
    const size = state.size;
    const used = new Set();
    const peers = PEERS_BY_SIZE[size][idx];
    for (let i = 0; i < peers.length; i++) {
      const v = state.board[peers[i]];
      if (v !== 0) used.add(v);
    }
    const cands = [];
    for (let d = 1; d <= size; d++) {
      if (!used.has(d)) cands.push(d);
    }
    return cands;
  }

  function updateTipBar() {
    if (!tipsEnabled || !state || state.status !== 'playing') {
      tipBarEl.hidden = true;
      return;
    }

    tipBarEl.hidden = false;

    if (selectedIndex < 0) {
      tipTextEl.textContent = 'Tap an empty cell to see possible numbers.';
      return;
    }

    const val = state.board[selectedIndex];
    if (val !== 0) {
      if (state.puzzle[selectedIndex] !== 0) {
        tipTextEl.textContent = 'Given cell. Pick an empty cell for tips.';
      } else if (checkedConflicts.has(selectedIndex)) {
        tipTextEl.textContent = `Tip: ${val} duplicates a number in this row, column, or box.`;
      } else {
        tipTextEl.textContent = 'Pick an empty cell for tips.';
      }
      return;
    }

    const cands = getCandidatesForCell(selectedIndex);
    if (cands.length === 0) {
      tipTextEl.textContent = 'No valid digits fit here — check a nearby mistake.';
    } else if (cands.length === 1) {
      tipTextEl.textContent = `Tip: Only ${cands[0]} fits here.`;
    } else {
      tipTextEl.textContent = `Possible here: ${cands.join(', ')}`;
    }
  }

  function focusEasiestTipCell() {
    if (!state || state.status !== 'playing') return;
    const total = state.size * state.size;

    for (let i = 0; i < total; i++) {
      if (checkedConflicts.has(i)) {
        selectedIndex = i;
        renderBoard();
        return;
      }
    }

    let bestIdx = -1;
    let bestLen = state.size + 1;
    for (let i = 0; i < total; i++) {
      if (state.board[i] !== 0) continue;
      const len = getCandidatesForCell(i).length;
      if (len > 0 && len < bestLen) {
        bestLen = len;
        bestIdx = i;
        if (len === 1) break;
      }
    }

    if (bestIdx !== -1) {
      selectedIndex = bestIdx;
      renderBoard();
    }
  }

  function clearCheckState() {
    checkedConflicts.clear();
    if (checkFeedbackTimerId !== null) {
      window.clearTimeout(checkFeedbackTimerId);
      checkFeedbackTimerId = null;
    }
    checkBtn.classList.remove('check-ok', 'check-err');
    checkLabelEl.textContent = 'Check';
  }

  function handleCheck() {
    if (!state || state.status !== 'playing') return;
    if (settingsOpen) setSettingsOpen(false);
    clearCheckState();

    checkedConflicts = findConflicts(state.board, state.size);
    if (checkedConflicts.size > 0) {
      checkBtn.classList.add('check-err');
      checkLabelEl.textContent = 'Wrong';
    } else {
      checkBtn.classList.add('check-ok');
      checkLabelEl.textContent = 'OK';
      checkFeedbackTimerId = window.setTimeout(() => {
        checkBtn.classList.remove('check-ok');
        checkLabelEl.textContent = 'Check';
        checkFeedbackTimerId = null;
      }, 1500);
    }
    renderBoard();
  }

  // --- Game Actions ---

  function startNewGame(size, difficulty) {
    const validSize = size === 4 ? 4 : 9;
    const diff = TARGET_CLUES[validSize][difficulty] ? difficulty : 'easy';
    const { puzzle, solution } = generatePuzzle(validSize, diff);

    state = {
      size: validSize,
      difficulty: diff,
      puzzle,
      solution,
      board: puzzle.slice(),
      notes: new Array(validSize * validSize).fill(0),
      history: [],
      elapsed: 0,
      status: 'playing'
    };

    clearCheckState();
    buildBoardDOM(validSize);
    selectedIndex = state.board.indexOf(0);
    notesMode = false;
    winModalEl.hidden = true;

    updateSettingsIndicators();
    updateSizeUI();
    updateDifficultyUI();
    updateBestTimeUI();
    updateTimerUI();
    renderBoard();
    saveState();
    startTimer();
  }

  function handleNumberInput(num) {
    if (!state || state.status !== 'playing' || selectedIndex < 0) return;
    if (num < 1 || num > state.size) return;
    if (state.puzzle[selectedIndex] !== 0) return;

    clearCheckState();
    const idx = selectedIndex;

    if (notesMode) {
      if (state.board[idx] !== 0) return;
      const prevNotes = state.notes[idx];
      const bit = 1 << num;
      const nextNotes = prevNotes ^ bit;
      state.history.push({
        index: idx,
        prevVal: 0,
        prevNotes,
        clearedPeers: []
      });
      if (state.history.length > 200) state.history.shift();
      state.notes[idx] = nextNotes;
      renderBoard();
      saveState();
      return;
    }

    const prevVal = state.board[idx];
    const prevNotes = state.notes[idx];

    if (prevVal === num) {
      state.history.push({
        index: idx,
        prevVal,
        prevNotes,
        clearedPeers: []
      });
      if (state.history.length > 200) state.history.shift();
      state.board[idx] = 0;
      renderBoard();
      saveState();
      return;
    }

    const bit = 1 << num;
    const clearedPeers = [];
    const peers = PEERS_BY_SIZE[state.size][idx];
    for (let i = 0; i < peers.length; i++) {
      const p = peers[i];
      if (state.notes[p] & bit) {
        clearedPeers.push({ index: p, prevNotes: state.notes[p] });
        state.notes[p] ^= bit;
      }
    }

    state.history.push({
      index: idx,
      prevVal,
      prevNotes,
      clearedPeers
    });
    if (state.history.length > 200) state.history.shift();

    state.board[idx] = num;
    state.notes[idx] = 0;

    renderBoard();
    saveState();
    checkWin();
  }

  function handleErase() {
    if (!state || state.status !== 'playing' || selectedIndex < 0) return;
    if (state.puzzle[selectedIndex] !== 0) return;

    const idx = selectedIndex;
    if (state.board[idx] === 0 && state.notes[idx] === 0) return;

    clearCheckState();

    state.history.push({
      index: idx,
      prevVal: state.board[idx],
      prevNotes: state.notes[idx],
      clearedPeers: []
    });
    if (state.history.length > 200) state.history.shift();

    state.board[idx] = 0;
    state.notes[idx] = 0;

    renderBoard();
    saveState();
  }

  function handleUndo() {
    if (!state || state.status !== 'playing' || state.history.length === 0) return;
    clearCheckState();
    const entry = state.history.pop();
    state.board[entry.index] = entry.prevVal;
    state.notes[entry.index] = entry.prevNotes;

    if (entry.clearedPeers && entry.clearedPeers.length > 0) {
      for (let i = 0; i < entry.clearedPeers.length; i++) {
        const peer = entry.clearedPeers[i];
        state.notes[peer.index] = peer.prevNotes;
      }
    }

    selectedIndex = entry.index;
    renderBoard();
    saveState();
  }

  function checkWin() {
    if (!isBoardSolved(state.board, state.solution)) return;

    state.status = 'won';
    stopTimer();
    const { bestTime, isNewBest } = saveBestTimeToStorage(
      localStorage,
      state.size,
      state.difficulty,
      state.elapsed
    );
    saveState();
    updateBestTimeUI();
    updateTipBar();

    const sizeLabel = `${state.size}×${state.size}`;
    const diffLabel = DIFFICULTY_LABELS[state.difficulty] || state.difficulty;
    winSubtitleEl.textContent = isNewBest
      ? `New ${sizeLabel} ${diffLabel} best time!`
      : `${sizeLabel} ${diffLabel} completed`;
    winTimeEl.textContent = formatTime(state.elapsed);
    winBestEl.textContent = formatTime(bestTime);
    winModalEl.hidden = false;
  }

  // --- Rendering ---

  function renderBoard() {
    const size = state.size;
    const total = size * size;
    const selectedVal = selectedIndex >= 0 ? state.board[selectedIndex] : 0;
    const peerSet = selectedIndex >= 0 ? new Set(PEERS_BY_SIZE[size][selectedIndex]) : null;
    const counts = new Int32Array(size + 1);
    const notesClass = size === 4 ? 'notes-grid notes-grid--4' : 'notes-grid';

    for (let i = 0; i < total; i++) {
      const cell = cellEls[i];
      const val = state.board[i];
      const isGiven = state.puzzle[i] !== 0;
      const isSelected = i === selectedIndex;
      const isPeer = peerSet ? peerSet.has(i) : false;
      const isSame = selectedVal !== 0 && val === selectedVal && !isSelected;
      const isError = checkedConflicts.has(i);

      if (val >= 1 && val <= size) {
        counts[val]++;
      }

      cell.classList.toggle('given', isGiven);
      cell.classList.toggle('selected', isSelected);
      cell.classList.toggle('peer', isPeer && !isSelected && !isSame);
      cell.classList.toggle('same-num', isSame);
      cell.classList.toggle('error', isError);

      if (val !== 0) {
        cell.textContent = String(val);
      } else if (state.notes[i] !== 0) {
        const mask = state.notes[i];
        let html = `<span class="${notesClass}">`;
        for (let d = 1; d <= size; d++) {
          if (mask & (1 << d)) {
            const hl = selectedVal === d ? ' highlight' : '';
            html += `<span class="note-digit${hl}">${d}</span>`;
          } else {
            html += '<span class="note-digit"></span>';
          }
        }
        html += '</span>';
        cell.innerHTML = html;
      } else {
        cell.textContent = '';
      }
    }

    for (let i = 0; i < numBtns.length; i++) {
      const btn = numBtns[i];
      const d = Number(btn.dataset.num);
      if (d > size) continue;
      const remaining = Math.max(0, size - counts[d]);
      const countEl = btn.querySelector('.num-count');
      if (countEl) {
        countEl.textContent = remaining > 0 ? String(remaining) : '✓';
      }
      btn.classList.toggle('completed', remaining === 0);
    }

    undoBtn.disabled = state.history.length === 0 || state.status !== 'playing';
    updateTipBar();
  }

  function updateSizeUI() {
    sizeBtns.forEach((btn) => {
      const active = Number(btn.dataset.size) === state.size;
      btn.setAttribute('aria-selected', active ? 'true' : 'false');
    });
  }

  function updateDifficultyUI() {
    diffBtns.forEach((btn) => {
      const active = btn.dataset.difficulty === state.difficulty;
      btn.setAttribute('aria-selected', active ? 'true' : 'false');
    });
  }

  function updateTimerUI() {
    timerEl.textContent = formatTime(state ? state.elapsed : 0);
  }

  function updateBestTimeUI() {
    const t = state ? getBestTimeFromStorage(localStorage, state.size, state.difficulty) : null;
    bestTimeEl.textContent = typeof t === 'number' ? `★ ${formatTime(t)}` : '★ --:--';
  }

  // --- Timer ---

  function startTimer() {
    stopTimer();
    if (!state || state.status !== 'playing') return;
    timerId = window.setInterval(() => {
      if (document.hidden || !state || state.status !== 'playing') return;
      state.elapsed++;
      updateTimerUI();
      if (state.elapsed % 5 === 0) {
        saveState();
      }
    }, 1000);
  }

  function stopTimer() {
    if (timerId !== null) {
      window.clearInterval(timerId);
      timerId = null;
    }
  }

  // --- Event Listeners ---

  boardEl.addEventListener('pointerdown', (e) => {
    const cell = e.target.closest('.cell');
    if (!cell) return;
    e.preventDefault();
    if (settingsOpen) setSettingsOpen(false);
    selectedIndex = Number(cell.dataset.index);
    renderBoard();
  });

  numBtns.forEach((btn) => {
    btn.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      if (settingsOpen) setSettingsOpen(false);
      handleNumberInput(Number(btn.dataset.num));
    });
  });

  eraseBtn.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    if (settingsOpen) setSettingsOpen(false);
    handleErase();
  });

  undoBtn.addEventListener('click', handleUndo);
  checkBtn.addEventListener('click', handleCheck);

  newBtn.addEventListener('pointerdown', startHoldNew);
  newBtn.addEventListener('pointerup', cancelHoldNew);
  newBtn.addEventListener('pointerleave', cancelHoldNew);
  newBtn.addEventListener('pointercancel', cancelHoldNew);
  newBtn.addEventListener('contextmenu', (e) => e.preventDefault());

  settingsBtn.addEventListener('click', () => {
    setSettingsOpen(!settingsOpen);
  });

  settingsBackdropEl.addEventListener('click', () => {
    setSettingsOpen(false);
  });

  notesBtn.addEventListener('click', () => {
    notesMode = !notesMode;
    updateSettingsIndicators();
  });

  tipsBtn.addEventListener('click', () => {
    tipsEnabled = !tipsEnabled;
    savePrefs();
    updateSettingsIndicators();
    updateTipBar();
  });

  nextTipBtn.addEventListener('click', focusEasiestTipCell);

  sizeBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      const nextSize = Number(btn.dataset.size);
      if (!state || nextSize !== state.size || state.status === 'won') {
        startNewGame(nextSize, state ? state.difficulty : 'easy');
      }
      setSettingsOpen(false);
    });
  });

  diffBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      const nextDiff = btn.dataset.difficulty;
      if (!state || nextDiff !== state.difficulty || state.status === 'won') {
        startNewGame(state ? state.size : 9, nextDiff);
      }
      setSettingsOpen(false);
    });
  });

  playAgainBtn.addEventListener('click', () => {
    startNewGame(state ? state.size : 9, state ? state.difficulty : 'easy');
  });

  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && settingsOpen) {
      setSettingsOpen(false);
      return;
    }

    if (!state || state.status !== 'playing') return;

    const digit = Number(e.key);
    if (e.key.length === 1 && digit >= 1 && digit <= state.size) {
      e.preventDefault();
      handleNumberInput(digit);
      return;
    }

    if (e.key === 'Backspace' || e.key === 'Delete' || e.key === '0') {
      e.preventDefault();
      handleErase();
      return;
    }

    if (e.key === 'n' || e.key === 'N') {
      e.preventDefault();
      notesMode = !notesMode;
      updateSettingsIndicators();
      return;
    }

    if (e.key === 't' || e.key === 'T') {
      e.preventDefault();
      tipsEnabled = !tipsEnabled;
      savePrefs();
      updateSettingsIndicators();
      updateTipBar();
      return;
    }

    if ((e.key === 'z' || e.key === 'Z') && (e.metaKey || e.ctrlKey || !e.shiftKey)) {
      e.preventDefault();
      handleUndo();
      return;
    }

    if (selectedIndex >= 0) {
      const size = state.size;
      let r = Math.floor(selectedIndex / size);
      let c = selectedIndex % size;
      if (e.key === 'ArrowUp') r = (r + size - 1) % size;
      else if (e.key === 'ArrowDown') r = (r + 1) % size;
      else if (e.key === 'ArrowLeft') c = (c + size - 1) % size;
      else if (e.key === 'ArrowRight') c = (c + 1) % size;
      else return;
      e.preventDefault();
      selectedIndex = r * size + c;
      renderBoard();
    }
  });

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      cancelHoldNew();
      saveState();
    }
  });
  window.addEventListener('pagehide', saveState);

  document.addEventListener('gesturestart', (e) => e.preventDefault(), { passive: false });

  // --- Boot ---

  loadPrefs();
  updateSettingsIndicators();

  const saved = loadState();
  if (saved && saved.status === 'playing') {
    state = saved;
    buildBoardDOM(state.size);
    selectedIndex = state.board.indexOf(0);
    if (selectedIndex === -1) selectedIndex = 0;
    updateSizeUI();
    updateDifficultyUI();
    updateBestTimeUI();
    updateTimerUI();
    renderBoard();
    startTimer();
  } else {
    startNewGame(saved ? saved.size : 9, saved ? saved.difficulty : 'easy');
  }
})();
