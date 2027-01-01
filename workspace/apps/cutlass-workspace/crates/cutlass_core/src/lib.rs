use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct TimelineClip {
    pub id: String,
    pub label: String,
    pub source_path: String,
    pub start_ms: u64,
    pub end_ms: u64,
    pub track_index: usize,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct EditActionResult {
    pub applied: String,
    pub clip_count: usize,
    pub total_duration_ms: u64,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct TimelineWorkspace {
    pub name: String,
    pub fps: u32,
    pub clips: Vec<TimelineClip>,
}

impl TimelineWorkspace {
    pub fn new(name: impl Into<String>) -> Self {
        Self {
            name: name.into(),
            fps: 30,
            clips: Vec::new(),
        }
    }

    pub fn add_clip(&mut self, clip: TimelineClip) -> EditActionResult {
        self.clips.push(clip);
        self.summary("add_clip")
    }

    pub fn trim_clip(&mut self, clip_id: &str, new_start_ms: u64, new_end_ms: u64) -> Option<EditActionResult> {
        let clip = self.clips.iter_mut().find(|c| c.id == clip_id)?;
        if new_end_ms > new_start_ms {
            clip.start_ms = new_start_ms;
            clip.end_ms = new_end_ms;
        }
        Some(self.summary("trim_clip"))
    }

    pub fn split_clip(&mut self, clip_id: &str, split_at_ms: u64) -> Option<EditActionResult> {
        let pos = self.clips.iter().position(|c| c.id == clip_id)?;
        let original = self.clips[pos].clone();
        if split_at_ms <= original.start_ms || split_at_ms >= original.end_ms {
            return None;
        }
        self.clips[pos].end_ms = split_at_ms;
        self.clips.insert(
            pos + 1,
            TimelineClip {
                id: format!("{}_part2", original.id),
                label: format!("{} (B)", original.label),
                source_path: original.source_path,
                start_ms: split_at_ms,
                end_ms: original.end_ms,
                track_index: original.track_index,
            },
        );
        Some(self.summary("split_clip"))
    }

    pub fn summary(&self, applied: &str) -> EditActionResult {
        let total_duration_ms = self.clips.iter().map(|c| c.end_ms).max().unwrap_or(0);
        EditActionResult {
            applied: applied.to_string(),
            clip_count: self.clips.len(),
            total_duration_ms,
        }
    }
}

pub fn workspace_banner() -> String {
    format!("Cutlass Studio Core (cutlass_core) ready")
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn splits_clip_deterministically() {
        let mut ws = TimelineWorkspace::new("Cutlass Studio");
        ws.add_clip(TimelineClip {
            id: "c1".into(),
            label: "Intro".into(),
            source_path: "assets/intro.mp4".into(),
            start_ms: 0,
            end_ms: 4000,
            track_index: 0,
        });
        let res = ws.split_clip("c1", 1500).expect("valid split");
        assert_eq!(res.clip_count, 2);
        assert_eq!(res.total_duration_ms, 4000);
    }
}
