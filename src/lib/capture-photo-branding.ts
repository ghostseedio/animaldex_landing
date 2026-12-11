import "server-only";

import {brandCapturePhoto} from "@/lib/capture-photo-compose";
import {createSignedStorageUrl, FETCH_TIMEOUT_MS} from "@/lib/capture-storage-image";

/**
 * Fetches, caches and queues the branded copy of a capture photo (owner 12-11).
 * The picture work is in capture-photo-compose.tsx. A branded copy costs one
 * download and one composite per photo per hour, not per view; at most two run
 * at once, so a feed of new photos cannot starve the 2 GB server.
 */

const MAX_SOURCE_BYTES = 25 * 1024 * 1024;

type CachedPhoto = {bytes: Buffer; expiresAt: number};

const CACHE_TTL_MS = 60 * 60 * 1000;
const CACHE_MAX_ENTRIES = 150;
const CACHE_MAX_BYTES = 48 * 1024 * 1024;
const MAX_CONCURRENT_COMPOSITES = 2;

const host = globalThis as typeof globalThis & {
    __animalDexBrandedPhotoCache?: Map<string, CachedPhoto>;
    __animalDexBrandedPhotoPending?: Map<string, Promise<Buffer | null>>;
    __animalDexBrandedPhotoRunning?: {count: number; waiting: Array<() => void>};
};
const cache = host.__animalDexBrandedPhotoCache ?? (host.__animalDexBrandedPhotoCache = new Map());
const pending = host.__animalDexBrandedPhotoPending ?? (host.__animalDexBrandedPhotoPending = new Map());
const running = host.__animalDexBrandedPhotoRunning ?? (host.__animalDexBrandedPhotoRunning = {count: 0, waiting: []});

function remember(key: string, bytes: Buffer) {
    cache.delete(key);
    cache.set(key, {bytes, expiresAt: Date.now() + CACHE_TTL_MS});
    let total = 0;
    cache.forEach((entry) => {
        total += entry.bytes.length;
    });
    // Oldest first: a Map iterates in insertion order and a hit re-inserts.
    for (const oldest of Array.from(cache.keys())) {
        if (cache.size <= CACHE_MAX_ENTRIES && total <= CACHE_MAX_BYTES) break;
        total -= cache.get(oldest)?.bytes.length ?? 0;
        cache.delete(oldest);
    }
}

async function withCompositeSlot<T>(work: () => Promise<T>): Promise<T> {
    if (running.count >= MAX_CONCURRENT_COMPOSITES) {
        await new Promise<void>((resolve) => running.waiting.push(resolve));
    }
    running.count += 1;
    try {
        return await work();
    } finally {
        running.count -= 1;
        running.waiting.shift()?.();
    }
}

async function downloadOriginal(bucket: string, objectPath: string): Promise<Buffer | null> {
    const signedUrl = await createSignedStorageUrl(bucket, objectPath);
    if (!signedUrl) return null;
    const response = await fetch(signedUrl, {cache: "no-store", signal: AbortSignal.timeout(FETCH_TIMEOUT_MS)});
    if (!response.ok) return null;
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
 * `username` is looked up only on a miss, so it is a function.
 */
export async function getBrandedCapturePhoto(
    bucket: string,
    objectPath: string,
    username: () => Promise<string | null>
): Promise<Buffer | null> {
    const key = `${bucket}/${objectPath}`;
    const hit = cache.get(key);
    if (hit && hit.expiresAt > Date.now()) {
        remember(key, hit.bytes);
        return hit.bytes;
    }

    const inFlight = pending.get(key);
    if (inFlight) return inFlight;

    const made = withCompositeSlot(async () => {
        try {
            const [original, handle] = await Promise.all([downloadOriginal(bucket, objectPath), username().catch(() => null)]);
            if (!original) return null;
            const branded = await brandCapturePhoto(original, handle);
            remember(key, branded);
            return branded;
        } catch {
            return null;
        }
    }).finally(() => {
        pending.delete(key);
    });
    pending.set(key, made);
    return made;
}
