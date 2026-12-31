import fs from "node:fs";
import path from "node:path";
import { ROOT } from "../paths.js";
import * as learner from "./learner.js";

const ALLOWED_EXT = new Set([".kt", ".kts", ".xml", ".rs", ".cpp", ".h", ".java", ".py", ".js"]);

export async function run(text: string): Promise<string> {
  const idx = text.indexOf(":");
  const rawPath = (idx >= 0 ? text.slice(idx + 1) : "").trim().replace(/^["']|["']$/g, "");
  if (!rawPath) {
    return "Sirf code file: kt, xml, rs, cpp, h, java, py, js";
  }

  const resolved = path.isAbsolute(rawPath) ? path.resolve(rawPath) : path.resolve(ROOT, rawPath);
  const rel = path.relative(ROOT, resolved);
  if (rel.startsWith("..") || path.isAbsolute(rel)) {
    return "Sirf project folder ke andar ki files padhi ja sakti hain.";
  }

  const ext = path.extname(resolved).toLowerCase();
  if (!ALLOWED_EXT.has(ext)) {
    return "Sirf code file: kt, xml, rs, cpp, h, java, py, js";
  }
  if (!fs.existsSync(resolved) || !fs.statSync(resolved).isFile() || fs.statSync(resolved).size > 100_000) {
    return "File nahi mili ya 100 KB se badi hai.";
  }
  return await learner.run(fs.readFileSync(resolved, "utf-8"));
}
