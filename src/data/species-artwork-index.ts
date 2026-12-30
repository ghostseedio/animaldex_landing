import "server-only";

import {getSpeciesArtworkRoute, getSpeciesArtworkThumbnailUrl, getSpeciesArtworkUrl} from "@/data/species-artwork";
import {
    ArtworkIndex,
    EMPTY_ARTWORK_INDEX,
    buildArtworkIndex,
    resolveArtworkFileInIndex,
    resolveOwnArtworkFileInIndex,
    resolvePictureFileInIndex
} from "@/data/species-artwork-resolution";
import artworkSnapshot from "@/data/species-artwork-snapshot.json";
import {isSeoSsgRemoteForbidden} from "@/lib/seo-ssg-remote-guard";
import {getSupabaseHeaders, getSupabaseServerReadKey, getSupabaseUrl} from "@/lib/supabase-http";
import {speciesImagePath} from "@/lib/species-image-path";
import {SPECIES_NO_IMAGE_SRC} from "@/lib/species-image-public";

const SPECIES_ARTWORK_BUCKET = "animals";
const INDEX_TTL_MS = 30 * 60 * 1000;
const LIST_PAGE_SIZE = 1000;
const LIST_MAX_PAGES = 20;

let indexPromise: Promise<ArtworkIndex> | null = null;
let indexExpiresAt = 0;
const resolved = new Map<string, string | null>();

async function listBucketFiles(): Promise<string[]> {
    const supabaseUrl = getSupabaseUrl();
    const key = getSupabaseServerReadKey();
    if (!supabaseUrl || !key) return [];

    const names: string[] = [];

    for (let page = 0; page < LIST_MAX_PAGES; page += 1) {
        const response = await fetch(`${supabaseUrl}/storage/v1/object/list/${SPECIES_ARTWORK_BUCKET}`, {
            method: "POST",
            headers: getSupabaseHeaders(key, {"Content-Type": "application/json"}),
            body: JSON.stringify({
                prefix: "",
                limit: LIST_PAGE_SIZE,
                offset: page * LIST_PAGE_SIZE,
                sortBy: {column: "name", order: "asc"}
            }),
            next: {revalidate: 1800}
        });

        if (!response.ok) break;

        const rows = (await response.json().catch(() => [])) as Array<{name?: unknown}>;
        if (!Array.isArray(rows) || rows.length === 0) break;

        for (const row of rows) {
            if (typeof row.name === "string" && row.name) names.push(row.name);
        }

        if (rows.length < LIST_PAGE_SIZE) break;
    }

    return names;
}

async function getIndex(): Promise<ArtworkIndex> {
    if (!indexPromise || indexExpiresAt <= Date.now()) {
        indexExpiresAt = Date.now() + INDEX_TTL_MS;
        resolved.clear();
        indexPromise = listBucketFiles().then(buildArtworkIndex).catch(() => EMPTY_ARTWORK_INDEX);
    }

    return indexPromise;
}

/**
 * The slugs with artwork of their own (exactly `<slug>.webp`) in the live listing (cached as above), or null when the
 * listing is unavailable: no relative stands in. For a surface that builds `<slug>.webp` URLs itself (the Ark's icons).
 */
export async function getSpeciesArtworkSlugs(): Promise<ReadonlyMap<string, string> | null> {
    const index = await getIndex();

    return index.bySlug.size ? index.bySlug : null;
}

/**
 * The live listing's whole index (cached as above), or null when the listing is unavailable: for a surface that must
 * resolve a species' icon exactly as the catalog does (`resolveArtworkFileInIndex`), as the Ark's icons do for a
 * species with no art at its own slug (`lib/ark-icons.ts`). Its `bySlug` is `getSpeciesArtworkSlugs`.
 */
export async function getSpeciesArtworkIndex(): Promise<ArtworkIndex | null> {
    const index = await getIndex();

    return index.bySlug.size ? index : null;
}

let snapshotIndex: ArtworkIndex | null = null;

/**
 * The bucket listing committed by scripts/refreshSpeciesArtworkSnapshot.mts.
 * It is what SEO static generation resolves against: the production build
 * forbids remote reads (ADEX_SEO_SSG_NO_REMOTE), and a `next.revalidate` fetch
 * inside a `revalidate = false` page would silently turn it into ISR.
 */
