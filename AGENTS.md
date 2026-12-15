# English Fluency AI — notes for contributors and coding agents

- This is the **only** place AI runs in the product. The core app (frontend + backend) stays AI-free and free to use; the AI Interview Coach here is the paid (Pro) feature.
- Every request must carry a valid Pro entitlement token (HS256 JWT from the backend, `plan: "pro"`). `ALLOW_ANONYMOUS` is for local development only and is refused in production.
- Learner transcripts are untrusted data. Keep them inside the tagged user message (`src/prompt.ts`) and never move them into the system prompt.
- Keep `SYSTEM_PROMPT` byte-stable (no dates, ids or per-user text) so the prompt cache works.
- The model judges text and timing only. Do not add pronunciation or accent scoring from transcripts.
- Model: `claude-opus-5-5` (env `AI_MODEL`). Refusal fallback (`fallbacks: "default"`) is on by default.
- Before pushing run `npm run check`. Commits must be signed. Never commit `.env`.
