/* eslint-disable @next/next/no-img-element -- the lead picture is a finished file of the right size */
import Image from "next/image";
import Link from "@/app/[locale]/_components/link";
import {generateAnswerPageMetadata} from "@/app/[locale]/(composited)/(answers)/_shared";
import {AppChooser, AppComparisonTable} from "./_app-guide-interactive";
import {getAbsoluteAssetUrl, getAbsoluteUrl} from "@/lib/site";
import {getAnswerPage, isRealAnswerImage} from "@/data/answer-pages";
import {getManagedPage} from "@/lib/admin-content";
import {contentThumb} from "@/data/content-thumbnails";
import {loadLocaleMessages} from "@/loaders/locale";
import {ANSWERS_CHOOSER_PREFIXES, ANSWERS_COMPARISON_PREFIXES, ANSWERS_WORDS_EN, answersParts, answersSubset, answersWords, wordList} from "@/lib/page-answers-words";
import ManagedSectionInteractions from "./managed-section-interactions";

export const revalidate = 86400;

export function generateStaticParams() {
    return [{locale: "en"}, {locale: "id"}];
}

export async function generateMetadata({params}: {params: {locale: string}}) {
    return generateAnswerPageMetadata("best-animal-identification-app", params.locale);
}

/** The five quick picks: the app and its colour here, the label and the note from the words. */
const quickPickAccents = [
    {app: "AnimalDex", accent: "text-primary-200"},
    {app: "iNaturalist", accent: "text-sky-300"},
    {app: "Seek", accent: "text-amber-300"},
    {app: "Merlin Bird ID", accent: "text-rose-300"},
    {app: "Google Lens", accent: "text-violet-300"}
];

