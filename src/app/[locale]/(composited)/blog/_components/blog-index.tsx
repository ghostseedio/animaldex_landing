import type {Metadata} from "next";
import Image from "next/image";
import {notFound} from "next/navigation";
import Link from "@/app/[locale]/_components/link";
import ArticleAppCta from "@/app/[locale]/(composited)/blog/_components/article-app-cta";
import {hasImage, imageFit} from "@/app/[locale]/(composited)/blog/_components/article-media";
import {getAnswerPageImage, linkableAnswerPages} from "@/data/answer-pages";
import {blogPagination, getPaginationItems} from "@/data/hub-pagination";
import {localeConfig} from "@/i18n";
import {getBlogCards, getManagedPageImages, requireBlogCards} from "@/lib/admin-content";
import {templateSafeTitle, withBrandSuffix} from "@/lib/brand-title";
import {withOgCard} from "@/lib/og/og-image";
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

function formatDate(locale: string, date: string) {
    return new Intl.DateTimeFormat(locale, {dateStyle: "long"}).format(new Date(date));
}

/**
 * How the cards of a list look, said on the list. Each card carried it for itself, and a page carries each card twice (as
 * HTML, and as the data React reads), so a third of the blog's front page was the same few class names over and over.
 */
const cardGrid = [
    "[&_a]:flex [&_a]:h-full [&_a]:flex-col [&_a]:gap-4",
    // The picture's frame, or a rule where a post has none.
    "[&_figure]:relative [&_figure]:aspect-[3/2] [&_figure]:overflow-hidden [&_figure]:rounded-sm [&_figure]:bg-[color:var(--paper-850)]",
    "[&_hr]:border-[color:var(--rule-strong)] [&_hr]:transition-colors [&_a:hover>hr]:border-[color:var(--lime)]",
    "[&_a>div]:flex [&_a>div]:flex-col [&_a>div]:gap-2",
    "[&_p:first-child]:text-[10px] [&_p:first-child]:font-bold [&_p:first-child]:uppercase [&_p:first-child]:tracking-[0.16em] [&_p:first-child]:text-[color:var(--lime)]",
    "[&_h3]:font-display [&_h3]:text-xl [&_h3]:font-bold [&_h3]:leading-[1.18] [&_h3]:tracking-[-0.015em] [&_h3]:text-[color:var(--text-100)] [&_h3]:[text-wrap:balance]",
    "[&_h3+p]:line-clamp-2 [&_h3+p]:text-[13px] [&_h3+p]:leading-relaxed [&_h3+p]:text-[color:var(--text-300)] [&_h3+p]:[text-wrap:pretty]",
    "[&_h3+p+p]:mt-0.5 [&_h3+p+p]:font-mono [&_h3+p+p]:text-[11px] [&_h3+p+p]:tabular-nums [&_h3+p+p]:text-[color:var(--text-400)]",
    "[&_a>span]:mt-auto [&_a>span]:inline-flex [&_a>span]:items-center [&_a>span]:gap-1.5 [&_a>span]:pt-1 [&_a>span]:text-[11px] [&_a>span]:font-bold [&_a>span]:uppercase [&_a>span]:tracking-[0.14em] [&_a>span]:text-[color:var(--text-400)] [&_a>span]:transition-colors [&_a:hover>span]:text-[color:var(--lime)]",
    "[&_a>span>span]:transition-transform [&_a:hover>span>span]:translate-x-0.5"
].join(" ");

