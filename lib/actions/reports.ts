"use server";

import { unstable_cache } from "next/cache";

import { ADMIN_ROLES, requireUser } from "@/lib/auth-guard";
import {
  basisSchema,
  customRangeSchema,
  periodKeySchema,
  periodSchema,
} from "@/lib/validation/queries";
import {
  getDashboardData,
  getOperationsStats,
  getProfitSummary,
  getReceivablesAgeing,
  getRevenueByDay,
  getRevenueSummary,
  type DashboardData,
  type DayRow,
  type OperationsStats,
  type ProfitSummary,
  type RevenueSummary,
} from "@/lib/reports/queries";
import type { AgeingRow, RevenueBasis } from "@/lib/reports/labels";
import {
  addDays,
  endOfWeek,
  resolvePeriod,
  startOfWeek,
  todayPK,
  type Period,
  type PeriodKey,
} from "@/lib/periods";

/**
 * Reports are read-heavy aggregates. A sixty-second window means the owner
 * refreshing twice does not re-run the whole thing, while the numbers still
 * feel live — a payment taken at the counter shows up within the minute.
 *
 * Cached by the arguments in the key, so each period and basis is separate.
 */
const CACHE_SECONDS = 60;

const cached = <A extends unknown[], R>(
  name: string,
  fn: (...args: A) => Promise<R>,
) =>
  unstable_cache(fn, [name], { revalidate: CACHE_SECONDS, tags: ["reports"] });

const revenueByDay = cached("revenue-by-day", getRevenueByDay);
const revenueSummary = cached("revenue-summary", getRevenueSummary);
const profitSummary = cached("profit-summary", getProfitSummary);
const receivablesAgeing = cached("receivables-ageing", getReceivablesAgeing);
const operationsStats = cached("operations-stats", getOperationsStats);
const dashboardData = cached("dashboard", getDashboardData);

export async function fetchRevenueByDay(period: Period): Promise<DayRow[]> {
  await requireUser(ADMIN_ROLES);
  return revenueByDay(periodSchema.parse(period) as Period);
}

export async function fetchRevenueSummary(
  period: Period,
): Promise<RevenueSummary> {
  await requireUser(ADMIN_ROLES);
  return revenueSummary(periodSchema.parse(period) as Period);
}

export async function fetchProfitSummary(
  period: Period,
  basis: RevenueBasis,
): Promise<ProfitSummary> {
  await requireUser(ADMIN_ROLES);
  return profitSummary(
    periodSchema.parse(period) as Period,
    basisSchema.parse(basis),
  );
}

/** Takes nothing: ageing is always measured against today. */
export async function fetchReceivablesAgeing(): Promise<AgeingRow[]> {
  await requireUser(ADMIN_ROLES);
  return receivablesAgeing();
}

export async function fetchOperationsStats(
  period: Period,
): Promise<OperationsStats> {
  await requireUser(ADMIN_ROLES);
  return operationsStats(periodSchema.parse(period) as Period);
}

/** The landing screen. Every figure here links to the list behind it. */
export async function fetchDashboard(): Promise<DashboardData> {
  await requireUser(ADMIN_ROLES);

  const today = todayPK();
  const weekFrom = startOfWeek(today);
  const weekTo = endOfWeek(today);
  const lastWeekFrom = addDays(weekFrom, -7);

  return dashboardData(
    today,
    weekFrom,
    weekTo,
    lastWeekFrom,
    addDays(lastWeekFrom, 6),
  );
}

/** Resolves a period on the server so the client never builds a boundary. */
export async function resolveReportPeriod(
  key: PeriodKey,
  custom?: { from?: string; to?: string },
): Promise<Period> {
  await requireUser(ADMIN_ROLES);
  return resolvePeriod(
    periodKeySchema.parse(key),
    customRangeSchema.parse(custom ?? {}),
  );
}
