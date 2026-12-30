import AnimalMapDirectoryList, {type DirectoryLine} from "@/app/[locale]/(composited)/animal-map/_components/animal-map-directory-list";
import {fill} from "@/lib/animal-map";
import {buildAnimalMapDirectory, type DirectoryPlace} from "@/lib/animal-map-data";
import type {AnimalMapPageWords} from "@/lib/animal-map-page-words";
import {isEnglishOnlyLocation} from "@/lib/english-only-locations";
import {getLocalePath} from "@/lib/site";

/** The look of the lines, said once on the block around them: about 640 lines, and no line carries a class. */
const LINES = [
    "text-[0.9375rem] leading-6 text-ink-300 [&_a:hover]:decoration-current [&_a]:font-semibold [&_a]:text-white [&_a]:underline [&_a]:decoration-line-100 [&_a]:underline-offset-4",
    "[&_h4]:mt-5 [&_h4]:font-sans [&_h4]:text-[1.0625rem] [&_h4]:font-semibold [&_h4]:text-white [&_li]:mb-2 [&_ul]:mt-2 [&_ul_ul]:border-l [&_ul_ul]:border-white/10 [&_ul_ul]:pl-4",
    "[@media(min-width:900px)]:[&>ul]:columns-2 [@media(min-width:900px)]:[&>ul]:gap-x-10"
].join(" ");

/**
 * The whole map in words, in a fold-out for each part of the world: every place with a link, how many animals are on its
 * list and a few of them. For search engines, AI assistants and readers without JavaScript.
 */
export default function AnimalMapDirectory({locale, words}: {locale: string; words: AnimalMapPageWords}) {
    const regions = buildAnimalMapDirectory(locale);
    const number = new Intl.NumberFormat(locale);

    const describe = ({animals, typical}: DirectoryPlace) => animals === 0 ? words.directoryNoList
        : fill(animals === 1 ? words.directoryLineOne : words.directoryLine, {count: number.format(animals), names: typical.join(", ")});
    const line = (place: DirectoryPlace): DirectoryLine => {
        // A guide without an Indonesian page is linked at its English address, not at one that only redirects.
        const href = getLocalePath(isEnglishOnlyLocation(place.slug) ? "en" : locale, `/locations/${place.slug}`);
        const text = describe(place);
        return place.inside.length > 0 ? [place.name, href, text, place.inside.map(line)] : [place.name, href, text];
    };

    return (
        <div className="mt-5 border-t border-white/10">
            {regions.map(({region, count, places, acrossBorders}) => (
                <details key={region} id={region} className="fold scroll-mt-24">
                    <summary>
                        <h3>{words.regions[region]}</h3>
                        <span className="min-w-0 flex-1 text-[0.9375rem] font-medium text-ink-300">{count === 1 ? words.directoryPlacesOne : fill(words.directoryPlaces, {count: number.format(count)})}</span>
                    </summary>
                    <div className="!max-w-none">
                        <div className={LINES}>
                            {places.length > 0 ? <AnimalMapDirectoryList lines={places.map(line)} /> : null}
                            {places.length > 0 && acrossBorders.length > 0 ? <h4>{words.directoryAcross}</h4> : null}
                            {acrossBorders.length > 0 ? <AnimalMapDirectoryList lines={acrossBorders.map(line)} /> : null}
                        </div>
                    </div>
                </details>
            ))}
        </div>
    );
}
