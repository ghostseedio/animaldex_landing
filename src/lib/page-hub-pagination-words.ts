/**
 * The public hubs' page numbers (`(composited)/_components/hub-pagination-nav.tsx`: /animal-trials,
 * /animal-frequencies, /animal-hybrids, /rankings), in the reader's words: English here, the locale's
 * `pageHubPagination` namespace over it, key by key.
 */
export const PAGE_HUB_PAGINATION_WORDS_EN = {
    pageOf: "Page {page} of {total}",
    previous: "Previous",
    next: "Next",
    goToPage: "Go to page {page}"
};

export type PageHubPaginationWords = typeof PAGE_HUB_PAGINATION_WORDS_EN;

export function pageHubPaginationWords(raw: unknown): PageHubPaginationWords {
    const given = raw && typeof raw === "object" && !Array.isArray(raw) ? raw as Record<string, unknown> : {};
    return Object.fromEntries(Object.entries(PAGE_HUB_PAGINATION_WORDS_EN).map(([key, value]) => {
        const candidate = given[key];
        return [key, typeof candidate === "string" && candidate.trim() ? candidate : value];
    })) as PageHubPaginationWords;
}

/** "Page {page} of {total}": fills `{name}` tokens from `values`; an unknown token stays as written. */
export function fillHubPagination(text: string, values: Record<string, string | number>): string {
    return text.replace(/\{(\w+)\}/g, (match, name: string) => (name in values ? String(values[name]) : match));
}
