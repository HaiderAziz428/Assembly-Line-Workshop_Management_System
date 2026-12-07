import type { MetadataRoute } from "next";

import { WORKSHOP_NAME, WORKSHOP_TAGLINE } from "@/lib/workshop";

/**
 * Lets staff "Add to Home Screen": the app gets its own icon and opens full
 * screen, without the browser's address bar eating a fifth of a phone.
 *
 * Served at /manifest.webmanifest. proxy.ts must let it through signed-out —
 * the browser fetches it without the session cookie, and a redirect to the
 * login page here silently makes the app uninstallable.
 *
 * start_url is "/" so each role lands on its own home (app/page.tsx sends
 * admins to the dashboard and workers to the job board).
 */
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: `${WORKSHOP_NAME} — ${WORKSHOP_TAGLINE}`,
    short_name: WORKSHOP_NAME,
    description: `Job cards, invoices and stock for ${WORKSHOP_NAME}.`,
    start_url: "/",
    scope: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: "#0e213e",
    theme_color: "#0e213e",
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      {
        src: "/icons/icon-maskable-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
    ],
  };
}
