import { BookOpen, Code2, Cpu, Moon, Sparkles, Sun } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { ChatInterface } from "./components/ChatInterface";
import { CommandGuide } from "./components/CommandGuide";
import { SkillCatalog } from "./components/SkillCatalog";
import { WorkspaceFiles } from "./components/WorkspaceFiles";
import type {
  ChatMessage,
  CreatedProjectMeta,
  ExtractedAppSpec,
  GeneratedProjectSummary,
  LlmStatsResponse,
  RouteOverride,
  RouteSummary,
  SkillCatalogResponse,
  SkillSetInfo,
  SubLlmStepTrace,
  ThemeMode,
} from "./types";

type ActiveTab = "assistant" | "skills" | "files" | "guide";

function formatTime(): string {
  const now = new Date();
  return `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;
}

export function App() {
  const [theme, setTheme] = useState<ThemeMode>(() => {
    try {
      const saved = localStorage.getItem("mymodel_theme");
      return saved === "light" ? "light" : "dark";
    } catch {
      return "dark";
    }
  });

  const [desktopLayout, setDesktopLayout] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem("mymodel_layout");
      return saved === "responsive" ? false : true;
    } catch {
      return true;
    }
  });
  const [activeTab, setActiveTab] = useState<ActiveTab>("assistant");
  const [routeOverride, setRouteOverride] = useState<RouteOverride>("auto");
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [isSending, setIsSending] = useState(false);
  const [loadedSkills, setLoadedSkills] = useState<string[]>([]);
  const [skillSets, setSkillSets] = useState<SkillSetInfo[]>([]);
  const [llmStats, setLlmStats] = useState<LlmStatsResponse | null>(null);
  const [autoOnline, setAutoOnline] = useState(false);
  const [generatedProjects, setGeneratedProjects] = useState<GeneratedProjectSummary[]>([]);
  const [selectedProjectSlug, setSelectedProjectSlug] = useState<string | null>(null);

  useEffect(() => {
    try {
      localStorage.setItem("mymodel_layout", desktopLayout ? "desktop" : "responsive");
    } catch {
      // ignore storage errors
    }
  }, [desktopLayout]);

  useEffect(() => {
    window.scrollTo({ top: 0, left: 0, behavior: "instant" });
  }, [activeTab]);

  useEffect(() => {
    const root = document.documentElement;
    if (theme === "dark") {
      root.classList.add("dark");
    } else {
      root.classList.remove("dark");
    }
    try {
      localStorage.setItem("mymodel_theme", theme);
    } catch {
      // ignore storage errors
    }
  }, [theme]);

  const refreshGeneratedProjects = useCallback(() => {
    fetch("/api/generated")
      .then((res) => res.json())
      .then((data: { projects?: GeneratedProjectSummary[] }) => {
        setGeneratedProjects(data.projects ?? []);
      })
      .catch(() => {
        // ignore fetch error
      });
  }, []);

  const refreshLlmStats = useCallback(() => {
    fetch("/api/llm/stats")
      .then((res) => res.json())
      .then((data: LlmStatsResponse) => {
        if (typeof data?.vocabSize === "number") {
          setLlmStats(data);
        }
      })
      .catch(() => {
        // ignore fetch error
      });
  }, []);

  useEffect(() => {
    fetch("/api/skills")
      .then((res) => res.json())
      .then((data: SkillCatalogResponse) => {
        setSkillSets(data.skillSets ?? []);
        setLoadedSkills(data.loaded ?? []);
        setAutoOnline(Boolean(data.settings?.auto_online));
      })
      .catch(() => {
        // ignore initial fetch error
      });
    refreshGeneratedProjects();
    refreshLlmStats();
  }, [refreshGeneratedProjects, refreshLlmStats]);

  const sendMessage = useCallback(
    async (text: string, options?: { stayOnCurrentTab?: boolean }) => {
      const trimmed = text.trim();
      if (!trimmed || isSending) return;

      const userMsg: ChatMessage = {
        id: `u-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        role: "user",
        text: trimmed,
        timestamp: formatTime(),
      };

      setMessages((prev) => [...prev, userMsg]);
      setIsSending(true);
      if (!options?.stayOnCurrentTab) {
        setActiveTab("assistant");
      }

      try {
        const resp = await fetch("/chat", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ message: trimmed, routeOverride }),
        });
        const data = (await resp.json()) as {
          reply?: string;
          loaded?: string[];
          steps?: string[];
          thinking?: string[];
          subLlmTrace?: SubLlmStepTrace[];
          extractedSpec?: ExtractedAppSpec;
          route?: RouteSummary;
          createdProject?: CreatedProjectMeta;
        };

        if (Array.isArray(data.loaded)) {
          setLoadedSkills(data.loaded);
        }

        if (data.createdProject) {
          setSelectedProjectSlug(data.createdProject.slug);
          refreshGeneratedProjects();
        }

        const assistantMsg: ChatMessage = {
          id: `a-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          role: "assistant",
          text: data.reply ?? "Koi jawab nahi mila.",
          timestamp: formatTime(),
          steps: data.steps ?? [],
          thinking: data.thinking,
          subLlmTrace: data.subLlmTrace,
          extractedSpec: data.extractedSpec,
          route: data.route,
          createdProject: data.createdProject,
        };
        setMessages((prev) => [...prev, assistantMsg]);
        refreshLlmStats();
      } catch {
        const errMsg: ChatMessage = {
          id: `e-${Date.now()}`,
          role: "assistant",
          text: "Server se connect nahi ho paya. Dobara koshish karein.",
          timestamp: formatTime(),
          error: true,
        };
        setMessages((prev) => [...prev, errMsg]);
      } finally {
        setIsSending(false);
      }
    },
    [isSending, refreshGeneratedProjects, refreshLlmStats, routeOverride]
  );

  const appendAssistantMessage = useCallback(
    (
      text: string,
      meta?: {
        steps?: string[];
        thinking?: string[];
        createdProject?: CreatedProjectMeta;
      }
    ) => {
      const assistantMsg: ChatMessage = {
        id: `a-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        role: "assistant",
        text,
        timestamp: formatTime(),
        steps: meta?.steps,
        thinking: meta?.thinking,
        createdProject: meta?.createdProject,
      };
      setMessages((prev) => [...prev, assistantMsg]);
    },
    []
  );

  const handleToggleAutoOnline = async (nextVal: boolean) => {
    setAutoOnline(nextVal);
    try {
      await fetch("/api/settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ auto_online: nextVal }),
      });
    } catch {
      // ignore
    }
  };

  const handleClearChat = async () => {
    setMessages([]);
    try {
      await fetch("/api/settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ resetMemory: true }),
      });
      refreshLlmStats();
    } catch {
      // ignore
    }
  };

  const sidebarRoutes: Array<{
    id: RouteOverride;
    label: string;
    detail: string;
    icon: typeof Sparkles;
  }> = [
    {
      id: "auto",
      label: "Auto Route",
      detail: "Self-LLM + neural router",
      icon: Sparkles,
    },
    {
      id: "code_analyzer",
      label: "Code Analyzer",
      detail: "Detect, verify & repair code",
      icon: Code2,
    },
    {
      id: "knowledge_lookup",
      label: "Knowledge Lookup",
      detail: "Android, Kotlin, Rust docs",
      icon: BookOpen,
    },
    {
      id: "rust_planner",
      label: "Rust Planner",
      detail: "Synthesize Rust programs",
      icon: Cpu,
    },
  ];

  return (
    <div className="flex min-h-dvh min-w-0 flex-col bg-slate-50 text-slate-900 dark:bg-[#0B0F17] dark:text-slate-100">
      {/* Three-Zone Top Bar */}
        <header className="sticky top-0 z-30 flex h-14 shrink-0 items-center justify-between gap-2 border-b border-slate-200 bg-white px-3 dark:border-slate-800 dark:bg-[#0F1520] sm:gap-6 sm:px-6">
          <a
            href="/"
            className="flex shrink-0 items-center gap-2 text-sm font-semibold tracking-tight text-slate-900 dark:text-slate-100 sm:text-base"
          >
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-blue-600 text-white shadow-sm">
              <Sparkles className="h-4 w-4" aria-hidden="true" />
            </span>
            <span className="hidden sm:inline">My Model</span>
          </a>

          <nav className="flex min-w-0 items-center gap-1 text-sm font-medium sm:gap-2" aria-label="Primary navigation">
            {(
              [
                { id: "assistant", label: "Assistant" },
                { id: "skills", label: "Skills" },
                { id: "files", label: "Files" },
                { id: "guide", label: "Guide" },
              ] as const
            ).map((tab) => {
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`border-b-2 px-1.5 py-4 text-xs transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-blue-500 sm:px-3 sm:text-sm ${
                    active
                      ? "border-blue-600 text-slate-900 dark:border-blue-400 dark:text-slate-100"
                      : "border-transparent text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200"
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </nav>

          <div className="flex items-center shrink-0">
            <button
              type="button"
              onClick={() => setTheme((prev) => (prev === "dark" ? "light" : "dark"))}
              aria-label={`Switch to ${theme === "dark" ? "light" : "dark"} theme`}
              className="inline-flex h-10 items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 dark:border-slate-700 dark:bg-[#131A26] dark:text-slate-200 dark:hover:bg-slate-800 focus-visible:outline-2 focus-visible:outline-blue-500 whitespace-nowrap shrink-0"
            >
              {theme === "dark" ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
              <span>{theme === "dark" ? "Light" : "Dark"}</span>
            </button>
          </div>
        </header>

        {/* Main Workspace */}
        <div className="flex min-h-0 min-w-0 flex-1 items-stretch">
          {/* Desktop Sidebar (sticky & independently scrollable) */}
          <aside
            className={`${
              desktopLayout ? "hidden xl:flex" : "hidden lg:flex"
            } sticky top-14 h-[calc(100vh-3.5rem)] w-64 shrink-0 flex-col justify-between overflow-y-auto border-r border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-[#0F1520]`}
          >
          <div className="space-y-6">
            <div>
              <h2 className="px-2 text-xs font-semibold text-slate-500 dark:text-slate-400">
                Local Skill Router
              </h2>
              <div className="mt-2 space-y-1">
                {sidebarRoutes.map((item) => {
                  const Icon = item.icon;
                  const active = routeOverride === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        setRouteOverride(item.id);
                        setActiveTab("assistant");
                      }}
                      className={`flex w-full items-start gap-2.5 rounded-lg px-2.5 py-2 text-left transition-colors focus-visible:outline-2 focus-visible:outline-blue-500 ${
                        active
                          ? "bg-blue-50 text-blue-700 dark:bg-blue-950/50 dark:text-blue-300"
                          : "text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800/70"
                      }`}
                    >
                      <Icon className="mt-0.5 h-4 w-4 shrink-0" />
                      <div className="min-w-0">
                        <div className="text-xs font-semibold whitespace-nowrap">{item.label}</div>
                        <div className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                          {item.detail}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="border-t border-slate-200 pt-4 dark:border-slate-800">
              <h2 className="px-2 text-xs font-semibold text-slate-500 dark:text-slate-400">
                Search Fallback
              </h2>
              <label className="mt-2 flex cursor-pointer items-center justify-between rounded-lg px-2.5 py-2 text-xs text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800/70">
                <span>Auto online search</span>
                <input
                  type="checkbox"
                  checked={autoOnline}
                  onChange={(e) => handleToggleAutoOnline(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300 accent-blue-600 dark:border-slate-700"
                />
              </label>
            </div>

            <div className="border-t border-slate-200 pt-4 dark:border-slate-800">
              <h2 className="px-2 text-xs font-semibold text-slate-500 dark:text-slate-400">
                Preview Layout
              </h2>
              <div
                className="mt-2 grid grid-cols-2 gap-1 rounded-lg bg-slate-100 p-1 dark:bg-slate-900"
                role="group"
                aria-label="Preview layout mode"
              >
                <button
                  type="button"
                  onClick={() => setDesktopLayout(true)}
                  className={`rounded-md px-2 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    desktopLayout
                      ? "bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-slate-100"
                      : "text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200"
                  }`}
                >
                  Desktop
                </button>
                <button
                  type="button"
                  onClick={() => setDesktopLayout(false)}
                  className={`rounded-md px-2 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    !desktopLayout
                      ? "bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-slate-100"
                      : "text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200"
                  }`}
                >
                  Fit Width
                </button>
              </div>
            </div>

            <div className="border-t border-slate-200 pt-4 dark:border-slate-800">
              <h2 className="px-2 text-xs font-semibold text-slate-500 dark:text-slate-400">
                Active Skills ({loadedSkills.length})
              </h2>
              <div className="mt-2 px-2 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                {loadedSkills.length > 0 ? (
                  <span className="font-mono">{loadedSkills.join(", ")}</span>
                ) : (
                  <span>None loaded yet</span>
                )}
              </div>
            </div>
          </div>

          <div className="mt-4 border-t border-slate-200 pt-3 dark:border-slate-800">
            <button
              type="button"
              onClick={handleClearChat}
              className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 dark:border-slate-800 dark:text-slate-300 dark:hover:bg-slate-800 whitespace-nowrap"
            >
              Reset conversation
            </button>
          </div>
        </aside>

        {/* Active View */}
        <main className="min-h-0 min-w-0 flex-1">
          {activeTab === "assistant" && (
            <ChatInterface
              messages={messages}
              isSending={isSending}
              routeOverride={routeOverride}
              desktopLayout={desktopLayout}
              onDesktopLayoutChange={setDesktopLayout}
              onRouteOverrideChange={setRouteOverride}
              onSend={sendMessage}
              onRetry={sendMessage}
              onClear={handleClearChat}
              onOpenProject={(slug) => {
                setSelectedProjectSlug(slug);
                refreshGeneratedProjects();
                setActiveTab("files");
              }}
            />
          )}
          {activeTab === "skills" && (
            <SkillCatalog
              skillSets={skillSets}
              loadedSkills={loadedSkills}
              llmStats={llmStats}
              onRunCommand={sendMessage}
              onStatsUpdated={setLlmStats}
            />
          )}
          {activeTab === "files" && (
            <WorkspaceFiles
              projects={generatedProjects}
              selectedSlug={selectedProjectSlug}
              desktopLayout={desktopLayout}
              messages={messages}
              isSending={isSending}
              onSelectSlug={setSelectedProjectSlug}
              onRefresh={refreshGeneratedProjects}
              onSend={(text) => void sendMessage(text, { stayOnCurrentTab: true })}
              onRetry={(text) => void sendMessage(text, { stayOnCurrentTab: true })}
              onClear={handleClearChat}
              onAppendAssistantMessage={appendAssistantMessage}
              onStatsUpdated={setLlmStats}
            />
          )}
          {activeTab === "guide" && <CommandGuide onRunCommand={sendMessage} />}
        </main>
      </div>
    </div>
  );
}
