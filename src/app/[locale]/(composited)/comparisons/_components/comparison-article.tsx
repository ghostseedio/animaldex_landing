import Image from "next/image";
import PageVideo from "@/app/[locale]/(composited)/_components/page-video/page-video";
import {AskSubjectBridge} from "@/components/ask-animaldex/ask-animaldex-provider";
import Link from "@/app/[locale]/_components/link";
import FaqList from "@/app/[locale]/(composited)/_components/faq-list";
import NextLinks from "@/app/[locale]/(composited)/_components/next-links";
import SpeciesEncyclopediaNav from "@/app/[locale]/(composited)/animals/[slug]/species-encyclopedia-nav";
import SpeciesPicture from "@/app/[locale]/(composited)/animals/species-picture";
import ChallengeHero from "@/app/[locale]/(composited)/challenges/_components/challenge-hero";
import ComparisonFolds from "@/app/[locale]/(composited)/comparisons/_components/comparison-folds";
import ComparisonStats from "@/app/[locale]/(composited)/comparisons/_components/comparison-stats";
import SystemsIntelligenceSection from "@/app/[locale]/(composited)/_components/systems-intelligence-section";
import ComparisonVotePanel from "@/app/[locale]/(composited)/comparisons/[slug]/_components/comparison-vote-panel";
import ComparisonComments from "@/app/[locale]/(composited)/comparisons/[slug]/_components/comparison-comments";
import {COMMENT_MAX_LENGTH, EMPTY_VOTE_TALLY} from "@/data/comparison-engagement";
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
import ShareVideoButton from "@/components/video-page/share-video-button";
import {publishedAnimalAddress} from "@/lib/published-seo-slugs";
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

function formatDate(locale: string, date: string) {
    return new Intl.DateTimeFormat(locale, {dateStyle: "medium"}).format(new Date(date));
}

