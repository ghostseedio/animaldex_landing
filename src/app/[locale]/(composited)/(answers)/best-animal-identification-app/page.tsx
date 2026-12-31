/* eslint-disable @next/next/no-img-element -- the lead picture is a finished file of the right size */
import {loadArkWeek} from "@/lib/ark-week/on";
import Image from "next/image";
import Link from "@/app/[locale]/_components/link";
import FaqList from "@/app/[locale]/(composited)/_components/faq-list";
import StoreLinks from "@/app/[locale]/(composited)/_components/store-links";
import {generateAnswerPageMetadata} from "@/app/[locale]/(composited)/(answers)/_shared";
import {AppChooser, AppComparisonTable} from "./_app-guide";
import {getAbsoluteAssetUrl, getAbsoluteUrl} from "@/lib/site";
import {getAnswerPage, isRealAnswerImage} from "@/data/answer-pages";
import {getManagedPage} from "@/lib/admin-content";
import {contentThumb} from "@/data/content-thumbnails";
import {loadLocaleMessages} from "@/loaders/locale";
import {ANSWERS_WORDS_EN, answersParts, answersWords, wordList} from "@/lib/page-answers-words";
import ManagedSectionInteractions from "./managed-section-interactions";

export const revalidate = 86400;

export function generateStaticParams() {
    return [{locale: "en"}, {locale: "id"}];
}

export async function generateMetadata({params}: {params: {locale: string}}) {
    return generateAnswerPageMetadata("best-animal-identification-app", params.locale);
}

/** The five quick picks: the app here, the label and the note from the words. */
const quickPickApps = ["AnimalDex", "iNaturalist", "Seek", "Merlin Bird ID", "Google Lens"];

function quickPicksFrom(words: Record<string, string>) {
    return quickPickApps.map((app, index) => ({label: words[`bestPick${index + 1}Label`], app, note: words[`bestPick${index + 1}Note`]}));
}

/** The six apps: names stay, the verdict and every line come from the words (`bestReview<App>...`). */
const reviewApps = [
    {id: "animaldex", name: "AnimalDex", key: "bestReviewAnimaldex", strengths: 6, weaknesses: 4},
    {id: "inaturalist", name: "iNaturalist", key: "bestReviewInaturalist", strengths: 5, weaknesses: 4},
    {id: "seek", name: "Seek by iNaturalist", key: "bestReviewSeek", strengths: 4, weaknesses: 4},
    {id: "merlin", name: "Merlin Bird ID", key: "bestReviewMerlin", strengths: 4, weaknesses: 4},
    {id: "google-lens", name: "Google Lens", key: "bestReviewGoogleLens", strengths: 4, weaknesses: 3},
    {id: "picturethis", name: "PictureThis", key: "bestReviewPicturethis", strengths: 4, weaknesses: 3}
];

function appReviewsFrom(words: Record<string, string>) {
    return reviewApps.map(({id, name, key, strengths, weaknesses}) => ({
        id,
        name,
        verdict: words[`${key}Verdict`],
        best: words[`${key}Best`],
        notIdeal: words[`${key}NotIdeal`],
        strengths: wordList(words, `${key}Strength`, strengths),
        weaknesses: wordList(words, `${key}Weakness`, weaknesses)
    }));
}

const screenshotThumbs = ["id-scanner", "id-collection", "id-comparisons", "id-lessons"];

function screenshotsFrom(words: Record<string, string>): Array<{title: string; caption: string; src: string; alt: string; credit?: string}> {
    return [
        ...screenshotThumbs.map((thumb, index) => {
            const {src, alt, caption: credit} = contentThumb(thumb);
            return {title: words[`bestShot${index + 1}Title`], caption: words[`bestShot${index + 1}Caption`], src, alt, credit};
        }),
        {title: words.bestShot5Title, caption: words.bestShot5Caption, src: "/images/blog/what-animal-am-i/wild-profile-app-interface.webp", alt: words.bestShot5Alt}
    ];
}

type FeatureDeepDive = {
    id: string;
    kicker: string;
    title: string;
    animalDex: string;
    others: string;
    matters: string;
    table?: {headers: string[]; rows: string[][]};
};

const featureDeepDiveIds = ["video-analysis", "capture-grading", "stats-and-the-ark", "animal-tracking", "species-depth", "credits-and-limits"];

/** The apps of the credits-and-limits table, in row order (names, not translated). */
const costTableApps = ["AnimalDex", "iNaturalist", "Seek", "Merlin Bird ID", "Google Lens", "PictureThis", "Gotcha"];

