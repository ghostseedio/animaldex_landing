/**
 * Where the animal chats are closed (the apps' `_shared/new-york.ts`, keep the two in step). The database answers whether they are for this
 * reader; one fixed sentence is then the answer to every message, hello and call. An emergency is answered first. Nothing is charged,
 * asked of an animal, kept or remembered.
 *
 * No server imports, so it is tested with a stub.
 */

import {normalizeCountry} from "@/lib/request-country";

type RpcClient = {rpc: (fn: string, args: Record<string, unknown>) => PromiseLike<{data: unknown; error: {message?: string; code?: string} | null}>};

/** Whether this reader's chats are closed now. */
export async function chatsClosed(client: RpcClient, userId: string | null, where: {clock: number | null; country: string | null}): Promise<boolean> {
    try {
        const {data, error} = await client.rpc("new_york_closed_v1", {p_user: userId, p_clock: where.clock, p_country: normalizeCountry(where.country)});
        if (error && error.code !== "PGRST202" && error.code !== "42883") console.warn("[ask-animaldex] closed chats", error.message);
        return !error && data === true;
    } catch (error) {
        console.warn("[ask-animaldex] closed chats", error instanceof Error ? error.message : String(error));
        return false;
    }
}

/** What the last event says with the sentence: as with every fixed reply, the page draws nothing under it. */
export const CLOSED_FIELDS = {conversation_mode: "auto", turn_kind: "crisis" as const, chats_closed: true};

/** The apps' own words, in the site's two languages. */
const CLOSED_WORDS: Record<string, string> = {
    English: "Animal chats are closed in your area for now because of a new law in New York.",
    Indonesian: "Obrolan dengan hewan ditutup dulu di daerahmu karena ada undang-undang baru di New York."
};

export function closedReply(languageName: string | null | undefined): string {
    return CLOSED_WORDS[languageName ?? ""] ?? CLOSED_WORDS.English;
}

/** The conversation as the animal knows it: without the sentence, which it never said, and the message it stood under. */
export function withoutClosedTurns(history: unknown): unknown {
    if (!Array.isArray(history)) return history;
    const kept: unknown[] = [];
    for (const turn of history as Array<{role?: unknown; content?: unknown} | null>) {
        const closed = turn?.role === "assistant" && typeof turn.content === "string" && Object.values(CLOSED_WORDS).includes(turn.content.trim());
        if (!closed) {
            kept.push(turn);
        } else if ((kept.at(-1) as {role?: unknown} | null | undefined)?.role === "user") {
            kept.pop();
        }
    }
    return kept;
}
