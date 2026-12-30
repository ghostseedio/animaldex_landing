"use client";

import {useMemo, useState, type ReactNode} from "react";
import {
    type SpeciesSystemDynamics,
    behaviorCompactTitle,
    displayHeadline,
    hasLongerExplanation,
    isRenderable,
    mechanismLabel,
    resolveVisualSignature,
    shortExplanation,
    showsMechanismSeparately,
    summaryStateLine,
    systemDynamicsIntro
} from "@/lib/system-dynamics";
import {animalInSentence} from "@/lib/animal-name";
import SystemStateRow, {FrequencyStateChip} from "@/components/animal-detail/system-dynamics/frequency-chip";
import SystemWaveform from "@/components/animal-detail/system-dynamics/system-waveform";
import CrossDomainBrowser from "@/components/animal-detail/system-dynamics/cross-domain-browser";
import {CloseIconButton} from "@/components/ui/icon-buttons";

/**
 * System Dynamics for the Learn tab, ported from iOS `SystemDynamicsHeroCard`
 * and `SystemDynamicsDetailView`.
 *
 * Collapsed: system identity, state relationship, native waveform, one short
 * state line, and the Explore CTA. Expanded: identity → state hero → one
 * explanation → Across Reality → failure mode. No lesson content.
 */

// Lime as text: the token darkens it to a legible green in the light theme.
const ACCENT = "rgb(var(--c-primary-text-400))";

function FailureModes({dynamics}: {dynamics: SpeciesSystemDynamics}) {
    if (!dynamics.failureModes.length) return null;

    return (
        <details className="fold">
            <summary>Failure Mode</summary>
            <div className="divide-y divide-white/10">
                {dynamics.failureModes.map((mode, index) => (
                    <div key={`${mode.title}-${index}`} className="py-3 first:pt-0">
                        <div className="flex flex-wrap items-center gap-2">
                            {mode.frequency ? <FrequencyStateChip frequency={mode.frequency} size="compact" /> : null}
                            <p className="font-semibold text-white">{mode.title}</p>
                        </div>
                        <p className="mt-1 text-sm leading-6 text-ink-300">{mode.explanation}</p>
                    </div>
                ))}
            </div>
        </details>
    );
}

