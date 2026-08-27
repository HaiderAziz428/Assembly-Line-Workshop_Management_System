import { config } from "dotenv";

config({ path: ".env.local" });

import { hash } from "bcryptjs";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";

import { users } from "@/lib/db/schema";
import { loadSeedEnv } from "@/lib/env.seed";

/**
 * Creates (or updates) the single shared workshop login.
 * Credentials come from the environment — never commit a real password.
 */
async function main() {
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) throw new Error("DATABASE_URL is not set.");

  const seed = loadSeedEnv();
  const email = seed.SEED_USER_EMAIL.trim().toLowerCase();

  const client = postgres(databaseUrl, { max: 1, prepare: false });
  const db = drizzle(client, { schema: { users } });

  try {
    const passwordHash = await hash(seed.SEED_USER_PASSWORD, 12);

    const [existing] = await db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.email, email))
      .limit(1);

    if (existing) {
      await db
        .update(users)
        .set({
          passwordHash,
          name: seed.SEED_USER_NAME,
          deletedAt: null,
          updatedAt: new Date(),
        })
        .where(eq(users.id, existing.id));
      console.log(`Updated existing user ${email}`);
    } else {
      await db.insert(users).values({
        email,
        passwordHash,
        name: seed.SEED_USER_NAME,
        role: "owner",
      });
      console.log(`Created user ${email}`);
    }
  } finally {
    await client.end();
  }
}

main().catch((err: unknown) => {
  console.error(err);
  process.exit(1);
});
