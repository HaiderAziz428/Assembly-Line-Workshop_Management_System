"use client";

import { useRef, useState, useTransition } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { changePassword } from "@/lib/actions/settings";
import { useT } from "@/lib/i18n/client";

export function ChangePasswordForm() {
  const t = useT();
  const formRef = useRef<HTMLFormElement>(null);
  const [pending, startTransition] = useTransition();
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  function onSubmit(formData: FormData) {
    startTransition(async () => {
      const result = await changePassword(formData);
      if (!result.ok) {
        setFieldErrors(result.fieldErrors ?? {});
        toast.error(t(result.error));
        return;
      }
      setFieldErrors({});
      // Clearing by hand: React resets an uncontrolled form only when the
      // action settles successfully through its own submit path, and a
      // password left sitting in the box on a counter PC is the whole
      // problem this screen exists to fix.
      formRef.current?.reset();
      toast.success(t("Password changed"));
    });
  }

  return (
    <form ref={formRef} action={onSubmit} className="space-y-5">
      <div className="space-y-2">
        <Label htmlFor="currentPassword">{t("Current password")}</Label>
        <Input
          id="currentPassword"
          name="currentPassword"
          type="password"
          autoComplete="current-password"
          required
          className="h-11 max-w-sm"
          aria-invalid={Boolean(fieldErrors.currentPassword) || undefined}
        />
        {fieldErrors.currentPassword ? (
          <p role="alert" className="text-sm text-destructive">
            {t(fieldErrors.currentPassword)}
          </p>
        ) : null}
      </div>

      <div className="grid gap-5 sm:grid-cols-2">
        <div className="space-y-2">
          <Label htmlFor="newPassword">{t("New password")}</Label>
          <Input
            id="newPassword"
            name="newPassword"
            type="password"
            autoComplete="new-password"
            required
            minLength={10}
            className="h-11"
            aria-describedby="newPassword-help"
            aria-invalid={Boolean(fieldErrors.newPassword) || undefined}
          />
          <p id="newPassword-help" className="text-xs text-muted-foreground">
            {t("At least 10 characters.")}
          </p>
          {fieldErrors.newPassword ? (
            <p role="alert" className="text-sm text-destructive">
              {t(fieldErrors.newPassword)}
            </p>
          ) : null}
        </div>

        <div className="space-y-2">
          <Label htmlFor="confirmPassword">{t("Repeat new password")}</Label>
          <Input
            id="confirmPassword"
            name="confirmPassword"
            type="password"
            autoComplete="new-password"
            required
            className="h-11"
            aria-invalid={Boolean(fieldErrors.confirmPassword) || undefined}
          />
          {fieldErrors.confirmPassword ? (
            <p role="alert" className="text-sm text-destructive">
              {t(fieldErrors.confirmPassword)}
            </p>
          ) : null}
        </div>
      </div>

      <p className="text-xs text-muted-foreground">
        {t("Changing it signs you out on every other phone and computer. You stay signed in here.")}
      </p>

      <Button type="submit" size="lg" className="h-11" disabled={pending}>
        {pending ? t("Changing…") : t("Change password")}
      </Button>
    </form>
  );
}
