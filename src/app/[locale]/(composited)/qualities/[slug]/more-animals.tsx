"use client";

import {usePlainLinks} from "@/app/[locale]/(composited)/locations/_components/use-plain-links";
import {unpackNames} from "@/lib/compact-names";

/** The animals a quality page has no card for, packed (src/lib/compact-names.ts): each name leads to its lesson. */
export default function MoreAnimals({animals}: {animals: string}) {
    return (
        <ul
            onClick={usePlainLinks()}
            className="mt-6 gap-x-6 text-sm sm:columns-2 lg:columns-3 xl:columns-4 [&_a:hover]:text-primary-100 [&_a]:font-semibold [&_a]:text-ink-100 [&_li]:break-inside-avoid [&_li]:py-1"
        >
            {unpackNames(animals).map(([slug, name]) => <li key={slug}><a href={`/animal-powers/${slug}`}>{name}</a></li>)}
        </ul>
    );
}
