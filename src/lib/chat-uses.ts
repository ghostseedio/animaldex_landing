import {getSupabaseHeaders, getSupabaseServiceKey, getSupabaseUrl} from "@/lib/supabase-http";

/**
 * What people use the animal chat for: one label per conversation, written
 * hourly by the apps' label-animal-chat-uses function (AnimalDex migration
 * 20261107140000). Aggregates only; no message text exists in the table.
 */

export type ChatUseLabel = {
    label: string;
    conversations: number;
    people: number;
    avg_messages: number;
    wants_follow_through: number;
    app: number;
    web: number;
    front_door: number;
    referral: number;
};

export type ChatUseSummary = {
    days: number;
    conversations: number;
    people: number;
    wants_follow_through: number;
    wants_follow_through_people: number;
    newest_labelled_at: string | null;
    by_label: ChatUseLabel[];
    by_day: Array<{day: string; labels: Record<string, number>}>;
};

export async function fetchChatUseSummary(days: number): Promise<ChatUseSummary> {
    const url = getSupabaseUrl();
    const key = getSupabaseServiceKey();
    if (!url || !key) throw new Error("Supabase service role is not configured");
    const response = await fetch(`${url}/rest/v1/rpc/admin_animal_chat_use_summary_v1`, {
        method: "POST",
        headers: getSupabaseHeaders(key, {"Content-Type": "application/json"}),
        body: JSON.stringify({p_days: days}),
        cache: "no-store",
        signal: AbortSignal.timeout(20_000),
    });
    if (!response.ok) {
        const text = (await response.text()).slice(0, 200);
        if (response.status === 404) throw new Error("The chat use labels are not live yet (AnimalDex migration 20261107140000).");
        throw new Error(`admin_animal_chat_use_summary_v1 ${response.status}: ${text}`);
    }
    return await response.json() as ChatUseSummary;
}

/** One next-chip type on one surface (3.4 C34-TALK): how often the animal offered it and it was tapped. */
export type ChatNextRow = {type: string; surface: string; shown: number; tapped: number; people_tapped: number};

/**
 * What Talk for all users is measured by (AnimalDex migration 20270123150000,
 * admin_animal_chat_talk_measure_v1). Testers and system accounts out.
 */
export type ChatTalkMeasure = {
    days: number;
    /** People grouped by the label of their first conversation in the range, and how many chatted on 2+ and 4+ days. */
    retention_by_label: Array<{label: string; people: number; two_plus: number; four_plus: number}>;
    conversations: number;
    hello_only: number;
    next: ChatNextRow[];
    /** Warmups (Training): submitted, passed, and submitted within 2 hours of a tapped Training chip. */
    training: {started: number; done: number; people: number; after_chip: number};
    /** Your Trial: set, done, and set within 2 hours of a tapped Trial chip. */
    trial: {started: number; done: number; people: number; after_chip: number};
    /** Chats with a species the person did not hold, and the ones they caught afterwards. */
    uncaught: {chats: number; people: number; caught: number; people_caught: number; after_catch_chip: number};
};

/** Null while the measure is not live yet (the migration is not applied). */
export async function fetchChatTalkMeasure(days: number): Promise<ChatTalkMeasure | null> {
    const url = getSupabaseUrl();
    const key = getSupabaseServiceKey();
    if (!url || !key) throw new Error("Supabase service role is not configured");
    const response = await fetch(`${url}/rest/v1/rpc/admin_animal_chat_talk_measure_v1`, {
        method: "POST",
        headers: getSupabaseHeaders(key, {"Content-Type": "application/json"}),
        body: JSON.stringify({p_days: days}),
        cache: "no-store",
        signal: AbortSignal.timeout(20_000),
    });
    if (response.status === 404) return null;
    if (!response.ok) {
        const text = (await response.text()).slice(0, 200);
        throw new Error(`admin_animal_chat_talk_measure_v1 ${response.status}: ${text}`);
    }
    return await response.json() as ChatTalkMeasure;
}
