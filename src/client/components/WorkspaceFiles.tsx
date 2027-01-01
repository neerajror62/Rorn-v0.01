import {
  Check,
  ChevronDown,
  ChevronRight,
  Code2,
  Copy,
  Cpu,
  Download,
  FileCode2,
  FilePlus,
  FileText,
  Folder,
  FolderGit2,
  FolderOpen,
  FolderPlus,
  GitBranch,
  HardDrive,
  Loader2,
  MessageSquare,
  RefreshCw,
  Save,
  Sparkles,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
  type KeyboardEvent,
} from "react";
import type {
  ChatMessage,
  CreatedProjectMeta,
  GeneratedProjectSummary,
  LlmStatsResponse,
  ProjectTrainingReport,
  RepoAnalysisResult,
} from "../types";
import {
  buildFileTree,
  collectAllFolderPaths,
  collectInitialExpandedFolders,
  detectEditorLanguage,
  type FileTreeNode,
} from "../utils/fileTree";
import { IdeChatPanel } from "./IdeChatPanel";

interface WorkspaceFilesProps {
  projects: GeneratedProjectSummary[];
  selectedSlug: string | null;
  desktopLayout: boolean;
  messages: ChatMessage[];
  isSending: boolean;
  onSelectSlug: (slug: string | null) => void;
  onRefresh: () => void;
  onSend: (text: string) => void;
  onRetry: (text: string) => void;
  onClear: () => void;
  onAppendAssistantMessage: (
    text: string,
    meta?: {
      steps?: string[];
      thinking?: string[];
      createdProject?: CreatedProjectMeta;
    }
  ) => void;
  onStatsUpdated: (stats: LlmStatsResponse) => void;
}

function formatTrainingChatText(report: ProjectTrainingReport, heading: string): string {
  const stackLine =
    report.languageBreakdown.length > 0
      ? report.languageBreakdown.map((l) => `${l.lang} (${l.files} files → ${l.targetLlm})`).join(" | ")
      : "General project files";

  const trainedLines =
    report.trainedSubLlms.length > 0
      ? report.trainedSubLlms
          .map(
            (s) =>
              `- ${s.id}: +${s.samplesAdded} code samples (total ${s.totalSamples}), valAcc=${s.validationAccuracy}%, loss=${s.trainLoss}, focus=[${s.matchedCapabilities.join(", ")}]`
          )
          .join("\n")
      : "- main-llm: General project context indexed.";

  return [
    `${heading}`,
    `Project: ${report.slug} (${report.filesScanned} files scanned in ${report.durationMs}ms)`,
    `Detected Stack: ${stackLine}`,
    `Targeted LLM Training:\n${trainedLines}`,
  ].join("\n\n");
}

interface EditorBuffer {
  savedContent: string;
  draftContent: string;
  isLoading: boolean;
  error: string | null;
}

type AddProjectMode = "github" | "local" | "prompt";

const IGNORED_LOCAL_DIRS = new Set([
  "node_modules",
  ".git",
  "target",
  "build",
  ".gradle",
  ".idea",
  "dist",
  ".next",
  "__pycache__",
]);

const BINARY_EXTENSIONS = new Set([
  ".png", ".jpg", ".jpeg", ".webp", ".gif", ".ico", ".bmp",
  ".mp4", ".mov", ".avi", ".mkv", ".mp3", ".wav", ".ogg",
  ".exe", ".dll", ".so", ".dylib", ".o", ".a", ".class",
  ".jar", ".zip", ".tar", ".gz", ".7z", ".rar", ".wasm",
  ".ttf", ".otf", ".woff", ".woff2", ".pdf", ".apk", ".aab",
]);

function isTextSourceCandidate(relPath: string, byteSize: number): boolean {
  if (byteSize > 256 * 1024) return false;
  const parts = relPath.replaceAll("\\", "/").split("/").filter(Boolean);
  if (parts.some((p) => IGNORED_LOCAL_DIRS.has(p.toLowerCase()))) return false;
  const lower = relPath.toLowerCase();
  const dot = lower.lastIndexOf(".");
  if (dot !== -1 && BINARY_EXTENSIONS.has(lower.slice(dot))) return false;
  return true;
}

function fileIconColor(fileName: string): string {
  const low = fileName.toLowerCase();
  if (low.endsWith(".rs")) return "text-amber-500 dark:text-amber-400";
  if (low.endsWith(".toml")) return "text-sky-500 dark:text-sky-400";
  if (low.endsWith(".kt") || low.endsWith(".kts")) return "text-violet-500 dark:text-violet-400";
  if (low.endsWith(".xml")) return "text-emerald-500 dark:text-emerald-400";
  if (low.endsWith(".json")) return "text-cyan-500 dark:text-cyan-400";
  return "text-slate-400";
}

function getCursorPosition(text: string, selectionStart: number): { line: number; col: number } {
  const before = text.slice(0, Math.max(0, selectionStart));
  const lines = before.split("\n");
  return {
    line: lines.length,
    col: (lines[lines.length - 1]?.length ?? 0) + 1,
  };
}

