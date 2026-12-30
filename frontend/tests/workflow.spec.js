import { test, expect } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { setTimeout as delay } from "node:timers/promises";
import { sample } from "../src/model.js";

const api =
  "http://127.0.0.1:" + (process.env.BRIEFREADY_TEST_API_PORT || "4000");
const endpoint = api + "/api/brief";
const button = (page, name) => page.getByRole("button", { name, exact: true });
const click = (page, name) => button(page, name).click();
const field = (page, name) =>
  page.getByRole(
    ["Linked requirement", "Priority"].includes(name)
      ? "combobox"
      : name === "Build a dashboard"
        ? "checkbox"
        : "textbox",
    { name, exact: true },
  );
const title = (page) => field(page, "Brief title");
const errors = new WeakMap();
// Reserve capacity for a request and its replies without weakening API limits.
let resumeAt = 0;
test.beforeEach(async ({ page, request }, testInfo) => {
  const wait = resumeAt - Date.now();
  if (wait > 0) {
    testInfo.setTimeout(testInfo.timeout + wait);
    await delay(wait);
  }
  page.on("response", (response) => {
    if (
      response.request().method() !== "POST" ||
      ![endpoint, endpoint + "/replies"].includes(response.url())
    )
      return;
    const headers = response.headers();
    const reset = Number(headers["ratelimit-reset"]);
    if (Number(headers["ratelimit-remaining"]) < 4 && reset >= 0 && reset <= 60)
      resumeAt = Date.now() + (reset + 1) * 1000;
  });
  const health = await (await request.get(api + "/health")).json();
  expect(health).toEqual({ status: "ok", provider: "local" });
  const issues = [];
  errors.set(page, issues);
  page.on("pageerror", (e) => issues.push(e.name));
  page.on("console", (m) => {
    if (m.type() === "error")
      issues.push(
        m.text().startsWith("Failed to load resource")
          ? "resource"
          : "application",
      );
  });
  await page.goto("/");
  await expect(page.locator(".provider")).toHaveText("Local rules");
});
test.afterEach(async ({ page }) => {
  expect(errors.get(page)).toEqual([]);
});
async function start(page, message) {
  if (message) await field(page, "Client request").fill(message);
  else {
    await click(page, "Try sample");
    await expect(field(page, "Client request")).toHaveValue(sample);
  }
  await click(page, "Analyse request");
  await expect(title(page)).toBeVisible();
  await expect(button(page, "Copy brief")).toHaveCount(0);
}
async function stage(page, message) {
  await field(page, "Client reply").fill(message);
  await click(page, "Review reply");
  await expect(page.locator(".pending")).toBeVisible();
  await expect(button(page, "Approve brief")).toHaveCount(0);
}
async function apply(page, decision) {
  if (decision !== "Discard")
    await page.getByRole("checkbox", { name: /checked the proposal/ }).check();
  await click(page, decision);
  await expect(field(page, "Client reply")).toBeVisible();
}
async function approve(page) {
  await click(page, "Approve brief");
  await expect(button(page, "Confirm approval")).toBeDisabled();
  await page.getByRole("checkbox", { name: /acknowledge/ }).check();
  await click(page, "Confirm approval");
  await expect(page.locator(".approved")).toBeVisible();
}
async function save(page) {
  await click(page, "Save changes");
  await expect(page.locator(".dock .status")).toHaveText("Saved");
}
async function fit(page) {
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
}
test("sample, save, refresh, task removal, approval, clipboard, download and fresh session", async ({
  page,
  context,
}) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await fit(page);
  await start(page);
  await expect(page.locator(".confirmed .wording")).toHaveText([
    "Build a dashboard",
    "Include a watchlist",
  ]);
  await expect(page.locator(".unclear .wording")).toHaveText([
    "like Zerodha",
    "ASAP",
  ]);
  await expect(page.locator(".deliverables .item")).toHaveCount(2);
  await page.locator(".unclear .quote").last().click();
  await expect(page.locator("mark")).toHaveText("Need it ASAP");
  await click(page, "Back to quote");
  await click(page, "Copy questions");
  // The Windows clipboard converts LF to CRLF. The file must still match the API bytes.
  const clipboard = () =>
    page.evaluate(async () =>
      (await navigator.clipboard.readText()).replaceAll("\r\n", "\n"),
    );
  await expect.poll(clipboard).toContain("time zone");
  await title(page).fill("Portfolio dashboard");
  await field(page, "Build a dashboard").check();
  await expect(button(page, "Approve brief")).toBeDisabled();
  await save(page);
  await page.reload();
  await expect(title(page)).toHaveValue("Portfolio dashboard");
  await expect(field(page, "Build a dashboard")).toBeChecked();
  await button(page, "Move to unclear").last().click();
  await click(page, "Move and remove task");
  await save(page);
  await page.reload();
  await expect(page.locator(".deliverables .item")).toHaveCount(1);
  const exported = page.waitForResponse(endpoint + "/export");
  await approve(page);
  const bytes = await (await exported).body();
  const output = bytes.toString("utf8");
  expect(await page.locator("pre").textContent()).toBe(output);
  expect(output.split("Deliverables")[1].split("Unclear")[0]).toBe(
    "\n[x] Build a dashboard\n\n",
  );
  expect(output).toContain("Include a watchlist");
  await expect(title(page)).toHaveCount(0);
  await click(page, "Copy brief");
  await expect.poll(clipboard).toBe(output);
  await click(page, "Copy checklist");
  await expect.poll(clipboard).toBe("[x] Build a dashboard");
  const event = page.waitForEvent("download");
  await click(page, "Download .txt");
  const file = await event;
  expect(await readFile(await file.path())).toEqual(bytes);
  await page.reload();
  await expect(page.locator("pre")).toHaveText(output);
  await click(page, "New project");
  await click(page, "Start new project");
  expect(await page.evaluate(() => sessionStorage.length)).toBe(0);
  const req = page.waitForRequest(
    (r) => r.url() === endpoint && r.method() === "POST",
  );
  await start(page, "Build a bakery website.");
  expect(Boolean((await req).headers().authorization)).toBe(false);
  await expect(page.locator("main")).not.toContainText(
    /watchlist|dashboard|Zerodha|Market data/,
  );
  await fit(page);
});

