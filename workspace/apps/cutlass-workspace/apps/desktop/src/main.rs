use anyhow::Result;
use cutlass_core::workspace_banner;
use cutlass_engine::StudioEngine;

#[tokio::main]
async fn main() -> Result<()> {
    println!("{}", workspace_banner());
    let engine = StudioEngine::new("Cutlass Studio");
    let receipt = engine.ingest_clip("intro", "Opening Shot", "clips/opening.mp4", 4200).await?;
    let frame = engine.inspect_frame(1000).await;
    println!("[Desktop UI] clips={}, total_ms={}, active_at_1s={:?}", receipt.clip_count, receipt.total_duration_ms, frame.active_clips);
    Ok(())
}
