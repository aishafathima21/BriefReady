import test from "node:test";
import assert from "node:assert/strict";
import { analyzer, supported } from "./analysis.js";

const analyse = analyzer({ AI_PROVIDER: "local" });
const initial = "Build a modern website quickly";

test("booking conversation keeps both requested actions linked to the client's words", async () => {
  const start =
    "Create an appointment booking app for our pet grooming salon. Include a calendar of available slots. We need it soon.";
  const first =
    "The app is for local dog and cat owners. They should be able to book and reschedule grooming appointments. We need Android and iOS.";
  const last =
    "Our budget is ₹85,000. Please deliver by 20 March 2027 at 4 PM IST. Add SMS reminders before each appointment.";
  const original = await conversation(start);
  assert.ok(original.missing.includes("Audience"));
  const partial = await conversation(start, first);
  assert.deepEqual(partial.missing, ["Deadline", "Budget"]);
  const b = await conversation(start, first, last);
  assert.deepEqual(b.questions, []);
  assert.deepEqual(b.missing, []);
  assert.deepEqual(b.unclear, []);
  assert.deepEqual(
    b.deliverables.map((d) => d.text),
    [
      "Create an appointment booking app for our pet grooming salon",
      "Include a calendar of available slots",
      "They should be able to book and reschedule grooming appointments",
      "Add SMS reminders before each appointment",
    ],
  );
  for (const task of b.deliverables)
    assert.ok(
      b.confirmed.some((f) => f.text === task.text && f.quote === task.text),
    );
});

test("audience and capability cues work across unrelated domains", async () => {
  for (const [who, action] of [
    [
      "The portal is intended for independent ceramic artists",
      "Artists must be able to upload and price their work",
    ],
    [
      "It will be used by night shift warehouse crews",
      "They need to be able to scan parcels",
    ],
    [
      "Volunteer coordinators will use the app",
      "They should be able to cancel shifts",
    ],
    [
      "Target audience: rural cooperatives",
      "Members should be able to compare bids",
    ],
  ]) {
    const b = await conversation("Build a portal.", who + ". " + action + ".");
    assert.ok(!b.missing.includes("Audience"), who);
    assert.ok(!b.missing.includes("Required pages and features"), action);
    assert.deepEqual(
      b.deliverables.map((d) => d.text),
      ["Build a portal", action],
    );
  }
});

test("platform, cost, uncertain audiences and prohibitions don't create users or work", async () => {
  for (const reply of [
    "The app is for Android and iOS.",
    "The audience is undecided.",
    "It is for internal use.",
    "The budget is for six months.",
    "We should be able to deliver by Friday.",
    "They should not be able to export data.",
  ]) {
    const b = await conversation("Build an app.", reply);
    assert.ok(b.missing.includes("Audience"), reply);
    assert.equal(b.deliverables.length, 1, reply);
  }
});
const dashboard = "Build a dashboard like Zerodha. Include a watchlist.";

test("a clarified reference closes the dashboard brief after discarding real orders", async () => {
  const practice = "Practice trades only";
  const current = await conversation(dashboard, practice);
  const conflict = await analyse({
    current,
    messages: [dashboard, practice, "Allow real orders too"],
  });
  assert.equal(conflict.conflicts.length, 1);
  assert.ok(current.unclear.some((item) => item.text === "like Zerodha"));
  const answer =
    "The Zerodha reference means a watchlist beside a price chart. The dashboard is for college students. Students can track prices and practise simulated trades. The market data source is a sample price feed supplied by the instructor. The platform is desktop web. Our budget is ₹30,000. The deadline is 15 January 2027 at 5 PM IST.";
  const b = await conversation(dashboard, practice, answer);
  assert.deepEqual(b.unclear, []);
  assert.deepEqual(b.questions, []);
  assert.deepEqual(b.missing, []);
  assert.deepEqual(b.deliverables, current.deliverables);
  assert.ok(b.confirmed.some((item) => item.quote === answer.split(".")[0]));
  assert.ok(b.confirmed.some((item) => item.text === practice));
});

