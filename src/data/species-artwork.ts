import {drawingVersion} from "@/lib/drawing-versions";
import {getSupabaseUrl} from "@/lib/supabase-http";

const DEFAULT_SUPABASE_URL = "https://wwhsdzpczekgdlobwaej.supabase.co";
const SPECIES_ARTWORK_BUCKET = "animals";

function encodeStoragePath(path: string) {
    return path
        .split("/")
        .map((segment) => encodeURIComponent(segment))
        .join("/");
}

function getPublicStorageBaseUrl() {
    return getSupabaseUrl() ?? DEFAULT_SUPABASE_URL;
}

/**
 * A drawing's path in the bucket, and its number once it was replaced (drawing-versions.ts), for `?v=2` behind the address. The
 * storage does not read that and has the new one within a minute, but browsers and the resized copies (`/_next/image`) go by it.
 */
function storedArtwork(slug: string, imageFile?: string | null) {
    const file = imageFile?.trim() || `${slug}.webp`;

    return {path: encodeStoragePath(file), version: drawingVersion(file.replace(/\.webp$/, ""))};
}

export function getSpeciesArtworkUrl(slug: string, imageFile?: string | null) {
    const {path, version} = storedArtwork(slug, imageFile);

    return `${getPublicStorageBaseUrl()}/storage/v1/object/public/${SPECIES_ARTWORK_BUCKET}/${path}${version > 1 ? `?v=${version}` : ""}`;
}

/**
 * Route that redirects to whatever artwork the bucket actually holds for a slug,
 * including a close relative's when the slug has no file of its own. Prefer this
 * over {@link getSpeciesArtworkUrl} wherever the exact file is not already known.
 */
export function getSpeciesArtworkRoute(slug: string, size?: number) {
    const base = `/api/species-artwork/${encodeURIComponent(slug)}`;

    return size ? `${base}?size=${Math.round(size)}` : base;
}

export function getSpeciesArtworkThumbnailUrl(slug: string, imageFile?: string | null, size = 240) {
    const {path, version} = storedArtwork(slug, imageFile);
    const params = new URLSearchParams({
        width: String(size),
        height: String(size),
        quality: "72",
        resize: "contain",
        ...(version > 1 ? {v: String(version)} : {})
    });

    return `${getPublicStorageBaseUrl()}/storage/v1/render/image/public/${SPECIES_ARTWORK_BUCKET}/${path}?${params.toString()}`;
}
