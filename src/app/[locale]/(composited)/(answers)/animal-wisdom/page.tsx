import {Metadata} from "next";
import Image from "next/image";
import Link from "@/app/[locale]/_components/link";
import FaqList from "@/app/[locale]/(composited)/_components/faq-list";
import SpeciesPicture from "@/app/[locale]/(composited)/animals/species-picture";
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
/** The animals to start with (names stay as the species are named): what each stands for is a word. */
const starterAnimals: Array<{slug: string; name: string; principle?: (words: AnswersWords) => string; power: (words: AnswersWords) => string}> = [
    {slug: "barn-owl", name: "Owl", principle: (words) => words.wisdomHeroPrinciple1, power: (words) => words.wisdomStarter1Power},
    {slug: "wolf", name: "Wolf", principle: (words) => words.wisdomHeroPrinciple2, power: (words) => words.wisdomStarter2Power},
    {slug: "elephant", name: "Elephant", principle: (words) => words.wisdomHeroPrinciple3, power: (words) => words.wisdomStarter3Power},
    {slug: "great-white-shark", name: "Shark", power: (words) => words.wisdomStarter4Power},
    {slug: "harbor-seal", name: "Seal", power: (words) => words.wisdomStarter5Power},
    {slug: "crow", name: "Crow", power: (words) => words.wisdomStarter6Power}
];

type WisdomPath = {
    /** The animal in its picture. */
    animal: string;
    title: string;
    description: string;
    href: string;
};

/** The six paths: the pictures and links here, every line of text from the words. */
function wisdomPathsFrom(words: AnswersWords): WisdomPath[] {
    return [
        {animal: "snowy-owl", title: words.wisdomPath1Title, description: words.wisdomPath1Description, href: "/animal-symbolism"},
        {animal: "common-kingfisher", title: words.wisdomPath2Title, description: words.wisdomPath2Description, href: "/animal-powers"},
        {animal: "red-fox", title: words.wisdomPath3Title, description: words.wisdomPath3Description, href: "/qualities"},
        {animal: "cheetah", title: words.wisdomPath4Title, description: words.wisdomPath4Description, href: "/animal-frequencies"},
        {animal: "mountain-goat", title: words.wisdomPath5Title, description: words.wisdomPath5Description, href: "/animal-trials"},
        {animal: "octopus", title: words.wisdomPath6Title, description: words.wisdomPath6Description, href: "/talk-to-animals"}
    ];
}

/** One page of a path, to begin with. */
function wisdomExamplesFrom(words: AnswersWords) {
    return [
        {label: words.wisdomPath1Example1, href: "/blog/wolf-symbolism"},
        {label: words.wisdomPath1Example2, href: "/blog/owl-symbolism"},
        {label: words.wisdomPath2Example1, href: "/animal-powers/harbor-seal"},
        {label: words.wisdomPath2Example2, href: "/animal-powers/elephant"},
        {label: words.wisdomPath3Example1, href: "/qualities/precision"},
        {label: words.wisdomPath3Example2, href: "/qualities/observation"}
    ];
}

