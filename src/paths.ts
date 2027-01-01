import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export const ROOT = path.resolve(__dirname, "..");
export const DATA_DIR = path.join(ROOT, "data");
export const AGENT_SKILLS_DIR = path.join(ROOT, "agent_skills");
export const WORKSPACE_DIR = path.join(ROOT, "workspace");

const intentsCache = new Map<string, Record<string, string[]>>();

export function loadIntentsDataset(
  intentsPath = path.join(DATA_DIR, "intents.json")
): Record<string, string[]> {
  const resolved = path.resolve(intentsPath);
  const cached = intentsCache.get(resolved);
  if (cached) return cached;
  if (!fs.existsSync(resolved)) return {};
  const parsed = JSON.parse(fs.readFileSync(resolved, "utf-8")) as Record<string, string[]>;
  intentsCache.set(resolved, parsed);
  return parsed;
}

