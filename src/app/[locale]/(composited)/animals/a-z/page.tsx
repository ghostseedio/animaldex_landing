import {Metadata} from "next";
import Link from "@/app/[locale]/_components/link";
import {ANIMAL_GROUP_LABELS} from "@/data/place-animals";
import {countIndexedSpecies, LEGENDARY_GROUP, speciesIndexGroups, UNSORTED_GROUP, type SpeciesIndexGroupId} from "@/data/species-index";
import {localeConfig} from "@/i18n";
import {packNames} from "@/lib/compact-names";
import {englishOnlyLanguageAlternates} from "@/lib/content-metadata";
import {fillHubIndex, hubIndexWords} from "@/lib/hub-index-words";
import {markdownAlternateTypes} from "@/lib/machine-copies/alternate";
import {withOgCard} from "@/lib/og/og-image";
import {breadcrumbJsonLd} from "@/lib/seo/structured-data";
import {getAbsoluteUrl, getMetadataLocale} from "@/lib/site";
import {getScopedTranslator} from "@/loaders/translation";
import SpeciesIndexList from "./species-index-list";

/**
 * /animals/a-z: every published animal guide as a plain link, by group. The directory on /animals pages
 * through the live catalog in the browser, so its HTML holds one page of it; here a reader without
 * JavaScript finds them all. Made from files in the repository (src/data/species-index.ts).
 *
 * English only, like the guides it lists: /id/animals/a-z goes to this address (src/lib/english-detail-routes.ts).
 */
export const revalidate = 86400;

const INDEX_PATH = "/animals/a-z";

export function generateStaticParams() {
    return [];
}

type SpeciesIndexPageProps = {
    params: {locale: string};
};

export function generateMetadata({params}: SpeciesIndexPageProps): Metadata {
    const words = hubIndexWords(params.locale);
    const count = countIndexedSpecies().toLocaleString(params.locale);
    const title = fillHubIndex(words.speciesIndexMetaTitle, {count});
    const description = fillHubIndex(words.speciesIndexDescription, {count});
    // "/animals.md" is the same list as plain text (src/lib/machine-copies/paths.ts).
    const alternates = {...englishOnlyLanguageAlternates(INDEX_PATH), types: markdownAlternateTypes("/animals")};

    return withOgCard({
        title,
        description,
        alternates,
        openGraph: {type: "website", locale: getMetadataLocale(params.locale), title: `${title} | AnimalDex`, description, url: alternates.canonical}
    }, "Animal species guides on AnimalDex", "page", "animals");
}

export default async function SpeciesIndexPage({params}: SpeciesIndexPageProps) {
    const locale = params.locale;
    const words = hubIndexWords(locale);
    const t = await getScopedTranslator(locale, "animals");
    const count = countIndexedSpecies();
    const titleOf = (id: SpeciesIndexGroupId) => {
        if (id === LEGENDARY_GROUP) return words.speciesIndexLegendary;
        if (id === UNSORTED_GROUP) return words.speciesIndexOther;
        return ANIMAL_GROUP_LABELS[id][locale === "id" ? "id" : "en"];
    };
    const listed = speciesIndexGroups();
    const groups = listed.map((group) => ({
        id: group.id,
        title: titleOf(group.id),
        ...(group.id === LEGENDARY_GROUP ? {note: words.speciesIndexLegendaryNote} : {}),
        count: group.animals.length.toLocaleString(locale),
        animals: packNames(group.animals)
    }));
    const schema = {
        "@context": "https://schema.org",
        "@type": "CollectionPage",
        name: words.speciesIndexTitle,
        description: fillHubIndex(words.speciesIndexDescription, {count: count.toLocaleString(locale)}),
        url: getAbsoluteUrl(localeConfig.defaultLocale, INDEX_PATH),
        inLanguage: locale,
        isPartOf: {"@type": "CollectionPage", name: t("title"), url: getAbsoluteUrl(locale, "/animals")},
        mainEntity: {"@type": "ItemList", numberOfItems: listed.reduce((sum, group) => sum + group.animals.length, 0)}
    };

    const breadcrumbs = breadcrumbJsonLd(localeConfig.defaultLocale, [
        {name: "AnimalDex", path: "/"},
        {name: t("title"), path: "/animals"},
        {name: words.speciesIndexTitle, path: INDEX_PATH}
    ]);

    return (
        <div className="mx-auto w-full max-w-[88rem] px-4 pb-20 pt-10 md:px-8 md:pb-28 md:pt-14">
            <script type="application/ld+json" dangerouslySetInnerHTML={{__html: JSON.stringify([schema, breadcrumbs])}} />
            <header className="max-w-[46rem]">
                <Link href="/animals" className="text-xs font-bold uppercase tracking-[0.24em] text-primary-200 underline-offset-4 hover:underline">{t("title")}</Link>
                <h1 className="mt-3 font-display text-4xl font-bold tracking-tight text-white md:text-5xl">{words.speciesIndexTitle}</h1>
                <p className="mt-3 text-base leading-7 text-ink-200 md:text-lg">{fillHubIndex(words.speciesIndexIntro, {count: count.toLocaleString(locale)})}</p>
            </header>
            <nav aria-label={words.speciesIndexGroupsLabel} className="mt-7 flex flex-wrap gap-2">
                {groups.map((group) => (
                    <a key={group.id} href={`#${group.id}`} className="border border-line-300 bg-surface-900 px-3 py-2 text-sm font-semibold text-ink-200 transition-colors hover:border-primary-400 hover:text-white">
                        {group.title} <span className="text-ink-400">{group.count}</span>
                    </a>
                ))}
            </nav>
            <SpeciesIndexList groups={groups} />
        </div>
    );
}
