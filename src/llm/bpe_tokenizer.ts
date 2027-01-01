import fs from "node:fs";
import path from "node:path";
import { DATA_DIR } from "../paths.js";

const VOCAB_PATH = path.join(DATA_DIR, "tokenizer", "vocab.json");
const MERGES_PATH = path.join(DATA_DIR, "tokenizer", "merges.txt");
const TOKENIZER_PATH = path.join(DATA_DIR, "tokenizer", "tokenizer.json");
const BYTE_ENCODER = createByteEncoder();
const TEXT_ENCODER = new TextEncoder();
const PRETOKENIZER = /'s|'t|'re|'ve|'m|'ll|'d| ?\p{L}+| ?\p{N}+| ?[^\s\p{L}\p{N}]+|\s+(?!\S)|\s+/gu;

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

function loadVocabulary(): Map<string, number> {
  let parsed: unknown;
  let sourcePath = VOCAB_PATH;
  if (fs.existsSync(TOKENIZER_PATH)) {
    const tokenizer = JSON.parse(fs.readFileSync(TOKENIZER_PATH, "utf-8")) as {
      model?: { type?: string; vocab?: unknown };
    };
    if (tokenizer.model?.type !== "BPE") {
      throw new Error(`Unsupported tokenizer model type in ${TOKENIZER_PATH}`);
    }
    parsed = tokenizer.model.vocab;
    sourcePath = TOKENIZER_PATH;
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
      throw new Error(`Invalid or duplicate token ID in ${VOCAB_PATH}`);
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
    throw new Error(`BPE vocabulary IDs must be contiguous in ${VOCAB_PATH}`);
  }

  return vocabulary;
}

const VOCABULARY = loadVocabulary();
const SPECIAL_TOKENS = Array.from(VOCABULARY.keys())
  .filter((token) => token.startsWith("<") && token.endsWith(">"))
  .sort((a, b) => b.length - a.length);
const SPECIAL_TOKEN_PATTERN =
  SPECIAL_TOKENS.length > 0
    ? new RegExp(`(${SPECIAL_TOKENS.map(escapeRegExp).join("|")})`, "g")
    : null;

function loadMergeRanks(): Map<string, number> {
  let lines: string[];
  let sourcePath = MERGES_PATH;
  if (fs.existsSync(TOKENIZER_PATH)) {
    const tokenizer = JSON.parse(fs.readFileSync(TOKENIZER_PATH, "utf-8")) as {
      model?: { merges?: unknown };
    };
    if (!Array.isArray(tokenizer.model?.merges)) {
      throw new Error(`Invalid BPE merges in ${TOKENIZER_PATH}`);
    }
    lines = tokenizer.model.merges.filter((line): line is string => typeof line === "string");
    sourcePath = TOKENIZER_PATH;
  } else {
    lines = fs.readFileSync(MERGES_PATH, "utf-8").split(/\r?\n/);
    if (lines[0] !== "#version: 0.2") {
      throw new Error(`Unsupported BPE merge format in ${MERGES_PATH}`);
    }
    lines = lines.slice(1);
  }

  const ranks = new Map<string, number>();
  for (const [index, line] of lines.entries()) {
    if (!line) continue;
    const pair = line.trim().split(/\s+/);
    if (pair.length !== 2 || !pair[0] || !pair[1]) {
      throw new Error(`Malformed BPE merge on line ${index + 2} of ${sourcePath}`);
    }
    const [left, right] = pair;
    if (!VOCABULARY.has(left + right)) {
      throw new Error(`BPE merge result is missing from the vocabulary on line ${index + 2} of ${sourcePath}`);
    }
    const key = `${left}\u0000${right}`;
    if (ranks.has(key)) {
      throw new Error(`Duplicate BPE merge on line ${index + 2} of ${MERGES_PATH}`);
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
  const pieces = SPECIAL_TOKEN_PATTERN ? text.split(SPECIAL_TOKEN_PATTERN) : [text];

  for (const piece of pieces) {
    if (!piece) continue;
    const specialId = VOCABULARY.get(piece);
    if (specialId !== undefined && SPECIAL_TOKENS.includes(piece)) {
      output.push(specialId);
      continue;
    }

    const pretokenizer = new RegExp(PRETOKENIZER.source, "gu");
    for (const match of piece.matchAll(pretokenizer)) {
      encodePiece(match[0], output);
    }
  }
  return output;
}

export function tokenizeBpeFeatures(text: string, maxTokens = 256): string[] {
  return encodeBpe(text)
    .slice(0, maxTokens)
    .map((tokenId) => `bpe:${tokenId}`);
}
