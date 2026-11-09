"use client";

import { Plus, Trash2 } from "lucide-react";
import { useState, useTransition } from "react";
import { toast } from "sonner";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { deleteReminderRule, saveReminderRule } from "@/lib/actions/settings";
import { REMINDER_TYPES, type ReminderRule } from "@/lib/db/schema";
import { describeInterval, REMINDER_TYPE_LABEL } from "@/lib/reminders";
import { useT } from "@/lib/i18n/client";

/**
 * The rules that decide what a delivered job puts in the reminder list.
 *
 * Editable rather than hardcoded because the workshop knows its own
 * intervals: the manufacturer's 10,000 km air filter is optimistic in
 * Multan, and changing that should not need a deploy.
 */
export function ReminderRulesEditor({ rules }: { rules: ReminderRule[] }) {
  const t = useT();
  const [pending, startTransition] = useTransition();
  const [adding, setAdding] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  function save(formData: FormData, isNew: boolean) {
    startTransition(async () => {
      const result = await saveReminderRule(formData);
      if (!result.ok) {
        setFieldErrors(result.fieldErrors ?? {});
        toast.error(t(result.error));
        return;
      }
      setFieldErrors({});
      if (isNew) setAdding(false);
      toast.success(isNew ? t("Rule added") : t("Rule saved"));
    });
  }

  function remove(rule: ReminderRule) {
    startTransition(async () => {
      const result = await deleteReminderRule(rule.id);
      if (!result.ok) {
        toast.error(t(result.error));
        return;
      }
      toast.success(t("Removed the \"{0}\" rule", t(rule.label)));
    });
  }

  return (
    <div className="space-y-4">
      <ul className="space-y-3">
        {rules.map((rule) => (
          <li key={rule.id} className="rounded-lg border p-4">
            <form action={(fd) => save(fd, false)} className="space-y-3">
              <input type="hidden" name="id" value={rule.id} />

              <div className="flex flex-wrap items-center gap-2">
                <Badge variant="secondary">{t(REMINDER_TYPE_LABEL[rule.type])}</Badge>
                <span className="text-sm text-muted-foreground">
                  {describeInterval(rule.intervalKm, rule.intervalMonths)}
                </span>
                {rule.active === "no" ? (
                  <Badge variant="outline">{t("Off — raises nothing")}</Badge>
                ) : null}
              </div>

              <RuleFields rule={rule} fieldErrors={fieldErrors} />

              <div className="flex gap-2">
                <Button type="submit" size="sm" variant="outline" disabled={pending}>
                  {t("Save")}
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  className="text-destructive"
                  disabled={pending}
                  onClick={() => remove(rule)}
                >
                  <Trash2 className="size-4" aria-hidden="true" />
                  {t("Remove")}
                </Button>
              </div>
            </form>
          </li>
        ))}
      </ul>

      {rules.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          {t("No rules. Delivering a job will not offer any reminders until you add one.")}
        </p>
      ) : null}

      {adding ? (
        <form
          action={(fd) => save(fd, true)}
          className="space-y-3 rounded-lg border border-dashed p-4"
        >
          <RuleFields fieldErrors={fieldErrors} />
          <div className="flex gap-2">
            <Button type="submit" size="sm" disabled={pending}>
              {pending ? t("Adding…") : t("Add rule")}
            </Button>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              onClick={() => setAdding(false)}
            >
              {t("Cancel")}
            </Button>
          </div>
        </form>
      ) : (
        <Button
          type="button"
          variant="outline"
          size="lg"
          className="h-11"
          onClick={() => setAdding(true)}
        >
          <Plus className="size-4" aria-hidden="true" />
          {t("Add rule")}
        </Button>
      )}
    </div>
  );
}

function RuleFields({
  rule,
  fieldErrors,
}: {
  rule?: ReminderRule;
  fieldErrors: Record<string, string>;
}) {
  const t = useT();
  // Ids must be unique across every rule form on the page, or a label would
  // focus the first rule's input whichever row was clicked.
  const uid = rule?.id ?? "new";

  return (
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
      <div className="space-y-1.5">
        <Label htmlFor={`matchText-${uid}`} className="text-xs">
          {t("When a job mentions")}
        </Label>
        <Input
          id={`matchText-${uid}`}
          name="matchText"
          required
          maxLength={40}
          className="h-10"
          placeholder={t("oil")}
          defaultValue={rule?.matchText ?? ""}
          aria-invalid={Boolean(fieldErrors.matchText) || undefined}
        />
      </div>

      <div className="space-y-1.5">
        <Label htmlFor={`label-${uid}`} className="text-xs">
          {t("Remind about")}
        </Label>
        <Input
          id={`label-${uid}`}
          name="label"
          required
          maxLength={80}
          className="h-10"
          placeholder={t("Engine oil change")}
          defaultValue={rule?.label ?? ""}
        />
      </div>

      <div className="space-y-1.5">
        <Label htmlFor={`intervalKm-${uid}`} className="text-xs">
          {t("After km")}
        </Label>
        <Input
          id={`intervalKm-${uid}`}
          name="intervalKm"
          inputMode="numeric"
          className="h-10 text-end tabular-nums"
          placeholder="5000"
          defaultValue={rule?.intervalKm ?? ""}
          aria-invalid={Boolean(fieldErrors.intervalKm) || undefined}
        />
      </div>

      <div className="space-y-1.5">
        <Label htmlFor={`intervalMonths-${uid}`} className="text-xs">
          {t("Or months")}
        </Label>
        <Input
          id={`intervalMonths-${uid}`}
          name="intervalMonths"
          inputMode="numeric"
          className="h-10 text-end tabular-nums"
          placeholder="6"
          defaultValue={rule?.intervalMonths ?? ""}
          aria-invalid={Boolean(fieldErrors.intervalMonths) || undefined}
        />
      </div>

      <div className="space-y-1.5">
        <Label htmlFor={`type-${uid}`} className="text-xs">
          {t("Type")}
        </Label>
        <select
          id={`type-${uid}`}
          name="type"
          defaultValue={rule?.type ?? "service"}
          className="h-10 w-full rounded-lg border border-input bg-background px-3 text-sm transition-colors outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
        >
          {REMINDER_TYPES.map((type) => (
            <option key={type} value={type}>
              {t(REMINDER_TYPE_LABEL[type])}
            </option>
          ))}
        </select>
      </div>

      <div className="space-y-1.5 sm:col-span-2 lg:col-span-5">
        <Label htmlFor={`active-${uid}`} className="text-xs">
          {t("Status")}
        </Label>
        <select
          id={`active-${uid}`}
          name="active"
          defaultValue={rule?.active ?? "yes"}
          className="h-10 w-full max-w-xs rounded-lg border border-input bg-background px-3 text-sm transition-colors outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
        >
          <option value="yes">{t("On — offer this on delivery")}</option>
          <option value="no">{t("Off — keep the rule, raise nothing")}</option>
        </select>
      </div>

      {fieldErrors.intervalKm ? (
        <p role="alert" className="text-sm text-destructive lg:col-span-5">
          {t(fieldErrors.intervalKm)}
        </p>
      ) : null}
    </div>
  );
}
