/**
 * A voice call with an animal: you talk, it answers out loud, its 3D model's
 * mouth moving with its voice.
 *
 * The web port of the iOS `AnimalVoiceCallController`, rule for rule. Each
 * turn is an ordinary chat turn: what you say lands in the thread and the
 * animal answers through the same route, so it costs a message and a spoken
 * reply. On a call the server answers short, on a fast model, and streams
 * the voice sentence by sentence with the words, so it starts speaking about
 * a second after you stop.
 *
 *   - Silence ends a turn; a pause mid-sentence is thinking, not the end.
 *   - While the animal thinks and talks it listens for their next turn; once
 *     it has heard two words from them (not a noise) the animal stops, that
 *     reply is cancelled (what it said stays in the chat), and listening goes
 *     on as their turn. Talking over it needs echo cancellation on what is
 *     heard: the browser's recognizer where it can be handed the call's
 *     echo-cancelled microphone (newer Chrome); elsewhere, for a signed-in
 *     reader, the server's recognizer on that same microphone, counting only
 *     words that are not the animal's own. Without either, a tap interrupts.
 *   - Without the browser's own recognizer (Firefox), every turn is heard by
 *     the server's (`CallServerListener`), with the same pause rules.
 *   - Carrying on before the animal has said anything was a pause, not the
 *     end: its reply is dropped and the rest joins what was said before.
 *   - A voice that did not stream (none offered, or it failed) is the whole
 *     reply's clip instead, from the chat's own spoken replies, as iOS's
 *     `speakWhole`; today's spoken replies used up ends the voice.
 */

import {CALL_TALKING_OVER_WORDS, callEventFrom, decodePcm16, type CallSpokenWord, type CallVoiceInfo} from "@/lib/ask-animaldex/call-events";
import {CallPrepareRules, humPlays, isHum, nextHumTake, type CallHumTakes, type CallPrepare} from "@/lib/ask-animaldex/call-prepare";
import {CALL_HEARING_BACK_MS, CALL_RECONNECT_WAITS_MS, callRetryPause, isLostHearing} from "@/lib/ask-animaldex/call-retry";
import {askReplyWordsOf} from "@/lib/ask-animaldex/spoken-words";
import {CallMicrophone, CallVoicePlayer} from "@/components/ask-animaldex/voice-call/call-audio";
import {browserRecognizesSpeech, CallListener, CallListenError, type CallHearing} from "@/components/ask-animaldex/voice-call/call-listener";
import {CallServerListener, type CallTranscribe} from "@/components/ask-animaldex/voice-call/call-server-listener";
import type {CallCopy} from "@/lib/ask-animaldex/call-copy";
import {CallTurnFailure, type CallOffer} from "@/lib/ask-animaldex/call-retry";
import {firstSnapSpecInReply} from "@/lib/ark-snap-call";
import {decodeVoiceWarmup, voiceWarmup} from "@/lib/ask-animaldex/voice-warmup";
import type {AskSnapSpec} from "@/lib/ask-animaldex/visuals";
import type {CallClip} from "@/lib/ask-animaldex/call-events";

export type CallPhase = "starting" | "listening" | "thinking" | "speaking" | "voiceUsedUp" | "failed";

/** How long the last turn took: from sending what they said to the animal's first sound, and to the whole answer. */
export type CallTimings = {firstSound: number | null; reply: number};

