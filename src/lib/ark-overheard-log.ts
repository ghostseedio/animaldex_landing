/**
 * OVERHEARD-LOG (owner 2026-12-21: "this conversation - I can't hear any dialogue and it just seems to be randomly happening, but it
 * should be showing a log or something if it's happening live so other users can see"): an ambient overheard conversation (two animals
 * talking over their heads, `ark-scene/speech-scene.ts`) is a row in the Ark's live log, and a silent one says it is not voiced.
 *
 * Why it looked random: the scene plays the newest stored conversation (`ark_dialogues`, read per animal) once the viewer has looked
 * at an animal for a few seconds, on the viewer's own clock, near the camera only. Nothing said that it was happening, and most
 * conversations are not voiced yet (the cron voices ten a day; the rest on "Hear it"), so the bubbles read as noise.
 *
 * The row: "Overheard · Your Mandarin Duck and Your other Mandarin Duck · a recent conversation". The conversation is server data, the
 * same for everyone (the log's row is the same text and the same animal for every viewer who is shown it), but the server sends no
 * start time for it, so it is never presented as live: it is "a recent conversation". Privacy as the log's rule says: species only,
 * and "Your ..." only for the reader's own animals (the server's `who.mine`): never a nickname, an owner, or any other person.
 *
 * Pure: the scene says the row (`overheard-log-bus.ts`), the live log draws it, the tests read it.
 */

import type {ArkDialogue, ArkDialogueSpeaker, ArkDialogueWho, ArkDialogueWords} from "@/lib/ark-dialogue";

/** The words the row and the silent bubble need, from `arkDialogue` (`liveRow`: "Overheard · {pair} · a recent conversation"; `notVoiced`: "Not voiced · Hear it"). */
export type ArkOverheardLogWords = Pick<ArkDialogueWords, "yours" | "yoursOther" | "and" | "liveRow" | "notVoiced" | "hearIt">;

export const ARK_OVERHEARD_LOG_ENGLISH = {
    liveRow: "Overheard · {pair} · a recent conversation",
    notVoiced: "Not voiced · Hear it"
} as const;

/** The words as the scene holds them: a word the read did not carry (a server that answered without words) is English. */
export function arkOverheardLogWords(words: Partial<ArkOverheardLogWords> | null | undefined): ArkOverheardLogWords {
    const has = (value: string | undefined): value is string => typeof value === "string" && value.trim().length > 0;
    return {
        yours: has(words?.yours) ? words.yours : "Your {kind}",
        yoursOther: has(words?.yoursOther) ? words.yoursOther : "Your other {kind}",
        and: has(words?.and) ? words.and : "{a} and {b}",
        liveRow: has(words?.liveRow) ? words.liveRow : ARK_OVERHEARD_LOG_ENGLISH.liveRow,
        notVoiced: has(words?.notVoiced) ? words.notVoiced : ARK_OVERHEARD_LOG_ENGLISH.notVoiced,
        hearIt: has(words?.hearIt) ? words.hearIt : "Hear it"
    };
}

type Person = {species: string; who: ArkDialogueWho};

/** The names in the row, species only: "Your Mandarin Duck" for the reader's own, else the species; two of one own kind: "Your other ...". */
export function arkOverheardNames(people: readonly Person[], words: Pick<ArkOverheardLogWords, "yours" | "yoursOther">): string[] {
    const fill = (template: string, kind: string) => template.replace("{kind}", kind);
    return people.map((person, at) => {
        if (!person.who.mine) return person.species;
        const first = people[0];
        const repeat = at > 0 && first.who.mine === true && first.species === person.species;
        return fill(repeat ? words.yoursOther : words.yours, person.species);
    });
}

/** "Your Mandarin Duck and Your other Mandarin Duck"; "Red Fox and European Hedgehog"; two strangers of one kind: "Mandarin Duck × 2". */
export function arkOverheardPair(people: readonly Person[], words: ArkOverheardLogWords): string {
    const names = arkOverheardNames(people, words);
    const [a, b] = names;
    if (!b) return a ?? "";
    return a === b ? `${a} × 2` : words.and.replace("{a}", a).replace("{b}", b);
}

/** The row's sentence. */
export function arkOverheardRowText(dialogue: Pick<ArkDialogue, "speakers">, words: ArkOverheardLogWords): string {
    const pair = arkOverheardPair(dialogue.speakers.map((speaker) => ({species: speaker.species, who: speaker.who})), words);
    return words.liveRow.replace("{pair}", pair);
}

/** What the scene tells the log: one row per conversation, the first speaker's animal to fly to (the card there carries the strip with "Hear it"). */
export type ArkOverheardRow = {
    /** The dialogue's id: a conversation is one row, however many viewers or times. */
    id: string;
    text: string;
    animalId: string | null;
    /** Its species (the first speaker's), for the log's fold key and a tap that finds one of its kind. */
    species: string;
    voiced: boolean;
};

export function arkOverheardRow(dialogue: ArkDialogue, ids: Partial<Record<ArkDialogueSpeaker, string>>, words: ArkOverheardLogWords, voiced: boolean): ArkOverheardRow | null {
    const text = arkOverheardRowText(dialogue, words);
    const animalId = ids.a ?? ids.b ?? null;
    if (!dialogue.id || !text.trim() || !animalId) return null;
    return {id: dialogue.id, text, animalId, species: dialogue.speakers[0]?.species ?? "", voiced};
}

/**
 * What the small chip under a READ (never heard) line of an ambient conversation says: "Not voiced · Hear it" where the server has no
 * voice for it yet (the strip's "Hear it" asks for one), plain "Hear it" where it IS voiced and only this page's sound is off or the
 * browser refused the clip (it is not "not voiced"). Never on a conversation that is being heard.
 */
export function arkOverheardAffordance(playable: boolean, heard: boolean, words: Pick<ArkOverheardLogWords, "hearIt" | "notVoiced">): string | null {
    if (heard) return null;
    return playable ? words.hearIt : words.notVoiced;
}