function featureDeepDivesFrom(words: Record<string, string>): FeatureDeepDive[] {
    return featureDeepDiveIds.map((id, index) => {
        const key = `bestDive${index + 1}`;
        return {
            id,
            kicker: words[`${key}Kicker`],
            title: words[`${key}Title`],
            animalDex: words[`${key}AnimalDex`],
            others: words[`${key}Others`],
            matters: words[`${key}Matters`],
            ...(id === "credits-and-limits" ? {
                table: {
                    headers: [words.bestTableApp, words.bestCostHeader2, words.bestCostHeader3],
                    rows: costTableApps.map((app, row) => [app, words[`bestCostRow${row + 1}Cost`], words[`bestCostRow${row + 1}Limit`]])
                }
            } : {})
        };
    });
}

function faqFrom(words: Record<string, string>) {
    return Array.from({length: 16}, (_, index) => ({question: words[`bestFaq${index + 1}Q`], answer: words[`bestFaq${index + 1}A`]}));
}

/** Folds under one title: what stands in each summary and each fold, said once on the list. */
const foldsLook = [
    "mt-5 max-w-3xl border-t border-white/10 [&>details]:scroll-mt-24",
    "[&_summary_p]:mt-0.5 [&_summary_p]:text-[0.9375rem] [&_summary_p]:font-medium [&_summary_p]:leading-5 [&_summary_p]:text-ink-300",
    "[&_h4]:font-sans [&_h4]:font-semibold [&_h4]:text-white [&_ul]:list-disc [&_ul]:pl-5 [&_li]:marker:text-ink-400"
].join(" ");

/** The jump list: each app's review on this page. */
const reviewLinks = [["AnimalDex", "#animaldex"], ["iNaturalist", "#inaturalist"], ["Seek", "#seek"], ["Merlin Bird ID", "#merlin"], ["Google Lens", "#google-lens"], ["PictureThis", "#picturethis"]];

/** Seven related guides, in the order of the words; three are on this page. */
const relatedHrefs = ["/identify-birds", "/wildlife-discovery-app", "/learn-from-animals", "/animal-identifier-app", "#inaturalist", "#seek", "#merlin"];

/** Where the claims were checked, in the order of the words. */
const sourceHrefs = [
    "https://www.inaturalist.org/pages/community",
    "https://help.inaturalist.org/en/support/solutions/articles/151000169914-what-is-the-difference-between-inaturalist-and-seek-by-inaturalist-",
    "https://merlin.allaboutbirds.org/",
    "https://lens.google/intl/en-GB/howlensworks/",
    "https://www.picturethisai.com/"
];

function staticManagedHtml(html: string) {
    return html.replace(/<script\b[\s\S]*?<\/script>/gi, "");
}

function isManagedWorkflowSection(section: {title?: string; html?: string}) {
    const html = section.html ?? "";
    return section.title === "The workflow, not just the pitch"
        || html.includes("animaldex-workflow")
        || html.includes("Inside the app")
        || html.includes("Five product surfaces");
}

function isManagedQuickAnswerSection(section: {title?: string; html?: string}) {
    const html = section.html ?? "";
    return section.title === "Five excellent apps. Five different jobs."
        || html.includes('id="quick-answer"')
        || html.includes("quick-answer-card");
}

function sectionByTitle(sections: Array<{title?: string; html?: string}> | undefined, title: string) {
    return sections?.find((section) => section.title === title);
}

function imageDisplayStyle(image: {displayHeight?: number}) {
    return image.displayHeight ? {height: `${image.displayHeight}px`} : undefined;
}

type ManagedDisplayImage = NonNullable<Awaited<ReturnType<typeof getManagedPage>>>["featuredImage"] & {displayHeight?: number};

function featuredFigureStyle(image: ManagedDisplayImage) {
    if (!image.displayHeight || !image.width || !image.height) return undefined;
    return {
        maxWidth: `${Math.round(image.displayHeight * image.width / image.height)}px`
    };
}

