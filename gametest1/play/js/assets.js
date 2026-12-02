/**
 * Asset slots.
 *
 * assets/manifest.json lists every piece of art and sound as a slot with an id.
 * Code asks for art by slot id and never by file name, so an artist can replace
 * a file, or point a slot at a different file, without touching code.
 *
 * Image slots reach the page in two ways:
 *   - as a CSS variable on <html>:  slot "hud.spin.idle" -> --slot-hud-spin-idle: url(...)
 *     (the stylesheets use these, with a plain CSS look as the fallback; an
 *     optional slot that has a file also adds the class has-slot-<id> to <html>)
 *   - through assets.url(id) / assets.slot(id) for code that builds elements
 *
 * A slot whose "file" is null is simply absent: CSS falls back to its drawn
 * look and audio falls back to the built-in synthesiser.
 */

import { ticker } from './dom.js';

const MANIFEST_URL = new URL('../assets/manifest.json', import.meta.url);

const cssName = (id) => `--slot-${id.replace(/[^a-zA-Z0-9]+/g, '-')}`;

function preloadImage(url) {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => (img.decode ? img.decode().then(resolve, resolve) : resolve());
    img.onerror = () => resolve();
    img.src = url;
  });
}

/**
 * Load the manifest, publish the CSS variables and preload every image.
 * onProgress(done, total) is called as images arrive.
 */
export async function loadAssets({ onProgress } = {}) {
  const response = await fetch(MANIFEST_URL);
  if (!response.ok) throw new Error('Asset manifest not found');
  const manifest = await response.json();

  const slots = new Map();
  for (const entry of manifest.slots || []) {
    if (!entry || !entry.id) continue;
    const url = entry.file ? new URL(entry.file, MANIFEST_URL).href : null;
    slots.set(entry.id, Object.freeze({ ...entry, url }));
  }

  const rootStyle = document.documentElement.style;
  const images = [];
  for (const slot of slots.values()) {
    if (!slot.url || slot.kind === 'audio') continue;
    rootStyle.setProperty(cssName(slot.id), `url("${slot.url}")`);
    // Optional art that replaces a CSS-drawn look announces itself with a class.
    if (slot.optional) document.documentElement.classList.add(`has${cssName(slot.id).slice(1)}`);
    images.push(slot.url);
  }

  let done = 0;
  const unique = Array.from(new Set(images));
  await Promise.all(
    unique.map((url) =>
      preloadImage(url).then(() => {
        done += 1;
        if (onProgress) onProgress(done, unique.length);
      }),
    ),
  );

  return {
    /** The manifest entry (with a resolved `url`), or null. */
    slot: (id) => slots.get(id) || null,
    /** The slot's file URL, or null when the slot has no file. */
    url: (id) => slots.get(id)?.url || null,
    has: (id) => Boolean(slots.get(id)?.url),
    /** A CSS background-image value for a slot, or 'none'. */
    cssUrl: (id) => (slots.get(id)?.url ? `url("${slots.get(id).url}")` : 'none'),
    all: () => Array.from(slots.values()),
  };
}

/**
 * Play a sprite-sheet slot on an element: frames read left to right, top to
 * bottom, `columns` to a row, at `fps`. Returns a function that stops it.
 */
export function playSheet(node, slot) {
  const frames = Math.max(1, slot.frames | 0);
  const columns = Math.max(1, Math.min(frames, slot.columns | 0 || frames));
  const rows = Math.ceil(frames / columns);
  const fps = slot.fps > 0 ? slot.fps : 24;
  node.style.backgroundImage = `url("${slot.url}")`;
  node.style.backgroundSize = `${columns * 100}% ${rows * 100}%`;
  let elapsed = 0;
  const step = (dt) => {
    elapsed += dt;
    const frame = Math.floor(elapsed * fps) % frames;
    const x = columns > 1 ? ((frame % columns) / (columns - 1)) * 100 : 0;
    const y = rows > 1 ? (Math.floor(frame / columns) / (rows - 1)) * 100 : 0;
    node.style.backgroundPosition = `${x}% ${y}%`;
  };
  step(0);
  ticker.add(step);
  return () => {
    ticker.remove(step);
    node.style.backgroundSize = '';
    node.style.backgroundPosition = '';
  };
}
