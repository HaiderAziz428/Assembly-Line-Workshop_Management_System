import { normalisePhone, normaliseReg } from "@/lib/phone";

/**
 * The counter is holding a set of keys and a customer is waiting. They type
 * whatever is in front of them — a number off a phone screen, the last four
 * digits of a plate, half a name, "corolla". Never make them choose a search
 * type first.
 *
 * Classification decides what each part of the query can match; everything
 * applicable runs and is merged, so an ambiguous query cannot dead-end.
 */
export type QueryKind = "phone" | "registration" | "text";

export const MIN_QUERY_LENGTH = 2;

/** Enough for a full name plus a car; the rest is noise and SQL parameters. */
const MAX_TOKENS = 6;

/** Fewer digits than this match half the customers in the database. */
const MIN_PHONE_FRAGMENT = 4;

export type ClassifiedQuery = {
  raw: string;
  kinds: QueryKind[];
  /** A complete normalised phone, present when "phone" is among the kinds. */
  phone: string;
  /** Upper-case letters and digits only. Matched anywhere in a plate. */
  registration: string;
  /** Digits to look for anywhere in a phone number, or "" for none. */
  phoneFragment: string;
  /** The trimmed text, with runs of whitespace collapsed. */
  text: string;
  /** Each word must be found, in any order: "raza corolla". */
  tokens: string[];
  /** Typo matching only makes sense for words, and needs three characters. */
  fuzzy: boolean;
};

function completePhone(digits: string): string {
  const international = digits.replace(/^00/, "");
  // A mobile typed without its leading zero.
  if (/^3\d{9}$/.test(international)) return `92${international}`;
  return normalisePhone(international);
}

export function classifyQuery(raw: string): ClassifiedQuery {
  // A NUL byte is rejected by Postgres outright, which would surface as a
  // search failure rather than as "nothing found".
  const trimmed = raw.replace(/[\u0000-\u001f\u007f]/g, " ").trim();
  const text = trimmed.replace(/\s+/g, " ");
  const digits = trimmed.replace(/\D/g, "");
  const reg = normaliseReg(trimmed);
  const looksNumeric = /^[+\d\s().-]+$/.test(trimmed);

  const kinds: QueryKind[] = [];

  // 1. A complete phone number: 7+ digits once punctuation is stripped.
  if (digits.length >= 7) kinds.push("phone");

  // 2. Looks like a whole registration: letters and digits mixed.
  if (
    reg.length > 0 &&
    reg.length < 12 &&
    /[A-Z]/.test(reg) &&
    /\d/.test(reg)
  ) {
    kinds.push("registration");
  }

  // 3. Always, because a name is the one thing the others can never match.
  kinds.push("text");

  // Stored numbers begin 92, so the zero someone types first is not in them.
  const fragment =
    looksNumeric || digits.length >= 7 ? digits.replace(/^0+/, "") : "";

  return {
    raw: trimmed,
    kinds,
    phone: digits.length >= 7 ? completePhone(digits) : "",
    registration: reg,
    phoneFragment: fragment.length >= MIN_PHONE_FRAGMENT ? fragment : "",
    text,
    tokens: text.split(" ").filter(Boolean).slice(0, MAX_TOKENS),
    fuzzy: text.length >= 3 && /\p{L}/u.test(text) && !/\d/.test(text),
  };
}

/** So a typed % or _ is looked for literally instead of matching everything. */
export const escapeLike = (value: string): string =>
  value.replace(/[\\%_]/g, "\\$&");

/**
 * Ranking. Exact identifiers beat prefixes, prefixes beat partial matches,
 * and partial matches beat typo guesses.
 */
export const RANK = {
  exactPhone: 100,
  exactDocument: 95,
  exactRegistration: 90,
  exactName: 85,
  prefixPhone: 80,
  prefixName: 75,
  wordPrefixName: 72,
  prefixRegistration: 70,
  suffixRegistration: 68,
  ownerPhone: 66,
  containsRegistration: 64,
  containsDocument: 63,
  containsName: 62,
  containsPhone: 60,
  chassisPrefix: 58,
  vehiclePrefix: 56,
  ownerName: 54,
  allWords: 50,
  /** Typo matches are scored below this, by how close they are. */
  fuzzyCeiling: 49,
} as const;

/** A typo has to be at least this close to be a suggestion and not noise. */
export const NAME_SIMILARITY_THRESHOLD = 0.3;
export const WORD_SIMILARITY_THRESHOLD = 0.5;

/* ── results ─────────────────────────────────────────────────────────── */

export type VehicleHit = {
  id: string;
  registration: string;
  make: string;
  model: string;
  year: number | null;
  ownerId: string;
  ownerName: string;
  ownerPhone: string;
};

export type CustomerHit = {
  id: string;
  name: string;
  phone: string;
  vehicleCount: number;
};

export type JobHit = {
  id: string;
  jobNo: string;
  status: string;
  registration: string;
  customerName: string;
};

/** No amounts: search is open to every role. */
export type InvoiceHit = {
  id: string;
  invoiceNo: string;
  status: string;
  vehicleReg: string;
  customerName: string;
};

export type SearchResults = {
  query: string;
  vehicles: VehicleHit[];
  customers: CustomerHit[];
  jobs: JobHit[];
  invoices: InvoiceHit[];
  total: number;
};

export const emptyResults = (query: string): SearchResults => ({
  query,
  vehicles: [],
  customers: [],
  jobs: [],
  invoices: [],
  total: 0,
});

/** Every result's link, in the order the list displays them. */
export function resultHrefs(r: SearchResults): string[] {
  return [
    ...r.vehicles.map((v) => `/vehicles/${v.id}`),
    ...r.customers.map((c) => `/customers/${c.id}`),
    ...r.jobs.map((j) => `/jobs/${j.id}`),
    ...r.invoices.map((i) => `/invoices/${i.id}`),
  ];
}

/** Called from the browser. app/api/search explains why it is not an action. */
export async function fetchSearch(
  query: string,
  signal?: AbortSignal,
): Promise<SearchResults> {
  const response = await fetch(`/api/search?q=${encodeURIComponent(query)}`, {
    signal,
  });
  if (!response.ok) throw new Error(`Search failed: ${response.status}`);
  return (await response.json()) as SearchResults;
}
