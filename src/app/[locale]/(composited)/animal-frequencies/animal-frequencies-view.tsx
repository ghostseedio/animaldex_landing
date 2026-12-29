import type {Metadata} from "next";
import Link from "@/app/[locale]/_components/link";
import {
    behaviourSignatures,
    BEHAVIOUR_FREQUENCIES,
    countByFrequency,
    FREQUENCY_COPY,
    frequencyOf,
    type BehaviourFrequency,
    type BehaviourSignature
} from "@/data/animal-behaviours";
import {animalFrequenciesPagination as pagination} from "@/data/hub-pagination";
import {getSpeciesArtworkRoute, getSpeciesArtworkThumbnailUrl} from "@/data/species-artwork";
import {resolveSpeciesArtworkFiles} from "@/data/species-artwork-index";
import HubPaginationNav from "@/app/[locale]/(composited)/_components/hub-pagination-nav";
import type {PageHubPaginationWords} from "@/lib/page-hub-pagination-words";
import {originalAnimalSlug} from "@/lib/same-animal-pages";
import {getLocalePath, getMetadataLocale} from "@/lib/site";
import {localeConfig} from "@/i18n";
import {withOgCard} from "@/lib/og/og-image";
import FrequencyExplainer, {type FrequencyExplainerItem} from "@/components/explainers/frequency-explainer";
import {FREQUENCY_LESSONS, type FrequencyLessonKey} from "@/lib/frequency-lessons";
import {fillTrials, PAGE_TRIALS_WORDS_EN, type PageTrialsWords} from "@/lib/page-trials-words";

export const animalFrequenciesPageCount = pagination.pageCount(behaviourSignatures.length);

/** First letter → the page that starts that letter, for the A–Z jump row. */
const letterPages: Array<{letter: string; page: number}> = (() => {
    const seen = new Map<string, number>();
    behaviourSignatures.forEach((entry, index) => {
        const letter = entry.name.normalize("NFD").charAt(0).toUpperCase();
        if (/[A-Z]/.test(letter) && !seen.has(letter)) seen.set(letter, Math.floor(index / pagination.perPage) + 1);
    });
    return Array.from(seen, ([letter, page]) => ({letter, page}));
})();

const ICON_SIZE = 96;

/** One lesson's words: tab sublabel, headline and body (the data's FREQUENCY_LESSONS English is in the words). */
function lessonWords(words: PageTrialsWords, key: FrequencyLessonKey) {
    switch (key) {
        case "LOW": return {sublabel: words.freqLessonLowSublabel, title: words.freqLessonLowTitle, lesson: words.freqLessonLowBody};
        case "MID": return {sublabel: words.freqLessonMidSublabel, title: words.freqLessonMidTitle, lesson: words.freqLessonMidBody};
        case "HIGH": return {sublabel: words.freqLessonHighSublabel, title: words.freqLessonHighTitle, lesson: words.freqLessonHighBody};
        default: return {sublabel: words.freqLessonTwoSublabel, title: words.freqLessonTwoTitle, lesson: words.freqLessonTwoBody};
    }
}

/** A "seen in" line of the two-speed lesson; a domain with no key here keeps the data's own text. */
function seenInText(words: PageTrialsWords, domain: string, text: string) {
    if (domain === "STARS") return words.freqSeenStars;
    if (domain === "FOOD_NUTRITION") return words.freqSeenFood;
    if (domain === "SPORT_ATHLETICS") return words.freqSeenSport;
    return text;
}

/** One frequency's title, tempo and meaning (the data's FREQUENCY_COPY English is in the words). */
function frequencyWords(words: PageTrialsWords, frequency: BehaviourFrequency) {
    if (frequency === "LOW") return {title: words.freqLowTitle, tempo: words.freqLowTempo, meaning: words.freqLowMeaning};
    if (frequency === "MID") return {title: words.freqMidTitle, tempo: words.freqMidTempo, meaning: words.freqMidMeaning};
    if (frequency === "HIGH") return {title: words.freqHighTitle, tempo: words.freqHighTempo, meaning: words.freqHighMeaning};
    return FREQUENCY_COPY[frequency];
}

