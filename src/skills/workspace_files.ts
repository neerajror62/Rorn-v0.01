import fs from "node:fs";
import path from "node:path";
import { ROOT } from "../paths.js";

export const WORKSPACE_APPS_DIR = path.join(ROOT, "workspace", "apps");

export interface WorkspaceOutputFile {
  relativePath: string;
  content: string;
}

export type CreateWorkspaceEntryResult =
  | { ok: true; path: string; kind: "file" | "folder" }
  | { ok: false; reason: "invalid-path" | "project-not-found" | "already-exists" };

function normalizeRelativePath(relativePath: string): string | null {
  const normalized = relativePath.replaceAll("\\", "/");
  if (!normalized || normalized.startsWith("/") || /^[a-zA-Z]:/.test(normalized) || normalized.includes("\0")) {
    return null;
  }
  const parts = normalized.split("/");
  if (parts.some((part) => !part || part === "." || part === "..")) return null;
  return parts.join("/");
}

function projectRootForSlug(slug: string): string | null {
  if (!/^[a-zA-Z0-9][a-zA-Z0-9_-]*$/.test(slug)) return null;
  const projectRoot = path.resolve(WORKSPACE_APPS_DIR, slug);
  return projectRoot.startsWith(WORKSPACE_APPS_DIR + path.sep) ? projectRoot : null;
}

function lstatOrNull(target: string): fs.Stats | null {
  try {
    return fs.lstatSync(target);
  } catch (error) {
    if (error instanceof Error && "code" in error && error.code === "ENOENT") return null;
    throw error;
  }
}

function hasUnsafeExistingPath(root: string, relativePath: string): boolean {
  const parts = relativePath.split("/");
  const rootStats = lstatOrNull(root);
  if (rootStats?.isSymbolicLink() || (rootStats && !rootStats.isDirectory())) return true;

  let current = root;
  for (const [index, part] of parts.entries()) {
    current = path.join(current, part);
    const stats = lstatOrNull(current);
    if (!stats) continue;
    if (stats.isSymbolicLink()) return true;
    if (index < parts.length - 1 && !stats.isDirectory()) return true;
  }
  return false;
}

export function materializeWorkspaceFiles(
  slug: string,
  files: readonly WorkspaceOutputFile[]
): string {
  const projectRoot = projectRootForSlug(slug);
  if (!projectRoot) throw new Error("Invalid workspace project slug");

  const validatedFiles: Array<{ relativePath: string; targetPath: string; content: string }> = [];
  const seenPaths = new Set<string>();
  for (const file of files) {
    const relativePath = normalizeRelativePath(file.relativePath);
    if (!relativePath) throw new Error(`Invalid generated file path: ${file.relativePath}`);
    if (seenPaths.has(relativePath)) throw new Error(`Duplicate generated file path: ${relativePath}`);
    seenPaths.add(relativePath);
    const targetPath = path.resolve(projectRoot, relativePath);
    if (!targetPath.startsWith(projectRoot + path.sep)) {
      throw new Error(`Generated file escapes the workspace: ${relativePath}`);
    }
    if (hasUnsafeExistingPath(projectRoot, relativePath)) {
      throw new Error(`Generated file path contains a symlink or non-directory parent: ${relativePath}`);
    }
    const targetStats = lstatOrNull(targetPath);
    if (targetStats && !targetStats.isFile()) {
      throw new Error(`Generated file path is not a regular file: ${relativePath}`);
    }
    validatedFiles.push({ relativePath, targetPath, content: file.content });
  }

  fs.mkdirSync(projectRoot, { recursive: true });
  for (const file of validatedFiles) {
    fs.mkdirSync(path.dirname(file.targetPath), { recursive: true });
    const content = file.content.endsWith("\n") ? file.content : `${file.content}\n`;
    fs.writeFileSync(file.targetPath, content, "utf-8");
  }
  return projectRoot;
}

export function createWorkspaceEntry(
  slug: string,
  rawPath: string,
  kind: "file" | "folder"
): CreateWorkspaceEntryResult {
  const projectRoot = projectRootForSlug(slug);
  if (!projectRoot) return { ok: false, reason: "invalid-path" };
  const relativePath = normalizeRelativePath(rawPath);
  if (!relativePath) return { ok: false, reason: "invalid-path" };
  const rootStats = lstatOrNull(projectRoot);
  if (!rootStats?.isDirectory() || rootStats.isSymbolicLink()) {
    return { ok: false, reason: "project-not-found" };
  }
  if (hasUnsafeExistingPath(projectRoot, relativePath)) {
    return { ok: false, reason: "invalid-path" };
  }

  const targetPath = path.resolve(projectRoot, relativePath);
  if (!targetPath.startsWith(projectRoot + path.sep)) {
    return { ok: false, reason: "invalid-path" };
  }
  if (lstatOrNull(targetPath)) return { ok: false, reason: "already-exists" };

  const parentPath = path.dirname(targetPath);
  fs.mkdirSync(parentPath, { recursive: true });
  if (kind === "folder") {
    fs.mkdirSync(targetPath);
  } else {
    const fd = fs.openSync(targetPath, "wx");
    fs.closeSync(fd);
  }
  return { ok: true, path: relativePath, kind };
}
