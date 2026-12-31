import * as online from "./online.js";
import * as verify from "./verify.js";

function candidates(language: string, code: string, error: string): Array<[string, string]> {
  const out: Array<[string, string]> = [];
  if (language === "json" || language === "jsonl") {
    out.push([code.replace(/,(\s*[}\]])/g, "$1"), "extra comma hataya"]);
  }
  const lines = code.split("\n");
  const at = error.match(/(?:a\.(?:rs|cpp|ts|tsx)|\w+\.java|A\.kt)[:(](\d+)/);
  if (at && /expected[^\n]{0,12};|';' expected/.test(error)) {
    const reported = parseInt(at[1], 10) - 1;
    for (const i of [reported, reported - 1]) {
      if (i >= 0 && i < lines.length && lines[i].trim() && !/[;{}]$/.test(lines[i].trimEnd())) {
        const nextLines = [...lines.slice(0, i), lines[i].trimEnd() + ";", ...lines.slice(i + 1)];
        out.push([nextLines.join("\n"), `line ${i + 1} par ; lagaya`]);
      }
    }
  }
  const missing: string[] = [];
  for (const [open, close] of ["()", "[]", "{}"] as const) {
    const openCount = code.split(open).length - 1;
    const closeCount = code.split(close).length - 1;
    for (let i = 0; i < openCount - closeCount; i++) {
      missing.push(close);
    }
  }
  if (missing.length > 0 && language !== "xml" && language !== "python") {
    out.push([code + "\n" + missing.reverse().join(""), "band bracket lagaye"]);
  }
  return out;
}

export function repair(
  language: string,
  codeInput: string,
  errorInput: string
): [string, string] | null {
  let code = codeInput;
  let error = errorInput;
  const done: string[] = [];

  for (let round = 0; round < 3; round++) {
    let progressed = false;
    for (const [fixed, note] of candidates(language, code, error)) {
      if (fixed === code) continue;
      const [status, message] = verify.check(language, fixed);
      if (status === "ok") {
        return [fixed, [...done, note].join(", ")];
      }
      if (status === "error" && message !== error) {
        code = fixed;
        error = message;
        done.push(note);
        progressed = true;
        break;
      }
    }
    if (!progressed) return null;
  }
  return null;
}

export async function references(language: string, error: string): Promise<string> {
  const lines = error.split(/\r?\n/);
  const wanted = lines.find((l) => /error|expected/i.test(l)) ?? lines[0] ?? "";
  const cleaned = wanted
    .replace(/\S*[/\\]\S*|\b\w+\.\w+[:(]\d+\S*|['"`].*?['"`]/g, "")
    .slice(0, 120);
  const query = `${language} ${cleaned}`;
  const found: string[] = [];

  const endpoints: Array<[string, string, Record<string, string | number>]> = [
    ["GitHub", "https://api.github.com/search/issues", { q: `${query} is:issue is:closed`, per_page: 3 }],
    [
      "Stack Overflow",
      "https://api.stackexchange.com/2.3/search/advanced",
      { q: query, site: "stackoverflow", pagesize: 3, sort: "relevance" },
    ],
  ];

  for (const [name, url, params] of endpoints) {
    try {
      const raw = await online.get(url, params);
      const data = JSON.parse(raw) as {
        items: Array<{ title: string; html_url?: string; link?: string }>;
      };
      for (const item of data.items) {
        found.push(`[${name}] ${item.title}\n${item.html_url ?? item.link ?? ""}`);
      }
    } catch {
      // ignore network error
    }
  }

  return found.length > 0 ? found.join("\n") : "Online koi reference nahi mila.";
}
