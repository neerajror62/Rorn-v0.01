import {
  ArrowUp,
  Bot,
  ChevronDown,
  ChevronRight,
  FolderOpen,
  LoaderCircle,
  RotateCcw,
  Sparkles,
  UserRound,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { ChatMessage, InputLangPreset, RouteOverride } from "../types";
import { MessageContent } from "./MessageContent";

interface ChatInterfaceProps {
  messages: ChatMessage[];
  isSending: boolean;
  routeOverride: RouteOverride;
  desktopLayout: boolean;
  onDesktopLayoutChange: (desktop: boolean) => void;
  onRouteOverrideChange: (mode: RouteOverride) => void;
  onSend: (text: string) => void;
  onRetry: (text: string) => void;
  onClear: () => void;
  onOpenProject: (slug: string) => void;
}

const ROUTE_LABELS: Record<string, string> = {
  code_analyzer: "Code Analyzer",
  knowledge_lookup: "Knowledge Lookup",
  rust_planner: "Rust Planner",
  app_builder: "App Builder",
  search: "Search",
  utility: "Utility",
  conversation: "Conversation",
};

const LANG_LABELS: Record<string, string> = {
  en: "English",
  hinglish: "Hinglish",
  hi: "Hindi",
};

const STARTER_PROMPTS: Record<InputLangPreset, Array<{ title: string; subtitle: string; query: string }>> = {
  hinglish: [
    {
      title: "Multi-LLM: Kotlin + Rust + XML",
      subtitle: "Main-LLM handoff across kotlin-llm, rust-llm & xml-llm",
      query: "kotlin, rust aur xml use karke shop app banao jiska package name com.neeraj.shop ho aur isme calculateTax, applyDiscount functions aur name, price fields hone chahiye",
    },
    {
      title: "Knowledge Lookup",
      subtitle: "Android Room database setup",
      query: "Android database kaise banayein?",
    },
    {
      title: "Rust Program Planner",
      subtitle: "Step-by-step Rust synthesis",
      query: "plan: data.txt ke shabd nikalo, sort karo aur ginti karo",
    },
    {
      title: "Code Analyzer",
      subtitle: "Inspect & verify Kotlin syntax",
      query: 'check kotlin: fun greet(name: String) {\n  println("Namaste $name")\n}',
    },
  ],
  hi: [
    {
      title: "ऐप कोड जेनरेटर",
      subtitle: "Create Android Notes app files",
      query: "kotlin में नोट्स ऐप बनाओ",
    },
    {
      title: "ऐप संरचना (Knowledge)",
      subtitle: "Android architecture samjhein",
      query: "एंड्रॉइड ऐप संरचना समझाओ",
    },
    {
      title: "डेटाबेस (Knowledge)",
      subtitle: "Local data persistence",
      query: "एंड्रॉइड डेटाबेस कैसे बनाएं",
    },
    {
      title: "Rust Planner",
      subtitle: "Hindi + English planning",
      query: 'plan: "3 1 4 2" numbers sort karo aur square karo',
    },
  ],
  en: [
    {
      title: "Android App Builder",
      subtitle: "Generate multi-file Java/Kotlin project",
      query: "create a java calculator android app",
    },
    {
      title: "Code Analyzer",
      subtitle: "Check JSON or TypeScript snippet",
      query: 'check json: {"name": "My Model", "active": true}',
    },
    {
      title: "Knowledge Lookup",
      subtitle: "Browse 334 Kotlin patterns",
      query: "kotlin skills",
    },
    {
      title: "Rust Program Planner",
      subtitle: "Generate Rust program from spec",
      query: 'plan: "hello world rust" split words, uppercase and count',
    },
  ],
};

const ROUTE_OPTIONS: Array<{ id: RouteOverride; label: string }> = [
  { id: "auto", label: "Auto Route" },
  { id: "code_analyzer", label: "Code Analyzer" },
  { id: "knowledge_lookup", label: "Knowledge Lookup" },
  { id: "rust_planner", label: "Rust Planner" },
];

export function ChatInterface({
  messages,
  isSending,
  routeOverride,
  desktopLayout,
  onDesktopLayoutChange,
  onRouteOverrideChange,
  onSend,
  onRetry,
  onClear,
  onOpenProject,
}: ChatInterfaceProps) {
  const [input, setInput] = useState("");
  const [langPreset, setLangPreset] = useState<InputLangPreset>("hinglish");
  const [openTraces, setOpenTraces] = useState<Record<string, boolean>>({});
  const [openThinking, setOpenThinking] = useState<Record<string, boolean>>({});
  const endRef = useRef<HTMLDivElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, isSending]);

  const submitCurrent = () => {
    const trimmed = input.trim();
    if (!trimmed || isSending) return;
    setInput("");
    if (textareaRef.current) textareaRef.current.style.height = "";
    onSend(trimmed);
  };

  const toggleTrace = (id: string) => {
    setOpenTraces((prev) => {
      const next = !prev[id];
      if (next) setTimeout(() => endRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" }), 40);
      return { ...prev, [id]: next };
    });
  };

  const toggleThinking = (id: string) => {
    setOpenThinking((prev) => {
      const next = !prev[id];
      if (next) setTimeout(() => endRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" }), 40);
      return { ...prev, [id]: next };
    });
  };

  const placeholderByLang: Record<InputLangPreset, string> = {
    hinglish: "Hinglish, Hindi ya English mein poochein, ya code paste karein (Shift+Enter = nayi line)...",
    hi: "हिन्दी, Hinglish या English में सवाल लिखें या कोड पेस्ट करें...",
    en: "Ask a question in English, Hinglish, or Hindi, or paste code to analyze...",
  };

  return (
    <div className="flex h-[calc(100dvh-3.5rem)] min-h-[32rem] min-w-0 flex-col">
      {/* Workspace Toolbar */}
      <div className="z-10 flex shrink-0 flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-white px-3 py-2.5 dark:border-slate-800 dark:bg-[#0F1520] sm:px-6">
        <div
          className="flex max-w-full items-center gap-1 overflow-x-auto rounded-lg bg-slate-100 p-1 dark:bg-slate-900"
          role="group"
          aria-label="Local skill route selector"
        >
          {ROUTE_OPTIONS.map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => onRouteOverrideChange(opt.id)}
              className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-blue-500 ${
                routeOverride === opt.id
                  ? "bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-slate-100"
                  : "text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200"
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>

        <div className="flex max-w-full flex-wrap items-center justify-end gap-2 sm:gap-3">
          <div
            className="flex items-center gap-1 rounded-lg bg-slate-100 p-1 dark:bg-slate-900"
            role="group"
            aria-label="Input language preset"
          >
            {(
              [
                { id: "hinglish", label: "Hinglish" },
                { id: "hi", label: "हिन्दी" },
                { id: "en", label: "English" },
              ] as const
            ).map((l) => (
              <button
                key={l.id}
                type="button"
                onClick={() => setLangPreset(l.id)}
                className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-blue-500 ${
                  langPreset === l.id
                    ? "bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-slate-100"
                    : "text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200"
                }`}
              >
                {l.label}
              </button>
            ))}
          </div>

          <div
            className="flex items-center gap-1 rounded-lg bg-slate-100 p-1 dark:bg-slate-900"
            role="group"
            aria-label="Viewport layout"
          >
            <button
              type="button"
              onClick={() => onDesktopLayoutChange(true)}
              className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-blue-500 ${
                desktopLayout
                  ? "bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-slate-100"
                  : "text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200"
              }`}
            >
              Desktop
            </button>
            <button
              type="button"
              onClick={() => onDesktopLayoutChange(false)}
              className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-blue-500 ${
                !desktopLayout
                  ? "bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-slate-100"
                  : "text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200"
              }`}
            >
              Fit
            </button>
          </div>

          {messages.length > 0 && (
            <button
              type="button"
              onClick={onClear}
              className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 dark:border-slate-800 dark:text-slate-300 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
            >
              Clear chat
            </button>
          )}
        </div>
      </div>

      {/* Full-Page Scrollable Conversation Stream */}
      <div className="min-h-0 flex-1 overflow-y-auto px-3 py-5 sm:px-8 sm:py-6">
        <div className="mx-auto min-h-full max-w-5xl">
          {messages.length === 0 ? (
            <div className="flex min-h-full flex-col justify-center py-8">
              <div className="max-w-2xl">
                <div className="mb-4 inline-flex items-center gap-2 rounded-full border border-blue-200 bg-blue-50 px-3 py-1.5 text-xs font-medium text-blue-700 dark:border-blue-900/60 dark:bg-blue-950/40 dark:text-blue-300">
                  <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Local developer workspace</span>
                </div>
                <h1 className="text-3xl font-semibold tracking-tight text-slate-900 text-balance dark:text-slate-100 sm:text-4xl">
                  What are we building today?
                </h1>
                <p className="mt-2.5 text-[15px] leading-relaxed text-slate-600 dark:text-slate-400">
                  Write queries in Hinglish, Hindi, or English. The local skill router automatically
                  directs your request to the code analyzer, knowledge lookup, Android app builder,
                  or Rust program planner.
                </p>
              </div>

              <div className="mt-8 grid grid-cols-1 gap-3 sm:grid-cols-2">
                {STARTER_PROMPTS[langPreset].map((item) => (
                  <button
                    key={item.query}
                    type="button"
                    onClick={() => onSend(item.query)}
                    className="group flex flex-col items-start rounded-xl border border-slate-200 bg-white p-4 text-left transition-colors hover:border-blue-500/60 hover:bg-slate-50 dark:border-slate-800 dark:bg-[#131A26] dark:hover:border-blue-500/60 dark:hover:bg-[#172030] focus-visible:outline-2 focus-visible:outline-blue-500"
                  >
                    <span className="text-xs font-medium text-blue-600 dark:text-blue-400">
                      {item.title}
                    </span>
                    <span className="mt-1 text-sm font-medium text-slate-900 dark:text-slate-100">
                      {item.subtitle}
                    </span>
                    <span className="mt-2 line-clamp-2 font-mono text-xs text-slate-500 dark:text-slate-400">
                      {item.query}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <div className="divide-y divide-slate-200 dark:divide-slate-800/80" aria-live="polite">
              {messages.map((msg, index) => {
                const isUser = msg.role === "user";
                const traceOpen = Boolean(openTraces[msg.id]);
                const thinkingOpen = Boolean(openThinking[msg.id]);
                const prevUserText =
                  !isUser && index > 0 && messages[index - 1].role === "user"
                    ? messages[index - 1].text
                    : "";

                return (
                  <article key={msg.id} className="group py-5 first:pt-1">
                    <div className="mb-2 flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                      <span
                        className={`inline-flex h-7 w-7 items-center justify-center rounded-lg ${
                          isUser
                            ? "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300"
                            : "bg-blue-100 text-blue-700 dark:bg-blue-950/70 dark:text-blue-300"
                        }`}
                        aria-hidden="true"
                      >
                        {isUser ? <UserRound className="h-4 w-4" /> : <Bot className="h-4 w-4" />}
                      </span>
                      <span
                        className={`font-semibold ${
                          isUser
                            ? "text-slate-900 dark:text-slate-100"
                            : "text-blue-600 dark:text-blue-400"
                        }`}
                      >
                        {isUser ? "You" : "My Model"}
                      </span>
                      {msg.route && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>{ROUTE_LABELS[msg.route.category] ?? msg.route.category}</span>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono">{msg.route.target}</span>
                          <span aria-hidden="true">·</span>
                          <span>{LANG_LABELS[msg.route.language] ?? msg.route.language}</span>
                        </>
                      )}
                      <span aria-hidden="true">·</span>
                      <time className="font-mono tabular-nums">{msg.timestamp}</time>
                    </div>

                    <div
                      className={
                        isUser
                          ? "rounded-xl border border-slate-200 bg-white px-4 py-3 text-slate-900 shadow-sm dark:border-slate-800 dark:bg-[#131A26] dark:text-slate-100"
                          : msg.error
                          ? "rounded-xl border border-red-300 bg-red-50 px-4 py-3 text-red-900 dark:border-red-900/60 dark:bg-red-950/30 dark:text-red-200"
                          : "text-slate-800 dark:text-slate-200"
                      }
                    >
                      <MessageContent text={msg.text} />

                      {msg.error && prevUserText && (
                        <button
                          type="button"
                          onClick={() => onRetry(prevUserText)}
                          className="mt-3 inline-flex items-center gap-1.5 rounded-md border border-red-300 px-2.5 py-1 text-xs font-medium text-red-800 hover:bg-red-100 dark:border-red-800 dark:text-red-200 dark:hover:bg-red-900/40"
                        >
                          <RotateCcw className="h-3.5 w-3.5" />
                          <span>Retry</span>
                        </button>
                      )}
                    </div>

                    {!isUser &&
                      (msg.createdProject ||
                        (msg.thinking && msg.thinking.length > 0) ||
                        (msg.steps && msg.steps.length > 0)) && (
                        <div className="mt-2.5 space-y-2">
                          <div className="flex flex-wrap items-center gap-4">
                            {msg.createdProject && (
                              <button
                                type="button"
                                onClick={() => onOpenProject(msg.createdProject!.slug)}
                                className="inline-flex items-center gap-1.5 rounded-md border border-blue-500/40 bg-blue-50 px-3 py-1 text-xs font-medium text-blue-700 transition-colors hover:bg-blue-100 dark:border-blue-500/40 dark:bg-blue-950/40 dark:text-blue-300 dark:hover:bg-blue-900/50 whitespace-nowrap shrink-0"
                              >
                                <FolderOpen className="h-3.5 w-3.5" />
                                <span className="tabular-nums">
                                  Open {msg.createdProject.files.length} created files
                                </span>
                              </button>
                            )}

                            {msg.thinking && msg.thinking.length > 0 && (
                              <button
                                type="button"
                                onClick={() => toggleThinking(msg.id)}
                                className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 transition-colors hover:text-slate-900 dark:text-slate-300 dark:hover:text-slate-100"
                              >
                                {thinkingOpen ? (
                                  <ChevronDown className="h-3.5 w-3.5" />
                                ) : (
                                  <ChevronRight className="h-3.5 w-3.5" />
                                )}
                                <span className="tabular-nums">
                                  Thinking ({msg.thinking.length})
                                </span>
                              </button>
                            )}

                            {msg.steps && msg.steps.length > 0 && (
                              <button
                                type="button"
                                onClick={() => toggleTrace(msg.id)}
                                className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 transition-colors hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200"
                              >
                                {traceOpen ? (
                                  <ChevronDown className="h-3.5 w-3.5" />
                                ) : (
                                  <ChevronRight className="h-3.5 w-3.5" />
                                )}
                                <span className="tabular-nums">
                                  Routing trace ({msg.steps.length})
                                </span>
                              </button>
                            )}
                          </div>

                          {thinkingOpen && msg.thinking && msg.thinking.length > 0 && (
                            <div className="space-y-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs text-slate-700 dark:border-slate-800 dark:bg-[#0F1520] dark:text-slate-300">
                              <div className="space-y-1 font-mono leading-relaxed">
                                {msg.thinking.map((step, i) => (
                                  <div key={i}>{step}</div>
                                ))}
                              </div>
                              {msg.subLlmTrace && msg.subLlmTrace.length > 0 && (
                                <div className="border-t border-slate-200 pt-2 dark:border-slate-800">
                                  <div className="mb-1.5 font-semibold text-slate-800 dark:text-slate-200">
                                    Sub-LLM Orchestration &amp; Context Handoff ({msg.subLlmTrace.length})
                                  </div>
                                  <div className="space-y-1.5 font-mono text-[11px]">
                                    {msg.subLlmTrace.map((tr) => (
                                      <div
                                        key={tr.step}
                                        className="rounded border border-slate-200 bg-white px-2.5 py-1.5 dark:border-slate-800 dark:bg-[#131A26]"
                                      >
                                        <div className="font-semibold text-blue-600 dark:text-blue-400">
                                          [{tr.step}] {tr.from} → {tr.to} · {tr.stage}
                                        </div>
                                        {tr.neuralFocus && (
                                          <div className="text-slate-700 dark:text-slate-200">
                                            Neural Focus: {tr.neuralFocus}
                                          </div>
                                        )}
                                        <div className="text-slate-600 dark:text-slate-300">
                                          Input: {tr.inputContract}
                                        </div>
                                        <div className="text-slate-600 dark:text-slate-400">
                                          Output: {tr.outputSummary}
                                        </div>
                                        <div className="text-slate-500 dark:text-slate-400">
                                          Next: {tr.passedToNext}
                                        </div>
                                      </div>
                                    ))}
                                  </div>
                                </div>
                              )}
                              {msg.extractedSpec && (
                                <div className="border-t border-slate-200 pt-1.5 font-mono text-[11px] text-slate-600 dark:border-slate-800 dark:text-slate-400">
                                  {msg.extractedSpec.packageName && (
                                    <div>Package: {msg.extractedSpec.packageName}</div>
                                  )}
                                  {msg.extractedSpec.appName && (
                                    <div>App Name: {msg.extractedSpec.appName}</div>
                                  )}
                                  {msg.extractedSpec.screens && msg.extractedSpec.screens.length > 0 && (
                                    <div>
                                      Screens: {msg.extractedSpec.screens.join(", ")}
                                    </div>
                                  )}
                                  {msg.extractedSpec.functions.length > 0 && (
                                    <div>
                                      Functions: {msg.extractedSpec.functions.join(", ")}
                                    </div>
                                  )}
                                  {msg.extractedSpec.fields.length > 0 && (
                                    <div>
                                      Fields:{" "}
                                      {msg.extractedSpec.fields
                                        .map((f) => `${f.name}: ${f.kotlinType}`)
                                        .join(", ")}
                                    </div>
                                  )}
                                </div>
                              )}
                            </div>
                          )}

                          {traceOpen && msg.steps && msg.steps.length > 0 && (
                            <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-xs text-slate-600 dark:border-slate-800 dark:bg-[#0F1520] dark:text-slate-400">
                              {msg.steps.join(" → ")}
                              {msg.route?.reason ? ` (${msg.route.reason})` : ""}
                            </div>
                          )}
                        </div>
                      )}
                  </article>
                );
              })}

              {isSending && (
                <div
                  className="flex items-center gap-2 py-5 text-sm text-slate-500 dark:text-slate-400"
                  role="status"
                  aria-live="polite"
                >
                  <LoaderCircle className="h-4 w-4 animate-spin text-blue-500" />
                  <span>Working on your request...</span>
                </div>
              )}
            </div>
          )}
          <div ref={endRef} />
        </div>
      </div>

      {/* Composer */}
      <div className="z-20 shrink-0 border-t border-slate-200 bg-white/95 px-3 py-3 shadow-[0_-8px_24px_rgba(15,23,42,0.04)] backdrop-blur dark:border-slate-800 dark:bg-[#0F1520]/95 sm:px-8">
        <form
          className="mx-auto max-w-5xl"
          onSubmit={(e) => {
            e.preventDefault();
            submitCurrent();
          }}
        >
          <div className="flex items-end gap-3 rounded-2xl border border-slate-300 bg-slate-50 p-2.5 shadow-sm transition-colors focus-within:border-blue-500 focus-within:ring-4 focus-within:ring-blue-500/10 dark:border-slate-700 dark:bg-[#131A26] dark:focus-within:border-blue-500">
            <textarea
              ref={textareaRef}
              rows={2}
              value={input}
              onChange={(e) => {
                setInput(e.target.value);
                e.currentTarget.style.height = "auto";
                e.currentTarget.style.height = `${Math.min(e.currentTarget.scrollHeight, 192)}px`;
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  submitCurrent();
                }
              }}
              placeholder={placeholderByLang[langPreset]}
              aria-label="Developer assistant message input"
              className="max-h-48 min-h-[48px] flex-1 resize-none bg-transparent px-2 py-1.5 text-[15px] leading-relaxed text-slate-900 placeholder:text-slate-400 focus:outline-none dark:text-slate-100 dark:placeholder:text-slate-500"
            />
            <button
              type="submit"
              disabled={!input.trim() || isSending}
              className="inline-flex h-10 shrink-0 items-center justify-center gap-1.5 rounded-xl bg-blue-600 px-4 text-sm font-medium text-white shadow-sm transition-colors hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-45 focus-visible:outline-2 focus-visible:outline-blue-500 whitespace-nowrap"
            >
              <span>Send</span>
              <ArrowUp className="h-4 w-4" />
            </button>
          </div>
          <div className="mt-2 flex items-center justify-between gap-3 text-[11px] text-slate-500 dark:text-slate-400">
            <span>Enter to send <span aria-hidden="true">·</span> Shift+Enter for a new line</span>
            <span>
              Mode: {ROUTE_OPTIONS.find((o) => o.id === routeOverride)?.label ?? "Auto Route"}
            </span>
          </div>
        </form>
      </div>
    </div>
  );
}
