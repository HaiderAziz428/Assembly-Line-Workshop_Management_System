"use client";

import { Ban, MessageCircle } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { voidInvoice } from "@/lib/actions/invoices";
import { whatsappMessage } from "@/lib/invoices";
import { WORKSHOP_NAME, WORKSHOP_PHONE } from "@/lib/navigation";
import { toWhatsAppNumber } from "@/lib/phone";
import { useT } from "@/lib/i18n/client";

export function InvoiceActions({
  invoiceId,
  invoiceNo,
  publicToken,
  customerPhone,
  vehicleReg,
  vehicleDesc,
  totalPaisa,
  paidPaisa,
  voided,
  canVoid,
}: {
  invoiceId: string;
  invoiceNo: string;
  publicToken: string;
  customerPhone: string;
  vehicleReg: string;
  vehicleDesc: string;
  totalPaisa: number;
  paidPaisa: number;
  voided: boolean;
  canVoid: boolean;
}) {
  const t = useT();
  const router = useRouter();
  const [sharing, setSharing] = useState(false);
  const [voidOpen, setVoidOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [voidError, setVoidError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  /**
   * wa.me links carry text only — they cannot attach a file. Where the
   * browser supports sharing files (Android, modern iOS) we hand WhatsApp
   * the actual PDF; everywhere else we fall back to a message with the
   * public link in it.
   */
  async function sendOnWhatsApp() {
    const publicUrl = `${window.location.origin}/api/invoice/${publicToken}`;
    const text = whatsappMessage({
      invoiceNo,
      vehicleReg,
      vehicleDesc,
      totalPaisa,
      paidPaisa,
      publicUrl,
      workshopName: WORKSHOP_NAME,
      workshopPhone: WORKSHOP_PHONE,
    });

    setSharing(true);
    try {
      const canShareFiles =
        typeof navigator !== "undefined" &&
        typeof navigator.canShare === "function" &&
        typeof navigator.share === "function";

      if (canShareFiles) {
        const response = await fetch(`/api/invoice/${publicToken}/pdf`);
        if (response.ok) {
          const blob = await response.blob();
          const file = new File([blob], `${invoiceNo}.pdf`, {
            type: "application/pdf",
          });

          if (navigator.canShare({ files: [file] })) {
            await navigator.share({ files: [file], title: invoiceNo, text });
            return;
          }
        }
      }

      // Fallback: the number must be 923224188020 — no plus, no spaces, or
      // the link silently fails to open a chat.
      const number = toWhatsAppNumber(customerPhone);
      window.open(
        `https://wa.me/${number}?text=${encodeURIComponent(text)}`,
        "_blank",
        "noopener,noreferrer",
      );
    } catch (err) {
      // The user dismissing the share sheet is not an error.
      if ((err as Error)?.name !== "AbortError") {
        toast.error(t("Could not open WhatsApp"));
      }
    } finally {
      setSharing(false);
    }
  }

  function confirmVoid() {
    setVoidError(null);
    startTransition(async () => {
      const fd = new FormData();
      fd.set("invoiceId", invoiceId);
      fd.set("reason", reason);

      const result = await voidInvoice(fd);
      if (!result.ok) {
        setVoidError(t(result.error));
        return;
      }
      setVoidOpen(false);
      toast.success(t("{0} voided", invoiceNo));
      router.refresh();
    });
  }

  return (
    <>
      <Button type="button" onClick={sendOnWhatsApp} disabled={sharing}>
        <MessageCircle className="size-4" aria-hidden />
        {sharing ? t("Preparing…") : t("Send on WhatsApp")}
      </Button>

      {canVoid && !voided ? (
        <Button
          type="button"
          variant="destructive"
          onClick={() => setVoidOpen(true)}
        >
          <Ban className="size-4" aria-hidden />
          {t("Void")}
        </Button>
      ) : null}

      <Dialog open={voidOpen} onOpenChange={setVoidOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t("Void {0}?", invoiceNo)}</DialogTitle>
            <DialogDescription>
              {t("The invoice stays visible and keeps its number — hiding it would make the numbering look tampered with. It drops out of receivables and can no longer take payments. To correct a mistake, void this and issue a new invoice.")}
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-2">
            <Label htmlFor="void-reason">{t("Reason")}</Label>
            <Textarea
              id="void-reason"
              rows={3}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder={t("Wrong vehicle on the job card")}
              autoFocus
            />
            {voidError ? (
              <p role="alert" className="text-sm text-destructive">
                {t(voidError)}
              </p>
            ) : null}
          </div>

          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => setVoidOpen(false)}>
              {t("Keep it")}
            </Button>
            <Button
              type="button"
              variant="destructive"
              onClick={confirmVoid}
              disabled={pending}
            >
              {pending ? t("Voiding…") : t("Void invoice")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
