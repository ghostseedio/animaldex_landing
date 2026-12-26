"use client";

/**
 * ARK-AWARE in the own-card chat (the apps' lane ARK-AWARE; client contract ~/AnimalDex-work/ark-aware/SPEC.md sections 1 and 2): what the
 * conversation gives the look (`ark-aware-host.tsx`) and what it does with chips.
 *
 *  - while the chat is on its owner's alive, aboard animal it registers a sink in `ark-aware-store.ts`: the host shows the animal's own line
 *    as an animal message here (kept in the thread, so the next turn's history has it) with its chips under it, and asks the chat its state
 *    (typing, speaking, a call, when the person last sent something);
 *  - a chip under a line or under a reply (`done.aware`: "which one?", "I'll lead you closer", a counter-offer) is carried out here: a
 *    message sent (with the animal they tapped), a Warmup started in the thread, a step accepted, "Do it anyway", "Not now";
 *  - a Warmup the animal offered by itself can be answered aloud: the words go to the server's `hear`, which says which choice they meant
 *    (nothing meant: the animal asks again);
 *  - a lesson line's chips ignored while the person says something else: the server is told ("skip", so it backs off).
 */

import {useCallback, useEffect, useMemo, useRef, useState} from "react";
import {awareResend, type AwareChip, type AwareLine} from "@/lib/ark-aware";
import {awareHear, awareKeep, awareSkip, awareTalk, runAwareChip} from "@/components/ark/ark-aware-actions";
import {awareNow, noteAwareTap, setAwareChat, takeAwarePendingAsk, type AwareChatSink} from "@/components/ark/ark-aware-store";
import {createAskMessage, type AskMessage} from "@/lib/ask-animaldex/thread";
import type {AwareSeenChoice} from "@/components/ask-animaldex/aware-chips-row";
import type {CallHear} from "@/components/ask-animaldex/voice-call/call-turns";
import {readCardLevel} from "@/lib/card-level-client";
import {arkTalkCollapsedNow} from "@/components/ark/ark-talk-bubbles";

type OpenWarmup = {messageId: string; prompt: string; choices: string[]} | null;

/** What a Warmup's answer brings on a call: the next question, or the result as the message that goes to the animal. */
export type WarmupNext = {question: true} | {result: string} | {problem: string} | null;

/** The longest a call waits to be told whether the words are an answer; then they are an ordinary message. */
const HEAR_WAIT_MS = 6_000;

/** A question with its choices, to be said. */
const aloudOf = (open: {prompt: string; choices: string[]}) => [open.prompt, ...open.choices]
    .map((line) => (/[.!?…。！？؟।]$/.test(line.trim()) ? line.trim() : `${line.trim()}.`)).join(" ");

export type UseAwareChatParams = {
    /** Their own plain chat with an alive, aboard animal (no visit, Trial, dead animal). */
    enabled: boolean;
    captureId: string | null;
    speciesProfileId: string | null;
    /** The Ark animal's id (where "lead me closer" starts guiding). */
    animalId: string | null;
    animalName: string;
    slug: string | null;
    messages: readonly AskMessage[];
    transformThread: (transform: (current: AskMessage[]) => AskMessage[]) => void;
    updateMessage: (id: string, patch: Partial<AskMessage>) => void;
    submit: (question: string, source: "form" | "chip" | "followup") => void;
    composer: string;
    dictationActive: boolean;
    onCall: boolean;
    /** The reply is on its way, typed out or heard. */
    animalBusy: boolean;
    /** Speaks a finished message when voice replies are on (never otherwise). */
    speak: (messageId: string, text: string) => void;
    stopSpeech: () => void;
    /** The Warmup, as the thread's own questions: false when it cannot start here. */
    startWarmup: () => boolean;
    /** The Warmup question waiting for an answer, if one is open. */
    openWarmup: OpenWarmup;
    /** `onCall`: the next question comes at once, and the result is handed back rather than sent. */
    answerWarmup: (messageId: string, choice: number, onCall?: boolean) => Promise<WarmupNext>;
    /** The question waiting for an answer at this very moment. */
    questionNow: () => OpenWarmup;
    /** Starts guiding the animal toward another (the Ark page's guide, else the Ark page opened on it). */
    guideTo: (animalId: string) => void;
};

