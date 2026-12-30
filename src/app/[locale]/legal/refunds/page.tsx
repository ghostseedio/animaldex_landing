import LegalText from "@/app/legal/legal-text";
import {legalMarkdownForPage, withHeadingIds} from "@/lib/legal-markdown";
import {remark} from "remark";
import html from "remark-html";
import policy from "@/data/refund-policy.md";
import {Metadata} from "next";
import {getLocalePath, getMetadataLocale} from "@/lib/site";
import {localeConfig} from "@/i18n";
import {loadLocaleMessages} from "@/loaders/locale";
import {getScopedTranslator} from "@/loaders/translation";
import {withOgCard} from "@/lib/og/og-image";

export const revalidate = 86400;

export function generateStaticParams() {
    return [{locale: "en"}, {locale: "id"}];
}

export default async function RefundPolicy({params}: {params: {locale: string}}) {
    const [processedContent, t] = await Promise.all([
        remark().use(html).process(legalMarkdownForPage(policy)),
        getScopedTranslator(params.locale, "animals")
    ]);

    return <LegalText html={withHeadingIds(processedContent.toString())} contents={t("onThisPage")} />;
}

export async function generateMetadata({params}: {params: {locale: string}}): Promise<Metadata> {
    const locale = params.locale;
    const t = await getScopedTranslator(locale, "meta");
    const messages = await loadLocaleMessages(locale);
    const keywords = Array.isArray(messages.meta?.keywords) ? messages.meta.keywords : [];
    const title = t("refundTitle");
    const description = t("refundDescription");

    return withOgCard({
        title,
        description,
        keywords,
        alternates: {
            canonical: getLocalePath(locale, "/legal/refunds"),
            languages: localeConfig.locales.reduce((acc, localeItem) => {
                acc[localeItem] = getLocalePath(localeItem, "/legal/refunds");
                return acc;
            }, {"x-default": getLocalePath(localeConfig.defaultLocale, "/legal/refunds")} as Record<string, string>)
        },
        openGraph: {
            type: "website",
            locale: getMetadataLocale(locale),
            title: `${title} | AnimalDex`,
            description,
            url: getLocalePath(locale, "/legal/refunds")
        },
        twitter: {
            card: "summary_large_image",
            title: `${title} | AnimalDex`,
            description
        },
        robots: {index: true, follow: true}
    }, "AnimalDex Refund Policy", "page", "legal", "refunds");
}
