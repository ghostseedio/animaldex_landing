"use client";

import {useEffect, useRef} from "react";
import Link from "@/app/[locale]/_components/link";
import type {SpeciesSystemDynamics} from "@/lib/system-dynamics";
import {useAnswer} from "@/lib/use-answer";
import SystemDynamicsPanel from "@/components/animal-detail/system-dynamics/system-dynamics-panel";
import SdInTheArk from "@/components/ark/sd-in-the-ark";

/**
 * Mounts System Dynamics on the Learn tab of both the public species page and
 * the owned capture card.
 *
 * The fetch is client-side because the public animal page is fully static
 * (`revalidate = false`), and because the Pro gate is per-viewer. The SUMMARY
 * card is core and everybody gets it; only the Explore destination it opens is
 * Pro, so the route withholds that prose from a locked viewer. A species with
 * no generated row renders nothing at all, exactly as on iOS.
 */
export default function SystemDynamicsSection({
    speciesProfileId,
    animalName,
    defersHeadlineToAnimalPower = false
}: {
    speciesProfileId: string | null | undefined;
    animalName: string;
    /** Set where an Animal Power band sits directly above and already prints the principle name. */
    defersHeadlineToAnimalPower?: boolean;
}) {
    // A failed load leaves the section blank rather than asserting that this species has no System Dynamics.
    const answer = useAnswer<{dynamics?: SpeciesSystemDynamics | null; locked?: boolean}>(
        speciesProfileId ? `/api/app/system-dynamics?speciesProfileId=${encodeURIComponent(speciesProfileId)}` : null
    );
    const dynamics = answer?.dynamics ?? null;
    const isLocked = Boolean(answer?.locked);

    // The Ark's card links here (`#system-dynamics`). A browser looks for the place at once, and it is drawn with the answer. (A
    // reader who has gone on by then, or was further down before a reload, stays where they are.)
    const place = useRef<HTMLDivElement>(null);
    const awaited = useRef(!answer);
    useEffect(() => {
        if (!dynamics || !awaited.current) return;
        awaited.current = false;
        if (window.location.hash === "#system-dynamics" && window.scrollY < window.innerHeight) place.current?.scrollIntoView();
    }, [dynamics]);

    if (!speciesProfileId) return null;

    // Its kind's day in the Ark beside its System Dynamics (lane ark-sd-align), and the anchor the Ark card links to.
    const inTheArk = dynamics ? <SdInTheArk speciesProfileId={speciesProfileId} sdPath={dynamics.waveform?.pathD ?? null} /> : null;

    if (isLocked && dynamics) {
        // The same card iOS shows a free viewer, with the upgrade in place of the
        // "Explore" affordance. The payload carries the signature, frequency
        // profile, waveform and closing line — the interpretation is withheld
        // server-side, so nothing gated is in the page.
        return (
            <div ref={place} id="system-dynamics" className="scroll-mt-24">
                <SystemDynamicsPanel
                    dynamics={dynamics}
                    animalName={animalName}
                    defersHeadlineToAnimalPower={defersHeadlineToAnimalPower}
                    locked
                    lockedAction={(
                        <Link href="/app/billing" className="btn btn-second btn-sm w-fit">Unlock with Pro</Link>
                    )}
                />
                {inTheArk}
            </div>
        );
    }

    if (!dynamics) return null;

    return (
        <div ref={place} id="system-dynamics" className="scroll-mt-24">
            <SystemDynamicsPanel
                dynamics={dynamics}
                animalName={animalName}
                defersHeadlineToAnimalPower={defersHeadlineToAnimalPower}
            />
            {inTheArk}
        </div>
    );
}
