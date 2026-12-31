import fs from "node:fs";
import path from "node:path";
import { DATA_DIR } from "../paths.js";

const FILE = path.join(DATA_DIR, "todo.json");
let memoryItems: string[] = [];

function loadItems(): string[] {
  try {
    if (fs.existsSync(FILE)) {
      const parsed = JSON.parse(fs.readFileSync(FILE, "utf-8"));
      if (Array.isArray(parsed)) {
        memoryItems = parsed.map(String);
        return [...memoryItems];
      }
    }
  } catch {
    // fallback
  }
  return [...memoryItems];
}

function saveItems(items: string[]): void {
  memoryItems = [...items];
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    fs.writeFileSync(FILE, JSON.stringify(items), "utf-8");
  } catch {
    // ignore
  }
}

export function run(text: string): string {
  const items = loadItems();
  const low = text.toLowerCase();
  if (low.startsWith("todo add:")) {
    const idx = text.indexOf(":");
    const task = (idx >= 0 ? text.slice(idx + 1) : "").trim().slice(0, 200);
    if (!task) return "Kaam likhiye: todo add: build test";
    items.push(task);
  } else if (low.startsWith("todo done")) {
    const n = low.slice("todo done".length).trim();
    if (!/^\d+$/.test(n)) {
      return "Sahi number likhein: todo done 1";
    }
    const idx = parseInt(n, 10);
    if (idx < 1 || idx > items.length) {
      return "Sahi number likhein: todo done 1";
    }
    items.splice(idx - 1, 1);
  }
  saveItems(items);
  return items.length > 0
    ? items.map((t, i) => `${i + 1}. ${t}`).join("\n")
    : "To-do list khaali hai.";
}
