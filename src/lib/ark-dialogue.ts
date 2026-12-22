/**
 * Overheard on the Ark (ark-talk-others DESIGN §6, §7.2): the shapes the
 * dialogue functions answer in, read tolerantly, and the small rules the
 * player, the strip and /ark/overheard share. No server imports.
 */

export type ArkDialogueSpeaker = "a" | "b";
export type ArkDialogueWord = {text: string; start: number; end: number};

/**
 * Who a speaker is (migration 20270257100000): the reader's own animal, another person's, or a wild one born on the Ark; its nickname and
 * its owner's public name only where the reader may already see that card (their own, or a public card of an owner aged 13 or over).
 * Every field is null from a server that does not send them: the label is then the species name, as it always was.
 */
export type ArkDialogueWho = {mine: boolean | null; owned: boolean | null; nickname: string | null; ownerName: string | null};

export const UNKNOWN_WHO: ArkDialogueWho = {mine: null, owned: null, nickname: null, ownerName: null};

export type ArkDialogueLine = {
    n: number;
    speaker: ArkDialogueSpeaker;
    species: string;
    who: ArkDialogueWho;
    text: string;
    audioUrl: string | null;
    words: ArkDialogueWord[];
    ms: number | null;
    backupVoice: boolean;
    /** Which animal on the Ark said it, where known (a gathering's lines): the scene puts it over that animal's head. */
    animalId?: string | null;
};

export type ArkDialogue = {
    id: string;
    /** "voiced" plays; "voicing" is on its way; "scripted"/"voice_failed" can be asked for; "text_only" is read. */
    voiceState: string;
    gapMs: number;
    lesson: string | null;
    overheard: boolean;
    speakers: {speaker: ArkDialogueSpeaker; species: string; who: ArkDialogueWho; animalId?: string | null}[];
    lines: ArkDialogueLine[];
};

export type ArkDialogueSummary = {
    id: string;
    voiceState: string;
    lesson: string | null;
    overheard: boolean;
    speakers: string[];
    /** Who each of `speakers` is, in the same order. */
    who: ArkDialogueWho[];
    firstLine: string;
};

export type ArkDialogueQuote = {available: boolean; voiced: boolean; credits: number; freeUnlock: boolean};
export type ArkDialogueUnlock = {ok: boolean; reason: string | null; voiceState: string | null};

function record(raw: unknown): Record<string, unknown> | null {
    return raw && typeof raw === "object" && !Array.isArray(raw) ? raw as Record<string, unknown> : null;
}

function text(raw: unknown): string | null {
    return typeof raw === "string" && raw.trim() ? raw.trim() : null;
}

function rows(raw: unknown): Record<string, unknown>[] {
    return Array.isArray(raw) ? raw.map(record).filter((row): row is Record<string, unknown> => row !== null) : [];
}

/** Audio only from a secure address. */
function audio(raw: unknown): string | null {
    const url = text(raw);
    return url && (url.startsWith("https://") || url.startsWith("/")) ? url : null;
}

function words(raw: unknown): ArkDialogueWord[] {
    return rows(raw).flatMap((row) => {
        const word = text(row.text);
        return word && typeof row.start === "number" && typeof row.end === "number" ? [{text: word, start: row.start, end: row.end}] : [];
    });
}

function bool(raw: unknown): boolean | null {
    return typeof raw === "boolean" ? raw : null;
}

/** `mine`, `owned`, `nickname` and `owner_name` of a speaker, a line or a `speaker_info` entry. */
function whoOf(raw: unknown): ArkDialogueWho {
    const row = record(raw);
    if (!row) return UNKNOWN_WHO;
    return {mine: bool(row.mine), owned: bool(row.owned), nickname: text(row.nickname), ownerName: text(row.owner_name)};
}

function seedIsNeighbours(row: Record<string, unknown>): boolean {
    return row.seed_kind === "overheard";
}

