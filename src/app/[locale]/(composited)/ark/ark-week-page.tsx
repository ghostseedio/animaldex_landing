import type {ReactNode} from "react";
import {ArkMenuFill} from "@/app/[locale]/(composited)/_components/header-ark-section";
import NextLinks from "@/app/[locale]/(composited)/_components/next-links";
import ArkCredits from "@/app/[locale]/(composited)/ark/ark-credits";
import ArkSpeciesList from "@/app/[locale]/(composited)/ark/ark-species-list";
import Link from "@/app/[locale]/_components/link";
import ArkFoodChainSection from "@/components/ark/ark-food-chain-section";
import {WeekRules} from "@/components/ark-week/week-blocks";
import WeekHall from "@/components/ark-week/week-hall";
import {WeekTen, WeekToday} from "@/components/ark-week/week-today";
import WeekTop from "@/components/ark-week/week-top";
import {WeekProvider} from "@/components/ark-week/use-week";
import SeasonSign, {HEART, LESSON, SeasonCrown} from "@/components/season/season-signs";
import {readPublicArk} from "@/data/ark-public";
import {arkRankedSpecies} from "@/lib/ark-population-change";
import {arkPageWordsOf} from "@/lib/ark-week/page-words";
import {readArkWeek} from "@/lib/ark-week/read";
import {weekSaid} from "@/lib/ark-week/said";
import {arkWeekWordsOf} from "@/lib/ark-week/words";
import {fillArkWords} from "@/lib/ark-words";
import {isPublishedAnimalSlug} from "@/lib/published-seo-slugs";
import {around, withNumber} from "@/lib/season";
import {seasonWordsOf} from "@/lib/season-words";
import {ABOUT_PATH, ARK_FOOD_CHAIN_PATH, ARK_HOW_IT_WORKS_PATH, ARK_RENDER_IMAGE} from "@/lib/seo/ark-pages";
import {clampMetaDescription} from "@/lib/seo/page-metadata";
import {arkJsonLd, arkSeasonJsonLd, breadcrumbJsonLd, jsonLdHtml, siteNavigationJsonLd, webPageJsonLd} from "@/lib/seo/structured-data";
import {getAbsoluteUrl} from "@/lib/site";
import {getArkWords} from "@/loaders/ark-words";
import {loadLocaleMessages} from "@/loaders/locale";
import {getPageWords, word} from "@/loaders/page-words";

const WEEK_PATH = "/how-it-works#week";

/**
 * /ark once "Last one standing" is there for everybody: the live week, from above, as wide as the page; under it what happened today, how it
 * goes, the Hall of Fame, who eats whom, and the Ark in words. Everything it says is in the page as it is delivered; the numbers go on by
 * themselves while somebody watches. The 3D world opens only for one animal (`?focus=`), and is not loaded here.
 */
