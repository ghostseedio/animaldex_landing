import "server-only";

import type {SpeciesImageReference} from "@/data/species-images";
import {getPublicCaptureImageReference} from "@/data/species-images";
import {
    getSupabaseHeaders,
    getSupabaseServiceKey,
    getSupabaseUrl
} from "@/lib/supabase-http";
import {settleWithin} from "@/lib/settle-within";

const SIGN_TIMEOUT_MS = 12_000;
const FETCH_TIMEOUT_MS = 15_000;
type SignedUrlCacheEntry = {expiresAt: number; promise: Promise<string | null>};
const signedUrlCacheHost = globalThis as typeof globalThis & {
    __animalDexSignedUrlCache?: Map<string, SignedUrlCacheEntry>;
};
const signedUrlCache = signedUrlCacheHost.__animalDexSignedUrlCache
    ?? (signedUrlCacheHost.__animalDexSignedUrlCache = new Map<string, SignedUrlCacheEntry>());

export function encodeStoragePath(path: string) {
    return path
        .split("/")
        .map((segment) => encodeURIComponent(segment))
        .join("/");
}

function toAbsoluteSignedUrl(supabaseUrl: string, signedUrl: string) {
    if (signedUrl.startsWith("http://") || signedUrl.startsWith("https://")) {
        return signedUrl;
    }

    if (signedUrl.startsWith("/")) {
        return `${supabaseUrl}/storage/v1${signedUrl}`;
    }

    return `${supabaseUrl}/storage/v1/${signedUrl.replace(/^storage\/v1\//, "")}`;
}

/**
 * How long a signed storage URL stays valid.
 *
 * These URLs are handed out inside a cacheable redirect, and cached twice on the
 * way: once here, for up to 55 minutes, and again by the browser, which holds
 * the redirect for its max-age and may serve it stale for the whole
 * stale-while-revalidate window on top. Those windows stack, so a token only has
 * to be shorter than their sum for a cached redirect to end up pointing at an
 * expired one — and then every image on a page someone left open breaks at once,
 * with nothing wrong on the server.
 *
 * At an hour that sum was already exceeded: 3300s of server cache plus 300s of
 * browser freshness plus 1800s stale reached 90 minutes against a 60 minute
 * token, and /api/species-images was worse still at a day of browser cache. A
 * day of validity clears every window with room to spare.
 */
export const SIGNED_URL_LIFETIME_SECONDS = 24 * 60 * 60;

export async function createSignedStorageUrl(
    bucket: string,
    path: string,
    expiresInSeconds = SIGNED_URL_LIFETIME_SECONDS,
    transform?: {width: number; height: number; quality: number; resize: "cover" | "contain"}
): Promise<string | null> {
    const supabaseUrl = getSupabaseUrl();
    const serviceRoleKey = getSupabaseServiceKey();

    if (!supabaseUrl || !serviceRoleKey || !bucket || !path) {
        return null;
    }

    const cacheKey = [bucket, path, expiresInSeconds, transform ? JSON.stringify(transform) : "original"].join("|");
    const now = Date.now();
    const cached = signedUrlCache.get(cacheKey);
    if (cached && cached.expiresAt > now) {
        return cached.promise;
    }

    if (signedUrlCache.size > 1000) {
        for (const [key, entry] of Array.from(signedUrlCache.entries())) {
            if (entry.expiresAt <= now) signedUrlCache.delete(key);
        }
        while (signedUrlCache.size > 1000) {
            const oldestKey = signedUrlCache.keys().next().value as string | undefined;
            if (!oldestKey) break;
            signedUrlCache.delete(oldestKey);
        }
    }

    const signEndpoint = `${supabaseUrl}/storage/v1/object/sign/${bucket}/${encodeStoragePath(path)}`;
    // The promise is shared with everyone who asks for this file, so it must always answer.
    const promise = settleWithin((async () => {
        try {
            const signResponse = await fetch(signEndpoint, {
                method: "POST",
                headers: getSupabaseHeaders(serviceRoleKey, {"Content-Type": "application/json"}),
                body: JSON.stringify({expiresIn: expiresInSeconds, ...(transform ? {transform} : {})}),
                cache: "no-store",
                signal: AbortSignal.timeout(SIGN_TIMEOUT_MS)
            });

            if (!signResponse.ok) return null;
            const signBody = await signResponse.json() as {signedURL?: string; signedUrl?: string};
            const signedUrl = signBody.signedURL ?? signBody.signedUrl;
            return signedUrl ? toAbsoluteSignedUrl(supabaseUrl, signedUrl) : null;
        } catch {
            return null;
        }
    })(), SIGN_TIMEOUT_MS + 1_000, null);
    const safeLifetimeSeconds = Math.max(30, Math.min(expiresInSeconds - 60, 3300));
    signedUrlCache.set(cacheKey, {expiresAt: now + safeLifetimeSeconds * 1000, promise});
    const signedUrl = await promise;
    if (!signedUrl) signedUrlCache.delete(cacheKey);
    return signedUrl;
}

export async function resolveCaptureImageReference(input: {
    captureId: string;
    imageBucket?: string | null;
    imagePath?: string | null;
    imageMimeType?: string | null;
    imageMediaKind?: string | null;
}): Promise<SpeciesImageReference | null> {
    const bucket = input.imageBucket?.trim();
    const path = input.imagePath?.trim();
    const mediaKind = input.imageMediaKind?.trim().toLowerCase();

    if (bucket && path && (!mediaKind || mediaKind === "photo")) {
        return {
            captureId: input.captureId,
            imageBucket: bucket,
            imagePath: path,
            mimeType: input.imageMimeType ?? null,
            mediaKind: input.imageMediaKind ?? "photo",
            imageGrade: null,
            gradeBreakdown: null,
            animalName: null,
            username: null,
            contextLabel: null,
            locationDisplayLabel: null
        };
    }

    const directReference = await getPublicCaptureImageReference(input.captureId);

    if (directReference?.imageBucket && directReference.imagePath) {
        return directReference;
    }

    return null;
}

export function getCaptureImageRoute(captureId: string, options: {proxy?: boolean} = {}) {
    const base = `/api/capture-images/${encodeURIComponent(captureId)}`;
    // Operator surfaces ask for the bytes directly; see proxyImage.
    return options.proxy ? `${base}?proxy=1` : base;
}

/**
 * Playable URL for a capture's video.
 *
 * Unlike the image route this one cannot look the object up from the capture id
 * alone — a capture carries both a video and a still frame, and only the caller
 * knows which row it means — so the bucket and path travel in the query.
 */
export function getCaptureMediaRoute(
    captureId: string,
    asset: {kind: string; mimeType?: string | null; bucket?: string | null; path?: string | null}
) {
    const params = new URLSearchParams();
    if (asset.bucket) params.set("bucket", asset.bucket);
    if (asset.path) params.set("path", asset.path);
    if (asset.mimeType) params.set("mime", asset.mimeType);
    params.set("kind", asset.kind);

    return `/api/capture-media/${encodeURIComponent(captureId)}?${params.toString()}`;
}

export {FETCH_TIMEOUT_MS};
