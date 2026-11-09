"use client";

import { Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { softDeleteCustomer } from "@/lib/actions/customers";
import { useT } from "@/lib/i18n/client";

export function DeleteCustomerButton({
  id,
  name,
  vehicleCount,
}: {
  id: string;
  name: string;
  vehicleCount: number;
}) {
  const t = useT();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();

  function onConfirm() {
    startTransition(async () => {
      const result = await softDeleteCustomer(id);
      if (!result.ok) {
        toast.error(t(result.error));
        return;
      }
      setOpen(false);
      toast.success(t("{0} removed", name));
      router.push("/customers");
    });
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger
        render={
          <Button variant="destructive" size="lg" className="h-11">
            <Trash2 className="size-4" aria-hidden />
            {t("Remove customer")}
          </Button>
        }
      />
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t("Remove {0}?", name)}</DialogTitle>
          <DialogDescription>
            {t("They disappear from lists and search.{0} Their phone number becomes free for a new customer.", vehicleCount > 0 ? t(" Their {0} {1} in the database, so nothing is lost.", vehicleCount, vehicleCount === 1 ? t("vehicle stays") : t("vehicles stay")) : "")}
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <DialogClose render={<Button variant="ghost">{t("Cancel")}</Button>} />
          <Button variant="destructive" onClick={onConfirm} disabled={pending}>
            {pending ? t("Removing…") : t("Remove")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
