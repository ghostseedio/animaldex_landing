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
 * These URLs are handed out inside a redirect the browser may keep, and are kept twice on the way: here, for
 * `signedUrlKeepSeconds`, and by the browser, for its max-age and then its whole stale-while-revalidate window
 * (300 s + 1800 s). Those windows stack, and their sum must stay below the link's life, or a kept redirect points at
 * an expired link and every image on a page someone left open breaks at once, with nothing wrong on the server.
 * 18 hours here and 35 minutes there leave five hours to spare.
 */
export const SIGNED_URL_LIFETIME_SECONDS = 24 * 60 * 60;

/** Three quarters of a link's life: whoever gets it last still has the last quarter to use it in. */
export function signedUrlKeepSeconds(lifetimeSeconds: number) {
    return Math.max(30, Math.floor(lifetimeSeconds * 3 / 4));
}

/** "No such file" is asked again after a minute, so a photo that is only just stored appears soon. */
const MISSING_KEEP_MS = 60_000;
const MAX_KEPT_LINKS = 10_000;
/** Files in one question to storage. */
const MAX_FILES_PER_QUESTION = 100;

export type StorageTransform = {width: number; height: number; quality: number; resize: "cover" | "contain"};

/** `missing`: storage answered that it has no such file. A null link without it is a failure, and is not remembered. */
type SignAnswer = {url: string | null; missing: boolean};
const FAILED: SignAnswer = {url: null, missing: false};

async function askStorageToSign(target: string, body: Record<string, unknown>): Promise<{status: number; body: unknown} | null> {
    const supabaseUrl = getSupabaseUrl();
    const key = getSupabaseServiceKey();
    if (!supabaseUrl || !key) return null;
    try {
        const response = await fetch(`${supabaseUrl}/storage/v1/object/sign/${target}`, {
            method: "POST",
            headers: getSupabaseHeaders(key, {"Content-Type": "application/json"}),
            body: JSON.stringify(body),
            cache: "no-store",
            signal: AbortSignal.timeout(SIGN_TIMEOUT_MS)
        });
        return {status: response.status, body: await response.json().catch(() => null)};
    } catch {
        return null;
    }
}

/** Storage says "not found" as a 404, or as a 400 whose body says 404. */
function saysNotFound(status: number, body: unknown) {
    if (status === 404) return true;
    const answer = body as {statusCode?: unknown; error?: unknown} | null;
    return status === 400 && (String(answer?.statusCode) === "404" || answer?.error === "not_found");
}

function linkIn(body: unknown): string | null {
    const answer = body as {signedURL?: string | null; signedUrl?: string | null} | null;
    const url = answer?.signedURL ?? answer?.signedUrl;
    return url ? toAbsoluteSignedUrl(getSupabaseUrl() ?? "", url) : null;
}

async function signOne(bucket: string, path: string, expiresIn: number, transform?: StorageTransform): Promise<SignAnswer> {
    const answer = await askStorageToSign(`${bucket}/${encodeStoragePath(path)}`, {expiresIn, ...(transform ? {transform} : {})});
    if (!answer) return FAILED;
    if (answer.status < 200 || answer.status > 299) return {url: null, missing: saysNotFound(answer.status, answer.body)};
    return {url: linkIn(answer.body), missing: false};
}

/** One question for several files of a bucket. Each answer is matched to its file by the path storage repeats. */
async function signList(bucket: string, paths: string[], expiresIn: number): Promise<SignAnswer[]> {
    const answer = await askStorageToSign(bucket, {expiresIn, paths});
    if (!answer) return paths.map(() => FAILED);
    // Storage that does not take a list: file by file, as before.
    if (!Array.isArray(answer.body)) return Promise.all(paths.map((path) => signOne(bucket, path, expiresIn)));
    const byPath = new Map<string, unknown>();
    for (const row of answer.body as Array<{path?: string | null} | null>) if (row?.path) byPath.set(row.path, row);
    return paths.map((path) => {
        const url = linkIn(byPath.get(path));
        return {url, missing: byPath.has(path) && !url};
    });
}

type Waiting = {path: string; resolve: (answer: SignAnswer) => void};
const waitingLists = new Map<string, Waiting[]>();

/**
 * The files a page asks for together (`Promise.all` over a list) go to storage as one question: everything asked before
 * the event loop turns. Files only share a question; every file has its own link and its own place in the memory.
 */