function getSnapshotIndex(): ArtworkIndex {
    snapshotIndex ??= buildArtworkIndex(artworkSnapshot.files);

    return snapshotIndex;
}

/**
 * Artwork file name for a species slug.
 *
 * Falls back to the closest relative already in the bucket when the slug has no
 * file of its own — `tiger` has no icon but `bengal-tiger` does, and a real
 * tiger illustration beats a broken image. Returns null when nothing matches.
 */
export async function resolveSpeciesArtworkFile(slug: string): Promise<string | null> {
    const normalized = slug.trim().toLowerCase();
    if (!normalized) return null;

    const cached = resolved.get(normalized);
    if (cached !== undefined) return cached;

    const best = resolveArtworkFileInIndex(await getIndex(), normalized);

    resolved.set(normalized, best);
    return best;
}

export type SpeciesArtworkResolution = {
    /** Object the bucket holds for this slug, exact or borrowed. */
    file: string | null;
    /** Object path the slug is looked up under first. */
    expectedPath: string;
    /** Bucket the lookup runs against. */
    bucket: string;
    matchedVia: "exact" | "relative" | null;
};

/**
 * How a slug's artwork resolved, rather than merely whether it did.
 *
 * A missing icon is fixed by uploading a file, so the path being looked for is
 * the part worth saying out loud; and a slug wearing a relative's illustration
 * looks present on every surface while still being the wrong picture.
 */
export async function describeSpeciesArtwork(slug: string): Promise<SpeciesArtworkResolution> {
    const normalized = slug.trim().toLowerCase();
    const expectedFile = `${normalized}.webp`;
    const file = await resolveSpeciesArtworkFile(normalized);

    return {
        file,
        expectedPath: `${SPECIES_ARTWORK_BUCKET}/${expectedFile}`,
        bucket: SPECIES_ARTWORK_BUCKET,
        matchedVia: !file ? null : file === expectedFile ? "exact" : "relative"
    };
}

/** Batch form of {@link resolveSpeciesArtworkFile} for list surfaces. */
export async function resolveSpeciesArtworkFiles(slugs: string[]): Promise<Map<string, string | null>> {
    await getIndex();
    const entries = await Promise.all(
        Array.from(new Set(slugs)).map(async (slug) => [slug, await resolveSpeciesArtworkFile(slug)] as const)
    );

    return new Map(entries);
}

/**
 * Image src for a slug whose artwork file has already been resolved in bulk.
 *
 * Unresolved slugs go through the route rather than a guessed storage path, so
 * they redirect to the placeholder instead of rendering a broken image.
 */
export function buildSpeciesArtworkSrc(slug: string, artworkFile: string | null | undefined) {
    return artworkFile ? getSpeciesArtworkUrl(slug, artworkFile) : getSpeciesArtworkRoute(slug);
}

/** Artwork URL that points at a file the bucket actually holds. */
export async function getResolvedSpeciesArtworkUrl(slug: string) {
    return buildSpeciesArtworkSrc(slug, await resolveSpeciesArtworkFile(slug));
}

/** Largest thumbnail the storage image renderer is asked for; mirrors the artwork route. */
const MAX_THUMBNAIL_SIZE = 1024;

function buildDirectArtworkUrl(slug: string, artworkFile: string, size?: number) {
    return Number.isFinite(size) && (size as number) > 0
        ? getSpeciesArtworkThumbnailUrl(slug, artworkFile, Math.min(MAX_THUMBNAIL_SIZE, Math.round(size as number)))
        : getSpeciesArtworkUrl(slug, artworkFile);
}

/**
 * Final image URLs for many slugs, resolved as the `/api/species-artwork` route
 * would redirect them, so server-rendered markup can skip the 307 hop. Keys are
 * the slugs exactly as passed; the value is the storage file (or its thumbnail
 * rendition when `size` is given), or the placeholder when the live bucket has
 * nothing for the slug.
 *
 * A slug is left out of the map when it cannot be resolved here, and callers
 * fall back to the route, which resolves again at request time:
 * - the live listing is unavailable (no Supabase credentials, listing failure);
 * - during SEO static generation (`isSeoSsgRemoteForbidden`), where no remote
 *   read may run, the committed snapshot is used instead and a slug it does not
 *   cover (artwork uploaded after the last refresh) keeps the route rather than
 *   baking a placeholder into a page that never revalidates.
 */
