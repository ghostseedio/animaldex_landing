import Image from "next/image";
import type {ReactNode} from "react";
import Link from "@/app/[locale]/_components/link";
import {getAnswerPage} from "@/data/answer-pages";
import type {UseCaseLanding} from "@/data/use-cases";

/** Whose photo each use case shows: that of an answer page on the same subject. */
const photoFrom: Record<string, string> = {
    "ai-animal-scanner-identification-app": "ai-animal-scanner",
    "wildlife-collection-animal-card-app": "what-is-animal-collecting",
    "family-zoo-safari-animal-learning-app": "wildlife-discovery-app",
    "wildlife-photography-companion-app": "best-animal-identification-app",
    "animal-breed-identifier-lookalike-guide-app": "identify-pets",
    "species-collecting-game-debates-trading-app": "pokemon-like-animal-app",
    "animal-breed-pricing-grading-app": "animal-breed-price-estimator",
    "custom-animal-card-deck-creator": "sell-custom-animal-cards",
    "animal-inspired-self-improvement-app": "learn-from-animals",
    "import-instagram-wildlife-photos": "animal-identifier-app",
    "herping-field-journal": "identify-reptiles"
};

export function photoForUseCase(slug: string) {
    return getAnswerPage(photoFrom[slug] ?? "")?.featuredImage;
}

/** One use case per row, its photo first. Said once on the list. */
const listLook = [
    "mt-6 grid grid-cols-1 gap-x-12 lg:grid-cols-2 [&>li]:border-t [&>li]:border-white/10",
    "[&_a]:flex [&_a]:h-full [&_a]:gap-4 [&_a>div]:min-w-0 [&_a]:py-5 [&_a]:transition-colors [&_a:hover]:bg-white/[0.04] md:[&_a]:gap-6",
    "[&_img]:h-24 [&_img]:w-24 [&_img]:shrink-0 [&_img]:rounded-control [&_img]:object-cover md:[&_img]:h-36 md:[&_img]:w-52",
    "[&_h3]:font-sans [&_h3]:text-[1.0625rem] [&_h3]:font-semibold [&_h3]:leading-[1.375rem] [&_h3]:text-white md:[&_h3]:text-xl md:[&_h3]:leading-7",
    "[&_p]:mt-1 [&_p]:text-[0.9375rem] [&_p]:leading-[1.375rem] [&_p]:text-ink-300 md:[&_p]:mt-2 [&_h3+p]:line-clamp-3 md:[&_h3+p]:line-clamp-none"
].join(" ");

/** The photo's credit stands on the page the row opens. */
export default function UseCaseList({entries, note}: {entries: UseCaseLanding[]; note?: (entry: UseCaseLanding) => ReactNode}) {
    return (
        <ul className={listLook}>
            {entries.map((entry) => {
                const photo = photoForUseCase(entry.slug);
                return (
                    <li key={entry.slug}>
                        <Link href={`/use-cases/${entry.slug}`}>
                            {photo ? <Image src={photo.src} alt={photo.alt} width={photo.width} height={photo.height} sizes="(min-width: 768px) 13rem, 9rem" /> : null}
                            <div>
                                <h3>{entry.title}</h3>
                                <p>{entry.description}</p>
                                {note?.(entry)}
                            </div>
                        </Link>
                    </li>
                );
            })}
        </ul>
    );
}
