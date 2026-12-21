/**
 * SPEECH-BUBBLES (owner 2026-12-19): who says what in the Ark, and when it shows (`speech-bubbles.ts` draws it).
 *
 * - The chat's animal: only while its chat is out of sight (`chat`: the web's chat hidden, the phone's Ark over the chat,
 *   a call). With the chat on screen its words are there already: no bubbles.
 * - The reader's own message: the same rule.
 * - Conversations between animals: a page's player (a gathering, an overheard conversation played on its card) passes
 *   its lines here; and, on its own, while the viewer follows or looks closely at an animal for a few seconds, the
 *   newest conversation it was in (`/api/ark/dialogues`) is acted over the two speakers' heads when both are drawn near
 *   the camera. Once per conversation a visit. Words as the server gives them, with its names (`arkDialogueNames`: the
 *   OVERHEARD-NAMES rules, no usernames beyond what the reader may already see).
 * - SCENE-VOICE (owner 2026-12-21): a conversation the server has voiced (every line has its clip and word times) is HEARD,
 *   each line's clip played with the bubble following the word being said (`overheard-voice.ts`), the Ark's calls and
 *   ambience lowered under it; only with the page's sound on (its own tap: no sound before it, none when muted), one speaker
 *   at a time (it yields to a page's player, "Hear it", and to the chat), and no voice is ever asked for here. A conversation
 *   without clips, or a browser that refuses one, is read at the readable pace as before.
 * - `enabled` false (the "Speech bubbles" setting): nothing at all.
 */

import {SpeechBubbles, type SpeechAnchor} from "@/ark-scene/speech-bubbles";
import {arkDialogueNames, arkDialogueWords, decodeArkDialogue, decodeArkDialogueList, type ArkDialogue, type ArkDialogueLine} from "@/lib/ark-dialogue";
import {OverheardVoice, type VoiceClip} from "@/lib/ark/overheard-voice";
import {emitOverheardRow} from "@/lib/ark/overheard-log-bus";
import {arkOverheardAffordance, arkOverheardLogWords, arkOverheardRow, type ArkOverheardLogWords} from "@/lib/ark-overheard-log";
import {SPEECH_COLOURS, speechSilentLineSeconds, speechWords} from "@/lib/ark/speech-chunks";

export type SpeechSceneHooks = {
    /** The speaker's head on the view, or null (not drawn, behind the camera, off the view, behind the ground). */
    anchorOf: (id: string) => SpeechAnchor | null;
    /** The animal the viewer follows, steers or has selected close up, if any. */
    focusId: () => string | null;
    /** Drawn now and near enough the camera for its words to be read. */
    near: (id: string) => boolean;
    /** Its talking model's slug (the jaw), or null. */
    slugOf: (id: string) => string | null;
    /** The jaw: this animal talks now (`text` its line), or stops (null). False when the chat's animal holds the jaw. */
    talkAs: (who: {id: string; slug: string; text: string} | null) => boolean;
    /** SCENE-VOICE: the page's sound is on and seen (the viewer's own tap): the only time a conversation is spoken. Absent: never. */
    soundOn?: () => boolean;
    /** SCENE-VOICE: the Ark's calls and ambience sit under a spoken conversation (true) or come back (false). */
    soundUnder?: (under: boolean) => void;
    /** OVERHEARD-LOG: the chip under a silent bubble ("Not voiced · Hear it") goes to that animal, whose card carries the strip. */
    openAnimal?: (id: string) => void;
};

export type SpeechLine = {
    /** Which conversation (its lines share it). */
    key: string;
    speakerId: string;
    text: string;
    /** 0 the first speaker (gold), 1 the second (sky), ... */
    colour: number;
    label?: string | null;
    /** The word being heard (its voice), -1 between words; absent: the words follow the jaw's pace. */
    word?: number;
    /** The line is over. */
    final?: boolean;
};

const CHAT = "chat";
/** How long the viewer looks at one animal before its newest conversation is acted (s). */
const OVERHEARD_AFTER = 4;
/** Between two lines of a conversation (s). */
const OVERHEARD_GAP = 0.7;

