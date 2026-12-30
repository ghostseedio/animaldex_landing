import {drawingFileName, drawingVersion} from "@/lib/drawing-versions";
import {getSiteUrl} from "@/lib/site";

/**
 * The same-origin path of a species' own artwork (SEO pass 2, 2026-11-21).
 * Supabase storage answers every public object with `x-robots-tag: none`, so
 * Google Images could not index a single species picture; this path serves the
 * same bytes from animaldex.app without it (`src/app/img/species/[file]/route.ts`).
 */
export const SPECIES_IMAGE_PATH_PREFIX = "/img/species/";

/** Slugs the route accepts: the catalogue's lowercase kebab-case, nothing else. */
export const SPECIES_IMAGE_SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/** `/img/species/red-fox.webp`; a drawing that was replaced has its number in the name (drawing-versions.ts). */
export function speciesImagePath(slug: string): string {
    return `${SPECIES_IMAGE_PATH_PREFIX}${drawingFileName(slug.trim().toLowerCase())}`;
}

export function speciesImageUrl(slug: string): string {
    return new URL(speciesImagePath(slug), getSiteUrl()).toString();
}

/**
 * `red-fox.webp` → `red-fox`, and `barbary-dove.2.webp` → `barbary-dove` as long as there was such a version: pages stored
 * before the next one still ask for it. Anything else (a version that never was, another extension, a path, odd characters,
 * over 120 characters) → null.
 */
export function parseSpeciesImageFile(file: string): string | null {
    const [, slug = "", version = "1"] = /^(.{1,120}?)(?:\.([2-9]|[1-9]\d))?\.webp$/.exec(file) ?? [];
    return SPECIES_IMAGE_SLUG.test(slug) && Number(version) <= drawingVersion(slug) ? slug : null;
}
