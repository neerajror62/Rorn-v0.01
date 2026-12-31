import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { DATA_DIR } from "../paths.js";
import * as verify from "./verify.js";

export const S = "text";
export const W = "words";
export const L = "lines";
export const N = "numbers";
export const I = "number";

export type Kind = typeof S | typeof W | typeof L | typeof N | typeof I;
type TypeMap = Partial<Record<Kind, [Kind, string]>>;
type StepDef = [RegExp, TypeMap];

const lastState: { key: string } = { key: "" };
const memStore: Record<string, Record<string, unknown>> = {};

function load(name: string): Record<string, unknown> {
  const file = path.join(DATA_DIR, name);
  try {
    if (fs.existsSync(file)) {
      const parsed = JSON.parse(fs.readFileSync(file, "utf-8"));
      memStore[name] = parsed;
      return parsed;
    }
  } catch {
    // ignore
  }
  return memStore[name] ?? {};
}

function save(name: string, value: Record<string, unknown>): void {
  memStore[name] = value;
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    fs.writeFileSync(path.join(DATA_DIR, name), JSON.stringify(value, null, 1), "utf-8");
  } catch {
    // ignore
  }
}

function lists(code: string, out?: Kind): TypeMap {
  return {
    [W]: [out ?? W, code],
    [L]: [out ?? L, code],
    [N]: [out ?? N, code],
  };
}

export const UNITS: Record<string, StepDef> = {
  "shabd alag karna": [
    /shabd|words?\b/,
    { [S]: [W, "let v: Vec<String> = v.split_whitespace().map(String::from).collect();"] },
  ],
  "lines alag karna": [
    /\blines?\b/,
    { [S]: [L, "let v: Vec<String> = v.lines().map(String::from).collect();"] },
  ],
  "numbers nikalna": [
    /numbers?\b|sankhya|\bank\b/,
    {
      [S]: [N, "let v: Vec<i64> = v.split_whitespace().filter_map(|x| x.parse().ok()).collect();"],
      [W]: [N, "let v: Vec<i64> = v.iter().filter_map(|x| x.parse().ok()).collect();"],
      [L]: [N, "let v: Vec<i64> = v.iter().map(|x| x.trim()).filter_map(|x| x.parse().ok()).collect();"],
    },
  ],
  uppercase: [
    /upper ?case|capital|bade akshar/,
    {
      [S]: [S, "let v = v.to_uppercase();"],
      ...lists("let v: Vec<String> = v.iter().map(|x| x.to_uppercase()).collect();"),
    },
  ],
  lowercase: [
    /lower ?case|chhote akshar/,
    { [S]: [S, "let v = v.to_lowercase();"] },
  ],
  "ulta karna": [
    /ulta|reverse/,
    {
      [S]: [S, "let v: String = v.chars().rev().collect();"],
      ...lists("let mut v = v; v.reverse();"),
    },
  ],
  "bade se chhota sort": [
    /descending|bade se(?: chhote)?|ghat[et](?: kram)?/,
    lists("let mut v = v; v.sort(); v.reverse();"),
  ],
  sort: [/\bsort|kram|chhote se bade|badhte/, lists("let mut v = v; v.sort();")],
  "duplicate hatana": [
    /unique|(?:duplicate|repeat)(?: hatao| hatana)?/,
    lists("let mut seen = std::collections::HashSet::new(); let mut v = v; v.retain(|x| seen.insert(x.clone()));"),
  ],
  frequency: [
    /frequency|kitni (baar|bar)/,
    lists(
      'let mut m = std::collections::BTreeMap::new(); for x in v { *m.entry(x).or_insert(0) += 1; } let v: Vec<String> = m.iter().map(|(k, n)| format!("{k}: {n}")).collect();',
      W
    ),
  ],
  "even numbers": [
    /\beven\b|\bsam\b/,
    { [N]: [N, "let v: Vec<i64> = v.into_iter().filter(|x| x % 2 == 0).collect();"] },
  ],
  "odd numbers": [
    /\bodd\b|visham/,
    { [N]: [N, "let v: Vec<i64> = v.into_iter().filter(|x| x % 2 != 0).collect();"] },
  ],
  square: [
    /square|varg/,
    { [N]: [N, "let v: Vec<i64> = v.iter().map(|x| x * x).collect();"] },
  ],
  sum: [/\bsum\b|total|jod/, { [N]: [I, "let v: i64 = v.iter().sum();"] }],
  average: [
    /average|ausat/,
    { [N]: [I, "let v = v.iter().sum::<i64>() / v.len().max(1) as i64;"] },
  ],
  maximum: [
    /\bmax|sabse bad[ai]/,
    { [N]: [I, "let v = v.iter().copied().max().unwrap_or(0);"] },
  ],
  minimum: [
    /\bmin|sabse chhota/,
    { [N]: [I, "let v = v.iter().copied().min().unwrap_or(0);"] },
  ],
  ginti: [
    /count|\bgin|kitne/,
    { [S]: [I, "let v = v.chars().count();"], ...lists("let v = v.len();", I) },
  ],
  "pehle 5": [
    /pehle (5|paanch)|top ?5|first 5/,
    lists("let v: Vec<_> = v.into_iter().take(5).collect();"),
  ],
};

