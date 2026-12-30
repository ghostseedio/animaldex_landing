import regionsFile from "@/data/animal-range-regions.json";
import {resolveNativeRangePresentation, type NativeRangeRegionKey} from "@/data/native-range";
import publishedSlugs from "@/data/published-seo-slugs.json";
import {getSpeciesBySlug} from "@/data/species";
import {getSnapshotSpeciesBySlug} from "@/lib/published-seo-page-data";
import {placesLeftOut, regionsNotNamed} from "@/lib/range-text-places";
import {getPublishedSpeciesForContent} from "@/lib/static-species-overlay";

type RangeMap = {slug: string; range: string; shown: NativeRangeRegionKey[]};
/** A map that does not fit its text, and the places or regions that only one of the two has. */
export type RangeMapGap = RangeMap & {places: string[]; reason?: string};

/** As the list of animals reads it, and as its own page does, which may have a more exact text. */
function mapsOf(slug: string): RangeMap[] {
    return [getSpeciesBySlug(slug) ?? getSnapshotSpeciesBySlug(slug), getPublishedSpeciesForContent(slug)].flatMap((entry) => {
        const presentation = entry && resolveNativeRangePresentation(entry);
        return entry && presentation?.kind === "mapped" ? [{slug, range: entry.analysis.nativeRange, shown: presentation.descriptor.regions}] : [];
    });
}

/**
 * Every published animal whose map leaves out a place that its own range text names, and every one whose map shows a
 * region that no name in the text stands for. For scripts/checkRangeMaps.mts and the test only: it loads the whole
 * catalogue.
 */
export function rangeMapGaps(): {mapped: number; leftOut: RangeMapGap[]; notNamed: RangeMapGap[]} {
    const maps = publishedSlugs.animals.map(mapsOf).filter((found) => found.length);
    const gaps = (placesOf: (range: string, shown: NativeRangeRegionKey[]) => string[], reasons: Record<string, string>) =>
        maps.flatMap((found) => found
            .map((map) => ({...map, places: placesOf(map.range, map.shown), reason: reasons[map.slug]}))
            .filter(({places}) => places.length)
            .slice(0, 1));
    return {mapped: maps.length, leftOut: gaps(placesLeftOut, regionsFile.leftOut), notNamed: gaps(regionsNotNamed, regionsFile.notNamed)};
}
