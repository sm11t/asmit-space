import { test } from 'node:test';
import assert from 'node:assert/strict';
import { betLevels, defaultBet, stepBet } from '../js/bets.js';

const M = 1_000_000;

test('uses config.betLevels, sorted, with min and max reachable', () => {
  const config = { minBet: 0.1 * M, maxBet: 100 * M, stepBet: 0.1 * M, defaultBetLevel: M, betLevels: [M, 0.1 * M, 100 * M, 5 * M, 5 * M] };
  const levels = betLevels(config);
  assert.deepEqual(levels, [0.1 * M, M, 5 * M, 100 * M]);
  assert.equal(levels[0], config.minBet);
  assert.equal(levels[levels.length - 1], config.maxBet);
  assert.equal(defaultBet(levels, config), M);
});

test('offers every level the RGS lists, even one off the step', () => {
  const levels = betLevels({ minBet: 0.1 * M, maxBet: 10 * M, stepBet: 0.1 * M, defaultBetLevel: 0.25 * M, betLevels: [0.1 * M, 0.25 * M, 0.5 * M, 0.75 * M, M, 10 * M] });
  assert.deepEqual(levels, [0.1 * M, 0.25 * M, 0.5 * M, 0.75 * M, M, 10 * M]);
  assert.equal(defaultBet(levels, { defaultBetLevel: 0.25 * M }), 0.25 * M);
});

test('ignores entries that are not amounts', () => {
  assert.deepEqual(betLevels({ betLevels: [M, 0, -M, 'x', null, 2 * M] }), [M, 2 * M]);
});

test('builds a ladder when the RGS sends no list', () => {
  assert.deepEqual(betLevels({ minBet: M, maxBet: 5 * M, stepBet: M }), [M, 2 * M, 3 * M, 4 * M, 5 * M]);
  const long = betLevels({ minBet: 0.1 * M, maxBet: 1000 * M, stepBet: 0.1 * M });
  assert.equal(long[0], 0.1 * M);
  assert.equal(long[long.length - 1], 1000 * M);
  assert.ok(long.length <= 40);
  for (const level of long) assert.equal(level % (0.1 * M), 0);
});

test('the default falls back to the nearest level', () => {
  assert.equal(defaultBet([M, 2 * M, 5 * M], { defaultBetLevel: 3 * M }), 2 * M);
  assert.equal(defaultBet([M, 2 * M, 5 * M], {}), M);
  assert.equal(defaultBet([], { defaultBetLevel: M }), 0);
});

test('stepping stops at both ends', () => {
  const levels = [M, 2 * M, 5 * M];
  assert.equal(stepBet(levels, M, -1), M);
  assert.equal(stepBet(levels, M, 1), 2 * M);
  assert.equal(stepBet(levels, 5 * M, 1), 5 * M);
  assert.equal(stepBet(levels, 5 * M, -1), 2 * M);
});
