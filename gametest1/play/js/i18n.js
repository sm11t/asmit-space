/**
 * Every piece of text the game shows, in one table.
 *
 * Each entry has an `en` string. An entry whose English uses a word that social
 * casinos may not show (bet, pay, buy, cost, money, ...) also has a `social`
 * string, used when the game runs in social mode. test/social.test.mjs scans
 * the social text of every entry for those words.
 *
 * {name} placeholders are filled by t(key, { name: value }).
 * The game is English only; any other `lang` falls back to English.
 */

export const STRINGS = Object.freeze({
  /* ---- loading and general ---- */
  'app.loading': { en: 'Loading…' },
  'common.ok': { en: 'OK' },
  'common.cancel': { en: 'Cancel' },
  'common.close': { en: 'Close' },
  'common.reload': { en: 'Reload' },
  'common.retry': { en: 'Try again' },
  'common.off': { en: 'Off' },
  'common.on': { en: 'On' },
  'key.space': { en: 'Space' },

  /* ---- HUD ---- */
  'hud.balance': { en: 'Balance' },
  'hud.bet': { en: 'Bet', social: 'Play amount' },
  'hud.win': { en: 'Win' },
  'hud.multiplier': { en: 'Multiplier' },
  'hud.spin': { en: 'Spin' },
  'hud.stop': { en: 'Stop' },
  'hud.menu': { en: 'Menu and rules' },
  'hud.soundOn': { en: 'Sound is on. Turn sound off' },
  'hud.soundOff': { en: 'Sound is off. Turn sound on' },
  'hud.turboOn': { en: 'Turbo is on. Turn turbo off' },
  'hud.turboOff': { en: 'Turbo is off. Turn turbo on' },
  'hud.autoplay': { en: 'Autoplay' },
  'hud.autoplayStop': { en: 'Stop autoplay. {n} rounds left' },
  'hud.betMinus': { en: 'Lower the bet', social: 'Lower the play amount' },
  'hud.betPlus': { en: 'Raise the bet', social: 'Raise the play amount' },
  'hud.betPick': { en: 'Choose a bet', social: 'Choose a play amount' },

  /* ---- message bar on the vault door ---- */
  'msg.idle': { en: 'Good luck' },
  'msg.line': { en: 'Line {n} · {amount}' },
  'msg.equation': { en: '{line} × {mult} = {total}' },
  'msg.win': { en: 'Win {amount}' },
  'msg.unlock': { en: '{title} unlocks reel {reels}' },
  'msg.resume': { en: 'Finishing your last round' },

  /* ---- mode switch ---- */
  'mode.costLine': { en: '{mult}× bet · {amount} a round', social: '{mult}× play amount · {amount} a round' },
  'mode.switchOn': { en: '{title} mode is on. Turn it off' },
  'mode.switchOff': { en: '{title} mode is off. Turn it on' },
  'mode.hint': { en: 'Reel {reels} turns wild' },
  'mode.confirm.title': { en: '{title} mode' },
  'mode.confirm.cost': {
    en: 'Each round costs {amount}. That is {mult}× your bet of {bet}.',
    social: 'Each round is played for {amount}. That is {mult}× your play amount of {bet}.',
  },
  'mode.confirm.what': { en: 'After the tumblers stop, a key turns in reel {reels} and every symbol on it becomes a {wild}.' },
  'mode.confirm.ok': { en: 'Play for {amount}' },

  /* ---- win banners ---- */
  'banner.big': { en: 'Big Win' },
  'banner.mega': { en: 'Mega Win' },
  'banner.top': { en: 'Vault Cracked' },

  /* ---- bet picker ---- */
  'bet.title': { en: 'Choose your bet', social: 'Choose your play amount' },

  /* ---- autoplay ---- */
  'autoplay.title': { en: 'Autoplay' },
  'autoplay.rounds': { en: 'Number of rounds' },
  'autoplay.stopWin': { en: 'Stop on any win above' },
  'autoplay.stopLoss': { en: 'Stop if the balance falls by' },
  'autoplay.each': { en: 'Each round costs {amount}.', social: 'Each round is played for {amount}.' },
  'autoplay.note': {
    en: 'Autoplay also stops when the balance is too low or an error occurs. Press the autoplay button to stop it yourself.',
  },
  'autoplay.start': { en: 'Start {n} rounds' },

  /* ---- menu / rules panel ---- */
  'menu.tab.rules': { en: 'Rules' },
  'menu.tab.wins': { en: 'Paytable', social: 'Win table' },
  'menu.tab.buttons': { en: 'Buttons' },
  'menu.tab.settings': { en: 'Settings' },

  'rules.how.title': { en: 'How to play' },
  'rules.how.shape': { en: '{name} has {reels} reels (the tumblers) with {rows} symbols showing on each, {lines} lines and a multiplier dial.' },
  'rules.how.spin': {
    en: 'Choose your bet and press Spin. The tumblers stop from left to right, then the dial stops.',
    social: 'Choose your play amount and press Spin. The tumblers stop from left to right, then the dial stops.',
  },
  'rules.how.match': {
    en: '{reels} matching symbols on a line pay the amount shown in the paytable. Every line is active in every round.',
    social: '{reels} matching symbols on a line win the amount shown in the win table. Every line is active in every round.',
  },
  'rules.how.wild': { en: 'The {wild} is wild. It stands in for any other symbol.' },
  'rules.how.dial': { en: 'All line wins in a round are added together. The total is then multiplied by the number the dial stops on.' },
  'rules.how.base': {
    en: 'Wins are multiples of the base bet in every mode.',
    social: 'Wins are multiples of the play amount in every mode.',
  },

  'rules.lines.title': { en: 'The {lines} lines' },
  'rules.lines.note': { en: 'A line takes one position from each reel, left to right.' },
  'rules.lines.label': { en: 'Line {n}' },

  'rules.pays.title': { en: 'Paytable', social: 'Win table' },
  'rules.pays.note': {
    en: 'What {reels} on a line pay at the current bet of {bet}, before the dial multiplier.',
    social: 'What {reels} on a line win at the current play amount of {bet}, before the dial multiplier.',
  },
  'rules.pays.wild': { en: 'Wild' },
  'rules.pays.times': { en: '{mult}×' },

  'rules.dial.title': { en: 'The multiplier dial' },
  'rules.dial.note': { en: 'The dial has {n} stops and each one is equally likely. In order around the dial:' },
  'rules.dial.count': { en: '{count} of {n} stops' },

  'rules.modes.title': { en: 'Game modes' },
  'rules.modes.plain': { en: 'The standard game.' },
  'rules.modes.wild': { en: 'After the tumblers stop, a key turns in reel {reels} and every symbol on it becomes a {wild}.' },
  'rules.modes.cost': { en: 'Cost of a round', social: 'A round can be played for' },
  'rules.modes.costValue': { en: '{mult}× the bet ({amount})', social: '{mult}× the play amount ({amount})' },
  'rules.modes.rtp': { en: 'Return to player (RTP)' },
  'rules.modes.top': { en: 'Top win' },
  'rules.modes.topValue': { en: '{mult}× the bet ({amount})', social: '{mult}× the play amount ({amount})' },
  'rules.modes.working': { en: 'Working it out…' },

  'rules.buttons.title': { en: 'What the buttons do' },
  'rules.buttons.spin': { en: 'Spin. Starts a round.' },
  'rules.buttons.replayPlay': { en: 'Play. Plays the round. Afterwards it plays the round again.' },
  'rules.buttons.replaySpace': { en: 'The spacebar does the same as the Play button.' },
  'rules.buttons.slam': { en: 'Stop. Shown while a round plays. Press it to show the result at once.' },
  'rules.buttons.space': { en: 'The spacebar does the same as the Spin button.' },
  'rules.buttons.bet': {
    en: 'Bet. Minus and plus step through the bet levels. Press the amount to choose any level.',
    social: 'Play amount. Minus and plus step through the levels. Press the amount to choose any level.',
  },
  'rules.buttons.mode': { en: '{title} switch. Turns {title} mode on or off. You confirm before the first round.' },
  'rules.buttons.autoplay': { en: 'Autoplay. Opens the autoplay settings. Rounds start only after you confirm. Press it again to stop.' },
  'rules.buttons.turbo': { en: 'Turbo. Plays each round faster.' },
  'rules.buttons.sound': { en: 'Sound. Turns all sound on or off.' },
  'rules.buttons.menu': { en: 'Menu. Opens these rules and the settings.' },
  'rules.buttons.balance': { en: 'Balance. What you have to play with.' },
  'rules.buttons.win': { en: 'Win. What the last round won.' },

  'rules.general.title': { en: 'General' },
  'rules.general.disclaimer': {
    en: 'Malfunction voids all wins and plays. A consistent internet connection is required. In the event of a disconnection, reload the game to finish any uncompleted rounds. The expected return is calculated over many plays. The game display is not representative of any physical device and is for illustrative purposes only. Winnings are settled according to the amount received from the Remote Game Server and not from events within the web browser. TM and © 2026 {name}.',
  },
  'rules.general.version': { en: '{name} · math version {version}' },

  'settings.sound': { en: 'Sound' },
  'settings.turbo': { en: 'Turbo' },
  'settings.fullscreen': { en: 'Full screen' },
  'settings.demoReset': { en: 'Reset demo balance' },
  'settings.demoResetNote': { en: 'Puts the demo balance back to where it started.' },

  /* ---- demo tag ---- */
  'demo.tag': { en: 'Demo play — not real money', social: 'Demo play — no real coins' },
  'demo.reset': { en: 'Reset balance' },

  /* ---- replay ---- */
  'replay.badge': { en: 'Replay' },
  'replay.loading': { en: 'Loading the round…' },
  'replay.info': { en: '{mode} · bet {amount}', social: '{mode} · play amount {amount}' },
  'replay.infoCost': { en: '{mode} · bet {amount} · {cost} a round', social: '{mode} · play amount {amount} · {cost} a round' },
  'replay.infoNoAmount': { en: '{mode}' },
  'replay.play': { en: 'Play' },
  'replay.again': { en: 'Play again' },
  'replay.win': { en: 'Win {amount}' },
  'replay.noWin': { en: 'No win' },
  'replay.error.title': { en: 'Replay not available' },
  'replay.error.body': { en: 'This round could not be loaded. Check the link, then try again.' },

  /* ---- errors ---- */
  'error.code': { en: 'Code {code}' },
  'error.ERR_IPB.title': { en: 'Balance too low', social: 'Not enough coins' },
  'error.ERR_IPB.body': {
    en: 'Your balance does not cover this round. Lower the bet or add funds, then try again.',
    social: 'Your coins do not cover this round. Lower the play amount or get coins, then try again.',
  },
  'error.session.title': { en: 'Session expired' },
  'error.session.body': { en: 'Your session has ended. Reload the game to carry on. A round that was not finished will be completed when the game loads.' },
  'error.ERR_GLE.title': { en: 'Limit reached' },
  'error.ERR_GLE.body': {
    en: 'A gambling limit set on your account has been reached, so the round was not played.',
    social: 'A play limit set on your account has been reached, so the round was not played.',
  },
  'error.ERR_LOC.title': { en: 'Not available here' },
  'error.ERR_LOC.body': { en: 'This game cannot be played from your location.' },
  'error.ERR_MAINTENANCE.title': { en: 'Under maintenance' },
  'error.ERR_MAINTENANCE.body': { en: 'The game is being worked on. Please come back a little later.' },
  'error.ERR_NETWORK.title': { en: 'Connection problem' },
  'error.ERR_NETWORK.body': { en: 'The game server did not answer. Check your connection, then try again. If a round was in progress, reload the game to finish it.' },
  'error.generic.title': { en: 'Something went wrong' },
  'error.generic.body': { en: 'The round could not be completed. Try again. If it keeps happening, reload the game.' },
  'error.boot.title': { en: 'The game could not start' },
  'error.boot.body': { en: 'The game could not be loaded. Reload to try again.' },
});

