import { createApp } from "./app.js";
import { mkdirSync, readFileSync } from "node:fs";
import { parseEnv } from "node:util";
import { join } from "node:path";
import { homedir } from "node:os";

if (!process.env.DB_PATH) {
  const folder = join(process.env.LOCALAPPDATA || homedir(), ".briefready");
  mkdirSync(folder, { recursive: true });
  process.env.DB_PATH = join(folder, "briefready.sqlite");
}
const config = { ...process.env };
if (
  config.AI_PROVIDER === "adaption" &&
  !config.ADAPTION_API_KEY &&
  config.ADAPTION_ENV_FILE
) {
  // Load only the key from a private file outside the synced project.
  config.ADAPTION_API_KEY = parseEnv(
    readFileSync(config.ADAPTION_ENV_FILE, "utf8"),
  ).ADAPTION_API_KEY;
}
const app = createApp(config);
const host = process.env.HOST || (process.env.RENDER ? "0.0.0.0" : "127.0.0.1");
const server = app.listen(Number(process.env.PORT || 4000), host, () => {
  console.log("BriefReady listening on " + host + ":" + server.address().port);
});
for (const signal of ["SIGINT", "SIGTERM"])
  process.once(signal, () => server.close(() => app.locals.db.close()));
