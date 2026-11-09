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
import { softDeleteExpense } from "@/lib/actions/expenses";
import { useT } from "@/lib/i18n/client";

export function DeleteExpenseButton({
  id,
  description,
}: {
  id: string;
  description: string;
}) {
  const t = useT();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();

  function onConfirm() {
    startTransition(async () => {
      const result = await softDeleteExpense(id);
      if (!result.ok) {
        toast.error(t(result.error));
        return;
      }
      setOpen(false);
      toast.success(t("Expense removed"));
      router.push("/expenses");
    });
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger
        render={
          <Button variant="destructive" size="lg" className="h-11">
            <Trash2 className="size-4" aria-hidden />
            {t("Remove expense")}
          </Button>
        }
      />
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t("Remove this expense?")}</DialogTitle>
          <DialogDescription>
            {t("{0} disappears from the list and stops counting against profit. The row stays in the database.", description)}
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
