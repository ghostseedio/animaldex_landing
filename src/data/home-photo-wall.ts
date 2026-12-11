import "server-only";

import {getCatalogSpeciesPower} from "@/lib/species-power";
import {getSpeciesBySlug} from "@/data/species";
import {toCaptureCardThumbnailRoute} from "@/lib/capture-card-thumbnail";
import {getCaptureImageRoute} from "@/lib/capture-storage-image";
import {discoverPostPath} from "@/lib/discover-post";
import {resolveCanonicalSlugFromIdentity} from "@/lib/species-life-stage-policy";
import {getSupabaseHeaders, getSupabasePublicKey, getSupabaseServiceKey, getSupabaseUrl} from "@/lib/supabase-http";
import {
    HOME_WALL_SIZE,
    dayOrder,
    isPossibleMinor,
    isWallRow,
    pickDistinct,
    wallDayKey,
    wallPlaceLabel,
    type HomeWallRow
} from "@/lib/home-photo-wall";

/** One real, public photo as the landing page shows it. Nothing but what the photo's own page already shows. */
export type HomeWallPhoto = {
    captureId: string;
    /** The photo's public page (`/p/capture-…`). */
    href: string;
    /** The card-sized (640 px) render, through the capture image route. */
    thumb: string;
    /** The medium (960 px) render, for the few photos shown big. */
    medium: string;
    animal: string;
    latin: string | null;
    place: string;
    handle: string;
    grade: number;
    /** The animal's lesson (name and line), when the catalog has one for its species. */
    lesson: {name: string; line: string} | null;
};

export type HomeWallData = {
    day: string;
    wall: HomeWallPhoto[];
    /** Two animals with a lesson, not on the wall: one for the three steps, one for "one lesson, shown". */
    stepsPhoto: HomeWallPhoto | null;
    lessonPhoto: HomeWallPhoto | null;
};

const EMPTY: HomeWallData = {day: "", wall: [], stepsPhoto: null, lessonPhoto: null};

const FEED_SELECT = [
    "capture_id", "user_id", "animal_name", "scientific_name", "normalized_identity_key", "identity_kind", "profile_username",
    "capture_grade", "zoo_or_wild", "human_context", "location_display_label", "location_lat", "confidence",
    "image_bucket", "image_path", "image_mime_type", "image_media_kind",
    "image_quality:raw_json->model->>image_quality", "authenticity:raw_json->model->>authenticity_status", "validity:raw_json->model->>capture_validity"
].join(",");

/** The public feed rows worth a look: grade 8 and up, a wild animal, a username, a place they let everyone see. */
async function readCandidateRows(url: string, revalidate: number): Promise<HomeWallRow[] | null> {
    const key = getSupabasePublicKey();
    if (!key) return null;
    const query = `select=${FEED_SELECT}&capture_grade=gte.8&zoo_or_wild=ilike.wild&location_lat=not.is.null&profile_username=not.is.null&order=capture_grade.desc,feed_activity_at.desc&limit=500`;
    try {
        const response = await fetch(`${url}/rest/v1/discover_feed_v1?${query}`, {headers: getSupabaseHeaders(key), next: {revalidate, tags: ["home-photo-wall"]}});
        if (!response.ok) return null;
        const rows = (await response.json()) as HomeWallRow[];
        return Array.isArray(rows) ? rows : null;
    } catch {
        return null;
    }
}

/**
 * The people who gave a birth year (consent table, service role: it has no public policy). A read that fails answers
 * null, and the wall stays empty: it is never shown without the age check.
 */
