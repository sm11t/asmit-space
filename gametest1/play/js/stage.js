/**
 * Fits the game to the window.
 *
 * Everything on the stage is laid out once, in logical pixels, for a landscape
 * stage and for a portrait stage. The whole stage is then scaled with a CSS
 * transform, by the same factor in both directions, so nothing is ever
 * stretched. The layout that ends up larger on screen is the one used.
 *
 * On <html>:   data-layout="landscape" | "portrait"
 *              data-compact            (landscape only, very small windows: larger controls)
 *              --stage-scale, --stage-inv (1 / scale, for text that must stay readable)
 */
import { STAGE } from './config.js';

export function createStage(stageNode) {
  const root = document.documentElement;
  const listeners = new Set();
  const state = { layout: '', compact: false, scale: 1 };

  function fit() {
    const viewport = globalThis.visualViewport;
    const width = Math.max(1, Math.round(viewport?.width || globalThis.innerWidth));
    const height = Math.max(1, Math.round(viewport?.height || globalThis.innerHeight));

    const scaleFor = (size) => Math.min(width / size.width, height / size.height);
    const landscape = scaleFor(STAGE.landscape);
    const portrait = scaleFor(STAGE.portrait);
    const layout = landscape >= portrait ? 'landscape' : 'portrait';
    const size = STAGE[layout];
    const scale = Math.max(landscape, portrait);
    const compact = layout === 'landscape' && scale < STAGE.compactBelow;

    stageNode.style.width = `${size.width}px`;
    stageNode.style.height = `${size.height}px`;
    const x = (width - size.width * scale) / 2;
    const y = (height - size.height * scale) / 2;
    stageNode.style.transform = `translate(${x.toFixed(2)}px, ${y.toFixed(2)}px) scale(${scale.toFixed(5)})`;

    root.style.setProperty('--stage-scale', scale.toFixed(5));
    root.style.setProperty('--stage-inv', (1 / scale).toFixed(5));
    const changed = layout !== state.layout || compact !== state.compact;
    state.layout = layout;
    state.compact = compact;
    state.scale = scale;
    root.dataset.layout = layout;
    if (compact) root.dataset.compact = '';
    else delete root.dataset.compact;
    if (changed) for (const fn of listeners) fn(state);
  }

  fit();
  globalThis.addEventListener('resize', fit);
  globalThis.visualViewport?.addEventListener('resize', fit);
  globalThis.addEventListener('orientationchange', fit);

  return {
    state,
    fit,
    onChange(fn) {
      listeners.add(fn);
    },
  };
}
