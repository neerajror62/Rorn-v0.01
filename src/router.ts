import path from "node:path";
import { DATA_DIR, loadIntentsDataset } from "./paths.js";
import * as conversation from "./skills/conversation.js";
import type { Lang } from "./skills/conversation.js";
import * as examples from "./skills/examples.js";
import * as learner from "./skills/learner.js";
import * as understand from "./skills/understand.js";
import {
  extractCustomAppName,
  extractCustomFields,
  extractCustomFunctions,
  extractCustomPackage,
  extractCustomScreens,
} from "./llm/reasoner.js";
import { localNeuralModel } from "./llm/neural.js";
import { parseRepoIdentifier } from "./skills/repo_analyzer.js";

export type SkillCategory =
  | "code_analyzer"
  | "knowledge_lookup"
  | "rust_planner"
  | "app_builder"
  | "search"
  | "utility"
  | "conversation";

export type RouteOverride =
  | "auto"
  | "code_analyzer"
  | "knowledge_lookup"
  | "rust_planner";

export interface IntentClassification {
  label: string;
  confidence: number;
  scores: Record<string, number>;
}

export interface RouteDecision {
  category: SkillCategory;
  target: string;
  reason: string;
  language: Lang;
  normalizedQuery: string;
  isFollowUp: boolean;
  explicitCodeLanguage?: string;
  codePayload?: string;
  confidence: number;
  scores: Record<string, number>;
}

function grams(text: string): string[] {
  const t = ` ${text.toLowerCase().trim()} `;
  const out: string[] = [];
  for (let i = 0; i <= t.length - 3; i++) {
    out.push(t.slice(i, i + 3));
  }
  for (const w of t.trim().split(/\s+/)) {
    if (w) out.push(w);
  }
  return out;
}

const SHORT_LANG_MAP: Record<string, string> = {
  kt: "kotlin",
  rs: "rust",
  js: "javascript",
  ts: "typescript",
};

const CHECK_CODE_RE =
  /^check (kotlin|rust|c\+\+|xml|java|javascript|python|json|jsonl|typescript|tsx|kt|rs|js|ts)\s*:\s*([\s\S]+)$/i;

export class LocalSkillRouter {
  private counts: Record<string, Map<string, number>> = {};
  private vocabSize = 0;

  constructor(intentsPath = path.join(DATA_DIR, "intents.json")) {
    const data = loadIntentsDataset(intentsPath);
    const vocabSet = new Set<string>();
    const maxPerClass = 8000;
    for (const [label, lines] of Object.entries(data)) {
      const counterMap = new Map<string, number>();
      const step = lines.length > maxPerClass ? Math.floor(lines.length / maxPerClass) : 1;
      for (let i = 0; i < lines.length; i += step) {
        for (const g of grams(lines[i])) {
          counterMap.set(g, (counterMap.get(g) ?? 0) + 1);
          vocabSet.add(g);
        }
      }
      this.counts[label] = counterMap;
    }
    this.vocabSize = vocabSet.size;
  }

  classifyIntent(text: string): IntentClassification {
    const inputGrams = grams(text);
    const scores: Record<string, number> = {};
    let bestLabel = "other";
    let bestScore = -Infinity;

    for (const [label, counterMap] of Object.entries(this.counts)) {
      let sumCounts = 0;
      for (const v of counterMap.values()) sumCounts += v;
      const total = sumCounts + this.vocabSize;
      let score = 0;
      for (const g of inputGrams) {
        score += Math.log(((counterMap.get(g) ?? 0) + 1) / total);
      }
      scores[label] = score;
      if (score > bestScore) {
        bestScore = score;
        bestLabel = label;
      }
    }

    const maxLog = Math.max(...Object.values(scores));
    const expScores = Object.values(scores).map((s) => Math.exp(s - maxLog));
    const sumExp = expScores.reduce((a, b) => a + b, 0);
    const confidence = sumExp > 0 ? Math.exp(bestScore - maxLog) / sumExp : 0;

    return { label: bestLabel, confidence, scores };
  }

