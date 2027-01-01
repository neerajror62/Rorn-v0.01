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

export interface SubLlmStepTrace {
  step: number;
  from: string;
  to: string;
  stage: string;
  neuralFocus?: string;
  inputContract: string;
  outputSummary: string;
  passedToNext: string;
}

export interface SubLlmStats {
  id: string;
  role: string;
  parameterCount: number;
  capabilities: string[];
  sampleCount: number;
  epochsCompleted: number;
  trainLoss: number;
  validationAccuracy: number;
  trainTimeMs: number;
}

export interface LlmStatsResponse {
  vocabSize: number;
  embeddingDim: number;
  hiddenDim: number;
  tokenEmbedDim?: number;
  mainParameterCount?: number;
  subLlmTotalParameters?: number;
  totalParameters?: number;
  epochsCompleted?: number;
  trainLoss?: number;
  validationAccuracy?: number;
  intentCount: number;
  passageCount: number;
  markovEdgesCount: number;
  learnedFactsCount: number;
  workingMemoryTurns: number;
  trainTimeMs: number;
  subLlms?: string[];
  subLlmDetails?: SubLlmStats[];
}

export interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  text: string;
  timestamp: string;
  steps?: string[];
  thinking?: string[];
  subLlmTrace?: SubLlmStepTrace[];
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

export interface WorkspaceProjectMeta {
  title?: string;
  kind?: string;
  sourceRepo?: string | null;
  crates?: string[];
  stacks?: string[];
  capabilities?: string[];
}

export interface GeneratedProjectSummary {
  slug: string;
  folders?: string[];
  files: Array<{
    path: string;
    size: number;
  }>;
  updatedAt: string;
  meta?: WorkspaceProjectMeta;
}

export interface RepoAnalysisResult {
  repo: string;
  owner: string;
  name: string;
  url: string;
  defaultBranch: string;
  description: string;
  primaryLanguage: string;
  languages: string[];
  stars: number;
  cargoMembers: string[];
  crateDependencies: string[];
  directories: string[];
  entryFiles: string[];
  hasRustWorkspace: boolean;
  hasDesktopTarget: boolean;
  hasMcpServer: boolean;
  hasAndroidTarget: boolean;
  stacks: string[];
  capabilities: string[];
  readmeSummary: string;
  recommendedLayout: string[];
}

export interface LanguageBreakdownEntry {
  lang: string;
  targetLlm: string;
  files: number;
  lines: number;
  samplesExtracted: number;
}

export interface TrainedSubLlmSummary {
  id: string;
  role: string;
  samplesAdded: number;
  totalSamples: number;
  epochsCompleted: number;
  beforeAccuracy: number;
  validationAccuracy: number;
  trainLoss: number;
  matchedCapabilities: string[];
}

export interface ProjectTrainingReport {
  slug: string;
  filesScanned: number;
  languageBreakdown: LanguageBreakdownEntry[];
  trainedSubLlms: TrainedSubLlmSummary[];
  mainKnowledgeIndexed: boolean;
  totalParameters: number;
  durationMs: number;
}

