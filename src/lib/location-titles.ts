/**
 * The title of a location guide that brings none of its own: "Animals in Zambia: 162 Species You Can Spot".
 *
 * The number is how many AnimalDex species stand on the place's list (`countPlaceAnimals`): the ones with open sighting
 * records there, and in some places a few added by hand because their positions are kept secret. The page counts the
 * two apart.
 */

/** About what a search result shows of a title. */
export const LOCATION_TITLE_MAX = 60;

/** Below this the number says more about the records than about the place, so the title leaves it out. */
const SMALLEST_COUNT_IN_A_TITLE = 10;

/** The longest wording that still fits: a long place name loses words, never the place or the number first. */
export function locationTitle(placePhrase: string, recordedAnimals: number): string {
    const start = `Animals ${placePhrase}`;
    const wordings = recordedAnimals < SMALLEST_COUNT_IN_A_TITLE
        ? [`${start}: What You Can Spot`]
        : [
            `${start}: ${recordedAnimals} Species You Can Spot`,
            `${start}: ${recordedAnimals} Species to Spot`,
            `${start}: ${recordedAnimals} Species`
        ];
    return wordings.find((title) => title.length <= LOCATION_TITLE_MAX) ?? start;
}

/** A place after its preposition: "in Zambia", "on Kangaroo Island", "at Singapore Zoo". Every guide brings its own. */
export function placePhraseOf({name, placePhrase}: {name: string; placePhrase?: string}): string {
    return placePhrase ?? `in ${name}`;
}
