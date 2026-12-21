"use client";

/**
 * GUIDE-MERGE (owner 2026-12-19; ~/AnimalDex-work/guide-merge/SPEC.md): ONE "Guide {name}" button where Control, Steer, Steer
 * (practice), the Practice launcher, Practise it and Guide it live were. Everything guiding does on the Ark's page lives here, loaded
 * once the Ark is up, so none of it is in the page's first JavaScript (`ark-page-weight.test.ts`):
 *
 * - `start(animal)`: its owner's live guiding on the shared Ark (player control: the ticket, then the scene's session; the escape in a
 *   peril), else a practice run where practice is offered (the practice panel's ask).
 * - The bar (`ark-guide-bar.tsx`): the "Practice · doesn't count" toggle (the same animal, live <-> practice), practising its lesson
 *   inside practice, Stop guiding, an order's wait.
 * - Seamless talk: the chat's `guided` (`lib/ark-guide.ts`), and the open chat stepping aside while guiding (SPEECH-BUBBLES'
 *   `setArkTalkCollapsed`: the words go over the animal's head).
 * - A typed order of the guided animal (its card in the chat): the live session ends so the room can act it, then guiding resumes.
 * - `?focus=<own animal>&guide=1` (the peril card's "Guide {name}"): its animal in danger, guided at once when the room offers it.
 */

import React, {Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState} from "react";
import {arkTalkNow, arkTalkTargetOf, openArkTalk} from "@/components/ark/ark-talk-store";
import {arkTalkCollapsedNow, setArkTalkCollapsed} from "@/components/ark/ark-talk-bubbles";
import {arkGuideDanger, onArkGuideRequest, setArkGuide, setArkGuideDanger, setArkGuideWaiting, type ArkGuideMode, type ArkGuideRequest} from "@/lib/ark-guide";
import {ARK_STEER_AWAY_EVENT} from "@/ark-scene/control/steer-chrome";
import type {ArkControlNote} from "@/ark-scene/control/scene-live";
import type {ArkAnimal, ArkSceneHandle, ArkSnapshot} from "@/ark-scene/types";
import type {ArkStepSkill} from "@/lib/ark-life";
import {arkIslandOf, arkTwoIslands} from "@/lib/ark-islands";
import {controlLine, offersControl, type ArkLiveConfig} from "@/lib/ark-live-config";
import {liveRefusalFallback} from "@/lib/ark-guide-refusal";
import type {ArkWords} from "@/lib/ark-words";

const ArkGuideBar = lazy(() => import("@/components/ark/ark-guide-bar"));

/** How long guiding waits for a typed order to be acted before it resumes anyway (ms). */
export const GUIDE_ORDER_WAIT_MS = 180_000;

/** What the page calls: start guiding from its card; on a session's end, whether that end was guiding's own (no "ended" line then). */
export type ArkGuideApi = {
    start: (animal: ArkAnimal, options?: {skill?: ArkStepSkill | null}) => void;
    ended: (note: Extract<ArkControlNote, {kind: "ended"}>) => boolean;
    /** A live start refused: true when guiding went on in practice instead (the page then says nothing of its own). */
    denied: (note: Extract<ArkControlNote, {kind: "denied"}>) => boolean;
};

export type ArkGuideHostProps = {
    api: React.MutableRefObject<ArkGuideApi | null>;
    sceneRef: React.RefObject<ArkSceneHandle | null>;
    snapshot: ArkSnapshot | null;
    liveConfig: ArkLiveConfig | null;
    /** The animal under live control now (the scene's notes), or null. */
    controlling: string | null;
    /** The animal practice steers now, or null. */
    practiceSteering: string | null;
    /** Practice is offered (the server's allow-list or the public trial). */
    practiceOn: boolean;
    ask: (animalId: string) => void;
    say: (line: string | null, seconds?: number) => void;
    words: ArkWords;
    talk: (animal: ArkAnimal, kindOnly?: boolean) => void;
    liteShown: boolean;
    open3d: () => void;
    /** `?guide=1` with `?focus=<its id>`. */
    guideAsked: boolean;
    focusOn: string | null;
};

