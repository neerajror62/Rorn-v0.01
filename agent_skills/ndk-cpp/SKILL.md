---
name: ndk-cpp
description: C++ NDK for Android examples and recipes (15 entries). Use whenever the user asks for C++ NDK for Android code, an example, or how to do something in C++ NDK for Android.
---

# ndk-cpp

## When to use
Requests that mention C++ NDK for Android, its file types or its errors.

## Workflow
1. Search the references with `python scripts/find.py <words>` before writing code.
2. Open only the matching reference; do not load the whole folder.
3. Check changed code with g++ with JDK headers. Say clearly when it could not be checked.

## Common pitfalls
- Release every `Get...Chars` and `Get...Elements` call.
- `JNIEnv` belongs to one thread.
- Check for null before using a returned reference.

## References
- `references/skills.txt`

## Scripts
- `scripts/find.py`
