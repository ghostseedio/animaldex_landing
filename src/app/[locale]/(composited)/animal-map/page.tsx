import type {Metadata} from "next";
import Link from "@/app/[locale]/_components/link";
import FaqList from "@/app/[locale]/(composited)/_components/faq-list";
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

    /** A sentence with a link in the middle of it: the text around "{name}", and the link in its place. */
    const linked = (text: string, links: Record<string, JSX.Element>) => text.split(/(\{\w+\})/).map((part, index) => {
        const link = links[part.slice(1, -1)];
        return link ? <span key={index}>{link}</span> : part;
    });
    const fileLink = (path: string) => <a href={path} className="link">{path}</a>;

    return (
        <article className="page flex flex-col gap-12 md:gap-16">
            <script type="application/ld+json" dangerouslySetInnerHTML={{__html: structuredData(locale)}} />
            <div className="flex flex-col gap-7">
                <header className="page-head">
                    <h1>{words.title}</h1>
                    <p>{words.intro}</p>
                </header>
                <AnimalWorldMapLoader locale={locale} />
            </div>

            <section>
                <h2 className="part-title">{words.directoryTitle}</h2>
                <p className="part-intro">{fill(words.directoryIntro, values)}</p>
                <AnimalMapDirectory locale={locale} words={words} />
                <p className="mt-6 max-w-[44rem] text-base leading-7 text-ink-300">
                    {linked(fill(words.introCounts, values), {source: <a href={placeAnimalsSource.url} className="link">GBIF</a>})}
                </p>
            </section>

            <FaqList
                title={words.faqTitle}
                items={[
                    {question: words.howTitle, answer: <ol className="list-decimal space-y-2 pl-5">{words.how.map((step) => <li key={step}>{step}</li>)}</ol>},
                    ...words.faq.map(({question, answer}) => ({
                        question,
                        answer: linked(fill(answer, values), {placesFile: fileLink(ANIMAL_MAP_DATA_PATH), listsFile: fileLink(ANIMAL_MAP_LISTS_PATH)})
                    }))
                ]}
            />

            <ul className="rows max-w-3xl [&_a]:text-[1.0625rem] [&_a]:font-semibold [&_a]:text-white">
                <li><Link href="/locations" className="row">{words.locationsLink}</Link></li>
                <li><Link href="/animals" className="row">{words.animalsLink}</Link></li>
            </ul>
        </article>
    );
}
