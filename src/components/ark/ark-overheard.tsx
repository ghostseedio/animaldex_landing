"use client";

/**
 * The strip on an animal's Ark card: its latest overheard conversations, each
 * with "Hear it" (DESIGN §7.2). Draws nothing with the switch off or when it
 * has none. Loaded only with the card, never with the Ark page.
 */

import {useCallback, useEffect, useState} from "react";
import ArkSpeciesIcon from "@/app/[locale]/(composited)/ark/ark-species-icon";
import {arkNamedIconUrl} from "@/lib/ark-named-icon";
import ArkDialoguePlayer from "@/components/ark/ark-dialogue-player";
import {
    arkDialogueArtSlug,
    arkDialogueTitle,
    arkDialogueWords,
    decodeArkDialogueList,
    type ArkDialogueSummary,
    type ArkDialogueWords
} from "@/lib/ark-dialogue";

type Strip = {items: ArkDialogueSummary[]; words: ArkDialogueWords};

/** The switch answered off: nothing more is asked on this page. */
let off = false;

export default function ArkOverheard({animalId, locale}: {animalId: string; locale: string}) {
    const [strip, setStrip] = useState<Strip | null>(null);
    const [open, setOpen] = useState<{id: string; hear: boolean} | null>(null);
    const close = useCallback(() => setOpen(null), []);

    useEffect(() => {
        if (off) return;
        const abort = new AbortController();
        fetch(`/api/ark/dialogues?animal=${encodeURIComponent(animalId)}&limit=3&locale=${encodeURIComponent(locale)}`, {signal: abort.signal})
            .then((response) => response.json())
            .then((body) => {
                if (body?.available === false) off = true;
                if (!body?.available) return;
                setStrip({items: decodeArkDialogueList(body.data), words: arkDialogueWords(body.words, null)});
            })
            .catch(() => {});
        return () => abort.abort();
    }, [animalId, locale]);

    if (!strip?.items.length) return null;
    const {items, words} = strip;
    return (
        <section aria-label={words.title} data-ark-overheard="" className="-mx-4 mt-2 border-y border-white/10 md:-mx-8">
            <ul className="flex snap-x snap-mandatory overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                {items.map((item) => (
                    <li key={item.id} className={`shrink-0 snap-start [&:first-child>button]:ps-4 md:[&:first-child>button]:ps-8 ${items.length > 1 ? "w-[88%] border-r border-white/10 sm:w-auto sm:min-w-[22rem] sm:flex-1 sm:last:border-r-0" : "w-full"}`}>
                        <button
                            type="button"
                            onClick={() => setOpen({id: item.id, hear: item.voiceState === "voiced"})}
                            className="flex min-h-[48px] w-full items-center gap-2.5 py-2 pe-3 ps-3 text-start transition-colors hover:bg-white/[0.05] focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary-300"
                        >
                            <span aria-hidden="true" className="flex shrink-0 -space-x-2">
                                {item.speakers.slice(0, 2).map((species, at) => (
                                    <span key={at} className={`h-8 w-8 rounded-full ${item.who[at]?.mine ? "ring-2 ring-primary-300" : ""}`}>
                                        <ArkSpeciesIcon src={arkNamedIconUrl(arkDialogueArtSlug(species))} size={32} className="h-8 w-8 object-contain" />
                                    </span>
                                ))}
                            </span>
                            <span className="min-w-0 flex-1">
                                <span className="line-clamp-2 text-[11px] font-bold uppercase tracking-wide text-ink-300">{words.heard} · {arkDialogueTitle(item, words)}</span>
                                <span lang="en" dir="auto" className="line-clamp-2 text-[13px] leading-snug text-ink-100">{item.firstLine}</span>
                            </span>
                            <span className="shrink-0 text-[12.5px] font-bold text-primary-300">{item.voiceState === "text_only" ? words.readIt : words.hearIt}</span>
                        </button>
                    </li>
                ))}
            </ul>
            {open ? <ArkDialoguePlayer id={open.id} hear={open.hear} locale={locale} words={words} onClose={close} /> : null}
        </section>
    );
}
