import Link from "next/link";
import { Car, User } from "lucide-react";

import type { SearchResults } from "@/lib/actions/search";
import { formatPhone, formatReg } from "@/lib/phone";
import { cn } from "@/lib/utils";

/**
 * Shared by the header dropdown and the /search page so both rank and read
 * identically. Vehicles first — the plate is what the counter is reaching for.
 */
export function SearchResultsList({
  results,
  onNavigate,
  className,
}: {
  results: SearchResults;
  onNavigate?: () => void;
  className?: string;
}) {
  const { vehicles, customers } = results;

  return (
    <div className={cn("divide-y divide-border", className)}>
      {vehicles.length > 0 ? (
        <Section title="Vehicles">
          {vehicles.map((v) => (
            <Row
              key={v.id}
              href={`/vehicles/${v.id}`}
              onNavigate={onNavigate}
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
        <Section title="Customers">
          {customers.map((c) => (
            <Row
              key={c.id}
              href={`/customers/${c.id}`}
              onNavigate={onNavigate}
              icon={<User className="size-4" aria-hidden />}
              primary={<span className="font-medium">{c.name}</span>}
              secondary={`${formatPhone(c.phone)} · ${c.vehicleCount} ${
                c.vehicleCount === 1 ? "vehicle" : "vehicles"
              }`}
            />
          ))}
        </Section>
      ) : null}
    </div>
  );
}

function Section({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <div className="py-1">
      <p className="px-3 py-1.5 font-condensed text-[11px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">
        {title}
      </p>
      <ul>{children}</ul>
    </div>
  );
}

function Row({
  href,
  icon,
  primary,
  secondary,
  onNavigate,
}: {
  href: string;
  icon: React.ReactNode;
  primary: React.ReactNode;
  secondary: string;
  onNavigate?: () => void;
}) {
  return (
    <li>
      <Link
        href={href}
        onClick={onNavigate}
        className="flex min-h-12 items-center gap-3 px-3 py-2 text-sm transition-colors hover:bg-muted focus-visible:bg-muted focus-visible:outline-none"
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