/** The thread's own facts the host asks for, and the chip handlers the rows call. */
export function useAwareChat(params: UseAwareChatParams) {
    const ref = useRef(params);
    ref.current = params;
    const [celebration, setCelebration] = useState(0);
    // The Warmup the animal offered by itself is being run in this thread: answers said aloud go to `hear`; `again` is what it says when
    // the words were no answer.
    const aloud = useRef(false);
    const again = useRef<string | null>(null);

    const append = useCallback((text: string, aware?: AskMessage["aware"]) => {
        const message: AskMessage = {...createAskMessage("assistant", text), ...(aware ? {aware} : {})};
        ref.current.transformThread((current) => [...current, message]);
        return message;
    }, []);

    const sink = useMemo<AwareChatSink | null>(() => {
        if (!params.enabled || !params.captureId) return null;
        const captureId = params.captureId;
        return {
            captureId,
            animalId: params.animalId,
            speciesProfileId: params.speciesProfileId,
            animalName: params.animalName,
            slug: params.slug,
            // (SPEECH-BUBBLES: a chat tucked away under the Ark is not on screen: the line is the animal's bubble and a chip card then.)
            visible: () => document.visibilityState === "visible" && !ref.current.onCall && !arkTalkCollapsedNow(),
            voice: () => ref.current.onCall || ref.current.dictationActive,
            busy: () => ({typing: ref.current.composer.trim().length > 0 || ref.current.dictationActive, speaking: ref.current.animalBusy || ref.current.onCall}),
            lastInputAt: () => {
                const list = ref.current.messages;
                for (let i = list.length - 1; i >= 0; i -= 1) {
                    if (list[i].role === "user") return Date.parse(list[i].createdAt) || null;
                }
                return null;
            },
            append: (line: AwareLine) => {
                const message = append(line.text, {
                    chips: line.chips,
                    seenChoices: [],
                    line: {
                        id: line.id, topic: line.topic, ...(line.lesson ? {lesson: line.lesson.kind} : {}), ...(line.quizWords ? {quizWords: line.quizWords} : {}),
                        ...(line.insist ? {insist: line.insist} : {}), ...(line.window ? {window: line.window} : {})
                    }
                });
                awareTalk(ref.current.slug, ref.current.speciesProfileId, line.text);
                if (line.speak) ref.current.speak(message.id, line.text);
                // AWARE-FIX: an open peril's window. Unanswered when it closes (its chips still there, nothing sent since), its own choice runs
                // (the engine's) and it says so; answered, nothing more.
                const window_ = line.window;
                if (window_?.after) {
                    const after = window_.after;
                    window.setTimeout(() => {
                        const list = ref.current.messages;
                        const index = list.findIndex((m) => m.aware?.line?.id === line.id);
                        if (index < 0 || list.slice(index + 1).some((m) => m.role === "user")) return;
                        ref.current.transformThread((current) => current.map((m) => (m.aware?.line?.id === line.id ? {...m, aware: undefined} : m)));
                        append(after);
                        awareTalk(ref.current.slug, ref.current.speciesProfileId, after);
                    }, Math.max(0, window_.decideBy - Date.now()));
                }
            },
            send: (text, tapped) => {
                if (tapped) noteAwareTap(tapped);
                ref.current.submit(text, "chip");
            },
            warmup: () => {
                const started = ref.current.startWarmup();
                if (started) aloud.current = true;
                return started;
            },
            say: (text) => {
                append(text);
                awareTalk(ref.current.slug, ref.current.speciesProfileId, text);
            },
            celebrate: () => {
                setCelebration((n) => n + 1);
                void readCardLevel(captureId);
            },
            settle: (lineId) => ref.current.transformThread((current) => current.map((message) => (message.aware?.line?.id === lineId ? {...message, aware: undefined} : message)))
        };
        // The sink is the same object while this chat stays on this animal; its facts are read through `ref`.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [params.enabled, params.captureId, params.animalId, params.speciesProfileId, params.animalName, params.slug, append]);

    useEffect(() => {
        if (!sink) return undefined;
        setAwareChat(sink);
        // A chip tapped with no chat open waits for this chat: it is sent as the chat comes up.
        const pending = takeAwarePendingAsk([params.animalId]);
        let timer = 0;
        if (pending) {
            timer = window.setTimeout(() => {
                if (pending.tappedAnimalId) noteAwareTap(pending.tappedAnimalId);
                ref.current.submit(pending.text, "chip");
            }, 700);
        }
        return () => {
            window.clearTimeout(timer);
            if (awareNow().chat === sink) setAwareChat(null);
        };
    }, [sink, params.animalId]);

    // Typing over the animal's own line stops it at once.
    useEffect(() => {
        if (params.composer.trim().length > 0) params.stopSpeech();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [params.composer.trim().length > 0]);

    // The person said something else while a lesson's chips were still up: the server backs off that lesson ("skip"), the chips go.
    useEffect(() => {
        const list = params.messages;
        for (let i = list.length - 2; i >= 0; i -= 1) {
            const line = list[i].aware?.line;
            if (!line?.lesson) continue;
            if (list.slice(i + 1).some((message) => message.role === "user") && params.captureId) {
                void awareSkip(params.captureId, line.topic);
                params.updateMessage(list[i].id, {aware: undefined});
            }
            break;
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [params.messages.length]);

    const onChip = useCallback((message: AskMessage, chip: AwareChip) => {
        const p = ref.current;
        const row = message.aware;
        if (!p.captureId) return Promise.resolve();
        // (A skip, an insist or a lesson's chip goes; a send's is gone too: the reply is what comes next.)
        again.current = row?.line?.quizWords?.again ?? null;
        return runAwareChip({
            captureId: p.captureId,
            line: row?.line ? {id: row.line.id, topic: row.line.topic, ...(row.line.insist ? {insist: row.line.insist} : {})} : null,
            sink,
            say: (text) => sink?.say(text),
            done: () => p.updateMessage(message.id, {aware: undefined}),
            startQuiz: () => undefined,
            celebrate: () => sink?.celebrate(),
            openChat: (ask, tapped) => {
                if (tapped) noteAwareTap(tapped);
                p.submit(ask, "chip");
            },
            guideTo: p.guideTo
        }, chip);
    }, [sink]);
    const onChipRef = useRef(onChip);
    onChipRef.current = onChip;

    const onSeen = useCallback((message: AskMessage, choice: AwareSeenChoice) => {
        const p = ref.current;
        const last = awareResend(p.messages.map((m) => ({role: m.role, text: m.text})));
        p.updateMessage(message.id, {aware: undefined});
        if (!last) return;
        noteAwareTap(choice.tappedAnimalId);
        p.submit(last, "chip");
    }, []);

    /** What the person typed or dictated while an Aware Warmup question is open: true when it was taken as an answer (never sent as a message). */
    const hear = useCallback((said: string): boolean => {
        const p = ref.current;
        const open = p.openWarmup;
        if (!aloud.current || !open || !p.captureId || !said.trim()) return false;
        const captureId = p.captureId;
        // Their words stand in the thread like any other, and go with the question to their history.
        const words: AskMessage = createAskMessage("user", said.trim());
        p.transformThread((current) => [...current, words]);
        const kept = [
            {id: open.messageId, who: "animal" as const, text: open.prompt, at: p.messages.find((message) => message.id === open.messageId)?.createdAt},
            {id: words.id, who: "person" as const, text: words.text, at: words.createdAt}
        ];
        void awareHear(captureId, said, open.choices, open.prompt).then((pick) => {
            if (pick === null && again.current) {
                const line = append(again.current);
                awareTalk(ref.current.slug, ref.current.speciesProfileId, line.text);
                void awareKeep(captureId, [...kept, {id: line.id, who: "animal", text: line.text, at: line.createdAt}]);
                return;
            }
            void awareKeep(captureId, kept);
            if (pick === null) return;
            void ref.current.answerWarmup(open.messageId, pick);
        });
        return true;
    }, [append]);

    /**
     * The same on a call: an answer to the Warmup question that waits (whoever began it), or a yes or no to what the animal offered. Null:
     * no answer to anything, so an ordinary message.
     */
    const hearOnCall = useCallback<CallHear>(async (said, turn) => {
        const captureId = ref.current.captureId;
        const text = said.trim();
        if (!captureId || !text) return null;
        const pickOf = (choices: string[], question: string) => new Promise<number | null>((resolve) => {
            const timer = setTimeout(() => resolve(null), HEAR_WAIT_MS);
            void awareHear(captureId, text, choices, question).then((pick) => {
                clearTimeout(timer);
                resolve(pick);
            });
        });
        const words: AskMessage = createAskMessage("user", text, {joins: turn.joins});
        const wordsKept = {id: words.id, who: "person" as const, text: words.text, at: words.createdAt};

        const open = ref.current.questionNow();
        if (open) {
            const pick = await pickOf(open.choices, open.prompt);
            const askAgain = aloud.current ? again.current : null;
            if (!turn.alive() || (pick === null && !askAgain)) return null;
            turn.taken();
            ref.current.transformThread((current) => [...current, words]);
            const kept = [{id: open.messageId, who: "animal" as const, text: open.prompt, at: ref.current.messages.find((message) => message.id === open.messageId)?.createdAt}, wordsKept];
            if (pick === null) {
                const line = append(askAgain ?? "");
                void awareKeep(captureId, [...kept, {id: line.id, who: "animal", text: line.text, at: line.createdAt}]);
                return {say: line.text};
            }
            void awareKeep(captureId, kept);
            const next = await ref.current.answerWarmup(open.messageId, pick, true);
            if (!next) return {say: ""};
            if ("result" in next) return {send: next.result};
            if ("problem" in next) return next;
            const question = ref.current.questionNow();
            return {say: question ? aloudOf(question) : ""};
        }

        const newest = ref.current.messages[ref.current.messages.length - 1];
        const row = newest?.role === "assistant" && newest.status === "complete" ? newest.aware : undefined;
        const yes = row?.line?.lesson ? row.chips.find((chip) => chip.kind === "lesson") : undefined;
        const no = row?.chips.find((chip) => chip.kind === "skip");
        if (!newest || !row || !yes || !no) return null;
        const pick = await pickOf([yes.label, no.label], newest.text);
        if (!turn.alive() || pick === null) return null;
        if (pick === 0 && yes.kind === "lesson" && yes.lesson === "warmup") {
            again.current = row.line?.quizWords?.again ?? null;
            const started = ref.current.startWarmup();
            const question = started ? ref.current.questionNow() : null;
            if (question) {
                aloud.current = true;
                turn.taken();
                // Their yes stands before the question it brought.
                ref.current.transformThread((current) => current.flatMap((message) => (message.id === question.messageId ? [words, message]
                    : [message.id === newest.id ? {...message, aware: undefined} : message])));
                void awareKeep(captureId, [{id: newest.id, who: "animal", text: newest.text, at: newest.createdAt}, wordsKept]);
                return {say: aloudOf(question)};
            }
            ref.current.updateMessage(newest.id, {aware: undefined});
            return null;
        }
        // Accepted or put off as with a tap; the words themselves go to the animal, which answers them.
        await onChipRef.current(newest, pick === 0 ? yes : no);
        return null;
    }, [append]);

    // The Warmup is over (no question waits): what is said is chat again.
    const waiting = params.openWarmup !== null;
    useEffect(() => {
        if (!waiting) aloud.current = false;
    }, [waiting]);

    return {onChip, onSeen, hear, hearOnCall, celebration, celebrate: () => sink?.celebrate()};
}
