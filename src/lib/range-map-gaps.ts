import regionsFile from "@/data/animal-range-regions.json";
import {resolveNativeRangePresentation, type NativeRangeRegionKey} from "@/data/native-range";
import publishedSlugs from "@/data/published-seo-slugs.json";
import {getSpeciesBySlug} from "@/data/species";
import {getSnapshotSpeciesBySlug} from "@/lib/published-seo-page-data";
import {placesLeftOut} from "@/lib/range-text-places";
import {getPublishedSpeciesForContent} from "@/lib/static-species-overlay";

export type RangeMapGap = {slug: string; range: string; shown: NativeRangeRegionKey[]; missing: string[]; reason?: string};

const REASONS: Record<string, string> = regionsFile.leftOut;

/**
 * Every published animal whose map leaves out a place that its own range text names. For scripts/checkRangeMaps.mts and
 * the test only: it loads the whole catalogue.
 */
export function rangeMapGaps(): {mapped: number; gaps: RangeMapGap[]} {
    let mapped = 0;
    const gaps = publishedSlugs.animals.flatMap((slug) => {
        // As the list of animals reads it, and as its own page does, which may have a more exact text.
        const entries = [getSpeciesBySlug(slug) ?? getSnapshotSpeciesBySlug(slug), getPublishedSpeciesForContent(slug)];
        const found = entries.flatMap((entry) => {
            const presentation = entry && resolveNativeRangePresentation(entry);
            if (!entry || presentation?.kind !== "mapped") return [];
            const {regions: shown} = presentation.descriptor;
            return [{slug, range: entry.analysis.nativeRange, shown, missing: placesLeftOut(entry.analysis.nativeRange, shown), reason: REASONS[slug]}];
        });
        if (found.length) mapped += 1;
        return found.filter(({missing}) => missing.length).slice(0, 1);
    });
    return {mapped, gaps};
}
