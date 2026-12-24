/**
 * An "updated" date moves only when the content changes (SEO plan, Dec 2026). The snapshot refresh used to take the
 * catalogue row's updated_at, which any database maintenance moves, and to date every hand-coded species page by the
 * day of the refresh.
 */

function sameContent(left: unknown, right: unknown): boolean {
    if (Object.is(left, right)) return true;
    if (typeof left !== "object" || typeof right !== "object" || !left || !right || Array.isArray(left) !== Array.isArray(right)) return false;
    const a = left as Record<string, unknown>;
    const b = right as Record<string, unknown>;
    const keys = new Set([...Object.keys(a), ...Object.keys(b)].filter((key) => a[key] !== undefined || b[key] !== undefined));
    return Array.from(keys).every((key) => sameContent(a[key], b[key]));
}

type Dated = {updatedAt?: string; publishedAt?: string};

/**
 * `next` with the dates it should carry: an entry whose content is what `previous` had keeps the previous dates
 * (`undatedSince` when that snapshot had none for it); a new or changed one is dated `today`.
 */
export function keepUnchangedDates<T extends Dated>(previous: T | null | undefined, next: T, today: string, undatedSince?: string): T {
    if (!previous) return {...next, updatedAt: next.updatedAt ?? today};
    const {updatedAt: previousUpdated, publishedAt: previousPublished, ...before} = previous;
    const {updatedAt: _updated, publishedAt: _published, ...after} = next;
    const published = previousPublished ?? next.publishedAt;
    return {
        ...next,
        ...(published ? {publishedAt: published} : {}),
        updatedAt: sameContent(before, after) ? previousUpdated ?? undatedSince ?? today : today
    };
}
