import {Fragment, type ReactNode} from "react";
import {AskSubjectBridge} from "@/components/ask-animaldex/ask-animaldex-provider";
import {Metadata} from "next";
import Image from "next/image";
import {notFound} from "next/navigation";
import Link from "@/app/[locale]/_components/link";
import {EarnContentLink} from "@/app/[locale]/(composited)/_components/earn/earn-chrome";
import MatchupGuideSections from "@/app/[locale]/(composited)/comparisons/_components/matchup-guide";
import {getArticleMatchupGuide} from "@/data/matchup-guides";
import ArticleHero from "@/app/[locale]/(composited)/blog/_components/article-hero";
import ArticleFigure, {ArticleFigurePair} from "@/app/[locale]/(composited)/blog/_components/article-figure";
import {ArticleTocInline, ArticleTocRail} from "@/app/[locale]/(composited)/blog/_components/article-toc";
import {MINIMUM_TOC_SECTIONS} from "@/app/[locale]/(composited)/blog/_components/article-toc-config";
import ArticleAppCta from "@/app/[locale]/(composited)/blog/_components/article-app-cta";
import ArticleBeliefs from "@/app/[locale]/(composited)/blog/_components/article-beliefs";
import {buildNarrationText, isReadFromPage, SAY, SAY_CELLS, SAY_FAQ, sayInstead} from "@/app/[locale]/(composited)/blog/_components/article-narration";
import EditorialCard, {EditorialRows, EditorialSectionHeading} from "@/app/[locale]/(composited)/blog/_components/editorial-card";
import {SourceLinks} from "@/app/[locale]/(composited)/_components/sourced-blocks";
import SystemsIntelligenceSection from "@/app/[locale]/(composited)/_components/systems-intelligence-section";
import {getAnswerPagesForIntents} from "@/data/answer-pages";
import {BlogMediaBlock, ContentImage} from "@/data/content-schema";
import {BlogLink, getBlogPost, getMentionedSpeciesSlugs, getRelatedBlogPosts, getRelatedChallengesForBlogPost} from "@/data/blog";
import {getSpeciesBySlug} from "@/data/species";
import {getSystemsIntelligenceEntriesForSpeciesSlugs} from "@/data/species-systems-intelligence";
import {buildContentMetadata} from "@/lib/content-metadata";
import {originalAddress, originalAnimalSlug} from "@/lib/same-animal-pages";
import {getAbsoluteAssetUrl, getAbsoluteUrl} from "@/lib/site";
import {getScopedTranslator} from "@/loaders/translation";
import BlogListenControl from "@/app/[locale]/(composited)/blog/_components/blog-listen-control";
import {getManagedBlogPost} from "@/lib/admin-content";
import {canRenderCodeBlock, getRenderedCodeDocument} from "@/lib/rendered-code-block";
import RenderedCodeFrame from "@/app/_components/rendered-code-frame";
import ArticleBlocks from "@/app/[locale]/(composited)/blog/_components/article-blocks";
import {toAnchorId} from "@/lib/article-blocks";
import ArticleVideoBrief from "@/app/[locale]/(composited)/blog/_components/article-video-brief";
import HtmlPartWords from "@/app/[locale]/(composited)/blog/_components/html-part-words";
import {getPublishedContentVideo} from "@/lib/content-video/store";

export const revalidate = 86400;
export const dynamicParams = true;

export function generateStaticParams() {
    return [
        {locale: "en", slug: "axolotl-symbolism"},
        {locale: "id", slug: "axolotl-symbolism"}
    ];
}

// How the lists after the article look, said once on each list and not on every entry (see _components/blog-index.tsx).
const faqLook = "flex flex-col [&>div]:border-b [&>div]:border-[color:var(--rule)] [&>div]:py-5 [&>div:last-child]:border-b-0 [&_dt]:font-display [&_dt]:text-[1.0625rem] [&_dt]:font-bold [&_dt]:text-[color:var(--text-100)] md:[&_dt]:text-lg [&_dd]:mt-2 [&_dd]:text-[15px] [&_dd]:leading-relaxed [&_dd]:text-[color:var(--text-300)]";
const mentionedLook = "flex flex-wrap items-center gap-x-4 gap-y-2.5 text-[14px] [&>a]:text-[color:var(--text-200)] [&>a]:underline [&>a]:decoration-[color:var(--rule-strong)] [&>a]:underline-offset-4 [&>a]:transition-colors [&>a:hover]:text-[color:var(--text-100)] [&>a:hover]:decoration-[color:var(--lime)]";
const sourcesLook = "flex flex-col [&>li]:border-b [&>li]:border-[color:var(--rule)] [&>li:last-child]:border-b-0 [&_a]:flex [&_a]:items-center [&_a]:justify-between [&_a]:gap-4 [&_a]:py-3.5 [&_a]:text-[14px] [&_a]:text-[color:var(--text-200)] [&_a]:transition-colors [&_a:hover]:text-[color:var(--text-100)] [&_span]:shrink-0 [&_span]:text-[color:var(--text-400)] [&_span]:transition-transform [&_a:hover>span]:translate-x-0.5 [&_a:hover>span]:text-[color:var(--lime)]";

