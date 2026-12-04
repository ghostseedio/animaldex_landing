import type {Metadata} from "next";
import Image from "next/image";
import Link from "@/app/[locale]/_components/link";
import {animalTrials, countByFrequency, frequencyOf, type AnimalTrialEntry} from "@/data/animal-behaviours";
import {animalTrialsPagination as pagination} from "@/data/hub-pagination";
import {getSpeciesArtworkRoute} from "@/data/species-artwork";
import HubPaginationNav from "@/app/[locale]/(composited)/_components/hub-pagination-nav";
import type {PageHubPaginationWords} from "@/lib/page-hub-pagination-words";
import {getLocalePath, getMetadataLocale} from "@/lib/site";
import {localeConfig} from "@/i18n";
import {withOgCard} from "@/lib/og/og-image";
import {fillTrials, PAGE_TRIALS_WORDS_EN, type PageTrialsWords} from "@/lib/page-trials-words";
import TrialMotion from "@/components/trial-motion/trial-motion";
import {trialMotionPosterMarkup} from "@/lib/trial-motion/poster-server";
import {parseTrialStoryboard} from "@/lib/trial-motion/storyboard";
import {decodeTrialMotionCaptionRow, trialMotionCaptionLanguage, translatedTrialMotionCaptions} from "@/lib/trial-motion/captions";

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
    const title = page === 1 ? words.trialsTitle : fillTrials(words.trialsPageTitle, {page, total: animalTrialsPageCount});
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
                    <div className="mt-10 grid gap-px border border-line-300 bg-line-300 md:grid-cols-2 xl:grid-cols-3">
                        {pageTrials.map((trial) => (
                            <TrialCard key={`${trial.slug}-${trial.title}`} trial={trial} locale={params.locale} words={words} />
                        ))}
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

export function TrialCard({trial, locale, words = PAGE_TRIALS_WORDS_EN}: {trial: AnimalTrialEntry; locale: string; words?: PageTrialsWords}) {
    const frequency = frequencyOf(trial.frequency);
    const posterMarkup = trial.motionStoryboard ? trialMotionPosterMarkup(trial.motionStoryboard) : null;
    // /id pages show the snapshot's Indonesian captions, only while they were
    // translated from exactly this storyboard's captions.
    const motionCaptions = posterMarkup && trialMotionCaptionLanguage(locale) === "id"
        ? translatedTrialMotionCaptions(
            parseTrialStoryboard(trial.motionStoryboard),
            decodeTrialMotionCaptionRow({source_captions: trial.motionCaptionsId?.sourceCaptions, captions: trial.motionCaptionsId?.captions})
        )
        : null;

    return (
        <article className="flex flex-col gap-4 bg-canvas-950 p-6">
            <div className="flex items-baseline justify-between gap-3">
                <h3 className="font-display text-xl leading-tight text-white">{trial.title}</h3>
                <span className="shrink-0 border border-primary-500/30 bg-primary-400/10 px-2 py-0.5 font-mono text-[11px] font-bold tracking-wide text-primary-200">
                    {frequency}
                </span>
            </div>

            <Link
                href={`/animals/${trial.slug}`}
                className="group flex w-fit items-center gap-3 text-[11px] font-semibold uppercase tracking-[0.14em] text-ink-400 underline-offset-4 transition-colors hover:text-primary-200"
            >
                <span className="relative h-10 w-10 shrink-0 overflow-hidden border border-line-300 bg-white/[0.04]">
                    {/* Sized variant: 60 cards a page, so fetch thumbnails, not full artwork. */}
                    <Image
                        src={getSpeciesArtworkRoute(trial.slug, 96)}
                        alt=""
                        fill
                        unoptimized
                        sizes="40px"
                        className="object-contain p-1 transition duration-300 group-hover:scale-105"
                    />
                </span>
                <span className="group-hover:underline">
                    {trial.species}
                    {trial.principleName ? ` · ${trial.principleName}` : ""}
                </span>
            </Link>

            {/* What the Trial asks, then what it does for you. The animal's
                mechanism and rule stay on the species page. */}
            <div className="border-l-2 border-primary-500/40 pl-4">
                {/* The Trial Loop, its finished frame server-rendered so nothing
                    shifts; at most two of the page's loops animate at once. */}
                {posterMarkup ? (
                    <TrialMotion storyboard={trial.motionStoryboard} posterMarkup={posterMarkup} captions={motionCaptions} className="mb-4" />
                ) : null}
                <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-primary-300">{words.cardTheTrial}</p>
                <p className="mt-1.5 text-sm leading-6 text-ink-100">{trial.instructions ?? trial.objective}</p>
            </div>

            {trial.userBenefit ? (
                <div className="border-l-2 border-line-300 pl-4">
                    <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-ink-400">{words.cardWhyItHelps}</p>
                    <p className="mt-1.5 text-sm leading-6 text-ink-200">{trial.userBenefit}</p>
                </div>
            ) : null}

            <p className="mt-auto flex flex-wrap items-center gap-x-4 gap-y-1 pt-1 text-xs text-ink-400">
                {trial.estimatedMinutes ? <span>{fillTrials(words.cardMinutes, {minutes: trial.estimatedMinutes})}</span> : null}
                <span>{fillTrials(words.cardDifficulty, {difficulty: trial.difficulty})}</span>
                {trial.completionCount > 0 ? (
                    <span>{fillTrials(words.cardCompleted, {count: trial.completionCount.toLocaleString(locale)})}</span>
                ) : null}
            </p>
        </article>
    );
}
