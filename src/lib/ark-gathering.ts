/**
 * Ark gatherings on the web: your animal and up to three that can really reach
 * it talk together, or answer your question (ark-talk-others, lane gather-srv;
 * shapes frozen in fixtures/gatherings). The server decides who may come and
 * writes every line; this reads its answers tolerantly and holds the small
 * rules the sheet and the tests share. No server imports.
 */

import {UNKNOWN_WHO, type ArkDialogue} from "@/lib/ark-dialogue";

export const ARK_GATHERINGS_FLAG = "ark_gatherings";

export const ARK_GATHERING_QUESTION_MAX = 600;

export type ArkGatheringKind = "gather" | "ask";

export type ArkGatheringParticipant = {
    animalId: string;
    species: string;
    modelSlug: string | null;
    /** Your own animal's nickname, only ever on yours. */
    nickname: string | null;
    isYou: boolean;
    awakeNow: boolean | null;
};

export type ArkGatheringLine = {
    n: number;
    animalId: string;
    text: string;
    audioUrl: string | null;
    words: {text: string; start: number; end: number}[];
    ms: number | null;
    backupVoice: boolean;
    /** The stream gave up on this turn. */
    failed: boolean;
};

export type ArkGathering = {
    /** Null for a reply that is not a stored gathering (an emergency answer). */
    id: string | null;
    kind: ArkGatheringKind;
    question: string | null;
    createdAt: string | null;
    /** "off", "locked", "unlocked" ("voiced" once the clips are here). */
    voiceState: string;
    gapMs: number;
    participants: ArkGatheringParticipant[];
    lines: ArkGatheringLine[];
};

function record(raw: unknown): Record<string, unknown> | null {
    return raw && typeof raw === "object" && !Array.isArray(raw) ? raw as Record<string, unknown> : null;
}

function text(raw: unknown): string | null {
    return typeof raw === "string" && raw.trim() ? raw.trim() : null;
}

function rows(raw: unknown): Record<string, unknown>[] {
    return Array.isArray(raw) ? raw.map(record).filter((row): row is Record<string, unknown> => row !== null) : [];
}

function participant(row: Record<string, unknown>): ArkGatheringParticipant | null {
    const animalId = text(row.animal_id) ?? text(row.capture_id);
    if (!animalId) return null;
    return {
        animalId,
        species: text(row.species_name) ?? text(row.animal_name) ?? "",
        modelSlug: text(row.model_slug),
        nickname: row.is_you === true ? text(row.nickname) : null,
        isYou: row.is_you === true,
        awakeNow: typeof row.awake_now === "boolean" ? row.awake_now : null
    };
}

function participants(raw: unknown): ArkGatheringParticipant[] {
    return rows(raw).flatMap((row) => participant(row) ?? []);
}

/** Audio only from a secure address. */
function audio(raw: unknown): string | null {
    const url = text(raw);
    return url && (url.startsWith("https://") || url.startsWith("/")) ? url : null;
}

function words(raw: unknown): ArkGatheringLine["words"] {
    return rows(raw).flatMap((row) => {
        const word = text(row.text);
        return word && typeof row.start === "number" && typeof row.end === "number" ? [{text: word, start: row.start, end: row.end}] : [];
    });
}

function lines(raw: unknown): ArkGatheringLine[] {
    return rows(raw).flatMap((row, index): ArkGatheringLine[] => {
        const said = text(row.text);
        const animalId = text(row.animal_id);
        if (!said || !animalId) return [];
        return [{
            n: typeof row.n === "number" ? row.n : index + 1,
            animalId,
            text: said,
            audioUrl: audio(row.audio_url),
            words: words(row.words),
            ms: typeof row.ms === "number" && row.ms > 0 ? row.ms : null,
            backupVoice: row.provider === "google_tts",
            failed: false
        }];
    }).sort((a, b) => a.n - b.n);
}

function gap(raw: unknown): number {
    return typeof raw === "number" && raw >= 0 ? Math.min(raw, 3000) : 250;
}

