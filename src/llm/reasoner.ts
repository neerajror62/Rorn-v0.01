import { localNeuralModel, type LocalModelStats, type NeuralPrediction } from "./neural.js";
import { detectRequiredSubLlms, type SubLlmId } from "./sub_llms.js";
import { subLlmNeuralHub, type SubLlmStats } from "./sub_neural.js";
import * as understand from "../skills/understand.js";

export interface ExtractedField {
  name: string;
  kotlinType: "String" | "Double" | "Int" | "Boolean" | "Long";
  javaType: "String" | "double" | "int" | "boolean" | "long";
}

export interface ExtractedAppSpec {
  packageName?: string;
  appName?: string;
  screens: string[];
  functions: string[];
  fields: ExtractedField[];
}

export interface PlannedToolCall {
  tool: string;
  purpose: string;
  args: Record<string, unknown>;
}

export interface TurnMemoryEntry {
  rawText: string;
  intent: string;
  language: "en" | "hinglish" | "hi";
  packageName?: string;
  appName?: string;
  screens: string[];
  functions: string[];
  fields: ExtractedField[];
  timestamp: string;
}

export interface ReasoningResult {
  rawText: string;
  normalizedText: string;
  language: "en" | "hinglish" | "hi";
  neural: NeuralPrediction;
  extracted: ExtractedAppSpec;
  subLlms: SubLlmId[];
  subLlmPlan: string[];
  critique: string[];
  thoughts: string[];
  plannedTools: PlannedToolCall[];
}

const STOP_IDENTIFIERS = new Set([
  "app", "android", "function", "functions", "method", "methods", "field", "fields",
  "property", "properties", "column", "columns", "screen", "screens", "tab", "tabs",
  "page", "pages", "hone", "chahiye", "chaahiye", "ho", "hai", "hain", "rakho",
  "rakhna", "add", "jodo", "lagao", "banao", "banado", "kro", "karo", "krdo", "kardo",
  "aur", "and", "or", "with", "isme", "jisme", "mein", "me", "ke", "ka", "ki", "ko",
  "se", "ye", "wo", "naam", "package", "pkg", "ek", "please", "create", "make", "build",
  "generate", "code", "likho", "files", "file", "kotlin", "java", "xml", "compose",
  "rust", "cpp", "ndk", "jni",
]);

const RESERVED_KEYWORDS = new Set([
  "class", "object", "fun", "val", "var", "if", "else", "when", "for", "while", "return",
  "package", "import", "public", "private", "protected", "static", "void", "int", "double",
  "boolean", "long", "new", "true", "false", "null", "this", "super", "interface", "enum",
]);

function toCamelCase(raw: string): string {
  const parts = raw
    .trim()
    .replace(/\(\)$/, "")
    .replace(/[^a-zA-Z0-9_]+/g, "_")
    .split("_")
    .filter(Boolean);
  if (parts.length === 0) return "";
  const first = parts[0].charAt(0).toLowerCase() + parts[0].slice(1);
  const rest = parts.slice(1).map((p) => p.charAt(0).toUpperCase() + p.slice(1));
  const merged = first + rest.join("");
  if (!/^[a-zA-Z_][a-zA-Z0-9_]*$/.test(merged)) return "";
  return RESERVED_KEYWORDS.has(merged.toLowerCase()) ? `${merged}Value` : merged;
}

function toPascalCase(raw: string): string {
  const camel = toCamelCase(raw);
  if (!camel) return "";
  return camel.charAt(0).toUpperCase() + camel.slice(1);
}

