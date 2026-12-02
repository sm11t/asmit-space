import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CURRENCIES, currencyInfo, formatAmount, formatMoney, formatMultiple } from '../js/currency.js';

const M = 1_000_000;

test('every currency in the Stake Engine table: symbol, decimals, placement', () => {
  // [code, 1234.5 formatted]
  const expected = [
    ['USD', '$1,234.50'],
    ['CAD', 'CA$1,234.50'],
    ['JPY', '¥1,234.50'], // not a whole yen: shown truthfully (see the zero-decimal test below)
    ['EUR', '€1,234.50'],
    ['RUB', '₽1,234.50'],
    ['CNY', 'CN¥1,234.50'],
    ['PHP', '₱1,234.50'],
    ['INR', '₹1,234.50'],
    ['IDR', 'Rp1,234.50'],
    ['KRW', '₩1,234.50'],
    ['BRL', 'R$1,234.50'],
    ['MXN', 'MX$1,234.50'],
    ['DKK', '1,234.50 KR'],
    ['PLN', '1,234.50 zł'],
    ['VND', '1,234.50 ₫'],
    ['TRY', '₺1,234.50'],
    ['CLP', '1,234.50 CLP'],
    ['ARS', '1,234.50 ARS'],
    ['PEN', 'S/1,234.50'],
    ['NGN', '₦1,234.50'],
    ['TWD', 'NT$1,234.50'],
    ['NOK', 'kr1,234.50'],
    ['KWD', 'KD1,234.50'],
    ['JOD', 'JD1,234.50'],
    ['CRC', '₡1,234.50'],
    ['SGD', 'SG$1,234.50'],
    ['MYR', 'RM1,234.50'],
    ['BHD', 'BD1,234.50'],
    ['XGC', '1,234.50 GC'],
    ['XSC', '1,234.50 SC'],
  ];
  assert.equal(expected.length, Object.keys(CURRENCIES).length, 'the test covers the whole table');
  for (const [code, text] of expected) assert.equal(formatMoney(1234.5 * M, code), text, code);
});

test('decimals per currency for whole amounts', () => {
  const two = ['USD', 'CAD', 'EUR', 'RUB', 'CNY', 'PHP', 'INR', 'BRL', 'MXN', 'DKK', 'PLN', 'TRY', 'ARS', 'PEN', 'NGN', 'TWD', 'NOK', 'KWD', 'JOD', 'CRC', 'SGD', 'MYR', 'BHD', 'XGC', 'XSC'];
  const zero = ['JPY', 'IDR', 'KRW', 'VND', 'CLP'];
  assert.equal(two.length + zero.length, Object.keys(CURRENCIES).length);
  for (const code of two) assert.equal(currencyInfo(code).decimals, 2, code);
  for (const code of zero) assert.equal(currencyInfo(code).decimals, 0, code);
  assert.equal(formatMoney(10 * M, 'USD'), '$10.00');
  assert.equal(formatMoney(10 * M, 'JPY'), '¥10');
  assert.equal(formatMoney(1500 * M, 'IDR'), 'Rp1,500');
  assert.equal(formatMoney(1500 * M, 'KRW'), '₩1,500');
  assert.equal(formatMoney(1500 * M, 'VND'), '1,500 ₫');
  assert.equal(formatMoney(1500 * M, 'CLP'), '1,500 CLP');
});

test('symbol after the amount, with a space', () => {
  assert.equal(formatMoney(10 * M, 'XGC'), '10.00 GC');
  assert.equal(formatMoney(10 * M, 'XSC'), '10.00 SC');
  assert.equal(formatMoney(10 * M, 'DKK'), '10.00 KR');
  assert.equal(formatMoney(10 * M, 'PLN'), '10.00 zł');
  assert.equal(formatMoney(10 * M, 'ARS'), '10.00 ARS');
});

test('social currencies never show a dollar sign', () => {
  for (const code of ['XGC', 'XSC']) {
    for (const amount of [0, 0.1 * M, 1 * M, 123456.78 * M]) assert.ok(!formatMoney(amount, code).includes('$'), code);
  }
});

test('an unknown currency shows its code after the amount', () => {
  assert.equal(formatMoney(10 * M, 'ABC'), '10.00 ABC');
  assert.equal(formatMoney(1234567.89 * M, 'zzz'), '1,234,567.89 ZZZ');
  assert.equal(currencyInfo('ABC').known, false);
  assert.equal(formatMoney(10 * M, ''), '10.00');
});

test('amounts come from six-decimal integers without float error', () => {
  assert.equal(formatMoney(100_000, 'USD'), '$0.10');
  assert.equal(formatMoney(300_000, 'USD'), '$0.30'); // 0.1 + 0.2 territory
  assert.equal(formatMoney(1_200_000, 'USD'), '$1.20');
  assert.equal(formatMoney(0, 'USD'), '$0.00');
  assert.equal(formatMoney(999_999_990_000, 'USD'), '$999,999.99');
  assert.equal(formatMoney(5_030_000_000, 'EUR'), '€5,030.00');
  assert.equal(formatMoney(1_000_000_000_000_000, 'IDR'), 'Rp1,000,000,000');
});

test('finer than the display precision is cut off, never rounded up', () => {
  assert.equal(formatMoney(1_999_999, 'USD'), '$1.99');
  assert.equal(formatMoney(9_999, 'USD'), '$0.00');
  assert.equal(formatAmount(1_005_000, 2), '1.00');
});

test('a zero-decimal currency still shows a fraction that is really there', () => {
  // A 0.20 win in yen is not "¥0". Whole amounts keep the table's zero decimals.
  assert.equal(formatMoney(200_000, 'JPY'), '¥0.20');
  assert.equal(formatMoney(1_000_000, 'JPY'), '¥1');
  assert.equal(formatMoney(1_200_000, 'JPY'), '¥1.20');
  assert.equal(formatMoney(120_000_000, 'JPY'), '¥120');
});

test('negative amounts', () => {
  assert.equal(formatMoney(-1_500_000, 'USD'), '-$1.50');
  assert.equal(formatMoney(-1_500_000, 'XGC'), '-1.50 GC');
  assert.equal(formatMoney(-1, 'USD'), '$0.00');
});

test('multiples of the bet', () => {
  assert.equal(formatMultiple(5000), '5,000');
  assert.equal(formatMultiple(0.4), '0.4');
  assert.equal(formatMultiple(50.3), '50.3');
  assert.equal(formatMultiple(10), '10');
  assert.equal(formatMultiple(1.25), '1.25');
});
