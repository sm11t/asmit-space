/** Small DOM helpers. No game logic lives here. */

/** Create an element: el('div.card', { hidden: true }, child, 'text'). */
export function el(spec, props, ...children) {
  const [tag, ...classes] = spec.split('.');
  const node = document.createElement(tag || 'div');
  if (classes.length) node.className = classes.join(' ');
  if (props) {
    for (const [key, value] of Object.entries(props)) {
      if (value == null || value === false) continue;
      if (key === 'text') node.textContent = value;
      else if (key === 'dataset') Object.assign(node.dataset, value);
      else if (key === 'style') Object.assign(node.style, value);
      else if (key.startsWith('on')) node.addEventListener(key.slice(2).toLowerCase(), value);
      else if (key in node && key !== 'list') node[key] = value;
      else node.setAttribute(key, value === true ? '' : value);
    }
  }
  append(node, children);
  return node;
}

export function append(node, children) {
  for (const child of children.flat(Infinity)) {
    if (child == null || child === false) continue;
    node.append(child.nodeType ? child : document.createTextNode(String(child)));
  }
  return node;
}

const SVG_NS = 'http://www.w3.org/2000/svg';

/** Create an SVG element with attributes. */
export function svg(tag, attrs, ...children) {
  const node = document.createElementNS(SVG_NS, tag);
  if (attrs) for (const [key, value] of Object.entries(attrs)) if (value != null) node.setAttribute(key, value);
  append(node, children);
  return node;
}

export const $ = (selector, root = document) => root.querySelector(selector);
export const $$ = (selector, root = document) => Array.from(root.querySelectorAll(selector));

export const mod = (n, m) => ((n % m) + m) % m;
export const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));

/**
 * One requestAnimationFrame loop shared by everything that animates.
 * It only runs while something is subscribed.
 */
const subscribers = new Set();
let frame = 0;
let last = 0;

function tick(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  for (const fn of Array.from(subscribers)) {
    if (fn(dt, now) === false) subscribers.delete(fn);
  }
  frame = subscribers.size ? requestAnimationFrame(tick) : 0;
}

export const ticker = {
  add(fn) {
    subscribers.add(fn);
    if (!frame) {
      last = performance.now();
      frame = requestAnimationFrame(tick);
    }
    return fn;
  },
  remove(fn) {
    subscribers.delete(fn);
  },
};
