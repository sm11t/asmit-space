/* Pipeline: a replay of one scheduled run of the data agents. The venue names
   and tonight's specials come from the app's state; the queries, scores and
   row counts are sample data. Nothing here calls an API. */
(function () {
  'use strict';
  var BZ = window.BZ, $ = BZ.$, $$ = BZ.$$;

  var logEl = $('#pipe-log'), tally = $('#pipe-tally'), btn = $('#pipe-run');
  var flow = $('#flow');
  var started = false;
  logEl.dataset.empty = 'Press Run it to replay a scheduled run.';

  function pick(state) {
    var v = state.venues;
    var byId = function (id) { return v.filter(function (x) { return x.id === id; })[0]; };
    // Prefer a mix of venues with and without a deal tonight, in the launch area.
    var core = v.filter(function (x) { return x.neighborhood === 'Lower East Side' || x.neighborhood === 'East Village'; });
    var withDeal = core.filter(function (x) { return x.deal; }).slice(0, 4);
    var without = core.filter(function (x) { return !x.deal; }).slice(0, 1);
    var dupOf = byId('hair-of-the-dog') || core[0];
    var picked = withDeal.concat(without).filter(function (x) { return x !== dupOf; });
    return { picked: picked, dupOf: dupOf };
  }

  function script(state) {
    var p = pick(state), steps = [];
    var dupName = p.dupOf.name + ' NYC';
    var proposed = p.picked.concat([{ name: dupName, dup: true }]);
    function step(agent, kind, extra) { return Object.assign({ cls: 'agent-' + agent, node: agent, label: { sched: 'schedule', scout: 'scout', deals: 'deals', verify: 'verifier', pinecone: 'verifier', db: 'supabase' }[agent], kind: kind }, extra); }

    steps.push(step('sched', 'think', { title: 'Run started: Lower East Side and East Village' }));
    steps.push(step('scout', 'call', { tool: 'places.searchText', args: { textQuery: 'bars in Lower East Side, New York' } }));
    steps.push(step('scout', 'result', { title: '→ 20 places' }));
    steps.push(step('scout', 'call', { tool: 'places.searchText', args: { textQuery: 'cocktail bars in East Village, New York' } }));
    steps.push(step('scout', 'result', { title: '→ 20 places' }));
    steps.push(step('scout', 'think', { title: 'Proposes ' + proposed.length + ' records with new details', body: '<span class="t-names">' + BZ.esc(proposed.map(function (x) { return x.name; }).join(', ')) + '</span>' }));

    var attached = 0;
    p.picked.forEach(function (v, i) {
      var src = i % 2 ? 'read_instagram' : 'read_website';
      steps.push(step('deals', 'call', { tool: src, args: src === 'read_instagram' ? { venue: v.name, posts: 3 } : { venue: v.name } }));
      if (v.deal) {
        attached += 1;
        steps.push(step('deals', 'result', { title: '→ ' + BZ.esc(v.deal.title) + ', ' + BZ.fmtWindow(v.deal.start, v.deal.end) }));
      } else {
        steps.push(step('deals', 'result', { title: '→ nothing posted for tonight' }));
      }
    });

    steps.push(step('verify', 'call', { tool: 'embed', args: { records: proposed.length } }));
    steps.push(step('verify', 'result', { title: '→ ' + proposed.length + ' vectors' }));
    steps.push(step('pinecone', 'call', { tool: 'index.query', args: { record: dupName, topK: 3 } }));
    steps.push(step('pinecone', 'result', { title: '→ ' + BZ.esc(p.dupOf.name) + ' 0.97, same address (' + BZ.esc(p.dupOf.address || '') + ')' }));
    steps.push(step('verify', 'warn', { title: 'Duplicate: “' + BZ.esc(dupName) + '” is ' + BZ.esc(p.dupOf.name) + '. Dropped, not written twice.' }));
    steps.push(step('pinecone', 'call', { tool: 'index.query', args: { records: p.picked.length, topK: 3 } }));
    steps.push(step('pinecone', 'result', { title: '→ each matches its own venue (0.98 to 0.99): update in place' }));
    steps.push(step('verify', 'think', { title: 'Check each special against the venue’s hours', body: attached + ' of ' + attached + ' fall inside opening hours' }));

    var rows = p.picked.length + attached;
    steps.push(step('db', 'call', { tool: 'supabase.upsert', args: { table: 'venues', rows: p.picked.length } }));
    steps.push(step('db', 'result', { title: '→ ok' }));
    steps.push(step('db', 'call', { tool: 'supabase.upsert', args: { table: 'deals', rows: attached } }));
    steps.push(step('db', 'result', { title: '→ ok' }));
    steps.push(step('sched', 'answer', { title: 'Run finished. ' + rows + ' rows written, 1 duplicate dropped. The app reads the new rows on its next refresh.' }));

    return { steps: steps, proposed: proposed.length, attached: attached, dropped: 1, rows: rows, dup: dupName, dupOf: p.dupOf };
  }

  function light(node) {
    $$('[data-node]', flow).forEach(function (n) {
      var on = n.dataset.node === node || (node === 'pinecone' && n.dataset.node === 'verify');
      if (n.classList.contains('on') && !on) n.classList.add('done');
      n.classList.toggle('on', on);
    });
  }

  function run() {
    var state = BZ.app.state;
    if (!state) return;
    started = true;
    var r = script(state);
    tally.innerHTML = '<div class="wide"><dt>Running</dt><dd>The tally appears when the run finishes.</dd></div>';
    $$('[data-node]', flow).forEach(function (n) { n.classList.remove('on', 'done'); });
    btn.disabled = true;
    BZ.play(logEl, r.steps, { scroller: logEl.parentNode, onStep: function (s) { light(s.node); } }).then(function (done) {
      btn.disabled = false;
      if (!done) return;
      btn.textContent = 'Run it again';
      $$('[data-node]', flow).forEach(function (n) { n.classList.remove('on'); n.classList.add('done'); });
      tally.innerHTML =
        '<div><dt>Records proposed</dt><dd>' + r.proposed + '</dd></div>' +
        '<div><dt>Specials attached</dt><dd>' + r.attached + '</dd></div>' +
        '<div><dt>Duplicates dropped</dt><dd>' + r.dropped + '</dd></div>' +
        '<div><dt>Rows written</dt><dd>' + r.rows + '</dd></div>' +
        '<div class="wide"><dt>What the verifier caught</dt><dd>The scout found <b>' + BZ.esc(r.dup) + '</b> as a new listing. Its vector sat at 0.97 next to ' + BZ.esc(r.dupOf.name) + ' at the same address, so the verifier dropped it instead of adding the venue twice. The specials above are tonight’s deals from the app’s own data.</dd></div>';
    });
  }

  btn.addEventListener('click', run);
  // Replay once the first time the tab opens, so it never sits empty.
  BZ.onTab.push(function (id) { if (id === 'tab-pipe' && !started && BZ.app.state) run(); });
  BZ.onState(function () {
    if (!started && !$('#panel-pipe').hidden) run();
  });
})();
