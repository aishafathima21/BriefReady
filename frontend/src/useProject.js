import { useCallback, useEffect, useRef, useState } from "react";
import { briefReady } from "./services/client";
import { apiOrigin, failure, same, validate, workspace, ranked } from "./model";

export const origin = apiOrigin(
  import.meta.env.VITE_API_URL,
  import.meta.env.DEV,
);
const key = "briefready:" + origin;
const current = (s) => s.pending?.brief ?? s.brief;
function session() {
  let token,
    unavailable = false;
  try {
    token = origin && sessionStorage.getItem(key);
  } catch {
    unavailable = true;
  }
  return { api: briefReady(origin, token), resume: !!token, unavailable };
}

export function useProject() {
  const [initial, setInitial] = useState(session);
  const client = useRef(initial.api);
  const beforeReply = useRef(null);
  const lock = useRef(false);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState(null);
  const [restoring, setRestoring] = useState(initial.resume);
  const [unavailable, setUnavailable] = useState(initial.unavailable);
  const [state, setState] = useState(null);
  const [work, setWork] = useState(null);
  const [reply, setReply] = useState("");
  const [latest, setLatest] = useState(null);
  const [output, setOutput] = useState("");
  const [needsCheck, setNeedsCheck] = useState(false);
  const dirty = !!state && !same(work.brief, current(state));
  const unsaved = dirty || !!reply.trim();

  useEffect(() => {
    if (!unsaved) return;
    function warn(e) {
      e.preventDefault();
      e.returnValue = true;
    }
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [unsaved]);

  const run = useCallback(async (label, fn, write = false) => {
    if (lock.current) return;
    const api = client.current;
    lock.current = true;
    setBusy(label);
    setError(null);
    try {
      await fn(api);
    } catch (e) {
      if (api !== client.current) return;
      const uncertain =
        write &&
        (!e.status || (e.status >= 500 && ![502, 504].includes(e.status)));
      if (e.status === 409 || (uncertain && label !== "Analysing request"))
        setNeedsCheck(true);
      setError({
        text:
          failure(e) +
          (uncertain && label === "Analysing request"
            ? " A brief may already have been created. Submit again only if you want to start another."
            : ""),
        status: e.status,
      });
    } finally {
      if (api === client.current) {
        lock.current = false;
        setBusy("");
      }
    }
  }, []);

  const receive = useCallback((api, data, prior) => {
    if (api !== client.current) return;
    const { token, ...saved } = data;
    if (token) {
      try {
        sessionStorage.setItem(key, token);
      } catch {
        setUnavailable(true);
      }
    }
    setRestoring(false);
    setNeedsCheck(false);
    setLatest(null);
    setError(null);
    setState(saved);
    const brief = current(saved);
    setWork(
      prior && same(prior.brief, brief) ? prior : workspace(brief, prior),
    );
  }, []);

  const restore = useCallback(
    () =>
      run("Loading brief", async (api) => {
        receive(api, await api.load());
      }),
    [receive, run],
  );
  useEffect(() => {
    if (initial.resume) restore();
  }, [initial, restore]);

  const exportBrief = useCallback(
    () =>
      run("Fetching export", async (api) => {
        const text = await api.exportText();
        if (api === client.current) setOutput(text);
      }),
    [run],
  );
  useEffect(() => {
    if (state?.status === "approved") exportBrief();
  }, [state?.status, exportBrief]);

  const messages = state
    ? [...state.messages, ...(state.pending ? [state.pending.message] : [])]
    : [];
  const issue = work && validate(work.brief, messages);
  const payload = () => ({
    ...work.brief,
    title: work.brief.title.trim(),
    questions: ranked(work.brief.questions),
  });
  const save = async (api) => {
    if (!dirty) return state;
    const data = await api.edit(state.version, payload());
    receive(api, data, { ...work, brief: payload() });
    return data;
  };
  function update(next) {
    if (!lock.current) setWork(next);
  }
  function useLatest(keep) {
    const mine = work;
    receive(client.current, latest);
    if (keep) setWork(mine);
    else if (latest.pending || latest.status === "approved") setReply("");
  }
  function reset() {
    if (lock.current) return;
    try {
      sessionStorage.removeItem(key);
    } catch {
      setUnavailable(true);
    }
    client.current = briefReady(origin);
    beforeReply.current = null;
    setInitial({ api: client.current, resume: false });
    setState(null);
    setWork(null);
    setReply("");
    setOutput("");
    setError(null);
    setRestoring(false);
    setNeedsCheck(false);
    setLatest(null);
  }
  return {
    state,
    work,
    update,
    busy,
    error,
    unavailable,
    restoring,
    restore,
    dirty,
    unsaved,
    issue,
    messages,
    reply,
    setReply,
    output,
    exportBrief,
    reset,
    needsCheck,
    latest,
    useLatest,
    closeComparison: () => setLatest(null),
    compare: () =>
      run("Checking latest version", async (api) => {
        const data = await api.load();
        if (api === client.current) setLatest(data);
      }),
    create: (message) =>
      run(
        "Analysing request",
        async (api) => receive(api, await api.create(message.trim())),
        true,
      ),
    save: () => run("Saving changes", save, true),
    stage: () =>
      run(
        "Reviewing reply",
        async (api) => {
          const saved = await save(api);
          if (api !== client.current) return;
          const data = await api.reply(saved.version, reply.trim());
          if (api === client.current)
            beforeReply.current = { ...work, brief: saved.brief };
          receive(api, data, work);
          if (api === client.current) setReply("");
        },
        true,
      ),
    review: (decision) =>
      run(
        "Updating brief",
        async (api) => {
          const data = await api.review(
            state.version,
            decision,
            decision === "resolve" ? payload() : undefined,
          );
          receive(
            api,
            data,
            decision === "discard" ? beforeReply.current : work,
          );
          if (api === client.current) beforeReply.current = null;
        },
        true,
      ),
    approve: (ack) =>
      run(
        "Approving brief",
        async (api) => {
          const saved = await save(api);
          if (api === client.current)
            receive(api, await api.approve(saved.version, ack), work);
        },
        true,
      ),
  };
}
