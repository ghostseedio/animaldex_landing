"use client";

/**
 * VOICE-PARITY (owner 2026-12-22): "can i complete trials and do training in voice to voice mode?" … "yes, and able to execute orders
 * in voicemode too and it should be able to return photos and videos etc like normal chat". As the apps' AnimalVoiceLiveCards: the
 * call screen's strip of cards beside the call, each with a plain 44 px close; the conversation never stops for one.
 *   - the Warmup: the question the animal is reading, its choices to tap (the fallback to saying it), the grade at the end;
 *   - the Trial the animal just set, or the one it saw them finish;
 *   - its Trials offer: "Make this my Trial" says it to the animal, which sets it as their step;
 *   - the Ark's cards (the order it took, with its live status, a replay) and every photo, view and film in the reply.
 * Loaded with the call screen (lazily), never with the Ark page's first JavaScript.
 */

import {useEffect, useState, useSyncExternalStore, type ReactNode} from "react";
import {AnimalChatBlockContext, AnimalChatSnapBlock, type AnimalChatBlockContextValue} from "@/components/ask-animaldex/animal-chat-blocks";
import ArkCardBlock from "@/components/ask-animaldex/ark-card-block";
import {decodeAskVisual, type AskSnapSpec} from "@/lib/ask-animaldex/visuals";
import {decodeArkCards} from "@/lib/ark-cards/decode";
import type {ArkCard} from "@/lib/ark-cards/types";
import {fillWords, type CompanionWords} from "@/lib/companion-bond";
import {stepDoneLabel, trialPickedMessage, warmupQuestionLabel} from "@/lib/your-step-words";
import {voiceWarmup, type VoiceWarmupState} from "@/lib/ask-animaldex/voice-warmup";

type TrialOffer = {title: string; body: string | null; frequency: string | null};

export type VoiceCallCard =
    | {id: string; kind: "set"; step: string}
    | {id: string; kind: "done"; step: string; xp: number; outcome: string | null}
    | {id: string; kind: "trials"; offer: TrialOffer}
    | {id: string; kind: "ark"; card: ArkCard}
    | {id: string; kind: "media"; spec: AskSnapSpec};

function blocks(reply: string, language: string): string[] {
    const out: string[] = [];
    const opener = "```" + language;
    let from = 0;
    for (;;) {
        const start = reply.indexOf(opener, from);
        if (start < 0) break;
        const body = start + opener.length;
        const end = reply.indexOf("```", body);
        if (end < 0) break;
        out.push(reply.slice(body, end).trim());
        from = end + 3;
    }
    return out;
}

const text = (raw: unknown): string | null => (typeof raw === "string" && raw.trim() ? raw.trim() : null);

/** The cards one finished turn brings: its step, its Trials offer, its Ark cards, its pictures. Pure. */
export function voiceCallCards(reply: string, done: Record<string, unknown> | null): VoiceCallCard[] {
    const out: VoiceCallCard[] = [];
    const companion = done?.companion && typeof done.companion === "object" ? done.companion as Record<string, unknown> : null;
    const set = companion?.trial_set && typeof companion.trial_set === "object" ? companion.trial_set as Record<string, unknown> : null;
    const finished = companion?.trial_done && typeof companion.trial_done === "object" ? companion.trial_done as Record<string, unknown> : null;
    const setStep = text(set?.step);
    if (setStep) out.push({id: `set-${text(set?.id) ?? setStep}`, kind: "set", step: setStep});
    const doneStep = text(finished?.step);
    if (doneStep) {
        out.push({id: `done-${text(finished?.id) ?? doneStep}`, kind: "done", step: doneStep, xp: Number(finished?.xp) || 0, outcome: text(finished?.outcome)});
    }
    for (const payload of blocks(reply, "animaldex-card")) {
        try {
            const card = JSON.parse(payload) as Record<string, unknown>;
            const title = text(card.title);
            if (String(card.kind).toLowerCase() === "trial" && title) {
                out.push({id: `trials-${title}`, kind: "trials", offer: {title, body: text(card.body), frequency: text(card.frequency)}});
            }
        } catch {
            // A card that does not read is not drawn.
        }
    }
    for (const card of decodeArkCards(done?.cards)) out.push({id: `ark-${card.id}`, kind: "ark", card});
    for (const payload of blocks(reply, "animaldex-snap")) {
        const visual = decodeAskVisual("animaldex-snap", payload);
        if (visual?.kind === "snap") out.push({id: `media-${visual.spec.snap ?? visual.spec.request ?? ""}${visual.spec.kind ?? ""}`, kind: "media", spec: visual.spec});
    }
    return out;
}

