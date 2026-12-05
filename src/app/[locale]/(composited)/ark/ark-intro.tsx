import type {ArkSnapshot} from "@/ark-scene/types";
import type {ArkIntroWords} from "@/lib/ark-words";
import {ArkMenuFill} from "@/app/[locale]/(composited)/_components/header-ark-section";

export type {ArkIntroWords};

/**
 * What was the band over the world (owner, 2026-11-14: "way too much text for casual viewers"; the owner again,
 * 2026-12-05, UI clean-up: "this entire top bar could be put into the main menu when on the Ark page, so we can remove
 * it from view"). Nothing of it is drawn over the world now:
 *
 * - the page's one heading, "AnimalDex Ark" (what people search for), and its short line stay for crawlers and screen
 *   readers only;
 * - the live figures (animals · species · people) and "How the Ark works" go into the site's menu (`ArkMenuFill`: the
 *   phone drawer's first section; from xl up, a button beside the language switch);
 * - the thriving / declining ticker is gone from /ark (the panel's sparklines a second time; the apps' embed keeps its
 *   own slot, `embed-ui-entry.tsx`).
 *
 * The world under it takes the whole screen less the header (`ARK_INTRO_HEIGHT` is none). Species and counts only:
 * never who brought one.
 */

/** The band's height: none (the world under it is the screen less the header, `ark-view.tsx`). */
export const ARK_INTRO_HEIGHT = "[--ark-intro-h:0px]";

export default function ArkIntro({words, counts, locale, howHref}: {
    words: ArkIntroWords;
    counts: ArkSnapshot["counts"] | null;
    locale: string;
    howHref: string;
}) {
    const number = (value: number) => value.toLocaleString(locale);
    const figures = counts && counts.animals
        ? [{value: number(counts.animals), label: words.animals}, {value: number(counts.species), label: words.species}, {value: number(counts.founders), label: words.people}]
        : null;
    return (
        // (-mt-8: the header's bottom margin, so the world starts right under the header.)
        <section aria-labelledby="ark-title" data-ark-intro="" className="-mt-8">
            <h1 id="ark-title" className="sr-only">{words.title}</h1>
            <p className="sr-only">{words.tagline}</p>
            <ArkMenuFill title={words.title} how={words.how} howHref={howHref} figures={figures} />
        </section>
    );
}
