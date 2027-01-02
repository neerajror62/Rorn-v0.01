import fs from "node:fs";
import path from "node:path";
import {
  formatProjectTrainingSummary,
  trainLlmsOnFiles,
  trainLlmsOnGithubRepo,
  trainLlmsOnWorkspaceProject,
} from "./llm/project_trainer.js";
import { localThinkingLLM, type ExtractedAppSpec } from "./llm/reasoner.js";
import type { SubLlmStepTrace } from "./llm/sub_llms.js";
import { AGENT_SKILLS_DIR } from "./paths.js";
import { localRouter, type RouteDecision, type RouteOverride, type SkillCategory } from "./router.js";

import * as animation from "./skills/animation.js";
import * as apps from "./skills/apps.js";
import * as calculator from "./skills/calculator.js";
import * as clock from "./skills/clock.js";
import * as color from "./skills/color.js";
import * as commands from "./skills/commands.js";
import * as compiler from "./skills/compiler.js";
import * as conversation from "./skills/conversation.js";
import * as converter from "./skills/converter.js";
import * as counter from "./skills/counter.js";
import * as date_diff from "./skills/date_diff.js";
import * as encode from "./skills/encode.js";
import * as error_help from "./skills/error_help.js";
import * as examples from "./skills/examples.js";
import * as file_reader from "./skills/file_reader.js";
import * as gitignore from "./skills/gitignore.js";
import * as google_search from "./skills/google_search.js";
import * as json_tool from "./skills/json_tool.js";
import * as knowledge from "./skills/knowledge.js";
import * as lang_skills from "./skills/lang_skills.js";
import * as learner from "./skills/learner.js";
import * as libraries from "./skills/libraries.js";
import * as library from "./skills/library.js";
import * as memorySkill from "./skills/memory.js";
import * as online from "./skills/online.js";
import * as password from "./skills/password.js";
import * as planner from "./skills/planner.js";
import * as repoAnalyzer from "./skills/repo_analyzer.js";
import * as rustWorkspace from "./skills/rust_workspace.js";
import * as solver from "./skills/solver.js";
import * as spelling from "./skills/spelling.js";
import * as todo from "./skills/todo.js";
import * as writer from "./skills/writer.js";

const loadedSet = new Set<string>();
const topicMemory = { topic: "" };
export const settings = { auto_online: false };

function markLoaded<T>(name: string, mod: T): T {
  loadedSet.add(name);
  return mod;
}

export function resetTopicMemory(): void {
  topicMemory.topic = "";
  apps.resetActiveProject();
  localThinkingLLM.resetSession();
}

const EXACT_PREFIXES = [
  "plan:",
  "socho:",
  "file:",
  "google:",
  "search:",
  "online:",
  "library seekho:",
  "learn library:",
  "yaad rakho:",
  "remember:",
  "todo",
  "count:",
  "json:",
  "base64",
  "sikho",
  "learn:",
  "reinforce:",
  "likho:",
  "check ",
  "color ",
  "days ",
];

export interface RouteSummary {
  category: SkillCategory;
  target: string;
  reason: string;
  language: "en" | "hinglish" | "hi";
  confidence: number;
}

export interface CreatedProjectMeta {
  slug: string;
  title: string;
  language: string;
  files: string[];
}

export interface ChatResult {
  reply: string;
  loaded: string[];
  steps: string[];
  thinking?: string[];
  subLlmTrace?: SubLlmStepTrace[];
  extractedSpec?: ExtractedAppSpec;
  route: RouteSummary;
  createdProject?: CreatedProjectMeta;
}

