import { useEffect, useState } from "react";
import {
  ArrowRight,
  Check,
  ChevronUp,
  FileCheck2,
  LockKeyhole,
  MessageSquareText,
  Save,
  Send,
  ShieldCheck,
  Download,
  Printer,
} from "lucide-react";
import BriefSheet from "./BriefSheet";
import Editor from "./Editor";
import { Copy, Modal, Provider, Summary } from "./ui";
import {
  approvalIssue,
  messageIssue,
  conflictRemains,
  pasteIssue,
  reviewFlags,
  labels,
} from "./model";

function OutputCheck({ flags, locked = false }) {
  const count = Object.keys(flags).length;
  if (!count) return null;
  return (
    <div className="quality" role="status">
      <strong>
        Check {count} {count === 1 ? "entry" : "entries"} against the client
        messages
      </strong>
      <p>{[...new Set(Object.values(flags))].join(" ")}</p>
      <p>
        {locked
          ? "This brief is locked. Start a new project with the original request to correct it."
          : "Review the highlighted entries below. Edit or remove errors and check for missing questions before approval."}
      </p>
    </div>
  );
}

function Approval({ p, close }) {
  const [ack, setAck] = useState(false);
  const b = p.state.brief;
  const open = b.unclear.length + b.questions.length + b.missing.length;
  return (
    <Modal title="Approve this brief?" onClose={close}>
      <p>
        Approval permanently locks the brief and its checklist. You can copy and
        download the approved text afterwards.
      </p>
      {open > 0 && (
        <>
          <h3>
            {open} open {open === 1 ? "item" : "items"}
          </h3>
          <div className="open">
            <Summary brief={b} openOnly />
          </div>
          <label className="check">
            <input
              type="checkbox"
              checked={ack}
              onChange={(e) => setAck(e.target.checked)}
            />
            I acknowledge these open items and want to include them in the
            approved brief.
          </label>
        </>
      )}
      <div className="actions">
        <button className="secondary" onClick={close}>
          Back to draft
        </button>
        <button
          className="primary"
          disabled={open > 0 && !ack}
          onClick={() => {
            close();
            p.approve(ack);
          }}
        >
          <LockKeyhole />
          Confirm approval
        </button>
      </div>
    </Modal>
  );
}

function Source({ p, quote }) {
  const { state, messages } = p;
  return (
    <aside>
      <section className="card source" id="source" tabIndex={-1}>
        <h3>
          <MessageSquareText />
          Client messages
        </h3>
        {messages.map((m, i) => {
          const index = quote ? m.indexOf(quote) : -1;
          return (
            <article key={i}>
              <h4>
                {i === 0
                  ? "Original request"
                  : i === state.messages.length
                    ? "Pending reply"
                    : "Reply " + i}
              </h4>
              <p>
                {index < 0 ? (
                  m
                ) : (
                  <>
                    {m.slice(0, index)}
                    <mark>{quote}</mark>
                    {m.slice(index + quote.length)}
                  </>
                )}
              </p>
            </article>
          );
        })}
      </section>
      {state.pending ? (
        <section className="card saved">
          <div className="row">
            <h3>Saved draft</h3>
            <Provider value={state.provider} />
          </div>
          <Summary brief={state.brief} />
        </section>
      ) : (
        <Reply p={p} />
      )}
    </aside>
  );
}

function Reply({ p }) {
  const [attempt, setAttempt] = useState(false);
  const questions = p.work.brief.questions;
  const pasted = pasteIssue(p.reply, [
    ...questions,
    ...p.state.brief.questions,
  ]);
  const issue = messageIssue(p.reply, p.state.messages) || pasted;
  const showIssue = !!(pasted || (attempt && issue));
  return (
    <form
      className="card reply"
      onSubmit={(e) => {
        e.preventDefault();
        setAttempt(true);
        if (!issue) p.stage();
      }}
    >
      <label htmlFor="client-reply">Client reply</label>
      <p className="instructions" id="reply-help">
        {questions.length > 0 && (
          <>
            Send the <a href="#questions">questions</a> to your client by email
            or chat.{" "}
          </>
        )}
        Paste only their answers here. You’ll see a preview before saving the
        reply.
      </p>
      <textarea
        id="client-reply"
        aria-describedby={showIssue ? "reply-help reply-error" : "reply-help"}
        aria-invalid={showIssue}
        rows={4}
        placeholder="Example: Our budget is ₹30,000. We need it by 15 January. Our audience is college students."
        value={p.reply}
        onChange={(e) => {
          p.setReply(e.target.value);
          setAttempt(false);
        }}
      />
      <small>{p.reply.trim().length} / 6,000</small>
      {showIssue && (
        <p id="reply-error" role="alert" className="error">
          {issue}
        </p>
      )}
      <button
        className="secondary w-full"
        disabled={!!p.issue || p.needsCheck || !!pasted}
      >
        <Send />
        Review reply
      </button>
      {p.dirty && <small>Changes will be saved before review.</small>}
    </form>
  );
}

