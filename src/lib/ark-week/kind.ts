import {speciesPictureSrc} from "@/data/species-artwork-index";
import {isPublishedAnimalSlug} from "@/lib/published-seo-slugs";
import {originalAnimalSlug} from "@/lib/same-animal-pages";
import type {ArkWeekKind} from "@/lib/ark-week/week";

/** A kind with its drawing and, where it has one, its page on this site. */
export const kindOf = (kind: string, slug: string | null = null): ArkWeekKind => {
    const filed = slug || kind.toLowerCase().replace(/ /g, "-"), page = originalAnimalSlug(filed);
    return {kind, slug: filed, src: speciesPictureSrc(filed), href: isPublishedAnimalSlug(page) ? `/animals/${page}` : null};
};
