"use client";

import {useMemo} from "react";
import Link from "@/app/[locale]/_components/link";
import {useKept} from "@/app/[locale]/(composited)/_components/use-kept";
import {AppEmpty, AppProgress, AppSurface} from "@/app/[locale]/(authenticated)/app/_components/app-ui";
import SpeciesSilhouette from "@/app/[locale]/(authenticated)/app/collection/species-silhouette";
import type {BinderProgress, BinderSlot} from "@/data/collection-binder-types";
import {formatAnimalDexNumber} from "@/lib/animaldex-number";
import {fillAppHome, type AppHomeWords} from "@/lib/app-home-words";
import {useAppHomeWords} from "@/lib/app-home-words-context";
import {smallPhoto} from "@/lib/small-photo";

const FILTERS = ["all", "collected", "missing"] as const;

/** Full rows of three, four and six. */
const MISSING_AT_ONCE = 48;

function hexToCss(hex: string) {
    return `#${hex.replace(/^#/, "")}`;
}

/** An animal of this binder the reader has: their own photo, and a tap opens the card. */
function CollectedSlot({slot, accent, words}: {slot: BinderSlot; accent: string; words: AppHomeWords}) {
    return (
        <Link
            href={slot.captureId ? `/app/capture/${slot.captureId}` : `/app/collection/species/${slot.slug}`}
            className="overflow-hidden border border-white/10 bg-[#121212] transition hover:border-white/25"
            style={{boxShadow: `inset 0 0 0 1px ${accent}22`}}
        >
            <div className="relative aspect-square overflow-hidden bg-black/50">
                <img loading="lazy" src={smallPhoto(slot.imageSrc)} alt="" decoding="async" className="h-full w-full object-cover" />
                {slot.animalDexNumber != null ? (
                    <span className="absolute left-2 top-2 rounded-full bg-black/65 px-2 py-0.5 text-[0.58rem] font-black text-white/70">
                        {formatAnimalDexNumber(slot.animalDexNumber)}
                    </span>
                ) : null}
            </div>
            <div className="space-y-1 p-3">
                <p className="text-sm font-bold text-white line-clamp-2">{slot.displayName}</p>
                <p className="truncate text-[0.68rem] text-white/35">{slot.scientificName ?? words.collected}</p>
            </div>
        </Link>
    );
}

/** One the reader has not found yet: its outline and its number, as in the iPhone's binder. */
function MissingSlot({slot, words}: {slot: BinderSlot; words: AppHomeWords}) {
    return (
        <Link
            href={`/app/collection/species/${slot.slug}`}
            className="overflow-hidden border border-dashed border-white/10 bg-[#0f0f0f] transition hover:border-white/20"
        >
            <span className="relative block aspect-square"><SpeciesSilhouette slug={slot.slug} /></span>
            <span className="block truncate px-1 pb-2 text-center text-[13px] font-bold leading-5 tabular-nums text-white/60">
                <span className="sr-only">{words.missing} </span>
                {slot.animalDexNumber != null ? formatAnimalDexNumber(slot.animalDexNumber) : "???"}
            </span>
        </Link>
    );
}

/** The missing ones, some rows at a time: a binder like Birds has hundreds. */
function MissingSlots({slots, shown, onMore, words}: {slots: BinderSlot[]; shown: number; onMore: () => void; words: AppHomeWords}) {
    const left = slots.length - shown;
    return (
        <div className="max-w-none">
            <div className="grid grid-cols-3 gap-2 sm:grid-cols-4 sm:gap-3 lg:grid-cols-6">
                {slots.slice(0, shown).map((slot) => (
                    <MissingSlot key={`${slot.speciesProfileId}-${slot.position}`} slot={slot} words={words} />
                ))}
            </div>
            {left > 0 ? (
                <button
                    type="button"
                    onClick={onMore}
                    className="mx-auto mt-4 block min-h-11 rounded-full border border-white/10 bg-white/[0.04] px-5 text-sm font-bold text-white/70 transition hover:border-white/20 hover:text-white"
                >
                    {fillAppHome(words.loadMoreRemaining, {count: left})}
                </button>
            ) : null}
        </div>
    );
}

