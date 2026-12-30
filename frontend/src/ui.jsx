import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Check, Copy as CopyIcon, X } from "lucide-react";
import { labels, wording, ranked } from "./model";

export function Provider({ value }) {
  return (
    <span className="provider">
      <i className={value ? "" : "muted"} />
      {value === "adaption"
        ? "Adaption AI"
        : value === "local"
          ? "Local rules"
          : "Provider unavailable"}
    </span>
  );
}
export function Modal({ title, onClose, children, wide = false }) {
  const ref = useRef(null);
  useLayoutEffect(() => {
    const dialog = ref.current;
    const trigger = document.activeElement;
    dialog.showModal();
    const first = dialog.querySelector("[data-focus]");
    first?.focus();
    return () => {
      dialog.close();
      trigger?.focus({ preventScroll: true });
    };
  }, []);
  return (
    <dialog
      className={wide ? "wide" : ""}
      ref={ref}
      aria-labelledby="dialog-title"
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
    >
      <header className="row">
        <h2 id="dialog-title">{title}</h2>
        <button
          className="icon"
          type="button"
          aria-label="Close dialog"
          onClick={onClose}
        >
          <X />
        </button>
      </header>
      {children}
    </dialog>
  );
}
export function Copy({ label, value: content, disabled }) {
  const [fallback, setFallback] = useState(false);
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (copied) {
      const id = setTimeout(() => setCopied(false), 2400);
      return () => clearTimeout(id);
    }
  }, [copied]);
  async function copy() {
    try {
      await navigator.clipboard.writeText(content);
      setCopied(true);
    } catch {
      setFallback(true);
    }
  }
  return (
    <>
      <button
        type="button"
        className="secondary"
        onClick={copy}
        disabled={disabled || !content}
      >
        {copied ? <Check /> : <CopyIcon />}
        <span aria-live="polite">{copied ? "Copied!" : label}</span>
      </button>
      {fallback && (
        <Modal title={label} onClose={() => setFallback(false)}>
          <p>
            Clipboard access is blocked. Select the text and press Ctrl+C or use
            your device’s Copy command.
          </p>
          <textarea
            data-focus
            aria-label="Text to copy"
            rows={9}
            readOnly
            onFocus={(e) => e.target.select()}
            value={content}
          />
          <div className="actions">
            <button className="primary" onClick={() => setFallback(false)}>
              Done
            </button>
          </div>
        </Modal>
      )}
    </>
  );
}
export function Summary({ brief, openOnly = false }) {
  return (
    <div className="summary">
      {!openOnly && <h3>{brief.title}</h3>}
      {Object.entries(labels).map(([group, label]) => {
        const items =
          group === "questions" ? ranked(brief.questions) : brief[group];
        if (
          openOnly &&
          (["confirmed", "deliverables"].includes(group) || !items.length)
        )
          return null;
        return (
          <section key={group}>
            <h4>{label}</h4>
            {items.length ? (
              <ul>
                {items.map((item, i) => (
                  <li key={i}>
                    {item.priority && <b>{item.priority} · </b>}
                    {group === "deliverables" && (item.done ? "[x] " : "[ ] ")}
                    {wording(item)}
                    {item.quote && <small>“{item.quote}”</small>}
                  </li>
                ))}
              </ul>
            ) : (
              <small>None</small>
            )}
          </section>
        );
      })}
    </div>
  );
}
export function Comparison({ p }) {
  const { latest, state, work } = p;
  const keep =
    latest.status === "draft" &&
    ((!latest.pending && !state.pending) ||
      (latest.pending &&
        state.pending &&
        latest.pending.message === state.pending.message));
  return (
    <Modal wide title="Compare versions" onClose={p.closeComparison}>
      <p>
        Loading the server version replaces your local changes. Keeping your
        edits will use the latest version number. Check both drafts before your
        next save.
      </p>
      <div className="compare">
        <div>
          <h3>Your edits · v{state.version}</h3>
          <Summary brief={work.brief} />
        </div>
        <div>
          <h3>
            Latest · v{latest.version} ·{" "}
            {latest.pending ? "pending" : latest.status}
          </h3>
          {latest.pending && <p>{latest.pending.message}</p>}
          <Summary brief={latest.pending?.brief ?? latest.brief} />
        </div>
      </div>
      <div className="actions">
        <button className="secondary" onClick={() => p.useLatest(false)}>
          Load server version
        </button>
        {keep && (
          <button className="primary" onClick={() => p.useLatest(true)}>
            Keep my edits
          </button>
        )}
      </div>
    </Modal>
  );
}
