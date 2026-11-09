"use client";

import { Check, Loader2, Plus, Search, X } from "lucide-react";
import { useEffect, useRef, useState, useTransition } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  createCustomer,
  searchCustomersForPicker,
} from "@/lib/actions/customers";
import { formatPhone } from "@/lib/phone";
import { useT } from "@/lib/i18n/client";
import { rich } from "@/lib/i18n/rich";

export type PickedCustomer = { id: string; name: string; phone: string };

/**
 * The owner field. Searching and creating happen in place — sending someone
 * off to /customers/new mid-form loses everything they have typed about the
 * car, and they are standing at a counter.
 */
export function CustomerPicker({
  name = "customerId",
  initial,
  error,
}: {
  name?: string;
  initial?: PickedCustomer | null;
  error?: string;
}) {
  const t = useT();
  const [picked, setPicked] = useState<PickedCustomer | null>(initial ?? null);
  const [query, setQuery] = useState("");
  const [matches, setMatches] = useState<PickedCustomer[]>([]);
  const [creating, setCreating] = useState(false);
  const [pending, startTransition] = useTransition();
  const boxRef = useRef<HTMLDivElement>(null);

  const trimmed = query.trim();

  useEffect(() => {
    if (picked || trimmed.length < 2) return;

    const timer = setTimeout(() => {
      startTransition(async () => {
        setMatches(await searchCustomersForPicker(trimmed));
      });
    }, 250);
    return () => clearTimeout(timer);
  }, [trimmed, picked]);

  const showMatches = !picked && trimmed.length >= 2;

  if (picked) {
    return (
      <div className="space-y-2">
        <Label>{t("Owner")}</Label>
        <input type="hidden" name={name} value={picked.id} />
        <div className="flex min-h-11 items-center gap-3 rounded-lg border border-border bg-muted/40 px-3 py-2">
          <Check className="size-4 shrink-0 text-muted-foreground" aria-hidden />
          <span className="min-w-0 flex-1">
            <span className="block truncate text-sm font-medium">
              {picked.name}
            </span>
            <span className="block truncate text-xs text-muted-foreground tabular-nums">
              {formatPhone(picked.phone)}
            </span>
          </span>
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            aria-label={t("Choose a different owner")}
            onClick={() => {
              setPicked(null);
              setQuery("");
              setMatches([]);
            }}
          >
            <X className="size-4" aria-hidden />
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-2" ref={boxRef}>
      <Label htmlFor="owner-search">
        {rich(t("Owner {0}"), <span className="text-muted-foreground">{t("(required)")}</span>)}
      </Label>

      {creating ? (
        <InlineCreate
          defaultName={trimmed}
          onCancel={() => setCreating(false)}
          onCreated={(c) => {
            setPicked(c);
            setCreating(false);
          }}
        />
      ) : (
        <>
          <div className="relative">
            <Search
              className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
              aria-hidden
            />
            <Input
              id="owner-search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t("Search by name or phone…")}
              className="h-11 ps-9"
              aria-invalid={Boolean(error) || undefined}
              autoComplete="off"
            />
            {pending ? (
              <Loader2
                className="absolute end-3 top-1/2 size-4 -translate-y-1/2 animate-spin text-muted-foreground"
                aria-hidden
              />
            ) : null}
          </div>

          {showMatches ? (
            <div className="overflow-hidden rounded-lg border border-border">
              {matches.length > 0 ? (
                <ul className="divide-y divide-border">
                  {matches.map((c) => (
                    <li key={c.id}>
                      <button
                        type="button"
                        onClick={() => setPicked(c)}
                        className="flex min-h-12 w-full items-center px-3 py-2 text-start text-sm transition-colors hover:bg-muted"
                      >
                        <span className="min-w-0 flex-1">
                          <span className="block truncate font-medium">
                            {c.name}
                          </span>
                          <span className="block truncate text-xs text-muted-foreground tabular-nums">
                            {formatPhone(c.phone)}
                          </span>
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="px-3 py-3 text-sm text-muted-foreground">
                  {t("No customer matches “{0}”.", trimmed)}</p>
              )}
              <div className="border-t border-border p-2">
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => setCreating(true)}
                >
                  <Plus className="size-4" aria-hidden />
                  {t("Create new customer")}
                </Button>
              </div>
            </div>
          ) : null}
        </>
      )}

      {error ? (
        <p role="alert" className="text-sm text-destructive">
          {t(error)}
        </p>
      ) : null}
    </div>
  );
}

/**
 * A two-field customer, created without leaving the vehicle form. Anything
 * else about them can be filled in later from their own page.
 */
function InlineCreate({
  defaultName,
  onCancel,
  onCreated,
}: {
  defaultName: string;
  onCancel: () => void;
  onCreated: (c: PickedCustomer) => void;
}) {
  const t = useT();
  const [name, setName] = useState(defaultName);
  const [phone, setPhone] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function submit() {
    setError(null);
    startTransition(async () => {
      const fd = new FormData();
      fd.set("name", name);
      fd.set("phone", phone);

      const result = await createCustomer(fd);
      if (!result.ok) {
        // A duplicate here is a gift: pick that customer instead.
        if (result.duplicate) {
          toast.info(t("{0} already has this number", result.duplicate.name));
          onCreated(result.duplicate);
          return;
        }
        setError(t(result.error));
        return;
      }

      onCreated({ id: result.data.id, name, phone });
      toast.success(t("Customer added"));
    });
  }

  return (
    <div className="space-y-3 rounded-lg border border-border p-3">
      <div className="space-y-2">
        <Label htmlFor="new-owner-name">{t("Name")}</Label>
        <Input
          id="new-owner-name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          className="h-11"
          autoFocus
        />
      </div>
      <div className="space-y-2">
        <Label htmlFor="new-owner-phone">{t("Phone")}</Label>
        <Input
          id="new-owner-phone"
          type="tel"
          inputMode="tel"
          value={phone}
          onChange={(e) => setPhone(e.target.value)}
          placeholder="0322-4188020"
          className="h-11"
        />
      </div>

      {error ? (
        <p role="alert" className="text-sm text-destructive">
          {t(error)}
        </p>
      ) : null}

      <div className="flex gap-2">
        <Button type="button" onClick={submit} disabled={pending}>
          {pending ? t("Adding…") : t("Add customer")}
        </Button>
        <Button type="button" variant="ghost" onClick={onCancel}>
          {t("Cancel")}
        </Button>
      </div>
    </div>
  );
}
