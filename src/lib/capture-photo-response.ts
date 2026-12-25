import "server-only";

import {NextRequest, NextResponse} from "next/server";
import {captureFileAccess, captureFileCredit, strangerMayOpenCaptureFile} from "@/lib/capture-file-access";
import {mayShareCaptureResponse} from "@/lib/capture-file-rules";
import {getBrandedCapturePhoto} from "@/lib/capture-photo-branding";
import {CAPTURE_PHOTO_ROBOTS, isSmallPhotoCopy} from "@/lib/capture-photo-credit";
import {requestHasSession} from "@/lib/capture-photo-viewer";
import {createSignedStorageUrl} from "@/lib/capture-storage-image";

/**
 * How a full-size capture photo is answered (owner 12-11), once `captureFileAccess` has said why this person may see it:
 *
 * - the person who took it (signed in, and the photo is stored in their own
 *   folder) is sent to the original in storage, as before;
 * - anyone else gets the branded copy, "@username · animaldex.app" on the
 *   photo, as bytes from this origin. The storage URL never reaches their
 *   browser, and a saved or scraped copy still names its photographer;
 * - when nobody said yes, or the branded copy cannot be made, the placeholder: never the raw file.
 *
 * Thumbnails (`?thumbnail=1`, `/card`) stay plain and small; they do not come
 * through here.
 */

const BRANDED_CACHE_SECONDS = 3600;

export async function respondWithCapturePhoto(
    request: NextRequest,
    input: {captureId: string; bucket: string; path: string; fallback: () => NextResponse}
): Promise<NextResponse> {
    const {captureId, bucket, path, fallback} = input;

    const access = await captureFileAccess(request, bucket, path);
    if (!access) return fallback();

    if (access === "taker") {
        const signedUrl = await createSignedStorageUrl(bucket, path);
        if (!signedUrl) return fallback();
        const redirect = NextResponse.redirect(signedUrl, 307);
        // Per person: never kept in a cache two people share.
        redirect.headers.set("Cache-Control", "private, max-age=300, stale-while-revalidate=1800");
        redirect.headers.set("X-Robots-Tag", CAPTURE_PHOTO_ROBOTS);
        return redirect;
    }

    const bytes = await creditedCopy(bucket, path);
    if (!bytes) return fallback();

    // A request with a session may be answered differently per person (an owner gets a redirect), so it is never
    // stored for others; a request without one, for a public photo, gets the same branded copy as everyone else and may be.
    return brandedPhotoResponse(bytes, {name: captureId, shared: mayShareCaptureResponse(access, requestHasSession(request))});
}

function creditedCopy(bucket: string, path: string) {
    return getBrandedCapturePhoto(bucket, path, () => captureFileCredit(bucket, path), {named: true, smallCopy: isSmallPhotoCopy(path)});
}

/**
 * The pictures a page is about to show, made while the rest of the page is still being read: the browser's own request
 * then finds the answer about the file and the finished copy. Only a file everyone may see is opened, and nothing is
 * handed out here. Nobody waits for it, and a failure is the request's to find.
 */
export function prepareCapturePhotos(files: Array<{bucket: string; path: string}>) {
    for (const {bucket, path} of files) {
        void strangerMayOpenCaptureFile(bucket, path)
            .then((may) => (may ? creditedCopy(bucket, path) : null))
            .catch(() => null);
    }
}

/** The branded JPEG as a response: named for download, not for indexing or training, shared-cacheable only when asked. */
export function brandedPhotoResponse(bytes: Buffer, options: {name: string; shared: boolean}) {
    const name = options.name.replace(/[^a-zA-Z0-9-]/g, "").slice(0, 40) || "capture";
    return new NextResponse(new Uint8Array(bytes), {
        status: 200,
        headers: {
            "Content-Type": "image/jpeg",
            "Content-Length": String(bytes.length),
            "Content-Disposition": `inline; filename="animaldex-${name}.jpg"`,
            "Cache-Control": options.shared
                ? `public, max-age=${BRANDED_CACHE_SECONDS}, s-maxage=${BRANDED_CACHE_SECONDS}, stale-while-revalidate=${BRANDED_CACHE_SECONDS}`
                : `private, max-age=${BRANDED_CACHE_SECONDS}`,
            "X-Robots-Tag": CAPTURE_PHOTO_ROBOTS
        }
    });
}