/** `ark_gathering_v1`. Null when there is nothing to show. */
export function decodeArkGathering(raw: unknown): ArkGathering | null {
    const row = record(raw);
    const id = row ? text(row.id) : null;
    const said = row ? lines(row.lines) : [];
    if (!row || !id || !said.length) return null;
    return {
        id,
        kind: row.kind === "ask" ? "ask" : "gather",
        question: text(row.question),
        createdAt: text(row.created_at),
        voiceState: text(row.voice_state) ?? "off",
        gapMs: gap(row.gap_ms),
        participants: participants(row.participants),
        lines: said
    };
}

export type ArkGatheringSummary = {id: string; kind: ArkGatheringKind; question: string | null; createdAt: string | null; participants: ArkGatheringParticipant[]; firstLine: string};

/** `ark_gatherings_v1`. */
export function decodeArkGatheringList(raw: unknown): ArkGatheringSummary[] {
    return rows(record(raw)?.gatherings).flatMap((row) => {
        const id = text(row.id);
        const firstLine = text(row.first_line);
        return id && firstLine
            ? [{id, kind: row.kind === "ask" ? "ask" as const : "gather" as const, question: text(row.question), createdAt: text(row.created_at), participants: participants(row.participants), firstLine}]
            : [];
    });
}

export type ArkGatheringOpen = {canGather: boolean; reason: string | null; animalId: string | null; species: string | null};

/** `ark_gathering_open_v1`. */
export function decodeArkGatheringOpen(raw: unknown): ArkGatheringOpen {
    const row = record(raw);
    const canGather = row?.can_gather === true;
    return {
        canGather,
        reason: canGather ? null : text(row?.reason) ?? "off",
        animalId: text(row?.animal_id),
        species: text(row?.species_name)
    };
}

export type ArkGatheringCandidates =
    | {state: "found"; companions: ArkGatheringParticipant[]; linesMax: number}
    | {state: "nobody"; nearest: {species: string; why: string} | null; message: string | null}
    | {state: "refused"; reason: string};

/** The chat function's answer to `candidates`, and to a `start` that did not stream. */
export function decodeArkGatheringCandidates(raw: unknown): ArkGatheringCandidates {
    const row = record(raw);
    const reason = text(row?.reason) ?? text(row?.error);
    if (reason === "nobody_near") {
        const nearest = record(row?.nearest);
        const species = text(nearest?.species_name);
        return {state: "nobody", nearest: species ? {species, why: text(nearest?.why) ?? ""} : null, message: text(row?.message)};
    }
    const companions = participants(row?.companions);
    if (row?.ok === true && !reason && companions.length) {
        const max = typeof row.lines_max === "number" && row.lines_max > 0 ? Math.floor(row.lines_max) : 8;
        return {state: "found", companions, linesMax: max};
    }
    return {state: "refused", reason: reason ?? "retry"};
}

export type ArkGatheringRun = {
    gathering: ArkGathering;
    /** The closing frame arrived. */
    finished: boolean;
};

export function arkGatheringRun(kind: ArkGatheringKind, question: string | null): ArkGatheringRun {
    return {gathering: {id: null, kind, question, createdAt: null, voiceState: "off", gapMs: 250, participants: [], lines: []}, finished: false};
}

/** One stream frame onto what is shown. Frames this build does not know change nothing. */
export function arkGatheringFrame(run: ArkGatheringRun, frame: Record<string, unknown>): ArkGatheringRun {
    const change = (next: Partial<ArkGathering>) => ({...run, gathering: {...run.gathering, ...next}});
    if (frame.flow === "conversation") {
        const id = text(record(frame.gathering)?.id);
        return change({id, participants: participants(frame.speakers)});
    }
    if (frame.done === true) return {...run, finished: true};
    const turn = record(frame.turn);
    if (turn) {
        const animalId = text(turn.participant);
        if (!animalId || typeof turn.index !== "number") return run;
        const n = turn.index + 1;
        const line: ArkGatheringLine = {n, animalId, text: "", audioUrl: null, words: [], ms: null, backupVoice: false, failed: false};
        return change({lines: [...run.gathering.lines.filter((one) => one.n !== n), line]});
    }
    if (typeof frame.turn_index !== "number") return run;
    const n = frame.turn_index + 1;
    const delta = typeof frame.delta === "string" ? frame.delta : "";
    const failed = typeof frame.error === "string";
    if (!delta && !failed) return run;
    return change({lines: run.gathering.lines.map((line) => line.n === n ? {...line, text: line.text + delta, failed: line.failed || failed} : line)});
}

