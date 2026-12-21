/**
 * SPEECH-BUBBLES (owner 2026-12-19): what an animal says in the Ark, cut into the short pieces a bubble over its head
 * shows one at a time: one or two short lines, cut where a person would pause (a sentence's end, then a comma once the
 * piece has a few words), never leaving one word alone at a sentence's end. The same rules as the films' captions (up to
 * five or six words a piece, the word being said lit). Pure; the scene's bubbles (`src/ark-scene/speech-bubbles.ts`)
 * and the tests read it.
 */

/** At most this many words in one piece (two short lines in the bubble). */
export const SPEECH_CHUNK_WORDS = 6;
/** About this many characters fill the bubble's two lines; a piece stops before it runs past. */
export const SPEECH_CHUNK_CHARS = 38;
/** Scripts written without spaces (Chinese, Japanese, Thai): cut into runs of about this many characters. */
const UNSPACED_RUN = 12;

const SENTENCE_END = /[.!?…。！？]["'”’»)\]]*$/u;
const PAUSE = /[,;:—–，、；：]["'”’»)\]]*$/u;
const UNSPACED = /[\u3040-\u30ff\u3400-\u9fff\uf900-\ufaff\u0e00-\u0e7f\uac00-\ud7af]/u;

/**
 * The words of what is said, as shown: markdown's marks and a drawing's fenced block left out, runs of space collapsed.
 * A long run with no spaces (Chinese, Japanese, Thai) is cut after its punctuation, then into short runs, so it reads
 * as words do.
 */
export function speechWords(raw: string): string[] {
    const text = speechText(raw);
    if (!text) return [];
    const words: string[] = [];
    for (const token of text.split(/\s+/u)) {
        if (!token) continue;
        if (token.length > UNSPACED_RUN && UNSPACED.test(token)) words.push(...unspacedRuns(token));
        else words.push(token);
    }
    return words;
}

/** The text a bubble shows: no fenced drawings, no markdown marks, no links' addresses. */
export function speechText(raw: string): string {
    let inFence = false;
    const lines: string[] = [];
    for (const line of raw.replace(/\r\n/g, "\n").split("\n")) {
        if (line.trim().startsWith("```")) {
            inFence = !inFence;
            continue;
        }
        if (inFence) continue;
        lines.push(line
            .replace(/^\s{0,3}(#{1,6}\s+|>\s?|[-*+]\s+|\d+[.)]\s+)/u, "")
            .replace(/!?\[([^\]]*)\]\([^)]*\)/gu, "$1")
            .replace(/(\*\*|__|\*|_|`|~~)/gu, ""));
    }
    return lines.join(" ").replace(/\s+/gu, " ").trim();
}

function unspacedRuns(token: string): string[] {
    const runs: string[] = [];
    let current = "";
    for (const character of Array.from(token)) {
        current += character;
        if (/[。！？，、；：.!?,;:]/u.test(character) || Array.from(current).length >= UNSPACED_RUN) {
            runs.push(current);
            current = "";
        }
    }
    if (current) {
        // (A short tail joins the run before it rather than standing alone.)
        if (runs.length && Array.from(current).length <= 2) runs[runs.length - 1] += current;
        else runs.push(current);
    }
    return runs;
}

/** One piece: the words [from, to) of the line. */
export type SpeechChunk = {from: number; to: number};

/** The line's pieces in order (every word in exactly one). */
export function speechChunks(words: readonly string[]): SpeechChunk[] {
    const chunks: SpeechChunk[] = [];
    let from = 0;
    let chars = 0;
    for (let index = 0; index < words.length; index += 1) {
        const word = words[index];
        const count = index - from + 1;
        chars += (count > 1 ? 1 : 0) + Array.from(word).length;
        const last = index === words.length - 1;
        if (last) break;
        const nextChars = chars + 1 + Array.from(words[index + 1]).length;
        let cut = false;
        if (SENTENCE_END.test(word)) cut = true;
        else if (PAUSE.test(word) && count >= 3) cut = true;
        else if (count >= SPEECH_CHUNK_WORDS || nextChars > SPEECH_CHUNK_CHARS) {
            // (A pause one or two words on, within a little more room: cut there, not mid-phrase ("… grass at | dawn,").)
            const after = words[index + 2];
            const pauseNext = SENTENCE_END.test(words[index + 1]) || PAUSE.test(words[index + 1]);
            const pauseAfter = after !== undefined && (SENTENCE_END.test(after) || PAUSE.test(after));
            const afterChars = after === undefined ? Infinity : nextChars + 1 + Array.from(after).length;
            const roomy = (pauseNext && count + 1 <= SPEECH_CHUNK_WORDS + 2 && nextChars <= SPEECH_CHUNK_CHARS + 10)
                || (pauseAfter && count + 2 <= SPEECH_CHUNK_WORDS + 2 && afterChars <= SPEECH_CHUNK_CHARS + 10);
            cut = !roomy;
        }
        if (cut) {
            chunks.push({from, to: index + 1});
            from = index + 1;
            chars = 0;
        }
    }
    if (from < words.length) chunks.push({from, to: words.length});
    return chunks;
}

/** The piece holding word `word` (the last piece past the end, the first before the start); -1 with none. */
export function speechChunkAt(chunks: readonly SpeechChunk[], word: number): number {
    if (!chunks.length) return -1;
    if (word < 0) return 0;
    for (let index = 0; index < chunks.length; index += 1) if (word < chunks[index].to) return index;
    return chunks.length - 1;
}

/**
 * How long a piece stays up once its last word is said, at least, so it can be read (s): longer pieces longer, never
 * under a second. The bubble's own reading floor; a voice that runs on sooner moves it on.
 */
export function speechChunkHold(words: number): number {
    return Math.max(1, Math.min(2.6, 0.5 + 0.28 * words));
}

const VOWEL_GROUPS = /[aeiouyàáâäãåæèéêëìíîïòóôöõøùúûüýœ]+/giu;

/**
 * How long a word takes to say with no voice to follow (s), its pause after it included: the talking jaw's own pace
 * (`talking.ts` TextMouth: 0.13 s a syllable, a vowel group each; 0.32 s after a sentence, 0.16 after a comma), so the
 * lit word and the jaw keep step. A word with no Latin vowels (another script) counts a syllable per two or three
 * letters.
 */
export function speechWordSeconds(word: string): number {
    const groups = word.match(VOWEL_GROUPS)?.length ?? 0;
    const letters = Array.from(word.replace(/[^\p{L}\p{N}]/gu, "")).length;
    const syllables = groups > 0 ? groups : Math.max(1, Math.round(letters / (UNSPACED.test(word) ? 1.4 : 2.5)));
    const pause = SENTENCE_END.test(word) ? 0.32 : PAUSE.test(word) ? 0.16 : 0.03;
    return Math.min(syllables, 8) * 0.13 + pause;
}

// MARK: Silent lines (owner 2026-12-21: "these dialogues are going too fast to read")

/**
 * A line with no voice to follow (voices are off, so overheard conversations are silent; a reply with its chat hidden and
 * no speech) is read, not heard: its words come at a reading pace, never past this many a second.
 */
export const SPEECH_SILENT_WORDS_PER_SECOND = 2.5;
/** A piece, however short, stays up at least this long (s), counted from its first word. */
export const SPEECH_SILENT_PHRASE_SECONDS = 1.2;
/** The whole line stays up this long (s) after its last word before the next line (or the line's end). */
export const SPEECH_SILENT_LINE_HOLD = 2.5;

/** How long a word takes in a silent line (s): the jaw's own time, but never under 1 / 2.5 s, so no more than 2.5 words a second. */
export function speechSilentWordSeconds(word: string): number {
    return Math.max(1 / SPEECH_SILENT_WORDS_PER_SECOND, speechWordSeconds(word));
}

/**
 * When each word of a silent line is said (s on the line's own clock), the words from `prior.starts.length` on added after
 * what is already timed (a streaming line keeps the times it has; a new word begins no earlier than `begin`). Each piece
 * is up at least `SPEECH_SILENT_PHRASE_SECONDS` from its first word to the next piece's first. `starts[i]` / `ends[i]` are
 * the word's own time to be said; the piece's hold is the wait before the next piece's first start.
 */
export function speechSilentTimeline(
    words: readonly string[],
    chunks: readonly SpeechChunk[],
    begin = 0,
    prior: {starts: readonly number[]; ends: readonly number[]} = {starts: [], ends: []}
): {starts: number[]; ends: number[]} {
    const starts = [...prior.starts];
    const ends = [...prior.ends];
    let at = Math.max(begin, ends[ends.length - 1] ?? begin);
    for (let index = starts.length; index < words.length; index += 1) {
        const chunkIndex = speechChunkAt(chunks, index);
        const chunk = chunks[chunkIndex];
        if (chunk && chunk.from === index && chunkIndex > 0) {
            // (The piece before stays up for its phrase time, from its own first word.)
            const before = chunks[chunkIndex - 1];
            const firstOfBefore = starts[before.from];
            if (firstOfBefore !== undefined) at = Math.max(at, firstOfBefore + SPEECH_SILENT_PHRASE_SECONDS);
        }
        starts.push(at);
        at += speechSilentWordSeconds(words[index]);
        ends.push(at);
    }
    return {starts, ends};
}

/** From a silent line's first word to its last word said (s), as `speechSilentTimeline` times it; 0 with no words. */
export function speechSilentDuration(raw: string): number {
    const words = speechWords(raw);
    if (!words.length) return 0;
    const {ends} = speechSilentTimeline(words, speechChunks(words));
    return ends[ends.length - 1] ?? 0;
}

/** From a silent line's first word to when the next line may start (s): its words said, then the whole line held. */
export function speechSilentLineSeconds(raw: string): number {
    const words = speechWords(raw);
    if (!words.length) return 0;
    const chunks = speechChunks(words);
    const last = chunks[chunks.length - 1];
    return speechSilentDuration(raw) + speechSilentFinalHold(last ? last.to - last.from : words.length);
}

/** How long a silent line is up after its last word is said (s): at least the line hold, longer for a long last piece. */
export function speechSilentFinalHold(lastPieceWords: number): number {
    return Math.max(SPEECH_SILENT_LINE_HOLD, speechChunkHold(lastPieceWords));
}

/** The speakers' colours: the films' caption colours, in order (the chat's animal first). */
export const SPEECH_COLOURS = ["#ffd666", "#8cdcff", "#c8ffaa", "#ff8060"] as const;
/** The reader's own bubble: the Ark's lime. */
export const SPEECH_YOU_COLOUR = "#c8fa63";
