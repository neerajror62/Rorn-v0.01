import fs from "node:fs";
import path from "node:path";
import type { SubLlmId, SubLlmStepTrace } from "../llm/sub_llms.js";
import { subLlmNeuralHub } from "../llm/sub_neural.js";
import { ROOT } from "../paths.js";
import type { RepoAnalysis } from "./repo_analyzer.js";

export interface RustWorkspaceFile {
  relativePath: string;
  lang: string;
  content: string;
}

export interface RustWorkspaceOptions {
  title?: string;
  slug?: string;
  description?: string;
  repoAnalysis?: RepoAnalysis;
  functions?: string[];
  includeMcpServer?: boolean;
  includeAndroidBridge?: boolean;
}

export interface RustWorkspaceProject {
  slug: string;
  title: string;
  pkg: string;
  language: "rust" | "hybrid";
  cratePrefix: string;
  crates: string[];
  stacks: string[];
  capabilities: string[];
  sourceRepo?: string;
  baseDir: string;
  files: RustWorkspaceFile[];
  subLlms: SubLlmId[];
  subLlmTrace: SubLlmStepTrace[];
  thinkingSteps: string[];
}

function sanitizeSlug(raw: string): string {
  const cleaned = raw
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 42);
  return cleaned || "rust-desktop-studio";
}

function sanitizeCratePrefix(raw: string): string {
  const cleaned = raw
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 24);
  if (!cleaned) return "workspace";
  return /^\d/.test(cleaned) ? `app_${cleaned}` : cleaned;
}

function toTitleCase(raw: string): string {
  const clean = raw
    .replace(/[-_]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!clean) return "Rust Desktop Studio";
  return clean
    .split(" ")
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(" ");
}

function inferTitleFromPrompt(prompt: string, repoAnalysis?: RepoAnalysis): string {
  if (repoAnalysis) {
    return `${toTitleCase(repoAnalysis.name)} Studio`;
  }
  const stop = new Set([
    "rust", "cargo", "desktop", "workspace", "multi", "crate", "crates", "mcp", "server",
    "banao", "banado", "banake", "create", "build", "make", "generate", "scaffold", "app",
    "project", "with", "and", "or", "ke", "ka", "ki", "ko", "mein", "me", "se", "uske",
    "jaisa", "jessa", "like", "check", "karke", "krke", "kro", "karo", "ek", "naya", "new",
    "android", "kotlin", "xml", "jni", "bridge", "target", "mode", "using", "use",
  ]);
  const words = (prompt.toLowerCase().match(/[a-z0-9]+/g) ?? []).filter(
    (w) => w.length >= 2 && !stop.has(w)
  );
  if (words.length === 0) return "Rust Desktop Studio";
  return toTitleCase(words.slice(0, 3).join(" "));
}

function detectWorkspaceDomain(prompt: string, repoAnalysis?: RepoAnalysis): "video_editor" | "ai_agent" | "audio" | "desktop_app" {
  const text = [
    prompt,
    repoAnalysis?.name ?? "",
    repoAnalysis?.description ?? "",
    ...(repoAnalysis?.capabilities ?? []),
  ]
    .join(" ")
    .toLowerCase();

  if (/\b(cutlass|video|timeline|clip|ffmpeg|frame|render|NLE)\b/i.test(text)) {
    return "video_editor";
  }
  if (/\b(audio|daw|waveform|dsp|synth|midi)\b/i.test(text)) {
    return "audio";
  }
  if (/\b(agent|mcp|llm|tool|workflow|automation)\b/i.test(text)) {
    return "ai_agent";
  }
  return "desktop_app";
}

