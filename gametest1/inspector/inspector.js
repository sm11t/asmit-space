/**
 * Vault Tumblers math inspector.
 *
 * Every number on the page comes from one of three places:
 *   - the rules engine (play/js/engine.js), imported and run here
 *   - math/summary.json and math/verification.json, fetched and shown as recorded
 *   - a computation this page runs itself (the enumeration and the Monte Carlo
 *     sample run in inspector/worker.js)
 * Nothing is hardcoded: when the strips change, the page changes with them.
 */
import * as E from '../play/js/engine.js';
import { submissionChecks, riskChecks, bucketize, SUBMISSION_LIMITS, GUIDELINES } from '../math/checks.mjs';
import { bandChart, convergenceChart } from './charts.js';


const MC_SIZES = [1_000_000, 10_000_000];
const SECTIONS = ['numbers', 'model', 'rtp', 'distribution', 'checks', 'explorer', 'files', 'verification'];

/* ------------------------------------------------------------------ *
 * Small helpers
 * ------------------------------------------------------------------ */

const $ = (id) => document.getElementById(id);

function h(tag, attrs, ...kids) {
  const el = document.createElement(tag);
  if (attrs) {
    for (const [k, v] of Object.entries(attrs)) {
      if (v == null || v === false) continue;
      if (k === 'class') el.className = v;
      else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
      else el.setAttribute(k, v === true ? '' : v);
    }
  }
  for (const kid of kids.flat(Infinity)) {
    if (kid == null || kid === false) continue;
    el.append(kid.nodeType ? kid : document.createTextNode(String(kid)));
  }
  return el;
}

const fmtInt = (n) => Number(n).toLocaleString('en-US');
const fmtNum = (x, max = 2, min = 0) => Number(x).toLocaleString('en-US', { maximumFractionDigits: max, minimumFractionDigits: min });
const fmtSig = (x, sig = 4) => (x === 0 ? '0' : Number(x).toLocaleString('en-US', { maximumSignificantDigits: sig }));
/** A payout in hundredths of the base bet, as a multiple: 120 -> "1.2x". */
const fmtX = (hundredths) => `${fmtNum(hundredths / 100, 2)}x`;
const fmtPct = (p, dp = 2) => `${(p * 100).toFixed(dp)}%`;
const fmtProb = (p) => (p === 0 ? '0' : p >= 0.01 ? fmtPct(p, 2) : `${fmtSig(p * 100, 3)}%`);
const oneIn = (p) => (p > 0 ? `1 in ${1 / p >= 100 ? fmtInt(Math.round(1 / p)) : fmtNum(1 / p, 2)}` : 'never');
const fmtMs = (ms) => (ms >= 1000 ? `${(ms / 1000).toFixed(2)} s` : `${Math.round(ms)} ms`);
const fmtBytes = (n) => (n >= 1e6 ? `${(n / 1e6).toFixed(2)} MB` : n >= 1e3 ? `${(n / 1e3).toFixed(1)} kB` : `${n} B`);

/* Exact fractions, in BigInt. */
const toBig = (x) => {
  if (typeof x === 'bigint') return x;
  if (typeof x === 'number' && Number.isSafeInteger(x)) return BigInt(x);
  if (typeof x === 'string' && /^-?\d+$/.test(x)) return BigInt(x);
  return null;
};
const gcdBig = (a, b) => {
  a = a < 0n ? -a : a;
  b = b < 0n ? -b : b;
  while (b) [a, b] = [b, a % b];
  return a;
};
const reduce = (n, d) => {
  const g = gcdBig(n, d) || 1n;
  return [n / g, d / g];
};
const makeFrac = (n, d) => {
  const N = toBig(n);
  const D = toBig(d);
  return N === null || D === null || D === 0n ? null : reduce(N, D);
};
const sameFrac = (a, b) => a[0] * b[1] === b[0] * a[1];
const fmtBig = (n) => n.toLocaleString('en-US');
const fracText = (f) => `${fmtBig(f[0])} / ${fmtBig(f[1])}`;
/** A fraction as a percentage to dp places, and whether that decimal is exact. */
function fracPct(f, dp = 4) {
  const scaled = f[0] * 100n * 10n ** BigInt(dp);
  const q = scaled / f[1];
  const r = scaled % f[1];
  const rounded = 2n * r >= f[1] ? q + 1n : q;
  const str = rounded.toString().padStart(dp + 1, '0');
  return { text: `${str.slice(0, -dp)}.${str.slice(-dp)}%`, exact: r === 0n };
}
const fracPctText = (f, dp = 4) => {
  const p = fracPct(f, dp);
  return `${p.exact ? '' : '≈ '}${p.text}`;
};

const ICONS = {
  pass: 'M3.2 8.4l3 3 6.6-6.8',
  fail: 'M4 4l8 8M12 4l-8 8',
  wait: 'M3.5 8h9',
};
function badge(kind, label) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 16 16');
  svg.setAttribute('aria-hidden', 'true');
  const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  path.setAttribute('d', ICONS[kind] || ICONS.wait);
  svg.append(path);
  return h('span', { class: `badge ${kind}` }, svg, label);
}
const passBadge = (pass) => (pass === true ? badge('pass', 'Pass') : pass === false ? badge('fail', 'Fail') : badge('wait', 'n/a'));

const NON_WILD = E.SYMBOLS.filter((x) => x !== E.WILD);
function sym(id, extraClass) {
  const info = E.SYMBOL_INFO[id] || {};
  const el = h('span', { class: `sym${extraClass ? ` ${extraClass}` : ''}`, title: info.name ? `${id}: ${info.name}` : id }, id);
  el.dataset.tier = id === E.WILD ? 'wild' : info.tier || 'other';
  const slot = NON_WILD.indexOf(id) + 1;
  if (slot >= 1 && slot <= 8) el.dataset.slot = slot; // eight colour slots; anything past that stays neutral
  return el;
}

function table(head, rows, opts = {}) {
  const thead = h('thead', null, h('tr', null, head.map((c) => h('th', { class: c.num ? 'num' : null, scope: 'col' }, c.label))));
  const tbody = h('tbody', null, rows.map((r) => h('tr', { class: r.rowClass || null }, head.map((c, i) => {
    const v = (r.cells || r)[i];
    return h(i === 0 && opts.rowHead ? 'th' : 'td', { class: c.num ? 'num' : null, scope: i === 0 && opts.rowHead ? 'row' : null }, v);
  }))));
  const t = h('table', { class: `tbl ${opts.class || ''}` }, opts.caption ? h('caption', null, opts.caption) : null, thead, tbody);
  if (opts.foot) t.append(h('tfoot', null, h('tr', null, head.map((c, i) => h('td', { class: c.num ? 'num' : null }, opts.foot[i])))));
  return h('div', { class: 'scroll-x' }, t);
}

const waiting = (what = 'Waiting for the enumeration to finish.') => h('p', { class: 'muted pending' }, what);
const modeTitle = (m) => (E.MODES[m] ? E.MODES[m].title : m);
const jsonEq = (a, b) => JSON.stringify(a) === JSON.stringify(b);

/* ------------------------------------------------------------------ *
 * State
 * ------------------------------------------------------------------ */

const state = {
  mode: E.MODE_NAMES[0],
  book: 1,
  bookRaw: '1',
  bookError: null,
  section: null,
  live: {}, // mode -> result of the enumeration run in this browser
  checks: null,
  enum: { run: 0, running: false, progress: {}, totalMs: null, error: null },
  summary: undefined, // undefined = loading, null = unavailable
  summaryError: null,
  verification: undefined,
  verificationError: null,
  mc: { run: 0, n: MC_SIZES[0], running: false, points: [], drawn: 0, sum: 0, hits: 0, top: 0, ms: 0, mode: null, target: null, error: null },
  dist: { col: 0, sort: 'payout', dir: 1, filter: '' },
  probScale: 'linear',
};

/* ------------------------------------------------------------------ *
 * URL hash: #mode=key&book=123&s=explorer
 * ------------------------------------------------------------------ */

