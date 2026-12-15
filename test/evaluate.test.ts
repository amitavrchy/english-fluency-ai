import type Anthropic from "@anthropic-ai/sdk";
import { describe, expect, it, vi } from "vitest";
import { createEvaluator, EvaluationError } from "../src/evaluate.js";
import { evaluation, request } from "./fixtures.js";

const fakeClient = (response: Partial<Anthropic.Beta.BetaMessage>) => {
  const create = vi.fn(async (_params: Record<string, any>) => ({
    model: "claude-opus-5-5",
    usage: { input_tokens: 10, output_tokens: 20, cache_read_input_tokens: 5 },
    ...response,
  }));
  return { client: { beta: { messages: { create } } } as unknown as Anthropic, create };
};

describe("createEvaluator", () => {
  it("sends the cached rubric, the JSON schema and fallback settings, and parses the result", async () => {
    const { client, create } = fakeClient({ stop_reason: "end_turn", content: [{ type: "text", text: JSON.stringify(evaluation) }] as never });
    const result = await createEvaluator({ model: "claude-opus-5-5", client })(request);
    expect(result.evaluation.rubric.grammar.score).toBe(10);
    expect(result.usage.cacheReadTokens).toBe(5);
    const params = create.mock.calls[0]![0];
    expect(params.model).toBe("claude-opus-5-5");
    expect(params.fallbacks).toBe("default");
    expect(params.output_config.format.type).toBe("json_schema");
    expect(params.system[0].cache_control).toEqual({ type: "ephemeral" });
    expect(params.temperature).toBeUndefined();
  });

  it("maps refusals and truncation to clear errors", async () => {
    const refused = fakeClient({ stop_reason: "refusal", content: [] });
    await expect(createEvaluator({ model: "m", client: refused.client })(request)).rejects.toMatchObject({ code: "REFUSED" });
    const cut = fakeClient({ stop_reason: "max_tokens", content: [] });
    await expect(createEvaluator({ model: "m", client: cut.client })(request)).rejects.toMatchObject({ code: "INCOMPLETE" });
  });

  it("rejects output that doesn't match the schema", async () => {
    const bad = fakeClient({ stop_reason: "end_turn", content: [{ type: "text", text: '{"overallScore": 5}' }] as never });
    await expect(createEvaluator({ model: "m", client: bad.client })(request)).rejects.toBeInstanceOf(EvaluationError);
  });
});
