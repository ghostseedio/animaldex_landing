import {loadLocaleMessages} from "@/loaders/locale";
import {arkWeekWordsOf} from "@/lib/ark-week/words";
import {loadArkWeek} from "@/lib/ark-week/on";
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
import ArticleLesson from "@/app/[locale]/(composited)/blog/_components/article-lesson";
import {buildNarrationText, isReadFromPage, SAY, SAY_CELLS, SAY_FAQ, sayInstead} from "@/app/[locale]/(composited)/blog/_components/article-narration";
import PostTiles from "@/app/[locale]/(composited)/blog/_components/editorial-card";
import GuideRows from "@/app/[locale]/(composited)/locations/_components/guide-rows";
import {SourceLinks} from "@/app/[locale]/(composited)/_components/sourced-blocks";
import SystemsIntelligenceSection from "@/app/[locale]/(composited)/_components/systems-intelligence-section";
import {getAnswerPagesForIntents} from "@/data/answer-pages";
import {BlogMediaBlock, ContentImage} from "@/data/content-schema";
import {BlogLink, getBlogPost, getMentionedSpeciesSlugs, getRelatedBlogPosts, getRelatedChallengesForBlogPost} from "@/data/blog";
import type {BlogSubsection} from "@/data/blog/types";
import {getSpeciesBySlug} from "@/data/species";
import {getSystemsIntelligenceEntriesForSpeciesSlugs} from "@/data/species-systems-intelligence";
import {lessonForArticle} from "@/data/symbolism-articles";
import {buildContentMetadata} from "@/lib/content-metadata";
import {originalAddress, originalAnimalSlug} from "@/lib/same-animal-pages";
import {getAbsoluteAssetUrl, getAbsoluteUrl} from "@/lib/site";
import {getScopedTranslator} from "@/loaders/translation";
import BlogListenControl from "@/app/[locale]/(composited)/blog/_components/blog-listen-control";
import {getManagedBlogPost} from "@/lib/admin-content";
import {readEmbedSpec} from "@/lib/blog-generator/embeds";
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

