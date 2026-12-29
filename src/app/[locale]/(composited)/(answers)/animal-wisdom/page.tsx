import {Metadata} from "next";
import Image from "next/image";
import Link from "@/app/[locale]/_components/link";
import SpeciesImage from "@/app/[locale]/(composited)/animals/species-image";
import {speciesPictureSrc} from "@/data/species-artwork-index";
import StoreLinks from "@/app/[locale]/(composited)/_components/store-links";
import {blogPosts} from "@/data/blog";
import {getAbsoluteUrl, getLocalePath, getMetadataLocale} from "@/lib/site";
import {localeConfig} from "@/i18n";
import {withOgCard} from "@/lib/og/og-image";
import {loadLocaleMessages} from "@/loaders/locale";
import {answersWords, fillAnswers, type AnswersWords} from "@/lib/page-answers-words";

type AnimalWisdomPageProps = {
    params: {
        locale: string;
    };
};

/** Nothing here belongs to one visitor: the page is made once per language, not once per visit. */
export const revalidate = 86400;

export function generateStaticParams() {
    return [{locale: "en"}, {locale: "id"}];
}

const updatedAt = "2026-10-10";
/** The hero's animals (names stay as the species are named): the principle each stands for is a word. */
const heroAnimals = [
    {slug: "barn-owl", name: "Owl", principle: (words: AnswersWords) => words.wisdomHeroPrinciple1},
    {slug: "wolf", name: "Wolf", principle: (words: AnswersWords) => words.wisdomHeroPrinciple2},
    {slug: "elephant", name: "Elephant", principle: (words: AnswersWords) => words.wisdomHeroPrinciple3}
];
const starterAnimals: Array<{slug: string; name: string; power: (words: AnswersWords) => string}> = [
    {slug: "barn-owl", name: "Owl", power: (words) => words.wisdomStarter1Power},
    {slug: "wolf", name: "Wolf", power: (words) => words.wisdomStarter2Power},
    {slug: "elephant", name: "Elephant", power: (words) => words.wisdomStarter3Power},
    {slug: "great-white-shark", name: "Shark", power: (words) => words.wisdomStarter4Power},
    {slug: "harbor-seal", name: "Seal", power: (words) => words.wisdomStarter5Power},
    {slug: "crow", name: "Crow", power: (words) => words.wisdomStarter6Power}
];

type WisdomPath = {
    number: string;
    label: string;
    title: string;
    description: string;
    href: string;
    cta: string;
    examples?: Array<{label: string; href: string}>;
};

/** The six paths: the numbers, links and example links here, every line of text from the words. */
function wisdomPathsFrom(words: AnswersWords): WisdomPath[] {
    return [
        {
            number: "01",
            label: words.wisdomPath1Label,
            title: words.wisdomPath1Title,
            description: words.wisdomPath1Description,
            href: "/animal-symbolism",
            cta: words.wisdomPath1Cta,
            examples: [
                {label: words.wisdomPath1Example1, href: "/blog/wolf-symbolism"},
                {label: words.wisdomPath1Example2, href: "/blog/owl-symbolism"}
            ]
        },
        {
            number: "02",
            label: words.wisdomPath2Label,
            title: words.wisdomPath2Title,
            description: words.wisdomPath2Description,
            href: "/animal-powers",
            cta: words.wisdomPath2Cta,
            examples: [
                {label: words.wisdomPath2Example1, href: "/animal-powers/harbor-seal"},
                {label: words.wisdomPath2Example2, href: "/animal-powers/elephant"}
            ]
        },
        {
            number: "03",
            label: words.wisdomPath3Label,
            title: words.wisdomPath3Title,
            description: words.wisdomPath3Description,
            href: "/qualities",
            cta: words.wisdomPath3Cta,
            examples: [
                {label: words.wisdomPath3Example1, href: "/qualities/precision"},
                {label: words.wisdomPath3Example2, href: "/qualities/observation"}
            ]
        },
        {
            number: "04",
            label: words.wisdomPath4Label,
            title: words.wisdomPath4Title,
            description: words.wisdomPath4Description,
            href: "/animal-frequencies",
            cta: words.wisdomPath4Cta
        },
        {
            number: "05",
            label: words.wisdomPath5Label,
            title: words.wisdomPath5Title,
            description: words.wisdomPath5Description,
            href: "/animal-trials",
            cta: words.wisdomPath5Cta
        },
        {
            number: "06",
            label: words.wisdomPath6Label,
            title: words.wisdomPath6Title,
            description: words.wisdomPath6Description,
            href: "/talk-to-animals",
            cta: words.wisdomPath6Cta
        }
    ];
}

