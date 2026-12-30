import {NextResponse} from "next/server";
import {getSpeciesArtworkUrl} from "@/data/species-artwork";
import {getSpeciesPictureFile} from "@/data/species-artwork-index";
import {isOnlyRespelled} from "@/data/species-artwork-resolution";
import {drawMapAnimal} from "@/lib/map-animal-picture";
import {parseSpeciesImageFile} from "@/lib/species-image-path";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * An animal as it stands on the world animal map and on the drawn maps of the guides: `/img/species/map/<animal>.webp`, its
 * drawing made small and cut to the animal itself (map-animal-picture.ts). About four kilobytes, for a view of sixty of them.
 *
 * Only for animals whose drawing the committed listing knows, so no made-up address costs more than a look into a table.
 * Cloudflare holds each picture for a month, but every one of its cities asks once; the finished ones are kept here too.
 */
const finished = new Map<string, Buffer>();
/** About 800 animals stand on these maps; the others are only asked for when somebody searches for one. Four megabytes at most. */
const KEPT = 1000;

export async function GET(_request: Request, {params}: {params: {file: string}}) {
    const slug = parseSpeciesImageFile(params.file);
    const file = slug ? getSpeciesPictureFile(slug) : null;
    // (Not kept anywhere, as with the big picture: a new drawing's address may be asked for before its release.)
    if (!slug || !file || isOnlyRespelled(slug, file)) return new NextResponse(null, {status: 404, headers: {"Cache-Control": "no-store"}});

    const picture = finished.get(file) ?? await draw(slug, file).catch(() => null);
    // The storage did not answer. The map shows a dot there, and the next visitor asks again.
    if (!picture) return new NextResponse(null, {status: 503, headers: {"Cache-Control": "no-store"}});
    if (finished.size < KEPT) finished.set(file, picture);

    const cache = "public, max-age=604800, s-maxage=2592000, stale-while-revalidate=2592000";
    return new NextResponse(new Uint8Array(picture), {
        status: 200,
        headers: {
            "Content-Type": "image/webp",
            "Content-Length": String(picture.byteLength),
            "Cache-Control": cache,
            "CDN-Cache-Control": cache,
            "X-Content-Type-Options": "nosniff",
            // The picture for search engines is the big one, /img/species/<animal>.webp.
            "X-Robots-Tag": "noindex"
        }
    });
}

async function draw(slug: string, file: string): Promise<Buffer | null> {
    const drawing = await fetch(getSpeciesArtworkUrl(slug, file), {cache: "no-store", signal: AbortSignal.timeout(10_000)});
    return drawing.ok ? drawMapAnimal(Buffer.from(await drawing.arrayBuffer())) : null;
}
