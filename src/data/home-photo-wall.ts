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

/** A pin on the home page's Ark: an animal aboard now and the real photo that brought it aboard. */
export type HomeArkPin = HomeWallPhoto & {
    /** The Ark animal (`voyage_animals.id`): the hero's live world places the pin over it. */
    animalId: string;
};

export type HomeWallData = {
    day: string;
    wall: HomeWallPhoto[];
    /** Up to `HOME_ARK_PINS` animals aboard now, each with the photo that brought it (none of them on the wall). */
    pins: HomeArkPin[];
    /** Two animals with a lesson, not on the wall: one for the three steps, one for "one lesson, shown". */
    stepsPhoto: HomeWallPhoto | null;
    lessonPhoto: HomeWallPhoto | null;
};

const EMPTY: HomeWallData = {day: "", wall: [], pins: [], stepsPhoto: null, lessonPhoto: null};

/** Pins on the hero's Ark. */
export const HOME_ARK_PINS = 8;

const FEED_SELECT = [
    "capture_id", "user_id", "animal_name", "scientific_name", "normalized_identity_key", "identity_kind", "profile_username",
    "capture_grade", "zoo_or_wild", "human_context", "location_display_label", "location_lat", "confidence",
    "image_bucket", "image_path", "image_mime_type", "image_media_kind",
    "image_quality:raw_json->model->>image_quality", "authenticity:raw_json->model->>authenticity_status", "validity:raw_json->model->>capture_validity",
    "originality:raw_json->model->>photo_originality_unknown", "authenticity_signals:raw_json->model->authenticity_signals",
    "capture_title", "capture_notes", "identity_explanation"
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

/**
 * Which of these captures brought an animal that is on the Ark now (service role: `voyage_arrival_sources` is private),
 * as capture id -> animal id. Only animals present or recovering (not dead, eaten, released or rehomed), and only for
 * people who have not switched "Show my name" off for the Ark (`voyage_founder_prefs.show_name = false`): the pin
 * names them. A read that fails answers an empty map: no pins, the hero is the Ark as before.
 */
async function readAboard(url: string, rows: HomeWallRow[], revalidate: number): Promise<Map<string, {animalId: string; wild: boolean}>> {
    const key = getSupabaseServiceKey();
    const aboard = new Map<string, {animalId: string; wild: boolean}>();
    if (!key || !rows.length) return aboard;
    const headers = getSupabaseHeaders(key);
    const get = async <T,>(path: string): Promise<T[] | null> => {
        const response = await fetch(`${url}/rest/v1/${path}`, {headers, next: {revalidate, tags: ["home-photo-wall"]}});
        if (!response.ok) return null;
        const body = (await response.json()) as T[];
        return Array.isArray(body) ? body : null;
    };
    try {
        const sources: Array<{animal_id: string; capture_id: string; user_id: string}> = [];
        const captureIds = rows.map((row) => row.capture_id);
        for (let start = 0; start < captureIds.length; start += 80) {
            const chunk = await get<{animal_id: string; capture_id: string; user_id: string}>(`voyage_arrival_sources?select=animal_id,capture_id,user_id&capture_id=in.(${captureIds.slice(start, start + 80).join(",")})`);
            if (!chunk) return aboard;
            sources.push(...chunk);
        }
        // (The bringer still owns the capture: a traded capture's animal is not pinned with its new owner's name.)
        const owners = new Map(rows.map((row) => [row.capture_id, row.user_id]));
        const owned = sources.filter((source) => source.animal_id && owners.get(source.capture_id) === source.user_id);
        // (Which island: the hero opens on the wild one, so its animals are pinned first.)
        const present = new Map<string, boolean>();
        for (let start = 0; start < owned.length; start += 80) {
            const chunk = await get<{id: string; island: string | null}>(`voyage_animals?select=id,island&status=in.(present,recovering)&id=in.(${owned.slice(start, start + 80).map((source) => source.animal_id).join(",")})`);
            if (!chunk) return aboard;
            for (const animal of chunk) present.set(animal.id, animal.island !== "town");
        }
        const hidden = new Set<string>();
        const people = Array.from(new Set(owned.map((source) => source.user_id)));
        for (let start = 0; start < people.length; start += 80) {
            const chunk = await get<{user_id: string}>(`voyage_founder_prefs?select=user_id&show_name=eq.false&user_id=in.(${people.slice(start, start + 80).join(",")})`);
            if (!chunk) return aboard;
            for (const pref of chunk) hidden.add(pref.user_id);
        }
        for (const source of owned) {
            if (present.has(source.animal_id) && !hidden.has(source.user_id) && !aboard.has(source.capture_id)) aboard.set(source.capture_id, {animalId: source.animal_id, wild: present.get(source.animal_id) === true});
        }
        return aboard;
    } catch {
        return new Map();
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

    // The hero's pins first (animals aboard now, by their own photos), then the wall from the rest: no photo twice.
    const aboard = await readAboard(url, adults, revalidate);
    const onArk = ordered.filter((row) => aboard.has(row.capture_id));
    const pinRows = pickDistinct([...onArk.filter((row) => aboard.get(row.capture_id)?.wild), ...onArk.filter((row) => !aboard.get(row.capture_id)?.wild)], HOME_ARK_PINS);
    const pinned = new Set(pinRows.map((row) => row.capture_id));
    const rest = ordered.filter((row) => !pinned.has(row.capture_id));
    const taken = {users: new Set<string>(), species: new Set<string>()};
    const wallRows = pickDistinct(rest, HOME_WALL_SIZE, taken);
    const withLesson = rest.filter((row) => toPhoto(row)?.lesson);
    const [stepsRow, lessonRow] = pickDistinct(withLesson, 2, taken);
    const photo = (row: HomeWallRow | undefined) => (row ? toPhoto(row) : null);
    return {
        day,
        wall: wallRows.map((row) => toPhoto(row)).filter((value): value is HomeWallPhoto => value !== null),
        pins: pinRows.flatMap((row) => {
            const photo = toPhoto(row);
            const animalId = aboard.get(row.capture_id)?.animalId;
            return photo && animalId ? [{...photo, animalId}] : [];
        }),
        stepsPhoto: photo(stepsRow),
        lessonPhoto: photo(lessonRow)
    };
}
