import {Metadata} from "next";
import {notFound} from "next/navigation";
import Link from "@/app/[locale]/_components/link";
import FaqList from "@/app/[locale]/(composited)/_components/faq-list";
import PokemonGenerationTable from "@/app/[locale]/(composited)/pokemon-animals/pokemon-animal-table";
import {pokemonTableProps} from "@/app/[locale]/(composited)/pokemon-animals/pokemon-table-props";
import PokemonRealSpeciesSection, {FACTS} from "@/app/[locale]/(composited)/pokemon-animals/pokemon-real-species-section";
import SpeciesPicture from "@/app/[locale]/(composited)/animals/species-picture";
import {
    buildPokemonEntryContent,
    buildPokemonEntryDescription,
    buildPokemonEntryTitle
} from "@/app/[locale]/(composited)/pokemon-animals/pokemon-entry-content";
import {
    POKEMON_ANIMAL_CANONICAL_BASE_PATH,
    getPokemonAnimalEntriesByGeneration,
    getPokemonAnimalEntry,
    getPokemonAnimalGeneration,
    getPokemonArtSrc,
    getPokemonIconSrc,
    pokemonAnimalEntries,
    pokemonAnimalGenerations
} from "@/data/pokemon-animal-counterparts";
import {englishOnlyLanguageAlternates} from "@/lib/content-metadata";
import {PAGE_TOPICS_WORDS_EN as words} from "@/lib/page-topics-words";
import {packPokemonIndex} from "@/lib/pokemon-index";
import {originalAnimalSlug} from "@/lib/same-animal-pages";
import {getAbsoluteUrl, getLocalePath, getMetadataLocale} from "@/lib/site";
import {withOgCard} from "@/lib/og/og-image";
import {templateSafeTitle} from "@/lib/brand-title";
import {articleAuthorship, ogCardImageUrl} from "@/lib/seo/structured-data";

type PokemonAnimalDetailPageProps = {
    params: {
        locale: string;
        slug: string;
    };
};

export const revalidate = false;
export const dynamicParams = false;

export function generateStaticParams() {
    return [
        ...pokemonAnimalGenerations.map((generation) => ({locale: "en", slug: generation.slug})),
        ...pokemonAnimalEntries.map((entry) => ({locale: "en", slug: entry.slug}))
    ];
}

export async function generateMetadata({params}: PokemonAnimalDetailPageProps): Promise<Metadata> {
    const {locale, slug} = params;
    const generation = getPokemonAnimalGeneration(slug);

    if (generation) {
        const entries = getPokemonAnimalEntriesByGeneration(generation.id);
        const title = `${generation.label} Pokemon Animal Counterparts`;
        const description = `Every ${generation.label} Pokemon categorized by closest real-animal counterpart, including ${entries.slice(0, 4).map((entry) => entry.name).join(", ")}, and more.`;

        return withOgCard({
            title,
            description,
            keywords: [`${generation.label} Pokemon animals`, "what animal is each Pokemon based on", "Pokemon animal counterparts"],
            alternates: englishOnlyLanguageAlternates(`${POKEMON_ANIMAL_CANONICAL_BASE_PATH}/${generation.slug}`),
            openGraph: {
                type: "website",
                locale: getMetadataLocale(locale),
                title: `${title} | AnimalDex`,
                description,
                url: getLocalePath(locale, `${POKEMON_ANIMAL_CANONICAL_BASE_PATH}/${generation.slug}`)
            },
            twitter: {
                card: "summary_large_image",
                title: `${title} | AnimalDex`,
                description
            }
        }, title, "pokemon", generation.slug);
    }

    const entry = getPokemonAnimalEntry(slug);

    if (!entry) {
        return {};
    }

    const title = buildPokemonEntryTitle(entry);
    const description = buildPokemonEntryDescription(entry);

    return withOgCard({
        // "What Animal Is Butterfree Based On? Real Animal Explained" leaves no room for the brand.
        title: templateSafeTitle(title),
        description,
        keywords: [
            `what animal is ${entry.name} based on`,
            `${entry.name} real animal`,
            `${entry.name} animal counterpart`,
            `${entry.name} based on`,
            `what animal is ${entry.name}`
        ],
        alternates: englishOnlyLanguageAlternates(`${POKEMON_ANIMAL_CANONICAL_BASE_PATH}/${entry.slug}`),
        openGraph: {
            type: "article",
            locale: getMetadataLocale(locale),
            title: `${title} | AnimalDex`,
            description,
            url: getLocalePath(locale, `${POKEMON_ANIMAL_CANONICAL_BASE_PATH}/${entry.slug}`)
        },
        twitter: {
            card: "summary_large_image",
            title: `${title} | AnimalDex`,
            description
        }
    }, `${entry.name} and its closest real animal`, "pokemon", entry.slug);
}

const BREADCRUMB = "flex flex-wrap items-center gap-x-2 text-sm text-ink-300 [&_a:hover]:text-white [&_a]:py-1";

function confidenceCopy(confidence: string) {
    if (confidence === "strong") {
        return "Strong animal match";
    }

    if (confidence === "medium") {
        return "Reasonable animal match";
    }

    return "Broad or mixed-animal match";
}

