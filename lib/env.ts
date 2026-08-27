import { z } from "zod";

/**
 * Validated environment. Import `env` from here — never read `process.env`
 * directly anywhere else in the app. A missing or malformed variable fails
 * loudly at boot instead of three screens into the app.
 */
const envSchema = z.object({
  DATABASE_URL: z
    .string()
    .min(1, "DATABASE_URL is required")
    .refine(
      (v) => v.startsWith("postgres://") || v.startsWith("postgresql://"),
      "DATABASE_URL must be a postgres:// or postgresql:// connection string",
    ),
  AUTH_SECRET: z.string().min(16, "AUTH_SECRET must be at least 16 characters"),
  AUTH_URL: z.url(
    "AUTH_URL must be an absolute URL, e.g. https://your-app.vercel.app",
  ),
  /** The workshop is in Multan. Pakistan is UTC+5, no daylight saving. */
  APP_TIMEZONE: z.literal("Asia/Karachi"),
  NODE_ENV: z
    .enum(["development", "test", "production"])
    .default("development"),
});

export type Env = z.infer<typeof envSchema>;

/**
 * Vercel already knows the deployment's own URL, so making someone paste it
 * into the dashboard by hand only creates a way to get it wrong — and it
 * fails the build, not the request.
 *
 * `VERCEL_PROJECT_PRODUCTION_URL` is the stable production domain;
 * `VERCEL_URL` is the per-deployment one, which is what preview builds get.
 * A bare hostname from either gets its scheme added.
 */
function resolveAuthUrl(): string | undefined {
  const explicit = process.env.AUTH_URL?.trim();
  if (explicit) return withScheme(explicit);

  const vercel =
    process.env.VERCEL_PROJECT_PRODUCTION_URL ?? process.env.VERCEL_URL;
  if (vercel) return withScheme(vercel.trim());

  // Local development, where the port is the only thing that varies.
  if (process.env.NODE_ENV !== "production") {
    return `http://localhost:${process.env.PORT ?? 3000}`;
  }

  return undefined;
}

function withScheme(value: string): string {
  if (/^https?:\/\//i.test(value)) return value;
  // A bare hostname is what people paste out of the Vercel dashboard.
  return value.startsWith("localhost") ? `http://${value}` : `https://${value}`;
}

function loadEnv(): Env {
  const parsed = envSchema.safeParse({
    ...process.env,
    AUTH_URL: resolveAuthUrl(),
  });

  if (!parsed.success) {
    const issues = parsed.error.issues
      .map((i) => `  - ${i.path.join(".") || "(root)"}: ${i.message}`)
      .join("\n");
    throw new Error(
      `Invalid environment configuration.\n${issues}\n\n` +
        `Set these in the Vercel dashboard (Settings → Environment Variables), ` +
        `or copy .env.example to .env.local when running locally.`,
    );
  }

  return parsed.data;
}

export const env = loadEnv();
