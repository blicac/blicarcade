'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const pg = require('../games/paper-glide/game.js');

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

describe('Paper Glide 3-tier MODES configuration', () => {
  it('defines distinct Easy, Medium, and Hard configs with expected progression', () => {
    const { easy, medium, hard } = pg.MODES;

    assert.equal(easy.hearts, 3);
    assert.equal(medium.hearts, 2);
    assert.equal(hard.hearts, 1);

    // Gravity and base speed increase from Easy -> Medium -> Hard
    assert.ok(easy.gravity < medium.gravity && medium.gravity < hard.gravity);
    assert.ok(easy.baseScrollSpeed < medium.baseScrollSpeed && medium.baseScrollSpeed < hard.baseScrollSpeed);

    // Gaps narrow and hitbox insets tighten from Easy -> Medium -> Hard
    assert.ok(easy.gapHeight > medium.gapHeight && medium.gapHeight > hard.gapHeight);
    assert.ok(easy.rectInset > medium.rectInset && medium.rectInset > hard.rectInset);
    assert.ok(easy.rainbowInset > medium.rainbowInset && medium.rainbowInset > hard.rainbowInset);

    // Medium has more rainbow arcs in its pattern than Easy
    const easyRainbows = easy.pattern.filter((t) => t === 'rainbow').length / easy.pattern.length;
    const medRainbows = medium.pattern.filter((t) => t === 'rainbow').length / medium.pattern.length;
    assert.ok(medRainbows > easyRainbows);

    // Only Hard has moving gates and speed ramp
    assert.equal(easy.movingGateChance, 0);
    assert.equal(medium.movingGateChance, 0);
    assert.ok(hard.movingGateChance > 0);
    assert.ok(hard.speedRampPerScore > 0);
    assert.ok(hard.maxScrollSpeed > hard.baseScrollSpeed);
  });

  it('ramps scroll speed in Hard mode and caps cleanly at maxScrollSpeed', () => {
    const { easy, medium, hard } = pg.MODES;

    // Easy and Medium remain constant regardless of score
    assert.equal(pg.getScrollSpeed(easy, 0), easy.baseScrollSpeed);
    assert.equal(pg.getScrollSpeed(easy, 50), easy.baseScrollSpeed);
    assert.equal(pg.getScrollSpeed(medium, 0), medium.baseScrollSpeed);
    assert.equal(pg.getScrollSpeed(medium, 50), medium.baseScrollSpeed);

    // Hard ramps up gradually and stops at maxScrollSpeed
    const speed0 = pg.getScrollSpeed(hard, 0);
    const speed5 = pg.getScrollSpeed(hard, 5);
    const speed10 = pg.getScrollSpeed(hard, 10);
    const speedHuge = pg.getScrollSpeed(hard, 999);

    assert.equal(speed0, hard.baseScrollSpeed);
    assert.ok(speed5 > speed0);
    assert.ok(speed10 > speed5);
    assert.equal(speedHuge, hard.maxScrollSpeed);
  });
});

describe('Paper Glide moving gates and obstacle collisions', () => {
  it('moves cloud gates vertically in Hard mode within safe screen bounds and keeps constant gap', () => {
    const hard = pg.MODES.hard;
    const gate = pg.createObstacle('cloud', 400, pg.WORLD_HEIGHT, hard, () => 0.5, { moving: true });

    assert.equal(gate.moving, true);
    const initialX = gate.x;
    const initialGapTop = gate.gapTop;

    let minSeen = gate.gapTop;
    let maxSeen = gate.gapBottom;
    for (let step = 0; step < 40; step++) {
      pg.updateObstacle(gate, 0.1, hard.baseScrollSpeed);
      assert.ok(Math.abs(gate.gapBottom - gate.gapTop - hard.gapHeight) < 1e-6);
      minSeen = Math.min(minSeen, gate.gapTop);
      maxSeen = Math.max(maxSeen, gate.gapBottom);
    }

    assert.ok(gate.x < initialX);
    assert.notEqual(gate.gapTop, initialGapTop);
    assert.ok(minSeen >= hard.gapMargin - 1);
    assert.ok(maxSeen <= pg.WORLD_HEIGHT - hard.gapMargin + 1);

    // Easy and Medium never create moving gates even if forced
    const easyGate = pg.createObstacle('cloud', 400, pg.WORLD_HEIGHT, pg.MODES.easy, () => 0.5, { moving: true });
    const medGate = pg.createObstacle('cloud', 400, pg.WORLD_HEIGHT, pg.MODES.medium, () => 0.5, { moving: true });
    assert.equal(easyGate.moving, false);
    assert.equal(medGate.moving, false);
  });

  it('handles cloud, pastel, and rainbow arc collisions with mode-specific insets', () => {
    const easy = pg.MODES.easy;
    const obs = pg.createObstacle('pastel', 200, pg.WORLD_HEIGHT, easy, () => 0.5);
    const midGapY = (obs.gapTop + obs.gapBottom) / 2;

    assert.equal(
      pg.checkObstacleCollision(pg.createPlane(obs.x + obs.width / 2, midGapY, easy), obs, easy, pg.WORLD_HEIGHT),
      false
    );
    assert.equal(
      pg.checkObstacleCollision(pg.createPlane(obs.x + obs.width / 2, obs.gapTop - 30, easy), obs, easy, pg.WORLD_HEIGHT),
      true
    );

    // Rainbow arc test
    const rainbow = pg.createObstacle('rainbow', 200, pg.WORLD_HEIGHT, pg.MODES.medium, () => 0.8);
    assert.equal(rainbow.fromTop, false);

    const underPlane = pg.createPlane(rainbow.centerX, rainbow.centerY - 40, pg.MODES.medium);
    assert.equal(pg.checkObstacleCollision(underPlane, rainbow, pg.MODES.medium, pg.WORLD_HEIGHT), false);

    const midBandRadius = (rainbow.innerRadius + rainbow.outerRadius) / 2;
    const hitPlane = pg.createPlane(rainbow.centerX, rainbow.centerY - midBandRadius, pg.MODES.medium);
    assert.equal(pg.checkObstacleCollision(hitPlane, rainbow, pg.MODES.medium, pg.WORLD_HEIGHT), true);
  });
});