async function readBirthYears(url: string, userIds: string[], revalidate: number): Promise<Map<string, number> | null> {
    const key = getSupabaseServiceKey();
    if (!key) return null;
    const years = new Map<string, number>();
    try {
        for (let start = 0; start < userIds.length; start += 80) {
            const chunk = userIds.slice(start, start + 80);
            const response = await fetch(`${url}/rest/v1/profile_age_consent?select=user_id,birth_year&birth_year=not.is.null&user_id=in.(${chunk.join(",")})`, {
                headers: getSupabaseHeaders(key),
                next: {revalidate, tags: ["home-photo-wall"]}
            });
            if (!response.ok) return null;
            for (const row of (await response.json()) as Array<{user_id: string; birth_year: number | null}>) {
                if (typeof row.birth_year === "number") years.set(row.user_id, row.birth_year);
            }
        }
        return years;
    } catch {
        return null;
    }
}

function toPhoto(row: HomeWallRow): HomeWallPhoto | null {
    const place = wallPlaceLabel(row.location_display_label);
    const handle = row.profile_username?.trim().replace(/^@+/, "");
    if (!place || !handle) return null;
    const identity = row.normalized_identity_key?.trim().toLowerCase().replace(/_/g, "-") ?? null;
    const slug = (identity ? resolveCanonicalSlugFromIdentity(identity) ?? identity : null) || null;
    const species = slug ? getSpeciesBySlug(slug) : null;
    const animal = (species?.name ?? row.animal_name ?? "").trim();
    if (!animal) return null;
    const power = slug ? getCatalogSpeciesPower(slug) : null;
    const line = power?.lesson?.trim() || power?.motto?.trim() || "";
    const params = new URLSearchParams();
    if (row.image_bucket) params.set("bucket", row.image_bucket);
    if (row.image_path) params.set("path", row.image_path);
    if (row.image_mime_type) params.set("mime", row.image_mime_type);
    params.set("kind", "photo");
    const full = `${getCaptureImageRoute(row.capture_id)}?${params.toString()}`;
    return {
        captureId: row.capture_id,
        href: discoverPostPath(`capture-${row.capture_id}`),
        thumb: toCaptureCardThumbnailRoute(full),
        medium: toCaptureCardThumbnailRoute(full, 960),
        animal,
        latin: row.scientific_name?.trim() || null,
        place,
        handle,
        grade: row.capture_grade ?? 0,
        lesson: power?.name?.trim() && line ? {name: power.name.trim(), line} : null
    };
}

/**
 * Today's wall: 12 photos, plus two animals with a lesson for the steps and the lesson section. Selection is by the UTC
 * day (`lib/home-photo-wall.ts`), read through Next's fetch cache, so the page costs two small reads per ISR render and
 * nothing in the browser. Empty when the feed or the age check cannot be read: the page leaves the sections out.
 */
export async function readHomePhotoWall(now: Date = new Date(), revalidate = 3600): Promise<HomeWallData> {
    const url = getSupabaseUrl();
    if (!url) return EMPTY;
    const rows = await readCandidateRows(url, revalidate);
    if (!rows?.length) return EMPTY;
    const eligible = rows.filter(isWallRow);
    const years = await readBirthYears(url, Array.from(new Set(eligible.map((row) => row.user_id))), revalidate);
    if (!years) return EMPTY;
    const nowYear = now.getUTCFullYear();
    const adults = eligible.filter((row) => !isPossibleMinor(years.get(row.user_id), nowYear) && toPhoto(row) !== null);
    const day = wallDayKey(now);
    const ordered = dayOrder(adults, day);

    const taken = {users: new Set<string>(), species: new Set<string>()};
    const wallRows = pickDistinct(ordered, HOME_WALL_SIZE, taken);
    const withLesson = ordered.filter((row) => toPhoto(row)?.lesson);
    const [stepsRow, lessonRow] = pickDistinct(withLesson, 2, taken);
    const photo = (row: HomeWallRow | undefined) => (row ? toPhoto(row) : null);
    return {
        day,
        wall: wallRows.map((row) => toPhoto(row)).filter((value): value is HomeWallPhoto => value !== null),
        stepsPhoto: photo(stepsRow),
        lessonPhoto: photo(lessonRow)
    };
}
