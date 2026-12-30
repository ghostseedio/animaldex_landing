import {Metadata} from "next";
import {templateSafeTitle, withBrandSuffix} from "@/lib/brand-title";
import {notFound} from "next/navigation";
import Image from "next/image";
import Link from "@/app/[locale]/_components/link";
import {getRelatedUseCases, getUseCase} from "@/data/use-cases";
import {getAbsoluteUrl, getLocalePath, getMetadataLocale} from "@/lib/site";
import {localeConfig} from "@/i18n";
import {getScopedTranslator} from "@/loaders/translation";
import {loadLocaleMessages} from "@/loaders/locale";
import {pageTopicsWords} from "@/lib/page-topics-words";
import FaqList from "@/app/[locale]/(composited)/_components/faq-list";
import StoreLinks from "@/app/[locale]/(composited)/_components/store-links";
import {appDestinationHref, INSTAGRAM_WEB_IMPORT_LIVE} from "@/lib/instagram-import";
import {getSupportArticleBySlugs, getSupportArticlePath} from "@/lib/support-articles";
import UseCaseProductCta from "@/app/[locale]/(composited)/use-cases/_components/use-case-product-cta";
import InstagramImportIntro from "@/app/[locale]/(composited)/use-cases/_components/instagram-import-intro";
import UseCaseList, {photoForUseCase} from "@/app/[locale]/(composited)/use-cases/_components/use-case-list";
import {withOgCard} from "@/lib/og/og-image";

const listLook = "mt-4 flex max-w-[44rem] list-disc flex-col gap-1.5 pl-5 text-[1.0625rem] leading-7 text-ink-200 marker:text-ink-400";
const pairsLook = "grid gap-6 [&_h3]:font-sans [&_h3]:text-[1.0625rem] [&_h3]:font-semibold [&_h3]:text-white [&_p]:mt-1 [&_p]:text-base [&_p]:leading-7 [&_p]:text-ink-200";

export function generateStaticParams() {
    return [
        {locale: "en", slug: "ai-animal-scanner-identification-app"},
        {locale: "id", slug: "ai-animal-scanner-identification-app"}
    ];
}

type UseCasePageProps = {
    params: {
        locale: string;
        slug: string;
    };
};

function formatDate(locale: string, date: string) {
    return new Intl.DateTimeFormat(locale, {dateStyle: "long"}).format(new Date(date));
}

export async function generateMetadata({params}: UseCasePageProps): Promise<Metadata> {
    const {locale, slug} = params;
    const entry = getUseCase(slug);
    const t = await getScopedTranslator(locale, "useCases");

    if (!entry) return {};

    return withOgCard({
        title: templateSafeTitle(entry.title),
        description: entry.description,
        keywords: [...entry.searchIntents, entry.audience],
        alternates: {
            canonical: getLocalePath(locale, `/use-cases/${entry.slug}`),
            languages: localeConfig.locales.reduce((acc, localeItem) => {
                acc[localeItem] = getLocalePath(localeItem, `/use-cases/${entry.slug}`);
                return acc;
            }, {
                "x-default": getLocalePath(localeConfig.defaultLocale, `/use-cases/${entry.slug}`)
            } as Record<string, string>)
        },
        openGraph: {
            type: "article",
            locale: getMetadataLocale(locale),
            title: withBrandSuffix(entry.title),
            description: entry.description,
            url: getLocalePath(locale, `/use-cases/${entry.slug}`),
            modifiedTime: entry.updatedAt,
            tags: entry.searchIntents
        },
        twitter: {
            card: "summary_large_image",
            title: withBrandSuffix(entry.title),
            description: entry.description
        },
        other: {
            "article:author": "AnimalDex",
            "article:section": t("metaSection")
        }
    }, entry.title, "use-case", entry.slug);
}

