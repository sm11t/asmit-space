/**
 * Presentation settings: how long things take and how wins are celebrated.
 * Nothing here is math. Every rule, pay and probability comes from engine.js.
 */

/** Seconds. `turbo` is used when the turbo toggle is on. */
export const TIMING = {
  normal: {
    reelSpeed: 50, // symbols per second while spinning
    reelStops: [0.8, 1.15, 1.5], // each reel comes to rest this long after the result arrives
    reelStagger: 0.4, // spacing used for any reel beyond the listed ones
    dialSpeed: 560, // degrees per second
    dialAfterReels: 0.6, // the dial stops this long after the last reel
    dialSuspense: 0.4, // extra dial time when the board already shows a win
    keyTurn: 1.25,
    symbolFlip: 0.32,
    lineShow: 0.7,
    equation: 0.7,
    countUp: 0.8,
    banner: { big: 2.6, mega: 3.4, top: 4.4 },
    afterWin: 0.5,
    afterLoss: 0.15,
    autoplayGap: 0.35,
  },
  turbo: {
    reelSpeed: 70,
    reelStops: [0.4, 0.52, 0.64],
    reelStagger: 0.12,
    dialSpeed: 900,
    dialAfterReels: 0.3,
    dialSuspense: 0,
    keyTurn: 0.5,
    symbolFlip: 0.18,
    lineShow: 0.3,
    equation: 0.4,
    countUp: 0.35,
    banner: { big: 1.3, mega: 1.6, top: 2.2 },
    afterWin: 0.45,
    afterLoss: 0.05,
    autoplayGap: 0.2,
  },
  slam: 0.18, // a slam-stop brings a reel or the dial to rest in this long
};

/**
 * Celebration tiers, by total win divided by what the round cost.
 * The first tier whose `from` is reached, reading top down, is used.
 * `banner` names an asset slot; `sound` names an audio slot.
 */
export const WIN_TIERS = [
  { id: 'top', from: 250, banner: 'banner.top', sound: 'audio.winBig', title: 'banner.top' },
  { id: 'mega', from: 50, banner: 'banner.mega', sound: 'audio.winBig', title: 'banner.mega' },
  { id: 'big', from: 15, banner: 'banner.big', sound: 'audio.winBig', title: 'banner.big' },
  { id: 'medium', from: 5, banner: null, sound: 'audio.winMedium', title: null },
  { id: 'small', from: 1.0001, banner: null, sound: 'audio.winSmall', title: null },
  { id: 'return', from: 0, banner: null, sound: null, title: null }, // a win no larger than the cost: no fanfare
];

export function winTier(payoutMultiplier, costMultiplier) {
  if (!(payoutMultiplier > 0)) return null;
  const ratio = payoutMultiplier / (costMultiplier || 1);
  return WIN_TIERS.find((tier) => ratio >= tier.from) || WIN_TIERS[WIN_TIERS.length - 1];
}

/** Autoplay choices offered in the panel. Amount choices are multiples of the base bet. */
export const AUTOPLAY = {
  rounds: [10, 25, 50, 100, 250, 500],
  defaultRounds: 25,
  stopOnWin: [0, 5, 10, 25, 50, 100], // 0 = off
  stopOnLoss: [0, 10, 25, 50, 100, 250], // 0 = off
};

/** Logical stage sizes. The stage is scaled as a whole to fit the window. */
export const STAGE = {
  landscape: { width: 1280, height: 720 },
  portrait: { width: 720, height: 1280 },
  compactBelow: 0.46, // landscape only: below this scale the HUD switches to larger controls
};
