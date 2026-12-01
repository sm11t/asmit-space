/* The discovery pipeline, run as a small simulation: discover, validate, load,
   with one flaky endpoint that retries on backoff and, when broken, raises an alert. */
(function () {
  'use strict';

  const $ = (s, el) => (el || document).querySelector(s);
  const reduce = document.documentElement.classList.contains('static');
  // One second of backoff plays as this many milliseconds, so a run takes seconds, not minutes.
  const SECOND = 420;

  // Sample endpoints. The .example domain is reserved, so none of these can be real.
  const ENDPOINTS = [
    { id: 'quayside', url: 'quayside.example/stores' },
    { id: 'harrow', url: 'harrow-finch.example/locations' },
    { id: 'pier', url: 'pier-nine.example/locations', flaky: true },
    { id: 'calder', url: 'calder-time.example/api/stores' },
    { id: 'rowan', url: 'rowan-time.example/stores', bad: 'no street address' }
  ];

  const CODE = [
    ['<span class="k">def</span> <span class="f">with_retries</span>(step, attempts=<span class="n">4</span>, wait=<span class="n">1.0</span>):'],
    ['    <span class="k">for</span> n <span class="k">in</span> range(<span class="n">1</span>, attempts + <span class="n">1</span>):'],
    ['        <span class="k">try</span>:'],
    ['            <span class="k">return</span> step()', 'try'],
    ['        <span class="k">except</span> TransientError <span class="k">as</span> err:'],
    ['            <span class="k">if</span> n == attempts:'],
    ['                alert(<span class="s">f"{step.__name__} failed: {err}"</span>)', 'alert'],
    ['                <span class="k">raise</span>'],
    ['            time.sleep(wait)', 'wait'],
    ['            wait *= <span class="n">2</span>  <span class="c"># 1s, 2s, 4s</span>', 'wait']
  ];

  function initPipeline() {
    const root = $('#pipe');
    if (!root) return;
    const runBtn = $('#pipeRun'), brk = $('#pipeBreak'), health = $('#pipeHealth');
    const log = $('#pipeLog'), alertBox = $('#pipeAlert'), alertText = $('#pipeAlertText');
    const bo = Array.from(document.querySelectorAll('#pipeBackoff .bo-row'));
    const st = (k) => root.querySelector(`[data-st="${k}"]`);
    const code = $('#codeRetry');
    code.innerHTML = CODE.map((c) => `<span class="code-line"${c[1] ? ` data-hit="${c[1]}"` : ''}>${c[0]}</span>`).join('');

    let running = false, runId = 0, t0 = 0;
    const name = (ep) => ep.url.split('.')[0];
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

    function stamp() {
      const s = Math.floor((performance.now() - t0) / SECOND);
      return `00:${String(s).padStart(2, '0')}`;
    }
    function line(text, kind) {
      const li = document.createElement('li');
      if (kind) li.className = kind;
      li.innerHTML = `<time>${stamp()}</time><span>${text}</span>`;
      log.appendChild(li);
      log.scrollTop = log.scrollHeight;
    }
    function state(k, text, cls) {
      const el = st(k);
      el.querySelector('.st-state').textContent = text;
      el.classList.remove('active', 'done', 'fail');
      if (cls) el.classList.add(cls);
    }
    function flash(hit) {
      code.querySelectorAll(`[data-hit="${hit}"]`).forEach((l) => { l.classList.remove('hit'); void l.offsetWidth; l.classList.add('hit'); });
    }
    function setHealth(ok) {
      health.classList.toggle('bad', !ok);
      health.querySelector('b').textContent = ok ? 'OK' : 'Failing';
    }

    // Move a record chip to another station. Measured before and after, so it works in any layout.
    function moveChip(chip, to) {
      const a = chip.getBoundingClientRect();
      st(to).querySelector('.bin').appendChild(chip);
      if (reduce || !window.gsap) return;
      const b = chip.getBoundingClientRect();
      gsap.fromTo(chip, { x: a.left - b.left, y: a.top - b.top }, { x: 0, y: 0, duration: .6, ease: 'power3.inOut' });
    }
    function chip(ep) {
      const c = document.createElement('span');
      c.className = 'rec';
      c.textContent = name(ep);
      st('discover').querySelector('.bin').appendChild(c);
      if (!reduce && window.gsap) gsap.from(c, { scale: .4, opacity: 0, duration: .35, ease: 'back.out(2)' });
      return c;
    }

    function reset() {
      ['discover', 'validate', 'load'].forEach((k) => { state(k, 'Waiting'); st(k).querySelector('.bin').innerHTML = ''; });
      log.innerHTML = '';
      alertBox.hidden = true;
      bo.forEach((r) => r.classList.remove('on', 'fail'));
      setHealth(true);
    }

    async function run() {
      if (running) return;
      running = true;
      const me = ++runId;
      runBtn.disabled = true;
      runBtn.textContent = 'Running';
      reset();
      t0 = performance.now();
      const live = () => me === runId;
      const broken = brk.checked;

      line('run started');
      state('discover', 'Running', 'active');
      const chips = {};
      for (const ep of ENDPOINTS) {
        if (!live()) return;
        if (ep.flaky) {
          bo[0].classList.add('on');
          flash('try');
          line(`${ep.url}  <b class="e">503</b>  retry in 1s`, 'warn');
          let attempt = 1, wait = 1;
          for (;;) {
            bo[attempt].classList.add('on');
            flash('wait');
            await sleep(wait * SECOND);
            if (!live()) return;
            attempt += 1;
            flash('try');
            if (!broken) { line(`${ep.url}  <b class="g">200</b>  on try ${attempt}`); break; }
            if (attempt === 4) {
              bo.forEach((r) => r.classList.add('fail'));
              line(`${ep.url}  <b class="e">503</b>  gave up after 4 tries`, 'err');
              flash('alert');
              state('discover', 'Failed', 'fail');
              setHealth(false);
              alertText.textContent = `discover failed for ${ep.url} after 4 tries. Last error: 503 Service Unavailable.`;
              alertBox.hidden = false;
              if (!reduce && window.gsap) gsap.from(alertBox, { y: 14, opacity: 0, duration: .45, ease: 'power3.out' });
              line('run stopped, alert sent', 'err');
              done();
              return;
            }
            wait *= 2;
            line(`${ep.url}  <b class="e">503</b>  retry in ${wait}s`, 'warn');
          }
        } else {
          await sleep(SECOND * .55);
          if (!live()) return;
          line(`${ep.url}  <b class="g">200</b>`);
        }
        chips[ep.id] = chip(ep);
      }
      state('discover', 'Done', 'done');

      await sleep(SECOND * .6);
      if (!live()) return;
      state('validate', 'Running', 'active');
      for (const ep of ENDPOINTS) {
        await sleep(SECOND * .5);
        if (!live()) return;
        moveChip(chips[ep.id], 'validate');
        if (ep.bad) { chips[ep.id].classList.add('bad'); line(`${name(ep)}  rejected: ${ep.bad}`, 'warn'); }
        else line(`${name(ep)}  passed`);
      }
      state('validate', 'Done', 'done');

      await sleep(SECOND * .6);
      if (!live()) return;
      state('load', 'Running', 'active');
      for (const ep of ENDPOINTS) {
        if (ep.bad) continue;
        await sleep(SECOND * .45);
        if (!live()) return;
        moveChip(chips[ep.id], 'load');
        chips[ep.id].classList.add('ok');
      }
      line('load done. Health check OK.', 'good');
      state('load', 'Done', 'done');
      done();
    }

    function done() {
      running = false;
      runBtn.disabled = false;
      runBtn.textContent = 'Run again';
    }

    runBtn.addEventListener('click', run);
    // Breaking or fixing the endpoint mid-run restarts, so the run on screen always matches the switch.
    brk.addEventListener('change', () => { if (running) { runId++; running = false; } run(); });

    // Play once, the first time the panel comes into view.
    if ('IntersectionObserver' in window) {
      const io = new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting)) { io.disconnect(); run(); } }, { threshold: .45 });
      io.observe(root);
    }
  }

  window.WD.initPipeline = initPipeline;
})();
