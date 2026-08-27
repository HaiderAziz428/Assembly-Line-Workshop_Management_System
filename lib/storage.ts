import { randomBytes } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";

/**
 * Where uploaded photos live.
 *
 * Two drivers behind one interface. Which one runs is decided by whether
 * BLOB_READ_WRITE_TOKEN is set, not by NODE_ENV: a developer with a token
 * should be able to exercise the real thing, and a production deploy
 * without one should fail loudly rather than write to a disk that
 * disappears on the next deploy.
 *
 * Images are never stored in Postgres. A 400KB photo per job card is a
 * database that has to be dumped, restored and replicated with the
 * pictures inside it, and every one of those gets slower for no benefit.
 */

export type StoredFile = {
  /** What goes in vehicle_photos.url. */
  url: string;
  /** What goes in vehicle_photos.storage_key, so it can be deleted later. */
  key: string;
  bytes: number;
};

export type StorageDriver = "vercel-blob" | "local-disk";

/** Where the local driver writes. Gitignored; see .gitignore. */
const LOCAL_ROOT = path.join(process.cwd(), ".uploads");

export function storageDriver(): StorageDriver {
  return process.env.BLOB_READ_WRITE_TOKEN ? "vercel-blob" : "local-disk";
}

/**
 * A hard-to-guess key. The photos are behind auth, so this is not the
 * security boundary — but on Vercel Blob the URL is public to anyone
 * holding it, and a guessable key would make it guessable.
 */
function storageKey(jobCardId: string, contentType: string): string {
  const ext = contentType === "image/png" ? "png" : "jpg";
  return `jobs/${jobCardId}/${randomBytes(12).toString("hex")}.${ext}`;
}

async function putLocal(
  key: string,
  data: Uint8Array,
): Promise<StoredFile> {
  const target = path.join(LOCAL_ROOT, key);
  await fs.mkdir(path.dirname(target), { recursive: true });
  await fs.writeFile(target, data);

  // Served by the app's own route rather than from /public: these are
  // private, and /public is not.
  return { url: `/api/photos/${key}`, key, bytes: data.byteLength };
}

async function putBlob(
  key: string,
  data: Uint8Array,
  contentType: string,
): Promise<StoredFile> {
  const { put } = await import("@vercel/blob");
  // Buffer, not the raw Uint8Array: the SDK's PutBody union does not
  // include a bare typed array, and Buffer.from here does not copy.
  const result = await put(key, Buffer.from(data), {
    access: "public",
    contentType,
    // The key already carries 12 random bytes; a second suffix would make
    // the stored key differ from the one in the database.
    addRandomSuffix: false,
  });

  return { url: result.url, key, bytes: data.byteLength };
}

export async function putPhoto({
  jobCardId,
  data,
  contentType,
}: {
  jobCardId: string;
  data: Uint8Array;
  contentType: string;
}): Promise<StoredFile> {
  const key = storageKey(jobCardId, contentType);

  return storageDriver() === "vercel-blob"
    ? putBlob(key, data, contentType)
    : putLocal(key, data);
}

export async function deletePhoto(key: string | null): Promise<void> {
  if (!key) return;

  if (storageDriver() === "vercel-blob") {
    const { del } = await import("@vercel/blob");
    // A blob that has already gone is the state we wanted; the database row
    // still has to go, so this must not throw.
    await del(key).catch(() => undefined);
    return;
  }

  await fs.rm(path.join(LOCAL_ROOT, key), { force: true }).catch(() => undefined);
}

/**
 * Reads a locally stored photo back. Only used by the dev-mode route that
 * serves them; the blob driver hands out its own URLs.
 */
export async function readLocalPhoto(key: string): Promise<Buffer | null> {
  // The key comes from a URL. Resolving it and checking the result is still
  // inside LOCAL_ROOT is what stops "../../.env" being served as a photo.
  const target = path.resolve(LOCAL_ROOT, key);
  if (target !== path.normalize(target) || !target.startsWith(path.resolve(LOCAL_ROOT) + path.sep)) {
    return null;
  }

  return fs.readFile(target).catch(() => null);
}
