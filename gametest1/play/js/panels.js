/**
 * Dialogs: one modal at a time, drawn over the game at the window's real size.
 *
 *   panels.open({ title, body, actions, tabs, wide, dismissible }) -> Promise<value>
 *
 * The promise resolves with the value of the action pressed, or null when the
 * dialog is dismissed (close button, Escape, a click outside).
 * The specific dialogs the game needs are built on top of it below.
 */
import { el, $$ } from './dom.js';
import { t } from './i18n.js';

export function createPanels(root, { onOpen, onClose } = {}) {
  let current = null; // { node, resolve, dismissible, restoreFocus }

  function close(value = null) {
    if (!current) return;
    const { node, resolve, restoreFocus } = current;
    current = null;
    node.remove();
    if (restoreFocus && document.contains(restoreFocus) && !restoreFocus.disabled) restoreFocus.focus({ preventScroll: true });
    if (document.activeElement && document.activeElement !== document.body && !root.contains(document.activeElement)) {
      // Leave nothing focused on the stage, so the spacebar goes back to meaning "spin".
      document.activeElement.blur();
    }
    resolve(value);
    if (onClose) onClose();
  }

  function onKeyDown(event) {
    if (!current) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      if (current.dismissible) close(null);
      return;
    }
    if (event.key !== 'Tab') return;
    const focusable = $$('button:not(:disabled), [href], [tabindex]:not([tabindex="-1"])', current.node);
    if (!focusable.length) return;
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    } else if (!current.node.contains(document.activeElement)) {
      event.preventDefault();
      first.focus();
    }
  }
  document.addEventListener('keydown', onKeyDown, true);

  /**
   * body: a node, an array of nodes, or a function (api) => node(s), api = { close }.
   * actions: [{ label, value, primary }]
   * tabs: [{ id, label, render: () => node }], shown in place of body
   * focus: 'primary' (the main action), 'safe' (the other action) or 'body' (the scrolling text)
   */
  function open({ title, body, actions = [], tabs = null, tab = null, wide = false, dismissible = true, role = 'dialog', focus = tabs ? 'body' : 'primary' }) {
    close(null);
    return new Promise((resolve) => {
      const api = { close };
      const bodyNode = el('div.modal-body');
      const head = el('div.modal-head', null, el('h2.modal-title', { text: title, id: 'modalTitle' }));
      if (dismissible) {
        const x = el('button.modal-close', { type: 'button', onClick: () => close(null) });
        x.setAttribute('aria-label', t('common.close'));
        head.append(x);
      }
      const modal = el(`div.modal${wide ? '.modal-wide' : ''}`, { role, 'aria-modal': 'true', 'aria-labelledby': 'modalTitle' }, head);

      if (tabs) {
        const strip = el('div.tabs', { role: 'tablist' });
        const select = (id) => {
          for (const button of strip.children) button.setAttribute('aria-selected', String(button.dataset.tab === id));
          const chosen = tabs.find((entry) => entry.id === id) || tabs[0];
          bodyNode.replaceChildren(...[chosen.render(api)].flat());
          bodyNode.scrollTop = 0;
        };
        for (const entry of tabs) {
          strip.append(el('button.tab', { type: 'button', role: 'tab', text: entry.label, dataset: { tab: entry.id }, onClick: () => select(entry.id) }));
        }
        modal.append(strip);
        select(tab || tabs[0].id);
      } else {
        const content = typeof body === 'function' ? body(api) : body;
        bodyNode.append(...[content].flat().filter(Boolean));
      }
      modal.append(bodyNode);

      let primary = null;
      if (actions.length) {
        const foot = el('div.modal-foot');
        for (const action of actions) {
          const button = el(`button.action${action.primary ? '.action-primary' : ''}`, { type: 'button', text: action.label, onClick: () => close(action.value) });
          if (action.primary) primary = button;
          foot.append(button);
        }
        modal.append(foot);
      }

      const backdrop = el('div.modal-backdrop', null, modal);
      backdrop.addEventListener('pointerdown', (event) => {
        if (event.target === backdrop && current?.dismissible) close(null);
      });

      const active = document.activeElement;
      current = { node: backdrop, resolve, dismissible, restoreFocus: active && active !== document.body ? active : null };
      root.append(backdrop);
      // Where the keyboard starts. A press of the spacebar must never confirm
      // something by accident, so a dialog that asks a question starts on its
      // safe answer; a panel to read starts on its scrolling body.
      let first = primary || modal.querySelector('.modal-foot button, .modal-close, button');
      if (focus === 'safe') first = modal.querySelector('.modal-foot .action:not(.action-primary)') || first;
      if (focus === 'body') {
        bodyNode.tabIndex = 0;
        first = bodyNode;
      }
      first?.focus({ preventScroll: true });
      if (onOpen) onOpen();
    });
  }

  return {
    open,
    close,
    get isOpen() {
      return Boolean(current);
    },
  };
}

/* ------------------------------------------------------------------ *
 * The game's dialogs
 * ------------------------------------------------------------------ */

