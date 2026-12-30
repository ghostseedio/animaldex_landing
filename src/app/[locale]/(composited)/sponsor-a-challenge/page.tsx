import type {Metadata} from "next";
import {EarnGhostCta, EarnPrimaryCta} from "@/app/[locale]/(composited)/_components/earn/earn-chrome";
import {EarnPageShell, EarnStatusPill, EarnSteps, earnPairsLook} from "@/app/[locale]/(composited)/_components/earn/earn-page-shell";
import FaqList from "@/app/[locale]/(composited)/_components/faq-list";
import NextLinks from "@/app/[locale]/(composited)/_components/next-links";
import {
    blogHrefs,
    earnPaths,
    sponsorMailto,
    supportArticleHrefs
} from "@/data/earn-economy";
import {buildEarnPageMetadata, earnBreadcrumbList, earnFaqSchema} from "@/lib/earn-page-metadata";
import {
    earnChallengeObjectives,
    earnSponsorAudiences,
    earnSponsorSteps,
    pageEarnWords,
    type PageEarnWords
} from "@/lib/page-earn-words";
import {getAbsoluteUrl} from "@/lib/site";
import {loadLocaleMessages} from "@/loaders/locale";

/** Nothing here belongs to one visitor: the page is made once per language, not once per visit. */
export const revalidate = 86400;

export function generateStaticParams() {
    return [{locale: "en"}, {locale: "id"}];
}

const path = earnPaths.sponsor;
const textLook = "mt-3 max-w-[44rem] text-[1.0625rem] leading-7 text-ink-200";

export async function generateMetadata({params}: {params: {locale: string}}): Promise<Metadata> {
    const locale = params.locale;
    const words = pageEarnWords((await loadLocaleMessages(locale)).pageEarn);
    return buildEarnPageMetadata({
        locale,
        path,
        title: words.sponsorMetaTitle,
        description: words.sponsorMetaDescription,
        keywords: [
            "sponsor wildlife challenge",
            "wildlife app sponsorship",
            "zoo marketing campaign",
            "aquarium marketing campaign",
            "tourism wildlife campaign",
            "sponsored animal challenge"
        ]
    });
}

function sponsorFaqs(words: PageEarnWords) {
    return [
        {
            question: words.sponsorFaq1Question,
            answer: words.sponsorFaq1Answer
        },
        {
            question: words.sponsorFaq2Question,
            answer: words.sponsorFaq2Answer
        },
        {
            question: words.sponsorFaq3Question,
            answer: words.sponsorFaq3Answer
        }
    ];
}

export default async function SponsorAChallengePage({params}: {params: {locale: string}}) {
    const locale = params.locale;
    const words = pageEarnWords((await loadLocaleMessages(locale)).pageEarn);
    const faqs = sponsorFaqs(words);
    const steps = earnSponsorSteps(words);
    const schema = [
        {
            "@context": "https://schema.org",
            "@type": "WebPage",
            name: words.sponsorMetaTitle,
            description: words.sponsorMetaDescription,
            url: getAbsoluteUrl(locale, path)
        },
        earnBreadcrumbList(locale, [
            {name: words.breadcrumbHome, path: "/"},
            {name: words.sponsorBreadcrumb, path}
        ]),
        earnFaqSchema(locale, path, words.sponsorFaqSchemaName, faqs)
    ];

    return (
        <EarnPageShell schema={schema}>
            <header className="page-head">
                <div className="mb-3 flex flex-wrap items-center gap-3">
                    <p className="label">{words.sponsorKicker}</p>
                    <EarnStatusPill>{words.statusSponsored}</EarnStatusPill>
                </div>
                <h1>{words.sponsorTitle}</h1>
                <p>{words.sponsorIntro}</p>
                <p>{words.statusChallengeAchievements}. {words.statusChallengeCash}.</p>
                <div className="mt-6">
                    <EarnPrimaryCta href={sponsorMailto} event="sponsor_cta_clicked" label="mailto" external>{words.sponsorCtaButton}</EarnPrimaryCta>
                </div>
            </header>

            <div className="grid gap-12 lg:grid-cols-2">
                <section aria-labelledby="what-is">
                    <h2 id="what-is" className="part-title">{words.sponsorWhatTitle}</h2>
                    <p className={textLook}>{words.sponsorWhatBody}</p>
                    <p className={textLook}>{words.sponsorWhatNot}</p>
                </section>
                <section aria-labelledby="objectives">
                    <h3 id="objectives" className="part-title-sm">{words.sponsorObjectivesTitle}</h3>
                    <dl className="mt-3 [&>div]:border-t [&>div]:border-white/10 [&>div]:py-3 [&_dd]:text-base [&_dd]:leading-7 [&_dd]:text-ink-200 [&_dt]:text-[1.0625rem] [&_dt]:font-semibold [&_dt]:text-white">
                        {earnChallengeObjectives(words).map((objective) => (
                            <div key={objective.id}>
                                <dt>{objective.title}</dt>
                                <dd>{objective.detail}</dd>
                            </div>
                        ))}
                    </dl>
                    <p className="mt-2 text-base leading-7 text-ink-300">{words.sponsorRulesNote}</p>
                </section>
            </div>

            <section aria-labelledby="how">
                <h2 id="how" className="part-title">{words.sponsorHowTitle}</h2>
                <EarnSteps steps={steps} />
            </section>

            <section aria-labelledby="who">
                <h2 id="who" className="part-title">{words.sponsorWhoTitle}</h2>
                <ul className={`mt-6 lg:grid-cols-3 ${earnPairsLook}`}>
                    {earnSponsorAudiences(words).map((audience) => (
                        <li key={audience.title}>
                            <h3>{audience.title}</h3>
                            <p>{audience.detail}</p>
                        </li>
                    ))}
                </ul>
            </section>

            <div id="sponsor-faq" className="scroll-mt-24">
                <FaqList title={words.sponsorFaqTitle} items={faqs} />
            </div>

            <section>
                <h2 className="part-title">{words.sponsorCtaTitle}</h2>
                <p className="part-intro">{words.sponsorCtaBody}</p>
                <div className="mt-5 flex flex-wrap gap-3">
                    <EarnPrimaryCta href={sponsorMailto} event="sponsor_cta_clicked" label="mailto" external>
                        {words.sponsorCtaButton}
                    </EarnPrimaryCta>
                    <EarnGhostCta href={`${earnPaths.contact}#sponsors`} event="sponsor_cta_clicked" label="contact_sponsors">
                        {words.sponsorCtaContact}
                    </EarnGhostCta>
                </div>
            </section>

            <NextLinks
                title={words.earnRelated.replace(/:$/, "")}
                links={[
                    {href: blogHrefs.whatSponsoredChallenge, label: words.sponsorLinkWhat},
                    {href: blogHrefs.sponsoredForBusiness, label: words.sponsorLinkBusiness},
                    {href: supportArticleHrefs.howSponsor, label: words.sponsorLinkSupport}
                ]}
            />
        </EarnPageShell>
    );
}
