/**
 * A stand-in for the Stake Engine RGS that runs in the browser.
 *
 * It is used when the game is opened without an rgs_url (the demo on
 * asmit.space, local development, and replays opened from the math inspector).
 * It follows the real RGS contract: same endpoints, same request and response
 * bodies, same error codes, money as integers with six decimal places.
 *
 * A round is drawn the way the RGS draws one: pick a book id with probability
 * proportional to its lookup-table weight. Every weight is 1, so the id is
 * uniform over 1..960000. The book is then built by the rules engine, which is
 * the same code that wrote the published books.
 *
 * This file is not part of the Stake Engine upload. math/package.mjs leaves it out.
 */
import { OUTCOMES, getMode, toBook } from './engine.js';
import { RgsError } from './rgs.js';

const MICRO = 1_000_000;
const STORE_KEY = 'vault-tumblers.local-rgs.v1';

const BASE_LEVELS = [
  0.1, 0.2, 0.4, 0.6, 0.8, 1, 1.2, 1.4, 1.6, 1.8, 2, 3, 4, 5, 6, 7, 8, 9, 10,
  12, 14, 16, 18, 20, 25, 30, 40, 50, 75, 100,
];

/**
 * Currencies shown without decimals get bet levels 100 times larger, as the real
 * RGS gives them, so the smallest bet is a whole unit (10 yen, not 0.10 yen).
 */
const ZERO_DECIMAL = new Set(['JPY', 'KRW', 'IDR', 'VND', 'CLP']);

function configFor(currency) {
  const scale = ZERO_DECIMAL.has(currency) ? 100 : 1;
  const betLevels = BASE_LEVELS.map((x) => Math.round(x * scale * MICRO));
  return {
    gameID: 'vault-tumblers',
    minBet: betLevels[0],
    maxBet: betLevels[betLevels.length - 1],
    stepBet: betLevels[0],
    defaultBetLevel: scale * MICRO,
    betLevels,
    betModes: {},
    startingBalance: 1000 * scale * MICRO,
  };
}

class LocalRgsError extends RgsError {}

/** Uniform integer in [1, n], without modulo bias. */
function uniformId(n) {
  const buf = new Uint32Array(1);
  const limit = Math.floor(0x1_0000_0000 / n) * n;
  for (;;) {
    crypto.getRandomValues(buf);
    if (buf[0] < limit) return (buf[0] % n) + 1;
  }
}

export function createLocalRgs({ currency = 'USD', social = false, force = null, latency = 60, storage = globalThis.sessionStorage } = {}) {
  const { startingBalance, ...CONFIG } = configFor(currency);
  const load = () => {
    try {
      const saved = JSON.parse(storage?.getItem(STORE_KEY) || 'null');
      if (saved && saved.currency === currency) return saved;
    } catch { /* fall through to a fresh session */ }
    return { currency, balance: startingBalance, round: null, nextBetID: 1 };
  };
  const state = load();
  const save = () => {
    try { storage?.setItem(STORE_KEY, JSON.stringify(state)); } catch { /* storage is optional */ }
  };
  const wait = () => new Promise((r) => setTimeout(r, latency));
  const balance = () => ({ amount: state.balance, currency: state.currency });
  let authenticated = false;
  const needAuth = () => {
    if (!authenticated) throw new LocalRgsError('ERR_IS', 'Invalid session', 401);
  };

  return {
    isLocal: true,

    async authenticate() {
      await wait();
      authenticated = true;
      return {
        balance: balance(),
        config: {
          ...CONFIG,
          jurisdiction: {
            socialCasino: social,
            disabledFullscreen: false,
            disabledTurbo: false,
            disabledSuperTurbo: false,
            disabledAutoplay: false,
            disabledSlamstop: false,
            disabledSpacebar: false,
            disabledBuyFeature: false,
            displayNetPosition: false,
            displayRTP: false,
            displaySessionTimer: false,
            minimumRoundDuration: 0,
          },
        },
        round: state.round,
        meta: null,
      };
    },

    async balance() {
      await wait();
      needAuth();
      return { balance: balance() };
    },

    async play({ amount, mode }) {
      await wait();
      needAuth();
      let m;
      try { m = getMode(mode); } catch { throw new LocalRgsError('ERR_VAL', 'Unknown bet mode'); }
      if (!Number.isInteger(amount) || amount < CONFIG.minBet || amount > CONFIG.maxBet || amount % CONFIG.stepBet !== 0) {
        throw new LocalRgsError('ERR_VAL', 'Invalid bet amount');
      }
      if (state.round?.active) throw new LocalRgsError('ERR_VAL', 'A round is already active');
      const debit = amount * m.cost;
      if (debit > state.balance) throw new LocalRgsError('ERR_IPB', 'Insufficient player balance');

      const id = force ?? uniformId(OUTCOMES);
      const book = toBook(m.name, id);
      const payoutMultiplier = book.payoutMultiplier / 100;
      state.balance -= debit;
      state.round = {
        betID: state.nextBetID++,
        amount,
        payout: Math.round(amount * payoutMultiplier),
        payoutMultiplier,
        costMultiplier: m.cost,
        active: book.payoutMultiplier > 0, // a losing round is closed by the RGS straight away
        state: book.events,
        mode: m.name.toUpperCase(),
        event: null,
        bookID: id,
      };
      save();
      return { balance: balance(), round: state.round };
    },

    async endRound() {
      await wait();
      needAuth();
      if (state.round?.active) {
        state.balance += state.round.payout;
        state.round = { ...state.round, active: false };
        save();
      }
      return { balance: balance() };
    },

    async event(event) {
      await wait();
      needAuth();
      if (state.round) { state.round.event = String(event); save(); }
      return { event: String(event) };
    },

    /** GET /bet/replay/{game}/{version}/{mode}/{event}. No session needed. */
    async replay({ mode, event }) {
      await wait();
      let m;
      try { m = getMode(mode); } catch { throw new LocalRgsError('NOT_FOUND', 'Replay not found', 404); }
      const id = Number(event);
      if (!Number.isInteger(id) || id < 1 || id > OUTCOMES) throw new LocalRgsError('NOT_FOUND', 'Replay not found', 404);
      const book = toBook(m.name, id);
      return { payoutMultiplier: book.payoutMultiplier / 100, costMultiplier: m.cost, state: book.events };
    },

    /** Demo only: put the balance back to its starting value. */
    reset() {
      state.balance = startingBalance;
      state.round = null;
      save();
      return { balance: balance() };
    },
  };
}
