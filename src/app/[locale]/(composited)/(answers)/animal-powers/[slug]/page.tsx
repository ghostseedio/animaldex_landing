import {Metadata} from "next";
import {notFound} from "next/navigation";
import Link from "@/app/[locale]/_components/link";
import FaqList from "@/app/[locale]/(composited)/_components/faq-list";
import NextLinks from "@/app/[locale]/(composited)/_components/next-links";
import StoreLinks from "@/app/[locale]/(composited)/_components/store-links";
import SpeciesPicture from "@/app/[locale]/(composited)/animals/species-picture";
import {getLessonBreakdown} from "@/data/lesson-breakdowns";
import {
    getBehaviorLessonBySlug,
    getLocalRelatedBehaviorLessons,
    getSharedQuality
} from "@/data/species-behavior-lessons";
import {getSpeciesBySlug} from "@/data/species";
import {speciesPictureSrc} from "@/data/species-artwork-index";
import {getSpeciesImageAltText} from "@/data/species-images";
import {symbolismArticleOf} from "@/data/symbolism-articles";
import {buildContentMetadata} from "@/lib/content-metadata";
import {getAbsoluteUrl} from "@/lib/site";
import {getPublishedEnglishLessonStaticParams} from "@/lib/published-seo-page-data";
import {getNextPublishedLessonSlug, isPublishedAnimalSlug} from "@/lib/published-seo-slugs";
import {qualityPageSlug} from "@/lib/quality-pages";
import {originalAnimalSlug, originalLessonSlug} from "@/lib/same-animal-pages";
import {getScopedTranslator} from "@/loaders/translation";
import {ogContentImage} from "@/lib/og/og-image";
import {stripBrandSuffix, templateSafeTitle, TITLE_MAX} from "@/lib/brand-title";
import {articleAuthorship, ogCardImageUrl} from "@/lib/seo/structured-data";
import AnimalPowerIcon from "@/components/animal-detail/animal-powers/animal-power-icon";
import {AskSubjectBridge} from "@/components/ask-animaldex/ask-animaldex-provider";
import {fetchAnimalPowerIconIndex, resolveAnimalPowerIcon} from "@/lib/animal-power-icons-server";
import {STORY_MEDIA_REVALIDATE_SECONDS} from "@/lib/species-story-media";
import AnimalStory from "@/app/[locale]/(composited)/_components/animal-story";
import {lessonIsOfCase, lessonWithCase} from "@/lib/animal-cases";
import {fetchAnimalCase} from "@/lib/animal-cases-server";
import {lessonSpeaker} from "@/lib/lesson-speaker";
import {lessonSymbolism, symbolismMeta} from "@/lib/lesson-symbolism";
import AnimalCaseSections from "./_components/animal-case";
import LessonBreakdownSections from "./_components/lesson-breakdown";
import SymbolismSection from "./_components/symbolism-section";

export const revalidate = false;
export const dynamicParams = false;

export function generateStaticParams() {
    return getPublishedEnglishLessonStaticParams();
}

type AnimalLessonPageProps = {
    params: {
        locale: string;
        slug: string;
    };
};

/** The full case, where one is published. English only, like its text. */
const getLessonCase = (locale: string, slug: string) => locale === "en" ? fetchAnimalCase(slug, {revalidate: STORY_MEDIA_REVALIDATE_SECONDS}) : Promise.resolve(null);

