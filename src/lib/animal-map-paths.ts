/**
 * Where the world animal map's two data files are. In a file of their own, so that a page can start loading them without
 * carrying the rest of the map's code.
 */

/** Places, their sizes and the names of all animals. Small: loaded when the map comes into view. */
export const ANIMAL_MAP_DATA_PATH = "/data/animal-map.json";
/** Which animals are on the list of which place. Bigger: loaded when somebody first opens a place or picks an animal. */
export const ANIMAL_MAP_LISTS_PATH = "/data/animal-map-lists.json";
