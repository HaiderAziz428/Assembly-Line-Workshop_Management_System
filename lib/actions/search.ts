"use server";

import { and, eq, inArray, isNull, or, sql } from "drizzle-orm";

import { getCurrentUser } from "@/lib/auth-guard";
import { queryTextSchema } from "@/lib/validation/queries";
import { db } from "@/lib/db";
import { customers, vehicles } from "@/lib/db/schema";
import {
  classifyQuery,
  MIN_QUERY_LENGTH,
  NAME_SIMILARITY_THRESHOLD,
  RANK,
} from "@/lib/search";

export type VehicleHit = {
  kind: "vehicle";
  id: string;
  registration: string;
  make: string;
  model: string;
  year: number | null;
  ownerId: string;
  ownerName: string;
  ownerPhone: string;
  rank: number;
};

export type CustomerHit = {
  kind: "customer";
  id: string;
  name: string;
  phone: string;
  vehicleCount: number;
  rank: number;
};

export type SearchResults = {
  query: string;
  vehicles: VehicleHit[];
  customers: CustomerHit[];
  total: number;
};

const EMPTY = (query: string): SearchResults => ({
  query,
  vehicles: [],
  customers: [],
  total: 0,
});

const LIMIT = 20;

/**
 * Universal search. Every applicable branch runs and the results are merged,
 * ranked so that an exact identifier always outranks a fuzzy name.
 *
 * Searching a phone number returns the customer *and* their cars — the point
 * of the search is to reach the vehicle, and the number is just the way in.
 */
export async function search(query: string): Promise<SearchResults> {
  await getCurrentUser();

  const q = classifyQuery(queryTextSchema.parse(query));
  if (q.raw.length < MIN_QUERY_LENGTH) return EMPTY(q.raw);

  const wantsPhone = q.kinds.includes("phone");
  const wantsReg = q.kinds.includes("registration");

  const [phoneCustomers, regVehicles, nameCustomers, chassisVehicles] =
    await Promise.all([
      wantsPhone ? matchByPhone(q.phone) : [],
      wantsReg ? matchByRegistration(q.registration) : [],
      matchByName(q.text),
      matchByChassis(q.text),
    ]);

  /* ── customers ─────────────────────────────────────────────────────── */

  const customerHits = new Map<string, CustomerHit>();
  for (const row of [...phoneCustomers, ...nameCustomers]) {
    const existing = customerHits.get(row.id);
    if (!existing || row.rank > existing.rank) customerHits.set(row.id, row);
  }

  /* ── vehicles ──────────────────────────────────────────────────────── */

  const vehicleHits = new Map<string, VehicleHit>();
  for (const row of [...regVehicles, ...chassisVehicles]) {
    const existing = vehicleHits.get(row.id);
    if (!existing || row.rank > existing.rank) vehicleHits.set(row.id, row);
  }

  // A matched customer's cars are what the counter is actually reaching for.
  const ownerIds = [...customerHits.keys()];
  if (ownerIds.length > 0) {
    const owned = await vehiclesForOwners(ownerIds);
    for (const row of owned) {
      const existing = vehicleHits.get(row.id);
      // Inherit the owner's rank so an exact phone hit surfaces their car first.
      const inherited = customerHits.get(row.ownerId)?.rank ?? 0;
      const ranked = { ...row, rank: Math.max(row.rank, inherited) };
      if (!existing || ranked.rank > existing.rank) {
        vehicleHits.set(row.id, ranked);
      }
    }
  }

  const byRank = <T extends { rank: number }>(a: T, b: T) => b.rank - a.rank;

  const vehicleList = [...vehicleHits.values()].sort(byRank).slice(0, LIMIT);
  const customerList = [...customerHits.values()].sort(byRank).slice(0, LIMIT);

  return {
    query: q.raw,
    vehicles: vehicleList,
    customers: customerList,
    total: vehicleList.length + customerList.length,
  };
}

/* ── branches ────────────────────────────────────────────────────────── */

/**
 * Correlated count of a customer's live vehicles.
 *
 * The outer column MUST be written as `${customers}.id`, not
 * `${customers.id}`. Drizzle renders the latter as a bare `"id"`, which the
 * subquery resolves against `vehicles` — comparing a vehicle to its own id
 * and silently returning 0 for everyone.
 */
const vehicleCountExpr = sql<number>`(
  select count(*)::int from ${vehicles} v
  where v.customer_id = ${customers}.id and v.deleted_at is null
)`;

async function matchByPhone(phone: string): Promise<CustomerHit[]> {
  if (!phone) return [];

  const rows = await db
    .select({
      id: customers.id,
      name: customers.name,
      phone: customers.phone,
      vehicleCount: vehicleCountExpr,
    })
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
    .limit(LIMIT);

  return rows.map((r) => ({ kind: "customer", ...r, rank: RANK.exactPhone }));
}

async function matchByName(text: string): Promise<CustomerHit[]> {
  if (!text) return [];

  const rows = await db
    .select({
      id: customers.id,
      name: customers.name,
      phone: customers.phone,
      vehicleCount: vehicleCountExpr,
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
    .limit(LIMIT);

  return rows.map(({ similarity, ...r }) => ({
    kind: "customer" as const,
    ...r,
    // A leading-substring match is a deliberate prefix, not a fuzzy guess.
    rank: Math.round(RANK.nameSimilarity * Math.max(similarity, 0.35)),
  }));
}

const vehicleSelect = {
  id: vehicles.id,
  registration: vehicles.registration,
  make: vehicles.make,
  model: vehicles.model,
  year: vehicles.year,
  ownerId: customers.id,
  ownerName: customers.name,
  ownerPhone: customers.phone,
};

async function matchByRegistration(reg: string): Promise<VehicleHit[]> {
  if (!reg) return [];

  const rows = await db
    .select({
      ...vehicleSelect,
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
    .limit(LIMIT);

  return rows.map(({ exact, ...r }) => ({
    kind: "vehicle" as const,
    ...r,
    rank: exact ? RANK.exactRegistration : RANK.prefixRegistration,
  }));
}

async function matchByChassis(text: string): Promise<VehicleHit[]> {
  if (!text) return [];

  const rows = await db
    .select(vehicleSelect)
    .from(vehicles)
    .innerJoin(customers, eq(vehicles.customerId, customers.id))
    .where(
      and(
        isNull(vehicles.deletedAt),
        sql`${vehicles.chassisNo} ilike ${text + "%"}`,
      ),
    )
    .limit(LIMIT);

  return rows.map((r) => ({
    kind: "vehicle" as const,
    ...r,
    rank: RANK.chassisPrefix,
  }));
}

async function vehiclesForOwners(ownerIds: string[]): Promise<VehicleHit[]> {
  const rows = await db
    .select(vehicleSelect)
    .from(vehicles)
    .innerJoin(customers, eq(vehicles.customerId, customers.id))
    .where(
      and(isNull(vehicles.deletedAt), inArray(vehicles.customerId, ownerIds)),
    )
    .limit(LIMIT);

  return rows.map((r) => ({ kind: "vehicle" as const, ...r, rank: 0 }));
}
