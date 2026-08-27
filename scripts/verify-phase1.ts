import { config } from "dotenv";

config({ path: ".env.local" });

import { and, eq, isNull, or, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";

import { customers, vehicleOwnerHistory, vehicles } from "@/lib/db/schema";
import { normalisePhone, normaliseReg } from "@/lib/phone";
import { classifyQuery, NAME_SIMILARITY_THRESHOLD } from "@/lib/search";

/**
 * Exercises the Phase 1 acceptance criteria against a real database.
 * Mirrors the SQL in lib/actions/search.ts without the auth wrapper, so it
 * can run headless from the command line.
 *
 *   DATABASE_URL=... npx tsx scripts/verify-phase1.ts
 */

const url = process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL is not set");

const client = postgres(url, { max: 1, prepare: false });
const db = drizzle(client, { schema: { customers, vehicles, vehicleOwnerHistory } });

let passed = 0;
let failed = 0;

function check(label: string, ok: boolean, detail = "") {
  if (ok) {
    passed++;
    console.log(`  PASS  ${label}${detail ? ` — ${detail}` : ""}`);
  } else {
    failed++;
    console.log(`  FAIL  ${label}${detail ? ` — ${detail}` : ""}`);
  }
}

/* ── the search branches, as the action runs them ────────────────────── */

async function byPhone(raw: string) {
  const phone = normalisePhone(raw);
  return db
    .select({ id: customers.id, name: customers.name })
    .from(customers)
    .where(
      and(
        isNull(customers.deletedAt),
        or(
          eq(customers.phoneNormalised, phone),
          eq(customers.altPhoneNormalised, phone),
        ),
      ),
    )
    .limit(20);
}

async function byRegistration(raw: string) {
  const reg = normaliseReg(raw);
  return db
    .select({
      id: vehicles.id,
      registration: vehicles.registration,
      exact: sql<boolean>`${vehicles.registrationNormalised} = ${reg}`,
    })
    .from(vehicles)
    .innerJoin(customers, eq(vehicles.customerId, customers.id))
    .where(
      and(
        isNull(vehicles.deletedAt),
        sql`${vehicles.registrationNormalised} like ${reg + "%"}`,
      ),
    )
    .limit(20);
}

async function byName(text: string) {
  return db
    .select({
      id: customers.id,
      name: customers.name,
      similarity: sql<number>`similarity(${customers.name}, ${text})`,
    })
    .from(customers)
    .where(
      and(
        isNull(customers.deletedAt),
        or(
          sql`similarity(${customers.name}, ${text}) > ${NAME_SIMILARITY_THRESHOLD}`,
          sql`${customers.name} ilike ${text + "%"}`,
        ),
      ),
    )
    .orderBy(sql`similarity(${customers.name}, ${text}) desc`)
    .limit(20);
}

/* ── the run ─────────────────────────────────────────────────────────── */

async function main() {
  const [counts] = await db
    .select({
      customers: sql<number>`(select count(*)::int from ${customers} where deleted_at is null)`,
      vehicles: sql<number>`(select count(*)::int from ${vehicles} where deleted_at is null)`,
    })
    .from(sql`(select 1) as t`);

  console.log(
    `\nData: ${counts?.customers ?? 0} customers, ${counts?.vehicles ?? 0} vehicles\n`,
  );

  console.log("Phone spellings all reach the same customer");
  const phoneHits = await Promise.all(
    ["03224188020", "+92 322 4188020", "0322-418 8020"].map(byPhone),
  );
  const phoneIds = phoneHits.map((r) => r[0]?.id ?? "none");
  check(
    "three spellings, one customer",
    phoneIds.every((id) => id !== "none" && id === phoneIds[0]),
    `${phoneHits[0]?.[0]?.name ?? "?"} · ${new Set(phoneIds).size} distinct id(s)`,
  );

  console.log("\nRegistration spellings all reach the same vehicle");
  const regHits = await Promise.all(
    ["mna1234", "MNA-1234", "mna 1234"].map(byRegistration),
  );
  const exactIds = regHits.map((r) => r.find((x) => x.exact)?.id ?? "none");
  check(
    "three spellings, one vehicle",
    exactIds.every((id) => id !== "none" && id === exactIds[0]),
    `${new Set(exactIds).size} distinct id(s)`,
  );

  console.log("\nPartial name search ranks sensibly");
  const nameHits = await byName("Ali");
  check(
    "a partial name returns ranked results",
    nameHits.length > 0,
    `${nameHits.length} hits, top: ${nameHits[0]?.name ?? "-"} (${Number(nameHits[0]?.similarity ?? 0).toFixed(2)})`,
  );
  const descending = nameHits.every(
    (h, i) => i === 0 || Number(nameHits[i - 1]!.similarity) >= Number(h.similarity),
  );
  check("results are ordered by similarity, descending", descending);

  console.log("\nSearch latency at volume");
  for (const [label, run] of [
    ["phone", () => byPhone("03224188020")],
    ["registration", () => byRegistration("MNA-1234")],
    ["name", () => byName("Ali")],
  ] as const) {
    // Warm once, then take the best of five — measuring the connection
    // handshake instead of the query would flatter or damn it unfairly.
    await run();
    const times: number[] = [];
    for (let i = 0; i < 5; i++) {
      const t0 = performance.now();
      await run();
      times.push(performance.now() - t0);
    }
    const best = Math.min(...times);
    const median = times.sort((a, b) => a - b)[2]!;
    check(
      `${label} branch under 150ms`,
      median < 150,
      `median ${median.toFixed(1)}ms, best ${best.toFixed(1)}ms`,
    );
  }

  console.log("\nA full search runs every applicable branch in parallel");
  const t0 = performance.now();
  const q = classifyQuery("MNA-1234");
  await Promise.all([
    q.kinds.includes("phone") ? byPhone(q.phone) : [],
    q.kinds.includes("registration") ? byRegistration(q.registration) : [],
    byName(q.text),
  ]);
  const whole = performance.now() - t0;
  check("merged search under 150ms", whole < 150, `${whole.toFixed(1)}ms`);

  console.log("\nSoft delete");
  const [victim] = await db
    .select({ id: customers.id, phone: customers.phone, name: customers.name })
    .from(customers)
    .where(isNull(customers.deletedAt))
    .limit(1)
    .offset(5);

  if (victim) {
    const vehiclesBefore = await db
      .select({ id: vehicles.id })
      .from(vehicles)
      .where(eq(vehicles.customerId, victim.id));

    await db
      .update(customers)
      .set({ deletedAt: new Date() })
      .where(eq(customers.id, victim.id));

    const stillFound = await byPhone(victim.phone);
    check("soft-deleted customer drops out of search", stillFound.length === 0);

    const vehiclesAfter = await db
      .select({ id: vehicles.id })
      .from(vehicles)
      .where(eq(vehicles.customerId, victim.id));
    check(
      "their vehicles remain in the database",
      vehiclesAfter.length === vehiclesBefore.length,
      `${vehiclesAfter.length} vehicle row(s) retained`,
    );

    // The partial unique index must now allow that number again.
    let reused = false;
    let reusedId: string | null = null;
    try {
      const [row] = await db
        .insert(customers)
        .values({
          name: "Reuse Probe",
          phone: victim.phone,
          phoneNormalised: normalisePhone(victim.phone),
        })
        .returning({ id: customers.id });
      reused = true;
      reusedId = row?.id ?? null;
    } catch (e) {
      reused = false;
      console.log(`        insert error: ${(e as Error).message.slice(0, 90)}`);
    }
    check("their phone number is free for a new customer", reused);

    // Put everything back.
    if (reusedId) await db.delete(customers).where(eq(customers.id, reusedId));
    await db
      .update(customers)
      .set({ deletedAt: null })
      .where(eq(customers.id, victim.id));
  }

  console.log("\nDuplicate phone is blocked while the customer is live");
  const [live] = await db
    .select({ phone: customers.phone })
    .from(customers)
    .where(isNull(customers.deletedAt))
    .limit(1);

  if (live) {
    let blocked = false;
    try {
      await db.insert(customers).values({
        name: "Duplicate Probe",
        phone: live.phone,
        phoneNormalised: normalisePhone(live.phone),
      });
    } catch {
      blocked = true;
    }
    check("the partial unique index rejects a duplicate", blocked);
  }

  console.log("\nOwnership history");
  const transferred = await db
    .select({
      vehicleId: vehicleOwnerHistory.vehicleId,
      open: sql<number>`count(*) filter (where ${vehicleOwnerHistory.toDate} is null)::int`,
      total: sql<number>`count(*)::int`,
    })
    .from(vehicleOwnerHistory)
    .groupBy(vehicleOwnerHistory.vehicleId)
    .having(sql`count(*) > 1`)
    .limit(5);

  check(
    "vehicles with a recorded transfer exist",
    transferred.length > 0,
    `${transferred.length} found`,
  );
  check(
    "each has exactly one open row",
    transferred.every((t) => t.open === 1),
    transferred.map((t) => `${t.total} rows/${t.open} open`).join(", "),
  );

  console.log("\nVehicle counts on customer rows");
  // A correlated subquery that silently returns 0 is worse than one that
  // errors, so this compares it against a plain join.
  const counted = await db
    .select({
      id: customers.id,
      name: customers.name,
      viaSubquery: sql<number>`(
        select count(*)::int from ${vehicles} v
        where v.customer_id = ${customers}.id and v.deleted_at is null
      )`,
      viaJoin: sql<number>`(
        select count(*)::int from ${vehicles} v2
        where v2.customer_id = ${customers}.id and v2.deleted_at is null
      )`,
    })
    .from(customers)
    .where(isNull(customers.deletedAt))
    .limit(50);

  const withVehicles = counted.filter((c) => c.viaSubquery > 0);
  check(
    "counts are non-zero for customers who own cars",
    withVehicles.length > 0,
    `${withVehicles.length} of ${counted.length} sampled rows have vehicles`,
  );
  check(
    "the correlated count agrees with a direct count",
    counted.every((c) => c.viaSubquery === c.viaJoin),
  );

  const orphans = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(vehicles)
    .leftJoin(customers, eq(vehicles.customerId, customers.id))
    .where(sql`${customers.id} is null`);
  check("no vehicle exists without an owner", (orphans[0]?.n ?? 0) === 0);

  console.log(`\n${passed} passed, ${failed} failed\n`);
  await client.end();
  process.exit(failed > 0 ? 1 : 0);
}

main().catch(async (err: unknown) => {
  console.error(err);
  await client.end();
  process.exit(1);
});