/** The deck: a finished turn's cards go on top (one of each id), a closed one stays closed for this call. */
export function useVoiceCallDeck(finished: {reply: string; done: Record<string, unknown> | null} | null, withMedia: boolean) {
    const [cards, setCards] = useState<VoiceCallCard[]>([]);
    const [closed, setClosed] = useState<Set<string>>(() => new Set());
    useEffect(() => {
        if (!finished) return;
        const fresh = voiceCallCards(finished.reply, finished.done).filter((card) => withMedia || (card.kind !== "media" && card.kind !== "ark"));
        setCards((now) => {
            const added = fresh.filter((card) => !closed.has(card.id) && !now.some((have) => have.id === card.id));
            return added.length ? [...added, ...now].slice(0, 6) : now;
        });
        // (Only a new turn adds cards.)
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [finished]);
    const close = (id: string) => {
        setClosed((now) => new Set(now).add(id));
        setCards((now) => now.filter((card) => card.id !== id));
    };
    return {cards, close};
}

export default function VoiceCallCards({finished, animalName, words, context, busy, closeLabel, say}: {
    finished: {reply: string; done: Record<string, unknown> | null} | null;
    animalName: string;
    /** The chat's companion words (the reader's language); without them no step or Warmup card is drawn. */
    words: CompanionWords | null;
    context: AnimalChatBlockContextValue | null;
    /** The call is waiting on the animal: a choice can't be sent now. */
    busy: boolean;
    closeLabel: string;
    /** Says words as the person's turn (a tapped choice, "Make this my Trial"). */
    say: (words: string) => void;
}) {
    const warmup = useSyncExternalStore(voiceWarmup.subscribe, voiceWarmup.snapshot, () => null);
    const {cards, close} = useVoiceCallDeck(finished, context !== null);
    // The call ended: no Warmup runs.
    useEffect(() => () => voiceWarmup.end(), []);
    if (!words || (!warmup && cards.length === 0)) return null;
    return (
        <div className="flex w-full shrink-0 snap-x snap-mandatory gap-2.5 overflow-x-auto px-4 pb-1 pt-3" data-testid="voice-call-cards">
            {warmup ? (
                <CardFrame closeLabel={closeLabel} onClose={() => voiceWarmup.end()}>
                    <WarmupCard state={warmup} animalName={animalName} words={words} busy={busy} say={say} />
                </CardFrame>
            ) : null}
            {cards.map((card) => (
                <CardFrame key={card.id} closeLabel={closeLabel} onClose={() => close(card.id)}>
                    {card.kind === "set" ? (
                        <StepCard eyebrow={fillWords(words.journey.step.eyebrow, {name: animalName})} step={card.step} chip={null} />
                    ) : card.kind === "done" ? (
                        <StepCard
                            eyebrow={fillWords(words.journey.step.eyebrow, {name: animalName})}
                            step={card.step}
                            chip={stepDoneLabel(card.xp, words, card.outcome as Parameters<typeof stepDoneLabel>[2])}
                        />
                    ) : card.kind === "trials" ? (
                        <div className="flex w-[240px] flex-col gap-2">
                            <p className="text-[11px] font-bold uppercase tracking-[0.07em] text-lime-300">{card.offer.title}</p>
                            {card.offer.body ? <p className="text-[13px] leading-snug text-white/70">{card.offer.body}</p> : null}
                            <button
                                type="button"
                                disabled={busy}
                                onClick={() => say(trialPickedMessage(card.offer.frequency, words) ?? card.offer.title)}
                                className="min-h-[44px] rounded-full bg-[#A7F432] px-4 text-[14px] font-bold text-black disabled:opacity-50"
                                data-testid="voice-call-make-trial"
                            >
                                {words.journey.trial.makeStep}
                            </button>
                        </div>
                    ) : card.kind === "ark" && context ? (
                        <div className="w-[280px]">
                            <AnimalChatBlockContext.Provider value={context}>
                                <ArkCardBlock card={card.card} />
                            </AnimalChatBlockContext.Provider>
                        </div>
                    ) : card.kind === "media" && context ? (
                        <AnimalChatBlockContext.Provider value={context}>
                            <AnimalChatSnapBlock spec={card.spec} compactWidth={168} soundAllowed={false} />
                        </AnimalChatBlockContext.Provider>
                    ) : null}
                </CardFrame>
            ))}
        </div>
    );
}

/** A card's surface and a plain 44 px close at its corner (VOICE-LIVE's pattern: it always works). */
function CardFrame({closeLabel, onClose, children}: {closeLabel: string; onClose: () => void; children: ReactNode}) {
    return (
        <div className="relative shrink-0 snap-start pr-2 pt-2">
            <div className="max-h-[38vh] overflow-y-auto overscroll-contain border border-white/10 bg-black/55 p-2.5 shadow-[0_8px_18px_rgba(0,0,0,0.35)] backdrop-blur-md" style={{borderRadius: "var(--r-inline)"}}>
                {children}
            </div>
            <button
                type="button"
                onClick={onClose}
                aria-label={closeLabel}
                title={closeLabel}
                className="absolute -right-2.5 -top-2.5 grid h-11 w-11 place-items-center"
                data-testid="voice-call-card-close"
            >
                <span className="grid h-7 w-7 place-items-center rounded-full bg-black/65 text-white">
                    <svg viewBox="0 0 24 24" className="h-[11px] w-[11px]" fill="none" stroke="currentColor" strokeWidth={3} strokeLinecap="round" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18" /></svg>
                </span>
            </button>
        </div>
    );
}

function StepCard({eyebrow, step, chip}: {eyebrow: string; step: string; chip: string | null}) {
    return (
        <div className="flex w-[240px] flex-col gap-2" data-testid="voice-call-step">
            <p className="text-[11px] font-bold uppercase tracking-[0.07em] text-lime-300">{eyebrow}</p>
            <p className="text-[15px] font-semibold leading-snug text-white">{step}</p>
            {chip ? <p className="text-[12px] font-bold text-lime-300">{chip}</p> : null}
        </div>
    );
}

function WarmupCard({state, animalName, words, busy, say}: {
    state: VoiceWarmupState;
    animalName: string;
    words: CompanionWords;
    busy: boolean;
    say: (words: string) => void;
}) {
    if (state.state === "asking") {
        return (
            <div className="flex w-[260px] flex-col gap-2">
                <p className="text-[11px] font-bold uppercase tracking-[0.07em] text-lime-300">{warmupQuestionLabel(state.index + 1, state.total, words)}</p>
                <p className="text-[15px] font-semibold leading-snug text-white">{state.question.prompt}</p>
                {state.question.choices.map((choice, index) => (
                    <button
                        key={index}
                        type="button"
                        disabled={busy}
                        onClick={() => {
                            voiceWarmup.pick(index);
                            say(choice);
                        }}
                        className="min-h-[44px] border border-white/15 bg-white/[0.06] px-3 py-2 text-left text-[14px] text-white transition-colors hover:bg-white/10 disabled:opacity-50"
                        style={{borderRadius: "var(--r-inline)"}}
                        data-testid={`voice-warmup-choice-${index}`}
                    >
                        {index + 1}. {choice}
                    </button>
                ))}
            </div>
        );
    }
    if (state.state === "done") {
        const line = state.passed
            ? state.rewardXP > 0 ? `${words.journey.warmup.passed} · ${fillWords(words.journey.done.xp, {xp: state.rewardXP})}` : words.journey.warmup.passed
            : fillWords(words.journey.warmup.missed, {name: animalName});
        return (
            <div className="flex w-[240px] flex-col gap-2" data-testid="voice-warmup-result">
                <p className="text-[11px] font-bold uppercase tracking-[0.07em] text-lime-300">{words.journey.warmup.title}</p>
                <p className={`text-[13px] font-bold ${state.passed ? "text-lime-300" : "text-white"}`}>{line}</p>
            </div>
        );
    }
    return null;
}
