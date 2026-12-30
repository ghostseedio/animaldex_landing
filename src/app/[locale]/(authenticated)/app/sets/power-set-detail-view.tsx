import Link from "@/app/[locale]/_components/link";
import {AppProgress} from "@/app/[locale]/(authenticated)/app/_components/app-ui";
import PowerSetTierLadder from "@/app/[locale]/(authenticated)/app/sets/power-set-tier-ladder";
import type {PowerSetAlbum, PowerSetCatalogSuggestion, PowerSetTierName} from "@/data/power-sets";
import {fillAppHome, type AppHomeWords} from "@/lib/app-home-words";
import {useAppHomeWords} from "@/lib/app-home-words-context";
import {smallPhoto} from "@/lib/small-photo";

type PowerSetDetailViewProps = {
    album: PowerSetAlbum;
    catalogSuggestions: PowerSetCatalogSuggestion[];
    /** The set's words (`appHome`), English by default. */
    words?: AppHomeWords;
};

/** A tier's name in the reader's language. */
function tierName(words: AppHomeWords, tier: PowerSetTierName) {
    switch (tier) {
        case "bronze": return words.tierBronze;
        case "silver": return words.tierSilver;
        case "gold": return words.tierGold;
    }
}

function tierBadge(album: PowerSetAlbum, words: AppHomeWords) {
    if (album.isGoldMastered) {
        return {label: words.tierGold, className: "bg-amber-400 text-black"};
    }

    if (album.isCompleted) {
        return {label: words.tierSilver, className: "bg-primary-400 text-black"};
    }

    if (album.activeTier?.tier === "bronze") {
        return {label: words.tierBronze, className: "bg-orange-400/90 text-black"};
    }

    if (album.activeTier) {
        return {
            label: tierName(words, album.activeTier.tier),
            className: "bg-sky-400/90 text-black"
        };
    }

    return {label: words.building, className: "bg-white/5 text-white/55"};
}

