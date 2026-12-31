import express from "express";
import fs from "node:fs";
import path from "node:path";
import { createServer as createViteServer } from "vite";
import { getSkillCatalog, reply, resetTopicMemory, settings } from "./src/controller.js";
import { localThinkingLLM } from "./src/llm/reasoner.js";
import { ROOT } from "./src/paths.js";
import type { RouteOverride } from "./src/router.js";
import {
  deleteGeneratedProject,
  listGeneratedProjects,
  readGeneratedFile,
} from "./src/skills/apps.js";

const PORT = 3000;
const HOST = "0.0.0.0";

async function startServer() {
  const app = express();
  app.use(express.json({ limit: "32kb" }));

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
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false },
      appType: "spa",
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, HOST, () => {
    console.log(`http://${HOST}:${PORT}`);
  });
}

startServer();
