"use client";

/**
 * Ark Lite's Talk tap (`lite-view.ts`'s `onTalk`): with the switch on, the
 * animal itself answers here, in a sheet; off, there is no handler, so the tap
 * follows its link to the species' chat as before. Loaded with Lite, not with
 * the page.
 */

import {openArkTalk} from "@/components/ark/ark-talk-store";
import {loadArkTalkOn} from "@/components/ark/ark-talk-access";

export async function arkLiteTalk() {
    const on = await loadArkTalkOn();
    if (!on) return null;
    return (animal: {id: string; model_slug: string; name: string}): boolean => {
        openArkTalk({animalId: animal.id, name: animal.name, modelSlug: animal.model_slug || null});
        return true;
    };
}
