Coroutines background kaam ko bina thread block kiye chalate hain. Android mein `viewModelScope` aur `Flow` sabse safe pattern hai.

```kotlin
class FeedViewModel(private val repo: FeedRepository) : ViewModel() {
    val uiState: StateFlow<UiState> = repo.observeFeed()
        .map<List<Post>, UiState> { UiState.Ready(it) }
        .catch { emit(UiState.Error(it.message ?: "Unknown error")) }
        .stateIn(
            scope = viewModelScope,
            started = SharingStarted.WhileSubscribed(5_000),
            initialValue = UiState.Loading
        )
}
```
