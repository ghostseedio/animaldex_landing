"use client";

import {useMemo, useState} from "react";
import Link from "@/app/[locale]/_components/link";
import {AppEmpty, AppProgress, AppSurface} from "@/app/[locale]/(authenticated)/app/_components/app-ui";
import {
    BINDER_SHELF_GROUPS,
    type BinderIndexSummary,
    type BinderShelfGroup,
    type BinderShelfItem
} from "@/data/collection-binder-types";
import {fillAppHome, type AppHomeWords} from "@/lib/app-home-words";
import {useAppHomeWords} from "@/lib/app-home-words-context";
import {smallPhoto} from "@/lib/small-photo";

type DisplayMode = "shelf" | "covers";
type SortMode =
    | "curated"
    | "nearest"
    | "mostComplete"
    | "leastComplete"
    | "alphabetical";

function hexToCss(hex: string) {
    return `#${hex.replace(/^#/, "")}`;
}

function sortBinders(binders: BinderShelfItem[], sort: SortMode) {
    const next = [...binders];
    switch (sort) {
        case "nearest":
            return next.sort((a, b) => {
                const aRemaining = a.totalCount - a.collectedCount;
                const bRemaining = b.totalCount - b.collectedCount;
                if (a.isComplete !== b.isComplete) return a.isComplete ? 1 : -1;
                if (aRemaining !== bRemaining) return aRemaining - bRemaining;
                return b.completionPercent - a.completionPercent;
            });
        case "mostComplete":
            return next.sort((a, b) => b.completionPercent - a.completionPercent || a.definition.title.localeCompare(b.definition.title));
        case "leastComplete":
            return next.sort((a, b) => a.completionPercent - b.completionPercent || a.definition.title.localeCompare(b.definition.title));
        case "alphabetical":
            return next.sort((a, b) => a.definition.title.localeCompare(b.definition.title));
        case "curated":
        default:
            return next.sort((a, b) => a.definition.sortOrder - b.definition.sortOrder);
    }
}

function BinderCoverCard({binder, words}: {binder: BinderShelfItem; words: AppHomeWords}) {
    const accent = hexToCss(binder.definition.accentHex);
    return (
        <Link
            href={binder.href}
            className="group overflow-hidden border border-white/10 bg-[#121212] transition hover:border-white/25"
        >
            <div className="relative aspect-[4/5] overflow-hidden bg-black">
                <img
                    loading="lazy"
                    src={smallPhoto(binder.coverImageSrc)}
                    alt=""
                    decoding="async"
                    className="h-full w-full object-cover transition duration-500 group-hover:scale-[1.03]"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-black via-black/20 to-transparent" />
                <div className="absolute inset-x-0 bottom-0 space-y-2 p-4">
                    <p className="font-display text-xl font-bold text-white">{binder.definition.title}</p>
                    <p className="text-xs font-bold tabular-nums" style={{color: accent}}>
                        {binder.collectedCount} / {binder.totalCount} · {binder.completionPercent}%
                    </p>
                    <div className="h-1.5 overflow-hidden rounded-full bg-white/15">
                        <div className="h-full rounded-full" style={{width: `${binder.completionPercent}%`, backgroundColor: accent}} />
                    </div>
                </div>
                {binder.isComplete ? (
                    <span className="absolute right-3 top-3 rounded-full bg-primary-400 px-2.5 py-1 text-[0.62rem] font-black uppercase tracking-[0.08em] text-black">
                        {words.complete}
                    </span>
                ) : null}
            </div>
        </Link>
    );
}

function BinderSpineCard({binder}: {binder: BinderShelfItem}) {
    const primary = hexToCss(binder.definition.primaryHex);
    const accent = hexToCss(binder.definition.accentHex);
    const secondary = hexToCss(binder.definition.secondaryHex);

    return (
        <Link
            href={binder.href}
            className="group relative flex min-h-[11rem] overflow-hidden border border-white/10 transition hover:border-white/25"
            style={{background: `linear-gradient(160deg, ${primary}, ${secondary})`}}
        >
            <div className="flex w-10 shrink-0 items-center justify-center border-r border-black/25 bg-black/20">
                <span
                    className="rotate-180 text-[0.62rem] font-black uppercase tracking-[0.18em] text-white/85"
                    style={{writingMode: "vertical-rl"}}
                >
                    {binder.definition.spineLabel}
                </span>
            </div>
            <div className="flex min-w-0 flex-1 flex-col justify-between p-4">
                <div>
                    <p className="font-display text-lg font-bold text-white">{binder.definition.shortTitle}</p>
                    <p className="mt-1 line-clamp-2 text-xs leading-5 text-white/65">{binder.definition.blurb}</p>
                </div>
                <div>
                    <p className="text-xs font-bold tabular-nums text-white/80">
                        {binder.collectedCount} / {binder.totalCount}
                    </p>
                    <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-black/30">
                        <div className="h-full rounded-full" style={{width: `${binder.completionPercent}%`, backgroundColor: accent}} />
                    </div>
                </div>
            </div>
        </Link>
    );
}

