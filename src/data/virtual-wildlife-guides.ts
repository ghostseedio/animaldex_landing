import "server-only";
import {createSupabaseServerClient} from "@/lib/supabase/server";
import {readFailed, readSupabaseRows, readSupabaseRpc, retryRead, type SupabaseRead, type SupabaseReadGap} from "@/lib/supabase-http";
import {cachedPublicRead, publicReadTtlMs} from "@/lib/public-read-cache";
import {isSeoSsgRemoteForbidden} from "@/lib/seo-ssg-remote-guard";
import type {GuideBought, GuideCard, GuideDetail, GuideEarnings, GuideSale, MyWildlifeGuides} from "@/lib/virtual-wildlife-guides";
import type {GuideLocationQuery} from "@/data/wildlife-guide-locations";

export type PublicGuideQuery = {
    userId?: string | null;
    speciesProfileId?: string | null;
    countryCode?: string | null;
    near?: {lat: number; lng: number; radiusM?: number} | null;
    limit?: number;
    /** Seconds; animal pages refresh daily and pass 86400 so guides don't refresh them sooner. */
    revalidate?: number;
};

/** Public wild sightings of one species by town-level place (get_public_species_sightings). */
export type SpeciesSightings = {
    threatened: boolean;
    sightingCount: number;
    explorerCount: number;
    monthCounts: number[];
    places: {place?: string; countryCode?: string; sightings: number; explorers: number; months?: number[]; lastSeenMonth?: string}[];
};

/**
 * The profile Shop's guides. The owner gets every guide (all states), the
 * places still growing into one and their sharing settings; anyone else gets
 * the person's public guides. Null when the owner's list could not be read.
 */
export type VirtualGuideProfile =
    | {kind: "owner"; mine: MyWildlifeGuides | null}
    | {kind: "public"; guides: GuideCard[]};

export async function getVirtualGuideProfile(userId: string, isOwner: boolean): Promise<VirtualGuideProfile> {
    if (isOwner) {
        const supabase = createSupabaseServerClient();
        if (!supabase) return {kind: "owner", mine: null};
        const {data, error} = await supabase.rpc("get_my_wildlife_guides");
        if (error || !data || typeof data !== "object") return {kind: "owner", mine: null};
        return {kind: "owner", mine: normalizeMyGuides(data as Record<string, unknown>)};
    }
    // (Their profile is made for each visitor: it opens without the guides rather than not at all.)
    return {kind: "public", guides: await getPublicWildlifeGuides({userId, limit: 50}).catch(() => [])};
}

export function normalizeMyGuides(payload: Record<string, unknown>): MyWildlifeGuides {
    const settings = (payload.settings ?? {}) as Record<string, unknown>;
    return {
        settings: {
            autoPublish: typeof settings.autoPublish === "boolean" ? settings.autoPublish : true,
            ...(typeof settings.noticeAcknowledgedAt === "string" ? {noticeAcknowledgedAt: settings.noticeAcknowledgedAt} : {}),
            ...(typeof settings.locationVisibility === "string" ? {locationVisibility: settings.locationVisibility} : {}),
            ...(typeof settings.termsAccepted === "boolean" ? {termsAccepted: settings.termsAccepted} : {}),
            ...(typeof settings.termsVersion === "string" ? {termsVersion: settings.termsVersion} : {})
        },
        publicEnabled: payload.publicEnabled === true,
        minSpecies: typeof payload.minSpecies === "number" ? payload.minSpecies : 3,
        guides: Array.isArray(payload.guides) ? payload.guides as GuideCard[] : [],
        growing: Array.isArray(payload.growing) ? payload.growing as MyWildlifeGuides["growing"] : [],
        deleted: Array.isArray(payload.deleted) ? payload.deleted as MyWildlifeGuides["growing"] : [],
        sales: Array.isArray(payload.sales) ? payload.sales as GuideSale[] : [],
        ...(payload.earnings && typeof payload.earnings === "object" ? {earnings: payload.earnings as GuideEarnings} : {})
    };
}

/**
 * A public read, kept in the process (`public-read-cache.ts`: a crawl of the species and location pages costs a read
 * per window). "Not there" is an answer and is kept as one; only a read that failed leaves the last good answer.
 */
