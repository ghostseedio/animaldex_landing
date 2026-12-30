"use client";

/* eslint-disable @next/next/no-img-element -- capture photos keep their credit only through their own route */
import Link from "@/app/[locale]/_components/link";
import type {LocationCaptureSetting} from "@/data/location-captures";
import {discoverPostPath} from "@/lib/discover-post";
import {fillLocationsWords} from "@/lib/page-locations-words";

export type CaptureCard = {
    id: string;
    slug: string;
    animal: string;
    setting: LocationCaptureSetting;
    area: string;
    month: string;
    /** "by Kathia". */
    by: string;
    handle?: string;
};

type LocationCaptureProofSectionProps = {
    locale: string;
    labels: {
        title: string;
        description: string;
        speciesTitle: string;
        speciesDescription: string;
        featuredTitle: string;
        settings: Record<LocationCaptureSetting, string | null>;
        /** "{animal} photographed in {area} by an AnimalDex user". */
        imageAlt: string;
        /** "{count} captures", and the words for a single one. */
        speciesCount: string;
        speciesCountOne: string;
        footnote: string;
    };
    stats: [value: string, label: string][];
    cards: CaptureCard[];
    species: [slug: string, name: string, count: number][];
};

/**
 * Real captures logged inside the location's area, snapshotted at build time. Photos come straight from
 * /api/capture-images (a redirect to signed storage), never through the Next image optimizer, which cannot follow that
 * redirect. A client component for its weight only: the page's data then holds the few facts of a card, not its markup.
 */
export default function LocationCaptureProofSection({locale, labels, stats, cards, species}: LocationCaptureProofSectionProps) {
    return (
        <section id="field-proof" className="scroll-mt-24" aria-labelledby="location-capture-proof">
            <h2 id="location-capture-proof" className="part-title">{labels.title}</h2>
            <p className="part-intro">{labels.description}</p>

            <dl className="mt-4 flex flex-wrap gap-x-6 gap-y-1 text-[0.9375rem] text-ink-300 [&_dd]:font-semibold [&_dd]:text-white">
                {stats.map(([value, label]) => (
                    // The number stands before its word; in the page's text the word comes first, as a <dl> has it.
                    <div key={label} className="flex flex-row-reverse gap-1.5">
                        <dt>{label}</dt>
                        <dd>{value}</dd>
                    </div>
                ))}
            </dl>

            {cards.length > 0 ? (
                <>
                    <h3 className="part-title-sm mt-7">{labels.featuredTitle}</h3>
                    <ul className="tiles tiles-photo mt-4 [&_div>a]:mt-2 [&_div>a]:text-[1.0625rem] [&_div>a]:font-semibold [&_div>a]:leading-6 [&_div>a]:text-white [&_div>p]:!mt-0.5 [&_img]:!aspect-square [&_p>a]:!inline [&_p>a]:underline [&_p>a]:underline-offset-4">
                        {cards.map((card) => (
                            <li key={card.id}>
                                <Link href={discoverPostPath(`capture-${card.id}`)}>
                                    <img
                                        src={`/api/capture-images/${encodeURIComponent(card.id)}`}
                                        alt={fillLocationsWords(labels.imageAlt, {animal: card.animal, area: card.area})}
                                        width={640}
                                        height={640}
                                        loading="lazy"
                                        decoding="async"
                                    />
                                </Link>
                                <div>
                                    <Link href={`/animals/${card.slug}`}>{card.animal}</Link>
                                    <p>{[labels.settings[card.setting], card.area, card.month].filter(Boolean).join(" · ")}</p>
                                    <p>{card.handle ? <Link href={`/u/${card.handle}`}>{card.by}</Link> : card.by}</p>
                                </div>
                            </li>
                        ))}
                    </ul>
                </>
            ) : null}

            <details className="fold mt-7 border-t border-white/10">
                <summary><h3>{labels.speciesTitle}</h3></summary>
                <div className="!max-w-none">
                    <p>{labels.speciesDescription}</p>
                    <ul className="mt-3 flex flex-wrap gap-2 text-sm font-semibold text-ink-100 [&_a:hover]:bg-white/[0.14] [&_a]:inline-flex [&_a]:min-h-11 [&_a]:items-center [&_a]:gap-2 [&_a]:rounded-tag [&_a]:bg-white/[0.08] [&_a]:px-2.5 [&_span]:font-normal [&_span]:text-ink-300">
                        {species.map(([slug, name, count]) => (
                            <li key={slug}>
                                <Link href={`/animals/${slug}`}>
                                    {`${name} `}
                                    <span>{count === 1 ? labels.speciesCountOne : fillLocationsWords(labels.speciesCount, {count: count.toLocaleString(locale)})}</span>
                                </Link>
                            </li>
                        ))}
                    </ul>
                </div>
            </details>

            <p className="label-sm mt-4 max-w-[44rem]">{labels.footnote}</p>
        </section>
    );
}
