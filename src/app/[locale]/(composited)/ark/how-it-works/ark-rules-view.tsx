import type {Metadata} from "next";
import NextLinks from "@/app/[locale]/(composited)/_components/next-links";
import StoreLinks from "@/app/[locale]/(composited)/_components/store-links";
import {ArkHowStyle} from "@/app/[locale]/(composited)/ark/how-it-works/ark-how-visual";
import {arkRulesScenes, ArkRulesStyle} from "@/app/[locale]/(composited)/ark/how-it-works/ark-rules-visual";
import Link from "@/app/[locale]/_components/link";
import {exampleDays} from "@/components/ark-week/example";
import WeekLink from "@/components/ark-week/week-link";
import {Breadcrumbs} from "@/components/seo/text-page";
import {weekTells} from "@/lib/ark-week/how";
import {ARK_WEEK_WRITTEN} from "@/lib/ark-week/on";
import {arkPageLanguage, arkPageWordsOf} from "@/lib/ark-week/page-words";
import {arkRules, TELL_DOES} from "@/lib/ark-week/rules";
import {arkWeekWordsOf} from "@/lib/ark-week/words";
import {seasonWordsOf} from "@/lib/season-words";
import {ABOUT_PATH, ARK_FOOD_CHAIN_PATH, ARK_HOW_IT_WORKS_PATH, arkPageImage} from "@/lib/seo/ark-pages";
import {buildPageMetadata} from "@/lib/seo/page-metadata";
import {breadcrumbJsonLd, jsonLdHtml, webPageJsonLd} from "@/lib/seo/structured-data";
import {getArkWords} from "@/loaders/ark-words";
import {loadLocaleMessages} from "@/loaders/locale";
import {getPageWords, word} from "@/loaders/page-words";

/** /ark/how-it-works once "Last one standing" is there for everybody: its rules in ten drawn scenes, and under them each rule in full. */

export async function arkRulesMetadata(locale: string): Promise<Metadata> {
    const [messages, seo] = await Promise.all([loadLocaleMessages(locale), getPageWords(locale, "seo")]);
    const {how} = arkPageWordsOf(messages.arkPages);
    return buildPageMetadata({
        locale, path: ARK_HOW_IT_WORKS_PATH, title: how.metaTitle, description: how.metaDescription, image: arkPageImage(), imageAlt: word(seo, "arkImageAlt"),
        type: "article", modifiedTime: ARK_WEEK_WRITTEN
    });
}

