/* Lab notebook behaviour, shared by every entry.
   1. Numbered steps light up their part of the diagram.
   2. Diagram edges draw in once, the first time they are on screen.
   3. Each recreated screen gets its one small interaction, found by a data attribute. */
(function () {
  'use strict';

  var reduced = document.documentElement.classList.contains('static');

  /* ---- 1. Steps drive the diagram ---- */
  document.querySelectorAll('[data-mech]').forEach(function (mech) {
    var fig = mech.querySelector('.diagram');
    var buttons = mech.querySelectorAll('.step');
    var parts = fig.querySelectorAll('[data-s]');
    var pinned = null;

    function show(step) {
      fig.classList.toggle('is-active', step !== null);
      parts.forEach(function (el) {
        var on = step !== null && el.getAttribute('data-s').split(' ').indexOf(step) !== -1;
        el.classList.toggle('on', on);
      });
    }
    function pin(step) {
      pinned = pinned === step ? null : step;
      buttons.forEach(function (b) {
        b.setAttribute('aria-pressed', String(b.dataset.step === pinned));
      });
      show(pinned);
    }

    buttons.forEach(function (b) {
      b.addEventListener('click', function () { pin(b.dataset.step); });
      // Hover previews a step; leaving goes back to whatever was pinned.
      b.addEventListener('mouseenter', function () { show(b.dataset.step); });
      b.addEventListener('mouseleave', function () { show(pinned); });
    });
  });

  /* ---- 2. Draw the edges in ---- */
  var drawings = document.querySelectorAll('.d');
  if (!reduced && 'IntersectionObserver' in window) {
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (e) {
        if (e.isIntersecting) { e.target.classList.add('drawn'); io.unobserve(e.target); }
      });
    }, { threshold: 0.25 });
    drawings.forEach(function (d) { io.observe(d); });
  } else {
    drawings.forEach(function (d) { d.classList.add('drawn'); });
  }

  /* ---- 3a. JobifyASU: Apply or Cancel, the way the worker thread waited for it ---- */
  var ctk = document.querySelector('[data-ctk]');
  if (ctk) {
    var log = ctk.querySelector('.ctk-console');
    var say = function (line) {
      var s = document.createElement('span');
      s.className = 'new';
      s.textContent = line + '\n';
      log.appendChild(s);
      log.scrollTop = log.scrollHeight;
    };
    ctk.querySelectorAll('.ctk-job').forEach(function (row) {
      var job = row.dataset.job;
      var done = function (text, cls, line) {
        row.querySelectorAll('button').forEach(function (b) { b.remove(); });
        var r = document.createElement('span');
        r.className = 'ctk-result ' + cls;
        r.textContent = text;
        row.appendChild(r);
        say(line);
      };
      row.querySelector('[data-act="apply"]').addEventListener('click', function () {
        done('APPLIED', 'ok', 'Applying to job: ' + job + '.');
      });
      row.querySelector('[data-act="cancel"]').addEventListener('click', function () {
        done('CANCELLED', 'no', 'Application cancelled for ' + job + '.');
      });
      row.querySelector('[data-act="open"]').addEventListener('click', function () {
        say('Opening ' + job + '_CL.pdf');
      });
    });
  }

  /* ---- 3b. Lynti: one input for Start and Destination, searched after a 300 ms pause ---- */
  var ly = document.querySelector('[data-lynti]');
  if (ly) {
    var places = [
      { name: 'Police Bazar', area: 'Shillong, Meghalaya' },
      { name: 'Laitumkhrah', area: 'Shillong, Meghalaya' },
      { name: 'Ward’s Lake', area: 'Shillong, Meghalaya' },
      { name: 'Don Bosco Square', area: 'Shillong, Meghalaya' },
      { name: 'Umiam Lake', area: 'Ri-Bhoi, Meghalaya' },
      { name: 'Guwahati Airport', area: 'Guwahati, Assam' },
      { name: 'Paltan Bazaar', area: 'Guwahati, Assam' },
      { name: 'Guwahati Railway Station', area: 'Guwahati, Assam' }
    ];
    var saved = [places[0], places[5], places[2]];
    var fields = { Start: ly.querySelector('#ly-start'), Destination: ly.querySelector('#ly-dest') };
    var title = ly.querySelector('.ttl');
    var ok = ly.querySelector('.ok path');
    var list = ly.querySelector('.ly-list');
    var chosen = { Start: '', Destination: '' };
    var active = 'Destination';
    var timer = null;

    var render = function (items, starred) {
      list.innerHTML = '';
      if (!items.length) {
        list.innerHTML = '<li class="ly-wait">No sample place matches.</li>';
        return;
      }
      items.forEach(function (p) {
        var li = document.createElement('li');
        var b = document.createElement('button');
        b.type = 'button';
        b.innerHTML = '<svg viewBox="0 0 20 20" width="18" height="18" aria-hidden="true">' +
          (starred
            ? '<path d="M10 2l2.4 5 5.4.6-4 3.7 1.1 5.4L10 14l-4.9 2.7 1.1-5.4-4-3.7 5.4-.6z" fill="#FFD700"/>'
            : '<path d="M10 1.5a6 6 0 0 0-6 6c0 4.5 6 11 6 11s6-6.5 6-11a6 6 0 0 0-6-6zm0 8.2a2.2 2.2 0 1 1 0-4.4 2.2 2.2 0 0 1 0 4.4z" fill="#00FF00"/>') +
          '</svg><span><b></b><small></small></span>';
        b.querySelector('b').textContent = p.name;
        b.querySelector('small').textContent = p.area;
        b.addEventListener('click', function () { pick(p); });
        li.appendChild(b);
        list.appendChild(li);
      });
    };
    var setActive = function (f) {
      active = f;
      title.textContent = f;
    };
    var pick = function (p) {
      chosen[active] = p.name;
      fields[active].value = p.name;
      var both = chosen.Start && chosen.Destination;
      ok.setAttribute('stroke', both ? '#00FF00' : '#A6A6A6');
      if (active === 'Start' && !chosen.Destination) {
        setActive('Destination');
        fields.Destination.focus();
      }
      render(both ? [] : saved, true);
      if (both) list.innerHTML = '<li class="ly-wait">Route ready: ' + chosen.Start + ' to ' + chosen.Destination + '.</li>';
    };
    Object.keys(fields).forEach(function (f) {
      fields[f].addEventListener('focus', function () { setActive(f); });
      fields[f].addEventListener('input', function () {
        var q = fields[f].value.trim().toLowerCase();
        chosen[f] = '';
        ok.setAttribute('stroke', '#A6A6A6');
        clearTimeout(timer);
        if (!q) { render(saved, true); return; }
        list.innerHTML = '<li class="ly-wait">Waiting for a pause…</li>';
        timer = setTimeout(function () {
          render(places.filter(function (p) {
            return (p.name + ' ' + p.area).toLowerCase().indexOf(q) !== -1;
          }), false);
        }, 300);
      });
    });
    render(saved, true);
  }

  /* ---- 3c. NeuroPilot: the orange S button and its overlay ---- */
  var np = document.querySelector('[data-np]');
  if (np) {
    var overlay = np.querySelector('.np-overlay');
    var out = np.querySelector('textarea');
    var sBtn = np.querySelector('.np-s');
    var sample = [
      '• Sample text stands in for the page.',
      '• The app sent the page text to gpt-3.5-turbo.',
      '• It asked for three concise bullets.'
    ].join('\n');
    var pending = null;
    sBtn.addEventListener('click', function () {
      overlay.classList.add('open');
      np.querySelector('[data-np-do]').focus();
    });
    np.querySelector('[data-np-close]').addEventListener('click', function () {
      clearTimeout(pending);
      overlay.classList.remove('open');
      sBtn.focus();
    });
    np.querySelector('[data-np-do]').addEventListener('click', function () {
      out.value = 'Loading summary...';
      clearTimeout(pending);
      pending = setTimeout(function () { out.value = sample; }, reduced ? 0 : 900);
    });
  }
})();
