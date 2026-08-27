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

export const metadata: Metadata = { title: "Dashboard" };

/**
 * The landing screen.
 *
 * Every number links to the list behind it — a dashboard figure you cannot
 * click into is a figure you cannot act on. The top three cards are the ones
 * that fit above the fold on a phone, in the order the counter cares about:
 * money in, cars on the floor, money owed.
 */
export default async function DashboardPage() {
  const [user, d, remindersDue] = await Promise.all([
    getCurrentUser(),
    fetchDashboard(),
    countRemindersDue(),
  ]);

  return (
    <>
      <PageHeader
        title={`Good day, ${user.name}`}
        description="Everything here is a link. Tap a number to see what is behind it."
      />

      <div className="space-y-4">
        {/* 1 — money in */}
        <Card>
          <CardContent className="divide-y divide-border p-0">
            <Row
              href="/reports?tab=revenue&period=today"
              label="Collected today"
              value={formatPKR(d.collectedTodayPaisa)}
              big
            />
            <Row
              href="/reports?tab=revenue&period=week"
              label="Collected this week"
              value={formatPKR(d.collectedWeekPaisa)}
              note={
                d.weekChange === null
                  ? "no last week to compare"
                  : `${d.weekChange >= 0 ? "+" : ""}${d.weekChange}% vs last week`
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
              label="In the workshop"
              value={`${d.inShop} ${d.inShop === 1 ? "car" : "cars"}`}
              icon={<Car className="size-4" aria-hidden />}
            />
            <Row
              href="/jobs"
              label="Ready for collection"
              value={`${d.readyForPickup} ${d.readyForPickup === 1 ? "car" : "cars"}`}
              icon={<CheckCircle2 className="size-4" aria-hidden />}
            />
            <Row
              href="/jobs"
              label="Overdue"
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
              label="Outstanding"
              value={formatPKR(d.outstandingPaisa)}
              note={`${d.outstandingCount} unpaid ${d.outstandingCount === 1 ? "invoice" : "invoices"}`}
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
                label="Reminders to send"
                value={`${remindersDue} ${remindersDue === 1 ? "customer" : "customers"}`}
                note="due a service — tap to open WhatsApp"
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
                label="Low stock"
                value={`${d.lowStockCount} ${d.lowStockCount === 1 ? "item" : "items"}`}
                note="check before the next market run"
                icon={<Package className="size-4" aria-hidden />}
                tone="warn"
              />
            </CardContent>
          </Card>
        ) : null}

        <Button size="lg" className="h-12 w-full" render={<Link href="/jobs/new" />}>
          <Plus className="size-4" aria-hidden />
          New job card
        </Button>

        <div className="flex flex-wrap gap-2 pt-2">
          <QuickLink href="/reminders">Reminders</QuickLink>
          <QuickLink href="/reports?tab=profit">Profit</QuickLink>
          <QuickLink href="/expenses">Expenses</QuickLink>
          <QuickLink href="/invoices">Invoices</QuickLink>
          <QuickLink href="/stock">Stock</QuickLink>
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
