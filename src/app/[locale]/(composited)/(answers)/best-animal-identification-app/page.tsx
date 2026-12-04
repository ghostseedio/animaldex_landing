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

/** The six reviewed apps: names stay, the verdict and every line come from the words (`bestReview<App>...`). */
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

const featureDeepDiveIds = ["video-analysis", "capture-grading", "stats-and-debates", "animal-tracking", "species-depth", "credits-and-limits"];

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
            dateModified: "2026-08-12",
            inLanguage: params.locale,
            url: pageUrl,
            ...(visibleFeaturedImage ? {image: getAbsoluteAssetUrl(visibleFeaturedImage.src)} : {}),
            author: {"@type": "Organization", name: "AnimalDex Editorial"},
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
            {managedHeaderHtml ? <div dangerouslySetInnerHTML={{__html: staticManagedHtml(managedHeaderHtml)}} /> : <header className="relative overflow-hidden border-b border-line-300 pb-12 pt-8 md:pb-16 md:pt-14">
                <div className="pointer-events-none absolute left-1/2 top-0 h-96 w-96 -translate-x-1/2 rounded-full bg-primary-500/10 blur-3xl" />
                <div className="relative mx-auto max-w-5xl text-center"><p className="text-xs font-black uppercase tracking-[0.24em] text-primary-200">{words.bestEyebrow}</p><h1 className="mt-5 font-display text-5xl font-bold leading-[0.95] text-white md:text-7xl lg:text-8xl">{words.bestH1} <span className="text-primary-400">{words.bestH1Year}</span></h1><p className="mx-auto mt-7 max-w-3xl text-lg leading-8 text-ink-200 md:text-2xl md:leading-9">{words.bestLead}</p></div>
                <div className="relative mt-10"><p className="mb-3 text-center text-xs font-black uppercase tracking-[0.18em] text-ink-300">{words.bestQuickComparison}</p><div className="mx-auto flex max-w-5xl gap-2 overflow-x-auto pb-2 md:justify-center">{["AnimalDex", "iNaturalist", "Seek", "Merlin Bird ID", "Google Lens", "PictureThis"].map((app) => <a key={app} href={`#${app.toLowerCase().replace(/\s+/g, "-").replace("-bird-id", "")}`} className="whitespace-nowrap rounded-full border border-line-300 bg-surface-900/70 px-4 py-2.5 text-sm font-semibold text-white transition hover:border-primary-500/50">{app}</a>)}</div></div>
            </header>}

            {visibleFeaturedImage ? <figure style={featuredFigureStyle(visibleFeaturedImage)} className="mx-auto w-full overflow-hidden  border border-line-300 bg-surface-900 shadow-2xl"><img src={visibleFeaturedImage.src} alt={visibleFeaturedImage.alt} width={visibleFeaturedImage.width} height={visibleFeaturedImage.height} style={imageDisplayStyle(visibleFeaturedImage)} className={`${visibleFeaturedImage.displayHeight ? "" : "aspect-video"} h-auto w-full object-cover`} />{visibleFeaturedImage.caption ? <figcaption className="border-t border-line-300 px-5 py-3 text-sm text-ink-400">{visibleFeaturedImage.caption}</figcaption> : null}</figure> : null}

            {managedQuickAnswer?.html ? <div dangerouslySetInnerHTML={{__html: staticManagedHtml(managedQuickAnswer.html)}} /> : <section aria-labelledby="quick-answer" className="overflow-hidden  border border-line-300 bg-surface-900/70 shadow-2xl"><div className="border-b border-line-300 bg-gradient-to-r from-primary-500/20 to-transparent px-6 py-6 md:px-10"><p className="text-xs font-black uppercase tracking-[0.2em] text-primary-200">{words.bestQuickEyebrow}</p><h2 id="quick-answer" className="mt-1 font-display text-3xl font-bold text-white md:text-5xl">{words.bestQuickTitle}</h2></div><div className="divide-y divide-line-300">{quickPicks.map((pick, index) => <div key={pick.app} className="grid gap-2 px-6 py-6 md:grid-cols-[2.2rem_18rem_1fr] md:items-center md:px-10"><span className="font-display text-2xl font-bold text-ink-400">0{index + 1}</span><div><p className={`text-xs font-black uppercase tracking-[0.14em] ${pick.accent}`}>{pick.label}</p><h3 className="mt-1 text-2xl font-bold text-white">{pick.app}</h3></div><p className="text-base leading-7 text-ink-200">{pick.note}</p></div>)}</div></section>}

            {managedComparison?.html ? <div dangerouslySetInnerHTML={{__html: staticManagedHtml(managedComparison.html)}} /> : <section className="space-y-7"><div className="max-w-3xl"><p className="text-xs font-black uppercase tracking-[0.2em] text-primary-200">{words.bestCompareEyebrow}</p><h2 className="mt-2 font-display text-4xl font-bold text-white md:text-6xl">{words.bestCompareTitle}</h2><p className="mt-4 text-lg leading-8 text-ink-200">{words.bestCompareLead}</p></div><AppComparisonTable words={answersSubset(words, ANSWERS_COMPARISON_PREFIXES)} /><p className="max-w-4xl text-sm leading-6 text-ink-400">{words.bestCompareNote}</p></section>}

            {managedReviews?.html ? <div dangerouslySetInnerHTML={{__html: staticManagedHtml(managedReviews.html)}} /> : <section className="space-y-8"><div className="max-w-3xl"><p className="text-xs font-black uppercase tracking-[0.2em] text-amber-300">{words.bestReviewsEyebrow}</p><h2 className="mt-2 font-display text-4xl font-bold text-white md:text-6xl">{words.bestReviewsTitle}</h2></div><div className="grid gap-x-6 gap-y-8 md:grid-cols-2">{appReviews.map((app, index) => <article id={app.id} key={app.name} className="scroll-mt-24 border-t border-line-300 pt-6"><div className="flex items-start justify-between gap-4"><div><p className="text-xs font-bold uppercase tracking-[0.16em] text-ink-400">0{index + 1}</p><h3 className="mt-1 font-display text-3xl font-bold text-white md:text-4xl">{app.name}</h3><p className="mt-2 font-semibold text-primary-200">{app.verdict}</p></div><span className="rounded-full border border-line-300 px-3 py-1 text-xs text-ink-300">{words.bestReviewed}</span></div><div className="mt-6 grid gap-4 sm:grid-cols-2"><div><h4 className="text-xs font-black uppercase tracking-[0.14em] text-emerald-300">{words.bestBestIf}</h4><p className="mt-2 text-sm leading-6 text-ink-200">{app.best}</p></div><div><h4 className="text-xs font-black uppercase tracking-[0.14em] text-rose-300">{words.bestNotIdealIf}</h4><p className="mt-2 text-sm leading-6 text-ink-200">{app.notIdeal}</p></div></div><div className="mt-6 grid gap-5 border-t border-line-300/70 pt-5 sm:grid-cols-2"><div><h4 className="font-bold text-white">{words.bestStrengths}</h4><ul className="mt-2 space-y-2 text-sm leading-6 text-ink-200">{app.strengths.map((item) => <li key={item} className="flex gap-2"><span className="text-emerald-300">+</span>{item}</li>)}</ul></div><div><h4 className="font-bold text-white">{words.bestWeaknesses}</h4><ul className="mt-2 space-y-2 text-sm leading-6 text-ink-200">{app.weaknesses.map((item) => <li key={item} className="flex gap-2"><span className="text-rose-300">−</span>{item}</li>)}</ul></div></div></article>)}</div></section>}

            {managedChooser?.html ? <div dangerouslySetInnerHTML={{__html: staticManagedHtml(managedChooser.html)}} /> : <AppChooser words={answersSubset(words, ANSWERS_CHOOSER_PREFIXES)} />}

            {managedWhyDifferent?.html ? <div dangerouslySetInnerHTML={{__html: staticManagedHtml(managedWhyDifferent.html)}} /> : <section className="grid gap-10 border-y border-line-300 py-12 lg:grid-cols-[0.75fr_1.25fr] lg:items-center"><div><p className="text-xs font-black uppercase tracking-[0.2em] text-primary-200">{words.bestWhyEyebrow}</p><h2 className="mt-2 font-display text-4xl font-bold text-white md:text-6xl">{words.bestWhyTitle}</h2><p className="mt-5 text-lg leading-8 text-ink-200">{answersParts(words.bestWhyLead).map((part, partIndex) => typeof part === "string" ? part : <strong key={partIndex} className="text-white">{part.token === "whatIsThis" ? words.bestWhyWhatIsThis : words.bestWhyWhatCanILearn}</strong>)}</p><p className="mt-4 text-sm leading-6 text-ink-400">{words.bestWhyNote}</p></div><div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-2 xl:grid-cols-4">{wordList(words, "bestStep", 7).map((step, index) => <div key={step} className={`relative  border p-5 ${index === 6 ? "border-primary-400/50 bg-primary-500/20" : "border-line-300 bg-surface-900/70"}`}><span className="text-xs font-black text-primary-400">0{index + 1}</span><p className="mt-5 font-display text-xl font-bold text-white">{step}</p>{index < 6 ? <span className="absolute -bottom-3 left-1/2 z-10 text-primary-400">↓</span> : null}</div>)}</div></section>}

            {managedWorkflow?.html ? <div dangerouslySetInnerHTML={{__html: staticManagedHtml(managedWorkflow.html)}} /> : <section className="space-y-8"><div className="max-w-3xl"><p className="text-xs font-black uppercase tracking-[0.2em] text-violet-300">{words.bestWorkflowEyebrow}</p><h2 className="mt-2 font-display text-4xl font-bold text-white md:text-6xl">{words.bestWorkflowTitle}</h2><p className="mt-4 text-lg text-ink-200">{words.bestWorkflowLead}</p></div><div className="grid gap-5 md:grid-cols-2 xl:grid-cols-5">{screenshots.map((shot, index) => <figure key={shot.title} className={`overflow-hidden  border border-line-300 bg-surface-900 ${index === 0 ? "md:col-span-2 xl:col-span-1" : ""}`}><div className="relative aspect-[9/14] overflow-hidden bg-gradient-to-b from-surface-800 to-canvas-950"><Image src={shot.src} alt={shot.alt} fill sizes="(min-width: 1280px) 18vw, (min-width: 768px) 45vw, 100vw" className="object-contain p-3" /></div><figcaption className="border-t border-line-300 p-5"><h3 className="font-bold text-white">{shot.title}</h3><p className="mt-1 text-sm leading-6 text-ink-300">{shot.caption}</p></figcaption></figure>)}</div></section>}

            {managedDeepDives?.html ? <div dangerouslySetInnerHTML={{__html: staticManagedHtml(managedDeepDives.html)}} /> : <section className="space-y-8"><div className="max-w-3xl"><p className="text-xs font-black uppercase tracking-[0.2em] text-emerald-300">{words.bestDiveEyebrow}</p><h2 className="mt-2 font-display text-4xl font-bold text-white md:text-6xl">{words.bestDiveTitle}</h2><p className="mt-4 text-lg leading-8 text-ink-200">{words.bestDiveLead}</p></div><div className="space-y-4">{featureDeepDives.map((feature, index) => <article id={feature.id} key={feature.id} className="scroll-mt-24 overflow-hidden  border border-line-300 bg-surface-900/60"><div className="border-b border-line-300 px-6 py-6 md:px-9"><p className="text-xs font-black uppercase tracking-[0.16em] text-emerald-300">{`0${index + 1} · ${feature.kicker}`}</p><h3 className="mt-2 font-display text-2xl font-bold text-white md:text-4xl">{feature.title}</h3></div><div className="grid gap-6 px-6 py-7 md:grid-cols-2 md:px-9"><div><h4 className="text-xs font-black uppercase tracking-[0.14em] text-primary-200">{words.bestDiveInAnimalDex}</h4><p className="mt-3 text-base leading-7 text-ink-200">{feature.animalDex}</p></div><div><h4 className="text-xs font-black uppercase tracking-[0.14em] text-ink-300">{words.bestDiveElsewhere}</h4><p className="mt-3 text-base leading-7 text-ink-200">{feature.others}</p></div></div>{feature.table ? <div className="border-t border-line-300 px-6 pb-7 pt-6 md:px-9"><div className="grid gap-2 md:hidden">{feature.table.rows.map((row) => <div key={row[0]} className={`  border p-4 ${row[0] === "AnimalDex" ? "border-primary-400/40 bg-primary-500/10" : "border-line-300 bg-surface-900/60"}`}><p className="font-bold text-white">{row[0]}</p>{feature.table!.headers.slice(1).map((header, headerIndex) => <p key={header} className="mt-2 text-sm leading-6 text-ink-200"><span className="text-xs font-black uppercase tracking-[0.1em] text-ink-400">{header}</span><br />{row[headerIndex + 1]}</p>)}</div>)}</div><div className="hidden overflow-x-auto  border border-line-300 md:block"><table className="w-full min-w-[46rem] border-collapse text-left text-sm"><thead><tr className="border-b border-line-300 bg-surface-800/80">{feature.table.headers.map((header) => <th key={header} className="px-4 py-3 text-xs font-black uppercase tracking-[0.08em] text-ink-200">{header}</th>)}</tr></thead><tbody>{feature.table.rows.map((row) => <tr key={row[0]} className={`border-b border-line-300/60 last:border-0 ${row[0] === "AnimalDex" ? "bg-primary-500/[0.045]" : ""}`}>{row.map((cell, cellIndex) => <td key={`${row[0]}-${cellIndex}`} className={`px-4 py-3 align-top leading-6 ${cellIndex === 0 ? "font-bold text-white" : "text-ink-200"}`}>{cell}</td>)}</tr>)}</tbody></table></div></div> : null}<p className="border-t border-line-300 bg-canvas-950/40 px-6 py-5 text-sm leading-6 text-ink-300 md:px-9"><strong className="text-white">{words.bestDiveMatters}</strong>{feature.matters}</p></article>)}</div></section>}

            {managedTrust?.html ? <div dangerouslySetInnerHTML={{__html: staticManagedHtml(managedTrust.html)}} /> : <section className="space-y-8"><div className="max-w-3xl"><p className="text-xs font-black uppercase tracking-[0.2em] text-sky-300">{words.bestTrustEyebrow}</p><h2 className="mt-2 font-display text-4xl font-bold text-white md:text-6xl">{words.bestTrustTitle}</h2></div><div className="grid gap-5 md:grid-cols-2 xl:grid-cols-4">{[1, 2, 3, 4].map((number) => [wordMap[`bestTrust${number}Title`], wordMap[`bestTrust${number}Body`]]).map(([title, body], index) => <article key={title} className="border-l-2 border-sky-400/50 bg-gradient-to-r from-sky-500/10 to-transparent p-5"><span className="text-xs font-black text-sky-300">0{index + 1}</span><h3 className="mt-3 text-xl font-bold text-white">{title}</h3><p className="mt-3 text-sm leading-6 text-ink-200">{body}</p></article>)}</div><aside className="  border border-amber-400/25 bg-amber-500/10 p-5 text-sm leading-6 text-amber-100"><strong>{words.bestSafetyLabel}</strong> {words.bestSafetyBody}</aside></section>}

            {managedFaq?.html ? <div dangerouslySetInnerHTML={{__html: staticManagedHtml(managedFaq.html)}} /> : <section className="grid gap-8 lg:grid-cols-[0.55fr_1.45fr]"><div><p className="text-xs font-black uppercase tracking-[0.2em] text-primary-200">{words.bestFaqEyebrow}</p><h2 className="mt-2 font-display text-4xl font-bold text-white md:text-5xl">{words.bestFaqTitle}</h2></div><div className="divide-y divide-line-300  border border-line-300 bg-surface-900/60 px-5 md:px-8">{faq.map(([question, answer]) => <details key={question} className="group py-5"><summary className="flex cursor-pointer list-none items-center justify-between gap-5 font-semibold text-white marker:hidden">{question}<span className="text-primary-400 transition group-open:rotate-45">+</span></summary><p className="mt-3 max-w-3xl text-base leading-7 text-ink-200">{answer}</p></details>)}</div></section>}

            {managedRelated?.html ? <div dangerouslySetInnerHTML={{__html: staticManagedHtml(managedRelated.html)}} /> : <section className="space-y-7"><div><p className="text-xs font-black uppercase tracking-[0.2em] text-primary-200">{words.bestRelatedEyebrow}</p><h2 className="mt-2 font-display text-4xl font-bold text-white md:text-5xl">{words.bestRelatedTitle}</h2></div><div className="grid gap-3 md:grid-cols-2 lg:grid-cols-4">{[[words.bestRelated1, "/identify-birds"], [words.bestRelated2, "/wildlife-discovery-app"], [words.bestRelated3, "/learn-from-animals"], [words.bestRelated4, "/animal-identifier-app"], [words.bestRelated5, "#inaturalist"], [words.bestRelated6, "#seek"], [words.bestRelated7, "#merlin"]].map(([title, href], index) => href.startsWith("#") ? <a key={title} href={href} className="rounded-2xl border border-line-300 bg-surface-900/60 p-5 transition hover:border-primary-500/50"><span className="text-xs font-black text-ink-400">0{index + 1}</span><h3 className="mt-3 font-bold text-white">{title}</h3></a> : <Link key={title} href={href} className="rounded-2xl border border-line-300 bg-surface-900/60 p-5 transition hover:border-primary-500/50"><span className="text-xs font-black text-ink-400">0{index + 1}</span><h3 className="mt-3 font-bold text-white">{title}</h3></Link>)}</div></section>}

            <footer className="border-t border-line-300 pt-8"><h2 className="font-display text-2xl font-bold text-white">{words.bestFooterTitle}</h2><p className="mt-3 max-w-4xl text-sm leading-6 text-ink-300">{words.bestFooterBody}</p><div className="mt-5 flex flex-wrap gap-x-5 gap-y-2 text-sm text-primary-200"><a href="https://www.inaturalist.org/pages/community" target="_blank" rel="noreferrer">{words.bestFooterLink1}</a><a href="https://help.inaturalist.org/en/support/solutions/articles/151000169914-what-is-the-difference-between-inaturalist-and-seek-by-inaturalist-" target="_blank" rel="noreferrer">{words.bestFooterLink2}</a><a href="https://merlin.allaboutbirds.org/" target="_blank" rel="noreferrer">{words.bestFooterLink3}</a><a href="https://lens.google/intl/en-GB/howlensworks/" target="_blank" rel="noreferrer">{words.bestFooterLink4}</a><a href="https://www.picturethisai.com/" target="_blank" rel="noreferrer">{words.bestFooterLink5}</a></div></footer>
        </article>
    );
}
