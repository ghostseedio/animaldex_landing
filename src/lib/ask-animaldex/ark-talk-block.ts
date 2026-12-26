/**
 * VOICE-CONTROL (2026-12-22), the web's half of the apps' sleep gate (`supabase/functions/_shared/voice-live.ts` and `ark-activity.ts`,
 * owner 2026-12-21: "if animals are sleeping, they shouldn't allow talking").
 *
 * The apps' chat function refuses a turn (typed or by voice) to the person's own card's Ark animal while it is asleep in its sleep
 * hours, asleep through its season, or lying up to recover: 409 `{error: "animal_asleep", reason, wakes_at, wakes_in_minutes}`, no
 * message and no spoken reply taken. The web's own chat route had no such gate: only the Ark page's scene knew (it hides Talk), so the
 * Talk page, the companions chat and a voice call there talked to a sleeping animal. This is the same read (`voyage_animal_now_v1`)
 * and the same rules, on the scene's own sleep table, so the web, the apps and the scene agree.
 *
 * Fails open, as the apps do: no read, an animal not aboard, a kind with no stored activity, or ARK_SLEEP_GATE=off talks as before.
 */
import {awakeAtHour, islandHours, type SleepTable, sleepOf} from "@/ark-scene/positions/positions";
import sleepJson from "@/ark-scene/positions/sleep.json";
import {ARK_ISLAND_OFFSET_HOURS} from "@/lib/ask-animaldex/ark-kin-activity";
import {newcomerAwakeUntil} from "@/lib/ask-animaldex/ark-newcomer";

const SLEEP_TABLE = sleepJson as unknown as SleepTable;
const ACTIVITIES = ["diurnal", "nocturnal", "crepuscular", "any"];
const WAKE_STEP_MIN = 5;
const WAKE_LOOKAHEAD_MIN = 36 * 60;

export type ArkTalkBlockReason = "asleep" | "dormant" | "resting";

export type ArkTalkBlock = {
    reason: ArkTalkBlockReason;
    wakesAt: string | null;
    wakesInMinutes: number | null;
    /** The Ark's own word for it in the reader's language ("Asleep"), when the read carried one. */
    word: string | null;
};

const text = (value: unknown): string | null => (typeof value === "string" && value.trim() ? value.trim() : null);

/** Whether the animal can't talk at `nowMs`, from `voyage_animal_now_v1`'s answer; null when awake, unknown or not aboard. Pure. */
export function arkTalkBlockOf(raw: unknown, nowMs: number, table: SleepTable = SLEEP_TABLE): ArkTalkBlock | null {
    const row = raw && typeof raw === "object" && !Array.isArray(raw) ? raw as Record<string, unknown> : null;
    if (!row || row.ok !== true) return null;
    const animalId = text(row.animal_id);
    if (!animalId || (row.status !== "alive" && row.status !== "recovering")) return null;
    const words = row.words && typeof row.words === "object" && !Array.isArray(row.words) ? row.words as Record<string, unknown> : {};
    const word = (reason: ArkTalkBlockReason) => text(words[reason])?.slice(0, 80) ?? null;
    if (row.status === "recovering") return {reason: "resting", wakesAt: null, wakesInMinutes: null, word: word("resting")};
    // Just come aboard it is up for two hours, whatever its hours or its season say (the read's `awake_until_ms`, ark-newcomer.ts).
    if (newcomerAwakeUntil(row.awake_until_ms, nowMs)) return null;
    if (row.season === "dormant") return {reason: "dormant", wakesAt: null, wakesInMinutes: null, word: word("dormant")};
    const activity = text(row.activity);
    if (!activity || !ACTIVITIES.includes(activity) || !Number.isFinite(nowMs)) return null;
    const kind = text(row.kind_species_profile_id);
    // One active at any hour sleeps bouts of its own (the engine's rule: its id, then its kind, then its species).
    const sleep = activity === "any" ? sleepOf(table, animalId, kind, text(row.species_profile_id)) : null;
    const awake = (ms: number) => awakeAtHour(activity, islandHours(ms, ARK_ISLAND_OFFSET_HOURS), sleep);
    if (awake(nowMs)) return null;
    for (let minutes = WAKE_STEP_MIN; minutes <= WAKE_LOOKAHEAD_MIN; minutes += WAKE_STEP_MIN) {
        const at = nowMs + minutes * 60_000;
        if (awake(at)) return {reason: "asleep", wakesAt: new Date(at).toISOString(), wakesInMinutes: minutes, word: word("asleep")};
    }
    return {reason: "asleep", wakesAt: null, wakesInMinutes: null, word: word("asleep")};
}

export function arkSleepGateOn(setting: string | undefined = process.env.ARK_SLEEP_GATE): boolean {
    return setting?.trim().toLowerCase() !== "off";
}

type NowAdmin = {rpc: (fn: string, args: Record<string, unknown>) => PromiseLike<{data: unknown; error: unknown}>};

/** The card's Ark animal's state now, as a block or null. The read checks the card is this person's. Never throws. */
export async function readArkTalkBlock(admin: NowAdmin, params: {userId: string; captureId: string; locale?: string | null; nowMs?: number}): Promise<ArkTalkBlock | null> {
    try {
        const result = await admin.rpc("voyage_animal_now_v1", {p_user: params.userId, p_capture: params.captureId, p_locale: params.locale ?? null});
        if (result.error) return null;
        return arkTalkBlockOf(result.data, params.nowMs ?? Date.now());
    } catch {
        return null;
    }
}

/** The refusal's body (status 409), the apps' shape, with the Ark's own word for it when there is one. */
export function arkAsleepBody(block: ArkTalkBlock): Record<string, unknown> {
    return {error: "animal_asleep", reason: block.reason, wakes_at: block.wakesAt, wakes_in_minutes: block.wakesInMinutes, ...(block.word ? {word: block.word} : {})};
}