export async function generateMetadata({params}: AnimalLessonPageProps): Promise<Metadata> {
    const t = await getScopedTranslator(params.locale, "animalLessons");
    const found = await getBehaviorLessonBySlug(params.slug);

    if (!found) {
        return {};
    }
    const animalCase = await getLessonCase(params.locale, found.slug);
    const lesson = lessonWithCase(found, animalCase);

    // The question alone where the lesson's name would push the title past what a result shows.
    const question = t("detailHeroTitle", {animal: lesson.displayName});
    const fullTitle = t("detailMetaTitle", {animal: lesson.displayName, principle: lesson.principleName});
    // A page that tells what people have believed says so, unless the animal has an article for that.
    const symbolism = symbolismArticleOf(lesson.slug) ? null : symbolismMeta(lesson, animalCase, {question});
    const title = symbolism?.title ?? (stripBrandSuffix(fullTitle).length > TITLE_MAX ? question : fullTitle);
    const metadata = buildContentMetadata({
        locale: params.locale,
        pathname: `/animal-powers/${originalLessonSlug(lesson.slug)}`,
        title,
        description: symbolism?.description ?? t("detailMetaDescription", {
            animal: lesson.displayName,
            principle: lesson.principleName,
            lesson: lesson.coreLesson
        }),
        keywords: [
            `what can we learn from ${lesson.displayName.toLowerCase()}`,
            `${lesson.displayName.toLowerCase()} lesson`,
            `${lesson.displayName.toLowerCase()} animal lesson`,
            `${lesson.displayName.toLowerCase()} symbolism`,
            `${lesson.principleName.toLowerCase()} animal lesson`,
            "animal lessons"
        ],
        featuredImage: ogContentImage(`${lesson.displayName} lesson from nature on AnimalDex`, "lesson", lesson.slug)
    });

    return {...metadata, title: templateSafeTitle(title)};
}

