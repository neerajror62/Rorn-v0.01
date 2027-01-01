import { RefreshCw, Search } from "lucide-react";
import { useState } from "react";
import type { LlmStatsResponse, SkillSetInfo } from "../types";

interface SkillCatalogProps {
  skillSets: SkillSetInfo[];
  loadedSkills: string[];
  llmStats: LlmStatsResponse | null;
  onRunCommand: (command: string) => void;
  onStatsUpdated?: (stats: LlmStatsResponse) => void;
}

export function SkillCatalog({
  skillSets,
  loadedSkills,
  llmStats,
  onRunCommand,
  onStatsUpdated,
}: SkillCatalogProps) {
  const [query, setQuery] = useState("");
  const [isTraining, setIsTraining] = useState(false);
  const [trainStatus, setTrainStatus] = useState<string | null>(null);

  const filtered = skillSets.filter((s) =>
    s.id.toLowerCase().includes(query.trim().toLowerCase())
  );

  const handleTrainAll = async () => {
    if (isTraining) return;
    setIsTraining(true);
    setTrainStatus(null);
    try {
      const resp = await fetch("/api/llm/train", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ epochs: 2 }),
      });
      const data = (await resp.json()) as {
        epochs?: number;
        trainTimeMs?: number;
        stats?: LlmStatsResponse;
      };
      if (data.stats) {
        onStatsUpdated?.(data.stats);
      }
      if (typeof data.epochs === "number") {
        setTrainStatus(`+${data.epochs} epochs completed across all 6 LLMs in ${data.trainTimeMs ?? 0}ms.`);
      }
    } catch {
      setTrainStatus("Training request failed. Retry in a moment.");
    } finally {
      setIsTraining(false);
    }
  };

  const totalParams = llmStats?.totalParameters ?? 0;

  return (
    <div className="px-4 py-6 sm:px-8">
      <div className="mx-auto max-w-6xl space-y-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
              Local Skill Catalog &amp; 5M+ Neural Core
            </h1>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
              Inspect bundled reference sets and the trained multi-LLM neural ensemble powering local routing, reasoning, and code synthesis.
            </p>
          </div>

          <div className="relative w-full sm:w-72">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Filter skill sets..."
              aria-label="Filter skill sets"
              className="h-10 w-full rounded-lg border border-slate-200 bg-white pr-3 pl-9 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none dark:border-slate-800 dark:bg-[#131A26] dark:text-slate-100 dark:placeholder:text-slate-500"
            />
          </div>
        </div>

        {llmStats && (
          <>
            <section aria-label="Self-LLM Engine Capacity" className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-[#131A26]">
                <div className="text-xs font-medium text-slate-500 dark:text-slate-400">Total Parameters</div>
                <div className="mt-1 font-mono text-xl font-semibold text-slate-900 tabular-nums dark:text-slate-100">
                  {totalParams > 0 ? totalParams.toLocaleString() : llmStats.vocabSize.toLocaleString()}
                </div>
                <div className="mt-1 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                  Main {(llmStats.mainParameterCount ?? 0).toLocaleString()} + 5 Sub-LLMs
                </div>
              </div>

              <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-[#131A26]">
                <div className="text-xs font-medium text-slate-500 dark:text-slate-400">Main-LLM Core</div>
                <div className="mt-1 font-mono text-xl font-semibold text-slate-900 tabular-nums dark:text-slate-100">
                  {llmStats.embeddingDim}d + {llmStats.hiddenDim}h
                </div>
                <div className="mt-1 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                  Acc {llmStats.validationAccuracy ?? 0}% · Loss {llmStats.trainLoss ?? 0}
                </div>
              </div>

              <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-[#131A26]">
                <div className="text-xs font-medium text-slate-500 dark:text-slate-400">Vocabulary &amp; Index</div>
                <div className="mt-1 font-mono text-xl font-semibold text-slate-900 tabular-nums dark:text-slate-100">
                  {llmStats.vocabSize.toLocaleString()}
                </div>
                <div className="mt-1 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                  {llmStats.passageCount.toLocaleString()} passages · {llmStats.markovEdgesCount.toLocaleString()} links
                </div>
              </div>

              <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-[#131A26]">
                <div className="text-xs font-medium text-slate-500 dark:text-slate-400">Trained Intents</div>
                <div className="mt-1 font-mono text-xl font-semibold text-slate-900 tabular-nums dark:text-slate-100">
                  {llmStats.intentCount.toLocaleString()}
                </div>
                <div className="mt-1 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                  Memory: {llmStats.workingMemoryTurns}/8 · Facts: {llmStats.learnedFactsCount}
                </div>
              </div>
            </section>

            <section
              aria-label="6-LLM Parameter and Training Matrix"
              className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#131A26]"
            >
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-4 py-3 dark:border-slate-800">
                <div>
                  <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
                    Multi-LLM Training Matrix ({totalParams.toLocaleString()} Trained Parameters)
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Main-LLM ({(llmStats.mainParameterCount ?? 0).toLocaleString()}) + 5 Specialized Sub-LLMs ({(llmStats.subLlmTotalParameters ?? 0).toLocaleString()})
                  </p>
                </div>

                <button
                  type="button"
                  onClick={handleTrainAll}
                  disabled={isTraining}
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 text-xs font-medium text-white transition-colors hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-blue-500 whitespace-nowrap shrink-0"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${isTraining ? "animate-spin" : ""}`} />
                  <span>{isTraining ? "Training All LLMs..." : "Train All LLMs (+2 Epochs)"}</span>
                </button>
              </div>

              {trainStatus && (
                <div className="border-b border-slate-200 bg-blue-50/70 px-4 py-2 text-xs text-blue-800 dark:border-slate-800 dark:bg-blue-950/30 dark:text-blue-200">
                  {trainStatus}
                </div>
              )}

              <div className="grid grid-cols-12 border-b border-slate-200 px-4 py-2 text-xs font-medium text-slate-500 dark:border-slate-800 dark:text-slate-400">
                <div className="col-span-4">Model</div>
                <div className="col-span-2 text-right tabular-nums">Parameters</div>
                <div className="col-span-2 text-right tabular-nums">Samples</div>
                <div className="col-span-1 text-right tabular-nums">Epochs</div>
                <div className="col-span-1 text-right tabular-nums">Loss</div>
                <div className="col-span-2 text-right tabular-nums">Val Accuracy</div>
              </div>

              <div className="divide-y divide-slate-200 dark:divide-slate-800 text-xs">
                <div className="grid grid-cols-12 items-center px-4 py-2.5 bg-slate-50/60 dark:bg-[#0F1520]/60">
                  <div className="col-span-4 min-w-0 pr-2">
                    <div className="font-mono font-semibold text-slate-900 dark:text-slate-100">main-llm</div>
                    <div className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                      Intent Planning, AST Slot Extraction &amp; Sub-LLM Router
                    </div>
                  </div>
                  <div className="col-span-2 text-right font-mono text-slate-800 dark:text-slate-200 tabular-nums">
                    {(llmStats.mainParameterCount ?? 0).toLocaleString()}
                  </div>
                  <div className="col-span-2 text-right font-mono text-slate-600 dark:text-slate-400 tabular-nums">
                    {llmStats.intentCount.toLocaleString()}
                  </div>
                  <div className="col-span-1 text-right font-mono text-slate-800 dark:text-slate-200 tabular-nums">
                    {llmStats.epochsCompleted ?? 0}
                  </div>
                  <div className="col-span-1 text-right font-mono text-slate-600 dark:text-slate-400 tabular-nums">
                    {(llmStats.trainLoss ?? 0).toFixed(4)}
                  </div>
                  <div className="col-span-2 text-right font-mono font-semibold text-blue-600 dark:text-blue-400 tabular-nums">
                    {llmStats.validationAccuracy ?? 0}%
                  </div>
                </div>

                {(llmStats.subLlmDetails ?? []).map((sub) => (
                  <div key={sub.id} className="grid grid-cols-12 items-center px-4 py-2.5">
                    <div className="col-span-4 min-w-0 pr-2">
                      <div className="font-mono font-semibold text-slate-900 dark:text-slate-100">{sub.id}</div>
                      <div className="truncate text-[11px] text-slate-500 dark:text-slate-400">{sub.role}</div>
                    </div>
                    <div className="col-span-2 text-right font-mono text-slate-800 dark:text-slate-200 tabular-nums">
                      {sub.parameterCount.toLocaleString()}
                    </div>
                    <div className="col-span-2 text-right font-mono text-slate-600 dark:text-slate-400 tabular-nums">
                      {sub.sampleCount.toLocaleString()}
                    </div>
                    <div className="col-span-1 text-right font-mono text-slate-800 dark:text-slate-200 tabular-nums">
                      {sub.epochsCompleted}
                    </div>
                    <div className="col-span-1 text-right font-mono text-slate-600 dark:text-slate-400 tabular-nums">
                      {sub.trainLoss.toFixed(4)}
                    </div>
                    <div className="col-span-2 text-right font-mono font-semibold text-blue-600 dark:text-blue-400 tabular-nums">
                      {sub.validationAccuracy}%
                    </div>
                  </div>
                ))}
              </div>
            </section>
          </>
        )}

        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#131A26]">
          <div className="grid grid-cols-12 border-b border-slate-200 px-4 py-2.5 text-xs font-medium text-slate-500 dark:border-slate-800 dark:text-slate-400">
            <div className="col-span-5">Skill Set</div>
            <div className="col-span-3 text-right tabular-nums">Entries</div>
            <div className="col-span-4 text-right">Action</div>
          </div>

          {filtered.length === 0 ? (
            <div className="px-4 py-8 text-center text-sm text-slate-500 dark:text-slate-400">
              No skill sets match &ldquo;{query}&rdquo;.
            </div>
          ) : (
            <div className="divide-y divide-slate-200 dark:divide-slate-800">
              {filtered.map((item) => {
                const cmd = item.hasSkillsTxt
                  ? `${
                      item.id === "jni-rust"
                        ? "jni"
                        : item.id === "ndk-cpp"
                        ? "ndk"
                        : item.id === "android-kotlin"
                        ? "android"
                        : item.id
                    } skills`
                  : item.hasBasics
                  ? `${item.id} example`
                  : `${item.id} architecture kya hai`;
                return (
                  <div
                    key={item.id}
                    className="grid grid-cols-12 items-center px-4 py-3 text-sm transition-colors hover:bg-slate-50 dark:hover:bg-[#172030]"
                  >
                    <div className="col-span-5 font-medium text-slate-900 dark:text-slate-100">
                      {item.id}
                    </div>
                    <div className="col-span-3 text-right font-mono text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                      {item.sampleCount}
                    </div>
                    <div className="col-span-4 flex justify-end">
                      <button
                        type="button"
                        onClick={() => onRunCommand(cmd)}
                        className="rounded-md border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:border-blue-500 hover:text-blue-600 dark:border-slate-700 dark:text-slate-300 dark:hover:border-blue-400 dark:hover:text-blue-400 whitespace-nowrap shrink-0"
                      >
                        Open
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="text-xs text-slate-500 dark:text-slate-400">
          Loaded in current session:{" "}
          <span className="font-mono text-slate-700 dark:text-slate-300">
            {loadedSkills.length > 0 ? loadedSkills.join(", ") : "none yet"}
          </span>
        </div>
      </div>
    </div>
  );
}
