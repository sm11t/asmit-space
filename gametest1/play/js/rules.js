/**
 * The menu: rules, paytable, button guide and settings.
 *
 * Every number shown here is read from the rules engine when the panel opens:
 * the reels, lines, paytable, dial, and each mode's cost, RTP and top win.
 * Nothing is copied into this file, so new reel strips need no change here.
 */
import {
  DIAL, GAME, LINES, MODES, MODE_NAMES, PAYTABLE, REELS, ROWS, SYMBOLS, SYMBOL_INFO, WILD, summarize,
} from './engine.js';
import { BOOK_UNIT } from './rgs.js';
import { el, svg } from './dom.js';
import { formatMultiple } from './currency.js';
import { listNumbers, t } from './i18n.js';

// summarize() walks every outcome of a mode (about 40 ms), so it runs once, on first use.
const statsCache = new Map();
function modeStats(name) {
  if (!statsCache.has(name)) statsCache.set(name, summarize(name));
  return statsCache.get(name);
}

const art = (assets, id, extra = '') => el(`i${extra}`, { style: { backgroundImage: assets.cssUrl(id) }, 'aria-hidden': 'true' });
const wildName = () => SYMBOL_INFO[WILD].name;
const reelNumbers = (mode) => listNumbers(mode.wildReels.map((r) => r + 1));

function lineDiagram(line, index) {
  const size = 14;
  const gap = 3;
  const reels = line.length;
  const width = reels * size + (reels - 1) * gap + 2;
  const height = ROWS * size + (ROWS - 1) * gap + 2;
  const pic = svg('svg', { viewBox: `0 0 ${width} ${height}`, role: 'img' });
  const centres = [];
  for (let reel = 0; reel < reels; reel++) {
    for (let row = 0; row < ROWS; row++) {
      const x = 1 + reel * (size + gap);
      const y = 1 + row * (size + gap);
      const on = line[reel] === row;
      if (on) centres.push(`${x + size / 2},${y + size / 2}`);
      pic.append(svg('rect', { x, y, width: size, height: size, rx: 3, class: on ? 'cell-on' : 'cell-off' }));
    }
  }
  pic.append(svg('polyline', { points: centres.join(' '), class: 'path' }));
  const label = t('rules.lines.label', { n: index + 1 });
  pic.setAttribute('aria-label', label);
  return el('figure.line-card', null, pic, el('figcaption', { text: label }));
}

function rulesTab(ctx) {
  const reels = REELS.length;
  const wild = wildName();
  const box = el('div.rules');
  box.append(
    el('h3', { text: t('rules.how.title') }),
    el('ul', null,
      el('li', { text: t('rules.how.shape', { name: GAME.name, reels, rows: ROWS, lines: LINES.length }) }),
      el('li', { text: t('rules.how.spin') }),
      el('li', { text: t('rules.how.match', { reels }) }),
      el('li', { text: t('rules.how.wild', { wild }) }),
      el('li', { text: t('rules.how.dial') }),
      el('li', { text: t('rules.how.base') }),
    ),
    el('h3', { text: t('rules.lines.title', { lines: LINES.length }) }),
    el('p', { text: t('rules.lines.note') }),
    el('div.line-grid', null, LINES.map(lineDiagram)),
  );

  // The dial: its stops in order, then how often each value appears.
  const counts = new Map();
  for (const value of DIAL) counts.set(value, (counts.get(value) || 0) + 1);
  const tally = el('dl.kv');
  for (const [value, count] of Array.from(counts).sort((a, b) => a[0] - b[0])) {
    tally.append(el('dt', { text: `×${formatMultiple(value)}` }), el('dd', { text: t('rules.dial.count', { count, n: DIAL.length }) }));
  }
  box.append(
    el('h3', { text: t('rules.dial.title') }),
    el('p', { text: t('rules.dial.note', { n: DIAL.length }) }),
    el('div.dial-strip', null, DIAL.map((value) => el('span', { text: `×${formatMultiple(value)}` }))),
    tally,
  );

  // Modes. The statistics are worked out after the panel has painted.
  box.append(el('h3', { text: t('rules.modes.title') }));
  const pending = [];
  const names = ctx.modesAllowed ? MODE_NAMES : MODE_NAMES.filter((name) => MODES[name].cost === 1 || name === ctx.mode);
  for (const name of names) {
    const mode = MODES[name];
    const rtp = el('dd', { text: t('rules.modes.working') });
    const top = el('dd', { text: t('rules.modes.working') });
    const description = mode.wildReels.length
      ? t('rules.modes.wild', { reels: reelNumbers(mode), wild })
      : t('rules.modes.plain');
    box.append(
      el('div.mode-card', null,
        el('h4', { text: mode.title }),
        el('p', { text: description }),
        el('dl.kv', null,
          el('dt', { text: t('rules.modes.cost') }),
          el('dd', { text: t('rules.modes.costValue', { mult: formatMultiple(mode.cost), amount: ctx.money(mode.cost * ctx.bet) }) }),
          el('dt', { text: t('rules.modes.rtp') }), rtp,
          el('dt', { text: t('rules.modes.top') }), top,
        ),
      ),
    );
    pending.push(() => {
      const stats = modeStats(name);
      rtp.textContent = `${(stats.rtp * 100).toFixed(2)}%`;
      top.textContent = t('rules.modes.topValue', { mult: formatMultiple(stats.maxWin), amount: ctx.money(Math.round(stats.maxWin * ctx.bet)) });
    });
  }
  const work = () => {
    const next = pending.shift();
    if (!next) return;
    next();
    setTimeout(work, 0);
  };
  setTimeout(work, 30);

  box.append(
    el('h3', { text: t('rules.general.title') }),
    el('p.disclaimer', { text: t('rules.general.disclaimer', { name: GAME.name }) }),
    el('p.version', { text: t('rules.general.version', { name: GAME.name, version: GAME.mathVersion }) }),
  );
  return box;
}

