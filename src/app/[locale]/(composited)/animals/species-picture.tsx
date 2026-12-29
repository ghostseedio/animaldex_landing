import type {ComponentProps} from "react";
import SpeciesArtworkImage from "@/app/[locale]/(composited)/animals/species-artwork-image";
import {getSpeciesPictureName} from "@/data/species-artwork-index";
import {speciesImagePath} from "@/lib/species-image-path";

/**
 * SpeciesArtworkImage for a part the server writes: the animal's drawing at the address search engines may read (see
 * `speciesPictureSrc`). A part the browser draws gets its address from the server and uses SpeciesArtworkImage.
 */
export default function SpeciesPicture(props: ComponentProps<typeof SpeciesArtworkImage>) {
    const name = getSpeciesPictureName(props.slug);
    return <SpeciesArtworkImage {...props} src={props.src ?? (name ? speciesImagePath(name) : undefined)} />;
}