test("deadline conflict, pending restore, explicit resolution and export", async ({
  page,
}) => {
  await start(page, "Build a dashboard. Deadline Friday.");
  await stage(page, "Deadline Monday.");
  await page.reload();
  await expect(page.locator(".conflict")).toContainText("Deadline Friday");
  await expect(page.locator(".conflict")).toContainText("Deadline Monday");
  await expect(page.locator(".conflict")).toContainText(
    "Review possible change",
  );
  await expect(button(page, "Resolve")).toBeDisabled();
  await click(page, "Remove requirement 2");
  await apply(page, "Resolve");
  await approve(page);
  await expect(page.locator("pre")).toContainText("Deadline Monday");
  await expect(page.locator("pre")).not.toContainText("Friday");
});

test("save before staging, accept date, discard blog", async ({ page }) => {
  await start(page, "Build a website ASAP.");
  await title(page).fill("Studio");
  await stage(page, "By Friday.");
  await expect(page.locator(".saved")).toContainText("Studio");
  await apply(page, "Accept");
  await stage(page, "Add a blog.");
  await apply(page, "Discard");
  await expect(page.locator(".confirmed")).toContainText("By Friday");
  await expect(page.locator("main")).not.toContainText("blog");
  await expect(title(page)).toHaveValue("Studio");
});
test("Round 1 practice-only conflict blocks acceptance until reviewed", async ({
  page,
}) => {
  await start(page, "Practice trades only.");
  await stage(page, "Allow real orders too.");
  await expect(page.locator(".source")).toContainText("Allow real orders too.");
  await expect(page.locator(".saved")).toContainText("Practice trades only");
  await expect(page.locator(".confirmed")).toContainText(
    "Allow real orders too",
  );
  await expect(page.locator(".conflict")).toContainText(
    "Check whether real orders are allowed",
  );
  await page.getByRole("checkbox", { name: /checked the proposal/ }).check();
  await expect(button(page, "Resolve")).toBeDisabled();
  await click(page, "Remove requirement 1");
  await apply(page, "Resolve");
  await expect(page.locator(".confirmed")).not.toContainText("Practice trades");
});
test("two replies produce a printable brief with evidence and no duplicate work", async ({
  page,
}) => {
  await start(page, "Build a modern website quickly");
  await stage(
    page,
    "Our budget is ₹30,000. The deadline is 15 January 2027. The website is for college students. We prefer a minimalist blue-and-white design.",
  );
  await apply(page, "Accept");
  await stage(
    page,
    "Include Home, About and Contact pages. Add a contact form. Delivery is at 5 PM IST.",
  );
  await apply(page, "Accept");
  await click(page, "Approve brief");
  await click(page, "Confirm approval");
  await expect(page.locator(".briefStats dd")).toHaveText(["8", "3", "0"]);
  await expect(page.locator(".briefTasks li")).toHaveCount(3);
  await expect(page.locator(".briefSheet")).not.toContainText("[ ]");
  await expect(page.locator(".briefOpen")).toHaveCount(0);
  await expect(page.locator(".briefFacts")).toContainText("₹30,000");
  await expect(page.locator(".briefFacts")).toContainText("5 PM IST");
  await expect(page.locator(".briefFacts")).not.toContainText(
    "Add a contact form",
  );
  const source = page.locator(".briefTasks li").last().locator("summary");
  await expect(source).toHaveText("Reply 2");
  await source.click();
  await expect(page.locator(".briefTasks blockquote").last()).toBeVisible();
  await page.emulateMedia({ media: "print" });
  await expect(source).toBeHidden();
  await expect(button(page, "Copy brief")).toBeHidden();
  await expect(page.locator(".briefTasks")).toBeVisible();
  await page.pdf({ path: "test-results/approved.pdf", format: "A4" });
  await page.emulateMedia({ media: "screen" });
  await page.setViewportSize({ width: 390, height: 844 });
  await fit(page);
});
test("390px, keyboard, modal focus, add, edit, link, evidence and clipboard fallback", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript(() =>
    Object.defineProperty(navigator, "clipboard", { value: undefined }),
  );
  await page.reload();
  await fit(page);
  await button(page, "How it works").focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(button(page, "How it works")).toBeFocused();
  await start(page, "Create a shop. <b>Web</b>.");
  await expect(page.locator(".source b")).toHaveCount(0);
  await fit(page);
  await click(page, "Add requirement");
  await field(page, "Wording").fill("Website");
  await field(page, "Exact source excerpt").fill("web");
  await click(page, "Add item");
  await expect(page.getByRole("alert")).toContainText("exact excerpt");
  await field(page, "Exact source excerpt").fill("Web");
  await page.getByText(/I verified/).click();
  await click(page, "Add item");
  await click(page, "Add deliverable");
  await field(page, "Wording").fill("Publish site");
  await field(page, "Linked requirement").selectOption("2");
  await click(page, "Add item");
  await click(page, "Add question");
  await field(page, "Wording").fill("Any images?");
  await field(page, "Priority").selectOption("low");
  await click(page, "Add item");
  await expect(page.locator(".questions .item").last()).toContainText(
    "Any images?",
  );
  await click(page, "Add missing detail");
  await field(page, "Wording").fill("Images");
  await click(page, "Add item");
  await click(page, "Edit missing detail 1");
  await field(page, "Wording").fill("Launch date");
  await click(page, "Apply changes");
  await save(page);
  await expect(button(page, "Approve brief")).toBeEnabled();
  await page.reload();
  await expect(button(page, "Approve brief")).toBeDisabled();
  await click(page, "Link to confirmed work");
  await field(page, "Linked requirement").selectOption("2");
  await click(page, "Apply changes");
  await expect(button(page, "Approve brief")).toBeEnabled();
  await click(page, "Copy questions");
  await expect(field(page, "Text to copy")).toHaveValue(/Any images/);
  await fit(page);
  await click(page, "Done");
  await click(page, "Approve brief");
  await fit(page);
  await page.keyboard.press("Escape");
  await expect(button(page, "Approve brief")).toBeFocused();
});

