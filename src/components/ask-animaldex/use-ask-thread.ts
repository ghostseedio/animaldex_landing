"use client";

/**
 * One turn of the conversation, end to end.
 *
 * The web port of `AnimalPowerAskChatView.sendMessage`: append the question, put
 * a placeholder under it, stream the answer into that placeholder, then replace
 * it with the finished answer and the model's follow-up offers. Stop, retry and
 * regenerate behave as they do in the app, including what each one leaves behind
 * in the thread.
 */

import {arkGuidedWire} from "@/lib/ark-guide";
import {mentionOutbox, mentionWire, type ArkMention} from "@/lib/ark-mention";
import {isAnimalGoneResponse} from "@/lib/ark-capture-lives";
import {zooWaitOfRefusal, type ZooWait} from "@/lib/zoo-wait";
import {decodeDebateRequest, type DebateRequest} from "@/lib/debates";
import {useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore} from "react";
import {askSessionStore} from "@/components/ask-animaldex/ask-session-store";
import {askConversationHistory} from "@/lib/ask-animaldex/grounding";
import {askCreditOverflow, type AskCreditOverflow} from "@/lib/ask-animaldex/overflow";
import {arkAsleepHours, arkTalkReason, type ArkTalkReason} from "@/lib/ark-talk";
import {splitAiLine} from "@/lib/ask-animaldex/ai-line";
import {splitStreamedReply, visibleAnswerSoFar} from "@/lib/ask-animaldex/prompt";
import {askStoppedReplyText} from "@/lib/ask-animaldex/stopped-reply";
import {
    createAskMessage,
    newAskMessageId,
    type AskFailureKind,
    type AskLimitNotice,
    type AskMessage
} from "@/lib/ask-animaldex/thread";
import type {AskSubject} from "@/lib/ask-animaldex/subject";
import {decorateFollowUps} from "@/lib/ask-animaldex/wild-profile";
import {takeShowMarker} from "@/lib/ask-animaldex/cards";
import {parseAskPersonaFrame, type AskPersonaFrame} from "@/lib/ask-animaldex/persona";
import {isCallFrame} from "@/lib/ask-animaldex/call-events";
import type {CallPrepare, CallPrepareReply} from "@/lib/ask-animaldex/call-prepare";
import {CALL_STALL_MS, CALL_STALL_WHOLE_MS, callRetryPause, callRetryWait, type CallTrouble} from "@/lib/ask-animaldex/call-retry";
import {askTurnVisuals} from "@/lib/ask-animaldex/rich";
import {decodeAskNext, type AskNext} from "@/lib/ask-animaldex/next-chip";
import {decodeMentionChoices, type MentionChoices} from "@/lib/ark-mention-choices";
// ARK-AWARE (the apps' lane ARK-AWARE): what the Ark scene shows (`visible_animals`, a tap's `tapped_animal_id`) goes with each own-card message;
// `done.aware` (which animal on screen, "lead me closer", a counter-offer) comes back as chips under the reply.
import {decodeAwareDone, type AwareDone} from "@/lib/ark-aware";
import {awareRequestFields} from "@/components/ark/ark-aware-fields";
import {decodeAskIntentChip, type AskIntentChip} from "@/lib/ask-animaldex/intent-chip";
import {storedArkCards} from "@/lib/ark-cards/decode";
import {voiceWarmup} from "@/lib/ask-animaldex/voice-warmup";
import {TRIAL_ASK_FALLBACK_FOLLOW_UPS} from "@/lib/animal-trial-ask";
import {
    isEmptyCompanionEvent,
    parseCompanionUpdate,
    type AskCompanionEvent,
    type AskCompanionUpdate
} from "@/lib/ask-animaldex/companion-loop";
import {decodeAdviceDone, type AdviceDone} from "@/lib/ask-animaldex/advice-done";

/**
 * The animal's pace and tagline per thread, for the life of the tab: the
 * drawer unmounts when it closes, and a reopened thread should still know who
 * it is talking to before the next reply's frame arrives.
 */
const personaByThread = new Map<string, AskPersonaFrame>();

/** Threads the animal has already tried to open this page view, so a failed greeting is not retried in a loop. */
const greetedThreads = new Set<string>();

/** Referrals already opened on this page view: the animal speaks first about one only once. */
const greetedReferrals = new Set<string>();

/** Offered when the model returns none, so the thread never dead-ends. */
export function fallbackFollowUps(principleName: string | null, aboutTrial = false): string[] {
    if (aboutTrial) return [...TRIAL_ASK_FALLBACK_FOLLOW_UPS];
    return principleName
        ? [
            "How do I practise this?",
            "What's the opposite pattern?",
            "What should I watch out for?"
        ]
        : [
            "Go deeper on the biology",
            "What's the opposite pattern?",
            "What should I watch out for?"
        ];
}

/**
 * Distinguishes the failures a reader can act on from the ones they cannot.
 *
 * Every error used to collapse into one sentence on iOS, so being offline, being
 * rate limited and hitting a gate were indistinguishable — and the two of those
 * a reader *can* fix looked like a broken feature.
 */
export function askErrorMessage(error: unknown): string {
    if (error instanceof AskLimitError) {
        // The drawer shows the same in the reader's language, with the next
        // step as a link (`limitNotice`); this English is the stored text.
        switch (askLimitNotice(error)) {
            case "credits":
                return "You don't have enough credits for another message. Your free messages come back tomorrow.";
            case "pro":
                return "You've used today's messages. They come back tomorrow.";
            case "free":
                return "You've used today's messages. They come back tomorrow, or go Pro for more.";
            default:
                return "You've used today's questions. Sign in for more, or come back tomorrow.";
        }
    }
    if (error instanceof AskUnavailableError) {
        return "Ask AnimalDex is unavailable right now. Try again in a moment.";
    }
    if (error instanceof AskEmptyError) {
        return "AnimalDex didn't send anything back. Try asking again.";
    }
    if (typeof navigator !== "undefined" && navigator.onLine === false) {
        return "You're offline. Reconnect and ask again.";
    }
    if (error instanceof DOMException && error.name === "TimeoutError") {
        return "That took too long to come back. Try asking again.";
    }
    if (error instanceof TypeError) {
        // `fetch` rejects with a TypeError for a dropped connection or a blocked
        // request — the reader's own network, not our failure.
        return "Couldn't reach AnimalDex. Check your connection and try again.";
    }
    return "AnimalDex couldn't answer that just now. Try asking again.";
}

/** Which of `askErrorMessage`'s reasons it was, so the drawer can say it in the reader's language. */
export function askFailureKind(error: unknown): AskFailureKind {
    if (error instanceof AskAsleepError) return "asleep";
    if (error instanceof AskUnavailableError) return "unavailable";
    if (error instanceof AskEmptyError) return "empty";
    if (typeof navigator !== "undefined" && navigator.onLine === false) return "offline";
    if (error instanceof DOMException && error.name === "TimeoutError") return "timeout";
    if (error instanceof TypeError || error instanceof AskDroppedError) return "network";
    return "generic";
}

/** Whether a call asks again by itself after this (`call-retry.ts`). */
function callTrouble(error: unknown): CallTrouble {
    if (error instanceof AskLimitError || error instanceof AskAnimalGoneError || error instanceof AskArkUnavailableError || error instanceof AskAsleepError || error instanceof AskAnimalWaitingError) return "final";
    if (error instanceof TypeError || error instanceof AskDroppedError || (typeof navigator !== "undefined" && navigator.onLine === false)) return "dropped";
    return "failed";
}

/** What a call hears about its turn's connection: away or back, and whether the answer starts over (nothing of it was heard yet). */
export type CallConnection = {reconnecting: boolean; startsOver: boolean};

