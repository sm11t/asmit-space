/**
 * Social casino wording.
 *
 * In social mode the game must not show any of the words Stake Engine lists
 * (bet, buy, cash, credit, money, cost, currency, deposit, gamble, pay, paid,
 * profit, purchase, stake, wager, and their forms). This scans the social text
 * of every string, plus everything else that reaches the screen in that mode.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { STRINGS, findBannedWord, rawText, setSocial, t } from '../js/i18n.js';
import { GAME, MODES, SYMBOL_INFO } from '../js/engine.js';
import { CURRENCIES, formatMoney } from '../js/currency.js';

// A string as the player sees it: {placeholders} are filled in (their names are never shown).
const asShown = (text) => text.replace(/\{\w+\}/g, '1');

test('the scanner catches each listed word', () => {
  const samples = [
    'Place your bet', 'Bets', 'betting', 'Bonus buy', 'Buy now', 'cash', 'credit', 'credits', 'money', 'cost of',
    'at the cost of', 'currency', 'deposit', 'gamble', 'gambling', 'paid', 'paid out', 'pay', 'pays', 'pay out',
    'payout', 'pay table', 'paytable', 'payline', 'profit', 'purchase', 'stake', 'total bet', 'wager',
  ];
  for (const sample of samples) assert.ok(findBannedWord(sample), `should refuse "${sample}"`);
});

test('the scanner leaves ordinary words alone', () => {
  for (const sample of ['Play', 'play amount', 'Win table', 'Total play', 'better', 'between', 'coins', 'alphabet', 'mistake']) {
    assert.equal(findBannedWord(sample), null, sample);
  }
});

test('no social string contains a banned word', () => {
  const failures = [];
  for (const key of Object.keys(STRINGS)) {
    const shown = asShown(rawText(key, 'social'));
    const hit = findBannedWord(shown);
    if (hit) failures.push(`${key}: "${hit}" in "${shown}"`);
  }
  assert.deepEqual(failures, []);
});

test('every English string that uses a banned word has a social variant', () => {
  const missing = Object.keys(STRINGS).filter((key) => findBannedWord(asShown(STRINGS[key].en)) && !STRINGS[key].social);
  assert.deepEqual(missing, []);
});

test('social variants keep the same placeholders as the English', () => {
  const holes = (text) => Array.from(text.matchAll(/\{(\w+)\}/g), (m) => m[1]).sort().join(',');
  for (const [key, entry] of Object.entries(STRINGS)) {
    if (entry.social) assert.equal(holes(entry.social), holes(entry.en), key);
  }
});

test('names taken from the rules engine are safe in social mode', () => {
  const names = [GAME.name, ...Object.values(MODES).map((mode) => mode.title), ...Object.values(SYMBOL_INFO).map((info) => info.name)];
  for (const name of names) assert.equal(findBannedWord(name), null, name);
});

test('currency symbols are safe in social mode', () => {
  for (const code of Object.keys(CURRENCIES)) assert.equal(findBannedWord(formatMoney(12_340_000, code)), null, code);
});

test('index.html carries no wording of its own', () => {
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  const text = html
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<(script|style)[\s\S]*?<\/\1>/g, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  assert.equal(text, GAME.name, 'the only text in the page source is the title');
  const attributes = Array.from(html.matchAll(/(?:title|aria-label|alt|placeholder)="([^"]*)"/g), (m) => m[1]);
  for (const value of attributes) assert.equal(findBannedWord(value), null, value);
});

test('t() switches to the social wording and back', () => {
  setSocial(true);
  assert.equal(t('hud.bet'), 'Play amount');
  assert.equal(findBannedWord(t('mode.costLine', { mult: 10, amount: '10.00 GC' })), null);
  assert.equal(findBannedWord(t('rules.general.disclaimer', { name: GAME.name })), null);
  setSocial(false);
  assert.equal(t('hud.bet'), 'Bet');
});

test('a missing key or placeholder does not throw', () => {
  assert.equal(t('no.such.key'), 'no.such.key');
  assert.equal(t('msg.line', { n: 2 }), 'Line 2 · {amount}');
});