export async function reply(
  rawText: string,
  routeOverride: RouteOverride = "auto"
): Promise<ChatResult> {
  let text = rawText.trim();
  const steps: string[] = [];

  if (
    routeOverride === "auto" &&
    text &&
    !text.includes("\n") &&
    !EXACT_PREFIXES.some((p) => text.toLowerCase().startsWith(p))
  ) {
    const fixed = markLoaded("spelling", spelling).fix(text);
    if (fixed !== text) {
      steps.push(`Spelling samjhi: ${fixed}`);
      text = fixed;
    }
  }

  const defaultRoute: RouteSummary = {
    category: "conversation",
    target: "conversation",
    reason: "Empty input",
    language: "en",
    confidence: 1,
  };

  if (!text) {
    return {
      reply: "Kuch likhiye.",
      loaded: Array.from(loadedSet),
      steps,
      route: defaultRoute,
    };
  }

  const decision: RouteDecision = localRouter.route(text, {
    lastTopic: topicMemory.topic,
    override: routeOverride,
  });

  const reasoning = markLoaded("llm_reasoner", localThinkingLLM).think(
    text,
    decision.language,
    topicMemory.topic
  );

  const hasExtractedSlots =
    Boolean(reasoning.extracted.packageName) ||
    Boolean(reasoning.extracted.appName) ||
    reasoning.extracted.screens.length > 0 ||
    reasoning.extracted.functions.length > 0 ||
    reasoning.extracted.fields.length > 0;

  if (decision.isFollowUp && topicMemory.topic) {
    steps.push("pichli baat se joda");
  }
  steps.push(`Bhasha: ${decision.language}`);
  steps.push(`Route: ${decision.category} (${decision.target})`);

  const respond = (
    out: string,
    createdProject?: CreatedProjectMeta,
    subLlmTrace?: SubLlmStepTrace[]
  ): ChatResult => ({
    reply: out,
    loaded: Array.from(loadedSet),
    steps,
    thinking: reasoning.thoughts,
    ...(subLlmTrace && subLlmTrace.length > 0 ? { subLlmTrace } : {}),
    ...(hasExtractedSlots ? { extractedSpec: reasoning.extracted } : {}),
    route: {
      category: decision.category,
      target: decision.target,
      reason: decision.reason,
      language: decision.language,
      confidence: decision.confidence,
    },
    ...(createdProject ? { createdProject } : {}),
  });

  const trainGithubRepo = async (repoId: string) => {
    steps.push(`Bina GitHub login ke public repo ${repoId} scan kar raha hoon`);
    try {
      const trained = await trainLlmsOnGithubRepo(repoId, 1);
      steps.push(
        `Indexed ${trained.repositoryFileCount} tree paths; scanned ${trained.report.filesScanned} selected files; ${trained.skippedFiles} omitted by limits/privacy filters`
      );
      steps.push(
        `Trained: ${trained.report.trainedSubLlms.map((item) => item.id).join(", ") || "main-llm"}`
      );
      return respond(
        [
          `One-time public GitHub scan complete (no background polling): ${trained.analysis.repo}`,
          `License: ${trained.analysis.licenseSpdxId}`,
          `Revision: ${trained.analysis.treeSha}`,
          "",
          repoAnalyzer.formatRepoAnalysisSummary(trained.analysis),
          "",
          formatProjectTrainingSummary(trained.report),
        ].join("\n")
      );
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      return respond(`GitHub repo scan/training failed: ${message}`);
    }
  };

  if (!decision.isFollowUp && decision.category === "knowledge_lookup") {
    topicMemory.topic = decision.normalizedQuery;
  }

  switch (decision.target) {
    case "llm_learn": {
      const learned = localThinkingLLM.learnFromCommand(text);
      return respond(
        learned ??
          "Teach format use karein: 'sikho fact: Topic => Explanation' ya 'reinforce: apps | your sample prompt'"
      );
    }
    case "llm_train_project": {
      const existing = apps.listGeneratedProjects();
      const mentioned = existing.find((p) => text.toLowerCase().includes(p.slug.toLowerCase()));
      const slugMatch = text.match(/\b([a-z0-9]+(?:-[a-z0-9]+)+)\b/i);
      const targetSlug = mentioned?.slug ?? slugMatch?.[1] ?? existing[0]?.slug ?? "";
      if (!targetSlug) {
        return respond("Workspace mein abhi koi project nahi hai. Pehle ek project add karein fir main uske code par targeted Sub-LLM training karunga.");
      }
      const report = trainLlmsOnWorkspaceProject(targetSlug, 2);
      if (!report) {
        return respond(`Project \`${targetSlug}\` workspace mein nahi mila.`);
      }
      for (const s of report.trainedSubLlms) {
        steps.push(`Trained ${s.id} (+${s.samplesAdded} samples, ${s.validationAccuracy}%)`);
      }
      return respond(formatProjectTrainingSummary(report));
    }
    case "llm_train": {
      const res = localThinkingLLM.trainAllModels(2);
      const st = res.stats;
      const rows = [
        `- main-llm: ${st.mainParameterCount.toLocaleString()} params | epochs=${st.epochsCompleted} | loss=${st.trainLoss} | val_acc=${st.validationAccuracy}%`,
        ...st.subLlmDetails.map(
          (sub) =>
            `- ${sub.id}: ${sub.parameterCount.toLocaleString()} params | epochs=${sub.epochsCompleted} | loss=${sub.trainLoss} | val_acc=${sub.validationAccuracy}%`
        ),
      ];
      return respond(
        [
          `Completed +${res.epochs} training epochs across ALL 6 LLMs (${st.totalParameters.toLocaleString()} total parameters) in ${res.trainTimeMs}ms:`,
          ...rows,
        ].join("\n")
      );
    }
    case "llm_stats": {
      const st = localThinkingLLM.getStats();
      return respond(
        [
          `Self-LLM Neural Core Diagnostics:`,
          `- Total Trained Parameters: ${st.totalParameters.toLocaleString()} (Main: ${st.mainParameterCount.toLocaleString()} + 5 Sub-LLMs: ${st.subLlmTotalParameters.toLocaleString()})`,
          `- Vocabulary tokens: ${st.vocabSize.toLocaleString()}`,
          `- Main Architecture: ${st.embeddingDim}d embeddings + ${st.hiddenDim}h GELU MLP (${st.epochsCompleted} epochs, loss=${st.trainLoss}, acc=${st.validationAccuracy}%)`,
          `- Sub-LLMs (${st.subLlms.length}): ${st.subLlmDetails.map((s) => `${s.id} (${s.parameterCount.toLocaleString()}p, ${s.validationAccuracy}%)`).join(" | ")}`,
          `- Trained intents: ${st.intentCount.toLocaleString()}`,
          `- Indexed corpus passages: ${st.passageCount.toLocaleString()}`,
          `- Bigram/trigram graph links: ${st.markovEdgesCount.toLocaleString()}`,
          `- Persistent taught facts: ${st.learnedFactsCount}`,
          `- Working memory turns: ${st.workingMemoryTurns}/8`,
        ].join("\n")
      );
    }
    case "writer":
      return respond(markLoaded("writer", writer).run(text));
    case "compiler":
      return respond(markLoaded("compiler", compiler).run(text));
    case "solver":
      return respond(markLoaded("solver", solver).run(text, steps));
    case "planner_teach":
      return respond(markLoaded("planner", planner).teach(text));
    case "planner_forget":
      return respond(markLoaded("planner", planner).forget());
    case "planner":
      return respond(markLoaded("planner", planner).run(text, steps));
    case "online": {
      if (/^(?:library seekho|learn library)\s*:/i.test(text.trim())) {
        const repoId = repoAnalyzer.parseRepoIdentifier(text);
        if (!repoId) {
          return respond("Public GitHub repo likhein, jaise: `library seekho: 1mrnewton/cutlass`.");
        }
        return trainGithubRepo(repoId);
      }
      steps.push("Online dhoondh raha hoon");
      return respond(await markLoaded("online", online).run(text));
    }
    case "file_reader":
      return respond(await markLoaded("file_reader", file_reader).run(text));
    case "google_search":
      return respond(await markLoaded("google_search", google_search).run(text));
    case "counter":
      return respond(markLoaded("counter", counter).run(text));
    case "json_tool":
      return respond(markLoaded("json_tool", json_tool).run(text));
    case "encode":
      return respond(markLoaded("encode", encode).run(text));
    case "learner":
      return respond(
        await markLoaded("learner", learner).run(
          decision.codePayload ?? text,
          settings.auto_online,
          decision.explicitCodeLanguage
        )
      );
    case "memory":
      return respond(markLoaded("memory", memorySkill).run(text));
    case "calculator":
      return respond(markLoaded("calculator", calculator).run(text));
    case "clock":
      return respond(markLoaded("clock", clock).run(text));
    case "lang_skills":
      return respond(markLoaded("lang_skills", lang_skills).run(text));
    case "examples":
      return respond(markLoaded("examples", examples).run(text));
    case "libraries":
      return respond(markLoaded("libraries", libraries).run(text));
    case "color":
      return respond(markLoaded("color", color).run(text));
    case "date_diff":
      return respond(markLoaded("date_diff", date_diff).run(text));
    case "gitignore":
      return respond(markLoaded("gitignore", gitignore).run(text));
    case "todo":
      return respond(markLoaded("todo", todo).run(text));
    case "converter":
      return respond(markLoaded("converter", converter).run(text));
    case "password":
      return respond(markLoaded("password", password).run(text));
    case "commands":
      return respond(markLoaded("commands", commands).run(text));
    case "error_help":
      return respond(markLoaded("error_help", error_help).run(text));
    case "code_analyzer_help": {
      const errMatch = markLoaded("error_help", error_help).find(text);
      if (errMatch) return respond(errMatch);
      return respond(
        "Code check karne ke liye snippet paste karein, ya likhein: check kotlin: <code> / check json: {...} / check rust: <code>"
      );
    }
    case "conversation": {
      const talk = markLoaded("conversation", conversation);
      return respond(talk.run(text) ?? talk.UNSURE[decision.language]);
    }
    case "knowledge": {
      const query = decision.normalizedQuery;
      const answer = markLoaded("knowledge", knowledge).run(
        query,
        steps,
        decision.isFollowUp || query.includes("detail") || query.includes("example")
      );
      if (steps.includes("koi match nahi")) {
        if (settings.auto_online) {
          steps.push("Local nahi mila, online dhoondh raha hoon");
          return respond(await markLoaded("online", online).run(query));
        }
        const libHit = markLoaded("library", library).search(query);
        if (libHit) return respond(libHit);
        const neuralAnswer = localThinkingLLM.answerFromCorpus(query);
        if (neuralAnswer) {
          steps.push("Self-LLM corpus attention matched");
          return respond(neuralAnswer);
        }
      }
      return respond(answer);
    }
    case "animation":
      return respond(markLoaded("animation", animation).run(decision.normalizedQuery));
    case "repo_analyzer": {
      const repoId = repoAnalyzer.parseRepoIdentifier(text);
      if (!repoId) {
        return respond("Valid GitHub repository likhein, jaise: `1mrnewton/cutlass check karke uske jaisa project banao`.");
      }
      if (/^(?:library seekho|learn library)\s*:/i.test(text.trim())) {
        return trainGithubRepo(repoId);
      }
      steps.push(`GitHub API se ${repoId} inspect kar raha hoon`);
      try {
        const analysis = await markLoaded("repo_analyzer", repoAnalyzer).analyzeGithubRepo(repoId);
        const summaryText = repoAnalyzer.formatRepoAnalysisSummary(analysis);
        const wantsSynthesize =
          /\b(banao|banado|banake|create|build|generate|make|synthesize|clone|jaisa|jessa|tarah|like|uske|workspace|project|app|scaffold)\b/i.test(
            text
          );
        if (!wantsSynthesize) {
          return respond(summaryText);
        }

        const ws = markLoaded("rust_workspace", rustWorkspace).generateMultiCrateWorkspace({
          repoAnalysis: analysis,
          description: text,
          title: reasoning.extracted.appName,
          functions: reasoning.extracted.functions,
        });
        const trainingReport = trainLlmsOnFiles(ws.slug, ws.files, 1);
        for (const s of ws.thinkingSteps) steps.push(s);
        steps.push(`Sub-LLMs: ${ws.subLlms.join(" -> ")}`);
        steps.push(
          `Auto-Trained: ${trainingReport.trainedSubLlms.map((t) => `${t.id} (+${t.samplesAdded})`).join(", ") || "main-llm"}`
        );
        steps.push(`Saved ${ws.files.length} files in workspace/apps/${ws.slug}/`);

        const fileList = ws.files.map((f) => `- workspace/apps/${ws.slug}/${f.relativePath}`).join("\n");
        const out = [
          summaryText,
          "",
          `Synthesized Multi-Crate Workspace: **${ws.title}** (\`workspace/apps/${ws.slug}/\`)`,
          `Crates (${ws.crates.length}): ${ws.crates.join(", ")}`,
          "",
          formatProjectTrainingSummary(trainingReport),
          "",
          `Files created (${ws.files.length}):\n${fileList}`,
        ].join("\n");

        return respond(
          out,
          {
            slug: ws.slug,
            title: ws.title,
            language: ws.language,
            files: ws.files.map((f) => f.relativePath),
          },
          ws.subLlmTrace
        );
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        return respond(
          `GitHub API se \`${repoId}\` analyze nahi ho paya (${msg}).\nAap Files tab ke "+ Add Project" me bhi repo try kar sakte hain ya direct multi-crate prompt de sakte hain (jaise: \`rust desktop video editor workspace with mcp server banao\`).`
        );
      }
    }
    case "apps": {
      const { reply: out, project } = markLoaded("apps", apps).runWithMeta(
        text,
        reasoning.extracted
      );
      const trainingReport = trainLlmsOnFiles(project.slug, project.files, 1);
      for (const s of project.thinkingSteps) steps.push(s);
      steps.push(`Sub-LLMs: ${project.subLlms.join(" -> ")}`);
      steps.push(
        `Auto-Trained: ${trainingReport.trainedSubLlms.map((t) => `${t.id} (+${t.samplesAdded})`).join(", ") || "main-llm"}`
      );
      steps.push(`Saved ${project.files.length} files in workspace/apps/${project.slug}/`);
      const enrichedOut = `${out}\n\n---\n\n${formatProjectTrainingSummary(trainingReport)}`;
      return respond(
        enrichedOut,
        {
          slug: project.slug,
          title: project.title,
          language: project.language,
          files: project.files.map((f) => f.relativePath),
        },
        project.subLlmTrace
      );
    }
    case "library": {
      const talk = markLoaded("conversation", conversation);
      const hit = markLoaded("library", library).search(decision.normalizedQuery);
      if (hit) return respond(hit);
      const neuralAnswer = localThinkingLLM.answerFromCorpus(decision.normalizedQuery);
      if (neuralAnswer) {
        steps.push("Self-LLM corpus attention matched");
        return respond(neuralAnswer);
      }
      return respond(talk.UNSURE[decision.language]);
    }
    default: {
      const talk = markLoaded("conversation", conversation);
      const neuralAnswer = localThinkingLLM.answerFromCorpus(decision.normalizedQuery);
      if (neuralAnswer) {
        steps.push("Self-LLM corpus attention matched");
        return respond(neuralAnswer);
      }
      return respond(talk.UNSURE[decision.language]);
    }
  }
}

