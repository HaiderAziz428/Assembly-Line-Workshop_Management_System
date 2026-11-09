"use client";

import { createContext, useContext, useMemo } from "react";

import {
  createTranslate,
  DEFAULT_LOCALE,
  type Locale,
  type Messages,
  type Translate,
} from "@/lib/i18n/config";

type LocaleContextValue = { locale: Locale; t: Translate };

const LocaleContext = createContext<LocaleContextValue>({
  locale: DEFAULT_LOCALE,
  t: createTranslate(null),
});

export function LocaleProvider({
  locale,
  messages,
  children,
}: {
  locale: Locale;
  messages: Messages | null;
  children: React.ReactNode;
}) {
  const value = useMemo(
    () => ({ locale, t: createTranslate(messages) }),
    [locale, messages],
  );
  return <LocaleContext value={value}>{children}</LocaleContext>;
}

export const useT = (): Translate => useContext(LocaleContext).t;
export const useLocale = (): Locale => useContext(LocaleContext).locale;