/** A verdict of up to 200 words: its first sentences stand on the page, the rest opens with the full explanation. */
function splitVerdict(verdict: string): [lead: string, rest: string] {
    const sentences = verdict.trim().match(/.+?[.!?](?=\s|$)|.+$/g) ?? [verdict];
    let lead = "";
    let taken = 0;
    for (const sentence of sentences) {
        if (taken && (lead + sentence).split(/\s+/).length > 45) break;
        lead += sentence;
        taken += 1;
    }
    return [lead.trim(), sentences.slice(taken).join("").trim()];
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
    const relatedSource = getRelatedLocalChallenges(challenge.slug, 4);
    const relatedChallenges = relatedSource.map((entry) => ({
        slug: entry.slug,
        title: t("pairTitle", {
            animalA: getSpeciesBySlug(entry.animalASlug)?.name ?? entry.animalASlug.replace(/-/g, " "),
            animalB: getSpeciesBySlug(entry.animalBSlug)?.name ?? entry.animalBSlug.replace(/-/g, " ")
        }),
        image: entry.featuredImage
    }));
    const staticSystemsItems = getSystemsIntelligenceEntriesForSpeciesSlugs(challenge.systemsSpeciesSlugs || challenge.speciesSlugs).flatMap(({slug: speciesSlug, entry}) => {
        const species = getSpeciesBySlug(speciesSlug);
        return species ? [{slug: speciesSlug, name: species.name, href: `/animals/${originalAnimalSlug(species.slug)}`, entry}] : [];
    });
    const systemsItems = staticSystemsItems.length > 0
        ? staticSystemsItems
        : (challenge.systemsIntelligenceEntries || []).map(({slug, entry}) => {
            // Some of these animals (a "mouse", a "moth") have no page of their own.
            const page = publishedAnimalAddress(slug), speciesSlug = page ?? slug;
            return {
                slug: speciesSlug,
                name: speciesSlug.replace(/-/g, " ").replace(/\b\w/g, (char) => char.toUpperCase()),
                href: page ? `/animals/${originalAnimalSlug(page)}` : undefined,
                entry
            };
        });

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
            // (The page is a static file: a reader's comments are read in the browser.)
            commentCount: 0
        },
        {"@context": "https://schema.org", "@type": "FAQPage", mainEntity: challenge.faq.map((item) => ({"@type": "Question", name: item.question, acceptedAnswer: {"@type": "Answer", text: item.answer}}))},
        {"@context": "https://schema.org", "@type": "BreadcrumbList", itemListElement: [{"@type": "ListItem", position: 1, name: "AnimalDex", item: getAbsoluteUrl(locale)}, {"@type": "ListItem", position: 2, name: t("title"), item: getAbsoluteUrl(locale, "/comparisons")}, {"@type": "ListItem", position: 3, name: sideBySideTitle, item: pageUrl}]}
    ];

    const pictureA = speciesPictureSrc(animalA.slug);
    const pictureB = speciesPictureSrc(animalB.slug);
    /** Who has the edge in a trait or a setting: an animal with its drawing, or that it depends. */
    const edgeOf = (side: string) => side === "animalA"
        ? {name: animalA.name, picture: pictureA}
        : side === "animalB"
            ? {name: animalB.name, picture: pictureB}
            : {name: side === "even" ? t("winnerLabels.even") : side === "draw" ? t("winnerLabels.draw") : t("winnerLabels.depends")};
    const [verdict, verdictRest] = splitVerdict(challenge.quickVerdict);
    const jumps = [{id: "meet-animals", label: t("ctaAskBothTitle")}, {id: "faq", label: t("navFaq")}, {id: "related", label: t("navRelated")}];

    return (
        <article className="page flex flex-col gap-12 md:gap-20">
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

            <div>
                <nav className="mb-4"><Link href="/comparisons" className="link">{t("back")}</Link></nav>
                <ChallengeHero challenge={challenge} title={sideBySideTitle} updated={`${t("updated")} ${formatDate(locale, challenge.updatedAt || challenge.publishedAt)}`}>
                    <ShareVideoButton url={pageUrl} title={sideBySideTitle} label={t("share")} copiedLabel={t("copied")} className="btn btn-second btn-sm" />
                </ChallengeHero>
            </div>

            {guide ? (
                <>
                    <SpeciesEncyclopediaNav label={t("onThisPage")} items={[{id: guide.table.id ?? "stats", label: t("navStats")}, {id: "scenarios", label: t("navScenarios")}, ...jumps]} />
                    <MatchupGuideSections guide={guide} />
                </>
            ) : null}

            <div className="grid grid-cols-1 items-start gap-10 lg:grid-cols-2 lg:gap-14">
                <div className="lg:order-last">
                    <InlineAskBox
                        slug={askTarget.target.slug}
                        name={askTarget.target.name}
                        question={askTarget.question}
                        avatarUrl={askAvatarUrl}
                        pageKind="comparison"
                        pageSlug={challenge.slug}
                        words={askWords}
                    />
                </div>
                <div>
                    {guide ? null : <section id="in-short" className="scroll-mt-24">
                        <h2 className="part-title">{t("quickVerdictTitle")}</h2>
                        <p className="mt-3 text-lg leading-8 text-ink-100">{verdict}</p>
                        <details className="fold mt-4 border-t border-white/10">
                            <summary><h3>{t("fullAnalysis")}</h3></summary>
                            <div className="space-y-3">{[verdictRest, ...challenge.shortAnswer].filter(Boolean).map((paragraph) => <p key={paragraph}>{paragraph}</p>)}</div>
                        </details>
                    </section>}
                    {/* The answer first, the page's one app offer right under it. */}
                    <PageOffer placement="page_comparisons" utmContent="matchup" uiSource="matchup_offer" language={locale} className="mt-6" />
                </div>
            </div>

            {locale === "en" ? (
                <div className="editorial empty:hidden [&>section]:mb-0">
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

            {guide ? null : <div className="flex flex-col gap-8 md:gap-10">
                <SpeciesEncyclopediaNav
                    label={t("onThisPage")}
                    items={[{id: "stats", label: t("navStats")}, {id: "traits", label: t("navTraits")}, {id: "scenarios", label: t("navScenarios")}, ...jumps]}
                />
                <ComparisonStats
                    title={t("speciesStatsTitle")}
                    intro={t("speciesStatsDescription")}
                    animals={[
                        {slug: animalA.slug, name: animalA.name, picture: pictureA, stats: animalAStatsResult.stats},
                        {slug: animalB.slug, name: animalB.name, picture: pictureB, stats: animalBStatsResult.stats}
                    ]}
                    labels={{dominance: t("dominanceStat"), speed: t("speedStat"), size: t("sizeStat"), intelligence: t("intelligenceStat"), rarity: t("rarityStat")}}
                />
            </div>}

            {guide ? null : <div className="grid grid-cols-1 items-start gap-12 lg:grid-cols-2 lg:gap-14">
                <ComparisonFolds
                    id="traits"
                    title={t("statsTitle")}
                    intro={t("statsDescription")}
                    edgeLabel={t("advantageLabel")}
                    items={challenge.statCategories.map((item) => ({
                        key: item.key,
                        title: item.label,
                        edge: edgeOf(item.advantage),
                        body: (
                            <dl className="space-y-2 [&_dt]:font-semibold [&_dt]:text-white">
                                <div><dt>{animalA.name}</dt><dd>{item.animalAValue}</dd></div>
                                <div><dt>{animalB.name}</dt><dd>{item.animalBValue}</dd></div>
                                <div><dt>{t("takeawayLabel")}</dt><dd>{item.takeaway}</dd></div>
                            </dl>
                        )
                    }))}
                />
                <ComparisonFolds
                    id="scenarios"
                    title={t("scenarioTitle")}
                    intro={t("scenarioDescription")}
                    edgeLabel={t("scenarioWinnerLabel")}
                    items={challenge.scenarioBreakdown.map((item) => ({
                        key: item.slug,
                        title: item.title,
                        edge: edgeOf(item.winner),
                        body: (
                            <>
                                <p className="font-semibold text-white">{item.verdict}</p>
                                <p className="mt-1">{item.explanation}</p>
                            </>
                        )
                    }))}
                />
            </div>}

            {guide ? null : <div className="grid grid-cols-1 items-start gap-12 lg:grid-cols-2 lg:gap-14">
                {([[t("whyDisagreeTitle"), challenge.whyThisMatchupIsInteresting], [t("finalTakeTitle"), challenge.finalTake]] as const).map(([title, paragraphs]) => (
                    <section key={title}>
                        <h2 className="part-title">{title}</h2>
                        <div className="mt-3 max-w-[44rem] space-y-3 text-[1.0625rem] leading-7 text-ink-200">{paragraphs.map((paragraph) => <p key={paragraph}>{paragraph}</p>)}</div>
                    </section>
                ))}
            </div>}

            {/* Ask them both (WEB-9): the same problem to each animal, and they won't agree. */}
            <section id="meet-animals" className="scroll-mt-24">
                <h2 className="part-title">{t("ctaAskBothTitle")}</h2>
                <p className="part-intro">{t("ctaAskBothDescription", {animalA: animalA.name, animalB: animalB.name})}</p>
                <ul className="mt-5 grid max-w-4xl grid-cols-2 gap-x-3 sm:gap-x-6">
                    {[animalA, animalB].map((species) => (
                        <li key={species.slug} className="flex min-w-0 flex-col">
                            <SpeciesPicture slug={species.slug} alt={species.name} fit="contain" className="aspect-square w-full rounded-control sm:aspect-[4/3]" sizes="(min-width: 640px) 27rem, 46vw" />
                            <h3 className="mt-3 font-sans text-[1.0625rem] font-semibold leading-snug text-white">{species.name}</h3>
                            <p className="mt-0.5 text-[0.9375rem] leading-5 text-ink-300"><i>{species.analysis.scientificName}</i></p>
                            <p className="mb-4 mt-2 line-clamp-3 text-[0.9375rem] leading-5 text-ink-200">{species.analysis.habitat}</p>
                            <Link href={`/talk/${species.slug}`} className="btn btn-main mt-auto">{t("ctaTalkTo", {animal: species.name})}</Link>
                            {species.hasCatalogPage ? <Link href={`/animals/${originalAnimalSlug(species.slug)}`} className="btn btn-text">{t("trackSpecies", {animal: species.name})}</Link> : null}
                        </li>
                    ))}
                </ul>
            </section>

            <SystemsIntelligenceSection items={systemsItems} labels={{title: t("systemsIntelligenceTitle"), systemRole: t("systemRoleLabel"), specializedHardware: t("specializedHardwareLabel"), systemsScript: t("systemsScriptLabel"), strategicInsight: t("strategicInsightLabel"), readSpeciesGuide: t("readSpeciesGuide")}} />

            <div className="grid grid-cols-1 items-start gap-12 lg:grid-cols-2 lg:gap-14">
                <div id="faq" className="scroll-mt-24"><FaqList title={t("faqTitle")} items={challenge.faq} /></div>
                <div>
                    <ComparisonVotePanel
                        slug={challenge.slug}
                        animalAName={animalA.name}
                        animalBName={animalB.name}
                        animalAArtwork={pictureA}
                        animalBArtwork={pictureB}
                        initialTally={EMPTY_VOTE_TALLY}
                        initialVote={null}
                        copy={{
                            title: t("vote.title"),
                            description: t("vote.description"),
                            votedLabel: t("vote.voted"),
                            changeHint: t("vote.changeHint"),
                            totalVotes: t("vote.totalVotes", {count: "{count}"}),
                            errorMessage: t("vote.error"),
                            rateLimitMessage: t("vote.rateLimited"),
                            votePrompt: t("vote.prompt")
                        }}
                    />
                    <ComparisonComments
                        slug={challenge.slug}
                        signInHref={`/account?next=${encodeURIComponent(`/comparisons/${challenge.slug}#comments`)}`}
                        maxLength={COMMENT_MAX_LENGTH}
                        copy={{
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
                </div>
            </div>

            <section id="related" className="scroll-mt-24">
                <h2 className="part-title">{t("relatedTitle")}</h2>
                {relatedChallenges.length ? (
                    <ul className="tiles tiles-photo mt-5 md:grid-cols-4 md:gap-x-4 [&_img]:aspect-video">
                        {relatedChallenges.map((item) => (
                            <li key={item.slug}>
                                <Link href={`/comparisons/${item.slug}`}>
                                    <Image src={item.image.src} alt={item.image.alt} width={item.image.width} height={item.image.height} sizes="(min-width: 768px) 21rem, 46vw" />
                                    <h3>{item.title}</h3>
                                </Link>
                            </li>
                        ))}
                    </ul>
                ) : null}
                <p className="mt-6"><Link href="/comparisons" className="btn btn-second">{t("compareAnother")}</Link></p>
            </section>

            {challenge.relatedArticles?.length ? (
                <NextLinks title={t("relatedArticlesTitle")} links={challenge.relatedArticles.map((post) => ({href: `/blog/${post.slug}`, label: post.title, note: post.description}))} />
            ) : null}
        </article>
    );
}