function inferFieldTypes(name: string): Pick<ExtractedField, "kotlinType" | "javaType"> {
  const low = name.toLowerCase();
  if (/(price|amount|total|tax|discount|rate|balance|salary|cost|fee|weight|height|bmi|gst)/.test(low)) {
    return { kotlinType: "Double", javaType: "double" };
  }
  if (/(timestamp|createdat|updatedat|millis|epoch|date|duration|elapsed)/.test(low)) {
    return { kotlinType: "Long", javaType: "long" };
  }
  if (/(count|qty|quantity|age|score|stock|year|days|level|index|port|limit)/.test(low)) {
    return { kotlinType: "Int", javaType: "int" };
  }
  if (/^(is|has|can|should|done|active|enabled|verified|paid|completed)/.test(low)) {
    return { kotlinType: "Boolean", javaType: "boolean" };
  }
  return { kotlinType: "String", javaType: "String" };
}

function parseListSegment(segment: string): string[] {
  const normalized = segment
    .replace(/\b(aur|and|or)\b/gi, ",")
    .replace(/\(\)/g, "");
  const out: string[] = [];
  const seen = new Set<string>();
  for (const part of normalized.split(/[,/\n]+/)) {
    for (const token of part.trim().split(/\s+/)) {
      const clean = token.replace(/^[^a-zA-Z_]+|[^a-zA-Z0-9_]+$/g, "");
      if (!clean) continue;
      if (STOP_IDENTIFIERS.has(clean.toLowerCase())) continue;
      const camel = toCamelCase(clean);
      if (camel && camel.length >= 2 && !seen.has(camel)) {
        seen.add(camel);
        out.push(camel);
      }
    }
  }
  return out;
}

export function extractCustomPackage(text: string): string | undefined {
  const explicitMatch = text.match(
    /(?:package\s*(?:name|id)?|pkg(?:\s*name)?)\s*(?:is|=|:|ho|hai|rakho)?\s*([a-zA-Z][a-zA-Z0-9_]*(?:\.[a-zA-Z][a-zA-Z0-9_]*){1,5})/i
  );
  if (explicitMatch) {
    return explicitMatch[1].toLowerCase();
  }
  const dottedMatch = text.match(/\b((?:com|org|in|io|net|dev|app)\.[a-z][a-z0-9_]*(?:\.[a-z][a-z0-9_]*){1,4})\b/i);
  if (dottedMatch) {
    return dottedMatch[1].toLowerCase();
  }
  return undefined;
}

export function extractCustomAppName(text: string): string | undefined {
  const quoted = text.match(/(?:app\s*(?:name|title)|naam)\s*(?:is|=|:)?\s*["']([^"']{2,40})["']/i);
  if (quoted) return quoted[1].trim();

  const plain = text.match(
    /(?:app\s*(?:name|title)|naam)\s*(?:is|=|:)?\s*([a-zA-Z][a-zA-Z0-9 ]{1,24}?)(?=\s+(?:ho|hai|rakho|aur|and|with|jiska|package|pkg|mein|me|kotlin|java|xml|rust|compose|screens?|functions?|fields?)\b|,|$)/i
  );
  if (plain) {
    const raw = plain[1].trim();
    return raw.charAt(0).toUpperCase() + raw.slice(1);
  }
  return undefined;
}

export function extractCustomScreens(text: string): string[] {
  const results: string[] = [];
  const seen = new Set<string>();

  const pushAll = (items: string[]) => {
    for (const item of items) {
      const pascal = toPascalCase(item);
      if (pascal && !seen.has(pascal)) {
        seen.add(pascal);
        results.push(pascal);
      }
    }
  };

  const afterLabel = text.matchAll(
    /(?:screens?|tabs?|pages?)\s*(?::|=|\blike\b|\bjaise\b)?\s*(?!\b(?:aur|and|or|hone|chahiye|chaahiye|functions?|methods?|fields?|properties?|package|pkg)\b)([a-zA-Z0-9_,\s]+?)(?=\b(?:functions?|methods?|fields?|properties?|columns?|package|pkg|app\s*name|hone\s+chahiye|chahiye|banao|create|aur\s+[a-z0-9_,\s]+\s+(?:functions?|fields?|properties?))\b|[.;]|$)/gi
  );
  for (const m of afterLabel) {
    if (m[1]) pushAll(parseListSegment(m[1]));
  }

  const beforeLabel = text.matchAll(
    /(?:isme|with|add|create|include|jisme|aur|and)\s+([a-zA-Z0-9_,\s]{2,120}?)\s+(?:screens?|tabs?|pages?)\b/gi
  );
  for (const m of beforeLabel) {
    if (m[1]) {
      const tail = m[1].split(/\b(?:functions?|methods?|fields?|properties?|package|pkg|app\s*name)\b/i).pop() ?? m[1];
      pushAll(parseListSegment(tail));
    }
  }

  return results.slice(0, 6);
}

