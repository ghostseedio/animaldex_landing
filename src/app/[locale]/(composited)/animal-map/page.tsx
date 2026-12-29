import type {Metadata} from "next";
import Link from "@/app/[locale]/_components/link";
import AnimalMapDirectory from "@/app/[locale]/(composited)/animal-map/_components/animal-map-directory";
import AnimalWorldMapLoader from "@/app/[locale]/(composited)/animal-map/_components/animal-world-map-loader";
import {contentThumb} from "@/data/content-thumbnails";
import {placeAnimalsSource} from "@/data/place-animals";
import {ANIMAL_MAP_DATA_PATH, ANIMAL_MAP_LISTS_PATH, fill} from "@/lib/animal-map";
import {buildAnimalMap} from "@/lib/animal-map-data";
import {animalMapPageWords} from "@/lib/animal-map-page-words";
import {buildPageMetadata, clampMetaDescription} from "@/lib/seo/page-metadata";
import {breadcrumbJsonLd, jsonLdHtml, organizationRef, webPageJsonLd} from "@/lib/seo/structured-data";
import {getAbsoluteAssetUrl, getAbsoluteUrl} from "@/lib/site";

export const revalidate = 86400;

export function generateStaticParams() {
    return [{locale: "en"}, {locale: "id"}];
}

const PATH = "/animal-map";

/** The numbers and the date the sentences are filled with, as this language writes them. */
function facts(locale: string) {
    const {file: {places, animals}, lists: {addedByHand}} = buildAnimalMap();
    const byHand = Object.values(addedByHand);
    const number = new Intl.NumberFormat(locale);
    return {
        places: number.format(places.length),
        listed: number.format(places.filter((place) => place.animals > 0).length),
        animals: number.format(animals.length),
        byHand: number.format(byHand.reduce((sum, list) => sum + list.length, 0)),
        byHandPlaces: number.format(byHand.length),
        date: new Intl.DateTimeFormat(locale, {day: "numeric", month: "long", year: "numeric", timeZone: "UTC"}).format(new Date(`${placeAnimalsSource.generatedAt}T00:00:00Z`))
    };
}

export function generateMetadata({params}: {params: {locale: string}}): Metadata {
    const words = animalMapPageWords(params.locale);
    const values = facts(params.locale);
    const picture = contentThumb("locations-hub");
    return buildPageMetadata({
        locale: params.locale,
        path: PATH,
        title: fill(words.metaTitle, values),
        description: fill(words.metaDescription, values),
        image: picture.src,
        imageAlt: picture.alt,
        imageWidth: picture.width,
        imageHeight: picture.height
    });
}

/** The page, where it sits, and the data behind the map, with GBIF named as its source. The licences are the records' own: we claim none. */
function structuredData(locale: string) {
    const words = animalMapPageWords(locale);
    const values = facts(locale);
    const page = webPageJsonLd({
        locale,
        path: PATH,
        name: words.title,
        description: clampMetaDescription(fill(words.metaDescription, values)),
        dateModified: placeAnimalsSource.generatedAt
    });
    const dataset = {
        "@context": "https://schema.org",
        "@type": "Dataset",
        "@id": `${getAbsoluteUrl("en", PATH)}#data`,
        name: fill(words.datasetName, values),
        description: fill(words.datasetDescription, values),
        url: getAbsoluteUrl(locale, PATH),
        inLanguage: locale,
        dateModified: placeAnimalsSource.generatedAt,
        temporalCoverage: "2000/2026",
        spatialCoverage: {"@type": "Place", name: "World"},
        isAccessibleForFree: true,
        creator: organizationRef(),
        isBasedOn: {"@type": "CreativeWork", name: placeAnimalsSource.name, url: placeAnimalsSource.url},
        creditText: `${placeAnimalsSource.name}. ${placeAnimalsSource.licence}.`,
        distribution: [ANIMAL_MAP_DATA_PATH, ANIMAL_MAP_LISTS_PATH].map((path) => ({
            "@type": "DataDownload",
            encodingFormat: "application/json",
            contentUrl: getAbsoluteAssetUrl(path)
        }))
    };
    const breadcrumb = breadcrumbJsonLd(locale, [
        {name: "AnimalDex", path: "/"},
        {name: words.locationsLink, path: "/locations"},
        {name: words.title, path: PATH}
    ]);
    return jsonLdHtml([page, dataset, breadcrumb]);
}

export default function AnimalMapPage({params}: {params: {locale: string}}) {
    const {locale} = params;
    const words = animalMapPageWords(locale);
    const values = facts(locale);
    const plainLink = "font-semibold text-primary-200 underline underline-offset-4";

    /** A sentence with a link in the middle of it: the text around "{name}", and the link in its place. */
    const linked = (text: string, links: Record<string, JSX.Element>) => text.split(/(\{\w+\})/).map((part, index) => {
        const link = links[part.slice(1, -1)];
        return link ? <span key={index}>{link}</span> : part;
    });
    const fileLink = (path: string) => <a href={path} className={plainLink}>{path}</a>;

    return (
        <article className="mx-auto flex w-full max-w-[86rem] flex-col gap-10 px-4 py-10 md:gap-14 md:px-8 md:py-14">
            <script type="application/ld+json" dangerouslySetInnerHTML={{__html: structuredData(locale)}} />
            <header className="max-w-3xl">
                <h1 className="font-display text-4xl font-bold leading-tight text-white md:text-6xl">{words.title}</h1>
                <p className="mt-4 text-lg leading-8 text-ink-200">{words.intro}</p>
            </header>

            <AnimalWorldMapLoader locale={locale} />

            <section className="max-w-3xl">
                <p className="mb-10 leading-7 text-ink-200">
                    {linked(fill(words.introCounts, values), {source: <a href={placeAnimalsSource.url} className={plainLink}>GBIF</a>})}
                </p>
                <h2 className="font-display text-3xl font-bold text-white md:text-4xl">{words.howTitle}</h2>
                <ol className="mt-4 list-decimal space-y-2 pl-5 leading-7 text-ink-200">
                    {words.how.map((step) => <li key={step}>{step}</li>)}
                </ol>
                <p className="mt-5 flex flex-wrap gap-x-6 gap-y-2">
                    <Link href="/locations" className={plainLink}>{words.locationsLink}</Link>
                    <Link href="/animals" className={plainLink}>{words.animalsLink}</Link>
                </p>
            </section>

            <section className="max-w-3xl">
                <h2 className="font-display text-3xl font-bold text-white md:text-4xl">{words.faqTitle}</h2>
                {words.faq.map(({question, answer}) => (
                    <div key={question} className="mt-6">
                        <h3 className="text-lg font-semibold text-white">{question}</h3>
                        <p className="mt-2 leading-7 text-ink-200">
                            {linked(fill(answer, values), {placesFile: fileLink(ANIMAL_MAP_DATA_PATH), listsFile: fileLink(ANIMAL_MAP_LISTS_PATH)})}
                        </p>
                    </div>
                ))}
            </section>

            {/* Last, because it is long: 640 places. The answers above should not wait behind it. */}
            <section>
                <h2 className="font-display text-3xl font-bold text-white md:text-4xl">{words.directoryTitle}</h2>
                <p className="mb-6 mt-3 max-w-3xl leading-7 text-ink-200">{fill(words.directoryIntro, values)}</p>
                <AnimalMapDirectory locale={locale} words={words} />
            </section>
        </article>
    );
}
