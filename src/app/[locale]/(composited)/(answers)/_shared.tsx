import {Metadata} from "next";
import {stripBrandSuffix, templateSafeTitle, withBrandSuffix} from "@/lib/brand-title";
import {notFound} from "next/navigation";
import Image from "next/image";
import {ReactNode} from "react";
import Link from "@/app/[locale]/_components/link";
import StoreLinks from "@/app/[locale]/(composited)/_components/store-links";
import UseCaseProductCta from "@/app/[locale]/(composited)/use-cases/_components/use-case-product-cta";
import TakeBridge from "@/app/[locale]/(composited)/_components/take-bridge";
import ContentImageFigure from "@/app/[locale]/(composited)/_components/content-image-figure";
import {answerPages, getAnswerPage, getAnswerPageImage, getRelatedAnswerPages} from "@/data/answer-pages";
import {getBlogPost} from "@/data/blog";
import {getSpeciesBySlug} from "@/data/species";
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

type AnswerVisual = {
    eyebrow: string;
    toneClass: string;
    accentClass: string;
};

type SectionShellProps = {
    id: string;
    eyebrow: string;
    title: string;
    description?: string;
    children: ReactNode;
};

const visualProfiles = {
    scan: {
        eyebrow: "AI scanner guide",
        toneClass: "from-primary-500/18 via-surface-800 to-canvas-900",
        accentClass: "border-primary-500/40 bg-primary-500/10 text-primary-100"
    },
    collection: {
        eyebrow: "Collection guide",
        toneClass: "from-amber-400/16 via-surface-800 to-canvas-900",
        accentClass: "border-amber-300/35 bg-amber-300/10 text-amber-100"
    },
    learning: {
        eyebrow: "Learning guide",
        toneClass: "from-sky-400/14 via-surface-800 to-canvas-900",
        accentClass: "border-sky-300/35 bg-sky-300/10 text-sky-100"
    },
    analysis: {
        eyebrow: "Analysis guide",
        toneClass: "from-fuchsia-400/14 via-surface-800 to-canvas-900",
        accentClass: "border-fuchsia-300/35 bg-fuchsia-300/10 text-fuchsia-100"
    },
    discovery: {
        eyebrow: "Discovery guide",
        toneClass: "from-teal-400/14 via-surface-800 to-canvas-900",
        accentClass: "border-teal-300/35 bg-teal-300/10 text-teal-100"
    }
} satisfies Record<string, AnswerVisual>;

function getAnswerVisual(slug: string): AnswerVisual {
    if (slug.includes("breed") || slug.includes("price") || slug.includes("grading")) {
        return visualProfiles.analysis;
    }

    if (slug.includes("collect") || slug.includes("pokemon") || slug.includes("card") || slug.includes("sell")) {
        return visualProfiles.collection;
    }

    if (slug.includes("learn") || slug.includes("lesson") || slug.includes("wisdom") || slug.includes("meaning")) {
        return visualProfiles.learning;
    }

    if (slug.includes("scan") || slug.includes("identify") || slug.includes("identifier")) {
        return visualProfiles.scan;
    }

    return visualProfiles.discovery;
}

/** The small line drawings, kept in one file: written out per card they were a tenth of the page. */
function MiniIcon({name, className = "h-5 w-5"}: {name: "scan" | "collect" | "learn" | "compare" | "link" | "check"; className?: string}) {
    return <svg viewBox="0 0 24 24" className={className} aria-hidden="true"><use href={`/images/brand/marks.svg#${name}`} /></svg>;
}

