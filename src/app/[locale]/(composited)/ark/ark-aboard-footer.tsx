"use client";

import React, {useMemo} from "react";
import Link from "@/app/[locale]/_components/link";
import ArkLostList from "@/app/[locale]/(composited)/ark/ark-lost-list";
import ArkAloneList from "@/app/[locale]/(composited)/ark/ark-alone-list";
import {arkLostWords} from "@/lib/ark-extinct";
import {arkAloneWords} from "@/lib/ark-mate-wanted";
import type {ArkWords} from "@/lib/ark-words";

const FOCUS = "focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[#c8fa63]";

/**
 * After the living: Lost from the Ark (the species the server logged as gone; hidden until its read answers), Alone (mate
 * wanted, DECISIONS 573: the kinds with one animal aboard that a mate can still save; hidden while off) and Endangered now
 * (its own lazily loaded route: a plain link, no code of its own in this page). The list's foot in the apps' embed; on
 * /ark the toolbar's More menu holds it (the owner's UI clean-up, 12-05).
 */
export default function ArkAboardFooter({words, locale}: {words: ArkWords; locale: string}) {
    const lostWords = useMemo(() => arkLostWords(words.lost), [words.lost]);
    const aloneWords = useMemo(() => arkAloneWords(words.alone), [words.alone]);
    return (
        <>
            <ArkLostList words={lostWords} locale={locale} />
            <ArkAloneList words={aloneWords} locale={locale} />
            <Link
                href="/ark/endangered"
                data-ark-endangered-link=""
                className={`flex min-h-11 w-full items-center gap-2 border-t border-white/[0.08] px-3.5 text-left text-[12px] font-bold text-white/70 transition-colors hover:bg-white/[0.06] hover:text-white md:min-h-9 ${FOCUS}`}
            >
                <span aria-hidden="true" className="h-1.5 w-1.5 shrink-0 rounded-full bg-[#f2c14e]" />
                <span className="flex-1">{words.endangered?.title || "Endangered now"}</span>
                <span aria-hidden="true" className="opacity-75 rtl:rotate-180">→</span>
            </Link>
        </>
    );
}
