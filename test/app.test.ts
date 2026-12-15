import { describe, expect, it, vi } from "vitest";
import { createApp } from "../src/app.js";
import { signEntitlement } from "../src/auth.js";
import { loadConfig } from "../src/config.js";
import { EvaluationError, type Evaluator } from "../src/evaluate.js";
import { normaliseEvaluation } from "../src/schemas.js";
import { evaluation, request } from "./fixtures.js";

const secret = "s".repeat(40);
const config = loadConfig({ ENTITLEMENT_SECRET: secret, DAILY_LIMIT: "2" } as NodeJS.ProcessEnv);
const ok: Evaluator = async () => ({
  evaluation: normaliseEvaluation(evaluation, 2),
  model: "claude-opus-5-5",
  usage: { inputTokens: 1, outputTokens: 1, cacheReadTokens: 0 },
});

const post = async (app: ReturnType<typeof createApp>, body: unknown, token?: string) =>
  app.request("/v1/rehearsals/evaluate", {
    method: "POST",
    headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify(body),
  });

describe("POST /v1/rehearsals/evaluate", () => {
  it("requires sign-in and a Pro plan", async () => {
    const app = createApp(config, ok);
    expect((await post(app, request)).status).toBe(401);
    expect((await post(app, request, "not-a-token")).status).toBe(403);
  });

  it("returns the evaluation for a Pro user", async () => {
    const app = createApp(config, ok);
    const res = await post(app, request, await signEntitlement("u1", secret));
    expect(res.status).toBe(200);
    const body = (await res.json()) as { success: boolean; data: { overallScore: number; remainingToday: number } };
    expect(body.success).toBe(true);
    expect(body.data.overallScore).toBe(61);
    expect(body.data.remainingToday).toBe(1);
  });

  it("rejects empty answers before spending a review", async () => {
    const evaluate = vi.fn(ok);
    const app = createApp(config, evaluate);
    const empty = { ...request, answers: request.answers.map((a) => ({ ...a, transcript: "  " })) };
    expect((await post(app, empty, await signEntitlement("u1", secret))).status).toBe(400);
    expect(evaluate).not.toHaveBeenCalled();
  });

  it("enforces the daily quota", async () => {
    const app = createApp(config, ok);
    const token = await signEntitlement("u2", secret);
    await post(app, request, token);
    await post(app, request, token);
    expect((await post(app, request, token)).status).toBe(429);
  });

  it("gives the review back when the AI call fails", async () => {
    const failing: Evaluator = async () => {
      throw new EvaluationError("busy", "UPSTREAM_RATE_LIMIT", true);
    };
    const app = createApp(config, failing);
    const token = await signEntitlement("u3", secret);
    for (let i = 0; i < 3; i++) expect((await post(app, request, token)).status).toBe(503);
  });

  it("allows anonymous use only when configured, and never in production", async () => {
    const dev = loadConfig({ ENTITLEMENT_SECRET: secret, ALLOW_ANONYMOUS: "true" } as NodeJS.ProcessEnv);
    expect((await post(createApp(dev, ok), request)).status).toBe(200);
    expect(() => loadConfig({ ENTITLEMENT_SECRET: secret, ALLOW_ANONYMOUS: "true", NODE_ENV: "production" } as NodeJS.ProcessEnv)).toThrow();
  });
});