async function expectedResourceError(page) {
  // A deliberately interrupted or non-2xx HTTP request produces a Chrome network diagnostic.
  await expect.poll(() => errors.get(page)).toEqual(["resource"]);
  errors.get(page).length = 0;
}

test("blank, interrupted and double submissions preserve input and send only intentional calls", async ({
  page,
}) => {
  let calls = 0;
  await page.route(endpoint, async (route) => {
    calls++;
    if (calls === 1) return route.abort("connectionreset");
    await new Promise((done) => setTimeout(done, 300));
    return route.continue();
  });
  await click(page, "Analyse request");
  await expect(page.getByRole("alert")).toContainText("2–6,000");
  expect(calls).toBe(0);
  await click(page, "Try sample");
  await click(page, "Analyse request");
  await expect(page.getByRole("alert")).toContainText("may already");
  await expect(field(page, "Client request")).toHaveValue(sample);
  expect(calls).toBe(1);
  await expectedResourceError(page);
  await button(page, "Analyse request").dblclick();
  await expect(title(page)).toBeVisible();
  expect(calls).toBe(2);
});
test("failed save blocks staging, 409 compares concurrent server edit before explicit rebase", async ({
  page,
}) => {
  await start(page, "Create a website.");
  let attempts = 0;
  let staged = 0;
  page.on("request", (r) => {
    if (r.url() === endpoint + "/replies") staged++;
  });
  await page.route(endpoint, async (route) => {
    const req = route.request();
    if (req.method() !== "PATCH") return route.continue();
    attempts++;
    if (attempts === 1)
      return route.fulfill({
        status: 422,
        json: { error: "Quote does not match a client message" },
      });
    if (attempts === 2) {
      const data = req.postDataJSON();
      data.brief.title = "Remote version";
      const concurrent = await route.fetch({ postData: data });
      expect(concurrent.status()).toBe(200);
    }
    return route.continue();
  });
  await title(page).fill("My draft");
  await field(page, "Client reply").fill("Add search");
  await click(page, "Review reply");
  await expect(page.getByRole("alert")).toContainText("Quote does not match");
  await expectedResourceError(page);
  expect(staged).toBe(0);
  await expect(field(page, "Client reply")).toHaveValue("Add search");
  await click(page, "Save changes");
  await expect(page.getByRole("alert")).toContainText("changed");
  await expectedResourceError(page);
  await expect(title(page)).toHaveValue("My draft");
  await click(page, "Compare latest");
  await expect(page.getByRole("dialog")).toContainText("Remote version");
  await expect(page.getByRole("dialog")).toContainText("My draft");
  await click(page, "Keep my edits");
  expect(attempts).toBe(2);
  await save(page);
  expect(attempts).toBe(3);
  await expect(title(page)).toHaveValue("My draft");
});
test("uncertain write is reconciled without replay", async ({ page }) => {
  await start(page, "Create an app.");
  let calls = 0;
  await page.route(endpoint, async (route) => {
    if (route.request().method() !== "PATCH") return route.continue();
    calls++;
    await route.fetch();
    return route.abort("failed");
  });
  await title(page).fill("Saved but disconnected");
  await click(page, "Save changes");
  await expect(page.getByRole("alert")).toContainText("Could not confirm");
  await expectedResourceError(page);
  await expect(button(page, "Save changes")).toBeDisabled();
  await click(page, "Compare latest");
  await click(page, "Load server version");
  await expect(title(page)).toHaveValue("Saved but disconnected");
  expect(calls).toBe(1);
});
test("failed approval keeps draft and export retry does not approve again", async ({
  page,
}) => {
  await start(page, "Build a website.");
  let approvals = 0;
  await page.route(endpoint + "/approve", (route) => {
    approvals++;
    return approvals === 1
      ? route.fulfill({ status: 429, json: { error: "Too many requests" } })
      : route.continue();
  });
  await page.route(
    endpoint + "/export",
    (route) =>
      route.fulfill({ status: 503, json: { error: "Export unavailable" } }),
    { times: 1 },
  );
  await click(page, "Approve brief");
  await page.getByRole("checkbox", { name: /acknowledge/ }).check();
  await click(page, "Confirm approval");
  await expect(page.getByRole("alert")).toContainText("Too many requests");
  await expectedResourceError(page);
  await expect(title(page)).toBeEditable();
  const failedExport = page.waitForResponse(endpoint + "/export");
  await approve(page);
  expect((await failedExport).status()).toBe(503);
  await expect(button(page, "Retry export")).toBeVisible();
  await expectedResourceError(page);
  await click(page, "Retry export");
  await expect(page.locator("pre")).toContainText("Build a website");
  expect(approvals).toBe(2);
});
test("missing brief after reload allows explicit recovery", async ({
  page,
}) => {
  await start(page, "Design a logo.");
  await page.route(
    endpoint,
    (route) =>
      route.fulfill({ status: 404, json: { error: "Brief not found" } }),
    { times: 1 },
  );
  await page.reload();
  await expect(page.getByRole("alert")).toContainText("expired");
  await expectedResourceError(page);
  await click(page, "Retry loading");
  await expect(title(page)).toHaveValue("Design a logo");
});
test("blocked session storage and failed provider analysis retain working draft", async ({
  page,
}) => {
  await page.addInitScript(() =>
    Object.defineProperty(window, "sessionStorage", {
      get() {
        throw new Error("unavailable");
      },
    }),
  );
  await page.reload();
  await start(page, "Build a new portal.");
  await expect(page.locator(".notice")).toContainText(
    "Session storage is unavailable",
  );
  await page.route(endpoint + "/replies", (route) =>
    route.fulfill({ status: 504, json: { error: "Analysis timed out" } }),
  );
  await field(page, "Client reply").fill("By Wednesday");
  await click(page, "Review reply");
  await expect(page.getByRole("alert")).toContainText("timed out");
  await expectedResourceError(page);
  await expect(field(page, "Client reply")).toHaveValue("By Wednesday");
  await expect(title(page)).toHaveValue("Build a new portal");
});

