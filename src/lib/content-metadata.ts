import {Metadata} from "next";
import {templateSafeTitle, withBrandSuffix} from "@/lib/brand-title";
import {localeConfig} from "@/i18n";
import {ContentImage} from "@/data/content-schema";
import {isCollapsedEnglishDetailPath} from "@/lib/english-detail-routes";
import {isEnglishOnlyLocation} from "@/lib/english-only-locations";
import {markdownAlternateTypes} from "@/lib/machine-copies/alternate";
import {getAbsoluteAssetUrl, getLocalePath, getMetadataLocale} from "@/lib/site";
import {clampMetaDescription} from "@/lib/seo/page-metadata";

type BuildContentMetadataOptions = {
    locale: string;
    pathname: string;
    title: string;
    description: string;
    keywords?: string[];
    featuredImage: ContentImage;
    publishedAt?: string;
    updatedAt?: string;
    tags?: string[];
    canonicalUrl?: string;
};

export function englishOnlyLanguageAlternates(pathname: string) {
    const canonical = getLocalePath(localeConfig.defaultLocale, pathname);
    return {
        canonical,
        languages: {
            [localeConfig.defaultLocale]: canonical,
            "x-default": canonical
        },
        types: markdownAlternateTypes(pathname)
    };
}

/** A location guide without an Indonesian page: "/locations/<slug>" and the pages under it ("/locations/<slug>/zoos"). */
function isEnglishOnlyLocationPath(pathname: string) {
    const [, section, slug] = pathname.split("/");
    return section === "locations" && Boolean(slug) && isEnglishOnlyLocation(slug);
}

export function buildContentMetadata({
    locale,
    pathname,
    title,
    description,
    keywords,
    featuredImage,
    publishedAt,
    updatedAt,
    tags,
    canonicalUrl
}: BuildContentMetadataOptions): Metadata {
    // What a result shows of it (SEO lane S3): whole sentences up to 160 characters.
    description = clampMetaDescription(description);
    const imageUrl = getAbsoluteAssetUrl(featuredImage.src);
    const brandedTitle = withBrandSuffix(title);
    const brandedImageAlt = featuredImage.alt.includes("AnimalDex") ? featuredImage.alt : `${featuredImage.alt} | AnimalDex`;
    const resolvedCanonical = canonicalUrl || getLocalePath(locale, pathname);
    const hreflangLocales = isCollapsedEnglishDetailPath(pathname) || isEnglishOnlyLocationPath(pathname)
        ? [localeConfig.defaultLocale]
        : localeConfig.locales;
    const defaultPath = getLocalePath(localeConfig.defaultLocale, pathname);

    return {
        title: templateSafeTitle(title),
        description,
        keywords,
        alternates: {
            canonical: resolvedCanonical,
            languages: hreflangLocales.reduce((acc, localeItem) => {
                acc[localeItem] = getLocalePath(localeItem, pathname);
                return acc;
            }, {
                "x-default": defaultPath
            } as Record<string, string>),
            // The plain-text copy is English, so only the English page points at it.
            types: locale === localeConfig.defaultLocale ? markdownAlternateTypes(pathname) : undefined
        },
        openGraph: {
            type: "article",
            locale: getMetadataLocale(locale),
            title: brandedTitle,
            description,
            url: resolvedCanonical,
            publishedTime: publishedAt,
            modifiedTime: updatedAt,
            tags,
            images: [
                {
                    url: imageUrl,
                    width: featuredImage.width,
                    height: featuredImage.height,
                    alt: brandedImageAlt
                }
            ]
        },
        twitter: {
            card: "summary_large_image",
            title: brandedTitle,
            description,
            images: [
                {
                    url: imageUrl,
                    alt: brandedImageAlt
                }
            ]
        }
    };
}
