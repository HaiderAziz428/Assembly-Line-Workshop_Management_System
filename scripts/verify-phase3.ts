import { config } from "dotenv";

config({ path: ".env.local" });

import { and, asc, eq, inArray, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";

import {
  customers,
  invoice_lines,
  invoices,
  job_cards,
  job_items,
  payments,
  vehicles,
} from "@/lib/db/schema";
import {
  balancePaisa,
  deriveStatus,
  formatInvoiceNo,
  generatePublicToken,
  invoiceTotals,
} from "@/lib/invoices";
import { toPaisa } from "@/lib/money";

/**
 * Phase 3 acceptance criteria against a real database.
 *
 *   DATABASE_URL=... npx tsx scripts/verify-phase3.ts
 */

const url = process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL is not set");

const client = postgres(url, { max: 20, prepare: false });
const db = drizzle(client, {
  schema: { customers, vehicles, job_cards, job_items, invoices, invoice_lines, payments },
});

let passed = 0;
let failed = 0;
const check = (label: string, ok: boolean, detail = "") => {
  if (ok) passed++;
  else failed++;
  console.log(`  ${ok ? "PASS" : "FAIL"}  ${label}${detail ? ` — ${detail}` : ""}`);
};

/** Issues an invoice the way the Server Action does, without the auth wrapper. */
async function issueFor(jobCardId: string, opts?: { discountPaisa?: number; taxPercent?: number }) {
  const [job] = await db
    .select({
      job: job_cards,
      cName: customers.name,
      cPhone: customers.phone,
      cId: customers.id,
      vId: vehicles.id,
      vReg: vehicles.registration,
      vMake: vehicles.make,
      vModel: vehicles.model,
      vYear: vehicles.year,
    })
    .from(job_cards)
    .innerJoin(customers, eq(job_cards.customerId, customers.id))
    .innerJoin(vehicles, eq(job_cards.vehicleId, vehicles.id))
    .where(eq(job_cards.id, jobCardId))
    .limit(1);

  const items = await db
    .select()
    .from(job_items)
    .where(eq(job_items.jobCardId, jobCardId))
    .orderBy(asc(job_items.sortOrder));

  const totals = invoiceTotals({
    lineTotalsPaisa: items.map((i) => i.lineTotalPaisa),
    discountPaisa: opts?.discountPaisa ?? 0,
    taxPercent: opts?.taxPercent ?? 0,
  });

  return db.transaction(async (tx) => {
    const seq = await tx.execute<{ v: string }>(sql`select nextval('invoice_no_seq') as v`);
    const [inv] = await tx
      .insert(invoices)
      .values({
        invoiceNo: formatInvoiceNo(new Date().getFullYear(), Number(seq[0]!.v)),
        jobCardId,
        customerId: job!.cId,
        vehicleId: job!.vId,
        customerName: job!.cName,
        customerPhone: job!.cPhone,
        vehicleReg: job!.vReg,
        vehicleDesc: [job!.vMake, job!.vModel, job!.vYear].filter(Boolean).join(" "),
        odometerKm: job!.job.odometerKm,
        subtotalPaisa: totals.subtotalPaisa,
        discountPaisa: totals.discountPaisa,
        taxPaisa: totals.taxPaisa,
        totalPaisa: totals.totalPaisa,
        status: deriveStatus({ totalPaisa: totals.totalPaisa, paidPaisa: 0 }),
        publicToken: generatePublicToken(),
      })
      .returning();

    if (items.length > 0) {
      await tx.insert(invoice_lines).values(
        items.map((i, n) => ({
          invoiceId: inv!.id,
          kind: i.kind,
          description: i.description,
          qty: i.qty,
          unitPricePaisa: i.unitPricePaisa,
          discountPaisa: i.discountPaisa,
          lineTotalPaisa: i.lineTotalPaisa,
          sortOrder: i.sortOrder ?? n,
        })),
      );
    }
    return inv!;
  });
}

async function pay(invoiceId: string, amountPaisa: number) {
  return db.transaction(async (tx) => {
    await tx.insert(payments).values({ invoiceId, amountPaisa, method: "cash" });
    const paid = await tx.execute<{ p: string }>(sql`
      select coalesce(sum(amount_paisa),0)::bigint as p from payments where invoice_id = ${invoiceId}::uuid`);
    const [inv] = await tx.select({ total: invoices.totalPaisa, voidedAt: invoices.voidedAt })
      .from(invoices).where(eq(invoices.id, invoiceId));
    const status = deriveStatus({
      totalPaisa: inv!.total,
      paidPaisa: Number(paid[0]!.p),
      voidedAt: inv!.voidedAt,
    });
    await tx.update(invoices).set({ status }).where(eq(invoices.id, invoiceId));
    return { status, paidPaisa: Number(paid[0]!.p) };
  });
}

async function cleanup(ids: string[]) {
  if (ids.length === 0) return;
  await db.execute(sql`alter table payments disable trigger user`);
  await db.delete(payments).where(inArray(payments.invoiceId, ids));
  await db.execute(sql`alter table payments enable trigger user`);
  await db.delete(invoices).where(inArray(invoices.id, ids));
}

async function main() {
  const created: string[] = [];

  /*
   * This script issues real invoices, so it needs a database with none in
   * it. Clearing blindly would be catastrophic against production, so it
   * refuses unless told explicitly.
   */
  const [existing] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(invoices);

  if ((existing?.n ?? 0) > 0) {
    if (!process.argv.includes("--reset-invoices")) {
      console.error(
        `\nRefusing to run: ${existing?.n} invoice(s) already exist.\n` +
          `This script issues and deletes invoices, so it needs a clean database.\n` +
          `Re-run with --reset-invoices to clear them first (never do this on production).\n`,
      );
      await client.end();
      process.exit(1);
    }
    await db.execute(sql`alter table payments disable trigger user`);
    await db.delete(payments);
    await db.execute(sql`alter table payments enable trigger user`);
    await db.delete(invoices);
    console.log(`Cleared ${existing?.n} pre-existing invoice(s)`);
  }

  const jobs = await db
    .select({ id: job_cards.id })
    .from(job_cards)
    .innerJoin(job_items, eq(job_items.jobCardId, job_cards.id))
    .where(inArray(job_cards.status, ["ready", "delivered"]))
    .groupBy(job_cards.id)
    .limit(40);

  console.log(`\n${jobs.length} invoiceable job cards available\n`);

  /* ── 1. numbering under concurrency ────────────────────────────────── */
  console.log("Invoice numbers are sequential and unique under parallel issue");
  {
    const batch = jobs.slice(0, 15);
    const results = await Promise.all(batch.map((j) => issueFor(j.id)));
    results.forEach((r) => created.push(r.id));

    const nos = results.map((r) => r.invoiceNo);
    check("all unique", new Set(nos).size === nos.length, `${nos.length} issued`);

    const nums = nos.map((n) => Number(n.split("-")[2])).sort((a, b) => a - b);
    check("contiguous", nums.every((n, i) => i === 0 || n === nums[i - 1]! + 1),
      `${nums[0]}..${nums.at(-1)}`);
    check("format INV-YYYY-NNNN", /^INV-\d{4}-\d{4,}$/.test(nos[0]!), nos[0]!);

    const tokens = results.map((r) => r.publicToken);
    check("tokens are 32 url-safe chars",
      tokens.every((t) => t.length === 32 && /^[A-Za-z0-9_-]+$/.test(t)), tokens[0]!);
    check("tokens are unique", new Set(tokens).size === tokens.length);
    check("tokens are not sequential",
      new Set(tokens.map((t) => t.slice(0, 6))).size === tokens.length);
  }

  /* ── 2. one invoice per job card ───────────────────────────────────── */
  console.log("\nOne invoice per job card");
  {
    const first = created[0]!;
    const [inv] = await db.select({ jobCardId: invoices.jobCardId }).from(invoices).where(eq(invoices.id, first));
    let blocked = false;
    try {
      const dup = await issueFor(inv!.jobCardId);
      created.push(dup.id);
    } catch {
      blocked = true;
    }
    check("a second invoice on the same job is refused by the unique index", blocked);
  }

  /* ── 3. snapshots do not drift ─────────────────────────────────────── */
  console.log("\nAn issued invoice is a snapshot");
  {
    const id = created[0]!;
    const [before] = await db.select().from(invoices).where(eq(invoices.id, id));
    const linesBefore = await db.select().from(invoice_lines).where(eq(invoice_lines.invoiceId, id));

    // Edit the job card's items underneath it.
    const items = await db.select().from(job_items).where(eq(job_items.jobCardId, before!.jobCardId));
    await db.update(job_items)
      .set({ description: "EDITED AFTER INVOICE", unitPricePaisa: 9999999, lineTotalPaisa: 9999999 })
      .where(eq(job_items.id, items[0]!.id));
    await db.insert(job_items).values({
      jobCardId: before!.jobCardId, kind: "labour", description: "ADDED AFTER INVOICE",
      qty: "1", unitPricePaisa: 500000, lineTotalPaisa: 500000, sortOrder: 99,
    });

    // Change the customer's phone number.
    const [cust] = await db.select().from(customers).where(eq(customers.id, before!.customerId));
    await db.update(customers).set({ phone: "0300-0000000", phoneNormalised: "923000000000" })
      .where(eq(customers.id, cust!.id));

    const [after] = await db.select().from(invoices).where(eq(invoices.id, id));
    const linesAfter = await db.select().from(invoice_lines).where(eq(invoice_lines.invoiceId, id));

    check("total unchanged after editing job items", after!.totalPaisa === before!.totalPaisa,
      `${before!.totalPaisa} → ${after!.totalPaisa}`);
    check("line count unchanged", linesAfter.length === linesBefore.length,
      `${linesBefore.length} → ${linesAfter.length}`);
    check("no line picked up the edited description",
      linesAfter.every((l) => l.description !== "EDITED AFTER INVOICE"));
    check("phone snapshot unchanged", after!.customerPhone === before!.customerPhone,
      `${before!.customerPhone}`);

    // Restore.
    await db.update(customers).set({ phone: cust!.phone, phoneNormalised: cust!.phoneNormalised })
      .where(eq(customers.id, cust!.id));
    await db.update(job_items).set({
      description: items[0]!.description, unitPricePaisa: items[0]!.unitPricePaisa,
      lineTotalPaisa: items[0]!.lineTotalPaisa,
    }).where(eq(job_items.id, items[0]!.id));
    await db.delete(job_items).where(eq(job_items.description, "ADDED AFTER INVOICE"));
  }

  /* ── 4. the triggers ───────────────────────────────────────────────── */
  console.log("\nThe database refuses to let money change");
  {
    const id = created[1]!;
    await pay(id, 10000);

    const refuse = async (label: string, run: () => Promise<unknown>) => {
      let blocked = false;
      let message = "";
      try {
        await run();
      } catch (e) {
        blocked = true;
        message = (e as Error).message.split("\n")[0]!.slice(0, 70);
      }
      check(label, blocked, message);
    };

    await refuse("UPDATE invoices.total_paisa", () =>
      db.execute(sql`update invoices set total_paisa = 1 where id = ${id}::uuid`));
    await refuse("UPDATE an invoice snapshot column", () =>
      db.execute(sql`update invoices set customer_phone = '920000000000' where id = ${id}::uuid`));
    await refuse("UPDATE a payment", () =>
      db.execute(sql`update payments set amount_paisa = 1 where invoice_id = ${id}::uuid`));
    await refuse("DELETE a payment", () =>
      db.execute(sql`delete from payments where invoice_id = ${id}::uuid`));
    await refuse("INSERT a zero payment", () =>
      db.execute(sql`insert into payments (invoice_id, amount_paisa, method) values (${id}::uuid, 0, 'cash')`));
    await refuse("INSERT a negative payment", () =>
      db.execute(sql`insert into payments (invoice_id, amount_paisa, method) values (${id}::uuid, -5, 'cash')`));

    // Status must still be movable — payments depend on it.
    let statusOk = true;
    try {
      await db.execute(sql`update invoices set status = 'partial' where id = ${id}::uuid`);
    } catch {
      statusOk = false;
    }
    check("status can still be updated", statusOk);
  }

  /* ── 5. the payment walkthrough ────────────────────────────────────── */
  console.log("\nRs 8,000 invoice, paid in two instalments");
  {
    // Build an exact Rs 8,000 invoice so the arithmetic is unambiguous, on a
    // job card that has not been invoiced yet.
    const [job] = await db
      .select({ id: job_cards.id, c: job_cards.customerId, v: job_cards.vehicleId })
      .from(job_cards)
      .where(
        and(
          inArray(job_cards.status, ["ready", "delivered"]),
          sql`not exists (select 1 from ${invoices} i where i.job_card_id = ${job_cards}.id)`,
        ),
      )
      .limit(1);

    const [inv] = await db.insert(invoices).values({
      invoiceNo: `INV-WALK-${Date.now()}`,
      jobCardId: job!.id, customerId: job!.c, vehicleId: job!.v,
      customerName: "Walkthrough", customerPhone: "923224188020",
      vehicleReg: "MNA-1234", vehicleDesc: "Toyota Corolla 2015",
      subtotalPaisa: toPaisa(8450), discountPaisa: toPaisa(450), taxPaisa: 0,
      totalPaisa: toPaisa(8000), status: "unpaid", publicToken: generatePublicToken(),
    }).returning();
    created.push(inv!.id);

    check("starts unpaid", inv!.status === "unpaid");
    check("total is Rs 8,000 in paisa", inv!.totalPaisa === 800000, `${inv!.totalPaisa}`);

    const first = await pay(inv!.id, toPaisa(5000));
    check("after Rs 5,000 → partial", first.status === "partial", first.status);
    check("balance is Rs 3,000",
      balancePaisa({ totalPaisa: inv!.totalPaisa, paidPaisa: first.paidPaisa }) === toPaisa(3000),
      `${balancePaisa({ totalPaisa: inv!.totalPaisa, paidPaisa: first.paidPaisa })} paisa`);

    const second = await pay(inv!.id, toPaisa(3000));
    check("after a further Rs 3,000 → paid", second.status === "paid", second.status);
    check("balance is zero",
      balancePaisa({ totalPaisa: inv!.totalPaisa, paidPaisa: second.paidPaisa }) === 0);

    const [stored] = await db.select({ status: invoices.status }).from(invoices).where(eq(invoices.id, inv!.id));
    check("the stored status matches the derived one", stored!.status === "paid", stored!.status);
  }

  /* ── 6. void ───────────────────────────────────────────────────────── */
  console.log("\nVoiding");
  {
    const id = created[2]!;
    await pay(id, 5000);
    await db.update(invoices)
      .set({ voidedAt: new Date(), voidReason: "verification", status: "void" })
      .where(eq(invoices.id, id));

    const [v] = await db.select().from(invoices).where(eq(invoices.id, id));
    check("void_reason is stored", Boolean(v!.voidReason));
    check("status is void", v!.status === "void");
    check("balance on a void invoice is zero",
      balancePaisa({ totalPaisa: v!.totalPaisa, paidPaisa: 5000, voidedAt: v!.voidedAt }) === 0);

    const receivables = await db.select({ id: invoices.id }).from(invoices)
      .where(inArray(invoices.status, ["unpaid", "partial"]));
    check("excluded from receivables", !receivables.some((r) => r.id === id));

    const [stillThere] = await db.select({ n: invoices.invoiceNo }).from(invoices).where(eq(invoices.id, id));
    check("still visible, not hidden", Boolean(stillThere));

    const payment = await db.select().from(payments).where(eq(payments.invoiceId, id));
    check("its payments stay attached", payment.length > 0, `${payment.length} payment(s)`);
  }

  /* ── 7. receivables ordering ───────────────────────────────────────── */
  console.log("\nReceivables");
  {
    const rows = await db.select({
      id: invoices.id, status: invoices.status, issuedAt: invoices.issuedAt,
    }).from(invoices)
      .where(inArray(invoices.status, ["unpaid", "partial"]))
      .orderBy(asc(invoices.issuedAt));

    check("every unpaid and partial invoice appears", rows.length > 0, `${rows.length} outstanding`);
    check("oldest first", rows.every((r, i) => i === 0 || rows[i - 1]!.issuedAt <= r.issuedAt));
    check("no paid or void invoice in the list",
      rows.every((r) => r.status === "unpaid" || r.status === "partial"));
  }

  /* ── 8. money is integers everywhere ───────────────────────────────── */
  console.log("\nNo float anywhere in the money path");
  {
    const cols = await db.execute<{ table_name: string; column_name: string; data_type: string }>(sql`
      select table_name, column_name, data_type
      from information_schema.columns
      where table_schema = 'public' and column_name like '%paisa%'
      order by table_name, column_name
    `);
    const bad = cols.filter((c) => c.data_type !== "bigint");
    check("every _paisa column is bigint", bad.length === 0,
      bad.length ? bad.map((c) => `${c.table_name}.${c.column_name}:${c.data_type}`).join(", ")
        : `${cols.length} columns checked`);

    const invs = await db.select({
      s: invoices.subtotalPaisa, d: invoices.discountPaisa,
      t: invoices.taxPaisa, tot: invoices.totalPaisa,
    }).from(invoices);
    check("every stored invoice figure is an integer",
      invs.every((i) => [i.s, i.d, i.t, i.tot].every(Number.isInteger)), `${invs.length} invoices`);

    check("subtotal − discount + tax === total",
      invs.every((i) => i.s - i.d + i.t === i.tot));

    const pays = await db.select({ a: payments.amountPaisa }).from(payments);
    check("every payment amount is a positive integer",
      pays.every((p) => Number.isInteger(p.a) && p.a > 0), `${pays.length} payments`);
  }

  await cleanup(created);
  console.log(`\n${passed} passed, ${failed} failed\n`);
  await client.end();
  process.exit(failed > 0 ? 1 : 0);
}

main().catch(async (err: unknown) => {
  console.error(err);
  await client.end();
  process.exit(1);
});
