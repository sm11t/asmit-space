#!/usr/bin/env python3
# Independent verification of the Vault Tumblers publish files.
#
# Needs Python 3.10+ with numpy and zstandard. Create the environment OUTSIDE the
# repo (uv is assumed to be installed):
#
#   uv venv --python 3.12 /private/tmp/claude-501/-Users-sm1t/5b576791-bec3-43fa-a719-badac11cdf1f/scratchpad/verify-venv
#   uv pip install --python /private/tmp/claude-501/-Users-sm1t/5b576791-bec3-43fa-a719-badac11cdf1f/scratchpad/verify-venv/bin/python numpy zstandard
#
# Run (from the worktree root):
#
#   /private/tmp/claude-501/-Users-sm1t/5b576791-bec3-43fa-a719-badac11cdf1f/scratchpad/verify-venv/bin/python gametest1/math/verify.py
#
# `python gametest1/math/verify.py` with any other Python also works: if numpy or
# zstandard cannot be imported the script re-runs itself with the environment
# above (or the one named by $VERIFY_VENV). Any other location works too:
#   uv venv --python 3.12 <dir> && uv pip install --python <dir>/bin/python numpy zstandard
#   VERIFY_VENV=<dir> python gametest1/math/verify.py
#
# What this is
# ------------
# Part 1 is a second implementation of the game, written from the text of
# docs/DESIGN.md sections 2 and 3. It shares no code with play/js/engine.js,
# math/build.mjs or math/checks.mjs and was written without reading them. It
# re-derives every one of the 960,000 books of each mode from its id and checks
# the published lookup tables and books against that, then computes the
# statistics exactly (fractions.Fraction) and compares them with what the
# JavaScript claims in summary.json.
#
# Part 2 runs Stake's own utils/rgs_verification.py (vendored, unmodified, in
# stake_sdk/) over the same files.
#
# Inputs read from summary.json: `.model` (reels, dial, paytable, lines,
# symbols, outcomesPerMode) and `.modes.<m>.cost` / `.wildReels`. Everything
# else in summary.json is treated as a claim and only ever compared against.
#
# Exit status: 0 if every check passed, 1 otherwise. The first violation of each
# kind is printed to stderr as it is found (naming the book id); counting goes on.
# Output: math/verification.json.

from __future__ import annotations

import os
import sys

sys.dont_write_bytecode = True  # keep __pycache__ out of the repo (stake_sdk/ is imported from here)

VENV_DEFAULT = (
    "/private/tmp/claude-501/-Users-sm1t/5b576791-bec3-43fa-a719-badac11cdf1f/scratchpad/verify-venv"
)

try:
    import numpy  # noqa: F401  (needed by Stake's code)
    import zstandard
except ImportError:  # pragma: no cover - bootstrap
    _venv_python = os.path.join(os.environ.get("VERIFY_VENV", VENV_DEFAULT), "bin", "python")
    if os.path.exists(_venv_python) and os.environ.get("VERIFY_REEXEC") != "1":
        os.environ["VERIFY_REEXEC"] = "1"
        os.execv(_venv_python, [_venv_python] + sys.argv)
    sys.exit(
        "verify.py needs numpy and zstandard. Create the environment with:\n"
        f"  uv venv --python 3.12 {VENV_DEFAULT}\n"
        f"  uv pip install --python {VENV_DEFAULT}/bin/python numpy zstandard\n"
        "then run this script again (or set VERIFY_VENV to another environment)."
    )

import argparse
import contextlib
import datetime
import hashlib
import io
import json
import math
import platform
import re
import time
import warnings
from collections import Counter
from fractions import Fraction
from pathlib import Path

HERE = Path(__file__).resolve().parent
PUBLISH = HERE / "publish"
SUMMARY = HERE / "summary.json"
OUTPUT = HERE / "verification.json"
STAKE_DIR = HERE / "stake_sdk"

STAKE_SCRIPT = "utils/rgs_verification.py"
STAKE_COMMIT = "141b4e89065ac4400769709a919259a923430c4d"
STAKE_FILE_SHA256 = {
    "utils/rgs_verification.py": "d2cf6abbd84cf1c293b7b71e2a2996f5e2fa643b41dde036b61fca95bbef0521",
    "utils/analysis/distribution_functions.py": "9f5125310ae13bd64056b0949d4512d1c73f797c70616fa2b9514f4c95829e7e",
}

# --------------------------------------------------------------------------
# The specification, transcribed by hand from docs/DESIGN.md sections 2 and 3.
# The data in summary.json `.model` is checked against these before it is used.
# --------------------------------------------------------------------------
SPEC_REELS = 3
SPEC_ROWS = 3
SPEC_REEL_STOPS = 40
SPEC_DIAL = [1, 1, 1, 1, 1, 1, 2, 2, 2, 2, 3, 3, 5, 10, 25]
SPEC_DIAL_MEAN = 4
SPEC_OUTCOMES = 960_000
SPEC_LINES = [[0, 0, 0], [1, 1, 1], [2, 2, 2], [0, 1, 2], [2, 1, 0]]  # row on reel 1,2,3
SPEC_PAY_X = {  # multiples of the base bet
    "W": "200", "H1": "50", "H2": "20", "H3": "8", "H4": "4",
    "L1": "2", "L2": "1", "L3": "0.4", "L4": "0.2",
}
SPEC_WILD = "W"
SPEC_MODES = {"base": {"cost": 1, "wildReels": []}, "key": {"cost": 10, "wildReels": [1]}}
# Stake limits table, DESIGN.md section 2.
LIMIT_RTP_MIN = Fraction(9600, 10000)
LIMIT_RTP_MAX = Fraction(9670, 10000)
LIMIT_RTP_SPREAD = Fraction(5, 1000)
LIMIT_BASE_STD_MIN = 0.6
LIMIT_COST_MAX = 50_000
LIMIT_TOP_WIN_MAX_X = 1_000_000
LIMIT_PAYOUT_STEP = 10
LIMIT_HIT_RATE_MIN = Fraction(1, 20)
LIMIT_TOP_WIN_FREQ_MIN = Fraction(1, 10_000_000)
UINT64_MAX = 2**64 - 1

# Kinds of book violation. Each becomes one check per mode.
K_STRUCT = "Books: structure and required keys"
K_ID = "Books: ids match lookup table row for row"
K_PAY = "Books: payoutMultiplier equals lookup payout"
K_REVEAL = "Books: reveal event (stops, dial, board)"
K_KEY = "Books: keyUnlock event"
K_LINES = "Books: lineWins event"
K_DIAL = "Books: dial event"
K_FINAL = "Books: finalWin event"
K_SEQ = "Books: event order, indexes and types"
BOOK_KINDS = [K_STRUCT, K_ID, K_PAY, K_REVEAL, K_KEY, K_LINES, K_DIAL, K_FINAL, K_SEQ]


# --------------------------------------------------------------------------
# Check bookkeeping
# --------------------------------------------------------------------------
class Check:
    """One named check. fail() may be called many times; the first is printed."""

    def __init__(self, mode: str, name: str):
        self.mode = mode
        self.name = name
        self.violations = 0
        self.first = None
        self.ok_detail = ""

    def fail(self, message: str) -> None:
        self.violations += 1
        if self.first is None:
            self.first = message
            print(f"FAIL [{self.mode}] {self.name}: {message}", file=sys.stderr, flush=True)

    def ok(self, detail: str) -> "Check":
        self.ok_detail = detail
        return self

    @property
    def passed(self) -> bool:
        return self.violations == 0

    def as_json(self) -> dict:
        if self.passed:
            detail = self.ok_detail
        else:
            detail = f"{self.violations:,} violation(s); first: {self.first}"
        return {"name": self.name, "pass": self.passed, "detail": detail}


class ModeReport:
    def __init__(self, mode: str):
        self.mode = mode
        self.checks: list[Check] = []
        self.values: dict = {}

    def check(self, name: str) -> Check:
        c = Check(self.mode, name)
        self.checks.append(c)
        return c


def fnum(x) -> str:
    return f"{x:,}"


def frac_str(f: Fraction) -> str:
    return f"{f.numerator}/{f.denominator}"


def sha256_file(path: Path) -> str:
    digest = hashlib.sha256()
    with open(path, "rb") as handle:
        for chunk in iter(lambda: handle.read(1 << 20), b""):
            digest.update(chunk)
    return digest.hexdigest()


def close(a: float, b: float, rel: float = 1e-9) -> bool:
    return a == b or abs(a - b) <= rel * max(abs(a), abs(b), 1e-300)


