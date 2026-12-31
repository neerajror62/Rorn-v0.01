#!/usr/bin/env python3
"""Usage: python scripts/check.py <language> <file>"""
import pathlib, sys

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[3]))
from skills import verify

if len(sys.argv) != 3:
    sys.exit(__doc__)
status, message = verify.check(sys.argv[1], pathlib.Path(sys.argv[2]).read_text(encoding="utf-8"))
print(status, message)
sys.exit(status == "error")
