/**
 * The live log's lines for what other players' steered animals do (coordinator 70, 2026-12-04, after decision 547:
 * "named live-log lines for steered acts ... with the same naming rule and 'a player' fallback"). A watcher's room
 * relays a steered animal's outcomes and presses to its area (`room.ts` sendOutcome, the behaviour relay); the watch
 * (`control/scene-watch.ts`) hands each to the scene, which names the animals (`SteeredRecord`), and the log says it:
 *
 *   "@sam's Red Fox caught a European Rabbit"     (a hunt `caught`; "killed" when it did not eat: `ate: false`)
 *   "A player's Red Deer won a challenge against a Red Deer"   (or "lost a challenge to")
 *   "@sam's Mallard courted a Mallard and they paired"         (the engine's bond)
 *   "@sam's Mallard is courting a Mallard"                     (its display pressed)
 *   "@sam's Red Fox is playing"                                (Play pressed)
 *
 * The steerer's name is the room's presence label only where the room says `named` (`scene-watch.ts` steererName: the
 * "Show my name on my Ark animals" setting; under-18s, unknown ages, no username and system accounts never), else "A
 * player's". English only, as the species' own sentences are: another language's log says none of them.
 */

import {arkWithArticle, type ArkLiveFocus, type ArkLiveItem, type ArkLiveText} from "@/lib/ark-live-log";

export type SteeredAct = {kind: "hunt"; ate: boolean} | {kind: "challenge"; won: boolean} | {kind: "bond"} | {kind: "court"} | {kind: "play"};

/** A steered animal's act as the scene names it: who steers it (null: "a player"), its kind's name, the other's. */
export type SteeredRecord = {
    /** Unique per act (the engine's act id, or the press's). */
    id: string;
    by: string | null;
    animal: string;
    other: string | null;
    act: SteeredAct;
    focus: ArkLiveFocus;
};

/** Its sentence. */
export function steeredLineText(r: Pick<SteeredRecord, "by" | "animal" | "other" | "act">, words: ArkLiveText): string {
    const who = `${r.by ? `${r.by}'s` : "A player's"} ${r.animal}`;
    const other = r.other ? arkWithArticle(r.other, words) : null;
    switch (r.act.kind) {
        case "hunt":
            return `${who} ${r.act.ate ? "caught" : "killed"} ${other ?? "its prey"}`;
        case "challenge":
            return r.act.won ? `${who} won a challenge${other ? ` against ${other}` : ""}` : `${who} lost a challenge${other ? ` to ${other}` : ""}`;
        case "bond":
            return other ? `${who} courted ${other} and they paired` : `${who} courted and paired`;
        case "court":
            return other ? `${who} is courting ${other}` : `${who} is courting`;
        case "play":
            return `${who} is playing`;
    }
}

/** The log's items for these records (none outside English). */
export function steeredItems(records: readonly SteeredRecord[], words: ArkLiveText, english: boolean): ArkLiveItem[] {
    if (!english) return [];
    return records.map((r) => ({
        id: `steered:${r.id}`,
        kind: "doing" as const,
        source: "now" as const,
        line: steeredLineText(r, words),
        key: `steered:${r.id}`,
        animal: r.animal,
        other: r.other,
        count: 1,
        eggs: null,
        focus: r.focus
    }));
}
