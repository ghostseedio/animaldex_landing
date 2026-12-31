import {loadLocaleMessages} from "@/loaders/locale";
import {seasonWordsOf} from "@/lib/season-words";
import {arkWeekWordsOf} from "@/lib/ark-week/words";
import {weekRules} from "@/lib/ark-week/how";
import {loadArkWeek, ARK_WEEK_WRITTEN} from "@/lib/ark-week/on";
import type {ReactNode} from "react";
import Link from "@/app/[locale]/_components/link";
import FaqList from "@/app/[locale]/(composited)/_components/faq-list";
import StoreLinks from "@/app/[locale]/(composited)/_components/store-links";
import TextPage, {LinkRow, Paragraphs, TEXT_LOOK, TextSection} from "@/components/seo/text-page";
import {arkFoodChainPage} from "@/data/ark-food-chain";
import {readArkLandingSummary} from "@/data/ark-landing";
import {readPublicArk} from "@/data/ark-public";
import {readArkSurvivalReport} from "@/data/ark-rankings";
import {getSpeciesPictureName, speciesPictureSrc} from "@/data/species-artwork-index";
import {arkNamedIconUrl} from "@/lib/ark-named-icon";
import {arkFocusPath, arkPercent, arkSafestPlace} from "@/lib/ark-rankings-text";
import {arkSpeciesCounts} from "@/lib/ark-seo";
import {
    ANIMAL_SURVIVAL_PATH,
    ARK_FOOD_CHAIN_PATH,
    ARK_HOW_IT_WORKS_PATH,
    ARK_PATH,
    ARK_RENDER_IMAGE,
    SIMULATION_PAGES_UPDATED,
    SURVIVAL_PAGE_UPDATED,
    arkCountsLine,
    arkPageImage
} from "@/lib/seo/ark-pages";
import {SIMULATION_PAGES, simulationFaq, survivalAtRisk, survivalSummary, type SimulationPageId} from "@/lib/seo/simulation-pages";
import {isSeoSsgRemoteForbidden} from "@/lib/seo-ssg-remote-guard";
import {breadcrumbJsonLd, webPageJsonLd, type JsonLd} from "@/lib/seo/structured-data";
import {getAbsoluteUrl} from "@/lib/site";
import {getArkWords} from "@/loaders/ark-words";
import {getPageWords, word} from "@/loaders/page-words";

/**
 * /animal-simulation and /ecosystem-simulation (SEO audit 2026-11-27): the pages for people searching for an animal
 * or ecosystem simulation. The Ark is one, and the App Store listing is named "Animal Simulator", yet no page on the
 * site said either phrase. The owner wants the home page and /ark kept visual, so the words live here: what the
 * simulation is, what it runs, and what it is not, with the Ark's live figures (the public read and the public event
 * log, the same reads the home page uses; the log is never read during the build), a real render of the world that opens it, and the questions people ask.
 *
 * /animal-survival (the "animal survival" audit, same day) adds the week's survival from the survival ranking's own
 * report (`readArkSurvivalReport`, built once an hour per process): the share still alive, deaths by cause, the safest
 * place and the vertebrate species closest to the end. That route is rendered on its first request, never in the build.
 *
 * Every rule stated here is one /ark/how-it-works states; nothing is claimed that the Ark does not do. English and
 * Indonesian. Server-rendered, cached an hour.
 */

const SECTION_PARAGRAPHS = ["p1", "p2"] as const;
const RUNS = ["food", "breeding", "life", "seasons", "islands"] as const;
/** On a wide screen the sections stand two beside each other; these take the whole width. */
const FULL_WIDTH: readonly string[] = ["what", "runs", "real"];
const TOP_SPECIES = 12;
const SURVIVAL_RANKING_PATH = "/tier-list/ark-survival";

function count(value: number, locale: string) {
    return value.toLocaleString(locale === "id" ? "id-ID" : "en-US");
}