const NUM = "(-?\\d+)";
function keep(cond: string): TypeMap {
  return { [N]: [N, `let v: Vec<i64> = v.into_iter().filter(|x| ${cond}).collect();`] };
}
function each(expr: string): TypeMap {
  return { [N]: [N, `let v: Vec<i64> = v.iter().map(|x| ${expr}).collect();`] };
}

export const PARAM: Record<string, StepDef> = {
  "bade than": [
    new RegExp(`${NUM} se (?:bade|zyada|upar)\\b|greater than ${NUM}`),
    keep("*x > {n}"),
  ],
  "chhote than": [
    new RegExp(`${NUM} se (?:chhote|kam|neeche)\\b|less than ${NUM}`),
    keep("*x < {n}"),
  ],
  guna: [
    new RegExp(`${NUM} se (?:guna|multiply)|multiply (?:by )?${NUM}`),
    each("x * {n}"),
  ],
  jama: [
    new RegExp(`(?:me|mein) ${NUM} (?:jodo|add|jama)|add ${NUM} to`),
    each("x + {n}"),
  ],
  "pehle n": [
    new RegExp(`(?:pehle|first|top) ?${NUM}`),
    lists("let v: Vec<_> = v.into_iter().take({n}).collect();"),
  ],
  "aakhri n": [
    new RegExp(`(?:aakhri|last) ?${NUM}`),
    lists("let n = v.len().saturating_sub({n}); let v: Vec<_> = v.into_iter().skip(n).collect();"),
  ],
  "lambe shabd": [
    new RegExp(`${NUM} se (?:lambe|bade akshar wale)|longer than ${NUM}`),
    {
      [W]: [W, "let v: Vec<String> = v.iter().filter(|x| x.chars().count() > {n}).cloned().collect();"],
      [L]: [W, "let v: Vec<String> = v.iter().filter(|x| x.chars().count() > {n}).cloned().collect();"],
    },
  ],
  "jisme ho": [
    /(?:jinme|jisme|containing) '([^']+)'|'([^']+)' wali/,
    {
      [W]: [W, "let v: Vec<String> = v.into_iter().filter(|x| x.contains({w})).collect();"],
      [L]: [L, "let v: Vec<String> = v.into_iter().filter(|x| x.contains({w})).collect();"],
    },
  ],
};

export const MORE: Record<string, StepDef> = {
  median: [
    /median|beech wala/,
    { [N]: [I, "let v = { let mut s = v; s.sort(); s.get(s.len() / 2).copied().unwrap_or(0) };"] },
  ],
  "padosi fark": [
    /fark|gaps?\b|difference/,
    { [N]: [N, "let v: Vec<i64> = v.windows(2).map(|w| w[1].saturating_sub(w[0])).collect();"] },
  ],
  "running sum": [
    /running (?:sum|total)|jodte jao/,
    {
      [N]: [
        N,
        "let v: Vec<i64> = v.iter().scan(0i64, |a, x| { *a = a.saturating_add(*x); Some(*a) }).collect();",
      ],
    },
  ],
  product: [
    /product|gunanfal|sabka guna/,
    { [N]: [I, "let v = v.iter().fold(1i64, |a, x| a.saturating_mul(*x));"] },
  ],
  range: [
    /\brange\b|antar/,
    { [N]: [I, "let v = v.iter().max().copied().unwrap_or(0) - v.iter().min().copied().unwrap_or(0);"] },
  ],
  "vowels ginna": [
    /vowel|swar/,
    { [S]: [I, 'let v = v.chars().filter(|c| "aeiouAEIOU".contains(*c)).count();'] },
  ],
  "palindrome check": [
    /palindrome/,
    {
      [S]: [
        S,
        'let c: Vec<char> = v.chars().filter(|c| c.is_alphanumeric()).collect(); let v = if c.iter().eq(c.iter().rev()) { "palindrome hai" } else { "palindrome nahi" };',
      ],
    },
  ],
  "sabse lamba shabd": [
    /sabse (?:lamba|bada) (?:shabd|word)|longest(?: word)?|sabse lamba/,
    { [W]: [S, "let v = v.iter().max_by_key(|x| x.chars().count()).cloned().unwrap_or_default();"] },
  ],
  "prime numbers": [
    /prime|abhajya/,
    keep("*x > 1 && (2..).take_while(|i| i * i <= *x).all(|i| x % i != 0)"),
  ],
};

