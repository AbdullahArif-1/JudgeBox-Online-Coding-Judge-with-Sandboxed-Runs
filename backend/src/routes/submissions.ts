import { Router } from "express";
import { parseId } from "../middleware/input.js";
import { submissionService } from "../services/submissions.js";

// Mount through createApp so authentication and JSON limits run first.
export function submissionRouter(
  ...dependencies: Parameters<typeof submissionService>
) {
  const service = submissionService(...dependencies);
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
  router.get("/:id", async (req, res) => {
    const submission = await service.get(
      res.locals.userId,
      parseId(req.params.id),
    );
    res.json({ submission });
  });
  return router;
}
