import express from "express";
import helmet from "helmet";
import cors from "cors";
import { rateLimit } from "express-rate-limit";
import { DatabaseSync } from "node:sqlite";
import { randomBytes, createHash } from "node:crypto";
import { z } from "zod";
import { analyzer, briefSchema, supported } from "./analysis.js";

const message = z
  .string()
  .trim()
  .min(2)
  .max(6000)
  .regex(/[\p{L}\p{N}]/u);
const version = z.int().positive();
const fail = (status, error) => {
  throw Object.assign(Error(error), { status, publicError: error });
};
const digest = (value) => createHash("sha256").update(value).digest("hex");

function exportText({ brief: b }) {
  const section = (name, rows) => (rows.length ? [name, ...rows, ""] : []);
  return [
    b.title,
    "",
    ...section(
      "Confirmed",
      b.confirmed.map((i) => "- " + i.text),
    ),
    ...section(
      "Deliverables",
      b.deliverables.map((i) => (i.done ? "[x] " : "[ ] ") + i.text),
    ),
    ...section(
      "Unclear",
      b.unclear.map((i) => "- " + i.text),
    ),
    ...section(
      "Missing",
      b.missing.map((i) => "- " + i),
    ),
    ...section(
      "Open questions",
      b.questions.map((i) => "[" + i.priority + "] " + i.text),
    ),
  ].join("\n");
}

