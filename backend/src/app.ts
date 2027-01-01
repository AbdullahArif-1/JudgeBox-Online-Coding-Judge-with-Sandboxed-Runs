import { leaderboardRouter } from "./routes/leaderboard.js";
import type { LabRepositories } from "./repositories/labs.js";
import express, { type Router } from "express";
import type { Config } from "./config/index.js";
import type { ReadRepositories } from "./contracts/repositories.js";
import { authenticate, loginRouter } from "./auth/index.js";
import { problemRouter } from "./routes/problems.js";
import { ApiError, errorHandler } from "./middleware/errors.js";
import { jsonBody } from "./middleware/input.js";

function unavailable(): never {
  throw new ApiError("SERVICE_UNAVAILABLE");
}

const disconnected: ReadRepositories = {
  findUserByEmail: unavailable,
  listProblems: unavailable,
  getPublicProblem: unavailable,
};

export function createApp(
  config: Config,
  repositories: ReadRepositories & Partial<Pick<LabRepositories, "getLeaderboard">> = disconnected,
  submissions?: Router,
) {
  const app = express();
  app.disable("x-powered-by");
  app.set("etag", false);
  app.use((_req, res, next) => {
    res.set("Cache-Control", "no-store");
    res.set("X-Content-Type-Options", "nosniff");
    next();
  });
  app.get("/api/health", (_req, res) => {
    res.json({ status: "ok" });
  });
  app.use("/api/auth", loginRouter(config, repositories));
  app.use("/api", authenticate(config));
  app.use("/api/problems", problemRouter(repositories));
  app.use("/api/leaderboard", leaderboardRouter({
    getLeaderboard: (id) => repositories.getLeaderboard?.(id) ?? unavailable(),
  }));
  if (submissions) {
    app.post("/api/submissions", jsonBody(512 * 1024));
    app.use("/api/submissions", submissions);
  }
  app.post("/api/submissions", unavailable);
  app.get("/api/submissions/:id", unavailable);
  app.use((_req, _res, next) => next(new ApiError("NOT_FOUND")));
  // Express rejects invalid percent encoding before the route can validate its ID.
  app.use(((err, _req, _res, next) => {
    next(
      err instanceof URIError && "status" in err && err.status === 400
        ? new ApiError("INVALID_INPUT")
        : err,
    );
  }) satisfies express.ErrorRequestHandler);
  app.use(errorHandler);
  return app;
}
