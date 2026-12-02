#!/usr/bin/env node
/**
 * Assembles the two folders that are uploaded to Stake Engine.
 *
 *   node math/package.mjs
 *
 *   dist/frontend/   play/ without the in-browser RGS stand-in  -> "Frontend" upload
 *   dist/math/       math/publish/                               -> "Math" upload
 *
 * The front end needs no build step. This only copies files, and fails if any
 * shipped file points at another origin.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dist = path.join(root, 'dist');
const LEAVE_OUT = new Set(['rgs-local.js', 'test', '.DS_Store']);

fs.rmSync(dist, { recursive: true, force: true });

const copied = [];
function copy(from, to) {
  for (const entry of fs.readdirSync(from, { withFileTypes: true })) {
    if (LEAVE_OUT.has(entry.name)) continue;
    const src = path.join(from, entry.name);
    const dst = path.join(to, entry.name);
    if (entry.isDirectory()) copy(src, dst);
    else {
      fs.mkdirSync(to, { recursive: true });
      fs.copyFileSync(src, dst);
      copied.push(dst);
    }
  }
}

copy(path.join(root, 'play'), path.join(dist, 'frontend'));

// No shipped text file may load anything from another origin.
const external = [];
for (const file of copied) {
  if (!/\.(html|css|js|mjs|json|svg)$/.test(file)) continue;
  const text = fs.readFileSync(file, 'utf8');
  for (const m of text.matchAll(/(?:src|href)\s*=\s*["'](https?:)?\/\/[^"']+|url\(\s*["']?(https?:)?\/\/[^)]+|@import\s+["'](https?:)?\/\/[^"']+|\bfetch\(\s*["'](https?:)?\/\//g)) {
    if (/xmlns|www\.w3\.org/.test(m[0])) continue;
    external.push(`${path.relative(dist, file)}: ${m[0]}`);
  }
}
if (external.length) {
  console.error('External requests found in the front end:\n  ' + external.join('\n  '));
  process.exit(1);
}

const publish = path.join(root, 'math', 'publish');
if (fs.existsSync(path.join(publish, 'index.json'))) {
  copy(publish, path.join(dist, 'math'));
} else {
  console.warn('math/publish is empty. Run `node math/build.mjs` first to include the math upload.');
}

const size = (dir) => fs.existsSync(dir)
  ? fs.readdirSync(dir, { recursive: true, withFileTypes: true }).filter((e) => e.isFile()).reduce((a, e) => a + fs.statSync(path.join(e.parentPath, e.name)).size, 0)
  : 0;
console.log(`dist/frontend  ${(size(path.join(dist, 'frontend')) / 1024).toFixed(0)} KB`);
console.log(`dist/math      ${(size(path.join(dist, 'math')) / 1024 / 1024).toFixed(1)} MB`);
