import {legalMarkdownForPage, withHeadingIds} from "@/lib/legal-markdown";
import LegalText from "@/app/legal/legal-text";
import {remark} from "remark";
import html from "remark-html";
import terms from "@/data/terms-of-service.md";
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

export default async function TermsOfService({params}: {params: {locale: string}}) {
    const [processedContent, t] = await Promise.all([
        remark().use(html).process(legalMarkdownForPage(terms)),
        getScopedTranslator(params.locale, "animals")
    ]);

    // Section ids, so the sign-in screen's Community Guidelines link lands on them (R14).
    return <LegalText html={withHeadingIds(processedContent.toString())} contents={t("onThisPage")} />;
}

export async function generateMetadata({params}: {params: {locale: string}}): Promise<Metadata> {
    const locale = params.locale;
    const t = await getScopedTranslator(locale, "meta");
    const messages = await loadLocaleMessages(locale);
    const keywords = Array.isArray(messages.meta?.keywords) ? messages.meta.keywords : [];

    return withOgCard({
        title: t("termsTitle"),
        description: t("termsDescription"),
        keywords,
        alternates: {
            canonical: getLocalePath(locale, "/legal/terms"),
            languages: localeConfig.locales.reduce((acc, localeItem) => {
                acc[localeItem] = getLocalePath(localeItem, "/legal/terms");
                return acc;
            }, {
                "x-default": getLocalePath(localeConfig.defaultLocale, "/legal/terms")
            } as Record<string, string>)
        },
        openGraph: {
            type: "website",
            locale: getMetadataLocale(locale),
            title: `${t("termsTitle")} | AnimalDex`,
            description: t("termsDescription"),
            url: getLocalePath(locale, "/legal/terms")
        },
        twitter: {
            card: "summary_large_image",
            title: `${t("termsTitle")} | AnimalDex`,
            description: t("termsDescription")
        },
        robots: {
            index: true,
            follow: true
        }
    }, "AnimalDex Terms of Service", "page", "legal", "terms");
}
