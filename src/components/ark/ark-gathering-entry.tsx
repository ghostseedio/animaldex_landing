"use client";

/**
 * "Gather nearby animals" on the owner's own Ark card (lane gather-srv; one entry since
 * 2026-12-19, as iOS: the sheet has an optional "Ask them something…" field, empty gathers
 * them, a question asks them). Loaded when the card's More opens, so the Ark page
 * does not carry it; nothing shows unless gatherings are on for this reader.
 */

import {lazy, Suspense, useState} from "react";
import {useArkGatheringOn} from "@/components/ark/ark-gathering-access";
import {arkGatheringButtons, type ArkGatheringKind} from "@/lib/ark-gathering";

const ArkGatheringSheet = lazy(() => import("@/components/ark/ark-gathering-sheet"));

export default function ArkGatheringEntry({animalId, name, locale}: {animalId: string; name: string; locale: string}) {
    const on = useArkGatheringOn();
    const [kind, setKind] = useState<ArkGatheringKind | null>(null);
    if (!on) return null;
    const words = arkGatheringButtons(locale);
    const button = "min-h-[2.5rem] flex-1 border border-primary-400/60 px-3 py-2 text-[12.5px] font-bold leading-snug text-primary-100 transition-colors hover:bg-primary-400/15 md:flex-none";
    return (
        <div className="mt-2.5 flex gap-2 md:pl-[3.75rem]" data-testid="ark-card-gather">
            <button type="button" onClick={() => setKind("gather")} className={button}>{words.gather}</button>
            {kind ? (
                <Suspense fallback={null}>
                    <ArkGatheringSheet target={{animalId}} name={name} locale={locale} initialKind={kind} onClose={() => setKind(null)} />
                </Suspense>
            ) : null}
        </div>
    );
}