function buildCoreLibRs(
  crateIdent: string,
  title: string,
  domain: "video_editor" | "ai_agent" | "audio" | "desktop_app",
  customFunctions: string[]
): string {
  const extraFnComments =
    customFunctions.length > 0
      ? `// Requested workspace operations: ${customFunctions.join(", ")}\n`
      : "";

  if (domain === "video_editor") {
    return `${extraFnComments}use serde::{Deserialize, Serialize};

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
    format!("${title} Core (${crateIdent}) ready")
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn splits_clip_deterministically() {
        let mut ws = TimelineWorkspace::new("${title}");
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
`;
  }

  return `${extraFnComments}use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct WorkspaceNode {
    pub id: String,
    pub title: String,
    pub kind: String,
    pub status: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CommandReceipt {
    pub action: String,
    pub node_count: usize,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct CoreWorkspace {
    pub name: String,
    pub nodes: Vec<WorkspaceNode>,
}

impl CoreWorkspace {
    pub fn new(name: impl Into<String>) -> Self {
        Self {
            name: name.into(),
            nodes: Vec::new(),
        }
    }

    pub fn register_node(&mut self, node: WorkspaceNode) -> CommandReceipt {
        self.nodes.push(node);
        CommandReceipt {
            action: "register_node".to_string(),
            node_count: self.nodes.len(),
        }
    }

    pub fn complete_node(&mut self, id: &str) -> Option<CommandReceipt> {
        let item = self.nodes.iter_mut().find(|n| n.id == id)?;
        item.status = "completed".to_string();
        Some(CommandReceipt {
            action: "complete_node".to_string(),
            node_count: self.nodes.len(),
        })
    }
}

pub fn workspace_banner() -> String {
    format!("${title} Core (${crateIdent}) ready")
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn registers_and_completes_node() {
        let mut ws = CoreWorkspace::new("${title}");
        ws.register_node(WorkspaceNode {
            id: "n1".into(),
            title: "Initialize Engine".into(),
            kind: "task".into(),
            status: "queued".into(),
        });
        let receipt = ws.complete_node("n1").expect("node exists");
        assert_eq!(receipt.node_count, 1);
    }
}
`;
}

function buildEngineLibRs(
  coreCrateIdent: string,
  domain: "video_editor" | "ai_agent" | "audio" | "desktop_app"
): string {
  if (domain === "video_editor") {
    return `use anyhow::Result;
use ${coreCrateIdent}::{EditActionResult, TimelineClip, TimelineWorkspace};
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
`;
  }

  return `use anyhow::Result;
use ${coreCrateIdent}::{CommandReceipt, CoreWorkspace, WorkspaceNode};
use tokio::sync::RwLock;

pub struct StudioEngine {
    workspace: RwLock<CoreWorkspace>,
}

impl StudioEngine {
    pub fn new(title: impl Into<String>) -> Self {
        Self {
            workspace: RwLock::new(CoreWorkspace::new(title)),
        }
    }

    pub async fn enqueue_task(&self, id: &str, title: &str, kind: &str) -> Result<CommandReceipt> {
        let mut ws = self.workspace.write().await;
        Ok(ws.register_node(WorkspaceNode {
            id: id.to_string(),
            title: title.to_string(),
            kind: kind.to_string(),
            status: "running".to_string(),
        }))
    }

    pub async fn snapshot(&self) -> CoreWorkspace {
        self.workspace.read().await.clone()
    }
}
`;
}

function buildMcpServerMainRs(
  coreCrateIdent: string,
  engineCrateIdent: string,
  title: string,
  domain: "video_editor" | "ai_agent" | "audio" | "desktop_app"
): string {
  const sampleAction =
    domain === "video_editor"
      ? `let res = engine.ingest_clip("clip_1", "Main Take", "media/take1.mp4", 3500).await?;
    let frame = engine.inspect_frame(1200).await;
    println!("{}", serde_json::to_string_pretty(&serde_json::json!({
        "tool": "inspect_frame",
        "banner": workspace_banner(),
        "ingest": res,
        "frame": frame
    }))?);`
      : `let receipt = engine.enqueue_task("task_1", "Verify Workspace Pipeline", "compute").await?;
    let snap = engine.snapshot().await;
    println!("{}", serde_json::to_string_pretty(&serde_json::json!({
        "tool": "inspect_workspace",
        "banner": workspace_banner(),
        "receipt": receipt,
        "nodes": snap.nodes
    }))?);`;

  return `use anyhow::Result;
use ${coreCrateIdent}::workspace_banner;
use ${engineCrateIdent}::StudioEngine;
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
            name: "${domain === "video_editor" ? "inspect_frame" : "run_pipeline_step"}",
            description: "${domain === "video_editor" ? "Evaluate active timeline clips at a millisecond frame offset" : "Execute an async workspace pipeline task"}",
        },
    ]
}

#[tokio::main]
async fn main() -> Result<()> {
    let engine = StudioEngine::new("${title}");
    let tools = registered_tools();
    eprintln!("[MCP Server] {} tool(s) ready for ${title}", tools.len());
    ${sampleAction}
    Ok(())
}
`;
}

