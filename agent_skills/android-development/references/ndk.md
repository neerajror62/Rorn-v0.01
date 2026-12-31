keywords: ndk cpp c++ rust jni native
NDK: Kotlin se C++/Rust ko JNI se call karte hain. Rust ke liye jni crate aur cargo-ndk.
Docs: https://developer.android.com/ndk
---
Heavy kaam ke liye hi native code use karein.

```
// Kotlin
external fun add(a: Int, b: Int): Int
companion object { init { System.loadLibrary("native") } }

// Rust (class com.example.app.MainActivity)
#[no_mangle]
pub extern "system" fun Java_com_example_app_MainActivity_add(_env: jni::JNIEnv, _this: jni::objects::JObject, a: i32, b: i32) -> i32 { a + b }
```
