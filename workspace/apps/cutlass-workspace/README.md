# Cutlass Studio

Generated Multi-Crate Rust & Desktop Workspace modeled after `1mrnewton/cutlass`.

## Architecture
- `Cargo.toml`: Workspace manifest managing 5 member crates
- `crates/cutlass_core`: Pure domain models, deterministic edits & unit tests
- `crates/cutlass_engine`: Async Tokio execution & pipeline engine
- `crates/cutlass_mcp`: MCP JSON-RPC tool server exposing workspace inspection & control
- `apps/desktop`: Native desktop host binary
- `crates/android_jni` + `apps/android`: Kotlin + Jetpack Compose + Rust JNI mobile bridge


## Reference Repository
- Repo: 1mrnewton/cutlass (https://github.com/1mrnewton/cutlass)
- Detected Primary Stack: Multi-Crate Rust Cargo Workspace, Native Desktop App, MCP Server, Android / Kotlin Bridge, macOS / iOS Target
- Upstream Crates Analyzed: apps/desktop, crates/agent, crates/agent-cloud, crates/ai, crates/audio, crates/backgrounds, crates/captions, crates/codec, crates/codecs/aac, crates/codecs/ac3, crates/codecs/alac, crates/codecs/av1, crates/codecs/flac, crates/codecs/gif, crates/codecs/h264, crates/codecs/h264-kernels, crates/codecs/heic, crates/codecs/hevc, crates/codecs/jpeg, crates/codecs/mjpeg, crates/codecs/mp3, crates/codecs/mpeg2, crates/codecs/mpeg4, crates/codecs/opus

## Quick Check
```bash
cargo test --workspace
cargo run -p cutlass_desktop
```
