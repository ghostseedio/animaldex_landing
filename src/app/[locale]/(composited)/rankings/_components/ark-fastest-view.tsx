import type {Metadata} from "next";
import FaqList from "@/app/[locale]/(composited)/_components/faq-list";
import {SourcedSection, SourcedTableSection, SourceLinks} from "@/app/[locale]/(composited)/_components/sourced-blocks";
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
import RelatedRankingsSection from "@/app/[locale]/(composited)/rankings/_components/related-rankings-section";
import Link from "@/app/[locale]/_components/link";
import {fastestBreeders} from "@/data/fastest-breeders";
import {sourcedLanguage} from "@/data/sourced-rankings";
import {speciesPictureSrc} from "@/data/species-artwork-index";
import {arkNumber} from "@/lib/ark-rankings-text";
import {ARK_WEEK_WRITTEN} from "@/lib/ark-week/on";
import {arkPageLanguage, arkPageWordsOf} from "@/lib/ark-week/page-words";
import {cellText} from "@/lib/sourced-content";
import {ARK_HOW_IT_WORKS_PATH} from "@/lib/seo/ark-pages";
import {loadLocaleMessages} from "@/loaders/locale";
import {getPageWords, word} from "@/loaders/page-words";

/**
 * /tier-list/ark-fastest-breeders once "Last one standing" is there for everybody: real animals with the most young or eggs, group by group, each
 * number with the page it was read on (`data/fastest-breeders.ts`). On the weekly Ark the young do not take part, so there is no list to make of them.
 */

const SLUG = "ark-fastest-breeders" as const;
const KEYWORDS = ["fastest breeding animals", "animals with the most babies", "animals that lay the most eggs", "largest litter size", "fastest breeding mammals", "shortest pregnancy animal"];

export async function arkFastestMetadata(props: ArkRankingProps): Promise<Metadata> {
    const {text} = fastestBreeders(sourcedLanguage(arkPageLanguage(props.locale, props.lang)));
    return arkRankingMetadata({locale: props.locale, lang: props.lang ?? null, slug: SLUG, title: text.metaTitle, description: text.metaDescription, keywords: KEYWORDS, updatedAt: ARK_WEEK_WRITTEN});
}

/** Thirty-two young, the largest litter of any mammal, and the two that take their parents' place. The words beside it say the same. */
function Litter() {
    return (
        <div aria-hidden="true" className="grid grid-cols-8 gap-1.5 rounded-control bg-white/[0.04] p-3 sm:gap-2.5 sm:p-5">
            {Array.from({length: 32}, (_, index) => {
                const stays = index === 10 || index === 21;
                // eslint-disable-next-line @next/next/no-img-element
                return <img key={index} src={speciesPictureSrc("common-tenrec")} alt="" width={64} height={64} loading="lazy" decoding="async" className={`aspect-square w-full rounded-control object-contain p-0.5 ${stays ? "bg-primary-400/20 ring-1 ring-primary-400" : "opacity-30 grayscale"}`} />;
            })}
        </div>
    );
}

