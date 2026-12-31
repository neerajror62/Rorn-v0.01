---
name: rust-builder
description: Builds small Rust text, line and number programs from a request or from input and output examples. Use when the user asks to write such a program or gives sample input and output.
---

# rust-builder

## When to use
Text, line or number processing tasks. Not for servers, GUIs or async programs.

## Workflow
1. Ask back when a word in the request is not understood.
2. Prefer `socho:` with several examples when the task is hard to describe.
3. Treat a passing compile as syntax proof only; verify the logic with real input.

## References
- `references/commands.md`

## Scripts
- `scripts/build.py`
