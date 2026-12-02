/**
 * Replay mode: show one finished round again.
 *
 * Launched with replay=true&game=..&version=..&mode=..&event=..&amount=..
 * The only RGS call made is rgs.replay(). There is no session, no balance and
 * no bet control: a Play button, the whole round, the result, and Play again.
 */
import { MODES } from './engine.js';
import { MICRO, normalizeRound } from './rgs.js';
import { formatMoney, formatMultiple } from './currency.js';
import { t } from './i18n.js';
import { Sequence } from './presenter.js';
import { openMenu } from './rules.js';
import { $ } from './dom.js';

const root = document.documentElement;

export async function startReplay(shared) {
  const { params, rgs, assets, audio, panels, hud, presenter, handlers } = shared;
  root.dataset.replay = '';

  const currency = params.currency || 'USD';
  const hasAmount = params.amount > 0;
  // Without an amount in the link, wins are shown as multiples of the bet.
  const bet = hasAmount ? params.amount : MICRO;
  const money = hasAmount ? (amount) => formatMoney(amount, currency) : (amount) => `${formatMultiple(amount / MICRO)}×`;
  shared.money = money;

  const modeName = String(params.mode || '').toLowerCase();
  const modeTitle = MODES[modeName]?.title || params.mode || '';
  // A mode that costs more than the bet says so: the round is judged against what it cost.
  const cost = MODES[modeName]?.cost || 1;
  const infoLine = !hasAmount
    ? t('replay.infoNoAmount', { mode: modeTitle })
    : cost > 1
      ? t('replay.infoCost', { mode: modeTitle, amount: money(bet), cost: money(bet * cost) })
      : t('replay.info', { mode: modeTitle, amount: money(bet) });

  const card = $('#replayCard');
  const info = $('#replayInfo');
  const result = $('#replayResult');
  const button = $('#replayPlay');

  const state = {
    phase: 'loading', // loading | ready | playing | done | error
    round: null,
    seq: null,
    turbo: false,
  };

  function show() {
    root.dataset.phase = state.phase === 'playing' ? 'round' : state.phase === 'loading' ? 'boot' : 'idle';
    card.hidden = state.phase === 'playing';
    // Once the round has played, the card moves off the board so the result stays in view.
    card.classList.toggle('is-docked', state.phase === 'done');
    info.textContent = infoLine;
    result.classList.toggle('is-error', state.phase === 'error');
    button.hidden = state.phase === 'loading';
    if (state.phase === 'loading') result.textContent = t('replay.loading');
    if (state.phase === 'ready') result.textContent = '';
    if (state.phase === 'error') {
      result.textContent = `${t('replay.error.title')}. ${t('replay.error.body')}`;
      button.textContent = t('common.retry');
    } else {
      button.textContent = t(state.phase === 'done' ? 'replay.again' : 'replay.play');
    }
    const playing = state.phase === 'playing';
    hud.setSpin({
      face: playing ? 'stop' : 'play',
      label: playing ? 'hud.stop' : state.phase === 'done' ? 'replay.again' : 'replay.play',
      enabled: playing ? !state.seq?.skipped : state.phase === 'ready' || state.phase === 'done',
    });
  }

  async function load() {
    state.phase = 'loading';
    show();
    try {
      const data = await rgs.replay({ game: params.game, version: params.version, mode: params.mode, event: params.event });
      const round = normalizeRound(data, { mode: modeName, amount: bet, costMultiplier: cost });
      if (!round || !round.events.some((event) => event.type === 'reveal')) throw new Error('Replay has no events');
      state.round = round;
      state.phase = 'ready';
    } catch {
      state.round = null;
      state.phase = 'error';
    }
    show();
    if (state.phase !== 'loading') button.focus({ preventScroll: true });
  }

  async function play() {
    if (!state.round || state.phase === 'playing') return;
    const seq = new Sequence();
    state.seq = seq;
    state.phase = 'playing';
    show();
    if (document.activeElement === button) button.blur();
    presenter.start({ turbo: state.turbo });
    const win = await presenter.present(state.round, { bet, turbo: state.turbo, seq });
    state.phase = 'done';
    result.textContent = win > 0 ? t('replay.win', { amount: money(win) }) : t('replay.noWin');
    show();
    button.focus({ preventScroll: true });
  }

  function press() {
    if (panels.isOpen) return;
    if (state.phase === 'playing') {
      if (state.seq && !state.seq.skipped) {
        state.seq.skip();
        show();
      }
    } else if (state.phase === 'error') load();
    else if (state.phase === 'ready' || state.phase === 'done') play();
  }

  const setSound = (on) => {
    audio.setMuted(!on);
    hud.setSound(on);
  };
  const setTurbo = (on) => {
    state.turbo = Boolean(on);
    hud.setTurbo(state.turbo);
  };

  handlers.press = (name) => {
    audio.play('audio.buttonClick');
    if (name === 'spin') press();
    else if (name === 'sound') setSound(audio.muted);
    else if (name === 'turbo') setTurbo(!state.turbo);
    else if (name === 'menu') {
      openMenu(panels, {
        assets,
        bet,
        mode: modeName,
        money: hasAmount ? money : (amount) => formatMoney(amount, currency),
        flags: {},
        modesAllowed: true,
        replay: true,
        getSound: () => !audio.muted,
        setSound,
        getTurbo: () => state.turbo,
        setTurbo,
        fullscreen: null,
        demoReset: null,
      });
    }
  };

  button.addEventListener('click', () => {
    audio.play('audio.buttonClick');
    press();
  });

  document.addEventListener('keydown', (event) => {
    if (event.key !== ' ' && event.code !== 'Space') return;
    if (panels.isOpen) return;
    const focused = document.activeElement;
    if (focused && focused !== document.body && focused.matches('button, input, select, textarea, a[href]')) return;
    event.preventDefault();
    if (!event.repeat) press();
  });

  hud.setReplayLine(infoLine);
  hud.setWin('', 0);
  shared.hideLoading();
  await load();
}
