import type { Metadata, Viewport } from "next";
import { Anton, Barlow, Barlow_Semi_Condensed, Geist_Mono, Noto_Nastaliq_Urdu } from "next/font/google";

import { Toaster } from "@/components/ui/sonner";
import { LocaleProvider } from "@/lib/i18n/client";
import { dirFor } from "@/lib/i18n/config";
import { getLocale, getMessages } from "@/lib/i18n/server";
import { WORKSHOP_LOCATION, WORKSHOP_NAME } from "@/lib/navigation";

import "./globals.css";

/**
 * The workshop's existing brand, taken from the standee artwork and the NFC
 * landing page: Anton for the wordmark, Barlow for everything you read,
 * Barlow Semi Condensed for the letterspaced eyebrow line.
 */
const barlow = Barlow({
  variable: "--font-sans",
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
});

const anton = Anton({
  variable: "--font-display",
  subsets: ["latin"],
  weight: "400",
});

const barlowCondensed = Barlow_Semi_Condensed({
  variable: "--font-condensed",
  subsets: ["latin"],
  weight: ["500", "600"],
});

const geistMono = Geist_Mono({
  variable: "--font-mono",
  subsets: ["latin"],
});

/** Not preloaded: English users never download it. */
const urdu = Noto_Nastaliq_Urdu({
  variable: "--font-urdu",
  subsets: ["arabic"],
  weight: ["400", "500", "600", "700"],
  preload: false,
  display: "swap",
});

export const metadata: Metadata = {
  title: {
    default: WORKSHOP_NAME,
    template: `%s · ${WORKSHOP_NAME}`,
  },
  description: `Workshop management for ${WORKSHOP_NAME} Car Workshop, ${WORKSHOP_LOCATION}.`,
  // iPhone ignores most of manifest.ts; this is what makes "Add to Home
  // Screen" there open full screen with the workshop's name under the icon.
  appleWebApp: {
    capable: true,
    title: WORKSHOP_NAME,
    // "default" keeps the page below the status bar. black-translucent would
    // slide the sticky header underneath the clock.
    statusBarStyle: "default",
  },
};

export const viewport: Viewport = {
  themeColor: "#0e213e",
  width: "device-width",
  initialScale: 1,
  // Lets the installed app draw under the notch; the shell pads with
  // env(safe-area-inset-*) so nothing ends up behind it.
  viewportFit: "cover",
};

export default async function RootLayout({ children }: LayoutProps<"/">) {
  const [locale, messages] = await Promise.all([getLocale(), getMessages()]);
  const dir = dirFor(locale);

  return (
    <html
      lang={locale}
      dir={dir}
      className={`${barlow.variable} ${anton.variable} ${barlowCondensed.variable} ${geistMono.variable} ${urdu.variable} h-full antialiased`}
    >
      <body className="flex min-h-full flex-col">
        <LocaleProvider locale={locale} messages={messages}>
          {children}
          <Toaster position="top-center" dir={dir} />
        </LocaleProvider>
      </body>
    </html>
  );
}
