"use client";

import type SiteLink from "@/app/[locale]/_components/link";
import {fillArkWords, type ArkWords} from "@/lib/ark-words";

const ENGLISH = {line: "Practise the {animal}'s Power to improve its survival when you're not controlling it", boost: "Practised: +{n}% skill", button: "Practise it"};

/**
 * Practise its Power (owner 12-04): on the card of an animal the reader owns (its descendants too), under its Power, once
 * ARK-FOOD's `step_skill` switch is on (the life read's `step_skill`, sent only then and only to its owner): a done step
 * on the owner's companion of its kind raises its skill while it is not steered. Its current boost when it has one, and
 * a button to its chat, where a step is taken. Nothing without the server's word.
 */
export default function ArkCardPractise({name, stepSkill, words, href, link: Link}: {name: string; stepSkill: {boost_pct: number | null} | null | undefined; words?: ArkWords["life"]["practise"]; href: string | null; link: typeof SiteLink}) {
    if (!stepSkill || !href) return null;
    const w = {...ENGLISH, ...(words ?? {})};
    return (
        <div data-testid="ark-card-practise" data-boost={stepSkill.boost_pct ?? undefined} className="min-w-0 border border-white/10 bg-white/[0.03] px-3 py-2">
            <p className="text-[12px] leading-snug text-ink-200">{fillArkWords(w.line, {animal: name})}</p>
            <div className="mt-1.5 flex items-center gap-2">
                {stepSkill.boost_pct ? <span className="text-[11.5px] font-bold tabular-nums text-primary-200">{fillArkWords(w.boost, {n: stepSkill.boost_pct})}</span> : null}
                <Link href={href} className="ms-auto inline-flex h-8 items-center bg-primary-400 px-3 text-[11.5px] font-bold text-black transition-colors hover:bg-primary-300 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-300">{w.button}</Link>
            </div>
        </div>
    );
}
