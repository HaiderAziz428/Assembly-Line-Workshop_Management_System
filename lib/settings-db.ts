import { asc, eq } from "drizzle-orm";
import { unstable_cache } from "next/cache";

import { db } from "@/lib/db";
import { app_settings, reminder_rules, type ReminderRule } from "@/lib/db/schema";
import { resolveSettings, type ResolvedSettings } from "@/lib/settings";

/**
 * Reading settings and reminder rules.
 *
 * Deliberately NOT a "use server" module. Every export of one becomes a
 * network-callable endpoint, and `getSettings` is called from the public
 * invoice PDF route where there is no session to check. Keeping the reads
 * here means the only things exposed as actions are the writes in
 * lib/actions/settings.ts, which do check.
 */

export const SETTINGS_TAG = "settings";

/**
 * Cached for an hour rather than a minute: this is read on every invoice
 * render and changes about twice a year. `updateTag(SETTINGS_TAG)` on save
 * means the person who just edited it still sees their change immediately.
 */
const readSettings = unstable_cache(
  async (): Promise<ResolvedSettings> => {
    const [row] = await db
      .select()
      .from(app_settings)
      .where(eq(app_settings.id, 1))
      .limit(1);

    return resolveSettings(row);
  },
  ["app-settings"],
  { revalidate: 3600, tags: [SETTINGS_TAG] },
);

export function getSettings(): Promise<ResolvedSettings> {
  return readSettings();
}

const readRules = unstable_cache(
  async (): Promise<ReminderRule[]> =>
    db
      .select()
      .from(reminder_rules)
      .orderBy(asc(reminder_rules.sortOrder), asc(reminder_rules.matchText)),
  ["reminder-rules"],
  { revalidate: 3600, tags: [SETTINGS_TAG] },
);

export function getReminderRules(): Promise<ReminderRule[]> {
  return readRules();
}

/** Only the rules that should actually raise reminders on delivery. */
export async function getActiveReminderRules(): Promise<ReminderRule[]> {
  const rules = await getReminderRules();
  return rules.filter((r) => r.active === "yes");
}