# --------------------------------------------------------------------------
# The game, from DESIGN.md. Nothing here comes from the JavaScript.
# --------------------------------------------------------------------------
class Game:
    def __init__(self, model: dict):
        self.symbols = list(model["symbols"])
        self.pay = dict(model["paytable"])  # hundredths of the base bet
        self.reels = [list(r) for r in model["reels"]]
        self.dial = list(model["dial"])
        self.lines = [list(l) for l in model["lines"]]
        self.outcomes = model["outcomesPerMode"]

    # "Book id: id - 1 = s1 + 40*s2 + 1600*s3 + 64000*dialStop"
    @staticmethod
    def stops_from_id(book_id: int):
        n = book_id - 1
        return [n % 40, (n // 40) % 40, (n // 1600) % 40], n // 64000

    # "A stop s shows strip[s], strip[s+1], strip[s+2], wrapping." board[reel][row].
    def board(self, stops):
        return [
            [strip[(s + row) % len(strip)] for row in range(SPEC_ROWS)]
            for strip, s in zip(self.reels, stops)
        ]

    @staticmethod
    def apply_wild_reels(board, wild_reels):
        return [
            [SPEC_WILD] * len(col) if reel in wild_reels else list(col)
            for reel, col in enumerate(board)
        ]

    # "Three matching symbols on any of the five lines pay; wild substitutes."
    # A line pays when its non-wild symbols are all the same symbol (that symbol
    # pays), or when it has no non-wild symbol at all (three wilds: W pays).
    def line_wins(self, board):
        wins = []
        for number, rows in enumerate(self.lines, start=1):
            shown = [board[reel][row] for reel, row in enumerate(rows)]
            plain = {s for s in shown if s != SPEC_WILD}
            if len(plain) > 1:
                continue
            symbol = plain.pop() if plain else SPEC_WILD
            wins.append(
                {
                    "line": number,
                    "symbol": symbol,
                    "positions": [[reel, row] for reel, row in enumerate(rows)],
                    "amount": self.pay[symbol],
                }
            )
        return wins

    def round(self, book_id: int, wild_reels):
        """Everything about one outcome, from its id alone."""
        stops, dial_stop = self.stops_from_id(book_id)
        landed = self.board(stops)
        final = self.apply_wild_reels(landed, wild_reels) if wild_reels else landed
        wins = self.line_wins(final)
        line_total = sum(w["amount"] for w in wins)
        mult = self.dial[dial_stop]
        return {
            "stops": stops, "dialStop": dial_stop, "dialMultiplier": mult,
            "landed": landed, "final": final, "wins": wins,
            "lineTotal": line_total, "payout": line_total * mult,
        }


class ModeContext:
    """Per-mode derived tables: every (s1, s2, s3) evaluated once, reused for each dial stop."""

    def __init__(self, game: Game, mode: str, cost, wild_reels):
        self.game = game
        self.mode = mode
        self.cost = cost
        self.wild_reels = list(wild_reels)
        self.combos_per_dial = SPEC_REEL_STOPS ** SPEC_REELS
        self.combo = []
        for c in range(self.combos_per_dial):
            r = game.round(c + 1, self.wild_reels)  # dial stop 0
            self.combo.append((r["stops"], r["landed"], r["final"], r["wins"], r["lineTotal"]))
        self.lut_ids: list = []
        self.lut_payouts: list = []

    def payout(self, book_id: int) -> int:
        n = book_id - 1
        return self.combo[n % self.combos_per_dial][4] * self.game.dial[n // self.combos_per_dial]

    def expected(self, book_id: int):
        """(events, payout, number of object keys in the whole book) the spec requires for this id."""
        n = book_id - 1
        dial_stop = n // self.combos_per_dial
        stops, landed, final, wins, line_total = self.combo[n % self.combos_per_dial]
        mult = self.game.dial[dial_stop]
        payout = line_total * mult
        events = [
            {
                "index": 0, "type": "reveal", "mode": self.mode, "stops": stops,
                "dialStop": dial_stop, "dialMultiplier": mult, "board": landed,
            }
        ]
        keys = 3 + 7 + 3  # book + reveal + finalWin
        if self.wild_reels:
            events.append({"index": len(events), "type": "keyUnlock", "reels": self.wild_reels, "board": final})
            keys += 4
        if payout > 0:
            events.append({"index": len(events), "type": "lineWins", "lineTotal": line_total, "wins": wins})
            events.append(
                {"index": len(events), "type": "dial", "multiplier": mult, "lineTotal": line_total, "amount": payout}
            )
            keys += 4 + 4 * len(wins) + 5
        events.append({"index": len(events), "type": "finalWin", "amount": payout})
        return events, payout, keys


# --------------------------------------------------------------------------
# Hand-worked cases. Boards and wins below were worked out by reading the reel
# strips by eye and applying the rules on paper; they test the Python evaluator
# above (and, later, the published files) against something that is not code.
# id = 1 + s1 + 40*s2 + 1600*s3 + 64000*dialStop.
# --------------------------------------------------------------------------
HAND_CASES = {
    "base": [
        # first id: top row L4 L4 L4
        dict(id=1, stops=[0, 0, 0], dialStop=0, mult=1,
             landed=[["L4", "L1", "L4"], ["L4", "L1", "H4"], ["L4", "L2", "L2"]],
             wins=[(1, "L4", 20)], payout=20),
        # three wilds on the middle row, dial x25: the 5,000x top win
        dict(id=951229, stops=[28, 20, 34], dialStop=14, mult=25,
             landed=[["H4", "W", "L4"], ["L2", "W", "L2"], ["L3", "W", "L1"]],
             wins=[(2, "W", 20000)], payout=500000),
        # one wild substituting: L1 W L1 on the middle row, dial x5
        dict(id=799201, stops=[0, 20, 19], dialStop=12, mult=5,
             landed=[["L4", "L1", "L4"], ["L2", "W", "L2"], ["L3", "L1", "L1"]],
             wins=[(2, "L1", 200)], payout=1000),
        # three lines at once (top, middle, diagonal down), dial x2
        dict(id=426157, stops=[36, 13, 26], dialStop=6, mult=2,
             landed=[["L4", "L4", "L1"], ["L4", "L4", "L1"], ["L4", "L4", "L4"]],
             wins=[(1, "L4", 20), (2, "L4", 20), (4, "L4", 20)], payout=120),
        # a loss under a x10 dial
        dict(id=851286, stops=[5, 2, 12], dialStop=13, mult=10,
             landed=[["H1", "L4", "L3"], ["H4", "H4", "H3"], ["H3", "L4", "L3"]],
             wins=[], payout=0),
        # two wilds and a premium: W W H1 pays as H1, dial x3
        dict(id=692070, stops=[29, 21, 32], dialStop=10, mult=3,
             landed=[["W", "L4", "L3"], ["W", "L2", "L1"], ["H1", "L4", "L3"]],
             wins=[(1, "H1", 5000)], payout=15000),
        # last id: every reel wraps past the end of its strip
        dict(id=960000, stops=[39, 39, 39], dialStop=14, mult=25,
             landed=[["L3", "L4", "L1"], ["L1", "L4", "L1"], ["L1", "L4", "L2"]],
             wins=[(2, "L4", 20)], payout=500),
        # the id used in the DESIGN.md book example (which does not describe this book)
        dict(id=123457, stops=[16, 6, 37], dialStop=1, mult=1,
             landed=[["L3", "L3", "L4"], ["L1", "L3", "H3"], ["L3", "L4", "L1"]],
             wins=[], payout=0),
    ],
    "key": [
        dict(id=1, stops=[0, 0, 0], dialStop=0, mult=1,
             landed=[["L4", "L1", "L4"], ["L4", "L1", "H4"], ["L4", "L2", "L2"]],
             final=[["L4", "L1", "L4"], ["W", "W", "W"], ["L4", "L2", "L2"]],
             wins=[(1, "L4", 20), (5, "L4", 20)], payout=40),
        dict(id=951229, stops=[28, 20, 34], dialStop=14, mult=25,
             landed=[["H4", "W", "L4"], ["L2", "W", "L2"], ["L3", "W", "L1"]],
             final=[["H4", "W", "L4"], ["W", "W", "W"], ["L3", "W", "L1"]],
             wins=[(2, "W", 20000)], payout=500000),
        # the 5,030x top win: W W W on the top row plus three L3 lines through a wild
        dict(id=952030, stops=[29, 0, 35], dialStop=14, mult=25,
             landed=[["W", "L4", "L3"], ["L4", "L1", "H4"], ["W", "L1", "L3"]],
             final=[["W", "L4", "L3"], ["W", "W", "W"], ["W", "L1", "L3"]],
             wins=[(1, "W", 20000), (3, "L3", 40), (4, "L3", 40), (5, "L3", 40)], payout=503000),
        dict(id=851286, stops=[5, 2, 12], dialStop=13, mult=10,
             landed=[["H1", "L4", "L3"], ["H4", "H4", "H3"], ["H3", "L4", "L3"]],
             final=[["H1", "L4", "L3"], ["W", "W", "W"], ["H3", "L4", "L3"]],
             wins=[(2, "L4", 20), (3, "L3", 40)], payout=600),
        # a loss in key mode: no row or diagonal matches across reels 1 and 3
        dict(id=192292, stops=[11, 7, 0], dialStop=3, mult=1,
             landed=[["H2", "H3", "H2"], ["L3", "H3", "L4"], ["L4", "L2", "L2"]],
             final=[["H2", "H3", "H2"], ["W", "W", "W"], ["L4", "L2", "L2"]],
             wins=[], payout=0),
        dict(id=959999, stops=[38, 39, 39], dialStop=14, mult=25,
             landed=[["L1", "L3", "L4"], ["L1", "L4", "L1"], ["L1", "L4", "L2"]],
             final=[["L1", "L3", "L4"], ["W", "W", "W"], ["L1", "L4", "L2"]],
             wins=[(1, "L1", 200)], payout=5000),
        dict(id=960000, stops=[39, 39, 39], dialStop=14, mult=25,
             landed=[["L3", "L4", "L1"], ["L1", "L4", "L1"], ["L1", "L4", "L2"]],
             final=[["L3", "L4", "L1"], ["W", "W", "W"], ["L1", "L4", "L2"]],
             wins=[(2, "L4", 20), (5, "L1", 200)], payout=5500),
    ],
}


def run_hand_cases(game: Game, ctx: ModeContext, check: Check) -> None:
    """Assert the Python evaluator reproduces the hand-worked cases."""
    cases = HAND_CASES[ctx.mode]
    for case in cases:
        r = game.round(case["id"], ctx.wild_reels)
        got_wins = [(w["line"], w["symbol"], w["amount"]) for w in r["wins"]]
        want_final = case.get("final", case["landed"])
        for label, got, want in [
            ("stops", r["stops"], case["stops"]),
            ("dialStop", r["dialStop"], case["dialStop"]),
            ("dial multiplier", r["dialMultiplier"], case["mult"]),
            ("landed board", r["landed"], case["landed"]),
            ("board after wild reels", r["final"], want_final),
            ("line wins", got_wins, case["wins"]),
            ("payout", r["payout"], case["payout"]),
            ("cached payout", ctx.payout(case["id"]), case["payout"]),
        ]:
            if got != want:
                check.fail(f"id {case['id']}: evaluator {label} is {got}, worked by hand as {want}")
    check.ok(
        f"{len(cases)} hand-worked ids ({', '.join(str(c['id']) for c in cases)}) "
        "give the same stops, boards, line wins and payouts in the Python evaluator."
    )


# --------------------------------------------------------------------------
# Strict book checking
# --------------------------------------------------------------------------
class FloatLiteral:
    """A JSON number written with '.', 'e' or 'E'. Never equal to anything, so it cannot pass as an int."""

    __slots__ = ("text",)

    def __init__(self, text: str):
        self.text = text

    def __repr__(self) -> str:
        return f"<float literal {self.text}>"


def _bad_constant(name: str):
    raise ValueError(f"non-finite number {name}")


def strict_eq(a, b) -> bool:
    """Equality that also requires identical JSON types (1 != true, 1 != 1.0)."""
    if type(a) is not type(b):
        return False
    if type(a) is list:
        return len(a) == len(b) and all(strict_eq(x, y) for x, y in zip(a, b))
    if type(a) is dict:
        return a.keys() == b.keys() and all(strict_eq(v, b[k]) for k, v in a.items())
    return a == b


EVENT_KIND = {"reveal": K_REVEAL, "keyUnlock": K_KEY, "lineWins": K_LINES, "dial": K_DIAL, "finalWin": K_FINAL}


def diagnose_events(book_id, events, expected, payout_multiplier):
    """Say what is wrong with a book whose events differ from the re-derived ones."""
    out = []
    tag = f"id {book_id}"
    if not all(type(e) is dict for e in events):
        return [(K_SEQ, f"{tag}: an entry of events is not an object")]
    types = [e.get("type") for e in events]
    indexes = [e.get("index") for e in events]
    if not all(type(i) is int for i in indexes) or indexes != list(range(len(events))):
        out.append((K_SEQ, f"{tag}: event indexes are {indexes}, expected 0..{len(events) - 1} in order"))
    for t in types:
        if not (type(t) is str and t in EVENT_KIND):
            out.append((K_SEQ, f"{tag}: unexpected event type {t!r}"))
            break
    exp_types = [e["type"] for e in expected]
    for type_name, kind in EVENT_KIND.items():
        have = sum(1 for t in types if type(t) is str and t == type_name)
        want = exp_types.count(type_name)
        if have != want:
            out.append((kind, f"{tag}: {type_name} appears {have} time(s), expected {want}"))
            continue
        if want == 0:
            continue
        got_at, want_at = types.index(type_name), exp_types.index(type_name)
        if got_at != want_at:
            where = "last" if type_name == "finalWin" else f"event {want_at}"
            out.append((kind, f"{tag}: {type_name} is event {got_at} of {len(events)}, expected {where}"))
        got, want_event = events[got_at], expected[want_at]
        if got.keys() != want_event.keys():
            extra = sorted(set(got) - set(want_event))
            missing = sorted(set(want_event) - set(got))
            out.append((kind, f"{tag}: {type_name} has unexpected keys {extra} / missing keys {missing}"))
        for key, want_value in want_event.items():
            if key in ("index", "type") or key not in got:
                continue
            if not strict_eq(got[key], want_value):
                out.append((kind, f"{tag}: {type_name}.{key} is {got[key]!r}, re-derived {want_value!r}"))
        if type_name == "finalWin" and "amount" in got and not strict_eq(got["amount"], payout_multiplier):
            out.append((kind, f"{tag}: finalWin.amount {got['amount']!r} != payoutMultiplier {payout_multiplier!r}"))
    if not out:
        out.append((K_SEQ, f"{tag}: events differ from the re-derived events in a way the checker could not classify"))
    return out


def check_book_line(ctx: ModeContext, row: int, line: bytes):
    """Check one line of a books file. `row` is 0-based. Returns None if clean, else [(kind, message)]."""
    position_id = row + 1
    in_lut = row < len(ctx.lut_ids)
    try:
        book = json.loads(line, parse_float=FloatLiteral, parse_constant=_bad_constant)
    except ValueError as err:
        return [(K_STRUCT, f"line {position_id}: not valid JSON ({err})")]
    if type(book) is not dict:
        return [(K_STRUCT, f"line {position_id}: book is not a JSON object")]
    if len(book) != 3 or "id" not in book or "events" not in book or "payoutMultiplier" not in book:
        return [(K_STRUCT, f"line {position_id}: keys are {sorted(book)}, expected exactly events, id, payoutMultiplier")]
    book_id, events, payout_multiplier = book["id"], book["events"], book["payoutMultiplier"]
    out = []
    if type(book_id) is not int:
        out.append((K_STRUCT, f"line {position_id}: id is {book_id!r}, not an integer"))
    if type(payout_multiplier) is not int:
        out.append((K_STRUCT, f"line {position_id}: payoutMultiplier is {payout_multiplier!r}, not an integer"))
    if type(events) is not list:
        out.append((K_STRUCT, f"line {position_id}: events is not a list"))
        return out
    lut_id = ctx.lut_ids[row] if in_lut else None
    if not strict_eq(book_id, lut_id):
        out.append((K_ID, f"line {position_id}: book id is {book_id!r}, lookup table row has id {lut_id!r}"))
    lut_payout = ctx.lut_payouts[row] if in_lut else None
    if not strict_eq(payout_multiplier, lut_payout):
        out.append((K_PAY, f"id {position_id}: book payoutMultiplier {payout_multiplier!r}, lookup payout {lut_payout!r}"))
    if position_id > ctx.game.outcomes:
        out.append((K_ID, f"line {position_id}: more books than outcomes ({ctx.game.outcomes})"))
        return out

    expected, payout, keys = ctx.expected(position_id)
    if b"true" in line or b"false" in line:  # Python: True == 1, so compare types too
        same = strict_eq(events, expected)
    else:
        same = events == expected
    if not same:
        out.extend(diagnose_events(position_id, events, expected, payout_multiplier))
    else:
        if type(payout_multiplier) is int and payout_multiplier != payout:
            out.append((K_FINAL, f"id {position_id}: finalWin.amount {payout} != payoutMultiplier {payout_multiplier}"))
        if line.count(b":") != keys:
            out.append((K_STRUCT, f"id {position_id}: {line.count(b':')} keys in the raw line, expected {keys} (duplicate keys?)"))
    return out or None


def mutation_self_test(ctx: ModeContext, check: Check) -> None:
    """Feed deliberately broken books to check_book_line and require each to be rejected for the right reason.

    Uses books generated in memory from the specification, so this needs no published file.
    """
    saved = ctx.lut_ids, ctx.lut_payouts
    win_id = next(i for i in range(1, 2000) if ctx.payout(i) > 0 and len(ctx.expected(i)[0][-3]["wins"]) >= 1)
    lose_id = next(i for i in range(1, 200000) if ctx.payout(i) == 0)
    # a winning id whose dial multiplier is 1 is fine; we also want one with multiplier > 1
    big_id = next(i for i in range(6 * 64000 + 1, 6 * 64000 + 2000) if ctx.payout(i) > 0)
    top = max(win_id, lose_id, big_id)
    ctx.lut_ids = list(range(1, top + 1))
    ctx.lut_payouts = [ctx.payout(i) for i in ctx.lut_ids]

    def book(book_id):
        events, payout, _ = ctx.expected(book_id)
        return json.loads(json.dumps({"id": book_id, "payoutMultiplier": payout, "events": events}))

    def ev(b, type_name):
        return next(e for e in b["events"] if e["type"] == type_name)

    def run(book_id, b=None, raw=None):
        line = raw if raw is not None else json.dumps(b, separators=(",", ":")).encode()
        result = check_book_line(ctx, book_id - 1, line + b"\n")
        return {kind for kind, _ in result} if result else set()

    cases = []  # (description, book id, mutate(book) or None, raw transform or None, expected kind)

    def obj(desc, book_id, mutate, kind):
        cases.append((desc, book_id, mutate, None, kind))

    def raw(desc, book_id, transform, kind):
        cases.append((desc, book_id, None, transform, kind))

    def set_(type_name, key, value):
        def m(b):
            ev(b, type_name)[key] = value(ev(b, type_name)[key]) if callable(value) else value
        return m

    for bid in (win_id, lose_id, big_id):
        obj("stop shifted", bid, lambda b: ev(b, "reveal")["stops"].__setitem__(0, (ev(b, "reveal")["stops"][0] + 1) % 40), K_REVEAL)
        obj("dialStop changed", bid, set_("reveal", "dialStop", lambda v: (v + 1) % 15), K_REVEAL)
        obj("dialMultiplier changed", bid, set_("reveal", "dialMultiplier", lambda v: v + 1), K_REVEAL)
        obj("board cell changed", bid, lambda b: ev(b, "reveal")["board"][2].__setitem__(1, "H1" if ev(b, "reveal")["board"][2][1] != "H1" else "H2"), K_REVEAL)
        obj("board transposed to [row][reel]", bid, lambda b: ev(b, "reveal").__setitem__("board", [list(r) for r in zip(*ev(b, "reveal")["board"])]), K_REVEAL)
        obj("reveal mode changed", bid, set_("reveal", "mode", "bonus"), K_REVEAL)
        obj("reveal extra key", bid, lambda b: ev(b, "reveal").__setitem__("seed", 7), K_REVEAL)
        obj("reveal missing key", bid, lambda b: ev(b, "reveal").pop("stops"), K_REVEAL)
        obj("reveal not first", bid, lambda b: b["events"].reverse(), K_REVEAL)
        obj("finalWin amount changed", bid, set_("finalWin", "amount", lambda v: v + 10), K_FINAL)
        obj("finalWin missing", bid, lambda b: b["events"].pop(), K_FINAL)
        obj("event after finalWin", bid, lambda b: b["events"].append({"index": len(b["events"]), "type": "reveal"}), K_REVEAL)
        obj("unknown event type", bid, lambda b: b["events"].insert(1, {"index": 1, "type": "gamble"}), K_SEQ)
        obj("index not sequential", bid, lambda b: b["events"][-1].__setitem__("index", 9), K_SEQ)
        obj("index as string", bid, lambda b: b["events"][0].__setitem__("index", "0"), K_SEQ)
        obj("payoutMultiplier changed", bid, lambda b: b.__setitem__("payoutMultiplier", b["payoutMultiplier"] + 10), K_PAY)
        obj("payoutMultiplier changed (finalWin check)", bid, lambda b: b.__setitem__("payoutMultiplier", b["payoutMultiplier"] + 10), K_FINAL)
        obj("id changed", bid, lambda b: b.__setitem__("id", b["id"] + 1), K_ID)
        obj("id as string", bid, lambda b: b.__setitem__("id", str(b["id"])), K_STRUCT)
        obj("extra top-level key", bid, lambda b: b.__setitem__("mode", ctx.mode), K_STRUCT)
        obj("events missing", bid, lambda b: b.pop("events"), K_STRUCT)
        obj("events not a list", bid, lambda b: b.__setitem__("events", {"0": b["events"][0]}), K_STRUCT)
        obj("payoutMultiplier as float", bid, lambda b: b.__setitem__("payoutMultiplier", float(b["payoutMultiplier"])), K_STRUCT)
        raw("float literal in finalWin", bid, lambda s: re.sub(rb'"finalWin","amount":(\d+)', rb'"finalWin","amount":\1.0', s), K_FINAL)
        raw("duplicate key", bid, lambda s: s.replace(b'{"id":', b'{"id":0,"id":', 1), K_STRUCT)
        raw("truncated line", bid, lambda s: s[:-5], K_STRUCT)
        if ctx.wild_reels:
            obj("keyUnlock removed", bid, lambda b: b["events"].remove(ev(b, "keyUnlock")), K_KEY)
            obj("keyUnlock wrong reel", bid, set_("keyUnlock", "reels", [0]), K_KEY)
            obj("keyUnlock board not transformed", bid, lambda b: ev(b, "keyUnlock").__setitem__("board", ev(b, "reveal")["board"]), K_KEY)
            obj("keyUnlock board cell changed", bid, lambda b: ev(b, "keyUnlock")["board"][0].__setitem__(0, "W" if ev(b, "keyUnlock")["board"][0][0] != "W" else "L4"), K_KEY)
            obj("keyUnlock after lineWins", bid, lambda b: b["events"].insert(len(b["events"]) - 1, b["events"].pop(1)), K_KEY)
        else:
            obj("keyUnlock in base mode", bid, lambda b: b["events"].insert(1, {"index": 1, "type": "keyUnlock", "reels": [1], "board": ev(b, "reveal")["board"]}), K_KEY)
    for bid in (win_id, big_id):
        obj("line amount changed", bid, lambda b: ev(b, "lineWins")["wins"][0].__setitem__("amount", ev(b, "lineWins")["wins"][0]["amount"] + 10), K_LINES)
        obj("line symbol changed", bid, lambda b: ev(b, "lineWins")["wins"][0].__setitem__("symbol", "W" if ev(b, "lineWins")["wins"][0]["symbol"] != "W" else "L4"), K_LINES)
        obj("line number 0-based", bid, lambda b: ev(b, "lineWins")["wins"][0].__setitem__("line", ev(b, "lineWins")["wins"][0]["line"] - 1), K_LINES)
        obj("positions as [row, reel]", bid, lambda b: ev(b, "lineWins")["wins"][0].__setitem__("positions", [[p[1], p[0]] for p in ev(b, "lineWins")["wins"][0]["positions"]] if ev(b, "lineWins")["wins"][0]["line"] > 3 else [[9, 9]] * 3), K_LINES)
        obj("win dropped", bid, lambda b: ev(b, "lineWins")["wins"].pop(), K_LINES)
        obj("win duplicated", bid, lambda b: ev(b, "lineWins")["wins"].append(ev(b, "lineWins")["wins"][0]), K_LINES)
        obj("lineTotal changed", bid, set_("lineWins", "lineTotal", lambda v: v + 10), K_LINES)
        obj("lineWins removed", bid, lambda b: b["events"].remove(ev(b, "lineWins")), K_LINES)
        obj("win extra key", bid, lambda b: ev(b, "lineWins")["wins"][0].__setitem__("mult", 1), K_LINES)
        obj("dial multiplier changed", bid, set_("dial", "multiplier", lambda v: v + 1), K_DIAL)
        obj("dial amount changed", bid, set_("dial", "amount", lambda v: v + 10), K_DIAL)
        obj("dial lineTotal changed", bid, set_("dial", "lineTotal", lambda v: v + 10), K_DIAL)
        obj("dial removed", bid, lambda b: b["events"].remove(ev(b, "dial")), K_DIAL)
        obj("finalWin before dial", bid, lambda b: b["events"].insert(len(b["events"]) - 2, b["events"].pop()), K_FINAL)
        raw("boolean for a 1", bid, lambda s: s.replace(b'"dialMultiplier":1,', b'"dialMultiplier":true,') if b'"dialMultiplier":1,' in s else s.replace(b'"index":1,', b'"index":true,'), K_REVEAL if ctx.game.dial[(bid - 1) // 64000] == 1 else K_SEQ)
    obj("lineWins on a losing round", lose_id, lambda b: b["events"].insert(len(b["events"]) - 1, {"index": len(b["events"]) - 1, "type": "lineWins", "lineTotal": 0, "wins": []}), K_LINES)
    obj("dial on a losing round", lose_id, lambda b: b["events"].insert(len(b["events"]) - 1, {"index": len(b["events"]) - 1, "type": "dial", "multiplier": 1, "lineTotal": 0, "amount": 0}), K_DIAL)

    try:
        for bid in (win_id, lose_id, big_id):
            clean = run(bid, book(bid))
            if clean:
                check.fail(f"self-test: the unmodified re-derived book {bid} was rejected ({sorted(clean)})")
        for desc, bid, mutate, transform, kind in cases:
            b = book(bid)
            if mutate is not None:
                mutate(b)
                kinds = run(bid, b)
            else:
                original = json.dumps(b, separators=(",", ":")).encode()
                changed = transform(original)
                if changed == original:
                    check.fail(f"self-test '{desc}' on id {bid} did not change the book")
                    continue
                kinds = run(bid, raw=changed)
            if kind not in kinds:
                check.fail(f"self-test '{desc}' on id {bid} was not caught as '{kind}' (got {sorted(kinds)})")
    finally:
        ctx.lut_ids, ctx.lut_payouts = saved
    check.ok(
        f"{len(cases)} deliberately broken books (built from ids {win_id}, {lose_id}, {big_id}) were each rejected "
        "under the expected check, and the 3 unbroken ones accepted."
    )


# --------------------------------------------------------------------------
# Steps
# --------------------------------------------------------------------------
def load_spec(reports) -> tuple[Game, dict]:
    summary = json.loads(SUMMARY.read_text(encoding="utf-8"))
    model = summary["model"]
    problems = []

    def expect(label, got, want):
        if got != want:
            problems.append(f"{label} is {got!r}, DESIGN.md says {want!r}")

    expect("number of reels", len(model["reels"]), SPEC_REELS)
    for i, strip in enumerate(model["reels"], start=1):
        expect(f"reel {i} length", len(strip), SPEC_REEL_STOPS)
        unknown = sorted(set(strip) - set(model["symbols"]))
        expect(f"reel {i} unknown symbols", unknown, [])
    expect("dial", model["dial"], SPEC_DIAL)
    expect("dial mean", Fraction(sum(model["dial"]), len(model["dial"])), SPEC_DIAL_MEAN)
    expect("lines", model["lines"], SPEC_LINES)
    expect("symbols", model["symbols"], list(SPEC_PAY_X))
    spec_pay = {s: Fraction(v) * 100 for s, v in SPEC_PAY_X.items()}
    expect("paytable (hundredths)", {s: Fraction(v) for s, v in model["paytable"].items()}, spec_pay)
    for s, v in model["paytable"].items():
        if type(v) is not int:
            problems.append(f"paytable {s} is {v!r}, not an integer number of hundredths")
    expect("outcomesPerMode", model["outcomesPerMode"], SPEC_OUTCOMES)
    expect("40*40*40*15", SPEC_REEL_STOPS ** SPEC_REELS * len(SPEC_DIAL), SPEC_OUTCOMES)
    expect("mode names", sorted(summary["modes"]), sorted(SPEC_MODES))
    for mode, spec in SPEC_MODES.items():
        got = summary["modes"].get(mode, {})
        expect(f"{mode} cost", got.get("cost"), spec["cost"])
        expect(f"{mode} wildReels", got.get("wildReels"), spec["wildReels"])

    for report in reports.values():
        c = report.check("Model data matches DESIGN.md section 2")
        for p in problems:
            c.fail(p)
        c.ok(
            f"3 reels of {SPEC_REEL_STOPS} stops, dial {SPEC_DIAL} (mean {SPEC_DIAL_MEAN}), 5 lines, 9-symbol paytable, "
            f"{fnum(SPEC_OUTCOMES)} outcomes, base 1x / key 10x with reel 2 wild all agree between summary.json and DESIGN.md."
        )
    return Game(model), summary


def check_index(reports, summary) -> dict:
    """index.json against docs/rgs_docs/data_format.md and DESIGN.md section 3. Returns {mode: entry}."""
    path = PUBLISH / "index.json"
    problems = {mode: [] for mode in reports}
    general = []
    entries = {}
    raw_text = ""
    try:
        raw_text = path.read_text(encoding="utf-8")
        index = json.loads(raw_text)
    except (OSError, ValueError) as err:
        general.append(f"index.json cannot be read as JSON: {err}")
        index = None
    if index is not None:
        if type(index) is not dict or list(index) != ["modes"]:
            general.append(f"top level must be an object with the single key 'modes', found {list(index) if type(index) is dict else type(index).__name__}")
        modes = index.get("modes") if type(index) is dict else None
        if type(modes) is not list or not modes:
            general.append("'modes' must be a non-empty list")
            modes = []
        names = []
        for i, entry in enumerate(modes):
            if type(entry) is not dict:
                general.append(f"modes[{i}] is not an object")
                continue
            if sorted(entry) != ["cost", "events", "name", "weights"]:
                general.append(f"modes[{i}] has keys {sorted(entry)}, expected exactly cost, events, name, weights")
            name = entry.get("name")
            names.append(name)
            if type(name) is not str:
                general.append(f"modes[{i}].name is not a string")
                continue
            if name not in problems:
                general.append(f"modes[{i}].name '{name}' is not a mode of the game ({sorted(problems)})")
                continue
            entries[name] = entry
            p = problems[name]
            cost = entry.get("cost")
            if type(cost) not in (int, float) or not cost > 0:
                p.append(f"cost {cost!r} is not a positive number")
            elif cost != SPEC_MODES[name]["cost"] or cost != summary["modes"][name]["cost"]:
                p.append(f"cost {cost!r} differs from DESIGN.md ({SPEC_MODES[name]['cost']}) or summary.json ({summary['modes'][name]['cost']})")
            for key, want in (("events", f"books_{name}.jsonl.zst"), ("weights", f"lookUpTable_{name}_0.csv")):
                value = entry.get(key)
                if type(value) is not str:
                    p.append(f"{key} is not a string")
                    continue
                if value != want:
                    p.append(f"{key} is '{value}', expected '{want}'")
                target = PUBLISH / value
                if "/" in value or "\\" in value or not target.is_file() or target.stat().st_size == 0:
                    p.append(f"{key} file '{value}' does not exist in publish/ or is empty")
        if len(set(map(str, names))) != len(names):
            general.append(f"duplicate mode names {names}")
        for mode in problems:
            if mode not in entries:
                problems[mode].append("mode is missing from index.json")
    referenced = {"index.json"} | {e.get(k) for e in entries.values() for k in ("events", "weights")}
    others = sorted(p.name for p in PUBLISH.iterdir() if p.name not in referenced)
    for mode, report in reports.items():
        c = report.check("index.json format and file names")
        for p in general + problems[mode]:
            c.fail(p)
        entry = entries.get(mode, {})
        cost_text = re.search(r'"name"\s*:\s*"%s"\s*,\s*"cost"\s*:\s*([^,\s]+)' % re.escape(mode), raw_text)
        c.ok(
            f"index.json is {{modes: [...]}} with name '{mode}', cost {cost_text.group(1) if cost_text else entry.get('cost')}, "
            f"events '{entry.get('events')}', weights '{entry.get('weights')}'; both files exist"
            + (f"; publish/ also holds {others}." if others else "; publish/ holds nothing else.")
        )
    return entries


def load_lookup(report: ModeReport, path: Path, ctx: ModeContext):
    """Parse and check a lookup table. Returns (ids, weights, payouts) with None for unreadable rows."""
    c_fmt = report.check("Lookup table: rows are id,weight,payout unsigned integers")
    c_ids = report.check("Lookup table: ids 1..N in order, N = outcomes")
    c_wt = report.check("Lookup table: every weight is 1")
    c_pay = report.check("Lookup table: payouts are multiples of 10, at least 10 when non-zero")
    raw = path.read_bytes()
    lines = raw.split(b"\n")
    final_newline = lines[-1] == b""
    if final_newline:
        lines.pop()
    row_re = re.compile(rb"(0|[1-9][0-9]*),(0|[1-9][0-9]*),(0|[1-9][0-9]*)")
    ids, weights, payouts = [], [], []
    for row, line in enumerate(lines, start=1):
        m = row_re.fullmatch(line)
        if m is None:
            c_fmt.fail(f"row {row}: {line[:60]!r} is not three unsigned integers separated by commas")
            ids.append(None), weights.append(None), payouts.append(None)
            continue
        book_id, weight, payout = int(m.group(1)), int(m.group(2)), int(m.group(3))
        if book_id > UINT64_MAX or weight > UINT64_MAX or payout > UINT64_MAX:
            c_fmt.fail(f"row {row} (id {book_id}): a value does not fit in uint64")
        if book_id != row:
            c_ids.fail(f"row {row} has id {book_id}, expected {row}")
        if weight != 1:
            c_wt.fail(f"id {book_id}: weight is {weight}, expected 1")
        if payout % LIMIT_PAYOUT_STEP != 0 or (payout != 0 and payout < 10):
            c_pay.fail(f"id {book_id}: payout {payout} is not a multiple of 10 that is 0 or at least 10")
        ids.append(book_id), weights.append(weight), payouts.append(payout)
    if len(lines) != ctx.game.outcomes:
        c_ids.fail(f"{fnum(len(lines))} rows, expected {fnum(ctx.game.outcomes)} (outcomesPerMode)")
    good = [p for p in payouts if p is not None]
    nonzero = [p for p in good if p > 0]
    c_fmt.ok(
        f"All {fnum(len(lines))} rows of {path.name} are three comma-separated unsigned integers (no header, no signs, "
        f"no decimals, no blank lines, final newline {'present' if final_newline else 'absent'})."
    )
    c_ids.ok(f"{fnum(len(lines))} rows with ids 1 to {fnum(len(lines))} in order and none missing; outcomesPerMode is {fnum(ctx.game.outcomes)}.")
    c_wt.ok(f"All {fnum(len(lines))} weights are 1 (total weight {fnum(sum(w for w in weights if w is not None))}).")
    c_pay.ok(
        f"All {fnum(len(good))} payouts are multiples of 10; the {fnum(len(nonzero))} non-zero ones range from "
        f"{min(nonzero) if nonzero else 0} to {fnum(max(nonzero) if nonzero else 0)} (hundredths of the base bet)."
    )
    return ids, weights, payouts


def check_rederived_payouts(report: ModeReport, ctx: ModeContext) -> None:
    c = report.check("Re-derived payout of every id equals the lookup payout")
    for row, lut_payout in enumerate(ctx.lut_payouts):
        book_id = row + 1
        if book_id > ctx.game.outcomes:
            break
        mine = ctx.payout(book_id)
        if mine != lut_payout:
            c.fail(f"id {book_id}: rules give {mine}, lookup table says {lut_payout}")
    n = min(len(ctx.lut_payouts), ctx.game.outcomes)
    c.ok(
        f"For all {fnum(n)} ids, stops and dial from the id formula, the board from the strips"
        + (f", reel {ctx.wild_reels[0] + 1} turned wild" if ctx.wild_reels else "")
        + ", five lines and the dial give exactly the lookup payout."
    )


def iter_zst_lines(path: Path, info: dict):
    """Yield the lines of a .zst file (without the newline).

    Reads exactly one zstd frame. Stake's own reader stops at the end of the first frame, so a file
    with more frames, trailing bytes or an unfinished frame is reported in info["problems"].
    """
    info["problems"] = []
    info["bytes"] = 0
    decompressor = zstandard.ZstdDecompressor().decompressobj()
    pending = b""
    with open(path, "rb") as handle:
        while True:
            chunk = handle.read(1 << 20)
            if not chunk:
                break
            if decompressor.eof:
                info["problems"].append("there is data after the end of the first zstd frame")
                break
            data = decompressor.decompress(chunk)
            info["bytes"] += len(data)
            if decompressor.eof and decompressor.unused_data:
                info["problems"].append("there is data after the end of the first zstd frame")
            if data:
                lines = (pending + data).split(b"\n")
                pending = lines.pop()
                yield from lines
    if not decompressor.eof:
        info["problems"].append("the zstd frame is incomplete (file truncated?)")
    info["final_newline"] = pending == b""
    if pending:
        yield pending


def check_books(report: ModeReport, path: Path, ctx: ModeContext) -> int:
    checks = {kind: report.check(kind) for kind in BOOK_KINDS}
    wanted = {case["id"]: case for case in HAND_CASES[ctx.mode]}
    seen = {}
    rows = 0
    winning_books = 0
    event_count = 0
    container = {}
    try:
        for line in iter_zst_lines(path, container):
            if not line.strip():
                checks[K_STRUCT].fail(f"blank line after book {rows}")
                continue
            result = check_book_line(ctx, rows, line)
            rows += 1
            if result is not None:
                for kind in {kind for kind, _ in result}:
                    checks[kind].fail(next(msg for k, msg in result if k == kind))
            if rows in wanted:
                seen[rows] = line
    except (zstandard.ZstdError, OSError) as err:
        checks[K_STRUCT].fail(f"{path.name} cannot be decompressed after book {rows}: {err}")
    for problem in container.get("problems", []):
        checks[K_STRUCT].fail(f"{path.name}: {problem}")
    if rows != len(ctx.lut_ids):
        checks[K_ID].fail(f"{fnum(rows)} books but {fnum(len(ctx.lut_ids))} lookup rows")

    # hand-worked cases against the published book and lookup row
    c_hand = report.check("Hand-worked cases match the published files")
    for book_id, case in wanted.items():
        if book_id not in seen:
            c_hand.fail(f"id {book_id}: no such book in {path.name}")
            continue
        book = json.loads(seen[book_id])
        events = {e.get("type"): e for e in book.get("events", []) if type(e) is dict}
        reveal = events.get("reveal", {})
        got_wins = [(w.get("line"), w.get("symbol"), w.get("amount")) for w in events.get("lineWins", {}).get("wins", [])]
        lut_payout = ctx.lut_payouts[book_id - 1] if book_id <= len(ctx.lut_payouts) else None
        comparisons = [
            ("lookup payout", lut_payout, case["payout"]),
            ("payoutMultiplier", book.get("payoutMultiplier"), case["payout"]),
            ("reveal.stops", reveal.get("stops"), case["stops"]),
            ("reveal.dialStop", reveal.get("dialStop"), case["dialStop"]),
            ("reveal.dialMultiplier", reveal.get("dialMultiplier"), case["mult"]),
            ("reveal.board", reveal.get("board"), case["landed"]),
            ("line wins", got_wins, case["wins"]),
            ("finalWin.amount", events.get("finalWin", {}).get("amount"), case["payout"]),
        ]
        if "final" in case:
            comparisons.append(("keyUnlock.board", events.get("keyUnlock", {}).get("board"), case["final"]))
        for label, got, want in comparisons:
            if got != want:
                c_hand.fail(f"id {book_id}: published {label} is {got}, worked by hand as {want}")
    c_hand.ok(
        f"{len(wanted)} books worked by hand (ids {', '.join(str(i) for i in wanted)}) match the published boards, "
        "line wins, payoutMultiplier and lookup payout."
    )

    for payout in ctx.lut_payouts[:rows]:
        if payout:
            winning_books += 1
    losing = rows - winning_books
    mode_note = "exactly one per book, right after reveal" if ctx.wild_reels else "absent from every book, as required outside key mode"
    checks[K_STRUCT].ok(
        f"{path.name} is one complete zstd frame of {fnum(container.get('bytes', 0))} bytes; all {fnum(rows)} lines parse and each book "
        "has exactly id (int), events (list), payoutMultiplier (int)."
    )
    checks[K_ID].ok(f"{fnum(rows)} books and {fnum(len(ctx.lut_ids))} lookup rows; book ids equal lookup ids on every row.")
    checks[K_PAY].ok(f"payoutMultiplier equals the lookup payout for all {fnum(rows)} ids.")
    checks[K_REVEAL].ok(f"reveal is event 0 of all {fnum(rows)} books with mode '{ctx.mode}' and the stops, dialStop, dialMultiplier and landed board re-derived from the id.")
    checks[K_KEY].ok(f"keyUnlock is {mode_note}" + (f", with reels {ctx.wild_reels} and the board after reel {ctx.wild_reels[0] + 1} turns wild, in all {fnum(rows)} books." if ctx.wild_reels else f" ({fnum(rows)} books)."))
    checks[K_LINES].ok(f"lineWins is present in the {fnum(winning_books)} winning books only, with every line, symbol, positions, amount and lineTotal as re-derived; absent from the {fnum(losing)} losing books.")
    checks[K_DIAL].ok(f"dial is present in the {fnum(winning_books)} winning books only, with multiplier, lineTotal and amount = lineTotal x multiplier as re-derived.")
    checks[K_FINAL].ok(f"finalWin is the last event of all {fnum(rows)} books and its amount equals payoutMultiplier and the re-derived payout.")
    checks[K_SEQ].ok(f"Event indexes run 0,1,2,... in all {fnum(rows)} books; only reveal, keyUnlock, lineWins, dial, finalWin occur, in that order, with no unexpected keys.")
    return rows


def exact_statistics(report: ModeReport, ctx: ModeContext, weights, payouts) -> dict:
    rows = [(w, p) for w, p in zip(weights, payouts) if w is not None and p is not None]
    total_weight = sum(w for w, _ in rows)
    cost = Fraction(str(ctx.cost))
    s1 = sum(w * p for w, p in rows)
    s2 = sum(w * p * p for w, p in rows)
    dist = Counter()
    for w, p in rows:
        dist[p] += w
    winning = total_weight - dist.get(0, 0)
    mean_x = Fraction(s1, 100 * total_weight)  # mean payout in base bets
    rtp = mean_x / cost
    variance_x = Fraction(s2, 10_000 * total_weight) - mean_x ** 2
    std_x = math.sqrt(variance_x)
    std = std_x / float(cost)  # Stake's convention: standard deviation in units of the mode's cost
    top = max(dist)
    stats = {
        "totalWeight": total_weight, "totalPayout": s1, "rtp": rtp, "hitRate": Fraction(winning, total_weight),
        "winning": winning, "varianceX": variance_x, "stdX": std_x, "std": std, "top": top,
        "topBooks": dist[top], "distinct": len(dist), "dist": dict(sorted(dist.items())), "cost": cost,
    }
    report.check("Exact statistics from the lookup table").ok(
        f"RTP {frac_str(rtp)} = {float(rtp):.6%}; hit rate {fnum(winning)}/{fnum(total_weight)} = {float(stats['hitRate']):.6%}; "
        f"standard deviation {std:.6f} x cost ({std_x:.6f} base bets); top win {top / 100:,g}x paid by {dist[top]} book(s); "
        f"{len(dist)} distinct payouts."
    )
    return stats


def closed_form(game: Game, ctx: ModeContext):
    """RTP from symbol counts alone.

    Each line reads one position per reel. A stop is uniform over the strip, so the symbol at any one
    row of a reel is uniform over the strip's entries: P(symbol on reel r) = count_r(symbol) / length_r.
    Reels are independent, so for a non-wild symbol X
        P(line pays X) = prod_r P(reel r shows X or W) - prod_r P(reel r shows W)
    (all three in {X, W} but not all wild), and P(line pays W) = prod_r P(reel r shows W).
    Expectation is linear, so the five lines add; the dial is independent of the reels, so it multiplies
    by its mean. RTP = lines x mean(dial) x sum_X pay(X) P(line pays X) / (100 x cost).
    A wild reel shows W with probability 1.
    """
    probs = []
    counts = []
    for reel, strip in enumerate(game.reels):
        if reel in ctx.wild_reels:
            count = Counter({SPEC_WILD: len(strip)})
        else:
            count = Counter(strip)
        counts.append(count)
        probs.append({s: Fraction(count[s], len(strip)) for s in game.symbols})
    all_wild = Fraction(1)
    all_wild_ways = 1
    for p, c in zip(probs, counts):
        all_wild *= p[SPEC_WILD]
        all_wild_ways *= c[SPEC_WILD]
    line_mean = Fraction(0)
    ways = {}
    for symbol in game.symbols:
        if symbol == SPEC_WILD:
            p_line, w = all_wild, all_wild_ways
        else:
            p_line, w = Fraction(1), 1
            for p, c in zip(probs, counts):
                p_line *= p[symbol] + p[SPEC_WILD]
                w *= c[symbol] + c[SPEC_WILD]
            p_line -= all_wild
            w -= all_wild_ways
        ways[symbol] = w
        line_mean += game.pay[symbol] * p_line
    dial_mean = Fraction(sum(game.dial), len(game.dial))
    rtp = len(game.lines) * dial_mean * line_mean / (100 * Fraction(str(ctx.cost)))
    return rtp, ways, line_mean, dial_mean


def round_half_away(value: Fraction, places: int) -> Fraction:
    scale = 10 ** places
    return Fraction(math.floor(value * scale + Fraction(1, 2)), scale)


def check_limits(reports, stats) -> None:
    rtps = {m: s["rtp"] for m, s in stats.items()}
    spread = max(rtps.values()) - min(rtps.values())
    cheapest = min(s["cost"] for s in stats.values())
    base_stds = {m: s["std"] for m, s in stats.items() if s["cost"] == 1}
    for mode, report in reports.items():
        s = stats[mode]
        rounded = round_half_away(s["rtp"], 4)
        c = report.check("Limit: RTP (rounded to 4 dp) within 96.00% to 96.70%")
        if not LIMIT_RTP_MIN <= rounded <= LIMIT_RTP_MAX:
            c.fail(f"RTP {frac_str(s['rtp'])} rounds to {float(rounded):.4f}, outside 0.9600 to 0.9670")
        c.ok(f"RTP {frac_str(s['rtp'])} rounds to {float(rounded):.4f}, inside 0.9600 to 0.9670.")

        c = report.check("Limit: RTP spread between modes at most 0.5%")
        if spread > LIMIT_RTP_SPREAD:
            c.fail(f"spread is {float(spread):.6f} ({', '.join(f'{m} {frac_str(r)}' for m, r in rtps.items())}), limit 0.005")
        c.ok(f"Spread is {float(spread):.4%} ({', '.join(f'{m} {frac_str(r)}' for m, r in rtps.items())}); limit 0.5%.")

        c = report.check("Limit: cheapest mode costs exactly 1x")
        if cheapest != 1:
            c.fail(f"cheapest mode costs {cheapest}x")
        costs_text = ", ".join("%s %sx" % (m, st["cost"]) for m, st in stats.items())
        c.ok(f"Costs are {costs_text}; the cheapest is {cheapest}x.")

        c = report.check("Limit: base game standard deviation at least 0.6")
        if not base_stds or min(base_stds.values()) < LIMIT_BASE_STD_MIN:
            c.fail(f"base standard deviation {base_stds} is below {LIMIT_BASE_STD_MIN} or there is no 1x mode")
        c.ok(f"Standard deviation of the 1x mode is {min(base_stds.values()) if base_stds else float('nan'):.4f}; minimum 0.6.")

        c = report.check("Limit: mode cost at most 50,000x and top win at most 1,000,000x")
        if s["cost"] > LIMIT_COST_MAX:
            c.fail(f"cost {s['cost']}x exceeds {LIMIT_COST_MAX:,}x")
        if Fraction(s["top"], 100) > LIMIT_TOP_WIN_MAX_X:
            c.fail(f"top win {s['top'] / 100:,g}x exceeds {LIMIT_TOP_WIN_MAX_X:,}x")
        c.ok(f"Cost {s['cost']}x (limit 50,000x); top win {s['top'] / 100:,g}x (limit 1,000,000x).")

        c = report.check("Limit: payouts in 0.10x steps")
        bad = [p for p in s["dist"] if p % LIMIT_PAYOUT_STEP]
        if bad:
            c.fail(f"payout {bad[0]} is not a multiple of 10 ({len(bad)} such distinct values)")
        positive = sorted(p for p in s["dist"] if p > 0)
        c.ok(f"All {len(s['dist'])} distinct payouts are integer multiples of 10; smallest win {positive[0] if positive else 0} (= {positive[0] / 100 if positive else 0:g}x).")

        c = report.check("Limit: non-zero hit rate better than 1 in 20")
        if not s["hitRate"] > LIMIT_HIT_RATE_MIN:
            c.fail(f"hit rate {float(s['hitRate']):.6f} is not better than 1 in 20")
        c.ok(f"{fnum(s['winning'])} of {fnum(s['totalWeight'])} books win: 1 in {float(1 / s['hitRate']):.3f}; limit 1 in 20.")

        c = report.check("Limit: top win more frequent than 1 in 10,000,000")
        top_freq = Fraction(s["topBooks"], s["totalWeight"])
        if not top_freq > LIMIT_TOP_WIN_FREQ_MIN:
            c.fail(f"top win frequency {frac_str(top_freq)} is not better than 1 in 10,000,000")
        c.ok(f"Top win {s['top'] / 100:,g}x is paid by {s['topBooks']} of {fnum(s['totalWeight'])} books: 1 in {float(1 / top_freq):,.0f}; limit 1 in 10,000,000.")


def compare_with_javascript(report: ModeReport, ctx: ModeContext, stats: dict, summary: dict, cf_ways: dict, cf_rtp: Fraction, index_entry: dict) -> None:
    claims = summary["modes"][ctx.mode]
    js = claims.get("stats", {})
    c = report.check("Statistics match summary.json (JavaScript claims)")
    exact = {
        "mode": ctx.mode, "cost": ctx.cost, "books": stats["totalWeight"], "totalPayout": stats["totalPayout"],
        "rtpFraction": [stats["rtp"].numerator, stats["rtp"].denominator], "winningBooks": stats["winning"],
        "maxWinBooks": stats["topBooks"], "distinctPayouts": stats["distinct"],
    }
    floats = {"rtp": float(stats["rtp"]), "hitRate": float(stats["hitRate"]), "stdDev": stats["std"], "maxWin": stats["top"] / 100}
    for key, mine in exact.items():
        if key not in js:
            c.fail(f"summary.json stats has no '{key}'")
        elif js[key] != mine or type(js[key]) is bool:
            c.fail(f"{key}: JavaScript says {js[key]!r}, Python computes {mine!r}")
    worst = 0.0
    for key, mine in floats.items():
        if key not in js:
            c.fail(f"summary.json stats has no '{key}'")
            continue
        if not close(js[key], mine, 1e-12):
            c.fail(f"{key}: JavaScript says {js[key]!r}, Python computes {mine!r}")
        worst = max(worst, abs(js[key] - mine))
    unknown = sorted(set(js) - set(exact) - set(floats))
    if unknown:
        c.fail(f"summary.json stats has fields this script does not verify: {unknown}")
    c.ok(
        f"All {len(exact) + len(floats)} fields agree: books {fnum(stats['totalWeight'])}, totalPayout {fnum(stats['totalPayout'])}, "
        f"rtp {frac_str(stats['rtp'])}, winningBooks {fnum(stats['winning'])}, stdDev {stats['std']:.12f}, maxWin {stats['top'] / 100:g}x "
        f"x {stats['topBooks']} books, {stats['distinct']} distinct payouts (largest float difference {worst:.1e})."
    )

    c = report.check("Payout distribution matches summary.json")
    mine_dist = [[p, n] for p, n in stats["dist"].items()]
    js_dist = claims.get("distribution")
    if js_dist != mine_dist:
        if type(js_dist) is not list:
            c.fail("summary.json has no distribution array")
        else:
            js_map = {tuple(x)[0]: tuple(x)[1] for x in js_dist if type(x) is list and len(x) == 2}
            diffs = [p for p in sorted(set(js_map) | set(stats["dist"])) if js_map.get(p) != stats["dist"].get(p)]
            c.fail(f"{len(diffs)} payout value(s) differ or the order differs; first: payout {diffs[0] if diffs else '?'} JavaScript {js_map.get(diffs[0]) if diffs else '?'} books, Python {stats['dist'].get(diffs[0]) if diffs else '?'}")
    c.ok(f"All {len(mine_dist)} [payout, books] pairs are identical, from [0, {fnum(stats['dist'].get(0, 0))}] to [{stats['top']}, {stats['topBooks']}].")

    # buckets: lo/hi are multiples of the MODE COST (found by reading the claim, stated in the detail)
    buckets = claims.get("buckets")
    if type(buckets) is list:
        c = report.check("Payout buckets match summary.json")
        cost = stats["cost"]
        total_books = 0
        for b in buckets:
            lo, hi = Fraction(str(b["lo"])), (None if b["hi"] is None else Fraction(str(b["hi"])))
            books = 0
            share = Fraction(0)
            for p, n in stats["dist"].items():
                x = Fraction(p, 100) / cost
                if hi is not None and lo == 0 and hi == 0:
                    inside = p == 0
                elif lo == 0:
                    inside = 0 < x < hi
                elif hi is None:
                    inside = x >= lo
                else:
                    inside = lo <= x < hi
                if inside:
                    books += n
                    share += Fraction(p * n, 100 * stats["totalWeight"]) / cost
            total_books += books
            if b.get("books") != books:
                c.fail(f"bucket '{b.get('label')}': JavaScript says {b.get('books')} books, Python counts {books}")
            elif not close(b.get("probability", -1), books / stats["totalWeight"], 1e-12) or not close(b.get("rtpShare", -1), float(share), 1e-9):
                c.fail(f"bucket '{b.get('label')}': probability/rtpShare {b.get('probability')}/{b.get('rtpShare')} vs Python {books / stats['totalWeight']}/{float(share)}")
        if total_books != stats["totalWeight"]:
            c.fail(f"buckets cover {total_books} books, not {stats['totalWeight']}")
        c.ok(f"All {len(buckets)} buckets (books, probability, rtpShare) agree when lo/hi are read as multiples of the mode cost ({cost}x); they cover all {fnum(total_books)} books.")

    js_cf = claims.get("closedForm")
    if type(js_cf) is dict:
        c = report.check("Closed-form table matches summary.json")
        js_rows = {r.get("symbol"): r for r in js_cf.get("rows", [])}
        for symbol, ways in cf_ways.items():
            row = js_rows.get(symbol)
            if row is None:
                c.fail(f"no closedForm row for {symbol}")
            elif row.get("ways") != ways or row.get("pay") != ctx.game.pay[symbol] or row.get("contribution") != ways * ctx.game.pay[symbol]:
                c.fail(f"{symbol}: JavaScript ways/pay/contribution {row.get('ways')}/{row.get('pay')}/{row.get('contribution')}, Python {ways}/{ctx.game.pay[symbol]}/{ways * ctx.game.pay[symbol]}")
        for key, mine in (("cycle", ctx.combos_per_dial), ("dialSum", sum(ctx.game.dial)), ("lines", len(ctx.game.lines)),
                          ("rtpFraction", [cf_rtp.numerator, cf_rtp.denominator])):
            if js_cf.get(key) != mine:
                c.fail(f"closedForm.{key}: JavaScript {js_cf.get(key)!r}, Python {mine!r}")
        if not close(js_cf.get("rtp", -1), float(cf_rtp), 1e-12):
            c.fail(f"closedForm.rtp: JavaScript {js_cf.get('rtp')!r}, Python {float(cf_rtp)!r}")
        c.ok(f"Ways per symbol out of {fnum(ctx.combos_per_dial)} ({', '.join(f'{s} {w}' for s, w in cf_ways.items())}) and RTP {frac_str(cf_rtp)} agree.")

    c = report.check("sha256 and size of publish files match summary.json")
    files = summary.get("files", {})
    names = ["index.json"] + [index_entry.get(k) for k in ("weights", "events") if index_entry.get(k)]
    shown = []
    for name in names:
        claim = files.get(name)
        path = PUBLISH / name
        if claim is None:
            c.fail(f"summary.json .files has no entry for {name}")
            continue
        if not path.is_file():
            c.fail(f"{name} is missing from publish/")
            continue
        digest, size = sha256_file(path), path.stat().st_size
        if claim.get("sha256") != digest or claim.get("bytes") != size:
            c.fail(f"{name}: summary.json says {claim.get('bytes')} bytes sha256 {claim.get('sha256')}, file is {size} bytes sha256 {digest}")
        shown.append(f"{name} {digest[:12]} ({fnum(size)} bytes)")
    on_disk = sorted(p.name for p in PUBLISH.iterdir())
    if sorted(files) != on_disk:
        c.fail(f"summary.json lists {sorted(files)} but publish/ holds {on_disk}")
    c.ok("sha256 and byte counts agree: " + "; ".join(shown) + ".")


# --------------------------------------------------------------------------
# Part 2: Stake's own code
# --------------------------------------------------------------------------
def run_stake(reports, index_entries, stats, summary) -> dict:
    result = {
        "script": STAKE_SCRIPT, "commit": STAKE_COMMIT, "submissionIssues": [], "riskFailures": [],
        "maxBaseBet": None, "stats": {},
    }
    unmodified = []
    for rel, want in STAKE_FILE_SHA256.items():
        path = STAKE_DIR / rel
        got = sha256_file(path) if path.is_file() else "missing"
        if got != want:
            unmodified.append(f"{rel} sha256 is {got}, the file at commit {STAKE_COMMIT[:12]} is {want}")
    sys.path.insert(0, str(STAKE_DIR))
    captured = io.StringIO()
    caught_warnings = []
    mode_stats = []
    rv = None
    import_error = None
    try:
        import utils.rgs_verification as rv  # Stake's file, unmodified
    except Exception as err:  # noqa: BLE001
        import_error = f"{type(err).__name__}: {err}"

    for mode, report in reports.items():
        c = report.check("Stake: vendored files are unmodified")
        for u in unmodified:
            c.fail(u)
        if import_error:
            c.fail(f"cannot import utils.rgs_verification: {import_error}")
        c.ok(f"rgs_verification.py and distribution_functions.py have the sha256 of StakeEngine/math-sdk commit {STAKE_COMMIT[:12]} and import cleanly.")
    if rv is None:
        return result

    for mode, report in reports.items():
        entry = index_entries.get(mode, {})
        lut_file = str(PUBLISH / str(entry.get("weights", f"lookUpTable_{mode}_0.csv")))
        book_file = str(PUBLISH / str(entry.get("events", f"books_{mode}.jsonl.zst")))
        cost = float(entry.get("cost", SPEC_MODES[mode]["cost"]))
        mine = stats[mode]

        c_lut = report.check("Stake: verify_lookup_format")
        c_books = report.check("Stake: verify_books_and_payout_mults + compare_payout_values")
        c_stats = report.check("Stake: get_lut_statistics agrees with the exact statistics")
        lut = None
        with contextlib.redirect_stdout(captured), warnings.catch_warnings(record=True) as caught:
            warnings.simplefilter("always")
            try:
                lut = rv.verify_lookup_format(lut_file)
            except Exception as err:  # noqa: BLE001  (Stake signals failure with AssertionError)
                c_lut.fail(f"{type(err).__name__}: {err}")
            if lut is not None:
                win_dist, lut_payouts, weight_total, min_win, max_win = lut
                c_lut.ok(f"Accepted {fnum(len(lut_payouts))} rows: total weight {weight_total:,.0f}, payouts {min_win:g} to {max_win:,g}, {len(win_dist)} distinct.")
                try:
                    book_payouts, total_events = rv.verify_books_and_payout_mults(book_file)
                    rv.compare_payout_values(book_payouts, lut_payouts)
                    c_books.ok(f"Read {fnum(len(book_payouts))} books ({fnum(total_events)} events) with id, events, payoutMultiplier; the payout array hashes equal to the lookup table's.")
                except Exception as err:  # noqa: BLE001
                    c_books.fail(f"{type(err).__name__}: {err}")
                try:
                    s = rv.get_lut_statistics(mode, win_dist, cost, lut_payouts, weight_total, min_win, max_win, len(lut_payouts))
                    setattr(s, "name", mode)
                    mode_stats.append(s)
                    public = s.to_dict()
                    public.pop("win_distribution", None)
                    public.pop("unique_wins", None)
                    result["stats"][mode] = json.loads(json.dumps(public, default=float))
                    pairs = [
                        ("rtp", s.rtp, float(mine["rtp"])), ("std", s.std, mine["std"]),
                        ("non_zero_hr", s.non_zero_hr, float(1 / mine["hitRate"])),
                        ("hr_max", s.hr_max, mine["totalWeight"] / mine["topBooks"]),
                        ("max_win", s.max_win, float(mine["top"])), ("num_events", s.num_events, mine["totalWeight"]),
                        ("num_non_zero_payouts", s.num_non_zero_payouts, mine["winning"]),
                        ("prob_nil", s.prob_nil, mine["dist"].get(0, 0) / mine["totalWeight"]),
                        ("var", s.var, float(mine["varianceX"])), ("average_win", s.average_win, float(mine["rtp"] * mine["cost"])),
                    ]
                    for label, theirs, ours in pairs:
                        if not close(float(theirs), float(ours), 1e-9):
                            c_stats.fail(f"{label}: Stake {theirs!r}, exact {ours!r}")
                    c_stats.ok(
                        f"Stake reports rtp {s.rtp:.6f}, std {s.std:.6f}, non-zero hit rate 1 in {s.non_zero_hr:.4f}, top win {s.max_win / 100:,g}x "
                        f"1 in {s.hr_max:,.0f}; all {len(pairs)} compared values equal the exact ones to 9 significant figures."
                    )
                except Exception as err:  # noqa: BLE001
                    c_stats.fail(f"{type(err).__name__}: {err}")
            else:
                c_books.fail("not run: verify_lookup_format failed")
                c_stats.fail("not run: verify_lookup_format failed")
        caught_warnings.extend(str(w.message).strip() for w in caught)

    issues, risk, failed_checks, max_bet = [], {}, [], None
    if len(mode_stats) == len(reports):
        with contextlib.redirect_stdout(captured), warnings.catch_warnings(record=True) as caught:
            warnings.simplefilter("always")
            issues = rv.verify_submission_limits(mode_stats)
            risk = {s.name: rv.get_risk_failures(s) for s in mode_stats}
            failed_checks = [check for check in rv.RISK_CHECKS if any(check in risk[s.name] for s in mode_stats)]
            max_bet = rv.get_max_base_bet(mode_stats, len(failed_checks))
            rv.verify_studio_limits(mode_stats)
        caught_warnings.extend(str(w.message).strip() for w in caught)
    result["submissionIssues"] = list(issues)
    result["riskFailures"] = [
        {"mode": mode, "check": check, "measure": measure, "value": float(value), "limit": limit}
        for mode, failures in risk.items() for check, measures in failures.items() for measure, value, limit in measures
    ]
    result["maxBaseBet"] = max_bet
    by_name = {s.name: s for s in mode_stats}
    measures_total = sum(len(m) for m in rv.RISK_CHECKS.values())
    for mode, report in reports.items():
        c = report.check("Stake: verify_submission_limits")
        if mode not in by_name or len(mode_stats) != len(reports):
            c.fail("not run: statistics are missing for a mode")
        for issue in issues:
            if issue.startswith(f"[{mode}]") or issue.startswith("[All modes]"):
                c.fail(issue)
        c.ok(f"No submission issues: Stake's RTP band {rv.SUBMISSION_LIMITS['min_rtp']:.3f}-{rv.SUBMISSION_LIMITS['max_rtp']:.3f}, cost, top win, 1x base mode and base standard deviation checks all pass ({len(issues)} issues in total).")

        c = report.check("Stake: risk checks (get_risk_failures)")
        if mode not in by_name:
            c.fail("not run: statistics are missing")
        for check, measures in risk.get(mode, {}).items():
            for measure, value, limit in measures:
                c.fail(f"{check} - {measure}: value {value:,.6g} over limit {limit:,g}")
        c.ok(f"0 of {measures_total} risk measures over their limit ({len(rv.RISK_CHECKS)} of {len(rv.RISK_CHECKS)} risk checks pass); max base bet up to ${max_bet:,.2f}." if max_bet is not None else "")

        # the JavaScript's risk table is a claim about what Stake's code will compute
        js_risk = summary["modes"][mode].get("risk")
        if type(js_risk) is list and mode in by_name:
            c = report.check("Risk table in summary.json matches Stake's values")
            flat = [(check, measure, get_value(by_name[mode]), limit) for check, ms in rv.RISK_CHECKS.items() for measure, get_value, limit in ms]
            if len(js_risk) != len(flat):
                c.fail(f"summary.json has {len(js_risk)} risk rows, Stake has {len(flat)} measures")
            renamed = []
            for row, (check, measure, value, limit) in zip(js_risk, flat):
                if row.get("check") != check or row.get("limit") != limit:
                    c.fail(f"row '{row.get('check')} / {row.get('measure')}' does not line up with Stake's '{check} / {measure}' (limit {limit})")
                    continue
                if row.get("measure") != measure:
                    renamed.append(f"'{row.get('measure')}' for Stake's '{measure}'")
                if not close(float(row.get("value", float("nan"))), float(value), 1e-9):
                    c.fail(f"{check} / {measure}: JavaScript {row.get('value')!r}, Stake {float(value)!r}")
                if row.get("pass") is not (not numpy.float32(value) > numpy.float32(limit)):
                    c.fail(f"{check} / {measure}: JavaScript pass={row.get('pass')!r} disagrees with Stake")
            c.ok(f"All {len(flat)} risk values, limits and pass flags equal what Stake's code computes" + (f" (label differs: {', '.join(renamed)})." if renamed else "."))

    text = captured.getvalue().strip()
    if text or caught_warnings:
        print("\n--- output of Stake's rgs_verification.py ---")
        for w in caught_warnings:
            print(f"warning: {w}")
        if text:
            print(text)
        print("--- end of Stake output ---")
    return result


# --------------------------------------------------------------------------
def main() -> int:
    global PUBLISH, OUTPUT
    parser = argparse.ArgumentParser(description="Verify the Vault Tumblers publish files.")
    parser.add_argument("--publish", type=Path, default=PUBLISH, help="directory holding index.json, the lookup tables and the books")
    parser.add_argument("--out", type=Path, default=OUTPUT, help="where to write verification.json")
    args = parser.parse_args()
    PUBLISH, OUTPUT = args.publish.resolve(), args.out.resolve()
    started = time.time()
    reports = {mode: ModeReport(mode) for mode in SPEC_MODES}
    game, summary = load_spec(reports)
    index_entries = check_index(reports, summary)
    stats = {}
    contexts = {}
    for mode, report in reports.items():
        t_mode = time.time()
        ctx = ModeContext(game, mode, summary["modes"][mode]["cost"], summary["modes"][mode]["wildReels"])
        contexts[mode] = ctx
        run_hand_cases(game, ctx, report.check("Hand-worked cases match the Python evaluator"))
        mutation_self_test(ctx, report.check("Checker self-test: broken books are rejected"))

        entry = index_entries.get(mode, {})
        lut_path = PUBLISH / str(entry.get("weights", f"lookUpTable_{mode}_0.csv"))
        books_path = PUBLISH / str(entry.get("events", f"books_{mode}.jsonl.zst"))
        ids, weights, payouts = load_lookup(report, lut_path, ctx)
        ctx.lut_ids, ctx.lut_payouts = ids, payouts
        check_rederived_payouts(report, ctx)
        books = check_books(report, books_path, ctx)

        s = exact_statistics(report, ctx, weights, payouts)
        stats[mode] = s
        cf_rtp, cf_ways, line_mean, dial_mean = closed_form(game, ctx)
        c = report.check("Closed-form RTP equals lookup-table RTP")
        if cf_rtp != s["rtp"]:
            c.fail(f"closed form gives {frac_str(cf_rtp)}, lookup table gives {frac_str(s['rtp'])}")
        c.ok(
            f"{len(game.lines)} lines x dial mean {dial_mean} x mean line pay {frac_str(line_mean / 100)} / cost {ctx.cost} = "
            f"{frac_str(cf_rtp)}, exactly the lookup-table RTP {frac_str(s['rtp'])}."
        )
        report.values = {"books": books, "lutRows": len(ids), "cf_rtp": cf_rtp, "cf_ways": cf_ways}
        print(f"[{mode}] part 1 file checks done in {time.time() - t_mode:.1f}s", flush=True)

    check_limits(reports, stats)
    for mode, report in reports.items():
        compare_with_javascript(report, contexts[mode], stats[mode], summary, report.values["cf_ways"],
                                report.values["cf_rtp"], index_entries.get(mode, {}))
    t_stake = time.time()
    stake = run_stake(reports, index_entries, stats, summary)
    print(f"[stake] part 2 done in {time.time() - t_stake:.1f}s", flush=True)

    modes_out = {}
    all_pass = True
    for mode, report in reports.items():
        s = stats[mode]
        max_win = s["top"] / 100
        modes_out[mode] = {
            "books": report.values["books"],
            "lutRows": report.values["lutRows"],
            "rtpFraction": [s["rtp"].numerator, s["rtp"].denominator],
            "rtp": float(s["rtp"]),
            "hitRate": float(s["hitRate"]),
            "stdDev": s["std"],
            "maxWin": int(max_win) if max_win == int(max_win) else max_win,
            "maxWinBooks": s["topBooks"],
            "distinctPayouts": s["distinct"],
            "checks": [c.as_json() for c in report.checks],
        }
        all_pass = all_pass and all(c.passed for c in report.checks)
    all_pass = all_pass and not stake["submissionIssues"] and not stake["riskFailures"] and stake["maxBaseBet"] is not None
    output = {
        "generatedAt": datetime.datetime.now(datetime.timezone.utc).isoformat(timespec="seconds").replace("+00:00", "Z"),
        "python": platform.python_version(),
        "modes": modes_out,
        "stake": stake,
        "pass": all_pass,
    }
    OUTPUT.write_text(json.dumps(output, indent=2) + "\n", encoding="utf-8")

    print()
    for mode, report in reports.items():
        s = stats[mode]
        failed = [c for c in report.checks if not c.passed]
        print(
            f"{mode}: {len(report.checks) - len(failed)}/{len(report.checks)} checks pass | RTP {frac_str(s['rtp'])} = {float(s['rtp']):.4%} | "
            f"hit rate {float(s['hitRate']):.4%} | std {s['std']:.4f} | top {s['top'] / 100:,g}x x{s['topBooks']} | {s['distinct']} payouts"
        )
        for c in failed:
            print(f"  FAILED {c.name}: {c.violations:,} violation(s); first: {c.first}")
    print(
        f"stake: {len(stake['submissionIssues'])} submission issue(s), {len(stake['riskFailures'])} risk failure(s), "
        f"max base bet {stake['maxBaseBet']}"
    )
    print(f"wrote {OUTPUT}")
    print(f"{'PASS' if all_pass else 'FAIL'} in {time.time() - started:.1f}s")
    return 0 if all_pass else 1


if __name__ == "__main__":
    sys.exit(main())