const ADAPT: Partial<Record<Kind, string[]>> = {
  [S]: ["shabd alag karna", "lines alag karna", "numbers nikalna"],
  [W]: ["numbers nikalna"],
  [L]: ["numbers nikalna"],
};

const FILLER_STR =
  "a an aap aaye akshar app badlo banao bana banado chahiye code data dikhao do ek file hai hain har hua in input isme ka karna karo ke ki kitne ko kro lagaolikh likho list me mein ne nikalo nikal nikalna padho padh par phir pe print program rahe read rust sab sabhi se sirf the unhe unko usme wala wale wali write check ho bas ek batao bata";
const FILLER = new Set(FILLER_STR.split(/\s+/));

function escapeRegex(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function understand(text: string): [string | null, string | null, string[]] {
  const idx = text.indexOf(":");
  const body = text.toLowerCase().startsWith("plan:") && idx >= 0 ? text.slice(idx + 1) : text;
  const pathMatch = body.match(/[\w\-./\\:]+\.(?:txt|csv|log)\b/);
  const quotedMatch = body.match(/"([^"]*)"/);
  let rest = body;
  if (pathMatch) rest = rest.replace(pathMatch[0], " ");
  if (quotedMatch) rest = rest.replace(quotedMatch[0], " ");

  const fillerRe =
    /\b(rust|mein|me|program|code|likho|banao|banado|bana|do|karo|kro|de|ka|ke|ki|ko|se|file|padho|read|print|dikhao|unhe|unko|usme|isme|input|wale|sab|sabhi|a|the|in|write)\b/g;
  const parts = rest
    .toLowerCase()
    .split(/,|\baur\b|\bphir\b|\bfir\b|\band\b|\bthen\b/)
    .filter((p) => p.replace(fillerRe, "").replace(/[ .]/g, "").length > 0);

  return [pathMatch ? pathMatch[0] : null, quotedMatch ? quotedMatch[1] : null, parts];
}

function matchPart(part: string): Array<[number, string, string | null]> {
  const hits: Array<[number, string, string | null]> = [];
  let rest = part;

  for (const [name, [pattern]] of Object.entries(PARAM)) {
    const m = rest.match(pattern);
    if (m && m.index !== undefined) {
      const val = m.slice(1).find((g) => g !== undefined) ?? null;
      hits.push([m.index, name, val]);
      rest = rest.slice(0, m.index) + " ".repeat(m[0].length) + rest.slice(m.index + m[0].length);
    }
  }

  for (const [name, [pattern]] of Object.entries({ ...MORE, ...UNITS })) {
    const m = rest.match(pattern);
    if (m && m.index !== undefined) {
      hits.push([m.index, name, null]);
      if (name in MORE) {
        rest = rest.slice(0, m.index) + " ".repeat(m[0].length) + rest.slice(m.index + m[0].length);
      }
    }
  }

  const stepWords = load("step_words.json") as Record<string, string>;
  for (const [word, name] of Object.entries(stepWords)) {
    const re = new RegExp(`\\b${escapeRegex(word)}\\b`);
    if (re.test(rest) && name in UNITS) {
      hits.push([rest.search(re), name, null]);
    }
  }

  hits.sort((a, b) => a[0] - b[0]);
  return hits;
}

function leftover(part: string): string[] {
  let rest = part;
  const stepWords = load("step_words.json") as Record<string, string>;
  const patterns: string[] = [
    ...Object.values({ ...PARAM, ...MORE, ...UNITS }).map(([p]) => p.source),
    ...Object.keys(stepWords).map((w) => `\\b${escapeRegex(w)}\\b`),
  ];
  for (const p of patterns) {
    rest = rest.replace(new RegExp(`\\w*(?:${p})\\w*`, "g"), " ");
  }
  return (rest.match(/\w+/g) ?? []).filter((w) => !FILLER.has(w));
}

