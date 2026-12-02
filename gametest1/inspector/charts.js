/**
 * The inspector's two charts, drawn as inline SVG. No library.
 *
 *   bandChart         share of books and share of RTP per win band (horizontal bars)
 *   convergenceChart  running RTP of a Monte Carlo sample against the exact value
 *
 * Colours come from CSS custom properties (inspector.css), so light and dark
 * are handled there. All text is set with textContent.
 */
const NS = 'http://www.w3.org/2000/svg';

function s(tag, attrs, ...kids) {
  const el = document.createElementNS(NS, tag);
  if (attrs) for (const [k, v] of Object.entries(attrs)) if (v != null && v !== false) el.setAttribute(k, v);
  for (const kid of kids) if (kid != null) el.append(kid);
  return el;
}

function text(x, y, str, attrs) {
  const el = s('text', { x, y, ...attrs });
  el.textContent = str;
  return el;
}

/** One tooltip per chart, positioned inside the chart's wrapper. */
function tooltip(root) {
  const tip = document.createElement('div');
  tip.className = 'viz-tip';
  tip.hidden = true;
  root.append(tip);
  return {
    show(x, y, lines) {
      tip.replaceChildren();
      lines.forEach(([value, label]) => {
        const row = document.createElement('div');
        row.className = label ? 'viz-tip-row' : 'viz-tip-head';
        const v = document.createElement('strong');
        v.textContent = value;
        row.append(v);
        if (label) {
          const l = document.createElement('span');
          l.textContent = label;
          row.append(l);
        }
        tip.append(row);
      });
      tip.hidden = false;
      const w = tip.offsetWidth;
      const hgt = tip.offsetHeight;
      const maxX = root.clientWidth - w - 4;
      let left = x + 14;
      if (left > maxX) left = x - w - 14;
      tip.style.left = `${Math.max(4, Math.min(maxX, left))}px`;
      tip.style.top = `${Math.max(4, y - hgt - 10)}px`;
    },
    hide() { tip.hidden = true; },
  };
}

function niceStep(raw) {
  const mag = 10 ** Math.floor(Math.log10(raw));
  const norm = raw / mag;
  return (norm <= 1 ? 1 : norm <= 2 ? 2 : norm <= 2.5 ? 2.5 : norm <= 5 ? 5 : 10) * mag;
}

function linearTicks(max, target) {
  if (!(max > 0)) return { top: 1, ticks: [0, 1], step: 1 };
  const step = niceStep(max / target);
  const top = Math.ceil(max / step - 1e-9) * step;
  const ticks = [];
  for (let v = 0; v <= top + step / 2; v += step) ticks.push(v);
  return { top, ticks, step };
}

function pctLabel(v, step) {
  const pct = v * 100;
  const dp = step * 100 >= 1 ? 0 : Math.min(4, Math.ceil(-Math.log10(step * 100)));
  return `${pct.toFixed(dp)}%`;
}

function compact(n) {
  if (n >= 1e6) return `${+(n / 1e6).toFixed(1)}M`;
  if (n >= 1e3) return `${+(n / 1e3).toFixed(1)}K`;
  return String(n);
}

/* ------------------------------------------------------------------ *
 * Win bands
 * ------------------------------------------------------------------ */

/**
 * rows: [{ label, probability, share, probabilityText, shareText, tip: [[value, label], ...] }]
 * scale: 'linear' | 'log' for the probability panel. The RTP panel is always linear.
 */
