// The in-browser RGS stand-in must keep the books the way the real one does.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createLocalRgs } from '../../play/js/rgs-local.js';
import { RgsError, normalizeRound, MICRO } from '../../play/js/rgs.js';
import { MODES } from '../../play/js/engine.js';

const fresh = (opts = {}) => createLocalRgs({ latency: 0, storage: null, ...opts });

test('calls before authenticate are refused', async () => {
  const rgs = fresh();
  await assert.rejects(rgs.play({ amount: MICRO, mode: 'BASE' }), (e) => e instanceof RgsError && e.code === 'ERR_IS');
});

test('balance moves by exactly cost and payout over many rounds', async () => {
  const rgs = fresh();
  const auth = await rgs.authenticate();
  let balance = auth.balance.amount;
  for (let i = 0; i < 3000; i++) {
    const mode = i % 4 === 0 ? 'KEY' : 'BASE';
    const amount = auth.config.betLevels[i % 6];
    const cost = MODES[mode.toLowerCase()].cost;
    let res;
    try { res = await rgs.play({ amount, mode }); } catch (e) { assert.equal(e.code, 'ERR_IPB'); rgs.reset(); balance = auth.balance.amount; continue; }
    balance -= amount * cost;
    assert.equal(res.balance.amount, balance);
    const round = normalizeRound(res.round);
    assert.equal(round.active, round.payoutMultiplier > 0);
    assert.equal(round.costMultiplier, cost);
    if (round.active) {
      await assert.rejects(rgs.play({ amount, mode }), (e) => e.code === 'ERR_VAL');
      balance += Math.round(amount * round.payoutMultiplier);
    }
    assert.equal((await rgs.endRound()).balance.amount, balance);
  }
});

test('bad bets are refused and leave the balance alone', async () => {
  const rgs = fresh();
  const { balance, config } = await rgs.authenticate();
  for (const amount of [0, config.minBet - 1, config.maxBet + config.stepBet, config.minBet + 1, 1.5 * MICRO + 0.5]) {
    await assert.rejects(rgs.play({ amount, mode: 'BASE' }), (e) => e.code === 'ERR_VAL');
  }
  await assert.rejects(rgs.play({ amount: MICRO, mode: 'NOPE' }), (e) => e.code === 'ERR_VAL');
  assert.equal((await rgs.balance()).balance.amount, balance.amount);
});

test('a forced book is dealt, and replay returns the same round', async () => {
  const rgs = fresh({ force: 949588 });
  await rgs.authenticate();
  const { round } = await rgs.play({ amount: MICRO, mode: 'BASE' });
  assert.equal(round.payoutMultiplier, 5000);
  assert.equal(round.payout, 5000 * MICRO);
  const replay = await rgs.replay({ mode: 'base', event: '949588' });
  assert.deepEqual(replay.state, round.state);
  await assert.rejects(rgs.replay({ mode: 'base', event: '0' }), (e) => e.code === 'NOT_FOUND');
});

test('zero-decimal currencies get whole-unit bet levels', async () => {
  const { config, balance } = await fresh({ currency: 'JPY' }).authenticate();
  assert.equal(config.minBet, 10 * MICRO);
  assert.equal(balance.currency, 'JPY');
  for (const level of config.betLevels) assert.equal(level % MICRO, 0);
});