/** A voiced line being heard: its bubble's key and what the bubble says (the same words the bubble's voice follows). */
type Hearing = {key: string; speakerId: string; colour: number; label: string | null; text: string; line: ArkDialogueLine};

type Acting = {
    dialogue: ArkDialogue;
    names: Record<string, string>;
    ids: Record<string, string>;
    index: number;
    nextAt: number;
    /** SCENE-VOICE: the conversation's voice (null: it is read, no clips or no sound hook). */
    voice: OverheardVoice | null;
    hearing: Hearing | null;
    /** OVERHEARD-LOG: the words of its row and of the chip under a silent bubble, and whether the server has a voice for it at all. */
    words: ArkOverheardLogWords;
    playable: boolean;
};

/** After a page's player (a gathering, "Hear it") last spoke or was pressed, the ambient conversation waits this long (s). */
const PAGE_SPEAKS_HOLD = 3;
/** After its line is over (s). */
const PAGE_LINE_OVER_HOLD = 1.2;

/** What the scene uses of the bubbles (the tests pass a recorder). */
export type SpeechBubblesLike = Pick<SpeechBubbles, "start" | "has" | "feed" | "setText" | "voice" | "awaitVoice" | "voiceAwaited" | "end" | "dropAll" | "said" | "step" | "setReducedMotion" | "setFoot" | "dispose">;

export type SpeechSceneOptions = {
    dialogues: boolean;
    locale: string;
    /** SCENE-VOICE: a clip for an address (default `new Audio(url)`); the tests pass their own. */
    clip?: (url: string) => VoiceClip;
    /** The tests' own bubbles and clock (seconds). */
    bubbles?: SpeechBubblesLike;
    clock?: () => number;
};

export class SpeechScene {
    private readonly bubbles: SpeechBubblesLike;
    private enabled = true;
    private chatOut = false;
    private chatId: string | null = null;
    private chatActive = false;
    /** VOICE-WAIT: the chat's reply is going to be spoken (its voice is on and a clip is, or is about to be, asked for). */
    private chatVoiced = false;
    private reducedMotion: boolean;
    // The newest conversation of the animal looked at.
    private looking: {id: string; since: number} | null = null;
    private readonly asked = new Set<string>();
    private readonly acted = new Set<string>();
    private acting: Acting | null = null;
    private disposed = false;
    /** SCENE-VOICE: until when (s) a page's own player holds the floor: no ambient conversation, voiced or read, in the meantime. */
    private pageUntil = 0;
    private readonly abort = new AbortController();
    private jawId: string | null = null;

    constructor(host: HTMLElement, reducedMotion: boolean, private readonly hooks: SpeechSceneHooks, private readonly options: SpeechSceneOptions) {
        this.reducedMotion = reducedMotion;
        this.bubbles = options.bubbles ?? new SpeechBubbles(host, reducedMotion);
    }

    private now(): number {
        return this.options.clock ? this.options.clock() : performance.now() / 1000;
    }

    /** The setting, and whether the chat with the talking animal is out of sight. */
    set(state: {enabled?: boolean; chat?: boolean}) {
        if (typeof state.enabled === "boolean") this.enabled = state.enabled;
        if (typeof state.chat === "boolean") this.chatOut = state.chat;
        if (!this.enabled) {
            this.stopActing();
            this.bubbles.dropAll();
        }
        // (The chat back on screen: its words are there, so its line is fed but not shown; hidden again, the piece being
        // said shows at once.)
    }

    state(): {enabled: boolean; chat: boolean} {
        return {enabled: this.enabled, chat: this.chatOut};
    }

    private get chatShown(): boolean {
        return this.enabled && this.chatOut;
    }

    // MARK: The chat's animal

    /** It starts (or stops) answering. A new answer starts a new line. */
    chatTalking(animalId: string | null, active: boolean) {
        const now = this.now();
        if (active && animalId) {
            this.stopActing();
            if (!this.chatActive || animalId !== this.chatId || !this.bubbles.has(CHAT)) {
                this.bubbles.start(CHAT, {id: animalId, colour: SPEECH_COLOURS[0]}, now, {awaitVoice: this.chatVoiced});
            }
            this.chatId = animalId;
            this.chatActive = true;
            return;
        }
        this.chatActive = false;
        this.bubbles.end(CHAT, now);
    }

