/* The landing page. Draws the index from window.PORTFOLIO, so it never drifts from the
   desktop, then runs the one piece of motion that matters: scrolling pushes the camera
   into the monitor, and the work is on the other side of the screen. */
(function () {
  'use strict';

  const root = document.documentElement;
  const body = document.body;
  const P = window.PORTFOLIO;
  const $ = (s, el) => (el || document).querySelector(s);
  const $$ = (s, el) => Array.from((el || document).querySelectorAll(s));
  // The middle of the monitor's screen, as a fraction of the render.
  const MONITOR = [0.4875, 0.3563];

  /* ---------- Index ---------- */
  const ARROW = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3 8h10M9 4l4 4-4 4" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  const OUT = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M5 11 11 5M6 5h5v5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>';

  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const isExt = (href) => /^https?:\/\//.test(href);
  const attrs = (href) => 'href="' + esc(href) + '"' + (isExt(href) ? ' target="_blank" rel="noopener"' : '');
  const icon = (href) => (isExt(href) ? OUT : ARROW);
  const newTab = (href) => (isExt(href) ? '<span class="vh"> (opens in a new tab)</span>' : '');
  const tech = (list, tag) => (list && list.length
    ? '<' + tag + ' class="tech">' + list.map((t) => '<span>' + esc(t) + '</span>').join(' ') + '</' + tag + '>'
    : '');
  // A link named after its own project reads as "Open Torii"; the rest keep their names.
  const label = (item, owner) => (item.title === owner ? 'Open ' + owner : item.title);

  function tile(item, i) {
    return '<li class="rv" style="--d:' + (i * 0.08) + 's"><a class="tile" ' + attrs(item.href) + '>' +
      '<span class="tile-t">' + esc(item.title) + '</span>' +
      (item.blurb ? '<span class="tile-b">' + esc(item.blurb) + '</span>' : '') +
      tech(item.tech, 'span') +
      '<span class="arr">' + icon(item.href) + '</span>' + newTab(item.href) +
      '</a></li>';
  }

  function card(item) {
    return '<ul class="points">' + item.points.map((p) => '<li>' + esc(p) + '</li>').join('') + '</ul>' +
      tech(item.tech, 'p') +
      (item.link ? '<a class="ext" ' + attrs(item.link.href) + '><span>' + esc(item.link.label) + '</span>' + OUT + newTab(item.link.href) + '</a>' : '');
  }

  // True when at least half of a sentence's longer words reappear in another.
  const words = (s) => String(s || '').toLowerCase().match(/[a-z]{4,}/g) || [];
  function echoes(a, b) {
    const wa = words(a);
    const wb = new Set(words(b));
    return wa.length > 0 && wa.filter((w) => wb.has(w)).length / wa.length >= 0.5;
  }

  function role(r) {
    const shows = r.items.filter((i) => i.kind === 'showcase' || i.kind === 'external');
    const cards = r.items.filter((i) => i.kind === 'card');
    // When a card's first point already says what the summary says, show it once, in the point.
    const pointsSayIt = cards.some((c) => c.points && c.points.length && echoes(r.summary, c.points[0]));
    return '<article class="role rv' + (shows.length ? '' : ' role-card') + '" id="w-' + esc(r.id) + '">' +
      '<div class="role-meta">' +
        (r.dates ? '<p class="role-when">' + esc(r.dates) + '</p>' : '') +
        (r.status ? '<p class="tag">' + esc(r.status) + '</p>' : '') +
        (r.location ? '<p class="role-where">' + esc(r.location) + '</p>' : '') +
      '</div>' +
      '<div class="role-main">' +
        '<h3 class="role-org">' + esc(r.org) + '</h3>' +
        '<p class="role-title">' + esc(r.role) + '</p>' +
        (r.summary && !pointsSayIt ? '<p class="role-sum">' + esc(r.summary) + '</p>' : '') +
        cards.map(card).join('') +
        (shows.length ? '<ul class="tiles">' + shows.map(tile).join('') + '</ul>' : '') +
      '</div>' +
    '</article>';
  }

  function project(p, i) {
    return '<article class="proj rv" style="--d:' + ((i % 2) * 0.1) + 's" id="p-' + esc(p.id) + '">' +
      '<div class="proj-head"><h3 class="proj-title">' + esc(p.title) + '</h3>' +
        (p.dates ? '<span class="proj-when">' + esc(p.dates) + '</span>' : '') + '</div>' +
      '<p class="proj-sum">' + esc(p.summary) + '</p>' +
      tech(p.tech, 'p') +
      '<ul class="proj-links">' + p.items.map((it) =>
        '<li><a class="go" ' + attrs(it.href) + '><span>' + esc(label(it, p.title)) + newTab(it.href) + '</span><span class="arr">' + icon(it.href) + '</span></a></li>'
      ).join('') + '</ul>' +
    '</article>';
  }

  function moreRow(p) {
    return '<div class="row rv" id="p-' + esc(p.id) + '">' +
      '<h4 class="row-t">' + esc(p.title) + '</h4>' +
      '<span class="row-when">' + esc(p.dates || '') + '</span>' +
      '<p class="row-sum">' + esc(p.summary) + '</p>' +
      '<div class="row-acts">' + p.items.map((it) =>
        '<a class="chip" ' + attrs(it.href) + '>' + esc(it.title === p.title ? 'Open' : it.title) + (isExt(it.href) ? OUT : '') +
        '<span class="vh"> ' + esc(p.title) + '</span>' + newTab(it.href) + '</a>'
      ).join('') + '</div>' +
    '</div>';
  }

  function writing(w) {
    const it = w.items[0];
    return '<a class="row row-link rv" ' + attrs(it.href) + '>' +
      '<span class="row-t">' + esc(w.title) + '</span>' +
      '<span class="row-sum">' + esc(w.summary) + '</span>' +
      '<span class="arr">' + icon(it.href) + '</span>' + newTab(it.href) +
    '</a>';
  }

  function render() {
    $$('[data-person]').forEach((el) => {
      const v = P.person[el.dataset.person];
      if (v) el.textContent = v;
    });
    // Projects with a full page of their own lead; the rest sit in a quieter list.
    const featured = P.projects.filter((p) => p.items.some((i) => i.maximize));
    const more = P.projects.filter((p) => !featured.includes(p));
    $('#workList').innerHTML = P.work.map(role).join('');
    $('#projectList').innerHTML = featured.map(project).join('');
    $('#moreList').innerHTML = more.map(moreRow).join('');
    $('#writingList').innerHTML = P.writing.map(writing).join('');
    $('#personLinks').innerHTML = P.person.links.map((l, i) =>
      '<li class="rv" style="--d:' + (i * 0.08) + 's"><a ' + attrs(l.href) + '><span>' + esc(l.label) + newTab(l.href) + '</span><span class="arr">' + icon(l.href) + '</span></a></li>'
    ).join('');
    $('#door').classList.add('rv');
  }

  if (P) render();

  /* ---------- Reveal on scroll ---------- */
  function reveal() {
    const items = $$('.rv');
    if (root.classList.contains('static') || !('IntersectionObserver' in window)) { items.forEach((el) => el.classList.add('in')); return; }
    const io = new IntersectionObserver((entries) => {
      entries.forEach((e) => { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); } });
    }, { rootMargin: '0px 0px -8% 0px', threshold: 0.08 });
    items.forEach((el) => io.observe(el));
  }

  /* ---------- Pointer light on cards ---------- */
  document.addEventListener('pointermove', (e) => {
    const card = e.target.closest && e.target.closest('.tile, .proj, .links a, .door');
    if (!card) return;
    const r = card.getBoundingClientRect();
    card.style.setProperty('--mx', (e.clientX - r.left) + 'px');
    card.style.setProperty('--my', (e.clientY - r.top) + 'px');
  }, { passive: true });

  /* ---------- Nav ---------- */
  const nav = $('#nav');
  const ind = $('#navInd');
  const navLinks = $$('.nav-links a');
  function setActive(id) {
    let on = null;
    navLinks.forEach((a) => { const hit = a.dataset.go === id; a.classList.toggle('on', hit); if (hit) on = a; });
    if (on) { ind.style.opacity = 1; ind.style.width = on.offsetWidth + 'px'; ind.style.transform = 'translateX(' + on.offsetLeft + 'px)'; }
    else ind.style.opacity = 0;
  }
  function navState() {
    const isStatic = root.classList.contains('static');
    nav.classList.toggle('on', scrollY > innerHeight * (isStatic ? 0.6 : 0.9));
    // The section whose heading has passed the upper part of the screen is the current one.
    let current = null;
    ['work', 'projects', 'writing', 'elsewhere'].forEach((id) => {
      const head = $('#' + id + ' .sec-head');
      if (head && head.getBoundingClientRect().top < innerHeight * 0.4) current = id;
    });
    setActive(current);
  }
  let navRaf = 0;
  window.addEventListener('scroll', () => { if (!navRaf) navRaf = requestAnimationFrame(() => { navRaf = 0; navState(); }); }, { passive: true });
  window.addEventListener('resize', navState);

  /* ---------- Motion ---------- */
  let lenis = null;
  const cam = $('#heroCam');
  const frame = $('#heroFrame');
  const stage = $('#heroStage');

  function towardCentre(axis) {
    const s = stage.getBoundingClientRect();
    const f = frame.getBoundingClientRect();
    return axis === 'x'
      ? s.width / 2 - (f.left - s.left + MONITOR[0] * f.width)
      : s.height / 2 - (f.top - s.top + MONITOR[1] * f.height);
  }

  function motion() {
    if (root.classList.contains('static')) return;
    if (!window.gsap || !window.ScrollTrigger) { root.classList.add('static'); return; }
    gsap.registerPlugin(ScrollTrigger);
    if (window.Lenis) {
      lenis = new Lenis({ lerp: 0.09, wheelMultiplier: 0.95, smoothWheel: true, anchors: false });
      lenis.on('scroll', ScrollTrigger.update);
      gsap.ticker.add((t) => lenis.raf(t * 1000));
      gsap.ticker.lagSmoothing(0);
    }
    // Scale grows exponentially, so the push feels like a steady walk toward the desk
    // rather than a slow start and a lurch. By three quarters, the monitor's black screen fills the view.
    const ZOOM = 12;
    const steady = (p) => (Math.pow(ZOOM, p) - 1) / (ZOOM - 1);
    gsap.timeline({
      defaults: { ease: 'none' },
      scrollTrigger: { trigger: '.hero', start: 'top top', end: 'bottom bottom', scrub: 0.5, invalidateOnRefresh: true }
    })
      .to(cam, { scale: ZOOM, ease: steady, duration: 1 }, 0)
      .to(cam, { x: () => towardCentre('x'), y: () => towardCentre('y'), ease: 'sine.inOut', duration: 0.8 }, 0)
      .to('#heroCopy', { autoAlpha: 0, y: -48, duration: 0.24 }, 0)
      .to('.scroll-hint', { autoAlpha: 0, duration: 0.12 }, 0)
      .to('.scrim', { opacity: 0, duration: 0.4 }, 0)
      .to('#heroFade', { opacity: 1, duration: 0.2 }, 0.72)
      .to('#heroCaret', { autoAlpha: 1, duration: 0.12 }, 0.82);
    if (document.fonts) document.fonts.ready.then(() => ScrollTrigger.refresh());
    window.roomCamera.parallax(frame);
  }

  function scrollToId(id) {
    const el = id === 'top' ? 0 : document.getElementById(id);
    if (el === null) return;
    if (lenis) lenis.scrollTo(el, { duration: 1.4 });
    else if (el === 0) scrollTo({ top: 0, behavior: root.classList.contains('static') ? 'auto' : 'smooth' });
    else el.scrollIntoView({ behavior: root.classList.contains('static') ? 'auto' : 'smooth' });
  }
  $$('.nav a, .hero-actions a[href^="#"]').forEach((a) => {
    a.addEventListener('click', (e) => {
      const id = a.getAttribute('href').slice(1);
      e.preventDefault();
      scrollToId(id);
      history.replaceState(null, '', id === 'top' ? location.pathname : '#' + id);
    });
  });

  /* ---------- Entering the room ---------- */
  $('#enter').addEventListener('click', (e) => {
    if (!window.roomCamera.plainClick(e)) return;
    e.preventDefault();
    body.classList.add('leaving');
    if (lenis) lenis.stop();
    window.roomCamera.push({ cam, veil: $('#veil'), point: MONITOR, scale: 1.8, duration: 950, href: e.currentTarget.getAttribute('href') });
  });
  window.addEventListener('pageshow', (e) => {
    if (!e.persisted) return;
    body.classList.remove('leaving');
    if (lenis) lenis.start();
  });

  /* ---------- Coming back ---------- */
  // Leaving for the room or a showcase and coming back, by the Back button or by a
  // "back to asmit.space" link, lands where the visitor left off. The index is drawn
  // by script, so the browser's own restore runs before the page has its height;
  // this one runs after. A first visit and a link with a #section start as usual.
  const POS_KEY = 'asmit.home.scrollY';
  if ('scrollRestoration' in history) history.scrollRestoration = 'manual';
  const savePosition = () => { try { sessionStorage.setItem(POS_KEY, String(Math.round(scrollY))); } catch (e) { /* private mode */ } };
  window.addEventListener('pagehide', savePosition);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') savePosition(); });

  function restorePosition() {
    if (location.hash) return;
    let y = 0;
    try { y = Number(sessionStorage.getItem(POS_KEY)) || 0; } catch (e) { return; }
    if (y <= 0) return;
    const nav = performance.getEntriesByType('navigation')[0];
    let fromThisSite = false;
    try { fromThisSite = !!document.referrer && new URL(document.referrer).origin === location.origin; } catch (e) { /* no referrer */ }
    if (!(fromThisSite || (nav && nav.type !== 'navigate'))) return;
    const go = () => {
      if (window.ScrollTrigger) ScrollTrigger.refresh();
      if (lenis) lenis.scrollTo(y, { immediate: true, force: true });
      else scrollTo(0, y);
    };
    go();
    // Fonts and pictures can still change the page's height; settle once more unless the visitor has moved.
    let moved = false;
    ['wheel', 'touchstart', 'keydown', 'pointerdown'].forEach((type) => addEventListener(type, () => { moved = true; }, { once: true, passive: true }));
    addEventListener('load', () => { if (!moved) go(); }, { once: true });
  }

  /* ---------- Start ---------- */
  motion();
  restorePosition();
  reveal();
  navState();
  // The copy shows at once; the room fades in when its picture has arrived.
  requestAnimationFrame(() => body.classList.add('ready'));
  const img = $('img', cam);
  const lit = () => body.classList.add('lit');
  if (img.complete) lit();
  else { img.addEventListener('load', lit, { once: true }); img.addEventListener('error', lit, { once: true }); }
})();