/** `ark_dialogue_v1`. Null when there is nothing to show. */
export function decodeArkDialogue(raw: unknown): ArkDialogue | null {
    const row = record(raw);
    const id = row ? text(row.id) : null;
    if (!row || !id) return null;
    const lines = rows(row.lines).flatMap((line, index): ArkDialogueLine[] => {
        const said = text(line.text);
        if (!said) return [];
        return [{
            n: typeof line.n === "number" ? line.n : index + 1,
            speaker: line.speaker === "b" ? "b" : "a",
            species: text(line.species) ?? "",
            who: whoOf(line),
            text: said,
            audioUrl: audio(line.audio_url),
            words: words(line.words),
            ms: typeof line.ms === "number" && line.ms > 0 ? line.ms : null,
            backupVoice: line.provider === "google_tts"
        }];
    }).sort((a, b) => a.n - b.n);
    if (!lines.length) return null;
    const named = rows(row.speakers).flatMap((speaker): ArkDialogue["speakers"] => {
        const species = text(speaker.species);
        // (`animal_id`: which animal on the Ark said it, so the scene can put its lines over its head.)
        return species ? [{speaker: speaker.speaker === "b" ? "b" : "a", species, who: whoOf(speaker), animalId: text(speaker.animal_id)}] : [];
    });
    return {
        id,
        voiceState: text(row.voice_state) ?? "text_only",
        gapMs: typeof row.gap_ms === "number" && row.gap_ms >= 0 ? Math.min(row.gap_ms, 3000) : 250,
        lesson: text(row.lesson),
        overheard: seedIsNeighbours(row),
        speakers: named.length ? named : (["a", "b"] as const).flatMap((speaker) => {
            const first = lines.find((line) => line.speaker === speaker);
            return first?.species ? [{speaker, species: first.species, who: first.who}] : [];
        }),
        lines
    };
}

/** The rows of `ark_dialogues_for_animal_v1` and the feed: `{dialogues}` or a list. */
export function decodeArkDialogueList(raw: unknown): ArkDialogueSummary[] {
    return rows(Array.isArray(raw) ? raw : record(raw)?.dialogues).flatMap((row) => {
        const id = text(row.id);
        const firstLine = text(row.first_line);
        const speakers = Array.isArray(row.speakers) ? row.speakers.map(text).filter((name): name is string => name !== null) : [];
        const info = Array.isArray(row.speaker_info) ? row.speaker_info : [];
        return id && firstLine && speakers.length
            ? [{id, voiceState: text(row.voice_state) ?? "text_only", lesson: text(row.lesson), overheard: seedIsNeighbours(row), speakers, who: speakers.map((_, at) => whoOf(info[at])), firstLine}]
            : [];
    });
}

export function decodeArkDialogueQuote(raw: unknown): ArkDialogueQuote {
    const row = record(raw);
    return {
        available: row?.available !== false && row !== null,
        voiced: row?.voiced === true,
        credits: typeof row?.credits === "number" ? Math.max(0, Math.floor(row.credits)) : 0,
        freeUnlock: row?.free_unlock === true
    };
}

export function decodeArkDialogueUnlock(raw: unknown): ArkDialogueUnlock {
    const row = record(raw);
    return {ok: row?.ok === true, reason: text(row?.reason), voiceState: text(row?.voice_state)};
}

/** Every line has its clip. */
export function arkDialoguePlayable(dialogue: ArkDialogue): boolean {
    return dialogue.voiceState === "voiced" && dialogue.lines.every((line) => line.audioUrl);
}

/** It has no audio yet, and could. */
export function arkDialogueAskable(dialogue: ArkDialogue): boolean {
    return dialogue.voiceState === "scripted" || dialogue.voiceState === "voice_failed";
}

