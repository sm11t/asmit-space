/* Helix showcase: boot, the pipeline track, the nav, and the scroll. */
(function () {
  'use strict';

  const HX = window.HX;
  const root = document.documentElement;
  const isStatic = root.classList.contains('static');
  const $ = (s, el) => (el || document).querySelector(s);
  const $$ = (s, el) => Array.from((el || document).querySelectorAll(s));
  const wide = () => innerWidth > 900 && innerHeight > 620;
  let lenis = null;

  HX.scrollTo = (target) => {
    const el = typeof target === 'string' ? $(target) : target;
    const y = typeof target === 'number' ? target : el.getBoundingClientRect().top + scrollY - 8;
    if (!lenis) { scrollTo({ top: y, behavior: isStatic ? 'auto' : 'smooth' }); return; }
    // Start from where the page really is, in case it moved without Lenis seeing it.
    lenis.scrollTo(scrollY, { immediate: true });
    lenis.scrollTo(y, { duration: 1.3 });
  };

  /* ---------- The pipeline: a beam that travels stage to stage ---------- */
  function buildPipeline() {
    const track = $('#track'), nodes = $$('#trackNodes button'), cards = $$('#stages .stage'), count = $('#pipeCount');
    const canvas = $('#trackBeam'), S = HX.holo.surface(canvas), ctx = S.ctx;
    let pos = 0, shown = -1, pinned = null;
    const motes = Array.from({ length: 46 }, (_, i) => ({ u: (i * .618) % 1, speed: .07 + (i % 7) * .012, size: .8 + (i % 3) * .45 }));

    function setStage(p) {
      pos = Math.max(0, Math.min(5, p));
      const k = Math.round(pos);
      nodes.forEach((n, i) => { n.classList.toggle('lit', i <= pos + .02); n.classList.toggle('on', i === k); n.setAttribute('aria-current', i === k ? 'step' : 'false'); });
      if (k !== shown) {
        shown = k;
        cards.forEach((c, i) => c.classList.toggle('on', i === k));
        count.textContent = `Stage ${k} of 5`;
      }
      beam.redraw();
    }

    // Node centres, in canvas pixels.
    function points() {
      const box = canvas.getBoundingClientRect();
      return nodes.map((n) => { const r = $('i', n).getBoundingClientRect(); return [r.left + r.width / 2 - box.left, r.top + r.height / 2 - box.top]; });
    }
    function at(pts, p) {
      const i = Math.min(4, Math.floor(p)), f = p - i;
      return [pts[i][0] + (pts[i + 1][0] - pts[i][0]) * f, pts[i][1] + (pts[i + 1][1] - pts[i][1]) * f];
    }
    const pen = HX.holo.ink();
    function frame(t) {
      S.fit(); S.clear();
      const pts = points(), a = pts[0], z = pts[5], head = at(pts, pos);
      // each stage's glyph, projected above its node; lit once the beam reaches it
      const k = Math.round(pos), gs = Math.min(5.8, S.w / 170);
      pts.forEach((p, i) => {
        const lit = i <= pos + .02, on = i === k;
        HX.holo.glyph(ctx, pen, i, p[0], p[1] - 38, gs * (on ? 1.12 : 1), isStatic ? .6 : Math.sin(t * (on ? .7 : .3) + i * 1.3) * .7, on ? 1 : lit ? .62 : .2, lit ? [p[0], p[1] - 18] : null);
      });
      pen.flush(ctx, HX.holo.CYAN, 1, 3);
      pen.line(a[0], a[1], z[0], z[1], .18);
      pen.flush(ctx, HX.holo.CYAN, 1, 0);
      if (pos > 0) { pen.line(a[0], a[1], head[0], head[1], .95); pen.flush(ctx, HX.holo.CYAN, 1.6, 7); }
      // evidence flowing along the lit part of the beam
      if (pos > .02) motes.forEach((m) => {
        const u = isStatic ? m.u : (m.u + t * m.speed) % 1;
        const p = at(pts, u * pos), wob = Math.sin(t * 3 + m.u * 20) * 2.2;
        HX.holo.dot(ctx, p[0], p[1] + wob, m.size, .35 + .5 * Math.sin(u * Math.PI));
      });
      HX.holo.dot(ctx, head[0], head[1], 3.4, 1);
    }
    const beam = HX.holo.register(track, frame, 1.7);

    // Desktop: the section holds still while the beam travels. Elsewhere, stages stack.
    function pin() {
      if (isStatic || !wide() || !window.ScrollTrigger) return null;
      track.closest('.s-pipe').classList.add('pinned');
      return ScrollTrigger.create({
        trigger: '.s-pipe', start: 'top top', end: () => '+=' + Math.round(innerHeight * 3.4), pin: '.pipe-pin', scrub: true,
        onUpdate: (st) => {
          // a short dwell on each stage, then a quick travel to the next
          const raw = st.progress * 5.6 - .3, i = Math.floor(raw), f = raw - i;
          setStage(i + Math.min(1, Math.max(0, (f - .35) / .4)));
        }
      });
    }

    function goTo(k) {
      if (pinned) HX.scrollTo(pinned.start + (pinned.end - pinned.start) * (k + .5) / 5.6);
      else HX.scrollTo(cards[k]);
    }
    nodes.forEach((n, i) => n.addEventListener('click', () => (pinned ? goTo(i) : setStage(i))));
    $$('#pipeSteps .step-btn').forEach((b) => b.addEventListener('click', () => {
      const k = Math.max(0, Math.min(5, shown + +b.dataset.step));
      pinned ? goTo(k) : setStage(k);
    }));

    // Narrow screens stack the stages; each card carries its own glyph.
    cards.forEach((c, i) => {
      const g = document.createElement('canvas');
      g.className = 'stage-glyph';
      g.setAttribute('aria-hidden', 'true');
      c.prepend(g);
      HX.glyphTile(g, i);
    });
    if (isStatic) { setStage(5); return; }
    setStage(0);
    return { pin() { pinned = pin(); } };
  }

  /* ---------- Narrow screens: the stages stack, and a beam runs down beside them ---------- */
  function stackedBeam() {
    const list = $('#stages'), cards = $$('.stage', list);
    const update = () => {
      if ($('.s-pipe').classList.contains('pinned')) return;
      const r = list.getBoundingClientRect(), mark = innerHeight * .62;
      const f = Math.max(0, Math.min(1, (mark - r.top) / r.height));
      list.style.setProperty('--beam', (f * 100).toFixed(1) + '%');
      cards.forEach((c) => c.classList.toggle('lit', c.getBoundingClientRect().top < mark));
    };
    if (isStatic) { list.style.setProperty('--beam', '100%'); cards.forEach((c) => c.classList.add('lit')); return; }
    addEventListener('scroll', update, { passive: true });
    update();
  }

  /* ---------- Nav ---------- */
  function buildNav() {
    const links = $$('.nav-links a'), ind = $('#navInd');
    const move = (a) => {
      links.forEach((l) => l.classList.toggle('on', l === a));
      if (!a) { ind.style.opacity = 0; return; }
      ind.style.opacity = 1;
      ind.style.width = a.offsetWidth + 'px';
      ind.style.transform = `translateX(${a.offsetLeft}px)`;
    };
    const ids = ['top', 'question', 'evidence', 'pipeline', 'gates', 'money', 'did'];
    const update = () => {
      const y = innerHeight * .4;
      let cur = null;
      ids.forEach((id) => { const s = document.getElementById(id); if (s && s.getBoundingClientRect().top <= y) cur = id; });
      move(links.find((l) => l.dataset.go === cur) || null);
    };
    addEventListener('scroll', update, { passive: true });
    addEventListener('resize', update);
    update();
    links.forEach((l) => l.addEventListener('click', (e) => {
      if (!lenis) return;
      e.preventDefault();
      HX.scrollTo('#' + l.dataset.go);
    }));
    const hint = $('.scroll-hint');
    if (hint) hint.addEventListener('click', (e) => { if (!lenis) return; e.preventDefault(); HX.scrollTo('#question'); });
  }

  /* ---------- Glass: a soft highlight follows the pointer ---------- */
  function pointerSheen() {
    if (!matchMedia('(hover: hover)').matches || isStatic) return;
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

  /* ---------- Scroll ---------- */
  function startScroll(pipe) {
    if (isStatic || !window.gsap || !window.ScrollTrigger) return;
    gsap.registerPlugin(ScrollTrigger);
    if (window.Lenis) {
      lenis = new Lenis({ lerp: .09, wheelMultiplier: .95, smoothWheel: true, syncTouch: false });
      lenis.on('scroll', ScrollTrigger.update);
      gsap.ticker.add((t) => lenis.raf(t * 1000));
      gsap.ticker.lagSmoothing(0);
    }
    if (pipe) pipe.pin();

    // The hero copy eases away and the layers part a little further.
    gsap.to('.hero-copy', { yPercent: -14, opacity: .2, ease: 'none', scrollTrigger: { trigger: '.s-hero', start: 'top top', end: 'bottom top', scrub: true } });
    ScrollTrigger.create({ trigger: '.s-hero', start: 'top top', end: 'bottom top', onUpdate: (st) => HX.heroPeel && HX.heroPeel(st.progress) });

    $$('.sec-head').forEach((h) => {
      if (h.closest('.pinned')) return;
      gsap.from(h.children, { y: 30, opacity: 0, duration: 1, ease: 'power3.out', stagger: .08, scrollTrigger: { trigger: h, start: 'top 84%', once: true } });
    });
    $$('.io, .readers, .layers, .recon, .funnel-grid, .gate-cols, .boundary, .lab, .did-list, .stack, .credits').forEach((p) => {
      gsap.from(p, { y: 44, opacity: 0, duration: 1.1, ease: 'power3.out', scrollTrigger: { trigger: p, start: 'top 90%', once: true } });
    });
    // The memorandum lifts off the desk as it arrives. It stays full white the whole way,
    // so the page's one paper moment never passes through a dim grey, and it is flat
    // early: by the time its top is a third of the way up the screen (sooner on phones).
    gsap.fromTo('.memo-sheet', { rotateX: 12, y: 48 }, { rotateX: 0, y: 0, ease: 'none', scrollTrigger: { trigger: '.memo', start: 'top bottom', end: () => (innerWidth <= 860 ? 'top 80%' : 'top 65%'), scrub: true } });

    gsap.from('.hero-copy > *', { y: 28, opacity: 0, duration: 1.1, ease: 'power3.out', stagger: .08, delay: .1 });
    gsap.from('.nav', { opacity: 0, duration: .8, delay: .3 });

    addEventListener('load', () => ScrollTrigger.refresh());
    if (document.fonts) document.fonts.ready.then(() => ScrollTrigger.refresh());
    // Crossing the desktop breakpoint changes whether the pipeline pins; start clean.
    let wasWide = wide();
    addEventListener('resize', () => { if (wide() !== wasWide) location.reload(); });
  }

  function boot() {
    HX.hero($('#heroHolo'));
    $$('.layer-holo').forEach((c) => HX.tile(c, c.dataset.layer));
    const pipe = buildPipeline();
    stackedBeam();
    startScroll(pipe);
    buildNav();
    pointerSheen();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
