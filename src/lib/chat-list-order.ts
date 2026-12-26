/**
 * The side menu's list of their animals' chats (the owner, 2026-12-18): the ones still here on top, and the ones that are
 * gone below, under a quiet "Gone" header. Both run by the time their rows show, the newest message first (the owner,
 * 2026-12-26: "shouldn't this be in order of most recent"): an unread message has its green time, not a place of its own;
 * animals with no message yet come last, in the roster's order. A gone animal's chat stays openable (its history is
 * theirs). Pure.
 *
 * "Gone" is the Ark life's own word (S1 `status === "gone"`); an animal whose life is unknown (the read has not answered,
 * or the server has no such read) counts as here, so the list never hides anyone below a header it cannot prove.
 */

import type {ArkCaptureLifeStatus} from "@/lib/ark-capture-lives";

export type ChatListSplit<T> = {alive: T[]; gone: T[]};

/** The newest message first (`said.at`, the time on the row); no message: last, in the order given. As iOS `ChatListOrder`. */
export function newestSaidFirst<T extends {said: {at: number} | null}>(entries: readonly T[]): T[] {
    const at = (entry: T) => entry.said?.at ?? Number.NEGATIVE_INFINITY;
    return [...entries].sort((a, b) => (at(a) === at(b) ? 0 : at(b) - at(a)));
}

/** Keeps each group in the order it came in. */
export function splitChatList<T>(entries: readonly T[], statusOf: (entry: T) => ArkCaptureLifeStatus | null | undefined): ChatListSplit<T> {
    const alive: T[] = [];
    const gone: T[] = [];
    for (const entry of entries) {
        if (statusOf(entry) === "gone") gone.push(entry);
        else alive.push(entry);
    }
    return {alive, gone};
}

/** How many chats the side menu lists under Recents, and again under Gone, and how many more each "Show more" adds (owner 2026-12-26). */
export const CHAT_LIST_LIMIT = 10;

/** The list after `taps` on "Show more", and whether the button still has any to add. */
export function chatListShown<T>(entries: readonly T[], taps: number): {rows: T[]; more: boolean} {
    const rows = entries.slice(0, CHAT_LIST_LIMIT * (taps + 1));
    return {rows, more: rows.length < entries.length};
}

/** Lower case, accents stripped: what a typed word is compared with, so "Zoe" finds "Zoë" (as iOS's fold). */
export function foldChatText(text: string): string {
    return text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
}

/** What the search matches, folded once per list so a keystroke does no string work on the rows. */
export type ChatSearchEntry<T> = {item: T; name: string; kind: string; line: string};

export function chatSearchEntries<T>(items: readonly T[], fieldsOf: (item: T) => {displayName: string; animal: string; line: string | null | undefined}): ChatSearchEntry<T>[] {
    return items.map((item) => {
        const fields = fieldsOf(item);
        return {item, name: foldChatText(fields.displayName), kind: foldChatText(fields.animal), line: foldChatText(fields.line ?? "")};
    });
}

/**
 * How well a word matches (lower is better), as iOS's SideMenuSearchRanking: a name that starts with it, a name with a word
 * that starts with it, a name that has it inside, the kind (starts, then inside), the last line. null: no match.
 */
function chatSearchScore(entry: {name: string; kind: string; line: string}, needle: string): number | null {
    if (entry.name.startsWith(needle)) return 0;
    if (entry.name.includes(` ${needle}`)) return 1;
    if (entry.name.includes(needle)) return 2;
    if (entry.kind.startsWith(needle)) return 3;
    if (entry.kind.includes(needle)) return 4;
    if (entry.line.includes(needle)) return 5;
    return null;
}

/** The best matches first (ties keep the list's order, newest first), at most `limit`. `needle` is raw text; empty gives none. */
export function rankChatSearch<T>(entries: readonly ChatSearchEntry<T>[], needle: string, limit: number = CHAT_LIST_LIMIT): T[] {
    const folded = foldChatText(needle.trim());
    if (!folded) return [];
    const scored: Array<{score: number; order: number}> = [];
    entries.forEach((entry, order) => {
        const score = chatSearchScore(entry, folded);
        if (score !== null) scored.push({score, order});
    });
    scored.sort((a, b) => (a.score !== b.score ? a.score - b.score : a.order - b.order));
    return scored.slice(0, limit).map(({order}) => entries[order].item);
}

/** Whether one animal matches a typed word (accents and case ignored): name, kind or last line. */
export function chatListMatches(needle: string, fields: {displayName: string; animal: string; line: string | null | undefined}): boolean {
    const wanted = foldChatText(needle.trim());
    if (!wanted) return true;
    return chatSearchScore({name: foldChatText(fields.displayName), kind: foldChatText(fields.animal), line: foldChatText(fields.line ?? "")}, wanted) !== null;
}
