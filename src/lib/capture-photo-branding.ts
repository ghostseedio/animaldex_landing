import "server-only";

import {brandCapturePhoto} from "@/lib/capture-photo-compose";
import {FETCH_TIMEOUT_MS, fetchStoredFile} from "@/lib/capture-storage-image";
import {createWorkQueue, settleWithin} from "@/lib/settle-within";

/**
 * Fetches, caches and queues the branded copy of a capture photo (owner 12-11).
 * The picture work is in capture-photo-compose.tsx. A branded copy costs one
 * download and one composite per photo per hour, not per view; at most two full
 * photos (and six small copies) are made at once, so a feed of new photos cannot starve the 2 GB server. Each has a
 * time limit, so one that never ends cannot keep a place in the queue.
 */

const MAX_SOURCE_BYTES = 25 * 1024 * 1024;

type CachedPhoto = {bytes: Buffer; expiresAt: number};

const CACHE_TTL_MS = 60 * 60 * 1000;
/** Longer than a slow download (FETCH_TIMEOUT_MS) and the picture work together. */
const COMPOSITE_LIMIT_MS = 25_000;
/** The photo is worth more than the name on it: without an answer by then, the credit is animaldex.app alone. */
const NAME_LIMIT_MS = 6_000;
/** What one visitor waits at most, their place in the queue included. The work goes on for the next one who asks. */
const ANSWER_LIMIT_MS = 40_000;

/** Finished copies, the ones being made, and the line they wait in. */
type Shelf = {
    cache: Map<string, CachedPhoto>;
    pending: Map<string, Promise<Buffer | null>>;
    inTurn: ReturnType<typeof createWorkQueue>;
    maxEntries: number;
    maxBytes: number;
};

function createShelf(atOnce: number, maxEntries: number, maxBytes: number): Shelf {
    return {cache: new Map(), pending: new Map(), inTurn: createWorkQueue(atOnce, COMPOSITE_LIMIT_MS), maxEntries, maxBytes};
}

const host = globalThis as typeof globalThis & {__animalDexBrandedPhotoShelves?: {full: Shelf; small: Shelf}};
/**
 * Small copies (a grid of them opens at once) have their own line and their own room: a twentieth of the picture to
 * open, so more of them at a time, and a page of them neither waits behind full photos nor pushes those out.
 */
const shelves = host.__animalDexBrandedPhotoShelves ?? (host.__animalDexBrandedPhotoShelves = {
    full: createShelf(2, 150, 48 * 1024 * 1024),
    small: createShelf(6, 400, 24 * 1024 * 1024)
});

function remember({cache, maxEntries, maxBytes}: Shelf, key: string, bytes: Buffer, expiresAt: number) {
    cache.delete(key);
    cache.set(key, {bytes, expiresAt});
    let total = 0;
    cache.forEach((entry) => {
        total += entry.bytes.length;
    });
    // Oldest first: a Map iterates in insertion order and a hit re-inserts.
    for (const oldest of Array.from(cache.keys())) {
        if (cache.size <= maxEntries && total <= maxBytes) break;
        total -= cache.get(oldest)?.bytes.length ?? 0;
        cache.delete(oldest);
    }
}

async function downloadOriginal(bucket: string, objectPath: string): Promise<Buffer | null> {
    const response = await fetchStoredFile(bucket, objectPath, {signal: AbortSignal.timeout(FETCH_TIMEOUT_MS)});
    if (!response?.ok) return null;
    const declared = Number(response.headers.get("content-length"));
    if (declared > MAX_SOURCE_BYTES) return null;
    const bytes = Buffer.from(await response.arrayBuffer());
    return bytes.length > MAX_SOURCE_BYTES ? null : bytes;
}

/**
 * The branded JPEG for one stored photo, or null when it cannot be made (the
 * object is gone, is not an image, or storage is down). Callers then show the
 * placeholder: the raw file is never the fallback.
 *
 * `username` is looked up only on a miss, so it is a function. `named`: the credit may carry a name. The Ark shows some
 * of the same files without one, and neither may be handed the other's copy.
 */
export async function getBrandedCapturePhoto(
    bucket: string,
    objectPath: string,
    username: () => Promise<string | null>,
    options: {named?: boolean; smallCopy?: boolean} = {}
): Promise<Buffer | null> {
    const shelf = options.smallCopy ? shelves.small : shelves.full;
    const {cache, pending, inTurn} = shelf;
    const key = `${options.named ? "named" : "unnamed"}:${bucket}/${objectPath}`;
    const hit = cache.get(key);
    if (hit && hit.expiresAt > Date.now()) {
        remember(shelf, key, hit.bytes, Date.now() + CACHE_TTL_MS);
        return hit.bytes;
    }

    const inFlight = pending.get(key);
    if (inFlight) return settleWithin(inFlight, ANSWER_LIMIT_MS, null);

    const made = inTurn(async () => {
        try {
            const [original, handle] = await Promise.all([
                downloadOriginal(bucket, objectPath),
                settleWithin(username(), NAME_LIMIT_MS, null).catch(() => null)
            ]);
            if (!original) return null;
            const branded = await brandCapturePhoto(original, handle, {smallCopy: options.smallCopy});
            remember(shelf, key, branded, Date.now() + CACHE_TTL_MS);
            return branded;
        } catch {
            return null;
        }
    }).finally(() => {
        pending.delete(key);
    });
    pending.set(key, made);
    return settleWithin(made, ANSWER_LIMIT_MS, null);
}
