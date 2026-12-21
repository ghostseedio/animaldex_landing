"use client";

import {arkAroundAnimal, useArkAround} from "@/components/ark/use-ark-around";
import {useArkMatchWords} from "@/components/ark/use-ark-match-words";
import type {ArkLife} from "@/lib/ark-life";
import {arkAroundDayNow, arkFamilyLine} from "@/lib/ark-panel-lines";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * "Its family" in the card's life story (PARITY-GAPS): the focus panel's own family line (`arkFamilyLine`), one line of separate pieces in iOS's
 * words: its live broods first, then "Young: 2 · Grandchildren: 1 · Later generations: 3 · Alive now: 2" from the life read's lineage. One row of
 * the story's list; nothing when there is no lineage read and no brood.
 */
export default function ArkCardFamily({animalId, life, locale}: {animalId: string; life: Pick<ArkLife, "lineage"> | null; locale: string}) {
    const words = useArkMatchWords(locale);
    const {read} = useArkAround(UUID.test(animalId) ? arkAroundAnimal(animalId) : null, locale);
    const family = arkFamilyLine(read?.broods ?? [], life?.lineage ?? null, {arkDay: read ? arkAroundDayNow(read) : null, words, locale});
    if (!family) return null;
    return (
        <div data-testid="ark-card-family" className="flex min-w-0 gap-2 border-b border-line-300/60 pb-1.5">
            <dt className="w-[6.5rem] shrink-0 text-ink-400">{words.focusFamilyTitle}</dt>
            <dd className="min-w-0 font-semibold text-ink-100">{family}</dd>
        </div>
    );
}
