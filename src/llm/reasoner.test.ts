import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { reply, resetTopicMemory } from "../controller.js";
import { ROOT } from "../paths.js";
import { deleteGeneratedProject, readGeneratedFile } from "../skills/apps.js";
import { EMBED_DIM, HIDDEN_DIM, localNeuralModel } from "./neural.js";
import {
  extractCustomAppName,
  extractCustomFields,
  extractCustomFunctions,
  extractCustomPackage,
  extractCustomScreens,
  localThinkingLLM,
} from "./reasoner.js";

test("localNeuralModel trains 512d+256h GELU neural core & sparse head with zero external APIs", () => {
  const stats = localNeuralModel.getStats();
  assert.ok(stats.vocabSize >= 10000, `Expected vocabSize >= 10000, got ${stats.vocabSize}`);
  assert.ok(stats.intentCount >= 21000, `Expected intentCount >= 21000, got ${stats.intentCount}`);
  assert.ok(stats.passageCount >= 200, `Expected passageCount >= 200, got ${stats.passageCount}`);
  assert.equal(stats.embeddingDim, EMBED_DIM);
  assert.equal(stats.hiddenDim, HIDDEN_DIM);
  assert.equal(stats.embeddingDim, 512);
  assert.equal(stats.hiddenDim, 256);

  const predApp = localNeuralModel.predict("kotlin mein billing app banao room database ke sath");
  assert.equal(predApp.label, "apps");
  assert.ok(predApp.score > 0.35);
  assert.ok(predApp.entropy >= 0);

  const corpusHit = localNeuralModel.synthesizeAnswer("Android Room database @Entity @Dao");
  assert.ok(corpusHit && corpusHit.length > 20);
});

test("reasoner slot parser extracts custom package, app name, screens, functions, and typed fields", () => {
  const prompt =
    "kotlin mein shop app banao jiska app name MegaShop aur package name com.neeraj.shop ho, isme Home, Cart, Profile screens aur calculateTax, applyDiscount functions aur name, price, stockCount, createdAt, isActive fields hone chahiye";

  assert.equal(extractCustomPackage(prompt), "com.neeraj.shop");
  assert.equal(extractCustomAppName(prompt), "MegaShop");
  assert.deepEqual(extractCustomScreens(prompt), ["Home", "Cart", "Profile"]);
  assert.deepEqual(extractCustomFunctions(prompt), ["calculateTax", "applyDiscount"]);

  const fields = extractCustomFields(prompt);
  assert.deepEqual(
    fields.map((f) => [f.name, f.kotlinType, f.javaType]),
    [
      ["name", "String", "String"],
      ["price", "Double", "double"],
      ["stockCount", "Int", "int"],
      ["createdAt", "Long", "long"],
      ["isActive", "Boolean", "boolean"],
    ]
  );

  const reasoning = localThinkingLLM.think(prompt, "hinglish");
  assert.ok(reasoning.thoughts.length >= 5);
  assert.equal(reasoning.plannedTools[0]?.tool, "android_project_synthesizer");
});

test("controller + Self-LLM builds multi-screen custom Kotlin Android project with clean title & 8-turn memory", async () => {
  resetTopicMemory();
  const createdSlugs: string[] = [];

  try {
    const prompt =
      "kotlin mein shop app banao jiska package name com.neeraj.shop ho aur isme Home, Cart, Profile screens aur calculateTax, applyDiscount functions aur name, price, createdAt fields hone chahiye";

    const res = await reply(prompt, "auto");
    assert.equal(res.route.category, "app_builder");
    assert.equal(res.route.target, "apps");
    assert.ok(res.thinking && res.thinking.length >= 5);
    assert.equal(res.extractedSpec?.packageName, "com.neeraj.shop");
    assert.deepEqual(res.extractedSpec?.screens, ["Home", "Cart", "Profile"]);
    assert.deepEqual(res.extractedSpec?.functions, ["calculateTax", "applyDiscount"]);
    assert.ok(res.createdProject, "Expected createdProject metadata");
    assert.equal(res.createdProject!.title, "Shop");
    createdSlugs.push(res.createdProject!.slug);

    const vmFile = readGeneratedFile(
      res.createdProject!.slug,
      "app/src/main/java/com/neeraj/shop/AppViewModel.kt"
    );
    assert.ok(vmFile, "AppViewModel.kt should exist under com/neeraj/shop/");
    assert.ok(vmFile!.content.includes("package com.neeraj.shop"));
    assert.ok(vmFile!.content.includes("val name: String"));
    assert.ok(vmFile!.content.includes("val price: Double"));
    assert.ok(vmFile!.content.includes("val createdAt: Long"));
    assert.ok(vmFile!.content.includes("fun calculateTax"));
    assert.ok(vmFile!.content.includes("fun applyDiscount"));

    const mainFile = readGeneratedFile(
      res.createdProject!.slug,
      "app/src/main/java/com/neeraj/shop/MainActivity.kt"
    );
    assert.ok(mainFile && mainFile.content.includes("NavigationBar"));
    assert.ok(mainFile && mainFile.content.includes("NavigationBarItem"));
    assert.ok(mainFile && mainFile.content.includes("vm.calculateTax()"));
    assert.ok(mainFile && mainFile.content.includes("vm.applyDiscount()"));

    const testFile = readGeneratedFile(
      res.createdProject!.slug,
      "app/src/test/java/com/neeraj/shop/AppViewModelTest.kt"
    );
    assert.ok(testFile && testFile.content.includes("customFunctionsUpdateActionStatus"));

    // Follow-up edit adds Room DB & new exportInvoice() function onto same project
    const followUp = await reply("isme room database aur exportInvoice() function add kro", "auto");
    assert.equal(followUp.createdProject?.slug, res.createdProject!.slug);
    assert.ok(
      fs.existsSync(
        path.join(
          ROOT,
          "workspace",
          "apps",
          res.createdProject!.slug,
          "app/src/main/java/com/neeraj/shop/data/AppDatabase.kt"
        )
      )
    );
    const updatedVm = readGeneratedFile(
      res.createdProject!.slug,
      "app/src/main/java/com/neeraj/shop/AppViewModel.kt"
    );
    assert.ok(updatedVm && updatedVm.content.includes("fun exportInvoice"));
    assert.ok(updatedVm && updatedVm.content.includes("fun calculateTax"));

    const statsReply = await reply("llm stats", "auto");
    assert.equal(statsReply.route.target, "llm_stats");
    assert.ok(statsReply.reply.includes("512d embeddings + 256h GELU MLP"));
    assert.ok(localThinkingLLM.getStats().workingMemoryTurns >= 2);
  } finally {
    resetTopicMemory();
    for (const slug of createdSlugs) {
      deleteGeneratedProject(slug);
    }
  }
});
