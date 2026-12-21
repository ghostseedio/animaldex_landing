/**
 * CLIP-CAPTIONS-UI: the captions of a voiced Ark moment clip, drawn by the player the way the daily films draw theirs
 * (scripts/ark-story-director/compose.py `caption_chunks` / `draw_caption`): 1 to 4 words at a time, the word being said
 * popped in its speaker's colour. The same rules are on iOS (`ArkClipCaptions.swift`) and Android (`ArkClipCaptions.kt`).
 *
 * Beside each clip's `<stem>.mp4` in the public `ark-moment-clips` bucket the clip job keeps `<stem>.words.json` (the word
 * timings, version 1: `{lines: [{speaker: {role, name}, text, t0, t1, words: [{w, t0, t1}]}]}`) and `<stem>.vtt`. The
 * sidecar addresses come from the clip's own address, so no row carries them. An older clip has no files: no captions,
 * never an error. Pure: no browser here (`components/ark-moments/clip-captions.tsx` is the player's part).
 */

export const ARK_CLIP_BUCKET = "ark-moment-clips";
/** The chat's clip cards are Ark snaps' films (`scripts/ark-snaps/film.mjs`), voiced the same way and kept in their own bucket. */
export const ARK_SNAP_BUCKET = "ark-snaps";

/** `https://<host>/storage/v1/object/public/<ark-moment-clips|ark-snaps>/<stem>.mp4` (a query or fragment is dropped first). */
const CLIP_URL = new RegExp(`^(https://[^/?#\\s]+/storage/v1/object/public/(?:${ARK_CLIP_BUCKET}|${ARK_SNAP_BUCKET})/[^?#\\s]+)\\.mp4$`, "i");

/** The clip's caption files, or null when this is not a voiced Ark clip's address (a story film, a lesson video, a file). */
export function arkClipCaptionUrls(videoUrl: string | null | undefined): {words: string; vtt: string} | null {
    if (typeof videoUrl !== "string") return null;
    const match = CLIP_URL.exec(videoUrl.split("#")[0].split("?")[0].trim());
    if (!match) return null;
    return {words: `${match[1]}.words.json`, vtt: `${match[1]}.vtt`};
}

export type ClipCaptionWord = {w: string; t0: number; t1: number};
export type ClipCaptionChunk = {
    /** Index into `ClipCaptions.speakers`. */
    speaker: number;
    t0: number;
    t1: number;
    words: ClipCaptionWord[];
};
export type ClipCaptionSpeaker = {name: string | null; role: string; colour: string};
export type ClipCaptions = {chunks: ClipCaptionChunk[]; speakers: ClipCaptionSpeaker[]};

const EMPHATIC = new Set([
    "mine", "all", "him", "big", "eats", "everybody", "nobody", "wrong", "seeds", "birds", "never", "always", "everything",
    "nothing", "alone", "home", "help", "run", "stop", "no", "yes", "love", "fair", "thanks", "neighbour", "neighbor"
]);
const BREAK_BEFORE = new Set(["and", "but", "so", "or", "because", "then", "when", "if", "you", "i'm", "that's", "the"]);
const STOPS = [".", ",", "!", "?", "…", "-", "—", ";", ":"];
export const CAPTION_MAX_WORDS = 4;

/** The films' speaker colours: a hunter (the foe) warm, the others by order of first line. */
export const CAPTION_FOE_COLOUR = "rgb(255,128,96)";
export const CAPTION_COLOURS = ["rgb(255,214,102)", "rgb(140,220,255)", "rgb(190,255,160)"] as const;

