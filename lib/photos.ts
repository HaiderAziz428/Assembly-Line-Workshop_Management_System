import type { PhotoKind } from "@/lib/db/schema";

/**
 * Intake photos — the rules, shared by the browser and the server.
 *
 * The compression itself is in components/domain/photo-uploader.tsx
 * because it needs a canvas; the numbers it works to live here so the
 * upload route can enforce the same ones. A client-side limit is a
 * courtesy, not a control.
 */

/** Long edge, in pixels. Enough to read a scratch, small enough to send. */
export const MAX_EDGE_PX = 1600;

/** JPEG quality. 80 is where the artefacts stop being visible on paintwork. */
export const JPEG_QUALITY = 0.8;

/**
 * Per file, AFTER compression. A 1600px JPEG at quality 80 is around
 * 300–500KB, so anything near this is a photo that did not compress —
 * usually because the browser could not decode it.
 */
export const MAX_BYTES = 5 * 1024 * 1024;

/**
 * Per job card. Four angles at intake plus a few details is the honest
 * use; beyond that it is somebody using the workshop system as a photo
 * album, and the workshop is paying for the storage.
 */
export const MAX_PHOTOS_PER_JOB = 8;

export const ACCEPTED_TYPES = ["image/jpeg", "image/png", "image/webp"] as const;

export const PHOTO_KIND_LABEL: Record<PhotoKind, string> = {
  intake: "At intake",
  delivery: "At delivery",
  damage: "Damage",
  other: "Other",
};

/**
 * Suggested at intake, never enforced. A car dropped off in the rain at
 * closing time gets one photo, and refusing to save it would mean no
 * photo at all.
 */
export const SUGGESTED_ANGLES = [
  "Front",
  "Rear",
  "Driver side",
  "Passenger side",
] as const;

/** Width and height after fitting the long edge to MAX_EDGE_PX. */
export function fitTo(
  width: number,
  height: number,
  maxEdge = MAX_EDGE_PX,
): { width: number; height: number } {
  const longest = Math.max(width, height);
  // Never scale up: a 640px dashcam still should stay 640px rather than
  // being blown up to 1600 and quadrupling in size for no detail.
  if (longest <= maxEdge) return { width, height };

  const scale = maxEdge / longest;
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}

export function isAcceptedType(type: string): boolean {
  return (ACCEPTED_TYPES as readonly string[]).includes(type);
}

/** "412 KB" — for the caption under a thumbnail. */
export function formatBytes(bytes: number | null): string {
  if (bytes === null) return "";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
