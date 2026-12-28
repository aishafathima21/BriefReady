import { createApp } from "./app.js";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { homedir } from "node:os";

if (!process.env.DB_PATH) {
  const folder = join(process.env.LOCALAPPDATA || homedir(), ".briefready");
  mkdirSync(folder, { recursive: true });
  process.env.DB_PATH = join(folder, "briefready.sqlite");
}
const app = createApp();
const host = process.env.HOST || (process.env.RENDER ? "0.0.0.0" : "127.0.0.1");
const server = app.listen(Number(process.env.PORT || 4000), host, () => {
  console.log("BriefReady listening on " + host + ":" + server.address().port);
});
for (const signal of ["SIGINT", "SIGTERM"])
  process.once(signal, () => server.close(() => app.locals.db.close()));
