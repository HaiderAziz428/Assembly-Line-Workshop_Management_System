import { normalisePhone, normaliseReg } from "@/lib/phone";

/**
 * The counter is holding a set of keys and a customer is waiting. They type
 * whatever is in front of them — a number off a phone screen, a plate off a
 * windscreen, half a name. Never make them choose a search type first.
 *
 * Classification decides which branches to run; every applicable branch runs
 * and the results are merged, so an ambiguous query cannot dead-end.
 */
export type QueryKind = "phone" | "registration" | "text";

export const MIN_QUERY_LENGTH = 2;

export type ClassifiedQuery = {
  raw: string;
  kinds: QueryKind[];
  /** Normalised phone, present when "phone" is among the kinds. */
  phone: string;
  /** Normalised registration, present when "registration" is among the kinds. */
  registration: string;
  /** The trimmed text, for name similarity and chassis matching. */
  text: string;
};

export function classifyQuery(raw: string): ClassifiedQuery {
  const trimmed = raw.trim();
  const digits = trimmed.replace(/\D/g, "");
  const reg = normaliseReg(trimmed);

  const kinds: QueryKind[] = [];

  // 1. Looks like a phone number: 7+ digits once punctuation is stripped.
  if (digits.length >= 7) kinds.push("phone");

  // 2. Looks like a registration: letters and digits mixed, under 12 chars.
  if (
    reg.length > 0 &&
    reg.length < 12 &&
    /[A-Z]/.test(reg) &&
    /\d/.test(reg)
  ) {
    kinds.push("registration");
  }

  // 3. Otherwise — and always as a fallback, because a name is the one thing
  //    the other two branches can never match.
  kinds.push("text");

  return {
    raw: trimmed,
    kinds,
    phone: digits.length >= 7 ? normalisePhone(trimmed) : "",
    registration: reg,
    text: trimmed,
  };
}

/**
 * Ranking. Exact identifiers beat prefixes, prefixes beat fuzzy names —
 * an exact plate must never sit below a loose name match.
 */
export const RANK = {
  exactPhone: 100,
  exactRegistration: 90,
  prefixRegistration: 70,
  chassisPrefix: 50,
  /** Multiplied by the trigram similarity, so it tops out below a prefix hit. */
  nameSimilarity: 60,
} as const;

/** Below this, a trigram match is noise rather than a suggestion. */
export const NAME_SIMILARITY_THRESHOLD = 0.2;
