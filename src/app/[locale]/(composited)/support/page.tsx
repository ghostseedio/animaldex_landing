import {Metadata} from "next";
import {templateSafeTitle, withBrandSuffix} from "@/lib/brand-title";
import Link from "@/app/[locale]/_components/link";
import StoreLinks from "@/app/[locale]/(composited)/_components/store-links";
import SupportSearch from "@/app/[locale]/(composited)/support/_components/support-search";
import SupportTopics from "@/app/[locale]/(composited)/support/_components/support-topics";
import TalkToSupportLink from "@/app/[locale]/(composited)/support/_components/talk-to-support-link";
import {getSupportContent} from "@/data/support-content";
import {readSurvivalPublicFlow} from "@/lib/survival-public-config";
import {HOW_IT_WORKS_HREF} from "@/data/public-navigation";
import {loadArkWeek} from "@/lib/ark-week/on";
import {pointsTold} from "@/lib/ark-week/told";
import {arkWeekWordsOf} from "@/lib/ark-week/words";
import {getSupportArticlePath, slugifySupportText} from "@/lib/support-articles";
import {PUBLIC_SUPPORT_CHAT_HREF} from "@/lib/support-chat";
import {localeConfig} from "@/i18n";
import {getLocalePath, getMetadataLocale} from "@/lib/site";
import {markdownAlternateTypes} from "@/lib/machine-copies/alternate";
import {withOgCard} from "@/lib/og/og-image";
import {loadLocaleMessages} from "@/loaders/locale";
import {pageCompareHubWords} from "@/lib/page-compare-hub-words";

/** An hour, like the articles below it: one switch in the database (`readSurvivalPublicFlow`) changes a few of the words. */
export const revalidate = 3600;

export function generateStaticParams() {
    return [{locale: "en"}, {locale: "id"}];
}

const supportEmail = "support@animaldex.app";
const supportPath = "/support";

function supportMailto(subject = "AnimalDex Support Request") {
    return `mailto:${supportEmail}?subject=${encodeURIComponent(subject)}`;
}

/** Numbered steps: the number in a circle, said once on the list. */
const stepsLook = [
    "mt-5 grid max-w-5xl gap-x-12 gap-y-4 text-[1.0625rem] leading-7 text-ink-200 [&>li]:flex [&>li]:gap-4",
    "[&_span]:grid [&_span]:h-8 [&_span]:w-8 [&_span]:shrink-0 [&_span]:place-items-center [&_span]:rounded-full [&_span]:bg-primary-400 [&_span]:text-base [&_span]:font-bold [&_span]:text-canvas-950"
].join(" ");
const textLook = "mt-2 max-w-[44rem] text-[1.0625rem] leading-7 text-ink-200";

export async function generateMetadata({params}: {params: {locale: string}}): Promise<Metadata> {
    const locale = params.locale;
    const content = getSupportContent(locale, await readSurvivalPublicFlow());
    const words = pageCompareHubWords((await loadLocaleMessages(locale)).pageCompareHub);

    return withOgCard({
        title: templateSafeTitle(content.metaTitle),
        description: content.metaDescription,
        alternates: {
            canonical: getLocalePath(locale, supportPath),
            languages: localeConfig.locales.reduce((languages, item) => {
                languages[item] = getLocalePath(item, supportPath);
                return languages;
            }, {"x-default": getLocalePath(localeConfig.defaultLocale, supportPath)} as Record<string, string>),
            types: locale === localeConfig.defaultLocale ? markdownAlternateTypes(supportPath) : undefined
        },
        openGraph: {
            type: "website",
            locale: getMetadataLocale(locale),
            title: withBrandSuffix(content.metaTitle),
            description: content.metaDescription,
            url: getLocalePath(locale, supportPath)
        },
        twitter: {
            card: "summary_large_image",
            title: withBrandSuffix(content.metaTitle),
            description: content.metaDescription
        }
    }, words.supportOgAlt, "page", "support");
}

