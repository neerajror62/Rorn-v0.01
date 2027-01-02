import assert from "node:assert/strict";
import test from "node:test";
import { reply } from "../controller.js";
import { localRouter } from "../router.js";
import { deleteGeneratedProject, importLocalFolderProject } from "../skills/apps.js";
import { localThinkingLLM } from "./reasoner.js";
import {
  classifyFileToSubLlm,
  extractCodeChunksForTraining,
  trainLlmsOnFiles,
  trainLlmsOnWorkspaceProject,
} from "./project_trainer.js";
import { subLlmNeuralHub } from "./sub_neural.js";

test("classifyFileToSubLlm maps code extensions accurately to specialized Sub-LLMs", () => {
  assert.deepEqual(classifyFileToSubLlm("crates/cutlass-core/src/lib.rs"), {
    lang: "Rust",
    targetLlm: "rust-llm",
  });
  assert.deepEqual(classifyFileToSubLlm("Cargo.toml"), {
    lang: "Rust",
    targetLlm: "rust-llm",
  });
  assert.deepEqual(classifyFileToSubLlm("app/src/main/java/com/demo/MainActivity.kt"), {
    lang: "Kotlin",
    targetLlm: "kotlin-llm",
  });
  assert.deepEqual(classifyFileToSubLlm("app/src/main/res/layout/activity_main.xml"), {
    lang: "XML",
    targetLlm: "xml-llm",
  });
  assert.deepEqual(classifyFileToSubLlm("app/src/main/java/Main.java"), {
    lang: "Java",
    targetLlm: "java-llm",
  });
  assert.deepEqual(classifyFileToSubLlm("native/CMakeLists.txt"), {
    lang: "C++",
    targetLlm: "cpp-llm",
  });
  assert.deepEqual(classifyFileToSubLlm("README.md"), {
    lang: "Docs/Config",
    targetLlm: "main-llm",
  });
  assert.deepEqual(classifyFileToSubLlm(".github/workflows/ci.yml"), {
    lang: "Docs/Config",
    targetLlm: "main-llm",
  });
});

test("extractCodeChunksForTraining produces dense code blocks for neural ingestion", () => {
  const sample = `
pub struct TimelineClip {
  pub id: u64,
  pub start_ms: u64,
}

pub fn render_timeline(clips: &[TimelineClip]) -> usize {
  clips.len()
}
`;
  const chunks = extractCodeChunksForTraining("crates/core/src/lib.rs", sample);
  assert.ok(chunks.length >= 2);
  assert.ok(chunks[0].startsWith("lib.rs "));
});

test("trainLlmsOnFiles trains only matching Sub-LLMs for Rust vs multi-language projects", () => {
  const beforeRust = subLlmNeuralHub.getModelStats("rust-llm")!;
  const beforeKotlin = subLlmNeuralHub.getModelStats("kotlin-llm")!;
  const beforeCpp = subLlmNeuralHub.getModelStats("cpp-llm")!;

  const rustReport = trainLlmsOnFiles(
    "unit-rust-timeline-test",
    [
      {
        relativePath: "Cargo.toml",
        content: '[workspace]\nmembers = ["crates/core"]\nresolver = "2"\n',
      },
      {
        relativePath: "crates/core/src/lib.rs",
        content:
          "pub struct RenderFrame { pub width: u32, pub height: u32 }\n\npub async fn execute_mcp_tool(cmd: &str) -> String {\n  format!(\"ok:{cmd}\")\n}\n",
      },
      {
        relativePath: "README.md",
        content: "# Unit Rust Timeline\n\nGPU timeline compositor and MCP worker.",
      },
    ],
    1
  );

  assert.equal(rustReport.filesScanned, 3);
  assert.equal(rustReport.trainedSubLlms.length, 1);
  assert.equal(rustReport.trainedSubLlms[0].id, "rust-llm");
  assert.ok(rustReport.trainedSubLlms[0].samplesAdded >= 1);
  assert.equal(rustReport.mainKnowledgeIndexed, true);

  const afterRust = subLlmNeuralHub.getModelStats("rust-llm")!;
  const afterKotlin = subLlmNeuralHub.getModelStats("kotlin-llm")!;
  const afterCpp = subLlmNeuralHub.getModelStats("cpp-llm")!;

  assert.ok(afterRust.epochsCompleted > beforeRust.epochsCompleted);
  assert.equal(afterKotlin.epochsCompleted, beforeKotlin.epochsCompleted);
  assert.equal(afterCpp.epochsCompleted, beforeCpp.epochsCompleted);

  const hybridReport = trainLlmsOnFiles(
    "unit-hybrid-shop-test",
    [
      {
        relativePath: "app/src/main/java/com/shop/MainActivity.kt",
        content:
          "class MainActivity : AppCompatActivity() {\n  external fun processRust(input: String): String\n}\n",
      },
      {
        relativePath: "app/src/main/res/layout/activity_main.xml",
        content:
          '<LinearLayout xmlns:android="http://schemas.android.com/apk/res/android" android:layout_width="match_parent" android:layout_height="match_parent" />\n',
      },
      {
        relativePath: "rust/src/lib.rs",
        content:
          '#[no_mangle] pub extern "C" fn Java_com_shop_MainActivity_processRust() -> i32 { 1 }\n',
      },
    ],
    1
  );

  const trainedIds = hybridReport.trainedSubLlms.map((s) => s.id).sort();
  assert.deepEqual(trainedIds, ["kotlin-llm", "rust-llm", "xml-llm"]);
});

