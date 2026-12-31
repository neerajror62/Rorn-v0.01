---
name: kotlin
description: kotlin examples and recipes (334 entries). Use whenever the user asks for kotlin code, an example, or how to do something in kotlin.
---

# kotlin

## When to use
Requests that mention kotlin, its file types or its errors.

## Workflow
1. Search the references with `python scripts/find.py <words>` before writing code.
2. Open only the matching reference; do not load the whole folder.
3. Check changed code with kotlinc. Say clearly when it could not be checked.

## Common pitfalls
- `!!` crashes on null; prefer `?.` and `?:`.
- `==` compares values, `===` compares references.
- A `val` list can still be a mutable list.

## References
- `references/basics.md`
- `references/skills.txt`

## Scripts
- `scripts/find.py`

## Assets
- `assets/Main.kt`
