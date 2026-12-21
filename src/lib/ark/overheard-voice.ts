/**
 * SCENE-VOICE (owner 2026-12-21, "make the automatic chats over the animals' heads speak too"): the voice of the Ark's own
 * automatic conversation (`speech-scene.ts` `stepActing`: the newest conversation of the animal the viewer looks at, acted
 * over the two speakers' heads). The conversation's lines are voiced already (Google TTS, `ark-dialogue-voice`: each line
 * has its clip and the modelled time of each word); this plays them one at a time and says which word is being heard, so the
 * bubble follows the voice (`SpeechScene.show` with `word`, the voiced path of `speech-bubbles.ts`).
 *
 * Rules, each one a test (`overheard-voice.test.ts`):
 * - Only audio that exists: a conversation is voiced only when the server says so and every line has its clip
 *   (`arkDialoguePlayable`); never a request for a voice. Anything else is read at the readable pace (the silent branch).
 * - Only with the page's sound on (the viewer's own tap made it, the tab is seen): muted, or before any tap, it is silent.
 *   A browser that refuses a clip (its autoplay rules), a clip that fails, or one that has not begun in `START_WAIT` s:
 *   that line, and the rest of the conversation, is read.
 * - One speaker at a time: a line begins only when the last one's clip has ended; the scene lowers its calls and ambience
 *   while it speaks (`gates.under`, `ArkAudio.setUnderSpeech`) and brings them back when it stops. The scene (not this) yields to
 *   a page's own player ("Hear it") and to the chat.
 *
 * Pure: the clips and the page's sound come in through `gates`, so the tests run without a browser.
 */

import {arkDialoguePlayable, type ArkDialogue, type ArkDialogueLine} from "@/lib/ark-dialogue";
import {callSpokenIndex} from "@/lib/ask-animaldex/call-events";

/** What a clip is to this: the part of an `HTMLAudioElement` it uses. */
export type VoiceClip = {
    currentTime: number;
    readonly ended: boolean;
    readonly error: unknown;
    volume: number;
    preload: string;
    play(): Promise<void>;
    pause(): void;
};

export type OverheardVoiceGates = {
    /** The page's sound is on and the page is seen (the viewer's tap turned it on): the only time a voice is heard. */
    allowed: () => boolean;
    /** The scene's calls and ambience sit under the voice (true) or come back (false). */
    under: (under: boolean) => void;
    /** A clip for an address (`new Audio(url)`). */
    clip: (url: string) => VoiceClip;
};

/** A clip that has not begun this many seconds after it was asked to is given up (a slow network: the line is read). */
export const OVERHEARD_START_WAIT = 6;

export type OverheardVoiceStep =
    /** No line is being voiced. */
    | {state: "idle"}
    /** Asked to play; it has not begun yet (nothing shows yet). */
    | {state: "loading"}
    /** Heard now; `word` is the word being said (-1 before the first), null for a line with no word times. */
    | {state: "playing"; word: number | null; first: boolean}
    /** The clip finished. */
    | {state: "ended"}
    /** The voice stopped for this line (sound off, a refused or failed clip): read it. `lasting` false: only this line. */
    | {state: "silent"; lasting: boolean};

type Hearing = {clip: VoiceClip; line: ArkDialogueLine; since: number; began: boolean; refused: boolean; first: boolean};

export class OverheardVoice {
    private readonly clips = new Map<string, VoiceClip>();
    private hearing: Hearing | null = null;
    private ducked = false;
    /** The voice gave up (a refused or failed clip): the rest of the conversation is read. */
    private given = false;

    constructor(private readonly gates: OverheardVoiceGates) {}

    /** The conversation can be heard: the server voiced it and every line has its clip. */
    static playable(dialogue: ArkDialogue): boolean {
        return arkDialoguePlayable(dialogue);
    }

    /** The words as said (the clip's own words, one space apart), or the line's text where it has no word times. */
    static textOf(line: ArkDialogueLine): string {
        return line.words.length ? line.words.map((one) => one.text).join(" ") : line.text;
    }

    private clip(line: ArkDialogueLine | undefined): VoiceClip | null {
        const url = line?.audioUrl;
        if (!url) return null;
        let clip = this.clips.get(url);
        // (A clip that failed to load is asked for again.)
        if (!clip || clip.error) {
            clip = this.gates.clip(url);
            clip.preload = "auto";
            clip.volume = 1;
            this.clips.set(url, clip);
        }
        return clip;
    }

    /** A line is being heard (or loading) now. */
    get busy(): boolean {
        return this.hearing !== null;
    }

    /**
     * Start `line`'s clip (the next one loads meanwhile). False: it will not be heard (no sound, no clip, or the voice gave up
     * on this conversation): the caller reads it.
     */
    begin(line: ArkDialogueLine, next: ArkDialogueLine | undefined, now: number): boolean {
        this.hearing = null;
        if (this.given || !this.gates.allowed()) return false;
        const clip = this.clip(line);
        if (!clip) return false;
        const hearing: Hearing = {clip, line, since: now, began: false, refused: false, first: true};
        this.hearing = hearing;
        try {
            clip.currentTime = 0;
            void clip.play().then(() => {
                hearing.began = true;
            }, () => {
                // (The browser's autoplay rules, or a clip that cannot play.)
                hearing.refused = true;
            });
        } catch {
            hearing.refused = true;
        }
        this.clip(next);
        return true;
    }

    /** Each frame while a line is being voiced. */
    poll(now: number): OverheardVoiceStep {
        const hearing = this.hearing;
        if (!hearing) return {state: "idle"};
        if (hearing.refused || hearing.clip.error) return this.fail(true);
        if (!this.gates.allowed()) return this.fail(false);
        if (!hearing.began) return now - hearing.since > OVERHEARD_START_WAIT ? this.fail(true) : {state: "loading"};
        if (!this.ducked) {
            this.ducked = true;
            this.gates.under(true);
        }
        if (hearing.clip.ended) {
            this.hearing = null;
            return {state: "ended"};
        }
        const first = hearing.first;
        hearing.first = false;
        return {state: "playing", word: hearing.line.words.length ? callSpokenIndex(hearing.line.words, hearing.clip.currentTime) : null, first};
    }

    private fail(lasting: boolean): OverheardVoiceStep {
        const hearing = this.hearing;
        this.hearing = null;
        if (lasting) this.given = true;
        if (hearing) {
            hearing.clip.pause();
            // (A clip that was refused or failed is built again if it is asked for again.)
            for (const [url, clip] of this.clips) if (clip === hearing.clip) this.clips.delete(url);
        }
        this.release();
        return {state: "silent", lasting};
    }

    private release() {
        if (!this.ducked) return;
        this.ducked = false;
        this.gates.under(false);
    }

    /** The conversation stopped or is over: every clip stops, the scene's sound comes back. */
    stop() {
        this.hearing = null;
        this.clips.forEach((clip) => {
            try {
                clip.pause();
            } catch {
                // Already gone.
            }
        });
        this.clips.clear();
        this.release();
    }
}
