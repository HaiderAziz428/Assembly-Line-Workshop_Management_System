import { z } from "zod";

/**
 * Seed-only environment. Kept separate from `lib/env.ts` so the running app
 * never requires seed credentials to boot.
 */
const seedEnvSchema = z.object({
  SEED_USER_EMAIL: z.email("SEED_USER_EMAIL must be an email address"),
  SEED_USER_PASSWORD: z
    .string()
    .min(8, "SEED_USER_PASSWORD must be at least 8 characters"),
  SEED_USER_NAME: z.string().min(1, "SEED_USER_NAME is required"),
});

export type SeedEnv = z.infer<typeof seedEnvSchema>;

export function loadSeedEnv(): SeedEnv {
  const parsed = seedEnvSchema.safeParse(process.env);

  if (!parsed.success) {
    const issues = parsed.error.issues
      .map((i) => `  - ${i.path.join(".") || "(root)"}: ${i.message}`)
      .join("\n");
    throw new Error(`Invalid seed environment.\n${issues}`);
  }

  return parsed.data;
}
