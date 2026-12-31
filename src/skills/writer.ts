import fs from "node:fs";
import path from "node:path";
import { ROOT } from "../paths.js";

const WEIGHTS = path.join(ROOT, "weights.pt");

export function run(_text: string): string {
  if (!fs.existsSync(WEIGHTS)) {
    return "Pehle train karein: python train.py data/corpus.txt";
  }
  return "PyTorch character-level model (weights.pt) Node.js runtime mein direct load nahi hota.";
}
