import {NextRequest, NextResponse} from "next/server";
import {getCaptureSmallCopy, SPECIES_NO_IMAGE_SRC} from "@/data/species-images";
import {respondWithCapturePhoto} from "@/lib/capture-photo-response";
import {fetchStoredFile, resolveCaptureImageReference} from "@/lib/capture-storage-image";
import {isServableCaptureMediaReference} from "@/lib/capture-storage-reference";
import {createDevRequestTimer, finishDevRequestTimer, timeDevStep} from "@/lib/dev-request-timing";
import {getSiteUrl} from "@/lib/site";
import {asksForSmallPhoto} from "@/lib/small-photo";
import {isSupportAdminRequestAuthorized} from "@/lib/support-admin-auth";

function buildFallbackUrl(request: NextRequest) {
    return new URL(SPECIES_NO_IMAGE_SRC, getSiteUrl());
}

function redirectWithBrowserCache(url: URL | string) {
    const response = NextResponse.redirect(url, 307);
    response.headers.set("Cache-Control", "private, max-age=300, stale-while-revalidate=1800");
    return response;
}

/**
 * Serve the bytes ourselves instead of redirecting to storage.
 *
 * The redirect is right for public pages: it costs no bandwidth and the CDN
 * does the work. It is wrong for the admin panel, where every failure so far
 * has lived in the hop — a cached redirect outliving its signed token, and
 * whatever it is in a given browser that quietly declines a cross-origin
 * image redirect. Proxying keeps the request on this origin from start to
 * finish, so an <img> either gets the picture or an error we can see.
 *
 * Deliberately not the default: the traffic that would move onto this app is
 * only worth spending where reliability matters more than cost. It is also the
 * raw, unbranded photo, so only an operator session gets it (owner 12-11); every
 * other request, with or without `?proxy=1`, goes through respondWithCapturePhoto.
 */
async function proxyImage(bucket: string, path: string) {
    const upstream = await fetchStoredFile(bucket, path);
    if (!upstream) return null;

    if (!upstream.ok || !upstream.body) {
        return NextResponse.json({error: `Storage returned ${upstream.status}`}, {status: 502});
    }

    return new NextResponse(upstream.body, {
        status: 200,
        headers: {
            "Content-Type": upstream.headers.get("content-type") ?? "image/jpeg",
            ...(upstream.headers.get("content-length")
                ? {"Content-Length": upstream.headers.get("content-length")!}
                : {}),
            // Safe to hold: the URL is keyed on the capture id, and a capture's
            // primary image does not change underneath it.
            "Cache-Control": "private, max-age=3600"
        }
    });
}

export async function GET(
    request: NextRequest,
    {params}: {params: {captureId: string}}
) {
    const timer = createDevRequestTimer("api.capture-images", {captureId: params.captureId});
    try {
        const captureId = params.captureId?.trim();
        if (!captureId) {
            return redirectWithBrowserCache(buildFallbackUrl(request));
        }

        const requestedBucket = request.nextUrl.searchParams.get("bucket");
        const requestedPath = request.nextUrl.searchParams.get("path");
        // The reference comes from the query string and is signed with the
        // service role, so it is checked here: capture buckets only, inside a
        // capture folder. One that fails is dropped rather than trusted, and
        // the capture's own public image is looked up by id instead.
        const isServable = isServableCaptureMediaReference(requestedBucket, requestedPath);
        const imageBucket = isServable ? requestedBucket : null;
        const imagePath = isServable ? requestedPath : null;
        const imageMimeType = request.nextUrl.searchParams.get("mime");
        const imageMediaKind = request.nextUrl.searchParams.get("kind");
        const hasDirectReference = Boolean(imageBucket?.trim() && imagePath?.trim());

        const reference = await timeDevStep(
            timer,
            hasDirectReference ? "resolve.direct" : "resolve.lookup",
            () => resolveCaptureImageReference({
                captureId,
                imageBucket,
                imagePath,
                imageMimeType,
                imageMediaKind
            }),
            {hasDirectReference}
        );

        if (!reference?.imageBucket || !reference.imagePath) {
            return redirectWithBrowserCache(buildFallbackUrl(request));
        }

        if (request.nextUrl.searchParams.get("proxy") === "1" && await isSupportAdminRequestAuthorized(request)) {
            return await proxyImage(reference.imageBucket, reference.imagePath)
                ?? redirectWithBrowserCache(buildFallbackUrl(request));
        }

        // A small box that names no file is sent the 640 px copy of the same photo, by the same rules.
        const small = !hasDirectReference && asksForSmallPhoto(request.nextUrl.searchParams)
            ? await getCaptureSmallCopy(captureId)
            : null;

        // The owner gets the original; everyone else the branded copy (owner 12-11).
        return await timeDevStep(timer, "photo.respond", () =>
            respondWithCapturePhoto(request, {
                captureId,
                bucket: small?.bucket ?? reference.imageBucket!,
                path: small?.path ?? reference.imagePath!,
                fallback: () => redirectWithBrowserCache(buildFallbackUrl(request))
            })
        );
    } catch {
        return redirectWithBrowserCache(buildFallbackUrl(request));
    } finally {
        finishDevRequestTimer(timer);
    }
}

export const dynamic = "force-dynamic";
