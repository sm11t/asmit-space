/**
 * Money formatting. Pure functions, no DOM.
 *
 * Amounts arrive from the RGS as integers with six decimal places
 * (1_000_000 = 1.00). They are formatted with integer arithmetic only.
 */

export const MICRO_DIGITS = 6;

/** symbol, decimals shown, and whether the symbol goes after the amount. */
export const CURRENCIES = Object.freeze({
  USD: { symbol: '$', decimals: 2 },
  CAD: { symbol: 'CA$', decimals: 2 },
  JPY: { symbol: '¥', decimals: 0 },
  EUR: { symbol: '€', decimals: 2 },
  RUB: { symbol: '₽', decimals: 2 },
  CNY: { symbol: 'CN¥', decimals: 2 },
  PHP: { symbol: '₱', decimals: 2 },
  INR: { symbol: '₹', decimals: 2 },
  IDR: { symbol: 'Rp', decimals: 0 },
  KRW: { symbol: '₩', decimals: 0 },
  BRL: { symbol: 'R$', decimals: 2 },
  MXN: { symbol: 'MX$', decimals: 2 },
  DKK: { symbol: 'KR', decimals: 2, after: true },
  PLN: { symbol: 'zł', decimals: 2, after: true },
  VND: { symbol: '₫', decimals: 0, after: true },
  TRY: { symbol: '₺', decimals: 2 },
  CLP: { symbol: 'CLP', decimals: 0, after: true },
  ARS: { symbol: 'ARS', decimals: 2, after: true },
  PEN: { symbol: 'S/', decimals: 2 },
  NGN: { symbol: '₦', decimals: 2 },
  TWD: { symbol: 'NT$', decimals: 2 },
  NOK: { symbol: 'kr', decimals: 2 },
  KWD: { symbol: 'KD', decimals: 2 },
  JOD: { symbol: 'JD', decimals: 2 },
  CRC: { symbol: '₡', decimals: 2 },
  SGD: { symbol: 'SG$', decimals: 2 },
  MYR: { symbol: 'RM', decimals: 2 },
  BHD: { symbol: 'BD', decimals: 2 },
  XGC: { symbol: 'GC', decimals: 2, after: true },
  XSC: { symbol: 'SC', decimals: 2, after: true },
});

/** Display rules for a currency code. An unknown code is shown after the amount. */
export function currencyInfo(code) {
  const key = String(code || '').toUpperCase();
  const known = CURRENCIES[key];
  if (known) return { code: key, symbol: known.symbol, decimals: known.decimals, after: Boolean(known.after), known: true };
  return { code: key, symbol: key, decimals: 2, after: true, known: false };
}

function group(digits) {
  return digits.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

/**
 * A six-decimal integer as a plain number string: formatAmount(1234500000, 2) -> "1,234.50".
 *
 * `decimals` is the currency's normal precision. An amount that is not a whole
 * number of display units (a 0.20 win in a zero-decimal currency) is shown with
 * two decimals rather than rounded to something untrue. Anything finer than
 * that is cut off, never rounded up.
 */
export function formatAmount(micro, decimals = 2) {
  let value = Math.trunc(Number(micro) || 0);
  const negative = value < 0;
  if (negative) value = -value;
  let places = Math.min(MICRO_DIGITS, Math.max(0, decimals));
  if (places < 2 && value % 10 ** (MICRO_DIGITS - places) !== 0) places = 2;
  const unit = 10 ** (MICRO_DIGITS - places);
  const units = Math.floor(value / unit);
  const scale = 10 ** places;
  const whole = Math.floor(units / scale);
  const fraction = places ? '.' + String(units % scale).padStart(places, '0') : '';
  return (negative && units > 0 ? '-' : '') + group(String(whole)) + fraction;
}

/** formatMoney(10_000_000, 'USD') -> "$10.00"; ('XGC') -> "10.00 GC"; ('ABC') -> "10.00 ABC". */
export function formatMoney(micro, code) {
  const info = currencyInfo(code);
  const amount = formatAmount(micro, info.decimals);
  if (!info.symbol) return amount;
  if (!info.after) return amount.startsWith('-') ? `-${info.symbol}${amount.slice(1)}` : `${info.symbol}${amount}`;
  return `${amount} ${info.symbol}`;
}

/** A multiple of the bet: formatMultiple(5000) -> "5,000", formatMultiple(0.4) -> "0.4". */
export function formatMultiple(x) {
  const fixed = (Math.round(Number(x) * 100) / 100).toFixed(2).replace(/\.?0+$/, '');
  const [whole, fraction] = fixed.split('.');
  return group(whole) + (fraction ? '.' + fraction : '');
}
