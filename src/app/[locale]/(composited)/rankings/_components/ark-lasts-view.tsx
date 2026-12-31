import type {Metadata} from "next";
import type {ReactNode} from "react";
import FaqList from "@/app/[locale]/(composited)/_components/faq-list";
import {ArkOpenCta} from "@/app/[locale]/(composited)/rankings/_components/ark-ranking-sections";
import {
    arkArticleSchema,
    arkBreadcrumbSchema,
    arkFaqSchema,
    arkItemListSchema,
    arkRankingContext,
    arkRankingMetadata,
    arkRelatedItems,
    type ArkRankingProps
} from "@/app/[locale]/(composited)/rankings/_components/ark-ranking-page";
import ListOffer from "@/app/[locale]/(composited)/rankings/_components/list-offer";
import RankingBreadcrumbs from "@/app/[locale]/(composited)/rankings/_components/ranking-breadcrumbs";
import RankingHero from "@/app/[locale]/(composited)/rankings/_components/ranking-hero";
import RankingMethodology from "@/app/[locale]/(composited)/rankings/_components/ranking-methodology";
import RankingTable from "@/app/[locale]/(composited)/rankings/_components/ranking-table";
import RelatedRankingsSection from "@/app/[locale]/(composited)/rankings/_components/related-rankings-section";
import Link from "@/app/[locale]/_components/link";
import {EXAMPLE_MONDAY} from "@/components/ark-week/example";
import {Clover} from "@/components/ark-week/week-blocks";
import SeasonSign, {GOLD, LESSON} from "@/components/season/season-signs";
import {speciesPictureSrc} from "@/data/species-artwork-index";
import {arkNumber} from "@/lib/ark-rankings-text";
import {fillArkWords} from "@/lib/ark-words";
import {ARK_WEEK_WRITTEN} from "@/lib/ark-week/on";
import {arkPageLanguage, arkPageWordsOf, type ArkPageWords} from "@/lib/ark-week/page-words";
import {ARK_HEART_CAUSES, ARK_WHOLE_WEEK_DAYS, readArkResults, type ArkHeartCause, type ArkKindResult} from "@/lib/ark-week/results";
import {withNumber, type SeasonSignName} from "@/lib/season";
import {seasonWordsOf} from "@/lib/season-words";
import {loadLocaleMessages} from "@/loaders/locale";
import {getPageWords, word} from "@/loaders/page-words";

/**
 * /tier-list/ark-survival once "Last one standing" is there for everybody: how long each kind stays in, over all weeks so far, what helps an
 * animal last and what costs it a heart. Kinds and numbers only. Static like the lists beside it, and made again every hour.
 */

const SLUG = "ark-survival" as const;
const KEYWORDS = ["animal survival tier list", "which animals last longest", "animal survival", "animal survival simulation", "strongest survivors in the animal kingdom", "last one standing", "AnimalDex Ark"];

/** The words of the page in the language it is read in. */
async function wordsOf({locale, lang}: ArkRankingProps) {
    const said = arkPageLanguage(locale, lang), [messages, lists] = await Promise.all([loadLocaleMessages(said), getPageWords(said, "rankings")]);
    return {said, lasts: arkPageWordsOf(messages.arkPages).lasts, season: seasonWordsOf(messages.appSeason), lists};
}

export async function arkLastsMetadata(props: ArkRankingProps): Promise<Metadata> {
    const [{lasts}, results] = await Promise.all([wordsOf(props), readArkResults()]);
    return arkRankingMetadata({
        locale: props.locale, lang: props.lang ?? null, slug: SLUG, title: lasts.metaTitle, description: lasts.metaDescription, keywords: KEYWORDS,
        updatedAt: results ? new Date(results.endsAt).toISOString().slice(0, 10) : ARK_WEEK_WRITTEN
    });
}

