import {Metadata} from "next";
import {templateSafeTitle, withBrandSuffix} from "@/lib/brand-title";
import LocationsHubSections from "@/app/[locale]/(composited)/locations/locations-hub-client";
import LocationsDirectory, {type DirectoryPhoto} from "@/app/[locale]/(composited)/locations/_components/locations-directory";
import NearbyWildlifeExplorer from "@/app/[locale]/(composited)/locations/_components/nearby-wildlife-explorer";
import {animalsNamedMost, buildLocationDirectory, regionPhotos} from "@/data/location-hub";
import type {LocationPage} from "@/data/location-types";
import {getLocationPage, locationPages} from "@/data/locations";
import {loadLocaleMessages} from "@/loaders/locale";
import {getScopedTranslator} from "@/loaders/translation";
import {placeLabel} from "@/lib/animal-map";
import {packPlaces} from "@/lib/location-directory";
import {locationGuideWords} from "@/lib/location-guide-words";
import {schemaScript} from "@/lib/location-structured-data";
import {markdownAlternateTypes} from "@/lib/machine-copies/alternate";
import {localeConfig} from "@/i18n";
import {getAbsoluteUrl, getLocalePath, getMetadataLocale} from "@/lib/site";
import {contentThumb} from "@/data/content-thumbnails";

export const revalidate = 86400;

export function generateStaticParams() {
    return [{locale: "en"}, {locale: "id"}];
}

/** The guides shown first, with their photo. */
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
    const guideWords = locationGuideWords(locale);
    const pageUrl = getAbsoluteUrl(locale, "/locations");
    // An English-only guide has no address under /id.
    const guideUrl = (page: LocationPage) => getAbsoluteUrl(page.englishOnly ? "en" : locale, `/locations/${page.slug}`);

    const featuredPages = FEATURED.flatMap((slug) => getLocationPage(slug) ?? []);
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

    // The guides with a photo, by name and address; the other six hundred are plain links on the page itself.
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
        <div className="page flex flex-col gap-12 md:gap-16">
            <script type="application/ld+json" dangerouslySetInnerHTML={{__html: schemaScript(schema)}} />

            <div className="flex flex-col gap-7">
                <header className="page-head">
                    <h1>{tn("title")}</h1>
                    <p>{tn("description")}</p>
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
                        start: tn("mapEmptyBody"),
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
            </div>

            <LocationsHubSections
                t={t}
                words={guideWords}
                featured={featuredPages}
                directory={(
                    <LocationsDirectory
                        locale={locale}
                        regions={directory}
                        labels={{
                            title: t("allTitle"),
                            description: `${t("allDescription")} ${t("browseTypeDescription")}`,
                            numbers: `${guideWords.hubNumbers} ${guideWords.hubPhotoCredit}`,
                            search: t("searchPlaceholder"),
                            region: t("types.region"),
                            allRegions: t("allRegions"),
                            regions: {
                                africa: t("regions.africa"), asia: t("regions.asia"), europe: t("regions.europe"),
                                "north-america": t("regions.northAmerica"), "south-america": t("regions.southAmerica"), oceania: t("regions.oceania"),
                                "polar-and-oceans": guideWords.polarAndOceans
                            },
                            type: t("browseTypeTitle"),
                            allTypes: t("allPlaceGuides"),
                            types: {
                                zoo: t("hubTypes.zoo"), park: t("hubTypes.park"), wetland: t("hubTypes.wetland"), forest: t("hubTypes.forest"),
                                beach: t("hubTypes.beach"), island: t("hubTypes.island"), city: t("hubTypes.city"), safari: t("hubTypes.safari"),
                                backyard: t("hubTypes.backyard"), farm: t("hubTypes.farm")
                            },
                            animals: t("popularAnimals"),
                            guide: guideWords.hubGuide,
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
                )}
            />
        </div>
    );
}
