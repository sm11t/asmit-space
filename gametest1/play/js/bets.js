/**
 * The bet ladder, from the RGS config. Pure functions, no DOM.
 * Amounts are API money: integers with six decimal places.
 */

/**
 * The levels the selector offers: every level in config.betLevels, in ascending
 * order. The RGS's list is the authority, so nothing in it is filtered out. If
 * the RGS sent no list, a ladder is built from minBet, maxBet and stepBet instead.
 */
export function betLevels(config = {}) {
  const min = Number(config.minBet) > 0 ? Number(config.minBet) : 0;
  const max = Number(config.maxBet) > 0 ? Number(config.maxBet) : Infinity;
  const step = Number(config.stepBet) > 0 ? Number(config.stepBet) : 0;
  const allowed = (value) => Number.isFinite(value) && value > 0 && value >= min && value <= max && (!step || value % step === 0);

  const listed = Array.isArray(config.betLevels) ? config.betLevels.map(Number) : [];
  const levels = Array.from(new Set(listed.filter((value) => Number.isFinite(value) && value > 0))).sort((a, b) => a - b);
  if (levels.length) return levels;

  // No list: every step from min to max when that is a short ladder,
  // otherwise 1-2-5 steps (in units of stepBet) with min and max included.
  if (min > 0 && Number.isFinite(max) && max >= min) {
    const unit = step || min;
    const count = Math.floor((max - min) / unit) + 1;
    if (count <= 40) return Array.from({ length: count }, (_, i) => min + i * unit);
    const ladder = new Set([min, max]);
    for (let scale = unit; scale <= max; scale *= 10) {
      for (const m of [1, 2, 5]) {
        const value = scale * m;
        if (allowed(value)) ladder.add(value);
      }
    }
    return Array.from(ladder).sort((a, b) => a - b);
  }
  const fallback = Number(config.defaultBetLevel);
  return allowed(fallback) ? [fallback] : [];
}

/** The level to start on: defaultBetLevel if it is offered, else the nearest level. */
export function defaultBet(levels, config = {}) {
  if (!levels.length) return 0;
  const wanted = Number(config.defaultBetLevel);
  if (!Number.isFinite(wanted)) return levels[0];
  return levels.reduce((best, level) => (Math.abs(level - wanted) < Math.abs(best - wanted) ? level : best), levels[0]);
}

/** The level one step below or above `current` (direction -1 or +1), or `current` at either end. */
export function stepBet(levels, current, direction) {
  const index = levels.indexOf(current);
  if (index < 0) return defaultBet(levels, { defaultBetLevel: current });
  return levels[Math.max(0, Math.min(levels.length - 1, index + direction))];
}
