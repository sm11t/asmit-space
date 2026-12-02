#!/usr/bin/env node
/**
 * Builds the Stake Engine math upload from the rules engine.
 *
 *   node math/build.mjs            write publish files and summary.json
 *   node math/build.mjs --summary  write summary.json only (no books)
 *
 * Output, in math/publish/ (this folder is what gets uploaded as "Math"):
 *   index.json                    the modes, their cost and their two files
 *   lookUpTable_<mode>_0.csv      id,weight,payout   one row per book, weight 1
 *   books_<mode>.jsonl.zst        one JSON book per line, zstd compressed
 *
 * And math/summary.json, which the inspector page reads: exact statistics, the
 * whole win distribution, Stake's submission checks and the file hashes.
 */
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import crypto from 'node:crypto';
import { once } from 'node:events';
import { fileURLToPath } from 'node:url';
import {
  GAME, MODES, MODE_NAMES, OUTCOMES, REELS, DIAL, PAYTABLE, LINES, SYMBOLS,
  toBook, enumerate, summarize, closedFormRtp,
} from '../play/js/engine.js';
import { submissionChecks, riskChecks, bucketize } from './checks.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const publishDir = path.join(here, 'publish');
const summaryOnly = process.argv.includes('--summary');

const sha256 = (file) => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');

async function writeMode(modeName) {
  const booksFile = path.join(publishDir, `books_${modeName}.jsonl.zst`);
  const lutFile = path.join(publishDir, `lookUpTable_${modeName}_0.csv`);

  const zst = zlib.createZstdCompress({ params: { [zlib.constants.ZSTD_c_compressionLevel]: 12 } });
  const out = fs.createWriteStream(booksFile);
  zst.pipe(out);
  const lut = fs.createWriteStream(lutFile);

  const seen = new Map();
  let lines = [];
  let rows = [];
  const flush = async () => {
    if (!zst.write(lines.join(''))) await once(zst, 'drain');
    if (!lut.write(rows.join(''))) await once(lut, 'drain');
    lines = [];
    rows = [];
  };
  for (let id = 1; id <= OUTCOMES; id++) {
    const book = toBook(modeName, id);
    lines.push(JSON.stringify(book) + '\n');
    rows.push(`${id},1,${book.payoutMultiplier}\n`);
    seen.set(book.payoutMultiplier, (seen.get(book.payoutMultiplier) || 0) + 1);
    if (id % 20000 === 0) await flush();
  }
  await flush();
  zst.end();
  lut.end();
  await Promise.all([once(out, 'finish'), once(lut, 'finish')]);

  // The books just written must reproduce the enumerated distribution exactly.
  const dist = enumerate(modeName);
  if (seen.size !== dist.size) throw new Error(`${modeName}: books and enumeration disagree on distinct payouts`);
  for (const [payout, n] of dist) {
    if (seen.get(payout) !== n) throw new Error(`${modeName}: books and enumeration disagree at payout ${payout}`);
  }
  return {
    events: path.basename(booksFile),
    weights: path.basename(lutFile),
    files: {
      [path.basename(booksFile)]: { bytes: fs.statSync(booksFile).size, sha256: sha256(booksFile) },
      [path.basename(lutFile)]: { bytes: fs.statSync(lutFile).size, sha256: sha256(lutFile) },
    },
  };
}

const summary = {
  game: GAME,
  generatedAt: new Date().toISOString(),
  model: {
    symbols: SYMBOLS,
    paytable: PAYTABLE,
    reels: REELS,
    dial: DIAL,
    lines: LINES,
    outcomesPerMode: OUTCOMES,
  },
  modes: {},
  checks: {},
  files: {},
};

if (!summaryOnly) fs.mkdirSync(publishDir, { recursive: true });
const index = { modes: [] };
const allStats = [];

for (const modeName of MODE_NAMES) {
  const mode = MODES[modeName];
  const dist = enumerate(modeName);
  const stats = summarize(modeName, dist);
  const closed = closedFormRtp(modeName);
  if (closed.rtpFraction[0] !== stats.rtpFraction[0] || closed.rtpFraction[1] !== stats.rtpFraction[1]) {
    throw new Error(`${modeName}: closed-form RTP ${closed.rtpFraction} != enumerated RTP ${stats.rtpFraction}`);
  }
  const distribution = [...dist.entries()].sort((a, b) => a[0] - b[0]);
  allStats.push({ ...stats, distribution });
  summary.modes[modeName] = {
    title: mode.title,
    cost: mode.cost,
    wildReels: mode.wildReels,
    stats,
    closedForm: closed,
    buckets: bucketize(distribution, mode.cost),
    risk: riskChecks(distribution, mode.cost),
    distribution,
  };
  if (!summaryOnly) {
    process.stdout.write(`writing ${modeName} (${OUTCOMES.toLocaleString()} books) ... `);
    const written = await writeMode(modeName);
    index.modes.push({ name: modeName, cost: mode.cost, events: written.events, weights: written.weights });
    Object.assign(summary.files, written.files);
    console.log('done');
  }
  console.log(
    `${modeName.padEnd(5)} cost ${mode.cost}x  RTP ${(stats.rtp * 100).toFixed(4)}% = ${stats.rtpFraction.join('/')}` +
      `  hit ${(stats.hitRate * 100).toFixed(2)}%  sd ${stats.stdDev.toFixed(2)}  max ${stats.maxWin}x (${stats.maxWinBooks} books)`,
  );
}

summary.checks = submissionChecks(allStats);

if (!summaryOnly) {
  const indexFile = path.join(publishDir, 'index.json');
  // Stake's format spec gives cost as a float, so a whole number is written as 1.0.
  const json = JSON.stringify(index, null, 4).replace(/"cost": (\d+)(,?)$/gm, '"cost": $1.0$2');
  fs.writeFileSync(indexFile, json + '\n');
  summary.files['index.json'] = { bytes: fs.statSync(indexFile).size, sha256: sha256(indexFile) };
} else if (fs.existsSync(path.join(here, 'summary.json'))) {
  // Keep the hashes of the last full build.
  summary.files = JSON.parse(fs.readFileSync(path.join(here, 'summary.json'), 'utf8')).files || {};
}

fs.writeFileSync(path.join(here, 'summary.json'), JSON.stringify(summary) + '\n');
console.log(`\nsubmission checks: ${summary.checks.issues.length === 0 ? 'all pass' : summary.checks.issues.join('; ')}`);
if (summary.checks.issues.length) process.exitCode = 1;
