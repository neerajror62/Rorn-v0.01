import express from "express";
import fs from "node:fs";
import path from "node:path";
import { createServer as createViteServer } from "vite";
import { getSkillCatalog, reply, resetTopicMemory, settings } from "./src/controller.js";
import { trainLlmsOnWorkspaceProject } from "./src/llm/project_trainer.js";
import { localThinkingLLM } from "./src/llm/reasoner.js";
import { ROOT } from "./src/paths.js";
import { createWorkspaceEntry } from "./src/skills/workspace_files.js";
import type { RouteOverride } from "./src/router.js";
import {
  deleteGeneratedProject,
  importLocalFolderProject,
  listGeneratedProjects,
  readGeneratedFile,
  runWithMeta,
  writeGeneratedFile,
} from "./src/skills/apps.js";
import { analyzeGithubRepo, parseRepoIdentifier } from "./src/skills/repo_analyzer.js";
import { generateMultiCrateWorkspace } from "./src/skills/rust_workspace.js";

const PORT = 3000;
const HOST = "0.0.0.0";

async function startServer() {
  const app = express();
  app.use(express.json({ limit: "12mb" }));

  const VALID_OVERRIDES = new Set<RouteOverride>([
    "auto",
    "code_analyzer",
    "knowledge_lookup",
    "rust_planner",
  ]);

  app.post("/chat", async (req, res) => {
    try {
      const message = req.body?.message;
      const rawOverride = req.body?.routeOverride;
      if (typeof message !== "string") {
        res.status(400).json({ reply: "Error: message required", loaded: [], steps: [] });
        return;
      }
      const override: RouteOverride =
        typeof rawOverride === "string" && VALID_OVERRIDES.has(rawOverride as RouteOverride)
          ? (rawOverride as RouteOverride)
          : "auto";
      const result = await reply(message, override);
      res.json(result);
    } catch (err) {
      res.status(500).json({
        reply: `Error: ${err instanceof Error ? err.message : String(err)}`,
        loaded: [],
        steps: [],
      });
    }
  });

  app.get("/api/skills", (_req, res) => {
    res.json(getSkillCatalog());
  });

  app.get("/api/llm/stats", (_req, res) => {
    res.json(localThinkingLLM.getStats());
  });

  app.post("/api/llm/train", (req, res) => {
    const rawEpochs = typeof req.body?.epochs === "number" ? req.body.epochs : 2;
    const result = localThinkingLLM.trainAllModels(rawEpochs);
    res.json(result);
  });

  app.post("/api/llm/train-project", (req, res) => {
    const slug = typeof req.body?.slug === "string" ? req.body.slug.trim() : "";
    const rawEpochs = typeof req.body?.epochs === "number" ? req.body.epochs : 2;
    if (!slug) {
      res.status(400).json({ error: "Project slug is required" });
      return;
    }
    const trainingReport = trainLlmsOnWorkspaceProject(slug, rawEpochs);
    if (!trainingReport) {
      res.status(404).json({ error: "Project not found or invalid slug" });
      return;
    }
    res.json({
      trainingReport,
      stats: localThinkingLLM.getStats(),
    });
  });

  app.get("/api/generated", (_req, res) => {
    res.json({ projects: listGeneratedProjects() });
  });

  app.get("/api/generated/file", (req, res) => {
    const slug = typeof req.query.slug === "string" ? req.query.slug : "";
    const filePath = typeof req.query.path === "string" ? req.query.path : "";
    const file = readGeneratedFile(slug, filePath);
    if (!file) {
      res.status(404).json({ error: "File not found" });
      return;
    }
    res.json({ slug, path: filePath, ...file });
  });

  app.put("/api/generated/file", (req, res) => {
    const slug = typeof req.body?.slug === "string" ? req.body.slug : "";
    const filePath = typeof req.body?.path === "string" ? req.body.path : "";
    const content = typeof req.body?.content === "string" ? req.body.content : null;
    if (!slug || !filePath || content === null) {
      res.status(400).json({ error: "slug, path, and string content are required" });
      return;
    }
    const saved = writeGeneratedFile(slug, filePath, content);
    if (!saved) {
      res.status(400).json({ error: "Invalid project or file path" });
      return;
    }
    res.json({ saved: true, slug, path: filePath, ...saved });
  });

  app.post("/api/generated/entry", (req, res) => {
    const slug = typeof req.body?.slug === "string" ? req.body.slug : "";
    const entryPath = typeof req.body?.path === "string" ? req.body.path : "";
    const kind = req.body?.kind;
    if (!slug || !entryPath || (kind !== "file" && kind !== "folder")) {
      res.status(400).json({ error: "slug, path, and a file or folder kind are required" });
      return;
    }

    const result = createWorkspaceEntry(slug, entryPath, kind);
    if (!result.ok) {
      const status = result.reason === "already-exists" ? 409 : result.reason === "project-not-found" ? 404 : 400;
      const error =
        result.reason === "already-exists"
          ? "A file or folder already exists at that path"
          : result.reason === "project-not-found"
          ? "Workspace project not found"
          : "Invalid workspace path";
      res.status(status).json({ error });
      return;
    }
    res.status(201).json(result);
  });

  app.post("/api/repo/analyze", async (req, res) => {
    try {
      const rawRepo = typeof req.body?.repo === "string" ? req.body.repo : "";
      const parsedRepo = parseRepoIdentifier(rawRepo);
      if (!parsedRepo) {
        res.status(400).json({ error: "Invalid repository. Enter owner/repo or GitHub URL." });
        return;
      }
      const analysis = await analyzeGithubRepo(parsedRepo);
      const synthesize = req.body?.synthesize === true;
      if (!synthesize) {
        res.json({ analysis });
        return;
      }

      const customTitle = typeof req.body?.title === "string" ? req.body.title : undefined;
      const includeAndroidBridge =
        typeof req.body?.includeAndroid === "boolean" ? req.body.includeAndroid : undefined;
      const ws = generateMultiCrateWorkspace({
        repoAnalysis: analysis,
        title: customTitle,
        includeAndroidBridge,
      });
      const trainingReport = trainLlmsOnWorkspaceProject(ws.slug, 2);
      res.json({
        analysis,
        project: {
          slug: ws.slug,
          title: ws.title,
          language: ws.language,
          files: ws.files.map((f) => f.relativePath),
          crates: ws.crates,
          stacks: ws.stacks,
          sourceRepo: ws.sourceRepo,
        },
        subLlmTrace: ws.subLlmTrace,
        trainingReport,
        stats: localThinkingLLM.getStats(),
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      const status = message.includes("404") ? 404 : 502;
      res.status(status).json({ error: message });
    }
  });

  app.post("/api/workspace/create", async (req, res) => {
    try {
      const mode = typeof req.body?.mode === "string" ? req.body.mode : "auto";
      const prompt = typeof req.body?.prompt === "string" ? req.body.prompt.trim() : "";
      const title = typeof req.body?.title === "string" ? req.body.title.trim() : undefined;
      const includeMcp = typeof req.body?.includeMcp === "boolean" ? req.body.includeMcp : undefined;
      const includeAndroid =
        typeof req.body?.includeAndroid === "boolean" ? req.body.includeAndroid : undefined;

      if (!prompt && !title) {
        res.status(400).json({ error: "Prompt or project title is required" });
        return;
      }

      if (mode === "rust-workspace") {
        const ws = generateMultiCrateWorkspace({
          title,
          description: prompt || title,
          includeMcpServer: includeMcp,
          includeAndroidBridge: includeAndroid,
        });
        const trainingReport = trainLlmsOnWorkspaceProject(ws.slug, 2);
        res.json({
          project: {
            slug: ws.slug,
            title: ws.title,
            language: ws.language,
            files: ws.files.map((f) => f.relativePath),
          },
          subLlmTrace: ws.subLlmTrace,
          trainingReport,
          stats: localThinkingLLM.getStats(),
        });
        return;
      }

      const fullPrompt = title ? `${title}: ${prompt || "rust desktop workspace"}` : prompt;
      const extracted = localThinkingLLM.think(fullPrompt, "hinglish", "").extracted;
      const { project } = runWithMeta(fullPrompt, extracted);
      const trainingReport = trainLlmsOnWorkspaceProject(project.slug, 2);
      res.json({
        project: {
          slug: project.slug,
          title: project.title,
          language: project.language,
          files: project.files.map((f) => f.relativePath),
        },
        subLlmTrace: project.subLlmTrace,
        trainingReport,
        stats: localThinkingLLM.getStats(),
      });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
    }
  });

  app.post("/api/workspace/import-folder", (req, res) => {
    try {
      const folderName = typeof req.body?.folderName === "string" ? req.body.folderName.trim() : "";
      const rawFiles = Array.isArray(req.body?.files) ? req.body.files : [];

      if (!folderName || rawFiles.length === 0) {
        res.status(400).json({ error: "Folder name and at least one source file are required." });
        return;
      }

      const imported = importLocalFolderProject({ folderName, files: rawFiles });
      if (!imported) {
        res.status(400).json({ error: "No valid source files found in selected folder." });
        return;
      }

      const trainingReport = trainLlmsOnWorkspaceProject(imported.slug, 2);
      res.json({
        project: {
          slug: imported.slug,
          title: imported.title,
          language: imported.stacks[0] ?? "Local",
          files: imported.files.map((f) => f.relativePath),
          stacks: imported.stacks,
        },
        skippedCount: imported.skippedCount,
        trainingReport,
        stats: localThinkingLLM.getStats(),
      });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
    }
  });

  app.delete("/api/generated/:slug", (req, res) => {
    const ok = deleteGeneratedProject(req.params.slug);
    if (!ok) {
      res.status(404).json({ error: "Project not found" });
      return;
    }
    res.json({ deleted: true, slug: req.params.slug });
  });

  app.post("/api/settings", (req, res) => {
    if (typeof req.body?.auto_online === "boolean") {
      settings.auto_online = req.body.auto_online;
    }
    if (req.body?.resetMemory === true) {
      resetTopicMemory();
    }
    res.json({ settings: { ...settings } });
  });

  const distDir = path.join(ROOT, "dist");
  const isProd = process.env.NODE_ENV === "production" && fs.existsSync(distDir);

  if (isProd) {
    app.use(express.static(distDir));
    app.get("/{*splat}", (_req, res) => {
      res.sendFile(path.join(distDir, "index.html"));
    });
  } else {
    const noopViteClient = `
const sheetsMap = new Map();
const noop = () => {};
export function updateStyle(id, content) {
  let style = sheetsMap.get(id);
  if (!style) {
    style = document.createElement("style");
    style.setAttribute("type", "text/css");
    style.setAttribute("data-vite-dev-id", id);
    style.textContent = content;
    document.head.appendChild(style);
    sheetsMap.set(id, style);
  } else {
    style.textContent = content;
  }
}
export function removeStyle(id) {
  const style = sheetsMap.get(id);
  if (style) {
    style.remove();
    sheetsMap.delete(id);
  }
}
export function createHotContext() {
  return {
    data: {},
    accept: noop,
    acceptExports: noop,
    dispose: noop,
    prune: noop,
    invalidate: noop,
    decline: noop,
    on: noop,
    off: noop,
    send: noop,
  };
}
export function injectQuery(url) {
  return url;
}
export class ErrorOverlay extends HTMLElement {}
`;
    app.get("/@vite/client", (_req, res) => {
      res.type("application/javascript").send(noopViteClient);
    });
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false, ws: false },
      appType: "spa",
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, HOST, () => {
    console.log(`http://${HOST}:${PORT}`);
  });
}

startServer();
