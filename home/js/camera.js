/* The camera for the room render, shared by the landing page and the room.
   push() moves into one point of the picture and fades to black before navigating,
   so walking into the room or onto a screen feels like one continuous move.
   parallax() lets the frame drift a few pixels with the pointer. */
window.roomCamera = (function () {
  'use strict';

  const reduced = () => document.documentElement.classList.contains('static');
  let running = [];

  // A plain click goes through the camera. Modified clicks open tabs as usual.
  function plainClick(e) {
    return e.button === 0 && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey;
  }

  function push(opts) {
    const { cam, point, scale, duration, veil, href } = opts;
    if (reduced()) { location.href = href; return; }
    const stage = cam.closest('.stage').getBoundingClientRect();
    const frame = cam.parentElement.getBoundingClientRect();
    const [fx, fy] = point;
    // Where the point sits now, and how far it must travel to reach the middle of the screen.
    const dx = stage.left + stage.width / 2 - (frame.left + fx * frame.width);
    const dy = stage.top + stage.height / 2 - (frame.top + fy * frame.height);
    const from = getComputedStyle(cam).transform;
    cam.style.transformOrigin = (fx * 100) + '% ' + (fy * 100) + '%';
    running = [
      cam.animate(
        [{ transform: from === 'none' ? 'none' : from }, { transform: 'translate(' + dx + 'px,' + dy + 'px) scale(' + scale + ')' }],
        { duration, easing: 'cubic-bezier(.6,0,.8,.3)', fill: 'forwards' }
      ),
      veil.animate([{ opacity: 0 }, { opacity: 1 }], { duration: duration * .45, delay: duration * .55, easing: 'linear', fill: 'forwards' })
    ];
    running[1].onfinish = () => { location.href = href; };
  }

  // Coming back with the Back button restores the page from cache mid-fade; undo the move.
  window.addEventListener('pageshow', (e) => {
    if (!e.persisted) return;
    running.forEach((a) => a.cancel());
    running = [];
  });

  function parallax(frame) {
    if (reduced() || !window.matchMedia('(hover: hover) and (pointer: fine)').matches) return;
    let raf = 0, x = 0, y = 0;
    window.addEventListener('pointermove', (e) => {
      x = (e.clientX / innerWidth - .5) * -2;
      y = (e.clientY / innerHeight - .5) * -2;
      if (raf) return;
      raf = requestAnimationFrame(() => {
        raf = 0;
        frame.style.translate = (x * 12).toFixed(1) + 'px ' + (y * 8).toFixed(1) + 'px';
      });
    }, { passive: true });
  }

  return { push, parallax, plainClick };
})();