    /**
     * VOICE-WAIT (owner 2026-12-21: "the dialogue starts straight away before the voice starts, then it resets"): the chat's
     * reply is going to be heard (`on`), or no longer is (its voice failed, the allowance is used up, none will be asked for).
     * A voiced reply's bubble waits ("…") until the voice's first word and follows the voice from word one; only a voice that
     * never starts (a few seconds after the text is complete) lets the line be read on the silent clock, once.
     */
    chatVoiceWait(on: boolean) {
        const now = this.now();
        this.chatVoiced = on;
        if (!this.chatId || !this.bubbles.has(CHAT)) return;
        if (on) this.bubbles.awaitVoice(CHAT, now);
        else this.bubbles.voiceAwaited(CHAT, false, now);
    }

    chatText(chunk: string) {
        if (!this.chatId || !chunk) return;
        if (!this.bubbles.has(CHAT)) this.bubbles.start(CHAT, {id: this.chatId, colour: SPEECH_COLOURS[0]}, this.now(), {awaitVoice: this.chatVoiced});
        this.bubbles.feed(CHAT, chunk, this.now());
    }

    /** The voice reached word `word` of `text` (its spoken words). */
    chatWord(word: number, text: string | null) {
        if (!this.chatId) return;
        if (!this.bubbles.has(CHAT)) this.bubbles.start(CHAT, {id: this.chatId, colour: SPEECH_COLOURS[0]}, this.now());
        this.bubbles.voice(CHAT, word, text, this.now());
    }

    /** The reader's own message. */
    said(text: string) {
        if (!this.chatShown || !text.trim()) return;
        this.bubbles.said(text, this.reducedMotion);
    }

    // MARK: Conversations a page plays

    /** A line of a conversation the page is playing (a gathering, an overheard conversation's player). */
    line(line: SpeechLine) {
        if (!this.enabled) return;
        const key = `line:${line.key}:${line.speakerId}`;
        const now = this.now();
        // (The page's player speaks: the ambient conversation stays out of its way, voiced or read.)
        this.pageUntil = now + (line.final ? PAGE_LINE_OVER_HOLD : PAGE_SPEAKS_HOLD);
        if (!this.bubbles.has(key)) {
            // (One conversation at a time: the ambient one gives way.)
            this.stopActing();
            this.bubbles.start(key, {id: line.speakerId, colour: SPEECH_COLOURS[line.colour % SPEECH_COLOURS.length], label: line.label ?? null}, now);
        }
        this.show(key, line, now);
    }

    /** What a line says now: the word being heard (the voice's path), or all of it to be read; ended when it is `final`. */
    private show(key: string, line: Pick<SpeechLine, "text" | "word" | "final">, now: number) {
        if (typeof line.word === "number") this.bubbles.voice(key, line.word, speechWords(line.text).join(" "), now);
        else this.bubbles.setText(key, line.text, now);
        if (line.final) this.bubbles.end(key, now);
    }

    /**
     * A page's player is about to speak ("Hear it" pressed): the ambient conversation stops at once, its voice with it, and
     * stays out of the way while the player has the floor (one speaker at a time).
     */
    yieldSpeech() {
        this.pageUntil = this.now() + PAGE_SPEAKS_HOLD;
        this.stopActing();
    }

    /** The page's conversation ended or closed. */
    endLines(conversation: string) {
        this.bubbles.dropAll(`line:${conversation}:`);
    }

    // MARK: The animal looked at: its newest conversation, acted

    private stopActing() {
        if (!this.acting) return;
        this.acting.voice?.stop();
        this.acting = null;
        this.bubbles.dropAll("heard:");
        this.jaw(null);
    }

    /** Its last line is over: the bubbles stay up to be read, the voice lets the Ark's sound back. */
    private finishActing() {
        this.acting?.voice?.stop();
        this.acting = null;
        this.jaw(null);
    }

    private jaw(who: {id: string; text: string} | null) {
        if (!who) {
            if (this.jawId) this.hooks.talkAs(null);
            this.jawId = null;
            return;
        }
        const slug = this.hooks.slugOf(who.id);
        if (slug && this.hooks.talkAs({id: who.id, slug, text: who.text})) this.jawId = who.id;
    }

