# Vault Tumblers — design, math and build contract

Working title. A 3-reel, 5-line slot with a multiplier dial, built for Stake Engine.
This file is the contract between the math, the game client, the math inspector
and the art. If code and this file disagree, `play/js/engine.js` wins and this
file is the bug.

## 1. The game in one paragraph

A bank vault door. Three brass tumblers (the reels) each show three symbols.
Beside them is a combination dial (the multiplier). Press spin: the tumblers stop
left to right, then the dial stops. Three matching symbols on any of the five
lines pay; the Master Key is wild. The dial multiplies the round's total line win
by x1, x2, x3, x5, x10 or x25. In **Master Key** mode (10x the bet) a key turns
in the centre tumbler and every symbol on it becomes a Master Key.

## 2. Math model

The numbers below are definitions. Every statistic (RTP, hit rate, distribution)
is derived from them and written to `math/summary.json` by `node math/build.mjs`.

- **Reels:** 3 strips of 40 stops (`REELS` in the engine). A stop `s` shows
  `strip[s], strip[s+1], strip[s+2]`, wrapping.
- **Dial:** 15 stops: `1,1,1,1,1,1,2,2,2,2,3,3,5,10,25` (mean 4).
- **Outcome:** one stop per reel and one dial stop. All 40 x 40 x 40 x 15 =
  **960,000** outcomes are equally likely.
- **Lines (row on reel 1,2,3; 0 = top):** `000`, `111`, `222`, `012`, `210`.
- **Line pay**, three matching symbols, wild substitutes, in multiples of the base bet:

  | W | H1 | H2 | H3 | H4 | L1 | L2 | L3 | L4 |
  |---|----|----|----|----|----|----|----|----|
  | 200 | 50 | 20 | 8 | 4 | 2 | 1 | 0.4 | 0.2 |

- **Round win** = (sum of winning lines) x (dial multiplier).
- **Modes:** `base` costs 1x. `key` costs 10x and makes reel 2 all wild.
  Wins are always multiples of the *base* bet, in both modes.

Why this shape: the lookup table Stake Engine draws from *is* the full cycle,
one row per outcome, weight 1. Nothing is simulated or optimised, so RTP is an
exact fraction and can be checked three independent ways:

1. **Closed form.** Each line reads one independent uniform symbol per reel, lines
   add by linearity, the dial is independent:
   `RTP = 5 x mean(dial) x sum(pay x P(line shows symbol)) / cost`.
2. **Enumeration.** Evaluate all 960,000 outcomes.
3. **The published files.** Sum the lookup table; re-evaluate every book.

### What the model comes to

From `math/summary.json`, math version 1.0.0. Both modes have the same RTP, exactly.

| | Base Game | Master Key |
|---|---|---|
| Cost | 1x | 10x |
| RTP | 96.40% (241/250) | 96.40% (241/250) |
| Winning rounds | 30.00% (287,985 of 960,000) | 76.75% (736,800 of 960,000) |
| Standard deviation (per unit cost) | 16.71 | 9.28 |
| Top win, in base bets | 5,000x (5 books, 1 in 192,000) | 5,030x (40 books, 1 in 24,000) |
| Distinct payouts | 106 | 206 |

The strips were found by a search that enumerated the full cycle at every step
and steered for: both modes at 96.40%, a 30% base hit rate, a base top win of
exactly 5,000x (three Master Keys on a line at x25, with no other line paying),
every symbol on every reel, and no empty win band between 0.2x and the top.

### Stake Engine limits the math is held to

The RTP band, cost, top-win and standard-deviation rows are from
`utils/rgs_verification.py` in StakeEngine/math-sdk (commit 141b4e8, 2026-11-02),
which is what Stake's Studio runs on upload. The RTP spread, hit rate and
top-win frequency rows are from Stake's approval guidelines as summarised by
third parties; the official page could not be read directly, so confirm them.

| Rule | Limit |
|---|---|
| RTP of every mode (rounded to 4 dp) | 96.00% to 96.70% |
| RTP spread between modes | at most 0.5% |
| Cheapest mode | costs exactly 1x |
| Base game standard deviation | at least 0.6 |
| Mode cost / top win | at most 50,000x / 1,000,000x |
| Payouts | integers, multiples of 10 (0.10x steps) |
| Non-zero hit rate | better than 1 in 20 |
| Top win frequency | better than 1 in 10,000,000 |
| Not allowed | jackpots, gamble features, early cash-out, state carried between rounds |

## 3. Publish files (the "Math" upload)

`math/publish/`, written by `node math/build.mjs`:

- `index.json` — `{ "modes": [{ "name", "cost", "events", "weights" }] }`
- `lookUpTable_<mode>_0.csv` — `id,weight,payout`, one row per book, ids 1..960000, weight 1
- `books_<mode>.jsonl.zst` — one book per line, zstd

Book id: `id - 1 = s1 + 40*s2 + 1600*s3 + 64000*dialStop`.

### Book format

Amounts are integers in hundredths of the base bet (100 = 1x). This is base-mode
book 640521 as published (key order inside an event may differ):

