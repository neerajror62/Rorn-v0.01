import fs from "node:fs";
import path from "node:path";
import * as library from "./library.js";

export function load(language = "kotlin"): Record<string, string> {
  const skillsPath = path.join(library.refs(language), "skills.txt");
  if (!fs.existsSync(skillsPath)) return {};
  const result: Record<string, string> = {};
  for (const line of fs.readFileSync(skillsPath, "utf-8").split(/\r?\n/)) {
    const idx = line.indexOf(" :: ");
    if (idx === -1) continue;
    const rawName = line.slice(0, idx);
    const rawCode = line.slice(idx + 4);
    const name = rawName.startsWith("T ") ? rawName.slice(2) : rawName;
    result[name] = rawCode.replaceAll(" \u23ce ", "\n");
  }
  return result;
}

export function run(text: string): string {
  const word = text.toLowerCase().trim().split(/\s+/)[0] ?? "";
  const map: Record<string, string> = { rs: "rust", kt: "kotlin" };
  const language = map[word] ?? word;
  const title =
    language === "android"
      ? "Android Kotlin"
      : ["jni", "ndk", "xml", "sql"].includes(language)
      ? language.toUpperCase()
      : language.charAt(0).toUpperCase() + language.slice(1);

  const skills = load(language);
  const parts = text.toLowerCase().split(/skill/i);
  const rawQuery = parts.length > 1 ? parts.slice(1).join("skill") : "";
  const query = rawQuery.replace(/^s+/i, "").replace(/^[\s:]+|[\s:]+$/g, "");
  const names = Object.keys(skills);
  if (names.length === 0) {
    return `Ye skill nahi mili. '${language} skills' check karein.`;
  }

  if (/^\d+$/.test(query) || !query) {
    const pages = Math.max(1, Math.ceil(names.length / 40));
    const page = Math.min(Math.max(parseInt(query || "1", 10), 1), pages);
    const slice = names.slice((page - 1) * 40, page * 40);
    const listed = slice.map((n, idx) => `${(page - 1) * 40 + idx + 1}. ${n}`).join("\n");
    return (
      `${title} skills: ${names.length} (page ${page}/${pages})\n` +
      `${listed}\n` +
      `Agla page: ${language} skills ${(page % pages) + 1}\n` +
      `Example: ${language} skill <naam>`
    );
  }

  const exact = names.filter((n) => n.toLowerCase() === query);
  const queryWords = query.split(/\s+/).filter(Boolean);
  const hits = exact.length
    ? exact
    : names.filter((n) => queryWords.every((w) => n.toLowerCase().includes(w)));

  if (hits.length === 0) {
    return `Ye skill nahi mili. '${language} skills' se list dekhein.`;
  }
  if (hits.length > 1) {
    return "Inme se chunein: " + hits.slice(0, 15).join(", ");
  }

  const note =
    language === "jni" && !hits[0].startsWith("setup")
      ? "\n(JNI Rust: upar use jni::JNIEnv, jni::objects::*, jni::sys::* aur #[no_mangle] lagayein.)"
      : "";
  return `${title}: ${hits[0]}${note}\n\n\`\`\`\n${skills[hits[0]]}\n\`\`\``;
}
