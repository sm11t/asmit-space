/**
 * The multiplier dial.
 *
 * Its stops are laid around the rim clockwise in the order of DIAL in the rules
 * engine, starting at the top. A fixed pointer sits at the top. The rotor turns
 * clockwise and comes to rest with the stop the RGS named under the pointer.
 */
import { SpinMotion } from './motion.js';
import { el, svg, mod, ticker } from './dom.js';

const SIZE = 260; // logical px of the rotating face
const TIERS = 6; // colour classes dial-tier-0 (lowest value) .. dial-tier-5 (highest)

export function createDial(root, { assets, values, onTick, onLand }) {
  const count = values.length;
  const step = 360 / count;

  // Colour each stop by where its value ranks among the distinct values.
  const distinct = Array.from(new Set(values)).sort((a, b) => a - b);
  const tierOf = (value) => {
    const rank = distinct.indexOf(value);
    return distinct.length <= 1 ? 0 : Math.round((rank / (distinct.length - 1)) * (TIERS - 1));
  };

  const rotor = el('div.dial-rotor');
  const face = el('div.dial-face');
  rotor.append(face);

  const labels = [];
  if (assets.slot('dial.face')?.drawStops !== false) {
    const c = SIZE / 2;
    const overlay = svg('svg', { class: 'dial-stops', viewBox: `0 0 ${SIZE} ${SIZE}`, 'aria-hidden': 'true' });
    values.forEach((value, k) => {
      const group = svg('g', { transform: `rotate(${k * step} ${c} ${c})`, class: `dial-stop dial-tier-${tierOf(value)}` });
      // A divider half a step before each stop, and the stop's value on the rim.
      group.append(
        svg('line', { x1: c, y1: 3, x2: c, y2: 44, transform: `rotate(${-step / 2} ${c} ${c})`, class: 'dial-divider' }),
        svg('text', { x: c, y: 33, 'text-anchor': 'middle', class: 'dial-label' }, `×${value}`),
      );
      overlay.append(group);
      labels.push(group);
    });
    rotor.append(overlay);
  }

  const pointer = el('div.dial-pointer');
  root.append(el('div.dial-bezel'), rotor, pointer);

  const motion = new SpinMotion({ period: 360, landDistance: 220, back: 0.5, accel: 0.2 });
  let stop = 0;
  let target = 0;
  let base = 0; // rotor angle when the current spin began
  let lastIndex = 0;
  let resolveStop = null;

  // Rotor angle a (clockwise) puts stop k under the pointer when a ≡ -k * step.
  const angleOf = (k) => mod(-k * step, 360);
  const indexAt = (angle) => mod(Math.round(-angle / step), count);

  function draw(angle) {
    rotor.style.transform = `rotate(${angle.toFixed(2)}deg)`;
  }

  function mark(k) {
    labels.forEach((group, i) => group.classList.toggle('is-under', i === k));
  }

  function frame(dt) {
    const landed = motion.update(dt);
    const angle = base + motion.travel;
    draw(angle);
    const index = indexAt(angle);
    if (index !== lastIndex) {
      lastIndex = index;
      if (!landed) {
        pointer.classList.remove('is-ticking');
        void pointer.offsetWidth; // restart the CSS flick
        pointer.classList.add('is-ticking');
        if (onTick) onTick(index, values[index]);
      }
    }
    if (!landed) return true;
    stop = target;
    base = angleOf(stop);
    motion.reset();
    draw(base);
    lastIndex = stop;
    mark(stop);
    root.classList.remove('is-spinning');
    if (onLand) onLand(stop, values[stop]);
    if (resolveStop) {
      const resolve = resolveStop;
      resolveStop = null;
      resolve();
    }
    return false;
  }

  function begin(speed) {
    if (motion.moving) return;
    base = angleOf(stop);
    motion.reset();
    motion.start(speed);
    mark(-1);
    root.classList.add('is-spinning');
    ticker.add(frame);
  }

  draw(0);
  mark(0);

  return {
    get moving() {
      return motion.moving;
    },
    get stop() {
      return stop;
    },

    /** Show a stop at once, with no animation. */
    setStop(k) {
      motion.reset();
      ticker.remove(frame);
      root.classList.remove('is-spinning');
      stop = mod(k | 0, count);
      target = stop;
      base = angleOf(stop);
      lastIndex = stop;
      draw(base);
      mark(stop);
    },

    /** Start turning at `speed` degrees per second. */
    spin(speed) {
      begin(speed);
    },

    /** Come to rest on stop k after `seconds`, or at once with `slam`. Resolves at rest. */
    stopAt(k, seconds, { slam = false, slamTime = 0.18 } = {}) {
      return new Promise((resolve) => {
        target = mod(k | 0, count);
        begin(400);
        // travel ≡ angleOf(target) - base (mod 360)
        const phase = mod(angleOf(target) - base, 360);
        if (slam) motion.slam(phase, slamTime);
        else motion.stopAt(phase, seconds);
        resolveStop = resolve;
      });
    },

    /** Stop now on the stop already chosen by stopAt(). */
    slam(slamTime = 0.18) {
      if (!motion.moving) return;
      motion.slam(mod(angleOf(target) - base, 360), slamTime);
    },

    /** Pulse the stop under the pointer (when its multiplier is applied to a win). */
    pulse() {
      root.classList.remove('is-applied');
      void root.offsetWidth;
      root.classList.add('is-applied');
    },
  };
}
