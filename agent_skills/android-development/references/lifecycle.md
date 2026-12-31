keywords: lifecycle activity fragment oncreate onpause
Activity lifecycle: onCreate, onStart, onResume, onPause, onStop, onDestroy.
Docs: https://developer.android.com/guide/components/activities/activity-lifecycle
---
onStart/onResume mein shuru kiya kaam onPause/onStop mein roken.

```
override fun onStop() {
    super.onStop()
    player.pause()
}
```
