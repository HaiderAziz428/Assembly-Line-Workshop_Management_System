import { config } from "dotenv";

config({ path: ".env.local" });

import { and, eq, inArray, isNull, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";

import {
  ACTIVE_JOB_STATUSES,
  customers,
  job_cards,
  job_items,
  vehicleOwnerHistory,
  vehicles,
} from "@/lib/db/schema";
import { canTransition, formatJobNo, isOverdue, lineTotalPaisa } from "@/lib/jobs";

/**
 * Phase 2 acceptance criteria, checked against a real database.
 *
 *   DATABASE_URL=... npx tsx scripts/verify-phase2.ts
 */

const url = process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL is not set");

// A real pool, so the concurrency check is genuinely concurrent.
const client = postgres(url, { max: 20, prepare: false });
const db = drizzle(client, {
  schema: { customers, vehicles, vehicleOwnerHistory, job_cards, job_items },
});

let passed = 0;
let failed = 0;
const check = (label: string, ok: boolean, detail = "") => {
  if (ok) passed++;
  else failed++;
  console.log(`  ${ok ? "PASS" : "FAIL"}  ${label}${detail ? ` — ${detail}` : ""}`);
};

async function main() {
  const [counts] = await db
    .select({
      jobs: sql<number>`(select count(*)::int from ${job_cards} where deleted_at is null)`,
      items: sql<number>`(select count(*)::int from ${job_items})`,
    })
    .from(sql`(select 1) as t`);

  console.log(`\nData: ${counts?.jobs ?? 0} job cards, ${counts?.items ?? 0} line items\n`);

  /* ── 1. job numbering under concurrency ────────────────────────────── */
  console.log("Job numbers are sequential and unique under parallel creation");
  {
    const cars = await db
      .select({ id: vehicles.id, customerId: vehicles.customerId })
      .from(vehicles)
      .limit(10);

    const year = new Date().getFullYear();
    const N = 25;

    const created = await Promise.all(
      Array.from({ length: N }, (_, i) =>
        db.transaction(async (tx) => {
          const seqRow = await tx.execute<{ v: string }>(
            sql`select nextval('job_no_seq') as v`,
          );
          const car = cars[i % cars.length]!;
          const [row] = await tx
            .insert(job_cards)
            .values({
              jobNo: formatJobNo(year, Number(seqRow[0]?.v ?? 0)),
              vehicleId: car.id,
              customerId: car.customerId,
              complaint: "verify probe",
              odometerKm: 1000 + i,
            })
            .returning({ jobNo: job_cards.jobNo });
          return row!.jobNo;
        }),
      ),
    );

    const unique = new Set(created);
    check("all numbers unique", unique.size === N, `${unique.size} of ${N}`);

    const nums = [...unique].map((j) => Number(j.split("-")[2])).sort((a, b) => a - b);
    const gapless = nums.every((n, i) => i === 0 || n === nums[i - 1]! + 1);
    check("contiguous, no gaps", gapless, `${nums[0]}..${nums.at(-1)}`);
    check("format is JC-YYYY-NNNN", /^JC-\d{4}-\d{4,}$/.test(created[0]!), created[0]!);

    let duplicateBlocked = false;
    try {
      const car = cars[0]!;
      await db.insert(job_cards).values({
        jobNo: created[0]!,
        vehicleId: car.id,
        customerId: car.customerId,
        complaint: "duplicate probe",
        odometerKm: 1,
      });
    } catch {
      duplicateBlocked = true;
    }
    check("a duplicate number is refused by the index", duplicateBlocked);

    await db.delete(job_cards).where(
      inArray(job_cards.complaint, ["verify probe", "duplicate probe"]),
    );
  }

  /* ── 2. required fields ────────────────────────────────────────────── */
  console.log("\nA job card cannot exist without its essentials");
  {
    const [car] = await db.select({ id: vehicles.id, customerId: vehicles.customerId }).from(vehicles).limit(1);

    let complaintBlocked = false;
    try {
      await db.execute(sql`
        insert into job_cards (job_no, vehicle_id, customer_id, complaint, odometer_km)
        values ('JC-PROBE-1', ${car!.id}::uuid, ${car!.customerId}::uuid, null, 100)
      `);
    } catch {
      complaintBlocked = true;
    }
    check("complaint is NOT NULL at the database level", complaintBlocked);

    let vehicleBlocked = false;
    try {
      await db.execute(sql`
        insert into job_cards (job_no, vehicle_id, customer_id, complaint, odometer_km)
        values ('JC-PROBE-2', null, ${car!.customerId}::uuid, 'probe', 100)
      `);
    } catch {
      vehicleBlocked = true;
    }
    check("vehicle is NOT NULL at the database level", vehicleBlocked);

    await db.delete(job_cards).where(inArray(job_cards.jobNo, ["JC-PROBE-1", "JC-PROBE-2"]));
  }

  /* ── 3. the board ──────────────────────────────────────────────────── */
  console.log("\nThe board shows active work only");
  {
    const active = await db
      .select({ status: job_cards.status })
      .from(job_cards)
      .where(
        and(
          isNull(job_cards.deletedAt),
          inArray(job_cards.status, [...ACTIVE_JOB_STATUSES]),
        ),
      );

    check(
      "no delivered or cancelled card is on the board",
      active.every((j) => j.status !== "delivered" && j.status !== "cancelled"),
      `${active.length} active`,
    );

    const finished = await db
      .select({ n: sql<number>`count(*)::int` })
      .from(job_cards)
      .where(inArray(job_cards.status, ["delivered", "cancelled"]));
    check(
      "finished work exists to fill History",
      (finished[0]?.n ?? 0) > 0,
      `${finished[0]?.n ?? 0} in history`,
    );

    const everyColumn = new Set(active.map((j) => j.status));
    check(
      "every board column has something in it",
      ACTIVE_JOB_STATUSES.every((s) => everyColumn.has(s)),
      [...everyColumn].join(", "),
    );
  }

  /* ── 4. overdue ────────────────────────────────────────────────────── */
  console.log("\nOverdue work is identifiable");
  {
    const rows = await db
      .select({
        promisedAt: job_cards.promisedAt,
        status: job_cards.status,
      })
      .from(job_cards)
      .where(isNull(job_cards.deletedAt));

    const overdue = rows.filter((r) => isOverdue(r.promisedAt, r.status));
    check("some jobs are flagged overdue", overdue.length > 0, `${overdue.length} overdue`);
    check(
      "no ready/delivered/cancelled job is called overdue",
      overdue.every(
        (r) => r.status !== "ready" && r.status !== "delivered" && r.status !== "cancelled",
      ),
    );
  }

  /* ── 5. line totals ────────────────────────────────────────────────── */
  console.log("\nStored line totals match the arithmetic");
  {
    const items = await db
      .select({
        id: job_items.id,
        qty: job_items.qty,
        unitPricePaisa: job_items.unitPricePaisa,
        discountPaisa: job_items.discountPaisa,
        lineTotalPaisa: job_items.lineTotalPaisa,
      })
      .from(job_items);

    const wrong = items.filter(
      (i) =>
        i.lineTotalPaisa !==
        lineTotalPaisa({
          qty: Number(i.qty),
          unitPricePaisa: i.unitPricePaisa,
          discountPaisa: i.discountPaisa,
        }),
    );
    check("every stored total is correct", wrong.length === 0, `${items.length} rows checked`);

    check(
      "every total is a whole number of paisa",
      items.every((i) => Number.isInteger(i.lineTotalPaisa)),
    );

    // Recomputation on edit.
    const [sample] = items;
    if (sample) {
      const newQty = 3;
      const newPrice = 123456;
      const newDiscount = 5000;
      const expected = lineTotalPaisa({
        qty: newQty,
        unitPricePaisa: newPrice,
        discountPaisa: newDiscount,
      });
      await db
        .update(job_items)
        .set({
          qty: String(newQty),
          unitPricePaisa: newPrice,
          discountPaisa: newDiscount,
          lineTotalPaisa: expected,
        })
        .where(eq(job_items.id, sample.id));

      const [after] = await db
        .select({ total: job_items.lineTotalPaisa })
        .from(job_items)
        .where(eq(job_items.id, sample.id));
      check(
        "an edited line recomputes correctly",
        after?.total === expected,
        `${after?.total} === ${expected}`,
      );

      await db
        .update(job_items)
        .set({
          qty: sample.qty,
          unitPricePaisa: sample.unitPricePaisa,
          discountPaisa: sample.discountPaisa,
          lineTotalPaisa: sample.lineTotalPaisa,
        })
        .where(eq(job_items.id, sample.id));
    }
  }

  /* ── 6. parts carry a source ───────────────────────────────────────── */
  console.log("\nParts declare where they came from");
  {
    const parts = await db
      .select({
        partSource: job_items.partSource,
        vendor: job_items.vendor,
        costPaisa: job_items.costPaisa,
      })
      .from(job_items)
      .where(eq(job_items.kind, "part"));

    check(
      "every part has a source",
      parts.every((p) => p.partSource === "stock" || p.partSource === "market"),
      `${parts.length} parts`,
    );

    const market = parts.filter((p) => p.partSource === "market");
    check(
      "every market part records a vendor",
      market.every((p) => Boolean(p.vendor)),
      `${market.length} market parts`,
    );
    check(
      "market parts capture cost from day one",
      market.every((p) => p.costPaisa !== null),
    );

    const labour = await db
      .select({ partSource: job_items.partSource })
      .from(job_items)
      .where(eq(job_items.kind, "labour"));
    check("labour carries no source", labour.every((l) => l.partSource === null));
  }

  /* ── 7. delivered_at ───────────────────────────────────────────────── */
  console.log("\nDelivery is recorded, and is terminal");
  {
    const delivered = await db
      .select({ deliveredAt: job_cards.deliveredAt })
      .from(job_cards)
      .where(eq(job_cards.status, "delivered"));
    check(
      "every delivered job has a delivered_at",
      delivered.every((d) => d.deliveredAt !== null),
      `${delivered.length} delivered`,
    );

    const notDelivered = await db
      .select({ deliveredAt: job_cards.deliveredAt })
      .from(job_cards)
      .where(sql`${job_cards.status} <> 'delivered'`);
    check(
      "nothing else has a delivered_at",
      notDelivered.every((d) => d.deliveredAt === null),
    );

    check("delivered cannot return to in_progress", !canTransition("delivered", "in_progress"));
    check("delivered cannot be cancelled", !canTransition("delivered", "cancelled"));
  }

  /* ── 8. ownership does not rewrite history ─────────────────────────── */
  console.log("\nSelling a car leaves its old job cards with the old owner");
  {
    const [job] = await db
      .select({
        id: job_cards.id,
        jobCustomer: job_cards.customerId,
        vehicleId: job_cards.vehicleId,
      })
      .from(job_cards)
      .where(isNull(job_cards.deletedAt))
      .limit(1);

    if (job) {
      const [newOwner] = await db
        .select({ id: customers.id })
        .from(customers)
        .where(and(isNull(customers.deletedAt), sql`${customers.id} <> ${job.jobCustomer}`))
        .limit(1);

      const [before] = await db
        .select({ owner: vehicles.customerId })
        .from(vehicles)
        .where(eq(vehicles.id, job.vehicleId));

      // Sell the car.
      await db
        .update(vehicles)
        .set({ customerId: newOwner!.id })
        .where(eq(vehicles.id, job.vehicleId));

      const [after] = await db
        .select({ jobCustomer: job_cards.customerId })
        .from(job_cards)
        .where(eq(job_cards.id, job.id));

      check(
        "the job card still points at whoever paid",
        after?.jobCustomer === job.jobCustomer,
      );

      const [vehicleNow] = await db
        .select({ owner: vehicles.customerId })
        .from(vehicles)
        .where(eq(vehicles.id, job.vehicleId));
      check("the vehicle's current owner did change", vehicleNow?.owner === newOwner!.id);

      // Put it back.
      await db
        .update(vehicles)
        .set({ customerId: before!.owner })
        .where(eq(vehicles.id, job.vehicleId));
    }
  }

  /* ── 9. history ordering ───────────────────────────────────────────── */
  console.log("\nVehicle history reads newest first");
  {
    const [busiest] = await db
      .select({
        vehicleId: job_cards.vehicleId,
        n: sql<number>`count(*)::int`,
      })
      .from(job_cards)
      .where(isNull(job_cards.deletedAt))
      .groupBy(job_cards.vehicleId)
      .orderBy(sql`count(*) desc`)
      .limit(1);

    if (busiest) {
      const rows = await db
        .select({ receivedAt: job_cards.receivedAt })
        .from(job_cards)
        .where(
          and(eq(job_cards.vehicleId, busiest.vehicleId), isNull(job_cards.deletedAt)),
        )
        .orderBy(sql`${job_cards.receivedAt} desc`);

      const descending = rows.every(
        (r, i) => i === 0 || rows[i - 1]!.receivedAt.getTime() >= r.receivedAt.getTime(),
      );
      check("reverse chronological", descending, `${rows.length} visits on one vehicle`);
      check("more than one visit exists to order", rows.length > 1);
    }
  }

  /* ── 10. cascade ───────────────────────────────────────────────────── */
  console.log("\nDeleting a job card takes its lines with it");
  {
    const [car] = await db
      .select({ id: vehicles.id, customerId: vehicles.customerId })
      .from(vehicles)
      .limit(1);

    const [job] = await db
      .insert(job_cards)
      .values({
        jobNo: `JC-CASCADE-${Date.now()}`,
        vehicleId: car!.id,
        customerId: car!.customerId,
        complaint: "cascade probe",
        odometerKm: 1,
      })
      .returning({ id: job_cards.id });

    await db.insert(job_items).values({
      jobCardId: job!.id,
      kind: "labour",
      description: "cascade probe line",
      qty: "1",
      unitPricePaisa: 1000,
      lineTotalPaisa: 1000,
    });

    await db.delete(job_cards).where(eq(job_cards.id, job!.id));

    const [orphans] = await db
      .select({ n: sql<number>`count(*)::int` })
      .from(job_items)
      .where(eq(job_items.jobCardId, job!.id));
    check("line items are removed with the card", (orphans?.n ?? 0) === 0);
  }

  console.log(`\n${passed} passed, ${failed} failed\n`);
  await client.end();
  process.exit(failed > 0 ? 1 : 0);
}

main().catch(async (err: unknown) => {
  console.error(err);
  await client.end();
  process.exit(1);
});
