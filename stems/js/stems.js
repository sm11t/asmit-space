/* Pash showcase: hero waveform, the upload-to-stems journey, code tabs and the scroll engine.
   Scroll position is the only source of truth for the journey: render(p) draws any moment from scratch. */
(function () {
  'use strict';

  const root = document.documentElement;
  const $ = (s, el) => (el || document).querySelector(s);
  const $$ = (s, el) => Array.from((el || document).querySelectorAll(s));
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const smooth = (t) => t * t * (3 - 2 * t);
  const SVG = 'http://www.w3.org/2000/svg';
  const STEM_COLORS = ['#4ade80', '#22c55e', '#16a34a', '#10b981'];   // drums, bass, vocals, other
  let isStatic = root.classList.contains('static');

  /* ---------- 1. Hero waveform: four stems stacked into one mix, then pulled apart ---------- */
  const wave = { split: 0, t: 0, visible: true, canvas: null, ctx: null, w: 0, h: 0, dpr: 1 };

  // Small deterministic noise, so the drawing is the same on every visit.
  const hash = (n) => { const x = Math.sin(n * 127.1) * 43758.5453; return x - Math.floor(x); };
  const vnoise = (x) => { const i = Math.floor(x), f = x - i; return lerp(hash(i), hash(i + 1), smooth(f)); };
  const amps = [
    (u) => { const k = u % 8; return .9 * Math.exp(-k * .85) + .2 * Math.exp(-(u % 2) * 2.2); },          // drums
    (u) => .32 + .22 * Math.sin(u * .19) * vnoise(u / 9) + .18 * (1 - (u % 4) / 4),                        // bass
    (u) => { const gate = smooth(clamp((vnoise(u / 26 + 3) - .38) * 5, 0, 1)); return gate * (.3 + .45 * vnoise(u / 2.6 + 9)); }, // vocals
    (u) => .22 + .1 * Math.sin(u * .045 + 1) + .07 * vnoise(u / 1.7 + 20)                                  // other
  ];
  const hexRGB = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  const STEM_RGB = STEM_COLORS.map(hexRGB);

  function sizeWave() {
    const c = wave.canvas, h = c.clientHeight;
    wave.dpr = Math.min(2, window.devicePixelRatio || 1);
    wave.w = c.clientWidth; wave.h = h;
    c.width = Math.round(wave.w * wave.dpr); c.height = Math.round(h * wave.dpr);
    // Mixed, the song sits under the copy. Separated, its four lanes take over the screen.
    if (isStatic) {
      Object.assign(wave, { mid0: h / 2, unit0: h * .035, rows: [.14, .38, .62, .86].map((r) => h * r), unit1: h * .1 });
    } else {
      const copy = $('.hero-copy'), below = copy.offsetTop + copy.offsetHeight, room = h - below;
      const top = h * .2, bottom = h * .94;
      Object.assign(wave, {
        mid0: below + room / 2,
        unit0: clamp(room / 2 - 14, 40, h * .16) / 2.9,
        rows: [0, 1, 2, 3].map((i) => lerp(top, bottom, (i + .5) / 4)),
        unit1: (bottom - top) / 4 * .42
      });
    }
    $$('.wave-labels li').forEach((li, i) => { li.style.top = wave.rows[i] + 'px'; });
    drawWave();
  }

  function drawWave() {
    // First the mix takes on its four colours, then the lanes slide apart.
    const g = wave.ctx, w = wave.w, h = wave.h, c = smooth(clamp(wave.split / .35, 0, 1)), s = smooth(clamp((wave.split - .3) / .7, 0, 1));
    if (!g || !w) return;
    g.setTransform(wave.dpr, 0, 0, wave.dpr, 0, 0);
    g.clearRect(0, 0, w, h);
    const bw = w < 600 ? 2 : 3, gap = w < 600 ? 2 : 2.4, n = Math.floor(w / (bw + gap));
    const unit = lerp(wave.unit0, wave.unit1, s), rows = wave.rows.map((r) => lerp(wave.mid0, r, s));
    for (let i = 0; i < n; i++) {
      const u = i * .55 + wave.t;
      // Fade the edges so the waveform reads as a slice of a longer song.
      const edge = Math.min(1, i / 18, (n - i) / 18);
      let stack = 0;
      for (let k = 0; k < 4; k++) {
        const a = amps[k](u) * unit * edge;
        const off = lerp(stack, 0, s), y = rows[k], x = i * (bw + gap);
        const [r, gg, b] = STEM_RGB[k];
        const mix = .12 + .88 * c;
        g.fillStyle = `rgb(${lerp(228, r, mix) | 0},${lerp(228, gg, mix) | 0},${lerp(231, b, mix) | 0})`;
        g.globalAlpha = lerp(.82 - k * .1, .95, c);
        g.fillRect(x, y - off - a, bw, a);
        g.fillRect(x, y + off, bw, a);
        stack += a;
      }
    }
    g.globalAlpha = 1;
    const show = clamp((s - .55) / .3, 0, 1);
    $$('.wave-labels li').forEach((li) => { li.style.opacity = show; });
    wave.cap.style.opacity = show;
  }

  function animateWave() {
    let last = performance.now();
    const frame = (now) => {
      if (wave.visible) { wave.t += (now - last) / 1000 * 2.2; drawWave(); }
      last = now;
      requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
    new IntersectionObserver((e) => { wave.visible = e[0].isIntersecting; }).observe(wave.canvas);
  }

  /* ---------- 2. The journey diagram ---------- */
  // Two hand-placed layouts: wide for desktop, tall for phones. Paths run in the direction data moves.
  const LAYOUTS = {
    wide: {
      view: '0 -30 960 356',
      nodes: {
        you: [0, 34, 150, 76, 'Browser', 'React · Web Audio'],
        api: [240, 34, 160, 76, 'API', 'FastAPI · no GPU'],
        sqs: [490, 34, 150, 76, 'Queue', 'Amazon SQS'],
        gpu: [730, 24, 230, 96, 'GPU worker', 'Demucs v4 · CUDA'],
        s3: [240, 226, 720, 96, 'S3', 'per-user prefixes']
      },
      s3Title: [600, 268],
      zones: { up: [256, 250, 220, 54, 'uploads/', '{job}/input.wav'], st: [724, 250, 220, 54, 'songs/{song}/', 'stems/*.wav'] },
      bar: [748, 98, 194, 6],
      edges: {
        e1: ['M150 72 H240', 'upload', 195, 62, 'middle'],
        e2: ['M320 110 V250', 'input file', 330, 186, 'start'],
        e3: ['M400 72 H490', 'message', 445, 62, 'middle'],
        e4: ['M640 72 H730', 'long poll', 685, 62, 'middle'],
        e5: ['M440 250 V182 H770 V120', 'download', 600, 172, 'middle'],
        e7: ['M240 292 H75 V110', 'presigned URL', 86, 196, 'start']
      },
      stems: [800, 820, 840, 860].map((x) => `M${x} 120 V250`),
      stemsLabel: [872, 190, '4 × .wav'],
      poll: ['M60 34 C60 -8 320 -8 320 34', 190, -10, 'GET /status · every 1 s']
    },
    tall: {
      view: '0 -34 360 352',
      nodes: {
        you: [0, 0, 165, 56, 'Browser', 'React'],
        api: [195, 0, 165, 56, 'API', 'FastAPI'],
        sqs: [195, 106, 165, 56, 'Queue', 'SQS'],
        gpu: [195, 212, 165, 104, 'GPU worker', 'Demucs · CUDA'],
        s3: [0, 106, 165, 210, 'S3', '']
      },
      s3Title: [82, 128],
      zones: { up: [10, 142, 145, 70, 'uploads/', 'input.wav'], st: [10, 230, 145, 76, 'stems/', '4 × .wav'] },
      bar: [210, 292, 135, 6],
      edges: {
        e1: ['M165 28 H195'],
        e2: ['M240 56 V82 H120 V142'],
        e3: ['M300 56 V106'],
        e4: ['M278 162 V212'],
        e5: ['M155 168 H180 V250 H195'],
        e7: ['M60 106 V56']
      },
      stems: [258, 266, 274, 282].map((y) => `M195 ${y} H155`),
      poll: ['M60 0 C60 -30 280 -30 280 0', 170, -26, 'GET /status · 1 s']
    }
  };

  const dg = {};   // live references into the drawn diagram

  function el(tag, attrs, parent) {
    const e = document.createElementNS(SVG, tag);
    Object.keys(attrs).forEach((k) => e.setAttribute(k, attrs[k]));
    if (parent) parent.appendChild(e);
    return e;
  }
  function text(str, attrs, parent) { const t = el('text', attrs, parent); t.textContent = str; return t; }

  function buildDiagram() {
    const host = $('#diagram');
    const L = LAYOUTS[host.clientWidth < 640 ? 'tall' : 'wide'];
    if (dg.layout === L) return;
    dg.layout = L;
    host.innerHTML = '';
    const svg = el('svg', { viewBox: L.view, preserveAspectRatio: 'xMidYMid meet', 'aria-hidden': 'true' }, host);
    const gEdges = el('g', {}, svg), gNodes = el('g', {}, svg), gTok = el('g', {}, svg);

    dg.nodes = {};
    Object.keys(L.nodes).forEach((id) => {
      const [x, y, w, h, t, s] = L.nodes[id];
      const g = el('g', { class: 'dg-node' }, gNodes);
      el('rect', { class: 'box', x, y, width: w, height: h, rx: 14 }, g);
      if (id === 's3') {
        text(t, { class: 't', x: L.s3Title[0], y: L.s3Title[1], 'text-anchor': 'middle' }, g);
        if (s) text(s, { class: 's', x: L.s3Title[0], y: L.s3Title[1] + 20, 'text-anchor': 'middle' }, g);
      } else {
        text(t, { class: 't', x: x + 16, y: y + 30 }, g);
        text(s, { class: 's', x: x + 16, y: y + 50 }, g);
      }
      dg.nodes[id] = g;
    });
    dg.zones = {};
    Object.keys(L.zones).forEach((id) => {
      const [x, y, w, h, a, b] = L.zones[id];
      const r = el('rect', { class: 'dg-zone', x, y, width: w, height: h, rx: 9 }, dg.nodes.s3);
      text(a, { class: 'dg-zt', x: x + 12, y: y + 23 }, dg.nodes.s3);
      text(b, { class: 'dg-zt dim', x: x + 12, y: y + 41 }, dg.nodes.s3);
      dg.zones[id] = r;
    });
    const [bx, by, bw, bh] = L.bar;
    el('rect', { class: 'dg-bar', x: bx, y: by, width: bw, height: bh, rx: 3 }, dg.nodes.gpu);
    dg.bar = el('rect', { class: 'dg-fill', x: bx, y: by, width: 0, height: bh, rx: 3 }, dg.nodes.gpu);
    dg.barW = bw;

    const edge = (d, color) => {
      el('path', { class: 'dg-base', d }, gEdges);
      const lit = el('path', { class: 'dg-lit', d, pathLength: 1 }, gEdges);
      if (color) lit.style.stroke = color;
      const tok = el('circle', { class: 'dg-tok', r: 5, cx: 0, cy: 0, opacity: 1 }, gTok);
      tok.style.opacity = 0;
      if (color) tok.style.fill = color;
      return { lit, tok, len: lit.getTotalLength() };
    };
    dg.edges = {};
    Object.keys(L.edges).forEach((id) => {
      const [d, label, lx, ly, anchor] = L.edges[id];
      dg.edges[id] = edge(d);
      if (label) dg.edges[id].lab = text(label, { class: 'dg-lab', x: lx, y: ly, 'text-anchor': anchor }, gEdges);
    });
    dg.stems = L.stems.map((d, i) => edge(d, STEM_COLORS[i]));
    if (L.stemsLabel) dg.stemsLab = text(L.stemsLabel[2], { class: 'dg-lab', x: L.stemsLabel[0], y: L.stemsLabel[1] }, gEdges);
    dg.poll = el('path', { class: 'dg-poll', d: L.poll[0] }, gEdges);
    dg.pollLab = text(L.poll[3], { class: 'dg-lab', x: L.poll[1], y: L.poll[2], 'text-anchor': 'middle', opacity: 0 }, gEdges);
  }

  function drawEdge(e, k) {
    k = clamp(k, 0, 1);
    e.lit.style.strokeDashoffset = 1 - k;
    if (e.lab) e.lab.classList.toggle('on', k > 0);
    const moving = k > 0 && k < 1;
    e.tok.style.opacity = moving ? 1 : 0;
    if (moving) {
      const pt = e.lit.getPointAtLength(e.len * k);
      e.tok.setAttribute('cx', pt.x); e.tok.setAttribute('cy', pt.y);
    }
  }

  /* ---------- The job card: the status and progress the worker actually writes ---------- */
  const JOB = 'sample-song.wav', JOB_ID = '3f9a1c2e';
  let cardKey = '';

  function card(step, k) {
    let key, html;
    if (step <= 1) {
      key = 'drop' + step;
      html = `<div class="job-drop"><span class="job-pick">Chosen with the file picker</span><p>${JOB}</p><small>38.20 MB</small></div>` +
        (step === 0 ? '<div class="job-btn">Upload &amp; Separate</div>' : '<div class="job-btn"><i></i>Uploading...</div>');
    } else if (step === 7) {
      // The app marks each stem 50 when its file arrives and 100 once decoded.
      const per = ['drums', 'bass', 'vocals', 'other'].map((s, i) => {
        const t = k * 1.4 - i * .12;
        return [s, t > .55 ? 100 : t > .2 ? 50 : 0, STEM_COLORS[i]];
      });
      key = 'load' + per.map((p) => p[1]).join();
      html = '<div class="job-load"><h4>Loading stems into memory...</h4><p>Web Audio API, one buffer per stem.</p>' +
        per.map(([s, v, c]) => `<div class="ln"><span>${s}</span><span class="bar" style="--c:${c}"><i style="width:${v}%"></i></span><span>${v}%</span></div>`).join('') + '</div>';
    } else {
      let status = 'queued', pct = 0;
      if (step === 4) { status = 'processing'; pct = 10; }
      if (step === 5) { status = 'processing'; pct = k < .32 ? 10 : k < .45 ? 20 : k < .92 ? 41 : 90; }
      if (step === 6) { status = k < .62 ? 'processing' : 'completed'; pct = k < .62 ? 90 : 100; }
      const row = step === 3
        ? `<span>→ 200 {"job_id": "${JOB_ID}", "status": "queued"}</span>`
        : `<span class="jr">job row · </span>status: <b>"${status}"</b> · progress: <b>${pct}</b>`;
      key = 'job|' + [step === 3, status, pct].join();
      html = `<div class="job-top"><span class="job-file">${JOB}</span><span class="job-id">job ${JOB_ID}</span></div>
        <p class="job-status">${status === 'completed' ? 'Completed' : status + '...'}</p>
        <div class="job-track"><div class="job-fill" style="width:${pct}%"></div></div>
        <p class="job-pct">${pct}%</p>
        <p class="job-row">${row}</p>`;
    }
    if (key === cardKey) return;
    // Keep the bar's own transition: patch the width when only the numbers change.
    const fill = $('#job .job-fill');
    if (fill && cardKey.startsWith('job|') && key.startsWith('job|')) {
      const tmp = document.createElement('div');
      tmp.innerHTML = html;
      $('#job .job-status').textContent = $('.job-status', tmp).textContent;
      $('#job .job-pct').textContent = $('.job-pct', tmp).textContent;
      $('#job .job-row').innerHTML = $('.job-row', tmp).innerHTML;
      fill.style.width = $('.job-fill', tmp).style.width;
    } else {
      $('#job').innerHTML = html;
    }
    cardKey = key;
  }

  /* ---------- Rendering one moment of the journey ---------- */
  const N = 8;
  let lastStep = -1;

  function render(p) {
    if (!dg.layout) return;
    p = clamp(p, 0, N - 1e-4);
    const step = Math.floor(p), k = p - step;
    const draw = (i) => (step > i ? 1 : step < i ? 0 : clamp(k / .6, 0, 1));

    drawEdge(dg.edges.e1, draw(1));
    drawEdge(dg.edges.e2, draw(2));
    drawEdge(dg.edges.e3, draw(3));
    drawEdge(dg.edges.e4, draw(4));
    drawEdge(dg.edges.e5, step > 5 ? 1 : step < 5 ? 0 : clamp(k / .3, 0, 1));
    const st = draw(6);
    dg.stems.forEach((e, i) => drawEdge(e, clamp(st * 1.25 - i * .08, 0, 1)));
    if (dg.stemsLab) dg.stemsLab.classList.toggle('on', st > 0);
    drawEdge(dg.edges.e7, draw(7));

    // The page polls once a second from the moment it has a job id.
    const polling = p >= 3.6;
    const beat = polling ? .35 + .65 * Math.abs(Math.sin(p * Math.PI * 2.5)) : 0;
    dg.poll.style.opacity = beat;
    dg.pollLab.setAttribute('opacity', polling ? 1 : 0);

    // Demucs fills the bar while it runs. The job row only moves at its start and end (0.3, then 1.0).
    const gpuFill = step > 5 ? 1 : step < 5 ? 0 : clamp((k - .45) / .47, 0, 1);
    dg.bar.setAttribute('width', (dg.barW * gpuFill).toFixed(1));

    const on = {
      you: step <= 1 || step === 7,
      api: step >= 1 && step <= 3,
      sqs: step === 3 || step === 4,
      gpu: step >= 4 && step <= 6,
      s3: step === 2 || step === 5 || step >= 6
    };
    Object.keys(on).forEach((id) => dg.nodes[id].classList.toggle('on', on[id]));
    dg.zones.up.classList.toggle('on', step === 2 || (step === 5 && k < .4));
    dg.zones.st.classList.toggle('on', step >= 6);

    card(step, k);

    if (step !== lastStep) {
      lastStep = step;
      $$('#steps li').forEach((li, i) => li.classList.toggle('on', i === step));
      $$('#jDots button').forEach((b, i) => {
        b.classList.toggle('on', i === step);
        b.classList.toggle('done', i < step);
        if (i === step) b.setAttribute('aria-current', 'step'); else b.removeAttribute('aria-current');
      });
    }
  }

  function renderFinal() {
    // The stacked layout shows the whole path lit, and the card as the worker leaves it.
    render(N);
    Object.keys(dg.nodes).forEach((id) => dg.nodes[id].classList.remove('on'));
    dg.zones.up.classList.remove('on');
    card(6, 1);
  }

  /* ---------- 4. Code tabs and a tiny highlighter ---------- */
  const KW = 'async|await|def|return|if|not|in|for|while|raise|const|let|lambda|None|True|False|self';
  const RX = new RegExp(`(#[^\\n]*|\\/\\/[^\\n]*)|(f?"(?:[^"\\\\\\n]|\\\\.)*"|'(?:[^'\\\\\\n]|\\\\.)*'|\`[^\`]*\`)|(@\\w+(?:\\.\\w+)?)|\\b(\\d+(?:\\.\\d+)?)\\b|\\b(${KW})\\b`, 'g');
  function highlight(code) {
    const src = code.textContent.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    code.innerHTML = src.replace(RX, (m, c, s, d, n, k) =>
      c ? `<span class="c">${m}</span>` : s ? `<span class="st">${m}</span>` : d ? `<span class="d">${m}</span>` : n ? `<span class="n">${m}</span>` : `<span class="k">${m}</span>`);
  }

  function tabs() {
    const list = $$('.a-tabs [role="tab"]');
    const select = (tab, focus) => {
      list.forEach((t) => {
        const on = t === tab;
        t.setAttribute('aria-selected', on);
        t.tabIndex = on ? 0 : -1;
        $('#' + t.getAttribute('aria-controls')).hidden = !on;
      });
      if (focus) tab.focus();
      if (window.ScrollTrigger && !isStatic) ScrollTrigger.refresh();
    };
    list.forEach((t, i) => {
      t.addEventListener('click', () => select(t));
      t.addEventListener('keydown', (e) => {
        const go = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
        if (go) { e.preventDefault(); select(list[(i + go + list.length) % list.length], true); }
        if (e.key === 'Home') { e.preventDefault(); select(list[0], true); }
        if (e.key === 'End') { e.preventDefault(); select(list[list.length - 1], true); }
      });
    });
  }

  /* ---------- Scroll engine ---------- */
  let lenis = null, journeyST = null;
  const STEP_VH = .72;

  function boxOf(sec) {
    const p = sec.parentElement;
    return p && p.classList.contains('pin-spacer') ? p : sec;
  }

  function goTo(id, immediate) {
    const sec = document.getElementById(id);
    if (!sec) return;
    let y = boxOf(sec).getBoundingClientRect().top + scrollY;
    if (id === 'journey' && journeyST) y = journeyST.start + 2;
    if (lenis) lenis.scrollTo(y, { immediate: !!immediate, duration: 1.3 });
    else scrollTo({ top: y, behavior: immediate || isStatic ? 'auto' : 'smooth' });
  }

  function goToStep(i) {
    if (!journeyST) return;
    const y = journeyST.start + (journeyST.end - journeyST.start) * ((i + .62) / N);
    if (lenis) lenis.scrollTo(y, { duration: .9 }); else scrollTo(0, y);
  }

  let navCur = null;
  function updateNav() {
    const ids = ['journey', 'mixer', 'architecture', 'why', 'did'];
    let cur = null;
    ids.forEach((id) => { const s = document.getElementById(id); if (boxOf(s).getBoundingClientRect().top <= innerHeight * .45) cur = id; });
    if (cur === navCur) return;
    navCur = cur;
    const ind = $('#navInd');
    $$('.nav-links a').forEach((a) => {
      const on = a.dataset.go === cur;
      a.classList.toggle('on', on);
      if (on) { a.setAttribute('aria-current', 'true'); ind.style.transform = `translateX(${a.offsetLeft}px)`; ind.style.width = a.offsetWidth + 'px'; }
      else a.removeAttribute('aria-current');
    });
    ind.style.opacity = cur ? 1 : 0;
  }

  function startScroll() {
    gsap.registerPlugin(ScrollTrigger);
    lenis = new Lenis({ lerp: .09, smoothWheel: true, anchors: false });
    lenis.on('scroll', () => { ScrollTrigger.update(); updateNav(); });
    gsap.ticker.add((time) => lenis.raf(time * 1000));
    gsap.ticker.lagSmoothing(0);

    // One pinned trigger owns the hero: the copy steps aside while the song comes apart.
    const heroTl = gsap.timeline({ defaults: { ease: 'none' } })
      .to('.hero-copy', { y: () => -innerHeight * .12, opacity: 0, duration: .3, ease: 'power1.in' }, .28)
      .to('.scroll-hint', { opacity: 0, duration: .2 }, 0)
      .set({}, {}, 1);
    ScrollTrigger.create({
      trigger: '.hero', start: 'top top', end: '+=85%', pin: true, scrub: true, animation: heroTl, invalidateOnRefresh: true,
      onUpdate: (s) => { wave.split = clamp((s.progress - .08) / .8, 0, 1); drawWave(); }
    });

    journeyST = ScrollTrigger.create({
      trigger: '.journey', start: 'top top', end: () => '+=' + Math.round(innerHeight * STEP_VH * N), pin: true,
      onUpdate: (s) => render(s.progress * N), onRefresh: (s) => render(s.progress * N)
    });

    // Sections after the journey rise in once, the first time they are reached.
    $$('.m-copy, .mixer, .a-head, .a-body, .w-head, .lanes, .point, .stat, .d-head, .did-list, .cta > *:not(.foot)').forEach((e) => {
      e.classList.add('reveal');
      gsap.to(e, { opacity: 1, y: 0, duration: .9, ease: 'power3.out', scrollTrigger: { trigger: e, start: 'top 88%', once: true } });
    });
    // The two lanes play out like the real thing: a short request, then the long GPU run.
    const lanes = gsap.timeline({ scrollTrigger: { trigger: '#lanes', start: 'top 75%', once: true } });
    const wipe = { clipPath: 'inset(0 100% 0 0)' };
    lanes.from('.seg-req', { ...wipe, duration: .5, ease: 'power2.out' })
      .from('.seg-gpu', { ...wipe, duration: 2, ease: 'none' }, .3)
      .from('.tick', { opacity: 0, duration: .15, stagger: .25 }, .55)
      .from('.seg-get', { ...wipe, duration: .4, ease: 'power2.out' }, 2.35);

    $$('[data-go]').forEach((a) => a.addEventListener('click', (e) => {
      e.preventDefault();
      goTo(a.dataset.go);
      history.replaceState(null, '', '#' + a.dataset.go);
    }));
    $('.skip').addEventListener('click', (e) => { e.preventDefault(); goTo('journey'); $('#journey').focus({ preventScroll: true }); });

    let lastW = innerWidth;
    addEventListener('resize', () => {
      sizeWave();
      if (innerWidth !== lastW) { lastW = innerWidth; buildDiagram(); ScrollTrigger.refresh(); }
      updateNav();
    });
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => ScrollTrigger.refresh());
    if ('scrollRestoration' in history) history.scrollRestoration = 'manual';
    // Jump to a linked section only once the pins have been measured for real.
    const hash = location.hash.slice(1);
    const settle = () => { ScrollTrigger.refresh(); if (document.getElementById(hash)) goTo(hash, true); };
    if (document.readyState === 'complete') settle(); else addEventListener('load', settle);
  }

  function dots() {
    const wrap = $('#jDots');
    for (let i = 0; i < N; i++) {
      const b = document.createElement('button');
      b.type = 'button';
      b.setAttribute('aria-label', `Step ${i + 1}: ${$$('#steps li b')[i].textContent}`);
      b.addEventListener('click', () => goToStep(i));
      wrap.appendChild(b);
    }
  }

  /* ---------- Boot ---------- */
  function boot() {
    wave.canvas = $('#waveCanvas');
    wave.ctx = wave.canvas.getContext('2d');
    wave.cap = $('.wave-cap');
    $$('.code code').forEach(highlight);
    tabs();
    dots();
    buildDiagram();
    $('#journey').tabIndex = -1;

    if (!window.gsap || !window.ScrollTrigger || !window.Lenis) { root.classList.add('static'); isStatic = true; }

    if (isStatic) {
      wave.split = 1;
      sizeWave();
      renderFinal();
      addEventListener('resize', () => { sizeWave(); buildDiagram(); renderFinal(); updateNav(); });
      addEventListener('scroll', updateNav, { passive: true });
      return;
    }
    sizeWave();
    render(0);
    animateWave();
    startScroll();
    updateNav();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
