import {ANIMAL_MAP_DATA_PATH} from "@/lib/animal-map";
import {animalMapFileResponse, buildAnimalMap} from "@/lib/animal-map-data";
import {getSiteUrl} from "@/lib/site";

export const dynamic = "force-static";

/** Which animals are on the list of which place: the bigger half of the world animal map's data, loaded when first needed. */
export function GET() {
    const {version, lists, addedByHand} = buildAnimalMap().lists;
    return animalMapFileResponse({
        about: "For each place, by slug: the animals that live there, most often recorded first. The numbers are positions, "
            + "counted from 0, in the animals list of the first file. Use both files only when their versions are the same. "
            + "addedByHand names the animals on these lists that no open record shows in that place: they live there, but "
            + "sightings of threatened animals are often kept secret. All others have open sighting records there.",
        animalsFile: `${getSiteUrl()}${ANIMAL_MAP_DATA_PATH}`,
        version,
        lists,
        addedByHand
    });
}