function ShelfGroup({
    title,
    binders,
    mode,
    words
}: {
    title: string;
    binders: BinderShelfItem[];
    mode: DisplayMode;
    words: AppHomeWords;
}) {
    if (!binders.length) return null;

    return (
        <section className="space-y-4">
            <h3 className="text-[0.68rem] font-black uppercase tracking-[0.16em] text-white/40">{title}</h3>
            {mode === "covers" ? (
                <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
                    {binders.map((binder) => <BinderCoverCard key={binder.definition.id} binder={binder} words={words} />)}
                </div>
            ) : (
                <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
                    {binders.map((binder) => <BinderSpineCard key={binder.definition.id} binder={binder} />)}
                </div>
            )}
        </section>
    );
}

export default function CollectionBindersPanel({
    binders,
    summary,
    sortLabel,
    words: wordsProp
}: {
    binders: BinderShelfItem[];
    summary: BinderIndexSummary;
    /** What the order list is called ("Sort by"): it is said, not shown. */
    sortLabel: string;
    /** The shelf's words (`appHome`), English by default. */
    words?: AppHomeWords;
}) {
    const homeWords = useAppHomeWords();
    const words = wordsProp ?? homeWords;
    const [mode, setMode] = useState<DisplayMode>("shelf");
    const [sort, setSort] = useState<SortMode>("curated");
    const sorted = useMemo(() => sortBinders(binders, sort), [binders, sort]);

    if (!binders.length) {
        return (
            <AppEmpty
                icon="sets"
                title={words.bindersEmptyTitle}
                detail={words.bindersEmptyDetail}
            />
        );
    }

    const shelfTitles: Record<BinderShelfGroup, string> = {
        wildlife: words.shelfWildlife,
        specialists: words.shelfSpecialists,
        companions_and_places: words.shelfCompanionsPlaces
    };
    const grouped = BINDER_SHELF_GROUPS.map((group) => ({
        ...group,
        title: shelfTitles[group.id] ?? group.title,
        binders: sorted.filter((binder) => binder.definition.shelfGroup === group.id as BinderShelfGroup)
    })).filter((group) => group.binders.length > 0);

    return (
        <div className="space-y-6">
            <AppSurface>
                <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
                    <div>
                        <p className="text-[0.65rem] font-black uppercase tracking-[0.16em] text-white/35">{words.bindersEyebrow}</p>
                        <p className="mt-2 font-display text-2xl font-bold text-white">
                            {fillAppHome(words.bindersSummary, {binders: summary.binderCount, collected: summary.collectedSlots, total: summary.totalSlots, complete: summary.completeCount})}
                        </p>
                        <p className="mt-1 text-sm text-white/45">{words.bindersTagline}</p>
                    </div>
                    <div className="flex flex-wrap gap-2">
                        {([
                            ["shelf", words.modeShelf],
                            ["covers", words.modeCovers]
                        ] as const).map(([id, label]) => (
                            <button
                                key={id}
                                type="button"
                                aria-pressed={mode === id}
                                onClick={() => setMode(id)}
                                className={`rounded-full px-3 py-1.5 text-xs font-black uppercase tracking-[0.08em] transition ${
                                    mode === id ? "bg-primary-400 text-black" : "bg-white/5 text-white/55 hover:bg-white/10"
                                }`}
                            >
                                {label}
                            </button>
                        ))}
                        <select
                            aria-label={sortLabel}
                            value={sort}
                            onChange={(event) => setSort(event.target.value as SortMode)}
                            className="rounded-full border border-white/10 bg-black px-3 py-1.5 text-xs font-bold text-white/70"
                        >
                            <option value="curated">{words.sortCurated}</option>
                            <option value="nearest">{words.sortNearest}</option>
                            <option value="mostComplete">{words.sortMostComplete}</option>
                            <option value="leastComplete">{words.sortLeastComplete}</option>
                            <option value="alphabetical">{words.sortAlphabetical}</option>
                        </select>
                    </div>
                </div>
                <div className="mt-5">
                    <AppProgress value={summary.totalSlots ? Math.round((summary.collectedSlots / summary.totalSlots) * 100) : 0} />
                </div>
            </AppSurface>

            {sort === "curated" ? (
                <div className="space-y-8">
                    {grouped.map((group) => (
                        <ShelfGroup key={group.id} title={group.title} binders={group.binders} mode={mode} words={words} />
                    ))}
                </div>
            ) : mode === "covers" ? (
                <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
                    {sorted.map((binder) => <BinderCoverCard key={binder.definition.id} binder={binder} words={words} />)}
                </div>
            ) : (
                <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
                    {sorted.map((binder) => <BinderSpineCard key={binder.definition.id} binder={binder} />)}
                </div>
            )}
        </div>
    );
}
