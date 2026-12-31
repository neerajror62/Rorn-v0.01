Modern Android Kotlin app ek clean unidirectional data flow follow karta hai: UI events -> ViewModel -> Repository (Room + Retrofit) -> StateFlow -> Compose UI.

```kotlin
sealed interface ScreenState {
    data object Loading : ScreenState
    data class Ready(val items: List<String>) : ScreenState
    data class Error(val message: String) : ScreenState
}

@Composable
fun HomeRoute(vm: HomeViewModel = hiltViewModel()) {
    val state by vm.state.collectAsStateWithLifecycle()
    when (val s = state) {
        ScreenState.Loading -> CircularProgressIndicator()
        is ScreenState.Ready -> LazyColumn { items(s.items) { Text(it) } }
        is ScreenState.Error -> Text(s.message)
    }
}
```
