import regionsFile from "@/data/animal-range-regions.json";
import type {NativeRangeRegionKey} from "@/data/native-range";

let regionsBySlug: Map<string, NativeRangeRegionKey[]> | null = null;

/**
 * The regions set by hand for an animal whose map left out a part of the world that its own text names, or undefined.
 * Read when a map is first asked for, so that browser code that only wants a region's name does not carry the list.
 */
export function rangeRegionsOf(slug: string): NativeRangeRegionKey[] | undefined {
    regionsBySlug ??= new Map(
        Object.entries(regionsFile.ranges as Record<string, string[]>).flatMap(([regions, slugs]) => slugs.map((slug) => [slug, regions.split(", ") as NativeRangeRegionKey[]] as const))
    );
    return regionsBySlug.get(slug);
}
