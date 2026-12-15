import { createServer } from "node:http";
import { createApp } from "./app.js";
import { readConfig } from "./config/index.js";

try {
  const config = readConfig();
  const server = createServer(
    { requestTimeout: 15_000, headersTimeout: 10_000 },
    createApp(config),
  );
  server.once("error", () => {
    console.error("JudgeBox API could not open its loopback listener.");
    process.exitCode = 1;
  });
  server.listen(config.port, "127.0.0.1", () => {
    console.info(`JudgeBox API listening on 127.0.0.1:${config.port}`);
  });
  for (const signal of ["SIGINT", "SIGTERM"]) {
    process.once(signal, () => server.close());
  }
} catch {
  console.error("JudgeBox API startup failed. Check AUTH_SECRET_HEX and PORT.");
  process.exitCode = 1;
}
