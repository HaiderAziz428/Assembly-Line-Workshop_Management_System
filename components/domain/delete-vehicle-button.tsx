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
import { softDeleteVehicle } from "@/lib/actions/vehicles";
import { useT } from "@/lib/i18n/client";

export function DeleteVehicleButton({
  id,
  registration,
}: {
  id: string;
  registration: string;
}) {
  const t = useT();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();

  function onConfirm() {
    startTransition(async () => {
      const result = await softDeleteVehicle(id);
      if (!result.ok) {
        toast.error(t(result.error));
        return;
      }
      setOpen(false);
      toast.success(t("{0} removed", registration));
      router.push("/customers");
    });
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger
        render={
          <Button variant="destructive" size="lg" className="h-11">
            <Trash2 className="size-4" aria-hidden />
            {t("Remove vehicle")}
          </Button>
        }
      />
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t("Remove {0}?", registration)}</DialogTitle>
          <DialogDescription>
            {t("It disappears from lists and search, and its registration becomes free to use again. Nothing is deleted from the database.")}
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
