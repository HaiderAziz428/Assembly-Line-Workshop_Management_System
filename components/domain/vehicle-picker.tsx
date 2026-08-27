"use client";

import { Car, Check, Loader2, Search, X } from "lucide-react";
import Link from "next/link";
import { useEffect, useState, useTransition } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { search } from "@/lib/actions/search";
import { formatPhone, formatReg } from "@/lib/phone";

export type PickedVehicle = {
  id: string;
  registration: string;
  make: string;
  model: string;
  ownerName: string;
  ownerPhone: string;
};

/**
 * Reuses the Phase 1 universal search, so a plate, a phone number or a name
 * all reach the car. The counter should not have to learn a second way to
 * find something.
 */
export function VehiclePicker({
  name = "vehicleId",
  initial,
  error,
  onPick,
}: {
  name?: string;
  initial?: PickedVehicle | null;
  error?: string;
  onPick?: (v: PickedVehicle | null) => void;
}) {
  const [picked, setPicked] = useState<PickedVehicle | null>(initial ?? null);
  const [query, setQuery] = useState("");
  const [matches, setMatches] = useState<PickedVehicle[]>([]);
  const [pending, startTransition] = useTransition();

  const trimmed = query.trim();

  useEffect(() => {
    if (picked || trimmed.length < 2) return;

    const timer = setTimeout(() => {
      startTransition(async () => {
        const results = await search(trimmed);
        setMatches(
          results.vehicles.map((v) => ({
            id: v.id,
            registration: v.registration,
            make: v.make,
            model: v.model,
            ownerName: v.ownerName,
            ownerPhone: v.ownerPhone,
          })),
        );
      });
    }, 250);
    return () => clearTimeout(timer);
  }, [trimmed, picked]);

  function choose(v: PickedVehicle | null) {
    setPicked(v);
    onPick?.(v);
  }

  if (picked) {
    return (
      <div className="space-y-2">
        <Label>Vehicle</Label>
        <input type="hidden" name={name} value={picked.id} />
        <div className="flex min-h-14 items-center gap-3 rounded-lg border border-border bg-muted/40 px-3 py-2">
          <Check className="size-4 shrink-0 text-muted-foreground" aria-hidden />
          <span className="min-w-0 flex-1">
            <span className="block truncate font-medium tabular-nums">
              {formatReg(picked.registration)}
            </span>
            <span className="block truncate text-xs text-muted-foreground">
              {picked.make} {picked.model} · {picked.ownerName} ·{" "}
              {formatPhone(picked.ownerPhone)}
            </span>
          </span>
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            aria-label="Choose a different vehicle"
            onClick={() => {
              choose(null);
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
    <div className="space-y-2">
      <Label htmlFor="vehicle-search">
        Vehicle <span className="text-muted-foreground">(required)</span>
      </Label>
      <div className="relative">
        <Search
          className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
          aria-hidden
        />
        <Input
          id="vehicle-search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Plate, phone or owner name…"
          className="h-11 pl-9"
          autoComplete="off"
          autoFocus
          aria-invalid={Boolean(error) || undefined}
        />
        {pending ? (
          <Loader2
            className="absolute right-3 top-1/2 size-4 -translate-y-1/2 animate-spin text-muted-foreground"
            aria-hidden
          />
        ) : null}
      </div>

      {trimmed.length >= 2 ? (
        <div className="overflow-hidden rounded-lg border border-border">
          {matches.length > 0 ? (
            <ul className="divide-y divide-border">
              {matches.map((v) => (
                <li key={v.id}>
                  <button
                    type="button"
                    onClick={() => choose(v)}
                    className="flex min-h-12 w-full items-center px-3 py-2 text-left text-sm transition-colors hover:bg-muted"
                  >
                    <Car
                      className="mr-3 size-4 shrink-0 text-muted-foreground"
                      aria-hidden
                    />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-medium tabular-nums">
                        {formatReg(v.registration)}
                      </span>
                      <span className="block truncate text-xs text-muted-foreground">
                        {v.make} {v.model} · {v.ownerName}
                      </span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <div className="p-3 text-sm">
              <p className="text-muted-foreground">
                No vehicle matches “{trimmed}”.
              </p>
              <Link
                href={`/vehicles/new?q=${encodeURIComponent(trimmed)}`}
                className="mt-2 inline-block font-medium underline underline-offset-2"
              >
                Add this vehicle first
              </Link>
            </div>
          )}
        </div>
      ) : null}

      {error ? (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : null}
    </div>
  );
}
