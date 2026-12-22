"use client";

/**
 * ARK-AWARE's look (the apps' lane ARK-AWARE; client contract ~/AnimalDex-work/ark-aware/SPEC.md section 1; web = iOS 1:1).
 *
 * While the person is present with their OWN animal (the Ark focused on it, guide mode, a voice call, its chat open and foregrounded) this
 * asks the server's `ark-aware` for a line once when presence starts and then after each answer's `next_s` (20-45 s, never under 15), and
 * shows what comes back: in the chat as the animal's own message with its chips (`use-aware-chat.ts`), else as the animal's speech bubble
 * (the talk events the bubbles read) with a compact card of the line and its chips over the scene. The server decides everything (what is
 * worth saying, the daily caps, the words, the chips); off for a person it answers `{ok:false}` and this draws nothing and stops until the
 * screen is opened again. Never in the background, never for another person's animal, never when the page is hidden.
 *
 * Mounted by the site's chat surface only while the person has an own-card chat open or is on the Ark with animals of their own
 * (`useAwareActive`), so the Ark's page never carries it: which animal is in focus is read from the scene itself (its `selection`, the
 * reader's own animals) and how it is guided from GUIDE-MERGE's state (`lib/ark-guide.ts`), not told by the page.
 */

import {useCallback, useEffect, useMemo, useRef, useState} from "react";
import {createPortal} from "react-dom";
import {useRouter} from "next/navigation";
import {useAskAnimalDex} from "@/components/ask-animaldex/ask-animaldex-provider";
import AwareChipsRow from "@/components/ask-animaldex/aware-chips-row";
import AwareSparkle from "@/components/ask-animaldex/aware-sparkle";
import {awareNow, awareReleaseInput, noteAwareTap, setAwareFocus, setAwareGuide, setAwarePendingAsk, useAwareState, type AwareChatSink, type AwareFocus, type AwareSceneSource} from "@/components/ark/ark-aware-store";
import {awareTalk, postAware, runAwareChip, type AwareChipContext} from "@/components/ark/ark-aware-actions";
import {arkTalkTargetOf, openArkTalk, useArkTalkStage} from "@/components/ark/ark-talk-store";
import {useCompanionCards} from "@/components/companions/use-companions";
import {
    type AwareLine,
    type AwareSources,
    awareLookBody,
    awareMayLook,
    awareModeOf,
    AWARE_DEFAULT_GAP_S,
    awareNextDelayMs,
    awareQuizDone,
    decodeAwareLook
} from "@/lib/ark-aware";
import {guideProbe, trackStep, type AwareTrack} from "@/lib/ark-aware-view";
import {decodeArkCaptureLives, type ArkCaptureLife} from "@/lib/ark-capture-lives";
import {arkOwnCandidates, arkOwnCard, arkOwnNeedsLives} from "@/lib/ark-own-chat";
import {addCardXp, readCardLevel} from "@/lib/card-level-client";
import {decodeSpeciesTraining, type SpeciesTraining} from "@/lib/species-training";
import {submitSpeciesTraining} from "@/components/animal-detail/species-training/use-species-training";
import {requestArkGuide, useArkGuide} from "@/lib/ark-guide";
import {getLocalePath} from "@/lib/site";

/** How long a line's card stays over the scene before it goes by itself (a lesson's, longer: it asks something). */
const STRIP_MS = 40_000;
const STRIP_LESSON_MS = 75_000;
/** The look is tried again this soon when presence holds but nothing could be asked yet (page hidden, chat in the way). */
const RETRY_MS = 5_000;

const POLL_MS = 1500;

/**
 * The person's own animal the Ark is focused on (selected), read from the scene itself: its `selection` and the reader's own animals
 * (`practiceRoster`). A tap on another animal while their own chat is open is remembered for the chat's next message (`tapped_animal_id`).
 * Guiding (GUIDE-MERGE's state, `lib/ark-guide.ts`) names its own animal, which is the focus whether or not the card is selected.
 */
function useSceneFocus(guidedId: string | null): string | null {
    const stage = useArkTalkStage();
    const [selectedOwn, setSelectedOwn] = useState<string | null>(null);
    const lastTap = useRef<string | null>(null);
    useEffect(() => {
        if (!stage) {
            setSelectedOwn(null);
            return undefined;
        }
        const read = () => {
            if (document.visibilityState !== "visible") return;
            const scene = stage.scene();
            const id = scene?.selection?.().selected ?? null;
            const own = id !== null && (scene?.practiceRoster?.() ?? []).some((animal) => animal.id === id);
            if (id && !own && id !== lastTap.current && awareNow().chat) noteAwareTap(id);
            lastTap.current = id && !own ? id : null;
            setSelectedOwn(own ? id : null);
        };
        read();
        const timer = window.setInterval(read, POLL_MS);
        return () => window.clearInterval(timer);
    }, [stage]);
    return guidedId ?? selectedOwn;
}

