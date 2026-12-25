import {NextRequest, NextResponse} from "next/server";
import {ARK_PLACEHOLDER_ICON} from "@/ark-scene/placeholder-icon";
import {getSpeciesArtworkThumbnailUrl, getSpeciesArtworkUrl} from "@/data/species-artwork";
import {arkIconFileOf} from "@/data/ark-icon-aliases";
import {getOwnSpeciesArtworkResolver, getSpeciesArtworkIndex, resolveSpeciesArtworkFile} from "@/data/species-artwork-index";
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
 * `?own=ark`: the same for the Ark's icons, and what `/api/ark/voyage` says of them (`noIcon`): the Ark's name for a kind
 * may differ from its drawing's (`two-spotted-cricket`, drawn as `field-cricket`). Without a drawing: the neutral sign.
 */
const ARK_SIGN = decodeURIComponent(ARK_PLACEHOLDER_ICON.slice(ARK_PLACEHOLDER_ICON.indexOf(",") + 1));

export async function GET(request: NextRequest, {params}: {params: {slug: string}}) {
    const size = Number(request.nextUrl.searchParams.get("size"));
    const own = request.nextUrl.searchParams.get("own");
    let artworkFile = own
        ? (await getOwnSpeciesArtworkResolver())(params.slug)
        : await resolveSpeciesArtworkFile(params.slug).catch(() => null);

    if (!artworkFile && own === "ark") {
        const artwork = await getSpeciesArtworkIndex().catch(() => null);
        const second = artwork ? await arkIconFileOf(params.slug, artwork) : {file: null, sure: false};
        if (!second.file) {
            // (Not known for sure, a read failed: asked again soon.)
            return new NextResponse(ARK_SIGN, {
                headers: {"Content-Type": "image/svg+xml", "Cache-Control": `public, max-age=${second.sure ? 3600 : 60}`}
            });
        }
        artworkFile = `${second.file}.webp`;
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
