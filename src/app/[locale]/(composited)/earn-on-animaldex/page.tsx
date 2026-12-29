import type {Metadata} from "next";
import Link from "@/app/[locale]/_components/link";
import {EarnGhostCta, EarnPrimaryCta, EarnTrackLink} from "@/app/[locale]/(composited)/_components/earn/earn-chrome";
import {EarnFaqList, EarnKicker, EarnPageShell, EarnStatusPill} from "@/app/[locale]/(composited)/_components/earn/earn-page-shell";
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
            <header className="flex max-w-3xl flex-col gap-5">
                <EarnKicker>{words.earnKicker}</EarnKicker>
                <h1 className="font-display text-5xl font-black uppercase leading-[0.9] tracking-[0.03em] text-white md:text-7xl">
                    {words.earnTitle}
                </h1>
                <p className="max-w-2xl text-lg leading-relaxed text-ink-200">
                    {words.earnIntro}
                </p>
            </header>

            <section
                aria-label={words.earnCreditsSectionLabel}
                className="  border border-primary-200/25 bg-[#0A1A10] light:bg-surface-900 px-5 py-6 md:px-8 md:py-7"
            >
                <p className="font-display text-2xl font-bold uppercase leading-tight tracking-[0.04em] text-primary-200 md:text-3xl">
                    {words.creditsAreNotCash}
                </p>
                <p className="mt-3 max-w-3xl text-sm leading-relaxed text-ink-300 md:text-base">
                    {words.earnCreditsNote}
                </p>
            </section>

            <section aria-labelledby="two-ledgers" className="grid gap-6 lg:grid-cols-2">
                <div className="flex flex-col gap-6 border-t border-primary-200/25 pt-6">
                    <div className="flex flex-wrap items-center gap-3">
                        <h2 id="two-ledgers" className="font-display text-3xl font-black uppercase tracking-[0.04em] text-white">
                            {words.earnLedgerTitle}
                        </h2>
                    </div>
                    <p className="text-ink-300">
                        {words.earnLedgerNote}
                    </p>
                    <ul className="flex flex-col divide-y divide-white/[0.07]">
                        <LedgerRow
                            href={earnPaths.wildlifeGuidesMarketplace}
                            event="earn_path_clicked"
                            label="wildlife_guides"
                            title={words.earnRowGuidesTitle}
                            status={words.statusGuides}
                            detail={words.earnRowGuidesDetail}
                        />
                        <LedgerRow
                            href={earnPaths.creatorRewards}
                            event="earn_path_clicked"
                            label="creator_rewards"
                            title={words.earnRowCreatorTitle}
                            status={words.statusCreatorRewards}
                            detail={words.earnRowCreatorDetail}
                        />
                        <LedgerRow
                            href={earnPaths.sponsor}
                            event="earn_path_clicked"
                            label="sponsored_challenge_cash"
                            title={words.earnRowSponsorTitle}
                            status={words.statusPlanned}
                            detail={words.earnRowSponsorDetail}
                        />
                    </ul>
                </div>

                <div className="flex flex-col gap-6 border-t border-white/10 pt-6">
                    <h2 className="font-display text-3xl font-black uppercase tracking-[0.04em] text-white">
                        {words.earnCreditsTitle}
                    </h2>
                    <p className="text-ink-300">
                        {words.earnCreditsLead}
                    </p>
                    <ul className="grid gap-3 text-sm text-ink-200 sm:grid-cols-2">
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
                        ].map((item) => (
                            <li key={item} className="border-l border-primary-200/30 pl-3">
                                {item}
                            </li>
                        ))}
                    </ul>
                    <Link href={supportArticleHrefs.whatCredits} className="text-sm font-semibold text-primary-200 hover:text-white">
                        {words.earnCreditsLink}
                    </Link>
                </div>
            </section>

            <section aria-labelledby="guide-steps" className="flex flex-col gap-6">
                <h2 id="guide-steps" className="font-display text-3xl font-black uppercase tracking-[0.04em] text-white md:text-4xl">
                    {words.earnGuideStepsTitle}
                </h2>
                <p className="max-w-2xl text-ink-300">
                    {words.earnGuideStepsIntro}
                </p>
                <ol className="flex flex-col divide-y divide-white/[0.07]">
                    {earnGuideSteps(words).map((step, index) => (
                        <li key={step.title} className="flex gap-4 py-4">
                            <span className="font-display text-2xl font-black text-primary-200">{index + 1}</span>
                            <span className="flex flex-col gap-1">
                                <span className="font-bold text-white">{step.title}</span>
                                <span className="text-sm leading-6 text-ink-300">{step.detail}</span>
                            </span>
                        </li>
                    ))}
                </ol>
            </section>

            <section aria-labelledby="choose-path" className="flex flex-col gap-8">
                <h2 id="choose-path" className="font-display text-3xl font-black uppercase tracking-[0.04em] text-white md:text-4xl">
                    {words.earnChooseTitle}
                </h2>
                <div className="grid gap-10 md:grid-cols-3">
                    <PathBlock
                        href={earnPaths.wildlifeGuidesMarketplace}
                        event="earn_path_clicked"
                        label="wildlife_guides_page"
                        kicker={words.earnPathGuidesKicker}
                        title={words.earnPathGuidesTitle}
                        body={words.earnPathGuidesBody}
                    />
                    <PathBlock
                        href={earnPaths.creatorRewards}
                        event="earn_path_clicked"
                        label="creator_rewards_page"
                        kicker={words.earnPathCreatorKicker}
                        title={words.earnPathCreatorTitle}
                        body={words.earnPathCreatorBody}
                    />
                    <PathBlock
                        href={earnPaths.sponsor}
                        event="earn_path_clicked"
                        label="sponsor_page"
                        kicker={words.earnPathSponsorKicker}
                        title={words.earnPathSponsorTitle}
                        body={words.earnPathSponsorBody}
                    />
                </div>
            </section>

            <section aria-labelledby="earn-faq" className="flex flex-col gap-6">
                <h2 id="earn-faq" className="font-display text-3xl font-black uppercase tracking-[0.04em] text-white">
                    {words.earnFaqTitle}
                </h2>
                <EarnFaqList items={faqs} />
            </section>

            <section className="flex flex-col gap-4 border-t border-white/[0.07] pt-10 md:flex-row md:items-center md:justify-between">
                <p className="max-w-xl text-ink-300">
                    {words.earnFooterNote}
                </p>
                <div className="flex flex-wrap gap-3">
                    <EarnPrimaryCta href={earnPaths.download} event="earn_page_cta_clicked" label="download">
                        {words.earnCtaDownload}
                    </EarnPrimaryCta>
                    <EarnGhostCta href={supportArticleHrefs.howEarn} event="earn_page_cta_clicked" label="support_how_earn">
                        {words.earnCtaSupport}
                    </EarnGhostCta>
                </div>
            </section>

            <p className="text-sm text-ink-400">
                {words.earnRelated}{" "}
                <Link href={blogHrefs.genuineContribution} className="text-primary-200 hover:text-white">
                    {words.earnRelatedGenuine}
                </Link>
                {" · "}
                <Link href={blogHrefs.becomeGuideHowTo} className="text-primary-200 hover:text-white">
                    {words.earnRelatedBecomeGuide}
                </Link>
            </p>
        </EarnPageShell>
    );
}

