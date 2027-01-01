use anyhow::Result;
use cutlass_core::{EditActionResult, TimelineClip, TimelineWorkspace};
use serde::{Deserialize, Serialize};
use tokio::sync::RwLock;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct FrameInspectReport {
    pub timestamp_ms: u64,
    pub active_clips: Vec<String>,
    pub resolution: String,
}

pub struct StudioEngine {
    workspace: RwLock<TimelineWorkspace>,
}

impl StudioEngine {
    pub fn new(title: impl Into<String>) -> Self {
        Self {
            workspace: RwLock::new(TimelineWorkspace::new(title)),
        }
    }

    pub async fn ingest_clip(&self, id: &str, label: &str, path: &str, duration_ms: u64) -> Result<EditActionResult> {
        let mut ws = self.workspace.write().await;
        let start_ms = ws.clips.iter().map(|c| c.end_ms).max().unwrap_or(0);
        Ok(ws.add_clip(TimelineClip {
            id: id.to_string(),
            label: label.to_string(),
            source_path: path.to_string(),
            start_ms,
            end_ms: start_ms + duration_ms,
            track_index: 0,
        }))
    }

    pub async fn inspect_frame(&self, timestamp_ms: u64) -> FrameInspectReport {
        let ws = self.workspace.read().await;
        let active_clips = ws
            .clips
            .iter()
            .filter(|c| timestamp_ms >= c.start_ms && timestamp_ms <= c.end_ms)
            .map(|c| c.label.clone())
            .collect();
        FrameInspectReport {
            timestamp_ms,
            active_clips,
            resolution: "1920x1080".to_string(),
        }
    }

    pub async fn snapshot(&self) -> TimelineWorkspace {
        self.workspace.read().await.clone()
    }
}
