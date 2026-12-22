"use client";

import {FocusBroodSection} from "@/components/ark/ark-focus-extras";
import {arkAroundAnimal, useArkAround} from "@/components/ark/use-ark-around";
import {useArkMatchWords} from "@/components/ark/use-ark-match-words";
import {arkAroundDayNow} from "@/lib/ark-panel-lines";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * A parent's brood on its card (PARITY-GAPS, owner 2026-12-21: web = iOS): the focus panel's own brood section, from the any-animal read
 * (`ark-around-me`), in iOS's words: a live brood says its stage and the time to the next one ("Eggs in the nest: 4" over "Hatching in about 2
 * days", "Pregnant · due in about 3 hours", "Eggs: 9" where there is no nest); one that ended says what became of it. Nothing for an animal with no
 * brood or while the read is not there. Loaded with the card, never with the page.
 */
export default function ArkCardBrood({animalId, locale}: {animalId: string; locale: string}) {
    const words = useArkMatchWords(locale);
    const {read} = useArkAround(UUID.test(animalId) ? arkAroundAnimal(animalId) : null, locale);
    if (!read || read.broods.length === 0) return null;
    return (
        <div data-testid="ark-card-brood" className="min-w-0">
            <FocusBroodSection broods={read.broods} arkDay={arkAroundDayNow(read)} locale={locale} words={words} />
        </div>
    );
}