/** `lang`: the language asked for with `?lang=`. DRAFT: the words are there in English and Indonesian; for the other 43 the page answers in its own. */
export default async function ArkRulesView({locale, lang}: {locale: string; lang: string | null}) {
    const said = arkPageLanguage(locale, lang);
    const [messages, seo, page, {words: ark}] = await Promise.all([loadLocaleMessages(said), getPageWords(said, "seo"), getPageWords(said, "pages.howItWorks"), getArkWords(locale, said)]);
    const week = arkWeekWordsOf(messages.arkWeek), season = seasonWordsOf(messages.appSeason), {how, lasts} = arkPageWordsOf(messages.arkPages);
    const days = exampleDays(week, season.left, said), scenes = arkRulesScenes(how, week, [days[1].day, days[3].day, days[6].day]);
    const rules = arkRules(how), title = ark.intro.how;
    const crumbs = [{name: word(seo, "breadcrumbHome"), href: "/"}, {name: word(seo, "breadcrumbArk"), href: "/ark"}, {name: word(page, "breadcrumb"), href: ARK_HOW_IT_WORKS_PATH}];

    return (
        <div className="relative -mt-8 w-full overflow-hidden bg-canvas-950" lang={said !== locale ? said : undefined}>
            <script
                type="application/ld+json"
                dangerouslySetInnerHTML={{__html: jsonLdHtml([
                    webPageJsonLd({
                        locale, path: ARK_HOW_IT_WORKS_PATH, name: title, description: how.metaDescription, image: arkPageImage(), dateModified: ARK_WEEK_WRITTEN,
                        about: rules.map((rule) => ({"@type": "Thing", name: rule.title}))
                    }),
                    breadcrumbJsonLd(locale, crumbs.map(({name, href}) => ({name, path: href})))
                ])}}
            />
            <ArkHowStyle />
            <ArkRulesStyle />
            {/* (Dark in the light theme too: the words stand on the picture.) */}
            <header className="theme-dark relative isolate bg-[#0b0f0c]">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src="/images/ark/week/island-wide.webp" alt="" width={2000} height={900} className="absolute inset-x-0 top-0 -z-10 h-[13.5rem] w-full object-cover object-[85%_50%] md:h-full md:object-[66%_50%]" />
                {/* (On a phone the island stands above the words, not behind them.) */}
                <div aria-hidden="true" className="absolute inset-0 -z-10 bg-[linear-gradient(180deg,rgba(11,15,12,0)_8rem,#0b0f0c_13.4rem)] md:bg-[linear-gradient(180deg,rgba(9,12,10,0.1)_0%,rgba(9,12,10,0.15)_45%,#0b0f0c_100%)]" />
                <div className="mx-auto flex min-h-[23rem] w-full max-w-[88rem] flex-col justify-end gap-4 px-4 pb-10 pt-8 md:min-h-[30rem] md:px-8 md:pb-14">
                    <div className="[&_a]:text-white/90 [&_span]:text-white/90"><Breadcrumbs items={crumbs} label={word(seo, "breadcrumbLabel")} /></div>
                    <h1 className="max-w-3xl font-display text-[2.6rem] font-bold leading-[1.02] tracking-tight text-white drop-shadow-[0_4px_24px_rgba(0,0,0,0.5)] md:text-7xl">{title}</h1>
                    <p className="max-w-xl text-lg font-medium leading-snug text-white/85 md:text-xl">{how.lead}</p>
                </div>
            </header>

            <div className="mx-auto w-full max-w-[88rem] px-4 pb-20 pt-6 md:px-8 md:pt-8">
                <ol className="grid grid-cols-1 gap-x-6 gap-y-10 md:grid-cols-2 lg:grid-cols-3">
                    {scenes.map(({id, title: name, line, picture}, index) => (
                        <li key={id} id={id} className={`scroll-mt-28 ${index === 0 || index === scenes.length - 1 ? "lg:col-span-2" : ""}`}>
                            {picture}
                            <div className="flex items-start gap-3 pt-4">
                                <span aria-hidden="true" className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-primary-400 text-[15px] font-bold text-canvas-950">{index + 1}</span>
                                <div className="min-w-0">
                                    <h2 className="part-title-sm">{name}</h2>
                                    <p className="mt-1 text-base leading-snug text-ink-200">{line}</p>
                                </div>
                            </div>
                        </li>
                    ))}
                </ol>

                <div className="mt-12 flex flex-wrap items-center gap-x-3 gap-y-3">
                    <WeekLink words={{quiet: how.watch, watch: how.watch, left: week.leftWatchLive}} language={said} className="btn btn-main" />
                    <Link href={ARK_FOOD_CHAIN_PATH} className="btn btn-second">{word(page, "ctaFoodChain")}</Link>
                    <StoreLinks variant="text" className="!mt-0 !justify-start" />
                </div>

                <div className="mt-16 grid grid-cols-1 gap-x-16 gap-y-14 md:mt-24 lg:grid-cols-2">
                    <section aria-labelledby="ark-rules" className="min-w-0">
                        <h2 id="ark-rules" className="part-title">{how.rulesTitle}</h2>
                        <p className="part-intro">{how.rulesIntro}</p>
                        <div className="mt-6 border-t border-white/10">
                            {rules.map(({id, title: name, p1, p2}) => (
                                <details key={id} className="fold">
                                    <summary><h3>{name}</h3></summary>
                                    <div className="[&>*+*]:mt-3">
                                        <p>{p1}</p>
                                        {id === "tell" ? (
                                            <dl className="border-t border-white/10">
                                                {weekTells(week).map(({sign, say}) => (
                                                    <div key={sign} className="border-b border-white/10 py-3">
                                                        <dt className="font-semibold text-white">{say}</dt>
                                                        <dd>{how[TELL_DOES[sign]]}</dd>
                                                    </div>
                                                ))}
                                            </dl>
                                        ) : null}
                                        <p>{p2}</p>
                                        {id === "food" ? <p><Link href={ARK_FOOD_CHAIN_PATH} className="link">{how.seeFood}</Link></p> : null}
                                    </div>
                                </details>
                            ))}
                        </div>
                    </section>
                    <NextLinks
                        className="min-w-0 lg:max-w-none"
                        title={how.moreTitle}
                        links={[
                            {href: "/how-it-works#week", label: week.linkWeek, note: week.linkWeekNote},
                            {href: ARK_FOOD_CHAIN_PATH, label: word(seo, "arkSummary.foodTitle"), note: word(seo, "arkSummary.foodBody")},
                            {href: "/tier-list/ark-survival", label: lasts.title, note: lasts.helpsIntro},
                            {href: ABOUT_PATH, label: week.linkResearch, note: week.linkResearchNote}
                        ]}
                    />
                </div>
            </div>
        </div>
    );
}