export function getSkillCatalog() {
  const skillSets: Array<{ id: string; hasSkillsTxt: boolean; hasBasics: boolean; sampleCount: number }> = [];
  if (fs.existsSync(AGENT_SKILLS_DIR)) {
    for (const entry of fs.readdirSync(AGENT_SKILLS_DIR, { withFileTypes: true })) {
      if (!entry.isDirectory()) continue;
      const refsDir = path.join(AGENT_SKILLS_DIR, entry.name, "references");
      const skillsTxt = path.join(refsDir, "skills.txt");
      const basicsMd = path.join(refsDir, "basics.md");
      let sampleCount = 0;
      if (fs.existsSync(skillsTxt)) {
        sampleCount = fs
          .readFileSync(skillsTxt, "utf-8")
          .split(/\r?\n/)
          .filter((l) => l.includes(" :: ")).length;
      } else if (fs.existsSync(refsDir)) {
        sampleCount = fs.readdirSync(refsDir).filter((f) => f.endsWith(".md")).length;
      }
      skillSets.push({
        id: entry.name,
        hasSkillsTxt: fs.existsSync(skillsTxt),
        hasBasics: fs.existsSync(basicsMd),
        sampleCount,
      });
    }
  }
  return {
    skillSets: skillSets.sort((a, b) => a.id.localeCompare(b.id)),
    loaded: Array.from(loadedSet),
    settings: { ...settings },
  };
}
