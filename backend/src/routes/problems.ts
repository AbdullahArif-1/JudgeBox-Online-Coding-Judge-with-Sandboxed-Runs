import { Router } from "express";
import type {
  ReadRepositories,
  ProblemSummary,
} from "../contracts/repositories.js";
import { ApiError } from "../middleware/errors.js";
import { isId, parseId } from "../middleware/input.js";

function summary(row: ProblemSummary): ProblemSummary {
  if (!isId(row.id) || typeof row.title !== "string")
    throw new ApiError("INTERNAL_ERROR");
  return { id: row.id, title: row.title };
}

export function problemRouter(repositories: ReadRepositories) {
  const router = Router();
  router.get("/", async (_req, res) => {
    const rows = await repositories.listProblems();
    res.json({ problems: rows.map(summary) });
  });
  router.get("/:id", async (req, res) => {
    const row = await repositories.getPublicProblem(parseId(req.params.id));
    if (!row) throw new ApiError("NOT_FOUND");
    const { description, inputFormat, outputFormat, constraints } = row;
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
      },
    });
  });
  return router;
}
