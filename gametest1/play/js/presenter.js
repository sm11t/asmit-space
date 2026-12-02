/**
 * Plays a round on screen from its book events.
 *
 *   reveal     the reels stop left to right on the real stops, then the dial stops
 *   keyUnlock  the key turns and the named reels flip to Master Keys
 *   lineWins   each winning line is shown in turn with its amount
 *   dial       the multiplier is applied in plain sight and the win counts up
 *   finalWin   the total is shown, with a banner for the larger wins
 *
 * Nothing here decides an outcome or an amount: every figure is taken from the
 * events and scaled by the base bet. A Sequence lets the player skip ahead
 * (slam-stop); the end state is then shown at once.
 */
import { BOOK_UNIT } from './rgs.js';
import { TIMING, winTier } from './config.js';
import { el, ticker } from './dom.js';
import { playSheet } from './assets.js';
import { CELL, GAP } from './reels.js';
import { formatMultiple } from './currency.js';
import { listNumbers, t } from './i18n.js';

/** A skippable timeline for one round. */
export class Sequence {
  constructor() {
    this.skipped = false;
    this.listeners = new Set();
    this.skipPromise = new Promise((resolve) => {
      this.resolveSkip = resolve;
    });
  }

  skip() {
    if (this.skipped) return;
    this.skipped = true;
    for (const fn of Array.from(this.listeners)) fn();
    this.listeners.clear();
    this.resolveSkip();
  }

  /** Run fn when (or if already) skipped. */
  onSkip(fn) {
    if (this.skipped) fn();
    else this.listeners.add(fn);
  }

  /** Wait `seconds`, or no time at all once skipped. */
  wait(seconds) {
    if (this.skipped || seconds <= 0) return Promise.resolve();
    return new Promise((resolve) => {
      const finish = () => {
        clearTimeout(timer);
        this.listeners.delete(finish);
        resolve();
      };
      const timer = setTimeout(finish, seconds * 1000);
      this.listeners.add(finish);
    });
  }

  /** Wait for a promise, but stop waiting once skipped. */
  until(promise) {
    return Promise.race([promise, this.skipPromise]);
  }
}

/** Numbered badges beside the reels, one per line, at the row where the line starts. */
export function createLineMarkers(root, lines, rows) {
  const byRow = new Map();
  lines.forEach((line, index) => {
    if (!byRow.has(line[0])) byRow.set(line[0], []);
    byRow.get(line[0]).push(index);
  });
  const height = rows * CELL;
  const badges = lines.map((line, index) => {
    const group = byRow.get(line[0]);
    const place = group.indexOf(index);
    const spread = 40;
    const y = line[0] * CELL + CELL / 2 + (place - (group.length - 1) / 2) * spread;
    const badge = el('div.line-marker', { text: String(index + 1), style: { top: `${Math.max(17, Math.min(height - 17, y))}px` } });
    root.append(badge);
    return badge;
  });
  return {
    /** lineNumbers are 1-based, as in the book. */
    show(lineNumbers) {
      badges.forEach((badge, index) => badge.classList.toggle('is-active', lineNumbers.includes(index + 1)));
    },
    clear() {
      for (const badge of badges) badge.classList.remove('is-active');
    },
  };
}

