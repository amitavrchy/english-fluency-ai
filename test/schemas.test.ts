import { describe, expect, it } from "vitest";
import { EvaluateRequestSchema, evaluationJsonSchema, normaliseEvaluation } from "../src/schemas.js";
import { evaluation, request } from "./fixtures.js";

const walk = (node: unknown, visit: (obj: Record<string, unknown>) => void) => {
  if (Array.isArray(node)) node.forEach((child) => walk(child, visit));
  else if (node && typeof node === "object") {
    visit(node as Record<string, unknown>);
    Object.values(node).forEach((child) => walk(child, visit));
  }
};

describe("output JSON schema", () => {
  const schema = evaluationJsonSchema();
  it("closes every object and lists every property as required", () => {
    walk(schema, (obj) => {
      if (obj.type === "object") {
        expect(obj.additionalProperties).toBe(false);
        expect(Object.keys(obj.properties as object).sort()).toEqual([...(obj.required as string[])].sort());
      }
    });
  });
  it("avoids keywords structured outputs doesn't support", () => {
    expect(schema.$schema).toBeUndefined();
    walk(schema, (obj) => {
      for (const key of ["minimum", "maximum", "minLength", "maxLength", "multipleOf"]) expect(obj[key]).toBeUndefined();
    });
  });
});

describe("normaliseEvaluation", () => {
  const result = normaliseEvaluation(evaluation, request.answers.length);
  it("clamps scores into range", () => {
    expect(result.rubric.grammar.score).toBe(10);
    expect(result.rubric.fluency.score).toBe(0);
  });
  it("drops answers that don't match a question", () => {
    expect(result.answers.map((a) => a.index)).toEqual([0, 1]);
  });
});

describe("request validation", () => {
  it("accepts a normal request and rejects oversized ones", () => {
    expect(EvaluateRequestSchema.safeParse(request).success).toBe(true);
    const tooMany = { ...request, answers: Array.from({ length: 13 }, () => request.answers[0]!) };
    expect(EvaluateRequestSchema.safeParse(tooMany).success).toBe(false);
    const tooLong = { ...request, answers: [{ ...request.answers[0]!, transcript: "a".repeat(4001) }] };
    expect(EvaluateRequestSchema.safeParse(tooLong).success).toBe(false);
  });
});
