keywords: workflow template offline sync clean mvvm feature module setup
Android Workflow Template: Offline-first feature ke liye 4 layers banayein — Room DAO (`Flow`), Retrofit API (`suspend`), Repository (`refresh()` + `observe()`), aur ViewModel (`StateFlow`).
Docs: https://developer.android.com/topic/architecture/data-layer
---
End-to-end Feature Workflow:
1. Room `@Entity` + `@Dao` (`fun observe(): Flow<List<Item>>`)
2. Retrofit `@GET` `suspend` endpoint
3. Repository: `observe()` local DB emit karta hai, `refresh()` network se laakar DB update karta hai
4. ViewModel: `stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), Loading)`
5. Compose Screen: `collectAsStateWithLifecycle()`

Command shortcuts:
- `coroutines skills` (48 coroutine & Flow templates)
- `android skills` (42 Android Kotlin workflow recipes)