export default async function SupportPage({params}: {params: {locale: string}}) {
    const locale = params.locale;
    const content = getSupportContent(locale, await readSurvivalPublicFlow());
    const messages = await loadLocaleMessages(locale);
    const words = pageCompareHubWords(messages.pageCompareHub);
    const talkToSupportHref = PUBLIC_SUPPORT_CHAT_HREF;
    const animalsWork = pointsTold(locale, await loadArkWeek() ? arkWeekWordsOf(messages.arkWeek) : null);

    const topics = content.sections.map((section) => ({
        id: section.id,
        title: section.title,
        description: section.description,
        questions: section.items.map((item) => ({
            question: item.question,
            answer: item.answer,
            // An item's own slug wins, as on the article route (WEB-2).
            href: getSupportArticlePath({categorySlug: section.id, slug: item.slug ?? slugifySupportText(item.question)}),
            ...(item.linkHref && item.linkLabel ? {link: {href: item.linkHref, label: item.linkLabel}} : {})
        }))
    }));

    return (
        <div className="page flex flex-col gap-12 md:gap-16">
            <header className="page-head">
                <h1>{content.howCanWeHelp}</h1>
                <p>{content.description}</p>
            </header>

            <section aria-label={words.supportSearchAria} className="-mt-4 max-w-3xl md:-mt-8">
                <SupportSearch
                    locale={locale}
                    placeholder={content.searchPlaceholder}
                    emptyTitle={content.searchEmptyTitle}
                    emptyBody={content.searchEmptyBody}
                    talkToSupportLabel={content.talkToSupportLabel}
                    talkToSupportHref={talkToSupportHref}
                    searchingLabel={words.supportSearching}
                />
                <p className="mt-3 text-base leading-7 text-ink-300">
                    {content.cantFindHelp} <TalkToSupportLink href={talkToSupportHref} className="link">{content.talkToSupportLabel}</TalkToSupportLink>
                </p>
            </section>

            <section aria-label={words.supportTopicsAria} className="max-w-3xl">
                <h2 className="part-title">{content.browseTopicsLabel}</h2>
                <p className="part-intro">{content.quickHelpDescription}</p>
                <SupportTopics topics={topics} locale={locale} readLabel={content.readArticleLabel} />
            </section>

            {/* Every animal is different (docs/rich-chat/SPEC.md §3.2). */}
            <section id="how-the-animals-work" aria-labelledby="how-the-animals-work-title" className="scroll-mt-24">
                <h2 id="how-the-animals-work-title" className="part-title">{content.animalsWorkTitle}</h2>
                <p className="part-intro">{content.animalsWorkDescription}</p>
                <ol className={`${stepsLook} md:grid-cols-2`}>
                    {animalsWork.map((point, index) => <li key={point.id}><span aria-hidden="true">{index + 1}</span><p>{point.text}</p></li>)}
                </ol>
                <p className="mt-4"><Link href={HOW_IT_WORKS_HREF} className="link inline-block py-1">{content.animalsWorkLink}</Link></p>
            </section>

            <aside className="box max-w-3xl">
                <h2 className="part-title-sm">{content.safetyTitle}</h2>
                <p className="mt-1.5 text-base leading-7 text-ink-200">{content.safetyDescription}</p>
            </aside>

            <section>
                <h2 className="part-title">{content.contactTitle}</h2>
                <p className={textLook}>{content.contactDescription}</p>
                <div className="mt-5 flex flex-wrap gap-3">
                    <TalkToSupportLink href={talkToSupportHref} className="btn btn-main">{content.talkToSupportLabel}</TalkToSupportLink>
                    <a href={supportMailto()} className="btn btn-second">{content.contactButton}</a>
                </div>
            </section>

            <section id="delete-account" className="scroll-mt-24">
                <h2 className="part-title">{content.deleteTitle}</h2>
                <p className={textLook}>{content.deleteDescription}</p>
                <ol className={stepsLook}>
                    {content.deleteSteps.map((step, index) => <li key={index}><span aria-hidden="true">{index + 1}</span><p>{step}</p></li>)}
                </ol>
                <p className="mt-5 max-w-[44rem] text-[0.9375rem] leading-6 text-ink-300">{content.deleteNote}</p>
            </section>

            <section aria-labelledby="business-enquiry-title">
                <h2 id="business-enquiry-title" className="part-title">{content.businessEnquiryEyebrow}</h2>
                <p className={textLook}>{content.businessEnquiryTitle}</p>
                <p className={textLook}>{content.businessEnquiryDescription}</p>
                <Link href="/contact" className="btn btn-second mt-5">{content.businessEnquiryButton}</Link>
            </section>

            <section>
                <h2 className="part-title">{words.supportLatestTitle}</h2>
                <p className={textLook}>{words.supportLatestBody}</p>
                <StoreLinks variant="text" className="!mt-2 -ml-4 !justify-start" />
            </section>
        </div>
    );
}
