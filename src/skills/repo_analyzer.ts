export interface RawGithubRepoPayload {
  owner: string;
  name: string;
  description: string;
  defaultBranch: string;
  primaryLanguage: string;
  stars: number;
  url: string;
  treePaths: string[];
  cargoToml?: string;
  packageJson?: string;
  settingsGradle?: string;
  readme?: string;
  licenseSpdxId?: string | null;
  treeSha?: string;
}

export interface RepoAnalysis {
  repo: string;
  owner: string;
  name: string;
  url: string;
  defaultBranch: string;
  description: string;
  primaryLanguage: string;
  licenseSpdxId: string | null;
  treeSha: string;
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

export interface GithubRepoTrainingData {
  analysis: RepoAnalysis;
  files: Array<{ relativePath: string; content: string }>;
  repositoryFileCount: number;
  skippedFiles: number;
  licenseSpdxId: string;
  revision: string;
}

const PERMISSIVE_LICENSES = new Set([
  "0BSD",
  "Apache-2.0",
  "BSD-2-Clause",
  "BSD-3-Clause",
  "CC0-1.0",
  "ISC",
  "MIT",
  "Unlicense",
]);
const MAX_TRAINING_FILES = 48;
const MAX_TRAINING_FILE_BYTES = 48 * 1024;
const MAX_TRAINING_TOTAL_BYTES = 1024 * 1024;
const SENSITIVE_PATH =
  /(?:^|\/)(?:\.env(?:\.[^/]*)?|[^/]*(?:secret|credential|private[-_]?key)[^/]*|id_rsa|id_ed25519)$/i;
const SENSITIVE_CONTENT =
  /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----|(?:gh[pousr]_[A-Za-z0-9]{20,}|AIza[A-Za-z0-9_-]{30,})|(?:api[_-]?key|client[_-]?secret|password|access[_-]?token)\s*[:=]\s*["'][^"'\r\n]{8,}/i;

export function isPermissivelyLicensed(spdxId: string | null | undefined): boolean {
  return spdxId !== null && spdxId !== undefined && PERMISSIVE_LICENSES.has(spdxId);
}

export function selectGithubTrainingPaths(
  files: Array<{ path: string; size?: number }>,
  primaryLanguage = ""
): string[] {
  const candidates = files
    .filter(({ path: filePath, size }) => {
      const normalized = filePath.replaceAll("\\", "/");
      if (
        !normalized ||
        normalized.startsWith("/") ||
        normalized.split("/").some((part) =>
          ["..", ".git", "node_modules", "target", "vendor", "dist", "build", "generated"].includes(
            part.toLowerCase()
          )
        ) ||
        SENSITIVE_PATH.test(normalized) ||
        (size !== undefined && size > MAX_TRAINING_FILE_BYTES)
      ) {
        return false;
      }
      const basename = normalized.split("/").at(-1) ?? "";
      return (
        /^(?:license|copying|notice)(?:[-.].*)?$/i.test(basename) ||
        /\.(?:rs|kt|kts|java|cpp|cc|cxx|h|hpp|xml|md|toml|json|ya?ml|gradle|properties|ts|tsx|js|jsx|py|sh|swift)$/i.test(
          normalized
        )
      );
    })
    .sort((a, b) => a.path.localeCompare(b.path));

  const workflows = candidates.filter(({ path: filePath }) => /^\.github\/workflows\//i.test(filePath));
  const essentialFiles = candidates.filter(({ path: filePath }) =>
    /^(?:readme(?:\.[^/]*)?|license(?:[-.][^/]*)?|copying(?:[-.][^/]*)?|notice(?:[-.][^/]*)?|Cargo\.toml|package\.json|settings\.gradle(?:\.kts)?|CMakeLists\.txt)$/i.test(
      filePath
    )
  );
  const selected = [...workflows.slice(0, 8), ...essentialFiles].slice(0, MAX_TRAINING_FILES);
  const selectedPaths = new Set(selected.map(({ path: filePath }) => filePath));
  const groups = new Map<string, typeof candidates>();
  for (const candidate of candidates) {
    if (selectedPaths.has(candidate.path)) continue;
    const filePath = candidate.path.toLowerCase();
    const group = filePath.endsWith(".rs") || filePath.endsWith("/cargo.toml")
      ? "rust"
      : filePath.endsWith(".kt") || filePath.endsWith(".kts")
        ? "kotlin"
        : filePath.endsWith(".xml")
          ? "xml"
          : filePath.endsWith(".java") || filePath.endsWith(".gradle")
            ? "java"
            : /\.(?:cpp|cc|cxx|h|hpp)$/.test(filePath)
              ? "cpp"
              : "other";
    const groupFiles = groups.get(group) ?? [];
    groupFiles.push(candidate);
    groups.set(group, groupFiles);
  }

  const groupOrder = ["rust", "kotlin", "xml", "java", "cpp", "other"];
  const primaryGroup = primaryLanguage.toLowerCase().includes("rust")
    ? "rust"
    : primaryLanguage.toLowerCase().includes("kotlin")
      ? "kotlin"
      : primaryLanguage.toLowerCase().includes("xml")
        ? "xml"
        : primaryLanguage.toLowerCase().includes("java")
          ? "java"
          : primaryLanguage.toLowerCase().includes("c++")
            ? "cpp"
            : "other";
  const primaryIndex = groupOrder.indexOf(primaryGroup);
  const orderedGroups = [
    ...groupOrder.slice(primaryIndex),
    ...groupOrder.slice(0, primaryIndex),
  ].filter((group) => groups.has(group));
  for (let index = 0; selected.length < MAX_TRAINING_FILES && orderedGroups.length > 0; index++) {
    const group = orderedGroups[index % Math.max(1, orderedGroups.length)];
    const groupFiles = groups.get(group);
    const candidate = groupFiles?.shift();
    if (candidate) {
      selected.push(candidate);
    } else if (orderedGroups.every((key) => (groups.get(key)?.length ?? 0) === 0)) {
      break;
    }
  }
  return selected.map(({ path: filePath }) => filePath);
}

const NON_REPO_SLASH_PAIRS = new Set([
  "android/kotlin",
  "kotlin/java",
  "kotlin/rust",
  "rust/xml",
  "kotlin/xml",
  "rust/cpp",
  "c++/cpp",
  "c++/ndk",
  "jni/ndk",
  "input/output",
  "read/write",
  "dark/light",
  "in/out",
  "yes/no",
  "on/off",
  "ui/ux",
  "ci/cd",
  "and/or",
  "src/main",
  "app/src",
  "crates/core",
  "mac/windows",
  "windows/linux",
  "ios/android",
  "http/https",
]);

const REPO_SEGMENT_RE = /^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,38}$/;
const REPO_NAME_RE = /^[a-zA-Z0-9_.-]{1,100}$/;

function isValidRepoPair(owner: string, name: string): boolean {
  const cleanName = name.replace(/\.git$/i, "");
  if (!REPO_SEGMENT_RE.test(owner) || !REPO_NAME_RE.test(cleanName)) return false;
  const pair = `${owner}/${cleanName}`.toLowerCase();
  if (NON_REPO_SLASH_PAIRS.has(pair)) return false;
  if (owner.toLowerCase() === "http" || owner.toLowerCase() === "https") return false;
  return true;
}

/**
 * Strictly extracts a public GitHub `owner/repo` identifier from either a direct
 * `owner/repo` string, a `github.com/owner/repo` URL, or a natural-language prompt.
 */
export function parseRepoIdentifier(input: string): string | null {
  const trimmed = input.trim();
  if (!trimmed) return null;

  const urlMatch = trimmed.match(
    /(?:https?:\/\/)?(?:www\.)?github\.com\/([a-zA-Z0-9][a-zA-Z0-9_.-]{0,38})\/([a-zA-Z0-9_.-]{1,100})(?:\.git)?(?:[/?#]|$)/i
  );
  if (urlMatch) {
    const owner = urlMatch[1];
    const name = urlMatch[2].replace(/\.git$/i, "");
    return isValidRepoPair(owner, name) ? `${owner}/${name}` : null;
  }

  // Exact `owner/repo` input
  const exactMatch = trimmed.match(/^([a-zA-Z0-9][a-zA-Z0-9_.-]{0,38})\/([a-zA-Z0-9_.-]{1,100})(?:\.git)?$/);
  if (exactMatch) {
    const owner = exactMatch[1];
    const name = exactMatch[2].replace(/\.git$/i, "");
    return isValidRepoPair(owner, name) ? `${owner}/${name}` : null;
  }

  // Inside a prompt: look for `owner/repo` alongside repo/check/analyze/clone/like context OR digits/hyphens
  const inlineMatches = trimmed.matchAll(
    /(?:^|\s|["'`(])([a-zA-Z0-9][a-zA-Z0-9_.-]{0,38})\/([a-zA-Z0-9_.-]{1,100})(?=$|\s|["'`),.!?:;])/g
  );
  const hasRepoContext =
    /\b(repo|github|check|analyze|analyse|inspect|clone|jaisa|jessa|tarah|like|from|uske)\b/i.test(
      trimmed
    );

  for (const m of inlineMatches) {
    const owner = m[1];
    const name = m[2].replace(/\.git$/i, "");
    if (!isValidRepoPair(owner, name)) continue;
    const looksDistinctive = /\d|-|_/.test(owner) || /-/.test(name);
    if (hasRepoContext || looksDistinctive) {
      return `${owner}/${name}`;
    }
  }

  return null;
}

export function parseCargoTomlWorkspace(cargoToml: string): {
  members: string[];
  dependencies: string[];
} {
  const members: string[] = [];
  const dependencies = new Set<string>();

  const membersMatch = cargoToml.match(/members\s*=\s*\[([\s\S]*?)\]/);
  if (membersMatch) {
    const items = membersMatch[1].matchAll(/["']([^"']+)["']/g);
    for (const item of items) {
      const m = item[1].trim();
      if (m) members.push(m);
    }
  }

  const lines = cargoToml.split(/\r?\n/);
  let inDeps = false;
  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    if (line.startsWith("[")) {
      inDeps =
        /^\[workspace\.dependencies\]/i.test(line) ||
        /^\[dependencies\]/i.test(line) ||
        /^\[dev-dependencies\]/i.test(line);
      continue;
    }
    if (inDeps) {
      const eqIdx = line.indexOf("=");
      if (eqIdx > 0) {
        const depName = line.slice(0, eqIdx).trim().replace(/^["']|["']$/g, "");
        if (depName && /^[a-zA-Z0-9_-]+$/.test(depName)) {
          dependencies.add(depName);
        }
      }
    }
  }

  return {
    members,
    dependencies: Array.from(dependencies),
  };
}

function summarizeReadme(readme: string): string {
  if (!readme.trim()) return "";
  const cleaned = readme
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/!\[[^\]]*\]\([^)]*\)/g, " ")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/<[^>]+>/g, " ")
    .split(/\r?\n/)
    .map((line) => line.replace(/^#+\s*/, "").trim())
    .filter((line) => line.length > 20 && !line.startsWith("[!"))
    .slice(0, 4)
    .join(" ");
  return cleaned.length > 360 ? `${cleaned.slice(0, 357).trim()}...` : cleaned;
}

export function buildRepoAnalysisFromRaw(raw: RawGithubRepoPayload): RepoAnalysis {
  const paths = raw.treePaths.filter(Boolean);
  const lowPaths = paths.map((p) => p.toLowerCase());
  const parsedCargo = raw.cargoToml ? parseCargoTomlWorkspace(raw.cargoToml) : { members: [], dependencies: [] };

  // Infer crate directories from Cargo.toml manifests in tree if workspace members use globs or are empty
  const nestedCargoDirs = paths
    .filter((p) => p.endsWith("/Cargo.toml") && p !== "Cargo.toml")
    .map((p) => p.slice(0, -"/Cargo.toml".length));

  const cargoMembers = Array.from(
    new Set([
      ...parsedCargo.members.filter((m) => !m.includes("*")),
      ...nestedCargoDirs,
    ])
  ).slice(0, 24);

  const dirSet = new Set<string>();
  for (const p of paths) {
    const parts = p.split("/");
    if (parts.length >= 2) {
      dirSet.add(parts[0]);
      if (parts.length >= 3 && (parts[0] === "crates" || parts[0] === "apps" || parts[0] === "packages")) {
        dirSet.add(`${parts[0]}/${parts[1]}`);
      }
    }
  }
  const directories = Array.from(dirSet).sort().slice(0, 24);

  const entryCandidates = [
    "Cargo.toml",
    "Cargo.lock",
    "package.json",
    "settings.gradle.kts",
    "settings.gradle",
    "CMakeLists.txt",
    "README.md",
    ...paths.filter(
      (p) =>
        p.endsWith("/Cargo.toml") ||
        p.endsWith("/main.rs") ||
        p.endsWith("/lib.rs") ||
        p.endsWith("MainActivity.kt") ||
        p.endsWith("tauri.conf.json")
    ),
  ];
  const pathSet = new Set(paths);
  const entryFiles = Array.from(new Set(entryCandidates.filter((c) => pathSet.has(c)))).slice(0, 18);

  // Detect languages from file extensions
  const langCounts = new Map<string, number>();
  const bump = (lang: string) => langCounts.set(lang, (langCounts.get(lang) ?? 0) + 1);
  for (const lp of lowPaths) {
    if (lp.endsWith(".rs")) bump("Rust");
    else if (lp.endsWith(".kt") || lp.endsWith(".kts")) bump("Kotlin");
    else if (lp.endsWith(".ts") || lp.endsWith(".tsx")) bump("TypeScript");
    else if (lp.endsWith(".swift")) bump("Swift");
    else if (lp.endsWith(".cpp") || lp.endsWith(".cc") || lp.endsWith(".hpp")) bump("C++");
    else if (lp.endsWith(".xml")) bump("XML");
    else if (lp.endsWith(".py")) bump("Python");
  }
  if (raw.primaryLanguage && !langCounts.has(raw.primaryLanguage)) {
    bump(raw.primaryLanguage);
  }
  const languages = Array.from(langCounts.entries())
    .sort((a, b) => b[1] - a[1])
    .map(([lang]) => lang);

  const combinedText = [
    raw.name,
    raw.description,
    raw.readme ?? "",
    raw.cargoToml ?? "",
    ...paths,
  ]
    .join(" \n ")
    .toLowerCase();

  const hasRustWorkspace = Boolean(raw.cargoToml) || nestedCargoDirs.length > 0 || languages.includes("Rust");
  const hasDesktopTarget =
    /\b(desktop|tauri|egui|eframe|iced|gpui|winit|macos|windows|linux|electron)\b/.test(combinedText) ||
    lowPaths.some((p) => p.includes("desktop") || p.includes("tauri"));
  const hasMcpServer =
    /\bmcp\b|model context protocol/.test(combinedText) ||
    lowPaths.some((p) => p.includes("mcp"));
  const hasAndroidTarget =
    lowPaths.some((p) => p.includes("android") || p.endsWith(".kt") || p.endsWith("androidmanifest.xml")) ||
    Boolean(raw.settingsGradle);

  const stacks: string[] = [];
  if (hasRustWorkspace) stacks.push(cargoMembers.length > 1 ? "Multi-Crate Rust Cargo Workspace" : "Rust Crate");
  if (hasDesktopTarget) stacks.push("Native Desktop App");
  if (hasMcpServer) stacks.push("MCP Server");
  if (hasAndroidTarget) stacks.push("Android / Kotlin Bridge");
  if (languages.includes("TypeScript")) stacks.push("TypeScript UI");
  if (languages.includes("Swift")) stacks.push("macOS / iOS Target");
  if (stacks.length === 0 && raw.primaryLanguage) stacks.push(raw.primaryLanguage);

  const capabilities: string[] = [];
  if (/\b(video|timeline|clip|ffmpeg|frame|render|export|track)\b/.test(combinedText)) capabilities.push("video-timeline");
  if (/\b(audio|waveform|dsp|pcm|mixer)\b/.test(combinedText)) capabilities.push("audio-dsp");
  if (hasMcpServer) capabilities.push("mcp-server");
  if (/\b(ai|agent|llm|natural language|prompt|vision)\b/.test(combinedText)) capabilities.push("natural-language-agent");
  if (/\b(gpu|wgpu|metal|vulkan|shader)\b/.test(combinedText)) capabilities.push("gpu-render");
  if (hasDesktopTarget) capabilities.push("desktop-shell");
  if (hasAndroidTarget) capabilities.push("android-companion");

  // Parse package.json scripts/deps if present
  const extraDeps: string[] = [...parsedCargo.dependencies];
  if (raw.packageJson) {
    try {
      const pkg = JSON.parse(raw.packageJson) as {
        dependencies?: Record<string, string>;
        devDependencies?: Record<string, string>;
      };
      for (const dep of Object.keys(pkg.dependencies ?? {})) {
        extraDeps.push(dep);
      }
      for (const dep of Object.keys(pkg.devDependencies ?? {})) {
        extraDeps.push(dep);
      }
    } catch {
      // ignore invalid package.json
    }
  }

  const recommendedLayout: string[] = [
    "Cargo.toml (workspace root + shared dependencies)",
    `crates/${raw.name.toLowerCase()}-core (domain state, commands & unit tests)`,
    `crates/${raw.name.toLowerCase()}-engine (async tokio execution & pipeline engine)`,
  ];
  if (hasMcpServer) {
    recommendedLayout.push(`crates/${raw.name.toLowerCase()}-mcp (JSON-RPC stdio MCP tool server)`);
  }
  recommendedLayout.push("apps/desktop (native desktop host binary)");
  if (hasAndroidTarget) {
    recommendedLayout.push("apps/android + crates/jni-bridge (Kotlin + Rust JNI + XML companion)");
  }

  return {
    repo: `${raw.owner}/${raw.name}`,
    owner: raw.owner,
    name: raw.name,
    url: raw.url,
    defaultBranch: raw.defaultBranch,
    description: raw.description,
    primaryLanguage: raw.primaryLanguage || languages[0] || "Unknown",
    licenseSpdxId: raw.licenseSpdxId ?? null,
    treeSha: raw.treeSha ?? "",
    languages,
    stars: raw.stars,
    cargoMembers,
    crateDependencies: Array.from(new Set(extraDeps)).slice(0, 24),
    directories,
    entryFiles,
    hasRustWorkspace,
    hasDesktopTarget,
    hasMcpServer,
    hasAndroidTarget,
    stacks,
    capabilities,
    readmeSummary: summarizeReadme(raw.readme ?? ""),
    recommendedLayout,
  };
}

async function fetchGithubJson<T>(url: string, useToken = true): Promise<T> {
  const headers: Record<string, string> = {
    "User-Agent": "MyModel-RepoAnalyzer/1.0",
    Accept: "application/vnd.github+json",
  };
  if (useToken && process.env.GITHUB_TOKEN) {
    headers.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`;
  }
  const resp = await fetch(url, {
    headers,
    signal: AbortSignal.timeout(12000),
  });
  if (!resp.ok) {
    if (resp.status === 404) {
      throw new Error(`Repository not found on GitHub (404)`);
    }
    if (resp.status === 403) {
      throw new Error(`GitHub API rate limit reached (403)`);
    }
    throw new Error(`GitHub API returned HTTP ${resp.status}`);
  }
  return (await resp.json()) as T;
}

async function fetchGithubRawFile(owner: string, repo: string, branch: string, filePath: string): Promise<string | undefined> {
  const safePath = filePath
    .split("/")
    .map((part) => encodeURIComponent(part))
    .join("/");
  const safeBranch = branch.split("/").map(encodeURIComponent).join("/");
  const url = `https://raw.githubusercontent.com/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/${safeBranch}/${safePath}`;
  const resp = await fetch(url, {
    headers: { "User-Agent": "MyModel-RepoAnalyzer/1.0" },
    signal: AbortSignal.timeout(8000),
  });
  if (resp.status === 404) return undefined;
  if (!resp.ok) {
    throw new Error(`GitHub source fetch returned HTTP ${resp.status} for ${filePath}`);
  }
  const text = await resp.text();
  return text.slice(0, 48000);
}

interface GithubRepoSnapshot {
  analysis: RepoAnalysis;
  treeItems: Array<{ path: string; size?: number }>;
  treeTruncated: boolean;
}

async function fetchGithubRepoSnapshot(repoInput: string, useToken: boolean): Promise<GithubRepoSnapshot> {
  const parsed = parseRepoIdentifier(repoInput);
  if (!parsed) {
    throw new Error("Invalid GitHub repository format. Use owner/repo or https://github.com/owner/repo");
  }
  const [owner, name] = parsed.split("/");

  interface RepoMetaResponse {
    name?: string;
    description?: string | null;
    default_branch?: string;
    language?: string | null;
    stargazers_count?: number;
    html_url?: string;
    owner?: { login?: string };
    license?: { spdx_id?: string | null } | null;
  }

  const meta = await fetchGithubJson<RepoMetaResponse>(
    `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(name)}`,
    useToken
  );

  const canonicalOwner = meta.owner?.login ?? owner;
  const canonicalName = meta.name ?? name;
  const defaultBranch = meta.default_branch ?? "main";

  interface TreeResponse {
    sha?: string;
    truncated?: boolean;
    tree?: Array<{ path?: string; type?: string; size?: number }>;
  }

  const treeData = await fetchGithubJson<TreeResponse>(
    `https://api.github.com/repos/${encodeURIComponent(canonicalOwner)}/${encodeURIComponent(canonicalName)}/git/trees/${encodeURIComponent(defaultBranch)}?recursive=1`,
    useToken
  );
  const treeItems = (treeData.tree ?? [])
    .filter((item): item is { path: string; size?: number; type?: string } => item.type === "blob" && typeof item.path === "string")
    .map(({ path: filePath, size }) => ({ path: filePath, size }));
  const treePaths = treeItems.map((item) => item.path).slice(0, 800);

  const treeSet = new Set(treePaths);
  const pickReadme = treePaths.find((p) => /^readme\.md$/i.test(p)) ?? "README.md";
  const shouldFetchPackageJson = treePaths.length === 0 || treeSet.has("package.json");
  const shouldFetchSettingsGradle =
    treePaths.length === 0 || treeSet.has("settings.gradle.kts") || treeSet.has("settings.gradle");
  const gradlePath = treeSet.has("settings.gradle.kts") ? "settings.gradle.kts" : "settings.gradle";

  const [cargoToml, readme, packageJson, settingsGradle] = await Promise.all([
    treePaths.length === 0 || treeSet.has("Cargo.toml")
      ? fetchGithubRawFile(canonicalOwner, canonicalName, defaultBranch, "Cargo.toml")
      : Promise.resolve(undefined),
    fetchGithubRawFile(canonicalOwner, canonicalName, defaultBranch, pickReadme),
    shouldFetchPackageJson
      ? fetchGithubRawFile(canonicalOwner, canonicalName, defaultBranch, "package.json")
      : Promise.resolve(undefined),
    shouldFetchSettingsGradle
      ? fetchGithubRawFile(canonicalOwner, canonicalName, defaultBranch, gradlePath)
      : Promise.resolve(undefined),
  ]);

  return {
    analysis: buildRepoAnalysisFromRaw({
      owner: canonicalOwner,
      name: canonicalName,
      description: meta.description ?? "",
      defaultBranch,
      primaryLanguage: meta.language ?? "",
      stars: meta.stargazers_count ?? 0,
      url: meta.html_url ?? `https://github.com/${canonicalOwner}/${canonicalName}`,
      treePaths,
      cargoToml,
      packageJson,
      settingsGradle,
      readme,
      licenseSpdxId: meta.license?.spdx_id ?? null,
      treeSha: treeData.sha ?? "",
    }),
    treeItems,
    treeTruncated: treeData.truncated ?? false,
  };
}

export async function analyzeGithubRepo(repoInput: string): Promise<RepoAnalysis> {
  return (await fetchGithubRepoSnapshot(repoInput, true)).analysis;
}

async function fetchGithubTrainingFile(
  owner: string,
  repo: string,
  branch: string,
  filePath: string,
  expectedSize: number
): Promise<string | undefined> {
  const safePath = filePath.split("/").map(encodeURIComponent).join("/");
  const safeBranch = branch.split("/").map(encodeURIComponent).join("/");
  const url = `https://raw.githubusercontent.com/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/${safeBranch}/${safePath}`;
  const resp = await fetch(url, {
    headers: { "User-Agent": "MyModel-RepoTrainer/1.0" },
    signal: AbortSignal.timeout(8000),
  });
  if (resp.status === 404) return undefined;
  if (!resp.ok) {
    throw new Error(`GitHub source fetch failed for ${filePath} (HTTP ${resp.status})`);
  }
  const content = await resp.text();
  const actualSize = Buffer.byteLength(content, "utf8");
  if (
    expectedSize > MAX_TRAINING_FILE_BYTES ||
    actualSize > MAX_TRAINING_FILE_BYTES ||
    content.includes("\0") ||
    SENSITIVE_CONTENT.test(content)
  ) {
    return undefined;
  }
  return content;
}

export async function fetchGithubRepoTrainingData(repoInput: string): Promise<GithubRepoTrainingData> {
  const snapshot = await fetchGithubRepoSnapshot(repoInput, false);
  const { analysis, treeItems } = snapshot;
  const licenseSpdxId = analysis.licenseSpdxId;
  if (typeof licenseSpdxId !== "string" || !isPermissivelyLicensed(licenseSpdxId)) {
    throw new Error(
      `Repo license "${analysis.licenseSpdxId ?? "not declared"}" is not on the permissive-license allowlist; training skipped`
    );
  }
  if (snapshot.treeTruncated) {
    throw new Error("GitHub repository tree is truncated; refusing partial training scan");
  }
  if (!analysis.treeSha) {
    throw new Error("GitHub did not provide a tree revision; training skipped");
  }

  const paths = selectGithubTrainingPaths(treeItems, analysis.primaryLanguage);
  const files: GithubRepoTrainingData["files"] = [];
  let totalBytes = 0;
  let skippedFiles = treeItems.length - paths.length;
  for (let i = 0; i < paths.length; i += 4) {
    const batch = paths.slice(i, i + 4);
    const contents = await Promise.all(
      batch.map(async (filePath) => {
        const entry = treeItems.find((item) => item.path === filePath);
        if (!entry || entry.size === undefined) return undefined;
        return fetchGithubTrainingFile(
          analysis.owner,
          analysis.name,
          analysis.defaultBranch,
          filePath,
          entry.size
        );
      })
    );
    for (let j = 0; j < batch.length; j++) {
      const content = contents[j];
      if (content === undefined) {
        skippedFiles++;
        continue;
      }
      const size = Buffer.byteLength(content, "utf8");
      if (totalBytes + size > MAX_TRAINING_TOTAL_BYTES) {
        skippedFiles++;
        continue;
      }
      totalBytes += size;
      files.push({ relativePath: batch[j], content });
    }
  }
  if (files.length === 0) {
    throw new Error("No safe, size-limited source/docs files were available to train on");
  }
  return {
    analysis,
    files,
    repositoryFileCount: treeItems.length,
    skippedFiles,
    licenseSpdxId,
    revision: analysis.treeSha,
  };
}

export function formatRepoAnalysisSummary(analysis: RepoAnalysis): string {
  const lines: string[] = [
    `GitHub Repo Analysis: ${analysis.repo} (${analysis.stars.toLocaleString()} stars | branch: ${analysis.defaultBranch})`,
    `URL: ${analysis.url}`,
  ];
  if (analysis.description) {
    lines.push(`Description: ${analysis.description}`);
  }
  lines.push(`License: ${analysis.licenseSpdxId ?? "not declared"}`);
  lines.push(`Primary Stack: ${analysis.stacks.join(", ") || analysis.primaryLanguage}`);
  lines.push(`Languages: ${analysis.languages.join(", ") || analysis.primaryLanguage}`);
  if (analysis.cargoMembers.length > 0) {
    lines.push(`Cargo Workspace Crates (${analysis.cargoMembers.length}): ${analysis.cargoMembers.join(", ")}`);
  }
  if (analysis.crateDependencies.length > 0) {
    lines.push(`Key Dependencies: ${analysis.crateDependencies.slice(0, 12).join(", ")}`);
  }
  if (analysis.capabilities.length > 0) {
    lines.push(`Detected Capabilities: ${analysis.capabilities.join(", ")}`);
  }
  if (analysis.directories.length > 0) {
    lines.push(`Top Directories: ${analysis.directories.slice(0, 12).join(", ")}`);
  }
  if (analysis.readmeSummary) {
    lines.push(`Overview: ${analysis.readmeSummary}`);
  }
  lines.push(`Recommended Multi-Crate Blueprint:\n${analysis.recommendedLayout.map((l) => `- ${l}`).join("\n")}`);
  return lines.join("\n");
}
