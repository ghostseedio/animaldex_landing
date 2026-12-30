import {placeAnimalsSource} from "@/data/place-animals";
import {ANIMAL_MAP_LISTS_PATH} from "@/lib/animal-map";
import {animalMapFileResponse, buildAnimalMap} from "@/lib/animal-map-data";
import {getAbsoluteUrl, getSiteUrl} from "@/lib/site";

export const dynamic = "force-static";

/**
 * The places of the world animal map (/animal-map) and the names of its animals, for the map itself and for anybody who
 * reads data rather than pages. Which animals are on the list of which place is in a second file, animal-map-lists.json.
 */
export function GET() {
    const {version, places, animals} = buildAnimalMap().file;
    return animalMapFileResponse({
        about: "Places with an AnimalDex guide, and how many of the animals on AnimalDex live in each of them. Each entry of "
            + "animals is: slug, name, group, number of places it lives in. The animal of a place is the one that stands for "
            + "it on the map, chosen by us from its list. A very big place has more of them, each drawn in a part of it where "
            + "the animal lives; those spots are no sightings. The lists are made from open sighting records; a few animals "
            + "were added by hand, and the lists file marks those.",
        page: getAbsoluteUrl("en", "/animal-map"),
        placePages: `${getSiteUrl()}/locations/{slug}`,
        animalPages: `${getSiteUrl()}/animals/{slug}`,
        lists: `${getSiteUrl()}${ANIMAL_MAP_LISTS_PATH}`,
        source: {name: placeAnimalsSource.name, url: placeAnimalsSource.url, records: placeAnimalsSource.licence},
        recordsRead: placeAnimalsSource.generatedAt,
        version,
        places,
        animals
    });
}
