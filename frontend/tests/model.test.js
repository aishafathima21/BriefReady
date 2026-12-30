import test from "node:test";
import assert from "node:assert/strict";
import { briefReady } from "../src/services/client.js";

test("retry a rejected analysis once, never replay uncertain writes or quota failures", async (t) => {
  const responses = [502, 200, 504, 504, 429, 0];
  const mock = t.mock.method(globalThis, "fetch", async () => {
    const status = responses.shift();
    if (!status) throw Error("Disconnected");
    if (status === 200) return Response.json({ token: "test" });
    const error = status === 502
      ? "Analysis failed or returned invalid evidence. Retry or check provider configuration."
      : "Analysis timed out";
    return Response.json({ error }, { status });
  });
  const api = briefReady();
  await api.create("Test");
  assert.equal(mock.mock.callCount(), 2);
  await assert.rejects(api.reply(1, "Test"), { status: 504 });
  assert.equal(mock.mock.callCount(), 4);
  await assert.rejects(api.reply(1, "Test"), { status: 429 });
  await assert.rejects(api.reply(1, "Test"), /Disconnected/);
  assert.equal(mock.mock.callCount(), 6);
});
import {
  apiOrigin,
  approvalIssue,
  conflictRemains,
  failure,
  factValue,
  itemIssue,
  messageIssue,
  pasteIssue,
  reviewFlags,
  ranked,
  removeEntry,
  setEntry,
  validate,
  workspace,
} from "../src/model.js";

const messages = ["Create an app. Budget $100.", "Include search."];
const fact = (text) => ({ text, quote: text });

test("approved sheet displays each budget and deadline label once", () => {
  assert.equal(factValue("Budget", "Budget ₹24,000"), "₹24,000");
  const date = "22 February 2027 at 6 PM IST";
  assert.equal(factValue("Deadline", "Deadline " + date), date);
  assert.equal(factValue("Deadline", "The deadline is: " + date), date);
  assert.equal(factValue("Budget", "Our budget is up to $500"), "up to $500");
  assert.equal(factValue("Budget", "BUDGET: €700"), "€700");
  assert.equal(factValue("Budget", "Within budget"), "Within budget");
  assert.equal(factValue("Deadline", "Deadline"), "Deadline");
  assert.equal(factValue("Requirement", "Budget ₹500"), "Budget ₹500");
});
const task = (text) => ({ text, done: false });

test("copied questions are caught even with changed numbering or quotation marks", () => {
  const questions = [
    { text: "What would “modern” mean?" },
    { text: "What budget would fit?" },
  ];
  for (const paste of [
    "1. What would “modern” mean?\n2. What budget would fit?",
    "What budget would fit?",
    "• WHAT would modern mean",
    "1) What budget would fit? ₹30,000",
  ]) {
    assert.match(pasteIssue(paste, questions), /client’s answers/);
  }
  assert.ok(pasteIssue("1. How much?\n2. By when?"));
  assert.equal(
    pasteIssue("1. Budget ₹30,000\n2. Deadline Friday", questions),
    "",
  );
  assert.equal(pasteIssue("Can you include a contact form?", questions), "");
});

