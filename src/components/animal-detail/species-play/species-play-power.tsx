"use client";

import {useEffect, useState} from "react";
import Link from "@/app/[locale]/_components/link";
import TrialMotion from "@/components/trial-motion/trial-motion";
import {useTrialMotionCaptionLanguage} from "@/components/trial-motion/use-trial-motion-storyboard";
import {type AnimalTrial, trialId} from "@/lib/animal-trials";
import {fillWords, trialDifficulty, trialDifficultyText, type TrialWords} from "@/lib/companion-bond";

/**
 * The species page's Play tab (3.2, docs/your-step/SPEC.md section 5):
 * "{name}'s Trials", each with its drawing, every step of it and what it asks
 * in full, as on /animal-trials. A page about the species earns nothing and
 * starts nothing; a Trial becomes someone's step in the chat on their own card.
 *
 * The Power itself, what makes it yours and "Talk to it" are said once, in
 * the page's "Its lesson" block above the tabs (newcomer UX vet, 2026-10-30,
 * P0-3): this tab no longer repeats them.
 */
export default function SpeciesPlayPower({
    speciesProfileId,
    animalName,
    words,
    labels
}: {
    speciesProfileId: string | null | undefined;
    animalName: string;
    words: TrialWords;
    /** What stands here when the animal turns out to have none, and the way to all of them. */
    labels: {none: string; all: string};
}) {
    /** Null until the answer is there. */
    const [trials, setTrials] = useState<AnimalTrial[] | null>(null);
    const captionLanguage = useTrialMotionCaptionLanguage();
    useEffect(() => {
        if (!speciesProfileId) return;
        const controller = new AbortController();
        void fetch(`/api/app/animal-trials?speciesProfileId=${encodeURIComponent(speciesProfileId)}${captionLanguage ? `&lang=${captionLanguage}` : ""}`, {
            headers: {Accept: "application/json"},
            signal: controller.signal
        })
            .then((response) => (response.ok ? response.json() : null))
            .then((payload: {trials?: AnimalTrial[]} | null) => setTrials(payload?.trials && Array.isArray(payload.trials) ? payload.trials : []))
            .catch(() => undefined);
        return () => controller.abort();
    }, [captionLanguage, speciesProfileId]);

    if (!trials) return null;
    if (trials.length === 0) {
        return (
            <p className="leading-7 text-ink-200">
                {labels.none} <Link href="/animal-trials" className="link">{labels.all}</Link>
            </p>
        );
    }
    return (
        <section data-testid="species-play-power">
            <h3 className="part-title-sm">{fillWords(words.journey.trial.sectionTitle, {name: animalName})}</h3>
            <ul className="mt-5 grid grid-cols-1 gap-x-10 gap-y-12 md:grid-cols-2 xl:grid-cols-3 [&>li]:min-w-0 [&_figure>div]:rounded-control [&_h4]:font-sans [&_h4]:text-lg [&_h4]:font-semibold [&_h4]:leading-snug [&_h4]:text-white">
                {trials.map((trial) => {
                    const difficulty = trialDifficulty(trial.frequency);
                    return (
                        <li key={trialId(trial)}>
                            <h4>{trial.title}</h4>
                            {difficulty ? <p className="label-sm mt-0.5">{trialDifficultyText(difficulty, words)}</p> : null}
                            {trial.motionStoryboard ? <div className="mt-3"><TrialMotion storyboard={trial.motionStoryboard} captions={trial.motionCaptions} /></div> : null}
                            <p className="mt-4 max-w-[36rem] whitespace-pre-line leading-7 text-ink-200">{trial.instructions}</p>
                        </li>
                    );
                })}
            </ul>
        </section>
    );
}
