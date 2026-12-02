/**
 * Stake Engine's math checks, ported from utils/rgs_verification.py in
 * StakeEngine/math-sdk (as of its 2026-11-02 commit). math/verify.py runs the
 * same checks a second time in Python, against the published files.
 *
 * A distribution here is a sorted array of [payout, books], payout in hundredths
 * of the base bet.
 */

export const SUBMISSION_LIMITS = Object.freeze({
  minRtp: 0.96,
  maxRtp: 0.967,
  baseCost: 1,
  maxCost: 50_000,
  maxWin: 1_000_000,
  minBaseStd: 0.6,
  // Not in the script. From Stake's approval guidelines: modes within 0.5% of each other.
  maxRtpSpread: 0.005,
});

/** From Stake's approval guidelines, not from the script: hit rate and top-win frequency. */
export const GUIDELINES = Object.freeze({
  minHitRate: 1 / 20,
  minTopWinProbability: 1 / 10_000_000,
});

/** Studio rounds RTP to 4 decimal places, half away from zero, before checking it. */
export const roundRtp = (rtp) => Math.floor(rtp * 1e4 + 0.5) / 1e4;

/** Checks that block a submission. stats: [{ mode, cost, rtp, stdDev, maxWin, distribution }]. */
export function submissionChecks(stats) {
  const L = SUBMISSION_LIMITS;
  const issues = [];
  const rows = [];
  const add = (mode, name, value, limit, pass) => {
    rows.push({ mode, name, value, limit, pass });
    if (!pass) issues.push(`[${mode}] ${name}: ${value} (limit ${limit})`);
  };
  for (const s of stats) {
    const rtp = roundRtp(s.rtp);
    add(s.mode, 'RTP', rtp, `${L.minRtp} to ${L.maxRtp}`, rtp >= L.minRtp && rtp <= L.maxRtp);
    add(s.mode, 'Cost', s.cost, `at most ${L.maxCost}x`, s.cost <= L.maxCost);
    add(s.mode, 'Top win', s.maxWin, `at most ${L.maxWin}x`, s.maxWin <= L.maxWin);
    const payouts = s.distribution.map(([p]) => p);
    add(s.mode, 'Payouts in steps of 0.10x', 'all', 'multiples of 10', payouts.every((p) => Number.isInteger(p) && p % 10 === 0));
  }
  const minCost = Math.min(...stats.map((s) => s.cost));
  add('all', 'Cheapest mode', minCost, `${L.baseCost}x`, minCost === L.baseCost);
  const baseStd = Math.min(...stats.filter((s) => s.cost === L.baseCost).map((s) => s.stdDev));
  add('all', 'Base game standard deviation', +baseStd.toFixed(4), `at least ${L.minBaseStd}`, baseStd >= L.minBaseStd);
  const rtps = stats.map((s) => s.rtp);
  const spread = Math.max(...rtps) - Math.min(...rtps);
  add('all', 'RTP spread between modes', +spread.toFixed(6), `at most ${L.maxRtpSpread}`, spread <= L.maxRtpSpread);
  return { rows, issues };
}

/** Studio's risk checks. Failing one lowers the largest bet a game may take; it does not block. */
export function riskChecks(distribution, cost) {
  let total = 0;
  for (const [, n] of distribution) total += n;
  const x = distribution.map(([p, n]) => [p / 100, n / total]); // payout in x, probability
  const mean = x.reduce((a, [w, p]) => a + w * p, 0);
  const variance = x.reduce((a, [w, p]) => a + (w - mean) ** 2 * p, 0);
  const std = Math.sqrt(variance) / cost;
  const maxWin = Math.max(...x.filter(([, p]) => p > 0).map(([w]) => w));
  const probAtLeast = (win) => x.reduce((a, [w, p]) => a + (w >= win ? p : 0), 0);
  const etl = (from) => x.reduce((a, [w, p]) => a + (w >= from ? w * p : 0), 0);

  // Upper-tail CVaR at 99.9%: mean payout of the rounds at or above the 99.9th percentile payout.
  let cum = 0;
  let tailStart = x[0][0];
  for (const [w, p] of x) {
    cum += p;
    if (cum >= 0.999) { tailStart = w; break; }
  }
  let tailP = 0;
  let tailV = 0;
  for (const [w, p] of x) if (w >= tailStart) { tailP += p; tailV += w * p; }
  const cvarAbs = tailP ? tailV / tailP : 0;

  const etl40 = etl(40 * cost);
  const etl10k = etl(10_000);
  const measures = [
    ['Top win', 'Top win', maxWin, 100_000],
    ['Cost multiplier', 'Cost multiplier', cost, 5_000],
    ['Volatility', 'Standard deviation', std, 60],
    ['Worst 0.1% of rounds', 'Relative to cost', cvarAbs / cost, 700],
    ['Worst 0.1% of rounds', 'Absolute', cvarAbs, 50_000],
    ['Tail liability', 'RTP from 40x cost or more', etl40 / cost, 0.9],
    ['Tail liability', 'RTP from 10,000x or more', etl10k / cost, 0.8],
    ['Tail liability', 'Both combined', (etl40 + etl10k) / cost, 1.5],
    ['Tail liability', 'Combined, in base bets', etl40 + etl10k, 10_000],
    ['Big win frequency', '5,000x or more', probAtLeast(5_000), 0.05],
    ['Big win frequency', '10,000x or more', probAtLeast(10_000), 0.01],
    ['Big win frequency', '25,000x or more', probAtLeast(25_000), 0.005],
    ['Big win frequency', '50,000x or more', probAtLeast(50_000), 0.001],
    ['Big win frequency', '100,000x or more', probAtLeast(100_000), 0.0005],
  ];
  return measures.map(([check, measure, value, limit]) => ({ check, measure, value, limit, pass: value <= limit }));
}

/** Win bands relative to the mode's cost, for the distribution table. */
export const BANDS = Object.freeze([
  ['No win', 0, 0],
  ['Under 1x', 0, 1],
  ['1x to 2x', 1, 2],
  ['2x to 5x', 2, 5],
  ['5x to 10x', 5, 10],
  ['10x to 20x', 10, 20],
  ['20x to 50x', 20, 50],
  ['50x to 100x', 50, 100],
  ['100x to 200x', 100, 200],
  ['200x to 500x', 200, 500],
  ['500x to 1,000x', 500, 1000],
  ['1,000x to 2,500x', 1000, 2500],
  ['2,500x and up', 2500, Infinity],
]);

export function bucketize(distribution, cost) {
  let total = 0;
  for (const [, n] of distribution) total += n;
  return BANDS.map(([label, lo, hi]) => {
    let books = 0;
    let paid = 0;
    for (const [p, n] of distribution) {
      const w = p / 100 / cost;
      const inBand = lo === 0 && hi === 0 ? p === 0 : w >= lo && w < hi && p > 0;
      if (inBand) { books += n; paid += w * n; }
    }
    return { label, lo, hi: Number.isFinite(hi) ? hi : null, books, probability: books / total, rtpShare: paid / total };
  });
}
