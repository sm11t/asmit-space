/* A small window manager. Windows live in one layer between the top bar and the dock;
   they can be focused, dragged by the title bar, resized from any edge or corner,
   maximized, minimized and closed. Pointer events, so mouse, pen and touch all work.
   It knows nothing about the portfolio: desktop.js decides what goes inside a window. */
(function () {
  var layer = document.getElementById('windows');
  var MIN_W = 340, MIN_H = 230;
  var KEEP_X = 160, KEEP_Y = 44;  // this much of a title bar always stays on screen
  var wins = [], z = 10, focused = null, seq = 0, cascade = 0;
  var listeners = [];
  var reduced = document.documentElement.classList.contains('static');

  function emit() { listeners.forEach(function (f) { f(); }); }
  function area() { return { w: layer.clientWidth, h: layer.clientHeight }; }

  function clamp(r) {
    var a = area();
    r.w = Math.min(Math.max(r.w, Math.min(MIN_W, a.w)), a.w);
    r.h = Math.min(Math.max(r.h, Math.min(MIN_H, a.h)), a.h);
    r.x = Math.min(Math.max(r.x, KEEP_X - r.w), a.w - KEEP_X);
    r.y = Math.min(Math.max(r.y, 0), a.h - KEEP_Y);
    return r;
  }

  function place(win) {
    var a = area();
    var r = win.max ? { x: 0, y: 0, w: a.w, h: a.h } : win.rect;
    var s = win.el.style;
    s.transform = 'translate3d(' + Math.round(r.x) + 'px,' + Math.round(r.y) + 'px,0)';
    s.width = Math.round(r.w) + 'px';
    s.height = Math.round(r.h) + 'px';
  }

  function svg(id) { return '<svg aria-hidden="true" width="16" height="16"><use href="#' + id + '"/></svg>'; }

  function button(cls, label, icon) {
    var b = document.createElement('button');
    b.type = 'button'; b.className = 'ctl ' + cls; b.setAttribute('aria-label', label); b.title = label;
    b.innerHTML = svg(icon);
    return b;
  }

  // Smooth the jump for maximize and restore, but never while the pointer is moving a window.
  function animate(win) {
    if (reduced) return;
    win.el.classList.add('anim');
    clearTimeout(win.animT);
    win.animT = setTimeout(function () { win.el.classList.remove('anim'); }, 320);
  }

  function open(opts) {
    var a = area();
    var w = Math.min(opts.w || 760, a.w - 48), h = Math.min(opts.h || 520, a.h - 32);
    var step = 30 * (cascade++ % 7);
    // New windows cascade from a little left of centre and always open fully on screen.
    var rect = clamp({
      x: Math.max(0, Math.min((a.w - w) / 2 - 90 + step, a.w - w)),
      y: Math.max(0, Math.min(Math.max(16, (a.h - h) / 2 - 40) + step, a.h - h)),
      w: w, h: h
    });

    var el = document.createElement('section');
    var id = 'win-' + (++seq);
    el.className = 'win';
    el.tabIndex = -1;
    el.setAttribute('aria-labelledby', id + '-t');
    el.innerHTML =
      '<header class="win-bar">' +
        '<span class="win-ico">' + svg(opts.icon || 'u-page') + '</span>' +
        '<h2 class="win-title" id="' + id + '-t"></h2>' +
        '<div class="win-ctl"></div>' +
      '</header>' +
      '<div class="win-body"></div>' +
      ['n', 's', 'e', 'w', 'ne', 'nw', 'se', 'sw'].map(function (d) { return '<span class="rz rz-' + d + '" data-dir="' + d + '" aria-hidden="true"></span>'; }).join('');

    var win = {
      id: id, el: el, key: opts.key, icon: opts.icon, rect: rect, max: false, min: false,
      bar: el.querySelector('.win-bar'), body: el.querySelector('.win-body'),
      ctl: el.querySelector('.win-ctl'), titleEl: el.querySelector('.win-title'),
      onClose: opts.onClose, onFocus: opts.onFocus, title: ''
    };
    setTitle(win, opts.title, opts.context);

    var bMin = button('ctl-min', 'Minimize', 'u-min');
    var bMax = button('ctl-max', 'Maximize', 'u-max');
    var bClose = button('ctl-close', 'Close', 'u-close');
    win.ctl.append(bMin, bMax, bClose);
    win.bMax = bMax;
    bMin.addEventListener('click', function () { minimize(win); });
    bMax.addEventListener('click', function () { toggleMax(win); });
    bClose.addEventListener('click', function () { close(win); });

    el.addEventListener('pointerdown', function () { focus(win); }, true);
    el.addEventListener('focusin', function () { if (focused !== win) focus(win); });
    win.bar.addEventListener('dblclick', function (e) { if (!e.target.closest('button, a')) toggleMax(win); });
    dragBy(win);
    el.querySelectorAll('.rz').forEach(function (h) { resizeBy(win, h); });

    wins.push(win);
    layer.appendChild(el);
    if (opts.maximize) { win.max = true; syncMax(win); }
    place(win);
    if (!reduced) {
      el.classList.add('opening');
      el.addEventListener('animationend', function () { el.classList.remove('opening'); }, { once: true });
    }
    focus(win);
    el.focus({ preventScroll: true });
    return win;
  }

  // Shrinks a new window to its content when the content is short, so a note is not a mostly empty box.
  function fit(win) {
    var inner = win.body.firstElementChild;
    if (!inner || win.max) return;
    inner.style.height = 'auto';
    var need = inner.scrollHeight + win.bar.offsetHeight + 2;
    inner.style.height = '';
    if (need < win.rect.h) { win.rect.h = need; clamp(win.rect); place(win); }
  }

  function setTitle(win, title, context) {
    win.title = title;
    win.titleEl.textContent = title;
    if (context && context !== title) {
      var c = document.createElement('span');
      c.className = 'win-ctx'; c.textContent = context;
      win.titleEl.appendChild(c);
    }
    emit();
  }

  function syncMax(win) {
    win.el.classList.toggle('max', win.max);
    win.bMax.setAttribute('aria-label', win.max ? 'Restore' : 'Maximize');
    win.bMax.title = win.max ? 'Restore' : 'Maximize';
    win.bMax.querySelector('use').setAttribute('href', win.max ? '#u-restore' : '#u-max');
  }

  function toggleMax(win) {
    win.max = !win.max;
    syncMax(win); animate(win); place(win);
  }

  function focus(win) {
    if (win.min) { win.min = false; win.el.hidden = false; }
    if (focused === win) return;
    focused = win;
    win.el.style.zIndex = ++z;
    wins.forEach(function (w) { w.el.classList.toggle('focused', w === win); });
    if (win.onFocus) win.onFocus(win);
    emit();
  }

  function topmost() {
    return wins.filter(function (w) { return !w.min; }).sort(function (a, b) { return b.el.style.zIndex - a.el.style.zIndex; })[0] || null;
  }

  function blurTo(next) {
    focused = null;
    wins.forEach(function (w) { w.el.classList.remove('focused'); });
    if (next) { focus(next); next.el.focus({ preventScroll: true }); }
    else emit();
  }

  function minimize(win) {
    var done = function () { win.el.hidden = true; win.el.classList.remove('leaving'); };
    win.min = true;
    if (reduced) done(); else { win.el.classList.add('leaving'); setTimeout(done, 160); }
    if (focused === win) blurTo(topmost()); else emit();
  }

  function close(win) {
    wins = wins.filter(function (w) { return w !== win; });
    if (win.onClose) win.onClose(win);
    var gone = function () { win.el.remove(); };
    if (reduced) gone(); else { win.el.classList.add('leaving'); setTimeout(gone, 160); }
    if (focused === win) blurTo(topmost()); else emit();
  }

  // Covers every iframe while a window moves, so the pointer is never swallowed by a page.
  function busy(on, cursor) {
    document.body.classList.toggle('wm-busy', on);
    document.body.style.cursor = on ? cursor : '';
  }

  function dragBy(win) {
    var bar = win.bar, start = null;
    bar.addEventListener('pointerdown', function (e) {
      if (e.button !== 0 || e.target.closest('button, a, input')) return;
      start = { px: e.clientX, py: e.clientY, x: win.rect.x, y: win.rect.y, moved: false };
      bar.setPointerCapture(e.pointerId);
    });
    bar.addEventListener('pointermove', function (e) {
      if (!start) return;
      var dx = e.clientX - start.px, dy = e.clientY - start.py;
      if (!start.moved) {
        if (Math.abs(dx) + Math.abs(dy) < 4) return;
        start.moved = true; busy(true, 'grabbing');
        // Pulling a maximized window restores it under the pointer, the way a desktop does.
        if (win.max) {
          var a = area(), lb = layer.getBoundingClientRect();
          var ratio = (start.px - lb.left) / a.w;
          win.max = false; syncMax(win);
          start.x = start.px - lb.left - win.rect.w * ratio;
          start.y = 0;
        }
      }
      win.rect.x = start.x + dx; win.rect.y = start.y + dy;
      clamp(win.rect); place(win);
    });
    var end = function () { if (start && start.moved) busy(false); start = null; };
    bar.addEventListener('pointerup', end);
    bar.addEventListener('pointercancel', end);
  }

  function resizeBy(win, handle) {
    var dir = handle.dataset.dir, start = null;
    handle.addEventListener('pointerdown', function (e) {
      if (e.button !== 0 || win.max) return;
      e.preventDefault();
      start = { px: e.clientX, py: e.clientY, r: Object.assign({}, win.rect) };
      handle.setPointerCapture(e.pointerId);
      busy(true, getComputedStyle(handle).cursor);
    });
    handle.addEventListener('pointermove', function (e) {
      if (!start) return;
      var a = area(), s = start.r, dx = e.clientX - start.px, dy = e.clientY - start.py;
      var r = { x: s.x, y: s.y, w: s.w, h: s.h };
      var minW = Math.min(MIN_W, a.w), minH = Math.min(MIN_H, a.h);
      if (dir.indexOf('e') > -1) r.w = Math.max(minW, Math.min(s.w + dx, a.w - s.x));
      if (dir.indexOf('s') > -1) r.h = Math.max(minH, Math.min(s.h + dy, a.h - s.y));
      if (dir.indexOf('w') > -1) { r.w = Math.max(minW, Math.min(s.w - dx, s.x + s.w)); r.x = s.x + s.w - r.w; }
      if (dir.indexOf('n') > -1) { r.h = Math.max(minH, Math.min(s.h - dy, s.y + s.h)); r.y = s.y + s.h - r.h; }
      win.rect = r; place(win);
    });
    var end = function () { if (start) { busy(false); clamp(win.rect); place(win); } start = null; };
    handle.addEventListener('pointerup', end);
    handle.addEventListener('pointercancel', end);
  }

  // A smaller browser window pulls every window back inside it.
  var resizeT;
  window.addEventListener('resize', function () {
    clearTimeout(resizeT);
    resizeT = setTimeout(function () { wins.forEach(function (w) { clamp(w.rect); place(w); }); }, 60);
  });

  window.WM = {
    open: open, fit: fit, close: close, focus: focus, minimize: minimize, toggleMax: toggleMax, setTitle: setTitle,
    list: function () { return wins.slice(); },
    focused: function () { return focused; },
    find: function (pred) { return wins.find(pred) || null; },
    onChange: function (f) { listeners.push(f); }
  };
})();
