import type {Metadata} from "next";
import Link from "@/app/[locale]/_components/link";
import {animalTrials, type AnimalTrialEntry} from "@/data/animal-behaviours";
import {animalTrialsPagination as pagination} from "@/data/hub-pagination";
import {speciesPictureSrc} from "@/data/species-artwork-index";
import FaqList from "@/app/[locale]/(composited)/_components/faq-list";
import HubPaginationNav from "@/app/[locale]/(composited)/_components/hub-pagination-nav";
import NextLinks from "@/app/[locale]/(composited)/_components/next-links";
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

const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/** Page 1 is the full hub; later pages carry only the paged Trial list. */
export default function AnimalTrialsView({locale, page, words, pagingWords}: {locale: string; page: number; words: PageTrialsWords; pagingWords?: PageHubPaginationWords}) {
    const isFirstPage = page === 1;
    const pageTrials = pagination.slice(animalTrials, page);
    const rangeStart = (page - 1) * pagination.perPage + 1;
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

    return (
        <div className="page flex flex-col gap-12 md:gap-16">
            {isFirstPage ? (
                <script
                    type="application/ld+json"
                    dangerouslySetInnerHTML={{__html: JSON.stringify(faqSchema).replace(/</g, "\\u003c")}}
                />
            ) : null}

            {isFirstPage ? (
                <header className="page-head">
                    <h1>{words.trialsHeroTitle}</h1>
                    <p>{words.trialsHeroLeadTwo}</p>
                </header>
            ) : (
                <header className="page-head">
                    <nav aria-label="Breadcrumb" className="flex text-sm text-ink-300 [&_a:hover]:text-white [&_a]:py-1">
                        <Link href={pagination.pagePath(1)}>{words.trialsEyebrow}</Link>
                    </nav>
                    <h1>{fillTrials(words.trialsPagedTitle, {page, total: animalTrialsPageCount})}</h1>
                    <p>{words.trialsPagedLead}</p>
                </header>
            )}

            <section id={pagination.anchor} className="scroll-mt-24">
                <h2 className="part-title">{words.trialsListTitle}</h2>
                <p className="part-intro mb-6">
                    {words.trialsListIntro}{" "}
                    {fillTrials(words.trialsListCount, {
                        count: animalTrials.length.toLocaleString(locale),
                        species: species.toLocaleString(locale),
                        from: rangeStart.toLocaleString(locale),
                        to: (rangeStart + pageTrials.length - 1).toLocaleString(locale)
                    })}
                </p>
                <TrialCardList trials={pageTrials} locale={locale} words={words} drawingsPath={`/api/animal-trials/motion/${page}`} />
                <HubPaginationNav
                    pagination={pagination}
                    page={page}
                    totalPages={animalTrialsPageCount}
                    locale={locale}
                    label={words.trialsPaginationLabel}
                    words={pagingWords}
                />
            </section>

            {isFirstPage ? (
                <>
                    <FaqList title={words.faqTitle} intro={words.trialsHeroLeadOne} items={faq} />
                    <NextLinks
                        title={words.freqNextLead.replace(":", "")}
                        links={[
                            {href: "/animal-frequencies", label: capital(words.trialsNextFrequencies)},
                            {href: "/animal-powers", label: capital(words.nextPowers)},
                            {href: "/animals", label: capital(words.nextEncyclopedia)}
                        ]}
                    />
                </>
            ) : null}
        </div>
    );
}

/** A list of Trials. Without `drawingsPath` their drawings go into the page itself (the dev preview). */
export function TrialCardList({trials, locale, words = PAGE_TRIALS_WORDS_EN, drawingsPath}: {trials: AnimalTrialEntry[]; locale: string; words?: PageTrialsWords; drawingsPath?: string}) {
    return (
        <TrialCards
            cards={trials.map((trial) => ({...trialCardRow(trial, locale, words), picture: speciesPictureSrc(trial.slug)}))}
            words={{whyItHelps: words.cardWhyItHelps, tempo: {LOW: words.freqLowTitle, MID: words.freqMidTitle, HIGH: words.freqHighTitle}}}
            {...(drawingsPath
                ? {drawingsPath}
                : {drawings: Object.fromEntries(trials.map((trial) => [trialCardKey(trial), trial.motionStoryboard]))})}
        />
    );
}