export default async function ArkWeekPage({locale, asked}: {locale: string; /** Draft only: which moment of the made-up week. */ asked: string | null}) {
    const [messages, week, snapshot, {words: ark}, nav, seo] = await Promise.all([
        loadLocaleMessages(locale), readArkWeek(asked), readPublicArk(60), getArkWords(locale, null), getPageWords(locale, "nav"), getPageWords(locale, "seo")
    ]);
    const words = arkWeekWordsOf(messages.arkWeek), season = seasonWordsOf(messages.appSeason), pages = arkPageWordsOf(messages.arkPages);
    // (The list of kinds, further down, is the one of the Ark; how many started is the week's own answer.)
    const species = arkRankedSpecies(snapshot), number = (value: number) => value.toLocaleString(locale);
    const withPage = new Set(species.map(({slug}) => slug).filter((slug) => isPublishedAnimalSlug(slug)));
    const kinds = week?.kinds || species.length, kindsWord = ark.speciesOther.replace("{count}", number(kinds));
    const description = clampMetaDescription(words.metaDescription), name = ark.intro.title, left = around(season.left);

    const step = (sign: ReactNode, sentence: string) => (
        <li key={sentence} className="flex flex-wrap items-center gap-x-4 gap-y-1.5 lg:flex-col lg:items-start">
            <span aria-hidden="true" className="flex h-10 w-[88px] shrink-0 items-center gap-1 text-white">{sign}</span>
            <p className="min-w-[min(9rem,100%)] flex-1 text-[1.0625rem] font-semibold leading-6 text-white md:text-lg">{sentence}</p>
        </li>
    );
    const fold = (title: string, body: ReactNode) => (
        <details className="fold">
            <summary><h3>{title}</h3></summary>
            {body}
        </details>
    );

    return (
        <WeekProvider first={week} asked={asked} words={weekSaid(words, season)} language={locale}>
            <script
                type="application/ld+json"
                dangerouslySetInnerHTML={{__html: jsonLdHtml([
                    webPageJsonLd({locale, path: "/ark", name: words.metaTitle, description, image: ARK_RENDER_IMAGE, mainEntity: {"@type": "WebApplication", "@id": `${getAbsoluteUrl("en", "/ark")}#ark`, name}}),
                    // (It is a picture and words now: any browser shows it.)
                    {...arkJsonLd({locale, name, alternateName: ark.eyebrow, description, image: ARK_RENDER_IMAGE}), browserRequirements: undefined},
                    ...(week ? [arkSeasonJsonLd({locale, name: `${season.title}, ${withNumber(season.season, week.season, locale)}`, description, image: ARK_RENDER_IMAGE, startsAt: week.startsAt, endsAt: week.endsAt})] : []),
                    breadcrumbJsonLd(locale, [{name: ark.seo.breadcrumbHome, path: "/"}, {name, path: "/ark"}]),
                    siteNavigationJsonLd(locale, [
                        {name: word(nav, "animalDexArk"), path: "/ark"}, {name: words.linkWeek, path: "/how-it-works"},
                        {name: word(nav, "arkFoodChain"), path: ARK_FOOD_CHAIN_PATH}, {name: word(nav, "aboutAnimalDex"), path: ABOUT_PATH}
                    ])
                ])}}
            />
            <ArkMenuFill
                title={name}
                how={words.linkWeek}
                howHref={WEEK_PATH}
                figures={week ? [{value: number(week.left), label: left.after || left.before}, {value: number(week.entered), label: ark.intro.animals}, {value: number(kinds), label: ark.intro.species}] : null}
            />
            {/* (-mt-8: the header's bottom margin, so that the sea starts right under the header.) */}
            <div className="-mt-8"><WeekTop name={name} /></div>

            <div className="page flex flex-col gap-16 !pt-12 md:gap-24 md:!pt-20">
                <WeekTen />

                <section aria-labelledby="ark-goes">
                    <h2 id="ark-goes" className="part-title">{words.goes}</h2>
                    <ol className="mt-6 grid grid-cols-1 gap-x-10 gap-y-5 sm:grid-cols-2 lg:grid-cols-4">
                        {step(<SeasonSign name="catch" size={36} />, words.everyAnimal)}
                        {step(<SeasonSign name="heart" size={36} className={HEART} />, season.threeHearts)}
                        {step(<SeasonSign name="lesson" size={36} className={LESSON} />, season.lessonHelps)}
                        {step(<SeasonCrown size={38} />, season.oneIsLeft)}
                    </ol>
                    <p className="mt-7 flex flex-wrap items-center gap-x-6 gap-y-3">
                        <Link href={WEEK_PATH} className="btn btn-second">{words.dayByDay}</Link>
                        {/* (Opening the week signed in is what puts it on the web for that person.) */}
                        <Link href="/app/season" className="link py-1" rel="nofollow" prefetch={false}>{words.yours}</Link>
                    </p>
                </section>

                <WeekToday />
                <WeekHall />

                {await ArkFoodChainSection({locale, limit: 6, headingLevel: 2, revalidate: 300})}

                <section aria-labelledby="ark-about" className="grid grid-cols-1 gap-x-16 gap-y-14 lg:grid-cols-2">
                    <div className="min-w-0">
                        <h2 id="ark-about" className="part-title">{words.aboutTitle}</h2>
                        <p className="part-intro">{words.aboutBody}</p>
                        {week && week.state !== "before" ? (
                            <p className="mt-3 max-w-[44rem] font-semibold leading-7 text-white">
                                {fillArkWords(words.aboutNow, {animals: withNumber(season.animals, week.entered, locale), species: kindsWord})}
                            </p>
                        ) : null}
                        <div className="mt-6 border-t border-white/10">
                            {fold(words.arriveTitle, <p>{words.arriveBody}</p>)}
                            {fold(words.livesTitle, <div className="[&_p+p]:mt-3"><p>{words.livesBody}</p><p>{ark.seo.lifeNote}</p><ArkCredits lead={ark.seo.dataCredits} /></div>)}
                            {fold(words.lastsTitle, <div className="[&_p+p]:mt-3"><p>{words.lastsBody}</p><p>{words.lastsNote}</p></div>)}
                            {fold(words.outTitle, <p>{words.outBody}</p>)}
                            {fold(season.officialRules, <div><WeekRules words={words} season={season} /></div>)}
                            {species.length ? fold(
                                fillArkWords(ark.hud.allSpecies, {count: number(species.length)}),
                                <div className="!max-w-none"><p>{ark.hud.listIntro}</p><ArkSpeciesList species={species} locale={locale} speciesPages={withPage} /></div>
                            ) : null}
                        </div>
                    </div>
                    <NextLinks
                        className="min-w-0 lg:max-w-none"
                        title={words.linksTitle}
                        intro={words.linksIntro}
                        links={[
                            {href: WEEK_PATH, label: words.linkWeek, note: words.linkWeekNote},
                            {href: ARK_HOW_IT_WORKS_PATH, label: pages.how.linkRules, note: pages.how.linkRulesNote},
                            {href: ARK_FOOD_CHAIN_PATH, label: word(seo, "arkSummary.foodTitle"), note: word(seo, "arkSummary.foodBody")},
                            {href: "/tier-list/ark-survival", label: pages.lasts.title, note: pages.lasts.helpsIntro},
                            {href: ABOUT_PATH, label: words.linkResearch, note: words.linkResearchNote}
                        ]}
                    />
                </section>
            </div>
        </WeekProvider>
    );
}
