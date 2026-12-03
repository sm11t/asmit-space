/* Ask: natural-language search. A deterministic parser turns the sentence into
   filters, then calls the data tools on the app's state and ranks what is left.
   In the product, Claude does the parsing and picks the tool calls; this script
   stands in for it so the page runs with no server. */
(function () {
  'use strict';
  var BZ = window.BZ;

  // ---------- Vocabulary ----------

  var HOODS = [
    [/\b(lower east side|the les|les)\b/, ['Lower East Side']],
    [/\b(east village|the ev)\b/, ['East Village']],
    [/\b(alphabet city|alphabet)\b/, ['Alphabet City']],
    [/\b(greenwich village|west village|nyu)\b/, ['Greenwich Village']],
    [/\b(the village)\b/, ['East Village', 'Greenwich Village']],
    [/\b(meatpacking district|meatpacking|the high line|high line)\b/, ['Meatpacking District']]
  ];

  // Words answered from a venue's own description, said out loud in the trace.
  function about(re) { return function (v) { return re.test(v.name + ' ' + (v.about || '')); }; }
  var FEATURES = [
    { re: /\b(rooftops?|roof ?tops?|roof)\b/, label: 'rooftop', test: about(/roof/i) },
    { re: /\b(views?|skyline)\b/, label: 'views', test: about(/views?|skyline/i) },
    { re: /\b(outdoors?|outside|patio|backyard|terrace|garden)\b/, label: 'outdoor space', test: about(/outdoor|backyard|terrace/i) },
    { re: /\b(pool|pool table|billiards)\b/, label: 'pool', test: about(/\bpool\b/i) },
    { re: /\b(darts?)\b/, label: 'darts', test: about(/darts/i) },
    { re: /\b(karaoke)\b/, label: 'karaoke', test: about(/karaoke/i) },
    { re: /\b(jukebox)\b/, label: 'jukebox', test: about(/jukebox/i) },
    { re: /\b(speakeasy|speakeasies|hidden bar|secret bar)\b/, label: 'speakeasy', test: about(/speakeasy|unmarked|phone booth/i) },
    { re: /\b(dive|dive bar|divey)\b/, label: 'dive', test: about(/\bdive\b/i) },
    { re: /\b(sports?|game day|watch the game|screens?|tvs?)\b/, label: 'sports on screens', test: about(/screens|sports|watch part/i) },
    { re: /\b(games|arcade|skee ?ball|pinball)\b/, label: 'games', test: about(/games|skee|pinball/i) },
    { re: /\b(wine|natural wine)\b/, label: 'wine', test: about(/wine/i) },
    { re: /\b(oysters?)\b/, label: 'oysters', test: about(/oyster/i) },
    { re: /\b(drag|burlesque|cabaret)\b/, label: 'drag and cabaret', test: about(/drag|burlesque|cabaret/i) },
    { re: /\b(piano|pianos)\b/, label: 'piano', test: about(/piano/i) },
    { re: /\b(historic|history|oldest|old school|landmark)\b/, label: 'history', test: about(/oldest|since 1|landmark|dating/i) },
    { re: /\b(dancing|dance floor|dance|to dance|djs?|dj sets?|party|partying)\b/, label: 'dancing', test: function (v) { return v.type === 'club' || /danc|\bDJ|disco/i.test(v.about || ''); } },
    { re: /\b(live music|live bands?|bands?|concerts?|gigs?|live shows?|shows)\b/, label: 'live music', test: about(/\blive\b|band|concert|music room|rock room|shows|jazz|rock club|sets/i) }
  ];

  var GENRES = [
    [/\b(hip ?hop|rap)\b/, 'Hip-hop'], [/\b(house music|house)\b/, 'House'], [/\btechno\b/, 'Techno'],
    [/\bafrobeats?\b/, 'Afrobeats'], [/\breggaeton\b/, 'Reggaeton'], [/\bdisco\b/, 'Disco'],
    [/\b(early 2000s|2000s|00s|throwbacks?)\b/, 'Early 2000s'], [/\b(pop hits|pop)\b/, 'Pop hits'],
    [/\b(indie rock|indie)\b/, 'Indie rock'], [/\b(80s|eighties)\b/, '80s'], [/\b(r ?& ?b|rnb|r and b)\b/, 'R&B'],
    [/\bjazz\b/, 'Jazz'], [/\bsoul\b/, 'Soul'], [/\bbossa nova\b/, 'Bossa nova'], [/\bclassic rock\b/, 'Classic rock'],
    [/\bbritpop\b/, 'Britpop'], [/\brock\b/, 'rock']
  ];

  var STOP = ('a an the i im me my we us our you your want wanna need looking look for find show get give some any ' +
    'somewhere someplace place places spot spots venue venues joint with and or to go going head in on at of that ' +
    'has have having is are it its there where wheres what whats which who good great nice best top fun tonight night ' +
    'drink drinks drinking grab out friends group please can could would should will be been recommend something ' +
    'like also but just really very more less so kinda kind sort one ones maybe ok okay lets let then still right ' +
    'thing things bit little lot lots ish do does doing know tell take try new decent solid cool tell me about ' +
    'from here this these those how much many again first next go-to vibe vibes vibey atmosphere crowd scene time ' +
    'happening around near by stuff hang hangout hit up music people before after till until free entry ' +
    'drinks drinking place dancefloor tonite evening weekend friday saturday').split(' ');

  var WORDNUM = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12 };

  function norm(s) {
    return ' ' + String(s).toLowerCase()
      .replace(/[’‘`]/g, "'").replace(/'s\b/g, 's').replace(/'/g, '')
      .replace(/\b([ap])\.m\.?/g, '$1m').replace(/&/g, ' & ').replace(/\$+/g, function (m) { return ' ' + m + ' '; })
      .replace(/[^a-z0-9$&:.\s-]/g, ' ').replace(/(\D)\.|\.(\D)/g, '$1 $2').replace(/-/g, ' ')
      .replace(/\s+/g, ' ') + ' ';
  }

  // Turn "10", "10pm", "1 am", "midnight" into the night clock.
  function clockHour(n, mins, ap) {
    n = +n; mins = +mins || 0;
    var h;
    if (ap && /p/.test(ap)) h = (n % 12) + 12;
    else if (ap && /a/.test(ap)) h = n === 12 ? 24 : n + 24;
    else h = n === 12 ? 24 : n <= 7 ? n + 24 : n < 12 ? n + 12 : n;
    if (h < 12) h += 24;
    return h + mins / 60;
  }

  // Venue names and the short forms people use.
  function nameKeys(v) {
    var n = norm(v.name).trim().replace(/ & /g, ' and ');
    var keys = [n, n.replace(/^the /, '')];
    var extra = {
      'please-dont-tell': ['pdt'], 'public-hotel': ['public hotel', 'the roof at public', 'public roof'],
      'mcsorleys': ['mcsorleys'], 'le-poisson-rouge': ['lpr', 'poisson rouge'], 'the-dl': ['the dl'],
      'death-and-co': ['death and co', 'death & co'], 'hair-of-the-dog': ['hair of the dog'],
      'welcome-to-the-johnsons': ['the johnsons', 'johnsons'], 'josie-woods': ['josie woods'],
      'st-dymphnas': ['st dymphnas', 'dymphnas'], 'doc-hollidays': ['doc hollidays'], 'arlenes-grocery': ['arlenes'],
      'kgb-bar': ['kgb'], 'berlin-under-a': ['berlin'], 'double-chicken-please': ['double chicken'],
      'webster-hall': ['webster'], 'mercury-lounge': ['mercury'], 'mr-purple': ['mr purple'], 'club-cumming': ['club cumming']
    };
    (extra[v.id] || []).forEach(function (k) { keys.push(norm(k).trim()); });
    return keys.filter(function (k, i, a) { return k.length > 2 && a.indexOf(k) === i; });
  }

  function streetKeys(address) {
    var s = String(address || '').replace(/^\d+[a-z]?\s+/i, '').trim();
    var keys = [];
    var m;
    if ((m = s.match(/^Avenue ([A-D])$/i))) keys.push('avenue ' + m[1].toLowerCase(), 'ave ' + m[1].toLowerCase());
    else if ((m = s.match(/^E (\d+)(st|nd|rd|th) St$/i))) {
      var n = m[1] + m[2].toLowerCase();
      keys.push('e ' + n + ' st', 'e ' + n + ' street', 'east ' + n, n + ' street', n + ' st');
    } else if (/^St Marks/i.test(s)) keys.push('st marks', 'saint marks');
    else {
      var base = s.replace(/^E /i, '').replace(/\s+(St|Pl|Ave)$/i, '').toLowerCase();
      keys.push(base + ' street', base + ' st');
      // A bare "washington" or "allen" is more often a park or a person than the street.
      if (!/^(washington|allen)$/.test(base)) keys.push(base);
    }
    return { label: s, keys: keys };
  }

  // ---------- Parser ----------

  function parse(text, state) {
    var q = norm(text);
    var work = q;
    var f = {
      types: null, typeWord: null, priceMax: null, priceMin: null, priceWord: null, hoods: null, streets: null,
      near: null, nearLabel: null, within: null, nearest: false, crowd: null, rising: false, genres: [],
      features: [], deal: false, dealRe: null, dealWord: null, happy: false, at: null, atWord: null, after: false,
      open: false, venue: null, limit: null, recognized: []
    };
    function take(re) {
      var m = work.match(re);
      if (!m) return null;
      work = work.replace(m[0], ' ');
      return m;
    }
    function note(s) { f.recognized.push(s); }

    // Venue names first, so "Bowery Ballroom" is not read as the Bowery.
    var names = [];
    state.venues.forEach(function (v) { nameKeys(v).forEach(function (k) { names.push([k, v]); }); });
    names.sort(function (a, b) { return b[0].length - a[0].length; });
    for (var i = 0; i < names.length; i++) {
      var re = new RegExp('(\\b(near|by|around|close to|next to)\\s+)?\\b' + names[i][0].replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\b');
      var m = work.match(re);
      if (m) {
        work = work.replace(m[0], ' ');
        if (m[1]) { f.near = names[i][1]; f.nearLabel = names[i][1].name; f.within = 0.5; note('near ' + names[i][1].name); }
        else { f.venue = names[i][1]; note(names[i][1].name); }
        break;
      }
    }

    // Distance
    var d;
    if ((d = take(/\bwithin (\d+(?:\.\d+)?) ?(mi|miles?)\b/))) { f.within = +d[1]; note('within ' + d[1] + ' mi'); }
    else if ((d = take(/\b(?:within )?(\d+) ?blocks?\b/))) { f.within = +d[1] / 20; note(d[1] + ' blocks'); }
    else if ((d = take(/\b(?:within (?:a )?)?(\d+) ?(?:min|mins|minutes?) (?:walk|walking|away)\b/))) { f.within = +d[1] / 20; note(d[1] + ' min walk'); }
    if (take(/\b(closest|nearest)\b/)) { f.nearest = true; note('nearest'); }
    if (take(/\b(near me|nearby|close by|close to me|around me|walking distance|walkable|close|near here|around here)\b/)) {
      if (!f.within) f.within = 0.5;
      note('near you');
    }

    // Count
    if ((d = take(/\btop (\d+|one|two|three|four|five|six)\b/))) { f.limit = +d[1] || WORDNUM[d[1]]; }

    // "2-for-1" before times, so its numbers are not read as an hour.
    if ((d = take(/\b(2 for 1|two for one|bogo|buy one get one)\b/))) { f.deal = true; f.dealRe = /2-for-1/i; f.dealWord = '2-for-1'; note('2-for-1'); }

    // Time. "10p" and "10 pm" are hours; "10 a cheap bar" is not.
    var T = '(\\d{1,2})(?::(\\d\\d))?(?: ?(pm|am)\\b|(p|a)\\b)?';
    if (take(/\b(open now|open right now|still open|open)\b/)) { f.open = true; note('open'); }
    if ((d = take(/\bbefore (midnight|\d{1,2})(?: ?(pm|am))?\b/))) { f.before = d[1] === 'midnight' ? 24 : clockHour(d[1], 0, d[2]); f.atWord = 'before ' + BZ.fmtHour(f.before); }
    if (f.before) f.at = null; // "before midnight" means from now until then
    else if ((d = take(new RegExp('\\b(after|past|from) ' + T)))) { f.at = clockHour(d[2], d[3], d[4] || d[5]); f.after = true; f.atWord = 'after ' + BZ.fmtHour(f.at); }
    else if ((d = take(new RegExp('\\b(at|around|by|till|until) ' + T)))) { f.at = clockHour(d[2], d[3], d[4] || d[5]); f.atWord = 'at ' + BZ.fmtHour(f.at); }
    else if ((d = take(/\b(\d{1,2})(?::(\d\d))?(?: ?(pm|am)\b|(p|a)\b)/))) { f.at = clockHour(d[1], d[2], d[3] || d[4]); f.atWord = 'at ' + BZ.fmtHour(f.at); }
    else if ((d = take(/\b(after|past|around|at|by)? ?(midnight)\b/))) { f.at = 24; f.after = d[1] === 'after' || d[1] === 'past'; f.atWord = (f.after ? 'after' : 'at') + ' midnight'; }
    else if ((d = take(/\b(after|at|around) (one|two|three|ten|eleven|nine|eight|twelve)\b/))) { f.at = clockHour(WORDNUM[d[2]]); f.after = d[1] === 'after'; f.atWord = d[1] + ' ' + BZ.fmtHour(f.at); }
    else if (take(/\b(late night|late|after hours|really late)\b/)) { f.at = 25; f.atWord = 'late (1 AM)'; }
    else if (take(/\b(later|in an hour)\b/)) { f.at = Math.min(27, state.hour + 1); f.atWord = 'later (' + BZ.fmtHour(state.hour + 1) + ')'; }
    else if (take(/\b(early|early evening|to start)\b/)) { f.at = state.hour; f.atWord = 'early (now)'; }
    take(/\b(right now|now|currently|at the moment|tonight|this evening)\b/);
    if (f.atWord) note(f.atWord);

    // Specials
    if (take(/\bhappy hours?\b/)) { f.happy = true; note('happy hour'); }
    if ((d = take(/\b(no cover|free entry|free cover|no cover charge|free to get in)\b/))) { f.deal = true; f.dealRe = /no cover|free entry/i; f.dealWord = 'no cover'; note('no cover'); }
    if (take(/\b(deals?|specials?|drink specials?|discounts?|promos?|offers?|cheap drinks)\b/)) { f.deal = true; note('a deal'); }

    // Crowd
    if (take(/\b(not (too |that |very |super )?(busy|packed|crowded|full|slammed|loud)|no lines?|without a line|not a zoo|no wait)\b/)) { f.crowd = 'notBusy'; note('not too busy'); }
    else if (take(/\b(packed|slammed|rammed|hottest|busiest|most crowded|fullest|wildest)\b/)) { f.crowd = 'packed'; note('packed'); }
    else if (take(/\b(quiet|quieter|quietest|chill|calm|low key|laid back|mellow|relaxed|empty|cozy|intimate)\b/)) { f.crowd = 'quiet'; note('quiet'); }
    else if (take(/\b(busy|lively|buzzing|popping|poppin|happening|crowded|full|energy|energetic|rowdy)\b/)) { f.crowd = 'busy'; note('busy'); }
    if (take(/\b(filling up|getting busy|picking up|heating up|rising|on the rise)\b/)) { f.rising = true; note('filling up'); }

    // Features (before types, so "cocktail bar" and "dive bar" read right)
    FEATURES.forEach(function (ft) { if (take(ft.re)) { f.features.push(ft); note(ft.label); } });

    // Genres
    GENRES.forEach(function (g) { if (take(g[0])) { f.genres.push(g[1]); note(g[1] === 'rock' ? 'rock' : g[1]); } });

    // Price
    if ((d = take(/(\$\$\$|\b(fancy|upscale|classy|splurge|expensive|bougie|high end|swanky|luxury)\b)/))) { f.priceMin = 3; f.priceWord = d[0].trim(); note('$$$'); }
    else if ((d = take(/(\$\$|\b(affordable|reasonable|reasonably priced|not too expensive|mid range|moderate|moderately priced)\b)/))) { f.priceMax = 2; f.priceWord = d[0].trim(); note('$$ or less'); }
    else if ((d = take(/(\$|\b(cheap|cheapest|budget|inexpensive|broke|cheapo|low cost)\b)/))) { f.priceMax = 1; f.priceWord = d[0].trim(); note('$'); }

    // Neighborhoods and streets
    HOODS.forEach(function (h) { if (!f.hoods && take(h[0])) { f.hoods = h[1]; note(h[1].join(' or ')); } });
    var seen = {};
    state.venues.forEach(function (v) {
      var st = streetKeys(v.address);
      if (seen[st.label]) return;
      seen[st.label] = 1;
      st.keys.some(function (k) {
        var mm = work.match(new RegExp('\\b(on |off )?' + k + '\\b'));
        if (!mm) return false;
        work = work.replace(mm[0], ' ');
        (f.streets = f.streets || []).push(st.label);
        note('on ' + st.label);
        return true;
      });
    });

    // Types
    if ((d = take(/\b(cocktail bars?|cocktail lounges?|cocktails?|lounges?)\b/))) { f.types = ['lounge']; f.typeWord = d[0].trim(); note('lounge'); }
    else if ((d = take(/\b(night ?clubs?|dance clubs?|clubs?|clubbing)\b/))) { f.types = ['club']; f.typeWord = d[0].trim(); note('club'); }
    else if ((d = take(/\b(irish pubs?|pubs?|ale house|taverns?)\b/))) { f.types = ['pub']; f.typeWord = d[0].trim(); note('pub'); }
    else if ((d = take(/\b(bars?)\b/))) { f.types = ['bar', 'pub', 'lounge']; f.typeWord = 'bar'; note('bar'); }
    take(/\b(bars?|pubs?|clubs?)\b/);

    // Leftover words get one more chance: a word in tonight's deals or happy
    // hours ("margaritas", "wings"), or in a venue's own description.
    var leftovers = work.trim().split(/\s+/).filter(function (w) { return w && STOP.indexOf(w) < 0 && !/^\d+$/.test(w) && w !== '&'; });
    f.offers = [];
    f.unknown = [];
    leftovers.filter(function (w, i, a) { return a.indexOf(w) === i; }).forEach(function (w) {
      var stem = w.replace(/(es|s)$/, '');
      if (stem.length < 3) { f.unknown.push(w); return; }
      var re = new RegExp('\\b' + stem + '(s|es)?\\b', 'i');
      var inOffer = state.venues.some(function (v) { return (v.deal && re.test(v.deal.title)) || (v.happyHour && re.test(v.happyHour.offer)); });
      if (inOffer) { f.offers.push({ word: w, re: re }); note(w); return; }
      if (w.length >= 4 && state.venues.some(function (v) { return re.test(v.about || ''); })) {
        f.features.push({ label: w, test: about(re) });
        note(w);
        return;
      }
      f.unknown.push(w);
    });
    return f;
  }

  // ---------- Run ----------

  function answer(text, state) {
    var T = BZ.tools;
    var f = parse(text, state);
    var steps = [];
    var now = state.hour;
    var total = state.venues.length;

    // When: the app's clock, or the time in the request if it is later tonight.
    var at = now, timeNote = '';
    if (f.at != null) {
      var asked = Math.min(27, Math.max(20, f.at));
      if (f.at > 27) timeNote = 'Bizzi’s night runs to 3 AM, so I used 3 AM.';
      if (asked < now && !f.after) timeNote = BZ.fmtHour(asked) + ' has passed on the app’s clock (' + BZ.fmtHour(now) + '), so I used now.';
      at = Math.max(now, asked);
      if (f.after && asked >= now) at = asked;
    }
    var atLabel = at === now ? 'now (' + BZ.fmtHour(at) + ')' : BZ.fmtHour(at);

    var filters = [];
    if (f.types) filters.push('type: ' + f.types.join(' / ') + (f.typeWord === 'bar' ? ' (“bar” covers anything but a club)' : ''));
    if (f.priceMax) filters.push('price ≤ ' + BZ.price(f.priceMax) + ' (“' + f.priceWord + '”)');
    if (f.priceMin) filters.push('price ' + BZ.price(f.priceMin) + ' (“' + f.priceWord + '”)');
    if (f.hoods) filters.push('neighborhood: ' + f.hoods.join(' or '));
    if (f.streets && !f.hoods) filters.push('street: ' + f.streets.join(' or '));
    if (f.within) filters.push('within ' + f.within.toFixed(1) + ' mi of ' + (f.nearLabel || 'your location in the app'));
    if (f.features.length) filters.push('description mentions: ' + f.features.map(function (x) { return x.label; }).join(', '));
    if (f.genres.length) filters.push('music: ' + f.genres.join(', '));
    if (f.happy) filters.push('happy hour running');
    if (f.offers.length) filters.push('a deal or happy hour that mentions ' + f.offers.map(function (o) { return o.word; }).join(', '));
    if (f.before) filters.push('before ' + BZ.fmtHour(f.before) + ': using now');
    if (f.deal) filters.push(f.dealWord ? 'deal: ' + f.dealWord : 'a deal or happy hour running');
    if (f.crowd) filters.push('crowd: ' + { quiet: 'under 50% full', notBusy: 'under 65% full', busy: '50% full or more', packed: 'fullest first' }[f.crowd]);
    if (f.rising) filters.push('trend: filling up');
    filters.push('time: ' + atLabel);

    var nothing = !f.venue && !f.recognized.length;
    if (nothing && f.unknown.length) {
      steps.push({ kind: 'think', title: 'Read the request', body: 'No filter I know in “' + BZ.esc(text) + '”. Words I could not map: ' + f.unknown.map(quote).join(', ') + '.' });
      steps.push({ kind: 'answer', title: 'I can’t answer that from the app’s data.', body: CAN_DO });
      return { steps: steps, results: [], summary: 'I can’t answer that from the app’s data. ' + CAN_DO_PLAIN, at: at };
    }

    steps.push({ kind: 'think', title: 'Read the request', body: '<ul class="t-list">' + filters.map(function (x) { return '<li>' + BZ.esc(x) + '</li>'; }).join('') + '</ul>' +
      (f.unknown.length ? '<p class="t-warn">Not in the data, so not used: ' + f.unknown.map(quote).join(', ') + '.</p>' : '') +
      (timeNote ? '<p class="t-warn">' + BZ.esc(timeNote) + '</p>' : '') });

    // A named venue: read it directly, then offer nearby alternatives.
    if (f.venue) return lookup(f, state, at, atLabel, steps, timeNote);

    var args = {
      type: f.types || undefined, price_max: f.priceMax || undefined, price_min: f.priceMin || undefined,
      neighborhood: f.hoods || undefined, street: f.hoods ? undefined : f.streets || undefined,
      within_miles: f.within ? +f.within.toFixed(2) : undefined,
      near: f.near ? { label: f.near.name, lat: f.near.lat, lng: f.near.lng } : undefined,
      open_at: at, text: f.features.length ? f.features : undefined
    };
    if (f.near) args.exclude = [f.near.id];
    var shownArgs = Object.assign({}, args, { near: f.near ? f.near.name : undefined, open_at: BZ.fmtHour(at), exclude: undefined });

    var relaxed = [], swapped = '', dealMiss = '';
    var pool = T.search_venues(state, args);
    steps.push({ kind: 'call', tool: 'search_venues', args: shownArgs });
    steps.push({ kind: 'result', title: '→ ' + pool.length + ' of ' + total + ' venues', body: names(pool) });

    // A description word nobody has can't be loosened; say so plainly.
    f.features.forEach(function (ft) {
      if (!state.venues.some(ft.test)) steps.push({ kind: 'warn', title: 'No venue’s description mentions “' + ft.label + '”.' });
    });

    // If the hard filters leave nothing, drop the one filter that frees up a
    // result (least important first), and say which.
    var order = [['within_miles', 'the distance limit'], ['price_max', 'the price limit'], ['price_min', 'the price floor'], ['street', 'the street'], ['neighborhood', 'the neighborhood'], ['type', 'the venue type'], ['open_at', 'open at ' + BZ.fmtHour(at)]];
    var active = order.filter(function (o) { return args[o[0]] !== undefined; });
    if (!pool.length) {
      var single = null;
      active.some(function (o) {
        var tryArgs = Object.assign({}, args);
        tryArgs[o[0]] = undefined;
        if (T.search_venues(state, tryArgs).length) { single = o; return true; }
        return false;
      });
      (single ? [single] : active).some(function (o) {
        args[o[0]] = undefined;
        relaxed.push(o[1]);
        pool = T.search_venues(state, args);
        steps.push({ kind: 'warn', title: 'Nothing fits all of it. Dropped ' + o[1] + ' and searched again.', body: '→ ' + pool.length + ' venues. ' + names(pool) });
        return pool.length > 0;
      });
    }

    // Read every venue once; the trace reports only the ones still in play.
    var crowdBy = {}, sp = {};
    T.get_forecast(state, { venues: state.venues, hour: at }).forEach(function (r) { crowdBy[r.id] = r; });
    T.get_specials(state, { venues: state.venues, hour: at }).forEach(function (r) { sp[r.id] = r; });
    var fc = pool.map(function (v) { return crowdBy[v.id]; });
    if (pool.length) {
      steps.push({ kind: 'call', tool: at === now ? 'get_live_crowd' : 'get_forecast', args: at === now ? { ids: pool.length + ' venues' } : { ids: pool.length + ' venues', hour: BZ.fmtHour(at) } });
      steps.push({ kind: 'result', title: '→ ' + crowdSummary(fc), body: '' });
    }

    if (pool.length) {
      var liveDeals = pool.filter(function (v) { return sp[v.id].deal && sp[v.id].deal.status === 'live'; }).length;
      var hhs = pool.filter(function (v) { return sp[v.id].happyHour && sp[v.id].happyHour.active; }).length;
      steps.push({ kind: 'call', tool: 'get_specials', args: { ids: pool.length + ' venues', at: BZ.fmtHour(at) } });
      steps.push({ kind: 'result', title: '→ ' + liveDeals + ' with a deal live, ' + hhs + ' in happy hour', body: '' });
    }

    // Soft filters: crowd, music, specials. `noun` names the filter if it has to be dropped.
    var list = pool.slice();
    function keep(label, noun, fn) {
      var next = list.filter(fn);
      steps.push({ kind: 'think', title: 'Keep ' + label, body: next.length + ' of ' + list.length + ' left' + (next.length ? ': ' + BZ.esc(next.slice(0, 4).map(function (v) { return v.name; }).join(', ')) + (next.length > 4 ? ', \u2026' : '') : '') });
      if (!next.length) { relaxed.push(noun); steps.push({ kind: 'warn', title: 'None fit, so I dropped ' + noun + ' and ranked the ' + list.length + ' from before.' }); return false; }
      list = next;
      return true;
    }
    if (f.happy) {
      var latest = Math.max.apply(null, state.venues.map(function (v) { return v.happyHour ? v.happyHour.end : 0; }));
      if (!list.some(function (v) { return sp[v.id] && sp[v.id].happyHour && sp[v.id].happyHour.active; })) {
        steps.push({ kind: 'warn', title: 'No happy hour runs at ' + BZ.fmtHour(at) + '. The latest one ends at ' + BZ.fmtHour(latest) + '. Looking for deals instead.' });
        swapped = 'No happy hour runs at ' + BZ.fmtHour(at) + ' (the latest ends at ' + BZ.fmtHour(latest) + '), so these have a deal live instead.';
        f.happy = false; f.deal = true;
      } else keep('venues in happy hour', 'happy hour', function (v) { return sp[v.id].happyHour && sp[v.id].happyHour.active; });
    }
    if (f.deal && f.dealRe) {
      // A specific deal ("no cover", "2-for-1"): if none is live, show when it runs tonight.
      var liveNamed = list.filter(function (v) { var d = sp[v.id].deal; return d && d.status === 'live' && f.dealRe.test(d.title); });
      steps.push({ kind: 'think', title: 'Keep venues with \u201c' + f.dealWord + '\u201d live at ' + BZ.fmtHour(at), body: liveNamed.length + ' of ' + list.length + ' left' });
      if (liveNamed.length) list = liveNamed;
      else {
        var later = list.filter(function (v) { var d = sp[v.id].deal; return d && d.status !== 'ended' && f.dealRe.test(d.title); });
        // Prefer venues that fit the rest of the request; otherwise say where it runs at all.
        var inPool = pool.filter(function (v) { return v.deal && f.dealRe.test(v.deal.title); });
        var any = inPool.length ? inPool : state.venues.filter(function (v) { return v.deal && f.dealRe.test(v.deal.title); });
        steps.push({ kind: 'warn', title: later.length ? 'None live yet. ' + later.length + ' start later tonight.' : 'None live at ' + BZ.fmtHour(at) + '. ' + (any.length ? 'The ' + any.length + ' tonight: ' + BZ.esc(any.map(function (v) { return v.name + ' ' + BZ.fmtWindow(v.deal.start, v.deal.end); }).join('; ')) + '.' : 'No venue runs one tonight.') });
        var runs = function (v) { return v.name + ' (' + v.deal.title + ', ' + BZ.fmtWindow(v.deal.start, v.deal.end) + ', ' + BZ.dealAt(v.deal, at) + ')'; };
        dealMiss = later.length ? 'Nothing has \u201c' + f.dealWord + '\u201d live at ' + BZ.fmtHour(at) + '. These start later tonight.' :
          inPool.length ? 'Nothing has \u201c' + f.dealWord + '\u201d live at ' + BZ.fmtHour(at) + '. Tonight it ran at ' + inPool.map(runs).join(', ') + '.' :
          any.length ? 'Nothing that fits the rest of your request runs \u201c' + f.dealWord + '\u201d tonight. Elsewhere: ' + any.map(runs).join(', ') + '.' :
          'No venue in the data runs \u201c' + f.dealWord + '\u201d tonight.';
        list = later.length ? later : any;
      }
    } else if (f.deal) keep('venues with a deal or happy hour live', 'the deal', function (v) {
      var s = sp[v.id];
      return (s.deal && s.deal.status === 'live') || (s.happyHour && s.happyHour.active);
    });
    if (f.offers.length) keep('deals or happy hours that mention ' + f.offers.map(function (o) { return o.word; }).join(' or '), 'the drink you named', function (v) {
      return f.offers.some(function (o) { return (v.deal && v.deal.status !== 'ended' && o.re.test(v.deal.title)) || (v.happyHour && o.re.test(v.happyHour.offer)); });
    });
    // The app only knows what is playing now, not later in the night.
    if (f.genres.length) keep('music: ' + f.genres.join(' or ') + (at !== now ? ' (what is playing now; the data has no later set times)' : ''), 'the music', function (v) {
      return f.genres.some(function (g) { return g === 'rock' ? /rock/i.test(v.nowPlaying) : v.nowPlaying === g || new RegExp(g, 'i').test(v.about || ''); });
    });
    if (f.crowd === 'quiet') keep('under 50% full', 'the crowd limit (nothing under 50% full)', function (v) { return crowdBy[v.id].percent < 50; });
    if (f.crowd === 'notBusy') keep('under 65% full', 'the crowd limit (nothing under 65% full)', function (v) { return crowdBy[v.id].percent < 65; });
    if (f.crowd === 'busy') keep('50% full or more', 'the crowd floor', function (v) { return crowdBy[v.id].percent >= 50; });
    if (f.rising) keep('filling up', '\u201cfilling up\u201d', function (v) { return crowdBy[v.id].trend === 'rising'; });

    // Rank.
    var from = f.near || state.origin;
    var by = f.nearest ? 'distance' : f.crowd === 'packed' ? 'fullest' : f.crowd === 'quiet' ? 'quietest' : f.priceMax === 1 && !f.crowd ? 'worth going, cheapest first' : 'worth going';
    var scored = list.map(function (v) {
      var c = crowdBy[v.id];
      var s = sp[v.id] || {};
      var mi = BZ.walkMiles(from, v);
      var dealLive = s.deal && s.deal.status === 'live';
      // Worth going: lively but not a wait, a deal running, filling up, close by.
      var crowdFit = 40 - Math.abs(c.percent - 70) * 0.6;
      var score = crowdFit + (dealLive ? 18 : 0) + (s.happyHour && s.happyHour.active ? 10 : 0) + (c.trend === 'rising' ? 6 : 0) - mi * 12;
      if (by === 'distance') score = -mi;
      if (by === 'fullest') score = c.percent;
      if (by === 'quietest') score = -c.percent;
      if (by === 'worth going, cheapest first') score -= v.price * 30;
      return { v: v, c: c, s: s, mi: mi, score: Math.round(score) };
    }).sort(function (a, b) { return b.score - a.score; });
    var limit = f.limit || 5;
    var top = scored.slice(0, limit);
    steps.push({ kind: 'call', tool: 'rank', args: { venues: list.length, by: by, at: BZ.fmtHour(at), limit: limit } });
    if (by.indexOf('worth going') === 0) steps.push({ kind: 'result', title: 'score = crowd fit (best near 70% full) + live deal + happy hour + filling up − walk', body: rankBody(top) });
    else steps.push({ kind: 'result', title: '→ ranked by ' + by, body: rankBody(top) });

    var results = top.map(function (r) { return reasons(r, f, at, now); });
    var summary;
    var narrowed = filters.length > 1 || f.features.length;
    if (dealMiss) summary = dealMiss + (results.length ? ' ' + top[0].v.name + ' is first: ' + firstLine(top[0], at, now) + '.' : '');
    else if (!results.length) summary = 'Nothing in the data fits that at ' + BZ.fmtHour(at) + '.';
    else {
      var t = top[0];
      summary = scored.length === 1 ? 'One place fits: ' + t.v.name + ', ' + firstLine(t, at, now) + '.' :
        (!narrowed ? 'Nothing narrowed it down, so I ranked all ' + scored.length + ' open venues. ' : scored.length + ' places fit. ') + t.v.name + ' comes first: ' + firstLine(t, at, now) + '.';
    }
    if (swapped) summary = swapped + ' ' + summary;
    if (relaxed.length) summary += ' No venue matched every part, so I dropped ' + relaxed.join(' and ') + '.';
    if (f.unknown.length) summary += ' I ignored ' + f.unknown.map(quote).join(', ') + ': the data has no field for ' + (f.unknown.length > 1 ? 'them' : 'it') + '.';
    if (timeNote) summary += ' ' + timeNote;
    steps.push({ kind: 'answer', title: BZ.esc(summary) });
    return { steps: steps, results: results, summary: summary, at: at };
  }

  function lookup(f, state, at, atLabel, steps, timeNote) {
    var T = BZ.tools, v = f.venue, now = state.hour;
    steps.push({ kind: 'call', tool: 'get_live_crowd', args: { ids: [v.id] } });
    steps.push({ kind: 'result', title: '→ ' + v.fillPercent + '% full now, ' + BZ.levelLabel(v.level).toLowerCase() + ', ' + v.trend + ', playing ' + BZ.esc(v.nowPlaying) });
    var fc = T.get_forecast(state, { venues: [v], hour: at })[0];
    if (at !== now) {
      steps.push({ kind: 'call', tool: 'get_forecast', args: { ids: [v.id], hour: BZ.fmtHour(at) } });
      steps.push({ kind: 'result', title: '→ ' + fc.percent + '% full at ' + BZ.fmtHour(at) + ' (' + BZ.levelLabel(fc.level).toLowerCase() + ')' });
    }
    var s = T.get_specials(state, { venues: [v], hour: at })[0];
    steps.push({ kind: 'call', tool: 'get_specials', args: { ids: [v.id], at: BZ.fmtHour(at) } });
    steps.push({ kind: 'result', title: '→ ' + (s.deal ? s.deal.title + ' (' + s.deal.status + ', ' + BZ.fmtWindow(s.deal.start, s.deal.end) + ')' : 'no deal tonight') + (s.happyHour ? '; happy hour ' + BZ.fmtWindow(s.happyHour.start, s.happyHour.end) : '') });
    var open = BZ.openAt(v, at, state);
    var results = [reasons({ v: v, c: fc, s: s, mi: BZ.walkMiles(state.origin, v) }, f, at, now)];
    var lvl = ' (' + BZ.levelLabel(fc.level).toLowerCase() + (fc.trend !== 'steady' ? ', ' + fc.trend : '') + ').';
    var summary = !open ? v.name + ' is closed at ' + BZ.fmtHour(at) + ' (hours: ' + v.hours + ').' :
      at === now ? v.name + ' is ' + fc.percent + '% full right now' + lvl :
      v.name + ' is ' + v.fillPercent + '% full now. The forecast for ' + BZ.fmtHour(at) + ' is ' + fc.percent + '%' + lvl;
    // Too full: suggest something close by with room.
    if (fc.percent >= 70) {
      var alts = T.search_venues(state, { type: v.type === 'pub' ? ['pub', 'bar'] : [v.type], near: v, within_miles: 0.6, open_at: at, exclude: [v.id] });
      var altFc = T.get_forecast(state, { venues: alts, hour: at }).filter(function (r) { return r.percent < fc.percent - 15; }).sort(function (a, b) { return Math.abs(a.percent - 60) - Math.abs(b.percent - 60); }).slice(0, 2);
      steps.push({ kind: 'call', tool: 'search_venues', args: { type: [v.type], near: v.name, within_miles: 0.6, open_at: BZ.fmtHour(at) } });
      steps.push({ kind: 'result', title: '→ ' + alts.length + ' nearby, ' + altFc.length + ' with more room', body: '' });
      altFc.forEach(function (r) {
        var av = state.venues.filter(function (x) { return x.id === r.id; })[0];
        results.push(reasons({ v: av, c: r, s: T.get_specials(state, { venues: [av], hour: at })[0], mi: BZ.walkMiles(v, av), alt: v }, f, at, now));
      });
      if (altFc.length) summary += ' If that is too full, ' + results.slice(1).map(function (r) { return r.name; }).join(' and ') + ' nearby ' + (altFc.length > 1 ? 'have' : 'has') + ' more room.';
    }
    if (timeNote) summary += ' ' + timeNote;
    steps.push({ kind: 'answer', title: BZ.esc(summary) });
    return { steps: steps, results: results, summary: summary, at: at };
  }

  // ---------- Formatting ----------

  var CAN_DO_PLAIN = 'I can filter by venue type (bar, club, lounge, pub), price ($ to $$$), neighborhood or street, and distance from you. I can also use how full a place is or will be, the music playing, happy hours and tonight’s deals, the time tonight, and words in a venue’s description such as rooftop, darts or karaoke.';
  var CAN_DO = '<p>' + BZ.esc(CAN_DO_PLAIN) + '</p>';

  function quote(w) { return '“' + BZ.esc(w) + '”'; }
  function names(list) {
    if (!list.length) return '';
    return '<span class="t-names">' + BZ.esc(list.slice(0, 6).map(function (v) { return v.name; }).join(', ')) + (list.length > 6 ? ', +' + (list.length - 6) + ' more' : '') + '</span>';
  }
  function crowdSummary(fc) {
    var c = { quiet: 0, pickingUp: 0, busy: 0, packed: 0 };
    fc.forEach(function (r) { c[r.level] += 1; });
    return ['packed', 'busy', 'pickingUp', 'quiet'].filter(function (l) { return c[l]; }).map(function (l) { return c[l] + ' ' + BZ.levelLabel(l).toLowerCase(); }).join(', ');
  }
  function rankBody(top) {
    if (!top.length) return '';
    return '<ol class="t-rank">' + top.map(function (r) { return '<li><span>' + BZ.esc(r.v.name) + '</span><b>' + r.c.percent + '%</b></li>'; }).join('') + '</ol>';
  }
  function firstLine(r, at, now) {
    var bits = [r.c.percent + '% full ' + (at === now ? 'now' : 'at ' + BZ.fmtHour(at))];
    if (r.s.deal && r.s.deal.status === 'live') bits.push(r.s.deal.title + ' until ' + BZ.fmtHour(r.s.deal.end));
    bits.push(BZ.fmtMiles(r.mi) + ' away');
    return bits.join(', ');
  }

  // Why each result matched: what the request asked for, then useful context.
  function reasons(r, f, at, now) {
    var v = r.v, c = r.c, s = r.s || {};
    var matched = [], context = [];
    if (f.types && f.types.indexOf(v.type) >= 0) matched.push(BZ.typeLabel(v.type));
    if ((f.priceMax || f.priceMin) && (!f.priceMax || v.price <= f.priceMax) && (!f.priceMin || v.price >= f.priceMin)) matched.push(BZ.price(v.price) + ' for “' + f.priceWord + '”');
    if (f.hoods && f.hoods.indexOf(v.neighborhood) >= 0) matched.push(v.neighborhood);
    if (f.streets && f.streets.some(function (st) { return (v.address || '').indexOf(st) >= 0; })) matched.push('On ' + v.address.replace(/^\d+\s+/, ''));
    f.features.forEach(function (ft) {
      if (!ft.test(v)) return;
      if (ft.label === 'dancing' && v.type === 'club') matched.push('Dancing: it’s a club');
      else matched.push('“' + ft.label + '” is in its description');
    });
    f.genres.forEach(function (g) {
      if (g === 'rock' ? /rock/i.test(v.nowPlaying) : v.nowPlaying === g) matched.push('Playing ' + v.nowPlaying + ' now');
      else if (new RegExp(g, 'i').test(v.about || '')) matched.push(g + ' in its description');
    });
    // Filters that were loosened to find anything: say where a result falls short.
    var missed = [];
    if (f.priceMax && v.price > f.priceMax) missed.push(BZ.price(v.price) + ', above \u201c' + f.priceWord + '\u201d');
    if (f.priceMin && v.price < f.priceMin) missed.push(BZ.price(v.price) + ', below \u201c' + f.priceWord + '\u201d');
    if (f.types && f.types.indexOf(v.type) < 0 && !r.alt) missed.push('A ' + v.type + ', not a ' + (f.typeWord === 'bar' ? 'bar' : f.types[0]));
    if (f.hoods && f.hoods.indexOf(v.neighborhood) < 0) missed.push('In ' + v.neighborhood);
    if (f.within && r.mi > f.within && !r.alt) missed.push(BZ.fmtMiles(r.mi) + ' away, farther than you asked');
    var dealLive = s.deal && s.deal.status === 'live';
    var dealFits = f.deal && (!f.dealRe || f.dealRe.test(s.deal ? s.deal.title : ''));
    var offerFits = function (t) { return f.offers.some(function (o) { return o.re.test(t); }); };
    if (dealLive) (dealFits || offerFits(s.deal.title) ? matched : context).push('Deal live at ' + BZ.fmtHour(at) + ': ' + s.deal.title);
    else if (s.deal && s.deal.status === 'upcoming') (dealFits || offerFits(s.deal.title) ? matched : context).push(s.deal.title + ', ' + BZ.fmtWindow(s.deal.start, s.deal.end));
    if (s.deal && s.deal.status === 'ended' && dealFits) missed.push(s.deal.title + ', ended at ' + BZ.fmtHour(s.deal.end));
    if (s.happyHour && !s.happyHour.active && offerFits(s.happyHour.offer)) matched.push('Happy hour ' + BZ.fmtWindow(s.happyHour.start, s.happyHour.end) + ': ' + s.happyHour.offer);
    if (s.happyHour && s.happyHour.active) (f.happy || (f.deal && !f.dealRe) || offerFits(s.happyHour.offer) ? matched : context).push('Happy hour: ' + s.happyHour.offer);
    var crowdText = c.percent + '% full ' + (at === now ? 'now' : 'at ' + BZ.fmtHour(at)) + (c.trend && c.trend !== 'steady' ? ', ' + c.trend : '');
    (f.crowd || f.rising || f.venue ? matched : context).push(crowdText);
    if (r.alt) context.push(BZ.fmtMiles(r.mi) + ' from ' + r.alt.name);
    else if ((f.within || f.nearest) && !(f.within && r.mi > f.within)) matched.push(BZ.fmtMiles(r.mi) + ' from ' + (f.nearLabel || 'you') + ', ' + BZ.walkMinutes(r.mi) + ' min walk');
    else context.push(BZ.fmtMiles(r.mi) + ' away');
    if (!f.genres.length) context.push('Playing ' + v.nowPlaying + (at === now ? '' : ' now'));
    return {
      id: v.id, name: v.name, type: v.type, hood: v.neighborhood, price: v.price, percent: c.percent, level: c.level || BZ.levelFor(c.percent),
      hour: at, matched: matched, missed: missed, context: context
    };
  }

  BZ.ask = { parse: parse, answer: answer };
})();
