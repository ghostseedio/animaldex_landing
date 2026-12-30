import {Metadata} from "next";
import Image from "next/image";
import Link from "@/app/[locale]/_components/link";
import FaqList from "@/app/[locale]/(composited)/_components/faq-list";
import StoreLinks from "@/app/[locale]/(composited)/_components/store-links";
import {
    celebrityWildProfiles,
    whatAnimalAmIPage,
    WHAT_ANIMAL_AM_I_PUBLISHED_AT,
    WHAT_ANIMAL_AM_I_UPDATED_AT,
    WILD_PROFILE_INTERVIEW_PATH
} from "@/data/what-animal-am-i-page";
import {getAbsoluteAssetUrl, getAbsoluteUrl, getLocalePath, getMetadataLocale} from "@/lib/site";
import {localeConfig} from "@/i18n";
import {getScopedTranslator} from "@/loaders/translation";
import {loadLocaleMessages} from "@/loaders/locale";
import {ANSWERS_QUIZ_PREFIXES, answersSubset, answersWords, fillAnswers} from "@/lib/page-answers-words";
import {originalAnimalSlug} from "@/lib/same-animal-pages";
import {quizAnimals, quizQuestions} from "@/data/what-animal-am-i-quiz";
import {speciesPictureSrc} from "@/data/species-artwork-index";
import CelebrityWildProfileCarousel from "./celebrity-wild-profile-carousel";
import WhatAnimalQuiz from "./what-animal-quiz";

type WhatAnimalAmIPageProps = {
    params: {
        locale: string;
    };
};

/** Nothing here belongs to one visitor: the page is made once per language, not once per visit. */
export const revalidate = 86400;

export function generateStaticParams() {
    return [{locale: "en"}, {locale: "id"}];
}

export async function generateMetadata({params}: WhatAnimalAmIPageProps): Promise<Metadata> {
    const page = whatAnimalAmIPage;
    const words = answersWords((await loadLocaleMessages(params.locale)).pageAnswers);

    return {
        title: page.metaTitle,
        description: page.metaDescription,
        keywords: page.searchIntents,
        alternates: {
            canonical: getLocalePath(params.locale, `/${page.slug}`),
            languages: localeConfig.locales.reduce((acc, localeItem) => {
                acc[localeItem] = getLocalePath(localeItem, `/${page.slug}`);
                return acc;
            }, {
                "x-default": getLocalePath(localeConfig.defaultLocale, `/${page.slug}`)
            } as Record<string, string>)
        },
        openGraph: {
            type: "article",
            locale: getMetadataLocale(params.locale),
            title: `${page.metaTitle} | AnimalDex`,
            description: page.metaDescription,
            url: getLocalePath(params.locale, `/${page.slug}`),
            publishedTime: WHAT_ANIMAL_AM_I_PUBLISHED_AT,
            modifiedTime: WHAT_ANIMAL_AM_I_UPDATED_AT,
            tags: page.searchIntents,
            images: [
                {
                    url: "/images/blog/what-animal-am-i/wild-profile-hero.webp",
                    width: 1200,
                    height: 630,
                    alt: words.waaiOgAlt
                }
            ]
        },
        twitter: {
            card: "summary_large_image",
            title: `${page.metaTitle} | AnimalDex`,
            description: page.metaDescription,
            images: ["/images/blog/what-animal-am-i/wild-profile-hero.webp"]
        }
    };
}