export class AskLimitError extends Error {
    constructor(
        readonly retryAfterSeconds: number,
        readonly limit: number,
        readonly reason: string = "daily_limit_reached",
        /** Whose allowance it was, from the server's 429. `canBuy` false: nothing is offered to buy in this person's chats. */
        readonly viewer: {signedIn: boolean; isPro: boolean; canBuy?: boolean} = {signedIn: false, isPro: false}
    ) {
        super("limit_reached");
    }
}

/** Which limit a refused message ran into, and so which next step to offer. */
export function askLimitNotice(error: AskLimitError): AskLimitNotice {
    // (Pro's words are the ones without an offer: the messages come back tomorrow.)
    if (error.viewer.canBuy === false) return "pro";
    if (error.reason === "insufficient_credits") return "credits";
    if (error.viewer.isPro) return "pro";
    return error.viewer.signedIn ? "free" : "anon";
}

export type {AskCreditOverflow} from "@/lib/ask-animaldex/overflow";

/**
 * "Continue with credits" lasts until the day's allowance resets (the
 * server's `resets_at`, the next UTC midnight). Kept per browser, so a
 * reload the same day does not ask again; storage that throws only means the
 * reader is asked again.
 */
const PAY_WITH_CREDITS_KEY = "animaldex:ask:pay-with-credits-until";

function nextUtcMidnight(now = Date.now()): number {
    const date = new Date(now);
    return Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate() + 1);
}

function readPayingUntil(): number | null {
    try {
        const raw = window.localStorage.getItem(PAY_WITH_CREDITS_KEY);
        const until = raw ? Number(raw) : Number.NaN;
        return Number.isFinite(until) && until > Date.now() ? until : null;
    } catch {
        return null;
    }
}

function writePayingUntil(until: number | null) {
    try {
        if (until) window.localStorage.setItem(PAY_WITH_CREDITS_KEY, String(until));
        else window.localStorage.removeItem(PAY_WITH_CREDITS_KEY);
    } catch {
        // Session-only, then.
    }
}
/**
 * What the owner's chat draws, as the 3.2 apps say it (docs/your-step/SERVER.md,
 * docs/debates/SERVER.md): the step card (`step`, so the check-in waits for
 * "I'll do it"), the Warmup and Trials cards (`card`), and the debate card
 * (`debate`, with `card`: the animal offers a debate only to a build that
 * draws it).
 */
const OWNER_CHAT_VISUALS = ["step", "card", "debate"] as const;

/** Asked again, a message is what it was: a report with its step and the thumbnail its bubble shows, or words that came from a tap. */
function reportOptions(asked: AskMessage) {
    return {tapped: asked.tapped, joins: asked.joins, stepReportId: asked.stepReportId, stepReportThumb: asked.stepReportThumb, stepReportKind: asked.stepReportKind};
}

/** Minutes ahead of UTC where the reader is (the apps send the same). */
function readerUtcOffset(): number {
    return -new Date().getTimezoneOffset();
}

export class AskUnavailableError extends Error {}
/** 3.4 Companions S4: the chat server refused a turn to an animal that has died in the Ark (HTTP 409 `animal_gone`). */
export class AskAnimalGoneError extends Error {
    constructor() {
        super("animal_gone");
    }
}

/** An Ark animal that is not talking to this visitor, and why (`lib/ark-talk.ts`). */
export class AskArkUnavailableError extends Error {
    constructor(readonly reason: ArkTalkReason, /** A sleeper: in about this many hours it wakes (the chat function's `wakes_in_minutes`). */ readonly backInHours: number | null = null) {
        super("ark_talk_unavailable");
    }
}
/** The reader's own zoo animal cannot be talked to before its release (409 `animal_waiting`): no turn was taken. */
export class AskAnimalWaitingError extends Error {
    constructor(readonly wait: ZooWait) {
        super("animal_waiting");
    }
}
export class AskEmptyError extends Error {}
/** A call turn's answer stopped coming before it was whole: the connection, not the answer. */
export class AskDroppedError extends Error {}
/**
 * VOICE-CONTROL (2026-12-22): the reader's own card's Ark animal is asleep, dormant or lying up (the chat route's 409 `animal_asleep`,
 * as the apps): no turn was taken. Its message is the Ark's own word for it in the reader's language ("Asleep").
 */
export class AskAsleepError extends Error {}

type StreamEvent = {
    /** The animal's pace, first in every species reply and again on `done`. */
    persona?: unknown;
    /** The reply is the animal's opening line. */
    greeting?: boolean;
    /** "crisis": a fixed text, not the animal's. */
    turn_kind?: string;
    /** No ideas are drawn under this answer. */
    talk_quiet?: boolean;
    /** "ark": this answer was about the animal's own life on the Ark. */
    about?: unknown;
    /** An emergency on a call: the reply as the chat keeps it, with its links (what is read aloud has none). */
    chat_answer?: string;
    delta?: string;
    done?: boolean;
    follow_up_prompts?: string[];
    remaining?: number;
    limit?: number;
    signed_in?: boolean;
    is_pro?: boolean;
    has_wild_profile?: boolean;
    resets_at?: string;
    paid_with?: "allowance" | "credits";
    credit_cost?: number | null;
    credit_balance?: number | null;
    credit_overflow?: AskCreditOverflow;
    /** Pro past the day's window on the Pro model. */
    everyday_model?: boolean;
    /** False: nothing is offered to buy in this person's chats. */
    can_buy?: boolean;
    /** A call turn where they said yes to hearing other animals (3.2 Debates, SPEC section 6): `{problem, with}`. */
    debate_request?: unknown;
    /** The companion loop after this reply, on the owner's own chat (decoded tolerantly). */
    companion?: unknown;
    /** The bond on the owner's own chat: the stage, the level, its strands. */
    bond?: unknown;
    /** The new Talk: this reply told the animal's story to the end, and that part of its lesson now counts. */
    lesson_done?: unknown;
    /** Their advice was paid XP just now: `{xp, level, level_before, ask, kind}` (`advice-done.ts`). */
    advice_done?: unknown;
    /** The one "what's next" the animal offered under this reply (3.4 C34-TALK): `{type, label}`. */
    next?: unknown;
    /** SHOWCASE: the choices under the reply to a bare @mention (`ark-mention-choices.ts`). */
    mention_choices?: unknown;
    /** ARK-AWARE: which animal on screen, "lead me closer", a counter-offer (`ark-aware.ts` decodeAwareDone). */
    aware?: unknown;
    /** Animal Bond: `{capture_id, intent, label, request_id}` (`intent-chip.ts`). */
    intent_chip?: unknown;
    /** 3.6 Ark cards (`ark_card`, CONTRACT-CARDS §1.1): the cards this turn created (the order, the needs strip, the Circle link). */
    cards?: unknown;
    /** A check-in this reply raised, on the owner's own chat. */
    follow_up?: {id?: unknown; topic?: unknown};
    error?: string;
    detail?: string;
};

type CompleteAnswer = StreamEvent & {answer?: string};

/** Reads an SSE body frame by frame. The mirror of the server's own reader. */
async function consumeAskStream(
    body: ReadableStream<Uint8Array>,
    onEvent: (event: StreamEvent) => void
) {
    const reader = body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";

    for (;;) {
        const {done, value} = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, {stream: true}).replace(/\r\n/g, "\n");
        const frames = buffer.split("\n\n");
        buffer = frames.pop() ?? "";
        for (const frame of frames) {
            const line = frame.split("\n").find((candidate) => candidate.startsWith("data:"));
            if (!line) continue;
            const payload = line.slice(5).trim();
            if (!payload) continue;
            try {
                onEvent(JSON.parse(payload) as StreamEvent);
            } catch {
                // A frame we cannot parse is skipped rather than failing the answer.
            }
        }
    }
}

