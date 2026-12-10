import "server-only";
import {decodeProfileLevelsSummary, type ProfileLevelsSummary} from "@/lib/profile-34";
import {formatEarningsMinor, mapEarningsSummaryRow} from "@/lib/earnings";
import {createSupabaseServerClient} from "@/lib/supabase/server";

/** A server that has not applied the read yet (PostgREST's "no such function", Postgres' undefined function). */
function missingFunction(error: {code?: string | null; message?: string | null} | null | undefined, name: string): boolean {
    if (!error) return false;
    return error.code === "PGRST202" || error.code === "42883" || (new RegExp(name).test(error.message ?? "") && /does not exist|could not find/i.test(error.message ?? ""));
}

/**
 * S-P1 `profile_levels_summary_v1(p_user_id)` as the signed-in viewer (CONTRACT §7): the card levels summary of this
 * profile (own: every card; someone else: their public cards) and its Trials record. Null signed out, before the
 * migration (PGRST202) or on any error: the level rows hide.
 */
export async function getProfileLevelsSummary(userId: string, signedIn: boolean): Promise<ProfileLevelsSummary | null> {
    if (!signedIn) return null;
    const supabase = createSupabaseServerClient();
    if (!supabase) return null;
    try {
        const {data, error} = await supabase.rpc("profile_levels_summary_v1", {p_user_id: userId});
        if (error) {
            if (!missingFunction(error, "profile_levels_summary_v1")) console.warn("[profile] profile_levels_summary_v1 failed", error.message?.slice(0, 200));
            return null;
        }
        return decodeProfileLevelsSummary(data);
    } catch {
        return null;
    }
}

/**
 * Your own available earnings for the Profile's "Your shop & earnings" row (`get_my_earnings_summary`): the largest
 * available balance, formatted in its currency; null when there is none above zero or it cannot be read.
 */
export async function getOwnAvailableEarnings(locale: string): Promise<string | null> {
    const supabase = createSupabaseServerClient();
    if (!supabase) return null;
    try {
        const {data, error} = await supabase.rpc("get_my_earnings_summary");
        if (error || !Array.isArray(data)) return null;
        const best = data.map((row) => mapEarningsSummaryRow(row as Record<string, unknown>))
            .filter((balance) => balance.availableAmountMinor > 0)
            .sort((a, b) => b.availableAmountMinor - a.availableAmountMinor)[0];
        return best ? formatEarningsMinor(best.availableAmountMinor, best.currencyCode, locale) : null;
    } catch {
        return null;
    }
}
