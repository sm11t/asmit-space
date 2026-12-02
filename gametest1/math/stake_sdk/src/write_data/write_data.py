"""Stand-in for the Stake math-sdk module `src.write_data.write_data`.

NOT part of the SDK. `utils/rgs_verification.py` imports `get_sha_256` from this
path; the real module pulls in the rest of the SDK, so this file provides only
that one function: the SHA-256 of a file, as a hex string.
"""

import hashlib


def get_sha_256(file_to_hash: str) -> str:
    """Return the hex SHA-256 of the file at `file_to_hash`."""
    digest = hashlib.sha256()
    with open(file_to_hash, "rb") as handle:
        for chunk in iter(lambda: handle.read(65536), b""):
            digest.update(chunk)
    return digest.hexdigest()
