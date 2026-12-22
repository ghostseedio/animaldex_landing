"use client";

/**
 * "Check what you learned": the animal's lesson quiz, run from its card (the owner, 2026-12-18, as iOS's CardLessonCheckSheet). It is the
 * same server quiz as the chat's Warmup (`get_species_training` / `submit_species_training`): the server grades, pays once and remembers
 * a pass, so passing here marks the chat's Warmup done and passing there marks this done. The questions are drawn by the quiz screen the
 * Warmup and the fused Powers use (`TrainingQuiz`); this view only fetches the quiz, says why there is nothing to take when there is none,
 * and tells the card what happened.
 */

import {useEffect, useRef} from "react";
import TrainingQuiz from "@/components/animal-detail/species-training/training-quiz";
import {useSpeciesTraining} from "@/components/animal-detail/species-training/use-species-training";
import type {ArkLevelsWords} from "@/lib/card-level-words";

function Message({text, actionLabel, onAction}: {text: string; actionLabel: string; onAction: () => void}) {
    return (
        <div className="fixed inset-0 z-[90] grid place-items-center bg-canvas-950/95 px-7" role="dialog" aria-modal="true" aria-label={text} data-testid="card-lesson-check-message">
            <div className="flex max-w-sm flex-col items-center gap-4 text-center">
                <svg viewBox="0 0 24 24" className="h-7 w-7 text-primary-400" fill="none" stroke="currentColor" strokeWidth={1.9} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m2.5 9 9.5-4.5L21.5 9 12 13.5Z" /><path d="M6.5 11.2v4.3c0 1.2 2.5 2.5 5.5 2.5s5.5-1.3 5.5-2.5v-4.3" /><path d="M21.5 9v5.5" /></svg>
                <p className="text-[17px] font-semibold leading-6 text-white">{text}</p>
                <button type="button" onClick={onAction} className="min-h-12 w-full rounded-full bg-primary-400 px-5 text-[15px] font-black text-black hover:bg-primary-300" autoFocus>{actionLabel}</button>
            </div>
        </div>
    );
}

export default function CardLessonCheck({speciesProfileId, words, closeLabel, tryAgainLabel, onPassed, onReadAgain, onClose}: {
    speciesProfileId: string;
    words: Pick<ArkLevelsWords, "checkNotReady" | "checkLoadFailed" | "checkCapture">;
    closeLabel: string;
    tryAgainLabel: string;
    /** Passed (the quiz was left after a pass, or it was passed before). */
    onPassed: () => void;
    /** "Read the lesson again", after a miss: back to the lesson band. */
    onReadAgain: () => void;
    onClose: () => void;
}) {
    const {training, didLoad, reload} = useSpeciesTraining(speciesProfileId);
    const passedAlready = didLoad && training?.completed === true;
    const told = useRef(false);
    useEffect(() => {
        // Passed already (in the chat, say): nothing to take; the card moves on.
        if (passedAlready && !told.current) {
            told.current = true;
            onPassed();
        }
    }, [passedAlready, onPassed]);

    if (!didLoad || passedAlready) {
        return (
            <div className="fixed inset-0 z-[90] grid place-items-center bg-canvas-950/95" role="status" aria-label={closeLabel} data-testid="card-lesson-check-loading">
                <span aria-hidden="true" className="h-6 w-6 animate-spin rounded-full border-2 border-primary-400/40 border-t-primary-400 motion-reduce:animate-none" />
            </div>
        );
    }
    // A read that failed (offline, a server error) can be tried again; "no quiz" cannot.
    if (!training) return <Message text={words.checkLoadFailed} actionLabel={tryAgainLabel} onAction={() => void reload()} />;
    if (!training.available || training.questions.length === 0) return <Message text={words.checkNotReady} actionLabel={closeLabel} onAction={onClose} />;
    if (!training.unlocked) return <Message text={words.checkCapture} actionLabel={closeLabel} onAction={onClose} />;
    return (
        <TrainingQuiz
            training={training}
            powerName={null}
            onReadPower={onReadAgain}
            onClose={(result) => {
                if (result?.passed) onPassed();
                else onClose();
            }}
        />
    );
}
