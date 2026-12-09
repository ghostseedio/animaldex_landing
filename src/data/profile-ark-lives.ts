import "server-only";
import {isMissingArkLivesFunction, type ArkCaptureLife} from "@/lib/ark-capture-lives";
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
    return countArkLives(lives);
}
