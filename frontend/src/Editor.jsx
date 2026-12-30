import { useState } from "react";
import {
  ArrowLeftRight,
  CircleCheck,
  CircleHelp,
  ListChecks,
  ListMinus,
  MessagesSquare,
  Pencil,
  Plus,
  TextQuote,
  Trash2,
} from "lucide-react";
import {
  limits,
  labels,
  priorities,
  itemIssue,
  wording,
  setEntry,
  removeEntry,
} from "./model";
import { Copy, Modal } from "./ui";

const groups = {
  confirmed: ["requirement", CircleCheck, "No confirmed scope yet."],
  unclear: ["unclear requirement", CircleHelp, "Nothing marked unclear."],
  missing: ["missing detail", ListMinus, "No gaps listed."],
  questions: ["question", MessagesSquare, "No questions listed."],
  deliverables: [
    "deliverable",
    ListChecks,
    "Add a task based on confirmed work.",
  ],
};

function EntryForm({ group, index, moving, p, close }) {
  const { work, messages } = p;
  const { brief, links } = work;
  const existing = index != null;
  const old = existing ? brief[moving ? "unclear" : group][index] : "";
  const [text, setText] = useState(wording(old));
  const [quote, setQuote] = useState(old.quote ?? "");
  const [priority, setPriority] = useState(old.priority ?? "medium");
  const [checked, setChecked] = useState(false);
  const [link, setLink] = useState(
    existing && !work.recheck[index] ? links[index] : -1,
  );
  const [selection, setSelection] = useState("");
  const [attempted, setAttempted] = useState(false);
  const fact = group === "confirmed" || group === "unclear";
  const task = group === "deliverables";
  const value = text.trim();
  const item = fact
    ? { text: value, quote: quote.trim() }
    : task
      ? { text: value, done: old.done ?? false }
      : group === "questions"
        ? { text: value, priority }
        : value;
  const issue =
    itemIssue(group, item, messages) ||
    (task && !brief.confirmed[link]
      ? "Choose the confirmed requirement behind this task."
      : "") ||
    (group === "confirmed" && !checked
      ? "Verify that the excerpt supports this requirement."
      : "");
  function submit(e) {
    e.preventDefault();
    setAttempted(true);
    if (issue) return;
    const base = moving ? removeEntry(work, "unclear", index) : work;
    p.update(setEntry(base, group, moving ? null : index, item, link));
    close();
  }
  return (
    <Modal
      title={
        (moving ? "Confirm " : existing ? "Edit " : "Add ") + groups[group][0]
      }
      onClose={close}
    >
      <form onSubmit={submit} className="entry">
        <label>
          Wording
          <textarea
            rows={2}
            data-focus
            value={text}
            onChange={(e) => {
              setText(e.target.value);
              setChecked(false);
            }}
          />
        </label>
        {fact && (
          <>
            <label>
              Exact source excerpt
              <textarea
                rows={2}
                value={quote}
                onChange={(e) => {
                  setQuote(e.target.value);
                  setChecked(false);
                }}
              />
            </label>
            <details>
              <summary>Select from client messages</summary>
              <div className="picker">
                {messages.map((m, i) => (
                  <textarea
                    readOnly
                    aria-label={"Source message " + (i + 1)}
                    rows={3}
                    key={i}
                    value={m}
                    onSelect={(e) => {
                      const el = e.currentTarget;
                      setSelection(m.slice(el.selectionStart, el.selectionEnd));
                    }}
                  />
                ))}
              </div>
              <button
                type="button"
                className="secondary"
                disabled={!selection.trim()}
                onClick={() => {
                  setQuote(selection);
                  setChecked(false);
                }}
              >
                Use selection
              </button>
            </details>
            {group === "confirmed" && (
              <label className="check">
                <input
                  type="checkbox"
                  checked={checked}
                  onChange={(e) => setChecked(e.target.checked)}
                />
                I verified that this wording is supported by the excerpt.
              </label>
            )}
          </>
        )}
        {group === "questions" && (
          <label>
            Priority
            <select
              value={priority}
              onChange={(e) => setPriority(e.target.value)}
            >
              {priorities.map((v) => (
                <option key={v}>{v}</option>
              ))}
            </select>
          </label>
        )}
        {task && (
          <label>
            Linked requirement
            <select
              value={link}
              onChange={(e) => setLink(Number(e.target.value))}
            >
              <option value={-1}>Select confirmed work</option>
              {brief.confirmed.map((f, i) => (
                <option value={i} key={i}>
                  {i + 1}. {f.text} — “{f.quote}”
                </option>
              ))}
            </select>
          </label>
        )}
        {attempted && issue && (
          <p role="alert" className="error">
            {issue}
          </p>
        )}
        <div className="actions">
          <button type="button" className="secondary" onClick={close}>
            Cancel
          </button>
          <button className="primary">
            {moving
              ? "Confirm requirement"
              : existing
                ? "Apply changes"
                : "Add item"}
          </button>
        </div>
      </form>
    </Modal>
  );
}