test("select evidence, promote after checking, and approve a brief without open items", async ({
  page,
}) => {
  await start(
    page,
    "Build a website for students. Budget $500. Deadline Monday.",
  );
  await click(page, "Add unclear requirement");
  await field(page, "Wording").fill("Students");
  await page.getByText("Select from client messages").click();
  await field(page, "Source message 1").focus();
  await page.keyboard.press("Control+a");
  await click(page, "Use selection");
  await expect(field(page, "Exact source excerpt")).toHaveValue(
    "Build a website for students. Budget $500. Deadline Monday.",
  );
  await click(page, "Add item");
  await click(page, "Move to confirmed");
  await click(page, "Confirm requirement");
  await expect(page.getByRole("alert")).toContainText("Verify");
  await page.getByText(/I verified/).click();
  await click(page, "Confirm requirement");
  await click(page, "Edit requirement 1");
  await field(page, "Wording").fill("Build the student website");
  await page.getByText(/I verified/).click();
  await click(page, "Apply changes");
  await expect(page.locator(".deliverables")).toContainText(
    "Link to confirmed work",
  );
  await click(page, "Link to confirmed work");
  await field(page, "Linked requirement").selectOption("0");
  await click(page, "Apply changes");
  await save(page);
  await click(page, "Approve brief");
  await expect(page.getByRole("dialog").getByRole("checkbox")).toHaveCount(0);
  await click(page, "Confirm approval");
  await expect(page.locator("pre")).toContainText("Build the student website");
});

