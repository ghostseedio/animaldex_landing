import type {Metadata} from "next";
import Link from "@/app/[locale]/_components/link";
import {animalTrials, countByFrequency, type AnimalTrialEntry} from "@/data/animal-behaviours";
import {animalTrialsPagination as pagination} from "@/data/hub-pagination";
import HubPaginationNav from "@/app/[locale]/(composited)/_components/hub-pagination-nav";
import type {PageHubPaginationWords} from "@/lib/page-hub-pagination-words";
import {getLocalePath, getMetadataLocale} from "@/lib/site";
import {localeConfig} from "@/i18n";
import {withOgCard} from "@/lib/og/og-image";
import {fillTrials, PAGE_TRIALS_WORDS_EN, type PageTrialsWords} from "@/lib/page-trials-words";
import {hubIndexWords} from "@/lib/hub-index-words";
import {trialCardKey, trialCardRow} from "@/lib/trial-cards";
import TrialCards from "./trial-cards";

export const animalTrialsPageCount = pagination.pageCount(animalTrials.length);

const FAQ_NUMBERS = [1, 2, 3, 4, 5] as const;

function animalTrialsDescription(words: PageTrialsWords) {
    return fillTrials(words.trialsDescription, {count: animalTrials.length});
}

function animalTrialsFaq(words: PageTrialsWords): Array<{question: string; answer: string}> {
    return FAQ_NUMBERS.map((n) => ({
        question: words[`trialsFaq${n}Q` as const],
        answer: words[`trialsFaq${n}A` as const]
    }));
}

export function buildAnimalTrialsMetadata(locale: string, page: number, words: PageTrialsWords = PAGE_TRIALS_WORDS_EN): Metadata {
    const path = pagination.pagePath(page);
    const baseDescription = animalTrialsDescription(words);
    const title = page === 1 ? hubIndexWords(locale).trialsMetaTitle : fillTrials(words.trialsPageTitle, {page, total: animalTrialsPageCount});
    const description = page === 1
        ? baseDescription
        : fillTrials(words.trialsPageDescription, {
            from: (page - 1) * pagination.perPage + 1,
            to: Math.min(page * pagination.perPage, animalTrials.length),
            total: animalTrials.length,
            description: baseDescription
        });

    return withOgCard({
        title,
        description,
        keywords: [
            "biomimicry",
            "biomimicry examples",
            "similarities between humans and animals",
            "what humans can learn from animals",
            "animal trials",
            "animal inspired challenges",
            "copying animal behaviour",
            "nature inspired problem solving"
        ],
        alternates: {
            canonical: getLocalePath(locale, path),
            languages: localeConfig.locales.reduce((all, item) => {
                all[item] = getLocalePath(item, path);
                return all;
            }, {"x-default": getLocalePath(localeConfig.defaultLocale, path)} as Record<string, string>)
        },
        openGraph: {
            type: "website",
            locale: getMetadataLocale(locale),
            title,
            description,
            url: getLocalePath(locale, path)
        }
    }, words.trialsOgAlt, "page", "animal-trials");
}