export async function getSpeciesArtworkDirectUrls(slugs: Iterable<string>, size?: number): Promise<Map<string, string>> {
    const unique = Array.from(new Set(Array.from(slugs).filter((slug) => typeof slug === "string" && slug.trim())));
    const urls = new Map<string, string>();
    if (unique.length === 0) return urls;

    const fromSnapshot = isSeoSsgRemoteForbidden();
    const index = fromSnapshot ? getSnapshotIndex() : await getIndex();
    if (index.bySlug.size === 0) return urls;

    for (const slug of unique) {
        const file = resolveArtworkFileInIndex(index, slug);

        if (file) urls.set(slug, buildDirectArtworkUrl(slug, file, size));
        else if (!fromSnapshot) urls.set(slug, SPECIES_NO_IMAGE_SRC);
    }

    return urls;
}

/** Single-slug form of {@link getSpeciesArtworkDirectUrls}; the route when unresolved. */
export async function getSpeciesArtworkDirectUrl(slug: string, size?: number): Promise<string> {
    const urls = await getSpeciesArtworkDirectUrls([slug], size);

    return urls.get(slug) ?? getSpeciesArtworkRoute(slug, size);
}

/**
 * The bucket file that is exactly this slug's own artwork (`<slug>.webp`), from
 * the live listing, or from the committed snapshot when the listing is
 * unavailable; never a relative's. The allow-list behind the same-origin
 * `/img/species/<slug>.webp` route: a slug with no file of its own is a 404 there,
 * so Google Images never files one animal's picture under another's name.
 */
export async function getExactSpeciesArtworkFile(slug: string): Promise<string | null> {
    const normalized = slug.trim().toLowerCase();
    if (!normalized) return null;
    const live = isSeoSsgRemoteForbidden() ? null : await getSpeciesArtworkSlugs();
    return (live ?? getSnapshotIndex().bySlug).get(normalized) ?? null;
}

/**
 * Slug (or a name made into one) to the species' own drawing, or null when the bucket holds none: never a relative's.
 * From the live listing, or from the committed snapshot while the listing is unavailable, so there is always a list and
 * nobody has to try a file name to find out.
 */
export async function getOwnSpeciesArtworkResolver(): Promise<(slug: string) => string | null> {
    const live = isSeoSsgRemoteForbidden() ? null : await getSpeciesArtworkIndex().catch(() => null);
    const index = live ?? getSnapshotIndex();

    return (slug) => resolveOwnArtworkFileInIndex(index, slug);
}

/** Whether the committed snapshot holds any artwork for the slug, its own or a relative's; without it: "no image". */
export function hasSpeciesArtworkInSnapshot(slug: string): boolean {
    return resolveArtworkFileInIndex(getSnapshotIndex(), slug.trim().toLowerCase()) !== null;
}

/**
 * The bucket file that is an animal's picture, by the committed snapshot: its own drawing, mostly under its slug (else
 * `ARTWORK_ALIASES`), or for a group that of the member that stands for it (`GROUP_ARTWORK`). Null when there is
 * neither: never some relative's.
 */
export function getSpeciesPictureFile(slug: string): string | null {
    return resolvePictureFileInIndex(getSnapshotIndex(), slug);
}

/** The name under which `/img/species/<name>.webp` has that picture. */
export function getSpeciesPictureName(slug: string): string | null {
    return getSpeciesPictureFile(slug)?.slice(0, -".webp".length) ?? null;
}

/**
 * An animal's picture in a page the server writes: the drawing at its address on this site, which search engines and
 * assistants may read, which Cloudflare keeps and which no redirect stands before. An animal without one keeps the
 * artwork route (closed in robots.txt), which finds a relative's or one uploaded since.
 */
export function speciesPictureSrc(slug: string): string {
    const name = getSpeciesPictureName(slug);
    return name ? speciesImagePath(name) : getSpeciesArtworkRoute(slug);
}

/** Whether the committed snapshot holds the slug's own artwork: for pages built without remote reads. */
export function hasExactSpeciesArtworkInSnapshot(slug: string): boolean {
    return getSnapshotIndex().bySlug.has(slug.trim().toLowerCase());
}