const PICTURE = "flex aspect-square items-center justify-center rounded-control bg-white/[0.06]";
/** What helps, each with the animal that shows it. The last two have a sign. */
const HELPS: ReadonlyArray<readonly [key: keyof ArkPageWords["lasts"], slug: string]> = [
    ["big", "african-bush-elephant"], ["fast", "cheetah"], ["armour", "nine-banded-armadillo"], ["claws", "honey-badger"], ["burrow", "aardvark"],
    ["friends", "meerkat"], ["dry", "dromedary-camel"], ["anything", "wild-boar"], ["lesson", ""], ["luck", ""]
];
const CAUSE_SIGNS: Record<ArkHeartCause, SeasonSignName> = {caught: "hunt", clash: "shield", hunger: "hunger", thirst: "water", accident: "accident"};

/** A week from left to right, and how far into it the kinds that stay longest get. */
function WeekOfKinds({kinds, language, days}: {kinds: ArkKindResult[]; language: string; days: (kind: ArkKindResult) => string}) {
    const name = new Intl.DateTimeFormat(language, {weekday: "short", timeZone: "UTC"}), at = (day: number) => `${(day / ARK_WHOLE_WEEK_DAYS) * 100}%`;
    const ROW = "grid grid-cols-[minmax(0,1fr)] items-center gap-x-4 md:grid-cols-[minmax(0,15rem)_minmax(0,1fr)_5.5rem]";
    // (The picture stands with its middle on the end of its line, so the week ends half a picture before the edge.)
    const TRACK = "relative [margin-inline-end:1.5rem] md:col-start-2 md:row-start-1";
    return (
        <div className="mt-6">
            <div aria-hidden="true" className={`${ROW} text-[clamp(13px,0.8125rem,4vw)] font-semibold leading-5 text-ink-300`}>
                <div className={`${TRACK} h-5`}>
                    {[0, 1, 2, 3, 4, 5].map((day) => <span key={day} className="absolute" style={{insetInlineStart: at(day)}}>{name.format(EXAMPLE_MONDAY + day * 86_400_000)}</span>)}
                    <span className="absolute [inset-inline-end:-1.5rem]">{name.format(EXAMPLE_MONDAY + 6 * 86_400_000)}</span>
                </div>
            </div>
            <ol className="border-b border-white/10">
                {kinds.map((kind, index) => (
                    <li key={kind.slug} className={`${ROW} border-t border-white/10 pb-1 pt-2.5 md:py-0`}>
                        {/* On a phone the days stand beside the name, and under it where the letters are set very large. */}
                        <div className="flex flex-wrap justify-between gap-x-4 md:contents">
                            <p className="flex min-w-0 flex-[1_1_9rem] gap-2.5 text-[1.0625rem] font-semibold leading-6 text-white md:col-start-1 md:row-start-1">
                                <span className="w-6 shrink-0 text-ink-300">{index + 1}</span>
                                {kind.href ? <Link href={kind.href} className="min-w-0 decoration-primary-400/60 underline-offset-4 hover:underline">{kind.kind}</Link> : <span className="min-w-0">{kind.kind}</span>}
                            </p>
                            <p className="text-[0.9375rem] font-semibold leading-6 text-white md:col-start-3 md:row-start-1 md:text-end">{days(kind)}</p>
                        </div>
                        <div aria-hidden="true" className={`${TRACK} h-[3.25rem]`}>
                            {[0, 1, 2, 3, 4, 5, 6].map((day) => <span key={day} className="absolute inset-y-0 w-px bg-white/10" style={{insetInlineStart: at(day)}} />)}
                            <span className="absolute top-1/2 h-1.5 -translate-y-1/2 rounded-full bg-primary-400/70 [inset-inline-start:0]" style={{width: at(kind.days)}} />
                            <span className="absolute top-1/2 -mt-6 h-12 w-12 [margin-inline-start:-1.5rem]" style={{insetInlineStart: at(kind.days)}}>
                                {/* eslint-disable-next-line @next/next/no-img-element */}
                                <img src={kind.src} alt="" width={48} height={48} loading="lazy" decoding="async" className="h-full w-full rounded-full bg-canvas-900 object-contain p-0.5 ring-1 ring-white/20" />
                                {kind.crowns ? <SeasonSign name="crown" size={19} className={`${GOLD} absolute -top-3 left-1/2 -translate-x-1/2 drop-shadow-[0_1px_2px_rgba(0,0,0,0.7)]`} /> : null}
                            </span>
                        </div>
                    </li>
                ))}
            </ol>
        </div>
    );
}

