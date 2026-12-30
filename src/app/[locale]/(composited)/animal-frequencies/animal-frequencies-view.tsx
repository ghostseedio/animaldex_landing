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
import {speciesPictureSrc} from "@/data/species-artwork-index";
import FaqList from "@/app/[locale]/(composited)/_components/faq-list";
import HubPaginationNav from "@/app/[locale]/(composited)/_components/hub-pagination-nav";
import NextLinks from "@/app/[locale]/(composited)/_components/next-links";
import type {PageHubPaginationWords} from "@/lib/page-hub-pagination-words";
import {originalAnimalSlug} from "@/lib/same-animal-pages";
import {getLocalePath, getMetadataLocale} from "@/lib/site";
import {localeConfig} from "@/i18n";
import {withOgCard} from "@/lib/og/og-image";
import {FREQUENCY_LESSONS, type FrequencyLessonKey} from "@/lib/frequency-lessons";
import {domainDisplayTitle} from "@/lib/system-dynamics";
import {fillTrials, PAGE_TRIALS_WORDS_EN, type PageTrialsWords} from "@/lib/page-trials-words";

export const animalFrequenciesPageCount = pagination.pageCount(behaviourSignatures.length);

/**
 * A letter's page: where three of its animals first follow each other. A renamed animal keeps its old place in the list,
 * so the first name with a letter can stand far from the others.
 */
const letterPages: Array<{letter: string; page: number}> = (() => {
    const letters = behaviourSignatures.map((entry) => entry.name.normalize("NFD").charAt(0).toUpperCase());
    return Array.from("ABCDEFGHIJKLMNOPQRSTUVWXYZ").flatMap((letter) => {
        const together = letters.findIndex((_, index) => [0, 1, 2].every((step) => letters[index + step] === letter));
        const start = together < 0 ? letters.indexOf(letter) : together;
        return start < 0 ? [] : [{letter, page: Math.floor(start / pagination.perPage) + 1}];
    });
})();

/** One lesson's words: the frequency's name, headline and body (the data's FREQUENCY_LESSONS English is in the words). */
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

