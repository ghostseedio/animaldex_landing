import {getSpeciesArtworkRoute} from "@/data/species-artwork";

/**
 * A species not found yet is its silhouette art on the canvas (iOS IOS-21, d1fa2511), never a greyed-out photo, so a
 * grid reads as one set: the catalog's tiles and a binder's missing slots. The parent box is `relative`.
 */
export default function SpeciesSilhouette({slug}: {slug: string}) {
    const url = `url(${getSpeciesArtworkRoute(slug)})`;
    return (
        <span
            aria-hidden="true"
            className="absolute inset-[18%] block bg-white/[0.16]"
            style={{maskImage: url, WebkitMaskImage: url, maskPosition: "center", WebkitMaskPosition: "center", maskRepeat: "no-repeat", WebkitMaskRepeat: "no-repeat", maskSize: "contain", WebkitMaskSize: "contain"}}
        />
    );
}