/** What each of the six paths looks like, said once on the list. */
const pathsLook = [
    "grid grid-cols-1 gap-8 md:grid-cols-2 lg:grid-cols-3 lg:gap-10",
    "[&>article]:flex [&>article]:flex-col [&>article]:gap-5 [&>article]:border-t-2 [&>article]:border-primary-500/60 [&>article]:pt-6",
    "[&_header]:flex [&_header]:items-center [&_header]:justify-between [&_header]:gap-4",
    "[&_header>p]:text-sm [&_header>p]:font-semibold [&_header>p]:uppercase [&_header>p]:tracking-[0.18em] [&_header>p]:text-primary-200 [&_header>span]:font-display [&_header>span]:text-3xl [&_header>span]:text-ink-400",
    "[&_h3]:font-display [&_h3]:text-3xl [&_h3]:font-bold [&_h3]:text-white [&_h3+p]:text-lg [&_h3+p]:leading-8 [&_h3+p]:text-ink-200",
    "[&_p+div]:flex [&_p+div]:flex-wrap [&_p+div]:gap-2 [&_p+div>a]:rounded-full [&_p+div>a]:bg-surface-800/70 [&_p+div>a]:px-3 [&_p+div>a]:py-1.5 [&_p+div>a]:text-sm [&_p+div>a]:text-ink-200 [&_a]:transition-colors [&_a:hover]:text-primary-100",
    "[&>article>a]:mt-auto [&>article>a]:pt-3 [&>article>a]:font-bold [&>article>a]:text-primary-200"
].join(" ");

const latestWisdomPosts = blogPosts
    .filter((post) => post.tags.some((tag) => /symbolism|animal behavior|animal intelligence/i.test(tag)))
    .slice(0, 3);
const featuredEssay = blogPosts.find((post) => post.slug === "what-if-every-animal-is-a-lesson");

function wisdomFaqFrom(words: AnswersWords) {
    return [
        {question: words.wisdomFaq1Q, answer: words.wisdomFaq1A},
        {question: words.wisdomFaq2Q, answer: words.wisdomFaq2A},
        {question: words.wisdomFaq3Q, answer: words.wisdomFaq3A},
        {question: words.wisdomFaq4Q, answer: words.wisdomFaq4A}
    ];
}

export async function generateMetadata({params}: AnimalWisdomPageProps): Promise<Metadata> {
    const {locale} = params;
    const words = answersWords((await loadLocaleMessages(locale)).pageAnswers);
    const pageTitle = words.wisdomTitle;
    const pageDescription = words.wisdomDescription;

    return withOgCard({
        title: pageTitle,
        description: pageDescription,
        keywords: [
            "Animal Wisdom",
            "animal symbolism",
            "animal lessons",
            "animal qualities",
            "animal frequencies",
            "animal trials",
            "learn from animals",
            "animal behavior strategies",
            "animal self-improvement"
        ],
        alternates: {
            canonical: getLocalePath(locale, "/animal-wisdom"),
            languages: localeConfig.locales.reduce((acc, localeItem) => {
                acc[localeItem] = getLocalePath(localeItem, "/animal-wisdom");
                return acc;
            }, {
                "x-default": getLocalePath(localeConfig.defaultLocale, "/animal-wisdom")
            } as Record<string, string>)
        },
        openGraph: {
            type: "article",
            locale: getMetadataLocale(locale),
            title: `${pageTitle} | AnimalDex`,
            description: pageDescription,
            url: getLocalePath(locale, "/animal-wisdom"),
            modifiedTime: updatedAt
        },
        twitter: {
            card: "summary_large_image",
            title: `${pageTitle} | AnimalDex`,
            description: pageDescription
        }
    }, words.wisdomOgAlt, "page", "animal-wisdom");
}

