#!/usr/bin/env python3
"""Usage: python scripts/validate.py <file or folder>. Checks that XML files are well formed."""
import pathlib, sys
import xml.dom.minidom

if len(sys.argv) != 2:
    sys.exit(__doc__)
target = pathlib.Path(sys.argv[1])
files = [target] if target.is_file() else sorted(target.rglob("*.xml"))
if not files:
    sys.exit("No XML files found.")
bad = 0
for path in files:
    try:
        data = path.read_bytes()
        if b"<!DOCTYPE" in data or b"<!ENTITY" in data:
            raise ValueError("DOCTYPE and ENTITY are not accepted")
        xml.dom.minidom.parseString(data)
        print("OK ", path)
    except Exception as error:
        bad += 1
        print("BAD", path, "-", error)
sys.exit(1 if bad else 0)
