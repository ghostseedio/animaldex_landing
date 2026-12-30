import {Metadata} from "next";
import {templateSafeTitle} from "@/lib/brand-title";
import Image from "next/image";
import Link from "@/app/[locale]/_components/link";
import NextLinks from "@/app/[locale]/(composited)/_components/next-links";
import {blogPosts} from "@/data/blog";
import {getAbsoluteUrl, getLocalePath, getMetadataLocale, getSiteUrl} from "@/lib/site";
import {localeConfig} from "@/i18n";
import {getScopedTranslator} from "@/loaders/translation";
import {withOgCard} from "@/lib/og/og-image";

type AnimalSymbolismPageProps = {
    params: {
        locale: string;
    };
};

/** Nothing here belongs to one visitor: the page is made once per language, not once per visit. */
export const revalidate = 86400;

export function generateStaticParams() {
    return [{locale: "en"}, {locale: "id"}];
}

const symbolismPosts = blogPosts.filter((post) => post.slug.endsWith("-symbolism"));

/** "Fox Symbolism: Clever Adaptation…": the animal first, and what it stands for after it in a quieter voice. */
function GuideTitle({title}: {title: string}) {
    const end = title.indexOf(": ");
    return <h3>{end > 0 ? <>{title.slice(0, end)}<i>: </i><span>{title.slice(end + 2)}</span></> : title}</h3>;
}

function getAnimalSymbolismPath(locale: string) {
    return locale === localeConfig.defaultLocale ? "/animal-symbolism" : getLocalePath(locale, "/animal-symbolism");
}

function getAnimalSymbolismUrl(locale: string) {
    return new URL(getAnimalSymbolismPath(locale), getSiteUrl()).toString();
}

export async function generateMetadata({params}: AnimalSymbolismPageProps): Promise<Metadata> {
    const t = await getScopedTranslator(params.locale, "animalSymbolism");
    const canonicalUrl = getAnimalSymbolismPath(params.locale);

    return withOgCard({
        title: templateSafeTitle(t("metaTitle")),
        description: t("metaDescription"),
        keywords: ["animal symbolism", "what does an animal symbolize", "biology backed symbolism", "animal archetype meaning"],
        alternates: {
            canonical: canonicalUrl,
            languages: localeConfig.locales.reduce((acc, localeItem) => {
                acc[localeItem] = getAnimalSymbolismPath(localeItem);
                return acc;
            }, {"x-default": "/animal-symbolism"} as Record<string, string>)
        },
        openGraph: {
            type: "article",
            locale: getMetadataLocale(params.locale),
            title: t("metaTitle"),
            description: t("metaDescription"),
            url: canonicalUrl
        }
    }, "Animal symbolism on AnimalDex", "page", "animal-symbolism");
}

export default async function AnimalSymbolismPage({params}: AnimalSymbolismPageProps) {
    const t = await getScopedTranslator(params.locale, "animalSymbolism");
    const schema = {
        "@context": "https://schema.org",
        "@type": "CollectionPage",
        name: t("title"),
        description: t("description"),
        url: getAnimalSymbolismUrl(params.locale),
        // The guides' descriptions and pictures are on the page, and in each guide's own data.
        hasPart: symbolismPosts.map((post) => ({
            "@type": "BlogPosting",
            headline: post.title,
            url: post.canonicalUrl || getAbsoluteUrl(params.locale, `/blog/${post.slug}`),
            datePublished: post.publishedAt,
            dateModified: post.updatedAt
        }))
    };

    return (
        <article className="page flex flex-col gap-12 md:gap-16">
            <script type="application/ld+json" dangerouslySetInnerHTML={{__html: JSON.stringify([schema])}} />

            <header className="page-head">
                <h1>{t("title")}</h1>
                <p>{t("description")}</p>
            </header>

            <section>
                <h2 className="part-title">{t("guidesTitle")}</h2>
                {/* A guide's own line says the same as its title, so a phone shows the title only. */}
                <ul className="tiles tiles-photo mt-5 [&_h3>i]:sr-only [&_h3>span]:block [&_h3>span]:text-[0.9375rem] [&_h3>span]:font-normal [&_h3>span]:leading-5 [&_h3>span]:text-ink-200 [&_p]:hidden md:[&_p]:line-clamp-3">
                    {symbolismPosts.map((post, index) => (
                        <li key={post.slug}>
                            <Link href={`/blog/${post.slug}`}>
                                {/* A tile's width, so the picture comes in two sizes (one, and one for sharp screens), not in eight. */}
                                <Image src={post.featuredImage.src} alt={post.featuredImage.alt} width={224} height={168} priority={index < 2} />
                                <GuideTitle title={post.title} />
                                <p>{post.description}</p>
                            </Link>
                        </li>
                    ))}
                </ul>
            </section>

            <section className="max-w-3xl">
                <h2 className="part-title">{t("strategyTitle")}</h2>
                <p className="part-intro">{t("strategyDescription")}</p>
                <Link href="/qualities" className="btn btn-second mt-5">{t("strategyLink")}</Link>
            </section>

            <NextLinks
                title={t("exploreTitle")}
                links={[
                    {href: "/animals", label: t("exploreSpecies")},
                    {href: "/animal-powers", label: t("exploreLessons")}
                ]}
            />
        </article>
    );
}
