# Vendored Stake Engine verification code

Source: https://github.com/StakeEngine/math-sdk
Commit: `141b4e89065ac4400769709a919259a923430c4d`
Licence: MIT, see `LICENSE` (copied from the same commit).

`../verify.py` runs these files over `../publish/` so the math is checked by
Stake's own code as well as by our independent Python implementation.

## Copied verbatim (do not edit)

| File | sha256 |
|---|---|
| `utils/rgs_verification.py` | `d2cf6abbd84cf1c293b7b71e2a2996f5e2fa643b41dde036b61fca95bbef0521` |
| `utils/analysis/distribution_functions.py` | `9f5125310ae13bd64056b0949d4512d1c73f797c70616fa2b9514f4c95829e7e` |
| `utils/__init__.py`, `utils/analysis/__init__.py` | empty in the SDK, empty here |
| `LICENSE` | `4b66c492ce853e329249b45ca688d0417352fd279b981317b16932ba99fb2c7a` |

`verify.py` re-hashes the two Python files on every run and fails if they differ
from the hashes above.

## Not from the SDK

`src/write_data/write_data.py` (and the empty `src/__init__.py`,
`src/write_data/__init__.py`) is a stand-in written for this repo.
`rgs_verification.py` does `from src.write_data.write_data import get_sha_256`;
the real module imports the rest of the SDK, so the stand-in provides only that
one function (a plain SHA-256 of a file). Stake's code only calls it on the
"verification sidecar" fast path, which `verify.py` does not use.

## How it is driven

`execute_all_tests()` in `rgs_verification.py` needs an SDK game config, so
`verify.py` calls the same functions in the same order with our paths, mode
names and costs: `verify_lookup_format`, `verify_books_and_payout_mults`,
`compare_payout_values`, `get_lut_statistics`, `verify_submission_limits`,
`get_risk_failures`, `get_max_base_bet` and `verify_studio_limits`.

To update: copy the two files again from a newer commit, then change the commit
and the hashes here and in `verify.py` (`STAKE_COMMIT`, `STAKE_FILE_SHA256`).
