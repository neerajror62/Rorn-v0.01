import * as planner from "./planner.js";
import type { Kind } from "./planner.js";

const { S, W, L, N, I } = planner;
const MAX_DEPTH = 6;
const MAX_STATES = 120000;
const RARE = new Set(["median", "average", "range", "padosi fark", "running sum", "product"]);

type Val = string | number | string[] | number[];
type StepPair = [string, number | null];

interface Op {
  name: string;
  n: number | null;
  accepts: Kind[];
  out: Kind | null;
  fn: (v: Val) => Val;
}

function isInt(x: string): boolean {
  return /^[+-]?\d+$/.test(x);
}

function freq(v: Array<string | number>): string[] {
  const counts = new Map<string, number>();
  for (const item of v) {
    const k = String(item);
    counts.set(k, (counts.get(k) ?? 0) + 1);
  }
  return Array.from(counts.keys())
    .sort()
    .map((k) => `${k}: ${counts.get(k)}`);
}

function palin(v: string): string {
  const c = Array.from(v).filter((ch) => /[a-zA-Z0-9]/.test(ch));
  const rev = [...c].reverse();
  return c.join("") === rev.join("") ? "palindrome hai" : "palindrome nahi";
}

function prime(x: number): boolean {
  if (x <= 1) return false;
  for (let i = 2; i * i <= x; i++) {
    if (x % i === 0) return false;
  }
  return true;
}

function product(v: number[]): number {
  let r = 1;
  for (const x of v) {
    r = r * x;
    if (!Number.isSafeInteger(r)) throw new Error("Overflow");
  }
  return r;
}

const LIST: Kind[] = [W, L, N];