export function bandChart(root, { rows, scale, titles }) {
  root.replaceChildren();
  root.classList.add('viz');
  const W = Math.max(280, Math.floor(root.clientWidth));
  const wide = W >= 640;
  const labelW = 124;
  const valueW = 70;
  const gap = 24;
  const pitch = 24;
  const barH = 12;
  const titleH = 28;
  const axisH = 26;
  const blockH = titleH + rows.length * pitch + axisH;
  const H = wide ? blockH : blockH * 2 + 14;

  const svg = s('svg', { width: W, height: H, viewBox: `0 0 ${W} ${H}`, role: 'group', 'aria-label': `${titles[0]} and ${titles[1]} by win band. The same numbers are in the table above.` });
  const tip = tooltip(root);

  const panels = [
    { title: titles[0], get: (r) => r.probability, label: (r) => r.probabilityText, scale },
    { title: titles[1], get: (r) => r.share, label: (r) => r.shareText, scale: 'linear' },
  ];

  function drawPanel(panel, x0, y0, plotW) {
    const g = s('g');
    const values = rows.map(panel.get);
    const top = y0 + titleH;
    const bottom = top + rows.length * pitch;
    g.append(text(x0, y0 + 14, panel.title, { class: 'viz-title' }));

    let xOf;
    if (panel.scale === 'log') {
      const positive = values.filter((v) => v > 0);
      const lo = positive.length ? Math.floor(Math.log10(Math.min(...positive)) + 1e-9) : -1;
      const decades = Math.max(1, -lo);
      xOf = (v) => (v > 0 ? x0 + (plotW * (Math.log10(v) - lo)) / decades : null);
      const every = plotW / decades < 44 ? 2 : 1;
      for (let d = 0; d >= lo; d--) {
        const x = xOf(10 ** d);
        g.append(s('line', { x1: x, x2: x, y1: top, y2: bottom, class: 'viz-grid' }));
        if ((-d) % every === 0) g.append(text(x, bottom + 16, d === 0 ? '1' : `1/${compact(10 ** -d)}`, { class: 'viz-tick', 'text-anchor': d === 0 ? 'end' : 'middle' }));
      }
      rows.forEach((r, i) => {
        const cy = top + i * pitch + pitch / 2;
        const x = xOf(values[i]);
        if (x == null) {
          g.append(text(x0 + 2, cy + 4, 'none', { class: 'viz-value viz-muted' }));
          return;
        }
        g.append(s('line', { x1: x0, x2: x, y1: cy, y2: cy, class: 'viz-stem' }));
        g.append(s('circle', { cx: x, cy, r: 4.5, class: 'viz-dot' }));
        g.append(text(x + 10, cy + 4, panel.label(r), { class: 'viz-value' }));
      });
    } else {
      const { top: max, ticks, step } = linearTicks(Math.max(...values), plotW < 200 ? 2 : 4);
      xOf = (v) => x0 + (plotW * v) / max;
      for (const t of ticks) {
        const x = xOf(t);
        g.append(s('line', { x1: x, x2: x, y1: top, y2: bottom, class: t === 0 ? 'viz-axis' : 'viz-grid' }));
        g.append(text(x, bottom + 16, pctLabel(t, step), { class: 'viz-tick', 'text-anchor': 'middle' }));
      }
      rows.forEach((r, i) => {
        const y = top + i * pitch + (pitch - barH) / 2;
        const w = xOf(values[i]) - x0;
        if (w > 0) {
          // Square at the baseline, 4px rounded at the data end.
          const rr = Math.min(4, w);
          g.append(s('path', { class: 'viz-bar', d: `M${x0},${y}h${w - rr}a${rr},${rr} 0 0 1 ${rr},${rr}v${barH - 2 * rr}a${rr},${rr} 0 0 1 ${-rr},${rr}h${-(w - rr)}z` }));
        }
        g.append(text(x0 + Math.max(w, 0) + 6, y + barH - 1.5, panel.label(r), { class: 'viz-value' }));
      });
    }
    return g;
  }

  function drawBlock(blockPanels, y0, blockW) {
    const n = blockPanels.length;
    const panelW = (blockW - labelW - gap * (n - 1)) / n;
    const top = y0 + titleH;
    const hi = s('rect', { x: 0, y: top, width: blockW, height: pitch, class: 'viz-rowhi', visibility: 'hidden' });
    svg.append(hi);
    rows.forEach((r, i) => {
      svg.append(text(labelW - 12, top + i * pitch + pitch / 2 + 4, r.label, { class: 'viz-label', 'text-anchor': 'end' }));
    });
    blockPanels.forEach((panel, k) => {
      svg.append(drawPanel(panel, labelW + k * (panelW + gap), y0, panelW - valueW));
    });
    rows.forEach((r, i) => {
      const y = top + i * pitch;
      const hit = s('rect', { x: 0, y, width: blockW, height: pitch, class: 'viz-hit', tabindex: 0, role: 'img', 'aria-label': r.tip.map(([v, l]) => (l ? `${l} ${v}` : v)).join(', ') });
      const on = (px) => {
        hi.setAttribute('y', y);
        hi.setAttribute('visibility', 'visible');
        tip.show(px, y, r.tip);
      };
      const off = () => { hi.setAttribute('visibility', 'hidden'); tip.hide(); };
      hit.addEventListener('pointermove', (e) => on(e.clientX - root.getBoundingClientRect().left));
      hit.addEventListener('pointerleave', off);
      hit.addEventListener('focus', () => on(labelW));
      hit.addEventListener('blur', off);
      svg.append(hit);
    });
  }

  if (wide) drawBlock(panels, 0, W);
  else {
    drawBlock([panels[0]], 0, W);
    drawBlock([panels[1]], blockH + 14, W);
  }
  root.prepend(svg);
}

