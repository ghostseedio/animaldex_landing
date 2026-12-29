"use client";

import {useMemo, useState} from "react";
import Link from "@/app/[locale]/_components/link";
import {LOCATION_HUB_REGIONS, type LocationHubRegion} from "@/data/location-types";
import {foldForSearch} from "@/lib/animal-map";
import {fillLocationsWords} from "@/lib/page-locations-words";

/** A page about the zoos or the reserves of one place. */
export type PlaceGuideRow = [
    slug: string,
    kind: "zoos" | "wildlife-reserves",
    region: LocationHubRegion,
    place: string,
    places: number,
    animals: number,
    /** Up to four of its animals, "Koala|Red Kangaroo". */
    preview: string,
    /** Everything it can be found by, folded, each word once. */
    words: string
];

export type PlaceGuideLabels = {
    eyebrow: string;
    title: string;
    description: string;
    benefits: string[];
    placeholder: string;
    all: string;
    zoos: string;
    reserves: string;
    allRegions: string;
    regions: Record<LocationHubRegion, string>;
    found: string;
    places: string;
    animals: string;
    /** "Zoos in {location}" and "Explore animal parks … {location} …". */
    zoosIn: string;
    reservesIn: string;
    zoosDescription: string;
    reservesDescription: string;
    openGuide: string;
    showMore: string;
    viewAll: string;
    noneTitle: string;
    noneBody: string;
    showAll: string;
    /** The way on to the search of all location guides, further down the page. */
    searchAll: string;
};

type PlaceGuideFinderProps = {guides: PlaceGuideRow[]; labels: PlaceGuideLabels};

const guideTitle = ([, kind, , place]: PlaceGuideRow, labels: PlaceGuideLabels) =>
    fillLocationsWords(kind === "zoos" ? labels.zoosIn : labels.reservesIn, {location: place});

function KindIcon({kind}: {kind: PlaceGuideRow[1]}) {
    return (
        <svg viewBox="0 0 24 24" aria-hidden="true" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.8">
            {kind === "zoos" ? (
                <><circle cx="7" cy="7" r="2" /><circle cx="17" cy="7" r="2" /><circle cx="4.5" cy="12" r="1.5" /><circle cx="19.5" cy="12" r="1.5" /><path d="M8 18.5c1.7 1.3 6.3 1.3 8 0 1.8-1.4.4-5.5-4-5.5s-5.8 4.1-4 5.5Z" /></>
            ) : (
                <><path d="M19.5 4.5C12 5 6.3 8.4 5.6 14.2c-.3 2.2 1.3 4.3 3.6 4.3 5.8 0 9.2-5.7 10.3-14Z" /><path d="M4 20c3.2-4.8 6.8-7.8 11.5-10" /></>
            )}
        </svg>
    );
}

function GuideCard({guide, labels}: {guide: PlaceGuideRow; labels: PlaceGuideLabels}) {
    const [slug, kind, region, place, places, animals, preview] = guide;
    const zoos = kind === "zoos";
    return (
        <Link
            href={`/locations/${slug}/${kind}`}
            className={`group flex h-full flex-col border p-4 transition duration-200 hover:-translate-y-1 md:p-5 ${zoos ? "border-amber-100/10 bg-[linear-gradient(145deg,rgba(53,48,34,0.34),rgba(29,38,31,0.62))]" : "border-primary-200/10 bg-[linear-gradient(145deg,rgba(29,49,35,0.5),rgba(25,37,31,0.62))]"} light:border-line-200 light:bg-canvas-950 light:bg-none`}
        >
            <div className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.13em] text-amber-100/85">
                <span className={`grid h-8 w-8 place-items-center rounded-full ${zoos ? "bg-amber-100/10 text-amber-100" : "bg-primary-300/10 text-primary-200"}`}><KindIcon kind={kind} /></span>
                <span>{zoos ? labels.zoos : labels.reserves}</span>
                <span className="text-ink-400">·</span>
                <span className="text-ink-300">{labels.regions[region]}</span>
            </div>
            <h3 className="mt-3 font-display text-xl font-bold text-amber-50 light:text-ink-100 md:text-2xl">{guideTitle(guide, labels)}</h3>
            <p className="mt-2 line-clamp-2 text-sm leading-6 text-ink-200">{fillLocationsWords(zoos ? labels.zoosDescription : labels.reservesDescription, {location: place})}</p>
            <p className="mt-3 text-xs font-semibold text-ink-300">{`${places} ${labels.places} · ${animals} ${labels.animals}`}</p>
            {preview ? (
                <div className="mt-3 flex flex-wrap gap-1.5 [&>span]:rounded-full [&>span]:bg-white/[0.055] [&>span]:px-2.5 [&>span]:py-1 [&>span]:text-[11px] [&>span]:text-ink-100">
                    {preview.split("|").map((animal) => <span key={animal}>{animal}</span>)}
                </div>
            ) : null}
            <span className="mt-4 inline-flex items-center text-sm font-bold text-primary-200 group-hover:text-primary-100">{labels.openGuide} <span aria-hidden="true" className="ml-1 transition-transform group-hover:translate-x-1">→</span></span>
        </Link>
    );
}

