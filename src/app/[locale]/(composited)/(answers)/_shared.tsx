import {Metadata} from "next";
import {stripBrandSuffix, templateSafeTitle, withBrandSuffix} from "@/lib/brand-title";
import {notFound} from "next/navigation";
import Image from "next/image";
import Link from "@/app/[locale]/_components/link";
import FaqList from "@/app/[locale]/(composited)/_components/faq-list";
import StoreLinks from "@/app/[locale]/(composited)/_components/store-links";
import UseCaseProductCta from "@/app/[locale]/(composited)/use-cases/_components/use-case-product-cta";
import TakeBridge from "@/app/[locale]/(composited)/_components/take-bridge";
import {answerPages, getAnswerPage, getAnswerPageImage, getRelatedAnswerPages} from "@/data/answer-pages";
import {getBlogPost} from "@/data/blog";
import {getSpeciesBySlug} from "@/data/species";
import {speciesPictureSrc} from "@/data/species-artwork-index";
import {getSpeciesImageAltText} from "@/data/species-images";
import {loadLocaleMessages} from "@/loaders/locale";
import {getScopedTranslator} from "@/loaders/translation";
import {getAbsoluteAssetUrl, getAbsoluteUrl, getLocalePath, getMetadataLocale} from "@/lib/site";
import {localeConfig} from "@/i18n";
import {getManagedPage} from "@/lib/admin-content";
import {canRenderCodeBlock, getRenderedCodeDocument} from "@/lib/rendered-code-block";
import RenderedCodeFrame from "@/app/_components/rendered-code-frame";

/** Search landings for the old collection-game framing: they keep their URL and gain the positioning line. */
const POSITIONING_BRIDGE_SLUGS = new Set(["pokemon-like-animal-app", "talk-to-animals", "animal-collection-app", "what-is-animal-collecting"]);

type AnswerPageProps = {
    slug: string;
    locale: string;
    cmsSource?: boolean;
};

/** Two columns that fit the smallest phone, said once on the table. */
const comparisonLook = [
    "mt-5 w-full max-w-4xl table-fixed border-collapse text-left text-[0.9375rem] leading-6 md:text-base md:leading-7",
    "[&_tr]:border-b [&_tr]:border-white/10 [&_:is(th,td)]:py-3 [&_:is(th,td)]:align-top",
    "[&_:is(th,td):first-child]:pr-3 [&_:is(th,td):last-child]:pl-3 md:[&_:is(th,td):first-child]:pr-8 md:[&_:is(th,td):last-child]:pl-8",
    "[&_th]:font-semibold [&_th]:text-white [&_td:first-child]:text-ink-300 [&_td:last-child]:text-ink-100"
].join(" ");

/** The title over each group of links, and the groups with a picture: the names are one level lower here than in other lists. */
const groupTitle = "label mb-2 mt-8";
const picksLook = "picks [&_h4]:font-sans [&_h4]:text-[1.0625rem] [&_h4]:font-semibold [&_h4]:leading-[1.375rem] [&_h4]:text-white [&_h4+p]:mt-0.5";

/** The names of the page's sections, for whoever wants to jump: beside the text on a wide screen. */
function getSectionNav(t: (key: string) => string, hasGallery = false) {
    return [
        {href: "#answer", label: t("directAnswerTitle")},
        {href: "#workflow", label: t("howItWorksTitle")},
        ...(hasGallery ? [{href: "#gallery", label: "See it"}] : []),
        {href: "#difference", label: t("differentTitle")},
        {href: "#features", label: t("whoForTitle")},
        {href: "#faq", label: t("faqTitle")},
        {href: "#explore", label: t("exploreTitle")}
    ];
}