test("only concrete explanations of the same reference retire its question", async () => {
  for (const reply of [
    "The Kite reference means a watchlist beside a price chart.",
    "The Zerodha reference means a modern interface.",
    "The Zerodha reference means we have not decided on a chart.",
    "Use a watchlist beside a chart.",
  ]) {
    const b = await conversation(dashboard, reply);
    assert.ok(b.unclear.some((item) => item.text === "like Zerodha"));
    assert.ok(b.questions.some((item) => item.text.includes("like Zerodha")));
  }
  const b = await conversation(
    "Build a board like Trello.",
    "By “like Trello” we mean cards arranged in columns.",
  );
  assert.deepEqual(b.unclear, []);
  assert.ok(b.missing.includes("Budget"));
  assert.ok(
    b.confirmed.some((item) => item.text.includes("cards arranged in columns")),
  );
});

// Round 1 slide 9. Compare against explicit expected work, including negative
// controls. Quote presence alone would not catch an invented task.
const checklistCases = [
  [
    "Build a dashboard like Zerodha. Include a watchlist.",
    ["Build a dashboard", "Include a watchlist"],
  ],
  [initial, ["Build a website"]],
  ["Create a shop. Budget is INR 40,000.", ["Create a shop"]],
  ["Develop an app. No real trades.", ["Develop an app"]],
  ["Design a logo. The deadline is Friday.", ["Design a logo"]],
  [
    "Build a booking system. Add email reminders.",
    ["Build a booking system", "Add email reminders"],
  ],
  ["The website is for college students. We prefer a minimalist design.", []],
  [
    "Build a website. Add a contact form. Add a contact form.",
    ["Build a website", "Add a contact form"],
  ],
  ["What budget range should the project fit? Who will use the product?", []],
  [
    "Create a portal. Do not add a login. Include search.",
    ["Create a portal", "Include search"],
  ],
];
for (const [message, expected] of checklistCases) {
  test("Round 1 checklist — " + message, async () => {
    const brief = await conversation(message);
    assert.deepEqual(
      brief.deliverables.map((d) => d.text),
      expected,
    );
  });
}

test("excluding input methods does not cancel features that display prices", async () => {
  const initial =
    "Display a watchlist beside a price chart. Allow students to track prices. Use sample prices supplied by the instructor. Practice trades only.";
  const reply =
    "The instructor will upload a CSV file containing stock symbols and sample prices. No external API or manual price entry is required. All trading will remain simulated using virtual money.";
  const current = await conversation(initial);
  const proposal = await analyse({ current, messages: [initial, reply] });
  assert.deepEqual(proposal.conflicts, []);
  for (const [old, incoming] of [
    [
      "Use an external API",
      "No external API or manual price entry is required",
    ],
    [
      "Allow manual price entry",
      "No external API or manual price entry is required",
    ],
    ["Include a price chart", "Remove the price chart"],
    ["Include SMS reminders", "SMS reminders are not required"],
    ["No file uploads", "Enable file uploads"],
  ]) {
    const previous = await conversation(old);
    const result = await analyse({
      current: previous,
      messages: [old, incoming],
    });
    assert.equal(result.conflicts.length, 1, old);
  }
});

test("practice and live order reversals need review in either direction", async () => {
  for (const [previous, incoming, count] of [
    ["Practice trades only", "Allow real orders too", 1],
    ["Allow live trading", "Simulated trading only", 1],
    ["Practice trades only", "No real orders", 0],
    [
      "Practice trades only — no real trading",
      "All trading will remain simulated using virtual money",
      0,
    ],
    [
      "All trading will remain simulated using virtual money",
      "Allow real orders too",
      1,
    ],
    ["Practice trades only", "Add a watchlist", 0],
  ]) {
    const current = await conversation(previous);
    const proposal = await analyse({ current, messages: [previous, incoming] });
    assert.equal(proposal.conflicts.length, count);
    assert.deepEqual(
      current.confirmed.map((f) => f.text),
      [previous],
    );
  }
});

