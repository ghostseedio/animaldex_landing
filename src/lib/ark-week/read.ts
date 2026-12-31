import "server-only";
import {arkResultsOf, arkWeekOf} from "@/lib/ark-week/answer";
import {loadArkWeek, isArkWeekSample} from "@/lib/ark-week/on";
import {sampleWeek} from "@/lib/ark-week/sample";
import {ARK_WEEK_STATES, type ArkWeek, type ArkWeekState} from "@/lib/ark-week/week";
import {createSupabaseServiceClient} from "@/lib/supabase/server";

/** How long an answer of the week stands in this server's memory: the rounds come every ten minutes, and many watch at once. */
const KEPT_MS = 20_000;

let kept: {at: number; week: Promise<ArkWeek | null>} | null = null;

async function ask(): Promise<ArkWeek | null> {
    const client = createSupabaseServiceClient();
    if (!client) return null;
    try {
        const {data, error} = await client.rpc("season_public_v1");
        if (error) console.warn("[ark-week] season_public_v1 failed", error.message.slice(0, 200));
        return error ? null : arkWeekOf(data);
    } catch (error) {
        console.warn("[ark-week] season_public_v1 failed", error instanceof Error ? error.message.slice(0, 200) : "");
        return null;
    }
}

/**
 * The week as everybody may see it (`season_public_v1`), or null: the switch is off, there is no week, or our server does not say.
 * `asked` (development's made-up week only): a moment of it, or `none` for a server that does not answer.
 */
export async function readArkWeek(asked?: string | string[] | null): Promise<ArkWeek | null> {
    if (!await loadArkWeek()) return null;
    if (isArkWeekSample()) return asked === "none" ? null : sampleWeek(ARK_WEEK_STATES.includes(asked as ArkWeekState) ? asked as ArkWeekState : "running");
    if (!kept || Date.now() - kept.at > KEPT_MS) kept = {at: Date.now(), week: ask()};
    return kept.week;
}
