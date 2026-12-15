import { z } from "zod";

const bool = z
  .string()
  .optional()
  .transform((value) => value === "true" || value === "1");

const EnvSchema = z.object({
  NODE_ENV: z.string().default("development"),
  PORT: z.coerce.number().int().positive().default(4100),
  AI_MODEL: z.string().default("claude-opus-5-5"),
  ENTITLEMENT_SECRET: z.string().min(32, "ENTITLEMENT_SECRET must be at least 32 characters"),
  CORS_ORIGINS: z.string().default("http://localhost:3001"),
  DAILY_LIMIT: z.coerce.number().int().positive().default(10),
  ALLOW_ANONYMOUS: bool,
});

export type Config = z.infer<typeof EnvSchema> & { corsOrigins: string[] };

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const parsed = EnvSchema.parse(env);
  if (parsed.ALLOW_ANONYMOUS && parsed.NODE_ENV === "production") {
    throw new Error("ALLOW_ANONYMOUS must not be enabled in production");
  }
  return {
    ...parsed,
    corsOrigins: parsed.CORS_ORIGINS.split(",").map((origin) => origin.trim()).filter(Boolean),
  };
}
