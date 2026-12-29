import {Metadata} from "next";
import PageVideo from "@/app/[locale]/(composited)/_components/page-video/page-video";
import {notFound} from "next/navigation";
import Link from "@/app/[locale]/_components/link";
import RankingBreadcrumbs from "@/app/[locale]/(composited)/rankings/_components/ranking-breadcrumbs";
import RankingHero from "@/app/[locale]/(composited)/rankings/_components/ranking-hero";
import RankingTable from "@/app/[locale]/(composited)/rankings/_components/ranking-table";
import type {RankingLessonCardRow} from "@/app/[locale]/(composited)/rankings/_components/ranking-cards";
import RankingEntryCards from "@/app/[locale]/(composited)/rankings/_components/ranking-entry-cards";
import RankingMethodology from "@/app/[locale]/(composited)/rankings/_components/ranking-methodology";
import RelatedRankingsSection from "@/app/[locale]/(composited)/rankings/_components/related-rankings-section";
import ListExtraBlocks, {ListJumpLinks} from "@/app/[locale]/(composited)/rankings/_components/list-extra-blocks";
import ListOffer from "@/app/[locale]/(composited)/rankings/_components/list-offer";
import MatchupLinks from "@/app/[locale]/(composited)/rankings/_components/matchup-links";
import TierLegend from "@/app/[locale]/(composited)/rankings/_components/tier-legend";
import TierListSummary from "@/app/[locale]/(composited)/rankings/_components/tier-list-summary";
import {
    RankingApplySection,
    RankingTopTeachSection,
    RankingWhySection
} from "@/app/[locale]/(composited)/rankings/_components/ranking-life-lessons-sections";
import {getChallenge, getChallengesForSpecies} from "@/data/challenges";
import {getListExtras, listBlocks} from "@/data/list-extras";
import {listPhotoSchemas} from "@/lib/list-photo-schema";
import {rankingLifeLessons} from "@/data/ranking-life-lessons";
import {resolveSpeciesBehaviorProfileForPage} from "@/data/species-behavior-lessons";
import {isPublishedLessonSlug} from "@/lib/published-seo-slugs";
import {
    getExpandedRankingEntries,
    getRankingHeadline,
    getRankingPage,
    getRankingSeoTitle,
    getRelatedRankings,
    RANKING_CANONICAL_BASE_PATH
} from "@/data/rankings";
import {getSourcedRanking, sourcedLanguage, sourcedRankCopy} from "@/data/sourced-rankings";
import {getSpeciesBySlug, speciesEntries, SpeciesEntry} from "@/data/species";
import {getPublishedSpeciesForContent} from "@/lib/static-species-overlay";
import {speciesPictureSrc} from "@/data/species-artwork-index";
import {buildContentMetadata} from "@/lib/content-metadata";
import {getAbsoluteAssetUrl, getAbsoluteUrl, getSiteUrl} from "@/lib/site";
import {movementDomain} from "@/lib/movement-domain";
import {animalInSentence} from "@/lib/species-page-text";
import {getScopedTranslator} from "@/loaders/translation";
import {getArkWords} from "@/loaders/ark-words";
import {arkRankingRelatedTo, arkRelatedCard} from "@/app/[locale]/(composited)/rankings/_components/ark-ranking-page";
import {RankingStatLessonSection} from "@/app/[locale]/(composited)/rankings/_components/stat-lessons-section";
import {statForRanking} from "@/lib/stat-lessons";
import {AskSubjectBridge} from "@/components/ask-animaldex/ask-animaldex-provider";
import InlineAskBox from "@/components/ask-animaldex/inline-ask-box";
import {hasTierListAskBox, tierListAskQuestion} from "@/lib/tier-list-ask";
import {getInlineAskWords} from "@/loaders/inline-ask-words";
import {listLanguageAlternates, translatedListPath} from "@/lib/translated-lists";
import {originalAnimalSlug, originalLessonSlug} from "@/lib/same-animal-pages";

type RankingPageProps = {
    params: {
        locale: string;
        slug: string;
    };
};

export const revalidate = 86400;

function formatDate(locale: string, date: string) {
    return new Intl.DateTimeFormat(locale, {dateStyle: "long"}).format(new Date(date));
}

/** A sourced row reads in the page's language and shows how sure it is and where it comes from. One of the first ten keeps the sentence written for it. */
function sourcedRowItem(copy: ReturnType<typeof sourcedRankCopy>, written: string) {
    return {primaryMetric: copy.metric, shortReason: [written, copy.reason].filter(Boolean).join(" "), status: copy.status, sources: copy.sources};
}

