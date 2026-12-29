import { readFileSync } from "node:fs";

export function secret(name) {
  const value = readFileSync("/keys/" + name, "utf8").trim();
  if (!/^[a-f0-9]+$/.test(value)) throw new Error("Invalid demo configuration");
  return value;
}
