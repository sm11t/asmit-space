/**
 * Vault Tumblers — rules engine. The single source of truth for the game's math.
 *
 * Pure functions, no dependencies. The same file runs in three places:
 *   - math/build.mjs      enumerates every outcome and writes the Stake Engine publish files
 *   - play/js/rgs-local.js  the in-browser stand-in for the RGS (demo and replay)
 *   - the math inspector  re-derives every published number in the browser
 *
 * THE MODEL
 * Three reels of 40 stops and a multiplier dial of 15 stops. A round is one stop
 * per reel and one dial stop. Every combination is equally likely, so a mode has
 * exactly 40 x 40 x 40 x 15 = 960,000 outcomes and the lookup table lists each
 * one once, with weight 1. Nothing is sampled: RTP is an exact fraction.
 *
 * All amounts are integers in hundredths of the base bet (100 = 1x), which is the
 * unit Stake Engine uses for payoutMultiplier in books and lookup tables.
 */

export const GAME = Object.freeze({
  id: 'vault-tumblers',
  name: 'Vault Tumblers',
  mathVersion: '1.0.0',
});

export const SYMBOLS = Object.freeze(['W', 'H1', 'H2', 'H3', 'H4', 'L1', 'L2', 'L3', 'L4']);
export const WILD = 'W';

/** What each symbol is in the theme. Art is swapped by id, never by name. */
export const SYMBOL_INFO = Object.freeze({
  W: { name: 'Master Key', tier: 'wild' },
  H1: { name: 'Diamond', tier: 'high' },
  H2: { name: 'Gold Bar', tier: 'high' },
  H3: { name: 'Ruby', tier: 'high' },
  H4: { name: 'Emerald', tier: 'high' },
  L1: { name: 'Crown Coin', tier: 'low' },
  L2: { name: 'Pocket Watch', tier: 'low' },
  L3: { name: 'Signet Ring', tier: 'low' },
  L4: { name: 'Padlock', tier: 'low' },
});

/**
 * Pay for three matching symbols on one line, in hundredths of the base bet.
 * A wild stands in for any symbol. Three wilds pay the W row.
 */
export const PAYTABLE = Object.freeze({
  W: 20000,
  H1: 5000,
  H2: 2000,
  H3: 800,
  H4: 400,
  L1: 200,
  L2: 100,
  L3: 40,
  L4: 20,
});

const strip = (s) => Object.freeze(s.trim().split(/\s+/));

/** Reel strips, top to bottom. A stop s shows strip[s], strip[s+1], strip[s+2] (wrapping). */
export const REELS = Object.freeze([
  strip('L4 L1 L4 L4 L2 H1 L4 L3 L3 L1 L4 H2 H3 H2 H2 L1 L3 L3 L4 L4 L2 H4 L4 L3 L4 L3 H4 L4 H4 W L4 L3 H3 L1 L3 L2 L4 L4 L1 L3'),
  strip('L4 L1 H4 H4 H3 L4 L1 L3 H3 L4 L1 L4 L1 L4 L4 L1 L4 L2 L3 L3 L2 W L2 L1 L3 L4 L3 H2 L4 L4 L1 L1 L1 H1 L1 L4 L3 L4 L1 L1'),
  strip('L4 L2 L2 L4 L3 H4 L4 L4 L3 L3 L4 L2 H3 L4 L3 H4 L4 L3 L4 L3 L1 L1 L4 L3 H2 L1 L4 L4 L4 L4 H3 L3 H1 L4 L3 W L1 L3 L4 L1'),
]);

/** The multiplier dial. One stop is drawn each round; it multiplies the total line win. */
export const DIAL = Object.freeze([1, 1, 1, 1, 1, 1, 2, 2, 2, 2, 3, 3, 5, 10, 25]);

export const ROWS = 3;

/** Paylines as the row index on reel 1, 2, 3. Row 0 is the top. */
export const LINES = Object.freeze([
  Object.freeze([0, 0, 0]),
  Object.freeze([1, 1, 1]),
  Object.freeze([2, 2, 2]),
  Object.freeze([0, 1, 2]),
  Object.freeze([2, 1, 0]),
]);

/**
 * Bet modes. cost is the multiple of the base bet the round costs.
 * wildReels lists reels (0-based) whose three visible symbols all turn wild.
 */
export const MODES = Object.freeze({
  base: Object.freeze({ name: 'base', title: 'Base Game', cost: 1, wildReels: Object.freeze([]) }),
  key: Object.freeze({ name: 'key', title: 'Master Key', cost: 10, wildReels: Object.freeze([1]) }),
});

export const MODE_NAMES = Object.freeze(Object.keys(MODES));