export default function PowerSetDetailView({album, catalogSuggestions, words: wordsProp}: PowerSetDetailViewProps) {
    const homeWords = useAppHomeWords();
    const words = wordsProp ?? homeWords;
    const badge = tierBadge(album, words);
    const activeTierName = album.activeTier?.tier ?? null;
    const progressAccent = album.isGoldMastered ? "gold" : album.isCompleted ? "green" : album.isNearComplete ? "violet" : "green";
    const discoveredText = album.activeTier
        ? fillAppHome(words.setDiscoveredTier, {found: album.activeTier.progressCount, target: album.activeTier.targetCount, tier: tierName(words, album.activeTier.tier)})
        : fillAppHome(words.setDiscovered, {found: album.found});

    return (
        <div className="space-y-6">
            <header className="space-y-4">
                <div className="flex items-start justify-between gap-4">
                    <div>
                        <h1 className="font-display text-4xl font-bold text-white">{album.title}</h1>
                        <p className={`mt-2 text-lg font-bold ${album.isCompleted ? "text-primary-200" : "text-white"}`}>
                            {discoveredText}
                        </p>
                    </div>
                    <span className={`rounded-full px-3 py-1.5 text-xs font-black ${badge.className}`}>{badge.label}</span>
                </div>
                <p className="max-w-3xl text-sm leading-6 text-white/45">{album.subtitle}</p>
                {album.curationReason ? (
                    <p className="text-xs font-semibold uppercase tracking-[0.14em] text-primary-200">{album.curationReason}</p>
                ) : null}
            </header>

            <section className={`border p-5 ${album.isCompleted ? "border-primary-400/30 bg-primary-400/[0.05]" : "border-white/10 bg-[#151515]"}`}>
                <div className="flex items-start justify-between gap-4">
                    <div>
                        <p className="text-[0.63rem] font-black uppercase tracking-[0.18em] text-primary-200">{words.currentTier}</p>
                        <p className="mt-2 text-sm text-white/70">
                            {album.isCompleted
                                ? words.currentTierDone
                                : words.currentTierProgress}
                        </p>
                    </div>
                    {album.isCompleted && album.completionReward ? (
                        <div className="text-right">
                            <p className="font-display text-3xl font-bold text-primary-200">+{album.completionReward}</p>
                            <p className="text-xs text-white/35">{words.collectorScore}</p>
                        </div>
                    ) : album.isNearComplete ? (
                        <span className="rounded-full bg-sky-400/15 px-3 py-1.5 text-xs font-bold text-sky-200">{words.almostThere}</span>
                    ) : null}
                </div>

                <div className="mt-5">
                    <AppProgress value={album.progressPercent} accent={progressAccent} />
                </div>

                {album.completionRewardBreakdown ? (
                    <div className="mt-5 space-y-2 border border-white/8 bg-black/20 p-4 text-sm">
                        {[
                            [words.basePoints, album.completionRewardBreakdown.basePoints],
                            [words.habitatWeight, album.completionRewardBreakdown.habitatAdjustment],
                            [words.wildBonus, album.completionRewardBreakdown.wildBonus]
                        ].map(([label, value]) => (
                            <div key={String(label)} className="flex justify-between gap-4 text-white/55">
                                <span>{label}</span>
                                <span className="font-bold text-white">{Number(value) >= 0 ? `+${value}` : value}</span>
                            </div>
                        ))}
                        <div className="flex justify-between gap-4 border-t border-white/8 pt-2 font-bold text-white">
                            <span>{words.total}</span>
                            <span className="text-primary-200">+{album.completionRewardBreakdown.totalPoints}</span>
                        </div>
                    </div>
                ) : !album.isCompleted && album.remainingCount > 0 ? (
                    <p className="mt-4 text-sm text-white/45">
                        {fillAppHome(album.remainingCount === 1 ? words.remainingOne : words.remainingOther, {count: album.remainingCount})}
                    </p>
                ) : null}
            </section>

            {album.tierStatuses.length > 0 ? (
                <PowerSetTierLadder
                    statuses={album.tierStatuses}
                    catalogLinkedCount={album.catalogLinkedCount}
                    activeTier={activeTierName}
                    words={words}
                />
            ) : null}

            {catalogSuggestions.length > 0 ? (
                <section className="space-y-4">
                    <div>
                        <p className="text-[0.63rem] font-black uppercase tracking-[0.18em] text-primary-200">{words.findInCatalog}</p>
                        <p className="mt-2 text-sm text-white/45">
                            {words.findInCatalogDetail}
                        </p>
                    </div>
                    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
                        {catalogSuggestions.map((entry) => (
                            <Link
                                key={entry.speciesProfileId}
                                href={entry.href}
                                className="border border-white/10 bg-[#151515] p-3 transition hover:border-primary-400/30"
                            >
                                <div className="aspect-square overflow-hidden bg-white/5">
                                    <img src={entry.imageSrc} alt={entry.name} className="h-full w-full object-cover" />
                                </div>
                                <p className="mt-3 line-clamp-2 font-display text-lg font-bold text-white">{entry.name}</p>
                                <p className="mt-1 text-xs text-white/35">#{String(entry.animalDexNumber).padStart(3, "0")}</p>
                            </Link>
                        ))}
                    </div>
                    {album.catalogLinkedCount > catalogSuggestions.length ? (
                        <p className="text-sm text-white/35">
                            {fillAppHome(words.catalogCarryTotal, {count: album.catalogLinkedCount})}
                        </p>
                    ) : null}
                </section>
            ) : null}

            <section className="space-y-4">
                <p className="text-[0.63rem] font-black uppercase tracking-[0.18em] text-white/35">{words.collectedAnimals}</p>
                {album.matchedItems.length > 0 ? (
                    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
                        {album.matchedItems.map((item) => (
                            <Link
                                key={item.captureId}
                                href={item.href}
                                className="border border-white/10 bg-[#151515] p-3 transition hover:border-primary-400/30"
                            >
                                <div className="aspect-[4/3] overflow-hidden bg-white/5">
                                    <img loading="lazy" src={smallPhoto(item.imageSrc)} alt={item.animalName} className="h-full w-full object-cover" />
                                </div>
                                <div className="mt-3 flex items-start justify-between gap-3">
                                    <p className="line-clamp-2 font-display text-lg font-bold text-white">{item.label}</p>
                                    <span className="text-primary-200">✓</span>
                                </div>
                            </Link>
                        ))}
                    </div>
                ) : (
                    <p className="text-sm text-white/45">{words.noneCollected}</p>
                )}
            </section>
        </div>
    );
}
