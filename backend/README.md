# BriefReady API

Node 24, Express 5, SQLite and Zod. Run these commands from backend in PowerShell.

~~~powershell
npm.cmd ci
npm.cmd test
npm.cmd start
~~~

GET http://127.0.0.1:4000/health returns the configured provider. No key is needed for local mode. Stop a foreground server with Ctrl+C. Local storage defaults to %LOCALAPPDATA%\.briefready\briefready.sqlite on Windows. Keep this file private.

## Live AI

On the configured Windows demo machine, run `./Start-BriefReadyLive.ps1` in PowerShell from the repository root with Node 24 installed and dependencies installed in both folders. The launcher uses the current Windows user's encrypted credential in `%LOCALAPPDATA%\.briefready\round2-adaption.dpapi` and passes the decrypted key to the API process only. Keep that file private. It cannot be transferred to another account. Live records use a separate local `live.sqlite` in the same directory.

Open http://127.0.0.1:5177/ for the live UI. The API listens at http://127.0.0.1:4004/health. Use the printed process IDs to stop the two demo processes after the session. The launcher defaults to `qwen4-35b-a3b`. A healthy endpoint reports configuration only. Verify a new fictional request and reply before presenting. Each live analysis uses Adaption credits. Do not expose these local servers to the internet.

Live answers vary. Check task links and quotes before approval. When conflicts are flagged, the proposed checklist retains the prior tasks for manual review. Add any agreed new work after resolving or discard and clarify. The local analyser remains separate, with no fallback from failed AI calls.

Copy .env.example to .env, set AI_PROVIDER=adaption, enter ADAPTION_API_KEY and set ADAPTION_MODEL to a model ID available to your account. Restart the server. Use a fictional client request first. See [Adaption chat completions](https://docs.adaptionlabs.ai/api/resources/chat/subresources/completions/methods/create). Never put keys in frontend code. Adaption receives the full accepted message history, latest input and current brief. Get permission and redact confidential data first.

Local mode uses English keyword rules. It can miss contradictions, misclassify vague language and leave both sides of a change in a proposed brief. The AI mode also needs human review. Validation checks structure and exact quote occurrence, not semantic accuracy. Provider failures leave the draft unchanged. No automatic fallback or Gemini integration.

When reviewing a reply, local mode uses concrete details to retire generated questions and the corresponding vague terms. A date without an exact delivery time and time zone can leave a timing question. An audience without specific features can leave a scope question. Only explicit requests for work or an identifiable product should become tasks. Check the proposed brief against its quotes before accepting it. Existing approved records stay locked.

## React integration

Copy client.js into src. Use one instance per brief. Pass the API origin without a trailing slash. Display provider and pending.provider. Keep the returned token private. Anyone with it can edit or erase the brief. Retain it separately since only creation returns it. To resume, pass it as the second argument to briefReady and call load(). Render all content as text.

~~~js
import { briefReady } from './client.js'
const api = briefReady(import.meta.env.VITE_API_URL)
let state = await api.create('Build a dashboard with a watchlist ASAP.')
const token = state.token
state = await api.edit(state.version, {...state.brief, title: 'Watchlist'})
state = await api.reply(state.version, 'Deliver by Friday.')
// Show state.pending.brief and state.pending.conflicts before the user decides.
// When the user accepts a conflict-free proposal
state = await api.review(state.version, 'accept')
// After the user explicitly agrees to retain any open items
state = await api.approve(state.version, true)
const text = await api.exportText()
~~~

## HTTP contract

Send JSON. All /api/brief routes except creation require Authorization header with Bearer followed by a space and the token. Every successful write except deletion returns the full updated state. Always use its latest version.

| Method and path | Body or result |
|---|---|
| POST /api/brief | {message} returns 201 with token and state |
| GET /api/brief | Current state |
| PATCH /api/brief | {version, brief} replaces the editable draft |
| POST /api/brief/replies | {version, message} stages a proposal |
| POST /api/brief/review | {version, decision} for accept or discard. For resolve include the complete revised brief |
| POST /api/brief/approve | {version, acknowledgeOpenItems} locks the brief permanently |
| GET /api/brief/export | Approved plain text and checklist |
| DELETE /api/brief | Erases the record, returns 204 |

State contains version, status (draft or approved), messages, provider, brief and pending. Pending is null or contains message, provider, brief and conflicts (previous, incoming, reason). While pending, review before editing or approving. For a conflict edit pending.brief to remove superseded facts and checklist items, then call api.review(state.version, 'resolve', revisedBrief). Discard drops the entire proposed reply. Approval requires at least one confirmed fact and deliverable. Unanswered items require explicit acknowledgement and appear in the export.

~~~json
{
  "title": "Example",
  "confirmed": [{"text":"Watchlist","quote":"Build a watchlist"}],
  "unclear": [{"text":"Urgency","quote":"ASAP"}],
  "missing": ["Deadline"],
  "questions": [{"priority":"high","text":"What is the exact date?"}],
  "deliverables": [{"text":"Build a watchlist","done":false}]
}
~~~

Quotes must occur verbatim in a client message. Priority accepts high, medium or low. Messages allow 2–6000 characters, up to 30 messages and 30000 characters total. See analysis.js for field limits.

Errors return JSON with error and optional fields. 400 invalid data, 401 missing token, 404 unknown brief, 409 stale version or invalid workflow step, 422 invalid evidence or limits, 429 rate limit, 502 provider or validation failure, 504 timeout. On stale writes reload and reconcile edits.

## Render

Use one Node 24 web service with backend as root directory, npm ci --omit=dev as build command, npm start as start command and /health as health path. Bind HOST=0.0.0.0. Configure FRONTEND_ORIGINS as comma-separated exact frontend origins without trailing slashes. On Render (RENDER=true), the API trusts one proxy hop by default for per-client rate limits. Set TRUST_PROXY=0 to disable proxy trust. Elsewhere it is disabled by default. Set TRUST_PROXY=1 only for a verified single trusted proxy hop. Attach persistent storage at /var/data and set DB_PATH=/var/data/briefready.sqlite. Ephemeral storage can lose briefs on restart. Use HTTPS. The database stores plaintext project content until deletion.

Creation is public. CORS limits browser access only. Rate limits are per process and IP (120 API requests and 20 analyses per minute). Before exposing paid inference, set a provider spending cap and restrict access to the intended users. Keep secrets in service environment settings.

## Testing and hackathon disclosure

npm test exercises ten synthetic client requests in local mode plus workflow, access, persistence, validation and simulated provider responses. It does not establish live model quality or user testing. Record real results separately.

Suggested disclosure to adapt to actual usage

OpenAI Codex generated backend implementation, the frontend API helper, automated tests and documentation. Local analysis uses rules. The backend includes an optional Adaption integration. Identify the provider actually used in the submitted build and describe each member's own work accurately.

Round 3 features remain outside this implementation. The version counter prevents stale edits and does not store historical snapshots.