export function WorkspaceFiles({
  projects,
  selectedSlug,
  desktopLayout,
  messages,
  isSending,
  onSelectSlug,
  onRefresh,
  onSend,
  onRetry,
  onClear,
  onAppendAssistantMessage,
  onStatsUpdated,
}: WorkspaceFilesProps) {
  const activeProject = projects.find((p) => p.slug === selectedSlug) ?? projects[0] ?? null;

  // Android Studio-style folder expansion state
  const [expandedFolders, setExpandedFolders] = useState<Set<string>>(new Set());

  // Open editor tabs & buffers keyed by relative path (scoped per project change)
  const [openTabs, setOpenTabs] = useState<string[]>([]);
  const [activeFile, setActiveFile] = useState<string | null>(null);
  const [buffers, setBuffers] = useState<Record<string, EditorBuffer>>({});
  const [cursorPos, setCursorPos] = useState<{ line: number; col: number }>({ line: 1, col: 1 });
  const [savingFile, setSavingFile] = useState(false);
  const [savedToast, setSavedToast] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [entryCreateKind, setEntryCreateKind] = useState<"file" | "folder" | null>(null);
  const [entryPathInput, setEntryPathInput] = useState("");
  const [entryCreateError, setEntryCreateError] = useState<string | null>(null);
  const [isCreatingEntry, setIsCreatingEntry] = useState(false);

  // Synced IDE Chat & Project Self-Training state
  const [showChat, setShowChat] = useState(true);
  const [isTrainingProject, setIsTrainingProject] = useState(false);

  // Add Project panel state (left sidebar)
  const [showAddPanel, setShowAddPanel] = useState(false);
  const [addMode, setAddMode] = useState<AddProjectMode>("github");
  const [repoInput, setRepoInput] = useState("1mrnewton/cutlass");
  const [includeAndroidBridge, setIncludeAndroidBridge] = useState(false);
  const [analysisResult, setAnalysisResult] = useState<RepoAnalysisResult | null>(null);
  const [customTitle, setCustomTitle] = useState("");
  const [promptInput, setPromptInput] = useState(
    "rust desktop video editor workspace with mcp server banao"
  );
  const [promptKind, setPromptKind] = useState<"rust-workspace" | "auto">("rust-workspace");
  const [localFolderName, setLocalFolderName] = useState("");
  const [localStagedFiles, setLocalStagedFiles] = useState<
    Array<{ relativePath: string; content: string }>
  >([]);
  const [localSkippedCount, setLocalSkippedCount] = useState(0);
  const [isBusy, setIsBusy] = useState(false);
  const [addError, setAddError] = useState<string | null>(null);

  const gutterRef = useRef<HTMLDivElement | null>(null);
  const editorRef = useRef<HTMLTextAreaElement | null>(null);
  const folderInputRef = useRef<HTMLInputElement | null>(null);

  const fileTree = useMemo(
    () => buildFileTree(activeProject?.files ?? [], activeProject?.folders ?? []),
    [activeProject?.files, activeProject?.folders]
  );

  // Reset tabs/buffers & auto-expand tree when active project changes
  const activeProjectSlug = activeProject?.slug ?? null;
  const loadFileIntoBuffer = useCallback(async (slug: string, filePath: string) => {
    setActiveFile(filePath);
    setOpenTabs((prev) => (prev.includes(filePath) ? prev : [...prev, filePath]));
    setCursorPos({ line: 1, col: 1 });
    setBuffers((prev) => ({
      ...prev,
      [filePath]: {
        savedContent: prev[filePath]?.savedContent ?? "",
        draftContent: prev[filePath]?.draftContent ?? "",
        isLoading: true,
        error: null,
      },
    }));

    try {
      const resp = await fetch(
        `/api/generated/file?slug=${encodeURIComponent(slug)}&path=${encodeURIComponent(filePath)}`
      );
      if (!resp.ok) {
        setBuffers((prev) => ({
          ...prev,
          [filePath]: {
            savedContent: "",
            draftContent: "",
            isLoading: false,
            error: "Unable to load file from workspace.",
          },
        }));
        return;
      }
      const data = (await resp.json()) as { content?: string };
      const content = data.content ?? "";
      setBuffers((prev) => ({
        ...prev,
        [filePath]: {
          savedContent: content,
          draftContent: content,
          isLoading: false,
          error: null,
        },
      }));
    } catch {
      setBuffers((prev) => ({
        ...prev,
        [filePath]: {
          savedContent: "",
          draftContent: "",
          isLoading: false,
          error: "Failed to connect to workspace API.",
        },
      }));
    }
  }, []);

  useEffect(() => {
    if (!activeProject) {
      setOpenTabs([]);
      setActiveFile(null);
      setBuffers({});
      setExpandedFolders(new Set());
      return;
    }

    const initialExpanded = collectInitialExpandedFolders(buildFileTree(activeProject.files), 3);
    setExpandedFolders(initialExpanded);
    setOpenTabs([]);
    setBuffers({});
    setSavedToast(null);

    const preferred =
      activeProject.files.find((f) => f.path === "Cargo.toml")?.path ??
      activeProject.files.find((f) => f.path.endsWith("src/main.rs"))?.path ??
      activeProject.files.find((f) => f.path.endsWith("MainActivity.kt"))?.path ??
      activeProject.files.find((f) => f.path.endsWith("MainActivity.java"))?.path ??
      activeProject.files.find((f) => !f.path.startsWith("."))?.path ??
      activeProject.files[0]?.path ??
      null;

    if (preferred) {
      void loadFileIntoBuffer(activeProject.slug, preferred);
    } else {
      setActiveFile(null);
    }
  }, [activeProjectSlug, loadFileIntoBuffer]);

  // If workspace is empty, automatically show Add Project panel so user sees action right away
  const isAddPanelOpen = showAddPanel || projects.length === 0;

  const activeBuffer: EditorBuffer | null = activeFile ? buffers[activeFile] ?? null : null;
  const activeContent = activeBuffer?.draftContent ?? "";
  const isDirty = Boolean(
    activeBuffer && !activeBuffer.isLoading && activeBuffer.draftContent !== activeBuffer.savedContent
  );

  const lineCount = useMemo(() => {
    if (!activeContent) return 1;
    return activeContent.split("\n").length;
  }, [activeContent]);

  const handleToggleFolder = (folderPath: string) => {
    setExpandedFolders((prev) => {
      const next = new Set(prev);
      if (next.has(folderPath)) next.delete(folderPath);
      else next.add(folderPath);
      return next;
    });
  };

  const handleSelectFile = (filePath: string) => {
    if (!activeProject) return;
    if (buffers[filePath] && !buffers[filePath].error) {
      setActiveFile(filePath);
      setOpenTabs((prev) => (prev.includes(filePath) ? prev : [...prev, filePath]));
      setCursorPos({ line: 1, col: 1 });
      return;
    }
    void loadFileIntoBuffer(activeProject.slug, filePath);
  };

  const handleCloseTab = (tabPath: string) => {
    setOpenTabs((prev) => {
      const next = prev.filter((p) => p !== tabPath);
      if (activeFile === tabPath) {
        const idx = prev.indexOf(tabPath);
        const fallback = next[Math.min(idx, next.length - 1)] ?? null;
        setActiveFile(fallback);
      }
      return next;
    });
  };

  const handleSaveActiveFile = useCallback(async () => {
    if (!activeProject || !activeFile || !activeBuffer || savingFile) return;
    setSavingFile(true);
    setSavedToast(null);
    try {
      const resp = await fetch("/api/generated/file", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          slug: activeProject.slug,
          path: activeFile,
          content: activeBuffer.draftContent,
        }),
      });
      if (!resp.ok) {
        setSavedToast("Save failed");
        return;
      }
      setBuffers((prev) => {
        const cur = prev[activeFile];
        if (!cur) return prev;
        return {
          ...prev,
          [activeFile]: { ...cur, savedContent: cur.draftContent },
        };
      });
      setSavedToast("Saved");
      onRefresh();
      setTimeout(() => setSavedToast(null), 1800);
    } catch {
      setSavedToast("Save error");
    } finally {
      setSavingFile(false);
    }
  }, [activeBuffer, activeFile, activeProject, onRefresh, savingFile]);

  const handleEditorChange = (nextValue: string, selectionStart: number) => {
    if (!activeFile) return;
    setBuffers((prev) => {
      const cur = prev[activeFile] ?? {
        savedContent: "",
        draftContent: "",
        isLoading: false,
        error: null,
      };
      return {
        ...prev,
        [activeFile]: { ...cur, draftContent: nextValue },
      };
    });
    setCursorPos(getCursorPosition(nextValue, selectionStart));
  };

  const handleCreateWorkspaceEntry = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!activeProject || !entryCreateKind || !entryPathInput.trim() || isCreatingEntry) return;

    setIsCreatingEntry(true);
    setEntryCreateError(null);
    try {
      const resp = await fetch("/api/generated/entry", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          slug: activeProject.slug,
          path: entryPathInput.trim(),
          kind: entryCreateKind,
        }),
      });
      const data = (await resp.json()) as { path?: string; error?: string };
      if (!resp.ok || !data.path) {
        setEntryCreateError(data.error ?? "Unable to create workspace entry.");
        return;
      }

      const createdPath = data.path;
      const pathParts = createdPath.split("/");
      const folderParts = entryCreateKind === "folder" ? pathParts : pathParts.slice(0, -1);
      const parentFolders = folderParts.map((_, index) => folderParts.slice(0, index + 1).join("/"));
      setExpandedFolders((prev) => new Set([...prev, ...parentFolders]));
      onRefresh();

      if (entryCreateKind === "file") {
        setBuffers((prev) => ({
          ...prev,
          [createdPath]: {
            savedContent: "",
            draftContent: "",
            isLoading: false,
            error: null,
          },
        }));
        setOpenTabs((prev) => (prev.includes(createdPath) ? prev : [...prev, createdPath]));
        setActiveFile(createdPath);
        setCursorPos({ line: 1, col: 1 });
      }

      setEntryCreateKind(null);
      setEntryPathInput("");
    } catch {
      setEntryCreateError("Network error while creating workspace entry.");
    } finally {
      setIsCreatingEntry(false);
    }
  };

  const handleEditorKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
      e.preventDefault();
      void handleSaveActiveFile();
      return;
    }
    if (e.key === "Tab" && activeFile) {
      e.preventDefault();
      const target = e.currentTarget;
      const start = target.selectionStart;
      const end = target.selectionEnd;
      const updated = `${activeContent.slice(0, start)}  ${activeContent.slice(end)}`;
      handleEditorChange(updated, start + 2);
      requestAnimationFrame(() => {
        if (editorRef.current) {
          editorRef.current.selectionStart = start + 2;
          editorRef.current.selectionEnd = start + 2;
        }
      });
    }
  };

  const handleCopy = async () => {
    if (!activeContent) return;
    try {
      await navigator.clipboard.writeText(activeContent);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      // clipboard unavailable
    }
  };

  const handleDownloadFile = () => {
    if (!activeFile || !activeContent) return;
    const filename = activeFile.split("/").pop() ?? "code.txt";
    const blob = new Blob([activeContent], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  };

  const handleDeleteProject = async (slug: string) => {
    try {
      const resp = await fetch(`/api/generated/${encodeURIComponent(slug)}`, {
        method: "DELETE",
      });
      if (resp.ok) {
        if (selectedSlug === slug) onSelectSlug(null);
        onRefresh();
      }
    } catch {
      // ignore
    }
  };

  const handleTrainActiveProject = async () => {
    if (!activeProject || isTrainingProject) return;
    setIsTrainingProject(true);
    setShowChat(true);
    try {
      const resp = await fetch("/api/llm/train-project", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ slug: activeProject.slug, epochs: 2 }),
      });
      const data = (await resp.json()) as {
        trainingReport?: ProjectTrainingReport;
        stats?: LlmStatsResponse;
        error?: string;
      };
      if (!resp.ok || !data.trainingReport) {
        onAppendAssistantMessage(
          data.error ?? `Project ${activeProject.slug} par LLM training nahi ho payi.`
        );
        return;
      }
      if (data.stats) {
        onStatsUpdated(data.stats);
      }
      onAppendAssistantMessage(
        formatTrainingChatText(
          data.trainingReport,
          `Project Analyzed & Sub-LLMs Trained (${activeProject.slug})`
        ),
        {
          steps: [
            "project_trainer",
            ...data.trainingReport.trainedSubLlms.map((s) => s.id),
          ],
          thinking: data.trainingReport.languageBreakdown.map(
            (l) => `${l.lang}: ${l.files} files (${l.lines} lines) → ${l.targetLlm}`
          ),
        }
      );
    } catch {
      onAppendAssistantMessage("Project LLM training ke dauran network error aaya.");
    } finally {
      setIsTrainingProject(false);
    }
  };

  const handleAnalyzeRepo = async (synthesize: boolean) => {
    const trimmed = repoInput.trim();
    if (!trimmed || isBusy) return;
    setIsBusy(true);
    setAddError(null);
    try {
      const resp = await fetch("/api/repo/analyze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          repo: trimmed,
          synthesize,
          includeAndroid: includeAndroidBridge,
        }),
      });
      const data = (await resp.json()) as {
        analysis?: RepoAnalysisResult;
        project?: { slug: string; title?: string; files?: Array<{ relativePath: string }> };
        trainingReport?: ProjectTrainingReport | null;
        stats?: LlmStatsResponse;
        error?: string;
      };
      if (!resp.ok) {
        setAddError(data.error ?? "Failed to analyze GitHub repository.");
        return;
      }
      if (data.analysis) {
        setAnalysisResult(data.analysis);
      }
      if (data.stats) {
        onStatsUpdated(data.stats);
      }
      if (synthesize && data.project?.slug) {
        onSelectSlug(data.project.slug);
        onRefresh();
        setShowAddPanel(false);
        if (data.trainingReport) {
          setShowChat(true);
          onAppendAssistantMessage(
            formatTrainingChatText(
              data.trainingReport,
              `GitHub Project Added & Sub-LLMs Trained (${data.project.slug})`
            ),
            {
              steps: [
                "repo_analyzer",
                "project_trainer",
                ...data.trainingReport.trainedSubLlms.map((s) => s.id),
              ],
              thinking: data.trainingReport.languageBreakdown.map(
                (l) => `${l.lang}: ${l.files} files → ${l.targetLlm}`
              ),
              createdProject: {
                slug: data.project.slug,
                title: data.project.title ?? data.project.slug,
                language: data.analysis?.primaryLanguage ?? "Rust",
                files: (data.project.files ?? []).map((f) => f.relativePath),
              },
            }
          );
        }
      }
    } catch {
      setAddError("Network error while contacting GitHub Repo Analyzer.");
    } finally {
      setIsBusy(false);
    }
  };

  const handleCreateFromPrompt = async () => {
    const trimmed = promptInput.trim();
    if (!trimmed && !customTitle.trim()) {
      setAddError("Enter a project prompt or workspace name.");
      return;
    }
    if (isBusy) return;
    setIsBusy(true);
    setAddError(null);
    try {
      const resp = await fetch("/api/workspace/create", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: promptKind,
          title: customTitle.trim() || undefined,
          prompt: trimmed,
          includeAndroid: includeAndroidBridge,
        }),
      });
      const data = (await resp.json()) as {
        project?: { slug: string; title?: string; files?: Array<{ relativePath: string }> };
        trainingReport?: ProjectTrainingReport | null;
        stats?: LlmStatsResponse;
        error?: string;
      };
      if (!resp.ok || !data.project?.slug) {
        setAddError(data.error ?? "Unable to synthesize workspace.");
        return;
      }
      if (data.stats) {
        onStatsUpdated(data.stats);
      }
      onSelectSlug(data.project.slug);
      onRefresh();
      setShowAddPanel(false);
      if (data.trainingReport) {
        setShowChat(true);
        onAppendAssistantMessage(
          formatTrainingChatText(
            data.trainingReport,
            `Project Created & Sub-LLMs Trained (${data.project.slug})`
          ),
          {
            steps: [
              "workspace_synthesizer",
              "project_trainer",
              ...data.trainingReport.trainedSubLlms.map((s) => s.id),
            ],
            thinking: data.trainingReport.languageBreakdown.map(
              (l) => `${l.lang}: ${l.files} files → ${l.targetLlm}`
            ),
            createdProject: {
              slug: data.project.slug,
              title: data.project.title ?? data.project.slug,
              language: promptKind === "rust-workspace" ? "Rust" : "Multi-LLM",
              files: (data.project.files ?? []).map((f) => f.relativePath),
            },
          }
        );
      }
    } catch {
      setAddError("Failed to synthesize project workspace.");
    } finally {
      setIsBusy(false);
    }
  };

  const handleFolderPicked = async (e: ChangeEvent<HTMLInputElement>) => {
    const fileList = Array.from(e.target.files ?? []);
    e.target.value = "";
    if (fileList.length === 0) return;

    setAddError(null);
    const rawPaths = fileList.map((f) => (f.webkitRelativePath || f.name).replaceAll("\\", "/"));
    const firstSegments = rawPaths
      .map((p) => p.split("/").filter(Boolean)[0] ?? "")
      .filter(Boolean);
    const commonRoot =
      firstSegments.length === fileList.length && new Set(firstSegments).size === 1
        ? firstSegments[0]
        : "";

    const staged: Array<{ relativePath: string; content: string }> = [];
    let skipped = 0;

    for (let i = 0; i < fileList.length; i++) {
      const file = fileList[i];
      let rel = rawPaths[i].replace(/^\/+/, "");
      if (commonRoot && rel.startsWith(`${commonRoot}/`)) {
        rel = rel.slice(commonRoot.length + 1);
      }
      if (!rel || !isTextSourceCandidate(rel, file.size) || staged.length >= 150) {
        skipped++;
        continue;
      }
      try {
        const text = await file.text();
        if (text.includes("\u0000")) {
          skipped++;
          continue;
        }
        staged.push({ relativePath: rel, content: text });
      } catch {
        skipped++;
      }
    }

    if (staged.length === 0) {
      setLocalStagedFiles([]);
      setLocalSkippedCount(skipped);
      setAddError("Selected folder me koi readable source files nahi mili.");
      return;
    }

    setLocalFolderName(commonRoot || `local-project-${staged.length}files`);
    setLocalStagedFiles(staged);
    setLocalSkippedCount(skipped);
  };

  const handleImportLocalFolder = async () => {
    if (localStagedFiles.length === 0 || isBusy) {
      setAddError("Pehle local storage se project folder select karein.");
      return;
    }
    const targetName = localFolderName.trim() || "local-project";
    setIsBusy(true);
    setAddError(null);

    try {
      const resp = await fetch("/api/workspace/import-folder", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          folderName: targetName,
          files: localStagedFiles,
        }),
      });
      const data = (await resp.json()) as {
        project?: { slug: string; title?: string; language?: string; files?: string[] };
        trainingReport?: ProjectTrainingReport | null;
        stats?: LlmStatsResponse;
        error?: string;
      };

      if (!resp.ok || !data.project?.slug) {
        setAddError(data.error ?? "Local project folder import failed.");
        return;
      }

      if (data.stats) {
        onStatsUpdated(data.stats);
      }
      onSelectSlug(data.project.slug);
      onRefresh();
      setShowAddPanel(false);
      setLocalStagedFiles([]);
      setLocalSkippedCount(0);

      if (data.trainingReport) {
        setShowChat(true);
        onAppendAssistantMessage(
          formatTrainingChatText(
            data.trainingReport,
            `Local Folder Added & Sub-LLMs Trained (${data.project.slug})`
          ),
          {
            steps: [
              "local_folder_import",
              "project_trainer",
              ...data.trainingReport.trainedSubLlms.map((s) => s.id),
            ],
            thinking: data.trainingReport.languageBreakdown.map(
              (l) => `${l.lang}: ${l.files} files → ${l.targetLlm}`
            ),
            createdProject: {
              slug: data.project.slug,
              title: data.project.title ?? data.project.slug,
              language: data.project.language ?? "Local",
              files: data.project.files ?? [],
            },
          }
        );
      }
    } catch {
      setAddError("Network error while importing local folder.");
    } finally {
      setIsBusy(false);
    }
  };

  const renderTreeNodes = (nodes: FileTreeNode[], depth = 0) => {
    return nodes.map((node) => {
      const paddingLeft = 10 + depth * 14;
      if (node.kind === "folder") {
        const isExpanded = expandedFolders.has(node.path);
        return (
          <div key={node.path}>
            <button
              type="button"
              onClick={() => handleToggleFolder(node.path)}
              style={{ paddingLeft: `${paddingLeft}px` }}
              className="flex w-full items-center gap-1.5 pr-2.5 py-1.5 text-left text-xs text-slate-700 transition-colors hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-[#172030]"
            >
              {isExpanded ? (
                <ChevronDown className="h-3.5 w-3.5 shrink-0 text-slate-400" />
              ) : (
                <ChevronRight className="h-3.5 w-3.5 shrink-0 text-slate-400" />
              )}
              {isExpanded ? (
                <FolderOpen className="h-3.5 w-3.5 shrink-0 text-amber-500 dark:text-amber-400" />
              ) : (
                <Folder className="h-3.5 w-3.5 shrink-0 text-amber-500 dark:text-amber-400" />
              )}
              <span className="truncate font-mono text-xs">{node.name}</span>
            </button>
            {isExpanded && node.children && node.children.length > 0 && (
              <div>{renderTreeNodes(node.children, depth + 1)}</div>
            )}
          </div>
        );
      }

      const isActive = activeFile === node.path;
      const isTabDirty = Boolean(
        buffers[node.path] && buffers[node.path].draftContent !== buffers[node.path].savedContent
      );
      const isDoc = node.name.endsWith(".md") || node.name.endsWith(".txt");

      return (
        <button
          key={node.path}
          type="button"
          onClick={() => handleSelectFile(node.path)}
          style={{ paddingLeft: `${paddingLeft + 16}px` }}
          className={`flex w-full items-center justify-between gap-2 pr-2.5 py-1.5 text-left text-xs transition-colors ${
            isActive
              ? "bg-blue-50 text-blue-700 font-medium dark:bg-blue-950/60 dark:text-blue-300"
              : "text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-[#172030]"
          }`}
        >
          <span className="flex min-w-0 items-center gap-1.5">
            {isDoc ? (
              <FileText className={`h-3.5 w-3.5 shrink-0 ${fileIconColor(node.name)}`} />
            ) : (
              <FileCode2 className={`h-3.5 w-3.5 shrink-0 ${fileIconColor(node.name)}`} />
            )}
            <span className="truncate font-mono text-xs">
              {node.name}
              {isTabDirty ? " *" : ""}
            </span>
          </span>
          <span className="shrink-0 font-mono text-[10px] text-slate-400 tabular-nums">
            {node.size ?? 0}B
          </span>
        </button>
      );
    });
  };

  return (
    <div className="min-w-0 px-3 py-4 sm:px-6 sm:py-5">
      <div className="mx-auto flex w-full max-w-[1600px] min-w-0 flex-col space-y-5">
        {/* IDE Top Header */}
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <div className="mb-1 flex items-center gap-2 text-xs font-medium uppercase tracking-[0.12em] text-blue-600 dark:text-blue-400">
              <Code2 className="h-3.5 w-3.5" />
              <span>Developer workspace</span>
            </div>
            <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
              Workspace IDE
            </h1>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
              Browse files, edit code, and chat with your project context under{" "}
              <span className="font-mono">workspace/apps/</span>
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={!activeProject || isTrainingProject}
              onClick={() => void handleTrainActiveProject()}
              title="Train the local project capability classifiers; this does not fine-tune a generative model"
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-blue-500/40 bg-blue-50 px-3 text-xs font-medium text-blue-700 transition-colors hover:bg-blue-100 disabled:opacity-45 dark:border-blue-500/40 dark:bg-blue-950/40 dark:text-blue-300 dark:hover:bg-blue-900/50 whitespace-nowrap shrink-0"
            >
              {isTrainingProject ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Cpu className="h-3.5 w-3.5" />
              )}
              <span>{isTrainingProject ? "Training..." : "Train Classifiers"}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setShowAddPanel((prev) => !prev);
                setAddError(null);
              }}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 text-xs font-medium text-white transition-colors hover:bg-blue-700 whitespace-nowrap shrink-0"
            >
              <FolderPlus className="h-3.5 w-3.5" />
              <span>{isAddPanelOpen && projects.length > 0 ? "Close Add Project" : "+ Add Project"}</span>
            </button>
            <button
              type="button"
              onClick={() => setShowChat((prev) => !prev)}
              className={`inline-flex h-9 items-center gap-1.5 rounded-lg border px-3 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                showChat
                  ? "border-blue-500/40 bg-blue-50 text-blue-700 dark:border-blue-500/40 dark:bg-blue-950/40 dark:text-blue-300"
                  : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-800 dark:bg-[#131A26] dark:text-slate-200 dark:hover:bg-slate-800"
              }`}
            >
              <MessageSquare className="h-3.5 w-3.5" />
              <span>{showChat ? "Hide Chat" : "Chat"}</span>
            </button>
            <button
              type="button"
              onClick={onRefresh}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-800 dark:bg-[#131A26] dark:text-slate-200 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              <span>Refresh</span>
            </button>
          </div>
        </div>

        {/* Main 3-Pane IDE Split: Left Project Tree | Center Code Editor | Right Synced Chat */}
        <div
          className={`flex min-w-0 gap-3 ${
            desktopLayout ? "flex-col items-stretch xl:flex-row" : "flex-col items-stretch lg:flex-row"
          }`}
        >
          {/* LEFT SIDEBAR: Add Project + Android Studio Project Tree */}
          <aside
            className={`${
              showChat
                ? desktopLayout
                  ? "h-[360px] w-full shrink-0 xl:h-[720px] xl:w-[250px] 2xl:w-[270px]"
                  : "lg:w-[250px] xl:w-[270px] lg:shrink-0 lg:h-[720px]"
                : desktopLayout
                ? "h-[360px] w-full shrink-0 xl:h-[720px] xl:w-[290px] 2xl:w-[310px]"
                : "lg:w-[290px] xl:w-[310px] lg:shrink-0 lg:h-[720px]"
            } flex min-h-0 min-w-0 flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-[#131A26]`}
          >
            {/* Active Project Selector + Actions */}
            <div className="flex items-center justify-between gap-2 border-b border-slate-200 px-3 py-2.5 dark:border-slate-800">
              <div className="flex min-w-0 flex-1 items-center gap-2">
                <FolderGit2 className="h-4 w-4 shrink-0 text-blue-600 dark:text-blue-400" />
                {projects.length > 0 ? (
                  <select
                    aria-label="Select workspace project"
                    value={activeProject?.slug ?? ""}
                    onChange={(e) => onSelectSlug(e.target.value || null)}
                    className="min-w-0 flex-1 rounded-md border border-slate-200 bg-slate-50 px-2 py-1 font-mono text-xs text-slate-900 focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-[#0D121B] dark:text-slate-100"
                  >
                    {projects.map((p) => (
                      <option key={p.slug} value={p.slug}>
                        {p.slug} ({p.files.length} files)
                      </option>
                    ))}
                  </select>
                ) : (
                  <span className="truncate font-mono text-xs text-slate-500 dark:text-slate-400">
                    No projects yet
                  </span>
                )}
              </div>

              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    setShowAddPanel((prev) => !prev);
                    setAddError(null);
                  }}
                  title="Add Project or GitHub Repo"
                  aria-label="Toggle add project panel"
                  className="rounded-md p-1.5 text-slate-600 transition-colors hover:bg-slate-100 hover:text-blue-600 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-blue-400"
                >
                  <FolderPlus className="h-3.5 w-3.5" />
                </button>
                {activeProject && (
                  <button
                    type="button"
                    onClick={() => handleDeleteProject(activeProject.slug)}
                    title={`Delete ${activeProject.slug}`}
                    aria-label={`Delete project ${activeProject.slug}`}
                    className="rounded-md p-1.5 text-slate-400 transition-colors hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/40 dark:hover:text-red-400"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            </div>

            {/* Inline Add Project / GitHub Repo / Local Folder Panel */}
            {isAddPanelOpen && (
              <div className="border-b border-slate-200 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-[#0D121B]">
                <div className="flex items-center justify-between gap-1.5">
                  <div className="grid flex-1 grid-cols-3 gap-1 rounded-lg bg-slate-200/70 p-0.5 dark:bg-slate-900">
                    <button
                      type="button"
                      onClick={() => {
                        setAddMode("github");
                        setAddError(null);
                      }}
                      className={`inline-flex items-center justify-center gap-1 rounded-md px-1.5 py-1 text-[11px] font-medium transition-colors whitespace-nowrap ${
                        addMode === "github"
                          ? "bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-slate-100"
                          : "text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200"
                      }`}
                    >
                      <GitBranch className="h-3 w-3 shrink-0" />
                      <span>GitHub</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setAddMode("local");
                        setAddError(null);
                      }}
                      className={`inline-flex items-center justify-center gap-1 rounded-md px-1.5 py-1 text-[11px] font-medium transition-colors whitespace-nowrap ${
                        addMode === "local"
                          ? "bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-slate-100"
                          : "text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200"
                      }`}
                    >
                      <HardDrive className="h-3 w-3 shrink-0" />
                      <span>Local</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setAddMode("prompt");
                        setAddError(null);
                      }}
                      className={`inline-flex items-center justify-center gap-1 rounded-md px-1.5 py-1 text-[11px] font-medium transition-colors whitespace-nowrap ${
                        addMode === "prompt"
                          ? "bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-slate-100"
                          : "text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200"
                      }`}
                    >
                      <Sparkles className="h-3 w-3 shrink-0" />
                      <span>Prompt</span>
                    </button>
                  </div>
                  {projects.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setShowAddPanel(false)}
                      aria-label="Close add project panel"
                      className="rounded p-1 text-slate-400 hover:bg-slate-200 dark:hover:bg-slate-800"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>

                {addMode === "github" ? (
                  <div className="mt-2.5 space-y-2.5">
                    <div>
                      <div className="flex items-center justify-between text-[11px] text-slate-600 dark:text-slate-400">
                        <label htmlFor="github-repo-input">Repository (owner/repo or URL)</label>
                        <button
                          type="button"
                          onClick={() => setRepoInput("1mrnewton/cutlass")}
                          className="font-mono text-blue-600 hover:underline dark:text-blue-400"
                        >
                          1mrnewton/cutlass
                        </button>
                      </div>
                      <input
                        id="github-repo-input"
                        type="text"
                        value={repoInput}
                        onChange={(e) => setRepoInput(e.target.value)}
                        placeholder="e.g. 1mrnewton/cutlass"
                        className="mt-1 w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-xs text-slate-900 focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-[#131A26] dark:text-slate-100"
                      />
                    </div>

                    <label className="flex cursor-pointer items-center gap-2 text-[11px] text-slate-700 dark:text-slate-300">
                      <input
                        type="checkbox"
                        checked={includeAndroidBridge}
                        onChange={(e) => setIncludeAndroidBridge(e.target.checked)}
                        className="h-3.5 w-3.5 rounded border-slate-300 accent-blue-600 dark:border-slate-700"
                      />
                      <span>Include Android Kotlin + Rust JNI companion</span>
                    </label>

                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleAnalyzeRepo(false)}
                        className="inline-flex h-8 items-center justify-center gap-1.5 rounded-md border border-slate-300 bg-white px-2.5 text-xs font-medium text-slate-800 transition-colors hover:bg-slate-100 disabled:opacity-50 dark:border-slate-700 dark:bg-[#131A26] dark:text-slate-200 dark:hover:bg-slate-800 whitespace-nowrap"
                      >
                        {isBusy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null}
                        <span>Analyze Repo</span>
                      </button>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleAnalyzeRepo(true)}
                        className="inline-flex h-8 items-center justify-center gap-1.5 rounded-md bg-blue-600 px-2.5 text-xs font-medium text-white transition-colors hover:bg-blue-700 disabled:opacity-50 whitespace-nowrap"
                      >
                        {isBusy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null}
                        <span>Synthesize</span>
                      </button>
                    </div>

                    {analysisResult && (
                      <div className="max-h-40 overflow-y-auto rounded-md border border-slate-200 bg-white p-2.5 text-[11px] dark:border-slate-800 dark:bg-[#131A26]">
                        <div className="flex items-center justify-between gap-2 font-semibold text-slate-900 dark:text-slate-100">
                          <span className="truncate font-mono">{analysisResult.repo}</span>
                          <span className="font-mono text-slate-500 tabular-nums shrink-0">
                            {analysisResult.stars.toLocaleString()}★
                          </span>
                        </div>
                        {analysisResult.description && (
                          <p className="mt-1 text-slate-600 dark:text-slate-400">
                            {analysisResult.description}
                          </p>
                        )}
                        <div className="mt-1.5 space-y-0.5 font-mono text-[10px] text-slate-600 dark:text-slate-400">
                          <div>Stacks: {analysisResult.stacks.join(", ")}</div>
                          {analysisResult.cargoMembers.length > 0 && (
                            <div>Crates: {analysisResult.cargoMembers.join(", ")}</div>
                          )}
                          {analysisResult.crateDependencies.length > 0 && (
                            <div>Deps: {analysisResult.crateDependencies.slice(0, 8).join(", ")}</div>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                ) : addMode === "local" ? (
                  <div className="mt-2.5 space-y-2.5">
                    <input
                      ref={(el) => {
                        folderInputRef.current = el;
                        if (el) {
                          el.setAttribute("webkitdirectory", "");
                          el.setAttribute("directory", "");
                        }
                      }}
                      type="file"
                      multiple
                      aria-label="Local folder file picker"
                      onChange={(e) => void handleFolderPicked(e)}
                      className="sr-only"
                    />
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => folderInputRef.current?.click()}
                      className="inline-flex h-9 w-full items-center justify-center gap-1.5 rounded-md border border-dashed border-slate-300 bg-white px-3 text-xs font-medium text-slate-800 transition-colors hover:border-blue-500 hover:bg-blue-50/40 dark:border-slate-700 dark:bg-[#131A26] dark:text-slate-200 dark:hover:border-blue-500 dark:hover:bg-[#172030]"
                    >
                      <Upload className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" />
                      <span>Choose Project Folder from Storage</span>
                    </button>

                    {localStagedFiles.length > 0 && (
                      <div className="space-y-2 rounded-md border border-slate-200 bg-white p-2.5 text-[11px] dark:border-slate-800 dark:bg-[#131A26]">
                        <div>
                          <label
                            htmlFor="local-folder-name"
                            className="block text-[10px] font-medium text-slate-500 dark:text-slate-400"
                          >
                            Workspace Folder Name
                          </label>
                          <input
                            id="local-folder-name"
                            type="text"
                            value={localFolderName}
                            onChange={(e) => setLocalFolderName(e.target.value)}
                            className="mt-1 w-full rounded border border-slate-300 bg-slate-50 px-2 py-1 font-mono text-xs text-slate-900 focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-[#0D121B] dark:text-slate-100"
                          />
                        </div>
                        <div className="font-mono text-[10px] text-slate-600 dark:text-slate-400 tabular-nums">
                          Ready: {localStagedFiles.length} source files
                          {localSkippedCount > 0 ? ` (${localSkippedCount} binary/build skipped)` : ""}
                        </div>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleImportLocalFolder()}
                          className="inline-flex h-8 w-full items-center justify-center gap-1.5 rounded-md bg-blue-600 px-3 text-xs font-medium text-white transition-colors hover:bg-blue-700 disabled:opacity-50"
                        >
                          {isBusy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <HardDrive className="h-3.5 w-3.5" />}
                          <span>Import &amp; Train LLMs</span>
                        </button>
                      </div>
                    )}
                    <p className="text-[10px] leading-relaxed text-slate-500 dark:text-slate-400">
                      Device storage se folder select karein; Rust, Kotlin, XML, Java, C++ files auto-detect hokar Sub-LLMs ko train karengi.
                    </p>
                  </div>
                ) : (
                  <div className="mt-2.5 space-y-2.5">
                    <div className="grid grid-cols-2 gap-1.5">
                      <input
                        type="text"
                        value={customTitle}
                        onChange={(e) => setCustomTitle(e.target.value)}
                        placeholder="Title (optional)"
                        className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-[#131A26] dark:text-slate-100"
                      />
                      <select
                        aria-label="Workspace template mode"
                        value={promptKind}
                        onChange={(e) =>
                          setPromptKind(e.target.value === "auto" ? "auto" : "rust-workspace")
                        }
                        className="rounded-md border border-slate-300 bg-white px-2 py-1.5 text-xs text-slate-900 focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-[#131A26] dark:text-slate-100"
                      >
                        <option value="rust-workspace">Rust/Desktop Workspace</option>
                        <option value="auto">Android / Multi-LLM</option>
                      </select>
                    </div>
                    <textarea
                      rows={2}
                      value={promptInput}
                      onChange={(e) => setPromptInput(e.target.value)}
                      placeholder="Describe workspace, crates, screens or features..."
                      className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-[#131A26] dark:text-slate-100"
                    />
                    <label className="flex cursor-pointer items-center gap-2 text-[11px] text-slate-700 dark:text-slate-300">
                      <input
                        type="checkbox"
                        checked={includeAndroidBridge}
                        onChange={(e) => setIncludeAndroidBridge(e.target.checked)}
                        className="h-3.5 w-3.5 rounded border-slate-300 accent-blue-600 dark:border-slate-700"
                      />
                      <span>Include Android Kotlin + Rust JNI companion</span>
                    </label>
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => void handleCreateFromPrompt()}
                      className="inline-flex h-8 w-full items-center justify-center gap-1.5 rounded-md bg-blue-600 px-3 text-xs font-medium text-white transition-colors hover:bg-blue-700 disabled:opacity-50"
                    >
                      {isBusy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null}
                      <span>Create Project</span>
                    </button>
                  </div>
                )}

                {addError && (
                  <p className="mt-2 text-[11px] text-red-600 dark:text-red-400">{addError}</p>
                )}
              </div>
            )}

            {/* Android Studio Tree Header Controls */}
            <div className="flex items-center justify-between border-b border-slate-200 px-3 py-2 text-[11px] font-semibold text-slate-500 dark:border-slate-800 dark:text-slate-400">
              <span>
                Project Tree {activeProject ? `(${activeProject.files.length})` : ""}
              </span>
              {activeProject && (
                <div className="flex items-center gap-2 font-normal">
                  <button
                    type="button"
                    onClick={() => {
                      setEntryCreateKind("file");
                      setEntryPathInput("");
                      setEntryCreateError(null);
                    }}
                    title="Create a file in the shared workspace"
                    aria-label="Create file"
                    className="rounded p-1 text-slate-500 transition-colors hover:bg-slate-200 hover:text-blue-600 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-blue-400"
                  >
                    <FilePlus className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setEntryCreateKind("folder");
                      setEntryPathInput("");
                      setEntryCreateError(null);
                    }}
                    title="Create a folder in the shared workspace"
                    aria-label="Create folder"
                    className="rounded p-1 text-slate-500 transition-colors hover:bg-slate-200 hover:text-blue-600 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-blue-400"
                  >
                    <FolderPlus className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setExpandedFolders(new Set(collectAllFolderPaths(fileTree)))}
                    className="hover:text-slate-900 dark:hover:text-slate-200"
                  >
                    Expand
                  </button>
                  <button
                    type="button"
                    onClick={() => setExpandedFolders(new Set())}
                    className="hover:text-slate-900 dark:hover:text-slate-200"
                  >
                    Collapse
                  </button>
                </div>
              )}
            </div>

            {entryCreateKind && activeProject && (
              <form
                onSubmit={(event) => void handleCreateWorkspaceEntry(event)}
                className="space-y-2 border-b border-slate-200 bg-slate-50/80 p-3 dark:border-slate-800 dark:bg-[#0D121B]"
              >
                <label
                  htmlFor="workspace-entry-path"
                  className="block text-[11px] font-medium text-slate-700 dark:text-slate-300"
                >
                  New {entryCreateKind === "file" ? "file" : "folder"} path
                </label>
                <input
                  id="workspace-entry-path"
                  type="text"
                  autoFocus
                  value={entryPathInput}
                  onChange={(event) => setEntryPathInput(event.target.value)}
                  placeholder={entryCreateKind === "file" ? "src/main.rs" : "assets/icons"}
                  className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 font-mono text-xs text-slate-900 outline-none transition-colors focus:border-blue-500 focus:ring-2 focus:ring-blue-500/15 dark:border-slate-700 dark:bg-[#131A26] dark:text-slate-100"
                />
                <p className="text-[10px] leading-relaxed text-slate-500 dark:text-slate-400">
                  Relative to {activeProject.slug}. Missing parent folders are created automatically.
                </p>
                {entryCreateError && (
                  <p className="text-[11px] text-red-600 dark:text-red-400" role="alert">
                    {entryCreateError}
                  </p>
                )}
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setEntryCreateKind(null);
                      setEntryCreateError(null);
                    }}
                    className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-[11px] font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={!entryPathInput.trim() || isCreatingEntry}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-2.5 py-1.5 text-[11px] font-medium text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {isCreatingEntry && <Loader2 className="h-3 w-3 animate-spin" />}
                    Create {entryCreateKind}
                  </button>
                </div>
              </form>
            )}

            {/* Hierarchical Collapsible Folder/File Tree */}
            <div className="min-h-0 flex-1 overflow-y-auto py-1.5">
              {activeProject ? (
                <div>
                  <div className="flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold text-slate-800 dark:text-slate-200">
                    <FolderOpen className="h-3.5 w-3.5 shrink-0 text-blue-600 dark:text-blue-400" />
                    <span className="truncate font-mono">{activeProject.slug}</span>
                    {activeProject.meta?.sourceRepo && (
                      <span className="ml-auto truncate font-mono text-[10px] font-normal text-slate-500 dark:text-slate-400">
                        {activeProject.meta.sourceRepo}
                      </span>
                    )}
                  </div>
                  <div className="mt-0.5">{renderTreeNodes(fileTree, 1)}</div>
                </div>
              ) : (
                <div className="px-4 py-8 text-center text-xs text-slate-500 dark:text-slate-400">
                  Add a GitHub repo or create a project above to browse its directory tree.
                </div>
              )}
            </div>
          </aside>

          {/* CENTER CODE EDITOR */}
          <section
            className={`${
              desktopLayout ? "h-[640px] min-w-0 flex-1 xl:h-[720px]" : "min-h-[540px] min-w-0 flex-1 lg:h-[720px]"
            } flex min-h-0 flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-[#131A26]`}
          >
            {/* Open Editor Tabs Bar */}
            <div className="flex items-center overflow-x-auto border-b border-slate-200 bg-slate-50 dark:border-slate-800 dark:bg-[#0F1520]">
              {openTabs.length === 0 ? (
                <div className="px-4 py-2 text-xs text-slate-500 dark:text-slate-400">
                  No file open — select a file from the Project Tree
                </div>
              ) : (
                openTabs.map((tabPath) => {
                  const fileName = tabPath.split("/").pop() ?? tabPath;
                  const isActiveTab = activeFile === tabPath;
                  const tabBuf = buffers[tabPath];
                  const tabDirty = Boolean(tabBuf && tabBuf.draftContent !== tabBuf.savedContent);
                  return (
                    <div
                      key={tabPath}
                      className={`group flex items-center gap-1.5 border-r border-slate-200 px-3 py-2 text-xs dark:border-slate-800 shrink-0 ${
                        isActiveTab
                          ? "bg-white text-slate-900 font-medium border-b-2 border-b-blue-600 dark:bg-[#131A26] dark:text-slate-100 dark:border-b-blue-400"
                          : "text-slate-600 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800/60"
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => handleSelectFile(tabPath)}
                        className="flex items-center gap-1.5 font-mono"
                      >
                        <FileCode2 className={`h-3.5 w-3.5 shrink-0 ${fileIconColor(fileName)}`} />
                        <span>
                          {fileName}
                          {tabDirty ? " *" : ""}
                        </span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleCloseTab(tabPath)}
                        aria-label={`Close tab ${fileName}`}
                        className="rounded p-0.5 text-slate-400 hover:bg-slate-200 hover:text-slate-700 dark:hover:bg-slate-700 dark:hover:text-slate-200"
                      >
                        <X className="h-3 w-3" />
                      </button>
                    </div>
                  );
                })
              )}
            </div>

            {/* Editor Breadcrumb & Save/Copy/Download Toolbar */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-4 py-2 dark:border-slate-800">
              <div className="flex min-w-0 flex-1 items-center gap-2 font-mono text-xs text-slate-700 dark:text-slate-300">
                <span className="truncate">
                  {activeProject && activeFile
                    ? `workspace/apps/${activeProject.slug}/${activeFile}`
                    : "Select a file from tree"}
                </span>
                {activeFile && (
                  <span className="shrink-0 text-[11px] text-slate-400">
                    ({detectEditorLanguage(activeFile)})
                  </span>
                )}
              </div>

              <div className="flex items-center gap-2 shrink-0">
                {activeFile && (
                  <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                    Ln {cursorPos.line}, Col {cursorPos.col}
                  </span>
                )}
                <button
                  type="button"
                  onClick={() => void handleSaveActiveFile()}
                  disabled={!activeFile || !isDirty || savingFile}
                  className={`inline-flex h-7 items-center gap-1.5 rounded-md px-2.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    isDirty
                      ? "bg-blue-600 text-white hover:bg-blue-700"
                      : "border border-slate-200 text-slate-500 disabled:opacity-45 dark:border-slate-700 dark:text-slate-400"
                  }`}
                >
                  <Save className="h-3.5 w-3.5" />
                  <span>{savingFile ? "Saving..." : savedToast ?? "Save"}</span>
                </button>
                <button
                  type="button"
                  onClick={handleCopy}
                  disabled={!activeContent}
                  className="inline-flex h-7 items-center gap-1.5 rounded-md border border-slate-200 px-2.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-45 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
                >
                  {copied ? (
                    <Check className="h-3.5 w-3.5 text-emerald-500" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" />
                  )}
                  <span>{copied ? "Copied" : "Copy"}</span>
                </button>
                <button
                  type="button"
                  onClick={handleDownloadFile}
                  disabled={!activeContent}
                  className="inline-flex h-7 items-center gap-1.5 rounded-md border border-slate-200 px-2.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-45 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>Download</span>
                </button>
              </div>
            </div>

            {/* Editable Monospace Code Surface with Synchronized Line Numbers */}
            <div className="relative flex min-h-0 flex-1 overflow-hidden bg-[#0B0F17] text-slate-100">
              {!activeFile ? (
                <div className="flex flex-1 flex-col items-center justify-center p-8 text-center text-xs text-slate-400">
                  <FileCode2 className="h-7 w-7 text-slate-500" />
                  <p className="mt-2">
                    Select any source file from the left Android Studio Project Tree to inspect and edit it.
                  </p>
                </div>
              ) : activeBuffer?.isLoading ? (
                <div className="p-4 font-mono text-xs text-slate-400">Reading file from disk...</div>
              ) : activeBuffer?.error ? (
                <div className="p-4 font-mono text-xs text-red-400">{activeBuffer.error}</div>
              ) : (
                <>
                  <div
                    ref={gutterRef}
                    aria-hidden="true"
                    className="w-12 shrink-0 overflow-hidden border-r border-slate-800 bg-[#080B11] py-3 pr-2.5 text-right font-mono text-xs leading-6 text-slate-500 select-none tabular-nums"
                  >
                    {Array.from({ length: lineCount }, (_, idx) => (
                      <div key={idx + 1}>{idx + 1}</div>
                    ))}
                  </div>
                  <textarea
                    ref={editorRef}
                    aria-label={`Code editor for ${activeFile}`}
                    value={activeContent}
                    spellCheck={false}
                    onScroll={(e) => {
                      if (gutterRef.current) {
                        gutterRef.current.scrollTop = e.currentTarget.scrollTop;
                      }
                    }}
                    onChange={(e) =>
                      handleEditorChange(e.target.value, e.target.selectionStart ?? 0)
                    }
                    onClick={(e) =>
                      setCursorPos(
                        getCursorPosition(activeContent, e.currentTarget.selectionStart ?? 0)
                      )
                    }
                    onKeyUp={(e) =>
                      setCursorPos(
                        getCursorPosition(activeContent, e.currentTarget.selectionStart ?? 0)
                      )
                    }
                    onKeyDown={handleEditorKeyDown}
                    className="min-h-0 flex-1 resize-none overflow-auto bg-transparent p-3 font-mono text-xs leading-6 text-slate-100 focus:outline-none"
                  />
                </>
              )}
            </div>

            {/* Compact Workspace Architecture Strip (real metadata from .workspace-meta.json) */}
            {activeProject?.meta && (
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-slate-200 bg-slate-50 px-4 py-2 font-mono text-[11px] text-slate-600 dark:border-slate-800 dark:bg-[#0F1520] dark:text-slate-400">
                {activeProject.meta.sourceRepo && (
                  <span>Source: {activeProject.meta.sourceRepo}</span>
                )}
                {activeProject.meta.crates && activeProject.meta.crates.length > 0 && (
                  <span>Crates: {activeProject.meta.crates.join(", ")}</span>
                )}
                {activeProject.meta.stacks && activeProject.meta.stacks.length > 0 && (
                  <span>Stacks: {activeProject.meta.stacks.join(", ")}</span>
                )}
              </div>
            )}
          </section>

          {/* RIGHT PANE: SYNCED WORKSPACE CHAT */}
          {showChat && (
            <div
              className={
                desktopLayout
                  ? "h-[520px] w-full shrink-0 xl:h-[720px] xl:w-[330px] 2xl:w-[350px]"
                  : "h-[520px] lg:w-[330px] xl:w-[350px] lg:shrink-0 lg:h-[720px]"
              }
            >
              <IdeChatPanel
                messages={messages}
                isSending={isSending}
                activeProjectSlug={activeProject?.slug ?? null}
                isTrainingProject={isTrainingProject}
                onSend={onSend}
                onRetry={onRetry}
                onClear={onClear}
                onClose={() => setShowChat(false)}
                onSelectProject={(slug) => onSelectSlug(slug)}
                onTrainProject={() => void handleTrainActiveProject()}
              />
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
