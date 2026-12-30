"use client";

import Link from "@/app/[locale]/_components/link";
import type {UniversalSearchDynamicsHit, UniversalSearchTrialHit} from "@/data/universal-search";

/**
 * The animal layers of universal search, ported from iOS
 * `UniversalSearchAnimalLayers`: a System Dynamics summary band and a Trial
 * row. Both open the animal — Trials are taken from the animal page, and
 * Explore on System Dynamics is that page's Learn band's business.
 */

function frequencyLine(hit: UniversalSearchDynamicsHit) {
    if (hit.baseline_frequency && hit.triggered_frequency && hit.baseline_frequency !== hit.triggered_frequency) {
        return `Baseline ${hit.baseline_frequency} → Triggered ${hit.triggered_frequency}`;
    }
    if (hit.baseline_frequency) return `Baseline ${hit.baseline_frequency}`;
    return null;
}

export function UniversalSearchDynamicsBand({hit, href}: {hit: UniversalSearchDynamicsHit; href: string | null}) {
    const line = frequencyLine(hit);
    const modes = hit.modes.map((mode) => mode.frequency).filter((value, index, all) => all.indexOf(value) === index).slice(0, 3);
    const small = [hit.archetype_name, hit.behavior, ...(line ? [line] : modes)].filter(Boolean).join(" · ");
    const body = (
        <div className="min-w-0">
            <h3 className="font-sans text-[1.0625rem] font-semibold text-white">{hit.display_name || hit.archetype_name || "System Dynamics"}</h3>
            {small ? <p className="mt-0.5 text-[0.9375rem] text-ink-300">{small}</p> : null}
            {hit.signature_explanation ? <p className="mt-1 line-clamp-3 leading-7 text-ink-200">{hit.signature_explanation}</p> : null}
            {hit.core_principle ? <p className="mt-1 font-semibold text-ink-100">{hit.core_principle}</p> : null}
            {hit.failure_modes.length ? <p className="mt-1 text-[0.9375rem] text-ink-300">Fails when: {hit.failure_modes.slice(0, 3).join(" · ")}</p> : null}
        </div>
    );
    return href ? <Link href={href} className="row">{body}</Link> : <div className="row">{body}</div>;
}

export function UniversalSearchTrialRow({hit, href}: {hit: UniversalSearchTrialHit; href: string | null}) {
    const small = [
        hit.display_name || null,
        hit.frequency,
        hit.estimated_minutes && hit.estimated_minutes > 0 ? `${hit.estimated_minutes} min` : null
    ].filter(Boolean).join(" · ");
    const body = (
        <div className="min-w-0">
            <h3 className="line-clamp-2 font-sans text-[1.0625rem] font-semibold text-white">{hit.title}</h3>
            {hit.objective ? <p className="mt-0.5 line-clamp-3 leading-7 text-ink-200">{hit.objective}</p> : null}
            {small ? <p className="mt-0.5 text-[0.9375rem] text-ink-300">{small}</p> : null}
        </div>
    );
    return href ? <Link href={href} className="row">{body}</Link> : <div className="row">{body}</div>;
}
