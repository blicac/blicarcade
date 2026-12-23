(function () {
  'use strict';

  const PREFS_KEY = 'paperGlide_prefs';
  const WORLD_HEIGHT = 640;
  const PILLAR_WIDTH = 72;
  const INVULN_DURATION = 1.6;

  const PASTEL_COLORS = [
    '#F7B7B7',
    '#FAD9B4',
    '#FBF0B5',
    '#BDE5D2',
    '#C7D8F5',
    '#DFCCF2'
  ];

  const MODES = {
    easy: {
      id: 'easy',
      label: 'Easy',
      summary: '3 Hearts • Gentle glide & wide gaps',
      hearts: 3,
      gravity: 650,
      flapVelocity: -275,
      maxFallSpeed: 320,
      baseScrollSpeed: 130,
      maxScrollSpeed: 130,
      speedRampPerScore: 0,
      obstacleSpacing: 300,
      gapHeight: 206,
      gapMargin: 135,
      rectInset: 11,
      rainbowInset: 9,
      planeRadius: 10.5,
      pattern: ['cloud', 'pastel', 'cloud', 'rainbow'],
      movingGateChance: 0,
      movingGateAmp: 0,
      movingGateFreq: 0
    },
    medium: {
      id: 'medium',
      label: 'Medium',
      summary: '2 Hearts • Faster cruise & more rainbows',
      hearts: 2,
      gravity: 740,
      flapVelocity: -290,
      maxFallSpeed: 355,
      baseScrollSpeed: 155,
      maxScrollSpeed: 155,
      speedRampPerScore: 0,
      obstacleSpacing: 280,
      gapHeight: 176,
      gapMargin: 105,
      rectInset: 8,
      rainbowInset: 6,
      planeRadius: 11,
      pattern: ['rainbow', 'cloud', 'rainbow', 'pastel'],
      movingGateChance: 0,
      movingGateAmp: 0,
      movingGateFreq: 0
    },
    hard: {
      id: 'hard',
      label: 'Hard',
      summary: '1 Life • Moving gates & ramping speed',
      hearts: 1,
      gravity: 860,
      flapVelocity: -315,
      maxFallSpeed: 400,
      baseScrollSpeed: 175,
      maxScrollSpeed: 265,
      speedRampPerScore: 6,
      obstacleSpacing: 265,
      gapHeight: 152,
      gapMargin: 76,
      rectInset: 5,
      rainbowInset: 4,
      planeRadius: 11.5,
      pattern: ['cloud', 'rainbow', 'pastel', 'cloud', 'rainbow'],
      movingGateChance: 0.45,
      movingGateAmp: 34,
      movingGateFreq: 1.5
    }
  };

  // --- Pure Game Logic Helpers (exported for Node unit tests) ---

  function getModeConfig(modeId) {
    return MODES[modeId] || MODES.easy;
  }

  function bestScoreKey(modeId) {
    const cfg = getModeConfig(modeId);
    return `paperGlide_best_${cfg.id}`;
  }

  function getScrollSpeed(modeConfig, score) {
    const cfg = modeConfig || MODES.easy;
    const safeScore = Math.max(0, Number(score) || 0);
    const ramped = cfg.baseScrollSpeed + safeScore * cfg.speedRampPerScore;
    return Math.min(cfg.maxScrollSpeed, ramped);
  }

  function createPlane(x, y, modeConfig) {
    const cfg = modeConfig || MODES.easy;
    return {
      x,
      y,
      vy: 0,
      radius: cfg.planeRadius,
      angle: 0
    };
  }

  function createLifeState(modeConfig) {
    const cfg = modeConfig || MODES.easy;
    return {
      modeId: cfg.id,
      maxHearts: cfg.hearts,
      hearts: cfg.hearts,
      invulnTimer: 0
    };
  }

  function createObstacle(type, x, worldHeight, modeConfig, rng, opts) {
    const cfg = modeConfig || MODES.easy;
    const rand = typeof rng === 'function' ? rng : Math.random;
    const h = worldHeight || WORLD_HEIGHT;

    if (type === 'rainbow') {
      const fromTop = rand() < 0.38;
      const innerRadius = cfg.id === 'hard' ? 105 : 115;
      const bandThickness = 54;
      const outerRadius = innerRadius + bandThickness;
      const centerX = x + outerRadius;
      const centerY = fromTop ? -12 : h + 12;

      return {
        type: 'rainbow',
        x,
        width: outerRadius * 2,
        centerX,
        centerY,
        innerRadius,
        outerRadius,
        fromTop,
        moving: false,
        passX: centerX,
        passed: false
      };
    }

    const gapHeight = cfg.gapHeight;
    const forceMoving = opts && typeof opts.moving === 'boolean' ? opts.moving : null;
    const isMovingCloud =
      type === 'cloud' &&
      cfg.movingGateChance > 0 &&
      (forceMoving !== null ? forceMoving : rand() < cfg.movingGateChance);

    const bobAmp = isMovingCloud ? cfg.movingGateAmp : 0;
    const minTop = cfg.gapMargin + bobAmp;
    const maxTop = h - cfg.gapMargin - gapHeight - bobAmp;
    const span = Math.max(0, maxTop - minTop);
    const baseGapTop = minTop + rand() * span;
    const bobPhase = isMovingCloud ? rand() * Math.PI * 2 : 0;
    const color = PASTEL_COLORS[Math.floor(rand() * PASTEL_COLORS.length)];

    return {
      type: type === 'pastel' ? 'pastel' : 'cloud',
      x,
      width: PILLAR_WIDTH,
      gapHeight,
      baseGapTop,
      gapTop: baseGapTop,
      gapBottom: baseGapTop + gapHeight,
      color,
      moving: isMovingCloud,
      bobAmp,
      bobFreq: isMovingCloud ? cfg.movingGateFreq : 0,
      bobPhase,
      bobTime: 0,
      passX: x + PILLAR_WIDTH * 0.5,
      passed: false
    };
  }

  function updateObstacle(obs, dt, scrollSpeed) {
    const dx = scrollSpeed * dt;
    obs.x -= dx;
    obs.passX -= dx;
    if (obs.type === 'rainbow') {
      obs.centerX -= dx;
    }

    if (obs.moving) {
      obs.bobTime += dt;
      const offset = Math.sin(obs.bobTime * obs.bobFreq + obs.bobPhase) * obs.bobAmp;
      obs.gapTop = obs.baseGapTop + offset;
      obs.gapBottom = obs.gapTop + obs.gapHeight;
    }
  }

  function circleIntersectsRect(cx, cy, radius, rect, inset) {
    const pad = inset || 0;
    const left = rect.x + pad;
    const right = rect.x + rect.w - pad;
    const top = rect.y + pad;
    const bottom = rect.y + rect.h - pad;

    if (right <= left || bottom <= top) return false;

    const closestX = Math.max(left, Math.min(cx, right));
    const closestY = Math.max(top, Math.min(cy, bottom));
    const dx = cx - closestX;
    const dy = cy - closestY;
    return dx * dx + dy * dy < radius * radius;
  }

  function circleIntersectsRainbowArc(cx, cy, radius, obstacle, inset) {
    const pad = typeof inset === 'number' ? inset : MODES.easy.rainbowInset;
    const effInner = obstacle.innerRadius + pad;
    const effOuter = obstacle.outerRadius - pad;
    if (effOuter <= effInner) return false;

    if (obstacle.fromTop) {
      if (cy < obstacle.centerY - radius) return false;
    } else {
      if (cy > obstacle.centerY + radius) return false;
    }

    const dx = cx - obstacle.centerX;
    const dy = cy - obstacle.centerY;
    const dist = Math.hypot(dx, dy);

    return dist + radius > effInner && dist - radius < effOuter;
  }

  function checkObstacleCollision(plane, obstacle, modeConfig, worldHeight) {
    const cfg = modeConfig || MODES.easy;
    const h = worldHeight || WORLD_HEIGHT;

    if (obstacle.type === 'rainbow') {
      return circleIntersectsRainbowArc(
        plane.x,
        plane.y,
        plane.radius,
        obstacle,
        cfg.rainbowInset
      );
    }

    const topRect = {
      x: obstacle.x,
      y: 0,
      w: obstacle.width,
      h: Math.max(0, obstacle.gapTop)
    };
    const bottomRect = {
      x: obstacle.x,
      y: obstacle.gapBottom,
      w: obstacle.width,
      h: Math.max(0, h - obstacle.gapBottom)
    };

    return (
      circleIntersectsRect(plane.x, plane.y, plane.radius, topRect, cfg.rectInset) ||
      circleIntersectsRect(plane.x, plane.y, plane.radius, bottomRect, cfg.rectInset)
    );
  }

  function checkBoundsCollision(plane, worldHeight) {
    const h = worldHeight || WORLD_HEIGHT;
    return plane.y - plane.radius <= 0 || plane.y + plane.radius >= h;
  }

  function applyScoring(plane, obstacles, currentScore) {
    let score = currentScore;
    let gained = 0;
    for (let i = 0; i < obstacles.length; i++) {
      const obs = obstacles[i];
      if (!obs.passed && plane.x > obs.passX) {
        obs.passed = true;
        score++;
        gained++;
      }
    }
    return { score, gained };
  }

  function applyHit(lifeState, plane, worldHeight) {
    const h = worldHeight || WORLD_HEIGHT;
    if (lifeState.invulnTimer > 0) {
      return { gameOver: false, recovered: false, ignored: true };
    }

    lifeState.hearts = Math.max(0, lifeState.hearts - 1);

    if (lifeState.hearts > 0) {
      lifeState.invulnTimer = INVULN_DURATION;
      if (plane.y > h * 0.65) {
        plane.y = Math.min(plane.y, h - plane.radius - 16);
        plane.vy = -240;
      } else if (plane.y < h * 0.25) {
        plane.y = Math.max(plane.y, plane.radius + 16);
        plane.vy = 90;
      } else {
        plane.vy = -190;
      }
      return { gameOver: false, recovered: true, ignored: false };
    }

    return { gameOver: true, recovered: false, ignored: false };
  }

  function loadBestScore(storage, modeId) {
    try {
      const raw = storage.getItem(bestScoreKey(modeId));
      const val = Number(raw);
      return Number.isFinite(val) && val > 0 ? Math.floor(val) : 0;
    } catch (_) {
      return 0;
    }
  }

  function saveBestScore(storage, modeId, score) {
    const current = loadBestScore(storage, modeId);
    const clean = Math.max(0, Math.floor(score));
    const isNewBest = clean > current;
    if (isNewBest) {
      try {
        storage.setItem(bestScoreKey(modeId), String(clean));
      } catch (_) {}
    }
    return { best: isNewBest ? clean : current, isNewBest };
  }

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = {
      MODES,
      WORLD_HEIGHT,
      PASTEL_COLORS,
      INVULN_DURATION,
      getModeConfig,
      bestScoreKey,
      getScrollSpeed,
      createPlane,
      createLifeState,
      createObstacle,
      updateObstacle,
      circleIntersectsRect,
      circleIntersectsRainbowArc,
      checkObstacleCollision,
      checkBoundsCollision,
      applyScoring,
      applyHit,
      loadBestScore,
      saveBestScore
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
      gain.gain.linearRampToValueAtTime(volume || 0.08, now + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
      osc.connect(gain);
      gain.connect(audioCtx.destination);
      osc.start(now);
      osc.stop(now + duration + 0.02);
    } catch (_) {}
  }

  function playFlapSound() {
    playTone(320, 480, 0.09, 'triangle', 0.06);
  }

  function playScoreSound() {
    playTone(587, 880, 0.14, 'sine', 0.07);
  }

  function playGustSound() {
    playTone(260, 420, 0.2, 'sine', 0.09);
  }

  function playGameOverSound() {
    playTone(330, 175, 0.3, 'triangle', 0.08);
  }

  // --- Canvas & DOM Setup ---

  const canvas = document.getElementById('game-canvas');
  const ctx = canvas.getContext('2d');

  const scoreEl = document.getElementById('score-display');
  const modeDisplayEl = document.getElementById('mode-display');
  const bestEl = document.getElementById('best-display');
  const heartsEl = document.getElementById('hearts-display');
  const startOverlayEl = document.getElementById('start-overlay');
  const gameoverOverlayEl = document.getElementById('gameover-overlay');
  const gameoverSubtitleEl = document.getElementById('gameover-subtitle');
  const finalScoreEl = document.getElementById('final-score');
  const finalBestEl = document.getElementById('final-best');
  const finalBestLabelEl = document.getElementById('final-best-label');
  const modeSummaryStartEl = document.getElementById('mode-summary-start');
  const modeSummaryOverEl = document.getElementById('mode-summary-over');
  const startBtn = document.getElementById('btn-start');
  const retryBtn = document.getElementById('btn-retry');
  const diffBtns = Array.from(document.querySelectorAll('.diff-btn'));

  let viewWidth = 375;
  let viewHeight = 667;
  let scale = 1;
  let worldWidth = 375;

  let stateMode = 'ready'; // 'ready' | 'playing' | 'gameover'
  let currentModeId = 'easy';
  let modeConfig = getModeConfig(currentModeId);
  let score = 0;
  let bestScore = loadBestScore(localStorage, currentModeId);
  let plane = createPlane(100, WORLD_HEIGHT * 0.45, modeConfig);
  let lifeState = createLifeState(modeConfig);
  let obstacles = [];
  let contrail = [];
  let gusts = [];
  let bgClouds = [];
  let obstacleCounter = 0;
  let idleTime = 0;
  let lastFrameTime = 0;

  function loadPrefs() {
    try {
      const raw = localStorage.getItem(PREFS_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && MODES[parsed.mode]) {
          currentModeId = parsed.mode;
          modeConfig = getModeConfig(currentModeId);
        }
      }
    } catch (_) {}
  }

  function savePrefs() {
    try {
      localStorage.setItem(PREFS_KEY, JSON.stringify({ mode: currentModeId }));
    } catch (_) {}
  }

  function resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    viewWidth = window.innerWidth;
    viewHeight = window.innerHeight;
    canvas.width = Math.round(viewWidth * dpr);
    canvas.height = Math.round(viewHeight * dpr);
    scale = viewHeight / WORLD_HEIGHT;
    worldWidth = viewWidth / scale;
    ctx.setTransform(dpr * scale, 0, 0, dpr * scale, 0, 0);

    plane.x = Math.max(76, Math.min(130, worldWidth * 0.28));
  }

  function initBgClouds() {
    bgClouds = [];
    for (let i = 0; i < 6; i++) {
      bgClouds.push({
        x: (i * 190) % (worldWidth + 240),
        y: 65 + (i % 4) * 125 + Math.random() * 30,
        size: 0.7 + (i % 3) * 0.35,
        speed: 14 + (i % 3) * 9
      });
    }
  }

  function syncDifficultyUI() {
    modeConfig = getModeConfig(currentModeId);
    bestScore = loadBestScore(localStorage, currentModeId);

    modeDisplayEl.textContent = modeConfig.label;
    modeSummaryStartEl.textContent = modeConfig.summary;
    modeSummaryOverEl.textContent = modeConfig.summary;
    finalBestLabelEl.textContent = `Best (${modeConfig.label})`;
    finalBestEl.textContent = String(bestScore);

    diffBtns.forEach((btn) => {
      const active = btn.dataset.mode === currentModeId;
      btn.setAttribute('aria-selected', active ? 'true' : 'false');
    });

    renderBestUI();
  }

  function renderHeartsUI() {
    let html = '';
    for (let i = 0; i < lifeState.maxHearts; i++) {
      const lost = i >= lifeState.hearts ? ' lost' : '';
      html += `<span class="heart${lost}" aria-hidden="true">♥</span>`;
    }
    heartsEl.innerHTML = html;
  }

  function renderBestUI() {
    bestEl.textContent = `★ ${bestScore}`;
  }

  function spawnNextObstacle(startX) {
    const pattern = modeConfig.pattern;
    const type = pattern[obstacleCounter % pattern.length];
    obstacleCounter++;
    obstacles.push(createObstacle(type, startX, WORLD_HEIGHT, modeConfig));
  }

  function spawnGustPuffs(x, y) {
    for (let i = 0; i < 8; i++) {
      const ang = (Math.PI * 2 * i) / 8 + Math.random() * 0.4;
      const spd = 45 + Math.random() * 65;
      gusts.push({
        x,
        y,
        vx: Math.cos(ang) * spd - 30,
        vy: Math.sin(ang) * spd,
        r: 5 + Math.random() * 6,
        life: 0.55 + Math.random() * 0.25,
        maxLife: 0.8
      });
    }
  }

  function resetRun() {
    modeConfig = getModeConfig(currentModeId);
    score = 0;
    obstacleCounter = 0;
    obstacles = [];
    contrail = [];
    gusts = [];
    lifeState = createLifeState(modeConfig);
    plane = createPlane(
      Math.max(76, Math.min(130, worldWidth * 0.28)),
      WORLD_HEIGHT * 0.46,
      modeConfig
    );

    scoreEl.textContent = '0';
    syncDifficultyUI();
    renderHeartsUI();
  }

  function startRun() {
    unlockAudio();
    resetRun();
    stateMode = 'playing';
    startOverlayEl.hidden = true;
    gameoverOverlayEl.hidden = true;

    spawnNextObstacle(worldWidth + 140);
    flap();
  }

  function flap() {
    if (stateMode !== 'playing') return;
    plane.vy = modeConfig.flapVelocity;
    playFlapSound();
  }

  function endRun() {
    stateMode = 'gameover';
    playGameOverSound();
    const { best, isNewBest } = saveBestScore(localStorage, currentModeId, score);
    bestScore = best;
    renderBestUI();

    finalScoreEl.textContent = String(score);
    finalBestEl.textContent = String(bestScore);
    finalBestLabelEl.textContent = `Best (${modeConfig.label})`;
    gameoverSubtitleEl.textContent = isNewBest && score > 0
      ? `New ${modeConfig.label} high score!`
      : `${modeConfig.label} flight complete.`;
    gameoverOverlayEl.hidden = false;
  }

  // --- Update Loop ---

  function update(dt) {
    idleTime += dt;
    const scrollSpeed = getScrollSpeed(modeConfig, score);

    for (let i = 0; i < bgClouds.length; i++) {
      const c = bgClouds[i];
      c.x -= c.speed * dt;
      if (c.x < -140) {
        c.x = worldWidth + 120;
        c.y = 60 + Math.random() * (WORLD_HEIGHT - 160);
      }
    }

    for (let i = gusts.length - 1; i >= 0; i--) {
      const g = gusts[i];
      g.x += g.vx * dt;
      g.y += g.vy * dt;
      g.life -= dt;
      if (g.life <= 0) gusts.splice(i, 1);
    }

    if (stateMode === 'ready') {
      plane.y = WORLD_HEIGHT * 0.45 + Math.sin(idleTime * 2.6) * 12;
      plane.angle = Math.cos(idleTime * 2.6) * 0.08;
      updateContrail(dt, modeConfig.baseScrollSpeed);
      return;
    }

    if (stateMode !== 'playing') return;

    if (lifeState.invulnTimer > 0) {
      lifeState.invulnTimer = Math.max(0, lifeState.invulnTimer - dt);
    }

    plane.vy = Math.min(modeConfig.maxFallSpeed, plane.vy + modeConfig.gravity * dt);
    plane.y += plane.vy * dt;
    const targetAngle = Math.max(-0.42, Math.min(0.62, plane.vy / 430));
    plane.angle += (targetAngle - plane.angle) * Math.min(1, dt * 10);

    updateContrail(dt, scrollSpeed);

    for (let i = obstacles.length - 1; i >= 0; i--) {
      const obs = obstacles[i];
      updateObstacle(obs, dt, scrollSpeed);

      if (obs.x + obs.width < -60) {
        obstacles.splice(i, 1);
      }
    }

    const last = obstacles[obstacles.length - 1];
    if (!last || last.x + last.width < worldWidth - modeConfig.obstacleSpacing + 90) {
      const nextX = last
        ? Math.max(worldWidth + 40, last.x + last.width + modeConfig.obstacleSpacing)
        : worldWidth + 120;
      spawnNextObstacle(nextX);
    }

    const scored = applyScoring(plane, obstacles, score);
    if (scored.gained > 0) {
      score = scored.score;
      scoreEl.textContent = String(score);
      playScoreSound();
    }

    let hit = checkBoundsCollision(plane, WORLD_HEIGHT);
    if (!hit) {
      for (let i = 0; i < obstacles.length; i++) {
        if (checkObstacleCollision(plane, obstacles[i], modeConfig, WORLD_HEIGHT)) {
          hit = true;
          break;
        }
      }
    }

    if (hit) {
      const outcome = applyHit(lifeState, plane, WORLD_HEIGHT);
      renderHeartsUI();
      if (outcome.recovered) {
        spawnGustPuffs(plane.x, plane.y);
        playGustSound();
      } else if (outcome.gameOver) {
        endRun();
      }
    }
  }

  function updateContrail(dt, scrollSpeed) {
    contrail.push({ x: plane.x - 18, y: plane.y + 1 });
    for (let i = contrail.length - 1; i >= 0; i--) {
      contrail[i].x -= scrollSpeed * dt;
      if (contrail[i].x < -30) {
        contrail.splice(i, 1);
      }
    }
    if (contrail.length > 28) {
      contrail.splice(0, contrail.length - 28);
    }
  }

  // --- Vector Canvas Rendering ---

  function drawSky() {
    const grad = ctx.createLinearGradient(0, 0, 0, WORLD_HEIGHT);
    grad.addColorStop(0, '#6EB8E6');
    grad.addColorStop(1, '#A8D8F0');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, worldWidth + 2, WORLD_HEIGHT + 2);
  }

  function drawCloudPuff(x, y, s, alpha) {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(s, s);
    ctx.globalAlpha = alpha;

    ctx.fillStyle = '#DCEBF5';
    ctx.beginPath();
    ctx.arc(-22, 8, 20, 0, Math.PI * 2);
    ctx.arc(0, 10, 24, 0, Math.PI * 2);
    ctx.arc(24, 8, 19, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.arc(-24, 2, 19, 0, Math.PI * 2);
    ctx.arc(-4, -8, 25, 0, Math.PI * 2);
    ctx.arc(20, -2, 21, 0, Math.PI * 2);
    ctx.arc(34, 6, 14, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }

  function drawCloudBankObstacle(obs) {
    const drawColumn = (yStart, height, isTop) => {
      if (height <= 0) return;
      const r = 24;
      const x = obs.x;
      const w = obs.width;

      ctx.fillStyle = '#DCEBF5';
      roundRect(x + 2, yStart + (isTop ? 0 : -2), w, height + 2, r);
      ctx.fill();

      ctx.fillStyle = '#FFFFFF';
      roundRect(x, yStart, w, height, r);
      ctx.fill();

      const capY = isTop ? yStart + height - 6 : yStart + 6;
      ctx.fillStyle = '#DCEBF5';
      ctx.beginPath();
      ctx.arc(x + 14, capY + (isTop ? 4 : -4), 19, 0, Math.PI * 2);
      ctx.arc(x + w * 0.5, capY + (isTop ? 6 : -6), 22, 0, Math.PI * 2);
      ctx.arc(x + w - 14, capY + (isTop ? 4 : -4), 19, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.arc(x + 14, capY, 18, 0, Math.PI * 2);
      ctx.arc(x + w * 0.5, capY + (isTop ? 2 : -2), 21, 0, Math.PI * 2);
      ctx.arc(x + w - 14, capY, 18, 0, Math.PI * 2);
      ctx.fill();
    };

    drawColumn(-30, obs.gapTop + 30, true);
    drawColumn(obs.gapBottom, WORLD_HEIGHT - obs.gapBottom + 30, false);
  }

  function drawPastelObstacle(obs) {
    const drawPillar = (yStart, height) => {
      if (height <= 0) return;
      const r = 22;

      ctx.fillStyle = obs.color;
      roundRect(obs.x, yStart, obs.width, height, r);
      ctx.fill();

      ctx.fillStyle = 'rgba(255, 255, 255, 0.35)';
      roundRect(obs.x + 10, yStart + 10, 12, Math.max(0, height - 20), 6);
      ctx.fill();
    };

    drawPillar(-30, obs.gapTop + 30);
    drawPillar(obs.gapBottom, WORLD_HEIGHT - obs.gapBottom + 30);
  }

  function drawRainbowObstacle(obs) {
    const bands = PASTEL_COLORS;
    const bandWidth = (obs.outerRadius - obs.innerRadius) / bands.length;
    const startAngle = obs.fromTop ? 0 : Math.PI;
    const endAngle = obs.fromTop ? Math.PI : Math.PI * 2;

    ctx.save();
    ctx.lineCap = 'butt';
    for (let i = 0; i < bands.length; i++) {
      const r = obs.outerRadius - bandWidth * (i + 0.5);
      ctx.strokeStyle = bands[i];
      ctx.lineWidth = bandWidth + 1;
      ctx.beginPath();
      ctx.arc(obs.centerX, obs.centerY, r, startAngle, endAngle);
      ctx.stroke();
    }

    const midR = (obs.innerRadius + obs.outerRadius) * 0.5;
    const anchorY = obs.fromTop ? 14 : WORLD_HEIGHT - 14;
    drawCloudPuff(obs.centerX - midR, anchorY, 0.85, 0.96);
    drawCloudPuff(obs.centerX + midR, anchorY, 0.85, 0.96);
    ctx.restore();
  }

  function roundRect(x, y, w, h, r) {
    const radius = Math.min(r, w * 0.5, h * 0.5);
    ctx.beginPath();
    ctx.moveTo(x + radius, y);
    ctx.arcTo(x + w, y, x + w, y + h, radius);
    ctx.arcTo(x + w, y + h, x, y + h, radius);
    ctx.arcTo(x, y + h, x, y, radius);
    ctx.arcTo(x, y, x + w, y, radius);
    ctx.closePath();
  }

  function drawContrail() {
    if (contrail.length < 2) return;
    ctx.save();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.72)';
    ctx.lineWidth = 2.5;
    ctx.lineCap = 'round';
    ctx.setLineDash([6, 8]);
    ctx.beginPath();
    ctx.moveTo(contrail[0].x, contrail[0].y);
    for (let i = 1; i < contrail.length; i++) {
      ctx.lineTo(contrail[i].x, contrail[i].y);
    }
    ctx.stroke();
    ctx.restore();
  }

  function drawPaperPlane() {
    if (lifeState.invulnTimer > 0 && Math.floor(lifeState.invulnTimer * 12) % 2 === 0) {
      return;
    }

    ctx.save();
    ctx.translate(plane.x, plane.y);
    ctx.rotate(plane.angle);

    ctx.fillStyle = 'rgba(30, 58, 95, 0.14)';
    ctx.beginPath();
    ctx.moveTo(22, 4);
    ctx.lineTo(-18, -11);
    ctx.lineTo(-12, 4);
    ctx.lineTo(-16, 15);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#FAF6EE';
    ctx.beginPath();
    ctx.moveTo(22, 0);
    ctx.lineTo(-20, -14);
    ctx.lineTo(-12, 1);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#E8E1D5';
    ctx.beginPath();
    ctx.moveTo(22, 0);
    ctx.lineTo(-12, 1);
    ctx.lineTo(-16, 13);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#D5CFC4';
    ctx.beginPath();
    ctx.moveTo(22, 0);
    ctx.lineTo(-12, 1);
    ctx.lineTo(-6, 7);
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle = '#D5CFC4';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(22, 0);
    ctx.lineTo(-12, 1);
    ctx.stroke();

    ctx.restore();
  }

  function drawGusts() {
    for (let i = 0; i < gusts.length; i++) {
      const g = gusts[i];
      const alpha = Math.max(0, g.life / g.maxLife) * 0.85;
      ctx.fillStyle = `rgba(255, 255, 255, ${alpha.toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(g.x, g.y, g.r, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function render() {
    drawSky();

    for (let i = 0; i < bgClouds.length; i++) {
      const c = bgClouds[i];
      drawCloudPuff(c.x, c.y, c.size, 0.78);
    }

    for (let i = 0; i < obstacles.length; i++) {
      const obs = obstacles[i];
      if (obs.type === 'rainbow') drawRainbowObstacle(obs);
      else if (obs.type === 'pastel') drawPastelObstacle(obs);
      else drawCloudBankObstacle(obs);
    }

    drawContrail();
    drawGusts();
    drawPaperPlane();
  }

  function loop(ts) {
    if (!lastFrameTime) lastFrameTime = ts;
    const dt = Math.min(0.05, Math.max(0, (ts - lastFrameTime) / 1000));
    lastFrameTime = ts;

    update(dt);
    render();
    window.requestAnimationFrame(loop);
  }

  // --- Input & UI Events ---

  function selectDifficulty(nextModeId) {
    if (!MODES[nextModeId]) return;
    currentModeId = nextModeId;
    savePrefs();
    modeConfig = getModeConfig(currentModeId);
    lifeState = createLifeState(modeConfig);
    syncDifficultyUI();
    renderHeartsUI();
  }

  diffBtns.forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      selectDifficulty(btn.dataset.mode);
    });
  });

  startBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    startRun();
  });

  retryBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    startRun();
  });

  canvas.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    unlockAudio();
    if (stateMode === 'playing') {
      flap();
    } else if (stateMode === 'ready') {
      startRun();
    }
  });

  window.addEventListener('keydown', (e) => {
    if (e.code === 'Space' || e.code === 'ArrowUp') {
      e.preventDefault();
      unlockAudio();
      if (stateMode === 'playing') {
        flap();
      } else {
        startRun();
      }
    }
  });

  window.addEventListener('resize', resize);
  document.addEventListener('gesturestart', (e) => e.preventDefault(), { passive: false });

  // --- Boot ---

  loadPrefs();
  resize();
  initBgClouds();
  resetRun();
  window.requestAnimationFrame(loop);
})();
