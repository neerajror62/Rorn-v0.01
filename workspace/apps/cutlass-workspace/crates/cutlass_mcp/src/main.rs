use anyhow::Result;
use cutlass_core::workspace_banner;
use cutlass_engine::StudioEngine;
use serde::{Deserialize, Serialize};

#[derive(Debug, Serialize, Deserialize)]
pub struct McpToolDescriptor {
    pub name: &'static str,
    pub description: &'static str,
}

pub fn registered_tools() -> Vec<McpToolDescriptor> {
    vec![
        McpToolDescriptor {
            name: "inspect_workspace",
            description: "Inspect active multi-crate Rust workspace state and artifacts",
        },
        McpToolDescriptor {
            name: "inspect_frame",
            description: "Evaluate active timeline clips at a millisecond frame offset",
        },
    ]
}

#[tokio::main]
async fn main() -> Result<()> {
    let engine = StudioEngine::new("Cutlass Studio");
    let tools = registered_tools();
    eprintln!("[MCP Server] {} tool(s) ready for Cutlass Studio", tools.len());
    let res = engine.ingest_clip("clip_1", "Main Take", "media/take1.mp4", 3500).await?;
    let frame = engine.inspect_frame(1200).await;
    println!("{}", serde_json::to_string_pretty(&serde_json::json!({
        "tool": "inspect_frame",
        "banner": workspace_banner(),
        "ingest": res,
        "frame": frame
    }))?);
    Ok(())
}
