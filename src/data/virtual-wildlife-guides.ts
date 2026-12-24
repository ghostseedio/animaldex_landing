import "server-only";
import {createSupabaseServerClient} from "@/lib/supabase/server";
import {readSupabaseRpc, type SupabaseRead} from "@/lib/supabase-http";
import {cachedPublicRead, publicReadTtlMs} from "@/lib/public-read-cache";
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
    return {kind: "public", guides: await getPublicWildlifeGuides({userId, limit: 50})};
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
        (read) => !read.ok && read.gap === "failed"
    );
}

/** The rows of a list read; a read with no answer is no rows, and has said so in the log. */
function rowsOf<T>(read: SupabaseRead<T[]>): T[] {
    return read.ok && Array.isArray(read.value) ? read.value : [];
}

/** The guide a read came back with, or null when the database says there is no such public guide. A failed read throws: "gone" would put a 404 in the guide's place. */
function guideOf(read: SupabaseRead<GuideDetail | null>): GuideDetail | null {
    if (!read.ok && read.gap === "failed") throw new Error("The guide could not be read.");
    return read.ok && read.value && typeof read.value === "object" && "id" in read.value ? read.value : null;
}

/**
 * Published, public virtual guides. Empty until the owner turns on
 * `virtual_guide_config.public_enabled`, so every caller must handle [].
 */
export async function getPublicWildlifeGuides(query: PublicGuideQuery = {}): Promise<GuideCard[]> {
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

/**
 * Where explorers saw a species in the wild. Threatened species only list
 * countries. Cached for a day, like the animal pages that show it.
 */
export async function getPublicSpeciesSightings(speciesProfileId: string): Promise<SpeciesSightings | null> {
    const read = await publicRpc<SpeciesSightings>(
        "get_public_species_sightings",
        {p_species_profile_id: speciesProfileId, p_limit: 8},
        86400,
        ["species-sightings"]
    );
    return read.ok && Array.isArray(read.value?.places) ? read.value : null;
}

/** Public guides for a location page: by country, or near the place's centre. */
export function getPublicWildlifeGuidesForLocation(query: GuideLocationQuery) {
    return getPublicWildlifeGuides(query.kind === "country"
        ? {countryCode: query.countryCode, limit: 50}
        : {near: {lat: query.lat, lng: query.lng, radiusM: query.radiusM}, limit: 50});
}

/** Every public guide, paged by publish date (sitemap and index page). */
export async function getAllPublicWildlifeGuides(maxPages = 40): Promise<GuideCard[]> {
    const guides: GuideCard[] = [];
    let cursor: string | null = null;
    for (let page = 0; page < maxPages; page += 1) {
        const rows: GuideCard[] = rowsOf(await publicRpc<GuideCard[]>("get_public_wildlife_guides", {p_cursor: cursor, p_limit: 50}, 300, ["public-wildlife-guides"]));
        guides.push(...rows);
        const next: string | undefined = rows[rows.length - 1]?.publishedAt;
        if (rows.length < 50 || !next || next === cursor) break;
        cursor = next;
    }
    return Array.from(new Map(guides.map((guide) => [guide.id, guide])).values());
}

/** One public guide, at most a few minutes old; null once its author or a moderator has taken it down. Throws when it cannot be read. */
export async function getPublicWildlifeGuide(listingId: string): Promise<GuideDetail | null> {
    return guideOf(await publicRpc<GuideDetail | null>("get_public_wildlife_guide", {p_listing_id: listingId}, 300, [`public-wildlife-guide-${listingId}`]));
}

/** The same guide as the database has it this moment, never a kept copy: what a buyer is about to pay for. */
export async function getLivePublicWildlifeGuide(listingId: string): Promise<GuideDetail | null> {
    return guideOf(await readSupabaseRpc<GuideDetail | null>("get_public_wildlife_guide", {p_listing_id: listingId}, {cache: "no-store"}));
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
