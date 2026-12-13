export const TOKEN_TTL_SECONDS = 15 * 60;

export function readConfig(env: NodeJS.ProcessEnv = process.env) {
  const secret = env.AUTH_SECRET_HEX ?? "";
  if (!/^[0-9a-f]{64}$/i.test(secret)) {
    throw new Error(
      "AUTH_SECRET_HEX must contain 32 random bytes encoded as hex.",
    );
  }
  const port = env.PORT ?? "3000";
  if (!/^\d{1,5}$/.test(port) || Number(port) < 1 || Number(port) > 65535) {
    throw new Error("PORT must be between 1 and 65535.");
  }
  return { key: Buffer.from(secret, "hex"), port: Number(port) };
}

export type Config = ReturnType<typeof readConfig>;