function Pending({ p }) {
  const pending = p.state.pending;
  return (
    <section className="card pending">
      <div className="row">
        <h3>Proposed changes</h3>
        <Provider value={pending.provider} />
      </div>
      <dl className="changeSummary" aria-label="Saved and proposed counts">
        {Object.keys(labels).map((group) => {
          const before = p.state.brief[group].length;
          const after = p.work.brief[group].length;
          return (
            <div key={group}>
              <dt>{labels[group]}</dt>
              <dd>
                <span className="sr-only">Saved </span>
                {before}
                <span aria-hidden="true"> → </span>
                <span className="sr-only"> proposed </span>
                <strong>{after}</strong>
              </dd>
            </div>
          );
        })}
      </dl>
      <p>
        Compare the saved draft with the proposal below. Check for
        contradictions and remove superseded facts and tasks before applying.
      </p>
      {!pending.conflicts.length && (
        <p>No conflicts were flagged. The analysis may have missed a change.</p>
      )}
      {pending.conflicts.map((c, i) => (
        <div className="conflict" key={i}>
          <h4>{c.reason}</h4>
          <p>
            <strong>Previous</strong> {c.previous}
          </p>
          <p>
            <strong>Incoming</strong> {c.incoming}
          </p>
        </div>
      ))}
    </section>
  );
}

