#!/usr/bin/env python3
"""Usage: python scripts/build.py 'plan: ...' or 'socho: ...'"""
import pathlib, sys

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[3]))
import controller

if len(sys.argv) < 2:
    sys.exit(__doc__)
print(controller.reply(" ".join(sys.argv[1:])))