    private async ask(id: string) {
        this.asked.add(id);
        const locale = encodeURIComponent(this.options.locale || "en");
        try {
            const list = await fetch(`/api/ark/dialogues?animal=${encodeURIComponent(id)}&limit=1&locale=${locale}`, {signal: this.abort.signal}).then((response) => (response.ok ? response.json() : null));
            if (!list?.available || this.disposed) return;
            const first = decodeArkDialogueList(list.data)[0];
            if (!first || this.acted.has(first.id)) return;
            const body = await fetch(`/api/ark/dialogues/${encodeURIComponent(first.id)}`, {signal: this.abort.signal}).then((response) => (response.ok ? response.json() : null));
            const dialogue = body?.available ? decodeArkDialogue(body.data) : null;
            if (!dialogue || this.disposed) return;
            const ids: Record<string, string> = {};
            for (const speaker of dialogue.speakers) if (speaker.animalId) ids[speaker.speaker] = speaker.animalId;
            // Both on the Ark and drawn near, the one looked at among them: else nothing is acted.
            const both = ["a", "b"].every((side) => ids[side] && this.hooks.near(ids[side]));
            if (!both || !Object.values(ids).includes(id) || this.looking?.id !== id || !this.enabled || this.chatActive || this.now() < this.pageUntil) return;
            const words = arkDialogueWords(list.words, null);
            const logWords = arkOverheardLogWords(words);
            const names = arkDialogueNames(dialogue.speakers, words, false);
            this.acted.add(dialogue.id);
            this.acting = {
                dialogue,
                names: Object.fromEntries(dialogue.speakers.map((speaker, at) => [speaker.speaker, names[at]])),
                ids,
                index: 0,
                nextAt: this.now(),
                voice: this.voiceOf(dialogue),
                hearing: null,
                words: logWords,
                playable: OverheardVoice.playable(dialogue)
            };
            // OVERHEARD-LOG (owner 2026-12-21): it was playing with nothing to say so: one row in the live log, for everyone shown it.
            const row = arkOverheardRow(dialogue, ids, logWords, Boolean(this.acting.voice));
            if (row) emitOverheardRow(row);
        } catch {
            // Nothing to act.
        }
    }

    /** SCENE-VOICE: the conversation's voice, when the server voiced it (clips for every line) and the page can sound it at all. */
    private voiceOf(dialogue: ArkDialogue): OverheardVoice | null {
        if (!this.hooks.soundOn || !OverheardVoice.playable(dialogue)) return null;
        return new OverheardVoice({
            allowed: () => Boolean(this.hooks.soundOn?.()) && this.enabled && !this.chatActive && this.now() >= this.pageUntil,
            under: (under) => this.hooks.soundUnder?.(under),
            clip: this.options.clip ?? ((url) => new Audio(url))
        });
    }

    private stepActing(now: number) {
        const acting = this.acting;
        if (!acting) return;
        const {dialogue} = acting;
        // The viewer looked away, or the speakers went, or a page's player (or the chat) has the floor: it stops.
        if (!this.enabled || this.chatActive || now < this.pageUntil || Object.values(acting.ids).some((id) => !this.hooks.near(id))) {
            this.stopActing();
            return;
        }
        if (acting.hearing) {
            this.hear(acting, acting.hearing, now);
            return;
        }
        if (now < acting.nextAt) return;
        const line = dialogue.lines[acting.index];
        if (!line) {
            this.finishActing();
            return;
        }
        const speakerId = acting.ids[line.speaker];
        const key = `heard:${dialogue.id}:${line.speaker}`;
        const colour = line.speaker === "a" ? 0 : 1;
        const label = acting.names[line.speaker] ?? null;
        acting.index += 1;
        // Heard: the clip plays and the bubble follows its words (nothing shows until the clip has begun).
        if (acting.voice?.begin(line, dialogue.lines[acting.index], now)) {
            this.bubbles.start(key, {id: speakerId, colour: SPEECH_COLOURS[colour], label}, now);
            acting.hearing = {key, speakerId, colour, label, text: OverheardVoice.textOf(line), line};
            return;
        }
        this.read(acting, {key, speakerId, colour, label, text: line.text}, now);
    }