/** The page's own lines, with the one about how ranks are filled replaced. */
function withSourcedLine(lines: string[], line: string, fromEnd: number) {
    return lines.map((own, index) => (index === lines.length - fromEnd ? line : own));
}

/** "100 Fastest Animals in the World" → "fastest animals" (for appended headings). */
function getRankingSubject(headline: string) {
    return headline
        .replace(/^.*\?\s*/, "")
        .replace(/^the\s+/i, "")
        .replace(/^(top\s+)?\d+\s+/i, "")
        .replace(/:.*$/, "")
        .replace(/,?\s+ranked$/i, "")
        .replace(/\s+in the (animal )?world$/i, "")
        .trim()
        .toLowerCase();
}

function estimateReadingMinutes(entriesCount: number, paragraphs: string[]) {
    const words = paragraphs.join(" ").split(/\s+/).filter(Boolean).length + entriesCount * 18;

    return Math.max(4, Math.ceil(words / 225));
}

export async function generateMetadata({params}: RankingPageProps): Promise<Metadata> {
    const {locale, slug} = params;
    const ranking = getRankingPage(slug);

    if (!ranking) {
        return {};
    }

    const keywords = [
        ...ranking.searchIntents,
        ranking.category,
        ...ranking.entries.slice(0, 5).map((entry) => (getSpeciesBySlug(entry.speciesSlug) ?? getPublishedSpeciesForContent(entry.speciesSlug))?.name || entry.speciesSlug)
    ];

    const metadata = buildContentMetadata({
        locale,
        pathname: `${RANKING_CANONICAL_BASE_PATH}/${ranking.slug}`,
        title: getRankingSeoTitle(ranking),
        description: ranking.description,
        keywords,
        featuredImage: ranking.featuredImage,
        publishedAt: ranking.publishedAt,
        updatedAt: ranking.updatedAt,
        tags: [ranking.category, ...ranking.entries.slice(0, 3).map((entry) => entry.speciesSlug)]
    });
    // A list with a page in another language names it, and is named by it.
    const languages = listLanguageAlternates(ranking.slug);
    return languages ? {...metadata, alternates: {...metadata.alternates, languages}} : metadata;
}

