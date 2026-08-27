/**
 * People type 0322 4188020, +92 322 4188020, 03224188020. Same customer.
 * Store the raw input for display and the normalised form for lookup and
 * uniqueness. Normalise on write, never on read.
 */

/** "0322-418 8020" -> "923224188020" */
export const normalisePhone = (raw: string): string => {
  const d = raw.replace(/\D/g, "");
  if (d.startsWith("92")) return d;
  if (d.startsWith("0")) return "92" + d.slice(1);
  return d;
};

/** "923224188020" -> "0322-4188020" — how a Pakistani reads their own number. */
export const formatPhone = (raw: string): string => {
  const n = normalisePhone(raw);
  const national = n.startsWith("92") ? n.slice(2) : n;
  if (national.length !== 10) return raw;
  return `0${national.slice(0, 3)}-${national.slice(3)}`;
};

/** "0322-418 8020" -> "923224188020", the form wa.me expects. */
export const toWhatsAppNumber = (raw: string): string => normalisePhone(raw);

/** "mna 1234" -> "MNA1234" */
export const normaliseReg = (raw: string): string =>
  raw.toUpperCase().replace(/[^A-Z0-9]/g, "");

/** "MNA1234" -> "MNA-1234" */
export const formatReg = (raw: string): string => {
  const n = normaliseReg(raw);
  const m = /^([A-Z]+)(\d+)$/.exec(n);
  if (!m || !m[1] || !m[2]) return n;
  return `${m[1]}-${m[2]}`;
};

/** A valid Pakistani mobile is 92 followed by 3XXXXXXXXX. */
export const isValidPKMobile = (raw: string): boolean =>
  /^923\d{9}$/.test(normalisePhone(raw));
