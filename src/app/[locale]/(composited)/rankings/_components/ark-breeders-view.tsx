import type {Metadata} from "next";
import FaqList from "@/app/[locale]/(composited)/_components/faq-list";
import {arkFastestMetadata, ArkFastestView} from "@/app/[locale]/(composited)/rankings/_components/ark-fastest-view";
import {ArkOpenCta, ArkStatStrip, ArkUnavailable} from "@/app/[locale]/(composited)/rankings/_components/ark-ranking-sections";
import {
    arkArticleSchema,
    arkBreadcrumbSchema,
    arkFaqSchema,
    arkIconResolver,
    arkItemListSchema,
    arkRankingContext,
    arkRankingMetadata,
    arkRelatedItems,
    type ArkRankingProps
} from "@/app/[locale]/(composited)/rankings/_components/ark-ranking-page";
import ListOffer from "@/app/[locale]/(composited)/rankings/_components/list-offer";
import RankingBreadcrumbs from "@/app/[locale]/(composited)/rankings/_components/ranking-breadcrumbs";
import RankingEntryCards from "@/app/[locale]/(composited)/rankings/_components/ranking-entry-cards";
import RankingHero from "@/app/[locale]/(composited)/rankings/_components/ranking-hero";
import RankingMethodology from "@/app/[locale]/(composited)/rankings/_components/ranking-methodology";
import RankingTable from "@/app/[locale]/(composited)/rankings/_components/ranking-table";
import RelatedRankingsSection from "@/app/[locale]/(composited)/rankings/_components/related-rankings-section";
import {ARK_RANKING_UPDATED} from "@/data/ark-ranking-pages";
import {readArkBreedersReport} from "@/data/ark-rankings";
import {arkIsVertebrate} from "@/lib/ark-rankings";
import {arkBreederRows, arkFocusPath, arkNumber} from "@/lib/ark-rankings-text";
import {fillArkWords} from "@/lib/ark-words";
import {loadArkWeek} from "@/lib/ark-week/on";

/**
 * /tier-list/ark-fastest-breeders (Rankings, category Ark): which kinds are having the most young in the Ark, live from its
 * public record: births per kind in the last day, the last week and all time (`voyage_population_history_v1`), and young
 * per adult (births against the grown animals of the kind aboard now), with the engine's breeding rules in plain words.
 * Vertebrates and mammals have their own lists, so the insects that breed fastest of all do not bury them. The page is static (revalidated hourly) like the tier
 * lists; `/tier-list/<slug>/lang/<language>` reads it in any of the Ark's 45 languages (`?lang=<language>` redirects there) and is not indexed.
 */

const SLUG = "ark-fastest-breeders" as const;
const LIST_SIZE = 25;

export async function arkBreedersMetadata(props: ArkRankingProps): Promise<Metadata> {
    if (await loadArkWeek()) return arkFastestMetadata(props);
    const {locale, lang, rankings} = await arkRankingContext(props);
    return arkRankingMetadata({
        locale,
        lang,
        slug: SLUG,
        title: rankings.breeders.metaTitle,
        description: rankings.breeders.metaDescription,
        keywords: ["fastest breeding animals", "animal birth rate", "young per adult", "animal breeding simulation", "fastest breeding mammals", "AnimalDex Ark"],
        updatedAt: ARK_RANKING_UPDATED
    });
}

