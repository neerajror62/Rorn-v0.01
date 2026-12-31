keywords: coroutine coroutines flow stateflow sharedflow async suspend dispatcher viewmodelscope
Coroutines & Flow: viewModelScope.launch se UI lifecycle-safe async kaam karein, Dispatchers.IO par I/O chalayein, aur StateFlow ko collectAsStateWithLifecycle() se UI mein dikhayein.
Docs: https://developer.android.com/kotlin/coroutines
---
1. Data layer mein `withContext(Dispatchers.IO)` use karein.
2. ViewModel mein `MutableStateFlow` private rakhein aur `stateIn(viewModelScope, SharingStarted.WhileSubscribed(5000), initial)` expose karein.
3. One-time events (snackbar/navigation) ke liye `Channel(Channel.BUFFERED).receiveAsFlow()` use karein.

```kotlin
class MainViewModel(private val repo: Repo) : ViewModel() {
    val state: StateFlow<UiState> = repo.observe()
        .map<Data, UiState> { UiState.Ready(it) }
        .catch { emit(UiState.Error(it.message ?: "Error")) }
        .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), UiState.Loading)
}
```