export const REEL_LENGTHS = Object.freeze(REELS.map((r) => r.length));
export const DIAL_LENGTH = DIAL.length;

/** Outcomes per mode. Each has weight 1 in the lookup table. */
export const OUTCOMES = REEL_LENGTHS.reduce((a, b) => a * b, 1) * DIAL_LENGTH;

/** Look a mode up by name, ignoring case (the RGS is sent 'BASE', files say 'base'). */
export function getMode(name) {
  const mode = MODES[String(name).toLowerCase()];
  if (!mode) throw new Error(`Unknown bet mode: ${name}`);
  return mode;
}

/**
 * Book ids run 1..OUTCOMES. The id is a mixed-radix number over the four stops:
 *   id - 1 = s1 + 40*s2 + 1600*s3 + 64000*dialStop
 */
export function idToStops(id) {
  if (!Number.isInteger(id) || id < 1 || id > OUTCOMES) throw new Error(`Book id out of range: ${id}`);
  let n = id - 1;
  const stops = [];
  for (const len of REEL_LENGTHS) {
    stops.push(n % len);
    n = Math.floor(n / len);
  }
  return { stops, dialStop: n };
}

export function stopsToId(stops, dialStop) {
  let id = 0;
  let scale = 1;
  for (let r = 0; r < REELS.length; r++) {
    id += stops[r] * scale;
    scale *= REEL_LENGTHS[r];
  }
  return id + dialStop * scale + 1;
}

/** The 3x3 board for a set of stops, as board[reel][row]. */
export function boardAt(stops) {
  return REELS.map((reel, r) => {
    const col = [];
    for (let row = 0; row < ROWS; row++) col.push(reel[(stops[r] + row) % reel.length]);
    return col;
  });
}

/** Pay for one line of three symbols: { symbol, amount }, or null when the line loses. */
export function evaluateLine(a, b, c) {
  let symbol = null;
  for (const s of [a, b, c]) {
    if (s === WILD) continue;
    if (symbol === null) symbol = s;
    else if (symbol !== s) return null;
  }
  if (symbol === null) symbol = WILD;
  return { symbol, amount: PAYTABLE[symbol] };
}

/** All winning lines on a board. */
export function evaluateBoard(board) {
  const wins = [];
  LINES.forEach((line, i) => {
    const hit = evaluateLine(board[0][line[0]], board[1][line[1]], board[2][line[2]]);
    if (hit) {
      wins.push({
        line: i + 1,
        symbol: hit.symbol,
        positions: line.map((row, reel) => [reel, row]),
        amount: hit.amount,
      });
    }
  });
  return wins;
}

/**
 * Play one outcome. Returns everything about the round; toBook() turns it into
 * the published book.
 */
export function playOutcome(modeName, stops, dialStop) {
  const mode = getMode(modeName);
  const landed = boardAt(stops);
  const board = landed.map((col, r) => (mode.wildReels.includes(r) ? col.map(() => WILD) : col.slice()));
  const wins = evaluateBoard(board);
  const lineTotal = wins.reduce((sum, w) => sum + w.amount, 0);
  const multiplier = DIAL[dialStop];
  return {
    mode: mode.name,
    stops: stops.slice(),
    dialStop,
    landed,
    board,
    wins,
    lineTotal,
    multiplier,
    payout: lineTotal * multiplier,
  };
}

/** Payout only, without building the board objects. Used for enumeration. */
export function payoutAt(modeName, stops, dialStop) {
  return playOutcome(modeName, stops, dialStop).payout;
}

/**
 * The book for an outcome, in the shape Stake Engine publishes:
 *   { id, payoutMultiplier, events: [...] }
 *
 * Events, in the order the client plays them:
 *   reveal      the stops, the dial stop and the board as it lands
 *   keyUnlock   Master Key mode only: the reels that turn wild and the board after
 *   lineWins    present when at least one line wins
 *   dial        present when at least one line wins: multiplier applied to lineTotal
 *   finalWin    always last; amount equals payoutMultiplier
 */
export function toBook(modeName, id) {
  const { stops, dialStop } = idToStops(id);
  const o = playOutcome(modeName, stops, dialStop);
  const events = [];
  const push = (e) => events.push({ index: events.length, ...e });

  push({
    type: 'reveal',
    mode: o.mode,
    stops: o.stops,
    dialStop: o.dialStop,
    dialMultiplier: o.multiplier,
    board: o.landed,
  });
  const wildReels = getMode(modeName).wildReels;
  if (wildReels.length) push({ type: 'keyUnlock', reels: wildReels.slice(), board: o.board });
  if (o.wins.length) {
    push({ type: 'lineWins', wins: o.wins, lineTotal: o.lineTotal });
    push({ type: 'dial', multiplier: o.multiplier, lineTotal: o.lineTotal, amount: o.payout });
  }
  push({ type: 'finalWin', amount: o.payout });

  return { id, payoutMultiplier: o.payout, events };
}

