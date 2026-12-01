/* A small map engine drawn in SVG, standing in for Mapbox on this page.
   Geography is one SVG group under a pan and zoom transform. Pins and labels are HTML laid
   over it, so they stay crisp at every zoom and the pins can be real buttons. */
(function () {
  'use strict';

  const { GEO, CITIES, store } = window.WD;
  const reduce = document.documentElement.classList.contains('static');
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  // A few short streets around each city, so towns read as towns. Seeded, so every draw matches.
  function streets() {
    let seed = 7;
    const rnd = () => ((seed = (seed * 9301 + 49297) % 233280) / 233280);
    let d = '';
    CITIES.forEach((c) => {
      const a = (rnd() - .5) * .6, ca = Math.cos(a), sa = Math.sin(a);
      const P = (x, y) => `${(c.x + x * ca - y * sa).toFixed(1)} ${(c.y + x * sa + y * ca).toFixed(1)}`;
      for (let i = -2; i <= 2; i++) {
        const len = 30 + rnd() * 14, off = i * 12;
        d += `M${P(-len, off)}L${P(len, off)}M${P(off, -len)}L${P(off, len)}`;
      }
    });
    return d;
  }
  const STREETS = streets();

  function geoMarkup() {
    return `<rect class="g-land" x="-2000" y="-2000" width="5000" height="4640"/>` +
      GEO.parks.map((p) => `<path class="g-park" d="${p}"/>`).join('') +
      `<path class="g-street" d="${STREETS}"/>` +
      `<path class="g-water" d="${GEO.lake}"/><path class="g-water" d="${GEO.pond}"/>` +
      `<path class="g-land-i" d="${GEO.island}"/>` +
      `<path class="g-river" d="${GEO.river}"/>` +
      GEO.roads.map((r) => `<path class="g-casing" d="${r}"/>`).join('') +
      GEO.roads.map((r) => `<path class="g-road" d="${r}"/>`).join('');
  }

  const PIN = '<svg viewBox="0 0 24 32" aria-hidden="true"><path d="M12 31C12 31 2 19.6 2 12a10 10 0 0 1 20 0c0 7.6-10 19-10 19Z"/><circle cx="12" cy="12" r="3.6"/></svg>';

  /* createMap(el, opts)
     opts.interactive  drag, zoom buttons, clickable pins
     opts.view         starting {cx, cy, z}
     opts.onSelect     called with a dealer id when a pin is chosen */
  function createMap(el, opts) {
    opts = opts || {};
    const svg = el.querySelector('.map-svg');
    const labelsEl = el.querySelector('.map-labels');
    const pinsEl = el.querySelector('.map-pins');
    const pop = el.querySelector('.map-pop');
    svg.innerHTML = `<g class="geo">${geoMarkup()}</g>`;
    const geo = svg.firstChild;

    const home = Object.assign({ cx: 500, cy: 320, z: 1 }, opts.view);
    const view = Object.assign({}, home);
    let W = 0, H = 0, s0 = 1, visible = () => true, selected = null, clusters = [], lastZ = -1, lastSig = '';

    // Each town's name sits just under its lowest dealer, so pins never cover it.
    labelsEl.innerHTML = CITIES.map((c) => {
      const ys = store.dealers.filter((d) => d.city === c.name).map((d) => d.y);
      return `<span data-x="${c.x}" data-y="${ys.length ? Math.max(...ys) : c.y}">${esc(c.name)}</span>`;
    }).join('');
    const labels = Array.from(labelsEl.children);

    const scale = () => s0 * view.z;
    function clampView() {
      const s = scale(), hw = W / 2 / s, hh = H / 2 / s;
      view.cx = hw * 2 >= GEO.w ? GEO.w / 2 : clamp(view.cx, hw, GEO.w - hw);
      view.cy = hh * 2 >= GEO.h ? GEO.h / 2 : clamp(view.cy, hh, GEO.h - hh);
    }
    const project = (x, y) => { const s = scale(); return [W / 2 + (x - view.cx) * s, H / 2 + (y - view.cy) * s]; };

    function resize() {
      W = el.clientWidth; H = el.clientHeight;
      if (!W || !H) return;
      svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
      // Contain, not cover: the whole region fits at zoom 1 on any shape of screen.
      s0 = Math.min(W / GEO.w, H / GEO.h);
      lastZ = -1;
      draw();
    }

    // Group pins that would overlap at this zoom. Depends only on scale, so panning never reflows it.
    function cluster() {
      const s = scale(), R = W < 420 ? 22 : 18;
      clusters = [];
      store.dealers.forEach((d) => {
        if (!d.live || !visible(d)) return;
        const c = clusters.find((k) => Math.hypot((k.x - d.x) * s, (k.y - d.y) * s) < R);
        if (c) { c.items.push(d); c.x = c.items.reduce((a, b) => a + b.x, 0) / c.items.length; c.y = c.items.reduce((a, b) => a + b.y, 0) / c.items.length; }
        else clusters.push({ x: d.x, y: d.y, items: [d] });
      });
      // Re-render only when the grouping changes, so zooming does not rebuild buttons every frame.
      const sig = clusters.map((c) => c.items.map((d) => d.id).join('.')).join('|');
      if (sig !== lastSig) { lastSig = sig; renderPins(); } else place();
    }

    function renderPins() {
      const tag = opts.interactive ? 'button' : 'span';
      pinsEl.innerHTML = clusters.map((c, i) => {
        if (c.items.length > 1) {
          const names = c.items.map((d) => d.name).join(', ');
          return `<${tag} class="pin-cluster" data-c="${i}" ${opts.interactive ? `type="button" aria-label="${c.items.length} dealers: ${esc(names)}. Zoom in."` : ''}><b>${c.items.length}</b></${tag}>`;
        }
        const d = c.items[0];
        return `<${tag} class="pin${d.id === selected ? ' sel' : ''}" data-c="${i}" data-id="${d.id}" ${opts.interactive ? `type="button" aria-label="${esc(d.name)}, ${esc(d.city)}" aria-pressed="${d.id === selected}"` : ''}>${PIN}</${tag}>`;
      }).join('');
      place();
    }

    function place() {
      Array.from(pinsEl.children).forEach((p) => {
        const c = clusters[p.dataset.c];
        const [x, y] = project(c.x, c.y);
        p.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0)`;
      });
      labels.forEach((l) => {
        const [x, y] = project(+l.dataset.x, +l.dataset.y);
        l.style.transform = `translate3d(${x.toFixed(1)}px, ${(y + 7).toFixed(1)}px, 0) translateX(-50%)`;
      });
      placePop();
    }

    function draw() {
      if (!W) return;
      clampView();
      const s = scale();
      geo.setAttribute('transform', `translate(${(W / 2 - view.cx * s).toFixed(2)} ${(H / 2 - view.cy * s).toFixed(2)}) scale(${s.toFixed(4)})`);
      el.style.setProperty('--z', view.z.toFixed(3));
      if (Math.abs(view.z - lastZ) > .001) { lastZ = view.z; cluster(); } else place();
    }

    /* Popup for the chosen dealer */
    function placePop() {
      if (!pop || pop.hidden || selected == null) return;
      const d = store.get(selected);
      const [x, y] = project(d.x, d.y);
      pop.style.transform = `translate3d(${x.toFixed(1)}px, ${(y - 40).toFixed(1)}px, 0) translate(-50%, -100%)`;
      const off = x < -20 || x > W + 20 || y < 0 || y > H + 20;
      pop.style.visibility = off ? 'hidden' : 'visible';
    }
    function showPop(d) {
      if (!pop) return;
      if (!d) { pop.hidden = true; return; }
      pop.innerHTML = `<b>${esc(d.name)}</b><span>${esc(d.addr)}, ${esc(d.city)}</span><em>${d.brands.map(esc).join(' · ')}</em>`;
      pop.hidden = false;
      placePop();
    }

    /* Camera moves */
    let anim = 0;
    function flyTo(t, ms) {
      cancelAnimationFrame(anim);
      const from = Object.assign({}, view);
      const to = Object.assign({}, view, t);
      to.z = clamp(to.z, 1, 6);
      if (reduce || !ms) { Object.assign(view, to); draw(); return; }
      const t0 = performance.now();
      const step = (now) => {
        const k = clamp((now - t0) / ms, 0, 1), e = 1 - Math.pow(1 - k, 3);
        // Zoom eases in log space so the move feels even at every scale.
        view.z = Math.exp(Math.log(from.z) + (Math.log(to.z) - Math.log(from.z)) * e);
        view.cx = from.cx + (to.cx - from.cx) * e;
        view.cy = from.cy + (to.cy - from.cy) * e;
        draw();
        if (k < 1) anim = requestAnimationFrame(step);
      };
      anim = requestAnimationFrame(step);
    }

    function select(id, fly) {
      selected = id;
      const d = id == null ? null : store.get(id);
      if (d && fly) flyTo({ cx: d.x, cy: d.y, z: Math.max(view.z, 3.2) }, 800);
      renderPins();
      showPop(d && d.live && visible(d) ? d : null);
      if (opts.onSelect) opts.onSelect(id);
    }

    function setFilter(fn) {
      visible = fn;
      lastSig = '';
      if (selected != null) { const d = store.get(selected); if (!d.live || !visible(d)) { selected = null; showPop(null); if (opts.onSelect) opts.onSelect(null); } }
      cluster();
    }

    // Fit the camera around whatever is visible, so a filter never leaves the visitor staring at an empty sea.
    function fitVisible() {
      const ds = store.dealers.filter((d) => d.live && visible(d));
      if (!ds.length) return;
      const xs = ds.map((d) => d.x), ys = ds.map((d) => d.y);
      const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
      const z = clamp(Math.min(W / s0 / (x1 - x0 + 160), H / s0 / (y1 - y0 + 160)), 1, 3.4);
      flyTo({ cx: (x0 + x1) / 2, cy: (y0 + y1) / 2, z }, 700);
    }

    /* Input */
    if (opts.interactive) {
      pinsEl.addEventListener('click', (e) => {
        const p = e.target.closest('.pin, .pin-cluster');
        if (!p) return;
        e.stopPropagation();
        if (p.classList.contains('pin-cluster')) {
          const c = clusters[p.dataset.c];
          flyTo({ cx: c.x, cy: c.y, z: view.z * 2.4 }, 700);
        } else select(+p.dataset.id, false);
      });
      let drag = null;
      el.addEventListener('pointerdown', (e) => {
        if (e.target.closest('button, .map-pop') || e.button !== 0) return;
        cancelAnimationFrame(anim);
        drag = { x: e.clientX, y: e.clientY, cx: view.cx, cy: view.cy, moved: false, id: e.pointerId };
      });
      el.addEventListener('pointermove', (e) => {
        if (!drag || e.pointerId !== drag.id) return;
        const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
        if (!drag.moved && Math.hypot(dx, dy) > 4) { drag.moved = true; el.setPointerCapture(e.pointerId); el.classList.add('dragging'); }
        if (!drag.moved) return;
        view.cx = drag.cx - dx / scale(); view.cy = drag.cy - dy / scale();
        draw();
      });
      const end = (e) => {
        if (!drag) return;
        if (!drag.moved && e.type === 'pointerup') select(null);
        el.classList.remove('dragging');
        drag = null;
      };
      el.addEventListener('pointerup', end);
      el.addEventListener('pointercancel', end);
      el.addEventListener('dblclick', (e) => {
        if (e.target.closest('button')) return;
        const r = el.getBoundingClientRect(), s = scale();
        flyTo({ cx: view.cx + (e.clientX - r.left - W / 2) / s, cy: view.cy + (e.clientY - r.top - H / 2) / s, z: view.z * 2 }, 500);
      });
      el.querySelectorAll('[data-zoom]').forEach((b) => b.addEventListener('click', () => flyTo({ z: view.z * (b.dataset.zoom > 0 ? 1.8 : 1 / 1.8) }, 380)));
    }

    if ('ResizeObserver' in window) new ResizeObserver(resize).observe(el);
    resize();
    return { select, setFilter, flyTo, fitVisible, resize, home, get selected() { return selected; } };
  }

  // Static map markup for places that only need a picture: the hero dial.
  window.WD.geoMarkup = geoMarkup;
  window.WD.createMap = createMap;
})();
