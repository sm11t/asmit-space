/**
 * The game: session, bet, modes, rounds, autoplay and errors.
 *
 * Money rules this file keeps to:
 *   - the balance shown is always one the RGS sent (authenticate, play, endRound)
 *   - a round's win is payoutMultiplier x base bet, straight from the round
 *   - nothing is added to or taken from the balance in the browser
 */
import { MODES, MODE_NAMES, SYMBOL_INFO, WILD } from './engine.js';
import { RgsError, normalizeRound } from './rgs.js';
import { AUTOPLAY, TIMING } from './config.js';
import { betLevels, defaultBet, stepBet } from './bets.js';
import { formatMoney, formatMultiple } from './currency.js';
import { applyTexts, listNumbers, setSocial, t } from './i18n.js';
import { autoplayPanel, betPicker, confirmDialog, errorDialog } from './panels.js';
import { Sequence } from './presenter.js';
import { openMenu } from './rules.js';
import { $ } from './dom.js';

const root = document.documentElement;
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// The mode every round is played in unless the switch is on, and the mode the switch turns on.
const BASE_MODE = MODE_NAMES.find((name) => MODES[name].cost === 1) || MODE_NAMES[0];
const FEATURE_MODE = MODE_NAMES.find((name) => name !== BASE_MODE) || null;

/** jurisdiction.minimumRoundDuration in milliseconds. Values up to 60 are read as seconds. */
function minimumRoundMs(value) {
  const n = Number(value);
  if (!Number.isFinite(n) || n <= 0) return 0;
  return n <= 60 ? n * 1000 : n;
}

