import fs from "node:fs";
import path from "node:path";
import { DATA_DIR } from "../paths.js";

const FILE = path.join(DATA_DIR, "memory.txt");
const inMemoryLines: string[] = [];

function readLines(): string[] {
  try {
    if (fs.existsSync(FILE)) {
      return fs.readFileSync(FILE, "utf-8").trim().split(/\r?\n/).filter(Boolean);
    }
  } catch {
    // fallback to in-memory
  }
  return [...inMemoryLines];
}

export function run(text: string): string {
  const t = text.toLowerCase();
  if (t.startsWith("yaad rakho:") || t.startsWith("remember:")) {
    const idx = text.indexOf(":");
    const line = (idx >= 0 ? text.slice(idx + 1) : "").trim().slice(0, 300).replaceAll("\n", " ");
    if (!line) return "Kya yaad rakhna hai?";
    inMemoryLines.push(line);
    try {
      fs.mkdirSync(DATA_DIR, { recursive: true });
      fs.appendFileSync(FILE, line + "\n", "utf-8");
    } catch {
      // ignore disk failure
    }
    return "Yaad rakh liya.";
  }
  if (t === "sab bhool jao") {
    inMemoryLines.length = 0;
    try {
      fs.rmSync(FILE, { force: true });
    } catch {
      // ignore
    }
    return "Sab hata diya.";
  }
  const lines = readLines();
  return lines.length > 0 ? lines.join("\n") : "Abhi kuch yaad nahi hai.";
}
