import { and, desc, eq, isNull, or, sql, type SQL } from "drizzle-orm";

import { db } from "@/lib/db";
import { customers, invoices, job_cards, vehicles } from "@/lib/db/schema";
import {
  classifyQuery,
  emptyResults,
  escapeLike,
  MIN_QUERY_LENGTH,
  NAME_SIMILARITY_THRESHOLD,
  RANK,
  WORD_SIMILARITY_THRESHOLD,
  type ClassifiedQuery,
  type CustomerHit,
  type InvoiceHit,
  type JobHit,
  type SearchResults,
  type VehicleHit,
} from "@/lib/search";

/**
 * Universal search. Callers must have authenticated — this module is only
 * imported by the search route, the search page and nothing a browser can
 * reach directly.
 *
 * Ranking happens in SQL rather than after the fact, so LIMIT keeps the best
 * matches. Sorting in JavaScript after a LIMIT is how an exact match goes
 * missing behind twenty arbitrary ones.
 */
export async function runSearch(
  rawQuery: string,
  limit: number,
): Promise<SearchResults> {
  const q = classifyQuery(rawQuery.slice(0, 200));
  if (q.text.length < MIN_QUERY_LENGTH) return emptyResults(q.raw);

  const vehicleHits = await matchVehicles(q, limit);
  const customerHits = await matchCustomers(q, limit);
  const jobHits = await matchJobs(q, limit);
  const invoiceHits = await matchInvoices(q, limit);

  return {
    query: q.raw,
    vehicles: vehicleHits,
    customers: customerHits,
    jobs: jobHits,
    invoices: invoiceHits,
    total:
      vehicleHits.length +
      customerHits.length +
      jobHits.length +
      invoiceHits.length,
  };
}

/* ── fragments ───────────────────────────────────────────────────────── */

const NEVER = sql`false`;
const rank = (n: number) => sql.raw(String(n));
const contains = (v: string) => `%${escapeLike(v)}%`;
const startsWith = (v: string) => `${escapeLike(v)}%`;
const endsWith = (v: string) => `%${escapeLike(v)}`;

/** The prefix a stored number would have if this is how it starts. */
const phonePrefix = (fragment: string) =>
  fragment.startsWith("92") ? fragment : `92${fragment}`;

function allTokensIn(haystack: SQL, tokens: string[]): SQL {
  return sql.join(
    tokens.map((t) => sql`${haystack} ilike ${contains(t)}`),
    sql` and `,
  );
}

/* ── customers ───────────────────────────────────────────────────────── */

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

async function matchCustomers(
  q: ClassifiedQuery,
  limit: number,
): Promise<CustomerHit[]> {
  const name = sql`${customers}.name`;
  const main = sql`${customers}.phone_normalised`;
  const alt = sql`${customers}.alt_phone_normalised`;

  const allWords = allTokensIn(name, q.tokens);

  const phoneExact = q.phone
    ? sql`(${main} = ${q.phone} or ${alt} = ${q.phone})`
    : NEVER;
  const phonePrefixed = q.phoneFragment
    ? sql`(${main} like ${phonePrefix(q.phoneFragment) + "%"}
        or ${alt} like ${phonePrefix(q.phoneFragment) + "%"})`
    : NEVER;
  const phoneContains = q.phoneFragment
    ? sql`(${main} like ${contains(q.phoneFragment)}
        or ${alt} like ${contains(q.phoneFragment)})`
    : NEVER;

  const closeness = sql`greatest(
    similarity(${name}, ${q.text}),
    word_similarity(${q.text}, ${name})
  )`;
  const fuzzy = q.fuzzy
    ? sql`(similarity(${name}, ${q.text}) > ${NAME_SIMILARITY_THRESHOLD}
        or word_similarity(${q.text}, ${name}) > ${WORD_SIMILARITY_THRESHOLD})`
    : NEVER;

  const score = sql<number>`case
    when ${phoneExact} then ${rank(RANK.exactPhone)}
    when lower(${name}) = lower(${q.text}) then ${rank(RANK.exactName)}
    when ${phonePrefixed} then ${rank(RANK.prefixPhone)}
    when ${name} ilike ${startsWith(q.text)} then ${rank(RANK.prefixName)}
    when ${name} ilike ${"% " + startsWith(q.text)} then ${rank(RANK.wordPrefixName)}
    when ${allWords} then ${rank(RANK.containsName)}
    when ${phoneContains} then ${rank(RANK.containsPhone)}
    else round(${rank(RANK.fuzzyCeiling)} * ${closeness})::int
  end`;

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
        or(allWords, phoneContains, phoneExact, fuzzy),
      ),
    )
    .orderBy(desc(score), customers.name)
    .limit(limit);

  return rows;
}

/* ── vehicles ────────────────────────────────────────────────────────── */

