import fs from "node:fs";
import path from "node:path";
import { DATA_DIR } from "../paths.js";

const KEY_FILE = path.join(DATA_DIR, "serper_key.txt");

export async function run(text: string): Promise<string> {
  const idx = text.indexOf(":");
  const query = (idx >= 0 ? text.slice(idx + 1) : "").trim();
  if (!query) {
    return "Kya search karna hai? google: room database";
  }

  let key = process.env.SERPER_API_KEY ?? "";
  if (!key && fs.existsSync(KEY_FILE)) {
    key = fs.readFileSync(KEY_FILE, "utf-8").trim();
  }
  if (!key) {
    return "Search key nahi hai. serper.dev se key lekar SERPER_API_KEY env var mein set karein.";
  }

  try {
    const resp = await fetch("https://google.serper.dev/search", {
      method: "POST",
      headers: {
        "X-API-KEY": key,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ q: query.slice(0, 300) }),
      signal: AbortSignal.timeout(20000),
    });
    if (!resp.ok) {
      return `Search fail (${resp.status}). Key aur limit check karein.`;
    }
    const data = (await resp.json()) as { organic?: Array<{ title?: string; snippet?: string; link?: string }> };
    const items = (data.organic ?? []).slice(0, 5);
    if (items.length === 0) return "Kuch nahi mila.";
    return items
      .map((i) => `${i.title ?? ""}\n${i.snippet ?? ""}\n${i.link ?? ""}`)
      .join("\n\n");
  } catch {
    return "Internet ya search service se connect nahi ho paya.";
  }
}
