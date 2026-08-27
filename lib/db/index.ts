import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";

import { env } from "@/lib/env";

import * as schema from "./schema";

/**
 * Serverless functions are recycled aggressively; a fresh pool per module
 * evaluation exhausts Postgres connections. Cache the client on globalThis so
 * hot reloads and warm lambdas reuse one.
 */
const globalForDb = globalThis as unknown as {
  __assemblyLineSql?: ReturnType<typeof postgres>;
};

const client =
  globalForDb.__assemblyLineSql ??
  postgres(env.DATABASE_URL, {
    max: 1,
    prepare: false,
  });

if (env.NODE_ENV !== "production") {
  globalForDb.__assemblyLineSql = client;
}

export const db = drizzle(client, { schema });
export { schema };
export type Db = typeof db;
