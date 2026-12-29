import {Metadata} from "next";
import Image from "next/image";
import Link from "@/app/[locale]/_components/link";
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
import SpeciesPicture from "@/app/[locale]/(composited)/animals/species-picture";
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

/** What the page's sections share (their eyebrow, title and lead), said once on the page. */
const sectionsLook = [
    "mx-auto flex w-full max-w-[88rem] flex-col gap-12 px-4 py-12 md:px-8 md:py-20",
    "[&_header]:max-w-4xl [&_header>p]:text-xs [&_header>p]:font-semibold [&_header>p]:uppercase [&_header>p]:tracking-[0.2em] [&_header>p]:text-primary-200",
    "[&_header>h2]:mt-2 [&_header>h2]:font-display [&_header>h2]:text-3xl [&_header>h2]:font-bold [&_header>h2]:text-white md:[&_header>h2]:text-5xl"
].join(" ");
const leadLook = "mt-3 text-lg leading-8 text-ink-200 md:text-xl";

const countsLook = "mt-8 grid gap-3 text-sm text-ink-300 sm:grid-cols-3 [&>div]:rounded-md [&>div]:border [&>div]:border-white/10 [&>div]:bg-canvas-950/35 [&>div]:p-3 [&_strong]:block [&_strong]:text-2xl [&_strong]:text-white";

const measuresLook = [
    "grid gap-3 text-base leading-7 text-ink-200 sm:grid-cols-2",
    "[&>li]:flex [&>li]:gap-4 [&>li]:rounded-lg [&>li]:border [&>li]:border-line-300 [&>li]:bg-surface-900/70 [&>li]:p-4",
    "[&_span]:font-display [&_span]:text-2xl [&_span]:font-bold [&_span]:text-primary-200"
].join(" ");

const animalsLook = [
    "grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3",
    "[&>li]:flex [&>li]:gap-4 [&>li]:rounded-lg [&>li]:border [&>li]:border-line-300 [&>li]:bg-surface-900/70 [&>li]:p-4",
    // The animal's drawing, then its words.
    "[&>li>div]:flex [&>li>div]:min-w-0 [&>li>div]:flex-col [&>li>div]:gap-1 [&>li>div:first-child]:h-16 [&>li>div:first-child]:w-16 [&>li>div:first-child]:shrink-0 [&>li>div:first-child]:rounded-md [&>li>div:first-child]:border [&>li>div:first-child]:border-line-300",
    "[&_h3]:font-display [&_h3]:text-xl [&_h3]:font-bold [&_h3]:text-white [&_h3>a:hover]:text-primary-100",
    "[&_h3+p]:text-sm [&_h3+p]:font-semibold [&_h3+p]:text-primary-200 [&_p+p]:text-sm [&_p+p]:leading-6 [&_p+p]:text-ink-300 md:[&_p+p]:text-base md:[&_p+p]:leading-6"
].join(" ");

const stepsLook = [
    "grid gap-4 md:grid-cols-3",
    "[&>li]:rounded-lg [&>li]:border [&>li]:border-line-300 [&>li]:bg-surface-900/70 [&>li]:p-5",
    "[&_span]:text-xs [&_span]:font-semibold [&_span]:uppercase [&_span]:tracking-[0.18em] [&_span]:text-primary-200",
    "[&_p]:mt-4 [&_p]:text-base [&_p]:leading-7 [&_p]:text-ink-200 md:[&_p]:text-lg md:[&_p]:leading-7"
].join(" ");

