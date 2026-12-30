"use client";

import Link from "@/app/[locale]/_components/link";
import type {SpeciesRankingItem} from "@/data/species-rankings";
import {SHOWS_BATTLE_TIER} from "@/lib/battle-visibility";
import {isUnratedCard, parseCaptureBattleTier} from "@/lib/capture-battle-tier";
import {getSpeciesImageRoute} from "@/lib/species-image-public";
import {useAnswer} from "@/lib/use-answer";

/**
 * Community rankings on the Stats tab, where iOS puts them
 * (`speciesRankingCarousel` is gated on `shouldShowStatsDetailContent`).
 *
 * Fetched on the client because the species page is statically generated and
 * rankings change with every new public capture. Renders nothing until there is
 * something to rank, so a species with no public captures shows no empty shell.
 */

type RankingWords = {title: string; tier: string; unrated: string};

/** The letter the card's data carries, "Unrated" for an animal that could not be identified, nothing without a letter (CardTierChip's rule). */
function tierWords(item: SpeciesRankingItem, words: RankingWords) {
    const tier = SHOWS_BATTLE_TIER ? parseCaptureBattleTier(item.battleTier) : null;
    if (!tier) return null;
    return isUnratedCard({tier, baseStats: item.baseStats}) ? words.unrated : `${words.tier} ${tier}`;
}

/** The photos of this animal that people have shared, the best ranked first, each with who took it. */
function RankedPhotos({slug, items, words}: {slug: string; items: SpeciesRankingItem[]; words: RankingWords}) {
    return (
        <ul className="flex snap-x gap-3 overflow-x-auto pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden [&>li]:w-32 [&>li]:shrink-0 [&>li]:snap-start sm:[&>li]:w-40 [&_a]:block [&_a]:truncate [&_a]:text-[0.9375rem] [&_a]:font-semibold [&_a]:text-white [&_div]:relative [&_img]:aspect-[4/5] [&_img]:w-full [&_img]:rounded-control [&_img]:bg-white/5 [&_img]:object-cover [&_p]:text-[0.8125rem] [&_p]:text-ink-300">
            {items.map((item) => {
                const handle = item.username?.trim();
                const facts = [tierWords(item, words), item.captureGrade != null ? `Grade ${item.captureGrade}` : null].filter(Boolean).join(" · ");
                return (
                    <li key={item.captureId}>
                        <div>
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img src={`${getSpeciesImageRoute(slug, item.captureId)}&thumbnail=1`} alt={`${item.animalName}${handle ? ` by @${handle}` : ""}`} loading="lazy" />
                            <span className="theme-dark chip absolute left-2 top-2 !bg-black/70 !text-white">#{item.rank}</span>
                        </div>
                        {handle ? <Link href={`/u/${encodeURIComponent(handle)}`} className="mt-2">@{handle}</Link> : null}
                        {facts ? <p>{facts}</p> : null}
                    </li>
                );
            })}
        </ul>
    );
}

export default function SpeciesRankingsSection({speciesSlug, words}: {speciesSlug: string; words: RankingWords}) {
    // A failed load leaves the section out rather than claiming there are no rankings.
    const items = useAnswer<{items?: SpeciesRankingItem[]}>(`/api/app/species-rankings?slug=${encodeURIComponent(speciesSlug)}`)?.items;

    if (!Array.isArray(items) || items.length === 0) return null;

    return (
        <section>
            <h3 className="part-title-sm">{words.title}</h3>
            <div className="mt-4">
                <RankedPhotos slug={speciesSlug} items={items} words={words} />
            </div>
        </section>
    );
}