function publicRpc<T>(name: string, args: Record<string, unknown>, revalidate: number, tags: string[]): Promise<SupabaseRead<T>> {
    return cachedPublicRead(
        `guides:${name}:${JSON.stringify(args)}`,
        publicReadTtlMs(revalidate),
        () => readSupabaseRpc<T>(name, args, {next: {revalidate, tags}}),
        readFailed
    );
}

/** Seconds. The animal pages are made again once a day, and no read of theirs makes them again sooner. */
const DAY_S = 86_400;
/** Seconds. Guide pages are drawn for every visitor, from an answer the process keeps this long. */
const GUIDE_S = 300;

/**
 * Making a release's pages, not serving them. A build makes every animal's page, so it asks once for all animals; a
 * server makes a page again now and then, and asks for that animal.
 */
const isBuild = isSeoSsgRemoteForbidden;

const unreadable = (what: string) => new Error(`${what} could not be read.`);

/**
 * The rows of a list read. A read that failed throws: an animal's page is then kept as it is, guides and all, and a page
 * drawn for each visitor says that something went wrong, not that there are no guides. A build has no page to keep and
 * goes on without.
 */
function rowsOf<T>(read: SupabaseRead<T[]>): T[] {
    if (readFailed(read) && !isBuild()) throw unreadable("The guides");
    return read.ok && Array.isArray(read.value) ? read.value : [];
}

/** The guide a read came back with, or null when the database says there is no such public guide. A failed read throws: "gone" would show "unavailable" and tell search engines to drop the page. */
function guideOf(read: SupabaseRead<GuideDetail | null>): GuideDetail | null {
    if (readFailed(read)) throw unreadable("The guide");
    return read.ok && read.value && typeof read.value === "object" && "id" in read.value ? read.value : null;
}

const GUIDES_A_PAGE = 50;
const GUIDE_PAGES = 40;

/** Every public guide, newest first, and why the list stops short if it does. */
async function listPublicGuides(revalidate: number): Promise<{guides: GuideCard[]; gap: SupabaseReadGap | null}> {
    // (On a server a visitor may be waiting for it: one try.)
    const tries = isBuild() ? 3 : 1;
    const guides = new Map<string, GuideCard>();
    let cursor: string | null = null;
    for (let page = 0; page < GUIDE_PAGES; page += 1) {
        const args: Record<string, unknown> = {p_cursor: cursor, p_limit: GUIDES_A_PAGE};
        const read = await retryRead(() => readSupabaseRpc<GuideCard[]>("get_public_wildlife_guides", args, {next: {revalidate, tags: ["public-wildlife-guides"]}}), tries);
        if (!read.ok) return {guides: Array.from(guides.values()), gap: read.gap};
        const rows = rowsOf(read);
        const known = guides.size;
        for (const guide of rows) if (!guides.has(guide.id)) guides.set(guide.id, guide);
        const last: string | null | undefined = rows[rows.length - 1]?.publishedAt;
        if (rows.length < GUIDES_A_PAGE || !last) break;
        if (guides.size === known) {
            console.warn(`[wildlife-guides] more than ${GUIDES_A_PAGE} guides share the moment ${last}: those past the first ${GUIDES_A_PAGE} are not listed`);
            break;
        }
        // The database gives the guides before the cursor. Guides published together share a moment (39 did on launch
        // day), so the next page starts just after the last one's: the ones already here are known by their id.
        cursor = new Date(Date.parse(last) + 1).toISOString();
    }
    return {guides: Array.from(guides.values()), gap: null};
}

/** The guides that cover each animal, newest first, and the species that an animal's own page stands for (a breed's is its species). */
type GuidesBySpecies = {guides: Map<string, GuideCard[]>; speciesOf: Map<string, string>};

const GUIDES_AT_ONCE = 6;
const SPECIES_A_READ = 100;
/** Kinds of profile the database does not take to their species (its `guide_canonical_terminal_species_id`). */
const OWN_SPECIES_KINDS = new Set(["domestic_parent", "genus", "group"]);

/**
 * Made from the whole list and one read per guide: the list names only a guide's top animals, the guide names all of
 * them. A few reads at a time, straight from the database: about 60 for 58 guides (Dec 2026), whatever the number of
 * animal pages, where a build used to ask once for each of 2,470.
 */
