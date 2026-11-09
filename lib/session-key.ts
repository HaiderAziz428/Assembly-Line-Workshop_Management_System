import { createHash } from "node:crypto";

/**
 * A fingerprint of the password hash, carried in the session token.
 *
 * Tokens are stateless, so on their own they stay valid until they expire.
 * Comparing this on every request means a password change or reset ends every
 * session issued under the old password, without a sessions table.
 */
export const sessionKeyFor = (passwordHash: string): string =>
  createHash("sha256").update(passwordHash).digest("hex").slice(0, 32);
