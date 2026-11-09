"use client";

import Link from "next/link";
import { Car, Receipt, User, Wrench } from "lucide-react";

import { formatPhone, formatReg } from "@/lib/phone";
import type { SearchResults } from "@/lib/search";
import { cn } from "@/lib/utils";
import { useT } from "@/lib/i18n/client";

/**
 * Shared by the header dropdown and the /search page so both rank and read
 * identically. Vehicles first — the plate is what the counter is reaching for.
 *
 * `listbox` turns on the keyboard-driven combobox semantics. On the /search
 * page these are ordinary links.
 */
export function SearchResultsList({
  results,
  onNavigate,
  className,
  listbox,
}: {
  results: SearchResults;
  onNavigate?: () => void;
  className?: string;
  listbox?: { idPrefix: string; activeIndex: number };
}) {
  const t = useT();
  const { vehicles, customers, jobs, invoices } = results;

  // Rows are numbered across sections, matching resultHrefs().
  const firstCustomer = vehicles.length;
  const firstJob = firstCustomer + customers.length;
  const firstInvoice = firstJob + jobs.length;
  const rowProps = (index: number) => ({ index, listbox, onNavigate });

  return (
    <div
      id={listbox?.idPrefix}
      role={listbox ? "listbox" : undefined}
      aria-label={listbox ? t("Search results") : undefined}
      className={cn("divide-y divide-border", className)}
    >
      {vehicles.length > 0 ? (
        <Section title={t("Vehicles")} listbox={Boolean(listbox)}>
          {vehicles.map((v, i) => (
            <Row
              key={v.id}
              {...rowProps(i)}
              href={`/vehicles/${v.id}`}
              icon={<Car className="size-4" aria-hidden />}
              primary={
                <>
                  <span className="font-medium tabular-nums">
                    {formatReg(v.registration)}
                  </span>
                  <span className="text-muted-foreground">
                    {" "}
                    · {v.make} {v.model}
                    {v.year ? ` ${v.year}` : ""}
                  </span>
                </>
              }
              secondary={`${v.ownerName} · ${formatPhone(v.ownerPhone)}`}
            />
          ))}
        </Section>
      ) : null}

      {customers.length > 0 ? (
        <Section title={t("Customers")} listbox={Boolean(listbox)}>
          {customers.map((c, i) => (
            <Row
              key={c.id}
              {...rowProps(firstCustomer + i)}
              href={`/customers/${c.id}`}
              icon={<User className="size-4" aria-hidden />}
              primary={<span className="font-medium">{c.name}</span>}
              secondary={`${formatPhone(c.phone)} · ${c.vehicleCount} ${
                c.vehicleCount === 1 ? "vehicle" : "vehicles"
              }`}
            />
          ))}
        </Section>
      ) : null}

      {jobs.length > 0 ? (
        <Section title={t("Job cards")} listbox={Boolean(listbox)}>
          {jobs.map((j, i) => (
            <Row
              key={j.id}
              {...rowProps(firstJob + i)}
              href={`/jobs/${j.id}`}
              icon={<Wrench className="size-4" aria-hidden />}
              primary={<span className="font-medium font-mono">{j.jobNo}</span>}
              secondary={`${formatReg(j.registration)} · ${j.customerName}`}
            />
          ))}
        </Section>
      ) : null}

      {invoices.length > 0 ? (
        <Section title={t("Invoices")} listbox={Boolean(listbox)}>
          {invoices.map((i, n) => (
            <Row
              key={i.id}
              {...rowProps(firstInvoice + n)}
              href={`/invoices/${i.id}`}
              icon={<Receipt className="size-4" aria-hidden />}
              primary={<span className="font-medium font-mono">{i.invoiceNo}</span>}
              secondary={`${formatReg(i.vehicleReg)} · ${i.customerName}`}
            />
          ))}
        </Section>
      ) : null}
    </div>
  );
}

function Section({
  title,
  listbox,
  children,
}: {
  title: string;
  listbox: boolean;
  children: React.ReactNode;
}) {
  return (
    <div className="py-1" role={listbox ? "group" : undefined} aria-label={listbox ? title : undefined}>
      <p
        className="px-3 py-1.5 font-condensed text-[11px] font-semibold uppercase tracking-[0.16em] text-muted-foreground"
        aria-hidden={listbox || undefined}
      >
        {title}
      </p>
      <ul role={listbox ? "none" : undefined}>{children}</ul>
    </div>
  );
}

function Row({
  href,
  icon,
  primary,
  secondary,
  onNavigate,
  index,
  listbox,
}: {
  href: string;
  icon: React.ReactNode;
  primary: React.ReactNode;
  secondary: string;
  onNavigate?: () => void;
  index: number;
  listbox?: { idPrefix: string; activeIndex: number };
}) {
  const active = listbox?.activeIndex === index;

  return (
    <li role={listbox ? "none" : undefined}>
      <Link
        href={href}
        id={listbox ? `${listbox.idPrefix}-${index}` : undefined}
        role={listbox ? "option" : undefined}
        aria-selected={listbox ? active : undefined}
        tabIndex={listbox ? -1 : undefined}
        onClick={onNavigate}
        className={cn(
          "flex min-h-12 items-center gap-3 px-3 py-2 text-sm transition-colors hover:bg-muted focus-visible:bg-muted focus-visible:outline-none",
          active && "bg-muted",
        )}
      >
        <span className="shrink-0 text-muted-foreground">{icon}</span>
        <span className="min-w-0 flex-1">
          <span className="block truncate">{primary}</span>
          <span className="block truncate text-xs text-muted-foreground">
            {secondary}
          </span>
        </span>
      </Link>
    </li>
  );
}
