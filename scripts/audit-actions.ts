import fs from "node:fs";
import path from "node:path";

/**
 * Every Server Action must authenticate, and every one that takes user
 * input must validate it with Zod.
 *
 * One unvalidated action is the hole. Every export of a "use server"
 * module is a public HTTP endpoint — not a function the UI happens to
 * call, an endpoint anyone can POST to with any body they like. The forms
 * do not protect it and neither does TypeScript, whose types are gone by
 * the time the request arrives.
 *
 * Run as part of `npm run audit:actions`, and by verify-phase6.
 */

const ACTIONS_DIR = path.join(process.cwd(), "lib", "actions");

type Finding = { file: string; fn: string; problem: string };

/**
 * Actions that legitimately take no input beyond an id, or none at all.
 * Each needs a reason, not just an entry — the list is where an
 * unvalidated action would hide.
 */
const NO_INPUT_ALLOWED: Record<string, string> = {
  "auth.ts:signOutAction":
    "takes nothing, and must work even from a session that has already expired",
  "reports.ts:fetchDashboard": "takes nothing",
  "expenses.ts:defaultSpentOn": "takes nothing",
  "reminders.ts:listReminders": "takes nothing",
  "reminders.ts:countRemindersDue": "takes nothing",
  "staff.ts:listStaff": "takes nothing",
  "stock.ts:listStockAlerts": "takes nothing",
  "stock.ts:listStock": "takes nothing; the stock screen filters in the browser",
  "jobs.ts:listActiveJobs": "takes nothing; the board shows every active card",
  "vehicles.ts:listMakes": "takes nothing; every make on record, for the datalist",
  "reports.ts:fetchReceivablesAgeing":
    "takes nothing; ageing is always measured against today",
};

/**
 * Actions whose only argument is an id used solely in a WHERE clause.
 * Drizzle parameterises it, a non-uuid matches nothing, and there is no
 * information to leak in "not found". Listing them here is the point:
 * anything NOT here has to validate.
 */
const ID_ONLY_ALLOWED = new Set([
  "customers.ts:getCustomer",
  "customers.ts:softDeleteCustomer",
  "expenses.ts:getExpense",
  "expenses.ts:softDeleteExpense",
  "invoices.ts:getInvoice",
  "invoices.ts:getInvoiceByToken",
  "invoices.ts:invoiceForJob",
  "invoices.ts:getCustomerBalance",
  "jobs.ts:getJobCard",
  "jobs.ts:getVehicleHistory",
  "photos.ts:listJobPhotos",
  "photos.ts:deleteJobPhoto",
  "reminders.ts:completeReminder",
  "reminders.ts:dismissReminder",
  "reminders.ts:snoozeReminder",
  "reminders.ts:suggestRemindersForJob",
  "reminders.ts:listRemindersForVehicle",
  "settings.ts:deleteReminderRule",
  "stock.ts:getStockItem",
  "stock.ts:getJobMargin",
  "stock.ts:getInvoiceMargin",
  "stock.ts:softDeleteStockItem",
  "vehicles.ts:getVehicle",
  "vehicles.ts:softDeleteVehicle",
  "vehicles.ts:vehiclesForCustomer",
]);

/**
 * Money, costs and accounts. Being signed in is not enough for these: an
 * employee has a valid session, so a plain getCurrentUser() here would be a
 * leak the UI can never show you.
 */
const ADMIN_ONLY_MODULES = new Set(["expenses.ts", "reports.ts", "staff.ts"]);
const ADMIN_ONLY_ACTIONS = new Set([
  "invoices.ts:listInvoices",
  "invoices.ts:getReceivables",
  "invoices.ts:voidInvoice",
  "stock.ts:createStockItem",
  "stock.ts:updateStockItem",
  "stock.ts:softDeleteStockItem",
  "stock.ts:restockItem",
  "stock.ts:adjustStock",
  "stock.ts:promoteMarketPartToStock",
  "stock.ts:listStock",
  "stock.ts:getLowStock",
  "stock.ts:getStockItem",
  "stock.ts:getJobMargin",
  "stock.ts:getInvoiceMargin",
]);

function bodyOf(source: string, start: number): string {
  // Everything up to the next top-level `export async function`, which is
  // close enough to a function body for this and needs no parser.
  const next = source.indexOf("\nexport async function", start + 1);
  return source.slice(start, next === -1 ? source.length : next);
}

function main() {
  const files = fs
    .readdirSync(ACTIONS_DIR)
    .filter((f) => f.endsWith(".ts") && !f.endsWith(".test.ts"))
    .sort();

  const findings: Finding[] = [];
  let checked = 0;

  for (const file of files) {
    const source = fs.readFileSync(path.join(ACTIONS_DIR, file), "utf8");

    if (!/^["']use server["'];/m.test(source)) {
      findings.push({
        file,
        fn: "(module)",
        problem: 'lives in lib/actions but is not a "use server" module',
      });
      continue;
    }

    const pattern = /export async function (\w+)\s*\(([^)]*)\)/g;
    let match: RegExpExecArray | null;

    while ((match = pattern.exec(source)) !== null) {
      const fn = match[1]!;
      const args = match[2] ?? "";
      const key = `${file}:${fn}`;
      const body = bodyOf(source, match.index);
      checked += 1;

      // 1. Authentication.
      const authenticates =
        /getCurrentUser\(\)|requireUser\(/.test(body) ||
        // The two that must not: sign-in is how you get a session, and the
        // public invoice link is deliberately unauthenticated.
        fn === "loginAction" ||
        fn === "getInvoiceByToken" ||
        // Signing out must work from a session that has already expired,
        // or a stale tab can never clear itself.
        fn === "signOutAction";

      if (!authenticates) {
        findings.push({ file, fn, problem: "does not call getCurrentUser or requireUser" });
      }

      // 1b. Role, for anything that is not for employees.
      if (
        (ADMIN_ONLY_MODULES.has(file) || ADMIN_ONLY_ACTIONS.has(key)) &&
        !/requireUser\((ADMIN_ROLES|DESTRUCTIVE_ROLES)\)/.test(body)
      ) {
        findings.push({ file, fn, problem: "must be restricted to the admin" });
      }

      // 2. Validation, for anything that takes input.
      const takesInput = args.trim() !== "";
      const validates = /safeParse\(|\.parse\(/.test(body);

      if (!takesInput) {
        if (!NO_INPUT_ALLOWED[key]) {
          findings.push({
            file,
            fn,
            problem: "takes no arguments but is not listed as such in the audit",
          });
        }
        continue;
      }

      if (!validates && !ID_ONLY_ALLOWED.has(key)) {
        findings.push({
          file,
          fn,
          problem: "takes input but never calls a Zod schema",
        });
      }
    }
  }

  console.log(`Audited ${checked} Server Actions across ${files.length} modules.\n`);

  if (findings.length === 0) {
    console.log("All actions authenticate, and all that take input validate.");
    return;
  }

  for (const f of findings) {
    console.log(`  FAIL  ${f.file} → ${f.fn}: ${f.problem}`);
  }
  console.log(`\n${findings.length} problem(s).`);
  process.exit(1);
}

main();
