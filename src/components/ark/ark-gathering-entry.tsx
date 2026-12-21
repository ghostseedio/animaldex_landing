"use client";

/**
 * "Gather nearby animals" on the owner's own Ark card (lane gather-srv; one entry since
 * 2026-12-19, as iOS: the sheet has an optional "Ask them something…" field, empty gathers
 * them, a question asks them). Loaded when the card's More opens, so the Ark page
 * does not carry it; nothing shows unless gatherings are on for this reader.
 */

import {useArkGatheringOn} from "@/components/ark/ark-gathering-access";
import {openArkTalk} from "@/components/ark/ark-talk-store";
import {arkGatheringButtons} from "@/lib/ark-gathering";

/** GATHER-LIVE: the gathering opens in the chat panel on the right, like any chat (owner 2026-12-21). */
export default function ArkGatheringEntry({animalId, name, locale, modelSlug = null}: {animalId: string; name: string; locale: string; modelSlug?: string | null}) {
    const on = useArkGatheringOn();
    if (!on) return null;
    const words = arkGatheringButtons(locale);
    const button = "min-h-[2.5rem] flex-1 border border-primary-400/60 px-3 py-2 text-[12.5px] font-bold leading-snug text-primary-100 transition-colors hover:bg-primary-400/15 md:flex-none";
    return (
        <div className="mt-2.5 flex gap-2 md:pl-[3.75rem]" data-testid="ark-card-gather">
            <button type="button" onClick={() => openArkTalk({animalId, name, modelSlug, gathering: {}})} className={button}>{words.gather}</button>
        </div>
    );
}
