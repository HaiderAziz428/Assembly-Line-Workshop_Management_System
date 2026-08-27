"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  createCustomer,
  findCustomerByPhone,
  updateCustomer,
  type DuplicateCustomer,
} from "@/lib/actions/customers";
import type { Customer } from "@/lib/db/schema";

export function CustomerForm({
  customer,
  defaultName,
  defaultPhone,
}: {
  customer?: Customer;
  defaultName?: string;
  defaultPhone?: string;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [duplicate, setDuplicate] = useState<DuplicateCustomer | null>(null);

  const editing = Boolean(customer);

  /**
   * Checked on blur, before the form is ever submitted. Catching it here is
   * the difference between a gentle "open that record instead?" and a second
   * customer row that quietly splits a car's history in two.
   */
  function checkDuplicate(value: string) {
    if (!value.trim()) return;
    startTransition(async () => {
      const found = await findCustomerByPhone(value, customer?.id);
      setDuplicate(found);
    });
  }

  function onSubmit(formData: FormData) {
    startTransition(async () => {
      const result = editing
        ? await updateCustomer(formData)
        : await createCustomer(formData);

      if (result.ok) {
        toast.success(editing ? "Customer updated" : "Customer added");
        router.push(`/customers/${result.data.id}`);
        return;
      }

      setFieldErrors(result.fieldErrors ?? {});
      setDuplicate(result.duplicate ?? null);
      if (!result.duplicate) toast.error(result.error);
    });
  }

  return (
    <form action={onSubmit} className="space-y-5">
      {customer ? <input type="hidden" name="id" value={customer.id} /> : null}

      <Field
        id="name"
        label="Name"
        required
        defaultValue={customer?.name ?? defaultName ?? ""}
        error={fieldErrors.name}
        autoFocus={!editing}
      />

      <div className="space-y-2">
        <Label htmlFor="phone">
          Phone <span className="text-muted-foreground">(required)</span>
        </Label>
        <Input
          id="phone"
          name="phone"
          type="tel"
          inputMode="tel"
          required
          className="h-11"
          placeholder="0322-4188020"
          defaultValue={customer?.phone ?? defaultPhone ?? ""}
          onBlur={(e) => checkDuplicate(e.target.value)}
          aria-invalid={Boolean(fieldErrors.phone) || undefined}
        />
        {duplicate ? (
          <p
            role="alert"
            className="rounded-lg border border-primary/40 bg-primary/10 px-3 py-2 text-sm"
          >
            <span className="font-medium">{duplicate.name}</span> already has
            this number —{" "}
            <Link
              href={`/customers/${duplicate.id}`}
              className="font-medium underline underline-offset-2"
            >
              open that record instead?
            </Link>
          </p>
        ) : fieldErrors.phone ? (
          <p role="alert" className="text-sm text-destructive">
            {fieldErrors.phone}
          </p>
        ) : null}
      </div>

      <Field
        id="altPhone"
        label="Alternate phone"
        type="tel"
        defaultValue={customer?.altPhone ?? ""}
        error={fieldErrors.altPhone}
      />

      <Field
        id="address"
        label="Address"
        defaultValue={customer?.address ?? ""}
        error={fieldErrors.address}
      />

      <div className="space-y-2">
        <Label htmlFor="notes">Notes</Label>
        <Textarea
          id="notes"
          name="notes"
          rows={3}
          defaultValue={customer?.notes ?? ""}
        />
      </div>

      <div className="flex gap-3 pt-2">
        <Button type="submit" size="lg" className="h-11" disabled={pending}>
          {pending ? "Saving…" : editing ? "Save changes" : "Add customer"}
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="lg"
          className="h-11"
          onClick={() => router.back()}
        >
          Cancel
        </Button>
      </div>
    </form>
  );
}

function Field({
  id,
  label,
  error,
  required,
  type = "text",
  defaultValue,
  autoFocus,
}: {
  id: string;
  label: string;
  error?: string;
  required?: boolean;
  type?: string;
  defaultValue?: string;
  autoFocus?: boolean;
}) {
  return (
    <div className="space-y-2">
      <Label htmlFor={id}>
        {label}
        {required ? (
          <span className="text-muted-foreground"> (required)</span>
        ) : null}
      </Label>
      <Input
        id={id}
        name={id}
        type={type}
        required={required}
        autoFocus={autoFocus}
        defaultValue={defaultValue}
        className="h-11"
        aria-invalid={Boolean(error) || undefined}
      />
      {error ? (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : null}
    </div>
  );
}
