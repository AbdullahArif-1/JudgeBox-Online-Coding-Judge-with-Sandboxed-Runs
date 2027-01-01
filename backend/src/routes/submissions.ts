import { Router } from "express";
import { parseId } from "../middleware/input.js";
import { submissionService } from "../services/submissions.js";
import type { LabRepositories } from "../repositories/labs.js";

// Mount through createApp so authentication and JSON limits run first.
export function submissionRouter(
  repos: Parameters<typeof submissionService>[0] & Pick<LabRepositories, "listOwnedSubmissions">,
  dispatch: Parameters<typeof submissionService>[1],
) {
  const service = submissionService(repos, dispatch);
  const router = Router();
  router.post("/", async (req, res) => {
    const submission = await service.submit(
      res.locals.userId,
      req.body,
      (id) => {
        res.location(`/api/submissions/${id}`);
      },
    );
    res.status(201).json({ submission });
  });
  router.get("/", async (_req, res) => {
    // The repository orders by creation time and ID descending for this owner.
    const rows = await repos.listOwnedSubmissions(res.locals.userId);
    const submissions = rows.map(({ id, problemId, title, createdAt, language, status, verdict }) => ({
      id, problemId, title, createdAt, language, status,
      ...(status === "completed" ? { verdict } : {}),
    }));
    res.json({ submissions });
  });
  router.get("/:id", async (req, res) => {
    const submission = await service.get(
      res.locals.userId,
      parseId(req.params.id),
    );
    res.json({ submission });
  });
  return router;
}
