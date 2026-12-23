(function () {
  'use strict';

  if ('serviceWorker' in navigator) {
    window.addEventListener('load', function () {
      navigator.serviceWorker.register('./sw.js').catch(function () {});
    });
  }

  // Surface saved Sudoku progress and best time on the hub card
  try {
    var saved = localStorage.getItem('blicarcade_sudoku_state');
    if (saved) {
      var state = JSON.parse(saved);
      if (state && state.status === 'playing') {
        var badge = document.getElementById('sudoku-status');
        if (badge) badge.hidden = false;
      }
    }

    var bestRaw = localStorage.getItem('blicarcade_sudoku_best');
    if (bestRaw) {
      var best = JSON.parse(bestRaw);
      var times = Object.keys(best)
        .map(function (k) {
          return best[k];
        })
        .filter(function (v) {
          return typeof v === 'number' && v > 0;
        });
      if (times.length > 0) {
        var fastest = Math.min.apply(null, times);
        var mins = Math.floor(fastest / 60);
        var secs = fastest % 60;
        var bestEl = document.getElementById('sudoku-best');
        if (bestEl) {
          bestEl.textContent = '★ ' + mins + ':' + (secs < 10 ? '0' : '') + secs;
        }
      }
    }

    var pgKeys = [
      'paperGlide_best_easy',
      'paperGlide_best_medium',
      'paperGlide_best_hard'
    ];
    var pgBest = 0;
    for (var i = 0; i < pgKeys.length; i++) {
      var val = Number(localStorage.getItem(pgKeys[i]));
      if (Number.isFinite(val) && val > pgBest) pgBest = val;
    }
    if (pgBest > 0) {
      var pgBestEl = document.getElementById('paperglide-best');
      if (pgBestEl) {
        pgBestEl.textContent = '★ ' + Math.floor(pgBest);
      }
    }

    var ctBest = Number(localStorage.getItem('chompTown_best'));
    if (Number.isFinite(ctBest) && ctBest > 0) {
      var ctBestEl = document.getElementById('chomptown-best');
      if (ctBestEl) {
        ctBestEl.textContent = '★ ' + Math.floor(ctBest);
      }
    }

    var chessSaved = localStorage.getItem('simpleChess_state');
    if (chessSaved) {
      var chessState = JSON.parse(chessSaved);
      if (chessState && chessState.status === 'playing' && chessState.history && chessState.history.length > 0) {
        var chessBadge = document.getElementById('chess-status');
        if (chessBadge) chessBadge.hidden = false;
      }
    }

    var chessStatsRaw = localStorage.getItem('simpleChess_stats');
    if (chessStatsRaw) {
      var chessStats = JSON.parse(chessStatsRaw);
      if (chessStats && typeof chessStats.wins === 'number' && chessStats.wins > 0) {
        var chessBestEl = document.getElementById('chess-best');
        if (chessBestEl) {
          chessBestEl.textContent = '★ ' + chessStats.wins + 'W';
        }
      }
    }
  } catch (e) {}
})();