export async function startGame(shared) {
  const { params, rgs, assets, audio, panels, hud, presenter, handlers } = shared;

  const game = {
    phase: 'boot', // boot | idle | round
    currency: params.currency || 'USD',
    balance: 0,
    levels: [],
    bet: 0,
    mode: BASE_MODE,
    modeConfirmed: false,
    turbo: false,
    flags: {},
    minRoundMs: 0,
    autoplay: null, // { remaining, stopWinAbove, stopLossBelow, startBalance, timer }
    seq: null, // the presentation now on screen, while it can still be skipped
    shownBetID: null, // the last round put on screen
    stale: false, // an RGS call failed, so the session is read again before the next round
    recovering: false,
    asking: false, // a confirmation dialog is open
  };

  const money = (amount) => formatMoney(amount, game.currency);
  shared.money = money;

  /* ---------------------------------------------------------------- display */

  function setBalance(amount) {
    game.balance = Number(amount) || 0;
    hud.setBalance(money(game.balance), game.balance);
  }

  const featureAllowed = () => Boolean(FEATURE_MODE) && !game.flags.disabledBuyFeature;
  const slamAllowed = () => !game.flags.disabledSlamstop;
  const roundCost = () => game.bet * MODES[game.mode].cost;

  function showBet() {
    hud.setBet(money(game.bet), game.bet);
    if (FEATURE_MODE) {
      const mode = MODES[FEATURE_MODE];
      hud.setMode({
        on: game.mode === FEATURE_MODE,
        title: mode.title,
        costLine: t('mode.costLine', { mult: formatMultiple(mode.cost), amount: money(game.bet * mode.cost) }),
        hint: t('mode.hint', { reels: listNumbers(mode.wildReels.map((r) => r + 1)) }),
      });
    }
  }

  function refresh() {
    root.dataset.phase = game.phase;
    const idle = game.phase === 'idle';
    const free = idle && !game.autoplay && !game.asking;
    const index = game.levels.indexOf(game.bet);
    hud.setEnabled({
      betMinus: free && index > 0,
      betPlus: free && index >= 0 && index < game.levels.length - 1,
      betPick: free && game.levels.length > 1,
      autoplay: Boolean(game.autoplay) || free,
      modeSwitch: free,
    });
    if (game.phase === 'round') {
      const canSlam = slamAllowed() && game.seq && !game.seq.skipped;
      hud.setSpin({ face: slamAllowed() ? 'stop' : 'spin', enabled: Boolean(canSlam) });
    } else {
      hud.setSpin({ face: 'spin', enabled: free && game.bet > 0 });
    }
    $('#demoReset').disabled = !free;
  }

  function setPhase(phase) {
    game.phase = phase;
    refresh();
  }

  /* ---------------------------------------------------------------- errors */

  async function showError(error, options) {
    audio.play('audio.error');
    const choice = await errorDialog(panels, error, options);
    if (choice === 'reload') location.reload();
  }

  /**
   * A round could not be started or finished. Stop everything and say why.
   *
   * After a failed call nobody here knows whether the RGS acted on it, so once
   * the player has read the message the session is read again without fuss.
   * If that fails too, the next round tries again and reports it.
   */
  async function fail(error) {
    stopAutoplay();
    game.stale = true;
    game.seq = null;
    setPhase('idle');
    await showError(error);
    if (game.recovering || game.phase !== 'idle') return;
    game.recovering = true;
    setPhase('round');
    let shown = false;
    try {
      shown = await recover();
    } catch {
      /* still out of reach */
    } finally {
      game.recovering = false;
    }
    if (!shown) setPhase('idle');
  }

  /* ---------------------------------------------------------------- rounds */

  /** A round as the RGS reported it. Where it leaves the cost out, the mode's cost is used. */
  function readRound(raw, fallback = {}) {
    if (!raw) return null;
    const mode = MODES[String(raw.mode || fallback.mode || '').toLowerCase()];
    return normalizeRound(raw, { ...fallback, costMultiplier: fallback.costMultiplier ?? mode?.cost });
  }

  /** Collect an open round's win. */
  async function closeRound() {
    try {
      const closed = await rgs.endRound();
      if (closed?.balance) setBalance(closed.balance.amount);
    } catch (error) {
      if (error?.code === 'ERR_NETWORK') throw error;
      // The RGS refused. If it holds no open round, an earlier end-round got
      // through and only its answer was lost: the win is already in the balance.
      const session = await rgs.authenticate();
      if (session?.balance) setBalance(session.balance.amount);
      if (session?.round?.active === true) throw error;
    }
  }

  /**
   * Read the session again and finish whatever the RGS still holds: a round the
   * player has not seen is played out, a win not yet collected is collected.
   * Resolves true if a round was shown.
   */
  async function recover() {
    const session = await rgs.authenticate();
    if (!session?.balance) throw new RgsError('ERR_GEN', 'Incomplete authenticate response');
    setBalance(session.balance.amount);
    const round = readRound(session.round);
    if (round?.events.length) {
      const unseen = round.betID === null ? round.active : round.betID !== game.shownBetID;
      if (unseen) {
        game.stale = false;
        await resumeRound(round);
        return true;
      }
      if (round.active) await closeRound();
    }
    game.stale = false;
    return false;
  }

  async function settle(round, bet, seq, startedAt) {
    game.shownBetID = round.betID;
    const win = await presenter.present(round, { bet, turbo: game.turbo, seq });
    game.seq = null; // nothing left to skip
    refresh();
    if (round.active) {
      try {
        await closeRound();
      } catch (error) {
        return fail(error);
      }
    }
    const wait = game.minRoundMs - (performance.now() - startedAt);
    if (wait > 0) await sleep(wait);
    setPhase('idle');
    return continueAutoplay(win);
  }

  async function playRound() {
    if (game.phase !== 'idle') return;
    const startedAt = performance.now();
    const bet = game.bet;
    const mode = MODES[game.mode];
    const seq = new Sequence();
    game.seq = seq;
    setPhase('round');

    if (game.stale) {
      try {
        // An unfinished round takes the place of the new one.
        if (await recover()) return;
      } catch (error) {
        await fail(error);
        return;
      }
    }

    presenter.start({ turbo: game.turbo });
    let response;
    try {
      response = await rgs.play({ amount: bet, mode: mode.name });
      if (!response?.round) throw new RgsError('ERR_GEN', 'No round in the play response');
    } catch (error) {
      await presenter.abort();
      await fail(error);
      return;
    }
    if (response.balance) setBalance(response.balance.amount);
    const round = readRound(response.round, { mode: mode.name, amount: bet, costMultiplier: mode.cost });
    await settle(round, bet, seq, startedAt);
  }

  /** A round the RGS still holds open from an earlier visit: show it, then close it. */
  async function resumeRound(round) {
    const seq = new Sequence();
    game.seq = seq;
    // Put the controls where that round left them.
    if (game.levels.includes(round.amount)) game.bet = round.amount;
    if (round.mode !== game.mode && MODES[round.mode] && (round.mode === BASE_MODE || featureAllowed())) {
      game.mode = round.mode;
      game.modeConfirmed = false;
    }
    showBet();
    setPhase('round');
    const bet = round.amount > 0 ? round.amount : game.bet;
    presenter.start({ turbo: game.turbo });
    hud.setMessage(t('msg.resume'));
    await settle(round, bet, seq, performance.now());
  }

  function slam() {
    if (game.phase !== 'round' || !slamAllowed() || !game.seq || game.seq.skipped) return;
    game.seq.skip();
    refresh();
  }

  /** The first round after the Master Key switch is turned on needs a yes. */
  async function confirmMode() {
    const mode = MODES[game.mode];
    if (mode.cost === 1 || game.modeConfirmed) return true;
    game.asking = true;
    refresh();
    const amount = money(roundCost());
    const yes = await confirmDialog(panels, {
      title: t('mode.confirm.title', { title: mode.title }),
      lines: [
        t('mode.confirm.cost', { amount, mult: formatMultiple(mode.cost), bet: money(game.bet) }),
        t('mode.confirm.what', { reels: listNumbers(mode.wildReels.map((r) => r + 1)), wild: SYMBOL_INFO[WILD].name }),
      ],
      confirmLabel: t('mode.confirm.ok', { amount }),
    });
    game.asking = false;
    if (yes) game.modeConfirmed = true;
    refresh();
    return yes;
  }

  async function pressSpin() {
    if (panels.isOpen || game.asking) return;
    if (game.phase === 'round') {
      slam();
      return;
    }
    if (game.phase !== 'idle' || game.autoplay || !(game.bet > 0)) return;
    if (!(await confirmMode())) return;
    await playRound();
  }

  /* ---------------------------------------------------------------- autoplay */

  function stopAutoplay() {
    if (!game.autoplay) return;
    clearTimeout(game.autoplay.timer);
    game.autoplay = null;
    hud.setAutoplay(null);
    refresh();
  }

  function nextAutoplayRound() {
    const auto = game.autoplay;
    if (!auto || game.phase !== 'idle') return;
    if (panels.isOpen) {
      // Wait for the player to finish with the menu rather than play behind it.
      auto.timer = setTimeout(nextAutoplayRound, 300);
      return;
    }
    auto.remaining -= 1;
    hud.setAutoplay(auto.remaining);
    playRound();
  }

  function continueAutoplay(win) {
    const auto = game.autoplay;
    if (!auto) return;
    const done = auto.remaining <= 0;
    const wonEnough = auto.stopWinAbove > 0 && win > auto.stopWinAbove;
    const lostEnough = auto.stopLossBelow > 0 && auto.startBalance - game.balance >= auto.stopLossBelow;
    if (done || wonEnough || lostEnough) {
      stopAutoplay();
      return;
    }
    const gap = (game.turbo ? TIMING.turbo : TIMING.normal).autoplayGap;
    auto.timer = setTimeout(nextAutoplayRound, gap * 1000);
    refresh();
  }

  async function pressAutoplay() {
    if (game.autoplay) {
      stopAutoplay();
      return;
    }
    if (game.phase !== 'idle' || game.asking || game.flags.disabledAutoplay || !(game.bet > 0)) return;
    game.asking = true;
    refresh();
    const settings = await autoplayPanel(panels, { options: AUTOPLAY, costPerRound: roundCost(), format: money });
    game.asking = false;
    refresh();
    if (!settings || game.phase !== 'idle') return;
    if (!(await confirmMode())) return;
    game.autoplay = { ...settings, remaining: settings.rounds, startBalance: game.balance, timer: 0 };
    hud.setAutoplay(game.autoplay.remaining);
    refresh();
    nextAutoplayRound();
  }

  /* ---------------------------------------------------------------- bet and mode */

  function setBet(amount) {
    if (!game.levels.includes(amount) || game.phase !== 'idle' || game.autoplay) return;
    game.bet = amount;
    showBet();
    refresh();
  }

  async function pressBetPick() {
    if (game.phase !== 'idle' || game.autoplay || game.asking) return;
    const chosen = await betPicker(panels, { levels: game.levels, current: game.bet, format: money });
    if (chosen !== null && chosen !== undefined) setBet(chosen);
  }

  function pressModeSwitch() {
    if (!featureAllowed() || game.phase !== 'idle' || game.autoplay || game.asking) return;
    const turningOn = game.mode !== FEATURE_MODE;
    game.mode = turningOn ? FEATURE_MODE : BASE_MODE;
    game.modeConfirmed = false; // asked again every time it is switched on
    showBet();
    refresh();
  }

  /* ---------------------------------------------------------------- menu and settings */

  function setTurbo(on) {
    if (game.flags.disabledTurbo) return;
    game.turbo = Boolean(on);
    hud.setTurbo(game.turbo);
  }

  function setSound(on) {
    audio.setMuted(!on);
    hud.setSound(on);
  }

  function resetDemo() {
    if (!rgs.isLocal || typeof rgs.reset !== 'function' || game.phase !== 'idle' || game.autoplay) return;
    const fresh = rgs.reset();
    if (fresh?.balance) setBalance(fresh.balance.amount);
  }

  function pressMenu() {
    const canFullscreen = document.fullscreenEnabled && !game.flags.disabledFullscreen;
    openMenu(panels, {
      assets,
      bet: game.bet,
      mode: game.mode,
      money,
      flags: game.flags,
      modesAllowed: featureAllowed(),
      replay: false,
      getSound: () => !audio.muted,
      setSound,
      getTurbo: () => game.turbo,
      setTurbo,
      fullscreen: canFullscreen
        ? {
            get: () => Boolean(document.fullscreenElement),
            set: (on) => {
              const done = on ? root.requestFullscreen?.() : document.exitFullscreen?.();
              done?.catch?.(() => {});
            },
          }
        : null,
      demoReset: rgs.isLocal
        ? { available: () => game.phase === 'idle' && !game.autoplay, run: resetDemo }
        : null,
    });
  }

  /* ---------------------------------------------------------------- input */

  handlers.press = (name, event) => {
    audio.play('audio.buttonClick');
    switch (name) {
      case 'spin':
        // A jurisdiction that turns the spacebar off means it for a focused Spin button too.
        if (game.flags.disabledSpacebar && event?.detail === 0 && lastKey === ' ') return;
        pressSpin();
        break;
      case 'menu': pressMenu(); break;
      case 'sound': setSound(audio.muted); break;
      case 'turbo': setTurbo(!game.turbo); break;
      case 'autoplay': pressAutoplay(); break;
      case 'betMinus': setBet(stepBet(game.levels, game.bet, -1)); break;
      case 'betPlus': setBet(stepBet(game.levels, game.bet, 1)); break;
      case 'betPick': pressBetPick(); break;
      case 'modeSwitch': pressModeSwitch(); break;
      default:
    }
  };

  let lastKey = '';
  document.addEventListener('keydown', (event) => {
    lastKey = event.key;
    if (event.key !== ' ' && event.code !== 'Space') return;
    if (panels.isOpen) return; // a dialog's own buttons take the key
    const focused = document.activeElement;
    const onControl = focused && focused !== document.body && focused.matches('button, input, select, textarea, a[href]');
    if (game.flags.disabledSpacebar) {
      if (focused === hud.nodes.spin) event.preventDefault();
      return;
    }
    if (onControl) return; // the focused button is pressed, as on any page
    event.preventDefault();
    if (event.repeat) return;
    pressSpin();
  });

  $('#demoReset').addEventListener('click', (event) => {
    if (event.detail > 0) event.currentTarget.blur();
    audio.play('audio.buttonClick');
    resetDemo();
  });

  /* ---------------------------------------------------------------- session */

  let session;
  try {
    session = await rgs.authenticate();
    if (!session?.balance || !session?.config) throw new RgsError('ERR_GEN', 'Incomplete authenticate response');
  } catch (error) {
    shared.hideLoading();
    await showError(error, { boot: true });
    return;
  }

  const config = session.config;
  game.flags = config.jurisdiction || {};
  game.minRoundMs = minimumRoundMs(game.flags.minimumRoundDuration);
  game.currency = session.balance.currency || game.currency;
  if (game.flags.socialCasino || params.social) {
    setSocial(true);
    applyTexts();
    hud.relabel();
    hud.setSound(!audio.muted);
    hud.setAutoplay(null);
    hud.setMessage(t('msg.idle'));
  }
  hud.setTurbo(false);
  hud.setAvailable({
    turbo: !game.flags.disabledTurbo,
    autoplay: !game.flags.disabledAutoplay,
    modeSwitch: featureAllowed(),
  });

  game.levels = betLevels(config);
  game.bet = defaultBet(game.levels, config);
  setBalance(session.balance.amount);
  hud.setWin('', 0);
  showBet();
  $('#demoTag').hidden = !rgs.isLocal;

  // The last round the RGS holds. Open: play it out and collect it. Closed: show how it ended.
  const last = readRound(session.round);
  const resumable = Boolean(last?.active && last.events.length);
  if (last && !resumable && last.events.length) {
    presenter.showStill(last);
    game.shownBetID = last.betID;
  }

  setPhase('idle');
  shared.hideLoading();
  if (resumable) await resumeRound(last);
}