async function matchVehicles(
  q: ClassifiedQuery,
  limit: number,
): Promise<VehicleHit[]> {
  const plate = sql`${vehicles}.registration_normalised`;
  const ownerMain = sql`${customers}.phone_normalised`;
  const ownerAlt = sql`${customers}.alt_phone_normalised`;
  const R = q.registration;

  // Everything a car can be remembered by. Each word has to appear somewhere
  // in it, so "white corolla" and "raza corolla" both land.
  const haystack = sql`concat_ws(' ',
    ${vehicles}.make, ${vehicles}.model, ${vehicles}.year::text,
    ${vehicles}.colour, ${vehicles}.registration, ${plate},
    ${vehicles}.chassis_no, ${vehicles}.engine_no, ${customers}.name
  )`;
  const carName = sql`concat_ws(' ', ${vehicles}.make, ${vehicles}.model)`;
  const fuzzyTarget = sql`concat_ws(' ',
    ${vehicles}.make, ${vehicles}.model, ${customers}.name
  )`;

  const allWords = allTokensIn(haystack, q.tokens);

  const plateContains =
    R.length >= MIN_QUERY_LENGTH ? sql`${plate} like ${contains(R)}` : NEVER;

  const ownerExact = q.phone
    ? sql`(${ownerMain} = ${q.phone} or ${ownerAlt} = ${q.phone})`
    : NEVER;
  const ownerContains = q.phoneFragment
    ? sql`(${ownerMain} like ${contains(q.phoneFragment)}
        or ${ownerAlt} like ${contains(q.phoneFragment)})`
    : NEVER;

  const fuzzy = q.fuzzy
    ? sql`word_similarity(${q.text}, ${fuzzyTarget}) > ${WORD_SIMILARITY_THRESHOLD}`
    : NEVER;

  const score = sql<number>`case
    when ${ownerExact} then ${rank(RANK.exactPhone)}
    when ${R.length > 0 ? sql`${plate} = ${R}` : NEVER} then ${rank(RANK.exactRegistration)}
    when ${R.length >= MIN_QUERY_LENGTH ? sql`${plate} like ${startsWith(R)}` : NEVER} then ${rank(RANK.prefixRegistration)}
    when ${R.length >= MIN_QUERY_LENGTH ? sql`${plate} like ${endsWith(R)}` : NEVER} then ${rank(RANK.suffixRegistration)}
    when ${ownerContains} then ${rank(RANK.ownerPhone)}
    when ${plateContains} then ${rank(RANK.containsRegistration)}
    when ${vehicles}.chassis_no ilike ${startsWith(q.text)}
      or ${vehicles}.engine_no ilike ${startsWith(q.text)} then ${rank(RANK.chassisPrefix)}
    when ${carName} ilike ${startsWith(q.text)} then ${rank(RANK.vehiclePrefix)}
    when ${customers}.name ilike ${startsWith(q.text)}
      or ${customers}.name ilike ${"% " + startsWith(q.text)} then ${rank(RANK.ownerName)}
    when ${allWords} then ${rank(RANK.allWords)}
    else round(${rank(RANK.fuzzyCeiling)} * word_similarity(${q.text}, ${fuzzyTarget}))::int
  end`;

  return db
    .select({
      id: vehicles.id,
      registration: vehicles.registration,
      make: vehicles.make,
      model: vehicles.model,
      year: vehicles.year,
      ownerId: customers.id,
      ownerName: customers.name,
      ownerPhone: customers.phone,
    })
    .from(vehicles)
    .innerJoin(customers, eq(vehicles.customerId, customers.id))
    .where(
      and(
        isNull(vehicles.deletedAt),
        or(plateContains, ownerExact, ownerContains, allWords, fuzzy),
      ),
    )
    .orderBy(desc(score), desc(vehicles.updatedAt))
    .limit(limit);
}

/* ── documents ───────────────────────────────────────────────────────── */

/**
 * Compared with the dashes gone, so JC-2026-0012, "jc 2026 0012" and plain
 * 0012 all find the same card. Needs a digit: every number contains "JC".
 */
const documentMatch = (column: SQL, R: string) => ({
  normalised: sql`replace(upper(${column}), '-', '')`,
  searchable: /\d/.test(R) && R.length >= 3,
  pattern: contains(R),
});

async function matchJobs(q: ClassifiedQuery, limit: number): Promise<JobHit[]> {
  const doc = documentMatch(sql`${job_cards}.job_no`, q.registration);
  if (!doc.searchable) return [];

  return db
    .select({
      id: job_cards.id,
      jobNo: job_cards.jobNo,
      status: job_cards.status,
      registration: vehicles.registration,
      customerName: customers.name,
    })
    .from(job_cards)
    .innerJoin(vehicles, eq(job_cards.vehicleId, vehicles.id))
    .innerJoin(customers, eq(job_cards.customerId, customers.id))
    .where(
      and(
        isNull(job_cards.deletedAt),
        sql`${doc.normalised} like ${doc.pattern}`,
      ),
    )
    .orderBy(
      desc(sql`case when ${doc.normalised} = ${q.registration} then 1 else 0 end`),
      desc(job_cards.receivedAt),
    )
    .limit(limit);
}

async function matchInvoices(
  q: ClassifiedQuery,
  limit: number,
): Promise<InvoiceHit[]> {
  const doc = documentMatch(sql`${invoices}.invoice_no`, q.registration);
  if (!doc.searchable) return [];

  return db
    .select({
      id: invoices.id,
      invoiceNo: invoices.invoiceNo,
      status: invoices.status,
      vehicleReg: invoices.vehicleReg,
      customerName: invoices.customerName,
    })
    .from(invoices)
    .where(sql`${doc.normalised} like ${doc.pattern}`)
    .orderBy(
      desc(sql`case when ${doc.normalised} = ${q.registration} then 1 else 0 end`),
      desc(invoices.issuedAt),
    )
    .limit(limit);
}
