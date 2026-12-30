import test from "node:test";
import assert from "node:assert/strict";
import { createApp } from "./app.js";
import { once } from "node:events";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

async function api(t, env = {}, request) {
  const app = createApp({ DB_PATH: ":memory:", ...env }, request);
  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(async () => {
    if (server.listening) await new Promise((done) => server.close(done));
    app.locals.db.close();
  });
  return async (method, path = "", body, token, status = 200) => {
    const r = await fetch(
      "http://127.0.0.1:" + server.address().port + "/api/brief" + path,
      {
        method,
        headers: {
          "Content-Type": "application/json",
          ...(token ? { Authorization: "Bearer " + token } : {}),
        },
        body: JSON.stringify(body),
      },
    );
    const data = await r.text();
    assert.equal(r.status, status, data);
    return data && r.headers.get("content-type").includes("json")
      ? JSON.parse(data)
      : data;
  };
}
test("Render limits each forwarded visitor separately and ignores spoofed prefixes", async (t) => {
  const app = createApp({ DB_PATH: ":memory:", RENDER: "true" });
  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(async () => {
    await new Promise((done) => server.close(done));
    app.locals.db.close();
  });
  const url = "http://127.0.0.1:" + server.address().port + "/api/brief";
  async function submit(chain) {
    const response = await fetch(url, {
      method: "POST",
      headers: { "X-Forwarded-For": chain, "Content-Type": "application/json" },
      body: "{}",
    });
    await response.text();
    return response.status;
  }
  // Invalid messages exercise both limiters without calling the AI.
  for (let i = 1; i <= 20; i++)
    assert.equal(await submit("192.0.2." + i + ", 203.0.113.1"), 400);
  assert.equal(await submit("203.0.113.1"), 429);
  assert.equal(await submit("203.0.113.2"), 400);
});

test("direct local requests and explicit opt-out keep proxy trust disabled", () => {
  for (const env of [{}, { RENDER: "true", TRUST_PROXY: "0" }]) {
    const app = createApp({ DB_PATH: ":memory:", ...env });
    assert.equal(app.get("trust proxy"), false);
    app.locals.db.close();
  }
});

test("the shared AI quota blocks excess calls and never echoes a provider secret", async (t) => {
  let requests = 0;
  const call = await api(
    t,
    {
      AI_PROVIDER: "adaption",
      ADAPTION_MODEL: "test",
      ADAPTION_API_KEY: "private-test-value",
      AI_DAILY_LIMIT: "1",
    },
    async () => {
      requests++;
      throw Error("private-test-value");
    },
  );
  const body = { message: "Build a website" };
  const failed = await call("POST", "", body, null, 502);
  assert.doesNotMatch(failed.error, /private-test-value/);
  const blocked = await call("POST", "", body, null, 429);
  assert.match(blocked.error, /Daily AI limit/);
  assert.equal(requests, 1);
});
const scenarios = [
  [
    "Build a dashboard like Zerodha with a watchlist. Make it modern and deliver it ASAP.",
    "watchlist",
  ],
  ["Create a website for teachers by Friday.", "website"],
  ["I need an Android app for students.", "Android"],
  ["Build a simple online store. Budget INR 20000.", "store"],
  ["Design a booking portal for patients.", "booking"],
  ["Implement a REST API for invoices.", "invoices"],
  ["Develop an iOS app for runners.", "runners"],
  ["Add a CSV export to the admin dashboard.", "CSV"],
  ["Create a chatbot for customers within 2 weeks.", "chatbot"],
  [
    "Build a multilingual portfolio website with a contact form.",
    "contact form",
  ],
];
for (const [message, expected] of scenarios)
  test(message, async (t) => {
    const call = await api(t);
    const { brief, provider } = await call("POST", "", { message }, null, 201);
    assert.equal(provider, "local");
    assert.ok(brief.deliverables.some((i) => i.text.includes(expected)));
    assert.ok(brief.confirmed.every((i) => message.includes(i.quote)));
    assert.ok(brief.questions.length);
    if (expected === "watchlist") {
      assert.equal(brief.deliverables.length, 1);
      assert.deepEqual(
        brief.unclear.map((i) => i.text),
        ["like Zerodha", "modern", "ASAP"],
      );
      assert.ok(brief.missing.includes("Trading mode"));
    }
  });
