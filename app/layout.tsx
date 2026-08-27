import type { Metadata, Viewport } from "next";
import { Anton, Barlow, Barlow_Semi_Condensed, Geist_Mono } from "next/font/google";

import { Toaster } from "@/components/ui/sonner";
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

export const metadata: Metadata = {
  title: {
    default: WORKSHOP_NAME,
    template: `%s · ${WORKSHOP_NAME}`,
  },
  description: `Workshop management for ${WORKSHOP_NAME} Car Workshop, ${WORKSHOP_LOCATION}.`,
};

export const viewport: Viewport = {
  themeColor: "#0e213e",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${barlow.variable} ${anton.variable} ${barlowCondensed.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="flex min-h-full flex-col">
        {children}
        <Toaster position="top-center" />
      </body>
    </html>
  );
}
