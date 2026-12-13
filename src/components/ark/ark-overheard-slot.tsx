"use client";

/**
 * Where an animal's overheard conversations go on its Ark card
 * (ark-talk-others DESIGN §6, §7). The strip and the player are loaded when a
 * card opens, so the Ark page does not carry them; behind
 * `ark_animal_dialogues` (the route answers unavailable while it is off).
 */

import {lazy, Suspense} from "react";

const ArkOverheard = lazy(() => import("@/components/ark/ark-overheard"));

export default function ArkOverheardSlot({animalId, locale}: {animalId: string; locale: string}) {
    return (
        <Suspense fallback={null}>
            <ArkOverheard key={animalId} animalId={animalId} locale={locale} />
        </Suspense>
    );
}
