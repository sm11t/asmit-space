/**
 * Browser test kit: a mock Stake Engine RGS over HTTP and helpers that drive the
 * game in headless Chromium. See browser.test.mjs for how to run it.
 *
 *   GAME_URL     where the game is served   (default http://localhost:8790/gametest1/play/)
 *   CHROME_PATH  a Chromium binary          (default: the one Playwright installed)
 */
import { chromium } from 'playwright-core';
import http from 'node:http';
import * as engine from '../play/js/engine.js';
export { engine };
export const BASE = process.env.GAME_URL || 'http://localhost:8790/gametest1/play/';
export const ORIGIN = new URL(BASE).origin;
export const SHOTS = new URL('./shots/', import.meta.url).pathname;
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export async function launch(opts = {}) { return chromium.launch({ executablePath: process.env.CHROME_PATH || undefined, ...opts }); }

export async function open(browser, { query = '', width = 1200, height = 675, context = null, init = null, base = BASE, ctxOpts = {} } = {}) {
  const ctx = context || await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 1, ...ctxOpts });
  const page = await ctx.newPage();
  const log = { console: [], errors: [], requests: [], external: [] };
  page.on('console', (m) => log.console.push(`${m.type()}: ${m.text()}`));
  page.on('pageerror', (e) => log.errors.push('pageerror ' + String(e)));
  page.on('request', (r) => { log.requests.push(r.method() + ' ' + r.url()); });
  if (init) await page.addInitScript(init);
  await page.goto(base + (query ? '?' + query : ''));
  return { page, ctx, log };
}
export const waitIdle = (page, timeout = 30000) => page.waitForFunction(() => document.documentElement.dataset.phase === 'idle', null, { timeout });
export const waitRound = (page, timeout = 5000) => page.waitForFunction(() => document.documentElement.dataset.phase === 'round', null, { timeout });
export const hud = (page) => page.evaluate(() => {
  const q = (s) => document.querySelector(s);
  return {
    balance: q('#balance').textContent, balanceMicro: Number(q('#balance').dataset.micro),
    win: q('#win').textContent, winMicro: Number(q('#win').dataset.micro),
    bet: q('#bet').textContent, betMicro: Number(q('#bet').dataset.micro),
    message: q('#message').textContent, dial: q('#dialValue').textContent,
    phase: document.documentElement.dataset.phase,
    modal: q('.modal') ? q('.modal').innerText.replace(/\n+/g, ' | ') : null,
    spinDisabled: q('#btnSpin').disabled, spinFace: q('#btnSpin').dataset.face,
    auto: q('#autoplayCount').textContent, modeOn: q('#modeSwitch').getAttribute('aria-checked'),
  };
});

/* ---------- book finder ---------- */
export function findBook(mode, pred, start = 1, step = 7919) {
  for (let i = 0, id = start; i < engine.OUTCOMES; i++, id = ((id - 1 + step) % engine.OUTCOMES) + 1) {
    const b = engine.toBook(mode, id);
    if (pred(b)) return b;
  }
  return null;
}