/** What each app costs. */
function CostTable({headers, rows}: {headers: string[]; rows: string[][]}) {
    return (
        <table className="w-full table-fixed border-collapse text-left text-sm leading-5 md:text-[0.9375rem] md:leading-6 [&_:is(th,td)]:py-3 [&_:is(th,td)]:pr-3 [&_:is(th,td)]:align-top [&_th]:font-semibold [&_th]:text-white [&_tr>:first-child]:w-[28%] [&_tr]:border-b [&_tr]:border-white/10">
            <thead><tr>{headers.map((header) => <th key={header} scope="col">{header}</th>)}</tr></thead>
            <tbody>{rows.map(([app, ...cells]) => <tr key={app}><th scope="row">{app}</th>{cells.map((cell, index) => <td key={index}>{cell}</td>)}</tr>)}</tbody>
        </table>
    );
}

export default async function BestAnimalIdentificationAppPage({params}: {params: {locale: string}}) {
    await loadArkWeek();
    const words = answersWords((await loadLocaleMessages(params.locale)).pageAnswers);
    const wordMap: Record<string, string> = words;
    const quickPicks = quickPicksFrom(words);
    const appReviews = appReviewsFrom(words);
    const screenshots = screenshotsFrom(words);
    const featureDeepDives = featureDeepDivesFrom(words);
    const faq = faqFrom(words);
    const managed = await getManagedPage("best-animal-identification-app");
    const managedQuickAnswer = managed?.sections.find(isManagedQuickAnswerSection);
    const managedWorkflow = managed?.sections.find(isManagedWorkflowSection);
    const managedSections = managed?.sections;
    const managedHeaderHtml = managed?.headerHtml;
    const managedComparison = sectionByTitle(managedSections, "Compare features at a glance");
    const managedReviews = sectionByTitle(managedSections, "Where each app wins—and where it doesn’t");
    const managedChooser = sectionByTitle(managedSections, "Which app is right for you?");
    const managedWhyDifferent = sectionByTitle(managedSections, "Why AnimalDex is different");
    const managedDeepDives = sectionByTitle(managedSections, "Six differences that actually matter");
    const managedTrust = sectionByTitle(managedSections, "How to use AI identification responsibly");
    const managedFaq = sectionByTitle(managedSections, "Animal identification app FAQ");
    const managedRelated = sectionByTitle(managedSections, "Related guides");
    const answerEntry = getAnswerPage("best-animal-identification-app");
    // A real managed image (with its optional display height) wins; otherwise the guide's own photo.
    const managedImage = managed?.featuredImage;
    const visibleFeaturedImage: ManagedDisplayImage | null = isRealAnswerImage(managedImage)
        ? managedImage as ManagedDisplayImage
        : answerEntry?.featuredImage ?? null;
    const pageUrl = getAbsoluteUrl(params.locale, "/best-animal-identification-app");
    const structuredData = [
        {
            "@context": "https://schema.org",
            "@type": "Article",
            headline: words.bestSchemaHeadline,
            description: words.bestSchemaDescription,
            dateModified: "2026-12-25",
            inLanguage: params.locale,
            url: pageUrl,
            ...(visibleFeaturedImage ? {image: getAbsoluteAssetUrl(visibleFeaturedImage.src)} : {}),
            author: {"@type": "Organization", name: "AnimalDex"},
            publisher: {"@type": "Organization", name: "AnimalDex"}
        },
        {
            "@context": "https://schema.org",
            "@type": "FAQPage",
            // The FAQ markup says what the page shows: the managed (English) FAQ when there is one.
            mainEntity: (managedFaq?.html ? faqFrom(ANSWERS_WORDS_EN) : faq).map(({question, answer}) => ({
                "@type": "Question",
                name: question,
                acceptedAnswer: {"@type": "Answer", text: answer}
            }))
        }
    ];

    const photo = visibleFeaturedImage ? (
        <figure style={featuredFigureStyle(visibleFeaturedImage)}>
            <img src={visibleFeaturedImage.src} alt={visibleFeaturedImage.alt} width={visibleFeaturedImage.width} height={visibleFeaturedImage.height} style={imageDisplayStyle(visibleFeaturedImage)} className={`${visibleFeaturedImage.displayHeight ? "" : "aspect-video md:aspect-[3/2]"} h-auto w-full rounded-control object-cover`} />
            {visibleFeaturedImage.caption ? <figcaption className="label-sm mt-2">{visibleFeaturedImage.caption}</figcaption> : null}
        </figure>
    ) : null;

    return (
        <article className="page flex flex-col gap-12 md:gap-16">
            {managedSections?.length ? <ManagedSectionInteractions /> : null}
            <script type="application/ld+json" dangerouslySetInnerHTML={{__html: JSON.stringify(structuredData)}} />
            {managedHeaderHtml ? <><div dangerouslySetInnerHTML={{__html: staticManagedHtml(managedHeaderHtml)}} />{photo}</> : (
                <div className="grid items-start gap-x-12 gap-y-6 md:grid-cols-2">
                    <div>
                        <header className="page-head"><h1>{words.bestH1} {words.bestH1Year}</h1><p>{words.bestLead}</p></header>
                        <nav aria-label={words.bestQuickComparison} className="mt-5">
                            <p className="label">{words.bestQuickComparison}</p>
                            <ul className="mt-2 flex flex-wrap gap-2">{reviewLinks.map(([app, href]) => <li key={href}><a href={href} className="chip chip-link">{app}</a></li>)}</ul>
                        </nav>
                    </div>
                    {photo}
                </div>
            )}

            {managedQuickAnswer?.html ? <div dangerouslySetInnerHTML={{__html: staticManagedHtml(managedQuickAnswer.html)}} /> : (
                <section aria-labelledby="quick-answer" className="max-w-3xl">
                    <h2 id="quick-answer" className="part-title scroll-mt-24">{words.bestQuickTitle}</h2>
                    <ul className="rows mt-5 [&>li]:py-4 [&_h3]:font-sans [&_h3]:text-lg [&_h3]:font-semibold [&_h3]:text-white [&_h3+p]:text-ink-200">
                        {quickPicks.map((pick) => <li key={pick.app}><p className="label-sm">{pick.label}</p><h3>{pick.app}</h3><p>{pick.note}</p></li>)}
                    </ul>
                </section>
            )}

            {managedComparison?.html ? <div dangerouslySetInnerHTML={{__html: staticManagedHtml(managedComparison.html)}} /> : (
                <section>
                    <h2 className="part-title">{words.bestCompareTitle}</h2>
                    <p className="part-intro">{words.bestCompareLead}</p>
                    <AppComparisonTable words={words} />
                    <p className="label-sm mt-3 max-w-[44rem]">{words.bestCompareNote}</p>
                </section>
            )}

            {managedReviews?.html ? <div dangerouslySetInnerHTML={{__html: staticManagedHtml(managedReviews.html)}} /> : (
                <section>
                    <h2 className="part-title">{words.bestReviewsTitle}</h2>
                    <div className={foldsLook}>
                        {appReviews.map((app) => (
                            <details id={app.id} key={app.id} className="fold">
                                <summary><div><h3>{app.name}</h3><p>{app.verdict}</p></div></summary>
                                <div className="grid gap-x-8 gap-y-5 sm:grid-cols-2">
                                    <div><h4>{words.bestBestIf}</h4><p>{app.best}</p></div>
                                    <div><h4>{words.bestNotIdealIf}</h4><p>{app.notIdeal}</p></div>
                                    <div><h4>{words.bestStrengths}</h4><ul>{app.strengths.map((item, index) => <li key={index}>{item}</li>)}</ul></div>
                                    <div><h4>{words.bestWeaknesses}</h4><ul>{app.weaknesses.map((item, index) => <li key={index}>{item}</li>)}</ul></div>
                                </div>
                            </details>
                        ))}
                    </div>
                </section>
            )}

            {managedChooser?.html ? <div dangerouslySetInnerHTML={{__html: staticManagedHtml(managedChooser.html)}} /> : <AppChooser words={words} />}

            {managedWhyDifferent?.html ? <div dangerouslySetInnerHTML={{__html: staticManagedHtml(managedWhyDifferent.html)}} /> : (
                <section className="max-w-[44rem]">
                    <h2 className="part-title">{words.bestWhyTitle}</h2>
                    <p className="mt-4 text-[1.0625rem] leading-8 text-ink-200">{answersParts(words.bestWhyLead).map((part, partIndex) => typeof part === "string" ? part : <strong key={partIndex} className="text-white">{part.token === "whatIsThis" ? words.bestWhyWhatIsThis : words.bestWhyWhatCanILearn}</strong>)}</p>
                    <ol className="mt-5 flex flex-wrap gap-2">{wordList(words, "bestStep", 7).map((step, index) => <li key={index} className="chip">{`${index + 1} ${step}`}</li>)}</ol>
                    <p className="mt-5 leading-7 text-ink-300">{words.bestWhyNote}</p>
                    <StoreLinks variant="text" className="!mt-2 -ml-4 !justify-start" />
                </section>
            )}

            {managedWorkflow?.html ? <div dangerouslySetInnerHTML={{__html: staticManagedHtml(managedWorkflow.html)}} /> : (
                <section>
                    <h2 className="part-title">{words.bestWorkflowTitle}</h2>
                    <p className="part-intro">{words.bestWorkflowLead}</p>
                    <div className="tiles mt-5 [&_img]:!p-0 [&_img]:!object-cover">
                        {screenshots.map((shot, index) => (
                            <figure key={index}>
                                <Image src={shot.src} alt={shot.alt} width={480} height={480} sizes="(min-width: 768px) 16rem, 50vw" />
                                <figcaption><h3>{shot.title}</h3><p>{shot.caption}</p>{shot.credit ? <small className="label-sm mt-1 block">{shot.credit}</small> : null}</figcaption>
                            </figure>
                        ))}
                    </div>
                </section>
            )}

            {managedDeepDives?.html ? <div dangerouslySetInnerHTML={{__html: staticManagedHtml(managedDeepDives.html)}} /> : (
                <section>
                    <h2 className="part-title">{words.bestDiveTitle}</h2>
                    <p className="part-intro">{words.bestDiveLead}</p>
                    <div className={foldsLook}>
                        {featureDeepDives.map((feature) => (
                            <details id={feature.id} key={feature.id} className="fold">
                                <summary><div><h3>{feature.title}</h3><p>{feature.kicker}</p></div></summary>
                                <div className="flex flex-col gap-5">
                                    <div><h4>{words.bestDiveInAnimalDex}</h4><p>{feature.animalDex}</p></div>
                                    <div><h4>{words.bestDiveElsewhere}</h4><p>{feature.others}</p></div>
                                    {feature.table ? <CostTable {...feature.table} /> : null}
                                    <p><strong className="text-white">{words.bestDiveMatters}</strong>{feature.matters}</p>
                                </div>
                            </details>
                        ))}
                    </div>
                </section>
            )}

            {managedTrust?.html ? <div dangerouslySetInnerHTML={{__html: staticManagedHtml(managedTrust.html)}} /> : (
                <section>
                    <h2 className="part-title">{words.bestTrustTitle}</h2>
                    <div className="mt-5 grid max-w-4xl gap-x-12 gap-y-6 md:grid-cols-2 [&_h3]:font-sans [&_h3]:text-[1.0625rem] [&_h3]:font-semibold [&_h3]:text-white [&_p]:mt-1 [&_p]:leading-7 [&_p]:text-ink-200">
                        {[1, 2, 3, 4].map((number) => <div key={number}><h3>{wordMap[`bestTrust${number}Title`]}</h3><p>{wordMap[`bestTrust${number}Body`]}</p></div>)}
                    </div>
                    <aside className="box mt-6 max-w-4xl leading-7 text-ink-100"><strong>{words.bestSafetyLabel}</strong> {words.bestSafetyBody}</aside>
                </section>
            )}

            {managedFaq?.html ? <div dangerouslySetInnerHTML={{__html: staticManagedHtml(managedFaq.html)}} /> : <FaqList title={words.bestFaqTitle} items={faq} />}

            {managedRelated?.html ? <div dangerouslySetInnerHTML={{__html: staticManagedHtml(managedRelated.html)}} /> : (
                <section className="max-w-3xl">
                    <h2 className="part-title">{words.bestRelatedTitle}</h2>
                    <ul className="rows mt-5 [&_a]:text-[1.0625rem] [&_a]:font-semibold [&_a]:text-white">
                        {relatedHrefs.map((href, index) => {
                            const title = wordMap[`bestRelated${index + 1}`];
                            return <li key={href}>{href.startsWith("#") ? <a href={href} className="row">{title}</a> : <Link href={href} className="row">{title}</Link>}</li>;
                        })}
                    </ul>
                </section>
            )}

            <footer className="max-w-[44rem]">
                <h2 className="part-title-sm">{words.bestFooterTitle}</h2>
                <p className="mt-3 leading-7 text-ink-300">{words.bestFooterBody}</p>
                <ul className="mt-3 flex flex-wrap gap-x-5 [&_a]:inline-block [&_a]:py-2">{sourceHrefs.map((href, index) => <li key={href}><a href={href} target="_blank" rel="noreferrer" className="link">{wordMap[`bestFooterLink${index + 1}`]}</a></li>)}</ul>
                <p className="label-sm mt-3">{words.bestEyebrow}</p>
            </footer>
        </article>
    );
}
