import {loadArkWeek} from "@/lib/ark-week/on";
import {createSupabasePublicClient} from "@/lib/supabase/server";

/**
 * `survival_config_v1` as a visitor with no account gets it, for public pages (help, how it works): whether Survival is on
 * for everyone, and whether a serious wound costs half a heart for everyone (`wound_half`, "half-hearts"). No cookies, so
 * the page stays cached. An error or a missing function is off.
 */
export type SurvivalPublicFlow = boolean | "half-hearts";

export async function readSurvivalPublicFlow(): Promise<SurvivalPublicFlow> {
    // (The weekly Ark takes the old hearts' place in Help: the words below it ask `arkWeekIsOn`.)
    await loadArkWeek();
    try {
        return await requireSurvivalPublicFlow();
    } catch {
        return false;
    }
}

/**
 * The same, but a switch that cannot be read is an error. For a page that only exists while the switch is on and that Next
 * keeps: with an error it leaves the page up that it has, while "off" would put a "not found" in its place.
 */
export async function requireSurvivalPublicFlow(): Promise<SurvivalPublicFlow> {
    const supabase = createSupabasePublicClient();
    if (!supabase) return false;
    const {data, error} = await supabase.rpc("survival_config_v1");
    // (PGRST202: this database has no such function.)
    if (error && error.code !== "PGRST202") throw new Error(`The survival switch cannot be read: ${error.message}`);
    const config = data as {flow?: unknown; wound_half?: unknown} | null;
    if (config?.flow !== true) return false;
    return config.wound_half === true ? "half-hearts" : true;
}