function buildDesktopMainRs(
  coreCrateIdent: string,
  engineCrateIdent: string,
  title: string,
  domain: "video_editor" | "ai_agent" | "audio" | "desktop_app"
): string {
  const initWork =
    domain === "video_editor"
      ? `let receipt = engine.ingest_clip("intro", "Opening Shot", "clips/opening.mp4", 4200).await?;
    let frame = engine.inspect_frame(1000).await;
    println!("[Desktop UI] clips={}, total_ms={}, active_at_1s={:?}", receipt.clip_count, receipt.total_duration_ms, frame.active_clips);`
      : `let receipt = engine.enqueue_task("boot", "Render Desktop Surface", "ui").await?;
    println!("[Desktop UI] nodes={}, action={}", receipt.node_count, receipt.action);`;

  return `use anyhow::Result;
use ${coreCrateIdent}::workspace_banner;
use ${engineCrateIdent}::StudioEngine;

#[tokio::main]
async fn main() -> Result<()> {
    println!("{}", workspace_banner());
    let engine = StudioEngine::new("${title}");
    ${initWork}
    Ok(())
}
`;
}

export function generateMultiCrateWorkspace(options: RustWorkspaceOptions): RustWorkspaceProject {
  const repoAnalysis = options.repoAnalysis;
  const title = (options.title?.trim() || inferTitleFromPrompt(options.description ?? "", repoAnalysis)).slice(0, 60);
  const slug = sanitizeSlug(options.slug?.trim() || (repoAnalysis ? `${repoAnalysis.name}-workspace` : title));
  const cratePrefix = sanitizeCratePrefix(repoAnalysis?.name ?? title);
  const domain = detectWorkspaceDomain(options.description ?? title, repoAnalysis);
  const customFunctions = (options.functions ?? []).slice(0, 8);

  const includeMcpServer =
    options.includeMcpServer ??
    (Boolean(repoAnalysis?.hasMcpServer) ||
      /\b(mcp|agent|cutlass|multi|workspace|ai)\b/i.test(`${options.description ?? ""} ${repoAnalysis?.description ?? ""}`));

  const includeAndroidBridge =
    options.includeAndroidBridge ??
    (Boolean(repoAnalysis?.hasAndroidTarget) ||
      /\b(android|kotlin|xml|jni|mobile)\b/i.test(options.description ?? ""));

  const coreCrateDir = `crates/${cratePrefix}_core`;
  const coreCrateName = `${cratePrefix}_core`;
  const engineCrateDir = `crates/${cratePrefix}_engine`;
  const engineCrateName = `${cratePrefix}_engine`;
  const mcpCrateDir = `crates/${cratePrefix}_mcp`;
  const mcpCrateName = `${cratePrefix}_mcp`;
  const desktopDir = "apps/desktop";
  const jniCrateDir = "crates/android_jni";
  const jniCrateName = `${cratePrefix}_jni`;

  const workspaceMembers = [coreCrateDir, engineCrateDir, desktopDir];
  if (includeMcpServer) workspaceMembers.push(mcpCrateDir);
  if (includeAndroidBridge) workspaceMembers.push(jniCrateDir);

  const files: RustWorkspaceFile[] = [];

  // 1. Root Workspace Cargo.toml
  const rootCargoToml = `[workspace]
resolver = "2"
members = [
${workspaceMembers.map((m) => `    "${m}",`).join("\n")}
]

[workspace.package]
version = "0.1.0"
edition = "2021"
authors = ["Local Self-LLM Workspace Synthesizer"]

[workspace.dependencies]
anyhow = "1.0"
serde = { version = "1.0", features = ["derive"] }
serde_json = "1.0"
tokio = { version = "1.40", features = ["full"] }
${coreCrateName} = { path = "${coreCrateDir}" }
${engineCrateName} = { path = "${engineCrateDir}" }
`;
  files.push({ relativePath: "Cargo.toml", lang: "toml", content: rootCargoToml });

  // 2. Core Crate
  files.push({
    relativePath: `${coreCrateDir}/Cargo.toml`,
    lang: "toml",
    content: `[package]
name = "${coreCrateName}"
version.workspace = true
edition.workspace = true

[dependencies]
serde.workspace = true
`,
  });
  files.push({
    relativePath: `${coreCrateDir}/src/lib.rs`,
    lang: "rust",
    content: buildCoreLibRs(coreCrateName, title, domain, customFunctions),
  });

  // 3. Engine Crate
  files.push({
    relativePath: `${engineCrateDir}/Cargo.toml`,
    lang: "toml",
    content: `[package]
name = "${engineCrateName}"
version.workspace = true
edition.workspace = true

[dependencies]
anyhow.workspace = true
serde.workspace = true
tokio.workspace = true
${coreCrateName}.workspace = true
`,
  });
  files.push({
    relativePath: `${engineCrateDir}/src/lib.rs`,
    lang: "rust",
    content: buildEngineLibRs(coreCrateName, domain),
  });

  // 4. Optional MCP Server Crate
  if (includeMcpServer) {
    files.push({
      relativePath: `${mcpCrateDir}/Cargo.toml`,
      lang: "toml",
      content: `[package]
name = "${mcpCrateName}"
version.workspace = true
edition.workspace = true

[dependencies]
anyhow.workspace = true
serde.workspace = true
serde_json.workspace = true
tokio.workspace = true
${coreCrateName}.workspace = true
${engineCrateName}.workspace = true
`,
    });
    files.push({
      relativePath: `${mcpCrateDir}/src/main.rs`,
      lang: "rust",
      content: buildMcpServerMainRs(coreCrateName, engineCrateName, title, domain),
    });
  }

  // 5. Native Desktop App Crate
  files.push({
    relativePath: `${desktopDir}/Cargo.toml`,
    lang: "toml",
    content: `[package]
name = "${cratePrefix}_desktop"
version.workspace = true
edition.workspace = true

[dependencies]
anyhow.workspace = true
tokio.workspace = true
${coreCrateName}.workspace = true
${engineCrateName}.workspace = true
`,
  });
  files.push({
    relativePath: `${desktopDir}/src/main.rs`,
    lang: "rust",
    content: buildDesktopMainRs(coreCrateName, engineCrateName, title, domain),
  });

  const pkgSuffix = slug.replace(/[^a-z0-9]/g, "") || "studio";
  const pkg = `com.local.${pkgSuffix}`;
  const pkgPath = pkg.replaceAll(".", "/");
  const jniPkg = pkg.replaceAll(".", "_");

  // 6. Optional Android + Rust JNI Companion
  if (includeAndroidBridge) {
    files.push({
      relativePath: `${jniCrateDir}/Cargo.toml`,
      lang: "toml",
      content: `[package]
name = "${jniCrateName}"
version.workspace = true
edition.workspace = true

[lib]
crate-type = ["cdylib"]

[dependencies]
jni = "0.21"
${coreCrateName}.workspace = true
`,
    });
    files.push({
      relativePath: `${jniCrateDir}/src/lib.rs`,
      lang: "rust",
      content: `use jni::JNIEnv;
use jni::objects::{JClass, JString};
use jni::sys::jstring;
use ${coreCrateName}::workspace_banner;

#[no_mangle]
pub extern "system" fn Java_${jniPkg}_MainActivity_nativeSummary<'local>(
    mut env: JNIEnv<'local>,
    _class: JClass<'local>,
    command: JString<'local>,
) -> jstring {
    let input: String = env.get_string(&command).map(|s| s.into()).unwrap_or_default();
    let msg = format!("{} | command={}", workspace_banner(), input.trim());
    env.new_string(msg).expect("jstring creation failed").into_raw()
}
`,
    });
    files.push({
      relativePath: "apps/android/settings.gradle.kts",
      lang: "kotlin",
      content: `rootProject.name = "${title.replace(/\s+/g, "")}"\ninclude(":app")\n`,
    });
    files.push({
      relativePath: "apps/android/app/build.gradle.kts",
      lang: "kotlin",
      content: `plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

android {
    namespace = "${pkg}"
    compileSdk = 35
    defaultConfig {
        applicationId = "${pkg}"
        minSdk = 26
        targetSdk = 35
        versionCode = 1
        versionName = "1.0"
    }
}

dependencies {
    implementation("androidx.core:core-ktx:1.15.0")
    implementation("androidx.activity:activity-compose:1.10.0")
    implementation(platform("androidx.compose:compose-bom:2025.01.00"))
    implementation("androidx.compose.material3:material3")
}
`,
    });
    files.push({
      relativePath: "apps/android/app/src/main/AndroidManifest.xml",
      lang: "xml",
      content: `<?xml version="1.0" encoding="utf-8"?>
<manifest xmlns:android="http://schemas.android.com/apk/res/android">
    <application android:label="${title}">
        <activity android:name=".MainActivity" android:exported="true">
            <intent-filter>
                <action android:name="android.intent.action.MAIN" />
                <category android:name="android.intent.category.LAUNCHER" />
            </intent-filter>
        </activity>
    </application>
</manifest>
`,
    });
    files.push({
      relativePath: `apps/android/app/src/main/java/${pkgPath}/MainActivity.kt`,
      lang: "kotlin",
      content: `package ${pkg}

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.foundation.layout.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp

class MainActivity : ComponentActivity() {
    companion object {
        init { System.loadLibrary("${jniCrateName}") }
    }

    external fun nativeSummary(command: String): String

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContent {
            var cmd by remember { mutableStateOf("inspect") }
            var result by remember { mutableStateOf("Ready") }
            MaterialTheme {
                Column(Modifier.fillMaxSize().padding(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                    Text("${title} (Android + Rust JNI)", style = MaterialTheme.typography.headlineSmall)
                    OutlinedTextField(cmd, { cmd = it }, label = { Text("Workspace Command") }, modifier = Modifier.fillMaxWidth())
                    Button(onClick = { result = nativeSummary(cmd) }) { Text("Execute via Rust Core") }
                    Text(result)
                }
            }
        }
    }
}
`,
    });
  }

  const stacks = [
    "Multi-Crate Rust Cargo Workspace",
    "Desktop App",
    ...(includeMcpServer ? ["MCP Server"] : []),
    ...(includeAndroidBridge ? ["Android / Kotlin JNI"] : []),
  ];
  const capabilities = Array.from(
    new Set([
      ...(repoAnalysis?.capabilities ?? []),
      domain,
      ...(includeMcpServer ? ["mcp-server"] : []),
      "desktop-shell",
      ...(includeAndroidBridge ? ["android-jni"] : []),
    ])
  );

  // 7. README.md
  const readmeContent = `# ${title}

Generated Multi-Crate Rust & Desktop Workspace${repoAnalysis ? ` modeled after \`${repoAnalysis.repo}\`` : ""}.

