/**
 * English is the source language: the text in the code is the English text,
 * and it is also the lookup key into the Urdu dictionary. A string with no
 * Urdu entry shows in English rather than breaking the screen, and
 * `npm run audit:i18n` lists any that are missing.
 */
export const LOCALES = ["en", "ur"] as const;
export type Locale = (typeof LOCALES)[number];

export const DEFAULT_LOCALE: Locale = "en";

/** Remembered per device, so each worker's phone keeps its own choice. */
export const LOCALE_COOKIE = "locale";
export const LOCALE_COOKIE_MAX_AGE = 60 * 60 * 24 * 365;

export const parseLocale = (value: unknown): Locale =>
  value === "ur" ? "ur" : DEFAULT_LOCALE;

export const dirFor = (locale: Locale): "ltr" | "rtl" =>
  locale === "ur" ? "rtl" : "ltr";

export type Messages = Readonly<Record<string, string>>;

type Arg = string | number | null | undefined;

/** `t("Edit {0}", name)`. Urdu can move {0} wherever its word order needs. */
export type Translate = (text: string, ...args: Arg[]) => string;

export function createTranslate(messages: Messages | null): Translate {
  return (text, ...args) => {
    const template = messages?.[text] ?? text;
    if (args.length === 0) return template;
    return template.replace(/\{(\d+)\}/g, (_, i: string) =>
      String(args[Number(i)] ?? ""),
    );
  };
}
