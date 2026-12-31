import {survival36Words} from "@/lib/survival-36-words";
import {loadSurvivalWords} from "@/lib/survival-words-loaded";
import {readSurvivalPublicFlow} from "@/lib/survival-public-config";
import Link from "@/app/[locale]/_components/link";
import StoreLinks from "@/app/[locale]/(composited)/_components/store-links";
import {Breadcrumbs, Paragraphs, TextSection} from "@/components/seo/text-page";
import {ArkHowStyle, arkHowSteps, arkHowWords} from "@/app/[locale]/(composited)/ark/how-it-works/ark-how-visual";
import {arkHumanYear} from "@/lib/ark-human-time";
import {arkDirection} from "@/lib/ark-languages";
import {readPublicArk} from "@/data/ark-public";
import {readArkSeeds} from "@/data/ark-seeds";
import {readArkHeartsRules} from "@/data/ark-hearts-rules";
import {arkHeartsEscape} from "@/lib/ark-hearts-rules";
import {arkHowText} from "@/lib/ark-how-text";
import {loadArkWeek} from "@/lib/ark-week/on";
import ArkLiveBands from "@/app/[locale]/(composited)/ark/how-it-works/ark-live-bands";
import ArkRulesView from "@/app/[locale]/(composited)/ark/how-it-works/ark-rules-view";
import ArkFairSeeds from "@/app/[locale]/(composited)/ark/how-it-works/ark-fair-seeds";
import {ARK_HOW_IT_WORKS_PATH, ARK_PAGES_UPDATED, ARK_RENDER_IMAGE, arkCountsLine, arkPageImage} from "@/lib/seo/ark-pages";
import {getArkWords} from "@/loaders/ark-words";
import {breadcrumbJsonLd, jsonLdHtml, webPageJsonLd, type JsonLd} from "@/lib/seo/structured-data";
import {getPageWords, word} from "@/loaders/page-words";


const revalidate = 3600;

