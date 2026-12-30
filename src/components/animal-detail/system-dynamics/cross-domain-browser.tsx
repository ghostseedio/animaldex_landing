"use client";

import {useMemo, useState} from "react";
import {
    type CrossDomainEntry,
    type CrossDomainMapping,
    type SystemStateTransition,
    crossDomainTransitionLadder,
    domainDisplayTitle,
    normalizeDomain,
    orderedCrossDomainMappings
} from "@/lib/system-dynamics";
import {FrequencyStateChip} from "@/components/animal-detail/system-dynamics/frequency-chip";

/**
 * "Across Reality": the same operating pattern in other domains, the six
 * high-value ones first (iOS `CrossDomainBrowserView`). The browser's own
 * picker holds them all, where the app has a strip of chips and a "More" switch.
 */

const TRANSITION_ACCENT = "#A78BFA";

function ladderLabel(transition: SystemStateTransition) {
    if (transition.kind === "phaseChange") {
        return transition.triggerName ? `${transition.triggerName} threshold` : "Threshold";
    }
    return transition.triggerName ?? "Trigger";
}

function EntryRow({entry}: {entry: CrossDomainEntry}) {
    return (
        <div className="flex items-start gap-3">
            {entry.frequency ? (
                <span className="pt-px">
                    <FrequencyStateChip frequency={entry.frequency} size="compact" />
                </span>
            ) : null}
            <div className="flex min-w-0 flex-col gap-1">
                <p className="font-semibold text-white">{entry.equivalent}</p>
                <p className="text-sm leading-6 text-ink-300">{entry.reasoning}</p>
            </div>
        </div>
    );
}

function MappingCard({mapping, transition}: {mapping: CrossDomainMapping; transition: SystemStateTransition | null}) {
    const ladder = crossDomainTransitionLadder(mapping, transition);

    return (
        <div className="box">
            {ladder && transition ? (
                <div className="flex flex-col gap-2">
                    <EntryRow entry={ladder[0]} />
                    <div className="flex items-center gap-1.5 pl-0.5 text-[0.8125rem] font-semibold" style={{color: TRANSITION_ACCENT}}>
                        <span aria-hidden="true">↓</span>
                        {ladderLabel(transition)}
                    </div>
                    <EntryRow entry={ladder[1]} />
                </div>
            ) : (
                <div className="flex flex-col gap-3">
                    {mapping.entries.map((entry, index) => (
                        <div key={`${entry.equivalent}-${index}`} className={index > 0 ? "border-t border-white/[0.08] pt-3" : ""}>
                            <EntryRow entry={entry} />
                        </div>
                    ))}
                </div>
            )}
        </div>
    );
}

export default function CrossDomainBrowser({
    mappings,
    transition = null
}: {
    mappings: CrossDomainMapping[];
    transition?: SystemStateTransition | null;
}) {
    const ordered = useMemo(() => orderedCrossDomainMappings(mappings), [mappings]);
    const [selectedDomain, setSelectedDomain] = useState<string | null>(null);
    const selected = ordered.find((mapping) => normalizeDomain(mapping.domain) === selectedDomain) ?? ordered[0];

    return (
        <section className="flex flex-col gap-3">
            <h3 className="part-title-sm">Across Reality</h3>
            <p className="text-sm leading-6 text-ink-300">
                The same frequency outside the animal. Pick a domain to see its equivalent in that part of life, from
                history and sport to business and human behaviour, and why the pattern matches.
            </p>

            {!selected ? (
                <p className="text-sm text-ink-300">No cross-domain mappings yet.</p>
            ) : (
                <>
                    <select
                        aria-label="Domain"
                        value={normalizeDomain(selected.domain)}
                        onChange={(event) => setSelectedDomain(event.target.value)}
                        className="field max-w-md"
                    >
                        {ordered.map((mapping) => (
                            <option key={normalizeDomain(mapping.domain)} value={normalizeDomain(mapping.domain)}>{domainDisplayTitle(mapping.domain)}</option>
                        ))}
                    </select>
                    <MappingCard mapping={selected} transition={transition} />
                </>
            )}
        </section>
    );
}
