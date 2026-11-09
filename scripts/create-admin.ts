import { config } from "dotenv";

config({ path: ".env.local" });

import { hash } from "bcryptjs";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";

import { users } from "@/lib/db/schema";
import { loadSeedEnv } from "@/lib/env.seed";

/**
 * Recreates the admin login from SEED_USER_* in .env.local, and touches
 * nothing else. For when the account is lost: `db:seed` is not safe on a
 * database with real records in it.
 *
 *   npm run admin:create
 *
 * An account that already exists is left exactly as it is.
 */
async function main() {
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) throw new Error("DATABASE_URL is not set.");

  const seed = loadSeedEnv();
  const email = seed.SEED_USER_EMAIL.trim().toLowerCase();

  const client = postgres(databaseUrl, { max: 1, prepare: false });
  const db = drizzle(client);

  try {
    const [existing] = await db
      .select({ id: users.id, role: users.role, deletedAt: users.deletedAt })
      .from(users)
      .where(eq(users.email, email))
      .limit(1);

    if (existing) {
      console.log(
        `${email} already exists (role: ${existing.role}, ` +
          `${existing.deletedAt ? "switched off" : "active"}). Nothing changed.`,
      );
      return;
    }

    await db.insert(users).values({
      email,
      name: seed.SEED_USER_NAME,
      passwordHash: await hash(seed.SEED_USER_PASSWORD, 12),
      role: "owner",
    });

    console.log(`Created admin account ${email}. No other data was changed.`);
  } finally {
    await client.end();
  }
}

main().catch((err: unknown) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