export async function generateAnswerPageMetadata(slug: string, locale: string): Promise<Metadata> {
    const entry = getAnswerPage(slug);
    const messages = await loadLocaleMessages(locale);
    const baseKeywords = Array.isArray(messages.meta?.keywords) ? messages.meta.keywords : [];

    if (!entry) {
        return {};
    }
    const managed = await getManagedPage(slug);
    // The layout template appends " | AnimalDex"; titles in the data (and some
    // managed copies) already carry it, which doubled the brand.
    const metadataTitle = stripBrandSuffix(managed?.title ?? entry.metaTitle);
    const metadataDescription = managed?.description ?? entry.metaDescription;
    const metadataImage = getAnswerPageImage(entry, managed?.featuredImage);
    const metadataImageUrl = getAbsoluteAssetUrl(metadataImage.src);

    return {
        title: templateSafeTitle(metadataTitle),
        description: metadataDescription,
        keywords: [...baseKeywords, ...(managed?.searchIntents ?? entry.searchIntents)],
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
            type: "article",
            locale: getMetadataLocale(locale),
            title: withBrandSuffix(metadataTitle),
            description: metadataDescription,
            url: getLocalePath(locale, `/${entry.slug}`),
            modifiedTime: managed?.updatedAt ?? entry.updatedAt,
            tags: managed?.searchIntents ?? entry.searchIntents,
            images: [
                {
                    url: metadataImageUrl,
                    width: metadataImage.width,
                    height: metadataImage.height,
                    alt: metadataImage.alt
                }
            ]
        },
        twitter: {
            card: "summary_large_image",
            title: withBrandSuffix(metadataTitle),
            description: metadataDescription,
            images: [{url: metadataImageUrl, alt: metadataImage.alt}]
        }
    };
}

type ManagedPage = NonNullable<Awaited<ReturnType<typeof getManagedPage>>>;

function ManagedSectionTitle({section}: {section: ManagedPage["sections"][number]}) {
    return (
        <>
            {section.kicker ? <p className="label -mb-2">{section.kicker}</p> : null}
            {(section.headingLevel ?? 2) === 3 ? <h3 className="part-title-sm">{section.title}</h3> : <h2 className="part-title">{section.title}</h2>}
        </>
    );
}

export function ManagedAnswerPageArticle({managed}: {managed: ManagedPage}) {
    const cmsSourceMigrated = (managed as typeof managed & {cmsSourceMigrated?: unknown}).cmsSourceMigrated;
    const sourceMigrated = typeof cmsSourceMigrated === "string" && cmsSourceMigrated.startsWith("source-sections-");

    if (sourceMigrated) {
        return (
            <article className="page flex flex-col gap-12 md:gap-16">
                {managed.headerHtml ? (
                    <RenderedCodeFrame
                        title="Page header"
                        documentHtml={getRenderedCodeDocument({language: "html+css+js", code: managed.headerHtml})}
                        minHeight={240}
                    />
                ) : null}
                {managed.sections.map((section, sectionIndex) => section.html !== undefined ? (
                    <RenderedCodeFrame
                        key={`${section.title}-${sectionIndex}`}
                        title={section.title || `Page section ${sectionIndex + 1}`}
                        documentHtml={getRenderedCodeDocument({language: "html+css+js", code: section.html})}
                        minHeight={280}
                    />
                ) : (
                    <section key={`${section.title}-${sectionIndex}`} className="flex max-w-[44rem] flex-col gap-4">
                        <ManagedSectionTitle section={section} />
                        {section.paragraphs.map((paragraph, index) => <p key={index} className="whitespace-pre-wrap text-[1.0625rem] leading-8 text-ink-200">{paragraph}</p>)}
                    </section>
                ))}
            </article>
        );
    }

    return (
        <article className="page flex flex-col gap-12 md:gap-16">
            {managed.headerHtml ? <RenderedCodeFrame title="Page header" documentHtml={getRenderedCodeDocument({language: "html+css+js", code: managed.headerHtml})} minHeight={240} /> : <header className="page-head">
                <h1>{managed.title}</h1>
                <p>{managed.description}</p>
                <div className="mt-4 flex flex-wrap gap-2">{managed.tags.map((tag) => <span key={tag} className="chip">{tag}</span>)}</div>
            </header>}
            <figure className="max-w-[44rem]">
                <Image src={managed.featuredImage.src} alt={managed.featuredImage.alt} width={managed.featuredImage.width} height={managed.featuredImage.height} priority sizes="(min-width: 768px) 44rem, 100vw" className="h-auto w-full rounded-control" />
                {managed.featuredImage.caption ? <figcaption className="label-sm mt-2">{managed.featuredImage.caption}</figcaption> : null}
            </figure>
            {managed.sections.map((section, sectionIndex) => section.html !== undefined ? (
                <RenderedCodeFrame key={`${section.title}-${sectionIndex}`} title={section.title || `Custom section ${sectionIndex + 1}`} documentHtml={getRenderedCodeDocument({language: "html+css+js", code: section.html})} minHeight={320} />
            ) : (
                <section key={`${section.title}-${sectionIndex}`} className="flex max-w-[44rem] flex-col gap-4">
                    <ManagedSectionTitle section={section} />
                    {section.paragraphs.map((paragraph, index) => <p key={index} className="whitespace-pre-wrap text-[1.0625rem] leading-8 text-ink-200">{paragraph}</p>)}
                    {section.codeBlocks?.map((block, index) => block.render && canRenderCodeBlock(block.language)
                        ? <figure key={index} className="overflow-hidden rounded-control bg-white"><RenderedCodeFrame title={block.caption || `Embedded content ${index + 1}`} documentHtml={getRenderedCodeDocument(block)} minHeight={320} />{block.caption ? <figcaption className="label-sm bg-canvas-950 pt-2">{block.caption}</figcaption> : null}</figure>
                        : <figure key={index} className="theme-dark overflow-hidden rounded-control bg-[#080d0a]"><div className="label-sm border-b border-white/10 px-4 py-2">{block.language || "Text"}</div><pre tabIndex={0} className="overflow-x-auto p-4 text-sm leading-6 text-primary-100"><code>{block.code}</code></pre>{block.caption ? <figcaption className="label-sm border-t border-white/10 px-4 py-3">{block.caption}</figcaption> : null}</figure>)}
                </section>
            ))}
        </article>
    );
}

