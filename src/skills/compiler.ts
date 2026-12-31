import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { ROOT } from "../paths.js";

export function run(_text: string): string {
  const work = path.join(ROOT, "workspace");
  if (!fs.existsSync(path.join(work, "Cargo.toml"))) {
    return "workspace/ folder mein apna Rust project (Cargo.toml) rakhein.";
  }
  try {
    execFileSync("cargo", ["check", "--message-format=short"], {
      cwd: work,
      timeout: 300000,
      stdio: ["ignore", "pipe", "pipe"],
    });
    return "Compile pass.";
  } catch (e: unknown) {
    const err = e as { stderr?: Buffer | string; message?: string };
    const stderr = String(err.stderr ?? err.message ?? e);
    const errors = stderr.split(/\r?\n/).filter((l) => l.includes(": error"));
    return errors.slice(0, 20).join("\n") || stderr.slice(-1500);
  }
}
