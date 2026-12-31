import type {Metadata} from "next";
import StoreLinks from "@/app/[locale]/(composited)/_components/store-links";
import Link from "@/app/[locale]/_components/link";
import TextPage, {LinkRow, TextSection} from "@/components/seo/text-page";
import {speciesPictureSrc} from "@/data/species-artwork-index";
import {ARK_ENDANGERED_PATH} from "@/lib/ark-crises";
import {ARK_WEEK_WRITTEN} from "@/lib/ark-week/on";
import {arkPageLanguage, arkPageWordsOf, type ArkPageWords} from "@/lib/ark-week/page-words";
import {ARK_PATH, arkPageImage} from "@/lib/seo/ark-pages";
import {buildPageMetadata} from "@/lib/seo/page-metadata";
import {breadcrumbJsonLd, webPageJsonLd} from "@/lib/seo/structured-data";
import {loadLocaleMessages} from "@/loaders/locale";
import {getPageWords, word} from "@/loaders/page-words";

/**
 * /ark/endangered once "Last one standing" is there for everybody. No kind can vanish from the Ark any more, so there is no list to keep: the page
 * says so to whoever still has its address, and shows six animals for which it is true in real life. Not indexed, as before; a `?crisis=` of an old
 * link changes nothing.
 */

type Props = {locale: string; lang: string | null};

const RAREST: ReadonlyArray<readonly [slug: keyof ArkPageWords["nobody"]["counts"], name: string]> = [
    ["hawaiian-crow", "Hawaiian Crow"], ["vaquita", "Vaquita"], ["red-wolf", "Red Wolf"], ["sumatran-rhinoceros", "Sumatran Rhinoceros"], ["javan-rhinoceros", "Javan Rhinoceros"], ["kakapo", "Kakapo"]
];

async function wordsOf({locale, lang}: Props) {
    const said = arkPageLanguage(locale, lang), [messages, seo] = await Promise.all([loadLocaleMessages(said), getPageWords(said, "seo")]);
    return {said, seo, nobody: arkPageWordsOf(messages.arkPages).nobody};
}

export async function arkNobodyMetadata(props: Props): Promise<Metadata> {
    const {nobody, seo} = await wordsOf(props);
    return buildPageMetadata({locale: props.locale, path: ARK_ENDANGERED_PATH, title: nobody.title, description: nobody.intro, image: arkPageImage(), imageAlt: word(seo, "arkImageAlt"), noindex: true});
}

export default async function ArkNobodyView(props: Props) {
    const {locale} = props, {said, seo, nobody} = await wordsOf(props);
    const crumbs = [{name: word(seo, "breadcrumbHome"), href: "/"}, {name: word(seo, "breadcrumbArk"), href: ARK_PATH}, {name: nobody.title, href: ARK_ENDANGERED_PATH}];

    return (
        <div lang={said !== locale ? said : undefined}>
            <TextPage
                crumbs={crumbs}
                crumbsLabel={word(seo, "breadcrumbLabel")}
                title={nobody.title}
                intro={<p>{nobody.intro}</p>}
                jsonLd={[
                    webPageJsonLd({locale, path: ARK_ENDANGERED_PATH, name: nobody.title, description: nobody.intro, image: arkPageImage(), dateModified: ARK_WEEK_WRITTEN}),
                    breadcrumbJsonLd(locale, crumbs.map(({name, href}) => ({name, path: href})))
                ]}
            >
                <div className="-mt-6 flex flex-wrap items-center gap-x-3 gap-y-2 md:-mt-10">
                    <LinkRow links={[{href: ARK_PATH, label: nobody.ark, primary: true}]} />
                    <StoreLinks variant="text" className="!mt-2 !justify-start" />
                </div>
                <TextSection id="in-real-life" title={nobody.realTitle}>
                    <p className="max-w-[44rem] text-base leading-7 text-ink-200">{nobody.realIntro}</p>
                    <ul className="tiles mt-3">
                        {RAREST.map(([slug, name]) => (
                            <li key={slug}>
                                <Link href={`/animals/${slug}`}>
                                    {/* eslint-disable-next-line @next/next/no-img-element */}
                                    <img src={speciesPictureSrc(slug)} alt="" width={224} height={224} loading="lazy" decoding="async" />
                                    <h3>{name}</h3>
                                    <p>{nobody.counts[slug]}</p>
                                </Link>
                            </li>
                        ))}
                    </ul>
                    <p className="mt-3"><Link href="/tier-list/rarest-animals" className="link">{nobody.realAll}</Link></p>
                </TextSection>
            </TextPage>
        </div>
    );
}
