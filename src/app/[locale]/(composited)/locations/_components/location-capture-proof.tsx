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
        eyebrow: string;
        title: string;
        description: string;
        speciesTitle: string;
        speciesDescription: string;
        featuredTitle: string;
        settings: Record<LocationCaptureSetting, string | null>;
        viewPost: string;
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

const SETTING_TONE: Record<LocationCaptureSetting, string> = {
    wild: "border-primary-400/40 bg-primary-400/10 text-primary-100",
    zoo: "border-sky-400/40 bg-sky-400/10 text-sky-100",
    farm: "border-amber-400/40 bg-amber-400/10 text-amber-100",
    unknown: "border-white/12 bg-white/[0.03] text-ink-200"
};

/** The cards' look, said once on the list. */
const CARDS = [
    "mt-4 grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-4",
    "[&>li]:flex [&>li]:flex-col [&>li]:overflow-hidden [&>li]:border [&>li]:border-line-400 [&>li]:bg-canvas-900/40 [&>li]:transition [&>li:hover]:border-primary-500/50",
    "[&>li>a]:block [&>li>a]:overflow-hidden [&>li>a]:border-b [&>li>a]:border-line-400 [&>li>a]:bg-canvas-900",
    "[&_img]:aspect-square [&_img]:w-full [&_img]:object-cover [&_img]:transition [&_img]:duration-300 [&>li:hover_img]:scale-[1.02] motion-reduce:[&_img]:transform-none",
    "[&>li>div]:flex [&>li>div]:flex-1 [&>li>div]:flex-col [&>li>div]:items-start [&>li>div]:gap-2 [&>li>div]:p-3 md:[&>li>div]:p-4",
    "[&_p]:text-xs [&_p]:leading-5 [&_p]:text-ink-400 [&_p:first-of-type]:text-ink-300 md:[&_p:first-of-type]:text-sm [&_a:hover]:text-primary-100"
].join(" ");

/**
 * Real captures logged inside the location's area, snapshotted at build time. Photos come straight from
 * /api/capture-images (a redirect to signed storage), never through the Next image optimizer, which cannot follow that
 * redirect. A client component for its weight only: the page's data then holds the few facts of a card, not its markup.
 */
export default function LocationCaptureProofSection({locale, labels, stats, cards, species}: LocationCaptureProofSectionProps) {
    return (
        <section id="field-proof" className="scroll-mt-28 border border-line-300 bg-surface-900/75 p-5 md:p-6" aria-labelledby="location-capture-proof">
            <p className="text-xs font-black uppercase tracking-[0.22em] text-primary-200">{labels.eyebrow}</p>
            <h2 id="location-capture-proof" className="mt-2 font-display text-3xl font-bold text-white md:text-4xl">{labels.title}</h2>
            <p className="mt-3 max-w-4xl text-base leading-7 text-ink-300 md:text-lg">{labels.description}</p>

            <dl className="mt-6 grid grid-cols-2 gap-3 md:grid-cols-4">
                {stats.map(([value, label]) => (
                    <div key={label} className="border border-line-400 bg-canvas-900/40 p-4">
                        <dd className="font-display text-3xl font-bold text-white md:text-4xl">{value}</dd>
                        <dt className="mt-1 text-xs font-semibold uppercase tracking-[0.16em] text-ink-300">{label}</dt>
                    </div>
                ))}
            </dl>

            {cards.length > 0 ? (
                <div className="mt-8">
                    <h3 className="font-display text-2xl font-bold text-white">{labels.featuredTitle}</h3>
                    <ul className={CARDS}>
                        {cards.map((card) => {
                            const post = discoverPostPath(`capture-${card.id}`);
                            return (
                                <li key={card.id}>
                                    <Link href={post}>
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
                                        {labels.settings[card.setting] ? (
                                            <span className={`border px-2 py-0.5 text-[11px] font-semibold uppercase tracking-[0.14em] ${SETTING_TONE[card.setting]}`}>{labels.settings[card.setting]}</span>
                                        ) : null}
                                        <Link href={`/animals/${card.slug}`} className="break-words font-display text-lg font-bold leading-tight text-white md:text-xl">{card.animal}</Link>
                                        <p>{`${card.area} · ${card.month}`}</p>
                                        <p>{card.handle ? <Link href={`/u/${card.handle}`}>{card.by}</Link> : card.by}</p>
                                        <Link href={post} className="mt-auto text-xs font-semibold text-primary-200" underline>{labels.viewPost}</Link>
                                    </div>
                                </li>
                            );
                        })}
                    </ul>
                </div>
            ) : null}

            <div className="mt-8">
                <h3 className="font-display text-2xl font-bold text-white">{labels.speciesTitle}</h3>
                <p className="mt-2 max-w-4xl text-sm leading-6 text-ink-300 md:text-base">{labels.speciesDescription}</p>
                <ul className="mt-4 flex flex-wrap gap-2 [&_a]:inline-flex [&_a]:items-center [&_a]:gap-2 [&_a]:border [&_a]:border-line-400 [&_a]:bg-canvas-900/40 [&_a]:px-3 [&_a]:py-1.5 [&_a]:text-sm [&_a]:font-semibold [&_a]:text-ink-100 [&_a]:transition [&_a:hover]:border-primary-500/50 [&_a:hover]:text-white [&_span]:text-xs [&_span]:font-normal [&_span]:text-ink-400">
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

            <p className="mt-6 text-xs leading-5 text-ink-500">{labels.footnote}</p>
        </section>
    );
}