/** Numbers from the live Ark, each over what it counts. */
function Numbers({items, className}: {items: Array<[value: string, label: string]>; className: string}) {
    return (
        <dl className={`grid gap-x-4 gap-y-5 ${className} [&>div]:flex [&>div]:min-w-0 [&>div]:flex-col-reverse [&>div]:justify-end [&>div]:gap-1 [&_dd]:font-display [&_dd]:text-3xl [&_dd]:font-bold [&_dd]:leading-none [&_dd]:tabular-nums [&_dd]:text-white md:[&_dd]:text-4xl [&_dt]:text-[0.9375rem] [&_dt]:leading-5 [&_dt]:text-ink-300`}>
            {items.map(([value, label]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
        </dl>
    );
}

/** Kinds aboard with their own drawing (or the Ark's figure: never a relative's), their name and how many there are. */
function Kinds({title, note, items}: {title: string; note?: string; items: Array<{slug: string; name: string; count: string; href: string | null}>}) {
    return (
        <div className="mt-4">
            <h3 className="part-title-sm">{title}</h3>
            {note ? <p className="part-intro">{note}</p> : null}
            <ul className="tiles tiles-small mt-4">
                {items.map(({slug, name, count: aboard, href}) => {
                    const tile: ReactNode = (
                        <>
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img loading="lazy" src={getSpeciesPictureName(slug) ? speciesPictureSrc(slug) : arkNamedIconUrl(slug)} alt="" decoding="async" />
                            <p>{name}</p>
                            <p>{aboard}</p>
                        </>
                    );
                    return <li key={slug}>{href ? <Link href={href}>{tile}</Link> : tile}</li>;
                })}
            </ul>
        </div>
    );
}

function Rows({links}: {links: Array<{href: string; label: string}>}) {
    return (
        <ul className="rows mt-4">
            {links.map((link) => <li key={link.href}><Link href={link.href} className="row font-semibold text-white">{link.label}</Link></li>)}
        </ul>
    );
}

/** The links that belong to a section, big enough for a finger. */
function SectionLinks({links}: {links: Array<{href: string; label: string}>}) {
    return (
        <p className="mt-2 flex flex-wrap gap-2">
            {links.map((link) => <Link key={link.href} href={link.href} className="btn btn-second btn-sm">{link.label}</Link>)}
        </p>
    );
}

async function WeekSimulationPage({locale, id}: {locale: string; id: SimulationPageId}) {
    const config = SIMULATION_PAGES[id];
    const [page, seo, messages] = await Promise.all([getPageWords(locale, `pages.${id}`), getPageWords(locale, "seo"), loadLocaleMessages(locale)]);
    const words = arkWeekWordsOf(messages.arkWeek), rules = weekRules(words, seasonWordsOf(messages.appSeason));
    const crumbs = [{name: word(seo, "breadcrumbHome"), href: "/"}, {name: word(seo, "breadcrumbArk"), href: ARK_PATH}, {name: word(page, "breadcrumb"), href: config.path}];
    return (
        <TextPage
            crumbs={crumbs}
            crumbsLabel={word(seo, "breadcrumbLabel")}
            title={word(page, "title")}
            intro={<p>{words.aboutBody}</p>}
            action={<LinkRow links={[{href: ARK_PATH, label: word(page, "openArk"), primary: true}, {href: ARK_HOW_IT_WORKS_PATH, label: word(page, "howLink")}]} />}
            jsonLd={[
                webPageJsonLd({locale, path: config.path, name: word(page, "title"), description: word(page, "metaDescription"), image: arkPageImage(), dateModified: ARK_WEEK_WRITTEN}),
                breadcrumbJsonLd(locale, crumbs.map((crumb) => ({name: crumb.name, path: crumb.href})))
            ]}
        >
            <TextSection id="week" title={words.weekTitle}>
                <p className={TEXT_LOOK}>{words.weekIntro}</p>
                <ul className="flex max-w-[44rem] list-disc flex-col gap-2 pl-5">{rules.map((rule) => <li key={rule}>{rule}</li>)}</ul>
            </TextSection>
        </TextPage>
    );
}

export default async function SimulationPage({locale, id}: {locale: string; id: SimulationPageId}) {
    const config = SIMULATION_PAGES[id];
    // (With the weekly Ark these pages tell the week: the counts, the day's births and deaths and the food chain were the Ark of before.)
    if (await loadArkWeek()) return WeekSimulationPage({locale, id});
    const remote = !isSeoSsgRemoteForbidden();
    const [page, seo, {words: ark}, snapshot, summary, report] = await Promise.all([
        getPageWords(locale, `pages.${id}`),
        getPageWords(locale, "seo"),
        getArkWords(locale),
        readPublicArk(3600),
        // The last day's figures come from the Ark's event log, a long read on a cold process: never during the build
        // (the page then shows the counts alone, and gains the day's figures at its first hourly refresh on the server).
        config.day && remote ? readArkLandingSummary().catch(() => null) : null,
        config.survival && remote ? readArkSurvivalReport().catch(() => null) : null
    ]);
    const other = config.other;
    const week = survivalSummary(report?.survival ?? null);
    const safest = report?.survival ? arkSafestPlace(report.survival) : null;
    const atRisk = survivalAtRisk(report?.risk ?? null);
    const places = (ark.rankings?.places ?? {}) as Record<string, string>;
    const posts = Object.entries(config.posts ?? {});
    const crumbs = [
        {name: word(seo, "breadcrumbHome"), href: "/"},
        {name: word(seo, "breadcrumbArk"), href: ARK_PATH},
        {name: word(page, "breadcrumb"), href: config.path}
    ];
    const faq = simulationFaq((key) => word(page, `faq.${key}`));
    const counts = snapshot?.counts.animals ? snapshot.counts : null;
    const today = summary?.available ? summary.today : null;
    const top = config.topSpecies ? arkSpeciesCounts(snapshot).slice(0, TOP_SPECIES) : [];

    const jsonLd: JsonLd[] = [
        webPageJsonLd({
            locale,
            path: config.path,
            name: word(page, "title"),
            description: word(page, "metaDescription"),
            image: arkPageImage(),
            dateModified: config.survival ? SURVIVAL_PAGE_UPDATED : SIMULATION_PAGES_UPDATED,
            about: config.topics.map((name) => ({"@type": "Thing", name})),
            // The simulation itself is the Ark: the same entity /ark declares.
            mainEntity: {"@type": "WebApplication", "@id": `${getAbsoluteUrl("en", ARK_PATH)}#ark`, name: "AnimalDex Ark", url: getAbsoluteUrl(locale, ARK_PATH)}
        }),
        breadcrumbJsonLd(locale, crumbs.map((crumb) => ({name: crumb.name, path: crumb.href}))),
        {
            "@context": "https://schema.org",
            "@type": "FAQPage",
            mainEntity: faq.map((item) => ({"@type": "Question", name: item.question, acceptedAnswer: {"@type": "Answer", text: item.answer}}))
        }
    ];

    const languageTag = locale === "id" ? "id-ID" : "en-US";

    return (
        <TextPage
            crumbs={crumbs}
            crumbsLabel={word(seo, "breadcrumbLabel")}
            title={word(page, "title")}
            intro={<p>{word(page, "intro")}</p>}
            live={arkCountsLine(snapshot, word(page, "live"), word(page, "unavailable"), ark, locale)}
            picture={(
                <figure>
                    <Link href={ARK_PATH} aria-label={word(page, "openArk")} className="block">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={ARK_RENDER_IMAGE} alt={word(seo, "arkImageAlt")} width={1200} height={630} className="h-auto w-full rounded-control" />
                    </Link>
                    <figcaption className="label-sm mt-2">{word(page, "heroCaption")}</figcaption>
                </figure>
            )}
            action={(
                <LinkRow
                    links={[
                        {href: ARK_PATH, label: word(page, "openArk"), primary: true},
                        {href: ARK_HOW_IT_WORKS_PATH, label: word(page, "howLink")}
                    ]}
                />
            )}
            jsonLd={jsonLd}
        >
            {counts ? (
                <TextSection id="live" title={word(page, "statsTitle")}>
                    <div className="mt-2 grid items-end gap-x-16 gap-y-8 lg:grid-cols-2">
                        <Numbers
                            className="grid-cols-3"
                            items={[
                                [count(counts.animals, locale), word(page, "statAnimals")],
                                [count(counts.species, locale), word(page, "statSpecies")],
                                [count(counts.founders, locale), word(page, "statPeople")]
                            ]}
                        />
                        {today ? (
                            <div>
                                <h3 className="label mb-3">{word(page, "dayTitle")}</h3>
                                <Numbers
                                    className="grid-cols-2 sm:grid-cols-4"
                                    items={[
                                        [count(today.births, locale), word(page, "statBorn")],
                                        [count(today.arrivals, locale), word(page, "statArrived")],
                                        [count(today.meals, locale), word(page, "statMeals")],
                                        [count(today.deaths, locale), word(page, "statDied")]
                                    ]}
                                />
                            </div>
                        ) : null}
                    </div>
                </TextSection>
            ) : null}

            {week ? (
                <TextSection id="week" title={word(page, "weekTitle")}>
                    <Numbers
                        className="mt-2 max-w-4xl grid-cols-2 sm:grid-cols-4"
                        items={[
                            [arkPercent(week.share, languageTag, 1), word(page, "statShare")],
                            [count(week.old, locale), word(page, "statOld")],
                            [count(week.eaten, locale), word(page, "statEaten")],
                            [count(week.starved, locale), word(page, "statStarved")]
                        ]}
                    />
                    <p className={`mt-2 ${TEXT_LOOK}`}>{word(page, "weekNote")}</p>
                    {safest && safest.share !== null && places[safest.place] ? (
                        <p className={TEXT_LOOK}>
                            {word(page, "safest", {place: places[safest.place], percent: arkPercent(safest.share, languageTag, 1)})}
                        </p>
                    ) : null}
                    {atRisk.length ? (
                        <Kinds
                            title={word(page, "riskTitle")}
                            note={word(page, "riskNote")}
                            items={atRisk.map((kind) => ({slug: kind.slug, name: kind.name, count: count(kind.aboard, locale), href: arkFocusPath(kind.slug)}))}
                        />
                    ) : null}
                    <SectionLinks
                        links={[
                            {href: SURVIVAL_RANKING_PATH, label: word(page, "rankingLink")},
                            ...(config.posts?.rates ? [{href: config.posts.rates, label: word(page, "posts.rates")}] : [])
                        ]}
                    />
                </TextSection>
            ) : null}

            <div className="grid items-start gap-x-16 gap-y-12 md:gap-y-16 lg:grid-cols-2">
                {config.sections.map((section) => {
                    const across = FULL_WIDTH.includes(section);
                    return (
                        <TextSection key={section} id={section} title={word(page, `sections.${section}.title`)} className={across ? "lg:col-span-2" : ""}>
                            {section === "runs" ? (
                                <dl className="mt-1 grid gap-x-16 gap-y-6 md:grid-cols-2 [&_dd]:mt-1 [&_dd]:text-[1.0625rem] [&_dd]:leading-7 [&_dd]:text-ink-200 [&_dt]:text-lg [&_dt]:font-semibold [&_dt]:text-white">
                                    {RUNS.map((item) => (
                                        <div key={item} className="max-w-[44rem]">
                                            <dt>{word(page, `sections.runs.${item}Title`)}</dt>
                                            <dd>{word(page, `sections.runs.${item}Body`)}</dd>
                                        </div>
                                    ))}
                                </dl>
                            ) : (
                                <div className={`flex flex-col gap-3 ${across ? "lg:grid lg:grid-cols-2 lg:gap-x-16" : ""}`}>
                                    <Paragraphs items={SECTION_PARAGRAPHS.map((key) => word(page, `sections.${section}.${key}`))} />
                                </div>
                            )}
                            {section === "real" && top.length ? (
                                <Kinds
                                    title={word(page, "topTitle")}
                                    items={top.map((species) => ({slug: species.slug, name: species.name, count: count(species.count, locale), href: arkFoodChainPage(species.slug)}))}
                                />
                            ) : null}
                            {section === "food" ? <SectionLinks links={[{href: ARK_FOOD_CHAIN_PATH, label: word(page, "foodLink")}]} /> : null}
                            {section === "strategies" && posts.length ? (
                                <Rows links={posts.filter(([key]) => key !== "rates").map(([key, href]) => ({href, label: word(page, `posts.${key}`)}))} />
                            ) : null}
                            {section === "populations" ? (
                                <SectionLinks
                                    links={[
                                        {href: ANIMAL_SURVIVAL_PATH, label: word(page, "survivalPageLink")},
                                        {href: SURVIVAL_RANKING_PATH, label: word(page, "survivalLink")},
                                        {href: "/tier-list/ark-fastest-breeders", label: word(page, "breedersLink")}
                                    ]}
                                />
                            ) : null}
                        </TextSection>
                    );
                })}
            </div>

            <div id="faq" className="scroll-mt-28"><FaqList title={word(page, "faqTitle")} items={faq} /></div>

            <section aria-labelledby="simulation-links" className="max-w-3xl">
                <h2 id="simulation-links" className="part-title">{word(page, "linksTitle")}</h2>
                <p className="part-intro">{word(page, "linksBody")}</p>
                <Link href={ARK_PATH} className="btn btn-main mt-5">{word(page, "openArk")}</Link>
                <StoreLinks variant="text" className="!mt-2 -ml-4 !justify-start" />
                <Rows
                    links={[
                        {href: other, label: word(page, "otherLink")},
                        ...(config.survival
                            ? [{href: SURVIVAL_RANKING_PATH, label: word(page, "rankingLink")}]
                            : [{href: ANIMAL_SURVIVAL_PATH, label: word(page, "survivalPageLink")}]),
                        {href: ARK_HOW_IT_WORKS_PATH, label: word(page, "howLink")},
                        {href: ARK_FOOD_CHAIN_PATH, label: word(page, "foodLink")}
                    ]}
                />
            </section>
        </TextPage>
    );
}
