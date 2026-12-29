import englishOnlyLocationSlugs from "@/data/english-only-location-slugs.json";

/**
 * Location guides that exist in English only. Their text is not translated, so an Indonesian address would be a copy of
 * the English page: /id/locations/<slug> goes to the English page instead (middleware.ts), and lists on Indonesian pages
 * link there. The older guides keep their /id pages. Server and middleware only: the list is 8 KB.
 */
const slugs = new Set<string>(englishOnlyLocationSlugs as string[]);

export function isEnglishOnlyLocation(slug: string): boolean {
    return slugs.has(slug);
}

/** The English address for "/id/locations/<slug>" when that guide has no Indonesian page; null for every other path. */
export function englishOnlyLocationPath(pathname: string): string | null {
    const match = pathname.match(/^\/id\/locations\/([a-z0-9-]+)\/?$/);
    return match && slugs.has(match[1]) ? `/locations/${match[1]}` : null;
}
