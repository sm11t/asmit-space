/* MyYogaTeacher showcase: scroll engine, carousels, haptic scrubber, glass refraction.
   One sticky stage, one master timeline, and scroll position is the only source of truth. */
(function () {
  'use strict';

  const root = document.documentElement;
  const isStatic = root.classList.contains('static');
  const $ = (s, el) => (el || document).querySelector(s);
  const $$ = (s, el) => Array.from((el || document).querySelectorAll(s));
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const narrowQuery = window.matchMedia('(max-width: 860px)');
  let narrow = narrowQuery.matches;

  /* ---------- Content ---------- */
  const APP_ITEMS = [
    { screen: 'home', title: 'Connect once.', text: '<b class="did-v">Built</b> one card that starts the sync. Permission comes through <span class="did-t">HealthKit</span>, and the rest happens on its own.', alt: 'Home screen with a card to connect a wearable.' },
    { screen: 'activity', title: 'A week at a glance.', text: '<b class="did-v">Laid out</b> classes, goals and streaks together, in one <span class="did-t">UIKit compositional layout</span>.', alt: 'My Activity screen with a weekly calendar and goal.' },
    { screen: 'trends', title: 'Health trends.', text: '<b class="did-v">Drew</b> steps, heart rate, SpO₂, calories and HRV with <span class="did-t">Core Animation</span> layers.', alt: 'Health Trends screen with calories and heart rate variability charts.' },
    { screen: 'sleep', title: 'Last night, clearly.', text: '<b class="did-v">Merged</b> overlapping watch and phone sleep stages from <span class="did-t">HealthKit</span> into <span class="did-r">one night</span>.', alt: 'Screen showing sleep stages, resting heart rate and stress.' },
    { screen: 'session', title: 'Yoga, isolated.', text: '<b class="did-v">Isolated</b> the calories burned during class from the rest of your day.', alt: 'Session details comparing calories during yoga with the rest of the day.' }
  ];
  // The architecture section. Order runs top to bottom on the stack; scroll walks it from the bottom up.
  // Every code sample is type-checked in ~/work/myt-showcase/swift-reference/iOS/PageSnippets.swift.
  const LAYERS = [
    {
      name: 'UIKit', job: 'draws it', title: 'Only what changed moves.',
      text: '<b class="did-v">Built</b> the screens as <span class="did-t">MVVM</span> with <span class="did-t">Combine</span>. A compositional layout and a diffable data source <span class="did-r">update just the cells that changed</span>. <b class="did-v">Drew</b> the charts as <span class="did-t">CAShapeLayers</span>, because the app supports iOS 15 and Swift Charts starts at iOS 16.',
      chips: ['MVVM', 'Combine', 'Compositional layout', 'Diffable data source', 'Core Animation', '@MainActor'],
      code: `viewModel.$state
    .receive(on: DispatchQueue.main)
    .sink { [weak self] state in self?.render(state) }
    .store(in: &cancellables)

// Diffable compares old and new, so only changed cells animate.
dataSource.apply(snapshot, animatingDifferences: true)`
    },
    {
      name: 'Logic', job: 'makes sense of it', title: 'The math knows nothing about the phone.',
      text: '<b class="did-v">Wrote</b> baselines, readiness and sleep merging as plain <span class="did-t">Swift</span> functions. Protocols keep the layers apart, so <span class="did-r">a test can hand any of them a fake</span>.',
      chips: ['Pure functions', 'Protocols', 'Dependency injection', 'Unit tests'],
      code: `// No HealthKit. No UIKit. Input in, answer out.
func baseline28(_ days: [DayValue]) -> [BaselinePoint]
func computeReadiness(_ input: ReadinessInput) -> ReadinessResult

// Tests pass a fake. The app passes the real client.
protocol MetricSender: Sendable {
    func send(_ rows: [MetricRow]) async throws
}`
    },
    {
      name: 'Sync engine', job: 'sends it', title: 'One uploader. Safe retries.',
      text: '<b class="did-v">Gave</b> the queue to one <span class="did-t">Swift actor</span>, so <span class="did-r">two wake-ups can\u2019t send the same batch</span>. A row leaves only after the server confirms it, and failures back off with jitter.',
      chips: ['Swift actor', 'Reentrancy', 'Exponential backoff', 'NWPathMonitor', 'BGTaskScheduler', 'Keychain'],
      code: `actor SyncEngine {
    private var isDraining = false

    func drain() async throws {
        // Actors re-enter at any await, so this flag matters.
        guard !isDraining else { return }
        isDraining = true
        defer { isDraining = false }

        let batch = try await outbox.pending(limit: 200)
        try await sender.send(batch)
        try await outbox.markDelivered(batch.map(\\.sampleUUID))
    }
}`
    },
    {
      name: 'Core Data', job: 'keeps it', title: 'Saved before it is sent.',
      text: '<b class="did-v">Redesigned</b> the flow around offline first, after a flaky network made readings vanish or count twice. Readings and the query anchor commit in one <span class="did-t">Core Data</span> transaction, so <span class="did-r">a crash can\u2019t leave a gap</span>.',
      chips: ['NSPersistentContainer', 'Background contexts', 'Uniqueness constraints', 'Merge policies', 'File protection'],
      code: `try await context.perform {
    rows.forEach { insert($0, into: context) }
    try remove(deletedIDs, from: context)
    saveAnchor(anchor, for: metric, in: context)
    try context.save()   // all of it lands, or none of it
}`
    },
    {
      name: 'HealthKit', job: 'reads it', title: 'Read only what changed.',
      text: '<b class="did-v">Registered</b> an <span class="did-t">observer query</span> that wakes the app when new data lands. An <span class="did-t">anchored query</span> then returns <span class="did-r">just the new samples and deletions, never the whole history</span>.',
      chips: ['HKObserverQuery', 'HKAnchoredObjectQuery', 'Background delivery', 'Async continuations'],
      code: `let query = HKObserverQuery(sampleType: metric.type,
                            predicate: nil) { _, done, error in
    guard error == nil else { done(); return }
    Task {
        await onChange(metric)   // reads what changed
        done()                   // or iOS backs off wake-ups
    }
}
store.execute(query)
try await store.enableBackgroundDelivery(for: metric.type,
                                         frequency: .immediate)`
    }
  ];
  // Sample data for the press and hold chart.
  const HOURS = ['12 AM', '1 AM', '2 AM', '3 AM', '4 AM', '5 AM', '6 AM', '7 AM', '8 AM', '9 AM', '10 AM', '11 AM', '12 PM', '1 PM', '2 PM', '3 PM', '4 PM', '5 PM', '6 PM', '7 PM', '8 PM', '9 PM', '10 PM', '11 PM'];
  const HRV_DAYS = [42, 44, 41, 46, 43, 40, 45, 47, 44, 42, 39, 41, 44, 46, 48, 45, 43, 41, 44, 47, 49, 46, 44, 42, 45, 48, 50, 47, 46, 45];
  // Sums to the 1,123 kcal shown on the trends screen. The 7 AM class is 186 of it, or 17%.
  const CAL_HOURS = [52, 186, 58, 76, 55, 52, 66, 61, 58, 72, 80, 86, 75, 62, 60, 24];
  const METRICS = {
    heart: {
      name: 'Heart rate', unit: 'bpm', note: 'Each bar is one hour, from its lowest reading to its highest. Sample data.',
      points: window.MYT.hrPairs.map((p, i) => ({ low: p[0], high: p[1], when: HOURS[i], summary: p[0] + ' to ' + p[1] + ' bpm' })),
      min: 40, max: 130, ticks: [40, 85, 130], xLabels: [[0, '12a'], [6, '6a'], [12, '12p'], [18, '6p']], start: 7, kind: 'range'
    },
    hrv: {
      name: 'HRV', unit: 'ms', note: 'Your last 30 days, against your own 28-day median. Sample data.',
      points: HRV_DAYS.map((v, i) => ({ value: v, when: (30 - i === 1) ? 'Today' : (29 - i) + ' days ago', summary: v + ' ms' })),
      min: 30, max: 60, ticks: [30, 45, 60], xLabels: [[0, '30d'], [15, '15d'], [29, 'Now']], start: 26, kind: 'line'
    },
    cal: {
      name: 'Calories', unit: 'kcal', note: 'Calories per hour. The tall bar is the 7 AM class. Sample data.',
      points: CAL_HOURS.map((v, i) => ({ value: v, when: HOURS[i + 6], summary: v + ' kcal', hi: i === 1 })),
      min: 0, max: 200, ticks: [0, 100, 200], xLabels: [[0, '6a'], [6, '12p'], [12, '6p']], start: 1, kind: 'column'
    }
  };

  const CODE = [
    ['<span class="k">@objc func</span> handlePress(_ g: <span class="t">UILongPressGestureRecognizer</span>) {'],
    ['  <span class="k">switch</span> g.state {'],
    ['  <span class="k">case</span> .began:'],
    ['    impact.impactOccurred()     <span class="c">// the lift</span>', 'lift'],
    ['    selection.prepare()'],
    ['    showLens(at: g.location(in: chart))'],
    ['  <span class="k">case</span> .changed:'],
    ['    <span class="k">let</span> i = chart.index(at: g.location(in: chart))'],
    ['    <span class="k">guard</span> i != current <span class="k">else</span> { <span class="k">return</span> }'],
    ['    selection.selectionChanged() <span class="c">// the tick</span>', 'tick'],
    ['    current = i; moveLens(to: i)'],
    ['  <span class="k">default</span>:'],
    ['    hideLens()', 'end'],
    ['  }'],
    ['}']
  ];

  /* ---------- Build the DOM ---------- */
  function buildDevices() {
    $$('.phone-box[data-screen]').forEach((box) => { box.innerHTML = window.MYT.phone(box.dataset.screen); });
    $('#hapticCode').innerHTML = CODE.map((c) => `<span class="code-line" ${c[1] ? `data-hit="${c[1]}"` : ''}>${c[0]}</span>`).join('');
  }

  function buildDoc() {
    const pages = $('#docPages');
    pages.innerHTML = window.MYT.buildDoc(narrow);
    const compare = $('#uiCompare');
    const box = document.createElement('div');
    box.className = 'phone-box';
    box.id = 'cmpPhone';
    box.innerHTML = window.MYT.phone('activity');
    compare.appendChild(box);
    const screen = $('.screen', box);
    const real = document.createElement('div');
    real.className = 'ui-wipe-real';
    real.style.cssText = 'position:absolute;inset:0;background:#fff;z-index:3';
    while (screen.firstChild) real.appendChild(screen.firstChild);
    const sketch = document.createElement('div');
    sketch.style.cssText = 'position:absolute;inset:0;background:#FFF8F2;z-index:1';
    sketch.innerHTML = window.MYT.wireframe();
    screen.appendChild(sketch);
    screen.appendChild(real);
    screen.setAttribute('aria-hidden', 'true');
    const note = (cls, big, small) => `<div class="cmp-note ${cls}"><b>${big}</b><span>${small}</span></div>`;
    compare.insertAdjacentHTML('afterbegin', note('n-sketch', 'The sketch', 'how it should work'));
    compare.insertAdjacentHTML('beforeend', note('n-real', 'The screen', 'what it became'));
  }

  function buildCarousel() {
    const track = $('#appCar .car-track');
    track.innerHTML = APP_ITEMS.map((it, i) => {
      return `<div class="car-item" data-i="${i}"><div class="phone-box" data-screen-fit role="img" aria-label="${it.alt}">${window.MYT.phone(it.screen)}<i class="dimmer"></i></div></div>`;
    }).join('');
    $('#appCaptions').innerHTML = APP_ITEMS.map((c) => `<div class="cap"><b>${c.title}</b><span>${c.text}</span></div>`).join('');
  }

  // WebKit can report a 100svh element as far taller than the screen while the page loads,
  // so the stage's height is never trusted beyond the real viewport.
  const stageHeight = () => Math.min($('#stage').clientHeight || innerHeight, innerHeight);

  /* ---------- Fit devices to the viewport ---------- */
  function fit() {
    const vh = stageHeight(), vw = innerWidth;
    // The phone keeps its usual place, and moves lower only if the copy above it needs the room.
    const heroCopy = $('.hero-copy'), heroDevice = $('.hero-device');
    if (heroCopy && heroDevice && !isStatic) {
      heroDevice.style.top = '';
      heroDevice.style.top = Math.max(heroDevice.offsetTop, heroCopy.offsetTop + heroCopy.offsetHeight + clamp(vh * .03, 14, 30)) + 'px';
    }
    $$('.phone-box[data-fit]').forEach((box) => {
      const f = parseFloat(narrow ? box.dataset.fitNarrow : box.dataset.fit);
      let k = vh * f / 868;
      if (box.id === 'hapticPhone') {
        // The side column must never squeeze the copy below a readable width.
        // The phone plus its hint must fit under the nav on short screens too.
        k = Math.min(k, narrow ? (vw - 60) / 414 : Math.min((vh - 124) / 868, (vw * .42) / 414));
      } else {
        k = Math.min(k, (vw - 40) / 414);
      }
      box.style.setProperty('--k', k.toFixed(4));
    });
    const car = $('#appCar');
    if (car && !isStatic) {
      const k = clamp(Math.min((car.clientHeight - 6) / 868, (vw * (narrow ? .74 : .3)) / 414), .3, 1);
      $$('.car-item .phone-box').forEach((b) => b.style.setProperty('--k', k.toFixed(4)));
      arch.carK = k;
      layoutArch();
    } else if (isStatic) {
      $$('.car-item .phone-box').forEach((b) => b.style.setProperty('--k', '.62'));
    }
    const art = $('#uiCompare');
    const cmp = $('#cmpPhone');
    if (art && cmp) {
      const k = Math.max(.2, (art.clientHeight - 4) / 868);
      cmp.style.setProperty('--k', k.toFixed(4));
    }
  }

  /* ---------- Carousels ---------- */
  function renderCarousel(p) {
    const gap = narrow ? innerWidth * .68 : Math.min(innerWidth * .245, 370);
    const a = state.arch, last = APP_ITEMS.length - 1, tilt = easeInOut(clamp(a / .42, 0, 1));
    $$('#appCar .car-item').forEach((el) => {
      const i = +el.dataset.i, d = i - p, ad = Math.abs(d);
      if (ad > 2.7 || (a > .42 && i !== last)) { el.style.visibility = 'hidden'; return; }
      el.style.visibility = 'visible';
      // Neighbours sit close, then spacing eases off so the far ones tuck in behind.
      const x = Math.sign(d) * (Math.min(ad, 1) + Math.max(0, ad - 1) * .68) * gap;
      const s = clamp(1 - ad * .17, .6, 1);
      const r = clamp(-d * 24, -38, 38);
      // White screens turn muddy under opacity, so neighbours darken with an overlay instead.
      let o = clamp(1 - Math.max(0, ad - 1.7) * 1.1, 0, 1);
      const dim = el._dim || (el._dim = $('.dimmer', el));
      if (dim) dim.style.opacity = (i === last && a > 0 ? arch.phoneDim : clamp(ad * .62, 0, .78)).toFixed(3);
      if (i === last && a > 0) {
        // The last phone tips over and becomes the top of the architecture stack.
        const px = lerp(x, arch.cx, tilt), py = lerp(0, arch.cy - 2 * arch.spread + arch.phoneNudgeY, tilt);
        el.style.transform = `translate3d(calc(-50% + ${(px + arch.phoneNudgeX * tilt).toFixed(1)}px), calc(-50% + ${py.toFixed(1)}px), 0) rotateX(${(ROT_X * tilt).toFixed(2)}deg) rotateZ(${(ROT_Z * tilt).toFixed(2)}deg) scale(${lerp(s, arch.ak / arch.carK, tilt).toFixed(4)})`;
      } else {
        o *= clamp(1 - a * 3.4, 0, 1);
        el.style.transform = `translate3d(calc(-50% + ${x.toFixed(1)}px), -50%, 0) perspective(1500px) rotateY(${r.toFixed(2)}deg) scale(${s.toFixed(4)})`;
      }
      el.style.opacity = o.toFixed(3);
      el.style.zIndex = String(100 - Math.round(ad * 10));
    });
    captions('#appCaptions', p);
    pillInd('#appPill', p);
    $$('#appCar .car-item').forEach((el) => { const on = Math.abs(+el.dataset.i - p) < .5; el.setAttribute('aria-hidden', on ? 'false' : 'true'); });
  }

  /* ---------- Architecture: an exploded stack with a deck of glass cards ---------- */
  const ROT_X = 58, ROT_Z = -42;
  const lerp = (a, b, t) => a + (b - a) * t;
  // The rotated 414 by 868 plate, measured once so the stack can be sized without reading the DOM.
  const PLATE = (() => {
    const cz = Math.cos(ROT_Z * Math.PI / 180), sz = Math.sin(ROT_Z * Math.PI / 180), cx = Math.cos(ROT_X * Math.PI / 180);
    const corner = (x, y) => ({ x: x * cz - y * sz, y: (x * sz + y * cz) * cx });
    const right = corner(207, 434), low = corner(-207, 434);
    return { halfW: right.x, halfH: low.y, rightY: right.y };
  })();
  const SPREAD = 214; // gap between plates, in design units
  const arch = { ak: .5, carK: .6, spread: 100, cx: 0, cy: 0, phoneDim: 0, phoneNudgeX: 0, phoneNudgeY: 0, last: '' };

  const PLATE_ART = {
    Logic: `<path d="M46 760C96 760 112 690 164 690s70 44 118 44 62-92 92-118" fill="none" stroke="#fff" stroke-opacity=".9" stroke-width="6" stroke-linecap="round"/><path d="M46 716h328" stroke="#fff" stroke-opacity=".4" stroke-width="4" stroke-dasharray="3 14" stroke-linecap="round"/>`,
    'Sync engine': `<g fill="none" stroke="#fff" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"><path d="M92 806V646M52 688l40-42 40 42" stroke-opacity=".9"/><path d="M207 806V646M167 688l40-42 40 42" stroke-opacity=".55"/><path d="M322 806V646M282 688l40-42 40 42" stroke-opacity=".28"/></g>`,
    'Core Data': `<g fill="#fff"><rect x="40" y="604" width="334" height="42" rx="12" fill-opacity=".5"/><rect x="40" y="660" width="334" height="42" rx="12" fill-opacity=".34"/><rect x="40" y="716" width="334" height="42" rx="12" fill-opacity=".22"/><rect x="40" y="772" width="334" height="42" rx="12" fill-opacity=".12"/></g>`,
    HealthKit: `<path d="M207 812C168 776 94 728 94 660c0-40 30-68 64-68 22 0 39 11 49 30 10-19 27-30 49-30 34 0 64 28 64 68 0 68-74 116-113 152Z" fill="#EE731B"/><path d="M122 694h44l18-38 27 78 21-52 11 12h40" fill="none" stroke="#fff" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/>`
  };

  const SWIFT_WORDS = /(\/\/.*$)|\b(let|var|func|actor|protocol|try|await|guard|else|return|defer|private|init|final|class|struct|some|self|weak|in)\b|\b([A-Z][A-Za-z0-9]+)\b/gm;
  const swiftHTML = (src) => src.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(SWIFT_WORDS, (m, c, k, t) => (c ? `<span class="c">${c}</span>` : k ? `<span class="k">${k}</span>` : `<span class="t">${t}</span>`));

  function buildArch() {
    const intro = `<article class="arch-card glass" data-c="0"><div class="arch-body">
        <p class="arch-step">The whole stack</p>
        <h3>Each layer can be tested alone.</h3>
        <p class="arch-text">Swift Concurrency runs the work off the main thread. Protocols keep the layers apart.</p>
        <ul class="arch-map">${LAYERS.map((l) => `<li><b>${l.name}</b><span>${l.job}</span></li>`).join('')}</ul>
      </div></article>`;
    // Scroll climbs the stack, so the cards run in the opposite order to the plates.
    const cards = LAYERS.slice().reverse().map((l, n) => `<article class="arch-card glass" data-c="${n + 1}"><div class="arch-body">
        <p class="arch-step">Layer ${n + 1} of ${LAYERS.length}: ${l.name}</p>
        <h3>${l.title}</h3>
        <p class="arch-text">${l.text}</p>
        <ul class="arch-chips">${l.chips.map((c) => `<li>${c}</li>`).join('')}</ul>
        <pre class="arch-code" aria-label="Swift sample for ${l.name}"><code>${swiftHTML(l.code)}</code></pre>
      </div></article>`).join('');
    $('#archDeck').innerHTML = intro + cards;
    if (isStatic) return;
    const plates = LAYERS.slice(1).map((l, n) => `<div class="plate" data-p="${n + 1}" aria-hidden="true"><i class="plate-edge"></i><div class="plate-face"><svg viewBox="0 0 414 868" aria-hidden="true">${PLATE_ART[l.name]}</svg><i class="plate-hot"></i><i class="plate-dim"></i></div></div>`).join('');
    const tags = LAYERS.map((l, n) => `<div class="arch-tag" data-t="${n}" aria-hidden="true"><i></i><span><b>${l.name}</b><small>${l.job}</small></span></div>`).join('');
    $('#appCar .car-track').insertAdjacentHTML('beforeend', `<i class="arch-guide" id="guideL"></i><i class="arch-guide" id="guideR"></i>${plates}${tags}`);
  }

  function layoutArch() {
    const car = $('#appCar'), panel = $('.arch');
    if (!car || !panel || !arch.carK) return;
    const vh = stageHeight(), vw = innerWidth;
    const g = parseFloat(getComputedStyle($('.s-app .slide-inner')).paddingLeft) || 20;
    const boxH = 2 * PLATE.halfH + 4 * SPREAD, boxW = 2 * PLATE.halfW;
    const availH = narrow ? vh * .42 - 6 : vh - clamp(vh * .11, 70, 96) - 24;
    const availW = narrow ? vw - 24 - 92 : vw - 2 * g - panel.offsetWidth - 132;
    arch.ak = clamp(Math.min(availH / boxH, availW / boxW), .14, .72);
    arch.spread = arch.ak * SPREAD;
    const ox = car.offsetLeft + car.clientWidth / 2, oy = car.offsetTop + car.clientHeight / 2;
    const halfW = arch.ak * PLATE.halfW;
    arch.cx = (narrow ? 10 : g - 8) + halfW - ox;
    arch.cy = (narrow ? 60 + availH / 2 : clamp(vh * .11, 70, 96) + availH / 2) - oy;
    car.style.setProperty('--ak', arch.ak.toFixed(4));
    const top = arch.cy - 2 * arch.spread, bottom = arch.cy + 2 * arch.spread;
    const guide = (el, x, y) => { if (el) { el.style.height = (bottom - top).toFixed(1) + 'px'; el.style.left = `calc(50% + ${(arch.cx + x * arch.ak).toFixed(1)}px)`; el.style.top = `calc(50% + ${(top + y * arch.ak).toFixed(1)}px)`; } };
    guide($('#guideL'), -PLATE.halfW + 26, -PLATE.rightY);
    guide($('#guideR'), PLATE.halfW - 26, PLATE.rightY);
    arch.last = '';
  }

  function renderArch() {
    const a = state.arch, l = state.layer, key = a.toFixed(4) + '|' + l.toFixed(4);
    if (key === arch.last) return;
    arch.last = key;
    const car = $('#appCar');
    car.classList.toggle('arching', a > .01);
    const focus = clamp(l + 1, 0, 1);
    const weight = (i) => clamp(1 - Math.abs((LAYERS.length - 1 - i) - l), 0, 1);
    const pull = (i) => { const w = weight(i) * focus; return { w, x: -w * 26 * arch.ak * 2.1, y: w * 15 * arch.ak * 2.1 }; };
    const topY = arch.cy - 2 * arch.spread;
    const top = pull(0);
    arch.phoneNudgeX = top.x; arch.phoneNudgeY = top.y;
    arch.phoneDim = focus * (1 - top.w) * .62;
    $$('.plate', car).forEach((p) => {
      const i = +p.dataset.p;
      const f = easeOut(clamp((a - .4 - (i - 1) * .05) / .46, 0, 1));
      if (f <= 0) { p.style.visibility = 'hidden'; return; }
      p.style.visibility = 'visible';
      const pl = pull(i);
      p.style.transform = `translate3d(${(arch.cx + pl.x).toFixed(1)}px, ${(lerp(topY, arch.cy + (i - 2) * arch.spread, f) + pl.y).toFixed(1)}px, 0)`;
      p.style.opacity = clamp(f * 7, 0, 1).toFixed(3);
      const hot = p._h || (p._h = $('.plate-hot', p)), dim = p._d || (p._d = $('.plate-dim', p));
      hot.style.opacity = pl.w.toFixed(3);
      dim.style.opacity = (focus * (1 - pl.w) * .62).toFixed(3);
    });
    const tagsIn = clamp((a - .72) / .28, 0, 1);
    $$('.arch-tag', car).forEach((t) => {
      const i = +t.dataset.t, pl = pull(i), w = pl.w;
      t.style.visibility = tagsIn > 0 ? 'visible' : 'hidden';
      t.style.opacity = (tagsIn * (focus ? .46 + w * .54 : 1)).toFixed(3);
      t.style.transform = `translate3d(${(arch.cx + (PLATE.halfW * arch.ak) + 8 + w * 4).toFixed(1)}px, ${(arch.cy + (i - 2) * arch.spread + PLATE.rightY * arch.ak).toFixed(1)}px, 0)`;
      t.classList.toggle('on', w > .5);
    });
    $$('.arch-guide', car).forEach((g) => { g.style.transform = `scaleY(${easeOut(clamp((a - .55) / .45, 0, 1)).toFixed(3)})`; });

    renderDeck('#archDeck', l + 1, easeOut(clamp((a - .55) / .45, 0, 1)));
    pillInd('#archPill', l + 1);
  }

  // The deck: the next card waits behind the current one, and the last one lifts away.
  function renderDeck(sel, p, cardsIn) {
    $$(sel + ' .arch-card').forEach((c) => {
      const n = +c.dataset.c, d = n - p, ad = Math.abs(d);
      if (cardsIn <= 0 || d < -.95 || d > 1.6) { c.style.visibility = 'hidden'; c.setAttribute('aria-hidden', 'true'); return; }
      c.style.visibility = 'visible';
      c.setAttribute('aria-hidden', ad < .5 ? 'false' : 'true');
      const y = d > 0 ? d * 16 : d * 64, s = d > 0 ? 1 - d * .045 : 1 + d * -.012;
      const o = d > 0 ? clamp(1 - Math.max(0, d - 1) * 2, 0, 1) * clamp(.5 + (1 - d) * .5, 0, 1) : clamp(1 + d * 1.6, 0, 1);
      c.style.transform = `translate3d(0, ${(y + (1 - cardsIn) * 34).toFixed(1)}px, 0) scale(${s.toFixed(4)})`;
      c.style.opacity = (o * cardsIn).toFixed(3);
      c.style.zIndex = String(20 - Math.round(ad * 4) - (d > 0 ? 2 : 0));
      // A waiting card is an empty sheet of glass, so its text never bleeds through the one in front.
      const body = c._b || (c._b = $('.arch-body', c));
      body.style.opacity = d > 0 ? clamp(1 - d * 2.4, 0, 1).toFixed(3) : '1';
    });
  }

  function captions(sel, p) {
    $$(sel + ' .cap').forEach((c, i) => {
      const d = i - p, ad = Math.abs(d);
      if (ad > 1) { c.style.opacity = 0; c.style.visibility = 'hidden'; return; }
      c.style.visibility = 'visible';
      c.style.opacity = clamp(1 - ad * 2.2, 0, 1).toFixed(3);
      c.style.transform = `translate3d(0, ${(d * 16).toFixed(1)}px, 0)`;
    });
  }

  const pillLast = {};
  function pillInd(sel, p) {
    const ind = $(sel + ' .pill-ind');
    if (!ind) return;
    const v = Math.abs(p - (pillLast[sel] === undefined ? p : pillLast[sel]));
    pillLast[sel] = p;
    // A moving indicator stretches slightly, like a droplet being pulled.
    const stretch = clamp(1 + v * 7, 1, 1.9);
    ind.style.transform = `translate3d(${(8 + p * 22).toFixed(2)}px, 0, 0) scaleX(${stretch.toFixed(3)})`;
    const btns = $$(sel + ' .pill-btn');
    const n = +ind.dataset.n;
    if (btns.length === 2) { btns[0].disabled = p < .3; btns[1].disabled = p > n - 1.3; }
  }

  function buildPill(sel, n, go) {
    const pill = $(sel);
    const chev = (dir) => `<svg width="10" height="16" viewBox="0 0 10 16" aria-hidden="true"><path d="${dir < 0 ? 'M8 2 2 8l6 6' : 'M2 2l6 6-6 6'}" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
    let dots = '';
    for (let i = 0; i < n; i++) dots += `<button type="button" aria-label="Go to item ${i + 1} of ${n}" data-to="${i}"></button>`;
    pill.innerHTML = `<button type="button" class="pill-btn" aria-label="Previous" data-step="-1">${chev(-1)}</button><div class="pill-dots"><span class="pill-ind" data-n="${n}"></span>${dots}</div><button type="button" class="pill-btn" aria-label="Next" data-step="1">${chev(1)}</button>`;
    pill.addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      if (b.dataset.to !== undefined) go(+b.dataset.to);
      else go(null, +b.dataset.step);
    });
  }

  /* ---------- Press and hold chart ---------- */
  function buildScrub() {
    const chart = $('#scrubChart');
    if (!chart) return null;
    const tabsEl = $('#scrubTabs'), statEl = $('#scrubStat'), noteEl = $('#scrubNote'), tableEl = $('#scrubTable');
    const W = 366, H = 436, pad = { l: 30, r: 8, t: 58, b: 24 };
    const SERIES = '#E66B14', SERIES_HI = '#FFA566', DIM = 'rgba(230,107,20,.58)';
    const plotW = W - pad.l - pad.r, plotH = H - pad.t - pad.b;
    let key = 'heart', index = 0, marks = [], held = false, hovering = false, holdTimer = 0, lastTick = 0, lensVisible = false;
    let downAt = null;
    const self = { demo: 0, demoActive: true };

    chart.innerHTML = `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true"><g id="scrubBase"></g><line id="scrubLine" y1="${pad.t - 6}" y2="${pad.t + plotH}" stroke="rgba(255,255,255,.75)" stroke-width="1" opacity="0"/><circle id="scrubDot" r="5.5" fill="#FFA566" stroke="#0B0B0F" stroke-width="2" opacity="0"/></svg>
      <div class="touch" id="scrubTouch"></div><div class="ripple" id="rip1"></div><div class="ripple" id="rip2"></div>
      <div class="lens glass" id="scrubLens" data-refract><b></b><span></span></div>`;
    const base = $('#scrubBase', chart), line = $('#scrubLine', chart), dot = $('#scrubDot', chart), lens = $('#scrubLens', chart), touch = $('#scrubTouch', chart);
    const rips = [$('#rip1', chart), $('#rip2', chart)];
    let ripTurn = 0;

    tabsEl.innerHTML = Object.keys(METRICS).map((k) => `<button type="button" data-k="${k}" aria-pressed="${k === key}" class="${k === key ? 'on' : ''}">${METRICS[k].name}</button>`).join('');
    tabsEl.addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (!b || b.dataset.k === key) return;
      key = b.dataset.k;
      $$('button', tabsEl).forEach((x) => { const on = x === b; x.classList.toggle('on', on); x.setAttribute('aria-pressed', on); });
      draw();
      setIndex(METRICS[key].start, { quiet: true });
      showLens(true);
      gsap.fromTo(base, { opacity: 0 }, { opacity: 1, duration: .45, ease: 'power2.out' });
    });

    const m = () => METRICS[key];
    const yOf = (v) => pad.t + plotH - plotH * (v - m().min) / (m().max - m().min);
    const xOf = (i) => pad.l + plotW * (i + .5) / m().points.length;

    function draw() {
      const metric = m(), band = plotW / metric.points.length;
      let s = '';
      metric.ticks.forEach((t) => { s += `<line x1="${pad.l}" x2="${W - pad.r}" y1="${yOf(t)}" y2="${yOf(t)}" stroke="rgba(255,255,255,.1)" vector-effect="non-scaling-stroke"/><text x="0" y="${yOf(t) + 4}">${t}</text>`; });
      metric.xLabels.forEach(([i, t]) => { s += `<text x="${xOf(i)}" y="${H - 4}" text-anchor="middle">${t}</text>`; });
      marks = [];
      if (metric.kind === 'line') {
        const pts = metric.points.map((p, i) => [xOf(i), yOf(p.value)]);
        const d = pts.map((p, i) => (i ? 'L' : 'M') + p[0].toFixed(1) + ' ' + p[1].toFixed(1)).join('');
        const sorted = metric.points.map((p) => p.value).sort((a, b) => a - b), med = sorted[sorted.length >> 1];
        s += `<path d="${d}L${pts[pts.length - 1][0]} ${pad.t + plotH}L${pts[0][0]} ${pad.t + plotH}Z" fill="${SERIES}" opacity=".1"/>`;
        s += `<line x1="${pad.l}" x2="${W - pad.r}" y1="${yOf(med)}" y2="${yOf(med)}" stroke="rgba(255,255,255,.34)"/><text x="${pad.l + 2}" y="${yOf(med) - 7}">Your usual, ${med} ms</text>`;
        s += `<path d="${d}" fill="none" stroke="${SERIES}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>`;
      } else {
        const thick = Math.min(band * .62, 24);
        metric.points.forEach((p, i) => {
          const x = xOf(i) - thick / 2;
          if (metric.kind === 'range') {
            const y1 = yOf(p.high), y2 = yOf(p.low);
            s += `<rect class="mk" x="${x}" y="${y1}" width="${thick}" height="${Math.max(4, y2 - y1)}" rx="${Math.min(4, thick / 2)}" fill="${SERIES}"/>`;
          } else {
            const y = yOf(p.value), b = pad.t + plotH, r = Math.min(4, b - y);
            s += `<path class="mk" d="M${x} ${b}V${y + r}Q${x} ${y} ${x + r} ${y}H${x + thick - r}Q${x + thick} ${y} ${x + thick} ${y + r}V${b}Z" fill="${p.hi ? SERIES : DIM}"/>`;
          }
        });
      }
      base.innerHTML = s;
      marks = $$('.mk', base);
      noteEl.textContent = metric.note;
      chart.setAttribute('aria-label', metric.name + ' chart. Use the left and right arrow keys to read each value.');
      chart.setAttribute('aria-valuemin', 0);
      chart.setAttribute('aria-valuemax', metric.points.length - 1);
      tableEl.innerHTML = `<table><caption>${metric.name}, sample data</caption><tbody>${metric.points.map((p) => `<tr><th>${p.when}</th><td>${p.summary}</td></tr>`).join('')}</tbody></table>`;
    }

    function statFor(p) {
      const metric = m();
      const big = metric.kind === 'range' ? `${p.low}–${p.high}` : `${p.value}`;
      return { big, unit: metric.unit, when: p.when };
    }

    function setIndex(i, opts) {
      const metric = m();
      i = clamp(Math.round(i), 0, metric.points.length - 1);
      const changed = i !== index;
      // Scroll calls this every frame. Between readings there is nothing to redraw or measure.
      if (!changed && opts && opts.tick) return false;
      index = i;
      const p = metric.points[i], x = xOf(i);
      const y = metric.kind === 'range' ? yOf(p.high) : yOf(p.value);
      const st = statFor(p);
      statEl.innerHTML = `${st.when}<b>${st.big}<small>${st.unit}</small></b>`;
      line.setAttribute('x1', x); line.setAttribute('x2', x);
      dot.setAttribute('cx', x); dot.setAttribute('cy', y);
      marks.forEach((mk, n) => {
        if (metric.kind === 'range') mk.setAttribute('fill', n === i ? SERIES_HI : (lensVisible ? DIM : SERIES));
        else if (metric.kind === 'column') mk.setAttribute('fill', n === i ? SERIES_HI : (metric.points[n].hi ? SERIES : DIM));
      });
      $('b', lens).textContent = `${st.big} ${st.unit}`;
      $('span', lens).textContent = st.when;
      const lw = lens.offsetWidth || 110;
      gsap.set(lens, { x: clamp(x - lw / 2, 2, W - lw - 2), y: Math.max(0, y - 66) });
      gsap.set(touch, { x: x - 24, y: y - 24 });
      chart.setAttribute('aria-valuenow', i);
      chart.setAttribute('aria-valuetext', `${st.when}, ${st.big} ${st.unit}`);
      if (changed && opts && opts.tick) tick(x, y, opts.tick === 'user');
      return changed;
    }

    function ripple(x, y, strong) {
      const r = rips[ripTurn++ % 2];
      gsap.killTweensOf(r);
      gsap.fromTo(r, { x, y, scale: .5, opacity: strong ? .95 : .55 }, { scale: strong ? 3.6 : 2.2, opacity: 0, duration: strong ? .65 : .42, ease: 'power2.out' });
    }

    function tick(x, y, real) {
      ripple(x, y, false);
      flashCode('tick');
      const now = performance.now();
      if (real && now - lastTick > 34) { lastTick = now; buzz(6); }
    }

    function flashCode(kind) {
      const el = $(`.code-line[data-hit="${kind}"]`);
      if (!el) return;
      el.classList.add('hit');
      clearTimeout(el._t);
      el._t = setTimeout(() => el.classList.remove('hit'), 90);
    }

    function showLens(on) {
      if (on === lensVisible) return;
      lensVisible = on;
      gsap.to([line, dot], { opacity: on ? 1 : 0, duration: on ? .16 : .3, overwrite: true });
      gsap.to(lens, { autoAlpha: on ? 1 : 0, scale: on ? 1 : .86, duration: on ? .42 : .26, ease: on ? 'back.out(2.2)' : 'power2.in', overwrite: 'auto' });
      setIndex(index);
    }

    const indexAt = (clientX) => {
      const r = chart.getBoundingClientRect();
      const designX = (clientX - r.left) / r.width * W;
      return clamp((designX - pad.l) / plotW * m().points.length - .5, 0, m().points.length - 1);
    };

    function lift(e) {
      held = true;
      self.demoActive = false;
      chart.classList.add('held');
      if (window.__mytScroll) window.__mytScroll.hold(true);
      showLens(true);
      setIndex(indexAt(e.clientX), {});
      const metric = m(), p = metric.points[index];
      ripple(xOf(index), metric.kind === 'range' ? yOf(p.high) : yOf(p.value), true);
      gsap.fromTo(touch, { opacity: 0, scale: .6 }, { opacity: 1, scale: 1, duration: .25, ease: 'back.out(2)' });
      gsap.fromTo('#hapticPhone .phone', { x: -1.5 }, { x: 0, duration: .22, ease: 'elastic.out(1.1, .2)' });
      flashCode('lift');
      buzz(14);
    }

    function release() {
      clearTimeout(holdTimer);
      downAt = null;
      if (!held) return;
      held = false;
      chart.classList.remove('held');
      if (window.__mytScroll) window.__mytScroll.hold(false);
      flashCode('end');
      gsap.to(touch, { opacity: 0, duration: .25 });
    }

    chart.addEventListener('pointerdown', (e) => {
      if (e.button && e.button !== 0) return;
      downAt = { x: e.clientX, y: e.clientY };
      clearTimeout(holdTimer);
      holdTimer = setTimeout(() => {
        if (!downAt) return;
        try { chart.setPointerCapture(e.pointerId); } catch (err) { /* The pointer may already be gone. */ }
        lift({ clientX: downAt.x });
      }, e.pointerType === 'mouse' ? 90 : 190);
    });
    chart.addEventListener('pointermove', (e) => {
      if (held) { setIndex(indexAt(e.clientX), { tick: 'user' }); return; }
      if (downAt) {
        // A real move before the hold fires means a scroll, not a press.
        if (Math.hypot(e.clientX - downAt.x, e.clientY - downAt.y) > 9) { clearTimeout(holdTimer); downAt = null; }
        return;
      }
      if (e.pointerType === 'mouse') {
        hovering = true;
        self.demoActive = false;
        showLens(true);
        setIndex(indexAt(e.clientX), {});
      }
    });
    chart.addEventListener('pointerleave', () => { hovering = false; });
    ['pointerup', 'pointercancel', 'lostpointercapture'].forEach((n) => chart.addEventListener(n, release));
    // Once a hold has begun, this stops the page scrolling under the finger.
    chart.addEventListener('touchmove', (e) => { if (held) e.preventDefault(); }, { passive: false });
    chart.addEventListener('contextmenu', (e) => { if (held || downAt) e.preventDefault(); });
    chart.addEventListener('keydown', (e) => {
      const step = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
      if (!step) return;
      e.preventDefault();
      self.demoActive = false;
      showLens(true);
      setIndex(index + step, { tick: 'user' });
    });

    // Scroll plays a demo until the visitor first touches the chart.
    self.setDemo = (t, visible) => {
      if (!self.demoActive || held) return;
      if (!visible) { showLens(false); gsap.set(touch, { opacity: 0 }); return; }
      showLens(true);
      const metric = m(), n = metric.points.length - 1;
      setIndex(t * n, { tick: 'demo' });
      gsap.set(touch, { opacity: 1 });
    };

    draw();
    gsap.set(lens, { autoAlpha: 0, scale: .86 });
    gsap.set(touch, { opacity: 0 });
    setIndex(m().start);
    self.showDefault = () => { showLens(true); setIndex(m().start); };
    return self;
  }

  /* ---------- Real haptics, where a browser allows them ---------- */
  let iosSwitch = null;
  function buzz(ms) {
    if (typeof navigator.vibrate === 'function') { try { navigator.vibrate(ms); } catch (e) { /* Not allowed yet. */ } return; }
    // Safari has no vibrate(). Toggling a hidden switch control fires a system haptic on some iOS versions.
    if (!/iP(hone|od)/.test(navigator.userAgent)) return;
    if (!iosSwitch) {
      iosSwitch = document.createElement('label');
      iosSwitch.setAttribute('aria-hidden', 'true');
      iosSwitch.style.cssText = 'position:fixed;width:1px;height:1px;opacity:0;pointer-events:none;overflow:hidden';
      iosSwitch.innerHTML = '<input type="checkbox" switch tabindex="-1">';
      document.body.appendChild(iosSwitch);
    }
    iosSwitch.click();
  }

  /* ---------- Refraction (Chromium only, with blur everywhere else) ---------- */
  const canRefract = !!window.chrome && !/Edg\/|OPR\//.test('') && CSS.supports('backdrop-filter', 'url(#a)');
  let refractId = 0;

  // Builds a displacement map: light bends most at the rim and not at all in the middle.
  function displacementMap(w, h, r, bezel) {
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    const ctx = c.getContext('2d'), img = ctx.createImageData(w, h), a = img.data;
    const surface = (x) => Math.pow(1 - Math.pow(1 - x, 4), .25); // convex squircle
    const n1 = 1, n2 = 1.5;
    const bend = (x) => {
      const dd = .001, slope = (surface(Math.min(1, x + dd)) - surface(Math.max(0, x - dd))) / (2 * dd);
      const t1 = Math.atan(slope), s2 = Math.sin(t1) * n1 / n2, t2 = Math.asin(clamp(s2, -1, 1));
      return Math.tan(t1 - t2);
    };
    let maxD = 0;
    for (let i = 1; i <= 64; i++) maxD = Math.max(maxD, bend(i / 64));
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const qx = Math.abs(x + .5 - w / 2) - (w / 2 - r), qy = Math.abs(y + .5 - h / 2) - (h / 2 - r);
        const ox = Math.max(qx, 0), oy = Math.max(qy, 0), len = Math.hypot(ox, oy);
        const dist = r - (len + Math.min(Math.max(qx, qy), 0));
        let dx = 0, dy = 0;
        if (dist >= 0 && dist < bezel) {
          let nx, ny;
          if (len > 0) { nx = ox / len; ny = oy / len; } else if (qx > qy) { nx = 1; ny = 0; } else { nx = 0; ny = 1; }
          nx *= Math.sign(x + .5 - w / 2) || 1; ny *= Math.sign(y + .5 - h / 2) || 1;
          const mag = bend(dist / bezel) / maxD;
          dx = -nx * mag; dy = -ny * mag;
        }
        const k = (y * w + x) * 4;
        a[k] = 128 + dx * 127; a[k + 1] = 128 + dy * 127; a[k + 2] = 128; a[k + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
    return c.toDataURL();
  }

  function refract(el) {
    if (!canRefract || isStatic) return;
    const w = Math.round(el.offsetWidth), h = Math.round(el.offsetHeight);
    if (w < 8 || h < 8) return;
    if (el.dataset.rw === w + 'x' + h) return;
    el.dataset.rw = w + 'x' + h;
    const style = getComputedStyle(el);
    const r = Math.min(parseFloat(style.borderTopLeftRadius) || 12, h / 2, w / 2);
    const bezel = Math.min(r, Math.max(10, h * .34));
    const id = el.dataset.rid || ('lg' + (++refractId));
    el.dataset.rid = id;
    let filter = document.getElementById(id);
    if (!filter) {
      filter = document.createElementNS('http://www.w3.org/2000/svg', 'filter');
      filter.id = id;
      $('#glassDefs').appendChild(filter);
    }
    filter.setAttribute('x', '0'); filter.setAttribute('y', '0');
    filter.setAttribute('width', '100%'); filter.setAttribute('height', '100%');
    filter.setAttribute('color-interpolation-filters', 'sRGB');
    filter.innerHTML = `<feGaussianBlur in="SourceGraphic" stdDeviation="5" result="soft"/><feImage href="${displacementMap(w, h, r, bezel)}" x="0" y="0" width="${w}" height="${h}" preserveAspectRatio="none" result="map"/><feDisplacementMap in="soft" in2="map" scale="${Math.round(bezel * 2.4)}" xChannelSelector="R" yChannelSelector="G"/><feColorMatrix type="saturate" values="1.7"/>`;
    el.style.backdropFilter = `url(#${id})`;
  }

  /* ---------- Master timeline ---------- */
  const UNIT = 0.66;            // viewport heights of scroll per timeline unit
  const BEATS = {};
  const NAV_AT = [];
  const state = { app: -.7, arch: 0, layer: -1, demo: 0, demoOn: 0 };
  let T = 0, tl = null, trigger = null, lenis = null, scrub = null;

  function sheet(t, out, inn, at, dur) {
    t.set(inn, { visibility: 'visible' }, at);
    t.fromTo(inn, { yPercent: 100 }, { yPercent: 0, duration: dur, ease: 'power2.inOut' }, at);
    t.fromTo($('.slide-bg', inn), { borderTopLeftRadius: 44, borderTopRightRadius: 44 }, { borderTopLeftRadius: 0, borderTopRightRadius: 0, duration: dur * .35, ease: 'power1.in' }, at + dur * .65);
    t.fromTo($('.rim', inn), { opacity: 1 }, { opacity: 0, duration: dur * .3, ease: 'none' }, at + dur * .7);
    t.to(out, { scale: .9, yPercent: -3, duration: dur, ease: 'power2.inOut' }, at);
    t.to($('.dim', out), { opacity: .82, duration: dur, ease: 'power1.inOut' }, at);
    t.fromTo($('.slide-bg', out), { borderRadius: 0 }, { borderRadius: 44, duration: dur * .4, ease: 'power1.out' }, at);
    t.set(out, { visibility: 'hidden' }, at + dur);
  }

  function drawIn(t, scope, at, dur) {
    const paths = $$('.draw', scope), fades = $$('.fade', scope);
    t.fromTo(paths, { strokeDasharray: 1, strokeDashoffset: 1 }, { strokeDashoffset: 0, duration: dur * .7, stagger: { amount: dur * .3 }, ease: 'none' }, at);
    t.fromTo(fades, { opacity: 0 }, { opacity: 1, duration: dur * .24, stagger: { amount: dur * .7 }, ease: 'none' }, at + dur * .06);
  }

  function buildTimeline() {
    const hero = $('.s-hero'), prd = $('.s-prd'), app = $('.s-app'), hap = $('.s-haptic');
    const vh = stageHeight();
    const t = gsap.timeline({ paused: true, defaults: { ease: 'none' } });
    const beat = (name, at) => { BEATS[name] = at; };

    /* --- 1. Hero --- */
    beat('overview', 0);
    gsap.set('.hero-device', { xPercent: -50, x: 0 });
    t.to('.hero-copy', { y: -vh * .1, opacity: 0, duration: .45, ease: 'power1.in' }, .05);
    t.to('.hero-device', { y: -vh * .34, scale: 1.04, duration: 1.3, ease: 'power1.inOut' }, 0);
    $$('.chip').forEach((c) => {
      t.to(c, { yPercent: -parseFloat(c.dataset.depth) * 130, duration: 1.3 }, 0);
      t.to(c, { opacity: 0, duration: .3 }, .7);
    });
    t.to('.hero-role, .scroll-hint', { opacity: 0, duration: .2 }, .05);
    t.to('.s-hero .b1', { yPercent: -18, scale: 1.2, duration: 1.3 }, 0);

    /* --- 2. PRD --- */
    const head = $('.prd-head'), doc = $('#doc'), papers = $$('.paper'), lede = $('.prd-lede');
    gsap.set(head, { yPercent: -50 });
    // Uses the same sizes as .doc in the CSS, because WebKit misreports its layout while the page loads.
    const docTop = vh - clamp(vh * .03, 14, 30) - Math.min(vh * .74, 720);
    gsap.set(doc, { y: narrow ? vh * .92 : vh * .85 - docTop });
    const headTop = narrow ? 0 : -(vh * .5) + Math.max(50, Math.min(vh * .072, 66));
    sheet(t, hero, prd, .6, .95);
    t.fromTo(head, { y: vh * .1, opacity: 0 }, { y: 0, opacity: 1, duration: .55, ease: 'power2.out' }, 1.0);
    beat('prd', 1.6);
    t.to(head, { y: headTop, yPercent: 0, scale: narrow ? .8 : .56, duration: .85, ease: 'power2.inOut' }, 1.85);
    t.to(lede, { opacity: 0, duration: .24 }, 1.85);
    if (narrow) t.to(head, { opacity: 0, duration: .3 }, 2.25);
    t.to(doc, { y: 0, duration: .9, ease: 'power3.inOut' }, 1.82);
    t.to('.s-prd .b1', { yPercent: -22, duration: 4.4 }, 1.8);

    gsap.set(papers[1], { yPercent: 4, scale: .95, zIndex: 2 });
    gsap.set(papers[0], { zIndex: 3 });
    gsap.set(papers[2], { yPercent: 7, scale: .9, zIndex: 1 });
    drawIn(t, papers[0], 2.45, .8);
    beat('docA', 3.3);
    t.to(papers[0], { yPercent: -104, rotation: -2, duration: .65, ease: 'power2.inOut' }, 3.45);
    t.to(papers[1], { yPercent: 0, scale: 1, duration: .6, ease: 'power2.out' }, 3.55);
    t.to(papers[2], { yPercent: 4, scale: .95, duration: .6, ease: 'power2.out' }, 3.55);
    drawIn(t, papers[1], 3.85, .7);
    beat('docB', 4.6);
    t.to(papers[1], { yPercent: -104, rotation: 2, duration: .65, ease: 'power2.inOut' }, 4.75);
    t.to(papers[2], { yPercent: 0, scale: 1, duration: .6, ease: 'power2.out' }, 4.85);
    const real = $('.ui-wipe-real');
    gsap.set(real, { clipPath: 'inset(0% 0% 100% 0%)' });
    drawIn(t, $('#cmpPhone'), 5.15, .55);
    t.fromTo('.n-sketch', { opacity: 0, x: 14 }, { opacity: 1, x: 0, duration: .3 }, 5.3);
    beat('docC', 5.75);
    t.to(real, { clipPath: 'inset(0% 0% 0% 0%)', duration: .75, ease: 'power2.inOut' }, 5.9);
    t.fromTo('.n-real', { opacity: 0, x: -14 }, { opacity: 1, x: 0, duration: .3 }, 6.3);
    beat('docD', 6.7);
    const railItems = $$('.doc-rail li');
    const setRail = (i) => () => railItems.forEach((li, n) => li.classList.toggle('on', n === i));
    [[0, 1.9], [1, 3.75], [2, 5.05]].forEach(([i, at]) => t.add(() => setRail(i)(), at));
    t.add(() => setRail(1)(), 5.04);
    t.add(() => setRail(0)(), 3.74);

    /* --- 3. App --- */
    sheet(t, prd, app, 6.85, .95);
    t.to(state, { app: 0, duration: 1.05, ease: 'power2.out' }, 6.95);
    const appN = APP_ITEMS.length;
    let at = 7.95;
    beat('app', at);
    for (let i = 1; i < appN; i++) {
      t.to(state, { app: i, duration: .62, ease: 'power2.inOut' }, at + .1);
      at += .78;
      beat('app' + i, at);
    }

    /* The last phone tips over and separates into the layers underneath it. */
    const a0 = at + .12;
    t.to(state, { arch: 1, duration: 1.2, ease: 'none' }, a0);
    t.to('.car-foot', { autoAlpha: 0, y: 18, duration: .3, ease: 'power1.in' }, a0);
    t.fromTo('.arch-head', { autoAlpha: 0, y: 26 }, { autoAlpha: 1, y: 0, duration: .5, ease: 'power2.out' }, a0 + .62);
    t.fromTo('#archPill, .arch .arch-note', { autoAlpha: 0 }, { autoAlpha: 1, duration: .36 }, a0 + .84);
    at = a0 + 1.24;
    beat('architecture', at);
    for (let i = 0; i < LAYERS.length; i++) {
      t.to(state, { layer: i, duration: .62, ease: 'power2.inOut' }, at + .1);
      at += .82;
      beat('arch' + (i + 1), at);
    }
    t.to('.s-app .b1', { xPercent: -14, duration: at - 7.9 }, 7.9);
    t.to('.s-app .b2', { xPercent: -80, yPercent: -30, duration: at - a0 }, a0);

    /* --- 4. Haptics --- */
    const h0 = at + .15;
    sheet(t, app, hap, h0, .95);
    t.fromTo('.haptic-device', { y: 70 }, { y: 0, duration: .8, ease: 'power2.out' }, h0 + .25);
    t.fromTo('.haptic-copy', { y: 40 }, { y: 0, duration: .8, ease: 'power2.out' }, h0 + .2);
    t.to(state, { demoOn: 1, duration: .01 }, h0 + .9);
    beat('haptics', h0 + 1);
    t.fromTo(state, { demo: .04 }, { demo: .86, duration: .62, ease: 'power1.inOut' }, h0 + 1.08);
    t.to(state, { demo: 7 / 23, duration: .44, ease: 'power2.inOut' }, h0 + 1.7);
    beat('haptic2', h0 + 2.2);
    t.to('.s-haptic .b1', { xPercent: -10, duration: 2.2 }, h0);
    T = t.duration();
    beat('end', T);
    return t;
  }

  function onUpdate() {
    renderArch();
    renderCarousel(state.app);
    if (scrub) scrub.setDemo(state.demo, state.demoOn > .5);
    updateNav();
  }

  /* ---------- Nav ---------- */
  let navCur = '';
  function updateNav() {
    const t = tl ? tl.time() : 0;
    let cur = 'overview';
    if (t >= BEATS.haptics - .55) cur = 'haptics';
    else if (t >= BEATS.architecture - .6) cur = 'architecture';
    else if (t >= BEATS.app - .55) cur = 'app';
    else if (t >= BEATS.prd - .55) cur = 'prd';
    if (cur !== navCur) { navCur = cur; moveNav(); }
  }
  function moveNav() {
    const link = $(`.nav-links a[data-go="${navCur}"]`), ind = $('#navInd');
    $$('.nav-links a').forEach((a) => { const on = a === link; a.classList.toggle('on', on); if (on) a.setAttribute('aria-current', 'true'); else a.removeAttribute('aria-current'); });
    // The first slide has no link of its own, so the indicator rests until the PRD.
    if (!link) { gsap.to(ind, { opacity: 0, duration: .25, overwrite: true }); return; }
    gsap.to(ind, { x: link.offsetLeft, width: link.offsetWidth, opacity: 1, duration: .55, ease: 'elastic.out(1, .75)', overwrite: true });
  }

  /* ---------- Scroll ---------- */
  function trackTop() { return 0; }
  function scrollRange() { return $('#track').offsetHeight - stageHeight(); }
  function yForTime(t) { return trackTop() + t / T * scrollRange(); }
  function beatList() { return Object.keys(BEATS).map((k) => BEATS[k]).sort((a, b) => a - b); }

  const easeInOut = (x) => (x < .5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);
  const easeOut = (x) => 1 - Math.pow(1 - x, 3);

  function goToTime(t, immediate, landing) {
    const y = yForTime(t);
    if (immediate) { if (lenis) lenis.scrollTo(y, { immediate: true, force: true }); else scrollTo(0, y); return; }
    const dist = Math.abs(y - scrollY);
    // A landing continues motion already under way, so it eases out. A jump starts from rest.
    const duration = landing ? clamp(dist / innerHeight * 1.05, .5, 1.25) : clamp(dist / innerHeight * .75, .55, 1.5);
    snapping = true;
    if (lenis) lenis.scrollTo(y, { duration, easing: landing ? easeOut : easeInOut, force: true, onComplete: () => { snapping = false; } });
    else scrollTo({ top: y, behavior: 'smooth' });
  }

  let lastWheel = -1e4, snapping = false, idleTimer = 0, touching = false, heldScroll = false, lastY = 0, lastDir = 1;

  function scheduleSnap() {
    clearTimeout(idleTimer);
    idleTimer = setTimeout(snap, touching ? 400 : 120);
  }

  function snap() {
    if (snapping || touching || heldScroll) return;
    const t = tl.time(), list = beatList();
    let prev = list[0], next = list[list.length - 1];
    for (const b of list) { if (b <= t + 1e-3) prev = b; if (b >= t - 1e-3) { next = b; break; } }
    if (prev === next) return;
    // A small push in either direction is enough to carry through to the next stop.
    const pushed = lastDir > 0 ? scrollY - yForTime(prev) : yForTime(next) - scrollY;
    const target = lastDir > 0 ? (pushed > 28 ? next : prev) : (pushed > 28 ? prev : next);
    if (Math.abs(yForTime(target) - scrollY) < 2) return;
    goToTime(target, false, true);
  }

  function stepBeat(dir) {
    const t = tl.time(), list = beatList();
    let target = dir > 0 ? list.find((b) => b > t + .02) : list.slice().reverse().find((b) => b < t - .02);
    if (target === undefined) target = dir > 0 ? list[list.length - 1] : 0;
    lastDir = dir;
    goToTime(target);
  }

  function startScroll() {
    gsap.registerPlugin(ScrollTrigger);
    const track = $('#track');
    const applyHeight = () => {
      const lvh = CSS.supports('height', '1lvh') ? 'lvh' : 'vh';
      track.style.height = `${(T * UNIT * 100 + 100).toFixed(1)}${lvh}`;
    };
    applyHeight();

    lenis = new Lenis({ lerp: .085, wheelMultiplier: .9, smoothWheel: true, syncTouch: false, anchors: false });
    lenis.on('scroll', (l) => {
      ScrollTrigger.update();
      const y = scrollY;
      if (Math.abs(y - lastY) > .5) { if (!snapping) lastDir = y > lastY ? 1 : -1; lastY = y; }
      // Wheel input schedules its own landing. This covers touch, the scrollbar and everything else.
      if (!snapping && performance.now() - lastWheel > 320) scheduleSnap();
    });
    gsap.ticker.add((time) => lenis.raf(time * 1000));
    gsap.ticker.lagSmoothing(0);

    trigger = ScrollTrigger.create({ trigger: track, start: 'top top', end: 'bottom bottom', animation: tl, scrub: true, invalidateOnRefresh: false });
    tl.eventCallback('onUpdate', onUpdate);

    addEventListener('touchstart', () => { touching = true; snapping = false; clearTimeout(idleTimer); }, { passive: true });
    addEventListener('touchend', () => { touching = false; scheduleSnap(); }, { passive: true });
    addEventListener('touchcancel', () => { touching = false; scheduleSnap(); }, { passive: true });
    addEventListener('wheel', () => { snapping = false; lastWheel = performance.now(); scheduleSnap(); }, { passive: true });
    if ('onscrollend' in window) addEventListener('scrollend', () => { snapping = false; });

    window.__mytScroll = {
      hold(on) {
        heldScroll = on;
        if (on) { lenis.stop(); clearTimeout(idleTimer); } else { lenis.start(); }
      },
      time: () => tl.time(), beats: BEATS, total: () => T, go: goToTime
    };

    addEventListener('keydown', (e) => {
      if (e.target.closest && e.target.closest('input, textarea')) return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const k = e.key;
      if (k === 'ArrowDown' || k === 'PageDown' || (k === ' ' && !e.shiftKey && !e.target.closest('button, a'))) { e.preventDefault(); stepBeat(1); }
      else if (k === 'ArrowUp' || k === 'PageUp' || (k === ' ' && e.shiftKey && !e.target.closest('button, a'))) { e.preventDefault(); stepBeat(-1); }
      else if (k === 'Home') { e.preventDefault(); goToTime(0); }
      else if (k === 'End') { e.preventDefault(); goToTime(T); }
    });

    $$('[data-go]').forEach((a) => a.addEventListener('click', (e) => {
      e.preventDefault();
      lastDir = 1;
      goToTime(BEATS[a.dataset.go]);
      history.replaceState(null, '', '#' + a.dataset.go);
    }));
    $('.skip').addEventListener('click', (e) => { e.preventDefault(); goToTime(BEATS.prd); });

    const appBeat = (i) => (i === 0 ? BEATS.app : BEATS['app' + i]);
    buildPill('#appPill', APP_ITEMS.length, (to, step) => { const cur = Math.round(state.app); goToTime(appBeat(clamp(to === null ? cur + step : to, 0, APP_ITEMS.length - 1))); });
    const archStops = LAYERS.length + 1;
    const archBeat = (i) => (i === 0 ? BEATS.architecture : BEATS['arch' + i]);
    buildPill('#archPill', archStops, (to, step) => { const cur = Math.round(state.layer + 1); goToTime(archBeat(clamp(to === null ? cur + step : to, 0, archStops - 1))); });

    // A swipe or drag on the carousel moves one card, and stays in step with scroll.
    const car = $('#appCar');
    let dragX = null;
    car.addEventListener('pointerdown', (e) => { if (state.arch < .01) dragX = e.clientX; });
    addEventListener('pointerup', (e) => {
      if (dragX === null) return;
      const dx = e.clientX - dragX;
      dragX = null;
      if (Math.abs(dx) < 36) return;
      const cur = Math.round(state.app);
      goToTime(appBeat(clamp(cur + (dx < 0 ? 1 : -1), 0, APP_ITEMS.length - 1)));
    });

    let lastW = innerWidth;
    addEventListener('resize', () => {
      const wide = innerWidth !== lastW;
      lastW = innerWidth;
      fit();
      if (wide) {
        if (narrowQuery.matches !== narrow) { location.reload(); return; }
        ScrollTrigger.refresh();
        onUpdate();
        moveNav();
      }
      $$('[data-refract]').forEach(refract);
    });

    const hash = location.hash.slice(1);
    if (hash && BEATS[hash] !== undefined) goToTime(BEATS[hash], true);
    if ('scrollRestoration' in history) history.scrollRestoration = 'manual';
  }

  /* ---------- Small touches ---------- */
  function pointerSheen() {
    if (!matchMedia('(hover: hover)').matches) return;
    let current = null;
    addEventListener('pointermove', (e) => {
      const g = e.target.closest && e.target.closest('.glass');
      if (current && current !== g) current.style.setProperty('--sheen', 0);
      current = g;
      if (!g) return;
      const r = g.getBoundingClientRect();
      g.style.setProperty('--sheen', 1);
      g.style.setProperty('--mx', (e.clientX - r.left) + 'px');
      g.style.setProperty('--my', (e.clientY - r.top) + 'px');
    }, { passive: true });
  }

  function intro() {
    const fromTop = scrollY < 10 && !location.hash;
    if (!fromTop) return;
    const q = gsap.timeline({ defaults: { ease: 'power3.out' } });
    q.from('.hero-logo, #h-hero, .hero-copy .lede', { y: 26, opacity: 0, duration: 1.1, stagger: .1 }, .1);
    q.from('.hero-device .phone-box', { y: 150, duration: 1.5, ease: 'expo.out' }, .15);
    q.from('.chip', { opacity: 0, scale: .82, duration: .9, stagger: .09, ease: 'back.out(1.6)', clearProps: 'scale' }, .75);
    q.from('.hero-role, .scroll-hint', { opacity: 0, duration: .8, clearProps: 'opacity' }, 1.05);
    q.from('.nav', { opacity: 0, duration: .8 }, .3);
  }

  function chipParallax() {
    if (!matchMedia('(hover: hover)').matches) return;
    const movers = $$('.chip').map((c) => ({ d: parseFloat(c.dataset.depth), x: gsap.quickTo(c, 'x', { duration: .9, ease: 'power3' }), y: gsap.quickTo(c, 'y', { duration: .9, ease: 'power3' }) }));
    addEventListener('pointermove', (e) => {
      if (tl && tl.time() > .6) return;
      const dx = e.clientX / innerWidth - .5, dy = e.clientY / innerHeight - .5;
      movers.forEach((m) => { m.x(dx * 44 * m.d); m.y(dy * 32 * m.d); });
    }, { passive: true });
  }

  function addGrain() {
    const size = 180, c = document.createElement('canvas');
    c.width = c.height = size;
    const ctx = c.getContext('2d'), img = ctx.createImageData(size, size);
    for (let i = 0; i < img.data.length; i += 4) {
      const v = Math.random() * 255;
      img.data[i] = img.data[i + 1] = img.data[i + 2] = v; img.data[i + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);
    // Inside each background only, so phone screens, paper and charts stay perfectly clean.
    const url = `url(${c.toDataURL()})`;
    $$('.slide-bg').forEach((bg) => {
      const g = document.createElement('i');
      g.className = 'grain';
      g.style.backgroundImage = url;
      bg.appendChild(g);
    });
  }

  function addRims() {
    $$('.slide').forEach((s, i) => {
      if (!i) return;
      const rim = document.createElement('i');
      rim.className = 'rim';
      $('.slide-bg', s).after(rim);
    });
  }

  /* ---------- Boot ---------- */
  function boot() {
    buildDevices();
    buildDoc();
    buildCarousel();
    buildArch();
    if (window.gsap) scrub = buildScrub();
    fit();

    if (isStatic) {
      if (scrub) scrub.showDefault();
      return;
    }
    addRims();
    addGrain();
    tl = buildTimeline();
    renderCarousel(state.app);
    startScroll();
    onUpdate();
    moveNav();
    intro();
    pointerSheen();
    chipParallax();
    $$('[data-refract]').forEach(refract);
    if (document.fonts && document.fonts.ready) {
      document.fonts.ready.then(() => { fit(); ScrollTrigger.refresh(); moveNav(); $$('[data-refract]').forEach(refract); });
    }
    addEventListener('load', () => ScrollTrigger.refresh());
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
