import { config } from "dotenv";

config({ path: ".env.local" });

import { hash } from "bcryptjs";
import { eq, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";

import {
  customers,
  users,
  vehicleOwnerHistory,
  vehicles,
  type FuelType,
} from "@/lib/db/schema";
import { loadSeedEnv } from "@/lib/env.seed";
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
      await db.delete(vehicleOwnerHistory);
      await db.delete(vehicles);
      await db.delete(customers);
      console.log("Cleared existing customers and vehicles");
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
