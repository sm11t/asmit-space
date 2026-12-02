/**
 * Browser checks against a mock RGS: lost answers, resume, bet levels, currency,
 * text fit at every required size, and replay. Prints PASS or FAIL per check.
 *
 *   npm i --no-save playwright-core && npx playwright-core install chromium-headless-shell
 *   python3 -m http.server 8790 --directory ..      (from gametest1/: serves the repo root)
 *   node qa/browser.test.mjs
 */
import { launch, open, startMock, hud, waitIdle, sleep, SHOTS, engine, findBook } from './lib.mjs';
import fs from 'node:fs';
fs.mkdirSync(SHOTS, { recursive: true });
setTimeout(() => { console.log('TIMEOUT'); process.exit(2); }, 280000);
const B = JSON.parse(fs.readFileSync(new URL('./books.json', import.meta.url)));
const browser = await launch();
let failed = 0;
const check = (name, ok, detail = '') => { if (!ok) failed++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  — ' + detail : ''}`); };
const untilIdleOrModal = async (page, ms = 20000) => { const t = Date.now(); await sleep(400); while (Date.now() - t < ms) { const h = await hud(page); if (h.phase === 'idle' || h.modal) return h; await sleep(100); } return hud(page); };
const settled = async (page, ms = 25000) => { const t = Date.now(); await sleep(600); while (Date.now() - t < ms) { const h = await hud(page); if (h.phase === 'idle' && !h.modal) { await sleep(300); const h2 = await hud(page); if (h2.phase === 'idle' && !h2.modal) return h2; } await sleep(100); } return hud(page); };
const paths = (m, from = 0) => m.log.slice(from).map((e) => `${e.path.split('/').pop()}:${e.status}`).join(' ');
const loss = findBook('base', (b) => b.payoutMultiplier === 0).id;
const win = findBook('base', (b) => b.payoutMultiplier === 20).id; // 0.2x
let port = 8830;
// Drop at the browser, so Chromium does not quietly retry the request.
async function dropNext(page, path, { after }) {
  let done = false;
  await page.route('**' + path, async (route) => {
    if (done) return route.continue();
    done = true;
    if (after) { try { await route.fetch(); } catch {} }
    await route.abort('connectionreset');
  });
}

for (const shape of ['real', 'doc']) {
  // 2a. lost play response, losing round
  {
    const m = await startMock(port++, { shape, returnLastRound: shape === 'real' }); m.queue = [loss];
    const { page } = await open(browser, { query: m.query() }); await waitIdle(page);
    await dropNext(page, '/wallet/play', { after: true });
    await page.click('#btnSpin'); const h = await untilIdleOrModal(page);
    check(`[${shape}] lost play (loss): error shown`, Boolean(h.modal));
    await page.click('.modal .action-primary'); const h2 = await settled(page);
    check(`[${shape}] lost play (loss): balance true after dialog`, h2.balanceMicro === m.balance, `hud ${h2.balance} server ${m.balance / 1e6}`);
    const n = m.log.length; await page.click('#btnSpin'); const h3 = await settled(page);
    check(`[${shape}] lost play (loss): next spin plays`, m.log.slice(n).some((e) => e.path === '/wallet/play' && e.status === 200) && h3.balanceMicro === m.balance && !h3.modal, paths(m, n));
    await page.context().close(); await m.close();
  }
  // 2b. lost play response, winning round
  {
    const m = await startMock(port++, { shape, returnLastRound: shape === 'real' }); m.queue = [win];
    const { page } = await open(browser, { query: m.query() }); await waitIdle(page);
    await dropNext(page, '/wallet/play', { after: true });
    await page.click('#btnSpin'); await untilIdleOrModal(page);
    await page.click('.modal .action-primary'); const h2 = await settled(page);
    check(`[${shape}] lost play (win): round shown and collected`, h2.balanceMicro === m.balance && m.balance === 1000e6 - 1e6 + 0.2e6 && h2.winMicro === 0.2e6, `hud ${h2.balance} win ${h2.win} server ${m.balance / 1e6} | ${paths(m)}`);
    const n = m.log.length; await page.click('#btnSpin'); const h3 = await settled(page);
    check(`[${shape}] lost play (win): next spin plays`, m.log.slice(n).some((e) => e.path === '/wallet/play' && e.status === 200) && h3.balanceMicro === m.balance && !h3.modal, paths(m, n));
    await page.context().close(); await m.close();
  }
  // 3. lost end-round response, strict RGS refuses a repeat
  {
    const m = await startMock(port++, { shape, returnLastRound: shape === 'real', endRoundStrict: true }); m.queue = [win];
    const { page } = await open(browser, { query: m.query() }); await waitIdle(page);
    await dropNext(page, '/wallet/end-round', { after: true });
    await page.click('#btnSpin'); const h = await untilIdleOrModal(page, 25000);
    check(`[${shape}] lost end-round: error shown`, Boolean(h.modal));
    await page.click('.modal .action-primary'); const h2 = await settled(page);
    check(`[${shape}] lost end-round: balance true after dialog`, h2.balanceMicro === m.balance && m.balance === 999.2e6, `hud ${h2.balance} server ${m.balance / 1e6} modal ${h2.modal}`);
    const n = m.log.length; await page.click('#btnSpin'); const h3 = await settled(page);
    check(`[${shape}] lost end-round: game not locked`, m.log.slice(n).some((e) => e.path === '/wallet/play' && e.status === 200) && h3.balanceMicro === m.balance && !h3.modal, paths(m, n));
    await page.context().close(); await m.close();
  }
  // 3b. end-round fails outright (never reaches the RGS), then the network returns
  {
    const m = await startMock(port++, { shape, returnLastRound: shape === 'real', endRoundStrict: true }); m.queue = [win];
    const { page } = await open(browser, { query: m.query() }); await waitIdle(page);
    await dropNext(page, '/wallet/end-round', { after: false });
    await page.click('#btnSpin'); await untilIdleOrModal(page, 25000);
    await page.click('.modal .action-primary'); const h2 = await settled(page);
    check(`[${shape}] dropped end-round: win collected on recovery`, h2.balanceMicro === m.balance && m.balance === 999.2e6, `hud ${h2.balance} server ${m.balance / 1e6} | ${paths(m)}`);
    await page.context().close(); await m.close();
  }
  // 4. open winning round at boot
  {
    const m = await startMock(port++, { shape, endRoundStrict: true });
    const book = engine.toBook('base', win); m.balance -= 1e6;
    m.round = { betID: 5, amount: 1e6, payout: 0.2e6, payoutMultiplier: 0.2, costMultiplier: 1, active: true, state: book.events, mode: 'BASE', event: null };
    const { page } = await open(browser, { query: m.query() }); const h = await settled(page);
    check(`[${shape}] open round at boot is resumed and collected`, m.balance === 999.2e6 && h.balanceMicro === m.balance && m.calls('/wallet/end-round').length === 1, `server ${m.balance / 1e6} | ${paths(m)}`);
    const n = m.log.length; await page.click('#btnSpin'); const h3 = await settled(page);
    check(`[${shape}] after resume: next spin plays`, m.log.slice(n).some((e) => e.path === '/wallet/play' && e.status === 200) && !h3.modal, paths(m, n));
    await page.context().close(); await m.close();
  }
}

// 5. resumed key round: no celebration for 2.04x of its cost; switch shows the mode
{
  const m = await startMock(port++, { shape: 'real' });
  const book = engine.toBook('key', B.keyBigRatio); m.balance -= 10e6;
  m.round = { betID: 5, amount: 1e6, payout: 20.4e6, payoutMultiplier: 20.4, costMultiplier: 10, active: true, state: book.events, mode: 'KEY', event: null };
  const { page } = await open(browser, { query: m.query() });
  const seen = new Set(); const t = Date.now();
  while (Date.now() - t < 15000) { const b = await page.evaluate(() => { const n = document.querySelector('#banner'); return n.hidden ? null : n.dataset.tier; }); if (b) seen.add(b); if ((await hud(page)).phase === 'idle' && Date.now() - t > 2500) break; await sleep(80); }
  const h = await hud(page);
  check('resumed key round: no banner', seen.size === 0, JSON.stringify([...seen]));
  check('resumed key round: Master Key switch on, win collected', h.modeOn === 'true' && h.balanceMicro === m.balance, `modeOn ${h.modeOn}`);
  await page.context().close(); await m.close();
}

// 6. off-step levels, 7. currency sent with play
{
  const m = await startMock(port++, { shape: 'real', currency: 'EUR' });
  m.config = { ...m.config, minBet: 100000, maxBet: 10000000, stepBet: 50000, defaultBetLevel: 250000, betLevels: [100000, 250000, 500000, 750000, 1000000, 10000000] };
  const { page } = await open(browser, { query: m.query().replace('currency=EUR', 'currency=USD') }); await waitIdle(page);
  await page.click('#btnBet');
  const chips = await page.$$eval('.chip', (c) => c.map((x) => x.textContent));
  check('every listed bet level offered', chips.length === 6, chips.join(' '));
  await page.keyboard.press('Escape'); await sleep(200);
  check('default level 0.25 kept', (await hud(page)).betMicro === 250000);
  m.queue = [loss]; await page.click('#btnSpin'); await settled(page);
  const sent = m.calls('/wallet/play')[0]?.body;
  check('play sends the session currency', sent?.currency === 'EUR', JSON.stringify(sent));
  await page.context().close(); await m.close();
}

// 1. nothing clipped on any plate, any required size
{
  const sizes = [[1200, 675], [1024, 576], [800, 450], [400, 225], [425, 812], [375, 667], [320, 568]];
  const cases = [['USD', 1000e6, 949588, 100e6], ['MXN', 123456789.12e6, 949588, 100e6], ['JPY', 1001422640e6, 949588, 100e6], ['ARS', 1000e6, 696873, 50e6]];
  const worst = [];
  for (const [currency, balance, book, bet] of cases) {
    const m = await startMock(port++, { shape: 'real', currency, balance });
    m.config = { ...m.config, defaultBetLevel: bet, maxBet: 1000e6, betLevels: [...m.config.betLevels, 1000e6] };
    for (const [width, height] of sizes) {
      m.queue = [book];
      const { page } = await open(browser, { query: m.query(), width, height }); await waitIdle(page);
      if (currency === 'MXN') await page.click('#btnBetPlus');
      await page.click('#btnSpin'); await sleep(300); await page.click('#btnSpin').catch(() => {}); await settled(page);
      const r = await page.evaluate(() => ['#balance', '#win', '#bet'].map((sel) => { const n = document.querySelector(sel); const range = document.createRange(); range.selectNodeContents(n); const t = range.getBoundingClientRect(); const box = n.closest('.plate').getBoundingClientRect(); return { sel, text: n.textContent, clips: t.left < box.left - 0.5 || t.right > box.right + 0.5, px: Number((parseFloat(getComputedStyle(n).fontSize) * box.width / n.closest('.plate').offsetWidth).toFixed(1)) }; }));
      for (const x of r) { if (x.clips) worst.push(`${width}x${height} ${x.sel} "${x.text}"`); }
      if (width === 400 && currency !== 'ARS') { await page.screenshot({ path: SHOTS + `re-fit-${currency}-400.png` }); console.log(`      400x225 ${currency}: ` + r.map((x) => `${x.sel} "${x.text}" ${x.px}px`).join(' | ')); }
      await page.context().close();
    }
    await m.close();
  }
  check('no plate amount clipped at any required size', worst.length === 0, worst.join('; '));
}

// 9. replay: result card off the board; key round says what it cost
{
  for (const [width, height] of [[1200, 675], [400, 225], [320, 568]]) {
    const { page } = await open(browser, { query: `replay=true&game=vault-tumblers&version=1&mode=key&event=${B.keyBigRatio}&amount=1000000&currency=USD`, width, height });
    await page.waitForSelector('#replayPlay:not([hidden])'); await sleep(300);
    const info = await page.textContent('#replayInfo');
    await page.click('#replayPlay'); await sleep(300); await page.click('#btnSpin').catch(() => {});
    await page.waitForFunction(() => !document.querySelector('#replayCard').hidden, null, { timeout: 20000 }); await sleep(400);
    const o = await page.evaluate(() => { const a = document.querySelector('#replayCard').getBoundingClientRect(); const b = document.querySelector('#reels').getBoundingClientRect(); const overlap = !(a.right <= b.left || a.left >= b.right || a.bottom <= b.top || a.top >= b.bottom); return { overlap, card: [a.left, a.top, a.right, a.bottom].map(Math.round), vw: innerWidth, vh: innerHeight, text: document.querySelector('#replayCard').innerText.replace(/\n+/g, ' | ') }; });
    check(`replay ${width}x${height}: result card clear of the reels and on screen`, !o.overlap && o.card[0] >= 0 && o.card[1] >= 0 && o.card[2] <= o.vw && o.card[3] <= o.vh, JSON.stringify(o));
    if (width === 1200) check('replay key round states the round cost', /\$10\.00/.test(info), info);
    await page.screenshot({ path: SHOTS + `re-replay-${width}.png` });
    await page.context().close();
  }
}

console.log(failed ? `\n${failed} FAILED` : '\nALL PASS');
await browser.close(); process.exit(failed ? 1 : 0);
