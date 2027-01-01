import { randomBytes } from "node:crypto";
import { hashSync, compare, truncates } from "bcryptjs";
import { jwtVerify, SignJWT } from "jose";
import { rateLimit } from "express-rate-limit";
import { Router, type RequestHandler } from "express";
import validator from "validator";
import { TOKEN_TTL_SECONDS, type Config } from "../config/index.js";
import type { ReadRepositories } from "../contracts/repositories.js";
import { ApiError } from "../middleware/errors.js";
import { isId, jsonBody } from "../middleware/input.js";

const issuer = "judgebox-api";
const audience = "judgebox-demo";
// Use the seed work factor even for unknown accounts.
const dummyHash = hashSync(randomBytes(32).toString("hex"), 12);

export function loginRouter(config: Config, repositories: ReadRepositories) {
  const router = Router();
  const throttle = rateLimit({
    windowMs: 60_000,
    limit: 10,
    standardHeaders: "draft-7",
    legacyHeaders: false,
    // Local clients share a per-peer limit. Forwarding headers never select the bucket.
    validate: { xForwardedForHeader: false, forwardedHeader: false },
    handler: (_req, _res, next) => next(new ApiError("RATE_LIMITED")),
  });
  router.post("/login", throttle, jsonBody(4096), async (req, res) => {
    const body = req.body;
    if (
      !body ||
      typeof body !== "object" ||
      Object.keys(body).length !== 2 ||
      typeof body.email !== "string" ||
      typeof body.password !== "string"
    ) {
      throw new ApiError("INVALID_INPUT");
    }
    const email = body.email.trim().toLowerCase();
    const password = body.password;
    if (
      email.length > 254 ||
      !validator.isEmail(email) ||
      !password ||
      truncates(password)
    ) {
      throw new ApiError("INVALID_INPUT");
    }
    const user = await repositories.findUserByEmail(email);
    const matches = await compare(password, user?.passwordHash ?? dummyHash);
    if (!user || !matches) throw new ApiError("INVALID_CREDENTIALS");
    if (!isId(user.id)) throw new ApiError("INTERNAL_ERROR");
    const token = await new SignJWT({})
      .setProtectedHeader({ alg: "HS256", typ: "JWT" })
      .setIssuer(issuer)
      .setAudience(audience)
      .setSubject(String(user.id))
      .setIssuedAt()
      .setExpirationTime(`${TOKEN_TTL_SECONDS}s`)
      .sign(config.key);
    res.json({
      token,
      tokenType: "Bearer",
      expiresIn: TOKEN_TTL_SECONDS,
      user: {
        id: user.id,
        email,
        ...(user.role === "student" || user.role === "instructor"
          ? { role: user.role }
          : {}),
      },
    });
  });
  return router;
}

export function authenticate(config: Config): RequestHandler {
  return async (req, res, next) => {
    const token = /^Bearer ([A-Za-z0-9_.-]+)$/i.exec(
      req.get("Authorization") ?? "",
    )?.[1];
    if (!token) throw new ApiError("UNAUTHENTICATED");
    try {
      const { payload } = await jwtVerify(token, config.key, {
        algorithms: ["HS256"],
        issuer,
        audience,
        typ: "JWT",
        requiredClaims: ["exp", "sub", "iat"],
        maxTokenAge: TOKEN_TTL_SECONDS,
      });
      const id = Number(payload.sub);
      if (!isId(id) || String(id) !== payload.sub) throw new Error();
      res.locals.userId = id;
    } catch {
      throw new ApiError("UNAUTHENTICATED");
    }
    next();
  };
}
