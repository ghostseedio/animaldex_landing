"use client";

import {usePlainLinks} from "@/app/[locale]/(composited)/locations/_components/use-plain-links";
import {unpackNames} from "@/lib/compact-names";

/** The animals a quality page has no card for, packed (src/lib/compact-names.ts): each name leads to its lesson. */
export default function MoreAnimals({animals}: {animals: string}) {
    return (
        <ul
            onClick={usePlainLinks()}
            className="mt-4 columns-2 gap-x-6 text-[0.9375rem] leading-5 text-ink-200 lg:columns-3 xl:columns-4 [&_a:hover]:text-white [&_a]:block [&_a]:py-1.5 [&_li]:break-inside-avoid"
        >
            {unpackNames(animals).map(([slug, name]) => <li key={slug}><a href={`/animal-powers/${slug}`}>{name}</a></li>)}
        </ul>
    );
}