/** What the guide's sections share, said once on the column that holds them. */
const sectionsLook = [
    "flex min-w-0 flex-col gap-10",
    "[&>section]:scroll-mt-28 [&>section]:border-t [&>section]:border-line-300 [&>section]:pt-8",
    "[&_header]:mb-5 [&_header>p:first-child]:text-xs [&_header>p:first-child]:font-semibold [&_header>p:first-child]:uppercase [&_header>p:first-child]:tracking-[0.2em] [&_header>p:first-child]:text-primary-200",
    "[&_header>h2]:mt-2 [&_header>h2]:font-display [&_header>h2]:text-3xl [&_header>h2]:font-bold [&_header>h2]:leading-tight [&_header>h2]:text-white md:[&_header>h2]:text-4xl",
    "[&_header>h2+p]:mt-3 [&_header>h2+p]:max-w-3xl [&_header>h2+p]:text-base [&_header>h2+p]:leading-7 [&_header>h2+p]:text-ink-300 md:[&_header>h2+p]:text-lg",
    "[&_h3]:text-xl [&_h3]:font-semibold [&_h3]:text-white"
].join(" ");

const directAnswerLook = [
    "grid gap-4",
    "[&>div]:grid [&>div]:gap-4 [&>div]:rounded-lg [&>div]:border [&>div]:border-line-300 [&>div]:bg-surface-900/75 [&>div]:p-5 md:[&>div]:grid-cols-[3.5rem_minmax(0,1fr)] md:[&>div]:p-6",
    "[&_span]:flex [&_span]:h-11 [&_span]:w-11 [&_span]:items-center [&_span]:justify-center [&_span]:rounded-md [&_span]:bg-primary-400 [&_span]:text-lg [&_span]:font-bold [&_span]:text-canvas-950",
    "[&_p]:text-lg [&_p]:leading-8 [&_p]:text-ink-200 md:[&_p]:text-xl"
].join(" ");

const comparisonLook = [
    "overflow-hidden rounded-lg border border-line-300",
    "[&>div]:grid [&>div]:border-line-300 [&>div]:bg-surface-800/45 [&>div]:text-base [&>div]:leading-7 md:[&>div]:grid-cols-2 [&>div+div]:border-t",
    "[&>div>div]:p-5 [&>div>div:first-child]:border-b [&>div>div:first-child]:border-line-400 [&>div>div:first-child]:text-ink-300 md:[&>div>div:first-child]:border-b-0 md:[&>div>div:first-child]:border-r",
    "[&>div>div:last-child]:flex [&>div>div:last-child]:gap-3 [&>div>div:last-child]:text-ink-100",
    "[&_svg]:mt-1 [&_svg]:shrink-0 [&_svg]:text-primary-200"
].join(" ");

const whoForLook = "mt-4 grid gap-3 [&>li]:flex [&>li]:gap-3 [&>li]:text-base [&>li]:leading-7 [&>li]:text-ink-200 [&_svg]:mt-1 [&_svg]:shrink-0 [&_svg]:text-primary-200";

const featuresLook = [
    "grid gap-4 md:grid-cols-2",
    "[&>article]:rounded-lg [&>article]:border [&>article]:border-line-300 [&>article]:bg-surface-900/70 [&>article]:p-5",
    "[&_span]:mb-4 [&_span]:grid [&_span]:h-10 [&_span]:w-10 [&_span]:place-items-center [&_span]:rounded-md [&_span]:border [&_span]:border-line-300 [&_span]:bg-surface-800 [&_span]:text-primary-200",
    "[&_p]:mt-2 [&_p]:text-base [&_p]:leading-7 [&_p]:text-ink-300"
].join(" ");

const questionsLook = [
    "grid gap-3",
    "[&_details]:rounded-lg [&_details]:border [&_details]:border-line-300 [&_details]:bg-surface-900/70 [&_details]:p-5 [&_details[open]]:border-primary-500/35",
    "[&_summary]:flex [&_summary]:cursor-pointer [&_summary]:list-none [&_summary]:items-center [&_summary]:justify-between [&_summary]:gap-4 [&_summary]:text-lg [&_summary]:font-semibold [&_summary]:text-white",
    "[&_summary::after]:grid [&_summary::after]:h-8 [&_summary::after]:w-8 [&_summary::after]:shrink-0 [&_summary::after]:place-items-center [&_summary::after]:rounded-md [&_summary::after]:border [&_summary::after]:border-line-300 [&_summary::after]:text-primary-200 [&_summary::after]:transition-transform [&_summary::after]:content-['+'] [&_details[open]_summary::after]:rotate-45",
    "[&_details>p]:mt-4 [&_details>p]:text-base [&_details>p]:leading-7 [&_details>p]:text-ink-300 md:[&_details>p]:text-lg"
].join(" ");