function readHash() {
  const raw = location.hash.replace(/^#/, '');
  if (!raw) return {};
  if (!raw.includes('=')) return { s: raw };
  const p = new URLSearchParams(raw);
  return { mode: p.get('mode'), book: p.get('book'), s: p.get('s') };
}

function writeHash() {
  const p = new URLSearchParams();
  p.set('mode', state.mode);
  p.set('book', String(state.book));
  if (state.section) p.set('s', state.section);
  const next = `#${p.toString()}`;
  if (next !== location.hash) history.replaceState(null, '', next);
}

function applyHash({ scroll }) {
  const hash = readHash();
  if (hash.mode && E.MODES[String(hash.mode).toLowerCase()]) state.mode = String(hash.mode).toLowerCase();
  if (hash.book != null) parseBook(hash.book);
  if (hash.s && SECTIONS.includes(hash.s)) {
    state.section = hash.s;
    if (scroll) $(hash.s).scrollIntoView();
  }
}

/* ------------------------------------------------------------------ *
 * The worker: enumeration and Monte Carlo
 * ------------------------------------------------------------------ */

let worker = null;

function startWorker() {
  try {
    worker = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
  } catch (err) {
    state.enum.error = `Could not start the worker: ${err.message || err}`;
    return;
  }
  worker.onmessage = (event) => onWorkerMessage(event.data);
  worker.onerror = (event) => {
    state.enum.error = `The worker failed: ${event.message || 'it could not be loaded'}`;
    state.enum.running = false;
    renderAll();
  };
}

function runEnumeration() {
  if (!worker) return;
  state.enum = { run: state.enum.run + 1, running: true, progress: {}, totalMs: null, error: null };
  worker.postMessage({ type: 'enumerate', run: state.enum.run, modes: E.MODE_NAMES });
  renderRtpB();
}

function liveFrom(mode, msg) {
  const stats = E.summarize(mode, new Map(msg.dist));
  // The exact fraction, in integers only: total payout over books x 100 x cost.
  let total = 0n;
  let books = 0n;
  for (const [payout, n] of msg.dist) {
    total += BigInt(payout) * BigInt(n);
    books += BigInt(n);
  }
  const den = books * 100n * BigInt(E.MODES[mode].cost);
  return { dist: msg.dist, stats, total, books, den, frac: reduce(total, den), ms: msg.ms, examples: msg.examples, shortcut: msg.shortcut };
}

function computeChecks() {
  if (!E.MODE_NAMES.every((m) => state.live[m])) return null;
  const stats = E.MODE_NAMES.map((m) => ({ ...state.live[m].stats, distribution: state.live[m].dist }));
  const risk = {};
  const guidelines = {};
  for (const m of E.MODE_NAMES) {
    const L = state.live[m];
    risk[m] = riskChecks(L.dist, E.MODES[m].cost);
    const topP = L.stats.maxWinBooks / L.stats.books;
    guidelines[m] = [
      { name: 'Non-zero hit rate', value: oneIn(L.stats.hitRate), limit: `better than 1 in ${fmtInt(Math.round(1 / GUIDELINES.minHitRate))}`, pass: L.stats.hitRate > GUIDELINES.minHitRate },
      { name: 'Top win frequency', value: oneIn(topP), limit: `better than 1 in ${fmtInt(Math.round(1 / GUIDELINES.minTopWinProbability))}`, pass: topP > GUIDELINES.minTopWinProbability },
    ];
  }
  return { submission: submissionChecks(stats), risk, guidelines };
}

function onWorkerMessage(msg) {
  if (msg.type === 'enum-progress') {
    if (msg.run !== state.enum.run) return;
    state.enum.progress[msg.mode] = msg.done;
    updateEnumProgress();
  } else if (msg.type === 'enum-mode') {
    if (msg.run !== state.enum.run) return;
    state.live[msg.mode] = liveFrom(msg.mode, msg);
    state.checks = computeChecks();
    renderAll();
  } else if (msg.type === 'enum-done') {
    if (msg.run !== state.enum.run) return;
    state.enum.running = false;
    state.enum.totalMs = msg.ms;
    state.checks = computeChecks();
    renderAll();
    settleInitialScroll();
  } else if (msg.type === 'enum-error') {
    state.enum.running = false;
    state.enum.error = `The enumeration failed: ${msg.message}`;
    renderAll();
  } else if (msg.type === 'mc-progress') {
    if (msg.run !== state.mc.run) return;
    const mc = state.mc;
    const cost = E.MODES[mc.mode].cost;
    for (const [n, sum] of msg.points) mc.points.push([n, sum / (n * 100 * cost)]);
    Object.assign(mc, { drawn: msg.drawn, sum: msg.sum, hits: msg.hits, top: msg.top, ms: msg.ms, running: !msg.done });
    renderMonteCarlo();
  } else if (msg.type === 'mc-error') {
    if (msg.run !== state.mc.run) return;
    state.mc.running = false;
    state.mc.error = msg.message;
    renderMonteCarlo();
  }
}

/* ------------------------------------------------------------------ *
 * Header, mode switch, table of contents
 * ------------------------------------------------------------------ */

function renderHeader() {
  $('game-name').textContent = E.GAME.name;
  document.title = `${E.GAME.name}: math inspector`;
  $('math-version').textContent = `· math version ${E.GAME.mathVersion}`;
  $('game-description').textContent =
    `A ${E.REELS.length}-reel, ${E.LINES.length}-line slot with a multiplier dial. Each mode has ${fmtInt(E.OUTCOMES)} outcomes, all equally likely, ` +
    'and every one is published in advance as a static file. This page re-derives the published numbers in your browser.';
  $('foot-note').textContent = `${E.GAME.name} is a demo. No real money is involved. All figures on this page are computed from play/js/engine.js or read from math/summary.json and math/verification.json.`;
}

function renderModeSwitches() {
  for (const box of document.querySelectorAll('[data-mode-switch]')) {
    box.setAttribute('role', 'group');
    box.replaceChildren(...E.MODE_NAMES.map((m) => h('button', {
      type: 'button',
      'aria-pressed': String(m === state.mode),
      class: m === state.mode ? 'on' : null,
      onclick: () => setMode(m),
    }, modeTitle(m))));
  }
  for (const tag of document.querySelectorAll('[data-mode-tag]')) tag.textContent = modeTitle(state.mode);
}

function setMode(mode) {
  if (mode === state.mode) return;
  state.mode = mode;
  cancelMonteCarlo();
  renderAll();
  writeHash();
}

function setupToc() {
  const links = [...document.querySelectorAll('#toc-links a')];
  for (const a of links) {
    a.addEventListener('click', (e) => {
      const id = a.getAttribute('href').slice(1);
      e.preventDefault();
      $(id).scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
      state.section = id;
      writeHash();
    });
  }
  let queued = false;
  const spy = () => {
    queued = false;
    const line = document.querySelector('.toc').offsetHeight + 32;
    let current = null;
    for (const id of SECTIONS) if ($(id).getBoundingClientRect().top <= line) current = id;
    if (current !== state.section || !spy.done) {
      spy.done = true;
      state.section = current;
      for (const a of links) {
        const on = a.getAttribute('href') === `#${current}`;
        a.classList.toggle('on', on);
        if (on) a.setAttribute('aria-current', 'true'); else a.removeAttribute('aria-current');
        if (on) {
          const scroller = $('toc-links');
          const li = a.parentElement;
          const left = li.offsetLeft - scroller.offsetLeft;
          if (left < scroller.scrollLeft || left + li.offsetWidth > scroller.scrollLeft + scroller.clientWidth) scroller.scrollLeft = left - 16;
        }
      }
      if (location.hash) writeHash();
    }
  };
  addEventListener('scroll', () => { if (!queued) { queued = true; requestAnimationFrame(spy); } }, { passive: true });
  spy();
}

/* The page grows when the enumeration lands. If the link named a section, go there again once. */
let initialSection = null;
let userMoved = false;
function settleInitialScroll() {
  if (initialSection && !userMoved) $(initialSection).scrollIntoView();
  initialSection = null;
}

/* ------------------------------------------------------------------ *
 * 1. Headline numbers
 * ------------------------------------------------------------------ */

function tile(label, value, ...sub) {
  return h('div', { class: 'tile' }, h('div', { class: 'tile-label' }, label), h('div', { class: 'tile-value' }, value), sub.map((x) => h('div', { class: 'tile-sub' }, x)));
}

function checkLine(label, rows, note) {
  const failed = rows.filter((r) => !r.pass);
  return h('li', null,
    h('div', { class: 'check-head' }, failed.length ? badge('fail', 'Fail') : badge('pass', 'Pass'), h('span', null, h('strong', null, label), ` ${rows.length - failed.length} of ${rows.length} pass`)),
    note ? h('div', { class: 'muted small' }, note) : null,
    failed.length ? h('ul', { class: 'fail-list' }, failed.map((r) => h('li', null, r.text))) : null);
}

function renderNumbers() {
  const box = $('numbers-body');
  const L = state.live[state.mode];
  if (!L) return box.replaceChildren(state.enum.error ? h('p', { class: 'error' }, state.enum.error) : waiting());
  const s = L.stats;
  const cost = E.MODES[state.mode].cost;
  const topP = s.maxWinBooks / s.books;

  const tiles = h('div', { class: 'tiles' },
    h('div', { class: 'tile hero' },
      h('div', { class: 'tile-label' }, 'RTP'),
      h('div', { class: 'tile-value' }, fracPctText(L.frac)),
      h('div', { class: 'tile-sub mono' }, `= ${fracText(L.frac)}`),
      h('div', { class: 'tile-sub' }, 'Exact fraction: total payout of all books over total cost of all books.')),
    tile('Cost of a round', `${fmtNum(cost)}x`, 'the base bet'),
    tile('Hit rate', fmtPct(s.hitRate, 2), oneIn(s.hitRate), `${fmtInt(s.winningBooks)} of ${fmtInt(s.books)} books pay more than 0`),
    tile('Standard deviation', fmtNum(s.stdDev, 2, 2), 'of one round, in multiples of its cost'),
    tile('Top win', `${fmtNum(s.maxWin)}x`, `the base bet${cost !== 1 ? ` (${fmtNum(s.maxWin / cost)}x the cost)` : ''}`, `${fmtInt(s.maxWinBooks)} of ${fmtInt(s.books)} books pay it: ${oneIn(topP)}`),
    tile('Distinct payouts', fmtInt(s.distinctPayouts), 'different amounts a round can pay, 0 included'));

  let checks;
  if (!state.checks) checks = waiting('Waiting for every mode to be enumerated.');
  else {
    const c = state.checks;
    const sub = c.submission.rows.map((r) => ({ pass: r.pass, text: `${r.mode === 'all' ? 'Whole game' : modeTitle(r.mode)}: ${r.name} is ${r.value}, limit ${r.limit}` }));
    const risk = c.risk[state.mode].map((r) => ({ pass: r.pass, text: `${r.check}, ${r.measure}: ${fmtSig(r.value)}, limit ${fmtSig(r.limit)}` }));
    const guide = c.guidelines[state.mode].map((r) => ({ pass: r.pass, text: `${r.name}: ${r.value}, limit ${r.limit}` }));
    checks = h('ul', { class: 'check-summary' },
      checkLine('Submission checks.', sub, 'All modes together. A failure blocks submission.'),
      checkLine('Risk checks.', risk, `${modeTitle(state.mode)} only. A failure lowers the largest bet allowed.`),
      checkLine('Guideline checks.', guide, `${modeTitle(state.mode)} only: hit rate and top-win frequency.`));
  }
  box.replaceChildren(h('div', { class: 'headline' }, tiles,
    h('aside', { class: 'card checks-card' }, h('h3', null, "Stake Engine's checks, run live"), checks, h('p', { class: 'small' }, h('a', { href: '#checks', 'data-jump': 'checks' }, 'Every check with its value and limit')))));
}

/* ------------------------------------------------------------------ *
 * 2. The model
 * ------------------------------------------------------------------ */

function lineDiagram(line, size = 46) {
  const NS = 'http://www.w3.org/2000/svg';
  const cell = size / 3;
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', `0 0 ${size} ${size}`);
  svg.setAttribute('width', size);
  svg.setAttribute('height', size);
  svg.setAttribute('class', 'line-diagram');
  svg.setAttribute('aria-hidden', 'true');
  for (let reel = 0; reel < E.REELS.length; reel++) {
    for (let row = 0; row < E.ROWS; row++) {
      const r = document.createElementNS(NS, 'rect');
      r.setAttribute('x', reel * cell + 1.5);
      r.setAttribute('y', row * cell + 1.5);
      r.setAttribute('width', cell - 3);
      r.setAttribute('height', cell - 3);
      r.setAttribute('rx', 2);
      r.setAttribute('class', line[reel] === row ? 'on' : 'off');
      svg.append(r);
    }
  }
  return svg;
}

function symbolCount(mode, reel, symbol) {
  if (E.MODES[mode].wildReels.includes(reel)) return symbol === E.WILD ? E.REEL_LENGTHS[reel] : 0;
  return E.REELS[reel].filter((x) => x === symbol).length;
}

function renderModel() {
  const mode = E.MODES[state.mode];
  const wild = mode.wildReels;
  const wildInfo = E.SYMBOL_INFO[E.WILD] || { name: E.WILD };
  $('model-intro').textContent =
    `${E.REELS.length} reel strips, a dial of ${E.DIAL_LENGTH} stops, ${E.LINES.length} lines and a paytable. One stop per reel and one dial stop make an outcome: ` +
    `${E.REEL_LENGTHS.join(' × ')} × ${E.DIAL_LENGTH} = ${fmtInt(E.OUTCOMES)}, all equally likely. ` +
    `${mode.title} costs ${fmtNum(mode.cost)}x the base bet` +
    (wild.length ? ` and turns reel ${wild.map((r) => r + 1).join(', ')} into ${wildInfo.name}s in every position.` : '.') +
    ' Read from play/js/engine.js.';

  /* Reel strips */
  const longest = Math.max(...E.REEL_LENGTHS);
  const strips = h('div', { class: 'strips', style: `--reels:${E.REELS.length}` },
    h('div', { class: 'strip-index' }, h('div', { class: 'strip-head' }, 'Stop'), Array.from({ length: longest }, (_, i) => h('div', { class: 'strip-n' }, i))),
    E.REELS.map((reel, r) => h('div', { class: 'strip' },
      h('div', { class: 'strip-head' }, `Reel ${r + 1}`),
      reel.map((id) => sym(wild.includes(r) ? E.WILD : id)))));
  const stripNote = h('p', { class: 'small muted' },
    'Top to bottom. A stop s shows positions s, s+1 and s+2, wrapping at the end.',
    wild.length ? ` Reel ${wild.map((r) => r + 1).join(', ')} is shown as it plays in ${mode.title}: every position is a ${wildInfo.name}.` : '');

  /* Symbols: pay, and positions per reel */
  const symbols = table(
    [{ label: 'Symbol' }, { label: 'Name' }, { label: 'Tier' }, { label: 'Pays', num: true }, { label: 'Hundredths', num: true }, ...E.REELS.map((_, r) => ({ label: `On reel ${r + 1}`, num: true }))],
    E.SYMBOLS.map((id) => {
      const info = E.SYMBOL_INFO[id] || {};
      return [sym(id), h('span', { class: 'nowrap' }, info.name || ''), info.tier || '', fmtX(E.PAYTABLE[id]), fmtInt(E.PAYTABLE[id]), ...E.REELS.map((_, r) => fmtInt(symbolCount(state.mode, r, id)))];
    }),
    { foot: ['Stops', '', '', '', '', ...E.REEL_LENGTHS.map(fmtInt)] });

  /* Dial */
  const dialSum = E.DIAL.reduce((a, b) => a + b, 0);
  const dialFrac = makeFrac(dialSum, E.DIAL_LENGTH);
  const dialValues = [...new Set(E.DIAL)].sort((a, b) => a - b);
  const dial = h('div', null,
    h('div', { class: 'dial' }, E.DIAL.map((m, i) => h('span', { class: 'dial-stop', title: `Dial stop ${i}` }, h('span', { class: 'dial-m' }, `×${m}`), h('span', { class: 'dial-i' }, i)))),
    table([{ label: 'Multiplier' }, { label: 'Stops', num: true }, { label: 'Probability', num: true }],
      dialValues.map((m) => {
        const n = E.DIAL.filter((x) => x === m).length;
        return [`×${m}`, n, `${n} / ${E.DIAL_LENGTH} = ${fmtPct(n / E.DIAL_LENGTH, 2)}`];
      }),
      { foot: ['Mean', E.DIAL_LENGTH, `${fmtInt(dialSum)} / ${E.DIAL_LENGTH} = ${dialFrac[1] === 1n ? fmtBig(dialFrac[0]) : fracText(dialFrac)}`] }));

  /* Lines */
  const lines = h('div', { class: 'lines' }, E.LINES.map((line, i) => h('figure', { class: 'line-fig' }, lineDiagram(line), h('figcaption', null, h('strong', null, `Line ${i + 1}`), h('span', { class: 'mono' }, `rows ${line.join(' ')}`)))));

  $('model-body').replaceChildren(h('div', { class: 'model' },
    h('div', { class: 'card m-strips' }, h('h3', null, 'Reel strips'), strips, stripNote),
    [
      h('div', { class: 'card m-pay' }, h('h3', null, 'Paytable and symbol counts'),
        h('p', { class: 'small muted' }, `Pays: three matching symbols on one line, as a multiple of the base bet in both modes, and the same amount in hundredths as the engine stores it. ${wildInfo.name} (${E.WILD}) stands in for any symbol. "On reel" is the number of positions of that reel holding the symbol in ${mode.title}.`),
        symbols),
      h('div', { class: 'card m-dial' }, h('h3', null, `The dial: ${E.DIAL_LENGTH} stops`), h('p', { class: 'small muted' }, 'One stop is drawn each round. It multiplies the total of the winning lines. The small number is the stop index.'), dial),
      h('div', { class: 'card m-lines' }, h('h3', null, `The ${E.LINES.length} lines`), h('p', { class: 'small muted' }, 'Columns are reels 1 to 3, left to right. Row 0 is the top.'), lines),
    ]));
}

/* ------------------------------------------------------------------ *
 * 3. Three ways to the same number
 * ------------------------------------------------------------------ */

function routes(mode) {
  const out = [];
  const cf = E.closedFormRtp(mode);
  out.push({ key: 'a', label: 'Closed form', how: 'symbol counts only', state: 'ok', frac: makeFrac(cf.rtpFraction[0], cf.rtpFraction[1]) });

  const L = state.live[mode];
  out.push(L
    ? { key: 'b', label: 'Enumeration in this browser', how: `${fmtInt(L.stats.books)} books evaluated`, state: 'ok', frac: L.frac }
    : { key: 'b', label: 'Enumeration in this browser', state: state.enum.error ? 'missing' : 'pending', how: state.enum.error || 'running' });

  const c = { key: 'c', label: 'Published totals', how: 'math/summary.json' };
  if (state.summary === undefined) Object.assign(c, { state: 'pending', how: 'loading math/summary.json' });
  else {
    const st = state.summary && state.summary.modes && state.summary.modes[mode] && state.summary.modes[mode].stats;
    const frac = st ? makeFrac(st.totalPayout, toBig(st.books) !== null && toBig(st.cost) !== null ? toBig(st.books) * 100n * toBig(st.cost) : null) : null;
    if (frac) Object.assign(c, { state: 'ok', frac });
    else Object.assign(c, { state: 'missing', how: state.summaryError || 'math/summary.json has no totals for this mode' });
  }
  out.push(c);

  const v = { key: 'c', label: 'Published files, re-read in Python', how: 'math/verification.json', optional: true };
  if (state.verification === undefined) Object.assign(v, { state: 'pending', how: 'loading math/verification.json' });
  else {
    const vm = state.verification && state.verification.modes && state.verification.modes[mode];
    const frac = vm && Array.isArray(vm.rtpFraction) ? makeFrac(vm.rtpFraction[0], vm.rtpFraction[1]) : null;
    if (frac) Object.assign(v, { state: 'ok', frac });
    else Object.assign(v, { state: 'missing', how: state.verification ? 'no fraction for this mode in math/verification.json' : verificationMissing() ? 'not run yet' : 'math/verification.json could not be read' });
  }
  out.push(v);
  return out;
}

function renderRtpResult() {
  const rs = routes(state.mode);
  const oks = rs.filter((r) => r.state === 'ok');
  const agree = oks.every((r) => sameFrac(r.frac, oks[0].frac));
  const pending = rs.some((r) => r.state === 'pending');
  const missing = rs.filter((r) => r.state === 'missing');
  const required = rs.filter((r) => !r.optional);

  let verdict;
  if (!agree) {
    verdict = h('p', { class: 'verdict fail' }, badge('fail', 'Disagree'), ' These results are not all the same fraction. The rows below show which differ.');
  } else if (pending) {
    verdict = h('p', { class: 'verdict' }, badge('wait', 'Waiting'), ' Not every route has finished.');
  } else if (required.some((r) => r.state !== 'ok')) {
    verdict = h('p', { class: 'verdict' }, badge('wait', 'Incomplete'), ` ${oks.length} of ${rs.length} results are in and they agree exactly, but a required one is missing: ${missing.filter((r) => !r.optional).map((r) => r.label).join(', ')}.`);
  } else {
    verdict = h('p', { class: 'verdict pass' }, badge('pass', 'Agree exactly'),
      ` All ${oks.length} results below are the same fraction, ${fracText(oks[0].frac)}. Compared by cross-multiplying integers, not by rounding.`,
      missing.length ? ` Not compared: ${missing.map((r) => `${r.label} (${r.how})`).join(', ')}.` : '');
  }

  const reference = oks[0];
  const rows = rs.map((r) => {
    const status = r.state === 'ok'
      ? (sameFrac(r.frac, reference.frac) ? badge('pass', r === reference ? 'Reference' : 'Same') : badge('fail', 'Differs'))
      : badge('wait', r.state === 'pending' ? 'Waiting' : 'Missing');
    return {
      rowClass: r.state === 'ok' && !sameFrac(r.frac, reference.frac) ? 'row-fail' : null,
      cells: [h('span', null, h('span', { class: 'route' }, r.key), h('strong', null, r.label), h('span', { class: 'muted small' }, ` ${r.how}`)), r.state === 'ok' ? h('span', { class: 'mono' }, fracText(r.frac)) : '', r.state === 'ok' ? fracPctText(r.frac, 6) : '', status],
    };
  });
  $('rtp-result').replaceChildren(h('div', { class: 'card result' }, verdict,
    table([{ label: 'Route' }, { label: 'RTP as a fraction', num: true }, { label: 'As a percentage', num: true }, { label: 'Against the closed form' }], rows)));
}

function renderRtpA() {
  const mode = E.MODES[state.mode];
  const cf = E.closedFormRtp(state.mode);
  const sumContribution = cf.rows.reduce((a, r) => a + BigInt(r.contribution), 0n);
  const num = BigInt(cf.lines) * BigInt(cf.dialSum) * sumContribution;
  const den = BigInt(cf.cycle) * BigInt(E.DIAL_LENGTH) * 100n * BigInt(mode.cost);
  const frac = makeFrac(cf.rtpFraction[0], cf.rtpFraction[1]);
  const mine = reduce(num, den);

  const formula = h('div', { class: 'formula steps' },
    h('div', null, 'RTP = lines × mean(dial) × Σ pay × P(line shows symbol) / cost'),
    h('div', null, '= lines × Σdial × Σ(ways × pay) / (cycle × dial stops × 100 × cost)'),
    h('div', null, `= ${fmtInt(cf.lines)} × ${fmtInt(cf.dialSum)} × ${fmtBig(sumContribution)} / (${fmtInt(cf.cycle)} × ${fmtInt(E.DIAL_LENGTH)} × 100 × ${fmtInt(mode.cost)})`),
    h('div', null, `= ${fmtBig(num)} / ${fmtBig(den)}`),
    h('div', { class: 'formula-result' }, `= ${fracText(frac)} = ${fracPctText(frac, 6)}`));

  const rows = cf.rows.map((r) => [sym(r.symbol), ...E.REELS.map((_, reel) => fmtInt(symbolCount(state.mode, reel, r.symbol))), fmtInt(r.ways), fmtInt(r.pay), fmtInt(r.contribution)]);
  const tbl = table(
    [{ label: 'Symbol' }, ...E.REELS.map((_, r) => ({ label: `On reel ${r + 1}`, num: true })), { label: 'Line ways', num: true }, { label: 'Pay', num: true }, { label: 'Ways × pay', num: true }],
    rows,
    { foot: ['Sum', ...E.REELS.map(() => ''), fmtInt(cf.rows.reduce((a, r) => a + r.ways, 0)), '', fmtBig(sumContribution)] });

  $('rtp-a').replaceChildren(
    h('h3', null, h('span', { class: 'route' }, 'a'), 'Closed form'),
    h('p', null, 'No outcome is evaluated. A line reads one position from each reel, the stops are independent and uniform, the lines add by linearity of expectation, and the dial is independent of the reels. Computed by closedFormRtp() in the engine; the arithmetic below is redone here in integers.'),
    h('div', { class: 'split' },
      h('div', null, formula,
        h('ul', { class: 'small muted terms' },
          h('li', null, `lines = ${cf.lines}; Σdial = ${fmtInt(cf.dialSum)} over ${E.DIAL_LENGTH} stops; cycle = ${E.REEL_LENGTHS.join(' × ')} = ${fmtInt(cf.cycle)} reel positions; cost = ${fmtNum(mode.cost)}x.`),
          h('li', null, 'Line ways = positions of the reel cycle on which one line pays that symbol: the product over reels of (symbol count + wild count), minus the all-wild ways, which pay as the wild.'),
          h('li', null, 'Pay is in hundredths of the base bet, hence the 100 in the denominator.')),
        sameFrac(mine, frac) ? null : h('p', { class: 'error' }, `The arithmetic redone here gives ${fracText(mine)}, which is not what closedFormRtp() returned.`)),
      tbl));
}

function updateEnumProgress() {
  for (const m of E.MODE_NAMES) {
    const bar = document.querySelector(`[data-enum-progress="${m}"]`);
    if (bar) bar.value = state.enum.progress[m] || 0;
    const label = document.querySelector(`[data-enum-count="${m}"]`);
    if (label) label.textContent = `${fmtInt(state.enum.progress[m] || 0)} / ${fmtInt(E.OUTCOMES)}`;
  }
}

function renderRtpB() {
  const en = state.enum;
  const L = state.live[state.mode];
  const rows = E.MODE_NAMES.map((m) => {
    const lm = state.live[m];
    const busy = en.running && (en.progress[m] || 0) < E.OUTCOMES;
    const done = !busy && lm;
    return {
      rowClass: m === state.mode ? 'row-on' : null,
      cells: [
        modeTitle(m),
        busy
          ? h('span', { class: 'progress-cell' }, h('progress', { max: E.OUTCOMES, value: en.progress[m] || 0, 'data-enum-progress': m, 'aria-label': `${modeTitle(m)} enumeration progress` }), h('span', { 'data-enum-count': m, class: 'small' }, `${fmtInt(en.progress[m] || 0)} / ${fmtInt(E.OUTCOMES)}`))
          : done ? fmtInt(lm.stats.books) : '',
        done ? fmtMs(lm.ms) : '',
        done ? h('span', { class: 'mono' }, fracText(lm.frac)) : '',
      ],
    };
  });

  let detail;
  if (en.error) detail = h('p', { class: 'error' }, en.error);
  else if (!L) detail = waiting('Evaluating every book id.');
  else {
    detail = h('div', null,
      h('div', { class: 'formula' },
        h('div', null, `Σ payout × books = ${fmtBig(L.total)} hundredths`),
        h('div', null, `books × 100 × cost = ${fmtBig(L.books)} × 100 × ${fmtInt(E.MODES[state.mode].cost)} = ${fmtBig(L.den)}`),
        h('div', { class: 'formula-result' }, `RTP = ${fmtBig(L.total)} / ${fmtBig(L.den)} = ${fracText(L.frac)}`)),
      h('p', { class: 'small' }, L.shortcut.same ? badge('pass', 'Same') : badge('fail', 'Differs'),
        ` Cross-check: the engine's enumerate(), which walks the ${fmtInt(E.OUTCOMES / E.DIAL_LENGTH)} reel positions once and applies the dial (${fmtMs(L.shortcut.ms)}), `,
        L.shortcut.same ? `gives the same ${fmtInt(L.dist.length)} payouts with the same book counts.` : 'does NOT give the same distribution.'));
  }

  $('rtp-b').replaceChildren(
    h('h3', null, h('span', { class: 'route' }, 'b'), 'Full enumeration, in this browser'),
    h('p', null, `Every book id from 1 to ${fmtInt(E.OUTCOMES)} is turned into its four stops with idToStops() and played with playOutcome(), in a Web Worker. Payouts are integers (hundredths of the base bet) and are summed as integers.`),
    table([{ label: 'Mode' }, { label: 'Books evaluated', num: true }, { label: 'Time', num: true }, { label: 'RTP', num: true }], rows),
    h('p', { class: 'row-actions' },
      h('button', { type: 'button', class: 'btn', disabled: en.running || !worker, onclick: runEnumeration }, en.running ? 'Running…' : 'Run again'),
      h('span', { class: 'small muted', role: 'status' }, en.running ? 'Enumerating.' : en.totalMs != null ? `All modes took ${fmtMs(en.totalMs)} on this device.` : '')),
    h('h4', null, `${modeTitle(state.mode)}: the arithmetic`),
    detail);
}

function renderRtpC() {
  const box = $('rtp-c');
  const head = [h('h3', null, h('span', { class: 'route' }, 'c'), 'The published files')];
  const S = state.summary;
  const kids = [];

  if (S === undefined) kids.push(waiting('Loading math/summary.json.'));
  else if (S === null) kids.push(h('p', { class: 'error' }, `math/summary.json could not be read (${state.summaryError}). Run node math/build.mjs.`));
  else {
    const sm = S.modes && S.modes[state.mode];
    const st = sm && sm.stats;
    kids.push(h('p', null, 'math/summary.json is written by node math/build.mjs when it writes the lookup tables and books. It records the sum of every lookup-table payout and the number of books.',
      S.generatedAt ? ` Built ${S.generatedAt}.` : ''));
    if (!st) kids.push(h('p', { class: 'error' }, `math/summary.json has no entry for mode "${state.mode}".`));
    else {
      const den = toBig(st.books) !== null && toBig(st.cost) !== null ? toBig(st.books) * 100n * toBig(st.cost) : null;
      const frac = den ? makeFrac(st.totalPayout, den) : null;
      const recorded = Array.isArray(st.rtpFraction) ? makeFrac(st.rtpFraction[0], st.rtpFraction[1]) : null;
      kids.push(h('div', { class: 'formula' },
        h('div', null, `Σ lookup-table payouts = ${fmtInt(st.totalPayout)} hundredths`),
        h('div', null, `books × 100 × cost = ${fmtInt(st.books)} × 100 × ${fmtInt(st.cost)}${den ? ` = ${fmtBig(den)}` : ''}`),
        h('div', { class: 'formula-result' }, frac ? `RTP = ${fracText(frac)}` : 'RTP cannot be formed from these values')));

      const facts = [];
      if (frac && recorded) facts.push([sameFrac(frac, recorded), `The fraction recorded in the file is ${fracText(recorded)}.`, 'It matches the totals.', 'It does NOT match the totals in the same file.']);
      if (Array.isArray(sm.distribution)) {
        let total = 0n;
        let ok = true;
        for (const row of sm.distribution) {
          const p = toBig(row[0]);
          const n = toBig(row[1]);
          if (p === null || n === null) { ok = false; break; }
          total += p * n;
        }
        facts.push([ok && total === toBig(st.totalPayout), `The file's distribution has ${fmtInt(sm.distribution.length)} payouts; payout × books summed here is ${fmtBig(total)}.`, 'Equal to the recorded total.', 'NOT equal to the recorded total.']);
        const L = state.live[state.mode];
        if (L) facts.push([jsonEq(sm.distribution, L.dist), 'The file\'s distribution against this browser\'s enumeration, payout by payout:', 'identical.', 'NOT identical. The file was built from a different model than the engine this page loaded.']);
      }
      if (S.model) {
        const diffs = [];
        if (!jsonEq(S.model.reels, E.REELS)) diffs.push('reel strips');
        if (!jsonEq(S.model.dial, E.DIAL)) diffs.push('dial');
        if (!jsonEq(S.model.lines, E.LINES)) diffs.push('lines');
        if (!jsonEq(S.model.paytable, E.PAYTABLE)) diffs.push('paytable');
        if (S.model.outcomesPerMode !== E.OUTCOMES) diffs.push('outcome count');
        facts.push([diffs.length === 0, 'The model recorded in the file against the engine this page loaded:', 'identical.', `DIFFERENT (${diffs.join(', ')}). Rebuild with node math/build.mjs.`]);
      }
      kids.push(h('ul', { class: 'facts' }, facts.map(([ok, lead, yes, no]) => h('li', null, ok ? badge('pass', 'Yes') : badge('fail', 'No'), ' ', lead, ' ', ok ? yes : h('strong', null, no)))));
      if (!S.files || !Object.keys(S.files).length) kids.push(h('p', { class: 'small muted' }, 'The file lists no publish files: the full build has not been run, so these totals come from the build\'s own enumeration and no lookup table exists yet.'));
    }
  }

  kids.push(h('h4', null, 'Python verifier'));
  const V = state.verification;
  if (V === undefined) kids.push(waiting('Loading math/verification.json.'));
  else if (V === null && verificationMissing()) kids.push(h('p', { class: 'muted' }, badge('wait', 'Not run yet'), ' math/verification.json does not exist. The verifier re-reads the published lookup tables and books in Python.'));
  else if (V === null) kids.push(h('p', { class: 'error' }, `math/verification.json could not be read: ${state.verificationError}.`));
  else {
    const vm = V.modes && V.modes[state.mode];
    const frac = vm && Array.isArray(vm.rtpFraction) ? makeFrac(vm.rtpFraction[0], vm.rtpFraction[1]) : null;
    if (!vm) kids.push(h('p', { class: 'error' }, `math/verification.json has no entry for mode "${state.mode}".`));
    else {
      kids.push(h('div', { class: 'formula' },
        h('div', null, `books read: ${vm.books != null ? fmtInt(vm.books) : 'not recorded'}; lookup-table rows: ${vm.lutRows != null ? fmtInt(vm.lutRows) : 'not recorded'}`),
        h('div', { class: 'formula-result' }, frac ? `RTP = ${fracText(frac)}` : 'no RTP fraction recorded')));
      kids.push(h('p', { class: 'small' }, h('a', { href: '#verification', 'data-jump': 'verification' }, 'Full report in section 8')));
    }
  }
  box.replaceChildren(...head, ...kids);
}

/* d. Monte Carlo */

function cancelMonteCarlo() {
  if (state.mc.running && worker) worker.postMessage({ type: 'mc-cancel' });
  state.mc = { ...state.mc, run: state.mc.run + 1, running: false, points: [], drawn: 0, sum: 0, hits: 0, top: 0, ms: 0, mode: null, target: null, error: null };
}

function runMonteCarlo() {
  if (!worker || !state.live[state.mode]) return;
  const n = state.mc.n;
  state.mc = { run: state.mc.run + 1, n, running: true, points: [], drawn: 0, sum: 0, hits: 0, top: 0, ms: 0, mode: state.mode, target: n, error: null };
  worker.postMessage({ type: 'mc', run: state.mc.run, mode: state.mode, n, from: n / 100 });
  renderMonteCarlo();
}

function buildMonteCarlo() {
  $('rtp-d').replaceChildren(
    h('h3', null, h('span', { class: 'route' }, 'd'), 'What sampling looks like: Monte Carlo'),
    h('p', { id: 'mc-intro' }),
    h('div', { class: 'row-actions' },
      h('div', { class: 'seg', role: 'group', 'aria-label': 'Rounds to draw', id: 'mc-sizes' }),
      h('button', { type: 'button', class: 'btn primary', id: 'mc-run' }, 'Run'),
      h('span', { class: 'small muted', id: 'mc-status', role: 'status' })),
    h('div', { class: 'legend', id: 'mc-legend' },
      h('span', null, h('i', { class: 'key key-line' }), 'Running RTP of the sample'),
      h('span', null, h('i', { class: 'key key-exact' }), 'Exact RTP'),
      h('span', null, h('i', { class: 'key key-band' }), 'Exact ± 3σ/√n')),
    h('div', { class: 'chart', id: 'mc-chart' }),
    h('div', { id: 'mc-readout' }));
  $('mc-run').addEventListener('click', () => (state.mc.running ? (cancelMonteCarlo(), renderMonteCarlo()) : runMonteCarlo()));
}

function renderMonteCarlo() {
  const L = state.live[state.mode];
  const mc = state.mc;
  $('mc-intro').textContent =
    `Draws book ids uniformly from 1 to ${fmtInt(E.OUTCOMES)}, the way the RGS picks a lookup-table row when every weight is 1 (32 random bits from crypto.getRandomValues, rejection-sampled, as in play/js/rgs-local.js), and looks each payout up by id. ` +
    'The line is total payout over total cost after n rounds. The band is the exact RTP plus and minus three standard errors, from the exact standard deviation of one round.';
  $('mc-sizes').replaceChildren(...MC_SIZES.map((n) => h('button', {
    type: 'button', 'aria-pressed': String(n === mc.n), class: n === mc.n ? 'on' : null, disabled: mc.running,
    onclick: () => { state.mc.n = n; if (!state.mc.running) { cancelMonteCarlo(); state.mc.n = n; } renderMonteCarlo(); },
  }, `${fmtInt(n / 1e6)}M rounds`)));
  const btn = $('mc-run');
  btn.textContent = mc.running ? 'Stop' : 'Run';
  btn.disabled = !L || !worker;

  if (!L) {
    $('mc-status').textContent = 'Available when the enumeration has finished.';
    $('mc-chart').replaceChildren();
    $('mc-readout').replaceChildren();
    return;
  }
  const exact = L.stats.rtp;
  const sigma = L.stats.stdDev;
  const N = mc.target || mc.n;
  const xmin = N / 100;
  $('mc-status').textContent = mc.error ? `Failed: ${mc.error}` : mc.running ? `Drawn ${fmtInt(mc.drawn)} of ${fmtInt(N)}.` : mc.drawn ? `Drew ${fmtInt(mc.drawn)} ids in ${fmtMs(mc.ms)}.` : 'Not run yet. The chart shows the exact value and the band.';
  convergenceChart($('mc-chart'), { points: mc.points, N, xmin, exact, sigma, fmtPct: (v) => fmtPct(v, 3), fmtInt });

  const readout = $('mc-readout');
  if (!mc.drawn) return readout.replaceChildren(h('p', { class: 'small muted' }, `Exact RTP ${fracPctText(L.frac)}, σ = ${fmtNum(sigma, 4)} × cost per round. After n rounds the standard error is σ/√n: ${fmtPct(sigma / Math.sqrt(N), 3)} at n = ${fmtInt(N)}. The chart starts at n = ${fmtInt(xmin)}.`));
  const cost = E.MODES[state.mode].cost;
  const sample = mc.sum / (mc.drawn * 100 * cost);
  const se = sigma / Math.sqrt(mc.drawn);
  const z = (sample - exact) / se;
  const inside = Math.abs(z) <= 3;
  const picks = [];
  for (const mark of [0.01, 0.02, 0.05, 0.1, 0.2, 0.5, 1]) {
    const target = N * mark;
    let best = null;
    for (const p of mc.points) if (!best || Math.abs(Math.log(p[0] / target)) < Math.abs(Math.log(best[0] / target))) best = p;
    if (best && !picks.includes(best) && Math.abs(Math.log(best[0] / target)) < 0.2) picks.push(best);
  }
  readout.replaceChildren(
    table([{ label: 'After', num: true }, { label: 'Sample RTP', num: true }, { label: 'Exact RTP', num: true }, { label: 'Difference', num: true }, { label: 'Standard error σ/√n', num: true }, { label: 'Difference in standard errors', num: true }, { label: 'Inside ± 3σ/√n' }],
      [[`${fmtInt(mc.drawn)} rounds`, fmtPct(sample, 4), fracPctText(L.frac), `${sample >= exact ? '+' : '−'}${fmtPct(Math.abs(sample - exact), 4)}`, fmtPct(se, 4), `${z >= 0 ? '+' : '−'}${fmtNum(Math.abs(z), 2, 2)}`, inside ? 'yes' : 'no']]),
    h('p', { class: 'small muted' }, `Sample hit rate ${fmtPct(mc.hits / mc.drawn, 2)} (exact ${fmtPct(L.stats.hitRate, 2)}). Largest payout drawn ${fmtX(mc.top)} (top win ${fmtNum(L.stats.maxWin)}x). ` +
      'A sample is expected to sit outside the band now and then; the exact value does not depend on it.'),
    picks.length ? h('details', null, h('summary', null, 'The plotted line as a table'),
      table([{ label: 'Rounds drawn', num: true }, { label: 'Running RTP', num: true }, { label: 'Exact − 3σ/√n', num: true }, { label: 'Exact + 3σ/√n', num: true }],
        picks.map(([n, v]) => [fmtInt(n), fmtPct(v, 4), fmtPct(Math.max(0, exact - (3 * sigma) / Math.sqrt(n)), 4), fmtPct(exact + (3 * sigma) / Math.sqrt(n), 4)]))) : null);
}

function renderRtp() {
  renderRtpResult();
  renderRtpA();
  renderRtpB();
  renderRtpC();
  renderMonteCarlo();
}

/* ------------------------------------------------------------------ *
 * 4. Win distribution
 * ------------------------------------------------------------------ */

function downloadCsv() {
  const L = state.live[state.mode];
  if (!L) return;
  const cost = E.MODES[state.mode].cost;
  const books = L.stats.books;
  const lines = ['payout_hundredths,payout_x_base_bet,payout_x_cost,books,probability,rtp_contribution'];
  for (const [p, n] of L.dist) lines.push([p, p / 100, p / 100 / cost, n, n / books, (p * n) / (books * 100 * cost)].join(','));
  const url = URL.createObjectURL(new Blob([`${lines.join('\n')}\n`], { type: 'text/csv' }));
  const a = h('a', { href: url, download: `${E.GAME.id}-${state.mode}-distribution.csv` });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

const DIST_COLUMNS = [
  { key: 'payout', label: 'Payout (× base bet)' },
  { key: 'payout', label: 'Lookup-table value' },
  { key: 'payout', label: '× cost' },
  { key: 'books', label: 'Books' },
  { key: 'books', label: 'Probability' },
  { key: 'books', label: '1 in N', reverse: true },
  { key: 'rtp', label: 'RTP contribution' },
];

function distRows() {
  const L = state.live[state.mode];
  const cost = E.MODES[state.mode].cost;
  const books = L.stats.books;
  let rows = L.dist.map(([p, n]) => ({
    payout: p,
    books: n,
    rtp: (p * n) / (books * 100 * cost),
    cells: [fmtX(p), fmtInt(p), `${fmtNum(p / 100 / cost, 3)}x`, fmtInt(n), fmtProb(n / books), p === 0 && n === 0 ? '' : oneIn(n / books), fmtPct((p * n) / (books * 100 * cost), 4)],
  }));
  const q = state.dist.filter.trim().toLowerCase();
  if (q) {
    const cmp = q.match(/^(>=|<=|>|<|=)\s*([\d.,]+)\s*x?$/);
    if (cmp) {
      const v = Number(cmp[2].replace(/,/g, ''));
      const test = { '>': (a) => a > v, '>=': (a) => a >= v, '<': (a) => a < v, '<=': (a) => a <= v, '=': (a) => a === v }[cmp[1]];
      rows = rows.filter((r) => test(r.payout / 100));
    } else {
      rows = rows.filter((r) => r.cells.some((c) => c.toLowerCase().includes(q) || c.replace(/,/g, '').toLowerCase().includes(q)));
    }
  }
  const { sort, dir } = state.dist;
  rows.sort((a, b) => (a[sort] - b[sort]) * dir || a.payout - b.payout);
  return rows;
}

function renderDistTable() {
  const L = state.live[state.mode];
  if (!L) return;
  const rows = distRows();
  $('dist-count').textContent = `${fmtInt(rows.length)} of ${fmtInt(L.dist.length)} payouts shown`;
  const { sort, dir } = state.dist;
  const thead = h('thead', null, h('tr', null, DIST_COLUMNS.map((c, ci) => {
    const active = ci === state.dist.col;
    const shown = c.reverse ? -dir : dir;
    return h('th', { class: 'num', scope: 'col', 'aria-sort': active ? (shown > 0 ? 'ascending' : 'descending') : null },
      h('button', { type: 'button', class: 'th-btn', onclick: () => { state.dist = { ...state.dist, col: ci, sort: c.key, dir: active ? -dir : (c.key === 'payout' ? 1 : -1) * (c.reverse ? -1 : 1) }; renderDistTable(); } },
        c.label, h('span', { class: 'sort-ind', 'aria-hidden': 'true' }, active ? (shown > 0 ? '▲' : '▼') : '')));
  })));
  const tbody = h('tbody', null, rows.map((r) => h('tr', null, r.cells.map((c) => h('td', { class: 'num' }, c)))));
  if (!rows.length) tbody.append(h('tr', null, h('td', { colspan: DIST_COLUMNS.length, class: 'muted' }, 'No payout matches the filter.')));
  $('dist-table').replaceChildren(h('table', { class: 'tbl sticky-head' }, thead, tbody));
}

function renderBandChart() {
  const L = state.live[state.mode];
  const el = $('band-chart');
  if (!L || !el) return;
  const cost = E.MODES[state.mode].cost;
  const bands = bucketize(L.dist, cost);
  const totalShare = bands.reduce((a, b) => a + b.rtpShare, 0);
  bandChart(el, {
    scale: state.probScale,
    titles: ['Share of books (probability)', 'Share of RTP'],
    rows: bands.map((b) => ({
      label: b.label,
      probability: b.probability,
      share: totalShare ? b.rtpShare / totalShare : 0,
      probabilityText: fmtProb(b.probability),
      shareText: fmtPct(totalShare ? b.rtpShare / totalShare : 0, 1),
      tip: [[b.label, ''], [fmtProb(b.probability), 'of books'], [oneIn(b.probability), ''], [fmtInt(b.books), 'books'], [fmtPct(totalShare ? b.rtpShare / totalShare : 0, 2), 'of RTP']],
    })),
  });
}

function renderDistribution() {
  const box = $('distribution-body');
  const L = state.live[state.mode];
  if (!L) return box.replaceChildren(state.enum.error ? h('p', { class: 'error' }, state.enum.error) : waiting());
  const cost = E.MODES[state.mode].cost;
  const bands = bucketize(L.dist, cost);
  const totalShare = bands.reduce((a, b) => a + b.rtpShare, 0);
  const bandTable = table(
    [{ label: `Win band (× cost of ${fmtNum(cost)}x)` }, { label: 'Books', num: true }, { label: 'Probability', num: true }, { label: '1 in N', num: true }, { label: 'RTP contribution', num: true }, { label: 'Share of RTP', num: true }],
    bands.map((b) => [b.label, fmtInt(b.books), fmtProb(b.probability), b.books ? oneIn(b.probability) : 'never', fmtPct(b.rtpShare, 4), fmtPct(totalShare ? b.rtpShare / totalShare : 0, 2)]),
    { rowHead: true, foot: ['All books', fmtInt(bands.reduce((a, b) => a + b.books, 0)), fmtPct(bands.reduce((a, b) => a + b.probability, 0), 2), '', fmtPct(totalShare, 4), fmtPct(totalShare ? 1 : 0, 2)] });

  box.replaceChildren(
    h('div', { class: 'card' },
      h('h3', null, 'By band'),
      h('p', { class: 'small muted' }, 'From bucketize() in math/checks.mjs. A band holds wins from its lower bound up to, but not including, its upper bound. RTP contribution is the part of the RTP paid by that band; the column sums to the RTP.'),
      bandTable),
    h('div', { class: 'card' },
      h('div', { class: 'card-head' },
        h('h3', null, 'The same bands, drawn'),
        h('div', { class: 'seg', role: 'group', 'aria-label': 'Scale of the probability panel' }, ['linear', 'log'].map((sc) => h('button', {
          type: 'button', 'aria-pressed': String(state.probScale === sc), class: state.probScale === sc ? 'on' : null,
          onclick: () => { state.probScale = sc; renderDistribution(); },
        }, sc === 'linear' ? 'Linear' : 'Log probability')))),
      h('p', { class: 'small muted' }, state.probScale === 'log'
        ? 'Left: how often a round lands in the band, on a log scale so rare bands are visible. Right: how much of the RTP the band pays, linear.'
        : 'Left: how often a round lands in the band. Right: how much of the RTP the band pays. Both linear; switch the left panel to log to see the rare bands.'),
      h('div', { class: 'chart', id: 'band-chart' })),
    h('div', { class: 'card' },
      h('h3', null, `Every distinct payout (${fmtInt(L.dist.length)})`),
      h('p', { class: 'small muted' }, `Each payout this mode can produce and the number of the ${fmtInt(L.stats.books)} books that pay it. The lookup-table value is the payout in hundredths of the base bet, as it appears in the published CSV.`),
      h('div', { class: 'row-actions' },
        h('label', { class: 'field' }, h('span', null, 'Filter'), h('input', { type: 'search', id: 'dist-filter', placeholder: 'e.g. 50 or >=100', value: state.dist.filter, autocomplete: 'off', oninput: (e) => { state.dist.filter = e.target.value; renderDistTable(); } })),
        h('span', { class: 'small muted', id: 'dist-count', role: 'status' }),
        h('button', { type: 'button', class: 'btn', onclick: downloadCsv }, 'Download CSV')),
      h('div', { class: 'scroll-xy', id: 'dist-table', tabindex: 0, role: 'region', 'aria-label': 'Every distinct payout' })));
  renderBandChart();
  renderDistTable();
}

/* ------------------------------------------------------------------ *
 * 5. Stake Engine checks
 * ------------------------------------------------------------------ */

const checkValue = (v) => (typeof v === 'number' ? fmtSig(v, 6) : String(v));
const valueCell = (r) => (r ? h('span', { class: 'vc' }, h('span', { class: 'vc-v' }, checkValue(r.value)), passBadge(r.pass)) : h('span', { class: 'muted' }, 'n/a'));

function renderChecks() {
  $('checks-intro').textContent =
    'Limits are from utils/rgs_verification.py in StakeEngine/math-sdk as of 2026-11-02, ported to math/checks.mjs, plus Stake\'s approval guidelines for the RTP spread between modes, the hit rate and the top-win frequency. ' +
    'The measured values are computed here, now, from the live enumeration of every mode.';
  const box = $('checks-body');
  const c = state.checks;
  if (!c) return box.replaceChildren(state.enum.error ? h('p', { class: 'error' }, state.enum.error) : waiting('Waiting for every mode to be enumerated.'));

  const modeHead = E.MODE_NAMES.map((m) => ({ label: modeTitle(m), cls: m === state.mode ? 'col-on' : '' }));
  const pivot = (head, rows) => {
    const thead = h('thead', null, h('tr', null, head.map((c2) => h('th', { scope: 'col', class: c2.cls || null }, c2.label))));
    const tbody = h('tbody', null, rows.map((r) => h('tr', { class: r.fail ? 'row-fail' : null }, r.cells.map((cell, i) => {
      // data-label lets a narrow screen stack the cells of a row, each with its column name
      if (cell && cell.span) return h('td', { colspan: cell.span, class: 'span-cell', 'data-label': 'All modes' }, cell.node);
      return h(i === 0 ? 'th' : 'td', { scope: i === 0 ? 'row' : null, class: head[i] && head[i].cls ? head[i].cls : null, 'data-label': head[i] ? head[i].label : null }, cell);
    }))));
    return h('div', { class: 'scroll-x' }, h('table', { class: 'tbl checks-tbl' }, thead, tbody));
  };

  /* Submission: one row per check, modes side by side. */
  const names = [];
  for (const r of c.submission.rows) if (!names.includes(r.name)) names.push(r.name);
  const subRows = names.map((name) => {
    const rows = c.submission.rows.filter((r) => r.name === name);
    const whole = rows.find((r) => r.mode === 'all');
    const fail = rows.some((r) => !r.pass);
    if (whole) return { fail, cells: [name, whole.limit, { span: E.MODE_NAMES.length, node: h('span', { class: 'vc' }, h('span', { class: 'vc-v' }, checkValue(whole.value)), passBadge(whole.pass)) }] };
    return { fail, cells: [name, rows[0].limit, ...E.MODE_NAMES.map((m) => valueCell(rows.find((r) => r.mode === m)))] };
  });
  const guideNames = c.guidelines[E.MODE_NAMES[0]].map((r) => r.name);
  const guideRows = guideNames.map((name, i) => {
    const rows = E.MODE_NAMES.map((m) => c.guidelines[m][i]);
    return { fail: rows.some((r) => !r.pass), cells: [name, rows[0].limit, ...rows.map(valueCell)] };
  });

  /* RTP by mode and the spread, as exact fractions. */
  const fracs = E.MODE_NAMES.map((m) => state.live[m].frac);
  let lo = fracs[0];
  let hi = fracs[0];
  for (const f of fracs) {
    if (f[0] * lo[1] < lo[0] * f[1]) lo = f;
    if (f[0] * hi[1] > hi[0] * f[1]) hi = f;
  }
  const spread = reduce(hi[0] * lo[1] - lo[0] * hi[1], hi[1] * lo[1]);
  const spreadRow = c.submission.rows.find((r) => r.mode === 'all' && /spread/i.test(r.name));
  const statRows = [
    ['Cost of a round', (m, st) => `${fmtNum(st.cost)}x`],
    ['RTP', (m) => fracPctText(state.live[m].frac)],
    ['RTP as a fraction', (m) => h('span', { class: 'mono' }, fracText(state.live[m].frac))],
    ['Hit rate', (m, st) => fmtPct(st.hitRate, 2)],
    ['Standard deviation, × cost', (m, st) => fmtNum(st.stdDev, 4, 4)],
    ['Top win, × base bet', (m, st) => `${fmtNum(st.maxWin)}x`],
    ['Books paying the top win', (m, st) => fmtInt(st.maxWinBooks)],
    ['Books', (m, st) => fmtInt(st.books)],
    ['Distinct payouts', (m, st) => fmtInt(st.distinctPayouts)],
  ];
  const side = h('div', { class: 'scroll-x' }, h('table', { class: 'tbl' },
    h('thead', null, h('tr', null, h('th', { scope: 'col' }, 'Statistic'), E.MODE_NAMES.map((m) => h('th', { scope: 'col', class: `num${m === state.mode ? ' col-on' : ''}` }, modeTitle(m))))),
    h('tbody', null, statRows.map(([label, get]) => h('tr', null, h('th', { scope: 'row' }, label), E.MODE_NAMES.map((m) => h('td', { class: `num${m === state.mode ? ' col-on' : ''}` }, get(m, state.live[m].stats))))))));

  const riskRows = c.risk[E.MODE_NAMES[0]].map((r, i) => {
    const rows = E.MODE_NAMES.map((m) => c.risk[m][i]);
    return { fail: rows.some((x) => x && !x.pass), cells: [r.check, r.measure, `at most ${fmtSig(r.limit, 6)}`, ...rows.map(valueCell)] };
  });

  const issues = c.submission.issues;
  const riskFails = E.MODE_NAMES.flatMap((m) => c.risk[m].filter((r) => !r.pass).map((r) => `${modeTitle(m)}: ${r.check}, ${r.measure}`));
  const guideFails = E.MODE_NAMES.flatMap((m) => c.guidelines[m].filter((r) => !r.pass).map((r) => `${modeTitle(m)}: ${r.name}`));

  box.replaceChildren(
    h('div', { class: 'card' },
      h('h3', null, 'Both modes, side by side'),
      side,
      h('p', { class: 'spread' }, spreadRow ? passBadge(spreadRow.pass) : null,
        h('span', null, ' RTP spread between modes (highest minus lowest): ', h('strong', null, fracPctText(spread, 4)), ` of the bet, exactly ${fracText(spread)}.`, spreadRow ? ` Limit: ${spreadRow.limit}, which is ${fmtPct(SUBMISSION_LIMITS.maxRtpSpread, 2)}.` : ''))),
    h('div', { class: 'card' },
      h('h3', null, 'Submission checks'),
      h('p', { class: 'verdict' }, issues.length ? badge('fail', `${issues.length} failing`) : badge('pass', 'All pass'), issues.length ? ' A failing submission check blocks the upload.' : ' Nothing here blocks the upload.'),
      issues.length ? h('ul', { class: 'fail-list' }, issues.map((x) => h('li', null, x))) : null,
      pivot([{ label: 'Check' }, { label: 'Limit' }, ...modeHead], subRows),
      h('p', { class: 'small muted' }, 'Rows and wording as returned by submissionChecks(). RTP is rounded to 4 decimal places before the comparison, as the script does. The RTP spread row is from the approval guidelines, not the script.')),
    h('div', { class: 'card' },
      h('h3', null, 'Approval guidelines'),
      h('p', { class: 'verdict' }, guideFails.length ? badge('fail', `${guideFails.length} failing`) : badge('pass', 'All pass'), guideFails.length ? ` ${guideFails.join('; ')}.` : ''),
      pivot([{ label: 'Check' }, { label: 'Limit' }, ...modeHead], guideRows),
      h('p', { class: 'small muted' }, 'Hit rate is the share of books that pay more than 0. Top win frequency is the share of books that pay the largest payout. These two limits come from Stake\'s approval guidelines, not from its script; they are held in math/checks.mjs as GUIDELINES.')),
    h('div', { class: 'card' },
      h('h3', null, 'Risk checks'),
      h('p', { class: 'verdict' }, riskFails.length ? badge('fail', `${riskFails.length} failing`) : badge('pass', 'All pass'), riskFails.length ? ` ${riskFails.join('; ')}.` : '', ' Failing a risk check lowers the largest bet the game may take. It does not block.'),
      pivot([{ label: 'Check' }, { label: 'Measure' }, { label: 'Limit' }, ...modeHead], riskRows),
      h('p', { class: 'small muted' }, 'From riskChecks(). Wins are in multiples of the base bet; "relative to cost" divides by the cost of the mode. Frequencies are probabilities per round.')));
}

/* ------------------------------------------------------------------ *
 * 6. Book explorer
 * ------------------------------------------------------------------ */

function parseBook(raw) {
  const txt = String(raw).trim();
  state.bookRaw = txt;
  const n = Number(txt);
  if (!/^\d+$/.test(txt) || !Number.isSafeInteger(n) || n < 1 || n > E.OUTCOMES) {
    state.bookError = txt === ''
      ? `Enter a book id: a whole number from 1 to ${fmtInt(E.OUTCOMES)}.`
      : `"${txt.slice(0, 40)}" is not a book id. Ids are whole numbers from 1 to ${fmtInt(E.OUTCOMES)}.`;
    return false;
  }
  state.book = n;
  state.bookError = null;
  return true;
}

function setBook(id) {
  parseBook(id);
  renderExplorer();
  writeHash();
}

function uniformId(n) {
  const buf = new Uint32Array(1);
  const limit = Math.floor(0x1_0000_0000 / n) * n;
  for (;;) {
    crypto.getRandomValues(buf);
    if (buf[0] < limit) return (buf[0] % n) + 1;
  }
}

function buildExplorerControls() {
  const idInput = h('input', { type: 'text', inputmode: 'numeric', id: 'book-id', autocomplete: 'off', spellcheck: 'false', 'aria-describedby': 'book-error' });
  idInput.addEventListener('input', () => {
    parseBook(idInput.value);
    renderExplorer({ keepInput: true });
    if (!state.bookError) writeHash();
  });
  const stopSelect = (i) => {
    const sel = h('select', { id: `book-stop-${i}` });
    sel.addEventListener('change', () => {
      const stops = E.REELS.map((_, r) => Number($(`book-stop-${r}`).value));
      setBook(E.stopsToId(stops, Number($('book-dial').value)));
    });
    return sel;
  };
  const dialSel = h('select', { id: 'book-dial' });
  dialSel.addEventListener('change', () => {
    const stops = E.REELS.map((_, r) => Number($(`book-stop-${r}`).value));
    setBook(E.stopsToId(stops, Number(dialSel.value)));
  });

  $('explorer-controls').replaceChildren(h('div', { class: 'card controls' },
    h('div', { class: 'control-row' },
      h('label', { class: 'field' }, h('span', null, `Book id (1 to ${fmtInt(E.OUTCOMES)})`), idInput),
      h('span', { class: 'or' }, 'or'),
      E.REELS.map((_, r) => h('label', { class: 'field' }, h('span', null, `Reel ${r + 1} stop`), stopSelect(r))),
      h('label', { class: 'field' }, h('span', null, 'Dial stop'), dialSel)),
    h('p', { class: 'error', id: 'book-error', role: 'alert', hidden: true }),
    h('div', { class: 'control-row quick' },
      h('button', { type: 'button', class: 'btn', onclick: () => setBook(uniformId(E.OUTCOMES)) }, 'Random'),
      h('span', { class: 'small muted' }, 'Found by the live enumeration:'),
      [['top', 'A top win'], ['lose', 'A losing round'], ['multi', 'A multi-line win']].map(([key, label]) => h('button', {
        type: 'button', class: 'btn', 'data-example': key,
        onclick: () => {
          const L = state.live[state.mode];
          const list = L && L.examples[key];
          if (list && list.length) setBook(list[Math.floor(Math.random() * list.length)]);
        },
      }, label)))));

  E.REELS.forEach((reel, r) => {
    $(`book-stop-${r}`).replaceChildren(...reel.map((_, sIdx) => h('option', { value: sIdx }, `${sIdx}: ${[0, 1, 2].map((k) => reel[(sIdx + k) % reel.length]).join(' ')}`)));
  });
  dialSel.replaceChildren(...E.DIAL.map((m, i) => h('option', { value: i }, `${i}: ×${m}`)));
}

const CELL_W = 80;
const CELL_H = 52;
const CELL_GAP = 10;

function boardView(board, wins, caption) {
  const NS = 'http://www.w3.org/2000/svg';
  const reels = board.length;
  const w = reels * CELL_W + (reels - 1) * CELL_GAP;
  const hgt = E.ROWS * CELL_H + (E.ROWS - 1) * CELL_GAP;
  const winning = new Set(wins.flatMap((win) => win.positions.map(([reel, row]) => `${reel},${row}`)));
  const grid = h('div', { class: 'board', style: `grid-template-columns: repeat(${reels}, ${CELL_W}px); grid-auto-rows: ${CELL_H}px; gap: ${CELL_GAP}px; width:${w}px` });
  for (let row = 0; row < E.ROWS; row++) {
    for (let reel = 0; reel < reels; reel++) {
      const id = board[reel][row];
      const cell = sym(id, `cell${winning.has(`${reel},${row}`) ? ' win' : wins.length ? ' lose' : ''}`);
      cell.append(h('small', null, (E.SYMBOL_INFO[id] || {}).name || ''));
      grid.append(cell);
    }
  }
  if (wins.length) {
    const svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('viewBox', `0 0 ${w} ${hgt}`);
    svg.setAttribute('class', 'board-lines');
    svg.setAttribute('aria-hidden', 'true');
    for (const win of wins) {
      const pl = document.createElementNS(NS, 'polyline');
      pl.setAttribute('points', win.positions.map(([reel, row]) => `${reel * (CELL_W + CELL_GAP) + CELL_W / 2},${row * (CELL_H + CELL_GAP) + CELL_H / 2}`).join(' '));
      svg.append(pl);
    }
    grid.prepend(svg);
  }
  return h('figure', { class: 'board-fig' }, h('figcaption', null, caption), h('div', { class: 'board-heads', style: `grid-template-columns: repeat(${reels}, ${CELL_W}px); gap:${CELL_GAP}px` }, board.map((_, r) => h('span', null, `Reel ${r + 1}`))), grid);
}

function renderExplorer(opts = {}) {
  const mode = E.MODES[state.mode];
  $('explorer-intro').textContent =
    `A book is one published outcome. Its id encodes the four stops: id − 1 = ${idFormula()}. ` +
    'The board, the wins and the JSON below are produced by the engine for the id you choose; the same id in the other mode is a different book.';

  const input = $('book-id');
  if (!opts.keepInput) input.value = state.bookRaw;
  input.setAttribute('aria-invalid', String(Boolean(state.bookError)));
  const err = $('book-error');
  err.hidden = !state.bookError;
  err.textContent = state.bookError ? `${state.bookError} Still showing book ${fmtInt(state.book)}.` : '';

  const { stops, dialStop } = E.idToStops(state.book);
  stops.forEach((sIdx, r) => { $(`book-stop-${r}`).value = String(sIdx); });
  $('book-dial').value = String(dialStop);

  const L = state.live[state.mode];
  for (const btn of document.querySelectorAll('[data-example]')) {
    const list = L && L.examples[btn.dataset.example];
    btn.disabled = !(list && list.length);
    btn.title = !L ? 'Available when the enumeration has finished' : list && list.length ? '' : 'No such book exists in this mode';
  }

  const o = E.playOutcome(state.mode, stops, dialStop);
  const book = E.toBook(state.mode, state.book);
  const published = JSON.stringify(book);
  const keyTurns = mode.wildReels.length > 0;

  const boards = h('div', { class: 'boards' },
    keyTurns ? boardView(o.landed, [], 'As landed') : null,
    boardView(o.board, o.wins, keyTurns ? `After the key turns (reel ${mode.wildReels.map((r) => r + 1).join(', ')} wild)` : 'As landed'));

  const dial = h('div', { class: 'dial' }, E.DIAL.map((m, i) => h('span', { class: `dial-stop${i === dialStop ? ' on' : ''}`, 'aria-current': i === dialStop ? 'true' : null }, h('span', { class: 'dial-m' }, `×${m}`), h('span', { class: 'dial-i' }, i))));

  const winsTable = o.wins.length
    ? table([{ label: 'Line' }, { label: 'Rows' }, { label: 'Symbol' }, { label: 'Pays', num: true }, { label: 'In hundredths', num: true }],
      o.wins.map((win) => [h('span', { class: 'line-cell' }, lineDiagram(E.LINES[win.line - 1], 30), `Line ${win.line}`), h('span', { class: 'mono nowrap' }, E.LINES[win.line - 1].join(' ')), sym(win.symbol), fmtX(win.amount), fmtInt(win.amount)]),
      { foot: ['Line total', '', '', fmtX(o.lineTotal), fmtInt(o.lineTotal)] })
    : h('p', { class: 'muted' }, 'No line wins. The round pays 0.');

  const replay = `./play/index.html?replay=true&mode=${encodeURIComponent(state.mode)}&event=${state.book}&amount=1000000`;
  const consistent = book.payoutMultiplier === o.payout;

  $('explorer-body').replaceChildren(h('div', { class: 'card explorer' },
    h('h3', null, `Book ${fmtInt(state.book)}, ${mode.title}`),
    h('p', { class: 'small muted mono' }, `stops ${stops.map((sIdx, r) => `reel ${r + 1}: ${sIdx}`).join(', ')}, dial: ${dialStop}`),
    h('div', { class: 'explorer-grid' },
      h('div', null, boards,
        h('h4', null, `Dial stop ${dialStop}: ×${o.multiplier}`), dial),
      h('div', null,
        h('h4', null, 'Winning lines'), winsTable,
        h('h4', null, 'Arithmetic'),
        h('div', { class: 'formula' },
          h('div', null, `line total × multiplier = ${fmtX(o.lineTotal)} × ${o.multiplier} = ${fmtX(o.payout)}`),
          h('div', null, `in hundredths: ${fmtInt(o.lineTotal)} × ${o.multiplier} = ${fmtInt(o.payout)}`),
          h('div', { class: 'formula-result' }, `payout ${fmtX(o.payout)} the base bet; the round costs ${fmtNum(mode.cost)}x`)),
        h('h4', null, 'Lookup-table row'),
        h('pre', { class: 'code' }, `${state.book},1,${book.payoutMultiplier}`),
        h('p', { class: 'small muted' }, `id, weight, payout in hundredths: the row of lookUpTable_${state.mode}_0.csv for this book.`))),
    h('h4', null, 'The book as published'),
    h('pre', { class: 'code wrap', id: 'book-json' }, published),
    consistent ? null : h('p', { class: 'error' }, `toBook() says ${book.payoutMultiplier} but playOutcome() says ${o.payout}.`),
    h('details', null, h('summary', null, 'Indented'), h('pre', { class: 'code' }, JSON.stringify(book, null, 2))),
    h('p', { class: 'small muted' }, `One line of books_${state.mode}.jsonl before compression, produced here by toBook("${state.mode}", ${state.book}).`),
    h('p', null, h('a', { class: 'btn', href: replay, target: '_blank', rel: 'noopener' }, 'Watch this round in the game'), h('span', { class: 'small muted' }, ' Opens the game\'s replay mode in a new tab.'))));
}

/* ------------------------------------------------------------------ *
 * 7. Published files
 * ------------------------------------------------------------------ */

function idFormula() {
  const parts = [];
  let scale = 1;
  E.REEL_LENGTHS.forEach((len, r) => {
    parts.push(scale === 1 ? `s${r + 1}` : `${fmtInt(scale)}·s${r + 1}`);
    scale *= len;
  });
  parts.push(`${fmtInt(scale)}·dialStop`);
  return parts.join(' + ');
}

function describeFile(name) {
  let m = name.match(/^lookUpTable_(.+)_\d+\.csv$/);
  if (m) return `Lookup table for ${modeTitle(m[1])}: one row per book as id,weight,payout. Every weight is 1. The RGS draws a row with probability proportional to its weight; the payout is in hundredths of the base bet.`;
  m = name.match(/^books_(.+)\.jsonl\.zst$/);
  if (m) return `The books for ${modeTitle(m[1])}: one JSON object per line, zstd-compressed. Each holds the events the game client plays for that id.`;
  if (name === 'index.json') return 'The list of modes with each mode\'s cost and its two files. Stake Engine reads this first.';
  return 'Not a file this page knows.';
}

function renderFiles() {
  const box = $('files-body');
  const S = state.summary;
  const kids = [];
  if (S === undefined) kids.push(waiting('Loading math/summary.json.'));
  else if (S === null) kids.push(h('p', { class: 'error' }, `math/summary.json could not be read (${state.summaryError}), so there is no file list.`));
  else {
    const files = S.files && typeof S.files === 'object' ? Object.entries(S.files) : [];
    kids.push(h('p', { class: 'intro' }, `The Stake Engine "Math" upload, written to math/publish/ by node math/build.mjs. Names, sizes and hashes are as recorded in math/summary.json${S.generatedAt ? ` (built ${S.generatedAt})` : ''}. The files are build outputs and are not served from this site.`));
    if (!files.length) kids.push(h('p', { class: 'verdict' }, badge('wait', 'Not built'), ' math/summary.json lists no files: the full build has not been run.'));
    else {
      kids.push(h('ul', { class: 'files card' }, files.sort((a, b) => a[0].localeCompare(b[0])).map(([name, f]) => h('li', null,
        h('div', { class: 'file-head' }, h('strong', { class: 'mono' }, name), h('span', { class: 'muted' }, f && f.bytes != null ? `${fmtBytes(f.bytes)} (${fmtInt(f.bytes)} bytes)` : 'size not recorded')),
        h('div', { class: 'small' }, describeFile(name)),
        h('div', { class: 'file-hash' }, h('span', { class: 'muted small' }, 'sha256 '), h('span', { class: 'mono hash' }, (f && f.sha256) || 'not recorded'))))));
    }
    if (S.game && S.game.mathVersion !== E.GAME.mathVersion) kids.push(h('p', { class: 'error' }, `math/summary.json is for math version ${S.game.mathVersion}; the engine this page loaded is ${E.GAME.mathVersion}.`));
  }
  kids.push(
    h('h3', null, 'Book ids'),
    h('p', null, `Ids run from 1 to ${fmtInt(E.OUTCOMES)} in every mode. An id is the four stops written as one mixed-radix number:`),
    h('pre', { class: 'code' }, `id − 1 = ${idFormula()}\n\n${E.REELS.map((_, r) => `s${r + 1} = stop of reel ${r + 1}, 0 to ${E.REEL_LENGTHS[r] - 1}`).join('\n')}\ndialStop = stop of the dial, 0 to ${E.DIAL_LENGTH - 1}`),
    h('h3', null, 'Rebuild and verify'),
    h('p', null, 'From the gametest1/ folder. The build is deterministic, so the hashes above must come out the same.'),
    h('pre', { class: 'code' }, [
      'node math/build.mjs        # enumerate every mode, write math/publish/ and math/summary.json',
      'node --test math/test/     # unit tests of the rules engine',
      'python math/verify.py      # re-check the published files in Python, run Stake\'s script, write math/verification.json',
    ].join('\n')));
  box.replaceChildren(...kids);
}

/* ------------------------------------------------------------------ *
 * 8. Verification report
 * ------------------------------------------------------------------ */

/** True when the report simply is not there (as opposed to being there and unreadable). */
const verificationMissing = () => state.verification === null && /^HTTP 404/.test(state.verificationError || '');

const plain = (v) => (v == null ? '' : typeof v === 'number' ? fmtSig(v, 8) : typeof v === 'object' ? JSON.stringify(v) : String(v));

function renderVerification() {
  const box = $('verification-body');
  const V = state.verification;
  if (V === undefined) return box.replaceChildren(waiting('Loading math/verification.json.'));
  if (V === null) {
    return box.replaceChildren(h('div', { class: 'card' },
      verificationMissing()
        ? h('p', { class: 'verdict' }, badge('wait', 'Not run yet'), ' math/verification.json was not found.')
        : h('p', { class: 'error' }, `math/verification.json is there but could not be read: ${state.verificationError}.`),
      h('p', { class: 'small muted' }, 'Run python math/verify.py after node math/build.mjs. Until then, the published files have been checked only by the build itself.')));
  }
  const kids = [];
  kids.push(h('p', { class: `verdict ${V.pass === true ? 'pass' : V.pass === false ? 'fail' : ''}` },
    V.pass === true ? badge('pass', 'Pass') : V.pass === false ? badge('fail', 'Fail') : badge('wait', 'No verdict'),
    ' Overall result recorded by the verifier.',
    V.generatedAt ? ` Run ${plain(V.generatedAt)}` : '', V.python ? ` with Python ${plain(V.python)}.` : V.generatedAt ? '.' : ''));

  const modes = V.modes && typeof V.modes === 'object' ? Object.entries(V.modes) : [];
  if (!modes.length) kids.push(h('p', { class: 'muted' }, 'The report has no per-mode results.'));
  // The selected mode is shown in full; the others are one click away.
  modes.sort((a, b) => (b[0] === state.mode) - (a[0] === state.mode));
  for (const [name, vm] of modes) {
    if (!vm || typeof vm !== 'object') continue;
    const frac = Array.isArray(vm.rtpFraction) ? makeFrac(vm.rtpFraction[0], vm.rtpFraction[1]) : null;
    const L = state.live[name];
    const checks = Array.isArray(vm.checks) ? vm.checks : [];
    const failed = checks.filter((c) => c && c.pass === false).length;
    const checkTable = checks.length
      ? table([{ label: 'Check' }, { label: 'Result' }, { label: 'Detail' }], checks.map((c) => ({ rowClass: c && c.pass === false ? 'row-fail' : null, cells: [plain(c && c.name), passBadge(c ? c.pass : null), h('span', { class: 'detail' }, plain(c && c.detail))] })), { class: 'verify-tbl' })
      : null;
    const failedOnly = checks.filter((c) => c && c.pass === false);
    kids.push(h('div', { class: 'card' },
      h('h3', null, `${modeTitle(name)}: published files re-checked in Python`),
      h('dl', { class: 'kv' },
        h('dt', null, 'Books read'), h('dd', null, vm.books != null ? plain(vm.books) : 'not recorded'),
        h('dt', null, 'Lookup-table rows'), h('dd', null, vm.lutRows != null ? plain(vm.lutRows) : 'not recorded'),
        h('dt', null, 'RTP'), h('dd', null, frac ? h('span', { class: 'mono' }, `${fracText(frac)} = ${fracPctText(frac, 6)}`) : vm.rtp != null ? plain(vm.rtp) : 'not recorded'),
        h('dt', null, 'Against this browser'), h('dd', null, !frac ? 'no fraction to compare' : !L ? 'waiting for the enumeration' : sameFrac(frac, L.frac) ? h('span', null, badge('pass', 'Same'), ' the same fraction as the live enumeration') : h('span', null, badge('fail', 'Differs'), ` the live enumeration gives ${fracText(L.frac)}`))),
      checks.length
        ? h('div', null,
          h('p', { class: 'verdict' }, failed ? badge('fail', `${failed} failing`) : badge('pass', 'All pass'), ` ${checks.length} checks recorded, ${checks.length - failed} pass.`),
          failedOnly.length ? h('ul', { class: 'fail-list' }, failedOnly.map((c) => h('li', null, h('strong', null, plain(c.name)), c.detail ? `: ${plain(c.detail)}` : ''))) : null,
          name === state.mode ? checkTable : h('details', null, h('summary', null, `Show the ${checks.length} checks for ${modeTitle(name)}`), checkTable))
        : h('p', { class: 'muted' }, 'No checks recorded for this mode.')));
  }

  const st = V.stake;
  if (st && typeof st === 'object') {
    const issues = Array.isArray(st.submissionIssues) ? st.submissionIssues : null;
    const riskF = Array.isArray(st.riskFailures) ? st.riskFailures : null;
    const stats = st.stats && typeof st.stats === 'object' ? Object.entries(st.stats).filter(([, v]) => v && typeof v === 'object') : [];
    const keys = [];
    for (const [, v] of stats) for (const k of Object.keys(v)) if (!keys.includes(k)) keys.push(k);
    kids.push(h('div', { class: 'card' },
      h('h3', null, 'Stake\'s own script'),
      h('p', { class: 'small muted' }, `${st.script ? plain(st.script) : 'script not recorded'}${st.commit ? `, commit ${plain(st.commit)}` : ''}, run by the verifier against the published files.`),
      h('p', { class: 'verdict' }, issues === null ? badge('wait', 'n/a') : issues.length ? badge('fail', `${issues.length} submission issues`) : badge('pass', 'No submission issues')),
      issues && issues.length ? h('ul', { class: 'fail-list' }, issues.map((x) => h('li', null, plain(x)))) : null,
      h('p', { class: 'verdict' }, riskF === null ? badge('wait', 'n/a') : riskF.length ? badge('fail', `${riskF.length} risk checks failing`) : badge('pass', 'No risk check failing')),
      riskF && riskF.length ? h('ul', { class: 'fail-list' }, riskF.map((x) => h('li', null, plain(x)))) : null,
      stats.length ? table([{ label: 'Statistic from the script' }, ...stats.map(([m]) => ({ label: modeTitle(m), num: true }))], keys.map((k) => [k, ...stats.map(([, v]) => plain(v[k]))]), { rowHead: true }) : null));
  } else kids.push(h('p', { class: 'muted' }, 'The report has no result from Stake\'s script.'));
  box.replaceChildren(...kids);
}

/* ------------------------------------------------------------------ *
 * Boot
 * ------------------------------------------------------------------ */

function renderAll() {
  renderModeSwitches();
  renderNumbers();
  renderModel();
  renderRtp();
  renderDistribution();
  renderChecks();
  renderExplorer();
  renderFiles();
  renderVerification();
}

async function loadJson(path, key, errKey) {
  try {
    const res = await fetch(new URL(path, import.meta.url), { cache: 'no-cache' });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    state[key] = await res.json();
  } catch (err) {
    state[key] = null;
    state[errKey] = String(err.message || err);
  }
  renderRtpResult();
  renderRtpC();
  renderFiles();
  renderVerification();
}

function boot() {
  renderHeader();
  buildMonteCarlo();
  buildExplorerControls();
  applyHash({ scroll: false });
  initialSection = state.section;
  renderAll();
  if (initialSection) $(initialSection).scrollIntoView();
  setupToc();

  for (const type of ['wheel', 'touchstart', 'keydown', 'pointerdown']) addEventListener(type, () => { userMoved = true; }, { passive: true, once: true });
  addEventListener('hashchange', () => {
    const before = state.mode;
    applyHash({ scroll: true });
    if (before !== state.mode) cancelMonteCarlo();
    renderAll();
    writeHash();
  });
  document.addEventListener('click', (e) => {
    const a = e.target.closest && e.target.closest('a[data-jump]');
    if (!a) return;
    e.preventDefault();
    $(a.dataset.jump).scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  });

  let resizeQueued = false;
  let lastWidth = innerWidth;
  addEventListener('resize', () => {
    if (innerWidth === lastWidth || resizeQueued) return;
    resizeQueued = true;
    requestAnimationFrame(() => {
      resizeQueued = false;
      lastWidth = innerWidth;
      renderBandChart();
      renderMonteCarlo();
    });
  });

  startWorker();
  runEnumeration();
  if (state.enum.error) renderAll();
  loadJson('../math/summary.json', 'summary', 'summaryError');
  loadJson('../math/verification.json', 'verification', 'verificationError');
}

boot();
