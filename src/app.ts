import { Hono } from "hono";
import { cors } from "hono/cors";
import { bodyLimit } from "hono/body-limit";
import { verifyEntitlement } from "./auth.js";
import type { Config } from "./config.js";
import { EvaluationError, type Evaluator } from "./evaluate.js";
import { DailyQuota } from "./rate-limit.js";
import { EvaluateRequestSchema } from "./schemas.js";

type ErrorCode =
  | "UNAUTHORIZED"
  | "PRO_REQUIRED"
  | "VALIDATION"
  | "QUOTA_EXCEEDED"
  | "REFUSED"
  | "INCOMPLETE"
  | "INVALID_OUTPUT"
  | "UPSTREAM_RATE_LIMIT"
  | "UPSTREAM_ERROR";

/** Same envelope as english-fluency-backend: { success, data } or { success: false, code, message }. */
const fail = (statusCode: number, code: ErrorCode, message: string, extra: Record<string, unknown> = {}) => ({
  success: false as const,
  statusCode,
  code,
  message,
  ...extra,
});

export function createApp(config: Config, evaluate: Evaluator, quota = new DailyQuota(config.DAILY_LIMIT)) {
  const app = new Hono();

  app.use("/v1/*", cors({ origin: config.corsOrigins, allowHeaders: ["Content-Type", "Authorization"], allowMethods: ["POST", "GET", "OPTIONS"] }));
  app.use("/v1/*", bodyLimit({ maxSize: 128 * 1024 }));

  app.get("/health", (c) => c.json({ success: true, data: { status: "ok", model: config.AI_MODEL } }));

  app.post("/v1/rehearsals/evaluate", async (c) => {
    const header = c.req.header("authorization");
    const token = header?.startsWith("Bearer ") ? header.slice(7) : undefined;
    const entitlement = await verifyEntitlement(token, config.ENTITLEMENT_SECRET);
    const userId = entitlement?.userId ?? (config.ALLOW_ANONYMOUS ? `anon:${c.req.header("x-forwarded-for") ?? "local"}` : null);

    if (!userId) {
      return token
        ? c.json(fail(403, "PRO_REQUIRED", "AI feedback is a Pro feature. Upgrade to get your call reviewed."), 403)
        : c.json(fail(401, "UNAUTHORIZED", "Sign in with a Pro account to get AI feedback."), 401);
    }

    const body = await c.req.json().catch(() => null);
    const parsed = EvaluateRequestSchema.safeParse(body);
    if (!parsed.success) {
      return c.json(fail(400, "VALIDATION", "The request is missing answers or has invalid fields.", { errors: parsed.error.flatten().fieldErrors }), 400);
    }
    if (parsed.data.answers.every((answer) => !answer.transcript.trim())) {
      return c.json(fail(400, "VALIDATION", "There's nothing to review yet. Answer at least one question out loud, then try again."), 400);
    }

    if (!quota.take(userId)) {
      return c.json(fail(429, "QUOTA_EXCEEDED", `You've used today's ${config.DAILY_LIMIT} AI reviews. More are available tomorrow.`), 429);
    }

    try {
      const result = await evaluate(parsed.data);
      console.info(
        JSON.stringify({ event: "evaluated", user: userId, model: result.model, ...result.usage, answers: parsed.data.answers.length }),
      );
      return c.json({ success: true, data: { ...result.evaluation, remainingToday: quota.remaining(userId) } });
    } catch (error) {
      if (error instanceof EvaluationError) {
        if (error.retryable || error.code === "REFUSED") quota.refund(userId);
        const status = error.code === "UPSTREAM_RATE_LIMIT" ? 503 : error.code === "REFUSED" ? 422 : 502;
        return c.json(fail(status, error.code, error.message), status);
      }
      quota.refund(userId);
      console.error(error);
      return c.json(fail(502, "UPSTREAM_ERROR", "The review didn't finish. Try again."), 502);
    }
  });

  return app;
}
