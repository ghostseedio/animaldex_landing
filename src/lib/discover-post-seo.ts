import type {DiscoverTimelineItem} from "@/data/discover-timeline";
import {APP_HOME_WORDS_EN, fillAppHome, type AppHomeWords} from "@/lib/app-home-words";
import {shownDiscoverSetting} from "@/lib/capture-setting-label";
import {SPECIES_NO_IMAGE_SRC} from "@/lib/species-image-public";

/**
 * What a shared post (`/p/<post id>`) tells search engines and link previews
 * (owner decision 247, 2026-11-12, S1's D7): the animal, its setting, its date
 * and whether there is a video. Never who shared it (no name, no @handle) and
 * never where (no place): the title, the description, the keywords, the Open
 * Graph and Twitter cards and the structured data are all built from these
 * fields. The page itself, for people who open the link, is unchanged.
 */

export type DiscoverPostSeo = {
    title: string;
    description: string;
    imageSrc: string;
    publishedAt: string;
    keywords: string[];
    video: {url: string; mimeType?: string | null} | null;
};

function dateLabel(iso: string, dateLocale = "en-US"): string | null {
    const time = Date.parse(iso);
    if (!Number.isFinite(time) || time <= 0) return null;
    return new Intl.DateTimeFormat(dateLocale, {year: "numeric", month: "long", day: "numeric", timeZone: "UTC"}).format(new Date(time));
}

function setting(context: string | null | undefined, words: AppHomeWords): {title: string | null; text: string} {
    const value = context?.trim().toLowerCase();
    if (value === "wild") return {title: words.seoInTheWild, text: words.seoInTheWild};
    if (value === "zoo") return {title: words.seoAtTheZoo, text: words.seoAtTheZoo};
    if (value === "domestic" || value === "farm") return {title: words.seoDomesticTitle, text: words.seoDomesticText};
    return {title: null, text: words.seoOnAnimalDex};
}

/**
 * `words` is the locale's `appHome` (English without), `dateLocale` the BCP 47 tag the date is written in. The
 * animal's and the species' names, the scientific name and the brand stay as they are.
 */