/**
 * Words a social casino build must never show, as Stake Engine lists them.
 * The scan is deliberately strict: "pay" is refused anywhere in a word, so
 * paytable, payout and payline fail too, and "cost" is refused on its own.
 */
export const SOCIAL_BANNED = Object.freeze([
  /\bbet(s|ting)?\b/i,
  /\bbuy(s|ing)?\b/i,
  /\bbought\b/i,
  /\bcash\b/i,
  /\bcredits?\b/i,
  /\bmoney\b/i,
  /\bcosts?\b/i,
  /\bcurrenc(y|ies)\b/i,
  /\bdeposit(s|ed|ing)?\b/i,
  /\bgambl(e|es|ed|ing|er)\b/i,
  /pay/i,
  /\bpaid\b/i,
  /\bprofits?\b/i,
  /\bpurchas(e|es|ed|ing)\b/i,
  /\bstakes?\b/i,
  /\bwager(s|ed|ing)?\b/i,
]);

/** The first banned word found in `text`, or null. */
export function findBannedWord(text) {
  for (const pattern of SOCIAL_BANNED) {
    const hit = pattern.exec(String(text));
    if (hit) return hit[0];
  }
  return null;
}

let social = false;

export function setSocial(on) {
  social = Boolean(on);
}

export function isSocial() {
  return social;
}

