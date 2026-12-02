// node --test gametest1/math/test/
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MODES, MODE_NAMES, OUTCOMES, REELS, DIAL, PAYTABLE, LINES, SYMBOLS, WILD, REEL_LENGTHS,
  idToStops, stopsToId, boardAt, evaluateLine, evaluateBoard, playOutcome, toBook,
  enumerate, summarize, closedFormRtp, getMode,
} from '../../play/js/engine.js';
import { submissionChecks, riskChecks, SUBMISSION_LIMITS } from '../checks.mjs';

test('the model is the size the docs say it is', () => {
  assert.deepEqual(REEL_LENGTHS, [40, 40, 40]);
  assert.equal(DIAL.length, 15);
  assert.equal(OUTCOMES, 960_000);
  assert.equal(LINES.length, 5);
});

test('every reel carries every symbol and exactly one wild', () => {
  REELS.forEach((reel, r) => {
    for (const s of SYMBOLS) assert.ok(reel.includes(s), `reel ${r + 1} has no ${s}`);
    assert.equal(reel.filter((s) => s === WILD).length, 1, `reel ${r + 1} wild count`);
    for (const s of reel) assert.ok(SYMBOLS.includes(s), `unknown symbol ${s}`);
  });
});

test('pays are whole steps of 0.10x and rise with the symbol tier', () => {
  const pays = SYMBOLS.map((s) => PAYTABLE[s]);
  for (const p of pays) assert.equal(p % 10, 0);
  for (let i = 1; i < pays.length; i++) assert.ok(pays[i - 1] > pays[i]);
});

test('book ids and stops map one to one', () => {
  const seen = new Uint8Array(OUTCOMES + 1);
  for (let id = 1; id <= OUTCOMES; id++) {
    const { stops, dialStop } = idToStops(id);
    assert.equal(stopsToId(stops, dialStop), id);
    seen[id] = 1;
  }
  assert.equal(seen.reduce((a, b) => a + b, 0), OUTCOMES);
  assert.throws(() => idToStops(0));
  assert.throws(() => idToStops(OUTCOMES + 1));
  assert.throws(() => idToStops(1.5));
});

test('line evaluation: matches, wild substitution, all wilds', () => {
  assert.deepEqual(evaluateLine('L4', 'L4', 'L4'), { symbol: 'L4', amount: PAYTABLE.L4 });
  assert.deepEqual(evaluateLine('W', 'H1', 'H1'), { symbol: 'H1', amount: PAYTABLE.H1 });
  assert.deepEqual(evaluateLine('H2', 'W', 'W'), { symbol: 'H2', amount: PAYTABLE.H2 });
  assert.deepEqual(evaluateLine('W', 'W', 'W'), { symbol: 'W', amount: PAYTABLE.W });
  assert.equal(evaluateLine('L4', 'L4', 'L3'), null);
  assert.equal(evaluateLine('W', 'L4', 'L3'), null);
});

test('the board wraps around the end of a strip', () => {
  const last = REEL_LENGTHS[0] - 1;
  const board = boardAt([last, 0, 0]);
  assert.deepEqual(board[0], [REELS[0][last], REELS[0][0], REELS[0][1]]);
});

test('a round pays the sum of its lines times the dial', () => {
  for (const modeName of MODE_NAMES) {
    for (let id = 1; id <= OUTCOMES; id += 997) {
      const { stops, dialStop } = idToStops(id);
      const o = playOutcome(modeName, stops, dialStop);
      const lines = evaluateBoard(o.board).reduce((a, w) => a + w.amount, 0);
      assert.equal(o.payout, lines * DIAL[dialStop]);
    }
  }
});

test('Master Key mode turns the centre reel wild and leaves the others alone', () => {
  const o = playOutcome('key', [3, 7, 11], 0);
  assert.deepEqual(o.board[1], [WILD, WILD, WILD]);
  assert.deepEqual(o.board[0], o.landed[0]);
  assert.deepEqual(o.board[2], o.landed[2]);
  assert.equal(getMode('KEY'), MODES.key);
});

test('books have the required shape and agree with themselves', () => {
  for (const modeName of MODE_NAMES) {
    for (let id = 1; id <= OUTCOMES; id += 499) {
      const book = toBook(modeName, id);
      assert.equal(book.id, id);
      assert.ok(Number.isInteger(book.payoutMultiplier) && book.payoutMultiplier >= 0);
      assert.equal(book.payoutMultiplier % 10, 0);
      book.events.forEach((e, i) => assert.equal(e.index, i));
      const types = book.events.map((e) => e.type);
      assert.equal(types[0], 'reveal');
      assert.equal(types.at(-1), 'finalWin');
      assert.equal(book.events.at(-1).amount, book.payoutMultiplier);
      assert.equal(types.includes('keyUnlock'), modeName === 'key');
      const lw = book.events.find((e) => e.type === 'lineWins');
      const dial = book.events.find((e) => e.type === 'dial');
      if (book.payoutMultiplier > 0) {
        assert.equal(lw.wins.reduce((a, w) => a + w.amount, 0), lw.lineTotal);
        assert.equal(dial.lineTotal * dial.multiplier, book.payoutMultiplier);
        assert.equal(dial.multiplier, book.events[0].dialMultiplier);
      } else {
        assert.equal(lw, undefined);
        assert.equal(dial, undefined);
      }
    }
  }
});

test('RTP from symbol counts equals RTP from enumerating every outcome', () => {
  for (const modeName of MODE_NAMES) {
    const enumerated = summarize(modeName);
    const closed = closedFormRtp(modeName);
    assert.deepEqual(closed.rtpFraction, enumerated.rtpFraction, modeName);
  }
});

test('the math passes Stake Engine submission and risk checks', () => {
  const stats = MODE_NAMES.map((m) => {
    const dist = enumerate(m);
    return { ...summarize(m, dist), distribution: [...dist.entries()].sort((a, b) => a[0] - b[0]) };
  });
  const checks = submissionChecks(stats);
  assert.deepEqual(checks.issues, []);
  for (const s of stats) {
    assert.equal(s.books, OUTCOMES);
    assert.ok(s.rtp >= SUBMISSION_LIMITS.minRtp && s.rtp <= SUBMISSION_LIMITS.maxRtp);
    for (const r of riskChecks(s.distribution, s.cost)) assert.ok(r.pass, `${s.mode}: ${r.check} / ${r.measure} = ${r.value}`);
    assert.ok(s.hitRate > 1 / 20, 'hit rate better than 1 in 20');
    assert.ok(s.maxWinBooks / s.books > 1e-7, 'top win more often than 1 in 10,000,000');
  }
});

test('the base game top win is exactly 5,000x', () => {
  assert.equal(summarize('base').maxWin, 5000);
});
