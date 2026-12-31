import fs from "node:fs";
import path from "node:path";
import * as library from "./library.js";

const ALIASES: Record<string, string> = {
  cpp: "c++",
  kt: "kotlin",
  rs: "rust",
  js: "javascript",
  jscript: "javascript",
  "java script": "javascript",
  ts: "typescript",
};

const NAMES = [
  "jsonl",
  "json",
  "javascript",
  "java script",
  "jscript",
  "java",
  "typescript",
  "tsx",
  "ts",
  "kotlin",
  "kt",
  "coroutines",
  "android",
  "xml",
  "rust",
  "rs",
  "c++",
  "cpp",
  "python",
  "js",
];

function escapeRegex(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export const REQUEST = new RegExp(
  `(?<![\\w+])(${NAMES.map(escapeRegex).join("|")})(?![\\w+])( code| ka| ke)* (example|basics)`
);

export function run(text: string): string {
  const found = text.toLowerCase().match(REQUEST);
  if (!found) return "Example nahi mila.";
  const name = ALIASES[found[1]] ?? found[1];
  const basicsPath = path.join(library.refs(name), "basics.md");
  if (!fs.existsSync(basicsPath)) {
    return `${name} example abhi available nahi hai.`;
  }
  return `${name} example:\n\n${fs.readFileSync(basicsPath, "utf-8").trim()}`;
}
