/**
 * Boot. Builds the parts every mode shares (stage, art, sound, reels, dial,
 * HUD, dialogs), then hands over to the game (js/game.js) or, when the launch
 * URL says replay=true, to the replay viewer (js/replay.js).
 */
import { DIAL, GAME, LINES, MODES, REELS, ROWS, boardAt, evaluateBoard } from './engine.js';
import { createRgs, readLaunchParams } from './rgs.js';
import { loadAssets } from './assets.js';
import { createAudio } from './audio.js';
import { createStage } from './stage.js';
import { createReels } from './reels.js';
import { createDial } from './dial.js';
import { createHud } from './hud.js';
import { createPanels, errorDialog } from './panels.js';
import { createLineMarkers, createPresenter } from './presenter.js';
import { formatMultiple } from './currency.js';
import { applyTexts, setLabel, setSocial, t } from './i18n.js';
import { $ } from './dom.js';
import { startGame } from './game.js';
import { startReplay } from './replay.js';

const root = document.documentElement;

function hideLoading() {
  const loading = $('#loading');
  loading.classList.add('is-done');
  setTimeout(() => loading.remove(), 400);
}

/**
 * Stops to show before the first round: the first position, counting up from
 * the top of the strips, where no line wins. A resting board that looked like
 * a win would mislead.
 */
function restingStops() {
  const limit = Math.min(...REELS.map((reel) => reel.length));
  for (let a = 0; a < limit; a++) {
    for (let b = 0; b < limit; b++) {
      const stops = REELS.map((_, r) => (r === 0 ? a : r === 1 ? a + b : a + 2 * b) % REELS[r].length);
      if (!evaluateBoard(boardAt(stops)).length) return stops;
    }
  }
  return REELS.map(() => 0);
}

async function boot() {
  const params = readLaunchParams();
  // English only: whatever `lang` asks for, the text table is English.
  root.lang = 'en';
  document.title = GAME.name;
  setSocial(params.social);
  applyTexts();
  setLabel($('#logo'), GAME.name);

  createStage($('#stage'));
  const panels = createPanels($('#overlays'));

  let assets;
  try {
    const bar = $('#loadingBar');
    assets = await loadAssets({
      onProgress: (done, total) => {
        bar.style.width = `${Math.round((done / total) * 100)}%`;
      },
    });
  } catch (error) {
    hideLoading();
    if ((await errorDialog(panels, error, { boot: true })) === 'reload') location.reload();
    return;
  }

  const audio = createAudio(assets);
  audio.startLoop('audio.ambience'); // begins with the first press, once sound is allowed
  const unlock = () => audio.unlock();
  document.addEventListener('pointerdown', unlock, true);
  document.addEventListener('keydown', unlock, true);

  // The handlers below are filled in by the mode that takes over.
  const handlers = { press: () => {} };
  const hud = createHud({ on: (name, event) => handlers.press(name, event) });
  hud.setSound(!audio.muted);
  hud.setTurbo(false);
  hud.setAutoplay(null);
  hud.setMessage(t('msg.idle'));

  let presenter = null;
  const reels = createReels($('#reels'), {
    assets,
    strips: REELS,
    rows: ROWS,
    onReelStop: (index) => presenter?.reelLanded(index, REELS.length),
  });
  const dial = createDial($('#dial'), {
    assets,
    values: DIAL,
    onTick: (index, value) => {
      hud.setDialValue(`×${formatMultiple(value)}`, { spinning: true });
      audio.play('audio.dialTick', { minGap: 0.03 });
    },
    onLand: (index, value) => {
      hud.setDialValue(`×${formatMultiple(value)}`);
      audio.play('audio.dialStop');
    },
  });
  reels.setStops(restingStops());
  hud.setDialValue(`×${formatMultiple(DIAL[dial.stop])}`);
  const markers = createLineMarkers($('#lineMarkers'), LINES, ROWS);

  // `money` is swapped in by the mode once the currency is known.
  const shared = {
    params,
    assets,
    audio,
    panels,
    hud,
    reels,
    dial,
    handlers,
    money: (amount) => String(amount),
    hideLoading,
  };
  presenter = createPresenter({
    reels,
    dial,
    hud,
    audio,
    assets,
    markers,
    money: (amount) => shared.money(amount),
    modeTitle: (name) => MODES[name]?.title || String(name),
    nodes: {
      banner: $('#banner'),
      bannerTitle: $('#bannerTitle'),
      bannerAmount: $('#bannerAmount'),
      keyFx: $('#keyFx'),
      keyFxKey: $('#keyFxKey'),
    },
  });
  shared.presenter = presenter;

  let rgs;
  try {
    rgs = await createRgs(params);
  } catch (error) {
    hideLoading();
    if ((await errorDialog(panels, error, { boot: true })) === 'reload') location.reload();
    return;
  }
  shared.rgs = rgs;

  if (params.replay) await startReplay(shared);
  else await startGame(shared);
}

boot();