test("trainLlmsOnWorkspaceProject enforces path validation and rejects traversal slugs", () => {
  assert.equal(trainLlmsOnWorkspaceProject("../etc"), null);
  assert.equal(trainLlmsOnWorkspaceProject("bad/slug"), null);
  assert.equal(trainLlmsOnWorkspaceProject("definitely-does-not-exist-xyz"), null);
});

test("router and controller support project-targeted LLM self-training via chat", async () => {
  const routed = localRouter.route("cutlass-workspace ko analyze karke llm train kro");
  assert.equal(routed.target, "llm_train_project");

  // Also ensure workspace analysis command executes cleanly on an existing project
  const projectsCheck = trainLlmsOnWorkspaceProject("cutlass-workspace", 1);
  if (projectsCheck) {
    assert.ok(projectsCheck.trainedSubLlms.some((s) => s.id === "rust-llm"));
    const chatRes = await reply("cutlass-workspace ko analyze karke llm train kro", "auto");
    assert.equal(chatRes.route.target, "llm_train_project");
    assert.ok(chatRes.reply.includes("Project Self-Training Complete"));
    assert.ok(chatRes.reply.includes("rust-llm"));
  }
  assert.ok(localThinkingLLM.getStats().totalParameters >= 5_000_000);
});

test("importLocalFolderProject filters unsafe/ignored files, saves workspace, and trains matching Sub-LLMs", () => {
  const imported = importLocalFolderProject({
    folderName: "Local Demo Workspace",
    files: [
      {
        relativePath: "Local Demo Workspace/Cargo.toml",
        content: '[package]\nname = "local_demo"\nversion = "0.1.0"\nedition = "2021"\n',
      },
      {
        relativePath: "Local Demo Workspace/src/main.rs",
        content: "fn main() {\n  println!(\"Local Rust folder imported\");\n}\n",
      },
      {
        relativePath: "Local Demo Workspace/android/MainActivity.kt",
        content: "class MainActivity {\n  fun runEngine() {}\n}\n",
      },
      {
        relativePath: "Local Demo Workspace/node_modules/pkg/index.js",
        content: "console.log('should skip');",
      },
      {
        relativePath: "Local Demo Workspace/../../escape.txt",
        content: "should reject traversal",
      },
      {
        relativePath: "Local Demo Workspace/binary.dat",
        content: "abc\u0000def",
      },
    ],
  });

  assert.ok(imported, "Expected imported folder result");
  try {
    assert.equal(imported!.slug, "local-demo-workspace");
    assert.equal(imported!.files.length, 3);
    assert.equal(imported!.skippedCount, 3);
    assert.ok(imported!.stacks.includes("Rust"));
    assert.ok(imported!.stacks.includes("Kotlin"));

    const report = trainLlmsOnWorkspaceProject(imported!.slug, 1);
    assert.ok(report);
    const trainedIds = report!.trainedSubLlms.map((s) => s.id).sort();
    assert.deepEqual(trainedIds, ["kotlin-llm", "rust-llm"]);
  } finally {
    deleteGeneratedProject("local-demo-workspace");
  }

  assert.equal(
    importLocalFolderProject({
      folderName: "empty-only-ignored",
      files: [{ relativePath: "node_modules/a.js", content: "x" }],
    }),
    null
  );
});