test("edit, resolve conflicting deadline, approve, export and erase", async (t) => {
  const call = await api(t);
  const { token, brief } = await call(
    "POST",
    "",
    { message: "Build a web store. Deadline Friday." },
    null,
    201,
  );
  await call("GET", "", undefined, null, 401);
  await call("GET", "", undefined, "a".repeat(64), 404);
  await call("GET", "/export", undefined, token, 409);
  brief.title = "Client store";
  brief.deliverables[0].done = true;
  await call("PATCH", "", { version: 1, brief }, token);
  await call("PATCH", "", { version: 1, brief }, token, 409);
  brief.confirmed[0].quote = "fabricated";
  await call("PATCH", "", { version: 2, brief }, token, 422);
  const s = await call(
    "POST",
    "/replies",
    { version: 2, message: "Deadline Monday." },
    token,
  );
  assert.equal(s.pending.conflicts.length, 1);
  assert.equal(s.messages.length, 1);
  await call(
    "POST",
    "/approve",
    { version: 3, acknowledgeOpenItems: true },
    token,
    409,
  );
  await call("POST", "/review", { version: 3, decision: "accept" }, token, 409);
  const revised = s.pending.brief;
  revised.confirmed = revised.confirmed.filter(
    (i) => !i.text.includes("Friday"),
  );
  await call(
    "POST",
    "/review",
    { version: 3, decision: "resolve", brief: revised },
    token,
  );
  await call("POST", "/approve", { version: 4 }, token, 409);
  await call(
    "POST",
    "/approve",
    { version: 4, acknowledgeOpenItems: true },
    token,
  );
  const output = await call("GET", "/export", undefined, token);
  assert.match(output, /Client store/);
  assert.match(output, /Monday/);
  assert.doesNotMatch(output, /Friday/);
  assert.match(output, /\[x\]/);
  await call("PATCH", "", { version: 5, brief: revised }, token, 409);
  await call("DELETE", "", undefined, token, 204);
  await call("GET", "", undefined, token, 404);
});
test("accept an answer, discard a later suggestion", async (t) => {
  const call = await api(t);
  const { token } = await call(
    "POST",
    "",
    { message: "Build a website ASAP." },
    null,
    201,
  );
  await call("POST", "/replies", { version: 1, message: "By Friday." }, token);
  const s = await call(
    "POST",
    "/review",
    { version: 2, decision: "accept" },
    token,
  );
  assert.equal(s.brief.unclear.length, 0);
  assert.ok(!s.brief.missing.includes("Deadline"));
  await call("POST", "/replies", { version: 3, message: "Add a blog." }, token);
  const after = await call(
    "POST",
    "/review",
    { version: 4, decision: "discard" },
    token,
  );
  assert.deepEqual(s.brief, after.brief);
});
test("apply the college website clarification unchanged through approval and export", async (t) => {
  const call = await api(t);
  const message = "Build a modern website quickly";
  const reply =
    "Our budget is ₹30,000. The deadline is 15 January 2027. The website is for college students. We prefer a minimalist blue-and-white design.";
  const start = await call("POST", "", { message }, null, 201);
  const { token } = start;
  const staged = await call(
    "POST",
    "/replies",
    { version: start.version, message: reply },
    token,
  );
  assert.deepEqual(staged.brief, start.brief);
  const { brief: b, conflicts } = staged.pending;
  assert.deepEqual(conflicts, []);
  assert.deepEqual(b.deliverables, [{ text: "Build a website", done: false }]);
  assert.deepEqual(
    b.confirmed.map((f) => f.text),
    ["Build a website", ...reply.slice(0, -1).split(". ")],
  );
  assert.deepEqual(b.unclear, []);
  assert.deepEqual(b.missing, [
    "Required pages and features",
    "Delivery time and time zone",
  ]);
  assert.equal(b.questions.length, 2);
  assert.match(b.questions[0].text, /pages and features/);
  assert.match(b.questions[1].text, /time and time zone/);
  assert.equal(b.title, "Website for college students");
  const accepted = await call(
    "POST",
    "/review",
    { version: staged.version, decision: "accept" },
    token,
  );
  assert.deepEqual(accepted.brief, b);
  await call(
    "POST",
    "/approve",
    { version: accepted.version, acknowledgeOpenItems: true },
    token,
  );
  const exported = await call("GET", "/export", undefined, token);
  assert.match(exported, /₹30,000/);
  assert.match(exported, /15 January 2027/);
  assert.match(exported, /Deliverables\n\[ \] Build a website\n\nMissing/);
  assert.doesNotMatch(
    exported,
    /modern|quickly|Unclear|Who will use|budget range/i,
  );
});

