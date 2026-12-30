import type {Metadata} from "next";
import Image from "next/image";
import {notFound} from "next/navigation";
import Link from "@/app/[locale]/_components/link";
import ArticleAppCta from "@/app/[locale]/(composited)/blog/_components/article-app-cta";
import {hasImage} from "@/app/[locale]/(composited)/blog/_components/article-media";
import PostTiles, {PostPicture} from "@/app/[locale]/(composited)/blog/_components/editorial-card";
import {getAnswerPageImage, linkableAnswerPages} from "@/data/answer-pages";
import {blogPagination, getPaginationItems} from "@/data/hub-pagination";
import {localeConfig} from "@/i18n";
import {getBlogCards, getManagedPageImages, requireBlogCards} from "@/lib/admin-content";
import {templateSafeTitle, withBrandSuffix} from "@/lib/brand-title";
import {locationGuideWords} from "@/lib/location-guide-words";
import {withOgCard} from "@/lib/og/og-image";
import {markdownAlternateTypes} from "@/lib/machine-copies/alternate";
import {fillLocationsWords} from "@/lib/page-locations-words";
import {getAbsoluteUrl, getLocalePath, getMetadataLocale} from "@/lib/site";
import {loadLocaleMessages} from "@/loaders/locale";
import {getScopedTranslator} from "@/loaders/translation";

/**
 * The blog's front page and the pages behind it: /blog is the newest twelve posts and the answer guides, /blog/page/2
 * the twelve before those, and so on. Each is an address of its own (src/data/hub-pagination.ts). They were one address
 * with a `?page=` that the kept page cannot see: every link in the pager showed the newest twelve again, and the older
 * posts were in no list a search engine could follow.
 */
async function readPosts(page: number) {
    let all = await getBlogCards();
    // While the admin's posts cannot be read that list is short, and Next would keep a "not found" for its last pages.
    if (page > blogPagination.pageCount(all.length)) all = await requireBlogCards();
    const totalPages = blogPagination.pageCount(all.length);
    if (page > totalPages) notFound();
    return {total: all.length, totalPages, posts: blogPagination.slice(all, page)};
}

const isoDay = (date: string) => new Date(date).toISOString().slice(0, 10);

function formatDate(locale: string, date: string, dateStyle: "long" | "medium" = "long") {
    return new Intl.DateTimeFormat(locale, {dateStyle}).format(new Date(date));
}

/** Guides shown at once; the others are in a fold under them. */
const FIRST_GUIDES = 6;

export async function getBlogIndexMetadata(locale: string, page: number): Promise<Metadata> {
    const [messages, {posts}] = await Promise.all([loadLocaleMessages(locale), readPosts(page)]);
    const title = messages.blog?.metaTitle || "AnimalDex Blog";
    const description = messages.blog?.metaDescription || messages.meta?.description || "";
    const pagePath = blogPagination.pagePath(page);
    const pageTitle = page === 1
        ? title
        : `${title} – ${(messages.blog?.metaPageTitle || "Page {page}").replace("{page}", String(page))}`;

    return withOgCard({
        title: templateSafeTitle(pageTitle),
        description,
        // What each post on this page is searched by first. (Every search word of every post, 34 KB of them, stood here
        // twice, before the first word of the page.)
        keywords: Array.from(new Set(posts.flatMap((post) => post.searchIntents.slice(0, 1)))),
        alternates: {
            canonical: getLocalePath(locale, pagePath),
            languages: localeConfig.locales.reduce((acc, localeItem) => {
                acc[localeItem] = getLocalePath(localeItem, pagePath);
                return acc;
            }, {
                "x-default": getLocalePath(localeConfig.defaultLocale, pagePath)
            } as Record<string, string>),
            types: {
                "application/rss+xml": getLocalePath(locale, "/blog/feed.xml"),
                ...(page === 1 && locale === localeConfig.defaultLocale ? markdownAlternateTypes(pagePath) : {})
            }
        },
        openGraph: {
            type: "website",
            locale: getMetadataLocale(locale),
            title: withBrandSuffix(pageTitle),
            description,
            url: getLocalePath(locale, pagePath)
        },
        twitter: {
            card: "summary_large_image",
            title: withBrandSuffix(pageTitle),
            description
        }
    }, "AnimalDex blog", "page", "blog");
}

