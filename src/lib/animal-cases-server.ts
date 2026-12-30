import {ANIMAL_CASE_COLUMNS, decodeAnimalCase, type AnimalCase} from "@/lib/animal-cases";
import {getSupabaseHeaders, getSupabaseServerReadKey, getSupabaseUrl} from "@/lib/supabase-http";

const ANIMAL_CASE_TIMEOUT_MS = 6_000;

/**
 * Published rows of `animal_cases`. The server's key can read every column and every row of that table, drafts and our own
 * notes included, so what may be seen is written into every question: named columns, and only what is published.
 */
async function readPublishedCases(select: string, filter: Record<string, string>, revalidate: number): Promise<unknown[]> {
    const supabaseUrl = getSupabaseUrl();
    const key = getSupabaseServerReadKey();
    if (!supabaseUrl || !key) return [];

    const search = new URLSearchParams({select, kind: "eq.case", status: "eq.published", ...filter});
    try {
        const response = await fetch(`${supabaseUrl}/rest/v1/animal_cases?${search.toString()}`, {
            headers: getSupabaseHeaders(key, {Accept: "application/json"}),
            next: {revalidate},
            signal: AbortSignal.timeout(ANIMAL_CASE_TIMEOUT_MS)
        });
        const rows: unknown = response.ok ? await response.json() : null;
        return Array.isArray(rows) ? rows : [];
    } catch {
        return [];
    }
}

/** The database never gives more rows in one answer. */
const ROWS_PER_ANSWER = 1_000;

/** The addresses of all animals with a published case. */
async function readPublishedSlugs(revalidate: number): Promise<Set<unknown>> {
    const slugs = new Set<unknown>();
    for (let offset = 0; ; offset += ROWS_PER_ANSWER) {
        const rows = await readPublishedCases("slug", {order: "slug", limit: String(ROWS_PER_ANSWER), offset: String(offset)}, revalidate);
        rows.forEach((row) => slugs.add((row as {slug?: unknown} | null)?.slug));
        if (rows.length < ROWS_PER_ANSWER) return slugs;
    }
}

/**
 * The published case of an animal, by the address of its lesson page (or of its animal page, where it has no lesson page).
 *
 * A case is an extra on a page that stands without it: no table, no row, no answer or a row with a hole in it all mean "no
 * case". Which animals have one is a short list that all pages share, so the ones without ask nothing of their own.
 * `revalidate` is the ISR window of the reads; on a static page it also lowers the route's own, so callers there pass the page's.
 */
export async function fetchAnimalCase(slug: string, {revalidate}: {revalidate: number}): Promise<AnimalCase | null> {
    if (!(await readPublishedSlugs(revalidate)).has(slug)) return null;

    const [row] = await readPublishedCases(ANIMAL_CASE_COLUMNS, {slug: `eq.${slug}`, limit: "1"}, revalidate);
    return decodeAnimalCase(row);
}