/** The card (capture) of that animal: the person's cards of its kind, then which of them holds it (the same find the chat's own panel makes). */
function useFocusCard(animalId: string | null): {captureId: string; speciesProfileId: string; name: string; slug: string | null} | null {
    const {cards, didLoad} = useCompanionCards(Boolean(animalId));
    const candidates = useMemo(() => arkOwnCandidates(cards, null), [cards]);
    const [lives, setLives] = useState<{key: string; lives: Record<string, ArkCaptureLife> | null} | null>(null);
    const needsLives = Boolean(animalId) && didLoad && arkOwnNeedsLives(candidates);
    const livesKey = `${animalId ?? ""}|${candidates.cards.map((card) => card.captureId).join(",")}`;
    useEffect(() => {
        if (!needsLives) return undefined;
        let gone = false;
        const ids = candidates.cards.map((card) => card.captureId);
        fetch(`/api/app/ark/lives?captures=${ids.map(encodeURIComponent).join(",")}`, {credentials: "same-origin", cache: "no-store", headers: {Accept: "application/json"}})
            .then((response) => (response.ok ? response.json() as Promise<{lives?: unknown}> : null))
            .then((body) => {
                if (!gone) setLives({key: livesKey, lives: body ? decodeArkCaptureLives(body.lives, ids) : null});
            })
            .catch(() => {
                if (!gone) setLives({key: livesKey, lives: null});
            });
        return () => {
            gone = true;
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [needsLives, livesKey]);
    return useMemo(() => {
        if (!animalId || !didLoad || (needsLives && lives?.key !== livesKey)) return null;
        const card = arkOwnCard(candidates, animalId, needsLives ? lives?.lives ?? null : null);
        return card ? {captureId: card.captureId, speciesProfileId: card.speciesProfileId, name: card.nickname ?? card.animal, slug: card.slug} : null;
    }, [animalId, didLoad, needsLives, lives, livesKey, candidates]);
}

type Quiz =
    | {phase: "loading"; speciesProfileId: string}
    | {phase: "asking"; speciesProfileId: string; training: SpeciesTraining; index: number; answers: number[]}
    | {phase: "said"; text: string};

type Strip = {line: AwareLine; captureId: string; chipsGone: boolean; said: string | null};

export default function ArkAwareHost() {
    const state = useAwareState();
    const {locale} = useAskAnimalDex();
    const router = useRouter();
    const stage = useArkTalkStage();
    const guide = useArkGuide();
    const guidedOwn = guide?.own ? guide : null;
    const focusId = useSceneFocus(guidedOwn?.animalId ?? null);
    const focusCard = useFocusCard(focusId);
    // The Ark's focus and how it is guided, as the look and the chat's chips read them (the store holds them for the chat's request).
    const focus = useMemo<AwareFocus | null>(() => (focusId && focusCard && stage
        ? {animalId: focusId, name: focusCard.name, modelSlug: focusCard.slug, speciesProfileIds: [focusCard.speciesProfileId], scene: stage.scene as AwareSceneSource}
        : null), [focusId, focusCard, stage]);
    // How it is guided (live, practice or the escape), from when; the web's "Slow down" / "Turn back" let the held keys go.
    const guideMode = guidedOwn && focus && guidedOwn.animalId === focus.animalId ? guidedOwn.mode : null;
    useEffect(() => {
        setAwareGuide(guideMode ? {mode: guideMode, since: Date.now(), ...(guideMode !== "practice" ? {slow: awareReleaseInput, turnBack: awareReleaseInput} : {})} : null);
    }, [guideMode, Boolean(focus)]); // eslint-disable-line react-hooks/exhaustive-deps
    useEffect(() => {
        setAwareFocus(focus);
        return () => setAwareFocus(null);
    }, [focus]);
    const focusRef = useRef(focus);
    focusRef.current = focus;
    const [strip, setStrip] = useState<Strip | null>(null);
    const [quiz, setQuiz] = useState<Quiz | null>(null);
    const [spark, setSpark] = useState(0);
    const timers = useRef<number[]>([]);
    useEffect(() => () => timers.current.forEach((timer) => window.clearTimeout(timer)), []);
    const later = useCallback((fn: () => void, ms: number) => {
        timers.current.push(window.setTimeout(fn, ms));
    }, []);

    const stateRef = useRef(state);
    stateRef.current = state;
    const cardRef = useRef(focusCard);
    cardRef.current = focusCard;
    const stripRef = useRef(strip);
    stripRef.current = strip;
    const quizRef = useRef(quiz);
    quizRef.current = quiz;

    // ---- who it is about now (read fresh at every look: the chat's own facts are functions)
    const subjectNow = useCallback((): {captureId: string; sources: AwareSources; animalName: string; slug: string | null; speciesProfileId: string | null; sink: AwareChatSink | null} | null => {
        const now = stateRef.current;
        const chat = now.chat;
        const chatting = Boolean(chat && chat.visible());
        const voice = Boolean(chat && chat.voice());
        const focus = focusRef.current;
        const guiding = Boolean(now.guide && focus);
        const viewing = Boolean(focus);
        const sources: AwareSources = {viewing, guiding, voice, chatting};
        if (!awareModeOf(sources)) return null;
        // The chat's animal when the person is in its chat; else the animal in focus.
        if (chat && (chatting || voice)) return {captureId: chat.captureId, sources, animalName: chat.animalName, slug: chat.slug, speciesProfileId: chat.speciesProfileId, sink: chat};
        const card = cardRef.current;
        if (focus && card) {
            return {captureId: card.captureId, sources, animalName: focus.name, slug: focus.modelSlug, speciesProfileId: card.speciesProfileId, sink: chat && chat.captureId === card.captureId ? chat : null};
        }
        return null;
    }, []);

    // ---- presence starts and ends: one look at once, then each `next_s`
    const present = Boolean(focus || state.chat);
    const trackRef = useRef<AwareTrack>([]);
    const startedAt = useRef<number>(0);
    useEffect(() => {
        if (!present) return undefined;
        let cancelled = false;
        let stopped = false;
        let timer = 0;
        let lastAt: number | null = null;
        let failures = 0;
        startedAt.current = Date.now();
        const schedule = (ms: number) => {
            if (!cancelled && !stopped) timer = window.setTimeout(() => void look(), ms);
        };
        const look = async () => {
            if (cancelled || stopped) return;
            const subject = subjectNow();
            const mode = subject ? awareModeOf(subject.sources) : null;
            const now = Date.now();
            if (!subject || !mode || !awareMayLook({mode, visible: document.visibilityState === "visible", lastAt, now, stopped})) {
                schedule(RETRY_MS);
                return;
            }
            lastAt = now;
            const chat = subject.sink;
            const busy = chat?.busy() ?? {typing: false, speaking: false};
            const lastInput = chat?.lastInputAt() ?? null;
            const guideState = stateRef.current.guide;
            const focus = focusRef.current;
            const scene = focus?.scene() ?? null;
            const guide = mode === "guiding" && guideState && focus
                ? {mode: guideState.mode, since_s: Math.max(0, Math.round((now - guideState.since) / 1000)), ...guideProbe(scene, focus.animalId, trackRef.current)}
                : null;
            const body = awareLookBody({
                captureId: subject.captureId,
                presence: {mode, typing: busy.typing, speaking: busy.speaking, since_input_s: (now - (lastInput ?? startedAt.current)) / 1000},
                guide
            });
            const raw = await postAware(body);
            if (cancelled) return;
            // A network or server trouble (nothing came back): again a little later, three times at most in a row.
            if (raw === null) {
                failures += 1;
                if (failures >= 3) stopped = true;
                else schedule(awareNextDelayMs(AWARE_DEFAULT_GAP_S));
                return;
            }
            failures = 0;
            const answer = decodeAwareLook(raw);
            // Off for this person (or not signed in, or the function is not there yet): nothing is drawn until the screen is opened again.
            if (!answer.ok) {
                stopped = true;
                return;
            }
            if (answer.line) show(answer.line, subject);
            schedule(awareNextDelayMs(answer.nextS));
        };
        void look();
        return () => {
            cancelled = true;
            window.clearTimeout(timer);
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [present, subjectNow]);

    // ---- while guiding: where it has been (about once a second), for how it moves and what it heads at
    const guiding = Boolean(state.guide && focus);
    useEffect(() => {
        if (!guiding) {
            trackRef.current = [];
            return undefined;
        }
        const timer = window.setInterval(() => {
            const here = focusRef.current;
            const at = here?.scene()?.locate?.(here.animalId);
            if (at) trackRef.current = trackStep(trackRef.current, {t: Date.now(), x: at.x, z: at.z});
        }, 1000);
        return () => window.clearInterval(timer);
    }, [guiding]);

    // ---- showing a line
    const show = useCallback((line: AwareLine, subject: NonNullable<ReturnType<typeof subjectNow>>) => {
        // A gentle haptic on phones for a big one; nothing else changes for big.
        if (line.big) try { window.navigator.vibrate?.(12); } catch { /* none */ }
        const chat = subject.sink;
        if (chat && chat.visible()) {
            chat.append(line);
            return;
        }
        setQuiz(null);
        setStrip({line, captureId: subject.captureId, chipsGone: false, said: null});
        awareTalk(subject.slug, subject.speciesProfileId, line.text, focusRef.current);
        const hide = line.lesson ? STRIP_LESSON_MS : STRIP_MS;
        // AWARE-FIX: an open peril's window: the strip stays until it closes; unanswered then, it says what it chose by itself.
        const windowMs = line.window ? Math.max(0, line.window.decideBy - Date.now()) : 0;
        const after = line.window?.after ?? null;
        if (line.window && after) {
            later(() => {
                if (stripRef.current?.line.id === line.id && !stripRef.current.chipsGone) {
                    setStrip((current) => (current && current.line.id === line.id ? {...current, said: after, chipsGone: true} : current));
                    const here = focusRef.current;
                    awareTalk(here?.modelSlug ?? subject.slug, subject.speciesProfileId, after, here);
                }
            }, windowMs);
        }
        later(() => setStrip((current) => (current && current.line.id === line.id ? null : current)), Math.max(hide, windowMs + 8000));
    }, [later]);

    // ---- the chips
    const celebrate = useCallback((captureId: string) => {
        setSpark((n) => n + 1);
        void readCardLevel(captureId);
    }, []);
    const sayInStrip = useCallback((text: string) => {
        setStrip((current) => (current ? {...current, said: text, chipsGone: true} : current));
        const here = focusRef.current;
        if (stripRef.current) awareTalk(here?.modelSlug ?? stateRef.current.chat?.slug ?? null, null, text, here);
    }, []);
    const startQuiz = useCallback(async (speciesProfileId: string) => {
        setQuiz({phase: "loading", speciesProfileId});
        try {
            const response = await fetch(`/api/app/species-training?speciesProfileId=${encodeURIComponent(speciesProfileId)}`, {headers: {Accept: "application/json"}, cache: "no-store"});
            const payload = response.ok ? await response.json() as {training?: unknown} : null;
            const training = decodeSpeciesTraining(payload?.training);
            if (!training || !training.available || !training.unlocked || training.completed || training.questions.length === 0) {
                setQuiz(null);
                return;
            }
            setQuiz({phase: "asking", speciesProfileId, training, index: 0, answers: []});
        } catch {
            setQuiz(null);
        }
    }, []);
    const answerQuiz = useCallback(async (choice: number) => {
        const current = quiz;
        const s = stripRef.current;
        if (!current || current.phase !== "asking" || !s) return;
        const answers = [...current.answers, choice];
        if (answers.length < current.training.questions.length) {
            setQuiz({...current, answers, index: current.index + 1});
            return;
        }
        setQuiz({phase: "said", text: "…"});
        const outcome = await submitSpeciesTraining(current.speciesProfileId, answers);
        const words = s.line.quizWords;
        if (!outcome.ok || !words) {
            setQuiz(null);
            return;
        }
        // Each answer's word in order, then the pass.
        const lines = outcome.result.correct.map((ok) => (ok ? words.right : words.wrong));
        if (outcome.result.passed) lines.push(awareQuizDone(words, outcome.result.rewardXP));
        lines.forEach((text, index) => later(() => setQuiz({phase: "said", text}), index * 1400));
        later(() => {
            setQuiz(null);
            setStrip((currentStrip) => (currentStrip && currentStrip.line.id === s.line.id ? null : currentStrip));
        }, lines.length * 1400 + 600);
        if (outcome.result.passed) {
            if (outcome.result.rewardXP > 0) addCardXp(s.captureId, outcome.result.rewardXP);
            celebrate(s.captureId);
        }
    }, [quiz, later, celebrate]);

    const chipContext = useCallback((s: Strip): AwareChipContext => ({
        captureId: s.captureId,
        line: {id: s.line.id, topic: s.line.topic, ...(s.line.insist ? {insist: s.line.insist} : {})},
        sink: stateRef.current.chat && stateRef.current.chat.captureId === s.captureId ? stateRef.current.chat : null,
        say: sayInStrip,
        // The chips are used: they go, and the card with them a few seconds later (a Warmup in the strip keeps it).
        done: () => {
            setStrip((current) => (current && current.line.id === s.line.id ? {...current, chipsGone: true} : current));
            later(() => setStrip((current) => (current && current.line.id === s.line.id && !quizRef.current ? null : current)), 6000);
        },
        startQuiz: (speciesProfileId) => void startQuiz(speciesProfileId),
        celebrate: () => celebrate(s.captureId),
        openChat: (ask, tapped) => {
            const here = focusRef.current;
            if (tapped) noteAwareTap(tapped);
            if (!here) return;
            // (The chat that opens sends it as it comes up: `use-aware-chat.ts`.)
            setAwarePendingAsk({animalId: here.animalId, text: ask, tappedAnimalId: tapped ?? null});
            openArkTalk(arkTalkTargetOf({id: here.animalId, name: here.name, model_slug: here.modelSlug, mine: true, species_profile_id: here.speciesProfileIds[0] ?? null}));
        },
        guideTo: (animalId) => {
            const here = focusRef.current;
            if (!here) return;
            // (GUIDE-MERGE's ask to the Ark's page: it starts guiding this animal; no Ark page listening: the Ark opened on it, guiding.)
            if (!requestArkGuide({kind: "start", animalId: here.animalId})) router.push(`${getLocalePath(locale, "/ark")}?focus=${encodeURIComponent(here.animalId)}&guide=1`);
        }
    }), [sayInStrip, startQuiz, celebrate, later, router, locale]);

    if (!strip || typeof document === "undefined") return null;
    const s = strip;
    const frame = document.fullscreenElement ?? document.body;
    const name = focus?.name ?? state.chat?.animalName ?? "";
    return createPortal(
        <div className="pointer-events-none fixed inset-x-0 bottom-[calc(8.5rem+env(safe-area-inset-bottom))] z-[58] flex justify-center px-3" data-testid="ark-aware-strip" role="status" aria-live="polite">
            <div className="pointer-events-auto relative w-full max-w-[420px] rounded-2xl border border-white/[0.14] bg-canvas-950/90 px-3.5 py-3 text-white shadow-[0_10px_30px_rgba(0,0,0,0.45)] backdrop-blur">
                {name ? <p className="mb-1 text-[11px] font-bold uppercase tracking-wide text-primary-300">{name}</p> : null}
                {quiz?.phase === "asking" ? (
                    <>
                        <p className="text-[14px] leading-5" data-testid="ark-aware-question">{quiz.training.questions[quiz.index]?.prompt}</p>
                        <div className="mt-2 flex flex-wrap gap-2">
                            {quiz.training.questions[quiz.index]?.choices.map((choice, index) => (
                                <button key={`${quiz.index}-${index}`} type="button" onClick={() => void answerQuiz(index)}
                                    className="inline-flex min-h-8 max-w-full items-center rounded-full border border-white/10 bg-white/[0.06] px-[11px] text-left text-[12px] font-semibold leading-4 hover:border-primary-300/40 hover:bg-white/10">
                                    <span className="min-w-0 break-words">{choice}</span>
                                </button>
                            ))}
                        </div>
                    </>
                ) : quiz?.phase === "said" ? (
                    <p className="text-[14px] leading-5" data-testid="ark-aware-said">{quiz.text}</p>
                ) : (
                    <>
                        <p className="text-[14px] leading-5" data-testid="ark-aware-line">{s.said ?? s.line.text}</p>
                        {!s.chipsGone && s.line.chips.length > 0 && quiz?.phase !== "loading" ? (
                            <div className="mt-2">
                                <AwareChipsRow
                                    chips={s.line.chips}
                                    window={s.line.window ?? null}
                                    onChip={(chip) => {
                                        if (chip.kind === "skip") setStrip(null);
                                        void runAwareChip(chipContext(s), chip);
                                    }}
                                />
                            </div>
                        ) : null}
                    </>
                )}
                {spark > 0 ? <AwareSparkle key={spark} /> : null}
            </div>
        </div>,
        frame
    );
}
