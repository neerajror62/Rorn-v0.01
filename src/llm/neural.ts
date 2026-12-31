import fs from "node:fs";
import path from "node:path";
import { AGENT_SKILLS_DIR, DATA_DIR, WORKSPACE_DIR } from "../paths.js";
import {
  buildVocabulary,
  hashTokenIndex,
  stemToken,
  tokenizeNgrams,
  tokenizeWords,
  type Vocabulary,
} from "./tokenizer.js";

export const EMBED_DIM = 512;
export const HIDDEN_DIM = 256;

const LEARNED_STATE_PATH = path.join(WORKSPACE_DIR, "llm-learned.json");

export interface CorpusPassage {
  id: string;
  source: string;
  title: string;
  keywords: string[];
  body: string;
  vector: Float32Array;
  tfMap: Map<string, number>;
  length: number;
}

export interface NeuralPrediction {
  label: string;
  score: number;
  secondLabel: string;
  secondScore: number;
  entropy: number;
  probabilities: Record<string, number>;
  retrieved: Array<{ title: string; source: string; snippet: string; similarity: number }>;
}

export interface LocalModelStats {
  vocabSize: number;
  embeddingDim: number;
  hiddenDim: number;
  intentCount: number;
  passageCount: number;
  classCount: number;
  learnedFactsCount: number;
  reinforcementsCount: number;
  markovEdgesCount: number;
  trainTimeMs: number;
}

interface LearnedPersistence {
  facts: Array<{ title: string; body: string; source?: string }>;
  reinforcements: Array<{ text: string; label: string }>;
}

function normalizeL2(vec: Float32Array): Float32Array {
  let normSq = 0;
  for (let i = 0; i < vec.length; i++) {
    normSq += vec[i] * vec[i];
  }
  const norm = Math.sqrt(normSq);
  if (norm > 1e-8) {
    for (let i = 0; i < vec.length; i++) {
      vec[i] /= norm;
    }
  }
  return vec;
}

function dot(a: Float32Array, b: Float32Array): number {
  let sum = 0;
  for (let i = 0; i < a.length; i++) {
    sum += a[i] * b[i];
  }
  return sum;
}

function gelu(x: number): number {
  const c = 0.7978845608 * (x + 0.044715 * x * x * x);
  return 0.5 * x * (1 + Math.tanh(c));
}

function tokenRoleBoost(tok: string): number {
  if (tok.startsWith("#")) return 0.42;
  if (tok.startsWith("@")) return 0.52;
  if (tok.startsWith("^")) return 1.75;
  if (tok.includes("~")) return 1.1;
  if (tok.includes("_")) return 1.5;
  if (tok.startsWith("$")) return 1.8;
  return 2.3;
}

export class LocalNeuralModel {
  private vocab: Vocabulary;
  private labels: string[] = [];
  private classWeights: Map<string, Float32Array> = new Map();
  // Hidden MLP head: projects 512d dense embedding -> 256d GELU hidden -> class logits
  private mlpW1Sparse: Array<Array<[number, number]>> = [];
  private mlpW2: Map<string, Float32Array> = new Map();
  private passages: CorpusPassage[] = [];
  private avgPassageLen = 1;
  private docFreqWords: Map<string, number> = new Map();
  private markovBigrams: Map<string, Map<string, number>> = new Map();
  private markovTrigrams: Map<string, Map<string, number>> = new Map();
  private learned: LearnedPersistence = { facts: [], reinforcements: [] };
  private stats: LocalModelStats;