function PokemonGenerationPage({locale, slug}: {locale: string; slug: string}) {
    const generation = getPokemonAnimalGeneration(slug);

    if (!generation) {
        notFound();
    }

    const entries = getPokemonAnimalEntriesByGeneration(generation.id);
    const pageUrl = getAbsoluteUrl(locale, `${POKEMON_ANIMAL_CANONICAL_BASE_PATH}/${generation.slug}`);
    const schema = [
        {
            "@context": "https://schema.org",
            "@type": "CollectionPage",
            name: `${generation.label} Pokemon Animal Counterparts`,
            description: `Every ${generation.label} Pokemon categorized by closest real-animal counterpart.`,
            url: pageUrl,
            inLanguage: locale
        },
        {
            "@context": "https://schema.org",
            "@type": "ItemList",
            itemListElement: entries.map((entry, index) => ({
                "@type": "ListItem",
                position: index + 1,
                name: entry.name,
                url: getAbsoluteUrl(locale, `${POKEMON_ANIMAL_CANONICAL_BASE_PATH}/${entry.slug}`)
            }))
        }
    ];

    return (
        <article className="page flex flex-col gap-8 md:gap-10">
            <script type="application/ld+json" dangerouslySetInnerHTML={{__html: JSON.stringify(schema)}} />

            <header className="page-head">
                <nav aria-label="Breadcrumb" className={BREADCRUMB}>
                    <Link href={POKEMON_ANIMAL_CANONICAL_BASE_PATH}>Pokemon animal counterparts</Link>
                    <span aria-hidden="true">/</span>
                    <span className="text-ink-100">{generation.region}</span>
                </nav>
                <h1>{generation.label} Pokemon Animal Counterparts</h1>
                <p>Every {generation.label} Pokemon listed in National Dex order with the closest real-animal resemblance and confidence label.</p>
            </header>

            <PokemonGenerationTable generation={packPokemonIndex(entries.map((entry) => ({...entry, pageSlug: originalAnimalSlug(entry.speciesSlug)})))} {...pokemonTableProps(words)} />

            <section>
                <h2 className="part-title">{words.pokemonGenerationsLabel}</h2>
                <ul className="mt-4 flex flex-wrap gap-2">
                    {pokemonAnimalGenerations.filter((other) => other.slug !== generation.slug).map((other) => (
                        <li key={other.slug}><Link href={`${POKEMON_ANIMAL_CANONICAL_BASE_PATH}/${other.slug}`} className="chip chip-link">{other.label}</Link></li>
                    ))}
                </ul>
            </section>
        </article>
    );
}

