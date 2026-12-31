---
name: code-check
description: Compile-checks a source file without running it. Use whenever the user wants code verified or shares an error.
---

# code-check

## When to use
Kotlin, Rust, C++, Java, JavaScript, TypeScript, JSON, XML and Python files.

## Workflow
1. Run `python scripts/check.py <language> <file>`.
2. Report `ok`, `error` or `unchecked` exactly as returned.

## References
- `references/limits.md`

## Scripts
- `scripts/check.py`
