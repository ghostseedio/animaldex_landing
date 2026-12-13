/**
 * Overheard on the Ark (ark-talk-others DESIGN §6, §7.2): the shapes the
 * dialogue functions answer in, read tolerantly, and the small rules the
 * player, the strip and /ark/overheard share. No server imports.
 */

export type ArkDialogueSpeaker = "a" | "b";
export type ArkDialogueWord = {text: string; start: number; end: number};

export type ArkDialogueLine = {
    n: number;
    speaker: ArkDialogueSpeaker;
    species: string;
    text: string;
    audioUrl: string | null;
    words: ArkDialogueWord[];
    ms: number | null;
    backupVoice: boolean;
};

export type ArkDialogue = {
    id: string;
    /** "voiced" plays; "voicing" is on its way; "scripted"/"voice_failed" can be asked for; "text_only" is read. */
    voiceState: string;
    gapMs: number;
    lesson: string | null;
    overheard: boolean;
    speakers: {speaker: ArkDialogueSpeaker; species: string}[];
    lines: ArkDialogueLine[];
};

export type ArkDialogueSummary = {
    id: string;
    voiceState: string;
    lesson: string | null;
    overheard: boolean;
    speakers: string[];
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
        return species ? [{speaker: speaker.speaker === "b" ? "b" : "a", species}] : [];
    });
    return {
        id,
        voiceState: text(row.voice_state) ?? "text_only",
        gapMs: typeof row.gap_ms === "number" && row.gap_ms >= 0 ? Math.min(row.gap_ms, 3000) : 250,
        lesson: text(row.lesson),
        overheard: seedIsNeighbours(row),
        speakers: named.length ? named : (["a", "b"] as const).flatMap((speaker) => {
            const species = lines.find((line) => line.speaker === speaker)?.species;
            return species ? [{speaker, species}] : [];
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
        return id && firstLine && speakers.length
            ? [{id, voiceState: text(row.voice_state) ?? "text_only", lesson: text(row.lesson), overheard: seedIsNeighbours(row), speakers, firstLine}]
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

export const ARK_DIALOGUE_WORD_KEYS = [
    "title", "heard", "and", "labelEvent", "labelOverheard", "lesson", "hearIt", "readIt", "play", "pause", "again", "close",
    "free", "cost", "costMany", "unlockNote", "making", "stillMaking", "signIn", "short", "failed", "budget", "age",
    "backupVoice", "loading", "loadFailed", "tryAgain", "more", "empty", "meet", "intro", "metaTitle", "metaDescription"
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