/* ------------------------------------------------------------------ *
 * Monte Carlo convergence
 * ------------------------------------------------------------------ */

/**
 * points: [[n, rtp]] ascending in n (rtp as a fraction of cost).
 * The x axis is log(n) from xmin to N. The envelope is exact ± 3·sigma/√n.
 */
export function convergenceChart(root, { points, N, xmin, exact, sigma, fmtPct, fmtInt }) {
  root.replaceChildren();
  root.classList.add('viz');
  const W = Math.max(280, Math.floor(root.clientWidth));
  const H = W < 520 ? 250 : 320;
  const m = { l: 52, r: 16, t: 10, b: 40 };
  const pw = W - m.l - m.r;
  const ph = H - m.t - m.b;

  const lx0 = Math.log10(xmin);
  const lx1 = Math.log10(N);
  const X = (n) => m.l + (pw * (Math.log10(n) - lx0)) / (lx1 - lx0);
  const reach = (3 * sigma) / Math.sqrt(xmin);
  const yLo = Math.max(0, exact - reach);
  const yHi = exact + reach;
  const Y = (v) => m.t + ph * (1 - (v - yLo) / (yHi - yLo));
  const band = (n) => (3 * sigma) / Math.sqrt(n);

  const clipId = `clip-${Math.random().toString(36).slice(2)}`;
  const svg = s('svg', {
    width: W, height: H, viewBox: `0 0 ${W} ${H}`, tabindex: 0, role: 'img',
    'aria-label': 'Running RTP of the sample against the exact RTP, with the exact value plus and minus three standard errors. Use the arrow keys to read values.',
  });
  svg.append(s('defs', null, s('clipPath', { id: clipId }, s('rect', { x: m.l, y: m.t, width: pw, height: ph }))));

  // y grid and ticks
  const yStep = niceStep((yHi - yLo) / 5);
  for (let v = Math.ceil(yLo / yStep - 1e-9) * yStep; v <= yHi + 1e-12; v += yStep) {
    const y = Y(v);
    svg.append(s('line', { x1: m.l, x2: m.l + pw, y1: y, y2: y, class: 'viz-grid' }));
    svg.append(text(m.l - 8, y + 4, pctLabel(v, yStep), { class: 'viz-tick', 'text-anchor': 'end' }));
  }
  // x ticks at 1, 2, 5 per decade
  for (let d = Math.floor(lx0); d <= Math.ceil(lx1); d++) {
    for (const k of [1, 2, 5]) {
      const n = k * 10 ** d;
      if (n < xmin * 0.999 || n > N * 1.001) continue;
      const x = X(n);
      svg.append(s('line', { x1: x, x2: x, y1: m.t + ph, y2: m.t + ph + 4, class: 'viz-axis' }));
      if (pw >= 420 || k !== 2) svg.append(text(x, m.t + ph + 18, compact(n), { class: 'viz-tick', 'text-anchor': 'middle' }));
    }
  }
  svg.append(s('line', { x1: m.l, x2: m.l + pw, y1: m.t + ph, y2: m.t + ph, class: 'viz-axis' }));
  svg.append(text(m.l + pw / 2, H - 4, 'rounds drawn (log scale)', { class: 'viz-tick', 'text-anchor': 'middle' }));

  // envelope
  const steps = 72;
  const upper = [];
  const lower = [];
  for (let i = 0; i <= steps; i++) {
    const n = 10 ** (lx0 + ((lx1 - lx0) * i) / steps);
    upper.push(`${X(n).toFixed(1)},${Y(exact + band(n)).toFixed(1)}`);
    lower.push(`${X(n).toFixed(1)},${Y(Math.max(yLo, exact - band(n))).toFixed(1)}`);
  }
  const plot = s('g', { 'clip-path': `url(#${clipId})` });
  plot.append(s('polygon', { points: [...upper, ...lower.reverse()].join(' '), class: 'viz-envelope' }));
  plot.append(s('line', { x1: m.l, x2: m.l + pw, y1: Y(exact), y2: Y(exact), class: 'viz-exact' }));

  if (points.length) {
    const d = points.map(([n, v], i) => `${i ? 'L' : 'M'}${X(n).toFixed(1)},${Y(v).toFixed(1)}`).join('');
    plot.append(s('path', { d, class: 'viz-line' }));
    const [ln, lv] = points[points.length - 1];
    plot.append(s('circle', { cx: X(ln), cy: Y(lv), r: 4.5, class: 'viz-enddot' }));
  }
  svg.append(plot);

  // crosshair and tooltip
  const cross = s('line', { y1: m.t, y2: m.t + ph, class: 'viz-cross', visibility: 'hidden' });
  const crossDot = s('circle', { r: 4.5, class: 'viz-enddot', visibility: 'hidden' });
  svg.append(cross, crossDot);
  const tip = tooltip(root);
  let cursor = points.length - 1;
  const showAt = (i) => {
    if (!points.length) return;
    cursor = Math.max(0, Math.min(points.length - 1, i));
    const [n, v] = points[cursor];
    const x = X(n);
    const y = Math.max(m.t, Math.min(m.t + ph, Y(v)));
    cross.setAttribute('x1', x);
    cross.setAttribute('x2', x);
    cross.setAttribute('visibility', 'visible');
    crossDot.setAttribute('cx', x);
    crossDot.setAttribute('cy', y);
    crossDot.setAttribute('visibility', 'visible');
    tip.show(x, Math.max(60, y), [
      [fmtPct(v), 'running RTP'],
      [fmtInt(n), 'rounds drawn'],
      [`${fmtPct(Math.max(0, exact - band(n)))} to ${fmtPct(exact + band(n))}`, 'exact ± 3σ/√n'],
      [fmtPct(exact), 'exact RTP'],
    ]);
  };
  const hide = () => {
    cross.setAttribute('visibility', 'hidden');
    crossDot.setAttribute('visibility', 'hidden');
    tip.hide();
  };
  const nearest = (px) => {
    const target = lx0 + ((px - m.l) / pw) * (lx1 - lx0);
    let best = 0;
    let bestD = Infinity;
    for (let i = 0; i < points.length; i++) {
      const dd = Math.abs(Math.log10(points[i][0]) - target);
      if (dd < bestD) { bestD = dd; best = i; }
    }
    return best;
  };
  svg.addEventListener('pointermove', (e) => showAt(nearest(e.clientX - svg.getBoundingClientRect().left)));
  svg.addEventListener('pointerleave', hide);
  svg.addEventListener('focus', () => showAt(points.length - 1));
  svg.addEventListener('blur', hide);
  svg.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowLeft') { showAt(cursor - 1); e.preventDefault(); }
    if (e.key === 'ArrowRight') { showAt(cursor + 1); e.preventDefault(); }
  });

  root.prepend(svg);
}
