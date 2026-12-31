keywords: kotlin language coroutine null function
Kotlin: val/var, null safety (?.), data class, coroutines se background kaam.
Docs: https://developer.android.com/kotlin
---
?. null par crash se bachata hai, ?: default value deta hai.

```
data class User(val name: String, val city: String?)
fun city(u: User) = u.city?.uppercase() ?: "Pata nahi"
```