/** Reads an event stream's `data:` lines, one JSON frame each. */
export async function readArkGatheringStream(body: ReadableStream<Uint8Array>, onFrame: (frame: Record<string, unknown>) => void): Promise<void> {
    const reader = body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";
    const take = (block: string) => {
        const payload = block.split("\n").find((line) => line.startsWith("data:"))?.slice(5).trim();
        if (!payload) return;
        let frame: unknown = null;
        try {
            frame = JSON.parse(payload);
        } catch {
            return;
        }
        const row = record(frame);
        if (row) onFrame(row);
    };
    for (;;) {
        const {done, value} = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, {stream: true}).replace(/\r\n/g, "\n");
        const blocks = buffer.split("\n\n");
        buffer = blocks.pop() ?? "";
        blocks.forEach(take);
    }
    take(buffer);
}

export type ArkGatheringQuote = {available: boolean; voiced: boolean; credits: number; freeUnlock: boolean; balance: number};

/** `ark_gathering_voice_quote_v1`. */
export function decodeArkGatheringQuote(raw: unknown): ArkGatheringQuote {
    const row = record(raw);
    return {
        available: row !== null && row.available === true,
        voiced: row?.voiced === true,
        credits: typeof row?.credits === "number" ? Math.max(0, Math.floor(row.credits)) : 0,
        freeUnlock: row?.free_unlock === true,
        balance: typeof row?.balance === "number" ? row.balance : 0
    };
}

/** The chat function's `voice` answer onto the gathering shown: the clips, or why not. */
export function arkGatheringVoiced(gathering: ArkGathering, raw: unknown): {gathering: ArkGathering} | {reason: string} {
    const row = record(raw);
    const voiced = row?.ok === true ? lines(row.lines) : [];
    if (!row || !voiced.length || voiced.some((line) => !line.audioUrl)) {
        return {reason: text(row?.reason) ?? text(row?.error) ?? "retry"};
    }
    return {gathering: {...gathering, voiceState: "voiced", gapMs: gap(row.gap_ms), lines: voiced}};
}

/** Every line has its clip. */
export function arkGatheringPlayable(gathering: ArkGathering): boolean {
    return gathering.lines.length > 0 && gathering.lines.every((line) => line.audioUrl);
}

/** What the overheard player's hook plays: the same clips, gaps and lit words. */
export function arkGatheringAsDialogue(gathering: ArkGathering): ArkDialogue {
    return {
        id: gathering.id ?? "",
        voiceState: gathering.voiceState,
        gapMs: gathering.gapMs,
        lesson: null,
        overheard: false,
        speakers: [],
        lines: gathering.lines.map((line) => ({
            n: line.n,
            speaker: "a",
            species: "",
            who: UNKNOWN_WHO,
            text: line.text,
            audioUrl: line.audioUrl,
            words: line.words,
            ms: line.ms,
            backupVoice: line.backupVoice,
            animalId: line.animalId
        }))
    };
}

/** The two ways in, before the sheet has asked the server for the rest of its words. */
export function arkGatheringButtons(locale: string): {gather: string; ask: string} {
    return locale.slice(0, 2) === "id"
        ? {gather: "Kumpulkan satwa terdekat", ask: "Tanya satwa di sekitar"}
        : {gather: "Gather nearby animals", ask: "Ask the animals nearby"};
}

