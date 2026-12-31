import fs from "node:fs";
import path from "node:path";
import { AGENT_SKILLS_DIR } from "../paths.js";

const FOLDERS: Record<string, string> = {
  "c++": "cpp",
  jni: "jni-rust",
  ndk: "ndk-cpp",
  android: "android-kotlin",
};

const COMMON = new Set(
  "kya kaise kese hai hota karo kro batao mujhe ke ki ka me mein se ko aur the a an is in of to how what do i for".split(" ")
);

export function refs(language: string): string {
  return path.join(AGENT_SKILLS_DIR, FOLDERS[language] ?? language, "references");
}

function collectFiles(dir: string): string[] {
  if (!fs.existsSync(dir)) return [];
  const results: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...collectFiles(full));
    } else if (entry.isFile()) {
      results.push(full);
    }
  }
  return results;
}

export function search(query: string): string | null {
  const words = new Set(
    (query.toLowerCase().match(/[a-z0-9+#]{3,}/g) ?? []).filter((w) => !COMMON.has(w))
  );
  if (words.size === 0) return null;

  const scored: Array<[number, number, string]> = [];
  if (!fs.existsSync(AGENT_SKILLS_DIR)) return null;

  for (const skillEntry of fs.readdirSync(AGENT_SKILLS_DIR, { withFileTypes: true })) {
    if (!skillEntry.isDirectory()) continue;
    const refsDir = path.join(AGENT_SKILLS_DIR, skillEntry.name, "references");
    for (const filePath of collectFiles(refsDir)) {
      const content = fs.readFileSync(filePath, "utf-8");
      for (const line of content.split(/\r?\n/)) {
        const lineWords = new Set(line.toLowerCase().match(/[a-z0-9+#]{3,}/g) ?? []);
        let score = 0;
        for (const w of words) {
          if (lineWords.has(w)) score++;
        }
        if (score >= Math.min(2, words.size)) {
          scored.push([
            score,
            -line.length,
            `[${skillEntry.name}] ${line.slice(0, 200).replaceAll("\u23ce", ";")}`,
          ]);
        }
      }
    }
  }

  scored.sort((a, b) => (b[0] !== a[0] ? b[0] - a[0] : b[1] - a[1]));
  const best = scored.slice(0, 3);
  if (best.length === 0) return null;
  return "Seedha jawab nahi hai. Ye milti-julti cheezein mili:\n\n" + best.map((b) => b[2]).join("\n\n");
}