export async function ArkFastestView(props: ArkRankingProps) {
    const said = arkPageLanguage(props.locale, props.lang), {text, first, ranked, slowest, whySources, questions} = fastestBreeders(sourcedLanguage(said));
    const [{locale, lang, rankings: w}, lists, messages] = await Promise.all([arkRankingContext(props), getPageWords(said, "rankings"), loadLocaleMessages(said)]);
    const title = text.title, labels = {rankLabel: w.table.rank, sourceLabel: text.source};
    const rows = ranked.flatMap((table) => table.rows);
    const schemas = [
        arkArticleSchema({locale, slug: SLUG, title, description: text.description, modifiedAt: ARK_WEEK_WRITTEN}),
        arkItemListSchema(locale, rows.flatMap((row) => row.speciesSlug ? [{name: cellText(row.cells[0]), path: `/animals/${row.speciesSlug}`}] : [])),
        arkFaqSchema(questions),
        arkBreadcrumbSchema(locale, SLUG, {home: "AnimalDex", lists: w.breadcrumb, page: title})
    ];

    return (
        <article lang={said !== locale ? said : undefined} className="page flex flex-col gap-12 md:gap-16 md:[&_tbody_th_span]:[overflow-wrap:normal]">
            <script type="application/ld+json" dangerouslySetInnerHTML={{__html: JSON.stringify(schemas)}} />

            <RankingHero
                title={title}
                description={text.description}
                facts={[
                    {label: w.updated, value: new Intl.DateTimeFormat(said, {dateStyle: "long", timeZone: "UTC"}).format(new Date(ARK_WEEK_WRITTEN))},
                    {label: text.animals, value: arkNumber(rows.length + slowest.rows.length, said)}
                ]}
                methodologyLabel={w.methodLink}
            >
                <RankingBreadcrumbs items={[{href: "/tier-list", label: w.breadcrumb}]} />
            </RankingHero>

            <section aria-labelledby="first">
                <h2 id="first" className="part-title">{text.firstTitle}</h2>
                <p className="part-intro">{text.firstIntro}</p>
                <ul className="mt-6 grid grid-cols-1 gap-x-3 border-b border-white/10 sm:grid-cols-5 sm:border-b-0">
                    {first.map(({table, slug, name, number, what}) => (
                        <li key={slug} className="min-w-0 border-t border-white/10 sm:border-t-0">
                            <a href={`#${table}`} className="group flex items-center gap-4 py-3 sm:block sm:py-0">
                                {/* eslint-disable-next-line @next/next/no-img-element */}
                                <img src={speciesPictureSrc(slug)} alt="" width={224} height={224} decoding="async" className="aspect-square w-24 shrink-0 rounded-control bg-white/[0.06] object-contain p-2 transition-colors group-hover:bg-white/10 sm:w-full sm:p-3" />
                                <span className="min-w-0 sm:mt-3 sm:block">
                                    <span className="block font-display text-[1.75rem] font-bold leading-8 text-white sm:text-2xl lg:text-[2rem] lg:leading-9">{number}</span>
                                    <span className="block text-base leading-6 text-ink-200">{what}</span>
                                    <span className="mt-0.5 block text-[0.9375rem] font-semibold leading-5 text-ink-300">{name}</span>
                                </span>
                            </a>
                        </li>
                    ))}
                </ul>
                <ListOffer slug={SLUG} language={lang ?? locale} className="mt-8" />
            </section>

            {ranked.map((table) => <SourcedTableSection key={table.id} table={table} {...labels} />)}

            <SourcedSection id="why" title={text.whyTitle}>
                <div className="grid grid-cols-1 items-center gap-x-12 gap-y-6 lg:grid-cols-2">
                    <Litter />
                    <div className="flex max-w-[44rem] flex-col gap-3 text-base leading-7 text-ink-200">
                        <p>{text.why1}</p>
                        <p>{text.why2}</p>
                        <SourceLinks sources={whySources} />
                    </div>
                </div>
            </SourcedSection>

            <SourcedTableSection table={slowest} {...labels} />

            <div className="grid grid-cols-1 gap-x-16 gap-y-12 lg:grid-cols-2">
                <RankingMethodology title={text.methodTitle} description="" items={[text.method1, text.method2, text.method3]} />
                <section aria-labelledby="on-the-ark" className="max-w-[44rem]">
                    <h2 id="on-the-ark" className="part-title">{text.arkTitle}</h2>
                    <p className="mt-4 text-base leading-7 text-ink-200">{text.ark}</p>
                    <p className="mt-3"><Link href={`${ARK_HOW_IT_WORKS_PATH}#young`} className="link">{arkPageWordsOf(messages.arkPages).how.linkRules}</Link></p>
                </section>
            </div>

            <FaqList
                title={w.faqTitle}
                items={questions.map(({question, answer, sources}) => ({question, answer: <><p>{answer}</p>{sources ? <div className="mt-2"><SourceLinks sources={sources} /></div> : null}</>}))}
            />

            <RelatedRankingsSection title={word(lists, "relatedRankingsTitle")} description={word(lists, "relatedRankingsDescription")} items={arkRelatedItems(SLUG, w)} />
        </article>
    );
}
