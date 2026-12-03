/* The page around the app: talks to the app iframe, fits the phone to the
   window, runs the tabs, the time-of-night slider and the keyboard shortcuts,
   and draws the Ask agent's answers. */
(function () {
  'use strict';
  var BZ = window.BZ, $ = BZ.$, $$ = BZ.$$;

  var frame = $('#app-frame');
  var body = document.body;
  var mobile = window.matchMedia('(max-width: 760px)');

  // ---------- Bridge to the app ----------
  // Same origin, so postMessage is checked against our own origin and the frame.

  var app = (BZ.app = { ready: false, state: null, subs: [] });

  BZ.send = function (msg) {
    if (!frame.contentWindow) return;
    msg.target = 'bizzi-app';
    frame.contentWindow.postMessage(msg, location.origin);
  };
  BZ.onState = function (fn) { app.subs.push(fn); if (app.state) fn(app.state, null); };

  // Show a venue on the phone; on a phone-width screen, switch to the app view first.
  BZ.focusVenue = function (id, hour) {
    if (hour != null) BZ.send({ type: 'setHour', hour: Math.max(20, Math.min(27, Math.round(hour * 2) / 2)) });
    BZ.send({ type: 'focusVenue', id: id });
    if (mobile.matches) setView('app');
  };

  function normalize(m) {
    if (!Array.isArray(m.venues)) return null;
    var hour = Math.max(20, Math.min(27, Math.round(+m.hour || 22)));
    return {
      hour: hour,
      tab: m.tab,
      origin: m.origin && isFinite(m.origin.lat) ? m.origin : { lat: 40.7236, lng: -73.9868 },
      venues: m.venues.filter(function (v) { return v && v.id && v.name && isFinite(v.lat) && isFinite(v.lng); }).map(function (v) {
        return Object.assign({ fillPercent: 0, level: 'quiet', trend: 'steady', nowPlaying: '', price: 2, forecast: [], about: '', hours: '' }, v);
      })
    };
  }

  window.addEventListener('message', function (e) {
    if (e.origin !== location.origin || e.source !== frame.contentWindow) return;
    var m = e.data;
    if (!m || m.source !== 'bizzi-app') return;
    if (m.type === 'ready') {
      markReady();
      BZ.send({ type: 'requestState' });
    } else if (m.type === 'state') {
      var s = normalize(m);
      if (!s) return;
      clearInterval(asking);
      markReady();
      var prev = app.state;
      app.state = s;
      app.subs.forEach(function (fn) { fn(s, prev); });
    }
  });

  var bootTimer = setTimeout(function () {
    $('#boot-sub').textContent = 'Still loading. The app is a full build, so the first load takes a moment.';
  }, 9000);
  // The app may say "ready" before this script runs (fonts can hold it up), so
  // keep asking for state until an answer arrives.
  var asking = setInterval(function () { BZ.send({ type: 'requestState' }); }, 1200);
  frame.addEventListener('load', function () { BZ.send({ type: 'requestState' }); });
  function markReady() {
    if (app.ready) return;
    app.ready = true;
    clearTimeout(bootTimer);
    $('#phone').classList.add('ready');
    $('#boot').setAttribute('aria-hidden', 'true');
    $('#hour').disabled = false;
  }

  // ---------- Fit the phone to the window ----------

  function fit() {
    var k;
    if (mobile.matches) {
      k = Math.min((window.innerWidth - 16) / 390, (window.innerHeight - 52 - 18) / 844);
    } else {
      var label = 2 * 26 + 28; // label, hint and padding around the phone
      k = Math.min(1, (window.innerHeight - label) / 868);
    }
    document.documentElement.style.setProperty('--k', Math.max(0.4, k).toFixed(4));
  }
  window.addEventListener('resize', fit);
  fit();

  // ---------- View switch (phone width) ----------

  function setView(v) {
    body.dataset.view = v;
    $$('.switch button').forEach(function (b) { b.setAttribute('aria-pressed', String(b.dataset.view === v)); });
    if (mobile.matches) window.scrollTo(0, 0);
    if (v === 'agents') moveLens();
  }
  $$('.switch button').forEach(function (b) { b.addEventListener('click', function () { setView(b.dataset.view); }); });

  // ---------- Time of night ----------

  var range = $('#hour'), out = $('#hour-out');
  function showHour(h) {
    range.value = h;
    range.style.setProperty('--p', ((h - 20) / 7 * 100).toFixed(2) + '%');
    out.textContent = BZ.fmtHour(h);
    range.setAttribute('aria-valuetext', BZ.fmtHour(h));
  }
  range.addEventListener('input', function () {
    var h = +range.value;
    showHour(h);
    BZ.send({ type: 'setHour', hour: h });
  });
  BZ.onState(function (s, prev) { if (!prev || prev.hour !== s.hour) showHour(s.hour); });
  showHour(+range.value);

  // The phone's status bar follows the app: its night clock and its light or dark theme.
  BZ.onState(function (s) {
    var h = Math.floor(s.hour) % 12 || 12, m = Math.round((s.hour % 1) * 60);
    document.getElementById('status-time').textContent = h + ':' + (m < 10 ? '0' : '') + m;
    document.getElementById('screen').dataset.theme = s.theme === 'dark' ? 'dark' : 'light';
  });

  // ---------- Tabs (ARIA tabs pattern, automatic activation) ----------

  var tabs = $$('[role="tab"]');
  var lens = $('.tabs .lens');
  BZ.onTab = [];
  function moveLens() {
    var t = tabs.filter(function (x) { return x.getAttribute('aria-selected') === 'true'; })[0];
    if (!t || !t.offsetWidth) return;
    lens.style.width = t.offsetWidth + 'px';
    lens.style.transform = 'translateX(' + (t.offsetLeft - 5) + 'px)';
  }
  function selectTab(t, focus) {
    tabs.forEach(function (x) {
      var on = x === t;
      x.setAttribute('aria-selected', String(on));
      x.tabIndex = on ? 0 : -1;
      $('#' + x.getAttribute('aria-controls')).hidden = !on;
    });
    if (focus) t.focus();
    moveLens();
    BZ.onTab.forEach(function (fn) { fn(t.id); });
  }
  BZ.selectTab = function (id, focus) { selectTab($('#' + id), focus); };
  tabs.forEach(function (t, i) {
    t.addEventListener('click', function () { selectTab(t, false); });
    t.addEventListener('keydown', function (e) {
      var j = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: tabs.length - 1 }[e.key];
      if (j === undefined) return;
      e.preventDefault();
      selectTab(tabs[(j + tabs.length) % tabs.length], true);
    });
  });
  window.addEventListener('resize', moveLens);
  if (document.fonts) document.fonts.ready.then(moveLens);
  moveLens();

  // ---------- Keyboard shortcuts ----------
  // Keys typed inside the app iframe never reach this document, so the app keeps them.

  function typing(el) {
    if (!el) return false;
    if (el.isContentEditable || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT') return true;
    return el.tagName === 'INPUT' && /^(text|search|email|number|password|url|tel)$/i.test(el.type);
  }
  document.addEventListener('keydown', function (e) {
    if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey) return;
    var inField = typing(document.activeElement);
    if (e.key === '/' && !inField) {
      e.preventDefault();
      if (mobile.matches) setView('agents');
      selectTab($('#tab-ask'), false);
      $('#ask-q').focus();
      $('#ask-q').select();
    } else if (/^[123]$/.test(e.key) && !inField) {
      if (mobile.matches) setView('agents');
      selectTab(tabs[+e.key - 1], true);
    }
  });

  // Up and Down move through a list of results; Home and End jump to its ends.
  BZ.roving = function (list, itemSel) {
    list.addEventListener('keydown', function (e) {
      var items = $$(itemSel, list);
      var i = items.indexOf(document.activeElement);
      if (i < 0) return;
      var j = { ArrowDown: i + 1, ArrowUp: i - 1, Home: 0, End: items.length - 1 }[e.key];
      if (j === undefined) return;
      e.preventDefault();
      if (j < 0 && list.dataset.back) { $(list.dataset.back).focus(); return; }
      j = Math.max(0, Math.min(items.length - 1, j));
      items.forEach(function (x, k) { x.tabIndex = k === j ? 0 : -1; });
      items[j].focus();
    });
  };

  // ---------- Ask ----------

  var SAMPLES = [
    'rooftop with a deal after 10',
    'a cheap bar with a deal after 10',
    'quiet cocktail bar near me',
    'dancing in the East Village around midnight',
    'is Webster Hall busy at 1?',
    'live music on the LES, not too packed',
    'something romantic'
  ];
  var input = $('#ask-q'), form = $('#ask-form');
  var traceEl = $('#ask-trace'), answerEl = $('#ask-answer'), resultsEl = $('#ask-results');
  var chips = $('.chips');
  var lastQuery = '';
  traceEl.dataset.empty = 'Waiting for the app’s live data.';
  resultsEl.dataset.back = '#ask-q';

  chips.innerHTML = SAMPLES.map(function (s) { return '<button type="button" class="chip">' + BZ.esc(s) + '</button>'; }).join('');
  $$('.chip', chips).forEach(function (c) {
    c.addEventListener('click', function () { input.value = c.textContent; run(c.textContent); });
  });

  form.addEventListener('submit', function (e) {
    e.preventDefault();
    run(input.value);
  });
  input.addEventListener('keydown', function (e) {
    if (e.key === 'ArrowDown') {
      var first = $('.result', resultsEl);
      if (first) { e.preventDefault(); first.focus(); }
    } else if (e.key === 'Escape' && input.value) {
      // Clear the box, and keep Escape from closing the desktop window around this page.
      e.preventDefault();
      input.value = '';
    }
  });

  function markChip(text) {
    $$('.chip', chips).forEach(function (c) { c.setAttribute('aria-current', String(c.textContent === text)); });
  }

  function run(text, fast) {
    text = String(text || '').trim();
    if (!text) { input.focus(); return; }
    if (!app.state) { answerEl.textContent = 'The app is still loading. Ask again in a moment.'; answerEl.className = 'answer waiting'; return; }
    lastQuery = text;
    markChip(text);
    var res = BZ.ask.answer(text, app.state);
    answerEl.textContent = '';
    answerEl.className = 'answer waiting';
    resultsEl.innerHTML = '';
    BZ.play(traceEl, res.steps, { fast: fast, scroller: traceEl.parentNode }).then(function (done) {
      if (!done) return;
      answerEl.className = 'answer';
      answerEl.textContent = res.summary;
      drawResults(res.results, fast);
    });
  }

  function drawResults(list, fast) {
    resultsEl.innerHTML = list.map(function (r, i) {
      var why = r.matched.map(function (x) { return '<span class="ok">' + BZ.esc(x) + '</span>'; }).join('') +
        r.missed.map(function (x) { return '<span class="miss">' + BZ.esc(x) + '</span>'; }).join('');
      return '<li><button type="button" class="result' + (fast || BZ.reduced ? '' : ' enter') + '" data-id="' + BZ.esc(r.id) + '" tabindex="' + (i ? -1 : 0) + '" style="animation-delay:' + (i * 70) + 'ms">' +
        ring(r.percent, r.name) +
        '<span><span class="r-name">' + BZ.esc(r.name) + '</span>' +
        '<span class="r-meta">' + BZ.typeLabel(r.type) + ' · <b>' + BZ.price(r.price) + '</b> · ' + BZ.esc(r.hood) + '</span>' +
        (why ? '<span class="why">' + why + '</span>' : '') +
        (r.context.length ? '<span class="ctx">' + BZ.esc(r.context.join(' · ')) + '</span>' : '') + '</span>' +
        '<span class="go" aria-hidden="true">Show on the phone ↵</span></button></li>';
    }).join('');
    $$('.result', resultsEl).forEach(function (b) {
      b.setAttribute('aria-label', b.querySelector('.r-name').textContent + '. ' + b.querySelector('.r-meta').textContent + '. Show on the phone.');
      b.addEventListener('click', function () {
        $$('.result', resultsEl).forEach(function (x) { x.classList.toggle('on', x === b); });
        BZ.focusVenue(b.dataset.id);
      });
    });
  }
  BZ.roving(resultsEl, '.result');

  BZ.ring = ring;
  function ring(pct, name) {
    return '<span class="ring" style="--v:' + pct + ';--c:' + BZ.ringColor(pct) + '" aria-hidden="true"><span>' + BZ.esc(BZ.initials(name)) + '</span></span>';
  }

  // First data: answer the first sample so the console is never empty.
  // A new hour on the night clock: answer the same question again, at once.
  BZ.onState(function (s, prev) {
    traceEl.dataset.empty = '';
    if (!prev) {
      if (!lastQuery) { input.value = SAMPLES[0]; run(SAMPLES[0]); }
    } else if (prev.hour !== s.hour && lastQuery) {
      run(lastQuery, true);
    }
  });

})();
