---
name: coroutines
description: Kotlin Coroutines, Flow, StateFlow, SharedFlow, channels, structured concurrency, and Android lifecycle workflow templates (48 entries).
---

# coroutines

## When to use
Requests about Kotlin coroutines, suspend functions, Dispatchers, Flow, StateFlow, SharedFlow, Channel, Mutex, or async workflows.

## Workflow
1. Use `viewModelScope.launch` or `repeatOnLifecycle(Lifecycle.State.STARTED)` in Android UI layers.
2. Switch to `Dispatchers.IO` inside repository/data layers with `withContext`.
3. Never swallow `CancellationException`; let structured concurrency propagate cancellation.

## References
- `references/basics.md`
- `references/skills.txt`
