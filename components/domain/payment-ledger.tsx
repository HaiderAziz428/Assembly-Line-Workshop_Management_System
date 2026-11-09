"use client";

import { Plus } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { recordPayment } from "@/lib/actions/invoices";
import { formatPK } from "@/lib/dates";
import { PAYMENT_METHODS, type Payment } from "@/lib/db/schema";
import { METHOD_LABEL } from "@/lib/invoices";
import { formatPKR } from "@/lib/money";
import { useT } from "@/lib/i18n/client";

/**
 * The ledger runs forward: each payment shows the balance *after* it, which
 * is the number the counter reads out loud when the customer asks what is
 * left.
 */
export function PaymentLedger({
  invoiceId,
  payments,
  totalPaisa,
  balancePaisa,
  voided,
}: {
  invoiceId: string;
  payments: Payment[];
  totalPaisa: number;
  balancePaisa: number;
  voided: boolean;
}) {
  const t = useT();
  const [taking, setTaking] = useState(false);

  // Each row carries the balance *after* it, so the last line of the ledger
  // is the number the counter reads out when asked what is left.
  const rows = payments.reduce<{ payment: Payment; balanceAfter: number }[]>(
    (acc, payment) => {
      const collected =
        (acc.at(-1) ? totalPaisa - acc.at(-1)!.balanceAfter : 0) +
        payment.amountPaisa;
      acc.push({
        payment,
        balanceAfter: Math.max(0, totalPaisa - collected),
      });
      return acc;
    },
    [],
  );

  return (
    <Card className="overflow-hidden p-0">
      {rows.length === 0 ? (
        <p className="px-4 py-6 text-center text-sm text-muted-foreground">
          {t("Nothing collected yet.")}
        </p>
      ) : (
        <ul className="divide-y divide-border">
          {rows.map(({ payment, balanceAfter }) => (
            <li
              key={payment.id}
              className="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3 text-sm"
            >
              <span className="w-24 text-muted-foreground tabular-nums">
                {formatPK(payment.receivedAt)}
              </span>
              <span className="w-28">{t(METHOD_LABEL[payment.method])}</span>
              <span className="min-w-0 flex-1 truncate text-xs text-muted-foreground">
                {payment.reference ?? payment.note ?? ""}
              </span>
              <span className="w-24 text-end font-medium tabular-nums">
                {formatPKR(payment.amountPaisa)}
              </span>
              <span className="w-28 text-end text-xs text-muted-foreground tabular-nums">
                {balanceAfter > 0 ? t("{0} left", formatPKR(balanceAfter)) : t("settled")}
              </span>
            </li>
          ))}
        </ul>
      )}

      {!voided && balancePaisa > 0 ? (
        <div className="border-t border-border p-3">
          {taking ? (
            <TakePayment
              invoiceId={invoiceId}
              balancePaisa={balancePaisa}
              onDone={() => setTaking(false)}
            />
          ) : (
            <Button type="button" onClick={() => setTaking(true)}>
              <Plus className="size-4" aria-hidden />
              {t("Take payment")}
            </Button>
          )}
        </div>
      ) : null}
    </Card>
  );
}

function TakePayment({
  invoiceId,
  balancePaisa,
  onDone,
}: {
  invoiceId: string;
  balancePaisa: number;
  onDone: () => void;
}) {
  const t = useT();
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  // Defaults to the whole balance — settling in full is the common case.
  const [amount, setAmount] = useState(String(balancePaisa / 100));

  function submit(formData: FormData) {
    setError(null);
    formData.set("invoiceId", invoiceId);
    startTransition(async () => {
      const result = await recordPayment(formData);
      if (!result.ok) {
        setError(t(result.error));
        return;
      }
      toast.success(t("Payment recorded"));
      onDone();
      router.refresh();
    });
  }

  return (
    <form action={submit} className="space-y-3">
      <div className="flex flex-wrap items-end gap-3">
        <div className="w-36">
          <Label htmlFor="amount">{t("Amount (Rs)")}</Label>
          <Input
            id="amount"
            name="amount"
            inputMode="decimal"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            className="mt-1 h-11 text-end tabular-nums"
            autoFocus
          />
        </div>

        <div className="w-40">
          <Label htmlFor="method">{t("Method")}</Label>
          <select
            id="method"
            name="method"
            required
            defaultValue="cash"
            className="mt-1 h-11 w-full rounded-lg border border-input bg-background px-3 text-sm transition-colors outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
          >
            {PAYMENT_METHODS.map((m) => (
              <option key={m} value={m}>
                {t(METHOD_LABEL[m])}
              </option>
            ))}
          </select>
        </div>

        <div className="min-w-[9rem] flex-1">
          <Label htmlFor="reference">{t("Reference")}</Label>
          <Input
            id="reference"
            name="reference"
            className="mt-1 h-11"
            placeholder={t("Transaction or cheque no")}
          />
        </div>
      </div>

      <p className="text-xs text-muted-foreground">
        {t("Outstanding balance is {0}. Payments cannot be edited afterwards — void the invoice and reissue to correct a mistake.", formatPKR(balancePaisa))}
      </p>

      {error ? (
        <p role="alert" className="text-sm text-destructive">
          {t(error)}
        </p>
      ) : null}

      <div className="flex gap-2">
        <Button type="submit" disabled={pending}>
          {pending ? t("Recording…") : t("Record payment")}
        </Button>
        <Button type="button" variant="ghost" onClick={onDone}>
          {t("Cancel")}
        </Button>
      </div>
    </form>
  );
}