function PokemonEntryPage({locale, slug}: {locale: string; slug: string}) {
    const entry = getPokemonAnimalEntry(slug);

    if (!entry) {
        notFound();
    }

    const relatedEntries = getPokemonAnimalEntriesByGeneration(entry.generation)
        .filter((item) => item.slug !== entry.slug && item.speciesSlug === entry.speciesSlug)
        .slice(0, 8);
    const pageUrl = getAbsoluteUrl(locale, `${POKEMON_ANIMAL_CANONICAL_BASE_PATH}/${entry.slug}`);
    const {answer, noteParagraphs, species, comparison, faqs} = buildPokemonEntryContent(entry);
    const primarySpecies = species[0] ?? null;
    const comparisonHeading = primarySpecies
        ? `How ${entry.name} compares to the real ${primarySpecies.name}`
        : `How ${entry.name} compares to the ${entry.animal}`;
    const comparisonText = (
        <>
            {comparison.map((paragraph) => <p key={paragraph} className="mt-3">{paragraph}</p>)}
            <p className="mt-3 text-base leading-7 text-ink-300">
                Official category: <span className="text-white">{entry.genus}</span>. This page is an AnimalDex comparison for real-animal resemblance, not an official design-origin claim.
            </p>
        </>
    );
    const schema = [
        {
            "@context": "https://schema.org",
            "@type": "Article",
            headline: `What Animal Is ${entry.name} Based On?`,
            description: answer,
            url: pageUrl,
            inLanguage: locale,
            image: ogCardImageUrl("pokemon", entry.slug),
            ...articleAuthorship(),
            ...(species.length > 0
                ? {about: species.map((item) => ({"@type": "Thing", name: item.name, url: getAbsoluteUrl(locale, item.animalHref)}))}
                : {})
        },
        {
            "@context": "https://schema.org",
            "@type": "FAQPage",
            mainEntity: faqs.map((faq) => ({
                "@type": "Question",
                name: faq.question,
                acceptedAnswer: {
                    "@type": "Answer",
                    text: faq.answer
                }
            }))
        },
        {
            "@context": "https://schema.org",
            "@type": "BreadcrumbList",
            itemListElement: [
                {"@type": "ListItem", position: 1, name: "AnimalDex", item: getAbsoluteUrl(locale)},
                {"@type": "ListItem", position: 2, name: "Pokemon Animal Counterparts", item: getAbsoluteUrl(locale, POKEMON_ANIMAL_CANONICAL_BASE_PATH)},
                {"@type": "ListItem", position: 3, name: entry.name, item: pageUrl}
            ]
        }
    ];

    return (
        <article className="page flex flex-col gap-12 md:gap-16">
            <script type="application/ld+json" dangerouslySetInnerHTML={{__html: JSON.stringify(schema)}} />

            <header className="grid items-center gap-x-12 gap-y-4 md:grid-cols-2">
                <nav aria-label="Breadcrumb" className={`${BREADCRUMB} md:col-span-2`}>
                    <Link href={POKEMON_ANIMAL_CANONICAL_BASE_PATH}>Pokemon Animal Counterparts</Link>
                    <span aria-hidden="true">/</span>
                    <Link href={`${POKEMON_ANIMAL_CANONICAL_BASE_PATH}/${entry.generationSlug}`}>{entry.generationLabel}</Link>
                    <span aria-hidden="true">/</span>
                    <span className="text-ink-100">#{String(entry.id).padStart(4, "0")}</span>
                </nav>
                {/* First in the page, second on the screen: the title is read before the pictures. */}
                <div className="order-last mt-2 flex flex-col items-start gap-3">
                    <h1 className="page-title">What Animal Is {entry.name} Based On?</h1>
                    <p className="max-w-xl text-lg leading-8 text-ink-200">{answer}</p>
                    <dl className={`w-full max-w-xl ${FACTS}`}>
                        <div><dt>Closest animal</dt><dd>{entry.animal}</dd></div>
                        <div><dt>Confidence</dt><dd>{confidenceCopy(entry.confidence)}</dd></div>
                    </dl>
                    <Link href={`/animals/${originalAnimalSlug(entry.speciesSlug)}`} className="btn btn-main mt-2">{entry.animal} field guide</Link>
                </div>
                <div className="grid grid-cols-2 gap-3 [&_figcaption]:mt-2 [&_figcaption]:text-[0.9375rem] [&_figcaption]:leading-5 [&_figcaption]:text-ink-200">
                    <figure>
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                            src={getPokemonArtSrc(entry.slug)}
                            alt={`${entry.name} official artwork`}
                            width={256}
                            height={256}
                            fetchPriority="high"
                            className="aspect-square w-full rounded-control bg-white/[0.06] object-contain p-4"
                        />
                        <figcaption>{entry.name}</figcaption>
                    </figure>
                    <figure>
                        <Link href={`/animals/${originalAnimalSlug(entry.speciesSlug)}`} aria-label={`${entry.animal} field guide`}>
                            <SpeciesPicture
                                slug={entry.speciesSlug}
                                alt={`${entry.animal}, the real animal ${entry.name} most resembles`}
                                priority
                                className="aspect-square rounded-control bg-white/[0.06]"
                                sizes="(min-width: 768px) 22vw, 45vw"
                                imageClassName="object-contain p-4"
                            />
                        </Link>
                        <figcaption>Real animal: {entry.animal}</figcaption>
                    </figure>
                </div>
            </header>

            {/* What was written for this Pokémon by hand comes first; the general comparison then folds away under it. */}
            <section className="max-w-3xl text-lg leading-8 text-ink-200">
                {noteParagraphs.map((paragraph) => <p key={paragraph} className="mt-3 first:mt-0">{paragraph}</p>)}
                {noteParagraphs.length > 0 ? (
                    <details className="fold mt-6 border-t border-white/10">
                        <summary><h2>{comparisonHeading}</h2></summary>
                        <div className="[&>p:first-child]:mt-0">{comparisonText}</div>
                    </details>
                ) : (
                    <>
                        <h2 className="part-title">{comparisonHeading}</h2>
                        {comparisonText}
                    </>
                )}
            </section>

            {species.map((item) => (
                <PokemonRealSpeciesSection key={item.slug} species={item} />
            ))}

            <FaqList title={`${entry.name} animal FAQ`} items={faqs} />

            {relatedEntries.length > 0 ? (
                <section>
                    <h2 className="part-title">More {entry.animal} comparisons in {entry.generationLabel}</h2>
                    <ul className="picks mt-4">
                        {relatedEntries.map((related) => (
                            <li key={related.slug}>
                                <Link href={`${POKEMON_ANIMAL_CANONICAL_BASE_PATH}/${related.slug}`}>
                                    {/* eslint-disable-next-line @next/next/no-img-element */}
                                    <img src={getPokemonIconSrc(related.slug)} alt="" width={64} height={64} loading="lazy" decoding="async" />
                                    <div>
                                        <h3>{related.name}</h3>
                                        <p>{confidenceCopy(related.confidence)}</p>
                                    </div>
                                </Link>
                            </li>
                        ))}
                    </ul>
                </section>
            ) : null}
        </article>
    );
}

export default async function PokemonAnimalSlugPage({params}: PokemonAnimalDetailPageProps) {
    const {locale, slug} = params;

    if (getPokemonAnimalGeneration(slug)) {
        return <PokemonGenerationPage locale={locale} slug={slug} />;
    }

    return <PokemonEntryPage locale={locale} slug={slug} />;
}
