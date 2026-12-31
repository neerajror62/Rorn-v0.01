---
name: jni-rust
description: Rust JNI for Android examples and recipes (27 entries). Use whenever the user asks for Rust JNI for Android code, an example, or how to do something in Rust JNI for Android.
---

# jni-rust

## When to use
Requests that mention Rust JNI for Android, its file types or its errors.

## Workflow
1. Search the references with `python scripts/find.py <words>` before writing code.
2. Open only the matching reference; do not load the whole folder.
3. Check changed code with cargo. Say clearly when it could not be checked.

## Common pitfalls
- The function name must match the package and class exactly.
- Do not let a panic cross the JNI boundary.
- Add `#[no_mangle]`.

## References
- `references/skills.txt`

## Scripts
- `scripts/find.py`
