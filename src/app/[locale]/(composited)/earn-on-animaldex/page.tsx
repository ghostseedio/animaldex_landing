import type {Metadata} from "next";
import Link from "@/app/[locale]/_components/link";
import {EarnGhostCta, EarnPrimaryCta, EarnTrackLink} from "@/app/[locale]/(composited)/_components/earn/earn-chrome";
import {EarnPageShell, EarnStatusPill, EarnSteps} from "@/app/[locale]/(composited)/_components/earn/earn-page-shell";
import FaqList from "@/app/[locale]/(composited)/_components/faq-list";
import NextLinks from "@/app/[locale]/(composited)/_components/next-links";
import {
    blogHrefs,
    earnFacts,
    earnPaths,
    supportArticleHrefs
} from "@/data/earn-economy";
import {buildEarnPageMetadata, earnBreadcrumbList, earnFaqSchema} from "@/lib/earn-page-metadata";
import {earnGuideSteps, fillEarnWords, pageEarnWords, type PageEarnWords} from "@/lib/page-earn-words";
import {getAbsoluteUrl} from "@/lib/site";
import {loadLocaleMessages} from "@/loaders/locale";

/** Nothing here belongs to one visitor: the page is made once per language, not once per visit. */
export const revalidate = 86400;

export function generateStaticParams() {
    return [{locale: "en"}, {locale: "id"}];
}

const path = earnPaths.earn;

/** The ways to earn: each is one link with its name, where it stands and what it is. */
const waysLook = "mt-6 grid gap-x-10 md:grid-cols-3 [&>li]:border-t [&>li]:border-white/10 [&_a]:block [&_a]:py-5 [&_h3]:font-sans [&_h3]:text-xl [&_h3]:font-semibold [&_h3]:leading-7 [&_h3]:text-white [&_a:hover_h3]:text-primary-200 [&_.chip]:mb-2 [&_p]:mt-1 [&_p]:text-base [&_p]:leading-7 [&_p]:text-ink-200";
const moneyLook = "rows mt-5 [&_a]:block [&_a]:py-4 [&_strong]:text-[1.0625rem] [&_strong]:font-semibold [&_strong]:text-white [&_a:hover_strong]:text-primary-200 [&_.chip]:ml-2 [&_p]:mt-1 [&_p]:text-base [&_p]:leading-7 [&_p]:text-ink-300";
const factsLook = "mt-4 flex list-disc flex-col gap-1.5 pl-5 text-[1.0625rem] leading-7 text-ink-200 marker:text-ink-400";

export async function generateMetadata({params}: {params: {locale: string}}): Promise<Metadata> {
    const locale = params.locale;
    const words = pageEarnWords((await loadLocaleMessages(locale)).pageEarn);
    return buildEarnPageMetadata({
        locale,
        path,
        title: words.earnMetaTitle,
        description: words.earnMetaDescription,
        keywords: [
            "earn on AnimalDex",
            "AnimalDex earnings",
            "AnimalDex Credits",
            "virtual wildlife guides",
            "wildlife creator rewards"
        ]
    });
}

function earnFaqs(words: PageEarnWords) {
    return [
        {
            question: words.earnFaq1Question,
            answer: words.earnFaq1Answer
        },
        {
            question: words.earnFaq2Question,
            answer: words.earnFaq2Answer
        },
        {
            question: words.earnFaq3Question,
            answer: words.earnFaq3Answer
        }
    ];
}