export default async function WhatAnimalAmIPage({params}: WhatAnimalAmIPageProps) {
    const t = await getScopedTranslator(params.locale, "whatAnimalAmI");
    const words = answersWords((await loadLocaleMessages(params.locale)).pageAnswers);
    const page = whatAnimalAmIPage;
    const pageUrl = getAbsoluteUrl(params.locale, `/${page.slug}`);
    const articleSchema = {
        "@context": "https://schema.org",
        "@type": "Article",
        headline: page.metaTitle,
        alternativeHeadline: page.heroTitle,
        description: page.metaDescription,
        image: getAbsoluteAssetUrl("/images/blog/what-animal-am-i/wild-profile-hero.webp"),
        datePublished: WHAT_ANIMAL_AM_I_PUBLISHED_AT,
        dateModified: WHAT_ANIMAL_AM_I_UPDATED_AT,
        mainEntityOfPage: pageUrl,
        keywords: page.searchIntents.join(", "),
        inLanguage: params.locale,
        url: pageUrl,
        author: {"@type": "Organization", name: "AnimalDex"},
        publisher: {"@type": "Organization", name: "AnimalDex"},
        about: page.searchIntents.map((intent) => ({
            "@type": "Thing",
            name: intent
        }))
    };
    const faqSchema = {
        "@context": "https://schema.org",
        "@type": "FAQPage",
        mainEntity: page.faq.map((item) => ({
            "@type": "Question",
            name: item.question,
            acceptedAnswer: {
                "@type": "Answer",
                text: item.answer
            }
        }))
    };
    const breadcrumbSchema = {
        "@context": "https://schema.org",
        "@type": "BreadcrumbList",
        itemListElement: [
            {"@type": "ListItem", position: 1, name: "AnimalDex", item: getAbsoluteUrl(params.locale, "/")},
            {"@type": "ListItem", position: 2, name: page.heroTitle, item: pageUrl}
        ]
    };
    const howToSchema = {
        "@context": "https://schema.org",
        "@type": "HowTo",
        name: words.waaiHowToName,
        description: page.metaDescription,
        step: page.howItWorks.map((step, index) => ({
            "@type": "HowToStep",
            position: index + 1,
            name: fillAnswers(words.waaiStep, {number: index + 1}),
            text: step
        }))
    };

    return (
        <article className="page flex flex-col gap-12 md:gap-16">
            <script
                type="application/ld+json"
                dangerouslySetInnerHTML={{__html: JSON.stringify([articleSchema, faqSchema, howToSchema, breadcrumbSchema])}}
            />

            {/* Search phrases stay in the metadata; readers never see them as chips (WEB-11). */}
            <header className="grid items-center gap-x-12 gap-y-6 md:grid-cols-2">
                <div className="page-head">
                    <h1>{page.heroTitle}</h1>
                    <p>{page.heroSubtitle}</p>
                    <a href="#quiz" className="btn btn-main mt-5">{words.waaiStartQuiz}</a>
                </div>
                <figure>
                    <Image
                        src="/images/blog/what-animal-am-i/wild-profile-triad.webp"
                        alt={words.waaiTriadAlt}
                        width={960}
                        height={960}
                        priority
                        sizes="(min-width: 768px) 45vw, 100vw"
                        className="aspect-[16/9] w-full rounded-control object-cover object-[50%_58%] md:aspect-[4/3] md:object-[50%_80%]"
                    />
                    <figcaption className="mt-2 text-[0.9375rem] leading-5 text-ink-300"><strong className="font-semibold text-ink-100">{words.waaiWildProfile}</strong> {words.waaiWildProfileNote}</figcaption>
                </figure>
            </header>

            <WhatAnimalQuiz
                copy={page.quiz}
                words={answersSubset(words, ANSWERS_QUIZ_PREFIXES)}
                pictures={Object.fromEntries(quizAnimals.map((animal) => [animal.slug, speciesPictureSrc(animal.slug)]))}
            />

            <section aria-labelledby="quiz-results-title">
                <h2 id="quiz-results-title" className="part-title">{fillAnswers(words.waaiAllAnimals, {count: quizAnimals.length})}</h2>
                <p className="part-intro">{page.quiz.resultsDescription}</p>
                <ul className="picks mt-4 [&_h3+p]:text-ink-100">
                    {quizAnimals.map((animal) => (
                        <li key={animal.slug}>
                            <Link href={`/animals/${originalAnimalSlug(animal.slug)}`}>
                                {/* eslint-disable-next-line @next/next/no-img-element */}
                                <img src={speciesPictureSrc(animal.slug)} alt={fillAnswers(words.waaiArtworkAlt, {name: animal.name})} width={64} height={64} loading="lazy" decoding="async" />
                                <div>
                                    <h3>{animal.name}</h3>
                                    <p>{animal.archetype}</p>
                                    <p>{animal.oneLiner}</p>
                                </div>
                            </Link>
                        </li>
                    ))}
                </ul>
                <nav aria-labelledby="quiz-lessons-title" className="mt-6">
                    <p id="quiz-lessons-title" className="label">{page.quiz.lessonLinkLabel}</p>
                    <ul className="mt-2 flex flex-wrap gap-2">
                        {quizAnimals.map((animal) => <li key={animal.slug}><Link href={`/animal-powers/${animal.slug}`} className="chip chip-link">{animal.name}</Link></li>)}
                    </ul>
                </nav>
            </section>

            <section>
                <h2 className="part-title">{t("rolesTitle")}</h2>
                <p className="part-intro">{t("rolesDescription")}</p>
                <div className="mt-5 grid gap-x-10 gap-y-5 md:grid-cols-3">
                    {page.roleRows.map((row) => (
                        <div key={row.role}>
                            <h3 className="part-title-sm">{row.role}</h3>
                            <p className="mt-1 leading-7 text-ink-200">{row.meaning}</p>
                        </div>
                    ))}
                </div>
            </section>

            <CelebrityWildProfileCarousel
                profiles={celebrityWildProfiles}
                copy={{
                    title: t("celebrityTitle"),
                    description: t("celebrityDescription"),
                    disclaimer: t("celebrityDisclaimer"),
                    originLabel: t("originLabel"),
                    apexLabel: t("apexLabel"),
                    activeLabel: t("activeLabel")
                }}
            />

            <section className="max-w-3xl">
                <h2 className="part-title">{t("ctaTitle")}</h2>
                <p className="part-intro">{t("ctaDescription")}</p>
                <div className="mt-5 flex flex-wrap items-center gap-x-5 gap-y-3">
                    <Link href={WILD_PROFILE_INTERVIEW_PATH} className="btn btn-main">{t("ctaWebButton")}</Link>
                    <Link href={`/blog/${page.blogSlug}`} className="link">{t("readDeepGuide")}</Link>
                </div>
                <StoreLinks variant="text" className="!mt-3 !justify-start [&>a]:!px-0 [&>a]:mr-4" />
            </section>

            <div>
                <FaqList title={t("faqTitle")} intro={t("faqDescription")} items={page.faq} />
                <div className="max-w-3xl">
                    <details className="fold">
                        <summary><h2 id="test-measures-title">{page.measures.title}</h2></summary>
                        <div className="flex flex-col gap-3">
                            <p>{page.intro}</p>
                            <p>{page.measures.description}</p>
                            <ol className="list-decimal pl-6">
                                {quizQuestions.map((question) => <li key={question.id}>{question.trait}</li>)}
                            </ol>
                            <p>{page.measures.scoring}</p>
                        </div>
                    </details>
                    <details className="fold">
                        <summary><h2>{t("howTitle")}</h2></summary>
                        <ol className="list-decimal pl-6">
                            {page.howItWorks.map((step) => <li key={step}>{step}</li>)}
                        </ol>
                    </details>
                    <details className="fold">
                        <summary><h2>{t("whyNotTitle")}</h2></summary>
                        <div className="flex flex-col gap-3">
                            {page.whyNotStatic.map((paragraph) => <p key={paragraph}>{paragraph}</p>)}
                        </div>
                    </details>
                </div>
            </div>
        </article>
    );
}
