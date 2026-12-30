import {Metadata} from "next";
import {notFound} from "next/navigation";
import Image from "next/image";
import Link from "@/app/[locale]/_components/link";
import StoreLinks from "@/app/[locale]/(composited)/_components/store-links";
import {getAnswerPage} from "@/data/answer-pages";
import {collectorPages, getCollectorPage} from "@/data/collector-pages";
import {getScopedTranslator} from "@/loaders/translation";
import TakeBridge from "@/app/[locale]/(composited)/_components/take-bridge";
import {getAbsoluteUrl, getLocalePath, getMetadataLocale} from "@/lib/site";
import {localeConfig} from "@/i18n";
import {withOgCard} from "@/lib/og/og-image";

type PositioningPageResult = {
    slug: string;
    locale: string;
};

/** The photo at the head of each page: that of an answer page on the same subject, with its credit. */
const photoFrom: Record<string, string> = {
    "animal-collection-game": "ai-animal-scanner",
    "animal-card-collection": "animal-collection-app",
    "pokemon-like-animal-game": "pokemon-like-animal-app",
    "top-trumps-animal-game": "learn-from-animals",
    "collect-real-animals-app": "best-animal-identification-app",
    "custom-animal-card-deck": "identify-pets",
    "animal-card-deck-creator": "animal-identifier-app"
};

export async function generateCollectorMetadata(slug: string, locale: string): Promise<Metadata> {
    const entry = getCollectorPage(slug);
    if (!entry) {
        return {};
    }

    return withOgCard({
        title: entry.metaTitle,
        description: entry.description,
        keywords: entry.searchIntents,
        alternates: {
            canonical: getLocalePath(locale, `/${entry.slug}`),
            languages: localeConfig.locales.reduce((acc, localeItem) => {
                acc[localeItem] = getLocalePath(localeItem, `/${entry.slug}`);
                return acc;
            }, {
                "x-default": getLocalePath(localeConfig.defaultLocale, `/${entry.slug}`)
            } as Record<string, string>)
        },
        openGraph: {
            type: "website",
            locale: getMetadataLocale(locale),
            title: `${entry.metaTitle} | AnimalDex`,
            description: entry.description,
            url: getLocalePath(locale, `/${entry.slug}`)
        },
        twitter: {
            card: "summary_large_image",
            title: `${entry.metaTitle} | AnimalDex`,
            description: entry.description
        }
    }, entry.heroTitle, "collector", entry.slug);
}

export default async function CollectorLandingPage({slug, locale}: PositioningPageResult) {
    const t = await getScopedTranslator(locale, "collectorPages");
    const bridge = await getScopedTranslator(locale, "answerPages");
    const entry = getCollectorPage(slug);

    if (!entry) {
        notFound();
    }

    const pageUrl = getAbsoluteUrl(locale, `/${entry.slug}`);
    const schema = {
        "@context": "https://schema.org",
        "@type": "WebPage",
        name: entry.heroTitle,
        description: entry.description,
        inLanguage: locale,
        url: pageUrl,
        about: entry.searchIntents.map((intent) => ({
            "@type": "Thing",
            name: intent
        }))
    };

    const photo = getAnswerPage(photoFrom[entry.slug] ?? "")?.featuredImage;

    return (
        <article className="page flex flex-col gap-12 md:gap-16">
            <script type="application/ld+json" dangerouslySetInnerHTML={{__html: JSON.stringify(schema)}} />

            {/* What the page is about, a photo of it, and one thing to do. */}
            <div className="grid items-start gap-x-12 gap-y-6 md:grid-cols-2 md:grid-rows-[auto_1fr]">
                <header className="page-head">
                    <nav className="text-sm text-ink-300"><Link href="/use-cases" className="inline-block py-1 hover:text-white">{t("back")}</Link></nav>
                    <h1 className="break-words">{entry.heroTitle}</h1>
                    <p>{entry.description}</p>
                </header>
                {photo ? (
                    <figure className="md:col-start-2 md:row-span-2 md:row-start-1">
                        <Image src={photo.src} alt={photo.alt} width={photo.width} height={photo.height} priority className="aspect-[16/9] w-full rounded-control object-cover md:aspect-[3/2]" sizes="(min-width: 1408px) 40rem, (min-width: 768px) 46vw, 100vw" />
                        {photo.caption ? <figcaption className="label-sm mt-2">{photo.caption}</figcaption> : null}
                    </figure>
                ) : null}
                <div>
                    {/* The positioning, in one line (DECISIONS §8): the collection talks back. */}
                    <p className="mb-4 max-w-[44rem] text-[1.0625rem] leading-7 text-ink-200">{t("positioningLine")}</p>
                    <TakeBridge eyebrow={bridge("bridgeEyebrowGeneral")} body={bridge("bridgeBodyGeneral")} cta={bridge("bridgeCtaGeneral")} href="/talk" />
                </div>
            </div>

            <div className="grid gap-12 md:grid-cols-2">
                {entry.sections.map((section) => (
                    <section key={section.title} className="max-w-[44rem]">
                        <h2 className="part-title">{section.title}</h2>
                        <div className="mt-4 flex flex-col gap-4 text-[1.0625rem] leading-8 text-ink-200">
                            {section.paragraphs.map((paragraph) => <p key={paragraph}>{paragraph}</p>)}
                        </div>
                    </section>
                ))}
            </div>

            {/* Talking is the way in on every page (DECISIONS §8); the app beside it. */}
            <section className="flex flex-col items-start gap-4">
                <h2 className="part-title">{t("ctaTitle")}</h2>
                <p className="max-w-[44rem] text-[1.0625rem] leading-7 text-ink-200">{t("ctaDescription")}</p>
                <Link href="/talk" className="btn btn-main">{t("talkButton")}</Link>
                <StoreLinks variant="text" className="!mt-0 -ml-4 !justify-start" />
            </section>
        </article>
    );
}

export function getCollectorStaticParams() {
    return collectorPages.map((entry) => ({slug: entry.slug}));
}
