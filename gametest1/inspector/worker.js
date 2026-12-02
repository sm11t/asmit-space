/**
 * Math inspector worker. Two jobs, both off the main thread:
 *
 *   enumerate   evaluate every book id of a mode, one at a time, with the rules
 *               engine (idToStops + playOutcome). Returns the whole payout
 *               distribution as integer counts.
 *   mc          draw N uniform book ids the way the RGS does (rejection-sampled
 *               crypto random, lookup by id) and report the running payout sum.
 *
 * Each job works in chunks and yields between them, so a newer request of the
 * same kind cancels the one in flight.
 */
import { OUTCOMES, idToStops, playOutcome, enumerate } from '../play/js/engine.js';

const ENUM_CHUNK = 40_000;
const MC_POST_EVERY = 250_000;
const SAMPLE_SIZE = 24; // example ids kept per category, for the book explorer
const TOP_LIMIT = 200;

let enumRun = 0;
let mcRun = 0;

/** mode -> Float64Array of payouts, index = id - 1. Filled by the enumeration. */
const tables = new Map();

const pause = () => new Promise((resolve) => setTimeout(resolve, 0));

async function evaluateMode(mode, isCurrent, onProgress) {
  const table = new Float64Array(OUTCOMES);
  const dist = new Map();
  const top = [];
  const lose = [];
  const multi = [];
  let max = -1;
  let loseSeen = 0;
  let multiSeen = 0;

  for (let start = 1; start <= OUTCOMES; start += ENUM_CHUNK) {
    const end = Math.min(OUTCOMES, start + ENUM_CHUNK - 1);
    for (let id = start; id <= end; id++) {
      const { stops, dialStop } = idToStops(id);
      const o = playOutcome(mode, stops, dialStop);
      const p = o.payout;
      table[id - 1] = p;
      dist.set(p, (dist.get(p) || 0) + 1);

      if (p > max) { max = p; top.length = 0; }
      if (p === max && top.length < TOP_LIMIT) top.push(id);
      if (p === 0) {
        // Reservoir sample, so the examples are spread over the whole id range.
        loseSeen++;
        if (lose.length < SAMPLE_SIZE) lose.push(id);
        else { const j = Math.floor(Math.random() * loseSeen); if (j < SAMPLE_SIZE) lose[j] = id; }
      }
      if (o.wins.length > 1) {
        multiSeen++;
        if (multi.length < SAMPLE_SIZE) multi.push(id);
        else { const j = Math.floor(Math.random() * multiSeen); if (j < SAMPLE_SIZE) multi[j] = id; }
      }
    }
    onProgress(end);
    await pause();
    if (!isCurrent()) return null;
  }
  return { table, dist, examples: { top, lose, multi } };
}

async function runEnumeration(run, modes) {
  const isCurrent = () => run === enumRun;
  const t0 = performance.now();
  for (const mode of modes) {
    const tm = performance.now();
    const result = await evaluateMode(mode, isCurrent, (done) => {
      postMessage({ type: 'enum-progress', run, mode, done, total: OUTCOMES });
    });
    if (!result) return;
    const ms = performance.now() - tm;
    tables.set(mode, result.table);

    // Second opinion: the engine's own enumerate(), which walks the reel cycle
    // once and multiplies by the dial instead of visiting every id.
    const ts = performance.now();
    const shortcut = enumerate(mode);
    const shortcutMs = performance.now() - ts;
    let same = shortcut.size === result.dist.size;
    if (same) for (const [p, n] of result.dist) if (shortcut.get(p) !== n) { same = false; break; }

    postMessage({
      type: 'enum-mode',
      run,
      mode,
      ms,
      dist: [...result.dist.entries()].sort((a, b) => a[0] - b[0]),
      examples: result.examples,
      shortcut: { same, ms: shortcutMs },
    });
  }
  postMessage({ type: 'enum-done', run, ms: performance.now() - t0 });
}

/** About `count` log-spaced sample sizes from `from` to `to`, ascending, ending exactly at `to`. */
function checkpoints(from, to, count) {
  const out = [];
  const a = Math.log(from);
  const b = Math.log(to);
  for (let i = 0; i <= count; i++) {
    const n = Math.round(Math.exp(a + ((b - a) * i) / count));
    if (!out.length || n > out[out.length - 1]) out.push(n);
  }
  out[out.length - 1] = to;
  return out;
}

async function runMonteCarlo(run, mode, n, from) {
  const isCurrent = () => run === mcRun;
  const t0 = performance.now();
  let table = tables.get(mode);
  if (!table) {
    const built = await evaluateMode(mode, isCurrent, () => {});
    if (!built) return;
    table = built.table;
    tables.set(mode, table);
  }

  // The RGS picks a row of the lookup table with probability proportional to
  // its weight. Every weight is 1, so that is a uniform id in 1..OUTCOMES.
  // Same method as play/js/rgs-local.js: 32 random bits, reject the top sliver
  // that would bias the modulo.
  const buf = new Uint32Array(16_384); // 65,536 bytes, the most getRandomValues gives per call
  const limit = Math.floor(0x1_0000_0000 / OUTCOMES) * OUTCOMES;
  const marks = checkpoints(Math.max(1, from), n, 240);

  let drawn = 0;
  let sum = 0;
  let hits = 0;
  let top = 0;
  let mark = 0;
  let posted = 0;
  let points = [];

  while (drawn < n) {
    crypto.getRandomValues(buf);
    for (let i = 0; i < buf.length && drawn < n; i++) {
      const v = buf[i];
      if (v >= limit) continue;
      const p = table[v % OUTCOMES]; // id = v % OUTCOMES + 1, table index = id - 1
      sum += p;
      drawn++;
      if (p > 0) hits++;
      if (p > top) top = p;
      if (drawn === marks[mark]) { points.push([drawn, sum]); mark++; }
    }
    if (drawn - posted >= MC_POST_EVERY || drawn === n) {
      posted = drawn;
      postMessage({ type: 'mc-progress', run, mode, n, drawn, sum, hits, top, points, ms: performance.now() - t0, done: drawn === n });
      points = [];
      await pause();
      if (!isCurrent()) return;
    }
  }
}

onmessage = (event) => {
  const msg = event.data;
  if (msg.type === 'enumerate') {
    enumRun = msg.run;
    runEnumeration(msg.run, msg.modes).catch((err) => postMessage({ type: 'enum-error', run: msg.run, message: String(err && err.message || err) }));
  } else if (msg.type === 'mc') {
    mcRun = msg.run;
    runMonteCarlo(msg.run, msg.mode, msg.n, msg.from).catch((err) => postMessage({ type: 'mc-error', run: msg.run, message: String(err && err.message || err) }));
  } else if (msg.type === 'mc-cancel') {
    mcRun = -1;
  }
};
