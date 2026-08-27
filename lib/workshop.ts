/**
 * The workshop's own details, as they appear on printed documents.
 *
 * Taken from the physical invoice pad rather than invented — a customer
 * holding both should not see two different addresses or account numbers.
 */
export const WORKSHOP_NAME = "Assembly Line";

/** Under the logo on the invoice pad. */
export const WORKSHOP_TRADE = "Auto Repair";

/** Used across the app's own screens. */
export const WORKSHOP_TAGLINE = "Car Workshop — Multan";

/** As printed on the standee. */
export const WORKSHOP_LOCATION =
  "Multan Public School Road, 5 Marla Scheme, Multan";

/** As printed at the foot of the invoice pad. */
export const WORKSHOP_INVOICE_ADDRESS =
  "NEAR MPS GIRLS SCHOOL, MPS ROAD, MULTAN";

export const WORKSHOP_PHONE = "0322 4188020";

/** Spaced the way the pad prints it in the footer. */
export const WORKSHOP_PHONE_PRINTED = "0322 418 8020";

/**
 * How customers pay. Printed on every invoice, exactly as on the pad — a
 * wrong digit here is money that never arrives.
 */
export const BANK_ACCOUNTS = [
  {
    bank: "Jazzcash / Sadapay",
    number: "0322 418 8020",
    name: "Ashar Aziz",
  },
  {
    bank: "UBL",
    number: "0556275702254",
    name: "Ashar Aziz",
  },
] as const;

export const THANK_YOU = "Thank you for choosing our services!";