type BlogPostPageProps = {
    params: {
        locale: string;
        slug: string;
    };
};

function formatSpeciesSlugName(slug: string) {
    return slug
        .split("-")
        .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
        .join(" ");
}

function describeDate(locale: string, label: string, date: string) {
    const at = new Date(date);
    return {label, date: new Intl.DateTimeFormat(locale, {dateStyle: "long"}).format(at), day: at.toISOString().slice(0, 10)};
}

function renderImageGallery(images: ContentImage[]) {
    return <ArticleFigurePair images={images} />;
}

function renderSectionMedia(media: BlogMediaBlock) {
    if (media.type === "image") {
        return <ArticleFigure image={media.image} width={media.width} />;
    }

    if (media.type === "video") {
        return (
            <figure className="span-wide my-10 flex flex-col gap-3 md:my-14">
                {media.title && (
                    <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-[color:var(--lime)]">
                        {media.title}
                    </p>
                )}
                <div className="overflow-hidden rounded-sm bg-[color:var(--paper-850)]">
                    <iframe
                        src={media.embedUrl}
                        title={media.title || "AnimalDex video"}
                        className="aspect-video w-full"
                        allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                        allowFullScreen
                    />
                </div>
                {(media.caption || media.watchUrl) && (
                    <figcaption className="editorial-caption max-w-[52ch]">
                        {media.caption}
                        {media.watchUrl && (
                            <>
                                {" "}
                                <a
                                    href={media.watchUrl}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="text-[color:var(--text-200)] underline decoration-[rgba(167,244,50,0.45)] underline-offset-4 transition-colors hover:decoration-[color:var(--lime)]"
                                >
                                    Watch on YouTube
                                </a>
                            </>
                        )}
                    </figcaption>
                )}
            </figure>
        );
    }

    return (
        <div className="span-wide my-10 flex flex-col gap-3 md:my-14">
            {media.title && (
                <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-[color:var(--lime)]">
                    {media.title}
                </p>
            )}
            {renderImageGallery(media.images)}
        </div>
    );
}

function renderPullQuote(quote: string) {
    return (
        <blockquote className="span-wide my-10 border-l-2 border-[rgba(167,244,50,0.5)] pl-6 md:my-14 md:pl-8">
            <p className="max-w-[26ch] font-display text-[1.75rem] font-bold leading-[1.2] tracking-[-0.02em] text-[color:var(--text-100)] [text-wrap:balance] md:text-[2.5rem]">
                {quote}
            </p>
        </blockquote>
    );
}

/** Lines that begin with one of these names are shown as a list, each name above its text. */
const LABELLED = /^(Generation [IVX]+|Animal adaptation|Biomimicry example|Human problem|Nature’s solution|Human lesson|AnimalDex principle|Simple lesson|Real-life application):\s*(.+)$/;

function parseLabelledParagraph(paragraph: string) {
    const match = paragraph.match(LABELLED);

    if (!match) {
        return null;
    }

    return {
        label: match[1],
        body: match[2]
    };
}

function pluralizeWord(word: string) {
    const lowerWord = word.toLowerCase();
    const irregularPlurals: Record<string, string> = {
        wolf: "wolves",
        jellyfish: "jellyfish",
        octopus: "octopuses"
    };

    if (irregularPlurals[lowerWord]) {
        return irregularPlurals[lowerWord];
    }

    if (lowerWord.endsWith("fe")) {
        return `${word.slice(0, -2)}ves`;
    }

    if (lowerWord.endsWith("f")) {
        return `${word.slice(0, -1)}ves`;
    }

    if (lowerWord.endsWith("y") && !/[aeiou]y$/.test(lowerWord)) {
        return `${word.slice(0, -1)}ies`;
    }

    if (/(s|x|z|ch|sh)$/i.test(word)) {
        return `${word}es`;
    }

    return `${word}s`;
}

function buildPluralPhrase(text: string) {
    const words = text.split(" ");

    if (words.length === 0) {
        return text;
    }

    const lastWord = words[words.length - 1];
    return [...words.slice(0, -1), pluralizeWord(lastWord)].join(" ");
}

