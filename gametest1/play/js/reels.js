/**
 * The reel window: three tumblers that scroll their real strips and stop on
 * the stops the RGS sent.
 *
 * Each reel shows strip[stop], strip[stop + 1], strip[stop + 2] from the top,
 * exactly as the rules engine defines a stop. While it spins the strip moves
 * down the window in order, so every symbol that passes is the one that is
 * really next on the strip.
 */
import { SpinMotion } from './motion.js';
import { el, svg, mod, ticker } from './dom.js';
import { playSheet } from './assets.js';

export const CELL = 144; // logical px: one symbol cell (matches --cell in stage.css)
export const GAP = 10; // logical px between reel columns (matches --reel-gap)
const POOL = 5; // cell elements per reel, recycled as the strip scrolls
const FAST = 14; // symbols per second above which the blur variant is used

export function createReels(root, { assets, strips, rows, onReelStop }) {
  const reelCount = strips.length;
  const width = reelCount * CELL + (reelCount - 1) * GAP;
  const height = rows * CELL;
  root.style.setProperty('--cell', `${CELL}px`);
  root.style.setProperty('--reel-gap', `${GAP}px`);

  const symbolUrl = (id, blurred) => (blurred && assets.url(`symbol.${id}.blur`)) || assets.url(`symbol.${id}`);

  function paint(cell, id, blurred) {
    const key = blurred && assets.has(`symbol.${id}.blur`) ? `${id}~` : id;
    if (cell.shown === key) return;
    cell.shown = key;
    cell.id = id;
    const url = symbolUrl(id, blurred);
    cell.sym.style.backgroundImage = url ? `url("${url}")` : '';
    // A symbol with no art slot still shows up, as its id.
    cell.sym.textContent = url ? '' : id;
  }

  const reels = strips.map((strip, index) => {
    const node = el('div.reel', { style: { left: `${index * (CELL + GAP)}px` } });
    const cells = Array.from({ length: POOL }, () => {
      const sym = el('div.sym');
      const cell = { node: el('div.cell', null, sym), sym, shown: null, id: null };
      node.append(cell.node);
      return cell;
    });
    root.append(node);
    return {
      index,
      strip,
      node,
      cells,
      stop: 0,
      base: 0,
      target: 0,
      turn: 0,
      overrides: new Map(), // row -> symbol shown in place of the strip's (Master Key unlock)
      motion: new SpinMotion({ period: strip.length, landDistance: 3, back: 1 }),
    };
  });

  const lineLayer = svg('svg', { class: 'reels-lines', viewBox: `0 0 ${width} ${height}`, 'aria-hidden': 'true' });
  const winTag = el('div.win-tag', { hidden: true });
  root.append(lineLayer, winTag);

  function render(reel) {
    const top = reel.base - reel.motion.travel; // strip index at the top of the window, fractional while moving
    const first = Math.floor(top) - 1;
    const atRest = !reel.motion.moving;
    const blurred = reel.motion.speed > FAST;
    for (let k = 0; k < POOL; k++) {
      const j = first + k;
      const cell = reel.cells[mod(j, POOL)];
      cell.node.style.transform = `translate3d(0, ${((j - top) * CELL).toFixed(2)}px, 0)`;
      const row = j - reel.stop;
      const id = atRest && reel.overrides.has(row) ? reel.overrides.get(row) : reel.strip[mod(j, reel.strip.length)];
      paint(cell, id, blurred);
    }
    reel.node.classList.toggle('is-fast', blurred);
  }

  const cellAt = (reelIndex, row) => {
    const reel = reels[reelIndex];
    return reel.cells[mod(reel.stop + row, POOL)];
  };
  const centre = (reelIndex, row) => [reelIndex * (CELL + GAP) + CELL / 2, row * CELL + CELL / 2];

  let pending = null; // { resolve } while a stop is in progress
  let running = false;

  function frame(dt) {
    let anyMoving = false;
    for (const reel of reels) {
      if (!reel.motion.moving) continue;
      const landed = reel.motion.update(dt);
      if (landed) {
        reel.stop = reel.target;
        reel.base = reel.stop;
        reel.motion.reset();
        render(reel);
        if (onReelStop) onReelStop(reel.index);
      } else {
        render(reel);
        anyMoving = true;
      }
    }
    if (anyMoving) return true;
    running = false;
    if (pending) {
      const { resolve } = pending;
      pending = null;
      resolve();
    }
    return false;
  }

  function run() {
    if (running) return;
    running = true;
    ticker.add(frame);
  }

  let stopSheets = [];
  function clearWin() {
    root.classList.remove('has-win');
    for (const reel of reels) for (const cell of reel.cells) cell.node.classList.remove('is-win');
    for (const stop of stopSheets) stop();
    stopSheets = [];
    for (const reel of reels) for (const cell of reel.cells) {
      if (cell.sheet) {
        cell.sheet = false;
        cell.shown = null;
      }
    }
    for (const reel of reels) if (!reel.motion.moving) render(reel);
    lineLayer.replaceChildren();
    winTag.hidden = true;
  }

  for (const reel of reels) render(reel);

  return {
    width,
    height,

    get moving() {
      return reels.some((reel) => reel.motion.moving);
    },

    get stops() {
      return reels.map((reel) => reel.stop);
    },

    /** Show a set of stops at once, with no animation. */
    setStops(stops) {
      reels.forEach((reel, i) => {
        reel.motion.reset();
        reel.stop = mod(stops[i] | 0, reel.strip.length);
        reel.base = reel.stop;
        reel.target = reel.stop;
        reel.overrides.clear();
        render(reel);
      });
    },

    /** Start every reel spinning at `speed` symbols per second. */
    spin(speed) {
      clearWin();
      for (const reel of reels) {
        reel.turn += 1;
        for (const cell of reel.cells) cell.sym.getAnimations().forEach((a) => a.cancel());
        reel.overrides.clear();
        reel.base = reel.stop;
        reel.motion.reset();
        reel.motion.start(speed);
      }
      run();
    },

    /**
     * Bring the reels to rest on `stops`. times[i] is how long reel i takes from now.
     * With `slam` they stop at once. Resolves when every reel is at rest.
     */
    stopAt(stops, times, { slam = false, slamTime = 0.18 } = {}) {
      return new Promise((resolve) => {
        reels.forEach((reel, i) => {
          reel.target = mod(stops[i] | 0, reel.strip.length);
          if (!reel.motion.moving) {
            if (reel.stop === reel.target) return;
            reel.base = reel.stop;
            reel.motion.reset();
            reel.motion.start(40);
          }
          // travel ≡ base - target (mod length) puts strip[target] on the top row
          const phase = mod(reel.base - reel.target, reel.strip.length);
          if (slam) reel.motion.slam(phase, slamTime);
          else reel.motion.stopAt(phase, times[i]);
        });
        pending = { resolve };
        run();
      });
    },

    /** Stop every reel still moving, now. Used for the slam-stop. */
    slam(slamTime = 0.18) {
      for (const reel of reels) {
        if (!reel.motion.moving) continue;
        reel.motion.slam(mod(reel.base - reel.target, reel.strip.length), slamTime);
      }
    },

    /** Turn the visible symbols of one reel into `symbols` (top to bottom), one after another. */
    flip(reelIndex, symbols, { duration = 0.3, stagger = 0.1, onFlip } = {}) {
      const reel = reels[reelIndex];
      const turn = ++reel.turn; // a later spin or setOverride cancels this flip
      const live = () => turn === reel.turn;
      return new Promise((resolve) => {
        let left = symbols.length;
        const done = () => {
          left -= 1;
          if (left <= 0) resolve();
        };
        symbols.forEach((id, row) => {
          const cell = cellAt(reelIndex, row);
          const half = (duration * 1000) / 2;
          setTimeout(() => {
            if (!live()) return done();
            const out = cell.sym.animate([{ transform: 'rotateY(0deg)' }, { transform: 'rotateY(90deg)' }], { duration: half, easing: 'ease-in' });
            out.oncancel = done;
            out.onfinish = () => {
              if (!live()) return done();
              reel.overrides.set(row, id);
              paint(cell, id, false);
              if (onFlip) onFlip(row);
              const back = cell.sym.animate([{ transform: 'rotateY(-90deg)' }, { transform: 'rotateY(0deg)' }], { duration: half, easing: 'ease-out' });
              back.oncancel = done;
              back.onfinish = done;
            };
          }, row * stagger * 1000);
        });
        if (!symbols.length) resolve();
      });
    },

    /** The same change with no animation (used when a round is skipped). */
    setOverride(reelIndex, symbols) {
      const reel = reels[reelIndex];
      reel.turn += 1;
      for (const cell of reel.cells) cell.sym.getAnimations().forEach((a) => a.cancel());
      symbols.forEach((id, row) => reel.overrides.set(row, id));
      if (!reel.motion.moving) render(reel);
    },

    /**
     * Light up winning positions ([reel, row] pairs), dim the rest, and draw the
     * line through them. `label` is shown on the middle of the line.
     */
    showWin(positions, { label = '', line = true } = {}) {
      clearWin();
      root.classList.add('has-win');
      for (const [r, row] of positions) {
        const cell = cellAt(r, row);
        cell.node.classList.add('is-win');
        const sheet = assets.slot(`symbol.${cell.id}.win`);
        if (sheet?.url && sheet.frames > 0) {
          cell.sheet = true;
          stopSheets.push(playSheet(cell.sym, sheet));
        }
      }
      if (line && positions.length > 1) {
        const points = positions.map(([r, row]) => centre(r, row));
        const first = points[0];
        const last = points[points.length - 1];
        const path = [[0, first[1]], ...points, [width, last[1]]].map((p) => p.join(',')).join(' ');
        lineLayer.append(
          svg('polyline', { class: 'line-glow', points: path }),
          svg('polyline', { class: 'line-core', points: path }),
        );
      }
      if (label && positions.length) {
        const mid = positions[Math.floor(positions.length / 2)];
        const [x, y] = centre(mid[0], mid[1]);
        winTag.textContent = label;
        winTag.style.left = `${x}px`;
        winTag.style.top = `${y}px`;
        winTag.hidden = false;
      }
    },

    clearWin,

    /** Centre of a cell in the reel window's own pixels. */
    centre,
  };
}
