const SIGNS: Record<string, RegExp[]> = {
  kotlin: [
    /\bfun\s+\w+/,
    /\bval\s+\w+/,
    /^\s*import androidx?\./m,
    /@Composable/,
    /\bdata class\b/,
    /\?\.|\?:/,
  ],
  rust: [
    /\bfn\s+\w+/,
    /\blet\s+(mut\s+)?\w+/,
    /^\s*use \w+::/m,
    /println!/,
    /\bimpl\b|\bpub (fn|struct)\b/,
    /&mut |->/,
  ],
  "c++": [
    /^\s*#include\s*[<"]/m,
    /\bstd::/,
    /\bcout\s*<</,
    /\bint\s+main\s*\(/,
    /\btemplate\s*</,
    /\bpublic:|\bprivate:/,
  ],
  xml: [
    /^\s*<\?xml/m,
    /xmlns:\w+=/,
    /<\/\w[\w.]*>/,
    /android:\w+=/,
    /<manifest|<LinearLayout|<resources/,
  ],
  python: [
    /^\s*def \w+\(.*\):/m,
    /^\s*(from \w+ )?import \w+\s*$/m,
    /\bself\b/,
    /print\(/,
  ],
  java: [
    /\bpublic\s+(class|static|void)\b/,
    /System\.out/,
    /^\s*package [\w.]+;/m,
  ],
  javascript: [/\bfunction\s+\w+/, /=>/, /\bconst\s+\w+\s*=/, /console\.log/],
  css: [/@keyframes/, /^\s*[.#]?[\w-]+\s*\{[^}]*:[^}]*;/m],
};

export function language(code: string): string {
  let best = "code";
  let bestScore = 0;
  for (const [name, signs] of Object.entries(SIGNS)) {
    const score = signs.reduce((acc, p) => acc + (p.test(code) ? 1 : 0), 0);
    if (score > bestScore) {
      bestScore = score;
      best = name;
    }
  }
  return bestScore > 0 ? best : "code";
}
