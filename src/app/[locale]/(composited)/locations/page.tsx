import {Metadata} from "next";
import {templateSafeTitle, withBrandSuffix} from "@/lib/brand-title";
import LocationsHubClient, {type FeaturedGuide} from "@/app/[locale]/(composited)/locations/locations-hub-client";
import NearbyWildlifeExplorer from "@/app/[locale]/(composited)/locations/_components/nearby-wildlife-explorer";
import type {DirectoryPhoto} from "@/app/[locale]/(composited)/locations/_components/locations-directory";
import {animalsNamedMost, buildLocationDirectory, locationTypes, placeGuides, regionPhotos} from "@/data/location-hub";
import {getPlaceGuideLocationName, isPlaceCollectionIndexable} from "@/data/location-places";
import type {LocationPage} from "@/data/location-types";
import {getLocationPage, locationPages} from "@/data/locations";
import publishedSeoSlugs from "@/data/published-seo-slugs.json";
import {getSpeciesBySlug} from "@/data/species";
import {loadLocaleMessages} from "@/loaders/locale";
import {getScopedTranslator} from "@/loaders/translation";
import {placeLabel} from "@/lib/animal-map";
import {packPlaces} from "@/lib/location-directory";
import {locationGuideWords} from "@/lib/location-guide-words";
import {schemaScript} from "@/lib/location-structured-data";
import {markdownAlternateTypes} from "@/lib/machine-copies/alternate";
import {fillLocationsWords, pageLocationsWords} from "@/lib/page-locations-words";
import {localeConfig} from "@/i18n";
import {getAbsoluteUrl, getLocalePath, getMetadataLocale} from "@/lib/site";
import {contentThumb} from "@/data/content-thumbnails";

export const revalidate = 86400;

export function generateStaticParams() {
    return [{locale: "en"}, {locale: "id"}];
}

/** The guides shown as cards with their photo; the first three also stand beside the headline. */
const FEATURED = ["bali", "singapore-zoo", "komodo-national-park", "african-safari", "costa-rica", "australia"];
/** Names the search near you can suggest before its server answers with the rest. */
const FIRST_SUGGESTIONS = 80;

export async function generateMetadata({params}: {params: {locale: string}}): Promise<Metadata> {
    const locale = params.locale;
    const messages = await loadLocaleMessages(locale);
    const baseKeywords = Array.isArray(messages.meta?.keywords) ? messages.meta.keywords : [];
    const count = locationPages.length.toLocaleString(locale);
    const title = messages.locations.metaTitle.replace("{count}", count);
    const description = messages.locations.metaDescription.replace("{count}", count);

    return {
        title: templateSafeTitle(title),
        description,
        keywords: baseKeywords,
        alternates: {
            canonical: getLocalePath(locale, "/locations"),
            languages: localeConfig.locales.reduce((acc, localeItem) => {
                acc[localeItem] = getLocalePath(localeItem, "/locations");
                return acc;
            }, {"x-default": getLocalePath(localeConfig.defaultLocale, "/locations")} as Record<string, string>),
            // The plain-text copy is English, so only the English page points at it.
            types: locale === localeConfig.defaultLocale ? markdownAlternateTypes("/locations") : undefined
        },
        openGraph: {
            type: "website",
            locale: getMetadataLocale(locale),
            title: withBrandSuffix(title),
            description,
            url: getLocalePath(locale, "/locations"),
            images: [{url: contentThumb("locations-hub").src, width: contentThumb("locations-hub").width, height: contentThumb("locations-hub").height, alt: contentThumb("locations-hub").alt}]
        },
        twitter: {card: "summary_large_image", title: withBrandSuffix(title), description, images: [contentThumb("locations-hub").src]}
    };
}

