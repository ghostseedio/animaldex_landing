/**
 * Lists with a page of their own in another language, by their English slug. Only addresses, because the browser reads
 * this file too; the words are in src/data (dangerous-animals-pt.ts). Not a site language: these pages stand at their
 * literal address under the default one, like the translated copies of the overview (tier-list-hub-translations.ts).
 */
export const TRANSLATED_LISTS = {
    "most-dangerous-animals": {pt: "/pt/tier-list/animais-mais-perigosos-do-mundo"}
} as const;

type TranslatedListSlug = keyof typeof TRANSLATED_LISTS;

const EVERY_PAGE = (Object.keys(TRANSLATED_LISTS) as TranslatedListSlug[]).flatMap((slug) =>
    Object.entries(TRANSLATED_LISTS[slug]).map(([language, path]) => ({slug, language, path})));

/** Every such page, with the list it belongs to. */
export function translatedListPages() {
    return EVERY_PAGE;
}

/** The page of a list in this language, or null where there is only the English one. */
export function translatedListPath(slug: string, language: string): string | null {
    return EVERY_PAGE.find((page) => page.slug === slug && page.language === language)?.path ?? null;
}

/** The list and language an address belongs to. */
export function translatedListAt(path: string): {slug: TranslatedListSlug; language: string} | null {
    return EVERY_PAGE.find((page) => page.path === path) ?? null;
}

/** The hreflang map both pages of a translated list carry, or null for a list in English only. */
export function listLanguageAlternates(slug: string): Record<string, string> | null {
    const translated = EVERY_PAGE.filter((page) => page.slug === slug);
    if (translated.length === 0) return null;
    const english = `/tier-list/${slug}`;
    return {en: english, ...Object.fromEntries(translated.map((page) => [page.language, page.path])), "x-default": english};
}