  constructor(
    intentsPath = path.join(DATA_DIR, "intents.json"),
    skillsDir = AGENT_SKILLS_DIR,
    learnedPath = LEARNED_STATE_PATH
  ) {
    const startMs = Date.now();
    const intentsRaw = fs.existsSync(intentsPath)
      ? (JSON.parse(fs.readFileSync(intentsPath, "utf-8")) as Record<string, string[]>)
      : {};

    if (fs.existsSync(learnedPath)) {
      try {
        const parsed = JSON.parse(fs.readFileSync(learnedPath, "utf-8")) as Partial<LearnedPersistence>;
        if (Array.isArray(parsed.facts)) this.learned.facts = parsed.facts;
        if (Array.isArray(parsed.reinforcements)) this.learned.reinforcements = parsed.reinforcements;
      } catch {
        // ignore corrupted cache
      }
    }

    const rawPassages = this.collectKnowledgeCorpus(skillsDir);
    for (const fact of this.learned.facts) {
      rawPassages.push({
        id: `learned/${fact.title.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`,
        source: fact.source ?? "learned-memory",
        title: fact.title,
        keywords: tokenizeWords(fact.title),
        body: fact.body,
      });
    }

    const allTexts: string[] = [];
    let intentCount = 0;
    for (const lines of Object.values(intentsRaw)) {
      for (const line of lines) {
        allTexts.push(line);
        intentCount++;
      }
    }
    for (const p of rawPassages) {
      allTexts.push(`${p.title} ${p.keywords.join(" ")} ${p.body.slice(0, 700)}`);
    }

    this.vocab = buildVocabulary(allTexts, 40000);
    this.labels = Object.keys(intentsRaw);

    // 1. Initialize exact-vocabulary sparse linear classifier weights
    for (const label of this.labels) {
      const weights = new Float32Array(this.vocab.size);
      const lines = intentsRaw[label] ?? [];
      for (const line of lines) {
        for (const tok of tokenizeNgrams(line)) {
          const id = this.vocab.tokenToId.get(tok);
          if (id === undefined) continue;
          weights[id] += this.vocab.idf[id] * tokenRoleBoost(tok);
        }
      }
      normalizeL2(weights);
      this.classWeights.set(label, weights);
    }

    // 2. Initialize deterministic 512 -> 256 sparse Rademacher hidden projection + output head
    for (let h = 0; h < HIDDEN_DIM; h++) {
      const sparseRow: Array<[number, number]> = [];
      for (let d = 0; d < EMBED_DIM; d++) {
        const seed = Math.imul(h + 1, 2654435761) ^ Math.imul(d + 1, 2246822519);
        if ((seed & 7) === 0) {
          sparseRow.push([d, (seed & 8) === 0 ? 0.22 : -0.22]);
        }
      }
      this.mlpW1Sparse.push(sparseRow);
    }
    for (const label of this.labels) {
      this.mlpW2.set(label, new Float32Array(HIDDEN_DIM));
    }

    // 3. Full balanced training across all intent examples (4 cosine-annealed passes)
    const maxLen = Math.max(1, ...this.labels.map((l) => (intentsRaw[l] ?? []).length));
    const samplesPerEpoch = Math.min(2600, maxLen);
    const epochs = 4;
    const cachedFeatures = new Map<string, { sparseVec: Array<[number, number]>; hidden: Float32Array }>();

    for (let epoch = 0; epoch < epochs; epoch++) {
      const lrSparse = 0.08 * (1 - epoch / (epochs + 1));
      const lrMlp = 0.05 * (1 - epoch / (epochs + 1));
      const stride = Math.max(1, Math.floor(maxLen / samplesPerEpoch));

      for (let step = 0; step < samplesPerEpoch; step++) {
        for (const label of this.labels) {
          const lines = intentsRaw[label];
          if (!lines || lines.length === 0) continue;
          const idx = (step * stride + epoch * 97) % lines.length;
          const sample = lines[idx];
          let feat = cachedFeatures.get(sample);
          if (!feat) {
            feat = {
              sparseVec: this.sparseEmbed(sample),
              hidden: this.forwardHidden(this.embed(sample)),
            };
            cachedFeatures.set(sample, feat);
          }
          this.trainStepFeatures(feat.sparseVec, feat.hidden, label, lrSparse, lrMlp);
        }
      }

      for (const w of this.classWeights.values()) normalizeL2(w);
      for (const w2 of this.mlpW2.values()) normalizeL2(w2);
    }
    cachedFeatures.clear();

    // Replay user reinforcements at higher weight
    for (const r of this.learned.reinforcements) {
      for (let k = 0; k < 3; k++) {
        this.trainStep(r.text, r.label, 0.14, 0.09);
      }
    }
    for (const w of this.classWeights.values()) normalizeL2(w);
    for (const w2 of this.mlpW2.values()) normalizeL2(w2);

    // 4. Index granular corpus passages for multi-head BM25 + 512d dense semantic retrieval
    let totalLen = 0;
    for (const p of rawPassages) {
      const combined = `${p.title} ${p.keywords.join(" ")} ${p.body.slice(0, 900)}`;
      const vector = this.embed(combined);
      const words = tokenizeWords(combined);
      const tfMap = new Map<string, number>();
      const uniqueWords = new Set<string>();
      for (const w of words) {
        tfMap.set(w, (tfMap.get(w) ?? 0) + 1);
        uniqueWords.add(w);
        const st = stemToken(w);
        if (st !== w) {
          tfMap.set(st, (tfMap.get(st) ?? 0) + 0.7);
          uniqueWords.add(st);
        }
      }
      for (const u of uniqueWords) {
        this.docFreqWords.set(u, (this.docFreqWords.get(u) ?? 0) + 1);
      }
      totalLen += words.length;
      this.passages.push({ ...p, vector, tfMap, length: Math.max(1, words.length) });
      this.trainMarkov(p.body);
    }
    this.avgPassageLen = Math.max(1, totalLen / Math.max(1, this.passages.length));

    let markovEdgesCount = 0;
    for (const edges of this.markovBigrams.values()) markovEdgesCount += edges.size;

    this.stats = {
      vocabSize: this.vocab.size,
      embeddingDim: EMBED_DIM,
      hiddenDim: HIDDEN_DIM,
      intentCount,
      passageCount: this.passages.length,
      classCount: this.labels.length,
      learnedFactsCount: this.learned.facts.length,
      reinforcementsCount: this.learned.reinforcements.length,
      markovEdgesCount,
      trainTimeMs: Date.now() - startMs,
    };
  }

