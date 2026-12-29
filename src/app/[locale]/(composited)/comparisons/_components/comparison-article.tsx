import PageVideo from "@/app/[locale]/(composited)/_components/page-video/page-video";
import {AskSubjectBridge} from "@/components/ask-animaldex/ask-animaldex-provider";
import Link from "@/app/[locale]/_components/link";
import SpeciesPicture from "@/app/[locale]/(composited)/animals/species-picture";
import ChallengeHero from "@/app/[locale]/(composited)/challenges/_components/challenge-hero";
import AnimalVsStatTable from "@/app/[locale]/(composited)/challenges/_components/animal-vs-stat-table";
import ChallengeSpeciesStatsComparison from "@/app/[locale]/(composited)/challenges/_components/challenge-species-stats-comparison";
import ScenarioBreakdown from "@/app/[locale]/(composited)/challenges/_components/scenario-breakdown";
import ChallengeVerdictCard from "@/app/[locale]/(composited)/challenges/_components/challenge-verdict-card";
import RelatedChallengesSection from "@/app/[locale]/(composited)/challenges/_components/related-challenges-section";
import ComparisonPageNavigation from "@/app/[locale]/(composited)/challenges/_components/comparison-page-navigation";
import IntentCtaCard from "@/app/[locale]/(composited)/_components/intent-cta-card";
import SystemsIntelligenceSection from "@/app/[locale]/(composited)/_components/systems-intelligence-section";
import ComparisonVotePanel from "@/app/[locale]/(composited)/comparisons/[slug]/_components/comparison-vote-panel";
import ComparisonComments from "@/app/[locale]/(composited)/comparisons/[slug]/_components/comparison-comments";
import {
    COMMENT_MAX_LENGTH,
    EMPTY_VOTE_TALLY,
    type ComparisonComment
} from "@/data/comparison-engagement";
import type {ChallengeEntry} from "@/data/challenges";
import {buildComparisonSpeciesFallback, getRelatedLocalChallenges} from "@/data/species-comparisons";
import {speciesPictureSrc} from "@/data/species-artwork-index";
import {getSpeciesBySlug, type SpeciesEntry} from "@/data/species";
import {getSystemsIntelligenceEntriesForSpeciesSlugs} from "@/data/species-systems-intelligence";
import {resolveLocalSpeciesStats} from "@/data/species-stats";
import {originalAnimalSlug} from "@/lib/same-animal-pages";
import {getAbsoluteAssetUrl, getAbsoluteUrl} from "@/lib/site";
import {getScopedTranslator} from "@/loaders/translation";
import InlineAskBox from "@/components/ask-animaldex/inline-ask-box";
import PageOffer from "@/components/store/page-offer";
import {isPublishedAnimalSlug} from "@/lib/published-seo-slugs";
import {comparisonAskTarget} from "@/lib/tier-list-ask";
import {getInlineAskWords} from "@/loaders/inline-ask-words";
import MatchupGuideSections from "@/app/[locale]/(composited)/comparisons/_components/matchup-guide";
import {getMatchupGuide} from "@/data/matchup-guides";

// The full comparison article, shared by the static /comparisons/[slug] pages
// and the on-demand /compare/[slug] route (pairs generated since the
// last build), so both render identically.

export type ComparisonSpecies = SpeciesEntry & {hasCatalogPage: boolean};

export async function resolveComparisonSpecies(
    slug: string,
    displayName?: string | null
): Promise<ComparisonSpecies> {
    const resolved = getSpeciesBySlug(slug);
    if (resolved) {
        return {...resolved, hasCatalogPage: true};
    }

    return {
        ...buildComparisonSpeciesFallback(slug, displayName),
        hasCatalogPage: false
    };
}

export function formatDate(locale: string, date: string) {
    return new Intl.DateTimeFormat(locale, {dateStyle: "medium"}).format(new Date(date));
}

export function getReadMinutes(parts: string[]) {
    return Math.max(4, Math.ceil(parts.join(" ").trim().split(/\s+/).length / 210));
}

type ComparisonArticleProps = {
    locale: string;
    challenge: ChallengeEntry;
};