/** Page 1 is the full hub; later pages carry only the paged Trial list. */
export default function AnimalTrialsView({locale, page, words, pagingWords}: {locale: string; page: number; words: PageTrialsWords; pagingWords?: PageHubPaginationWords}) {
    const params = {locale};
    const isFirstPage = page === 1;
    const pageTrials = pagination.slice(animalTrials, page);
    const rangeStart = (page - 1) * pagination.perPage + 1;
    const rangeEnd = rangeStart + pageTrials.length - 1;
    const totals = countByFrequency(animalTrials);
    const species = new Set(animalTrials.map((trial) => trial.slug)).size;

    const faq = animalTrialsFaq(words);
    const faqSchema = {
        "@context": "https://schema.org",
        "@type": "FAQPage",
        mainEntity: faq.map((item) => ({
            "@type": "Question",
            name: item.question,
            acceptedAnswer: {"@type": "Answer", text: item.answer}
        }))
    };

    // Four different numbers (WEB-29): every species has one Power and every
    // Trial a tempo, so "Powers" and "Classified by tempo" only repeated the first two.
    const stats = [
        {value: animalTrials.length, label: words.trialsStatTrials},
        {value: species, label: words.trialsStatSpecies},
        {value: totals.LOW, label: words.trialsStatSlow},
        {value: totals.HIGH, label: words.trialsStatFast}
    ];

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
                        {words.trialsEyebrow}
                    </p>
                    <h1 className="mt-4 max-w-3xl font-display text-4xl leading-[1.08] text-white sm:text-6xl">
                        {words.trialsHeroTitle}
                    </h1>
                    <p className="mt-6 max-w-3xl text-lg leading-8 text-ink-200">
                        {words.trialsHeroLeadOne}
                    </p>
                    <p className="mt-4 max-w-3xl text-lg leading-8 text-ink-200">
                        {words.trialsHeroLeadTwo}
                    </p>

                    <dl className="mt-10 grid grid-cols-2 gap-px border border-line-300 bg-line-300 sm:grid-cols-4">
                        {stats.map((stat) => (
                            <div key={stat.label} className="bg-canvas-950 p-5">
                                <dd className="font-display text-3xl font-bold leading-none text-white">
                                    {stat.value.toLocaleString(params.locale)}
                                </dd>
                                <dt className="mt-2 text-[11px] uppercase tracking-[0.14em] text-ink-400">{stat.label}</dt>
                            </div>
                        ))}
                    </dl>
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
                            {words.trialsEyebrow}
                        </Link>
                        <h1 className="mt-4 font-display text-4xl leading-[1.08] text-white sm:text-5xl">
                            {fillTrials(words.trialsPagedTitle, {page, total: animalTrialsPageCount})}
                        </h1>
                        <p className="mt-4 max-w-3xl text-lg leading-8 text-ink-200">
                            {words.trialsPagedLead}
                        </p>
                    </div>
                </section>
            )}

            <section id={pagination.anchor} className="scroll-mt-24 border-b border-line-300 px-5 py-16 sm:px-8">
                <div className="mx-auto max-w-6xl">
                    <h2 className="font-display text-3xl text-white">{words.trialsListTitle}</h2>
                    <p className="mt-3 max-w-3xl leading-7 text-ink-200">
                        {words.trialsListIntro}{" "}
                        {fillTrials(words.trialsListCount, {
                            count: animalTrials.length.toLocaleString(params.locale),
                            species: species.toLocaleString(params.locale),
                            from: rangeStart.toLocaleString(params.locale),
                            to: rangeEnd.toLocaleString(params.locale)
                        })}
                    </p>
                    <div className="mt-10">
                        <TrialCardList trials={pageTrials} locale={params.locale} words={words} drawingsPath={`/api/animal-trials/motion/${page}`} />
                    </div>
                    <HubPaginationNav
                        pagination={pagination}
                        page={page}
                        totalPages={animalTrialsPageCount}
                        locale={params.locale}
                        label={words.trialsPaginationLabel}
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
                        {words.trialsNextLead}{" "}
                        <Link href="/animal-frequencies" className="text-primary-200 underline-offset-4 hover:underline">
                            {words.trialsNextFrequencies}
                        </Link>
                        {words.trialsNextSep}{" "}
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

/** The cards of a list of Trials. Without `drawingsPath` their drawings go into the page itself (the dev preview). */
export function TrialCardList({trials, locale, words = PAGE_TRIALS_WORDS_EN, drawingsPath}: {trials: AnimalTrialEntry[]; locale: string; words?: PageTrialsWords; drawingsPath?: string}) {
    return (
        <TrialCards
            cards={trials.map((trial) => trialCardRow(trial, locale, words))}
            words={{theTrial: words.cardTheTrial, whyItHelps: words.cardWhyItHelps}}
            {...(drawingsPath
                ? {drawingsPath}
                : {drawings: Object.fromEntries(trials.map((trial) => [trialCardKey(trial), trial.motionStoryboard]))})}
        />
    );
}
