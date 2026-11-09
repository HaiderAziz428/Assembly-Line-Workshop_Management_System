import { cookies } from "next/headers";
import { cache } from "react";

import {
  createTranslate,
  LOCALE_COOKIE,
  parseLocale,
  type Locale,
  type Messages,
  type Translate,
} from "@/lib/i18n/config";
import { ur } from "@/lib/i18n/ur";

export const getLocale = cache(async (): Promise<Locale> => {
  const store = await cookies();
  return parseLocale(store.get(LOCALE_COOKIE)?.value);
});

/** The dictionary for the browser. English needs none, so it ships none. */
export const getMessages = async (): Promise<Messages | null> =>
  (await getLocale()) === "ur" ? ur : null;

export const getT = cache(
  async (): Promise<Translate> => createTranslate(await getMessages()),
);