  private trainStep(sample: string, targetLabel: string, lrSparse: number, lrMlp: number): void {
    const sparseVec = this.sparseEmbed(sample);
    const denseVec = this.embed(sample);
    const hidden = this.forwardHidden(denseVec);
    this.trainStepFeatures(sparseVec, hidden, targetLabel, lrSparse, lrMlp);
  }

  private trainStepFeatures(
    sparseVec: Array<[number, number]>,
    hidden: Float32Array,
    targetLabel: string,
    lrSparse: number,
    lrMlp: number
  ): void {
    const ownSparse = this.classWeights.get(targetLabel);
    const ownMlp = this.mlpW2.get(targetLabel);
    if (!ownSparse || !ownMlp) return;

    let ownScore = 0;
    for (const [id, val] of sparseVec) ownScore += val * ownSparse[id];
    ownScore += 0.35 * dot(hidden, ownMlp);

    let bestRivalLabel = "";
    let bestRivalScore = -Infinity;
    for (const other of this.labels) {
      if (other === targetLabel) continue;
      const w = this.classWeights.get(other)!;
      const w2 = this.mlpW2.get(other)!;
      let s = 0;
      for (const [id, val] of sparseVec) s += val * w[id];
      s += 0.35 * dot(hidden, w2);
      if (s > bestRivalScore) {
        bestRivalScore = s;
        bestRivalLabel = other;
      }
    }

    if (ownScore - bestRivalScore < 0.22 && bestRivalLabel) {
      const rivalSparse = this.classWeights.get(bestRivalLabel)!;
      const rivalMlp = this.mlpW2.get(bestRivalLabel)!;
      for (const [id, val] of sparseVec) {
        ownSparse[id] += lrSparse * val;
        rivalSparse[id] -= lrSparse * 0.85 * val;
      }
      for (let h = 0; h < HIDDEN_DIM; h++) {
        const hv = hidden[h];
        if (hv === 0) continue;
        ownMlp[h] += lrMlp * hv;
        rivalMlp[h] -= lrMlp * 0.8 * hv;
      }
    }
  }

