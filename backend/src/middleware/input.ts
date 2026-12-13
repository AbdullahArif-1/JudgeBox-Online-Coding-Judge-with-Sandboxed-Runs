import express, { type RequestHandler } from "express";
import { ApiError } from "./errors.js";

export function jsonBody(limit: number): RequestHandler {
  const parse = express.json({ limit, inflate: false });
  return (req, res, next) => {
    if (!req.is("application/json")) return next(new ApiError("INVALID_INPUT"));
    parse(req, res, (err?: unknown) =>
      next(err ? new ApiError("INVALID_INPUT") : undefined),
    );
  };
}

export function isId(value: unknown): value is number {
  return (
    typeof value === "number" &&
    Number.isInteger(value) &&
    value > 0 &&
    value <= 0xffffffff
  );
}

export function parseId(raw: string | string[] | undefined): number {
  if (
    typeof raw !== "string" ||
    !/^[1-9]\d{0,9}$/.test(raw) ||
    !isId(Number(raw))
  ) {
    throw new ApiError("INVALID_INPUT");
  }
  return Number(raw);
}
