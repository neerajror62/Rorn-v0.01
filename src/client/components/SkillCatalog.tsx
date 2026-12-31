import { Search } from "lucide-react";
import { useState } from "react";
import type { LlmStatsResponse, SkillSetInfo } from "../types";

interface SkillCatalogProps {
  skillSets: SkillSetInfo[];
  loadedSkills: string[];
  llmStats: LlmStatsResponse | null;
  onRunCommand: (command: string) => void;
}

export function SkillCatalog({ skillSets, loadedSkills, llmStats, onRunCommand }: SkillCatalogProps) {
  const [query, setQuery] = useState("");

  const filtered = skillSets.filter((s) =>
    s.id.toLowerCase().includes(query.trim().toLowerCase())
  );

  return (
    <div className="px-4 py-6 sm:px-8">
      <div className="mx-auto max-w-6xl space-y-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
              Local Skill Catalog
            </h1>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
              Inspect bundled reference sets and the live Self-LLM neural engine powering local routing and synthesis.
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
          <section aria-label="Self-LLM Engine Capacity" className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-[#131A26]">
              <div className="text-xs font-medium text-slate-500 dark:text-slate-400">Vocabulary</div>
              <div className="mt-1 font-mono text-xl font-semibold text-slate-900 tabular-nums dark:text-slate-100">
                {llmStats.vocabSize.toLocaleString()}
              </div>
              <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                Bilingual + subword tokens
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-[#131A26]">
              <div className="text-xs font-medium text-slate-500 dark:text-slate-400">Neural Core</div>
              <div className="mt-1 font-mono text-xl font-semibold text-slate-900 tabular-nums dark:text-slate-100">
                {llmStats.embeddingDim}d + {llmStats.hiddenDim}h
              </div>
              <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                GELU MLP + sparse head
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-[#131A26]">
              <div className="text-xs font-medium text-slate-500 dark:text-slate-400">Corpus Index</div>
              <div className="mt-1 font-mono text-xl font-semibold text-slate-900 tabular-nums dark:text-slate-100">
                {llmStats.passageCount.toLocaleString()}
              </div>
              <div className="mt-1 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                {llmStats.markovEdgesCount.toLocaleString()} Markov links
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