test("duplicate ambiguities need review before approval", async ({ page }) => {
  await start(page, "Build a modern website. Make it modern.");
  await expect(page.locator(".flagged")).toContainText("Possible duplicate");
  await expect(button(page, "Approve brief")).toBeDisabled();
  await click(page, "Remove unclear requirement 2");
  await save(page);
  await expect(page.locator(".flagged")).toHaveCount(0);
  await expect(button(page, "Approve brief")).toBeEnabled();
});

test("question list stays out of the reply API and a genuine answer updates the preview", async ({
  page,
  context,
}) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.setViewportSize({ width: 390, height: 844 });
  await start(page, "Build a modern website quickly");
  let calls = 0;
  page.on("request", (r) => {
    if (r.url() === endpoint + "/replies") calls++;
  });
  await page.getByRole("link", { name: "questions", exact: true }).click();
  await click(page, "Copy questions");
  await expect
    .poll(() => page.evaluate(() => navigator.clipboard.readText()))
    .toContain("modern");
  const copied = await page.evaluate(() => navigator.clipboard.readText());
  await page.getByRole("link", { name: /Go to Client reply/ }).click();
  const reply = field(page, "Client reply");
  await expect(reply).toBeFocused();
  await reply.fill(copied);
  await expect(page.getByRole("alert")).toContainText("client’s answers");
  await expect(button(page, "Review reply")).toBeDisabled();
  await expect(button(page, "Approve brief")).toBeDisabled();
  await fit(page);
  expect(calls).toBe(0);
  await stage(
    page,
    "Deadline: 15 January 2027 at 5 PM IST. Budget: INR 30,000. Audience: college students.",
  );
  expect(calls).toBe(1);
  await expect(
    page.locator(".changeSummary div").filter({ hasText: "Missing details" }),
  ).toContainText(/Saved 3.*proposed 1/);
  // The audience is known. The other half of the original question,
  // what students need to do, is now tracked as a separate gap.
  await expect(page.locator(".missing .wording")).toHaveText([
    "Required pages and features",
  ]);
  await expect(page.locator(".unclear .wording")).toHaveText(["modern"]);
  await expect(page.locator(".confirmed .wording")).toHaveCount(4);
  await expect(page.locator(".questions .item")).toHaveCount(2);
  await expect(page.locator(".questions .wording")).toHaveText([
    "What would “modern” mean in concrete terms?",
    "Which pages and features are required at launch?",
  ]);
  await expect(page.locator(".flagged")).toHaveCount(0);
  await fit(page);
  await apply(page, "Accept");
  await approve(page);
  await expect(page.locator("pre")).toContainText("INR 30,000");
  await expect(page.locator("pre")).not.toContainText("What budget range");
});