const MODE_CHIP = "min-h-10 shrink-0 rounded-full px-4 text-sm font-semibold transition";
const REGION_CHIP = "min-h-9 shrink-0 rounded-full px-3 text-xs font-semibold transition";
const MORE = "mt-5 min-h-11 items-center rounded-full border border-white/10 px-4 text-sm font-bold text-primary-200 hover:border-primary-300/30 hover:bg-white/[0.04]";
/** Shown at first: four on a phone, six elsewhere. */
const FIRST_ON_PHONES = 4;
const FIRST = 6;

/** The finder for the pages about the zoos and the reserves of a place. */
export default function PlaceGuideFinder({guides, labels}: PlaceGuideFinderProps) {
    const [typed, setTyped] = useState("");
    const [kind, setKind] = useState<PlaceGuideRow[1] | null>(null);
    const [region, setRegion] = useState<LocationHubRegion | null>(null);
    const [all, setAll] = useState(false);

    // Every word typed must begin a word the guide is known by; "in" and "of" say nothing.
    const found = useMemo(() => {
        const words = foldForSearch(typed).split(" ").filter((word) => word.length > 2);
        return guides.filter((guide) => {
            if (kind && guide[1] !== kind) return false;
            if (region && guide[2] !== region) return false;
            const known = ` ${foldForSearch(`${guideTitle(guide, labels)} ${labels.regions[guide[2]]}`)} ${guide[7]}`;
            return words.every((word) => known.includes(` ${word}`));
        });
    }, [guides, kind, labels, region, typed]);
    const regions = LOCATION_HUB_REGIONS.filter((entry) => guides.some((guide) => guide[2] === entry));
    const pick = (change: () => void) => () => {
        change();
        setAll(false);
    };

    return (
        <section className="relative overflow-hidden border border-white/[0.06] bg-[radial-gradient(circle_at_0%_0%,rgba(190,166,105,0.08),transparent_34%),linear-gradient(145deg,rgba(31,45,35,0.72),rgba(18,28,22,0.76))] p-5 light:border-line-200 light:bg-surface-900 light:bg-none md:p-8 lg:p-10">
            <div className="grid gap-9 lg:grid-cols-[0.54fr_1fr] lg:gap-12">
                <div className="lg:sticky lg:top-28 lg:self-start">
                    <p className="text-xs font-bold uppercase tracking-[0.18em] text-amber-100/80">{labels.eyebrow}</p>
                    <h2 className="mt-3 font-display text-3xl font-bold text-amber-50 light:text-ink-100 md:text-4xl">{labels.title}</h2>
                    <p className="mt-4 text-base leading-7 text-ink-200 md:text-lg">{labels.description}</p>
                    <ul className="mt-6 space-y-3">
                        {labels.benefits.map((benefit) => (
                            <li key={benefit} className="flex items-center gap-3 text-sm font-semibold text-ink-100">
                                <span aria-hidden="true" className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-primary-300/10 text-xs text-primary-200">✓</span>{benefit}
                            </li>
                        ))}
                    </ul>
                </div>

                <div className="min-w-0">
                    <label className="relative block">
                        <span className="sr-only">{labels.placeholder}</span>
                        <svg viewBox="0 0 24 24" aria-hidden="true" className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-ink-300" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="11" cy="11" r="7" /><path d="m20 20-4-4" /></svg>
                        <input
                            type="search"
                            value={typed}
                            onChange={(event) => pick(() => setTyped(event.target.value))()}
                            placeholder={labels.placeholder}
                            className="min-h-[3.25rem] w-full border border-white/10 bg-canvas-950/55 py-3 pl-12 pr-4 text-white outline-none placeholder:text-ink-300 focus:border-primary-400/60"
                        />
                    </label>

                    <div className="mt-4 flex gap-2 overflow-x-auto pb-2">
                        {([[null, labels.all], ["zoos", labels.zoos], ["wildlife-reserves", labels.reserves]] as const).map(([mode, label]) => (
                            <button key={label} type="button" aria-pressed={kind === mode} onClick={pick(() => setKind(mode))} className={`${MODE_CHIP} ${kind === mode ? "bg-primary-400 text-canvas-950" : "bg-white/[0.06] text-ink-100 hover:bg-white/10"}`}>{label}</button>
                        ))}
                    </div>
                    <div className="mt-1 flex gap-2 overflow-x-auto pb-2">
                        {[null, ...regions].map((entry) => (
                            <button key={entry ?? "all"} type="button" aria-pressed={region === entry} onClick={pick(() => setRegion(entry))} className={`${REGION_CHIP} ${region === entry ? "bg-amber-100 text-canvas-950" : "border border-white/[0.08] text-ink-200 hover:bg-white/[0.05]"}`}>{entry ? labels.regions[entry] : labels.allRegions}</button>
                        ))}
                    </div>

                    {found.length ? (
                        <>
                            <p aria-live="polite" className="mt-3 text-sm font-semibold text-ink-300">{`${found.length} ${labels.found}`}</p>
                            <div className="mt-4 grid gap-3 sm:grid-cols-2">
                                {(all ? found : found.slice(0, FIRST)).map((guide, index) => (
                                    <div key={`${guide[0]}-${guide[1]}`} className={!all && index >= FIRST_ON_PHONES ? "hidden sm:block" : undefined}>
                                        <GuideCard guide={guide} labels={labels} />
                                    </div>
                                ))}
                            </div>
                            {!all && found.length > FIRST_ON_PHONES ? (
                                <button type="button" onClick={() => setAll(true)} className={`${MORE} inline-flex sm:hidden`}>{labels.showMore} <span aria-hidden="true" className="ml-1">↓</span></button>
                            ) : null}
                            {!all && found.length > FIRST ? (
                                <button type="button" onClick={() => setAll(true)} className={`${MORE} hidden sm:inline-flex`}>{labels.viewAll} <span aria-hidden="true" className="ml-1">↓</span></button>
                            ) : null}
                        </>
                    ) : (
                        <div className="mt-5 border border-white/[0.06] bg-white/[0.035] px-5 py-8 text-center">
                            <h3 className="font-display text-2xl font-bold text-amber-50 light:text-ink-100">{labels.noneTitle}</h3>
                            <p className="mx-auto mt-2 max-w-md text-sm leading-6 text-ink-200">{labels.noneBody}</p>
                            <button
                                type="button"
                                onClick={pick(() => { setTyped(""); setKind(null); setRegion(null); })}
                                className="mt-5 min-h-11 rounded-full bg-primary-400 px-5 text-sm font-bold text-canvas-950"
                            >
                                {labels.showAll}
                            </button>
                            <a href="#location-guides" className="mx-auto mt-4 block w-fit text-sm font-semibold text-primary-200 underline underline-offset-4 hover:text-primary-100">{labels.searchAll}</a>
                        </div>
                    )}
                </div>
            </div>
        </section>
    );
}
