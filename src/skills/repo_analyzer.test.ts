import assert from "node:assert/strict";
import test from "node:test";
import { buildFileTree, collectInitialExpandedFolders, detectEditorLanguage } from "../client/utils/fileTree.js";
import { localRouter } from "../router.js";
import { deleteGeneratedProject, listGeneratedProjects, readGeneratedFile, writeGeneratedFile } from "./apps.js";
import {
  buildRepoAnalysisFromRaw,
  isPermissivelyLicensed,
  parseCargoTomlWorkspace,
  parseRepoIdentifier,
  selectGithubTrainingPaths,
} from "./repo_analyzer.js";
import { generateMultiCrateWorkspace } from "./rust_workspace.js";
import { createWorkspaceEntry } from "./workspace_files.js";

test("parseRepoIdentifier extracts valid owner/repo strings and ignores non-repo slash tokens", () => {
  assert.equal(parseRepoIdentifier("1mrnewton/cutlass"), "1mrnewton/cutlass");
  assert.equal(
    parseRepoIdentifier("https://github.com/1mrnewton/cutlass.git"),
    "1mrnewton/cutlass"
  );
  assert.equal(
    parseRepoIdentifier("1mrnewton/cutlass check karke uske jaisa project banao"),
    "1mrnewton/cutlass"
  );
  assert.equal(parseRepoIdentifier("kotlin/xml aur rust/cpp app banao"), null);
  assert.equal(parseRepoIdentifier("dark/light mode toggle"), null);
});

test("GitHub training only accepts permissive licenses and bounded safe workflow/source files", () => {
  assert.equal(isPermissivelyLicensed("MIT"), true);
  assert.equal(isPermissivelyLicensed("Apache-2.0"), true);
  assert.equal(isPermissivelyLicensed("GPL-3.0-only"), false);
  assert.equal(isPermissivelyLicensed(null), false);

  assert.deepEqual(
    selectGithubTrainingPaths([
      { path: "src/lib.rs", size: 1200 },
      { path: ".github/workflows/ci.yml", size: 500 },
      { path: "README.md", size: 300 },
      { path: "LICENSE", size: 800 },
      { path: "target/generated.rs", size: 200 },
      { path: ".env", size: 20 },
      { path: "node_modules/pkg/index.js", size: 100 },
      { path: "src/large.rs", size: 50 * 1024 },
    ]),
    [".github/workflows/ci.yml", "LICENSE", "README.md", "src/lib.rs"]
  );
});

test("GitHub training selection balances source files across languages and keeps workflow files", () => {
  const files = [
    { path: ".github/workflows/ci.yml", size: 200 },
    { path: "README.md", size: 300 },
    { path: "Cargo.toml", size: 400 },
    ...Array.from({ length: 20 }, (_, i) => ({ path: `crates/core/src/module${i}.rs`, size: 500 })),
    ...Array.from({ length: 20 }, (_, i) => ({ path: `android/src/Screen${i}.kt`, size: 500 })),
    ...Array.from({ length: 20 }, (_, i) => ({ path: `android/res/layout/view${i}.xml`, size: 500 })),
  ];
  const selected = selectGithubTrainingPaths(files, "Rust");

  assert.equal(selected.length, 48);
  assert.ok(selected.includes(".github/workflows/ci.yml"));
  assert.ok(selected.filter((file) => file.endsWith(".rs")).length >= 10);
  assert.ok(selected.filter((file) => file.endsWith(".kt")).length >= 10);
  assert.ok(selected.filter((file) => file.endsWith(".xml")).length >= 10);
});

test("buildRepoAnalysisFromRaw extracts Cargo workspace crates, dependencies, and capabilities", () => {
  const cargo = `[workspace]
resolver = "2"
members = [
  "crates/cutlass-core",
  "crates/cutlass-mcp",
  "apps/desktop",
]

[workspace.dependencies]
tokio = "1.40"
serde = "1.0"
anyhow = "1.0"
`;
  const parsed = parseCargoTomlWorkspace(cargo);
  assert.deepEqual(parsed.members, ["crates/cutlass-core", "crates/cutlass-mcp", "apps/desktop"]);
  assert.ok(parsed.dependencies.includes("tokio"));
  assert.ok(parsed.dependencies.includes("serde"));

  const analysis = buildRepoAnalysisFromRaw({
    owner: "1mrnewton",
    name: "cutlass",
    description: "Natural language video editor with Rust core and MCP server for desktop",
    defaultBranch: "main",
    primaryLanguage: "Rust",
    stars: 420,
    url: "https://github.com/1mrnewton/cutlass",
    treePaths: [
      "Cargo.toml",
      "README.md",
      "crates/cutlass-core/Cargo.toml",
      "crates/cutlass-core/src/lib.rs",
      "crates/cutlass-mcp/Cargo.toml",
      "crates/cutlass-mcp/src/main.rs",
      "apps/desktop/src/main.rs",
    ],
    cargoToml: cargo,
    readme: "# Cutlass\nRust-core timeline video editor with visual frame feedback and MCP server.",
  });

  assert.equal(analysis.repo, "1mrnewton/cutlass");
  assert.equal(analysis.hasRustWorkspace, true);
  assert.equal(analysis.hasDesktopTarget, true);
  assert.equal(analysis.hasMcpServer, true);
  assert.ok(analysis.capabilities.includes("video-timeline"));
  assert.ok(analysis.capabilities.includes("mcp-server"));
  assert.ok(analysis.cargoMembers.includes("crates/cutlass-mcp"));
});