/** The same for the answer guides' rows. */
const guideRows = [
    "[&_a]:grid [&_a]:min-h-full [&_a]:grid-cols-[6rem_minmax(0,1fr)] [&_a]:gap-4 [&_a]:border-b [&_a]:border-[color:var(--rule)] [&_a]:py-5 sm:[&_a]:grid-cols-[8rem_minmax(0,1fr)]",
    "[&_figure]:relative [&_figure]:min-h-[4.5rem] [&_figure]:overflow-hidden [&_figure]:rounded-sm [&_figure]:bg-[color:var(--paper-850)] sm:[&_figure]:min-h-[5.5rem]",
    "[&_img]:absolute [&_img]:inset-0 [&_img]:h-full [&_img]:w-full",
    "[&_a>div]:flex [&_a>div]:min-w-0 [&_a>div]:flex-col",
    "[&_p:first-child]:font-mono [&_p:first-child]:text-[10px] [&_p:first-child]:tabular-nums [&_p:first-child]:text-[color:var(--text-400)]",
    "[&_h3]:mt-1.5 [&_h3]:font-display [&_h3]:text-lg [&_h3]:font-bold [&_h3]:leading-snug [&_h3]:text-[color:var(--text-100)] sm:[&_h3]:text-xl",
    "[&_h3+p]:mt-1.5 [&_h3+p]:line-clamp-2 [&_h3+p]:text-[13px] [&_h3+p]:leading-relaxed [&_h3+p]:text-[color:var(--text-300)]",
    "[&_div>span]:mt-auto [&_div>span]:inline-flex [&_div>span]:items-center [&_div>span]:gap-2 [&_div>span]:pt-3 [&_div>span]:text-[11px] [&_div>span]:font-bold [&_div>span]:uppercase [&_div>span]:tracking-[0.14em] [&_div>span]:text-[color:var(--text-400)] [&_div>span]:transition-colors [&_a:hover_div>span]:text-[color:var(--lime)]",
    "[&_span>span]:transition-transform [&_a:hover_span>span]:translate-x-1"
].join(" ");