/** The species art's slug from its name ("Grévy's Zebra" → "grevys-zebra"); the art route finds the closest file. */
export function arkDialogueArtSlug(species: string): string {
    return species.toLowerCase().normalize("NFKD").replace(/[̀-ͯ'’]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
}

/** "Red Fox and European Hedgehog"; two of one kind: "Two Red Foxes" is left to the words as "Red Fox × 2". */
export function arkDialoguePair(speakers: string[], words: Pick<ArkDialogueWords, "and">): string {
    const [a, b] = speakers;
    if (!b) return a ?? "";
    return a === b ? `${a} × 2` : words.and.replace("{a}", a).replace("{b}", b);
}

const known = (who: ArkDialogueWho) => who.mine !== null || who.owned !== null;

function fill(template: string, values: Record<string, string>): string {
    return template.replace(/\{(\w+)\}/g, (match, key: string) => values[key] ?? match);
}

function sentence(value: string): string {
    return value ? value.charAt(0).toLocaleUpperCase() + value.slice(1) : value;
}

function nameOf(species: string, who: ArkDialogueWho, words: ArkDialogueWords, forTitle: boolean): string {
    if (!known(who)) return species;
    if (who.mine) return who.nickname ?? fill(words.yours, {kind: species});
    if (who.ownerName) {
        return forTitle ? fill(words.possessive, {owner: who.ownerName, kind: species}) : `${who.nickname ?? species} · ${who.ownerName}`;
    }
    if (who.nickname) return who.nickname;
    return who.owned === false ? fill(words.wild, {kind: species}) : fill(words.another, {kind: species});
}

/**
 * What each animal in a conversation is called: the reader's own "Your Great Egret" (or its nickname); another person's, where the server
 * allows the name, "Great Egret · Sam" (a title says "Sam's Great Egret"); otherwise "another Great Egret", or "a wild Great Egret" for one
 * born on the Ark. Two that would read alike are told apart. `forTitle`: a heading ("Your Great Egret and Sam's Great Egret"), else a line's name.
 */
export function arkDialogueNames(people: {species: string; who: ArkDialogueWho}[], words: ArkDialogueWords, forTitle = false): string[] {
    const names = people.map((one) => nameOf(one.species, one.who, words, forTitle));
    if (people.length === 2 && known(people[0].who) && known(people[1].who) && names[0].toLowerCase() === names[1].toLowerCase()) {
        const [, second] = people;
        const plain = second.who.nickname === null && second.who.ownerName === null;
        if (second.who.mine && second.who.nickname === null) {
            names[1] = fill(words.yoursOther, {kind: second.species});
        } else if (!second.who.mine && plain) {
            if (second.who.owned === false) {
                names[1] = fill(words.anotherWild, {kind: second.species});
            } else {
                // Two strangers' animals of one kind: the plain kind, then "another".
                names[0] = second.species;
                names[1] = fill(words.another, {kind: second.species});
            }
        } else {
            names[0] += " (1)";
            names[1] += " (2)";
        }
    }
    return forTitle ? names.map((name, at) => (at === 0 ? sentence(name) : name)) : names.map(sentence);
}

/** The list's title: "Your Red Fox and a wild European Hedgehog". */
export function arkDialogueTitle(summary: Pick<ArkDialogueSummary, "speakers" | "who">, words: ArkDialogueWords): string {
    return arkDialoguePair(arkDialogueNames(summary.speakers.map((species, at) => ({species, who: summary.who[at] ?? UNKNOWN_WHO})), words, true), words);
}

/** A conversation's heading: "Your Red Fox and a wild European Hedgehog". */
export function arkDialogueHeading(dialogue: Pick<ArkDialogue, "speakers">, words: ArkDialogueWords): string {
    return arkDialoguePair(arkDialogueNames(dialogue.speakers, words, true), words);
}

/** The name above each speaker's lines, by side: {a: "Your Great Egret", b: "a wild Great Egret"}. */
export function arkDialogueSpeakerNames(dialogue: Pick<ArkDialogue, "speakers">, words: ArkDialogueWords): Partial<Record<ArkDialogueSpeaker, string>> {
    const names = arkDialogueNames(dialogue.speakers, words, false);
    return Object.fromEntries(dialogue.speakers.map((one, at) => [one.speaker, names[at]]));
}

export const ARK_DIALOGUE_WORD_KEYS = [
    "title", "heard", "and", "labelEvent", "labelOverheard", "lesson", "hearIt", "readIt", "play", "pause", "again", "close",
    "free", "cost", "costMany", "unlockNote", "making", "stillMaking", "signIn", "short", "failed", "budget", "age",
    "backupVoice", "loading", "loadFailed", "tryAgain", "more", "empty", "meet", "intro", "metaTitle", "metaDescription",
    "yours", "yoursOther", "another", "wild", "anotherWild", "possessive",
    // OVERHEARD-LOG (owner 2026-12-21): the live log's row for a conversation playing over two animals, and the silent bubble's affordance.
    "liveRow", "notVoiced"
] as const;

export type ArkDialogueWords = Record<(typeof ARK_DIALOGUE_WORD_KEYS)[number], string>;

/** A locale file's `arkDialogue`, English key by key where it lacks one. */
export function arkDialogueWords(own: unknown, english: unknown): ArkDialogueWords {
    const mine = record(own) ?? {};
    const fallback = record(english) ?? {};
    return Object.fromEntries(ARK_DIALOGUE_WORD_KEYS.map((key) => [key, text(mine[key]) ?? text(fallback[key]) ?? ""])) as ArkDialogueWords;
}

export function arkDialoguePrice(quote: ArkDialogueQuote, words: ArkDialogueWords): string {
    if (quote.freeUnlock) return words.free;
    return (quote.credits === 1 ? words.cost : words.costMany).replace("{credits}", String(quote.credits));
}

/** Why an unlock did not happen, in the reader's words. */
export function arkDialogueRefusal(reason: string | null, words: ArkDialogueWords): string {
    switch (reason) {
        case "insufficient_credits":
            return words.short;
        case "sign_in_required":
            return words.signIn;
        case "age_restricted":
            return words.age;
        case "budget":
            return words.budget;
        default:
            return words.failed;
    }
}