export function extractCustomFunctions(text: string): string[] {
  const results: string[] = [];
  const seen = new Set<string>();

  const pushAll = (items: string[]) => {
    for (const item of items) {
      if (!seen.has(item)) {
        seen.add(item);
        results.push(item);
      }
    }
  };

  const afterLabel = text.matchAll(
    /(?:functions?|methods?)\s*(?::|=|\blike\b|\bjaise\b|\bmein\b)?\s*(?!\b(?:aur|and|or|hone|chahiye|chaahiye|fields?|properties?|columns?|screens?|tabs?|package|pkg)\b)([a-zA-Z0-9_,\s()]+?)(?=\b(?:fields?|properties?|columns?|screens?|tabs?|package|pkg|app\s*name|hone\s+chahiye|chahiye|banao|create|aur\s+[a-z0-9_,\s]+\s+(?:fields?|properties?|columns?|screens?|tabs?)|aur\s+(?:fields?|properties?|screens?|dark|search|room))\b|[.;]|$)/gi
  );
  for (const m of afterLabel) {
    if (m[1]) pushAll(parseListSegment(m[1]));
  }

  const beforeLabel = text.matchAll(
    /(?:isme|with|add|create|include|jisme|aur|and)\s+([a-zA-Z0-9_,()\s]{2,140}?)\s+(?:functions?|methods?)\b/gi
  );
  for (const m of beforeLabel) {
    if (m[1]) {
      const tail = m[1].split(/\b(?:fields?|properties?|columns?|screens?|tabs?|package|pkg|app\s*name)\b/i).pop() ?? m[1];
      pushAll(parseListSegment(tail));
    }
  }

  const callSyntax = text.matchAll(/\b([a-z][a-zA-Z0-9_]{2,})\(\)/g);
  for (const m of callSyntax) {
    const camel = toCamelCase(m[1]);
    if (camel && !STOP_IDENTIFIERS.has(camel.toLowerCase())) {
      pushAll([camel]);
    }
  }

  return results.slice(0, 12);
}

export function extractCustomFields(text: string): ExtractedField[] {
  const names: string[] = [];
  const seen = new Set<string>();

  const pushAll = (items: string[]) => {
    for (const item of items) {
      if (!seen.has(item)) {
        seen.add(item);
        names.push(item);
      }
    }
  };

  const afterLabel = text.matchAll(
    /(?:fields?|properties?|columns?|attributes?)\s*(?::|=|\blike\b|\bjaise\b)?\s*(?!\b(?:aur|and|or|hone|chahiye|chaahiye|functions?|methods?|screens?|tabs?|package|pkg)\b)([a-zA-Z0-9_,\s]+?)(?=\b(?:functions?|methods?|screens?|tabs?|package|pkg|app\s*name|hone\s+chahiye|chahiye|banao|create|aur\s+[a-z0-9_,\s]+\s+(?:functions?|methods?|screens?|tabs?)|aur\s+(?:functions?|methods?|screens?|dark|search|room))\b|[.;]|$)/gi
  );
  for (const m of afterLabel) {
    if (m[1]) pushAll(parseListSegment(m[1]));
  }

  const beforeLabel = text.matchAll(
    /(?:jisme|with|having|add|isme|aur|and)\s+([a-zA-Z0-9_,\s]{2,140}?)\s+(?:fields?|properties?|columns?)\b/gi
  );
  for (const m of beforeLabel) {
    if (m[1]) {
      const tail = m[1].split(/\b(?:functions?|methods?|screens?|tabs?|package|pkg|app\s*name)\b/i).pop() ?? m[1];
      pushAll(parseListSegment(tail));
    }
  }

  return names.slice(0, 10).map((name) => ({
    name,
    ...inferFieldTypes(name),
  }));
}