function operations(constants: number[]): Op[] {
  const ops: Op[] = [
    {
      name: "shabd alag karna",
      n: null,
      accepts: [S],
      out: W,
      fn: (v) => String(v).trim().split(/\s+/).filter(Boolean),
    },
    {
      name: "lines alag karna",
      n: null,
      accepts: [S],
      out: L,
      fn: (v) => String(v).split(/\r?\n/),
    },
    {
      name: "numbers nikalna",
      n: null,
      accepts: [S, W, L],
      out: N,
      fn: (v) => {
        const arr = typeof v === "string" ? v.trim().split(/\s+/).filter(Boolean) : (v as string[]);
        return arr.map((x) => x.trim()).filter(isInt).map((x) => parseInt(x, 10));
      },
    },
    {
      name: "uppercase",
      n: null,
      accepts: [S],
      out: null,
      fn: (v) => String(v).toUpperCase(),
    },
    {
      name: "uppercase",
      n: null,
      accepts: [W, L],
      out: null,
      fn: (v) => (v as string[]).map((x) => x.toUpperCase()),
    },
    {
      name: "lowercase",
      n: null,
      accepts: [S],
      out: null,
      fn: (v) => String(v).toLowerCase(),
    },
    {
      name: "ulta karna",
      n: null,
      accepts: [S, ...LIST],
      out: null,
      fn: (v) =>
        (typeof v === "string"
          ? Array.from(v).reverse().join("")
          : [...(v as Array<string | number>)].reverse()) as Val,
    },
    {
      name: "sort",
      n: null,
      accepts: LIST,
      out: null,
      fn: (v) => {
        const arr = [...(v as Array<string | number>)];
        if (arr.length && typeof arr[0] === "number") {
          return (arr as number[]).sort((a, b) => a - b);
        }
        return (arr as string[]).sort();
      },
    },
    {
      name: "bade se chhota sort",
      n: null,
      accepts: LIST,
      out: null,
      fn: (v) => {
        const arr = [...(v as Array<string | number>)];
        if (arr.length && typeof arr[0] === "number") {
          return (arr as number[]).sort((a, b) => b - a);
        }
        return (arr as string[]).sort().reverse();
      },
    },
    {
      name: "duplicate hatana",
      n: null,
      accepts: LIST,
      out: null,
      fn: (v) => Array.from(new Set(v as Array<string | number>)) as Val,
    },
    {
      name: "frequency",
      n: null,
      accepts: LIST,
      out: W,
      fn: (v) => freq(v as Array<string | number>),
    },
    {
      name: "even numbers",
      n: null,
      accepts: [N],
      out: null,
      fn: (v) => (v as number[]).filter((x) => x % 2 === 0),
    },
    {
      name: "odd numbers",
      n: null,
      accepts: [N],
      out: null,
      fn: (v) => (v as number[]).filter((x) => x % 2 !== 0),
    },
    {
      name: "prime numbers",
      n: null,
      accepts: [N],
      out: null,
      fn: (v) => (v as number[]).filter(prime),
    },
    {
      name: "square",
      n: null,
      accepts: [N],
      out: null,
      fn: (v) => (v as number[]).map((x) => x * x),
    },
    {
      name: "sum",
      n: null,
      accepts: [N],
      out: I,
      fn: (v) => (v as number[]).reduce((a, b) => a + b, 0),
    },
    {
      name: "average",
      n: null,
      accepts: [N],
      out: I,
      fn: (v) => {
        const arr = v as number[];
        return Math.trunc(arr.reduce((a, b) => a + b, 0) / Math.max(arr.length, 1));
      },
    },
    {
      name: "maximum",
      n: null,
      accepts: [N],
      out: I,
      fn: (v) => {
        const arr = v as number[];
        return arr.length ? Math.max(...arr) : 0;
      },
    },
    {
      name: "minimum",
      n: null,
      accepts: [N],
      out: I,
      fn: (v) => {
        const arr = v as number[];
        return arr.length ? Math.min(...arr) : 0;
      },
    },
    {
      name: "ginti",
      n: null,
      accepts: [S, ...LIST],
      out: I,
      fn: (v) => (typeof v === "string" ? Array.from(v).length : (v as Array<string | number>).length),
    },
    {
      name: "sabse lamba shabd",
      n: null,
      accepts: [W],
      out: S,
      fn: (v) => {
        const arr = [...(v as string[])].reverse();
        return arr.reduce((best, cur) => (cur.length > best.length ? cur : best), "");
      },
    },
    {
      name: "vowels ginna",
      n: null,
      accepts: [S],
      out: I,
      fn: (v) => (String(v).match(/[aeiouAEIOU]/g) ?? []).length,
    },
    {
      name: "palindrome check",
      n: null,
      accepts: [S],
      out: S,
      fn: (v) => palin(String(v)),
    },
    {
      name: "median",
      n: null,
      accepts: [N],
      out: I,
      fn: (v) => {
        const arr = [...(v as number[])].sort((a, b) => a - b);
        return arr.length ? arr[Math.floor(arr.length / 2)] : 0;
      },
    },
    {
      name: "padosi fark",
      n: null,
      accepts: [N],
      out: null,
      fn: (v) => {
        const arr = v as number[];
        const res: number[] = [];
        for (let i = 1; i < arr.length; i++) res.push(arr[i] - arr[i - 1]);
        return res;
      },
    },
    {
      name: "running sum",
      n: null,
      accepts: [N],
      out: null,
      fn: (v) => {
        let acc = 0;
        return (v as number[]).map((x) => (acc += x));
      },
    },
    {
      name: "product",
      n: null,
      accepts: [N],
      out: I,
      fn: (v) => product(v as number[]),
    },
    {
      name: "range",
      n: null,
      accepts: [N],
      out: I,
      fn: (v) => {
        const arr = v as number[];
        return arr.length ? Math.max(...arr) - Math.min(...arr) : 0;
      },
    },
  ];

  for (const n of constants) {
    ops.push(
      {
        name: "bade than",
        n,
        accepts: [N],
        out: null,
        fn: (v) => (v as number[]).filter((x) => x > n),
      },
      {
        name: "chhote than",
        n,
        accepts: [N],
        out: null,
        fn: (v) => (v as number[]).filter((x) => x < n),
      },
      {
        name: "guna",
        n,
        accepts: [N],
        out: null,
        fn: (v) => (v as number[]).map((x) => x * n),
      },
      {
        name: "jama",
        n,
        accepts: [N],
        out: null,
        fn: (v) => (v as number[]).map((x) => x + n),
      },
      {
        name: "pehle n",
        n,
        accepts: LIST,
        out: null,
        fn: (v) => (v as Array<string | number>).slice(0, Math.max(n, 0)) as Val,
      },
      {
        name: "aakhri n",
        n,
        accepts: LIST,
        out: null,
        fn: (v) => {
          const arr = v as Array<string | number>;
          return (n >= 0 ? arr.slice(Math.max(arr.length - n, 0)) : arr) as Val;
        },
      },
      {
        name: "lambe shabd",
        n,
        accepts: [W, L],
        out: W,
        fn: (v) => (v as string[]).filter((x) => x.length > n),
      }
    );
  }

  return ops;
}