const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/** Page 1 is the full hub; later pages carry only the paged list. */
export default function AnimalFrequenciesView({locale, page, words, pagingWords}: {locale: string; page: number; words: PageTrialsWords; pagingWords?: PageHubPaginationWords}) {
    const isFirstPage = page === 1;
    const pageEntries = pagination.slice(behaviourSignatures, page);
    const rangeStart = (page - 1) * pagination.perPage + 1;
    const count = behaviourSignatures.length.toLocaleString(locale);

    const list = (
        <section id={pagination.anchor} className="scroll-mt-24">
            <h2 className="part-title">{words.freqSigTitle}</h2>
            <p className="part-intro">
                {words.freqSigIntro}{" "}
                {fillTrials(words.freqSigCount, {
                    count,
                    from: rangeStart.toLocaleString(locale),
                    to: (rangeStart + pageEntries.length - 1).toLocaleString(locale)
                })}
            </p>
            <nav aria-label={words.freqJumpLabel} className="mt-5 flex flex-wrap gap-2">
                {letterPages.map(({letter, page: letterPage}) => (
                    <Link
                        key={letter}
                        href={`${pagination.pagePath(letterPage)}#${pagination.anchor}`}
                        aria-label={fillTrials(words.freqJumpLetter, {letter, page: letterPage})}
                        className="chip chip-link min-w-[2.25rem] justify-center"
                    >
                        {letter}
                    </Link>
                ))}
            </nav>
            <ul className="picks mt-6">
                {pageEntries.map((entry) => <SignatureRow key={entry.slug} entry={entry} words={words} />)}
            </ul>
            <HubPaginationNav
                pagination={pagination}
                page={page}
                totalPages={animalFrequenciesPageCount}
                locale={locale}
                label={words.freqPaginationLabel}
                words={pagingWords}
            />
        </section>
    );

    if (!isFirstPage) {
        return (
            <div className="page flex flex-col gap-10">
                <header className="page-head">
                    <nav aria-label="Breadcrumb" className="flex text-sm text-ink-300 [&_a:hover]:text-white [&_a]:py-1">
                        <Link href={pagination.pagePath(1)}>{words.freqEyebrow}</Link>
                    </nav>
                    <h1>{fillTrials(words.freqPagedTitle, {first: pageEntries[0]?.name, last: pageEntries[pageEntries.length - 1]?.name})}</h1>
                    <p>{words.freqPagedLead}</p>
                </header>
                {list}
            </div>
        );
    }

    const faq = animalFrequenciesFaq(words);
    const totals = countByFrequency(behaviourSignatures);
    const seenIn = FREQUENCY_LESSONS.flatMap((lesson) => lesson.seenIn ?? []);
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
        <div className="page flex flex-col gap-12 md:gap-16">
            <script
                type="application/ld+json"
                dangerouslySetInnerHTML={{__html: JSON.stringify(faqSchema).replace(/</g, "\\u003c")}}
            />

            <header className="page-head">
                <h1>{words.freqHeroTitle}</h1>
                <p>{words.freqHeroLeadThree}</p>
            </header>

            <section>
                <h2 className="part-title">{words.freqExplainerTitle}</h2>
                <p className="part-intro">{words.freqExplainerDescription}</p>
                <ul className="picks mt-4 md:!grid-cols-2 [&_a]:!items-start [&_img]:!h-24 [&_img]:!w-24">
                    {FREQUENCY_LESSONS.map(({key, slug}) => {
                        const entry = behaviourSignatures.find((signature) => signature.slug === slug);
                        const {sublabel, title, lesson} = lessonWords(words, key);
                        return entry ? (
                            <li key={key}>
                                <Link href={`/animals/${originalAnimalSlug(slug)}`}>
                                    <Picture slug={slug} size={96} />
                                    <div className="min-w-0 flex-1">
                                        <h3>{title}</h3>
                                        <p>{sublabel}</p>
                                        <Wave entry={entry} words={words} className="my-2 h-12" />
                                        <p>{lesson}</p>
                                        <p className="mt-1 !text-ink-100">{fillTrials(words.freqLessonSee, {name: entry.name})}</p>
                                    </div>
                                </Link>
                            </li>
                        ) : null;
                    })}
                </ul>
                <details className="fold border-t border-white/10">
                    <summary><h2>{words.freqMeansTitle}</h2></summary>
                    <div className="flex flex-col gap-3">
                        <p>{words.freqHeroLeadOne}</p>
                        <p>{fillTrials(words.freqHeroLeadTwo, {count})}</p>
                        <p>
                            {words.freqMeansBody}{" "}
                            <Link href="/animal-symbolism" className="link">{words.freqMeansLink}</Link>{" "}
                            {words.freqMeansBodyEnd}
                        </p>
                        <dl className="divide-y divide-white/10 [&>div]:py-3">
                            {BEHAVIOUR_FREQUENCIES.map((frequency) => {
                                const copy = frequencyWords(words, frequency);
                                return (
                                    <div key={frequency}>
                                        <dt className="font-semibold text-white">{copy.title} <span className="font-normal text-ink-300">{totals[frequency].toLocaleString(locale)}</span></dt>
                                        <dd className="text-ink-300">{copy.tempo}</dd>
                                        <dd>{copy.meaning}</dd>
                                    </div>
                                );
                            })}
                        </dl>
                    </div>
                </details>
                <details className="fold">
                    <summary><h2>{words.freqLessonsTitle}</h2></summary>
                    <div className="flex flex-col gap-3">
                        <p>{words.freqLessonsBody}</p>
                        <dl className="[&_dd]:mb-2 [&_dt]:font-semibold [&_dt]:text-white">
                            {seenIn.map(({domain, text}) => (
                                <div key={domain}>
                                    <dt>{fillTrials(words.freqExplainerSeenIn, {domain: domainDisplayTitle(domain)})}</dt>
                                    <dd>{seenInText(words, domain, text)}</dd>
                                </div>
                            ))}
                        </dl>
                    </div>
                </details>
            </section>

            {list}

            <FaqList title={words.faqTitle} items={faq} />

            <NextLinks
                title={words.freqNextLead.replace(":", "")}
                links={[
                    {href: "/animal-trials", label: capital(words.freqNextTrials)},
                    {href: "/animal-powers", label: capital(words.nextPowers)},
                    {href: "/animals", label: capital(words.nextEncyclopedia)}
                ]}
            />
        </div>
    );
}

function Picture({slug, size}: {slug: string; size: number}) {
    // Decorative: the words beside it name the animal.
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={speciesPictureSrc(slug)} alt="" width={size} height={size} loading="lazy" decoding="async" />;
}

/** The animal's rhythm, drawn. */
function Wave({entry, words, className}: {entry: BehaviourSignature; words: PageTrialsWords; className: string}) {
    return entry.waveform?.pathD ? (
        <svg
            viewBox={entry.waveform.viewBox}
            preserveAspectRatio="none"
            className={`w-full text-primary-400 ${className}`}
            role="img"
            aria-label={entry.waveform.description ?? fillTrials(words.freqCardWaveLabel, {name: entry.name})}
        >
            <path d={entry.waveform.pathD} fill="none" stroke="currentColor" strokeWidth="2" vectorEffect="non-scaling-stroke" />
        </svg>
    ) : null;
}

function SignatureRow({entry, words}: {entry: BehaviourSignature; words: PageTrialsWords}) {
    return (
        <li>
            <Link href={`/animals/${originalAnimalSlug(entry.slug)}`}>
                <Picture slug={entry.slug} size={64} />
                <div className="min-w-0 flex-1">
                    <h3>{entry.name}</h3>
                    <p><b className="font-semibold text-ink-100">{frequencyWords(words, frequencyOf(entry.frequency)).title}</b> {entry.archetype}</p>
                    <Wave entry={entry} words={words} className="my-1 h-7" />
                    {entry.modes[0]?.label ? <p className="line-clamp-1 md:line-clamp-2">{entry.modes[0].label}</p> : null}
                    {entry.closingLine ? <p className="hidden md:mt-1 md:line-clamp-3">{entry.closingLine}</p> : null}
                </div>
            </Link>
        </li>
    );
}
