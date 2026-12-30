"use client";

/** "Hear it" under a conversation on /ark/overheard: the player, loaded only when asked for. */

import {lazy, Suspense, useCallback, useState} from "react";
import type {ArkDialogueWords} from "@/lib/ark-dialogue";

const ArkDialoguePlayer = lazy(() => import("@/components/ark/ark-dialogue-player"));

export default function ArkOverheardHear({id, locale, words, voiced}: {id: string; locale: string; words: ArkDialogueWords; voiced: boolean}) {
    const [open, setOpen] = useState(false);
    const close = useCallback(() => setOpen(false), []);
    return (
        <>
            <button type="button" onClick={() => setOpen(true)} data-ark-overheard-hear="" className="btn btn-second btn-sm mt-4">
                {words.hearIt}
            </button>
            {open ? <Suspense fallback={null}><ArkDialoguePlayer id={id} hear={voiced} locale={locale} words={words} onClose={close} /></Suspense> : null}
        </>
    );
}
