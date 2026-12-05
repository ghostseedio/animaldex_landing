"use client";

import {type RefObject, useCallback, useEffect, useMemo, useState} from "react";
import type {ArkAnimal, ArkSceneHandle} from "@/ark-scene/types";

type Panel = typeof import("./practice-panel").default;

/**
 * Practice on /ark (decision 534; SURFACES resume15, the first-visit funnel), in its own small chunk so the page's first
 * JavaScript stays under its budget (`ark-page-weight.test.ts`). The page loads this once `/api/ark/practice` says the
 * reader may practise (`allowed`, the private allow-list) or anyone may try (`trial`). The panel itself is about 2 MB:
 * an allowed reader gets it at once, a trial only on its first "Try steering" tap or the card's "Steer".
 */
export default function PracticeHost({
    allowed,
    trial,
    hidden,
    sceneRef,
    all,
    recovering,
    ask,
    steerWords,
    onSteering,
}: {
    allowed: boolean;
    /** The public "Try steering" (null: off), with whether the reader is signed in (where the capture link goes). */
    trial: {signedIn: boolean} | null;
    /** The reader is steering live: no "Try steering" chip. */
    hidden: boolean;
    sceneRef: RefObject<ArkSceneHandle | null>;
    all: readonly ArkAnimal[];
    recovering?: ReadonlyArray<{id: string; name: string | null}>;
    /** The card's "Steer": this animal, now. */
    ask: {id: string; n: number} | null;
    /** The steering HUD's words in the reader's language (passed through to the panel). */
    steerWords?: Record<string, unknown>;
    /** The animal practice steers now (null: none), for the page's toolbar (its lines' switch while steering). */
    onSteering?: (id: string | null) => void;
}) {
    const scene = useCallback(() => sceneRef.current, [sceneRef]);
    const [Practice, setPractice] = useState<Panel | null>(null);
    const [open, setOpen] = useState<number | null>(null);
    const [loading, setLoading] = useState(false);
    const load = useCallback(
        () =>
            import("./practice-panel").then(
                (module) => setPractice(() => module.default),
                () => undefined,
            ),
        [],
    );
    useEffect(() => {
        if (allowed || ask) void load();
    }, [allowed, ask, load]);
    // (Every one of the reader's own in the read, both islands: the chooser says which the scene can steer now, and why not.)
    const animals = useMemo(() => all.filter((animal) => animal.mine), [all]);
    if (Practice) return <Practice scene={scene} animals={animals} recovering={recovering} all={all} ask={ask} trial={trial} openAsk={open} steerWords={steerWords} onSteering={onSteering} />;
    if (!trial || hidden) return null;
    // The chip before the panel is in, where the panel's own launcher will stand (`practice-panel.tsx` TRIAL_SPOT).
    return (
        <div className="pointer-events-none absolute inset-x-0 bottom-[calc(5.5rem+var(--ark-card-h,0px))] z-30 flex justify-center px-3">
            <button
                type="button"
                onClick={() => {
                    setOpen(Date.now());
                    setLoading(true);
                    void load().finally(() => setLoading(false));
                }}
                disabled={loading}
                className="pointer-events-auto bg-primary-400 px-5 py-3 text-[15px] font-bold text-black shadow-lg hover:bg-primary-300 disabled:opacity-70"
                data-testid="ark-try-steering"
            >
                {loading ? "Loading…" : "Try steering"}
            </button>
        </div>
    );
}