export type AskQuota = {
    remaining: number | null;
    limit: number | null;
    reached: boolean;
    /** Who the budget belongs to, so the limit notice offers the right next step. */
    signedIn?: boolean;
    isPro?: boolean;
    /** `daily_limit_reached` or `insufficient_credits`, when the server said which. */
    reason?: string;
    /** Present when the server can say whether credits can carry the reader on. */
    creditOverflow?: AskCreditOverflow | null;
    /** The reader chose "Continue with credits" and it still holds today. */
    paying?: boolean;
    /** From the last answer paid with credits. */
    creditCost?: number | null;
    creditBalance?: number | null;
    /** Pro past the day's window on the Pro model (the server says so). */
    everydayModel?: boolean;
    /** False: the server says nothing is offered to buy in this person's chats. */
    canBuy?: boolean;
};

export function useAskThread(params: {
    threadKey: string;
    subject: AskSubject;
    locale: string;
    principleName: string | null;
    /**
     * What the drawer already knows about the reader, used until an answer
     * reports it afresh. A Wild Profile made in another tab shows up with the
     * next answer rather than never.
     */
    viewer?: {signedIn: boolean; hasWildProfile: boolean};
    /**
     * The owner's own one-to-one chat (not a visit, not a Trial thread): what
     * the animal did in a reply is kept with it, and the loop is reported.
     */
    ownerChat?: boolean;
    /** The companion loop after a reply or a greeting. */
    onCompanion?: (update: AskCompanionUpdate) => void;
    /** `done.advice_done` on the owner's own chat, when it paid something. */
    onAdviceDone?: (advice: AdviceDone) => void;
    /** `done.bond` on the owner's own chat, raw (the drawer decodes it). */
    onBond?: (raw: unknown) => void;
    /**
     * 3.2 Debates: a call turn's `done.debate_request` (`problem`, and `with`,
     * the owner's animals it named), when they said yes on the call to hearing
     * other animals. The chat sets the debate up once the call is over.
     */
    onDebateRequest?: (request: DebateRequest) => void;
    onAnswered?: (info: {question: string; followUps: number}) => void;
    onFailed?: (reason: string) => void;
    /** 3.4 Companions S4: a turn refused with 409 `animal_gone` (the chat shows the revive bar; the turn is taken back). */
    onAnimalGone?: () => void;
    /** The animal waits in the zoo and takes no message: how long still. */
    onAnimalWaiting?: (wait: ZooWait) => void;
    /**
     * An Ark animal would not take a visitor's turn. Returns the words to say
     * under their message when it is worth trying again, else null: the turn
     * is taken back and the chat shows the card for the reason.
     */
    onArkUnavailable?: (reason: ArkTalkReason, backInHours?: number | null) => string | null;
    /**
     * Rich answers (docs/rich-chat/SPEC.md, section 1.1): how many monospace
     * characters fit across the reply column, once measured. Set, every
     * one-to-one turn says "rich" with it; calls never do.
     */
    richColumns?: number | null;
    /**
     * The chat supplies `AnimalChatBlockContext` (`animal-chat-blocks.tsx`),
     * so a reply's Trial loops and pictures are drawn: every one-to-one turn
     * says "loop" and "image" (calls never do). Off unless the chat sets it.
     */
    chatBlocks?: boolean;
    /**
     * The chat draws the one "what's next" chip under the newest reply (3.4
     * C34-TALK, `next-chip.ts`): every one-to-one turn says "next" (a call
     * never does) and a reply's `done.next` is kept on it. Off unless the chat says so.
     */
    nextChip?: boolean;
}) {
    const {threadKey, subject, locale, principleName} = params;

    const messages = useSyncExternalStore(
        askSessionStore.subscribe,
        () => askSessionStore.snapshot(threadKey),
        () => EMPTY_MESSAGES
    );

    const [isSending, setIsSending] = useState(false);
    const [quota, setQuota] = useState<AskQuota>({remaining: null, limit: null, reached: false});
    const abortRef = useRef<AbortController | null>(null);
    // Set while the request in flight is the animal's greeting, which a
    // reader's own message may interrupt.
    const greetingRef = useRef<AbortController | null>(null);
    // What to keep when the reader stops a reply part-way: what they saw.
    const keepOnStopRef = useRef<string | null>(null);
    // The call was closed before the animal spoke: its question stays, with "Try again".
    const unansweredRef = useRef(false);

    const [persona, setPersonaState] = useState<AskPersonaFrame | null>(() => personaByThread.get(threadKey) ?? null);
    const [greetingState, setGreetingState] = useState<"idle" | "loading" | "done" | "failed">("idle");
    useEffect(() => {
        setPersonaState(personaByThread.get(threadKey) ?? null);
        setGreetingState("idle");
    }, [threadKey]);
    const takePersona = useCallback((raw: unknown) => {
        const frame = parseAskPersonaFrame(raw);
        if (!frame) return;
        personaByThread.set(threadKey, frame);
        setPersonaState(frame);
    }, [threadKey]);
    // Read through a ref so `send` keeps one identity; the state mirrors it
    // for rendering the footer.
    const payingUntilRef = useRef<number | null>(null);
    const [payingUntil, setPayingUntil] = useState<number | null>(null);
    useEffect(() => {
        const stored = readPayingUntil();
        payingUntilRef.current = stored;
        setPayingUntil(stored);
    }, []);
    const isPaying = useCallback(() => {
        const until = payingUntilRef.current;
        return until !== null && until > Date.now();
    }, []);
    const stopPaying = useCallback(() => {
        payingUntilRef.current = null;
        setPayingUntil(null);
        writePayingUntil(null);
    }, []);
    // Callbacks are read through a ref so `send` keeps one identity across
    // renders; a changing identity re-runs every effect that opens with a
    // question and sends it twice.
    const callbacks = useRef(params);
    callbacks.current = params;

    /**
     * Reports the loop and returns what the animal did in this reply, on the
     * owner's own chat only. A malformed `companion` is nothing, never a
     * failed answer.
     */
    /** A check-in raised in this reply: the owner's own chat only. */
    const takeFollowUp = useCallback((raw: StreamEvent["follow_up"]): AskMessage["followUp"] => {
        if (!callbacks.current.ownerChat || !raw) return undefined;
        const topic = typeof raw.topic === "string" ? raw.topic.trim().slice(0, 200) : "";
        return typeof raw.id === "string" && topic ? {id: raw.id, topic} : undefined;
    }, []);

    const takeCompanion = useCallback((raw: unknown, bond?: unknown, lessonDone?: unknown): AskCompanionEvent | undefined => {
        if (!callbacks.current.ownerChat) {
            // A public chat keeps only the step it was shown (web only): it has no loop.
            const preview = parseCompanionUpdate(raw)?.event.stepPreview;
            return preview ? {stepPreview: preview} : undefined;
        }
        if (bond !== undefined) callbacks.current.onBond?.(bond);
        const update = parseCompanionUpdate(raw);
        if (update) callbacks.current.onCompanion?.(update);
        const event: AskCompanionEvent = {...update?.event, ...(lessonDone && typeof lessonDone === "object" ? {lessonTold: true as const} : {})};
        return isEmptyCompanionEvent(event) ? undefined : event;
    }, []);

    /** `advice_done` on a reply's closing frame or whole answer; without it, nothing. */
    const takeAdvice = useCallback((raw: unknown) => {
        const advice = callbacks.current.ownerChat ? decodeAdviceDone(raw) : null;
        if (advice) callbacks.current.onAdviceDone?.(advice);
    }, []);

    // Set as the drawer closes, so a hello still on its way when it does is
    // taken back whole: the chat opened again is greeted again (AnimalDex
    // 5f0e752b), rather than left with nothing.
    const closingRef = useRef(false);
    useEffect(() => {
        closingRef.current = false;
        return () => {
            closingRef.current = true;
            abortRef.current?.abort();
        };
    }, []);

    const replace = useCallback((next: AskMessage[]) => {
        askSessionStore.replace(threadKey, next);
    }, [threadKey]);

    /** What this page says it draws, on a turn and on a call's `call_prepare`. */
    const turnVisuals = useCallback((isCall: boolean) => askTurnVisuals({
        ownerVisuals: callbacks.current.ownerChat ? OWNER_CHAT_VISUALS : null,
        richColumns: callbacks.current.richColumns,
        call: isCall,
        chatBlocks: callbacks.current.chatBlocks,
        snap: callbacks.current.chatBlocks && callbacks.current.ownerChat,
        // SHOWCASE: real charts, the lesson / domain / chart chips and the choices under a bare @mention (typed chat only);
        // AROUND-ME: the radar block (the owner's own card chat).
        showcase: callbacks.current.chatBlocks,
        around: callbacks.current.chatBlocks && callbacks.current.ownerChat,
        intent: callbacks.current.ownerChat,
        arkCard: callbacks.current.ownerChat,
        // The new Talk: this chat draws whom a reply sends them on to, and the lesson's new part.
        talk: callbacks.current.ownerChat && !subject.ark,
        zooWait: callbacks.current.ownerChat && !subject.ark,
        nextChip: callbacks.current.nextChip,
        // VOICE-PARITY: the voice screen draws steps, Trials, the Warmup and the Ark's cards (the owner's own card chat).
        voiceCards: isCall && callbacks.current.ownerChat && !subject.ark
    }), [subject.ark]);

    /**
     * `onCallEvent`: a voice call turn (`call: true`). Its voice frames go
     * there as they arrive, never into the thread, and the finished answer's
     * text comes back, or null when there was none.
     */
    const send = useCallback(async (
        rawQuestion: string,
        options: {
            requestId?: string;
            onCallEvent?: (frame: Record<string, unknown>) => void;
            /** A call's turn asked again from the chat ("Try again"): sent as the call sent it, answered in one piece (nothing is spoken). */
            call?: boolean;
            /** Said on a call: a dropped connection and a failed answer are asked again by themselves, and the call hears of it here. */
            onCallConnection?: (state: CallConnection) => void;
            /** The ids of the halves this message holds (they went on after a pause). */
            joins?: readonly string[];
            /** "I did it" (3.2): this message is their report on the step, already attached. */
            stepReportId?: string | null;
            /** The report's photo or video as its bubble's thumbnail (docs/your-step/INLINE.md). */
            stepReportThumb?: string | null;
            stepReportKind?: "photo" | "video" | null;
            /** The words came from a tap (a follow-up, an idea, a chip): never judged as advice of their own (`help-advice.ts`). */
            tapped?: boolean;
            /**
             * Which door this message came in by: the Talk front door, or the
             * first message in a chat opened from a referral (talk front door
             * SPEC 6.3). Kept on it in their history as `meta.origin`.
             */
            origin?: "front_door" | "referral" | null;
            /**
             * The animals they tagged with @ in this message (CONTRACT-MENTIONS): only the ones whose token is still in the words.
             * The server re-reads each card itself; a retry sends the same ones (`mentionOutbox`).
             */
            mentions?: readonly ArkMention[];
        } = {}
    ): Promise<string | null> => {
        const question = rawQuestion.replace(/\s+/g, " ").trim();
        if (!question) return null;
        // A reader who starts talking while the animal is still saying hello
        // goes first; the greeting keeps whatever of it had arrived.
        if (abortRef.current && abortRef.current === greetingRef.current) {
            abortRef.current.abort();
            abortRef.current = null;
        }
        if (abortRef.current) return null;

        const isCall = Boolean(options.onCallEvent) || options.call === true;
        unansweredRef.current = false;
        const current = askSessionStore.messages(threadKey);
        // The question's own id is the request id: one per message, and the
        // same one when that message is retried, so a retry is never charged
        // twice.
        const userMessage = createAskMessage("user", question, {
            ...(options.requestId ? {id: options.requestId} : {}),
            ...(isCall ? {call: true} : {}),
            ...(options.joins?.length ? {joins: [...options.joins]} : {}),
            ...(options.stepReportId ? {stepReportId: options.stepReportId} : {}),
            ...(options.tapped ? {tapped: true} : {}),
            // The chat's cards they have opened, so that "that card" means something to the animal (`cards.ts`).
            ...(current.some((message) => message.card) ? {shown_cards: current.flatMap((message) => message.card ? [message.card.id] : [])} : {}),
            ...(options.stepReportId && options.stepReportThumb
                ? {stepReportThumb: options.stepReportThumb, stepReportKind: options.stepReportKind ?? "photo"}
                : {})
        });
        const requestId = userMessage.id;
        const placeholderId = newAskMessageId();
        const placeholder = createAskMessage("assistant", "", {id: placeholderId, status: "thinking"});
        replace([...current, userMessage, placeholder]);

        // Everything before this message; the question itself travels as `question`.
        const history = askConversationHistory(current);
        const controller = new AbortController();
        abortRef.current = controller;
        setIsSending(true);

        let answer = "";
        let lastFlush = 0;
        let flushTimer: ReturnType<typeof setTimeout> | null = null;
        let didFinish = false;
        let answered: string | null = null;

        // Nothing held back is written once the reply is settled or dropped.
        const cancelFlush = () => {
            if (flushTimer !== null) clearTimeout(flushTimer);
            flushTimer = null;
        };
        const flush = (force: boolean) => {
            const now = Date.now();
            // Coalesce: a token-rate re-render would lay out the whole thread
            // dozens of times a second for no visible gain. What arrives inside
            // the window is written when it closes, even if nothing more comes:
            // before, the last words before a pause in the model's output sat
            // unwritten until the next delta, so the reply stalled on screen.
            if (!force && now - lastFlush < 50) {
                if (flushTimer === null) {
                    flushTimer = setTimeout(() => {
                        flushTimer = null;
                        flush(true);
                    }, 50 - (now - lastFlush));
                }
                return;
            }
            cancelFlush();
            lastFlush = now;
            const thread = askSessionStore.messages(threadKey);
            const index = thread.findIndex((message) => message.id === placeholderId);
            if (index < 0) return;
            const next = [...thread];
            // The server holds the sentinel back, and this holds it back again.
            // Rendering it would put "§§FOLLOW_UPS§§" and three bare questions
            // into the middle of an answer, which is the one streaming failure a
            // reader would definitely notice — cheap enough to defend twice.
            const {line, said} = splitAiLine(answer);
            next[index] = {...next[index], ...(line ? {aiLine: line} : {}), ...(said ? {text: takeShowMarker(visibleAnswerSoFar(said)).text, status: "streaming" as const} : {})};
            replace(next);
        };

        // The answer is the fixed reply to an emergency (`turn_kind`).
        let emergency = false;
        let quiet = false;
        let aboutArk = false;
        // A call's reply that never came whole: what was said of it.
        let saidSoFar = "";
        const settle = (
            text: string,
            followUps: string[],
            failed: boolean,
            companionEvent?: AskCompanionEvent,
            limitNotice?: AskLimitNotice,
            followUp?: AskMessage["followUp"],
            failureKind?: AskFailureKind,
            offered?: AskNext | null,
            intentChip?: AskIntentChip | null,
            arkCards?: unknown[],
            mentionChoices?: MentionChoices | null,
            aware?: AwareDone | null
        ) => {
            cancelFlush();
            const thread = askSessionStore.messages(threadKey);
            const index = thread.findIndex((message) => message.id === placeholderId);
            if (index < 0) return;
            const next = [...thread];
            if (!failed) answered = text;
            const {line} = splitAiLine(answer);
            // (The section of its page it shows: taken out of its words, drawn as a card under them.)
            const shown = takeShowMarker(text);
            next[index] = {
                ...next[index],
                ...(line ? {aiLine: line} : {}),
                ...(!failed && shown.show ? {show: shown.show} : {}),
                ...(emergency ? {atOnce: true} : {}),
                ...(!failed && quiet ? {quiet: true} : {}),
                ...(!failed && aboutArk ? {about: "ark" as const} : {}),
                text: shown.text,
                status: failed ? "failed" : "complete",
                followUpPrompts: failed ? [] : followUps,
                // Kept with the reply it happened in, through reloads.
                ...(!failed && companionEvent ? {companionEvent} : {}),
                ...(!failed && followUp ? {followUp} : {}),
                // The one next thing it offered (3.4 C34-TALK): kept with the reply, drawn under the newest only.
                ...(!failed && offered ? {next: offered} : {}),
                ...(!failed && intentChip ? {intentChip} : {}),
                // Kept with the reply it came with (as the intent chip is), so a reload draws it again and polling resumes.
                ...(!failed && arkCards?.length ? {arkCards} : {}),
                // SHOWCASE: what it could do about the animal they @mentioned alone: one row under the newest reply (not kept past the page).
                ...(!failed && mentionChoices ? {mentionChoices} : {}),
                // ARK-AWARE: the chips under this reply (not kept past the page).
                ...(!failed && aware ? {aware} : {}),
                ...(failed && saidSoFar ? {saidSoFar} : {}),
                ...(failed && limitNotice ? {limitNotice} : {}),
                ...(failed && failureKind && !limitNotice ? {failureKind} : {})
            };
            replace(next);
        };

        const drop = () => {
            cancelFlush();
            const thread = askSessionStore.messages(threadKey);
            replace(thread.filter((message) => message.id !== placeholderId));
        };

        const payWithCredits = isPaying();
        // The tags of this message, kept for its retry (the same request id is never charged twice).
        const sentMentions = (options.mentions ?? mentionOutbox.mentions(requestId)).slice(0, 3);
        mentionOutbox.remember(requestId, sentMentions);
        const requestBody = {
            question,
            locale,
            history,
            requestId,
            // Another person's Ark animal: the server passes the turn to the chat function.
            ...(subject.ark ? {ark_animal_id: subject.ark.animalId, ...(subject.ark.speciesProfileId ? {species_profile_id: subject.ark.speciesProfileId} : {})} : {}),
            // The reader's clock, for the animal's sense of its day.
            utc_offset_minutes: readerUtcOffset(),
            ...(payWithCredits ? {payWithCredits: true} : {}),
            // (`keeps_call`: this page draws a call's words in the thread, so they may be kept with it.)
            ...(isCall ? {call: true, keeps_call: true} : {}),
            ...(options.stepReportId ? {step_report: {step_id: options.stepReportId}} : {}),
            ...(options.origin ? {origin: options.origin} : {}),
            ...(options.tapped ? {tapped: true} : {}),
            // How long this chat was left alone: whether our line above the answer is due again (`ai-line.ts`).
            ...(current.length > 0 ? {quiet_minutes: Math.floor((Date.now() - Date.parse(current[current.length - 1].createdAt)) / 60_000)} : {}),
            ...(sentMentions.length > 0 ? {mentions: sentMentions.map(mentionWire)} : {}),
            // ARK-AWARE: the animals on the Ark screen (nearest first) and the one just tapped, for the owner's own card chat only (never a call).
            ...(callbacks.current.ownerChat && !subject.ark && !isCall ? awareRequestFields() : {}),
            // GUIDE-MERGE: its person is guiding this card's own Ark animal right now (the Ark page's guide mode): the animal knows.
            ...(callbacks.current.ownerChat ? arkGuidedWire(subject.captureId) : {}),
            ...turnVisuals(isCall),
            // VOICE-PARITY: the Warmup by voice's answers so far, on a call (lib/ask-animaldex/voice-warmup.ts).
            ...(callbacks.current.ownerChat && !subject.ark ? voiceWarmup.requestField(isCall) : {}),
            subject: {
                scope: subject.scope,
                slug: subject.slug,
                name: subject.name,
                captureId: subject.captureId,
                hasReaderPhoto: subject.hasReaderPhoto,
                title: subject.title,
                summary: subject.summary,
                path: subject.path,
                trialContext: subject.trialContext,
                trialKey: subject.trialKey
            }
        };

        /** The model's own offers, plus the Wild Profile offer when the reader has none. */
        const offersFor = (raw: string[], event: StreamEvent) => decorateFollowUps(
            raw.length ? raw : fallbackFollowUps(principleName, Boolean(subject.trialContext)),
            {
                signedIn: event.signed_in ?? callbacks.current.viewer?.signedIn ?? false,
                hasWildProfile: event.has_wild_profile ?? callbacks.current.viewer?.hasWildProfile ?? false
            }
        );

        /** The answer in one piece, put in the placeholder's place. */
        const settleWhole = (whole: CompleteAnswer) => {
            emergency = whole.turn_kind === "crisis";
            quiet = whole.talk_quiet === true;
            aboutArk = whole.about === "ark";
            const offers = emergency ? [] : offersFor(whole.follow_up_prompts ?? [], whole);
            takeAdvice(whole.advice_done);
            answer = whole.answer ?? "";
            settle(splitAiLine(answer).said, offers, false, takeCompanion(whole.companion, whole.bond), undefined, takeFollowUp(whole.follow_up), undefined, null,
                decodeAskIntentChip(whole.intent_chip), storedArkCards(whole.cards));
            if (typeof whole.remaining === "number") {
                const paying = isPaying();
                setQuota({
                    remaining: whole.remaining,
                    limit: whole.limit ?? null,
                    reached: whole.remaining <= 0 && !paying,
                    paying,
                    creditCost: whole.credit_cost ?? null,
                    creditBalance: whole.credit_balance ?? null,
                    ...(whole.can_buy === false ? {canBuy: false} : {})
                });
            }
            callbacks.current.onAnswered?.({question, followUps: offers.length});
        };

        // Said on a call: asked again by itself. Some of the animal's voice was heard: the rest is not streamed over it.
        const asksAgain = Boolean(options.onCallConnection);
        let heard = false;
        // The most that had arrived before the connection went: it stays when that does not come back.
        let arrived = "";
        const attempt = async (signal: AbortSignal, onePiece: boolean, alive: () => void) => {
            const response = await fetch("/api/ask/stream", {
                method: "POST",
                headers: {"Content-Type": "application/json"},
                signal,
                body: JSON.stringify(onePiece ? {...requestBody, mode: "complete"} : requestBody)
            });
            alive();

            if (subject.ark && (response.status === 409 || response.status === 403 || response.status === 401)) {
                const payload = await response.json().catch(() => ({})) as {error?: unknown; reason?: unknown; wakes_in_minutes?: unknown};
                // WEB-ARK-VOICE: 409 `{error: "animal_asleep", reason: asleep|dormant|resting, wakes_in_minutes}`: no turn, no charge.
                const asleep = response.status === 409 && payload.error === "animal_asleep";
                throw new AskArkUnavailableError(response.status === 401
                    ? "sign_in_required"
                    : asleep ? "asleep" : arkTalkReason(response.status === 403 ? "age_restricted" : payload.reason), asleep ? arkAsleepHours(payload.wakes_in_minutes) : null);
            }
            if (response.status === 409) {
                const payload = await response.json().catch(() => ({}));
                if (isAnimalGoneResponse(response.status, payload)) throw new AskAnimalGoneError();
                const wait = zooWaitOfRefusal(response.status, payload);
                if (wait) throw new AskAnimalWaitingError(wait);
                const refusal = payload as {error?: unknown; word?: unknown};
                if (refusal.error === "animal_asleep") throw new AskAsleepError(typeof refusal.word === "string" && refusal.word ? refusal.word : "Asleep");
            }
            if (response.status === 429) {
                const payload = await response.json().catch(() => ({})) as {
                    retryAfterSeconds?: number;
                    limit?: number;
                    signedIn?: boolean;
                    isPro?: boolean;
                    reason?: string;
                    creditOverflow?: unknown;
                    canBuy?: boolean;
                };
                // Paying and still refused: the balance ran out, so the
                // offer goes away until the reader is offered it again.
                if (payWithCredits) stopPaying();
                const signedIn = payload.signedIn ?? callbacks.current.viewer?.signedIn ?? false;
                const isPro = payload.isPro ?? false;
                setQuota({
                    remaining: 0,
                    limit: payload.limit ?? null,
                    reached: true,
                    signedIn,
                    isPro,
                    reason: payload.reason,
                    creditOverflow: askCreditOverflow(payload.creditOverflow, 1),
                    paying: false,
                    ...(payload.canBuy === false ? {canBuy: false} : {})
                });
                throw new AskLimitError(payload.retryAfterSeconds ?? 0, payload.limit ?? 0, payload.reason, {
                    signedIn,
                    isPro,
                    ...(payload.canBuy === false ? {canBuy: false} : {})
                });
            }
            if (!response.ok || !response.body) {
                throw new AskUnavailableError();
            }

            options.onCallConnection?.({reconnecting: false, startsOver: false});

            if (onePiece) {
                const whole = await response.json() as CompleteAnswer;
                if (!whole?.answer?.trim()) throw new AskEmptyError();
                didFinish = true;
                settleWhole(whole);
                options.onCallEvent?.({...whole, done: true});
                return;
            }

            answer = "";
            let streamError: string | null = null;
            await consumeAskStream(response.body, (event) => {
                alive();
                if (options.onCallEvent && isCallFrame(event as Record<string, unknown>)) {
                    if (typeof (event as {audio?: unknown}).audio === "string") heard = true;
                    options.onCallEvent(event as Record<string, unknown>);
                    return;
                }
                if (event.persona) takePersona(event.persona);
                if (typeof event.delta === "string") {
                    answer += event.delta;
                    flush(false);
                    return;
                }
                if (event.done) {
                    didFinish = true;
                    takeAdvice(event.advice_done);
                    emergency = event.turn_kind === "crisis";
                    quiet = event.talk_quiet === true;
                    aboutArk = event.about === "ark";
                    const request = options.onCallEvent ? decodeDebateRequest(event.debate_request) : null;
                    if (request) callbacks.current.onDebateRequest?.(request);
                    const split = splitStreamedReply(splitAiLine(answer).said);
                    // Nothing is offered under a fixed text (an emergency, a closed chat).
                    const offers = emergency ? [] : offersFor(
                        event.follow_up_prompts?.length ? event.follow_up_prompts : split.followUps,
                        event
                    );
                    const written = emergency && event.chat_answer?.trim() ? event.chat_answer : null;
                    settle(
                        written ?? split.answer,
                        offers,
                        false,
                        takeCompanion(event.companion, event.bond, event.lesson_done),
                        undefined,
                        takeFollowUp(event.follow_up),
                        undefined,
                        // Never on a call (the server sends none; nothing is drawn there either).
                        options.onCallEvent ? null : decodeAskNext(event.next),
                        options.onCallEvent ? null : decodeAskIntentChip(event.intent_chip),
                        options.onCallEvent ? undefined : storedArkCards(event.cards),
                        options.onCallEvent ? null : decodeMentionChoices(event.mention_choices),
                        options.onCallEvent ? null : decodeAwareDone(event.aware)
                    );
                    // (The call reads aloud what it was sent.)
                    if (written) answered = split.answer;
                    // VOICE-PARITY: the voice screen draws this turn's step, Trial, Warmup and Ark cards beside the call.
                    if (options.onCallEvent) options.onCallEvent(event as Record<string, unknown>);
                    if (typeof event.remaining === "number") {
                        const paying = isPaying();
                        setQuota({
                            remaining: event.remaining,
                            limit: event.limit ?? null,
                            // While paying with credits the allowance is spent
                            // by design; the footer says what each message costs.
                            reached: event.remaining <= 0 && !paying,
                            signedIn: event.signed_in ?? callbacks.current.viewer?.signedIn ?? false,
                            isPro: event.is_pro ?? false,
                            creditOverflow: askCreditOverflow(event.credit_overflow, 1),
                            paying,
                            creditCost: event.credit_cost ?? null,
                            creditBalance: event.credit_balance ?? null,
                            ...(event.everyday_model ? {everydayModel: true} : {}),
                            ...(event.can_buy === false ? {canBuy: false} : {})
                        });
                    }
                    callbacks.current.onAnswered?.({question, followUps: offers.length});
                    return;
                }
                if (event.error) streamError = event.error;
            });

            if (!didFinish && asksAgain && !streamError) throw new AskDroppedError();
            if (!didFinish) {
                const partial = splitStreamedReply(splitAiLine(answer).said);

                // The connection ended before the answer did. Ask once more for
                // the whole answer in one piece and put that in its place: half
                // an answer that stops mid-sentence reads as the whole of one.
                // Not attempted when the server itself reported a failure, which
                // a second request would only repeat.
                let whole: CompleteAnswer | null = null;
                // Not for an Ark animal: that turn is the chat function's, which streams or nothing.
                if (!streamError && !subject.ark) {
                    try {
                        const retryResponse = await fetch("/api/ask/stream", {
                            method: "POST",
                            headers: {"Content-Type": "application/json"},
                            signal: controller.signal,
                            body: JSON.stringify({...requestBody, mode: "complete"})
                        });
                        if (retryResponse.status === 429) {
                            setQuota((current) => ({...current, remaining: 0, reached: !isPaying()}));
                        } else if (retryResponse.ok) {
                            whole = await retryResponse.json() as CompleteAnswer;
                        }
                    } catch (error) {
                        if (controller.signal.aborted) throw error;
                    }
                }

                if (whole?.answer?.trim()) {
                    settleWhole(whole);
                } else if (partial.answer.trim() && !asksAgain) {
                    // The whole answer could not be had either. What arrived is
                    // still an answer to the question that was asked, so it is
                    // kept rather than replaced with an error.
                    settle(partial.answer, offersFor(partial.followUps, {}), false);
                } else {
                    throw streamError ? new AskUnavailableError() : new AskEmptyError();
                }
            }
        };

        /** One try on its own connection: silence for too long is a dropped one. */
        const connect = async (onePiece: boolean) => {
            const link = new AbortController();
            const close = () => link.abort();
            controller.signal.addEventListener("abort", close);
            let stall: ReturnType<typeof setTimeout> | undefined;
            const alive = () => {
                clearTimeout(stall);
                if (asksAgain) stall = setTimeout(close, options.onCallEvent && !onePiece ? CALL_STALL_MS : CALL_STALL_WHOLE_MS);
            };
            alive();
            try {
                await attempt(link.signal, onePiece, alive);
            } catch (error) {
                throw link.signal.aborted && !controller.signal.aborted ? new AskDroppedError() : error;
            } finally {
                clearTimeout(stall);
                controller.signal.removeEventListener("abort", close);
            }
        };

        try {
            // (An Ark animal's turn is the chat function's, which streams or nothing.)
            let onePiece = options.call === true && !options.onCallEvent && !subject.ark;
            const tries = {dropped: 0, failed: 0};
            for (;;) {
                try {
                    await connect(onePiece);
                    break;
                } catch (error) {
                    // The answer was all here when the connection went.
                    if (didFinish) break;
                    if (answer.length > arrived.length) arrived = answer;
                    const trouble = callTrouble(error);
                    const wait = asksAgain && !controller.signal.aborted && !(heard && subject.ark) ? callRetryWait(trouble, tries) : null;
                    if (wait === null || trouble === "final") throw error;
                    tries[trouble] += 1;
                    onePiece = onePiece || heard;
                    options.onCallConnection?.({reconnecting: trouble === "dropped", startsOver: !heard});
                    await callRetryPause(wait, controller.signal);
                    if (controller.signal.aborted) throw error;
                }
            }
        } catch (error) {
            if (error instanceof AskAnimalGoneError) {
                // The animal is gone (S4): no reply comes and the turn is taken back (never charged: the server
                // refuses before the allowance); the chat locks with the revive bar.
                cancelFlush();
                replace(askSessionStore.messages(threadKey).filter((message) => message.id !== placeholderId && message.id !== requestId));
                callbacks.current.onAnimalGone?.();
            } else if (error instanceof AskAnimalWaitingError) {
                // It waits in the zoo: the turn is taken back (never charged) and the chat shows how long that still takes.
                cancelFlush();
                replace(askSessionStore.messages(threadKey).filter((message) => message.id !== placeholderId && message.id !== requestId));
                callbacks.current.onAnimalWaiting?.(error.wait);
            } else if (error instanceof AskArkUnavailableError) {
                // Not talking just now: what passes is said under their message, with its retry; anything
                // else takes the turn back (never charged) and the chat shows the card for it.
                cancelFlush();
                const said = callbacks.current.onArkUnavailable?.(error.reason, error.backInHours) ?? null;
                if (said) settle(said, [], true);
                else replace(askSessionStore.messages(threadKey).filter((message) => message.id !== placeholderId && message.id !== requestId));
            } else if (controller.signal.aborted) {
                // Stopping is a reader action, not a failure. What the reader
                // already saw of the reply is theirs to keep, as in the app;
                // with nothing shown, the placeholder goes and the question
                // stays standing so it can be sent again.
                // Leaving the chat mid-reply keeps what had arrived (`askStoppedReplyText`), as the hello does.
                const kept = askStoppedReplyText({kept: keepOnStopRef.current, closing: closingRef.current, received: splitStreamedReply(splitAiLine(answer).said).answer});
                keepOnStopRef.current = null;
                if (kept && !unansweredRef.current) settle(kept, [], false);
                else if (unansweredRef.current) settle("", [], true, undefined, undefined, undefined, "unanswered");
                else drop();
            } else {
                // The connection did not come back: what the animal had said on the call stays, with the reason and "Try again" under it.
                if (asksAgain) saidSoFar = splitStreamedReply(splitAiLine(arrived).said).answer.trim();
                settle(
                    error instanceof AskAsleepError ? error.message : askErrorMessage(error),
                    [],
                    true,
                    undefined,
                    error instanceof AskLimitError ? askLimitNotice(error) : undefined,
                    undefined,
                    error instanceof AskLimitError ? undefined : askFailureKind(error)
                );
                callbacks.current.onFailed?.(error instanceof Error ? error.message : "unknown");
            }
        } finally {
            if (abortRef.current === controller || abortRef.current === null) {
                abortRef.current = null;
                setIsSending(false);
            }
        }
        return controller.signal.aborted ? null : answered;
    }, [threadKey, subject, locale, principleName, replace, isPaying, stopPaying, takePersona, takeAdvice, takeCompanion, takeFollowUp, turnVisuals]);

    /**
     * The animal speaks first: an empty species thread opens on its greeting,
     * free and capped per day by the server. Said once per thread per page
     * view; when it cannot be had, the placeholder goes and the drawer shows
     * its static openers instead.
     *
     * Opened from another of their animals' referral (`referralId`), it speaks
     * first about that problem even when the thread has history, once per
     * referral. A referral already taken comes back empty: no hello, then.
     */
    const greet = useCallback(async (options: {referralId?: string | null} = {}) => {
        const referralId = options.referralId ?? null;
        const existing = askSessionStore.messages(threadKey);
        if (abortRef.current) return;
        if (referralId) {
            if (greetedReferrals.has(referralId)) return;
            greetedReferrals.add(referralId);
            greetedThreads.add(threadKey);
        } else {
            if (existing.length > 0) return;
            if (greetedThreads.has(threadKey)) {
                // Already tried this page view and nothing came of it: the openers.
                setGreetingState("failed");
                return;
            }
            greetedThreads.add(threadKey);
        }

        const placeholderId = newAskMessageId();
        replace([...existing, createAskMessage("assistant", "", {id: placeholderId, status: "thinking", isGreeting: true})]);
        const controller = new AbortController();
        abortRef.current = controller;
        greetingRef.current = controller;
        setIsSending(true);
        setGreetingState("loading");

        let answer = "";
        let lastFlush = 0;
        let settled = false;
        const update = (patch: Partial<AskMessage>) => {
            const thread = askSessionStore.messages(threadKey);
            const index = thread.findIndex((message) => message.id === placeholderId);
            if (index < 0) return;
            const next = [...thread];
            next[index] = {...next[index], ...patch};
            replace(next);
        };
        const drop = () => {
            replace(askSessionStore.messages(threadKey).filter((message) => message.id !== placeholderId));
        };

        try {
            const response = await fetch("/api/ask/stream", {
                method: "POST",
                headers: {"Content-Type": "application/json"},
                signal: controller.signal,
                body: JSON.stringify({
                    greeting: true,
                    ...(referralId ? {referral_id: referralId} : {}),
                    ...askTurnVisuals({
                        ownerVisuals: callbacks.current.ownerChat ? OWNER_CHAT_VISUALS : null,
                        richColumns: callbacks.current.richColumns,
                        chatBlocks: callbacks.current.chatBlocks,
                        snap: callbacks.current.chatBlocks && callbacks.current.ownerChat,
                        showcase: callbacks.current.chatBlocks,
                        around: callbacks.current.chatBlocks && callbacks.current.ownerChat,
                intent: callbacks.current.ownerChat,
                        nextChip: callbacks.current.nextChip,
                        talk: callbacks.current.ownerChat && !subject.ark,
                        zooWait: callbacks.current.ownerChat && !subject.ark
                    }),
                    locale,
                    utc_offset_minutes: readerUtcOffset(),
                    history: [],
                    subject: {
                        scope: subject.scope,
                        slug: subject.slug,
                        name: subject.name,
                        captureId: subject.captureId,
                        hasReaderPhoto: subject.hasReaderPhoto,
                        title: subject.title,
                        summary: subject.summary,
                        path: subject.path,
                        trialContext: subject.trialContext,
                        trialKey: subject.trialKey
                    }
                })
            });
            if (response.status === 409) {
                const wait = zooWaitOfRefusal(response.status, await response.json().catch(() => null));
                if (wait) callbacks.current.onAnimalWaiting?.(wait);
            }
            if (!response.ok || !response.body) throw new AskUnavailableError();
            await consumeAskStream(response.body, (event) => {
                if (event.persona) takePersona(event.persona);
                if (typeof event.delta === "string") {
                    answer += event.delta;
                    const now = Date.now();
                    const {line, said} = splitAiLine(answer);
                    if (said && now - lastFlush >= 50) {
                        lastFlush = now;
                        update({...(line ? {aiLine: line} : {}), text: visibleAnswerSoFar(said), status: "streaming"});
                    }
                    return;
                }
                if (event.done) {
                    const companionEvent = takeCompanion(event.companion, event.bond, event.lesson_done);
                    const {line, said} = splitAiLine(answer);
                    const split = splitStreamedReply(said);
                    if (!split.answer.trim()) return;
                    settled = true;
                    const offered = decodeAskNext(event.next);
                    const intentChip = decodeAskIntentChip(event.intent_chip);
                    update({
                        ...(line ? {aiLine: line} : {}),
                        text: split.answer,
                        status: "complete",
                        followUpPrompts: (event.follow_up_prompts?.length ? event.follow_up_prompts : split.followUps).slice(0, 3),
                        ...(event.about === "ark" ? {about: "ark" as const} : {}),
                        ...(companionEvent ? {companionEvent} : {}),
                        // A hello may offer one too (its own Ark life, a question to ask it).
                        ...(offered ? {next: offered} : {}),
                        ...(intentChip ? {intentChip} : {})
                    });
                }
            });
            if (!settled) {
                const partial = splitStreamedReply(splitAiLine(answer).said);
                if (!partial.answer.trim()) throw new AskEmptyError();
                settled = true;
                update({text: partial.answer, status: "complete", followUpPrompts: partial.followUps});
            }
            setGreetingState("done");
        } catch {
            if (closingRef.current && !settled && !referralId) {
                // Closed while the hello was on its way: none of it stays, and
                // the chat opened again is greeted whole (AnimalDex 5f0e752b).
                keepOnStopRef.current = null;
                drop();
                greetedThreads.delete(threadKey);
                return;
            }
            const kept = keepOnStopRef.current ?? (controller.signal.aborted ? splitStreamedReply(splitAiLine(answer).said).answer : "");
            keepOnStopRef.current = null;
            if (!settled && kept.trim()) {
                update({text: kept, status: "complete", followUpPrompts: []});
                setGreetingState("done");
            } else if (!settled) {
                drop();
                setGreetingState("failed");
            }
        } finally {
            if (greetingRef.current === controller) greetingRef.current = null;
            if (abortRef.current === controller || abortRef.current === null) {
                abortRef.current = null;
                setIsSending(false);
            }
        }
    }, [threadKey, subject, locale, replace, takePersona, takeCompanion]);

    /**
     * Stops the reply in flight. `keepText` is what the reader already saw of
     * it; that much stays in the thread as the animal's answer. `unanswered`:
     * a call closed before the animal spoke: the question stays, to be asked
     * again.
     */
    const stop = useCallback((keepText?: string, unanswered = false) => {
        unansweredRef.current = unanswered;
        keepOnStopRef.current = keepText?.trim() ? keepText : null;
        abortRef.current?.abort();
        abortRef.current = null;
    }, []);

    /**
     * Drops a failed answer and re-asks the question that produced it, as the
     * same message: same id, so the server never charges it twice, and the
     * question is re-added by `send` rather than left standing twice.
     */
    const retry = useCallback((messageId: string) => {
        const thread = askSessionStore.messages(threadKey);
        const index = thread.findIndex((message) => message.id === messageId);
        if (index <= 0 || thread[index - 1].role !== "user") return;
        const asked = thread[index - 1];
        replace([...thread.slice(0, index - 1), ...thread.slice(index + 1)]);
        void send(asked.text, {requestId: asked.id, call: asked.call, ...reportOptions(asked)});
    }, [threadKey, replace, send]);

    /**
     * The reader chose "Continue with credits": every message pays one credit
     * until the allowance resets, and the message the limit refused is sent
     * again (same id) so they do not have to retype it.
     */
    const continueWithCredits = useCallback(() => {
        const until = nextUtcMidnight();
        payingUntilRef.current = until;
        setPayingUntil(until);
        writePayingUntil(until);
        setQuota((current) => ({...current, reached: false, paying: true}));
        const thread = askSessionStore.messages(threadKey);
        const last = thread[thread.length - 1];
        if (last && last.role === "assistant" && last.status === "failed") retry(last.id);
    }, [threadKey, retry]);

    /** Drops a finished answer and asks again, so the thread keeps its shape. */
    const regenerate = useCallback((messageId: string) => {
        const thread = askSessionStore.messages(threadKey);
        const index = thread.findIndex((message) => message.id === messageId);
        if (index <= 0 || thread[index - 1].role !== "user") return;
        const asked = thread[index - 1];
        replace([...thread.slice(0, index - 1), ...thread.slice(index + 1)]);
        void send(asked.text, reportOptions(asked));
    }, [threadKey, replace, send]);

    const clear = useCallback(() => {
        stop();
        askSessionStore.clear(threadKey);
        // A new conversation opens on a new greeting.
        greetedThreads.delete(threadKey);
        setGreetingState("idle");
    }, [stop, threadKey]);

    /** Changes one message in place: a check-in answered, say. */
    const updateMessage = useCallback((messageId: string, patch: Partial<AskMessage>) => {
        const thread = askSessionStore.messages(threadKey);
        const index = thread.findIndex((message) => message.id === messageId);
        if (index < 0) return;
        const next = [...thread];
        next[index] = {...next[index], ...patch};
        replace(next);
    }, [threadKey, replace]);

    /** Rewrites the thread from what it holds now: the animal's own messages joining it. */
    const transformThread = useCallback((transform: (current: AskMessage[]) => AskMessage[]) => {
        const current = askSessionStore.messages(threadKey);
        const next = transform(current);
        if (next !== current) replace(next);
    }, [threadKey, replace]);

    const hasConversation = useMemo(
        () => messages.some((message) => message.role === "user"),
        [messages]
    );

    const paying = payingUntil !== null && payingUntil > Date.now();

    /**
     * CALL-FAST: a call opened, or heard the first word of a turn. The server looks up what that turn needs while they talk: no message is
     * taken, nothing lands in the thread, and a failure is silence.
     */
    const prepareCall = useCallback<CallPrepare>(async (wantsHum, signal) => {
        if (subject.ark || subject.scope !== "species") return null;
        const response = await fetch("/api/ask/stream", {
            method: "POST",
            headers: {"Content-Type": "application/json"},
            signal,
            body: JSON.stringify({
                action: "call_prepare",
                ...(wantsHum ? {wants_hum: true} : {}),
                locale,
                history: askConversationHistory(askSessionStore.messages(threadKey)),
                utc_offset_minutes: readerUtcOffset(),
                call: true,
                ...(callbacks.current.ownerChat ? arkGuidedWire(subject.captureId) : {}),
                ...turnVisuals(true),
                subject: {
                    scope: subject.scope,
                    slug: subject.slug,
                    name: subject.name,
                    captureId: subject.captureId,
                    hasReaderPhoto: subject.hasReaderPhoto,
                    title: subject.title,
                    summary: subject.summary,
                    path: subject.path,
                    trialContext: subject.trialContext,
                    trialKey: subject.trialKey
                }
            })
        });
        return response.ok ? await response.json() as CallPrepareReply : null;
    }, [threadKey, subject, locale, turnVisuals]);

    return {
        messages,
        prepareCall,
        hasConversation,
        isSending,
        quota: {...quota, paying},
        persona,
        greetingState,
        greet,
        send,
        stop,
        retry,
        regenerate,
        clear,
        continueWithCredits,
        updateMessage,
        transformThread
    };
}

const EMPTY_MESSAGES: AskMessage[] = [];
