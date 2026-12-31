import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { DATA_DIR } from "../paths.js";
import * as detect from "./detect.js";
import * as fixer from "./fixer.js";
import * as verify from "./verify.js";

export const DIR = path.join(DATA_DIR, "learned");

const TOPICS: Record<string, RegExp> = {
  compose: /@Composable/,
  database: /@Entity|@Dao|RoomDatabase/,
  network: /Retrofit|@GET|@POST|HttpURLConnection/,
  media: /ExoPlayer|MediaPlayer|Transformer/,
  permissions: /RequestPermission|uses-permission/,
  viewmodel: /\bViewModel\b/,
  coroutines: /\bsuspend\s+fun|viewModelScope|Dispatchers\./,
  animation: /@keyframes|animate\w*AsState|ObjectAnimator/,
  testing: /@Test\b/,
  gradle: /implementation\(|plugins\s*\{/,
  ndk: /external fun|JNIEnv|extern "system"/,
};

export function looksLikeCode(text: string): boolean {
  return (
    text.includes("\n") &&
    (detect.language(text) !== "code" || Object.values(TOPICS).some((p) => p.test(text)))
  );
}

export async function run(
  text: string,
  online = false,
  explicitLanguage?: string
): Promise<string> {
  let code = text.trim();
  if (/(password|secret|api[_-]?key|token)\s*[=:]\s*["'][^"']{6,}/i.test(code)) {
    return "Is code mein password ya key lag rahi hai, isliye save nahi kiya. Use hata kar dobara bhejein.";
  }

  const language = explicitLanguage ?? detect.language(code);
  let fixed = "";
  const topics = Object.entries(TOPICS)
    .filter(([, p]) => p.test(code))
    .map(([k]) => k);

  const nameMatches = Array.from(code.matchAll(/\b(?:fun|fn|def|class|function)\s+([A-Za-z_]\w*)/g)).map(
    (m) => m[1]
  );
  const names = Array.from(new Set(nameMatches)).slice(0, 8);

  let [status, message] = verify.check(language, code);
  if (status === "error") {
    const repaired = fixer.repair(language, code, message);
    if (!repaired) {
      const extra = online
        ? await fixer.references(language, message)
        : "'Auto online search' on karein to GitHub aur Stack Overflow ke links dhoondhunga.";
      return `${language} code mein error hai, fix nahi kar paya, isliye save nahi kiya:\n${message}\n\n${extra}`;
    }
    const [fixedCode, note] = repaired;
    code = fixedCode;
    [status, message] = verify.check(language, code);
    fixed = `Fix kiya: ${note}\n\n\`\`\`\n${code}\n\`\`\`\n`;
  }

  const folder = path.join(DIR, language);
  fs.mkdirSync(folder, { recursive: true });
  const hash = crypto.createHash("sha1").update(code, "utf-8").digest("hex").slice(0, 8);
  const name = `${topics[0] ?? language}-${hash}`;
  const filePath = path.join(folder, `${name}.md`);
  const isNew = !fs.existsSync(filePath);
  const keywords = Array.from(
    new Set([language, ...topics, ...names.map((n) => n.toLowerCase()), "learned", "seekha"])
  ).join(" ");

  try {
    fs.writeFileSync(
      filePath,
      `keywords: ${keywords}\nAapka bheja hua ${language} code (${message})\n\n\`\`\`\n${code}\n\`\`\`\n`,
      "utf-8"
    );
  } catch {
    // ignore disk errors
  }

  const lineCount = code.split(/\r?\n/).length;
  const promptName = (names[0] ?? topics[0] ?? language).toLowerCase();
  return (
    fixed +
    `Analysis: ${language}, ${lineCount} lines. Check: ${message}\n` +
    `Skills: ${topics.join(", ") || "koi khaas topic nahi mila"}\n` +
    `Functions/classes: ${names.join(", ") || "koi nahi"}\n` +
    (isNew ? `Seekh liya: ${name}. Poochein: ${promptName} ka code batao` : "Ye pehle se yaad hai.")
  );
}
