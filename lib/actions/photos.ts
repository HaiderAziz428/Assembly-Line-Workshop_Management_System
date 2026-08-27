"use server";

import { and, asc, eq, isNull, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";

import type { ActionResult } from "@/lib/actions/customers";
import { DESTRUCTIVE_ROLES, getCurrentUser, requireUser } from "@/lib/auth-guard";
import { db } from "@/lib/db";
import {
  job_cards,
  PHOTO_KINDS,
  vehicle_photos,
  type VehiclePhoto,
} from "@/lib/db/schema";
import {
  isAcceptedType,
  MAX_BYTES,
  MAX_PHOTOS_PER_JOB,
} from "@/lib/photos";
import { deletePhoto, putPhoto } from "@/lib/storage";

const uploadSchema = z.object({
  jobCardId: z.uuid("Not a valid job card"),
  kind: z.enum(PHOTO_KINDS).default("intake"),
  caption: z.string().trim().max(200).optional(),
});

export async function listJobPhotos(
  jobCardId: string,
): Promise<VehiclePhoto[]> {
  await getCurrentUser();

  return db
    .select()
    .from(vehicle_photos)
    .where(eq(vehicle_photos.jobCardId, jobCardId))
    .orderBy(asc(vehicle_photos.createdAt));
}

/**
 * Save one already-compressed photo.
 *
 * The browser resizes to 1600px and re-encodes at quality 80 before this
 * is called — a phone camera produces 6MB and the workshop is on mobile
 * data. The size and type limits are re-checked here anyway, because a
 * client-side limit is a courtesy and not a control.
 */
export async function uploadJobPhoto(
  formData: FormData,
): Promise<ActionResult<{ id: string; url: string; bytes: number }>> {
  await getCurrentUser();

  const parsed = uploadSchema.safeParse({
    jobCardId: formData.get("jobCardId"),
    kind: formData.get("kind") ?? "intake",
    caption: formData.get("caption") ?? undefined,
  });
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Check the form" };
  }

  const file = formData.get("file");
  if (!(file instanceof File) || file.size === 0) {
    return { ok: false, error: "No photo was attached" };
  }
  if (!isAcceptedType(file.type)) {
    return { ok: false, error: "That is not an image file" };
  }
  if (file.size > MAX_BYTES) {
    return {
      ok: false,
      error: "That photo is still too large after compressing — try again",
    };
  }

  const [job] = await db
    .select({ id: job_cards.id, vehicleId: job_cards.vehicleId })
    .from(job_cards)
    .where(and(eq(job_cards.id, parsed.data.jobCardId), isNull(job_cards.deletedAt)))
    .limit(1);

  if (!job) return { ok: false, error: "That job card no longer exists" };

  const [countRow] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(vehicle_photos)
    .where(eq(vehicle_photos.jobCardId, job.id));

  if (Number(countRow?.count ?? 0) >= MAX_PHOTOS_PER_JOB) {
    return {
      ok: false,
      error: `A job card holds ${MAX_PHOTOS_PER_JOB} photos. Delete one to add another.`,
    };
  }

  const stored = await putPhoto({
    jobCardId: job.id,
    data: new Uint8Array(await file.arrayBuffer()),
    contentType: file.type === "image/png" ? "image/png" : "image/jpeg",
  });

  const [row] = await db
    .insert(vehicle_photos)
    .values({
      jobCardId: job.id,
      vehicleId: job.vehicleId,
      url: stored.url,
      storageKey: stored.key,
      kind: parsed.data.kind,
      caption: parsed.data.caption ?? null,
      bytes: stored.bytes,
    })
    .returning({ id: vehicle_photos.id });

  if (!row) {
    // The blob is already written; leaving it would be a file nothing
    // points at and nothing will ever clean up.
    await deletePhoto(stored.key);
    return { ok: false, error: "Could not save that photo" };
  }

  revalidatePath(`/jobs/${job.id}`);
  return { ok: true, data: { id: row.id, url: stored.url, bytes: stored.bytes } };
}

/**
 * Deleting a photo is destructive and unrecoverable — the whole point of
 * these is to be evidence in an argument, so removing one is owner-only.
 */
export async function deleteJobPhoto(id: string): Promise<ActionResult> {
  await requireUser(DESTRUCTIVE_ROLES);

  const [row] = await db
    .select({
      id: vehicle_photos.id,
      jobCardId: vehicle_photos.jobCardId,
      storageKey: vehicle_photos.storageKey,
    })
    .from(vehicle_photos)
    .where(eq(vehicle_photos.id, id))
    .limit(1);

  if (!row) return { ok: false, error: "That photo has already gone" };

  await db.delete(vehicle_photos).where(eq(vehicle_photos.id, id));
  await deletePhoto(row.storageKey);

  revalidatePath(`/jobs/${row.jobCardId}`);
  return { ok: true, data: undefined };
}