function choose(parts: string[]): [Array<[string, string | null]>, string[]] {
  const chosen: Array<[string, string | null]> = [];
  const unknown: string[] = [];

  for (const part of parts) {
    let hits = matchPart(part).map(([, n, v]): [string, string | null] => [n, v]);
    const names = hits.map(([n]) => n);
    if (names.includes("bade se chhota sort")) {
      hits = hits.filter(([n]) => n !== "sort");
    }
    if (names.includes("vowels ginna")) {
      hits = hits.filter(([n]) => n !== "ginti");
    }
    const left = leftover(part);
    if (left.length > 0 || hits.length === 0 || /\b(mat|nahi|not|without|bina)\b/.test(part)) {
      unknown.push(left.join(" ") || part.trim());
    }
    chosen.push(...hits);
  }

  chosen.sort((a, b) => {
    const rank = (name: string) =>
      name === "shabd alag karna" || name === "lines alag karna"
        ? 0
        : name === "numbers nikalna"
        ? 1
        : 2;
    return rank(a[0]) - rank(b[0]);
  });

  return [chosen, unknown];
}

export function chain(
  names: Array<[string, string | null]>
): [[Array<[string, string]>, Kind] | null, string] {
  const allSteps: Record<string, StepDef> = { ...PARAM, ...MORE, ...UNITS };
  let kind: Kind = S;
  const plan: Array<[string, string]> = [];

  for (const [name, value] of names) {
    const stepDef = allSteps[name];
    if (!stepDef) return [null, `'${name}' step nahi mila.`];
    const types = stepDef[1];
    if (name === "numbers nikalna" && kind === N) continue;

    const curKind: Kind = kind;
    if (!(curKind in types)) {
      const bridges: string[] = ADAPT[curKind] ?? [];
      const bridge: string | undefined = bridges.find((a) => {
        const bOut = UNITS[a]?.[1]?.[curKind]?.[0];
        return bOut !== undefined && bOut in types;
      });
      if (!bridge) {
        return [null, `'${name}' ko '${curKind}' par nahi laga sakta.`];
      }
      const bridgeStep: [Kind, string] = UNITS[bridge][1][curKind]!;
      const out: Kind = bridgeStep[0];
      const bridgeCode: string = bridgeStep[1];
      plan.push([bridge, bridgeCode]);
      kind = out;
    }

    const activeKind: Kind = kind;
    const stepEntry: [Kind, string] = types[activeKind]!;
    const nextKind: Kind = stepEntry[0];
    let code: string = stepEntry[1];
    if (value !== null) {
      const numVal = /^-?\d+$/.test(value) ? String(parseInt(value, 10)) : "0";
      code = code.replaceAll("{n}", numVal).replaceAll("{w}", JSON.stringify(value));
    }
    plan.push([name, code]);
    kind = nextKind;
  }

  return [[plan, kind], ""];
}

export function program(
  plan: Array<[string, string]>,
  kind: Kind,
  filePath: string | null,
  literal: string | null
): string {
  const source = filePath
    ? `    let v = std::fs::read_to_string(${JSON.stringify(filePath)}).expect("file nahi padh paya");`
    : `    let v = String::from(${JSON.stringify(literal ?? "b a 3 1 2 a")});`;
  const show =
    kind === S || kind === I
      ? 'println!("{v}");'
      : 'for x in &v { println!("{x}"); }';
  return [
    "fn main() {",
    source,
    ...plan.map(([, code]) => "    " + code),
    "    " + show,
    "}",
  ].join("\n");
}

