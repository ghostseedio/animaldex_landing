import {Metadata} from "next";
import PageVideo from "@/app/[locale]/(composited)/_components/page-video/page-video";
import Link from "@/app/[locale]/_components/link";
import PairHead from "@/app/[locale]/(composited)/animal-hybrids/[slug]/pair-head";
import HybridCardList from "@/app/[locale]/(composited)/animal-hybrids/hybrid-card-list";
import {hybridCardsOf} from "@/app/[locale]/(composited)/animal-hybrids/hybrid-card-pictures";
import {ANIMAL_HYBRID_CANONICAL_BASE_PATH, getAnimalHybridForPair} from "@/data/animal-hybrids";
import {
    buildAnimalFusionSlug,
    getFusableSpecies,
    getPublishedAnimalFusion,
    getRelatedAnimalFusions,
    type AnimalFusionEntry,
    type FusableSpecies
} from "@/data/animal-fusions";
import {speciesPictureSrc} from "@/data/species-artwork-index";
import {englishOnlyLanguageAlternates} from "@/lib/content-metadata";
import {fillHybrids, hybridsStatLabel, splitHybridsLink, type PageHybridsWords} from "@/lib/page-hybrids-words";
import {originalAnimalSlug} from "@/lib/same-animal-pages";
import {getAbsoluteUrl, getLocalePath, getMetadataLocale} from "@/lib/site";
import {withOgCard} from "@/lib/og/og-image";
import {templateSafeTitle} from "@/lib/brand-title";

export type ResolvedFusion = {
    entry: AnimalFusionEntry;
    receiver: FusableSpecies;
    donor: FusableSpecies;
};

/** A fusion in the build snapshot, with both animals. */
export function resolvePublishedFusion(slug: string): ResolvedFusion | null {
    const entry = getPublishedAnimalFusion(slug);
    const receiver = entry ? getFusableSpecies(entry.receiverSlug) : null;
    const donor = entry ? getFusableSpecies(entry.donorSlug) : null;
    return entry && receiver && donor ? {entry, receiver, donor} : null;
}

function fusionTitle({entry, receiver, donor}: ResolvedFusion, words: PageHybridsWords) {
    return fillHybrids(words.fusionTitle, {receiver: receiver.name, donor: donor.name, name: entry.name});
}

function fusionAnswer({entry, receiver, donor}: ResolvedFusion, words: PageHybridsWords) {
    return fillHybrids(words.fusionAnswer, {receiver: receiver.name, donor: donor.name, name: entry.name, receiverPrinciple: entry.receiverPrinciple, donorPrinciple: entry.donorPrinciple, expression: entry.expression});
}

export function fusionMetadata(fusion: ResolvedFusion, locale: string, words: PageHybridsWords): Metadata {
    const title = fusionTitle(fusion, words);
    const description = fusionAnswer(fusion, words).slice(0, 300);
    const path = `${ANIMAL_HYBRID_CANONICAL_BASE_PATH}/${fusion.entry.slug}`;

    return withOgCard({
        title: templateSafeTitle(title),
        description,
        alternates: englishOnlyLanguageAlternates(path),
        openGraph: {
            type: "article",
            locale: getMetadataLocale(locale),
            title: `${title} | AnimalDex`,
            description,
            url: getLocalePath(locale, path)
        },
        twitter: {
            card: "summary",
            title: `${title} | AnimalDex`,
            description
        }
    }, title, "hybrid", fusion.entry.slug);
}