function shown(value: Val): string {
  const text = Array.isArray(value) ? value.map(String).join(" ") : String(value);
  return text.trim().split(/\s+/).filter(Boolean).join(" ");
}

function rank(found: StepPair[][]): StepPair[][] {
  return [...found].sort((a, b) => {
    const aMagic = a.filter(([, n]) => n !== null).length;
    const bMagic = b.filter(([, n]) => n !== null).length;
    if (aMagic !== bMagic) return aMagic - bMagic;
    const aRare = a.filter(([name]) => RARE.has(name)).length;
    const bRare = b.filter(([name]) => RARE.has(name)).length;
    return aRare - bRare;
  });
}

function search(
  examples: Array<[string, string]>,
  constants: number[]
): [StepPair[][], number] {
  const ops = operations(constants);
  const start: Val[] = examples.map(([i]) => i);
  let lookedFurther = false;
  let frontier: Array<[Kind, Val[], StepPair[]]> = [[S, start, []]];
  const seen = new Set<string>([`${S}:${JSON.stringify(start)}`]);
  const found: StepPair[][] = [];
  let tried = 0;

  for (let depth = 0; depth < MAX_DEPTH; depth++) {
    const following: Array<[Kind, Val[], StepPair[]]> = [];
    for (const [kind, values, path] of frontier) {
      for (const op of ops) {
        if (!op.accepts.includes(kind)) continue;
        tried++;
        let results: Val[];
        try {
          results = values.map((v) => op.fn(v));
        } catch {
          continue;
        }
        const tooBig = results.some(
          (r) =>
            (typeof r === "number" && !Number.isSafeInteger(r)) ||
            (Array.isArray(r) && r.some((x) => typeof x === "number" && !Number.isSafeInteger(x)))
        );
        if (tooBig) continue;

        const newKind = op.out ?? kind;
        const steps: StepPair[] = [...path, [op.name, op.n]];
        if (results.every((r, idx) => shown(r) === examples[idx][1])) {
          found.push(steps);
          if (found.length >= 40) return [rank(found), tried];
        }

        const key = `${newKind}:${JSON.stringify(results)}`;
        if (!seen.has(key) && seen.size < MAX_STATES) {
          seen.add(key);
          following.push([newKind, results, steps]);
        }
      }
    }

    if (
      found.length > 0 &&
      (lookedFurther || found.some((steps) => steps.every(([name]) => !RARE.has(name))))
    ) {
      break;
    }
    lookedFurther = found.length > 0;
    frontier = following;
  }

  return [rank(found), tried];
}

