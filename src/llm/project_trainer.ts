import fs from "node:fs";
import path from "node:path";
import { ROOT } from "../paths.js";
import { localNeuralModel } from "./neural.js";
import { localThinkingLLM } from "./reasoner.js";
import type { SubLlmId } from "./sub_llms.js";
import { subLlmNeuralHub } from "./sub_neural.js";

const WORKSPACE_APPS_DIR = path.join(ROOT, "workspace", "apps");
const MAX_FILES_PER_PROJECT = 120;
const MAX_BYTES_PER_FILE = 48 * 1024;

export type TrainingTargetId = SubLlmId | "main-llm";

export interface LanguageBreakdownEntry {
  lang: string;
  targetLlm: TrainingTargetId;
  files: number;
  lines: number;
  samplesExtracted: number;
}

export interface TrainedSubLlmSummary {
  id: SubLlmId;
  role: string;
  samplesAdded: number;
  totalSamples: number;
  epochsCompleted: number;
  beforeAccuracy: number;
  validationAccuracy: number;
  trainLoss: number;
  matchedCapabilities: string[];
}

export interface ProjectTrainingReport {
  slug: string;
  filesScanned: number;
  languageBreakdown: LanguageBreakdownEntry[];
  trainedSubLlms: TrainedSubLlmSummary[];
  mainKnowledgeIndexed: boolean;
  totalParameters: number;
  durationMs: number;
}

export function classifyFileToSubLlm(relPath: string): { lang: string; targetLlm: TrainingTargetId } | null {
  const normalized = relPath.replaceAll("\\", "/").toLowerCase();
  const base = path.basename(normalized);

  if (normalized.endsWith(".rs") || base === "cargo.toml") {
    return { lang: "Rust", targetLlm: "rust-llm" };
  }
  if (normalized.endsWith(".kt") || normalized.endsWith(".kts")) {
    return { lang: "Kotlin", targetLlm: "kotlin-llm" };
  }
  if (normalized.endsWith(".xml")) {
    return { lang: "XML", targetLlm: "xml-llm" };
  }
  if (normalized.endsWith(".java") || base === "build.gradle" || base === "settings.gradle") {
    return { lang: "Java", targetLlm: "java-llm" };
  }
  if (
    normalized.endsWith(".cpp") ||
    normalized.endsWith(".cc") ||
    normalized.endsWith(".cxx") ||
    normalized.endsWith(".hpp") ||
    normalized.endsWith(".h") ||
    base === "cmakelists.txt"
  ) {
    return { lang: "C++", targetLlm: "cpp-llm" };
  }
  if (normalized.endsWith(".md") || normalized.endsWith(".json") || normalized.endsWith(".ts") || normalized.endsWith(".tsx")) {
    return { lang: "Docs/Config", targetLlm: "main-llm" };
  }
  return null;
}

export function extractCodeChunksForTraining(relPath: string, content: string): string[] {
  const trimmed = content.trim();
  if (!trimmed) return [];

  const base = path.basename(relPath);
  const chunks: string[] = [];

  // Split by blank lines or major Rust/Kotlin/Java/C++/XML blocks so each neural sample is dense & focused
  const rawBlocks = trimmed
    .split(/\n\s*\n+/)
    .map((b) => b.replace(/\s+/g, " ").trim())
    .filter((b) => b.length >= 20);

  for (const block of rawBlocks.slice(0, 14)) {
    chunks.push(`${base} ${block.slice(0, 280)}`);
  }

  if (chunks.length === 0 && trimmed.length >= 20) {
    chunks.push(`${base} ${trimmed.replace(/\s+/g, " ").slice(0, 280)}`);
  }

  return chunks;
}

