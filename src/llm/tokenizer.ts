import { tokenizeBpeFeatures } from "./bpe_tokenizer.js";

export interface Vocabulary {
  tokenToId: Map<string, number>;
  idf: Float64Array;
  size: number;
}

const STOP_WORDS = new Set([
  "a", "an", "the", "is", "are", "was", "were", "in", "on", "at", "to", "for", "of", "with",
  "and", "or", "by", "from", "as", "it", "this", "that", "be", "can", "do", "does", "me",
  "mein", "me", "ka", "ki", "ke", "ko", "se", "hai", "hain", "ho", "aur", "ek", "ye", "wo",
  "karo", "kro", "krdo", "kardo", "banao", "banado", "create", "build", "make", "please",
]);

const HINGLISH_STEMS: Array<[RegExp, string]> = [
  [/^(banayein|banaye|banana|banani|banake|banado|bana|banao)$/, "stem_create"],
  [/^(samjhao|samjho|samjha|batao|bataiye|batado|explain)$/, "stem_explain"],
  [/^(likho|likhiye|likhna|write)$/, "stem_write"],
  [/^(jodo|jod|add|include|lagao|laga)$/, "stem_add"],
  [/^(dhoondho|dhoondh|khojo|search|find|lookup)$/, "stem_search"],
  [/^(sudharo|theek|repair|fix|debug|solve)$/, "stem_fix"],
  [/^(chala|chalao|run|execute|compile)$/, "stem_run"],
  [/^(dikhao|dikhaye|show|list)$/, "stem_show"],
];

export function stemToken(word: string): string {
  for (const [re, root] of HINGLISH_STEMS) {
    if (re.test(word)) return root;
  }
  if (word.length > 5) {
    if (word.endsWith("ing")) return word.slice(0, -3);
    if (word.endsWith("tion")) return word.slice(0, -4);
    if (word.endsWith("ies")) return `${word.slice(0, -3)}y`;
    if (word.endsWith("es") && !word.endsWith("ses")) return word.slice(0, -2);
    if (word.endsWith("s") && !word.endsWith("ss")) return word.slice(0, -1);
  }
  return word;
}

export function tokenizeWords(text: string): string[] {
  const cleaned = text
    .toLowerCase()
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .replace(/[^a-z0-9\u0900-\u097f+.#_-]+/g, " ");
  const out: string[] = [];
  for (const raw of cleaned.split(/\s+/)) {
    const w = raw.trim();
    if (w.length >= 2 && !STOP_WORDS.has(w)) {
      out.push(w);
    }
  }
  return out;
}

export function tokenizeNgrams(text: string): string[] {
  const words = tokenizeWords(text);
  const out: string[] = [...words, ...tokenizeBpeFeatures(text)];
  const seenStems = new Set<string>();

  for (const w of words) {
    const st = stemToken(w);
    if (st !== w && !seenStems.has(st)) {
      seenStems.add(st);
      out.push(`^${st}`);
    }
  }

  for (let i = 0; i < words.length - 1; i++) {
    out.push(`${words[i]}_${words[i + 1]}`);
    if (i < words.length - 2) {
      out.push(`${words[i]}~${words[i + 2]}`);
    }
  }

  for (const w of words) {
    if (w.length >= 4) {
      for (let i = 0; i <= w.length - 3; i++) {
        out.push(`#${w.slice(i, i + 3)}`);
      }
    }
    if (w.length >= 6) {
      for (let i = 0; i <= w.length - 4; i++) {
        out.push(`@${w.slice(i, i + 4)}`);
      }
    }
  }

  // Structural code & package markers boost architecture/coding queries
  if (/\b(?:com|org|in|io|dev)\.[a-z0-9_]+/.test(text.toLowerCase())) out.push("$pkg_dotted");
  if (/[a-z][a-zA-Z0-9_]*\(\)/.test(text)) out.push("$fn_call");
  if (/\n/.test(text) && /[{};]/.test(text)) out.push("$code_block");

  return out;
}

export function buildVocabulary(docs: string[], maxVocab = 40000): Vocabulary {
  const df = new Map<string, number>();
  for (const doc of docs) {
    const unique = new Set(tokenizeNgrams(doc));
    for (const tok of unique) {
      df.set(tok, (df.get(tok) ?? 0) + 1);
    }
  }

  // Keep highest-signal tokens prioritized by DF and word/stem importance
  const sorted = Array.from(df.entries())
    .sort((a, b) => {
      const aBoost = a[0].startsWith("#") || a[0].startsWith("@") ? 0.6 : 1.0;
      const bBoost = b[0].startsWith("#") || b[0].startsWith("@") ? 0.6 : 1.0;
      return b[1] * bBoost - a[1] * aBoost;
    })
    .slice(0, maxVocab);

  const tokenToId = new Map<string, number>();
  const idf = new Float64Array(sorted.length);
  const nDocs = Math.max(1, docs.length);

  for (let i = 0; i < sorted.length; i++) {
    const [tok, count] = sorted[i];
    tokenToId.set(tok, i);
    idf[i] = Math.log((nDocs - count + 0.5) / (count + 0.5) + 1.0) + 0.5;
  }

  return { tokenToId, idf, size: sorted.length };
}

export function hashTokenIndex(token: string, dim: number): { idx: number; sign: number } {
  let h1 = 2166136261;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < token.length; i++) {
    const c = token.charCodeAt(i);
    h1 ^= c;
    h1 = Math.imul(h1, 16777619);
    h2 ^= c + (i << 3);
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  const idx = (h1 >>> 0) % dim;
  const sign = (h2 & 1) === 0 ? 1 : -1;
  return { idx, sign };
}