/** (Called, not mounted: the front page is a page's own answer, so a test can read it as a visitor gets it.) */
export async function renderBlogIndex(locale: string, page: number) {
    const [t, {total, totalPages, posts}, managedPageImages] = await Promise.all([getScopedTranslator(locale, "blog"), readPosts(page), getManagedPageImages()]);
    const [featuredPost, ...remainingPosts] = posts;
    const schema = {
        "@context": "https://schema.org",
        "@type": "Blog",
        name: t("title"),
        description: t("description"),
        url: getAbsoluteUrl(locale, blogPagination.pagePath(page)),
        inLanguage: locale,
        blogPost: posts.map((post) => ({
            "@type": "BlogPosting",
            headline: post.title,
            datePublished: post.publishedAt,
            dateModified: post.updatedAt,
            url: getAbsoluteUrl(locale, `/blog/${post.slug}`),
            author: post.author ? {"@type": "Person", name: post.author} : {"@type": "Organization", name: "AnimalDex"}
        }))
    };

    const guides = linkableAnswerPages();
    const guideList = (list: typeof guides) => (
        <ul className="picks [&_img]:!p-0 [&_img]:!object-cover [&_p]:line-clamp-2">
            {list.map((guide) => {
                const image = getAnswerPageImage(guide, managedPageImages.get(guide.slug));
                return (
                    <li key={guide.slug}>
                        <Link href={`/${guide.slug}`}>
                            <Image src={image.src} alt={image.alt} width={64} height={64} unoptimized={image.src.startsWith("http")} />
                            <div>
                                <h3>{guide.shortTitle}</h3>
                                <p>{guide.metaDescription}</p>
                            </div>
                        </Link>
                    </li>
                );
            })}
        </ul>
    );

    return (
        <div className="page flex flex-col gap-12 md:gap-16">
            <script type="application/ld+json" dangerouslySetInnerHTML={{__html: JSON.stringify(schema)}} />

            <header className="page-head">
                <h1>Stories from the living world.</h1>
                <p>{t("description")}</p>
                <div className="mt-2 flex flex-wrap items-center gap-x-2 text-[0.9375rem] leading-6 text-ink-300">
                    <span>{t("eyebrow")}</span>
                    <span aria-hidden="true">·</span>
                    <span>{total} stories</span>
                    <span aria-hidden="true">·</span>
                    <Link href="/blog/feed.xml" className="link">{t("rssLabel")}</Link>
                </div>
            </header>

            {featuredPost && (
                <article id="latest-stories" className="scroll-mt-24">
                    <Link href={`/blog/${featuredPost.slug}`} className="grid gap-4 md:grid-cols-[minmax(0,7fr)_minmax(0,5fr)] md:items-center md:gap-10">
                        {hasImage(featuredPost.featuredImage) ? (
                            <PostPicture
                                image={featuredPost.featuredImage}
                                width={1080}
                                height={675}
                                priority={page === 1}
                                sizes="(min-width: 1440px) 48rem, (min-width: 768px) 55vw, 100vw"
                                className="aspect-[16/10] w-full rounded-control bg-white/[0.06] object-cover"
                            />
                        ) : null}
                        <div className="min-w-0">
                            <h2 className="part-title">{featuredPost.title}</h2>
                            <p className="part-intro">{featuredPost.description}</p>
                            <p className="mt-2 text-[0.9375rem] leading-6 text-ink-300">
                                <time dateTime={isoDay(featuredPost.publishedAt)}>{formatDate(locale, featuredPost.publishedAt)}</time> · {featuredPost.readingMinutes} {t("minutes")}
                            </p>
                        </div>
                    </Link>
                </article>
            )}

            {remainingPosts.length > 0 && (
                <section>
                    <h2 className="part-title">The archive</h2>
                    <PostTiles
                        className="mt-5 lg:grid-cols-4"
                        posts={remainingPosts.map((post) => ({
                            slug: post.slug,
                            title: post.title,
                            description: post.description,
                            image: post.featuredImage,
                            note: <>{post.tags?.[0] ? `${post.tags[0]} · ` : null}<span><time dateTime={isoDay(post.publishedAt)}>{formatDate(locale, post.publishedAt, "medium")}</time> · {post.readingMinutes} {t("minutes")}</span></>
                        }))}
                    />
                </section>
            )}

            {totalPages > 1 && (
                <nav aria-label={t("paginationLabel")}>
                    <p className="text-[0.9375rem] leading-6 text-ink-300">{t("pageLabel", {page, totalPages})}</p>
                    <div className="mt-2 flex flex-wrap items-center gap-2 tabular-nums [&>.chip]:min-w-[2.5rem] [&>.chip]:justify-center [&>.chip]:!text-[0.9375rem]">
                        {page > 1 && <Link href={blogPagination.pagePath(page - 1)} rel="prev" className="chip chip-link">{t("previousPage")}</Link>}
                        {getPaginationItems(page, totalPages).map((item, index) => item === "gap" ? (
                            <span key={`gap-${index}`} className="text-ink-300" aria-hidden="true">…</span>
                        ) : item === page ? (
                            <span key={item} aria-current="page" className="chip chip-link">{item}</span>
                        ) : (
                            <Link key={item} href={blogPagination.pagePath(item)} aria-label={t("goToPage", {page: item})} className="chip chip-link">{item}</Link>
                        ))}
                        {page < totalPages && <Link href={blogPagination.pagePath(page + 1)} rel="next" className="chip chip-link">{t("nextPage")}</Link>}
                    </div>
                </nav>
            )}

            {page === 1 && (
                <section>
                    <h2 className="part-title">{t("answersHubTitle")}</h2>
                    <p className="part-intro">{t("answersHubDescription")}</p>
                    <div className="mt-5">{guideList(guides.slice(0, FIRST_GUIDES))}</div>
                    {guides.length > FIRST_GUIDES ? (
                        <details className="fold border-t border-white/10">
                            <summary>{fillLocationsWords(locationGuideWords(locale).hubMoreAnimals, {count: guides.length - FIRST_GUIDES})}</summary>
                            <div className="!max-w-none">{guideList(guides.slice(FIRST_GUIDES))}</div>
                        </details>
                    ) : null}
                </section>
            )}

            <ArticleAppCta title={t("ctaTitle")} description={t("ctaDescription")} />
        </div>
    );
}