/** The page, its pictures' captions in `lang` (one of the Ark's 45 languages: `lang/[lang]/page.tsx`) or the site's. */
export default async function ArkHowItWorksView({locale, lang}: {locale: string; lang: string | null}) {
    if (await loadArkWeek()) return ArkRulesView({locale, lang});
    const [page, seo, snapshot, {words: ark, language}, seeds, heartsRules] = await Promise.all([getPageWords(locale, "pages.howItWorks"), getPageWords(locale, "seo"), readPublicArk(revalidate), getArkWords(locale, lang), readArkSeeds(revalidate), readArkHeartsRules(revalidate)]);
    const wordsLocale = lang && language !== locale ? language : locale;
    await loadSurvivalWords(wordsLocale);
    const fair = seeds?.available === true;
    // With Survival on, the old heart price and rules give way to how surviving works.
    const survives = arkHeartsEscape(heartsRules) && await readSurvivalPublicFlow();
    const surviving = survives ? {title: survival36Words(wordsLocale).howTitle, text: survival36Words(wordsLocale).how} : null;
    const sections = arkHowText((key) => word(page, key), {fair, heartsRules, surviving});
    const crumbs = [
        {name: word(seo, "breadcrumbHome"), href: "/"},
        {name: word(seo, "breadcrumbArk"), href: "/ark"},
        {name: word(page, "breadcrumb"), href: ARK_HOW_IT_WORKS_PATH}
    ];
    const live = arkCountsLine(snapshot, word(page, "live"), word(page, "unavailable"), ark, locale);
    const jsonLd: JsonLd[] = [
        webPageJsonLd({
            locale,
            path: ARK_HOW_IT_WORKS_PATH,
            name: word(page, "title"),
            description: word(page, "metaDescription"),
            image: arkPageImage(),
            dateModified: ARK_PAGES_UPDATED,
            about: sections.map(({title}) => ({"@type": "Thing", name: title}))
        }),
        breadcrumbJsonLd(locale, crumbs.map((crumb) => ({name: crumb.name, path: crumb.href})))
    ];
    const how = arkHowWords(ark.how);
    const steps = arkHowSteps(how, arkHumanYear(wordsLocale));
    const counts = snapshot?.counts ?? null;
    const number = (value: number) => value.toLocaleString(wordsLocale);

    return (
        <>
        <div className="relative -mt-8 w-full overflow-hidden bg-canvas-950" lang={wordsLocale !== locale ? wordsLocale : undefined} dir={wordsLocale !== locale ? arkDirection(wordsLocale) : undefined}>
            <script type="application/ld+json" dangerouslySetInnerHTML={{__html: jsonLdHtml(jsonLd)}} />
            <ArkHowStyle />
            {/* The hero: the Ark itself (a still of the 3D world), its name and one line over it. Dark in the light theme too. */}
            <header className="theme-dark relative isolate bg-[#0b0f0c]">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={ARK_RENDER_IMAGE} alt={word(seo, "arkImageAlt")} width={1600} height={840} className="absolute inset-0 -z-10 h-full w-full object-cover" />
                <div aria-hidden="true" className="absolute inset-0 -z-10 bg-[linear-gradient(180deg,rgba(9,12,10,0.25)_0%,rgba(9,12,10,0.55)_45%,#0b0f0c_100%)]" />
                <div className="mx-auto flex min-h-[23rem] w-full max-w-[88rem] flex-col justify-end gap-4 px-4 pb-10 pt-8 md:min-h-[30rem] md:px-8 md:pb-14">
                    <div className="[&_a]:text-white/90 [&_span]:text-white/90"><Breadcrumbs items={crumbs} label={word(seo, "breadcrumbLabel")} /></div>
                    <h1 className="max-w-3xl font-display text-[2.6rem] font-bold leading-[1.02] tracking-tight text-white drop-shadow-[0_4px_24px_rgba(0,0,0,0.5)] md:text-7xl">{ark.intro?.how ?? word(page, "title")}</h1>
                    <p className="max-w-xl text-lg font-medium leading-snug text-white/85 md:text-xl">{how.lead}</p>
                    {counts && counts.animals ? (
                        <dl className="mt-1 flex flex-wrap gap-x-5 gap-y-1">
                            {[[counts.animals, ark.intro?.animals ?? "animals"], [counts.species, ark.intro?.species ?? "species"], [counts.founders, ark.intro?.people ?? "people"]].map(([value, label]) => (
                                <div key={String(label)} className="flex items-baseline gap-1.5">
                                    <dd className="text-[1.0625rem] font-bold tabular-nums text-white">{number(Number(value))}</dd>
                                    <dt className="text-[0.9375rem] font-medium text-white/80">{String(label)}</dt>
                                </div>
                            ))}
                        </dl>
                    ) : null}
                </div>
            </header>

            <div className="mx-auto w-full max-w-[88rem] px-4 pb-20 pt-6 md:px-8 md:pt-8">
                {/* The rules as pictures: a drawn scene each, its number, and one short caption. */}
                <ol className="grid grid-cols-1 gap-x-6 gap-y-10 md:grid-cols-2 lg:grid-cols-3">
                    {steps.map((step, index) => (
                        <li key={step.id} id={step.id} className={`scroll-mt-28 ${index === 0 || index === steps.length - 1 ? "lg:col-span-2" : ""}`}>
                            {step.picture}
                            <div className="flex items-start gap-3 pt-4">
                                <span aria-hidden="true" className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-primary-400 text-[15px] font-bold text-canvas-950">{index + 1}</span>
                                <div className="min-w-0">
                                    <h2 className="part-title-sm">{step.title}</h2>
                                    <p className="mt-1 text-base leading-snug text-ink-200">{step.caption}</p>
                                </div>
                            </div>
                        </li>
                    ))}
                </ol>

                <div className="mt-10 flex flex-wrap items-center gap-2">
                    <Link href="/ark" className="btn btn-main">
                        {how.cta}
                    </Link>
                    <Link href="/ark/food-chain" className="btn btn-second">{word(page, "ctaFoodChain")}</Link>
                    <StoreLinks variant="text" className="!mt-0 !justify-start" />
                </div>

                {/* Every rule in full (the page's own words): folded away, the same facts as the pictures. */}
                <details className="fold mt-12 border-t border-t-white/10">
                    <summary>{how.more}</summary>
                    <div className="flex flex-col gap-8 pb-8 pt-2">
                        {live ? <p className="text-base font-semibold text-white">{live}</p> : null}
                        <p className="max-w-3xl text-base leading-7 text-ink-200">{word(page, "intro")}</p>
                        {sections.map(({id, title, paragraphs}) => (
                            <TextSection key={id} id={`${id}-rules`} title={title}>
                                <Paragraphs items={paragraphs} />
                                {id === "food" ? (
                                    <p>
                                        <Link href="/ark/food-chain" className="inline-flex min-h-11 items-center gap-2 font-bold text-primary-200 underline-offset-4 hover:underline">
                                            {word(page, "food.link")}
                                        </Link>
                                    </p>
                                ) : null}
                                {id === "fair" && seeds ? <ArkFairSeeds seeds={seeds} page={page} locale={locale} /> : null}
                            </TextSection>
                        ))}
                    </div>
                </details>
            </div>
        </div>
        {/* The Ark's live charts (the landing page's old numbered sections, moved here 2026-12-11). Outside the clipped wrapper:
            the clock's pinned day needs `position: sticky`. */}
        {await ArkLiveBands({locale})}
        </>
    );
}
