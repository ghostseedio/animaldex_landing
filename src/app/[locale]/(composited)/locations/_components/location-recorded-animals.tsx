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
        <section id="all-animals" onClick={openPlainLink} aria-labelledby="location-all-animals" className="scroll-mt-24">
            <h2 id="location-all-animals" className="part-title">{title}</h2>
            <p className="part-intro">{intro}</p>
            <div className="mt-5 border-t border-white/10 [&_a:hover]:text-primary-200">
                {groups.map(([label, count, packed]) => (
                    <details key={label} className="fold">
                        <summary><h3>{label} <span className="font-medium text-ink-300">{count}</span></h3></summary>
                        <p className="!max-w-none !leading-8" dangerouslySetInnerHTML={{__html: animalLinksHtml(packed)}} />
                    </details>
                ))}
            </div>
            <p className="label-sm mt-4">
                {source.label} <a href={source.url} className="link">{source.name}</a>, {source.text}
            </p>
        </section>
    );
}
