"use client";

/**
 * What a lesson gives you (CONTRACT-QUALITIES §1): under the lesson's words, one line and its kind's three qualities.
 * "Learn it to gain" until you have the lesson, "You gained" with a small check on each after. One read per kind, kept
 * for the page's life. Signed-in only: with no answer there is nothing, no empty space and no spinner.
 */

import {useEffect, useState} from "react";
import {useAnimalPower} from "@/components/animal-detail/animal-powers/use-animal-power";
import {decodeDebateQualities, type DebateQuality} from "@/lib/debates";
import {createSupabaseBrowserClient} from "@/lib/supabase/client";

export type LessonQualityWords = {learnToGain: string; youGained: string};

const kept = new Map<string, DebateQuality[]>();

async function readQualities(speciesProfileId: string): Promise<DebateQuality[]> {
    const known = kept.get(speciesProfileId);
    if (known) return known;
    try {
        const supabase = createSupabaseBrowserClient();
        if (!supabase) return [];
        const {data, error} = await supabase.rpc("species_top_qualities", {p_species_profile_id: speciesProfileId, p_limit: 3});
        if (error) return [];
        const qualities = decodeDebateQualities(data).slice(0, 3);
        if (qualities.length > 0) kept.set(speciesProfileId, qualities);
        return qualities;
    } catch {
        return [];
    }
}

/** The line and the chips, from plain values. */
export function LessonQualityChips({qualities, learned, words, className = ""}: {qualities: DebateQuality[]; learned: boolean; words: LessonQualityWords; className?: string}) {
    if (qualities.length === 0) return null;
    const line = learned ? words.youGained : words.learnToGain;
    return (
        <div className={`flex flex-col gap-1.5 ${className}`} data-testid="lesson-qualities" data-learned={learned ? "true" : "false"}>
            <p className="text-[13px] font-semibold leading-4 text-white/60">{line}</p>
            <ul className="flex flex-wrap gap-1.5" aria-label={line}>
                {qualities.map((quality) => (
                    <li key={quality.label} className="inline-flex items-center gap-1 rounded-chip bg-white/[0.1] px-2.5 py-1 text-[13px] font-semibold leading-5 text-white">
                        {learned ? <span aria-hidden="true" className="text-[11px] font-black text-primary-300">✓</span> : null}
                        {quality.label}
                    </li>
                ))}
            </ul>
        </div>
    );
}

/**
 * [earned] true: the caller already knows it is yours (a finished Trial). Otherwise your own lesson state is read, and
 * nothing shows until it is known.
 */
export default function LessonQualities({speciesProfileId, words, earned = false, className}: {speciesProfileId: string | null | undefined; words: LessonQualityWords; earned?: boolean; className?: string}) {
    const {power} = useAnimalPower(earned ? null : speciesProfileId);
    const [read, setRead] = useState<{id: string; qualities: DebateQuality[]} | null>(null);
    useEffect(() => {
        if (!speciesProfileId) return;
        let isCurrent = true;
        void readQualities(speciesProfileId).then((qualities) => {
            if (isCurrent) setRead({id: speciesProfileId, qualities});
        });
        return () => { isCurrent = false; };
    }, [speciesProfileId]);
    const qualities = read && read.id === speciesProfileId ? read.qualities : [];
    const learned = earned ? true : power ? power.isEarned : null;
    if (learned === null) return null;
    return <LessonQualityChips qualities={qualities} learned={learned} words={words} className={className} />;
}
