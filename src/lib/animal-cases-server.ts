import {ANIMAL_CASE_COLUMNS, caseChanged, decodeAnimalCase, type AnimalCase} from "@/lib/animal-cases";
import type {NewLesson} from "@/lib/ask-animaldex/old-lesson";
import {addressesOf, addressFilter, rowAtAddress} from "@/lib/current-address";
import {isSeoSsgRemoteForbidden} from "@/lib/seo-ssg-remote-guard";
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
 * For the sitemap: the day each published case last changed, under every address its animal has had. A table that does not
 * answer gives fewer days or none: the pages are then listed without one.
 */
export async function fetchAnimalCaseDates(revalidate: number): Promise<ReadonlyMap<string, string>> {
    const dates = new Map<string, string>();
    for (let offset = 0; ; offset += ROWS_PER_ANSWER) {
        const rows = await readPublishedCases("slug,updated_at,published_at", {order: "slug", limit: String(ROWS_PER_ANSWER), offset: String(offset)}, revalidate);
        rows.forEach((row) => {
            const slug = (row as {slug?: unknown} | null)?.slug;
            const changed = caseChanged(row);
            if (typeof slug === "string" && changed) dates.set(slug, changed);
        });
        if (rows.length < ROWS_PER_ANSWER) break;
    }
    // (A row under the address asked for counts before one under another.)
    new Map(dates).forEach((changed, slug) => addressesOf(slug).forEach((address) => {
        if (!dates.has(address)) dates.set(address, changed);
    }));
    return dates;
}

const NEW_LESSONS_KEPT_MS = 10 * 60_000;
const NEW_LESSONS_RETRY_MS = 60_000;
const NEW_LESSONS_TIMEOUT_MS = 2_500;

let newLessons: {until: number; bySlug: ReadonlyMap<string, NewLesson>} | null = null;

/**
 * The animals whose page has a new lesson that their data does not have yet, by address, with that lesson: the chats ask on every turn
 * (`ask-animaldex/old-lesson.ts`), so one short list is kept in this server's memory. (The routes that ask are dynamic, where
 * a fetch is not cached by Next.) A renamed animal is listed
 * under each of its addresses, whichever of them its row has. A table that does not answer leaves the last list, or none: the chat then works as before.
 */
export async function fetchNewLessonSlugs(): Promise<ReadonlyMap<string, NewLesson>> {
    if (newLessons && Date.now() < newLessons.until) return newLessons.bySlug;
    const supabaseUrl = getSupabaseUrl();
    const key = getSupabaseServerReadKey();
    if (!supabaseUrl || !key || isSeoSsgRemoteForbidden()) return new Map();

    const search = new URLSearchParams({select: "slug,word,sentence,motto", kind: "eq.case", status: "eq.published", "sections->>lesson": "eq.new", order: "slug", limit: String(ROWS_PER_ANSWER)});
    try {
        const response = await fetch(`${supabaseUrl}/rest/v1/animal_cases?${search.toString()}`, {
            headers: getSupabaseHeaders(key, {Accept: "application/json"}),
            next: {revalidate: NEW_LESSONS_KEPT_MS / 1000},
            signal: AbortSignal.timeout(NEW_LESSONS_TIMEOUT_MS)
        });
        const rows: unknown = response.ok ? await response.json() : null;
        if (!Array.isArray(rows)) throw new Error(`animal_cases ${response.status}`);
        const found = new Map(rows.flatMap((row): [string, NewLesson][] => {
            const {slug, word, sentence, motto} = (row ?? {}) as Record<string, unknown>;
            return typeof slug === "string" && typeof word === "string" && typeof sentence === "string"
                ? [[slug, {word, sentence, motto: typeof motto === "string" && motto.trim() ? motto : null}]]
                : [];
        }));
        const bySlug = new Map(found);
        found.forEach((lesson, slug) => addressesOf(slug).forEach((address) => {
            if (!bySlug.has(address)) bySlug.set(address, lesson);
        }));
        newLessons = {until: Date.now() + NEW_LESSONS_KEPT_MS, bySlug};
    } catch {
        newLessons = {until: Date.now() + NEW_LESSONS_RETRY_MS, bySlug: newLessons?.bySlug ?? new Map()};
    }
    return newLessons.bySlug;
}

/** For tests: the kept list is read anew. */
export function forgetNewLessonSlugs() {
    newLessons = null;
}

/**
 * The published case of an animal, by the address of its lesson page (or of its animal page, where it has no lesson page).
 *
 * A case is an extra on a page that stands without it: no table, no row, no answer or a row with a hole in it all mean "no
 * case". Which animals have one is a short list that all pages share, so the ones without ask nothing of their own.
 * A row under another address the animal has had counts as well (`current-address.ts`).
 * `revalidate` is the ISR window of the reads; on a static page it also lowers the route's own, so callers there pass the page's.
 */
export async function fetchAnimalCase(slug: string, {revalidate}: {revalidate: number}): Promise<AnimalCase | null> {
    const published = await readPublishedSlugs(revalidate);
    const addresses = addressesOf(slug);
    if (!addresses.some((address) => published.has(address))) return null;

    // (Every address again: the list may be older than a change of the address, or the row's answer.)
    const rows = await readPublishedCases(ANIMAL_CASE_COLUMNS, {slug: addressFilter(slug), limit: String(addresses.length)}, revalidate);
    return decodeAnimalCase(addresses.length === 1 ? rows[0] : rowAtAddress(rows, slug, (row) => (row as {slug?: string} | null)?.slug));
}