test("reject malformed inputs", async (t) => {
  const call = await api(t);
  for (const message of ["", null, 12, "a".repeat(6001), "!!!"])
    await call("POST", "", { message }, null, 400);
});
test("persist across independent connections", async (t) => {
  const dir = mkdtempSync(join(tmpdir(), "briefready-"));
  const env = { DB_PATH: join(dir, "test.sqlite") };
  try {
    const a = await api(t, env);
    const { token } = await a(
      "POST",
      "",
      { message: "Build a website." },
      null,
      201,
    );
    const b = await api(t, env);
    assert.equal((await b("GET", "", undefined, token)).version, 1);
  } finally {
    t.after(() => rmSync(dir, { recursive: true, force: true }));
  }
});
test("AI cannot replace restricted scope or promote disputed tasks before review", async (t) => {
  const previous = "Practice trades only";
  const incoming = "Allow real orders too";
  const product = "Build a dashboard";
  const fact = (text) => ({ text, quote: text });
  const task = (text) => ({ text, done: false });
  const call = await api(
    t,
    {
      AI_PROVIDER: "adaption",
      ADAPTION_API_KEY: "test",
      ADAPTION_MODEL: "qwen4-35b-a3b",
    },
    async (_, opts) => {
      const request = JSON.parse(opts.body);
      assert.equal(request.reasoning_effort, "none");
      const reply = JSON.parse(request.messages[1].content).current;
      const result = {
        brief: {
          title: "Dashboard",
          confirmed: [fact(product), fact(reply ? incoming : previous)],
          unclear: [],
          missing: [],
          questions: [],
          deliverables: reply
            ? [task(product), task(incoming)]
            : [task(product), task("Support practice trades only")],
        },
        conflicts: [],
      };
      return Response.json({
        choices: [{ message: { content: JSON.stringify(result) } }],
      });
    },
  );
  const initial = await call(
    "POST",
    "",
    { message: product + ". " + previous },
    null,
    201,
  );
  const { token } = initial;
  assert.deepEqual(initial.brief.deliverables, [task(product)]);
  const next = await call(
    "POST",
    "/replies",
    { version: initial.version, message: incoming },
    token,
  );
  assert.equal(next.pending.conflicts.length, 1);
  assert.deepEqual(next.pending.brief.deliverables, initial.brief.deliverables);
  assert.ok(next.pending.brief.confirmed.some((f) => f.text === previous));
  await call(
    "POST",
    "/review",
    { version: next.version, decision: "accept" },
    token,
    409,
  );
  const saved = await call(
    "POST",
    "/review",
    { version: next.version, decision: "discard" },
    token,
  );
  assert.deepEqual(saved.brief, initial.brief);
});

test("Adaption transport, bad quotes, invalid JSON, outage and timeout", async (t) => {
  const message = "Build a website";
  const payload = {
    brief: {
      title: "Web",
      confirmed: [{ text: "Website", quote: message }],
      unclear: [],
      missing: [],
      questions: [],
      deliverables: [{ text: "Website", done: false }],
    },
    conflicts: [],
  };
  let content = JSON.stringify(payload);
  const call = await api(
    t,
    {
      AI_PROVIDER: "adaption",
      ADAPTION_API_KEY: "fake",
      ADAPTION_MODEL: "test",
    },
    async (url, opts) => {
      assert.equal(opts.headers.Authorization, "Bearer fake");
      assert.equal(JSON.parse(opts.body).model, "test");
      assert.deepEqual(JSON.parse(opts.body).response_format, {
        type: "json_object",
      });
      if (content === "timeout")
        throw new DOMException("timeout", "TimeoutError");
      if (content === "offline")
        return new Response("private error", { status: 503 });
      return Response.json({ choices: [{ message: { content } }] });
    },
  );
  const { token, provider } = await call("POST", "", { message }, null, 201);
  assert.equal(provider, "adaption");
  for (content of [
    content.replace(message, "fake evidence"),
    "bad json",
    "offline",
    "timeout",
  ]) {
    const err = await call(
      "POST",
      "/replies",
      { message: "Include search", version: 1 },
      token,
      content === "timeout" ? 504 : 502,
    );
    assert.doesNotMatch(JSON.stringify(err), /private error|fake/);
  }
  assert.equal((await call("GET", "", undefined, token)).version, 1);
});