/* ---------- mock RGS following rgs-api.md ---------- */
export async function startMock(port, opts = {}) {
  const m = {
    port,
    shape: 'doc', // 'doc' = exactly rgs-api.md fields; 'real' = Stake's actual round object (betID, amount, payout, active, mode, event)
    balance: 1000 * 1e6, currency: 'USD',
    config: {
      gameID: 'mock', minBet: 100000, maxBet: 100000000, stepBet: 100000, defaultBetLevel: 1000000,
      betLevels: [100000, 200000, 400000, 600000, 800000, 1000000, 2000000, 5000000, 10000000, 50000000, 100000000], betModes: {},
      jurisdiction: { socialCasino: false, disabledFullscreen: false, disabledTurbo: false, disabledSuperTurbo: false, disabledAutoplay: false, disabledSlamstop: false, disabledSpacebar: false, disabledBuyFeature: false, displayNetPosition: false, displayRTP: false, displaySessionTimer: false, minimumRoundDuration: 0 },
    },
    round: null, // server-side active/last round (internal)
    authenticated: false,
    queue: [], // forced book ids
    defaultBook: null,
    delay: {}, // path -> ms
    fail: {}, // path -> [{status, body} | 'drop' | 'dropAfter'] consumed in order
    log: [],
    activeBetError: 'ERR_VAL',
    ...opts,
  };
  const roundOut = (r) => {
    if (!r) return null;
    if (m.shape === 'real') return { betID: r.betID, amount: r.amount, payout: r.payout, payoutMultiplier: r.payoutMultiplier, active: r.active, state: r.state, mode: r.mode, event: r.event };
    return { payoutMultiplier: r.payoutMultiplier, costMultiplier: r.costMultiplier, state: r.state };
  };
  let betID = 1000;
  const server = http.createServer(async (req, res) => {
    const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'content-type', 'Access-Control-Allow-Methods': 'GET,POST,OPTIONS' };
    if (req.method === 'OPTIONS') { res.writeHead(204, cors); res.end(); return; }
    let raw = '';
    for await (const c of req) raw += c;
    let body = null;
    try { body = raw ? JSON.parse(raw) : null; } catch { body = { __unparsed: raw }; }
    const path = req.url.split('?')[0];
    const entry = { t: Date.now(), method: req.method, path, body, headers: { 'content-type': req.headers['content-type'] }, status: null };
    m.log.push(entry);
    const send = (status, obj) => { entry.status = status; entry.res = obj; res.writeHead(status, { ...cors, 'Content-Type': 'application/json' }); res.end(JSON.stringify(obj)); };
    const key = Object.keys(m.delay).find((k) => path.startsWith(k));
    if (key) await sleep(m.delay[key]);
    const fkey = Object.keys(m.fail).find((k) => path.startsWith(k));
    const failure = fkey && m.fail[fkey].length ? m.fail[fkey].shift() : null;
    if (failure === 'drop') { entry.status = 'dropped'; req.socket.destroy(); return; }
    if (failure && failure !== 'dropAfter') { send(failure.status, failure.body); return; }
    const drop = failure === 'dropAfter';
    const finish = (status, obj) => { if (drop) { entry.status = 'processed-then-dropped'; entry.res = obj; req.socket.destroy(); } else send(status, obj); };
    const bal = () => ({ amount: m.balance, currency: m.currency });

    if (path === '/wallet/authenticate') {
      if (!body?.sessionID) return send(401, { error: 'ERR_IS' });
      m.authenticated = true;
      return finish(200, { balance: bal(), round: m.round && (m.round.active || m.returnLastRound) ? roundOut(m.round) : null, config: m.config, meta: null });
    }
    if (path.startsWith('/bet/replay/')) {
      const [, , , game, version, mode, event] = path.split('/');
      entry.replay = { game, version, mode, event };
      const id = Number(event);
      let md; try { md = engine.getMode(mode); } catch { return send(404, { error: 'NOT_FOUND' }); }
      if (!Number.isInteger(id) || id < 1 || id > engine.OUTCOMES) return send(404, { error: 'NOT_FOUND' });
      const book = engine.toBook(md.name, id);
      return finish(200, { payoutMultiplier: book.payoutMultiplier / 100, costMultiplier: md.cost, state: book.events });
    }
    if (!m.authenticated || !body?.sessionID) return send(400, { error: 'ERR_IS' });
    if (path === '/wallet/balance') return finish(200, { balance: bal() });
    if (path === '/wallet/play') {
      const { amount, mode } = body;
      let md; try { md = engine.getMode(mode); } catch { return send(400, { error: 'ERR_VAL' }); }
      if (!Number.isInteger(amount) || amount < m.config.minBet || amount > m.config.maxBet || amount % m.config.stepBet) return send(400, { error: 'ERR_VAL' });
      if (m.round?.active) return send(400, { error: m.activeBetError });
      const debit = amount * md.cost;
      if (debit > m.balance) return send(400, { error: 'ERR_IPB' });
      const id = m.queue.length ? m.queue.shift() : (m.defaultBook ?? (1 + Math.floor(Math.random() * engine.OUTCOMES)));
      const book = engine.toBook(md.name, id);
      const pm = book.payoutMultiplier / 100;
      m.balance -= debit;
      m.round = { betID: betID++, amount, payout: Math.round(amount * pm), payoutMultiplier: pm, costMultiplier: md.cost, active: pm > 0, state: book.events, mode: String(mode), event: null, bookID: id };
      entry.bookID = id; entry.debit = debit; entry.payout = m.round.payout;
      return finish(200, { balance: bal(), round: roundOut(m.round) });
    }
    if (path === '/wallet/end-round') {
      if (m.round?.active) { m.balance += m.round.payout; m.round.active = false; entry.credited = m.round.payout; }
      else if (m.endRoundStrict) return send(400, { error: 'ERR_VAL' });
      return finish(200, { balance: bal() });
    }
    if (path === '/bet/event') { if (m.round) m.round.event = String(body.event); return finish(200, { event: String(body.event) }); }
    return send(404, { error: 'NOT_FOUND' });
  });
  await new Promise((r) => server.listen(port, r));
  m.close = () => new Promise((r) => { server.closeAllConnections?.(); server.close(r); });
  m.calls = (p) => m.log.filter((e) => e.path.startsWith(p));
  m.url = `http://localhost:${port}`;
  m.query = (extra = '') => `sessionID=sess-1&rgs_url=${encodeURIComponent(m.url)}&lang=en&currency=${m.currency}&device=desktop${extra ? '&' + extra : ''}`;
  return m;
}

/** What is actually painted: board[reel][row] symbol ids from the cells in the window, and the dial stop under the pointer. */
export const readScreen = (page) => page.evaluate(() => {
  const board = [...document.querySelectorAll('#reels .reel')].map((reel) => {
    const cells = [...reel.querySelectorAll('.cell')].map((c) => {
      const m = /translate3d\(0(?:px)?, (-?[\d.]+)px/.exec(c.style.transform) || [0, NaN];
      const sym = c.querySelector('.sym');
      const bg = sym.style.backgroundImage;
      const id = (/symbol-([a-z0-9]+)(?:-blur)?\.\w+/i.exec(bg) || [0, sym.textContent])[1];
      return { y: Number(m[1]), id: String(id).toUpperCase() };
    }).filter((c) => c.y > -10 && c.y < 3 * 144 - 10).sort((a, b) => a.y - b.y);
    return cells.map((c) => c.id);
  });
  const stops = [...document.querySelectorAll('.dial-stop')];
  const under = stops.findIndex((s) => s.classList.contains('is-under'));
  const rot = document.querySelector('.dial-rotor').style.transform;
  return { board, dialUnder: under, dialText: document.querySelector('#dialValue').textContent, rot };
});
export function expectedScreen(mode, id) {
  const b = engine.toBook(mode, id);
  const reveal = b.events.find((e) => e.type === 'reveal');
  const unlock = b.events.find((e) => e.type === 'keyUnlock');
  return { board: (unlock || reveal).board, landed: reveal.board, dialStop: reveal.dialStop, mult: reveal.dialMultiplier, payout: b.payoutMultiplier / 100 };
}
export const fmtLog = (m, from = 0) => m.log.slice(from).map((e) => `${e.path.replace('/wallet/', '')}${e.body?.amount ? '(' + e.body.amount + ',' + e.body.mode + ')' : ''}:${e.status}`).join(', ');