export default function ArkGuideHost({api, sceneRef, snapshot, liveConfig, controlling, practiceSteering, practiceOn, ask, say, words, talk, liteShown, open3d, guideAsked, focusOn}: ArkGuideHostProps) {
    /** The live session now is the escape from a peril (the bar and the chat say so). */
    const escapeRef = useRef(false);
    /** Our own coming end: to practise the same animal, to go live, or to let an order be acted. */
    const switchRef = useRef<{to: "practice" | "live" | "wait"; animal: ArkAnimal} | null>(null);
    const [skill, setSkill] = useState<{id: string; skill: ArkStepSkill} | null>(null);
    const [wait, setWait] = useState<{orderId: string; animal: ArkAnimal; mode: ArkGuideMode; until: number} | null>(null);
    const [back, setBack] = useState(false);
    const [pending, setPending] = useState<{animalId: string; escape: boolean; skill: ArkStepSkill | null} | null>(null);
    const starting = useRef(false);
    const controlOffered = offersControl(liveConfig);
    const wordsRef = useRef(words);
    wordsRef.current = words;

    /**
     * A refused live start (the ticket's, or the room's `denied`): never a dead end. Where practice is offered, the owner's animal
     * is guided in practice and the line says why (`liveRefusalFallback`). False: nothing done here, the plain refusal line is the
     * caller's to say (`controlLine`).
     */
    const refusedLive = useCallback((animal: ArkAnimal | null, reason: string | null | undefined): boolean => {
        const fallback = animal ? liveRefusalFallback(reason, {practiceOn, own: animal.mine === true, escape: escapeRef.current, name: animal.name}) : null;
        if (!animal || !fallback) return false;
        say(fallback.line, 9);
        ask(animal.id);
        return true;
    }, [practiceOn, say, ask]);

    // Player control's start (moved here from the page, GUIDE-MERGE): a ticket for the animal's island, then the scene's session.
    const startControl = useCallback(async (animal: ArkAnimal) => {
        const config = liveConfig;
        if (!offersControl(config) || controlling || starting.current) return;
        starting.current = true;
        say("Starting control…", 10);
        try {
            const two = snapshot ? arkTwoIslands(snapshot) : false;
            const asked = arkIslandOf(animal, two);
            type TicketAnswer = {ok?: boolean; ticket?: string; island?: string; reason?: string};
            const answer: TicketAnswer = await fetch("/api/ark/control-ticket", {
                method: "POST",
                headers: {"content-type": "application/json"},
                body: JSON.stringify({animalId: animal.id, slug: animal.model_slug, zone: animal.zone, island: asked})
            })
                .then((response) => response.json() as Promise<TicketAnswer>)
                .catch((): TicketAnswer => ({ok: false, reason: "network"}));
            if (!answer.ok || !answer.ticket || (answer.island !== "wild" && answer.island !== "town")) {
                if (!refusedLive(animal, answer.reason)) say(controlLine("refused", answer.reason));
                return;
            }
            const asking = await sceneRef.current?.startControl?.({
                animalId: animal.id,
                slug: animal.model_slug,
                name: animal.name,
                zone: animal.zone,
                area: animal.area ?? null,
                enclosure: animal.enclosure ?? null,
                island: answer.island,
                ticket: answer.ticket,
                // (Stage 1, walking: every act flag is off, so no act button shows. They come from the reader's own answer.)
                acts: {hunting: config?.allowed ? config.hunting : false, signatures: config?.allowed ? config.signatures : false, mating: config?.allowed ? config.mating : false}
            });
            if (!asking) say(controlLine("refused", "not_here"));
        } finally {
            starting.current = false;
        }
    }, [liveConfig, controlling, say, snapshot, sceneRef, refusedLive]);

    /** Guide this animal: live where its owner may steer it on the shared Ark, else a practice run where practice is offered. */
    const start = useCallback((animal: ArkAnimal, options: {escape?: boolean; skill?: ArkStepSkill | null} = {}) => {
        if (options.skill) setSkill({id: animal.id, skill: options.skill});
        setBack(false);
        if (animal.mine && offersControl(liveConfig)) {
            escapeRef.current = options.escape ?? arkGuideDanger(animal.id);
            void startControl(animal);
        } else if (practiceOn) ask(animal.id);
    }, [liveConfig, startControl, practiceOn, ask]);

    const guidedId = controlling ?? practiceSteering ?? wait?.animal.id ?? null;
    const guided = useMemo(() => (guidedId ? (wait?.animal.id === guidedId ? wait.animal : snapshot?.animals.find((animal) => animal.id === guidedId) ?? null) : null), [guidedId, wait, snapshot]);
    const mode: ArkGuideMode | null = controlling ? (escapeRef.current ? "escape" : "live") : practiceSteering ? "practice" : wait?.mode ?? null;

    // The chat's `guided`: what it guides and what it is doing now, from the scene's own status line.
    useEffect(() => {
        if (!guided || !mode) {
            setArkGuide(null);
            return;
        }
        const id = guided.id;
        setArkGuide({animalId: id, name: guided.name, mode, own: guided.mine === true}, () => {
            const status = sceneRef.current?.animalStatus?.(id) ?? null;
            if (!status) return null;
            return status.line ?? (status.activity ? wordsRef.current.activity[status.activity] ?? null : null);
        });
    }, [guided, mode, sceneRef]);
    useEffect(() => () => setArkGuide(null), []);

    // GUIDE -> TALK (owner 2026-12-21: "when clicking 'guide' it should change to that animal for the talk"): pressing Guide puts the
    // chat bar, and with it voice mode, on that animal (its own chat for its owner's: orders; its kind's visit otherwise). Not
    // the full chat: the bar at the foot, the Ark whole. A chat already on this animal is left as it is.
    useEffect(() => {
        if (!guided || !mode) return;
        if (arkTalkNow().target?.animalId === guided.id) return;
        openArkTalk(arkTalkTargetOf(guided), false);
        setArkTalkCollapsed(true);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [guided?.id, mode !== null]);

    // Seamless talk: the open chat steps aside while guiding (put back as it was when guiding stops).
    const collapsed = useRef(false);
    useEffect(() => {
        if (guidedId && !collapsed.current && arkTalkNow().target && !arkTalkCollapsedNow()) {
            collapsed.current = true;
            setArkTalkCollapsed(true);
        } else if (!guidedId && collapsed.current) {
            collapsed.current = false;
            setArkTalkCollapsed(false);
        }
    }, [guidedId]);

    const stopPractice = useCallback(() => window.dispatchEvent(new CustomEvent(ARK_STEER_AWAY_EVENT, {detail: null})), []);
    /** The bar's toggle: the same animal, live and practice. */
    const togglePractice = useCallback((on: boolean) => {
        const animal = guided;
        if (!animal) return;
        if (on && controlling) {
            switchRef.current = {to: "practice", animal};
            sceneRef.current?.stopControl?.("player");
        } else if (!on && practiceSteering && animal.mine && offersControl(liveConfig)) {
            switchRef.current = {to: "live", animal};
            stopPractice();
        }
    }, [guided, controlling, practiceSteering, liveConfig, stopPractice, sceneRef]);
    const stop = useCallback(() => {
        switchRef.current = null;
        setWait(null);
        setArkGuideWaiting(null);
        if (controlling) sceneRef.current?.stopControl?.("player");
        else if (practiceSteering) stopPractice();
    }, [controlling, practiceSteering, stopPractice, sceneRef]);
    // (The toggle's other half: once practice has ended, live starts. Live's end to practice is `ended` below.)
    useEffect(() => {
        const next = switchRef.current;
        if (!next || next.to !== "live" || practiceSteering || controlling) return;
        switchRef.current = null;
        escapeRef.current = arkGuideDanger(next.animal.id);
        void startControl(next.animal);
    }, [practiceSteering, controlling, startControl]);

    /** Guiding again after an order: as it was (live, escape or practice), with "Back to you" for a moment. */
    const resume = useCallback((was: {animal: ArkAnimal; mode: ArkGuideMode}) => {
        setWait(null);
        setArkGuideWaiting(null);
        setBack(true);
        window.setTimeout(() => setBack(false), 3000);
        if (was.mode === "practice") ask(was.animal.id);
        else {
            escapeRef.current = was.mode === "escape";
            void startControl(was.animal);
        }
    }, [ask, startControl]);
    useEffect(() => {
        if (!wait) return;
        const timer = window.setTimeout(() => resume(wait), Math.max(0, wait.until - Date.now()));
        return () => window.clearTimeout(timer);
    }, [wait, resume]);

    // Asks from elsewhere: "guide this one" (the Lite focus panel), and an order card of the guided animal.
    const asked = useRef<(request: ArkGuideRequest) => boolean>(() => false);
    asked.current = (request) => {
        if (request.kind === "start") {
            if (!snapshot?.animals.some((animal) => animal.id.toLowerCase() === request.animalId.toLowerCase())) return false;
            setPending({animalId: request.animalId.toLowerCase(), escape: request.escape === true, skill: request.skill ?? null});
            if (liteShown) open3d();
            return true;
        }
        if (request.kind === "order") {
            if (!guided || guided.id.toLowerCase() !== request.animalId || !mode) return false;
            // A new order replaces the one being acted (owner 2026-12-21: "interrupting with a new command replaces the current one"):
            // already waiting, the same animal and way of guiding wait on the new order's card; nothing is stopped twice.
            const next = {orderId: request.orderId, animal: wait?.animal ?? guided, mode: wait?.mode ?? mode, until: Date.now() + GUIDE_ORDER_WAIT_MS};
            const replacing = Boolean(wait);
            setWait(next);
            setArkGuideWaiting({orderId: next.orderId, animalId: next.animal.id, until: next.until});
            if (replacing) return true;
            switchRef.current = {to: "wait", animal: guided};
            if (controlling) sceneRef.current?.stopControl?.("player");
            else if (practiceSteering) stopPractice();
            return true;
        }
        if (wait && wait.orderId === request.orderId) {
            resume(wait);
            return true;
        }
        return false;
    };
    useEffect(() => onArkGuideRequest((request) => asked.current(request)), []);
    useEffect(() => {
        if (!pending || liteShown || controlling || practiceSteering) return;
        const animal = snapshot?.animals.find((a) => a.id.toLowerCase() === pending.animalId) ?? null;
        setPending(null);
        if (animal) start(animal, {escape: pending.escape, skill: pending.skill});
    }, [pending, liteShown, controlling, practiceSteering, snapshot, start]);

    // The peril card's "Guide {name}" (`?guide=1`): its animal is in danger, and guided at once once the room offers control.
    // PREDATOR-LIVE: from a quiet warning (`&calm=1`) it is guided the same way, but not as an escape (no danger colour, no red ring).
    const guideDone = useRef(false);
    const guideCalm = useMemo(() => guideAsked && typeof window !== "undefined" && new URLSearchParams(window.location.search).get("calm") === "1", [guideAsked]);
    useEffect(() => {
        if (guideAsked && focusOn && !guideCalm) setArkGuideDanger(focusOn, true);
    }, [guideAsked, focusOn, guideCalm]);
    useEffect(() => {
        const animal = guideAsked && !guideDone.current && controlOffered ? snapshot?.animals.find((a) => a.mine && a.id === focusOn) : null;
        if (!animal) return;
        guideDone.current = true;
        escapeRef.current = !guideCalm;
        void startControl(animal);
    }, [guideAsked, focusOn, guideCalm, controlOffered, snapshot, startControl]);

    // The page's way in.
    api.current = {
        start: (animal, options) => start(animal, {skill: options?.skill ?? null}),
        denied: (note) => {
            const id = note.animalId.toLowerCase();
            const animal = snapshot?.animals.find((a) => a.id.toLowerCase() === id) ?? null;
            return animal ? refusedLive(animal, note.reason) : false;
        },
        ended: (note) => {
            const next = switchRef.current;
            if (!next || note.reason !== "player" || next.animal.id.toLowerCase() !== note.animalId.toLowerCase()) return false;
            if (next.to !== "live") switchRef.current = null;
            if (next.to === "practice") ask(next.animal.id);
            return true;
        }
    };
    useEffect(() => () => {
        api.current = null;
    }, [api]);

    if (!guided || !mode) return null;
    return (
        <Suspense fallback={null}>
            <ArkGuideBar
                name={guided.name}
                mode={mode}
                own={guided.mine === true}
                canLive={guided.mine === true && controlOffered}
                waiting={Boolean(wait)}
                back={back}
                words={words.guide}
                lifeWords={words.life.practise}
                stepSkill={skill?.id === guided.id ? skill.skill : null}
                slug={guided.model_slug}
                onPractise={() => talk(guided, false)}
                onPractice={togglePractice}
                onStop={stop}
            />
        </Suspense>
    );
}