const bare = (word: string) => word.trim().replace(/^[.,!?;:"'()[\]…\-—]+|[.,!?;:"'()[\]…\-—]+$/g, "").toLowerCase();

/** An emphatic word (the film draws it heavier and bigger while it is said). */
export function isEmphaticWord(word: string): boolean {
    const letters = Array.from(word).filter((c) => c.toLowerCase() !== c.toUpperCase());
    return (letters.length >= 2 && letters.every((c) => c === c.toUpperCase())) || word.trimEnd().endsWith("!") || EMPHATIC.has(bare(word));
}

const round3 = (value: number) => Math.round(value * 1000) / 1000;

/** 1 to 4 words a caption, broken at the phrase's own boundaries (after a comma, a stop, a pause; before a conjunction). */
export function captionChunks(words: readonly ClipCaptionWord[], speaker = 0, maxWords = CAPTION_MAX_WORDS): ClipCaptionChunk[] {
    const groups: ClipCaptionWord[][] = [];
    let current: ClipCaptionWord[] = [];
    words.forEach((word, i) => {
        if (current.length && (current.length >= maxWords || (BREAK_BEFORE.has(bare(word.w)) && current.length >= 2))) {
            groups.push(current);
            current = [];
        }
        current.push(word);
        const next = words[i + 1];
        if (STOPS.some((stop) => word.w.trimEnd().endsWith(stop)) || (next && next.t0 - word.t1 > 0.35)) {
            groups.push(current);
            current = [];
        }
    });
    if (current.length) groups.push(current);
    return groups.map((group, j) => {
        const last = group[group.length - 1];
        const next = j + 1 < groups.length ? groups[j + 1][0].t0 : last.t1 + 0.3;
        return {speaker, t0: round3(group[0].t0 - 0.04), t1: round3(Math.min(next, last.t1 + 0.6)), words: group};
    });
}

const num = (value: unknown): number | null => (typeof value === "number" && Number.isFinite(value) ? value : null);

/**
 * `words.json` as captions, or null when it holds no usable word. A malformed line or word is left out (a missing
 * time, an empty word, an end before its start); the rest still shows.
 */
export function parseClipCaptions(json: unknown): ClipCaptions | null {
    const lines = json && typeof json === "object" ? (json as {lines?: unknown}).lines : null;
    if (!Array.isArray(lines)) return null;
    const speakers: ClipCaptionSpeaker[] = [];
    const chunks: ClipCaptionChunk[] = [];
    for (const line of lines) {
        if (!line || typeof line !== "object") continue;
        const raw = (line as {words?: unknown}).words;
        if (!Array.isArray(raw)) continue;
        const words: ClipCaptionWord[] = [];
        for (const item of raw) {
            if (!item || typeof item !== "object") continue;
            const {w, t0, t1} = item as {w?: unknown; t0?: unknown; t1?: unknown};
            const start = num(t0);
            const end = num(t1);
            if (typeof w !== "string" || !w.trim() || start === null || end === null || end < start) continue;
            words.push({w: w.trim(), t0: start, t1: end});
        }
        if (!words.length) continue;
        const who = (line as {speaker?: unknown}).speaker;
        const role = who && typeof who === "object" && typeof (who as {role?: unknown}).role === "string" ? (who as {role: string}).role : "";
        const rawName = who && typeof who === "object" ? (who as {name?: unknown}).name : null;
        const name = typeof rawName === "string" && rawName.trim() ? rawName.trim() : null;
        let index = speakers.findIndex((s) => s.role === role && s.name === name);
        if (index < 0) {
            index = speakers.length;
            speakers.push({name, role, colour: ""});
        }
        chunks.push(...captionChunks(words, index));
    }
    if (!chunks.length) return null;
    // Colours by order of first line; a hunter keeps the foe's.
    let order = 0;
    for (const speaker of speakers) speaker.colour = speaker.role === "hunter" ? CAPTION_FOE_COLOUR : CAPTION_COLOURS[order++ % CAPTION_COLOURS.length];
    return {chunks, speakers};
}

/** The caption on screen at `t` seconds: the LAST chunk that has started and not ended, or null. */
export function activeCaptionIndex(captions: ClipCaptions, t: number): number {
    for (let i = captions.chunks.length - 1; i >= 0; i--) {
        const chunk = captions.chunks[i];
        if (chunk.t0 <= t && t < chunk.t1) return i;
    }
    return -1;
}

/** The word being said at `t` within a chunk (-1 between words): from its start to its end, at least 0.12 s. */
export function activeWordIndex(chunk: ClipCaptionChunk, t: number): number {
    return chunk.words.findIndex((word) => word.t0 <= t && t < Math.max(word.t1, word.t0 + 0.12));
}

/** How many words of the chunk have been said by `t`. */
export function wordsSaid(chunk: ClipCaptionChunk, t: number): number {
    return chunk.words.filter((word) => t >= word.t1).length;
}

/** How far the word being said pops (the film's 116%; an emphatic word 130%), over 0.09 s. */
export const CAPTION_POP = 1.16;
export const CAPTION_POP_EMPHATIC = 1.3;
export const CAPTION_POP_SECONDS = 0.09;

/** The pop of the word being said: 1 at rest, then up to its full size after a smoothstep from its start. */
export function wordPopScale(word: ClipCaptionWord, t: number): number {
    const k = Math.min(1, Math.max(0, (t - word.t0) / CAPTION_POP_SECONDS));
    const eased = k * k * (3 - 2 * k);
    return 1 + ((isEmphaticWord(word.w) ? CAPTION_POP_EMPHATIC : CAPTION_POP) - 1) * eased;
}

/**
 * Where a picture of `videoW x videoH` lands in a box of `boxW x boxH` under `object-fit` contain or cover: the part of the
 * box the captions are laid out in (a letterboxed clip's own frame; a cropped clip's visible box).
 */
export function pictureRect(boxW: number, boxH: number, videoW: number, videoH: number, fit: "contain" | "cover"): {left: number; top: number; width: number; height: number} {
    if (!(boxW > 0 && boxH > 0 && videoW > 0 && videoH > 0) || fit === "cover") return {left: 0, top: 0, width: Math.max(boxW, 0), height: Math.max(boxH, 0)};
    const scale = Math.min(boxW / videoW, boxH / videoH);
    const width = videoW * scale;
    const height = videoH * scale;
    return {left: (boxW - width) / 2, top: (boxH - height) / 2, width, height};
}

/** The captions' font size in px for a frame of this width: 7% of it (76 px on the films' 1080), kept readable and never huge. */
export function captionFontPx(frameWidth: number): number {
    return Math.min(Math.max(frameWidth * 0.07, 14), 38);
}

/** Where the caption's middle sits in the frame: the films' 71%; a full-bleed feed post (words on a scrim below) 54%. */
export const CAPTION_Y_FILM = 0.71;
export const CAPTION_Y_FEED = 0.54;
