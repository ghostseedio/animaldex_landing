import {NextRequest, NextResponse} from "next/server";
import {
    getCaptureSmallCopy,
    getPublicCaptureImageReference,
    SPECIES_NO_IMAGE_SRC
} from "@/data/species-images";
import {getSpeciesArtworkRoute} from "@/data/species-artwork";
import {captureFileAccess} from "@/lib/capture-file-access";
import {respondWithCapturePhoto} from "@/lib/capture-photo-response";
import {SIGNED_URL_LIFETIME_SECONDS, createSignedStorageUrl} from "@/lib/capture-storage-image";
import {getSiteUrl} from "@/lib/site";
import {asksForSmallPhoto} from "@/lib/small-photo";

/** Redirects to a static asset carry no signature, so they can be cached hard. */
const STATIC_IMAGE_CACHE = "public, s-maxage=86400, stale-while-revalidate=604800";

/** Only for our own static pictures. A link to a stored photo goes through `redirectPrivate`. */
function redirectPublic(url: URL) {
    const cacheControl = STATIC_IMAGE_CACHE;
    const response = NextResponse.redirect(url, 307);
    response.headers.set("Cache-Control", cacheControl);
    response.headers.set("CDN-Cache-Control", cacheControl.replace("s-maxage=", "max-age="));
    return response;
}

/** An answer for this person at this moment: the browser may keep it for a few minutes, a cache people share never. */
function redirectPrivate(url: URL | string) {
    const response = NextResponse.redirect(url, 307);
    response.headers.set("Cache-Control", "private, max-age=300, stale-while-revalidate=1800");
    return response;
}

export async function GET(request: NextRequest, {params}: {params: {slug: string}}) {
    const captureId = request.nextUrl.searchParams.get("captureId")?.trim();
    if (!captureId) {
        // Fallback redirects are built on the public site origin: behind the proxy
        // request.url carries the container's internal origin (http://0.0.0.0:3000),
        // which browsers can't reach — the placeholder used to 404 in production.
        return redirectPublic(new URL(getSpeciesArtworkRoute(params.slug), getSiteUrl()));
    }

    const reference = await getPublicCaptureImageReference(captureId, null, false);
    if (!reference?.imageBucket || !reference.imagePath) {
        return redirectPublic(new URL(SPECIES_NO_IMAGE_SRC, getSiteUrl()));
    }

    try {
        const isThumbnail = request.nextUrl.searchParams.get("thumbnail") === "1";
        // A small box is sent the 640 px copy of the same photo, by the same rules.
        const small = asksForSmallPhoto(request.nextUrl.searchParams) ? await getCaptureSmallCopy(captureId) : null;
        // Full-size: the owner's original, anyone else's branded copy (owner 12-11). A 320 px thumbnail stays plain.
        if (!isThumbnail) {
            return await respondWithCapturePhoto(request, {
                captureId,
                bucket: small?.bucket ?? reference.imageBucket,
                path: small?.path ?? reference.imagePath,
                fallback: () => redirectPrivate(new URL(SPECIES_NO_IMAGE_SRC, getSiteUrl()))
            });
        }
        const access = await captureFileAccess(request, reference.imageBucket, reference.imagePath);
        if (!access) {
            return redirectPrivate(new URL(SPECIES_NO_IMAGE_SRC, getSiteUrl()));
        }
        const signedUrl = await createSignedStorageUrl(
            reference.imageBucket,
            reference.imagePath,
            SIGNED_URL_LIFETIME_SECONDS,
            isThumbnail ? {width: 320, height: 320, quality: 76, resize: "cover"} : undefined
        );
        if (!signedUrl) {
            return redirectPublic(new URL(SPECIES_NO_IMAGE_SRC, getSiteUrl()));
        }

        return redirectPrivate(signedUrl);
    } catch {
        return redirectPublic(new URL(SPECIES_NO_IMAGE_SRC, getSiteUrl()));
    }
}

export const revalidate = 86400;