async function loadGuidesBySpecies(): Promise<SupabaseRead<GuidesBySpecies>> {
    const list = await listPublicGuides(DAY_S);
    if (list.gap) return {ok: false, gap: list.gap};
    const next = {revalidate: DAY_S, tags: ["public-wildlife-guides"]};
    const guides = new Map<string, GuideCard[]>();
    for (let i = 0; i < list.guides.length; i += GUIDES_AT_ONCE) {
        const some = list.guides.slice(i, i + GUIDES_AT_ONCE);
        const opened = await Promise.all(some.map((guide) => retryRead(() => readSupabaseRpc<GuideDetail | null>("get_public_wildlife_guide", {p_listing_id: guide.id}, {next}))));
        for (let n = 0; n < some.length; n++) {
            const read = opened[n];
            if (!read.ok) return read;
            // (Null: taken down since the list was read.)
            for (const id of new Set(read.value?.species.map((animal) => animal.speciesProfileId))) guides.set(id, [...(guides.get(id) ?? []), some[n]]);
        }
    }
    const speciesOf = new Map<string, string>();
    const species = Array.from(guides.keys());
    for (let i = 0; i < species.length; i += SPECIES_A_READ) {
        const query = new URLSearchParams({
            select: "id,canonical_species_profile_id,identity_kind",
            canonical_species_profile_id: `in.(${species.slice(i, i + SPECIES_A_READ).join(",")})`
        });
        const read = await retryRead(() => readSupabaseRows<{id: string; canonical_species_profile_id: string; identity_kind: string | null}>("species_profiles", query, {next}));
        if (!read.ok) return read;
        for (const row of read.value) {
            if (!OWN_SPECIES_KINDS.has((row.identity_kind ?? "").trim().toLowerCase())) speciesOf.set(row.id, row.canonical_species_profile_id);
        }
    }
    return {ok: true, value: {guides, speciesOf}};
}

/** The public guides that cover an animal, or null when that could not be worked out. */
async function guidesCovering(speciesProfileId: string): Promise<GuideCard[] | null> {
    const read = await cachedPublicRead("guides:by-species", publicReadTtlMs(DAY_S), loadGuidesBySpecies, readFailed);
    if (!read.ok) return null;
    const id = speciesProfileId.toLowerCase();
    return read.value.guides.get(read.value.speciesOf.get(id) ?? id) ?? [];
}

/**
 * Published, public virtual guides. Empty until the owner turns on
 * `virtual_guide_config.public_enabled`, so every caller must handle [].
 * Throws when they could not be read: never [] for guides that are there.
 */
export async function getPublicWildlifeGuides(query: PublicGuideQuery = {}): Promise<GuideCard[]> {
    if (isBuild() && query.speciesProfileId && !query.userId && !query.countryCode && !query.near) {
        const covering = await guidesCovering(query.speciesProfileId);
        if (covering) return covering.slice(0, Math.max(query.limit ?? 50, 1));
        // (It could not be worked out for every animal: this one's own read, below.)
    }
    const body = {
        p_user_id: query.userId ?? null,
        p_species_profile_id: query.speciesProfileId ?? null,
        p_country_code: query.countryCode ? query.countryCode.toUpperCase() : null,
        p_near_lat: query.near?.lat ?? null,
        p_near_lng: query.near?.lng ?? null,
        p_radius_m: query.near?.radiusM ?? 50000,
        p_cursor: null,
        p_limit: Math.min(Math.max(query.limit ?? 50, 1), 50)
    };
    const tags = ["public-wildlife-guides", ...(query.userId ? [`public-wildlife-guides-${query.userId}`] : [])];
    return rowsOf(await publicRpc<GuideCard[]>("get_public_wildlife_guides", body, query.revalidate ?? 300, tags));
}

/** What the database says of a species nobody has seen. */
const NO_SIGHTINGS: SpeciesSightings = {threatened: false, sightingCount: 0, explorerCount: 0, monthCounts: Array.from({length: 12}, () => 0), places: []};

