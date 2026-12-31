---
name: android-kotlin
description: Comprehensive Android Kotlin development recipes and workflow templates for Compose, MVVM, Room, Retrofit, Hilt, WorkManager, CameraX, Permissions, and Material 3 (42 entries).
---

# android-kotlin

## When to use
Requests for Android Kotlin workflows, Jetpack Compose templates, Room/Retrofit setup, Hilt DI, WorkManager, permissions, or Material 3 screens.

## Workflow
1. Separate UI (`@Composable`) from state (`ViewModel` + `StateFlow`) and data (`Repository`).
2. Keep I/O off the main thread using `suspend` functions and `Dispatchers.IO`.
3. Collect flows safely in Compose with `collectAsStateWithLifecycle()`.

## References
- `references/basics.md`
- `references/skills.txt`
