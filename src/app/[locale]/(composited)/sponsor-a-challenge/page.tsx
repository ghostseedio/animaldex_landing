import type {Metadata} from "next";
import Link from "@/app/[locale]/_components/link";
import {EarnGhostCta, EarnPrimaryCta} from "@/app/[locale]/(composited)/_components/earn/earn-chrome";
import {EarnFaqList, EarnKicker, EarnPageShell, EarnStatusPill} from "@/app/[locale]/(composited)/_components/earn/earn-page-shell";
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
            <header className="flex max-w-4xl flex-col gap-5">
                <div className="flex flex-wrap items-center gap-3">
                    <EarnKicker>{words.sponsorKicker}</EarnKicker>
                    <EarnStatusPill>{words.statusSponsored}</EarnStatusPill>
                </div>
                <h1 className="font-display text-5xl font-black uppercase leading-[0.88] tracking-[0.02em] text-white md:text-7xl">
                    {words.sponsorTitle}
                </h1>
                <p className="max-w-2xl text-lg leading-relaxed text-ink-200">
                    {words.sponsorIntro}
                </p>
                <p className="text-sm uppercase tracking-[0.14em] text-ink-400">
                    {words.statusChallengeAchievements}. {words.statusChallengeCash}.
                </p>
            </header>

            <section aria-labelledby="what-is" className="grid gap-10 lg:grid-cols-[1.1fr_0.9fr]">
                <div>
                    <h2 id="what-is" className="font-display text-3xl font-black uppercase tracking-[0.04em] text-white">
                        {words.sponsorWhatTitle}
                    </h2>
                    <p className="mt-5 max-w-xl text-ink-300">
                        {words.sponsorWhatBody}
                    </p>
                    <p className="mt-4 max-w-xl text-sm text-ink-400">
                        {words.sponsorWhatNot}
                    </p>
                </div>
                <div>
                    <h3 className="text-xs font-black uppercase tracking-[0.2em] text-primary-200">{words.sponsorObjectivesTitle}</h3>
                    <ul className="mt-5 space-y-5">
                        {earnChallengeObjectives(words).map((objective) => (
                            <li key={objective.id}>
                                <p className="font-display text-xl font-bold uppercase text-white">{objective.title}</p>
                                <p className="mt-1 text-sm text-ink-300">{objective.detail}</p>
                            </li>
                        ))}
                    </ul>
                    <p className="mt-6 text-sm text-ink-400">
                        {words.sponsorRulesNote}
                    </p>
                </div>
            </section>

            <section aria-labelledby="who">
                <h2 id="who" className="font-display text-3xl font-black uppercase tracking-[0.04em] text-white">
                    {words.sponsorWhoTitle}
                </h2>
                <div className="mt-8 grid gap-8 sm:grid-cols-2 lg:grid-cols-3">
                    {earnSponsorAudiences(words).map((audience) => (
                        <div key={audience.title}>
                            <h3 className="font-display text-lg font-bold uppercase tracking-[0.06em] text-primary-200">
                                {audience.title}
                            </h3>
                            <p className="mt-2 text-sm leading-relaxed text-ink-300">{audience.detail}</p>
                        </div>
                    ))}
                </div>
            </section>

            <section aria-labelledby="how">
                <h2 id="how" className="font-display text-3xl font-black uppercase tracking-[0.04em] text-white">
                    {words.sponsorHowTitle}
                </h2>
                <ol className="mt-8 space-y-6">
                    {steps.map((step, index) => (
                        <li key={step.title} className="grid gap-3 border-l border-primary-200/30 pl-5 md:grid-cols-[14rem_1fr] md:border-l-0 md:pl-0">
                            <p className="font-display text-xl font-bold uppercase text-white">
                                <span className="mr-3 text-primary-200">{index + 1}</span>
                                {step.title}
                            </p>
                            <p className="text-ink-300">{step.detail}</p>
                        </li>
                    ))}
                </ol>
            </section>

            <section aria-labelledby="sponsor-faq">
                <h2 id="sponsor-faq" className="mb-6 font-display text-3xl font-black uppercase tracking-[0.04em] text-white">
                    {words.sponsorFaqTitle}
                </h2>
                <EarnFaqList items={faqs} />
            </section>

            <section className="flex flex-col gap-5 border-t border-white/[0.07] pt-10">
                <h2 className="font-display text-2xl font-bold uppercase text-white">{words.sponsorCtaTitle}</h2>
                <p className="max-w-2xl text-ink-300">
                    {words.sponsorCtaBody}
                </p>
                <div className="flex flex-wrap gap-3">
                    <EarnPrimaryCta href={sponsorMailto} event="sponsor_cta_clicked" label="mailto" external>
                        {words.sponsorCtaButton}
                    </EarnPrimaryCta>
                    <EarnGhostCta href={`${earnPaths.contact}#sponsors`} event="sponsor_cta_clicked" label="contact_sponsors">
                        {words.sponsorCtaContact}
                    </EarnGhostCta>
                </div>
                <p className="text-sm text-ink-400">
                    <Link href={blogHrefs.whatSponsoredChallenge} className="text-primary-200 hover:text-white">
                        {words.sponsorLinkWhat}
                    </Link>
                    {" · "}
                    <Link href={blogHrefs.sponsoredForBusiness} className="text-primary-200 hover:text-white">
                        {words.sponsorLinkBusiness}
                    </Link>
                    {" · "}
                    <Link href={supportArticleHrefs.howSponsor} className="text-primary-200 hover:text-white">
                        {words.sponsorLinkSupport}
                    </Link>
                </p>
            </section>
        </EarnPageShell>
    );
}
