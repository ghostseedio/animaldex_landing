import type {Metadata} from "next";
import Link from "@/app/[locale]/_components/link";
import {EarnGhostCta, EarnPrimaryCta} from "@/app/[locale]/(composited)/_components/earn/earn-chrome";
import {EarnPageShell, EarnStatusPill, earnPairsLook} from "@/app/[locale]/(composited)/_components/earn/earn-page-shell";
import FaqList from "@/app/[locale]/(composited)/_components/faq-list";
import NextLinks from "@/app/[locale]/(composited)/_components/next-links";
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
            <header className="page-head">
                <nav className="text-sm text-ink-300">
                    <Link href={earnPaths.earn} className="inline-block py-1 hover:text-white">{words.breadcrumbWaysToEarn}</Link>
                </nav>
                <div className="mb-3 flex flex-wrap items-center gap-3">
                    <p className="label">{words.creatorName}</p>
                    <EarnStatusPill>{words.statusCreatorRewards}</EarnStatusPill>
                </div>
                <h1>{words.creatorTitle}</h1>
                <p>{words.creatorIntro}</p>
            </header>

            <section aria-label={words.creatorStatusSectionLabel} className="box max-w-[48rem]">
                <p className="text-[1.0625rem] font-semibold leading-7 text-white">{words.creatorStatusTitle}</p>
                <p className="mt-1 text-base leading-7 text-ink-200">{words.creatorStatusBody}</p>
            </section>

            <section aria-labelledby="what-it-is">
                <h2 id="what-it-is" className="part-title">{words.creatorMeansTitle}</h2>
                <ul className={`mt-6 max-w-5xl ${earnPairsLook}`}>
                    {signals.map((signal) => (
                        <li key={signal.title}>
                            <h3>{signal.title}</h3>
                            <p>{signal.body}</p>
                        </li>
                    ))}
                </ul>
            </section>

            <section aria-labelledby="what-it-is-not">
                <h2 id="what-it-is-not" className="part-title">{words.creatorNotTitle}</h2>
                <ul className="mt-4 flex max-w-[44rem] list-disc flex-col gap-1.5 pl-5 text-[1.0625rem] leading-7 text-ink-200 marker:text-ink-400">
                    <li>{words.creatorNot1}</li>
                    <li>{words.creatorNot2}</li>
                    <li>{words.creatorNot3}</li>
                    <li>{words.creatorNot4}</li>
                    <li>{words.creatorNot5}</li>
                    <li>{words.creatorNot6}</li>
                </ul>
                <p className="mt-5 max-w-[44rem] text-[1.0625rem] font-semibold leading-7 text-white">{words.creditsAreNotCash}</p>
            </section>

            <div id="creator-faq" className="scroll-mt-24">
                <FaqList title={words.creatorFaqTitle} items={faqs} />
            </div>

            <section>
                <h2 className="part-title">{words.creatorCtaTitle}</h2>
                <p className="part-intro">{words.creatorCtaBody}</p>
                <div className="mt-5 flex flex-wrap gap-3">
                    <EarnPrimaryCta href={earnPaths.download} event="creator_rewards_cta_clicked" label="download">
                        {words.creatorCtaDownload}
                    </EarnPrimaryCta>
                    <EarnGhostCta href={supportArticleHrefs.whatCreatorRewards} event="creator_rewards_cta_clicked" label="support_creator">
                        {words.creatorCtaSupport}
                    </EarnGhostCta>
                </div>
            </section>

            <NextLinks
                title={words.earnRelated.replace(/:$/, "")}
                links={[
                    {href: blogHrefs.genuineContribution, label: words.creatorLinkGenuine},
                    {href: blogHrefs.photographerCollection, label: words.creatorLinkCollection},
                    {href: earnPaths.earn, label: words.creatorLinkCreditsVsEarnings}
                ]}
            />
        </EarnPageShell>
    );
}
