import {Metadata} from "next";
import {notFound} from "next/navigation";
import Link from "@/app/[locale]/_components/link";
import {EarnContentLink} from "@/app/[locale]/(composited)/_components/earn/earn-chrome";
import NextLinks from "@/app/[locale]/(composited)/_components/next-links";
import SupportArticleFeedback from "@/app/[locale]/(composited)/support/_components/support-article-feedback";
import {getSupportContent} from "@/data/support-content";
import {readSurvivalPublicFlow, requireSurvivalPublicFlow, type SurvivalPublicFlow} from "@/lib/survival-public-config";
import {
    getRelatedSupportArticles,
    getSupportArticleBySlugs,
    getSupportArticlePath
} from "@/lib/support-articles";
import {PUBLIC_SUPPORT_CHAT_HREF} from "@/lib/support-chat";
import {localeConfig} from "@/i18n";
import {getAbsoluteUrl, getLocalePath, getMetadataLocale} from "@/lib/site";
import {withOgCard} from "@/lib/og/og-image";
import {templateSafeTitle, TITLE_MAX} from "@/lib/brand-title";
import {articleAuthorship, ogCardImageUrl} from "@/lib/seo/structured-data";

/**
 * The result snippet: the summary is the answer's first sentence, and some are
 * a single word ("Yes."); under 70 characters the whole answer is used, and
 * withOgCard cuts it to whole sentences within 160.
 */
function supportMetaDescription(article: {summary: string; body: string}): string {
    return article.summary.trim().length >= 70 || !article.body.trim() ? article.summary : article.body;
}

type ArticlePageProps = {
    params: {locale: string; categorySlug: string; articleSlug: string};
};

/**
 * Each article is stored when it is first asked for, and made again behind a visit once it is an hour old: its words are
 * in the code, and one switch in the database (`readSurvivalPublicFlow`) changes a few of them. Both lines are needed:
 * without `generateStaticParams` Next draws a page under [locale] for every visitor. Nothing is drawn in a build.
 */
export const revalidate = 3600;

export function generateStaticParams() {
    return [];
}

/**
 * The article, and the switch it was written with. One that says something else (or only exists) while the switch is on is
 * not drawn from a switch that could not be read: the page that is stored already stays up instead.
 */
async function readArticle({locale, categorySlug, articleSlug}: ArticlePageProps["params"]) {
    const find = (survives: SurvivalPublicFlow) => getSupportArticleBySlugs(categorySlug, articleSlug, locale, survives);
    const words = new Set(([false, true, "half-hearts"] as const).map((survives) => {
        const article = find(survives);
        return article && [article.title, article.summary, article.body].join("\n");
    }));
    const survives = words.size > 1 ? await requireSurvivalPublicFlow() : await readSurvivalPublicFlow();
    return {survives, article: find(survives)};
}

export async function generateMetadata({params}: ArticlePageProps): Promise<Metadata> {
    const locale = params.locale;
    const {article} = await readArticle(params);
    if (!article) return {};

    const path = getSupportArticlePath(article);
    const description = supportMetaDescription(article);

    return withOgCard({
        // "… — AnimalDex Help Center | AnimalDex" named the brand twice; this names it once.
        // A long question goes without it: a result would cut the end of the question itself.
        title: templateSafeTitle(article.title.length > TITLE_MAX - 17 ? article.title : `${article.title} — AnimalDex Help`),
        description,
        alternates: {
            canonical: getLocalePath(locale, path),
            languages: localeConfig.locales.reduce((languages, item) => {
                languages[item] = getLocalePath(item, path);
                return languages;
            }, {"x-default": getLocalePath(localeConfig.defaultLocale, path)} as Record<string, string>)
        },
        openGraph: {
            type: "article",
            locale: getMetadataLocale(locale),
            title: article.title,
            description,
            url: getLocalePath(locale, path)
        }
    }, article.title, "support", article.categorySlug, article.slug);
}

export default async function SupportArticlePage({params}: ArticlePageProps) {
    const locale = params.locale;
    const {article, survives} = await readArticle(params);
    if (!article) notFound();
    const content = getSupportContent(locale, survives);

    const related = getRelatedSupportArticles(article, 3, locale, survives);
    const talkToSupportHref = PUBLIC_SUPPORT_CHAT_HREF;
    const feedbackStats = {
        articleId: article.id,
        helpfulCount: 0,
        unhelpfulCount: 0,
        helpfulnessPercent: null
    };
    const path = getSupportArticlePath(article);
    const updated = new Date(article.updatedAt).toLocaleDateString(locale === "id" ? "id-ID" : "en-US", {
        year: "numeric",
        month: "long",
        day: "numeric"
    });

    const schema = {
        "@context": "https://schema.org",
        "@type": "Article",
        headline: article.title,
        description: article.summary,
        dateModified: article.updatedAt,
        datePublished: article.publishedAt,
        url: getAbsoluteUrl(locale, path),
        articleSection: article.categoryTitle,
        inLanguage: locale,
        image: ogCardImageUrl("support", article.categorySlug, article.slug),
        ...articleAuthorship()
    };

    return (
        <article className="page flex flex-col gap-12 md:gap-16">
            <script type="application/ld+json" dangerouslySetInnerHTML={{__html: JSON.stringify(schema)}} />

            {/* The question, and its answer straight under it. */}
            <div>
                <header className="page-head">
                    <nav aria-label="Breadcrumb" className="text-sm text-ink-300">
                        <ol className="flex flex-wrap items-center gap-x-2 [&_a:hover]:text-white [&_a]:inline-block [&_a]:py-1">
                            <li><Link href="/support">{content.eyebrow}</Link></li>
                            <li aria-hidden="true">/</li>
                            <li><Link href={`/support#${article.categorySlug}`}>{article.categoryTitle}</Link></li>
                        </ol>
                    </nav>
                    <h1 className="break-words">{article.title}</h1>
                </header>
                <div className="mt-5 flex max-w-[44rem] flex-col gap-4 text-[1.0625rem] leading-8 text-ink-200">
                    {article.body.split(/\n\n+/).map((paragraph, index) => <p key={index}>{paragraph}</p>)}
                    {article.linkHref && article.linkLabel ? (
                        <p><EarnContentLink href={article.linkHref} source="support" className="link">{article.linkLabel}</EarnContentLink></p>
                    ) : null}
                    <p className="label-sm">{content.articleUpdatedLabel} <time dateTime={article.updatedAt.slice(0, 10)}>{updated}</time></p>
                </div>
            </div>

            <SupportArticleFeedback
                articleId={article.id}
                yesLabel={content.feedbackYes}
                noLabel={content.feedbackNo}
                prompt={content.feedbackPrompt}
                thanksYes={content.feedbackThanksYes}
                thanksNo={content.feedbackThanksNo}
                stillStuckLabel={content.feedbackStillStuck}
                escalationDescription={content.feedbackEscalationDescription}
                talkToSupportLabel={content.talkToSupportLabel}
                talkToSupportHref={talkToSupportHref}
                statsSummaryTemplate={content.feedbackStatsSummary}
                statsFirstLabel={content.feedbackStatsFirst}
                initialStats={{
                    helpfulCount: feedbackStats.helpfulCount,
                    unhelpfulCount: feedbackStats.unhelpfulCount,
                    helpfulnessPercent: feedbackStats.helpfulnessPercent
                }}
            />

            {related.length ? (
                <NextLinks title={content.relatedArticlesLabel} links={related.map((item) => ({href: getSupportArticlePath(item), label: item.title}))} />
            ) : null}
        </article>
    );
}
