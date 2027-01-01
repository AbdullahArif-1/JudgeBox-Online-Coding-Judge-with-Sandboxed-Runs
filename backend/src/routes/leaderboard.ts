import { Router } from "express";
import type { LabRepositories } from "../repositories/labs.js";
import { ApiError } from "../middleware/errors.js";
import { isId, parseId } from "../middleware/input.js";

// Mount behind the same authenticate(config) middleware as /api/problems.
export function leaderboardRouter(repositories: Pick<LabRepositories, "getLeaderboard">) {
  const router = Router();
  router.get("/", async (req, res) => {
    if (!isId(res.locals.userId)) throw new ApiError("UNAUTHENTICATED");
    const { labId } = req.query;
    if (typeof labId !== "string" || Object.keys(req.query).length !== 1)
      throw new ApiError("INVALID_INPUT");
    const rows = await repositories.getLeaderboard(parseId(labId));
    if (!rows) throw new ApiError("NOT_FOUND");
    const entries = rows.map(({ rank, displayName, score }) => ({
      rank, displayName, score,
    }));
    res.set("Cache-Control", "no-store").json({ entries });
  });
  return router;
}
