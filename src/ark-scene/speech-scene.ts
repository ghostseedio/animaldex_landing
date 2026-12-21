/**
 * SPEECH-BUBBLES (owner 2026-12-19): who says what in the Ark, and when it shows (`speech-bubbles.ts` draws it).
 *
 * - The chat's animal: only while its chat is out of sight (`chat`: the web's chat hidden, the phone's Ark over the chat,
 *   a call). With the chat on screen its words are there already: no bubbles.
 * - The reader's own message: the same rule.
 * - Conversations between animals: a page's player (a gathering, an overheard conversation played on its card) passes
 *   its lines here; and, on its own, while the viewer follows or looks closely at an animal for a few seconds, the
 *   newest conversation it was in (`/api/ark/dialogues`, text only, never a paid voice) is acted over the two speakers'
 *   heads when both are drawn near the camera. Once per conversation a visit. Words as the server gives them, with its
 *   names (`arkDialogueNames`: the OVERHEARD-NAMES rules, no usernames beyond what the reader may already see).
 * - `enabled` false (the "Speech bubbles" setting): nothing at all.
 */

import {SpeechBubbles, type SpeechAnchor} from "@/ark-scene/speech-bubbles";
import {arkDialogueNames, arkDialogueWords, decodeArkDialogue, decodeArkDialogueList, type ArkDialogue} from "@/lib/ark-dialogue";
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

type Acting = {dialogue: ArkDialogue; names: Record<string, string>; ids: Record<string, string>; index: number; nextAt: number};

export class SpeechScene {
    private readonly bubbles: SpeechBubbles;
    private enabled = true;
    private chatOut = false;
    private chatId: string | null = null;
    private chatActive = false;
    private reducedMotion: boolean;
    // The newest conversation of the animal looked at.
    private looking: {id: string; since: number} | null = null;
    private readonly asked = new Set<string>();
    private readonly acted = new Set<string>();
    private acting: Acting | null = null;
    private disposed = false;
    private readonly abort = new AbortController();
    private jawId: string | null = null;

    constructor(host: HTMLElement, reducedMotion: boolean, private readonly hooks: SpeechSceneHooks, private readonly options: {dialogues: boolean; locale: string}) {
        this.reducedMotion = reducedMotion;
        this.bubbles = new SpeechBubbles(host, reducedMotion);
    }

    private now(): number {
        return performance.now() / 1000;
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
                this.bubbles.start(CHAT, {id: animalId, colour: SPEECH_COLOURS[0]}, now);
            }
            this.chatId = animalId;
            this.chatActive = true;
            return;
        }
        this.chatActive = false;
        this.bubbles.end(CHAT, now);
    }

    chatText(chunk: string) {
        if (!this.chatId || !chunk) return;
        if (!this.bubbles.has(CHAT)) this.bubbles.start(CHAT, {id: this.chatId, colour: SPEECH_COLOURS[0]}, this.now());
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
        if (!this.bubbles.has(key)) {
            // (One conversation at a time: the ambient one gives way.)
            this.stopActing();
            this.bubbles.start(key, {id: line.speakerId, colour: SPEECH_COLOURS[line.colour % SPEECH_COLOURS.length], label: line.label ?? null}, now);
        }
        if (typeof line.word === "number") this.bubbles.voice(key, line.word, speechWords(line.text).join(" "), now);
        else this.bubbles.setText(key, line.text, now);
        if (line.final) this.bubbles.end(key, now);
    }

    /** The page's conversation ended or closed. */
    endLines(conversation: string) {
        this.bubbles.dropAll(`line:${conversation}:`);
    }

    // MARK: The animal looked at: its newest conversation, acted

    private stopActing() {
        if (!this.acting) return;
        this.acting = null;
        this.bubbles.dropAll("heard:");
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
            if (!both || !Object.values(ids).includes(id) || this.looking?.id !== id || !this.enabled || this.chatActive) return;
            const words = arkDialogueWords(list.words, null);
            const names = arkDialogueNames(dialogue.speakers, words, false);
            this.acted.add(dialogue.id);
            this.acting = {
                dialogue,
                names: Object.fromEntries(dialogue.speakers.map((speaker, at) => [speaker.speaker, names[at]])),
                ids,
                index: 0,
                nextAt: this.now()
            };
        } catch {
            // Nothing to act.
        }
    }

    private stepActing(now: number) {
        const acting = this.acting;
        if (!acting) return;
        const {dialogue} = acting;
        // The viewer looked away, or the speakers went: it stops.
        if (!this.enabled || this.chatActive || Object.values(acting.ids).some((id) => !this.hooks.near(id))) {
            this.stopActing();
            return;
        }
        if (now < acting.nextAt) return;
        const line = dialogue.lines[acting.index];
        if (!line) {
            this.acting = null;
            this.jaw(null);
            return;
        }
        const speakerId = acting.ids[line.speaker];
        const key = `heard:${dialogue.id}:${line.speaker}`;
        this.bubbles.start(key, {id: speakerId, colour: SPEECH_COLOURS[line.speaker === "a" ? 0 : 1], label: acting.names[line.speaker] ?? null}, now);
        this.bubbles.setText(key, line.text, now);
        this.bubbles.end(key, now);
        this.jaw({id: speakerId, text: line.text});
        // Silent (a text-only conversation: voices are off): read at a reading pace, the whole line held after its last word.
        acting.index += 1;
        acting.nextAt = now + speechSilentLineSeconds(line.text) + OVERHEARD_GAP;
    }

    // MARK: Each frame

    step(width: number, height: number, topInset = 0) {
        const now = this.now();
        if (this.enabled && this.options.dialogues) {
            const focus = this.hooks.focusId();
            if (focus !== this.looking?.id) this.looking = focus ? {id: focus, since: now} : null;
            if (this.looking && !this.acting && !this.chatActive && now - this.looking.since > OVERHEARD_AFTER && !this.asked.has(this.looking.id) && this.hooks.near(this.looking.id)) void this.ask(this.looking.id);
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
        this.bubbles.dispose();
    }
}