function renderTableOfContents(items: string[], variant: "mobile" | "desktop") {
    if (items.length === 0) {
        return null;
    }

    const isDesktop = variant === "desktop";

    return (
        <nav
            className={isDesktop
                ? "hidden xl:flex sticky top-24 max-h-[calc(100vh-7rem)] overflow-y-auto  border border-line-300 bg-surface-900/85 backdrop-blur px-5 py-6 flex-col gap-4"
                : "xl:hidden  border border-line-300 bg-surface-900/80 backdrop-blur px-6 py-7 md:px-8 flex flex-col gap-4"
            }
            aria-label="Table of contents"
        >
            <h2 className={isDesktop
                ? "font-display font-bold text-2xl text-white"
                : "font-display font-bold text-2xl md:text-3xl text-white"
            }>
                Contents
            </h2>
            <ol className={isDesktop ? "flex flex-col gap-2" : "grid grid-cols-1 md:grid-cols-2 gap-2"}>
                {items.map((item) => (
                    <li key={`${variant}-${item}`} className="list-none">
                        <a
                            href={`#${toAnchorId(item)}`}
                            className={isDesktop
                                ? "block rounded-2xl px-3 py-2 text-sm leading-5 text-ink-200 hover:bg-surface-800 hover:text-primary-100 transition-colors"
                                : "text-ink-200 hover:text-primary-100 transition-colors text-base md:text-lg"
                            }
                        >
                            {item}
                        </a>
                    </li>
                ))}
            </ol>
        </nav>
    );
}

function resolveBlogLinkHref(link: BlogLink) {
    return originalAddress(link.href || (link.kind === "challenge" ? `/comparisons/${link.slug}` : `/animals/${link.slug}`));
}

/** The named animals that have a page, with the address of the original one. An animal with two names is listed under the first. */
function animalsWithPages(speciesSlugs: string[]) {
    const animals = new Map<string, {slug: string; name: string; href: string}>();

    for (const speciesSlug of speciesSlugs) {
        const species = getSpeciesBySlug(speciesSlug);
        const original = species && originalAnimalSlug(species.slug);

        if (original && !animals.has(original)) {
            animals.set(original, {slug: species.slug, name: species.name, href: `/animals/${original}`});
        }
    }

    return Array.from(animals.values());
}

function buildSpeciesTextLinks(speciesSlugs: string[]): BlogLink[] {
    return speciesSlugs
        .map((speciesSlug) => getSpeciesBySlug(speciesSlug))
        .filter((entry): entry is NonNullable<ReturnType<typeof getSpeciesBySlug>> => Boolean(entry))
        .flatMap((species) => {
            const baseText = species.name.toLowerCase();
            const pluralText = buildPluralPhrase(baseText);

            return pluralText === baseText
                ? [{text: baseText, slug: species.slug}]
                : [
                    {text: baseText, slug: species.slug},
                    {text: pluralText, slug: species.slug}
                ];
        });
}

// (The lists below are keyed by their place. A key travels with the page's data, and these were whole paragraphs, so an
// article's text went out once more with every key.)
function renderSectionParagraphs(paragraphs: string[], links: BlogLink[]) {
    const items = paragraphs
        .map((paragraph) => ({
            paragraph,
            parsed: parseLabelledParagraph(paragraph)
        }));

    if (items.every((item) => item.parsed)) {
        return (
            <ul className="editorial-plain-list my-8 grid grid-cols-1 gap-x-8 gap-y-5 border-y border-[color:var(--rule)] py-6 sm:grid-cols-2 [&>li]:!mt-0">
                {items.map(({paragraph, parsed}, index) => (
                    <li key={index} {...sayInstead(paragraph)} className="flex list-none flex-col gap-1.5 pl-0">
                        <p className="font-display text-[11px] font-bold uppercase tracking-[0.14em] text-[color:var(--lime)]">
                            {parsed!.label}
                        </p>
                        <p className="text-[15px] leading-relaxed text-[color:var(--text-200)]">
                            {renderTextWithLinks(parsed!.body, links)}
                        </p>
                    </li>
                ))}
            </ul>
        );
    }

    return items.map(({paragraph, parsed}, index) => {
        if (parsed) {
            return (
                <div key={index} {...sayInstead(paragraph)} className="my-6 border-l-2 border-[color:var(--rule-strong)] pl-5">
                    <p className="font-display text-[11px] font-bold uppercase tracking-[0.14em] text-[color:var(--lime)]">
                        {parsed.label}
                    </p>
                    <p className="mt-1.5 text-[15px] leading-relaxed text-[color:var(--text-200)]">
                        {renderTextWithLinks(parsed.body, links)}
                    </p>
                </div>
            );
        }

        return <p key={index} {...SAY}>{renderTextWithLinks(paragraph, links)}</p>;
    });
}

