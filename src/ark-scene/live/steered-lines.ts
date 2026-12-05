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
 *   "Your Western Fence Lizard caught a House Cricket"        (the reader's own, live and practice: the owner, 12-05)
 *
 * The steerer's name is the room's presence label only where the room says `named` (`scene-watch.ts` steererName: the
 * "Show my name on my Ark animals" setting; under-18s, unknown ages, no username and system accounts never), else "A
 * player's". In the reader's language (`ark.live.steered`, English key by key where it lacks one).
 */

import {arkWithArticle, type ArkLiveFocus, type ArkLiveItem, type ArkLiveText} from "@/lib/ark-live-log";

export type SteeredAct = {kind: "hunt"; ate: boolean} | {kind: "challenge"; won: boolean} | {kind: "bond"} | {kind: "court"} | {kind: "play"};

/** A steered animal's act as the scene names it: who steers it (null: "a player"), its kind's name, the other's. */
export type SteeredRecord = {
    /** Unique per act (the engine's act id, or the press's). */
    id: string;
    by: string | null;
    /** The reader's own steered animal: "Your …". */
    mine?: boolean;
    animal: string;
    other: string | null;
    act: SteeredAct;
    focus: ArkLiveFocus;
};

/** The lines' English (`ark.live.steered`): `{who}` is `whoNamed` or `whoPlayer`, `{aOther}` the other with its article. */
export const STEERED_LINES_ENGLISH = {
    whoNamed: "{name}'s {animal}", whoPlayer: "a player's {animal}", whoYours: "your {animal}",
    caught: "{who} caught {aOther}", caughtPrey: "{who} caught its prey",
    killed: "{who} killed {aOther}", killedPrey: "{who} killed its prey",
    wonAgainst: "{who} won a challenge against {aOther}", won: "{who} won a challenge",
    lostTo: "{who} lost a challenge to {aOther}", lost: "{who} lost a challenge",
    paired: "{who} courted {aOther} and they paired", pairedAlone: "{who} courted and paired",
    courting: "{who} is courting {aOther}", courtingAlone: "{who} is courting",
    playing: "{who} is playing"
};

export type SteeredLinesWords = typeof STEERED_LINES_ENGLISH;

function fill(template: string, values: Record<string, string>): string {
    return template.replace(/\{(\w+)\}/g, (whole, key: string) => values[key] ?? whole);
}

/** Its sentence. */
export function steeredLineText(r: Pick<SteeredRecord, "by" | "animal" | "other" | "act" | "mine">, words: ArkLiveText): string {
    const local = (words.live as {steered?: Partial<SteeredLinesWords>} | undefined)?.steered;
    const w = (key: keyof SteeredLinesWords): string => {
        const value = local?.[key];
        return typeof value === "string" && value.trim() ? value : STEERED_LINES_ENGLISH[key];
    };
    const who = r.mine ? fill(w("whoYours"), {animal: r.animal}) : r.by ? fill(w("whoNamed"), {name: r.by, animal: r.animal}) : fill(w("whoPlayer"), {animal: r.animal});
    const aOther = r.other ? arkWithArticle(r.other, words) : null;
    const pick = (withOther: keyof SteeredLinesWords, alone: keyof SteeredLinesWords) => (aOther ? fill(w(withOther), {who, aOther}) : fill(w(alone), {who}));
    let line: string;
    switch (r.act.kind) {
        case "hunt":
            line = r.act.ate ? pick("caught", "caughtPrey") : pick("killed", "killedPrey");
            break;
        case "challenge":
            line = r.act.won ? pick("wonAgainst", "won") : pick("lostTo", "lost");
            break;
        case "bond":
            line = pick("paired", "pairedAlone");
            break;
        case "court":
            line = pick("courting", "courtingAlone");
            break;
        case "play":
            line = fill(w("playing"), {who});
            break;
    }
    return line ? line[0].toLocaleUpperCase() + line.slice(1) : line;
}

/** The log's items for these records. `english` is kept for the callers; every language says them now. */
export function steeredItems(records: readonly SteeredRecord[], words: ArkLiveText, english?: boolean): ArkLiveItem[] {
    void english;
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
