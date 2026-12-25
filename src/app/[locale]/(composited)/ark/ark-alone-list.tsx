"use client";

import {useEffect, useId, useState} from "react";
import Link from "@/app/[locale]/_components/link";
import ArkSpeciesIcon from "@/app/[locale]/(composited)/ark/ark-species-icon";
import {ARK_PLACEHOLDER_ICON} from "@/ark-scene/placeholder-icon";
import {arkNamedIconUrl} from "@/lib/ark-named-icon";
import {arkAloneDetail, arkAloneFold, fetchArkAlone, type ArkAlone, type ArkAloneWords} from "@/lib/ark-mate-wanted";

/**
 * "Alone (n)" under the population overlay's living list, beside "Lost from the Ark" (DECISIONS 573, mate wanted): the
 * kinds with only one animal aboard that a mate can still save, fewest days left first, each with "About 14 days of life
 * left · needs a zoo or aquarium capture". A row opens the species page. Folded to one line at first; nothing at all
 * until `/api/ark/mate-wanted` answers with at least one (the switch off, or no read: hidden).
 */
const FOCUS = "focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[#c8fa63]";

function Row({one, words, locale}: {one: ArkAlone; words: ArkAloneWords; locale: string}) {
    const detail = arkAloneDetail(words, one, locale);
    const body = (
        <>
            <span className="flex h-6 w-6 shrink-0 items-center justify-center overflow-hidden rounded-full bg-[#f6f1e7]">
                <ArkSpeciesIcon src={one.modelSlug ? arkNamedIconUrl(one.modelSlug) : ARK_PLACEHOLDER_ICON} size={24} className="h-[84%] w-[84%] object-contain" />
            </span>
            <span className="min-w-0 flex-1">
                <span className="block truncate text-[13px] font-semibold leading-tight">{one.name}</span>
                <span className="mt-0.5 block truncate text-[11px] leading-tight text-white/70 tabular-nums">{detail}</span>
            </span>
        </>
    );
    const label = `${one.name}, ${words.line}, ${detail}`;
    const row = "flex min-h-11 w-full items-center gap-2.5 px-3.5 py-1.5 text-left";
    return (
        <li>
            {one.pageSlug ? (
                <Link href={`/animals/${one.pageSlug}`} aria-label={label} className={`${row} transition-colors hover:bg-white/[0.06] ${FOCUS}`}>{body}</Link>
            ) : (
                <div aria-label={label} className={row}>{body}</div>
            )}
        </li>
    );
}

export default function ArkAloneList({words, locale}: {words: ArkAloneWords; locale: string}) {
    const id = useId();
    const [list, setList] = useState<ArkAlone[]>([]);
    const [open, setOpen] = useState(false);
    useEffect(() => {
        let live = true;
        void fetchArkAlone().then((answer) => {
            if (live && answer.available) setList(answer.alone);
        });
        return () => {
            live = false;
        };
    }, []);
    if (!list.length) return null;
    const fold = arkAloneFold(words, list.length, locale);
    return (
        <div className="border-t border-white/[0.08]" data-ark-alone={list.length}>
            <button
                type="button"
                onClick={() => setOpen(!open)}
                aria-expanded={open}
                aria-controls={id}
                className={`flex min-h-11 w-full items-center gap-2 px-3.5 text-left text-[12px] font-bold text-white/70 transition-colors hover:bg-white/[0.06] hover:text-white md:min-h-9 ${FOCUS}`}
            >
                <span aria-hidden="true" className="h-1.5 w-1.5 shrink-0 rounded-full bg-[#c8fa63]" />
                <span className="flex-1 tabular-nums">{fold}</span>
                <svg viewBox="0 0 20 20" className={`h-3.5 w-3.5 shrink-0 opacity-75 transition-transform duration-200 motion-reduce:transition-none ${open ? "rotate-180" : ""}`} fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M5 7.5l5 5 5-5" />
                </svg>
            </button>
            <div id={id} hidden={!open}>
                <p className="px-3.5 pb-1 text-[11px] leading-snug text-white/70">{words.help}</p>
                <ul aria-label={fold} className="max-h-[22svh] overflow-y-auto md:max-h-[14rem] overscroll-contain pb-1 [scrollbar-width:thin]">
                    {list.map((one) => <Row key={one.speciesProfileId} one={one} words={words} locale={locale} />)}
                </ul>
            </div>
        </div>
    );
}
