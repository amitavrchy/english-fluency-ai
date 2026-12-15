import Anthropic from "@anthropic-ai/sdk";
import { buildUserMessage, SYSTEM_PROMPT } from "./prompt.js";
import {
  type EvaluateRequest,
  type Evaluation,
  EvaluationSchema,
  evaluationJsonSchema,
  normaliseEvaluation,
} from "./schemas.js";

export class EvaluationError extends Error {
  constructor(
    message: string,
    readonly code: "REFUSED" | "INCOMPLETE" | "INVALID_OUTPUT" | "UPSTREAM_RATE_LIMIT" | "UPSTREAM_ERROR",
    readonly retryable: boolean,
  ) {
    super(message);
    this.name = "EvaluationError";
  }
}

export interface EvaluationResult {
  evaluation: Evaluation;
  model: string;
  usage: { inputTokens: number; outputTokens: number; cacheReadTokens: number };
}

export type Evaluator = (request: EvaluateRequest) => Promise<EvaluationResult>;

const OUTPUT_SCHEMA = evaluationJsonSchema();

export function createEvaluator(options: { model: string; client?: Anthropic }): Evaluator {
  const client = options.client ?? new Anthropic();

  return async (request) => {
    let response: Anthropic.Beta.BetaMessage;
    try {
      response = await client.beta.messages.create({
        model: options.model,
        max_tokens: 16000,
        // Server-side fallback: if a safety classifier declines, the request is re-run
        // on Anthropic's recommended fallback model inside the same call.
        betas: ["server-side-fallback-2026-07-01"],
        fallbacks: "default",
        output_config: {
          effort: "medium",
          format: { type: "json_schema", schema: OUTPUT_SCHEMA },
        },
        system: [{ type: "text", text: SYSTEM_PROMPT, cache_control: { type: "ephemeral" } }],
        messages: [{ role: "user", content: buildUserMessage(request) }],
      });
    } catch (error) {
      if (error instanceof Anthropic.RateLimitError) {
        throw new EvaluationError("The AI service is busy. Try again in a minute.", "UPSTREAM_RATE_LIMIT", true);
      }
      if (error instanceof Anthropic.APIError) {
        const retryable = (error.status ?? 500) >= 500;
        throw new EvaluationError(`AI request failed (${error.status ?? "network"})`, "UPSTREAM_ERROR", retryable);
      }
      // Not an HTTP error: missing credentials, DNS, TLS. Log it for the operator.
      console.error("AI request failed before reaching the API:", error instanceof Error ? error.message : error);
      throw new EvaluationError("The AI coach is unavailable right now. Try again later.", "UPSTREAM_ERROR", true);
    }

    if (response.stop_reason === "refusal") {
      throw new EvaluationError("This answer couldn't be reviewed. Try rephrasing and run the call again.", "REFUSED", false);
    }
    if (response.stop_reason === "max_tokens") {
      throw new EvaluationError("The review was cut off. Try again.", "INCOMPLETE", true);
    }

    const text = response.content
      .filter((block): block is Anthropic.Beta.BetaTextBlock => block.type === "text")
      .map((block) => block.text)
      .join("");

    let parsed: Evaluation;
    try {
      parsed = EvaluationSchema.parse(JSON.parse(text));
    } catch {
      throw new EvaluationError("The review came back in an unexpected format. Try again.", "INVALID_OUTPUT", true);
    }

    return {
      evaluation: normaliseEvaluation(parsed, request.answers.length),
      model: response.model,
      usage: {
        inputTokens: response.usage.input_tokens,
        outputTokens: response.usage.output_tokens,
        cacheReadTokens: response.usage.cache_read_input_tokens ?? 0,
      },
    };
  };
}
