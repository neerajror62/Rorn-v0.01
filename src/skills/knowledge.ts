import fs from "node:fs";
import path from "node:path";
import { AGENT_SKILLS_DIR } from "../paths.js";
import * as learner from "./learner.js";

const DIR = path.join(AGENT_SKILLS_DIR, "android-development", "references");

function listMdFiles(dir: string, recursive: boolean): string[] {
  if (!fs.existsSync(dir)) return [];
  const results: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory() && recursive) {
      results.push(...listMdFiles(full, true));
    } else if (entry.isFile() && entry.name.endsWith(".md")) {
      results.push(full);
    }
  }
  return results.sort();
}

export function run(text: string, steps: string[], more = false): string {
  const rawWords = text.toLowerCase().match(/[a-z+]{2,}/g) ?? [];
  const words = new Set(
    [...rawWords, ...rawWords.map((w) => w.replace(/s+$/, ""))].filter(
      (w) => w.length >= 2 && !["android", "app", "hai", "hota"].includes(w)
    )
  );

  const tokens = text.toLowerCase().split(/\s+/);
  const lang =
    ["kotlin", "rust", "c++", "xml", "python", "java", "javascript"].find((l) =>
      tokens.includes(l)
    ) ?? null;

  const learned = lang
    ? listMdFiles(path.join(learner.DIR, lang), false)
    : listMdFiles(learner.DIR, true);

  if (lang) {
    steps.push(`sirf ${lang} folder khola`);
  }

  const files = [...listMdFiles(DIR, false), ...learned];
  steps.push(`${files.length} files ke keywords dekhe`);

  let best: string | null = null;
  let score = 0;

  for (const filePath of files) {
    const content = fs.readFileSync(filePath, "utf-8");
    const firstLine = content.split(/\r?\n/, 1)[0] ?? "";
    const keys = new Set(firstLine.trim().split(/\s+/).slice(1));
    let overlap = 0;
    for (const w of words) {
      if (keys.has(w)) overlap++;
    }
    const isLearned = filePath.startsWith(learner.DIR + path.sep);
    if (
      overlap >= Math.max(score, 1) &&
      (overlap > score || (words.has("code") && isLearned))
    ) {
      best = filePath;
      score = overlap;
    }
  }

  if (!best) {
    steps.push("koi match nahi");
    return "Is topic par mere paas jaankari nahi hai. agent_skills/android-development/references/ mein nayi .md file jod sakte hain.";
  }

  steps.push(`mila: ${path.basename(best)}`);
  const full = fs.readFileSync(best, "utf-8");
  const nlIdx = full.indexOf("\n");
  const body = nlIdx >= 0 ? full.slice(nlIdx + 1) : full;
  const sepIdx = body.indexOf("\n---\n");
  if (sepIdx === -1) {
    return body.trim();
  }
  const shortPart = body.slice(0, sepIdx).trim();
  const detailPart = body.slice(sepIdx + 5).trim();
  return more && detailPart ? detailPart : shortPart;
}