/** Some of the words end in a typed arrow; a link is written without one. */
function withoutArrow(label: string) {
    return label.replace(/\s*→$/, "");
}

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
        <article className="page flex flex-col gap-12 md:gap-16">
            <script type="application/ld+json" dangerouslySetInnerHTML={{__html: JSON.stringify([articleSchema, faqSchema])}} />

            <header className="page-head">
                <h1>{pageTitle}</h1>
                <p>{words.wisdomLead}</p>
                <div className="mt-5 flex flex-wrap items-center gap-x-5 gap-y-3">
                    <a href="#wisdom-paths" className="btn btn-main">{words.wisdomExplore}</a>
                    <Link href="/#download" className="link">{words.wisdomGetApp}</Link>
                </div>
            </header>

            <section>
                <h2 className="part-title">{words.wisdomStartTitle}</h2>
                <p className="part-intro">{words.wisdomStartLead}</p>
                <ul className="tiles mt-5">
                    {starterAnimals.map((animal, index) => (
                        <li key={animal.slug}>
                            <Link href={`/animals/${animal.slug}`}>
                                {/* eslint-disable-next-line @next/next/no-img-element */}
                                <img
                                    src={speciesPictureSrc(animal.slug)}
                                    alt={animal.principle ? fillAnswers(words.wisdomHeroAlt, {name: animal.name, principle: animal.principle(words)}) : `${animal.name}: ${animal.power(words)}`}
                                    width={320}
                                    height={320}
                                    loading={index < 2 ? "eager" : "lazy"}
                                    decoding="async"
                                />
                                <h3>{animal.name}</h3>
                                <p>{animal.power(words)}</p>
                            </Link>
                        </li>
                    ))}
                </ul>
            </section>

            <section id="wisdom-paths" className="scroll-mt-24">
                <h2 className="part-title">{words.wisdomPathsTitle}</h2>
                <p className="part-intro">{words.wisdomPathsLead}</p>
                <ul className="picks mt-4">
                    {wisdomPathsFrom(words).map((path) => (
                        <li key={path.href}>
                            <Link href={path.href}>
                                {/* eslint-disable-next-line @next/next/no-img-element */}
                                <img src={speciesPictureSrc(path.animal)} alt="" width={64} height={64} loading="lazy" decoding="async" />
                                <div>
                                    <h3>{path.title}</h3>
                                    <p>{path.description}</p>
                                </div>
                            </Link>
                        </li>
                    ))}
                </ul>
                <nav aria-label={words.wisdomExamplesLabel} className="mt-5 flex flex-wrap gap-2">
                    {wisdomExamplesFrom(words).map((example) => <Link key={example.href} href={example.href} className="chip chip-link">{example.label}</Link>)}
                </nav>
            </section>

            {featuredEssay ? (
                <section className="grid items-center gap-x-12 gap-y-5 md:grid-cols-2">
                    <Image
                        src={featuredEssay.featuredImage.src}
                        alt={featuredEssay.featuredImage.alt}
                        width={featuredEssay.featuredImage.width}
                        height={featuredEssay.featuredImage.height}
                        sizes="(min-width: 768px) 45vw, 100vw"
                        className="aspect-[4/3] w-full rounded-control object-cover"
                    />
                    <div className="flex flex-col items-start gap-3">
                        <h2 className="part-title">{featuredEssay.title}</h2>
                        <p className="max-w-xl text-lg leading-8 text-ink-200">{featuredEssay.description}</p>
                        <div className="mt-2 flex flex-wrap items-center gap-x-5 gap-y-3">
                            <Link href={`/blog/${featuredEssay.slug}`} className="btn btn-second">{withoutArrow(words.wisdomEssayRead)}</Link>
                            {featuredEssay.originalPublicationUrl ? (
                                <a href={featuredEssay.originalPublicationUrl} target="_blank" rel="noopener noreferrer" className="link">{words.wisdomEssaySubstack}</a>
                            ) : null}
                        </div>
                    </div>
                </section>
            ) : null}

            <section className="grid items-center gap-x-12 gap-y-5 md:grid-cols-2">
                <SpeciesPicture
                    slug="harbor-seal"
                    alt={words.wisdomPowerAlt}
                    className="aspect-[4/3] w-full rounded-control bg-white/[0.06] md:order-2"
                    sizes="(min-width: 768px) 45vw, 100vw"
                    imageClassName="object-contain p-6"
                />
                <div className="flex flex-col items-start gap-3">
                    <h2 className="part-title">{words.wisdomPowerTitle}</h2>
                    <p className="max-w-xl text-lg leading-8 text-ink-200">{words.wisdomPowerBody}</p>
                    <Link href="/animal-powers/harbor-seal" className="btn btn-second mt-2">{withoutArrow(words.wisdomPowerLink)}</Link>
                </div>
            </section>

            {latestWisdomPosts.length > 0 ? (
                <section>
                    <h2 className="part-title">{words.wisdomLatestTitle}</h2>
                    <ul className="picks mt-4 [&_img]:h-20 [&_img]:w-28 [&_img]:object-cover [&_img]:p-0 [&_p]:line-clamp-3">
                        {latestWisdomPosts.map((post) => (
                            <li key={post.slug}>
                                <Link href={`/blog/${post.slug}`}>
                                    <Image src={post.featuredImage.src} alt={post.featuredImage.alt} width={post.featuredImage.width} height={post.featuredImage.height} sizes="7rem" />
                                    <div>
                                        <h3>{post.title}</h3>
                                        <p>{post.description}</p>
                                    </div>
                                </Link>
                            </li>
                        ))}
                    </ul>
                </section>
            ) : null}

            <section className="max-w-3xl">
                <h2 className="part-title">{words.wisdomCtaTitle}</h2>
                <p className="part-intro">{words.wisdomCtaBody}</p>
                <StoreLinks className="!mt-5 !justify-start" />
                <ul className="rows mt-6 font-semibold">
                    <li><Link href="/how-it-works" className="row">{withoutArrow(words.wisdomCtaLink)}</Link></li>
                    <li><Link href="/" className="row">{words.wisdomBack}</Link></li>
                </ul>
            </section>

            <div>
                <FaqList title={words.wisdomFaqTitle} items={faq} />
                <details className="fold max-w-3xl">
                    <summary><h2>{words.wisdomMoreTitle}</h2></summary>
                    <div className="flex flex-col gap-3">
                        <p>{words.wisdomMoreP1}</p>
                        <p>{words.wisdomMoreP2}</p>
                        <p>{words.wisdomIntro}</p>
                        <ul className="list-disc pl-5">
                            <li>{words.wisdomMoreTag1}</li>
                            <li>{words.wisdomMoreTag2}</li>
                            <li>{words.wisdomMoreTag3}</li>
                        </ul>
                    </div>
                </details>
            </div>
        </article>
    );
}