export default function SystemDynamicsPanel({
    dynamics,
    animalName,
    /**
     * A viewer without Pro sees the identical card — iOS shows them
     * `SystemDynamicsProTeaser`, which is this same compact layout — but the
     * closing affordance upgrades instead of opening the full guide, and the
     * guide itself never mounts because the payload carries no interpretation.
     */
    locked = false,
    lockedAction,
    /**
     * True when an Animal Power band already owns the principle name on this
     * screen.
     *
     * PRESENTATION ONLY — no data semantics change, and LOW/MID/HIGH doctrine is
     * untouched. `displayHeadline` is the canonical principle name, which is
     * exactly what the Power band prints in large type directly above this
     * card; two identical headlines made the two sections look like duplicates
     * of each other. When this is set the card leads with the MECHANISM
     * instead — how this species biologically expresses the pattern.
     */
    defersHeadlineToAnimalPower = false
}: {
    dynamics: SpeciesSystemDynamics;
    animalName: string;
    locked?: boolean;
    lockedAction?: ReactNode;
    defersHeadlineToAnimalPower?: boolean;
}) {
    const [isOpen, setIsOpen] = useState(false);
    const [showsFullExplanation, setShowsFullExplanation] = useState(false);
    const signature = useMemo(() => resolveVisualSignature(dynamics), [dynamics]);

    if (!isRenderable(dynamics)) return null;

    const headline = displayHeadline(dynamics);
    const mechanism = mechanismLabel(dynamics);
    const behaviorTag = behaviorCompactTitle(dynamics.frequencyProfile.behavior);
    const stateLine = summaryStateLine(dynamics);
    const full = dynamics.signatureExplanation?.trim() ?? null;
    const short = shortExplanation(dynamics);
    const intro = systemDynamicsIntro(dynamics, animalInSentence(animalName));

    const identity = (
        <>
            <p className="text-2xl font-bold leading-tight text-white">{headline}</p>
            {showsMechanismSeparately(dynamics) ? (
                <p className="text-sm text-ink-300">{mechanism}</p>
            ) : null}
        </>
    );

    // The mechanism only earns a second line when it is not already the headline.
    const summaryIdentity = defersHeadlineToAnimalPower && mechanism
        ? <p className="text-base font-bold leading-snug text-white">{mechanism}</p>
        : identity;

    const card = (open: (() => void) | null) => {
        const Wrapper = open ? "button" : "div";
        return (
            <Wrapper
                {...(open ? {type: "button" as const, onClick: open, "aria-label": `${signature.accessibilityDescription} Opens the full System Dynamics guide.`} : {})}
                className="flex w-full flex-col gap-3 text-left"
            >
                <div className="flex items-baseline justify-between gap-2">
                    <span className="label-sm" style={{color: ACCENT}}>
                        System Dynamics
                    </span>
                    <span className="label-sm">{behaviorTag}</span>
                </div>

                <div className="flex flex-col gap-0.5">{summaryIdentity}</div>

                <p className="leading-7 text-ink-300">{intro}</p>

                <SystemStateRow signature={signature} profile={dynamics.frequencyProfile} style="compact" />
                <SystemWaveform signature={signature} fallbackWaveform={dynamics.waveform} style="compact" />

                {stateLine ? <p className="text-ink-200">{stateLine}</p> : null}

                {open ? (
                    <span className="btn btn-second btn-sm mt-1 w-fit">
                        {/* Shorter when the Power band owns the headline: the card
                            is already labelled System Dynamics. */}
                        {defersHeadlineToAnimalPower ? "Explore the pattern" : "Explore System Dynamics"}
                    </span>
                ) : null}
            </Wrapper>
        );
    };

    if (locked) {
        return (
            <div className="flex flex-col gap-4">
                {card(null)}
                {lockedAction}
            </div>
        );
    }

    if (!isOpen) {
        return card(() => setIsOpen(true));
    }

    return (
        <div className="flex flex-col gap-7">
            {/* Header: species → principle → mechanism → behaviour tag. */}
            <div className="flex flex-col gap-2">
                <div className="flex items-baseline justify-between gap-3">
                    <p className="label-sm">{animalName}</p>
                    <CloseIconButton onClick={() => setIsOpen(false)} color="rgba(255,255,255,0.7)" />
                </div>
                {identity}
                <p className="label-sm" style={{color: ACCENT}}>
                    {behaviorTag} · AnimalDex system profile
                </p>
            </div>

            {/* Hero: state relationship, waveform, explanation. */}
            <div className="box flex flex-col gap-4">
                <SystemStateRow signature={signature} profile={dynamics.frequencyProfile} style="expanded" />
                <SystemWaveform signature={signature} fallbackWaveform={dynamics.waveform} style="expanded" />

                {full ? (
                    <div className="flex flex-col gap-2">
                        <p className="leading-7 text-ink-200">
                            {showsFullExplanation ? full : short ?? full}
                        </p>
                        {hasLongerExplanation(dynamics) ? (
                            <button
                                type="button"
                                onClick={() => setShowsFullExplanation((current) => !current)}
                                className="link min-h-8 w-fit text-sm"
                            >
                                {showsFullExplanation ? "Show less" : "Read full explanation"}
                            </button>
                        ) : null}
                    </div>
                ) : null}
            </div>

            {dynamics.crossDomainMatrix.length ? (
                <CrossDomainBrowser mappings={dynamics.crossDomainMatrix} transition={signature.transition} />
            ) : null}

            <FailureModes dynamics={dynamics} />
        </div>
    );
}
