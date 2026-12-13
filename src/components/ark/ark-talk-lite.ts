"use client";

/**
 * Ark Lite's Talk tap (`lite-view.ts`'s `onTalk`): with the switch on, the
 * animal itself answers here, in a sheet; off, the tap follows its link to
 * the species' chat as before. Loaded with Lite, not with the page.
 */

import {openArkTalk} from "@/components/ark/ark-talk-store";
import {loadAppFeatureFlag} from "@/components/use-app-feature-flag";
import {ARK_TALK_FLAG} from "@/lib/ark-talk";

export async function arkLiteTalk() {
    const on = await loadAppFeatureFlag(ARK_TALK_FLAG).catch(() => false);
    return (animal: {id: string; model_slug: string; name: string}): boolean => {
        if (!on) return false;
        openArkTalk({animalId: animal.id, name: animal.name, modelSlug: animal.model_slug || null});
        return true;
    };
}