  private forwardHidden(denseVec: Float32Array): Float32Array {
    const hidden = new Float32Array(HIDDEN_DIM);
    for (let h = 0; h < HIDDEN_DIM; h++) {
      let sum = 0;
      for (const [d, w] of this.mlpW1Sparse[h]) {
        sum += w * denseVec[d];
      }
      hidden[h] = gelu(sum);
    }
    return normalizeL2(hidden);
  }

  private sparseEmbed(text: string): Array<[number, number]> {
    const counts = new Map<number, number>();
    for (const tok of tokenizeNgrams(text)) {
      const id = this.vocab.tokenToId.get(tok);
      if (id === undefined) continue;
      counts.set(id, (counts.get(id) ?? 0) + this.vocab.idf[id] * tokenRoleBoost(tok));
    }
    let normSq = 0;
    for (const v of counts.values()) normSq += v * v;
    const norm = Math.sqrt(normSq);
    const out: Array<[number, number]> = [];
    if (norm > 1e-8) {
      for (const [id, v] of counts.entries()) {
        out.push([id, v / norm]);
      }
    }
    return out;
  }

  private collectKnowledgeCorpus(skillsDir: string): Array<Omit<CorpusPassage, "vector" | "tfMap" | "length">> {
    const out: Array<Omit<CorpusPassage, "vector" | "tfMap" | "length">> = [];
    if (!fs.existsSync(skillsDir)) return out;

    const walk = (dir: string, skillName: string) => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) {
          walk(full, skillName);
        } else if (entry.isFile() && entry.name.endsWith(".md")) {
          const raw = fs.readFileSync(full, "utf-8").trim();
          if (!raw) continue;
          const lines = raw.split(/\r?\n/);
          const first = lines[0] ?? "";
          const keywords = first.startsWith("keywords:") || first.startsWith("KEYS:")
            ? first.split(/\s+/).slice(1)
            : [];
          const body = keywords.length > 0 ? lines.slice(1).join("\n").trim() : raw;
          const baseTitle = entry.name.replace(/\.md$/, "").replace(/[-_]+/g, " ");
          const sections = body.split(/\n(?=##?\s+)|\n---\n/).filter((s) => s.trim().length > 20);
          if (sections.length <= 1) {
            out.push({
              id: `${skillName}/${entry.name}`,
              source: skillName,
              title: baseTitle,
              keywords,
              body: body.slice(0, 2200),
            });
          } else {
            sections.forEach((sec, idx) => {
              const heading = sec.match(/^##?\s+([^\n]+)/)?.[1]?.trim();
              out.push({
                id: `${skillName}/${entry.name}#${idx}`,
                source: skillName,
                title: heading ? `${baseTitle} — ${heading}` : baseTitle,
                keywords,
                body: sec.trim().slice(0, 1800),
              });
            });
          }
        } else if (entry.isFile() && entry.name === "skills.txt") {
          const lines = fs
            .readFileSync(full, "utf-8")
            .split(/\r?\n/)
            .filter((l) => l.includes(" :: "));
          // Sliding 8-line windows with stride 6 for crisp semantic pattern matching
          const chunkSize = 8;
          const step = 6;
          for (let i = 0; i < lines.length; i += step) {
            const slice = lines.slice(i, i + chunkSize);
            if (slice.length === 0) break;
            out.push({
              id: `${skillName}/skills-${i}`,
              source: skillName,
              title: `${skillName} patterns (${i + 1}-${i + slice.length})`,
              keywords: [skillName],
              body: slice.join("\n"),
            });
          }
        }
      }
    };

    for (const dirEntry of fs.readdirSync(skillsDir, { withFileTypes: true })) {
      if (!dirEntry.isDirectory()) continue;
      walk(path.join(skillsDir, dirEntry.name), dirEntry.name);
    }

    return out;
  }

