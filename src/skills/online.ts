import fs from "node:fs";
import path from "node:path";
import { DATA_DIR } from "../paths.js";

const LEARNED_DIR = path.join(DATA_DIR, "learned");

const FILLER = new Set([
  "online",
  "search",
  "karo",
  "kya",
  "hai",
  "h",
  "kaise",
  "kese",
  "batao",
  "what",
  "is",
  "how",
  "the",
  "a",
  "ke",
  "ki",
  "ka",
  "me",
  "mein",
]);

const SECRET = /(password|secret|api[_-]?key|token)\s*[=:]|ghp_\w{20,}|AIza[\w-]{30,}/i;

function unescapeHtml(str: string): string {
  return str
    .replaceAll("&amp;", "&")
    .replaceAll("&lt;", "<")
    .replaceAll("&gt;", ">")
    .replaceAll("&quot;", '"')
    .replaceAll("&#39;", "'")
    .replaceAll("&#x27;", "'");
}

export async function get(
  url: string,
  params?: Record<string, string | number>,
  accept = "application/json"
): Promise<string> {
  let fullUrl = url;
  if (params) {
    const usp = new URLSearchParams();
    for (const [k, v] of Object.entries(params)) {
      usp.set(k, String(v));
    }
    fullUrl += "?" + usp.toString();
  }
  const resp = await fetch(fullUrl, {
    headers: {
      "User-Agent": "MyModel/1.0",
      Accept: accept,
    },
    signal: AbortSignal.timeout(15000),
  });
  if (!resp.ok) {
    throw new Error(`HTTP ${resp.status}`);
  }
  return await resp.text();
}

async function wikipedia(query: string): Promise<Array<[string, string, string]>> {
  const raw = await get("https://en.wikipedia.org/w/api.php", {
    action: "query",
    list: "search",
    srsearch: query,
    srlimit: 2,
    format: "json",
  });
  const data = JSON.parse(raw) as {
    query: { search: Array<{ title: string; snippet: string }> };
  };
  return data.query.search.map((r) => [
    r.title,
    r.snippet.replace(/<.*?>/g, ""),
    "https://en.wikipedia.org/wiki/" + encodeURIComponent(r.title.replaceAll(" ", "_")),
  ]);
}

async function stackoverflow(query: string): Promise<Array<[string, string, string]>> {
  const raw = await get("https://api.stackexchange.com/2.3/search/advanced", {
    q: query,
    site: "stackoverflow",
    order: "desc",
    sort: "relevance",
    pagesize: 2,
  });
  const data = JSON.parse(raw) as {
    items: Array<{ title: string; score: number; answer_count: number; link: string }>;
  };
  return data.items.map((r) => [
    r.title,
    `score ${r.score}, answers ${r.answer_count}`,
    r.link,
  ]);
}

async function github(query: string): Promise<Array<[string, string, string]>> {
  const raw = await get("https://api.github.com/search/repositories", {
    q: query,
    per_page: 2,
  });
  const data = JSON.parse(raw) as {
    items: Array<{ full_name: string; description: string | null; html_url: string }>;
  };
  return data.items.map((r) => [r.full_name, r.description ?? "", r.html_url]);
}

function save(name: string, words: string[], body: string): void {
  const lang =
    ["kotlin", "rust", "c++", "xml", "python", "java", "javascript"].find((l) =>
      words.includes(l)
    ) ?? "general";
  const folder = path.join(LEARNED_DIR, lang);
  fs.mkdirSync(folder, { recursive: true });
  const slug =
    name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 50) || "note";
  try {
    fs.writeFileSync(
      path.join(folder, `web-${slug}.md`),
      `keywords: ${words.join(" ")} web online\nOnline se mila, verify nahi hua.\n${body}\n`,
      "utf-8"
    );
  } catch {
    // ignore disk errors
  }
}

export async function library(repo: string): Promise<string> {
  if (!/^[\w.-]+\/[\w.-]+$/.test(repo) || repo.includes("..")) {
    return "Aise likhein: library seekho: coil-kt/coil";
  }
  let readme: string;
  try {
    readme = unescapeHtml(
      await get(
        `https://api.github.com/repos/${repo}/readme`,
        undefined,
        "application/vnd.github.raw+json"
      )
    );
  } catch {
    return "README nahi mil paya. Repo naam aur internet check karein.";
  }

  const depMatches = readme.match(/^\s*(?:implementation|api|ksp|kapt)\b.*["'].+$/gm) ?? [];
  const deps = Array.from(new Set(depMatches.map((d) => d.trim()))).slice(0, 6);
  const lines = readme
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 60 && /[A-Za-z]/.test(l[0] ?? ""));
  const body =
    `${repo} (README se)\n` +
    `${(lines[0] ?? "").slice(0, 400)}\n` +
    (deps.length ? deps.join("\n") : "Dependency line README mein nahi mili.") +
    `\nhttps://github.com/${repo}`;

  const name = repo.split("/")[1].toLowerCase();
  save(repo, [name, repo.toLowerCase(), "library"], body);
  return `Seekh liya.\n\n${body}\n\nPoochein: ${name} kya hai`;
}

export async function run(text: string): Promise<string> {
  if (SECRET.test(text)) {
    return "Is message mein key ya password lag raha hai, isliye online nahi bheja.";
  }
  const low = text.toLowerCase();
  if (low.startsWith("library seekho:") || low.startsWith("learn library:")) {
    const idx = text.indexOf(":");
    const repo = text
      .slice(idx + 1)
      .trim()
      .replace(/^https:\/\/github\.com\//, "")
      .replace(/^\/+|\/+$/g, "");
    return await library(repo);
  }

  const idx = text.indexOf(":");
  const query = low.startsWith("online:") && idx >= 0 ? text.slice(idx + 1) : text;
  const words = (query.toLowerCase().match(/[a-z0-9+#.]+/g) ?? [])
    .filter((w) => !FILLER.has(w))
    .slice(0, 8);
  if (words.length === 0) {
    return "Kya search karna hai? online: kotlin coroutines";
  }

  const found: string[] = [];
  const failed: string[] = [];
  const q = words.join(" ");

  const sources: Array<[string, (q: string) => Promise<Array<[string, string, string]>>]> = [
    ["Wikipedia", wikipedia],
    ["Stack Overflow", stackoverflow],
    ["GitHub", github],
  ];

  for (const [name, fn] of sources) {
    try {
      const items = await fn(q);
      for (const [t, s, u] of items) {
        found.push(`[${name}] ${unescapeHtml(t)}\n${unescapeHtml(s).slice(0, 200)}\n${u}`);
      }
    } catch {
      failed.push(name);
    }
  }

  const note = failed.length ? `\n\n(Jawab nahi mila: ${failed.join(", ")})` : "";
  if (found.length === 0) {
    return "Online kuch nahi mila." + note;
  }
  const body = found.join("\n\n");
  save(words.join("-"), words, body);
  return body + note;
}
