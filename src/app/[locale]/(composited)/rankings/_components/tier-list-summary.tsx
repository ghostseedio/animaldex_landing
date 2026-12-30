import type {ReactNode} from "react";
import Link from "@/app/[locale]/_components/link";
import SpeciesArtworkImage from "@/app/[locale]/(composited)/animals/species-artwork-image";
import TierBadge from "@/app/[locale]/(composited)/rankings/_components/tier-badge";

type TierListSummaryProps = {
    title: string;
    answer: string;
    clarification: string;
    items: Array<{
        rank: number;
        tier: string;
        speciesSlug: string;
        speciesName: string;
        iconSrc: string;
        primaryMetric: string;
    }>;
    /** Sits right under the #1 animal: the app offer and the list's matchups. */
    afterFirst?: ReactNode;
};

/** The list's question, answered with a picture: its #1 animal, large, and the next two under it. */
export default function TierListSummary({title, answer, clarification, items, afterFirst}: TierListSummaryProps) {
    const [first, ...others] = items;

    return (
        <section aria-labelledby="quick-answer" className="grid grid-cols-1 gap-x-12 gap-y-5 lg:grid-cols-2 lg:grid-rows-[auto_1fr]">
            <h2 id="quick-answer" className="part-title lg:col-start-2">{title}</h2>
            {first ? (
                <Link href={`/animals/${first.speciesSlug}`} className="lg:col-start-1 lg:row-span-2 lg:row-start-1">
                    <SpeciesArtworkImage
                        slug={first.speciesSlug}
                        alt={`${first.speciesName} animal icon`}
                        src={first.iconSrc}
                        priority
                        className="aspect-[4/3] w-full rounded-control bg-white/[0.06]"
                        sizes="(min-width: 1024px) 45vw, 100vw"
                        imageClassName="object-contain p-6"
                    />
                    <span className="mt-3 flex items-center justify-between gap-3">
                        <span className="part-title-sm min-w-0">{`#${first.rank} ${first.speciesName}`}</span>
                        <TierBadge tier={first.tier} />
                    </span>
                    <span className="block text-base leading-6 text-ink-300">{first.primaryMetric}</span>
                </Link>
            ) : null}
            <div className="flex min-w-0 flex-col gap-4 lg:col-start-2">
                <p className="text-lg leading-7 text-white">{answer}</p>
                <p className="text-base leading-7 text-ink-300">{clarification}</p>
                {afterFirst}
            </div>
            <ul className="picks lg:col-span-2">
                {others.map((item) => (
                    <li key={item.rank}>
                        <Link href={`/animals/${item.speciesSlug}`}>
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img src={item.iconSrc} alt={`${item.speciesName} animal icon`} width={64} height={64} loading="lazy" decoding="async" />
                            <div className="min-w-0 flex-1">
                                <h3>{`#${item.rank} ${item.speciesName}`}</h3>
                                <p>{item.primaryMetric}</p>
                            </div>
                            <TierBadge tier={item.tier} />
                        </Link>
                    </li>
                ))}
            </ul>
        </section>
    );
}
