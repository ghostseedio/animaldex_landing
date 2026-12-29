import {listBlocks} from "@/data/list-extras";
import type {ListExtras} from "@/data/list-extras/types";
import {getAbsoluteAssetUrl} from "@/lib/site";

/** The photos of a list as schema.org ImageObjects, so that a search engine can show who made each one. */
export function listPhotoSchemas(extras: ListExtras) {
    return listBlocks(extras).flatMap((block) => block.kind !== "photos" ? [] : block.items.map(({heading, photo}) => ({
        "@context": "https://schema.org",
        "@type": "ImageObject",
        contentUrl: getAbsoluteAssetUrl(photo.src),
        width: photo.width,
        height: photo.height,
        caption: [`${heading}.`, photo.caption ?? photo.alt].join(" "),
        creator: {"@type": /^(NOAA|U\.S\.|Personnel)/.test(photo.author) ? "Organization" : "Person", name: photo.author},
        creditText: `${photo.author}, ${photo.licence}`,
        // A public domain work has no licence to link to.
        ...(photo.licenceUrl ? {license: photo.licenceUrl} : {}),
        acquireLicensePage: photo.sourceUrl
    })));
}
