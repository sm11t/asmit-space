# Vault Tumblers (gametest1)

A 3-reel, 5-line slot with a multiplier dial, built to Stake Engine's rules.
Working title; the art is placeholder. Served at `asmit.space/gametest1`.

| Path | What |
|---|---|
| `/gametest1/` | Math inspector: the model, three independent routes to the RTP, the win distribution, Stake's checks, a book explorer |
| `/gametest1/play/` | The game. With no `rgs_url` it runs on an in-browser RGS with demo money |
| `docs/DESIGN.md` | Rules, math model, book format, RGS contract, client requirements |
| `docs/ASSETS.md` | Every art and audio slot, for the designer and the Blender artist |

## How it is put together

```
play/js/engine.js      the rules. One file, no dependencies. Everything else imports it
play/js/rgs.js         the client's door to the RGS (real, or the local stand-in)
play/js/rgs-local.js   in-browser RGS with the real contract. Not shipped to Stake
play/                  the game client: static files, no build step, no external requests
math/build.mjs         enumerates all 960,000 outcomes per mode, writes the publish files
math/checks.mjs        Stake's submission and risk checks, ported from their script
math/verify.py         second implementation in Python; also runs Stake's own script
math/summary.json      exact statistics and file hashes, read by the inspector
math/verification.json the Python verifier's report, read by the inspector
inspector/             the page at /gametest1/
```

The math is not simulated. Each mode's lookup table is the full reel cycle, one
row per outcome with weight 1, so RTP is an exact fraction (241/250 = 96.40% in
both modes).

## Commands

Run from `gametest1/`.

```
python3 -m http.server 8080 -d ..     # then open localhost:8080/gametest1/
node --test math/test/ play/test/     # unit tests
node math/build.mjs                   # write math/publish/ and math/summary.json (5 s)
python math/verify.py                 # independent check of the publish files (setup at top of the file)
node math/package.mjs                 # dist/frontend and dist/math, the two Stake Engine uploads
```

`math/publish/` (36 MB) and `dist/` are build outputs and are not committed.
The build is deterministic; `summary.json` records the sha256 of each file.

Useful URLs while testing:

```
play/?force=949588                                   deal one chosen book every round (local RGS only)
play/?replay=true&mode=base&event=949588&amount=1000000   replay a book
play/?social=true      play/?currency=JPY      play/?lang=ja
```

Browser checks (mock RGS over HTTP, headless Chromium; not part of `npm test`):

```
npm i --no-save playwright-core && npx playwright-core install chromium-headless-shell
python3 -m http.server 8790 --directory ..      # serves the repo root
node qa/browser.test.mjs
```

## Replay events to hand to the reviewers

Stake asks for event ids per mode at review. All ids are book ids.

| | Base Game | Master Key |
|---|---|---|
| Loss | 2 | 6 |
| Small win | 1 (0.2x) | 2 (0.2x) |
| Normal win | 384628 (2.4x, two lines, dial x2) | 419228 (40.8x, three lines, dial x2) |
| Big win | 48764 (50x) / 693588 (600x) | 692828 (601.8x) |
| Top win | 949588 (5,000x) | 952030 (5,030x) |

## Phases

1. **Research and rules** — done. Stake's limits come from their own
   `utils/rgs_verification.py` (2026-11-02) and the approval guidelines.
2. **Math** — done. Engine, full-cycle build, JS checks, Python verifier.
3. **Functional client on placeholder art** — done. All approval behaviours:
   bet levels from the RGS, autoplay with confirm, turbo, sound, spacebar,
   rules and disclaimer, replay, resume, currencies, social wording.
4. **Art and audio** — open. The designer and the Blender artist fill the slots
   in `docs/ASSETS.md`. No code changes are needed to swap a file.
5. **Stake Engine submission** — open. Needs a Stake Engine team account. Upload
   `dist/math` and `dist/frontend`, test against the staging RGS, compose the
   game tile in their Tile Editor, hand over the replay ids above.

Phase 3 was reviewed against Stake's approval checklist by a separate pass using
a mock HTTP RGS in headless Chromium. Its findings are fixed and re-tested: the
win readout fits at every required size, a lost `/wallet/play` or
`/wallet/end-round` answer is recovered by reading the session again, an open
round is resumed whether or not the RGS sends `active`, and every bet level the
RGS lists is offered.

Known and not fixed:

- Never run against the real Stake RGS. Recovery and resume were tested against
  a mock built from Stake's schema and reference client.
- Only Chromium was used. Safari, Firefox, real phones, touch, sound output and
  fullscreen are untested.
- `jurisdiction.minimumRoundDuration` has no documented unit. Values up to 60
  are read as seconds, larger ones as milliseconds.
- At 400x225 very long amounts are set small to fit (a $500,000.00 win is about
  7 px high).
- A social-casino session flagged only by the RGS (no `social=true` in the URL)
  shows the word "bet" in button labels until authenticate returns. Stake
  always sends `social=true`.
- `displayRTP`, `displayNetPosition` and `displaySessionTimer` are not
  implemented. Stake's reference marks them as not in use.

Open before submission: clear the name "Vault Tumblers" (working title, not
checked against existing games or trademarks); confirm on Stake's live docs
that the limits above are still current, since they changed during 2026; play a
full session against the staging RGS, which is the only place the real
`/wallet/*` calls can be exercised.
