import "server-only";
import {isMissingArkLivesFunction, type ArkCaptureLife} from "@/lib/ark-capture-lives";
import {arkZooUpkeepSummary, decodeArkCapturePlaces, isMissingArkPlaceFunction, type ArkCapturePlace} from "@/lib/ark-capture-place";
import {
    countArkLives,
    decodeArkLivesPage,
    PROFILE_ARK_LIVES_MAX_PAGES,
    PROFILE_ARK_LIVES_PAGE,
    type ProfileArkLifeCounts
} from "@/lib/profile-stats-info";
import {createSupabaseServerClient} from "@/lib/supabase/server";

/**
 * The owner's Ark counts for the Profile's Stats (3.4 round 3, R13): their newest cards (up to 2,000, as History reads)
 * through S1's own pager, `ark_capture_lives_page_v1` (500 a page, signed in, the reader's own cards only), counted by
 * `countArkLives`. Null when it cannot be read (signed out, a server without S1, any error): the blocks then hide,
 * never a guessed number.
 * C34-UPKEEPUI: the same read also asks S7 (`ark_capture_place_v1`, 500 ids a call) about the living cards and says how many
 * zoo animals cost upkeep and the earliest date (`counts.zooUpkeep`); without S7, or on any error there, that row is just null.
 */
export async function getOwnerArkLifeCounts(): Promise<ProfileArkLifeCounts | null> {
    const supabase = createSupabaseServerClient();
    if (!supabase) return null;
    const lives: ArkCaptureLife[] = [];
    let cursor: {before: string; beforeId: string} | null = null;
    try {
        for (let page = 0; page < PROFILE_ARK_LIVES_MAX_PAGES; page += 1) {
            const {data, error} = await supabase.rpc("ark_capture_lives_page_v1", {
                p_before: cursor?.before ?? null,
                p_before_id: cursor?.beforeId ?? null,
                p_limit: PROFILE_ARK_LIVES_PAGE
            });
            if (error) {
                if (!isMissingArkLivesFunction(error)) console.warn("[profile] ark_capture_lives_page_v1 failed", error.message?.slice(0, 200));
                return null;
            }
            const read = decodeArkLivesPage(data);
            lives.push(...read.lives);
            if (read.rows < PROFILE_ARK_LIVES_PAGE || !read.next) break;
            cursor = read.next;
        }
    } catch {
        return null;
    }
    const counts = countArkLives(lives);
    const places = await getOwnerPlaces(lives);
    counts.zooUpkeep = places ? arkZooUpkeepSummary(places) : null;
    // C34-PROFILE: "{w} wild · {z} zoo" under Alive (S7's place of each living animal).
    counts.aliveWild = places ? places.filter((place) => place.place === "wild").length : null;
    counts.aliveZoo = places ? places.filter((place) => place.place === "zoo").length : null;
    return counts;
}

/** S7 asked about the living cards, 500 at a time (its own limit): their places, or null (none, no S7, any error). */
async function getOwnerPlaces(lives: readonly ArkCaptureLife[]): Promise<ArkCapturePlace[] | null> {
    const supabase = createSupabaseServerClient();
    if (!supabase) return null;
    const living = Array.from(new Set(lives.filter((life) => life.status === "alive" || life.status === "recovering").map((life) => life.captureId)));
    if (!living.length) return null;
    const chunks: string[][] = [];
    for (let i = 0; i < living.length; i += ARK_PLACE_PAGE) chunks.push(living.slice(i, i + ARK_PLACE_PAGE));
    try {
        const answers = await Promise.all(chunks.map((ids) => supabase.rpc("ark_capture_place_v1", {p_capture_ids: ids}).then(({data, error}) => ({ids, data, error}))));
        const places: ArkCapturePlace[] = [];
        for (const {ids, data, error} of answers) {
            if (error) {
                if (!isMissingArkPlaceFunction(error)) console.warn("[profile] ark_capture_place_v1 failed", error.message?.slice(0, 200));
                return null;
            }
            places.push(...Object.values(decodeArkCapturePlaces(data, ids)));
        }
        return places;
    } catch {
        return null;
    }
}

/** S7's own limit on ids per call. */
const ARK_PLACE_PAGE = 500;