export function createPresenter({ reels, dial, hud, audio, assets, markers, money, modeTitle, nodes }) {
  const { banner, bannerTitle, bannerAmount, keyFx, keyFxKey } = nodes;
  let before = { stops: reels.stops, dialStop: dial.stop };

  const timingFor = (turbo) => (turbo ? TIMING.turbo : TIMING.normal);

  /** Count a readout from one amount to another. Jumps to the end once skipped. */
  function countUp(from, to, seconds, seq, onValue) {
    if (seq.skipped || seconds <= 0 || from === to) {
      onValue(to, true);
      return Promise.resolve();
    }
    return new Promise((resolve) => {
      let elapsed = 0;
      const step = (dt) => {
        elapsed += dt;
        const u = Math.min(1, elapsed / seconds);
        if (seq.skipped || u >= 1) {
          onValue(to, true);
          resolve();
          return false;
        }
        const eased = 1 - (1 - u) * (1 - u);
        onValue(Math.round(from + (to - from) * eased), false);
        audio.play('audio.countTick', { minGap: 0.055 });
        return true;
      };
      ticker.add(step);
    });
  }

  async function turnKey(reelIndex, seconds, seq) {
    if (seq.skipped) return;
    keyFx.style.left = `${54 + reelIndex * (CELL + GAP)}px`;
    keyFx.hidden = false;
    audio.play('audio.keyTurn');
    const sheet = assets.slot('fx.key.turn');
    let stopSheet = null;
    let frames;
    if (sheet?.url && sheet.frames > 0) {
      // Rendered turn: the sheet does the turning, code only fades it in and out.
      stopSheet = playSheet(keyFxKey, { ...sheet, fps: sheet.frames / (seconds * 0.8) });
      frames = [{ opacity: 0 }, { opacity: 1, offset: 0.1 }, { opacity: 1, offset: 0.9 }, { opacity: 0 }];
    } else {
      frames = [
        { opacity: 0, transform: 'translateY(-90px) scale(1.2) rotate(0deg)' },
        { opacity: 1, transform: 'translateY(0) scale(1) rotate(0deg)', offset: 0.28 },
        { opacity: 1, transform: 'translateY(0) scale(1) rotate(0deg)', offset: 0.42 },
        { opacity: 1, transform: 'translateY(0) scale(1) rotate(90deg)', offset: 0.74 },
        { opacity: 1, transform: 'translateY(0) scale(1) rotate(90deg)', offset: 0.86 },
        { opacity: 0, transform: 'translateY(0) scale(1.25) rotate(90deg)' },
      ];
    }
    const animation = keyFxKey.animate(frames, { duration: seconds * 1000, easing: 'ease-in-out', fill: 'both' });
    await seq.until(animation.finished.catch(() => {}));
    animation.cancel();
    if (stopSheet) {
      stopSheet();
      keyFxKey.style.backgroundImage = '';
    }
    keyFx.hidden = true;
  }

  function hideBanner() {
    banner.hidden = true;
  }

  async function showBanner(tier, amount, seconds, seq) {
    if (seq.skipped) return;
    banner.dataset.tier = tier.id;
    const showTitle = assets.slot(tier.banner)?.label !== false;
    bannerTitle.textContent = showTitle ? t(tier.title) : '';
    bannerAmount.textContent = money(0);
    banner.hidden = false;
    await countUp(0, amount, seconds * 0.55, seq, (value) => {
      bannerAmount.textContent = money(value);
    });
    await seq.wait(seconds * 0.45);
    hideBanner();
  }

  return {
    /** Put a round's end state on screen with no animation (used when the game loads). */
    showStill(round) {
      const reveal = round.events.find((event) => event.type === 'reveal');
      if (!reveal) return;
      reels.setStops(reveal.stops);
      dial.setStop(reveal.dialStop);
      if (reveal.dialMultiplier !== undefined) hud.setDialValue(`×${formatMultiple(reveal.dialMultiplier)}`);
      const unlock = round.events.find((event) => event.type === 'keyUnlock');
      if (unlock) for (const r of unlock.reels) reels.setOverride(r, unlock.board[r]);
    },

    /** Start everything turning, before the result is known. */
    start({ turbo }) {
      const timing = timingFor(turbo);
      before = { stops: reels.stops, dialStop: dial.stop };
      hideBanner();
      markers.clear();
      hud.clearDialPulse();
      hud.setWin('', 0);
      hud.setMessage('');
      reels.spin(timing.reelSpeed);
      dial.spin(timing.dialSpeed);
      audio.startLoop('audio.reelSpin');
    },

    /** The round could not be played: bring everything back to where it was. */
    async abort() {
      audio.stopLoop('audio.reelSpin');
      await Promise.all([
        reels.stopAt(before.stops, [], { slam: true, slamTime: TIMING.slam }),
        dial.stopAt(before.dialStop, 0, { slam: true, slamTime: TIMING.slam }),
      ]);
      hud.setMessage(t('msg.idle'));
    },

    /** Called by the reels as each one lands. */
    reelLanded(index, count) {
      audio.play('audio.reelStop');
      if (index === count - 1) audio.stopLoop('audio.reelSpin');
    },

    /**
     * Play `round` (as normalizeRound() returns it) at base bet `bet`.
     * Resolves with the total win in API money.
     */
    async present(round, { bet, turbo, seq }) {
      const timing = timingFor(turbo);
      const micro = (hundredths) => Math.round((hundredths * bet) / BOOK_UNIT);
      const find = (type) => round.events.find((event) => event.type === type);
      const reveal = find('reveal');
      const unlock = find('keyUnlock');
      const lineWins = find('lineWins');
      const dialEvent = find('dial');
      const total = Math.round(round.payoutMultiplier * bet);

      /* ---- reveal: reels left to right, then the dial ---- */
      if (reveal) {
        const times = reveal.stops.map((_, i) => timing.reelStops[i] ?? timing.reelStops[timing.reelStops.length - 1] + (i - timing.reelStops.length + 1) * timing.reelStagger);
        const suspense = lineWins && !unlock ? timing.dialSuspense : 0;
        const dialTime = times[times.length - 1] + timing.dialAfterReels + suspense;
        const landed = Promise.all([
          reels.stopAt(reveal.stops, times, { slam: seq.skipped, slamTime: TIMING.slam }),
          dial.stopAt(reveal.dialStop, dialTime, { slam: seq.skipped, slamTime: TIMING.slam }),
        ]);
        seq.onSkip(() => {
          reels.slam(TIMING.slam);
          dial.slam(TIMING.slam);
        });
        await landed;
      }
      audio.stopLoop('audio.reelSpin');

      /* ---- keyUnlock: the key turns, the reel becomes Master Keys ---- */
      if (unlock) {
        if (!seq.skipped) hud.setMessage(t('msg.unlock', { title: modeTitle(round.mode), reels: listNumbers(unlock.reels.map((r) => r + 1)) }));
        for (const r of unlock.reels) {
          await turnKey(r, timing.keyTurn, seq);
          if (!seq.skipped) {
            await seq.until(reels.flip(r, unlock.board[r], {
              duration: timing.symbolFlip,
              stagger: timing.symbolFlip * 0.4,
              onFlip: () => audio.play('audio.symbolFlip'),
            }));
          }
          reels.setOverride(r, unlock.board[r]); // the end state, however we got here
        }
        await seq.wait(turbo ? 0.1 : 0.25);
      }

      /* ---- lineWins: one line at a time, the readout adding up ---- */
      const wins = lineWins?.wins || [];
      let running = 0;
      if (wins.length && !seq.skipped) {
        for (const win of wins) {
          if (seq.skipped) break;
          running += win.amount;
          const amount = money(micro(win.amount));
          reels.showWin(win.positions, { label: amount });
          markers.show([win.line]);
          hud.setMessage(t('msg.line', { n: win.line, amount }), { win: true });
          hud.setWin(money(micro(running)), micro(running), { counting: true });
          audio.play('audio.lineWin');
          await seq.wait(timing.lineShow);
        }
      }
      if (wins.length) {
        // Leave every winning position lit.
        const seen = new Set();
        const all = [];
        for (const win of wins) {
          for (const position of win.positions) {
            const key = position.join(':');
            if (!seen.has(key)) {
              seen.add(key);
              all.push(position);
            }
          }
        }
        reels.showWin(all, { line: false });
        markers.show(wins.map((win) => win.line));
      }

      /* ---- dial: the multiplier applied, the win counting up ---- */
      if (dialEvent) {
        const lineTotal = micro(dialEvent.lineTotal);
        const applied = micro(dialEvent.amount);
        if (!seq.skipped) {
          hud.setMessage(
            t('msg.equation', { line: money(lineTotal), mult: formatMultiple(dialEvent.multiplier), total: money(applied) }),
            { win: true },
          );
          dial.pulse();
          hud.pulseDialValue();
          hud.setWin(money(lineTotal), lineTotal, { counting: true });
          await seq.wait(timing.equation * 0.4);
          await countUp(lineTotal, applied, dialEvent.multiplier === 1 ? 0 : timing.countUp, seq, (value) => {
            hud.setWin(money(value), value, { counting: true });
          });
          await seq.wait(timing.equation * 0.6);
        }
      }

      /* ---- finalWin: the total, and a banner for the larger wins ---- */
      if (total > 0) {
        const tier = winTier(round.payoutMultiplier, round.costMultiplier);
        hud.setWin(money(total), total, { counting: false });
        hud.setMessage(t('msg.win', { amount: money(total) }), { win: true });
        if (tier?.sound) audio.play(tier.sound);
        if (tier?.banner) await showBanner(tier, total, timing.banner[tier.id] ?? 2, seq);
        hideBanner();
        await seq.wait(timing.afterWin);
      } else {
        hud.setWin('', 0);
        hud.setMessage(t('msg.idle'));
        await seq.wait(timing.afterLoss);
      }
      return total;
    },
  };
}