export default function Editor({ p, highlight, flags }) {
  const firstFlag = Object.keys(flags)[0];
  const { work, update } = p;
  const { brief, links } = work;
  const [form, setForm] = useState(null);
  const [removal, setRemoval] = useState(null);
  function toggle(index) {
    const deliverables = brief.deliverables.map((item, i) =>
      i === index ? { ...item, done: !item.done } : item,
    );
    update({ ...work, brief: { ...brief, deliverables } });
  }
  function remove(group, index, move = false) {
    const next = removeEntry(work, group, index);
    if (move) next.brief.unclear = [...brief.unclear, brief.confirmed[index]];
    if (group === "confirmed" && links.includes(index))
      setRemoval({
        move,
        next,
        count: links.filter((n) => n === index).length,
      });
    else update(next);
  }
  return (
    <>
      <div className="card titleCard">
        <label>
          Brief title
          <input
            value={brief.title}
            onChange={(e) =>
              update({ ...work, brief: { ...brief, title: e.target.value } })
            }
          />
        </label>
      </div>
      {Object.entries(groups).map(([group, [name, Icon, empty]]) => {
        const confirmed = group === "confirmed",
          unclear = group === "unclear",
          task = group === "deliverables";
        const list = brief[group];
        return (
          <section
            className={"card section " + group}
            key={group}
            id={group}
            tabIndex={-1}
          >
            <div className="row sectionHead">
              <h3>
                <Icon />
                {labels[group]} <span className="count">{list.length}</span>
              </h3>
              <button
                className="link"
                disabled={
                  list.length >= limits[group] ||
                  (task && !brief.confirmed.length)
                }
                aria-label={"Add " + name}
                onClick={() => setForm({ group })}
              >
                <Plus />
                Add
              </button>
            </div>
            {group === "questions" && list.length > 0 && !p.state.pending && (
              <p className="instructions">
                Copy these questions into your email or chat with the client.
                BriefReady won’t send them for you.
              </p>
            )}
            {!list.length && <p className="empty">{empty}</p>}
            {list.map((item, index) => {
              const text = wording(item);
              const edit = () => setForm({ group, index });
              return (
                <div
                  className={flags[group + index] ? "item flagged" : "item"}
                  key={index}
                  id={firstFlag === group + index ? "first-flag" : undefined}
                >
                  {task && (
                    <input
                      type="checkbox"
                      checked={item.done}
                      aria-label={text}
                      onChange={() => toggle(index)}
                    />
                  )}
                  <div className="grow min-w-0">
                    {item.priority && (
                      <span className={"priority " + item.priority}>
                        {item.priority}
                      </span>
                    )}
                    <span className={item.done ? "done" : "wording"}>
                      {text}
                    </span>
                    {flags[group + index] && (
                      <small className="warn">{flags[group + index]}</small>
                    )}
                    {item.quote && (
                      <button
                        className="quote"
                        onClick={() => highlight(item.quote)}
                        title="Show in client message"
                      >
                        <TextQuote />
                        <span>“{item.quote}”</span>
                      </button>
                    )}
                    {task && (
                      <button
                        className={
                          "taskLink " +
                          (links[index] < 0 || work.recheck[index]
                            ? "warn"
                            : "")
                        }
                        onClick={edit}
                      >
                        {links[index] < 0 || work.recheck[index]
                          ? "Link to confirmed work"
                          : "Linked to #" +
                            (links[index] + 1) +
                            " · " +
                            brief.confirmed[links[index]].text}
                      </button>
                    )}
                    {(confirmed || unclear) && (
                      <button
                        className="move"
                        disabled={
                          confirmed
                            ? brief.unclear.length >= 60
                            : brief.confirmed.length >= 60
                        }
                        onClick={() =>
                          confirmed
                            ? remove(group, index, true)
                            : setForm({
                                group: "confirmed",
                                index,
                                moving: true,
                              })
                        }
                      >
                        <ArrowLeftRight />
                        {confirmed ? "Move to unclear" : "Move to confirmed"}
                      </button>
                    )}
                  </div>
                  <div className="tools">
                    <button
                      className="icon"
                      aria-label={"Edit " + name + " " + (index + 1)}
                      title="Edit"
                      onClick={edit}
                    >
                      <Pencil />
                    </button>
                    <button
                      className="icon"
                      aria-label={"Remove " + name + " " + (index + 1)}
                      title="Remove"
                      onClick={() => remove(group, index)}
                    >
                      <Trash2 />
                    </button>
                  </div>
                </div>
              );
            })}
            {group === "questions" && list.length > 0 && (
              <div className="copyQuestions">
                <Copy
                  label="Copy questions"
                  value={list.map((q, i) => i + 1 + ". " + q.text).join("\n")}
                />
                {!p.state.pending && (
                  <a href="#client-reply">
                    Have their answers? Go to Client reply
                  </a>
                )}
              </div>
            )}
          </section>
        );
      })}
      {form && <EntryForm {...form} p={p} close={() => setForm(null)} />}
      {removal && (
        <Modal
          title={removal.move ? "Move to unclear?" : "Remove requirement?"}
          onClose={() => setRemoval(null)}
        >
          <p>
            This will also remove {removal.count} linked{" "}
            {removal.count === 1 ? "deliverable" : "deliverables"} from your
            checklist.
          </p>
          <div className="actions">
            <button className="secondary" onClick={() => setRemoval(null)}>
              Cancel
            </button>
            <button
              className="primary"
              onClick={() => {
                update(removal.next);
                setRemoval(null);
              }}
            >
              {removal.move ? "Move and remove task" : "Remove both"}
            </button>
          </div>
        </Modal>
      )}
    </>
  );
}