export default async function AnimalWisdomPage({params}: AnimalWisdomPageProps) {
    const words = answersWords((await loadLocaleMessages(params.locale)).pageAnswers);
    const pageTitle = words.wisdomTitle;
    const pageDescription = words.wisdomDescription;
    const wisdomPaths = wisdomPathsFrom(words);
    const faq = wisdomFaqFrom(words);
    const pageUrl = getAbsoluteUrl(params.locale, "/animal-wisdom");
    const articleSchema = {
        "@context": "https://schema.org",
        "@type": "Article",
        headline: pageTitle,
        description: pageDescription,
        dateModified: updatedAt,
        inLanguage: params.locale,
        url: pageUrl,
        author: {"@type": "Organization", name: "AnimalDex"},
        publisher: {"@type": "Organization", name: "AnimalDex"},
        about: [
            {"@type": "Thing", name: words.wisdomAbout1},
            {"@type": "Thing", name: words.wisdomAbout2},
            {"@type": "Thing", name: words.wisdomAbout3},
            {"@type": "Thing", name: words.wisdomAbout4},
            {"@type": "Thing", name: words.wisdomAbout5},
            {"@type": "Thing", name: words.wisdomAbout6},
            {"@type": "Thing", name: words.wisdomAbout7}
        ]
    };
    const faqSchema = {
        "@context": "https://schema.org",
        "@type": "FAQPage",
        mainEntity: faq.map((item) => ({
            "@type": "Question",
            name: item.question,
            acceptedAnswer: {
                "@type": "Answer",
                text: item.answer
            }
        }))
    };

    return (
        <article className="w-full max-w-[88rem] mx-auto px-4 md:px-8 py-12 md:py-20 flex flex-col gap-20 md:gap-28">
            <script type="application/ld+json" dangerouslySetInnerHTML={{__html: JSON.stringify([articleSchema, faqSchema])}} />

            <section className="grid grid-cols-1 lg:grid-cols-[1.08fr_0.92fr] items-center gap-12 lg:gap-20 min-h-[34rem]">
                <div className="flex flex-col items-start gap-6">
                    <Link href="/" className="text-primary-200 hover:text-primary-100 transition-colors w-fit" underline>
                        {words.wisdomBack}
                    </Link>
                    <p className="text-primary-200 text-sm font-semibold uppercase tracking-[0.2em]">{words.wisdomEyebrow}</p>
                    <h1 className="font-display font-bold text-6xl md:text-7xl xl:text-8xl text-white tracking-tight">{pageTitle}</h1>
                    <p className="text-xl md:text-2xl xl:text-[1.75rem] xl:leading-10 text-ink-100 max-w-3xl">
                        {words.wisdomLead}
                    </p>
                    <p className="text-base md:text-lg text-ink-300 max-w-2xl">
                        {words.wisdomIntro}
                    </p>
                    <div className="flex flex-col sm:flex-row gap-3 w-full sm:w-auto pt-2">
                        <Link href="#wisdom-paths" className="flex min-h-[3.5rem] items-center justify-center rounded-2xl bg-primary-400 px-7 font-bold text-canvas-950 hover:bg-primary-300 transition-colors">
                            {words.wisdomExplore}
                        </Link>
                        <Link href="/#download" className="flex min-h-[3.5rem] items-center justify-center rounded-2xl border border-line-200 px-7 font-bold text-white hover:border-primary-400 hover:text-primary-100 transition-colors">
                            {words.wisdomGetApp}
                        </Link>
                    </div>
                </div>

                <div className="relative mx-auto grid w-full max-w-xl grid-cols-3 gap-3 sm:gap-4 lg:grid-cols-1" aria-label={words.wisdomExamplesLabel}>
                    <div className="absolute inset-12 rounded-full bg-primary-500/15 blur-3xl" aria-hidden="true" />
                    {heroAnimals.map((animal, index) => (
                        <Link
                            key={animal.slug}
                            href={`/animals/${animal.slug}`}
                            className={`group relative overflow-hidden rounded-3xl bg-surface-800 shadow-2xl light:shadow-[0_24px_70px_rgba(12,26,17,0.10)] light:border light:border-line-200 lg:w-[82%] ${index === 1 ? "lg:ml-auto" : ""}`}
                        >
                            <SpeciesImage
                                slug={animal.slug}
                                src={speciesPictureSrc(animal.slug)}
                                alt={fillAnswers(words.wisdomHeroAlt, {name: animal.name, principle: animal.principle(words)})}
                                priority={index === 0}
                                sizes="(min-width: 1024px) 34vw, 30vw"
                                className="aspect-[3/4] lg:aspect-[16/5] transition-transform duration-500 group-hover:scale-[1.02]"
                            />
                            <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/10 to-transparent light:from-surface-900 light:via-surface-900/20" />
                            <div className="absolute inset-x-0 bottom-0 p-3 sm:p-4 lg:p-5">
                                <p className="text-white text-base sm:text-xl font-bold">{animal.name}</p>
                                <p className="text-primary-200 text-xs sm:text-sm font-semibold uppercase tracking-[0.14em]">{animal.principle(words)}</p>
                            </div>
                        </Link>
                    ))}
                </div>
            </section>

            <section className="-mx-4 md:-mx-8 bg-gradient-to-r from-primary-500/15 via-primary-500/8 to-transparent px-6 py-12 md:px-12 md:py-16">
                <div className="max-w-5xl flex flex-col gap-6">
                    <p className="text-primary-200 text-sm font-semibold uppercase tracking-[0.2em]">{words.wisdomMoreEyebrow}</p>
                    <h2 className="font-display font-bold text-4xl md:text-5xl text-white">{words.wisdomMoreTitle}</h2>
                    <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 lg:gap-12 text-lg md:text-xl leading-8 text-ink-200">
                        <p>{words.wisdomMoreP1}</p>
                        <p>{words.wisdomMoreP2}</p>
                    </div>
                    <div className="flex flex-wrap gap-x-6 gap-y-3 text-sm font-semibold uppercase tracking-[0.12em] text-primary-100">
                        <span>{words.wisdomMoreTag1}</span>
                        <span>{words.wisdomMoreTag2}</span>
                        <span>{words.wisdomMoreTag3}</span>
                    </div>
                </div>
            </section>

            {featuredEssay ? (
                <section className="grid grid-cols-1 overflow-hidden  bg-[#efe8d7] text-[#182019] lg:grid-cols-[0.95fr_1.05fr]">
                    <div className="relative min-h-[22rem] lg:min-h-[34rem]">
                        <Image
                            src={featuredEssay.featuredImage.src}
                            alt={featuredEssay.featuredImage.alt}
                            fill
                            sizes="(min-width: 1024px) 44vw, 100vw"
                            className="object-cover"
                        />
                    </div>
                    <div className="flex flex-col justify-center gap-6 p-7 md:p-12 lg:p-16">
                        <p className="text-sm font-bold uppercase tracking-[0.2em] text-[#745d2d]">{words.wisdomEssayEyebrow}</p>
                        <h2 className="font-display text-4xl font-bold leading-tight md:text-5xl">{featuredEssay.title}</h2>
                        <p className="text-lg leading-8 text-[#465044] md:text-xl">{featuredEssay.description}</p>
                        <div className="flex flex-wrap gap-x-5 gap-y-3">
                            <Link href={`/blog/${featuredEssay.slug}`} className="font-bold text-[#245d34] transition-colors hover:text-[#173e23]">
                                {words.wisdomEssayRead}
                            </Link>
                            {featuredEssay.originalPublicationUrl ? (
                                <a
                                    href={featuredEssay.originalPublicationUrl}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="font-semibold text-[#745d2d] underline underline-offset-4 hover:text-[#4e3e1e]"
                                >
                                    {words.wisdomEssaySubstack}
                                </a>
                            ) : null}
                        </div>
                    </div>
                </section>
            ) : null}

            <section id="wisdom-paths" className="scroll-mt-32 flex flex-col gap-10">
                <div className="max-w-3xl flex flex-col gap-3">
                    <p className="text-primary-200 text-sm font-semibold uppercase tracking-[0.2em]">{words.wisdomPathsEyebrow}</p>
                    <h2 className="font-display font-bold text-4xl md:text-5xl text-white">{words.wisdomPathsTitle}</h2>
                    <p className="text-ink-200 text-lg md:text-xl">{words.wisdomPathsLead}</p>
                </div>
                <div className={pathsLook}>
                    {wisdomPaths.map((path) => (
                        <article key={path.number}>
                            <header><p>{path.label}</p><span>{path.number}</span></header>
                            <h3>{path.title}</h3>
                            <p>{path.description}</p>
                            {path.examples ? <div>{path.examples.map((example) => <Link key={example.href} href={example.href}>{example.label}</Link>)}</div> : null}
                            <Link href={path.href}>{`${path.cta} →`}</Link>
                        </article>
                    ))}
                </div>
            </section>

            <section className="flex flex-col gap-10">
                <div className="max-w-3xl flex flex-col gap-3">
                    <p className="text-primary-200 text-sm font-semibold uppercase tracking-[0.2em]">{words.wisdomStartEyebrow}</p>
                    <h2 className="font-display font-bold text-4xl md:text-5xl text-white">{words.wisdomStartTitle}</h2>
                    <p className="text-ink-200 text-lg md:text-xl">{words.wisdomStartLead}</p>
                </div>
                <div className="grid grid-cols-2 md:grid-cols-3 gap-4 md:gap-6">
                    {starterAnimals.map((animal) => (
                        <Link key={animal.slug} href={`/animals/${animal.slug}`} className="group flex flex-col overflow-hidden rounded-3xl bg-surface-800/50">
                            <SpeciesImage
                                slug={animal.slug}
                                src={speciesPictureSrc(animal.slug)}
                                alt={`${animal.name}: ${animal.power(words)}`}
                                sizes="(min-width: 768px) 28vw, 45vw"
                                className="aspect-[4/3] transition-transform duration-500 group-hover:scale-[1.03]"
                            />
                            <div className="flex flex-col gap-1 p-4 md:p-5">
                                <h3 className="text-xl md:text-2xl font-bold text-white">{animal.name}</h3>
                                <p className="text-sm md:text-base text-ink-300">{animal.power(words)}</p>
                            </div>
                        </Link>
                    ))}
                </div>
            </section>

            <section className="grid grid-cols-1 lg:grid-cols-2 overflow-hidden  bg-[#e5f3df] text-[#122016]">
                <SpeciesImage
                    slug="harbor-seal"
                    src={speciesPictureSrc("harbor-seal")}
                    alt={words.wisdomPowerAlt}
                    sizes="(min-width: 1024px) 44vw, 100vw"
                    className="min-h-[22rem] lg:min-h-[34rem]"
                />
                <div className="flex flex-col justify-center gap-6 p-7 md:p-12 lg:p-16">
                    <p className="text-sm font-bold uppercase tracking-[0.2em] text-[#347344]">{words.wisdomPowerEyebrow}</p>
                    <h2 className="font-display text-4xl md:text-5xl font-bold">{words.wisdomPowerTitle}</h2>
                    <p className="text-lg md:text-xl leading-8 text-[#304437]">
                        {words.wisdomPowerBody}
                    </p>
                    <Link href="/animal-powers/harbor-seal" className="font-bold text-[#245d34] hover:text-[#173e23] transition-colors w-fit">
                        {words.wisdomPowerLink}
                    </Link>
                </div>
            </section>

            <section className="relative overflow-hidden  bg-gradient-to-br from-primary-500/25 via-surface-800 to-violet-500/15 px-7 py-12 md:px-12 lg:px-16 lg:py-16">
                <div className="relative z-10 grid grid-cols-1 lg:grid-cols-[1fr_0.85fr] gap-10 items-center">
                    <div className="flex flex-col gap-5">
                        <p className="text-primary-200 text-sm font-semibold uppercase tracking-[0.2em]">{words.wisdomCtaEyebrow}</p>
                        <h2 className="font-display font-bold text-4xl md:text-5xl text-white">{words.wisdomCtaTitle}</h2>
                        <p className="text-ink-100 text-lg md:text-xl leading-8">
                            {words.wisdomCtaBody}
                        </p>
                        <Link href="/how-it-works" className="text-primary-200 font-bold hover:text-primary-100 transition-colors w-fit">
                            {words.wisdomCtaLink}
                        </Link>
                    </div>
                    <StoreLinks className="lg:!mt-0" />
                </div>
            </section>

            {latestWisdomPosts.length > 0 && (
                <section className="flex flex-col gap-10">
                    <div className="max-w-3xl flex flex-col gap-3">
                        <p className="text-primary-200 text-sm font-semibold uppercase tracking-[0.2em]">{words.wisdomLatestEyebrow}</p>
                        <h2 className="font-display font-bold text-4xl md:text-5xl text-white">{words.wisdomLatestTitle}</h2>
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-7">
                        {latestWisdomPosts.map((post) => (
                            <article key={post.slug} className="flex flex-col gap-4">
                                <Link href={`/blog/${post.slug}`} className="relative overflow-hidden rounded-3xl bg-surface-800">
                                    <Image
                                        src={post.featuredImage.src}
                                        alt={post.featuredImage.alt}
                                        width={post.featuredImage.width}
                                        height={post.featuredImage.height}
                                        sizes="(min-width: 768px) 30vw, 100vw"
                                        className="aspect-[16/10] h-auto w-full object-cover hover:scale-[1.02] transition-transform duration-500"
                                    />
                                </Link>
                                <h3 className="font-display text-2xl font-bold text-white">{post.title}</h3>
                                <p className="text-ink-300 line-clamp-3">{post.description}</p>
                                <Link href={`/blog/${post.slug}`} className="text-primary-200 font-semibold hover:text-primary-100 transition-colors mt-auto">
                                    {words.wisdomLatestRead}
                                </Link>
                            </article>
                        ))}
                    </div>
                </section>
            )}

            <section className="border-t border-line-300 pt-12 flex flex-col gap-8 max-w-5xl">
                <div className="flex flex-col gap-3">
                    <p className="text-primary-200 text-sm font-semibold uppercase tracking-[0.2em]">{words.wisdomFaqEyebrow}</p>
                    <h2 className="font-display font-bold text-4xl md:text-5xl text-white">{words.wisdomFaqTitle}</h2>
                </div>
                <div className="divide-y divide-line-300">
                    {faq.map((item, index) => (
                        <details key={index} className="group py-6">
                            <summary className="cursor-pointer list-none flex items-center justify-between gap-6 text-xl md:text-2xl font-semibold text-white">
                                {item.question}
                                <span className="text-primary-200 text-3xl font-light transition-transform group-open:rotate-45">+</span>
                            </summary>
                            <p className="text-ink-200 text-base md:text-lg leading-8 mt-4 max-w-4xl">{item.answer}</p>
                        </details>
                    ))}
                </div>
            </section>
        </article>
    );
}