export function createApp(env = process.env, request = fetch) {
  const analyze = analyzer(env, request);
  const dailyLimit =
    env.AI_PROVIDER === "adaption" && env.AI_DAILY_LIMIT !== undefined
      ? z.coerce.number().int().positive().parse(env.AI_DAILY_LIMIT)
      : null;
  const db = new DatabaseSync(env.DB_PATH || "briefready.sqlite");
  db.exec(
    "PRAGMA busy_timeout=5000; CREATE TABLE IF NOT EXISTS briefs (id TEXT PRIMARY KEY, version INTEGER, body TEXT)",
  );
  const app = express();
  // Reserve a call atomically before contacting the paid provider, including retries.
  if (dailyLimit)
    db.exec(
      "CREATE TABLE IF NOT EXISTS ai_usage (day TEXT PRIMARY KEY, calls INTEGER NOT NULL)",
    );
  app.locals.db = db;
  const origins = (
    env.FRONTEND_ORIGINS || "http://localhost:5173,http://127.0.0.1:5173"
  )
    .split(",")
    .map((s) => s.trim());
  // Trust only the nearest proxy on Render's public endpoint. Never use
  // client-supplied addresses farther left in X-Forwarded-For.
  const proxy = env.TRUST_PROXY ?? (env.RENDER === "true" ? "1" : "0");
  if (proxy === "1") app.set("trust proxy", 1);
  app.use(helmet(), cors({ origin: origins }), (_req, res, next) => {
    res.set("Cache-Control", "no-store");
    next();
  });
  app.get("/health", (_req, res) =>
    res.json({ status: "ok", provider: env.AI_PROVIDER || "local" }),
  );
  const limit = (limit) =>
    rateLimit({
      windowMs: 60000,
      limit,
      standardHeaders: true,
      legacyHeaders: false,
      message: { error: "Too many requests" },
    });
  app.use("/api", limit(120), express.json({ limit: "1mb" }));
  const expensive = limit(20);
  const path = "/api/brief";
  async function generate(data) {
    if (dailyLimit) {
      const usage = db
        .prepare(
          "INSERT INTO ai_usage VALUES (date('now'),1) ON CONFLICT(day) DO UPDATE SET calls=calls+1 WHERE calls < ?",
        )
        .run(dailyLimit);
      if (!usage.changes)
        fail(429, "Daily AI limit reached. Try again after 00:00 UTC.");
    }
    try {
      return await analyze(data);
    } catch (err) {
      if (err.name === "TimeoutError") fail(504, "Analysis timed out");
      if ((env.AI_PROVIDER || "local") === "local")
        fail(
          422,
          "Local analysis exceeded brief limits. Shorten or simplify the message.",
        );
      fail(
        502,
        "Analysis failed or returned invalid evidence. Retry or check provider configuration.",
      );
    }
  }
  app.post(path, expensive, async (req, res) => {
    const input = z.strictObject({ message }).parse(req.body);
    const messages = [input.message];
    const { brief, provider } = await generate({ messages, current: null });
    const token = randomBytes(32).toString("hex");
    const state = {
      version: 1,
      status: "draft",
      messages,
      brief,
      provider,
      pending: null,
    };
    db.prepare("INSERT INTO briefs VALUES (?,1,?)").run(
      digest(token),
      JSON.stringify(state),
    );
    res.status(201).json({ ...state, token });
  });
  app.use(path, (req, res, next) => {
    const token = req
      .get("authorization")
      ?.match(/^Bearer ([a-f0-9]{64})$/i)?.[1];
    if (!token) fail(401, "Brief token required");
    const id = digest(token);
    const row = db.prepare("SELECT body FROM briefs WHERE id=?").get(id);
    if (!row) fail(404, "Brief not found");
    const state = JSON.parse(row.body);
    req.state = state;
    if (req.method === "DELETE") {
      if (req.path !== "/") return next();
      db.prepare("DELETE FROM briefs WHERE id=?").run(id);
      return res.sendStatus(204);
    }
    if (!["GET", "HEAD"].includes(req.method)) {
      if (version.parse(req.body?.version) !== state.version)
        fail(409, "Reload latest version");
      if (state.status === "approved") fail(409, "Approved brief is locked");
    }
    req.save = () => {
      const old = state.version++;
      const result = db
        .prepare("UPDATE briefs SET version=?, body=? WHERE id=? AND version=?")
        .run(state.version, JSON.stringify(state), id, old);
      if (!result.changes) fail(409, "Reload latest version");
      res.json(state);
    };
    next();
  });
  app.get(path, (req, res) => res.json(req.state));
  function draft(state) {
    if (state.pending) fail(409, "Review pending reply first");
  }
  function edit(state, brief) {
    if (!supported(brief, state.messages))
      fail(422, "Quote does not match a client message");
    state.brief = brief;
  }
  app.patch(path, (req) => {
    draft(req.state);
    edit(
      req.state,
      z.strictObject({ version, brief: briefSchema }).parse(req.body).brief,
    );
    req.save();
  });
  app.post(path + "/replies", expensive, async (req) => {
    const s = req.state;
    draft(s);
    const input = z.strictObject({ version, message }).parse(req.body);
    const messages = [...s.messages, input.message];
    if (messages.join("").length > 30000 || messages.length > 30)
      fail(422, "Conversation limit reached");
    s.pending = {
      message: input.message,
      ...(await generate({ messages, current: s.brief })),
    };
    req.save();
  });
  app.post(path + "/review", (req) => {
    const s = req.state;
    if (!s.pending) fail(409, "No reply awaiting review");
    const input = z
      .discriminatedUnion("decision", [
        z.strictObject({ version, decision: z.literal("discard") }),
        z.strictObject({ version, decision: z.literal("accept") }),
        z.strictObject({
          version,
          decision: z.literal("resolve"),
          brief: briefSchema,
        }),
      ])
      .parse(req.body);
    if (input.decision !== "discard") {
      if (s.pending.conflicts.length && input.decision !== "resolve")
        fail(409, "Explicit resolution required");
      s.messages.push(s.pending.message);
      edit(s, input.brief ?? s.pending.brief);
      s.provider = s.pending.provider;
    }
    s.pending = null;
    req.save();
  });
  app.post(path + "/approve", (req) => {
    const s = req.state;
    draft(s);
    const input = z
      .strictObject({ version, acknowledgeOpenItems: z.boolean().optional() })
      .parse(req.body);
    const b = s.brief;
    if (!b.confirmed.length || !b.deliverables.length)
      fail(422, "Confirm scope and add at least one deliverable");
    if (
      (b.unclear.length || b.missing.length || b.questions.length) &&
      !input.acknowledgeOpenItems
    )
      fail(409, "Resolve or acknowledge open items");
    s.status = "approved";
    req.save();
  });
  app.get(path + "/export", (req, res) => {
    if (req.state.status !== "approved") fail(409, "Approve before export");
    res.type("text/plain").send(exportText(req.state));
  });
  app.use((_req, res) => res.status(404).json({ error: "Route not found" }));
  app.use((err, _req, res, _next) => {
    if (err instanceof z.ZodError)
      return res.status(400).json({
        error: "Invalid input",
        fields: err.issues.map((i) => i.path.join(".")),
      });
    if (err.publicError)
      return res.status(err.status).json({ error: err.publicError });
    if (err.status >= 400 && err.status < 500)
      return res.status(err.status).json({ error: "Invalid request body" });
    res.status(500).json({ error: "Internal server error" });
  });
  return app;
}
