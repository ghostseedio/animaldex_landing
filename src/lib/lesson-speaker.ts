/** Which animal speaks on a lesson page (its floating button, "Summarise this"). Server only: it knows every rock and place. */
import {getLegendaryEarthBeast} from "@/data/legendary-earth-beasts";
import {originalAnimalSlug} from "@/lib/same-animal-pages";

/** Four lessons are about a whole group. One animal of that group speaks on their page. */
const SPEAKS_FOR: Readonly<Record<string, string>> = {
    "molly-fish": "black-molly",
    "mountain-lion": "cougar",
    "spider": "orb-weaver-spider",
    "true-fly": "house-fly"
};

/**
 * The animal whose chat opens on a lesson page. On the page of a rock or a place it is the real animal behind it: some of
 * them are beings in a living culture, and we put no words in their mouth.
 */
export function lessonSpeaker(lessonSlug: string): string {
    return originalAnimalSlug(getLegendaryEarthBeast(lessonSlug)?.speciesSlug ?? SPEAKS_FOR[lessonSlug] ?? lessonSlug);
}
