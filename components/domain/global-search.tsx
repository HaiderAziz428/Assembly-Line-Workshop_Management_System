"use client";

import { Loader2, Search as SearchIcon } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";

import { SearchResultsList } from "@/components/domain/search-results-list";
import { Input } from "@/components/ui/input";
import {
  fetchSearch,
  MIN_QUERY_LENGTH,
  resultHrefs,
  type SearchResults,
} from "@/lib/search";
import { cn } from "@/lib/utils";
import { useT } from "@/lib/i18n/client";
import { rich } from "@/lib/i18n/rich";

const DEBOUNCE_MS = 200;

/**
 * Mounted in the header on every page. The counter should never have to
 * navigate somewhere in order to start looking something up.
 */
export function GlobalSearch({ className }: { className?: string }) {
  const t = useT();
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<SearchResults | null>(null);
  const [failedQuery, setFailedQuery] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const containerRef = useRef<HTMLDivElement>(null);
  const listId = useId();

  const trimmed = query.trim();
  const active = trimmed.length >= MIN_QUERY_LENGTH;

  useEffect(() => {
    if (!active) return;

    const controller = new AbortController();
    const timer = setTimeout(() => {
      fetchSearch(trimmed, controller.signal)
        .then((r) => {
          setResults({ ...r, query: trimmed });
          setFailedQuery(null);
        })
        .catch(() => {
          // Search is in the header of every page, so a failure degrades to
          // a message. An abort just means the next keystroke arrived.
          if (!controller.signal.aborted) setFailedQuery(trimmed);
        });
    }, DEBOUNCE_MS);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [trimmed, active]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (!containerRef.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [open]);

  const failed = active && failedQuery === trimmed;
  const current = active && results?.query === trimmed;
  const pending = active && !current && !failed;

  // Keep the last matches on screen, dimmed, while the next ones load: a list
  // that blanks on every keystroke is harder to read than one that updates.
  const shown = active ? results : null;
  const hrefs = current && results ? resultHrefs(results) : [];

  function changeQuery(value: string) {
    setQuery(value);
    setActiveIndex(-1);
    setOpen(true);
  }

  function go(href: string) {
    setOpen(false);
    setQuery("");
    setActiveIndex(-1);
    router.push(href);
  }

  function onKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === "Escape") {
      setOpen(false);
      setActiveIndex(-1);
      return;
    }

    if ((e.key === "ArrowDown" || e.key === "ArrowUp") && hrefs.length > 0) {
      e.preventDefault();
      setOpen(true);
      const step = e.key === "ArrowDown" ? 1 : -1;
      setActiveIndex((i) => {
        const from = i === -1 && step === -1 ? 0 : i;
        return (from + step + hrefs.length) % hrefs.length;
      });
      return;
    }

    if (e.key !== "Enter") return;
    e.preventDefault();

    const chosen = hrefs[activeIndex];
    if (chosen) {
      go(chosen);
      return;
    }
    // Exactly one result — go straight there, no extra click.
    if (hrefs.length === 1) {
      go(hrefs[0]!);
      return;
    }
    if (active) {
      go(`/search?q=${encodeURIComponent(trimmed)}`);
    }
  }

  // Leaving the control by keyboard closes it, as a click outside does.
  function onBlur(e: React.FocusEvent<HTMLDivElement>) {
    if (!containerRef.current?.contains(e.relatedTarget as Node | null)) {
      setOpen(false);
    }
  }

  const panelOpen = open && active && (Boolean(shown) || failed || pending);
  const activeOptionId =
    panelOpen && hrefs[activeIndex] ? `${listId}-${activeIndex}` : undefined;

  useEffect(() => {
    if (activeOptionId) {
      document.getElementById(activeOptionId)?.scrollIntoView({ block: "nearest" });
    }
  }, [activeOptionId]);

  return (
    <div ref={containerRef} onBlur={onBlur} className={cn("relative", className)}>
      <SearchIcon
        className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
        aria-hidden
      />
      <Input
        type="search"
        role="combobox"
        aria-expanded={panelOpen}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={activeOptionId}
        value={query}
        onChange={(e) => changeQuery(e.target.value)}
        onKeyDown={onKeyDown}
        onFocus={() => setOpen(true)}
        placeholder={t("Phone, plate, name, car, job no…")}
        aria-label={t("Search customers, vehicles, job cards and invoices")}
        autoComplete="off"
        enterKeyHint="search"
        className="h-10 ps-9 pe-9"
      />
      {pending ? (
        <Loader2
          className="absolute end-3 top-1/2 size-4 -translate-y-1/2 animate-spin text-muted-foreground"
          aria-hidden
        />
      ) : null}

      <p className="sr-only" role="status">
        {current && results ? `${results.total} ${results.total === 1 ? t("result") : t("results")}` : ""}
      </p>

      {panelOpen ? (
        <div
          className="absolute inset-x-0 top-full z-50 mt-2 max-h-[70vh] overflow-y-auto overscroll-contain rounded-lg border border-border bg-popover shadow-lg"
        >
          {failed ? (
            <p role="alert" className="p-4 text-sm text-destructive">
              {t("Search is not responding. Try again in a moment.")}
            </p>
          ) : !shown ? (
            <p className="p-4 text-sm text-muted-foreground">{t("Searching…")}</p>
          ) : shown.total > 0 ? (
            <>
              <SearchResultsList
                results={shown}
                className={cn(pending && "opacity-60")}
                listbox={{ idPrefix: listId, activeIndex }}
                onNavigate={() => {
                  setOpen(false);
                  setQuery("");
                }}
              />
              {current ? (
                <Link
                  href={`/search?q=${encodeURIComponent(trimmed)}`}
                  tabIndex={-1}
                  onClick={() => {
                    setOpen(false);
                    setQuery("");
                  }}
                  className="block min-h-11 border-t border-border px-3 py-3 text-center text-sm font-medium hover:bg-muted"
                >
                  {t("See all results")}
                </Link>
              ) : null}
            </>
          ) : pending ? (
            <p className="p-4 text-sm text-muted-foreground">{t("Searching…")}</p>
          ) : (
            <EmptyState
              query={trimmed}
              onNavigate={() => {
                setOpen(false);
                setQuery("");
              }}
            />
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
  const t = useT();
  const q = encodeURIComponent(query);
  return (
    <div className="p-4 text-sm">
      <p className="text-muted-foreground">
        {rich(t("Nothing matches {0}."), <span className="font-medium text-foreground">{query}</span>)}</p>
      <div className="mt-3 flex flex-wrap gap-2">
        <Link
          href={`/customers/new?q=${q}`}
          onClick={onNavigate}
          className="inline-flex min-h-11 items-center rounded-lg bg-primary px-3 text-sm font-medium text-primary-foreground"
        >
          {t("Add customer")}
        </Link>
        <Link
          href={`/vehicles/new?q=${q}`}
          onClick={onNavigate}
          className="inline-flex min-h-11 items-center rounded-lg border border-border px-3 text-sm font-medium"
        >
          {t("Add vehicle")}
        </Link>
      </div>
    </div>
  );
}
