import type {Metadata} from "next";
import Link from "@/app/[locale]/_components/link";
import {EarnGhostCta, EarnPrimaryCta} from "@/app/[locale]/(composited)/_components/earn/earn-chrome";
import {EarnFaqList, EarnKicker, EarnPageShell, EarnStatusPill} from "@/app/[locale]/(composited)/_components/earn/earn-page-shell";
import {
    blogHrefs,
    earnPaths,
    supportArticleHrefs
} from "@/data/earn-economy";
import {buildEarnPageMetadata, earnBreadcrumbList, earnFaqSchema} from "@/lib/earn-page-metadata";
import {earnCreatorSignals, pageEarnWords, type PageEarnWords} from "@/lib/page-earn-words";
import {getAbsoluteUrl} from "@/lib/site";
import {loadLocaleMessages} from "@/loaders/locale";

/** Nothing here belongs to one visitor: the page is made once per language, not once per visit. */
export const revalidate = 86400;

export function generateStaticParams() {
    return [{locale: "en"}, {locale: "id"}];
}

const path = earnPaths.creatorRewards;

export async function generateMetadata({params}: {params: {locale: string}}): Promise<Metadata> {
    const locale = params.locale;
    const words = pageEarnWords((await loadLocaleMessages(locale)).pageEarn);
    return buildEarnPageMetadata({
        locale,
        path,
        title: words.creatorMetaTitle,
        description: words.creatorMetaDescription,
        keywords: [
            "wildlife creator rewards",
            "wildlife photography rewards app",
            "animal photography rewards",
            "wildlife creator platform"
        ]
    });
}

function creatorFaqs(words: PageEarnWords) {
    return [
        {
            question: words.creatorFaq1Question,
            answer: words.creatorFaq1Answer
        },
        {
            question: words.creatorFaq2Question,
            answer: words.creatorFaq2Answer
        },
        {
            question: words.creatorFaq3Question,
            answer: words.creatorFaq3Answer
        }
    ];
}

export default async function CreatorRewardsPage({params}: {params: {locale: string}}) {
    const locale = params.locale;
    const words = pageEarnWords((await loadLocaleMessages(locale)).pageEarn);
    const faqs = creatorFaqs(words);
    const signals = earnCreatorSignals(words);
    const schema = [
        {
            "@context": "https://schema.org",
            "@type": "WebPage",
            name: words.creatorMetaTitle,
            description: words.creatorMetaDescription,
            url: getAbsoluteUrl(locale, path)
        },
        earnBreadcrumbList(locale, [
            {name: words.breadcrumbHome, path: "/"},
            {name: words.breadcrumbWaysToEarn, path: earnPaths.earn},
            {name: words.creatorName, path}
        ]),
        earnFaqSchema(locale, path, words.creatorFaqSchemaName, faqs)
    ];

    return (
        <EarnPageShell schema={schema}>
            <header className="flex max-w-4xl flex-col gap-5">
                <div className="flex flex-wrap items-center gap-3">
                    <EarnKicker>{words.creatorName}</EarnKicker>
                    <EarnStatusPill>{words.statusCreatorRewards}</EarnStatusPill>
                </div>
                <h1 className="font-display text-5xl font-black uppercase leading-[0.88] tracking-[0.02em] text-white md:text-7xl">
                    {words.creatorTitle}
                </h1>
                <p className="max-w-2xl text-lg leading-relaxed text-ink-200">
                    {words.creatorIntro}
                </p>
            </header>

            <section
                aria-label={words.creatorStatusSectionLabel}
                className="  border border-white/15 px-5 py-6 md:px-8"
            >
                <p className="font-display text-2xl font-bold uppercase tracking-[0.04em] text-white">
                    {words.creatorStatusTitle}
                </p>
                <p className="mt-3 max-w-3xl text-ink-300">
                    {words.creatorStatusBody}
                </p>
            </section>

            <section aria-labelledby="what-it-is" className="grid gap-10 lg:grid-cols-2">
                <div>
                    <h2 id="what-it-is" className="font-display text-3xl font-black uppercase tracking-[0.04em] text-white">
                        {words.creatorMeansTitle}
                    </h2>
                    <ul className="mt-8 space-y-6">
                        {signals.map((signal) => (
                            <li key={signal.title}>
                                <h3 className="font-display text-lg font-bold uppercase tracking-[0.06em] text-primary-200">
                                    {signal.title}
                                </h3>
                                <p className="mt-1 text-ink-300">{signal.body}</p>
                            </li>
                        ))}
                    </ul>
                </div>
                <div className="lg:border-l lg:border-white/10 lg:pl-10">
                    <h2 className="font-display text-3xl font-black uppercase tracking-[0.04em] text-white">
                        {words.creatorNotTitle}
                    </h2>
                    <ul className="mt-8 space-y-3 text-ink-300">
                        <li>{words.creatorNot1}</li>
                        <li>{words.creatorNot2}</li>
                        <li>{words.creatorNot3}</li>
                        <li>{words.creatorNot4}</li>
                        <li>{words.creatorNot5}</li>
                        <li>{words.creatorNot6}</li>
                    </ul>
                    <p className="mt-8 text-sm font-semibold uppercase tracking-[0.12em] text-primary-200">
                        {words.creditsAreNotCash}
                    </p>
                </div>
            </section>

            <section aria-labelledby="creator-faq">
                <h2 id="creator-faq" className="mb-6 font-display text-3xl font-black uppercase tracking-[0.04em] text-white">
                    {words.creatorFaqTitle}
                </h2>
                <EarnFaqList items={faqs} />
            </section>

            <section className="flex flex-col gap-5 border-t border-white/[0.07] pt-10">
                <h2 className="font-display text-2xl font-bold uppercase text-white">{words.creatorCtaTitle}</h2>
                <p className="max-w-2xl text-ink-300">
                    {words.creatorCtaBody}
                </p>
                <div className="flex flex-wrap gap-3">
                    <EarnPrimaryCta href={earnPaths.download} event="creator_rewards_cta_clicked" label="download">
                        {words.creatorCtaDownload}
                    </EarnPrimaryCta>
                    <EarnGhostCta href={supportArticleHrefs.whatCreatorRewards} event="creator_rewards_cta_clicked" label="support_creator">
                        {words.creatorCtaSupport}
                    </EarnGhostCta>
                </div>
                <p className="text-sm text-ink-400">
                    <Link href={blogHrefs.genuineContribution} className="text-primary-200 hover:text-white">
                        {words.creatorLinkGenuine}
                    </Link>
                    {" · "}
                    <Link href={blogHrefs.photographerCollection} className="text-primary-200 hover:text-white">
                        {words.creatorLinkCollection}
                    </Link>
                    {" · "}
                    <Link href={earnPaths.earn} className="text-primary-200 hover:text-white">
                        {words.creatorLinkCreditsVsEarnings}
                    </Link>
                </p>
            </section>
        </EarnPageShell>
    );
}