/** The explainer's four examples with their real snapshot rows (archetype, waveform). */
function buildExplainerItems(words: PageTrialsWords): FrequencyExplainerItem[] {
    return FREQUENCY_LESSONS.flatMap((lesson) => {
        const entry = behaviourSignatures.find((signature) => signature.slug === lesson.slug);
        if (!entry) return [];
        return [{
            ...lesson,
            ...lessonWords(words, lesson.key),
            ...(lesson.seenIn ? {seenIn: lesson.seenIn.map((line) => ({...line, text: seenInText(words, line.domain, line.text)}))} : {}),
            name: entry.name,
            archetype: entry.archetype,
            pathD: entry.waveform?.pathD ?? null,
            viewBox: entry.waveform?.viewBox ?? "0 0 100 50",
            waveDescription: entry.waveform?.description ?? null
        }];
    });
}

const FAQ_NUMBERS = [1, 2, 3, 4, 5, 6] as const;

function animalFrequenciesDescription(words: PageTrialsWords) {
    return fillTrials(words.freqDescription, {count: behaviourSignatures.length});
}

function animalFrequenciesFaq(words: PageTrialsWords): Array<{question: string; answer: string}> {
    return FAQ_NUMBERS.map((n) => ({
        question: words[`freqFaq${n}Q` as const],
        answer: words[`freqFaq${n}A` as const]
    }));
}

export function buildAnimalFrequenciesMetadata(locale: string, page: number, words: PageTrialsWords = PAGE_TRIALS_WORDS_EN): Metadata {
    const path = pagination.pagePath(page);
    // Pages 2..n are noindex, follow with the hub as canonical (Search
    // Console, Nov 2026: "discovered, not indexed" was led by these URLs).
    // Their links are still crawled; the hub is the one URL that ranks.
    const canonicalPath = page === 1 ? path : pagination.pagePath(1);
    const pageEntries = pagination.slice(behaviourSignatures, page);
    const title = page === 1 ? words.freqTitle : fillTrials(words.freqPageTitle, {page, total: animalFrequenciesPageCount});
    const description = page === 1
        ? animalFrequenciesDescription(words)
        : fillTrials(words.freqPageDescription, {
            first: pageEntries[0]?.name,
            last: pageEntries[pageEntries.length - 1]?.name,
            page,
            total: animalFrequenciesPageCount
        });

    return withOgCard({
        title,
        description,
        keywords: [
            "animal frequencies",
            "animal frequency meaning",
            "animal behaviour",
            "animal behavior science",
            "science behind animal behaviour",
            "animal behaviour patterns",
            "why animals behave the way they do"
        ],
        ...(page > 1 ? {robots: {index: false, follow: true}} : {}),
        alternates: {
            canonical: getLocalePath(locale, canonicalPath),
            languages: localeConfig.locales.reduce((all, item) => {
                all[item] = getLocalePath(item, canonicalPath);
                return all;
            }, {"x-default": getLocalePath(localeConfig.defaultLocale, canonicalPath)} as Record<string, string>)
        },
        openGraph: {
            type: "website",
            locale: getMetadataLocale(locale),
            title,
            description,
            url: getLocalePath(locale, path)
        }
    }, words.freqOgAlt, "page", "animal-frequencies");
}

/** Page 1 is the full hub; later pages carry only the paged signature grid. */
/**
 * Icon per species on a page: a direct thumbnail for files the bucket holds,
 * the artwork route for the rest (a species with no artwork lands on the
 * placeholder). Loaded by the route so the view can stay synchronous.
 */
export async function loadAnimalFrequenciesIcons(page: number): Promise<Record<string, string>> {
    const slugs = pagination.slice(behaviourSignatures, page).map((entry) => entry.slug);
    const files = await resolveSpeciesArtworkFiles(slugs).catch(() => new Map<string, string | null>());
    return Object.fromEntries(slugs.map((slug) => {
        const file = files.get(slug);
        return [slug, file ? getSpeciesArtworkThumbnailUrl(slug, file, ICON_SIZE) : getSpeciesArtworkRoute(slug, ICON_SIZE)];
    }));
}