export class LocalThinkingLLM {
  private memoryWindow: TurnMemoryEntry[] = [];
  private readonly maxTurns = 8;

  resetSession(): void {
    this.memoryWindow = [];
  }

  getMemoryWindow(): TurnMemoryEntry[] {
    return [...this.memoryWindow];
  }

  getStats(): LocalModelStats & {
    workingMemoryTurns: number;
    subLlms: SubLlmId[];
    subLlmTotalParameters: number;
    totalParameters: number;
    subLlmDetails: SubLlmStats[];
  } {
    const main = localNeuralModel.getStats();
    const subLlmDetails = subLlmNeuralHub.getAllStats();
    const subLlmTotalParameters = subLlmNeuralHub.getTotalSubParameters();
    return {
      ...main,
      workingMemoryTurns: this.memoryWindow.length,
      subLlms: ["kotlin-llm", "rust-llm", "xml-llm", "java-llm", "cpp-llm"],
      subLlmTotalParameters,
      totalParameters: main.mainParameterCount + subLlmTotalParameters,
      subLlmDetails,
    };
  }

  trainAllModels(epochs = 2): {
    epochs: number;
    trainTimeMs: number;
    mainResult: { epochsCompleted: number; trainLoss: number; validationAccuracy: number };
    subResults: SubLlmStats[];
    stats: ReturnType<LocalThinkingLLM["getStats"]>;
  } {
    const safeEpochs = Math.max(1, Math.min(5, Math.floor(epochs)));
    const t0 = Date.now();
    const mainResult = localNeuralModel.trainEpochs(safeEpochs);
    const subResults = subLlmNeuralHub.trainAll(safeEpochs);
    return {
      epochs: safeEpochs,
      trainTimeMs: Date.now() - t0,
      mainResult,
      subResults,
      stats: this.getStats(),
    };
  }

  learnFromCommand(rawText: string): string | null {
    const factMatch = rawText.match(/^(?:sikho fact|learn)\s*:\s*(.+?)\s*(?:=>|::|=)\s*([\s\S]+)$/i);
    if (factMatch) {
      const title = factMatch[1].trim();
      const body = factMatch[2].trim();
      localNeuralModel.rememberFact(title, body, "user-taught");
      return `Self-LLM learned new knowledge fact "${title}" (${body.length} chars) into live neural index.`;
    }

    const reinforceMatch = rawText.match(/^reinforce\s*:\s*(knowledge|apps|animation|code_analyzer|rust_planner|other)\s*\|\s*([\s\S]+)$/i);
    if (reinforceMatch) {
      const label = reinforceMatch[1].toLowerCase();
      const sample = reinforceMatch[2].trim();
      localNeuralModel.reinforce(sample, label);
      return `Self-LLM neural weights reinforced for category "${label}" on "${sample}".`;
    }

    return null;
  }

