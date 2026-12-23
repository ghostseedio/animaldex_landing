import {cache} from "react";
import {createSupabasePublicClient} from "@/lib/supabase/server";

/**
 * `survival_config_v1` as a visitor with no account gets it, for public pages (help, how it works): whether Survival is on
 * for everyone. No cookies, so the page stays cached. An error or a missing function is off.
 */
export const readSurvivalPublicFlow = cache(async (): Promise<boolean> => {
    const supabase = createSupabasePublicClient();
    if (!supabase) return false;
    try {
        const {data, error} = await supabase.rpc("survival_config_v1");
        return !error && (data as {flow?: unknown} | null)?.flow === true;
    } catch {
        return false;
    }
});
