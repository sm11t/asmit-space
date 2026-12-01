/* The desktop: icons, folders, notes, pages in windows, the dock, the launcher,
   deep links, and the phone list. Content comes from Desk (model.js); windows from WM (wm.js). */
(function () {
  var D = window.Desk, P = D.P;
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var phoneQuery = window.matchMedia('(max-width: 719px)');
  var reduced = document.documentElement.classList.contains('static');

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function icon(id, size) {
    size = size || 18;
    return '<svg aria-hidden="true" width="' + size + '" height="' + size + '"><use href="#' + id + '"/></svg>';
  }
  function iconFor(n) {
    if (n.type === 'folder') return 'u-folder';
    if (n.id === 'resume') return 'u-doc';
    if (n.id === 'space') return 'u-orb';
    if (n.item && n.item.icon && document.getElementById('u-' + n.item.icon)) return 'u-' + n.item.icon;
    return { showcase: 'u-page', card: 'u-note', external: 'u-link' }[n.kind] || 'u-page';
  }
  function host(href) { try { return new URL(href, location.href).host.replace(/^www\./, ''); } catch (e) { return href; } }
  function tagFor(n) {
    if (n.type === 'folder') {
      var files = n.children.filter(function (id) { return D.get(id).kind !== 'card'; }).length;
      if (!files) return 'Notes';
      return files + (files === 1 ? ' item' : ' items');
    }
    if (n.kind === 'external') return host(n.item.href);
    if (n.kind === 'card') return 'Notes';
    return 'Page';
  }
  // A real address for every node, so a link can also be opened in a new tab or copied.
  function hrefFor(n) {
    if (n.type === 'item' && n.kind !== 'card') return n.item.href;
    return '#open=' + n.id;
  }
  function linkAttrs(n) {
    var ext = n.type === 'item' && n.kind === 'external';
    return 'href="' + esc(hrefFor(n)) + '" data-open="' + esc(n.id) + '"' + (ext ? ' target="_blank" rel="noopener"' : '');
  }
  function chips(list) {
    if (!list || !list.length) return '';
    return '<ul class="chips" aria-label="Tools">' + list.map(function (t) { return '<li>' + esc(t) + '</li>'; }).join('') + '</ul>';
  }
  function personLink(label) {
    return (P.person.links || []).find(function (l) { return l.label === label; });
  }

  // Header of a role or project: who, what, when, and the stack.
  function headerHTML(h, group) {
    if (!h) return '';
    var eyebrow = { work: 'Work', projects: 'Project', writing: 'Writing' }[group] || '';
    return '<header class="fh">' +
      '<p class="fh-eyebrow">' + esc(eyebrow) + (h.status ? '<span class="pill">' + esc(h.status) + '</span>' : '') + '</p>' +
      '<h3 class="fh-title">' + esc(h.title) + '</h3>' +
      (h.role ? '<p class="fh-role">' + esc(h.role) + '</p>' : '') +
      (h.meta ? '<p class="fh-meta">' + esc(h.meta) + '</p>' : '') +
      (h.summary ? '<p class="fh-sum">' + esc(h.summary) + '</p>' : '') +
      chips(h.tech) +
    '</header>';
  }

  /* ---------- Opening things ---------- */

  function isPhone() { return phoneQuery.matches; }

  function open(id) {
    var n = D.get(id);
    if (!n) return;
    if (isPhone()) return phoneReveal(n);
    if (n.type === 'folder') return openFolder(id);
    if (n.kind === 'external') { window.open(n.item.href, '_blank', 'noopener'); return; }
    if (n.kind === 'card') return openCard(n);
    return openShowcase(n);
  }

  // Plain clicks open in a window; modified clicks keep the browser's own behaviour.
  document.addEventListener('click', function (e) {
    var a = e.target.closest('[data-open]');
    if (!a || e.defaultPrevented) return;
    if (a.tagName === 'A' && (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0)) return;
    var n = D.get(a.dataset.open);
    if (!n) return;
    if (isPhone() && a.tagName === 'A' && !/^#/.test(a.getAttribute('href'))) return;  // phone: pages open as pages
    e.preventDefault();
    if (a.closest('#launcher')) { q.value = ''; q.blur(); }
    closeLauncher();
    open(n.id);
  });

  function setHash(id) {
    var url = id ? '#open=' + id : location.pathname + location.search;
    if (location.hash !== (id ? '#open=' + id : '')) history.replaceState(null, '', url);
  }
  function hashId() {
    var m = /^#open=([\w-]+)$/.exec(location.hash);
    return m ? m[1] : null;
  }

  function common() {
    return {
      onFocus: function (w) { setHash(w.nodeId); },
      onClose: function () { setTimeout(function () { if (!WM.list().length) setHash(null); }); }
    };
  }

  /* ---------- Folder windows ---------- */

  function openFolder(id) {
    var existing = WM.find(function (w) { return w.folder && w.folder.cur === id; });
    if (existing) { WM.focus(existing); existing.el.focus({ preventScroll: true }); return; }
    var n = D.get(id), c = common();
    var win = WM.open({ title: n.label, icon: 'u-folder', w: 880, h: 580, onFocus: c.onFocus, onClose: c.onClose });
    win.nodeId = id;
    win.folder = { hist: [id], cur: id };
    win.body.innerHTML =
      '<div class="fv">' +
        '<div class="fv-path">' +
          '<button type="button" class="fv-back" aria-label="Back">' + icon('u-back', 16) + '</button>' +
          '<nav class="fv-crumbs" aria-label="Path"><ol></ol></nav>' +
          '<span class="fv-count" aria-live="polite"></span>' +
        '</div>' +
        '<div class="fv-main">' +
          '<nav class="fv-side" aria-label="Places">' + sidebarHTML() + '</nav>' +
          '<div class="fv-content"></div>' +
        '</div>' +
      '</div>';
    var back = $('.fv-back', win.body);
    back.addEventListener('click', function () { goBack(win); });
    win.body.addEventListener('click', function (e) {
      var b = e.target.closest('[data-nav]');
      if (!b) return;
      e.preventDefault(); e.stopPropagation();
      navigate(win, b.dataset.nav);
    });
    // Backspace and Alt+Left go back, as in a file manager.
    win.el.addEventListener('keydown', function (e) {
      if ((e.key === 'Backspace' && !/INPUT|TEXTAREA/.test(e.target.tagName)) || (e.altKey && e.key === 'ArrowLeft')) { e.preventDefault(); goBack(win); }
    });
    renderFolder(win);
    setHash(id);
  }

  function sidebarHTML() {
    var places = D.roots.map(D.get).concat(D.loose.map(D.get));
    var gh = personLink('GitHub'), li = personLink('LinkedIn');
    return '<p class="fv-side-k">Places</p><ul>' +
      places.map(function (p) {
        var attr = p.type === 'folder' ? 'href="#open=' + esc(p.id) + '" data-nav="' + esc(p.id) + '"' : linkAttrs(p);
        return '<li><a class="side-link" ' + attr + '>' + icon(iconFor(p), 16) + '<span>' + esc(p.label) + '</span></a></li>';
      }).join('') + '</ul>' +
      '<p class="fv-side-k">Elsewhere</p><ul>' +
      [gh && ['u-github', gh], li && ['u-linkedin', li]].filter(Boolean).map(function (x) {
        return '<li><a class="side-link" href="' + esc(x[1].href) + '" target="_blank" rel="noopener">' + icon(x[0], 16) + '<span>' + esc(x[1].label) + '</span></a></li>';
      }).join('') + '</ul>';
  }

  function navigate(win, id) {
    if (id === win.folder.cur) return;
    win.folder.hist.push(id);
    renderFolder(win);
  }

  function goBack(win) {
    var f = win.folder, cur = D.get(f.cur);
    if (f.hist.length > 1) f.hist.pop();
    else if (cur.parent) f.hist = [cur.parent];
    else return;
    renderFolder(win);
  }

  function renderFolder(win) {
    var f = win.folder, id = f.hist[f.hist.length - 1], n = D.get(id);
    f.cur = id; win.nodeId = id;
    WM.setTitle(win, n.label);
    if (WM.focused() === win) setHash(id);

    var back = $('.fv-back', win.body);
    back.disabled = f.hist.length === 1 && !n.parent;

    var path = D.pathOf(id);
    $('.fv-crumbs ol', win.body).innerHTML = path.map(function (p, i) {
      var last = i === path.length - 1;
      return '<li>' + (last
        ? '<span aria-current="location">' + esc(p.label) + '</span>'
        : '<a href="#open=' + esc(p.id) + '" data-nav="' + esc(p.id) + '">' + esc(p.label) + '</a>') + '</li>';
    }).join('');
    $('.fv-count', win.body).textContent = tagFor(n);

    win.body.querySelectorAll('.side-link[data-nav]').forEach(function (a) {
      a.classList.toggle('on', a.dataset.nav === path[0].id);
    });

    var kids = n.children.map(D.get);
    var content = $('.fv-content', win.body);
    var html;
    if (n.header) {
      // Notes read best in place; pages and links stay as files to open.
      var notes = kids.filter(function (k) { return k.kind === 'card'; });
      var files = kids.filter(function (k) { return k.kind !== 'card'; });
      html = headerHTML(n.header, n.group) + notes.map(notesHTML).join('') +
        (files.length ? '<p class="fv-k">Inside</p><ul class="tiles">' + files.map(tileHTML).join('') + '</ul>' : '');
    } else {
      html = '<h3 class="fv-h">' + esc(n.label) + '</h3><ul class="rows">' + kids.map(rowHTML).join('') + '</ul>';
    }
    content.innerHTML = html;
    content.scrollTop = 0;
  }

  // One line per role, project or piece of writing in a top-level folder.
  function rowHTML(n) {
    var nav = n.type === 'folder';
    var attr = nav ? 'href="#open=' + esc(n.id) + '" data-nav="' + esc(n.id) + '"' : linkAttrs(n);
    var side = n.date || (n.header && n.header.status) || '';
    var sub = n.group === 'work' ? n.header.role : n.sub;
    return '<li><a class="row" ' + attr + '>' +
      '<span class="row-ico">' + icon(iconFor(n), 22) + '</span>' +
      '<span class="row-main"><span class="row-t">' + esc(n.label) +
        (n.header && n.header.status ? '<span class="pill">' + esc(n.header.status) + '</span>' : '') +
      '</span><span class="row-s">' + esc(sub) + '</span></span>' +
      '<span class="row-d">' + esc(n.date || '') + '</span>' +
      icon('u-chev', 14) +
    '</a></li>';
  }

  // A file inside a role or project, shown large enough to read what it is.
  function tileHTML(n) {
    var i = n.item, sub;
    if (n.kind === 'card') sub = (i.points || [])[0] || '';
    else if (n.kind === 'external') sub = '';
    else sub = i.blurb || '';
    return '<li><a class="tile tile-' + esc(n.kind) + '" ' + linkAttrs(n) + '>' +
      '<span class="tile-ico">' + icon(iconFor(n), 26) + '</span>' +
      '<span class="tile-t">' + esc(n.label) + '</span>' +
      (sub ? '<span class="tile-s">' + esc(sub) + '</span>' : '') +
      '<span class="tile-tag">' + esc(tagFor(n)) + (n.kind === 'external' ? ' ' + icon('u-out', 12) : '') +
        (n.kind === 'showcase' ? '<code>' + esc(i.href) + '</code>' : '') + '</span>' +
    '</a></li>';
  }

  /* ---------- Notes (card) windows ---------- */

  function notesHTML(n) {
    var i = n.item;
    return '<ul class="cv-points">' + (i.points || []).map(function (p) { return '<li>' + esc(p) + '</li>'; }).join('') + '</ul>' +
      (i.link ? '<a class="btn" href="' + esc(i.link.href) + '" target="_blank" rel="noopener">' + esc(i.link.label) + icon('u-out', 14) + '</a>' : '');
  }

  function openCard(n) {
    var existing = WM.find(function (w) { return w.nodeId === n.id && !w.folder; });
    if (existing) { WM.focus(existing); existing.el.focus({ preventScroll: true }); return; }
    var c = common(), i = n.item, h = Object.assign({}, n.header || {}, { tech: i.tech || (n.header && n.header.tech) });
    var win = WM.open({ title: i.title, icon: 'u-note', w: 620, h: 640, onFocus: c.onFocus, onClose: c.onClose });
    win.nodeId = n.id;
    win.body.innerHTML = '<article class="cv">' + headerHTML(h, n.group) + notesHTML(n) + '</article>';
    WM.fit(win);
    setHash(n.id);
  }

  /* ---------- Page (showcase) windows ---------- */

  function openShowcase(n) {
    var existing = WM.find(function (w) { return w.nodeId === n.id && !w.folder; });
    if (existing) { WM.focus(existing); existing.el.focus({ preventScroll: true }); return; }
    var c = common(), i = n.item;
    var ctx = n.header && n.header.title !== i.title ? n.header.title : '';
    var win = WM.open({ title: i.title, context: ctx, icon: iconFor(n), w: 1120, h: 740, maximize: !!i.maximize, onFocus: c.onFocus, onClose: c.onClose });
    win.nodeId = n.id;
    win.el.classList.add('win-page');

    var tab = document.createElement('a');
    tab.className = 'ctl ctl-tab';
    tab.href = i.href; tab.target = '_blank'; tab.rel = 'noopener';
    tab.setAttribute('aria-label', 'Open ' + i.title + ' in a new tab'); tab.title = 'Open in a new tab';
    tab.innerHTML = icon('u-out', 16);
    win.ctl.prepend(tab);

    win.body.innerHTML = '<div class="sv-load" role="status"><span class="sv-spin" aria-hidden="true"></span><span>Opening ' + esc(i.title) + '</span></div>';
    var frame = document.createElement('iframe');
    frame.title = i.title;
    frame.src = i.href;
    frame.setAttribute('allow', 'fullscreen; autoplay');
    frame.addEventListener('load', function () {
      win.body.classList.add('loaded');
      wireFrame(win, frame);
    });
    win.body.appendChild(frame);
    setHash(n.id);
  }

  /* Pages on this site are same-origin, so a click or Escape inside one can still
     reach the window around it. If that ever fails, the window simply keeps working without it. */
  function wireFrame(win, frame) {
    try {
      var doc = frame.contentDocument;
      if (!doc) return;
      doc.addEventListener('pointerdown', function () { WM.focus(win); }, true);
      doc.addEventListener('keydown', function (e) {
        if (e.key === 'Escape' && !e.defaultPrevented) WM.close(win);
      });
    } catch (err) { /* a cross-origin page keeps its own focus */ }
  }

  /* ---------- Desktop surface ---------- */

  // A summary's first sentence, and whatever follows it.
  function split(text) {
    var i = (text || '').indexOf('. ');
    return i < 0 ? [text || '', ''] : [text.slice(0, i + 1), text.slice(i + 2)];
  }

  function pinSub(n) {
    var h = n.header;
    if (n.label !== h.title) return n.label;
    return n.group === 'work' ? h.role : split(h.summary)[0].replace(/\.$/, '');
  }

  function renderDesk() {
    var glyph = { work: 'g-work', projects: 'g-projects', writing: 'g-writing' };
    var html = D.roots.map(function (id) {
      var n = D.get(id);
      return '<li><a class="dicon" href="#open=' + id + '" data-open="' + id + '">' +
        '<svg class="dicon-art" viewBox="0 0 64 64" aria-hidden="true"><use href="#i-folder"/><use href="#' + glyph[id] + '" x="22" y="29" width="20" height="20"/></svg>' +
        '<span class="dicon-l">' + esc(n.label) + '</span></a></li>';
    }).join('') + D.loose.map(function (id) {
      var n = D.get(id), art = id === 'resume' ? 'i-doc' : id === 'space' ? 'i-orb' : 'i-doc';
      if (n.item.icon && document.getElementById('i-' + n.item.icon)) art = 'i-' + n.item.icon;
      return '<li><a class="dicon" ' + linkAttrs(n) + '>' +
        '<svg class="dicon-art" viewBox="0 0 64 64" aria-hidden="true"><use href="#' + art + '"/></svg>' +
        '<span class="dicon-l">' + esc(n.label) + '</span></a></li>';
    }).join('');
    $('#desk-icons').innerHTML = html;

    $('#wg-name').textContent = P.person.name;
    $('#wg-line').textContent = P.person.line;
    $('#wg-loc').textContent = P.person.location;
    $('#wg-pins').innerHTML = D.pinned(6).map(function (n) {
      return '<li><a class="pin" ' + linkAttrs(n) + '>' +
        '<span class="pin-t">' + esc(n.header ? n.header.title : n.label) + '</span>' +
        '<span class="pin-s">' + esc(pinSub(n)) + '</span>' +
        icon('u-chev', 14) + '</a></li>';
    }).join('');

    var gh = personLink('GitHub'), li = personLink('LinkedIn');
    var ext = $('#dk-ext');
    ext.innerHTML = [gh && ['u-github', gh], li && ['u-linkedin', li]].filter(Boolean).map(function (x) {
      return '<a class="dk-btn" href="' + esc(x[1].href) + '" target="_blank" rel="noopener" aria-label="' + esc(x[1].label) + ' (opens a new tab)" title="' + esc(x[1].label) + '">' + icon(x[0], 18) + '</a>';
    }).join('');
  }

  /* ---------- Dock: running windows, clock ---------- */

  function renderTasks() {
    var list = WM.list(), f = WM.focused();
    $('#tasks').innerHTML = list.map(function (w) {
      var on = f === w && !w.min;
      return '<li><button type="button" class="task' + (on ? ' on' : '') + (w.min ? ' min' : '') + '" data-win="' + w.id + '" aria-pressed="' + on + '" title="' + esc(w.title) + '">' +
        icon(w.icon || 'u-page', 16) + '<span>' + esc(w.title) + '</span></button></li>';
    }).join('');
    $('#dock').classList.toggle('has-tasks', list.length > 0);
    $('#tb-active').textContent = f ? f.title : 'Desktop';
  }
  $('#tasks').addEventListener('click', function (e) {
    var b = e.target.closest('[data-win]');
    if (!b) return;
    var w = WM.find(function (x) { return x.id === b.dataset.win; });
    if (!w) return;
    if (WM.focused() === w && !w.min) WM.minimize(w);
    else { WM.focus(w); w.el.focus({ preventScroll: true }); }
  });
  WM.onChange(renderTasks);

  function tick() {
    var now = new Date(), tz = 'America/New_York';
    var t = now.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', timeZone: tz });
    var d = now.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', timeZone: tz });
    var el = $('#clock');
    el.innerHTML = '<span class="ck-t">' + esc(t) + '</span><span class="ck-d">' + esc(d) + '</span>';
    el.setAttribute('datetime', now.toISOString());
    el.title = 'Time in New York';
    setTimeout(tick, 60000 - (now.getSeconds() * 1000 + now.getMilliseconds()) + 50);
  }

  /* ---------- Launcher and search ---------- */

  var launcher = $('#launcher'), q = $('#q'), launchBtn = $('#launch');

  function launcherRows(groups) {
    if (!groups.length) return '<p class="ln-empty">Nothing here matches “' + esc(q.value.trim()) + '”.</p>';
    return groups.map(function (g) {
      return '<p class="ln-group">' + esc(g.label) + '</p><ul class="ln-ul">' + g.entries.map(function (e) {
        var n = e.node;
        // A folder with one file opens that file directly; the window still shows where it came from.
        if (n.type === 'folder' && n.children.length === 1) {
          var only = D.get(n.children[0]);
          return lnRow(only, n.label, n.group === 'work' ? n.sub : (n.date || ''), false);
        }
        if (n.type === 'item') return lnRow(n, n.label, n.sub, false);
        return lnRow(n, n.label, n.group === 'work' ? n.sub : (n.date || ''), false) +
          e.items.map(function (i) { return lnRow(i, i.label, i.kind === 'external' ? host(i.item.href) : (i.item.blurb || ''), true); }).join('');
      }).join('') + '</ul>';
    }).join('');
  }

  function lnRow(n, title, sub, child) {
    return '<li><a class="ln-row' + (child ? ' ln-child' : '') + '" ' + linkAttrs(n) + '>' +
      '<span class="ln-ico">' + icon(iconFor(n), 18) + '</span>' +
      '<span class="ln-main"><span class="ln-t">' + esc(title) + '</span>' + (sub ? '<span class="ln-s">' + esc(sub) + '</span>' : '') + '</span>' +
      '<span class="ln-tag">' + esc(n.type === 'folder' ? 'Folder' : tagFor(n)) + (n.kind === 'external' ? ' ' + icon('u-out', 11) : '') + '</span>' +
    '</a></li>';
  }

  function renderLauncher() {
    var groups = D.search(q.value);
    $('#ln-list').innerHTML = launcherRows(groups);
    var count = groups.reduce(function (s, g) { return s + g.entries.length; }, 0);
    $('#ln-count').textContent = q.value.trim() ? count + (count === 1 ? ' match' : ' matches') : 'Everything on this machine';
  }

  function openLauncher() {
    if (!launcher.hidden) return;
    renderLauncher();
    launcher.hidden = false;
    launchBtn.setAttribute('aria-expanded', 'true');
  }
  function closeLauncher() {
    if (launcher.hidden) return;
    launcher.hidden = true;
    launchBtn.setAttribute('aria-expanded', 'false');
  }

  launchBtn.addEventListener('click', function () {
    if (launcher.hidden) { openLauncher(); q.focus(); } else closeLauncher();
  });
  q.addEventListener('focus', openLauncher);
  q.addEventListener('input', function () { openLauncher(); renderLauncher(); $('#ln-list').scrollTop = 0; });
  q.addEventListener('keydown', function (e) {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); moveIn(e.key === 'ArrowDown' ? 'first' : 'last'); }
    if (e.key === 'Enter') { var first = $('.ln-row', launcher); if (first) { e.preventDefault(); first.click(); q.blur(); } }
    if (e.key === 'Escape') { e.stopPropagation(); closeLauncher(); q.blur(); }
  });
  launcher.addEventListener('keydown', function (e) {
    var rows = Array.prototype.slice.call(launcher.querySelectorAll('.ln-row'));
    var i = rows.indexOf(document.activeElement);
    if (e.key === 'ArrowDown') { e.preventDefault(); (rows[i + 1] || q).focus(); }
    if (e.key === 'ArrowUp') { e.preventDefault(); (i > 0 ? rows[i - 1] : q).focus(); }
    if (e.key === 'Escape') { e.stopPropagation(); closeLauncher(); q.focus(); }
  });
  function moveIn(which) {
    var rows = launcher.querySelectorAll('.ln-row');
    if (rows.length) rows[which === 'first' ? 0 : rows.length - 1].focus();
  }
  document.addEventListener('pointerdown', function (e) {
    if (!launcher.hidden && !e.target.closest('#launcher, #launch, .dk-search')) closeLauncher();
  });

  /* ---------- Keyboard ---------- */

  document.addEventListener('keydown', function (e) {
    var typing = /INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName);
    if ((e.key === '/' && !typing) || (e.key.toLowerCase() === 'k' && (e.metaKey || e.ctrlKey))) {
      if (isPhone()) { e.preventDefault(); $('#pq').focus(); return; }
      e.preventDefault(); openLauncher(); q.focus(); q.select();
      return;
    }
    if (e.key === 'Escape') {
      if (!launcher.hidden) { closeLauncher(); return; }
      var f = WM.focused();
      if (f && !typing) WM.close(f);
    }
  });

  /* ---------- Deep links ---------- */

  window.addEventListener('hashchange', function () { var id = hashId(); if (id) open(id); });

  /* ---------- Phone ---------- */

  function phoneEntry(e) {
    var n = e.node;
    if (n.type === 'item') {
      return '<a class="pc pc-flat" ' + linkAttrs(n) + '>' +
        '<span class="pc-ico">' + icon(iconFor(n), 20) + '</span>' +
        '<span class="pc-main"><span class="pc-t">' + esc(n.label) + '</span>' + (n.sub ? '<span class="pc-s">' + esc(n.sub) + '</span>' : '') + '</span>' +
        icon(n.kind === 'external' ? 'u-out' : 'u-chev', 16) + '</a>';
    }
    var h = n.header;
    // Projects lead with their first sentence; the rest waits inside.
    var parts = h.role ? ['', h.summary] : split(h.summary), lead = parts[0], rest = parts[1];
    var items = (e.partial ? e.items : n.children.map(D.get)).map(function (i) {
      if (i.kind === 'card') return notesHTML(i);
      return '<a class="pc-link" ' + linkAttrs(i) + '>' + icon(iconFor(i), 18) +
        '<span class="pc-main"><span class="pc-t">' + esc(i.label) + '</span>' + (i.item.blurb ? '<span class="pc-s">' + esc(i.item.blurb) + '</span>' : '') + '</span>' +
        icon(i.kind === 'external' ? 'u-out' : 'u-chev', 16) + '</a>';
    }).join('');
    return '<details class="pc" id="pc-' + esc(n.id) + '"' + (q2() ? ' open' : '') + '>' +
      '<summary><span class="pc-main"><span class="pc-t">' + esc(n.label) +
        (h.status ? '<span class="pill">' + esc(h.status) + '</span>' : '') + '</span>' +
        '<span class="pc-s">' + esc(h.role || lead) + '</span>' +
        (h.dates ? '<span class="pc-d">' + esc(h.dates) + '</span>' : '') + '</span>' + icon('u-chev', 16) + '</summary>' +
      '<div class="pc-body">' +
        (h.location ? '<p class="fh-meta">' + esc(h.location) + '</p>' : '') +
        (rest ? '<p class="fh-sum">' + esc(rest) + '</p>' : '') + chips(h.tech) + items +
      '</div></details>';
  }
  function q2() { return $('#pq').value.trim(); }

  function renderPhone() {
    var groups = D.search(q2());
    $('#ph-list').innerHTML = groups.length ? groups.map(function (g) {
      return '<section class="ph-sec" aria-labelledby="ph-' + g.key + '"><h2 class="ph-h" id="ph-' + g.key + '">' + esc(g.label) + '</h2>' +
        g.entries.map(phoneEntry).join('') + '</section>';
    }).join('') : '<p class="ln-empty">Nothing here matches “' + esc(q2()) + '”.</p>';
  }
  $('#pq').addEventListener('input', renderPhone);

  // On a phone a deep link to a page goes to the page; anything else opens its card in the list.
  function phoneReveal(n) {
    if (n.type === 'item' && n.kind === 'showcase') { location.assign(n.item.href); return; }
    var target = n.type === 'item' && n.parent ? D.get(n.parent) : n;
    var id = (target.parent ? 'pc-' : 'ph-') + target.id;
    // A search may have filtered the entry out; clear it so the link always lands.
    if (!document.getElementById(id) && q2()) { $('#pq').value = ''; renderPhone(); }
    var el = document.getElementById(id);
    if (!el) return;
    if (el.tagName === 'DETAILS') el.open = true;
    el.scrollIntoView({ block: 'start', behavior: reduced ? 'auto' : 'smooth' });
  }

  function renderPhoneChrome() {
    $('#ph-name').textContent = P.person.name;
    $('#ph-line').textContent = P.person.line;
    $('#ph-loc').textContent = P.person.location;
    var links = (P.person.links || []).filter(function (l) { return l.label !== 'Resume'; });
    $('#ph-ext').innerHTML = links.map(function (l) {
      return '<a href="' + esc(l.href) + '" target="_blank" rel="noopener">' + esc(l.label) + icon('u-out', 12) + '</a>';
    }).join('');
  }

  /* ---------- Wallpaper: dust in the light, and a glow that follows the pointer ---------- */

  function wallpaper() {
    var desk = $('#os');
    var raf = 0, mx = 0, my = 0;
    desk.addEventListener('pointermove', function (e) {
      mx = e.clientX; my = e.clientY;
      if (!raf) raf = requestAnimationFrame(function () {
        desk.style.setProperty('--px', mx + 'px'); desk.style.setProperty('--py', my + 'px'); raf = 0;
      });
    });
    if (reduced) return;

    var c = $('#dust'), ctx = c.getContext('2d'), dots = [], W = 0, H = 0, dpr = 1, last = 0;
    function size() {
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      W = c.clientWidth; H = c.clientHeight;
      c.width = W * dpr; c.height = H * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
    function seed() {
      dots = [];
      var count = Math.round(Math.min(70, W * H / 22000));
      for (var i = 0; i < count; i++) {
        dots.push({ x: Math.random() * W, y: Math.random() * H, r: .5 + Math.random() * 1.4,
          vx: (Math.random() - .5) * .06, vy: -.03 - Math.random() * .09, p: Math.random() * 6.28, mint: Math.random() < .35 });
      }
    }
    function frame(t) {
      requestAnimationFrame(frame);
      if (document.hidden || isPhone() || t - last < 33) return;  // about 30 fps is plenty for dust
      last = t;
      ctx.clearRect(0, 0, W, H);
      for (var i = 0; i < dots.length; i++) {
        var d = dots[i];
        d.x += d.vx; d.y += d.vy; d.p += .012;
        if (d.y < -4) { d.y = H + 4; d.x = Math.random() * W; }
        if (d.x < -4) d.x = W + 4; else if (d.x > W + 4) d.x = -4;
        var a = .18 + .22 * (.5 + .5 * Math.sin(d.p));
        ctx.fillStyle = d.mint ? 'rgba(157,255,192,' + a + ')' : 'rgba(242,240,235,' + a * .7 + ')';
        ctx.beginPath(); ctx.arc(d.x, d.y, d.r, 0, 6.283); ctx.fill();
      }
    }
    size(); seed(); requestAnimationFrame(frame);
    window.addEventListener('resize', function () { size(); seed(); });
  }

  /* ---------- Start ---------- */

  renderDesk();
  renderTasks();
  renderPhoneChrome();
  renderPhone();
  tick();
  wallpaper();
  var first = hashId();
  if (first) {
    if (isPhone()) requestAnimationFrame(function () { open(first); });
    else open(first);
  }
})();