/** Async render function (not a JSX component): this repo's React types reject async components in JSX. */
export async function renderComparisonArticle({locale, challenge}: ComparisonArticleProps) {
    const t = await getScopedTranslator(locale, "comparisons");
    // A rebuilt page says all of this with sources, so the older, vaguer blocks stay off it (English only).
    const guide = locale === "en" ? getMatchupGuide(challenge.slug) : undefined;
    const [animalA, animalB] = await Promise.all([
        resolveComparisonSpecies(challenge.animalASlug, challenge.animalADisplayName),
        resolveComparisonSpecies(challenge.animalBSlug, challenge.animalBDisplayName)
    ]);

    const animalAStatsResult = resolveLocalSpeciesStats(animalA);
    const animalBStatsResult = resolveLocalSpeciesStats(animalB);

    // Side by side, not a fight (WEB-9, DECISIONS §8): the page names no winner
    // and gives no confidence score. Searchers' words ("who would win") stay in
    // the meta title and description only.
    const sideBySideTitle = t("sideBySideTitle", {animalA: animalA.name, animalB: animalB.name});
    const readMinutes = getReadMinutes([challenge.description, challenge.quickVerdict, ...challenge.shortAnswer, ...challenge.whyThisMatchupIsInteresting, ...challenge.statCategories.flatMap((item) => [item.animalAValue, item.animalBValue, item.takeaway]), ...challenge.scenarioBreakdown.flatMap((item) => [item.verdict, item.explanation]), ...challenge.finalTake, ...challenge.faq.flatMap((item) => [item.question, item.answer])]);

    const relatedSource = getRelatedLocalChallenges(challenge.slug, 4);
    const relatedChallenges = relatedSource.flatMap((entry) => {
        const relatedA = getSpeciesBySlug(entry.animalASlug);
        const relatedB = getSpeciesBySlug(entry.animalBSlug);
        if (!relatedA || !relatedB) {
            return [{
                slug: entry.slug,
                title: t("pairTitle", {animalA: entry.animalASlug.replace(/-/g, " "), animalB: entry.animalBSlug.replace(/-/g, " ")}),
                quickVerdict: entry.quickVerdict,
                animalAName: entry.animalASlug.replace(/-/g, " "),
                animalBName: entry.animalBSlug.replace(/-/g, " "),
                comparisonTypeLabel: t(`comparisonTypes.${entry.comparisonType}`),
                image: entry.featuredImage
            }];
        }
        return [{slug: entry.slug, title: t("pairTitle", {animalA: relatedA.name, animalB: relatedB.name}), quickVerdict: entry.quickVerdict, animalAName: relatedA.name, animalBName: relatedB.name, comparisonTypeLabel: t(`comparisonTypes.${entry.comparisonType}`), image: entry.featuredImage}];
    });
    const staticSystemsItems = getSystemsIntelligenceEntriesForSpeciesSlugs(challenge.systemsSpeciesSlugs || challenge.speciesSlugs).flatMap(({slug: speciesSlug, entry}) => {
        const species = getSpeciesBySlug(speciesSlug);
        return species ? [{slug: speciesSlug, name: species.name, href: `/animals/${originalAnimalSlug(species.slug)}`, entry}] : [];
    });
    const systemsItems = staticSystemsItems.length > 0
        ? staticSystemsItems
        : (challenge.systemsIntelligenceEntries || []).map(({slug: speciesSlug, entry}) => ({
            slug: speciesSlug,
            name: speciesSlug.replace(/-/g, " ").replace(/\b\w/g, (char) => char.toUpperCase()),
            // Some of these animals (a "mouse", a "moth") have no page of their own.
            href: isPublishedAnimalSlug(speciesSlug) ? `/animals/${originalAnimalSlug(speciesSlug)}` : undefined,
            entry
        }));

    const voteTally = EMPTY_VOTE_TALLY;
    const comments: ComparisonComment[] = [];

    // The inline Ask box (CC 2): the animal the page's own scenario column
    // favours speaks, asked how it would beat the other. The page itself
    // still names no winner (WEB-9).
    const askTarget = comparisonAskTarget({
        animalA: {slug: animalA.slug, name: animalA.name},
        animalB: {slug: animalB.slug, name: animalB.name},
        scenarios: challenge.scenarioBreakdown,
        stats: challenge.statCategories
    });
    const askWords = await getInlineAskWords(locale);
    const askAvatarUrl = speciesPictureSrc(askTarget.target.slug);

    const pageUrl = getAbsoluteUrl(locale, `/comparisons/${challenge.slug}`);
    const schemas = [
        {
            "@context": "https://schema.org",
            "@type": "Article",
            headline: sideBySideTitle,
            description: challenge.description,
            datePublished: challenge.publishedAt,
            dateModified: challenge.updatedAt,
            inLanguage: locale,
            url: pageUrl,
            image: getAbsoluteAssetUrl(challenge.featuredImage.src),
            author: {"@type": "Organization", name: "AnimalDex"},
            publisher: {"@type": "Organization", name: "AnimalDex"},
            commentCount: comments.length,
            ...(comments.length
                ? {
                    comment: comments.map((item) => ({
                        "@type": "Comment",
                        text: item.body,
                        dateCreated: item.createdAt,
                        author: {"@type": "Person", name: item.authorName}
                    }))
                }
                : {})
        },
        {"@context": "https://schema.org", "@type": "FAQPage", mainEntity: challenge.faq.map((item) => ({"@type": "Question", name: item.question, acceptedAnswer: {"@type": "Answer", text: item.answer}}))},
        {"@context": "https://schema.org", "@type": "BreadcrumbList", itemListElement: [{"@type": "ListItem", position: 1, name: "AnimalDex", item: getAbsoluteUrl(locale)}, {"@type": "ListItem", position: 2, name: t("title"), item: getAbsoluteUrl(locale, "/comparisons")}, {"@type": "ListItem", position: 3, name: sideBySideTitle, item: pageUrl}]}
    ];

    const speciesCards = [
        {species: animalA, stats: animalAStatsResult.stats},
        {species: animalB, stats: animalBStatsResult.stats}
    ];

    const secondaryLinks = [
        animalA.hasCatalogPage
            ? {href: `/animals/${originalAnimalSlug(animalA.slug)}`, label: t("trackSpecies", {animal: animalA.name})}
            : null,
        animalB.hasCatalogPage
            ? {href: `/animals/${originalAnimalSlug(animalB.slug)}`, label: t("trackSpecies", {animal: animalB.name})}
            : null
    ].filter((link): link is {href: string; label: string} => Boolean(link));

    return (
        <article className="mx-auto flex w-full max-w-[88rem] flex-col gap-9 px-4 pb-12 pt-5 md:px-8 md:pb-20 md:pt-8">
            {/* The animal with the edge speaks for itself (CC 2): the inline box
                under the hero is addressed to it, and so is the drawer. */}
            <AskSubjectBridge
                scope="species"
                slug={askTarget.target.slug}
                name={askTarget.target.name}
                title={askTarget.target.name}
                summary={`${animalA.name} and ${animalB.name}: two ways of surviving.`}
                avatarUrl={askAvatarUrl}
            />
            <script type="application/ld+json" dangerouslySetInnerHTML={{__html: JSON.stringify(schemas)}} />
            <Link
                href="/comparisons"
                className="-mb-4 inline-flex w-fit items-center gap-1.5 whitespace-nowrap text-sm font-semibold text-primary-200 hover:text-primary-100"
            >
                <svg viewBox="0 0 20 20" className="h-4 w-4 shrink-0" fill="none" aria-hidden="true">
                    <path d="M12.5 4.5 7 10l5.5 5.5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
                {t("back")}
            </Link>

            <ChallengeHero challenge={challenge} title={sideBySideTitle} comparisonTypeLabel={t(`comparisonTypes.${challenge.comparisonType}`)} animalAName={animalA.name} animalBName={animalB.name} updatedLabel={t("updated")} updatedValue={formatDate(locale, challenge.updatedAt || challenge.publishedAt)} readTimeLabel={t("minuteRead", {minutes: readMinutes})} quickVerdictLabel={t("twoWaysEyebrow")} />

            {guide ? <MatchupGuideSections guide={guide} /> : null}

            <InlineAskBox
                slug={askTarget.target.slug}
                name={askTarget.target.name}
                question={askTarget.question}
                avatarUrl={askAvatarUrl}
                eyebrow={askWords.eyebrowComparison}
                pageKind="comparison"
                pageSlug={challenge.slug}
                words={askWords}
            />

            {locale === "en" ? (
                <div className="editorial [&>section]:mb-0">
                    <PageVideo
                        type="comparison"
                        slug={challenge.slug}
                        pageTitle={challenge.title}
                        pageDescription={challenge.description}
                        pageUrl={pageUrl}
                        copy={{kicker: "Watch them side by side", blurb: `${animalA.name} and ${animalB.name} in 20 seconds, drawn from the stats on this page.`, footnote: "AI-generated video. The full stats and analysis are below."}}
                    />
                </div>
            ) : null}

            <ComparisonPageNavigation title={sideBySideTitle} labels={{compareAnother: t("compareAnother"), meetAnimals: t("meetAnimalsAction"), jumpStats: t("jumpStats"), share: t("share"), overview: t("navOverview"), winner: t("navWinner"), stats: t("navStats"), scenarios: t("navScenarios"), faq: t("navFaq"), related: t("navRelated")}} />

            {guide ? null : <ChallengeVerdictCard id="winner" title={t("quickVerdictTitle")} description={t("quickVerdictDescription")} summary={challenge.quickVerdict} paragraphs={challenge.shortAnswer} fullAnalysisLabel={t("fullAnalysis")} />}

            {/* The answer first, the page's one app offer right under it. */}
            <PageOffer placement="page_comparisons" utmContent="matchup" uiSource="matchup_offer" language={locale} />

            <ComparisonVotePanel
                slug={challenge.slug}
                animalAName={animalA.name}
                animalBName={animalB.name}
                animalAArtwork={speciesPictureSrc(animalA.slug)}
                animalBArtwork={speciesPictureSrc(animalB.slug)}
                initialTally={voteTally}
                initialVote={null}
                copy={{
                    eyebrow: t("vote.eyebrow"),
                    title: t("vote.title"),
                    description: t("vote.description"),
                    votedLabel: t("vote.voted"),
                    changeHint: t("vote.changeHint"),
                    totalVotes: t("vote.totalVotes", {count: "{count}"}),
                    noVotesYet: t("vote.noVotesYet"),
                    errorMessage: t("vote.error"),
                    rateLimitMessage: t("vote.rateLimited"),
                    votePrompt: t("vote.prompt")
                }}
            />

            {guide ? null : <section className="grid gap-6 border-y border-line-300 py-9 lg:grid-cols-[0.8fr_1.2fr] lg:gap-12">
                <div><p className="text-xs font-black uppercase tracking-[0.22em] text-amber-300">{t("editorialNote")}</p><h2 className="mt-2 font-display text-3xl font-bold text-white md:text-5xl">{t("whyDisagreeTitle")}</h2><p className="mt-4 text-base leading-7 text-ink-200">{challenge.whyThisMatchupIsInteresting[0]}</p></div>
                <div className="grid gap-3 sm:grid-cols-3">
                    {challenge.statCategories.slice(0, 3).map((item, index) => (
                        <article key={item.key} className="border-l-2 border-amber-300/60 bg-gradient-to-r from-amber-500/10 to-transparent p-5"><span className="text-xs font-black text-amber-300">0{index + 1}</span><h3 className="mt-2 text-lg font-bold text-white">{item.label}</h3><p className="mt-2 text-sm leading-6 text-ink-200">{item.takeaway}</p></article>
                    ))}
                </div>
                {challenge.whyThisMatchupIsInteresting.length > 1 ? <details className="lg:col-start-2"><summary className="cursor-pointer font-semibold text-primary-200">{t("fullAnalysis")} +</summary><div className="mt-4 space-y-3">{challenge.whyThisMatchupIsInteresting.slice(1).map((paragraph) => <p key={paragraph} className="text-base leading-7 text-ink-200">{paragraph}</p>)}</div></details> : null}
            </section>}

            <section id="faq" className="scroll-mt-28 grid gap-6 lg:grid-cols-[0.65fr_1.35fr]">
                <div><h2 className="font-display text-3xl font-bold text-white md:text-4xl">{t("faqTitle")}</h2><p className="mt-3 text-ink-200">{t("faqDescription")}</p></div>
                <div className="divide-y divide-line-300  border border-line-300 bg-surface-900/55 px-5 md:px-7">{challenge.faq.map((item) => <details key={item.question} className="group py-5"><summary className="flex cursor-pointer list-none items-center justify-between gap-4 font-semibold text-white marker:hidden">{item.question}<span className="text-primary-300 transition group-open:rotate-45">+</span></summary><p className="mt-3 max-w-3xl text-base leading-7 text-ink-200">{item.answer}</p></details>)}</div>
            </section>

            {guide ? null : <>
            <ChallengeSpeciesStatsComparison title={t("speciesStatsTitle")} description={t("speciesStatsDescription")} animalAName={animalA.name} animalBName={animalB.name} animalAResult={animalAStatsResult} animalBResult={animalBStatsResult} labels={{advantage: t("advantageLabel"), even: t("winnerLabels.even"), dominance: t("dominanceStat"), speed: t("speedStat"), size: t("sizeStat"), intelligence: t("intelligenceStat"), rarity: t("rarityStat")}} />

            <AnimalVsStatTable title={t("statsTitle")} description={t("statsDescription")} animalAName={animalA.name} animalBName={animalB.name} items={challenge.statCategories} labels={{advantage: t("advantageLabel"), takeaway: t("takeawayLabel"), animalAAdvantage: animalA.name, animalBAdvantage: animalB.name, even: t("winnerLabels.even"), depends: t("winnerLabels.depends")}} />

            <section className="space-y-6 py-4">
                <div><p className="text-xs font-black uppercase tracking-[0.22em] text-primary-200">{t("verdictTimelineEyebrow")}</p><h2 className="mt-2 font-display text-3xl font-bold text-white md:text-5xl">{t("verdictTimelineTitle")}</h2></div>
                <div className="relative grid gap-3 md:grid-cols-3 xl:grid-cols-6">{challenge.statCategories.slice(0, 6).map((item, index) => { const name = item.advantage === "animalA" ? animalA.name : item.advantage === "animalB" ? animalB.name : item.advantage === "even" ? t("winnerLabels.even") : t("winnerLabels.depends"); return <article key={item.key} className="relative  border border-line-300 bg-surface-900/65 p-4"><span className={`mb-4 block h-2 w-2 rounded-full ${item.advantage === "animalA" ? "bg-emerald-400" : item.advantage === "animalB" ? "bg-sky-400" : "bg-amber-300"}`} /><p className="text-xs font-bold uppercase tracking-[0.12em] text-ink-300">0{index + 1} · {item.label}</p><p className="mt-2 font-bold text-white">{name}</p></article>; })}</div>
            </section>

            <ScenarioBreakdown title={t("scenarioTitle")} description={t("scenarioDescription")} items={challenge.scenarioBreakdown} labels={{winner: t("scenarioWinnerLabel"), animalA: animalA.name, animalB: animalB.name, draw: t("winnerLabels.draw"), depends: t("winnerLabels.depends"), confidence: t("confidence"), select: t("selectScenario")}} />
            </>}

            <section id="meet-animals" className="scroll-mt-28 space-y-6">
                <div><p className="text-xs font-black uppercase tracking-[0.22em] text-primary-200">{t("fieldProfiles")}</p><h2 className="mt-2 font-display text-3xl font-bold text-white md:text-5xl">{t("exploreAnimalsTitle")}</h2></div>
                <div className="grid gap-5 md:grid-cols-2">{speciesCards.map(({species, stats}) => (
                    <article key={species.slug} className="group overflow-hidden  border border-line-300 bg-surface-900">
                        <div className="h-64 p-5 md:p-6">
                            <SpeciesPicture
                                slug={species.slug}
                                alt={species.name}
                                fit="contain"
                                className="h-full w-full  transition duration-500 group-hover:scale-[1.02]"
                                sizes="(min-width: 768px) 50vw, 100vw"
                            />
                        </div>
                        <div className="space-y-5 p-6 md:p-7">
                            <div className="flex items-start justify-between gap-4">
                                <div>
                                    <h3 className="font-display text-3xl font-bold text-white">{species.name}</h3>
                                    <p className="italic text-ink-300">{species.analysis.scientificName}</p>
                                </div>
                            </div>
                            <p className="line-clamp-2 text-sm leading-6 text-ink-200">{species.analysis.habitat}</p>
                            {guide ? null : <div className="grid grid-cols-3 gap-2 border-y border-line-300 py-4 text-center">
                                <div><span className="block text-xs text-ink-300">{t("animalCategory")}</span><strong className="text-sm text-white">{species.analysis.category}</strong></div>
                                <div><span className="block text-xs text-ink-300">{t("speedStat")}</span><strong className="text-lg text-white">{stats?.speed ?? "—"}</strong></div>
                                <div><span className="block text-xs text-ink-300">{t("sizeStat")}</span><strong className="text-lg text-white">{stats?.size ?? "—"}</strong></div>
                            </div>}
                            {species.hasCatalogPage ? (
                                <Link href={`/animals/${originalAnimalSlug(species.slug)}`} className="inline-flex whitespace-nowrap font-bold text-primary-200 hover:text-primary-100" underline>{t("readSpecies")}</Link>
                            ) : (
                                <p className="text-sm text-ink-300">Species guide coming soon.</p>
                            )}
                        </div>
                    </article>
                ))}</div>
            </section>

            <SystemsIntelligenceSection items={systemsItems} labels={{title: t("systemsIntelligenceTitle"), description: t("systemsIntelligenceDescription"), systemRole: t("systemRoleLabel"), specializedHardware: t("specializedHardwareLabel"), systemsScript: t("systemsScriptLabel"), strategicInsight: t("strategicInsightLabel"), readSpeciesGuide: t("readSpeciesGuide")}} />

            {guide ? null : <ChallengeVerdictCard title={t("finalTakeTitle")} summary={challenge.finalTake[0]} paragraphs={challenge.finalTake.slice(1)} fullAnalysisLabel={t("fullAnalysis")} />}

            {/* Ask them both (WEB-9): the same problem to each animal, and they won't agree. */}
            <IntentCtaCard
                title={t("ctaAskBothTitle")}
                description={t("ctaAskBothDescription", {animalA: animalA.name, animalB: animalB.name})}
                buttonLabel={t("ctaTalkTo", {animal: animalA.name})}
                buttonHref={`/talk/${animalA.slug}`}
                secondaryLinks={[{href: `/talk/${animalB.slug}`, label: t("ctaTalkTo", {animal: animalB.name})}, ...secondaryLinks]}
            />


            <ComparisonComments
                slug={challenge.slug}
                signInHref={`/account?next=${encodeURIComponent(`/comparisons/${challenge.slug}#comments`)}`}
                isSignedIn={false}
                initialComments={comments}
                maxLength={COMMENT_MAX_LENGTH}
                copy={{
                    eyebrow: t("comments.eyebrow"),
                    title: t("comments.title"),
                    description: t("comments.description"),
                    placeholder: t("comments.placeholder"),
                    submit: t("comments.submit"),
                    submitting: t("comments.submitting"),
                    signedOutPrompt: t("comments.signedOutPrompt"),
                    signIn: t("comments.signIn"),
                    empty: t("comments.empty"),
                    delete: t("comments.delete"),
                    report: t("comments.report"),
                    reported: t("comments.reported"),
                    errorMessage: t("comments.error"),
                    rateLimitMessage: t("comments.rateLimited"),
                    tooShort: t("comments.tooShort"),
                    remaining: t("comments.remaining", {count: "{count}"}),
                    linksStrippedHint: t("comments.linksStripped")
                }}
            />

            <RelatedChallengesSection title={t("relatedTitle")} description={t("relatedDescription")} readChallengeLabel={t("readChallenge")} items={relatedChallenges} />

            {challenge.relatedArticles && challenge.relatedArticles.length > 0 ? (
                <section className="flex flex-col gap-4">
                    <div className="flex flex-col gap-2">
                        <h2 className="font-display text-3xl font-bold text-white md:text-4xl">{t("relatedArticlesTitle")}</h2>
                        <p className="max-w-4xl text-base leading-7 text-ink-300 md:text-lg">{t("relatedArticlesDescription")}</p>
                    </div>
                    <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
                        {challenge.relatedArticles.map((post) => (
                            <article key={post.slug} className="flex flex-col gap-3 rounded-lg border border-line-300 bg-surface-900/75 p-5">
                                <h3 className="break-words font-display text-2xl font-bold leading-tight text-white">
                                    <Link href={`/blog/${post.slug}`} className="transition-colors hover:text-primary-100">{post.title}</Link>
                                </h3>
                                <p className="text-sm leading-6 text-ink-200">{post.description}</p>
                                <Link href={`/blog/${post.slug}`} className="mt-auto w-fit text-sm font-semibold text-primary-200 transition-colors hover:text-primary-100" underline>{t("readArticle")}</Link>
                            </article>
                        ))}
                    </div>
                </section>
            ) : null}
        </article>
    );
}
