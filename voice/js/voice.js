/* Voice to SQL showcase: hero waveform, the Ctrl+F scene, the question demo,
   the architecture walk and the nav. Scroll drives the scenes; the demo runs on
   the port in pipeline.js. */
(function () {
  'use strict';

  const root = document.documentElement;
  const $ = (s, el) => (el || document).querySelector(s);
  const $$ = (s, el) => Array.from((el || document).querySelectorAll(s));
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  if (!window.gsap || !window.ScrollTrigger) root.classList.add('static');
  const isStatic = root.classList.contains('static');
  const V = window.VOICE;
  // The sample signed-in teacher, "alice". The app sends this id with the text, and
  // main.py sets it on the intent beside params, where build_sql does not read it.
  const TEACHER_ID = 1;

  /* ---------- Waveforms ----------
     Built from the words, so the same sentence always draws the same shape:
     one burst per word, shaped like a syllable, with a short gap between words. */
  function waveOf(text) {
    const words = text.split(/\s+/).filter(Boolean);
    const bars = [], owner = [];
    words.forEach((w, wi) => {
      const n = Math.max(4, Math.round(w.length * 1.6));
      let seed = 7;
      for (const c of w) seed = (seed * 31 + c.charCodeAt(0)) % 9973;
      for (let i = 0; i < n; i++) {
        seed = (seed * 16807) % 2147483647;
        const env = Math.sin(Math.PI * (i + .5) / n);
        bars.push(.14 + .86 * env * (.5 + .5 * (seed % 1000) / 1000));
        owner.push(wi);
      }
      for (let g = 0; g < 3; g++) { bars.push(.06); owner.push(-1); }
    });
    return { bars, owner, words };
  }

  function sizeCanvas(cv) {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = cv.clientWidth, h = cv.clientHeight;
    if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) {
      cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr);
    }
    const ctx = cv.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    return { ctx, w, h };
  }

  // progress 0..1 is the playhead. `live` adds a small wobble, as if still hearing it.
  function drawWave(cv, wave, progress, opts) {
    const o = opts || {};
    const { ctx, w, h } = sizeCanvas(cv);
    ctx.clearRect(0, 0, w, h);
    if (!wave) return;
    const bw = o.bar || 3, gap = o.gap || 3;
    const n = Math.max(8, Math.floor(w / (bw + gap)));
    const t = performance.now() / 160;
    for (let j = 0; j < n; j++) {
      const src = Math.floor(j * wave.bars.length / n);
      let a = wave.bars[src];
      if (o.live && j / n < progress) a *= .82 + .18 * Math.sin(t + j * .9);
      const bh = Math.max(2, a * h * .92);
      ctx.fillStyle = j / n < progress ? o.played : o.rest;
      const x = j * (bw + gap), y = (h - bh) / 2;
      ctx.beginPath();
      if (ctx.roundRect) ctx.roundRect(x, y, bw, bh, bw / 2); else ctx.rect(x, y, bw, bh);
      ctx.fill();
    }
  }
  function wordAt(wave, progress) {
    const i = Math.min(wave.bars.length - 1, Math.floor(progress * wave.bars.length));
    for (let k = i; k >= 0; k--) if (wave.owner[k] >= 0) return wave.owner[k];
    return -1;
  }

  /* ---------- Hero ---------- */
  function hero() {
    const cv = $('#heroWave'), cap = $('#heroWords');
    const text = cap.textContent.trim();
    const wave = waveOf(text);
    cap.innerHTML = wave.words.map((w) => '<span class="w">' + esc(w) + '</span>').join(' ');
    const spans = $$('.w', cap);
    const colors = { played: '#CC4B11', rest: 'rgba(28, 2, 33, .14)', bar: 4, gap: 4 };
    const show = (p) => {
      drawWave(cv, wave, p, colors);
      const at = p >= 1 ? spans.length - 1 : wordAt(wave, p);
      spans.forEach((s, i) => s.classList.toggle('on', i <= at));
    };
    if (isStatic) { show(1); addEventListener('resize', () => show(1)); return; }

    // Play for 4.2s, hold, then start over. Paused while the hero is off screen.
    const PLAY = 4200, HOLD = 1800;
    let start = performance.now(), visible = true, raf = 0;
    const frame = (now) => {
      const t = (now - start) % (PLAY + HOLD);
      show(Math.min(1, t / PLAY));
      raf = visible ? requestAnimationFrame(frame) : 0;
    };
    new IntersectionObserver((es) => {
      visible = es[0].isIntersecting;
      if (visible && !raf) raf = requestAnimationFrame(frame);
    }).observe(cv);
    raf = requestAnimationFrame(frame);
  }

  /* ---------- Before: the Ctrl+F routine ----------
     Everything is drawn from one number, scroll progress through the pinned scene. */
  const SHEET = [
    ['Maya Iyer', 'Trial', 'trial ends tomorrow'],
    ['Daniel Ortiz', 'Member', 'renews today'],
    ['Priya Raman', 'Trial', 'first class booked'],
    ['Sofia Marin', 'Member', 'no class in 2 weeks'],
    ['Lena Fischer', 'Trial', 'trial ends today'],
    ['Omar Haddad', 'Trial', 'never booked'],
    ['Grace Kim', 'Member', ''],
    ['Arjun Mehta', 'Trial', 'trial ends Friday'],
    ['Hannah Cole', 'Member', ''],
    ['Tomas Silva', 'Trial', 'trial, no class yet'],
    ['Nora Price', 'Member', 'renewed'],
    ['Kenji Sato', 'Trial', 'trial ends Sunday']
  ];
  const QUERY = 'trial';
  let beforeKey = '';

  function matchesFor(q) {
    const out = [];
    if (!q) return out;
    SHEET.forEach((row, r) => [1, 2].forEach((c) => {
      const lo = row[c].toLowerCase();
      let i = lo.indexOf(q);
      while (i !== -1) { out.push({ r, c, i }); i = lo.indexOf(q, i + q.length); }
    }));
    return out.sort((a, b) => a.r - b.r || a.c - b.c || a.i - b.i);
  }

  function cellHtml(text, r, c, hits, cur, qLen) {
    const mine = hits.filter((h) => h.r === r && h.c === c);
    if (!mine.length) return esc(text);
    let html = '', at = 0;
    mine.forEach((h) => {
      html += esc(text.slice(at, h.i)) + '<mark class="hit' + (h === cur ? ' cur' : '') + '">' + esc(text.slice(h.i, h.i + qLen)) + '</mark>';
      at = h.i + qLen;
    });
    return html + esc(text.slice(at));
  }

  function renderBefore(p) {
    const keys = $('#keys'), find = $('#find');
    const visibleRows = matchMedia('(max-width: 600px)').matches ? 7 : 8;
    const typed = clamp(Math.floor((p - .12) / .13 * (QUERY.length + 1)), 0, QUERY.length);
    const q = QUERY.slice(0, typed);
    const hits = matchesFor(q);
    // Step through every match between 28% and 90% of the scene.
    const span = clamp((p - .28) / .62, 0, 1) * hits.length;
    const ci = typed === QUERY.length ? clamp(Math.floor(span), 0, hits.length - 1) : 0;
    const sub = span - Math.floor(span);
    const cur = hits[ci];
    const done = p >= .9;
    const typing = !done && typed === QUERY.length && sub > .3 ? 'yes'.slice(0, Math.ceil((sub - .3) / .5 * 3)) : '';

    if (!isStatic) {
      keys.style.opacity = p < .02 ? 0 : p < .14 ? 1 : clamp(1 - (p - .14) / .06, 0, 1);
      keys.classList.toggle('down', p > .05 && p < .1);
      const f = clamp((p - .07) / .05, 0, 1);
      find.style.opacity = f;
      find.style.transform = 'translateY(' + (1 - f) * -6 + 'px)';
      const turn = clamp((p - .9) / .07, 0, 1);
      const t = $('#beforeTurn');
      t.style.opacity = turn;
      t.style.transform = 'translateY(' + (1 - turn) * 12 + 'px)';
    }

    const key = [q, ci, typing, done].join('|');
    if (key === beforeKey) return;
    beforeKey = key;

    $('#findQ').textContent = q;
    $('#findN').textContent = q ? (hits.length ? (ci + 1) + ' of ' + hits.length : 'no results') : '';
    const curRow = cur && q === QUERY ? cur.r : -1;
    let body = '';
    SHEET.forEach((row, r) => {
      // A row is checked once the search has moved past its last match.
      const lastHit = hits.reduce((m, h, i) => (h.r === r ? i : m), -1);
      const checked = q === QUERY && lastHit !== -1 && (done || lastHit < ci);
      const typingHere = !checked && r === curRow && lastHit === ci && typing;
      body += '<tr' + (r === curRow && !done ? ' class="cur"' : '') + '>' +
        '<td>' + esc(row[0]) + '</td>' +
        '<td>' + cellHtml(row[1], r, 1, hits, done ? null : cur, q.length) + '</td>' +
        '<td>' + cellHtml(row[2], r, 2, hits, done ? null : cur, q.length) + '</td>' +
        '<td class="' + (checked ? 'done' : '') + '">' + (checked ? 'yes' : typingHere ? '<span class="typing">' + typingHere + '</span>' : '') + '</td></tr>';
    });
    const table = $('#sheetTable');
    table.querySelector('tbody').innerHTML = body;
    const off = curRow < 0 ? 0 : clamp(curRow - (visibleRows - 3), 0, SHEET.length - visibleRows);
    const rowH = table.querySelector('tbody tr').offsetHeight || 34;
    table.querySelector('tbody').style.transform = 'translateY(' + (-off * rowH) + 'px)';
  }

  function before() {
    $('#sheetTable').innerHTML = '<thead><tr><th>Name</th><th>Plan</th><th>Notes</th><th>Done</th></tr></thead><tbody></tbody>';
    renderBefore(isStatic ? 1 : 0);
  }

  /* ---------- The demo ---------- */
  const D = {};
  let token = 0, current = -1, sortState = null, lastRows = null, lastWave = null, started = false;
  const pause = (ms) => new Promise((res) => setTimeout(res, isStatic ? 0 : ms));

  function step(name, state) {
    const el = $('.step[data-step="' + name + '"]');
    el.classList.remove('live', 'done');
    if (state) el.classList.add(state);
  }
  function resetTrace() {
    ['listen', 'rule', 'intent'].forEach((s) => step(s, null));
    D.traceRule.textContent = 'Rules run top to bottom. The first match wins.';
    D.traceRx.textContent = '';
    D.traceIntent.textContent = '{ }';
    D.traceScope.textContent = '';
  }

  function jsonHtml(value) {
    return esc(JSON.stringify(value, null, 2))
      .replace(/(&quot;|")([^"\n]*?)\1(\s*:)/g, '<span class="k">"$2"</span>$3')
      .replace(/: "([^"\n]*)"/g, ': <span class="s">"$1"</span>')
      .replace(/: (-?\d+(?:\.\d+)?)/g, ': <span class="n">$1</span>');
  }

  const SQL_KW = /\b(SELECT|DISTINCT|FROM|LEFT JOIN|JOIN|ON|WHERE|AND|NOT EXISTS|IN|IS NULL|BETWEEN|INTERVAL|COUNT|AS|ORDER BY|DATE_TRUNC|DATE|NOW|CURRENT_DATE|TRUE)\b/g;
  function sqlLine(line) {
    return esc(line).replace(SQL_KW, '<span class="kw">$1</span>');
  }

  function renderRows(rows, animate) {
    const table = D.appTable;
    if (!rows.length) { table.innerHTML = ''; return; }
    const cols = Object.keys(rows[0]);
    let shown = rows.slice();
    if (sortState) {
      const { col, dir } = sortState;
      shown.sort((a, b) => (a[col] < b[col] ? -1 : a[col] > b[col] ? 1 : 0) * (dir === 'asc' ? 1 : -1));
    }
    table.innerHTML = '<thead><tr>' + cols.map((c) => {
      const on = sortState && sortState.col === c;
      const sort = on ? (sortState.dir === 'asc' ? 'ascending' : 'descending') : 'none';
      return '<th aria-sort="' + sort + '"><button type="button" data-col="' + c + '">' + esc(c) +
        (on ? '<span class="arr" aria-hidden="true">' + (sortState.dir === 'asc' ? '▲' : '▼') + '</span>' : '') + '</button></th>';
    }).join('') + '</tr></thead><tbody>' + shown.map((r) =>
      '<tr' + (animate ? ' class="pending"' : '') + '>' + cols.map((c) => '<td>' + esc(r[c]) + '</td>').join('') + '</tr>'
    ).join('') + '</tbody>';
    if (animate) $$('tbody tr', table).forEach((tr, i) => setTimeout(() => tr.classList.remove('pending'), 60 + i * 90));
  }

  async function run(text, my) {
    text = text.trim();
    if (!text) return;
    if (my === undefined) { my = ++token; resetTrace(); }
    const live = () => my === token;
    sortState = null;
    D.appEmpty.hidden = true; D.appEmpty.classList.remove('busy');

    const hit = V.parse(text);
    step('listen', 'done');
    step('rule', 'live');
    // Typed by hand, so there was no audio for Whisper this time.
    const typed = lastWave === null || D.traceText.dataset.text !== text;
    if (typed) { lastWave = null; D.traceText.dataset.text = ''; }
    $('.step[data-step="listen"]').classList.toggle('typed', typed);
    if (!hit) {
      D.traceText.innerHTML = esc(text) + (typed ? '<span class="step-note">Typed, so Whisper was skipped.</span>' : '');
      D.traceRule.textContent = 'No rule matched. The real service falls back to a filter on one table, which this demo does not run.';
      D.traceIntent.innerHTML = jsonHtml({ query_type: 'simple_filter', params: { table: '…', filters: {} } });
      step('rule', 'done'); step('intent', 'done');
      D.appResult.hidden = true;
      D.appMiss.hidden = false;
      D.appMiss.textContent = 'This demo runs the ' + V.RULE_COUNT + ' intent rules. Try a question about trials, sessions, memberships or your students.';
      return;
    }
    D.appMiss.hidden = true;
    D.traceText.innerHTML = esc(text.slice(0, hit.span[0])) + '<mark>' + esc(text.slice(hit.span[0], hit.span[1])) + '</mark>' + esc(text.slice(hit.span[1])) +
      (typed ? '<span class="step-note">Typed, so Whisper was skipped.</span>' : '');
    D.traceRule.textContent = 'Rule ' + hit.rule + ' of ' + V.RULE_COUNT + ' matched, so the query type is ' + hit.type + '.';
    D.traceRx.textContent = hit.show;
    await pause(450); if (!live()) return;

    step('rule', 'done'); step('intent', 'live');
    D.traceIntent.innerHTML = jsonHtml({ query_type: hit.type, params: hit.params, teacher_id: TEACHER_ID });
    D.traceScope.textContent = 'The intent is plain data: a query type and its params. build_sql turns that into SQL with named placeholders.';
    await pause(450); if (!live()) return;

    step('intent', 'done');
    // Built from params alone, as main.py does.
    const sql = V.build(hit.type, hit.params);
    const lines = sql.split('\n');
    D.appSql.innerHTML = lines.map((l) => '<span class="ln' + (isStatic ? '' : ' pending') + '">' + (sqlLine(l) || ' ') + '</span>').join('');
    D.appResult.hidden = false;
    D.appCount.textContent = '';
    D.appTable.innerHTML = '';
    const lns = $$('.ln', D.appSql);
    for (let i = 0; i < lns.length; i++) { await pause(70); if (!live()) return; lns[i].classList.remove('pending'); }
    await pause(350); if (!live()) return;

    lastRows = V.rows(hit.type, hit.params);
    D.appCount.textContent = '(' + lastRows.length + ')';
    renderRows(lastRows, !isStatic);
  }

  async function play(i) {
    const my = ++token;
    started = true;
    current = i;
    D.picks.forEach((b, k) => b.setAttribute('aria-pressed', String(k === i)));
    const text = V.QUESTIONS[i];
    resetTrace();
    D.appResult.hidden = true; D.appMiss.hidden = true;
    // Hold the space the results will fill, so the panel is never a blank block.
    D.appEmpty.hidden = false; D.appEmpty.classList.add('busy'); D.appEmpty.textContent = 'Listening…';
    D.input.value = '';
    D.input.disabled = true; D.run.disabled = true;
    D.mic.classList.add('rec');
    D.input.placeholder = 'Listening…';
    D.traceText.textContent = 'Listening…';
    D.traceText.dataset.text = text;
    step('listen', 'live');
    $('.step[data-step="listen"]').classList.remove('typed');
    lastWave = waveOf(text);
    const colors = { played: '#CC4B11', rest: 'rgba(28, 2, 33, .12)', bar: 3, gap: 3 };

    if (isStatic) {
      drawWave(D.traceWave, lastWave, 1, colors);
    } else {
      await new Promise((done) => {
        const t0 = performance.now(), dur = 1900;
        const frame = (now) => {
          if (my !== token) return done();
          const p = Math.min(1, (now - t0) / dur);
          drawWave(D.traceWave, lastWave, p, Object.assign({ live: true }, colors));
          if (p < 1) requestAnimationFrame(frame); else done();
        };
        requestAnimationFrame(frame);
      });
    }
    if (my !== token) return;
    drawWave(D.traceWave, lastWave, 1, colors);
    D.mic.classList.remove('rec');
    D.input.placeholder = 'Transcribing…';
    D.traceText.textContent = 'Transcribing…';
    D.appEmpty.textContent = 'Transcribing…';
    await pause(500); if (my !== token) return;

    D.input.disabled = false;
    if (isStatic) D.input.value = text;
    else for (let k = 1; k <= text.length; k++) { D.input.value = text.slice(0, k); await pause(16); if (my !== token) return; }
    D.traceText.textContent = text;
    D.run.disabled = false;
    await pause(250); if (my !== token) return;
    run(text, my);
  }

  function demo() {
    ['appInput', 'mic', 'run', 'appEmpty', 'appResult', 'appSql', 'appCount', 'appTable', 'appMiss',
      'traceWave', 'traceText', 'traceRule', 'traceRx', 'traceIntent', 'traceScope'].forEach((id) => { D[id] = $('#' + id); });
    D.input = D.appInput;
    const picker = $('#picker');
    picker.innerHTML = V.QUESTIONS.map((q) => '<button type="button" aria-pressed="false">' + esc(q) + '</button>').join('');
    D.picks = $$('button', picker);
    D.picks.forEach((b, i) => b.addEventListener('click', () => {
      play(i);
      // On a phone the app sits below the questions; bring it up so the run is seen.
      const box = $('.browser').getBoundingClientRect();
      if (matchMedia('(max-width: 900px)').matches && box.top > innerHeight * .4) {
        const y = scrollY + box.top - 76;
        if (window.__lenis) window.__lenis.scrollTo(y, { duration: 1 }); else scrollTo({ top: y, behavior: isStatic ? 'auto' : 'smooth' });
      }
    }));
    D.mic.addEventListener('click', () => play(current < 0 ? 0 : current));
    $('#appForm').addEventListener('submit', (e) => {
      e.preventDefault();
      D.picks.forEach((b) => b.setAttribute('aria-pressed', String(V.QUESTIONS[D.picks.indexOf(b)] === D.input.value.trim())));
      run(D.input.value);
    });
    D.appTable.addEventListener('click', (e) => {
      const b = e.target.closest('button[data-col]');
      if (!b || !lastRows) return;
      const col = b.dataset.col;
      sortState = sortState && sortState.col === col ? { col, dir: sortState.dir === 'asc' ? 'desc' : 'asc' } : { col, dir: 'asc' };
      renderRows(lastRows, false);
      const again = $('button[data-col="' + col + '"]', D.appTable);
      if (again) again.focus();
    });
    addEventListener('resize', () => {
      if (lastWave) drawWave(D.traceWave, lastWave, 1, { played: '#CC4B11', rest: 'rgba(28, 2, 33, .12)', bar: 3, gap: 3 });
    });
    // Play the first question once the demo is on screen, unless someone already picked.
    new IntersectionObserver((es, io) => {
      if (es[0].isIntersecting) { io.disconnect(); if (!started) play(0); }
    }, { threshold: .35 }).observe($('.demo'));
  }

  /* ---------- Code samples ---------- */
  const KW = {
    py: 'def|return|if|else|async|await|for|in|is|not|None|and|or',
    go: 'func|for|range|return|make|map|any',
    js: 'const|let|async|await|new|return',
    sql: 'CREATE|TABLE|SERIAL|PRIMARY|KEY|INT|NOT|NULL|REFERENCES|UNIQUE'
  };
  function highlight(el) {
    const lang = el.dataset.lang;
    const cm = lang === 'py' ? '#[^\\n]*' : lang === 'sql' ? '--[^\\n]*' : '//[^\\n]*';
    const re = new RegExp('(' + cm + ')|([rf]?"(?:[^"\\\\\\n]|\\\\.)*")|\\b(' + KW[lang] + ')\\b|(@\\w+(?:\\.\\w+)?)', 'g');
    const src = el.textContent;
    let out = '', at = 0, m;
    while ((m = re.exec(src))) {
      out += esc(src.slice(at, m.index));
      const t = esc(m[0]);
      if (m[1]) out += '<span class="cm">' + t + '</span>';
      else if (m[2]) out += '<span class="st">' + t.replace(/:teacher_id/g, '<span class="ph">:teacher_id</span>') + '</span>';
      else out += '<span class="kw">' + t + '</span>';
      at = m.index + m[0].length;
    }
    el.innerHTML = out + esc(src.slice(at));
  }

  /* ---------- Architecture walk ---------- */
  function setStop(i) {
    const stops = $$('.stop');
    const s = stops[i];
    stops.forEach((x) => x.classList.toggle('on', x === s));
    const node = s ? s.dataset.node : null;
    $$('.node').forEach((n) => n.classList.toggle('on', n.dataset.node === node));
    $$('.chips li').forEach((c) => c.classList.toggle('on', c.dataset.node === node));
    const words = s ? s.dataset.wires.split(' ') : [];
    const pairs = [];
    for (let k = 0; k < words.length; k += 2) pairs.push(words[k] + ' ' + words[k + 1]);
    $$('.wire').forEach((w) => w.classList.toggle('on', pairs.includes(w.dataset.wire)));
  }

  /* ---------- Nav ---------- */
  function setNav(id) {
    const links = $$('.nav-links a');
    const ind = $('#navInd');
    let on = null;
    links.forEach((a) => { const hit = a.dataset.go === id; a.classList.toggle('on', hit); if (hit) on = a; });
    if (!on) { ind.style.opacity = 0; return; }
    ind.style.opacity = 1;
    ind.style.width = on.offsetWidth + 'px';
    ind.style.transform = 'translateX(' + on.offsetLeft + 'px)';
  }

  /* ---------- Scroll ---------- */
  function startScroll() {
    gsap.registerPlugin(ScrollTrigger);
    let lenis = null;
    if (window.Lenis) {
      lenis = new Lenis({ lerp: .09, wheelMultiplier: .95, smoothWheel: true, syncTouch: false });
      window.__lenis = lenis;
      lenis.on('scroll', ScrollTrigger.update);
      gsap.ticker.add((t) => lenis.raf(t * 1000));
      gsap.ticker.lagSmoothing(0);
    }

    ScrollTrigger.create({
      trigger: '#before', start: 'top top', end: () => '+=' + Math.round(innerHeight * 1.9),
      pin: true, onUpdate: (st) => renderBefore(st.progress)
    });

    $$('.stop').forEach((s, i) => ScrollTrigger.create({
      trigger: s, start: 'top 62%', end: 'bottom 62%',
      onToggle: (st) => { if (st.isActive) setStop(i); }
    }));

    // The pinned scene lives inside its spacer, so the spacer measures it.
    const boxOf = (id) => { const el = $('#' + id); return el.parentElement.classList.contains('pin-spacer') ? el.parentElement : el; };
    ['before', 'ask', 'pipeline', 'did'].forEach((id) => ScrollTrigger.create({
      trigger: boxOf(id), start: 'top 50%', end: 'bottom 50%',
      onToggle: (st) => { if (st.isActive) setNav(id); else if ($('.nav-links a.on[data-go="' + id + '"]')) setNav(null); }
    }));

    // The nav turns dark over the dark sections.
    const nav = $('#nav');
    const dark = [boxOf('before'), $('.later')];
    const tone = () => nav.classList.toggle('dark', dark.some((el) => {
      const r = el.getBoundingClientRect();
      return r.top <= 40 && r.bottom >= 40;
    }));
    ScrollTrigger.addEventListener('refresh', tone);
    addEventListener('scroll', tone, { passive: true });
    tone();

    $$('[data-go]').forEach((a) => a.addEventListener('click', (e) => {
      e.preventDefault();
      const target = boxOf(a.dataset.go);
      if (lenis) lenis.scrollTo(target, { duration: 1.2 }); else target.scrollIntoView();
    }));

    addEventListener('load', () => ScrollTrigger.refresh());
    if (document.fonts) document.fonts.ready.then(() => ScrollTrigger.refresh());
  }

  function boot() {
    hero();
    before();
    demo();
    $$('.code code[data-lang]').forEach(highlight);
    if (isStatic) {
      // No scroll engine here, but the nav still needs to read over the dark sections.
      const nav = $('#nav'), dark = [$('#before'), $('.later')];
      const tone = () => nav.classList.toggle('dark', dark.some((el) => {
        const r = el.getBoundingClientRect();
        return r.top <= 40 && r.bottom >= 40;
      }));
      addEventListener('scroll', tone, { passive: true });
      tone();
      return;
    }
    startScroll();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