function Help({title, line, picture}: {title: string; line: string; picture: ReactNode}) {
    return (
        <li className="min-w-0">
            {picture}
            <h3>{title}</h3>
            <p>{line}</p>
        </li>
    );
}

export async function ArkLastsView(props: ArkRankingProps) {
    const [{locale, lang, rankings: w}, {said, lasts, season, lists}, results] = await Promise.all([arkRankingContext(props), wordsOf(props), readArkResults()]);
    const kinds = results?.kinds ?? [], top = kinds.slice(0, 10), title = lasts.title;
    const day = (at: number | string) => new Intl.DateTimeFormat(said, {dateStyle: "long", timeZone: "UTC"}).format(new Date(at));
    const oneDigit = new Intl.NumberFormat(said, {minimumFractionDigits: 1, maximumFractionDigits: 1});
    const daysOf = (kind: ArkKindResult) => fillArkWords(lasts.days, {n: oneDigit.format(kind.days)});
    const allHearts = results ? ARK_HEART_CAUSES.reduce((sum, cause) => sum + results.hearts[cause], 0) : 0;
    const percent = new Intl.NumberFormat(said, {style: "percent"});
    const questions = [
        {question: lasts.q1, answer: top[0] ? fillArkWords(lasts.a1, {kind: top[0].kind, days: daysOf(top[0])}) : lasts.a1Empty},
        {question: lasts.q2, answer: lasts.a2},
        {question: lasts.q3, answer: lasts.a3}
    ];
    const schemas = [
        arkArticleSchema({locale, slug: SLUG, title, description: lasts.description, modifiedAt: results ? new Date(results.endsAt).toISOString().slice(0, 10) : ARK_WEEK_WRITTEN}),
        ...(top.length ? [arkItemListSchema(locale, top.map((kind) => ({name: kind.kind, path: kind.href ?? "/animals"})))] : []),
        arkFaqSchema(questions),
        arkBreadcrumbSchema(locale, SLUG, {home: "AnimalDex", lists: w.breadcrumb, page: title})
    ];

    return (
        <article lang={said !== locale ? said : undefined} className="page flex flex-col gap-12 md:gap-16">
            <script type="application/ld+json" dangerouslySetInnerHTML={{__html: JSON.stringify(schemas)}} />

            <RankingHero
                title={title}
                description={lasts.description}
                facts={results ? [
                    {label: w.updated, value: day(results.endsAt)},
                    {label: lasts.weeks, value: arkNumber(results.weeks, said)},
                    {label: lasts.started, value: arkNumber(results.entered, said)}
                ] : [{label: w.updated, value: day(ARK_WEEK_WRITTEN)}]}
                methodologyLabel={w.methodLink}
            >
                <RankingBreadcrumbs items={[{href: "/tier-list", label: w.breadcrumb}, {label: w.category}]} />
            </RankingHero>

            <section aria-labelledby="longest">
                <h2 id="longest" className="part-title">{lasts.listTitle}</h2>
                {top.length ? <p className="part-intro">{lasts.listIntro}</p> : <p className="box mt-5 max-w-3xl text-base leading-7 text-ink-200">{lasts.empty}</p>}
                {top.length ? <WeekOfKinds kinds={top} language={said} days={daysOf} /> : null}
                {kinds.length > top.length ? <p className="mt-4"><a href="#every" className="link">{lasts.everyTitle}</a></p> : null}
                <ListOffer slug={SLUG} language={lang ?? locale} className="mt-8" />
            </section>

            <section aria-labelledby="helps">
                <h2 id="helps" className="part-title">{lasts.helpsTitle}</h2>
                <p className="part-intro">{lasts.helpsIntro}</p>
                <ul className="tiles mt-6 md:!grid-cols-5">
                    {HELPS.map(([key, slug]) => (
                        <Help
                            key={key}
                            title={lasts[key]}
                            line={lasts[`${key}Line` as keyof typeof lasts]}
                            // eslint-disable-next-line @next/next/no-img-element
                            picture={slug ? <img src={speciesPictureSrc(slug)} alt="" width={184} height={184} loading="lazy" decoding="async" /> : (
                                <span className={PICTURE}>{key === "lesson" ? <SeasonSign name="lesson" size={72} className={LESSON} /> : <span className="text-[rgb(var(--c-primary-text-400))]"><Clover size={96} /></span>}</span>
                            )}
                        />
                    ))}
                </ul>
            </section>

            <div className="grid grid-cols-1 gap-x-16 gap-y-12 lg:grid-cols-2">
                <section aria-labelledby="hearts" className="min-w-0">
                    <h2 id="hearts" className="part-title">{lasts.costsTitle}</h2>
                    <p className="part-intro">{lasts.costsIntro}</p>
                    <ul className="mt-5 border-t border-white/10">
                        {ARK_HEART_CAUSES.map((cause) => {
                            const share = allHearts ? (results?.hearts[cause] ?? 0) / allHearts : null;
                            return (
                                <li key={cause} className="flex items-center gap-4 border-b border-white/10 py-3.5">
                                    <span className="grid w-9 shrink-0 place-items-center text-white"><SeasonSign name={CAUSE_SIGNS[cause]} size={26} /></span>
                                    <div className="min-w-0 flex-1">
                                        <p className="flex justify-between gap-4 text-[1.0625rem] font-semibold leading-6 text-white"><span>{lasts[cause]}</span>{share !== null ? <span>{percent.format(share)}</span> : null}</p>
                                        {share !== null ? <meter aria-hidden="true" className="meter mt-2" min={0} max={1} value={share} /> : null}
                                    </div>
                                </li>
                            );
                        })}
                    </ul>
                </section>
                <RankingMethodology title={lasts.methodTitle} description="" items={[lasts.method1, lasts.method2, lasts.method3]} />
            </div>

            <FaqList title={w.faqTitle} items={questions} />

            {kinds.length ? (
                <div id="every" className="scroll-mt-24"><RankingTable
                    idPrefix="kinds-"
                    showTier={false}
                    title={lasts.everyTitle}
                    description={lasts.everyIntro}
                    labels={{
                        rank: w.table.rank, animal: w.table.kind, metric: lasts.stays, tier: "", whyItRanks: w.table.reason, search: w.table.search, searchPlaceholder: w.table.searchPlaceholder,
                        tierFilter: "", domainFilter: w.table.groupFilter, all: w.table.all, showing: w.table.showing, of: w.table.of
                    }}
                    items={kinds.map((kind, index) => ({
                        rank: index + 1, tier: "S" as const, speciesSlug: kind.slug, speciesName: kind.kind, iconSrc: kind.src, primaryMetric: daysOf(kind), domain: w.groups[kind.group], href: kind.href ?? undefined,
                        shortReason: fillArkWords(lasts.why, {animals: withNumber(season.animals, kind.animals, said), ten: arkNumber(kind.ten, said), crowns: arkNumber(kind.crowns, said)})
                    }))}
                    locale={locale}
                /></div>
            ) : null}

            <RelatedRankingsSection title={word(lists, "relatedRankingsTitle")} description={word(lists, "relatedRankingsDescription")} items={arkRelatedItems(SLUG, w)} />

            <ArkOpenCta title={lasts.watchTitle} body={lasts.watchBody} button={w.openArk} />
        </article>
    );
}
