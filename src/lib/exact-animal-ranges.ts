import rangesFile from "@/data/exact-animal-ranges.json";
import {nativeRangeRegionsNamed} from "@/data/native-range";
import type {SpeciesEntry} from "@/data/species";

const RANGE_OF = new Map(
    Object.entries(rangesFile.ranges as Record<string, string[]>).flatMap(([range, slugs]) => slugs.map((slug) => [slug, range] as const))
);

export function exactRangeOf(slug: string): string | undefined {
    return RANGE_OF.get(slug);
}

/**
 * The country or island an animal lives in, for a record that only names a part of the world ("Sub-Saharan Africa" for a
 * lemur, "North America" for a bat of Honduras) or holds the habitat a second time where the range belongs. The map card
 * keeps its region: it knows no smaller ones.
 */
export function withExactRange(entry: SpeciesEntry): SpeciesEntry {
    const range = exactRangeOf(entry.slug);
    if (!range) return entry;
    const {nativeRange, nativeRangeKeys, habitat} = entry.analysis;
    const regions = nativeRangeRegionsNamed(nativeRange);
    if (!regions && nativeRange !== habitat) return entry;
    return {...entry, analysis: {...entry.analysis, nativeRange: range, nativeRangeKeys: nativeRangeKeys ?? regions ?? undefined}};
}
