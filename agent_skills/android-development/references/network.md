keywords: network api retrofit internet http json
Network: manifest mein INTERNET permission, Retrofit se API call, coroutine ke andar.
Docs: https://square.github.io/retrofit/
---
Error ke liye try/catch lagayein.

```
interface Api {
    @GET("users/{name}")
    suspend fun user(@Path("name") name: String): User
}
```
