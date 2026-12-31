import path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export const ROOT = path.resolve(__dirname, "..");
export const DATA_DIR = path.join(ROOT, "data");
export const AGENT_SKILLS_DIR = path.join(ROOT, "agent_skills");
export const WORKSPACE_DIR = path.join(ROOT, "workspace");
