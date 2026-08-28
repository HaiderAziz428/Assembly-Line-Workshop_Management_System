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
    /*
     * One connection per instance.
     *
     * On Vercel every concurrent request can get its own function instance,
     * each with its own pool, so this multiplies by the number of warm
     * instances. Raising it was tried against a flapping pooler and the
     * result was not reproducible in either direction, so it stays at the
     * value that has run since Phase 0 — the statement timeout below is
     * what actually stops a stall becoming a hang.
     */
    max: 1,
    /** Required by the transaction pooler: it cannot hold prepared statements. */
    prepare: false,
    connection: {
      /*
       * A query that has not finished in 15 seconds is not going to.
       *
       * This is the setting that matters. With one connection per instance,
       * a query that hangs forever takes the entire app down until it is
       * restarted — including the sign-in that would let somebody look at
       * what is wrong. Observed exactly that against a stalling pooler.
       *
       * Fifteen seconds is thirty times the slowest thing the app should
       * ever ask for (reports budget 500ms), so it never fires in normal
       * use; when it does, the person gets the error page from Part E and
       * the app carries on rather than needing a restart.
       */
      statement_timeout: 15_000,
    },
  });

if (env.NODE_ENV !== "production") {
  globalForDb.__assemblyLineSql = client;
}

export const db = drizzle(client, { schema });
export { schema };
export type Db = typeof db;