function renderCodeBlocks(codeBlocks: NonNullable<ReturnType<typeof getBlogPost>>["sections"][number]["codeBlocks"]) {
    if (!codeBlocks?.length) return null;

    return (
        <div className="space-y-4">
            {codeBlocks.map((block, index) => block.render && canRenderCodeBlock(block.language) ? (
                <figure key={`${block.language ?? "html"}-${index}`} className="overflow-hidden  border border-line-300 bg-white">
                    <RenderedCodeFrame title={block.caption || `Embedded content ${index + 1}`} documentHtml={getRenderedCodeDocument(block)} minHeight={320} />
                    {block.caption ? <figcaption className="border-t border-line-300 bg-surface-900 px-4 py-3 text-xs text-ink-400">{block.caption}</figcaption> : null}
                </figure>
            ) : (
                <figure key={`${block.language ?? "text"}-${index}`} className="overflow-hidden  border border-line-300 bg-[#080d0a]">
                    <div className="flex items-center justify-between border-b border-line-300 px-4 py-2 text-[11px] font-bold uppercase tracking-[0.16em] text-ink-400">
                        <span>{block.language || "Text"}</span>
                        <span>Code</span>
                    </div>
                    <pre className="max-w-full overflow-x-auto p-4 text-sm leading-6 text-primary-100"><code>{block.code}</code></pre>
                    {block.caption ? <figcaption className="border-t border-line-300 px-4 py-3 text-xs text-ink-400">{block.caption}</figcaption> : null}
                </figure>
            ))}
        </div>
    );
}

function renderSectionCards(cards: NonNullable<ReturnType<typeof getBlogPost>>["sections"][number]["cards"]) {
    if (!cards || cards.length === 0) {
        return null;
    }

    return (
        <ul className="editorial-plain-list my-8 grid grid-cols-1 gap-x-8 gap-y-6 border-t border-[color:var(--rule)] pt-6 sm:grid-cols-2 [&>li]:flex [&>li]:flex-col [&>li]:gap-2 [&_p:last-child]:text-[15px] [&_p:last-child]:leading-relaxed [&_p:last-child]:text-[color:var(--text-200)]">
            {cards.map((card, index) => (
                <li key={index}>
                    {card.image && (
                        <div className="relative mb-1 w-full overflow-hidden rounded-sm bg-[color:var(--paper-850)]" style={{aspectRatio: "3 / 2"}}>
                            <Image
                                src={card.image.src}
                                alt={card.image.alt}
                                fill
                                loading="lazy"
                                sizes="(min-width: 640px) 22rem, 100vw"
                                className="object-cover"
                            />
                        </div>
                    )}
                    {card.image?.caption ? (
                        <p className="-mt-1 text-[11px] leading-snug text-[color:var(--text-400)]">{card.image.caption}</p>
                    ) : null}
                    <p {...SAY} className="font-display text-[11px] font-bold uppercase tracking-[0.14em] text-[color:var(--lime)]">
                        {card.label}
                    </p>
                    <p {...SAY}>{renderTextWithLinks(card.body, card.links || [])}</p>
                </li>
            ))}
        </ul>
    );
}