function quickPicksFrom(words: Record<string, string>) {
    return quickPickAccents.map(({app, accent}, index) => ({label: words[`bestPick${index + 1}Label`], app, note: words[`bestPick${index + 1}Note`], accent}));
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

function screenshotsFrom(words: Record<string, string>) {
    return [
        ...screenshotThumbs.map((thumb, index) => ({title: words[`bestShot${index + 1}Title`], ...contentThumb(thumb), caption: words[`bestShot${index + 1}Caption`]})),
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

function faqFrom(words: Record<string, string>): Array<[string, string]> {
    return Array.from({length: 16}, (_, index) => [words[`bestFaq${index + 1}Q`], words[`bestFaq${index + 1}A`]]);
}

/*
 * What the parts of each list look like, said once on the list. Written out per part, the same few class names were a
 * quarter of this page, twice over (the page is sent as HTML and again for the script).
 */
const quickPicksLook = [
    "divide-y divide-line-300",
    "[&>div]:grid [&>div]:gap-2 [&>div]:px-6 [&>div]:py-6 md:[&>div]:grid-cols-[2.2rem_18rem_1fr] md:[&>div]:items-center md:[&>div]:px-10",
    "[&_span]:font-display [&_span]:text-2xl [&_span]:font-bold [&_span]:text-ink-400",
    "[&>div>div>p]:text-xs [&>div>div>p]:font-black [&>div>div>p]:uppercase [&>div>div>p]:tracking-[0.14em]",
    "[&_h3]:mt-1 [&_h3]:text-2xl [&_h3]:font-bold [&_h3]:text-white",
    "[&_div+p]:text-base [&_div+p]:leading-7 [&_div+p]:text-ink-200"
].join(" ");

const reviewsLook = [
    "grid gap-x-6 gap-y-8 md:grid-cols-2",
    "[&>article]:scroll-mt-24 [&>article]:border-t [&>article]:border-line-300 [&>article]:pt-6",
    "[&_small]:block [&_small]:text-xs [&_small]:font-bold [&_small]:uppercase [&_small]:tracking-[0.16em] [&_small]:text-ink-400",
    "[&_h3]:mt-1 [&_h3]:font-display [&_h3]:text-3xl [&_h3]:font-bold [&_h3]:text-white md:[&_h3]:text-4xl",
    "[&_h3+p]:mt-2 [&_h3+p]:font-semibold [&_h3+p]:text-primary-200",
    "[&>article>div]:mt-6 [&>article>div]:grid [&>article>div]:gap-4 sm:[&>article>div]:grid-cols-2",
    "[&>article>div+div]:gap-5 [&>article>div+div]:border-t [&>article>div+div]:border-line-300/70 [&>article>div+div]:pt-5",
    // First box: who it is for and who it is not for. Second box: strengths and weaknesses.
    "[&_h4]:text-xs [&_h4]:font-black [&_h4]:uppercase [&_h4]:tracking-[0.14em] [&_h4]:text-emerald-300 [&_div+div>h4]:text-rose-300",
    "[&_h4+p]:mt-2 [&_h4+p]:text-sm [&_h4+p]:leading-6 [&_h4+p]:text-ink-200",
    "[&>article>div+div_h4]:text-base [&>article>div+div_h4]:font-bold [&>article>div+div_h4]:normal-case [&>article>div+div_h4]:tracking-normal [&>article>div+div_h4]:!text-white",
    "[&_ul]:mt-2 [&_ul]:space-y-2 [&_ul]:text-sm [&_ul]:leading-6 [&_ul]:text-ink-200 [&_li]:flex [&_li]:gap-2",
    "[&_li::before]:text-emerald-300 [&_li::before]:content-['+'] [&_div+div>ul>li::before]:text-rose-300 [&_div+div>ul>li::before]:content-['−']"
].join(" ");

const stepsLook = [
    "grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-2 xl:grid-cols-4",
    "[&>div]:relative [&>div]:border [&>div]:border-line-300 [&>div]:bg-surface-900/70 [&>div]:p-5",
    "[&>div:last-child]:border-primary-400/50 [&>div:last-child]:bg-primary-500/20",
    "[&_span]:text-xs [&_span]:font-black [&_span]:text-primary-400",
    "[&_p]:mt-5 [&_p]:font-display [&_p]:text-xl [&_p]:font-bold [&_p]:text-white",
    "[&_i]:absolute [&_i]:-bottom-3 [&_i]:left-1/2 [&_i]:z-10 [&_i]:not-italic [&_i]:text-primary-400"
].join(" ");

const screenshotsLook = [
    "grid gap-5 md:grid-cols-2 xl:grid-cols-5",
    "[&>figure]:overflow-hidden [&>figure]:border [&>figure]:border-line-300 [&>figure]:bg-surface-900 md:[&>figure:first-child]:col-span-2 xl:[&>figure:first-child]:col-span-1",
    "[&_figure>div]:relative [&_figure>div]:aspect-[9/14] [&_figure>div]:overflow-hidden [&_figure>div]:bg-gradient-to-b [&_figure>div]:from-surface-800 [&_figure>div]:to-canvas-950",
    "[&_figcaption]:border-t [&_figcaption]:border-line-300 [&_figcaption]:p-5",
    "[&_h3]:font-bold [&_h3]:text-white [&_p]:mt-1 [&_p]:text-sm [&_p]:leading-6 [&_p]:text-ink-300"
].join(" ");

const deepDivesLook = [
    "space-y-4",
    "[&>article]:scroll-mt-24 [&>article]:overflow-hidden [&>article]:border [&>article]:border-line-300 [&>article]:bg-surface-900/60",
    "[&_header]:border-b [&_header]:border-line-300 [&_header]:px-6 [&_header]:py-6 md:[&_header]:px-9",
    "[&_header>p]:text-xs [&_header>p]:font-black [&_header>p]:uppercase [&_header>p]:tracking-[0.16em] [&_header>p]:text-emerald-300",
    "[&_h3]:mt-2 [&_h3]:font-display [&_h3]:text-2xl [&_h3]:font-bold [&_h3]:text-white md:[&_h3]:text-4xl",
    "[&_header+div]:grid [&_header+div]:gap-6 [&_header+div]:px-6 [&_header+div]:py-7 md:[&_header+div]:grid-cols-2 md:[&_header+div]:px-9",
    "[&_h4]:text-xs [&_h4]:font-black [&_h4]:uppercase [&_h4]:tracking-[0.14em] [&_h4]:text-primary-200 [&_div+div>h4]:text-ink-300",
    "[&_h4+p]:mt-3 [&_h4+p]:text-base [&_h4+p]:leading-7 [&_h4+p]:text-ink-200",
    "[&_footer]:border-t [&_footer]:border-line-300 [&_footer]:bg-canvas-950/40 [&_footer]:px-6 [&_footer]:py-5 [&_footer]:text-sm [&_footer]:leading-6 [&_footer]:text-ink-300 md:[&_footer]:px-9 [&_strong]:text-white"
].join(" ");

/** What each app costs: one table, drawn as a card per app on a phone (each cell then says its column's name). */
const costTableLook = [
    "block w-full border-collapse text-left md:table md:min-w-[46rem] md:text-sm",
    "[&>thead]:hidden md:[&>thead]:table-header-group [&>tbody]:grid [&>tbody]:gap-2 md:[&>tbody]:table-row-group",
    "[&>thead>tr]:border-b [&>thead>tr]:border-line-300 [&>thead>tr]:bg-surface-800/80",
    "[&>thead_th]:px-4 [&>thead_th]:py-3 [&>thead_th]:text-xs [&>thead_th]:font-black [&>thead_th]:uppercase [&>thead_th]:tracking-[0.08em] [&>thead_th]:text-ink-200",
    "[&>tbody>tr]:block [&>tbody>tr]:border [&>tbody>tr]:border-line-300 [&>tbody>tr]:bg-surface-900/60 [&>tbody>tr]:p-4",
    "[&>tbody>tr:first-child]:border-primary-400/40 [&>tbody>tr:first-child]:bg-primary-500/10",
    "md:[&>tbody>tr]:table-row md:[&>tbody>tr]:border-0 md:[&>tbody>tr]:border-b md:[&>tbody>tr]:border-line-300/60 md:[&>tbody>tr]:bg-transparent md:[&>tbody>tr:first-child]:border-line-300/60 md:[&>tbody>tr:first-child]:bg-primary-500/[0.045] md:[&>tbody>tr:last-child]:border-0",
    "[&>tbody_th]:block [&>tbody_th]:p-0 [&>tbody_th]:font-bold [&>tbody_th]:text-white md:[&>tbody_th]:table-cell md:[&>tbody_th]:px-4 md:[&>tbody_th]:py-3 md:[&>tbody_th]:align-top md:[&>tbody_th]:leading-6",
    "[&_td]:mt-2 [&_td]:block [&_td]:p-0 [&_td]:text-sm [&_td]:leading-6 [&_td]:text-ink-200 md:[&_td]:table-cell md:[&_td]:px-4 md:[&_td]:py-3 md:[&_td]:align-top md:[&_td]:leading-6",
    "[&_td::before]:block [&_td::before]:text-xs [&_td::before]:font-black [&_td::before]:uppercase [&_td::before]:leading-6 [&_td::before]:tracking-[0.1em] [&_td::before]:text-ink-400 [&_td::before]:content-[attr(data-column)] md:[&_td::before]:hidden"
].join(" ");

const trustLook = [
    "grid gap-5 md:grid-cols-2 xl:grid-cols-4",
    "[&>article]:border-l-2 [&>article]:border-sky-400/50 [&>article]:bg-gradient-to-r [&>article]:from-sky-500/10 [&>article]:to-transparent [&>article]:p-5",
    "[&_span]:text-xs [&_span]:font-black [&_span]:text-sky-300",
    "[&_h3]:mt-3 [&_h3]:text-xl [&_h3]:font-bold [&_h3]:text-white",
    "[&_p]:mt-3 [&_p]:text-sm [&_p]:leading-6 [&_p]:text-ink-200"
].join(" ");

const faqLook = [
    "divide-y divide-line-300 border border-line-300 bg-surface-900/60 px-5 md:px-8 [&>details]:py-5",
    "[&_summary]:flex [&_summary]:cursor-pointer [&_summary]:list-none [&_summary]:items-center [&_summary]:justify-between [&_summary]:gap-5 [&_summary]:font-semibold [&_summary]:text-white",
    "[&_summary::after]:text-primary-400 [&_summary::after]:transition [&_summary::after]:content-['+'] [&_details[open]>summary::after]:rotate-45",
    "[&_p]:mt-3 [&_p]:max-w-3xl [&_p]:text-base [&_p]:leading-7 [&_p]:text-ink-200"
].join(" ");

const relatedLook = [
    "grid gap-3 md:grid-cols-2 lg:grid-cols-4",
    "[&>a]:rounded-2xl [&>a]:border [&>a]:border-line-300 [&>a]:bg-surface-900/60 [&>a]:p-5 [&>a]:transition [&>a:hover]:border-primary-500/50",
    "[&_span]:text-xs [&_span]:font-black [&_span]:text-ink-400 [&_h3]:mt-3 [&_h3]:font-bold [&_h3]:text-white"
].join(" ");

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

/** The first row is ours, and stands out. */
function CostTable({headers, rows}: {headers: string[]; rows: string[][]}) {
    return (
        <div className="border-t border-line-300 px-6 pb-7 pt-6 md:px-9">
            <div className="md:overflow-x-auto md:border md:border-line-300">
                <table className={costTableLook}>
                    <thead><tr>{headers.map((header) => <th key={header} scope="col">{header}</th>)}</tr></thead>
                    <tbody>{rows.map(([app, ...cells]) => <tr key={app}><th scope="row">{app}</th>{cells.map((cell, index) => <td key={index} data-column={headers[index + 1]}>{cell}</td>)}</tr>)}</tbody>
                </table>
            </div>
        </div>
    );
}

export default async function BestAnimalIdentificationAppPage({params}: {params: {locale: string}}) {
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
            mainEntity: (managedFaq?.html ? faqFrom(ANSWERS_WORDS_EN) : faq).map(([question, answer]) => ({
                "@type": "Question",
                name: question,
                acceptedAnswer: {"@type": "Answer", text: answer}
            }))
        }
    ];

    return (
        <article className="mx-auto flex w-full max-w-[92rem] flex-col gap-16 px-4 py-12 md:px-8 md:py-20 lg:gap-24">
            {managedSections?.length ? <ManagedSectionInteractions /> : null}
            <script type="application/ld+json" dangerouslySetInnerHTML={{__html: JSON.stringify(structuredData)}} />
            {managedHeaderHtml ? <div dangerouslySetInnerHTML={{__html: staticManagedHtml(managedHeaderHtml)}} /> : <header className="relative -mx-4 overflow-hidden border-b border-line-300 px-4 pb-12 pt-8 md:-mx-8 md:px-8 md:pb-16 md:pt-14">
                <div className="pointer-events-none absolute left-1/2 top-0 h-96 w-96 -translate-x-1/2 rounded-full bg-primary-500/10 blur-3xl" />
                <div className="relative mx-auto max-w-5xl text-center"><p className="text-xs font-black uppercase tracking-[0.24em] text-primary-200">{words.bestEyebrow}</p><h1 className="mt-5 font-display text-5xl font-bold leading-[0.95] text-white md:text-7xl lg:text-8xl">{words.bestH1} <span className="text-primary-400">{words.bestH1Year}</span></h1><p className="mx-auto mt-7 max-w-3xl text-lg leading-8 text-ink-200 md:text-2xl md:leading-9">{words.bestLead}</p></div>
                <div className="relative mt-10"><p className="mb-3 text-center text-xs font-black uppercase tracking-[0.18em] text-ink-300">{words.bestQuickComparison}</p><div className="mx-auto flex max-w-5xl gap-2 overflow-x-auto pb-2 text-sm font-semibold text-white md:justify-center [&>a]:whitespace-nowrap [&>a]:rounded-full [&>a]:border [&>a]:border-line-300 [&>a]:bg-surface-900/70 [&>a]:px-4 [&>a]:py-2.5 [&>a]:transition [&>a:hover]:border-primary-500/50">{["AnimalDex", "iNaturalist", "Seek", "Merlin Bird ID", "Google Lens", "PictureThis"].map((app) => <a key={app} href={`#${app.toLowerCase().replace(/\s+/g, "-").replace("-bird-id", "")}`}>{app}</a>)}</div></div>
            </header>}

            {visibleFeaturedImage ? <figure style={featuredFigureStyle(visibleFeaturedImage)} className="mx-auto w-full overflow-hidden  border border-line-300 bg-surface-900 shadow-2xl"><img src={visibleFeaturedImage.src} alt={visibleFeaturedImage.alt} width={visibleFeaturedImage.width} height={visibleFeaturedImage.height} style={imageDisplayStyle(visibleFeaturedImage)} className={`${visibleFeaturedImage.displayHeight ? "" : "aspect-video"} h-auto w-full object-cover`} />{visibleFeaturedImage.caption ? <figcaption className="border-t border-line-300 px-5 py-3 text-sm text-ink-400">{visibleFeaturedImage.caption}</figcaption> : null}</figure> : null}

            {managedQuickAnswer?.html ? <div dangerouslySetInnerHTML={{__html: staticManagedHtml(managedQuickAnswer.html)}} /> : <section aria-labelledby="quick-answer" className="overflow-hidden  border border-line-300 bg-surface-900/70 shadow-2xl"><div className="border-b border-line-300 bg-gradient-to-r from-primary-500/20 to-transparent px-6 py-6 md:px-10"><p className="text-xs font-black uppercase tracking-[0.2em] text-primary-200">{words.bestQuickEyebrow}</p><h2 id="quick-answer" className="mt-1 font-display text-3xl font-bold text-white md:text-5xl">{words.bestQuickTitle}</h2></div><div className={quickPicksLook}>{quickPicks.map((pick, index) => <div key={index}><span>{`0${index + 1}`}</span><div><p className={pick.accent}>{pick.label}</p><h3>{pick.app}</h3></div><p>{pick.note}</p></div>)}</div></section>}

            {managedComparison?.html ? <div dangerouslySetInnerHTML={{__html: staticManagedHtml(managedComparison.html)}} /> : <section className="space-y-7"><div className="max-w-3xl"><p className="text-xs font-black uppercase tracking-[0.2em] text-primary-200">{words.bestCompareEyebrow}</p><h2 className="mt-2 font-display text-4xl font-bold text-white md:text-6xl">{words.bestCompareTitle}</h2><p className="mt-4 text-lg leading-8 text-ink-200">{words.bestCompareLead}</p></div><AppComparisonTable words={answersSubset(words, ANSWERS_COMPARISON_PREFIXES)} /><p className="max-w-4xl text-sm leading-6 text-ink-400">{words.bestCompareNote}</p></section>}

            {managedReviews?.html ? <div dangerouslySetInnerHTML={{__html: staticManagedHtml(managedReviews.html)}} /> : <section className="space-y-8"><div className="max-w-3xl"><p className="text-xs font-black uppercase tracking-[0.2em] text-amber-300">{words.bestReviewsEyebrow}</p><h2 className="mt-2 font-display text-4xl font-bold text-white md:text-6xl">{words.bestReviewsTitle}</h2></div><div className={reviewsLook}>{appReviews.map((app, index) => (
                <article id={app.id} key={app.id}>
                    <small>{`0${index + 1}`}</small>
                    <h3>{app.name}</h3>
                    <p>{app.verdict}</p>
                    <div>
                        <div><h4>{words.bestBestIf}</h4><p>{app.best}</p></div>
                        <div><h4>{words.bestNotIdealIf}</h4><p>{app.notIdeal}</p></div>
                    </div>
                    <div>
                        <div><h4>{words.bestStrengths}</h4><ul>{app.strengths.map((item, itemIndex) => <li key={itemIndex}>{item}</li>)}</ul></div>
                        <div><h4>{words.bestWeaknesses}</h4><ul>{app.weaknesses.map((item, itemIndex) => <li key={itemIndex}>{item}</li>)}</ul></div>
                    </div>
                </article>
            ))}</div></section>}

            {managedChooser?.html ? <div dangerouslySetInnerHTML={{__html: staticManagedHtml(managedChooser.html)}} /> : <AppChooser words={answersSubset(words, ANSWERS_CHOOSER_PREFIXES)} />}

            {managedWhyDifferent?.html ? <div dangerouslySetInnerHTML={{__html: staticManagedHtml(managedWhyDifferent.html)}} /> : <section className="grid gap-10 border-y border-line-300 py-12 lg:grid-cols-[0.75fr_1.25fr] lg:items-center"><div><p className="text-xs font-black uppercase tracking-[0.2em] text-primary-200">{words.bestWhyEyebrow}</p><h2 className="mt-2 font-display text-4xl font-bold text-white md:text-6xl">{words.bestWhyTitle}</h2><p className="mt-5 text-lg leading-8 text-ink-200">{answersParts(words.bestWhyLead).map((part, partIndex) => typeof part === "string" ? part : <strong key={partIndex} className="text-white">{part.token === "whatIsThis" ? words.bestWhyWhatIsThis : words.bestWhyWhatCanILearn}</strong>)}</p><p className="mt-4 text-sm leading-6 text-ink-400">{words.bestWhyNote}</p></div><div className={stepsLook}>{wordList(words, "bestStep", 7).map((step, index) => <div key={index}><span>{`0${index + 1}`}</span><p>{step}</p>{index < 6 ? <i aria-hidden="true">↓</i> : null}</div>)}</div></section>}

            {managedWorkflow?.html ? <div dangerouslySetInnerHTML={{__html: staticManagedHtml(managedWorkflow.html)}} /> : <section className="space-y-8"><div className="max-w-3xl"><p className="text-xs font-black uppercase tracking-[0.2em] text-violet-300">{words.bestWorkflowEyebrow}</p><h2 className="mt-2 font-display text-4xl font-bold text-white md:text-6xl">{words.bestWorkflowTitle}</h2><p className="mt-4 text-lg text-ink-200">{words.bestWorkflowLead}</p></div><div className={screenshotsLook}>{screenshots.map((shot, index) => <figure key={index}><div><Image src={shot.src} alt={shot.alt} fill sizes="(min-width: 1280px) 18vw, (min-width: 768px) 45vw, 100vw" className="object-contain p-3" /></div><figcaption><h3>{shot.title}</h3><p>{shot.caption}</p></figcaption></figure>)}</div></section>}

            {managedDeepDives?.html ? <div dangerouslySetInnerHTML={{__html: staticManagedHtml(managedDeepDives.html)}} /> : <section className="space-y-8"><div className="max-w-3xl"><p className="text-xs font-black uppercase tracking-[0.2em] text-emerald-300">{words.bestDiveEyebrow}</p><h2 className="mt-2 font-display text-4xl font-bold text-white md:text-6xl">{words.bestDiveTitle}</h2><p className="mt-4 text-lg leading-8 text-ink-200">{words.bestDiveLead}</p></div><div className={deepDivesLook}>{featureDeepDives.map((feature, index) => (
                <article id={feature.id} key={feature.id}>
                    <header><p>{`0${index + 1} · ${feature.kicker}`}</p><h3>{feature.title}</h3></header>
                    <div>
                        <div><h4>{words.bestDiveInAnimalDex}</h4><p>{feature.animalDex}</p></div>
                        <div><h4>{words.bestDiveElsewhere}</h4><p>{feature.others}</p></div>
                    </div>
                    {feature.table ? <CostTable {...feature.table} /> : null}
                    <footer><strong>{words.bestDiveMatters}</strong>{feature.matters}</footer>
                </article>
            ))}</div></section>}

            {managedTrust?.html ? <div dangerouslySetInnerHTML={{__html: staticManagedHtml(managedTrust.html)}} /> : <section className="space-y-8"><div className="max-w-3xl"><p className="text-xs font-black uppercase tracking-[0.2em] text-sky-300">{words.bestTrustEyebrow}</p><h2 className="mt-2 font-display text-4xl font-bold text-white md:text-6xl">{words.bestTrustTitle}</h2></div><div className={trustLook}>{[1, 2, 3, 4].map((number) => <article key={number}><span>{`0${number}`}</span><h3>{wordMap[`bestTrust${number}Title`]}</h3><p>{wordMap[`bestTrust${number}Body`]}</p></article>)}</div><aside className="  border border-amber-400/25 bg-amber-500/10 p-5 text-sm leading-6 text-amber-100"><strong>{words.bestSafetyLabel}</strong> {words.bestSafetyBody}</aside></section>}

            {managedFaq?.html ? <div dangerouslySetInnerHTML={{__html: staticManagedHtml(managedFaq.html)}} /> : <section className="grid gap-8 lg:grid-cols-[0.55fr_1.45fr]"><div><p className="text-xs font-black uppercase tracking-[0.2em] text-primary-200">{words.bestFaqEyebrow}</p><h2 className="mt-2 font-display text-4xl font-bold text-white md:text-5xl">{words.bestFaqTitle}</h2></div><div className={faqLook}>{faq.map(([question, answer], index) => <details key={index}><summary>{question}</summary><p>{answer}</p></details>)}</div></section>}

            {managedRelated?.html ? <div dangerouslySetInnerHTML={{__html: staticManagedHtml(managedRelated.html)}} /> : <section className="space-y-7"><div><p className="text-xs font-black uppercase tracking-[0.2em] text-primary-200">{words.bestRelatedEyebrow}</p><h2 className="mt-2 font-display text-4xl font-bold text-white md:text-5xl">{words.bestRelatedTitle}</h2></div><div className={relatedLook}>{[[words.bestRelated1, "/identify-birds"], [words.bestRelated2, "/wildlife-discovery-app"], [words.bestRelated3, "/learn-from-animals"], [words.bestRelated4, "/animal-identifier-app"], [words.bestRelated5, "#inaturalist"], [words.bestRelated6, "#seek"], [words.bestRelated7, "#merlin"]].map(([title, href], index) => href.startsWith("#") ? <a key={href} href={href}><span>{`0${index + 1}`}</span><h3>{title}</h3></a> : <Link key={href} href={href}><span>{`0${index + 1}`}</span><h3>{title}</h3></Link>)}</div></section>}

            <footer className="border-t border-line-300 pt-8"><h2 className="font-display text-2xl font-bold text-white">{words.bestFooterTitle}</h2><p className="mt-3 max-w-4xl text-sm leading-6 text-ink-300">{words.bestFooterBody}</p><div className="mt-5 flex flex-wrap gap-x-5 gap-y-2 text-sm text-primary-200"><a href="https://www.inaturalist.org/pages/community" target="_blank" rel="noreferrer">{words.bestFooterLink1}</a><a href="https://help.inaturalist.org/en/support/solutions/articles/151000169914-what-is-the-difference-between-inaturalist-and-seek-by-inaturalist-" target="_blank" rel="noreferrer">{words.bestFooterLink2}</a><a href="https://merlin.allaboutbirds.org/" target="_blank" rel="noreferrer">{words.bestFooterLink3}</a><a href="https://lens.google/intl/en-GB/howlensworks/" target="_blank" rel="noreferrer">{words.bestFooterLink4}</a><a href="https://www.picturethisai.com/" target="_blank" rel="noreferrer">{words.bestFooterLink5}</a></div></footer>
        </article>
    );
}