function applySteps(steps: StepPair[], text: string): string {
  const consts = Array.from(new Set(steps.map(([, n]) => n).filter((n): n is number => n !== null)));
  const ops = operations(consts);
  let kind: Kind = S;
  let value: Val = text;
  for (const [name, n] of steps) {
    const op = ops.find((o) => o.name === name && o.n === n && o.accepts.includes(kind));
    if (!op) break;
    value = op.fn(value);
    kind = op.out ?? kind;
  }
  return shown(value);
}

function rust(steps: StepPair[], text: string): string | null {
  const [result] = planner.chain(
    steps.map(([name, n]): [string, string | null] => [name, n === null ? null : String(n)])
  );
  return result ? planner.program(result[0], result[1], null, text) : null;
}

function label(steps: StepPair[]): string {
  return steps.map(([name, n]) => (n === null ? name : `${name}(${n})`)).join(" → ");
}

export function run(text: string, log: string[]): string {
  const idx = text.indexOf(":");
  const body = idx >= 0 ? text.slice(idx + 1) : text;
  const examples: Array<[string, string]> = [];

  for (const part of body.split(";")) {
    const arrowIdx = part.indexOf("=>");
    if (arrowIdx === -1) {
      return "Aise likhein: socho: 5 2 8 => 8 5 ; 1 9 4 => 9 4";
    }
    const left = part.slice(0, arrowIdx).trim().replace(/^"+|"+$/g, "");
    const right = part
      .slice(arrowIdx + 2)
      .trim()
      .replace(/^"+|"+$/g, "")
      .split(/\s+/)
      .filter(Boolean)
      .join(" ");
    if (!left || !right) {
      return "Aise likhein: socho: 5 2 8 => 8 5 ; 1 9 4 => 9 4";
    }
    examples.push([left, right]);
  }

  const numSet = new Set<number>([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
  for (const [left, right] of examples) {
    for (const side of [left, right]) {
      for (const m of side.match(/-?\d+/g) ?? []) {
        const val = parseInt(m, 10);
        if (Math.abs(val) <= 1000) numSet.add(val);
      }
    }
  }
  const constants = Array.from(numSet).sort((a, b) => a - b).slice(0, 30);

  log.push(`${examples.length} example samjhe`);
  const [found, tried] = search(examples, constants);
  log.push(`${tried} combinations try kiye`);

  for (const steps of found) {
    const code = rust(steps, examples[0][0]);
    if (!code) continue;

    const outputs = examples.map(([inp]) => {
      const c = rust(steps, inp);
      return c ? planner.execute(c) : null;
    });

    let note: string;
    if (outputs.includes(null)) {
      note = "Rust mein chala kar check nahi ho paya (rustc chahiye).";
    } else if (outputs.some((o, i) => o !== examples[i][1])) {
      log.push("ek tareeka Rust mein fail hua, agla try");
      continue;
    } else {
      note = "Har example par Rust program chala kar check kiya.";
    }

    log.push("Mila: " + label(steps));
    let doubt = "";
    const revWords = examples
      .map(([i]) => i)
      .join(" ")
      .split(/\s+/)
      .filter(Boolean)
      .reverse();
    const probe = Array.from(new Set(revWords)).join(" ") + " 12 7 7";

    for (const other of found) {
      if (JSON.stringify(other) !== JSON.stringify(steps) && applySteps(other, probe) !== applySteps(steps, probe)) {
        doubt =
          `\n\nPakka nahi. Shak hai: '${label(other)}' bhi fit hota hai. Input '${probe}' par aapko kya chahiye: ` +
          `'${applySteps(steps, probe)}' ya '${applySteps(other, probe)}'? Use ek aur example bana kar ; ke baad jodein.`;
        break;
      }
    }

    return `${note}\nSteps: ${label(steps)}\n\n\`\`\`\n${code}\n\`\`\`${doubt}`;
  }

  return `${MAX_DEPTH} steps tak koi tareeka nahi mila. Ek aur saaf example dein, ya kaam 'plan:' se shabdon mein batayein.`;
}
