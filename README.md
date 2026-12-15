# English Fluency AI — Interview Coach (Pro)

The paid AI feature of **Bolo / English Fluency**. After a learner finishes a practice call (job interview,
visa interview, client call, call-centre, presentation Q&A, IELTS speaking), the frontend sends the questions,
the learner's transcripts and the speaking metrics measured in the browser. Claude reviews the call and returns:

- an overall score (0–100) and readiness (`needs_practice` / `getting_there` / `interview_ready`)
- six rubric scores (content, structure, grammar, vocabulary, fluency, professionalism) with comments
- per-answer feedback: what worked, the one thing to improve (English + Bangla), corrections of exact phrases with a Bangla reason, and a better model answer that keeps the learner's own story
- strengths, the top three improvements, phrases to learn, and one next step

Everything else in the product stays free and AI-free. Pronunciation and accent are **not** judged: the model
only sees text and timing.

Related repos: [english-fluency-frontend](https://github.com/amitavrchy/english-fluency-frontend) · [english-fluency-backend](https://github.com/amitavrchy/english-fluency-backend)

## Quick start

```bash
cp .env.example .env          # set ANTHROPIC_API_KEY (or run `ant auth login`) and ENTITLEMENT_SECRET
npm install
npm run dev                   # http://localhost:4100
npm run token -- my-user-id   # prints a 30-day Pro token for local testing
```

In the frontend, set `NEXT_PUBLIC_AI_URL=http://localhost:4100` and paste the token on the Plans page
("I have a Pro code"). For local work without a token, set `ALLOW_ANONYMOUS=true` (refused in production).

## API

`GET /health` → `{ success: true, data: { status, model } }`

`POST /v1/rehearsals/evaluate` (header `Authorization: Bearer <pro token>`)

```json
{
  "rehearsal": { "id": "hr-interview", "title": "HR round", "missionId": "job-interview", "partnerRole": "HR manager" },
  "learner": { "level": "B1" },
  "answers": [
    {
      "question": "Tell me a little about yourself.",
      "hints": ["My name is…", "I graduated from…"],
      "transcript": "I'm Rumana. I graduated in marketing from Dhaka University…",
      "durationSec": 48, "allottedSec": 60, "wordsPerMinute": 118, "fillerCount": 2
    }
  ]
}
```

Response: `{ success: true, data: Evaluation & { remainingToday } }`, or the backend's error envelope
`{ success: false, statusCode, code, message }` with codes `UNAUTHORIZED` (401), `PRO_REQUIRED` (403),
`VALIDATION` (400), `QUOTA_EXCEEDED` (429), `REFUSED` (422), `UPSTREAM_RATE_LIMIT` (503), `INCOMPLETE` /
`INVALID_OUTPUT` / `UPSTREAM_ERROR` (502). Failed reviews don't count against the daily quota.

## How it works

| Piece | File |
| --- | --- |
| Rubric system prompt (cached) and the tagged per-request message | `src/prompt.ts` |
| Claude call: `claude-opus-5-5`, effort `medium`, structured JSON output, refusal fallback | `src/evaluate.ts` |
| Request validation and output schema (zod → JSON schema), score clamping | `src/schemas.ts` |
| Pro entitlement tokens (HS256 JWT, issuer `english-fluency-backend`, audience `english-fluency-ai`) | `src/auth.ts` |
| Per-user daily quota (in memory; move to Redis for more than one instance) | `src/rate-limit.ts` |
| HTTP routes, CORS, body limit | `src/app.ts` |

### Backend integration (to do in english-fluency-backend)

1. After payment (bKash / Nagad / card), store the user's Pro period.
2. Add `GET /billing/ai-token` that returns `signEntitlement(user.id, ENTITLEMENT_SECRET, "1h")` for Pro users
   (same payload: `sub`, `plan: "pro"`, issuer/audience above).
3. Move monthly quotas to the database if the plan includes a fixed number of reviews.

### Cost

A typical 5-answer call is about 3–4K input and 2–3K output tokens with Claude Opus 5.5 ($4 / $20 per
million tokens): roughly US$0.06–0.08 per review. The rubric is sent as a cached system block; prompt caching
only applies once the cached prefix reaches the model's minimum cacheable length, so check
`cacheReadTokens` in the logs. `DAILY_LIMIT` caps spend per user.

## Scripts

`npm run check` = typecheck + tests + build. Also `dev`, `start`, `test`, `token`.
