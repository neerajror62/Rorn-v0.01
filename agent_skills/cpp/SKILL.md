---
name: cpp
description: c++ examples and recipes. Use whenever the user asks for c++ code, an example, or how to do something in c++.
---

# cpp

## When to use
Requests that mention c++, its file types or its errors.

## Workflow
1. Search the references with `python scripts/find.py <words>` before writing code.
2. Open only the matching reference; do not load the whole folder.
3. Check changed code with g++. Say clearly when it could not be checked.

## Common pitfalls
- Prefer smart pointers and containers to `new`/`delete`.
- Out-of-range `[]` access is undefined behaviour.

## References
- `references/basics.md`

## Scripts
- `scripts/find.py`

## Assets
- `assets/main.cpp`