/** The raw string for a key in one variant ('en' or 'social'), before placeholders are filled. */
export function rawText(key, variant = 'en') {
  const entry = STRINGS[key];
  if (!entry) return key;
  return (variant === 'social' && entry.social) || entry.en;
}

function fill(template, vars) {
  if (!vars) return template;
  return template.replace(/\{(\w+)\}/g, (whole, name) => (name in vars ? String(vars[name]) : whole));
}

/** The text for a key in the current mode, with placeholders filled. */
export function t(key, vars) {
  return fill(rawText(key, social ? 'social' : 'en'), vars);
}

/**
 * Fill text into a DOM tree:
 *   data-t="key"        sets textContent
 *   data-t-label="key"  sets aria-label and title
 * Call again after setSocial() to re-word everything.
 */
export function applyTexts(root = document) {
  for (const node of root.querySelectorAll('[data-t]')) node.textContent = t(node.dataset.t);
  for (const node of root.querySelectorAll('[data-t-label]')) setLabel(node, t(node.dataset.tLabel));
}

export function setLabel(node, text) {
  node.setAttribute('aria-label', text);
  node.title = text;
}

/** "1", "1 and 3", "1, 2 and 3": reel numbers for a sentence. */
export function listNumbers(numbers) {
  const items = numbers.map(String);
  if (items.length <= 1) return items.join('');
  return `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`;
}
