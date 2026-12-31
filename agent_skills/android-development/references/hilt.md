keywords: hilt di dependency injection dagger provides binds singleton
Hilt Dependency Injection: @HiltAndroidApp Application class par, @AndroidEntryPoint Activity par, aur @HiltViewModel ViewModel par lagayein.
Docs: https://developer.android.com/training/dependency-injection/hilt-android
---
Constructor injection prefer karein; interfaces bind karne ke liye `@Binds` aur third-party objects (Retrofit/Room) ke liye `@Provides` use karein.

```kotlin
@HiltViewModel
class NotesViewModel @Inject constructor(
    private val repo: NotesRepository
) : ViewModel()
```
