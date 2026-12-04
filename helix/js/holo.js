/* Helix showcase: the hologram engine.
   Everything is thin cyan line work on canvas, projected from a small 3D model by hand:
   no library. Lines are drawn twice with additive blending, a soft wide pass and a fine
   core, which reads as emitted light. One render loop serves every hologram on the page
   and only runs while one of them is on screen and the tab is visible. */
(function () {
  'use strict';

  const HX = window.HX = window.HX || {};
  const root = document.documentElement;
  const isStatic = root.classList.contains('static');
  const CYAN = '146,217,240';

  /* ---------- Canvas with a capped pixel ratio ---------- */
  function surface(canvas) {
    const ctx = canvas.getContext('2d');
    const s = { canvas, ctx, w: 0, h: 0, dpr: 1 };
    s.fit = () => {
      const r = canvas.getBoundingClientRect();
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const w = Math.max(1, Math.round(r.width)), h = Math.max(1, Math.round(r.height));
      if (w === s.w && h === s.h && dpr === s.dpr) return false;
      s.w = w; s.h = h; s.dpr = dpr;
      canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
      return true;
    };
    s.clear = () => {
      ctx.setTransform(s.dpr, 0, 0, s.dpr, 0, 0);
      ctx.globalCompositeOperation = 'source-over';
      ctx.clearRect(0, 0, s.w, s.h);
    };
    s.fit();
    return s;
  }

  /* ---------- Projection: turn about the vertical axis, tilt down, perspective ---------- */
  function camera(o) {
    const cyw = Math.cos(o.yaw), syw = Math.sin(o.yaw), cp = Math.cos(o.pitch), sp = Math.sin(o.pitch);
    const fn = (x, y, z) => {
      const x1 = x * cyw + z * syw, z1 = -x * syw + z * cyw;
      const y2 = y * cp + z1 * sp, z2 = -y * sp + z1 * cp;
      const k = o.scale * o.dist / (o.dist + z2);
      return [o.cx + x1 * k, o.cy - y2 * k, z2, k];
    };
    fn.o = o;
    return fn;
  }

  /* ---------- Additive line batches, bucketed by brightness ---------- */
  const BUCKETS = 8;
  function ink() {
    const b = Array.from({ length: BUCKETS }, () => []);
    return {
      line(x1, y1, x2, y2, a) {
        if (a <= .01) return;
        const i = Math.min(BUCKETS - 1, Math.floor(a * BUCKETS));
        b[i].push(x1, y1, x2, y2);
      },
      flush(ctx, rgb = CYAN, core = 1, glow = 3.4, gain = 1) {
        ctx.globalCompositeOperation = 'lighter';
        ctx.lineCap = 'round';
        for (let i = 0; i < BUCKETS; i++) {
          const s = b[i];
          if (!s.length) continue;
          const a = ((i + .5) / BUCKETS) * gain;
          ctx.beginPath();
          for (let k = 0; k < s.length; k += 4) { ctx.moveTo(s[k], s[k + 1]); ctx.lineTo(s[k + 2], s[k + 3]); }
          if (glow) { ctx.lineWidth = glow; ctx.strokeStyle = `rgba(${rgb},${Math.min(1, a * .14)})`; ctx.stroke(); }
          ctx.lineWidth = core; ctx.strokeStyle = `rgba(${rgb},${Math.min(1, a)})`; ctx.stroke();
          s.length = 0;
        }
      }
    };
  }

  // A 3D segment list is a flat array: x1 y1 z1 x2 y2 z2, repeated.
  function draw3d(P, pen, segs, dy, alpha, fade) {
    for (let k = 0; k < segs.length; k += 6) {
      const a = P(segs[k], segs[k + 1] + dy, segs[k + 2]), b = P(segs[k + 3], segs[k + 4] + dy, segs[k + 5]);
      const depth = fade ? 1 - Math.min(.62, Math.max(0, (a[2] + b[2]) / 2 + fade) / (fade * 2) * .62) : 1;
      pen.line(a[0], a[1], b[0], b[1], alpha * depth);
    }
  }

  /* ---------- Geometry helpers ---------- */
  function geo() {
    const s = [];
    const api = {
      s,
      seg(x1, y1, z1, x2, y2, z2) { s.push(x1, y1, z1, x2, y2, z2); return api; },
      // a rectangle lying flat at height y
      flat(x1, z1, x2, z2, y = 0) { return api.seg(x1, y, z1, x2, y, z1).seg(x2, y, z1, x2, y, z2).seg(x2, y, z2, x1, y, z2).seg(x1, y, z2, x1, y, z1); },
      // a rectangle standing on the plane z, between x1..x2 and y1..y2
      face(x1, y1, x2, y2, z) { return api.seg(x1, y1, z, x2, y1, z).seg(x2, y1, z, x2, y2, z).seg(x2, y2, z, x1, y2, z).seg(x1, y2, z, x1, y1, z); },
      box(x, y, z, w, h, d) {
        api.flat(x, z, x + w, z + d, y).flat(x, z, x + w, z + d, y + h);
        [[x, z], [x + w, z], [x + w, z + d], [x, z + d]].forEach(([a, c]) => api.seg(a, y, c, a, y + h, c));
        return api;
      },
      dashed(x1, z1, x2, z2, y = 0, dash = 1.2, gap = .9) {
        const len = Math.hypot(x2 - x1, z2 - z1), ux = (x2 - x1) / len, uz = (z2 - z1) / len;
        for (let t = 0; t < len; t += dash + gap) {
          const e = Math.min(len, t + dash);
          api.seg(x1 + ux * t, y, z1 + uz * t, x1 + ux * e, y, z1 + uz * e);
        }
        return api;
      },
      circle(cx, cz, r, y = 0, n = 18, from = 0, to = Math.PI * 2) {
        for (let i = 0; i < n; i++) {
          const a = from + (to - from) * i / n, b = from + (to - from) * (i + 1) / n;
          api.seg(cx + r * Math.cos(a), y, cz + r * Math.sin(a), cx + r * Math.cos(b), y, cz + r * Math.sin(b));
        }
        return api;
      }
    };
    return api;
  }

  // The made-up building: a one-storey flex building with two roll-up doors and a storefront.
  const W = 18, D = 11, H = 11;
  function buildingModel() {
    const g = geo();
    g.box(-W, 0, -D, W * 2, H, D * 2);
    g.flat(-W, -D, W, D, H - .9);                                   // parapet line
    for (let x = -13.5; x <= 13.6; x += 4.5) g.seg(x, 0, D, x, H - .9, D); // tilt-up panel joints, back
    for (let z = -6.6; z <= 6.7; z += 4.4) { g.seg(-W, 0, z, -W, H - .9, z); g.seg(W, 0, z, W, H - .9, z); }
    // front: two roll-up doors with slats
    [[-15.5, -9.5], [-7.5, -1.5]].forEach(([a, b]) => {
      g.seg(a, 0, -D, a, 7.6, -D).seg(a, 7.6, -D, b, 7.6, -D).seg(b, 7.6, -D, b, 0, -D);
      for (let y = 1.9; y < 7.6; y += 1.9) g.seg(a + .3, y, -D, b - .3, y, -D);
    });
    // storefront: door, glazing with mullions, canopy
    g.face(2.6, 0, 4.8, 7, -D);
    g.face(6, 1.4, 16.4, 7.4, -D);
    [9.5, 12.9].forEach((x) => g.seg(x, 1.4, -D, x, 7.4, -D));
    g.seg(6, 6, -D, 16.4, 6, -D);
    g.seg(1.6, 8.3, -D - 2.2, 17.2, 8.3, -D - 2.2).seg(1.6, 8.3, -D, 1.6, 8.3, -D - 2.2).seg(17.2, 8.3, -D, 17.2, 8.3, -D - 2.2);
    // roof: units and skylights
    g.box(-12, H, -4, 3.2, 1.6, 2.2).box(2, H, 3.4, 3.2, 1.6, 2.2).box(10, H, -5, 2.4, 1.3, 2.4);
    g.flat(-5, 2, -3, 5.4, H).flat(-5, -6.4, -3, -3, H).flat(5, -1.6, 7, 1.8, H);
    // concrete apron in front of the doors
    g.seg(-17, 0, -D, -17, 0, -D - 6).seg(-17, 0, -D - 6, 0, 0, -D - 6).seg(0, 0, -D - 6, 0, 0, -D);
    return g.s;
  }

  // Interior, as a floor plan read from the scan: offices at the front, a restroom block, an open shop floor.
  function floorModel() {
    const g = geo();
    g.flat(-W, -D, W, D);
    g.seg(2, 0, -3, 8, 0, -3).seg(9.8, 0, -3, W, 0, -3);           // office wall, door gap
    g.seg(2, 0, -D, 2, 0, -7.2).seg(2, 0, -5.4, 2, 0, -3);
    g.seg(10, 0, -D, 10, 0, -3);
    g.circle(8, -3, 1.8, 0, 6, Math.PI, Math.PI * 1.5);              // door swings
    g.circle(2, -5.4, 1.8, 0, 6, -Math.PI / 2, 0);
    g.seg(13, 0, 4, 13, 0, D).seg(13, 0, 4, 15.4, 0, 4).seg(17, 0, 4, W, 0, 4);
    g.seg(15.5, 0, 4, 15.5, 0, D);
    [[-9, -4], [-9, 4], [-1, 4], [-1, -4]].forEach(([x, z]) => g.flat(x - .45, z - .45, x + .45, z + .45));
    // scan positions and the path between them
    const pts = [[-14, -7], [-13, 5], [-5, 0], [5, 7], [6, -7], [15, -7]];
    pts.forEach(([x, z]) => g.circle(x, z, .55, 0, 10));
    for (let i = 1; i < pts.length; i++) g.dashed(pts[i - 1][0], pts[i - 1][1], pts[i][0], pts[i][1], 0, .7, .7);
    // dimension line along the front
    g.seg(-W, 0, -D - 2.4, W, 0, -D - 2.4).seg(-W, 0, -D - 1.8, -W, 0, -D - 3).seg(W, 0, -D - 1.8, W, 0, -D - 3).seg(0, 0, -D - 2, 0, 0, -D - 2.8);
    return g.s;
  }

  // Aerial: the roof outline from above, the parcel, parking, the street, trees.
  function aerialModel() {
    const g = geo();
    g.flat(-W, -D, W, D);
    g.flat(-12, -4, -8.8, -1.8).flat(2, 3.4, 5.2, 5.6).flat(10, -5, 12.4, -2.6);
    g.dashed(-26, -18, 26, -18).dashed(26, -18, 26, 16).dashed(26, 16, -26, 16).dashed(-26, 16, -26, -18);
    g.seg(-29, 0, -20.5, 29, 0, -20.5);
    g.dashed(-29, -24, 29, -24, 0, 2.4, 1.6);
    g.seg(20, 0, -9, 20, 0, 13);
    for (let z = -9; z <= 13.1; z += 2.75) g.seg(20, 0, z, 25.4, 0, z);
    g.seg(-17, 0, -D, -17, 0, -18).seg(0, 0, -D, 0, 0, -18);
    [-12, -4, 4, 12].forEach((z) => g.circle(-22.5, z, 1.5, 0, 12));
    g.seg(-23, 0, 12.4, -23, 0, 14.8).seg(-23.7, 0, 13.6, -23, 0, 14.8).seg(-22.3, 0, 13.6, -23, 0, 14.8);
    return g.s;
  }

  // Records: a data sheet, drawn as rows of keys and values.
  function recordsModel() {
    const g = geo();
    g.flat(-16, -11, 16, 11);
    g.seg(-16, 0, -7, 16, 0, -7);
    g.seg(-14, 0, -9, -4, 0, -9).seg(6, 0, -9, 14, 0, -9);
    g.seg(-4.6, 0, -7, -4.6, 0, 11);
    const keys = [7, 5, 8, 6, 9, 4.5, 7, 6], vals = [12, 8, 15, 6, 10, 13, 9, 11];
    for (let i = 0; i < 8; i++) {
      const z = -5.2 + i * 2.1;
      g.seg(-14, 0, z, -14 + keys[i], 0, z);
      g.seg(-3, 0, z, -3 + vals[i], 0, z);
      if (i) g.seg(-16, 0, z - 1.05, 16, 0, z - 1.05);
    }
    return g.s;
  }

  // A flat grid that fades out from the middle.
  function gridModel(R = 44, step = 4) {
    const segs = [], alphas = [];
    for (let i = -R; i <= R; i += step) {
      for (let j = -R; j < R; j += step) {
        const r1 = Math.hypot(i, j + step / 2) / R, r2 = Math.hypot(j + step / 2, i) / R;
        if (r1 < 1) { segs.push(i, 0, j, i, 0, j + step); alphas.push(Math.pow(1 - r1, 1.6)); }
        if (r2 < 1) { segs.push(j, 0, i, j + step, 0, i); alphas.push(Math.pow(1 - r2, 1.6)); }
      }
    }
    return { segs, alphas };
  }

  function drawGrid(P, pen, grid, y, alpha) {
    const s = grid.segs;
    for (let k = 0, n = 0; k < s.length; k += 6, n++) {
      const a = P(s[k], y, s[k + 2]), b = P(s[k + 3], y, s[k + 5]);
      pen.line(a[0], a[1], b[0], b[1], grid.alphas[n] * alpha);
    }
  }

  /* ---------- One render loop for every hologram ---------- */
  const views = [];
  let running = false;
  const io = 'IntersectionObserver' in window ? new IntersectionObserver((es) => {
    es.forEach((e) => { const v = views.find((x) => x.el === e.target); if (v) v.on = e.isIntersecting; });
    kick();
  }, { rootMargin: '80px 0px' }) : null;

  function tick(now) {
    if (document.hidden) { running = false; return; }
    let any = false;
    const t = now / 1000;
    for (const v of views) if (v.on) { any = true; v.frame(t); }
    if (any) requestAnimationFrame(tick); else running = false;
  }
  function kick() {
    if (isStatic || running || document.hidden) return;
    running = true;
    requestAnimationFrame(tick);
  }
  document.addEventListener('visibilitychange', kick);

  // A hologram that stands still (reduced motion) is drawn once at a chosen moment,
  // and again whenever its data or size changes.
  function register(el, frame, stillT = 2.4) {
    const v = { el, frame, on: !io, redraw() { if (isStatic || !v.on || !running) frame(stillT); } };
    views.push(v);
    if (io) io.observe(el);
    if (isStatic) frame(stillT);
    else kick();
    addEventListener('resize', () => v.redraw());
    return v;
  }

  /* ---------- Labels drawn in screen space ---------- */
  function label(ctx, x, y, title, sub, align, alpha = 1) {
    ctx.globalCompositeOperation = 'source-over';
    ctx.textAlign = align;
    ctx.textBaseline = 'alphabetic';
    if ('letterSpacing' in ctx) ctx.letterSpacing = '1.6px';
    ctx.font = '600 10.5px Inter, system-ui, sans-serif';
    // A dark plate behind the words, so a label stays legible over passing lines.
    let tw = ctx.measureText(title).width;
    if (sub) { ctx.font = '400 12px Inter, system-ui, sans-serif'; tw = Math.max(tw, ctx.measureText(sub).width); ctx.font = '600 10.5px Inter, system-ui, sans-serif'; }
    const bx = align === 'right' ? x - tw - 6 : x - 6;
    ctx.fillStyle = `rgba(10,11,13,${.72 * alpha})`;
    ctx.fillRect(bx, y - 13, tw + 12, sub ? 36 : 19);
    ctx.fillStyle = `rgba(${CYAN},${.95 * alpha})`;
    ctx.fillText(title, x, y);
    if ('letterSpacing' in ctx) ctx.letterSpacing = '0px';
    if (sub) {
      ctx.font = '400 12px Inter, system-ui, sans-serif';
      ctx.fillStyle = `rgba(236,237,239,${.62 * alpha})`;
      ctx.fillText(sub, x, y + 16);
    }
  }

  // Small dots of light, as emitted points.
  function dot(ctx, x, y, r, a, rgb = CYAN) {
    ctx.globalCompositeOperation = 'lighter';
    ctx.fillStyle = `rgba(${rgb},${a * .16})`;
    ctx.beginPath(); ctx.arc(x, y, r * 3.2, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = `rgba(${rgb},${a})`;
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
  }

  const ease = (t) => 1 - Math.pow(1 - Math.min(1, Math.max(0, t)), 3);

  /* ---------- The hero: the building and its three evidence layers ---------- */
  function hero(canvas) {
    const S = surface(canvas), ctx = S.ctx, pen = ink();
    const bld = buildingModel(), floor = floorModel(), air = aerialModel(), rec = recordsModel(), grid = gridModel();
    const born = performance.now() / 1000;
    const pointer = { x: 0, y: 0, tx: 0, ty: 0 };
    if (matchMedia('(hover: hover)').matches && !isStatic) {
      addEventListener('pointermove', (e) => { pointer.tx = e.clientX / innerWidth - .5; pointer.ty = e.clientY / innerHeight - .5; }, { passive: true });
    }
    let scrollPeel = 0;
    HX.heroPeel = (p) => { scrollPeel = p; };

    // Motes of evidence rising from the layers into the building.
    const motes = Array.from({ length: 34 }, (_, i) => ({ seed: i * 7.31, layer: i % 3, life: 2.2 + (i % 5) * .35 }));

    const layers = [
      { key: 'air', segs: air, title: 'AERIAL · VEXCEL', sub: 'Roof outline and parcel', at: (e) => H + 1.2 + e * 9.5 },
      { key: 'floor', segs: floor, title: 'INTERIOR · MATTERPORT', sub: 'Floor plan from the scan', at: (e) => -.4 - e * 8.5 },
      { key: 'rec', segs: rec, title: 'RECORDS · COSTAR', sub: 'Flex · 6,400 sq ft · 16 ft clear', at: (e) => -.8 - e * 17 }
    ];

    // How far the model reaches from its centre at scale 1, at its worst over a full turn,
    // the pointer's tilt and the scroll peel. Computed once; the frame scales it to the canvas
    // so the widest layer never runs into an edge the canvas crops hard.
    const reach = (() => {
      const r = { left: 0, right: 0, up: 0, down: 0 };
      for (let i = 0; i < 72; i++) for (const pitch of [.32, .48]) for (const pe of [1, 1.35]) {
        const P = camera({ yaw: i / 72 * Math.PI * 2, pitch, dist: 150, scale: 1, cx: 0, cy: 0 });
        const take = (segs, dy) => {
          for (let k = 0; k < segs.length; k += 3) {
            const p = P(segs[k], segs[k + 1] + dy, segs[k + 2]);
            if (p[0] > r.right) r.right = p[0]; if (-p[0] > r.left) r.left = -p[0];
            if (-p[1] > r.up) r.up = -p[1]; if (p[1] > r.down) r.down = p[1];
          }
        };
        take(bld, 0);
        layers.forEach((L) => take(L.segs, L.at(pe)));
      }
      return r;
    })();
    const EDGE = 24;

    function frame(t) {
      S.fit();
      S.clear();
      const w = S.w, h = S.h, narrow = w < 640;
      const age = isStatic ? 9 : t - born;
      const e = ease((age - .3) / 2.2) * (1 + scrollPeel * .35);
      pointer.x += (pointer.tx - pointer.x) * .05; pointer.y += (pointer.ty - pointer.y) * .05;

      const cx = narrow ? w * .42 : w * .52, cy = h * (narrow ? .56 : .53);
      // Beside the copy, the canvas's right edge is a hard crop (the left fades under a mask),
      // so the model is kept inside it. On phones the canvas spans the page edge to edge and
      // the model is meant to run off both sides, so only the size rule applies there.
      const bleed = canvas.getBoundingClientRect().left < 1;
      const unit = Math.min(
        w / (narrow ? 62 : w < 720 ? 84 : 100), h / 60,
        bleed ? Infinity : (w - cx - EDGE) / reach.right
      );
      HX.heroUnit = unit;
      const P = camera({
        yaw: -.62 + (isStatic ? 0 : age * .085) + pointer.x * .3,
        pitch: .4 + pointer.y * .08,
        dist: 150, scale: unit, cx, cy
      });

      const lowY = layers[2].at(e), topY = layers[0].at(e);
      const span = topY - lowY + 8;
      const scanY = isStatic ? H * .62 : lowY - 4 + ((age * 5.2) % span);
      const near = (y) => Math.max(0, 1 - Math.abs(y - scanY) / 2.8);

      // A faint shimmer, never a strobe.
      const flicker = isStatic ? 1 : .955 + .045 * Math.sin(age * 23.7) * Math.sin(age * 3.1) - (Math.sin(age * .7) > .995 ? .12 : 0);

      drawGrid(P, pen, grid, lowY - 4, .26);
      pen.flush(ctx, CYAN, .8, 0, flicker);

      layers.forEach((L) => {
        const y = L.at(e);
        draw3d(P, pen, L.segs, y, .55 + near(y) * .45, 40);
      });
      draw3d(P, pen, bld, 0, .78, 40);
      // the scan plane, and the building's cross-section where it cuts through
      const q = [[-25, -17], [25, -17], [25, 17], [-25, 17]].map(([x, z]) => P(x, scanY, z));
      for (let i = 0; i < 4; i++) pen.line(q[i][0], q[i][1], q[(i + 1) % 4][0], q[(i + 1) % 4][1], .34);
      if (scanY > 0 && scanY < H) {
        const c = [[-W, -D], [W, -D], [W, D], [-W, D]].map(([x, z]) => P(x, scanY, z));
        for (let i = 0; i < 4; i++) pen.line(c[i][0], c[i][1], c[(i + 1) % 4][0], c[(i + 1) % 4][1], .98);
      }
      pen.flush(ctx, CYAN, 1, 3.6, flicker);

      ctx.globalCompositeOperation = 'lighter';
      ctx.fillStyle = `rgba(${CYAN},.035)`;
      ctx.beginPath(); q.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]))); ctx.closePath(); ctx.fill();

      // motes
      if (!isStatic && e > .6) {
        motes.forEach((m) => {
          const k = ((age + m.seed) % m.life) / m.life;
          const L = layers[m.layer], y0 = L.at(e);
          const sx = Math.sin(m.seed * 3.7) * 15, sz = Math.cos(m.seed * 2.3) * 9;
          const x = sx * (1 - k), z = sz * (1 - k), y = y0 + (H * .5 - y0) * ease(k);
          const p = P(x, y, z);
          dot(ctx, p[0], p[1], 1.2, Math.sin(k * Math.PI) * .8);
        });
      }

      // Labels sit in a column to the right, each on a leader from its layer's outer corner.
      const a = ease((age - 1.4) / 1.2);
      if (a > 0) layers.forEach((L) => {
        const y = L.at(e), reach = L.key === 'air' ? 26 : L.key === 'rec' ? 16 : W;
        const anchor = [[reach, -D], [reach, D], [-reach, D], [-reach, -D]].map(([x, z]) => P(x, y, z)).reduce((p, q) => (q[0] > p[0] ? q : p));
        let x0;
        if (narrow) {
          ctx.font = '600 10.5px Inter, system-ui, sans-serif';
          const tw = ctx.measureText(L.title).width + L.title.length * 1.6;
          x0 = w - 14 - tw;
          label(ctx, w - 14, anchor[1] - 7, L.title, '', 'right', a);
        } else {
          x0 = w - 190;
          label(ctx, x0, anchor[1] + 4, L.title, L.sub, 'left', a);
        }
        if (x0 - 10 > anchor[0]) pen.line(anchor[0], anchor[1], narrow ? w - 14 : x0 - 10, anchor[1], .45 * a);
        pen.flush(ctx, CYAN, .8, 0);
        dot(ctx, anchor[0], anchor[1], 1.8, .9 * a);
      });
    }
    return register(canvas, frame, 8);
  }

  /* ---------- A single evidence layer, on its own small stage ---------- */
  function tile(canvas, kind) {
    const S = surface(canvas), ctx = S.ctx, pen = ink();
    const model = { rec: recordsModel(), floor: floorModel(), air: aerialModel() }[kind];
    const extra = kind === 'air' ? buildingFootprint() : null;
    function frame(t) {
      S.fit(); S.clear();
      const w = S.w, h = S.h;
      const span = kind === 'air' ? 84 : kind === 'rec' ? 50 : 54;
      const P = camera({ yaw: -.5 + (isStatic ? 0 : Math.sin(t * .22) * .22), pitch: 1.0, dist: 120, scale: Math.min(w / span, h / (span * .56)), cx: w / 2, cy: h * .5 });
      const sweep = isStatic ? .35 : (t * .18) % 1.4 - .2;
      draw3d(P, pen, model, 0, .82, 30);
      if (extra) draw3d(P, pen, extra, 0, .3, 30);
      pen.flush(ctx, CYAN, 1, 3.2);
      // a sweep line crossing the layer, as wide as the layer itself
      const half = kind === 'air' ? 26 : kind === 'rec' ? 16 : W, deep = kind === 'air' ? 18 : D;
      const zx = -deep + Math.min(1, Math.max(0, sweep)) * deep * 2;
      if (sweep > 0 && sweep < 1) {
        const a = P(-half, 0, zx), b = P(half, 0, zx);
        pen.line(a[0], a[1], b[0], b[1], .8);
        pen.flush(ctx, CYAN, 1.2, 6);
      }
    }
    return register(canvas, frame, 3);
  }

  /* ---------- Six small glyphs, one per pipeline stage ---------- */
  const GLYPHS = (() => {
    const intake = geo().face(-5, 0, 5, 11, 0).seg(-3.6, 9.2, 0, 0, 9.2, 0)
      .face(-3.6, 5.8, 3.6, 7.2, 0).face(-3.6, 3.6, 3.6, 5, 0).face(-3.6, 1.2, -.4, 2.5, 0).s;
    const disc = geo().flat(-6, -6, 6, 6).dashed(-6, -2, 6, -2, 0, .8, .8).dashed(-6, 2, 6, 2, 0, .8, .8).dashed(-2, -6, -2, 6, 0, .8, .8).dashed(2, -6, 2, 6, 0, .8, .8);
    [[-3, -2.4, 5], [2.6, 1.6, 7], [-.4, 3.6, 4]].forEach(([x, z, hgt]) => { disc.seg(x, 0, z, x, hgt, z).circle(x, z, 1, hgt, 10).circle(x, z, .5, 0, 8); });
    const inv = geo().box(-5.5, 0, -3.5, 11, 5.5, 7).flat(-5.5, -3.5, 5.5, 3.5, 5).box(-3, 5.5, -1, 2, 1, 1.6)
      .face(-4.6, 0, -2.2, 3.4, -3.5).face(-1.6, 0, .8, 3.4, -3.5).face(2, 1, 4.6, 3.8, -3.5);
    inv.flat(-7.5, -5.5, 7.5, 5.5, 8.6);
    const opts = geo();
    [[5.8, 10], [4.2, 7], [2.8, 4]].forEach(([r, y]) => opts.circle(0, 0, r, y, 28));
    for (let m = 0; m < 8; m++) { const a = m * Math.PI / 4; opts.seg(5.8 * Math.cos(a), 10, 5.8 * Math.sin(a), 2.8 * Math.cos(a), 4, 2.8 * Math.sin(a)); }
    opts.circle(0, 0, 1, 1, 10).seg(0, 4, 0, 0, 1, 0);
    const lab = geo().seg(-6, 0, 0, -6, 10, 0).seg(-6, 0, 0, 6, 0, 0).dashed(-6, 0, 6, 0, 3.2, .9, .7);
    [[-5.4, 8.6], [-2.7, 7.6], [0, 6.5], [2.7, 5.3], [5.4, 4.1]].reduce((a, b) => { lab.seg(a[0], a[1], 0, b[0], b[1], 0); return b; });
    lab.flat(-6.5, -1.6, 6.5, 1.6, 0);
    const memo = geo().seg(-4.5, 0, 0, 4.5, 0, 0).seg(4.5, 0, 0, 4.5, 9.6, 0).seg(4.5, 9.6, 0, 3, 11.4, 0).seg(3, 11.4, 0, -4.5, 11.4, 0).seg(-4.5, 11.4, 0, -4.5, 0, 0)
      .seg(3, 11.4, 0, 3, 9.6, 0).seg(3, 9.6, 0, 4.5, 9.6, 0)
      .seg(-3.2, 9.8, 0, 1.6, 9.8, 0).seg(-3.2, 8.4, 0, 3, 8.4, 0).seg(-3.2, 7.4, 0, 2, 7.4, 0)
      .face(-3.2, 3.4, 3.2, 6, 0).seg(-2.8, 3.4, 0, -2.8, 6, 0).seg(-3.2, 1.8, 0, 3.2, 1.8, 0);
    return [intake, disc.s, inv.s, opts.s, lab.s, memo.s];
  })();

  // Draws stage i's glyph standing on a small projector ring at (cx, cy).
  function glyph(ctx, pen, i, cx, cy, s, yaw, a, beamFrom) {
    const P = camera({ yaw, pitch: .32, dist: 60, scale: s, cx, cy });
    if (beamFrom && a > .3) {
      // the projection cone, from the node up to the glyph's base ring
      const l = P(-6.5, 0, 0), r = P(6.5, 0, 0);
      pen.line(beamFrom[0], beamFrom[1], l[0], l[1], .3 * a);
      pen.line(beamFrom[0], beamFrom[1], r[0], r[1], .3 * a);
    }
    for (let k = 0; k < 32; k++) {
      const p = P(6.5 * Math.cos(k / 16 * Math.PI), 0, 6.5 * Math.sin(k / 16 * Math.PI)), q = P(6.5 * Math.cos((k + 1) / 16 * Math.PI), 0, 6.5 * Math.sin((k + 1) / 16 * Math.PI));
      pen.line(p[0], p[1], q[0], q[1], .45 * a);
    }
    draw3d(P, pen, GLYPHS[i], 0, a, 12);
  }

  // A glyph on its own canvas, for the stacked stage cards on narrow screens.
  function glyphTile(canvas, i) {
    const S = surface(canvas), ctx = S.ctx, pen = ink();
    return register(canvas, (t) => {
      S.fit(); S.clear();
      glyph(ctx, pen, i, S.w / 2, S.h * .8, S.w / 22, isStatic ? .6 : Math.sin(t * .5 + i) * .65, .95);
      pen.flush(ctx, CYAN, 1, 3);
    }, 1);
  }

  // The building's walls in plan, faint, under the aerial so the roof reads as a roof.
  function buildingFootprint() {
    const g = geo();
    g.flat(-W + .8, -D + .8, W - .8, D - .8);
    return g.s;
  }

  Object.assign(HX, { holo: { surface, camera, ink, draw3d, register, label, dot, ease, isStatic, CYAN, geo, gridModel, drawGrid, glyph }, hero, tile, glyphTile });
})();
