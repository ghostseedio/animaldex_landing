import {Metadata} from "next";
import Link from "@/app/[locale]/_components/link";
import PokemonAnimalIndex from "@/app/[locale]/(composited)/pokemon-animals/pokemon-animal-index";
import {pokemonTableProps} from "@/app/[locale]/(composited)/pokemon-animals/pokemon-table-props";
import {
    POKEMON_ANIMAL_CANONICAL_BASE_PATH,
    getPokemonAnimalEntriesByGeneration,
    getPokemonAnimalSummary,
    pokemonAnimalGenerations
} from "@/data/pokemon-animal-counterparts";
import {localeConfig} from "@/i18n";
import {getAbsoluteUrl, getLocalePath, getMetadataLocale} from "@/lib/site";
import {withOgCard} from "@/lib/og/og-image";
import {packPokemonIndex} from "@/lib/pokemon-index";
import {originalAnimalSlug} from "@/lib/same-animal-pages";
import {getScopedTranslator} from "@/loaders/translation";
import {loadLocaleMessages} from "@/loaders/locale";
import {fillTopics, pageTopicsWords} from "@/lib/page-topics-words";
import {markdownAlternateTypes} from "@/lib/machine-copies/alternate";

export const revalidate = 86400;

export function generateStaticParams() {
    return [{locale: "en"}, {locale: "id"}];
}

type PokemonAnimalsIndexPageProps = {
    params: {
        locale: string;
    };
};

export async function generateMetadata({params}: PokemonAnimalsIndexPageProps): Promise<Metadata> {
    const {locale} = params;
    const {pokemonTitle: title, pokemonDescription: description, pokemonOgAlt} = pageTopicsWords((await loadLocaleMessages(locale)).pageTopics);

    return withOgCard({
        title,
        description,
        keywords: [
            "what animal is each Pokemon based on",
            "Pokemon animal counterparts",
            "real animals Pokemon are based on",
            "Pokemon by generation animals"
        ],
        alternates: {
            canonical: getLocalePath(locale, POKEMON_ANIMAL_CANONICAL_BASE_PATH),
            languages: localeConfig.locales.reduce((acc, localeItem) => {
                acc[localeItem] = getLocalePath(localeItem, POKEMON_ANIMAL_CANONICAL_BASE_PATH);
                return acc;
            }, {
                "x-default": getLocalePath(localeConfig.defaultLocale, POKEMON_ANIMAL_CANONICAL_BASE_PATH)
            } as Record<string, string>),
            types: locale === localeConfig.defaultLocale ? markdownAlternateTypes(POKEMON_ANIMAL_CANONICAL_BASE_PATH) : undefined
        },
        openGraph: {
            type: "website",
            locale: getMetadataLocale(locale),
            title: `${title} | AnimalDex`,
            description,
            url: getLocalePath(locale, POKEMON_ANIMAL_CANONICAL_BASE_PATH)
        },
        twitter: {
            card: "summary",
            title: `${title} | AnimalDex`,
            description
        }
    }, pokemonOgAlt, "page", "pokemon-animals");
}

export default async function PokemonAnimalsIndexPage({params}: PokemonAnimalsIndexPageProps) {
    const {locale} = params;
    const t = await getScopedTranslator(locale, "collectorPages");
    const words = pageTopicsWords((await loadLocaleMessages(locale)).pageTopics);
    const title = words.pokemonTitle;
    const description = words.pokemonDescription;
    const summary = getPokemonAnimalSummary();
    const pageUrl = getAbsoluteUrl(locale, POKEMON_ANIMAL_CANONICAL_BASE_PATH);
    const collectionSchema = {
        "@context": "https://schema.org",
        "@type": "CollectionPage",
        name: title,
        description,
        url: pageUrl,
        inLanguage: locale
    };
    const itemListSchema = {
        "@context": "https://schema.org",
        "@type": "ItemList",
        itemListElement: pokemonAnimalGenerations.map((generation, index) => ({
            "@type": "ListItem",
            position: index + 1,
            name: generation.label,
            url: getAbsoluteUrl(locale, `${POKEMON_ANIMAL_CANONICAL_BASE_PATH}/${generation.slug}`)
        }))
    };

    return (
        <article className="page flex flex-col gap-8 md:gap-10">
            <script type="application/ld+json" dangerouslySetInnerHTML={{__html: JSON.stringify([collectionSchema, itemListSchema])}} />

            <header className="page-head">
                <h1>{title}</h1>
                <p>{description}</p>
            </header>

            <div>
                <PokemonAnimalIndex
                    generations={pokemonAnimalGenerations.map((generation) => {
                        const entries = getPokemonAnimalEntriesByGeneration(generation.id);
                        return {
                            slug: generation.slug,
                            label: generation.label,
                            note: `${generation.region} · ${fillTopics(words.pokemonGenerationCount, {count: entries.length})}`,
                            ...packPokemonIndex(entries.map((entry) => ({...entry, pageSlug: originalAnimalSlug(entry.speciesSlug)})))
                        };
                    })}
                    title={(
                        <>
                            <h2 className="part-title">{words.pokemonAllTitle}</h2>
                            <p className="part-intro">{words.pokemonAllNote}</p>
                        </>
                    )}
                    openGeneration={words.pokemonOpenGeneration}
                    count={words.pokemonGenerationCount}
                    {...pokemonTableProps(words)}
                />
                <details className="fold mt-8 border-t border-white/10">
                    <summary><h2>{words.pokemonHowTitle}</h2></summary>
                    <div>
                        <p>{words.pokemonHowBodyOne}</p>
                        <p className="mt-3">{words.pokemonHowBodyTwo}</p>
                        <dl className="mt-3 flex flex-wrap gap-x-6 [&>div]:flex [&>div]:gap-2 [&_dd]:font-semibold [&_dd]:text-white">
                            <div><dt>{words.pokemonTotal}</dt><dd>{summary.total}</dd></div>
                            <div><dt>{words.pokemonStrong}</dt><dd>{summary.strongCount}</dd></div>
                            <div><dt>{words.pokemonMedium}</dt><dd>{summary.mediumCount}</dd></div>
                            <div><dt>{words.pokemonBroad}</dt><dd>{summary.broadCount}</dd></div>
                        </dl>
                    </div>
                </details>
            </div>

            {/* The positioning, in one line, and the way in (DECISIONS §8). */}
            <section>
                <p className="mb-4 max-w-[44rem] text-[1.0625rem] leading-7 text-ink-200">{t("positioningLine")}</p>
                <Link href="/talk" className="btn btn-main">{t("talkButton")}</Link>
            </section>
        </article>
    );
}
