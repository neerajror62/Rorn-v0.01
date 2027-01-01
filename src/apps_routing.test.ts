import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { ROOT } from "./paths";
import { localRouter } from "./router";
import {
  deleteGeneratedProject,
  generateProject,
  listGeneratedProjects,
  readGeneratedFile,
  resetActiveProject,
  runWithMeta,
} from "./skills/apps";

test("routes natural chat Android app creation and follow-up edits to app_builder / apps", () => {
  const cases = [
    "kotlin mein notes app create kro",
    "mujhe kotlin mein ek weather app chahiye",
    "compose me quiz game create kro",
    "java me stopwatch bana do",
    "c++ ndk mein camera app banao",
    "rust jni mein expense tracker android app create kro",
    "kotlin, rust aur xml use karke shop app banao",
    "xml mein login android app banao",
    "एंड्रॉइड में नोट्स ऐप बनाओ",
    "isme search bar aur room database add kro",
  ];

  for (const prompt of cases) {
    const decision = localRouter.route(prompt);
    assert.equal(decision.category, "app_builder", `Expected app_builder for: ${prompt}`);
    assert.equal(decision.target, "apps", `Expected apps target for: ${prompt}`);
  }
});

test("keeps Rust planner and Android explanatory questions routed accurately", () => {
  const rustPlan = localRouter.route("rust mein prime numbers program likho");
  assert.equal(rustPlan.category, "rust_planner");
  assert.equal(rustPlan.target, "planner");

  const knowledgeArch = localRouter.route("Android app structure kaise hota hai?");
  assert.equal(knowledgeArch.category, "knowledge_lookup");
  assert.equal(knowledgeArch.target, "knowledge");

  const knowledgeDb = localRouter.route("Android database kaise banayein?");
  assert.equal(knowledgeDb.category, "knowledge_lookup");
});

test("synthesizes feature-aware multi-file projects and supports conversational follow-up edits", () => {
  const createdSlugs: string[] = [];
  resetActiveProject();
  try {
    const kt = generateProject("kotlin mein notes app create kro");
    createdSlugs.push(kt.slug);
    assert.equal(kt.language, "kotlin");
    assert.equal(kt.domain, "notes");
    assert.ok(fs.existsSync(path.join(kt.baseDir, "app/src/main/java/com/example/noteskotlin/MainActivity.kt")));

    // Conversational follow-up adds search, Room DB, and Dark Theme directly to active project
    const updated = runWithMeta("isme search bar, dark mode aur room database add kro");
    assert.equal(updated.project.slug, kt.slug);
    assert.equal(updated.project.features.search, true);
    assert.equal(updated.project.features.database, true);
    assert.equal(updated.project.features.darkTheme, true);
    assert.ok(fs.existsSync(path.join(kt.baseDir, "app/src/main/java/com/example/noteskotlin/data/AppDatabase.kt")));
    assert.ok(fs.existsSync(path.join(kt.baseDir, "app/src/main/java/com/example/noteskotlin/ui/theme/Theme.kt")));

    const diskMain = readGeneratedFile(kt.slug, "app/src/main/java/com/example/noteskotlin/MainActivity.kt");
    assert.ok(diskMain && diskMain.content.includes("Search"));
    assert.equal(readGeneratedFile(kt.slug, "../../package.json"), null);

    const weather = generateProject("mujhe kotlin mein ek weather app with dark mode chahiye");
    createdSlugs.push(weather.slug);
    assert.equal(weather.domain, "weather");
    assert.ok(fs.existsSync(path.join(weather.baseDir, "app/src/main/java/com/example/weatherkotlin/data/ApiService.kt")));

    const listed = listGeneratedProjects();
    for (const slug of createdSlugs) {
      assert.ok(
        listed.some((p) => p.slug === slug && p.files.length >= 6),
        `Expected ${slug} in listGeneratedProjects()`
      );
    }
  } finally {
    resetActiveProject();
    for (const slug of createdSlugs) {
      deleteGeneratedProject(slug);
    }
  }
});

test("intents.json contains 1,000,000+ unique entries and classifies all 6 categories accurately", () => {
  const intentsPath = path.join(ROOT, "data", "intents.json");
  const raw = JSON.parse(fs.readFileSync(intentsPath, "utf-8")) as Record<string, string[]>;
  const seen = new Set<string>();
  let total = 0;

  for (const [label, entries] of Object.entries(raw)) {
    assert.ok(entries.length >= 100000, `Expected >= 100000 intents in ${label}, got ${entries.length}`);
    for (const entry of entries) {
      const key = entry.trim().toLowerCase();
      assert.ok(key.length > 0, `Empty intent found in ${label}`);
      assert.equal(seen.has(key), false, `Duplicate intent found: ${entry}`);
      seen.add(key);
      total++;
    }
  }

  assert.ok(total >= 1000000, `Expected >= 1000000 total intents, got ${total}`);

  assert.equal(localRouter.classifyIntent("kotlin coroutines stateflow vs sharedflow").label, "knowledge");
  assert.equal(localRouter.classifyIntent("card flip 3d animation in compose").label, "animation");
  assert.equal(localRouter.classifyIntent("mujhe kotlin mein ek notes app chahiye").label, "apps");
  assert.equal(localRouter.classifyIntent("debug ConcurrentModificationException step by step").label, "code_analyzer");
  assert.equal(localRouter.classifyIntent("write rust program to count word frequency from data.txt").label, "rust_planner");
  assert.equal(localRouter.classifyIntent("namaste kaise ho").label, "other");
});
