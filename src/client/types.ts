export type ThemeMode = "dark" | "light";

export type RouteOverride =
  | "auto"
  | "code_analyzer"
  | "knowledge_lookup"
  | "rust_planner";

export type InputLangPreset = "en" | "hinglish" | "hi";

export type SkillCategory =
  | "code_analyzer"
  | "knowledge_lookup"
  | "rust_planner"
  | "app_builder"
  | "search"
  | "utility"
  | "conversation";

export interface RouteSummary {
  category: SkillCategory;
  target: string;
  reason: string;
  language: "en" | "hinglish" | "hi";
  confidence: number;
}

export interface CreatedProjectMeta {
  slug: string;
  title: string;
  language: string;
  files: string[];
}

export interface ExtractedField {
  name: string;
  kotlinType: string;
  javaType: string;
}

export interface ExtractedAppSpec {
  packageName?: string;
  appName?: string;
  screens?: string[];
  functions: string[];
  fields: ExtractedField[];
}

export interface LlmStatsResponse {
  vocabSize: number;
  embeddingDim: number;
  hiddenDim: number;
  intentCount: number;
  passageCount: number;
  markovEdgesCount: number;
  learnedFactsCount: number;
  workingMemoryTurns: number;
  trainTimeMs: number;
}

export interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  text: string;
  timestamp: string;
  steps?: string[];
  thinking?: string[];
  extractedSpec?: ExtractedAppSpec;
  route?: RouteSummary;
  createdProject?: CreatedProjectMeta;
  error?: boolean;
}

export interface SkillSetInfo {
  id: string;
  hasSkillsTxt: boolean;
  hasBasics: boolean;
  sampleCount: number;
}

export interface SkillCatalogResponse {
  skillSets: SkillSetInfo[];
  loaded: string[];
  settings: {
    auto_online: boolean;
  };
}

export interface GeneratedProjectSummary {
  slug: string;
  files: Array<{
    path: string;
    size: number;
  }>;
  updatedAt: string;
}
