import { eq } from "drizzle-orm";

import { getCurrentUser, UnauthenticatedError } from "@/lib/auth-guard";
import { db } from "@/lib/db";
import { vehicle_photos } from "@/lib/db/schema";
import { readLocalPhoto } from "@/lib/storage";

/**
 * Serves a locally stored intake photo.
 *
 * Only the local-disk driver reaches here; Vercel Blob hands out its own
 * URLs. It exists because photos are private and /public is not — a file
 * dropped in /public is world-readable to anyone who guesses the path,
 * and these are pictures of customers' cars with their plates showing.
 *
 * Two gates: signed in, and the key has to correspond to a row in
 * vehicle_photos. The second one means a stray file left in .uploads by a
 * failed write cannot be fetched at all.
 */
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(
  _request: Request,
  { params }: RouteContext<"/api/photos/[...key]">,
) {
  try {
    await getCurrentUser();
  } catch (error) {
    if (error instanceof UnauthenticatedError) {
      return new Response("Not found", { status: 404 });
    }
    throw error;
  }

  const { key } = await params;
  const storageKey = key.join("/");

  const [row] = await db
    .select({ id: vehicle_photos.id })
    .from(vehicle_photos)
    .where(eq(vehicle_photos.storageKey, storageKey))
    .limit(1);

  if (!row) return new Response("Not found", { status: 404 });

  const data = await readLocalPhoto(storageKey);
  if (!data) return new Response("Not found", { status: 404 });

  return new Response(new Uint8Array(data), {
    headers: {
      "Content-Type": storageKey.endsWith(".png") ? "image/png" : "image/jpeg",
      // Private, and never by a shared cache: the URL is stable but the
      // authorisation is per-request.
      "Cache-Control": "private, max-age=3600",
      "X-Robots-Tag": "noindex, nofollow",
    },
  });
}
