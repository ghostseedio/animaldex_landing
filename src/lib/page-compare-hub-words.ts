/**
 * The /comparisons index and /support index chrome that the page files wrote in code, in the reader's
 * language (Translations 48 web, batch 3). English here, the locale's `pageCompareHub` over it, key by
 * key (same pattern as app-shell-words). The comparisons index already reads its headings, filters and
 * buttons from the locale's `comparisons` namespace, and the Help Center index reads its headings,
 * search words and metadata from `data/support-content`; this file holds what those two left in code.
 * Animal names, the comparison cards' stat labels and the Help Center articles and category titles
 * (`data/support-content`) stay as they are.
 */

export const PAGE_COMPARE_HUB_WORDS_EN = {
    /** /comparisons: a popular-pair chip ("Tiger vs Lion"); the names are the data's. */
    pairChip: "{animalA} vs {animalB}",

    /** /support: the Open Graph image's alt text, two landmarks' labels, the account-control eyebrow and the app-update strip. */
    supportOgAlt: "AnimalDex Help Center",
    supportSearchAria: "Search help articles",
    /** The search box while it looks. */
    supportSearching: "Searching",
    supportTopicsAria: "Popular help topics",
    supportAccountControl: "Account control",
    supportLatestTitle: "Get the latest AnimalDex version",
    supportLatestBody: "Updates include reliability fixes and identification improvements.",
    /** The FAQPage JSON-LD's link label when an item gives none. */
    supportLearnMore: "Learn more"
};

export type PageCompareHubWords = typeof PAGE_COMPARE_HUB_WORDS_EN;

export function pageCompareHubWords(raw: unknown): PageCompareHubWords {
    const given = raw && typeof raw === "object" && !Array.isArray(raw) ? raw as Record<string, unknown> : {};
    return Object.fromEntries(Object.entries(PAGE_COMPARE_HUB_WORDS_EN).map(([key, value]) => {
        const candidate = given[key];
        return [key, typeof candidate === "string" && candidate.trim() ? candidate : value];
    })) as PageCompareHubWords;
}

/** "{animalA} vs {animalB}": fills `{name}` tokens from `values`; an unknown token stays as written. */
export function fillCompareHub(text: string, values: Record<string, string | number>): string {
    return text.replace(/\{(\w+)\}/g, (match, name: string) => (name in values ? String(values[name]) : match));
}
