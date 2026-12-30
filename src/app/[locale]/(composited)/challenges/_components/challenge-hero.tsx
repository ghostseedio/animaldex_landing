import type {ReactNode} from "react";
import Image from "next/image";
import type {ChallengeEntry} from "@/data/challenges";

type ChallengeHeroProps = {
    challenge: ChallengeEntry;
    /** The visible headline: "{A} and {B}, side by side" (the search title stays in the metadata). */
    title: string;
    /** "Updated Dec 1, 2026", and what stands beside it. */
    updated: string;
    children?: ReactNode;
};

/** The head of a comparison: its picture, its name and one sentence. No winner and no score (WEB-9). */
export default function ChallengeHero({challenge, title, updated, children}: ChallengeHeroProps) {
    return (
        <header className="grid grid-cols-1 items-center gap-6 lg:grid-cols-2 lg:gap-14">
            <Image
                src={challenge.featuredImage.src}
                alt={challenge.featuredImage.alt}
                width={challenge.featuredImage.width}
                height={challenge.featuredImage.height}
                priority
                sizes="(min-width: 1024px) 42rem, 100vw"
                className="aspect-video w-full rounded-control object-cover lg:order-last"
            />
            <div className="page-head">
                <h1>{title}</h1>
                <p>{challenge.description}</p>
                <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2">
                    <time dateTime={challenge.updatedAt || challenge.publishedAt} className="label-sm">{updated}</time>
                    {children}
                </div>
            </div>
        </header>
    );
}