function LedgerRow({
    href,
    event,
    label,
    title,
    status,
    detail
}: {
    href: string;
    event: string;
    label: string;
    title: string;
    status: string;
    detail: string;
}) {
    return (
        <li className="py-5">
            <EarnTrackLink href={href} event={event} label={label} className="group flex flex-col gap-2">
                <span className="flex flex-wrap items-center gap-3">
                    <span className="font-display text-xl font-bold uppercase tracking-[0.04em] text-white group-hover:text-primary-200">
                        {title}
                    </span>
                    <EarnStatusPill>{status}</EarnStatusPill>
                </span>
                <span className="text-sm leading-relaxed text-ink-300">{detail}</span>
            </EarnTrackLink>
        </li>
    );
}

function PathBlock({
    href,
    event,
    label,
    kicker,
    title,
    body
}: {
    href: string;
    event: string;
    label: string;
    kicker: string;
    title: string;
    body: string;
}) {
    return (
        <EarnTrackLink href={href} event={event} label={label} className="group flex flex-col gap-3">
            <p className="text-[0.68rem] font-black uppercase tracking-[0.2em] text-primary-200">{kicker}</p>
            <h3 className="font-display text-2xl font-bold uppercase leading-tight tracking-[0.03em] text-white group-hover:text-primary-200">
                {title}
            </h3>
            <p className="text-sm leading-relaxed text-ink-300">{body}</p>
        </EarnTrackLink>
    );
}
