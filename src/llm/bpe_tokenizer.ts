import fs from "node:fs";
import path from "node:path";
import { DATA_DIR } from "../paths.js";

const VOCAB_PATH = path.join(DATA_DIR, "tokenizer", "vocab.json");
const MERGES_PATH = path.join(DATA_DIR, "tokenizer", "merges.txt");
const TOKENIZER_PATH = path.join(DATA_DIR, "tokenizer", "tokenizer.json");
const BYTE_ENCODER = createByteEncoder();
const TEXT_ENCODER = new TextEncoder();
const GPT2_PRETOKENIZER = /'s|'t|'re|'ve|'m|'ll|'d| ?\p{L}+| ?\p{N}+| ?[^\s\p{L}\p{N}]+|\s+(?!\S)|\s+/gu;

interface TokenizerJson {
  model?: { type?: unknown; vocab?: unknown; merges?: unknown };
  added_tokens?: unknown;
  pre_tokenizer?: unknown;
}

interface AddedToken {
  content?: unknown;
  id?: unknown;
}

interface PreTokenizerComponent {
  type?: unknown;
  behavior?: unknown;
  invert?: unknown;
  pattern?: unknown;
  use_regex?: unknown;
}

function createByteEncoder(): Map<number, string> {
  const bytes: number[] = [];
  const codePoints: number[] = [];

  for (let byte = 33; byte <= 126; byte++) bytes.push(byte);
  for (let byte = 161; byte <= 172; byte++) bytes.push(byte);
  for (let byte = 174; byte <= 255; byte++) bytes.push(byte);
  codePoints.push(...bytes);

  let extraCodePoint = 0;
  for (let byte = 0; byte < 256; byte++) {
    if (bytes.includes(byte)) continue;
    bytes.push(byte);
    codePoints.push(256 + extraCodePoint++);
  }

  return new Map(bytes.map((byte, index) => [byte, String.fromCodePoint(codePoints[index])]));
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function loadTokenizerJson(): TokenizerJson | null {
  if (!fs.existsSync(TOKENIZER_PATH)) return null;
  const tokenizer: unknown = JSON.parse(fs.readFileSync(TOKENIZER_PATH, "utf-8"));
  if (!tokenizer || typeof tokenizer !== "object" || Array.isArray(tokenizer)) {
    throw new Error(`Invalid tokenizer configuration at ${TOKENIZER_PATH}`);
  }
  return tokenizer as TokenizerJson;
}

const TOKENIZER_JSON = loadTokenizerJson();

function loadVocabulary(): Map<string, number> {
  let parsed: unknown;
  const sourcePath = TOKENIZER_JSON ? TOKENIZER_PATH : VOCAB_PATH;
  if (TOKENIZER_JSON) {
    if (TOKENIZER_JSON.model?.type !== "BPE") {
      throw new Error(`Unsupported tokenizer model type in ${TOKENIZER_PATH}`);
    }
    parsed = TOKENIZER_JSON.model.vocab;
  } else {
    parsed = JSON.parse(fs.readFileSync(VOCAB_PATH, "utf-8"));
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new Error(`Invalid BPE vocabulary at ${sourcePath}`);
  }

  const vocabulary = new Map<string, number>();
  const usedIds = new Set<number>();
  for (const [token, rawId] of Object.entries(parsed)) {
    if (typeof rawId !== "number" || !Number.isInteger(rawId) || rawId < 0 || usedIds.has(rawId)) {
      throw new Error(`Invalid or duplicate token ID in ${sourcePath}`);
    }
    vocabulary.set(token, rawId);
    usedIds.add(rawId);
  }
  let minimumId = Number.POSITIVE_INFINITY;
  let maximumId = Number.NEGATIVE_INFINITY;
  for (const id of usedIds) {
    minimumId = Math.min(minimumId, id);
    maximumId = Math.max(maximumId, id);
  }
  if (vocabulary.size === 0 || minimumId !== 0 || maximumId !== usedIds.size - 1) {
    throw new Error(`BPE vocabulary IDs must be contiguous in ${sourcePath}`);
  }

  return vocabulary;
}

const VOCABULARY = loadVocabulary();
function loadAddedTokens(): Map<string, number> {
  const tokens = new Map<string, number>();
  for (const [token, id] of VOCABULARY) {
    if (token.startsWith("<") && token.endsWith(">")) tokens.set(token, id);
  }

  if (TOKENIZER_JSON?.added_tokens !== undefined) {
    if (!Array.isArray(TOKENIZER_JSON.added_tokens)) {
      throw new Error(`Invalid added tokens in ${TOKENIZER_PATH}`);
    }
    for (const rawEntry of TOKENIZER_JSON.added_tokens) {
      if (!rawEntry || typeof rawEntry !== "object" || Array.isArray(rawEntry)) {
        throw new Error(`Invalid added token in ${TOKENIZER_PATH}`);
      }
      const entry = rawEntry as AddedToken;
      if (
        typeof entry.content !== "string" ||
        typeof entry.id !== "number" ||
        !Number.isInteger(entry.id) ||
        entry.id < 0
      ) {
        throw new Error(`Invalid added token in ${TOKENIZER_PATH}`);
      }
      const existingId = tokens.get(entry.content);
      if (existingId !== undefined && existingId !== entry.id) {
        throw new Error(`Conflicting added token ID for ${entry.content} in ${TOKENIZER_PATH}`);
      }
      tokens.set(entry.content, entry.id);
    }
  }
  return tokens;
}

const ADDED_TOKENS = loadAddedTokens();
const ADDED_TOKEN_IDS = Array.from(ADDED_TOKENS.keys())
  .sort((a, b) => b.length - a.length);
const ADDED_TOKEN_PATTERN =
  ADDED_TOKEN_IDS.length > 0
    ? new RegExp(`(${ADDED_TOKEN_IDS.map(escapeRegExp).join("|")})`, "gu")
    : null;

function loadPreTokenizerSplits(): RegExp[] | null {
  if (!TOKENIZER_JSON) return null;
  const preTokenizer = TOKENIZER_JSON.pre_tokenizer;
  if (
    !preTokenizer ||
    typeof preTokenizer !== "object" ||
    Array.isArray(preTokenizer)
  ) {
    throw new Error(`Unsupported pre-tokenizer configuration in ${TOKENIZER_PATH}`);
  }
  const sequence = preTokenizer as { type?: unknown; pretokenizers?: unknown };
  if (sequence.type !== "Sequence" || !Array.isArray(sequence.pretokenizers)) {
    throw new Error(`Unsupported pre-tokenizer configuration in ${TOKENIZER_PATH}`);
  }

  const splits: RegExp[] = [];
  for (const rawItem of sequence.pretokenizers) {
    if (!rawItem || typeof rawItem !== "object") {
      throw new Error(`Invalid pre-tokenizer configuration in ${TOKENIZER_PATH}`);
    }
    const item = rawItem as PreTokenizerComponent;
    if (item.type === "Split") {
      const pattern = item.pattern as { Regex?: unknown } | null;
      if (
        item.behavior !== "Isolated" ||
        item.invert !== false ||
        !pattern ||
        typeof pattern !== "object" ||
        typeof pattern.Regex !== "string"
      ) {
        throw new Error(`Unsupported split pre-tokenizer in ${TOKENIZER_PATH}`);
      }
      try {
        splits.push(new RegExp(pattern.Regex, "gu"));
      } catch (error) {
        throw new Error(`Invalid split regex in ${TOKENIZER_PATH}`, { cause: error });
      }
    } else if (item.type !== "ByteLevel" || item.use_regex !== false) {
      throw new Error(`Unsupported pre-tokenizer component in ${TOKENIZER_PATH}`);
    }
  }
  return splits;
}

const TOKENIZER_SPLITS = loadPreTokenizerSplits();

function splitIsolated(text: string, pattern: RegExp): string[] {
  const parts: string[] = [];
  let previousEnd = 0;
  for (const match of text.matchAll(pattern)) {
    const start = match.index;
    if (start === undefined) continue;
    if (start > previousEnd) parts.push(text.slice(previousEnd, start));
    if (match[0]) {
      parts.push(match[0]);
      previousEnd = start + match[0].length;
    }
  }
  if (previousEnd < text.length) parts.push(text.slice(previousEnd));
  return parts;
}

function pretokenize(text: string): string[] {
  if (TOKENIZER_SPLITS) {
    return TOKENIZER_SPLITS.reduce(
      (parts, pattern) => parts.flatMap((part) => splitIsolated(part, pattern)),
      [text],
    );
  }
  return Array.from(text.matchAll(new RegExp(GPT2_PRETOKENIZER.source, "gu")), (match) => match[0]);
}

function loadMergeRanks(): Map<string, number> {
  let merges: unknown;
  let sourcePath = MERGES_PATH;
  if (TOKENIZER_JSON) {
    merges = TOKENIZER_JSON.model?.merges;
    if (!Array.isArray(merges)) {
      throw new Error(`Invalid BPE merges in ${TOKENIZER_PATH}`);
    }
    sourcePath = TOKENIZER_PATH;
  } else {
    const lines = fs.readFileSync(MERGES_PATH, "utf-8").split(/\r?\n/);
    if (lines[0] !== "#version: 0.2") {
      throw new Error(`Unsupported BPE merge format in ${MERGES_PATH}`);
    }
    merges = lines.slice(1);
  }

  const ranks = new Map<string, number>();
  for (const [index, entry] of (merges as unknown[]).entries()) {
    let pair: unknown[];
    if (typeof entry === "string") {
      if (!entry) continue;
      pair = entry.trim().split(/\s+/);
    } else if (Array.isArray(entry)) {
      pair = entry;
    } else {
      throw new Error(`Malformed BPE merge on line ${index + 2} of ${sourcePath}`);
    }
    if (pair.length !== 2 || !pair[0] || !pair[1]) {
      throw new Error(`Malformed BPE merge on line ${index + 2} of ${sourcePath}`);
    }
    const [left, right] = pair;
    if (typeof left !== "string" || typeof right !== "string") {
      throw new Error(`Malformed BPE merge on line ${index + 2} of ${sourcePath}`);
    }
    if (!VOCABULARY.has(left + right)) {
      throw new Error(`BPE merge result is missing from the vocabulary on line ${index + 2} of ${sourcePath}`);
    }
    const key = `${left}\u0000${right}`;
    if (ranks.has(key)) {
      throw new Error(`Duplicate BPE merge on line ${index + 2} of ${sourcePath}`);
    }
    ranks.set(key, ranks.size);
  }
  return ranks;
}

const MERGE_RANKS = loadMergeRanks();

function encodePiece(piece: string, output: number[]): void {
  const encodedBytes = Array.from(TEXT_ENCODER.encode(piece), (byte) => {
    const encoded = BYTE_ENCODER.get(byte);
    if (!encoded) throw new Error(`No byte-level BPE representation for byte ${byte}`);
    return encoded;
  }).join("");
  let parts = Array.from(encodedBytes);

  while (parts.length > 1) {
    let bestRank = Number.POSITIVE_INFINITY;
    for (let i = 0; i < parts.length - 1; i++) {
      const rank = MERGE_RANKS.get(`${parts[i]}\u0000${parts[i + 1]}`);
      if (rank !== undefined && rank < bestRank) bestRank = rank;
    }
    if (!Number.isFinite(bestRank)) break;

    const merged: string[] = [];
    for (let i = 0; i < parts.length; i++) {
      const rank =
        i < parts.length - 1
          ? MERGE_RANKS.get(`${parts[i]}\u0000${parts[i + 1]}`)
          : undefined;
      if (rank === bestRank) {
        merged.push(parts[i] + parts[i + 1]);
        i++;
      } else {
        merged.push(parts[i]);
      }
    }
    parts = merged;
  }

  for (const part of parts) {
    const id = VOCABULARY.get(part);
    if (id === undefined) throw new Error("BPE tokenizer produced a token missing from its vocabulary");
    output.push(id);
  }
}

export function encodeBpe(text: string): number[] {
  const output: number[] = [];
  const pieces = ADDED_TOKEN_PATTERN ? text.split(ADDED_TOKEN_PATTERN) : [text];

  for (const piece of pieces) {
    if (!piece) continue;
    const addedTokenId = ADDED_TOKENS.get(piece);
    if (addedTokenId !== undefined) {
      output.push(addedTokenId);
      continue;
    }

    for (const pretokenizedPiece of pretokenize(piece)) encodePiece(pretokenizedPiece, output);
  }
  return output;
}

export function tokenizeBpeFeatures(text: string, maxTokens = 256): string[] {
  return encodeBpe(text)
    .slice(0, maxTokens)
    .map((tokenId) => `bpe:${tokenId}`);
}