export default async function RankingDetailPage({params}: RankingPageProps) {
    const {locale, slug} = params;
    const t = await getScopedTranslator(locale, "rankings");
    const ranking = getRankingPage(slug);

    if (!ranking) {
        notFound();
    }

    const rankingSpeciesEntries = speciesEntries;
    const rankingSpeciesBySlug = new Map(rankingSpeciesEntries.map((entry) => [entry.slug, entry]));
    const resolvedEntries = getExpandedRankingEntries(ranking, undefined, rankingSpeciesEntries).map((entry) => {
        const species = rankingSpeciesBySlug.get(entry.speciesSlug) ?? getSpeciesBySlug(entry.speciesSlug) ?? getPublishedSpeciesForContent(entry.speciesSlug);

        if (!species) {
            return null;
        }

        return {
            ...entry,
            species
        };
    });

    if (resolvedEntries.some((entry) => !entry)) {
        notFound();
    }

    const entries = resolvedEntries.filter((entry): entry is NonNullable<typeof entry> => Boolean(entry));
    const title = getRankingHeadline(ranking);
    const portuguesePath = translatedListPath(ranking.slug, "pt");
    const domainLabels = {
        air: t("domainAir"),
        water: t("domainWater"),
        land: t("domainLand"),
        mixed: t("domainMixed")
    };
    // Ranks 11 to 100 with a source each, once they are published: their one sentence replaces the copy about the stat fill.
    const sourcedRanking = getSourcedRanking(ranking.slug);
    const language = sourcedLanguage(locale);
    const introduction = sourcedRanking ? ranking.introduction.slice(0, 1) : ranking.introduction;
    const methodology = sourcedRanking ? withSourcedLine(ranking.methodology, sourcedRanking.method[language], sourcedRanking.replacesFromEnd) : ranking.methodology;
    const rankingFactors = sourcedRanking
        ? withSourcedLine(ranking.rankingFactors || [], sourcedRanking.factor[language], sourcedRanking.replacesFromEnd)
        : ranking.rankingFactors;
    const writtenSentences = new Map(ranking.entries.map((entry) => [entry.speciesSlug, entry.shortReason]));
    const tableItems = entries.map((entry) => ({
        rank: entry.rank,
        tier: entry.tier,
        // The page the row leads to; the name and the picture stay those of the animal as the list has it.
        speciesSlug: originalAnimalSlug(entry.species.slug),
        speciesName: entry.species.name,
        iconSrc: speciesPictureSrc(entry.species.slug),
        primaryMetric: entry.primaryMetric,
        shortReason: entry.shortReason,
        domain: domainLabels[movementDomain(entry.species)],
        ...(entry.sourced ? sourcedRowItem(sourcedRankCopy(entry.sourced, language), writtenSentences.get(entry.speciesSlug) ?? "") : {})
    }));
    // The list's own matchups; a list with none offers its #1 animal's.
    const ownMatchups = (ranking.relatedChallengeSlugs || []).map((challengeSlug) => getChallenge(challengeSlug))
        .filter((challenge): challenge is NonNullable<ReturnType<typeof getChallenge>> => Boolean(challenge));
    const matchups = (ownMatchups.length > 0 || !entries[0] ? ownMatchups : getChallengesForSpecies(entries[0].species.slug, 4))
        .flatMap((challenge) => {
            const animalA = getSpeciesBySlug(challenge.animalASlug);
            const animalB = getSpeciesBySlug(challenge.animalBSlug);
            return animalA && animalB ? [{slug: challenge.slug, animalAName: animalA.name, animalBName: animalB.name}] : [];
        });
    // An Ark ranking nearest this category takes the third place among the related lists (Ark survival beside the lists of
    // animals that endure, Ark breeders beside those that multiply).
    const arkRelated = arkRankingRelatedTo(ranking.category);
    const arkRankingWords = arkRelated ? ((await getArkWords(locale)).words.rankings ?? null) : null;
    const relatedRankings = [
        ...getRelatedRankings(ranking.slug, arkRelated && arkRankingWords ? 2 : 3).map((page) => ({
            slug: page.slug,
            title: getRankingHeadline(page),
            description: page.description,
            categoryLabel: t(`categories.${page.category}`)
        })),
        ...(arkRelated && arkRankingWords ? [arkRelatedCard(arkRelated, arkRankingWords)] : [])
    ];
    const leader = entries[0];
    // The list's own short tables and answers, with a source for every row (English so far).
    const extras = getListExtras(ranking.slug, locale);
    const immediateAnswer = extras.answer ?? (leader
        ? `${leader.species.name} ranks #1 in this AnimalDex list. ${leader.shortReason}`
        : ranking.quickAnswer);
    // The inline Ask box (CC 2): the twelve biggest lists speak to their #1
    // animal, with one question built from the list's own headline. Its
    // quota and openers load in the browser; the page stays static.
    const askBox = leader && hasTierListAskBox(ranking.slug) ? {
        slug: leader.species.slug,
        name: leader.species.name,
        question: tierListAskQuestion(title),
        avatarUrl: speciesPictureSrc(leader.species.slug),
        words: await getInlineAskWords(locale)
    } : null;
    // English has a top ten for air, land and water above the ranking (list-extras); other languages keep these three.
    const fastestHighlights = ranking.slug === "fastest-animals" && locale !== "en"
        ? [
            {label: t("fastestFlyingAnimal"), speciesSlug: "peregrine-falcon"},
            {label: t("fastestLandAnimal"), speciesSlug: "cheetah"},
            {label: t("fastestMarineAnimal"), speciesSlug: "swordfish"}
        ].flatMap((item) => {
            const row = tableItems.find((ranked) => ranked.speciesSlug === item.speciesSlug);

            return row ? [{...item, speciesName: row.speciesName, metric: row.primaryMetric, href: `/animals/${row.speciesSlug}`}] : [];
        })
        : [];
    const pageUrl = getAbsoluteUrl(locale, `${RANKING_CANONICAL_BASE_PATH}/${ranking.slug}`);
    const articleSchema = {
        "@context": "https://schema.org",
        "@type": "Article",
        headline: title,
        description: ranking.description,
        datePublished: ranking.publishedAt,
        dateModified: ranking.updatedAt,
        inLanguage: locale,
        url: pageUrl,
        // Static assets are never locale-prefixed, so local heroes resolve against the site root.
        image: getAbsoluteAssetUrl(ranking.featuredImage.src),
        keywords: ranking.searchIntents.join(", "),
        author: {"@type": "Organization", name: "AnimalDex"},
        publisher: {"@type": "Organization", name: "AnimalDex"}
    };
    const lifeLessons = ranking.lifeLessons ?? rankingLifeLessons[ranking.slug];
    const existingFaqQuestions = new Set((ranking.faq || []).map((item) => item.question.toLowerCase()));
    // Existing FAQ entries stay first and unchanged; life-lesson questions are appended.
    const faqItems = [
        ...(ranking.faq || []),
        ...(lifeLessons?.faq || []).filter((item) => !existingFaqQuestions.has(item.question.toLowerCase()))
    ];
    const applyCards = (lifeLessons?.apply || []).map((card) => {
        const species = card.speciesSlug ? getSpeciesBySlug(card.speciesSlug) ?? getPublishedSpeciesForContent(card.speciesSlug) ?? undefined : undefined;

        return {
            title: card.title,
            body: card.body,
            species: species ? {slug: originalAnimalSlug(species.slug), name: species.name} : undefined
        };
    });
    const rankingSubject = getRankingSubject(title);
    const topTeachItems = entries.slice(0, 10).flatMap((entry): RankingLessonCardRow[] => {
        const profile = resolveSpeciesBehaviorProfileForPage(entry.species.slug);

        if (!profile) {
            return [];
        }

        const bestFor = profile.bestFor.slice(0, 2).join(", ");
        const slug = originalAnimalSlug(entry.species.slug);
        const lessonSlug = originalLessonSlug(entry.species.slug);

        return [{
            rank: entry.rank,
            name: entry.species.name,
            slug,
            ...(lessonSlug === slug ? {} : {lessonSlug}),
            principle: profile.principle,
            lesson: profile.coreLesson,
            ...(bestFor ? {bestFor} : {}),
            // Only an animal with a lesson page has a link to it.
            ...(isPublishedLessonSlug(entry.species.slug) ? {readLabel: t("topTeachLessonLink", {animal: animalInSentence(entry.species.name)})} : {})
        }];
    });
    const faqSchema = faqItems.length > 0 ? {
        "@context": "https://schema.org",
        "@type": "FAQPage",
        mainEntity: faqItems.map((item) => ({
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
                item: getAbsoluteUrl(locale)
            },
            {
                "@type": "ListItem",
                position: 2,
                name: t("title"),
                item: getAbsoluteUrl(locale, RANKING_CANONICAL_BASE_PATH)
            },
            {
                "@type": "ListItem",
                position: 3,
                name: title,
                item: pageUrl
            }
        ]
    };
    // (The list itself, as an ItemList, is printed by the table: itemListOrigin.)
    const schemas = [...(faqSchema ? [articleSchema, faqSchema, breadcrumbSchema] : [articleSchema, breadcrumbSchema]), ...listPhotoSchemas(extras)];
    const readingMinutes = estimateReadingMinutes(entries.length, [
        ranking.quickAnswer,
        ...introduction,
        ...methodology,
        ...ranking.breakdown,
        ...(ranking.faq || []).flatMap((item) => [item.question, item.answer])
    ]);

    return (
        <article className="mx-auto flex w-full max-w-[86rem] flex-col gap-8 overflow-hidden px-4 py-10 md:px-8 md:py-14">
            <script type="application/ld+json" dangerouslySetInnerHTML={{__html: JSON.stringify(schemas)}} />

            <RankingBreadcrumbs
                items={[
                    {href: RANKING_CANONICAL_BASE_PATH, label: t("breadcrumbTierLists")},
                    {label: t(`categories.${ranking.category}`)},
                    {label: title}
                ]}
            />

            <RankingHero
                title={title}
                description={ranking.description}
                categoryLabel={t(`categories.${ranking.category}`)}
                updatedLabel={t("updated")}
                updatedValue={formatDate(locale, ranking.updatedAt || ranking.publishedAt)}
                rankedSpeciesLabel={t("rankedSpecies")}
                rankedSpeciesValue={String(entries.length)}
                readingTimeLabel={t("readingTime")}
                readingTimeValue={t("readingTimeValue", {minutes: readingMinutes})}
                methodologyHref="#methodology"
                methodologyLabel={t("methodologyLink")}
            />

            {portuguesePath ? (
                <a href={portuguesePath} hrefLang="pt" lang="pt-BR" className="w-fit text-base text-primary-200 underline underline-offset-2 transition-colors hover:text-primary-100 focus-visible:text-primary-100">Ler em português</a>
            ) : null}
            <ListExtraBlocks blocks={extras.first} />

            {/* The #1 animal first, the app offer and the matchups right under it. */}
            <TierListSummary
                title={ranking.immediateQuestion || t("quickAnswerTitle")}
                answer={immediateAnswer}
                clarification={ranking.quickAnswer}
                readSpeciesLabel={t("readSpecies")}
                items={tableItems.slice(0, 3)}
                afterFirst={<>
                    <ListOffer slug={ranking.slug} />
                    <MatchupLinks title={t("relatedChallengesTitle")} items={matchups} />
                </>}
            />

            <ListJumpLinks blocks={listBlocks(extras)} />

            {askBox ? (
                <>
                    <AskSubjectBridge
                        scope="species"
                        slug={askBox.slug}
                        name={askBox.name}
                        title={askBox.name}
                        avatarUrl={askBox.avatarUrl}
                    />
                    <InlineAskBox
                        slug={askBox.slug}
                        name={askBox.name}
                        question={askBox.question}
                        avatarUrl={askBox.avatarUrl}
                        eyebrow={askBox.words.eyebrowTierList}
                        pageKind="tier_list"
                        pageSlug={ranking.slug}
                        words={askBox.words}
                    />
                </>
            ) : null}

            {locale === "en" ? (
                <div className="editorial [&>section]:mb-0">
                    <PageVideo
                        type="ranking"
                        slug={ranking.slug}
                        order={entries.slice(0, 10).map((entry) => entry.species.name)}
                        pageTitle={title}
                        pageDescription={ranking.description}
                        pageUrl={pageUrl}
                        copy={{kicker: "The countdown", blurb: "The top of this ranking in under a minute. The full table and methodology are below.", footnote: "AI-narrated, with motion added to some images."}}
                    />
                </div>
            ) : null}

            {introduction.length > 0 ? (
                <section className="max-w-4xl">
                    {introduction.map((paragraph) => (
                        <p key={paragraph} className="mt-4 text-base leading-7 text-ink-200 first:mt-0 md:text-lg">
                            {paragraph}
                        </p>
                    ))}
                </section>
            ) : null}

            {fastestHighlights.length > 0 ? (
                <section className="rounded-lg border border-line-300 bg-surface-900/75 p-5 md:p-6">
                    <h2 className="font-display text-3xl font-bold text-white md:text-4xl">{t("fastestByEnvironmentTitle")}</h2>
                    <p className="mt-3 max-w-4xl text-base leading-7 text-ink-300 md:text-lg">{t("fastestByEnvironmentDescription")}</p>
                    <div className="mt-5 grid gap-3 md:grid-cols-3">
                        {fastestHighlights.map((item) => (
                            <article key={item.speciesSlug} className="rounded-md border border-line-400 bg-canvas-900/40 p-4">
                                <h3 className="text-sm font-semibold uppercase tracking-[0.18em] text-primary-200">{item.label}</h3>
                                <Link href={item.href} className="mt-2 block font-display text-2xl font-bold text-white transition-colors hover:text-primary-100">
                                    {item.speciesName}
                                </Link>
                                <p className="mt-2 text-sm leading-6 text-ink-300">{item.metric}</p>
                            </article>
                        ))}
                    </div>
                </section>
            ) : null}

            <ListExtraBlocks blocks={extras.before} />

            <RankingTable
                title={t("tableTitle")}
                description={t("tableDescription", {count: entries.length})}
                labels={{
                    rank: t("rankLabel"),
                    animal: t("animalLabel"),
                    metric: t("metricLabel"),
                    tier: t("tierLabel"),
                    whyItRanks: t("whyItRanksLabel"),
                    readSpecies: t("readSpecies"),
                    search: t("animalSearchLabel"),
                    searchPlaceholder: t("animalSearchPlaceholder"),
                    tierFilter: t("tierFilterLabel"),
                    domainFilter: t("domainFilterLabel"),
                    all: t("filterAll"),
                    showing: t("showing"),
                    of: t("of"),
                    backToTop: t("backToTop")
                }}
                items={tableItems}
                itemListOrigin={getSiteUrl()}
            />

            <ListExtraBlocks blocks={extras.after} />

            <TierLegend tiers={entries.map((entry) => entry.tier)} words={extras.tierGuide} />

            <RankingMethodology
                title={t("methodologyTitle")}
                description={t("methodologyDescription")}
                items={methodology}
                factorsTitle={t("rankingFactorsTitle")}
                factors={rankingFactors}
            />

            <section className="rounded-lg border border-line-300 bg-surface-900/75 p-5 md:p-6">
                <h2 className="font-display text-3xl font-bold text-white md:text-4xl">{t("breakdownTitle")}</h2>
                <p className="mt-3 max-w-4xl text-base leading-7 text-ink-300 md:text-lg">{t("breakdownDescription")}</p>
                <div className="mt-5 grid gap-4 md:grid-cols-2">
                    {ranking.breakdown.map((paragraph) => (
                        <p key={paragraph} className="text-base leading-7 text-ink-200">
                            {paragraph}
                        </p>
                    ))}
                </div>
            </section>

            <section className="flex flex-col gap-4">
                <div className="flex flex-col gap-2">
                    <h2 className="font-display text-3xl font-bold text-white md:text-4xl">{t("entryCardsTitle")}</h2>
                    <p className="max-w-4xl text-base leading-7 text-ink-300 md:text-lg">{t("entryCardsDescription")}</p>
                </div>
                <RankingEntryCards
                    items={tableItems.slice(0, 8).map((item, index) => ({...item, summary: entries[index].species.analysis.summary}))}
                    readSpeciesLabel={t("readSpecies")}
                />
            </section>

            {/* The list's stat read as a lesson: the AnimalDex lens on the
                ranking, after the ranking content itself. */}
            <RankingStatLessonSection t={t} stat={statForRanking(ranking, Boolean(sourcedRanking))} subject={rankingSubject} />

            {lifeLessons ? <RankingWhySection lessons={lifeLessons} /> : null}

            {lifeLessons ? (
                <RankingApplySection
                    title={lifeLessons.applyTitle}
                    intro={lifeLessons.applyIntro}
                    cards={applyCards}
                    meetAnimalLabel={(animalName) => t("lifeLessonsMeetAnimal", {animal: animalInSentence(animalName)})}
                />
            ) : null}

            <RankingTopTeachSection
                title={t("topTeachTitle", {subject: rankingSubject})}
                description={t("topTeachDescription")}
                principleLabel={t("topTeachPrincipleLabel")}
                bestForLabel={t("topTeachBestForLabel")}
                items={topTeachItems}
            />

            <RelatedRankingsSection
                title={t("relatedRankingsTitle")}
                description={t("relatedRankingsDescription")}
                readRankingLabel={t("readRanking")}
                items={relatedRankings}
            />

            {ranking.blogLinks && ranking.blogLinks.length > 0 && (
                <section className="flex flex-col gap-4">
                    <div className="flex flex-col gap-2">
                        <h2 className="font-display text-3xl font-bold text-white md:text-4xl">{t("relatedBlogTitle")}</h2>
                        <p className="max-w-4xl text-base leading-7 text-ink-300 md:text-lg">{t("relatedBlogDescription")}</p>
                    </div>
                    <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
                        {ranking.blogLinks.map((post) => (
                            <article key={post.slug} className="flex flex-col gap-3 rounded-lg border border-line-300 bg-surface-900/75 p-5">
                                <h3 className="break-words font-display text-2xl font-bold leading-tight text-white">
                                    <Link href={`/blog/${post.slug}`} className="transition-colors hover:text-primary-100">
                                        {post.title}
                                    </Link>
                                </h3>
                                <p className="text-sm leading-6 text-ink-200">{post.description}</p>
                                <Link href={`/blog/${post.slug}`} className="mt-auto w-fit text-sm font-semibold text-primary-200 transition-colors hover:text-primary-100" underline>
                                    {t("readBlog")}
                                </Link>
                            </article>
                        ))}
                    </div>
                </section>
            )}

            {faqItems.length > 0 && (
                <section className="rounded-lg border border-line-300 bg-surface-900/75 p-5 md:p-6">
                    <h2 className="font-display text-3xl font-bold text-white md:text-4xl">{t("faqTitle")}</h2>
                    <p className="mt-3 max-w-4xl text-base leading-7 text-ink-300 md:text-lg">{t("faqDescription")}</p>
                    <div className="mt-5 grid gap-3">
                        {faqItems.map((item) => (
                            <div key={item.question} className="rounded-md border border-line-400 bg-canvas-900/40 p-4">
                                <h3 className="text-lg font-semibold text-white">{item.question}</h3>
                                <p className="mt-2 text-base leading-7 text-ink-200">{item.answer}</p>
                            </div>
                        ))}
                    </div>
                </section>
            )}

            <Link href={RANKING_CANONICAL_BASE_PATH} className="w-fit text-sm font-semibold text-primary-200 transition-colors hover:text-primary-100 focus-visible:text-primary-100" underline>
                {t("back")}
            </Link>
        </article>
    );
}
