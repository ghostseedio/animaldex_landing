import "server-only";
import {arkIconAlias, arkIconlessSlugs, type ArkIconProfile} from "@/lib/ark-icons";
import type {ArtworkIndex} from "@/data/species-artwork-resolution";
import {getSupabaseHeaders, getSupabaseServerReadKey, getSupabaseUrl} from "@/lib/supabase-http";

/** As long as the bucket listing is kept (`species-artwork-index.ts`): an icon uploaded since is found within this. */
const TTL_MS = 30 * 60 * 1000;
/** A failed read is not asked again for this long (the answer goes out meanwhile with the generic figure). */
const RETRY_MS = 60 * 1000;
/** Ids per request: a uuid is 37 characters of the address. */
const IDS_PER_READ = 100;
const COLUMNS = "id,landing_page_slug,normalized_identity_key,display_name,animal_name,refined_identity,scientific_name";

/** Rows per request of the Ark's kinds, and requests at most. */
const KINDS_PER_READ = 1000;
const KINDS_MAX_READS = 10;

type Kind = {model_slug: string; species_profile_id: string};
type Memo = {
    artwork: object;
    at: number;
    found: Map<string, string | null>;
    retryAt: number;
    pending: Promise<void> | null;
    /** Every kind the Ark knows looked up (`arkIconFileOf`): once per listing, by whoever asks first. */
    kinds: Promise<boolean> | null;
    kindsRetryAt: number;
};
let memo: Memo | null = null;

/**
 * The icon files of species whose Ark slug has none (`/api/ark/voyage`): for each model slug in `missing`, the file
 * the bucket holds under another of the species' own names (`arkIconAlias`: page slug, identity key, names, scientific
 * name), read from `species_profiles` (those columns only, the service key as the other Ark reads) for the species
 * aboard under that slug. Kept in memory as long as the listing is (a species is read once per window, found or not;
 * the listing's identity ends it with the listing); a species that cannot be read is simply left out, and the answer
 * keeps the generic figure for it, as before.
 */
export async function readArkIconAliases(animals: ReadonlyArray<{model_slug: string; species_profile_id: string}>, missing: readonly string[], artwork: ArtworkIndex): Promise<Map<string, string>> {
    const state = memoOf(artwork);
    const todo = () => missing.filter((slug) => !state.found.has(slug));
    if (state.pending) await state.pending;
    if (todo().length && Date.now() >= state.retryAt) {
        state.pending = load(state, animals, todo(), artwork).finally(() => {
            state.pending = null;
        });
        await state.pending;
    }
    const aliases = new Map<string, string>();
    for (const slug of missing) {
        const file = state.found.get(slug);
        if (file) aliases.set(slug, file);
    }
    return aliases;
}

function memoOf(artwork: ArtworkIndex): Memo {
    const now = Date.now();
    if (!memo || memo.artwork !== artwork || now - memo.at >= TTL_MS) memo = {artwork, at: now, found: new Map(), retryAt: 0, pending: null, kinds: null, kindsRetryAt: 0};
    return memo;
}

/**
 * The same second name for one Ark slug by itself (`/api/species-artwork/<slug>?own=ark`), aboard or gone: `file` is the
 * drawing's name without `.webp`, or null when it has none. No question per request: the memo above answers, and what it
 * lacks is read for all of the Ark's kinds at once, one time per listing (`voyage_species`, then their names). `sure` is
 * false while that could not be read: the answer is then not to be kept for long.
 */
export async function arkIconFileOf(slug: string, artwork: ArtworkIndex): Promise<{file: string | null; sure: boolean}> {
    const name = slug.trim().toLowerCase();
    const state = memoOf(artwork);
    let sure = true;
    if (!state.found.has(name)) {
        if (!state.kinds && Date.now() >= state.kindsRetryAt) {
            state.kinds = findAll(state, artwork).catch(() => false).then((done) => {
                if (!done) {
                    state.kinds = null;
                    state.kindsRetryAt = Date.now() + RETRY_MS;
                }
                return done;
            });
        }
        sure = state.kinds ? await state.kinds : false;
    }
    return {file: state.found.get(name) ?? null, sure: sure || state.found.has(name)};
}

/** Reads the Ark's kinds and looks up those without a file at their own slug; false when a read failed. */
async function findAll(state: Memo, artwork: ArtworkIndex): Promise<boolean> {
    const url = getSupabaseUrl();
    const key = getSupabaseServerReadKey();
    if (!url || !key) return false;
    const kinds: Kind[] = [];
    for (let page = 0; page < KINDS_MAX_READS; page += 1) {
        const response = await fetch(`${url}/rest/v1/voyage_species?select=species_profile_id,model_slug&model_slug=not.is.null&order=species_profile_id&limit=${KINDS_PER_READ}&offset=${page * KINDS_PER_READ}`, {headers: getSupabaseHeaders(key), cache: "no-store"});
        if (!response.ok) return false;
        const rows = (await response.json()) as Kind[];
        kinds.push(...rows);
        if (rows.length < KINDS_PER_READ) break;
    }
    const missing = arkIconlessSlugs(kinds, artwork.bySlug).filter((slug) => !state.found.has(slug));
    if (missing.length) await load(state, kinds, missing, artwork);
    return missing.every((slug) => state.found.has(slug));
}

async function load(state: Memo, animals: ReadonlyArray<{model_slug: string; species_profile_id: string}>, slugs: readonly string[], artwork: ArtworkIndex): Promise<void> {
    const url = getSupabaseUrl();
    const key = getSupabaseServerReadKey();
    if (!url || !key) {
        state.retryAt = Date.now() + RETRY_MS;
        return;
    }
    const wanted = new Set(slugs);
    const idsBySlug = new Map<string, Set<string>>();
    for (const {model_slug: slug, species_profile_id: id} of animals) {
        if (!wanted.has(slug) || !/^[0-9a-f-]{36}$/i.test(id)) continue;
        const ids = idsBySlug.get(slug);
        if (ids) ids.add(id);
        else idsBySlug.set(slug, new Set([id]));
    }
    const all = Array.from(new Set(Array.from(idsBySlug.values()).flatMap((ids) => Array.from(ids))));
    const profiles = new Map<string, ArkIconProfile>();
    try {
        const headers = getSupabaseHeaders(key);
        const reads: Array<Promise<void>> = [];
        for (let at = 0; at < all.length; at += IDS_PER_READ) {
            const list = all.slice(at, at + IDS_PER_READ).join(",");
            reads.push(
                fetch(`${url}/rest/v1/species_profiles?select=${COLUMNS}&id=in.(${list})`, {headers, cache: "no-store"}).then(async (response) => {
                    if (!response.ok) throw new Error(`species_profiles ${response.status}`);
                    for (const row of (await response.json()) as Array<ArkIconProfile & {id: string}>) profiles.set(row.id, row);
                })
            );
        }
        await Promise.all(reads);
    } catch (error) {
        console.warn("[ark] icon names could not be read", error instanceof Error ? error.message.slice(0, 120) : "failed");
        state.retryAt = Date.now() + RETRY_MS;
        return;
    }
    for (const slug of slugs) {
        const named = Array.from(idsBySlug.get(slug) ?? []).flatMap((id) => profiles.get(id) ?? []);
        state.found.set(slug, arkIconAlias(named, artwork));
    }
}