export default async function EarnOnAnimalDexPage({params}: {params: {locale: string}}) {
    const locale = params.locale;
    const words = pageEarnWords((await loadLocaleMessages(locale)).pageEarn);
    const faqs = earnFaqs(words);
    const schema = [
        {
            "@context": "https://schema.org",
            "@type": "WebPage",
            name: words.earnMetaTitle,
            description: words.earnMetaDescription,
            url: getAbsoluteUrl(locale, path)
        },
        earnBreadcrumbList(locale, [
            {name: words.breadcrumbHome, path: "/"},
            {name: words.breadcrumbWaysToEarn, path}
        ]),
        earnFaqSchema(locale, path, words.earnFaqSchemaName, faqs)
    ];

    return (
        <EarnPageShell schema={schema}>
            <header className="page-head">
                <h1>{words.earnTitle}</h1>
                <p>{words.earnIntro}</p>
            </header>

            <section aria-label={words.earnCreditsSectionLabel} className="box max-w-[48rem]">
                <p className="text-[1.0625rem] font-semibold leading-7 text-white">{words.creditsAreNotCash}</p>
                <p className="mt-1 text-base leading-7 text-ink-200">{words.earnCreditsNote}</p>
            </section>

            <section aria-labelledby="choose-path">
                <h2 id="choose-path" className="part-title">{words.earnChooseTitle}</h2>
                <ul className={waysLook}>
                    <PathBlock
                        href={earnPaths.wildlifeGuidesMarketplace}
                        label="wildlife_guides_page"
                        kicker={words.earnPathGuidesKicker}
                        title={words.earnPathGuidesTitle}
                        body={words.earnPathGuidesBody}
                    />
                    <PathBlock
                        href={earnPaths.creatorRewards}
                        label="creator_rewards_page"
                        kicker={words.earnPathCreatorKicker}
                        title={words.earnPathCreatorTitle}
                        body={words.earnPathCreatorBody}
                    />
                    <PathBlock
                        href={earnPaths.sponsor}
                        label="sponsor_page"
                        kicker={words.earnPathSponsorKicker}
                        title={words.earnPathSponsorTitle}
                        body={words.earnPathSponsorBody}
                    />
                </ul>
            </section>

            <div className="grid gap-12 lg:grid-cols-2">
                <section aria-labelledby="two-ledgers">
                    <h2 id="two-ledgers" className="part-title">{words.earnLedgerTitle}</h2>
                    <p className="part-intro">{words.earnLedgerNote}</p>
                    <ul className={moneyLook}>
                        <LedgerRow
                            href={earnPaths.wildlifeGuidesMarketplace}
                            label="wildlife_guides"
                            title={words.earnRowGuidesTitle}
                            status={words.statusGuides}
                            detail={words.earnRowGuidesDetail}
                        />
                        <LedgerRow
                            href={earnPaths.creatorRewards}
                            label="creator_rewards"
                            title={words.earnRowCreatorTitle}
                            status={words.statusCreatorRewards}
                            detail={words.earnRowCreatorDetail}
                        />
                        <LedgerRow
                            href={earnPaths.sponsor}
                            label="sponsored_challenge_cash"
                            title={words.earnRowSponsorTitle}
                            status={words.statusPlanned}
                            detail={words.earnRowSponsorDetail}
                        />
                    </ul>
                </section>

                <section aria-labelledby="credits-title">
                    <h2 id="credits-title" className="part-title">{words.earnCreditsTitle}</h2>
                    <p className="part-intro">{words.earnCreditsLead}</p>
                    <ul className={factsLook}>
                        {[
                            fillEarnWords(words.earnCreditFactStarter, {credits: earnFacts.starterCredits}),
                            words.earnCreditFactMissions,
                            fillEarnWords(words.earnCreditFactReferrals, {
                                inviter: earnFacts.referralInviterCredits,
                                invitee: earnFacts.referralInviteeCredits
                            }),
                            fillEarnWords(words.earnCreditFactFirstWild, {credits: earnFacts.firstWildSpeciesCredits}),
                            fillEarnWords(words.earnCreditFactPacks, {percent: earnFacts.packPlatformFeePercent}),
                            words.earnCreditFactOffers
                        ].map((item) => <li key={item}>{item}</li>)}
                    </ul>
                    <p className="mt-4">
                        <Link href={supportArticleHrefs.whatCredits} className="link inline-block py-1">{words.earnCreditsLink}</Link>
                    </p>
                </section>
            </div>

            <section aria-labelledby="guide-steps">
                <h2 id="guide-steps" className="part-title">{words.earnGuideStepsTitle}</h2>
                <p className="part-intro">{words.earnGuideStepsIntro}</p>
                <EarnSteps steps={earnGuideSteps(words)} />
            </section>

            <div id="earn-faq" className="scroll-mt-24">
                <FaqList title={words.earnFaqTitle} items={faqs} />
            </div>

            <section>
                <p className="max-w-[44rem] text-[1.0625rem] leading-7 text-ink-200">{words.earnFooterNote}</p>
                <div className="mt-5 flex flex-wrap gap-3">
                    <EarnPrimaryCta href={earnPaths.download} event="earn_page_cta_clicked" label="download">
                        {words.earnCtaDownload}
                    </EarnPrimaryCta>
                    <EarnGhostCta href={supportArticleHrefs.howEarn} event="earn_page_cta_clicked" label="support_how_earn">
                        {words.earnCtaSupport}
                    </EarnGhostCta>
                </div>
            </section>

            <NextLinks
                title={words.earnRelated.replace(/:$/, "")}
                links={[
                    {href: blogHrefs.genuineContribution, label: words.earnRelatedGenuine},
                    {href: blogHrefs.becomeGuideHowTo, label: words.earnRelatedBecomeGuide}
                ]}
            />
        </EarnPageShell>
    );
}

function LedgerRow({href, label, title, status, detail}: {href: string; label: string; title: string; status: string; detail: string}) {
    return (
        <li>
            <EarnTrackLink href={href} event="earn_path_clicked" label={label}>
                <strong>{title}</strong>
                <EarnStatusPill>{status}</EarnStatusPill>
                <p>{detail}</p>
            </EarnTrackLink>
        </li>
    );
}

function PathBlock({href, label, kicker, title, body}: {href: string; label: string; kicker: string; title: string; body: string}) {
    return (
        <li>
            <EarnTrackLink href={href} event="earn_path_clicked" label={label}>
                <span className="chip">{kicker}</span>
                <h3>{title}</h3>
                <p>{body}</p>
            </EarnTrackLink>
        </li>
    );
}
