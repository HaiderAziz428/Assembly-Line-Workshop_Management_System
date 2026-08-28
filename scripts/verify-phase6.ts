import { config } from "dotenv";

config({ path: ".env.local" });

/**
 * Phase 6 acceptance, checked against a real database.
 *
 * Every claim in the brief that can be proved with SQL is proved here, and
 * the ones that cannot (client-side compression, keyboard entry) are
 * covered by the browser suite instead.
 *
 *   npm run verify:phase6
 */

let passed = 0;
let failed = 0;

function check(label: string, ok: boolean, detail = "") {
  console.log(`  ${ok ? "PASS" : "FAIL"}  ${label}${detail ? ` — ${detail}` : ""}`);
  if (ok) passed++;
  else failed++;
}

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) {
    console.error("DATABASE_URL is not set.");
    process.exit(1);
  }

  const postgres = (await import("postgres")).default;
  const sql = postgres(url, { prepare: false, max: 1 });

  const {
    suggestReminders,
    isDue,
    bucketFor,
    reminderMessage,
    ODOMETER_TOLERANCE_KM,
  } = await import("../lib/reminders");
  const { fitTo, MAX_EDGE_PX, MAX_PHOTOS_PER_JOB } = await import("../lib/photos");
  const { resolveSettings, percentToBp, DEFAULT_SETTINGS } = await import(
    "../lib/settings"
  );

  console.log("\nPhase 6 — reminders, photos, settings, hardening\n");

  /* ── schema ─────────────────────────────────────────────────────────── */
  console.log("Schema");

  for (const table of [
    "app_settings",
    "reminder_rules",
    "reminders",
    "vehicle_photos",
  ]) {
    const [row] = await sql`
      select 1 as ok from information_schema.tables
      where table_schema = 'public' and table_name = ${table}
    `;
    check(`table ${table} exists`, Boolean(row));
  }

  /* ── a reminder needs a target, enforced by the database ─────────────── */
  console.log("\nA reminder requires a date or an odometer");

  const [vehicle] = await sql`
    select v.id, v.customer_id from vehicles v
    where v.deleted_at is null limit 1
  `;

  if (!vehicle) {
    check("a vehicle exists to test against", false, "seed the database first");
  } else {
    let rejected = false;
    try {
      await sql`
        insert into reminders (vehicle_id, customer_id, label)
        values (${vehicle.id}, ${vehicle.customer_id}, 'no target at all')
      `;
    } catch (error) {
      rejected = String(error).includes("reminders_needs_a_target");
    }
    check("a reminder with neither is refused at database level", rejected);

    // Date only, and odometer only, must both be accepted.
    const [dateOnly] = await sql`
      insert into reminders (vehicle_id, customer_id, label, due_date)
      values (${vehicle.id}, ${vehicle.customer_id}, 'verify date only', '2027-01-01')
      returning id
    `;
    check("a date alone is enough", Boolean(dateOnly));

    const [kmOnly] = await sql`
      insert into reminders (vehicle_id, customer_id, label, due_odometer)
      values (${vehicle.id}, ${vehicle.customer_id}, 'verify km only', 90000)
      returning id
    `;
    check("an odometer target alone is enough", Boolean(kmOnly));

    let negativeRejected = false;
    try {
      await sql`
        insert into reminders (vehicle_id, customer_id, label, due_odometer)
        values (${vehicle.id}, ${vehicle.customer_id}, 'negative', -5)
      `;
    } catch (error) {
      negativeRejected = String(error).includes("reminders_odometer_positive");
    }
    check("a negative odometer target is refused", negativeRejected);

    await sql`delete from reminders where label like 'verify %' or label = 'negative'`;
  }

  /* ── generation ─────────────────────────────────────────────────────── */
  console.log("\nGenerating reminders from a delivered job");

  const rules = await sql`
    select id, match_text, label, type, interval_km, interval_months
    from reminder_rules where active = 'yes' order by sort_order
  `;
  check("the three starting rules are installed", rules.length >= 3, `${rules.length} rules`);

  const oilRule = rules.find((r) => r.match_text === "oil");
  check(
    "the oil rule is 5,000 km or 6 months",
    oilRule?.interval_km === 5000 && oilRule?.interval_months === 6,
    oilRule ? `${oilRule.interval_km} km / ${oilRule.interval_months} months` : "missing",
  );

  const matchable = rules.map((r) => ({
    id: String(r.id),
    matchText: String(r.match_text),
    label: String(r.label),
    type: r.type as "service" | "inspection" | "custom",
    intervalKm: r.interval_km === null ? null : Number(r.interval_km),
    intervalMonths: r.interval_months === null ? null : Number(r.interval_months),
  }));

  const suggested = suggestReminders({
    descriptions: ["Engine oil change 5W-30"],
    rules: matchable,
    deliveredOn: "2026-08-27",
    odometerKm: 48_000,
  });
  const oil = suggested.find((s) => s.label.toLowerCase().includes("oil"));
  check(
    "an oil change is offered at +5,000 km or +6 months",
    oil?.dueOdometer === 53_000 && oil?.dueDate === "2027-02-27",
    oil ? `${oil.dueDate} / ${oil.dueOdometer} km` : "not offered",
  );

  check(
    "nothing is offered for a job that matches no rule",
    suggestReminders({
      descriptions: ["Headlight bulb"],
      rules: matchable,
      deliveredOn: "2026-08-27",
      odometerKm: 40_000,
    }).length === 0,
  );

  // Generation is a read; the write is a separate, explicit step.
  const genSource = await import("node:fs").then((fs) =>
    fs.readFileSync("lib/actions/reminders.ts", "utf8"),
  );
  const suggestFn = genSource.slice(
    genSource.indexOf("export async function suggestRemindersForJob"),
    genSource.indexOf("export async function confirmReminders"),
  );
  check(
    "suggesting reminders never writes — confirmation is a separate action",
    !/\.insert\(/.test(suggestFn),
  );

  /* ── due calculation ────────────────────────────────────────────────── */
  console.log("\nWhen a reminder becomes due");

  check(
    "due on date even though the car never came back",
    isDue(
      { dueDate: "2026-08-01", dueOdometer: 90_000 },
      { today: "2026-08-27", latestOdometerKm: 40_000 },
    ),
  );
  check(
    "due when the latest odometer is within 500 km",
    isDue(
      { dueDate: null, dueOdometer: 53_000 },
      { today: "2026-08-27", latestOdometerKm: 52_500 },
    ) &&
      !isDue(
        { dueDate: null, dueOdometer: 53_000 },
        { today: "2026-08-27", latestOdometerKm: 52_499 },
      ),
    `tolerance ${ODOMETER_TOLERANCE_KM} km`,
  );
  check(
    "an overdue date sorts into Overdue, not Due",
    bucketFor(
      { dueDate: "2026-08-01", dueOdometer: null },
      { today: "2026-08-27", latestOdometerKm: null },
    ) === "overdue",
  );

  /* ── the message ────────────────────────────────────────────────────── */
  console.log("\nThe WhatsApp message");

  const message = reminderMessage({
    customerName: "Ali Raza",
    make: "Toyota",
    model: "Corolla",
    registration: "MNA1234",
    label: "Engine oil change",
    workshopName: "Assembly Line",
    workshopPhone: "0322 4188020",
  });
  check("names the customer", message.includes("Ali Raza"));
  check("names the car and its plate", message.includes("Toyota Corolla (MNA-1234)"));
  check("names the service", message.includes("Engine oil change due hai"));

  /* ── photos ─────────────────────────────────────────────────────────── */
  console.log("\nIntake photos");

  const fitted = fitTo(4000, 3000);
  check(
    "a 4000x3000 camera photo is resized to 1600 on the long edge",
    fitted.width === MAX_EDGE_PX && fitted.height === 1200,
    `${fitted.width}x${fitted.height}`,
  );
  check(
    "a photo already smaller than the cap is left alone",
    fitTo(640, 480).width === 640,
  );
  check("a job card holds at most 8 photos", MAX_PHOTOS_PER_JOB === 8);

  const [photoFk] = await sql`
    select rc.delete_rule from information_schema.referential_constraints rc
    join information_schema.table_constraints tc
      on tc.constraint_name = rc.constraint_name
    where tc.table_name = 'vehicle_photos'
      and rc.constraint_name like '%job_card%'
  `;
  check(
    "deleting a job card cascades to its photos",
    photoFk?.delete_rule === "CASCADE",
    String(photoFk?.delete_rule ?? "none"),
  );

  const storedPhotos = await sql`
    select bytes, url from vehicle_photos where bytes is not null
  `;
  if (storedPhotos.length > 0) {
    const largest = Math.max(...storedPhotos.map((p) => Number(p.bytes)));
    check(
      "every stored photo is under 800KB",
      largest < 800 * 1024,
      `largest ${Math.round(largest / 1024)} KB`,
    );
  } else {
    console.log("  SKIP  no photos stored yet — the browser suite covers this");
  }

  /* ── settings ───────────────────────────────────────────────────────── */
  console.log("\nSettings");

  let secondRow = false;
  try {
    await sql`insert into app_settings (id) values (2)`;
  } catch (error) {
    secondRow = String(error).includes("app_settings_single_row");
  }
  check("settings cannot grow a second row", secondRow);

  check(
    "an empty settings table still produces working defaults",
    resolveSettings(null).workshopName === DEFAULT_SETTINGS.workshopName &&
      resolveSettings(null).invoicePrefix === "INV",
  );
  check(
    "a tax percent is stored as basis points",
    percentToBp("17.5") === 1750 && percentToBp("0") === 0,
  );
  check(
    "a tax percent outside 0-100 is refused",
    percentToBp("150") === null && percentToBp("abc") === null,
  );

  let badTax = false;
  try {
    await sql`update app_settings set default_tax_bp = 20000 where id = 1`;
  } catch (error) {
    badTax = String(error).includes("app_settings_tax_bp_range");
  }
  check("the database refuses a tax above 100%", badTax);

  const [ruleUnique] = await sql`
    select 1 as ok from pg_indexes
    where tablename = 'reminder_rules' and indexname = 'reminder_rules_match_unique'
  `;
  check("two rules cannot match the same word", Boolean(ruleUnique));

  /* ── privacy ────────────────────────────────────────────────────────── */
  console.log("\nPhotos stay private");

  const publicPage = await import("node:fs").then((fs) =>
    fs.readFileSync("app/api/invoice/[token]/page.tsx", "utf8"),
  );
  check(
    "the public invoice page never references photos",
    !publicPage.includes("vehicle_photos") && !publicPage.includes("/api/photos"),
  );

  const pdf = await import("node:fs").then((fs) =>
    fs.readFileSync("lib/pdf/invoice-pdf.tsx", "utf8"),
  );
  check("the invoice PDF never references photos", !pdf.includes("photo"));
  check(
    // Deliberately narrow: /margin/i also matches marginTop in the
    // stylesheet, which is a layout property and not a leak.
    "the invoice PDF still never shows cost or margin",
    !/costPaisa|grossProfit|marginPaisa|partsCost/i.test(pdf),
  );

  const proxy = await import("node:fs").then((fs) =>
    fs.readFileSync("proxy.ts", "utf8"),
  );
  check(
    "the photo route is not in the public path list",
    !proxy.includes("/api/photos"),
  );

  /* ── invoice numbering from settings ────────────────────────────────── */
  console.log("\nInvoices read the workshop from Settings");

  const invoiceAction = await import("node:fs").then((fs) =>
    fs.readFileSync("lib/actions/invoices.ts", "utf8"),
  );
  check(
    "the invoice number prefix comes from Settings",
    invoiceAction.includes("invoicePrefix") && invoiceAction.includes("getSettings"),
  );
  check(
    "the PDF takes its workshop details from Settings",
    pdf.includes("settings.workshopName") && pdf.includes("settings.workshopAddress"),
  );

  /* ── roles ──────────────────────────────────────────────────────────── */
  console.log("\nRoles, as groundwork");

  const guard = await import("node:fs").then((fs) =>
    fs.readFileSync("lib/auth-guard.ts", "utf8"),
  );
  check("requireRole exists", guard.includes("export function requireRole"));

  const fsMod = await import("node:fs");
  const guarded = ["customers", "expenses", "invoices", "jobs", "stock", "vehicles"]
    .map((f) => fsMod.readFileSync(`lib/actions/${f}.ts`, "utf8"))
    .filter((s) => s.includes("requireUser(DESTRUCTIVE_ROLES)")).length;
  check(
    "every delete and void is role-guarded",
    guarded === 6,
    `${guarded} of 6 modules`,
  );

  const [owner] = await sql`select role from users limit 1`;
  check(
    "the shared login is still an owner, so nothing changes today",
    owner?.role === "owner",
    String(owner?.role ?? "none"),
  );

  /* ── error and loading boundaries ───────────────────────────────────── */
  console.log("\nError and loading states");

  const segments = [
    "dashboard",
    "customers",
    "vehicles",
    "jobs",
    "invoices",
    "stock",
    "expenses",
    "reports",
    "reminders",
    "settings",
    "search",
  ];
  const missing = segments.filter(
    (s) =>
      !fsMod.existsSync(`app/(app)/${s}/error.tsx`) ||
      !fsMod.existsSync(`app/(app)/${s}/loading.tsx`),
  );
  check(
    "every route segment has an error and a loading state",
    missing.length === 0,
    missing.length ? `missing: ${missing.join(", ")}` : `${segments.length} segments`,
  );
  check("there is a global error boundary", fsMod.existsSync("app/global-error.tsx"));
  check("there is a root not-found page", fsMod.existsSync("app/not-found.tsx"));

  const errorState = fsMod.readFileSync("components/domain/error-state.tsx", "utf8");
  check(
    "the error screen shows a digest, never a stack trace",
    errorState.includes("digest") && !errorState.includes("error.stack"),
  );

  await sql.end();

  console.log(`\n${passed} passed, ${failed} failed\n`);
  if (failed > 0) process.exit(1);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
