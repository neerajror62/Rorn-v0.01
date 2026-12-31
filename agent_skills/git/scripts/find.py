#!/usr/bin/env python3
"""Search this skill's references. Usage: python scripts/find.py <words>"""
import pathlib, sys

words = [w.lower() for w in sys.argv[1:]]
if not words:
    sys.exit(__doc__)
hits = []
for path in sorted((pathlib.Path(__file__).parent.parent / "references").rglob("*")):
    if path.is_file():
        for line in path.read_text(encoding="utf-8").splitlines():
            if all(w in line.lower() for w in words):
                hits.append(f"{path.name}: {line.replace(chr(9166), ';')}")
print("\n".join(hits[:10]) or "No match.")