/**
 * Where explorers saw a species in the wild. Threatened species only list
 * countries. Cached for a day, like the animal pages that show it.
 *
 * In a build one read answers for every species. Until the database has it (handoff/animaldex-migrations), or when it
 * fails, each is asked about on its own.
 */
export async function getPublicSpeciesSightings(speciesProfileId: string): Promise<SpeciesSightings | null> {
    const places = {p_limit: 8}, tags = ["species-sightings"];
    if (isBuild()) {
        const all = await publicRpc<Record<string, SpeciesSightings> | null>("get_public_species_sightings_all", places, DAY_S, tags);
        if (all.ok && all.value) return all.value[speciesProfileId.toLowerCase()] ?? NO_SIGHTINGS;
    }
    const read = await publicRpc<SpeciesSightings>("get_public_species_sightings", {p_species_profile_id: speciesProfileId, ...places}, DAY_S, tags);
    return read.ok && Array.isArray(read.value?.places) ? read.value : null;
}

/** Public guides for a location page: by country, or near the place's centre. */
export function getPublicWildlifeGuidesForLocation(query: GuideLocationQuery) {
    return getPublicWildlifeGuides(query.kind === "country"
        ? {countryCode: query.countryCode, limit: 50}
        : {near: {lat: query.lat, lng: query.lng, radiusM: query.radiusM}, limit: 50});
}

/** Every public guide (sitemap and index page), newest first. Throws when any could not be read: a shorter list would take guides off both. */
export async function getAllPublicWildlifeGuides(): Promise<GuideCard[]> {
    const {guides, gap} = await cachedPublicRead("guides:all", publicReadTtlMs(GUIDE_S), () => listPublicGuides(GUIDE_S), (list) => list.gap === "failed");
    if (gap === "failed") throw unreadable("The guides");
    return guides;
}

const readGuide = (listingId: string) => readSupabaseRpc<GuideDetail | null>("get_public_wildlife_guide", {p_listing_id: listingId}, {cache: "no-store"});

/**
 * One public guide, at most a few minutes old; null once its author or a moderator has taken it down. Throws when it
 * cannot be read. (Kept by the process only: kept by Next as well, a guide taken down was shown for one round more.)
 */
export async function getPublicWildlifeGuide(listingId: string): Promise<GuideDetail | null> {
    return guideOf(await cachedPublicRead(`guides:one:${listingId}`, publicReadTtlMs(GUIDE_S), () => readGuide(listingId), readFailed));
}

/** The same guide as the database has it this moment, never a kept copy: what a buyer is about to pay for. */
export async function getLivePublicWildlifeGuide(listingId: string): Promise<GuideDetail | null> {
    return guideOf(await readGuide(listingId));
}

export async function getMyWildlifeGuides(): Promise<MyWildlifeGuides | null> {
    const supabase = createSupabaseServerClient();
    if (!supabase) return null;
    const {data, error} = await supabase.rpc("get_my_wildlife_guides");
    if (error || !data || typeof data !== "object") return null;
    return normalizeMyGuides(data as Record<string, unknown>);
}

export async function getMyWildlifeGuide(listingId: string): Promise<GuideDetail | null> {
    const supabase = createSupabaseServerClient();
    if (!supabase) return null;
    const {data, error} = await supabase.rpc("get_my_wildlife_guide", {p_listing_id: listingId});
    if (error || !data || typeof data !== "object") return null;
    return data as GuideDetail;
}

/** Guides the signed-in person bought, newest first (refunded ones too). */
export async function getMyWildlifeGuidePurchases(): Promise<GuideBought[]> {
    const supabase = createSupabaseServerClient();
    if (!supabase) return [];
    const {data, error} = await supabase.rpc("get_my_wildlife_guide_purchases");
    if (error || !Array.isArray(data)) return [];
    return data as GuideBought[];
}

/** A guide the signed-in person bought, even if the author has since paused it. */
export async function getBoughtWildlifeGuide(listingId: string): Promise<GuideDetail | null> {
    const supabase = createSupabaseServerClient();
    if (!supabase) return null;
    const {data, error} = await supabase.rpc("get_bought_wildlife_guide", {p_listing_id: listingId});
    if (error || !data || typeof data !== "object") return null;
    return data as GuideDetail;
}
