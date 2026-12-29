import {Metadata} from "next";
import Link from "@/app/[locale]/_components/link";
import PokemonAnimalIndex from "@/app/[locale]/(composited)/pokemon-animals/pokemon-animal-index";
import {
    POKEMON_ANIMAL_CANONICAL_BASE_PATH,
    getPokemonAnimalEntriesByGeneration,
    getPokemonAnimalSummary,
    getPokemonIconSrc,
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
            } as Record<string, string>)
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
        <article className="w-full max-w-[88rem] mx-auto px-4 md:px-8 py-16 md:py-24 flex flex-col gap-10">
            <script type="application/ld+json" dangerouslySetInnerHTML={{__html: JSON.stringify([collectionSchema, itemListSchema])}} />

            <section className="flex flex-col gap-5 text-center items-center">
                <p className="text-primary-200 font-medium uppercase tracking-[0.2em] text-sm">{words.pokemonEyebrow}</p>
                <h1 className="font-display font-bold text-5xl md:text-6xl lg:text-7xl text-white max-w-5xl">{title}</h1>
                <p className="text-lg md:text-xl xl:text-2xl text-ink-200 max-w-4xl">{description}</p>
                {/* The positioning, in one line, and the way in (DECISIONS §8). */}
                <p className="max-w-3xl text-lg font-semibold leading-8 text-white">{t("positioningLine")}</p>
                <Link href="/talk" className="inline-flex min-h-12 items-center justify-center rounded-full bg-primary-400 px-6 font-bold text-canvas-950 transition-colors hover:bg-primary-300">
                    {t("talkButton")}
                </Link>
            </section>

            <section className="grid grid-cols-2 lg:grid-cols-4 gap-4" aria-label={words.pokemonSummaryLabel}>
                <div className="  border border-line-300 bg-surface-900/80 px-5 py-5">
                    <p className="text-sm uppercase tracking-[0.2em] text-ink-400">{words.pokemonTotal}</p>
                    <p className="font-display text-4xl text-white">{summary.total}</p>
                </div>
                <div className="  border border-line-300 bg-surface-900/80 px-5 py-5">
                    <p className="text-sm uppercase tracking-[0.2em] text-ink-400">{words.pokemonStrong}</p>
                    <p className="font-display text-4xl text-white">{summary.strongCount}</p>
                </div>
                <div className="  border border-line-300 bg-surface-900/80 px-5 py-5">
                    <p className="text-sm uppercase tracking-[0.2em] text-ink-400">{words.pokemonMedium}</p>
                    <p className="font-display text-4xl text-white">{summary.mediumCount}</p>
                </div>
                <div className="  border border-line-300 bg-surface-900/80 px-5 py-5">
                    <p className="text-sm uppercase tracking-[0.2em] text-ink-400">{words.pokemonBroad}</p>
                    <p className="font-display text-4xl text-white">{summary.broadCount}</p>
                </div>
            </section>

            <section className="  border border-line-300 bg-surface-900/80 backdrop-blur px-6 py-8 md:px-10 md:py-10 flex flex-col gap-4">
                <h2 className="font-display font-bold text-3xl md:text-4xl text-white">{words.pokemonHowTitle}</h2>
                <p className="text-ink-200 text-lg md:text-xl leading-8">
                    {words.pokemonHowBodyOne}
                </p>
                <p className="text-ink-200 text-lg md:text-xl leading-8">
                    {words.pokemonHowBodyTwo}
                </p>
            </section>

            <nav className="grid grid-cols-1 md:grid-cols-3 gap-4" aria-label={words.pokemonGenerationsLabel}>
                {pokemonAnimalGenerations.map((generation) => {
                    const entries = getPokemonAnimalEntriesByGeneration(generation.id);
                    return (
                        <Link
                            key={generation.slug}
                            href={`${POKEMON_ANIMAL_CANONICAL_BASE_PATH}/${generation.slug}`}
                            className="rounded-3xl border border-line-300 bg-surface-900/80 px-5 py-5 hover:border-primary-500/60 transition-colors"
                        >
                            <span className="block text-primary-200 text-sm uppercase tracking-[0.2em]">{generation.region}</span>
                            <span className="block font-display text-3xl font-bold text-white">{generation.label}</span>
                            <span className="block text-ink-300 mt-2">{fillTopics(words.pokemonGenerationCount, {count: entries.length})}</span>
                        </Link>
                    );
                })}
            </nav>

            <section className="flex flex-col gap-8">
                <div className="flex flex-col gap-3">
                    <h2 className="font-display font-bold text-3xl md:text-4xl text-white">{words.pokemonAllTitle}</h2>
                    <p className="text-ink-200 text-lg md:text-xl">
                        {words.pokemonAllNote}
                    </p>
                </div>
                <PokemonAnimalIndex
                    generations={pokemonAnimalGenerations.map((generation) => ({
                        slug: generation.slug,
                        region: generation.region,
                        label: generation.label,
                        ...packPokemonIndex(getPokemonAnimalEntriesByGeneration(generation.id).map((entry) => ({...entry, pageSlug: originalAnimalSlug(entry.speciesSlug)})))
                    }))}
                    basePath={POKEMON_ANIMAL_CANONICAL_BASE_PATH}
                    iconPattern={getPokemonIconSrc("*")}
                    words={{
                        number: words.pokemonColNumber,
                        pokemon: words.pokemonColPokemon,
                        animal: words.pokemonColAnimal,
                        basis: words.pokemonColBasis,
                        basisLabels: {
                            strong: words.pokemonBasisStrong,
                            medium: words.pokemonBasisMedium,
                            broad: words.pokemonBasisBroad
                        },
                        openGeneration: words.pokemonOpenGeneration
                    }}
                />
            </section>
        </article>
    );
}
