import {NextRequest, NextResponse} from "next/server";
import {ARK_PLACEHOLDER_ICON} from "@/ark-scene/placeholder-icon";
import {getSpeciesArtworkThumbnailUrl, getSpeciesArtworkUrl} from "@/data/species-artwork";
import {getOwnSpeciesArtworkResolver, resolveSpeciesArtworkFile} from "@/data/species-artwork-index";
import {SPECIES_NO_IMAGE_SRC} from "@/lib/species-image-public";

export const runtime = "nodejs";

/**
 * Redirects to the catalog artwork a species actually has.
 *
 * Artwork is stored one file per slug, but plenty of catalog slugs are broader
 * than any single illustration (`tiger` has none; `bengal-tiger` does). Going
 * through this route means every surface — server or client — lands on a real
 * file instead of a broken image.
 *
 * `?own=1`: only the species' own drawing, never a relative's; without one the site's "no image" picture.
 * `?own=ark`: the same for the Ark's icons, whose picture for a species without a drawing is the generic figure.
 */
const ARK_FIGURE = decodeURIComponent(ARK_PLACEHOLDER_ICON.slice(ARK_PLACEHOLDER_ICON.indexOf(",") + 1));

export async function GET(request: NextRequest, {params}: {params: {slug: string}}) {
    const size = Number(request.nextUrl.searchParams.get("size"));
    const own = request.nextUrl.searchParams.get("own");
    const artworkFile = own
        ? (await getOwnSpeciesArtworkResolver())(params.slug)
        : await resolveSpeciesArtworkFile(params.slug).catch(() => null);

    if (!artworkFile && own === "ark") {
        return new NextResponse(ARK_FIGURE, {
            headers: {"Content-Type": "image/svg+xml", "Cache-Control": "public, max-age=3600"}
        });
    }

    if (!artworkFile) {
        // Relative Location: behind the proxy request.url is the container's
        // internal origin (http://localhost:3000), which browsers can't reach.
        return new NextResponse(null, {
            status: 307,
            headers: {Location: SPECIES_NO_IMAGE_SRC, "Cache-Control": "public, max-age=3600"}
        });
    }

    const target = Number.isFinite(size) && size > 0
        ? getSpeciesArtworkThumbnailUrl(params.slug, artworkFile, Math.min(1024, Math.round(size)))
        : getSpeciesArtworkUrl(params.slug, artworkFile);

    const response = NextResponse.redirect(target, 307);
    // The slug-to-file mapping only changes when artwork is added to the bucket.
    response.headers.set("Cache-Control", "public, max-age=3600, stale-while-revalidate=86400");
    return response;
}

export const dynamic = "force-dynamic";
