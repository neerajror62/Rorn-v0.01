val badalta nahi, var badalta hai. data class data rakhne ke liye.

```
data class User(val name: String, val age: Int)

fun main() {
    val users = listOf(User("Asha", 21), User("Ravi", 17))
    users.filter { it.age >= 18 }.forEach { println(it.name) }
}
```