export function Review({ p }) {
  const { state, dirty, issue, needsCheck } = p;
  const pending = state.pending;
  const flags = reviewFlags(p.work.brief, p.messages, state.brief.questions);
  const flagged = Object.keys(flags).length > 0;
  const [checkedWork, setCheckedWork] = useState(null);
  const unchecked = flagged && checkedWork !== p.work;
  const [quote, setQuote] = useState("");
  const [approve, setApprove] = useState(false);
  const [verified, setVerified] = useState(false);
  const [back, setBack] = useState(null);
  useEffect(() => {
    setVerified(false);
  }, [p.work]);
  function highlight(value) {
    setBack(document.activeElement);
    setQuote(value);
    requestAnimationFrame(() => {
      const el =
        document.querySelector("#source mark") ??
        document.querySelector("#source");
      el.scrollIntoView({ block: "center" });
      document.querySelector("#source").focus({ preventScroll: true });
    });
  }
  const block =
    approvalIssue(p.work) ||
    (p.reply.trim() ? "Review or clear the unsent reply before approval." : "");
  const conflict = pending?.conflicts.some((c) =>
    conflictRemains(p.work.brief, c),
  );
  const resolve = pending && (pending.conflicts.length > 0 || dirty);
  return (
    <>
      <div className="row reviewHead">
        <div>
          <h1>{pending ? "Review reply" : "Review & edit"}</h1>
          <p>
            {pending
              ? "Review the proposal before changing the saved brief."
              : "Select a quote to check the client’s wording. Edit the draft before you approve it."}
          </p>
        </div>
        <a className="mobileSource" href="#source">
          <ChevronUp />
          Source
        </a>
      </div>
      <fieldset disabled={!!p.busy}>
        <div className="columns">
          <Source p={p} quote={quote} />
          <div className="editor">
            {pending && <Pending p={p} />}
            <OutputCheck flags={flags} />
            <Editor p={p} highlight={highlight} flags={flags} />
            {flagged && (
              <label className="card flagConfirm check">
                <input
                  type="checkbox"
                  checked={!unchecked}
                  onChange={(e) =>
                    setCheckedWork(e.target.checked ? p.work : null)
                  }
                />
                I checked the flagged entries against the original messages and
                want to keep them.
              </label>
            )}
          </div>
        </div>
        <div className="dock">
          <div className="dockInner">
            {unchecked && (
              <p className="warn">
                Review the <a href="#first-flag">flagged entries</a> and correct
                or confirm them below.
              </p>
            )}
            {issue && (
              <p role="alert" className="error">
                {issue}
              </p>
            )}
            {!pending ? (
              <div className="row">
                <div>
                  <strong className={dirty ? "warn" : "status"}>
                    {dirty ? (
                      "Unsaved changes"
                    ) : (
                      <>
                        <Check />
                        Saved
                      </>
                    )}
                  </strong>
                  {block && <small>{block}</small>}
                </div>
                <div className="actions">
                  <button
                    className="secondary"
                    disabled={!dirty || !!issue || needsCheck}
                    onClick={p.save}
                  >
                    <Save />
                    Save changes
                  </button>
                  <button
                    className="primary"
                    disabled={
                      dirty || !!issue || !!block || needsCheck || unchecked
                    }
                    onClick={() => setApprove(true)}
                  >
                    Approve brief
                    <ArrowRight />
                  </button>
                </div>
              </div>
            ) : (
              <>
                {conflict && (
                  <p className="warn">
                    Remove or correct one side of each conflict in the proposal.
                  </p>
                )}
                <div className="row">
                  <label className="check">
                    <input
                      type="checkbox"
                      checked={verified}
                      onChange={(e) => setVerified(e.target.checked)}
                    />
                    I’ve checked the proposal and removed outdated items.
                  </label>
                  <div className="actions">
                    <button
                      className="secondary"
                      disabled={needsCheck}
                      onClick={() => p.review("discard")}
                    >
                      Discard
                    </button>
                    <button
                      className="primary"
                      disabled={
                        !verified ||
                        !!issue ||
                        needsCheck ||
                        conflict ||
                        unchecked
                      }
                      onClick={() => p.review(resolve ? "resolve" : "accept")}
                    >
                      {resolve ? "Resolve" : "Accept"}
                      <Check />
                    </button>
                  </div>
                </div>
              </>
            )}
          </div>
        </div>
      </fieldset>
      {back && (
        <button
          className="return secondary"
          onClick={() => {
            back.focus();
            back.scrollIntoView({ block: "center" });
            setBack(null);
            setQuote("");
          }}
        >
          Back to quote
        </button>
      )}
      {approve && <Approval p={p} close={() => setApprove(false)} />}
    </>
  );
}

export function Approved({ p }) {
  function download() {
    const url = URL.createObjectURL(
      new Blob([p.output], { type: "text/plain;charset=utf-8" }),
    );
    const a = document.createElement("a");
    a.href = url;
    a.download = "BriefReady.txt";
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1500);
  }
  return (
    <section className="approved card">
      <div className="approvedHead">
        <div className="status">
          <ShieldCheck />
          Approved & locked
        </div>
        <h1>{p.state.brief.title}</h1>
        <OutputCheck flags={reviewFlags(p.state.brief, p.messages)} locked />
        <div className="actions">
          <Copy label="Copy brief" value={p.output} />
          <Copy
            label="Copy checklist"
            value={p.state.brief.deliverables
              .map((d) => (d.done ? "[x] " : "[ ] ") + d.text)
              .join("\n")}
          />
          <button className="secondary" disabled={!p.output} onClick={download}>
            <Download />
            Download .txt
          </button>
          <button className="primary" onClick={() => window.print()}>
            <Printer /> Print / Save PDF
          </button>
        </div>
      </div>
      <BriefSheet brief={p.state.brief} messages={p.messages} />
      {p.output ? (
        <details className="plainExport">
          <summary>Preview plain text</summary>
          <pre>{p.output}</pre>
        </details>
      ) : (
        <>
          {!p.busy && (
            <button className="secondary" onClick={p.exportBrief}>
              <FileCheck2 />
              Retry export
            </button>
          )}
        </>
      )}
    </section>
  );
}
