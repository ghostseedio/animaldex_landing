import type {ReactNode} from "react";
import type {ArkSnapshot} from "@/ark-scene/types";
import ArkCredits from "@/app/[locale]/(composited)/ark/ark-credits";
import ArkSpeciesList from "@/app/[locale]/(composited)/ark/ark-species-list";
import {arkRankedSpecies} from "@/lib/ark-population-change";
import {fillArkWords, type ArkWords} from "@/lib/ark-words";

/**
 * /ark in words, rendered on the server (Part 4d): what the Ark is, how
 * animals arrive, the live counts, how stored diets and breeding drive it,
 * and every species aboard with a link to its page. Search engines and
 * readers without WebGL get the Ark from here; the 3D world above is the
 * same Ark drawn.
 *
 * What the Ark is stands open; how animals arrive, what drives their lives and the list of kinds aboard fold away, all of
 * it in the page from the start (the browser's own <details>).
 *
 * Decision 239: the population overlay over the world is the list of who is aboard now, so the long list by region
 * that stood here is a compact one, folded: every species biggest first with its count, each linked to its page
 * (for search and for readers without WebGL), and a link up to the overlay. The list is one HTML string (decision
 * 246): a thousand server-rendered rows would otherwise be a thousand nodes in the page's payload for React to walk
 * on load; as a string it is one prop, never hydrated row by row.
 *
 * Counts and species only: never who brought an animal, never a problem or a chat.
 */

type Props = {
    snapshot: ArkSnapshot | null;
    words: ArkWords;
    locale: string;
    /** Species page slugs that exist and are indexable: only those are linked. */
    speciesPages: ReadonlyMap<string, string>;
    /** The pages that explain it (`ark-seo-summary.tsx`): beside the words, under them on a phone. */
    children: ReactNode;
};

function counted(count: number, one: string, other: string, locale: string): string {
    return count === 1 ? one : other.replace("{count}", count.toLocaleString(locale));
}

export default function ArkAbout({snapshot, words, locale, speciesPages, children}: Props) {
    const seo = words.seo;
    const species = arkRankedSpecies(snapshot);
    const number = (value: number) => value.toLocaleString(locale);
    const live = !snapshot
        ? words.unavailable
        : snapshot.counts.animals === 0
            ? words.empty
            : fillArkWords(seo.liveCounts, {
                animals: counted(snapshot.counts.animals, words.animalsOne, words.animalsOther, locale),
                species: counted(snapshot.counts.species, words.speciesOne, words.speciesOther, locale)
            });
    return (
        <section aria-labelledby="ark-about" className="mx-auto grid w-full max-w-[88rem] grid-cols-1 gap-x-16 gap-y-14 px-4 pt-14 md:px-8 md:pt-20 lg:grid-cols-2">
            <div className="min-w-0">
                <h2 id="ark-about" className="part-title">{seo.aboutTitle}</h2>
                <p className="part-intro">{seo.aboutBody}</p>
                <p className="mt-3 max-w-[44rem] font-semibold leading-7 text-white">{live}</p>
                <div className="mt-6 border-t border-white/10">
                    <details className="fold">
                        <summary><h3>{seo.arriveTitle}</h3></summary>
                        <p>{seo.arriveBody}</p>
                    </details>
                    <details className="fold">
                        <summary><h3>{seo.lifeTitle}</h3></summary>
                        <div className="[&_p+p]:mt-3">
                            <p>{seo.lifeBody}</p>
                            <p>{seo.lifeRules}</p>
                            <p>{seo.lifeNote}</p>
                            <ArkCredits lead={seo.dataCredits} />
                        </div>
                    </details>
                    <details className="fold">
                        <summary>
                            <h3>{species.length ? fillArkWords(words.hud.allSpecies, {count: number(species.length)}) : seo.listTitle}</h3>
                        </summary>
                        {species.length ? (
                            <div className="!max-w-none">
                                <p>
                                    {words.hud.listIntro}{" "}
                                    {/* The overlay over the world opens at its hash (`ark-population-hud.tsx`). */}
                                    <a href="#ark-aboard" className="link whitespace-nowrap">{words.hud.openList}</a>
                                </p>
                                <ArkSpeciesList species={species} locale={locale} speciesPages={speciesPages} />
                            </div>
                        ) : (
                            <p>{snapshot ? words.empty : words.unavailable}</p>
                        )}
                    </details>
                </div>
            </div>
            {children}
        </section>
    );
}