async function conversation(...messages) {
  let current = null;
  const history = [];
  for (const message of messages) {
    history.push(message);
    const result = await analyse({ messages: history, current });
    current = result.brief;
    assert.ok(supported(current, history));
  }
  return current;
}

test("partial replies clear only the corresponding generated questions", async () => {
  const when = "We need it by 18 March 2027.";
  const partial = await conversation(initial, when);
  assert.deepEqual(
    partial.unclear.map((f) => f.text),
    ["modern"],
  );
  assert.ok(partial.missing.includes("Budget"));
  assert.ok(partial.missing.includes("Audience"));
  assert.ok(partial.missing.includes("Delivery time and time zone"));
  assert.doesNotMatch(
    partial.questions.map((q) => q.text).join(" "),
    /quickly|exact delivery date/,
  );
  const style = await conversation(
    initial,
    "Use a minimalist design with blue and white colours.",
  );
  assert.deepEqual(
    style.unclear.map((f) => f.text),
    ["quickly"],
  );
  assert.ok(style.missing.includes("Deadline"));
  assert.doesNotMatch(style.questions.map((q) => q.text).join(" "), /modern/);
});

test("follow-up answers retire the remaining feature and delivery time questions", async () => {
  const b = await conversation(
    initial,
    "The site is for university students. By February 5, 2027. Budget USD 4,000. We prefer a monochrome theme.",
    "Include a course directory. Add a contact form. Delivery at 17:00 UTC.",
  );
  assert.deepEqual(b.unclear, []);
  assert.deepEqual(b.missing, []);
  assert.deepEqual(b.questions, []);
  assert.deepEqual(
    b.deliverables.map((d) => d.text),
    ["Build a website", "Include a course directory", "Add a contact form"],
  );
});

test("a pasted numbered question list does not create facts, tasks, or apparent answers", async () => {
  const current = await conversation(initial);
  const copied = current.questions
    .map((q, i) => i + 1 + ". " + q.text)
    .join("\n");
  assert.deepEqual(await conversation(initial, copied), current);
  const undecided = await conversation(
    initial,
    "Budget TBD. Deadline not decided. No design preference yet.",
  );
  assert.ok(undecided.missing.includes("Budget"));
  assert.ok(undecided.missing.includes("Deadline"));
  assert.equal(undecided.deliverables.length, 1);
});

test("numbered answers preserve evidence and decimal values without extra tasks", async () => {
  const b = await conversation(
    "Create a website.",
    "1. Audience: teachers\n2. Budget: $1200.50\n3. Platform: Web browsers only\n4. The app should include search.",
  );
  assert.ok(b.confirmed.some((f) => f.quote === "Budget: $1200.50"));
  assert.equal(b.confirmed.length, 5);
  assert.deepEqual(
    b.deliverables.map((d) => d.text),
    ["Create a website", "The app should include search"],
  );
});

test("preserve reviewer edits, checked tasks and unrelated questions over repeated replies", async () => {
  const current = await conversation(initial);
  current.title = "Campus";
  current.deliverables[0].done = true;
  current.questions.push({
    priority: "low",
    text: "Who owns the design files?",
  });
  const reply =
    "The website is for medical students. Use a minimalist layout. Build a website.";
  const result = await analyse({ messages: [initial, reply], current });
  const repeated = await analyse({
    messages: [initial, reply, reply],
    current: result.brief,
  });
  assert.deepEqual(result.brief, repeated.brief);
  assert.deepEqual(result.brief.deliverables, current.deliverables);
  assert.equal(result.brief.title, "Campus");
  assert.ok(
    result.brief.questions.some((q) => q.text === "Who owns the design files?"),
  );
  assert.equal(current.unclear.length, 2);
});