export default async function UseCasePage({params}: UseCasePageProps) {
    const {locale, slug} = params;
    const t = await getScopedTranslator(locale, "useCases");
    const talk = await getScopedTranslator(locale, "collectorPages");
    const words = pageTopicsWords((await loadLocaleMessages(locale)).pageTopics);
    const entry = getUseCase(slug);

    if (!entry) notFound();

    const pageUrl = getAbsoluteUrl(locale, `/use-cases/${entry.slug}`);
    const related = getRelatedUseCases(entry.slug, 3);
    const localePrefix = locale === localeConfig.defaultLocale ? "" : `/${locale}`;
    const productHref = entry.productCta
        ? appDestinationHref(localePrefix, entry.productCta.path)
        : null;
    const secondaryHref = entry.secondaryCta
        ? appDestinationHref(localePrefix, entry.secondaryCta.path)
        : null;
    const isImportPage = entry.slug === "import-instagram-wildlife-photos";
    const importSupport = isImportPage
        ? getSupportArticleBySlugs("instagram-import", "how-do-i-import-wildlife-posts-from-instagram")
        : null;
    const importCtaLabel = isImportPage ? words.useCaseImportCta : entry.productCta?.label;

    const schema = {
        "@context": "https://schema.org",
        "@type": "WebPage",
        name: entry.title,
        description: entry.description,
        inLanguage: locale,
        url: pageUrl,
        dateModified: entry.updatedAt,
        about: entry.searchIntents.map((intent) => ({
            "@type": "Thing",
            name: intent
        }))
    };

    const breadcrumbSchema = {
        "@context": "https://schema.org",
        "@type": "BreadcrumbList",
        itemListElement: [
            { "@type": "ListItem", position: 1, name: words.useCaseHome, item: getAbsoluteUrl(locale, "/") },
            { "@type": "ListItem", position: 2, name: t("back"), item: getAbsoluteUrl(locale, "/use-cases") },
            { "@type": "ListItem", position: 3, name: entry.shortLabel, item: pageUrl }
        ]
    };

    const faqSchema = {
        "@context": "https://schema.org",
        "@type": "FAQPage",
        mainEntity: entry.faq.map((item) => ({
            "@type": "Question",
            name: item.question,
            acceptedAnswer: {
                "@type": "Answer",
                text: item.answer
            }
        }))
    };

    const howToSchema = entry.steps?.length
        ? {
            "@context": "https://schema.org",
            "@type": "HowTo",
            name: entry.title,
            description: entry.description,
            step: entry.steps.map((step, index) => ({
                "@type": "HowToStep",
                position: index + 1,
                name: step.title,
                text: step.body
            }))
        }
        : null;

    const photo = photoForUseCase(entry.slug);

    /** The page's own action; where it has none, talking is the way in (DECISIONS §8). */
    const actions = productHref && entry.productCta ? (
        <div className="flex flex-wrap items-center gap-2">
            <UseCaseProductCta
                href={productHref}
                label={importCtaLabel ?? entry.productCta.label}
                event={entry.productCta.event ?? "use_case_product_cta"}
                extraEvents={isImportPage ? ["casual_archive_to_import"] : []}
                source={isImportPage ? "import_use_case" : entry.productCta.event}
            />
            {secondaryHref && entry.secondaryCta ? (
                <UseCaseProductCta
                    href={secondaryHref}
                    label={entry.secondaryCta.label}
                    event={entry.secondaryCta.event ?? "use_case_secondary_cta"}
                    source={entry.secondaryCta.event}
                    variant="secondary"
                />
            ) : null}
            {entry.experienceCta ? (
                <UseCaseProductCta
                    href={entry.experienceCta.href}
                    label={entry.experienceCta.label}
                    event={entry.experienceCta.event ?? "use_case_experience_cta"}
                    variant="secondary"
                />
            ) : null}
        </div>
    ) : <Link href="/talk" className="btn btn-main">{talk("talkButton")}</Link>;

    return (
        <article className="page flex flex-col gap-12 md:gap-16">
            <script
                type="application/ld+json"
                dangerouslySetInnerHTML={{__html: JSON.stringify([schema, faqSchema, breadcrumbSchema, howToSchema].filter(Boolean))}}
            />

            {/* What it is, a photo of it, and one thing to do. */}
            <div className="grid items-start gap-x-12 gap-y-6 md:grid-cols-2 md:grid-rows-[auto_1fr]">
                <header className="page-head">
                    <nav className="flex flex-wrap items-center gap-x-2 text-sm text-ink-300">
                        <Link href="/use-cases" className="py-1 hover:text-white">{t("back")}</Link>
                        <span aria-hidden="true">/</span>
                        <span>{entry.shortLabel}</span>
                    </nav>
                    {entry.heroTitle && entry.heroEyebrow ? <p className="!mb-2 !mt-0 font-semibold">{entry.heroEyebrow}</p> : null}
                    <h1 className="break-words">{entry.heroTitle ?? entry.title}</h1>
                    <p>{entry.description}</p>
                </header>
                {photo ? (
                    <figure className="md:col-start-2 md:row-span-2 md:row-start-1">
                        <Image src={photo.src} alt={photo.alt} width={photo.width} height={photo.height} priority className="aspect-[16/9] w-full rounded-control object-cover md:aspect-[3/2]" sizes="(min-width: 1408px) 40rem, (min-width: 768px) 46vw, 100vw" />
                        {photo.caption ? <figcaption className="label-sm mt-2">{photo.caption}</figcaption> : null}
                    </figure>
                ) : null}
                <div>
                    {actions}
                    {entry.limitationNote ? <p className="mt-4 max-w-[44rem] text-[0.9375rem] leading-6 text-ink-300">{entry.limitationNote}</p> : null}
                    {importSupport ? <p className="mt-3"><Link href={getSupportArticlePath(importSupport)} className="link">{words.useCaseImportHow}</Link></p> : null}
                </div>
            </div>

            {isImportPage && entry.steps?.length ? <InstagramImportIntro title={entry.heroTitle} words={words} /> : null}
            {isImportPage && entry.steps?.length && INSTAGRAM_WEB_IMPORT_LIVE ? (
                <section aria-labelledby="web-first-heading">
                    <h2 id="web-first-heading" className="part-title-sm">{words.useCaseWebFirstTitle}</h2>
                    <p className="part-intro">{words.useCaseWebFirstBody}</p>
                </section>
            ) : null}

            <div className="grid gap-x-12 lg:grid-cols-[minmax(0,1fr)_16rem]">
                <div className="flex min-w-0 flex-col gap-12 md:gap-16 [&>*]:scroll-mt-24">
                    {!isImportPage && entry.steps?.length ? (
                        <ol className={`${pairsLook} sm:grid-cols-2`}>
                            {entry.steps.map((step) => <li key={step.title}><h3>{step.title}</h3><p>{step.body}</p></li>)}
                        </ol>
                    ) : null}

                    <section id="actions">
                        <h2 className="part-title">{t("actionsTitle")}</h2>
                        <ul className={listLook}>
                            {entry.keyActions.map((action, index) => <li key={index}>{action}</li>)}
                        </ul>
                        <dl className="mt-8 max-w-[44rem] border-t border-white/10 text-base leading-7 text-ink-200 [&>div]:grid [&>div]:gap-x-6 [&>div]:border-b [&>div]:border-white/10 [&>div]:py-3 sm:[&>div]:grid-cols-[8rem_minmax(0,1fr)] [&_dt]:font-semibold [&_dt]:text-white">
                            <div><dt>{t("audienceLabel")}</dt><dd>{entry.audience}</dd></div>
                            <div><dt>{t("updatedLabel")}</dt><dd><time dateTime={entry.updatedAt}>{formatDate(locale, entry.updatedAt)}</time></dd></div>
                        </dl>
                    </section>

                    <section id="difference">
                        <h2 className="part-title">{t("differenceTitle")}</h2>
                        <ul className={listLook}>
                            {entry.whyDifferent.map((point, index) => <li key={index}>{point}</li>)}
                        </ul>
                    </section>

                    {isImportPage ? (
                        <section aria-labelledby="past-new-heading">
                            <h2 id="past-new-heading" className="part-title">{words.useCasePastNewHeading}</h2>
                            <div className={`${pairsLook} mt-5 md:grid-cols-2`}>
                                <div><h3 id="past-encounters-heading">{words.useCasePastTitle}</h3><p>{words.useCasePastBody}</p></div>
                                <div><h3 id="new-encounters-heading">{words.useCaseNewTitle}</h3><p>{words.useCaseNewBody}</p></div>
                            </div>
                        </section>
                    ) : null}

                    <section id="overview" className="max-w-[44rem]">
                        <h2 className="part-title">{words.useCaseBuiltTitle}</h2>
                        <div className="mt-5 border-t border-white/10">
                            {entry.audiences?.length ? (
                                <details className="fold">
                                    <summary><h3 id="import-audiences-heading">{words.useCaseImportAudiencesHeading}</h3></summary>
                                    <div className="flex flex-col gap-4 [&_h4]:font-sans [&_h4]:font-semibold [&_h4]:text-white">
                                        {entry.audiences.map((audience) => <div key={audience.title}><h4>{audience.title}</h4><p>{audience.body}</p></div>)}
                                    </div>
                                </details>
                            ) : null}
                            {entry.sections.map((section) => (
                                <details key={section.title} className="fold">
                                    <summary><h3>{section.title}</h3></summary>
                                    {section.paragraphs.map((paragraph, index) => <p key={index}>{paragraph}</p>)}
                                </details>
                            ))}
                        </div>
                    </section>

                    <div id="faq"><FaqList title={t("faqTitle")} items={entry.faq} /></div>

                    <section className="flex flex-col items-start gap-4">
                        <h2 className="part-title">{t("ctaTitle")}</h2>
                        <p className="max-w-[44rem] text-[1.0625rem] leading-7 text-ink-200">{t("ctaDescription")}</p>
                        {actions}
                        <StoreLinks variant="text" className="!mt-0 -ml-4 !justify-start" />
                    </section>
                </div>

                <nav aria-label={words.useCaseOnThisPage} className="sticky top-24 hidden self-start lg:block">
                    <ul className="text-[0.9375rem] leading-5 text-ink-300 [&_a:hover]:text-ink-100 [&_a]:block [&_a]:py-2">
                        <li><a href="#actions">{words.useCaseNavActions}</a></li>
                        <li><a href="#difference">{words.useCaseNavDifference}</a></li>
                        <li><a href="#overview">{words.useCaseOverview}</a></li>
                        <li><a href="#faq">{words.faq}</a></li>
                        {related.length > 0 ? <li><a href="#related">{words.useCaseNavRelated}</a></li> : null}
                    </ul>
                </nav>
            </div>

            {related.length > 0 ? (
                <section id="related" className="scroll-mt-24">
                    <h2 className="part-title">{t("relatedTitle")}</h2>
                    <UseCaseList entries={related} />
                </section>
            ) : null}
        </article>
    );
}