/** Yes / no. Resolves true only when the confirm button is pressed. */
export async function confirmDialog(panels, { title, lines, confirmLabel, cancelLabel = t('common.cancel') }) {
  const value = await panels.open({
    title,
    focus: 'safe',
    body: lines.map((line) => el('p', { text: line })),
    actions: [
      { label: cancelLabel, value: false },
      { label: confirmLabel, value: true, primary: true },
    ],
  });
  return value === true;
}

/** How each RGS error code is explained, and what the player can do next. */
const ERROR_VIEW = {
  ERR_IPB: { key: 'error.ERR_IPB', action: 'ok' },
  ERR_IS: { key: 'error.session', action: 'reload' },
  ERR_ATE: { key: 'error.session', action: 'reload' },
  ERR_GLE: { key: 'error.ERR_GLE', action: 'ok' },
  ERR_LOC: { key: 'error.ERR_LOC', action: 'ok' },
  ERR_MAINTENANCE: { key: 'error.ERR_MAINTENANCE', action: 'retry' },
  ERR_NETWORK: { key: 'error.ERR_NETWORK', action: 'ok' },
};

/**
 * Tell the player about a failed RGS call. It can always be closed, so the game
 * is never left behind a dialog; the one exception is a failure to start at
 * all (`boot`), where reloading is the only thing left to do.
 * Resolves 'reload', 'retry', 'ok' or null (dismissed).
 */
export function errorDialog(panels, error, { boot = false } = {}) {
  const code = String(error?.code || 'ERR_GEN');
  const view = ERROR_VIEW[code] || { key: boot ? 'error.boot' : 'error.generic', action: boot ? 'reload' : 'ok' };
  const actions = [];
  if (view.action === 'reload' || boot) {
    if (!boot) actions.push({ label: t('common.close'), value: null });
    actions.push({ label: t('common.reload'), value: 'reload', primary: true });
  } else if (view.action === 'retry') {
    actions.push({ label: t('common.close'), value: null }, { label: t('common.reload'), value: 'reload', primary: true });
  } else {
    actions.push({ label: t('common.ok'), value: 'ok', primary: true });
  }
  return panels.open({
    title: t(`${view.key}.title`),
    role: 'alertdialog',
    dismissible: !boot,
    body: [el('p', { text: t(`${view.key}.body`) }), el('p.modal-code', { text: t('error.code', { code }) })],
    actions,
  });
}

/** Every bet level as a grid of buttons. Resolves the chosen level, or null. */
export function betPicker(panels, { levels, current, format }) {
  return panels.open({
    title: t('bet.title'),
    body: (api) => {
      const grid = el('div.chips', { role: 'radiogroup' });
      for (const level of levels) {
        grid.append(el('button.chip', { type: 'button', role: 'radio', 'aria-checked': String(level === current), text: format(level), onClick: () => api.close(level) }));
      }
      queueMicrotask(() => grid.querySelector('[aria-checked="true"]')?.focus({ preventScroll: false }));
      return grid;
    },
  });
}

/**
 * Autoplay settings. Nothing starts until the confirm button is pressed.
 * Resolves { rounds, stopWinAbove, stopLossBelow } (amounts in API money, 0 = off) or null.
 */
export function autoplayPanel(panels, { options, costPerRound, format }) {
  const choice = { rounds: options.defaultRounds, stopWin: 0, stopLoss: 0 };
  let startButton = null;

  const group = (legend, key, values, label) => {
    const set = el('fieldset.field', null, el('legend', { text: legend }));
    const grid = el('div.chips.chips-tight', { role: 'radiogroup' });
    for (const value of values) {
      const chip = el('button.chip', { type: 'button', role: 'radio', 'aria-checked': String(choice[key] === value), text: label(value) });
      chip.addEventListener('click', () => {
        choice[key] = value;
        for (const other of grid.children) other.setAttribute('aria-checked', String(other === chip));
        if (key === 'rounds' && startButton) startButton.textContent = t('autoplay.start', { n: value });
      });
      grid.append(chip);
    }
    set.append(grid);
    return set;
  };
  // Stops are multiples of what one round costs, so they mean the same in every mode.
  const amountLabel = (multiple) => (multiple ? format(multiple * costPerRound) : t('common.off'));

  const result = panels.open({
    title: t('autoplay.title'),
    focus: 'safe',
    body: [
      group(t('autoplay.rounds'), 'rounds', options.rounds, String),
      group(t('autoplay.stopWin'), 'stopWin', options.stopOnWin, amountLabel),
      group(t('autoplay.stopLoss'), 'stopLoss', options.stopOnLoss, amountLabel),
      el('p.note', { text: `${t('autoplay.each', { amount: format(costPerRound) })} ${t('autoplay.note')}` }),
    ],
    actions: [
      { label: t('common.cancel'), value: false },
      { label: t('autoplay.start', { n: choice.rounds }), value: true, primary: true },
    ],
  });
  startButton = document.querySelector('.modal .action-primary');
  return result.then((ok) => (ok === true ? { rounds: choice.rounds, stopWinAbove: choice.stopWin * costPerRound, stopLossBelow: choice.stopLoss * costPerRound } : null));
}