export default function AnimalFrequenciesView({locale, page, icons, words, pagingWords}: {locale: string; page: number; icons: Record<string, string>; words: PageTrialsWords; pagingWords?: PageHubPaginationWords}) {
    const params = {locale};
    const isFirstPage = page === 1;
    const totals = countByFrequency(behaviourSignatures);
    const pageEntries = pagination.slice(behaviourSignatures, page);
    const rangeStart = (page - 1) * pagination.perPage + 1;
    const rangeEnd = rangeStart + pageEntries.length - 1;

    const faq = animalFrequenciesFaq(words);
    const frequencyExplainerItems = buildExplainerItems(words);
    const faqSchema = {
        "@context": "https://schema.org",
        "@type": "FAQPage",
        mainEntity: faq.map((item) => ({
            "@type": "Question",
            name: item.question,
            acceptedAnswer: {"@type": "Answer", text: item.answer}
        }))
    };

    return (
        <>
            {isFirstPage ? (
                <script
                    type="application/ld+json"
                    dangerouslySetInnerHTML={{__html: JSON.stringify(faqSchema).replace(/</g, "\\u003c")}}
                />
            ) : null}

            {isFirstPage ? (
            <>
            <section className="border-b border-line-300 px-5 pb-16 pt-12 sm:px-8">
                <div className="mx-auto max-w-5xl">
                    <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-primary-300">
                        {words.freqEyebrow}
                    </p>
                    <h1 className="mt-4 max-w-3xl font-display text-4xl leading-[1.08] text-white sm:text-6xl">
                        {words.freqHeroTitle}
                    </h1>
                    <p className="mt-6 max-w-3xl text-lg leading-8 text-ink-200">
                        {words.freqHeroLeadOne}
                    </p>
                    <p className="mt-4 max-w-3xl text-lg leading-8 text-ink-200">
                        {fillTrials(words.freqHeroLeadTwo, {count: behaviourSignatures.length.toLocaleString(params.locale)})}
                    </p>
                    <p className="mt-4 max-w-3xl text-lg leading-8 text-ink-200">
                        {words.freqHeroLeadThree}
                    </p>
                </div>
            </section>

            <section className="border-b border-line-300 px-5 py-12 sm:px-8">
                <div className="mx-auto max-w-5xl">
                    <FrequencyExplainer items={frequencyExplainerItems} words={{freqExplainerEyebrow: words.freqExplainerEyebrow, freqExplainerTitle: words.freqExplainerTitle, freqExplainerDescription: words.freqExplainerDescription, freqExplainerPause: words.freqExplainerPause, freqExplainerPlay: words.freqExplainerPlay, freqExplainerSeenIn: words.freqExplainerSeenIn, freqCardWaveLabel: words.freqCardWaveLabel}} />
                </div>
            </section>

            <section className="border-b border-line-300 px-5 py-16 sm:px-8">
                <div className="mx-auto max-w-5xl">
                    <h2 className="font-display text-3xl text-white">{words.freqMeansTitle}</h2>
                    <p className="mt-4 max-w-3xl leading-7 text-ink-200">
                        {words.freqMeansBody}{" "}
                        <Link href="/animal-symbolism" className="text-primary-200 underline-offset-4 hover:underline">
                            {words.freqMeansLink}
                        </Link>{" "}
                        {words.freqMeansBodyEnd}
                    </p>

                    <dl className="mt-10 grid gap-px border border-line-300 bg-line-300 sm:grid-cols-3">
                        {BEHAVIOUR_FREQUENCIES.map((frequency) => {
                            const copy = frequencyWords(words, frequency);
                            return (
                            <div key={frequency} className="bg-canvas-950 p-6">
                                <dt className="flex items-baseline justify-between gap-3">
                                    <span className="font-display text-xl text-white">
                                        {copy.title}
                                    </span>
                                    <span className="font-mono text-sm tabular-nums text-primary-300">
                                        {totals[frequency].toLocaleString(params.locale)}
                                    </span>
                                </dt>
                                <dd className="mt-1 text-[11px] font-semibold uppercase tracking-[0.14em] text-ink-400">
                                    {copy.tempo}
                                </dd>
                                <dd className="mt-3 text-sm leading-6 text-ink-200">
                                    {copy.meaning}
                                </dd>
                            </div>
                            );
                        })}
                    </dl>
                </div>
            </section>

            <section className="border-b border-line-300 px-5 py-16 sm:px-8">
                <div className="mx-auto max-w-5xl">
                    <h2 className="font-display text-3xl text-white">{words.freqLessonsTitle}</h2>
                    <p className="mt-4 max-w-3xl leading-7 text-ink-200">
                        {words.freqLessonsBody}
                    </p>
                    <div className="mt-8 grid gap-px border border-line-300 bg-line-300 sm:grid-cols-2">
                        {frequencyExplainerItems.map((item) => (
                            <div key={item.key} className="flex flex-col gap-2 bg-canvas-950 p-6">
                                <p className="font-mono text-[11px] font-bold tracking-wide text-primary-300">{item.label}</p>
                                <h3 className="font-display text-xl text-white">{item.title}</h3>
                                <p className="text-sm leading-6 text-ink-200">{item.lesson}</p>
                                <Link href={`/animals/${item.slug}`} className="mt-auto pt-2 text-sm font-semibold text-primary-200 underline-offset-4 hover:underline">
                                    {fillTrials(words.freqLessonSee, {name: item.name})}
                                </Link>
                            </div>
                        ))}
                    </div>
                </div>
            </section>

            </>
            ) : (
                <section className="border-b border-line-300 px-5 pb-10 pt-12 sm:px-8">
                    <div className="mx-auto max-w-6xl">
                        <Link
                            href={pagination.pagePath(1)}
                            className="text-[11px] font-semibold uppercase tracking-[0.18em] text-primary-300 underline-offset-4 hover:underline"
                        >
                            {words.freqEyebrow}
                        </Link>
                        <h1 className="mt-4 font-display text-4xl leading-[1.08] text-white sm:text-5xl">
                            {fillTrials(words.freqPagedTitle, {first: pageEntries[0]?.name, last: pageEntries[pageEntries.length - 1]?.name})}
                        </h1>
                        <p className="mt-4 max-w-3xl text-lg leading-8 text-ink-200">
                            {words.freqPagedLead}
                        </p>
                    </div>
                </section>
            )}

            <section id={pagination.anchor} className="scroll-mt-24 border-b border-line-300 px-5 py-16 sm:px-8">
                <div className="mx-auto max-w-6xl">
                    <h2 className="font-display text-3xl text-white">{words.freqSigTitle}</h2>
                    <p className="mt-3 max-w-3xl leading-7 text-ink-200">
                        {words.freqSigIntro}{" "}
                        {fillTrials(words.freqSigCount, {
                            count: behaviourSignatures.length.toLocaleString(params.locale),
                            from: rangeStart.toLocaleString(params.locale),
                            to: rangeEnd.toLocaleString(params.locale)
                        })}
                    </p>

                    <nav aria-label={words.freqJumpLabel} className="mt-6 flex flex-wrap gap-1">
                        {letterPages.map(({letter, page: letterPage}) => (
                            <Link
                                key={letter}
                                href={`${pagination.pagePath(letterPage)}#${pagination.anchor}`}
                                aria-label={fillTrials(words.freqJumpLetter, {letter, page: letterPage})}
                                className="flex h-9 w-9 items-center justify-center border border-line-300 font-mono text-sm text-ink-300 transition-colors hover:border-primary-300 hover:text-white"
                            >
                                {letter}
                            </Link>
                        ))}
                    </nav>

                    <div className="mt-8 grid gap-px border border-line-300 bg-line-300 sm:grid-cols-2 lg:grid-cols-3">
                        {pageEntries.map((entry) => (
                            <SignatureCard key={entry.slug} entry={entry} iconSrc={icons[entry.slug] ?? getSpeciesArtworkRoute(entry.slug, ICON_SIZE)} words={words} />
                        ))}
                    </div>

                    <HubPaginationNav
                        pagination={pagination}
                        page={page}
                        totalPages={animalFrequenciesPageCount}
                        locale={params.locale}
                        label={words.freqPaginationLabel}
                        words={pagingWords}
                    />
                </div>
            </section>

            {isFirstPage ? (
            <section className="px-5 py-16 sm:px-8">
                <div className="mx-auto max-w-4xl">
                    <h2 className="font-display text-3xl text-white">{words.faqTitle}</h2>
                    <div className="mt-8 flex flex-col gap-px border border-line-300 bg-line-300">
                        {faq.map((item) => (
                            <div key={item.question} className="bg-canvas-950 p-6">
                                <h3 className="font-display text-lg text-white">{item.question}</h3>
                                <p className="mt-3 leading-7 text-ink-200">{item.answer}</p>
                            </div>
                        ))}
                    </div>

                    <p className="mt-10 leading-7 text-ink-300">
                        {words.freqNextLead}{" "}
                        <Link href="/animal-trials" className="text-primary-200 underline-offset-4 hover:underline">
                            {words.freqNextTrials}
                        </Link>
                        {words.freqNextSep}{" "}
                        <Link href="/animal-powers" className="text-primary-200 underline-offset-4 hover:underline">
                            {words.nextPowers}
                        </Link>
                        {words.nextOr}{" "}
                        <Link href="/animals" className="text-primary-200 underline-offset-4 hover:underline">
                            {words.nextEncyclopedia}
                        </Link>{words.nextEnd}
                    </p>
                </div>
            </section>
            ) : null}
        </>
    );
}