  private trainMarkov(text: string): void {
    const words = tokenizeWords(text).slice(0, 320);
    for (let i = 0; i < words.length - 1; i++) {
      const cur = words[i];
      const next = words[i + 1];
      let edges = this.markovBigrams.get(cur);
      if (!edges) {
        edges = new Map();
        this.markovBigrams.set(cur, edges);
      }
      edges.set(next, (edges.get(next) ?? 0) + 1);

      if (i < words.length - 2) {
        const triKey = `${cur} ${next}`;
        const after = words[i + 2];
        let triEdges = this.markovTrigrams.get(triKey);
        if (!triEdges) {
          triEdges = new Map();
          this.markovTrigrams.set(triKey, triEdges);
        }
        triEdges.set(after, (triEdges.get(after) ?? 0) + 1);
      }
    }
  }

  embed(text: string): Float32Array {
    const vec = new Float32Array(EMBED_DIM);
    for (const tok of tokenizeNgrams(text)) {
      const id = this.vocab.tokenToId.get(tok);
      const idfWeight = id !== undefined ? this.vocab.idf[id] : 0.75;
      const { idx, sign } = hashTokenIndex(tok, EMBED_DIM);
      vec[idx] += sign * idfWeight * tokenRoleBoost(tok);
    }
    return normalizeL2(vec);
  }

  private bm25Score(queryTerms: string[], passage: CorpusPassage): number {
    const k1 = 1.4;
    const b = 0.65;
    const nDocs = Math.max(1, this.passages.length);
    let score = 0;
    for (const term of queryTerms) {
      const tf = passage.tfMap.get(term) ?? 0;
      if (tf <= 0) continue;
      const df = this.docFreqWords.get(term) ?? 1;
      const idf = Math.log((nDocs - df + 0.5) / (df + 0.5) + 1.0);
      const denom = tf + k1 * (1 - b + b * (passage.length / this.avgPassageLen));
      score += idf * ((tf * (k1 + 1)) / denom);
    }
    return Math.min(1.0, score / Math.max(4.0, queryTerms.length * 1.4));
  }

  predict(text: string, topK = 4): NeuralPrediction {
    const qSparse = this.sparseEmbed(text);
    const qDense = this.embed(text);
    const qHidden = this.forwardHidden(qDense);

    const rawSims: Record<string, number> = {};
    for (const label of this.labels) {
      const w = this.classWeights.get(label)!;
      const w2 = this.mlpW2.get(label)!;
      let sparseScore = 0;
      for (const [id, val] of qSparse) sparseScore += val * w[id];
      const mlpScore = dot(qHidden, w2);
      rawSims[label] = sparseScore + 0.35 * mlpScore;
    }

    const temp = 22.0;
    const maxLogit = Math.max(...Object.values(rawSims).map((s) => s * temp));
    let sumExp = 0;
    const exps: Record<string, number> = {};
    for (const [label, sim] of Object.entries(rawSims)) {
      const val = Math.exp(sim * temp - maxLogit);
      exps[label] = val;
      sumExp += val;
    }

    const probabilities: Record<string, number> = {};
    for (const [label, val] of Object.entries(exps)) {
      probabilities[label] = sumExp > 0 ? val / sumExp : 0;
    }

    const sortedProbs = Object.entries(probabilities).sort((a, b) => b[1] - a[1]);
    const bestLabel = sortedProbs[0]?.[0] ?? "other";
    const bestScore = sortedProbs[0]?.[1] ?? 0;
    const secondLabel = sortedProbs[1]?.[0] ?? "other";
    const secondScore = sortedProbs[1]?.[1] ?? 0;

    let entropy = 0;
    for (const p of Object.values(probabilities)) {
      if (p > 1e-9) entropy -= p * Math.log2(p);
    }

    // Multi-Head Hybrid Attention over granular corpus passages (512d dense + BM25 + keyword overlap)
    const rawWords = tokenizeWords(text);
    const queryTerms = Array.from(
      new Set([...rawWords, ...rawWords.map((w) => stemToken(w))])
    );
    const queryWordSet = new Set(rawWords);

    const scoredPassages = this.passages.map((p) => {
      const dense = Math.max(0, dot(qDense, p.vector));
      const bm25 = this.bm25Score(queryTerms, p);
      let kwBonus = 0;
      for (const kw of p.keywords) {
        if (queryWordSet.has(kw.toLowerCase())) kwBonus += 0.14;
      }
      if (queryWordSet.has(p.source.toLowerCase())) kwBonus += 0.1;
      const hybrid = 0.5 * dense + 0.36 * bm25 + Math.min(0.24, kwBonus);
      return { passage: p, score: hybrid };
    });

    scoredPassages.sort((a, b) => b.score - a.score);
    const retrieved = scoredPassages.slice(0, topK).map((item) => ({
      title: item.passage.title,
      source: item.passage.source,
      snippet: item.passage.body.split("\n---\n")[0].trim().slice(0, 720),
      similarity: Number(item.score.toFixed(3)),
    }));

    return {
      label: bestLabel,
      score: bestScore,
      secondLabel,
      secondScore,
      entropy: Number(entropy.toFixed(3)),
      probabilities,
      retrieved,
    };
  }