export default async function AnimalLessonDetailPage({params}: AnimalLessonPageProps) {
    const t = await getScopedTranslator(params.locale, "animalLessons");
    const found = await getBehaviorLessonBySlug(params.slug);
    const speciesEntry = getSpeciesBySlug(params.slug);

    if (!found) {
        notFound();
    }
    // Where the case came to another lesson than the animal had, the whole page speaks of that one.
    const animalCase = await getLessonCase(params.locale, found.slug);
    const lesson = lessonWithCase(found, animalCase);
    const isStory = Boolean(animalCase?.story.length);

    // The Power's icon, matched to the name this page shows. Refreshed on the
    // same daily window as the species pages' story media.
    const iconIndex = await fetchAnimalPowerIconIndex({revalidate: STORY_MEDIA_REVALIDATE_SECONDS});
    const powerIconSvg = resolveAnimalPowerIcon(iconIndex, {
        principleName: lesson.principleName,
        speciesProfileId: speciesEntry?.speciesProfileId
    });

    const relatedLessons = getLocalRelatedBehaviorLessons(params.slug, 3, found);
    const nextLessonSlug = getNextPublishedLessonSlug(lesson.slug);
    const nextLesson = nextLessonSlug ? await getBehaviorLessonBySlug(nextLessonSlug) : null;
    // A catalog lesson's quality can have no /qualities page: the first one that has.
    const quality = found.bestUseCases.find((name) => qualityPageSlug(name));
    // None where the story came to another lesson: the company stays, without the old lesson's quality over it.
    const sharedQuality = getSharedQuality(lesson);
    const hasAnimalPage = isPublishedAnimalSlug(lesson.slug);
    const symbolismArticle = symbolismArticleOf(lesson.slug);
    const symbolism = lessonSymbolism(lesson, animalCase, getLessonBreakdown(lesson.slug));
    // On a page about a whole group or a rock, one real animal speaks, under its own name.
    const speaker = lessonSpeaker(lesson.slug);
    const speakerName = (speaker === lesson.slug ? lesson : await getBehaviorLessonBySlug(speaker) ?? lesson).displayName;
    const pageUrl = getAbsoluteUrl(params.locale, `/animal-powers/${originalLessonSlug(lesson.slug)}`);
    const faqItems = [
        {
            question: t("faqLearnQuestion", {animal: lesson.displayName}),
            answer: t("faqLearnAnswer", {
                animal: lesson.displayName,
                principle: lesson.principleName,
                lesson: lesson.coreLesson
            })
        },
        {
            question: t("faqMainQuestion", {animal: lesson.displayName}),
            answer: t("faqMainAnswer", {animal: lesson.displayName, motto: lesson.shortMotto, lesson: lesson.coreLesson})
        },
        {
            question: t("faqApplyQuestion", {animal: lesson.displayName}),
            answer: t("faqApplyAnswer", {application: lesson.applicationExample || lesson.coreLesson})
        },
        {
            question: t("faqPrincipleQuestion", {animal: lesson.displayName, principle: lesson.principleName}),
            answer: t("faqPrincipleAnswer", {biology: lesson.biologicalBasis})
        },
        {
            question: t("faqScienceQuestion"),
            answer: t("faqScienceAnswer")
        }
    ];
    const breadcrumbSchema = {
        "@context": "https://schema.org",
        "@type": "BreadcrumbList",
        itemListElement: [
            {
                "@type": "ListItem",
                position: 1,
                name: t("breadcrumbWisdom"),
                item: getAbsoluteUrl(params.locale, "/animal-wisdom")
            },
            {
                "@type": "ListItem",
                position: 2,
                name: t("breadcrumbLessons"),
                item: getAbsoluteUrl(params.locale, "/animal-powers")
            },
            {
                "@type": "ListItem",
                position: 3,
                name: lesson.displayName,
                item: pageUrl
            }
        ]
    };
    const articleSchema = {
        "@context": "https://schema.org",
        "@type": "Article",
        headline: t("detailHeroTitle", {animal: lesson.displayName}),
        description: lesson.coreLesson,
        inLanguage: params.locale,
        url: pageUrl,
        mainEntityOfPage: pageUrl,
        image: ogCardImageUrl("lesson", lesson.slug),
        ...articleAuthorship(),
        // The full case's own day and the sources the page lists under it.
        ...(animalCase?.changed ? {dateModified: animalCase.changed} : {}),
        ...(animalCase && Object.keys(animalCase.sources).length ? {citation: Object.values(animalCase.sources).map(({title, url}) => ({"@type": "CreativeWork", name: title, url}))} : {}),
        about: {
            "@type": "Thing",
            name: lesson.displayName,
            description: lesson.biologicalBasis
        },
        keywords: [lesson.principleName, ...lesson.bestUseCases].join(", ")
    };
    const faqSchema = {
        "@context": "https://schema.org",
        "@type": "FAQPage",
        mainEntity: [...(symbolism ? [symbolism] : []), ...faqItems].map((item) => ({
            "@type": "Question",
            name: item.question,
            acceptedAnswer: {"@type": "Answer", text: item.answer}
        }))
    };

    const alsoAbout = [
        ...(hasAnimalPage ? [{href: `/animals/${originalAnimalSlug(lesson.slug)}`, label: t("animalProfileLink", {animal: lesson.displayName})}] : []),
        ...(symbolismArticle ? [{href: `/blog/${symbolismArticle}`, label: t("relatedSymbolism", {animal: lesson.displayName}), note: t("relatedMeanings")}] : []),
        ...(quality ? [{href: `/qualities/${qualityPageSlug(quality)}`, label: quality, note: t("relatedPrinciples")}] : []),
        {href: "/animal-wisdom", label: t("exploreWisdom")},
        {href: "/animals", label: t("browseEncyclopedia")}
    ];

    return (
        <article className="page flex flex-col gap-12 md:gap-16">
            <script
                type="application/ld+json"
                dangerouslySetInnerHTML={{__html: JSON.stringify([articleSchema, faqSchema, breadcrumbSchema])}}
            />

            <header className="grid items-center gap-x-12 gap-y-4 md:grid-cols-2">
                <nav aria-label="Breadcrumb" className="flex flex-wrap items-center gap-x-2 text-sm text-ink-300 md:col-span-2 [&_a:hover]:text-white [&_a]:py-1">
                    <Link href="/animal-wisdom">{t("breadcrumbWisdom")}</Link>
                    <span aria-hidden="true">/</span>
                    <Link href="/animal-powers">{t("breadcrumbLessons")}</Link>
                    <span aria-hidden="true">/</span>
                    <span className="text-ink-100">{lesson.displayName}</span>
                </nav>
                <SpeciesPicture
                    slug={lesson.slug}
                    alt={speciesEntry ? getSpeciesImageAltText(speciesEntry, "featured") : `${lesson.displayName} animal lesson image on AnimalDex`}
                    imageFile={lesson.imageFile}
                    priority
                    className="aspect-[4/3] w-full rounded-control bg-white/[0.06]"
                    sizes="(min-width: 768px) 45vw, 100vw"
                    imageClassName="object-contain p-6"
                />
                <div className="mt-2 flex flex-col items-start gap-3">
                    <h1 className="page-title">{t("detailHeroTitle", {animal: lesson.displayName})}</h1>
                    <p className="text-xl font-semibold text-white">
                        <AnimalPowerIcon svg={powerIconSvg} size="1.3em" gap="0.4em" />
                        {t("principleChip", {principle: lesson.principleName})}
                    </p>
                    <p className="max-w-xl text-lg leading-8 text-ink-200">
                        {t("detailSubtitle", {
                            animal: lesson.displayName,
                            principle: lesson.principleName,
                            lesson: lesson.coreLesson
                        })}
                    </p>
                    {hasAnimalPage || animalCase ? (
                        <div className="mt-2 flex flex-wrap gap-3">
                            {hasAnimalPage ? (
                                <Link href={`/animals/${originalAnimalSlug(lesson.slug)}`} className="btn btn-main">
                                    {t("viewProfile", {animal: lesson.displayName})}
                                </Link>
                            ) : null}
                            {animalCase ? <a href="#case" className="btn btn-second">See the full case</a> : null}
                        </div>
                    ) : null}
                </div>
            </header>

            <section className="max-w-3xl">
                <h2 className="part-title">{t("coreLessonEyebrow", {animal: lesson.displayName})}</h2>
                <blockquote className="mt-4 text-[1.375rem] font-semibold leading-8 text-white md:text-2xl md:leading-9">{lesson.shortMotto || lesson.coreLesson}</blockquote>
                {lesson.principleExpression ? <p className="mt-2 text-lg leading-8 text-ink-200">{lesson.principleExpression}</p> : null}
                {animalCase ? null : <p className="mt-3 text-base leading-7 text-ink-300">{t("coreLessonBody")}</p>}
            </section>

            {/* A story tells the example and the biology itself. */}
            {isStory ? null : <section>
                <h2 className="part-title">{t("applicationExampleTitle")}</h2>
                <div className="mt-5 grid gap-x-12 gap-y-5 md:grid-cols-3">
                    <div>
                        <h3 className="label">{t("scenarioLabel")}</h3>
                        <p className="mt-1 text-lg leading-8 text-ink-200">{lesson.applicationExample || lesson.coreLesson}</p>
                    </div>
                    <div>
                        <h3 className="label">{t("animalLessonLabel")}</h3>
                        <p className="mt-1 text-lg leading-8 text-ink-200">{lesson.coreLesson}</p>
                    </div>
                    <div>
                        <h3 className="label">{t("simpleActionLabel")}</h3>
                        <p className="mt-1 text-lg font-semibold leading-8 text-white">{lesson.shortMotto || lesson.principleExpression || lesson.coreLesson}</p>
                    </div>
                </div>
            </section>}

            {isStory ? null : <section className="max-w-3xl">
                <h2 className="part-title">{t("biologicalBasisTitle")}</h2>
                <p className="mt-3 text-lg leading-8 text-ink-200">{lesson.biologicalBasis}</p>
                <p className="mt-3 text-base leading-7 text-ink-300">{t("biologyNote")}</p>
            </section>}

            {symbolism ? <SymbolismSection data={symbolism} article={symbolismArticle} /> : null}

            {animalCase && isStory ? <AnimalStory data={animalCase} /> : animalCase ? <AnimalCaseSections data={animalCase} toldAbove={lessonIsOfCase(lesson, animalCase)} /> : params.locale === "en" ? <LessonBreakdownSections slug={lesson.slug} /> : null}

            {lesson.bestUseCases.length > 0 ? (
                <section>
                    <h2 className="part-title">{t("bestForTitle")}</h2>
                    <p className="part-intro">{t("bestForDescription")}</p>
                    <ul className="mt-4 flex flex-wrap gap-2">
                        {lesson.bestUseCases.map((item) => <li key={item} className="chip">{item}</li>)}
                    </ul>
                </section>
            ) : null}

            <div>
                <FaqList title={t("faqTitle")} items={faqItems} />
                <details className="fold max-w-3xl">
                    <summary><h2>{t("quickAnswerTitle")}</h2></summary>
                    <p>
                        {t("quickAnswerCopy", {
                            animal: lesson.displayName,
                            principle: lesson.principleName,
                            lesson: lesson.coreLesson,
                            biology: lesson.biologicalBasis
                        })}
                    </p>
                </details>
            </div>

            {relatedLessons.length > 0 ? (
                <section>
                    <h2 className="part-title">{sharedQuality ? t("relatedLessonsTitle", {principle: sharedQuality}) : "Other animals and their lessons"}</h2>
                    {sharedQuality ? <p className="part-intro">{t("relatedLessonsDescription", {principle: sharedQuality})}</p> : null}
                    <ul className="picks mt-4">
                        {relatedLessons.map((related) => (
                            <li key={related.slug}>
                                <Link href={`/animal-powers/${related.slug}`}>
                                    {/* eslint-disable-next-line @next/next/no-img-element */}
                                    <img src={speciesPictureSrc(related.slug)} alt={`${related.displayName} lesson from nature`} width={64} height={64} loading="lazy" decoding="async" />
                                    <div>
                                        <h3>{related.displayName}</h3>
                                        <p>{related.coreLesson}</p>
                                    </div>
                                </Link>
                            </li>
                        ))}
                    </ul>
                </section>
            ) : null}

            {nextLesson ? (
                <section>
                    <h2 className="part-title">{t("nextLessonButton")}</h2>
                    <ul className="picks mt-4">
                        <li>
                            <Link href={`/animal-powers/${nextLesson.slug}`}>
                                {/* eslint-disable-next-line @next/next/no-img-element */}
                                <img src={speciesPictureSrc(nextLesson.slug)} alt={`${nextLesson.displayName} lesson from nature`} width={64} height={64} loading="lazy" decoding="async" />
                                <div>
                                    <h3>{t("nextLessonTitle", {animal: nextLesson.displayName})}</h3>
                                    <p>{nextLesson.principleName}</p>
                                    <p>{nextLesson.shortMotto || nextLesson.coreLesson}</p>
                                </div>
                            </Link>
                        </li>
                    </ul>
                </section>
            ) : null}

            <section className="max-w-3xl">
                <h2 className="part-title">{t("ctaTitle")}</h2>
                <p className="part-intro">{t("ctaBody")}</p>
                <StoreLinks className="!mt-5 !justify-start" />
            </section>

            <NextLinks title={t("relatedIndexesTitle", {animal: lesson.displayName})} links={alsoAbout} />

            {/* The floating button: a tap, and the animal sums this page up in its own voice. */}
            <AskSubjectBridge
                scope="species"
                slug={speaker}
                name={speakerName}
                title={t("detailHeroTitle", {animal: lesson.displayName})}
                summary={lesson.coreLesson}
                avatarUrl={speciesPictureSrc(speaker)}
                launcher={{label: t("summariseLauncher"), question: t("summariseQuestion")}}
            />
        </article>
    );
}
