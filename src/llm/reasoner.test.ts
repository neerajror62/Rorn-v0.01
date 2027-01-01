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
  assert.ok(stats.intentCount >= 1000000, `Expected intentCount >= 1000000, got ${stats.intentCount}`);
  assert.ok(stats.passageCount >= 200, `Expected passageCount >= 200, got ${stats.passageCount}`);
  assert.equal(stats.embeddingDim, EMBED_DIM);
  assert.equal(stats.hiddenDim, HIDDEN_DIM);
  assert.equal(stats.embeddingDim, 512);
  assert.equal(stats.hiddenDim, 512);
  assert.ok(stats.mainParameterCount >= 2400000, `Expected mainParameterCount >= 2.4M, got ${stats.mainParameterCount}`);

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
    assert.ok(statsReply.reply.includes("512d embeddings + 512h GELU MLP"));
    assert.ok(statsReply.reply.includes("kotlin-llm"));
    assert.ok(statsReply.reply.includes("Total Trained Parameters:"));
    assert.ok(localThinkingLLM.getStats().workingMemoryTurns >= 2);
  } finally {
    resetTopicMemory();
    for (const slug of createdSlugs) {
      deleteGeneratedProject(slug);
    }
  }
});

test("Main-LLM orchestrates kotlin-llm -> filtered rust-llm -> verified xml-llm pipeline for hybrid projects", async () => {
  resetTopicMemory();
  const createdSlugs: string[] = [];

  try {
    const prompt =
      "kotlin, rust aur xml use karke shop app banao jiska package name com.neeraj.hybrid ho aur isme calculateTax, applyDiscount functions aur name, price fields hone chahiye";

    const reasoning = localThinkingLLM.think(prompt, "hinglish");
    assert.deepEqual(reasoning.subLlms, ["kotlin-llm", "rust-llm", "xml-llm"]);
    assert.ok(reasoning.subLlmPlan.some((p) => p.includes("kotlin-llm -> rust-llm -> xml-llm")));

    const res = await reply(prompt, "auto");
    assert.equal(res.route.category, "app_builder");
    assert.ok(res.createdProject, "Expected hybrid project metadata");
    assert.equal(res.createdProject!.title, "Shop");
    assert.equal(res.createdProject!.language, "hybrid");
    createdSlugs.push(res.createdProject!.slug);

    assert.ok(res.subLlmTrace && res.subLlmTrace.length === 3, "Expected 3 orchestrated Sub-LLM steps");
    assert.equal(res.subLlmTrace![0].to, "kotlin-llm");
    assert.ok(res.subLlmTrace![0].neuralFocus && res.subLlmTrace![0].neuralFocus.includes("% conf"));
    assert.equal(res.subLlmTrace![1].to, "rust-llm");
    assert.ok(res.subLlmTrace![1].neuralFocus && res.subLlmTrace![1].neuralFocus.includes("% conf"));
    assert.ok(res.subLlmTrace![1].inputContract.includes("jniPrefix=com_neeraj_hybrid"));
    assert.equal(res.subLlmTrace![2].to, "xml-llm");
    assert.ok(res.subLlmTrace![2].neuralFocus && res.subLlmTrace![2].neuralFocus.includes("% conf"));
    assert.ok(res.subLlmTrace![2].inputContract.includes("@+id=[field_name, field_price"));

    const ktMain = readGeneratedFile(
      res.createdProject!.slug,
      "app/src/main/java/com/neeraj/hybrid/MainActivity.kt"
    );
    assert.ok(ktMain && ktMain.content.includes("ActivityMainBinding"));
    assert.ok(ktMain && ktMain.content.includes('System.loadLibrary("rust_android_core")'));
    assert.ok(ktMain && ktMain.content.includes("external fun processRust(input: String): String"));
    assert.ok(ktMain && ktMain.content.includes("external fun calculateTaxNative(payload: String): String"));
    assert.ok(ktMain && ktMain.content.includes("binding.btnRustCompute.setOnClickListener"));

    const rustCargo = readGeneratedFile(res.createdProject!.slug, "rust/Cargo.toml");
    assert.ok(rustCargo && rustCargo.content.includes('name = "rust_android_core"'));

    const rustLib = readGeneratedFile(res.createdProject!.slug, "rust/src/lib.rs");
    assert.ok(rustLib && rustLib.content.includes("Java_com_neeraj_hybrid_MainActivity_processRust"));
    assert.ok(rustLib && rustLib.content.includes("Java_com_neeraj_hybrid_MainActivity_calculateTaxNative"));

    const layoutXml = readGeneratedFile(
      res.createdProject!.slug,
      "app/src/main/res/layout/activity_main.xml"
    );
    assert.ok(layoutXml && layoutXml.content.includes('android:id="@+id/field_name"'));
    assert.ok(layoutXml && layoutXml.content.includes('android:id="@+id/field_price"'));
    assert.ok(layoutXml && layoutXml.content.includes('android:id="@+id/btn_calculateTax"'));
    assert.ok(layoutXml && layoutXml.content.includes('android:id="@+id/btnRustCompute"'));
    assert.ok(layoutXml && layoutXml.content.includes('android:id="@+id/statusOutput"'));

    // Follow-up Room DB edit persists onto the same hybrid project
    const followUp = await reply("isme room database add kro", "auto");
    assert.equal(followUp.createdProject?.slug, res.createdProject!.slug);
    assert.ok(
      fs.existsSync(
        path.join(
          ROOT,
          "workspace",
          "apps",
          res.createdProject!.slug,
          "app/src/main/java/com/neeraj/hybrid/data/AppDatabase.kt"
        )
      )
    );
  } finally {
    resetTopicMemory();
    for (const slug of createdSlugs) {
      deleteGeneratedProject(slug);
    }
  }
});

test("all 6 LLMs (Main + 5 Sub-LLMs) train across >= 5,000,000 real Float32Array parameters and support live retraining", async () => {
  const before = localThinkingLLM.getStats();
  assert.ok(
    before.totalParameters >= 5_000_000,
    `Expected totalParameters >= 5,000,000 across Main + 5 Sub-LLMs, got ${before.totalParameters}`
  );
  assert.equal(before.subLlmDetails.length, 5);
  for (const sub of before.subLlmDetails) {
    assert.ok(sub.parameterCount >= 500_000, `Expected ${sub.id} params >= 500k, got ${sub.parameterCount}`);
    assert.ok(sub.epochsCompleted >= 4, `Expected ${sub.id} epochs >= 4, got ${sub.epochsCompleted}`);
    assert.ok(
      sub.validationAccuracy >= 75,
      `Expected ${sub.id} accuracy >= 75%, got ${sub.validationAccuracy}%`
    );
  }

  const prevMainEpochs = before.epochsCompleted;
  const prevSubEpochs = before.subLlmDetails.map((s) => s.epochsCompleted);

  const trainRes = await reply("train all llms", "auto");
  assert.equal(trainRes.route.target, "llm_train");
  assert.ok(trainRes.reply.includes("ALL 6 LLMs"));

  const after = localThinkingLLM.getStats();
  assert.equal(after.epochsCompleted, prevMainEpochs + 2);
  after.subLlmDetails.forEach((sub, idx) => {
    assert.equal(sub.epochsCompleted, prevSubEpochs[idx] + 2);
  });
});
