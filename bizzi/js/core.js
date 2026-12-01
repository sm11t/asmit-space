/* Shared pieces for the /bizzi/ console: small DOM helpers, the night clock,
   the data tools the agents call, and the trace renderer. Everything here runs
   on the state the app sends; nothing is fetched. */
(function () {
  'use strict';

  var BZ = (window.BZ = window.BZ || {});
  BZ.reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  // ---------- DOM ----------

  BZ.esc = function (s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  };
  BZ.$ = function (sel, root) { return (root || document).querySelector(sel); };
  BZ.$$ = function (sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); };

  // ---------- Night clock (20 = 8 PM, 24 = midnight, 27 = 3 AM) ----------

  BZ.fmtHour = function (h) {
    var w = ((h % 24) + 24) % 24;
    var whole = Math.floor(w);
    var mins = Math.round((w - whole) * 60);
    var twelve = whole % 12 === 0 ? 12 : whole % 12;
    return twelve + (mins ? ':' + String(mins).padStart(2, '0') : '') + (whole < 12 ? ' AM' : ' PM');
  };
  BZ.fmtWindow = function (a, b) { return BZ.fmtHour(a) + ' to ' + BZ.fmtHour(b); };

  // "5 PM – 4 AM" → [17, 28] on the night clock. Unknown formats count as always open.
  BZ.parseHours = function (text) {
    var m = String(text || '').match(/(\d{1,2})(?::(\d\d))?\s*(AM|PM)\s*[–-]\s*(\d{1,2})(?::(\d\d))?\s*(AM|PM)/i);
    if (!m) return null;
    function toH(h, min, ap) {
      h = +h % 12 + (/pm/i.test(ap) ? 12 : 0) + (+min || 0) / 60;
      return h;
    }
    var open = toH(m[1], m[2], m[3]);
    var close = toH(m[4], m[5], m[6]);
    if (close <= open) close += 24;
    if (open < 6) { open += 24; close += 24; }
    return [open, close];
  };

  // ---------- Geography ----------

  BZ.miles = function (a, b) {
    var R = 3958.8, r = Math.PI / 180;
    var dLat = (b.lat - a.lat) * r, dLng = (b.lng - a.lng) * r;
    var s = Math.pow(Math.sin(dLat / 2), 2) + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.pow(Math.sin(dLng / 2), 2);
    return 2 * R * Math.asin(Math.sqrt(s));
  };
  // Manhattan streets are a grid, so a walk is longer than the straight line.
  BZ.walkMiles = function (a, b) { return BZ.miles(a, b) * 1.25; };
  BZ.walkMinutes = function (mi) { return Math.max(1, Math.round(mi * 20)); };
  BZ.fmtMiles = function (mi) { return (mi < 0.1 ? '0.1' : mi.toFixed(1)) + ' mi'; };

  // ---------- Reading a venue at an hour ----------

  var LEVELS = { quiet: 'Quiet', pickingUp: 'Picking up', busy: 'Busy', packed: 'Packed' };
  BZ.levelLabel = function (l) { return LEVELS[l] || l; };
  // Same thresholds as the app's crowd model (25 / 50 / 80 percent).
  BZ.levelFor = function (pct) { return pct < 25 ? 'quiet' : pct < 50 ? 'pickingUp' : pct < 80 ? 'busy' : 'packed'; };

  // The forecast is hourly; half hours are read between the two points.
  BZ.forecastAt = function (v, h) {
    var f = v.forecast || [];
    if (!f.length) return v.fillPercent;
    var lo = null, hi = null;
    f.forEach(function (p) {
      if (p.hour <= h && (!lo || p.hour > lo.hour)) lo = p;
      if (p.hour >= h && (!hi || p.hour < hi.hour)) hi = p;
    });
    if (!lo) return hi.percent;
    if (!hi) return lo.percent;
    if (hi.hour === lo.hour) return lo.percent;
    return Math.round(lo.percent + (hi.percent - lo.percent) * (h - lo.hour) / (hi.hour - lo.hour));
  };
  // Live reading for the app's current hour, the forecast for any other hour.
  BZ.fillAt = function (v, h, state) { return h === state.hour ? v.fillPercent : BZ.forecastAt(v, h); };
  BZ.trendAt = function (v, h, state) {
    if (h === state.hour && v.trend) return v.trend;
    var d = BZ.forecastAt(v, h + 0.5) - BZ.forecastAt(v, h);
    return d > 4 ? 'rising' : d < -4 ? 'falling' : 'steady';
  };
  BZ.openAt = function (v, h, state) {
    if (h === state.hour && typeof v.open === 'boolean') return v.open;
    var w = BZ.parseHours(v.hours);
    return !w || (h >= w[0] && h < w[1]);
  };
  BZ.dealAt = function (d, h) { return !d ? null : h < d.start ? 'upcoming' : h < d.end ? 'live' : 'ended'; };
  BZ.happyAt = function (hh, h) { return !!hh && h >= hh.start && h < hh.end; };

  // Grey to Bizzi pink as a venue fills up, as on the app's map markers.
  BZ.ringColor = function (pct) {
    if (pct < 25) return '#D1D5DB';
    var t = Math.min(1, (pct - 25) / 60);
    var g = [156, 163, 175], p = [255, 15, 107];
    return 'rgb(' + g.map(function (c, i) { return Math.round(c + (p[i] - c) * t); }).join(',') + ')';
  };
  BZ.initials = function (name) {
    var skip = { the: 1, '&': 1, and: 1, of: 1, hotel: 1 };
    var words = name.split(/\s+/).filter(function (w) { return !skip[w.toLowerCase()] && /[A-Za-z0-9]/.test(w); });
    return (words.length > 1 ? [words[0], words[1]] : [words[0] || name])
      .map(function (w) { return w.replace(/[^A-Za-z0-9]/g, '').charAt(0).toUpperCase(); }).join('');
  };
  BZ.price = function (p) { return '$$$'.slice(0, p); };
  BZ.typeLabel = function (t) { return { bar: 'Bar', club: 'Club', lounge: 'Lounge', pub: 'Pub' }[t] || t; };

  // ---------- Tools ----------
  // The functions the agents call. Each takes the app's state plus JSON-like
  // arguments and returns plain data, so the trace can print both sides.

  BZ.tools = {
    search_venues: function (state, a) {
      var from = a.near || state.origin;
      return state.venues.filter(function (v) {
        if (a.ids && a.ids.indexOf(v.id) < 0) return false;
        if (a.type && a.type.indexOf(v.type) < 0) return false;
        if (a.price_max && v.price > a.price_max) return false;
        if (a.price_min && v.price < a.price_min) return false;
        if (a.neighborhood && a.neighborhood.indexOf(v.neighborhood) < 0) return false;
        if (a.street && !a.street.some(function (s) { return (v.address || '').toLowerCase().indexOf(s.toLowerCase()) >= 0; })) return false;
        if (a.within_miles && BZ.walkMiles(from, v) > a.within_miles) return false;
        if (a.open_at && !BZ.openAt(v, a.open_at, state)) return false;
        if (a.text && !a.text.every(function (f) { return f.test(v); })) return false;
        if (a.exclude && a.exclude.indexOf(v.id) >= 0) return false;
        return true;
      });
    },
    get_live_crowd: function (state, a) {
      return a.venues.map(function (v) {
        return { id: v.id, fill: v.fillPercent, level: v.level, trend: v.trend, nowPlaying: v.nowPlaying };
      });
    },
    get_forecast: function (state, a) {
      return a.venues.map(function (v) {
        var pct = BZ.fillAt(v, a.hour, state);
        return { id: v.id, hour: a.hour, percent: pct, level: BZ.levelFor(pct), trend: BZ.trendAt(v, a.hour, state) };
      });
    },
    get_specials: function (state, a) {
      return a.venues.map(function (v) {
        return {
          id: v.id,
          deal: v.deal ? { title: v.deal.title, start: v.deal.start, end: v.deal.end, status: BZ.dealAt(v.deal, a.hour) } : null,
          happyHour: v.happyHour ? { offer: v.happyHour.offer, start: v.happyHour.start, end: v.happyHour.end, active: BZ.happyAt(v.happyHour, a.hour) } : null
        };
      });
    }
  };

  // ---------- Trace renderer ----------
  // A run is a list of steps. Each appears after a short delay so the reader can
  // follow it; reduced motion (or a fast rerun) shows them all at once.

  var runs = new WeakMap();

  BZ.json = function (o) {
    // Compact, readable arguments: {type: ["bar"], price_max: 1}
    return '{ ' + Object.keys(o).filter(function (k) { return o[k] !== undefined && o[k] !== null; }).map(function (k) {
      var v = o[k];
      var s = Array.isArray(v) ? '[' + v.map(fmtVal).join(', ') + ']' : fmtVal(v);
      return '<span class="k">' + BZ.esc(k) + '</span>: ' + s;
    }).join(', ') + ' }';
    function fmtVal(v) {
      if (typeof v === 'string') return '<span class="s">"' + BZ.esc(v) + '"</span>';
      if (v && v.label) return '<span class="s">' + BZ.esc(v.label) + '</span>';
      return '<span class="n">' + BZ.esc(v) + '</span>';
    }
  };

  BZ.stepHTML = function (s) {
    var head;
    if (s.kind === 'call') {
      head = '<span class="t-tool">' + BZ.esc(s.tool) + '</span><span class="t-args">(' + BZ.json(s.args || {}) + ')</span>';
    } else {
      head = '<span class="t-title">' + s.title + '</span>';
    }
    var body = s.body ? '<div class="t-body">' + s.body + '</div>' : '';
    var label = s.label || { think: 'Plan', call: 'Tool', result: 'Result', answer: 'Answer', warn: 'Note' }[s.kind] || '';
    return '<li class="step k-' + s.kind + (s.cls ? ' ' + s.cls : '') + '"><span class="t-kind">' + label + '</span><div class="t-main">' + head + body + '</div></li>';
  };

  /* Renders steps into `list` one by one. Returns a promise that resolves to
     false if a newer run on the same list replaced this one. */
  BZ.play = function (list, steps, opts) {
    opts = opts || {};
    var token = {};
    runs.set(list, token);
    list.innerHTML = '';
    var instant = BZ.reduced || opts.fast;
    var scroller = opts.scroller;
    return new Promise(function (resolve) {
      var i = 0;
      function next() {
        if (runs.get(list) !== token) return resolve(false);
        if (i >= steps.length) { list.classList.remove('running'); return resolve(true); }
        list.classList.add('running');
        list.insertAdjacentHTML('beforeend', BZ.stepHTML(steps[i]));
        var li = list.lastElementChild;
        if (opts.onStep) opts.onStep(steps[i], i);
        if (!instant) li.classList.add('enter');
        if (scroller && !instant) scroller.scrollTop = scroller.scrollHeight;
        var wait = steps[i].kind === 'call' ? 420 : steps[i].kind === 'result' ? 260 : 360;
        i += 1;
        if (instant) next(); else setTimeout(next, wait);
      }
      next();
    });
  };
  BZ.cancel = function (list) { runs.set(list, {}); };
})();
