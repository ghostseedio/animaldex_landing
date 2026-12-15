"use client";

import type SiteLink from "@/app/[locale]/_components/link";
import type {ArkStepSkill} from "@/lib/ark-life";
import {fillArkWords, type ArkWords} from "@/lib/ark-words";

const ENGLISH = {
    line: "Practise the {animal}'s lesson to make it a sharper hunter and harder to catch when you're not steering it",
    hunter: "Practise the {animal}'s lesson to make it a sharper hunter when you're not steering it",
    prey: "Practise the {animal}'s lesson to make it harder to catch when you're not steering it",
    boost: "Practised: sharper",
    button: "Practise it"
};

/**
 * Practise its Power (owner 12-04): on the card of an animal the reader owns (its descendants too), under its Power, while
 * ARK-FOOD's `step_skill` switch is on (the life read's `step_skill`, sent only then and only to its owner): a done step
 * on the owner's companion of its kind raises its skill while it is not steered, so a hunter catches more and prey is
 * caught less. The line says the part that is its: a hunter that is never prey "a sharper hunter", prey that never hunts
 * "harder to catch", else both. Never "survival" (ARK-FOOD measured no change in how long it lives). "Practised:
 * sharper" once it has practice, and a button to its chat, where a step is taken. Nothing without the server's word.
 */
export function arkPractiseLine(stepSkill: Pick<ArkStepSkill, "hunts" | "hunted">): "line" | "hunter" | "prey" {
    if (stepSkill.hunts && !stepSkill.hunted) return "hunter";
    if (stepSkill.hunted && !stepSkill.hunts) return "prey";
    return "line";
}

export default function ArkCardPractise({name, stepSkill, words, href, link: Link, onOpen = null}: {name: string; stepSkill: ArkStepSkill | null | undefined; words?: ArkWords["life"]["practise"]; href: string | null; link: typeof SiteLink; /** The Ark's page: its chat opens in the Ark's own panel (never a page that leaves the world); absent (the apps' embed): the link. */ onOpen?: (() => void) | null}) {
    if (!stepSkill || !href) return null;
    const buttonClass = "ms-auto inline-flex h-8 items-center bg-primary-400 px-3 text-[11.5px] font-bold text-black transition-colors hover:bg-primary-300 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-300";
    const w = {...ENGLISH, ...(words ?? {})};
    const which = arkPractiseLine(stepSkill);
    return (
        <div data-testid="ark-card-practise" data-line={which} data-practised={stepSkill.xp > 0 ? "1" : undefined} className="min-w-0 border border-white/10 bg-white/[0.03] px-3 py-2">
            <p className="text-[12px] leading-snug text-ink-200">{fillArkWords(w[which], {animal: name})}</p>
            <div className="mt-1.5 flex items-center gap-2">
                {stepSkill.xp > 0 ? <span className="text-[11.5px] font-bold text-primary-200">{w.boost}</span> : null}
                {onOpen ? <button type="button" onClick={onOpen} className={buttonClass}>{w.button}</button> : <Link href={href} className={buttonClass}>{w.button}</Link>}
            </div>
        </div>
    );
}