  route(
    text: string,
    options: { lastTopic?: string; override?: RouteOverride } = {}
  ): RouteDecision {
    const lang = conversation.language(text);
    const normalizedBase = understand.normalize(text);
    const isFollow = understand.isFollowUp(text);
    const combinedQuery =
      isFollow && options.lastTopic
        ? `${options.lastTopic} ${normalizedBase}`
        : normalizedBase;
    const intent = this.classifyIntent(combinedQuery);
    const low = text.toLowerCase();
    const override = options.override ?? "auto";

    // Explicit user override from workspace route selector
    if (override === "code_analyzer") {
      const checked = text.match(CHECK_CODE_RE);
      if (checked) {
        const key = checked[1].toLowerCase();
        return {
          category: "code_analyzer",
          target: "learner",
          reason: "Pinned route: Code Analyzer (explicit language check)",
          language: lang,
          normalizedQuery: combinedQuery,
          isFollowUp: isFollow,
          explicitCodeLanguage: SHORT_LANG_MAP[key] ?? key,
          codePayload: checked[2],
          confidence: 1,
          scores: intent.scores,
        };
      }
      return {
        category: "code_analyzer",
        target: "learner",
        reason: "Pinned route: Code Analyzer",
        language: lang,
        normalizedQuery: combinedQuery,
        isFollowUp: isFollow,
        codePayload: text,
        confidence: 1,
        scores: intent.scores,
      };
    }

    if (override === "rust_planner") {
      if (low.startsWith("socho:") || text.includes("=>")) {
        return {
          category: "rust_planner",
          target: "solver",
          reason: "Pinned route: Rust Planner (example synthesis)",
          language: lang,
          normalizedQuery: combinedQuery,
          isFollowUp: isFollow,
          confidence: 1,
          scores: intent.scores,
        };
      }
      if (low === "compile karo") {
        return {
          category: "rust_planner",
          target: "compiler",
          reason: "Pinned route: Rust Planner (cargo compiler check)",
          language: lang,
          normalizedQuery: combinedQuery,
          isFollowUp: isFollow,
          confidence: 1,
          scores: intent.scores,
        };
      }
      return {
        category: "rust_planner",
        target: "planner",
        reason: "Pinned route: Rust Planner",
        language: lang,
        normalizedQuery: combinedQuery,
        isFollowUp: isFollow,
        confidence: 1,
        scores: intent.scores,
      };
    }

    if (override === "knowledge_lookup") {
      if (
        /^(kotlin|kt|rust|rs|tokio|jni|ndk|xml|sql|regex|git|coroutines|android) skills?\b/.test(
          low
        )
      ) {
        return {
          category: "knowledge_lookup",
          target: "lang_skills",
          reason: "Pinned route: Knowledge Lookup (language skills index)",
          language: lang,
          normalizedQuery: combinedQuery,
          isFollowUp: isFollow,
          confidence: 1,
          scores: intent.scores,
        };
      }
      if (examples.REQUEST.test(low)) {
        return {
          category: "knowledge_lookup",
          target: "examples",
          reason: "Pinned route: Knowledge Lookup (language basics)",
          language: lang,
          normalizedQuery: combinedQuery,
          isFollowUp: isFollow,
          confidence: 1,
          scores: intent.scores,
        };
      }
      return {
        category: "knowledge_lookup",
        target: "knowledge",
        reason: "Pinned route: Knowledge Lookup",
        language: lang,
        normalizedQuery: combinedQuery,
        isFollowUp: isFollow,
        confidence: 1,
        scores: intent.scores,
      };
    }

    // Automatic local routing pipeline
    if (low.startsWith("likho:")) {
      return {
        category: "utility",
        target: "writer",
        reason: "Prefix 'likho:' matched text generator",
        language: lang,
        normalizedQuery: combinedQuery,
        isFollowUp: isFollow,
        confidence: 1,
        scores: intent.scores,
      };
    }
    if (low === "compile karo") {
      return {
        category: "rust_planner",
        target: "compiler",
        reason: "Command 'compile karo' matched Rust workspace compiler",
        language: lang,
        normalizedQuery: combinedQuery,
        isFollowUp: isFollow,
        confidence: 1,
        scores: intent.scores,
      };
    }
    if (low.startsWith("socho:")) {
      return {
        category: "rust_planner",
        target: "solver",
        reason: "Prefix 'socho:' matched Rust example-based solver",
        language: lang,
        normalizedQuery: combinedQuery,
        isFollowUp: isFollow,
        confidence: 1,
        scores: intent.scores,
      };
    }
    if (low.startsWith("sikho step")) {
      return {
        category: "rust_planner",
        target: "planner_teach",
        reason: "Prefix 'sikho step' matched Rust planner vocabulary trainer",
        language: lang,
        normalizedQuery: combinedQuery,
        isFollowUp: isFollow,
        confidence: 1,
        scores: intent.scores,
      };
    }
    if (low === "galat" || low === "plan galat") {
      return {
        category: "rust_planner",
        target: "planner_forget",
        reason: "Command matched Rust planner rollback",
        language: lang,
        normalizedQuery: combinedQuery,
        isFollowUp: isFollow,
        confidence: 1,
        scores: intent.scores,
      };
    }
    if (low === "llm stats" || low === "model stats" || low === "self llm stats") {
      return {
        category: "utility",
        target: "llm_stats",
        reason: "Command matched Self-LLM engine diagnostics",
        language: lang,
        normalizedQuery: combinedQuery,
        isFollowUp: isFollow,
        confidence: 1,
        scores: intent.scores,
      };
    }
    if (
      /\b(train|retrain|traning|seekh|learn)\b/.test(low) &&
      /\b(project|workspace|codebase|cutlass-workspace|files)\b/.test(low) &&
      !/\b(banao|banado|create|generate|scaffold)\b/.test(low)
    ) {
      return {
        category: "utility",
        target: "llm_train_project",
        reason: "Command matched project-aware Sub-LLM self-training",
        language: lang,
        normalizedQuery: combinedQuery,
        isFollowUp: isFollow,
        confidence: 1,
        scores: intent.scores,
      };
    }
    if (
      /^(?:train all llms|train llms|retrain models|sabhi llm ko train kro|5m training)$/i.test(low) ||
      (/\b(train|retrain|traning)\b/.test(low) && /\b(llms?|5m|models)\b/.test(low))
    ) {
      return {
        category: "utility",
        target: "llm_train",
        reason: "Command matched 5M+ parameter multi-LLM training",
        language: lang,
        normalizedQuery: combinedQuery,
        isFollowUp: isFollow,
        confidence: 1,
        scores: intent.scores,
      };
    }
    if (/^(?:sikho fact|learn|reinforce)\s*:/i.test(text)) {
      return {
        category: "utility",
        target: "llm_learn",
        reason: "Command matched Self-LLM online training",
        language: lang,
        normalizedQuery: combinedQuery,
        isFollowUp: isFollow,
        confidence: 1,
        scores: intent.scores,
      };
    }
    const isSearchOrUtility =
      low.startsWith("online:") ||
      low.startsWith("google:") ||
      low.startsWith("search:") ||
      low.startsWith("file:") ||
      low.startsWith("check ");
    const repoIdentifier = !isSearchOrUtility ? parseRepoIdentifier(text) : null;
    if (repoIdentifier) {
      return {
        category: "app_builder",
        target: "repo_analyzer",
        reason: `GitHub Repo Analyzer matched '${repoIdentifier}'`,
        language: lang,
        normalizedQuery: combinedQuery,
        isFollowUp: isFollow,
        confidence: 1,
        scores: intent.scores,
      };
    }

    // Explicit Android / Multi-Crate Rust app creation / natural chat coding / follow-up edit requests
    const normalizedLow = combinedQuery.toLowerCase();
    const rawNormLow = understand.normalize(text).toLowerCase();
    const hasCustomSpecs =
      Boolean(extractCustomPackage(text)) ||
      Boolean(extractCustomAppName(text)) ||
      extractCustomScreens(text).length > 0 ||
      extractCustomFunctions(text).length > 0 ||
      extractCustomFields(text).length > 0;
    const hasExplicitMultiStack =
      [
        /\b(kotlin|kt|compose|jetpack)\b/.test(rawNormLow),
        /\b(rust|cargo|jni)\b/.test(rawNormLow),
        /\b(xml|viewbinding|activity_main)\b/.test(rawNormLow),
        /(?:^|\s)c\+\+(?=$|\s|,|\.)|\b(cpp|ndk|cmake)\b/.test(rawNormLow),
      ].filter(Boolean).length >= 2;
    const hasRustDesktopTarget =
      /\b(rust|cargo)\b/.test(rawNormLow) &&
      /\b(desktop|workspace|multi-?crate|crates?|mcp|egui|tauri|cutlass)\b/.test(rawNormLow);
    const hasAppNoun =
      hasExplicitMultiStack ||
      hasRustDesktopTarget ||
      /\b(app|application|apk|aab|android project)\b/.test(rawNormLow) ||
      (/\b(kotlin|kt|java|xml|compose|jetpack|ndk|jni|rust|c\+\+|cpp)\b/.test(rawNormLow) &&
        /\b(notes?|todo|calculator|calc|chat|music|player|camera|scanner|qr|expense|budget|weather|fitness|stopwatch|timer|pomodoro|login|auth|quiz|bmi|gst|habit|diary|tracker|vault|game|project|module|shop|store|billing|inventory|editor)\b/.test(
          rawNormLow
        ));
    const hasBuildIntent =
      /\b(banao|banado|banayein|banana|banani|banake|bana|create|build|generate|make|code|likho|likh|chahiye|scaffold|template|files|do|krdo|kardo|kro|karo|design|develop|rakho)\b/.test(
        rawNormLow
      );
    const isFollowUpAppEdit =
      /\b(isme|is app|iss app|is project|is mein|same app|current app|purane app)\b/.test(rawNormLow) &&
      (/\b(add|jodo|jod do|lagao|laga do|update|include|modify|enable|search|dark|theme|room|database|db|api|retrofit|notification|share|export|login)\b/.test(
        rawNormLow
      ) ||
        hasCustomSpecs);
    const purelyExplanatory =
      /\b(structure|stucher|architecture|lifecycle|samjhao|explain|difference|kya hota|kya hai|vs|theory|interview)\b/.test(
        normalizedLow
      ) &&
      !hasCustomSpecs &&
      !/\b(create|banao|banado|banake|generate|scaffold|files|likh)\b/.test(rawNormLow);

    if (
      !low.startsWith("plan:") &&
      !examples.REQUEST.test(low) &&
      !purelyExplanatory &&
      (isFollowUpAppEdit || (hasAppNoun && hasBuildIntent) || (hasCustomSpecs && hasBuildIntent))
    ) {
      return {
        category: "app_builder",
        target: "apps",
        reason: isFollowUpAppEdit
          ? "Matched conversational follow-up modification on active Android project"
          : hasCustomSpecs
          ? "Matched custom-spec Android app synthesis via Local Thinking LLM"
          : "Matched natural-language Android app coding & file generation request",
        language: lang,
        normalizedQuery: combinedQuery,
        isFollowUp: isFollowUpAppEdit ? true : isFollow,
        confidence: 1,
        scores: intent.scores,
      };
    }

    if (
      low.startsWith("plan:") ||
      (!text.includes("\n") && /\brust\b.*\b(program|likho)\b/.test(low))
    ) {
      return {
        category: "rust_planner",
        target: "planner",
        reason: "Matched Rust program planning request",
        language: lang,
        normalizedQuery: combinedQuery,
        isFollowUp: isFollow,
        confidence: 1,
        scores: intent.scores,
      };
    }
    if (
      low.startsWith("online:") ||
      low.startsWith("library seekho:") ||
      low.startsWith("learn library:")
    ) {
      return {
        category: "search",
        target: "online",
        reason: "Matched online lookup prefix",
        language: lang,
        normalizedQuery: combinedQuery,
        isFollowUp: isFollow,
        confidence: 1,
        scores: intent.scores,
      };
    }
    if (low.startsWith("file:")) {
      return {
        category: "code_analyzer",
        target: "file_reader",
        reason: "Prefix 'file:' matched local code file analyzer",
        language: lang,
        normalizedQuery: combinedQuery,
        isFollowUp: isFollow,
        confidence: 1,
        scores: intent.scores,
      };
    }
    if (low.startsWith("google:") || low.startsWith("search:")) {
      return {
        category: "search",
        target: "google_search",
        reason: "Matched web search prefix",
        language: lang,
        normalizedQuery: combinedQuery,
        isFollowUp: isFollow,
        confidence: 1,
        scores: intent.scores,
      };
    }
    if (low.startsWith("count:")) {
      return {
        category: "utility",
        target: "counter",
        reason: "Prefix 'count:' matched text counter",
        language: lang,
        normalizedQuery: combinedQuery,
        isFollowUp: isFollow,
        confidence: 1,
        scores: intent.scores,
      };
    }
    if (low.startsWith("json:")) {
      return {
        category: "code_analyzer",
        target: "json_tool",
        reason: "Prefix 'json:' matched JSON validator & formatter",
        language: lang,
        normalizedQuery: combinedQuery,
        isFollowUp: isFollow,
        confidence: 1,
        scores: intent.scores,
      };
    }
    if (low.startsWith("base64 encode:") || low.startsWith("base64 decode:")) {
      return {
        category: "utility",
        target: "encode",
        reason: "Matched Base64 encoder/decoder",
        language: lang,
        normalizedQuery: combinedQuery,
        isFollowUp: isFollow,
        confidence: 1,
        scores: intent.scores,
      };
    }

    const checked = text.match(CHECK_CODE_RE);
    if (checked) {
      const langKey = checked[1].toLowerCase();
      return {
        category: "code_analyzer",
        target: "learner",
        reason: `Compiler check requested for ${SHORT_LANG_MAP[langKey] ?? langKey}`,
        language: lang,
        normalizedQuery: combinedQuery,
        isFollowUp: isFollow,
        explicitCodeLanguage: SHORT_LANG_MAP[langKey] ?? langKey,
        codePayload: checked[2],
        confidence: 1,
        scores: intent.scores,
      };
    }

    if (learner.looksLikeCode(text)) {
      return {
        category: "code_analyzer",
        target: "learner",
        reason: "Multi-line code snippet detected",
        language: lang,
        normalizedQuery: combinedQuery,
        isFollowUp: isFollow,
        codePayload: text,
        confidence: 1,
        scores: intent.scores,
      };
    }

    // Quick utility and knowledge shortcuts
    let quick: { target: string; category: SkillCategory; reason: string } | null = null;
    if (
      low.startsWith("yaad rakho:") ||
      low.startsWith("remember:") ||
      low === "kya yaad hai" ||
      low === "sab bhool jao"
    ) {
      quick = { target: "memory", category: "utility", reason: "Matched session memory command" };
    } else if (/^[\d\s+\-*/%().]+$/.test(text) && /\d\s*[+\-*/%]/.test(text)) {
      quick = { target: "calculator", category: "utility", reason: "Matched arithmetic expression" };
    } else if (/\b(time kya|kitne baje|aaj ki date|what time|today's date)\b/.test(low)) {
      quick = { target: "clock", category: "utility", reason: "Matched time/date request" };
    } else if (
      /^(kotlin|kt|rust|rs|tokio|jni|ndk|xml|sql|regex|git|coroutines|android) skills?\b/.test(
        low
      )
    ) {
      quick = {
        target: "lang_skills",
        category: "knowledge_lookup",
        reason: "Matched language skill index query",
      };
    } else if (examples.REQUEST.test(low)) {
      quick = {
        target: "examples",
        category: "knowledge_lookup",
        reason: "Matched language example/basics query",
      };
    } else if (/\b(library|libraries|laybrary|libary|librari)\b/.test(low)) {
      quick = {
        target: "libraries",
        category: "knowledge_lookup",
        reason: "Matched Android library lookup",
      };
    } else if (low.startsWith("color ")) {
      quick = { target: "color", category: "utility", reason: "Matched color converter" };
    } else if (low.startsWith("days ")) {
      quick = { target: "date_diff", category: "utility", reason: "Matched date difference tool" };
    } else if (low.includes("gitignore")) {
      quick = {
        target: "gitignore",
        category: "knowledge_lookup",
        reason: "Matched Android .gitignore template",
      };
    } else if (low.startsWith("todo")) {
      quick = { target: "todo", category: "utility", reason: "Matched todo list command" };
    } else if (/^-?\d+(\.\d+)?\s*[a-z]+\s+(to|in|se)\s+[a-z]+$/.test(low)) {
      quick = { target: "converter", category: "utility", reason: "Matched unit conversion" };
    } else if (/password (banao|do|generate)|generate password/.test(low)) {
      quick = { target: "password", category: "utility", reason: "Matched password generator" };
    } else if (/\b(git|adb) (commands?|command batao)\b/.test(low)) {
      quick = {
        target: "commands",
        category: "knowledge_lookup",
        reason: "Matched Git/ADB cheatsheet",
      };
    } else if (
      /exception|unresolved reference|duplicate class|could not resolve|outofmemory|activitynotfound|networkonmainthread/.test(
        low
      )
    ) {
      quick = {
        target: "error_help",
        category: "code_analyzer",
        reason: "Matched Android build/runtime error diagnostic",
      };
    }

    if (quick) {
      return {
        category: quick.category,
        target: quick.target,
        reason: quick.reason,
        language: lang,
        normalizedQuery: combinedQuery,
        isFollowUp: isFollow,
        confidence: 1,
        scores: intent.scores,
      };
    }

    // Small talk check
    const small = conversation.run(text);
    if (small) {
      return {
        category: "conversation",
        target: "conversation",
        reason: `Matched ${lang} greeting/small-talk pattern`,
        language: lang,
        normalizedQuery: combinedQuery,
        isFollowUp: isFollow,
        confidence: 1,
        scores: intent.scores,
      };
    }

    // Knowledge lookup keywords (English + Hinglish + normalized Hindi)
    if (
      /\b(kese|kaise|kya|how|what|batao|samjhao|code|structure|stucher|architecture)\b/i.test(
        combinedQuery
      )
    ) {
      return {
        category: "knowledge_lookup",
        target: "knowledge",
        reason: "Matched explanatory question pattern for knowledge lookup",
        language: lang,
        normalizedQuery: combinedQuery,
        isFollowUp: isFollow,
        confidence: Math.max(intent.confidence, 0.75),
        scores: intent.scores,
      };
    }

    // High-confidence Self-LLM neural classification (512d embed + 256h GELU MLP + sparse classifier)
    const neural = localNeuralModel.predict(combinedQuery, 3);
    if (neural.score >= 0.48) {
      if (neural.label === "knowledge") {
        return {
          category: "knowledge_lookup",
          target: "knowledge",
          reason: `Self-LLM neural ensemble matched 'knowledge' (${Math.round(neural.score * 100)}%)`,
          language: lang,
          normalizedQuery: combinedQuery,
          isFollowUp: isFollow,
          confidence: neural.score,
          scores: intent.scores,
        };
      }
      if (neural.label === "code_analyzer") {
        return {
          category: "code_analyzer",
          target: "code_analyzer_help",
          reason: `Self-LLM neural ensemble matched 'code_analyzer' (${Math.round(neural.score * 100)}%)`,
          language: lang,
          normalizedQuery: combinedQuery,
          isFollowUp: isFollow,
          confidence: neural.score,
          scores: intent.scores,
        };
      }
      if (neural.label === "rust_planner") {
        return {
          category: "rust_planner",
          target: "planner",
          reason: `Self-LLM neural ensemble matched 'rust_planner' (${Math.round(neural.score * 100)}%)`,
          language: lang,
          normalizedQuery: combinedQuery,
          isFollowUp: isFollow,
          confidence: neural.score,
          scores: intent.scores,
        };
      }
      if (neural.label === "animation") {
        return {
          category: "utility",
          target: "animation",
          reason: `Self-LLM neural ensemble matched 'animation' (${Math.round(neural.score * 100)}%)`,
          language: lang,
          normalizedQuery: combinedQuery,
          isFollowUp: isFollow,
          confidence: neural.score,
          scores: intent.scores,
        };
      }
      if (neural.label === "apps") {
        return {
          category: "app_builder",
          target: "apps",
          reason: `Self-LLM neural ensemble matched 'apps' (${Math.round(neural.score * 100)}%)`,
          language: lang,
          normalizedQuery: combinedQuery,
          isFollowUp: isFollow,
          confidence: neural.score,
          scores: intent.scores,
        };
      }
    }

    if (intent.label === "knowledge") {
      return {
        category: "knowledge_lookup",
        target: "knowledge",
        reason: "Naive Bayes intent matched 'knowledge'",
        language: lang,
        normalizedQuery: combinedQuery,
        isFollowUp: isFollow,
        confidence: intent.confidence,
        scores: intent.scores,
      };
    }

    if (intent.label === "code_analyzer") {
      return {
        category: "code_analyzer",
        target: "code_analyzer_help",
        reason: "Naive Bayes intent matched 'code_analyzer'",
        language: lang,
        normalizedQuery: combinedQuery,
        isFollowUp: isFollow,
        confidence: intent.confidence,
        scores: intent.scores,
      };
    }

    if (intent.label === "rust_planner") {
      return {
        category: "rust_planner",
        target: "planner",
        reason: "Naive Bayes intent matched 'rust_planner'",
        language: lang,
        normalizedQuery: combinedQuery,
        isFollowUp: isFollow,
        confidence: intent.confidence,
        scores: intent.scores,
      };
    }

    if (intent.label === "animation") {
      return {
        category: "utility",
        target: "animation",
        reason: "Naive Bayes intent matched 'animation'",
        language: lang,
        normalizedQuery: combinedQuery,
        isFollowUp: isFollow,
        confidence: intent.confidence,
        scores: intent.scores,
      };
    }

    if (intent.label === "apps") {
      return {
        category: "app_builder",
        target: "apps",
        reason: "Naive Bayes intent matched 'apps'",
        language: lang,
        normalizedQuery: combinedQuery,
        isFollowUp: isFollow,
        confidence: intent.confidence,
        scores: intent.scores,
      };
    }

    return {
      category: "knowledge_lookup",
      target: "library",
      reason: "Fallback reference search across agent_skills",
      language: lang,
      normalizedQuery: combinedQuery,
      isFollowUp: isFollow,
      confidence: intent.confidence,
      scores: intent.scores,
    };
  }
}

export const localRouter = new LocalSkillRouter();