export function discoverPostSeoFields(item: DiscoverTimelineItem, words: AppHomeWords = APP_HOME_WORDS_EN, dateLocale = "en-US"): DiscoverPostSeo {
    const date = dateLabel(item.date, dateLocale);
    const withDate = (title: string) => (date ? fillAppHome(words.seoTitleWithDate, {title, date}) : title);
    const on = date ? ` ${fillAppHome(words.seoOnDate, {date})}` : "";
    if (item.kind === "capture") {
        const animal = item.animalName?.trim() || words.seoAnimal;
        const context = shownDiscoverSetting(item);
        const place = setting(context, words);
        const scientific = item.scientificName?.trim();
        const media = item.hasVideoMedia ? ` ${words.seoWatchVideo}` : "";
        return {
            title: withDate(place.title ? fillAppHome(words.seoTitleWithSetting, {animal, setting: place.title}) : fillAppHome(words.seoCaptureTitle, {animal})),
            description: fillAppHome(words.seoCaptureDescription, {subject: `${animal}${scientific ? ` (${scientific})` : ""}`, setting: place.text, on, media}),
            imageSrc: item.imageSrc,
            publishedAt: item.date,
            keywords: [
                animal,
                scientific ?? null,
                context ? `${animal} ${context.toLowerCase()}` : null,
                context?.toLowerCase() === "wild" ? fillAppHome(words.seoKeywordInTheWild, {animal}) : null,
                item.hasVideoMedia ? fillAppHome(words.seoKeywordVideo, {animal}) : null,
                "AnimalDex",
                words.seoKeywordIdentification
            ].filter((value): value is string => Boolean(value)),
            video: item.mediaAssets.find((asset) => asset.kind === "video" || asset.kind === "loop") ?? null
        };
    }
    if (item.kind === "alignment") {
        const animal = item.rewardedAnimalName?.trim() || words.seoAnAnimal;
        return {
            title: withDate(fillAppHome(words.seoAlignmentTitle, {animal})),
            description: fillAppHome(words.seoAlignmentDescription, {animal, on}),
            imageSrc: item.imageSrc,
            publishedAt: item.date,
            keywords: [animal, "AnimalDex", words.seoKeywordAlignment],
            video: null
        };
    }
    if (item.kind === "fusion") {
        return {
            title: withDate(words.seoFusionTitle),
            description: fillAppHome(words.seoFusionDescription, {animal: item.receiverAnimalName || words.seoAnAnimal, on}),
            imageSrc: item.receiverImageSrc,
            publishedAt: item.date,
            keywords: [item.receiverAnimalName, item.donorAnimalName, "AnimalDex", words.seoKeywordFusion].filter(Boolean),
            video: null
        };
    }
    if (item.kind === "animal-trial") {
        const animal = item.speciesName?.trim() || words.seoAnimal;
        return {
            title: withDate(fillAppHome(words.seoTrialTitle, {animal})),
            description: fillAppHome(words.seoTrialDescription, {animal, on}),
            imageSrc: item.evidenceSrc ?? SPECIES_NO_IMAGE_SRC,
            publishedAt: item.date,
            keywords: [animal, item.principleName, "AnimalDex", words.seoKeywordTrial].filter(Boolean),
            video: null
        };
    }
    if (item.kind === "challenge") {
        const animal = item.attacker.animalName?.trim() || words.seoAnimal;
        return {
            title: withDate(fillAppHome(words.seoChallengeTitle, {animal})),
            description: fillAppHome(words.seoChallengeDescription, {animal, other: item.defender.animalName || words.seoAnotherAnimal, on}),
            imageSrc: item.attacker.imageSrc,
            publishedAt: item.date,
            keywords: [item.attacker.animalName, item.defender.animalName, "AnimalDex"].filter(Boolean),
            video: null
        };
    }
    return {
        title: withDate(words.seoTradeTitle),
        description: fillAppHome(words.seoTradeDescription, {offered: item.offerer.animalName || words.seoAnAnimal, received: item.receiver.animalName || words.seoAnAnimal, on}),
        imageSrc: item.offerer.imageSrc,
        publishedAt: item.date,
        keywords: [item.offerer.animalName, item.receiver.animalName, "AnimalDex", words.seoKeywordTrade].filter(Boolean),
        video: null
    };
}

/** The post's structured data: the post and its video, published by AnimalDex, with no person named. */
/**
 * `imageUrl`: what Google may fetch and index. The post page passes the animal's
 * share card and its same-origin artwork, not the capture photo: that sits under
 * the robots-disallowed /api/ (SEO pass 2, 2026-11-21).
 */
export function discoverPostJsonLd(seo: DiscoverPostSeo, input: {pageUrl: string; imageUrl: string | string[]; videoUrl: string | null; siteUrl: string}) {
    const publisher = {"@type": "Organization", name: "AnimalDex", url: input.siteUrl};
    return [
        {
            "@context": "https://schema.org",
            "@type": "SocialMediaPosting",
            "@id": input.pageUrl,
            url: input.pageUrl,
            headline: seo.title,
            datePublished: seo.publishedAt,
            description: seo.description,
            image: input.imageUrl,
            publisher,
            isPartOf: {"@type": "WebSite", name: "AnimalDex", url: input.siteUrl}
        },
        ...(input.videoUrl
            ? [{
                "@context": "https://schema.org",
                "@type": "VideoObject",
                name: seo.title,
                description: seo.description,
                thumbnailUrl: ([] as string[]).concat(input.imageUrl),
                contentUrl: input.videoUrl,
                uploadDate: seo.publishedAt,
                publisher
            }]
            : [])
    ];
}
