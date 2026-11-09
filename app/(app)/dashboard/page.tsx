import { requireAdminPage } from "@/lib/auth-guard";
import type { Metadata } from "next";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowRight,
  Bell,
  Car,
  CheckCircle2,
  Package,
  Plus,
  Receipt,
} from "lucide-react";

import { PageHeader } from "@/components/domain/page-header";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { countRemindersDue } from "@/lib/actions/reminders";
import { fetchDashboard } from "@/lib/actions/reports";
import { getCurrentUser } from "@/lib/auth-guard";
import { formatPKR } from "@/lib/money";
import { cn } from "@/lib/utils";
import { getT } from "@/lib/i18n/server";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  return { title: t("Dashboard") };
}

/**
 * The landing screen.
 *
 * Every number links to the list behind it — a dashboard figure you cannot
 * click into is a figure you cannot act on. The top three cards are the ones
 * that fit above the fold on a phone, in the order the counter cares about:
 * money in, cars on the floor, money owed.
 */
export default async function DashboardPage() {
  const t = await getT();
  await requireAdminPage();
  const [user, d, remindersDue] = await Promise.all([
    getCurrentUser(),
    fetchDashboard(),
    countRemindersDue(),
  ]);

  return (
    <>
      <PageHeader
        title={t("Good day, {0}", user.name)}
        description={t("Everything here is a link. Tap a number to see what is behind it.")}
      />

      <div className="space-y-4">
        {/* 1 — money in */}
        <Card>
          <CardContent className="divide-y divide-border p-0">
            <Row
              href="/reports?tab=revenue&period=today"
              label={t("Collected today")}
              value={formatPKR(d.collectedTodayPaisa)}
              big
            />
            <Row
              href="/reports?tab=revenue&period=week"
              label={t("Collected this week")}
              value={formatPKR(d.collectedWeekPaisa)}
              note={
                d.weekChange === null
                  ? t("no last week to compare")
                  : t("{0}{1}% vs last week", d.weekChange >= 0 ? "+" : "", d.weekChange)
              }
              noteTone={
                d.weekChange === null
                  ? "muted"
                  : d.weekChange >= 0
                    ? "good"
                    : "bad"
              }
            />
          </CardContent>
        </Card>

        {/* 2 — the floor */}
        <Card>
          <CardContent className="divide-y divide-border p-0">
            <Row
              href="/jobs"
              label={t("In the workshop")}
              value={`${d.inShop} ${d.inShop === 1 ? "car" : "cars"}`}
              icon={<Car className="size-4" aria-hidden />}
            />
            <Row
              href="/jobs"
              label={t("Ready for collection")}
              value={`${d.readyForPickup} ${d.readyForPickup === 1 ? "car" : "cars"}`}
              icon={<CheckCircle2 className="size-4" aria-hidden />}
            />
            <Row
              href="/jobs"
              label={t("Overdue")}
              value={`${d.overdue} ${d.overdue === 1 ? "car" : "cars"}`}
              icon={<AlertTriangle className="size-4" aria-hidden />}
              tone={d.overdue > 0 ? "warn" : undefined}
            />
          </CardContent>
        </Card>

        {/* 3 — money owed */}
        <Card className={cn(d.outstandingPaisa > 0 && "border-destructive/40")}>
          <CardContent className="p-0">
            <Row
              href="/reports?tab=receivables"
              label={t("Outstanding")}
              value={formatPKR(d.outstandingPaisa)}
              note={t("{0} unpaid {1}", d.outstandingCount, d.outstandingCount === 1 ? t("invoice") : t("invoices"))}
              icon={<Receipt className="size-4" aria-hidden />}
              tone={d.outstandingPaisa > 0 ? "bad" : undefined}
              big
            />
          </CardContent>
        </Card>

        {/*
          * Repeat business, before the low-stock nag: a customer who is due
          * a service and does not hear from us is revenue leaving, and the
          * only way it gets noticed is if it is on this screen.
          */}
        {remindersDue > 0 ? (
          <Card>
            <CardContent className="p-0">
              <Row
                href="/reminders"
                label={t("Reminders to send")}
                value={`${remindersDue} ${remindersDue === 1 ? t("customer") : t("customers")}`}
                note={t("due a service — tap to open WhatsApp")}
                icon={<Bell className="size-4" aria-hidden />}
              />
            </CardContent>
          </Card>
        ) : null}

        {d.lowStockCount > 0 ? (
          <Card className="border-amber-400">
            <CardContent className="p-0">
              <Row
                href="/stock/alerts"
                label={t("Low stock")}
                value={`${d.lowStockCount} ${d.lowStockCount === 1 ? t("item") : t("items")}`}
                note={t("check before the next market run")}
                icon={<Package className="size-4" aria-hidden />}
                tone="warn"
              />
            </CardContent>
          </Card>
        ) : null}

        <Button size="lg" className="h-12 w-full" render={<Link href="/jobs/new" />}>
          <Plus className="size-4" aria-hidden />
          {t("New job card")}
        </Button>

        <div className="flex flex-wrap gap-2 pt-2">
          <QuickLink href="/reminders">{t("Reminders")}</QuickLink>
          <QuickLink href="/reports?tab=profit">{t("Profit")}</QuickLink>
          <QuickLink href="/expenses">{t("Expenses")}</QuickLink>
          <QuickLink href="/invoices">{t("Invoices")}</QuickLink>
          <QuickLink href="/stock">{t("Stock")}</QuickLink>
        </div>
      </div>
    </>
  );
}

function Row({
  href,
  label,
  value,
  note,
  noteTone,
  icon,
  tone,
  big,
}: {
  href: string;
  label: string;
  value: string;
  note?: string;
  noteTone?: "good" | "bad" | "muted";
  icon?: React.ReactNode;
  tone?: "warn" | "bad";
  big?: boolean;
}) {
  return (
    <Link
      href={href}
      className="flex min-h-16 items-center gap-3 px-4 py-3 transition-colors hover:bg-muted"
    >
      {icon ? (
        <span
          className={cn(
            "shrink-0",
            tone === "bad"
              ? "text-destructive"
              : tone === "warn"
                ? "text-amber-600 dark:text-amber-400"
                : "text-muted-foreground",
          )}
        >
          {icon}
        </span>
      ) : null}

      <span className="min-w-0 flex-1">
        <span className="block text-sm text-muted-foreground">{label}</span>
        {note ? (
          <span
            className={cn(
              "block text-xs tabular-nums",
              noteTone === "good"
                ? "text-emerald-700 dark:text-emerald-300"
                : noteTone === "bad"
                  ? "text-destructive"
                  : "text-muted-foreground",
            )}
          >
            {note}
          </span>
        ) : null}
      </span>

      <span
        className={cn(
          "shrink-0 font-semibold tabular-nums",
          big ? "text-2xl" : "text-lg",
          tone === "bad"
            ? "text-destructive"
            : tone === "warn"
              ? "text-amber-700 dark:text-amber-300"
              : undefined,
        )}
      >
        {value}
      </span>

      <ArrowRight className="size-4 shrink-0 text-muted-foreground" aria-hidden />
    </Link>
  );
}

function QuickLink({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <Link
      href={href}
      className="min-h-10 rounded-lg border border-border px-3 py-2 text-sm font-medium transition-colors hover:bg-muted"
    >
      {children}
    </Link>
  );
}
