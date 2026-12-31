keywords: architecture mvvm viewmodel repository layer clean arctacher
Architecture: UI -> ViewModel -> Repository -> data source. State neeche se UI tak jata hai, events UI se ViewModel tak.
Docs: https://developer.android.com/topic/architecture
---
ViewModel screen rotate hone par bhi state sambhalta hai. Data ka kaam Repository mein rakhein.

```
class CounterViewModel : ViewModel() {
    private val _count = MutableStateFlow(0)
    val count = _count.asStateFlow()
    fun add() { _count.value++ }
}
```
