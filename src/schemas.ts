import { z } from "zod";

const text = (max: number) => z.string().trim().max(max);

/** One learner answer in a rehearsal, with metrics measured in the browser. */
export const AnswerSchema = z.object({
  question: text(600).min(1),
  /** What a model answer could look like (from the script). Optional context, not a target to copy. */
  sampleAnswer: text(600).optional(),
  hints: z.array(text(120)).max(6).optional(),
  /** What the learner said: browser speech-to-text, then confirmed or edited by the learner. */
  transcript: text(4000),
  durationSec: z.number().min(0).max(600),
  allottedSec: z.number().min(1).max(600),
  wordsPerMinute: z.number().min(0).max(400).optional(),
  fillerCount: z.number().int().min(0).max(500).optional(),
});

export const EvaluateRequestSchema = z.object({
  rehearsal: z.object({
    id: text(80).min(1),
    title: text(120).min(1),
    missionId: text(60).optional(),
    partnerRole: text(80).optional(),
  }),
  learner: z
    .object({
      level: z.enum(["A1", "A2", "B1", "B2", "C1", "C2"]).optional(),
      goal: text(200).optional(),
    })
    .default({}),
  answers: z.array(AnswerSchema).min(1).max(12),
});

export type EvaluateRequest = z.infer<typeof EvaluateRequestSchema>;

/*
 * The evaluation Claude returns. No numeric bounds in the schema: structured outputs
 * don't support minimum/maximum, so scores are clamped after parsing.
 */
const RubricItem = z.strictObject({ score: z.number(), comment: z.string() });

export const EvaluationSchema = z.strictObject({
  overallScore: z.number(),
  readiness: z.enum(["needs_practice", "getting_there", "interview_ready"]),
  summary: z.string(),
  summaryBn: z.string(),
  rubric: z.strictObject({
    content: RubricItem,
    structure: RubricItem,
    grammar: RubricItem,
    vocabulary: RubricItem,
    fluency: RubricItem,
    professionalism: RubricItem,
  }),
  answers: z.array(
    z.strictObject({
      index: z.number(),
      score: z.number(),
      whatWorked: z.string(),
      improve: z.string(),
      improveBn: z.string(),
      corrections: z.array(z.strictObject({ original: z.string(), corrected: z.string(), whyBn: z.string() })),
      betterAnswer: z.string(),
    }),
  ),
  strengths: z.array(z.string()),
  topImprovements: z.array(z.strictObject({ title: z.string(), detail: z.string(), detailBn: z.string() })),
  phrasesToLearn: z.array(z.strictObject({ en: z.string(), bn: z.string() })),
  nextStep: z.string(),
});

export type Evaluation = z.infer<typeof EvaluationSchema>;

/** JSON schema for `output_config.format`, generated from the zod schema. */
export function evaluationJsonSchema(): Record<string, unknown> {
  const { $schema: _ignored, ...schema } = z.toJSONSchema(EvaluationSchema) as Record<string, unknown>;
  return schema;
}

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, Math.round(value)));

/** Puts scores in range and keeps answer indexes in step with the request. */
export function normaliseEvaluation(evaluation: Evaluation, answerCount: number): Evaluation {
  const rubric = Object.fromEntries(
    Object.entries(evaluation.rubric).map(([key, item]) => [key, { ...item, score: clamp(item.score, 0, 10) }]),
  ) as Evaluation["rubric"];
  return {
    ...evaluation,
    overallScore: clamp(evaluation.overallScore, 0, 100),
    rubric,
    answers: evaluation.answers
      .filter((answer) => answer.index >= 0 && answer.index < answerCount)
      .map((answer) => ({ ...answer, index: Math.round(answer.index), score: clamp(answer.score, 0, 10) })),
  };
}