export const ARK_GATHERING_WORD_KEYS = [
    "gather", "ask", "label", "aiNotice", "intro", "askIntro", "questionLabel", "questionPlaceholder", "find", "finding", "with", "yours",
    "resting", "cost", "start", "talking", "nobody", "nobodyWhy", "across_water", "on_land", "too_far", "asleep",
    "hunting", "lineFailed", "again", "earlier", "remove", "removeConfirm", "back", "close", "loading",
    "loadFailed", "tryAgain", "interrupted", "signIn", "signInAction", "age", "notYours", "notOnArk", "animalResting",
    "budget", "off", "limit", "useCredits", "noCredits", "hearIt", "free", "costOne", "costMany", "making", "play",
    "pause", "playAgain", "voiceFailed", "backupVoice", "entryTitle", "askPlaceholder", "startGather", "startAsk",
    // GATHER-LIVE (owner 2026-12-21): a live gathering on the Ark.
    "liveIntro", "liveStart", "liveStartOne", "liveStartFree", "liveCost", "liveLabel", "onTheirWay", "almostThere", "waitingWords", "talkingNow", "ended", "calledOff", "coming", "arrived", "hadToLeave", "wontCome", "watch", "soundOn", "soundOff", "replay", "paid", "paidOne", "needCredits", "nobodyAgreed", "hostAsleep", "hostCannot", "wakeMin", "wakeHours", "decline_asleep", "decline_asleep_plain", "decline_dormant", "decline_unwell", "decline_kept", "decline_steered", "decline_busy", "decline_too_far", "decline_across_water", "decline_on_land", "decline_hunter_in_circle", "decline_would_hunt", "decline_feared", "decline_rival", "decline_hungry", "decline_danger_near", "decline_not_now"
] as const;

/** `latestMessages` is the chat's own word (`askAnimalDex.latestMessages`), handed along with them. */
export type ArkGatheringWords = Record<(typeof ARK_GATHERING_WORD_KEYS)[number], string> & {latestMessages: string};

/** A locale file's `arkGathering`, English key by key where it lacks one. */
export function arkGatheringWords(own: unknown, english: unknown): ArkGatheringWords {
    const mine = record(own) ?? {};
    const fallback = record(english) ?? {};
    return Object.fromEntries([...ARK_GATHERING_WORD_KEYS, "latestMessages"].map((key) => [key, text(mine[key]) ?? text(fallback[key]) ?? ""])) as ArkGatheringWords;
}

/** Why nobody can come, in the reader's words. */
export function arkGatheringNobody(found: {nearest: {species: string; why: string} | null; message: string | null}, words: ArkGatheringWords): string {
    const why = found.nearest && ["across_water", "on_land", "too_far", "asleep", "hunting"].includes(found.nearest.why)
        ? words[found.nearest.why as "across_water"]
        : null;
    return why && found.nearest ? words.nobodyWhy.replace("{species}", found.nearest.species).replace("{why}", why) : words.nobody;
}

/** A refusal's words. */
export function arkGatheringRefusal(reason: string | null, words: ArkGatheringWords): string {
    switch (reason) {
        case "sign_in_required":
        case "not_authenticated":
            return words.signIn;
        case "age_restricted":
            return words.age;
        case "not_yours":
            return words.notYours;
        case "not_on_ark":
        case "not_found":
            return words.notOnArk;
        case "resting":
            return words.animalResting;
        case "budget":
            return words.budget;
        case "off":
        case "restricted":
            return words.off;
        case "daily_limit_reached":
            return words.limit;
        case "insufficient_credits":
            return words.noCredits;
        case "speech_failed":
            return words.voiceFailed;
        default:
            return words.loadFailed;
    }
}

export function arkGatheringPrice(quote: ArkGatheringQuote, words: ArkGatheringWords): string {
    if (quote.freeUnlock) return words.free;
    return (quote.credits === 1 ? words.costOne : words.costMany).replace("{credits}", String(quote.credits));
}
