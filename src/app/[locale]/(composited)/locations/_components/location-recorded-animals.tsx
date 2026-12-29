"use client";

import {usePlainLinks} from "@/app/[locale]/(composited)/locations/_components/use-plain-links";
import {animalLinksHtml} from "@/lib/location-animal-list";

type LocationRecordedAnimalsProps = {
    title: string;
    intro: string;
    source: {label: string; name: string; url: string; text: string};
    /** Heading ("Mammals"), number of animals, and the animals themselves as `packAnimals` writes them. */
    groups: [label: string, count: string, packed: string][];
};

/**
 * Every AnimalDex animal with open sighting records in the place, as plain links.
 *
 * A client component for its weight, not for its behaviour. Next.js sends what a server component draws a second time
 * for React; from a client component it sends only the props, which here are the packed names. The links are in the
 * server's HTML either way.
 */
export default function LocationRecordedAnimals({title, intro, source, groups}: LocationRecordedAnimalsProps) {
    const openPlainLink = usePlainLinks();

    return (
        <section
            id="all-animals"
            onClick={openPlainLink}
            aria-labelledby="location-all-animals"
            className="scroll-mt-28 border border-line-300 bg-surface-900/75 p-5 md:p-6 [&_a:hover]:text-primary-200 [&_h3]:mt-6 [&_h3]:font-display [&_h3]:text-2xl [&_h3]:font-bold [&_h3]:text-white [&_h3_span]:text-ink-400"
        >
            <h2 id="location-all-animals" className="font-display text-3xl font-bold text-white md:text-4xl">{title}</h2>
            <p className="mt-3 max-w-4xl text-base leading-7 text-ink-300 md:text-lg">{intro}</p>
            {groups.map(([label, count, packed]) => (
                <div key={label}>
                    <h3>{label} <span>{count}</span></h3>
                    <p className="mt-2 text-base leading-8 text-ink-100" dangerouslySetInnerHTML={{__html: animalLinksHtml(packed)}} />
                </div>
            ))}
            <p className="mt-6 text-sm leading-6 text-ink-400">
                {source.label} <a href={source.url} className="underline underline-offset-4">{source.name}</a>, {source.text}
            </p>
        </section>
    );
}
