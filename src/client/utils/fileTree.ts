export interface FileEntry {
  path: string;
  size: number;
}

export interface FileTreeNode {
  name: string;
  path: string;
  kind: "folder" | "file";
  size?: number;
  children?: FileTreeNode[];
}

export function buildFileTree(files: FileEntry[], folders: string[] = []): FileTreeNode[] {
  interface MutableFolder {
    name: string;
    path: string;
    folders: Map<string, MutableFolder>;
    files: FileTreeNode[];
  }

  const root: MutableFolder = {
    name: "",
    path: "",
    folders: new Map(),
    files: [],
  };

  const getFolder = (parts: string[]): MutableFolder => {
    let current = root;
    for (const seg of parts) {
      const nextPath = current.path ? `${current.path}/${seg}` : seg;
      let sub = current.folders.get(seg);
      if (!sub) {
        sub = { name: seg, path: nextPath, folders: new Map(), files: [] };
        current.folders.set(seg, sub);
      }
      current = sub;
    }
    return current;
  };

  for (const folderPath of folders) {
    const cleanPath = folderPath.replaceAll("\\", "/").replace(/^\/+/, "");
    const parts = cleanPath.split("/").filter(Boolean);
    if (parts.length > 0) getFolder(parts);
  }

  for (const file of files) {
    const cleanPath = file.path.replaceAll("\\", "/").replace(/^\/+/, "");
    const parts = cleanPath.split("/").filter(Boolean);
    if (parts.length === 0) continue;

    const parent = getFolder(parts.slice(0, -1));
    parent.files.push({
      name: parts[parts.length - 1],
      path: cleanPath,
      kind: "file",
      size: file.size,
    });
  }

  const materialize = (folder: MutableFolder): FileTreeNode[] => {
    const dirNodes: FileTreeNode[] = Array.from(folder.folders.values())
      .sort((a, b) => a.name.localeCompare(b.name))
      .map((sub) => ({
        name: sub.name,
        path: sub.path,
        kind: "folder",
        children: materialize(sub),
      }));

    const fileNodes = [...folder.files].sort((a, b) => a.name.localeCompare(b.name));
    return [...dirNodes, ...fileNodes];
  };

  return materialize(root);
}

export function collectInitialExpandedFolders(nodes: FileTreeNode[], maxDepth = 3): Set<string> {
  const expanded = new Set<string>();
  const walk = (list: FileTreeNode[], depth: number) => {
    for (const node of list) {
      if (node.kind === "folder") {
        if (depth <= maxDepth) {
          expanded.add(node.path);
        }
        if (node.children) {
          walk(node.children, depth + 1);
        }
      }
    }
  };
  walk(nodes, 1);
  return expanded;
}

export function collectAllFolderPaths(nodes: FileTreeNode[]): string[] {
  const out: string[] = [];
  const walk = (list: FileTreeNode[]) => {
    for (const node of list) {
      if (node.kind === "folder") {
        out.push(node.path);
        if (node.children) walk(node.children);
      }
    }
  };
  walk(nodes);
  return out;
}

export function detectEditorLanguage(filePath: string | null): string {
  if (!filePath) return "Text";
  const low = filePath.toLowerCase();
  if (low.endsWith(".rs")) return "Rust";
  if (low.endsWith(".toml")) return "TOML";
  if (low.endsWith(".kt") || low.endsWith(".kts")) return "Kotlin";
  if (low.endsWith(".java")) return "Java";
  if (low.endsWith(".xml")) return "XML";
  if (low.endsWith(".cpp") || low.endsWith(".hpp") || low.endsWith(".cc")) return "C++";
  if (low.endsWith(".cmake") || low.endsWith("cmakelists.txt")) return "CMake";
  if (low.endsWith(".json")) return "JSON";
  if (low.endsWith(".md")) return "Markdown";
  if (low.endsWith(".ts") || low.endsWith(".tsx")) return "TypeScript";
  return "Text";
}