    /** A line read, not heard (no voice for it): at a reading pace, the whole line held after its last word. */
    private read(acting: Acting, line: {key: string; speakerId: string; colour: number; label: string | null; text: string}, now: number) {
        // OVERHEARD-LOG: read, never heard: say so, and let it be asked for ("Hear it"), so silent bubbles do not look broken.
        const label = arkOverheardAffordance(acting.playable, false, acting.words);
        const open = () => this.hooks.openAnimal?.(line.speakerId);
        this.bubbles.start(line.key, {id: line.speakerId, colour: SPEECH_COLOURS[line.colour], label: line.label}, now, label && this.hooks.openAnimal ? {unvoiced: {label, onTap: open}} : {});
        this.bubbles.setText(line.key, line.text, now);
        this.bubbles.end(line.key, now);
        this.jaw({id: line.speakerId, text: line.text});
        // Silent (a text-only conversation: voices are off; or no clips, or the page's sound is off): read at a reading pace, the whole line held after its last word.
        acting.nextAt = now + speechSilentLineSeconds(line.text) + OVERHEARD_GAP;
    }

    /** A voiced line is on: the bubble follows the word being heard; when the clip ends the next line follows at the server's gap. */
    private hear(acting: Acting, hearing: Hearing, now: number) {
        const heard = acting.voice?.poll(now) ?? {state: "silent" as const, lasting: true};
        const say = {text: hearing.text};
        switch (heard.state) {
            case "loading":
            case "idle":
                return;
            case "playing":
                if (heard.first) this.jaw({id: hearing.speakerId, text: hearing.text});
                // (The words follow the clip; a line with no word times shows whole, once.)
                if (heard.word !== null) this.show(hearing.key, {...say, word: heard.word}, now);
                else if (heard.first) this.show(hearing.key, say, now);
                return;
            case "ended": {
                acting.hearing = null;
                this.jaw(null);
                // (Every word counts as said however the last frame fell; the bubble holds after it, to be read.)
                if (hearing.line.words.length) {
                    this.show(hearing.key, {...say, word: Math.max(speechWords(hearing.text).length - 1, 0)}, now);
                    this.show(hearing.key, {...say, word: -1, final: true}, now);
                } else this.bubbles.end(hearing.key, now);
                acting.nextAt = now + acting.dialogue.gapMs / 1000;
                if (acting.index >= acting.dialogue.lines.length) this.finishActing();
                return;
            }
            case "silent":
                // The sound went off, or the browser refused the clip, or it never began: the line is read instead, from its start.
                acting.hearing = null;
                this.jaw(null);
                if (heard.lasting) {
                    acting.voice?.stop();
                    acting.voice = null;
                }
                this.read(acting, {key: hearing.key, speakerId: hearing.speakerId, colour: hearing.colour, label: hearing.label, text: hearing.line.text}, now);
                return;
        }
    }

    // MARK: Each frame

    step(width: number, height: number, topInset = 0) {
        const now = this.now();
        if (this.enabled && this.options.dialogues) {
            const focus = this.hooks.focusId();
            if (focus !== this.looking?.id) this.looking = focus ? {id: focus, since: now} : null;
            // (Not while a page's own player has the floor: one conversation speaks at a time.)
            if (this.looking && !this.acting && !this.chatActive && now >= this.pageUntil && now - this.looking.since > OVERHEARD_AFTER && !this.asked.has(this.looking.id) && this.hooks.near(this.looking.id)) void this.ask(this.looking.id);
            this.stepActing(now);
        }
        this.bubbles.step(now, this.hooks.anchorOf, width, height, topInset, (key) => key !== CHAT || this.chatShown);
    }

    setReducedMotion(reduced: boolean) {
        this.reducedMotion = reduced;
        this.bubbles.setReducedMotion(reduced);
    }

    setFoot(pixels: number) {
        this.bubbles.setFoot(pixels);
    }

    dispose() {
        this.disposed = true;
        this.abort.abort();
        // (The voice stops with the scene; the mouth is the scene's own to close.)
        this.acting?.voice?.stop();
        this.acting = null;
        this.bubbles.dispose();
    }
}
