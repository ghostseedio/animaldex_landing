import LegalText from "@/app/legal/legal-text";
import {legalMarkdownForPage, withHeadingIds} from "@/lib/legal-markdown";
import {safetyPageText} from "@/lib/safety-report";
import {remark} from "remark";
import html from "remark-html";
import policy from "@/data/ai-and-safety.md";
import {Metadata} from "next";
import {getLocalePath, getMetadataLocale} from "@/lib/site";
import {localeConfig} from "@/i18n";
import {getScopedTranslator} from "@/loaders/translation";
import {withOgCard} from "@/lib/og/og-image";

// The yearly number comes from the database (`safety-report.ts`).
export const revalidate = 3600;

export function generateStaticParams() {
    return [{locale: "en"}, {locale: "id"}];
}

const title = "AnimalDex AI and Safety";
const description = "The animals on AnimalDex are AI. How conversations work, what happens to what you write, how we handle a crisis, and what is different under 18.";

/** /<locale>/legal/ai-and-safety: the same page as /legal/ai-and-safety, in the site's frame (the footer links here). */
export default async function AiAndSafety({params}: {params: {locale: string}}) {
    const t = await getScopedTranslator(params.locale, "animals");
    const contentHtml = (await remark().use(html).process(legalMarkdownForPage(await safetyPageText(policy)))).toString();

    return <LegalText html={withHeadingIds(contentHtml)} contents={t("onThisPage")} />;
}

export async function generateMetadata({params}: {params: {locale: string}}): Promise<Metadata> {
    const locale = params.locale;
    return withOgCard({
        title,
        description,
        alternates: {
            canonical: getLocalePath(locale, "/legal/ai-and-safety"),
            languages: localeConfig.locales.reduce((acc, localeItem) => {
                acc[localeItem] = getLocalePath(localeItem, "/legal/ai-and-safety");
                return acc;
            }, {"x-default": getLocalePath(localeConfig.defaultLocale, "/legal/ai-and-safety")} as Record<string, string>)
        },
        openGraph: {type: "website", locale: getMetadataLocale(locale), title: `${title} | AnimalDex`, description, url: getLocalePath(locale, "/legal/ai-and-safety")},
        twitter: {card: "summary_large_image", title: `${title} | AnimalDex`, description},
        robots: {index: true, follow: true}
    }, title, "page", "legal", "ai-and-safety");
}
