(function () {
  'use strict';

  const BEST_KEY = 'chompTown_best';
  const ROUND_DURATION = 90;
  const WORLD_SIZE = 1600;
  const CRAVING_DURATION = 18;
  const SPICY_SLOW_DURATION = 1.8;
  const SPICY_SLOW_FACTOR = 0.55;

  const SIZE_TIERS = [
    { tier: 1, name: 'Nibbler', minMass: 0, eatRadius: 15, baseRadius: 20, cameraZoom: 1.05 },
    { tier: 2, name: 'Muncher', minMass: 16, eatRadius: 24, baseRadius: 30, cameraZoom: 0.90 },
    { tier: 3, name: 'Chomper', minMass: 52, eatRadius: 39, baseRadius: 44, cameraZoom: 0.74 },
    { tier: 4, name: 'Mega Chomper', minMass: 120, eatRadius: 62, baseRadius: 64, cameraZoom: 0.58 }
  ];

  const CRAVINGS = [
    { id: 'fruit', label: 'Fruit', multiplier: 2 },
    { id: 'veggie', label: 'Veggies', multiplier: 2 },
    { id: 'treat', label: 'Treats', multiplier: 2 }
  ];

  const EDIBLE_CATALOG = [
    // Tier 1 (small)
    { kind: 'berry', tier: 1, category: 'fruit', radius: 10, points: 10, growth: 1.2 },
    { kind: 'tomato', tier: 1, category: 'veggie', radius: 11, points: 10, growth: 1.2 },
    { kind: 'carrot', tier: 1, category: 'veggie', radius: 12, points: 12, growth: 1.4 },
    { kind: 'slice', tier: 1, category: 'treat', radius: 14, points: 14, growth: 1.6 },
    // Tier 2 (medium)
    { kind: 'apple', tier: 2, category: 'fruit', radius: 18, points: 25, growth: 2.8 },
    { kind: 'corn', tier: 2, category: 'veggie', radius: 20, points: 28, growth: 3.0 },
    { kind: 'salad', tier: 2, category: 'veggie', radius: 21, points: 30, growth: 3.2 },
    { kind: 'taco', tier: 2, category: 'treat', radius: 23, points: 32, growth: 3.5 },
    // Tier 3 (large)
    { kind: 'crate', tier: 3, category: 'fruit', radius: 30, points: 65, growth: 6.5 },
    { kind: 'picnic', tier: 3, category: 'treat', radius: 32, points: 70, growth: 7.0 },
    { kind: 'pizza', tier: 3, category: 'treat', radius: 34, points: 75, growth: 7.5 },
    { kind: 'stall', tier: 3, category: 'veggie', radius: 37, points: 85, growth: 8.5 },
    // Tier 4 (giant)
    { kind: 'truck', tier: 4, category: 'treat', radius: 50, points: 160, growth: 12 },
    { kind: 'pavilion', tier: 4, category: 'feast', radius: 58, points: 200, growth: 15 }
  ];

  // --- Pure Game Logic Helpers (exported for Node unit tests) ---

  function getTierForMass(mass) {
    const safeMass = Math.max(0, Number(mass) || 0);
    let idx = 0;
    for (let i = SIZE_TIERS.length - 1; i >= 0; i--) {
      if (safeMass >= SIZE_TIERS[i].minMass) {
        idx = i;
        break;
      }
    }
    const current = SIZE_TIERS[idx];
    const next = SIZE_TIERS[idx + 1] || null;
    const progress = next
      ? Math.min(1, Math.max(0, (safeMass - current.minMass) / (next.minMass - current.minMass)))
      : 1;

    // Gentle continuous visual radius growth within a tier
    const nextRadius = next ? next.baseRadius : current.baseRadius + 10;
    const visualRadius = current.baseRadius + (nextRadius - current.baseRadius) * progress * 0.65;

    return {
      tier: current.tier,
      index: idx,
      name: current.name,
      eatRadius: current.eatRadius,
      baseRadius: current.baseRadius,
      visualRadius,
      cameraZoom: current.cameraZoom,
      progressToNext: progress
    };
  }

  function createPlayer(x, y) {
    const info = getTierForMass(0);
    return {
      x: typeof x === 'number' ? x : WORLD_SIZE / 2,
      y: typeof y === 'number' ? y : WORLD_SIZE / 2,
      vx: 0,
      vy: 0,
      bounceVx: 0,
      bounceVy: 0,
      mass: 0,
      tier: info.tier,
      radius: info.visualRadius,
      eatRadius: info.eatRadius,
      facing: 0,
      mouthOpen: 0,
      chompTimer: 0,
      slowTimer: 0
    };
  }

  function canEatItem(player, item) {
    if (!player || !item) return false;
    return item.radius <= player.eatRadius;
  }

  function calculateItemScore(item, activeCraving) {
    if (!item || typeof item.points !== 'number') {
      return { points: 0, isCravingMatch: false, multiplier: 1 };
    }
    const isCravingMatch = Boolean(activeCraving && item.category === activeCraving.id);
    const multiplier = isCravingMatch ? (activeCraving.multiplier || 2) : 1;
    return {
      points: Math.round(item.points * multiplier),
      isCravingMatch,
      multiplier
    };
  }

  function applyEat(player, item, activeCraving) {
    const prevTier = player.tier;
    const { points, isCravingMatch, multiplier } = calculateItemScore(item, activeCraving);
    player.mass += item.growth || 1;
    const info = getTierForMass(player.mass);
    player.tier = info.tier;
    player.radius = info.visualRadius;
    player.eatRadius = info.eatRadius;
    player.chompTimer = 0.16;

    return {
      points,
      isCravingMatch,
      multiplier,
      leveledUp: info.tier > prevTier,
      newTier: info.tier,
      tierInfo: info
    };
  }

  function loadBestScore(storage) {
    try {
      const raw = storage.getItem(BEST_KEY);
      const val = Number(raw);
      return Number.isFinite(val) && val > 0 ? Math.floor(val) : 0;
    } catch (_) {
      return 0;
    }
  }

  function saveBestScore(storage, score) {
    const current = loadBestScore(storage);
    const clean = Math.max(0, Math.floor(score));
    const isNewBest = clean > current;
    if (isNewBest) {
      try {
        storage.setItem(BEST_KEY, String(clean));
      } catch (_) {}
    }
    return { best: isNewBest ? clean : current, isNewBest };
  }

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = {
      BEST_KEY,
      ROUND_DURATION,
      WORLD_SIZE,
      SIZE_TIERS,
      CRAVINGS,
      EDIBLE_CATALOG,
      getTierForMass,
      createPlayer,
      canEatItem,
      calculateItemScore,
      applyEat,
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
      gain.gain.linearRampToValueAtTime(volume || 0.08, now + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
      osc.connect(gain);
      gain.connect(audioCtx.destination);
      osc.start(now);
      osc.stop(now + duration + 0.02);
    } catch (_) {}
  }

  function playChompSound(isCraving) {
    if (isCraving) {
      playTone(520, 880, 0.14, 'triangle', 0.08);
    } else {
      playTone(300, 480, 0.09, 'triangle', 0.06);
    }
  }

  function playTierUpSound() {
    playTone(440, 660, 0.14, 'sine', 0.09);
    window.setTimeout(() => playTone(660, 880, 0.18, 'sine', 0.09), 90);
  }

  function playBumpSound() {
    playTone(190, 120, 0.1, 'sine', 0.06);
  }

  function playSpicySound() {
    playTone(280, 210, 0.16, 'sawtooth', 0.04);
  }

  function playEndSound() {
    playTone(523, 659, 0.16, 'triangle', 0.08);
    window.setTimeout(() => playTone(659, 784, 0.24, 'triangle', 0.08), 130);
  }

  // --- Canvas & DOM ---

  const canvas = document.getElementById('game-canvas');
  const ctx = canvas.getContext('2d');

  const timerEl = document.getElementById('timer-display');
  const scoreEl = document.getElementById('score-display');
  const bestEl = document.getElementById('best-display');
  const tierEl = document.getElementById('tier-display');
  const tierProgressEl = document.getElementById('tier-progress');
  const cravingEl = document.getElementById('craving-display');
  const startOverlayEl = document.getElementById('start-overlay');
  const gameoverOverlayEl = document.getElementById('gameover-overlay');
  const gameoverSubtitleEl = document.getElementById('gameover-subtitle');
  const finalScoreEl = document.getElementById('final-score');
  const finalBestEl = document.getElementById('final-best');
  const finalTierEl = document.getElementById('final-tier');
  const startBtn = document.getElementById('btn-start');
  const retryBtn = document.getElementById('btn-retry');

  let viewWidth = 375;
  let viewHeight = 667;
  let dpr = 1;

  let gameMode = 'ready'; // 'ready' | 'playing' | 'gameover'
  let timeLeft = ROUND_DURATION;
  let score = 0;
  let bestScore = loadBestScore(localStorage);
  let player = createPlayer(WORLD_SIZE / 2, WORLD_SIZE / 2);
  let camera = { x: WORLD_SIZE / 2, y: WORLD_SIZE / 2, zoom: 1 };

  let items = [];
  let puddles = [];
  let trees = [];
  let popups = [];
  let particles = [];

  let cravingIndex = 0;
  let cravingTimer = CRAVING_DURATION;
  let hintCooldown = 0;
  let spicyCooldown = 0;
  let animTime = 0;
  let lastFrameTime = 0;

  // Input state (drag joystick + keyboard)
  const drag = { active: false, pointerId: null, startX: 0, startY: 0, curX: 0, curY: 0 };
  const keys = new Set();

  function formatTimer(seconds) {
    const s = Math.max(0, Math.ceil(seconds));
    const mins = Math.floor(s / 60);
    const rem = s % 60;
    return `${mins}:${rem < 10 ? '0' : ''}${rem}`;
  }

  function resize() {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    viewWidth = window.innerWidth;
    viewHeight = window.innerHeight;
    canvas.width = Math.round(viewWidth * dpr);
    canvas.height = Math.round(viewHeight * dpr);
  }

  function randRange(min, max) {
    return min + Math.random() * (max - min);
  }

  function catalogByTier(tier) {
    return EDIBLE_CATALOG.filter((e) => e.tier === tier);
  }

  function spawnItemOfTier(tier, avoidCenter) {
    const pool = catalogByTier(tier);
    const spec = pool[Math.floor(Math.random() * pool.length)];
    const margin = spec.radius + 45;

    for (let attempt = 0; attempt < 20; attempt++) {
      const x = randRange(margin, WORLD_SIZE - margin);
      const y = randRange(margin, WORLD_SIZE - margin);
      if (avoidCenter && Math.hypot(x - player.x, y - player.y) < 160) continue;

      let overlaps = false;
      for (let i = 0; i < items.length; i++) {
        const other = items[i];
        if (Math.hypot(x - other.x, y - other.y) < spec.radius + other.radius + 14) {
          overlaps = true;
          break;
        }
      }
      if (!overlaps) {
        items.push({
          ...spec,
          x,
          y,
          rotation: randRange(-0.35, 0.35),
          pulling: false
        });
        return;
      }
    }
  }

  function initWorld() {
    items = [];
    puddles = [];
    trees = [];
    popups = [];
    particles = [];

    // Decorative park trees around grass corners
    const treeSpots = [
      [140, 140], [260, 170], [180, 290],
      [1440, 160], [1340, 240], [1460, 310],
      [150, 1440], [270, 1380], [170, 1280],
      [1450, 1430], [1330, 1360], [1420, 1260],
      [620, 240], [980, 230], [240, 620], [1360, 980],
      [610, 1360], [990, 1350]
    ];
    for (let i = 0; i < treeSpots.length; i++) {
      trees.push({
        x: treeSpots[i][0],
        y: treeSpots[i][1],
        r: 28 + (i % 3) * 8
      });
    }

    // Mild hazard: small spicy sauce puddles
    const puddleSpots = [
      [480, 480], [1120, 480], [480, 1120], [1120, 1120],
      [800, 360], [800, 1240]
    ];
    for (let i = 0; i < puddleSpots.length; i++) {
      puddles.push({
        x: puddleSpots[i][0] + randRange(-40, 40),
        y: puddleSpots[i][1] + randRange(-40, 40),
        radius: 26
      });
    }

    // Spawn edibles across all 4 tiers
    for (let i = 0; i < 48; i++) spawnItemOfTier(1, true);
    for (let i = 0; i < 28; i++) spawnItemOfTier(2, true);
    for (let i = 0; i < 16; i++) spawnItemOfTier(3, true);
    for (let i = 0; i < 6; i++) spawnItemOfTier(4, true);
  }

  function addPopup(x, y, text, color) {
    popups.push({
      x,
      y,
      text,
      color: color || '#243447',
      life: 0.9,
      maxLife: 0.9
    });
  }

  function spawnChompParticles(x, y, color) {
    for (let i = 0; i < 7; i++) {
      const ang = (Math.PI * 2 * i) / 7 + Math.random() * 0.4;
      const spd = 45 + Math.random() * 75;
      particles.push({
        x,
        y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd,
        r: 4 + Math.random() * 4,
        color,
        life: 0.4,
        maxLife: 0.4
      });
    }
  }

  function updateHUD() {
    timerEl.textContent = formatTimer(timeLeft);
    timerEl.classList.toggle('urgent', timeLeft <= 10 && gameMode === 'playing');
    scoreEl.textContent = String(score);
    bestEl.textContent = `★ ${bestScore}`;

    const info = getTierForMass(player.mass);
    tierEl.textContent = `Tier ${info.tier} • ${info.name}`;
    tierProgressEl.style.width = `${Math.round(info.progressToNext * 100)}%`;

    const activeCraving = CRAVINGS[cravingIndex];
    cravingEl.textContent = `Craving: ${activeCraving.label} 2× • ${Math.ceil(cravingTimer)}s`;
  }

  function resetRound() {
    timeLeft = ROUND_DURATION;
    score = 0;
    cravingIndex = 0;
    cravingTimer = CRAVING_DURATION;
    hintCooldown = 0;
    spicyCooldown = 0;
    player = createPlayer(WORLD_SIZE / 2, WORLD_SIZE / 2);
    camera = { x: player.x, y: player.y, zoom: SIZE_TIERS[0].cameraZoom };
    initWorld();
    updateHUD();
  }

  function startRound() {
    unlockAudio();
    resetRound();
    gameMode = 'playing';
    startOverlayEl.hidden = true;
    gameoverOverlayEl.hidden = true;
  }

  function endRound() {
    gameMode = 'gameover';
    drag.active = false;
    playEndSound();
    const { best, isNewBest } = saveBestScore(localStorage, score);
    bestScore = best;
    updateHUD();

    const info = getTierForMass(player.mass);
    finalScoreEl.textContent = String(score);
    finalBestEl.textContent = String(bestScore);
    finalTierEl.textContent = `Reached Tier ${info.tier} (${info.name})`;
    gameoverSubtitleEl.textContent = isNewBest && score > 0
      ? 'New Chomp Town high score!'
      : 'Great chomping around the park!';
    gameoverOverlayEl.hidden = false;
  }

  // --- Update Loop ---

  function getMoveInput() {
    let ix = 0;
    let iy = 0;

    if (drag.active) {
      const dx = drag.curX - drag.startX;
      const dy = drag.curY - drag.startY;
      const dist = Math.hypot(dx, dy);
      if (dist > 6) {
        const mag = Math.min(1, dist / 52);
        ix = (dx / dist) * mag;
        iy = (dy / dist) * mag;
      }
    }

    if (keys.has('ArrowLeft') || keys.has('KeyA')) ix -= 1;
    if (keys.has('ArrowRight') || keys.has('KeyD')) ix += 1;
    if (keys.has('ArrowUp') || keys.has('KeyW')) iy -= 1;
    if (keys.has('ArrowDown') || keys.has('KeyS')) iy += 1;

    const len = Math.hypot(ix, iy);
    if (len > 1) {
      ix /= len;
      iy /= len;
    }
    return { ix, iy };
  }

  function update(dt) {
    animTime += dt;

    // Update popups & particles
    for (let i = popups.length - 1; i >= 0; i--) {
      popups[i].y -= 28 * dt;
      popups[i].life -= dt;
      if (popups[i].life <= 0) popups.splice(i, 1);
    }

    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.life -= dt;
      if (p.life <= 0) particles.splice(i, 1);
    }

    if (gameMode !== 'playing') {
      camera.x = WORLD_SIZE / 2 + Math.cos(animTime * 0.2) * 80;
      camera.y = WORLD_SIZE / 2 + Math.sin(animTime * 0.16) * 60;
      return;
    }

    // Round timer & craving rotation
    timeLeft = Math.max(0, timeLeft - dt);
    if (timeLeft <= 0) {
      endRound();
      return;
    }

    cravingTimer -= dt;
    if (cravingTimer <= 0) {
      cravingIndex = (cravingIndex + 1) % CRAVINGS.length;
      cravingTimer = CRAVING_DURATION;
    }

    if (hintCooldown > 0) hintCooldown -= dt;
    if (spicyCooldown > 0) spicyCooldown -= dt;
    if (player.slowTimer > 0) player.slowTimer = Math.max(0, player.slowTimer - dt);
    if (player.chompTimer > 0) player.chompTimer = Math.max(0, player.chompTimer - dt);

    // Movement
    const { ix, iy } = getMoveInput();
    const baseSpeed = 230 + (player.tier - 1) * 24;
    const speed = player.slowTimer > 0 ? baseSpeed * SPICY_SLOW_FACTOR : baseSpeed;

    player.vx = ix * speed + player.bounceVx;
    player.vy = iy * speed + player.bounceVy;
    player.bounceVx *= Math.pow(0.05, dt);
    player.bounceVy *= Math.pow(0.05, dt);

    player.x = Math.max(player.radius, Math.min(WORLD_SIZE - player.radius, player.x + player.vx * dt));
    player.y = Math.max(player.radius, Math.min(WORLD_SIZE - player.radius, player.y + player.vy * dt));

    if (Math.hypot(ix, iy) > 0.1) {
      player.facing = Math.atan2(iy, ix);
    }

    // Spicy sauce puddles (mild slow hazard)
    for (let i = 0; i < puddles.length; i++) {
      const pud = puddles[i];
      if (Math.hypot(player.x - pud.x, player.y - pud.y) < player.radius * 0.7 + pud.radius) {
        if (player.slowTimer <= 0 && spicyCooldown <= 0) {
          player.slowTimer = SPICY_SLOW_DURATION;
          spicyCooldown = 2.4;
          playSpicySound();
          addPopup(player.x, player.y - player.radius - 8, 'Spicy!', '#E04F26');
        }
      }
    }

    // Check edibles: mouth proximity, pull-in, chomp, or gentle bounce
    const activeCraving = CRAVINGS[cravingIndex];
    let nearEdible = false;

    for (let i = items.length - 1; i >= 0; i--) {
      const item = items[i];
      const dx = item.x - player.x;
      const dy = item.y - player.y;
      const dist = Math.hypot(dx, dy);
      const edible = canEatItem(player, item);

      if (edible) {
        const senseDist = player.radius + item.radius + 58;
        if (dist < senseDist) nearEdible = true;

        // Slight magnetic pull-in when close
        const pullDist = player.radius + item.radius + 22;
        if (dist < pullDist && dist > 1) {
          const pullSpeed = 240 * dt;
          item.x -= (dx / dist) * pullSpeed;
          item.y -= (dy / dist) * pullSpeed;
        }

        // Chomp!
        if (dist < player.radius + item.radius * 0.45) {
          const res = applyEat(player, item, activeCraving);
          score += res.points;
          playChompSound(res.isCravingMatch);
          spawnChompParticles(item.x, item.y, res.isCravingMatch ? '#F59E0B' : '#7C6CF6');
          addPopup(
            item.x,
            item.y - 8,
            res.isCravingMatch ? `+${res.points} 2×!` : `+${res.points}`,
            res.isCravingMatch ? '#B45309' : '#4D3CC7'
          );

          if (res.leveledUp) {
            playTierUpSound();
            addPopup(player.x, player.y - player.radius - 18, `Tier ${res.newTier}!`, '#0F766E');
          }

          const eatenTier = item.tier;
          items.splice(i, 1);
          // Keep the town stocked with lower/mid items
          if (eatenTier <= 3) {
            spawnItemOfTier(eatenTier, true);
          }
        }
      } else {
        // Larger item: gentle bounce + "Grow bigger!" hint
        const minDist = player.radius + item.radius;
        if (dist < minDist && dist > 0.01) {
          const nx = dx / dist;
          const ny = dy / dist;
          const overlap = minDist - dist;
          player.x -= nx * overlap;
          player.y -= ny * overlap;
          player.bounceVx = -nx * 190;
          player.bounceVy = -ny * 190;
          if (hintCooldown <= 0) {
            hintCooldown = 1.1;
            playBumpSound();
            addPopup(item.x, item.y - item.radius - 8, 'Grow bigger!', '#B91C1C');
          }
        }
      }
    }

    const targetMouth = player.chompTimer > 0 ? 0.15 : nearEdible ? 1 : 0;
    player.mouthOpen += (targetMouth - player.mouthOpen) * Math.min(1, dt * 14);

    // Smooth camera follow + zoom-out per tier
    const tierInfo = getTierForMass(player.mass);
    const minDimScale = Math.min(viewWidth, viewHeight) / 390;
    const targetZoom = tierInfo.cameraZoom * Math.max(0.85, Math.min(1.25, minDimScale));
    camera.x += (player.x - camera.x) * Math.min(1, dt * 7);
    camera.y += (player.y - camera.y) * Math.min(1, dt * 7);
    camera.zoom += (targetZoom - camera.zoom) * Math.min(1, dt * 3);

    updateHUD();
  }

  // --- Vector Map, Food & Monster Rendering ---

  function drawRoundRect(x, y, w, h, r) {
    const radius = Math.min(r, w * 0.5, h * 0.5);
    ctx.beginPath();
    ctx.moveTo(x + radius, y);
    ctx.arcTo(x + w, y, x + w, y + h, radius);
    ctx.arcTo(x + w, y + h, x, y + h, radius);
    ctx.arcTo(x, y + h, x, y, radius);
    ctx.arcTo(x, y, x + w, y, radius);
    ctx.closePath();
  }

  function drawMap() {
    // Pastel park grass
    ctx.fillStyle = '#D9F2DF';
    ctx.fillRect(0, 0, WORLD_SIZE, WORLD_SIZE);

    // Sidewalks
    ctx.fillStyle = '#F8F2E4';
    ctx.fillRect(0, 355, WORLD_SIZE, 130);
    ctx.fillRect(0, 1115, WORLD_SIZE, 130);
    ctx.fillRect(355, 0, 130, WORLD_SIZE);
    ctx.fillRect(1115, 0, 130, WORLD_SIZE);

    // Streets
    ctx.fillStyle = '#C9D6E3';
    ctx.fillRect(0, 380, WORLD_SIZE, 80);
    ctx.fillRect(0, 1140, WORLD_SIZE, 80);
    ctx.fillRect(380, 0, 80, WORLD_SIZE);
    ctx.fillRect(1140, 0, 80, WORLD_SIZE);

    // Road dashed centerlines
    ctx.save();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.78)';
    ctx.lineWidth = 4;
    ctx.setLineDash([18, 16]);
    [420, 1180].forEach((y) => {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(WORLD_SIZE, y);
      ctx.stroke();
    });
    [420, 1180].forEach((x) => {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, WORLD_SIZE);
      ctx.stroke();
    });
    ctx.restore();

    // Central sunny neighborhood plaza
    ctx.fillStyle = '#FDF5DC';
    drawRoundRect(620, 620, 360, 360, 44);
    ctx.fill();
    ctx.strokeStyle = '#EFE3C2';
    ctx.lineWidth = 4;
    ctx.stroke();

    // Plaza decorative ring
    ctx.strokeStyle = 'rgba(220, 198, 150, 0.45)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(800, 800, 95, 0, Math.PI * 2);
    ctx.stroke();

    // Park border
    ctx.strokeStyle = '#9BC8A6';
    ctx.lineWidth = 10;
    ctx.strokeRect(5, 5, WORLD_SIZE - 10, WORLD_SIZE - 10);

    // Decorative pastel trees
    for (let i = 0; i < trees.length; i++) {
      const t = trees[i];
      ctx.fillStyle = 'rgba(36, 52, 71, 0.08)';
      ctx.beginPath();
      ctx.arc(t.x + 5, t.y + 6, t.r, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#8FD3A6';
      ctx.beginPath();
      ctx.arc(t.x, t.y, t.r, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#A8E2BC';
      ctx.beginPath();
      ctx.arc(t.x - t.r * 0.25, t.y - t.r * 0.25, t.r * 0.55, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function drawPuddles() {
    for (let i = 0; i < puddles.length; i++) {
      const p = puddles[i];
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.fillStyle = 'rgba(255, 112, 77, 0.72)';
      ctx.beginPath();
      ctx.arc(0, 0, p.radius, 0, Math.PI * 2);
      ctx.arc(p.radius * 0.65, -p.radius * 0.3, p.radius * 0.5, 0, Math.PI * 2);
      ctx.arc(-p.radius * 0.55, p.radius * 0.45, p.radius * 0.45, 0, Math.PI * 2);
      ctx.fill();

      // Gentle spicy bubbles
      const pulse = 0.5 + 0.5 * Math.sin(animTime * 4 + i);
      ctx.fillStyle = 'rgba(255, 226, 176, 0.85)';
      ctx.beginPath();
      ctx.arc(-6, -4, 3 + pulse * 2, 0, Math.PI * 2);
      ctx.arc(8, 5, 2.5 + (1 - pulse) * 2, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  function drawEdible(item, activeCraving) {
    const r = item.radius;
    const isCraving = activeCraving && item.category === activeCraving.id;
    const edible = canEatItem(player, item);

    ctx.save();
    ctx.translate(item.x, item.y);

    // Subtle 2x craving halo on edible items
    if (isCraving && edible) {
      const pulse = 1 + 0.08 * Math.sin(animTime * 5);
      ctx.strokeStyle = 'rgba(245, 158, 11, 0.75)';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(0, 0, (r + 5) * pulse, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Soft shadow
    ctx.fillStyle = 'rgba(36, 52, 71, 0.12)';
    ctx.beginPath();
    ctx.ellipse(2, 4, r * 0.95, r * 0.8, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.rotate(item.rotation);

    switch (item.kind) {
      case 'berry':
        ctx.fillStyle = '#A855F7';
        ctx.beginPath();
        ctx.arc(-4, 2, 5.5, 0, Math.PI * 2);
        ctx.arc(4, 2, 5.5, 0, Math.PI * 2);
        ctx.arc(0, -4, 5.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#65C466';
        ctx.fillRect(-3, -10, 6, 3);
        break;

      case 'tomato':
        ctx.fillStyle = '#F45B69';
        ctx.beginPath();
        ctx.arc(0, 0, r, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = 'rgba(255,255,255,0.45)';
        ctx.beginPath();
        ctx.arc(-3, -3, 3, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#4CAF50';
        ctx.beginPath();
        ctx.arc(0, -r + 2, 3.5, 0, Math.PI * 2);
        ctx.fill();
        break;

      case 'carrot':
        ctx.fillStyle = '#FB923C';
        ctx.beginPath();
        ctx.moveTo(-r, -4);
        ctx.lineTo(r, 0);
        ctx.lineTo(-r, 4);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = '#4ADE80';
        ctx.beginPath();
        ctx.arc(-r - 2, 0, 4, 0, Math.PI * 2);
        ctx.fill();
        break;

      case 'slice':
        ctx.fillStyle = '#FDE047';
        ctx.beginPath();
        ctx.moveTo(r, 0);
        ctx.lineTo(-r, -r * 0.75);
        ctx.lineTo(-r, r * 0.75);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = '#D97706';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(-r, -r * 0.75);
        ctx.lineTo(-r, r * 0.75);
        ctx.stroke();
        ctx.fillStyle = '#EF4444';
        ctx.beginPath();
        ctx.arc(-3, -3, 2.5, 0, Math.PI * 2);
        ctx.arc(2, 2, 2.5, 0, Math.PI * 2);
        ctx.fill();
        break;

      case 'apple':
        ctx.fillStyle = '#F87171';
        ctx.beginPath();
        ctx.arc(0, 1, r * 0.92, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#4ADE80';
        ctx.beginPath();
        ctx.ellipse(5, -r + 2, 6, 3.5, -0.4, 0, Math.PI * 2);
        ctx.fill();
        break;

      case 'corn':
        ctx.fillStyle = '#FACC15';
        drawRoundRect(-r * 0.9, -r * 0.48, r * 1.8, r * 0.96, 9);
        ctx.fill();
        ctx.fillStyle = '#86EFAC';
        drawRoundRect(-r, -r * 0.52, r * 0.7, r * 1.04, 6);
        ctx.fill();
        break;

      case 'salad':
        ctx.fillStyle = '#FFF7ED';
        ctx.beginPath();
        ctx.arc(0, 0, r, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#86EFAC';
        ctx.beginPath();
        ctx.arc(-5, -3, 8, 0, Math.PI * 2);
        ctx.arc(6, 2, 8, 0, Math.PI * 2);
        ctx.arc(-1, 6, 7, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#F87171';
        ctx.beginPath();
        ctx.arc(-3, 2, 3.5, 0, Math.PI * 2);
        ctx.arc(6, -4, 3.5, 0, Math.PI * 2);
        ctx.fill();
        break;

      case 'taco':
        ctx.fillStyle = '#F8FAFC';
        ctx.beginPath();
        ctx.arc(0, 0, r, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#FBBF24';
        ctx.beginPath();
        ctx.arc(0, 4, r * 0.75, Math.PI, Math.PI * 2);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = '#4ADE80';
        ctx.fillRect(-r * 0.55, 1, r * 1.1, 4);
        break;

      case 'crate':
        ctx.fillStyle = '#DEB887';
        drawRoundRect(-r, -r * 0.85, r * 2, r * 1.7, 7);
        ctx.fill();
        ctx.strokeStyle = '#B88954';
        ctx.lineWidth = 3;
        ctx.stroke();
        ctx.fillStyle = '#F87171';
        ctx.beginPath();
        ctx.arc(-10, -4, 8, 0, Math.PI * 2);
        ctx.arc(10, 4, 8, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#FACC15';
        ctx.beginPath();
        ctx.arc(8, -8, 7, 0, Math.PI * 2);
        ctx.arc(-8, 8, 7, 0, Math.PI * 2);
        ctx.fill();
        break;

      case 'picnic':
        ctx.fillStyle = '#E6B88A';
        drawRoundRect(-r, -r * 0.8, r * 2, r * 1.6, 8);
        ctx.fill();
        ctx.fillStyle = '#FCA5A5';
        ctx.fillRect(-r * 0.8, -r * 0.25, r * 1.6, r * 0.5);
        ctx.strokeStyle = '#9A6B3F';
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.arc(0, -r * 0.2, r * 0.45, Math.PI, Math.PI * 2);
        ctx.stroke();
        break;

      case 'pizza':
        ctx.fillStyle = '#F59E0B';
        ctx.beginPath();
        ctx.arc(0, 0, r, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#FDE047';
        ctx.beginPath();
        ctx.arc(0, 0, r * 0.84, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#EF4444';
        [[-10, -8], [10, -6], [0, 0], [-9, 10], [11, 9]].forEach(([px, py]) => {
          ctx.beginPath();
          ctx.arc(px, py, 4.5, 0, Math.PI * 2);
          ctx.fill();
        });
        break;

      case 'stall':
        ctx.fillStyle = '#FFFFFF';
        drawRoundRect(-r, -r * 0.75, r * 2, r * 1.5, 8);
        ctx.fill();
        ctx.fillStyle = '#93C5FD';
        for (let sx = -r; sx < r; sx += 15) {
          ctx.fillRect(sx, -r * 0.75, 8, r * 1.5);
        }
        ctx.strokeStyle = '#64748B';
        ctx.lineWidth = 2.5;
        ctx.strokeRect(-r, -r * 0.75, r * 2, r * 1.5);
        break;

      case 'truck':
        ctx.fillStyle = '#F9A8D4';
        drawRoundRect(-r * 1.15, -r * 0.65, r * 2.3, r * 1.3, 12);
        ctx.fill();
        ctx.fillStyle = '#E0F2FE';
        drawRoundRect(r * 0.45, -r * 0.5, r * 0.55, r, 6);
        ctx.fill();
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(-r * 0.85, -r * 0.45, r * 1.05, r * 0.9);
        ctx.fillStyle = '#FDE68A';
        ctx.fillRect(-r * 0.85, -r * 0.45, r * 1.05, r * 0.28);
        break;

      case 'pavilion':
        ctx.fillStyle = '#C4B5FD';
        ctx.beginPath();
        for (let k = 0; k < 8; k++) {
          const a = (Math.PI * 2 * k) / 8;
          const px = Math.cos(a) * r;
          const py = Math.sin(a) * r;
          if (k === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = '#FEF08A';
        ctx.beginPath();
        ctx.arc(0, 0, r * 0.45, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#FFFFFF';
        ctx.beginPath();
        ctx.arc(0, 0, r * 0.18, 0, Math.PI * 2);
        ctx.fill();
        break;
    }

    ctx.restore();
  }

  function drawMonster() {
    const r = player.radius;
    ctx.save();
    ctx.translate(player.x, player.y);

    // Shadow
    ctx.fillStyle = 'rgba(36, 52, 71, 0.16)';
    ctx.beginPath();
    ctx.ellipse(0, 6, r * 1.02, r * 0.88, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.rotate(player.facing);

    // Cute little side ears/horns
    ctx.fillStyle = '#7C6CF6';
    ctx.beginPath();
    ctx.arc(-r * 0.35, -r * 0.82, r * 0.28, 0, Math.PI * 2);
    ctx.arc(-r * 0.35, r * 0.82, r * 0.28, 0, Math.PI * 2);
    ctx.fill();

    // Round monster body (tints warm coral when slowed by spicy puddle)
    ctx.fillStyle = player.slowTimer > 0 ? '#F97316' : '#8E7CF6';
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.fill();

    // Soft pastel belly highlight
    ctx.fillStyle = player.slowTimer > 0 ? '#FDBA74' : '#B7ACFA';
    ctx.beginPath();
    ctx.arc(-r * 0.15, 0, r * 0.65, 0, Math.PI * 2);
    ctx.fill();

    // Animated mouth that opens near food
    const mouthAngle = 0.08 + player.mouthOpen * 0.52;
    if (player.mouthOpen > 0.05) {
      ctx.fillStyle = '#4C1D4F';
      ctx.beginPath();
      ctx.moveTo(r * 0.15, 0);
      ctx.arc(0, 0, r * 0.96, -mouthAngle, mouthAngle);
      ctx.closePath();
      ctx.fill();

      // Cute pink tongue
      ctx.fillStyle = '#F472B6';
      ctx.beginPath();
      ctx.arc(r * 0.52, 0, r * 0.22 * player.mouthOpen, 0, Math.PI * 2);
      ctx.fill();
    } else {
      // Cute happy smile
      ctx.strokeStyle = '#312E81';
      ctx.lineWidth = Math.max(2, r * 0.08);
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(r * 0.35, 0, r * 0.24, -0.7, 0.7);
      ctx.stroke();
    }

    // Expressive eyes
    const eyeX = r * 0.26;
    const eyeY = r * 0.42;
    const eyeR = Math.max(4, r * 0.2);

    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.arc(eyeX, -eyeY, eyeR, 0, Math.PI * 2);
    ctx.arc(eyeX, eyeY, eyeR, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#1E293B';
    ctx.beginPath();
    ctx.arc(eyeX + eyeR * 0.3, -eyeY, eyeR * 0.52, 0, Math.PI * 2);
    ctx.arc(eyeX + eyeR * 0.3, eyeY, eyeR * 0.52, 0, Math.PI * 2);
    ctx.fill();

    // Rosy cheeks
    ctx.fillStyle = 'rgba(244, 114, 182, 0.45)';
    ctx.beginPath();
    ctx.arc(r * 0.05, -r * 0.65, r * 0.15, 0, Math.PI * 2);
    ctx.arc(r * 0.05, r * 0.65, r * 0.15, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }

  function drawDragGuide() {
    if (!drag.active || gameMode !== 'playing') return;
    ctx.save();
    ctx.strokeStyle = 'rgba(36, 52, 71, 0.2)';
    ctx.fillStyle = 'rgba(255, 255, 255, 0.35)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(drag.startX, drag.startY, 34, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    const dx = drag.curX - drag.startX;
    const dy = drag.curY - drag.startY;
    const dist = Math.hypot(dx, dy);
    const clamped = Math.min(34, dist);
    const kx = dist > 0 ? drag.startX + (dx / dist) * clamped : drag.startX;
    const ky = dist > 0 ? drag.startY + (dy / dist) * clamped : drag.startY;

    ctx.fillStyle = 'rgba(124, 108, 246, 0.55)';
    ctx.beginPath();
    ctx.arc(kx, ky, 14, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  function render() {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = '#D9F2DF';
    ctx.fillRect(0, 0, viewWidth, viewHeight);

    ctx.save();
    ctx.translate(viewWidth / 2, viewHeight / 2);
    ctx.scale(camera.zoom, camera.zoom);
    ctx.translate(-camera.x, -camera.y);

    drawMap();
    drawPuddles();

    const activeCraving = CRAVINGS[cravingIndex];
    for (let i = 0; i < items.length; i++) {
      drawEdible(items[i], activeCraving);
    }

    drawMonster();

    // Particles
    for (let i = 0; i < particles.length; i++) {
      const p = particles[i];
      ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    // Floating text popups
    ctx.textAlign = 'center';
    ctx.font = '800 18px -apple-system, BlinkMacSystemFont, sans-serif';
    for (let i = 0; i < popups.length; i++) {
      const pop = popups[i];
      ctx.globalAlpha = Math.max(0, pop.life / pop.maxLife);
      ctx.fillStyle = pop.color;
      ctx.fillText(pop.text, pop.x, pop.y);
    }
    ctx.globalAlpha = 1;

    ctx.restore();

    drawDragGuide();
  }

  function loop(ts) {
    if (!lastFrameTime) lastFrameTime = ts;
    const dt = Math.min(0.05, Math.max(0, (ts - lastFrameTime) / 1000));
    lastFrameTime = ts;

    update(dt);
    render();
    window.requestAnimationFrame(loop);
  }

  // --- Input Events ---

  canvas.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    unlockAudio();
    if (gameMode !== 'playing') return;
    drag.active = true;
    drag.pointerId = e.pointerId;
    drag.startX = e.clientX;
    drag.startY = e.clientY;
    drag.curX = e.clientX;
    drag.curY = e.clientY;
    if (canvas.setPointerCapture) {
      try {
        canvas.setPointerCapture(e.pointerId);
      } catch (_) {}
    }
  });

  canvas.addEventListener('pointermove', (e) => {
    if (!drag.active || e.pointerId !== drag.pointerId) return;
    e.preventDefault();
    drag.curX = e.clientX;
    drag.curY = e.clientY;
  });

  function endDrag(e) {
    if (!drag.active || e.pointerId !== drag.pointerId) return;
    drag.active = false;
    drag.pointerId = null;
  }

  canvas.addEventListener('pointerup', endDrag);
  canvas.addEventListener('pointercancel', endDrag);

  window.addEventListener('keydown', (e) => {
    keys.add(e.code);
  });
  window.addEventListener('keyup', (e) => {
    keys.delete(e.code);
  });

  startBtn.addEventListener('click', startRound);
  retryBtn.addEventListener('click', startRound);

  window.addEventListener('resize', resize);
  document.addEventListener('gesturestart', (e) => e.preventDefault(), { passive: false });

  // --- Boot ---

  resize();
  resetRound();
  window.requestAnimationFrame(loop);
})();
