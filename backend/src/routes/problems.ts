import { Router } from "express";
import type {
  ReadRepositories,
  ProblemSummary,
} from "../contracts/repositories.js";
import { ApiError } from "../middleware/errors.js";
import { isId, jsonBody, parseId } from "../middleware/input.js";
import { publication } from "../services/publication.js";

function summary(row: ProblemSummary): ProblemSummary {
  if (!isId(row.id) || typeof row.title !== "string")
    throw new ApiError("INTERNAL_ERROR");
  return { id: row.id, title: row.title };
}

export function problemRouter(repositories: ReadRepositories) {
  const router = Router();
  router.post(
    "/",
    async (_req, res, next) => {
      const id = res.locals.userId;
      if (!repositories.findUserById) throw new ApiError("SERVICE_UNAVAILABLE");
      const user = await repositories.findUserById(id);
      if (!user || user.id !== id) throw new ApiError("UNAUTHENTICATED");
      if (user.role !== "instructor") throw new ApiError("FORBIDDEN");
      next();
    },
    jsonBody(128 * 1024),
    async (req, res) => {
      const input = publication(req.body, res.locals.userId);
      if (!repositories.publishProblem)
        throw new ApiError("SERVICE_UNAVAILABLE");
      const problem = summary(await repositories.publishProblem(input));
      res.location(`/api/problems/${problem.id}`).status(201).json({ problem });
    },
  );
  router.get("/", async (_req, res) => {
    const rows = await repositories.listProblems();
    res.json({ problems: rows.map(summary) });
  });
  router.get("/:id", async (req, res) => {
    const row = await repositories.getPublicProblem(parseId(req.params.id));
    if (!row) throw new ApiError("NOT_FOUND");
    const {
      description,
      inputFormat,
      outputFormat,
      constraints,
      exampleInput,
      exampleOutput,
    } = row;
    if (
      ![description, inputFormat, outputFormat, constraints].every(
        (v) => typeof v === "string",
      )
    ) {
      throw new ApiError("INTERNAL_ERROR");
    }
    res.json({
      problem: {
        ...summary(row),
        description,
        inputFormat,
        outputFormat,
        constraints,
        ...(typeof exampleInput === "string" &&
        typeof exampleOutput === "string"
          ? { exampleInput, exampleOutput }
          : {}),
      },
    });
  });
  return router;
}