test("review identifies stray numbering, repeated ambiguities and questions in confirmed work", () => {
  const content = {
    confirmed: [
      fact("Build a website"),
      fact("1"),
      fact("What budget would fit"),
      fact("2027"),
    ],
    unclear: [fact("modern"), fact("Modern")],
    questions: [],
  };
  const flags = reviewFlags(content, ["1. What budget would fit?", "2027"]);
  assert.deepEqual(Object.keys(flags), [
    "confirmed1",
    "confirmed2",
    "unclear1",
  ]);
});
const brief = {
  title: "Store",
  confirmed: [
    fact("Create an app"),
    fact("Budget $100"),
    fact("Include search"),
  ],
  unclear: [],
  questions: [],
  missing: [],
  deliverables: [task("Create an app"), task("Include search")],
};
test("origin uses localhost only as a development default", () => {
  assert.equal(apiOrigin("", false), "");
  assert.equal(apiOrigin(" ", true), "http://127.0.0.1:4000");
  assert.equal(
    apiOrigin(" https://api.example.com/// ", false),
    "https://api.example.com",
  );
  for (const raw of [
    "https://example.com/api",
    "bad",
    "file:///test",
    "https://user:pw@example.org",
  ])
    assert.equal(apiOrigin(raw, true), "");
});
test("trim, Unicode and limits match the server", () => {
  for (const bad of [" ", "a", "!?", "a".repeat(6001)])
    assert.ok(messageIssue(bad));
  for (const ok of [" 你好 ", "42", "a".repeat(6000)])
    assert.equal(messageIssue(ok), "");
  assert.ok(messageIssue("OK", Array(30).fill("Hi")));
  assert.ok(messageIssue("OK", Array(5).fill("t".repeat(6000))));
});
test("validate title, line, list and priority limits", () => {
  assert.equal(validate(brief, messages), "");
  for (const changes of [
    { title: "" },
    { title: "x".repeat(161) },
    { missing: ["x".repeat(1001)] },
    { missing: Array(41).fill("gap") },
    { questions: [{ priority: "other", text: "Who?" }] },
    { deliverables: Array(61).fill(task("test")) },
  ])
    assert.ok(validate({ ...brief, ...changes }, messages));
  assert.deepEqual(
    ranked([
      { priority: "low" },
      { priority: "high" },
      { priority: "medium" },
    ]).map((x) => x.priority),
    ["high", "medium", "low"],
  );
});
test("require exact evidence in a single message, including a staged reply when supplied", () => {
  for (const quote of ["", "create", "app. Budget $100.Include"])
    assert.ok(itemIssue("confirmed", fact(quote), messages));
  assert.ok(itemIssue("unclear", fact("Monday"), messages));
  assert.equal(
    itemIssue("unclear", fact("Monday"), [...messages, "By Monday."]),
    "",
  );
});
test("removal cascades linked tasks, reindexes survivors and never creates a budget task", () => {
  const next = removeEntry(workspace(brief), "confirmed", 0);
  assert.deepEqual(next.links, [1]);
  assert.deepEqual(next.brief.deliverables, [task("Include search")]);
  assert.equal(approvalIssue(next), "");
  assert.ok(approvalIssue(removeEntry(next, "confirmed", 1)));
  assert.equal(brief.deliverables.length, 2);
});
test("non-matching and ambiguous tasks need review and links do not enter the payload", () => {
  const other = {
    ...brief,
    confirmed: [...brief.confirmed, brief.confirmed[0]],
    deliverables: [task("Create an app"), task("Search")],
  };
  const initial = workspace(other);
  assert.ok(approvalIssue(initial));
  assert.deepEqual(initial.links, [-1, -1]);
  const linked = setEntry(
    setEntry(initial, "deliverables", 0, other.deliverables[0], 0),
    "deliverables",
    1,
    other.deliverables[1],
    2,
  );
  assert.equal(approvalIssue(linked), "");
  assert.deepEqual(linked.brief, other);
  assert.ok(approvalIssue(workspace(linked.brief)));
});
test("edits and proposals recheck links without losing checked states", () => {
  const w = setEntry(
    workspace(brief),
    "deliverables",
    0,
    { text: "Build app", done: true },
    0,
  );
  const edited = setEntry(w, "confirmed", 0, fact("Create"), -1);
  assert.ok(approvalIssue(edited));
  assert.equal(edited.brief.deliverables[0].done, true);
  assert.deepEqual(removeEntry(edited, "confirmed", 0).brief.deliverables, [
    task("Include search"),
  ]);
  assert.deepEqual(
    workspace({ ...w.brief, confirmed: w.brief.confirmed.slice(1) }, w).links,
    [-1, 1],
  );
});
test("superseded tasks as well as facts count toward conflicting scope", () => {
  const c = { previous: "Old", incoming: "New" };
  const b = { ...brief, confirmed: [fact("New")], deliverables: [task("Old")] };
  assert.ok(conflictRemains(b, c));
  assert.equal(conflictRemains({ ...b, deliverables: [] }, c), false);
});
test("failures offer recovery without exposing internal details", () => {
  for (const status of [400, 401, 404, 409, 429, 502, 504, 500, undefined]) {
    const message = failure({ status, message: "private" });
    assert.ok(message);
    assert.doesNotMatch(message, /private/);
  }
  assert.equal(
    failure({ status: 422, message: "Invalid quote" }),
    "Invalid quote",
  );
});
test("unique grounded task paraphrases survive a proposal and reload", () => {
  const b = {
    ...brief,
    confirmed: [
      "Watchlist beside a price chart layout",
      "Students can track prices and practise simulated trades",
      "Market data from a sample price feed supplied by the instructor",
    ].map(fact),
    deliverables: [
      "Include a price chart beside the watchlist",
      "Enable tracking prices",
      "Enable practice simulated trades",
      "Integrate sample price feed supplied by instructor",
    ].map(task),
  };
  assert.deepEqual(workspace(b).links, [0, 1, 1, 2]);
  assert.deepEqual(
    workspace({ ...b, confirmed: b.confirmed.toReversed() }, workspace(b))
      .links,
    [2, 1, 1, 0],
  );
});
test("match a CSV upload task to an instructor who uploads the data", () => {
  const b = {
    ...brief,
    confirmed: [
      fact(
        "Instructor uploads a CSV file containing stock symbols and sample prices",
      ),
      fact(
        "Watchlist, chart, CSV upload and practice simulator are the entire scope",
      ),
    ],
    deliverables: [
      task("Enable instructor CSV upload of stock symbols and sample prices"),
    ],
  };
  assert.deepEqual(workspace(b).links, [0]);
  assert.deepEqual(
    workspace({ ...b, confirmed: [b.confirmed[1]] }).links,
    [-1],
  );
});
test("link active tasks to unique passive descriptions without guessing", () => {
  const b = {
    ...brief,
    confirmed: [
      "Watchlist displayed beside a price chart (reference explained)",
      "Appointments booked online",
      "No statements exported",
    ].map(fact),
    deliverables: [
      "Display a watchlist beside a price chart",
      "Book appointments online",
      "Export statements",
    ].map(task),
  };
  assert.deepEqual(workspace(b).links, [0, 1, -1]);
  assert.deepEqual(workspace({
    ...b,
    confirmed: [fact("Watchlist beside a price chart")],
    deliverables: [task("Show a watchlist beside a price chart")],
  }).links, [0]);
  const competing = [...b.confirmed, fact("Watchlist displayed beside a daily price chart")];
  assert.equal(workspace({ ...b, confirmed: competing }).links[0], -1);
});
test("refuse competing or negative evidence", () => {
  const b = {
    ...brief,
    confirmed: [
      "No live orders",
      "Daily price chart",
      "Hourly price chart",
    ].map(fact),
    deliverables: ["Enable live orders", "Add price chart"].map(task),
  };
  assert.deepEqual(workspace(b).links, [-1, -1]);
});
