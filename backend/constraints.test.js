import test from "node:test";
import assert from "node:assert/strict";
import { analyzer } from "./analysis.js";

const missing = ["Budget", "Deadline", "Audience"];
const analyze = analyzer(
  { AI_PROVIDER: "adaption", ADAPTION_API_KEY: "test", ADAPTION_MODEL: "test" },
  async () => ({
    ok: true,
    json: async () => ({
      choices: [
        {
          message: {
            content: JSON.stringify({
              brief: {
                title: "Classroom",
                confirmed: [],
                deliverables: [],
                unclear: [],
                missing,
                questions: [
                  "What budget range should we use?",
                  "What is the delivery date and time zone?",
                  "What is the delivery format?",
                ].map((text) => ({ text, priority: "high" })),
              },
              conflicts: [],
            }),
          },
        },
      ],
    }),
  }),
);
test("urgency is not a task and a real feature with timing survives", async () => {
  for (const timing of ["ASAP", "Delivery: as soon as possible", "Urgently"]) {
    const feature = "Build a booking form ASAP";
    const items = [feature, timing];
    const generated = {
      title: "Bookings",
      confirmed: items.map((text) => ({ text, quote: text })),
      deliverables: items.map((text) => ({ text, done: false })),
      unclear: [], questions: [], missing: [],
    };
    const run = analyzer(
      { AI_PROVIDER: "adaption", ADAPTION_API_KEY: "test", ADAPTION_MODEL: "test" },
      async () => Response.json({ choices: [{ message: {
        content: JSON.stringify({ brief: generated, conflicts: [] }),
      } }] }),
    );
    const { brief } = await run({ messages: [items.join(". ")] });
    assert.deepEqual(brief.deliverables, [generated.deliverables[0]]);
    assert.deepEqual(brief.confirmed, [generated.confirmed[0]]);
    assert.deepEqual(brief.unclear, [generated.confirmed[1]]);
  }
});

test("recover quoted middle sentences and keep unrelated gaps", async () => {
  const { brief } = await analyze({
    messages: [
      "Build a simulator.",
      "Use sample data. Our budget is ₹30,000. The deadline is 15 January 2027 at 5 PM IST. Use virtual funds.",
    ],
  });
  assert.deepEqual(
    brief.confirmed.map((f) => f.quote),
    ["Our budget is ₹30,000", "The deadline is 15 January 2027 at 5 PM IST"],
  );
  assert.deepEqual(brief.missing, ["Audience"]);
  assert.deepEqual(
    brief.questions.map((q) => q.text),
    ["What is the delivery format?"],
  );
});
test("do not close uncertain or partial answers", async () => {
  const { brief } = await analyze({
    messages: ["Our tentative budget is $500. Deadline is 15 January at 4 PM."],
  });
  assert.deepEqual(brief.missing, missing);
  assert.equal(brief.confirmed.length, 0);
});
test("retain a carried task's evidence and recover an omitted quoted capability", async () => {
  const quote = "Visitors can browse available classes";
  const task = { text: "Include a calendar", done: true };
  const current = {
    title: "Portal",
    confirmed: [{ text: task.text, quote: task.text }],
    unclear: [],
    missing: [],
    questions: [],
    deliverables: [task],
  };
  const result = {
    brief: {
      ...current,
      confirmed: [{ text: quote, quote }],
      deliverables: [{ ...task, done: false }],
    },
    conflicts: [],
  };
  const run = analyzer(
    {
      AI_PROVIDER: "adaption",
      ADAPTION_API_KEY: "test",
      ADAPTION_MODEL: "test",
    },
    async () =>
      Response.json({
        choices: [{ message: { content: JSON.stringify(result) } }],
      }),
  );
  const { brief } = await run({ current, messages: [task.text, quote] });
  assert.deepEqual(brief.deliverables, [task, { text: quote, done: false }]);
  assert.deepEqual(brief.confirmed[1], current.confirmed[0]);
});
