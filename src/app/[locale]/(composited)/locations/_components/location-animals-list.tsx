"use client";

/* eslint-disable @next/next/no-img-element -- species pictures come from the artwork store, ready-made */
import Link from "@/app/[locale]/_components/link";
import TierBadge from "@/app/[locale]/(composited)/rankings/_components/tier-badge";
import {fillLocationsWords} from "@/lib/page-locations-words";
import {speciesImagePath} from "@/lib/species-image-path";

/** One animal of the guide's own choice. Short names: a guide has up to sixty of these, and each is sent with the page. */
export type LocationAnimalCard = {
    slug: string;
    name: string;
    /** The scientific name, for the picture's description. */
    latin?: string;
    why: string;
    /** How likely it is to be seen in this place. The only word on rarity here: how rare it is in the world is on its own page. */
    note?: string;
    /** The picture, when the animal has none of its own and borrows a relative's. */
    art?: string;
    /** Battle tier, only while the site shows it (battle-visibility.ts). */
    tier?: string;
};

type LocationAnimalsListProps = {
    title: string;
    rarityLabel: string;
    /** "{count} more", over the animals after the first ones. */
    moreLabel: string;
    items: LocationAnimalCard[];
};

/** Shown at once; a guide with more folds the rest away. */
const FIRST = 9;

/** The animals the guide sends you to look for. A client component so that the page's data carries each text once, without markup. */
export default function LocationAnimalsList({title, rarityLabel, moreLabel, items}: LocationAnimalsListProps) {
    const list = (animals: LocationAnimalCard[]) => (
        <ul className="picks [&_b]:font-semibold [&_b]:text-white [&_h3]:flex [&_h3]:flex-wrap [&_h3]:items-center [&_h3]:gap-x-2">
            {animals.map(({slug, name, latin, why, note, art, tier}) => (
                <li key={slug}>
                    <Link href={`/animals/${slug}`}>
                        <img src={art ?? speciesImagePath(slug)} alt={latin ? `${name} (${latin})` : name} width={64} height={64} loading="lazy" decoding="async" />
                        <div>
                            <h3>{name}{" "}{tier ? <TierBadge tier={tier} size="sm" /> : null}</h3>
                            <p>{why}</p>
                            {note ? <p><b>{`${rarityLabel}: `}</b>{note}</p> : null}
                        </div>
                    </Link>
                </li>
            ))}
        </ul>
    );
    // A fold for two or three animals would be more trouble than the animals.
    const first = items.length > FIRST + 3 ? FIRST : items.length;

    return (
        <section>
            <h2 className="part-title">{title}</h2>
            <div className="mt-5">{list(items.slice(0, first))}</div>
            {first < items.length ? (
                <details className="fold border-t border-white/10">
                    <summary>{fillLocationsWords(moreLabel, {count: items.length - first})}</summary>
                    <div className="!max-w-none">{list(items.slice(first))}</div>
                </details>
            ) : null}
        </section>
    );
}
