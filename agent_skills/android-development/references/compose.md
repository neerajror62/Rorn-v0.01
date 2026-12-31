keywords: compose ui screen design button layout
Jetpack Compose: @Composable functions se UI. Column, Row, Box se layout; state ke liye remember aur mutableStateOf.
Docs: https://developer.android.com/compose
---
State badalte hi Compose us hisse ko dobara draw karta hai.

```
@Composable
fun Counter() {
    var n by remember { mutableStateOf(0) }
    Button(onClick = { n++ }) { Text("Count $n") }
}
```