function signTogether(bucket: string, path: string, expiresIn: number): Promise<SignAnswer> {
    return new Promise((resolve) => {
        const key = `${bucket}|${expiresIn}`;
        const list = waitingLists.get(key);
        if (list) {
            list.push({path, resolve});
            return;
        }
        const mine: Waiting[] = [{path, resolve}];
        waitingLists.set(key, mine);
        setImmediate(() => {
            waitingLists.delete(key);
            for (let start = 0; start < mine.length; start += MAX_FILES_PER_QUESTION) {
                const part = mine.slice(start, start + MAX_FILES_PER_QUESTION);
                const asked = part.length === 1
                    ? signOne(bucket, part[0].path, expiresIn).then((answer) => [answer])
                    : signList(bucket, part.map((one) => one.path), expiresIn);
                asked.catch(() => part.map(() => FAILED)).then((answers) => part.forEach((one, index) => one.resolve(answers[index])));
            }
        });
    });
}

/**
 * A link to one stored file, signed with the server's own rights: the caller has already checked that this person may
 * see the file. The link is kept per file (never per person), so the check is asked every time and storage is not.
 *
 * For a browser only. A file this server reads itself needs no link: `fetchStoredFile`.
 */
export async function createSignedStorageUrl(
    bucket: string,
    path: string,
    expiresInSeconds = SIGNED_URL_LIFETIME_SECONDS,
    transform?: StorageTransform
): Promise<string | null> {
    if (!getSupabaseUrl() || !getSupabaseServiceKey() || !bucket || !path) {
        return null;
    }

    const cacheKey = [bucket, path, expiresInSeconds, transform ? JSON.stringify(transform) : "original"].join("|");
    const now = Date.now();
    const cached = signedUrlCache.get(cacheKey);
    if (cached && cached.expiresAt > now) {
        return cached.promise;
    }

    // The promise is shared with everyone who asks for this file, so it must always answer.
    const answer = settleWithin(
        // (A list cannot carry a size, so a resized photo is asked for alone.)
        transform ? signOne(bucket, path, expiresInSeconds, transform) : signTogether(bucket, path, expiresInSeconds),
        SIGN_TIMEOUT_MS * 2 + 1_000,
        FAILED
    );
    const entry: SignedUrlCacheEntry = {
        expiresAt: now + signedUrlKeepSeconds(expiresInSeconds) * 1000,
        promise: answer.then(({url}) => url, () => null)
    };
    signedUrlCache.delete(cacheKey);
    signedUrlCache.set(cacheKey, entry);
    // Oldest first: a Map iterates in insertion order.
    while (signedUrlCache.size > MAX_KEPT_LINKS) {
        const oldestKey = signedUrlCache.keys().next().value as string | undefined;
        if (oldestKey === undefined) break;
        signedUrlCache.delete(oldestKey);
    }

    const {url, missing} = await answer.catch(() => FAILED);
    if (!url) {
        if (missing) entry.expiresAt = Math.min(entry.expiresAt, Date.now() + MISSING_KEEP_MS);
        else if (signedUrlCache.get(cacheKey) === entry) signedUrlCache.delete(cacheKey);
    }
    return url;
}

/**
 * Opens a stored file for this server itself (to brand it, to look at it, to pass its bytes on), with the server's own
 * key instead of a link. The caller has already checked who it is for. Null when storage does not answer.
 *
 * Where storage refuses the key itself on this address, the file is opened through a link, as before.
 */
export async function fetchStoredFile(
    bucket: string,
    path: string,
    options: {transform?: StorageTransform; signal?: AbortSignal} = {}
): Promise<Response | null> {
    const supabaseUrl = getSupabaseUrl();
    const key = getSupabaseServiceKey();
    if (!supabaseUrl || !key || !bucket || !path) return null;
    const {transform, signal} = options;
    const file = `${bucket}/${encodeStoragePath(path)}`;
    const address = transform
        ? `render/image/authenticated/${file}?${new URLSearchParams({
            width: String(transform.width), height: String(transform.height), quality: String(transform.quality), resize: transform.resize
        })}`
        : `object/authenticated/${file}`;
    const response = await fetch(`${supabaseUrl}/storage/v1/${address}`, {headers: getSupabaseHeaders(key), cache: "no-store", signal});
    if (response.ok || response.status >= 500) return response;
    if (saysNotFound(response.status, await response.clone().json().catch(() => null))) return response;
    const link = await createSignedStorageUrl(bucket, path, SIGNED_URL_LIFETIME_SECONDS, transform);
    return link ? fetch(link, {cache: "no-store", signal}) : response;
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
