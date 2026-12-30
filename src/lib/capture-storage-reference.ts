/**
 * Which storage objects the public capture image and video routes may sign.
 *
 * Those routes take a bucket and a path from the query string and sign them
 * with the service role, which can read every bucket in the project. Without a
 * check here the routes were a signing service for anything whose path could be
 * worked out — and owner folders are keyed by user id, which profiles display,
 * so a proof at `<user id>/animal-trials/<species>-low/clip.mp4` was one guess
 * away.
 *
 * Capture media lives in exactly two buckets, under `<owner id>/<capture id>/`,
 * or, for a photo that came from Instagram, under `<owner id>/imports/<import id>/`
 * (the only other folder capture media is written to, 2026-12-30: until then such
 * an animal showed the "not captured yet" frame). Measured on production across
 * every photo and film of every card: all of them fit one of the two shapes.
 *
 * This decides what may be asked for at all. Who may see a given file is
 * decided by `captureFileAccess` (capture-file-access.ts), which every route
 * that delivers one asks before it answers.
 */

/** The buckets `attach_capture_image_v1` accepts, which is every bucket capture media is written to. */
export const CAPTURE_MEDIA_BUCKETS = ["captures", "capture-media"] as const;

const UUID_SEGMENT = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** A file or folder name: no separators, no traversal, nothing that needs decoding to understand. */
const SAFE_SEGMENT = /^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/;
const MAX_PATH_LENGTH = 512;

export function isCaptureMediaBucket(bucket: string | null | undefined) {
    return (CAPTURE_MEDIA_BUCKETS as readonly string[]).includes(bucket?.trim() ?? "");
}

/** The folder imported photos are kept in, spelled exactly as the import writes it. */
const IMPORTS_FOLDER = "imports";
/** A file, or `derived/<id>/<copy>`: never deeper. */
const MAX_NAMES_IN_FOLDER = 3;

/**
 * True for `<owner id>/<capture id>/<file>` or `<owner id>/imports/<import id>/<file>` and nothing looser: the
 * folders must be ids, and what follows must be plain names.
 */
export function isCaptureMediaPath(path: string | null | undefined) {
    const value = path?.trim() ?? "";
    if (!value || value.length > MAX_PATH_LENGTH) return false;

    const [owner, ...rest] = value.split("/");
    const [folder, ...names] = rest[0] === IMPORTS_FOLDER ? rest.slice(1) : rest;
    if (!UUID_SEGMENT.test(owner) || !UUID_SEGMENT.test(folder ?? "")) return false;
    if (names.length < 1 || names.length > MAX_NAMES_IN_FOLDER) return false;

    return names.every((segment) => SAFE_SEGMENT.test(segment) && !segment.includes(".."));
}

export function isServableCaptureMediaReference(
    bucket: string | null | undefined,
    path: string | null | undefined
) {
    return isCaptureMediaBucket(bucket) && isCaptureMediaPath(path);
}

/**
 * Who took the photo stored at `path`: the owner folder, the first id of the path (owner 12-11: only the
 * photographer is served the unbranded original). Null for a path outside a capture folder, which names no one.
 */
export function photographerIdOfPath(path: string | null | undefined) {
    const value = path?.trim() ?? "";
    return isCaptureMediaPath(value) ? value.split("/")[0].toLowerCase() : null;
}
