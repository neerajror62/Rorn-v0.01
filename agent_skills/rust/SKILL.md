---
name: rust
description: rust examples and recipes (481 entries). Use whenever the user asks for rust code, an example, or how to do something in rust.
---

# rust

## When to use
Requests that mention rust, its file types or its errors.

## Workflow
1. Search the references with `python scripts/find.py <words>` before writing code.
2. Open only the matching reference; do not load the whole folder.
3. Check changed code with rustc. Say clearly when it could not be checked.

## Common pitfalls
- Borrow (`&`) instead of moving when the value is used again.
- Avoid `unwrap()` on input that can fail.
- `len()` of a string counts bytes, not characters.

## References
- `references/basics.md`
- `references/skills.txt`

## Scripts
- `scripts/find.py`

## Assets
- `assets/main.rs`
