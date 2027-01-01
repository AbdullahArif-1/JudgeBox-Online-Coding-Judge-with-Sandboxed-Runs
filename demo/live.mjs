import express from "express";
import { resolve } from "node:path";
import { readConfig } from "./dist/config/index.js";
import { createApp } from "./dist/app.js";
import { submissionRouter } from "./dist/routes/submissions.js";
import { createDaemon } from "./dist/judge/daemon.js";
import { createPostgresRepositories } from "./dist/repositories/postgres.js";
import { openDatabase } from "./db/connection.mjs";

import { secret } from "./secret.mjs";

process.env.AUTH_SECRET_HEX = secret("signing");
const config = readConfig();
const pool = openDatabase("postgres://judge_api:" + secret("runtime") + "@db/judgebox");
const repos = createPostgresRepositories(pool);
const dispatch = createDaemon({ socketPath: "/ipc/live.sock" });
const api = createApp(config, repos, submissionRouter(repos, dispatch));
const site = express();
site.disable("x-powered-by");
site.use((req, res, next) => {
  // Preserve /api prefix, JSON 404s and auth checks on all API routes.
  if (/^\/api(?:\/|$)/i.test(req.path)) return api(req, res, next);
  next();
});
site.use(express.static("public", { index: false }));
site.get("/{*path}", (_req, res) => res.sendFile(resolve("public/index.html")));
const server = site.listen(config.port, "0.0.0.0");
for (const signal of ["SIGINT", "SIGTERM"]) {
  process.once(signal, () => server.close(() => pool.end()));
}
