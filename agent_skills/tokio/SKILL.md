---
name: tokio
description: Tokio async Rust examples and recipes (55 entries). Use whenever the user asks for Tokio async Rust code, an example, or how to do something in Tokio async Rust.
---

# tokio

## When to use
Requests that mention Tokio async Rust, its file types or its errors.

## Workflow
1. Search the references with `python scripts/find.py <words>` before writing code.
2. Open only the matching reference; do not load the whole folder.
3. Check changed code with cargo. Say clearly when it could not be checked.

## Common pitfalls
- Never block the runtime with `std::thread::sleep`; use `tokio::time::sleep`.
- Do not hold a `std::sync::Mutex` guard across `.await`.
- A spawned task needs `Send + 'static` data.

## References
- `references/skills.txt`

## Scripts
- `scripts/find.py`
