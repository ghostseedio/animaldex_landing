"use client";

/**
 * PC-FEEL (owner 2026-12-04, resume12: "when i control an animal what am I expected to do and how would i know?"): the
 * steered animal's relation lines stay on while it is steered (its card is closed then). The card's own lines
 * (`ark-relations.tsx`: the same `arkRelations` read, the same food links, the same layer): the nearest few predators
 * (vermillion, claw), prey (sky blue, fork) and partners (yellow, heart), each with its distance chip and an edge marker
 * when off screen. Lighter while it moves fast; the predator the scene says is near enough to hunt it (`liveThreat`,
 * its detection range) pulses. The toolbar's lines switch (`arkRelationLinesOn`, the selected view's one state) turns
 * them off; steering starts and ends with it as it was (the owner, 12-05).
 */
import {useEffect, useMemo, useRef, useState} from "react";
import type {ArkAnimal, ArkSceneHandle, ArkSnapshot, SteerNest} from "@/ark-scene/types";
import type {ArkWords} from "@/lib/ark-words";
import type {ArkRelationLinesHandle} from "@/ark-scene/relation-lines";
import {ARK_RELATION_KINDS, ARK_RELATION_LINES_EVENT, ARK_RELATIONS_ENGLISH, arkRelationLinesOn, arkRelations, arkRelationShown, type ArkRelations} from "@/lib/ark-relations";
import {useArkFoodLinks} from "@/app/[locale]/(composited)/ark/ark-relations";

/** How often the nearest are worked out again while steering (ms): it moves faster than a watched animal. */
const REFRESH_MS = 1000;
/** How often its speed, and the threat's pulse, are read (ms). */
const PULSE_MS = 250;
/** Faster than this (m/s) its lines go lighter, down to `FAINT` at twice it. */
const FAST_MS = 4;
const FAINT = 0.45;
/** Egg lines drawn while steering (the nearest clutches it may raid). */
const EGG_LINES = 3;

/** SENSES: what a line's sense icon says to a screen reader (the steering HUD's words are English: contract §8). */
const SENSE_WORDS = {sight: "seen", smell: "smelt", hearing: "heard", trail: "on its trail"} as const;

/** The lines' opacity at a speed (m/s): full at a walk, lighter as it runs. */
export function steerLinesAlpha(speed: number): number {
    if (!(speed > FAST_MS)) return 1;
    return Math.max(FAINT, 1 - ((speed - FAST_MS) / FAST_MS) * (1 - FAINT));
}

type Props = {animal: ArkAnimal; snapshot: ArkSnapshot | null; scene: () => ArkSceneHandle | null; words: ArkWords};

export default function ArkSteerLines({animal, snapshot, scene, words}: Props) {
    const w = useMemo(() => ({...ARK_RELATIONS_ENGLISH, ...(words.relations ?? {})}), [words]);
    const [on, setOn] = useState(true);
    useEffect(() => {
        setOn(arkRelationLinesOn());
        const told = (event: Event) => setOn((event as CustomEvent<boolean>).detail !== false);
        window.addEventListener(ARK_RELATION_LINES_EVENT, told);
        return () => window.removeEventListener(ARK_RELATION_LINES_EVENT, told);
    }, []);
    const {links} = useArkFoodLinks(animal);
    const [value, setValue] = useState<ArkRelations | null>(null);
    const [nests, setNests] = useState<SteerNest[]>([]);
    useEffect(() => {
        if (!on) return;
        const animals = snapshot?.animals ?? [];
        const work = () => {
            const handle = scene();
            if (!handle) return;
            setValue(arkRelations({selected: animal, animals, entry: links, bodyOf: (id) => handle.locate(id), lifeOf: (id) => handle.lifeOf?.(id) ?? null, eggPredation: false, eggSites: []}));
            // (Egg raids: the clutches it may raid, the server's egg kinds, nearest few: egg lines, their own icon and dash.)
            setNests(handle.liveNests?.(animal.id, EGG_LINES) ?? []);
        };
        work();
        const timer = window.setInterval(work, REFRESH_MS);
        return () => window.clearInterval(timer);
    }, [on, animal, snapshot, links, scene]);

    const linesRef = useRef<ArkRelationLinesHandle | null>(null);
    const [ready, setReady] = useState(false);
    useEffect(() => {
        if (!on || linesRef.current) return;
        let off = false;
        void import("@/ark-scene/relation-lines").then(({mountArkRelationLines}) => {
            const handle = scene();
            if (off || !handle) return;
            const reduced = typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
            // (A tap on a line's end does nothing while steering: selecting would open a card over the HUD.)
            linesRef.current = mountArkRelationLines(handle, {onPick: () => undefined, reducedMotion: reduced});
            setReady(true);
        });
        return () => {
            off = true;
        };
    }, [on, scene]);
    useEffect(() => () => {
        linesRef.current?.dispose();
        linesRef.current = null;
    }, []);

    // The threat's pulse and its speed: read a few times a second.
    const [pulse, setPulse] = useState<{threat: string | null; beat: boolean}>({threat: null, beat: false});
    useEffect(() => {
        if (!on) return;
        let last: {x: number; z: number; t: number} | null = null;
        let beat = false;
        const timer = window.setInterval(() => {
            const handle = scene();
            const at = handle?.locate(animal.id) ?? null;
            const now = performance.now();
            if (at && last) {
                const speed = Math.hypot(at.x - last.x, at.z - last.z) / Math.max((now - last.t) / 1000, 1e-3);
                linesRef.current?.setAlpha?.(steerLinesAlpha(speed));
            }
            last = at ? {x: at.x, z: at.z, t: now} : null;
            beat = !beat;
            const threat = handle?.liveThreat?.(animal.id)?.id ?? null;
            setPulse((p) => (p.threat === threat && (threat === null || p.beat === beat) ? p : {threat, beat}));
        }, PULSE_MS);
        return () => window.clearInterval(timer);
    }, [on, animal.id, scene]);

    useEffect(() => {
        const lines = linesRef.current;
        if (!lines) return;
        const handle = scene();
        if (!on || !value) return lines.set(null, []);
        lines.set(
            animal.id,
            [
                ...ARK_RELATION_KINDS.flatMap((kind) => {
                    // (The owner, 12-05: "the lines it should be showing should be these lines": the selected view's own, every
                    // one in its range, not only what it senses now (a fence lizard on a rock at night sensed none, and drew
                    // nothing); the sense that found one is still its icon. Eggs as before.)
                    const purpose = kind === "partner" ? "mate" : kind === "eggs" || kind === "eggThreat" ? null : "prey";
                    const ask = handle?.senseOf;
                    const sensed = value[kind].all.map((target) => ({target, sense: purpose && ask ? ask(animal.id, target.id, purpose) : undefined}));
                    const shown = arkRelationShown({...value[kind], all: sensed.map((x) => x.target)}).shown;
                    const senseOf = new Map(sensed.map((x) => [x.target.id, x.sense ?? null]));
                    return shown.map((target) => {
                        const sense = senseOf.get(target.id) ?? null;
                        return {kind, id: target.id, label: `${w[kind]}: ${target.name}${sense ? ` (${SENSE_WORDS[sense]})` : ""}`, at: target.at, strong: kind === "predator" && target.id === pulse.threat && pulse.beat, sense};
                    });
                }),
                ...nests.map((n) => ({kind: "eggs" as const, id: n.broodId, label: `${w.eggs}: ${n.name}`, at: {x: n.x, y: n.y, z: n.z}}))
            ]
        );
    }, [on, value, nests, animal.id, ready, w, pulse, scene]);
    return null;
}
