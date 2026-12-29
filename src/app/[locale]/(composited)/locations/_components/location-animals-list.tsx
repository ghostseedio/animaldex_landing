"use client";

/* eslint-disable @next/next/no-img-element -- species pictures come from the artwork store, ready-made */
import Link from "@/app/[locale]/_components/link";
import TierBadge from "@/app/[locale]/(composited)/rankings/_components/tier-badge";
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
    readSpeciesLabel: string;
    items: LocationAnimalCard[];
};

/** What the cards look like, said once for all of them: with sixty cards the same classes on each would be 100 KB. */
const CARDS = [
    "grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3",
    "[&>article]:flex [&>article]:flex-col [&>article]:overflow-hidden [&>article]:border [&>article]:border-line-300 [&>article]:bg-surface-900/75 [&>article]:transition [&>article]:duration-200",
    "[&>article:hover]:-translate-y-0.5 [&>article:hover]:border-primary-500/50 [&>article:hover]:bg-surface-800/85 motion-reduce:[&>article]:transform-none",
    // The picture, whole width.
    "[&>article>a]:block [&>article>a]:overflow-hidden [&>article>a]:border-b [&>article>a]:border-line-400 [&>article>a]:bg-surface-800/60",
    "[&>article>a>img]:aspect-[4/3] [&>article>a>img]:w-full [&>article>a>img]:object-cover [&>article>a>img]:transition [&>article>a>img]:duration-300 [&>article:hover>a>img]:scale-[1.02] motion-reduce:[&>article>a>img]:transform-none",
    // The text under it.
    "[&>article>div]:flex [&>article>div]:flex-1 [&>article>div]:flex-col [&>article>div]:items-start [&>article>div]:gap-3 [&>article>div]:p-5",
    "[&_h3]:flex [&_h3]:flex-wrap [&_h3]:items-center [&_h3]:gap-x-2.5 [&_h3]:gap-y-1 [&_h3]:break-words [&_h3]:font-display [&_h3]:text-2xl [&_h3]:font-bold [&_h3]:leading-tight [&_h3]:text-white",
    "[&_h3>img]:h-8 [&_h3>img]:w-8 [&_h3>img]:shrink-0 [&_h3>img]:rounded-full [&_h3>img]:bg-surface-800 [&_h3>img]:object-contain [&_h3>img]:ring-1 [&_h3>img]:ring-white/15",
    "[&_h3>a]:transition-colors [&_h3>a:hover]:text-primary-100",
    "[&_p]:text-sm [&_p]:leading-6 [&_p]:text-ink-300 [&_p:first-of-type]:text-ink-200 md:[&_p:first-of-type]:text-base [&_b]:font-semibold [&_b]:text-white",
    "[&>article>div>a]:mt-auto [&>article>div>a]:text-sm [&>article>div>a]:font-semibold [&>article>div>a]:text-primary-200 [&>article>div>a]:transition-colors [&>article>div>a:hover]:text-primary-100",
    // The line that grows under the last link (the same as `underline` on Link draws).
    "after:[&>article>div>a]:mt-1 after:[&>article>div>a]:block after:[&>article>div>a]:h-1 after:[&>article>div>a]:scale-x-0 after:[&>article>div>a]:rounded-full after:[&>article>div>a]:bg-primary-200 after:[&>article>div>a]:transition-transform after:[&>article>div>a]:duration-300 after:[&>article>div>a]:content-[''] after:[&>article>div>a:hover]:scale-x-100"
].join(" ");

/** The animals the guide sends you to look for. A client component so that the page's data carries each text once, without markup. */
export default function LocationAnimalsList({title, rarityLabel, readSpeciesLabel, items}: LocationAnimalsListProps) {
    return (
        <section className="flex flex-col gap-5">
            <h2 className="font-display text-3xl font-bold text-white md:text-4xl">{title}</h2>
            <div className={CARDS}>
                {items.map(({slug, name, latin, why, note, art, tier}) => {
                    const href = `/animals/${slug}`;
                    const picture = art ?? speciesImagePath(slug);
                    return (
                        <article key={slug}>
                            <Link href={href}>
                                <img src={picture} alt={latin ? `${name} (${latin})` : name} width={250} height={250} loading="lazy" decoding="async" />
                            </Link>
                            <div>
                                <h3>
                                    <img src={picture} alt="" width={28} height={28} loading="lazy" decoding="async" />
                                    <Link href={href}>{name}</Link>
                                    {tier ? <TierBadge tier={tier} size="sm" /> : null}
                                </h3>
                                <p>{why}</p>
                                {note ? <p><b>{`${rarityLabel}: `}</b>{note}</p> : null}
                                <Link href={href}>{readSpeciesLabel}</Link>
                            </div>
                        </article>
                    );
                })}
            </div>
        </section>
    );
}
