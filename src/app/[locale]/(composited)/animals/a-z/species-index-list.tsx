"use client";

import {Fragment, useMemo} from "react";
import {usePlainLinks} from "@/app/[locale]/(composited)/locations/_components/use-plain-links";
import {unpackNames} from "@/lib/compact-names";

export type SpeciesIndexListGroup = {
    id: string;
    title: string;
    note?: string;
    count: string;
    /** The group's animals A to Z, packed (src/lib/compact-names.ts). */
    animals: string;
};

/** "Égyptian Goose" stands under E. */
function firstLetter(name: string) {
    const letter = name.normalize("NFD").charAt(0).toUpperCase();
    return /[A-Z]/.test(letter) ? letter : "#";
}

/** Neighbours with the same first letter, in the order they come. */
function byLetter(animals: Array<[slug: string, name: string]>) {
    const letters: Array<{letter: string; animals: Array<[slug: string, name: string]>}> = [];
    for (const animal of animals) {
        const letter = firstLetter(animal[1]);
        const last = letters[letters.length - 1];
        if (last?.letter === letter) last.animals.push(animal);
        else letters.push({letter, animals: [animal]});
    }
    return letters;
}

/**
 * The whole list as plain links, a fold-out for each group: eight lines on a phone instead of sixty screens, with every
 * link in the page from the start. The jump target is inside the fold, so the browser opens it for a link that names it
 * (/animals/a-z#birds).
 *
 * A client component only for its weight: React writes a server component's 2,700 links into the page twice, in full, but
 * only the packed names of this one. For the same reason the looks are set once, on the wrapper, and not on every link.
 */
export default function SpeciesIndexList({groups}: {groups: SpeciesIndexListGroup[]}) {
    const lists = useMemo(() => groups.map((group) => ({...group, letters: byLetter(unpackNames(group.animals))})), [groups]);
    const openPlainLink = usePlainLinks();

    return (
        <div onClick={openPlainLink} className="border-t border-white/10 [&_a:hover]:text-primary-200 [&_a]:block [&_a]:break-words [&_a]:py-1.5 [&_h3]:mt-5 [&_h3]:font-display [&_h3]:text-xl [&_h3]:font-bold [&_h3]:text-ink-300 [&_ul]:columns-2 [&_ul]:gap-x-5 [&_ul]:text-base [&_ul]:leading-6 [&_ul]:text-ink-100 sm:[&_ul]:columns-3 lg:[&_ul]:columns-5">
            {lists.map((group) => (
                <details key={group.id} className="fold" suppressHydrationWarning>
                    <summary><h2>{`${group.title} (${group.count})`}</h2></summary>
                    <div id={group.id} className="!max-w-none scroll-mt-36">
                        {group.note ? <p className="max-w-[44rem]">{group.note}</p> : null}
                        {group.letters.map(({letter, animals}) => (
                            <Fragment key={letter}>
                                <h3>{letter}</h3>
                                <ul>
                                    {animals.map(([slug, name]) => <li key={slug}><a href={`/animals/${slug}`}>{name}</a></li>)}
                                </ul>
                            </Fragment>
                        ))}
                    </div>
                </details>
            ))}
        </div>
    );
}
