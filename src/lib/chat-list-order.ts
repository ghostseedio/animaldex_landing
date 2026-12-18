/**
 * The side menu's list of their animals' chats (the owner, 2026-12-18): the ones still here on top, newest first as
 * the roster gives them, and the ones that are gone below, under a quiet "Gone" header, newest first within it. A gone
 * animal's chat stays openable (its history is theirs). Pure.
 *
 * "Gone" is the Ark life's own word (S1 `status === "gone"`); an animal whose life is unknown (the read has not answered,
 * or the server has no such read) counts as here, so the list never hides anyone below a header it cannot prove.
 */

import type {ArkCaptureLifeStatus} from "@/lib/ark-capture-lives";

export type ChatListSplit<T> = {alive: T[]; gone: T[]};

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

/** What the menu's search matches: the animal's name, its kind, and its last line. */
export function chatListMatches(needle: string, fields: {displayName: string; animal: string; line: string | null | undefined}): boolean {
    const wanted = needle.trim().toLowerCase();
    if (!wanted) return true;
    return fields.displayName.toLowerCase().includes(wanted)
        || fields.animal.toLowerCase().includes(wanted)
        || (fields.line ?? "").toLowerCase().includes(wanted);
}
