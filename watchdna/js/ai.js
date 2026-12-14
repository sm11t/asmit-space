/* The AI layer on the dealer pipelines, drawn for this page: a repair told in five plates,
   and one run's diff being triaged. These are illustrations, not the system itself.
   Every brand, endpoint, field name, dealer and run here is sample data. */
(function () {
  'use strict';

  const { BRANDS, store } = window.WD;
  const isStatic = document.documentElement.classList.contains('static');
  const $ = (s, el) => (el || document).querySelector(s);
  const $$ = (s, el) => Array.from((el || document).querySelectorAll(s));
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  // Counted once, before the admin console can edit anything, so every figure on the plates agrees.
  const CARRIED = {};
  BRANDS.forEach((b) => { CARRIED[b] = store.dealers.filter((d) => d.brands.includes(b)); });

  /* ================= The repair, in five plates ================= */

  // The brand whose locator breaks in the story.
  const BRAND = 'Corvane';
  const SITE = BRAND.toLowerCase() + '.example';   // .example is reserved, so this can never be a real site
  const OLD_PATH = '/stores.json';
  const NEW_PATH = '/api/v3/boutiques';

  const PIN_D = 'M12 31C12 31 2 19.6 2 12a10 10 0 0 1 20 0c0 7.6-10 19-10 19Z';
  const svg = (body) => `<svg class="pl" viewBox="0 0 480 380" aria-hidden="true">${body}</svg>`;
  // A paper card with a browser bar, the way the locator frame is drawn higher up the page.
  const browserCard = (x, y, w, h, url) =>
    `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="10" class="pl-paper"/>` +
    `<path d="M${x} ${y + 10}a10 10 0 0 1 10-10h${w - 20}a10 10 0 0 1 10 10v16H${x}Z" class="pl-bar-top"/>` +
    [0, 1, 2].map((i) => `<circle cx="${x + 14 + i * 10}" cy="${y + 13}" r="3" class="pl-dot"/>`).join('') +
    `<text x="${x + w / 2 + 10}" y="${y + 17}" text-anchor="middle" class="mono pl-url">${url}</text>`;

  // 1. The endpoint the pipeline reads stops answering.
  function plateBreak(n) {
    const bars = [n, n, n, n, n, 0], bw = 46, gap = 26, base = 346, tall = 56;
    const chart = bars.map((v, i) => {
      const h = v ? tall : 3, x = 28 + i * (bw + gap);
      return `<g class="a-in" style="--i:${500 + i * 120}"><rect x="${x}" y="${base - h}" width="${bw}" height="${h}" rx="3" class="${v ? 'pl-gold' : 'pl-bad'}"/>` +
        `<text x="${x + bw / 2}" y="${base - h - 8}" text-anchor="middle" class="pl-num${v ? '' : ' is-bad'}">${v}</text></g>`;
    }).join('');
    const rows = [0, 1, 2].map((i) => {
      const y = 92 + i * 30;
      return `<circle cx="46" cy="${y}" r="4" class="pl-ghost"/><rect x="58" y="${y - 5}" width="112" height="7" rx="3.5" class="pl-ghost"/><rect x="58" y="${y + 7}" width="72" height="5" rx="2.5" class="pl-ghost"/>`;
    }).join('');
    return svg(
      `<text x="28" y="34" class="k">BRAND LOCATOR</text>` +
      browserCard(28, 46, 196, 150, SITE) +
      `<g opacity=".5">${rows}</g>` +
      `<g class="a-pop" style="--i:700"><rect x="66" y="112" width="120" height="30" rx="15" class="pl-bad"/><text x="126" y="131.5" text-anchor="middle" class="pl-chip-t">404 Not Found</text></g>` +
      `<text x="28" y="218" class="mono pl-dim">GET ${OLD_PATH}</text>` +
      `<line x1="224" y1="121" x2="252" y2="121" class="pl-wire"/><line x1="272" y1="121" x2="300" y2="121" class="pl-wire is-cut"/>` +
      `<circle cx="226" cy="121" r="3" class="pl-flow"/>` +
      `<g class="pl-x"><path d="M256 115l12 12M268 115l-12 12"/></g>` +
      `<text x="300" y="64" class="k">DEALER PIPELINE</text>` +
      `<rect x="300" y="76" width="152" height="90" rx="12" class="pl-node"/>` +
      `<text x="316" y="112" class="serif pl-name">${BRAND}</text>` +
      `<g class="a-in" style="--i:1000"><circle cx="321" cy="140" r="4" class="pl-bad"/><text x="332" y="144.5" class="pl-note is-bad">0 dealers read</text></g>` +
      `<text x="28" y="262" class="k">DEALERS READ, LAST SIX RUNS</text>` +
      `<line x1="28" y1="${base + .5}" x2="452" y2="${base + .5}" class="pl-rule"/>` + chart
    );
  }

  // 2. The agent goes back to the brand's site and finds where the dealers are published now.
  function plateFind() {
    const rows = [['/', ''], [OLD_PATH, 'gone'], ['/collections', ''], ['/boutiques', ''], [NEW_PATH, 'found'], ['/contact', '']];
    const list = rows.map(([path, kind], i) => {
      const y = 100 + i * 38;
      if (kind === 'gone') return `<text x="46" y="${y}" class="mono is-gone">${path}</text><line x1="44" y1="${y - 4}" x2="${48 + path.length * 7.6}" y2="${y - 4}" class="pl-strike"/><text x="264" y="${y}" text-anchor="end" class="pl-tag is-bad">404</text>`;
      if (kind === 'found') return `<rect x="36" y="${y - 20}" width="234" height="30" rx="8" class="pl-hit a-in" style="--i:2500"/><text x="46" y="${y}" class="mono is-ink">${path}</text><text x="264" y="${y}" text-anchor="end" class="pl-tag is-ok a-in" style="--i:2700">200</text>`;
      return `<text x="46" y="${y}" class="mono is-soft">${path}</text>`;
    }).join('');
    return svg(
      browserCard(28, 40, 250, 300, SITE) + list +
      `<g class="loupe"><circle cx="208" cy="95" r="18" class="loupe-glass"/><circle cx="208" cy="95" r="18" class="loupe-rim"/><line x1="221" y1="108" x2="235" y2="122" class="loupe-arm"/></g>` +
      `<line x1="278" y1="130" x2="304" y2="130" class="pl-wire"/><circle cx="278" cy="130" r="3" class="pl-gold"/>` +
      `<text x="304" y="52" class="k">REPAIR AGENT</text>` +
      `<rect x="304" y="64" width="148" height="132" rx="12" class="pl-node"/>` +
      `<rect x="320" y="86" width="116" height="30" rx="15" class="pl-pill"/><text x="378" y="105.5" text-anchor="middle" class="pl-pill-t">LangGraph</text>` +
      `<rect x="320" y="126" width="116" height="30" rx="15" class="pl-pill"/><text x="378" y="145.5" text-anchor="middle" class="pl-pill-t">Claude API</text>` +
      `<text x="378" y="180" text-anchor="middle" class="pl-note is-dim">reads the brand&rsquo;s site</text>` +
      `<g class="a-in" style="--i:2900"><text x="304" y="240" class="k">NEW ENDPOINT</text>` +
      `<text x="304" y="264" class="mono is-gold">${SITE}</text><text x="304" y="283" class="mono is-gold">${NEW_PATH}</text>` +
      `<circle cx="309" cy="306" r="4" class="pl-ok"/><text x="320" y="310.5" class="pl-note is-ok">answers with dealers</text></g>`
    );
  }

  // 3. The new source names things differently, so its fields are mapped onto the directory's.
  function plateMap(d) {
    const left = ['maison', 'boutiqueName', 'geo.lat, geo.lng', 'location.town', 'location.street'];
    const right = [['NAME', d.name], ['ADDRESS', d.addr], ['CITY', d.city], ['COORDINATES', '44.02, −78.91'], ['BRAND', BRAND]];
    const to = [4, 0, 3, 2, 1];   // left row i feeds right row to[i]
    const Y = (i) => 104 + i * 50;
    const order = (i) => to[i];   // lines draw in the order the record reads, top to bottom
    return svg(
      `<rect x="28" y="40" width="186" height="304" rx="10" class="pl-paper"/><text x="44" y="66" class="k k-ink">NEW SOURCE</text>` +
      left.map((f, i) => `<text x="44" y="${Y(i) + 4}" class="mono is-ink">${f}</text>${i ? `<line x1="44" y1="${Y(i) - 25}" x2="198" y2="${Y(i) - 25}" class="pl-hair"/>` : ''}`).join('') +
      `<rect x="266" y="40" width="186" height="304" rx="12" class="pl-node"/><text x="282" y="66" class="k">DIRECTORY RECORD</text>` +
      right.map(([k, v], i) => `<text x="282" y="${Y(i) - 8}" class="pl-field">${k}</text><text x="282" y="${Y(i) + 11}" class="pl-value a-in" style="--i:${650 + i * 380}">${esc(v)}</text>${i ? `<line x1="282" y1="${Y(i) - 25}" x2="436" y2="${Y(i) - 25}" class="pl-hair is-dark"/>` : ''}`).join('') +
      left.map((f, i) => {
        const a = Y(i), b = Y(to[i]), t = 300 + order(i) * 380;
        return `<path d="M214 ${a}C240 ${a} 240 ${b} 266 ${b}" pathLength="1" class="pl-thread a-draw" style="--i:${t}"/>` +
          `<circle cx="214" cy="${a}" r="3.2" class="pl-gold"/><circle cx="266" cy="${b}" r="3.2" class="pl-gold a-pop" style="--i:${t + 420}"/>`;
      }).join('')
    );
  }

  // 4. The repaired run is compared with the last good snapshot of the brand.
  function plateCheck(fleet) {
    const n = fleet.length, step = Math.min(29, 262 / n), h = Math.min(23, step - 6);
    const rows = fleet.map((d, i) => {
      const y = 56 + i * step, mid = y + h / 2, t = 250 + i * 190;
      return `<rect x="28" y="${y}" width="190" height="${h}" rx="7" class="pl-paper"/><text x="40" y="${mid + 4.2}" class="pl-row is-ink">${esc(d.name)}</text>` +
        `<g class="a-in" style="--i:${t}"><rect x="262" y="${y}" width="190" height="${h}" rx="7" class="pl-node"/><text x="274" y="${mid + 4.2}" class="pl-row">${esc(d.name)}</text></g>` +
        `<line x1="218" y1="${mid}" x2="262" y2="${mid}" pathLength="1" class="pl-thread is-thin a-draw" style="--i:${t + 120}"/>` +
        `<g class="a-pop" style="--i:${t + 320}"><circle cx="240" cy="${mid}" r="8.5" class="pl-ok"/><path d="M${236} ${mid}l3 3 5.5-6.5" class="pl-tick"/></g>`;
    }).join('');
    const done = 250 + n * 190 + 420;
    return svg(
      `<text x="28" y="42" class="k">LAST GOOD SNAPSHOT</text><text x="262" y="42" class="k">REPAIRED RUN</text>` + rows +
      `<g class="a-in" style="--i:${done}"><rect x="28" y="330" width="424" height="36" rx="18" class="pl-pass"/>` +
      `<path d="M150 348l4.5 4.5 8-9.5" class="pl-tick is-ok"/><text x="172" y="352.5" class="pl-pass-t">${n} of ${n} dealers found again</text></g>`
    );
  }

  // 5. Only then does it go live, and the brand's dealers stay on the map.
  function plateLive(fleet) {
    const k = .424, ox = 28, oy = 40, s = .74;
    const pins = fleet.map((d, i) =>
      `<g class="a-drop" style="--i:${350 + i * 150}"><g transform="translate(${(ox + d.x * k - 12 * s).toFixed(1)} ${(oy + d.y * k - 31 * s).toFixed(1)}) scale(${s})"><path d="${PIN_D}" class="pl-pin"/><circle cx="12" cy="12" r="3.6" class="pl-pin-eye"/></g></g>`
    ).join('');
    return svg(
      `<defs><clipPath id="plLiveMap"><rect x="${ox}" y="${oy}" width="424" height="272" rx="14"/></clipPath></defs>` +
      `<g clip-path="url(#plLiveMap)"><g transform="translate(${ox} ${oy}) scale(${k})">${window.WD.geoMarkup()}</g></g>` +
      `<rect x="${ox}" y="${oy}" width="424" height="272" rx="14" class="pl-frame"/>` + pins +
      `<g class="a-in" style="--i:200"><rect x="40" y="52" width="126" height="30" rx="15" class="pl-badge"/><circle cx="57" cy="67" r="4.5" class="pl-ok"/><text x="69" y="71.5" class="pl-badge-t">${BRAND} &middot; live</text></g>` +
      `<text x="28" y="340" class="k">READ FROM THE NEW ENDPOINT</text>` +
      `<text x="28" y="364" class="serif pl-line">${fleet.length} dealers, still on the map.</text>`
    );
  }

  function initHeal() {
    const stage = $('#healStage'), list = $('#healSteps'), replay = $('#healReplay');
    if (!stage || !list) return;
    const fleet = CARRIED[BRAND], n = fleet.length;
    const plates = [
      [plateBreak(n), `A brand's store locator page answers 404 Not Found. The dealer pipeline reads 0 ${BRAND} dealers, after ${n} on each of the five runs before.`],
      [plateFind(), `A magnifying glass moves down the pages of the brand's site, past the old address that now answers 404, and stops on a new address that answers with dealers. The repair agent runs on LangGraph and the Claude API.`],
      [plateMap(fleet[0]), `Five fields of the new source are joined by threads to the five fields of a directory record: name, address, city, coordinates and brand.`],
      [plateCheck(fleet), `Two lists side by side, the last good snapshot and the repaired run. Each of the ${n} dealers is ticked as found again.`],
      [plateLive(fleet), `A map with ${n} ${BRAND} dealer pins dropping back into place, marked live.`]
    ];
    stage.innerHTML = plates.map(([art, label], i) => `<figure class="plate" data-step="${i}" role="img" aria-label="${esc(label)}">${art}</figure>`).join('');
    const figs = $$('.plate', stage), items = $$('li', list);
    // How long each plate holds before the next, long enough for its own drawing to finish.
    const HOLD = [4600, 5600, 5200, 250 + n * 190 + 3200, 5200];
    let cur = -1, auto = false, seen = false, timer = 0;

    function show(i) {
      cur = i;
      list.style.setProperty('--hold', HOLD[i] + 'ms');
      figs.forEach((f, k) => f.classList.toggle('on', k === i));
      items.forEach((li, k) => {
        li.classList.toggle('on', k === i);
        li.classList.toggle('done', k < i);
        $('button', li).setAttribute('aria-current', k === i ? 'step' : 'false');
      });
    }
    function tick() {
      clearTimeout(timer);
      if (!auto || !seen) return;
      timer = setTimeout(() => { show((cur + 1) % figs.length); tick(); }, HOLD[cur]);
    }
    function setAuto(on) {
      auto = on && !isStatic;
      list.classList.toggle('auto', auto);
      tick();
    }

    list.addEventListener('click', (e) => {
      const b = e.target.closest('button[data-step]');
      if (!b) return;
      setAuto(false);
      show(+b.dataset.step);
    });
    function restart() {
      // Clear the plate first, so its drawing plays again even when it is already showing.
      figs.forEach((f) => f.classList.remove('on'));
      items.forEach((li) => li.classList.remove('on'));
      void stage.offsetWidth;
      show(0);
    }
    if (replay) replay.addEventListener('click', () => { stage.classList.remove('still'); restart(); setAuto(true); });

    show(0);
    if (isStatic || !('IntersectionObserver' in window)) return;
    // Held still until the stage is on screen, then the story plays, and waits whenever it scrolls away.
    stage.classList.add('still');
    let started = false;
    new IntersectionObserver((es) => {
      const e = es[es.length - 1];
      if (e.isIntersecting && !seen) {
        seen = true;
        if (!started) { started = true; stage.classList.remove('still'); restart(); setAuto(true); return; }
        if (auto) { list.classList.remove('auto'); void list.offsetWidth; list.classList.add('auto'); }
        tick();
      } else if (!e.isIntersecting && seen) {
        seen = false;
        clearTimeout(timer);
      }
    }, { threshold: .4 }).observe(stage);
  }

  /* ================= Triage: one run's diff, read and summarized ================= */

  const VERDICT = { real: 'Real change', fault: 'Broken source', same: 'No change' };
  // Per run: what each brand's diff holds, the verdict it gets, and the sentences sent to the owner.
  const RUNS = [
    {
      name: 'A quiet run',
      diff: { Aurelle: { add: 1, v: 'real' }, Halvard: { rem: 1, v: 'real' } },
      lines: [
        ['real', 'Aurelle added a dealer: Lighthouse Time in Kestrel Point.'],
        ['real', 'Halvard no longer lists Thorne Jewellers in Ashgrove.'],
        ['same', 'The other four brands are unchanged.']
      ]
    },
    {
      name: 'A source goes dark',
      diff: { Veltaire: { rem: 'all', v: 'fault' }, Nordwin: { chg: 2, v: 'real' } },
      lines: [
        ['fault', 'Veltaire&rsquo;s locator returned no dealers at all. That is the source breaking, not every Veltaire dealer closing on the same day.'],
        ['real', 'Nordwin changed the address of two dealers.'],
        ['same', 'The other four brands are unchanged.']
      ]
    },
    {
      name: 'Half a response',
      diff: { Aurelle: { rem: 2, v: 'real' }, Corvane: { add: 1, v: 'real' }, Ostrel: { rem: 5, v: 'fault' } },
      lines: [
        ['fault', 'Ostrel&rsquo;s list stops partway: the first four dealers came through and the rest are missing. That is a cut-off response, not five closures.'],
        ['real', 'Aurelle removed two dealers, The Bay Watch Room and Old Mill Jewellers.'],
        ['real', 'Corvane added Mercer Goldsmiths in Calder.']
      ]
    }
  ];

  function initTriage() {
    const rowsEl = $('#triRows'), linesEl = $('#triLines'), seg = $('#triRuns'), panel = $('#triPanel');
    if (!rowsEl || !linesEl || !seg) return;
    let run = 1;   // the run that shows both verdicts side by side opens the panel
    const timers = [];
    const later = (fn, ms) => timers.push(setTimeout(fn, ms));

    seg.innerHTML = RUNS.map((r, i) => `<button type="button" role="radio" data-run="${i}" aria-checked="false">${r.name}</button>`).join('');

    function delta(d, n) {
      if (!d) return '';
      if (d.add) return '+' + d.add;
      if (d.chg) return d.chg + ' changed';
      return '−' + (d.rem === 'all' ? n : d.rem);
    }

    function draw() {
      const r = RUNS[run];
      rowsEl.innerHTML = BRANDS.map((b) => {
        const n = CARRIED[b].length, d = r.diff[b] || null, rem = d ? (d.rem === 'all' ? n : d.rem || 0) : 0;
        // Removed dealers are the last ones in the list; changed ones sit in the middle.
        const sq = Array.from({ length: n }, (_, i) => {
          const kind = i >= n - rem ? 'rem' : d && d.chg && i >= 2 && i < 2 + d.chg ? 'chg' : '';
          return `<i${kind ? ` class="${kind}"` : ''}></i>`;
        }).join('') + (d && d.add ? Array.from({ length: d.add }, () => '<i class="add"></i>').join('') : '');
        const v = d ? d.v : 'same';
        return `<li class="tri-row" data-v="${v}"><b>${b}</b><span class="tri-sq" aria-hidden="true">${sq}</span>` +
          `<em class="tri-delta">${delta(d, n)}</em><span class="tri-v v-${v}">${VERDICT[v]}</span></li>`;
      }).join('');
      linesEl.innerHTML = r.lines.map(([kind, text]) => `<li class="l-${kind}">${text}</li>`).join('');
    }

    function finish(row) {
      row.classList.remove('reading');
      row.classList.add('read');
      $$('.tri-sq i', row).forEach((i) => i.classList.add('is'));
    }

    function play() {
      timers.splice(0).forEach(clearTimeout);
      draw();
      const rows = $$('.tri-row', rowsEl), lines = $$('li', linesEl);
      panel.classList.remove('done');
      if (isStatic) { rows.forEach(finish); lines.forEach((l) => l.classList.add('is')); panel.classList.add('done'); return; }
      // A brand with nothing in its diff is passed quickly; one with a change is read for longer.
      let t = 350;
      rows.forEach((row) => {
        const busy = row.dataset.v !== 'same';
        later(() => row.classList.add('reading'), t);
        later(() => $$('.tri-sq i', row).forEach((i) => i.classList.add('is')), t + (busy ? 260 : 120));
        later(() => finish(row), t + (busy ? 760 : 300));
        t += busy ? 900 : 340;
      });
      lines.forEach((l, i) => later(() => l.classList.add('is'), t + 250 + i * 620));
      later(() => panel.classList.add('done'), t + 250 + lines.length * 620);
    }

    function pick(i) {
      run = i;
      $$('button', seg).forEach((b, k) => { b.classList.toggle('on', k === i); b.setAttribute('aria-checked', k === i); });
      play();
    }
    seg.addEventListener('click', (e) => {
      const b = e.target.closest('button[data-run]');
      if (b) pick(+b.dataset.run);
    });

    // Drawn finished at first, so the panel is never empty; it plays once it is on screen.
    $$('button', seg).forEach((b, k) => { b.classList.toggle('on', k === run); b.setAttribute('aria-checked', k === run); });
    draw();
    $$('.tri-row', rowsEl).forEach(finish);
    $$('li', linesEl).forEach((l) => l.classList.add('is'));
    if (isStatic || !('IntersectionObserver' in window)) return;
    const io = new IntersectionObserver((es) => {
      if (!es.some((e) => e.isIntersecting)) return;
      io.disconnect();
      pick(run);
    }, { threshold: .45 });
    io.observe(panel);
  }

  window.WD.initHeal = initHeal;
  window.WD.initTriage = initTriage;
})();