export default function AnimalFusionView({fusion, locale, words}: {fusion: ResolvedFusion; locale: string; words: PageHybridsWords}) {
    const {entry, receiver, donor} = fusion;
    const title = fusionTitle(fusion, words);
    const answer = fusionAnswer(fusion, words);
    const pageUrl = getAbsoluteUrl(locale, `${ANIMAL_HYBRID_CANONICAL_BASE_PATH}/${entry.slug}`);
    const reverseSlug = buildAnimalFusionSlug(donor.slug, receiver.slug);
    const reverse = getPublishedAnimalFusion(reverseSlug);
    const relatedCards = hybridCardsOf(getRelatedAnimalFusions(entry).map((related) => related.slug));
    const hybrid = getAnimalHybridForPair(receiver.slug, donor.slug);
    const boosts = [
        entry.primaryStat && entry.boostPrimary > 0 ? `+${entry.boostPrimary} ${hybridsStatLabel(words, entry.primaryStat)}` : null,
        entry.secondaryStat && entry.boostSecondary > 0 ? `+${entry.boostSecondary} ${hybridsStatLabel(words, entry.secondaryStat)}` : null
    ].filter(Boolean);
    const [reverseBefore, reverseAfter] = splitHybridsLink(words.fusionReverse);
    const [noReverseBefore, noReverseAfter] = splitHybridsLink(fillHybrids(words.fusionNoReverse, {donor: donor.name, receiver: receiver.name}));
    const schema = [
        {
            "@context": "https://schema.org",
            "@type": "Article",
            headline: title,
            description: answer,
            url: pageUrl,
            dateModified: entry.updatedAt,
            inLanguage: locale,
            author: {"@type": "Organization", name: "AnimalDex"},
            publisher: {"@type": "Organization", name: "AnimalDex"},
            about: [receiver, donor].map((species) => ({"@type": "Thing", name: species.name, url: getAbsoluteUrl(locale, `/animals/${originalAnimalSlug(species.slug)}`)}))
        },
        {
            "@context": "https://schema.org",
            "@type": "BreadcrumbList",
            itemListElement: [
                {"@type": "ListItem", position: 1, name: "AnimalDex", item: getAbsoluteUrl(locale)},
                {"@type": "ListItem", position: 2, name: words.title, item: getAbsoluteUrl(locale, ANIMAL_HYBRID_CANONICAL_BASE_PATH)},
                {"@type": "ListItem", position: 3, name: title, item: pageUrl}
            ]
        }
    ];

    return (
        <article className="page flex flex-col gap-12 md:gap-16">
            <script type="application/ld+json" dangerouslySetInnerHTML={{__html: JSON.stringify(schema)}} />

            <PairHead
                animals={[receiver, donor].map(({slug, name}) => ({slug, name, picture: speciesPictureSrc(slug)}))}
                artworkAlt={words.artworkAlt}
                back={`${ANIMAL_HYBRID_CANONICAL_BASE_PATH}#fuse`}
                title={<>{receiver.name} + {donor.name}</>}
                name={`${words.principleFusion}: ${entry.name}`}
                answer={answer}
                words={words}
            />

            {locale === "en" ? (
                <div className="editorial empty:hidden [&>section]:mb-0">
                    <PageVideo
                        type="fusion"
                        slug={entry.slug}
                        pageTitle={fillHybrids(words.fusionVideoTitle, {receiver: receiver.name, donor: donor.name})}
                        pageDescription={entry.expression}
                        pageUrl={pageUrl}
                        copy={{kicker: words.fusionVideoKicker, blurb: fillHybrids(words.fusionVideoBlurb, {receiver: receiver.name, donor: donor.name}), footnote: words.fusionVideoFootnote}}
                    />
                </div>
            ) : null}

            <section className="max-w-3xl [&>p]:mt-3 [&>p]:text-lg [&>p]:leading-8 [&>p]:text-ink-200">
                <h2 className="part-title">{words.learnedSubPrinciple}: {entry.name}</h2>
                <p>{entry.expression}</p>
                {boosts.length > 0 ? <p className="font-semibold">{boosts.join(" · ")}</p> : null}
                <p><b className="text-white">{words.helpsIn}</b> {entry.scenarioTags.map((tag) => tag.replace(/_/g, " ")).join(", ")}</p>
            </section>

            <section className="max-w-3xl [&>p]:mt-4 [&>p]:text-lg [&>p]:leading-8 [&>p]:text-ink-200">
                <h2 className="part-title">{words.fusionWorksTitle}</h2>
                <ul className="rows mt-4">
                    {[
                        {role: words.receiverKeeps, species: receiver, principle: entry.receiverPrinciple},
                        {role: words.donorTeaches, species: donor, principle: entry.donorPrinciple}
                    ].map(({role, species, principle}) => (
                        <li key={species.slug}>
                            <Link href={`/animals/${originalAnimalSlug(species.slug)}`} className="row">
                                <div>
                                    <span className="label-sm block">{role}</span>
                                    <h3 className="font-sans text-[1.0625rem] font-semibold text-white">{species.name}</h3>
                                    <span className="mt-0.5 block text-[0.9375rem] leading-5 text-ink-300">{words.animalPower} {principle}</span>
                                </div>
                            </Link>
                        </li>
                    ))}
                </ul>
                <p>{fillHybrids(words.fusionWorksBody, {receiver: receiver.name, principle: entry.receiverPrinciple, donor: donor.name})}</p>
                <p>
                    {words.fusionOneWay}{" "}
                    {reverse ? (
                        <>{reverseBefore}<Link href={`${ANIMAL_HYBRID_CANONICAL_BASE_PATH}/${reverse.slug}`} className="link">{fillHybrids(words.fusionReverseLink, {donor: donor.name, name: reverse.name, receiver: receiver.name})}</Link>{reverseAfter}</>
                    ) : (
                        <>{noReverseBefore}<Link href={`${ANIMAL_HYBRID_CANONICAL_BASE_PATH}?receiver=${donor.slug}&donor=${receiver.slug}#fuse`} className="link">{words.fusionNoReverseLink}</Link>{noReverseAfter}</>
                    )}
                </p>
            </section>

            {hybrid ? (
                <section>
                    <h2 className="part-title">{words.sameAsHybrid}</h2>
                    <HybridCardList cards={hybridCardsOf([hybrid.slug])} words={words} />
                </section>
            ) : null}

            {relatedCards.length > 0 ? (
                <section>
                    <h2 className="part-title">{words.relatedFusions}</h2>
                    <HybridCardList cards={relatedCards} words={words} />
                </section>
            ) : null}
        </article>
    );
}
