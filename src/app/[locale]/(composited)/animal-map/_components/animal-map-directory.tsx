import AnimalMapDirectoryList, {type DirectoryLine} from "@/app/[locale]/(composited)/animal-map/_components/animal-map-directory-list";
import {fill} from "@/lib/animal-map";
import {buildAnimalMapDirectory, type DirectoryPlace} from "@/lib/animal-map-data";
import type {AnimalMapPageWords} from "@/lib/animal-map-page-words";
import {isEnglishOnlyLocation} from "@/lib/english-only-locations";
import {getLocalePath} from "@/lib/site";

/**
 * The whole map in words: every place with a link, how many animals are on its list and a few of them. For search
 * engines, AI assistants and readers without JavaScript. About 640 lines, so no line carries a class: the looks come
 * from the one block around them.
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
        <div className="grid gap-10 text-sm leading-6 text-ink-200 [&_a:hover]:decoration-primary-400 [&_a]:font-semibold [&_a]:text-white [&_a]:underline [&_a]:decoration-line-100 [&_a]:underline-offset-4 [&_h3]:font-display [&_h3]:text-2xl [&_h3]:font-bold [&_h3]:text-white [&_h4]:mt-6 [&_h4]:text-base [&_h4]:font-semibold [&_h4]:text-white [&_li]:mb-2 [&_ul]:mt-3 [&_ul_ul]:mt-2 [&_ul_ul]:border-l [&_ul_ul]:border-line-200 [&_ul_ul]:pl-4 [@media(min-width:900px)]:[&_section>ul]:columns-2 [@media(min-width:900px)]:[&_section>ul]:gap-x-10">
            <nav aria-label={words.directoryTitle} className="flex flex-wrap gap-x-5 gap-y-2">
                {regions.map(({region}) => <a key={region} href={`#${region}`}>{words.regions[region]}</a>)}
            </nav>
            {regions.map(({region, count, places, acrossBorders}) => (
                <section key={region} id={region} className="scroll-mt-24">
                    <h3>{words.regions[region]}</h3>
                    <p>{count === 1 ? words.directoryPlacesOne : fill(words.directoryPlaces, {count: number.format(count)})}</p>
                    {places.length > 0 ? <AnimalMapDirectoryList lines={places.map(line)} /> : null}
                    {places.length > 0 && acrossBorders.length > 0 ? <h4>{words.directoryAcross}</h4> : null}
                    {acrossBorders.length > 0 ? <AnimalMapDirectoryList lines={acrossBorders.map(line)} /> : null}
                </section>
            ))}
        </div>
    );
}