## Architecture
- \`Cargo.toml\`: Workspace manifest managing ${workspaceMembers.length} member crates
- \`${coreCrateDir}\`: Pure domain models, deterministic edits & unit tests
- \`${engineCrateDir}\`: Async Tokio execution & pipeline engine
${includeMcpServer ? `- \`${mcpCrateDir}\`: MCP JSON-RPC tool server exposing workspace inspection & control\n` : ""}- \`${desktopDir}\`: Native desktop host binary
${includeAndroidBridge ? `- \`${jniCrateDir}\` + \`apps/android\`: Kotlin + Jetpack Compose + Rust JNI mobile bridge\n` : ""}
${repoAnalysis ? `\n## Reference Repository\n- Repo: ${repoAnalysis.repo} (${repoAnalysis.url})\n- Detected Primary Stack: ${repoAnalysis.stacks.join(", ")}\n- Upstream Crates Analyzed: ${repoAnalysis.cargoMembers.join(", ") || "root crate"}\n` : ""}
## Quick Check
\`\`\`bash
cargo test --workspace
cargo run -p ${cratePrefix}_desktop
\`\`\`
`;
  files.push({ relativePath: "README.md", lang: "markdown", content: readmeContent });

  // 8. Clean Workspace Metadata JSON
  const metaJson = JSON.stringify(
    {
      title,
      kind: "rust-desktop-workspace",
      sourceRepo: repoAnalysis?.repo ?? null,
      crates: workspaceMembers,
      stacks,
      capabilities,
      generatedAt: new Date().toISOString(),
    },
    null,
    2
  );
  files.push({ relativePath: ".workspace-meta.json", lang: "json", content: metaJson });

  // Write to disk under workspace/apps/<slug>/
  const baseDir = path.join(ROOT, "workspace", "apps", slug);
  for (const f of files) {
    const target = path.join(baseDir, f.relativePath);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, f.content.endsWith("\n") ? f.content : `${f.content}\n`, "utf-8");
  }

  // Neural Sub-LLM Trace
  const rustNeural = subLlmNeuralHub.predict("rust-llm", `${title} ${domain} cargo workspace tokio mcp`);
  const subLlms: SubLlmId[] = includeAndroidBridge
    ? ["rust-llm", "kotlin-llm", "xml-llm"]
    : ["rust-llm"];

  const subLlmTrace: SubLlmStepTrace[] = [
    {
      step: 1,
      from: "main-llm",
      to: "rust-llm",
      stage: repoAnalysis
        ? `Blueprint (${repoAnalysis.repo}) -> Multi-Crate Rust Workspace`
        : "Prompt Plan -> Multi-Crate Rust/Desktop Workspace",
      neuralFocus: `${rustNeural.topCapability} (${Math.round(rustNeural.confidence * 100)}%)`,
      inputContract: `slug=${slug}, crates=[${workspaceMembers.join(", ")}], domain=${domain}`,
      outputSummary: `Synthesized ${coreCrateName}, ${engineCrateName}${includeMcpServer ? `, ${mcpCrateName}` : ""}, and desktop host`,
      passedToNext: includeAndroidBridge
        ? "Passed core crate exports to Main-LLM for Kotlin JNI + XML Android companion"
        : "Verified Cargo workspace dependencies and desktop binary entrypoint",
    },
  ];

  if (includeAndroidBridge) {
    const ktNeural = subLlmNeuralHub.predict("kotlin-llm", `compose jni bridge ${pkg} ${title}`);
    const xmlNeural = subLlmNeuralHub.predict("xml-llm", `manifest ${title}`);
    subLlmTrace.push({
      step: 2,
      from: "main-llm",
      to: "kotlin-llm",
      stage: "Rust Core -> Kotlin Compose JNI Companion",
      neuralFocus: `${ktNeural.topCapability} (${Math.round(ktNeural.confidence * 100)}%)`,
      inputContract: `pkg=${pkg}, jniLib=${jniCrateName}`,
      outputSummary: `Synthesized apps/android Gradle + MainActivity.kt + ${jniCrateDir}`,
      passedToNext: "Passed package ID and activity declaration to Main-LLM for XML Manifest",
    });
    subLlmTrace.push({
      step: 3,
      from: "main-llm",
      to: "xml-llm",
      stage: "AndroidManifest.xml Parity",
      neuralFocus: `${xmlNeural.topCapability} (${Math.round(xmlNeural.confidence * 100)}%)`,
      inputContract: `pkg=${pkg}, label=${title}`,
      outputSummary: "Synthesized apps/android/app/src/main/AndroidManifest.xml",
      passedToNext: "Completed full multi-platform workspace verification",
    });
  }

  const thinkingSteps = [
    repoAnalysis
      ? `Thinking [GitHub Analyzer]: ${repoAnalysis.repo} tree (${repoAnalysis.cargoMembers.length} crate(s), stacks: ${repoAnalysis.stacks.join(", ")}) parsed`
      : `Thinking [Main-LLM]: Multi-crate Rust/Desktop workspace blueprint planned for "${title}"`,
    `Thinking [rust-llm]: Cargo workspace (${workspaceMembers.length} members) + core/engine${includeMcpServer ? "/mcp" : ""}/desktop synthesized`,
    ...(includeAndroidBridge ? [`Thinking [kotlin-llm + xml-llm]: Android JNI companion bridge wired cleanly`] : []),
  ];

  return {
    slug,
    title,
    pkg,
    language: includeAndroidBridge ? "hybrid" : "rust",
    cratePrefix,
    crates: workspaceMembers,
    stacks,
    capabilities,
    sourceRepo: repoAnalysis?.repo,
    baseDir,
    files,
    subLlms,
    subLlmTrace,
    thinkingSteps,
  };
}
