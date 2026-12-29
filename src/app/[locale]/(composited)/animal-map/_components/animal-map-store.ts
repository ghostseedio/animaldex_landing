import type {AnimalMapFile, AnimalMapLists, AnimalMapListsFile} from "@/lib/animal-map";
import {ANIMAL_MAP_DATA_PATH, ANIMAL_MAP_LISTS_PATH} from "@/lib/animal-map-paths";

/**
 * The map's two data files, each fetched once per visit however often the map is opened. A failed fetch is forgotten, so
 * "Try again" really tries again.
 *
 * The address says what the map needs of the file. A browser may show its old copy of an address once more before it asks
 * for a new one, and in a copy from before 30 December 2026 no place has its animal.
 */
const PLACES = `${ANIMAL_MAP_DATA_PATH}?with=animals`;
let places: Promise<AnimalMapFile> | null = null;
let withLists: Promise<AnimalMapWithLists> | null = null;

export type AnimalMapWithLists = {file: AnimalMapFile; lists: AnimalMapLists};

async function getJson<T>(address: string, cache?: RequestCache): Promise<T> {
    const response = await fetch(address, {cache});
    if (!response.ok) throw new Error(`${address} answered ${response.status}`);
    return await response.json() as T;
}

export function loadAnimalMap(): Promise<AnimalMapFile> {
    if (!places) {
        places = getJson<AnimalMapFile>(PLACES);
        places.catch(() => { places = null; });
    }
    return places;
}

/**
 * The animals of every place. The lists point into the first file by position, so the two must come from the same build:
 * after a deploy a browser can still hold the old first file, and then it is fetched again before anything is shown.
 */
export function loadAnimalMapLists(): Promise<AnimalMapWithLists> {
    if (!withLists) {
        withLists = (async () => {
            let file = await loadAnimalMap();
            const {version, lists} = await getJson<AnimalMapListsFile>(`${ANIMAL_MAP_LISTS_PATH}?v=${file.version}`);
            if (version !== file.version) {
                file = await getJson<AnimalMapFile>(`${PLACES}&v=${version}`, "reload");
                if (version !== file.version) throw new Error("The two animal map files are of different builds");
                places = Promise.resolve(file);
            }
            return {file, lists};
        })();
        withLists.catch(() => { withLists = null; });
    }
    return withLists;
}
