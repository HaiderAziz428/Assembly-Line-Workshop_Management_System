"use client";

import { Camera, Loader2, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useRef, useState, useTransition } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { deleteJobPhoto, uploadJobPhoto } from "@/lib/actions/photos";
import type { PhotoKind, VehiclePhoto } from "@/lib/db/schema";
import {
  fitTo,
  formatBytes,
  JPEG_QUALITY,
  MAX_PHOTOS_PER_JOB,
  PHOTO_KIND_LABEL,
  SUGGESTED_ANGLES,
  isAcceptedType,
} from "@/lib/photos";
import { useT } from "@/lib/i18n/client";

/**
 * Photograph the car at drop-off.
 *
 * This settles "that scratch was already there", which every workshop
 * argues about and, without a photograph, usually loses.
 *
 * The compression is the point. A phone camera produces a 6MB file, the
 * workshop is on mobile data, and four of those at intake is 24MB before
 * a single car has been worked on. Resizing to 1600px and re-encoding at
 * quality 80 in the browser turns each into roughly 400KB, and a scratch
 * is still perfectly legible at that size.
 */
export function PhotoUploader({
  jobCardId,
  photos,
  canDelete,
}: {
  jobCardId: string;
  photos: VehiclePhoto[];
  /** Deleting evidence is owner-only; the button is hidden otherwise. */
  canDelete: boolean;
}) {
  const t = useT();
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const [viewing, setViewing] = useState<VehiclePhoto | null>(null);
  const [kind, setKind] = useState<PhotoKind>("intake");

  const full = photos.length >= MAX_PHOTOS_PER_JOB;

  /**
   * Resize and re-encode in a canvas.
   *
   * createImageBitmap over an <img> with an object URL: it decodes off the
   * main thread, so picking four photos does not freeze the phone, and it
   * honours the EXIF orientation flag — without that a portrait photo from
   * a phone arrives on its side.
   */
  async function compress(file: File): Promise<File> {
    const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
    const { width, height } = fitTo(bitmap.width, bitmap.height);

    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;

    const context = canvas.getContext("2d");
    if (!context) {
      bitmap.close();
      // No canvas means no compression. Sending the original would be a
      // 6MB upload on mobile data, so stop and say why.
      throw new Error("This browser cannot resize photos");
    }

    context.drawImage(bitmap, 0, 0, width, height);
    bitmap.close();

    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, "image/jpeg", JPEG_QUALITY),
    );
    if (!blob) throw new Error("Could not compress that photo");

    return new File([blob], file.name.replace(/\.[^.]+$/, "") + ".jpg", {
      type: "image/jpeg",
    });
  }

  async function onPick(files: FileList | null) {
    if (!files || files.length === 0) return;

    const room = MAX_PHOTOS_PER_JOB - photos.length;
    const chosen = Array.from(files).slice(0, room);
    if (files.length > room) {
      toast.warning(t("Only {0} more will fit on this job card", room));
    }

    for (const file of chosen) {
      if (!isAcceptedType(file.type)) {
        toast.error(t("{0} is not an image", file.name));
        continue;
      }

      setBusy(file.name);
      try {
        const compressed = await compress(file);

        const fd = new FormData();
        fd.set("jobCardId", jobCardId);
        fd.set("kind", kind);
        fd.set("file", compressed);

        const result = await uploadJobPhoto(fd);
        if (!result.ok) {
          toast.error(t(result.error));
          continue;
        }
        toast.success(
          t("Saved — {0} became {1}", formatBytes(file.size), formatBytes(result.data.bytes)),
        );
      } catch (error) {
        toast.error(
          error instanceof Error ? t(error.message) : t("Could not add that photo"),
        );
      } finally {
        setBusy(null);
      }
    }

    if (inputRef.current) inputRef.current.value = "";
    router.refresh();
  }

  function remove(photo: VehiclePhoto) {
    startTransition(async () => {
      const result = await deleteJobPhoto(photo.id);
      if (!result.ok) {
        toast.error(t(result.error));
        return;
      }
      setViewing(null);
      toast.success(t("Photo deleted"));
      router.refresh();
    });
  }

  return (
    <div className="space-y-4">
      {photos.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          {t("No photos on this job card. Four at drop-off — {0} — is what settles an argument about a mark nobody remembers making.", SUGGESTED_ANGLES.join(", ").toLowerCase())}
        </p>
      ) : (
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {photos.map((photo) => (
            <li key={photo.id}>
              <button
                type="button"
                onClick={() => setViewing(photo)}
                className="block w-full overflow-hidden rounded-lg border text-start transition-colors hover:border-foreground/30 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
              >
                {/* Not next/image: these are private blobs served from a
                    route the optimiser cannot reach, and a 1600px JPEG is
                    already the right size. */}
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={photo.url}
                  alt={photo.caption ?? t("{0} photo", t(PHOTO_KIND_LABEL[photo.kind]))}
                  loading="lazy"
                  className="aspect-4/3 w-full bg-muted object-cover"
                />
                <span className="block px-2 py-1.5 text-[11px] text-muted-foreground">
                  {t(PHOTO_KIND_LABEL[photo.kind])}
                  {photo.bytes ? ` · ${formatBytes(photo.bytes)}` : ""}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}

      <div className="flex flex-wrap items-center gap-3">
        <label htmlFor="photo-kind" className="sr-only">
          {t("What these photos are of")}
        </label>
        <select
          id="photo-kind"
          value={kind}
          onChange={(e) => setKind(e.target.value as PhotoKind)}
          className="h-10 rounded-lg border border-input bg-background px-3 text-sm transition-colors outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
        >
          {(Object.keys(PHOTO_KIND_LABEL) as PhotoKind[]).map((k) => (
            <option key={k} value={k}>
              {t(PHOTO_KIND_LABEL[k])}
            </option>
          ))}
        </select>

        <input
          ref={inputRef}
          id="photo-input"
          type="file"
          accept="image/*"
          // Opens the camera straight away on a phone, which is where this
          // is used — standing next to the car, not at the desk.
          capture="environment"
          multiple
          className="sr-only"
          disabled={full || busy !== null}
          onChange={(e) => void onPick(e.target.files)}
        />

        <Button
          type="button"
          variant="outline"
          className="h-10"
          disabled={full || busy !== null}
          onClick={() => inputRef.current?.click()}
        >
          {busy ? (
            <Loader2 className="size-4 animate-spin" aria-hidden="true" />
          ) : (
            <Camera className="size-4" aria-hidden="true" />
          )}
          {busy ? t("Compressing…") : t("Add photos")}
        </Button>

        <span className="text-xs text-muted-foreground">
          {full ? t("{0} of {1} — delete one to add another", MAX_PHOTOS_PER_JOB, MAX_PHOTOS_PER_JOB) : t("{0} of {1} · resized before sending, so they upload on mobile data", photos.length, MAX_PHOTOS_PER_JOB)}
        </span>
      </div>

      <Dialog open={viewing !== null} onOpenChange={(o) => !o && setViewing(null)}>
        <DialogContent className="max-w-3xl">
          <DialogHeader>
            <DialogTitle>
              {viewing ? t(PHOTO_KIND_LABEL[viewing.kind]) : t("Photo")}
              {viewing?.caption ? ` — ${viewing.caption}` : ""}
            </DialogTitle>
          </DialogHeader>

          {viewing ? (
            <>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={viewing.url}
                alt={viewing.caption ?? t("Vehicle photo")}
                className="max-h-[70vh] w-full rounded-lg object-contain"
              />
              {canDelete ? (
                <Button
                  type="button"
                  variant="ghost"
                  className="self-start text-destructive"
                  disabled={pending}
                  onClick={() => remove(viewing)}
                >
                  <Trash2 className="size-4" aria-hidden="true" />
                  {t("Delete this photo")}
                </Button>
              ) : null}
            </>
          ) : null}
        </DialogContent>
      </Dialog>
    </div>
  );
}
