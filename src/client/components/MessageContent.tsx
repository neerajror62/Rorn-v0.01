import { Check, Copy } from "lucide-react";
import { useState } from "react";

interface Segment {
  type: "text" | "code";
  content: string;
  language?: string;
}

function parseSegments(raw: string): Segment[] {
  const segments: Segment[] = [];
  const regex = /```([a-zA-Z0-9+#_-]*)\r?\n?([\s\S]*?)```/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = regex.exec(raw)) !== null) {
    if (match.index > lastIndex) {
      const textPart = raw.slice(lastIndex, match.index).trim();
      if (textPart) segments.push({ type: "text", content: textPart });
    }
    segments.push({
      type: "code",
      language: match[1] || "code",
      content: match[2].replace(/\n+$/, ""),
    });
    lastIndex = match.index + match[0].length;
  }

  if (lastIndex < raw.length) {
    const tail = raw.slice(lastIndex).trim();
    if (tail) segments.push({ type: "text", content: tail });
  }

  if (segments.length === 0) {
    segments.push({ type: "text", content: raw });
  }
  return segments;
}

function CodeBlock({ code, language }: { code: string; language: string }) {
  const [copyState, setCopyState] = useState<"idle" | "copied" | "error">("idle");

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopyState("copied");
      setTimeout(() => setCopyState("idle"), 1600);
    } catch {
      setCopyState("error");
      setTimeout(() => setCopyState("idle"), 2400);
    }
  };

  return (
    <div className="my-3 overflow-hidden rounded-xl border border-slate-200 bg-slate-950 text-slate-100 shadow-sm dark:border-slate-800 dark:bg-[#080B11]">
      <div className="flex items-center justify-between border-b border-slate-800 px-3 py-1.5 text-xs text-slate-400">
        <span className="font-mono">{language}</span>
        <button
          type="button"
          onClick={handleCopy}
          aria-label={copyState === "error" ? "Could not copy code" : "Copy code"}
          className="inline-flex items-center gap-1.5 rounded px-2 py-1 text-xs font-medium text-slate-300 transition-colors hover:bg-slate-800 hover:text-white focus-visible:outline-2 focus-visible:outline-blue-500 whitespace-nowrap shrink-0"
        >
          {copyState === "copied" ? (
            <Check className="h-3.5 w-3.5 text-emerald-400" />
          ) : (
            <Copy className="h-3.5 w-3.5" />
          )}
          <span>
            {copyState === "copied" ? "Copied" : copyState === "error" ? "Copy failed" : "Copy"}
          </span>
        </button>
      </div>
      <pre className="max-h-[520px] overflow-auto p-4 text-[13px] leading-6 font-mono text-slate-100">
        <code>{code}</code>
      </pre>
    </div>
  );
}

export function MessageContent({ text }: { text: string }) {
  const segments = parseSegments(text);
  return (
    <div className="space-y-2 text-[15px] leading-relaxed">
      {segments.map((seg, idx) =>
        seg.type === "code" ? (
          <CodeBlock key={idx} code={seg.content} language={seg.language ?? "code"} />
        ) : (
          <p key={idx} className="whitespace-pre-wrap break-words">
            {seg.content}
          </p>
        )
      )}
    </div>
  );
}
