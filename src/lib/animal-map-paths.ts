import {drawingFileName} from "@/lib/drawing-versions";

/**
 * Where the world animal map's two data files and its small pictures are. In a file of their own, so that a page can start
 * loading them without carrying the rest of the map's code.
 */

/** Places, their sizes and the names of all animals. Small: loaded when the map comes into view. */
export const ANIMAL_MAP_DATA_PATH = "/data/animal-map.json";
/** Which animals are on the list of which place. Bigger: loaded when somebody first opens a place or picks an animal. */
export const ANIMAL_MAP_LISTS_PATH = "/data/animal-map-lists.json";

/** An animal as it stands on the map, and on the drawn maps of the guides: its drawing, small and cut to the animal (src/app/img/species/map/[file]/route.ts). */
export function mapAnimalPicture(slug: string): string {
    return `/img/species/map/${drawingFileName(slug)}`;
}

/**
 * The size of those pictures: this many pixels are the box of one animal, twice the size it has on the map, for sharp
 * screens. A long flat animal may be wider than the box (map-animal-picture.ts).
 */
export const MAP_ANIMAL_BOX = 112;
