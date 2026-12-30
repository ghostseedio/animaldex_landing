"use client";

import Link from "@/app/[locale]/_components/link";
import {GuideRow} from "@/components/wildlife-guides/guide-ui";
import {useAnswer} from "@/lib/use-answer";
import {guidePath, type GuideCard} from "@/lib/virtual-wildlife-guides";

type Labels = {
    checking: string;
    found: string;
    none: string;
    unavailable: string;
    browseAll: string;
};

/**
 * Location pages are static and never revalidate, so live guides are read at
 * view time. The server HTML only says "checking", never "none", so it cannot
 * go stale into a false claim.
 */
export default function LocationWildlifeGuides({slug, locale, labels}: {slug: string; locale: string; labels: Labels}) {
    const answer = useAnswer<{guides?: GuideCard[]; total?: number}>(`/api/locations/wildlife-guides?slug=${encodeURIComponent(slug)}`);

    if (answer === undefined) {
        return <p className="text-base leading-7 text-ink-200" aria-live="polite">{labels.checking}</p>;
    }

    const guides = answer?.guides ?? [];
    const total = answer?.total ?? guides.length;

    if (guides.length === 0) {
        return (
            <p className="text-base leading-7 text-ink-200" aria-live="polite">
                {answer ? labels.none : labels.unavailable}{" "}
                <Link href="/wildlife-guides" className="link">
                    {labels.browseAll}
                </Link>
            </p>
        );
    }

    return (
        <div className="flex flex-col gap-4" aria-live="polite">
            <p className="text-base font-semibold leading-7 text-white">{labels.found}</p>
            <div className="border-t border-white/10 [&>a:hover]:!bg-white/[0.04] [&>a]:!bg-transparent [&>a]:!px-0">
                {guides.map((guide) => (
                    <GuideRow key={guide.id} card={guide} href={guidePath(guide)} locale={locale} />
                ))}
            </div>
            {total > guides.length ? (
                <Link href={`/wildlife-guides/${slug}`} className="link w-fit py-1">
                    {labels.browseAll}
                </Link>
            ) : null}
        </div>
    );
}
