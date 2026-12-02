/**
 * The HUD as a view: it shows what it is told and reports presses.
 * It holds no game state and never works out an amount.
 */
import { $ } from './dom.js';
import { setLabel, t } from './i18n.js';

/** The amounts on the plates. Each is refitted when its text or the layout changes. */
const fitted = new Set();

/**
 * Shrinks an amount's type until it fits inside its plate. The text is measured,
 * so no amount, in any currency or layout, is ever cut off.
 */
function fit(node) {
  node.style.fontSize = '';
  const plate = node.parentElement;
  if (!plate || !node.textContent) return;
  const style = getComputedStyle(plate);
  const room = plate.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
  const width = node.offsetWidth;
  if (room <= 0 || width <= room) return;
  const size = parseFloat(getComputedStyle(node).fontSize);
  node.style.fontSize = `${Math.floor(((size * room) / width) * 97) / 100}px`;
}

function setValue(node, text, micro) {
  node.textContent = text;
  fitted.add(node);
  fit(node);
  if (micro === null || micro === undefined) delete node.dataset.micro;
  else node.dataset.micro = String(micro);
}

export function createHud({ on }) {
  const nodes = {
    menu: $('#btnMenu'),
    sound: $('#btnSound'),
    spin: $('#btnSpin'),
    turbo: $('#btnTurbo'),
    autoplay: $('#btnAutoplay'),
    autoplayCount: $('#autoplayCount'),
    betMinus: $('#btnBetMinus'),
    betPlus: $('#btnBetPlus'),
    betPlate: $('#btnBet'),
    bet: $('#bet'),
    balance: $('#balance'),
    win: $('#win'),
    winPlate: $('#plateWin'),
    replayPlate: $('#plateReplay'),
    replayLine: $('#replayLine'),
    mode: $('#mode'),
    modeTitle: $('#modeTitle'),
    modeSwitch: $('#modeSwitch'),
    modeCost: $('#modeCost'),
    modeHint: $('#modeHint'),
    dialUnit: $('#dialUnit'),
    dialValue: $('#dialValue'),
    message: $('#message'),
  };

  const press = (node, name) =>
    node.addEventListener('click', (event) => {
      // After a mouse or touch press, give the keyboard back to the game so the
      // spacebar spins instead of pressing this button again.
      if (event.detail > 0) node.blur();
      on(name, event);
    });
  press(nodes.menu, 'menu');
  press(nodes.sound, 'sound');
  press(nodes.spin, 'spin');
  press(nodes.turbo, 'turbo');
  press(nodes.autoplay, 'autoplay');
  press(nodes.betMinus, 'betMinus');
  press(nodes.betPlus, 'betPlus');
  press(nodes.betPlate, 'betPick');
  press(nodes.modeSwitch, 'modeSwitch');

  // The plates change size with the layout (js/stage.js sets these attributes).
  new MutationObserver(() => fitted.forEach(fit)).observe(document.documentElement, {
    attributes: true,
    attributeFilter: ['data-layout', 'data-compact', 'data-replay'],
  });

  let spinLabel = 'hud.spin';

  return {
    nodes,

    setBalance(text, micro) {
      setValue(nodes.balance, text, micro);
    },
    setBet(text, micro) {
      setValue(nodes.bet, text, micro);
    },
    /** `counting` lights the plate while the amount is still adding up. */
    setWin(text, micro, { counting = false } = {}) {
      setValue(nodes.win, text, micro);
      nodes.winPlate.classList.toggle('is-counting', counting);
    },

    setMessage(text, { win = false } = {}) {
      nodes.message.textContent = text;
      nodes.message.classList.toggle('is-win', win);
    },

    setDialValue(text, { spinning = false } = {}) {
      nodes.dialValue.textContent = text;
      nodes.dialUnit.classList.toggle('is-spinning', spinning);
    },
    pulseDialValue() {
      nodes.dialUnit.classList.remove('is-applied');
      void nodes.dialUnit.offsetWidth;
      nodes.dialUnit.classList.add('is-applied');
    },
    clearDialPulse() {
      nodes.dialUnit.classList.remove('is-applied');
    },

    /** face: 'spin' | 'stop' | 'play' */
    setSpin({ face, enabled, label }) {
      if (face) {
        nodes.spin.dataset.face = face;
        spinLabel = label || (face === 'stop' ? 'hud.stop' : face === 'play' ? 'replay.play' : 'hud.spin');
        setLabel(nodes.spin, t(spinLabel));
      }
      if (enabled !== undefined) nodes.spin.disabled = !enabled;
    },

    setSound(onNow) {
      nodes.sound.setAttribute('aria-pressed', String(onNow));
      setLabel(nodes.sound, t(onNow ? 'hud.soundOn' : 'hud.soundOff'));
    },

    setTurbo(onNow) {
      nodes.turbo.setAttribute('aria-pressed', String(onNow));
      setLabel(nodes.turbo, t(onNow ? 'hud.turboOn' : 'hud.turboOff'));
    },

    /** remaining: a number while autoplay runs, null when it does not. */
    setAutoplay(remaining) {
      const running = remaining !== null;
      nodes.autoplay.setAttribute('aria-pressed', String(running));
      nodes.autoplayCount.textContent = running ? String(remaining) : '';
      setLabel(nodes.autoplay, running ? t('hud.autoplayStop', { n: remaining }) : t('hud.autoplay'));
    },

    /** Which controls can be pressed right now. */
    setEnabled({ betMinus, betPlus, betPick, autoplay, modeSwitch }) {
      nodes.betMinus.disabled = !betMinus;
      nodes.betPlus.disabled = !betPlus;
      nodes.betPlate.disabled = !betPick;
      nodes.autoplay.disabled = !autoplay;
      nodes.modeSwitch.disabled = !modeSwitch;
    },

    /** Hide controls a jurisdiction does not allow. */
    setAvailable({ turbo, autoplay, modeSwitch }) {
      nodes.turbo.hidden = !turbo;
      nodes.autoplay.hidden = !autoplay;
      nodes.mode.hidden = !modeSwitch;
    },

    setMode({ on: active, title, costLine, hint }) {
      nodes.mode.classList.toggle('is-on', active);
      nodes.modeSwitch.setAttribute('aria-checked', String(active));
      nodes.modeTitle.textContent = title;
      nodes.modeCost.textContent = costLine;
      nodes.modeHint.textContent = hint;
      setLabel(nodes.modeSwitch, t(active ? 'mode.switchOn' : 'mode.switchOff', { title }));
    },

    setReplayLine(text) {
      nodes.replayPlate.hidden = false;
      setValue(nodes.replayLine, text);
    },

    /** Re-apply the labels that depend on the language mode. */
    relabel() {
      setLabel(nodes.spin, t(spinLabel));
    },
  };
}