```json
{
  "id": 640521,
  "payoutMultiplier": 120,
  "events": [
    { "index": 0, "type": "reveal", "mode": "base", "stops": [0, 13, 0], "dialStop": 10,
      "dialMultiplier": 3, "board": [["L4","L1","L4"], ["L4","L4","L1"], ["L4","L2","L2"]] },
    { "index": 1, "type": "lineWins", "lineTotal": 40,
      "wins": [{ "line": 1, "symbol": "L4", "positions": [[0,0],[1,0],[2,0]], "amount": 20 },
               { "line": 5, "symbol": "L4", "positions": [[0,2],[1,1],[2,0]], "amount": 20 }] },
    { "index": 2, "type": "dial", "multiplier": 3, "lineTotal": 40, "amount": 120 },
    { "index": 3, "type": "finalWin", "amount": 120 }
  ]
}
```

- `board[reel][row]`, row 0 on top. `positions` are `[reel, row]`.
- `reveal` is always first, `finalWin` always last and equal to `payoutMultiplier`.
- `keyUnlock` (`{ "reels": [1], "board": <board after the reel turns wild> }`)
  follows `reveal` in `key` mode, win or lose. `reveal.board` is the board as it
  lands, before the key turns.
- `lineWins` and `dial` appear only when the round wins, and then always both,
  including when the dial is x1.
- `line` is 1-based, in the order of the lines list in section 2. Wins are listed
  in ascending line order. `symbol` is the symbol the line pays as: the non-wild
  symbol when wilds substitute, `W` only for three wilds.
- Reel numbers in `keyUnlock.reels` and in `positions` are 0-based.
- Units: `maxWin` and every payout are in base bets. Standard deviation and the
  win bands in `summary.json` are relative to the mode's cost.

## 4. RGS contract

Launch URL: `index.html?sessionID=..&rgs_url=..&lang=..&currency=..&device=..&social=..`
Replay adds `replay=true&game=..&version=..&mode=..&event=..&amount=..`.
Money on the wire is an integer with six decimals: `1000000` = 1.00.

| Call | Request | Response |
|---|---|---|
| `POST /wallet/authenticate` | `{ sessionID, language }` | `{ balance: { amount, currency }, config: { minBet, maxBet, stepBet, defaultBetLevel, betLevels[], jurisdiction{} }, round }` |
| `POST /wallet/play` | `{ sessionID, amount, mode, currency }` | `{ balance, round }` |
| `POST /wallet/end-round` | `{ sessionID }` | `{ balance }` |
| `POST /wallet/balance` | `{ sessionID }` | `{ balance }` |
| `POST /bet/event` | `{ sessionID, event }` | `{ event }` |
| `GET /bet/replay/{game}/{version}/{mode}/{event}` | | `{ payoutMultiplier, costMultiplier, state }` |

`round`: `{ betID, amount, payout, payoutMultiplier, costMultiplier, active, state: [book events], mode, event }`.
`payoutMultiplier` here is a multiple (1.2), not hundredths. The debit is
`amount x mode cost`. A losing round is closed by the RGS; a winning one stays
`active` until `end-round`. `authenticate` returns an active round to be resumed.
Errors: `ERR_VAL`, `ERR_IPB` (balance), `ERR_IS` (session), `ERR_ATE`, `ERR_GLE`,
`ERR_LOC`, `ERR_GEN`, `ERR_MAINTENANCE`.

`play/js/rgs.js` implements this (`createRgs`, `normalizeRound`, `readLaunchParams`).
With no `rgs_url` it loads `play/js/rgs-local.js`, an in-browser RGS that follows
the same contract and draws books uniformly, so the demo on asmit.space and the
real thing run the same client code. `?force=<bookId>` makes the local RGS deal
one chosen book (for testing).

## 5. Client requirements (Stake Engine front-end approval)

Static files only, relative paths, no request to any other origin (no web fonts,
no CDNs, no analytics), clean console.

- Balance, bet selector covering every `betLevels` entry (min and max reachable),
  win display for every non-zero payout; a multi-line win counts up to the final amount.
- Spin on the button and on the spacebar. Slam-stop on a second press.
- Sound toggle. Turbo toggle (wins stay readable). Autoplay only after an explicit
  confirmation step (count, stop conditions); never chained from one click.
- Honour `config.jurisdiction` flags: `disabledTurbo`, `disabledAutoplay`,
  `disabledSpacebar`, `disabledSlamstop`, `disabledBuyFeature`, `disabledFullscreen`,
  `socialCasino`, `minimumRoundDuration`.
- Mode switch for Master Key, showing its cost; a confirmation before the first 10x round.
- Rules / info panel, reachable at any time: all rules, the paytable (scaled to
  the current bet), the dial values, each mode's cost, RTP and top win, a guide
  to every button, and the disclaimer.
- Replay mode (`replay=true`): no authenticate, balance or play calls; bet
  controls and balance hidden; a Play button, the full round, then Play again;
  a graceful message when the fetch fails.
- Resume: an `active` round from `authenticate` is replayed and then closed.
- Currencies per the RGS docs table (symbol, decimals, symbol before or after);
  an unknown currency shows its code after the amount. `XGC`/`XSC` never show `$`.
- Social mode (`social=true` or `jurisdiction.socialCasino`): English text with
  Stake's word replacements (bet -> play, pays -> wins, pay table -> win table,
  buy -> play, cost of -> can be played for, total bet -> total play, ...).
- English only is fine; any other `lang` must not break the text.
- Viewports: 1200x675, 1024x576, 800x450, 400x225 (popout), 425x812, 375x667,
  320x568. The board keeps its proportions in all of them.

## 6. Art and audio slots

Everything visible is a slot in `play/assets/manifest.json`. The build ships
placeholder SVGs; the artists replace files and keep the ids. See `ASSETS.md`.
