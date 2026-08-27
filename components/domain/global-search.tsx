"use client";

import { Loader2, Search as SearchIcon } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState, useTransition } from "react";

import { SearchResultsList } from "@/components/domain/search-results-list";
import { Input } from "@/components/ui/input";
import { search, type SearchResults } from "@/lib/actions/search";
import { MIN_QUERY_LENGTH } from "@/lib/search";
import { cn } from "@/lib/utils";

const DEBOUNCE_MS = 250;

/**
 * Mounted in the header on every page. The counter should never have to
 * navigate somewhere in order to start looking something up.
 */
export function GlobalSearch({ className }: { className?: string }) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<SearchResults | null>(null);
  const [failed, setFailed] = useState(false);
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();
  const containerRef = useRef<HTMLDivElement>(null);
  const listId = useId();

  const trimmed = query.trim();
  const active = trimmed.length >= MIN_QUERY_LENGTH;

  useEffect(() => {
    if (!active) return;

    const timer = setTimeout(() => {
      startTransition(async () => {
        // Search is in the header of every page. If it throws, it degrades to
        // a message — it must never take the rest of the app down with it.
        try {
          const r = await search(trimmed);
          setResults(r);
          setFailed(false);
        } catch {
          setFailed(true);
        }
        setOpen(true);
      });
    }, DEBOUNCE_MS);

    return () => clearTimeout(timer);
  }, [trimmed, active]);

  // Close when focus or a click leaves the whole control.
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (!containerRef.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [open]);

  /**
   * Only ever show results that belong to what is currently typed. Deriving
   * this instead of clearing state in an effect also removes the flash of the
   * previous query's matches while the next one is in flight.
   */
  const shown = active && results?.query === trimmed ? results : null;

  const only =
    shown && shown.total === 1
      ? (shown.vehicles[0] ?? shown.customers[0])
      : undefined;

  function onKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === "Escape") {
      setOpen(false);
      return;
    }
    if (e.key !== "Enter") return;

    e.preventDefault();
    // Exactly one result — go straight there, no extra click.
    if (only) {
      setOpen(false);
      router.push(
        only.kind === "vehicle" ? `/vehicles/${only.id}` : `/customers/${only.id}`,
      );
      return;
    }
    if (active) {
      setOpen(false);
      router.push(`/search?q=${encodeURIComponent(trimmed)}`);
    }
  }

  return (
    <div ref={containerRef} className={cn("relative", className)}>
      <SearchIcon
        className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
        aria-hidden
      />
      <Input
        type="search"
        role="combobox"
        aria-expanded={open}
        aria-controls={listId}
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        onKeyDown={onKeyDown}
        onFocus={() => shown && setOpen(true)}
        placeholder="Phone, plate, name…"
        aria-label="Search customers and vehicles"
        className="h-10 pl-9 pr-9"
      />
      {pending ? (
        <Loader2
          className="absolute right-3 top-1/2 size-4 -translate-y-1/2 animate-spin text-muted-foreground"
          aria-hidden
        />
      ) : null}

      {open && (shown || failed) ? (
        <div
          id={listId}
          className="absolute inset-x-0 top-full z-50 mt-2 max-h-[70vh] overflow-y-auto rounded-lg border border-border bg-popover shadow-lg"
        >
          {failed ? (
            <p role="alert" className="p-4 text-sm text-destructive">
              Search is not responding. Try again in a moment.
            </p>
          ) : !shown ? null : shown.total > 0 ? (
            <SearchResultsList
              results={shown}
              onNavigate={() => setOpen(false)}
            />
          ) : (
            <EmptyState query={trimmed} onNavigate={() => setOpen(false)} />
          )}
        </div>
      ) : null}
    </div>
  );
}

/**
 * The most common search that finds nothing is a new customer standing at the
 * counter, so the empty state is the start of adding them.
 */
export function EmptyState({
  query,
  onNavigate,
}: {
  query: string;
  onNavigate?: () => void;
}) {
  const q = encodeURIComponent(query);
  return (
    <div className="p-4 text-sm">
      <p className="text-muted-foreground">
        Nothing matches <span className="font-medium text-foreground">{query}</span>.
      </p>
      <div className="mt-3 flex flex-wrap gap-2">
        <a
          href={`/customers/new?q=${q}`}
          onClick={onNavigate}
          className="inline-flex min-h-9 items-center rounded-lg bg-primary px-3 text-sm font-medium text-primary-foreground"
        >
          Add customer
        </a>
        <a
          href={`/vehicles/new?q=${q}`}
          onClick={onNavigate}
          className="inline-flex min-h-9 items-center rounded-lg border border-border px-3 text-sm font-medium"
        >
          Add vehicle
        </a>
      </div>
    </div>
  );
}
