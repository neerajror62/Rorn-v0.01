import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const COMMANDS: Record<string, [string, string[]]> = {
  rust: ["a.rs", ["rustc", "--edition", "2021", "--crate-type", "lib", "--emit=metadata", "a.rs"]],
  "c++": ["a.cpp", ["g++", "-std=c++17", "-fsyntax-only", "a.cpp"]],
  kotlin: ["A.kt", ["kotlinc", "A.kt", "-d", "out"]],
  java: ["Main.java", ["javac", "-proc:none", "-d", "out", "Main.java"]],
  javascript: ["a.js", ["node", "--check", "a.js"]],
  typescript: ["a.ts", ["tsc", "--noEmit", "--skipLibCheck", "a.ts"]],
  tsx: ["a.tsx", ["tsc", "--noEmit", "--skipLibCheck", "--jsx", "preserve", "a.tsx"]],
};

const OUTSIDE: Record<string, RegExp> = {
  kotlin: /^\s*import (?!kotlin|java\.)|@Composable|@Entity|@Dao|\bContext\b/m,
  rust: /^\s*use (?!std|core|crate)\w+|extern crate|^\s*mod \w+;/m,
  "c++": /#include\s*"|#include\s*<(jni|android)/,
  java: /^\s*import (?!java\.)/m,
  javascript: /^\s*import /m,
  typescript: /^\s*import |\/\/\/\s*<reference/m,
  tsx: /^\s*import |\/\/\/\s*<reference/m,
};

const UNSAFE = /include(_str|_bytes)?!|#include\s*["<]\s*([/\\]|\w:|\.\.)|#\[path/;

function findTool(cmd: string): string | null {
  if (cmd === "node") return process.execPath;
  if (cmd === "tsc") {
    const localTsc = path.resolve("node_modules", ".bin", "tsc");
    if (fs.existsSync(localTsc)) return localTsc;
  }
  try {
    const found = execFileSync("which", [cmd], { encoding: "utf-8", stdio: ["ignore", "pipe", "ignore"] }).trim();
    return found || null;
  } catch {
    return null;
  }
}

function checkXmlSimple(code: string): [boolean, string] {
  const cleaned = code.replace(/<\?[\s\S]*?\?>/g, "").replace(/<!--[\s\S]*?-->/g, "").trim();
  if (!cleaned.startsWith("<")) return [false, "XML root tag nahi mila."];
  const stack: string[] = [];
  const tagRe = /<\/?([A-Za-z_][\w:.-]*)(?:\s[^>]*)?(\/?)>/g;
  let match: RegExpExecArray | null;
  while ((match = tagRe.exec(cleaned)) !== null) {
    const full = match[0];
    const tag = match[1];
    const selfClosing = match[2] === "/";
    if (full.startsWith("</")) {
      const top = stack.pop();
      if (top !== tag) {
        return [false, `XML tag mismatch: expected </${top ?? "?"}>, found </${tag}>`];
      }
    } else if (!selfClosing) {
      stack.push(tag);
    }
  }
  if (stack.length > 0) {
    return [false, `XML tag band nahi hua: <${stack[stack.length - 1]}>`];
  }
  return [true, "Syntax sahi hai."];
}

export function check(language: string, code: string): ["ok" | "error" | "unchecked", string] {
  if (language === "json" || language === "jsonl") {
    const lines = language === "json" ? [code] : code.split(/\r?\n/);
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      if (!line.trim()) continue;
      try {
        JSON.parse(line);
      } catch (e) {
        const msg = e instanceof Error ? e.message : String(e);
        return ["error", `line ${i + 1}: ${msg}`];
      }
    }
    return ["ok", "JSON sahi hai."];
  }

  if (language === "xml") {
    if (code.includes("<!DOCTYPE") || code.includes("<!ENTITY")) {
      return ["unchecked", "DOCTYPE wali XML check nahi ki."];
    }
    const [ok, msg] = checkXmlSimple(code);
    return [ok ? "ok" : "error", msg];
  }

  if (language === "python") {
    const py = findTool("python3") ?? findTool("python");
    if (!py) return ["unchecked", "python is PC par nahi mila."];
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mymodel-py-"));
    try {
      const file = path.join(dir, "snippet.py");
      fs.writeFileSync(file, code, "utf-8");
      execFileSync(py, ["-m", "py_compile", file], { cwd: dir, timeout: 15000, stdio: ["ignore", "pipe", "pipe"] });
      return ["ok", "Syntax sahi hai."];
    } catch (e: unknown) {
      const err = e as { stderr?: Buffer | string; message?: string };
      return ["error", String(err.stderr ?? err.message ?? e).slice(0, 300)];
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }

  if (!(language in COMMANDS)) {
    return ["unchecked", "Is bhasha ka checker nahi hai."];
  }

  const outsideRe = OUTSIDE[language];
  if (UNSAFE.test(code) || (outsideRe && outsideRe.test(code))) {
    return ["unchecked", "Bahar ki files ya library chahiye, isliye check nahi hua."];
  }

  const [defaultName, baseCmd] = COMMANDS[language];
  const tool = findTool(baseCmd[0]);
  if (!tool) {
    return ["unchecked", `${baseCmd[0]} is PC par nahi mila.`];
  }

  let fileName = defaultName;
  let cmdArgs = [...baseCmd.slice(1)];
  if (language === "java") {
    const pub = code.match(/public\s+(?:final\s+)?class\s+(\w+)/);
    if (pub) {
      fileName = `${pub[1]}.java`;
      cmdArgs = [...cmdArgs.slice(0, -1), fileName];
    }
  }

  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mymodel-chk-"));
  try {
    fs.writeFileSync(path.join(dir, fileName), code, "utf-8");
    execFileSync(tool, cmdArgs, { cwd: dir, timeout: 30000, stdio: ["ignore", "pipe", "pipe"] });
    return ["ok", "Compile pass."];
  } catch (e: unknown) {
    const err = e as { stdout?: Buffer | string; stderr?: Buffer | string; message?: string };
    const stdout = String(err.stdout ?? "");
    const stderr = String(err.stderr ?? "");
    if (language === "tsx" && stdout && !/error TS1\d{3}/.test(stdout)) {
      return ["unchecked", "Syntax theek lagta hai; React types ke bina poora check nahi hua."];
    }
    const combined = (stderr + stdout) || String(err.message ?? "");
    return ["error", combined.slice(0, 600)];
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}