function SignatureCard({entry, iconSrc, words}: {entry: BehaviourSignature; iconSrc: string; words: PageTrialsWords}) {
    const frequency = frequencyOf(entry.frequency);
    const mode = entry.modes[0]?.label;

    return (
        <Link
            href={`/animals/${originalAnimalSlug(entry.slug)}`}
            className="group flex flex-col gap-4 bg-canvas-950 p-6 transition-colors hover:bg-canvas-900"
        >
            <div className="flex items-center justify-between gap-3">
                <div className="flex min-w-0 items-center gap-3">
                    {/* Decorative: the species name sits right beside it. */}
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                        src={iconSrc}
                        alt=""
                        width={44}
                        height={44}
                        loading="lazy"
                        decoding="async"
                        className="h-11 w-11 shrink-0 rounded-md border border-line-300 bg-surface-800/60 object-contain p-0.5"
                    />
                    <h3 className="font-display text-xl leading-tight text-white group-hover:text-primary-200">
                        {entry.name}
                    </h3>
                </div>
                <span className="shrink-0 border border-primary-500/30 bg-primary-400/10 px-2 py-0.5 font-mono text-[11px] font-bold tracking-wide text-primary-200">
                    {frequency}
                </span>
            </div>

            <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-ink-400">{entry.archetype}</p>

            {entry.waveform?.pathD ? (
                <svg
                    viewBox={entry.waveform.viewBox}
                    preserveAspectRatio="none"
                    className="h-14 w-full text-primary-400"
                    role="img"
                    aria-label={entry.waveform.description ?? fillTrials(words.freqCardWaveLabel, {name: entry.name})}
                >
                    <path d={entry.waveform.pathD} fill="none" stroke="currentColor" strokeWidth="1.6" vectorEffect="non-scaling-stroke" />
                </svg>
            ) : null}

            {mode ? <p className="line-clamp-2 text-sm text-ink-300">{mode}</p> : null}
            {entry.closingLine ? <p className="line-clamp-3 text-sm leading-6 text-ink-200">{entry.closingLine}</p> : null}
        </Link>
    );
}
