export const limits = {
  confirmed: 60,
  unclear: 60,
  missing: 40,
  questions: 40,
  deliverables: 60,
};
export const labels = {
  confirmed: "Confirmed requirements",
  unclear: "Unclear requirements",
  missing: "Missing details",
  questions: "Questions",
  deliverables: "Deliverables",
};
export const priorities = ["high", "medium", "low"];
export const sample =
  "Build a dashboard like Zerodha. Include a watchlist. Need it ASAP.";

export function apiOrigin(value, dev) {
  const raw =
    value?.trim().replace(/\/+$/, "") || (dev ? "http://127.0.0.1:4000" : "");
  try {
    const url = new URL(raw);
    if (
      !["http:", "https:"].includes(url.protocol) ||
      url.username ||
      url.password ||
      url.pathname !== "/" ||
      url.search ||
      url.hash
    )
      return "";
    return url.origin;
  } catch {
    return "";
  }
}
export function messageIssue(raw, messages = []) {
  const s = raw.trim();
  if (s.length < 2 || s.length > 6000 || !/[\p{L}\p{N}]/u.test(s))
    return "Enter 2–6,000 characters including at least one letter or number.";
  if (messages.length >= 30 || messages.join("").length + s.length > 30000)
    return "Conversation limit reached (30 messages or 30,000 characters).";
  return "";
}