const pageLinksLook = "mt-4 flex flex-wrap gap-2 text-sm [&_a]:rounded-md [&_a]:border [&_a]:border-line-300 [&_a]:bg-surface-800/55 [&_a]:px-3 [&_a]:py-2 [&_a]:text-ink-200 [&_a]:transition-colors [&_a:hover]:border-primary-400/60 [&_a:hover]:text-primary-100";

const sectionLinksLook = "rounded-lg border border-line-300 bg-surface-900/75 p-3 text-sm [&>a]:block [&>a]:rounded-md [&>a]:px-3 [&>a]:py-2.5 [&>a]:text-ink-300 [&>a]:transition-colors [&>a:hover]:bg-primary-500/10 [&>a:hover]:text-primary-100";

const countsLook = "grid gap-3 text-sm text-ink-300 sm:grid-cols-3 [&>div]:rounded-md [&>div]:border [&>div]:border-white/10 [&>div]:bg-canvas-950/35 [&>div]:p-3 [&_b]:block [&_b]:text-2xl [&_b]:font-bold [&_b]:text-white";

function SectionShell({id, eyebrow, title, description, children}: SectionShellProps) {
    return (
        <section id={id}>
            <header>
                <p>{eyebrow}</p>
                <h2>{title}</h2>
                {description ? <p>{description}</p> : null}
            </header>
            {children}
        </section>
    );
}