function winsTab(ctx) {
  const reels = REELS.length;
  const table = el('table.pay-table');
  const order = SYMBOLS.slice().sort((a, b) => PAYTABLE[b] - PAYTABLE[a]);
  for (const id of order) {
    const multiple = PAYTABLE[id] / BOOK_UNIT;
    const name = el('td.pay-name', { text: SYMBOL_INFO[id]?.name || id });
    if (id === WILD) name.append(el('span.pay-tag', { text: t('rules.pays.wild') }));
    table.append(
      el('tr', null,
        el('td.pay-art', null, art(ctx.assets, `symbol.${id}`)),
        name,
        el('td.pay-amount', null,
          ctx.money(Math.round((PAYTABLE[id] * ctx.bet) / BOOK_UNIT)),
          el('span.pay-times', { text: t('rules.pays.times', { mult: formatMultiple(multiple) }) }),
        ),
      ),
    );
  }
  return el('div.rules', null,
    el('h3', { text: t('rules.pays.title') }),
    el('p', { text: t('rules.pays.note', { reels, bet: ctx.money(ctx.bet) }) }),
    table,
    el('p.note', { text: `${t('rules.how.wild', { wild: wildName() })} ${t('rules.how.dial')}` }),
  );
}

function buttonsTab(ctx) {
  const { assets, flags } = ctx;
  const item = (icons, text) => el('li', null, el('span.guide-icons', null, icons), el('span', { text }));
  const word = (key) => el('i.word', { text: t(key) });
  const list = el('ul.guide');
  if (ctx.replay) list.append(item(art(assets, 'hud.spin.play'), t('rules.buttons.replayPlay')));
  else list.append(item(art(assets, 'hud.spin.idle'), t('rules.buttons.spin')));
  if (!flags.disabledSlamstop) list.append(item(art(assets, 'hud.spin.stop'), t('rules.buttons.slam')));
  if (!flags.disabledSpacebar) list.append(item(word('key.space'), t(ctx.replay ? 'rules.buttons.replaySpace' : 'rules.buttons.space')));
  if (!ctx.replay) {
    list.append(item([art(assets, 'hud.betMinus.idle'), art(assets, 'hud.betPlus.idle')], t('rules.buttons.bet')));
    if (ctx.modesAllowed) {
      for (const name of MODE_NAMES) {
        if (MODES[name].cost === 1) continue;
        list.append(item(art(assets, 'mode.switch.on', '.wide'), t('rules.buttons.mode', { title: MODES[name].title })));
      }
    }
    if (!flags.disabledAutoplay) list.append(item(art(assets, 'hud.autoplay.idle'), t('rules.buttons.autoplay')));
  }
  if (!flags.disabledTurbo) list.append(item(art(assets, 'hud.turbo.on'), t('rules.buttons.turbo')));
  list.append(
    item([art(assets, 'hud.sound.on'), art(assets, 'hud.sound.off')], t('rules.buttons.sound')),
    item(art(assets, 'hud.menu.idle'), t('rules.buttons.menu')),
  );
  if (!ctx.replay) list.append(item(word('hud.balance'), t('rules.buttons.balance')));
  list.append(item(word('hud.win'), t('rules.buttons.win')));
  return el('div.rules', null, el('h3', { text: t('rules.buttons.title') }), list);
}

function settingsTab(ctx) {
  const box = el('div.rules');
  const row = (label, sub, button) => el('div.toggle-row', null, el('span.label', null, label, sub ? el('span.sub', { text: sub }) : null), button);
  const toggle = (get, set) => {
    const button = el('button', { type: 'button' });
    const paint = () => {
      button.setAttribute('aria-pressed', String(get()));
      button.textContent = t(get() ? 'common.on' : 'common.off');
    };
    button.addEventListener('click', () => {
      set(!get());
      paint();
    });
    paint();
    return button;
  };
  box.append(row(t('settings.sound'), null, toggle(ctx.getSound, ctx.setSound)));
  if (!ctx.flags.disabledTurbo) box.append(row(t('settings.turbo'), null, toggle(ctx.getTurbo, ctx.setTurbo)));
  if (ctx.fullscreen) box.append(row(t('settings.fullscreen'), null, toggle(ctx.fullscreen.get, ctx.fullscreen.set)));
  if (ctx.demoReset) {
    const button = el('button', { type: 'button', text: t('demo.reset'), disabled: !ctx.demoReset.available() });
    button.addEventListener('click', () => {
      ctx.demoReset.run();
      button.disabled = true;
    });
    box.append(row(t('settings.demoReset'), t('settings.demoResetNote'), button));
  }
  box.append(el('p.version', { text: t('rules.general.version', { name: GAME.name, version: GAME.mathVersion }) }));
  return box;
}

/**
 * Open the menu.
 * ctx: { assets, bet, mode, money(amount), flags, modesAllowed, replay,
 *        getSound, setSound, getTurbo, setTurbo, fullscreen?, demoReset? }
 */
export function openMenu(panels, ctx, tab = 'rules') {
  return panels.open({
    title: GAME.name,
    wide: true,
    tab,
    tabs: [
      { id: 'rules', label: t('menu.tab.rules'), render: () => rulesTab(ctx) },
      { id: 'wins', label: t('menu.tab.wins'), render: () => winsTab(ctx) },
      { id: 'buttons', label: t('menu.tab.buttons'), render: () => buttonsTab(ctx) },
      { id: 'settings', label: t('menu.tab.settings'), render: () => settingsTab(ctx) },
    ],
  });
}
