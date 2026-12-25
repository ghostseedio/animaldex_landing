import {NextRequest, NextResponse} from "next/server";
import {
    getPublicCaptureImageReference,
    SPECIES_NO_IMAGE_SRC
} from "@/data/species-images";
import {getSpeciesArtworkRoute} from "@/data/species-artwork";
import {captureFileAccess} from "@/lib/capture-file-access";
import {mayShareCaptureResponse} from "@/lib/capture-file-rules";
import {respondWithCapturePhoto} from "@/lib/capture-photo-response";
import {requestHasSession} from "@/lib/capture-photo-viewer";
import {SIGNED_URL_LIFETIME_SECONDS, createSignedStorageUrl} from "@/lib/capture-storage-image";
import {getSiteUrl} from "@/lib/site";

/**
 * A cached redirect must expire well before the signed URL it points at, or the
 * CDN keeps handing out a signature storage has already rejected — which renders
 * as a permanently black tile. One tenth of the signature lifetime leaves ample
 * headroom for a response served at the very end of its own TTL.
 */
const SIGNED_REDIRECT_CACHE_SECONDS = Math.floor(SIGNED_URL_LIFETIME_SECONDS / 10);
const SIGNED_IMAGE_CACHE = `public, s-maxage=${SIGNED_REDIRECT_CACHE_SECONDS}, stale-while-revalidate=${SIGNED_REDIRECT_CACHE_SECONDS}`;
/** Redirects to a static asset carry no signature, so they can be cached hard. */
const STATIC_IMAGE_CACHE = "public, s-maxage=86400, stale-while-revalidate=604800";

function redirectPublic(url: URL | string, cacheControl = STATIC_IMAGE_CACHE) {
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
        // Full-size: the owner's original, anyone else's branded copy (owner 12-11). A 320 px thumbnail stays plain.
        if (!isThumbnail) {
            return await respondWithCapturePhoto(request, {
                captureId,
                bucket: reference.imageBucket,
                path: reference.imagePath,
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

        return mayShareCaptureResponse(access, requestHasSession(request))
            ? redirectPublic(signedUrl, SIGNED_IMAGE_CACHE)
            : redirectPrivate(signedUrl);
    } catch {
        return redirectPublic(new URL(SPECIES_NO_IMAGE_SRC, getSiteUrl()));
    }
}

export const revalidate = 86400;
