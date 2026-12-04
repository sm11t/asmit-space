/* Helix showcase: the gates as a hologram funnel.
   26 points of light fall through three rings. Each stops on the ring of the first gate
   it fails; the ones that clear all three reach the shortlist. The budget and reserve
   controls re-run the same rules (data.js) and the points move to their new places. */
(function () {
  'use strict';

  const HX = window.HX;
  const { holo, BUSINESSES, screen, money, short } = HX;
  const dropOrder = (i) => .15 + i * .07;
  const { surface, camera, ink, label, dot, ease, isStatic, CYAN } = holo;
  const $ = (s, el) => (el || document).querySelector(s);
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const shortName = (b) => b.label.split(' / ')[0];

  /* ---------- Shared state: the funnel writes it, the Finance Lab and memo read it ---------- */
  const subs = [];
  const state = HX.state = { budget: 600000, reserve: 50000, result: null, selected: null, kase: 'base' };
  HX.subscribe = (fn) => { subs.push(fn); if (state.result) fn(state); };
  HX.publish = () => subs.forEach((fn) => fn(state));
  HX.select = (key) => { state.selected = key; HX.publish(); };

  // Levels down the funnel: intake, three gates, cleared, shortlist.
  const LEVELS = [
    { y: 23, r: 21 }, { y: 13, r: 17.5 }, { y: 3, r: 13.5 }, { y: -7, r: 9.6 }, { y: -15, r: 6 }
  ];
  const GATE = { building: 1, afford: 2, compliance: 3 };

  function build() {
    const canvas = $('#funnelHolo'), tip = $('#funnelTip');
    const S = surface(canvas), ctx = S.ctx, pen = ink();
    const N = BUSINESSES.length;
    const tokens = BUSINESSES.map((b, i) => ({
      b, i, th: -Math.PI / 2 + i * Math.PI * 2 / N, lv: 0, v: 0, target: 0, delay: 0, slot: -1, g: null, arrived: true
    }));
    const flashes = [], ripples = [];
    let started = isStatic, dropAt = 0, clock = 0, hover = null, pinned = null, view = null;

    // Where a token is, in 3D, for a level that may be fractional.
    // Past the cleared ring, a shortlisted token leaves 3D and settles on its pedestal (see frame).
    function pos(tk, lv) {
      const i = Math.min(4, Math.floor(lv)), j = Math.min(4, i + 1), f = Math.min(1, lv - i);
      const y = LEVELS[i].y + (LEVELS[j].y - LEVELS[i].y) * f, r = LEVELS[i].r + (LEVELS[j].r - LEVELS[i].r) * f;
      return [r * Math.cos(tk.th), y, r * Math.sin(tk.th)];
    }

    function apply(res, mode) {
      res.all.forEach((g, i) => {
        const tk = tokens[i];
        tk.g = g;
        tk.slot = res.shortlist.indexOf(g);
        tk.target = g.stoppedAt ? GATE[g.stoppedAt] : tk.slot >= 0 ? 5 : 4;
        if (mode === 'drop') { tk.lv = 0; tk.v = 0; tk.delay = dropOrder(i); tk.arrived = false; }
        else if (tk.lv !== tk.target) { tk.delay = 0; tk.arrived = false; }
        if (isStatic) { tk.lv = tk.target; tk.arrived = true; }
      });
      // The drop is timed from the next frame drawn, since the clock only runs while the funnel is on screen.
      if (mode === 'drop') dropAt = null;
    }

    function step(dt) {
      tokens.forEach((tk) => {
        if (clock - dropAt < tk.delay || tk.arrived) return;
        const before = tk.lv;
        if (tk.target > tk.lv) {
          tk.v = Math.min(3.2, tk.v + 7 * dt);
          tk.lv = Math.min(tk.target, tk.lv + tk.v * dt);
          for (let k = Math.floor(before) + 1; k <= Math.floor(tk.lv) && k <= 3; k++) {
            if (k < tk.target) flashes.push({ k, th: tk.th, t: clock });
          }
        } else {
          tk.v = 0;
          tk.lv += (tk.target - tk.lv) * Math.min(1, dt * 7);
          if (Math.abs(tk.target - tk.lv) < .004) tk.lv = tk.target;
        }
        if (tk.lv === tk.target) { tk.arrived = true; tk.v = 0; ripples.push({ tk, t: clock }); }
      });
    }

    function frame(t) {
      const dt = Math.min(.05, view && view.last ? t - view.last : .016);
      if (view) view.last = t;
      clock = isStatic ? 99 : t;
      if (dropAt === null) dropAt = clock;
      if (started && !isStatic) step(dt);
      if (S.fit()) hover = null;
      S.clear();
      const w = S.w, h = S.h, narrow = w < 560;
      const unit = Math.min(w / (narrow ? 64 : 62), h / 62);
      const P = camera({ yaw: isStatic ? .25 : .25 + Math.sin(t * .16) * .32, pitch: .36, dist: 130, scale: unit, cx: w * (narrow ? .4 : .42), cy: h * .4 });
      // three pedestals for the shortlist, in a level row under the funnel
      const gap = Math.min(150, (w - 30) / 3), slots = [0, 1, 2].map((k) => [w * .46 + (k - 1) * gap, h - 74]);

      // grid floor and funnel wireframe
      holo.drawGrid(P, pen, grid, -27, .2);
      pen.flush(ctx, CYAN, .8, 0);
      for (let m = 0; m < 13; m++) {
        const th = m * Math.PI * 2 / 13;
        for (let i = 0; i < 4; i++) {
          const a = LEVELS[i], b = LEVELS[i + 1];
          const p = P(a.r * Math.cos(th), a.y, a.r * Math.sin(th)), q = P(b.r * Math.cos(th), b.y, b.r * Math.sin(th));
          pen.line(p[0], p[1], q[0], q[1], .12);
        }
      }
      LEVELS.slice(0, 5).forEach((L, i) => {
        const gate = i >= 1 && i <= 3, n = 96;
        for (let s = 0; s < n; s++) {
          if (i === 0 && s % 2) continue;
          const a = s / n * Math.PI * 2, b = (s + 1) / n * Math.PI * 2;
          const p = P(L.r * Math.cos(a), L.y, L.r * Math.sin(a)), q = P(L.r * Math.cos(b), L.y, L.r * Math.sin(b));
          const depth = .55 + .45 * Math.max(0, Math.min(1, (-(p[2] + q[2]) / 2 / (L.r || 1) + 1) / 2));
          pen.line(p[0], p[1], q[0], q[1], (gate ? .62 : .32) * depth);
        }
        if (gate) tokens.forEach((tk) => {
          const p = P((L.r - .9) * Math.cos(tk.th), L.y, (L.r - .9) * Math.sin(tk.th)), q = P(L.r * Math.cos(tk.th), L.y, L.r * Math.sin(tk.th));
          pen.line(p[0], p[1], q[0], q[1], .3);
        });
      });
      // pedestals: a ring of light with a faint column above it
      slots.forEach(([x, y]) => {
        for (let s = 0; s < 32; s++) {
          const a = s / 32 * Math.PI * 2, b = (s + 1) / 32 * Math.PI * 2;
          pen.line(x + 24 * Math.cos(a), y + 7 * Math.sin(a), x + 24 * Math.cos(b), y + 7 * Math.sin(b), .55);
        }
        pen.line(x - 24, y, x - 18, y - 46, .12); pen.line(x + 24, y, x + 18, y - 46, .12);
      });
      // a gate flashes where a point passes through it
      for (let k = flashes.length - 1; k >= 0; k--) {
        const f = flashes[k], age = clock - f.t;
        if (age > .6) { flashes.splice(k, 1); continue; }
        const L = LEVELS[f.k];
        for (let s = -3; s < 3; s++) {
          const a = f.th + s * .05, b = f.th + (s + 1) * .05;
          const p = P(L.r * Math.cos(a), L.y, L.r * Math.sin(a)), q = P(L.r * Math.cos(b), L.y, L.r * Math.sin(b));
          pen.line(p[0], p[1], q[0], q[1], (1 - age / .6));
        }
      }
      pen.flush(ctx, CYAN, 1, 3.4);

      // tokens
      tokens.forEach((tk) => {
        const p3 = pos(tk, tk.lv), p = P(p3[0], p3[1], p3[2]);
        if (tk.slot >= 0 && tk.lv > 4) {
          const k = ease(Math.min(1, tk.lv - 4)), sl = slots[tk.slot];
          p[0] += (sl[0] - p[0]) * k; p[1] += (sl[1] - 8 - p[1]) * k;
        }
        tk.sx = p[0]; tk.sy = p[1];
        const waiting = dropAt !== null && clock - dropAt < tk.delay && !tk.arrived;
        const stopped = tk.g && tk.g.stoppedAt && tk.arrived;
        const short_ = tk.slot >= 0 && tk.lv > 4.5;
        const hot = tk === hover || tk === pinned;
        if (!tk.arrived && tk.v > .6 && tk.lv < 4) {
          const tail = pos(tk, Math.max(0, tk.lv - .32)), tp = P(tail[0], tail[1], tail[2]);
          pen.line(tp[0], tp[1], p[0], p[1], .7);
        }
        if (stopped) dot(ctx, p[0], p[1], hot ? 3 : 2.1, hot ? .9 : .42, '236,237,239');
        else dot(ctx, p[0], p[1], short_ ? 4.6 : hot ? 3.6 : 2.6, waiting ? .55 : short_ ? 1 : .9);
        if (hot) { pen.line(p[0] - 9, p[1], p[0] - 5, p[1], .9); pen.line(p[0] + 5, p[1], p[0] + 9, p[1], .9); }
      });
      for (let k = ripples.length - 1; k >= 0; k--) {
        const r = ripples[k], age = clock - r.t;
        if (age > .7 || isStatic) { ripples.splice(k, 1); continue; }
        const rad = 3 + age * 22;
        ctx.globalCompositeOperation = 'lighter';
        ctx.strokeStyle = `rgba(${CYAN},${.5 * (1 - age / .7)})`;
        ctx.lineWidth = 1;
        ctx.beginPath(); ctx.ellipse(r.tk.sx, r.tk.sy, rad, rad * .4, 0, 0, Math.PI * 2); ctx.stroke();
      }
      pen.flush(ctx, CYAN, 1, 2.6);

      // labels: counts on each ring, names under the pedestals
      const res = state.result;
      if (res) {
        const counts = [
          ['26 BUSINESSES', 'in the registry'],
          ['1 · BUILDING', `${res.stopped.building.length} stop here`],
          ['2 · AFFORDABILITY', `${res.stopped.afford.length} stop here`],
          ['3 · COMPLIANCE', `${res.stopped.compliance.length} stop here`],
          ['CLEARED', `${res.cleared.length} pass every gate`]
        ];
        counts.forEach(([title, sub], i) => {
          const L = LEVELS[i];
          let best = null;
          for (let s = 0; s < 24; s++) { const a = s / 24 * Math.PI * 2, p = P(L.r * Math.cos(a), L.y, L.r * Math.sin(a)); if (!best || p[0] > best[0]) best = p; }
          const lx = w - 8;
          ctx.font = '400 12px Inter, system-ui, sans-serif';
          const room = lx - ctx.measureText(sub).width - 14;
          if (room > best[0] + 10) pen.line(best[0] + 6, best[1], room, best[1], .3);
          label(ctx, lx, best[1] - 4, title, sub, 'right');
        });
        pen.flush(ctx, CYAN, .8, 0);
        tokens.forEach((tk) => {
          if (tk.slot < 0 || tk.lv < 4.9) return;
          ctx.globalCompositeOperation = 'source-over';
          ctx.textAlign = 'center';
          ctx.font = `600 ${narrow ? 10.5 : 12}px Inter, system-ui, sans-serif`;
          ctx.fillStyle = 'rgba(236,237,239,.92)';
          ctx.fillText(`${tk.slot + 1}  ${shortName(tk.b)}`, tk.sx, tk.sy + 24);
        });
      }
    }

    const grid = holo.gridModel(36, 4);
    view = holo.register(canvas, frame, 99);

    /* ---------- The tooltip ---------- */
    function describe(g) {
      const b = g.business;
      if (g.stoppedAt === 'building') return ['Stopped at the building gate', g.building.note];
      if (g.stoppedAt === 'afford') return ['Stopped at affordability', g.afford.note];
      if (g.stoppedAt === 'compliance') return ['Stopped at compliance', g.compliance.note];
      const lines = [g.building.status === 'pass' ? 'The building fits' : 'Fits, with a check: ' + g.building.unknowns[0],
        g.afford.status === 'pass' ? `Base case ${short(b.cost.base)} fits with the reserve` : `Fits only in the low case, ${short(b.cost.low)}`];
      return [g.rank <= 3 ? `Shortlist #${g.rank}` : `Cleared every gate, ranked #${g.rank}`, lines.join('. ')];
    }
    function showTip(tk) {
      if (!tk || !tk.g) { tip.hidden = true; return; }
      const [head, body] = describe(tk.g);
      tip.innerHTML = `<b>${esc(tk.b.label)}</b><span class="tip-k">${esc(head)}</span><span>${esc(body)}</span>`;
      tip.hidden = false;
      const box = canvas.getBoundingClientRect(), tw = tip.offsetWidth, th = tip.offsetHeight;
      let x = tk.sx + 16, y = tk.sy - th / 2;
      if (x + tw > box.width - 4) x = tk.sx - 16 - tw;
      y = Math.max(4, Math.min(box.height - th - 4, y));
      tip.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`;
    }
    function nearest(x, y) {
      let best = null, bd = 16 * 16;
      tokens.forEach((tk) => { const d = (tk.sx - x) ** 2 + (tk.sy - y) ** 2; if (d < bd) { bd = d; best = tk; } });
      return best;
    }
    canvas.addEventListener('pointermove', (e) => {
      const r = canvas.getBoundingClientRect();
      hover = nearest(e.clientX - r.left, e.clientY - r.top);
      canvas.style.cursor = hover ? 'pointer' : '';
      showTip(hover || pinned);
      view.redraw();
    });
    canvas.addEventListener('pointerleave', () => { hover = null; showTip(pinned); view.redraw(); });
    canvas.addEventListener('click', () => { pinned = hover && pinned !== hover ? hover : null; showTip(pinned); view.redraw(); });

    return {
      apply(res, mode) { apply(res, mode); view.redraw(); },
      start() { if (started) return; started = true; apply(state.result, 'drop'); },
      pin(key) {
        pinned = tokens.find((tk) => tk.b.key === key) || null;
        // place the tip once the token's screen position is current
        view.redraw();
        requestAnimationFrame(() => showTip(pinned));
      },
      unpin() { pinned = null; showTip(null); view.redraw(); },
      tokens
    };
  }

  /* ---------- The lists beside and under the funnel ---------- */
  function renderLists(res) {
    $('#resCount').innerHTML = `<b>${res.cleared.length}</b> of 26 cleared every gate<span>${res.stopped.building.length} stopped at building · ${res.stopped.afford.length} at affordability · ${res.stopped.compliance.length} at compliance</span>`;
    // On phones the shortlist sits far below the sliders, so the card carries a short readout.
    const top = res.shortlist[0];
    $('#ctlRead').innerHTML = `<b>${res.cleared.length}</b> of 26 clear<span>${top ? '#1 ' + esc(shortName(top.business)) : 'No shortlist at this budget'}</span>`;
    const sl = $('#shortlist');
    if (!res.shortlist.length) {
      const need = HX.cheapestClear(res.reserve);
      sl.innerHTML = `<li class="sl-empty">No business clears every gate at this budget and reserve. The cheapest option that the building can host needs about ${money(need)} in total, in its low case, with this reserve.</li>`;
      return;
    }
    sl.innerHTML = res.shortlist.map((g) => {
      const b = g.business, on = state.selected === b.key;
      return `<li class="sl glass${on ? ' on' : ''}">
        <p class="sl-top"><i>${g.rank}</i><b>${esc(b.label)}</b></p>
        <p class="sl-tags"><span class="${g.building.status === 'pass' ? 'ok' : 'chk'}">${g.building.status === 'pass' ? 'Building fits' : 'Needs a check'}</span><span class="${g.afford.status === 'pass' ? 'ok' : 'chk'}">${g.afford.status === 'pass' ? 'Base case' : 'Low case only'}</span></p>
        <p class="sl-nums">Cash to open ${short(b.cost.low)} to ${short(b.cost.high)}, base ${short(b.cost.base)}</p>
        <p class="sl-nums">Largest reserve that still passes: ${money(Math.max(0, g.maxReserve))}</p>
        <button type="button" class="sl-go" data-key="${b.key}" aria-pressed="${on}">${on ? 'In the Finance Lab' : 'Model the money'}</button>
      </li>`;
    }).join('');
  }

  function renderGates(res) {
    const col = (gate) => $(`.gate-col[data-gate="${gate}"]`);
    // Building stops share a few reasons; group by reason so the list stays short.
    const groups = new Map();
    res.stopped.building.forEach((g) => { const k = g.building.note; if (!groups.has(k)) groups.set(k, []); groups.get(k).push(g); });
    const chip = (g) => `<button type="button" class="chip" data-key="${g.business.key}">${esc(shortName(g.business))}</button>`;
    $('.gate-list', col('building')).innerHTML = [...groups].map(([reason, gs]) => `<li><span class="why">${esc(reason)}</span><span class="chips">${gs.map(chip).join('')}</span></li>`).join('');
    const one = (gs, empty) => gs.length ? gs.map((g) => `<li><span class="chips">${chip(g)}</span><span class="why">${esc(g.stoppedAt === 'afford' ? g.afford.note : g.compliance.note)}</span></li>`).join('') : `<li class="none">${empty}</li>`;
    $('.gate-list', col('afford')).innerHTML = one(res.stopped.afford, 'Nothing stops here at this budget.');
    $('.gate-list', col('compliance')).innerHTML = one(res.stopped.compliance, 'Nothing stops here at this budget.');
    $('[data-count]', col('building')).textContent = res.stopped.building.length + ' stop';
    $('[data-count]', col('afford')).textContent = res.stopped.afford.length + ' stop';
    $('[data-count]', col('compliance')).textContent = res.stopped.compliance.length + ' stop';
  }

  function boot() {
    const budget = $('#budget'), reserve = $('#reserve');
    const funnel = build();
    let firstRun = true;

    function run(mode) {
      state.budget = +budget.value; state.reserve = +reserve.value;
      $('#budgetOut').textContent = money(state.budget);
      $('#reserveOut').textContent = money(state.reserve);
      [budget, reserve].forEach((el) => el.style.setProperty('--fill', ((el.value - el.min) / (el.max - el.min) * 100).toFixed(2) + '%'));
      const res = state.result = screen(state.budget, state.reserve);
      if (!res.shortlist.some((g) => g.business.key === state.selected)) state.selected = res.shortlist[0] ? res.shortlist[0].business.key : null;
      if (!firstRun || isStatic) funnel.apply(res, mode);
      firstRun = false;
      renderLists(res);
      renderGates(res);
      HX.publish();
    }
    budget.addEventListener('input', () => run('settle'));
    reserve.addEventListener('input', () => run('settle'));
    $('#replay').addEventListener('click', () => { funnel.start(); funnel.apply(state.result, 'drop'); });
    $('#shortlist').addEventListener('click', (e) => {
      const b = e.target.closest('.sl-go');
      if (!b) return;
      HX.select(b.dataset.key);
      renderLists(state.result);
      if (HX.scrollTo) HX.scrollTo('#money');
    });
    $('#gateCols').addEventListener('click', (e) => { const c = e.target.closest('.chip'); if (c) funnel.pin(c.dataset.key); });
    $('#gateCols').addEventListener('focusin', (e) => { const c = e.target.closest('.chip'); if (c) funnel.pin(c.dataset.key); });
    $('#gateCols').addEventListener('focusout', () => funnel.unpin());

    run('settle');
    // The first run plays when the funnel comes into view.
    const stage = $('.funnel-stage');
    if (isStatic || !('IntersectionObserver' in window)) { funnel.start(); return; }
    const io = new IntersectionObserver((es) => {
      if (!es.some((e) => e.isIntersecting)) return;
      io.disconnect();
      funnel.start();
    }, { threshold: .45 });
    io.observe(stage);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
