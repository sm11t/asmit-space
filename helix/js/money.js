/* Helix showcase: the Finance Lab's 12-month cash run and the memorandum.
   Both read the business chosen at the gates, with the same budget and reserve, and
   recompute nothing the gates decided. The chart is drawn on canvas. */
(function () {
  'use strict';

  const HX = window.HX;
  const { runway, verdict, money, short, holo } = HX;
  const $ = (s, el) => (el || document).querySelector(s);
  const $$ = (s, el) => Array.from((el || document).querySelectorAll(s));
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const CASES = ['low', 'base', 'high'];
  const CYAN = holo.CYAN;

  function chart(canvas) {
    const S = holo.surface(canvas), ctx = S.ctx;
    let data = null, shown = null, from = null, t0 = 0, raf = 0;

    function draw(k) {
      S.fit(); S.clear();
      if (!data) return;
      const w = S.w, h = S.h, narrow = w < 560;
      const pad = { l: narrow ? 46 : 62, r: narrow ? 12 : 22, t: 18, b: 30 };
      const cur = {};
      CASES.forEach((c) => { cur[c] = data.cases[c].months.map((v, i) => from ? from[c][i] + (v - from[c][i]) * k : v); });
      shown = cur;
      const all = CASES.flatMap((c) => cur[c]).concat([data.reserve, 0]);
      let hi = Math.max(...all), lo = Math.min(...all);
      const span = hi - lo || 1;
      hi += span * .1; lo -= span * .06;
      const X = (i) => pad.l + (w - pad.l - pad.r) * i / 11;
      const Y = (v) => pad.t + (h - pad.t - pad.b) * (hi - v) / (hi - lo);

      // grid and axes
      ctx.font = `500 ${narrow ? 10 : 11}px Inter, system-ui, sans-serif`;
      ctx.fillStyle = 'rgba(236,237,239,.5)';
      ctx.textAlign = 'right'; ctx.textBaseline = 'middle';
      const stepV = niceStep((hi - lo) / 4);
      for (let v = Math.ceil(lo / stepV) * stepV; v <= hi; v += stepV) {
        ctx.strokeStyle = 'rgba(146,217,240,.08)'; ctx.lineWidth = 1;
        ctx.beginPath(); ctx.moveTo(pad.l, Math.round(Y(v)) + .5); ctx.lineTo(w - pad.r, Math.round(Y(v)) + .5); ctx.stroke();
        ctx.fillText(short(v), pad.l - 8, Y(v));
      }
      ctx.textAlign = 'center'; ctx.textBaseline = 'top';
      for (let i = 0; i < 12; i++) if (!narrow || i % 2 === 0 || i === 11) ctx.fillText(String(i + 1), X(i), h - pad.b + 10);
      if (lo < 0) {
        ctx.strokeStyle = 'rgba(236,237,239,.35)';
        ctx.beginPath(); ctx.moveTo(pad.l, Math.round(Y(0)) + .5); ctx.lineTo(w - pad.r, Math.round(Y(0)) + .5); ctx.stroke();
      }
      // the reserve
      ctx.setLineDash([5, 5]);
      ctx.strokeStyle = 'rgba(236,237,239,.55)';
      ctx.beginPath(); ctx.moveTo(pad.l, Y(data.reserve)); ctx.lineTo(w - pad.r, Y(data.reserve)); ctx.stroke();
      ctx.setLineDash([]);
      ctx.textAlign = 'left'; ctx.textBaseline = 'bottom';
      ctx.fillStyle = 'rgba(236,237,239,.72)';
      ctx.fillText(`Reserve ${short(data.reserve)}`, pad.l + 6, Y(data.reserve) - 4);

      // the area under the chosen case, then the three lines
      const sel = cur[data.kase];
      const grad = ctx.createLinearGradient(0, pad.t, 0, h - pad.b);
      grad.addColorStop(0, `rgba(${CYAN},.16)`); grad.addColorStop(1, `rgba(${CYAN},0)`);
      ctx.fillStyle = grad;
      ctx.beginPath(); ctx.moveTo(X(0), Y(Math.max(lo, 0)));
      sel.forEach((v, i) => ctx.lineTo(X(i), Y(v)));
      ctx.lineTo(X(11), Y(Math.max(lo, 0))); ctx.closePath(); ctx.fill();
      const pen = holo.ink();
      CASES.forEach((c) => {
        const on = c === data.kase, v = cur[c];
        for (let i = 1; i < 12; i++) pen.line(X(i - 1), Y(v[i - 1]), X(i), Y(v[i]), on ? .98 : .26);
        pen.flush(ctx, CYAN, on ? 2 : 1.2, on ? 6 : 0);
      });
      sel.forEach((v, i) => holo.dot(ctx, X(i), Y(v), i === 11 ? 3.6 : 2.2, .95));
      // case names at the line ends
      ctx.globalCompositeOperation = 'source-over';
      ctx.textAlign = 'right'; ctx.textBaseline = 'bottom';
      const ends = CASES.map((c) => ({ c, y: Y(cur[c][11]) })).sort((a, b) => a.y - b.y);
      for (let i = 1; i < ends.length; i++) if (ends[i].y - ends[i - 1].y < 14) ends[i].y = ends[i - 1].y + 14;
      ends.forEach(({ c, y }) => {
        ctx.fillStyle = c === data.kase ? `rgba(${CYAN},1)` : 'rgba(236,237,239,.45)';
        ctx.font = `${c === data.kase ? 600 : 500} 11px Inter, system-ui, sans-serif`;
        ctx.fillText(c[0].toUpperCase() + c.slice(1), w - pad.r, y - 6);
      });
      // the first month below the reserve, if there is one
      const run = data.cases[data.kase];
      const m = run.belowZero || run.belowReserve;
      if (m && k === 1) {
        const x = X(m - 1), y = Y(sel[m - 1]);
        ctx.strokeStyle = 'rgba(236,237,239,.9)'; ctx.lineWidth = 1.2;
        ctx.beginPath(); ctx.arc(x, y, 7, 0, Math.PI * 2); ctx.stroke();
        ctx.fillStyle = 'rgba(236,237,239,.9)';
        ctx.textAlign = x > w * .6 ? 'right' : 'left'; ctx.textBaseline = 'top';
        ctx.font = '600 11px Inter, system-ui, sans-serif';
        ctx.fillText(`Month ${m}: ${run.belowZero ? 'below zero' : 'below the reserve'}`, x + (x > w * .6 ? -12 : 12), y + 8);
      }
    }

    function animate(now) {
      const k = holo.isStatic || !from ? 1 : holo.ease((now - t0) / 650);
      draw(k);
      if (k < 1) raf = requestAnimationFrame(animate); else from = null;
    }
    addEventListener('resize', () => draw(1));
    return {
      set(d) {
        from = shown && !holo.isStatic ? shown : null;
        data = d; t0 = performance.now();
        cancelAnimationFrame(raf);
        raf = requestAnimationFrame(animate);
      }
    };
  }

  function niceStep(x) {
    const p = Math.pow(10, Math.floor(Math.log10(x))), f = x / p;
    return (f < 1.5 ? 1 : f < 3.5 ? 2.5 : f < 7.5 ? 5 : 10) * p;
  }

  function kpis(run, reserve, kase) {
    return [
      [`Cash to open · ${kase} case`, short(run.open)],
      ['Reserve held', short(reserve)],
      run.gap > 0 ? ['Funding gap', short(run.gap)] : ['Headroom', short(run.headroom)],
      ['Cash at month 12 · no revenue', short(run.months[11])]
    ].map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('');
  }

  function boot() {
    const C = chart($('#cashChart'));
    const seg = $$('.s-money .seg [data-case]');
    const lab = $('.lab');

    function render(st) {
      const res = st.result, g = res && res.shortlist.find((x) => x.business.key === st.selected);
      lab.classList.toggle('empty', !g);
      if (!g) {
        $('#labBiz').textContent = 'No business cleared the gates';
        $('#labKpis').innerHTML = '<p class="lab-empty">Raise the budget or lower the reserve at the gates above, and the top option is modelled here.</p>';
        C.set(null);
        $('#monthTable').innerHTML = '';
        $('#memoTitle').textContent = 'Memorandum pending';
        $('#memoMeta').innerHTML = meta(st, null);
        $('#verdict').className = 'verdict pending';
        $('#verdictH').textContent = 'Choose a business to complete the memorandum';
        $('#verdictR').innerHTML = '';
        $('#memoKpis').innerHTML = '';
        return;
      }
      const cases = runway(g.business, st.budget, st.reserve), run = cases[st.kase];
      $('#labBiz').textContent = g.business.label;
      $('#labKpis').innerHTML = `<dl>${kpis(run, st.reserve, st.kase)}</dl>`;
      C.set({ cases, reserve: st.reserve, kase: st.kase });
      $('#monthTable').innerHTML = '<caption class="sr">Cash at the end of each month, sample figures</caption><thead><tr><th scope="col">Month</th>' + CASES.map((c) => `<th scope="col"${c === st.kase ? ' class="on"' : ''}>${c[0].toUpperCase() + c.slice(1)}</th>`).join('') + '</tr></thead><tbody>' +
        cases.base.months.map((_, i) => `<tr><th scope="row">${i + 1}</th>${CASES.map((c) => `<td class="${cases[c].months[i] < st.reserve ? 'under' : ''}${c === st.kase ? ' on' : ''}">${money(cases[c].months[i])}</td>`).join('')}</tr>`).join('') + '</tbody>';
      // the memorandum
      const v = verdict(g, res, cases, st.kase);
      $('#memoTitle').textContent = `${g.business.label} at ${HX.SPACE.address}`;
      $('#memoMeta').innerHTML = meta(st, g);
      $('#verdict').className = 'verdict ' + v.code;
      $('#verdictH').textContent = v.headline;
      $('#verdictR').innerHTML = v.reasons.map((r) => `<li>${esc(r)}</li>`).join('');
      $('#memoKpis').innerHTML = `<dl>${kpis(run, st.reserve, st.kase)}</dl>`;
    }

    function meta(st, g) {
      return [['Budget', money(st.budget)], ['Funding', 'cash'], ['Cost case', st.kase], ['Screened', '26 businesses'], ['Ranked', g ? `#${g.rank} of ${st.result.cleared.length} cleared` : 'none cleared']]
        .map(([k, v]) => `<div><dt>${k}</dt><dd>${esc(v)}</dd></div>`).join('');
    }

    function setCase(c, focus) {
      HX.state.kase = c;
      seg.forEach((b) => { const on = b.dataset.case === c; b.setAttribute('aria-checked', on); b.tabIndex = on ? 0 : -1; if (on && focus) b.focus(); });
      render(HX.state);
    }
    seg.forEach((b) => {
      b.addEventListener('click', () => setCase(b.dataset.case));
      b.addEventListener('keydown', (e) => {
        const i = CASES.indexOf(b.dataset.case), d = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 0;
        if (!d) return;
        e.preventDefault();
        setCase(CASES[(i + d + 3) % 3], true);
      });
    });
    seg.forEach((b) => { b.tabIndex = b.dataset.case === HX.state.kase ? 0 : -1; });
    HX.subscribe(render);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
