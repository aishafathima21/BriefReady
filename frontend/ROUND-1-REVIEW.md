# BriefReady judging guide

Compared with [Visionary Devs’ Round 1 proposal](https://drive.google.com/file/d/1Ob23ULlpZbYZlNXFXF-8ekSVnSazDl8M/view). The marks below are the judging weights, not predicted scores.

| Weight | What to demonstrate | Evidence and boundaries |
| --- | --- | --- |
| 30 · Workflow | Paste, review sources, copy questions, paste replies, accept, approve, export | Slides 3–5. The freelancer sends questions in their own chat. Approval locks the freelancer’s brief. It does not collect a client signature. |
| 25 · Reliability | Show an actual conflict, disabled resolution, refresh recovery and exact evidence | Slides 5–7. React, Express, SQLite, Zod, exact quote checks and version checks. Local mode uses English rules. The optional provider is Adaption. A matching quote cannot guarantee correct interpretation. |
| 20 · Proposal | Demonstrate the dashboard and watchlist from slide 1 and the conflict from slide 5 | Gemini on slide 6 changed to Adaption. The slide 9 automated checklist comparison covers ten synthetic inputs. The human study remains unverified. Public deployment remains deferred. |
| 15 · Future improvements | Present the three proposals below with acceptance tests | Slide 8 names testing goals. Slide 10 describes two future features. The deck does not enumerate three specific Round 3 features. |
| 10 · Usability | Select a source, navigate by keyboard, check the phone layout, and print the approved page | The PDF omits private evidence panels. Plain text preserves the exact API export. Check the PDF before sharing, since confirmed wording can itself contain private details. |

## A short live demo

1. Paste “Build a modern website quickly”. Ask the judges which commitments they would be comfortable quoting. Select the original quote and copy the questions.
2. Paste “Our budget is ₹30,000. The deadline is 15 January 2027. The website is for college students. We prefer a minimalist blue-and-white design.” Compare the two follow-up questions with the original five. Accept after reviewing.
3. Paste “Include Home, About and Contact pages. Add a contact form. Delivery is at 5 PM IST.” Review, accept and approve. Expand the contact form’s source. Show the three tasks, zero questions and print preview. The deadline and budget are constraints.
4. In a fresh project paste “Build a dashboard like Zerodha. Include a watchlist.” Show the trading-mode and price-source questions. Reply “Practice trades only.” Review and accept. Then reply “Allow real orders too.” Show both statements and the blocked resolution. Discard the proposal if the client has not confirmed the scope change. The saved brief stays unchanged.

## Three proposed Round 3 improvements

1. **Compare changes after approval.** Fork a revision, show added and removed work, and keep the original approved export unchanged. Demonstrate a new request for real orders against an approved simulator.
2. **Private client replies.** Provide an expiring, revocable link scoped to selected questions. Test expiry, reuse and that a respondent cannot approve or read unrelated briefs.
3. **Check meaning as well as quoted words.** Flag exclusions, reversals and conditional work before they enter a checklist. Test “No real trades” and “Only if the budget increases” alongside positive controls. Keep the reviewer responsible for final decisions.

## Finish the slide 9 study

Use the ten cases in ../backend/local.test.js as a starting point. Freeze an answer key with the expected work and highest-impact missing decision for each case. Recruit three reviewers. Give each five cases with BriefReady and five without, swapping conditions between reviewers. Use equivalent variants if repeating a case to reduce recall bias.

Record reviewer code, case, condition, seconds to first useful question, missed decisions, unsupported tasks and omitted tasks. Compare medians and counts by condition. Report the small sample size and include failures. Automated tests alone provide no evidence of time saved by real people.
