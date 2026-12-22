/**
 * SPEECH-BUBBLES: which word of an animal's line is lit, and when (the timing of one bubble's line, no drawing).
 * `ark-scene/speech-bubbles.ts` draws it; the tests read it.
 *
 * Two clocks, never both on one line:
 * - SILENT: the words are read, at a reading pace from the moment they came (`speechSilentTimeline`).
 * - VOICED: the voice's own words, as it says them (`voice`).
 *
 * VOICE-WAIT (owner 2026-12-21: "when i send a message, the dialogue starts straight away before the voice starts, then it
 * resets"): a reply that WILL be spoken (the chat's voice is on and a clip is on its way) does not start on the silent clock.
 * Its bubble waits ("…", nothing lit, nothing advancing) until the voice's first word arrives, then follows the voice from
 * its first word: no restart, the silent clock never ran. Only when no voice starts within `SPEECH_VOICE_WAIT` seconds of
 * the text being complete (or `SPEECH_VOICE_WAIT_MAX` of the start), or the voice is no longer awaited (it failed, or the
 * reader's allowance is used up: `voiceAwaited(false)` and a short grace for a voice that is only about to be asked for), the
 * silent clock starts, once, from that moment: the whole line is read at the readable pace.
 */

import {speechChunkAt, speechChunkHold, speechChunks, speechSilentFinalHold, speechSilentTimeline, speechWords, type SpeechChunk} from "@/lib/ark/speech-chunks";

/** After its text is complete, how long a bubble waits for the voice's first word (s). */
export const SPEECH_VOICE_WAIT = 4.5;
/** At the most, from the line's start (s): a reply that never completes does not wait for ever. */
export const SPEECH_VOICE_WAIT_MAX = 25;
/** The voice is no longer awaited: it may still be about to be asked for (the reply is typed out, then its clip is asked), so this long first (s). */
export const SPEECH_VOICE_GRACE = 0.9;
/** What a waiting bubble shows (nothing lit: it is not being said yet). */
export const SPEECH_WAITING_WORDS = ["…"] as const;

export type SpeechLineView = {
    words: string[];
    chunks: SpeechChunk[];
    chunkIndex: number;
    /** The word being said (or last said), -1 before the first. */
    current: number;
    /** A word is being said now (lit in the speaker's colour); false: said words only. */
    saying: boolean;
    /** Waiting for the voice: the dots, nothing lit. */
    waiting: boolean;
};

export class SpeechLineClock {
    private raw = "";
    /** Whole words so far (the stream's last, unfinished word waits). */
    private words: string[] = [];
    private chunks: SpeechChunk[] = [];
    /** When each word is said (s), with no voice to follow. */
    private starts: number[] = [];
    private ends: number[] = [];
    private clockEnd = 0;
    /** The voice: its words and the one being said (-1 between). */
    private voiceWords: string[] | null = null;
    private voiceText = "";
    private voiceChunks: SpeechChunk[] = [];
    private voiceWord = -1;
    private voiceAt = 0;
    private voiceSaying = false;
    /** VOICE-WAIT. */
    private waiting = false;
    private waitSince = 0;
    private doneAt = Number.NaN;
    private releaseAt = Number.NaN;
    /** The wait ran out and the silent clock took over: a voice that comes after that does not restart the line (once, owner 2026-12-21). */
    private released = false;
    done = false;

    /** The reply will be spoken: nothing is timed until its voice comes (or the wait runs out). */
    awaitVoice(now: number) {
        if (this.voiceWords || this.released) return;
        if (this.waiting) {
            this.releaseAt = Number.NaN;
            return;
        }
        this.waiting = true;
        this.waitSince = now;
        this.releaseAt = Number.NaN;
    }

    /** The voice is awaited again (a clip is being asked for) or no longer (it failed, or none will be asked). */
    voiceAwaited(on: boolean, now: number) {
        if (!this.waiting) return;
        this.releaseAt = on ? Number.NaN : now + SPEECH_VOICE_GRACE;
    }

    get isWaiting(): boolean {
        return this.waiting;
    }

    /** The wait ran out (or the voice was given up on) and the line is read on the silent clock. */
    get isReleased(): boolean {
        return this.released;
    }

    get hasVoice(): boolean {
        return this.voiceWords !== null;
    }

    feed(chunk: string, now: number) {
        this.raw += chunk;
        this.update(now);
    }

    setText(text: string, now: number) {
        this.raw = text;
        this.update(now);
    }

