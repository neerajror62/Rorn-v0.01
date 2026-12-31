import { Check, Copy, Download, FileCode2, Folder, RefreshCw, Trash2 } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import type { GeneratedProjectSummary } from "../types";

interface WorkspaceFilesProps {
  projects: GeneratedProjectSummary[];
  selectedSlug: string | null;
  desktopLayout: boolean;
  onSelectSlug: (slug: string | null) => void;
  onRefresh: () => void;
  onCreateStarter: (prompt: string) => void;
}

export function WorkspaceFiles({
  projects,
  selectedSlug,
  desktopLayout,
  onSelectSlug,
  onRefresh,
  onCreateStarter,
}: WorkspaceFilesProps) {
  const activeProject =
    projects.find((p) => p.slug === selectedSlug) ?? projects[0] ?? null;

  const [selectedFile, setSelectedFile] = useState<string | null>(null);
  const [fileContent, setFileContent] = useState<string>("");
  const [isLoadingFile, setIsLoadingFile] = useState(false);
  const [fileError, setFileError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const loadFile = useCallback(async (slug: string, filePath: string) => {
    setSelectedFile(filePath);
    setIsLoadingFile(true);
    setFileError(null);
    try {
      const resp = await fetch(
        `/api/generated/file?slug=${encodeURIComponent(slug)}&path=${encodeURIComponent(filePath)}`
      );
      if (!resp.ok) {
        setFileError("Unable to load file contents.");
        setFileContent("");
        return;
      }
      const data = (await resp.json()) as { content?: string };
      setFileContent(data.content ?? "");
    } catch {
      setFileError("Failed to read file from workspace.");
      setFileContent("");
    } finally {
      setIsLoadingFile(false);
    }
  }, []);

  useEffect(() => {
    if (!activeProject) {
      setSelectedFile(null);
      setFileContent("");
      return;
    }
    const preferred =
      activeProject.files.find((f) => f.path.endsWith("MainActivity.kt"))?.path ??
      activeProject.files.find((f) => f.path.endsWith("MainActivity.java"))?.path ??
      activeProject.files[0]?.path ??
      null;
    if (preferred) {
      loadFile(activeProject.slug, preferred);
    }
  }, [activeProject?.slug, activeProject?.updatedAt, loadFile]);

  const handleCopy = async () => {
    if (!fileContent) return;
    try {
      await navigator.clipboard.writeText(fileContent);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      // clipboard unavailable
    }
  };

  const handleDownloadFile = () => {
    if (!selectedFile || !fileContent) return;
    const filename = selectedFile.split("/").pop() ?? "code.txt";
    const blob = new Blob([fileContent], { type: "text/plain;charset=utf-8" });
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

  return (
    <div className="px-4 py-6 sm:px-8">
      <div className="mx-auto flex w-full max-w-7xl flex-col space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
              Generated Workspace Files
            </h1>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
              Real Android project files written to <span className="font-mono">workspace/apps/</span> on disk.
            </p>
          </div>
          <button
            type="button"
            onClick={onRefresh}
            className="inline-flex h-10 items-center gap-2 rounded-lg border border-slate-200 bg-white px-4 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-800 dark:bg-[#131A26] dark:text-slate-200 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            <span>Refresh</span>
          </button>
        </div>

        {projects.length === 0 ? (
          <div className="flex min-h-[380px] flex-col items-center justify-center rounded-xl border border-slate-200 bg-white p-8 text-center dark:border-slate-800 dark:bg-[#131A26]">
            <Folder className="h-8 w-8 text-slate-400" />
            <h2 className="mt-3 text-base font-semibold text-slate-900 dark:text-slate-100">
              No generated apps in workspace yet
            </h2>
            <p className="mt-1 max-w-md text-sm text-slate-600 dark:text-slate-400">
              Ask the assistant to build an Android app in Kotlin, Java, XML, C++ NDK, or Rust JNI and the real source files will appear here.
            </p>
            <button
              type="button"
              onClick={() =>
                onCreateStarter("kotlin mein notes app with search bar aur dark mode create kro")
              }
              className="mt-5 inline-flex h-10 items-center rounded-lg bg-blue-600 px-4 text-xs font-medium text-white transition-colors hover:bg-blue-700 whitespace-nowrap shrink-0"
            >
              Generate Sample Notes App
            </button>
          </div>
        ) : (
          <div className={`grid gap-4 ${desktopLayout ? "grid-cols-12" : "grid-cols-1 lg:grid-cols-12"}`}>
            {/* Project & File Tree */}
            <div className={`${desktopLayout ? "col-span-4 h-[680px]" : "lg:col-span-4 lg:h-[680px] max-h-[420px] lg:max-h-none"} flex min-h-0 flex-col overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#131A26]`}>
              <div className="border-b border-slate-200 px-4 py-2.5 text-xs font-semibold text-slate-500 dark:border-slate-800 dark:text-slate-400">
                Projects (<span className="tabular-nums">{projects.length}</span>)
              </div>
              <div className="max-h-44 overflow-y-auto divide-y divide-slate-200 border-b border-slate-200 dark:divide-slate-800 dark:border-slate-800">
                {projects.map((proj) => {
                  const isActive = activeProject?.slug === proj.slug;
                  return (
                    <div
                      key={proj.slug}
                      className={`flex items-center justify-between gap-2 px-3 py-2.5 ${
                        isActive
                          ? "bg-blue-50/80 dark:bg-blue-950/40"
                          : "hover:bg-slate-50 dark:hover:bg-[#172030]"
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => onSelectSlug(proj.slug)}
                        className="flex min-w-0 flex-1 items-center gap-2 text-left"
                      >
                        <Folder className="h-4 w-4 shrink-0 text-blue-600 dark:text-blue-400" />
                        <span className="truncate font-mono text-xs font-medium text-slate-900 dark:text-slate-100">
                          {proj.slug}
                        </span>
                      </button>
                      <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400 tabular-nums shrink-0">
                        {proj.files.length}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleDeleteProject(proj.slug)}
                        aria-label={`Delete project ${proj.slug}`}
                        className="rounded p-1 text-slate-400 transition-colors hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/40 dark:hover:text-red-400 shrink-0"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  );
                })}
              </div>

              <div className="border-b border-slate-200 px-4 py-2.5 text-xs font-semibold text-slate-500 dark:border-slate-800 dark:text-slate-400">
                Files ({activeProject?.files.length ?? 0})
              </div>
              <div className="min-h-0 flex-1 overflow-y-auto divide-y divide-slate-200 dark:divide-slate-800">
                {activeProject?.files.map((file) => {
                  const isFileActive = selectedFile === file.path;
                  return (
                    <button
                      key={file.path}
                      type="button"
                      onClick={() => loadFile(activeProject.slug, file.path)}
                      className={`flex w-full items-center justify-between gap-2 px-3 py-2 text-left transition-colors ${
                        isFileActive
                          ? "bg-slate-100 text-blue-700 dark:bg-slate-800 dark:text-blue-300"
                          : "text-slate-700 hover:bg-slate-50 dark:text-slate-300 dark:hover:bg-[#172030]"
                      }`}
                    >
                      <span className="flex min-w-0 items-center gap-2">
                        <FileCode2 className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                        <span className="truncate font-mono text-xs">{file.path}</span>
                      </span>
                      <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400 tabular-nums shrink-0">
                        {file.size}B
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* File Content Viewer */}
            <div className={`${desktopLayout ? "col-span-8 h-[680px]" : "lg:col-span-8 min-h-[480px] lg:h-[680px]"} flex min-h-0 flex-col overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#131A26]`}>
              <div className="flex items-center justify-between gap-3 border-b border-slate-200 px-4 py-2.5 dark:border-slate-800">
                <div className="min-w-0 flex-1 truncate font-mono text-xs text-slate-700 dark:text-slate-300">
                  {activeProject && selectedFile
                    ? `workspace/apps/${activeProject.slug}/${selectedFile}`
                    : "Select a file"}
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={handleCopy}
                    disabled={!fileContent}
                    className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-45 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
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
                    disabled={!fileContent}
                    className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-45 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
                  >
                    <Download className="h-3.5 w-3.5" />
                    <span>Download</span>
                  </button>
                </div>
              </div>

              <div className="min-h-0 flex-1 overflow-auto bg-slate-900 p-4 text-slate-100 dark:bg-[#080B11]">
                {isLoadingFile ? (
                  <div className="text-xs text-slate-400">Reading file from disk...</div>
                ) : fileError ? (
                  <div className="text-xs text-red-400">{fileError}</div>
                ) : (
                  <pre className="font-mono text-xs leading-relaxed text-slate-100">
                    <code>{fileContent}</code>
                  </pre>
                )}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
