"use client";

import { KeyRound, Power } from "lucide-react";
import { useRouter } from "next/navigation";
import { useRef, useState, useTransition } from "react";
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
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  createEmployee,
  resetEmployeePassword,
  setEmployeeActive,
  type StaffRow,
} from "@/lib/actions/staff";
import { ROLE_LABEL } from "@/lib/permissions";
import { cn } from "@/lib/utils";
import { useT } from "@/lib/i18n/client";

export function AddEmployeeForm() {
  const t = useT();
  const router = useRouter();
  const formRef = useRef<HTMLFormElement>(null);
  const [pending, startTransition] = useTransition();
  const [errors, setErrors] = useState<Record<string, string>>({});

  function onSubmit(formData: FormData) {
    startTransition(async () => {
      const result = await createEmployee(formData);
      if (!result.ok) {
        setErrors(result.fieldErrors ?? {});
        toast.error(t(result.error));
        return;
      }
      setErrors({});
      formRef.current?.reset();
      toast.success(t("Employee added. They can sign in now."));
      router.refresh();
    });
  }

  return (
    <form ref={formRef} action={onSubmit} className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={t("Name")} name="name" error={errors.name} autoComplete="off" />
        <Field
          label={t("Email (used to sign in)")}
          name="email"
          type="email"
          inputMode="email"
          autoComplete="off"
          error={errors.email}
          help={t("It does not need to be a real inbox. The app never emails it.")}
        />
      </div>
      <Field
        label={t("Password")}
        name="password"
        type="password"
        autoComplete="new-password"
        minLength={10}
        error={errors.password}
        help={t("At least 10 characters. Give it to them in person.")}
        className="sm:max-w-sm"
      />
      <Button type="submit" size="lg" className="h-11" disabled={pending}>
        {pending ? t("Adding…") : t("Add employee")}
      </Button>
    </form>
  );
}

function Field({
  label,
  name,
  error,
  help,
  className,
  ...input
}: {
  label: string;
  name: string;
  error?: string;
  help?: string;
  className?: string;
} & React.ComponentProps<"input">) {
  const t = useT();
  const helpId = help ? `${name}-help` : undefined;
  return (
    <div className={cn("space-y-2", className)}>
      <Label htmlFor={name}>{label}</Label>
      <Input
        id={name}
        name={name}
        required
        className="h-11"
        aria-describedby={helpId}
        aria-invalid={Boolean(error) || undefined}
        {...input}
      />
      {help ? (
        <p id={helpId} className="text-xs text-muted-foreground">
          {help}
        </p>
      ) : null}
      {error ? (
        <p role="alert" className="text-sm text-destructive">
          {t(error)}
        </p>
      ) : null}
    </div>
  );
}

export function StaffList({ staff }: { staff: StaffRow[] }) {
  return (
    <ul className="divide-y divide-border">
      {staff.map((person) => (
        <StaffListRow key={person.id} person={person} />
      ))}
    </ul>
  );
}

function StaffListRow({ person }: { person: StaffRow }) {
  const t = useT();
  const router = useRouter();
  const [dialog, setDialog] = useState<"reset" | "power" | null>(null);
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const isEmployee = person.role === "employee";

  function close() {
    setDialog(null);
    setPassword("");
    setError(null);
  }

  function submitReset() {
    setError(null);
    startTransition(async () => {
      const fd = new FormData();
      fd.set("id", person.id);
      fd.set("password", password);
      const result = await resetEmployeePassword(fd);
      if (!result.ok) {
        setError(t(result.error));
        return;
      }
      close();
      toast.success(t("New password set for {0}", person.name));
      router.refresh();
    });
  }

  function submitPower() {
    setError(null);
    startTransition(async () => {
      const fd = new FormData();
      fd.set("id", person.id);
      fd.set("active", String(!person.active));
      const result = await setEmployeeActive(fd);
      if (!result.ok) {
        setError(t(result.error));
        return;
      }
      close();
      toast.success(
        person.active ? t("{0} can no longer sign in", person.name) : t("{0} can sign in again", person.name),
      );
      router.refresh();
    });
  }

  return (
    <li className="flex flex-wrap items-center gap-x-4 gap-y-3 px-4 py-3">
      <div className="min-w-0 flex-1 basis-48">
        <p className="truncate font-medium">{person.name}</p>
        <p className="truncate text-sm text-muted-foreground">{person.email}</p>
      </div>

      <span className="rounded bg-muted px-2 py-0.5 text-xs font-medium">
        {t(ROLE_LABEL[person.role]) ?? person.role}
      </span>
      {!person.active ? (
        <span className="rounded bg-destructive/10 px-2 py-0.5 text-xs font-medium text-destructive">
          {t("Switched off")}
        </span>
      ) : null}

      {isEmployee ? (
        <div className="flex gap-2">
          {person.active ? (
            <Button
              type="button"
              variant="outline"
              className="h-11"
              onClick={() => setDialog("reset")}
            >
              <KeyRound className="size-4" aria-hidden />
              {t("New password")}
            </Button>
          ) : null}
          <Button
            type="button"
            variant={person.active ? "ghost" : "outline"}
            className="h-11"
            onClick={() => setDialog("power")}
          >
            <Power className="size-4" aria-hidden />
            {person.active ? t("Switch off") : t("Turn back on")}
          </Button>
        </div>
      ) : null}

      <Dialog open={dialog === "reset"} onOpenChange={(o) => !o && close()}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>{t("New password for {0}", person.name)}</DialogTitle>
            <DialogDescription>
              {t("They will be signed out everywhere and need this password next.")}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            <Label htmlFor={`reset-${person.id}`}>{t("New password")}</Label>
            <Input
              id={`reset-${person.id}`}
              type="password"
              autoComplete="new-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="h-11"
            />
            <p className="text-xs text-muted-foreground">{t("At least 10 characters.")}</p>
            {error ? (
              <p role="alert" className="text-sm text-destructive">
                {t(error)}
              </p>
            ) : null}
          </div>
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={close}>
              {t("Cancel")}
            </Button>
            <Button type="button" onClick={submitReset} disabled={pending}>
              {pending ? t("Saving…") : t("Set password")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={dialog === "power"} onOpenChange={(o) => !o && close()}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>
              {person.active ? t("Switch off {0}?", person.name) : t("Turn {0} back on?", person.name)}
            </DialogTitle>
            <DialogDescription>
              {person.active ? t("They are signed out immediately. Their job cards and history stay.") : t("They can sign in again with their existing password.")}
            </DialogDescription>
          </DialogHeader>
          {error ? (
            <p role="alert" className="text-sm text-destructive">
              {t(error)}
            </p>
          ) : null}
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={close}>
              {t("Cancel")}
            </Button>
            <Button
              type="button"
              variant={person.active ? "destructive" : "default"}
              onClick={submitPower}
              disabled={pending}
            >
              {pending ? t("Saving…") : person.active ? t("Switch off") : t("Turn back on")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </li>
  );
}
