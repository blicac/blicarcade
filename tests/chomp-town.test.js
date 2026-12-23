'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const ct = require('../games/chomp-town/game.js');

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

describe('Chomp Town size-tier progression', () => {
  it('progresses cleanly across Tiers 1 to 4 as mass increases', () => {
    const t1 = ct.getTierForMass(0);
    const t2 = ct.getTierForMass(ct.SIZE_TIERS[1].minMass);
    const t3 = ct.getTierForMass(ct.SIZE_TIERS[2].minMass);
    const t4 = ct.getTierForMass(ct.SIZE_TIERS[3].minMass);

    assert.equal(t1.tier, 1);
    assert.equal(t2.tier, 2);
    assert.equal(t3.tier, 3);
    assert.equal(t4.tier, 4);

    // Eat radius and visual radius grow with each tier; camera zooms out
    assert.ok(t1.eatRadius < t2.eatRadius && t2.eatRadius < t3.eatRadius && t3.eatRadius < t4.eatRadius);
    assert.ok(t1.visualRadius < t2.visualRadius && t2.visualRadius < t3.visualRadius && t3.visualRadius < t4.visualRadius);
    assert.ok(t1.cameraZoom > t2.cameraZoom && t2.cameraZoom > t3.cameraZoom && t3.cameraZoom > t4.cameraZoom);
  });

  it('levels up the player when eating enough food via applyEat', () => {
    const player = ct.createPlayer(800, 800);
    assert.equal(player.tier, 1);

    const slice = ct.EDIBLE_CATALOG.find((e) => e.kind === 'slice');
    let leveledUp = false;
    for (let i = 0; i < 20; i++) {
      const res = ct.applyEat(player, slice, null);
      if (res.leveledUp) {
        leveledUp = true;
        assert.equal(res.newTier, 2);
        break;
      }
    }
    assert.equal(leveledUp, true);
    assert.equal(player.tier, 2);
    assert.equal(player.eatRadius, ct.SIZE_TIERS[1].eatRadius);
  });
});

describe('Chomp Town eat-eligibility checks', () => {
  it('allows eating items at or below eatRadius and rejects larger items', () => {
    const player = ct.createPlayer(800, 800);
    const berry = ct.EDIBLE_CATALOG.find((e) => e.kind === 'berry');
    const apple = ct.EDIBLE_CATALOG.find((e) => e.kind === 'apple');
    const truck = ct.EDIBLE_CATALOG.find((e) => e.kind === 'truck');

    // Tier 1 can eat berries, not apples or food trucks
    assert.equal(ct.canEatItem(player, berry), true);
    assert.equal(ct.canEatItem(player, apple), false);
    assert.equal(ct.canEatItem(player, truck), false);

    // Grow to Tier 2: can now eat apples, still not food trucks
    const t2 = ct.getTierForMass(ct.SIZE_TIERS[1].minMass);
    player.eatRadius = t2.eatRadius;
    assert.equal(ct.canEatItem(player, apple), true);
    assert.equal(ct.canEatItem(player, truck), false);

    // Grow to Tier 4: can eat giant food trucks and pavilions
    const t4 = ct.getTierForMass(ct.SIZE_TIERS[3].minMass);
    player.eatRadius = t4.eatRadius;
    assert.equal(ct.canEatItem(player, truck), true);
    const pavilion = ct.EDIBLE_CATALOG.find((e) => e.kind === 'pavilion');
    assert.equal(ct.canEatItem(player, pavilion), true);
  });
});

describe('Chomp Town scoring and craving multipliers', () => {
  it('applies 2x craving multiplier only when item category matches active craving', () => {
    const fruitCraving = ct.CRAVINGS.find((c) => c.id === 'fruit');
    const veggieCraving = ct.CRAVINGS.find((c) => c.id === 'veggie');
    const apple = ct.EDIBLE_CATALOG.find((e) => e.kind === 'apple');
    const carrot = ct.EDIBLE_CATALOG.find((e) => e.kind === 'carrot');

    const matched = ct.calculateItemScore(apple, fruitCraving);
    assert.deepEqual(matched, {
      points: apple.points * 2,
      isCravingMatch: true,
      multiplier: 2
    });

    const unmatched = ct.calculateItemScore(apple, veggieCraving);
    assert.deepEqual(unmatched, {
      points: apple.points,
      isCravingMatch: false,
      multiplier: 1
    });

    const veggieMatch = ct.calculateItemScore(carrot, veggieCraving);
    assert.deepEqual(veggieMatch, {
      points: carrot.points * 2,
      isCravingMatch: true,
      multiplier: 2
    });
  });
});

describe('Chomp Town high-score persistence', () => {
  it('saves and loads chompTown_best in localStorage only when beaten', () => {
    const storage = createMemoryStorage();
    assert.equal(ct.BEST_KEY, 'chompTown_best');
    assert.equal(ct.loadBestScore(storage), 0);

    assert.deepEqual(ct.saveBestScore(storage, 420), { best: 420, isNewBest: true });
    assert.deepEqual(ct.saveBestScore(storage, 300), { best: 420, isNewBest: false });
    assert.deepEqual(ct.saveBestScore(storage, 950), { best: 950, isNewBest: true });
    assert.equal(ct.loadBestScore(storage), 950);
  });
});