export type CallState = {
    phase: CallPhase;
    /** Why the call stopped, when it did. */
    failure: string | null;
    /** What goes on from there (Pro, Credits), offered beside the reason. */
    offer: CallOffer | null;
    /** VOICE-CONTROL: why the last turn got no answer (offline, a timeout), while the call listens on; gone with the next turn. */
    notice: string | null;
    /** The connection dropped (the animal's answer, or the recognizer's) and is being brought back; what was said so far stays on screen. */
    reconnecting: boolean;
    /** What they are saying, as it is heard. */
    heard: string;
    /** What the animal said last. */
    said: string;
    /** What the animal is saying, word by word with when each is heard. */
    spokenWords: CallSpokenWord[];
    timings: CallTimings | null;
    startedAt: number;
    /** Not listening until unmuted; the animal can still finish speaking. */
    isMuted: boolean;
    /**
     * SNAP-FIX (2026-12-19): the photo, view or film the animal sent with its last answer, shown over the call until the next one or
     * a tap on its cross (iOS `AnimalVoiceCallController.media`). It is in the chat with the reply too.
     */
    media: AskSnapSpec | null;
    /**
     * VOICE-PARITY: the last finished turn, its words and its `done` frame (a step, a Trial offer, the Ark's cards), for the screen's
     * cards; a new object each turn.
     */
    finished: {reply: string; done: Record<string, unknown> | null} | null;
};

/**
 * Sends what they said as a chat turn; call frames go to `onEvent`; resolves with the answer's text, or null (stopped, nothing to say).
 * VOICE-CONTROL (2026-12-22): a turn that FAILED rejects with a `CallTurnFailure`, so the call says why instead of going back to
 * "Listening" with the reason hidden in the chat behind it.
 */
export type CallAsk = (said: string, onEvent: (frame: Record<string, unknown>) => void, turn: CallAskTurn) => Promise<string | null>;

export type CallAskTurn = {
    /** They went on after a pause: `said` is the whole message, and its first half in the thread goes. */
    wentOn: boolean;
    /** The connection went or came back; `startsOver`: the answer is asked for again from its start. */
    onConnection: (state: {reconnecting: boolean; startsOver: boolean}) => void;
};

/** A turn stopped: the reply `keeps` what it had said, is `taken back` (they went on), or never began (`unanswered`: the question stays, to be asked again). */
export type CallStop = "keeps" | "taken back" | "unanswered";

export {CallTurnFailure};

