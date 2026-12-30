import {Metadata} from "next";
import {redirect} from "next/navigation";
import Link from "@/app/[locale]/_components/link";
import ListExtraBlocks, {ListJumpLinks} from "@/app/[locale]/(composited)/rankings/_components/list-extra-blocks";
import RankingBreadcrumbs from "@/app/[locale]/(composited)/rankings/_components/ranking-breadcrumbs";
import PageOffer from "@/components/store/page-offer";
import {
    dangerousAnimalsInPortuguese,
    dangerousPtAnswers,
    dangerousPtBlocks,
    dangerousPtCopy as copy,
    DANGEROUS_PT_LIST
} from "@/data/dangerous-animals-pt";
import {getRankingPage} from "@/data/rankings";
import {speciesPictureSrc} from "@/data/species-artwork-index";
import {getTranslatedTierListHubPath} from "@/data/tier-list-hub-translations";
import {localeConfig} from "@/i18n";
import {withBrandSuffix} from "@/lib/brand-title";
import {getAbsoluteAssetUrl} from "@/lib/site";
import {tierListUtmContent} from "@/lib/tier-list-ask";
import {listLanguageAlternates, TRANSLATED_LISTS} from "@/lib/translated-lists";

// The one list with a Portuguese page of its own: its searches already reached the English page. Not a site language,
// see src/lib/translated-lists.ts; the words are in src/data/dangerous-animals-pt.ts.
export const revalidate = 86400;

export function generateStaticParams() {
    return [];
}

const ENGLISH_PATH = `/tier-list/${DANGEROUS_PT_LIST}`;
const PATH = TRANSLATED_LISTS[DANGEROUS_PT_LIST].pt;
const HUB_PATH = getTranslatedTierListHubPath("pt");

/** "/id/pt/…" is reachable from the header's language switch; the list itself has no page in that language. */
function onlyAtItsOwnAddress(locale: string) {
    if (locale !== localeConfig.defaultLocale) redirect(ENGLISH_PATH);
}

export function generateMetadata({params}: {params: {locale: string}}): Metadata {
    onlyAtItsOwnAddress(params.locale);
    const image = getRankingPage(DANGEROUS_PT_LIST)!.featuredImage;
    const shared = {title: withBrandSuffix(copy.metaTitle), description: copy.metaDescription};

    return {
        title: {absolute: copy.metaTitle},
        description: copy.metaDescription,
        alternates: {canonical: PATH, languages: listLanguageAlternates(DANGEROUS_PT_LIST) ?? undefined},
        openGraph: {
            ...shared,
            type: "article",
            locale: copy.openGraphLocale,
            url: PATH,
            images: [{url: getAbsoluteAssetUrl(image.src), width: image.width, height: image.height, alt: copy.title}]
        },
        twitter: {...shared, card: "summary_large_image", images: [{url: getAbsoluteAssetUrl(image.src), alt: copy.title}]}
    };
}

export default function DangerousAnimalsInPortuguesePage({params}: {params: {locale: string}}) {
    onlyAtItsOwnAddress(params.locale);
    const list = getRankingPage(DANGEROUS_PT_LIST)!;
    const ranked = dangerousAnimalsInPortuguese();
    const sections = dangerousPtBlocks();
    const pageUrl = getAbsoluteAssetUrl(PATH);
    const updatedAt = list.updatedAt || list.publishedAt;
    const schemas = [
        {
            "@context": "https://schema.org",
            "@type": "Article",
            headline: copy.title,
            description: copy.metaDescription,
            datePublished: updatedAt,
            dateModified: updatedAt,
            inLanguage: copy.htmlLang,
            url: pageUrl,
            image: getAbsoluteAssetUrl(list.featuredImage.src),
            translationOfWork: {"@type": "Article", url: getAbsoluteAssetUrl(ENGLISH_PATH), inLanguage: "en"},
            author: {"@type": "Organization", name: "AnimalDex"},
            publisher: {"@type": "Organization", name: "AnimalDex"}
        },
        {
            "@context": "https://schema.org",
            "@type": "ItemList",
            name: copy.title,
            numberOfItems: ranked.length,
            itemListElement: ranked.map((animal) => ({"@type": "ListItem", position: animal.rank, name: animal.name, url: getAbsoluteAssetUrl(animal.href)}))
        },
        {
            "@context": "https://schema.org",
            "@type": "FAQPage",
            inLanguage: copy.htmlLang,
            mainEntity: dangerousPtAnswers.map((item) => ({"@type": "Question", name: item.question, acceptedAnswer: {"@type": "Answer", text: item.answer}}))
        },
        {
            "@context": "https://schema.org",
            "@type": "BreadcrumbList",
            itemListElement: [
                {"@type": "ListItem", position: 1, name: "AnimalDex", item: getAbsoluteAssetUrl("/")},
                {"@type": "ListItem", position: 2, name: copy.hub, item: getAbsoluteAssetUrl(HUB_PATH)},
                {"@type": "ListItem", position: 3, name: copy.title, item: pageUrl}
            ]
        }
    ];

    return (
        // The root layout owns <html lang>, which is the site's language, so the translated page names its own here.
        <article lang={copy.htmlLang} className="page flex flex-col gap-12 md:gap-16">
            <script type="application/ld+json" dangerouslySetInnerHTML={{__html: JSON.stringify(schemas)}} />

            <header className="page-head">
                <RankingBreadcrumbs items={[{href: HUB_PATH, label: copy.hub}, {label: copy.category}]} />
                <h1>{copy.title}</h1>
                <p>{copy.answer}</p>
                <div className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-[0.9375rem] leading-6 text-ink-300">
                    <span>{`${copy.updated} ${new Intl.DateTimeFormat(copy.htmlLang, {dateStyle: "long", timeZone: "UTC"}).format(new Date(updatedAt))}`}</span>
                    <Link href={ENGLISH_PATH} hrefLang="en" lang="en" className="link">{copy.english}</Link>
                </div>
            </header>

            <section aria-labelledby="os-dez-primeiros">
                <h2 id="os-dez-primeiros" className="part-title">{copy.topTen}</h2>
                <ol className="tiles mt-5 lg:grid-cols-5">
                    {ranked.slice(0, 10).map((animal) => (
                        <li key={animal.speciesSlug}>
                            <Link href={animal.href} hrefLang="en">
                                {/* eslint-disable-next-line @next/next/no-img-element */}
                                <img src={speciesPictureSrc(animal.speciesSlug)} alt="" width={240} height={240} decoding="async" />
                                <h3>{`${animal.rank}. ${animal.name}`}</h3>
                                <p>{animal.metric}</p>
                            </Link>
                        </li>
                    ))}
                </ol>
            </section>

            <ListJumpLinks blocks={sections} label={copy.onThisPage} />

            <PageOffer placement="tierlist" utmContent={`${tierListUtmContent(DANGEROUS_PT_LIST)}-pt`} uiSource="list_offer" language="pt" />

            <ListExtraBlocks blocks={sections} rankLabel={copy.labels.rank} sourceLabel={copy.labels.source} />

            <Link href={HUB_PATH} className="link w-fit">{copy.allLists}</Link>
        </article>
    );
}
