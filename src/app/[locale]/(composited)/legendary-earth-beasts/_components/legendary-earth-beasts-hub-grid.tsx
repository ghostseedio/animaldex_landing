"use client";

import {useKept} from "@/app/[locale]/(composited)/_components/use-kept";
import BeastTiles, {type BeastTileWords} from "@/app/[locale]/(composited)/legendary-earth-beasts/_components/beast-tiles";
import {beastMatchesHubFilter, type LegendaryBeastCard, type LegendaryEarthBeastHubFilterId} from "@/lib/legendary-beast-filters";
import {fillTopics} from "@/lib/page-topics-words";

type LegendaryEarthBeastsHubGridProps = {
    beasts: LegendaryBeastCard[];
    filters: Array<{id: LegendaryEarthBeastHubFilterId; label: string}>;
    /** The id of the sentence that says what the filters are for. */
    filtersNoteId: string;
    /** "Showing {shown} of {total} Legendary Earth Beasts" */
    showing: string;
    words: BeastTileWords;
};

/** All the beasts, and a row of chips that leaves some of them out. */
export default function LegendaryEarthBeastsHubGrid({beasts, filters, filtersNoteId, showing, words}: LegendaryEarthBeastsHubGridProps) {
    const [picked, setActive] = useKept("type", "all");
    const active = filters.find((filter) => filter.id === picked)?.id ?? "all";
    const shown = beasts.filter((beast) => beastMatchesHubFilter(beast, active));

    return (
        <>
            <div role="group" aria-labelledby={filtersNoteId} className="mt-4 flex flex-wrap gap-2">
                {filters.map((filter) => (
                    <button key={filter.id} type="button" className="chip chip-link" aria-pressed={filter.id === active} onClick={() => setActive(filter.id)}>{filter.label}</button>
                ))}
            </div>
            <p className="label mb-3 mt-5" aria-live="polite">{fillTopics(showing, {shown: shown.length, total: beasts.length})}</p>
            <BeastTiles beasts={shown} words={words} className="sm:grid-cols-3 lg:grid-cols-5" firstScreen={2} />
        </>
    );
}