export default async function AnswerPage({slug, locale, cmsSource = false}: AnswerPageProps) {
    const t = await getScopedTranslator(locale, "answerPages");
    const entry = getAnswerPage(slug);

    if (!entry) {
        notFound();
    }
    const managed = await getManagedPage(slug);

    if (managed && !cmsSource) {
        return <ManagedAnswerPageArticle managed={{...managed, featuredImage: getAnswerPageImage(entry, managed.featuredImage)}} />;
    }

    const relatedPages = getRelatedAnswerPages(entry.slug, 5);
    const relatedSpecies = entry.speciesSlugs
        .map((speciesSlug) => getSpeciesBySlug(speciesSlug))
        .filter((item): item is NonNullable<ReturnType<typeof getSpeciesBySlug>> => Boolean(item));
    // The page's first animal is the one its bridge offers a take from.
    const bridgeAnimal = relatedSpecies[0] ?? null;
    const relatedBlogs = entry.blogSlugs
        .map((blogSlug) => getBlogPost(blogSlug))
        .filter((item): item is NonNullable<ReturnType<typeof getBlogPost>> => Boolean(item));

    const pageUrl = getAbsoluteUrl(locale, `/${entry.slug}`);
    const heroImage = getAnswerPageImage(entry, managed?.featuredImage);
    const articleSchema = {
        "@context": "https://schema.org",
        "@type": "Article",
        headline: entry.heroTitle,
        description: entry.metaDescription,
        dateModified: entry.updatedAt,
        inLanguage: locale,
        url: pageUrl,
        image: getAbsoluteAssetUrl(heroImage.src),
        author: {"@type": "Organization", name: "AnimalDex"},
        publisher: {"@type": "Organization", name: "AnimalDex"},
        about: entry.searchIntents.map((intent) => ({
            "@type": "Thing",
            name: intent
        }))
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
    const gallery = entry.gallery ?? [];
    const sectionNav = getSectionNav(t, gallery.length > 0);

    return (
        <article className="page flex flex-col gap-12 md:gap-16">
            <script type="application/ld+json" dangerouslySetInnerHTML={{__html: JSON.stringify([articleSchema, faqSchema])}} />

            {/* What the page answers, a photo of it, and one thing to do. */}
            <div className="grid items-start gap-x-12 gap-y-6 md:grid-cols-2 md:grid-rows-[auto_1fr]">
                <header className="page-head">
                    <h1 className="break-words">{entry.heroTitle}</h1>
                    <p>{entry.intro}</p>
                </header>
                <figure className="md:col-start-2 md:row-span-2 md:row-start-1">
                    <Image
                        src={heroImage.src}
                        alt={heroImage.alt}
                        width={heroImage.width}
                        height={heroImage.height}
                        priority
                        className="aspect-[16/9] w-full rounded-control object-cover md:aspect-[3/2]"
                        sizes="(min-width: 1408px) 40rem, (min-width: 768px) 46vw, 100vw"
                    />
                    {heroImage.caption ? <figcaption className="label-sm mt-2">{heroImage.caption}</figcaption> : null}
                </figure>
                <div>
                    {/* The positioning in one line, and the way in (DECISIONS §8). */}
                    {POSITIONING_BRIDGE_SLUGS.has(entry.slug) ? <p className="mb-4 max-w-[44rem] text-[1.0625rem] leading-7 text-ink-200">{t("positioningLine")}</p> : null}
                    <TakeBridge
                        eyebrow={bridgeAnimal ? t("bridgeEyebrow", {animal: bridgeAnimal.name}) : t("bridgeEyebrowGeneral")}
                        body={bridgeAnimal ? t("bridgeBody", {animal: bridgeAnimal.name}) : t("bridgeBodyGeneral")}
                        cta={bridgeAnimal ? t("bridgeCta") : t("bridgeCtaGeneral")}
                        href={bridgeAnimal ? `/talk/${bridgeAnimal.slug}` : "/talk"}
                    />
                </div>
            </div>

            <div className="grid gap-x-12 lg:grid-cols-[minmax(0,1fr)_16rem]">
                <div className="flex min-w-0 flex-col gap-12 md:gap-16 [&>section]:scroll-mt-24">
                    <section id="answer">
                        <h2 className="part-title">{t("directAnswerTitle")}</h2>
                        <div className="mt-4 flex max-w-[44rem] flex-col gap-4 text-[1.0625rem] leading-8 text-ink-200">
                            {entry.directAnswer.map((paragraph, index) => <p key={index}>{paragraph}</p>)}
                        </div>
                    </section>

                    <section id="workflow">
                        <h2 className="part-title">{t("howItWorksTitle")}</h2>
                        <ol className="mt-5 flex max-w-[44rem] flex-col gap-5 text-[1.0625rem] leading-8 text-ink-200 [&>li]:flex [&>li]:gap-4 [&_span]:grid [&_span]:h-8 [&_span]:w-8 [&_span]:shrink-0 [&_span]:place-items-center [&_span]:rounded-full [&_span]:bg-primary-400 [&_span]:text-base [&_span]:font-bold [&_span]:text-canvas-950">
                            {entry.howItWorks.map((paragraph, index) => <li key={index}><span>{index + 1}</span><p>{paragraph}</p></li>)}
                        </ol>
                    </section>

                    {gallery.length > 0 ? (
                        <section id="gallery">
                            <h2 className="part-title">See it</h2>
                            <div className="mt-5 grid grid-cols-2 gap-x-3 gap-y-6 md:grid-cols-4 md:gap-x-6 [&_figcaption]:mt-3 [&_figcaption]:text-[0.9375rem] [&_figcaption]:leading-[1.3125rem] [&_figcaption]:text-ink-300 [&_img]:aspect-[9/16] [&_img]:w-full [&_img]:rounded-control [&_img]:object-cover [&_img]:object-top [&_strong]:block [&_strong]:font-semibold [&_strong]:text-white">
                                {gallery.map((image) => (
                                    <figure key={image.src}>
                                        <Image src={image.src} alt={image.alt} width={image.width} height={image.height} sizes="(min-width: 768px) 16rem, 50vw" />
                                        <figcaption><strong>{image.title}</strong> {image.caption ?? image.alt}</figcaption>
                                    </figure>
                                ))}
                            </div>
                        </section>
                    ) : null}

                    <section id="difference">
                        <h2 className="part-title">{t("differentTitle")}</h2>
                        <p className="part-intro">{t("ourView")}</p>
                        <table className={comparisonLook}>
                            <thead><tr><th scope="col">{t("typicalAppsTitle")}</th><th scope="col">{t("animalDexDifferentTitle")}</th></tr></thead>
                            <tbody>
                                {entry.comparisonTypical.map((item, index) => <tr key={index}><td>{item}</td><td>{entry.comparisonAnimalDex[index] ?? entry.comparisonAnimalDex[0]}</td></tr>)}
                            </tbody>
                        </table>
                    </section>

                    <section id="features">
                        <h2 className="part-title">{t("whoForTitle")}</h2>
                        <ul className="mt-4 flex max-w-[44rem] list-disc flex-col gap-1.5 pl-5 text-[1.0625rem] leading-7 text-ink-200 marker:text-ink-400">
                            {entry.whoItsFor.map((item, index) => <li key={index}>{item}</li>)}
                        </ul>
                        <details className="fold mt-8 max-w-[44rem] border-t border-t-white/10">
                            <summary><h2>{t("featureTitle")}</h2></summary>
                            <div className="flex flex-col gap-4 [&_h3]:font-sans [&_h3]:font-semibold [&_h3]:text-white">
                                {entry.features.map((feature, index) => <div key={index}><h3>{feature.title}</h3><p>{feature.description}</p></div>)}
                            </div>
                        </details>
                    </section>

                    <div id="faq" className="scroll-mt-24">
                        <FaqList title={t("faqTitle")} intro={t("faqDescription")} items={entry.faq} />
                    </div>

                    {/* Talking is the way in on every page (DECISIONS §8); the app beside it. */}
                    <section className="flex flex-col items-start gap-4">
                        <h2 className="part-title">{t("ctaTitle")}</h2>
                        <p className="max-w-[44rem] text-[1.0625rem] leading-7 text-ink-200">{t("ctaDescription")}</p>
                        <Link href="/talk" className="btn btn-main">{t("talkButton")}</Link>
                        <StoreLinks variant="text" className="!mt-0 -ml-4 !justify-start" />
                        {entry.slug === "wildlife-discovery-app" ? (
                            <div className="flex flex-wrap gap-2">
                                <UseCaseProductCta
                                    href="/use-cases/import-instagram-wildlife-photos"
                                    label="Import past wildlife encounters"
                                    event="discovery_to_import"
                                    source="wildlife_discovery"
                                    variant="secondary"
                                />
                                <Link href="/wildlife-guides" className="btn btn-second btn-sm">Wildlife Guides</Link>
                            </div>
                        ) : null}
                    </section>

                    <section id="explore">
                        <h2 className="part-title">{t("exploreTitle")}</h2>
                        <p className="part-intro">{t("exploreDescription")}</p>
                        {relatedSpecies.length > 0 ? (
                            <>
                                <h3 className={groupTitle}>{t("speciesLinksTitle")}</h3>
                                <ul className={picksLook}>
                                    {relatedSpecies.map((species) => (
                                        <li key={species.slug}>
                                            <Link href={`/animals/${species.slug}`}>
                                                {/* eslint-disable-next-line @next/next/no-img-element */}
                                                <img src={speciesPictureSrc(species.slug)} alt={getSpeciesImageAltText(species, "thumbnail")} width={64} height={64} loading="lazy" decoding="async" />
                                                <div><h4>{species.name}</h4><p>{species.analysis.category}</p></div>
                                            </Link>
                                        </li>
                                    ))}
                                </ul>
                            </>
                        ) : null}
                        {relatedBlogs.length > 0 ? (
                            <>
                                <h3 className={groupTitle}>{t("blogLinksTitle")}</h3>
                                <ul className={`${picksLook} [&_img]:p-0 [&_img]:object-cover`}>
                                    {relatedBlogs.map((post) => (
                                        <li key={post.slug}>
                                            <Link href={`/blog/${post.slug}`}>
                                                <Image src={post.featuredImage.src} alt={post.featuredImage.alt} width={64} height={64} sizes="64px" />
                                                <div><h4>{post.title}</h4><p>{post.description}</p></div>
                                            </Link>
                                        </li>
                                    ))}
                                </ul>
                            </>
                        ) : null}
                        {relatedPages.length > 0 ? (
                            <>
                                <h3 className={groupTitle}>{t("answerLinksTitle")}</h3>
                                <ul className="rows max-w-3xl">
                                    {relatedPages.map((page) => <li key={page.slug}><Link href={`/${page.slug}`} className="row text-[1.0625rem] font-semibold text-white">{page.shortTitle}</Link></li>)}
                                </ul>
                            </>
                        ) : null}
                        <p className="label-sm mt-6">Updated <time dateTime={entry.updatedAt}>{new Intl.DateTimeFormat("en", {dateStyle: "long", timeZone: "UTC"}).format(new Date(entry.updatedAt))}</time></p>
                    </section>
                </div>

                <nav aria-label="Page sections" className="sticky top-24 hidden self-start lg:block">
                    <ul className="text-[0.9375rem] leading-5 text-ink-300 [&_a:hover]:text-ink-100 [&_a]:block [&_a]:py-2">
                        {sectionNav.map((item) => <li key={item.href}><a href={item.href}>{item.label}</a></li>)}
                    </ul>
                </nav>
            </div>
        </article>
    );
}

export function getAnswerStaticParams() {
    return answerPages.map((entry) => ({slug: entry.slug}));
}