const questionsLook = [
    "divide-y divide-line-300 rounded-lg border border-line-300 bg-surface-900/70 px-5 md:px-8 [&>details]:py-5",
    "[&_summary]:flex [&_summary]:cursor-pointer [&_summary]:list-none [&_summary]:items-center [&_summary]:justify-between [&_summary]:gap-5 [&_summary]:text-lg [&_summary]:font-semibold [&_summary]:text-white",
    "[&_summary::after]:grid [&_summary::after]:h-8 [&_summary::after]:w-8 [&_summary::after]:shrink-0 [&_summary::after]:place-items-center [&_summary::after]:rounded-md [&_summary::after]:border [&_summary::after]:border-line-300 [&_summary::after]:text-primary-200 [&_summary::after]:transition-transform [&_summary::after]:content-['+'] [&_details[open]>summary::after]:rotate-45",
    "[&_p]:mt-3 [&_p]:max-w-3xl [&_p]:text-base [&_p]:leading-7 [&_p]:text-ink-300 md:[&_p]:text-lg md:[&_p]:leading-7"
].join(" ");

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
        <article className={sectionsLook}>
            <script
                type="application/ld+json"
                dangerouslySetInnerHTML={{__html: JSON.stringify([articleSchema, faqSchema, howToSchema, breadcrumbSchema])}}
            />

            <section className="overflow-hidden rounded-lg border border-line-300 bg-gradient-to-br from-primary-500/14 via-surface-900 to-canvas-900">
                <div className="grid gap-0 lg:grid-cols-[minmax(0,1fr)_minmax(24rem,0.78fr)]">
                    <div className="p-6 md:p-10 lg:p-12">
                        <p className="text-xs font-semibold uppercase tracking-[0.2em] text-primary-200">{t("eyebrow")}</p>
                        <h1 className="mt-4 max-w-5xl font-display text-4xl font-bold leading-[1.02] text-white md:text-6xl lg:text-7xl">{page.heroTitle}</h1>
                        <p className="mt-5 max-w-3xl text-lg leading-8 text-ink-100 md:text-xl">{page.heroSubtitle}</p>
                        <p className="mt-4 max-w-3xl text-base leading-7 text-ink-300 md:text-lg">{page.intro}</p>
                        {/* Search phrases stay in the metadata; readers never see them as chips (WEB-11). */}
                        <div className={countsLook}>
                            <div><strong>{quizQuestions.length}</strong> {words.waaiQuestions}</div>
                            <div><strong>{quizAnimals.length}</strong> {words.waaiPossibleAnimals}</div>
                            <div><strong>{celebrityWildProfiles.length}</strong> {words.waaiExampleProfiles}</div>
                        </div>
                        <div className="mt-8 flex flex-wrap items-center gap-x-5 gap-y-3">
                            <a
                                href="#quiz"
                                className="inline-flex min-h-[3rem] items-center justify-center rounded-full bg-primary-400 px-6 text-base font-bold text-canvas-950 transition-colors hover:bg-primary-300 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-200"
                            >
                                {words.waaiStartQuiz}
                            </a>
                            <Link href={`/blog/${page.blogSlug}`} underline className="text-lg text-primary-200 hover:text-primary-100">
                                {t("readDeepGuide")}
                            </Link>
                        </div>
                    </div>
                    <div className="relative min-h-[27rem] border-t border-line-300 bg-canvas-950/35 lg:border-l lg:border-t-0">
                        <Image
                            src="/images/blog/what-animal-am-i/wild-profile-triad.webp"
                            alt={words.waaiTriadAlt}
                            fill
                            priority
                            sizes="(min-width: 1024px) 36rem, 100vw"
                            className="object-cover"
                        />
                        <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-transparent to-transparent light:from-black/25" />
                        <div className="absolute inset-x-4 bottom-4 rounded-lg border border-white/10 light:border-line-200 bg-canvas-950/78 light:bg-surface-900/90 p-4 backdrop-blur">
                            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-primary-200">{words.waaiWildProfile}</p>
                            <p className="mt-1 text-sm leading-6 text-ink-200">{words.waaiWildProfileNote}</p>
                        </div>
                    </div>
                </div>
            </section>

            <WhatAnimalQuiz copy={page.quiz} words={answersSubset(words, ANSWERS_QUIZ_PREFIXES)} />

            <section aria-labelledby="test-measures-title" className="border-t border-line-300 pt-8">
                <header>
                    <p>{page.measures.eyebrow}</p>
                    <h2 id="test-measures-title">{page.measures.title}</h2>
                </header>
                <p className={`mb-6 max-w-4xl ${leadLook}`}>{page.measures.description}</p>
                <ol className={measuresLook}>
                    {quizQuestions.map((question, index) => <li key={question.id}><span>{String(index + 1).padStart(2, "0")}</span><p>{question.trait}</p></li>)}
                </ol>
                <p className="mt-5 max-w-4xl text-base leading-7 text-ink-300 md:text-lg">{page.measures.scoring}</p>
            </section>

            <section aria-labelledby="quiz-results-title" className="border-t border-line-300 pt-8">
                <header>
                    <p>{page.quiz.resultsEyebrow}</p>
                    <h2 id="quiz-results-title">{fillAnswers(words.waaiAllAnimals, {count: quizAnimals.length})}</h2>
                </header>
                <p className={`mb-6 max-w-4xl ${leadLook}`}>{page.quiz.resultsDescription}</p>
                <ul className={animalsLook}>
                    {quizAnimals.map((animal) => (
                        <li key={animal.slug}>
                            <SpeciesPicture
                                slug={animal.slug}
                                imageFile={animal.artworkFile}
                                alt={fillAnswers(words.waaiArtworkAlt, {name: animal.name})}
                                sizes="64px"
                            />
                            <div>
                                <h3><Link href={`/animals/${originalAnimalSlug(animal.slug)}`}>{animal.name}</Link></h3>
                                <p>{animal.archetype}</p>
                                <p>{animal.oneLiner}</p>
                                <Link href={`/animal-powers/${animal.slug}`} underline className="w-fit text-sm text-primary-200 hover:text-primary-100">
                                    {page.quiz.lessonLinkLabel}
                                </Link>
                            </div>
                        </li>
                    ))}
                </ul>
            </section>

            <section className="border-t border-line-300 pt-8">
                <header>
                    <p>{words.waaiAnatomyEyebrow}</p>
                    <h2>{t("rolesTitle")}</h2>
                </header>
                <p className={`mb-6 max-w-4xl ${leadLook}`}>{t("rolesDescription")}</p>
                <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
                    {page.roleRows.map((row) => (
                        <article key={row.role} className="rounded-lg border border-line-300 bg-surface-900/75 p-5">
                            <h3 className="font-display text-2xl font-bold text-white">{row.role}</h3>
                            <p className="mt-2 text-base leading-7 text-ink-300 md:text-lg">{row.meaning}</p>
                        </article>
                    ))}
                </div>
            </section>

            <section className="border-t border-line-300 pt-8">
                <header className="mb-6">
                    <p>{words.waaiHowEyebrow}</p>
                    <h2>{t("howTitle")}</h2>
                </header>
                <ol className={stepsLook}>
                    {page.howItWorks.map((step, index) => <li key={index}><span>{fillAnswers(words.waaiStep, {number: index + 1})}</span><p>{step}</p></li>)}
                </ol>
            </section>

            <CelebrityWildProfileCarousel
                profiles={celebrityWildProfiles}
                copy={{
                    eyebrow: t("celebrityEyebrow"),
                    title: t("celebrityTitle"),
                    description: t("celebrityDescription"),
                    disclaimer: t("celebrityDisclaimer"),
                    originLabel: t("originLabel"),
                    apexLabel: t("apexLabel"),
                    activeLabel: t("activeLabel"),
                    openSpecies: t("openSpecies"),
                    previous: t("previous"),
                    next: t("next"),
                    slideLabel: t("slideLabel"),
                    artworkAlt: words.waaiArtworkAlt
                }}
            />

            <section className="grid gap-8 border-y border-line-300 py-10 lg:grid-cols-[0.7fr_1.3fr]">
                <header>
                    <p>{words.waaiWhyEyebrow}</p>
                    <h2>{t("whyNotTitle")}</h2>
                </header>
                <div className="grid gap-4 text-lg leading-8 text-ink-200 md:text-xl">
                    {page.whyNotStatic.map((paragraph, index) => <p key={index}>{paragraph}</p>)}
                </div>
            </section>

            <section className="grid gap-8 lg:grid-cols-[0.55fr_1.45fr]">
                <div>
                    <header>
                        <p>{words.waaiAnswersEyebrow}</p>
                        <h2>{t("faqTitle")}</h2>
                    </header>
                    <p className="mt-3 text-base leading-7 text-ink-300 md:text-lg">{t("faqDescription")}</p>
                </div>
                <div className={questionsLook}>
                    {page.faq.map((item, index) => <details key={index}><summary>{item.question}</summary><p>{item.answer}</p></details>)}
                </div>
            </section>

            <section className="overflow-hidden rounded-lg border border-line-300 bg-surface-900/80">
                <div className="grid gap-0 lg:grid-cols-[1fr_18rem]">
                    <div className="p-6 text-center md:p-10 lg:text-left">
                        <h2 className="font-display text-3xl font-bold text-white md:text-4xl">{t("ctaTitle")}</h2>
                        <p className="mx-auto mt-3 max-w-3xl text-lg leading-8 text-ink-200 lg:mx-0">{t("ctaDescription")}</p>
                        <div className="mt-6 flex flex-wrap items-center justify-center gap-x-5 gap-y-3 lg:justify-start">
                            <Link
                                href={WILD_PROFILE_INTERVIEW_PATH}
                                className="inline-flex min-h-[3rem] items-center justify-center rounded-full bg-primary-400 px-6 text-base font-bold text-canvas-950 transition-colors hover:bg-primary-300 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-200"
                            >
                                {t("ctaWebButton")}
                            </Link>
                            <Link href="/blog/what-animal-am-i" underline className="text-lg text-primary-200 hover:text-primary-100">
                                {t("readDeepGuide")}
                            </Link>
                        </div>
                        <StoreLinks variant="text" className="!mt-5 lg:justify-start" />
                    </div>
                    <div className="relative hidden min-h-[22rem] border-l border-line-300 bg-canvas-950/35 lg:block">
                        <Image
                            src="/images/blog/what-animal-am-i/wild-profile-cta.webp"
                            alt=""
                            fill
                            sizes="18rem"
                            className="object-cover"
                        />
                    </div>
                </div>
            </section>
        </article>
    );
}
