/* Plan: the group-planning agent. Each friend's start point, budget and vibe
   become two or three stops, chosen on the app's crowd forecast, tonight's
   deals and the walk between places. A script here stands in for the agent;
   the planning itself is real and runs on the app's state. */
(function () {
  'use strict';
  var BZ = window.BZ, $ = BZ.$, $$ = BZ.$$;

  // Start points: well-known spots around the launch area (approximate coordinates).
  var PLACES = [
    { id: 'tompkins', label: 'Tompkins Square Park', lat: 40.7265, lng: -73.9817 },
    { id: 'delancey', label: 'Delancey St station', lat: 40.7184, lng: -73.9880 },
    { id: 'wsp', label: 'Washington Square Park', lat: 40.7308, lng: -73.9973 },
    { id: 'astor', label: 'Astor Place', lat: 40.7298, lng: -73.9911 },
    { id: 'union', label: 'Union Square', lat: 40.7359, lng: -73.9906 },
    { id: 'second', label: '2nd Ave & Houston', lat: 40.7233, lng: -73.9899 },
    { id: 'me', label: 'My spot in the app' }
  ];

  var LIVE_RE = /\blive\b|band|concert|music room|rock room|shows|jazz|rock club|sets/i;
  var VIBES = {
    chill: { label: 'Chill', why: function () { return 'Room to talk'; }, test: function (v, pct) { return v.type !== 'club' && pct < 60; } },
    cocktails: { label: 'Cocktails', why: function (v) { return v.type === 'lounge' ? 'Cocktail lounge' : 'Cocktails in its description'; }, test: function (v) { return v.type === 'lounge' || /cocktail/i.test(v.about); } },
    dancing: { label: 'Dancing', why: function (v) { return v.type === 'club' ? 'A club' : 'Dancing in its description'; }, test: function (v) { return v.type === 'club' || /danc|\bDJ|disco/i.test(v.about); } },
    live: { label: 'Live music', why: function () { return 'Live music in its description'; }, test: function (v) { return LIVE_RE.test(v.about); } }
  };
  // The shape of a night: talk and drinks early, a dance floor late.
  var ARC = { chill: 0, cocktails: 1, live: 2, dancing: 3 };
  var COLORS = ['#FF0F6B', '#1F2937', '#6D28D9', '#0369A1', '#047857', '#B45309'];
  var NAMES = ['Maya', 'Jon', 'Priya', 'Sam', 'Leo', 'Ana'];

  var group = [
    { name: 'Maya', from: 'tompkins', budget: 2, vibe: 'cocktails' },
    { name: 'Jon', from: 'delancey', budget: 2, vibe: 'dancing' },
    { name: 'Priya', from: 'wsp', budget: 3, vibe: 'live' }
  ];

  function placeOf(f, state) {
    var p = PLACES.filter(function (x) { return x.id === f.from; })[0];
    return p.id === 'me' ? { label: p.label, lat: state.origin.lat, lng: state.origin.lng } : p;
  }
  function who(list) {
    var names = list.map(function (f) { return f.name; });
    return names.length < 3 ? names.join(' and ') : names.slice(0, -1).join(', ') + ' and ' + names[names.length - 1];
  }

  // ---------- Planner ----------

  function plan(friends, start, state) {
    var T = BZ.tools, steps = [];
    var cap = Math.min.apply(null, friends.map(function (f) { return f.budget; }));
    var capBy = friends.filter(function (f) { return f.budget === cap; });
    var n = start <= 24 ? 3 : 2;
    var hours = [start, start + 1.5, start + 3].slice(0, n).map(function (h) { return Math.min(h, 26.5); });
    var vibes = {};
    friends.forEach(function (f) { (vibes[f.vibe] = vibes[f.vibe] || []).push(f); });
    var vibeKeys = Object.keys(vibes).sort(function (a, b) { return ARC[a] - ARC[b]; });

    steps.push({ kind: 'think', title: 'Read the group', body: '<ul class="t-list">' +
      friends.map(function (f) { return '<li>' + BZ.esc(f.name) + ': from ' + BZ.esc(placeOf(f, state).label) + ', ' + BZ.price(f.budget) + ', ' + VIBES[f.vibe].label.toLowerCase() + '</li>'; }).join('') +
      '<li>Budget for everyone: ' + BZ.price(cap) + ' or less, ' + BZ.esc(who(capBy)) + '\u2019s limit</li>' +
      '<li>' + n + ' stops: ' + hours.map(BZ.fmtHour).join(', ') + '</li></ul>' });

    // Candidates: within budget, and open for the whole stop.
    var pool = state.venues.filter(function (v) { return v.price <= cap; });
    var openBy = hours.map(function (h) { return pool.filter(function (v) { return BZ.openAt(v, h, state) && BZ.openAt(v, Math.min(h + 1, 27.5), state); }); });
    var anyOpen = pool.filter(function (v) { return openBy.some(function (l) { return l.indexOf(v) >= 0; }); });
    steps.push({ kind: 'call', tool: 'search_venues', args: { price_max: cap, open_at: hours.map(BZ.fmtHour) } });
    steps.push({ kind: 'result', title: '→ ' + anyOpen.length + ' of ' + state.venues.length + ' venues fit the budget and are open', body: '<span class="t-names">' + openBy.map(function (l, i) { return BZ.fmtHour(hours[i]) + ': ' + l.length; }).join(' · ') + '</span>' });

    // Read crowd and specials for every candidate at every stop.
    var read = {};
    anyOpen.forEach(function (v) { read[v.id] = []; });
    hours.forEach(function (h, i) {
      T.get_forecast(state, { venues: anyOpen, hour: h }).forEach(function (r) { read[r.id][i] = { pct: r.percent, level: r.level, trend: r.trend }; });
      T.get_specials(state, { venues: anyOpen, hour: h }).forEach(function (r) { read[r.id][i].deal = r.deal; read[r.id][i].hh = r.happyHour; });
    });
    steps.push({ kind: 'call', tool: 'get_forecast', args: { ids: anyOpen.length + ' venues', hours: hours.map(BZ.fmtHour) } });
    steps.push({ kind: 'result', title: '→ ' + hours.map(function (h, i) {
      var busy = anyOpen.filter(function (v) { return read[v.id][i].pct >= 50; }).length;
      return BZ.fmtHour(h) + ': ' + busy + ' at 50%+';
    }).join(' · ') });
    steps.push({ kind: 'call', tool: 'get_specials', args: { ids: anyOpen.length + ' venues', at: hours.map(BZ.fmtHour) } });
    steps.push({ kind: 'result', title: '→ deals live: ' + hours.map(function (h, i) {
      return BZ.fmtHour(h) + ' ' + anyOpen.filter(function (v) { var d = read[v.id][i].deal; return d && d.status === 'live'; }).length;
    }).join(' · ') });

    var starts = friends.map(function (f) { return placeOf(f, state); });
    var firstWalk = {};
    anyOpen.forEach(function (v) {
      var m = starts.map(function (p) { return BZ.walkMiles(p, v); });
      firstWalk[v.id] = { each: m, mean: m.reduce(function (a, b) { return a + b; }, 0) / m.length, max: Math.max.apply(null, m) };
    });
    var central = anyOpen.slice().sort(function (a, b) { return firstWalk[a.id].mean - firstWalk[b.id].mean; })[0];
    steps.push({ kind: 'call', tool: 'walk_times', args: { from: starts.map(function (p) { return p.label; }), to: anyOpen.length + ' venues' } });
    if (central) steps.push({ kind: 'result', title: '→ most central for the group: ' + BZ.esc(central.name) + ' (' + BZ.walkMinutes(firstWalk[central.id].mean) + ' min on average)' });

    // Score a venue for one stop.
    function vibeFans(v, i) {
      return friends.filter(function (f) { return VIBES[f.vibe].test(v, read[v.id][i].pct); });
    }
    function stopScore(v, i) {
      var r = read[v.id][i];
      var target = vibes.chill && i === 0 ? 45 : 65;
      var s = 30 - Math.abs(r.pct - target) * 0.55;
      if (r.pct >= 92) s -= 15;
      if (r.pct < 15) s -= 12;
      if (r.deal && r.deal.status === 'live') s += 14;
      else if (r.deal && r.deal.status === 'upcoming' && r.deal.start < hours[i] + 1) s += 6;
      if (r.hh && r.hh.active) s += 8;
      s += vibeFans(v, i).length * 10;
      var dance = VIBES.dancing.test(v), early = v.type === 'lounge' || v.type === 'pub';
      if (i === n - 1 && dance) s += 8;
      if (i === 0 && n === 3 && v.type === 'club') s -= 8;
      if (i === 0 && early) s += 5;
      return s;
    }
    steps.push({ kind: 'think', title: 'Score every venue for every stop', body: 'crowd near 65% full (no line, not empty) + a deal live or starting + one point per friend whose vibe it fits + drinks early, a dance floor late' });

    // Keep the best few per stop, plus the best for each vibe, then try every route.
    var cands = openBy.map(function (list, i) {
      var scored = list.map(function (v) { return { v: v, s: stopScore(v, i) }; }).sort(function (a, b) { return b.s - a.s; });
      var keep = scored.slice(0, 7);
      vibeKeys.forEach(function (k) {
        scored.filter(function (x) { return VIBES[k].test(x.v, read[x.v.id][i].pct); }).slice(0, 2).forEach(function (x) { if (keep.indexOf(x) < 0) keep.push(x); });
      });
      return keep;
    });

    var best = null, tried = 0;
    function walkCost(route) {
      var w = firstWalk[route[0].v.id];
      var c = w.mean * 10 + w.max * 6;
      for (var i = 1; i < route.length; i++) {
        var mi = BZ.walkMiles(route[i - 1].v, route[i].v);
        c += mi * 14 + (mi > 1 ? 20 : 0);
      }
      return c;
    }
    function cover(route) {
      return friends.filter(function (f) { return route.some(function (x, i) { return VIBES[f.vibe].test(x.v, read[x.v.id][i].pct); }); });
    }
    (function walk(i, route) {
      if (i === n) {
        tried += 1;
        var covered = cover(route);
        var score = route.reduce(function (a, x) { return a + x.s; }, 0) - walkCost(route) + covered.length * 12 - (friends.length - covered.length) * 18;
        if (!best || score > best.score) best = { route: route.slice(), score: score, covered: covered };
        return;
      }
      cands[i].forEach(function (x) {
        if (route.some(function (y) { return y.v.id === x.v.id; })) return;
        route.push(x);
        walk(i + 1, route);
        route.pop();
      });
    })(0, []);

    if (!best) {
      steps.push({ kind: 'warn', title: 'No route: not enough venues open in budget at those hours.' });
      var none = 'Nothing in the data fits ' + BZ.price(cap) + ' and is open at ' + hours.map(BZ.fmtHour).join(', ') + '. Try a later start or a bigger budget.';
      steps.push({ kind: 'answer', title: BZ.esc(none) });
      return { steps: steps, stops: [], summary: none };
    }

    var legMiles = best.route.slice(1).reduce(function (a, x, i) { return a + BZ.walkMiles(best.route[i].v, x.v); }, 0);
    steps.push({ kind: 'call', tool: 'plan_route', args: { stops: n, candidates: cands.map(function (c) { return c.length; }), cover: vibeKeys.map(function (k) { return VIBES[k].label.toLowerCase(); }) } });
    steps.push({ kind: 'result', title: '→ compared ' + tried + ' routes. Best: ' + best.covered.length + ' of ' + friends.length + ' vibes covered, ' + legMiles.toFixed(1) + ' mi between stops', body: '<ol class="t-rank">' + best.route.map(function (x, i) { return '<li><span>' + BZ.fmtHour(hours[i]) + ' ' + BZ.esc(x.v.name) + '</span><b>' + read[x.v.id][i].pct + '%</b></li>'; }).join('') + '</ol>' });

    // Explain each stop.
    var stops = best.route.map(function (x, i) {
      var v = x.v, r = read[v.id][i], h = hours[i];
      var fans = vibeFans(v, i);
      var why = [];
      vibeKeys.forEach(function (k) {
        var these = fans.filter(function (f) { return f.vibe === k; });
        if (these.length) why.push(VIBES[k].why(v) + ', for ' + who(these));
      });
      if (r.deal && r.deal.status === 'live') why.push('Deal live: ' + r.deal.title + ' until ' + BZ.fmtHour(r.deal.end));
      else if (r.deal && r.deal.status === 'upcoming' && r.deal.start < h + 1.5) why.push(r.deal.title + ' from ' + BZ.fmtHour(r.deal.start));
      if (r.hh && r.hh.active) why.push('Happy hour: ' + r.hh.offer);
      var ctx = ['Forecast ' + r.pct + '% full at ' + BZ.fmtHour(h) + (r.trend !== 'steady' ? ', ' + r.trend : '')];
      if (i === 0) ctx.push('Walks: ' + friends.map(function (f, k) { return f.name + ' ' + BZ.walkMinutes(firstWalk[v.id].each[k]) + ' min'; }).join(', '));
      var leg = i ? BZ.walkMiles(best.route[i - 1].v, v) : 0;
      return { v: v, hour: h, pct: r.pct, why: why, ctx: ctx, fans: fans, leg: leg, from: i ? best.route[i - 1].v.name : '' };
    });

    var missing = friends.filter(function (f) { return best.covered.indexOf(f) < 0; });
    var summary = 'Start at ' + stops[0].v.name + ' at ' + BZ.fmtHour(stops[0].hour) + stops.slice(1).map(function (s, i) {
      return (i === stops.length - 2 ? ', and end at ' : ', then ') + s.v.name + ' at ' + BZ.fmtHour(s.hour) + ' (' + BZ.walkMinutes(s.leg) + ' min walk)';
    }).join('') + '.';
    if (!missing.length) summary += ' Every vibe in the group is covered, all at ' + BZ.price(cap) + ' or less.';
    // Say why a vibe is missing: nothing in budget, nothing open then, or the route won.
    missing.forEach(function (f) {
      var label = VIBES[f.vibe].label.toLowerCase();
      var inBudget = pool.some(function (v) { return VIBES[f.vibe].test(v, 0); });
      var open = openBy.some(function (l, i) { return l.some(function (v) { return VIBES[f.vibe].test(v, read[v.id][i].pct); }); });
      summary += !inBudget ? ' No venue at ' + BZ.price(cap) + ' or less has ' + label + ' in the data, so ' + f.name + '’s vibe is not covered.'
        : !open ? ' Nothing with ' + label + ' in budget is open for a full stop at those hours, so ' + f.name + '’s vibe is not covered.'
        : ' ' + f.name + '’s ' + label + ' did not fit the route without a long walk or a packed room.';
    });
    steps.push({ kind: 'answer', title: BZ.esc(summary) });
    return { steps: steps, stops: stops, summary: summary };
  }

  // ---------- UI ----------

  var list = $('#friends'), form = $('#plan-form'), startSel = $('#plan-start');
  var traceEl = $('#plan-trace'), answerEl = $('#plan-answer'), stopsEl = $('#plan-stops');
  var startTouched = false, uid = 0;
  traceEl.dataset.empty = 'Set up the group, then plan the night.';

  for (var h = 20; h <= 25; h++) startSel.insertAdjacentHTML('beforeend', '<option value="' + h + '">' + BZ.fmtHour(h) + '</option>');
  startSel.value = '21';
  startSel.addEventListener('change', function () { startTouched = true; });

  function color(i) { return COLORS[i % COLORS.length]; }
  function avatar(f) { return '<span class="avatar" style="background:' + color(group.indexOf(f)) + '" aria-hidden="true">' + BZ.esc((f.name || '?').charAt(0).toUpperCase()) + '</span>'; }

  function drawGroup() {
    list.innerHTML = group.map(function (f, i) {
      var id = 'f' + (f.key = f.key || ++uid);
      return '<li class="friend" data-i="' + i + '">' + avatar(f) +
        '<input class="fname" id="' + id + '-n" value="' + BZ.esc(f.name) + '" maxlength="14" aria-label="Friend ' + (i + 1) + ' name">' +
        '<div class="row">' +
          '<select class="from" aria-label="' + BZ.esc(f.name) + ' starts from">' + PLACES.map(function (p) { return '<option value="' + p.id + '"' + (p.id === f.from ? ' selected' : '') + '>' + BZ.esc(p.label) + '</option>'; }).join('') + '</select>' +
          '<span class="budget" role="radiogroup" aria-label="' + BZ.esc(f.name) + '’s budget">' + [1, 2, 3].map(function (b) {
            return '<label><input type="radio" name="' + id + '-b" value="' + b + '"' + (b === f.budget ? ' checked' : '') + ' aria-label="' + BZ.price(b) + '"><span>' + BZ.price(b) + '</span></label>';
          }).join('') + '</span>' +
          '<select class="vibe" aria-label="' + BZ.esc(f.name) + '’s vibe">' + Object.keys(VIBES).map(function (k) { return '<option value="' + k + '"' + (k === f.vibe ? ' selected' : '') + '>' + VIBES[k].label + '</option>'; }).join('') + '</select>' +
        '</div>' +
        (group.length > 2 ? '<button type="button" class="remove" aria-label="Remove ' + BZ.esc(f.name) + '">×</button>' : '') +
        '</li>';
    }).join('');
    $('#add-friend').hidden = group.length >= 6;
  }

  list.addEventListener('input', function (e) {
    var li = e.target.closest('.friend');
    if (!li) return;
    var f = group[+li.dataset.i];
    if (e.target.classList.contains('fname')) {
      f.name = e.target.value.trim() || 'Friend';
      li.querySelector('.avatar').textContent = f.name.charAt(0).toUpperCase();
    }
  });
  list.addEventListener('change', function (e) {
    var li = e.target.closest('.friend');
    if (!li) return;
    var f = group[+li.dataset.i];
    if (e.target.classList.contains('from')) f.from = e.target.value;
    if (e.target.classList.contains('vibe')) f.vibe = e.target.value;
    if (e.target.type === 'radio') f.budget = +e.target.value;
  });
  list.addEventListener('click', function (e) {
    var btn = e.target.closest('.remove');
    if (!btn) return;
    var i = +btn.closest('.friend').dataset.i;
    group.splice(i, 1);
    drawGroup();
    var next = $$('.fname', list)[Math.min(i, group.length - 1)];
    if (next) next.focus();
  });
  $('#add-friend').addEventListener('click', function () {
    var used = group.map(function (f) { return f.name; });
    var name = NAMES.filter(function (x) { return used.indexOf(x) < 0; })[0] || 'Friend';
    group.push({ name: name, from: 'astor', budget: 2, vibe: 'chill' });
    drawGroup();
    var inputs = $$('.fname', list);
    inputs[inputs.length - 1].focus();
  });

  form.addEventListener('submit', function (e) {
    e.preventDefault();
    run();
  });

  function run() {
    var state = BZ.app.state;
    if (!state) { answerEl.textContent = 'The app is still loading.'; answerEl.className = 'answer waiting'; return; }
    var res = plan(group.slice(), +startSel.value, state);
    answerEl.textContent = '';
    answerEl.className = 'answer waiting';
    stopsEl.innerHTML = '';
    BZ.play(traceEl, res.steps, { scroller: traceEl.parentNode }).then(function (done) {
      if (!done) return;
      answerEl.className = 'answer';
      answerEl.textContent = res.summary;
      drawStops(res.stops);
    });
  }

  function drawStops(stops) {
    var anim = BZ.reduced ? '' : ' enter';
    stopsEl.innerHTML = stops.map(function (s, i) {
      var walk = i ? '<li class="s-walk' + anim + '" aria-hidden="true"><span>' + BZ.walkMinutes(s.leg) + ' min walk · ' + BZ.fmtMiles(s.leg) + '</span></li>' : '';
      return walk + '<li class="stop' + anim + '" style="animation-delay:' + (i * 90) + 'ms">' +
        BZ.ring(s.pct, s.v.name) +
        '<div><span class="s-time">' + (i + 1) + ' · ' + BZ.fmtHour(s.hour) + (i ? ' · ' + BZ.walkMinutes(s.leg) + ' min from ' + BZ.esc(s.from) : '') + '</span>' +
        '<span class="r-name">' + BZ.esc(s.v.name) + '</span>' +
        '<span class="r-meta">' + BZ.typeLabel(s.v.type) + ' · <b>' + BZ.price(s.v.price) + '</b> · ' + BZ.esc(s.v.neighborhood) + '</span>' +
        (s.why.length ? '<span class="why">' + s.why.map(function (w) { return '<span class="ok">' + BZ.esc(w) + '</span>'; }).join('') + '</span>' : '') +
        '<span class="ctx">' + BZ.esc(s.ctx.join(' · ')) + '</span>' +
        (s.fans.length ? '<div class="suits">' + s.fans.map(avatar).join('') + '<span>Suits ' + BZ.esc(who(s.fans)) + '</span></div>' : '') +
        '<button type="button" class="show" data-id="' + BZ.esc(s.v.id) + '" data-hour="' + s.hour + '" tabindex="' + (i ? -1 : 0) + '">Show on the phone at ' + BZ.fmtHour(Math.floor(s.hour)) + '</button>' +
        '</div></li>';
    }).join('');
    $$('.show', stopsEl).forEach(function (b) {
      b.addEventListener('click', function () { BZ.focusVenue(b.dataset.id, +b.dataset.hour); });
    });
  }
  BZ.roving(stopsEl, '.show');

  // The start time follows the night clock until someone picks one.
  BZ.onState(function (s, prev) {
    if (!startTouched && (!prev || prev.hour !== s.hour)) startSel.value = String(Math.min(25, s.hour));
  });

  drawGroup();
  BZ.plan = { plan: plan, group: group, PLACES: PLACES };
})();