// The words of an article: the text at most 44rem wide, a picture or a table (`wide`) as wide as the screen has room for.
// The titles have the site's own size, and the room between two parts stands over the title with its small line.
const bodyLook = [
    "editorial-prose [&>:not(.wide)]:max-w-[44rem]",
    "[&_h2]:!mt-0 [&_h2]:!text-[length:clamp(1.75rem,1.4rem+1.4vw,2.375rem)] [&_h2]:!leading-[1.08] [&_h3]:!mt-0 [&_h3]:!text-[length:clamp(1.375rem,1.25rem+0.5vw,1.625rem)]",
    "[&>div[id]:not(:first-child)]:!mt-14 md:[&>div[id]:not(:first-child)]:!mt-[4.5rem] [&>h3:not(:first-child)]:!mt-10 [&>div[id]+*]:!mt-4 [&_li+li]:!mt-0"
].join(" ");
// A part made by hand brings its words without a margin. In the dark theme its panel is the page's own colour and nobody sees an edge; in
// the light theme the words need room to it. (The generator's cards bring their own.)
const ROOM_IN_PANEL = "light:px-4 light:py-3 sm:light:px-6 sm:light:py-4";
// Links to go on with, as chips a finger can hit; said once on their list and not on every link.
const chipLinks = "flex flex-wrap gap-2 text-sm font-semibold [&>a:hover]:bg-white/[0.14] [&>a]:inline-flex [&>a]:min-h-10 [&>a]:items-center [&>a]:rounded-tag [&>a]:bg-white/[0.08] [&>a]:px-3 [&>a]:!text-ink-100 [&>a]:!no-underline";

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
            <figure className="wide mb-8 md:mb-10">
                {media.title && <p className="label mb-2">{media.title}</p>}
                <iframe
                    src={media.embedUrl}
                    title={media.title || "AnimalDex video"}
                    loading="lazy"
                    className="aspect-video w-full rounded-control bg-white/[0.06]"
                    allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                    allowFullScreen
                />
                {(media.caption || media.watchUrl) && (
                    <figcaption className="editorial-caption mt-2 max-w-[44rem]">
                        {media.caption}
                        {media.watchUrl && (
                            <>
                                {" "}
                                <a href={media.watchUrl} target="_blank" rel="noopener noreferrer">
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
        <div className="wide">
            {media.title && <p className="label mb-2">{media.title}</p>}
            {renderImageGallery(media.images)}
        </div>
    );
}

function renderPullQuote(quote: string) {
    return <blockquote><p>{quote}</p></blockquote>;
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

/** Where a link leads: the same for "/animals/fox" and for that page's full address. */
function targetOf(link: BlogLink) {
    return resolveBlogLinkHref(link).replace(/^https:\/\/animaldex\.app(?=\/)/, "");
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
function renderSectionParagraphs(paragraphs: string[], links: BlogLink[], linked: Set<string>) {
    const items = paragraphs
        .map((paragraph) => ({
            paragraph,
            parsed: parseLabelledParagraph(paragraph)
        }));

    if (items.every((item) => item.parsed)) {
        return (
            <ul className={cardList}>
                {items.map(({paragraph, parsed}, index) => (
                    <li key={index} {...sayInstead(paragraph)}>
                        <p>{parsed!.label}</p>
                        <p>{renderTextWithLinks(parsed!.body, links, linked)}</p>
                    </li>
                ))}
            </ul>
        );
    }

    return items.map(({paragraph, parsed}, index) => {
        if (parsed) {
            return (
                <div key={index} {...sayInstead(paragraph)}>
                    <p className="font-semibold text-white">{parsed.label}</p>
                    <p>{renderTextWithLinks(parsed.body, links, linked)}</p>
                </div>
            );
        }

        return <p key={index} {...SAY}>{renderTextWithLinks(paragraph, links, linked)}</p>;
    });
}

/** Parts made of named lines only ("Human problem: …") stand folded, one under the other: the reader opens the ones they came for. */
function renderSubsections(subsections: BlogSubsection[], links: BlogLink[], linked: Set<string>) {
    const parts = subsections.map((subsection, index) => ({
        key: index,
        title: <h3 {...SAY} id={toAnchorId(subsection.title)} className="scroll-mt-24">{subsection.title}</h3>,
        body: (
            <>
                {subsection.media ? renderSectionMedia(subsection.media) : null}
                {renderSectionParagraphs(subsection.paragraphs, links, linked)}
                {subsection.pullQuote ? renderPullQuote(subsection.pullQuote) : null}
                {subsection.sources?.length ? (
                    <div className="!mt-3 flex flex-wrap gap-x-3 text-sm leading-6 text-ink-300">
                        <span>Source:</span>
                        <SourceLinks sources={subsection.sources} />
                    </div>
                ) : null}
            </>
        )
    }));
    const folded = subsections.every(({paragraphs}) => paragraphs.length > 0 && paragraphs.every((paragraph) => LABELLED.test(paragraph)));

    return folded ? (
        <div className="border-t border-white/10 [&_summary_h3]:!text-[1.0625rem]">
            {parts.map(({key, title, body}) => (
                <details key={key} className="fold">
                    <summary>{title}</summary>
                    <div>{body}</div>
                </details>
            ))}
        </div>
    ) : parts.map(({key, title, body}) => <Fragment key={key}>{title}{body}</Fragment>);
}

function renderCodeBlocks(codeBlocks: NonNullable<ReturnType<typeof getBlogPost>>["sections"][number]["codeBlocks"]) {
    if (!codeBlocks?.length) return null;

    return (
        <div className="space-y-4">
            {codeBlocks.map((block, index) => block.render && canRenderCodeBlock(block.language) ? (
                <figure key={`${block.language ?? "html"}-${index}`} className="overflow-hidden rounded-control bg-white">
                    <RenderedCodeFrame title={block.caption || `Embedded content ${index + 1}`} documentHtml={getRenderedCodeDocument(block)} minHeight={320} />
                    {block.caption ? <figcaption className="editorial-caption bg-canvas-950 pt-2">{block.caption}</figcaption> : null}
                </figure>
            ) : (
                <figure key={`${block.language ?? "text"}-${index}`} className="box">
                    <div className="label-sm mb-2 flex items-center justify-between">
                        <span>{block.language || "Text"}</span>
                        <span>Code</span>
                    </div>
                    <pre tabIndex={0} className="max-w-full overflow-x-auto text-sm leading-6 text-ink-100"><code>{block.code}</code></pre>
                    {block.caption ? <figcaption className="editorial-caption mt-2">{block.caption}</figcaption> : null}
                </figure>
            ))}
        </div>
    );
}

/** A name and a few lines each, two beside each other where there is room. */
const cardList = "editorial-plain-list grid gap-x-8 gap-y-5 sm:grid-cols-2 [&>li>p]:text-base [&>li>p]:leading-7 [&>li>p:not(:last-child)]:font-semibold [&>li>p:not(:last-child)]:leading-snug [&>li>p:not(:last-child)]:text-white";

function renderSectionCards(cards: NonNullable<ReturnType<typeof getBlogPost>>["sections"][number]["cards"]) {
    if (!cards || cards.length === 0) {
        return null;
    }

    return (
        <ul className={cards.some((card) => card.image) ? `${cardList} grid-cols-2 !gap-x-4` : cardList}>
            {cards.map((card, index) => (
                <li key={index}>
                    {card.image && (
                        <figure className="mb-2">
                            <div className="relative overflow-hidden rounded-control bg-white/[0.06]" style={{aspectRatio: "3 / 2"}}>
                                <Image src={card.image.src} alt={card.image.alt} fill loading="lazy" sizes="(min-width: 640px) 22rem, 50vw" className="object-cover" />
                            </div>
                            {card.image.caption ? <figcaption className="editorial-caption mt-1.5 !leading-5">{card.image.caption}</figcaption> : null}
                        </figure>
                    )}
                    <p {...SAY}>{card.label}</p>
                    <p {...SAY}>{renderTextWithLinks(card.body, card.links || [])}</p>
                </li>
            ))}
        </ul>
    );
}

/** A table scrolls inside its own box: two columns fit a phone, more get the room to be read and not a word a line. */
const tableRoom = (columns: number) => columns > 3 ? "min-w-[44rem]" : columns > 2 ? "min-w-[34rem]" : "";
const tableLook = "w-full text-left [&_tbody_th]:tracking-normal [&_td]:leading-relaxed [&_tr:last-child>*]:!border-b-0";

function renderSectionTable(title: string, table: NonNullable<ReturnType<typeof getBlogPost>>["sections"][number]["table"]) {
    if (!table || table.columns.length === 0 || table.rows.length === 0) {
        return null;
    }

    return (
        <div role="region" tabIndex={0} aria-label={title} className="wide overflow-x-auto">
            {/* (The cells take their look from the article's own table styles, globals.css.) */}
            <table className={`${tableLook} ${tableRoom(table.columns.length)}`}>
                <thead>
                    <tr>{table.columns.map((column) => column ? <th key={column} scope="col">{column}</th> : <td key="corner" />)}</tr>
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
    );
}

/** A text with its first mention of each link's name turned into that link. `linked` collects the pages it leads to. */
function renderTextWithLinks(text: string, links: BlogLink[], linked?: Set<string>) {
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
                <EarnContentLink key={index} href={resolveBlogLinkHref(link)} source="blog">
                    {matchText}
                </EarnContentLink>
            );
            linkedSlugs.add(linkedSlug);
            linked?.add(targetOf(link));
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

/** The articles of November 2026 that count what happened on the Ark of then. */
const OF_THE_ARK_BEFORE = new Set(["animal-simulation-vs-animal-simulator-games", "food-web-simulation-real-species", "animal-survival-rates-real-species"]);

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
    const articleLesson = locale === "en" ? await lessonForArticle(post.slug) : null;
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
        // (--text-400, the blog's faintest words, is too faint to read.)
        <article className="editorial page flex flex-col gap-10 md:gap-14">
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
                <div className={`theme-dark overflow-hidden rounded-control light:bg-canvas-950 ${ROOM_IN_PANEL}`}>
                    {/* The visible headline sits in a frame of its own, which search engines and AI readers do not open. */}
                    <h1 className="sr-only">{post.title}</h1>
                    <RenderedCodeFrame title="Article header" documentHtml={getRenderedCodeDocument({language: "html+css+js", code: post.headerHtml})} minHeight={240} />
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

            {/* The article, and what it holds beside it on a wide screen. */}
            <div className="lg:grid lg:grid-cols-[minmax(0,56rem)_14rem] lg:justify-between lg:gap-x-12">
                <div className="flex min-w-0 flex-col gap-10 md:gap-14">
                    {video ? (
                        <div className="[&>section]:mb-0">
                            <ArticleVideoBrief
                                videoUrl={video.videoUrl}
                                posterUrl={video.posterUrl}
                                durationSeconds={video.durationSeconds}
                                headline={video.hookText || video.title || post.title}
                                chapters={videoChapters}
                            />
                        </div>
                    ) : null}
                    <div className="max-w-[44rem]">
                        <BlogListenControl locale={locale} text={isReadFromPage(post) ? undefined : buildNarrationText(post)} />
                        <ArticleTocInline items={tocItems} label={t("contentsLabel")} />
                    </div>

                    {OF_THE_ARK_BEFORE.has(post.slug) && await loadArkWeek(86_400) ? (
                        <p className="max-w-[44rem] font-semibold leading-7 text-white" data-testid="article-ark-changed">
                            {arkWeekWordsOf((await loadLocaleMessages(locale)).arkWeek).articleNote} <Link href="/ark" className="link">AnimalDex Ark</Link>
                        </p>
                    ) : null}
                    {matchupGuide ? <MatchupGuideSections guide={matchupGuide} /> : null}
                    {articleLesson ? <ArticleLesson data={articleLesson} /> : null}
                    <ArticleBeliefs slug={post.slug} locale={locale} />

                    <div className={bodyLook}>
                        {post.sections.map((section, sectionIndex) => {
                            if (section.html !== undefined) {
                                return (
                                    // The frame is transparent and defaults its text to white, so the backdrop must stay dark.
                                    <section key={sectionIndex} id={toAnchorId(section.title) || undefined} className={`wide theme-dark mb-8 scroll-mt-28 overflow-hidden rounded-control bg-canvas-950 ${readEmbedSpec(section.html) ? "" : ROOM_IN_PANEL}`}>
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
                            // The pages the section's own sentences link: they are not listed once more under it.
                            const linked = new Set<string>();
                            // The small line over a title, where it does not say the title once more ("Quick answer").
                            const kicker = section.kicker && !section.title.toLowerCase().includes(section.kicker.toLowerCase()) ? section.kicker : null;

                            return (
                                <Fragment key={sectionIndex}>
                                    <div id={toAnchorId(section.title)} className="scroll-mt-24">
                                        {kicker ? <p className="label mb-1.5 first-letter:uppercase">{kicker}</p> : null}
                                        {(section.headingLevel ?? 2) === 3
                                            ? <h3 {...SAY}>{section.title}</h3>
                                            : <h2 {...SAY}>{section.title}</h2>}
                                    </div>

                                    {leadParagraph ? (
                                        <p {...SAY} data-speakable="true" className="text-lg leading-8 text-white md:text-xl md:leading-9">
                                            {renderTextWithLinks(leadParagraph, sectionTextLinks, linked)}
                                        </p>
                                    ) : null}

                                    {bodyParagraphs.length > 0 ? renderSectionParagraphs(bodyParagraphs, sectionTextLinks, linked) : null}
                                    {section.cards ? renderSectionCards(section.cards) : null}
                                    {section.table ? renderSectionTable(section.title, section.table) : null}
                                    {section.pullQuote ? renderPullQuote(section.pullQuote) : null}
                                    {renderCodeBlocks(section.codeBlocks)}
                                    {section.media ? renderSectionMedia(section.media) : null}
                                    {section.blocks ? <ArticleBlocks blocks={section.blocks} /> : null}

                                    {section.subsections ? renderSubsections(section.subsections, sectionTextLinks, linked) : null}

                                    {section.inlineLinks?.some((link) => !linked.has(targetOf(link))) ? (
                                        <p className="flex flex-wrap gap-x-5 text-base font-semibold leading-6 [&>a]:py-1.5">
                                            {section.inlineLinks.filter((link) => !linked.has(targetOf(link))).map((link, linkIndex) => (
                                                <EarnContentLink key={linkIndex} href={resolveBlogLinkHref(link)} source="blog">
                                                    {link.text}
                                                </EarnContentLink>
                                            ))}
                                        </p>
                                    ) : null}

                                    {sectionSpecies.some((species) => !linked.has(species.href)) ? (
                                        <p className={chipLinks}>
                                            {sectionSpecies.filter((species) => !linked.has(species.href)).map((species) => <Link key={species.slug} href={species.href}>{species.name}</Link>)}
                                        </p>
                                    ) : null}
                                </Fragment>
                            );
                        })}
                    </div>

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

                    {post.faq && post.faq.length > 0 ? (
                        <section className="max-w-3xl">
                            <h2 className="part-title">{t("faqTitle")}</h2>
                            <p className="part-intro">{t("faqDescription")}</p>
                            <div {...SAY_FAQ} className="mt-5 border-t border-white/10">
                                {post.faq.map((item, index) => (
                                    <details key={index} className="fold">
                                        <summary><h3 {...SAY}>{item.question}</h3></summary>
                                        <p {...SAY}>{item.answer}</p>
                                    </details>
                                ))}
                            </div>
                        </section>
                    ) : null}

                    {mentionedSpeciesLinks.length > 0 ? (
                        <section className="max-w-3xl">
                            <h2 className="part-title">{t("animalsMentionedTitle")}</h2>
                            <p className="part-intro">{t("animalsMentionedDescription")}</p>
                            <p className={`mt-5 ${chipLinks}`}>
                                {mentionedSpeciesLinks.map((species) => <Link key={species.slug} href={species.href}>{species.name}</Link>)}
                            </p>
                        </section>
                    ) : null}

                    {post.sources && post.sources.length > 0 ? (
                        <section className="max-w-3xl">
                            <h2 className="part-title">Sources and further reading</h2>
                            <ul className="rows mt-5 text-base leading-6 text-ink-200">
                                {post.sources.map((source, index) => (
                                    <li key={index}>
                                        <a href={source.href} target="_blank" rel="noopener noreferrer" className="row">{source.label}</a>
                                    </li>
                                ))}
                            </ul>
                        </section>
                    ) : null}
                </div>

                {showsTocRail ? (
                    <div className="hidden lg:block">
                        <ArticleTocRail items={tocItems} label={t("contentsLabel")} />
                    </div>
                ) : null}
            </div>

            {relatedAnswerPages.length || relatedChallenges.length ? (
                <div className="grid gap-x-12 gap-y-10 lg:grid-cols-2 [&_.row_p]:line-clamp-2">
                    <GuideRows
                        title={t("answerPagesTitle")}
                        intro={t("answerPagesDescription")}
                        rows={relatedAnswerPages.map((page) => ({href: `/${page.slug}`, title: page.shortTitle, note: page.metaDescription}))}
                    />
                    <GuideRows
                        title={t("relatedChallengesTitle")}
                        intro={t("relatedChallengesDescription")}
                        rows={relatedChallenges.map((challenge) => ({href: `/comparisons/${challenge.slug}`, title: challenge.title, note: challenge.quickVerdict}))}
                    />
                </div>
            ) : null}

            <ArticleAppCta
                title={t("ctaTitle")}
                description={t("ctaDescription")}
                supportItems={ctaSupportItems}
            />

            {relatedPosts.length > 0 ? (
                <section>
                    <h2 className="part-title">{t("relatedTitle")}</h2>
                    {/* (The first one is the largest on a phone.) */}
                    <PostTiles
                        className="mt-5 max-w-[56rem] [&>li:first-child]:col-span-2 md:[&>li:first-child]:col-span-1"
                        posts={relatedPosts.map((related) => ({
                            slug: related.slug,
                            title: related.title,
                            description: related.description,
                            image: related.featuredImage,
                            note: <>{related.tags?.[0] ? `${related.tags[0]} · ` : null}<span>{related.readingMinutes} {t("minutes")}</span></>
                        }))}
                    />
                </section>
            ) : null}
        </article>
    );
}