describe('Paper Glide heart and life transitions per level', () => {
  it('Easy starts with 3 hearts and recovers twice with invulnerability before game over', () => {
    const life = pg.createLifeState(pg.MODES.easy);
    const plane = pg.createPlane(100, 480, pg.MODES.easy);
    assert.equal(life.hearts, 3);

    const hit1 = pg.applyHit(life, plane, pg.WORLD_HEIGHT);
    assert.deepEqual(hit1, { gameOver: false, recovered: true, ignored: false });
    assert.equal(life.hearts, 2);
    assert.equal(life.invulnTimer, pg.INVULN_DURATION);

    // Ignored during invulnerability
    const ignored = pg.applyHit(life, plane, pg.WORLD_HEIGHT);
    assert.deepEqual(ignored, { gameOver: false, recovered: false, ignored: true });

    life.invulnTimer = 0;
    const hit2 = pg.applyHit(life, plane, pg.WORLD_HEIGHT);
    assert.deepEqual(hit2, { gameOver: false, recovered: true, ignored: false });
    assert.equal(life.hearts, 1);

    life.invulnTimer = 0;
    const hit3 = pg.applyHit(life, plane, pg.WORLD_HEIGHT);
    assert.deepEqual(hit3, { gameOver: true, recovered: false, ignored: false });
    assert.equal(life.hearts, 0);
  });

  it('Medium starts with 2 hearts and recovers once before game over', () => {
    const life = pg.createLifeState(pg.MODES.medium);
    const plane = pg.createPlane(100, 320, pg.MODES.medium);
    assert.equal(life.hearts, 2);

    const hit1 = pg.applyHit(life, plane, pg.WORLD_HEIGHT);
    assert.deepEqual(hit1, { gameOver: false, recovered: true, ignored: false });
    assert.equal(life.hearts, 1);

    life.invulnTimer = 0;
    const hit2 = pg.applyHit(life, plane, pg.WORLD_HEIGHT);
    assert.deepEqual(hit2, { gameOver: true, recovered: false, ignored: false });
    assert.equal(life.hearts, 0);
  });

  it('Hard starts with 1 life and ends immediately on first hit', () => {
    const life = pg.createLifeState(pg.MODES.hard);
    const plane = pg.createPlane(100, 320, pg.MODES.hard);
    assert.equal(life.hearts, 1);

    const hit = pg.applyHit(life, plane, pg.WORLD_HEIGHT);
    assert.deepEqual(hit, { gameOver: true, recovered: false, ignored: false });
    assert.equal(life.hearts, 0);
  });
});

describe('Paper Glide scoring and per-difficulty high scores', () => {
  it('increments score once per passed obstacle and stores separate best scores per level', () => {
    const storage = createMemoryStorage();
    assert.equal(pg.bestScoreKey('easy'), 'paperGlide_best_easy');
    assert.equal(pg.bestScoreKey('medium'), 'paperGlide_best_medium');
    assert.equal(pg.bestScoreKey('hard'), 'paperGlide_best_hard');

    assert.deepEqual(pg.saveBestScore(storage, 'easy', 14), { best: 14, isNewBest: true });
    assert.deepEqual(pg.saveBestScore(storage, 'medium', 9), { best: 9, isNewBest: true });
    assert.deepEqual(pg.saveBestScore(storage, 'hard', 5), { best: 5, isNewBest: true });
    assert.deepEqual(pg.saveBestScore(storage, 'easy', 10), { best: 14, isNewBest: false });

    assert.equal(pg.loadBestScore(storage, 'easy'), 14);
    assert.equal(pg.loadBestScore(storage, 'medium'), 9);
    assert.equal(pg.loadBestScore(storage, 'hard'), 5);

    const obs = pg.createObstacle('cloud', 100, pg.WORLD_HEIGHT, pg.MODES.easy, () => 0.5);
    const plane = pg.createPlane(obs.passX + 10, 300, pg.MODES.easy);
    const first = pg.applyScoring(plane, [obs], 0);
    const second = pg.applyScoring(plane, [obs], first.score);
    assert.deepEqual(first, { score: 1, gained: 1 });
    assert.deepEqual(second, { score: 1, gained: 0 });
  });
});