/* ------------------------------------------------------------------ *
 * Exact statistics
 * ------------------------------------------------------------------ */

/**
 * Enumerate every outcome of a mode. Returns a Map of payout -> number of books.
 * This is the whole win distribution, exactly.
 */
export function enumerate(modeName) {
  const mode = getMode(modeName);
  const [L1, L2, L3] = REEL_LENGTHS;
  const lineTotals = new Map();
  const wild = mode.wildReels;
  const col = (r, s) => {
    const reel = REELS[r];
    const out = [reel[s], reel[(s + 1) % reel.length], reel[(s + 2) % reel.length]];
    return wild.includes(r) ? [WILD, WILD, WILD] : out;
  };
  const cols = [0, 1, 2].map((r) => Array.from({ length: REEL_LENGTHS[r] }, (_, s) => col(r, s)));
  for (let i = 0; i < L1; i++) {
    for (let j = 0; j < L2; j++) {
      for (let k = 0; k < L3; k++) {
        let total = 0;
        for (const line of LINES) {
          const hit = evaluateLine(cols[0][i][line[0]], cols[1][j][line[1]], cols[2][k][line[2]]);
          if (hit) total += hit.amount;
        }
        lineTotals.set(total, (lineTotals.get(total) || 0) + 1);
      }
    }
  }
  const dist = new Map();
  for (const [total, n] of lineTotals) {
    for (const m of DIAL) dist.set(total * m, (dist.get(total * m) || 0) + n);
  }
  return dist;
}

function gcd(a, b) {
  while (b) [a, b] = [b, a % b];
  return a;
}

/** Summary statistics of a payout distribution, relative to the mode's cost. */
export function summarize(modeName, dist = enumerate(modeName)) {
  const { cost } = getMode(modeName);
  let books = 0;
  let sum = 0;
  let sumSq = 0;
  let hits = 0;
  let max = 0;
  for (const [payout, n] of dist) {
    books += n;
    sum += payout * n;
    sumSq += payout * payout * n;
    if (payout > 0) hits += n;
    if (payout > max) max = payout;
  }
  const mean = sum / books / 100;
  const variance = sumSq / books / 1e4 - mean * mean;
  const den = books * 100 * cost;
  const g = gcd(sum, den);
  return {
    mode: modeName,
    cost,
    books,
    totalPayout: sum,
    rtp: sum / den,
    rtpFraction: [sum / g, den / g],
    hitRate: hits / books,
    winningBooks: hits,
    stdDev: Math.sqrt(variance) / cost,
    maxWin: max / 100,
    maxWinBooks: dist.get(max),
    distinctPayouts: dist.size,
  };
}

/**
 * RTP from symbol counts alone, with no enumeration.
 *
 * Every payline reads one symbol from each reel, and the stops are independent
 * and uniform, so each line's three symbols are independent draws from the three
 * strips. By linearity of expectation the lines add, and the dial is independent
 * of the reels, so:
 *
 *   RTP = lines x mean(dial) x sum over symbols of pay x P(line shows that symbol) / cost
 *
 * This must equal summarize().rtp exactly. It is a second, independent route to
 * the same number.
 */
export function closedFormRtp(modeName) {
  const mode = getMode(modeName);
  const count = (r, s) => (mode.wildReels.includes(r) ? (s === WILD ? REEL_LENGTHS[r] : 0) : REELS[r].filter((x) => x === s).length);
  const cycle = REEL_LENGTHS.reduce((a, b) => a * b, 1);
  const wildWays = [0, 1, 2].reduce((p, r) => p * count(r, WILD), 1);
  const rows = [];
  let expected = 0; // numerator over `cycle`, in hundredths, for one line
  for (const s of SYMBOLS) {
    const ways = s === WILD ? wildWays : [0, 1, 2].reduce((p, r) => p * (count(r, s) + count(r, WILD)), 1) - wildWays;
    rows.push({ symbol: s, ways, pay: PAYTABLE[s], contribution: ways * PAYTABLE[s] });
    expected += ways * PAYTABLE[s];
  }
  const dialSum = DIAL.reduce((a, b) => a + b, 0);
  const num = LINES.length * dialSum * expected;
  const den = cycle * DIAL_LENGTH * 100 * mode.cost;
  const g = gcd(num, den);
  return { rows, cycle, dialSum, lines: LINES.length, rtp: num / den, rtpFraction: [num / g, den / g] };
}