    private update(now: number) {
        // (A word is whole once something follows it, or the line is done.)
        const ready = this.done ? this.raw : this.raw.replace(/\S+$/u, "");
        const words = speechWords(ready);
        if (words.length < this.words.length) {
            // (Rewritten: the clock starts over from now.)
            this.starts = [];
            this.ends = [];
            this.clockEnd = 0;
        }
        this.words = words;
        this.chunks = speechChunks(words);
        // Waiting for a voice: the words are kept, nothing is timed (the silent clock must not run ahead of a voice that follows).
        if (this.waiting) return;
        // No voice to follow: the words are read, so they come at a reading pace (at most 2.5 a second) and each piece stays up
        // long enough to read, however far behind the text this runs (owner 2026-12-21).
        const timed = speechSilentTimeline(words, this.chunks, Math.max(now, this.clockEnd), {starts: this.starts, ends: this.ends});
        this.starts = timed.starts;
        this.ends = timed.ends;
        this.clockEnd = this.ends[this.ends.length - 1] ?? this.clockEnd;
    }

    /** The voice reached word `word` of `text` (its spoken words, one space between). */
    voice(word: number, text: string | null, now: number) {
        if (this.released) return;
        if (text !== null && text !== this.voiceText) {
            const words = text.split(" ").filter(Boolean);
            if (words.length) {
                this.voiceWords = words;
                this.voiceText = text;
                this.voiceChunks = speechChunks(words);
            }
        }
        if (!this.voiceWords) return;
        // The voice is here: the wait is over, and the silent clock never ran.
        this.waiting = false;
        // (Between two words the last one stays, no longer lit.)
        this.voiceSaying = word >= 0;
        if (word >= 0) this.voiceWord = Math.min(word, this.voiceWords.length - 1);
        this.voiceAt = now;
    }

    end(now: number) {
        if (this.done) return;
        this.done = true;
        if (this.waiting) this.doneAt = now;
        this.update(now);
    }

    /** No voice came: the silent clock starts now, once, over the whole line. */
    private release(now: number) {
        this.waiting = false;
        this.released = true;
        this.starts = [];
        this.ends = [];
        this.clockEnd = 0;
        this.update(now);
    }

    /** When its last piece has been up long enough to read (s). */
    finishedAt(): number {
        if (this.voiceWords) {
            // (A voice that has not reached its last word may only be slow to fetch the next sentence: wait for it.)
            const waiting = this.voiceWord < this.voiceWords.length - 1;
            return this.voiceAt + (waiting ? 8 : speechChunkHold(4));
        }
        if (this.waiting) return this.deadline();
        // (A silent line: the whole line stays up for the line hold, at least, after its last word.)
        const last = this.chunks[this.chunks.length - 1];
        return last ? (this.ends[this.ends.length - 1] ?? 0) + speechSilentFinalHold(last.to - last.from) : 0;
    }

    private deadline(): number {
        const byText = Number.isFinite(this.doneAt) ? this.doneAt + SPEECH_VOICE_WAIT : Infinity;
        return Math.min(this.waitSince + SPEECH_VOICE_WAIT_MAX, byText);
    }

    /** What it shows at `now`, or null (nothing yet, or over). */
    view(now: number): SpeechLineView | null {
        if (this.waiting && !this.voiceWords) {
            if (now >= this.deadline() || (Number.isFinite(this.releaseAt) && now >= this.releaseAt)) this.release(now);
            else return {words: [...SPEECH_WAITING_WORDS], chunks: [{from: 0, to: 1}], chunkIndex: 0, current: -1, saying: false, waiting: true};
        }
        const voiced = this.voiceWords !== null;
        const words = voiced ? this.voiceWords! : this.words;
        if (!words.length) return null;
        let current: number;
        if (voiced) current = this.voiceWord;
        else {
            current = -1;
            while (current + 1 < this.starts.length && this.starts[current + 1] <= now) current += 1;
        }
        if (current < 0 && !voiced) return null;
        if (this.done && now > this.finishedAt()) return null;
        const chunks = voiced ? this.voiceChunks : this.chunks;
        const chunkIndex = speechChunkAt(chunks, Math.max(current, 0));
        if (!chunks[chunkIndex]) return null;
        // The last word said and its piece's hold over: the word stays lit only while it is being said.
        const saying = voiced ? current >= 0 && this.voiceSaying : now < (this.ends[current] ?? 0);
        return {words, chunks, chunkIndex, current, saying, waiting: false};
    }
}
