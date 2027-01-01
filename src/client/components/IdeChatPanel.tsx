import {
  ArrowUp,
  Bot,
  ChevronDown,
  ChevronRight,
  Cpu,
  FolderOpen,
  LoaderCircle,
  MessageSquare,
  RotateCcw,
  Sparkles,
  Trash2,
  UserRound,
  X,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { ChatMessage } from "../types";
import { MessageContent } from "./MessageContent";

interface IdeChatPanelProps {
  messages: ChatMessage[];
  isSending: boolean;
  activeProjectSlug: string | null;
  isTrainingProject: boolean;
  onSend: (text: string) => void;
  onRetry: (text: string) => void;
  onClear: () => void;
  onClose: () => void;
  onSelectProject: (slug: string) => void;
  onTrainProject: () => void;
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

export function IdeChatPanel({
  messages,
  isSending,
  activeProjectSlug,
  isTrainingProject,
  onSend,
  onRetry,
  onClear,
  onClose,
  onSelectProject,
  onTrainProject,
}: IdeChatPanelProps) {
  const [input, setInput] = useState("");
  const [openThinking, setOpenThinking] = useState<Record<string, boolean>>({});
  const [openTraces, setOpenTraces] = useState<Record<string, boolean>>({});
  const endRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, isSending]);

  const submitCurrent = () => {
    const trimmed = input.trim();
    if (!trimmed || isSending) return;
    setInput("");
    onSend(trimmed);
  };

  const toggleThinking = (id: string) => {
    setOpenThinking((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const toggleTrace = (id: string) => {
    setOpenTraces((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const quickPrompts = [
    activeProjectSlug
      ? {
          title: `Analyze & Train on ${activeProjectSlug}`,
          query: `${activeProjectSlug} ko analyze karke llm train kro`,
        }
      : {
          title: "GitHub Cutlass Workspace",
          query: "1mrnewton/cutlass repo analyze karke workspace banao",
        },
    {
      title: "Multi-LLM: Kotlin + Rust + XML",
      query: "kotlin, rust aur xml use karke shop app banao",
    },
  ];

  return (
    <aside
      aria-label="Workspace synced chat panel"
      className="flex h-full min-h-0 min-w-0 flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-[#131A26]"
    >
      {/* Chat Header */}
      <div className="flex items-center justify-between gap-2 border-b border-slate-200 bg-slate-50/70 px-3 py-3 dark:border-slate-800 dark:bg-[#0F1520]">
        <div className="flex min-w-0 items-center gap-2">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-blue-100 text-blue-700 dark:bg-blue-950/70 dark:text-blue-300">
            <MessageSquare className="h-4 w-4" />
          </span>
          <div className="min-w-0">
            <div className="text-sm font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap">
              AI Assistant
            </div>
            {activeProjectSlug && (
              <div className="truncate font-mono text-[11px] text-slate-500 dark:text-slate-400">
                {activeProjectSlug}
              </div>
            )}
          </div>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {activeProjectSlug && (
            <button
              type="button"
              disabled={isTrainingProject}
              onClick={onTrainProject}
              title={`Train local capability classifiers using ${activeProjectSlug}; this does not fine-tune a generative model`}
              className="inline-flex h-7 items-center gap-1 rounded-md border border-slate-200 bg-white px-2 text-[11px] font-medium text-slate-700 transition-colors hover:bg-slate-100 disabled:opacity-50 dark:border-slate-700 dark:bg-[#131A26] dark:text-slate-200 dark:hover:bg-slate-800 whitespace-nowrap"
            >
              <Cpu className="h-3 w-3 text-blue-600 dark:text-blue-400" />
              <span>{isTrainingProject ? "Training..." : "Train"}</span>
            </button>
          )}
          {messages.length > 0 && (
            <button
              type="button"
              onClick={onClear}
              title="Clear conversation"
              aria-label="Clear workspace chat"
              className="rounded-md p-1.5 text-slate-400 transition-colors hover:bg-slate-200 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            title="Hide chat panel"
            aria-label="Hide workspace chat panel"
            className="rounded-md p-1.5 text-slate-400 transition-colors hover:bg-slate-200 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Scrollable Synced Conversation Stream */}
      <div className="min-h-0 flex-1 overflow-y-auto px-3 py-3">
        {messages.length === 0 ? (
          <div className="flex h-full flex-col justify-center gap-4 py-6">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-50 text-blue-600 dark:bg-blue-950/50 dark:text-blue-300">
              <Sparkles className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Build with your workspace
              </h2>
              <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                Ask about the active project, review code, or start a new implementation.
                Your conversation stays synced with Assistant.
              </p>
            </div>
            <div className="space-y-2">
              {quickPrompts.map((item) => (
                <button
                  key={item.query}
                  type="button"
                  onClick={() => onSend(item.query)}
                  className="flex w-full flex-col items-start rounded-xl border border-slate-200 bg-slate-50/70 p-3 text-left transition-colors hover:border-blue-500/60 hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-blue-500 dark:border-slate-800 dark:bg-[#0D121B] dark:hover:border-blue-500/60 dark:hover:bg-[#172030]"
                >
                  <span className="text-xs font-medium text-blue-600 dark:text-blue-400">
                    {item.title}
                  </span>
                  <span className="mt-1 line-clamp-2 font-mono text-[11px] text-slate-500 dark:text-slate-400">
                    {item.query}
                  </span>
                </button>
              ))}
            </div>
          </div>
        ) : (
          <div className="divide-y divide-slate-200 dark:divide-slate-800/80">
            {messages.map((msg, idx) => {
              const isUser = msg.role === "user";
              const thinkingOpen = Boolean(openThinking[msg.id]);
              const traceOpen = Boolean(openTraces[msg.id]);
              const prevUserText =
                !isUser && idx > 0 && messages[idx - 1].role === "user"
                  ? messages[idx - 1].text
                  : "";

              return (
                <article key={msg.id} className="py-4 first:pt-1">
                  <div className="mb-2 flex flex-wrap items-center gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                    <span
                      className={`inline-flex h-6 w-6 items-center justify-center rounded-md ${
                        isUser
                          ? "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300"
                          : "bg-blue-100 text-blue-700 dark:bg-blue-950/70 dark:text-blue-300"
                      }`}
                      aria-hidden="true"
                    >
                      {isUser ? (
                        <UserRound className="h-3.5 w-3.5" />
                      ) : (
                        <Bot className="h-3.5 w-3.5" />
                      )}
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
                      </>
                    )}
                    <span aria-hidden="true">·</span>
                    <time className="font-mono tabular-nums">{msg.timestamp}</time>
                  </div>

                  <div
                    className={
                      isUser
                        ? "rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs text-slate-900 dark:border-slate-800 dark:bg-[#0D121B] dark:text-slate-100"
                        : msg.error
                        ? "rounded-lg border border-red-300 bg-red-50 px-3 py-2 text-xs text-red-900 dark:border-red-900/60 dark:bg-red-950/30 dark:text-red-200"
                        : "text-xs leading-relaxed text-slate-800 dark:text-slate-200"
                    }
                  >
                    <MessageContent text={msg.text} />

                    {msg.error && prevUserText && (
                      <button
                        type="button"
                        onClick={() => onRetry(prevUserText)}
                        className="mt-2 inline-flex items-center gap-1 rounded border border-red-300 px-2 py-0.5 text-[11px] font-medium text-red-800 hover:bg-red-100 dark:border-red-800 dark:text-red-200"
                      >
                        <RotateCcw className="h-3 w-3" />
                        <span>Retry</span>
                      </button>
                    )}
                  </div>

                  {!isUser &&
                    (msg.createdProject ||
                      (msg.thinking && msg.thinking.length > 0) ||
                      (msg.steps && msg.steps.length > 0)) && (
                      <div className="mt-2 space-y-1.5">
                        <div className="flex flex-wrap items-center gap-3">
                          {msg.createdProject && (
                            <button
                              type="button"
                              onClick={() => onSelectProject(msg.createdProject!.slug)}
                              className="inline-flex items-center gap-1 rounded border border-blue-500/40 bg-blue-50 px-2 py-0.5 text-[11px] font-medium text-blue-700 hover:bg-blue-100 dark:border-blue-500/40 dark:bg-blue-950/40 dark:text-blue-300 whitespace-nowrap"
                            >
                              <FolderOpen className="h-3 w-3" />
                              <span className="tabular-nums">
                                Open {msg.createdProject.files.length} files
                              </span>
                            </button>
                          )}

                          {msg.thinking && msg.thinking.length > 0 && (
                            <button
                              type="button"
                              onClick={() => toggleThinking(msg.id)}
                              className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100"
                            >
                              {thinkingOpen ? (
                                <ChevronDown className="h-3 w-3" />
                              ) : (
                                <ChevronRight className="h-3 w-3" />
                              )}
                              <span className="tabular-nums">Thinking ({msg.thinking.length})</span>
                            </button>
                          )}

                          {msg.steps && msg.steps.length > 0 && (
                            <button
                              type="button"
                              onClick={() => toggleTrace(msg.id)}
                              className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100"
                            >
                              {traceOpen ? (
                                <ChevronDown className="h-3 w-3" />
                              ) : (
                                <ChevronRight className="h-3 w-3" />
                              )}
                              <span className="tabular-nums">Trace ({msg.steps.length})</span>
                            </button>
                          )}
                        </div>

                        {thinkingOpen && msg.thinking && (
                          <div className="space-y-1 rounded-md border border-slate-200 bg-slate-50 p-2 font-mono text-[10px] leading-relaxed text-slate-700 dark:border-slate-800 dark:bg-[#0D121B] dark:text-slate-300">
                            {msg.thinking.map((step, i) => (
                              <div key={i}>{step}</div>
                            ))}
                            {msg.subLlmTrace && msg.subLlmTrace.length > 0 && (
                              <div className="border-t border-slate-200 pt-1.5 dark:border-slate-800">
                                {msg.subLlmTrace.map((tr) => (
                                  <div key={tr.step} className="mt-1">
                                    <span className="font-semibold text-blue-600 dark:text-blue-400">
                                      [{tr.step}] {tr.from} → {tr.to}
                                    </span>{" "}
                                    <span>· {tr.outputSummary}</span>
                                  </div>
                                ))}
                              </div>
                            )}
                          </div>
                        )}

                        {traceOpen && msg.steps && (
                          <div className="rounded-md border border-slate-200 bg-slate-50 p-2 font-mono text-[10px] text-slate-600 dark:border-slate-800 dark:bg-[#0D121B] dark:text-slate-400">
                            {msg.steps.join(" → ")}
                          </div>
                        )}
                      </div>
                    )}
                </article>
              );
            })}

            {isSending && (
              <div
                className="flex items-center gap-2 py-3 text-xs text-slate-500 dark:text-slate-400"
                role="status"
                aria-live="polite"
              >
                <LoaderCircle className="h-3.5 w-3.5 animate-spin text-blue-500" />
                <span>Working on your request...</span>
              </div>
            )}
          </div>
        )}
        <div ref={endRef} />
      </div>

      {/* Bottom Composer */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          submitCurrent();
        }}
        className="border-t border-slate-200 bg-slate-50/80 p-3 dark:border-slate-800 dark:bg-[#0F1520]"
      >
        <div className="flex items-end gap-2 rounded-xl border border-slate-300 bg-white p-2 shadow-sm transition-colors focus-within:border-blue-500 focus-within:ring-4 focus-within:ring-blue-500/10 dark:border-slate-700 dark:bg-[#131A26] dark:focus-within:border-blue-500">
          <textarea
            rows={2}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                submitCurrent();
              }
            }}
            placeholder="Code poochein, project banayein, ya LLM train karein..."
            aria-label="Workspace chat message input"
            className="max-h-28 min-h-[40px] flex-1 resize-none bg-transparent text-[13px] leading-relaxed text-slate-900 placeholder:text-slate-400 focus:outline-none dark:text-slate-100 dark:placeholder:text-slate-500"
          />
          <button
            type="submit"
            disabled={!input.trim() || isSending}
            aria-label="Send workspace chat message"
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-blue-600 text-white shadow-sm transition-colors hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-45"
          >
            <ArrowUp className="h-4 w-4" />
          </button>
        </div>
        <div className="mt-2 flex items-center justify-between text-[10px] text-slate-500 dark:text-slate-400">
          <span>Synced with Assistant</span>
          <span>Enter = Send</span>
        </div>
      </form>
    </aside>
  );
}