// Compare the question text even if email or chat changed the list formatting.
function questionKey(text) {
  return text
    .toLowerCase()
    .replace(/[“”‘’"']/g, "")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

export function pasteIssue(text, questions = []) {
  const lines = text
    .trim()
    .split(/\r?\n/)
    .filter((line) => line.trim());
  const numbered = /^\s*\d{1,3}\s*[.)]\s+/;
  const list =
    lines.length > 1 &&
    lines.every((line) => numbered.test(line) && /\?\s*$/.test(line));
  const keys = new Set(
    questions.map((q) => questionKey(q.text)).filter(Boolean),
  );
  const repeated = lines.some((line) => {
    const content = line.replace(numbered, "").replace(/^\s*[-•>]\s*/, "");
    return (
      keys.has(questionKey(content)) ||
      (content.includes("?") && keys.has(questionKey(content.split("?")[0])))
    );
  });
  if (list || repeated)
    return "These look like questions for your client. Send them by email or chat, then paste only the client’s answers here.";
  return "";
}

// The local analyser splits on punctuation. Look for evidence of list markers
// in the source so real numeric answers (such as a year) remain valid.
export function reviewFlags(brief, messages, previousQuestions = []) {
  const questions = new Set(
    [...previousQuestions, ...brief.questions].map((q) => questionKey(q.text)),
  );
  const markers = new Set(
    messages.flatMap((message) =>
      [...message.matchAll(/^\s*(\d{1,3})\.\s+/gm)].map((match) => match[1]),
    ),
  );
  const flags = {};
  for (const group of ["confirmed", "unclear"]) {
    const seen = new Set();
    brief[group].forEach(({ text, quote }, index) => {
      const key = text.trim().toLowerCase();
      let reason;
      if (seen.has(key)) reason = "Possible duplicate. Check both excerpts.";
      else if (group === "confirmed" && markers.has(key) && quote === text)
        reason = "This looks like a list number.";
      else if (
        group === "confirmed" &&
        (questions.has(questionKey(text)) ||
          (/^(what|which|who|when|where|how|why)\b/i.test(text) &&
            messages.some((m) => m.includes(quote + "?"))))
      )
        reason = "This looks like a question. Check the client’s answer.";
      if (reason) flags[group + index] = reason;
      seen.add(key);
    });
  }
  return flags;
}
export const wording = (item) => (typeof item === "string" ? item : item.text);
export const ranked = (items) =>
  [...items].sort(
    (a, b) => priorities.indexOf(a.priority) - priorities.indexOf(b.priority),
  );
export const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
export function itemIssue(group, item, messages) {
  const valid = (s) =>
    typeof s === "string" && s.trim().length && s.trim().length <= 1000;
  if (!valid(wording(item))) return "Use 1–1,000 characters for this entry.";
  if (
    ["confirmed", "unclear"].includes(group) &&
    (!valid(item.quote) || !messages.some((m) => m.includes(item.quote.trim())))
  )
    return "Use an exact excerpt of 1–1,000 characters from one client message.";
  if (group === "questions" && !priorities.includes(item.priority))
    return "Select a priority.";
  if (group === "deliverables" && typeof item.done !== "boolean")
    return "Check the deliverable status.";
  return "";
}
export function validate(brief, messages) {
  if (!brief.title.trim() || brief.title.trim().length > 160)
    return "Enter a brief title of 1–160 characters.";
  for (const [group, max] of Object.entries(limits)) {
    if (brief[group].length > max)
      return labels[group] + " allows up to " + max + " entries.";
    for (const item of brief[group]) {
      const issue = itemIssue(group, item, messages);
      if (issue) return labels[group] + " — " + issue;
    }
  }
  return "";
}

// Only the brief crosses the wire. Links use positions in the current confirmed array.
function uniqueIndex(items, predicate) {
  const i = items.findIndex(predicate);
  return i >= 0 && items.findLastIndex(predicate) === i ? i : -1;
}
// Match reordered phrases only when every meaningful task word is supported
// by a single positive requirement. Never guess between competing matches.
function taskWords(text) {
  return new Set(
    (text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [])
      .filter(
        (w) =>
          !/^(?:the|a|an|by|and|with|for|of|to|in|on|is|from|add|include|build|create|implement|enable|integrate|provide|support|allow)$/.test(
            w,
          ),
      )
      .map((w) =>
        w
          .replace(/^practise$/, "practice")
          .replace(
            /^(upload|download|display|track|export|import|filter|book|link|list|print|select|request|process|record|design|support)(?:s|ed)$/,
            "$1",
          )
          .replace(/^(schedule|manage)(?:s|d)$/, "$1")
          .replace(/^(send|show|submit|allow)s$/, "$1")
          .replace(/^shown$/, "show")
          .replace(/^sent$/, "send")
          .replace(/^submitted$/, "submit")
          .replace(/(\w{4,})ing$/, "$1"),
      ),
  );
}
function inferLink(facts, task) {
  const exact = (f) => f.text === task.text;
  if (facts.some(exact)) return uniqueIndex(facts, exact);
  // Presentation verbs may be omitted in a requirement phrased as a noun.
  // Still require a unique match for the complete object and its qualifiers.
  const words = taskWords(task.text.replace(/^(?:show|display|render)\s+/i, ""));
  if (words.size < 2) return -1;
  return uniqueIndex(facts, (f) => {
    if (
      /\b(?:no|not|never|exclude[ds]?|without|avoid|forbidden|cannot|don't|won't)\b/i.test(
        f.text,
      )
    )
      return false;
    const evidence = taskWords(f.text);
    return [...words].every((word) => evidence.has(word));
  });
}
export function workspace(brief, prior) {
  const recheck = brief.deliverables.map(() => false);
  const links = brief.deliverables.map((task, j) => {
    if (prior) {
      const i = uniqueIndex(
        prior.brief.deliverables,
        (t) => t.text === task.text,
      );
      const fact = prior.brief.confirmed[prior.links[i]];
      if (fact) {
        const found = uniqueIndex(brief.confirmed, (f) => same(f, fact));
        if (found >= 0) {
          recheck[j] = prior.recheck[i];
          return found;
        }
        if (prior.recheck[i]) return -1;
        // The provider may rephrase or extend the quote on the next reply.
        const stable = uniqueIndex(
          brief.confirmed,
          (f) =>
            f.text === fact.text &&
            (f.quote.includes(fact.quote) || fact.quote.includes(f.quote)),
        );
        if (stable >= 0) return stable;
        if (fact.text !== task.text) return -1;
      }
    }
    return inferLink(brief.confirmed, task);
  });
  return { brief, links, recheck };
}
export function removeEntry(work, group, index) {
  const b = { ...work.brief };
  const keep = (_, i) => i !== index;
  b[group] = b[group].filter(keep);
  let links = work.links;
  let recheck = work.recheck;
  if (group === "deliverables") {
    links = links.filter(keep);
    recheck = recheck.filter(keep);
  }
  if (group === "confirmed") {
    b.deliverables = b.deliverables.filter((_, i) => links[i] !== index);
    recheck = recheck.filter((_, i) => links[i] !== index);
    links = links
      .filter((n) => n !== index)
      .map((n) => (n > index ? n - 1 : n));
  }
  return { brief: b, links, recheck };
}
export function setEntry(work, group, index, item, link = -1) {
  const b = { ...work.brief, [group]: [...work.brief[group]] };
  const links = [...work.links];
  const recheck = [...work.recheck];
  const i = index ?? b[group].length;
  const old = b[group][i];
  b[group][i] = item;
  if (group === "questions") b.questions = ranked(b.questions);
  if (group === "deliverables") {
    links[i] = link;
    recheck[i] = false;
  }
  if (group === "confirmed" && old && !same(item, old)) {
    // A reworded claim needs a fresh review of any task that depended on it.
    links.forEach((n, j) => {
      if (n === i) recheck[j] = true;
    });
  }
  return { brief: b, links, recheck };
}
export function approvalIssue({ brief, links, recheck }) {
  if (!brief.confirmed.length || !brief.deliverables.length)
    return "Confirm at least one requirement and add a deliverable to approve.";
  if (links.some((i, j) => !brief.confirmed[i] || recheck[j]))
    return "Link every deliverable to confirmed work or remove it before approval.";
  return "";
}
export function conflictRemains(brief, conflict) {
  const items = [...brief.confirmed, ...brief.deliverables];
  return (
    items.some((i) => i.text === conflict.previous) &&
    items.some(
      (i) => i.text === conflict.incoming || i.quote === conflict.incoming,
    )
  );
}
export function failure(error) {
  switch (error.status) {
    case 400:
      return (
        "Check your entries and try again." +
        (error.fields?.length
          ? " Invalid fields: " + error.fields.join(", ")
          : "")
      );
    case 401:
    case 404:
      return "This brief is inaccessible or expired. Check the API or start a new project.";
    case 409:
      return "This brief changed or the action is unavailable. Compare your work with the latest saved version.";
    case 422:
      return error.message || "Check evidence and entry limits.";
    case 429:
      if (error.message?.startsWith("Daily AI limit")) return error.message;
      return "Too many requests. Wait a minute before trying again.";
    case 502:
    case 504:
      return "Analysis failed or timed out. Check the provider and try again.";
    default:
      return "Could not confirm the result. Check your connection and the API server.";
  }
}

// Format only the displayed value. Keep the approved text and source quote intact.
export function factValue(label, text) {
  if (label !== "Budget" && label !== "Deadline") return text;
  const prefix =
    /^(?:(?:our|the|project)\s+)?(budget|deadline)\b(?:\s+is\b)?(?:\s*[:–—]\s*|\s+-\s+|\s+)/i.exec(text);
  if (!prefix || prefix[1].toLowerCase() !== label.toLowerCase()) return text;
  const value = text.slice(prefix[0].length).trim();
  return value || text;
}