export async function ArkBreedersView(props: ArkRankingProps) {
    if (await loadArkWeek()) return ArkFastestView(props);
    const {locale, rankings: w, readerLocale, dir} = await arkRankingContext(props);
    const b = w.breeders;
    const [report, arkIconOf] = await Promise.all([readArkBreedersReport(), arkIconResolver()]);
    const title = b.title;
    const modified = report?.asOf ? report.asOf.slice(0, 10) : ARK_RANKING_UPDATED;
    const updatedValue = new Intl.DateTimeFormat(readerLocale, {dateStyle: "long"}).format(new Date(report?.asOf ?? ARK_RANKING_UPDATED));

    const all = report?.breeders ?? [];
    const vertebrates = all.filter((row) => arkIsVertebrate(row.group)).slice(0, LIST_SIZE);
    const mammals = all.filter((row) => row.group === "mammal").slice(0, LIST_SIZE);
    const everything = all.slice(0, LIST_SIZE);
    const rows = {
        vertebrates: arkBreederRows(vertebrates, w, readerLocale, arkIconOf),
        // (one group: no group filter on this list)
        mammals: arkBreederRows(mammals, w, readerLocale, arkIconOf).map((row) => ({...row, domain: ""})),
        all: arkBreederRows(everything, w, readerLocale, arkIconOf)
    };
    const labels = {
        rank: w.table.rank,
        animal: w.table.kind,
        metric: w.table.youngPerAdult,
        tier: "",
        whyItRanks: w.table.reason,
        search: w.table.search,
        searchPlaceholder: w.table.searchPlaceholder,
        tierFilter: "",
        domainFilter: w.table.groupFilter,
        all: w.table.all,
        showing: w.table.showing,
        of: w.table.of
    };
    const topVertebrates = vertebrates.slice(0, 4).map((row, index) => ({...rows.vertebrates[index], summary: row.group ? w.groups[row.group] : ""}));
    const lead = vertebrates[0];
    const faqItems = report
        ? [
              {
                  question: b.faqQ1,
                  answer: lead
                      ? fillArkWords(b.faqA1, {name: lead.name, value: arkNumber(lead.youngPerAdult, readerLocale, 1), born: arkNumber(lead.bornAll, readerLocale), adults: arkNumber(lead.adults, readerLocale)})
                      : b.rule1
              },
              {question: b.faqQ2, answer: b.faqA2}
          ]
        : [];
    const schemas = [
        arkArticleSchema({locale, slug: SLUG, title, description: b.description, modifiedAt: modified}),
        ...(vertebrates.length ? [arkItemListSchema(locale, vertebrates.slice(0, 10).map((row) => ({name: row.name, path: arkFocusPath(row.slug)})))] : []),
        ...(faqItems.length ? [arkFaqSchema(faqItems)] : []),
        arkBreadcrumbSchema(locale, SLUG, {home: "AnimalDex", lists: w.breadcrumb, page: title})
    ];

    return (
        <article dir={dir} className="page flex flex-col gap-12 md:gap-16">
            <script type="application/ld+json" dangerouslySetInnerHTML={{__html: JSON.stringify(schemas)}} />

            <RankingHero
                title={title}
                description={b.description}
                facts={[
                    {label: w.updated, value: updatedValue},
                    {label: b.kindsRanked, value: report ? arkNumber(all.length, readerLocale) : "–"}
                ]}
                methodologyLabel={w.methodLink}
            >
                <RankingBreadcrumbs items={[{href: "/tier-list", label: w.breadcrumb}, {label: w.category}]} />
            </RankingHero>

            <p className="max-w-[44rem] text-base leading-7 text-ink-200">{b.intro}</p>

            {!report ? <ArkUnavailable text={w.unavailable} /> : null}

            {report ? (
                <ArkStatStrip
                    title={b.totalsTitle}
                    items={[
                        {label: b.totalsDay, value: arkNumber(report.births.day, readerLocale)},
                        {label: b.totalsWeek, value: arkNumber(report.births.week, readerLocale)},
                        {label: b.totalsAll, value: arkNumber(report.births.all, readerLocale)}
                    ]}
                />
            ) : null}

            <RankingMethodology id="rules" title={b.rulesTitle} description="" items={[b.rule1, b.rule2, b.rule3, b.rule4]} />

            {topVertebrates.length ? (
                <section>
                    <h2 className="part-title mb-5">{b.topTitle}</h2>
                    <RankingEntryCards
                        items={topVertebrates}
                        readSpeciesLabel={w.seeInArk}
                        locale={locale}
                        className="max-w-3xl"
                        afterFirst={<ListOffer slug={SLUG} language={props.lang ?? locale} className="mb-4 mt-1" />}
                    />
                </section>
            ) : null}

            {rows.vertebrates.length ? <RankingTable idPrefix="vertebrates-" showTier={false} title={b.vertebratesTitle} description={b.vertebratesDescription} labels={labels} items={rows.vertebrates} locale={locale} /> : null}
            {rows.mammals.length ? <RankingTable idPrefix="mammals-" showTier={false} title={b.mammalsTitle} description={b.mammalsDescription} labels={labels} items={rows.mammals} locale={locale} /> : null}
            {rows.all.length ? <RankingTable idPrefix="all-" showTier={false} title={b.allTitle} description={b.allDescription} labels={labels} items={rows.all} locale={locale} /> : null}

            <RankingMethodology
                title={b.methodTitle}
                description={b.methodDescription}
                items={[b.methodYoung, b.methodGroups]}
            />

            {faqItems.length ? <FaqList title={w.faqTitle} items={faqItems} /> : null}

            <RelatedRankingsSection title={w.relatedTitle} description={w.relatedDescription} items={arkRelatedItems(SLUG, w)} />

            <ArkOpenCta title={w.ctaTitle} body={w.ctaBody} button={w.openArk} />
        </article>
    );
}
