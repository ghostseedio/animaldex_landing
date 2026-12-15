"use client";

/**
 * Ark Lite's Talk tap (`lite-view.ts`'s `onTalk`): it opens the Ark's one chat panel (`ark-talk-host.tsx`), as every Talk
 * on the Ark does, so the tap never leaves the page. The panel talks to the animal itself where `ark_talk_others` is on for
 * this reader, else to its kind; `arkLiteTalks` says which, and whether the rows of other people's animals get their own
 * Talk button. Loaded with Lite, not with the page.
 */

import {openArkTalk, arkTalkTargetOf} from "@/components/ark/ark-talk-store";
import {loadArkTalkOn} from "@/components/ark/ark-talk-access";

/** A Talk tap in Lite: true, it was handled (the link then does not navigate). */
export function arkLiteTalk(animal: {id: string; model_slug: string; name: string}): boolean {
    openArkTalk(arkTalkTargetOf(animal, false));
    return true;
}

/** Whether other people's animals answer for themselves for this reader (the public switch, or a tester): their rows get a Talk button. */
export function arkLiteTalksToOthers(): Promise<boolean> {
    return loadArkTalkOn();
}