export default async function LocationsIndexPage({params}: {params: {locale: string}}) {
    const locale = params.locale;
    const t = await getScopedTranslator(locale, "locations");
    const tn = await getScopedTranslator(locale, "nearbyWildlife");
    const words = pageLocationsWords((await loadLocaleMessages(locale)).pageLocations);
    const guideWords = locationGuideWords(locale);
    const number = (value: number) => value.toLocaleString(locale);
    const pageUrl = getAbsoluteUrl(locale, "/locations");
    // An English-only guide has no address under /id.
    const guideUrl = (page: LocationPage) => getAbsoluteUrl(page.englishOnly ? "en" : locale, `/locations/${page.slug}`);

    const featuredPages = FEATURED.flatMap((slug) => getLocationPage(slug) ?? []);
    const featured = featuredPages.map((page): FeaturedGuide => ({
        slug: page.slug,
        name: placeLabel(page.name),
        description: page.description,
        image: [page.featuredImage.src, page.featuredImage.alt],
        region: page.hubRegion ?? "asia",
        types: locationTypes(page).slice(0, 2),
        animals: page.animalsToSpot.slice(0, 3).flatMap((animal) => getSpeciesBySlug(animal.speciesSlug)?.name ?? []).join(" · "),
        ...(isPlaceCollectionIndexable(page.zoosAndParks) ? {zoos: 1 as const} : {}),
        ...(isPlaceCollectionIndexable(page.wildlifeReserves) ? {reserves: 1 as const} : {})
    }));
    const taken = new Set(FEATURED);
    const world = buildLocationDirectory().map((entry) => ({...entry, photos: regionPhotos(entry.pages, taken)}));
    const directory = world.map(({region, places, acrossBorders, pages, photos}) => ({
        region,
        animals: animalsNamedMost(pages, 6).join(" · "),
        places: packPlaces(places),
        acrossBorders: packPlaces(acrossBorders),
        photos: photos.map(({slug, name, featuredImage: {src, alt}, englishOnly}): DirectoryPhoto => (
            englishOnly ? [slug, placeLabel(name), src, alt, 1] : [slug, placeLabel(name), src, alt]
        ))
    }));

    // The guides with a card, by name and address; the other six hundred are plain links on the page itself.
    const shown = [...featuredPages, ...world.flatMap((entry) => entry.photos)];
    const schema = {
        "@context": "https://schema.org",
        "@type": "CollectionPage",
        "@id": pageUrl,
        name: t("heroTitle"),
        description: t("heroDescription"),
        url: pageUrl,
        inLanguage: locale,
        mainEntity: {
            "@type": "ItemList",
            name: t("allTitle"),
            numberOfItems: locationPages.length,
            itemListElement: shown.map((page, index) => ({
                "@type": "ListItem",
                position: index + 1,
                url: guideUrl(page),
                name: placeLabel(page.name)
            }))
        }
    };

    return (
        <div className="w-full max-w-[88rem] mx-auto px-4 py-10 md:px-8 md:py-16">
            <script type="application/ld+json" dangerouslySetInnerHTML={{__html: schemaScript(schema)}} />

            <header className="mb-8 max-w-[46rem]">
                <p className="text-xs font-bold uppercase tracking-[0.24em] text-primary-200">{tn("eyebrow")}</p>
                <h1 className="mt-3 font-display text-4xl font-bold tracking-[-0.035em] text-white md:text-5xl">{tn("title")}</h1>
                <p className="mt-3 text-base leading-7 text-ink-200 md:text-lg">{tn("description")}</p>
            </header>

            <NearbyWildlifeExplorer
                locale={locale}
                animalNames={animalsNamedMost(locationPages, FIRST_SUGGESTIONS)}
                copy={{
                    locationLabel: tn("locationLabel"),
                    locationPlaceholder: tn("locationPlaceholder"),
                    useMyLocation: tn("useMyLocation"),
                    locating: tn("locating"),
                    locationDenied: tn("locationDenied"),
                    noPlacesFound: tn("noPlacesFound"),
                    animalLabel: tn("animalLabel"),
                    animalPlaceholder: tn("animalPlaceholder"),
                    findButton: tn("findButton"),
                    findingButton: tn("findingButton"),
                    setLocationFirst: tn("setLocationFirst"),
                    guideLoading: tn("guideLoading"),
                    guideTitle: tn("guideTitle"),
                    bandsTitle: tn("bandsTitle"),
                    venuesTitle: tn("venuesTitle"),
                    openNow: tn("openNow"),
                    resultTitle: tn("resultTitle"),
                    likelihoodLabel: tn("likelihoodLabel"),
                    distanceLabel: tn("distanceLabel"),
                    directionsButton: tn("directionsButton"),
                    tipsTitle: tn("tipsTitle"),
                    safetyTitle: tn("safetyTitle"),
                    errorMessage: tn("errorMessage"),
                    rateLimited: tn("rateLimited"),
                    changeLocation: tn("changeLocation"),
                    mapEmptyTitle: tn("mapEmptyTitle"),
                    mapEmptyBody: tn("mapEmptyBody"),
                    scopeLabels: {
                        title: tn("scopeTitle"),
                        hyperlocal: tn("scopeHyperlocal"),
                        local: tn("scopeLocal"),
                        regional: tn("scopeRegional"),
                        native_range: tn("scopeNativeRange"),
                        verified_venue: tn("scopeVerifiedVenue")
                    }
                }}
            />

            <div className="mb-8 mt-16 border-t border-white/10 pt-12">
                <p className="text-xs font-bold uppercase tracking-[0.2em] text-ink-400">{tn("browseEyebrow")}</p>
                <h2 className="mt-1 font-display text-3xl font-bold text-white md:text-4xl">{tn("browseTitle")}</h2>
            </div>

            <LocationsHubClient
                locale={locale}
                featured={featured}
                placeGuides={placeGuides().map(({page, kind, places, animals, words: known}) => [
                    page.slug,
                    kind,
                    page.hubRegion ?? "asia",
                    getPlaceGuideLocationName(page.slug, page.name),
                    places,
                    animals.length,
                    animals.slice(0, 4).join("|"),
                    known
                ])}
                directory={directory}
                stats={[
                    `${number(locationPages.length)} ${t("locationGuidesStat")}`,
                    `${number(publishedSeoSlugs.animals.length)} ${t("animalProfilesStat")}`,
                    t("spottingIdeasStat")
                ]}
                labels={{
                    eyebrow: t("eyebrow"),
                    heroTitle: t("heroTitle"),
                    heroDescription: t("heroDescription"),
                    heroTrust: t("heroTrust"),
                    exploreMap: t("exploreMap"),
                    browseLocations: t("browseLocations"),
                    mapTitle: guideWords.hubMapTitle,
                    mapText: guideWords.hubMapText,
                    mapLink: guideWords.hubMapLink,
                    featuredTitle: t("featuredTitle"),
                    featuredDescription: t("featuredDescription"),
                    animalsToSpot: t("animalsToSpotTitle"),
                    openGuide: t("openGuide"),
                    ctaTitle: t("hubCtaTitle"),
                    ctaDescription: t("hubCtaDescription"),
                    browseAnimals: t("browseAnimals"),
                    relatedTitle: t("relatedExplorationTitle"),
                    relatedDescription: t("relatedExplorationDescription"),
                    animalWisdom: t("animalWisdom"),
                    animalStories: t("animalStories"),
                    animalEncyclopedia: t("animalEncyclopedia")
                }}
                placeGuideLabels={{
                    eyebrow: words.placeGuidesEyebrow,
                    title: t("findPlacesTitle"),
                    description: t("findPlacesDescription"),
                    benefits: [t("findPlacesBenefits.plan"), t("findPlacesBenefits.species"), t("findPlacesBenefits.capture")],
                    placeholder: t("findPlacesPlaceholder"),
                    all: t("allPlaceGuides"),
                    zoos: t("zoosAndParks"),
                    reserves: t("wildlifeReserves"),
                    found: t("guidesFound"),
                    places: t("placesStat"),
                    animals: t("animalsStat"),
                    zoosIn: t("zoosIn", {location: "{location}"}),
                    reservesIn: t("reservesIn", {location: "{location}"}),
                    zoosDescription: t("zooGuideDescription", {location: "{location}"}),
                    reservesDescription: t("reserveGuideDescription", {location: "{location}"}),
                    showMore: t("showMoreGuides"),
                    viewAll: t("viewAllGuides"),
                    noneTitle: t("noPlaceGuidesTitle"),
                    noneBody: t("noPlaceGuidesBody"),
                    showAll: t("showAllGuides"),
                    searchAll: fillLocationsWords(guideWords.hubSearchAll, {count: locationPages.length})
                }}
                directoryLabels={{
                    title: t("allTitle"),
                    description: t("allDescription"),
                    numbers: guideWords.hubNumbers,
                    photoCredit: guideWords.hubPhotoCredit,
                    searchPlaceholder: t("searchPlaceholder"),
                    allRegions: t("allRegions"),
                    regions: {
                        africa: t("regions.africa"), asia: t("regions.asia"), europe: t("regions.europe"),
                        "north-america": t("regions.northAmerica"), "south-america": t("regions.southAmerica"), oceania: t("regions.oceania"),
                        "polar-and-oceans": guideWords.polarAndOceans
                    },
                    typeTitle: t("browseTypeTitle"),
                    typeDescription: t("browseTypeDescription"),
                    types: {
                        zoo: t("hubTypes.zoo"), park: t("hubTypes.park"), wetland: t("hubTypes.wetland"), forest: t("hubTypes.forest"),
                        beach: t("hubTypes.beach"), island: t("hubTypes.island"), city: t("hubTypes.city"), safari: t("hubTypes.safari"),
                        backyard: t("hubTypes.backyard"), farm: t("hubTypes.farm")
                    },
                    animals: t("popularAnimals"),
                    guides: guideWords.hubGuides,
                    matches: guideWords.hubMatches,
                    withAnimal: guideWords.hubWithAnimal,
                    withAnimals: guideWords.hubWithAnimals,
                    moreAnimals: guideWords.hubMoreAnimals,
                    looking: guideWords.hubLooking,
                    failed: guideWords.hubFailed,
                    retry: guideWords.hubRetry,
                    acrossBorders: guideWords.hubAcross,
                    noneTitle: t("noGuidesTitle"),
                    noneDescription: t("noGuidesDescription"),
                    showAll: t("showAll")
                }}
            />
        </div>
    );
}