export function execute(code: string): string | null {
  let rustc = "";
  try {
    rustc = execFileSync("which", ["rustc"], { encoding: "utf-8", stdio: ["ignore", "pipe", "ignore"] }).trim();
  } catch {
    return null;
  }
  if (!rustc) return null;

  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mymodel-rs-"));
  try {
    fs.writeFileSync(path.join(dir, "a.rs"), code, "utf-8");
    const binPath = path.join(dir, "a.out");
    execFileSync(rustc, ["a.rs", "-o", binPath], { cwd: dir, timeout: 60000, stdio: ["ignore", "pipe", "pipe"] });
    const out = execFileSync(binPath, [], { cwd: dir, timeout: 10000, encoding: "utf-8", stdio: ["ignore", "pipe", "pipe"] });
    return out.trim().split(/\s+/).filter(Boolean).join(" ");
  } catch {
    return null;
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

function* permutations<T>(arr: T[]): Generator<T[]> {
  if (arr.length <= 1) {
    yield arr;
    return;
  }
  for (let i = 0; i < arr.length; i++) {
    const rest = [...arr.slice(0, i), ...arr.slice(i + 1)];
    for (const p of permutations(rest)) {
      yield [arr[i], ...p];
    }
  }
}

function* orders(names: Array<[string, string | null]>): Generator<Array<[string, string | null]>> {
  yield names;
  const origKey = JSON.stringify(names);
  if (names.length <= 5) {
    for (const other of permutations(names)) {
      if (JSON.stringify(other) !== origKey) {
        yield other;
      }
    }
  }
}

export function teach(text: string): string {
  const m = text.match(/^\s*sikho step\s*:\s*([\w ]{2,40}?)\s*=\s*(.+?)\s*$/i);
  if (!m) {
    return "Aise likhein: sikho step: kramwar = sort";
  }
  const word = m[1].toLowerCase();
  const target = m[2].toLowerCase();
  if (!(target in UNITS)) {
    return "Step inme se chunein: " + Object.keys(UNITS).join(", ");
  }
  const current = load("step_words.json");
  save("step_words.json", { ...current, [word]: target });
  return `Seekh liya: '${word}' ka matlab '${target}'.`;
}

export function forget(): string {
  const plans = load("plans.json");
  if (!(lastState.key in plans)) {
    return "Bhoolne ke liye koi pichla plan nahi hai.";
  }
  delete plans[lastState.key];
  save("plans.json", plans);
  return "Pichla plan hata diya. Sahi output 'chahiye: ...' ke saath bhejein.";
}

export function run(text: string, steps: string[]): string {
  const chIdx = text.indexOf("chahiye:");
  const body = chIdx >= 0 ? text.slice(0, chIdx) : text;
  const expected = chIdx >= 0 ? text.slice(chIdx + "chahiye:".length).trim().split(/\s+/).filter(Boolean).join(" ") : "";

  const [filePath, literal, parts] = understand(body);
  steps.push(
    `Samjha: input = ${filePath ?? (literal !== null ? "aapka text" : "sample text")}`
  );
  steps.push(`Kaam ke ${parts.length} hisse`);

  const [rawNames, unknown] = choose(parts);
  if (unknown.length > 0 || rawNames.length === 0) {
    return (
      "Ye hissa mujhe samajh nahi aaya: " +
      (unknown.length ? unknown.join("; ") : "kaam") +
      "\nMain ye kar sakta hoon: " +
      [...Object.keys(UNITS), ...Object.keys(MORE), ...Object.keys(PARAM)].join(", ") +
      "\nNaya shabd sikhane ke liye: sikho step: <shabd> = <step>"
    );
  }

  let names = rawNames;
  const key = names.map(([n, v]) => `${n}:${v}`).join(" | ");
  const plans = load("plans.json");
  const remembered = plans[key] as Array<[string, string | null]> | undefined;
  if (remembered && !expected) {
    steps.push("Yaad tha: pehle check kiya hua plan use kiya");
    names = remembered;
  }

  let problem = "";
  let tried = 0;
  for (const order of orders(names)) {
    const [result, why] = chain(order);
    if (!result) {
      problem = problem || why;
      continue;
    }
    const [plan, kind] = result;
    const code = program(plan, kind, filePath, literal);
    tried++;

    let note: string;
    if (expected) {
      const got = execute(code);
      if (got === null) {
        return "Program chala nahi paya (rustc check karein).";
      }
      steps.push(`Try ${tried}: ${plan.map(([n]) => n).join(" → ")} = ${got.slice(0, 40)}`);
      if (got !== expected) {
        if (tried >= 6) break;
        continue;
      }
      note = `Chala kar check kiya: output '${got}' sahi hai.`;
      if (JSON.stringify(order) !== JSON.stringify(names)) {
        note += " Dhyan dein: maine steps ka kram badla hai.";
      }
    } else {
      steps.push("Plan: " + plan.map(([n]) => n).join(" → "));
      const [status, message] = verify.check("rust", code.replace("fn main", "pub fn main"));
      steps.push(`Compiler check: ${status}`);
      if (status === "error") {
        problem = message;
        continue;
      }
      note =
        (status === "ok" ? "Compile pass." : `Compile check nahi hua: ${message}`) +
        " Sahi output 'chahiye: ...' likhkar jaanch sakte hain.";
      if (JSON.stringify(order) !== JSON.stringify(names)) {
        note += ` Aapka kram nahi chal sakta tha, isliye badla: ${plan.map(([n]) => n).join(" → ")}`;
      }
    }

    if (expected || note.includes("Compile pass")) {
      lastState.key = key;
      save("plans.json", { ...load("plans.json"), [key]: order });
    }
    return `${note}\n\n\`\`\`\n${code}\n\`\`\``;
  }

  if (expected && tried) {
    return `${tried} tareeke try kiye, '${expected}' output nahi aaya. Input aur kaam dobara check karein, ya steps alag se batayein.`;
  }
  return (problem || "Plan nahi ban paya.") + " Thoda alag tareeke se batayein.";
}
