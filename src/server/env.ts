import "server-only";

import { z } from "zod";

import { AppError } from "@/core/errors";

// Server environment (see README: Running locally). Parsed on first use, not at
// import, so the app starts without ANTHROPIC_API_KEY and modules load in tests.

const EnvSchema = z.object({
  DATABASE_URL: z
    .string()
    .regex(/^postgres(?:ql)?:\/\//, "must be a PostgreSQL connection URL"),
  // An empty value counts as not set.
  ANTHROPIC_API_KEY: z.preprocess(
    (value) => (value === "" ? undefined : value),
    z.string().optional(),
  ),
});
export type Env = z.infer<typeof EnvSchema>;

type Source = Record<string, string | undefined>;

let cached: Env | undefined;

function parseEnv(source: Source): Env {
  const result = EnvSchema.safeParse({
    DATABASE_URL: source.DATABASE_URL,
    ANTHROPIC_API_KEY: source.ANTHROPIC_API_KEY,
  });
  if (result.success) {
    const env: Env = { DATABASE_URL: result.data.DATABASE_URL };
    if (result.data.ANTHROPIC_API_KEY !== undefined) {
      env.ANTHROPIC_API_KEY = result.data.ANTHROPIC_API_KEY;
    }
    return env;
  }
  // Names and reasons only: values can hold passwords and keys.
  const problems = result.error.issues.map((issue) => {
    const name = String(issue.path[0]);
    const reason = issue.code === "invalid_type" ? "is missing" : issue.message;
    return `${name} ${reason}`;
  });
  throw new Error(`Invalid environment variables: ${problems.join("; ")}`);
}

/**
 * The validated server environment. Without `source` it reads process.env
 * once and caches the result; with `source` it parses that and leaves the
 * cache alone.
 */
export function getEnv(source?: Source): Env {
  if (source) return parseEnv(source);
  cached ??= parseEnv(process.env);
  return cached;
}

/** Forgets the cached environment (tests). */
export function resetEnvCache(): void {
  cached = undefined;
}

/** The Anthropic API key, or AppError("api_key_missing") when it is not set. */
export function requireAnthropicKey(): string {
  const key = getEnv().ANTHROPIC_API_KEY;
  if (key === undefined) throw new AppError("api_key_missing");
  return key;
}
