# BriefReady
BriefReady is an AI-powered project brief assistant that transforms vague client requests into structured, actionable briefs by identifying confirmed requirements, missing details, deliverables, and clarification questions.

See the [frontend guide](frontend/README.md) and [API guide](backend/README.md) for local development with Node 24.

## Hosting the demo

Import the repository into Vercel with `frontend` as the root directory. Use the production HTTPS origin for `FRONTEND_ORIGINS` in the Render Blueprint. Set `ADAPTION_API_KEY` only in Render's secret environment settings. Set Vercel's `VITE_API_URL` to the Render service HTTPS origin without a path, then rebuild. Check that the API's `/health` reports `adaption` and run a synthetic brief through approval and export.

The free demo stores briefs temporarily. Download approved briefs before the service sleeps or restarts. Use synthetic client data. The Blueprint limits the shared demo to 60 AI attempts per UTC day per database. Losing the ephemeral database resets that count. Set an independent spending limit with the provider before wider distribution. For durable storage mount a persistent disk and change `DB_PATH`.