function getSectionNav(t: (key: string) => string, hasGallery = false) {
    return [
        {href: "#answer", label: t("directAnswerTitle")},
        {href: "#workflow", label: t("howItWorksTitle")},
        ...(hasGallery ? [{href: "#gallery", label: "See it"}] : []),
        {href: "#difference", label: t("differentTitle")},
        {href: "#features", label: t("featureTitle")},
        {href: "#explore", label: t("exploreTitle")},
        {href: "#faq", label: t("faqTitle")}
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

export function ManagedAnswerPageArticle({managed}: {managed: NonNullable<Awaited<ReturnType<typeof getManagedPage>>>}) {
    const cmsSourceMigrated = (managed as typeof managed & {cmsSourceMigrated?: unknown}).cmsSourceMigrated;
    const sourceMigrated = typeof cmsSourceMigrated === "string" && cmsSourceMigrated.startsWith("source-sections-");

    if (sourceMigrated) {
        return (
            <article className="mx-auto flex w-full max-w-[88rem] flex-col gap-10 px-4 py-12 md:px-8 md:py-20">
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
                    <section key={`${section.title}-${sectionIndex}`} className="space-y-5 border-t border-line-300 pt-8">
                        {section.kicker ? <p className="text-xs font-black uppercase tracking-[.2em] text-primary-200">{section.kicker}</p> : null}
                        {(section.headingLevel ?? 2) === 3
                            ? <h3 className="font-display text-2xl text-white sm:text-3xl">{section.title}</h3>
                            : <h2 className="font-display text-3xl text-white sm:text-4xl">{section.title}</h2>}
                        {section.paragraphs.map((paragraph, index) => <p key={index} className="whitespace-pre-wrap text-lg leading-8 text-ink-200">{paragraph}</p>)}
                    </section>
                ))}
            </article>
        );
    }

    return (
        <article className="mx-auto flex w-full max-w-5xl flex-col gap-10 px-4 py-12 md:px-8 md:py-20">
            {managed.headerHtml ? <RenderedCodeFrame title="Page header" documentHtml={getRenderedCodeDocument({language: "html+css+js", code: managed.headerHtml})} minHeight={240} /> : <header className="text-center">
                <div className="flex flex-wrap justify-center gap-2">{managed.tags.map((tag) => <span key={tag} className="rounded-full border border-primary-400/30 bg-primary-500/10 px-3 py-1 text-xs font-bold text-primary-100">{tag}</span>)}</div>
                <h1 className="mt-5 font-display text-4xl leading-tight text-white sm:text-6xl">{managed.title}</h1>
                <p className="mx-auto mt-5 max-w-3xl text-lg leading-8 text-ink-300">{managed.description}</p>
            </header>}
            <ContentImageFigure image={managed.featuredImage} priority />
            <div className="space-y-14">
                {managed.sections.map((section, sectionIndex) => (
                    <section key={`${section.title}-${sectionIndex}`} className="space-y-5 border-t border-line-300 pt-8">
                        {section.html !== undefined ? <div className="overflow-hidden  border border-line-300"><RenderedCodeFrame title={section.title || `Custom section ${sectionIndex + 1}`} documentHtml={getRenderedCodeDocument({language: "html+css+js", code: section.html})} minHeight={320} /></div> : <>
                            {section.kicker ? <p className="text-xs font-black uppercase tracking-[.2em] text-primary-200">{section.kicker}</p> : null}
                            {(section.headingLevel ?? 2) === 3
                                ? <h3 className="font-display text-2xl text-white sm:text-3xl">{section.title}</h3>
                                : <h2 className="font-display text-3xl text-white sm:text-4xl">{section.title}</h2>}
                            {section.paragraphs.map((paragraph, index) => <p key={index} className="whitespace-pre-wrap text-lg leading-8 text-ink-200">{paragraph}</p>)}
                            {section.codeBlocks?.map((block, index) => block.render && canRenderCodeBlock(block.language)
                                ? <figure key={index} className="overflow-hidden  border border-line-300 bg-white"><RenderedCodeFrame title={block.caption || `Embedded content ${index + 1}`} documentHtml={getRenderedCodeDocument(block)} minHeight={320} />{block.caption ? <figcaption className="border-t border-line-300 bg-surface-900 px-4 py-3 text-xs text-ink-400">{block.caption}</figcaption> : null}</figure>
                                : <figure key={index} className="theme-dark overflow-hidden  border border-line-300 bg-[#080d0a]"><div className="border-b border-line-300 px-4 py-2 text-[11px] font-bold uppercase tracking-[.16em] text-ink-400">{block.language || "Text"}</div><pre className="overflow-x-auto p-4 text-sm leading-6 text-primary-100"><code>{block.code}</code></pre>{block.caption ? <figcaption className="border-t border-line-300 px-4 py-3 text-xs text-ink-400">{block.caption}</figcaption> : null}</figure>)}
                        </>}
                    </section>
                ))}
            </div>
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
    const visual = getAnswerVisual(entry.slug);
    const gallery = entry.gallery ?? [];
    const sectionNav = getSectionNav(t, gallery.length > 0);
    const primaryFeatures = entry.features.slice(0, 4);

    return (
        <article className="mx-auto flex w-full max-w-[88rem] flex-col gap-10 px-4 py-12 md:px-8 md:py-20">
            <script type="application/ld+json" dangerouslySetInnerHTML={{__html: JSON.stringify([articleSchema, faqSchema])}} />

            <section className={`overflow-hidden rounded-lg border border-line-300 bg-gradient-to-br ${visual.toneClass}`}>
                <div className="grid gap-0 lg:grid-cols-[minmax(0,1.03fr)_minmax(24rem,0.72fr)]">
                    <div className="flex min-w-0 flex-col justify-between p-5 md:p-8 lg:p-10">
                        <div>
                            <Link href="/" className="mb-6 inline-flex text-sm text-primary-200 transition-colors hover:text-primary-100" underline>
                                {t("back")}
                            </Link>
                            <span className={`inline-flex w-fit rounded-md border px-3 py-1.5 text-xs font-semibold uppercase tracking-[0.18em] ${visual.accentClass}`}>
                                {visual.eyebrow}
                            </span>
                            <h1 className="mt-5 max-w-5xl break-words font-display text-4xl font-bold leading-[1.05] text-white md:text-6xl">
                                {entry.heroTitle}
                            </h1>
                            <p className="mt-5 max-w-3xl text-lg leading-8 text-ink-200 md:text-xl">{entry.intro}</p>
                            {POSITIONING_BRIDGE_SLUGS.has(entry.slug) ? (
                                // The positioning in one line, and the way in (DECISIONS §8).
                                <p className="mt-4 max-w-3xl border-l-2 border-primary-400 pl-4 text-lg font-semibold leading-8 text-white">{t("positioningLine")}</p>
                            ) : null}
                            <TakeBridge
                                eyebrow={bridgeAnimal ? t("bridgeEyebrow", {animal: bridgeAnimal.name}) : t("bridgeEyebrowGeneral")}
                                body={bridgeAnimal ? t("bridgeBody", {animal: bridgeAnimal.name}) : t("bridgeBodyGeneral")}
                                cta={bridgeAnimal ? t("bridgeCta") : t("bridgeCtaGeneral")}
                                href={bridgeAnimal ? `/talk/${bridgeAnimal.slug}` : "/talk"}
                            />
                        </div>
                        <div className="mt-8 flex flex-col gap-5">
                            {/* Search phrases stay in the metadata; readers never see them as chips (WEB-11). */}
                            <div className={countsLook}>
                                <div><b>{entry.features.length}</b> Feature areas</div>
                                <div><b>{entry.faq.length}</b> FAQ answers</div>
                                <div><b>{relatedPages.length}</b> Related guides</div>
                            </div>
                        </div>
                    </div>
                    <div className="relative min-h-[28rem] border-t border-line-300 bg-canvas-950/35 lg:border-l lg:border-t-0">
                        <Image
                            src={heroImage.src}
                            alt={heroImage.alt}
                            width={heroImage.width}
                            height={heroImage.height}
                            priority
                            className="h-full min-h-[28rem] w-full object-cover"
                            sizes="(min-width: 1024px) 34rem, 100vw"
                        />
                        {heroImage.caption ? (
                            <p className="absolute right-3 top-3 max-w-[calc(100%-1.5rem)] rounded bg-canvas-950/75 px-2 py-1 text-[11px] leading-4 text-ink-300">
                                {heroImage.caption}
                            </p>
                        ) : null}
                        <div className="absolute inset-x-4 bottom-4 rounded-lg border border-white/10 bg-canvas-950/78 p-4 shadow-2xl backdrop-blur">
                            <div className="flex items-center gap-3">
                                <div className="relative h-16 w-16 shrink-0 overflow-hidden rounded-md border border-white/10 bg-surface-800">
                                    {/* A tighter second crop of the guide's own photo. */}
                                    <Image src={heroImage.src} alt="" width={64} height={64} className="h-full w-full scale-150 object-cover" />
                                </div>
                                <div className="min-w-0">
                                    <p className="text-xs font-semibold uppercase tracking-[0.18em] text-primary-200">Guide preview</p>
                                    <p className="mt-1 max-h-10 overflow-hidden text-sm leading-5 text-ink-200">{entry.directAnswer[0]}</p>
                                </div>
                            </div>
                        </div>
                    </div>
                </div>
            </section>

            <div className="grid gap-8 lg:grid-cols-[16rem_minmax(0,1fr)] lg:items-start">
                <aside className="hidden lg:block lg:sticky lg:top-24">
                    <nav className={sectionLinksLook} aria-label="Page sections">
                        {sectionNav.map((item) => <a key={item.href} href={item.href}>{item.label}</a>)}
                    </nav>
                    <div className="mt-4 rounded-lg border border-line-300 bg-surface-900/55 p-4 text-sm leading-6 text-ink-300">
                        <p className="font-semibold text-white">Updated</p>
                        <p><time dateTime={entry.updatedAt}>{entry.updatedAt}</time></p>
                    </div>
                </aside>

                <div className={sectionsLook}>
                    <SectionShell id="answer" eyebrow="Summary" title={t("directAnswerTitle")}>
                        <div className={directAnswerLook}>
                            {entry.directAnswer.map((paragraph, index) => <div key={index}><span>{index + 1}</span><p>{paragraph}</p></div>)}
                        </div>
                    </SectionShell>

                    <SectionShell id="workflow" eyebrow="Workflow" title={t("howItWorksTitle")}>
                        <div className="grid gap-4 md:grid-cols-2">
                            {entry.howItWorks.map((paragraph, index) => (
                                <article key={index} className="rounded-lg border border-line-300 bg-surface-900/65 p-5">
                                    <div className="mb-5 flex items-center justify-between gap-4">
                                        <span className={`grid h-11 w-11 place-items-center rounded-md border ${visual.accentClass}`}>
                                            <MiniIcon name={index === 0 ? "scan" : "collect"} />
                                        </span>
                                        <span className="text-xs font-semibold uppercase tracking-[0.18em] text-ink-400">{`Step ${index + 1}`}</span>
                                    </div>
                                    <p className="text-base leading-7 text-ink-200 md:text-lg">{paragraph}</p>
                                </article>
                            ))}
                        </div>
                    </SectionShell>

                    {gallery.length > 0 ? (
                        <SectionShell id="gallery" eyebrow="In the app" title="See it">
                            <div className="grid gap-5 md:grid-cols-2">
                                {gallery.map((image) => (
                                    <figure key={image.src} className="flex flex-col gap-3">
                                        <div className="overflow-hidden rounded-lg border border-line-300 bg-surface-900/70">
                                            <Image
                                                src={image.src}
                                                alt={image.alt}
                                                width={image.width}
                                                height={image.height}
                                                sizes="(min-width: 768px) 32rem, 100vw"
                                                className="h-auto w-full"
                                            />
                                        </div>
                                        <figcaption className="text-sm leading-6 text-ink-300">
                                            <span className="font-semibold text-white">{image.title}</span>
                                            {" "}
                                            {image.caption ?? image.alt}
                                        </figcaption>
                                    </figure>
                                ))}
                            </div>
                        </SectionShell>
                    ) : null}

                    <SectionShell id="difference" eyebrow="The difference" title={t("differentTitle")}>
                        <p className="mb-5 text-base leading-7 text-ink-200">{t("ourView")}</p>
                        <div className={comparisonLook}>
                            <div className="!bg-surface-900/80">
                                <div className="!border-line-300"><h3>{t("typicalAppsTitle")}</h3></div>
                                <div><h3>{t("animalDexDifferentTitle")}</h3></div>
                            </div>
                            {entry.comparisonTypical.map((item, index) => (
                                <div key={index}>
                                    <div>{item}</div>
                                    <div>
                                        <MiniIcon name="check" />
                                        <span>{entry.comparisonAnimalDex[index] ?? entry.comparisonAnimalDex[0]}</span>
                                    </div>
                                </div>
                            ))}
                        </div>
                    </SectionShell>

                    <SectionShell id="features" eyebrow="Fit and tools" title={t("featureTitle")}>
                        <div className="grid gap-5 xl:grid-cols-[0.85fr_1.15fr]">
                            <div className="rounded-lg border border-line-300 bg-surface-900/70 p-5">
                                <h3>{t("whoForTitle")}</h3>
                                <ul className={whoForLook}>
                                    {entry.whoItsFor.map((item, index) => <li key={index}><MiniIcon name="check" /><span>{item}</span></li>)}
                                </ul>
                            </div>
                            <div className={featuresLook}>
                                {primaryFeatures.map((feature, index) => (
                                    <article key={index}>
                                        <span><MiniIcon name={index === 0 ? "scan" : index === 1 ? "collect" : index === 2 ? "learn" : "compare"} /></span>
                                        <h3>{feature.title}</h3>
                                        <p>{feature.description}</p>
                                    </article>
                                ))}
                            </div>
                        </div>
                        {entry.features.length > primaryFeatures.length ? (
                            <div className="mt-4 flex flex-wrap gap-2 text-sm text-ink-200 [&_span]:rounded-md [&_span]:border [&_span]:border-line-300 [&_span]:bg-surface-900/60 [&_span]:px-3 [&_span]:py-2">
                                {entry.features.slice(primaryFeatures.length).map((feature, index) => <span key={index}>{feature.title}</span>)}
                            </div>
                        ) : null}
                    </SectionShell>

                    <SectionShell id="explore" eyebrow="Next paths" title={t("exploreTitle")} description={t("exploreDescription")}>
                        <div className="grid gap-5">
                            {relatedSpecies.length > 0 && (
                                <div className="rounded-lg border border-line-300 bg-surface-900/70 p-5">
                                    <h3>{t("speciesLinksTitle")}</h3>
                                    <div className="mt-4 grid gap-3 sm:grid-cols-2">
                                        {relatedSpecies.map((species) => (
                                            <Link key={species.slug} href={`/animals/${species.slug}`} className="group flex min-w-0 items-center gap-3 rounded-md border border-line-300 bg-surface-800/55 p-3 transition-colors hover:border-primary-400/60">
                                                <span className="grid h-11 w-11 shrink-0 place-items-center rounded-md bg-primary-500/12 text-primary-200">
                                                    <MiniIcon name="link" />
                                                </span>
                                                <span className="min-w-0">
                                                    <span className="block truncate font-semibold text-white group-hover:text-primary-100">{species.name}</span>
                                                    <span className="block truncate text-sm text-ink-400">{species.analysis.category}</span>
                                                </span>
                                            </Link>
                                        ))}
                                    </div>
                                </div>
                            )}

                            {relatedBlogs.length > 0 && (
                                <div className="grid gap-4 md:grid-cols-2">
                                    {relatedBlogs.map((post) => (
                                        <article key={post.slug} className="overflow-hidden rounded-lg border border-line-300 bg-surface-900/70">
                                            <Image
                                                src={post.featuredImage.src}
                                                alt={post.featuredImage.alt}
                                                width={post.featuredImage.width}
                                                height={post.featuredImage.height}
                                                sizes="(min-width: 1024px) 28rem, 100vw"
                                                className="aspect-[16/9] w-full object-cover"
                                            />
                                            <div className="p-5">
                                                <h3>{post.title}</h3>
                                                <p className="mt-2 text-base leading-7 text-ink-300">{post.description}</p>
                                                <Link href={`/blog/${post.slug}`} className="mt-4 inline-flex text-primary-200 transition-colors hover:text-primary-100" underline>
                                                    {t("readArticle")}
                                                </Link>
                                            </div>
                                        </article>
                                    ))}
                                </div>
                            )}

                            {relatedPages.length > 0 && (
                                <div className="rounded-lg border border-line-300 bg-surface-900/70 p-5">
                                    <h3>{t("answerLinksTitle")}</h3>
                                    <div className={pageLinksLook}>
                                        {relatedPages.map((page) => <Link key={page.slug} href={`/${page.slug}`}>{page.shortTitle}</Link>)}
                                    </div>
                                </div>
                            )}
                        </div>
                    </SectionShell>

                    <SectionShell id="faq" eyebrow="Answers" title={t("faqTitle")} description={t("faqDescription")}>
                        <div className={questionsLook}>
                            {entry.faq.map((item, index) => <details key={index}><summary>{item.question}</summary><p>{item.answer}</p></details>)}
                        </div>
                    </SectionShell>

                    <div className="relative overflow-hidden  border border-primary-200/20 light:border-line-200 bg-[radial-gradient(circle_at_20%_0%,rgba(167,244,50,0.14),transparent_34%),linear-gradient(135deg,rgba(16,25,20,0.96),rgba(6,10,8,0.98))] light:bg-[radial-gradient(circle_at_20%_0%,rgba(167,244,50,0.16),transparent_38%)] light:bg-surface-900 shadow-[0_30px_120px_rgba(0,0,0,0.34),inset_0_1px_0_rgba(255,255,255,0.08)] light:shadow-[0_24px_70px_rgba(12,26,17,0.10)]">
                        <div className="pointer-events-none absolute inset-x-8 top-0 h-px bg-gradient-to-r from-transparent via-primary-200/50 to-transparent" />
                        <div className="grid gap-0 lg:grid-cols-[minmax(0,1fr)_22rem]">
                            <div className="relative z-10 p-6 text-center md:p-10 lg:p-12 lg:text-left">
                                <p className="text-xs font-black uppercase tracking-[0.24em] text-primary-200">{t("ctaEyebrow")}</p>
                                <h2 className="mt-3 font-display text-4xl font-bold leading-[0.98] text-white md:text-5xl">{t("ctaTitle")}</h2>
                                <p className="mt-4 max-w-2xl text-lg leading-8 text-ink-200">{t("ctaDescription")}</p>
                                <div className="mt-7 flex flex-col items-center gap-4 lg:items-start">
                                    {/* Talking is the way in on every page (DECISIONS §8); the app beside it. */}
                                    <Link
                                        href="/talk"
                                        className="inline-flex min-h-[3.5rem] items-center justify-center gap-2 rounded-full bg-primary-400 px-7 text-lg font-bold text-canvas-950 transition-colors hover:bg-primary-300"
                                    >
                                        {t("talkButton")} <span aria-hidden="true">→</span>
                                    </Link>
                                    <StoreLinks
                                        className="!mt-0 !justify-start"
                                    />
                                    {entry.slug === "wildlife-discovery-app" ? (
                                        <>
                                        <UseCaseProductCta
                                            href="/use-cases/import-instagram-wildlife-photos"
                                            label="Import past wildlife encounters"
                                            event="discovery_to_import"
                                            source="wildlife_discovery"
                                            variant="secondary"
                                        />
                                        <Link
                                            href="/wildlife-guides"
                                            className="inline-flex min-h-[3.25rem] items-center justify-center gap-2 rounded-full border border-primary-200/25 bg-white/[0.045] px-5 text-sm font-black uppercase tracking-[0.12em] text-primary-100 shadow-[inset_0_1px_0_rgba(255,255,255,0.08)] transition hover:-translate-y-0.5 hover:border-primary-200/60 hover:bg-primary-400 hover:text-canvas-950"
                                        >
                                            Wildlife Guides →
                                        </Link>
                                        </>
                                    ) : null}
                                    <Link
                                        href="/"
                                        className="inline-flex min-h-[3.25rem] items-center justify-center gap-2 rounded-full border border-primary-200/25 bg-white/[0.045] px-5 text-sm font-black uppercase tracking-[0.12em] text-primary-100 shadow-[inset_0_1px_0_rgba(255,255,255,0.08)] transition hover:-translate-y-0.5 hover:border-primary-200/60 hover:bg-primary-400 hover:text-canvas-950"
                                    >
                                        <span aria-hidden="true">←</span>
                                        {t("landingButton")}
                                    </Link>
                                </div>
                            </div>
                            <div className={`relative hidden min-h-[22rem] place-items-center overflow-hidden border-l border-primary-200/15 bg-gradient-to-br lg:grid ${visual.toneClass}`} aria-hidden="true">
                                <span className={`grid h-20 w-20 place-items-center rounded-lg border ${visual.accentClass}`}>
                                    <MiniIcon name="collect" className="h-9 w-9" />
                                </span>
                                <div className="absolute inset-0 bg-gradient-to-r from-canvas-950/20 via-transparent to-canvas-950/45" />
                            </div>
                        </div>
                    </div>
                </div>
            </div>
        </article>
    );
}

export function getAnswerStaticParams() {
    return answerPages.map((entry) => ({slug: entry.slug}));
}
