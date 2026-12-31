keywords: workmanager background periodic sync coroutineworker constraints
WorkManager: Reliable background tasks (upload, periodic sync) ke liye CoroutineWorker + Constraints use karein; app band hone par bhi chalta hai.
Docs: https://developer.android.com/topic/libraries/architecture/workmanager
---
Periodic minimum interval 15 minutes hai. Network chahiye to `Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build()` lagayein.

```kotlin
class SyncWorker(ctx: Context, params: WorkerParameters) : CoroutineWorker(ctx, params) {
    override suspend fun doWork(): Result = withContext(Dispatchers.IO) {
        runCatching { syncData() }.fold({ Result.success() }, { Result.retry() })
    }
}
```
