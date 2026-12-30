import { ArrowRight, Check, MessageSquareQuote } from "lucide-react";
import { factValue } from "./model.js";

function Evidence({ item, messages }) {
  if (!item?.quote) return null;
  const sources = messages.flatMap((message, index) =>
    message.includes(item.quote)
      ? [index ? "Reply " + index : "Original request"]
      : [],
  );
  return (
    <details className="evidence">
      <summary>
        <MessageSquareQuote aria-hidden="true" />
        {sources.join(" · ") || "Source quote"}
      </summary>
      <blockquote>“{item.quote}”</blockquote>
    </details>
  );
}

function category(text) {
  if (/\b(budget|cost|spend|pricing)\b/i.test(text)) return "Budget";
  if (/\b(deadline|due date|due by)\b/i.test(text)) return "Deadline";
  if (/\b(delivery|deliver by|launch date)\b/i.test(text)) return "Delivery";
  if (/\b(audience|target users|users are|is for)\b/i.test(text))
    return "Audience";
  if (/\b(design|style|theme|palette)\b/i.test(text)) return "Design";
  if (/\bplatform\b/i.test(text)) return "Platform";
  return "Requirement";
}

export default function BriefSheet({ brief, messages }) {
  const { confirmed, deliverables, unclear, missing, questions } = brief;
  // Only combine identical lines with one unambiguous source. Keep edited wording intact.
  const tasks = deliverables.map((task) => {
    const matches = confirmed.filter((item) => item.text === task.text);
    return { ...task, source: matches.length === 1 ? matches[0] : null };
  });
  const facts = confirmed.filter(
    (item) => !tasks.some((task) => task.source === item),
  );
  const pending = unclear.length + missing.length + questions.length;
  return (
    <article className="briefSheet" aria-label="Approved brief">
      <dl className="briefStats">
        {[
          [confirmed.length, "Confirmed"],
          [tasks.length, "Deliverables"],
          [questions.length, "Open questions"],
        ].map(([value, label]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
      {facts.length > 0 && (
        <section>
          <h2>Project details</h2>
          <dl className="briefFacts">
            {facts.map((item, i) => {
              const label = category(item.text);
              return (
                <div key={i}>
                  <dt>{label}</dt>
                  <dd>
                    {factValue(label, item.text)}
                    <Evidence item={item} messages={messages} />
                  </dd>
                </div>
              );
            })}
          </dl>
        </section>
      )}
      <section>
        <h2>Deliverables</h2>
        {!tasks.length && <p>No deliverables listed.</p>}
        <ul className="briefTasks">
          {tasks.map((task, i) => (
            <li key={i}>
              {task.done ? (
                <Check aria-hidden="true" />
              ) : (
                <ArrowRight aria-hidden="true" />
              )}
              <div>
                {task.text}
                <Evidence item={task.source} messages={messages} />
              </div>
              <span>{task.done ? "Done" : "To do"}</span>
            </li>
          ))}
        </ul>
      </section>
      {pending > 0 && (
        <section className="briefOpen">
          {[
            ["Unclear requirements", unclear.map((item) => item.text)],
            ["Missing details", missing],
            [
              "Open questions",
              questions.map((q) => (
                <>
                  <strong>{q.priority} · </strong>
                  {q.text}
                </>
              )),
            ],
          ].map(
            ([label, rows]) =>
              rows.length > 0 && (
                <div key={label}>
                  <h2>{label}</h2>
                  <ul>
                    {rows.map((row, i) => (
                      <li key={i}>{row}</li>
                    ))}
                  </ul>
                </div>
              ),
          )}
        </section>
      )}
    </article>
  );
}
