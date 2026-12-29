import NativeRangeMapView, {type NativeRangeFacts, type NativeRangeMapViewProps} from "@/app/[locale]/(composited)/animals/[slug]/native-range-map-view";
import type {SpeciesEntry} from "@/data/species";
import {
    getNativeRangeAccent,
    getNativeRangeDisplayLabel,
    getNativeRangeOverlayAssetPath,
    getNativeRangeRegionLabelFor,
    getNativeRangeTierLabel,
    NATIVE_RANGE_WORLD_BASE_ASSET,
    resolveNativeRangePresentation
} from "@/data/native-range";
import {exactRangeOf} from "@/lib/exact-animal-ranges";

/**
 * What the native range card says about an animal. Null when the range text could not be mapped to a region: the text
 * itself still stands in the facts, and a "Location unknown" card next to "Native range: Democratic Republic of the
 * Congo" would only contradict it.
 */
export function nativeRangeFacts(entry: SpeciesEntry): NativeRangeFacts | null {
    const presentation = resolveNativeRangePresentation(entry);
    if (presentation.kind === "hidden") return null;
    if (presentation.kind === "textOnly") {
        return {kind: null, place: presentation.title, regions: [], world: null, habitat: presentation.body ?? null};
    }
    const {descriptor} = presentation;
    const regions = descriptor.regions.map((region) => ({
        name: getNativeRangeRegionLabelFor(entry, region),
        color: getNativeRangeAccent(region),
        shape: getNativeRangeOverlayAssetPath(region)
    }));
    const hasShapes = regions.some((region) => region.shape);
    return {
        kind: getNativeRangeTierLabel(descriptor),
        place: hasShapes ? null : exactRangeOf(entry.slug) ?? getNativeRangeDisplayLabel(descriptor),
        // Without a map the words above already name them all.
        regions: hasShapes ? regions : [],
        world: hasShapes ? NATIVE_RANGE_WORLD_BASE_ASSET : null,
        habitat: descriptor.habitatText ?? null
    };
}

type NativeRangeMapCardProps = Omit<NativeRangeMapViewProps, "facts" | "wildHint"> & {
    entry: SpeciesEntry;
    settingTag?: string | null;
    humanContext?: string | null;
};

export default function NativeRangeMapCard({entry, settingTag, humanContext, ...view}: NativeRangeMapCardProps) {
    const facts = nativeRangeFacts(entry);
    if (!facts) return null;
    // A zoo animal: say what the same animal earns in the wild.
    const wildHint = settingTag?.trim().toLowerCase() === "zoo" || humanContext?.trim().toLowerCase() === "captive";
    return <NativeRangeMapView facts={facts} wildHint={wildHint} {...view} />;
}
