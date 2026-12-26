import {createSupabasePublicClient} from "@/lib/supabase/server";

/**
 * `survival_config_v1` as a visitor with no account gets it, for public pages (help, how it works): whether Survival is on
 * for everyone, and whether a serious wound costs half a heart for everyone (`wound_half`, "half-hearts"). No cookies, so
 * the page stays cached. An error or a missing function is off.
 */
export type SurvivalPublicFlow = boolean | "half-hearts";

export async function readSurvivalPublicFlow(): Promise<SurvivalPublicFlow> {
    const supabase = createSupabasePublicClient();
    if (!supabase) return false;
    try {
        const {data, error} = await supabase.rpc("survival_config_v1");
        const config = data as {flow?: unknown; wound_half?: unknown} | null;
        if (error || config?.flow !== true) return false;
        return config.wound_half === true ? "half-hearts" : true;
    } catch {
        return false;
    }
}
