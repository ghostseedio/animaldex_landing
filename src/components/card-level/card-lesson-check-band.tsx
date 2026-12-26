"use client";

import {useEffect, useRef} from "react";
import {useMatchWords} from "@/app/[locale]/(authenticated)/app/_components/app-shell-chrome";
import ZooWaitAfter from "@/components/ark/zoo-wait-after";
import {useSpeciesTraining} from "@/components/animal-detail/species-training/use-species-training";
import {LEVEL_NEON} from "@/lib/card-level";
import type {SpeciesTraining} from "@/lib/species-training";

/**
 * The card's Bond tab, "Lesson check" (owner 2026-12-19, web twin of iOS `CardLessonCheckBand`): where this animal's lesson quiz stands for
 * the person (not taken yet, or passed) and a "Take it" that opens the same quiz the card's next step opens (`CardLessonCheck`). It is the
 * chat's Warmup and the Missions Training too: one server quiz (get_species_training / submit_species_training), so what may be taken is
 * the server's call; this band only reads it and shows it. A miss does not lock on the server (retakes are allowed since 3.2: the web
 * never reads `locked`), so iOS's "missed" line has no web case. No quiz for the animal, or no read: the band stays out.
 */

export type CardLessonCheckStatus = "loading" | "hidden" | "notTaken" | "passed";

export function resolveLessonCheckStatus(training: SpeciesTraining | null | undefined, didLoad: boolean, passedHere = false): CardLessonCheckStatus {
    if (!didLoad) return "loading";
    if (!training || !training.available || training.questions.length === 0) return passedHere ? "passed" : "hidden";
    if (training.completed || passedHere) return "passed";
    return training.unlocked ? "notTaken" : "hidden";
}

export default function CardLessonCheckBand({speciesProfileId, reloadToken = 0, onTake, after = null}: {
    speciesProfileId: string;
    /** Changes when the quiz may have moved (its sheet opened or closed): the status is read again. */
    reloadToken?: number;
    /** "Take it": the card opens its lesson check. */
    onTake: () => void;
    /** The animal waits in the zoo: when its lesson can be learned. */
    after?: string | null;
}) {
    const words = useMatchWords();
    const {training, didLoad, reload} = useSpeciesTraining(speciesProfileId);
    const first = useRef(true);
    useEffect(() => {
        // Not at mount (the hook's own read just ran); each time the token moves.
        if (first.current) {
            first.current = false;
            return;
        }
        void reload();
        // Only when the token moves.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [reloadToken]);
    const status = resolveLessonCheckStatus(training, didLoad);
    if (status !== "notTaken" && status !== "passed") return null;
    const passed = status === "passed";
    return (
        <section className="flex flex-col gap-1.5 border-b border-white/[0.08] px-5 py-5" data-testid="card-lesson-check-band" data-status={status}>
            <h3 className="text-[11px] font-bold uppercase tracking-[0.14em] text-white/50">{words.lessonCheckBand}</h3>
            <p className="flex items-center gap-2 text-[15px] leading-6" style={{color: passed ? LEVEL_NEON : "rgba(255,255,255,0.7)"}}>
                <svg viewBox="0 0 20 20" className="h-3.5 w-3.5 shrink-0" fill="none" stroke="currentColor" strokeWidth={1.9} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    {passed ? <><path d="M10 2.4 12 4l2.5-.1.8 2.4 2 1.5-.9 2.4.9 2.4-2 1.5-.8 2.4-2.5-.1L10 17.6 8 16l-2.5.1-.8-2.4-2-1.5.9-2.4-.9-2.4 2-1.5.8-2.4L8 4 10 2.4Z" /><path d="m7.2 10.2 2 2 3.8-4" /></> : <><path d="m2.5 7.8 7.5-3.6 7.5 3.6-7.5 3.6Z" /><path d="M5.6 9.4v3.4c0 1 2 2 4.4 2s4.4-1 4.4-2V9.4" /><path d="M17.5 7.8v4.4" /></>}
                </svg>
                {passed ? words.lessonCheckPassed : words.lessonCheckNotTaken}
            </p>
            {passed ? null : (
                <button
                    type="button"
                    onClick={onTake}
                    disabled={Boolean(after)}
                    className="mt-1 inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-full border text-[15px] font-bold transition-colors hover:bg-white/5 disabled:pointer-events-none disabled:opacity-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-300"
                    style={{color: LEVEL_NEON, borderColor: "rgba(167,244,50,0.45)"}}
                    data-testid="card-lesson-check-take"
                >
                    {words.lessonCheckTake}
                </button>
            )}
            {passed ? null : <ZooWaitAfter after={after} className="text-center" />}
        </section>
    );
}
