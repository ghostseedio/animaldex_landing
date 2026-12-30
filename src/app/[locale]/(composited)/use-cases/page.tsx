import {Metadata} from "next";
import Link from "@/app/[locale]/_components/link";
import {linkableUseCases} from "@/data/use-cases";
import {collectorPages} from "@/data/collector-pages";
import {loadLocaleMessages} from "@/loaders/locale";
import {getScopedTranslator} from "@/loaders/translation";
import {pageTopicsWords} from "@/lib/page-topics-words";
import {getAbsoluteUrl, getLocalePath, getMetadataLocale} from "@/lib/site";
import {localeConfig} from "@/i18n";
import NextLinks from "@/app/[locale]/(composited)/_components/next-links";
import StoreLinks from "@/app/[locale]/(composited)/_components/store-links";
import UseCaseList from "@/app/[locale]/(composited)/use-cases/_components/use-case-list";
import {withOgCard} from "@/lib/og/og-image";

export function generateStaticParams() {
    return [{locale: "en"}, {locale: "id"}];
}

function formatDate(locale: string, date: string) {
    return new Intl.DateTimeFormat(locale, {dateStyle: "long"}).format(new Date(date));
}

export async function generateMetadata({params}: {params: {locale: string}}): Promise<Metadata> {
    const locale = params.locale;
    const messages = await loadLocaleMessages(locale);
    const baseKeywords = Array.isArray(messages.meta?.keywords) ? messages.meta.keywords : [];
    const useCaseKeywords = Array.from(new Set(linkableUseCases.flatMap((entry) => entry.searchIntents)));
    const title = messages.useCases?.metaTitle || "AnimalDex Use Cases";
    const description = messages.useCases?.metaDescription || messages.meta?.description || "";
    const words = pageTopicsWords(messages.pageTopics);

    return withOgCard({
        title,
        description,
        keywords: [...baseKeywords, ...useCaseKeywords],
        alternates: {
            canonical: getLocalePath(locale, "/use-cases"),
            languages: localeConfig.locales.reduce((acc, localeItem) => {
                acc[localeItem] = getLocalePath(localeItem, "/use-cases");
                return acc;
            }, {
                "x-default": getLocalePath(localeConfig.defaultLocale, "/use-cases")
            } as Record<string, string>)
        },
        openGraph: {
            type: "website",
            locale: getMetadataLocale(locale),
            title: `${title} | AnimalDex`,
            description,
            url: getLocalePath(locale, "/use-cases")
        },
        twitter: {
            card: "summary_large_image",
            title: `${title} | AnimalDex`,
            description
        }
    }, words.useCasesOgAlt, "page", "use-cases");
}

export default async function UseCasesIndexPage({params}: {params: {locale: string}}) {
    const locale = params.locale;
    const t = await getScopedTranslator(locale, "useCases");
    const talk = await getScopedTranslator(locale, "collectorPages");
    const words = pageTopicsWords((await loadLocaleMessages(locale)).pageTopics);
    const pageUrl = getAbsoluteUrl(locale, "/use-cases");

    const schema = {
        "@context": "https://schema.org",
        "@type": "CollectionPage",
        name: t("title"),
        description: t("description"),
        url: pageUrl,
        inLanguage: locale,
        hasPart: linkableUseCases.map((entry) => ({
            "@type": "WebPage",
            name: entry.title,
            url: getAbsoluteUrl(locale, `/use-cases/${entry.slug}`),
            dateModified: entry.updatedAt
        }))
    };

    // "Updated {date}": the date itself is a <time>.
    const [updatedBefore, updatedAfter = ""] = words.useCasesIndexUpdated.split("{date}");

    return (
        <div className="page flex flex-col gap-12 md:gap-16">
            <script type="application/ld+json" dangerouslySetInnerHTML={{__html: JSON.stringify(schema)}} />

            <header className="page-head">
                <h1>{words.useCasesIndexHeroTitle}</h1>
                <p>{words.useCasesIndexHeroBody}</p>
            </header>

            <section id="paths" className="scroll-mt-24">
                <h2 className="part-title">{words.useCasesIndexPathsTitle}</h2>
                <p className="part-intro">{words.useCasesIndexPathsBody}</p>
                <UseCaseList entries={linkableUseCases} note={(entry) => (
                    <p><b className="font-semibold text-ink-100">{words.useCasesIndexBestFor}</b> {entry.audience} <span className="block">{updatedBefore}<time dateTime={entry.updatedAt}>{formatDate(locale, entry.updatedAt)}</time>{updatedAfter}</span></p>
                )} />
            </section>

            {/* Talking is the way in on every page (DECISIONS §8); the app beside it. */}
            <section id="download" className="flex scroll-mt-24 flex-col items-start gap-4">
                <h2 className="part-title">{t("ctaTitle")}</h2>
                <p className="max-w-[44rem] text-[1.0625rem] leading-7 text-ink-200">{t("ctaDescription")}</p>
                <Link href="/talk" className="btn btn-main">{talk("talkButton")}</Link>
                <StoreLinks variant="text" className="!mt-0 -ml-4 !justify-start" />
                <p className="label-sm">{words.useCasesIndexFree} · {words.useCasesIndexPlatforms}</p>
            </section>

            <NextLinks
                title={words.useCasesIndexGuidesTitle}
                intro={words.useCasesIndexGuidesBody}
                links={collectorPages.map((entry) => ({href: `/${entry.slug}`, label: entry.title}))}
            />
        </div>
    );
}