test("generateMultiCrateWorkspace synthesizes Cargo workspace files and safe file read/write works", () => {
  const slug = "test-cutlass-ws";
  try {
    const analysis = buildRepoAnalysisFromRaw({
      owner: "1mrnewton",
      name: "cutlass",
      description: "Rust video editor with MCP server",
      defaultBranch: "main",
      primaryLanguage: "Rust",
      stars: 100,
      url: "https://github.com/1mrnewton/cutlass",
      treePaths: ["Cargo.toml", "crates/cutlass-mcp/Cargo.toml"],
    });

    const ws = generateMultiCrateWorkspace({
      slug,
      repoAnalysis: analysis,
      includeAndroidBridge: true,
    });

    assert.equal(ws.slug, slug);
    assert.equal(ws.language, "hybrid");
    assert.ok(ws.files.some((f) => f.relativePath === "Cargo.toml"));
    assert.ok(ws.files.some((f) => f.relativePath.endsWith("src/main.rs")));
    assert.ok(ws.files.some((f) => f.relativePath === ".workspace-meta.json"));
    assert.ok(ws.files.some((f) => f.relativePath.endsWith("MainActivity.kt")));
    assert.ok(ws.subLlmTrace.some((t) => t.to === "rust-llm" && Boolean(t.neuralFocus)));

    // Verify writeGeneratedFile updates file and blocks traversal
    const updated = writeGeneratedFile(slug, "README.md", "# Updated Cutlass Studio\n");
    assert.ok(updated !== null);
    const readBack = readGeneratedFile(slug, "README.md");
    assert.equal(readBack?.content, "# Updated Cutlass Studio\n");
    assert.equal(writeGeneratedFile(slug, "../../outside.txt", "blocked"), null);
    assert.equal(writeGeneratedFile("../bad", "README.md", "blocked"), null);

    assert.deepEqual(createWorkspaceEntry(slug, "assets/generated", "folder"), {
      ok: true,
      path: "assets/generated",
      kind: "folder",
    });
    assert.deepEqual(createWorkspaceEntry(slug, "assets/generated/icon.svg", "file"), {
      ok: true,
      path: "assets/generated/icon.svg",
      kind: "file",
    });
    assert.equal(readGeneratedFile(slug, "assets/generated/icon.svg")?.content, "");
    assert.deepEqual(createWorkspaceEntry(slug, "assets/generated/icon.svg", "file"), {
      ok: false,
      reason: "already-exists",
    });
    assert.deepEqual(createWorkspaceEntry(slug, "../outside", "folder"), {
      ok: false,
      reason: "invalid-path",
    });
    assert.ok(
      listGeneratedProjects()
        .find((project) => project.slug === slug)
        ?.folders?.includes("assets/generated")
    );
  } finally {
    deleteGeneratedProject(slug);
  }
});

test("localRouter routes GitHub repo analyzer and multi-crate Rust desktop requests properly", () => {
  const r1 = localRouter.route("1mrnewton/cutlass check karke uske jaisa project banao");
  assert.equal(r1.category, "app_builder");
  assert.equal(r1.target, "repo_analyzer");

  const learn = localRouter.route("library seekho: 1mrnewton/cutlass");
  assert.equal(learn.target, "repo_analyzer");

  const r2 = localRouter.route("rust desktop video editor workspace with mcp server banao");
  assert.equal(r2.category, "app_builder");
  assert.equal(r2.target, "apps");
});

test("buildFileTree creates Android Studio hierarchical folders-first tree", () => {
  const tree = buildFileTree([
    { path: "README.md", size: 200 },
    { path: "Cargo.toml", size: 300 },
    { path: "crates/core/src/lib.rs", size: 1200 },
    { path: "apps/desktop/src/main.rs", size: 400 },
  ]);

  assert.equal(tree[0]?.name, "apps");
  assert.equal(tree[0]?.kind, "folder");
  assert.equal(tree[1]?.name, "crates");
  assert.equal(tree[1]?.kind, "folder");
  assert.equal(tree[2]?.name, "Cargo.toml");
  assert.equal(tree[2]?.kind, "file");
  assert.equal(tree[3]?.name, "README.md");

  const expanded = collectInitialExpandedFolders(tree, 2);
  assert.ok(expanded.has("apps"));
  assert.ok(expanded.has("crates"));
  assert.ok(expanded.has("crates/core"));
  assert.equal(detectEditorLanguage("crates/core/src/lib.rs"), "Rust");
  assert.equal(detectEditorLanguage("Cargo.toml"), "TOML");
});
