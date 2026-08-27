import { config } from "dotenv";

config({ path: ".env.local" });

import { hash } from "bcryptjs";
import { and, eq, inArray, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";

import {
  customers,
  expenses,
  reminders,
  invoice_lines,
  invoices,
  job_cards,
  job_items,
  payments,
  stock_items,
  stock_movements,
  users,
  vehicleOwnerHistory,
  vehicles,
  type FuelType,
  type JobStatus,
  type PaymentMethod,
  type ExpenseCategory,
  type ReminderType,
  type StockCategory,
  type StockUnit,
} from "@/lib/db/schema";
import { loadSeedEnv } from "@/lib/env.seed";
import {
  deriveStatus,
  formatInvoiceNo,
  generatePublicToken,
  invoiceTotals,
} from "@/lib/invoices";
import { formatJobNo, lineTotalPaisa } from "@/lib/jobs";
import { toPaisa } from "@/lib/money";
import { normalisePhone, normaliseReg } from "@/lib/phone";

/**
 * Seeds the single workshop login plus demo data.
 *
 *   npm run db:seed                 40 customers, 60 vehicles
 *   npm run db:seed -- --volume     also generates 5,000 vehicles so search
 *                                   performance is tested honestly
 *   npm run db:seed -- --reset      clears demo data first
 */

/* ── source material ─────────────────────────────────────────────────── */

const FIRST_NAMES = [
  "Muhammad", "Ali", "Ahmed", "Usman", "Bilal", "Hamza", "Umar", "Zain",
  "Faisal", "Imran", "Kashif", "Adnan", "Tariq", "Nadeem", "Waseem", "Rizwan",
  "Shahid", "Asif", "Naveed", "Junaid", "Saad", "Owais", "Danish", "Fahad",
  "Ayesha", "Fatima", "Sana", "Hina", "Maryam", "Zainab", "Nimra", "Iqra",
];

const LAST_NAMES = [
  "Raza", "Khan", "Ahmed", "Malik", "Hussain", "Iqbal", "Sheikh", "Butt",
  "Chaudhry", "Qureshi", "Siddiqui", "Farooq", "Javed", "Aslam", "Rashid",
  "Mehmood", "Akhtar", "Bashir", "Hameed", "Sultan", "Gillani", "Abbas",
];

/** Multan and nearby series. */
const PLATE_SERIES = ["MNA", "MLD", "MNB", "MNC", "LEA", "LEB", "RIA"];

const MODELS: Record<string, string[]> = {
  Toyota: ["Corolla", "Yaris", "Hilux", "Fortuner", "Vitz", "Passo", "Prius"],
  Honda: ["Civic", "City", "BR-V", "Vezel", "Accord"],
  Suzuki: ["Mehran", "Cultus", "Alto", "Wagon R", "Bolan", "Swift", "Ravi"],
  Daihatsu: ["Mira", "Move", "Hijet"],
  KIA: ["Sportage", "Picanto", "Stonic"],
  Hyundai: ["Tucson", "Elantra", "Porter"],
};

const MAKES = Object.keys(MODELS);

const COLOURS = [
  "White", "Silver", "Black", "Grey", "Blue", "Red", "Beige", "Green",
];

const FUELS: FuelType[] = ["petrol", "diesel", "cng", "hybrid"];

const AREAS = [
  "Multan Public School Road", "Gulgasht Colony", "Shah Rukn-e-Alam Colony",
  "Cantt", "Bosan Road", "Model Town", "New Multan", "Wapda Town",
];

/** The work that actually comes through a Multan workshop. */
const LABOUR: [string, number][] = [
  ["Engine oil change", 800], ["Oil and filter change", 1200],
  ["Front brake pads replacement", 1500], ["Rear brake shoes", 1400],
  ["AC gas refill", 3500], ["AC compressor check", 2000],
  ["Wheel alignment", 1500], ["Wheel balancing", 800],
  ["Suspension inspection", 1000], ["Shock absorber replacement", 2500],
  ["Clutch plate replacement", 4500], ["Timing belt replacement", 6000],
  ["Battery check and charging", 500], ["Radiator flush", 1800],
  ["Spark plug replacement", 600], ["Tuning and computer scan", 2500],
  ["Headlight adjustment", 400], ["General service", 2000],
];

const PARTS: [string, number, number][] = [
  ["Engine oil 5W-30 (4L)", 6500, 5200], ["Oil filter", 850, 600],
  ["Air filter", 1200, 900], ["Cabin filter", 1500, 1100],
  ["Front brake pads set", 4500, 3400], ["Rear brake shoes set", 3200, 2400],
  ["Spark plugs (set of 4)", 2800, 2000], ["Battery 12V 65Ah", 18000, 15000],
  ["Radiator coolant (2L)", 1400, 1000], ["Wiper blades pair", 1600, 1100],
  ["Headlight bulb", 900, 600], ["Clutch plate", 9500, 7500],
  ["Timing belt kit", 12000, 9000], ["Shock absorber", 7500, 5800],
];

const VENDORS = [
  "Al-Rehman Auto Parts", "Bismillah Motors", "Chungi No 6 Spare Parts",
  "Hussain Auto Store", "Multan Auto Traders",
];

const MECHANICS = ["Akram", "Shahzad", "Nadeem", "Riaz", "Yasin"];

const COMPLAINTS = [
  "Engine making noise on cold start",
  "AC not cooling properly",
  "Brakes squeaking when stopping",
  "Car pulling to the left while driving",
  "Due for routine service",
  "Battery drains overnight",
  "Suspension knocking over bumps",
  "Clutch slipping on inclines",
  "Overheating in traffic",
  "Steering feels loose",
];

/** What actually sits on the shelf in a Multan workshop. */
const SHELF: [string, StockCategory, StockUnit, number, number, number][] = [
  // name, category, unit, reorder level, cost, sale price
  ["Engine oil 5W-30 (4L)", "oil", "pc", 4, 5200, 6500],
  ["Engine oil 20W-50 (4L)", "oil", "pc", 4, 4400, 5600],
  ["Gear oil (1L)", "oil", "litre", 3, 900, 1300],
  ["Oil filter — Toyota", "filter", "pc", 6, 600, 850],
  ["Oil filter — Honda", "filter", "pc", 6, 620, 880],
  ["Oil filter — Suzuki", "filter", "pc", 6, 520, 750],
  ["Air filter", "filter", "pc", 4, 900, 1200],
  ["Cabin filter", "filter", "pc", 3, 1100, 1500],
  ["Spark plugs (set of 4)", "plug", "set", 3, 2000, 2800],
  ["Brake fluid DOT-3 (500ml)", "fluid", "pc", 4, 550, 800],
  ["Radiator coolant (2L)", "fluid", "pc", 3, 1000, 1400],
  ["Wiper blades pair", "consumable", "set", 2, 1100, 1600],
  ["Headlight bulb H4", "consumable", "pc", 5, 600, 900],
  ["Battery terminal", "consumable", "pc", 2, 250, 450],
];

/** What a small workshop actually spends money on, month to month. */
const RECURRING: [ExpenseCategory, string, number][] = [
  ["rent", "Workshop rent", 45000],
  ["salary", "Mechanic salaries", 85000],
  ["utilities", "Electricity bill", 12000],
  ["utilities", "Water and gas", 3500],
];

const OCCASIONAL: [ExpenseCategory, string, number, number][] = [
  // category, description, min, max
  ["fuel", "Fuel for the pickup", 1500, 4000],
  ["market_run", "Market run — parts collection", 500, 1500],
  ["tools", "Spanner set", 2500, 9000],
  ["tools", "Air compressor service", 3000, 7000],
  ["misc", "Tea and refreshments", 800, 2500],
  ["misc", "Workshop cleaning", 1000, 3000],
  ["market_run", "Courier for a part from Lahore", 800, 2200],
];

/* ── deterministic pseudo-random ─────────────────────────────────────── */

/**
 * Seeded so a re-seed produces the same demo data. Debugging a search bug
 * against data that changes every run is a waste of an afternoon.
 */
function makeRandom(seed: number) {
  let state = seed;
  return () => {
    state = (state * 1664525 + 1013904223) % 4294967296;
    return state / 4294967296;
  };
}

const rnd = makeRandom(20260827);

const pick = <T,>(items: readonly T[]): T =>
  items[Math.floor(rnd() * items.length)]!;

const intBetween = (min: number, max: number) =>
  min + Math.floor(rnd() * (max - min + 1));

function uniquePhone(used: Set<string>): string {
  for (;;) {
    // Real Pakistani mobile prefixes.
    const prefix = pick(["300", "301", "302", "313", "321", "322", "331", "345"]);
    const rest = String(intBetween(1000000, 9999999));
    const raw = `0${prefix}-${rest}`;
    const normalised = normalisePhone(raw);
    if (!used.has(normalised)) {
      used.add(normalised);
      return raw;
    }
  }
}

function uniquePlate(used: Set<string>): string {
  for (;;) {
    const raw = `${pick(PLATE_SERIES)}-${intBetween(1000, 9999)}`;
    const normalised = normaliseReg(raw);
    if (!used.has(normalised)) {
      used.add(normalised);
      return raw;
    }
  }
}

function chassis(): string {
  const letters = "ABCDEFGHJKLMNPRSTUVWXYZ";
  let out = "";
  for (let i = 0; i < 6; i++) out += letters[Math.floor(rnd() * letters.length)];
  return out + String(intBetween(100000, 999999));
}

const isoDaysAgo = (days: number) =>
  new Date(Date.now() - days * 86400000).toISOString().slice(0, 10);

/* ── main ────────────────────────────────────────────────────────────── */

async function main() {
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) throw new Error("DATABASE_URL is not set.");

  const args = process.argv.slice(2);
  const withVolume = args.includes("--volume");
  const reset = args.includes("--reset");

  const client = postgres(databaseUrl, { max: 1, prepare: false });
  const db = drizzle(client, {
    schema: { users, customers, vehicles, vehicleOwnerHistory },
  });

  try {
    /* 1. the single shared login */
    const seed = loadSeedEnv();
    const email = seed.SEED_USER_EMAIL.trim().toLowerCase();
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

    /* 2. reset demo data if asked */
    if (reset) {
      /*
       * Children first — job cards reference vehicles, invoices reference
       * job cards, so deleting a parent while a child exists trips the
       * foreign key.
       *
       * Payments are append-only by database trigger, which is exactly the
       * guarantee Phase 3 depends on. Clearing demo data is the one place
       * that has to step around it, briefly and explicitly.
       */
      await db.execute(sql`alter table payments disable trigger user`);
      await db.delete(payments);
      await db.execute(sql`alter table payments enable trigger user`);

      await db.delete(expenses);
      await db.delete(invoice_lines);
      await db.delete(invoices);
      await db.delete(stock_movements);
      await db.delete(job_items);
      await db.delete(job_cards);
      await db.delete(vehicleOwnerHistory);
      await db.delete(vehicles);
      await db.delete(customers);
      await db.delete(stock_items);

      // Document numbers restart with the data they belong to.
      await db.execute(sql`alter sequence job_no_seq restart with 1`);
      await db.execute(sql`alter sequence invoice_no_seq restart with 1`);
      console.log("Cleared customers, vehicles, job cards, invoices and expenses");
    }

    const counted = await db
      .select({ n: sql<number>`count(*)::int` })
      .from(customers);
    const customerCount = counted[0]?.n ?? 0;

    // Demo data is written once. --volume must still work on top of it, so
    // this only skips the demo block, never the volume block below.
    const skipDemo = customerCount > 0 && !reset;
    if (skipDemo) {
      console.log(
        `${customerCount} customers already present — skipping demo data. Use --reset to rebuild.`,
      );
    }

    /* 3. demo customers */
    // Preloaded from the database so generated identifiers cannot collide
    // with rows an earlier run already wrote.
    const usedPhones = new Set(
      (await db.select({ p: customers.phoneNormalised }).from(customers)).map(
        (r) => r.p,
      ),
    );
    const usedPlates = new Set(
      (
        await db
          .select({ r: vehicles.registrationNormalised })
          .from(vehicles)
      ).map((r) => r.r),
    );

    const customerRows = Array.from({ length: skipDemo ? 0 : 40 }, () => {
      const name = `${pick(FIRST_NAMES)} ${pick(LAST_NAMES)}`;
      const phone = uniquePhone(usedPhones);
      return {
        name,
        phone,
        phoneNormalised: normalisePhone(phone),
        address: `${pick(AREAS)}, Multan`,
      };
    });

    // One known record so the acceptance criteria have something to aim at.
    const anchorPhone = "0322-418 8020";
    if (!skipDemo) customerRows[0] = {
      name: "Ali Raza",
      phone: anchorPhone,
      phoneNormalised: normalisePhone(anchorPhone),
      address: "Multan Public School Road, 5 Marla Scheme, Multan",
    };

    const insertedCustomers = skipDemo
      ? []
      : await db
          .insert(customers)
          .values(customerRows)
          .returning({ id: customers.id });

    if (!skipDemo) console.log(`Created ${insertedCustomers.length} customers`);

    /* 4. demo vehicles */
    const vehicleRows = Array.from({ length: skipDemo ? 0 : 60 }, () => {
      const make = pick(MAKES);
      const plate = uniquePlate(usedPlates);
      return {
        registration: plate,
        registrationNormalised: normaliseReg(plate),
        customerId: pick(insertedCustomers).id,
        make,
        model: pick(MODELS[make]!),
        year: intBetween(2004, 2024),
        colour: pick(COLOURS),
        chassisNo: chassis(),
        engineNo: chassis(),
        fuelType: pick(FUELS),
      };
    });

    // A known plate, on the known customer.
    const anchorPlate = "MNA-1234";
    if (!skipDemo) {
      usedPlates.add(normaliseReg(anchorPlate));
      vehicleRows[0] = {
        registration: anchorPlate,
        registrationNormalised: normaliseReg(anchorPlate),
        customerId: insertedCustomers[0]!.id,
        make: "Toyota",
        model: "Corolla",
        year: 2019,
        colour: "White",
        chassisNo: chassis(),
        engineNo: chassis(),
        fuelType: "petrol",
      };
    }

    const insertedVehicles = skipDemo
      ? []
      : await db
          .insert(vehicles)
          .values(vehicleRows)
          .returning({ id: vehicles.id, customerId: vehicles.customerId });

    if (!skipDemo) console.log(`Created ${insertedVehicles.length} vehicles`);

    /* 5. ownership history — one open row per vehicle */
    if (insertedVehicles.length > 0) {
      await db.insert(vehicleOwnerHistory).values(
        insertedVehicles.map((v) => ({
          vehicleId: v.id,
          customerId: v.customerId,
          fromDate: isoDaysAgo(intBetween(200, 1200)),
        })),
      );
    }

    /* 6. two cars that have already changed hands */
    const transferred = insertedVehicles.slice(1, 3);
    for (const v of transferred) {
      const previousOwner = insertedCustomers.find((c) => c.id !== v.customerId);
      if (!previousOwner) continue;

      const handover = isoDaysAgo(intBetween(30, 180));

      // Close the row the car currently has, and put the previous owner
      // before it — the same shape transferVehicleOwner produces.
      await db
        .update(vehicleOwnerHistory)
        .set({ fromDate: handover })
        .where(eq(vehicleOwnerHistory.vehicleId, v.id));

      await db.insert(vehicleOwnerHistory).values({
        vehicleId: v.id,
        customerId: previousOwner.id,
        fromDate: isoDaysAgo(intBetween(400, 1000)),
        toDate: handover,
      });
    }

    if (transferred.length > 0) {
      console.log(
        `Recorded ownership transfers on ${transferred.length} vehicles`,
      );
    }

    /* 7. volume, for honest search timing */
    if (withVolume) {
      console.log("Generating volume data — this takes a minute…");

      const VOLUME_CUSTOMERS = 2000;
      const VOLUME_VEHICLES = 5000;
      const BATCH = 500;

      const volumeCustomerIds: string[] = [];
      for (let i = 0; i < VOLUME_CUSTOMERS; i += BATCH) {
        const batch = Array.from(
          { length: Math.min(BATCH, VOLUME_CUSTOMERS - i) },
          () => {
            const phone = uniquePhone(usedPhones);
            return {
              name: `${pick(FIRST_NAMES)} ${pick(LAST_NAMES)}`,
              phone,
              phoneNormalised: normalisePhone(phone),
              address: `${pick(AREAS)}, Multan`,
            };
          },
        );
        const rows = await db
          .insert(customers)
          .values(batch)
          .returning({ id: customers.id });
        volumeCustomerIds.push(...rows.map((r) => r.id));
      }

      for (let i = 0; i < VOLUME_VEHICLES; i += BATCH) {
        const batch = Array.from(
          { length: Math.min(BATCH, VOLUME_VEHICLES - i) },
          () => {
            const make = pick(MAKES);
            const plate = uniquePlate(usedPlates);
            return {
              registration: plate,
              registrationNormalised: normaliseReg(plate),
              customerId: pick(volumeCustomerIds),
              make,
              model: pick(MODELS[make]!),
              year: intBetween(2004, 2024),
              colour: pick(COLOURS),
              chassisNo: chassis(),
              engineNo: chassis(),
              fuelType: pick(FUELS),
            };
          },
        );
        await db.insert(vehicles).values(batch);
      }

      console.log(
        `Added ${VOLUME_CUSTOMERS} customers and ${VOLUME_VEHICLES} vehicles of volume data`,
      );

      /*
       * 2,000 invoices with payments spread across the year, so the report
       * timings in the acceptance criteria are measured against something
       * the size of a real year's trading rather than a demo set.
       */
      const VOLUME_INVOICES = 2000;
      const year = new Date().getFullYear();
      // --volume is additive, so document numbers carry a per-run token and
      // a second run does not collide with the first.
      const runTag = Date.now().toString(36).slice(-5);
      const volumeVehicles = await db
        .select({ id: vehicles.id, customerId: vehicles.customerId })
        .from(vehicles)
        .limit(600);

      let made = 0;
      for (let i = 0; i < VOLUME_INVOICES; i += BATCH) {
        const size = Math.min(BATCH, VOLUME_INVOICES - i);
        const jobRows = Array.from({ length: size }, (_, n) => {
          const car = volumeVehicles[(i + n) % volumeVehicles.length]!;
          // Spread across the last year, but never less than three days
          // ago: delivery and invoicing add 36 hours, and an invoice dated
          // in the future would make its days-outstanding negative.
          const daysAgo = 3 + (((i + n) * 7919) % 357);
          const receivedAt = new Date(Date.now() - daysAgo * 86400000);
          return {
            jobNo: `JCV-${year}-${runTag}-${i + n}`,
            vehicleId: car.id,
            customerId: car.customerId,
            status: "delivered" as JobStatus,
            complaint: pick(COMPLAINTS),
            diagnosis: "Confirmed on inspection",
            odometerKm: intBetween(20000, 180000),
            receivedAt,
            deliveredAt: new Date(receivedAt.getTime() + 36 * 3600000),
          };
        });

        const jobs = await db
          .insert(job_cards)
          .values(jobRows)
          .returning({ id: job_cards.id, receivedAt: job_cards.receivedAt });

        const itemRows = jobs.flatMap((j) => {
          const [labourDesc, labourRs] = pick(LABOUR);
          const [partDesc, partPrice, partCost] = pick(PARTS);
          return [
            {
              jobCardId: j.id,
              kind: "labour" as const,
              description: labourDesc,
              qty: "1",
              unitPricePaisa: toPaisa(labourRs),
              discountPaisa: 0,
              lineTotalPaisa: toPaisa(labourRs),
              sortOrder: 0,
            },
            {
              jobCardId: j.id,
              kind: "part" as const,
              description: partDesc,
              partSource: "market" as const,
              vendor: pick(VENDORS),
              costPaisa: toPaisa(partCost),
              qty: "1",
              unitPricePaisa: toPaisa(partPrice),
              discountPaisa: 0,
              lineTotalPaisa: toPaisa(partPrice),
              sortOrder: 1,
            },
          ];
        });
        await db.insert(job_items).values(itemRows);

        const invoiceRows = jobs.map((j, n) => {
          const total = itemRows[n * 2]!.lineTotalPaisa + itemRows[n * 2 + 1]!.lineTotalPaisa;
          const issuedAt = new Date(j.receivedAt.getTime() + 36 * 3600000);
          return {
            invoiceNo: `INVV-${year}-${runTag}-${i + n}`,
            jobCardId: j.id,
            customerId: volumeVehicles[(i + n) % volumeVehicles.length]!.customerId,
            vehicleId: volumeVehicles[(i + n) % volumeVehicles.length]!.id,
            customerName: `${pick(FIRST_NAMES)} ${pick(LAST_NAMES)}`,
            customerPhone: uniquePhone(usedPhones),
            vehicleReg: `VOL-${runTag}-${i + n}`,
            vehicleDesc: "Toyota Corolla",
            issuedAt,
            subtotalPaisa: total,
            discountPaisa: 0,
            taxPaisa: 0,
            totalPaisa: total,
            status: "unpaid" as const,
            publicToken: generatePublicToken(),
          };
        });

        const inserted = await db
          .insert(invoices)
          .values(invoiceRows)
          .returning({ id: invoices.id, total: invoices.totalPaisa, issuedAt: invoices.issuedAt });

        // Four in five get paid, mostly on the day, some later.
        const paymentRows = inserted
          .filter((_, n) => (i + n) % 5 !== 0)
          .map((inv) => ({
            invoiceId: inv.id,
            amountPaisa: inv.total,
            method: "cash" as const,
            receivedAt: new Date(inv.issuedAt.getTime() + intBetween(0, 5) * 86400000),
          }));
        if (paymentRows.length > 0) {
          await db.insert(payments).values(paymentRows);
          await db
            .update(invoices)
            .set({ status: "paid" })
            .where(inArray(invoices.id, paymentRows.map((p) => p.invoiceId)));
        }

        made += inserted.length;
      }

      // A full year of expenses now has a year of trading to sit against.
      const volumeExpenses: {
        category: ExpenseCategory;
        description: string;
        amountPaisa: number;
        spentOn: string;
        vendor: string | null;
      }[] = [];
      const now = new Date();
      for (let monthsBack = 2; monthsBack < 12; monthsBack++) {
        const month = new Date(
          Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - monthsBack, 1),
        );
        const y = month.getUTCFullYear();
        const m = month.getUTCMonth() + 1;
        const daysInMonth = new Date(Date.UTC(y, m, 0)).getUTCDate();
        const day = (n: number) =>
          `${y}-${String(m).padStart(2, "0")}-${String(Math.min(n, daysInMonth)).padStart(2, "0")}`;

        for (const [category, description, rupees] of RECURRING) {
          volumeExpenses.push({
            category,
            description,
            amountPaisa: toPaisa(rupees),
            spentOn: day(category === "rent" ? 3 : category === "salary" ? 1 : 8),
            vendor: null,
          });
        }
        for (let n = 0; n < intBetween(4, 9); n++) {
          const [category, description, min, max] = pick(OCCASIONAL);
          volumeExpenses.push({
            category,
            description,
            amountPaisa: toPaisa(intBetween(min, max)),
            spentOn: day(intBetween(1, daysInMonth)),
            vendor: category === "market_run" ? pick(VENDORS) : null,
          });
        }
      }
      await db.insert(expenses).values(volumeExpenses);

      console.log(
        `Added ${made} invoices with payments and ${volumeExpenses.length} more expenses`,
      );

      /*
       * Reminders, so the /reminders screen and its due calculation are
       * measured against a real backlog rather than the handful the demo
       * set raises. Spread across overdue, due and upcoming, because the
       * three buckets are what the page actually has to sort.
       */
      const REMINDER_LABELS: [string, ReminderType][] = [
        ["Engine oil change", "service"],
        ["Filter change", "service"],
        ["Brake check", "inspection"],
        ["Tyre rotation", "service"],
      ];

      const reminderRows = volumeVehicles.slice(0, 1500).map((car, n) => {
        const [label, type] = REMINDER_LABELS[n % REMINDER_LABELS.length]!;
        // -120 to +240 days, so every bucket is populated.
        const offset = ((n * 5077) % 361) - 120;
        const due = new Date(Date.now() + offset * 86400000);
        return {
          vehicleId: car.id,
          customerId: car.customerId,
          type,
          label,
          dueDate: due.toISOString().slice(0, 10),
          dueOdometer: 40000 + ((n * 733) % 120000),
        };
      });

      await db.insert(reminders).values(reminderRows);
      console.log(`Raised ${reminderRows.length} reminders`);
    }

    /* 7b. the shelf, with an opening purchase for each item */
    const shelfIds = new Map<string, string>();
    if (!skipDemo) {
      for (const [name, category, unit, reorder, cost, sale] of SHELF) {
        const [row] = await db
          .insert(stock_items)
          .values({
            name,
            category,
            unit,
            reorderLevel: String(reorder),
            lastCostPaisa: toPaisa(cost),
            salePricePaisa: toPaisa(sale),
            qtyOnHand: "0",
          })
          .returning({ id: stock_items.id });
        if (!row) continue;
        shelfIds.set(name, row.id);

        // Everything on the shelf got there through a purchase; the ledger
        // is the only way a quantity is allowed to move.
        const opening = intBetween(reorder, reorder * 4);
        await db.insert(stock_movements).values({
          stockItemId: row.id,
          delta: String(opening),
          reason: "purchase",
          unitCostPaisa: toPaisa(cost),
          vendor: pick(VENDORS),
          note: "Opening stock",
        });
        await db
          .update(stock_items)
          .set({ qtyOnHand: String(opening) })
          .where(eq(stock_items.id, row.id));
      }
      console.log(`Created ${shelfIds.size} stock items with opening purchases`);
    }

    /* 8. job cards across the whole lifecycle */
    /*
     * Concentrated on a dozen cars rather than spread one-per-vehicle, so
     * the service history timeline has something to actually show. A
     * workshop's value is in the cars that keep coming back.
     */
    const jobVehicles = insertedVehicles.slice(0, 12);
    if (jobVehicles.length > 0) {
      const year = new Date().getFullYear();

      // Chosen so the board has something in every column, history behind
      // it, and a few cars that are already late.
      const plan: { status: JobStatus; daysAgo: number; overdue?: boolean }[] = [
        { status: "received", daysAgo: 0 },
        { status: "received", daysAgo: 1 },
        { status: "received", daysAgo: 2, overdue: true },
        { status: "in_progress", daysAgo: 0 },
        { status: "in_progress", daysAgo: 1 },
        { status: "in_progress", daysAgo: 3, overdue: true },
        { status: "in_progress", daysAgo: 4, overdue: true },
        { status: "awaiting_parts", daysAgo: 2 },
        { status: "awaiting_parts", daysAgo: 5, overdue: true },
        { status: "ready", daysAgo: 1 },
        { status: "ready", daysAgo: 2 },
        { status: "cancelled", daysAgo: 20 },
      ];
      for (let i = 0; i < 22; i++) {
        plan.push({ status: "delivered", daysAgo: 25 + i * 12 });
      }

      for (const [i, entry] of plan.entries()) {
        const car = jobVehicles[i % jobVehicles.length]!;
        const receivedAt = new Date(Date.now() - entry.daysAgo * 86400000);
        const promisedAt = new Date(
          receivedAt.getTime() + (entry.overdue ? 4 : 48) * 3600000,
        );

        const seqRow = await db.execute<{ v: string }>(
          sql`select nextval('job_no_seq') as v`,
        );
        const seq = Number(seqRow[0]?.v ?? 1);

        const [job] = await db
          .insert(job_cards)
          .values({
            jobNo: formatJobNo(year, seq),
            vehicleId: car.id,
            customerId: car.customerId,
            status: entry.status,
            complaint: pick(COMPLAINTS),
            diagnosis:
              entry.status === "received" ? null : "Confirmed on inspection",
            odometerKm: intBetween(20000, 180000),
            receivedAt,
            promisedAt,
            deliveredAt:
              entry.status === "delivered"
                ? new Date(receivedAt.getTime() + 36 * 3600000)
                : null,
            assignedTo: entry.status === "received" ? null : pick(MECHANICS),
            notes:
              entry.status === "cancelled"
                ? "Cancelled: customer took the car elsewhere"
                : null,
          })
          .returning({ id: job_cards.id });

        if (!job) continue;

        // A just-received car has not been worked on yet.
        if (entry.status === "received") continue;

        const rows = [];
        let order = 0;

        for (let n = 0; n < intBetween(1, 3); n++) {
          const [desc, rupees] = pick(LABOUR);
          const unit = toPaisa(rupees);
          rows.push({
            jobCardId: job.id,
            kind: "labour" as const,
            description: desc,
            qty: "1",
            unitPricePaisa: unit,
            discountPaisa: 0,
            lineTotalPaisa: lineTotalPaisa({ qty: 1, unitPricePaisa: unit }),
            sortOrder: order++,
          });
        }

        const shelfNames = [...shelfIds.keys()];

        for (let n = 0; n < intBetween(0, 3); n++) {
          // Roughly half the parts come off the shelf; the rest are bought
          // for the job and never enter stock.
          const fromStock = shelfNames.length > 0 && rnd() < 0.5;

          if (fromStock) {
            const name = pick(shelfNames);
            const spec = SHELF.find((x) => x[0] === name)!;
            rows.push({
              jobCardId: job.id,
              kind: "part" as const,
              description: name,
              partSource: "stock" as const,
              stockItemId: shelfIds.get(name)!,
              vendor: null,
              costPaisa: toPaisa(spec[4]),
              qty: "1",
              unitPricePaisa: toPaisa(spec[5]),
              discountPaisa: 0,
              lineTotalPaisa: lineTotalPaisa({
                qty: 1,
                unitPricePaisa: toPaisa(spec[5]),
              }),
              sortOrder: order++,
            });
          } else {
            const [desc, price, cost] = pick(PARTS);
            const unit = toPaisa(price);
            rows.push({
              jobCardId: job.id,
              kind: "part" as const,
              description: desc,
              partSource: "market" as const,
              stockItemId: null,
              // A market part records the shop and what we paid; that cost
              // cannot be reconstructed after the fact.
              vendor: pick(VENDORS),
              costPaisa: toPaisa(cost),
              qty: "1",
              unitPricePaisa: unit,
              discountPaisa: 0,
              lineTotalPaisa: lineTotalPaisa({ qty: 1, unitPricePaisa: unit }),
              sortOrder: order++,
            });
          }
        }

        if (rows.length > 0) {
          await db.insert(job_items).values(rows);

          // Every stock line takes its part off the shelf through a movement,
          // exactly as addJobItem does.
          for (const r of rows) {
            if (!("stockItemId" in r) || !r.stockItemId) continue;
            await db.insert(stock_movements).values({
              stockItemId: r.stockItemId,
              delta: String(-Number(r.qty)),
              reason: "used",
              jobCardId: job.id,
            });
            await db
              .update(stock_items)
              .set({
                qtyOnHand: sql`${stock_items.qtyOnHand} - ${r.qty}::numeric`,
              })
              .where(eq(stock_items.id, r.stockItemId));
          }
        }
      }

      console.log(`Created ${plan.length} job cards with line items`);
    }

    /* 9. invoices against delivered work, in every payment state */
    {
      const invoiceable = await db
        .select({
          id: job_cards.id,
          customerId: job_cards.customerId,
          vehicleId: job_cards.vehicleId,
          odometerKm: job_cards.odometerKm,
          receivedAt: job_cards.receivedAt,
        })
        .from(job_cards)
        /*
         * Delivered work that has NOT already been invoiced.
         *
         * Without the second clause a re-run — which is exactly what
         * `--volume` on an existing database is — tries to issue a second
         * invoice for every job card that already has one, and dies on
         * invoices_job_card_unique after the volume rows have landed.
         */
        .where(
          and(
            eq(job_cards.status, "delivered"),
            sql`not exists (
              select 1 from ${invoices} inv where inv.job_card_id = ${job_cards}.id
            )`,
          ),
        );

      const year = new Date().getFullYear();
      const methods: PaymentMethod[] = ["cash", "bank", "easypaisa", "jazzcash"];
      let issued = 0;
      let voided = 0;

      for (const [i, job] of invoiceable.entries()) {
        const items = await db
          .select()
          .from(job_items)
          .where(eq(job_items.jobCardId, job.id));
        if (items.length === 0) continue;

        const [cust] = await db
          .select({ name: customers.name, phone: customers.phone })
          .from(customers)
          .where(eq(customers.id, job.customerId));
        const [veh] = await db
          .select({
            registration: vehicles.registration,
            make: vehicles.make,
            model: vehicles.model,
            year: vehicles.year,
          })
          .from(vehicles)
          .where(eq(vehicles.id, job.vehicleId));
        if (!cust || !veh) continue;

        // A discount on roughly one invoice in four, as happens.
        const discountPaisa = rnd() < 0.25 ? toPaisa(intBetween(2, 8) * 100) : 0;
        const totals = invoiceTotals({
          lineTotalsPaisa: items.map((it) => it.lineTotalPaisa),
          discountPaisa,
        });

        const seqRow = await db.execute<{ v: string }>(
          sql`select nextval('invoice_no_seq') as v`,
        );

        // Invoiced a day after the car went out.
        const issuedAt = new Date(job.receivedAt.getTime() + 36 * 3600000);

        const [inv] = await db
          .insert(invoices)
          .values({
            invoiceNo: formatInvoiceNo(year, Number(seqRow[0]?.v ?? 1)),
            jobCardId: job.id,
            customerId: job.customerId,
            vehicleId: job.vehicleId,
            customerName: cust.name,
            customerPhone: cust.phone,
            vehicleReg: veh.registration,
            vehicleDesc: [veh.make, veh.model, veh.year].filter(Boolean).join(" "),
            odometerKm: job.odometerKm,
            issuedAt,
            subtotalPaisa: totals.subtotalPaisa,
            discountPaisa: totals.discountPaisa,
            taxPaisa: totals.taxPaisa,
            totalPaisa: totals.totalPaisa,
            status: "unpaid",
            publicToken: generatePublicToken(),
          })
          .returning({ id: invoices.id });

        if (!inv) continue;
        issued++;

        await db.insert(invoice_lines).values(
          items.map((it, n) => ({
            invoiceId: inv.id,
            kind: it.kind,
            description: it.description,
            qty: it.qty,
            unitPricePaisa: it.unitPricePaisa,
            discountPaisa: it.discountPaisa,
            lineTotalPaisa: it.lineTotalPaisa,
            sortOrder: it.sortOrder ?? n,
          })),
        );

        // One invoice in ten is voided, so the receivables list has to prove
        // it excludes them.
        if (i % 10 === 7) {
          await db
            .update(invoices)
            .set({
              voidedAt: new Date(issuedAt.getTime() + 86400000),
              voidReason: "Wrong vehicle on the job card — reissued",
              status: "void",
            })
            .where(eq(invoices.id, inv.id));
          voided++;
          continue;
        }

        // Spread across paid in full, part paid, and untouched.
        const roll = i % 5;
        let paidPaisa = 0;

        if (roll === 0 || roll === 1 || roll === 2) {
          await db.insert(payments).values({
            invoiceId: inv.id,
            amountPaisa: totals.totalPaisa,
            method: pick(methods),
            receivedAt: new Date(issuedAt.getTime() + 3600000),
          });
          paidPaisa = totals.totalPaisa;
        } else if (roll === 3 && totals.totalPaisa > 200000) {
          // A part payment, rounded to whole hundreds like real cash.
          const part = Math.min(
            totals.totalPaisa - 10000,
            toPaisa(Math.round(totals.totalPaisa / 100 / 2 / 100) * 100),
          );
          if (part > 0) {
            await db.insert(payments).values({
              invoiceId: inv.id,
              amountPaisa: part,
              method: pick(methods),
              receivedAt: new Date(issuedAt.getTime() + 7200000),
            });
            paidPaisa = part;
          }
        }

        await db
          .update(invoices)
          .set({
            status: deriveStatus({ totalPaisa: totals.totalPaisa, paidPaisa }),
          })
          .where(eq(invoices.id, inv.id));
      }

      console.log(`Issued ${issued} invoices (${voided} voided)`);
    }

    /* 10. expenses across the last six months */
    if (!skipDemo) {
      const rows: {
        category: ExpenseCategory;
        description: string;
        amountPaisa: number;
        spentOn: string;
        vendor: string | null;
      }[] = [];

      const today = new Date();

      /*
       * Two months, not a year. The demo set has 22 invoices; a year of real
       * rent and salaries against that would show a loss of nine hundred
       * thousand rupees and the profit screen would look broken rather than
       * illustrative. --volume generates the invoice volume that makes a
       * full year's expenses read correctly.
       */
      for (let monthsBack = 0; monthsBack < 2; monthsBack++) {
        const month = new Date(
          Date.UTC(today.getUTCFullYear(), today.getUTCMonth() - monthsBack, 1),
        );
        const y = month.getUTCFullYear();
        const m = month.getUTCMonth() + 1;
        const daysInMonth = new Date(Date.UTC(y, m, 0)).getUTCDate();
        const day = (n: number) =>
          `${y}-${String(m).padStart(2, "0")}-${String(Math.min(n, daysInMonth)).padStart(2, "0")}`;

        // The fixed costs, on roughly the same day each month.
        for (const [category, description, rupees] of RECURRING) {
          rows.push({
            category,
            description,
            amountPaisa: toPaisa(rupees),
            spentOn: day(category === "rent" ? 3 : category === "salary" ? 1 : 8),
            vendor: null,
          });
        }

        // And the ones that come up as they come up.
        for (let n = 0; n < intBetween(4, 9); n++) {
          const [category, description, min, max] = pick(OCCASIONAL);
          rows.push({
            category,
            description,
            amountPaisa: toPaisa(intBetween(min, max)),
            spentOn: day(intBetween(1, daysInMonth)),
            vendor: category === "market_run" ? pick(VENDORS) : null,
          });
        }
      }

      await db.insert(expenses).values(rows);
      console.log(`Recorded ${rows.length} expenses across two months`);
    }

    console.log("\nDemo anchors for testing:");
    console.log("  customer  Ali Raza · 0322-418 8020");
    console.log("  vehicle   MNA-1234 · Toyota Corolla 2019");
  } finally {
    await client.end();
  }
}

main().catch((err: unknown) => {
  console.error(err);
  process.exit(1);
});
