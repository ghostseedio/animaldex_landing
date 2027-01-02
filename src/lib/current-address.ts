import renamedSpecies from "@/data/renamed-species-slugs.json";

/**
 * One animal, the address of its page today and the ones it had before (src/data/renamed-species-slugs.json).
 *
 * A release and the change in the database never happen in the same second, and answers are kept for up to a day. So
 * whoever asks the database by a page address asks for all of them, and whoever reads an address from it takes the
 * current one. Then a page, a chat or a picture is the same animal's before and after the change, in either order.
 */
const CURRENT = new Map(Object.entries(renamedSpecies.redirects as Record<string, string>));

const OLD = new Map<string, string[]>();
CURRENT.forEach((now, old) => OLD.set(now, [...OLD.get(now) ?? [], old]));

/** The address this one leads to today: itself, unless the page was renamed. */
export function currentAddress(slug: string): string {
    return CURRENT.get(slug) ?? slug;
}

/** Every address the same page has had: the one asked for, then today's, then the old ones. */
export function addressesOf(slug: string): string[] {
    const now = currentAddress(slug);
    return Array.from(new Set([slug, now, ...OLD.get(now) ?? []]));
}

/** A PostgREST filter for a column that holds a page address: `eq.lion`, or `in.(new,old)` for a renamed page. */
export function addressFilter(slug: string): string {
    const all = addressesOf(slug);
    return all.length === 1 ? `eq.${slug}` : `in.(${all.join(",")})`;
}

/** Of the rows such a question found, the one under the address that stands first in `addressesOf`. */
export function rowAtAddress<T>(rows: readonly T[], slug: string, addressOf: (row: T) => string | null | undefined): T | undefined {
    for (const address of addressesOf(slug)) {
        const row = rows.find((one) => addressOf(one) === address);
        if (row) return row;
    }
    return undefined;
}