function renderSectionTable(table: NonNullable<ReturnType<typeof getBlogPost>>["sections"][number]["table"]) {
    if (!table || table.columns.length === 0 || table.rows.length === 0) {
        return null;
    }

    return (
        <div className="span-wide my-10 md:my-12">
            <div className="overflow-x-auto">
                {/* (The cells take their look from the article's own table styles, globals.css.) */}
                <table className="w-full min-w-[520px] border-collapse text-left [&_td]:leading-relaxed [&_tbody_th]:tracking-normal">
                    <thead>
                        <tr>{table.columns.map((column) => <th key={column} scope="col">{column}</th>)}</tr>
                    </thead>
                    <tbody {...SAY_CELLS}>
                        {table.rows.map((row, rowIndex) => (
                            <tr key={rowIndex}>
                                {row.cells.map((cell, cellIndex) => cellIndex === 0
                                    ? <th key={cellIndex} scope="row">{cell}</th>
                                    : <td key={cellIndex}>{cell}</td>)}
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>
        </div>
    );
}

function renderTextWithLinks(text: string, links: BlogLink[]) {
    if (links.length === 0) {
        return text;
    }

    const uniqueLinks = Array.from(
        new Map(
            links.map((link) => [link.text.toLowerCase(), link])
        ).values()
    ).sort((left, right) => right.text.length - left.text.length);
    const linkMap = new Map(uniqueLinks.map((link) => [link.text.toLowerCase(), link]));
    const pattern = uniqueLinks
        .map((link) => link.text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))
        .join("|");
    const matcher = new RegExp(`\\b(${pattern})\\b`, "gi");
    const parts: ReactNode[] = [];
    const linkedSlugs = new Set<string>();
    let cursor = 0;

    for (const match of Array.from(text.matchAll(matcher))) {
        const matchText = match[0];
        const index = match.index;

        if (index === undefined) {
            continue;
        }

        const link = linkMap.get(matchText.toLowerCase());

        if (!link) {
            continue;
        }

        if (index > cursor) {
            parts.push(text.slice(cursor, index));
        }

        const linkedSlug = originalAnimalSlug(link.slug);

        if (linkedSlugs.has(linkedSlug)) {
            parts.push(matchText);
        } else {
            parts.push(
                <EarnContentLink key={index} href={resolveBlogLinkHref(link)} source="blog" className="hover:text-primary-100">
                    {matchText}
                </EarnContentLink>
            );
            linkedSlugs.add(linkedSlug);
        }

        cursor = index + matchText.length;
    }

    if (cursor < text.length) {
        parts.push(text.slice(cursor));
    }

    return parts;
}

export async function generateMetadata({params}: BlogPostPageProps): Promise<Metadata> {
    const {locale, slug} = params;
    const post = await getManagedBlogPost(slug);

    if (!post) {
        return {};
    }

    return buildContentMetadata({
        locale,
        pathname: `/blog/${post.slug}`,
        title: post.title,
        description: post.description,
        keywords: [...post.searchIntents, ...post.tags],
        featuredImage: post.featuredImage,
        publishedAt: post.publishedAt,
        updatedAt: post.updatedAt,
        tags: post.tags,
        canonicalUrl: post.canonicalUrl
    });
}

export default async function BlogPostPage({params}: BlogPostPageProps) {
    const {locale, slug} = params;
    const t = await getScopedTranslator(locale, "blog");
    const post = await getManagedBlogPost(slug);

    if (!post) {
        notFound();
    }

    // The short video is English: only the English article carries it.
    const video = locale === "en" ? await getPublishedContentVideo(post.slug) : null;
    const matchupGuide = getArticleMatchupGuide(post.slug);
    const relatedPosts = getRelatedBlogPosts(post.slug, 3);
    const relatedChallenges = getRelatedChallengesForBlogPost(post.slug, 4);
    const relatedAnswerPages = getAnswerPagesForIntents(post.searchIntents, 3);
    const mentionedSpeciesLinks = animalsWithPages(getMentionedSpeciesSlugs(post));
    const systemsItems = getSystemsIntelligenceEntriesForSpeciesSlugs(post.systemsSpeciesSlugs || [])
        .flatMap(({slug: speciesSlug, entry}) => {
            const species = getSpeciesBySlug(speciesSlug);

            return [{
                slug: speciesSlug,
                name: species?.name || formatSpeciesSlugName(speciesSlug),
                href: species ? `/animals/${originalAnimalSlug(species.slug)}` : undefined,
                entry
            }];
        });
    const ctaSupportItems = [
        t("ctaSupportOne"),
        t("ctaSupportTwo"),
        t("ctaSupportThree")
    ];

    const postUrl = post.canonicalUrl || getAbsoluteUrl(locale, `/blog/${post.slug}`);
    const schema = {
        "@context": "https://schema.org",
        "@type": "BlogPosting",
        headline: post.title,
        description: post.description,
        datePublished: post.publishedAt,
        dateModified: post.updatedAt || post.publishedAt,
        inLanguage: locale,
        url: postUrl,
        mainEntityOfPage: {
            "@type": "WebPage",
            "@id": postUrl
        },
        image: getAbsoluteAssetUrl(post.featuredImage.src),
        articleSection: post.tags,
        keywords: post.searchIntents.join(", "),
        author: post.author ? {"@type": "Person", name: post.author} : {"@type": "Organization", name: "AnimalDex"},
        publisher: {
            "@type": "Organization",
            name: "AnimalDex",
            logo: {
                "@type": "ImageObject",
                url: getAbsoluteAssetUrl("/images/logo.webp")
            }
        },
        ...(post.originalPublicationUrl ? {isBasedOn: post.originalPublicationUrl} : {})
    };
    const faqSchema = post.faq && post.faq.length > 0 ? {
        "@context": "https://schema.org",
        "@type": "FAQPage",
        mainEntity: post.faq.map((item) => ({
            "@type": "Question",
            name: item.question,
            acceptedAnswer: {
                "@type": "Answer",
                text: item.answer
            }
        }))
    } : null;
    const breadcrumbSchema = {
        "@context": "https://schema.org",
        "@type": "BreadcrumbList",
        itemListElement: [
            {
                "@type": "ListItem",
                position: 1,
                name: "AnimalDex",
                item: getAbsoluteUrl(locale, "/")
            },
            {
                "@type": "ListItem",
                position: 2,
                name: "Blog",
                item: getAbsoluteUrl(locale, "/blog")
            },
            {
                "@type": "ListItem",
                position: 3,
                name: post.title,
                item: postUrl
            }
        ]
    };
    const videoSchema = video ? {
        "@context": "https://schema.org",
        "@type": "VideoObject",
        name: video.title || post.title,
        description: video.hookText ? `${video.hookText}. ${post.description}` : post.description,
        thumbnailUrl: video.posterUrl ?? getAbsoluteAssetUrl(post.featuredImage.src),
        uploadDate: video.publishedAt,
        contentUrl: video.videoUrl,
        inLanguage: "en",
        ...(video.durationSeconds ? {duration: `PT${Math.round(video.durationSeconds)}S`} : {}),
        isPartOf: {"@id": postUrl},
        publisher: {"@type": "Organization", name: "AnimalDex", logo: {"@type": "ImageObject", url: getAbsoluteAssetUrl("/images/logo.webp")}}
    } : null;
    const schemas = [schema, faqSchema, videoSchema, breadcrumbSchema].filter((entry) => entry !== null);
    const videoChapters = (video?.timeline ?? [])
        // The hook's line is the module's headline already.
        .filter((entry) => entry.kind === "scene" && entry.overlay)
        .slice(0, 6)
        .map((entry) => ({start: entry.start, label: entry.overlay}));
    const tableOfContentsTitles = post.tableOfContents && post.tableOfContents.length > 0
        ? post.tableOfContents
        : post.sections.filter((section) => section.html === undefined).map((section) => section.title);
    // (A saved list can name a part that the article has lost since: a link to it would lead nowhere.)
    const partIds = new Set(post.sections.flatMap((section) => [section, ...section.subsections ?? []]).map(({title}) => toAnchorId(title)));
    const tocItems = tableOfContentsTitles.map((title) => ({id: toAnchorId(title), title})).filter(({id}) => partIds.has(id));
    // A short article gets no rail, and therefore no reserved column for one.
    const showsTocRail = tocItems.length >= MINIMUM_TOC_SECTIONS;

    return (
        <article className="editorial w-full bg-[color:var(--paper-950)] pb-4">
            {/* Renders nothing: it tells the site-wide assistant what this page
                is about. Any species the article mentions leads the candidate
                list, and the question is free to move elsewhere. */}
            <AskSubjectBridge
                slug={mentionedSpeciesLinks[0]?.slug ?? null}
                name={mentionedSpeciesLinks[0]?.name ?? null}
                title={post.title}
                summary={post.description}
            />
            <script type="application/ld+json" dangerouslySetInnerHTML={{__html: JSON.stringify(schemas)}} />

            {post.headerHtml ? (
                <div className="editorial-grid pt-10">
                    {/* The visible headline sits in a frame of its own, which search engines and AI readers do not open. */}
                    <h1 className="sr-only">{post.title}</h1>
                    <div className="span-wide">
                        <RenderedCodeFrame title="Article header" documentHtml={getRenderedCodeDocument({language: "html+css+js", code: post.headerHtml})} minHeight={240} />
                    </div>
                </div>
            ) : (
                <ArticleHero
                    title={post.title}
                    description={post.description}
                    image={post.featuredImage}
                    tags={post.tags}
                    author={post.author}
                    published={describeDate(locale, t("published"), post.publishedAt)}
                    updated={post.updatedAt ? describeDate(locale, t("updated"), post.updatedAt) : undefined}
                    readingLabel={`${post.readingMinutes} ${t("minutes")}`}
                    backLabel={t("back")}
                    originalPublication={post.originalPublicationUrl ? {
                        href: post.originalPublicationUrl,
                        label: post.originalPublicationLabel ?? "AnimalDex’s Substack"
                    } : null}
                />
            )}

            {/* Body: reading column with a contextual rail beside it on wide
                screens. The rail is outside the prose grid so figures inside can
                still break the measure without fighting it for space. */}
            <div className="mx-auto flex w-full max-w-[84rem] justify-center gap-0 px-0 xl:gap-12">
                <div className="min-w-0 flex-1">
                    {video ? (
                        <div className="editorial-grid mt-8 md:mt-12">
                            <div className="span-wide">
                                <ArticleVideoBrief
                                    videoUrl={video.videoUrl}
                                    posterUrl={video.posterUrl}
                                    durationSeconds={video.durationSeconds}
                                    headline={video.hookText || video.title || post.title}
                                    chapters={videoChapters}
                                />
                            </div>
                        </div>
                    ) : null}
                    <div className="editorial-grid">
                        <div className="mt-8 flex flex-col md:mt-10">
                            <BlogListenControl locale={locale} text={isReadFromPage(post) ? undefined : buildNarrationText(post)} />
                            <ArticleTocInline items={tocItems} label={t("contentsLabel")} />
                        </div>
                    </div>

                    {matchupGuide ? (
                        <div className="mx-auto mt-10 w-full max-w-[72rem] px-4 md:mt-14 md:px-8">
                            <MatchupGuideSections guide={matchupGuide} />
                        </div>
                    ) : null}
                    <ArticleBeliefs slug={post.slug} locale={locale} />

                    <div className="editorial-grid editorial-prose mt-10 md:mt-14">
                        {post.sections.map((section, sectionIndex) => {
                            if (section.html !== undefined) {
                                return (
                                    // The frame is transparent and defaults its text to white, so the backdrop must stay dark.
                                    <section key={sectionIndex} id={toAnchorId(section.title) || undefined} className="span-wide my-10 scroll-mt-28 overflow-hidden rounded-sm bg-[color:var(--paper-950)]">
                                        <RenderedCodeFrame title={section.title || "Custom page section"} documentHtml={getRenderedCodeDocument({language: "html+css+js", code: section.html})} minHeight={320} />
                                        <HtmlPartWords title={section.title} html={section.html} />
                                    </section>
                                );
                            }

                            const sectionTextLinks = [
                                ...buildSpeciesTextLinks([
                                    ...getMentionedSpeciesSlugs(post),
                                    ...(section.speciesSlugs || [])
                                ]),
                                ...(section.inlineLinks || [])
                            ];
                            const sectionSpecies = animalsWithPages(section.speciesSlugs || []);
                            const isAnswerSection = Boolean(section.kicker?.toLowerCase().includes("answer"));
                            const leadParagraph = isAnswerSection ? section.paragraphs[0] : undefined;
                            const bodyParagraphs = isAnswerSection ? section.paragraphs.slice(1) : section.paragraphs;

                            return (
                                <Fragment key={sectionIndex}>
                                    <div id={toAnchorId(section.title)} className="scroll-mt-28">
                                        {section.kicker && !isAnswerSection ? (
                                            <p className="mb-3 font-display text-[11px] font-bold uppercase tracking-[0.16em] text-[color:var(--lime)]">
                                                {section.kicker}
                                            </p>
                                        ) : null}
                                        {(section.headingLevel ?? 2) === 3
                                            ? <h3 {...SAY}>{section.title}</h3>
                                            : <h2 {...SAY}>{section.title}</h2>}
                                    </div>

                                    {leadParagraph ? (
                                        <div data-speakable="true" className="border-l-2 border-[rgba(167,244,50,0.5)] pl-5 md:pl-6">
                                            {section.kicker ? (
                                                <p className="mb-2 font-display text-[11px] font-bold uppercase tracking-[0.14em] text-[color:var(--lime)]">
                                                    {section.kicker}
                                                </p>
                                            ) : null}
                                            <p {...SAY} className="text-[1.0625rem] leading-relaxed text-[color:var(--text-100)] md:text-xl">
                                                {renderTextWithLinks(leadParagraph, sectionTextLinks)}
                                            </p>
                                        </div>
                                    ) : null}

                                    {bodyParagraphs.length > 0 ? renderSectionParagraphs(bodyParagraphs, sectionTextLinks) : null}
                                    {section.cards ? renderSectionCards(section.cards) : null}
                                    {section.table ? renderSectionTable(section.table) : null}
                                    {section.pullQuote ? renderPullQuote(section.pullQuote) : null}
                                    {renderCodeBlocks(section.codeBlocks)}
                                    {section.media ? renderSectionMedia(section.media) : null}
                                    {section.blocks ? <ArticleBlocks blocks={section.blocks} /> : null}

                                    {section.subsections ? section.subsections.map((subsection, subsectionIndex) => (
                                        <Fragment key={subsectionIndex}>
                                            <h3 {...SAY} id={toAnchorId(subsection.title)} className="scroll-mt-28">{subsection.title}</h3>
                                            {subsection.media ? renderSectionMedia(subsection.media) : null}
                                            {renderSectionParagraphs(subsection.paragraphs, sectionTextLinks)}
                                            {subsection.pullQuote ? renderPullQuote(subsection.pullQuote) : null}
                                            {subsection.sources?.length ? (
                                                <div className="!-mt-4 flex flex-wrap gap-x-3 text-sm leading-6 text-ink-300">
                                                    <span>Source:</span>
                                                    <SourceLinks sources={subsection.sources} />
                                                </div>
                                            ) : null}
                                        </Fragment>
                                    )) : null}

                                    {section.inlineLinks && section.inlineLinks.length > 0 ? (
                                        <p className="flex flex-wrap gap-x-5 gap-y-2 text-[14px]">
                                            {section.inlineLinks.map((link, linkIndex) => (
                                                <EarnContentLink
                                                    key={linkIndex}
                                                    href={resolveBlogLinkHref(link)}
                                                    source="blog"
                                                    className="font-semibold"
                                                >
                                                    {link.text}
                                                </EarnContentLink>
                                            ))}
                                        </p>
                                    ) : null}

                                    {sectionSpecies.length > 0 ? (
                                        <p className="flex flex-wrap items-center gap-x-4 gap-y-2 text-[13px]">
                                            {sectionSpecies.map((species) => <Link key={species.slug} href={species.href}>{species.name}</Link>)}
                                        </p>
                                    ) : null}
                                </Fragment>
                            );
                        })}
                    </div>

                    <div className="editorial-grid">
                        <div className="span-wide">
                            <SystemsIntelligenceSection
                                items={systemsItems}
                                labels={{
                                    title: t("systemsIntelligenceTitle"),
                                    description: t("systemsIntelligenceDescription"),
                                    systemRole: t("systemRoleLabel"),
                                    specializedHardware: t("specializedHardwareLabel"),
                                    systemsScript: t("systemsScriptLabel"),
                                    strategicInsight: t("strategicInsightLabel"),
                                    readSpeciesGuide: t("readSpeciesGuide")
                                }}
                            />
                        </div>
                    </div>

                    {post.faq && post.faq.length > 0 ? (
                        <section className="editorial-grid mt-16 md:mt-24">
                            <div className="flex flex-col gap-6">
                                <EditorialSectionHeading title={t("faqTitle")} description={t("faqDescription")} />
                                <dl {...SAY_FAQ} className={faqLook}>
                                    {post.faq.map((item, index) => (
                                        <div key={index}>
                                            <dt {...SAY}>{item.question}</dt>
                                            <dd {...SAY}>{item.answer}</dd>
                                        </div>
                                    ))}
                                </dl>
                            </div>
                        </section>
                    ) : null}

                    {mentionedSpeciesLinks.length > 0 ? (
                        <section className="editorial-grid mt-16 md:mt-20">
                            <div className="flex flex-col gap-5">
                                <EditorialSectionHeading title={t("animalsMentionedTitle")} description={t("animalsMentionedDescription")} />
                                <p className={mentionedLook}>
                                    {mentionedSpeciesLinks.map((species) => <Link key={species.slug} href={species.href}>{species.name}</Link>)}
                                </p>
                            </div>
                        </section>
                    ) : null}

                    {post.sources && post.sources.length > 0 ? (
                        <section className="editorial-grid mt-16 md:mt-20">
                            <div className="flex flex-col gap-5">
                                <EditorialSectionHeading title="Sources and further reading" />
                                <ul className={sourcesLook}>
                                    {post.sources.map((source, index) => (
                                        <li key={index}>
                                            <a href={source.href} target="_blank" rel="noopener noreferrer">
                                                {source.label}
                                                <span aria-hidden="true">↗</span>
                                            </a>
                                        </li>
                                    ))}
                                </ul>
                            </div>
                        </section>
                    ) : null}
                </div>

                {showsTocRail ? (
                    <aside className="hidden w-[14rem] shrink-0 pt-14 xl:block">
                        <ArticleTocRail items={tocItems} label={t("contentsLabel")} />
                    </aside>
                ) : null}
            </div>

            {relatedAnswerPages.length > 0 ? (
                <section className="editorial-grid mt-16 md:mt-24">
                    <div className="span-wide flex flex-col gap-6">
                        <EditorialSectionHeading title={t("answerPagesTitle")} description={t("answerPagesDescription")} />
                        <EditorialRows
                            className="grid grid-cols-1 gap-x-8 gap-y-2 md:grid-cols-2"
                            items={relatedAnswerPages.map((page) => ({href: `/${page.slug}`, title: page.shortTitle, description: page.metaDescription}))}
                        />
                    </div>
                </section>
            ) : null}

            {relatedChallenges.length > 0 ? (
                <section className="editorial-grid mt-16 md:mt-20">
                    <div className="span-wide flex flex-col gap-6">
                        <EditorialSectionHeading title={t("relatedChallengesTitle")} description={t("relatedChallengesDescription")} />
                        <EditorialRows
                            className="grid grid-cols-1 gap-x-8 gap-y-2 md:grid-cols-2"
                            items={relatedChallenges.map((challenge) => ({href: `/comparisons/${challenge.slug}`, title: challenge.title, description: challenge.quickVerdict}))}
                        />
                    </div>
                </section>
            ) : null}

            <ArticleAppCta
                title={t("ctaTitle")}
                description={t("ctaDescription")}
                supportItems={ctaSupportItems}
            />

            {relatedPosts.length > 0 ? (
                <section className="editorial-grid">
                    <div className="span-wide flex flex-col gap-8 border-t border-[color:var(--rule)] pt-10">
                        <EditorialSectionHeading title={t("relatedTitle")} />
                        {/* One lead recommendation, then the rest: a plain
                            three-up of identical cards is what made this read
                            as placeholders. */}
                        <div className="grid grid-cols-1 gap-10 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)] lg:gap-12">
                            <EditorialCard
                                href={`/blog/${relatedPosts[0].slug}`}
                                title={relatedPosts[0].title}
                                description={relatedPosts[0].description}
                                kicker={relatedPosts[0].tags?.[0]}
                                meta={`${relatedPosts[0].readingMinutes} ${t("minutes")}`}
                                image={relatedPosts[0].featuredImage}
                            />
                            {relatedPosts.length > 1 ? (
                                <EditorialRows
                                    className="flex flex-col"
                                    items={relatedPosts.slice(1).map((relatedPost) => ({
                                        href: `/blog/${relatedPost.slug}`,
                                        title: relatedPost.title,
                                        description: relatedPost.description,
                                        meta: `${relatedPost.readingMinutes} ${t("minutes")}`,
                                        image: relatedPost.featuredImage
                                    }))}
                                />
                            ) : null}
                        </div>
                    </div>
                </section>
            ) : null}
        </article>
    );
}
