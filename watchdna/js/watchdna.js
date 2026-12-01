/* WatchDNA showcase: the hero dial, the locator, the backend walk, the phone, and the scroll. */
(function () {
  'use strict';

  const root = document.documentElement;
  const isStatic = root.classList.contains('static');
  const { BRANDS, store } = window.WD;
  const $ = (s, el) => (el || document).querySelector(s);
  const $$ = (s, el) => Array.from((el || document).querySelectorAll(s));
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  let lenis = null;

  /* ---------- Hero: a watch whose dial is the dealer map ---------- */
  function buildDial() {
    const el = $('#heroDial');
    const C = 260, R = 196, s = .48;
    const ticks = Array.from({ length: 60 }, (_, i) => {
      const a = i * 6 * Math.PI / 180, big = i % 5 === 0;
      const r0 = big ? 220 : 225, r1 = 233;
      return `<line x1="${(C + r0 * Math.sin(a)).toFixed(1)}" y1="${(C - r0 * Math.cos(a)).toFixed(1)}" x2="${(C + r1 * Math.sin(a)).toFixed(1)}" y2="${(C - r1 * Math.cos(a)).toFixed(1)}" stroke-width="${big ? 2.6 : 1.1}"/>`;
    }).join('');
    // Hour batons sit on the dial's edge, over the map.
    const batons = Array.from({ length: 12 }, (_, i) => {
      const a = i * 30 * Math.PI / 180, r0 = i % 3 === 0 ? 166 : 176, r1 = 190;
      return `<line x1="${(C + r0 * Math.sin(a)).toFixed(1)}" y1="${(C - r0 * Math.cos(a)).toFixed(1)}" x2="${(C + r1 * Math.sin(a)).toFixed(1)}" y2="${(C - r1 * Math.cos(a)).toFixed(1)}"/>`;
    }).join('');
    const tx = C - 540 * s, ty = C - 310 * s;
    const pins = store.dealers.map((d) => `<g class="dial-pin"><path transform="translate(${(tx + d.x * s - 7.5).toFixed(1)} ${(ty + d.y * s - 20).toFixed(1)}) scale(.62)" d="M12 31C12 31 2 19.6 2 12a10 10 0 0 1 20 0c0 7.6-10 19-10 19Z" fill="#BEA877" stroke="#7B673B" stroke-width="1.6"/></g>`).join('');
    el.innerHTML = `<svg viewBox="0 0 520 520" aria-hidden="true">
      <defs>
        <radialGradient id="dCase" cx="38%" cy="30%" r="80%"><stop offset="0" stop-color="#3A362E"/><stop offset=".55" stop-color="#14130F"/><stop offset="1" stop-color="#050504"/></radialGradient>
        <linearGradient id="dBezel" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#E4D6AE"/><stop offset=".45" stop-color="#A8925F"/><stop offset=".7" stop-color="#6E5C33"/><stop offset="1" stop-color="#CDBB8C"/></linearGradient>
        <radialGradient id="dVig" cx="50%" cy="50%" r="50%"><stop offset=".62" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#1A160C" stop-opacity=".42"/></radialGradient>
        <linearGradient id="dGlass" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".22"/><stop offset=".5" stop-color="#fff" stop-opacity="0"/></linearGradient>
        <clipPath id="dFace"><circle cx="${C}" cy="${C}" r="${R}"/></clipPath>
      </defs>
      <circle cx="${C}" cy="${C}" r="258" fill="url(#dCase)"/>
      <circle cx="${C}" cy="${C}" r="244" fill="none" stroke="url(#dBezel)" stroke-width="14"/>
      <circle cx="${C}" cy="${C}" r="236" fill="#0B0A08"/>
      <g stroke="#BEA877">${ticks}</g>
      <g clip-path="url(#dFace)">
        <g transform="translate(${tx} ${ty}) scale(${s})" class="dial-map">${window.WD.geoMarkup()}</g>
        ${pins}
        <circle cx="${C}" cy="${C}" r="${R}" fill="url(#dVig)"/>
      </g>
      <circle cx="${C}" cy="${C}" r="${R}" fill="none" stroke="#7B673B" stroke-width="2"/>
      <g stroke="#121212" stroke-width="5" stroke-linecap="round">${batons}</g>
      <g id="dHour"><path d="M${C - 6} ${C + 18}L${C - 4.5} ${C - 104}L${C} ${C - 114}L${C + 4.5} ${C - 104}L${C + 6} ${C + 18}Z" fill="#121212" stroke="#BEA877" stroke-width="1.4"/></g>
      <g id="dMin"><path d="M${C - 4.5} ${C + 22}L${C - 3} ${C - 164}L${C} ${C - 174}L${C + 3} ${C - 164}L${C + 4.5} ${C + 22}Z" fill="#121212" stroke="#BEA877" stroke-width="1.4"/></g>
      <g id="dSec"><line x1="${C}" y1="${C + 38}" x2="${C}" y2="${C - 182}" stroke="#A8925F" stroke-width="1.8"/><circle cx="${C}" cy="${C + 30}" r="6" fill="#A8925F"/></g>
      <circle cx="${C}" cy="${C}" r="8" fill="#BEA877" stroke="#121212" stroke-width="2"/>
      <ellipse cx="${C - 40}" cy="${C - 110}" rx="170" ry="96" fill="url(#dGlass)" clip-path="url(#dFace)"/>
    </svg>`;

    // The hands keep local time. The second hand sweeps, as on a mechanical movement.
    const hour = $('#dHour'), min = $('#dMin'), sec = $('#dSec');
    const set = () => {
      const n = new Date(), ms = n.getSeconds() + n.getMilliseconds() / 1000, m = n.getMinutes() + ms / 60, h = (n.getHours() % 12) + m / 60;
      hour.setAttribute('transform', `rotate(${(h * 30).toFixed(2)} ${C} ${C})`);
      min.setAttribute('transform', `rotate(${(m * 6).toFixed(2)} ${C} ${C})`);
      sec.setAttribute('transform', `rotate(${(ms * 6).toFixed(2)} ${C} ${C})`);
    };
    set();
    if (isStatic) { setInterval(set, 1000); return; }
    const tick = () => { set(); requestAnimationFrame(tick); };
    requestAnimationFrame(tick);
    if (window.gsap) gsap.from('.dial-pin', { y: -26, opacity: 0, duration: .7, ease: 'bounce.out', stagger: { each: .05, from: 'random' }, delay: .5 });
  }

  /* ---------- The locator ---------- */
  function buildLocator() {
    const chipsEl = $('#locChips'), list = $('#locList'), count = $('#locCount'), query = $('#locQuery'), clear = $('#locClear');
    const picked = new Set();
    let q = '';
    chipsEl.innerHTML = BRANDS.map((b) => `<button type="button" class="chip" aria-pressed="false" data-brand="${b}">${b}</button>`).join('');

    // A dealer must carry every chosen brand, so two chips narrow the map rather than widen it.
    const match = (d) => {
      for (const b of picked) if (!d.brands.includes(b)) return false;
      if (!q) return true;
      return d.name.toLowerCase().includes(q) || d.city.toLowerCase().includes(q);
    };

    const map = window.WD.createMap($('#locMap'), {
      interactive: true,
      view: { cx: 500, cy: 320, z: 1 },
      onSelect: (id) => {
        $$('.loc-card', list).forEach((c) => {
          const on = +c.dataset.id === id;
          c.setAttribute('aria-pressed', on);
          if (on) list.scrollTo({ top: c.offsetTop - list.offsetTop - 8, behavior: isStatic ? 'auto' : 'smooth' });
        });
      }
    });

    function renderList() {
      const ds = store.dealers.filter((d) => d.live && match(d));
      count.innerHTML = `<b>${ds.length}</b> ${ds.length === 1 ? 'store' : 'stores'}${picked.size || q ? ' match' : ' on the map'}`;
      list.innerHTML = ds.length
        ? ds.map((d) => `<li><button type="button" class="loc-card" data-id="${d.id}" aria-pressed="${d.id === map.selected}"><b>${esc(d.name)}</b><span>${esc(d.addr)}, ${esc(d.city)}</span><em>${d.brands.map(esc).join(' · ')}</em></button></li>`).join('')
        : `<li class="loc-empty">No dealer carries all of these brands${q ? ' here' : ''}. Clear a filter to see more.</li>`;
      clear.hidden = !(picked.size || q);
    }

    function refresh(fit) {
      map.setFilter(match);
      renderList();
      if (!fit) return;
      if (picked.size || q) map.fitVisible();
      else map.flyTo(map.home, 700);
    }

    chipsEl.addEventListener('click', (e) => {
      const b = e.target.closest('.chip');
      if (!b) return;
      const name = b.dataset.brand, on = !picked.has(name);
      on ? picked.add(name) : picked.delete(name);
      b.setAttribute('aria-pressed', on);
      refresh(true);
    });
    let typing = 0;
    query.addEventListener('input', () => {
      q = query.value.trim().toLowerCase();
      map.setFilter(match);
      renderList();
      clearTimeout(typing);
      typing = setTimeout(() => refresh(true), 260);
    });
    clear.addEventListener('click', () => {
      picked.clear(); q = ''; query.value = '';
      $$('.chip', chipsEl).forEach((c) => c.setAttribute('aria-pressed', 'false'));
      refresh(true);
    });
    list.addEventListener('click', (e) => {
      const c = e.target.closest('.loc-card');
      if (c) map.select(+c.dataset.id, true);
    });

    // An edit in the admin console lands here.
    store.subscribe(() => refresh(false));
    refresh(false);
  }

  /* ---------- Backend walk ---------- */
  const STEPS = [
    {
      on: ['clients', 'rest'], k: 'Node.js and REST', title: 'One backend under all of it.',
      text: 'I set up the backend from scratch on Node.js: the database schema, the REST endpoints, and the auth around them. The app reuses the same auth, security and data layers.'
    },
    {
      on: ['security'], k: 'Security middleware', title: 'Security before the routes.',
      text: 'I set up security middleware on the backend. In this sketch it sits in front of the routes, so a handler only sees requests that made it through.'
    },
    {
      on: ['jwt'], k: 'JWT and roles', title: 'The token says who. The route says which roles.',
      text: 'JWT authentication with role-based access. In this sketch, the token carries the role, and each route names the roles it allows. This is the check the console above acts out.',
      code: `<span class="c">// Illustrative. Verify the token, then check the role.</span>
<span class="k">const</span> <span class="f">requireRole</span> = (...roles) => (req, res, next) => {
  <span class="k">try</span> {
    <span class="k">const</span> token = req.get(<span class="s">'Authorization'</span>)?.slice(<span class="n">7</span>);
    <span class="k">const</span> user = jwt.verify(token, process.env.JWT_SECRET);
    <span class="k">if</span> (!roles.includes(user.role)) <span class="k">return</span> res.sendStatus(<span class="n">403</span>);
    req.user = user;
    next();
  } <span class="k">catch</span> {
    res.sendStatus(<span class="n">401</span>);
  }
};

router.patch(<span class="s">'/dealers/:id'</span>,
  requireRole(<span class="s">'admin'</span>, <span class="s">'editor'</span>), update);`
    },
    {
      on: ['cache'], k: 'Caching', title: 'Ask the database less often.',
      text: 'I added caching to the API, so a repeated read does not have to go back to the database every time.',
      code: `<span class="c">// Illustrative. Serve a fresh copy, or load and keep one.</span>
<span class="k">const</span> cache = <span class="k">new</span> Map();

<span class="k">async function</span> <span class="f">cached</span>(key, ttlMs, load) {
  <span class="k">const</span> hit = cache.get(key);
  <span class="k">if</span> (hit && hit.expires > Date.now()) <span class="k">return</span> hit.value;
  <span class="k">const</span> value = <span class="k">await</span> load();
  cache.set(key, { value, expires: Date.now() + ttlMs });
  <span class="k">return</span> value;
}`
    },
    {
      on: ['db'], k: 'PostgreSQL', title: 'Indexes first. Then rewrite the query.',
      text: 'I set up the database schema in PostgreSQL, then tuned it with database indexes and query rewrites.',
      code: `<span class="c">-- Illustrative. Filter by brand without scanning every row.</span>
<span class="k">CREATE INDEX</span> <span class="k">ON</span> dealer_brands (brand_id, dealer_id);

<span class="k">SELECT</span> d.id, d.name, d.lat, d.lng
<span class="k">FROM</span> dealers d
<span class="k">WHERE EXISTS</span> (
  <span class="k">SELECT</span> <span class="n">1</span> <span class="k">FROM</span> dealer_brands b
  <span class="k">WHERE</span> b.dealer_id = d.id <span class="k">AND</span> b.brand_id = $1
);`
    },
    {
      on: ['health', 'pipe'], k: 'Health checks and alerts', title: 'Hear about it before a customer does.',
      text: 'Health checks watch the system, and failure alerts go out when an endpoint or a pipeline step breaks, so it gets seen and fixed right away.',
      code: `<span class="c">// Illustrative. A failing check raises an alert.</span>
app.get(<span class="s">'/health'</span>, <span class="k">async</span> (req, res) => {
  <span class="k">try</span> {
    <span class="k">await</span> db.query(<span class="s">'SELECT 1'</span>);
    res.json({ ok: <span class="k">true</span> });
  } <span class="k">catch</span> (err) {
    alert(<span class="s">'database unreachable'</span>, err);
    res.status(<span class="n">503</span>).json({ ok: <span class="k">false</span> });
  }
});`
    }
  ];

  function buildWalk() {
    const stack = $('#stack');
    const L = (id, name, sub) => `<div class="ly" data-ly="${id}">${name}${sub ? `<small>${sub}</small>` : ''}</div>`;
    stack.innerHTML = `<span class="req"></span>
      <div class="ly-row">${L('clients', 'Store locator')}${L('clients', 'Admin console')}${L('clients', 'iOS and Android app')}</div>
      ${L('security', 'Security middleware', 'around the API')}
      ${L('jwt', 'JWT authentication', 'role-based access')}
      ${L('rest', 'REST endpoints', 'Node.js')}
      ${L('cache', 'Cache', 'repeat reads')}
      ${L('db', 'PostgreSQL', 'schema, indexes, tuned queries')}
      <div class="ly-pair">${L('health', 'Health checks and failure alerts', 'watching all of it')}<div class="ly ly-side" data-ly="pipe">Python pipeline</div></div>`;
    const steps = $('#walkSteps');
    steps.innerHTML = STEPS.map((s, i) => `<li data-i="${i}"><article class="wcard">
      <p class="wcard-k">${String(i + 1).padStart(2, '0')} · ${s.k}</p>
      <h3>${s.title}</h3><p>${s.text}</p>
      ${s.code ? `<pre class="code" aria-label="Illustrative code">${s.code}</pre>` : ''}
    </article></li>`).join('');

    const req = $('.req', stack);
    function activate(i) {
      $$('#walkSteps > li').forEach((li) => li.classList.toggle('on', +li.dataset.i === i));
      const on = STEPS[i].on;
      $$('.ly', stack).forEach((l) => l.classList.toggle('on', on.includes(l.dataset.ly)));
      // The request dot travels down the spine to the deepest layer this step lights.
      const targets = $$('.ly.on', stack);
      const t = targets[targets.length - 1];
      if (t) {
        const top = t.getBoundingClientRect().top - stack.getBoundingClientRect().top + t.offsetHeight / 2;
        req.style.transform = `translateY(${top.toFixed(0)}px)`;
      }
    }
    activate(0);
    if (!('IntersectionObserver' in window)) return;
    const io = new IntersectionObserver((es) => {
      es.forEach((e) => { if (e.isIntersecting) activate(+e.target.dataset.i); });
    }, { rootMargin: '-45% 0px -45% 0px' });
    $$('#walkSteps > li').forEach((li) => io.observe(li));
  }

  /* ---------- The app ---------- */
  function buildPhone() {
    const box = $('#phoneBox');
    const near = [6, 8, 10, 7, 9];
    box.innerHTML = `<div class="phone" role="group" aria-label="Recreated iPhone screen of the WatchDNA app, with sample data: a dealer map and a list of nearby dealers.">
      <div class="screen">
        <div class="island"></div>
        <div class="status"><span>9:41</span><svg width="68" height="12" viewBox="0 0 68 12" aria-hidden="true"><rect x="0" y="7" width="3" height="5" rx="1" fill="#121212"/><rect x="5" y="5" width="3" height="7" rx="1" fill="#121212"/><rect x="10" y="3" width="3" height="9" rx="1" fill="#121212"/><rect x="15" y="1" width="3" height="11" rx="1" fill="#121212"/><rect x="42" y="1" width="22" height="11" rx="3" fill="none" stroke="#121212" stroke-width="1.2"/><rect x="44" y="3" width="16" height="7" rx="1.5" fill="#121212"/></svg></div>
        <div class="app-head"><small>WatchDNA</small><b>Find a dealer</b>
          <div class="app-search"><svg viewBox="0 0 20 20" width="15" height="15" aria-hidden="true"><circle cx="8.5" cy="8.5" r="5.5" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="m13 13 4 4" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>Calder</div></div>
        <div class="map app-map" id="appMap"><svg class="map-svg"></svg><div class="map-labels"></div><div class="map-pins"></div></div>
        <div class="sheet"><h5>Near Calder</h5><ul id="appList"></ul></div>
        <div class="detail" id="appDetail"></div>
        <div class="home-bar"></div>
      </div>
    </div>`;
    const phoneMap = window.WD.createMap($('#appMap'), { interactive: false, view: { cx: 444, cy: 306, z: 3.4 } });
    const appList = $('#appList'), detail = $('#appDetail');
    const renderList = () => {
      appList.innerHTML = near.map((id) => store.get(id)).filter((d) => d.live).slice(0, 4)
        .map((d) => `<li><button type="button" data-id="${d.id}"><div><b>${esc(d.name)}</b><span>${esc(d.addr)}</span></div><i aria-hidden="true">›</i></button></li>`).join('');
    };
    renderList();
    store.subscribe(() => { renderList(); phoneMap.setFilter(() => true); });

    appList.addEventListener('click', (e) => {
      const b = e.target.closest('button[data-id]');
      if (!b) return;
      const d = store.get(+b.dataset.id);
      detail.innerHTML = `<button type="button" class="detail-back"><svg viewBox="0 0 16 16" width="15" height="15" aria-hidden="true"><path d="M10 3 5 8l5 5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>Dealers</button>
        <div class="detail-hero map" id="detailMap"><svg class="map-svg"></svg><div class="map-labels"></div><div class="map-pins"></div></div>
        <div class="detail-body"><small>Authorized dealer</small><h5>${esc(d.name)}</h5><p>${esc(d.addr)}, ${esc(d.city)}</p>
        <p class="detail-k">Brands carried</p><div class="detail-tags">${d.brands.map((x) => `<span>${esc(x)}</span>`).join('')}</div>
        <div class="detail-cta" aria-hidden="true"><span>Directions</span><span>Call</span></div></div>`;
      window.WD.createMap($('#detailMap'), { interactive: false, view: { cx: d.x, cy: d.y, z: 4.2 } }).setFilter((x) => x.id === d.id);
      detail.classList.add('open');
      $('.detail-back', detail).focus({ preventScroll: true });
    });
    detail.addEventListener('click', (e) => {
      if (!e.target.closest('.detail-back')) return;
      detail.classList.remove('open');
      const first = $('button', appList);
      if (first) first.focus({ preventScroll: true });
    });

    // Scale the 414 by 868 phone to the room it has.
    const fit = () => {
      const narrow = innerWidth <= 860;
      const k = narrow ? Math.min((innerWidth - 48) / 414, 620 / 868) : Math.min((innerHeight * .8) / 868, .86);
      box.style.setProperty('--k', k.toFixed(4));
    };
    fit();
    addEventListener('resize', fit);
  }

  function lightReview() {
    const items = $$('#reviewSteps li');
    if (isStatic || !('IntersectionObserver' in window)) { items.forEach((li) => li.classList.add('lit')); return; }
    const io = new IntersectionObserver((es) => {
      if (!es.some((e) => e.isIntersecting)) return;
      io.disconnect();
      items.forEach((li, i) => setTimeout(() => li.classList.add('lit'), 350 + i * 520));
    }, { threshold: .5 });
    io.observe($('#reviewSteps'));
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
    const ids = ['top', 'locator', 'console', 'pipeline', 'backend', 'app', 'impact'];
    const update = () => {
      const y = innerHeight * .4;
      let cur = null;
      ids.forEach((id) => { const s = document.getElementById(id); if (s && s.getBoundingClientRect().top <= y) cur = id; });
      if (cur === 'impact') cur = 'app';
      move(links.find((l) => l.dataset.go === cur) || null);
    };
    addEventListener('scroll', update, { passive: true });
    addEventListener('resize', update);
    update();
    links.forEach((l) => l.addEventListener('click', (e) => {
      if (!lenis) return;
      e.preventDefault();
      lenis.scrollTo('#' + l.dataset.go, { offset: l.dataset.go === 'locator' ? 0 : -10, duration: 1.4 });
    }));
    const hint = $('.scroll-hint');
    if (hint) hint.addEventListener('click', (e) => { if (!lenis) return; e.preventDefault(); lenis.scrollTo('#locator', { duration: 1.4 }); });
  }

  /* ---------- Scroll ---------- */
  function startScroll() {
    if (isStatic || !window.gsap || !window.ScrollTrigger) return;
    gsap.registerPlugin(ScrollTrigger);
    if (window.Lenis) {
      lenis = new Lenis({ lerp: .09, wheelMultiplier: .95, smoothWheel: true, syncTouch: false });
      lenis.on('scroll', ScrollTrigger.update);
      gsap.ticker.add((t) => lenis.raf(t * 1000));
      gsap.ticker.lagSmoothing(0);
    }

    // The hero eases away as the locator rises to meet the reader.
    gsap.to('.hero-grid', { yPercent: -10, opacity: .25, ease: 'none', scrollTrigger: { trigger: '.s-hero', start: 'top top', end: 'bottom top', scrub: true } });
    gsap.fromTo('#locFrame', { rotateX: 24, scale: .9, y: 30 }, { rotateX: 0, scale: 1, y: 0, ease: 'none', scrollTrigger: { trigger: '.frame-stage', start: 'top bottom', end: 'top 22%', scrub: true } });

    // Headings and panels rise in once.
    $$('.sec-head').forEach((h) => {
      gsap.from(h.children, { y: 34, opacity: 0, duration: 1, ease: 'power3.out', stagger: .09, scrollTrigger: { trigger: h, start: 'top 82%', once: true } });
    });
    $$('.console, .pipe, .impact, .app-grid, .code-card').forEach((p) => {
      gsap.from(p, { y: 50, opacity: 0, duration: 1.1, ease: 'power3.out', scrollTrigger: { trigger: p, start: 'top 88%', once: true } });
    });
    $$('.impact-list li').forEach((li, i) => {
      gsap.from(li, { x: 26, opacity: 0, duration: .9, ease: 'power3.out', delay: i * .08, scrollTrigger: { trigger: li, start: 'top 90%', once: true } });
    });

    // Intro
    gsap.from('.hero-copy > *', { y: 30, opacity: 0, duration: 1.1, ease: 'power3.out', stagger: .08, delay: .1 });
    gsap.from('.hero-dial', { scale: .92, opacity: 0, rotate: -8, duration: 1.4, ease: 'power3.out', delay: .2 });

    addEventListener('load', () => ScrollTrigger.refresh());
    if (document.fonts) document.fonts.ready.then(() => ScrollTrigger.refresh());
  }

  function boot() {
    buildDial();
    buildLocator();
    window.WD.initConsole();
    window.WD.initPipeline();
    buildWalk();
    buildPhone();
    lightReview();
    startScroll();
    buildNav();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
