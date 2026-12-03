/* The room: wait for the render, bring it into focus, and show the first-visit hint. */
(function () {
  'use strict';

  const body = document.body;
  const img = document.querySelector('#cam > img');
  const hint = document.getElementById('hint');
  const SEEN = 'asmit.room.seen';

  // ---------- Loading ----------
  function reveal() {
    body.classList.add('loaded');
    setTimeout(() => body.classList.add('ready'), 320);
    setTimeout(showHint, 1400);
  }
  const decoded = img.decode ? img.decode().catch(() => {}) : Promise.resolve();
  if (img.complete && img.naturalWidth) decoded.then(reveal);
  else { img.addEventListener('load', () => decoded.then(reveal), { once: true }); img.addEventListener('error', reveal, { once: true }); }

  // ---------- First-visit hint ----------
  let hintTimer = 0;
  function seen() { try { return localStorage.getItem(SEEN) === '1'; } catch (e) { return false; } }
  function remember() { try { localStorage.setItem(SEEN, '1'); } catch (e) { /* private mode: show it again next time */ } }
  function showHint() {
    if (seen()) return;
    hint.classList.add('on');
    hintTimer = setTimeout(hideHint, 9000);
  }
  function hideHint() {
    clearTimeout(hintTimer);
    if (!hint.classList.contains('on')) return;
    hint.classList.remove('on');
    remember();
  }

  // ---------- Hotspots ----------
  document.querySelectorAll('.hs').forEach((hs) => {
    hs.addEventListener('pointerenter', hideHint);
    hs.addEventListener('focus', hideHint);
    hs.addEventListener('click', hideHint);
  });

})();