/** The whole reply's voice as one clip (the chat's spoken reply), for a turn whose voice did not stream. */
export type CallSpeak = (reply: string, signal: AbortSignal) => Promise<CallClip>;

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export class VoiceCallController {
    readonly voice: CallVoicePlayer;
    readonly microphone: CallMicrophone;
    /** The browser's own recognizer, where it has one. */
    private readonly browserHearing: CallListener | null;
    /** The server's, for a signed-in reader: every turn without the browser's, and talking over the animal where the browser's cannot. */
    private readonly serverHearing: CallServerListener | null;
    /** What hears their turns. */
    private readonly hearing: CallHearing | null;
    /** What is listening now (a turn, or the next one while the animal answers). */
    private listening: CallHearing | null = null;
    /** What hears the next turn while the animal answers. */
    private nextHearing: CallHearing | null = null;
    /** The animal's words in this answer, so its own voice is not taken for theirs. */
    private animalWords: string[] = [];
    private state: CallState = {
        phase: "starting",
        failure: null,
        offer: null,
        notice: null,
        reconnecting: false,
        heard: "",
        said: "",
        spokenWords: [],
        timings: null,
        startedAt: Date.now(),
        isMuted: false,
        media: null,
        finished: null
    };
    private readonly subscribers = new Set<() => void>();
    private running = false;
    private cancelled = false;
    /** The next turn, listened for while the animal answers, so they can talk over it and lose none of their words. */
    private nextTurn: Promise<string | null> | null = null;
    /** What they said last turn, and whether they carried on before the animal said anything. */
    private lastUtterance = "";
    private carriesOn = false;
    /** What was heard so far of a turn begun while the animal was answering. */
    private heardEarly = "";
    // This turn so far.
    private turnVoice: CallVoiceInfo | null = null;
    private turnHeard = false;
    /** The connection went while the animal was speaking: its voice was cut off. */
    private cutOff = false;
    /** The call closed: a wait for the connection ends. */
    private closed = new AbortController();
    private turn: CallTimings = {firstSound: null, reply: 0};
    private talkedOver = false;
    /** This turn's reply was taken back when they talked over it (they carried on before it spoke): nothing of it is kept. */
    private carriedOn = false;
    /** VOICE-PARITY: this turn's `done` frame, and a choice tapped on a card, sent as their next turn. */
    private turnDone: Record<string, unknown> | null = null;
    private tapped: string | null = null;
    /** The answer's text is all here (it stands in the thread whatever its voice does). */
    private replyDone = false;
    /** CALL-FAST: once per turn, the server looks things up while they talk. */
    private readonly prepareRules = new CallPrepareRules();
    /** A turn is being answered: its text is still coming. */
    private answering = false;
    /** The animal's "Hmm": the takes, the server's word that it may play, and the one played last. */
    private hum: CallHumTakes | null = null;
    private humOn = false;
    private lastTake = -1;
    /** The whole clip being fetched, when the voice did not stream. */
    private clipRequest: AbortController | null = null;

    constructor(private readonly params: {
        context: AudioContext;
        /** BCP 47, for the recognizer. */
        language: string;
        /** Names it should expect to hear: the animal's. */
        hints: string[];
        copy: CallCopy;
        ask: CallAsk;
        /** Stops the turn in flight; what it said so far stays in the thread. */
        cancelAsk: (stop: CallStop) => void;
        /** The whole reply's clip, when its voice did not stream; without it the answer stands as text. */
        speak?: CallSpeak;
        /** The server's recognizer (a signed-in reader); without it only the browser's own hears. */
        transcribe?: CallTranscribe | null;
        /** `call_prepare`; never waited for, and a failure is silence. */
        prepare?: CallPrepare | null;
        /** Where this animal's "Hmm" is kept in this browser. */
        hum?: {load: () => Promise<CallHumTakes | null>; keep: (hum: CallHumTakes) => Promise<void>} | null;
        /**
         * Development only (iOS `ANIMALDEX_CALL_SCRIPT`): these are "said"
         * instead of listening, as a headless browser cannot speak; then the
         * call waits.
         */
        script?: string[] | null;
    }) {
        this.voice = new CallVoicePlayer(params.context);
        this.microphone = new CallMicrophone(params.context);
        this.browserHearing = browserRecognizesSpeech() ? new CallListener(this.microphone) : null;
        this.serverHearing = params.transcribe ? new CallServerListener(this.microphone, params.transcribe) : null;
        this.hearing = this.browserHearing ?? this.serverHearing;
        for (const hearing of [this.browserHearing, this.serverHearing]) {
            if (hearing) hearing.hints = params.hints;
        }
    }

    /** What can hear them over the animal: only a recognizer on the echo-cancelled microphone. */
    private talkOverHearing(): CallHearing | null {
        if (this.browserHearing?.cancelsEcho) return this.browserHearing;
        if (this.serverOverAnimalFailed) return null;
        return this.serverHearing && this.microphone.cancelsEcho ? this.serverHearing : null;
    }

    /** The server's recognizer, there only for talking over the animal, refused: a tap interrupts from now on. */
    private serverOverAnimalFailed = false;

    subscribe = (listener: () => void) => {
        this.subscribers.add(listener);
        return () => {
            this.subscribers.delete(listener);
        };
    };

    snapshot = () => this.state;

    private set(patch: Partial<CallState>) {
        this.state = {...this.state, ...patch};
        // Someone talking over the animal has to be clearer than its voice's echo.
        if (patch.phase) this.serverHearing?.setAnimalTalking(patch.phase === "speaking");
        this.subscribers.forEach((listener) => listener());
    }

    get phase(): CallPhase {
        return this.state.phase;
    }

    start() {
        if (this.running) return;
        this.running = true;
        this.cancelled = false;
        this.closed = new AbortController();
        void this.params.context.resume().catch(() => undefined);
        this.set({startedAt: Date.now()});
        void this.openPrepare();
        void this.run();
    }

    end() {
        this.cancelled = true;
        this.running = false;
        this.closed.abort();
        this.nextTurn = null;
        // A listen in progress gives up (with nothing), so the loop can see it has ended.
        for (const hearing of [this.browserHearing, this.serverHearing]) {
            hearing?.cancelTurn();
            hearing?.stop();
        }
        this.clipRequest?.abort();
        this.voice.stopHum?.();
        this.voice.stop();
        // Hung up mid-answer: the reply stops (what it said stays in the chat) and so does its voice.
        // (Closed before it began to speak, or while they were going on after a pause: the question stays, with "Try again" in the chat.)
        const waiting = this.state.phase === "thinking" && !this.replyDone && !this.turnHeard;
        if (waiting || this.carriesOn) this.params.cancelAsk("unanswered");
        else if (this.state.phase === "thinking" || this.state.phase === "speaking") this.params.cancelAsk("keeps");
        this.carriesOn = false;
        this.microphone.stop();
        // Nothing plays until the next call wakes it (in its own click).
        void this.params.context.suspend().catch(() => undefined);
    }

    /** The call opens: what is kept of the "Hmm" is read, and asked for when there is none. */
    private async openPrepare() {
        this.hum = await this.params.hum?.load().catch(() => null) ?? null;
        if (!this.cancelled) await this.sendPrepare(!this.hum);
    }

    /** Their words as they are heard: at the first of a turn, the server is told. */
    private prepareTurn(words: string) {
        if (this.cancelled || !this.prepareRules.firstWord({words, muted: this.state.isMuted, answering: this.answering, wentOn: this.carriesOn})) return;
        void this.sendPrepare(false);
    }

    /** Never waited for by a turn, never retried, no error shown; cancelled with the call. */
    private async sendPrepare(wantsHum: boolean) {
        try {
            const answer = await this.params.prepare?.(wantsHum, this.closed.signal);
            if (!answer?.prepared || this.cancelled) return;
            this.humOn = answer.hum_on === true;
            if (!this.humOn) this.voice.stopHum?.();
            if (answer.hum?.takes.length) {
                this.hum = answer.hum;
                await this.params.hum?.keep(answer.hum);
            }
        } catch {
            // Only slower without it.
        }
    }

    /** Heard, and thinking: the animal's soft "Hmm" until its words come. No caption, not in the thread, still "thinking". */
    private playHum(words: string, tapped: boolean) {
        const takes = this.hum?.takes ?? [];
        if (!this.hum || !humPlays({words, tapped, muted: this.state.isMuted, reconnecting: this.state.reconnecting, answerStarted: this.turnHeard, humOn: this.humOn, takes: takes.length})) return;
        this.lastTake = nextHumTake(takes.length, this.lastTake);
        try {
            this.voice.playHum(decodePcm16(takes[this.lastTake]), this.hum.sample_rate);
        } catch {
            // No hum this time.
        }
    }

    /** Nothing listens any more (the call cannot take another turn): a listen in progress gives up with nothing. */
    private stopHearing() {
        this.nextTurn = null;
        this.nextHearing = null;
        for (const hearing of [this.browserHearing, this.serverHearing]) {
            hearing?.cancelTurn();
            hearing?.stop();
        }
        this.microphone.stop();
    }

    /** The cross on the picture over the call. */
    dismissMedia() {
        if (this.state.media) this.set({media: null});
    }

    /**
     * VOICE-PARITY: words tapped on a card (a Warmup choice, "Make this my Trial") go as their turn: what is being heard is dropped and
     * the animal stops if it is talking. Not while it is thinking.
     */
    sendTapped(words: string) {
        const text = words.trim();
        if (!text || (this.state.phase !== "listening" && this.state.phase !== "speaking")) return;
        this.tapped = text;
        this.interrupt();
        this.listening?.cancelTurn();
        this.nextHearing?.cancelTurn();
    }

    /** Tapping the animal while it talks: it stops, and it listens. */
    interrupt() {
        if (this.state.phase !== "speaking") return;
        this.letGo();
        this.voice.stop();
    }

    /** The microphone button: while they talk it sends what was said now; while the animal talks it interrupts. */
    tapMicrophone() {
        if (this.state.phase === "listening") this.listening?.finishNow();
        else this.interrupt();
    }

    toggleMute() {
        const isMuted = !this.state.isMuted;
        this.set({isMuted});
        // What was half said is dropped, not sent.
        if (isMuted && this.state.phase === "listening") this.listening?.cancelTurn();
    }

    /** How loud whoever is talking is now (dBFS), for the waves. */
    level(): number {
        if (this.state.phase === "speaking") return this.voice.decibels();
        if (this.state.phase === "listening" && !this.state.isMuted) {
            if (this.fakingSpeech) {
                const time = performance.now() / 1000;
                return -24 + 9 * Math.sin(time * 11) * Math.sin(time * 3.1);
            }
            return this.microphone.decibels();
        }
        return -120;
    }

    /** The call cannot go on: why, and the microphone is let go of at once (not only when the screen closes). */
    private fail(message: string) {
        this.stopHearing();
        this.set({phase: "failed", failure: message});
    }

    /** Today's spoken replies are used up: the call takes no more turns, so nothing listens. */
    private useUpVoice() {
        this.stopHearing();
        this.set({phase: "voiceUsedUp"});
    }

    private async run() {
        const {copy} = this.params;
        if (this.params.script?.length && process.env.NODE_ENV !== "production") return this.runScripted(this.params.script);
        try {
            await this.microphone.start();
        } catch (error) {
            const name = error instanceof DOMException ? error.name : "";
            this.fail(name === "NotAllowedError" || name === "SecurityError" ? copy.allowMicrophone : copy.microphoneUnavailable);
            return;
        }
        if (this.cancelled) {
            this.microphone.stop();
            return;
        }
        const hearing = this.hearing;
        if (!hearing) {
            this.fail(copy.recognitionStopped);
            return;
        }
        // The recognizer's connection: how often it was lost in this turn, and what had been heard by then.
        let lost = 0;
        let before = "";
        while (!this.cancelled) {
            this.set({phase: "listening"});
            // A turn they began over the animal keeps what was heard so far.
            if (!this.nextTurn && !before) this.set({heard: ""});
            while (this.state.isMuted && !this.cancelled) await sleep(150);
            if (this.cancelled) return;
            let utterance: string | null;
            let wentOn = false;
            // Which words are this turn's, should the recognizer be lost (the screen may still show the last turn's).
            let early: Promise<string | null> | null = null;
            let back: ReturnType<typeof setTimeout> | undefined;
            try {
                // Already listening since the animal began (they may have talked over it): that turn goes on.
                early = this.nextTurn;
                if (early) {
                    this.nextTurn = null;
                    this.nextHearing = null;
                    utterance = await early;
                } else {
                    this.listening = hearing;
                    if (this.state.reconnecting) back = setTimeout(() => this.set({reconnecting: false}), CALL_HEARING_BACK_MS);
                    const start = before;
                    utterance = await hearing.listen(this.params.language, (partial) => {
                        this.set({heard: start ? `${start} ${partial}` : partial, reconnecting: false});
                        this.prepareTurn(partial);
                    });
                }
                if (before) utterance = utterance ? `${before} ${utterance}` : before;
                before = "";
                lost = 0;
                if (this.cancelled) return;
                // Carried on before the animal spoke: one message, whole. (Nothing more came after all: what they had said is asked.)
                wentOn = this.carriesOn;
                if (wentOn) utterance = utterance ? `${this.lastUtterance} ${utterance}` : this.lastUtterance;
                this.carriesOn = false;
            } catch (error) {
                if (this.cancelled) return;
                // The connection: it is brought back, and what was heard so far stays theirs.
                if (error instanceof CallListenError && isLostHearing(error.message) && lost < CALL_RECONNECT_WAITS_MS.length) {
                    before = early ? this.heardEarly.trim() : this.state.heard.trim();
                    clearTimeout(back);
                    this.set({reconnecting: true});
                    await callRetryPause(CALL_RECONNECT_WAITS_MS[lost], this.closed.signal);
                    lost += 1;
                    continue;
                }
                if (error instanceof CallListenError) console.warn("[voice-call] hearing stopped:", error.message);
                this.set({reconnecting: false});
                this.fail(copy.recognitionStopped);
                return;
            } finally {
                clearTimeout(back);
            }
            if (this.cancelled) return;
            this.set({reconnecting: false});
            // VOICE-PARITY: a choice tapped on a card is this turn.
            const turnWords = this.tapped ?? utterance;
            const tapped = this.tapped !== null;
            this.tapped = null;
            if (!turnWords || turnWords.length < 2) continue;
            this.lastUtterance = turnWords;
            await this.answer(turnWords, wentOn, tapped);
            if (this.state.phase === "voiceUsedUp" || this.state.phase === "failed") return;
        }
    }

    /** While a scripted line is being "said", the waves move as if it were. */
    private fakingSpeech = false;

    private async runScripted(lines: string[]) {
        for (const line of lines) {
            if (this.cancelled) return;
            this.set({phase: "listening", heard: ""});
            this.fakingSpeech = true;
            for (let count = 1; count <= line.length && !this.cancelled; count += 3) {
                this.set({heard: line.slice(0, count)});
                await sleep(90);
            }
            this.set({heard: line});
            this.fakingSpeech = false;
            await sleep(700);
            if (this.cancelled) return;
            this.lastUtterance = line;
            await this.answer(line);
            if (this.state.phase === "voiceUsedUp" || this.state.phase === "failed") return;
        }
        if (!this.cancelled) this.set({phase: "listening", heard: ""});
    }

    /** Sends what they said and speaks the animal's answer as it streams in, until it ends, is interrupted, or they talk over it. */
    private async answer(utterance: string, wentOn = false, tapped = false) {
        await this.speakAnswer(utterance, wentOn, tapped);
        // Answered without being talked over: where the server only heard them
        // over the animal, the browser's own recognizer takes their turn again,
        // unless they have already begun it.
        const next = this.nextHearing;
        if (this.nextTurn && next && next !== this.hearing && !this.talkedOver && !next.hearsSomeone && !this.cancelled) {
            this.nextTurn = null;
            this.nextHearing = null;
            next.cancelTurn();
        }
    }

    private async speakAnswer(utterance: string, wentOn: boolean, tapped: boolean) {
        this.animalWords = [];
        this.set({phase: "thinking", spokenWords: [], notice: null});
        this.turn = {firstSound: null, reply: 0};
        this.turnVoice = null;
        this.turnHeard = false;
        this.talkedOver = false;
        this.carriedOn = false;
        this.replyDone = false;
        this.cutOff = false;
        this.turnDone = null;
        this.prepareRules.turnSent();
        this.answering = true;
        this.playHum(utterance, tapped);
        const sent = performance.now();
        const asking = this.params.ask(utterance, (frame) => {
            if (this.cancelled) return;
            // VOICE-PARITY: the turn's last frame: the Warmup by voice moves on; the cards come with the reply.
            // (VOICE-CONTROL: also when they talked over the animal once it was speaking: the reply stands, so its order card, its step
            // and the Warmup's next question must not be lost with its voice.)
            if (frame.done === true) {
                this.turnDone = frame;
                voiceWarmup.apply(decodeVoiceWarmup(frame.warmup_voice));
                return;
            }
            if (this.talkedOver) return;
            const event = callEventFrom(frame);
            if (!event) return;
            switch (event.kind) {
                case "voice":
                    this.turnVoice = event.info;
                    if (event.info.available) this.voice.beginStream(event.info.sampleRate ?? 24_000, event.info.rate ?? 1);
                    break;
                case "words":
                    this.animalWords.push(...event.words.map((word) => word.text));
                    this.set({spokenWords: [...this.state.spokenWords, ...event.words]});
                    break;
                case "audio":
                    if (this.turnVoice?.available !== true) return;
                    if (!this.turnHeard) {
                        this.turnHeard = true;
                        this.voice.stopHum?.();
                        this.turn = {...this.turn, firstSound: (performance.now() - sent) / 1000};
                        this.set({timings: this.turn, phase: "speaking"});
                    }
                    this.voice.enqueue(event.pcm);
                    break;
            }
        }, {
            wentOn,
            onConnection: ({reconnecting, startsOver}) => {
                if (this.cancelled || this.talkedOver) return;
                if (reconnecting || startsOver) this.voice.stopHum?.();
                if (startsOver) {
                    this.voice.stop();
                    this.turnVoice = null;
                    this.animalWords = [];
                    this.set({spokenWords: []});
                } else if (reconnecting || this.turnHeard) {
                    this.cutOff = true;
                }
                this.set({reconnecting});
            }
        });
        this.listenWhileAnswering();
        let failure: CallTurnFailure | null = null;
        const reply = await asking.catch((error) => {
            if (error instanceof CallTurnFailure) failure = error;
            return null;
        });
        this.replyDone = true;
        this.answering = false;
        if (this.cancelled) return;
        this.set({reconnecting: false});
        // They talked over it: its voice has stopped, and the next listen catches up. A reply that had begun to be heard stands in the
        // chat, so what it brought (the order's card, a step, a picture) still goes to the strip.
        if (this.talkedOver) {
            if (reply && !this.carriedOn) this.set({finished: {reply, done: this.turnDone}});
            return;
        }
        this.turn = {...this.turn, reply: (performance.now() - sent) / 1000};
        this.set({timings: this.turn});
        if (!reply) {
            this.voice.stopHum?.();
            this.voice.stop();
            const failed = failure as CallTurnFailure | null;
            // VOICE-CONTROL: said on the call, in the chat's own words; the day's limit ends the listening (the loop sees "failed").
            if (failed?.ends) {
                this.stopHearing();
                this.set({phase: "failed", failure: failed.message, offer: failed.offer, ...this.saidSoFar("")});
            } else {
                this.set({...this.saidSoFar(this.params.copy.ellipsis), notice: failed?.message ?? null});
            }
            return;
        }
        this.set({said: askReplyWordsOf(reply).join(" ")});
        // A picture with the answer: over the call as it arrives (it is in the chat with the reply too).
        const media = firstSnapSpecInReply(reply);
        if (media) this.set({media});
        // VOICE-PARITY: every card the turn brought (its step, a Trials offer, the Ark's cards, every picture) goes into the screen's strip.
        this.set({finished: {reply, done: this.turnDone}});
        if (this.turnHeard) {
            // The rest of the voice is queued; it plays out unless interrupted.
            await this.voice.finishStream();
            if (!this.cutOff || this.cancelled || this.talkedOver) return;
            // Cut off by the connection: the answer that came afterwards is said whole.
            this.set({phase: "thinking", spokenWords: []});
            await this.speakWhole(reply, sent);
            return;
        }
        this.voice.stop();
        // Set by the stream's frames, after the checks above narrowed it.
        const voice = this.turnVoice as CallVoiceInfo | null;
        if (voice?.reason === "speech_limit_reached") {
            this.useUpVoice();
            return;
        }
        // The voice did not stream (none offered, or it failed): the whole reply's clip, as iOS does.
        await this.speakWhole(reply, sent);
    }

    /** No whole answer came: what was heard of it stays on the screen, else `none`. Nothing of it is said again. */
    private saidSoFar(none: string): Pick<CallState, "said" | "spokenWords"> {
        return {said: (this.turnHeard && this.animalWords.join(" ")) || none, spokenWords: []};
    }

    /** Its voice broke off and the answer is being asked for again: no more of that, what was said stays and they are heard. */
    private letGo() {
        if (this.cutOff && !this.replyDone) this.params.cancelAsk("keeps");
    }

    /**
     * The whole reply in the animal's voice, as one clip (iOS `speakWhole`),
     * its mouth following it. Still "thinking" while it is fetched; talking
     * over it or hanging up drops it. Today's spoken replies used up ends the
     * voice; any other failure leaves the answer as text and the call listens on.
     */
    private async speakWhole(reply: string, sent: number) {
        const speak = this.params.speak;
        if (!speak) return;
        const request = new AbortController();
        this.clipRequest = request;
        let clip: CallClip;
        try {
            clip = await speak(reply, request.signal);
        } catch {
            clip = {kind: "none"};
        } finally {
            if (this.clipRequest === request) this.clipRequest = null;
        }
        if (this.cancelled || this.talkedOver || request.signal.aborted) return;
        if (clip.kind === "limit") {
            this.useUpVoice();
            return;
        }
        if (clip.kind !== "audio") return;
        this.voice.stopHum?.();
        this.animalWords = askReplyWordsOf(reply);
        this.turn = {...this.turn, firstSound: (performance.now() - sent) / 1000};
        this.set({timings: this.turn, phase: "speaking"});
        await this.voice.playClip(clip.audio);
    }

    /**
     * Listens for their next turn while the animal thinks and talks. Once the
     * recognizer has their words (a few of them, not a noise), the animal
     * stops, that reply is cancelled and this goes on as their turn. Only
     * with echo cancellation on what the recognizer hears, or it would hear
     * the animal itself.
     */
    private listenWhileAnswering() {
        if (this.state.isMuted || this.nextTurn) return;
        const hearing = this.talkOverHearing();
        if (!hearing) return;
        this.listening = hearing;
        this.nextHearing = hearing;
        this.heardEarly = "";
        const turn = hearing.listen(this.params.language, (partial) => {
            const phase = this.state.phase;
            // The animal's own "Hmm" coming back, which some languages write as a word: nobody is going on.
            if (phase !== "listening" && this.voice.hummedLately && isHum(partial)) return;
            // Heard again after the answer: the next turn's first word.
            if (phase === "listening") this.prepareTurn(partial);
            // They went on talking: the "Hmm" stops at once.
            else if (this.voice.isHumming && hearing.wordsOverAnimal(partial, this.animalWords) > 0) this.voice.stopHum?.();
            const answering = !this.talkedOver && (phase === "thinking" || phase === "speaking");
            const theirs = hearing.wordsOverAnimal(partial, this.animalWords);
            // Heard over the animal and maybe its own voice: neither shown nor stopping it.
            if (answering && hearing.mayHearTheAnimal && theirs < CALL_TALKING_OVER_WORDS) return;
            this.heardEarly = partial;
            this.set({heard: partial});
            if (!answering || theirs < CALL_TALKING_OVER_WORDS) return;
            // Before the animal said anything, and while its answer was still coming: a pause, not the end.
            // (An answer already whole stands in the thread, spoken or not.)
            this.carriesOn = phase === "thinking" && !this.turnHeard && !this.replyDone;
            this.carriedOn = this.carriesOn;
            this.talkedOver = true;
            this.clipRequest?.abort();
            this.voice.stop();
            // VOICE-CONTROL: only a reply that is taken back (they carried on before it spoke) is cancelled. Once it was speaking the
            // reply stands, so its stream is left to finish: cancelling it lost the turn's last frame (the order's card, the step it
            // set, the Warmup's next question), and the server never wrote what the reply had set.
            // (Broken off by the connection: the repeats end, their new words go at once.)
            if (this.carriesOn) this.params.cancelAsk("taken back");
            else this.letGo();
            this.set({phase: "listening", reconnecting: false});
        });
        if (hearing === this.hearing) {
            this.nextTurn = turn;
            // A recognizer that fails here fails the next listen too; it is reported there.
            turn.catch(() => undefined);
            return;
        }
        // Only here for talking over the animal: if it fails, the browser's own
        // recognizer still hears their turns, and a tap interrupts.
        this.nextTurn = turn.catch(() => {
            this.serverOverAnimalFailed = true;
            return null;
        });
    }
}