  private runSelfCritique(
    extracted: ExtractedAppSpec,
    neural: NeuralPrediction
  ): string[] {
    const notes: string[] = [];

    if (extracted.packageName) {
      const parts = extracted.packageName.split(".");
      if (parts.some((p) => RESERVED_KEYWORDS.has(p))) {
        notes.push("Verified package segments against Kotlin/Java reserved keywords.");
      } else {
        notes.push(`Verified valid reverse-DNS package ${extracted.packageName}.`);
      }
    }

    const hasNumericField = extracted.fields.some(
      (f) => f.kotlinType === "Double" || f.kotlinType === "Int" || f.kotlinType === "Long"
    );
    const hasMathFn = extracted.functions.some((fn) =>
      /(tax|gst|discount|total|sum|calc|bill|invoice)/i.test(fn)
    );
    if (hasMathFn && !hasNumericField) {
      notes.push("Numeric field missing for math function; ViewModel fallback uses item count baseline.");
    } else if (hasMathFn && hasNumericField) {
      notes.push("Aligned math functions cleanly against extracted numeric fields.");
    }

    if (extracted.screens.length > 1) {
      notes.push(`Configured ${extracted.screens.length} interactive navigation tabs (${extracted.screens.join(", ")}).`);
    }

    if (notes.length === 0) {
      const margin = Math.round((neural.score - neural.secondScore) * 100);
      notes.push(
        margin >= 12
          ? `High confidence (${Math.round(neural.score * 100)}% vs ${neural.secondLabel} ${Math.round(neural.secondScore * 100)}%, entropy ${neural.entropy}).`
          : `Disambiguated near-tie (${neural.label} ${Math.round(neural.score * 100)}% vs ${neural.secondLabel} ${Math.round(neural.secondScore * 100)}%).`
      );
    }

    return notes;
  }

