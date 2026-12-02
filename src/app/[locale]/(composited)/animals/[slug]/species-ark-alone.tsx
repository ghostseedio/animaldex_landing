"use client";

import {useEffect, useState} from "react";
import {AppDownloadLink} from "@/components/store/store-link";
import {arkAloneDetail, arkAloneOf, fetchArkAlone, type ArkAlone, type ArkAloneWords} from "@/lib/ark-mate-wanted";

/**
 * A species page's "Last of its kind aboard" line (DECISIONS 573, mate wanted): while the server says this kind has only
 * one animal aboard and a mate can still save it, "Last of its kind aboard · About 14 days of life left · needs a zoo or
 * aquarium capture" and the page's own app link ("Photograph one in the app"). Read in the browser
 * (`/api/ark/mate-wanted`, cached five minutes), so the page itself stays static; nothing while it is not alone, the
 * switch is off, or the read is not there.
 */
type Props = {speciesProfileId: string | null; slug: string; words: ArkAloneWords; locale: string};

export default function SpeciesArkAlone({speciesProfileId, slug, words, locale}: Props) {
    const [entry, setEntry] = useState<ArkAlone | null>(null);
    useEffect(() => {
        let live = true;
        void fetchArkAlone().then((answer) => {
            if (live && answer.available) setEntry(arkAloneOf(answer.alone, {speciesProfileId, slug}));
        });
        return () => {
            live = false;
        };
    }, [slug, speciesProfileId]);
    if (!entry) return null;
    return (
        <div className="mt-3 flex max-w-3xl flex-col items-start gap-3 border-l-2 border-[#c8fa63] pl-4" data-ark-alone={entry.place}>
            <div>
                <p className="text-xs font-bold uppercase tracking-[0.16em] text-primary-100">{words.line}</p>
                <p className="mt-1 text-base text-ink-200 tabular-nums">{arkAloneDetail(words, entry, locale)}</p>
            </div>
            <AppDownloadLink placement="species_card" className="inline-flex min-h-11 items-center gap-2 rounded-full bg-primary-400 px-5 text-sm font-bold text-canvas-950 transition-colors hover:bg-primary-300">
                {words.captureInApp}
                <span aria-hidden="true">→</span>
            </AppDownloadLink>
        </div>
    );
}
