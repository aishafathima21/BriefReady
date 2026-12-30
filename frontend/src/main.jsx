import { useState, useEffect } from "react";
import { createRoot } from "react-dom/client";
import {
  ArrowRight,
  Check,
  CircleHelp,
  LoaderCircle,
  MessageSquareText,
  Plus,
  ShieldCheck,
  WandSparkles,
} from "lucide-react";
import "@fontsource-variable/dm-sans";
import "./styles.css";
import { origin, useProject } from "./useProject";
import { sample, messageIssue } from "./model";
import { Modal, Comparison, Provider } from "./ui";
import { Review, Approved } from "./Review";

function Steps({ step }) {
  return (
    <ol className="steps" aria-label="Brief progress">
      {["New request", "Review & edit", "Approve & export"].map((s, i) => (
        <li
          key={s}
          aria-current={i === step ? "step" : undefined}
          className={i < step ? "complete" : ""}
        >
          <span>{i < step ? <Check /> : i + 1}</span>
          {s}
        </li>
      ))}
    </ol>
  );
}

function Request({ p }) {
  const [message, setMessage] = useState("");
  const [attempt, setAttempt] = useState(false);
  const [help, setHelp] = useState(false);
  const issue = messageIssue(message);
  function submit(e) {
    e.preventDefault();
    if (p.busy) return;
    setAttempt(true);
    if (!issue) p.create(message);
  }
  return (
    <div className="welcome">
      <div className="intro">
        <div>
          <h1>
            Start a new brief<span>.</span>
          </h1>
          <p>
            Paste your client’s original message to identify the scope,
            deliverables and questions to ask.
          </p>
        </div>
        <img src="/brief.svg" alt="" />
      </div>
      <form onSubmit={submit} className="card composer">
        <div className="row">
          <label htmlFor="message">
            <MessageSquareText />
            Client request
          </label>
          <button
            type="button"
            className="sample"
            disabled={!!p.busy}
            onClick={() => {
              setMessage(sample);
              setAttempt(false);
              document.getElementById("message").focus();
            }}
          >
            <WandSparkles />
            Try sample
          </button>
        </div>
        <div className={"field " + (attempt && issue ? "invalid" : "")}>
          <textarea
            id="message"
            aria-invalid={!!(attempt && issue)}
            aria-describedby="details"
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            placeholder="Example: We need a website for our bakery. Include an online menu and a contact form."
            disabled={!!p.busy}
            onKeyDown={(e) => {
              if ((e.metaKey || e.ctrlKey) && e.key === "Enter") submit(e);
            }}
          />
          <div
            id="details"
            className={message.trim().length > 6000 ? "error" : ""}
          >
            {message.trim().length.toLocaleString("en-US")} / 6,000
          </div>
        </div>
        {attempt && issue && (
          <p role="alert" className="error">
            {issue}
          </p>
        )}
        {p.error && (
          <p role="alert" className="error">
            {p.error.text}
          </p>
        )}
        <div className="row bottom">
          <button type="button" className="hint" onClick={() => setHelp(true)}>
            <ShieldCheck />
            Session in this tab
            <CircleHelp />
          </button>
          <button className="primary analyse" disabled={!!p.busy}>
            {p.busy ? (
              <>
                <LoaderCircle className="animate-spin" />
                Analysing…
              </>
            ) : (
              <>
                Analyse request
                <ArrowRight />
              </>
            )}
          </button>
        </div>
      </form>
      {help && (
        <Modal title="Session privacy" onClose={() => setHelp(false)}>
          <p>
            Your messages and brief are stored on the API server. When
            available, session storage keeps a private reference in this tab so
            you can refresh and return.
          </p>
          <p>
            Closing the tab or starting over can lose access. Export a copy
            first. Only share details you have permission to process.
          </p>
        </Modal>
      )}
    </div>
  );
}
function App() {
  const p = useProject();
  const [provider, setProvider] = useState(null);
  const [dialog, setDialog] = useState("");
  const step = p.state?.status === "approved" ? 2 : p.state ? 1 : 0;
  const pending = !!p.state?.pending;
  useEffect(() => {
    if (!origin) return;
    const ctrl = new AbortController();
    fetch(origin + "/health", { signal: ctrl.signal })
      .then((r) => r.json())
      .then((r) => setProvider(r.provider))
      .catch(() => setProvider(null));
    return () => ctrl.abort();
  }, []);
  useEffect(() => {
    window.scrollTo(0, 0);
    document.querySelector("main h1")?.setAttribute("tabindex", "-1");
    document.querySelector("main h1")?.focus({ preventScroll: true });
  }, [step, pending]);
  useEffect(() => {
    if (p.error) document.getElementById("failure")?.focus();
  }, [p.error]);
  const close = () => setDialog("");
  return (
    <>
      <header className="top">
        <div className="bar row">
          <div className="brand">
            <img src="/mark.svg" alt="" />
            Brief<span>Ready</span>
          </div>
          <div className="flex items-center right">
            <Provider value={p.state?.provider || provider} />
            {p.state || p.restoring ? (
              <button
                className="help"
                disabled={!!p.busy}
                onClick={() => setDialog("new")}
              >
                <Plus />
                New project
              </button>
            ) : (
              <button className="help" onClick={() => setDialog("guide")}>
                <CircleHelp />
                How it works
              </button>
            )}
          </div>
        </div>
      </header>
      <main className={step === 1 ? "review" : ""}>
        <Steps step={step} />
        {!origin ? (
          <p role="alert" className="notice">
            Set VITE_API_URL to your public API origin and rebuild BriefReady.
            No messages will be sent until it is configured.
          </p>
        ) : (
          <>
            {p.unavailable && (
              <p className="notice">
                Session storage is unavailable. Keep this tab open without
                refreshing and export before leaving.
              </p>
            )}
            {p.error && (p.state || p.restoring) && (
              <div
                className="notice error"
                role="alert"
                id="failure"
                tabIndex={-1}
              >
                {p.error.text}
                {p.restoring && (
                  <button
                    className="secondary"
                    onClick={p.restore}
                    disabled={!!p.busy}
                  >
                    Retry loading
                  </button>
                )}
              </div>
            )}
            {p.state &&
              (p.needsCheck || [401, 404].includes(p.error?.status)) && (
                <div className="notice">
                  Check the saved version before continuing.
                  <button
                    className="secondary"
                    disabled={!!p.busy}
                    onClick={p.compare}
                  >
                    Compare latest
                  </button>
                </div>
              )}
            {p.busy && (p.state || p.restoring) && (
              <div role="status" className="progress">
                <LoaderCircle className="animate-spin" />
                {p.busy}…
              </div>
            )}
            {!p.restoring &&
              (step === 0 ? (
                <Request p={p} />
              ) : step === 1 ? (
                <Review p={p} key={String(pending)} />
              ) : (
                <Approved p={p} />
              ))}
            {p.latest && <Comparison p={p} />}
          </>
        )}
      </main>
      {dialog === "guide" && (
        <Modal title="How it works" onClose={close}>
          <div className="guide">
            <h3>1. Add a request</h3>
            <p>
              Paste a client message or try the sample. Local rules use English
              keywords. With Adaption AI, messages are sent to the configured AI
              provider.
            </p>
            <h3>2. Review & edit</h3>
            <p>
              Check each quote, edit the scope and link tasks to confirmed work.
              Copy questions for your client and review their replies before
              applying changes.
            </p>
            <h3>3. Approve & export</h3>
            <p>
              Save your draft, acknowledge open items and lock the brief. Copy
              the result or download a text file before leaving this tab.
            </p>
          </div>
        </Modal>
      )}
      {dialog === "new" && (
        <Modal title="Start a new project?" onClose={close}>
          <p>
            {p.unsaved
              ? "You will lose unsaved changes and any unsubmitted reply. "
              : ""}
            Starting over removes access to this brief from this tab. The server
            record will remain. Save a copy before continuing.
          </p>
          <div className="actions">
            <button className="secondary" onClick={close}>
              Cancel
            </button>
            <button
              className="primary"
              onClick={() => {
                close();
                p.reset();
              }}
            >
              Start new project
            </button>
          </div>
        </Modal>
      )}
    </>
  );
}
createRoot(document.getElementById("root")).render(<App />);