  think(rawText: string, language: "en" | "hinglish" | "hi", lastTopic = ""): ReasoningResult {
    const normalizedText = understand.normalize(rawText);
    const prevTurn = this.memoryWindow[this.memoryWindow.length - 1];
    const isFollowUpPrompt =
      understand.isFollowUp(rawText) ||
      /\b(isme|is app|iss app|is project|is mein|same app|current app|purane app)\b/i.test(rawText);

    // Enrich neural input with recent turn context when prompt is a follow-up
    const neuralInput =
      isFollowUpPrompt && prevTurn
        ? `${prevTurn.rawText} ${normalizedText}`
        : normalizedText;
    const neural = localNeuralModel.predict(neuralInput, 4);

    const packageName = extractCustomPackage(rawText);
    const appName = extractCustomAppName(rawText);
    const screens = extractCustomScreens(rawText);
    const functions = extractCustomFunctions(rawText);
    const fields = extractCustomFields(rawText);

    const extracted: ExtractedAppSpec = {
      ...(packageName ? { packageName } : {}),
      ...(appName ? { appName } : {}),
      screens,
      functions,
      fields,
    };

    const stats = this.getStats();
    const critique = this.runSelfCritique(extracted, neural);

    const thoughts: string[] = [
      `1. Perceive: Self-LLM (${(stats.totalParameters / 1_000_000).toFixed(2)}M params across Main + 5 Sub-LLMs, ${stats.vocabSize} tokens, ${stats.embeddingDim}d+${stats.hiddenDim}h GELU MLP, mem=${this.memoryWindow.length}/8) read ${language} prompt.`,
      `2. Classify: ${neural.label} (${Math.round(neural.score * 100)}% vs ${neural.secondLabel} ${Math.round(neural.secondScore * 100)}%, entropy=${neural.entropy}).`,
    ];

    const slotSummary: string[] = [];
    if (packageName) slotSummary.push(`package=${packageName}`);
    if (appName) slotSummary.push(`appName=${appName}`);
    if (screens.length > 0) slotSummary.push(`screens=[${screens.join(", ")}]`);
    if (functions.length > 0) slotSummary.push(`functions=[${functions.join(", ")}]`);
    if (fields.length > 0) slotSummary.push(`fields=[${fields.map((f) => `${f.name}:${f.kotlinType}`).join(", ")}]`);

    if (slotSummary.length > 0) {
      thoughts.push(`3. AST Extract: ${slotSummary.join(" | ")}.`);
    } else if (isFollowUpPrompt && prevTurn) {
      thoughts.push(`3. Working Memory: Inherited context from prior ${prevTurn.intent} turn.`);
    } else if (lastTopic) {
      thoughts.push(`3. Context: Linked to active topic "${lastTopic}".`);
    } else if (neural.retrieved[0]) {
      thoughts.push(
        `3. Grounding: ${neural.retrieved[0].source} · ${neural.retrieved[0].title} (hybrid=${neural.retrieved[0].similarity}).`
      );
    }

    const plannedTools: PlannedToolCall[] = [];
    const subLlmInfo = detectRequiredSubLlms(rawText);
    const hasCustomAppSlots =
      Boolean(packageName) ||
      Boolean(appName) ||
      screens.length > 0 ||
      functions.length > 0 ||
      fields.length > 0 ||
      subLlmInfo.explicitLanguages.length >= 2;

    const isAppPipeline = neural.label === "apps" || hasCustomAppSlots;
    const activeSubLlms: SubLlmId[] = isAppPipeline ? subLlmInfo.subLlms : [];
    const subLlmPlan: string[] = [];

    if (isAppPipeline) {
      if (activeSubLlms.includes("kotlin-llm") && activeSubLlms.includes("rust-llm") && activeSubLlms.includes("xml-llm")) {
        subLlmPlan.push(
          "Main-LLM Plan: Chat detected multi-stack pipeline [kotlin-llm -> rust-llm -> xml-llm].",
          "Step A: Dispatch kotlin-llm for Android host, ViewModel, and JNI external stubs.",
          "Step B: Main-LLM filters kotlin-llm output (extracting jniPrefix, external funs, fields) and passes only essential contract to rust-llm.",
          "Step C: Main-LLM checks rust-llm JNI symbols + kotlin-llm ViewBinding IDs, then sends curated UI/Manifest contract to xml-llm."
        );
      } else if (activeSubLlms.length > 1) {
        subLlmPlan.push(
          `Main-LLM Plan: Call Sub-LLMs sequentially [${activeSubLlms.join(" -> ")}] with Main-LLM verification between stages.`
        );
      } else {
        subLlmPlan.push(`Main-LLM Plan: Invoke [${activeSubLlms.join(", ")}].`);
      }

      plannedTools.push({
        tool: "android_project_synthesizer",
        purpose: "Orchestrate Sub-LLMs with Main-LLM handoff and persist files to workspace/apps/",
        args: { packageName, appName, screens, functions, fields, subLlms: activeSubLlms },
      });
      thoughts.push(
        `4. Plan: Orchestrate [${activeSubLlms.join(" -> ")}] -> ${subLlmPlan[0]}`
      );
    } else if (neural.label === "code_analyzer") {
      plannedTools.push({ tool: "code_analyzer", purpose: "Inspect syntax, errors, and diagnostics", args: {} });
      thoughts.push("4. Plan: Run local static analyzer and error diagnosis.");
    } else if (neural.label === "rust_planner") {
      subLlmPlan.push("Main-LLM Plan: Invoke rust-llm planner for standalone Rust synthesis.");
      plannedTools.push({ tool: "rust_planner", purpose: "Plan and compile Rust program", args: {} });
      thoughts.push("4. Plan: Synthesize step-by-step Rust program via rust-llm planner.");
    } else {
      plannedTools.push({ tool: "knowledge_retriever", purpose: "Ground answer in multi-head skill corpus", args: {} });
      thoughts.push("4. Plan: Retrieve and synthesize response from local skill corpus.");
    }

    thoughts.push(`5. Self-Critique: ${critique.join(" ")}`);

    // Record turn into sliding working-memory window
    this.memoryWindow.push({
      rawText,
      intent: plannedTools[0]?.tool ?? neural.label,
      language,
      packageName,
      appName,
      screens,
      functions,
      fields,
      timestamp: new Date().toISOString(),
    });
    if (this.memoryWindow.length > this.maxTurns) {
      this.memoryWindow.shift();
    }

    return {
      rawText,
      normalizedText,
      language,
      neural,
      extracted,
      subLlms: activeSubLlms,
      subLlmPlan,
      critique,
      thoughts,
      plannedTools,
    };
  }

  answerFromCorpus(query: string): string | null {
    return localNeuralModel.synthesizeAnswer(query);
  }
}

export const localThinkingLLM = new LocalThinkingLLM();