export default function BinderDetailView({binder, words: wordsProp}: {binder: BinderProgress; words?: AppHomeWords}) {
    const homeWords = useAppHomeWords();
    const words = wordsProp ?? homeWords;
    // All three stand in the address, so that Back from an animal shows the binder as it was left.
    const [picked, setFilter] = useKept("show", "all");
    const filter = FILTERS.find((id) => id === picked) ?? "all";
    const [query, setQuery] = useKept("q");
    // How many of the missing ones are drawn; none while they are folded. What the reader has comes first. The rest is folded
    // away, unless there is nothing else to see.
    const [drawn, setDrawn] = useKept("missing", binder.collectedCount ? "0" : String(MISSING_AT_ONCE));
    const missingOpen = Number(drawn) > 0;
    const shown = missingOpen ? Number(drawn) : MISSING_AT_ONCE;
    const accent = hexToCss(binder.definition.accentHex);
    const needle = query.trim().toLowerCase();

    const {collected, missing} = useMemo(() => {
        const matches = binder.slots.filter((slot) => !needle
            || slot.displayName.toLowerCase().includes(needle)
            || (slot.scientificName?.toLowerCase().includes(needle) ?? false)
            || slot.identityKey.toLowerCase().includes(needle));
        return {
            collected: matches.filter((slot) => slot.isCollected),
            missing: matches.filter((slot) => !slot.isCollected)
        };
    }, [binder.slots, needle]);
    const showsCollected = filter !== "missing" && collected.length > 0;
    const showsMissing = filter !== "collected" && missing.length > 0;
    const missingSlots = <MissingSlots slots={missing} shown={shown} onMore={() => setDrawn(String(shown + MISSING_AT_ONCE))} words={words} />;

    return (
        <div className="space-y-6">
            <AppSurface>
                <div className="grid gap-5 lg:grid-cols-[12rem_1fr]">
                    <div className="overflow-hidden border border-white/10 bg-black">
                        <img src={smallPhoto(binder.coverImageSrc)} alt="" className="aspect-[4/5] w-full object-cover" />
                    </div>
                    <div className="min-w-0">
                        <p className="text-[0.65rem] font-black uppercase tracking-[0.16em] text-white/35">{words.binderEyebrow}</p>
                        <h1 className="mt-2 font-display text-3xl font-bold text-white md:text-4xl">{binder.definition.title}</h1>
                        <p className="mt-3 max-w-2xl text-sm leading-6 text-white/55">{binder.definition.blurb}</p>
                        <div className="mt-5 flex flex-wrap items-end gap-4">
                            <div>
                                <p className="text-xs font-bold text-white/40">{words.progress}</p>
                                <p className="mt-1 font-display text-2xl font-bold tabular-nums text-white">
                                    {binder.collectedCount}<span className="text-white/35"> / {binder.totalCount}</span>
                                </p>
                            </div>
                            <div className="min-w-[12rem] flex-1">
                                <div className="mb-2 flex justify-between text-xs font-bold text-white/40">
                                    <span>{words.completion}</span>
                                    <span style={{color: accent}}>{binder.completionPercent}%</span>
                                </div>
                                <AppProgress value={binder.completionPercent} />
                            </div>
                        </div>
                        {binder.isComplete ? (
                            <p className="mt-4 border border-primary-400/30 bg-primary-400/10 px-4 py-3 text-sm font-bold text-primary-100">
                                {words.binderComplete}
                            </p>
                        ) : null}
                    </div>
                </div>
            </AppSurface>

            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex flex-wrap gap-2">
                    {FILTERS.map((id) => (
                        <button
                            key={id}
                            type="button"
                            aria-pressed={filter === id}
                            onClick={() => setFilter(id)}
                            className={`rounded-full px-3 py-1.5 text-xs font-black uppercase tracking-[0.08em] transition ${
                                filter === id ? "bg-primary-400 text-black" : "bg-white/5 text-white/55 hover:bg-white/10"
                            }`}
                        >
                            {words[id]}
                        </button>
                    ))}
                </div>
                <input
                    type="search"
                    aria-label={words.searchBinder}
                    value={query}
                    onChange={(event) => setQuery(event.target.value)}
                    placeholder={words.searchBinder}
                    className="w-full rounded-full border border-white/10 bg-black px-4 py-2 text-base text-white placeholder:text-white/30 sm:max-w-xs sm:text-sm"
                />
            </div>

            {showsCollected ? (
                <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-4">
                    {collected.map((slot) => (
                        <CollectedSlot key={`${slot.speciesProfileId}-${slot.position}`} slot={slot} accent={accent} words={words} />
                    ))}
                </div>
            ) : null}

            {showsMissing && (filter === "missing" || needle) ? (
                <section className="space-y-3">
                    <h2 className="text-[1.0625rem] font-semibold text-white">{words.missing} · {missing.length}</h2>
                    {missingSlots}
                </section>
            ) : showsMissing ? (
                <details
                    className="fold border-t border-white/10"
                    open={missingOpen}
                    onToggle={({currentTarget: {open}}) => { if (open !== missingOpen) setDrawn(open ? String(MISSING_AT_ONCE) : "0"); }}
                >
                    <summary><h2>{words.missing} · {missing.length}</h2></summary>
                    {missingOpen ? missingSlots : null}
                </details>
            ) : null}

            {!showsCollected && !showsMissing ? (
                <AppEmpty
                    icon="search"
                    title={words.noMatchingSlots}
                    detail={words.noMatchingSlotsDetail}
                />
            ) : null}
        </div>
    );
}
