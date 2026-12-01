/* The desktop's file system, built from window.PORTFOLIO and nothing else.
   Every folder, file, launcher row and phone card comes from the tree made here,
   so the desktop can never list something the rest of the site does not know about.

   Node shapes:
     folder  { id, type: 'folder', label, sub, parent, children: [ids], header, group }
     item    { id, type: 'item', kind, label, sub, parent, item, header, group }
   `header` is the role or project an item belongs to (org, role, dates, summary, tech). */
(function () {
  var P = window.PORTFOLIO;
  var nodes = new Map();

  function add(node) {
    node.children = node.children || [];
    nodes.set(node.id, node);
    if (node.parent && nodes.has(node.parent)) nodes.get(node.parent).children.push(node.id);
    return node;
  }

  function uniq(list) {
    var seen = new Set();
    return list.filter(function (x) { var k = x.toLowerCase(); if (seen.has(k)) return false; seen.add(k); return true; });
  }

  function joinMeta(parts) { return parts.filter(Boolean).join(' · '); }

  function addItem(raw, parent, group, header, label, sub) {
    return add({
      id: raw.id, type: 'item', kind: raw.kind, parent: parent, group: group, header: header || null,
      label: label || raw.title,
      sub: sub || raw.blurb || raw.note || (header && header.summary) || '',
      item: raw
    });
  }

  // Top-level folders, in the order they sit on the desktop.
  add({ id: 'work', type: 'folder', label: 'Work', group: 'work', parent: null });
  add({ id: 'projects', type: 'folder', label: 'Projects', group: 'projects', parent: null });
  add({ id: 'writing', type: 'folder', label: 'Writing', group: 'writing', parent: null });

  P.work.forEach(function (w) {
    var header = {
      title: w.org, role: w.role, status: w.status || '',
      meta: joinMeta([w.dates, w.location]), dates: w.dates || '', location: w.location || '', summary: w.summary || '',
      tech: uniq([].concat.apply([], w.items.map(function (i) { return i.tech || []; })))
    };
    add({ id: w.id, type: 'folder', label: w.org, sub: joinMeta([w.role, w.dates]), date: w.dates, group: 'work', parent: 'work', header: header });
    w.items.forEach(function (i) { addItem(i, w.id, 'work', header); });
  });

  P.projects.forEach(function (p) {
    var header = { title: p.title, role: '', status: '', meta: p.dates || '', dates: p.dates || '', summary: p.summary || '', tech: p.tech || [] };
    add({ id: p.id, type: 'folder', label: p.title, sub: p.summary, date: p.dates, group: 'projects', parent: 'projects', header: header });
    p.items.forEach(function (i) { addItem(i, p.id, 'projects', header); });
  });

  // A piece of writing with a single page is shown as that page, not as a folder of one.
  P.writing.forEach(function (w) {
    var header = { title: w.title, role: '', status: '', meta: '', dates: '', summary: w.summary || '', tech: [] };
    if (w.items.length === 1) {
      addItem(w.items[0], 'writing', 'writing', header, w.title, w.summary);
    } else {
      add({ id: w.id, type: 'folder', label: w.title, sub: w.summary, group: 'writing', parent: 'writing', header: header });
      w.items.forEach(function (i) { addItem(i, w.id, 'writing', header); });
    }
  });

  // Loose files on the desktop itself.
  var loose = [P.resume].concat(P.extras || []).filter(Boolean);
  loose.forEach(function (i) { addItem(i, null, 'desk', null); });

  function get(id) { return nodes.get(id); }

  // Root-first chain of folders that lead to a node, for the path bar.
  function pathOf(id) {
    var chain = [], n = get(id);
    while (n) { chain.unshift(n); n = n.parent ? get(n.parent) : null; }
    return chain;
  }

  function text(n) {
    var h = n.header || {}, i = n.item || {};
    return [n.label, n.sub, h.title, h.role, h.meta, h.status, h.summary, (h.tech || []).join(' '),
      i.title, i.blurb, i.note, (i.tech || []).join(' '), (i.points || []).join(' ')].join(' ').toLowerCase();
  }

  /* The launcher and the phone list both show the same index: groups of entries,
     each entry a folder with its files, or a single file. */
  var GROUPS = [
    { key: 'work', label: 'Work' },
    { key: 'projects', label: 'Projects' },
    { key: 'writing', label: 'Writing' },
    { key: 'desk', label: 'Also on the desktop' }
  ];

  function index() {
    return GROUPS.map(function (g) {
      var top = g.key === 'desk' ? loose.map(function (i) { return get(i.id); }) : get(g.key).children.map(get);
      var entries = top.map(function (n) {
        return { node: n, items: n.type === 'folder' ? n.children.map(get) : [] };
      });
      return { key: g.key, label: g.label, entries: entries };
    });
  }

  /* Every word of the query has to appear somewhere. An entry that matches keeps all its files;
     otherwise only the files that match are kept. */
  function search(query) {
    var words = (query || '').toLowerCase().split(/\s+/).filter(Boolean);
    var all = index();
    if (!words.length) return all;
    var hit = function (n) { var t = text(n); return words.every(function (w) { return t.indexOf(w) !== -1; }); };
    return all.map(function (g) {
      var entries = g.entries.map(function (e) {
        if (hit(e.node)) return e;
        var items = e.items.filter(hit);
        return items.length ? { node: e.node, items: items, partial: true } : null;
      }).filter(Boolean);
      return { key: g.key, label: g.label, entries: entries };
    }).filter(function (g) { return g.entries.length; });
  }

  // The front door: the first full-screen page of each role and project.
  function pinned(limit) {
    var out = [];
    ['work', 'projects'].forEach(function (root) {
      get(root).children.forEach(function (fid) {
        var first = get(fid).children.map(get).find(function (n) { return n.kind === 'showcase' && n.item.maximize; });
        if (first) out.push(first);
      });
    });
    return out.slice(0, limit || 6);
  }

  window.Desk = { P: P, get: get, pathOf: pathOf, index: index, search: search, pinned: pinned, roots: ['work', 'projects', 'writing'], loose: loose.map(function (i) { return i.id; }) };
})();