export function trainLlmsOnFiles(
  slug: string,
  files: Array<{ relativePath: string; content: string }>,
  epochs = 2
): ProjectTrainingReport {
  const t0 = Date.now();
  const safeEpochs = Math.max(1, Math.min(4, Math.floor(epochs)));

  const breakdownMap = new Map<string, LanguageBreakdownEntry>();
  const subSamples = new Map<SubLlmId, string[]>();
  const mainSnippets: string[] = [];

  for (const f of files) {
    const info = classifyFileToSubLlm(f.relativePath);
    if (!info) continue;

    const lineCount = f.content ? f.content.split(/\r?\n/).length : 0;
    const chunks = extractCodeChunksForTraining(f.relativePath, f.content);

    const bKey = `${info.lang}:${info.targetLlm}`;
    const existing = breakdownMap.get(bKey) ?? {
      lang: info.lang,
      targetLlm: info.targetLlm,
      files: 0,
      lines: 0,
      samplesExtracted: 0,
    };
    existing.files += 1;
    existing.lines += lineCount;
    existing.samplesExtracted += chunks.length;
    breakdownMap.set(bKey, existing);

    if (info.targetLlm === "main-llm") {
      mainSnippets.push(`${f.relativePath}: ${f.content.replace(/\s+/g, " ").slice(0, 260)}`);
    } else {
      const arr = subSamples.get(info.targetLlm) ?? [];
      arr.push(...chunks);
      subSamples.set(info.targetLlm, arr);
    }
  }

  const trainedSubLlms: TrainedSubLlmSummary[] = [];
  for (const [subId, samples] of subSamples.entries()) {
    if (samples.length === 0) continue;
    const before = subLlmNeuralHub.getModelStats(subId);
    const beforeAccuracy = before?.validationAccuracy ?? 0;
    const res = subLlmNeuralHub.trainOnSamples(subId, samples, safeEpochs);
    if (res) {
      trainedSubLlms.push({
        id: subId,
        role: res.stats.role,
        samplesAdded: res.samplesAdded,
        totalSamples: res.stats.sampleCount,
        epochsCompleted: res.stats.epochsCompleted,
        beforeAccuracy,
        validationAccuracy: res.stats.validationAccuracy,
        trainLoss: res.stats.trainLoss,
        matchedCapabilities: res.matchedCapabilities,
      });
    }
  }

  const languageBreakdown = Array.from(breakdownMap.values()).sort((a, b) => b.lines - a.lines);
  const langSummaryText = languageBreakdown
    .map((l) => `${l.lang} (${l.files} files, ${l.lines} lines -> ${l.targetLlm})`)
    .join(", ");

  const factBody = [
    `Analyzed workspace project "${slug}" (${files.length} files).`,
    langSummaryText ? `Stack breakdown: ${langSummaryText}.` : "",
    mainSnippets.slice(0, 4).join(" | "),
  ]
    .filter(Boolean)
    .join(" ");

  if (factBody.trim()) {
    localNeuralModel.rememberFact(`Project ${slug}`, factBody, `project:${slug}`);
    const hasRust = subSamples.has("rust-llm");
    localNeuralModel.reinforce(
      `${slug} ${hasRust ? "rust cargo workspace desktop" : "android project"} ${languageBreakdown.map((l) => l.lang.toLowerCase()).join(" ")}`,
      "apps"
    );
  }

  const fullStats = localThinkingLLM.getStats();

  return {
    slug,
    filesScanned: files.length,
    languageBreakdown,
    trainedSubLlms,
    mainKnowledgeIndexed: Boolean(factBody.trim()),
    totalParameters: fullStats.totalParameters,
    durationMs: Date.now() - t0,
  };
}

export function trainLlmsOnWorkspaceProject(slug: string, epochs = 2): ProjectTrainingReport | null {
  if (!slug || !/^[a-zA-Z0-9][a-zA-Z0-9-_]*$/.test(slug)) {
    return null;
  }
  const projRoot = path.resolve(WORKSPACE_APPS_DIR, slug);
  if (!projRoot.startsWith(WORKSPACE_APPS_DIR + path.sep)) return null;
  if (!fs.existsSync(projRoot) || !fs.statSync(projRoot).isDirectory()) return null;

  const collected: Array<{ relativePath: string; content: string }> = [];
  const walk = (dir: string) => {
    if (collected.length >= MAX_FILES_PER_PROJECT) return;
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (collected.length >= MAX_FILES_PER_PROJECT) break;
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        if (entry.name === "target" || entry.name === "node_modules" || entry.name === ".git") continue;
        walk(full);
      } else if (entry.isFile()) {
        try {
          const st = fs.statSync(full);
          if (st.size > MAX_BYTES_PER_FILE) continue;
          const content = fs.readFileSync(full, "utf-8");
          collected.push({
            relativePath: path.relative(projRoot, full).replaceAll("\\", "/"),
            content,
          });
        } catch {
          // ignore unreadable files
        }
      }
    }
  };

  walk(projRoot);
  return trainLlmsOnFiles(slug, collected, epochs);
}

export function formatProjectTrainingSummary(report: ProjectTrainingReport): string {
  const langParts = report.languageBreakdown.map(
    (l) => `${l.lang} (${l.files} files → ${l.targetLlm})`
  );
  const subLines = report.trainedSubLlms.map(
    (s) =>
      `- ${s.id}: +${s.samplesAdded} new code sample(s) (total ${s.totalSamples}), acc=${s.validationAccuracy}%, loss=${s.trainLoss}, focus=[${s.matchedCapabilities.join(", ")}]`
  );

  return [
    `Project Self-Training Complete: ${report.slug} (${report.filesScanned} files scanned in ${report.durationMs}ms)`,
    langParts.length > 0 ? `Detected Stack: ${langParts.join(" | ")}` : "Detected Stack: General project files",
    subLines.length > 0 ? `Targeted Sub-LLM Training:\n${subLines.join("\n")}` : "No specialized Sub-LLM code files matched.",
    report.mainKnowledgeIndexed ? `- main-llm: Indexed project architecture & reinforced routing across ${(report.totalParameters / 1_000_000).toFixed(2)}M params` : "",
  ]
    .filter(Boolean)
    .join("\n");
}