const pagerLinks = "[&>a]:flex [&>a]:min-h-[2.625rem] [&>a]:items-center [&>a]:justify-center [&>a]:rounded-full [&>a]:text-[13px] [&>a]:transition-colors [&>a:hover]:text-[color:var(--text-100)]";
const pagerStep = "border border-[color:var(--rule-strong)] px-4 font-semibold text-[color:var(--text-200)] hover:border-[color:var(--lime)]";
const pagerNumber = "min-w-[2.625rem] px-3 font-mono tabular-nums text-[color:var(--text-300)]";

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
            } as Record<string, string>)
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

    return (
        <section className="editorial w-full bg-[color:var(--paper-950)] pb-16">
            <script type="application/ld+json" dangerouslySetInnerHTML={{__html: JSON.stringify(schema)}} />

            {/* Masthead. A publication nameplate rather than a hero panel: no
                radial glow, no bordered box, just type on the page. */}
            <header className="editorial-grid pt-12 md:pt-16">
                <div className="span-wide flex flex-col gap-5 border-b border-[color:var(--rule)] pb-10 md:pb-14">
                    <div className="flex flex-wrap items-center gap-3">
                        <p className="text-[11px] font-bold uppercase tracking-[0.2em] text-[color:var(--lime)]">{t("eyebrow")}</p>
                        <span aria-hidden="true" className="h-px w-8 bg-[color:var(--rule-strong)]" />
                        <span className="font-mono text-[11px] tabular-nums text-[color:var(--text-400)]">
                            {total} stories
                        </span>
                    </div>
                    <h1 className="max-w-[14ch] font-display text-[2.75rem] font-bold leading-[0.98] tracking-[-0.035em] text-[color:var(--text-100)] [text-wrap:balance] sm:text-6xl md:text-7xl lg:text-[5rem]">
                        Stories from the living world.
                    </h1>
                    <p className="max-w-[52ch] text-lg leading-[1.55] text-[color:var(--text-200)] md:text-xl">{t("description")}</p>
                    <div className="mt-1 flex flex-wrap items-center gap-x-6 gap-y-2">
                        <a
                            href="#latest-stories"
                            className="group inline-flex items-center gap-2 text-[13px] font-bold uppercase tracking-[0.14em] text-[color:var(--text-100)] transition-colors hover:text-[color:var(--lime)]"
                        >
                            Latest stories
                            <span aria-hidden="true" className="transition-transform group-hover:translate-y-0.5">↓</span>
                        </a>
                        <Link
                            href="/blog/feed.xml"
                            className="text-[13px] font-semibold text-[color:var(--text-400)] transition-colors hover:text-[color:var(--text-100)]"
                        >
                            {t("rssLabel")}
                        </Link>
                    </div>
                </div>
            </header>

            {featuredPost && (
                <div className="editorial-grid pt-10 md:pt-14">
                    <article id="latest-stories" className="span-wide group scroll-mt-28">
                        {/* Without a photograph the lead is set wide and large, so
                            the slot reads as a deliberate typographic opener
                            rather than a half-empty image row. */}
                        <Link
                            href={`/blog/${featuredPost.slug}`}
                            className={hasImage(featuredPost.featuredImage)
                                ? "flex flex-col gap-7 lg:flex-row lg:items-center lg:gap-12"
                                : "flex flex-col gap-5 border-b border-[color:var(--rule)] pb-12"}
                        >
                            {hasImage(featuredPost.featuredImage) ? (
                                <div className="relative w-full shrink-0 overflow-hidden rounded-sm bg-[color:var(--paper-850)] lg:w-[58%]" style={{aspectRatio: "16 / 10"}}>
                                    <Image
                                        src={featuredPost.featuredImage.src}
                                        alt={featuredPost.featuredImage.alt}
                                        fill
                                        priority={page === 1}
                                        sizes="(min-width: 1024px) 45rem, 100vw"
                                        className={`editorial-zoom ${imageFit(featuredPost.featuredImage)}`}
                                    />
                                </div>
                            ) : null}
                            <div className="flex min-w-0 flex-col gap-4">
                                <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-[color:var(--lime)]">
                                    Featured field guide
                                </p>
                                <h2 className={`font-display font-bold leading-[1.08] tracking-[-0.025em] text-[color:var(--text-100)] [text-wrap:balance] ${
                                    hasImage(featuredPost.featuredImage)
                                        ? "text-[2rem] md:text-[2.75rem]"
                                        : "max-w-[20ch] text-[2.25rem] md:text-[3.5rem] lg:text-[4rem]"
                                }`}>
                                    {featuredPost.title}
                                </h2>
                                <p className="max-w-[52ch] text-base leading-relaxed text-[color:var(--text-300)] md:text-lg">
                                    {featuredPost.description}
                                </p>
                                <p className="flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-[11px] tabular-nums text-[color:var(--text-400)]">
                                    <time dateTime={isoDay(featuredPost.publishedAt)}>{formatDate(locale, featuredPost.publishedAt)}</time>
                                    <span aria-hidden="true">·</span>
                                    <span>{featuredPost.readingMinutes} {t("minutes")}</span>
                                </p>
                                <span
                                    aria-hidden="true"
                                    className="mt-1 inline-flex items-center gap-2 text-[12px] font-bold uppercase tracking-[0.14em] text-[color:var(--text-300)] transition-colors group-hover:text-[color:var(--lime)]"
                                >
                                    {t("readArticle")}
                                    <span className="transition-transform group-hover:translate-x-0.5">→</span>
                                </span>
                            </div>
                        </Link>
                    </article>
                </div>
            )}

            {remainingPosts.length > 0 && (
                <div className="editorial-grid mt-16 md:mt-24">
                    <div className="span-wide flex flex-col gap-8">
                        <div className="flex items-center gap-4">
                            <h2 className="font-display text-xl font-bold tracking-[-0.015em] text-[color:var(--text-100)] md:text-2xl">
                                The archive
                            </h2>
                            <span aria-hidden="true" className="h-px flex-1 bg-[color:var(--rule)]" />
                        </div>
                        <div className={`grid grid-cols-1 gap-x-8 gap-y-12 sm:grid-cols-2 lg:grid-cols-3 ${cardGrid}`}>
                            {remainingPosts.map((post) => (
                                <article key={post.slug}>
                                    <Link href={`/blog/${post.slug}`} className="group">
                                        {hasImage(post.featuredImage) ? (
                                            <figure>
                                                <Image
                                                    src={post.featuredImage.src}
                                                    alt={post.featuredImage.alt ?? ""}
                                                    fill
                                                    sizes="(min-width: 1024px) 22rem, (min-width: 640px) 45vw, 100vw"
                                                    className={`editorial-zoom ${imageFit(post.featuredImage)}`}
                                                />
                                            </figure>
                                        ) : <hr />}
                                        <div>
                                            {post.tags?.[0] ? <p>{post.tags[0]}</p> : null}
                                            <h3>{post.title}</h3>
                                            <p>{post.description}</p>
                                            <p><time dateTime={isoDay(post.publishedAt)}>{formatDate(locale, post.publishedAt)}</time> · {post.readingMinutes} {t("minutes")}</p>
                                        </div>
                                        <span aria-hidden="true">Read <span>→</span></span>
                                    </Link>
                                </article>
                            ))}
                        </div>
                    </div>
                </div>
            )}

            {totalPages > 1 && (
                <nav className="editorial-grid mt-16 md:mt-20" aria-label={t("paginationLabel")}>
                    <div className="span-wide flex flex-col items-center gap-4 border-t border-[color:var(--rule)] pt-10">
                        <p className="font-mono text-[11px] tabular-nums text-[color:var(--text-400)]">
                            {t("pageLabel", {page, totalPages})}
                        </p>
                        <div className={`flex flex-wrap items-center justify-center gap-2 ${pagerLinks}`}>
                            {page > 1 && <Link href={blogPagination.pagePath(page - 1)} rel="prev" className={pagerStep}>{t("previousPage")}</Link>}
                            {getPaginationItems(page, totalPages).map((item, index) => item === "gap" ? (
                                <span key={`gap-${index}`} className="px-1 text-[color:var(--text-400)]" aria-hidden="true">…</span>
                            ) : item === page ? (
                                <span
                                    key={item}
                                    aria-current="page"
                                    className="flex min-h-[2.625rem] min-w-[2.625rem] items-center justify-center rounded-full border border-[color:var(--lime)] px-3 font-mono text-[13px] font-bold tabular-nums text-[color:var(--lime)]"
                                >
                                    {item}
                                </span>
                            ) : (
                                <Link key={item} href={blogPagination.pagePath(item)} aria-label={t("goToPage", {page: item})} className={pagerNumber}>{item}</Link>
                            ))}
                            {page < totalPages && <Link href={blogPagination.pagePath(page + 1)} rel="next" className={pagerStep}>{t("nextPage")}</Link>}
                        </div>
                    </div>
                </nav>
            )}

            {page === 1 && (
                <section className="editorial-grid mt-16 md:mt-24">
                  <div className="span-wide">
                    <div className="flex flex-col gap-5 border-b border-[color:var(--rule)] pb-7 md:flex-row md:items-end md:justify-between">
                        <div className="max-w-3xl">
                            <div className="flex items-center gap-3">
                                <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-[color:var(--lime)]">Quick answers</p>
                                <span className="font-mono text-[11px] tabular-nums text-[color:var(--text-400)]">
                                    {linkableAnswerPages().length} guides
                                </span>
                            </div>
                            <h2 className="mt-3 font-display text-2xl font-bold tracking-[-0.02em] text-[color:var(--text-100)] md:text-3xl">{t("answersHubTitle")}</h2>
                            <p className="mt-2.5 max-w-[56ch] text-[15px] leading-relaxed text-[color:var(--text-300)]">{t("answersHubDescription")}</p>
                        </div>

                    </div>

                    <div className={`grid grid-cols-1 gap-x-8 md:grid-cols-2 ${guideRows}`}>
                        {linkableAnswerPages().map((page, index) => {
                            const guideImage = getAnswerPageImage(page, managedPageImages.get(page.slug));
                            return (
                                <article key={page.slug}>
                                    <Link href={`/${page.slug}`} aria-label={`${t("readAnswerPage")}: ${page.shortTitle}`} className="group">
                                        <figure>
                                            {/* (Drawn at 96 to 128 px: asked for at its size, not with a list of thirteen.) */}
                                            <Image
                                                src={guideImage.src}
                                                alt={guideImage.alt}
                                                width={128}
                                                height={88}
                                                unoptimized={guideImage.src.startsWith("http")}
                                                className={`editorial-zoom ${imageFit(guideImage)}`}
                                            />
                                        </figure>
                                        <div>
                                            <p>{String(index + 1).padStart(2, "0")}</p>
                                            <h3>{page.shortTitle}</h3>
                                            <p>{page.metaDescription}</p>
                                            <span>{t("readAnswerPage")} <span aria-hidden="true">→</span></span>
                                        </div>
                                    </Link>
                                </article>
                            );
                        })}
                    </div>
                  </div>
                </section>
            )}

            <ArticleAppCta title={t("ctaTitle")} description={t("ctaDescription")} />
        </section>
    );
}