  reinforce(text: string, label: string): boolean {
    if (!this.classWeights.has(label)) return false;
    for (let i = 0; i < 4; i++) {
      this.trainStep(text, label, 0.14, 0.09);
    }
    for (const w of this.classWeights.values()) normalizeL2(w);
    for (const w2 of this.mlpW2.values()) normalizeL2(w2);

    this.learned.reinforcements.push({ text, label });
    this.stats.reinforcementsCount = this.learned.reinforcements.length;
    this.saveLearnedState();
    return true;
  }

  rememberFact(title: string, body: string, source = "learned-memory"): void {
    const cleanTitle = title.trim();
    const cleanBody = body.trim();
    if (!cleanTitle || !cleanBody) return;

    const combined = `${cleanTitle} ${cleanBody}`;
    const words = tokenizeWords(combined);
    const tfMap = new Map<string, number>();
    for (const w of words) {
      tfMap.set(w, (tfMap.get(w) ?? 0) + 1);
    }
    const passage: CorpusPassage = {
      id: `learned/${cleanTitle.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-${Date.now()}`,
      source,
      title: cleanTitle,
      keywords: words.slice(0, 6),
      body: cleanBody.slice(0, 1800),
      vector: this.embed(combined),
      tfMap,
      length: Math.max(1, words.length),
    };
    this.passages.unshift(passage);
    this.trainMarkov(cleanBody);
    this.learned.facts.push({ title: cleanTitle, body: cleanBody, source });
    this.stats.passageCount = this.passages.length;
    this.stats.learnedFactsCount = this.learned.facts.length;
    this.saveLearnedState();
  }

  private saveLearnedState(): void {
    try {
      fs.mkdirSync(path.dirname(LEARNED_STATE_PATH), { recursive: true });
      fs.writeFileSync(LEARNED_STATE_PATH, JSON.stringify(this.learned, null, 2), "utf-8");
    } catch {
      // ignore read-only disk failure
    }
  }

  synthesizeAnswer(query: string): string | null {
    const pred = this.predict(query, 3);
    const top = pred.retrieved[0];
    if (!top || top.similarity < 0.2) return null;

    const sections = [
      `Self-LLM Knowledge Synthesis (${top.source} · ${top.title} · match ${Math.round(top.similarity * 100)}%):\n${top.snippet}`,
    ];
    for (let i = 1; i < pred.retrieved.length; i++) {
      const alt = pred.retrieved[i];
      if (alt.similarity >= 0.24 && alt.source !== top.source) {
        sections.push(
          `\nRelated (${alt.source} · ${alt.title}):\n${alt.snippet.slice(0, 320)}`
        );
        break;
      }
    }
    return sections.join("\n");
  }

  getStats(): LocalModelStats {
    return { ...this.stats };
  }
}

export const localNeuralModel = new LocalNeuralModel();
